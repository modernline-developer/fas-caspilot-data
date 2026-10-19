// Org profile page (Refs F-503): turn the form into an `org.settings` patch. Pure; the server action and the DB function both refuse anything else.
// A null value means "not sure": org_settings_save removes that key, so profileFromOrgRow reads it as 'unknown'.
import { checkKnowledgeText } from '@/lib/knowledge/guard';

export const PROFILE_KEYS = ['is_501c3', 'sam_status', 'has_audited_financials', 'years_operating', 'annual_budget_usd', 'program_themes', 'populations_served', 'service_counties'] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];
export type ProfilePatch = Record<ProfileKey, boolean | number | string | string[] | null>;
export type ParseResult = { ok: true; patch: ProfilePatch } | { ok: false; message: string };

export const SAVED = 'Saved. Grant matches use these facts the next time they are recomputed.';
export const LIST_MAX = 30, ITEM_MAX = 80;
const YEARS_MAX = 200, BUDGET_MAX = 1_000_000_000;

type Err = { err: string };
const err = (m: string): Err => ({ err: m });
const isErr = (v: unknown): v is Err => typeof v === 'object' && v !== null && 'err' in v;
const yesNo = (v: string, label: string) => (v === 'yes' ? true : v === 'no' ? false : v === 'unknown' ? null : err(`${label}: choose Yes, No or Not sure.`));

/** '' is "not sure". Accepts "600,000" and "$600000"; whole numbers only. */
function whole(raw: string, label: string, max: number): number | null | Err {
  const v = raw.replace(/[$,\s]/g, '');
  if (!v) return null;
  if (!/^\d+$/.test(v) || Number(v) > max) return err(`${label}: enter a whole number from 0 to ${max.toLocaleString('en-US')}, or leave it empty.`);
  return Number(v);
}

/** One item per line; blank lines and repeats (any case) dropped. An empty list is "not sure". */
function lines(raw: string, label: string): string[] | null | Err {
  const seen = new Set<string>(), out: string[] = [];
  for (const item of raw.split(/\r?\n/).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
    if (item.length > ITEM_MAX) return err(`${label}: each line must be ${ITEM_MAX} characters or fewer.`);
    const guard = checkKnowledgeText(item);
    if (!guard.ok) return err(`${label}: ${guard.message.replace(/^Not saved: /, '')}`);
    if (!seen.has(item.toLowerCase())) { seen.add(item.toLowerCase()); out.push(item); }
  }
  if (out.length > LIST_MAX) return err(`${label}: at most ${LIST_MAX} lines.`);
  return out.length ? out : null;
}

/** `utahFips` is the geo_county Utah list; a county outside it is refused, not dropped. */
export function parseProfileForm(form: FormData, utahFips: readonly string[]): ParseResult {
  const get = (k: string) => String(form.get(k) ?? '').trim();
  const sam = get('sam_status');
  const counties = [...new Set(form.getAll('county').map(String))];
  const parts: [ProfileKey, unknown][] = [
    ['is_501c3', yesNo(get('is_501c3'), '501(c)(3) status')],
    ['sam_status', sam === 'active' || sam === 'expired' ? sam : sam === 'unknown' ? null : err('SAM.gov registration: choose Active, Expired or Not sure.')],
    ['has_audited_financials', yesNo(get('has_audited_financials'), 'Audited financial statements')],
    ['years_operating', whole(get('years_operating'), 'Years operating', YEARS_MAX)],
    ['annual_budget_usd', whole(get('annual_budget_usd'), 'Annual budget', BUDGET_MAX)],
    ['program_themes', lines(get('program_themes'), 'Program themes')],
    ['populations_served', lines(get('populations_served'), 'Who FAS serves')],
    ['service_counties', counties.some((f) => !utahFips.includes(f)) ? err('Service counties: choose from the Utah list.') : counties.length ? counties.sort() : null],
  ];
  const bad = parts.map(([, v]) => v).find(isErr);
  if (bad) return { ok: false, message: `Not saved. ${bad.err}` };
  return { ok: true, patch: Object.fromEntries(parts) as ProfilePatch };
}
