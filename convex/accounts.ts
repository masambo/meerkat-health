import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { query, QueryCtx } from "./_generated/server";
import {
  assertDate,
  assertPractice,
  assertRole,
  BILLING_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { windhoekToday } from "./lib/reference";

const BUCKETS = ["Not yet due", "1–30 days", "31–60 days", "61–90 days", "90+ days"] as const;
const AID_BUCKETS = ["0–30 days", "31–60 days", "61–90 days", "90+ days"] as const;
const OPEN_CLAIM = ["submitted", "part_paid", "resubmitted"];

function daysBetween(from: string, to: string) {
  const parse = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.floor((parse(to) - parse(from)) / 86_400_000);
}

function overdueBucket(dueDate: string, today: string) {
  const late = daysBetween(dueDate, today);
  if (late <= 0) return 0;
  if (late <= 30) return 1;
  if (late <= 60) return 2;
  if (late <= 90) return 3;
  return 4;
}

function ageBucket(age: number) {
  return age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3;
}

async function practiceData(ctx: QueryCtx, practiceId: Id<"practices">) {
  const [patients, invoices, payments, claims, coverages] = await Promise.all([
    ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("invoices").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("coverages").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
  ]);
  const paidByInvoice = new Map<string, number>();
  const paidByClaim = new Map<string, number>();
  for (const payment of payments) {
    if (payment.invoiceId) paidByInvoice.set(payment.invoiceId, (paidByInvoice.get(payment.invoiceId) ?? 0) + payment.amount);
    if (payment.claimId) paidByClaim.set(payment.claimId, (paidByClaim.get(payment.claimId) ?? 0) + payment.amount);
  }
  return {
    patients,
    invoices,
    payments,
    claims,
    names: new Map(patients.map((patient) => [patient._id as string, `${patient.firstName} ${patient.lastName}`])),
    funds: new Map(coverages.map((coverage) => [coverage._id as string, coverage.fund])),
    paidByInvoice,
    paidByClaim,
  };
}

export const debtors = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.today, "Today");
    const data = await practiceData(ctx, practiceIdOf(user));

    const patientRows = new Map<
      string,
      { patientId: Id<"patients">; patientName: string; phone: string; buckets: number[]; total: number; invoices: number; oldestDue: string }
    >();
    const patientTotals = BUCKETS.map((label) => ({ label, total: 0 }));
    for (const invoice of data.invoices) {
      if (invoice.status !== "issued") continue;
      const outstanding = invoice.amount - (data.paidByInvoice.get(invoice._id) ?? 0);
      if (outstanding <= 0) continue;
      const bucket = overdueBucket(invoice.dueDate, args.today);
      const patient = data.patients.find((item) => item._id === invoice.patientId);
      const row = patientRows.get(invoice.patientId) ?? {
        patientId: invoice.patientId,
        patientName: data.names.get(invoice.patientId) ?? "Patient",
        phone: patient?.phone ?? "",
        buckets: BUCKETS.map(() => 0),
        total: 0,
        invoices: 0,
        oldestDue: invoice.dueDate,
      };
      row.buckets[bucket] += outstanding;
      row.total += outstanding;
      row.invoices += 1;
      if (invoice.dueDate < row.oldestDue) row.oldestDue = invoice.dueDate;
      patientRows.set(invoice.patientId, row);
      patientTotals[bucket].total += outstanding;
    }

    const fundRows = new Map<string, { fund: string; buckets: number[]; total: number; claims: number }>();
    const fundTotals = AID_BUCKETS.map((label) => ({ label, total: 0 }));
    for (const claim of data.claims) {
      if (!OPEN_CLAIM.includes(claim.status)) continue;
      const outstanding = claim.total - (data.paidByClaim.get(claim._id) ?? 0);
      if (outstanding <= 0) continue;
      const submitted = windhoekToday(claim.submittedAt ?? claim._creationTime);
      const bucket = ageBucket(daysBetween(submitted, args.today));
      const fund = (claim.coverageId && data.funds.get(claim.coverageId)) || "Unknown fund";
      const row = fundRows.get(fund) ?? { fund, buckets: AID_BUCKETS.map(() => 0), total: 0, claims: 0 };
      row.buckets[bucket] += outstanding;
      row.total += outstanding;
      row.claims += 1;
      fundRows.set(fund, row);
      fundTotals[bucket].total += outstanding;
    }

    return {
      patientBuckets: [...BUCKETS],
      aidBuckets: [...AID_BUCKETS],
      patients: [...patientRows.values()].sort((a, b) => b.total - a.total),
      patientTotals,
      patientTotal: patientTotals.reduce((sum, item) => sum + item.total, 0),
      funds: [...fundRows.values()].sort((a, b) => b.total - a.total),
      fundTotals,
      fundTotal: fundTotals.reduce((sum, item) => sum + item.total, 0),
    };
  },
});

