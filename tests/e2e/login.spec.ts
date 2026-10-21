import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Screenshots go to E2E_SCREENSHOT_DIR (default test-results). The password falls back to the local seed one (supabase/seed.sql); set E2E_PASSWORD for other targets.
const ART = process.env.E2E_SCREENSHOT_DIR ?? "test-results";
const PASSWORD = process.env.E2E_PASSWORD ?? "testpass123";
const WIDTHS = [375, 1024, 1440] as const;

async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => v.id);
}

async function submit(page: Page, email: string, password: string) {
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

for (const width of WIDTHS) {
  test(`login at ${width}: layout, mobile rules, axe and screenshot`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to FAS Evidence" })).toBeVisible();
    await expect(page.locator("[data-slot=login-brand] [data-slot=wordmark]")).toBeVisible();
    const m = await page.evaluate(() => {
      const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      const inputs = [...document.querySelectorAll<HTMLInputElement>("#email, #password")];
      return {
        scroll: document.documentElement.scrollWidth,
        inputFont: Math.min(...inputs.map((el) => parseFloat(getComputedStyle(el).fontSize))),
        inputH: Math.min(...inputs.map((el) => el.getBoundingClientRect().height)),
        emailLabelBottom: rect("label[for=email]").bottom,
        emailTop: rect("#email").top,
        emailWidth: rect("#email").width,
        cardWidth: rect("[data-slot=login-card]").width,
        h1Left: rect("h1").left,
        submit: rect("[data-slot=login-submit]"),
        toggle: rect("[data-slot=password-toggle]"),
        formBottom: rect("[data-slot=login-main]").bottom,
        panelTop: rect("[data-slot=login-panel]").top,
        panelLeft: rect("[data-slot=login-panel]").left,
        sampleDisplay: getComputedStyle(document.querySelector("[data-slot=login-example]")!).display,
        sampleHidden: document.querySelector("[data-slot=login-example]")!.getAttribute("aria-hidden"),
      };
    });
    expect(m.scroll).toBeLessThanOrEqual(width);
    expect(m.inputFont).toBeGreaterThanOrEqual(16);
    expect(m.inputH).toBeGreaterThanOrEqual(44);
    expect(m.emailLabelBottom).toBeLessThanOrEqual(m.emailTop);
    expect(m.emailWidth).toBeCloseTo(m.cardWidth, 0);
    expect(m.h1Left).toBeGreaterThanOrEqual(16);
    expect(m.submit.width).toBeCloseTo(m.cardWidth, 0);
    expect(m.submit.height).toBeGreaterThanOrEqual(44);
    expect(m.toggle.width).toBeGreaterThanOrEqual(44);
    expect(m.toggle.height).toBeGreaterThanOrEqual(44);
    if (width < 1024) {
      expect(m.inputH).toBeGreaterThanOrEqual(48);
      expect(m.submit.height).toBeGreaterThanOrEqual(48);
      expect(m.panelTop).toBeGreaterThanOrEqual(m.formBottom);
      expect(m.sampleDisplay).toBe("none");
    } else {
      expect(m.panelLeft).toBeGreaterThan(m.h1Left);
      expect(m.sampleDisplay).not.toBe("none");
      expect(m.sampleHidden).toBeNull();
      await expect(page.locator("[data-slot=login-sample-chip]")).toHaveText("Example");
    }
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${ART}/login-${width}.png`, fullPage: true });
  });

  test(`login at ${width}: bad password shows the generic alert and moves focus to it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    await submit(page, "staff@example.test", "wrong-password");
    const alert = page.locator("[data-slot=alert][role=alert]");
    await expect(alert).toHaveCount(1);
    await expect(alert).toContainText("Email or password is incorrect.");
    await expect(alert).toContainText("Check both and try again.");
    await expect(alert).not.toContainText(/5 attempts|15 minutes/);
    await expect(alert).not.toContainText(/invalid login credentials/i);
    await expect(alert).toBeFocused();
    // #58: semibold title with the "!" marker; the icon is decoration, the words carry the message.
    await expect(alert.locator("[data-slot=alert-marker]")).toHaveAttribute("aria-hidden", "true");
    expect(await alert.locator("[data-slot=alert-title]").evaluate((el) => getComputedStyle(el).fontWeight)).toBe("600");
    const alertBottom = await alert.evaluate((el) => el.getBoundingClientRect().bottom);
    const emailTop = await page.locator("#email").evaluate((el) => el.getBoundingClientRect().top);
    expect(alertBottom).toBeLessThanOrEqual(emailTop);
    expect(await axe(page)).toEqual([]);
    await page.screenshot({ path: `${ART}/login-${width}-error.png`, fullPage: true });
  });
}

