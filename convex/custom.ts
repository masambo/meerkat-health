import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, query, QueryCtx } from "./_generated/server";
import { ADMIN_ROLES, assertRole, audit, BILLING_ROLES, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";

const entity = v.union(v.literal("patient"), v.literal("visit"), v.literal("stock_item"));
const fieldType = v.union(
  v.literal("text"),
  v.literal("textarea"),
  v.literal("number"),
  v.literal("date"),
  v.literal("select"),
  v.literal("checkbox"),
);
type Entity = "patient" | "visit" | "stock_item";
type FieldDef = { key: string; label: string; type: string; options: string[]; required: boolean };

export function keyOf(label: string) {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 40) || "field"
  );
}

/** Check values against field definitions. Unknown keys are dropped; empty values are removed. */
export function cleanValues(fields: FieldDef[], input: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const field of fields) {
    const raw = (input[field.key] ?? "").trim();
    if (!raw || (field.type === "checkbox" && raw !== "yes")) {
      if (field.required && field.type !== "checkbox") throw new Error(`${field.label} is required.`);
      continue;
    }
    if (raw.length > 2000) throw new Error(`${field.label} is too long.`);
    if (field.type === "number" && !Number.isFinite(Number(raw.replace(",", ".")))) throw new Error(`${field.label} must be a number.`);
    if (field.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new Error(`${field.label} must be a date.`);
    if (field.type === "select" && !field.options.includes(raw)) throw new Error(`Choose one of the options for ${field.label}.`);
    out[field.key] = raw;
  }
  return out;
}

async function activeFields(ctx: QueryCtx, practiceId: Id<"practices">, kind: Entity) {
  return (await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect())
    .filter((field) => field.entity === kind && field.active)
    .sort((a, b) => a.order - b.order);
}

/* ---------------- Field definitions ---------------- */

export const fields = query({
  args: { token: v.string(), entity: v.optional(entity), includeInactive: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const rows = await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", practiceIdOf(user))).collect();
    return rows
      .filter((row) => (!args.entity || row.entity === args.entity) && (args.includeInactive || row.active))
      .sort((a, b) => a.entity.localeCompare(b.entity) || a.order - b.order);
  },
});

