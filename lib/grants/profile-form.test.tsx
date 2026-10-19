import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrgProfileForm } from "@/components/grants/OrgProfileForm";
import { isRouteAllowed } from "@/lib/auth/role-guards";
import { profileFromOrgRow } from "./profile";
import { LIST_MAX, parseProfileForm, PROFILE_KEYS } from "./profile-form";

// Synthetic values only; the real FAS facts are entered by George in the app. The merge itself is SQL (tests/db/org-settings.test.ts).
const UT = ["49035", "49049", "49011"];
const form = (fields: Record<string, string | string[]>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) f.append(k, x); return f; };
const full = { is_501c3: "yes", sam_status: "expired", has_audited_financials: "no", years_operating: "0", annual_budget_usd: "$250,000", program_themes: "Family therapy\n\n family   therapy \nCourt-involved families", populations_served: "Low-income families", county: ["49049", "49035"] };
const text = (m: string) => m.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const row = (settings: Record<string, unknown>) => profileFromOrgRow({ name: "Synthetic org", ein: null, uei: null, state: "UT", settings });

describe("org profile form", () => {
  it("turns a full form into a patch of exactly the profile keys, trimming and de-duplicating lists; eligibility reads 0 years and no audit as facts", () => {
    const r = parseProfileForm(form(full), UT);
    expect(r).toEqual({ ok: true, patch: { is_501c3: true, sam_status: "expired", has_audited_financials: false, years_operating: 0, annual_budget_usd: 250000,
      program_themes: ["Family therapy", "Court-involved families"], populations_served: ["Low-income families"], service_counties: ["49035", "49049"] } });
    expect(Object.keys(r.ok ? r.patch : {}).sort()).toEqual([...PROFILE_KEYS].sort());
    const p = row({ other: 1, ...(r.ok ? r.patch : {}) });
    expect([p.years_operating, p.has_audited_financials, p.sam_status, p.annual_budget_usd]).toEqual([0, false, "expired", 250000]);
  });

  it("Not sure and empty fields become null, so the fact reads as unknown", () => {
    const r = parseProfileForm(form({ is_501c3: "unknown", sam_status: "unknown", has_audited_financials: "unknown", years_operating: "", annual_budget_usd: " ", program_themes: "\n", populations_served: "" }), UT);
    expect(r.ok && Object.values(r.patch).every((v) => v === null)).toBe(true);
  });

  it.each([
    [{ years_operating: "2.5" }, "Years operating"], [{ years_operating: "-1" }, "Years operating"], [{ years_operating: "201" }, "Years operating"], [{ annual_budget_usd: "lots" }, "Annual budget"],
    [{ is_501c3: "maybe" }, "501(c)(3)"], [{ sam_status: "pending" }, "SAM.gov"], [{ county: ["49035", "06037"] }, "Service counties"], [{ program_themes: "x".repeat(81) }, "80 characters"],
    [{ program_themes: Array.from({ length: LIST_MAX + 1 }, (_, i) => `theme ${i}`).join("\n") }, `at most ${LIST_MAX}`], [{ populations_served: "call 801-555-0100" }, "phone number"],
  ])("refuses bad input with a plain message (%#)", (bad, words) => {
    const r = parseProfileForm(form({ ...full, ...bad }), UT);
    expect(r.ok ? "" : r.message).toMatch(new RegExp(`^Not saved\\. .*${words.replace(/[()]/g, "\\$&")}`));
  });

  it("admin and staff may open the page; a board viewer may not", () => {
    expect(["admin", "staff", "board_viewer"].map((r) => isRouteAllowed("/staff/grants/profile", r as "admin"))).toEqual([true, true, false]);
  });

  it("renders the stored facts with plain labels, Not sure choices and the county shortcut", () => {
    const html = renderToStaticMarkup(<OrgProfileForm profile={row({ years_operating: 0, has_audited_financials: false, service_counties: ["49049"] })} counties={[{ fips: "49011", name: "Davis" }, { fips: "49049", name: "Utah" }]} />);
    for (const words of ["501(c)(3) tax-exempt status", "SAM.gov registration", "0 for a new organization", "Choose all 2 Utah counties", "1 of 2 chosen", "Save profile"]) expect(text(html)).toContain(words);
    for (const re of [/name="years_operating" value="0"/, /name="has_audited_financials" checked="" value="no"/, /name="county" checked="" value="49049"/, /name="county" value="49011"/]) expect(html).toMatch(re);
    expect([(html.match(/>Not sure</g) ?? []).length, /\b(null|undefined|NaN|FIPS)\b/.test(text(html))]).toEqual([3, false]);
  });
});
