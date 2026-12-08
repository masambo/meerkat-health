import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { MutationCtx, mutation, query } from "./_generated/server";
import {
  assertRole,
  audit,
  BILLING_ROLES,
  CLINICAL_ROLES,
  nextNumber,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { CheckContext, runChecks } from "./lib/checks";
import { CONSENT_BILLING, REJECTION_REASONS } from "./lib/reference";

const CHANNELS = [
  { id: "csv", label: "CSV export", available: true, detail: "Download a clean claim and submit it through the administrator portal." },
  { id: "pdf", label: "Printable claim", available: true, detail: "Print or save a PDF and submit it through the practice's current channel." },
  { id: "portal", label: "Recorded on e-Doc", available: true, detail: "Record that the claim was submitted on the Methealth e-Doc portal." },
  { id: "mediswitch_external", label: "MediSwitch (submitted externally)", available: true, detail: "Enter the reference from the submission made in your existing MediSwitch-enabled software." },
  { id: "mediswitch_direct", label: "MediSwitch integration", available: false, detail: "Direct transmission requires vendor onboarding and an approved test connection." },
  { id: "methealth", label: "Direct to Methealth", available: false, detail: "API or secure file transfer after an agreement with Methealth." },
  { id: "prosperity", label: "Prosperity Health", available: false, detail: "Planned after the Methealth connection is working." },
];

async function loadClaim(ctx: MutationCtx, token: string, claimId: Id<"claims">, roles: Doc<"users">["role"][]) {
  const user = await requireUser(ctx, token);
  assertRole(user, roles);
  const claim = await ctx.db.get(claimId);
  if (!claim) throw new Error("Claim not found.");
  if (claim.practiceId !== practiceIdOf(user)) throw new Error("That record belongs to another practice.");
  return { user, claim };
}

async function event(
  ctx: MutationCtx,
  claim: Doc<"claims">,
  user: Doc<"users">,
  status: string,
  note: string,
  submission?: { submissionChannel: string; externalReference?: string; snapshotId: Id<"claimSubmissionSnapshots"> },
) {
  await ctx.db.insert("claimEvents", {
    practiceId: claim.practiceId,
    claimId: claim._id,
    status,
    note,
    time: Date.now(),
    userId: user._id,
    ...submission,
  });
}

export const channels = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    return CHANNELS;
  },
});

export const reasons = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireUser(ctx, args.token);
    return REJECTION_REASONS;
  },
});

