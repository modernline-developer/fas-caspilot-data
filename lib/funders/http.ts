import type { SupabaseClient } from '@supabase/supabase-js';
import { FoundationHttp } from '../grants/foundation-http';
import { importFunders, MAX_FUNDER_ROWS } from './csv';
import { FUNDER_COLS, validateFunder, type FunderInput } from './funder';

const json = (body: unknown, status: number) => Response.json(body, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST /api/staff/funders `{ row }` adds; `{ id, row }` edits; `{ rows }` imports a CSV (all rows valid or nothing saved). Admin or staff, org-scoped by RLS; same auth as the foundation form. */
export async function postFunder(request: Request, client: SupabaseClient | null, now = new Date()): Promise<Response> {
  const auth = await FoundationHttp.auth(client);
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => null)) as { id?: unknown; row?: FunderInput; rows?: unknown } | null;
  if (Array.isArray(body?.rows)) {
    if (body.rows.length > MAX_FUNDER_ROWS) return json({ error: `At most ${MAX_FUNDER_ROWS} rows per import` }, 413);
    const r = importFunders(body.rows as FunderInput[]);
    if (r.errors.length) return json({ error: 'Some rows have errors', errors: r.errors }, 422);
    if (!r.ok.length) return json({ error: 'Nothing to import' }, 422);
    // Idempotent: same org + normalised name updates the existing funder (status and gift fields from the form are kept when the CSV has none).
    const rows = r.ok.map(({ name, type, website_url, contact, notes }) => ({ name, type, website_url, contact, notes, org_id: auth.user.org_id, updated_at: now.toISOString() }));
    const ins = await auth.client.from('funder').upsert(rows, { onConflict: 'org_id,name_key' }).select('id');
    if (ins.error) { console.error('[funders] import failed', { code: ins.error.code }); return json({ error: 'Could not save the funders' }, 500); }
    return json({ inserted: ins.data?.length ?? 0, saved: ins.data?.length ?? 0 }, 201);
  }
  if (!body?.row || typeof body.row !== 'object') return json({ error: 'Send { row } or { id, row }' }, 400);
  if (body.id !== undefined && (typeof body.id !== 'string' || !UUID.test(body.id))) return json({ error: 'Bad funder id' }, 400);
  const v = validateFunder(body.row);
  if (!v.ok) return json({ error: 'Some fields have errors', errors: v.errors }, 422);
  const { client: db, user } = auth, row = { ...v.ok, updated_at: now.toISOString() };
  const res = typeof body.id === 'string'
    ? await db.from('funder').update(row).eq('id', body.id).select(FUNDER_COLS).maybeSingle()
    : await db.from('funder').insert({ ...row, org_id: user.org_id }).select(FUNDER_COLS).maybeSingle();
  if (res.error) { console.error('[funders] save failed', { code: res.error.code }); return res.error.code === '23505' ? json({ error: 'A funder with this name already exists' }, 409) : json({ error: 'Could not save the funder' }, 500); }
  return res.data ? json({ funder: res.data }, typeof body.id === 'string' ? 200 : 201) : json({ error: 'Funder not found' }, 404);
}
