/** Home dashboard government grants card (issue #503): Grants.gov rows (F-501 ingest) in four lists: interesting (open, mental-health related), new (posted in the last 30 days), saved (moved to reviewing or pursuing in the
 * pipeline) and started (an application draft or a strategy draft waiting for approval; both tables store 'DRAFT'). Reads the existing tables under RLS; pure `build`. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAll } from '../db/fetch-all';
import { isMentalHealth } from '../grants/topics';

export type Opp = { id: string; source: string; title: string; funder: string | null; posted_date: string | null; close_date: string | null; description: string | null };
export type FundingInput = { opps: Opp[]; pipeline: { opportunity_id: string; status: string }[]; applications: { opportunity_id: string; status: string }[]; strategies: { opportunity_id: string; status: string }[] };
export type FundingItem = { id: string; title: string; funder: string; closes: string; note?: string };
export type ListId = 'interesting' | 'new' | 'saved' | 'started';
export type FundingCard = { lists: Record<ListId, FundingItem[]> };
export const LIST_LABELS: Record<ListId, string> = { interesting: 'Interesting (mental health)', new: 'New in the last 30 days', saved: 'Saved in the pipeline', started: 'Started' };
const SAVED = new Set(['reviewing', 'pursuing']), PER_LIST = 3, DAY = 86_400_000;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const item = (o: Opp, note?: string): FundingItem => ({ id: o.id, title: o.title, funder: o.funder ?? 'Funder not recorded', closes: o.close_date ? `closes ${day(o.close_date)}` : 'no close date', ...(note ? { note } : {}) });

export const Funding = {
  build(input: FundingInput, now: Date): FundingCard {
    const today = now.toISOString().slice(0, 10), since = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
    const opps = input.opps.filter((o) => o.source === 'grants_gov'), open = opps.filter((o) => !o.close_date || o.close_date >= today);
    const byId = new Map(opps.map((o) => [o.id, o])), soonest = (a: Opp, b: Opp) => (a.close_date ?? '9999').localeCompare(b.close_date ?? '9999');
    const pick = (rows: { opportunity_id: string; status: string }[], ok: (s: string) => boolean) => rows.filter((r) => ok(r.status)).map((r) => byId.get(r.opportunity_id)).filter((o): o is Opp => !!o);
    const started = [...pick(input.applications, (s) => s === 'DRAFT').map((o) => item(o, 'Application draft')), ...pick(input.strategies, (s) => s === 'DRAFT').map((o) => item(o, 'Strategy waiting for approval'))];
    const lists: Record<ListId, FundingItem[]> = {
      interesting: open.filter((o) => isMentalHealth(o.title, o.description)).sort(soonest).slice(0, PER_LIST).map((o) => item(o)),
      new: open.filter((o) => o.posted_date && o.posted_date >= since).sort((a, b) => (b.posted_date ?? '').localeCompare(a.posted_date ?? '')).slice(0, PER_LIST).map((o) => item(o)),
      saved: pick(input.pipeline, (s) => SAVED.has(s.toLowerCase())).sort(soonest).slice(0, PER_LIST).map((o) => item(o)),
      started: started.filter((s, i) => started.findIndex((x) => x.id === s.id) === i).slice(0, PER_LIST),
    };
    return { lists };
  },
  async load(client: SupabaseClient, now: Date): Promise<FundingCard> {
    const today = now.toISOString().slice(0, 10), cols = 'id,source,title,funder,posted_date,close_date,description';
    const rows = async <T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>) => { const r = await q; if (r.error) throw new Error(r.error.message); return (r.data ?? []) as T[]; };
    type S = { opportunity_id: string; status: string };
    const [open, pipeline, applications, strategies] = await Promise.all([
      fetchAll<Opp>((a, b) => client.from('opportunity').select(cols).eq('source', 'grants_gov').or(`close_date.is.null,close_date.gte.${today}`).order('id').range(a, b)),
      rows<S>(client.from('pipeline_status').select('opportunity_id,status')), rows<S>(client.from('application_draft').select('opportunity_id,status')),
      rows<S>(client.from('strategy_draft').select('opportunity_id,status')),
    ]);
    const have = new Set(open.map((o) => o.id)), missing = [...new Set([...pipeline, ...applications, ...strategies].map((r) => r.opportunity_id))].filter((id) => !have.has(id));
    const extra = missing.length ? await rows<Opp>(client.from('opportunity').select(cols).in('id', missing)) : [];
    return Funding.build({ opps: [...open, ...extra], pipeline, applications, strategies }, now);
  },
};