export const list = query({
  args: { token: v.string(), status: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [claims, patients, payments] = await Promise.all([
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const paid = new Map<string, number>();
    for (const payment of payments) {
      if (!payment.claimId) continue;
      paid.set(payment.claimId, (paid.get(payment.claimId) ?? 0) + payment.amount);
    }
    return claims
      .filter((claim) => !args.status || claim.status === args.status)
      .map((claim) => ({
        id: claim._id,
        reference: claim.reference,
        status: claim.status,
        total: claim.total,
        paid: paid.get(claim._id) ?? 0,
        patientName: names.get(claim.patientId) ?? "Patient",
        submittedAt: claim.submittedAt ?? null,
        channel: claim.channel ?? null,
        externalReference: claim.externalReference ?? null,
      }))
      .sort((a, b) => (b.submittedAt ?? 0) - (a.submittedAt ?? 0) || b.reference.localeCompare(a.reference));
  },
});

export const get = query({
  args: { token: v.string(), claimId: v.id("claims") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const claim = await ctx.db.get(args.claimId);
    if (!claim || claim.practiceId !== practiceIdOf(user)) return null;
    const [visit, patient, practice, events, checks, rejections, payments, items, invoices] = await Promise.all([
      ctx.db.get(claim.visitId),
      ctx.db.get(claim.patientId),
      ctx.db.get(claim.practiceId),
      ctx.db.query("claimEvents").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect(),
      ctx.db.query("claimChecks").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect(),
      ctx.db.query("rejections").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect(),
      ctx.db.query("payments").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect(),
      ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", claim.visitId)).collect(),
      ctx.db.query("invoices").withIndex("by_patient", (q) => q.eq("patientId", claim.patientId)).collect(),
    ]);
    const doctor = visit ? await ctx.db.get(visit.doctorId) : null;
    const coverage = claim.coverageId ? await ctx.db.get(claim.coverageId) : null;
    const users = await ctx.db
      .query("users")
      .withIndex("by_practice", (q) => q.eq("practiceId", claim.practiceId))
      .collect();
    const userNames = new Map(users.map((person) => [person._id, person.name]));
    return {
      claim,
      visit,
      patient,
      practice,
      doctor,
      coverage,
      items,
      checks,
      rejections: rejections.sort((a, b) => b._creationTime - a._creationTime),
      payments: payments.sort((a, b) => b.date.localeCompare(a.date)),
      invoices: invoices.filter((invoice) => invoice.claimId === claim._id),
      events: events
        .sort((a, b) => a.time - b.time)
        .map((item) => ({ ...item, userName: userNames.get(item.userId) ?? "Staff" })),
      paid: payments.reduce((sum, payment) => sum + payment.amount, 0),
    };
  },
});

export const prepare = mutation({
  args: { token: v.string(), visitId: v.id("visits"), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.today)) throw new Error("Today must be a date.");
    const visit = await ctx.db.get(args.visitId);
    if (!visit || visit.practiceId !== practiceIdOf(user)) throw new Error("Visit not found.");
    const existing = await ctx.db.query("claims").withIndex("by_visit", (q) => q.eq("visitId", visit._id)).unique();
    if (existing && ["submitted", "paid", "part_paid", "resubmitted", "written_off"].includes(existing.status)) {
      throw new Error("This claim has already been sent. Record a rejection before changing it.");
    }
    const [patient, doctor, practice, items, rules, tariffs, medicines, diagnoses, consents] = await Promise.all([
      ctx.db.get(visit.patientId),
      ctx.db.get(visit.doctorId),
      ctx.db.get(visit.practiceId),
      ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", visit._id)).collect(),
      ctx.db.query("rules").collect(),
      ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "tariff")).collect(),
      ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "medicine")).collect(),
      ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "icd10")).collect(),
      ctx.db.query("consents").withIndex("by_patient", (q) => q.eq("patientId", visit.patientId)).collect(),
    ]);
    if (!patient || !doctor || !practice) throw new Error("The visit is missing practice details.");
    const coverage = visit.coverageId ? await ctx.db.get(visit.coverageId) : null;
    const context: CheckContext = {
      practiceNumber: practice.practiceNumber,
      providerNumber: doctor.providerNumber,
      qualification: doctor.qualification,
      isCash: visit.billing === "cash",
      fund: coverage?.fund ?? "",
      memberNumber: coverage?.memberNumber ?? "",
      dependantCode: coverage?.dependantCode ?? "",
      hasBillingConsent: consents.some((consent) => consent.type === CONSENT_BILLING && consent.granted),
      serviceDate: visit.date,
      today: args.today,
      items: items.map((item) => ({
        tariffCode: item.tariffCode,
        icd10: item.icd10,
        secondaryIcd10: item.secondaryIcd10,
        quantity: item.quantity,
        amount: item.amount,
        medicine: Boolean(item.stockItemId),
      })),
      tariffs: new Map([...tariffs, ...medicines].map((code) => [code.code, code])),
      diagnoses: new Map(diagnoses.map((code) => [code.code, code])),
    };
    const hits = runChecks(rules, context);
    const errors = hits.filter((hit) => hit.severity === "error");
    const warnings = hits.filter((hit) => hit.severity === "warning");
    const status = errors.length > 0 ? "draft" : warnings.length > 0 ? "validated" : "ready";
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    let claimId = existing?._id;
    if (!existing) {
      const number = await nextNumber(ctx, practice._id, "claim", 1001);
      claimId = await ctx.db.insert("claims", {
        practiceId: practice._id,
        visitId: visit._id,
        coverageId: coverage?._id,
        patientId: patient._id,
        reference: `CLM-${number}`,
        status,
        total,
        resubmissionCount: 0,
      });
    } else {
      await ctx.db.patch(existing._id, { status, total, coverageId: coverage?._id });
      const previous = await ctx.db.query("claimChecks").withIndex("by_claim", (q) => q.eq("claimId", existing._id)).collect();
      for (const check of previous) await ctx.db.delete(check._id);
    }
    const claim = await ctx.db.get(claimId!);
    if (!claim) throw new Error("The claim could not be saved.");
    for (const hit of hits) {
      await ctx.db.insert("claimChecks", {
        practiceId: practice._id,
        claimId: claim._id,
        ruleCode: hit.code,
        severity: hit.severity,
        message: hit.message,
      });
    }
    if (status !== "draft") {
      const open = await ctx.db.query("rejections").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect();
      for (const rejection of open) {
        if (!rejection.fixedAt) await ctx.db.patch(rejection._id, { fixedAt: Date.now() });
      }
    }
    await ctx.db.patch(visit._id, { status: items.length ? "billed" : "open" });
    await event(
      ctx,
      claim,
      user,
      status,
      errors.length
        ? `${errors.length} check${errors.length === 1 ? "" : "s"} still to fix.`
        : warnings.length
          ? "Checks passed with warnings."
          : "Checks passed.",
    );
    await audit(ctx, user, "Ran claim checks", claim.reference);
    return { claimId: claim._id, status, errors: errors.length, warnings: warnings.length, reference: claim.reference };
  },
});

