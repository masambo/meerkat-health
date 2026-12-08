import { Id } from "../_generated/dataModel";
import { MutationCtx } from "../_generated/server";
import { CONSENT_BILLING } from "./reference";

type TariffRow = readonly [string, string, string, number];
type DiagnosisRow = readonly [string, string];

export async function ensureTariffs(ctx: MutationCtx, rows: readonly TariffRow[]) {
  for (const [code, description, qualification, benchmarkCents] of rows) {
    const existing = await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) => q.eq("type", "tariff").eq("code", code))
      .unique();
    if (!existing) {
      await ctx.db.insert("codes", {
        type: "tariff",
        code,
        description,
        qualification,
        benchmarkCents,
        validFrom: "2026-01-01",
        active: true,
      });
    }
  }
}

export async function ensureDiagnoses(
  ctx: MutationCtx,
  rows: readonly DiagnosisRow[],
  group: "dental" | "optometry" | "radiology" | "pathology" | "physio" | "specialist",
) {
  for (const [code, description] of rows) {
    const existing = await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) => q.eq("type", "icd10").eq("code", code))
      .unique();
    if (!existing) {
      await ctx.db.insert("codes", {
        type: "icd10",
        code,
        description,
        group,
        validFrom: "2026-01-01",
        active: true,
      });
    } else if (!existing.group) {
      await ctx.db.patch(existing._id, { group });
    }
  }
}

export async function ensurePrices(ctx: MutationCtx, practiceId: Id<"practices">, rows: readonly TariffRow[]) {
  for (const [code, , , price] of rows) {
    const existing = await ctx.db
      .query("priceLists")
      .withIndex("by_practice_code", (q) => q.eq("practiceId", practiceId).eq("tariffCode", code))
      .unique();
    if (!existing) await ctx.db.insert("priceLists", { practiceId, tariffCode: code, price });
  }
}

export async function ensureProvider(
  ctx: MutationCtx,
  practiceId: Id<"practices">,
  qualification: string,
  name: string,
  providerNumber: string,
) {
  const doctors = await ctx.db.query("doctors").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
  if (doctors.some((doctor) => doctor.qualification === qualification && doctor.active)) return;
  await ctx.db.insert("doctors", { practiceId, name, qualification, providerNumber, active: true });
}

export async function anchorPatient(ctx: MutationCtx, practiceId: Id<"practices">, userId: Id<"users">, today: string) {
  const patients = await ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
  const sorted = patients.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  if (sorted.length > 0) return sorted;
  const patientId = await ctx.db.insert("patients", {
    practiceId,
    firstName: "Sample",
    lastName: "Patient",
    idNumber: "0000000000000",
    dateOfBirth: "1990-01-01",
    gender: "Female",
    phone: "0810000000",
    cashPatient: true,
    smsOptOut: true,
  });
  await ctx.db.insert("consents", {
    practiceId,
    patientId,
    type: CONSENT_BILLING,
    granted: true,
    date: today,
    userId,
  });
  const created = await ctx.db.get(patientId);
  return created ? [created] : [];
}
