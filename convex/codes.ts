import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { assertRole, audit, CLINICAL_ROLES, requireUser } from "./lib/auth";

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    if (user.role !== "platform_admin") assertRole(user, CLINICAL_ROLES);
    const [rules, codes] = await Promise.all([ctx.db.query("rules").collect(), ctx.db.query("codes").collect()]);
    return {
      canEdit: user.role === "platform_admin",
      rules: rules.sort((a, b) => a.name.localeCompare(b.name)),
      tariffs: codes.filter((code) => code.type === "tariff").sort((a, b) => a.code.localeCompare(b.code)),
      diagnoses: codes.filter((code) => code.type === "icd10").sort((a, b) => a.code.localeCompare(b.code)),
    };
  },
});

export const updateRule = mutation({
  args: { token: v.string(), ruleId: v.id("rules"), message: v.string(), active: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    const rule = await ctx.db.get(args.ruleId);
    if (!rule) throw new Error("Rule not found.");
    if (!args.message.trim()) throw new Error("The rule needs a message.");
    await ctx.db.patch(rule._id, {
      message: args.message.trim(),
      active: args.active,
      version: rule.version + 1,
    });
    await audit(ctx, user, "Updated a claim rule", `${rule.name} v${rule.version + 1}`);
    return rule._id;
  },
});

export const addCode = mutation({
  args: {
    token: v.string(),
    type: v.union(v.literal("tariff"), v.literal("icd10")),
    code: v.string(),
    description: v.string(),
    qualification: v.optional(v.string()),
    benchmarkCents: v.optional(v.number()),
    validFrom: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    const code = args.type === "icd10" ? args.code.trim().toUpperCase() : args.code.trim();
    if (!code || !args.description.trim()) throw new Error("Code and description are required.");
    const existing = await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) => q.eq("type", args.type).eq("code", code))
      .unique();
    if (existing) throw new Error("That code is already in the reference list.");
    const id = await ctx.db.insert("codes", {
      type: args.type,
      code,
      description: args.description.trim(),
      validFrom: args.validFrom,
      qualification: args.qualification?.trim() || undefined,
      benchmarkCents: args.benchmarkCents,
      active: true,
    });
    await audit(ctx, user, "Added a reference code", code);
    return id;
  },
});

export const setCodeActive = mutation({
  args: { token: v.string(), codeId: v.id("codes"), active: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    const code = await ctx.db.get(args.codeId);
    if (!code) throw new Error("Code not found.");
    await ctx.db.patch(code._id, { active: args.active });
    await audit(ctx, user, args.active ? "Activated a code" : "Retired a code", code.code);
    return code._id;
  },
});

export const releases = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    if (user.role !== "platform_admin") assertRole(user, CLINICAL_ROLES);
    const rows = await ctx.db.query("codeReleases").collect();
    return rows.sort((a, b) => b.importedAt - a.importedAt);
  },
});

export const startRelease = mutation({
  args: {
    token: v.string(),
    type: v.union(v.literal("tariff"), v.literal("icd10"), v.literal("medicine")),
    source: v.string(),
    version: v.string(),
    effectiveFrom: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    if (!args.source.trim() || !args.version.trim()) throw new Error("Name the publisher and the release version.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.effectiveFrom)) throw new Error("Effective date must be a date.");
    return ctx.db.insert("codeReleases", {
      type: args.type,
      source: args.source.trim(),
      version: args.version.trim(),
      effectiveFrom: args.effectiveFrom,
      added: 0,
      updated: 0,
      importedAt: Date.now(),
      userId: user._id,
    });
  },
});

/**
 * Load one batch of a licensed code file. Existing codes are updated in place,
 * so claims keep pointing at the same code while the description, price and
 * active flag follow the latest release.
 */
export const importBatch = mutation({
  args: {
    token: v.string(),
    releaseId: v.id("codeReleases"),
    rows: v.array(
      v.object({
        code: v.string(),
        description: v.string(),
        benchmarkCents: v.optional(v.number()),
        qualification: v.optional(v.string()),
        active: v.optional(v.boolean()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    const release = await ctx.db.get(args.releaseId);
    if (!release) throw new Error("Release not found.");
    if (args.rows.length > 500) throw new Error("Send at most 500 codes at a time.");
    let added = 0;
    let updated = 0;
    for (const row of args.rows) {
      const code = release.type === "icd10" ? row.code.trim().toUpperCase() : row.code.trim();
      const description = row.description.trim();
      if (!code || !description) continue;
      const fields = {
        description,
        validFrom: release.effectiveFrom,
        qualification: row.qualification?.trim() || undefined,
        benchmarkCents:
          row.benchmarkCents !== undefined && Number.isInteger(row.benchmarkCents) && row.benchmarkCents >= 0
            ? row.benchmarkCents
            : undefined,
        active: row.active ?? true,
        releaseId: release._id,
      };
      const existing = await ctx.db
        .query("codes")
        .withIndex("by_type_code", (q) => q.eq("type", release.type).eq("code", code))
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, {
          ...fields,
          benchmarkCents: fields.benchmarkCents ?? existing.benchmarkCents,
          qualification: fields.qualification ?? existing.qualification,
        });
        updated += 1;
      } else {
        await ctx.db.insert("codes", { type: release.type, code, ...fields });
        added += 1;
      }
    }
    await ctx.db.patch(release._id, { added: release.added + added, updated: release.updated + updated });
    return { added, updated };
  },
});

export const finishRelease = mutation({
  args: { token: v.string(), releaseId: v.id("codeReleases") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    const release = await ctx.db.get(args.releaseId);
    if (!release) throw new Error("Release not found.");
    await audit(
      ctx,
      user,
      "Imported a code release",
      `${release.type} · ${release.source} ${release.version} · ${release.added} added · ${release.updated} updated`,
    );
    return release._id;
  },
});
