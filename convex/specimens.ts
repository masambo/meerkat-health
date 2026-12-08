import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import { anchorPatient, ensureDiagnoses, ensurePrices, ensureProvider, ensureTariffs } from "./lib/catalog";
import { PATHOLOGY_DIAGNOSES, PATHOLOGY_TARIFFS } from "./lib/reference";
import { assertDate, assertRole, audit, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";

const NEXT = { received: "in_process", in_process: "result_ready" } as const;

export const summary = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [rows, patients] = await Promise.all([
      ctx.db.query("specimens").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const attention = rows
      .filter((row) => row.status !== "result_ready")
      .map((row) => ({
        id: row._id,
        patientName: names.get(row.patientId) ?? "Patient",
        test: row.test,
        sample: row.sample,
        receivedDate: row.receivedDate,
        status: row.status,
      }))
      .sort((a, b) => a.receivedDate.localeCompare(b.receivedDate));
    return {
      empty: rows.length === 0,
      received: rows.filter((row) => row.status === "received").length,
      inProcess: rows.filter((row) => row.status === "in_process").length,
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
      ctx.db.query("specimens").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return rows
      .map((row) => ({
        id: row._id,
        patientId: row.patientId,
        patientName: names.get(row.patientId) ?? "Patient",
        test: row.test,
        sample: row.sample,
        receivedDate: row.receivedDate,
        status: row.status,
      }))
      .sort((a, b) => a.receivedDate.localeCompare(b.receivedDate) || a.test.localeCompare(b.test));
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
    if (!practice || practice.kind !== "pathology") {
      throw new Error("Set the workplace to Pathology practice before loading the bench.");
    }
    await ensureTariffs(ctx, PATHOLOGY_TARIFFS);
    await ensureDiagnoses(ctx, PATHOLOGY_DIAGNOSES, "pathology");
    await ensurePrices(ctx, practiceId, PATHOLOGY_TARIFFS);
    await ensureProvider(ctx, practiceId, "Pathologist", "Sample Pathologist", "0008880000002");
    const rows = await ctx.db.query("specimens").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (rows.length === 0) {
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const first = people[0];
      const second = people[1] ?? people[0];
      if (first && second) {
        await ctx.db.insert("specimens", {
          practiceId,
          patientId: first._id,
          test: "Full blood count",
          sample: "blood",
          receivedDate: args.today,
          status: "received",
        });
        await ctx.db.insert("specimens", {
          practiceId,
          patientId: second._id,
          test: "Malaria smear",
          sample: "blood",
          receivedDate: args.today,
          status: "in_process",
        });
      }
    }
    await audit(ctx, user, "Loaded the sample bench", practice.name);
    return { loaded: true as const };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    test: v.string(),
    sample: v.union(v.literal("blood"), v.literal("urine"), v.literal("swab")),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "pathology") throw new Error("Specimens belong to a pathology workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const test = args.test.trim();
    if (!test) throw new Error("Enter the test.");
    const id = await ctx.db.insert("specimens", {
      practiceId,
      patientId: patient._id,
      test,
      sample: args.sample,
      receivedDate: args.today,
      status: "received",
    });
    await audit(ctx, user, "Received a specimen", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const advance = mutation({
  args: { token: v.string(), specimenId: v.id("specimens") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const row = await ctx.db.get(args.specimenId);
    if (!row || row.practiceId !== practiceId) throw new Error("Specimen not found.");
    const status = NEXT[row.status as keyof typeof NEXT];
    if (!status) throw new Error("This result is already ready.");
    await ctx.db.patch(row._id, { status });
    await audit(ctx, user, status === "in_process" ? "Started a specimen" : "Marked a result ready", row.test);
    return row._id;
  },
});
