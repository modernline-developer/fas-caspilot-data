import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DATA_SOURCES } from "@/lib/data-sources/registry";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "testpass123");
  await Promise.all([page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 10000 }), page.click("button[type=submit]")]);
}

const CASES = [["staff@example.test", "WORKSPACE", "Data · Sources"], ["board@example.test", "BOARD", "Public data sources"]] as const;

for (const [email, eyebrow, crumb] of CASES) {
  test(`public data sources page for ${email}`, async ({ page }) => {
    await signIn(page, email);
    await page.setViewportSize({ width: 1440, height: 900 });
    const res = await page.goto("/data-sources");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Public data sources");
    await expect(page.locator("[data-slot=page-header] p").first()).toHaveText(eyebrow);
    await expect(page.locator("[data-slot=crumbs]")).toHaveText(crumb);
    await expect(page.locator("[data-slot=source-card]")).toHaveCount(DATA_SOURCES.length);
    const sahie = page.locator("[data-source=census-sahie]");
    await expect(sahie).toContainText(/What the site is.*What they do.*How we use their data/s);
    await expect(sahie.getByRole("link", { name: /census\.gov/ })).toHaveAttribute("target", "_blank");
    await expect(page.locator("[data-source=propublica_990]")).toContainText("ProPublica Data Terms of Use");
    await page.locator("[data-slot=sources-toc] a", { hasText: "USAspending.gov" }).click();
    await expect(page).toHaveURL(/#source-usaspending$/);
    await expect(page.getByRole("link", { name: "Need score methodology" })).toHaveAttribute("href", "/methodology");
    for (const width of [375, 1024, 1440] as const) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `@ ${width}`).toBeLessThanOrEqual(width);
      expect((await new AxeBuilder({ page }).analyze()).violations, `@ ${width}`).toEqual([]);
    }
  });
}