export const markReady = mutation({
  args: { token: v.string(), claimId: v.id("claims") },
  handler: async (ctx, args) => {
    const { user, claim } = await loadClaim(ctx, args.token, args.claimId, BILLING_ROLES);
    if (claim.status !== "validated" && claim.status !== "ready") {
      throw new Error("Fix the claim checks before marking it ready.");
    }
    await ctx.db.patch(claim._id, { status: "ready" });
    await event(ctx, claim, user, "ready", "Marked ready to submit.");
    await audit(ctx, user, "Marked a claim ready", claim.reference);
    return claim._id;
  },
});

export const markSubmitted = mutation({
  args: { token: v.string(), claimId: v.id("claims"), channel: v.string(), note: v.optional(v.string()), externalReference: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const { user, claim } = await loadClaim(ctx, args.token, args.claimId, BILLING_ROLES);
    const channel = CHANNELS.find((item) => item.id === args.channel && item.available);
    if (!channel) throw new Error("Choose an available submission channel.");
    const externalReference = args.externalReference?.trim() || undefined;
    if (channel.id === "mediswitch_external" && !externalReference) throw new Error("Enter the MediSwitch submission reference.");
    if (externalReference && externalReference.length > 120) throw new Error("Keep the submission reference within 120 characters.");
    if (claim.status !== "ready") throw new Error("The claim must be ready before it is submitted.");
    const rejections = await ctx.db.query("rejections").withIndex("by_claim", (q) => q.eq("claimId", claim._id)).collect();
    const again = rejections.length > 0 || claim.resubmissionCount > 0;
    const status = again ? "resubmitted" : "submitted";
    const [visit, practice, coverage, items] = await Promise.all([
      ctx.db.get(claim.visitId),
      ctx.db.get(claim.practiceId),
      claim.coverageId ? ctx.db.get(claim.coverageId) : null,
      ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", claim.visitId)).collect(),
    ]);
    if (!practice || !visit || visit.practiceId !== practice._id || visit.patientId !== claim.patientId) {
      throw new Error("Review the visit and practice before recording this submission.");
    }
    const doctor = await ctx.db.get(visit.doctorId);
    if (visit.billing === "medical_aid" && !coverage) throw new Error("Review the medical aid cover before recording this submission.");
    if (!doctor || doctor.practiceId !== practice._id || (coverage && (coverage.practiceId !== practice._id || coverage.patientId !== claim.patientId))) {
      throw new Error("Review the treating provider and cover before recording this submission.");
    }
    if (!items.length || items.some((item) => item.practiceId !== practice._id) || items.reduce((sum, item) => sum + item.amount, 0) !== claim.total) {
      throw new Error("The service lines have changed. Run the claim checks again.");
    }
    const submittedAt = Date.now();
    const snapshotId = await ctx.db.insert("claimSubmissionSnapshots", {
      practiceId: practice._id,
      claimId: claim._id,
      payload: JSON.stringify({
        format: "meerkat.practice-claim",
        version: 1,
        claimId: claim._id,
        reference: claim.reference,
        attempt: claim.resubmissionCount + (again ? 2 : 1),
        recordedAt: new Date(submittedAt).toISOString(),
        source: "staff_recorded",
        channel: channel.id,
        externalReference: externalReference ?? null,
        practiceNumber: practice.practiceNumber,
        providerNumber: doctor.providerNumber,
        patientId: claim.patientId,
        coverage: coverage ? {
          fund: coverage.fund, memberNumber: coverage.memberNumber, dependantCode: coverage.dependantCode,
        } : null,
        serviceDate: visit.date,
        currency: "NAD",
        totalCents: claim.total,
        lines: items.map((item) => ({
          lineId: item._id, tariffCode: item.tariffCode, primaryIcd10: item.icd10,
          secondaryIcd10: item.secondaryIcd10 ?? [], quantity: item.quantity, amountCents: item.amount,
        })),
      }, null, 2),
    });
    const payments = await ctx.db
      .query("payments")
      .withIndex("by_claim", (q) => q.eq("claimId", claim._id))
      .collect();
    const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
    const finalStatus = paid >= claim.total && paid > 0 ? "paid" : paid > 0 ? "part_paid" : status;
    await ctx.db.patch(claim._id, {
      status: finalStatus,
      channel: channel.id,
      externalReference,
      submittedAt,
      resubmissionCount: again ? claim.resubmissionCount + 1 : claim.resubmissionCount,
    });
    await event(ctx, claim, user, finalStatus, args.note?.trim() || "Staff recorded an external submission.", {
      submissionChannel: channel.id, externalReference, snapshotId,
    });
    await audit(ctx, user, again ? "Resubmitted a claim" : "Submitted a claim", claim.reference);
    return claim._id;
  },
});

