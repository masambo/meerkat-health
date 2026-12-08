import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import { anchorPatient, ensureDiagnoses, ensurePrices, ensureProvider, ensureTariffs } from "./lib/catalog";
import { addDays, RADIOLOGY_DIAGNOSES, RADIOLOGY_TARIFFS } from "./lib/reference";
import { assertDate, assertRole, audit, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";

const NEXT = { booked: "imaged", imaged: "reported" } as const;

export const summary = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [studies, patients] = await Promise.all([
      ctx.db.query("imagingStudies").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const attention = studies
      .filter((study) => study.status !== "reported")
      .map((study) => ({
        id: study._id,
        patientName: names.get(study.patientId) ?? "Patient",
        study: study.study,
        modality: study.modality,
        requestedDate: study.requestedDate,
        status: study.status,
      }))
      .sort((a, b) => a.requestedDate.localeCompare(b.requestedDate));
    return {
      empty: studies.length === 0,
      toImage: studies.filter((study) => study.status === "booked").length,
      toReport: studies.filter((study) => study.status === "imaged").length,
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
    const [studies, patients] = await Promise.all([
      ctx.db.query("imagingStudies").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return studies
      .map((study) => ({
        id: study._id,
        patientId: study.patientId,
        patientName: names.get(study.patientId) ?? "Patient",
        study: study.study,
        modality: study.modality,
        requestedDate: study.requestedDate,
        status: study.status,
      }))
      .sort((a, b) => a.requestedDate.localeCompare(b.requestedDate) || a.study.localeCompare(b.study));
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
    if (!practice || practice.kind !== "radiology") {
      throw new Error("Set the workplace to Radiology practice before loading the worklist.");
    }
    await ensureTariffs(ctx, RADIOLOGY_TARIFFS);
    await ensureDiagnoses(ctx, RADIOLOGY_DIAGNOSES, "radiology");
    await ensurePrices(ctx, practiceId, RADIOLOGY_TARIFFS);
    await ensureProvider(ctx, practiceId, "Radiologist", "Sample Radiologist", "0008880000001");
    const studies = await ctx.db.query("imagingStudies").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (studies.length === 0) {
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const first = people[0];
      const second = people[1] ?? people[0];
      if (first && second) {
        await ctx.db.insert("imagingStudies", {
          practiceId,
          patientId: first._id,
          study: "Chest X-ray",
          modality: "xray",
          requestedDate: args.today,
          status: "booked",
        });
        await ctx.db.insert("imagingStudies", {
          practiceId,
          patientId: second._id,
          study: "Abdominal ultrasound",
          modality: "ultrasound",
          requestedDate: addDays(args.today, -1),
          status: "imaged",
        });
      }
    }
    await audit(ctx, user, "Loaded the sample worklist", practice.name);
    return { loaded: true as const };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    study: v.string(),
    modality: v.union(v.literal("xray"), v.literal("ultrasound"), v.literal("ct")),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "radiology") throw new Error("Imaging belongs to a radiology workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const study = args.study.trim();
    if (!study) throw new Error("Enter the study.");
    const id = await ctx.db.insert("imagingStudies", {
      practiceId,
      patientId: patient._id,
      study,
      modality: args.modality,
      requestedDate: args.today,
      status: "booked",
    });
    await audit(ctx, user, "Booked an imaging study", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const advance = mutation({
  args: { token: v.string(), studyId: v.id("imagingStudies") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const study = await ctx.db.get(args.studyId);
    if (!study || study.practiceId !== practiceId) throw new Error("Study not found.");
    const status = NEXT[study.status as keyof typeof NEXT];
    if (!status) throw new Error("This study is already reported.");
    await ctx.db.patch(study._id, { status });
    await audit(ctx, user, status === "imaged" ? "Marked a study imaged" : "Marked a study reported", study.study);
    return study._id;
  },
});
