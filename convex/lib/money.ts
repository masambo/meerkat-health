import { v } from "convex/values";

export const paymentMethod = v.union(
  v.literal("cash"),
  v.literal("card"),
  v.literal("eft"),
  v.literal("mobile"),
  v.literal("cheque"),
);
export type PaymentMethod = "cash" | "card" | "eft" | "mobile" | "cheque";
export const METHODS: PaymentMethod[] = ["cash", "card", "eft", "mobile", "cheque"];

/** Namibia's standard VAT rate, in basis points. The practice can change it. */
export const DEFAULT_VAT_RATE = 1500;

/** VAT inside a VAT-inclusive amount, in cents. */
export function vatIn(gross: number, rate: number) {
  return Math.round((gross * rate) / (10_000 + rate));
}

/** Cash goes to the till. Everything else lands in the bank. */
export function accountOf(method: PaymentMethod | undefined, source: string) {
  if (method) return method === "cash" ? "cash" : "bank";
  return source === "patient" ? "cash" : "bank";
}

export const EXPENSE_CATEGORIES = [
  "Stock and medicines",
  "Consumables",
  "Rent",
  "Salaries and wages",
  "Utilities",
  "Telephone and internet",
  "Insurance",
  "Professional fees",
  "Equipment repairs",
  "Laboratory fees",
  "Bank charges",
  "Software and subscriptions",
  "Training and registration",
  "Motor and travel",
  "Cleaning",
  "Stationery",
  "Other",
] as const;

export const STOCK_CATEGORIES = [
  "Medicine",
  "Consumable",
  "Dental material",
  "Optical",
  "Lab reagent",
  "Vaccine",
  "Retail",
  "Other",
] as const;
