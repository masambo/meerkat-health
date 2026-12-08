import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { mutation } from "./_generated/server";
import { hashPassword } from "./lib/password";
import { assertDemoAllowed } from "./lib/demo";
import {
  addDays,
  atNoon,
  CONSENT_BILLING,
  CONSENT_SMS,
  DEMO_PASSWORD,
  DEMO_TOTP_SECRET,
  DENTAL_DIAGNOSES,
  DENTAL_TARIFFS,
  DIAGNOSES,
  MEDICINES,
  OPTICAL_DIAGNOSES,
  OPTICAL_TARIFFS,
  PATHOLOGY_DIAGNOSES,
  PATHOLOGY_TARIFFS,
  PHYSIO_DIAGNOSES,
  PHYSIO_TARIFFS,
  RADIOLOGY_DIAGNOSES,
  RADIOLOGY_TARIFFS,
  RULES,
  SPECIALIST_DIAGNOSES,
  SPECIALIST_TARIFFS,
  TARIFFS,
} from "./lib/reference";

export const run = mutation({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    assertDemoAllowed();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.today)) throw new Error("Today must be a date.");
    const existing = await ctx.db.query("users").take(1);
    if (existing.length > 0) return { seeded: false as const };

    const today = args.today;
    const practiceId = await ctx.db.insert("practices", {
      name: "Ongwediva Family Practice",
      practiceNumber: "0001234567890",
      address: "12 Dr Frans Indongo Street",
      city: "Windhoek",
      phone: "+264 61 555 0100",
      email: "practice@ongwediva.demo",
      plan: "Pilot",
      kind: "clinic",
      acceptedFunds: ["Namibia Medical Care", "PSEMAS"],
    });
    const iyaloo = await ctx.db.insert("doctors", {
      practiceId,
      name: "Dr Iyaloo Hamutenya",
      qualification: "General practitioner",
      providerNumber: "0009876543210",
      active: true,
    });
    const sara = await ctx.db.insert("doctors", {
      practiceId,
      name: "Dr Sara Amutenya",
      qualification: "General practitioner",
      providerNumber: "0009876543211",
      active: true,
    });
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const staff = {
      totpSecret: DEMO_TOTP_SECRET,
      totpEnabled: true,
      backupCodeHashes: [] as string[],
      demoHint: true,
      active: true,
      failedAttempts: 0,
    };
    const secretaryId = await ctx.db.insert("users", {
      ...staff,
      practiceId,
      name: "Martha Shilongo",
      email: "demo@meerkat.health",
      role: "secretary",
      passwordHash,
    });
    await ctx.db.insert("users", {
      ...staff,
      practiceId,
      doctorId: iyaloo,
      name: "Dr Iyaloo Hamutenya",
      email: "doctor@meerkat.health",
      role: "doctor",
      passwordHash,
    });
    await ctx.db.insert("users", {
      ...staff,
      practiceId,
      name: "Tuli Nghiitwikwa",
      email: "admin@meerkat.health",
      role: "practice_admin",
      passwordHash,
    });
    await ctx.db.insert("users", {
      ...staff,
      name: "Meerkat Support",
      email: "platform@meerkat.health",
      role: "platform_admin",
      passwordHash,
    });

    for (const [code, name, severity, message] of RULES) {
      await ctx.db.insert("rules", { code, name, version: 1, severity, message, active: true });
    }
    for (const [code, description, qualification, benchmarkCents] of [
      ...TARIFFS,
      ...DENTAL_TARIFFS,
      ...OPTICAL_TARIFFS,
      ...RADIOLOGY_TARIFFS,
      ...PATHOLOGY_TARIFFS,
      ...PHYSIO_TARIFFS,
      ...SPECIALIST_TARIFFS,
    ]) {
      await ctx.db.insert("codes", {
        type: "tariff",
        code,
        description,
        qualification,
        benchmarkCents,
        validFrom: "2026-01-01",
        active: true,
      });
      await ctx.db.insert("priceLists", { practiceId, tariffCode: code, price: benchmarkCents });
    }
    for (const [code, description, benchmarkCents] of MEDICINES) {
      await ctx.db.insert("codes", {
        type: "medicine",
        code,
        description,
        qualification: "Pharmacist",
        benchmarkCents,
        validFrom: "2026-01-01",
        active: true,
      });
    }
    for (const [code, description] of DIAGNOSES) {
      await ctx.db.insert("codes", {
        type: "icd10",
        code,
        description,
        validFrom: "2026-01-01",
        active: true,
      });
    }
    for (const [code, description] of DENTAL_DIAGNOSES) {
      await ctx.db.insert("codes", {
        type: "icd10",
        code,
        description,
        group: "dental",
        validFrom: "2026-01-01",
        active: true,
      });
    }
    for (const [code, description] of OPTICAL_DIAGNOSES) {
      await ctx.db.insert("codes", {
        type: "icd10",
        code,
        description,
        group: "optometry",
        validFrom: "2026-01-01",
        active: true,
      });
    }
    for (const [rows, group] of [
      [RADIOLOGY_DIAGNOSES, "radiology"],
      [PATHOLOGY_DIAGNOSES, "pathology"],
      [PHYSIO_DIAGNOSES, "physio"],
      [SPECIALIST_DIAGNOSES, "specialist"],
    ] as const) {
      for (const [code, description] of rows) {
        await ctx.db.insert("codes", {
          type: "icd10",
          code,
          description,
          group,
          validFrom: "2026-01-01",
          active: true,
        });
      }
    }

    async function patient(input: {
      firstName: string;
      lastName: string;
      idNumber: string;
      dateOfBirth: string;
      gender: string;
      phone: string;
      address: string;
      cashPatient?: boolean;
      fund?: string;
      administrator?: string;
      memberNumber?: string;
      dependantCode?: string;
    }) {
      const patientId = await ctx.db.insert("patients", {
        practiceId,
        firstName: input.firstName,
        lastName: input.lastName,
        idNumber: input.idNumber,
        dateOfBirth: input.dateOfBirth,
        gender: input.gender,
        phone: input.phone,
        address: input.address,
        cashPatient: Boolean(input.cashPatient),
        smsOptOut: false,
      });
      await ctx.db.insert("consents", {
        practiceId,
        patientId,
        type: CONSENT_BILLING,
        granted: true,
        date: addDays(today, -30),
        userId: secretaryId,
      });
      await ctx.db.insert("consents", {
        practiceId,
        patientId,
        type: CONSENT_SMS,
        granted: true,
        date: addDays(today, -30),
        userId: secretaryId,
      });
      let coverageId: Id<"coverages"> | undefined;
      if (!input.cashPatient && input.fund && input.memberNumber && input.dependantCode) {
        coverageId = await ctx.db.insert("coverages", {
          practiceId,
          patientId,
          fund: input.fund,
          administrator: input.administrator ?? "Methealth Namibia Administrators",
          memberNumber: input.memberNumber,
          dependantCode: input.dependantCode,
          mainMemberName: `${input.firstName} ${input.lastName}`,
          active: true,
        });
      }
      return { patientId, coverageId };
    }

    const selma = await patient({
      firstName: "Selma",
      lastName: "Nakale",
      idNumber: "88021400128",
      dateOfBirth: "1988-02-14",
      gender: "Female",
      phone: "+264 81 555 0101",
      address: "Olympia, Windhoek",
      fund: "Namibia Medical Care",
      memberNumber: "NMC100200",
      dependantCode: "00",
    });
    const petrus = await patient({
      firstName: "Petrus",
      lastName: "Angula",
      idNumber: "75110300451",
      dateOfBirth: "1975-11-03",
      gender: "Male",
      phone: "+264 81 555 0102",
      address: "Katutura, Windhoek",
      fund: "PSEMAS",
      memberNumber: "PSEMAS445566",
      dependantCode: "00",
    });
    const helena = await patient({
      firstName: "Helena",
      lastName: "Shikongo",
      idNumber: "92062100812",
      dateOfBirth: "1992-06-21",
      gender: "Female",
      phone: "+264 81 555 0103",
      address: "Klein Windhoek",
      fund: "Namibia Medical Care",
      memberNumber: "NMC300400",
      dependantCode: "01",
    });
    const tomas = await patient({
      firstName: "Tomas",
      lastName: "Iipinge",
      idNumber: "01010900333",
      dateOfBirth: "2001-01-09",
      gender: "Male",
      phone: "+264 81 555 0104",
      address: "Khomasdal, Windhoek",
      cashPatient: true,
    });
    const maria = await patient({
      firstName: "Maria",
      lastName: "Nuujoma",
      idNumber: "68093000219",
      dateOfBirth: "1968-09-30",
      gender: "Female",
      phone: "+264 81 555 0105",
      address: "Eros, Windhoek",
      fund: "PSEMAS",
      memberNumber: "PSEMAS778899",
      dependantCode: "00",
    });
    const johannes = await patient({
      firstName: "Johannes",
      lastName: "Kamati",
      idNumber: "84041200664",
      dateOfBirth: "1984-04-12",
      gender: "Male",
      phone: "+264 81 555 0106",
      address: "Wanaheda, Windhoek",
      fund: "Namibia Medical Care",
      memberNumber: "NMC556677",
      dependantCode: "00",
    });
    const aina = await patient({
      firstName: "Aina",
      lastName: "Nangolo",
      idNumber: "90120100771",
      dateOfBirth: "1990-12-01",
      gender: "Female",
      phone: "+264 81 555 0107",
      address: "Academia, Windhoek",
      fund: "Namibia Medical Care",
      memberNumber: "NMC889900",
      dependantCode: "02",
    });
    const frieda = await patient({
      firstName: "Frieda",
      lastName: "Amadhila",
      idNumber: "79071800552",
      dateOfBirth: "1979-07-18",
      gender: "Female",
      phone: "+264 81 555 0108",
      address: "Pioneerspark, Windhoek",
      fund: "PSEMAS",
      memberNumber: "PSEMAS112233",
      dependantCode: "00",
    });

    async function billedVisit(input: {
      person: { patientId: Id<"patients">; coverageId?: Id<"coverages"> };
      doctorId: Id<"doctors">;
      daysAgo: number;
      billing: "medical_aid" | "cash";
      tariff: string;
      description: string;
      icd10: string;
      icdDescription: string;
      amount: number;
    }) {
      const date = addDays(today, -input.daysAgo);
      const visitId = await ctx.db.insert("visits", {
        practiceId,
        patientId: input.person.patientId,
        doctorId: input.doctorId,
        coverageId: input.billing === "medical_aid" ? input.person.coverageId : undefined,
        date,
        billing: input.billing,
        status: "billed",
      });
      await ctx.db.insert("visitItems", {
        practiceId,
        visitId,
        tariffCode: input.tariff,
        description: input.description,
        icd10: input.icd10,
        icdDescription: input.icdDescription,
        quantity: 1,
        amount: input.amount,
      });
      return { visitId, date };
    }

    async function claimFor(input: {
      visitId: Id<"visits">;
      patientId: Id<"patients">;
      coverageId?: Id<"coverages">;
      reference: string;
      status: "paid" | "submitted" | "rejected" | "part_paid";
      total: number;
      daysAgo: number;
      note: string;
    }) {
      const claimId = await ctx.db.insert("claims", {
        practiceId,
        visitId: input.visitId,
        coverageId: input.coverageId,
        patientId: input.patientId,
        reference: input.reference,
        status: input.status,
        total: input.total,
        channel: "portal",
        submittedAt: atNoon(addDays(today, -input.daysAgo)),
        resubmissionCount: 0,
      });
      await ctx.db.insert("claimEvents", {
        practiceId,
        claimId,
        status: "ready",
        note: "Checks passed.",
        time: atNoon(addDays(today, -input.daysAgo)) - 60_000,
        userId: secretaryId,
      });
      await ctx.db.insert("claimEvents", {
        practiceId,
        claimId,
        status: input.status,
        note: input.note,
        time: atNoon(addDays(today, -input.daysAgo)),
        userId: secretaryId,
      });
      return claimId;
    }

    const selmaVisit = await billedVisit({
      person: selma,
      doctorId: iyaloo,
      daysAgo: 20,
      billing: "medical_aid",
      tariff: "0190",
      description: "General practitioner consultation",
      icd10: "I10",
      icdDescription: "Essential (primary) hypertension",
      amount: 45000,
    });
    const selmaClaim = await claimFor({
      visitId: selmaVisit.visitId,
      patientId: selma.patientId,
      coverageId: selma.coverageId,
      reference: "CLM-1001",
      status: "paid",
      total: 45000,
      daysAgo: 20,
      note: "Submitted on the e-Doc portal.",
    });
    await ctx.db.insert("payments", {
      practiceId,
      claimId: selmaClaim,
      patientId: selma.patientId,
      amount: 45000,
      date: addDays(today, -6),
      source: "payrun",
      payrunReference: "MH-2026-11",
    });

    const petrusVisit = await billedVisit({
      person: petrus,
      doctorId: sara,
      daysAgo: 5,
      billing: "medical_aid",
      tariff: "0190",
      description: "General practitioner consultation",
      icd10: "J06.9",
      icdDescription: "Acute upper respiratory infection, unspecified",
      amount: 45000,
    });
    await claimFor({
      visitId: petrusVisit.visitId,
      patientId: petrus.patientId,
      coverageId: petrus.coverageId,
      reference: "CLM-1002",
      status: "submitted",
      total: 45000,
      daysAgo: 5,
      note: "Submitted on the e-Doc portal.",
    });

    const helenaVisit = await billedVisit({
      person: helena,
      doctorId: iyaloo,
      daysAgo: 12,
      billing: "medical_aid",
      tariff: "0191",
      description: "General practitioner follow-up",
      icd10: "E11.9",
      icdDescription: "Type 2 diabetes mellitus without complications",
      amount: 32000,
    });
    const helenaClaim = await claimFor({
      visitId: helenaVisit.visitId,
      patientId: helena.patientId,
      coverageId: helena.coverageId,
      reference: "CLM-1003",
      status: "rejected",
      total: 32000,
      daysAgo: 12,
      note: "Dependant code mismatch",
    });
    await ctx.db.insert("rejections", {
      practiceId,
      claimId: helenaClaim,
      reason: "Dependant code mismatch",
      administratorMessage: "Dependant 01 is not active on this membership.",
    });

    const ainaVisit = await billedVisit({
      person: aina,
      doctorId: sara,
      daysAgo: 40,
      billing: "medical_aid",
      tariff: "0190",
      description: "General practitioner consultation",
      icd10: "M54.5",
      icdDescription: "Low back pain",
      amount: 45000,
    });
    const ainaClaim = await claimFor({
      visitId: ainaVisit.visitId,
      patientId: aina.patientId,
      coverageId: aina.coverageId,
      reference: "CLM-1004",
      status: "part_paid",
      total: 45000,
      daysAgo: 40,
      note: "Submitted on the e-Doc portal.",
    });
    await ctx.db.insert("payments", {
      practiceId,
      claimId: ainaClaim,
      patientId: aina.patientId,
      amount: 30000,
      date: addDays(today, -18),
      source: "medical_aid",
      payrunReference: "MH-2026-10",
    });
    await ctx.db.insert("invoices", {
      practiceId,
      patientId: aina.patientId,
      claimId: ainaClaim,
      visitId: ainaVisit.visitId,
      number: `INV-${today.slice(0, 4)}-0001`,
      kind: "copay",
      amount: 15000,
      status: "issued",
      issuedAt: atNoon(addDays(today, -10)),
      dueDate: addDays(today, 7),
    });

    const friedaVisit = await billedVisit({
      person: frieda,
      doctorId: iyaloo,
      daysAgo: 8,
      billing: "medical_aid",
      tariff: "0190",
      description: "General practitioner consultation",
      icd10: "N39.0",
      icdDescription: "Urinary tract infection, site not specified",
      amount: 45000,
    });
    const friedaClaim = await claimFor({
      visitId: friedaVisit.visitId,
      patientId: frieda.patientId,
      coverageId: frieda.coverageId,
      reference: "CLM-1005",
      status: "rejected",
      total: 45000,
      daysAgo: 8,
      note: "Duplicate claim",
    });
    await ctx.db.insert("rejections", {
      practiceId,
      claimId: friedaClaim,
      reason: "Duplicate claim",
      administratorMessage: "A claim for this service date and tariff was already received.",
    });

    const johannesVisit = await billedVisit({
      person: johannes,
      doctorId: iyaloo,
      daysAgo: 75,
      billing: "medical_aid",
      tariff: "0190",
      description: "General practitioner consultation",
      icd10: "J00",
      icdDescription: "Acute nasopharyngitis",
      amount: 45000,
    });
    await claimFor({
      visitId: johannesVisit.visitId,
      patientId: johannes.patientId,
      coverageId: johannes.coverageId,
      reference: "CLM-1006",
      status: "submitted",
      total: 45000,
      daysAgo: 75,
      note: "Submitted on the e-Doc portal. Still unpaid.",
    });

    const tomasVisit = await billedVisit({
      person: tomas,
      doctorId: sara,
      daysAgo: 3,
      billing: "cash",
      tariff: "0190",
      description: "General practitioner consultation",
      icd10: "R51",
      icdDescription: "Headache",
      amount: 45000,
    });
    const tomasInvoice = await ctx.db.insert("invoices", {
      practiceId,
      patientId: tomas.patientId,
      visitId: tomasVisit.visitId,
      number: `INV-${today.slice(0, 4)}-0002`,
      kind: "cash",
      amount: 45000,
      status: "issued",
      issuedAt: atNoon(addDays(today, -3)),
      dueDate: addDays(today, -1),
    });
    await ctx.db.insert("messages", {
      practiceId,
      patientId: tomas.patientId,
      invoiceId: tomasInvoice,
      text: `Meerkat Health: invoice INV-${today.slice(0, 4)}-0002 has an outstanding balance of N$450.00. This message has no clinical details. Reply STOP to opt out.`,
      status: "queued",
      time: atNoon(addDays(today, -1)),
      channel: "sms",
    });

    const mariaVisit = await ctx.db.insert("visits", {
      practiceId,
      patientId: maria.patientId,
      doctorId: iyaloo,
      coverageId: maria.coverageId,
      date: today,
      billing: "medical_aid",
      status: "open",
      notes: "Review visit. Add the services after the consultation.",
    });
    await ctx.db.insert("dailyEntries", {
      practiceId,
      patientId: maria.patientId,
      doctorId: iyaloo,
      date: today,
      status: "arrived",
      visitId: mariaVisit,
    });
    await ctx.db.insert("dailyEntries", {
      practiceId,
      patientId: johannes.patientId,
      doctorId: iyaloo,
      date: today,
      status: "expected",
      note: "Blood pressure follow-up",
    });

    await ctx.db.insert("counters", { practiceId, name: "claim", next: 1007 });
    await ctx.db.insert("counters", { practiceId, name: `invoice-${today.slice(0, 4)}`, next: 3 });
    await ctx.db.insert("auditLog", {
      practiceId,
      userId: secretaryId,
      action: "Loaded the demo practice",
      record: "Ongwediva Family Practice",
      time: Date.now(),
    });
    return { seeded: true as const };
  },
});
