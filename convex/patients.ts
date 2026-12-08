import { v } from "convex/values";
import { cleanValues } from "./custom";
import { Id } from "./_generated/dataModel";
import { mutation, MutationCtx, query } from "./_generated/server";
import {
  assertDate,
  assertPractice,
  assertRole,
  audit,
  BILLING_ROLES,
  CLINICAL_ROLES,
  practiceIdOf,
  requireUser,
  type Role,
} from "./lib/auth";
import {
  administratorFor,
  CONSENT_BILLING,
  CONSENT_SMS,
} from "./lib/reference";

async function ownedPatient(
  ctx: MutationCtx,
  token: string,
  patientId: Id<"patients">,
  roles: Role[],
) {
  const user = await requireUser(ctx, token);
  assertRole(user, roles);
  const patient = await ctx.db.get(patientId);
  if (!patient) throw new Error("Patient not found.");
  assertPractice(user, patient.practiceId);
  return { user, patient };
}

export const list = query({
  args: { token: v.string(), search: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const patients = await ctx.db
      .query("patients")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
    const needle = args.search?.trim().toLowerCase() ?? "";
    const coverages = await ctx.db
      .query("coverages")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
    return patients
      .filter((patient) => {
        if (!needle) return true;
        const coverage = coverages.find(
          (item) => item.patientId === patient._id && item.active,
        );
        const haystack = [
          patient.firstName,
          patient.lastName,
          patient.idNumber,
          patient.phone,
          coverage?.memberNumber ?? "",
          coverage?.fund ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      })
      .sort(
        (a, b) =>
          a.lastName.localeCompare(b.lastName) ||
          a.firstName.localeCompare(b.firstName),
      )
      .map((patient) => {
        const coverage = coverages.find(
          (item) => item.patientId === patient._id && item.active,
        );
        return {
          id: patient._id,
          firstName: patient.firstName,
          lastName: patient.lastName,
          idNumber: patient.idNumber,
          phone: patient.phone,
          dateOfBirth: patient.dateOfBirth,
          cashPatient: patient.cashPatient,
          fund: coverage?.fund ?? null,
          memberNumber: coverage?.memberNumber ?? null,
          dependantCode: coverage?.dependantCode ?? null,
        };
      });
  },
});

export const get = query({
  args: { token: v.string(), patientId: v.id("patients") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const patient = await ctx.db.get(args.patientId);
    if (!patient) return null;
    assertPractice(user, patient.practiceId);
    const [coverages, consents, visits, invoices, messages] = await Promise.all(
      [
        ctx.db
          .query("coverages")
          .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
          .collect(),
        ctx.db
          .query("consents")
          .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
          .collect(),
        ctx.db
          .query("visits")
          .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
          .collect(),
        ctx.db
          .query("invoices")
          .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
          .collect(),
        ctx.db
          .query("messages")
          .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
          .collect(),
      ],
    );
    const doctors = await ctx.db
      .query("doctors")
      .withIndex("by_practice", (q) => q.eq("practiceId", patient.practiceId))
      .collect();
    const doctorName = new Map(
      doctors.map((doctor) => [doctor._id, doctor.name]),
    );
    const idFileUrl = patient.idStorageId
      ? await ctx.storage.getUrl(patient.idStorageId)
      : null;
    const coverageViews = await Promise.all(
      coverages.map(async (coverage) => ({
        ...coverage,
        cardUrl: coverage.cardStorageId
          ? await ctx.storage.getUrl(coverage.cardStorageId)
          : null,
      })),
    );
    return {
      patient,
      coverages: coverageViews.sort(
        (a, b) => Number(b.active) - Number(a.active),
      ),
      consents: consents.sort((a, b) => b.date.localeCompare(a.date)),
      visits: visits
        .map((visit) => ({
          ...visit,
          doctorName: doctorName.get(visit.doctorId) ?? "Doctor",
        }))
        .sort((a, b) => b.date.localeCompare(a.date)),
      invoices: invoices.sort((a, b) => b.issuedAt - a.issuedAt),
      messages: messages.sort((a, b) => b.time - a.time),
      idFileUrl,
    };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    firstName: v.string(),
    lastName: v.string(),
    idNumber: v.string(),
    dateOfBirth: v.string(),
    gender: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    cashPatient: v.boolean(),
    billingConsent: v.boolean(),
    smsConsent: v.boolean(),
    fund: v.optional(v.string()),
    memberNumber: v.optional(v.string()),
    dependantCode: v.optional(v.string()),
    mainMemberName: v.optional(v.string()),
    today: v.string(),
    custom: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const extra = (await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).filter(
      (field) => field.entity === "patient" && field.active,
    );
    const custom = cleanValues(extra, args.custom ?? {});
    assertDate(args.today, "Today");
    assertDate(args.dateOfBirth, "Date of birth");
    if (
      !args.firstName.trim() ||
      !args.lastName.trim() ||
      !args.idNumber.trim() ||
      !args.phone.trim()
    ) {
      throw new Error("Name, ID number, and phone are required.");
    }
    if (!args.billingConsent)
      throw new Error(
        "Record consent for treatment and billing before registering the patient.",
      );
    const duplicate = await ctx.db
      .query("patients")
      .withIndex("by_practice_idNumber", (q) =>
        q.eq("practiceId", practiceId).eq("idNumber", args.idNumber.trim()),
      )
      .unique();
    if (duplicate)
      throw new Error(
        "A patient with that ID number is already on the register.",
      );
    const patientId = await ctx.db.insert("patients", {
      practiceId,
      firstName: args.firstName.trim(),
      lastName: args.lastName.trim(),
      idNumber: args.idNumber.trim(),
      dateOfBirth: args.dateOfBirth,
      gender: args.gender,
      phone: args.phone.trim(),
      email: args.email?.trim() || undefined,
      address: args.address?.trim() || undefined,
      cashPatient: args.cashPatient,
      smsOptOut: !args.smsConsent,
      custom: Object.keys(custom).length ? custom : undefined,
    });
    await ctx.db.insert("consents", {
      practiceId,
      patientId,
      type: CONSENT_BILLING,
      granted: true,
      date: args.today,
      userId: user._id,
    });
    await ctx.db.insert("consents", {
      practiceId,
      patientId,
      type: CONSENT_SMS,
      granted: args.smsConsent,
      date: args.today,
      userId: user._id,
    });
    if (!args.cashPatient) {
      const fund = args.fund?.trim() ?? "";
      const memberNumber = args.memberNumber?.trim() ?? "";
      const dependantCode = args.dependantCode?.trim() ?? "";
      if (!fund || !memberNumber || !/^\d{2}$/.test(dependantCode)) {
        throw new Error(
          "Medical aid patients need a fund, member number, and two-digit dependant code.",
        );
      }
      await ctx.db.insert("coverages", {
        practiceId,
        patientId,
        fund,
        administrator: administratorFor(fund) || "Administrator",
        memberNumber,
        dependantCode,
        mainMemberName:
          args.mainMemberName?.trim() ||
          `${args.firstName.trim()} ${args.lastName.trim()}`,
        active: true,
      });
    }
    await audit(
      ctx,
      user,
      "Registered a patient",
      `${args.firstName.trim()} ${args.lastName.trim()}`,
    );
    return patientId;
  },
});

export const update = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    firstName: v.string(),
    lastName: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    gender: v.string(),
    dateOfBirth: v.string(),
    cashPatient: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { user, patient } = await ownedPatient(
      ctx,
      args.token,
      args.patientId,
      BILLING_ROLES,
    );
    assertDate(args.dateOfBirth, "Date of birth");
    if (!args.firstName.trim() || !args.lastName.trim() || !args.phone.trim()) {
      throw new Error("Name and phone are required.");
    }
    await ctx.db.patch(patient._id, {
      firstName: args.firstName.trim(),
      lastName: args.lastName.trim(),
      phone: args.phone.trim(),
      email: args.email?.trim() || undefined,
      address: args.address?.trim() || undefined,
      gender: args.gender,
      dateOfBirth: args.dateOfBirth,
      cashPatient: args.cashPatient,
    });
    await audit(
      ctx,
      user,
      "Updated a patient",
      `${args.firstName.trim()} ${args.lastName.trim()}`,
    );
    return patient._id;
  },
});

