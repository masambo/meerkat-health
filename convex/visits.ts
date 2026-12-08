import { v } from "convex/values";
import { secondaryDiagnoses } from "./lib/checks";
import { Id } from "./_generated/dataModel";
import { takeStock } from "./inventory";
import { DEFAULT_VAT_RATE, vatIn } from "./lib/money";
import { assertOpen } from "./lib/period";
import { MutationCtx, mutation, query, QueryCtx } from "./_generated/server";
import {
  assertDate,
  assertPractice,
  assertRole,
  audit,
  CLINICAL_ROLES,
  requireUser,
} from "./lib/auth";

const LOCKED = new Set([
  "submitted",
  "paid",
  "part_paid",
  "resubmitted",
  "written_off",
]);

async function visitBundle(
  ctx: MutationCtx,
  token: string,
  visitId: Id<"visits">,
) {
  const user = await requireUser(ctx, token);
  assertRole(user, CLINICAL_ROLES);
  const visit = await ctx.db.get(visitId);
  if (!visit) throw new Error("Visit not found.");
  assertPractice(user, visit.practiceId);
  const claim = await ctx.db
    .query("claims")
    .withIndex("by_visit", (q) => q.eq("visitId", visit._id))
    .unique();
  if (claim && LOCKED.has(claim.status)) {
    throw new Error(
      "This visit is locked because the claim has already been sent. Record a rejection before changing the services.",
    );
  }
  return { user, visit, claim };
}

async function reopenChecks(ctx: MutationCtx, claim: Awaited<ReturnType<typeof visitBundle>>["claim"]) {
  if (!claim) return;
  const items = await ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", claim.visitId)).collect();
  await ctx.db.patch(claim._id, {
    status: claim.status === "rejected" ? "rejected" : "draft",
    total: items.reduce((total, item) => total + item.amount, 0),
  });
  const checks = await ctx.db.query("claimChecks").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect();
  for (const check of checks) await ctx.db.delete(check._id);
}

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    doctorId: v.id("doctors"),
    date: v.string(),
    billing: v.union(v.literal("medical_aid"), v.literal("cash")),
    coverageId: v.optional(v.id("coverages")),
    entryId: v.optional(v.id("dailyEntries")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.date, "Service date");
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found.");
    assertPractice(user, patient.practiceId);
    const doctorId =
      user.role === "doctor" && user.doctorId ? user.doctorId : args.doctorId;
    const doctor = await ctx.db.get(doctorId);
    if (!doctor || doctor.practiceId !== patient.practiceId || !doctor.active) {
      throw new Error("Choose an active doctor.");
    }
    let coverageId: Id<"coverages"> | undefined;
    if (args.billing === "medical_aid") {
      coverageId = args.coverageId;
      if (!coverageId) {
        const coverages = await ctx.db
          .query("coverages")
          .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
          .collect();
        coverageId = coverages.find((coverage) => coverage.active)?._id;
      }
      if (!coverageId) {
        throw new Error(
          "This patient has no active medical aid. Add cover, or bill the visit as cash.",
        );
      }
      const coverage = await ctx.db.get(coverageId);
      if (!coverage || coverage.patientId !== patient._id || !coverage.active) {
        throw new Error("The medical aid record is not active.");
      }
      coverageId = coverage._id;
    }
    const visitId = await ctx.db.insert("visits", {
      practiceId: patient.practiceId,
      patientId: patient._id,
      doctorId: doctor._id,
      coverageId,
      date: args.date,
      billing: args.billing,
      status: "open",
    });
    if (args.entryId) {
      const entry = await ctx.db.get(args.entryId);
      if (
        entry &&
        entry.practiceId === patient.practiceId &&
        entry.patientId === patient._id
      ) {
        await ctx.db.patch(entry._id, {
          visitId,
          status: "in_consult",
          doctorId: doctor._id,
        });
      }
    }
    await audit(
      ctx,
      user,
      "Opened a visit",
      `${patient.firstName} ${patient.lastName}`,
    );
    return visitId;
  },
});

