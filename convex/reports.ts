import { v } from "convex/values";
import { query } from "./_generated/server";
import { assertRole, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";
import { addDays } from "./lib/reference";

/** "2026-12" and the five months before it, oldest first. */
function lastMonths(today: string, count: number) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - (count - 1 - index), 1));
    return date.toISOString().slice(0, 7);
  });
}

export const home = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    if (user.role === "platform_admin") return { kind: "platform" as const };
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const month = args.today.slice(0, 7);
    const [entries, claims, payments, patients, invoices, appointments, doctors] = await Promise.all([
      ctx.db.query("dailyEntries").withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId).eq("date", args.today)).collect(),
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("invoices").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db
        .query("appointments")
        .withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId).gte("date", `${month}-01`).lte("date", addDays(args.today, 45)))
        .collect(),
      ctx.db.query("doctors").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const months = lastMonths(args.today, 6);
    const previous = months[months.length - 2];
    const sameDayLastMonth = `${previous}-${args.today.slice(8, 10)}`;
    const doctorNames = new Map(doctors.map((doctor) => [doctor._id as string, doctor.name]));
    const live = appointments.filter((item) => item.status === "booked" || item.status === "arrived");
    const monthStart = Date.parse(`${month}-01T00:00:00Z`);
    const lastMonthStart = Date.parse(`${previous}-01T00:00:00Z`);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const openInvoices = invoices.filter((invoice) => invoice.status === "issued");
    const overdue = openInvoices.filter((invoice) => invoice.dueDate < args.today);
    const rank = { in_consult: 0, arrived: 1, expected: 2, done: 3 };
    return {
      kind: "practice" as const,
      arrivals: entries.filter((entry) => entry.status === "arrived" || entry.status === "in_consult").length,
      expected: entries.filter((entry) => entry.status === "expected").length,
      done: entries.filter((entry) => entry.status === "done").length,
      claimsWaiting: claims.filter((claim) => claim.status === "rejected" || claim.status === "ready" || claim.status === "validated" || claim.status === "draft").length,
      monthIncome: payments.filter((payment) => payment.date.startsWith(month)).reduce((sum, payment) => sum + payment.amount, 0),
      openInvoices: openInvoices.length,
      openAmount: openInvoices.reduce((sum, invoice) => sum + invoice.amount, 0),
      overdueInvoices: overdue.length,
      overdueAmount: overdue.reduce((sum, invoice) => sum + invoice.amount, 0),
      incomeByMonth: months.map((key) => ({
        month: key,
        amount: payments.filter((payment) => payment.date.startsWith(key)).reduce((sum, payment) => sum + payment.amount, 0),
      })),
      lastMonthToDate: payments
        .filter((payment) => payment.date.startsWith(previous) && payment.date <= sameDayLastMonth)
        .reduce((sum, payment) => sum + payment.amount, 0),
      patientCount: patients.length,
      newPatients: patients.filter((patient) => patient._creationTime >= monthStart).length,
      newPatientsLastMonth: patients.filter((patient) => patient._creationTime >= lastMonthStart && patient._creationTime < monthStart).length,
      bookedDays: [...new Set(live.filter((item) => item.date.startsWith(month)).map((item) => item.date))],
      upcoming: live
        .filter((item) => item.date >= args.today)
        .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
        .slice(0, 4)
        .map((item) => ({
          id: item._id,
          patientId: item.patientId,
          patientName: names.get(item.patientId) ?? "Patient",
          doctorName: doctorNames.get(item.doctorId) ?? "",
          date: item.date,
          start: item.start,
          minutes: item.minutes,
          reason: item.reason ?? "",
          status: item.status,
        })),
      today: entries
        .slice()
        .sort((a, b) => rank[a.status] - rank[b.status])
        .slice(0, 5)
        .map((entry) => ({
          id: entry._id,
          patientId: entry.patientId,
          patientName: names.get(entry.patientId) ?? "Patient",
          status: entry.status,
        })),
    };
  },
});

export const summary = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["practice_admin", "secretary"]);
    const practiceId = practiceIdOf(user);
    const [claims, visits, payments, rejections] = await Promise.all([
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("visits").withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("rejections").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const visitDate = new Map(visits.map((visit) => [visit._id, visit.date]));
    const inRange = claims.filter((claim) => {
      const date = visitDate.get(claim.visitId) ?? "";
      return date >= args.from && date <= args.to;
    });
    const statuses = ["draft", "validated", "ready", "submitted", "paid", "part_paid", "rejected", "resubmitted", "written_off"];
    const byStatus = statuses.map((status) => ({
      status,
      count: inRange.filter((claim) => claim.status === status).length,
      total: inRange.filter((claim) => claim.status === status).reduce((sum, claim) => sum + claim.total, 0),
    }));
    const reasonMap = new Map<string, number>();
    for (const rejection of rejections) {
      const claim = claims.find((item) => item._id === rejection.claimId);
      const date = claim ? visitDate.get(claim.visitId) ?? "" : "";
      if (date < args.from || date > args.to) continue;
      reasonMap.set(rejection.reason, (reasonMap.get(rejection.reason) ?? 0) + 1);
    }
    const incomePayments = payments.filter((payment) => payment.date >= args.from && payment.date <= args.to);
    const sources = ["medical_aid", "patient", "payrun"] as const;
    return {
      byStatus: byStatus.filter((row) => row.count > 0),
      rejections: [...reasonMap.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
      income: sources.map((source) => ({
        source,
        amount: incomePayments.filter((payment) => payment.source === source).reduce((sum, payment) => sum + payment.amount, 0),
      })),
      incomeTotal: incomePayments.reduce((sum, payment) => sum + payment.amount, 0),
      claimCount: inRange.length,
    };
  },
});

export const audit = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["practice_admin"]);
    const practiceId = practiceIdOf(user);
    const [rows, people] = await Promise.all([
      ctx.db.query("auditLog").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("users").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(people.map((person) => [person._id, person.name]));
    return rows
      .sort((a, b) => b.time - a.time)
      .slice(0, 200)
      .map((row) => ({
        id: row._id,
        time: row.time,
        action: row.action,
        record: row.record,
        userName: names.get(row.userId) ?? "Staff",
      }));
  },
});
