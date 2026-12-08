import { Id } from "../_generated/dataModel";
import { QueryCtx } from "../_generated/server";

/** Books are closed up to and including lockedUntil. Nothing may be dated inside a closed period. */
export async function assertOpen(ctx: QueryCtx, practiceId: Id<"practices">, date: string) {
  const practice = await ctx.db.get(practiceId);
  if (practice?.lockedUntil && date <= practice.lockedUntil) {
    throw new Error(`The books are closed up to ${practice.lockedUntil}. Date this on a later day, or ask the practice admin to reopen the period.`);
  }
}
