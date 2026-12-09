export const FUNDS = [
  {
    fund: "Namibia Medical Care",
    short: "NMC",
    administrator: "Methealth Namibia Administrators",
    pilot: true,
  },
  {
    fund: "PSEMAS",
    short: "PSEMAS",
    administrator: "Methealth Namibia Administrators",
    pilot: true,
  },
  {
    fund: "Renaissance Health",
    short: "Renaissance",
    administrator: "Prosperity Health Namibia",
    pilot: false,
  },
  { fund: "Nammed", short: "Nammed", administrator: "Nammed", pilot: false },
  {
    fund: "Namibia Health Plan",
    short: "NHP",
    administrator: "Namibia Health Plan",
    pilot: false,
  },
  {
    fund: "Heritage Health",
    short: "Heritage",
    administrator: "Heritage Health",
    pilot: false,
  },
  { fund: "Napotel", short: "Napotel", administrator: "Napotel", pilot: false },
  {
    fund: "Namdeb Medical Scheme",
    short: "Namdeb",
    administrator: "Namdeb",
    pilot: false,
  },
] as const;

export function administratorFor(fund: string) {
  return FUNDS.find((item) => item.fund === fund)?.administrator ?? "";
}

export const CONSENT_BILLING = "treatment_and_billing";
export const CONSENT_SMS = "sms_reminders";

export const DEMO_EMAILS = [
  "demo@meerkat.health",
  "doctor@meerkat.health",
  "admin@meerkat.health",
  "platform@meerkat.health",
];

export const DEMO_PASSWORD = "MeerkatDemo2026";
export const DEMO_TOTP_SECRET = "JBSWY3DPEHPK3PXP";

export function nad(cents: number) {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  const whole = Math.floor(absolute / 100).toLocaleString("en-US");
  const fraction = String(absolute % 100).padStart(2, "0");
  return `${sign}N$${whole}.${fraction}`;
}

export function balanceText(invoiceNumber: string, cents: number) {
  return `Meerkat Health: invoice ${invoiceNumber} has an outstanding balance of ${nad(cents)}. This message has no clinical details. Reply STOP to opt out.`;
}

export function windhoekToday(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Windhoek",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
}

export function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function atNoon(iso: string) {
  return Date.parse(`${iso}T10:00:00.000Z`);
}

export const RULES = [
  ["practice_number", "Practice number", "error", "The practice number must be the 13-digit Namaf number."],
  ["provider_present", "Provider number", "error", "The treating provider number must be a 13-digit Namaf number."],
  ["services_present", "Services billed", "error", "Add at least one service before preparing a claim."],
  ["consent_recorded", "Patient consent", "error", "Record the patient's consent for treatment and billing."],
  ["membership", "Membership", "error", "Medical aid claims need a fund, member number, and dependant code."],
  ["dependant_code", "Dependant code", "error", "The dependant code must be two digits, for example 00 for the main member."],
  ["icd10_present", "ICD-10 present", "error", "Every service needs an ICD-10 diagnosis code."],
  ["icd10_known", "ICD-10 known", "error", "The ICD-10 code is not in the reference list loaded for this pilot."],
  ["tariff_known", "Tariff known", "error", "The tariff code is not in the reference list loaded for this pilot."],
  ["tariff_allowed", "Tariff allowed", "error", "This tariff code is not allowed for the provider's qualification."],
  ["quantity", "Quantity", "error", "Quantity must be at least 1."],
  ["amount_positive", "Amount", "error", "The line amount must be more than zero."],
  ["duplicate_line", "Duplicate service", "error", "The same tariff code is billed twice on this visit."],
  ["service_date", "Service date", "error", "The service date is not a valid date."],
  ["service_date_future", "Future date", "error", "The service date cannot be in the future."],
  ["submission_window", "Submission window", "error", "The service date is outside the 120-day submission window used for this pilot."],
  ["submission_window_warn", "Submission window warning", "warning", "The service date is older than 90 days. Submit it before the fund window closes."],
  ["benchmark_amount", "Benchmark tariff", "warning", "The amount is above the sample benchmark tariff. Benchmarks are advisory, so this does not block the claim."],
] as const;

