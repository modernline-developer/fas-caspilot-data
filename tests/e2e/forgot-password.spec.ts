import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { INVALID_EMAIL_ERROR } from "../../lib/auth/forgot-password";

// Real local Supabase and its Mailpit inbox (config.toml [local_smtp], port 54324): the reset email is really sent and read back.
try { process.loadEnvFile(".env.local"); } catch { /* CI writes .env.local; locally the shell may export the same vars */ }
const client = (key: string) => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env[key]!, { auth: { persistSession: false } });
const MAILPIT = "http://127.0.0.1:54324/api/v1";
const OLD = "Synthetic-Old-2026!";
const NEW = "Synthetic-New-2026?";
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const created: string[] = [];
test.afterAll(async () => { for (const id of created) await client("SUPABASE_SERVICE_ROLE_KEY").auth.admin.deleteUser(id); });

async function resetLink(email: string): Promise<string> {
  let html = "";
  await expect.poll(async () => {
    const found = (await (await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()) as { messages?: { ID: string }[] };
    if (found.messages?.[0]) html = ((await (await fetch(`${MAILPIT}/message/${found.messages[0].ID}`)).json()) as { HTML: string }).HTML;
    return html;
  }, { timeout: 15000 }).not.toBe("");
  const href = /href="([^"]+)"/.exec(html)![1].replaceAll("&amp;", "&");
  const url = new URL(href);
  return url.pathname + url.search;
}

test("login links to the reset page; it is axe clean and refuses a malformed email", async ({ page }) => {
  await page.goto("/login");
  const forgot = page.getByRole("link", { name: "Forgot password?" });
  expect((await forgot.boundingBox())!.height).toBeGreaterThanOrEqual(44); // DS-27 tap target
  await forgot.click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reset your password");
  expect((await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.fill("#email", "not-an-email");
  const send = page.getByRole("button", { name: "Email me a reset link" });
  for (let i = 0; i < 2; i++) { await send.focus(); await send.click(); await expect(page.getByRole("alert").filter({ hasText: INVALID_EMAIL_ERROR.title })).toBeFocused(); }
});

test("an unknown email gets the same answer as a real one", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.fill("#email", `nobody-${Date.now()}@example.test`);
  await page.getByRole("button", { name: "Email me a reset link" }).click();
  await expect(page.locator("[data-reason=reset-sent]")).toContainText("If an account uses that email, a reset link is on its way.");
});

test("the emailed link opens Set your password and the new password signs in", async ({ page }) => {
  const email = `reset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
  const { data, error } = await client("SUPABASE_SERVICE_ROLE_KEY").auth.admin.createUser({ email, password: OLD, email_confirm: true, app_metadata: { role: "staff" } });
  expect(error).toBeNull();
  created.push(data.user!.id);
  await page.goto("/forgot-password");
  await page.fill("#email", email);
  await page.getByRole("button", { name: "Email me a reset link" }).click();
  await expect(page.locator("[data-reason=reset-sent]")).toBeFocused();
  const link = await resetLink(email);
  expect(link).toMatch(/^\/auth\/confirm\?token_hash=[^&]+&type=recovery$/);
  await page.goto(link);
  await expect(page).toHaveURL(/\/set-password$/);
  await page.fill("#new-password", NEW);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/\/staff/);
  const anon = client("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  expect((await anon.auth.signInWithPassword({ email, password: NEW })).error).toBeNull();
  expect((await anon.auth.signInWithPassword({ email, password: OLD })).error).not.toBeNull();
});