// DS-14: the one number on the page is an example and says so on hover, focus and Enter; the badge explains the preview.
test("example card explains itself: chip and badge hints read the same on hover and focus, the footer opens the Example figure card", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  const tip = page.locator("[data-slot=tooltip-content]").first();
  const chip = page.locator("[data-slot=login-example] [data-slot=hint-trigger]");
  await chip.hover();
  await expect(tip).toHaveText("An example of how a number looks once you sign in. It is not a real figure.");
  const hovered = await tip.textContent();
  await page.mouse.move(0, 0);
  await chip.focus();
  await expect(tip).toHaveText(hovered ?? "");
  await page.keyboard.press("Escape");
  const badge = page.locator("[data-slot=login-panel] [data-slot=hint-trigger]", { hasText: "Synthetic data" });
  if (await badge.count()) {
    await badge.hover();
    await expect(tip).toHaveText("This preview runs on made-up records. No real family data is here.");
  }
  const footer = page.locator("[data-slot=login-sample-footer] [data-slot=explain-trigger]");
  await expect(footer).toHaveText("FAS records · Q3 2026 · n 64 · example");
  await footer.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Example figure" });
  await expect(dialog).toContainText("Nothing here comes from a family record.");
  for (const row of ["Value", "23 days", "Source", "FAS records (example)", "As of", "Sep 2026", "Period", "Q3 2026", "n", "64"]) await expect(dialog).toContainText(row);
  await expect(dialog).not.toContainText("hidden");
  expect(await axe(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(footer).toBeFocused();
  const numeral = await page.locator("[data-slot=login-example] strong").evaluate((el) => getComputedStyle(el).fontSize);
  expect(parseFloat(numeral)).toBeGreaterThanOrEqual(32);
});

test("Show/Hide toggles the password field with aria-pressed", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login");
  const toggle = page.locator("[data-slot=password-toggle]");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  await expect(toggle).toContainText("Hide");
});

test("success honors the redirect param", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login?redirect=%2Fboard");
  await Promise.all([page.waitForURL(/\/board$/, { timeout: 10000 }), submit(page, "admin@example.test", PASSWORD)]);
  await expect(page).toHaveURL(/\/board$/);
});

// #73 (QA on #71): ?redirect=/login must land on the role home after sign-in, with no redirect loop back to /login.
for (const [email, home] of [["staff@example.test", "/staff"], ["admin@example.test", "/admin"], ["board@example.test", "/board"]] as const) {
  test(`sign-in from /login?redirect=/login lands ${email} on ${home} without looping`, async ({ page }) => {
    const loginHits: string[] = [];
    page.on("request", (r) => { if (r.isNavigationRequest() && new URL(r.url()).pathname === "/login") loginHits.push(r.url()); });
    await page.goto("/login?redirect=/login");
    await submit(page, email, PASSWORD);
    await page.waitForURL((url) => url.pathname === home, { timeout: 15000 });
    // "load" + a visible h1, not "networkidle": hosted previews never go network-idle.
    await page.waitForLoadState("load");
    await expect(page.locator("h1").first()).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(home);
    // The first load plus at most one hop through /login on the way home; a loop would keep hitting it.
    expect(loginHits.length, loginHits.join(" ")).toBeLessThanOrEqual(2);
  });
}

test("signed in, /login?redirect=/login goes straight to the role home in one redirect (#73)", async ({ page }) => {
  await page.goto("/login");
  await submit(page, "staff@example.test", PASSWORD);
  await page.waitForURL((url) => url.pathname === "/staff", { timeout: 15000 });
  const loginHits: string[] = [];
  page.on("request", (r) => { if (r.isNavigationRequest() && new URL(r.url()).pathname === "/login") loginHits.push(r.url()); });
  for (const redirect of ["/login", "/login?redirect=%2Flogin", "/login#top"]) {
    loginHits.length = 0;
    await page.goto(`/login?redirect=${encodeURIComponent(redirect)}`);
    expect(new URL(page.url()).pathname, redirect).toBe("/staff");
    expect(loginHits.length, `${redirect}: ${loginHits.join(" ")}`).toBe(1);
  }
});

test("an auth outage or a dropped connection says sign-in is unavailable, never 'incorrect' (#85)", async ({ page }) => {
  await page.goto("/login");
  const alert = page.locator("[data-slot=alert][role=alert]");
  // The route's own 503 body, and a bare 502 from a proxy with no JSON body, read the same.
  for (const reply of [{ status: 503, body: JSON.stringify({ error: { title: "Sign-in is temporarily unavailable.", hint: "Try again in a few minutes." } }) }, { status: 502, body: "Bad gateway" }]) {
    await page.route("**/api/auth/login", (route) => route.fulfill({ ...reply, contentType: "application/json" }));
    await submit(page, "staff@example.test", PASSWORD);
    await expect(alert).toContainText("Sign-in is temporarily unavailable.");
    await expect(alert).not.toContainText("incorrect");
    await expect(alert).toBeFocused();
    await page.unroute("**/api/auth/login");
  }
  await page.route("**/api/auth/login", (route) => route.abort("connectionrefused"));
  await submit(page, "staff@example.test", PASSWORD);
  await expect(alert).toContainText("Sign-in is temporarily unavailable.");
  await expect(alert).toContainText("Try again in a few minutes.");
});
