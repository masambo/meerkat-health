import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  assertDate,
  assertPractice,
  assertRole,
  audit,
  BILLING_ROLES,
  CLINICAL_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";

export const list = query({
  args: { token: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.date, "Date");
    const practiceId = practiceIdOf(user);
    const entries = await ctx.db
      .query("dailyEntries")
      .withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId).eq("date", args.date))
      .collect();
    const patients = await ctx.db
      .query("patients")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
    const doctors = await ctx.db
      .query("doctors")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
    const patientMap = new Map(patients.map((patient) => [patient._id, patient]));
    const doctorMap = new Map(doctors.map((doctor) => [doctor._id, doctor.name]));
    const order = { arrived: 0, in_consult: 1, expected: 2, done: 3 };
    return entries
      .map((entry) => {
        const patient = patientMap.get(entry.patientId);
        return {
          id: entry._id,
          status: entry.status,
          note: entry.note ?? "",
          visitId: entry.visitId ?? null,
          doctorId: entry.doctorId ?? null,
          doctorName: entry.doctorId ? doctorMap.get(entry.doctorId) ?? "Doctor" : "Unassigned",
          patientId: entry.patientId,
          patientName: patient ? `${patient.firstName} ${patient.lastName}` : "Patient",
          phone: patient?.phone ?? "",
          cashPatient: patient?.cashPatient ?? false,
        };
      })
      .sort((a, b) => order[a.status] - order[b.status] || a.patientName.localeCompare(b.patientName));
  },
});

export const checkIn = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    date: v.string(),
    doctorId: v.optional(v.id("doctors")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date");
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found.");
    assertPractice(user, patient.practiceId);
    if (args.doctorId) {
      const doctor = await ctx.db.get(args.doctorId);
      if (!doctor || doctor.practiceId !== patient.practiceId || !doctor.active) {
        throw new Error("Choose an active doctor.");
      }
    }
    const existing = await ctx.db
      .query("dailyEntries")
      .withIndex("by_practice_date", (q) => q.eq("practiceId", patient.practiceId).eq("date", args.date))
      .collect();
    const already = existing.find((entry) => entry.patientId === patient._id);
    if (already) throw new Error("This patient is already on today's list.");
    const id = await ctx.db.insert("dailyEntries", {
      practiceId: patient.practiceId,
      patientId: patient._id,
      doctorId: args.doctorId,
      date: args.date,
      status: "arrived",
      note: args.note?.trim() || undefined,
    });
    await audit(ctx, user, "Checked in a patient", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const setStatus = mutation({
  args: {
    token: v.string(),
    entryId: v.id("dailyEntries"),
    status: v.union(
      v.literal("expected"),
      v.literal("arrived"),
      v.literal("in_consult"),
      v.literal("done"),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const entry = await ctx.db.get(args.entryId);
    if (!entry) throw new Error("List entry not found.");
    assertPractice(user, entry.practiceId);
    await ctx.db.patch(entry._id, { status: args.status });
    return entry._id;
  },
});
