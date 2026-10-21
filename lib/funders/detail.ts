/** Funder detail and strategy (issue #503): slug lookup, the funder's watched updates and its strategy; the general strategy is the org's row with
 * funder_id null. Reads under RLS; `sections` is checked on read so a malformed row never reaches the page. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { FUNDER_COLS, latestUpdates, type Funder, type FunderUpdate } from './funder';

export type Section = { heading: string; body_markdown: string };
export type Strategy = { summary: string | null; sections: Section[]; source_doc: string | null; updated_at: string };
export type FunderDetail = { funder: Funder; updates: FunderUpdate[]; strategy: Strategy | null };
export const SLUG = /^[a-z0-9-]{1,100}$/;
const STRATEGY_COLS = 'summary,sections,source_doc,updated_at';

/** Keeps only `{heading, body_markdown}` string pairs (headings ≤ 200, bodies ≤ 20,000 characters), at most 50. */
export function toSections(raw: unknown): Section[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is Section => !!s && typeof s === 'object' && typeof (s as Section).heading === 'string' && typeof (s as Section).body_markdown === 'string')
    .slice(0, 50).map((s) => ({ heading: s.heading.slice(0, 200), body_markdown: s.body_markdown.slice(0, 20_000) }));
}
const toStrategy = (r: Record<string, unknown> | null): Strategy | null =>
  r ? { summary: (r.summary as string | null) ?? null, sections: toSections(r.sections), source_doc: (r.source_doc as string | null) ?? null, updated_at: String(r.updated_at) } : null;

/** null for a malformed slug (no query is sent) or no visible funder. */
export async function findBySlug(client: SupabaseClient, slug: string): Promise<Funder | null> {
  if (!SLUG.test(slug)) return null;
  const r = await client.from('funder').select(FUNDER_COLS).eq('slug', slug).maybeSingle();
  if (r.error) throw new Error(r.error.message);
  return (r.data as Funder | null) ?? null;
}
export async function loadDetail(client: SupabaseClient, slug: string): Promise<FunderDetail | null> {
  const funder = await findBySlug(client, slug);
  if (!funder) return null;
  const [u, s] = await Promise.all([
    client.from('funder_updates').select('funder_id,checked_at,items').eq('funder_id', funder.id).order('checked_at', { ascending: false }).limit(10),
    client.from('funder_strategies').select(STRATEGY_COLS).eq('funder_id', funder.id).maybeSingle(),
  ]);
  for (const x of [u, s]) if (x.error) throw new Error(x.error.message);
  return { funder, updates: latestUpdates((u.data ?? []) as never, [funder], 10), strategy: toStrategy(s.data as Record<string, unknown> | null) };
}
export async function loadGeneralStrategy(client: SupabaseClient): Promise<Strategy | null> {
  const s = await client.from('funder_strategies').select(STRATEGY_COLS).is('funder_id', null).maybeSingle();
  if (s.error) throw new Error(s.error.message);
  return toStrategy(s.data as Record<string, unknown> | null);
}
