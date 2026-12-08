import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, MutationCtx, query } from "./_generated/server";
import {
  assertDate,
  assertPractice,
  assertRole,
  audit,
  BILLING_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { refreshClaimStatus } from "./payments";

const PAYABLE = ["submitted", "part_paid", "resubmitted", "rejected"];
const MAX_LINES = 2000;

const line = v.object({
  claimReference: v.optional(v.string()),
  memberNumber: v.optional(v.string()),
  serviceDate: v.optional(v.string()),
  amount: v.number(),
  adjustment: v.optional(v.string()),
});

/** FNV-1a, enough to recognise the same file imported twice. */
function fingerprint(parts: string[]) {
  const text = parts.join("\n");
  const fnv = (seed: number) => {
    let hash = seed >>> 0;
    for (let index = 0; index < text.length; index++) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  };
  return fnv(0x811c9dc5) + fnv(0x050c5d1f);
}

const clean = (value?: string) => value?.trim().replace(/\s+/g, "").toUpperCase() || "";

async function paidToward(ctx: MutationCtx, claimId: Id<"claims">) {
  const payments = await ctx.db.query("payments").withIndex("by_claim", (q) => q.eq("claimId", claimId)).collect();
  return { payments, total: payments.reduce((sum, payment) => sum + payment.amount, 0) };
}

export const importFile = mutation({
  args: {
    token: v.string(),
    reference: v.string(),
    fund: v.optional(v.string()),
    date: v.string(),
    controlTotal: v.optional(v.number()),
    lines: v.array(line),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Payment date");
    const practiceId = practiceIdOf(user);
    const reference = args.reference.trim();
    if (!reference) throw new Error("Enter the remittance or payrun reference.");
    if (!args.lines.length) throw new Error("The file has no payment lines.");
    if (args.lines.length > MAX_LINES) throw new Error(`Import at most ${MAX_LINES} lines at a time.`);
    for (const [index, item] of args.lines.entries()) {
      if (!Number.isInteger(item.amount) || item.amount < 0) throw new Error(`Line ${index + 1} has an invalid amount.`);
      if (item.serviceDate) assertDate(item.serviceDate, `Line ${index + 1} service date`);
    }
    const lineTotal = args.lines.reduce((sum, item) => sum + item.amount, 0);
    if (args.controlTotal !== undefined && args.controlTotal !== lineTotal) {
      throw new Error(
        `The lines add up to N$${(lineTotal / 100).toFixed(2)}, but the remittance total is N$${(args.controlTotal / 100).toFixed(2)}. Nothing was imported.`,
      );
    }
    const print = fingerprint(
      args.lines.map((item) =>
        [clean(item.claimReference), clean(item.memberNumber), item.serviceDate ?? "", item.amount].join("|"),
      ),
    );
    const sameFile = await ctx.db
      .query("remittances")
      .withIndex("by_practice_fingerprint", (q) => q.eq("practiceId", practiceId).eq("fingerprint", print))
      .first();
    if (sameFile) throw new Error(`This file was already imported as ${sameFile.reference}. Nothing was posted again.`);
    const sameReference = await ctx.db
      .query("remittances")
      .withIndex("by_practice_reference", (q) => q.eq("practiceId", practiceId).eq("reference", reference))
      .first();
    if (sameReference) throw new Error(`A remittance called ${reference} has already been imported.`);

    const [claims, coverages, visits] = await Promise.all([
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("coverages").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("visits").withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const byReference = new Map(claims.map((claim) => [claim.reference.toUpperCase(), claim]));
    const memberOf = new Map(coverages.map((coverage) => [coverage._id as string, clean(coverage.memberNumber)]));
    const visitDate = new Map(visits.map((visit) => [visit._id as string, visit.date]));

    const remittanceId = await ctx.db.insert("remittances", {
      practiceId,
      reference,
      fund: args.fund?.trim() || undefined,
      date: args.date,
      fingerprint: print,
      controlTotal: args.controlTotal,
      lineTotal,
      lineCount: args.lines.length,
      matchedCount: 0,
      exceptionCount: 0,
      importedAt: Date.now(),
      userId: user._id,
    });

    let matched = 0;
    let exceptions = 0;
    for (const [index, item] of args.lines.entries()) {
      let claim: Doc<"claims"> | undefined;
      let matchedBy: string | undefined;
      const claimReference = clean(item.claimReference);
      if (claimReference) {
        claim = byReference.get(claimReference);
        if (claim) matchedBy = "claim reference";
      }
      if (!claim && clean(item.memberNumber) && item.serviceDate) {
        const candidates = claims.filter(
          (candidate) =>
            candidate.coverageId &&
            memberOf.get(candidate.coverageId) === clean(item.memberNumber) &&
            visitDate.get(candidate.visitId) === item.serviceDate &&
            PAYABLE.includes(candidate.status),
        );
        if (candidates.length === 1) {
          claim = candidates[0];
          matchedBy = "member number and service date";
        }
      }
      const base = {
        practiceId,
        remittanceId,
        row: index + 1,
        claimReference: item.claimReference?.trim() || undefined,
        memberNumber: item.memberNumber?.trim() || undefined,
        serviceDate: item.serviceDate,
        amount: item.amount,
        adjustment: item.adjustment?.trim() || undefined,
        claimId: claim?._id,
        matchedBy,
      };
      const exception = async (reason: string) => {
        exceptions += 1;
        await ctx.db.insert("remittanceLines", { ...base, status: "exception", reason });
      };
      if (!claim) {
        await exception(claimReference ? `No claim ${item.claimReference?.trim()} in this practice.` : "No unique claim matches this member and service date.");
        continue;
      }
      if (item.amount === 0) {
        await exception(item.adjustment ? `Nothing paid: ${item.adjustment.trim()}` : "Nothing paid on this line.");
        continue;
      }
      if (!PAYABLE.includes(claim.status) && claim.status !== "paid") {
        await exception(`Claim ${claim.reference} is ${claim.status.replace("_", " ")}, not awaiting payment.`);
        continue;
      }
      const { payments, total } = await paidToward(ctx, claim._id);
      if (payments.some((payment) => payment.payrunReference === reference && payment.amount === item.amount)) {
        await ctx.db.insert("remittanceLines", { ...base, status: "duplicate", reason: "Already posted from this remittance." });
        continue;
      }
      const outstanding = claim.total - total;
      if (item.amount > outstanding) {
        await exception(
          outstanding <= 0
            ? `Claim ${claim.reference} is already paid in full. Check for a duplicate payment.`
            : `Pays N$${(item.amount / 100).toFixed(2)}, more than the N$${(outstanding / 100).toFixed(2)} outstanding.`,
        );
        continue;
      }
      const paymentId = await ctx.db.insert("payments", {
        practiceId,
        claimId: claim._id,
        patientId: claim.patientId,
        amount: item.amount,
        date: args.date,
        source: "payrun",
        payrunReference: reference,
        note: item.adjustment?.trim() || undefined,
      });
      if (claim.status === "rejected") {
        // A payment on a rejected claim means it was accepted after all; reopen it.
        await ctx.db.patch(claim._id, { status: "submitted" });
        claim = { ...claim, status: "submitted" };
      }
      await refreshClaimStatus(ctx, claim, user);
      await ctx.db.insert("remittanceLines", { ...base, paymentId, status: "matched" });
      matched += 1;
    }
    await ctx.db.patch(remittanceId, { matchedCount: matched, exceptionCount: exceptions });
    await audit(ctx, user, "Imported a remittance", `${reference} · ${matched} matched · ${exceptions} exceptions`);
    return { remittanceId, matched, exceptions, duplicates: args.lines.length - matched - exceptions };
  },
});

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [remittances, open] = await Promise.all([
      ctx.db.query("remittances").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db
        .query("remittanceLines")
        .withIndex("by_practice_status", (q) => q.eq("practiceId", practiceId).eq("status", "exception"))
        .collect(),
    ]);
    const references = new Map(remittances.map((item) => [item._id as string, item.reference]));
    const claimRefs = new Map<string, string>();
    for (const item of open) {
      if (item.claimId && !claimRefs.has(item.claimId)) {
        claimRefs.set(item.claimId, (await ctx.db.get(item.claimId))?.reference ?? "");
      }
    }
    return {
      remittances: remittances
        .sort((a, b) => b.importedAt - a.importedAt)
        .map((item) => ({
          id: item._id,
          reference: item.reference,
          fund: item.fund ?? "",
          date: item.date,
          lineCount: item.lineCount,
          matchedCount: item.matchedCount,
          exceptionCount: item.exceptionCount,
          lineTotal: item.lineTotal,
          controlTotal: item.controlTotal ?? null,
          importedAt: item.importedAt,
        })),
      exceptions: open
        .sort((a, b) => a._creationTime - b._creationTime)
        .map((item) => ({
          id: item._id,
          remittance: references.get(item.remittanceId) ?? "",
          row: item.row,
          claimReference: item.claimReference ?? "",
          memberNumber: item.memberNumber ?? "",
          serviceDate: item.serviceDate ?? "",
          amount: item.amount,
          reason: item.reason ?? "",
          suggestedClaimId: item.claimId ?? null,
          suggestedClaim: item.claimId ? claimRefs.get(item.claimId) ?? "" : "",
        })),
    };
  },
});

