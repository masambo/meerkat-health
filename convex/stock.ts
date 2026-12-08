import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import {
  assertDate,
  assertRole,
  audit,
  BILLING_ROLES,
  nextNumber,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { addDays, MEDICINES } from "./lib/reference";

const LOW = 10;

function flagFor(expiry: string, quantity: number, today: string, soon: string) {
  if (expiry < today) return "expired" as const;
  if (expiry <= soon) return "expiring" as const;
  if (quantity <= LOW) return "low" as const;
  return "ok" as const;
}

export const summary = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const batches = await ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    const soon = addDays(args.today, 90);
    const rows = batches.map((batch) => ({
      id: batch._id,
      code: batch.code,
      description: batch.description,
      batchNumber: batch.batchNumber,
      expiry: batch.expiry,
      quantity: batch.quantity,
      unitPrice: batch.unitPrice,
      flag: flagFor(batch.expiry, batch.quantity, args.today, soon),
    }));
    return {
      empty: rows.length === 0,
      low: rows.filter((row) => row.flag === "low").length,
      expiring: rows.filter((row) => row.flag === "expiring").length,
      expired: rows.filter((row) => row.flag === "expired").length,
      attention: rows.filter((row) => row.flag !== "ok").sort((a, b) => a.expiry.localeCompare(b.expiry)),
    };
  },
});

export const list = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [batches, medicines, diagnoses] = await Promise.all([
      ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "medicine")).collect(),
      ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "icd10")).collect(),
    ]);
    const soon = addDays(args.today, 90);
    return {
      medicines: medicines
        .filter((item) => item.active)
        .map((item) => ({ code: item.code, description: item.description, price: item.benchmarkCents ?? 0 }))
        .sort((a, b) => a.description.localeCompare(b.description)),
      diagnoses: diagnoses
        .filter((item) => item.active)
        .map((item) => ({ code: item.code, description: item.description }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      batches: batches
        .map((batch) => ({
          id: batch._id,
          code: batch.code,
          description: batch.description,
          batchNumber: batch.batchNumber,
          expiry: batch.expiry,
          quantity: batch.quantity,
          unitPrice: batch.unitPrice,
          flag: flagFor(batch.expiry, batch.quantity, args.today, soon),
        }))
        .sort((a, b) => a.expiry.localeCompare(b.expiry) || a.description.localeCompare(b.description)),
    };
  },
});

export const ensureSamples = mutation({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    assertDemoAllowed();
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "pharmacy") {
      throw new Error("Set the workplace to Pharmacy before loading the shelf.");
    }
    for (const [code, description, benchmarkCents] of MEDICINES) {
      const existing = await ctx.db
        .query("codes")
        .withIndex("by_type_code", (q) => q.eq("type", "medicine").eq("code", code))
        .unique();
      if (!existing) {
        await ctx.db.insert("codes", {
          type: "medicine",
          code,
          description,
          qualification: "Pharmacist",
          benchmarkCents,
          validFrom: "2026-01-01",
          active: true,
        });
      }
    }
    const batches = await ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (batches.length === 0) {
      const samples = [
        ["M-PARA500", "Paracetamol 500 mg tablets", "PARA-26A", addDays(args.today, 400), 40, 2500],
        ["M-AMOX500", "Amoxicillin 500 mg capsules", "AMOX-26B", addDays(args.today, 20), 8, 8500],
        ["M-IBU400", "Ibuprofen 400 mg tablets", "IBU-25C", addDays(args.today, -3), 4, 3200],
        ["M-SALB", "Salbutamol inhaler", "SALB-26D", addDays(args.today, 200), 3, 14500],
        ["M-MET500", "Metformin 500 mg tablets", "MET-26E", addDays(args.today, 500), 24, 4800],
      ] as const;
      for (const [code, description, batchNumber, expiry, quantity, unitPrice] of samples) {
        await ctx.db.insert("stockBatches", { practiceId, code, description, batchNumber, expiry, quantity, unitPrice });
      }
    }
    const doctors = await ctx.db.query("doctors").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (!doctors.some((doctor) => doctor.qualification === "Pharmacist" && doctor.active)) {
      await ctx.db.insert("doctors", {
        practiceId,
        name: "Sample Pharmacist",
        qualification: "Pharmacist",
        providerNumber: "0005550000001",
        active: true,
      });
    }
    await audit(ctx, user, "Loaded the sample shelf", practice.name);
    return { loaded: true as const };
  },
});