export const QUALIFICATIONS = [
  "General practitioner",
  "Specialist",
  "Pharmacist",
  "Dentist",
  "Optometrist",
  "Radiologist",
  "Pathologist",
  "Physiotherapist",
  "Other health professional",
] as const;

/** Providers a practice of each type may register. A clinic only takes doctors, a dental practice only dentists, and so on. */
export const QUALIFICATIONS_BY_KIND: Record<string, readonly string[]> = {
  clinic: ["General practitioner", "Specialist"],
  pharmacy: ["Pharmacist"],
  dental: ["Dentist"],
  optometry: ["Optometrist"],
  radiology: ["Radiologist"],
  pathology: ["Pathologist"],
  physio: ["Physiotherapist"],
  specialist: ["Specialist"],
  hospital: ["General practitioner", "Specialist"],
  other: ["Other health professional"],
};

export const WORKPLACE_OPTIONS = [
  ["clinic", "Clinic"],
  ["pharmacy", "Pharmacy"],
  ["dental", "Dental practice"],
  ["optometry", "Optometry practice"],
  ["radiology", "Radiology practice"],
  ["pathology", "Pathology practice"],
  ["physio", "Physiotherapy practice"],
  ["specialist", "Specialist practice"],
  ["hospital", "Hospital"],
  ["other", "Other discipline"],
] as const;

const EXTRA_WORKPLACES = ["pharmacy", "dental", "optometry", "radiology", "pathology", "physio", "specialist", "hospital", "other"] as const;

/** Who can be put on a hospital shift. */
export const SHIFT_ROLES = ["Doctor", "Registered nurse", "Enrolled nurse", "Care worker", "Ward clerk", "Other"] as const;

export function workplaceKind(value: string) {
  if ((EXTRA_WORKPLACES as readonly string[]).includes(value)) {
    return value as (typeof EXTRA_WORKPLACES)[number];
  }
  return "clinic" as const;
}

export function workplaceLabel(kind: string | undefined, discipline?: string) {
  if (kind === "other" && discipline) return discipline;
  return WORKPLACE_OPTIONS.find((option) => option[0] === kind)?.[1] ?? "Clinic";
}

export const TARIFFS = [
  ["0190", "General practitioner consultation", "General practitioner", 45000],
  ["0191", "General practitioner follow-up", "General practitioner", 32000],
  ["0192", "After-hours consultation", "General practitioner", 65000],
  ["0201", "Minor procedure", "General practitioner", 28000],
  ["0301", "Injection administration", "General practitioner", 12000],
  ["0401", "Electrocardiogram", "General practitioner", 38000],
  ["0501", "Wound care", "General practitioner", 30000],
  ["0601", "Urine dipstick", "General practitioner", 8000],
  ["0701", "Peak flow", "General practitioner", 9000],
  ["0801", "Dressing", "General practitioner", 15000],
  ["1101", "Specialist consultation", "Specialist", 90000],
] as const;

export const DENTAL_TARIFFS = [
  ["D8101", "Dental consultation", "Dentist", 55000],
  ["D8204", "Scale and polish", "Dentist", 42000],
  ["D8341", "Composite filling, one surface", "Dentist", 68000],
  ["D8411", "Extraction, single tooth", "Dentist", 52000],
  ["D8512", "Crown, porcelain", "Dentist", 320000],
] as const;

export const RADIOLOGY_TARIFFS = [
  ["R4101", "Chest X-ray", "Radiologist", 28000],
  ["R4201", "Abdominal ultrasound", "Radiologist", 65000],
  ["R4301", "CT head", "Radiologist", 180000],
  ["R4401", "Radiology report", "Radiologist", 42000],
] as const;

export const PATHOLOGY_TARIFFS = [
  ["P5101", "Full blood count", "Pathologist", 18000],
  ["P5201", "Malaria smear", "Pathologist", 12000],
  ["P5301", "Urine microscopy", "Pathologist", 15000],
  ["P5401", "Serum glucose", "Pathologist", 9000],
] as const;