export const get = query({
  args: { token: v.string(), visitId: v.id("visits") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const visit = await ctx.db.get(args.visitId);
    if (!visit) return null;
    assertPractice(user, visit.practiceId);
    const [patient, doctor, items, claim, coverage] = await Promise.all([
      ctx.db.get(visit.patientId),
      ctx.db.get(visit.doctorId),
      ctx.db
        .query("visitItems")
        .withIndex("by_visit", (q) => q.eq("visitId", visit._id))
        .collect(),
      ctx.db
        .query("claims")
        .withIndex("by_visit", (q) => q.eq("visitId", visit._id))
        .unique(),
      visit.coverageId ? ctx.db.get(visit.coverageId) : Promise.resolve(null),
    ]);
    const practice = await ctx.db.get(visit.practiceId);
    const kind = practice?.kind ?? "clinic";
    const [tariffs, diagnoses, prices, consents, coverages] = await Promise.all(
      [
        ctx.db
          .query("codes")
          .withIndex("by_type", (q) => q.eq("type", "tariff"))
          .collect(),
        ctx.db
          .query("codes")
          .withIndex("by_type", (q) => q.eq("type", "icd10"))
          .collect(),
        ctx.db
          .query("priceLists")
          .withIndex("by_practice", (q) => q.eq("practiceId", visit.practiceId))
          .collect(),
        ctx.db
          .query("consents")
          .withIndex("by_patient", (q) => q.eq("patientId", visit.patientId))
          .collect(),
        ctx.db
          .query("coverages")
          .withIndex("by_patient", (q) => q.eq("patientId", visit.patientId))
          .collect(),
      ],
    );
    const priceMap = new Map(
      prices.map((price) => [price.tariffCode, price.price]),
    );
    return {
      visit,
      patient,
      doctor,
      coverage,
      coverages: coverages.filter((item) => item.active),
      items,
      claim: claim
        ? {
            id: claim._id,
            status: claim.status,
            reference: claim.reference,
            total: claim.total,
          }
        : null,
      locked: Boolean(claim && LOCKED.has(claim.status)),
      stock: await stockForVisit(ctx, visit.practiceId, visit.date, visit._id),
      customFields: (await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", visit.practiceId)).collect())
        .filter((field) => field.entity === "visit" && field.active)
        .sort((a, b) => a.order - b.order),
      hasBillingConsent: consents.some(
        (consent) =>
          consent.type === "treatment_and_billing" && consent.granted,
      ),
      tariffs: tariffs
        .filter(
          (tariff) =>
            tariff.active &&
            (!tariff.qualification ||
              tariff.qualification === doctor?.qualification),
        )
        .map((tariff) => ({
          code: tariff.code,
          description: tariff.description,
          qualification: tariff.qualification ?? "Any",
          benchmarkCents: tariff.benchmarkCents ?? null,
          price: priceMap.get(tariff.code) ?? tariff.benchmarkCents ?? 0,
        }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      diagnoses: diagnoses
        .filter((code) => {
          if (!code.active) return false;
          const groups: Record<string, string | undefined> = {
            dental: "dental",
            optometry: "optometry",
            radiology: "radiology",
            pathology: "pathology",
            physio: "physio",
            specialist: "specialist",
          };
          const group = groups[kind];
          return group ? code.group === group : !code.group;
        })
        .map((code) => ({ code: code.code, description: code.description }))
        .sort((a, b) => a.code.localeCompare(b.code)),
    };
  },
});

async function stockForVisit(ctx: QueryCtx, practiceId: Id<"practices">, date: string, visitId: Id<"visits">) {
  const [items, batches, moves] = await Promise.all([
    ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("stockMoves").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
  ]);
  const name = new Map(items.map((item) => [item._id as string, item]));
  return {
    available: items
      .filter((item) => item.active)
      .map((item) => ({
        id: item._id,
        name: item.name,
        code: item.code ?? "",
        unit: item.unit,
        sellPrice: item.sellPrice,
        category: item.category,
        onHand: batches.filter((batch) => batch.itemId === item._id && batch.expiry >= date).reduce((sum, batch) => sum + batch.quantity, 0),
      }))
      .filter((item) => item.onHand > 0)
      .sort((a, b) => a.name.localeCompare(b.name)),
    used: moves
      .filter((move) => move.kind === "use" && move.reference === visitId)
      .map((move) => ({ id: move._id, name: name.get(move.itemId)?.name ?? "Item", quantity: -move.quantity, unit: name.get(move.itemId)?.unit ?? "" })),
  };
}

export const saveNotes = mutation({
  args: { token: v.string(), visitId: v.id("visits"), notes: v.string() },
  handler: async (ctx, args) => {
    const { visit } = await visitBundle(ctx, args.token, args.visitId);
    await ctx.db.patch(visit._id, { notes: args.notes.trim() || undefined });
    return visit._id;
  },
});

async function descriptions(
  ctx: MutationCtx,
  tariffCode: string,
  icd10: string,
) {
  const tariff =
    (await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) =>
        q.eq("type", "tariff").eq("code", tariffCode),
      )
      .unique()) ??
    (await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) =>
        q.eq("type", "medicine").eq("code", tariffCode),
      )
      .unique());
  const diagnosis = await ctx.db
    .query("codes")
    .withIndex("by_type_code", (q) =>
      q.eq("type", "icd10").eq("code", icd10.toUpperCase()),
    )
    .unique();
  return {
    description: tariff?.description ?? tariffCode,
    icdDescription: diagnosis?.description ?? "",
  };
}

