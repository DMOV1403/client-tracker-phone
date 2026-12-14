import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, openFresh, saved, seed, tab, test } from "./fixtures";

test("adds a trip with booking number, destination, task and note, and keeps it after reload", async ({ page, errors }) => {
  await openFresh(page);
  await page.getByRole("button", { name: "New trip" }).first().click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByLabel("Client").fill("Ana Test");
  await sheet.getByLabel("Destination").fill("Madeira");
  await sheet.getByLabel("Booking number").fill("MD-7781");
  await sheet.getByRole("button", { name: "Add" }).click();

  // Lands on the new trip: the ticket shows passenger and booking number.
  await expect(page.locator(".hero-ticket")).toContainText("Ana Test");
  await expect(page.locator(".hero-ticket")).toContainText("MD-7781");
  await expect(page.locator(".large-title")).toHaveText("Madeira");

  await page.getByLabel("New task").fill("Send hotel options");
  await page.getByLabel("New task").press("Enter");
  await expect(page.getByRole("checkbox", { name: "Done: Send hotel options" })).toBeVisible();

  const note = page.locator("textarea").first();
  await note.fill("Ask: direct flight from Munich?");
  await note.blur();

  await page.getByRole("textbox", { name: "Trip price" }).fill("2.480,00");
  await page.getByRole("textbox", { name: "Trip price" }).blur();
  await expect(page.getByRole("textbox", { name: "Trip price" })).toHaveValue(/2,480\.00/);

  // A person cannot reload within milliseconds of typing; wait until the writes are on disk,
  // then check the disk itself, so "never saved" and "saved but not shown" are told apart.
  await saved(page);
  const stored = await page.evaluate(
    () =>
      new Promise<{ notes: string; total: number | null; tasks: string[] }>((ok) => {
        const r = indexedDB.open("client-tracker");
        r.onsuccess = () => {
          const q = r.result.transaction("trips").objectStore("trips").getAll();
          q.onsuccess = () => {
            const t = q.result.find((x: { destination: string }) => x.destination === "Madeira");
            r.result.close();
            ok({ notes: t.notes, total: t.total, tasks: t.tasks.map((k: { text: string }) => k.text) });
          };
        };
      }),
  );
  expect(stored).toEqual({ notes: "Ask: direct flight from Munich?", total: 248000, tasks: ["Send hotel options"] });
  await page.reload();
  await expect(page.locator(".large-title")).toHaveText("Madeira");
  await expect(page.locator(".hero-ticket")).toContainText("MD-7781");
  await expect(page.getByRole("checkbox", { name: "Done: Send hotel options" })).toBeVisible();
  await expect(page.locator("textarea").first()).toHaveValue("Ask: direct flight from Munich?");
  await expect(page.getByRole("textbox", { name: "Trip price" })).toHaveValue(/2,480\.00/);
  expect(errors).toEqual([]);
});

test("ticking a task on Today removes it and Undo brings it back", async ({ page }) => {
  await seed(page);
  const tick = page.getByRole("button", { name: "Mark done: Send new flight times" });
  await expect(tick).toBeVisible();
  await tick.click();
  await expect(tick).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Mark done: Send new flight times" })).toBeVisible();
});

test("search finds a trip by booking number typed loosely", async ({ page }) => {
  await seed(page);
  await tab(page, "Trips").click();
  await page.getByPlaceholder("Search client, place or booking no.").fill("vt 4829");
  await expect(page.locator(".ticket")).toHaveCount(1);
  await expect(page.locator(".ticket")).toContainText("Lisbon & Algarve");
});

test("deleting a trip can be undone", async ({ page }) => {
  await seed(page);
  await page.goto("./#/trip/t-rome-00000005");
  await page.getByRole("button", { name: "Delete trip" }).click();
  const alert = page.locator("dialog.alert[open]");
  await expect(alert.getByRole("button", { name: "Cancel" })).toBeFocused();
  await alert.getByRole("button", { name: /Delete/ }).last().click();
  await expect(page.locator(".large-title")).toHaveText("Today");
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  // The Trips tab reopens the trip you were last on, as iPhone apps do; it is back.
  await tab(page, "Trips").click();
  await expect(page.locator(".large-title")).toHaveText("Rome long weekend");
  // Tapping the tab you are in goes to its list.
  await tab(page, "Trips").click();
  await page.getByRole("radio", { name: "Inquiries" }).click();
  await expect(page.locator(".ticket", { hasText: "Rome long weekend" })).toBeVisible();
});

