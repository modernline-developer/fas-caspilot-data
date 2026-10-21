import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FUNDER_TEMPLATE_CSV, parseFundersCsv } from './csv';
import { postFunder } from './http';

// Synthetic rows only.
describe('funders CSV (issue #503)', () => {
  it('parses the template and maps website to website_url', () => {
    expect(parseFundersCsv(FUNDER_TEMPLATE_CSV).ok).toEqual([{ name: 'Example Family (delete me)', type: 'family', status: 'prospect', contact: 'someone@example.org', notes: 'Synthetic example row',
      last_gift_amount: null, last_gift_date: null, website_url: 'https://example.org', rss_url: null }]);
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
    const chain = { insert: vi.fn((rows: unknown[]) => { inserted.push(...rows); return chain; }), select: vi.fn(async () => ({ data: inserted.map((_, i) => ({ id: `${i}` })), error: null })) };
    const client = { auth: { getUser: async () => ({ data: { user: { id: 'u', app_metadata: { role: 'staff', org_id: 'o1' } } } }) }, from: () => chain } as unknown as SupabaseClient;
    const req = (rows: unknown) => new Request('http://x/api/staff/funders', { method: 'POST', body: JSON.stringify({ rows }) });
    expect((await postFunder(req([{ name: 'A', type: 'family' }, { name: '', type: 'x' }]), client)).status).toBe(422);
    expect(inserted).toEqual([]);
    const ok = await postFunder(req([{ name: 'A', type: 'family' }, { name: 'B', type: 'business' }]), client);
    expect([ok.status, await ok.json(), (inserted[0] as { org_id: string }).org_id]).toEqual([201, { inserted: 2 }, 'o1']);
  });
});
