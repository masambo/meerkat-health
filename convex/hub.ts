import { v } from "convex/values";
import { query } from "./_generated/server";
import { assertRole, BILLING_ROLES, practiceIdOf, requireUser } from "./lib/auth";

const TO_ACTION = new Set(["draft", "validated", "ready", "rejected"]);
const WITH_FUND = new Set(["submitted", "resubmitted", "part_paid"]);

/** Live figures for the cards on the Money page. */
export const money = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const monthStart = `${args.today.slice(0, 8)}01`;
    const [claims, invoices, payments, expenses, cashUps, quotes] = await Promise.all([
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("invoices").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("cashUps").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("quotes").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const liveQuotes = quotes.filter(
      (quote) => quote.status === "accepted" || ((quote.status === "draft" || quote.status === "sent") && quote.validUntil >= args.today),
    );

    const paidOn = new Map<string, number>();
    for (const payment of payments) {
      if (payment.invoiceId) paidOn.set(payment.invoiceId, (paidOn.get(payment.invoiceId) ?? 0) + payment.amount);
    }
    const open = invoices.filter((invoice) => invoice.status === "issued");
    const owed = open.reduce((sum, invoice) => sum + Math.max(invoice.amount - (paidOn.get(invoice._id) ?? 0), 0), 0);
    const overdue = open.filter((invoice) => invoice.dueDate < args.today);
    const thisMonth = payments.filter((payment) => payment.date >= monthStart && payment.date <= args.today);
    const today = payments.filter((payment) => payment.date === args.today);
    const unpaidBills = expenses.filter((expense) => expense.status === "unpaid");
    const lateBills = unpaidBills.filter((expense) => (expense.dueDate ?? expense.date) < args.today);
    const fundOwes = claims.filter((claim) => WITH_FUND.has(claim.status));

    return {
      claimsToAction: claims.filter((claim) => TO_ACTION.has(claim.status)).length,
      claimsRejected: claims.filter((claim) => claim.status === "rejected").length,
      claimsWithFund: fundOwes.length,
      openInvoices: open.length,
      overdueInvoices: overdue.length,
      patientsOwe: owed,
      receivedThisMonth: thisMonth.reduce((sum, payment) => sum + payment.amount, 0),
      paymentsThisMonth: thisMonth.length,
      takenToday: today.reduce((sum, payment) => sum + payment.amount, 0),
      dayClosed: cashUps.some((cashUp) => cashUp.date === args.today),
      unpaidBills: unpaidBills.length,
      unpaidBillsTotal: unpaidBills.reduce((sum, expense) => sum + expense.amount, 0),
      lateBills: lateBills.length,
      openQuotes: liveQuotes.length,
      openQuotesValue: liveQuotes.reduce(
        (sum, quote) => sum + quote.lines.reduce((lines, item) => lines + item.quantity * item.unitPrice, 0),
        0,
      ),
      acceptedQuotes: quotes.filter((quote) => quote.status === "accepted").length,
    };
  },
});
