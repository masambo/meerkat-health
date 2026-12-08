import assert from "node:assert/strict";
import { DEMO_EMAILS, DEMO_PASSWORD, windhoekToday } from "../convex/lib/reference.ts";

// Only the seeded local demo is a benchmark target. Never send its credentials to a remote URL.
const port = Number(process.argv[2] || 3212);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, "Expected a local port number");
async function call(kind, path, args) {
  const response = await fetch(`http://127.0.0.1:${port}/api/${kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path, args, format: "json" }),
    signal: AbortSignal.timeout(10000),
  });
  assert.ok(response.ok, path + " HTTP " + response.status);
  const result = await response.json();
  assert.equal(result.status, "success", path + " failed in the local demo");
  return result.value;
}

const email = DEMO_EMAILS[0];
const step = await call("mutation", "auth:signIn", { email, password: DEMO_PASSWORD });
let token = step.token;
if (step.step !== "done") {
  // Authenticator switched on: use the demo hint code.
  const code = await call("query", "auth:demoCode", { email, refresh: Date.now() });
  assert.ok(code, "Open the seeded demo practice with the demo authenticator hint enabled");
  ({ token } = await call("mutation", "auth:verifyTotp", { challenge: step.challenge, code }));
}
try {
  const query = (path, args) => call("query", path, { ...args, token });
  const to = windhoekToday();
  const tasks = {
    async patient() {
      const [match] = await query("patients:list", { search: "Frieda" });
      assert.ok(match, "Expected the seeded patient");
      const { patient } = await query("patients:get", { patientId: match.id });
      assert.equal(patient._id, match.id);
    },
    async rejection() {
      const [match] = await query("claims:list", { status: "rejected" });
      assert.ok(match, "Expected a rejected demo claim");
      const detail = await query("claims:get", { claimId: match.id });
      assert.equal(detail.claim.status, "rejected");
      assert.ok(detail.rejections.length);
    },
    async report() {
      const result = await query("reports:summary", { from: to.slice(0, 7) + "-01", to });
      assert.ok(Array.isArray(result.income) && Number.isFinite(result.incomeTotal));
    },
  };
  const samples = new Map(Object.keys(tasks).map((name) => [name, []]));
  for (let round = 0; round <= 5; round++) {
    for (const [name, task] of Object.entries(tasks)) {
      const start = performance.now();
      await task();
      if (round) samples.get(name).push(performance.now() - start);
    }
  }
  for (const [name, values] of samples) {
    values.sort((a, b) => a - b);
    console.log(name, "median", values[2].toFixed(1), "ms; all samples (ms)", values.map((v) => v.toFixed(1)).join(", "));
  }
} finally {
  await call("mutation", "auth:signOut", { token });
}
