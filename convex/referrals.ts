import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import { anchorPatient, ensureDiagnoses, ensurePrices, ensureProvider, ensureTariffs } from "./lib/catalog";
import { addDays, SPECIALIST_DIAGNOSES, SPECIALIST_TARIFFS } from "./lib/reference";
import { assertDate, assertRole, audit, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";

const NEXT = { waiting: "seen", seen: "letter_sent" } as const;

export const summary = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [rows, patients] = await Promise.all([
      ctx.db.query("referrals").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const attention = rows
      .filter((row) => row.status !== "letter_sent")
      .map((row) => ({
        id: row._id,
        patientName: names.get(row.patientId) ?? "Patient",
        reason: row.reason,
        fromPractice: row.fromPractice,
        receivedDate: row.receivedDate,
        status: row.status,
      }))
      .sort((a, b) => a.receivedDate.localeCompare(b.receivedDate));
    return {
      empty: rows.length === 0,
      waiting: rows.filter((row) => row.status === "waiting").length,
      toLetter: rows.filter((row) => row.status === "seen").length,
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
      ctx.db.query("referrals").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return rows
      .map((row) => ({
        id: row._id,
        patientId: row.patientId,
        patientName: names.get(row.patientId) ?? "Patient",
        reason: row.reason,
        fromPractice: row.fromPractice,
        receivedDate: row.receivedDate,
        status: row.status,
      }))
      .sort((a, b) => a.receivedDate.localeCompare(b.receivedDate) || a.reason.localeCompare(b.reason));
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
    if (!practice || practice.kind !== "specialist") {
      throw new Error("Set the workplace to Specialist practice before loading referrals.");
    }
    await ensureTariffs(ctx, SPECIALIST_TARIFFS);
    await ensureDiagnoses(ctx, SPECIALIST_DIAGNOSES, "specialist");
    await ensurePrices(ctx, practiceId, SPECIALIST_TARIFFS);
    await ensureProvider(ctx, practiceId, "Specialist", "Sample Specialist", "0008880000004");
    const rows = await ctx.db.query("referrals").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (rows.length === 0) {
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const first = people[0];
      const second = people[1] ?? people[0];
      if (first && second) {
        await ctx.db.insert("referrals", {
          practiceId,
          patientId: first._id,
          reason: "Chest pain",
          fromPractice: "Ongwediva Family Practice",
          receivedDate: args.today,
          status: "waiting",
        });
        await ctx.db.insert("referrals", {
          practiceId,
          patientId: second._id,
          reason: "Reduced kidney function",
          fromPractice: "Oshakati State Hospital",
          receivedDate: addDays(args.today, -3),
          status: "seen",
        });
      }
    }
    await audit(ctx, user, "Loaded the sample referrals", practice.name);
    return { loaded: true as const };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    reason: v.string(),
    fromPractice: v.string(),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "specialist") throw new Error("Referrals belong to a specialist workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const reason = args.reason.trim();
    const fromPractice = args.fromPractice.trim();
    if (!reason || !fromPractice) throw new Error("Enter the reason and the referring practice.");
    const id = await ctx.db.insert("referrals", {
      practiceId,
      patientId: patient._id,
      reason,
      fromPractice,
      receivedDate: args.today,
      status: "waiting",
    });
    await audit(ctx, user, "Received a referral", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const advance = mutation({
  args: { token: v.string(), referralId: v.id("referrals") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const row = await ctx.db.get(args.referralId);
    if (!row || row.practiceId !== practiceId) throw new Error("Referral not found.");
    const status = NEXT[row.status as keyof typeof NEXT];
    if (!status) throw new Error("The letter for this referral is already sent.");
    await ctx.db.patch(row._id, { status });
    await audit(ctx, user, status === "seen" ? "Marked a referral seen" : "Marked a referral letter sent", row.reason);
    return row._id;
  },
});
