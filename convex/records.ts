import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, query, QueryCtx } from "./_generated/server";
import {
  assertDate,
  assertPractice,
  assertRole,
  audit,
  CLINICAL_ROLES,
  requireUser,
  type Role,
} from "./lib/auth";
import { RECORD_LABEL, recordContent, RecordContent, RecordType, TOOLS_BY_KIND, validTooth } from "./lib/records";

/** Providers write clinical records. Reception can read and print them. */
const WRITERS: Role[] = ["doctor", "practice_admin"];

function check(content: RecordContent) {
  const need = (value: string | undefined, name: string) => {
    if (!value?.trim()) throw new Error(`${name} is required.`);
  };
  const range = (value: number | undefined, low: number, high: number, name: string) => {
    if (value !== undefined && (!Number.isFinite(value) || value < low || value > high)) {
      throw new Error(`${name} looks wrong (${value}).`);
    }
  };
  switch (content.type) {
    case "vitals":
      range(content.systolic, 40, 300, "Systolic pressure");
      range(content.diastolic, 20, 200, "Diastolic pressure");
      range(content.pulse, 20, 250, "Pulse");
      range(content.temperature, 30, 45, "Temperature");
      range(content.respiratoryRate, 4, 80, "Respiratory rate");
      range(content.spo2, 40, 100, "Oxygen saturation");
      range(content.weightKg, 0.3, 400, "Weight");
      range(content.heightCm, 20, 260, "Height");
      range(content.glucose, 0.5, 60, "Glucose");
      if (
        [content.systolic, content.diastolic, content.pulse, content.temperature, content.respiratoryRate, content.spo2, content.weightKg, content.heightCm, content.glucose].every(
          (value) => value === undefined,
        )
      ) {
        throw new Error("Enter at least one measurement.");
      }
      break;
    case "soap":
      if (![content.subjective, content.objective, content.assessment, content.plan].some((part) => part.trim())) {
        throw new Error("The note is empty.");
      }
      break;
    case "prescription":
      if (!content.items.length) throw new Error("Add at least one medicine.");
      if (content.items.length > 20) throw new Error("Keep a prescription to 20 items.");
      content.items.forEach((item, index) => {
        need(item.medicine, `Medicine ${index + 1}`);
        need(item.dose, `Dose for ${item.medicine || `medicine ${index + 1}`}`);
        need(item.frequency, `How often for ${item.medicine}`);
        need(item.duration, `Duration for ${item.medicine}`);
        range(item.repeats, 0, 12, "Repeats");
      });
      break;
    case "sick_note":
      assertDate(content.from, "First day off");
      assertDate(content.to, "Last day off");
      if (content.to < content.from) throw new Error("The last day must be on or after the first day.");
      break;
    case "tooth_chart":
      for (const tooth of content.teeth) {
        if (!validTooth(tooth.tooth)) throw new Error(`Tooth ${tooth.tooth} is not an FDI tooth number.`);
      }
      if (new Set(content.teeth.map((tooth) => tooth.tooth)).size !== content.teeth.length) {
        throw new Error("Each tooth can appear once on the chart.");
      }
      break;
    case "treatment_plan":
      if (!content.items.length) throw new Error("Add at least one treatment.");
      assertDate(content.validUntil, "Quote valid until");
      content.items.forEach((item) => {
        need(item.description, "Treatment description");
        if (item.tooth !== undefined && !validTooth(item.tooth)) throw new Error(`Tooth ${item.tooth} is not an FDI tooth number.`);
        if (!Number.isInteger(item.fee) || item.fee < 0) throw new Error("Fees must be in cents and not negative.");
      });
      break;
    case "refraction":
      break;
    case "radiology_report":
      need(content.study, "Study");
      need(content.findings, "Findings");
      need(content.impression, "Impression");
      break;
    case "lab_results":
      need(content.test, "Test");
      if (!content.rows.length) throw new Error("Add at least one result.");
      content.rows.forEach((row) => {
        need(row.analyte, "Analyte");
        need(row.value, `Result for ${row.analyte}`);
      });
      break;
    case "physio_session":
      need(content.treatment, "Treatment given");
      range(content.painBefore, 0, 10, "Pain before");
      range(content.painAfter, 0, 10, "Pain after");
      break;
    case "letter":
      need(content.to, "Recipient");
      need(content.body, "Letter");
      break;
    case "custom":
      if (content.values.length > 60) throw new Error("Too many values on this form.");
      break;
  }
}

async function summarise(ctx: QueryCtx, rows: Doc<"clinicalRecords">[]) {
  const people = new Map<string, string>();
  for (const row of rows) {
    if (!people.has(row.authorId)) people.set(row.authorId, (await ctx.db.get(row.authorId))?.name ?? "Staff");
  }
  return rows
    .filter((row) => !row.supersededBy)
    .sort((a, b) => b.time - a.time)
    .map((row) => ({
      id: row._id,
      type: row.content.type,
      label: row.content.type === "custom" ? row.content.title : RECORD_LABEL[row.content.type],
      content: row.content,
      time: row.time,
      author: people.get(row.authorId) ?? "Staff",
      visitId: row.visitId ?? null,
      amended: Boolean(row.replaces),
    }));
}