export const addCoverage = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    fund: v.string(),
    memberNumber: v.string(),
    dependantCode: v.string(),
    mainMemberName: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, patient } = await ownedPatient(
      ctx,
      args.token,
      args.patientId,
      BILLING_ROLES,
    );
    const fund = args.fund.trim();
    const memberNumber = args.memberNumber.trim();
    const dependantCode = args.dependantCode.trim();
    if (
      !fund ||
      !memberNumber ||
      !/^\d{2}$/.test(dependantCode) ||
      !args.mainMemberName.trim()
    ) {
      throw new Error(
        "Fund, member number, dependant code, and main member name are required.",
      );
    }
    const existing = await ctx.db
      .query("coverages")
      .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
      .collect();
    for (const coverage of existing) {
      if (coverage.active) await ctx.db.patch(coverage._id, { active: false });
    }
    const id = await ctx.db.insert("coverages", {
      practiceId: patient.practiceId,
      patientId: patient._id,
      fund,
      administrator: administratorFor(fund) || "Administrator",
      memberNumber,
      dependantCode,
      mainMemberName: args.mainMemberName.trim(),
      active: true,
    });
    await ctx.db.patch(patient._id, { cashPatient: false });
    await audit(
      ctx,
      user,
      "Updated medical aid details",
      `${patient.firstName} ${patient.lastName}`,
    );
    return id;
  },
});

