import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

async function main() {
  const port = Number(process.argv[2] || 3000);
  assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, "Expected a local port number");
  const origin = "http://127.0.0.1:" + port;
  const browser = await chromium.launch({ executablePath: process.env.BENCHMARK_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin);
    await page.getByRole("button", { name: "Open demo practice", exact: true }).click();
    await page.waitForURL(origin + "/home");
    const mainContent = page.locator("#main-content:visible");
    const tasks = {
      async patient() {
        await page.keyboard.press("Control+k");
        await page.getByRole("textbox", { name: "Search workspace", exact: true }).fill("Frieda");
        await page.getByRole("dialog").getByRole("link").filter({ hasText: "Frieda" }).first().click();
        await page.getByRole("heading", { name: /Frieda/ }).waitFor();
      },
      async rejection() {
        await mainContent.locator('a[href^="/claims/"]').first().click();
        await page.getByRole("heading", { name: "History", exact: true }).waitFor();
        await page.getByRole("button", { name: "Explain this rejection" }).first().waitFor();
      },
      async report() {
        await page.getByRole("navigation").getByRole("link", { name: "Reports", exact: true }).click();
        const download = page.waitForEvent("download");
        await page.getByRole("button", { name: "Export report", exact: true }).click();
        const csv = await readFile(await (await download).path(), "utf8");
        assert.ok(csv.includes("Income by payment date"), "Expected income section in downloaded CSV");
      },
    };
    try {
      const samples = new Map(Object.keys(tasks).map((name) => [name, []]));
      for (let round = 0; round <= 5; round++) {
        for (const [name, task] of Object.entries(tasks)) {
          await page.goto(origin + "/home");
          await page.getByRole("heading", { name: "Practice overview", exact: true }).waitFor();
          await mainContent.getByText("Needs your attention", { exact: true }).waitFor();
          const start = performance.now();
          await task();
          if (round) samples.get(name).push(Math.round(performance.now() - start));
        }
      }
      assert.deepEqual(errors, [], "Uncaught page errors");
      for (const [name, values] of samples) {
        values.sort((a, b) => a - b);
        console.log(name, "median", values[2], "ms; all samples (ms)", values.join(", "));
      }
    } finally {
      await page.goto(origin + "/home");
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.waitForURL(origin + "/");
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
