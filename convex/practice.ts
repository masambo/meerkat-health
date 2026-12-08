import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  ADMIN_ROLES,
  assertRole,
  audit,
  cleanEmail,
  practiceIdOf,
  publicUser,
  requireUser,
} from "./lib/auth";
import { hashPassword } from "./lib/password";
import { practiceKind } from "./lib/kind";
import { QUALIFICATIONS, QUALIFICATIONS_BY_KIND, TARIFFS, workplaceLabel } from "./lib/reference";
import { ALL_TOOLS } from "./lib/records";

export const update = mutation({
  args: {
    token: v.string(),
    name: v.string(),
    practiceNumber: v.string(),
    address: v.string(),
    city: v.string(),
    phone: v.string(),
    email: v.string(),
    acceptedFunds: v.array(v.string()),
    kind: v.optional(practiceKind),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const practiceNumber = args.practiceNumber.trim();
    if (!/^\d{13}$/.test(practiceNumber)) {
      throw new Error("The Namaf practice number must be 13 digits.");
    }
    if (!args.name.trim() || !args.city.trim()) throw new Error("Practice name and city are required.");
    if (args.acceptedFunds.length === 0) throw new Error("Choose at least one fund.");
    const taken = await ctx.db
      .query("practices")
      .withIndex("by_practiceNumber", (q) => q.eq("practiceNumber", practiceNumber))
      .unique();
    if (taken && taken._id !== practiceId) throw new Error("That practice number is already registered.");
    const current = await ctx.db.get(practiceId);
    if (args.kind && args.kind !== (current?.kind ?? "clinic")) {
      throw new Error("The type of practice is fixed when it is registered. Ask Meerkat support to correct it.");
    }
    await ctx.db.patch(practiceId, {
      name: args.name.trim(),
      practiceNumber,
      address: args.address.trim(),
      city: args.city.trim(),
      phone: args.phone.trim(),
      email: cleanEmail(args.email),
      acceptedFunds: args.acceptedFunds,
    });
    await audit(ctx, user, "Updated practice details", args.name.trim());
    return practiceId;
  },
});

export const doctors = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const practiceId = practiceIdOf(user);
    return ctx.db
      .query("doctors")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
  },
});

export const saveDoctor = mutation({
  args: {
    token: v.string(),
    doctorId: v.optional(v.id("doctors")),
    name: v.string(),
    qualification: v.string(),
    providerNumber: v.string(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const providerNumber = args.providerNumber.trim();
    if (!args.name.trim()) throw new Error("Enter the doctor's name.");
    if (!/^\d{13}$/.test(providerNumber)) {
      throw new Error("The provider number must be 13 digits.");
    }
    if (!(QUALIFICATIONS as readonly string[]).includes(args.qualification)) {
      throw new Error("Choose a qualification.");
    }
    const practice = await ctx.db.get(practiceId);
    const kind = practice?.kind ?? "clinic";
    const allowedHere = QUALIFICATIONS_BY_KIND[kind] ?? [];
    if (!allowedHere.includes(args.qualification)) {
      throw new Error(`A ${workplaceLabel(kind).toLowerCase()} can register: ${allowedHere.join(", ")}.`);
    }
    if (args.doctorId) {
      const doctor = await ctx.db.get(args.doctorId);
      if (!doctor || doctor.practiceId !== practiceId) throw new Error("Doctor not found.");
      await ctx.db.patch(doctor._id, {
        name: args.name.trim(),
        qualification: args.qualification,
        providerNumber,
        active: args.active,
      });
      await audit(ctx, user, "Updated a doctor", args.name.trim());
      return doctor._id;
    }
    const id = await ctx.db.insert("doctors", {
      practiceId,
      name: args.name.trim(),
      qualification: args.qualification,
      providerNumber,
      active: args.active,
    });
    await audit(ctx, user, "Added a doctor", args.name.trim());
    return id;
  },
});

export const prices = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    const practiceId = practiceIdOf(user);
    const rows = await ctx.db
      .query("priceLists")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
    const tariffs = await ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "tariff")).collect();
    const descriptions = new Map(tariffs.map((tariff) => [tariff.code, tariff.description]));
    return rows
      .map((row) => ({ ...row, description: descriptions.get(row.tariffCode) ?? row.tariffCode }))
      .sort((a, b) => a.tariffCode.localeCompare(b.tariffCode));
  },
});

