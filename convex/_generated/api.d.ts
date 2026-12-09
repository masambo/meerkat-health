/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as ai from "../ai.js";
import type * as auth from "../auth.js";
import type * as branding from "../branding.js";
import type * as claims from "../claims.js";
import type * as codes from "../codes.js";
import type * as courses from "../courses.js";
import type * as crons from "../crons.js";
import type * as custom from "../custom.js";
import type * as daily from "../daily.js";
import type * as diary from "../diary.js";
import type * as finance from "../finance.js";
import type * as hospital from "../hospital.js";
import type * as hub from "../hub.js";
import type * as imaging from "../imaging.js";
import type * as inventory from "../inventory.js";
import type * as invoices from "../invoices.js";
import type * as lab from "../lab.js";
import type * as ledger from "../ledger.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_brand from "../lib/brand.js";
import type * as lib_catalog from "../lib/catalog.js";
import type * as lib_checks from "../lib/checks.js";
import type * as lib_demo from "../lib/demo.js";
import type * as lib_kind from "../lib/kind.js";
import type * as lib_ledger from "../lib/ledger.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_password from "../lib/password.js";
import type * as lib_period from "../lib/period.js";
import type * as lib_records from "../lib/records.js";
import type * as lib_reference from "../lib/reference.js";
import type * as lib_totp from "../lib/totp.js";
import type * as messages from "../messages.js";
import type * as orders from "../orders.js";
import type * as patients from "../patients.js";
import type * as payments from "../payments.js";
import type * as practice from "../practice.js";
import type * as quotes from "../quotes.js";
import type * as records from "../records.js";
import type * as referrals from "../referrals.js";
import type * as remittances from "../remittances.js";
import type * as reports from "../reports.js";
import type * as seed from "../seed.js";
import type * as specimens from "../specimens.js";
import type * as stock from "../stock.js";
import type * as visits from "../visits.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  ai: typeof ai;
  auth: typeof auth;
  branding: typeof branding;
  claims: typeof claims;
  codes: typeof codes;
  courses: typeof courses;
  crons: typeof crons;
  custom: typeof custom;
  daily: typeof daily;
  diary: typeof diary;
  finance: typeof finance;
  hospital: typeof hospital;
  hub: typeof hub;
  imaging: typeof imaging;
  inventory: typeof inventory;
  invoices: typeof invoices;
  lab: typeof lab;
  ledger: typeof ledger;
  "lib/auth": typeof lib_auth;
  "lib/brand": typeof lib_brand;
  "lib/catalog": typeof lib_catalog;
  "lib/checks": typeof lib_checks;
  "lib/demo": typeof lib_demo;
  "lib/kind": typeof lib_kind;
  "lib/ledger": typeof lib_ledger;
  "lib/money": typeof lib_money;
  "lib/password": typeof lib_password;
  "lib/period": typeof lib_period;
  "lib/records": typeof lib_records;
  "lib/reference": typeof lib_reference;
  "lib/totp": typeof lib_totp;
  messages: typeof messages;
  orders: typeof orders;
  patients: typeof patients;
  payments: typeof payments;
  practice: typeof practice;
  quotes: typeof quotes;
  records: typeof records;
  referrals: typeof referrals;
  remittances: typeof remittances;
  reports: typeof reports;
  seed: typeof seed;
  specimens: typeof specimens;
  stock: typeof stock;
  visits: typeof visits;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
