import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FUNDER_TEMPLATE_CSV, nameKey, parseFundersCsv } from './csv';
import { postFunder } from './http';

// Synthetic rows only.
describe('funders CSV (issue #503)', () => {
  it('parses the template and maps website to website_url', () => {
    expect(parseFundersCsv(FUNDER_TEMPLATE_CSV).ok).toEqual([{ name: 'Example Family (delete me)', type: 'family', status: 'prospect', contact: 'someone@example.org', notes: 'Synthetic example row',
      last_gift_amount: null, last_gift_date: null, website_url: 'https://example.org/', rss_url: null }]);
  });
  it('validates every row and numbers errors as in the file', () => {
    const r = parseFundersCsv('Name,Type,Website\r\nA Co,business,https://a.test\r\n,church,ftp://x\r\n"B, Inc",business,\r\n');
    expect(r.ok.map((x) => x.name)).toEqual(['A Co', 'B, Inc']);
    expect(r.errors.map((e) => [e.row, e.column])).toEqual([[3, 'name'], [3, 'type'], [3, 'website_url']]);
  });
  it('refuses unknown columns, a missing name/type header and empty files', () => {
    expect(parseFundersCsv('name,type,ein\r\nA,family,1\r\n').error).toMatch(/Unknown column/);
    expect(parseFundersCsv('name,website\r\nA,https://a.test\r\n').error).toMatch(/name and type/);
    expect(parseFundersCsv('').error).toBe('The file is empty');
  });
  it('server import saves all rows with the caller org, or nothing when a row is bad', async () => {
    const inserted: unknown[] = [];
    const chain = { upsert: vi.fn((rows: unknown[]) => { inserted.push(...rows); return chain; }), select: vi.fn(async () => ({ data: inserted.map((_, i) => ({ id: `${i}` })), error: null })) };
    const client = { auth: { getUser: async () => ({ data: { user: { id: 'u', app_metadata: { role: 'staff', org_id: 'o1' } } } }) }, from: () => chain } as unknown as SupabaseClient;
    const req = (rows: unknown) => new Request('http://x/api/staff/funders', { method: 'POST', body: JSON.stringify({ rows }) });
    expect((await postFunder(req([{ name: 'A', type: 'family' }, { name: '', type: 'x' }]), client)).status).toBe(422);
    expect(inserted).toEqual([]);
    const ok = await postFunder(req([{ name: 'A', type: 'family' }, { name: 'B', type: 'business' }]), client);
    expect([ok.status, await ok.json(), (inserted[0] as { org_id: string }).org_id]).toEqual([201, { inserted: 2, saved: 2 }, 'o1']);
  });
  it('importing the same file twice leaves no duplicates (upsert on org + normalised name)', async () => {
    // A tiny in-memory table keyed like the funder_org_name_key unique constraint.
    const table = new Map<string, Record<string, unknown>>();
    const chain = {
      upsert: vi.fn((rows: Record<string, unknown>[], opts: { onConflict: string }) => {
        expect(opts.onConflict).toBe('org_id,name_key');
        for (const r of rows) { const k = `${r.org_id}|${nameKey(String(r.name))}`; table.set(k, { ...table.get(k), ...r }); }
        return { select: async () => ({ data: rows.map((_, i) => ({ id: `${i}` })), error: null }) };
      }),
    };
    const client = { auth: { getUser: async () => ({ data: { user: { id: 'u', app_metadata: { role: 'staff', org_id: 'o1' } } } }) }, from: () => chain } as unknown as SupabaseClient;
    const file = 'name,type,website\r\nTest Fund,foundation,https://a.test\r\nOther Co,business,\r\n';
    for (const text of [file, file.replace('Test Fund', '  test   FUND ')]) {
      const res = await postFunder(new Request('http://x/api/staff/funders', { method: 'POST', body: JSON.stringify({ rows: parseFundersCsv(text).ok.map((r) => ({ ...r, website: undefined })) }) }), client);
      expect(res.status).toBe(201);
    }
    expect(table.size).toBe(2);
    expect(parseFundersCsv('name,type\r\nA Co,business\r\na  co,family\r\n').errors).toEqual([{ row: 3, column: 'name', message: 'Same name as row 2' }]);
  });
});