export const savePrice = mutation({
  args: { token: v.string(), tariffCode: v.string(), price: v.number() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    if (!Number.isInteger(args.price) || args.price < 0) throw new Error("Enter a valid price.");
    const code = args.tariffCode.trim();
    const tariff = await ctx.db
      .query("codes")
      .withIndex("by_type_code", (q) => q.eq("type", "tariff").eq("code", code))
      .unique();
    if (!tariff?.active) throw new Error("That tariff code is not in the reference list.");
    const existing = await ctx.db
      .query("priceLists")
      .withIndex("by_practice_code", (q) => q.eq("practiceId", practiceId).eq("tariffCode", code))
      .unique();
    if (existing) await ctx.db.patch(existing._id, { price: args.price });
    else await ctx.db.insert("priceLists", { practiceId, tariffCode: code, price: args.price });
    await audit(ctx, user, "Updated a price", code);
    return code;
  },
});

export const useBenchmarks = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const tariffs = await ctx.db.query("codes").withIndex("by_type", (q) => q.eq("type", "tariff")).collect();
    const source = tariffs.length
      ? tariffs.filter((tariff) => tariff.active && tariff.benchmarkCents !== undefined)
      : TARIFFS.map(([code, , , benchmarkCents]) => ({ code, benchmarkCents }));
    for (const tariff of source) {
      if (tariff.benchmarkCents === undefined) continue;
      const existing = await ctx.db
        .query("priceLists")
        .withIndex("by_practice_code", (q) =>
          q.eq("practiceId", practiceId).eq("tariffCode", tariff.code),
        )
        .unique();
      if (existing) await ctx.db.patch(existing._id, { price: tariff.benchmarkCents });
      else {
        await ctx.db.insert("priceLists", {
          practiceId,
          tariffCode: tariff.code,
          price: tariff.benchmarkCents,
        });
      }
    }
    await audit(ctx, user, "Loaded benchmark prices", practiceId);
    return source.length;
  },
});

export const team = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practiceId = practiceIdOf(user);
    const people = await ctx.db
      .query("users")
      .withIndex("by_practice", (q) => q.eq("practiceId", practiceId))
      .collect();
    return people.map(publicUser);
  },
});