export const saveField = mutation({
  args: {
    token: v.string(),
    fieldId: v.optional(v.id("customFields")),
    entity,
    label: v.string(),
    type: fieldType,
    options: v.array(v.string()),
    required: v.boolean(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const label = args.label.trim();
    if (label.length < 2) throw new Error("Give the field a name.");
    const options = [...new Set(args.options.map((option) => option.trim()).filter(Boolean))];
    if (args.type === "select" && options.length < 2) throw new Error("A choice list needs at least two options.");
    const existing = await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    const sameEntity = existing.filter((row) => row.entity === args.entity);
    if (sameEntity.some((row) => row._id !== args.fieldId && row.label.toLowerCase() === label.toLowerCase())) {
      throw new Error("A field with that name already exists.");
    }
    if (args.fieldId) {
      const field = await ctx.db.get(args.fieldId);
      if (!field || field.practiceId !== practiceId) throw new Error("Field not found.");
      if (field.entity !== args.entity) throw new Error("A field cannot move to another record type.");
      await ctx.db.patch(field._id, { label, type: args.type, options, required: args.required, active: args.active });
      await audit(ctx, user, "Updated a custom field", label);
      return field._id;
    }
    let key = keyOf(label);
    while (sameEntity.some((row) => row.key === key)) key = `${key}_2`;
    const id = await ctx.db.insert("customFields", {
      practiceId,
      entity: args.entity,
      key,
      label,
      type: args.type,
      options,
      required: args.required,
      active: args.active,
      order: sameEntity.length,
    });
    await audit(ctx, user, "Added a custom field", `${args.entity}: ${label}`);
    return id;
  },
});

export const moveField = mutation({
  args: { token: v.string(), fieldId: v.id("customFields"), direction: v.union(v.literal("up"), v.literal("down")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const field = await ctx.db.get(args.fieldId);
    if (!field || field.practiceId !== practiceIdOf(user)) throw new Error("Field not found.");
    const siblings = (await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", field.practiceId)).collect())
      .filter((row) => row.entity === field.entity)
      .sort((a, b) => a.order - b.order);
    const at = siblings.findIndex((row) => row._id === field._id);
    const to = args.direction === "up" ? at - 1 : at + 1;
    if (to < 0 || to >= siblings.length) return;
    [siblings[at], siblings[to]] = [siblings[to], siblings[at]];
    for (const [order, row] of siblings.entries()) if (row.order !== order) await ctx.db.patch(row._id, { order });
  },
});

/** Save custom values on a patient, visit or stock item. */
export const setValues = mutation({
  args: {
    token: v.string(),
    patientId: v.optional(v.id("patients")),
    visitId: v.optional(v.id("visits")),
    stockItemId: v.optional(v.id("stockItems")),
    values: v.record(v.string(), v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const practiceId = practiceIdOf(user);
    const targets = [args.patientId, args.visitId, args.stockItemId].filter(Boolean);
    if (targets.length !== 1) throw new Error("Choose one record.");
    let doc: Doc<"patients"> | Doc<"visits"> | Doc<"stockItems"> | null;
    let kind: Entity;
    if (args.patientId) {
      assertRole(user, CLINICAL_ROLES);
      doc = await ctx.db.get(args.patientId);
      kind = "patient";
    } else if (args.visitId) {
      assertRole(user, CLINICAL_ROLES);
      doc = await ctx.db.get(args.visitId);
      kind = "visit";
    } else {
      assertRole(user, BILLING_ROLES);
      doc = await ctx.db.get(args.stockItemId!);
      kind = "stock_item";
    }
    if (!doc || doc.practiceId !== practiceId) throw new Error("Record not found.");
    const values = cleanValues(await activeFields(ctx, practiceId, kind), args.values);
    // Keep values of fields that were switched off, so history is not lost.
    const kept = Object.fromEntries(Object.entries(doc.custom ?? {}).filter(([key]) => !(key in args.values)));
    await ctx.db.patch(doc._id, { custom: { ...kept, ...values } });
    await audit(ctx, user, "Updated additional details", kind.replace("_", " "));
    return doc._id;
  },
});

/* ---------------- Clinical form templates ---------------- */

const templateField = v.object({
  key: v.optional(v.string()),
  label: v.string(),
  type: fieldType,
  options: v.array(v.string()),
  required: v.boolean(),
  unit: v.optional(v.string()),
});

export const templates = query({
  args: { token: v.string(), includeInactive: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const rows = await ctx.db.query("clinicalTemplates").withIndex("by_practice", (q) => q.eq("practiceId", practiceIdOf(user))).collect();
    return rows.filter((row) => args.includeInactive || row.active).sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const saveTemplate = mutation({
  args: {
    token: v.string(),
    templateId: v.optional(v.id("clinicalTemplates")),
    name: v.string(),
    fields: v.array(templateField),
    printable: v.boolean(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const name = args.name.trim();
    if (name.length < 3) throw new Error("Give the form a name.");
    if (!args.fields.length) throw new Error("Add at least one field to the form.");
    if (args.fields.length > 40) throw new Error("Keep a form to 40 fields.");
    const used = new Set<string>();
    const fields = args.fields.map((field) => {
      const label = field.label.trim();
      if (!label) throw new Error("Every field needs a name.");
      const options = [...new Set(field.options.map((option) => option.trim()).filter(Boolean))];
      if (field.type === "select" && options.length < 2) throw new Error(`${label}: a choice list needs at least two options.`);
      let key = field.key || keyOf(label);
      while (used.has(key)) key = `${key}_2`;
      used.add(key);
      return { key, label, type: field.type, options, required: field.required, unit: field.unit?.trim() || undefined };
    });
    const others = await ctx.db.query("clinicalTemplates").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (others.some((row) => row._id !== args.templateId && row.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("A form with that name already exists.");
    }
    if (args.templateId) {
      const template = await ctx.db.get(args.templateId);
      if (!template || template.practiceId !== practiceId) throw new Error("Form not found.");
      await ctx.db.patch(template._id, { name, fields, printable: args.printable, active: args.active });
      await audit(ctx, user, "Updated a clinical form", name);
      return template._id;
    }
    const id = await ctx.db.insert("clinicalTemplates", { practiceId, name, fields, printable: args.printable, active: args.active });
    await audit(ctx, user, "Created a clinical form", name);
    return id;
  },
});