export const lines = query({
  args: { token: v.string(), remittanceId: v.id("remittances") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const remittance = await ctx.db.get(args.remittanceId);
    if (!remittance) throw new Error("Remittance not found.");
    assertPractice(user, remittance.practiceId);
    const rows = await ctx.db.query("remittanceLines").withIndex("by_remittance", (q) => q.eq("remittanceId", remittance._id)).collect();
    const refs = new Map<string, string>();
    for (const row of rows) {
      if (row.claimId && !refs.has(row.claimId)) refs.set(row.claimId, (await ctx.db.get(row.claimId))?.reference ?? "");
    }
    return rows
      .sort((a, b) => a.row - b.row)
      .map((row) => ({
        id: row._id,
        row: row.row,
        claimReference: row.claimReference ?? "",
        memberNumber: row.memberNumber ?? "",
        serviceDate: row.serviceDate ?? "",
        amount: row.amount,
        adjustment: row.adjustment ?? "",
        status: row.status,
        matchedBy: row.matchedBy ?? "",
        reason: row.reason ?? "",
        claimId: row.claimId ?? null,
        claim: row.claimId ? refs.get(row.claimId) ?? "" : "",
      }));
  },
});

async function openLine(ctx: MutationCtx, token: string, lineId: Id<"remittanceLines">) {
  const user = await requireUser(ctx, token);
  assertRole(user, BILLING_ROLES);
  const row = await ctx.db.get(lineId);
  if (!row) throw new Error("Remittance line not found.");
  assertPractice(user, row.practiceId);
  if (row.status !== "exception") throw new Error("This line has already been dealt with.");
  const remittance = await ctx.db.get(row.remittanceId);
  if (!remittance) throw new Error("Remittance not found.");
  return { user, row, remittance };
}

