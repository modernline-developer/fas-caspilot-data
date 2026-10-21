import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { WEAK_PASSWORD_ERROR } from "../../lib/auth/set-password";

// Real local Supabase: an admin-generated invite link (no email is sent) becomes the cookie session at /auth/confirm.
try { process.loadEnvFile(".env.local"); } catch { /* CI writes .env.local; locally the shell may export the same vars */ }
const client = (key: string) => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env[key]!, { auth: { persistSession: false } });
const STRONG = "Synthetic-Pass-2026";
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const invited: string[] = [];
test.afterAll(async () => { for (const id of invited) await client("SUPABASE_SERVICE_ROLE_KEY").auth.admin.deleteUser(id); });

async function openInvite(page: Page): Promise<string> {
  const email = `invite-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const { data, error } = await client("SUPABASE_SERVICE_ROLE_KEY").auth.admin.generateLink({ type: "invite", email });
  expect(error).toBeNull();
  invited.push(data.user!.id);
  await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}&type=invite`);
  await expect(page).toHaveURL(/\/set-password$/);
  return email;
}

async function expectExpiredNotice(page: Page) {
  await expect(page).toHaveURL(/\/set-password\?error=link$/);
  await expect(page.locator("[data-reason=expired-link]")).toContainText("This link has expired or was already used.");
  await expect(page.locator("#new-password")).toHaveCount(0);
  // DS-27: the only action here is a 44 px tap target.
  expect((await page.getByRole("link", { name: "Go to sign in" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
}

test("invite link: live checklist, axe, and the new password works", async ({ page }) => {
  const email = await openInvite(page);
  const rules = page.locator("[data-slot=password-checklist] li");
  await expect(rules.filter({ hasText: "not yet" })).toHaveCount(5);
  await page.fill("#new-password", "abcdefghijk");
  await expect(page.locator("[data-rule=lowercase]")).toHaveAttribute("data-met", "true");
  await expect(page.locator("[data-rule=length]")).toContainText("not yet");
  await expect(page.locator("[data-slot=password-checklist-status]")).toHaveText("1 of 5 password requirements met.");
  await page.fill("#new-password", STRONG);
  await expect(rules.filter({ hasText: "done" })).toHaveCount(5);
  expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).not.toHaveURL(/\/set-password/);
  expect((await client("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY").auth.signInWithPassword({ email, password: STRONG })).error).toBeNull();
});

test("weak password: a plain message, and focus returns to it on every try (DS-27), from the page or the server", async ({ page }) => {
  await openInvite(page);
  const save = page.getByRole("button", { name: "Save password" });
  const alert = page.getByRole("alert").filter({ hasText: "Choose a stronger password." });
  await page.fill("#new-password", "weak");
  for (let i = 0; i < 2; i++) { await save.focus(); await save.click(); await expect(alert).toBeFocused(); }
  await page.route("**/api/auth/set-password", (route) => route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: WEAK_PASSWORD_ERROR }) }));
  await page.fill("#new-password", STRONG);
  await save.click();
  await expect(alert).toBeFocused();
});

test("no session, a bad link or a password sign-in gets the expired notice, never the form or the API", async ({ page }) => {
  for (const path of ["/set-password", "/auth/confirm?token_hash=not-a-real-token&type=invite"]) { await page.goto(path); await expectExpiredNotice(page); }
  expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.goto("/login"); await page.fill("#email", "staff@example.test"); await page.fill("#password", "testpass123");
  await Promise.all([page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 10000 }), page.click("button[type=submit]")]);
  await page.goto("/set-password");
  await expectExpiredNotice(page);
  expect((await page.request.post("/api/auth/set-password", { data: { password: STRONG } })).status()).toBe(401);
});

