// Automatic backup against a fake GitHub that lives inside the test, so nothing real is touched.
import type { Page } from "@playwright/test";
import { encrypt, parse, toJson } from "../../src/backup";
import { seedData } from "../seed";
import { expect, openFresh, seed, tab, test } from "./fixtures";

// The offline worker sits between the page and the network; in WebKit that hides the
// page's requests from page.route, so they would reach the real GitHub. It plays no part here.
test.use({ serviceWorkers: "block" });

const REPO = "me/backups";
const TOKEN = "good-token";
const PASSWORD = "harbour-light-42";

interface Fake {
  files: Map<string, string>; // path -> file text
  log: string[];
  puts: () => string[]; // decrypted-later texts of every upload, in order
}

async function fakeGitHub(page: Page, files = new Map<string, string>()): Promise<Fake> {
  const log: string[] = [];
  const uploads: string[] = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "Authorization, Content-Type", "access-control-allow-methods": "GET, PUT" };
  await page.route("https://api.github.com/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    log.push(`${req.method()} ${url.pathname}`);
    const json = (status: number, body: unknown) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(body) });
    // allHeaders: WebKit leaves Authorization out of the quick headers() list.
    if ((await req.allHeaders())["authorization"] !== `Bearer ${TOKEN}`) return json(401, { message: "Bad credentials" });
    const m = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)(?:\/contents\/(.*))?$/);
    if (!m || m[1] !== REPO) return json(404, { message: "Not Found" });
    const path = m[2];
    if (path === undefined) return json(200, { full_name: REPO, private: true });
    if (req.method() === "GET" && path === "") {
      const top = [{ name: "README.md", type: "file" }];
      if ([...files.keys()].some((k) => k.startsWith("backups/"))) top.push({ name: "backups", type: "dir" });
      return json(200, top);
    }
    if (req.method() === "GET" && path === "backups") {
      const list = [...files.keys()].filter((k) => k.startsWith("backups/")).map((k) => ({ name: k.slice(8), sha: `sha-${files.get(k)!.length}`, type: "file" }));
      return list.length ? json(200, list) : json(404, { message: "Not Found" });
    }
    if (req.method() === "GET") {
      const text = files.get(path);
      return text === undefined ? json(404, { message: "Not Found" }) : route.fulfill({ status: 200, headers: cors, body: text });
    }
    if (req.method() === "PUT") {
      const body = JSON.parse(req.postData() ?? "{}");
      const exists = files.has(path);
      if (exists && body.sha !== `sha-${files.get(path)!.length}`) return json(409, { message: "sha mismatch" });
      const text = Buffer.from(body.content, "base64").toString("utf8");
      files.set(path, text);
      uploads.push(text);
      return json(exists ? 200 : 201, { content: { sha: `sha-${text.length}` } });
    }
    return json(405, {});
  });
  return { files, log, puts: () => uploads };
}

async function turnOn(page: Page, password = PASSWORD) {
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Turn on automatic backup" }).click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByLabel("Repository").fill(REPO);
  await sheet.getByLabel("Access token").fill(TOKEN);
  await sheet.getByLabel("Backup password").fill(password);
  await sheet.getByRole("button", { name: "Turn on" }).click();
  return sheet;
}

