import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** DS-10a/b staff and admin home: dated greeting, one sentence, three explained KPI cards, the "Needs you" list, public sources in words beside the quick links. */
test.setTimeout(120_000);
/** Falls back to the local seed password (supabase/seed.sql); set E2E_PASSWORD for other targets (same as PR #507). */
const PASSWORD = process.env.E2E_PASSWORD ?? "testpass123";
async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await Promise.all([page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 10000 }), page.click("button[type=submit]")]);
}
const axe = (page: Page) => new AxeBuilder({ page }).analyze().then((r) => r.violations.filter((v) => v.impact === "serious" || v.impact === "critical"));
const WEEKDAY = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}$/i;

for (const [email, path, primary, heading] of [["staff@example.test", "/staff", "Start Application", "What do you need to do?"], ["admin@example.test", "/admin", "Open team dashboard", "Where to look"]] as const) {
  test(`${path}: dated eyebrow, greeting, summary sentence, three KPI cards with explain cards and chips, sources two-up (DS-10a)`, async ({ page }) => {
    await signIn(page, email);
    for (const width of [375, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      // AC1: eyebrow is weekday + date; the H1 greets by time of day; the seed has no full name, so no name follows.
      await expect(page.locator("[data-slot=page-header] p").first()).toHaveText(WEEKDAY);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|afternoon|evening)$/);
      await expect(page.locator("[data-slot=page-header]").getByRole("link", { name: primary })).toBeVisible();
      // AC2: one sentence in words, never an example number from the artboard. With no FAS applications (fas-dev after the
      // synthetic cleanup) it is the not-started sentence; with seed or real data it is one of the data sentences.
      await expect(page.locator("[data-slot=home-summary]")).toHaveText(/^(Families|Too few families|No first sessions|This quarter's numbers|No applications yet\. FAS applications haven't started\.$)/);
      // AC3 + AC4: three cards; every state is named; the hatch only with a footer n between 1 and 10.
      const tiles = page.locator("[data-slot=home-tile]");
      await expect(tiles).toHaveCount(3);
      expect(await tiles.evaluateAll((els) => els.map((e) => e.getAttribute("data-metric")))).toEqual(["m1", "m2", "m4"]);
      // 'not-started' is valid only when the summary is the not-started sentence (no FAS applications yet).
      const notStarted = (await page.locator("[data-slot=home-summary]").textContent())?.trim() === "No applications yet. FAS applications haven't started.";
      for (const t of await tiles.all()) {
        await expect(t).toHaveAttribute("data-state", notStarted ? /^(value|suppressed|no-data|not-started|not-available|error)$/ : /^(value|suppressed|no-data|not-available|error)$/);
        await expect(t.locator("h2 [data-slot=explain-trigger]")).toHaveText(/.+/);
        const state = await t.getAttribute("data-state");
        if (state === "suppressed") await expect(t.locator("[data-slot=source-footer]")).toHaveText(/n < 11 ·/);
        if (state === "value") await expect(t.locator("[data-slot=source-footer]")).toContainText(/FAS records · .* · n (= \d+|< 11) · (as of |date not available yet)/);
        if (state === "no-data") await expect(t).toContainText(/No closed cases this quarter|Not enough closed episodes/);
        await expect(t.locator("[data-slot=suppressed]")).toHaveCount(state === "suppressed" ? 1 : 0);
      }
      // AC3: a chip is a glyph plus words and its hint reads the same on hover and on focus.
      const chip = page.locator("[data-slot=direction] [data-slot=hint-trigger]").first();
      if (await chip.count()) {
        await expect(chip).toHaveText(/^[↓↑→] (Better · |Worse · |Same as last quarter)/);
        await chip.hover();
        const hovered = await page.locator("[data-slot=tooltip-content]").first().textContent();
        await page.mouse.move(0, 0);
        await chip.focus();
        await expect(page.locator("[data-slot=tooltip-content]").first()).toHaveText(hovered ?? "");
        expect(hovered).toMatch(/\(Q[1-4]\)\. (Lower|Higher) is better for this number\.$/);
        await page.keyboard.press("Escape");
      }
      // DS-10b AC1: "Needs you" lists only stored items (badge with a hint, title, sub-line, one link) or says nothing needs you; never a bare count or a 0.
      const todo = page.locator("[data-slot=needs-you]");
      await expect(todo.getByRole("heading", { level: 2 })).toHaveText(/^Needs you( · \d+ items?)?$/);
      await expect(todo).toHaveAttribute("data-state", /^(items|empty)$/);
      const rows = todo.locator("[data-slot=todo-row]");
      if ((await todo.getAttribute("data-state")) === "empty") await expect(todo).toContainText("Nothing needs you this week");
      else expect(await rows.count()).toBeGreaterThan(0);
      for (const row of await rows.all()) {
        await expect(row).toHaveAttribute("data-kind", /^(upload|deadline|reason)$/);
        await expect(row.locator("[data-slot=hint-trigger] [data-slot=badge]")).toHaveText(/^(Fix rows|Unfinished|Due (today|tomorrow|in \d+ days)|Missing)$/);
        await expect(row.locator("p").first()).not.toHaveText(/\b0 (rows|families)\b/);
        await expect(row.getByRole("link")).toHaveCount(1);
      }
      // DS-10b AC3: at 375 the summary sentence comes before the two action buttons, as on the artboard.
      expect(await page.locator("[data-slot=page-header]").evaluate((h) => {
        const summary = h.querySelector("[data-slot=home-summary]"), actions = h.querySelector("[data-slot=actions]");
        return summary && actions ? Boolean(summary.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING) : false;
      }), `summary before actions @ ${width}`).toBe(true);
      // AC5 + DS-10b AC2: public sources in words (never a registry code), the vintage column in words with a hint, a status word per row, then the freshness link.
      const sources = page.locator("[data-slot=public-sources]");
      await expect(sources.getByRole("heading", { level: 2 })).toHaveText("Public sources");
      for (const row of await sources.locator("li").all()) {
        await expect(row.locator("span").first()).not.toHaveText(/^[a-z0-9]+[-_][a-z0-9_-]+$/);
        await expect(row.locator("[data-slot=vintage] [data-slot=hint-trigger]")).toHaveText(/^(Latest .+|No load yet)$/);
        await expect(row.locator("[data-slot=badge]")).toHaveText(/Current|Stale|Failed|Not published/);
      }
      await expect(sources.getByRole("link", { name: "Open data freshness" })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
      // AC6: no overflow, 44 px controls below 1024, axe clean.
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `scroll @ ${width}`).toBe(width);
      if (width < 1024) {
        const small = await page.locator("#main").evaluate((main) => [...main.querySelectorAll("a, button")].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44)).length);
        expect(small, `controls under 44px @ ${width}`).toBe(0);
      }
      expect(await axe(page), `axe @ ${width}`).toEqual([]);
    }
  });
}