export const submissionSnapshot = query({
  args: { token: v.string(), claimId: v.id("claims"), snapshotId: v.id("claimSubmissionSnapshots") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const snapshot = await ctx.db.get(args.snapshotId);
    if (!snapshot || snapshot.practiceId !== practiceIdOf(user) || snapshot.claimId !== args.claimId) {
      throw new Error("Submission record not found.");
    }
    return snapshot.payload;
  },
});

export const reject = mutation({
  args: {
    token: v.string(),
    claimId: v.id("claims"),
    reason: v.string(),
    administratorMessage: v.string(),
  },
  handler: async (ctx, args) => {
    const { user, claim } = await loadClaim(ctx, args.token, args.claimId, BILLING_ROLES);
    if (!["submitted", "resubmitted", "part_paid"].includes(claim.status)) {
      throw new Error("Only a claim that has been sent can be marked rejected.");
    }
    if (!args.reason.trim()) throw new Error("Choose a rejection reason.");
    await ctx.db.insert("rejections", {
      practiceId: claim.practiceId,
      claimId: claim._id,
      reason: args.reason.trim(),
      administratorMessage: args.administratorMessage.trim(),
    });
    await ctx.db.patch(claim._id, { status: "rejected" });
    await event(ctx, claim, user, "rejected", args.reason.trim());
    await audit(ctx, user, "Recorded a rejection", claim.reference);
    return claim._id;
  },
});

export const writeOff = mutation({
  args: { token: v.string(), claimId: v.id("claims"), note: v.string() },
  handler: async (ctx, args) => {
    const { user, claim } = await loadClaim(ctx, args.token, args.claimId, BILLING_ROLES);
    if (claim.status === "paid" || claim.status === "written_off") {
      throw new Error("This claim is already closed.");
    }
    if (!args.note.trim()) throw new Error("Add a note explaining the write-off.");
    await ctx.db.patch(claim._id, { status: "written_off" });
    await event(ctx, claim, user, "written_off", args.note.trim());
    await audit(ctx, user, "Wrote off a claim", claim.reference);
    return claim._id;
  },
});

export const addNote = mutation({
  args: { token: v.string(), claimId: v.id("claims"), note: v.string() },
  handler: async (ctx, args) => {
    const { user, claim } = await loadClaim(ctx, args.token, args.claimId, CLINICAL_ROLES);
    if (!args.note.trim()) throw new Error("Write a note first.");
    await event(ctx, claim, user, claim.status, args.note.trim());
    await audit(ctx, user, "Added a claim note", claim.reference);
    return claim._id;
  },
});
