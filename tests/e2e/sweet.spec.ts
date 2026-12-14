import { expect, openFresh, test } from "./fixtures";

const note = (page: import("@playwright/test").Page) => page.locator(".sweet");

test("says I love you when the app opens, and it can be closed", async ({ page, errors }) => {
  await openFresh(page);
  await expect(note(page)).toBeVisible();
  await expect(note(page)).toContainText("I love you");
  await note(page).getByRole("button", { name: "Close" }).click();
  await expect(note(page)).toBeHidden();
});

test("the love note goes away by itself and doesn't block taps", async ({ page, errors }) => {
  await openFresh(page);
  await expect(note(page)).toContainText("I love you");
  // Tapping the screen under the note still works while it shows.
  await page.getByRole("button", { name: "New trip" }).first().click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await expect(note(page)).toBeHidden({ timeout: 8000 });
});

test("reminds her to drink water every hour while the app is open, not at night", async ({ page, errors }) => {
  await page.clock.install({ time: new Date(2026, 11, 14, 10, 0) });
  await openFresh(page);
  await note(page).getByRole("button", { name: "Close" }).click();
  await expect(note(page)).toBeHidden();

  await page.clock.fastForward("59:00");
  await expect(note(page)).toBeHidden();
  await page.clock.fastForward("01:30");
  await expect(note(page)).toBeVisible();
  await expect(note(page)).toContainText("Drink some water cutie");
  await note(page).getByRole("button", { name: "Close" }).click();
  await expect(note(page)).toBeHidden();

  // Waits while a sheet is open, then shows once it closes.
  await page.clock.fastForward("58:00");
  await page.getByRole("button", { name: "New trip" }).first().click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.clock.fastForward("03:00");
  await expect(note(page)).toBeHidden();
  await page.locator("dialog[open]").getByRole("button", { name: "Cancel" }).click();
  await page.clock.fastForward("00:02");
  await expect(note(page)).toContainText("Drink some water cutie");
  await note(page).getByRole("button", { name: "Close" }).click();

  // Night: 23:00 and later stays quiet.
  await page.clock.setSystemTime(new Date(2026, 11, 14, 23, 5));
  await page.clock.fastForward("02:00");
  await expect(note(page)).toBeHidden();
});
