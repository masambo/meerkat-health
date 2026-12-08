import { v } from "convex/values";
import { assertOpen } from "./lib/period";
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
import { balanceText, CONSENT_SMS } from "./lib/reference";

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [invoices, patients, payments] = await Promise.all([
      ctx.db.query("invoices").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const paid = new Map<string, number>();
    for (const payment of payments) if (payment.invoiceId) paid.set(payment.invoiceId, (paid.get(payment.invoiceId) ?? 0) + payment.amount);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return invoices
      .map((invoice) => ({
        ...invoice,
        patientName: names.get(invoice.patientId) ?? "Patient",
        paid: paid.get(invoice._id) ?? 0,
        balance: invoice.status === "void" ? 0 : invoice.amount - (paid.get(invoice._id) ?? 0),
      }))
      .sort((a, b) => b.issuedAt - a.issuedAt);
  },
});

async function invoiceNumber(ctx: Parameters<typeof nextNumber>[0], practiceId: Parameters<typeof nextNumber>[1], today: string) {
  const year = Number(today.slice(0, 4));
  const next = await nextNumber(ctx, practiceId, `invoice-${year}`, 1);
  return `INV-${year}-${String(next).padStart(4, "0")}`;
}

export const issueShortfall = mutation({
  args: { token: v.string(), claimId: v.id("claims"), dueDate: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.dueDate, "Due date");
    assertDate(args.today, "Today");
    const claim = await ctx.db.get(args.claimId);
    if (!claim || claim.practiceId !== practiceIdOf(user)) throw new Error("Claim not found.");
    await assertOpen(ctx, claim.practiceId, args.today);
    const payments = await ctx.db.query("payments").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect();
    const outstanding = claim.total - payments.reduce((sum, payment) => sum + payment.amount, 0);
    if (outstanding <= 0) throw new Error("This claim has no shortfall to invoice.");
    const existing = await ctx.db.query("invoices").withIndex("by_patient", (q) => q.eq("patientId", claim.patientId)).collect();
    if (existing.some((invoice) => invoice.claimId === claim._id && invoice.status === "issued")) {
      throw new Error("An open shortfall invoice already exists for this claim.");
    }
    const id = await ctx.db.insert("invoices", {
      practiceId: claim.practiceId,
      patientId: claim.patientId,
      claimId: claim._id,
      visitId: claim.visitId,
      number: await invoiceNumber(ctx, claim.practiceId, args.today),
      kind: "copay",
      amount: outstanding,
      status: "issued",
      issuedAt: Date.now(),
      dueDate: args.dueDate,
    });
    await audit(ctx, user, "Issued a shortfall invoice", claim.reference);
    return id;
  },
});

export const issueCash = mutation({
  args: { token: v.string(), visitId: v.id("visits"), dueDate: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.dueDate, "Due date");
    assertDate(args.today, "Today");
    const visit = await ctx.db.get(args.visitId);
    if (!visit || visit.practiceId !== practiceIdOf(user)) throw new Error("Visit not found.");
    await assertOpen(ctx, visit.practiceId, args.today);
    if (visit.billing !== "cash") throw new Error("This visit is billed to medical aid. Invoice the shortfall from the claim instead.");
    const items = await ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", visit._id)).collect();
    const amount = items.reduce((sum, item) => sum + item.amount, 0);
    if (amount <= 0) throw new Error("Add services before issuing an invoice.");
    const existing = await ctx.db.query("invoices").withIndex("by_patient", (q) => q.eq("patientId", visit.patientId)).collect();
    if (existing.some((invoice) => invoice.visitId === visit._id && invoice.status !== "void")) {
      throw new Error("This visit already has an invoice.");
    }
    const id = await ctx.db.insert("invoices", {
      practiceId: visit.practiceId,
      patientId: visit.patientId,
      visitId: visit._id,
      number: await invoiceNumber(ctx, visit.practiceId, args.today),
      kind: "cash",
      amount,
      vat: items.reduce((sum, item) => sum + (item.vat ?? 0), 0),
      status: "issued",
      issuedAt: Date.now(),
      dueDate: args.dueDate,
    });
    await ctx.db.patch(visit._id, { status: "billed" });
    await audit(ctx, user, "Issued a cash invoice", id);
    return id;
  },
});

export const voidInvoice = mutation({
  args: { token: v.string(), invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.practiceId !== practiceIdOf(user)) throw new Error("Invoice not found.");
    if (invoice.status === "paid") throw new Error("A paid invoice cannot be voided.");
    await assertOpen(ctx, invoice.practiceId, new Date(invoice.issuedAt).toISOString().slice(0, 10));
    await ctx.db.patch(invoice._id, { status: "void" });
    await audit(ctx, user, "Voided an invoice", invoice.number);
    return invoice._id;
  },
});

export const sendReminder = mutation({
  args: { token: v.string() , invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.practiceId !== practiceIdOf(user)) throw new Error("Invoice not found.");
    if (invoice.status !== "issued") throw new Error("Only an open invoice can be reminded.");
    const patient = await ctx.db.get(invoice.patientId);
    if (!patient?.phone) throw new Error("Add a phone number before sending an SMS.");
    if (patient.smsOptOut) throw new Error("This patient has opted out of SMS.");
    const consents = await ctx.db.query("consents").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect();
    const allowed = consents.some((consent) => consent.type === CONSENT_SMS && consent.granted);
    if (!allowed) throw new Error("Record SMS consent before sending a reminder.");
    const id = await ctx.db.insert("messages", {
      practiceId: invoice.practiceId,
      patientId: patient._id,
      invoiceId: invoice._id,
      text: balanceText(invoice.number, invoice.amount),
      status: "queued",
      time: Date.now(),
      channel: "sms",
    });
    await audit(ctx, user, "Queued an SMS reminder", invoice.number);
    return id;
  },
});
