import { v } from "convex/values";
import { brandProblem, DEFAULT_BRAND } from "./lib/brand";
import { brandValidator } from "./branding";
import { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, MutationCtx, query } from "./_generated/server";
import { demoAllowed } from "./lib/demo";
import { audit, cleanEmail, publicUser, randomToken } from "./lib/auth";
import { practiceKind } from "./lib/kind";
import { hashPassword, sha256, verifyPassword } from "./lib/password";
import { FUNDS } from "./lib/reference";
import {
  currentTotp,
  generateSecret,
  otpauthUrl,
  verifyTotp as checkTotp,
} from "./lib/totp";

const SESSION_MS = 12 * 60 * 60 * 1000;

/**
 * Two-factor sign-in is off unless the deployment sets REQUIRE_AUTHENTICATOR=true
 * (npx convex env set REQUIRE_AUTHENTICATOR true). Turn it on before real patient
 * records are stored.
 */
export function authenticatorRequired() {
  return process.env.REQUIRE_AUTHENTICATOR === "true";
}
const CHALLENGE_MS = 10 * 60 * 1000;

function assertPassword(password: string) {
  if (password.length < 10 || !/\d/.test(password)) {
    throw new Error("Use at least 10 characters, including a number.");
  }
}

async function requireChallenge(
  ctx: MutationCtx,
  token: string,
  purpose: "login" | "enroll",
) {
  const challenge = await ctx.db
    .query("challenges")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
  if (
    !challenge ||
    challenge.expiresAt < Date.now() ||
    challenge.purpose !== purpose
  ) {
    throw new Error("That sign-in step has expired. Start again.");
  }
  const user = await ctx.db.get(challenge.userId);
  if (!user || !user.active) throw new Error("This account is not active.");
  return { challenge, user };
}

async function openSession(ctx: MutationCtx, user: Doc<"users">, note: string) {
  const token = randomToken();
  await ctx.db.insert("sessions", {
    userId: user._id,
    token,
    expiresAt: Date.now() + SESSION_MS,
  });
  await audit(ctx, user, note, user.email);
  return token;
}

export const demoCode = query({
  // A changing key lets the sign-in UI refresh a time-based code even when the
  // underlying demo user document has not changed.
  args: { email: v.string(), refresh: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", cleanEmail(args.email)))
      .unique();
    if (!user?.demoHint || !user.totpSecret || !user.totpEnabled) return null;
    return currentTotp(user.totpSecret);
  },
});

export const me = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!session || session.expiresAt < Date.now()) return null;
    const user = await ctx.db.get(session.userId);
    if (!user || !user.active) return null;
    if (!user.practiceId)
      return { user: publicUser(user), practice: null, setup: null };
    const practice = await ctx.db.get(user.practiceId);
    if (!practice)
      return { user: publicUser(user), practice: null, setup: null };
    const doctors = await ctx.db
      .query("doctors")
      .withIndex("by_practice", (q) => q.eq("practiceId", practice._id))
      .collect();
    const prices = await ctx.db
      .query("priceLists")
      .withIndex("by_practice", (q) => q.eq("practiceId", practice._id))
      .collect();
    return {
      user: publicUser(user),
      practice: {
        id: practice._id,
        name: practice.name,
        practiceNumber: practice.practiceNumber,
        address: practice.address,
        city: practice.city,
        phone: practice.phone,
        email: practice.email,
        plan: practice.plan,
        kind: practice.kind ?? "clinic",
        discipline: practice.discipline ?? "",
        tools: practice.tools ?? null,
        lockedUntil: practice.lockedUntil ?? "",
        taxRate: practice.taxRate ?? 3000,
        yearEndMonth: practice.yearEndMonth ?? 2,
        acceptedFunds: practice.acceptedFunds,
        vatRegistered: practice.vatRegistered ?? false,
        vatNumber: practice.vatNumber ?? "",
        vatRate: practice.vatRate ?? 1500,
        bankDetails: practice.bankDetails ?? "",
        brand: practice.brand ?? DEFAULT_BRAND,
        logoUrl: practice.logoId ? await ctx.storage.getUrl(practice.logoId) : null,
      },
      setup: {
        practiceNumber: /^\d{13}$/.test(practice.practiceNumber),
        hasDoctor: doctors.some((doctor) => doctor.active),
        hasPrices: prices.length > 0,
        hasFunds: practice.acceptedFunds.length > 0,
      },
    };
  },
});