export const PHYSIO_TARIFFS = [
  ["T6101", "Physiotherapy assessment", "Physiotherapist", 48000],
  ["T6201", "Treatment session", "Physiotherapist", 36000],
  ["T6301", "Exercise programme", "Physiotherapist", 22000],
] as const;

export const SPECIALIST_TARIFFS = [
  ["S1102", "Specialist follow-up", "Specialist", 65000],
  ["S1201", "Specialist procedure", "Specialist", 120000],
] as const;

export const OPTICAL_TARIFFS = [
  ["O1101", "Eye examination", "Optometrist", 48000],
  ["O1201", "Refraction", "Optometrist", 36000],
  ["O2101", "Single vision spectacles", "Optometrist", 185000],
  ["O2201", "Progressive spectacles", "Optometrist", 320000],
  ["O3101", "Contact lens fitting", "Optometrist", 75000],
] as const;

export const MEDICINES = [
  ["M-PARA500", "Paracetamol 500 mg tablets", 2500],
  ["M-AMOX500", "Amoxicillin 500 mg capsules", 8500],
  ["M-IBU400", "Ibuprofen 400 mg tablets", 3200],
  ["M-SALB", "Salbutamol inhaler", 14500],
  ["M-MET500", "Metformin 500 mg tablets", 4800],
] as const;

export const DIAGNOSES = [
  ["J06.9", "Acute upper respiratory infection, unspecified"],
  ["J00", "Acute nasopharyngitis"],
  ["I10", "Essential (primary) hypertension"],
  ["E11.9", "Type 2 diabetes mellitus without complications"],
  ["M54.5", "Low back pain"],
  ["N39.0", "Urinary tract infection, site not specified"],
  ["A09", "Infectious gastroenteritis and colitis, unspecified"],
  ["J45.9", "Asthma, unspecified"],
  ["K21.9", "Gastro-oesophageal reflux disease without oesophagitis"],
  ["Z00.0", "General adult medical examination"],
  ["R51", "Headache"],
  ["H10.9", "Conjunctivitis, unspecified"],
  ["L30.9", "Dermatitis, unspecified"],
  ["B34.9", "Viral infection, unspecified"],
] as const;

export const DENTAL_DIAGNOSES = [
  ["K02.9", "Dental caries, unspecified"],
  ["K04.0", "Pulpitis"],
  ["K05.1", "Chronic gingivitis"],
  ["K08.1", "Loss of teeth due to extraction, accident, or periodontal disease"],
] as const;

export const OPTICAL_DIAGNOSES = [
  ["H52.0", "Hypermetropia"],
  ["H52.1", "Myopia"],
  ["H52.2", "Astigmatism"],
  ["H52.4", "Presbyopia"],
] as const;

export const RADIOLOGY_DIAGNOSES = [
  ["J18.9", "Pneumonia, unspecified"],
  ["R10.4", "Other and unspecified abdominal pain"],
  ["S52.9", "Fracture of forearm, unspecified"],
  ["N20.0", "Calculus of kidney"],
] as const;

export const PATHOLOGY_DIAGNOSES = [
  ["D64.9", "Anaemia, unspecified"],
  ["B50.9", "Plasmodium falciparum malaria, unspecified"],
  ["R82.9", "Other and unspecified abnormal findings in urine"],
  ["Z01.7", "Laboratory examination"],
] as const;

export const PHYSIO_DIAGNOSES = [
  ["M54.2", "Cervicalgia"],
  ["M25.5", "Pain in joint"],
  ["M75.1", "Rotator cuff syndrome"],
  ["S93.4", "Sprain of ankle"],
] as const;

export const SPECIALIST_DIAGNOSES = [
  ["I25.9", "Chronic ischaemic heart disease, unspecified"],
  ["N18.9", "Chronic kidney disease, unspecified"],
  ["C50.9", "Malignant neoplasm of breast, unspecified"],
  ["J44.9", "Chronic obstructive pulmonary disease, unspecified"],
] as const;

export const REJECTION_REASONS = [
  "Member not active",
  "Dependant code mismatch",
  "Tariff not covered",
  "ICD-10 missing or invalid",
  "Duplicate claim",
  "Practice number mismatch",
  "Submitted outside the window",
  "Benefit exhausted",
  "Other",
];
