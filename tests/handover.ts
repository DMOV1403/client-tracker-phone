// Real handover test: the published v1 app (built from git into D:\pw-handover\dist) is
// replaced by the v2 build on the same address, as a GitHub Pages deploy would do.
// Run: PLAYWRIGHT_BROWSERS_PATH=/d/pw-browsers npx tsx tests/handover.ts
declare const process: { argv: string[]; exit(code: number): never };
import { chromium, devices, webkit, type Browser } from "@playwright/test";
import { cpSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

const V1 = "D:/pw-handover/dist";
const V2 = "D:/Projects/apps/client-tracker-phone/dist";
const SITE = "D:/pw-handover/site";
const BASE = "/client-tracker-phone/";
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };

const deploy = (from: string) => {
  rmSync(SITE, { recursive: true, force: true });
  cpSync(from, SITE, { recursive: true });
};

// GitHub Pages sends max-age=600; no-cache here so the test need not wait ten minutes.
const server = createServer((req, res) => {
  let p = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (!p.startsWith(BASE)) return res.writeHead(404).end();
  p = p.slice(BASE.length) || "index.html";
  const file = join(SITE, p);
  try {
    if (!statSync(file).isFile()) throw 0;
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(readFileSync(file));
  } catch {
    res.writeHead(404).end();
  }
}).listen(5191, "127.0.0.1");
const URL0 = `http://127.0.0.1:5191${BASE}`;

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}`);
  if (!ok) failures++;
};

async function run(name: string, browser: Browser, device: object) {
  console.log(`\n== ${name}`);
  deploy(V1);
  const ctx = await browser.newContext({ ...device });
  const page = await ctx.newPage();
  await page.goto(URL0);
  // v1 registers its worker only over https; do what it does on the live site.
  await page.evaluate(() => navigator.serviceWorker.register("./sw.js", { scope: "./" }).then(() => navigator.serviceWorker.ready));
  await page.reload();
  check(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), "v1 offline worker controls the page");
  // Data saved by v1 (same database, version 1, one flat record per client).
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((ok, fail) => {
      const r = indexedDB.open("client-tracker");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
    const tx = db.transaction("clients", "readwrite");
    tx.objectStore("clients").put({ id: "a1b2c3d4-0000-4000-8000-0000000000c1", name: "Carry Over", booking: "CO-555", destination: "Sicily", notes: "Q: ferry times?", tasks: [{ id: "task-co-00001", text: "Book ferry", done: false, created: "2026-12-10T10:00:00.000Z", doneAt: null }], created: "2026-12-10T10:00:00.000Z", updated: "2026-12-10T10:00:00.000Z" });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });

  // Deploy v2 and open the app again, as the user would.
  deploy(V2);
  await page.reload();
  await page.locator(".large-title").first().waitFor({ timeout: 15000 });
  check((await page.locator(".large-title").first().textContent()) === "Today", "v2 opens on the next launch");
  await page.goto(`${URL0}#/trips`);
  const ticket = page.locator(".ticket", { hasText: "Sicily" });
  // Changing only the #part redraws on the next frame; wait for it instead of reading at once.
  await ticket.waitFor({ timeout: 5000 }).catch(() => {});
  check(await ticket.isVisible().catch(() => false) && (await ticket.textContent())!.includes("CO-555"), "v1 client, booking number and destination carried over");
  await ticket.click();
  check((await page.locator("textarea").first().inputValue()) === "Q: ferry times?", "v1 notes carried over to the trip");
  check(await page.getByRole("checkbox", { name: "Done: Book ferry" }).isVisible(), "v1 task carried over");

  // The v2 offline worker waits for the user's Update.
  const banner = page.locator(".update");
  await banner.waitFor({ timeout: 15000 }).catch(() => {});
  check(await banner.isVisible(), "update banner offered");
  if (await banner.isVisible()) {
    await Promise.all([page.waitForEvent("load", { timeout: 15000 }), banner.getByRole("button", { name: "Update" }).click()]);
  }
  await page.evaluate(() => navigator.serviceWorker.ready);
  const caches = await page.evaluate(() => globalThis.caches.keys());
  check(caches.length === 1 && caches[0] !== "ct-phone-v1" && caches[0].startsWith("ct-phone-"), `only the v2 cache is left (${caches.join(", ")})`);

  // Offline after the handover.
  await ctx.setOffline(true);
  await page.reload();
  await page.locator(".large-title").first().waitFor({ timeout: 10000 }).catch(() => {});
  check((await page.locator(".large-title").first().textContent().catch(() => "")) !== "", "the app opens with no network");
  await page.goto(`${URL0}#/trips`);
  const off = page.locator(".ticket", { hasText: "Sicily" });
  await off.waitFor({ timeout: 10000 }).catch(() => {});
  check(await off.isVisible(), "works offline with the carried-over data");
  await ctx.close();
}

async function blockedCase(name: string, browser: Browser, device: object) {
  console.log(`\n== ${name}: v1 still open in a second tab`);
  deploy(V1);
  const ctx = await browser.newContext({ ...device });
  const a = await ctx.newPage();
  await a.goto(URL0);
  await a.evaluate(() => navigator.serviceWorker.register("./sw.js", { scope: "./" }).then(() => navigator.serviceWorker.ready));
  const b = await ctx.newPage();
  await b.goto(URL0);
  await b.waitForTimeout(500); // v1 opens its database
  deploy(V2);
  await a.reload();
  const note = a.locator(".loading-note");
  await note.waitFor({ timeout: 8000 }).catch(() => {});
  check(await note.isVisible(), "tells the user to close the other tab");
  await b.close();
  await a.locator(".large-title").first().waitFor({ timeout: 10000 }).catch(() => {});
  check((await a.locator(".large-title").first().textContent().catch(() => "")) === "Today", "finishes once the other tab is closed");
  await ctx.close();
}

const only = process.argv[2];
const wk = await webkit.launch();
const cr = await chromium.launch();
try {
  if (!only || only === "webkit") {
    await run("Safari engine, iPhone 15", wk, devices["iPhone 15"]);
    await blockedCase("Safari engine", wk, devices["iPhone 15"]);
  }
  if (!only || only === "chromium") {
    await run("Chrome engine", cr, { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } });
    await blockedCase("Chrome engine", cr, { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } });
  }
} finally {
  await wk.close();
  await cr.close();
  server.close();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll handover checks passed");
process.exit(failures ? 1 : 0);