export const addItem = mutation({
  args: {
    token: v.string(),
    visitId: v.id("visits"),
    tariffCode: v.string(),
    icd10: v.string(),
    secondaryIcd10: v.optional(v.array(v.string())),
    quantity: v.number(),
    amount: v.number(),
  },
  handler: async (ctx, args) => {
    const { user, visit, claim } = await visitBundle(ctx, args.token, args.visitId);
    if (!Number.isInteger(args.quantity) || args.quantity < 1)
      throw new Error("Quantity must be at least 1.");
    if (!Number.isInteger(args.amount) || args.amount < 0)
      throw new Error("Enter a valid amount.");
    const names = await descriptions(
      ctx,
      args.tariffCode.trim(),
      args.icd10.trim(),
    );
    const id = await ctx.db.insert("visitItems", {
      practiceId: visit.practiceId,
      visitId: visit._id,
      tariffCode: args.tariffCode.trim(),
      description: names.description,
      icd10: args.icd10.trim().toUpperCase(),
      secondaryIcd10: secondaryDiagnoses(args.icd10, args.secondaryIcd10 ?? []),
      icdDescription: names.icdDescription,
      quantity: args.quantity,
      amount: args.amount,
    });
    await ctx.db.patch(visit._id, { status: "billed" });
    await reopenChecks(ctx, claim);
    await audit(
      ctx,
      user,
      "Added a service",
      `${args.tariffCode.trim()} on ${visit.date}`,
    );
    return id;
  },
});

export const removeItem = mutation({
  args: { token: v.string(), itemId: v.id("visitItems") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new Error("Service not found.");
    const { claim, visit } = await visitBundle(ctx, args.token, item.visitId);
    if (item.stockItemId) {
      await assertNotInvoiced(ctx, visit._id);
      // Put the medicine back into the batches it came from.
      const moves = (await ctx.db.query("stockMoves").withIndex("by_item", (q) => q.eq("itemId", item.stockItemId!)).collect()).filter(
        (move) => move.reference === item._id && move.kind === "dispense",
      );
      for (const move of moves) {
        const batch = move.batchId ? await ctx.db.get(move.batchId) : null;
        if (batch) await ctx.db.patch(batch._id, { quantity: batch.quantity - move.quantity });
        await ctx.db.insert("stockMoves", {
          practiceId: move.practiceId,
          itemId: move.itemId,
          batchId: move.batchId,
          kind: "restock",
          quantity: -move.quantity,
          unitCost: move.unitCost,
          date: move.date,
          reference: item._id,
          note: "Removed from the visit",
          userId: user._id,
          time: Date.now(),
        });
      }
    }
    await ctx.db.delete(item._id);
    await reopenChecks(ctx, claim);
    await audit(ctx, user, "Removed a service", item.tariffCode);
    return item.visitId;
  },
});

async function assertNotInvoiced(ctx: MutationCtx, visitId: Id<"visits">) {
  const visit = await ctx.db.get(visitId);
  if (!visit || visit.billing !== "cash") return;
  const invoices = await ctx.db.query("invoices").withIndex("by_patient", (q) => q.eq("patientId", visit.patientId)).collect();
  if (invoices.some((invoice) => invoice.visitId === visitId && invoice.status !== "void")) {
    throw new Error("This visit has been invoiced. Void the invoice first to change what was dispensed.");
  }
}

