/** Funders & Donors (issue #503): FAS's own records of people and organisations that give or might give. Pure validation and card builder. */
import type { SupabaseClient } from '@supabase/supabase-js';

export const FUNDER_TYPES = ['individual', 'family', 'business', 'foundation'] as const;
export const FUNDER_STATUSES = ['prospect', 'asked', 'pledged', 'given'] as const;
export type FunderType = (typeof FUNDER_TYPES)[number];
export type FunderStatus = (typeof FUNDER_STATUSES)[number];
export type Funder = { id: string; slug: string; name: string; type: FunderType; contact: string | null; status: FunderStatus; last_gift_amount: number | null; last_gift_date: string | null; notes: string | null; website_url: string | null; rss_url: string | null; updated_at: string };
export type FunderInput = Partial<Record<'name' | 'type' | 'contact' | 'status' | 'last_gift_amount' | 'last_gift_date' | 'notes' | 'website_url' | 'rss_url', string>>;
export type FunderRow = Omit<Funder, 'id' | 'slug' | 'updated_at'>;
export type FieldError = { column: string; message: string };
export const FUNDER_COLS = 'id,slug,name,type,contact,status,last_gift_amount,last_gift_date,notes,website_url,rss_url,updated_at';
export const STATUS_WORDS: Record<FunderStatus, string> = { prospect: 'Prospect', asked: 'Asked', pledged: 'Pledged', given: 'Given' };
export const TYPE_WORDS: Record<FunderType, string> = { individual: 'Individual', family: 'Family', business: 'Business', foundation: 'Foundation' };

const oneOf = <T extends string>(list: readonly T[], v: string): v is T => (list as readonly string[]).includes(v);
/** Host names that are never a funder's public site: localhost, *.local/*.internal, and any literal IP address (v4, v6 or numeric forms). */
const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|\[.*\]|[\d.]+|0x[0-9a-f.x]+)$/i;
/** A public http(s) URL normalised with `new URL(v).href` (lower-case scheme and host, as the DB check expects), at most 500 characters after
 * normalising. Refuses other schemes, user:password@ credentials, localhost and literal-IP or private hosts. Returns null when refused. */
export function normalizeWebUrl(v: string): string | null {
  let u: URL;
  try { u = new URL(v.trim()); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/\.+$/, ''); // a trailing dot (FQDN form) must not dodge the host check
  if (u.username || u.password || !host.includes('.') || PRIVATE_HOST.test(host)) return null;
  return u.href.length <= 500 ? u.href : null;
}
export const isWebUrl = (v: string): boolean => normalizeWebUrl(v) !== null;
const MONEY = /^\$?(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/, DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Checks one form row; returns the DB row or field errors. Same limits as the table's check constraints. */
export function validateFunder(input: FunderInput): { ok?: FunderRow; errors: FieldError[] } {
  const v = (k: keyof FunderInput) => (input[k] ?? '').trim(), errors: FieldError[] = [], err = (column: string, message: string) => errors.push({ column, message });
  const name = v('name'), type = v('type').toLowerCase(), status = (v('status') || 'prospect').toLowerCase(), amount = v('last_gift_amount'), date = v('last_gift_date');
  if (!name) err('name', 'Name is required'); else if (name.length > 200) err('name', 'Name must be 200 characters or fewer');
  if (!oneOf(FUNDER_TYPES, type)) err('type', `Type must be one of: ${FUNDER_TYPES.join(', ')}`);
  if (!oneOf(FUNDER_STATUSES, status)) err('status', `Status must be one of: ${FUNDER_STATUSES.join(', ')}`);
  if (v('contact').length > 300) err('contact', 'Contact must be 300 characters or fewer');
  if (v('notes').length > 2000) err('notes', 'Notes must be 2,000 characters or fewer');
  if (amount && !MONEY.test(amount)) err('last_gift_amount', 'Last gift must be an amount like 250 or 1,500.00');
  if (date && (!DATE.test(date) || Number.isNaN(Date.parse(date)))) err('last_gift_date', 'Last gift date must be YYYY-MM-DD');
  for (const [k, label] of [['website_url', 'Website'], ['rss_url', 'RSS or Atom feed']] as const) if (v(k) && !isWebUrl(v(k))) err(k, `${label} must be a public http(s) address`);
  if (errors.length) return { errors };
  return { ok: { name, type: type as FunderType, status: status as FunderStatus, contact: v('contact') || null, notes: v('notes') || null,
    last_gift_amount: amount ? Number(amount.replace(/[$,]/g, '')) : null, last_gift_date: date || null, website_url: v('website_url') ? normalizeWebUrl(v('website_url')) : null,
    rss_url: v('rss_url') ? normalizeWebUrl(v('rss_url')) : null }, errors };
}

export type FunderUpdate = { funder: string; title: string; link: string; date: string };
export type FundersCard = { saved: Funder[]; inProgress: Funder[]; total: number; updates?: FunderUpdate[] };
/** Mirrors the grants card: liked/saved = prospects; in progress = asked or pledged. Newest change first, three each. */
export function fundersCard(rows: Funder[]): FundersCard {
  const by = (s: FunderStatus[]) => rows.filter((r) => s.includes(r.status)).sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 3);
  return { saved: by(['prospect']), inProgress: by(['asked', 'pledged']), total: rows.length };
}
export async function listFunders(client: SupabaseClient): Promise<Funder[]> {
  const r = await client.from('funder').select(FUNDER_COLS).order('updated_at', { ascending: false }).limit(500);
  if (r.error) throw new Error(r.error.message);
  return ((r.data ?? []) as Funder[]).map((f) => ({ ...f, last_gift_amount: f.last_gift_amount === null ? null : Number(f.last_gift_amount) }));
}

type UpdateRow = { funder_id: string; checked_at: string; items: { title: string; link: string; date: string | null }[] };
/** Latest watched website/feed items (`funder_updates`, newest change first), each with its funder, source link and date (item date, else when seen). */
export function latestUpdates(rows: UpdateRow[], funders: Pick<Funder, 'id' | 'name'>[], limit = 5): FunderUpdate[] {
  const name = new Map(funders.map((f) => [f.id, f.name]));
  return [...rows].sort((a, b) => b.checked_at.localeCompare(a.checked_at))
    .flatMap((r) => (Array.isArray(r.items) ? r.items : []).map((i) => ({ funder: name.get(r.funder_id) ?? 'Funder', title: i.title, link: i.link, date: (i.date ?? r.checked_at).slice(0, 10) })))
    .filter((u) => /^https?:\/\//.test(u.link)).slice(0, limit);
}
export async function loadFundersCard(client: SupabaseClient): Promise<FundersCard> {
  const funders = await listFunders(client);
  const u = await client.from('funder_updates').select('funder_id,checked_at,items').order('checked_at', { ascending: false }).limit(20);
  if (u.error) throw new Error(u.error.message);
  return { ...fundersCard(funders), updates: latestUpdates((u.data ?? []) as UpdateRow[], funders) };
}
