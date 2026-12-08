import { v } from "convex/values";
import { assertOpen } from "./lib/period";
import { paymentMethod } from "./lib/money";
import { receiptNumber } from "./finance";
import { Doc, Id } from "./_generated/dataModel";
import { MutationCtx, mutation, query } from "./_generated/server";
import {
  assertDate,
  assertRole,
  audit,
  BILLING_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";

async function paidToward(ctx: MutationCtx, claimId: Id<"claims">) {
  const payments = await ctx.db.query("payments").withIndex("by_claim", (q) => q.eq("claimId", claimId)).collect();
  return payments.reduce((sum, payment) => sum + payment.amount, 0);
}

export async function refreshClaimStatus(ctx: MutationCtx, claim: Doc<"claims">, user: Doc<"users">) {
  if (["rejected", "written_off", "draft", "validated", "ready"].includes(claim.status)) return;
  const paid = await paidToward(ctx, claim._id);
  const status = paid <= 0 ? claim.status : paid >= claim.total ? "paid" : "part_paid";
  if (status !== claim.status) {
    await ctx.db.patch(claim._id, { status });
    await ctx.db.insert("claimEvents", {
      practiceId: claim.practiceId,
      claimId: claim._id,
      status,
      note: status === "paid" ? "Payment matches the claim total." : "Part payment recorded.",
      time: Date.now(),
      userId: user._id,
    });
  }
}

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [payments, patients, claims] = await Promise.all([
      ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const references = new Map(claims.map((claim) => [claim._id, claim.reference]));
    const rows = payments
      .map((payment) => ({
        id: payment._id,
        amount: payment.amount,
        date: payment.date,
        source: payment.source,
        payrunReference: payment.payrunReference ?? "",
        note: payment.note ?? "",
        claimId: payment.claimId ?? null,
        patientId: payment.patientId,
        patientName: names.get(payment.patientId) ?? "Patient",
        claimReference: payment.claimId ? references.get(payment.claimId) ?? "" : "",
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
    const paid = new Map<string, number>();
    for (const payment of payments) {
      if (!payment.claimId) continue;
      paid.set(payment.claimId, (paid.get(payment.claimId) ?? 0) + payment.amount);
    }
    const now = Date.now();
    const ageing = [
      { bucket: "0–30 days", count: 0, total: 0 },
      { bucket: "31–60 days", count: 0, total: 0 },
      { bucket: "61+ days", count: 0, total: 0 },
    ];
    const open = claims
      .filter((claim) => ["submitted", "part_paid", "resubmitted"].includes(claim.status))
      .map((claim) => {
        const outstanding = claim.total - (paid.get(claim._id) ?? 0);
        const age = Math.floor((now - (claim.submittedAt ?? claim._creationTime)) / 86_400_000);
        return {
          id: claim._id,
          reference: claim.reference,
          patientName: names.get(claim.patientId) ?? "Patient",
          outstanding,
          age,
          status: claim.status,
        };
      })
      .filter((claim) => claim.outstanding > 0);
    for (const claim of open) {
      const index = claim.age <= 30 ? 0 : claim.age <= 60 ? 1 : 2;
      ageing[index].count += 1;
      ageing[index].total += claim.outstanding;
    }
    return {
      payments: rows,
      ageing,
      unmatched: rows.filter((payment) => !payment.claimId),
      open: open.sort((a, b) => b.age - a.age),
    };
  },
});

export const record = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    claimId: v.optional(v.id("claims")),
    invoiceId: v.optional(v.id("invoices")),
    amount: v.number(),
    date: v.string(),
    source: v.union(v.literal("medical_aid"), v.literal("patient"), v.literal("payrun")),
    payrunReference: v.optional(v.string()),
    note: v.optional(v.string()),
    method: v.optional(paymentMethod),
    reference: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Payment date");
    if (!Number.isInteger(args.amount) || args.amount <= 0) throw new Error("Enter a payment amount.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceIdOf(user)) throw new Error("Patient not found.");
    await assertOpen(ctx, patient.practiceId, args.date);
    let claim: Doc<"claims"> | null = null;
    if (args.claimId) {
      claim = await ctx.db.get(args.claimId);
      if (!claim || claim.practiceId !== patient.practiceId || claim.patientId !== patient._id) {
        throw new Error("Claim not found for this patient.");
      }
    }
    if (args.invoiceId) {
      const invoice = await ctx.db.get(args.invoiceId);
      if (!invoice || invoice.patientId !== patient._id) throw new Error("Invoice not found.");
    }
    const id = await ctx.db.insert("payments", {
      practiceId: patient.practiceId,
      patientId: patient._id,
      claimId: args.claimId,
      invoiceId: args.invoiceId,
      amount: args.amount,
      date: args.date,
      source: args.source,
      payrunReference: args.payrunReference?.trim() || undefined,
      note: args.note?.trim() || undefined,
      method: args.method ?? (args.source === "patient" ? "cash" : "eft"),
      reference: args.reference?.trim() || undefined,
      receiptNumber: args.source === "patient" ? await receiptNumber(ctx, patient.practiceId, args.date) : undefined,
      receivedBy: user._id,
    });
    if (claim) await refreshClaimStatus(ctx, claim, user);
    if (args.invoiceId) {
      const invoice = await ctx.db.get(args.invoiceId);
      if (invoice && invoice.status === "issued") {
        const related = (await ctx.db.query("payments").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect())
          .filter((payment) => payment.invoiceId === invoice._id)
          .reduce((sum, payment) => sum + payment.amount, 0);
        if (related >= invoice.amount) await ctx.db.patch(invoice._id, { status: "paid" });
      }
    }
    await audit(ctx, user, "Recorded a payment", claim?.reference ?? `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const match = mutation({
  args: { token: v.string(), paymentId: v.id("payments"), claimId: v.id("claims") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const payment = await ctx.db.get(args.paymentId);
    const claim = await ctx.db.get(args.claimId);
    if (!payment || !claim || payment.practiceId !== practiceIdOf(user) || claim.practiceId !== payment.practiceId) {
      throw new Error("Payment or claim not found.");
    }
    await ctx.db.patch(payment._id, { claimId: claim._id, patientId: claim.patientId });
    await refreshClaimStatus(ctx, claim, user);
    await audit(ctx, user, "Matched a payment to a claim", claim.reference);
    return payment._id;
  },
});

export const importPayrun = mutation({
  args: { token: v.string(), csv: v.string(), payrunReference: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Payment date");
    const practiceId = practiceIdOf(user);
    const reference = args.payrunReference.trim();
    if (!reference) throw new Error("Enter the payrun reference.");
    const claims = await ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    const byReference = new Map(claims.map((claim) => [claim.reference.toUpperCase(), claim]));
    let matched = 0;
    const unmatched: string[] = [];
    for (const line of args.csv.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.toLowerCase().startsWith("claim")) continue;
      const [rawReference, rawAmount] = trimmed.split(",").map((part) => part.trim());
      if (!rawReference || !rawAmount) continue;
      const claim = byReference.get(rawReference.toUpperCase());
      const amount = Math.round(Number(rawAmount.replace(/[N$\s,]/g, "")) * 100);
      if (!claim || !Number.isInteger(amount) || amount <= 0) {
        unmatched.push(rawReference);
        continue;
      }
      const existing = await ctx.db.query("payments").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect();
      if (existing.some((payment) => payment.payrunReference === reference && payment.amount === amount)) {
        matched += 1;
        continue;
      }
      await ctx.db.insert("payments", {
        practiceId,
        claimId: claim._id,
        patientId: claim.patientId,
        amount,
        date: args.date,
        source: "payrun",
        payrunReference: reference,
      });
      await refreshClaimStatus(ctx, claim, user);
      matched += 1;
    }
    await audit(ctx, user, "Imported a payrun", reference);
    return { matched, unmatched };
  },
});