export const funds = query({
  args: {},
  handler: async () => FUNDS,
});

export const signUp = mutation({
  args: {
    practiceName: v.string(),
    practiceNumber: v.string(),
    city: v.string(),
    name: v.string(),
    email: v.string(),
    password: v.string(),
    kind: practiceKind,
    discipline: v.optional(v.string()),
    brand: v.optional(brandValidator),
  },
  handler: async (ctx, args) => {
    const brandIssue = args.brand ? brandProblem(args.brand) : null;
    if (brandIssue) throw new Error(brandIssue);
    const discipline = args.discipline?.trim() ?? "";
    if (args.kind === "other" && discipline.length < 3) {
      throw new Error("Name your discipline, for example Chiropractic or Psychology.");
    }
    const email = cleanEmail(args.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new Error("Enter a valid email address.");
    assertPassword(args.password);
    const practiceNumber = args.practiceNumber.trim();
    if (!/^\d{13}$/.test(practiceNumber)) {
      throw new Error("The Namaf practice number must be 13 digits.");
    }
    if (!args.practiceName.trim() || !args.city.trim() || !args.name.trim()) {
      throw new Error("Practice name, city, and your name are required.");
    }
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) throw new Error("An account with that email already exists.");
    const taken = await ctx.db
      .query("practices")
      .withIndex("by_practiceNumber", (q) =>
        q.eq("practiceNumber", practiceNumber),
      )
      .unique();
    if (taken) throw new Error("That practice number is already registered.");

    const practiceId = await ctx.db.insert("practices", {
      name: args.practiceName.trim(),
      practiceNumber,
      address: "",
      city: args.city.trim(),
      phone: "",
      email,
      plan: "Pilot",
      kind: args.kind,
      discipline: args.kind === "other" ? discipline : undefined,
      brand: args.brand,
      acceptedFunds: ["Namibia Medical Care", "PSEMAS"],
    });
    const userId = await ctx.db.insert("users", {
      practiceId,
      name: args.name.trim(),
      email,
      role: "practice_admin",
      passwordHash: await hashPassword(args.password),
      totpEnabled: false,
      backupCodeHashes: [],
      demoHint: false,
      active: true,
      failedAttempts: 0,
    });
    await ctx.db.insert("auditLog", {
      practiceId,
      userId,
      action: "Created the practice",
      record: args.practiceName.trim(),
      time: Date.now(),
    });
    if (!authenticatorRequired()) {
      const user = (await ctx.db.get(userId))!;
      return { step: "done" as const, token: await openSession(ctx, user, "Signed in"), challenge: "" };
    }
    const challenge = randomToken();
    await ctx.db.insert("challenges", {
      userId,
      token: challenge,
      purpose: "enroll",
      expiresAt: Date.now() + CHALLENGE_MS,
    });
    return { step: "enroll" as const, challenge, token: "" };
  },
});

export const signIn = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", cleanEmail(args.email)))
      .unique();
    if (!user || !user.active)
      throw new Error("Email or password is incorrect.");
    if (user.lockedUntil && user.lockedUntil > Date.now()) {
      throw new Error("Too many attempts. Try again in a few minutes.");
    }
    const valid = await verifyPassword(args.password, user.passwordHash);
    if (!valid) {
      const failedAttempts = user.failedAttempts + 1;
      await ctx.db.patch(user._id, {
        failedAttempts,
        lockedUntil:
          failedAttempts >= 8 ? Date.now() + 10 * 60 * 1000 : undefined,
      });
      await audit(ctx, user, "Failed sign-in", user.email);
      throw new Error("Email or password is incorrect.");
    }
    await ctx.db.patch(user._id, { failedAttempts: 0, lockedUntil: undefined });
    if (!authenticatorRequired()) {
      return { step: "done" as const, challenge: "", token: await openSession(ctx, user, "Signed in") };
    }
    const purpose = user.totpEnabled ? "login" : "enroll";
    const challenge = randomToken();
    await ctx.db.insert("challenges", {
      userId: user._id,
      token: challenge,
      purpose,
      expiresAt: Date.now() + CHALLENGE_MS,
    });
    return { step: purpose, challenge, token: "" };
  },
});

