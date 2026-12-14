import { expect, openFresh, test } from "./fixtures";

test("Safari on iPhone shows how to add the app to the Home Screen, and Not now hides it", async ({ page, errors }, info) => {
  await openFresh(page);
  const hint = page.getByRole("region", { name: "Put Client Tracker on your Home Screen" });
  if (info.project.name !== "safari-iphone") {
    await expect(hint).toHaveCount(0); // only iPhones need it
    return;
  }
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("Add to Home Screen");
  await hint.getByRole("button", { name: "Not now" }).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".page")).toBeVisible();
  await expect(hint).toHaveCount(0);
});
