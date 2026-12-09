import { Infer, v } from "convex/values";

const text = v.string();
const maybe = v.optional(v.string());
const num = v.optional(v.number());
const eye = v.object({ sph: maybe, cyl: maybe, axis: maybe, add: maybe, va: maybe });

/** Every clinical record type, each with its own validated content. */
export const recordContent = v.union(
  v.object({
    type: v.literal("vitals"),
    systolic: num,
    diastolic: num,
    pulse: num,
    temperature: num,
    respiratoryRate: num,
    spo2: num,
    weightKg: num,
    heightCm: num,
    glucose: num,
    note: maybe,
  }),
  v.object({ type: v.literal("soap"), subjective: text, objective: text, assessment: text, plan: text }),
  v.object({
    type: v.literal("prescription"),
    items: v.array(
      v.object({
        medicine: text,
        strength: maybe,
        dose: text,
        frequency: text,
        duration: text,
        quantity: maybe,
        repeats: num,
      }),
    ),
    note: maybe,
  }),
  v.object({
    type: v.literal("sick_note"),
    from: text,
    to: text,
    showDiagnosis: v.boolean(),
    diagnosis: maybe,
    comment: maybe,
  }),
  v.object({
    type: v.literal("tooth_chart"),
    teeth: v.array(v.object({ tooth: v.number(), condition: text, surfaces: maybe, note: maybe })),
  }),
  v.object({
    type: v.literal("treatment_plan"),
    items: v.array(
      v.object({
        tooth: num,
        tariffCode: maybe,
        description: text,
        fee: v.number(),
        done: v.boolean(),
      }),
    ),
    validUntil: text,
    note: maybe,
  }),
  v.object({
    type: v.literal("refraction"),
    right: eye,
    left: eye,
    pd: maybe,
    iopRight: maybe,
    iopLeft: maybe,
    lens: maybe,
    note: maybe,
  }),
  v.object({
    type: v.literal("radiology_report"),
    study: text,
    clinicalHistory: maybe,
    technique: maybe,
    findings: text,
    impression: text,
  }),
  v.object({
    type: v.literal("lab_results"),
    test: text,
    rows: v.array(
      v.object({ analyte: text, value: text, unit: maybe, low: num, high: num }),
    ),
    comment: maybe,
  }),
  v.object({
    type: v.literal("physio_session"),
    treatment: text,
    painBefore: num,
    painAfter: num,
    rangeOfMotion: maybe,
    homeExercises: maybe,
  }),
  v.object({ type: v.literal("letter"), to: text, regarding: maybe, body: text }),
  v.object({
    type: v.literal("custom"),
    templateId: text,
    title: text,
    values: v.array(v.object({ label: text, value: text, unit: maybe })),
  }),
);

export type RecordContent = Infer<typeof recordContent>;
export type RecordType = RecordContent["type"];

export const RECORD_LABEL: Record<RecordType, string> = {
  vitals: "Vitals",
  soap: "Consultation note",
  prescription: "Prescription",
  sick_note: "Sick note",
  tooth_chart: "Tooth chart",
  treatment_plan: "Treatment plan and quote",
  refraction: "Refraction and spectacle prescription",
  radiology_report: "Imaging report",
  lab_results: "Laboratory results",
  physio_session: "Session note",
  letter: "Letter",
  custom: "Custom form",
};

/** Built-in tools a practice can switch on, whatever its type. Custom forms come on top. */
export const ALL_TOOLS: RecordType[] = [
  "vitals",
  "soap",
  "prescription",
  "sick_note",
  "tooth_chart",
  "treatment_plan",
  "refraction",
  "radiology_report",
  "lab_results",
  "physio_session",
  "letter",
];

/** Which tools each kind of practice gets, in the order they are offered. */
export const TOOLS_BY_KIND: Record<string, RecordType[]> = {
  clinic: ["vitals", "soap", "prescription", "sick_note", "letter"],
  dental: ["tooth_chart", "treatment_plan", "soap", "prescription", "sick_note"],
  optometry: ["refraction", "soap", "letter"],
  radiology: ["radiology_report", "letter"],
  pathology: ["lab_results", "letter"],
  physio: ["physio_session", "soap", "sick_note", "letter"],
  specialist: ["soap", "vitals", "prescription", "sick_note", "letter"],
  hospital: ["vitals", "soap", "prescription", "sick_note", "letter"],
  pharmacy: ["prescription"],
  other: ["soap", "vitals", "sick_note", "letter"],
};

/** Documents a patient or another provider receives, so they get a print view. */
export const PRINTABLE: RecordType[] = [
  "prescription",
  "sick_note",
  "treatment_plan",
  "refraction",
  "radiology_report",
  "lab_results",
  "letter",
  "custom",
];

/** Dental conditions use FDI tooth numbers: 11–18, 21–28, 31–38, 41–48. */
export function validTooth(tooth: number) {
  const quadrant = Math.floor(tooth / 10);
  const position = tooth % 10;
  return Number.isInteger(tooth) && quadrant >= 1 && quadrant <= 4 && position >= 1 && position <= 8;
}
