import { expect, test, type Page } from "@playwright/test";

const COUNTY = "/need-map?county=49035";
const NOTE = "AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.";
const FLAG = "AHRF and need score v2 mismatch";
const CITE = "Health Resources and Services Administration. (2026). Area Health Resources Files [Data set].";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "testpass123");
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
  await expect(panel.locator("[data-code=pa_npi_24]")).toContainText("0");
  await expect(panel.locator("[data-code=aprn_npi_24]")).toContainText("<11");
  await expect(panel.locator("[data-code=hhld_ssi_23]")).toContainText("Not published");
  await expect(panel.locator("[data-code=hpsa_mentl_hlth_25]")).toContainText("Whole");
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
  await expect(staff.locator("[data-code=comn_mentl_hlth_ctr_24]")).toContainText("0");
  await expect(staff.locator("[data-code=np_npi_24]")).toContainText("20");
  await expect(staff.locator("[data-code=aprn_npi_24]")).toContainText("<11");
  await expect(staff).toContainText(NOTE);
  await expect(staff).not.toContainText(/no CMHCs/i);
  await expect(page.locator("[data-slot=ahrf-panel] [data-slot=hrsa-citation]")).toHaveCount(5);
});