export const recordConsent = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    type: v.string(),
    granted: v.boolean(),
    today: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, patient } = await ownedPatient(
      ctx,
      args.token,
      args.patientId,
      BILLING_ROLES,
    );
    assertDate(args.today, "Today");
    if (![CONSENT_BILLING, CONSENT_SMS].includes(args.type))
      throw new Error("Unknown consent type.");
    await ctx.db.insert("consents", {
      practiceId: patient.practiceId,
      patientId: patient._id,
      type: args.type,
      granted: args.granted,
      date: args.today,
      note: args.note?.trim() || undefined,
      userId: user._id,
    });
    if (args.type === CONSENT_SMS)
      await ctx.db.patch(patient._id, { smsOptOut: !args.granted });
    await audit(
      ctx,
      user,
      "Recorded consent",
      `${patient.firstName} ${patient.lastName}`,
    );
    return patient._id;
  },
});

export const generateUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    practiceIdOf(user);
    return ctx.storage.generateUploadUrl();
  },
});

export const attachFile = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    storageId: v.id("_storage"),
    kind: v.union(v.literal("id"), v.literal("card")),
    coverageId: v.optional(v.id("coverages")),
  },
  handler: async (ctx, args) => {
    const { user, patient } = await ownedPatient(
      ctx,
      args.token,
      args.patientId,
      BILLING_ROLES,
    );
    if (args.kind === "id") {
      await ctx.db.patch(patient._id, { idStorageId: args.storageId });
    } else {
      if (!args.coverageId)
        throw new Error("Choose the medical aid record for this card.");
      const coverage = await ctx.db.get(args.coverageId);
      if (!coverage || coverage.patientId !== patient._id)
        throw new Error("Medical aid record not found.");
      await ctx.db.patch(coverage._id, { cardStorageId: args.storageId });
    }
    await audit(
      ctx,
      user,
      args.kind === "id" ? "Stored an ID scan" : "Stored a medical aid card",
      `${patient.firstName} ${patient.lastName}`,
    );
    return patient._id;
  },
});

