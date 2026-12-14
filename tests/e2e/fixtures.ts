import { test as base, expect, type Page } from "@playwright/test";
import { seedData } from "../seed";

// Every test fails if the page logs an error or throws (CSP violations included).
export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`console: ${m.text()}`);
    });
    await use(errors);
    expect(errors, "the page logged errors").toEqual([]);
  },
});
export { expect };

export async function openFresh(page: Page) {
  await page.goto("./");
  await expect(page.locator(".page")).toBeVisible();
}

/** Writes the sample clients and trips straight into IndexedDB, then reloads. */
export async function seed(page: Page) {
  await openFresh(page);
  await page.evaluate(async (d) => {
    const db: IDBDatabase = await new Promise((ok, fail) => {
      const r = indexedDB.open("client-tracker", 2);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error);
    });
    const tx = db.transaction(["clients", "trips"], "readwrite");
    d.clients.forEach((c) => tx.objectStore("clients").put(c));
    d.trips.forEach((t) => tx.objectStore("trips").put(t));
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, seedData());
  await page.reload();
  await expect(page.locator(".page")).toBeVisible();
}

export const tab = (page: Page, name: string) => page.getByRole("navigation").getByRole("link", { name });

/** Waits until every write the app has started is on disk. IndexedDB runs write
 * transactions in order, so an empty one finishes only after all earlier ones. */
export async function saved(page: import("@playwright/test").Page) {
  await page.evaluate(
    () =>
      new Promise<void>((ok, fail) => {
        const r = indexedDB.open("client-tracker");
        r.onerror = () => fail(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction(["clients", "trips", "meta"], "readwrite");
          tx.oncomplete = () => (r.result.close(), ok());
          tx.onerror = () => fail(tx.error);
        };
      }),
  );
}
