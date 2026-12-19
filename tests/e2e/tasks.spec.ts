// Tasks tab, start/pause, the unfinished-task reminder, task editing and the numbers.
import type { Page } from "@playwright/test";
import { expect, saved, seed, tab, test } from "./fixtures";

/** Changes the saved trips directly, then reloads (used to set up done tasks from past days). */
async function editTasks(page: Page, edits: Record<string, Record<string, unknown>>) {
  await page.evaluate(async (edits) => {
    const db: IDBDatabase = await new Promise((ok) => {
      const r = indexedDB.open("client-tracker");
      r.onsuccess = () => ok(r.result);
    });
    const store = db.transaction("trips", "readwrite").objectStore("trips");
    const trips: { tasks: { id: string }[] }[] = await new Promise((ok) => {
      const r = store.getAll();
      r.onsuccess = () => ok(r.result);
    });
    const tx = db.transaction("trips", "readwrite");
    for (const t of trips) {
      for (const k of t.tasks) Object.assign(k, edits[k.id] ?? {});
      tx.objectStore("trips").put(t);
    }
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, edits);
  await page.reload();
  await expect(page.locator(".page")).toBeVisible();
}

const quiet = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("ct-prefs", JSON.stringify({ love: false, water: false, nudgeHours: 2, from: 8, until: 22 })));