export const forVisit = query({
  args: { token: v.string(), visitId: v.id("visits") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const visit = await ctx.db.get(args.visitId);
    if (!visit) throw new Error("Visit not found.");
    assertPractice(user, visit.practiceId);
    const practice = await ctx.db.get(visit.practiceId);
    const rows = await ctx.db.query("clinicalRecords").withIndex("by_visit", (q) => q.eq("visitId", visit._id)).collect();
    const all = await ctx.db.query("clinicalRecords").withIndex("by_patient", (q) => q.eq("patientId", visit.patientId)).collect();
    const chart = all
      .filter((row) => row.content.type === "tooth_chart" && !row.supersededBy)
      .sort((a, b) => b.time - a.time)[0];
    return {
      kind: practice?.kind ?? "clinic",
      discipline: practice?.discipline ?? "",
      tools: ((practice?.tools as RecordType[] | undefined) ?? TOOLS_BY_KIND[practice?.kind ?? "clinic"] ?? TOOLS_BY_KIND.clinic).filter(
        (tool) => tool !== "custom",
      ),
      templates: (await ctx.db.query("clinicalTemplates").withIndex("by_practice", (q) => q.eq("practiceId", visit.practiceId)).collect())
        .filter((template) => template.active)
        .map((template) => ({ id: template._id, name: template.name, fields: template.fields, printable: template.printable })),
      canWrite: WRITERS.includes(user.role),
      records: await summarise(ctx, rows),
      toothChart: chart ? { id: chart._id, content: chart.content, time: chart.time } : null,
    };
  },
});

export const forPatient = query({
  args: { token: v.string(), patientId: v.id("patients") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found.");
    assertPractice(user, patient.practiceId);
    const rows = await ctx.db.query("clinicalRecords").withIndex("by_patient", (q) => q.eq("patientId", patient._id)).collect();
    return summarise(ctx, rows);
  },
});

/** Everything a printed document needs: the record, the practice, the provider and the patient. */
export const document = query({
  args: { token: v.string(), recordId: v.id("clinicalRecords") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const record = await ctx.db.get(args.recordId);
    if (!record) return null;
    assertPractice(user, record.practiceId);
    const [practice, patient, doctor, author, visit] = await Promise.all([
      ctx.db.get(record.practiceId),
      ctx.db.get(record.patientId),
      record.doctorId ? ctx.db.get(record.doctorId) : Promise.resolve(null),
      ctx.db.get(record.authorId),
      record.visitId ? ctx.db.get(record.visitId) : Promise.resolve(null),
    ]);
    const coverage = visit?.coverageId ? await ctx.db.get(visit.coverageId) : null;
    return {
      id: record._id,
      content: record.content,
      label: record.content.type === "custom" ? record.content.title : RECORD_LABEL[record.content.type],
      time: record.time,
      superseded: Boolean(record.supersededBy),
      visitDate: visit?.date ?? null,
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
      provider: doctor
        ? { name: doctor.name, qualification: doctor.qualification, providerNumber: doctor.providerNumber }
        : { name: author?.name ?? "", qualification: "", providerNumber: "" },
      patient: patient
        ? {
            id: patient._id,
            name: `${patient.firstName} ${patient.lastName}`,
            idNumber: patient.idNumber,
            dateOfBirth: patient.dateOfBirth,
            gender: patient.gender,
            address: patient.address ?? "",
          }
        : null,
      cover: coverage ? `${coverage.fund} · ${coverage.memberNumber} · ${coverage.dependantCode}` : null,
    };
  },
});

export const save = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    visitId: v.optional(v.id("visits")),
    replaces: v.optional(v.id("clinicalRecords")),
    content: recordContent,
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, WRITERS);
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found.");
    assertPractice(user, patient.practiceId);
    let doctorId: Id<"doctors"> | undefined = user.doctorId;
    if (args.visitId) {
      const visit = await ctx.db.get(args.visitId);
      if (!visit || visit.patientId !== patient._id) throw new Error("Visit not found for this patient.");
      doctorId = user.doctorId ?? visit.doctorId;
    }
    let previous: Doc<"clinicalRecords"> | null = null;
    if (args.replaces) {
      previous = await ctx.db.get(args.replaces);
      if (!previous || previous.patientId !== patient._id) throw new Error("The record being corrected was not found.");
      if (previous.supersededBy) throw new Error("A newer version of this record already exists.");
      if (previous.content.type !== args.content.type) throw new Error("A correction must be the same kind of record.");
    }
    check(args.content);
    if (args.content.type === "custom") {
      const template = await ctx.db.get(args.content.templateId as Id<"clinicalTemplates">).catch(() => null);
      if (!template || template.practiceId !== patient.practiceId) throw new Error("That form is not set up in this practice.");
      const given = new Map(args.content.values.map((row) => [row.label, row.value.trim()]));
      for (const field of template.fields) {
        if (field.required && !given.get(field.label)) throw new Error(`${field.label} is required.`);
      }
      if (!args.content.values.some((row) => row.value.trim())) throw new Error("The form is empty.");
      args.content.title = template.name;
    }
    const id = await ctx.db.insert("clinicalRecords", {
      practiceId: patient.practiceId,
      patientId: patient._id,
      visitId: args.visitId ?? previous?.visitId,
      doctorId,
      authorId: user._id,
      content: args.content,
      type: args.content.type,
      time: Date.now(),
      replaces: previous?._id,
    });
    if (previous) await ctx.db.patch(previous._id, { supersededBy: id });
    await audit(
      ctx,
      user,
      previous ? `Corrected a ${RECORD_LABEL[args.content.type].toLowerCase()}` : `Recorded a ${RECORD_LABEL[args.content.type].toLowerCase()}`,
      `${patient.firstName} ${patient.lastName}`,
    );
    return id;
  },
});