export const receive = mutation({
  args: {
    token: v.string(),
    code: v.string(),
    batchNumber: v.string(),
    expiry: v.string(),
    quantity: v.number(),
    unitPrice: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.expiry, "Expiry");
    if (!Number.isInteger(args.quantity) || args.quantity < 1) throw new Error("Quantity must be at least 1.");
    if (!Number.isInteger(args.unitPrice) || args.unitPrice < 1) throw new Error("Enter a unit price.");
    const practiceId = practiceIdOf(user);
    const code = args.code.trim();
    const medicine = await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) => q.eq("type", "medicine").eq("code", code))
      .unique();
    if (!medicine?.active) throw new Error("Choose a medicine from the sample list.");
    const linked = (await ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).find(
      (item) => item.code === code,
    );
    const id = await ctx.db.insert("stockBatches", {
      practiceId,
      itemId: linked?._id,
      unitCost: linked?.lastCost,
      code,
      description: medicine.description,
      batchNumber: args.batchNumber.trim() || "NO-BATCH",
      expiry: args.expiry,
      quantity: args.quantity,
      unitPrice: args.unitPrice,
    });
    await audit(ctx, user, "Received stock", `${medicine.description} ${args.batchNumber.trim()}`);
    return id;
  },
});

export const dispense = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    batchId: v.id("stockBatches"),
    quantity: v.number(),
    billing: v.union(v.literal("cash"), v.literal("medical_aid")),
    icd10: v.optional(v.string()),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.today, "Today");
    if (!Number.isInteger(args.quantity) || args.quantity < 1) throw new Error("Quantity must be at least 1.");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "pharmacy") throw new Error("Dispensing belongs to a pharmacy workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.practiceId !== practiceId) throw new Error("That batch is not on this shelf.");
    if (batch.expiry < args.today) throw new Error("This batch has expired. Do not dispense it.");
    if (batch.quantity < args.quantity) throw new Error(`Only ${batch.quantity} left in this batch.`);
    const doctors = await ctx.db.query("doctors").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    const pharmacist = doctors.find((doctor) => doctor.qualification === "Pharmacist" && doctor.active);
    if (!pharmacist) throw new Error("Add a pharmacist under Practice before dispensing.");
    let coverageId = undefined;
    let icd10 = "";
    let icdDescription = "";
    if (args.billing === "medical_aid") {
      const coverages = await ctx.db.query("coverages").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect();
      const coverage = coverages.find((item) => item.active);
      if (!coverage) throw new Error("This patient has no active medical aid. Dispense as cash, or add cover.");
      coverageId = coverage._id;
      icd10 = (args.icd10 ?? "").trim().toUpperCase();
      if (!icd10) throw new Error("A medical-aid dispense needs an ICD-10 code.");
      const diagnosis = await ctx.db
        .query("codes")
        .withIndex("by_type_code", (q) => q.eq("type", "icd10").eq("code", icd10))
        .unique();
      if (!diagnosis?.active) throw new Error("That ICD-10 code is not in the pilot list.");
      icdDescription = diagnosis.description;
    }
    await ctx.db.patch(batch._id, { quantity: batch.quantity - args.quantity });
    if (batch.itemId) {
      await ctx.db.insert("stockMoves", {
        practiceId,
        itemId: batch.itemId,
        batchId: batch._id,
        kind: "dispense",
        quantity: -args.quantity,
        unitCost: batch.unitCost ?? 0,
        date: args.today,
        userId: user._id,
        time: Date.now(),
      });
    }
    const visitId = await ctx.db.insert("visits", {
      practiceId,
      patientId: patient._id,
      doctorId: pharmacist._id,
      coverageId,
      date: args.today,
      billing: args.billing,
      status: "billed",
      notes: `Dispensed ${batch.description}, batch ${batch.batchNumber}.`,
    });
    const amount = batch.unitPrice * args.quantity;
    await ctx.db.insert("visitItems", {
      practiceId,
      visitId,
      tariffCode: batch.code,
      description: batch.description,
      icd10,
      icdDescription,
      quantity: args.quantity,
      amount,
    });
    let invoiceId = undefined;
    if (args.billing === "cash") {
      const year = Number(args.today.slice(0, 4));
      const next = await nextNumber(ctx, practiceId, `invoice-${year}`, 1);
      invoiceId = await ctx.db.insert("invoices", {
        practiceId,
        patientId: patient._id,
        visitId,
        number: `INV-${year}-${String(next).padStart(4, "0")}`,
        kind: "cash",
        amount,
        status: "issued",
        issuedAt: Date.now(),
        dueDate: args.today,
      });
    }
    await audit(ctx, user, "Dispensed medicine", `${batch.description} for ${patient.firstName} ${patient.lastName}`);
    return { visitId, invoiceId: invoiceId ?? null, billing: args.billing };
  },
});