export const beginEnroll = mutation({
  args: { challenge: v.string() },
  handler: async (ctx, args) => {
    const { user } = await requireChallenge(ctx, args.challenge, "enroll");
    const secret = user.totpSecret ?? generateSecret();
    if (!user.totpSecret) await ctx.db.patch(user._id, { totpSecret: secret });
    return { secret, otpauthUrl: otpauthUrl(user.email, secret) };
  },
});

export const confirmEnroll = mutation({
  args: { challenge: v.string(), code: v.string() },
  handler: async (ctx, args) => {
    const { challenge, user } = await requireChallenge(
      ctx,
      args.challenge,
      "enroll",
    );
    if (!user.totpSecret)
      throw new Error("Set up the authenticator before confirming.");
    if (!(await checkTotp(user.totpSecret, args.code))) {
      throw new Error("That authenticator code is not valid.");
    }
    const backupCodes = Array.from({ length: 8 }, () => {
      const digits = [...crypto.getRandomValues(new Uint8Array(8))]
        .map((byte) => (byte % 10).toString())
        .join("");
      return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    });
    await ctx.db.patch(user._id, {
      totpEnabled: true,
      backupCodeHashes: await Promise.all(
        backupCodes.map((code) => sha256(code.replace(/\s/g, ""))),
      ),
    });
    await ctx.db.delete(challenge._id);
    return {
      token: await openSession(ctx, user, "Enrolled two-factor sign-in"),
      backupCodes,
    };
  },
});

export const verifyTotp = mutation({
  args: { challenge: v.string(), code: v.string() },
  handler: async (ctx, args) => {
    const { challenge, user } = await requireChallenge(
      ctx,
      args.challenge,
      "login",
    );
    if (!user.totpSecret || !user.totpEnabled)
      throw new Error("Set up two-factor sign-in first.");
    const cleaned = args.code.replace(/\s/g, "");
    if (!(await checkTotp(user.totpSecret, cleaned))) {
      const digest = await sha256(cleaned);
      if (!user.backupCodeHashes.includes(digest)) {
        throw new Error("That authenticator code is not valid.");
      }
      await ctx.db.patch(user._id, {
        backupCodeHashes: user.backupCodeHashes.filter(
          (hash) => hash !== digest,
        ),
      });
    }
    await ctx.db.delete(challenge._id);
    return { token: await openSession(ctx, user, "Signed in") };
  },
});

export const signOut = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("token", args.token))
      .unique();
    if (!session) return null;
    const user = await ctx.db.get(session.userId);
    await ctx.db.delete(session._id);
    if (user) await audit(ctx, user, "Signed out", user.email);
    return null;
  },
});

export const mode = query({
  args: {},
  handler: async () => ({ authenticator: authenticatorRequired(), demo: demoAllowed() }),
});

/**
 * Create the first platform administrator on a new deployment. Internal, so only
 * someone with access to the deployment can run it, for example:
 * npx convex run --prod auth:createPlatformAdmin '{"name":"…","email":"…","password":"…"}'
 * They set up an authenticator at first sign-in when REQUIRE_AUTHENTICATOR is on.
 */
export const createPlatformAdmin = internalMutation({
  args: { name: v.string(), email: v.string(), password: v.string() },
  handler: async (ctx, args) => {
    const email = cleanEmail(args.email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (!args.name.trim()) throw new Error("Enter a name.");
    assertPassword(args.password);
    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (existing) throw new Error("A user with that email already exists.");
    const userId = await ctx.db.insert("users", {
      name: args.name.trim(),
      email,
      role: "platform_admin",
      passwordHash: await hashPassword(args.password),
      totpEnabled: false,
      backupCodeHashes: [],
      demoHint: false,
      active: true,
      failedAttempts: 0,
    });
    await ctx.db.insert("auditLog", {
      userId,
      action: "Created a platform administrator",
      record: email,
      time: Date.now(),
    });
    return { email };
  },
});
