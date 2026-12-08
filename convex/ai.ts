import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { audit, CLINICAL_ROLES, assertRole, practiceIdOf, requireUser } from "./lib/auth";

export const prepareExplanation = internalQuery({
  args: { token: v.string(), rejectionId: v.id("rejections") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const rejection = await ctx.db.get(args.rejectionId);
    if (!rejection || rejection.practiceId !== practiceIdOf(user)) throw new Error("Rejection not found.");
    const claim = await ctx.db.get(rejection.claimId);
    if (!claim) throw new Error("Claim not found.");
    const [items, coverage] = await Promise.all([
      ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", claim.visitId)).collect(),
      claim.coverageId ? ctx.db.get(claim.coverageId) : Promise.resolve(null),
    ]);
    return {
      reference: claim.reference,
      status: claim.status,
      reason: rejection.reason,
      administratorMessage: rejection.administratorMessage,
      fund: coverage?.fund ?? "Unknown fund",
      lines: items.map((item) => ({
        tariffCode: item.tariffCode,
        tariffDescription: item.description,
        icd10: item.icd10,
        icdDescription: item.icdDescription,
      })),
    };
  },
});

export const noteExplanation = internalMutation({
  args: { token: v.string(), reference: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    await audit(ctx, user, "Asked for a rejection explanation", args.reference);
  },
});

function fallback(payload: {
  reason: string;
  administratorMessage: string;
  fund: string;
  lines: { tariffCode: string; icd10: string }[];
}) {
  const lines = payload.lines.map((line) => `${line.tariffCode} / ${line.icd10}`).join(", ") || "no services";
  const message = payload.administratorMessage || "No extra administrator message was recorded.";
  return [
    `This claim was rejected because: ${payload.reason}.`,
    `The administrator said: ${message}`,
    `Fund: ${payload.fund}. Services: ${lines}.`,
    "Compare the member number and dependant code with the medical aid card, confirm the tariff and ICD-10 codes for the service date, correct the visit, run the checks again, and resubmit.",
    "A person must approve any change. This does not alter the claim, and it is not medical advice.",
  ].join("\n\n");
}

export const explain = action({
  args: { token: v.string(), rejectionId: v.id("rejections") },
  handler: async (ctx, args) => {
    const payload = await ctx.runQuery(internal.ai.prepareExplanation, args);
    await ctx.runMutation(internal.ai.noteExplanation, {
      token: args.token,
      reference: payload.reference,
    });
    const rulesText = fallback(payload);
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return { source: "rules" as const, text: rulesText };
    try {
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL ?? "claude-haiku-4-5",
          max_tokens: 500,
          system:
            "You explain medical aid claim rejections for billing staff at a Namibian practice. You are not a clinician and must not give medical advice. Suggest only administrative fixes. Do not invent tariff or ICD-10 codes. Do not ask for or repeat patient names, ID numbers, or member numbers. Keep it under 160 words.",
          messages: [
            {
              role: "user",
              content: `Rejection reason: ${payload.reason}\nAdministrator message: ${payload.administratorMessage || "none"}\nFund: ${payload.fund}\nServices: ${payload.lines
                .map((line) => `${line.tariffCode} ${line.tariffDescription}; ICD-10 ${line.icd10} ${line.icdDescription}`)
                .join(" | ")}`,
            },
          ],
        }),
      });
      if (!response.ok) return { source: "rules" as const, text: rulesText };
      const body = (await response.json()) as { content?: { type: string; text?: string }[] };
      const text = body.content?.find((block) => block.type === "text")?.text?.trim();
      if (!text) return { source: "rules" as const, text: rulesText };
      return { source: "assistant" as const, text: text.slice(0, 1500) };
    } catch {
      return { source: "rules" as const, text: rulesText };
    }
  },
});
