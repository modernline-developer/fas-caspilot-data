import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// FAS profile page (Refs F-503), synthetic seed org. Board access is covered by the route-guard unit test; the spec resets what it saves.
test("staff saves 0 years and no audit, sees them after reload; axe clean, no overflow at 375", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", "staff@example.test");
  await page.fill("#password", "testpass123");
  await Promise.all([page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 10000 }), page.click("button[type=submit]")]);
  await page.setViewportSize({ width: 375, height: 812 });
  expect((await page.goto("/staff/grants/profile"))?.status()).toBe(200);
  await expect(page.locator("[data-slot=section-tabs] a[aria-current=page]")).toHaveText("FAS profile");
  expect((await new AxeBuilder({ page }).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  const audit = (label: string) => page.getByRole("group", { name: "Audited financial statements" }).getByLabel(label, { exact: true });
  const save = async (msg: RegExp) => { await page.getByRole("button", { name: "Save profile" }).click(); await expect(page.locator("[data-slot=profile-message]")).toHaveText(msg); };
  await page.getByLabel("Years operating").fill("two");
  await save(/^Not saved\. Years operating: enter a whole number/);
  await page.getByLabel("Years operating").fill("0");
  await audit("No").check();
  await page.getByRole("button", { name: "Choose all 29 Utah counties" }).click();
  await save(/^Saved\. Grant matches use these facts the next time they are recomputed\.$/);
  await page.reload();
  await expect(page.getByLabel("Years operating")).toHaveValue("0");
  await expect(audit("No")).toBeChecked();
  await expect(page.locator("#county-hint")).toContainText("29 of 29 chosen");
  await page.getByLabel("Years operating").fill("");
  await audit("Not sure").check();
  await page.getByRole("button", { name: "Clear" }).click();
  await save(/^Saved\./);
});
