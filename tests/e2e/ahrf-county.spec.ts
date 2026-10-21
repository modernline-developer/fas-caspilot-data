import { expect, test, type Page } from "@playwright/test";

const COUNTY = "/need-map?county=49035";
const NOTE = "AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.";
const FLAG = "AHRF and need score v2 mismatch";
// Values are checked by shape, not exact seed numbers, so this passes on the local seed and on real AHRF data.
const VALUE = /^\s*(\d[\d,.]*|<11(suppressed, fewer than 11)?|Not published)\s*$/;
const HPSA = /None|Part|Whole|Not published/;
const PASSWORD = process.env.E2E_PASSWORD ?? "testpass123";
const CITE = "Health Resources and Services Administration. (2026). Area Health Resources Files [Data set].";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await Promise.all([page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 10000 }), page.click("button[type=submit]")]);
}

test("signed out need map has no AHRF counts or mismatch flag", async ({ page }) => {
  await page.goto(COUNTY);
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator("body")).not.toContainText(FLAG);
  await expect(page.locator("body")).not.toContainText(NOTE);
  await expect(page.locator("[data-kind=count]")).toHaveCount(0);
});

test("board sees rates and the citation; staff also sees counts and the CMHC note, with no mismatch row", async ({ page }) => {
  await signIn(page, "board@example.test");
  await page.goto(COUNTY);
  const panel = page.locator("[data-slot=ahrf-panel]");
  await expect(panel.locator("h3")).toHaveText(["Mental health access", "Workforce and clinics per 10,000", "Family needs", "Context"]);
  await expect(panel.locator("[data-kind=count]")).toHaveCount(0);
  await expect(panel).not.toContainText(FLAG);
  await expect(panel).not.toContainText(NOTE);
  for (const code of ["pa_npi_24", "aprn_npi_24", "hhld_ssi_23"]) await expect(panel.locator(`[data-code=${code}] dd`).first()).toHaveText(VALUE);
  await expect(panel.locator("[data-code=hpsa_mentl_hlth_25]")).toContainText(HPSA);
  for (const section of await panel.locator("[data-slot=ahrf-section]").all()) {
    const cite = section.locator("[data-slot=hrsa-citation]");
    await expect(cite).toContainText(CITE);
    await expect(cite.locator("a")).toHaveAttribute("href", "https://data.hrsa.gov/data/download?data=AHRF");
    await expect(cite).toContainText(/Original sources: .+/);
    await expect(cite).toContainText("Not endorsed by HRSA/HHS.");
    await expect(cite).toHaveAttribute("data-logo", "omitted");
  }
  await page.context().clearCookies();
  await signIn(page, "staff@example.test");
  await page.goto(COUNTY);
  const staff = page.locator("[data-section=staff]");
  await expect(staff.locator("[data-code=mismatch]")).toHaveCount(0);
  await expect(staff).not.toContainText(FLAG);
  await expect(staff.locator("[data-kind=count]").first()).toBeVisible();
  for (const code of ["comn_mentl_hlth_ctr_24", "np_npi_24", "aprn_npi_24"]) await expect(staff.locator(`[data-code=${code}] dd`).first()).toHaveText(VALUE);
  await expect(staff).toContainText(NOTE);
  await expect(staff).not.toContainText(/no CMHCs/i);
  await expect(page.locator("[data-slot=ahrf-panel] [data-slot=hrsa-citation]")).toHaveCount(5);
});