const importRow = v.object({
  row: v.number(),
  firstName: v.string(),
  lastName: v.string(),
  idNumber: v.string(),
  dateOfBirth: v.string(),
  gender: v.optional(v.string()),
  phone: v.string(),
  email: v.optional(v.string()),
  address: v.optional(v.string()),
  fund: v.optional(v.string()),
  memberNumber: v.optional(v.string()),
  dependantCode: v.optional(v.string()),
  mainMemberName: v.optional(v.string()),
  smsConsent: v.optional(v.boolean()),
});

/**
 * Bring patients over from a previous system. Each row stands alone: a bad row
 * is reported back and the rest still import. Existing ID numbers are skipped.
 */
export const importMany = mutation({
  args: {
    token: v.string(),
    today: v.string(),
    consentConfirmed: v.boolean(),
    source: v.string(),
    rows: v.array(importRow),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    assertDate(args.today, "Today");
    if (!args.consentConfirmed) {
      throw new Error("Confirm that these patients gave treatment and billing consent at the practice.");
    }
    if (args.rows.length > 200) throw new Error("Send at most 200 patients at a time.");
    const source = args.source.trim().slice(0, 80) || "previous system";
    const created: number[] = [];
    const skipped: { row: number; reason: string }[] = [];
    const seen = new Set<string>();
    for (const item of args.rows) {
      const firstName = item.firstName.trim();
      const lastName = item.lastName.trim();
      const idNumber = item.idNumber.trim();
      const phone = item.phone.trim();
      if (!firstName || !lastName || !idNumber || !phone) {
        skipped.push({ row: item.row, reason: "Name, ID number, and phone are required." });
        continue;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateOfBirth)) {
        skipped.push({ row: item.row, reason: "Date of birth must be YYYY-MM-DD." });
        continue;
      }
      if (seen.has(idNumber)) {
        skipped.push({ row: item.row, reason: "This ID number appears twice in the file." });
        continue;
      }
      seen.add(idNumber);
      const duplicate = await ctx.db
        .query("patients")
        .withIndex("by_practice_idNumber", (q) => q.eq("practiceId", practiceId).eq("idNumber", idNumber))
        .unique();
      if (duplicate) {
        skipped.push({ row: item.row, reason: "Already on the register." });
        continue;
      }
      const fund = item.fund?.trim() ?? "";
      const memberNumber = item.memberNumber?.trim() ?? "";
      const dependantCode = (item.dependantCode?.trim() ?? "").padStart(fund ? 2 : 0, "0");
      if (fund && (!memberNumber || !/^\d{2}$/.test(dependantCode))) {
        skipped.push({ row: item.row, reason: "Medical aid rows need a member number and a two-digit dependant code." });
        continue;
      }
      const gender = (item.gender ?? "").trim().toLowerCase();
      const patientId = await ctx.db.insert("patients", {
        practiceId,
        firstName,
        lastName,
        idNumber,
        dateOfBirth: item.dateOfBirth,
        gender: gender.startsWith("f") ? "female" : gender.startsWith("m") ? "male" : "other",
        phone,
        email: item.email?.trim() || undefined,
        address: item.address?.trim() || undefined,
        cashPatient: !fund,
        smsOptOut: !item.smsConsent,
      });
      await ctx.db.insert("consents", {
        practiceId,
        patientId,
        type: CONSENT_BILLING,
        granted: true,
        date: args.today,
        note: `Imported from ${source}. Consent confirmed by ${user.name}.`,
        userId: user._id,
      });
      await ctx.db.insert("consents", {
        practiceId,
        patientId,
        type: CONSENT_SMS,
        granted: Boolean(item.smsConsent),
        date: args.today,
        note: `Imported from ${source}.`,
        userId: user._id,
      });
      if (fund) {
        await ctx.db.insert("coverages", {
          practiceId,
          patientId,
          fund,
          administrator: administratorFor(fund) || "Administrator",
          memberNumber,
          dependantCode,
          mainMemberName: item.mainMemberName?.trim() || `${firstName} ${lastName}`,
          active: true,
        });
      }
      created.push(item.row);
    }
    if (created.length) {
      await audit(ctx, user, "Imported patients", `${created.length} from ${source}`);
    }
    return { created: created.length, skipped };
  },
});
