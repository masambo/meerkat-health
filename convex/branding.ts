import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { ADMIN_ROLES, assertRole, audit, practiceIdOf, requireUser } from "./lib/auth";
import { brandProblem, DEFAULT_BRAND, DEFAULT_DOCUMENTS, documentProblem, DocumentSettings, TemplateId } from "./lib/brand";

export const brandValidator = v.object({
  palette: v.string(),
  primary: v.string(),
  sidebar: v.string(),
  sidebarStyle: v.union(v.literal("dark"), v.literal("light"), v.literal("brand")),
  corners: v.union(v.literal("soft"), v.literal("round"), v.literal("square")),
});

const documentsValidator = v.object({
  template: v.string(),
  accent: v.string(),
  font: v.union(v.literal("sans"), v.literal("serif")),
  logoSize: v.union(v.literal("small"), v.literal("medium"), v.literal("large")),
  showLogo: v.boolean(),
  footer: v.string(),
  invoiceNote: v.string(),
  quoteNote: v.string(),
  quoteValidDays: v.number(),
  statementNote: v.string(),
  receiptNote: v.string(),
  bankOnInvoice: v.boolean(),
  bankOnStatement: v.boolean(),
  bankOnQuote: v.boolean(),
  signature: v.boolean(),
});

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const LOGO_LIMIT = 1024 * 1024;

/** Everything a printed document needs to look like the practice's own. */
export const documentBrand = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const practice = await ctx.db.get(practiceIdOf(user));
    if (!practice) return null;
    const brand = practice.brand ?? DEFAULT_BRAND;
    const saved = practice.documents;
    const settings: DocumentSettings = saved ? { ...DEFAULT_DOCUMENTS, ...saved, template: saved.template as TemplateId } : DEFAULT_DOCUMENTS;
    return {
      letterhead: {
        name: practice.name,
        address: practice.address,
        city: practice.city,
        phone: practice.phone,
        email: practice.email,
        practiceNumber: practice.practiceNumber,
        vatNumber: practice.vatRegistered ? (practice.vatNumber ?? "") : "",
      },
      logoUrl: practice.logoId ? await ctx.storage.getUrl(practice.logoId) : null,
      bankDetails: practice.bankDetails ?? "",
      primary: brand.primary,
      settings,
    };
  },
});

export const logoUploadUrl = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    practiceIdOf(user);
    return ctx.storage.generateUploadUrl();
  },
});

export const saveLogo = mutation({
  args: { token: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const file = await ctx.db.system.get(args.storageId);
    if (!file) throw new Error("The upload did not arrive. Try again.");
    if (!LOGO_TYPES.includes(file.contentType ?? "")) {
      await ctx.storage.delete(args.storageId);
      throw new Error("Use a PNG, JPG, WebP or SVG image for the logo.");
    }
    if (file.size > LOGO_LIMIT) {
      await ctx.storage.delete(args.storageId);
      throw new Error("The logo must be smaller than 1 MB.");
    }
    const practice = await ctx.db.get(practiceId);
    if (practice?.logoId && practice.logoId !== args.storageId) await ctx.storage.delete(practice.logoId);
    await ctx.db.patch(practiceId, { logoId: args.storageId });
    await audit(ctx, user, "Changed the practice logo", practice?.name ?? "");
    return await ctx.storage.getUrl(args.storageId);
  },
});

export const removeLogo = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (practice?.logoId) {
      await ctx.storage.delete(practice.logoId);
      await ctx.db.patch(practiceId, { logoId: undefined });
      await audit(ctx, user, "Removed the practice logo", practice.name);
    }
    return null;
  },
});

export const saveBrand = mutation({
  args: { token: v.string(), brand: brandValidator },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const brand = { ...args.brand, primary: args.brand.primary.toLowerCase(), sidebar: args.brand.sidebar.toLowerCase() };
    const problem = brandProblem(brand);
    if (problem) throw new Error(problem);
    await ctx.db.patch(practiceIdOf(user), { brand });
    await audit(ctx, user, "Changed the practice colours", `${brand.primary} · ${brand.sidebarStyle} sidebar`);
    return null;
  },
});

export const saveDocuments = mutation({
  args: { token: v.string(), settings: documentsValidator, bankDetails: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const settings = {
      ...args.settings,
      template: args.settings.template as TemplateId,
      accent: args.settings.accent.trim().toLowerCase(),
      footer: args.settings.footer.trim(),
      invoiceNote: args.settings.invoiceNote.trim(),
      quoteNote: args.settings.quoteNote.trim(),
      statementNote: args.settings.statementNote.trim(),
      receiptNote: args.settings.receiptNote.trim(),
    };
    const problem = documentProblem(settings);
    if (problem) throw new Error(problem);
    if (args.bankDetails.length > 400) throw new Error("Banking details are too long.");
    await ctx.db.patch(practiceIdOf(user), { documents: settings, bankDetails: args.bankDetails.trim() || undefined });
    await audit(ctx, user, "Changed the document design", settings.template);
    return null;
  },
});