type Line = { date: string; description: string; reference: string; debit: number; credit: number };

export const statement = query({
  args: { token: v.string(), patientId: v.id("patients"), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found.");
    assertPractice(user, patient.practiceId);
    const practice = await ctx.db.get(patient.practiceId);
    const [invoices, payments, claims, coverages] = await Promise.all([
      ctx.db.query("invoices").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect(),
      ctx.db.query("payments").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect(),
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", patient.practiceId)).collect(),
      ctx.db.query("coverages").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect(),
    ]);
    const invoiceNumbers = new Map(invoices.map((invoice) => [invoice._id as string, invoice.number]));
    const lines: Line[] = [];
    for (const invoice of invoices) {
      if (invoice.status === "void") continue;
      lines.push({
        date: windhoekToday(invoice.issuedAt),
        description: invoice.kind === "copay" ? "Medical aid shortfall" : "Consultation and services",
        reference: invoice.number,
        debit: invoice.amount,
        credit: 0,
      });
    }
    for (const payment of payments) {
      // Patient account: what the patient paid, not medical aid settlements of claims.
      if (payment.source !== "patient" && !payment.invoiceId) continue;
      lines.push({
        date: payment.date,
        description: "Payment received, thank you",
        reference: (payment.invoiceId && invoiceNumbers.get(payment.invoiceId)) || payment.payrunReference || "",
        debit: 0,
        credit: payment.amount,
      });
    }
    lines.sort((a, b) => a.date.localeCompare(b.date) || b.debit - a.debit);
    let balance = 0;
    const withBalance = lines.map((line) => {
      balance += line.debit - line.credit;
      return { ...line, balance };
    });
    const paidByClaim = new Map<string, number>();
    for (const payment of payments) {
      if (payment.claimId) paidByClaim.set(payment.claimId, (paidByClaim.get(payment.claimId) ?? 0) + payment.amount);
    }
    const atAid = claims
      .filter((claim) => claim.patientId === patient._id && OPEN_CLAIM.includes(claim.status))
      .map((claim) => ({
        reference: claim.reference,
        fund: coverages.find((coverage) => coverage._id === claim.coverageId)?.fund ?? "Medical aid",
        outstanding: claim.total - (paidByClaim.get(claim._id) ?? 0),
      }))
      .filter((claim) => claim.outstanding > 0);
    const due = BUCKETS.map((label) => ({ label, total: 0 }));
    for (const invoice of invoices) {
      if (invoice.status !== "issued") continue;
      const paid = payments.filter((payment) => payment.invoiceId === invoice._id).reduce((sum, p) => sum + p.amount, 0);
      if (invoice.amount - paid > 0) due[overdueBucket(invoice.dueDate, args.today)].total += invoice.amount - paid;
    }
    const cover = coverages.find((coverage) => coverage.active);
    return {
      practice: practice
        ? {
            name: practice.name,
            practiceNumber: practice.practiceNumber,
            address: practice.address,
            city: practice.city,
            phone: practice.phone,
            email: practice.email,
          }
        : null,
      patient: {
        name: `${patient.firstName} ${patient.lastName}`,
        address: patient.address ?? "",
        phone: patient.phone,
        email: patient.email ?? "",
        cover: cover ? `${cover.fund} · ${cover.memberNumber} · ${cover.dependantCode}` : "Cash patient",
      },
      lines: withBalance,
      balance,
      ageing: due,
      atAid,
    };
  },
});