test("backup with a password: save, delete everything, restore", async ({ page }) => {
  // Capture what the share sheet would receive.
  await page.addInitScript(() => {
    const w = window as unknown as { __shared?: string };
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", { value: async (d: ShareData) => { w.__shared = await d.files![0].text(); }, configurable: true });
  });
  await seed(page);
  await tab(page, "More").click();
  await page.getByRole("button", { name: /Save a backup/ }).click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByLabel("Password (recommended)").fill("test-pass-123");
  await sheet.getByLabel("Repeat password").fill("test-pass-123");
  await sheet.getByRole("button", { name: "Lock" }).click();
  await sheet.getByRole("button", { name: "Save to Files" }).click();
  await expect(page.locator(".toast")).toContainText("Backup saved");
  const file = await page.evaluate(() => (window as unknown as { __shared?: string }).__shared ?? "");
  expect(file).toContain("AES-GCM");
  expect(file).not.toContain("Anna");

  await page.getByRole("button", { name: "Delete all data" }).click();
  await page.locator("dialog.alert[open]").getByRole("button", { name: "Delete everything" }).click();
  await tab(page, "Clients").click();
  await expect(page.locator(".row", { hasText: "Anna Weber" })).toHaveCount(0);

  await tab(page, "More").click();
  await page.locator('input[type="file"]').setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(file) });
  const pw = page.locator("dialog[open]");
  await pw.locator('input[type="password"]').fill("wrong-password");
  await pw.getByRole("button", { name: "Open" }).click();
  await expect(pw).toContainText(/wrong|not right|incorrect/i);
  await pw.locator('input[type="password"]').fill("test-pass-123");
  await pw.getByRole("button", { name: "Open" }).click();
  await tab(page, "Clients").click();
  await expect(page.locator(".row", { hasText: "Anna Weber" })).toBeVisible();
  await expect(page.locator(".row", { hasText: "Sophie Lang" })).toBeVisible();
});

test("data from the first phone version is carried over", async ({ page }) => {
  // Build the old database (version 1, one flat record per client) before the new app opens it.
  await page.goto("./manifest.webmanifest");
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((ok) => {
      const r = indexedDB.open("client-tracker", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("clients", { keyPath: "id" });
      r.onsuccess = () => ok(r.result);
    });
    const tx = db.transaction("clients", "readwrite");
    tx.objectStore("clients").put({ id: "a1b2c3d4-0000-4000-8000-00000000000a", name: "Old Client", booking: "OLD-123", destination: "Crete", notes: "Asked about a kids club", tasks: [{ id: "task-old-0001", text: "Send kids club info", done: false, created: "2026-12-01T10:00:00.000Z", doneAt: null }], created: "2026-12-01T10:00:00.000Z", updated: "2026-12-02T10:00:00.000Z" });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await page.goto("./#/trips");
  await expect(page.locator(".ticket", { hasText: "Crete" })).toContainText("OLD-123");
  await page.locator(".ticket", { hasText: "Crete" }).click();
  await expect(page.locator("textarea").first()).toHaveValue("Asked about a kids club");
  await expect(page.getByRole("checkbox", { name: "Done: Send kids club info" })).toBeVisible();
});

test("works offline once opened, and the page cannot reach the network", async ({ page, context, errors }) => {
  await seed(page);
  // Before trusting an offline pass, prove the service worker controls this page.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".large-title")).toHaveText("Today");
  await tab(page, "Trips").click();
  await expect(page.locator(".ticket", { hasText: "Lisbon & Algarve" })).toBeVisible();
  await context.setOffline(false);

  // connect-src 'none': any attempt to send data out is blocked by the page itself.
  const sent = await page.evaluate(async () => {
    try {
      await fetch("https://example.com/collect", { method: "POST", body: "x" });
      return "sent";
    } catch {
      return "blocked";
    }
  });
  expect(sent).toBe("blocked");
  // That blocked request is logged on purpose; anything else still fails the test.
  const expected = (e: string) => /example\.com|connect-src|Content Security Policy|Fetch API cannot load|Failed to fetch|Load failed/i.test(e);
  const other = errors.filter((e) => !expected(e));
  errors.splice(0, errors.length, ...other);
});

test("a new version waits for the user, then updates on tap", async ({ page, errors }) => {
  await openFresh(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  const swPath = fileURLToPath(new URL("../../dist/sw.js", import.meta.url));
  const original = readFileSync(swPath, "utf8");
  const version = /ct-phone-([0-9a-f]{10})/.exec(original)![1];
  const next = version.split("").reverse().join("") === version ? "0123456789" : version.split("").reverse().join("");
  try {
    writeFileSync(swPath, original.replace(`ct-phone-${version}`, `ct-phone-${next}`));
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
    const banner = page.locator(".update");
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await banner.getByRole("button").click();
    await expect(banner).toHaveCount(0, { timeout: 15_000 });
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).join(",")), { timeout: 15_000 }).toBe(`ct-phone-${next}`);
  } finally {
    writeFileSync(swPath, original);
  }
  expect(errors).toEqual([]);
});