export const saveStaff = mutation({
  args: {
    token: v.string(),
    userId: v.optional(v.id("users")),
    name: v.string(),
    email: v.string(),
    role: v.union(v.literal("practice_admin"), v.literal("doctor"), v.literal("secretary")),
    doctorId: v.optional(v.id("doctors")),
    password: v.optional(v.string()),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx, args.token);
    assertRole(actor, ADMIN_ROLES);
    const practiceId = practiceIdOf(actor);
    const email = cleanEmail(args.email);
    if (!args.name.trim()) throw new Error("Enter a name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (args.doctorId) {
      const doctor = await ctx.db.get(args.doctorId);
      if (!doctor || doctor.practiceId !== practiceId) throw new Error("Choose a doctor from this practice.");
    }
    if (args.userId) {
      const person = await ctx.db.get(args.userId);
      if (!person || person.practiceId !== practiceId) throw new Error("Staff member not found.");
      if (person._id === actor._id && (!args.active || args.role !== "practice_admin")) {
        throw new Error("You cannot remove your own admin access.");
      }
      if (args.password && (args.password.length < 10 || !/\d/.test(args.password))) {
        throw new Error("Use at least 10 characters, including a number.");
      }
      const duplicate = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", email)).unique();
      if (duplicate && duplicate._id !== person._id) throw new Error("That email is already in use.");
      await ctx.db.patch(person._id, {
        name: args.name.trim(),
        email,
        role: args.role,
        doctorId: args.doctorId,
        active: args.active,
        ...(args.password
          ? { passwordHash: await hashPassword(args.password), failedAttempts: 0, lockedUntil: undefined }
          : {}),
      });
      await audit(ctx, actor, "Updated a staff account", email);
      return person._id;
    }
    if (!args.password || args.password.length < 10 || !/\d/.test(args.password)) {
      throw new Error("Set a temporary password of at least 10 characters, including a number.");
    }
    const duplicate = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", email)).unique();
    if (duplicate) throw new Error("That email is already in use.");
    const id = await ctx.db.insert("users", {
      practiceId,
      doctorId: args.doctorId,
      name: args.name.trim(),
      email,
      role: args.role,
      passwordHash: await hashPassword(args.password),
      totpEnabled: false,
      backupCodeHashes: [],
      demoHint: false,
      active: true,
      failedAttempts: 0,
    });
    await audit(ctx, actor, "Added a staff account", email);
    return id;
  },
});

export const listAll = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    const practices = await ctx.db.query("practices").collect();
    return practices
      .map((practice) => ({
        id: practice._id,
        name: practice.name,
        practiceNumber: practice.practiceNumber,
        city: practice.city,
        plan: practice.plan,
        kind: practice.kind ?? "clinic",
        discipline: practice.discipline ?? "",
        acceptedFunds: practice.acceptedFunds,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Correcting a practice's registered type is a support action, recorded in the audit log. */
export const setKind = mutation({
  args: { token: v.string(), practiceId: v.id("practices"), kind: practiceKind, discipline: v.optional(v.string()), reason: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ["platform_admin"]);
    if (args.reason.trim().length < 5) throw new Error("Give the reason for the change.");
    const practice = await ctx.db.get(args.practiceId);
    if (!practice) throw new Error("Practice not found.");
    if (args.kind === "other" && !args.discipline?.trim()) throw new Error("Name the discipline.");
    await ctx.db.patch(practice._id, {
      kind: args.kind,
      discipline: args.kind === "other" ? args.discipline!.trim() : undefined,
      tools: undefined,
    });
    await ctx.db.insert("auditLog", {
      practiceId: practice._id,
      userId: user._id,
      action: `Practice type changed from ${practice.kind ?? "clinic"} to ${args.kind}`,
      record: args.reason.trim(),
      time: Date.now(),
    });
    return practice._id;
  },
});

/** Which clinical tools appear on a visit. Practices can add tools beyond their type's defaults. */
export const saveTools = mutation({
  args: { token: v.string(), tools: v.array(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const unknown = args.tools.filter((tool) => !(ALL_TOOLS as string[]).includes(tool));
    if (unknown.length) throw new Error(`Unknown tool: ${unknown.join(", ")}`);
    await ctx.db.patch(practiceIdOf(user), { tools: [...new Set(args.tools)] });
    await audit(ctx, user, "Changed the clinical tools", args.tools.join(", ") || "none");
    return true;
  },
});

export const setDemoHint = mutation({
  args: { token: v.string(), userId: v.id("users"), demoHint: v.boolean() },
  handler: async (ctx, args) => {
    const actor = await requireUser(ctx, args.token);
    assertRole(actor, ADMIN_ROLES);
    const person = await ctx.db.get(args.userId);
    if (!person || person.practiceId !== practiceIdOf(actor)) throw new Error("Staff member not found.");
    await ctx.db.patch(person._id, { demoHint: args.demoHint });
    await audit(ctx, actor, args.demoHint ? "Enabled a demo authenticator hint" : "Disabled a demo authenticator hint", person.email);
    return person._id;
  },
});
