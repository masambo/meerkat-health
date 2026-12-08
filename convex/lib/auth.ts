import { Doc, Id } from "../_generated/dataModel";
import { MutationCtx, QueryCtx } from "../_generated/server";

type Ctx = QueryCtx | MutationCtx;
export type Role = Doc<"users">["role"];

export const BILLING_ROLES: Role[] = ["practice_admin", "secretary"];
export const CLINICAL_ROLES: Role[] = ["practice_admin", "secretary", "doctor"];
export const ADMIN_ROLES: Role[] = ["practice_admin"];

export function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function cleanEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function requireUser(ctx: Ctx, token: string) {
  if (!token) throw new Error("Sign in to continue.");
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();
  if (!session || session.expiresAt < Date.now()) {
    throw new Error("Your session has expired. Sign in again.");
  }
  const user = await ctx.db.get(session.userId);
  if (!user || !user.active) throw new Error("This account is not active.");
  return user;
}

export function assertRole(user: Doc<"users">, roles: Role[]) {
  if (!roles.includes(user.role)) throw new Error("Your role cannot do this.");
}

export function practiceIdOf(user: Doc<"users">) {
  if (!user.practiceId) throw new Error("This account is not linked to a practice.");
  return user.practiceId;
}

export function assertPractice(user: Doc<"users">, practiceId: Id<"practices">) {
  if (practiceIdOf(user) !== practiceId) {
    throw new Error("That record belongs to another practice.");
  }
}

export function publicUser(user: Doc<"users">) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    practiceId: user.practiceId ?? null,
    doctorId: user.doctorId ?? null,
    totpEnabled: user.totpEnabled,
    demoHint: user.demoHint,
  };
}

export async function audit(
  ctx: MutationCtx,
  user: Doc<"users">,
  action: string,
  record: string,
) {
  await ctx.db.insert("auditLog", {
    practiceId: user.practiceId,
    userId: user._id,
    action,
    record,
    time: Date.now(),
  });
}

export function assertDate(value: string, label: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be a date.`);
  }
  return value;
}

export async function nextNumber(
  ctx: MutationCtx,
  practiceId: Id<"practices">,
  name: string,
  start: number,
) {
  const existing = await ctx.db
    .query("counters")
    .withIndex("by_practice_name", (q) => q.eq("practiceId", practiceId).eq("name", name))
    .unique();
  if (!existing) {
    await ctx.db.insert("counters", { practiceId, name, next: start + 1 });
    return start;
  }
  await ctx.db.patch(existing._id, { next: existing.next + 1 });
  return existing.next;
}