export const journal = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.from, "From");
    assertDate(args.to, "To");
    const practiceId = practiceIdOf(user);
    const data = await practiceData(ctx, practiceId);
    const events = await ctx.db.query("claimEvents").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    const claimsById = new Map(data.claims.map((claim) => [claim._id as string, claim]));
    const invoiceById = new Map(data.invoices.map((invoice) => [invoice._id as string, invoice]));
    const inRange = (date: string) => date >= args.from && date <= args.to;
    const fundOf = (claim: Doc<"claims"> | undefined) =>
      (claim?.coverageId && data.funds.get(claim.coverageId)) || "Medical aid";
    const rows: {
      date: string;
      type: string;
      reference: string;
      patient: string;
      account: string;
      debit: number;
      credit: number;
    }[] = [];
    for (const claim of data.claims) {
      if (!claim.submittedAt) continue;
      const date = windhoekToday(claim.submittedAt);
      if (!inRange(date)) continue;
      rows.push({
        date,
        type: "Claim submitted",
        reference: claim.reference,
        patient: data.names.get(claim.patientId) ?? "",
        account: fundOf(claim),
        debit: claim.total,
        credit: 0,
      });
    }
    for (const invoice of data.invoices) {
      const date = windhoekToday(invoice.issuedAt);
      if (!inRange(date) || invoice.status === "void") continue;
      rows.push({
        date,
        type: invoice.kind === "copay" ? "Shortfall invoice" : "Cash invoice",
        reference: invoice.number,
        patient: data.names.get(invoice.patientId) ?? "",
        account: "Patient",
        debit: invoice.amount,
        credit: 0,
      });
    }
    for (const payment of data.payments) {
      if (!inRange(payment.date)) continue;
      const claim = payment.claimId ? claimsById.get(payment.claimId) : undefined;
      const invoice = payment.invoiceId ? invoiceById.get(payment.invoiceId) : undefined;
      rows.push({
        date: payment.date,
        type: payment.source === "patient" ? "Patient payment" : "Medical aid payment",
        reference: claim?.reference ?? invoice?.number ?? payment.payrunReference ?? "",
        patient: data.names.get(payment.patientId) ?? "",
        account: payment.source === "patient" ? "Patient" : fundOf(claim),
        debit: 0,
        credit: payment.amount,
      });
    }
    const expenses = await ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    for (const expense of expenses) {
      if (expense.status === "void") continue;
      if (inRange(expense.date)) {
        rows.push({
          date: expense.date,
          type: expense.stock ? "Stock purchase" : `Expense · ${expense.category}`,
          reference: expense.reference ?? "",
          patient: "",
          account: expense.payee,
          debit: 0,
          credit: expense.amount,
        });
      }
      if (expense.status === "paid" && expense.paidOn && inRange(expense.paidOn)) {
        rows.push({
          date: expense.paidOn,
          type: `Supplier paid (${expense.method ?? "eft"})`,
          reference: expense.reference ?? "",
          patient: "",
          account: expense.payee,
          debit: expense.amount,
          credit: 0,
        });
      }
    }
    for (const event of events) {
      if (event.status !== "written_off") continue;
      const date = windhoekToday(event.time);
      const claim = claimsById.get(event.claimId);
      if (!inRange(date) || !claim) continue;
      const amount = claim.total - (data.paidByClaim.get(claim._id) ?? 0);
      if (amount <= 0) continue;
      rows.push({
        date,
        type: "Write-off",
        reference: claim.reference,
        patient: data.names.get(claim.patientId) ?? "",
        account: fundOf(claim),
        debit: 0,
        credit: amount,
      });
    }
    return rows.sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
  },
});
