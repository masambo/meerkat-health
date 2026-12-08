import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import { anchorPatient, ensureDiagnoses, ensurePrices, ensureProvider, ensureTariffs } from "./lib/catalog";
import { PHYSIO_DIAGNOSES, PHYSIO_TARIFFS } from "./lib/reference";
import { assertDate, assertRole, audit, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";

export const summary = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [rows, patients] = await Promise.all([
      ctx.db.query("courses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const active = rows.filter((row) => row.status === "active");
    const attention = active
      .map((row) => ({
        id: row._id,
        patientName: names.get(row.patientId) ?? "Patient",
        condition: row.condition,
        sessionsDone: row.sessionsDone,
        sessionsPlanned: row.sessionsPlanned,
        status: row.status,
      }))
      .sort((a, b) => a.sessionsDone / a.sessionsPlanned - b.sessionsDone / b.sessionsPlanned);
    return {
      empty: rows.length === 0,
      active: active.length,
      remaining: active.reduce((sum, row) => sum + Math.max(0, row.sessionsPlanned - row.sessionsDone), 0),
      attention,
    };
  },
});

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [rows, patients] = await Promise.all([
      ctx.db.query("courses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return rows
      .map((row) => ({
        id: row._id,
        patientId: row.patientId,
        patientName: names.get(row.patientId) ?? "Patient",
        condition: row.condition,
        sessionsDone: row.sessionsDone,
        sessionsPlanned: row.sessionsPlanned,
        status: row.status,
      }))
      .sort((a, b) => a.status.localeCompare(b.status) || a.condition.localeCompare(b.condition));
  },
});

export const ensureSamples = mutation({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    assertDemoAllowed();
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "physio") {
      throw new Error("Set the workplace to Physiotherapy practice before loading courses.");
    }
    await ensureTariffs(ctx, PHYSIO_TARIFFS);
    await ensureDiagnoses(ctx, PHYSIO_DIAGNOSES, "physio");
    await ensurePrices(ctx, practiceId, PHYSIO_TARIFFS);
    await ensureProvider(ctx, practiceId, "Physiotherapist", "Sample Physiotherapist", "0008880000003");
    const rows = await ctx.db.query("courses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (rows.length === 0) {
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const first = people[0];
      const second = people[1] ?? people[0];
      if (first && second) {
        await ctx.db.insert("courses", {
          practiceId,
          patientId: first._id,
          condition: "Low back pain",
          sessionsPlanned: 6,
          sessionsDone: 2,
          status: "active",
        });
        await ctx.db.insert("courses", {
          practiceId,
          patientId: second._id,
          condition: "Ankle sprain",
          sessionsPlanned: 4,
          sessionsDone: 3,
          status: "active",
        });
      }
    }
    await audit(ctx, user, "Loaded the sample courses", practice.name);
    return { loaded: true as const };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    condition: v.string(),
    sessionsPlanned: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "physio") throw new Error("Treatment courses belong to a physiotherapy workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const condition = args.condition.trim();
    if (!condition) throw new Error("Enter the condition.");
    if (!Number.isInteger(args.sessionsPlanned) || args.sessionsPlanned < 1) {
      throw new Error("Plan at least one session.");
    }
    const id = await ctx.db.insert("courses", {
      practiceId,
      patientId: patient._id,
      condition,
      sessionsPlanned: args.sessionsPlanned,
      sessionsDone: 0,
      status: "active",
    });
    await audit(ctx, user, "Opened a treatment course", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const attend = mutation({
  args: { token: v.string(), courseId: v.id("courses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const course = await ctx.db.get(args.courseId);
    if (!course || course.practiceId !== practiceId) throw new Error("Course not found.");
    if (course.status === "complete") throw new Error("This course is already complete.");
    const sessionsDone = course.sessionsDone + 1;
    const status = sessionsDone >= course.sessionsPlanned ? "complete" : "active";
    await ctx.db.patch(course._id, { sessionsDone, status });
    await audit(ctx, user, status === "complete" ? "Completed a treatment course" : "Recorded a treatment session", course.condition);
    return course._id;
  },
});