async function settle(ctx: MutationCtx, remittanceId: Id<"remittances">, matchedDelta: number) {
  const remittance = await ctx.db.get(remittanceId);
  if (!remittance) return;
  await ctx.db.patch(remittanceId, {
    exceptionCount: Math.max(0, remittance.exceptionCount - 1),
    matchedCount: remittance.matchedCount + matchedDelta,
  });
}

/** Staff allocate an exception line to the claim it belongs to. */
export const allocate = mutation({
  args: { token: v.string(), lineId: v.id("remittanceLines"), claimReference: v.string() },
  handler: async (ctx, args) => {
    const { user, row, remittance } = await openLine(ctx, args.token, args.lineId);
    if (row.amount <= 0) throw new Error("This line paid nothing. Close it with a note instead.");
    const claim = await ctx.db
      .query("claims")
      .withIndex("by_practice_reference", (q) => q.eq("practiceId", row.practiceId).eq("reference", args.claimReference.trim().toUpperCase()))
      .unique();
    if (!claim) throw new Error("No claim with that reference.");
    const { total } = await paidToward(ctx, claim._id);
    if (row.amount > claim.total - total) {
      throw new Error("That would pay more than the claim's outstanding amount.");
    }
    const paymentId = await ctx.db.insert("payments", {
      practiceId: row.practiceId,
      claimId: claim._id,
      patientId: claim.patientId,
      amount: row.amount,
      date: remittance.date,
      source: "payrun",
      payrunReference: remittance.reference,
      note: row.adjustment,
    });
    let current = claim;
    if (claim.status === "rejected") {
      await ctx.db.patch(claim._id, { status: "submitted" });
      current = { ...claim, status: "submitted" };
    }
    await refreshClaimStatus(ctx, current, user);
    await ctx.db.patch(row._id, { status: "resolved", claimId: claim._id, paymentId, matchedBy: "staff" });
    await settle(ctx, remittance._id, 1);
    await audit(ctx, user, "Allocated a remittance line", `${remittance.reference} row ${row.row} → ${claim.reference}`);
    return paymentId;
  },
});

export const close = mutation({
  args: { token: v.string(), lineId: v.id("remittanceLines"), note: v.string() },
  handler: async (ctx, args) => {
    const { user, row, remittance } = await openLine(ctx, args.token, args.lineId);
    const note = args.note.trim();
    if (!note) throw new Error("Say why this line needs no payment posted.");
    await ctx.db.patch(row._id, { status: "resolved", reason: `${row.reason ?? ""} Closed: ${note}`.trim(), matchedBy: "staff" });
    await settle(ctx, remittance._id, 0);
    await audit(ctx, user, "Closed a remittance line", `${remittance.reference} row ${row.row}`);
    return row._id;
  },
});
