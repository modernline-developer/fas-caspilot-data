/** Funders seed parsing (issue #503). JSON only:
 * - funders.json: `[{ slug, name, type, website_url?, rss_url?, contact?, notes?, source? }]`
 * - strategies.json: `{ general: { summary?, sections, source_doc?, ... } | null, funders: [{ slug, name?, summary?, sections, rank?, recommended_action?, source_doc? }] }`
 *   Each strategy names its funder by slug, which must be in funders.json. `general` is the org-wide strategy (funder_id null).
 * Pure and all-or-nothing: any bad entry is an error and nothing is loaded. Errors name the entry and field, never the text, so private content is not logged. */
import { validateFunder, type FunderInput, type FunderRow } from './funder.ts';

export type SeedFunder = Omit<FunderRow, 'status' | 'last_gift_amount' | 'last_gift_date'> & { slug: string; source: string | null };
export type SeedStrategy = { slug: string | null; summary: string | null; sections: { heading: string; body_markdown: string }[]; source_doc: string | null; rank: number | null; recommended_action: string | null };
export type SeedPlan = { funders: SeedFunder[]; strategies: SeedStrategy[]; errors: string[] };
const FUNDER_KEYS = ['slug', 'name', 'type', 'website_url', 'rss_url', 'contact', 'notes', 'source'];
const SLUG = /^[a-z0-9-]{1,100}$/;
/** Refuse the whole load if any raw text contains "advance" (any casing) or the retired product name. The error names the file only. */
const RETIRED_NAME = ['Case', 'Pilot'].join('');
const bannedHit = (text: string) => /advance/i.test(text) || text.includes(RETIRED_NAME);
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : null);
const parse = (text: string, file: string, errors: string[]): unknown => { try { return JSON.parse(text); } catch { errors.push(`${file} is not valid JSON`); return null; } };

function strategy(s: Record<string, unknown>, at: string, errors: string[], slug: string | null): SeedStrategy | null {
  const sections = s.sections;
  if (!Array.isArray(sections) || sections.length > 50 || !sections.every((x) => x && typeof x.heading === 'string' && typeof x.body_markdown === 'string' && x.heading.length <= 200 && x.body_markdown.length <= 20_000))
    return void errors.push(`${at}: sections must be up to 50 {heading, body_markdown} strings`), null;
  for (const [k, max] of [['summary', 2000], ['source_doc', 300], ['recommended_action', 2000]] as const)
    if (s[k] != null && (typeof s[k] !== 'string' || (s[k] as string).length > max)) return void errors.push(`${at}: ${k} is invalid`), null;
  if (s.rank != null && !(Number.isInteger(s.rank) && (s.rank as number) >= 0 && (s.rank as number) <= 10_000)) return void errors.push(`${at}: rank must be a whole number`), null;
  return { slug, summary: (s.summary as string) || null, sections, source_doc: (s.source_doc as string) || null, rank: (s.rank as number) ?? null, recommended_action: (s.recommended_action as string) || null };
}

export function parseSeed(fundersJson: string, strategiesJson: string): SeedPlan {
  const banned = ([['funders.json', fundersJson], ['strategies.json', strategiesJson]] as const).filter(([, text]) => bannedHit(text));
  if (banned.length) return { funders: [], strategies: [], errors: banned.map(([file]) => `${file} contains banned text`) };
  const errors: string[] = [], funders: SeedFunder[] = [], strategies: SeedStrategy[] = [];
  const list = parse(fundersJson, 'funders.json', errors);
  if (list !== null && !Array.isArray(list)) errors.push('funders.json must be an array');
  (Array.isArray(list) ? list : []).forEach((f: Record<string, unknown>, i) => {
    const at = `funders.json entry ${i + 1}`;
    if (!f || typeof f !== 'object' || Array.isArray(f)) return void errors.push(`${at}: must be an object`);
    const extra = Object.keys(f).filter((k) => !FUNDER_KEYS.includes(k));
    if (extra.length) return void errors.push(`${at}: unknown field(s) ${extra.join(', ')}`);
    const bad = FUNDER_KEYS.filter((k) => str(f[k]) === null);
    if (bad.length) return void errors.push(`${at}: ${bad.join(', ')} must be text`);
    const slug = str(f.slug)!.trim(), source = str(f.source)!.trim();
    if (!SLUG.test(slug)) errors.push(`${at}: slug must be 1-100 of a-z, 0-9, -`);
    if (source.length > 300) errors.push(`${at}: source is invalid`);
    const v = validateFunder({ name: str(f.name)!, type: str(f.type)!, website_url: str(f.website_url)!, rss_url: str(f.rss_url)!, contact: str(f.contact)!, notes: str(f.notes)! } as FunderInput);
    if (!v.ok) return void errors.push(...v.errors.map((e) => `${at}: ${e.column} is invalid`));
    const { name, type, website_url, rss_url, contact, notes } = v.ok;
    if (SLUG.test(slug) && source.length <= 300) funders.push({ slug, name, type, website_url, rss_url, contact, notes, source: source || null });
  });
  if (new Set(funders.map((f) => f.name.toLowerCase().replace(/\s+/g, ' '))).size !== funders.length) errors.push('funders.json has duplicate names');
  if (new Set(funders.map((f) => f.slug)).size !== funders.length) errors.push('funders.json has duplicate slugs');
  const slugs = new Set(funders.map((f) => f.slug));
  const doc = parse(strategiesJson, 'strategies.json', errors) as Record<string, unknown> | null;
  if (doc !== null && (typeof doc !== 'object' || Array.isArray(doc) || !Array.isArray(doc.funders))) errors.push('strategies.json must be { general, funders: [...] }');
  else if (doc) {
    if (doc.general != null) { const g = strategy(doc.general as Record<string, unknown>, 'strategies.json general', errors, null); if (g) strategies.push(g); }
    const seen = new Set<string>();
    (doc.funders as Record<string, unknown>[]).forEach((s, i) => {
      const at = `strategies.json funders entry ${i + 1}`, slug = s?.slug;
      if (typeof slug !== 'string' || !slugs.has(slug)) return void errors.push(`${at}: slug must match a funder in funders.json`);
      if (seen.has(slug)) return void errors.push(`${at}: duplicate strategy for the same funder`);
      seen.add(slug);
      const r = strategy(s, at, errors, slug);
      if (r) strategies.push(r);
    });
  }
  return errors.length ? { funders: [], strategies: [], errors } : { funders, strategies, errors };
}