test("the Tasks tab lists tasks from every trip, and start and pause stick", async ({ page, errors }) => {
  await quiet(page);
  await seed(page);
  await tab(page, "Tasks").click();
  await expect(page.locator(".large-title")).toHaveText("Tasks");
  await expect(page.getByRole("button", { name: "Edit task: Send new flight times" })).toBeVisible();
  await expect(page.locator(".section", { hasText: "Overdue" }).getByText("Send new flight times")).toBeVisible();

  await page.getByRole("button", { name: "Start: Book airport transfer" }).click();
  const inProgress = page.locator(".section", { hasText: "In progress" });
  await expect(inProgress.getByText("Book airport transfer")).toBeVisible();
  await expect(inProgress.getByText(/Started 1 min ago/)).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(page.locator(".section", { hasText: "In progress" }).getByText("Book airport transfer")).toBeVisible();

  await page.getByRole("button", { name: "Pause: Book airport transfer" }).click();
  await expect(page.locator(".section", { hasText: "In progress" })).toHaveCount(0);
  await expect(page.getByText(/Paused · 1 min so far/)).toBeVisible();

  // The trip screen shows the same task with the same controls.
  await page.getByRole("button", { name: "Edit task: Book airport transfer" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Open trip" }).click();
  await expect(page.locator(".large-title")).toHaveText("Lisbon & Algarve");
  await expect(page.getByRole("button", { name: "Start: Book airport transfer" })).toBeVisible();
});

test("a task left unfinished is brought back on Today and in a note, and can be snoozed", async ({ page, errors }) => {
  await page.clock.install({ time: new Date(2026, 11, 14, 10, 0) });
  await quiet(page);
  await seed(page);
  await tab(page, "Tasks").click();
  await page.getByRole("button", { name: "Start: Book airport transfer" }).click();
  await saved(page);
  await tab(page, "Today").click();
  await expect(page.getByText("Started, not finished")).toHaveCount(0);

  await page.clock.fastForward("02:01:00");
  await expect(page.getByText("Started, not finished")).toBeVisible();
  await expect(page.locator(".sweet")).toContainText("Still working on “Book airport transfer”?");
  await expect(page.locator(".tabbar .badge")).toBeVisible();

  // Snooze it for an hour: it leaves Today, and comes back after the hour.
  await page.getByRole("button", { name: "Snooze 1 hour: Book airport transfer" }).click();
  await expect(page.getByText("Started, not finished")).toHaveCount(0);
  await page.clock.fastForward("01:01:00");
  await expect(page.getByText("Started, not finished")).toBeVisible();

  // Turned off in More, it goes away.
  await tab(page, "More").click();
  await page.getByRole("checkbox", { name: /Unfinished tasks/ }).uncheck();
  await tab(page, "Today").click();
  await expect(page.getByText("Started, not finished")).toHaveCount(0);
});

test("a task can be edited, added from the Tasks tab and deleted with undo", async ({ page, errors }) => {
  await quiet(page);
  await seed(page);
  await tab(page, "Tasks").click();
  await page.getByRole("button", { name: "Edit task: Book airport transfer" }).click();
  const sheet = page.locator("dialog[open]");
  await sheet.getByRole("textbox", { name: "Task" }).fill("Book airport transfer for 2");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit task: Book airport transfer for 2" })).toBeVisible();

  await page.getByRole("button", { name: "New task" }).click();
  const add = page.locator("dialog[open]");
  await add.getByPlaceholder("What needs doing").fill("Send cruise brochure");
  await add.getByRole("combobox", { name: "Trip" }).selectOption({ label: "Mehmet Yılmaz · Norway fjords cruise" });
  await add.getByRole("checkbox", { name: "Start it now" }).check();
  await add.getByRole("button", { name: "Add" }).click();
  await expect(page.locator(".section", { hasText: "In progress" }).getByText("Send cruise brochure")).toBeVisible();
  await expect(page.getByText("Mehmet Yılmaz · Norway fjords cruise").first()).toBeVisible();

  await page.getByRole("button", { name: "Edit task: Send cruise brochure" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Delete task" }).click();
  await expect(page.getByText("Send cruise brochure")).toHaveCount(0);
  await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Edit task: Send cruise brochure" })).toBeVisible();
});

test("the numbers count tasks done this week and the streak", async ({ page, errors }) => {
  await page.clock.install({ time: new Date(2026, 11, 14, 18, 0) });
  await quiet(page);
  await seed(page);
  const doneOn = (d: number) => ({ done: true, doneAt: new Date(2026, 11, d, 15).toISOString() });
  await editTasks(page, { "k1-lisbon-0001": doneOn(14), "k2-lisbon-0002": doneOn(13), "k3-lisbon-0003": doneOn(5) });
  await tab(page, "Tasks").click();
  const stat = (label: string) => page.locator(".stat", { hasText: label });
  await expect(stat("Done this week").locator(".stat-num")).toHaveText("2");
  await expect(stat("Done this week")).toContainText("1 more than last week");
  await expect(stat("Done today").locator(".stat-num")).toHaveText("1");
  await expect(stat("Done today")).toContainText("2 days in a row");
  await expect(page.getByRole("listitem", { name: /: 1 done$/ })).toHaveCount(2);
  await page.getByRole("radio", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Edit task: Send new flight times" })).toBeVisible();
});

test("a task with a due date can be added to Calendar as a file with an alert", async ({ page, errors }) => {
  await quiet(page);
  await seed(page);
  await tab(page, "Tasks").click();
  await page.getByRole("button", { name: "Edit task: Book airport transfer" }).click();
  const sheet = page.locator("dialog[open]");
  const [download] = await Promise.all([page.waitForEvent("download"), sheet.getByRole("button", { name: /Add alert to Calendar/ }).click()]);
  expect(download.suggestedFilename()).toBe("task.ics");
  const text = await (await import("node:fs/promises")).readFile(await download.path(), "utf8");
  expect(text).toContain("SUMMARY:Book airport transfer");
  expect(text).toContain("BEGIN:VALARM");
});

test("the love and water notes can be turned off in More", async ({ page, errors }) => {
  await seed(page);
  await expect(page.locator(".sweet")).toContainText("I love you");
  await page.locator(".sweet").getByRole("button", { name: "Close" }).click();
  await tab(page, "More").click();
  await page.getByRole("checkbox", { name: /I love you/ }).uncheck();
  await page.getByRole("checkbox", { name: /Drink water/ }).uncheck();
  await page.reload();
  await expect(page.locator(".page")).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator(".sweet")).not.toContainText("I love you");
  await expect(page.getByRole("checkbox", { name: /I love you/ })).not.toBeChecked();
});