test("review fixes: Return moves to the next field, Undo runs once, edits save when the app is hidden", async ({ page, errors }) => {
  await seed(page);
  // Return on "next" moves on instead of saving a half-filled trip.
  await page.getByRole("button", { name: "New trip" }).first().click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByLabel("Client").fill("Return Test");
  await sheet.getByLabel("Client").press("Enter");
  await expect(sheet).toBeVisible();
  await expect(sheet.getByLabel("Destination")).toBeFocused();
  await sheet.getByRole("button", { name: "Cancel" }).click();

  // A destination typed and then left by switching apps is kept.
  await page.goto("./#/trip/t-rome-00000005");
  await expect(page.locator(".large-title")).toHaveText("Rome long weekend");
  // Scoped to the screen: the closed "New trip" sheet also has a Destination field.
  const dest = page.locator(".screen").getByRole("textbox", { name: "Destination" });
  await dest.fill("Rome and Florence");
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await saved(page);
  await page.reload();
  await expect(page.locator(".large-title")).toHaveText("Rome and Florence");

  // Undo tapped twice brings a deleted task back once.
  await page.getByLabel("New task").fill("One of a kind");
  await page.getByLabel("New task").press("Enter");
  await page.getByRole("button", { name: "Delete task: One of a kind" }).click();
  await expect(page.locator(".task", { hasText: "One of a kind" })).toHaveCount(0);
  const undo = page.locator(".toast").getByRole("button", { name: "Undo" });
  await undo.click();
  await undo.click({ force: true, timeout: 1000 }).catch(() => {}); // a second, quick tap
  await expect(page.locator(".task", { hasText: "One of a kind" })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("first-version upgrade keeps a safety copy of the old records", async ({ page }) => {
  await page.goto("./manifest.webmanifest");
  await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((ok) => {
      const r = indexedDB.open("client-tracker", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("clients", { keyPath: "id" });
      r.onsuccess = () => ok(r.result);
    });
    const tx = db.transaction("clients", "readwrite");
    tx.objectStore("clients").put({ id: "a1b2c3d4-0000-4000-8000-00000000000b", name: "Long Notes", booking: "", destination: "Oslo", notes: "q".repeat(30000), tasks: [] });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await page.goto("./#/clients");
  await expect(page.locator(".row", { hasText: "Long Notes" })).toBeVisible();
  const kept = await page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((ok) => {
      const r = indexedDB.open("client-tracker");
      r.onsuccess = () => ok(r.result);
    });
    const get = (s: string, k: string) => new Promise<any>((ok) => { const r = db.transaction(s).objectStore(s).get(k); r.onsuccess = () => ok(r.result); });
    const orig = await get("meta", "v1Original");
    const trip = await get("trips", "a1b2c3d4-0000-4000-8000-00000000000b-t1");
    db.close();
    return { origNotes: orig?.[0]?.notes.length, tripNotes: trip?.notes.length };
  });
  expect(kept).toEqual({ origNotes: 30000, tripNotes: 30000 });
});
