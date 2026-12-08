import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import { anchorPatient, ensureDiagnoses, ensurePrices, ensureProvider, ensureTariffs } from "./lib/catalog";
import { addDays, DENTAL_DIAGNOSES, DENTAL_TARIFFS } from "./lib/reference";
import {
  assertDate,
  assertRole,
  audit,
  CLINICAL_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";

const NEXT = { at_lab: "ready_to_fit", ready_to_fit: "fitted" } as const;

export const summary = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [jobs, patients] = await Promise.all([
      ctx.db.query("labJobs").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const attention = jobs
      .filter((job) => job.status !== "fitted")
      .map((job) => ({
        id: job._id,
        patientName: names.get(job.patientId) ?? "Patient",
        work: job.work,
        laboratory: job.laboratory,
        dueDate: job.dueDate,
        status: job.status,
        flag: job.status === "ready_to_fit" ? ("ready" as const) : job.dueDate < args.today ? ("overdue" as const) : ("out" as const),
      }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return {
      empty: jobs.length === 0,
      atLab: jobs.filter((job) => job.status === "at_lab").length,
      ready: jobs.filter((job) => job.status === "ready_to_fit").length,
      attention,
    };
  },
});

export const list = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [jobs, patients] = await Promise.all([
      ctx.db.query("labJobs").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return jobs
      .map((job) => ({
        id: job._id,
        patientId: job.patientId,
        patientName: names.get(job.patientId) ?? "Patient",
        work: job.work,
        laboratory: job.laboratory,
        sentDate: job.sentDate,
        dueDate: job.dueDate,
        status: job.status,
        overdue: job.status === "at_lab" && job.dueDate < args.today,
      }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.work.localeCompare(b.work));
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
    if (!practice || practice.kind !== "dental") {
      throw new Error("Set the workplace to Dental practice before loading the laboratory.");
    }
    await ensureTariffs(ctx, DENTAL_TARIFFS);
    await ensureDiagnoses(ctx, DENTAL_DIAGNOSES, "dental");
    await ensurePrices(ctx, practiceId, DENTAL_TARIFFS);
    await ensureProvider(ctx, practiceId, "Dentist", "Sample Dentist", "0006660000001");
    const jobs = await ctx.db.query("labJobs").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (jobs.length === 0) {
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const first = people[0];
      const second = people[1] ?? people[0];
      if (first && second) {
        await ctx.db.insert("labJobs", {
          practiceId,
          patientId: first._id,
          work: "Porcelain crown, tooth 16",
          laboratory: "Ongwediva Dental Lab",
          sentDate: addDays(args.today, -5),
          dueDate: addDays(args.today, 7),
          status: "at_lab",
        });
        await ctx.db.insert("labJobs", {
          practiceId,
          patientId: second._id,
          work: "Acrylic partial denture",
          laboratory: "Ongwediva Dental Lab",
          sentDate: addDays(args.today, -12),
          dueDate: addDays(args.today, -1),
          status: "ready_to_fit",
        });
      }
    }
    await audit(ctx, user, "Loaded the sample laboratory", practice.name);
    return { loaded: true as const };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    work: v.string(),
    laboratory: v.string(),
    dueDate: v.string(),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    assertDate(args.dueDate, "Due date");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "dental") throw new Error("Laboratory work belongs to a dental workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const work = args.work.trim();
    const laboratory = args.laboratory.trim();
    if (!work || !laboratory) throw new Error("Enter the work and the laboratory.");
    const id = await ctx.db.insert("labJobs", {
      practiceId,
      patientId: patient._id,
      work,
      laboratory,
      sentDate: args.today,
      dueDate: args.dueDate,
      status: "at_lab",
    });
    await audit(ctx, user, "Sent work to the laboratory", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const advance = mutation({
  args: { token: v.string(), jobId: v.id("labJobs") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const job = await ctx.db.get(args.jobId);
    if (!job || job.practiceId !== practiceId) throw new Error("Laboratory job not found.");
    const status = NEXT[job.status as keyof typeof NEXT];
    if (!status) throw new Error("This job is already fitted.");
    await ctx.db.patch(job._id, { status });
    await audit(ctx, user, status === "ready_to_fit" ? "Marked laboratory work as back" : "Marked laboratory work as fitted", job.work);
    return job._id;
  },
});
