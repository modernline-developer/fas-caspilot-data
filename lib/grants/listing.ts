// The grant text stored on `opportunity` (description, eligibility, raw summary). Nothing is inferred.

export type GrantFact = { label: string; value: string };
export type GrantLink = { href: string; label: string };
export type GrantRead = { description: string | null; eligibility: string | null; facts: GrantFact[]; contact: string | null; link: GrantLink | null };

type Elig = { applicant_types?: unknown; applicant_eligibility_description?: unknown; description?: unknown; is_cost_sharing?: unknown; funding_categories?: unknown };

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const words = (s: string) => s.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
const http = (v: unknown): string | null => { const s = str(v); return s && /^https?:\/\//i.test(s) ? s : null; };
const list = (v: unknown): string | null => { const items = Array.isArray(v) ? v.flatMap((x) => str(x) ? [words(str(x)!)] : []) : []; return items.length ? items.join(", ") : null; };
const day = (v: unknown): string | null => { const s = str(v); return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(`${s.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null; };
const num = (v: unknown): string | null => (typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" && /^\d+$/.test(v.trim()) ? v.trim() : null);

function bag(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  const summary = o.summary && typeof o.summary === "object" ? o.summary as Record<string, unknown> : {};
  return { ...summary, ...o };
}

/** Stored listing text for the match page. The synopsis prefers the description column; eligibility prose is shown once, not repeated under the synopsis. */
export function grantRead(row: { description?: unknown; eligibility?: Elig | null; assistance_listing?: unknown; posted_date?: unknown; raw?: unknown }): GrantRead {
  const raw = bag(row.raw), el = row.eligibility ?? {};
  const description = str(row.description) ?? str(raw.summary_description);
  const eligibility = [...new Set([str(el.applicant_eligibility_description), str(el.description), str(raw.applicant_eligibility_description)].filter((t): t is string => !!t && t !== description))].join("\n\n") || null;
  const program = (Array.isArray(raw.opportunity_assistance_listings) ? raw.opportunity_assistance_listings : []).flatMap((x) => x && typeof x === "object" ? [str((x as Record<string, unknown>).program_title)] : []).find((t): t is string => !!t) ?? null;
  const aln = str(row.assistance_listing);
  const share = typeof el.is_cost_sharing === "boolean" ? el.is_cost_sharing : typeof raw.is_cost_sharing === "boolean" ? raw.is_cost_sharing : null;
  const href = http(raw.additional_info_url) ?? http(raw.url);
  const bare = href ? null : str(raw.additional_info_url) ?? str(raw.url);
  const pairs: [string, string | null][] = [
    ["Who may apply", list(el.applicant_types ?? raw.applicant_types)],
    ["Pays for", list(el.funding_categories ?? raw.funding_categories)],
    ["Cost sharing", share === null ? null : share ? "Required" : "Not required"],
    ["Assistance listing", aln ? (program ? `${aln} · ${program}` : aln) : program],
    ["Posted", day(row.posted_date) ?? day(raw.post_date) ?? day(raw.posted_date)],
    ["Opportunity number", str(raw.opportunity_number)],
    ["Status", str(raw.opportunity_status) ? words(str(raw.opportunity_status)!) : null],
    ["Category", str(raw.category) ? words(str(raw.category)!) : null],
    ["Funding instrument", list(raw.funding_instruments ?? raw.funding_instrument)],
    ["Awards expected", num(raw.expected_number_of_awards)],
    ["More information", bare],
  ];
  const facts = pairs.flatMap(([label, value]) => (value ? [{ label, value }] : []));
  const contact = [str(raw.agency_contact_description), str(raw.agency_email_address)].filter((t): t is string => !!t).join("\n") || null;
  return { description, eligibility, facts, contact, link: href ? { href, label: str(raw.additional_info_url_description) ?? "More about this grant" } : null };
}
