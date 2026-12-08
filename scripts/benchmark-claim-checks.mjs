import assert from "node:assert/strict";
import { runChecks, secondaryDiagnoses } from "../convex/lib/checks.ts";
import { addDays, RULES } from "../convex/lib/reference.ts";

// Synthetic identifiers and reference rows keep this run independent of a practice database.
const rules = RULES.map(([code, , severity, message]) => ({ code, severity, message, active: true }));
const today = "2026-12-07";
const line = { tariffCode: "T1", icd10: "DX1", quantity: 1, amount: 10000 };
const baseline = {
  practiceNumber: "0000000000001",
  providerNumber: "0000000000002",
  qualification: "Test provider",
  fund: "Example fund",
  memberNumber: "TEST-1",
  dependantCode: "00",
  hasBillingConsent: true,
  isCash: false,
  today,
  serviceDate: today,
  items: [line],
  tariffs: new Map([["T1", { active: true, qualification: "Test provider", benchmarkCents: 10000 }]]),
  diagnoses: new Map([["DX1", { active: true }], ["DX2", { active: false }], ["DX3", { active: true, validFrom: today }]]),
};
const item = (changes) => ({ items: [{ ...line, ...changes }] });
const daysAgo = (days) => ({ serviceDate: addDays(today, -days) });

// Match the entire result, including unexpected findings and severity changes.
const cases = [
  ["Complete synthetic claim", {}, []],
  ["Malformed practice number", { practiceNumber: "short" }, ["error/practice_number"]],
  ["Missing provider number", { providerNumber: "" }, ["error/provider_present"]],
  ["Empty visit", { items: [] }, ["error/services_present"]],
  ["Missing consent", { hasBillingConsent: false }, ["error/consent_recorded"]],
  ["Missing member", { memberNumber: "" }, ["error/membership"]],
  ["Malformed dependant", { dependantCode: "0" }, ["error/dependant_code"]],
  ["Cash visit without membership", { isCash: true, fund: "", memberNumber: "", dependantCode: "" }, []],
  ["Missing diagnosis", item({ icd10: "" }), ["error/icd10_present"]],
  ["Unknown diagnosis", item({ icd10: "UNKNOWN" }), ["error/icd10_known"]],
  ["Inactive diagnosis", item({ icd10: "DX2" }), ["error/icd10_known"]],
  ["Secondary code on its first valid date", item({ secondaryIcd10: ["DX3"] }), []],
  ["Unknown secondary code", item({ secondaryIcd10: ["OTHER"] }), ["error/icd10_known"]],
  ["Inactive secondary code", item({ secondaryIcd10: ["DX2"] }), ["error/icd10_known"]],
  ["Secondary code before activation", { ...item({ secondaryIcd10: ["DX3"] }), ...daysAgo(1) }, ["error/icd10_known"]],
  ["Primary code before activation", { ...item({ icd10: "DX3" }), ...daysAgo(1) }, ["error/icd10_known"]],
  ["Tariff before activation", { tariffs: new Map([["T1", { active: true, validFrom: addDays(today, 1) }]]) }, ["error/tariff_known"]],
  ["Unknown tariff", item({ tariffCode: "UNKNOWN" }), ["error/tariff_known"]],
  ["Wrong qualification", { qualification: "Other" }, ["error/tariff_allowed"]],
  ["Zero quantity", item({ quantity: 0 }), ["error/quantity"]],
  ["Zero amount", item({ amount: 0 }), ["error/amount_positive"]],
  ["Repeated tariff", { items: [line, line] }, ["error/duplicate_line"]],
  ["Invalid calendar date", { serviceDate: "2026-02-30" }, ["error/service_date"]],
  ["Tomorrow", daysAgo(-1), ["error/service_date_future"]],
  ["90 days old", daysAgo(90), []],
  ["91 days old", daysAgo(91), ["warning/submission_window_warn"]],
  ["120 days old", daysAgo(120), ["warning/submission_window_warn"]],
  ["121 days old", daysAgo(121), ["error/submission_window"]],
  ["At advisory tariff limit", item({ amount: 11000 }), []],
  ["One cent above advisory limit", item({ amount: 11001 }), ["warning/benchmark_amount"]],
  ["Independent faults on one claim", { memberNumber: "", items: [] }, ["error/membership", "error/services_present"]],
];

const exercised = new Set();
for (const [name, changes, expected] of cases) {
  const hits = runChecks(rules, { ...baseline, ...changes });
  const findings = hits.map(({ code, severity }) => [severity, code].join("/")).sort();
  assert.deepEqual(findings, expected, name);
  for (const { code } of hits) exercised.add(code);
}
assert.deepEqual([...exercised].sort(), rules.map(({ code }) => code).sort(), "Pilot rule coverage");
console.log(cases.length + " fixtures passed. " + exercised.size + " pilot rules exercised.");

const nine = Array.from({ length: 9 }, (_, i) => "S" + i);
assert.deepEqual(secondaryDiagnoses("DX1", nine), nine);
assert.deepEqual(secondaryDiagnoses("DX1", ["  s2", "s1 "]), ["S2", "S1"]);
assert.throws(() => secondaryDiagnoses("DX1", [...nine, "S9"]), /nine/);
assert.throws(() => secondaryDiagnoses("DX1", ["dx1"]), /different/);
assert.throws(() => secondaryDiagnoses("DX1", ["dx3", "DX3"]), /different/);
assert.throws(() => secondaryDiagnoses("DX1", [" "]), /Choose a code/);
console.log("6 diagnosis entry cases passed.");