test("a new phone gets everything back from the automatic backup", async ({ page, errors }) => {
  const d = seedData();
  const old = await encrypt(toJson({ clients: d.clients, trips: d.trips, currency: "CHF" }), PASSWORD);
  const gh = await fakeGitHub(page, new Map([["backups/2026-12-01.json", old]]));
  await openFresh(page); // empty phone
  const sheet = await turnOn(page);
  await expect(sheet).toBeHidden();
  await expect(page.locator(".toast")).toContainText(`Got back ${d.clients.length + d.trips.length} new`);

  // The data is back, with the currency from the backup.
  await tab(page, "Clients").click();
  await expect(page.getByText("Anna Weber")).toBeVisible();
  // It read before it wrote, and the first upload holds everything it got back.
  const firstPut = gh.log.findIndex((l) => l.startsWith("PUT"));
  const firstRead = gh.log.findIndex((l) => l === "GET /repos/me/backups/contents/backups/2026-12-01.json");
  expect(firstRead).toBeGreaterThanOrEqual(0);
  expect(firstPut).toBeGreaterThan(firstRead);
  const back = await parse(gh.puts()[0], PASSWORD);
  expect(back.clients).toHaveLength(d.clients.length);
  expect(back.trips).toHaveLength(d.trips.length);
  expect(back.currency).toBe("CHF");
  // The old day's file is untouched.
  expect(gh.files.get("backups/2026-12-01.json")).toBe(old);
});

test("a wrong backup password is refused and nothing is written", async ({ page, errors }) => {
  const d = seedData();
  const old = await encrypt(toJson({ clients: d.clients, trips: d.trips }), PASSWORD);
  const gh = await fakeGitHub(page, new Map([["backups/2026-12-01.json", old]]));
  await openFresh(page);
  const sheet = await turnOn(page, "not-the-password");
  await expect(sheet.getByRole("alert")).toHaveText("That password does not open the backups in this repository.");
  expect(gh.log.some((l) => l.startsWith("PUT"))).toBe(false);
  await sheet.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Turn on automatic backup" })).toBeVisible();
});

test("an empty phone never uploads an empty backup", async ({ page, errors }) => {
  const gh = await fakeGitHub(page);
  await openFresh(page);
  await turnOn(page);
  await expect(page.locator(".toast")).toContainText("Automatic backup is on");
  await page.waitForTimeout(500);
  expect(gh.log.some((l) => l.startsWith("PUT"))).toBe(false);
});

test("changes are backed up by themselves a few seconds later", async ({ page, errors }) => {
  await page.clock.install();
  const gh = await fakeGitHub(page);
  await seed(page);
  await turnOn(page);
  await expect(page.locator(".toast")).toContainText("Automatic backup is on");
  await expect.poll(() => gh.puts().length).toBe(1);
  await expect(page.getByText(/Backed up (just now|\d+ min ago)/)).toBeVisible();

  // Change something, then let 16 seconds pass.
  await page.goto("./#/trip/t-lisbon-000001");
  await page.getByLabel("New task").fill("Confirm sea view room");
  await page.getByLabel("New task").press("Enter");
  await expect(page.getByText("Confirm sea view room")).toBeVisible();
  await page.clock.fastForward("00:16");
  await expect.poll(() => gh.puts().length, { timeout: 15000 }).toBe(2);
  const latest = await parse(gh.puts()[1], PASSWORD);
  const lisbon = latest.trips.find((t) => t.id === "t-lisbon-000001")!;
  expect(lisbon.tasks.map((t) => t.text)).toContain("Confirm sea view room");
  // Same day: one file, updated in place.
  expect([...gh.files.keys()]).toHaveLength(1);
});

test("a rejected token shows up as not backed up", async ({ page, errors }) => {
  const gh = await fakeGitHub(page);
  await seed(page);
  await tab(page, "More").click();
  await page.getByRole("button", { name: "Turn on automatic backup" }).click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByLabel("Repository").fill(REPO);
  await sheet.getByLabel("Access token").fill("expired-token");
  await sheet.getByLabel("Backup password").fill(PASSWORD);
  await sheet.getByRole("button", { name: "Turn on" }).click();
  await expect(sheet.getByRole("alert")).toContainText("did not accept the access token");
  expect(gh.log.some((l) => l.startsWith("PUT"))).toBe(false);
  // The browser itself logs GitHub's 401 answer. That one line is expected here; anything else still fails.
  const expected = errors.filter((e) => /status of 401/.test(e));
  expect(expected.length).toBeGreaterThan(0);
  errors.splice(0, errors.length, ...errors.filter((e) => !/status of 401/.test(e)));
});