/**
 * Medicine or material from the practice's own stock.
 * Billed: added to the visit (claim or cash invoice) and taken off the shelf.
 * Not billed: taken off the shelf as used in the practice, for example dental materials.
 */
export const dispense = mutation({
  args: {
    token: v.string(),
    visitId: v.id("visits"),
    itemId: v.id("stockItems"),
    quantity: v.number(),
    bill: v.boolean(),
    icd10: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, visit, claim } = await visitBundle(ctx, args.token, args.visitId);
    if (!Number.isInteger(args.quantity) || args.quantity < 1) throw new Error("Quantity must be at least 1.");
    await assertOpen(ctx, visit.practiceId, visit.date);
    const item = await ctx.db.get(args.itemId);
    if (!item || item.practiceId !== visit.practiceId || !item.active) throw new Error("Stock item not found.");
    if (!args.bill) {
      await takeStock(ctx, user, item, args.quantity, "use", visit.date, visit._id);
      await audit(ctx, user, "Used stock in a visit", `${args.quantity} ${item.unit} ${item.name}`);
      return null;
    }
    await assertNotInvoiced(ctx, visit._id);
    if (item.sellPrice <= 0) throw new Error(`${item.name} has no selling price. Set one under Stock, or record it as used and not billed.`);
    const existing = await ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", visit._id)).collect();
    if (existing.some((row) => row.stockItemId === item._id || (item.code && row.tariffCode === item.code))) {
      throw new Error(`${item.name} is already billed on this visit. Remove it and add the full quantity.`);
    }
    let icd10 = (args.icd10 ?? existing[0]?.icd10 ?? "").trim().toUpperCase();
    let icdDescription = existing.find((row) => row.icd10 === icd10)?.icdDescription ?? "";
    if (visit.billing === "medical_aid") {
      if (!item.code) throw new Error(`Add the NAPPI code to ${item.name} before billing it to medical aid.`);
      if (!icd10) throw new Error("Add the consultation and its diagnosis first. Medicine on a claim needs an ICD-10 code.");
      if (!icdDescription) {
        const diagnosis = await ctx.db.query("codes").withIndex("by_type_code", (q) => q.eq("type", "icd10").eq("code", icd10)).unique();
        icdDescription = diagnosis?.description ?? "";
      }
    } else {
      icd10 = icd10 || "";
    }
    const practice = await ctx.db.get(visit.practiceId);
    const amount = item.sellPrice * args.quantity;
    const lineId = await ctx.db.insert("visitItems", {
      practiceId: visit.practiceId,
      visitId: visit._id,
      tariffCode: item.code ?? "STOCK",
      description: `${item.name} × ${args.quantity}`,
      icd10,
      icdDescription,
      quantity: args.quantity,
      amount,
      stockItemId: item._id,
      vat: visit.billing === "cash" && practice?.vatRegistered && item.vatable ? vatIn(amount, practice.vatRate ?? DEFAULT_VAT_RATE) : 0,
    });
    await takeStock(ctx, user, item, args.quantity, "dispense", visit.date, lineId);
    await ctx.db.patch(visit._id, { status: "billed" });
    await reopenChecks(ctx, claim);
    await audit(ctx, user, "Dispensed from stock", `${args.quantity} ${item.unit} ${item.name}`);
    return lineId;
  },
});

export const updateDiagnoses = mutation({
  args: { token: v.string(), itemId: v.id("visitItems"), icd10: v.string(), secondaryIcd10: v.array(v.string()) },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) throw new Error("Service not found.");
    const { user, claim } = await visitBundle(ctx, args.token, item.visitId);
    const icd10 = args.icd10.trim().toUpperCase();
    if (!icd10) throw new Error("Choose a primary diagnosis.");
    const secondaryIcd10 = secondaryDiagnoses(icd10, args.secondaryIcd10);
    const { icdDescription } = await descriptions(ctx, item.tariffCode, icd10);
    await ctx.db.patch(item._id, { icd10, secondaryIcd10, icdDescription });
    await reopenChecks(ctx, claim);
    await audit(ctx, user, "Updated service diagnoses", item.tariffCode);
  },
});