// other@example.test exists only in supabase/seed.sql. Run this test only against the local seed (PLAYWRIGHT_BASE_URL unset)
// or when E2E_SEED_USERS=1 says the target has the seed users; hosted previews skip it.
const SEED_USERS = !process.env.PLAYWRIGHT_BASE_URL || process.env.E2E_SEED_USERS === "1";
test("staff home shows not-started cards when the org has no application or episode rows in the period", async ({ page }) => {
  test.skip(!SEED_USERS, "other@example.test is a seed-only user; set E2E_SEED_USERS=1 if the target has it");
  await signIn(page, "other@example.test");
  expect((await page.goto("/staff"))?.status()).toBe(200);
  await expect(page.locator("[data-slot=home-summary]")).toHaveText("No applications yet. FAS applications haven't started.");
  const tiles = page.locator("[data-slot=home-tile]");
  await expect(tiles).toHaveCount(3);
  for (const tile of await tiles.all()) {
    await expect(tile).toHaveAttribute("data-state", "not-started");
    await expect(tile.locator("h2")).toHaveText(/.+/);
    await expect(tile.locator("[data-slot=kpi-value]")).toHaveText("—");
    await expect(tile.locator("[data-slot=kpi-value]")).not.toHaveText(/\d/);
    await expect(tile).toContainText("No applications yet. FAS applications haven't started.");
    await expect(tile.locator("[data-slot=direction], [data-slot=sparkline], [data-slot=source-footer]")).toHaveCount(0);
  }
});
