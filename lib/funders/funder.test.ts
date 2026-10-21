import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fundersCard, normalizeWebUrl, validateFunder, type Funder } from './funder';
import { postFunder } from './http';

// Synthetic names only; no real donor data.
const f = (id: string, status: Funder['status'], updated_at: string): Funder => ({ id, slug: `donor-${id}`, name: `Donor ${id}`, type: 'individual', contact: null, status, last_gift_amount: null, last_gift_date: null, notes: null, website_url: null, rss_url: null, updated_at });

describe('validateFunder (issue #503)', () => {
  it('accepts a valid row and normalises money and blanks', () => {
    expect(validateFunder({ name: ' Test Family ', type: 'Family', last_gift_amount: '$1,500.00', last_gift_date: '2026-09-30', contact: '' }).ok)
      .toEqual({ name: 'Test Family', type: 'family', status: 'prospect', contact: null, notes: null, last_gift_amount: 1500, last_gift_date: '2026-09-30', website_url: null, rss_url: null });
  });
  it('keeps http(s) website and feed URLs and refuses others', () => {
    expect(validateFunder({ name: 'A', type: 'business', website_url: 'https://example.test/', rss_url: 'http://example.test/feed' }).ok).toMatchObject({ website_url: 'https://example.test/', rss_url: 'http://example.test/feed' });
    expect(validateFunder({ name: 'A', type: 'business', website_url: 'javascript:alert(1)', rss_url: 'example.test/feed' }).errors.map((e) => e.column)).toEqual(['website_url', 'rss_url']);
  });
  it('stores the normalised URL so the lower-case DB check always passes', () => {
    expect(validateFunder({ name: 'A', type: 'business', website_url: 'HTTPS://Example.org', rss_url: 'Http://EXAMPLE.org/Feed' }).ok)
      .toMatchObject({ website_url: 'https://example.org/', rss_url: 'http://example.org/Feed' });
    expect(normalizeWebUrl(`https://example.org/${'a'.repeat(490)}`)).toBeNull();
    expect(normalizeWebUrl(`https://example.org/${'é'.repeat(100)}`)).toBeNull();
  });
  it('refuses hosts written with a trailing dot', () => {
    for (const bad of ['http://LOCALHOST./', 'http://Foo.LOCAL./', 'http://localhost../', 'http://foo.local./', 'http://app.internal./', 'http://10.0.0.1./']) expect(normalizeWebUrl(bad), bad).toBeNull();
  });
  it('refuses credentials, localhost, private and literal-IP hosts', () => {
    for (const bad of ['https://user:pw@example.org/', 'https://user@example.org/', 'http://localhost:3000/', 'http://app.localhost/', 'http://printer.local/',
      'http://127.0.0.1/', 'http://10.0.0.5/', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://2130706433/', 'http://0x7f.1/', 'http://intranet/', 'ftp://example.org/'])
      expect([bad, normalizeWebUrl(bad)]).toEqual([bad, null]);
  });
  it('reports every bad field', () => {
    const cols = validateFunder({ name: '', type: 'church', status: 'maybe', last_gift_amount: 'lots', last_gift_date: '30/09/2026' }).errors.map((e) => e.column);
    expect(cols).toEqual(['name', 'type', 'status', 'last_gift_amount', 'last_gift_date']);
  });
});

describe('fundersCard', () => {
  it('saved = prospects, in progress = asked or pledged, newest first; given counts but is not listed', () => {
    const c = fundersCard([f('a', 'prospect', '2026-10-01'), f('b', 'asked', '2026-10-02'), f('c', 'pledged', '2026-10-03'), f('d', 'given', '2026-10-04')]);
    expect([c.saved.map((x) => x.id), c.inProgress.map((x) => x.id), c.total]).toEqual([['a'], ['c', 'b'], 4]);
    expect(fundersCard([])).toEqual({ saved: [], inProgress: [], total: 0 });
  });
});

describe('POST /api/staff/funders', () => {
  const user = { id: 'u1', app_metadata: { role: 'staff', org_id: 'o1' } };
  const client = (role = 'staff') => {
    const calls: unknown[] = [], chain: Record<string, unknown> = {};
    for (const m of ['insert', 'update', 'eq', 'select']) chain[m] = vi.fn((...a: unknown[]) => { calls.push([m, ...a]); return chain; });
    chain.maybeSingle = vi.fn(async () => ({ data: { id: 'f1' }, error: null }));
    return { calls, c: { auth: { getUser: async () => ({ data: { user: { ...user, app_metadata: { ...user.app_metadata, role } } } }) }, from: () => chain } as unknown as SupabaseClient };
  };
  const req = (body: unknown) => new Request('http://x/api/staff/funders', { method: 'POST', body: JSON.stringify(body) });
  it('inserts with the caller org and edits by id', async () => {
    const a = client();
    expect((await postFunder(req({ row: { name: 'Test Co', type: 'business' } }), a.c)).status).toBe(201);
    expect(a.calls[0]).toMatchObject(['insert', { name: 'Test Co', org_id: 'o1' }]);
    const b = client();
    expect((await postFunder(req({ id: '00000000-0000-4000-8000-000000000001', row: { name: 'Test Co', type: 'business', status: 'asked' } }), b.c)).status).toBe(200);
    expect(b.calls[0]).toMatchObject(['update', { status: 'asked' }]);
  });
  it('rejects bad input, bad ids and non-staff roles', async () => {
    expect((await postFunder(req({ row: { name: '' } }), client().c)).status).toBe(422);
    expect((await postFunder(req({ id: 'x', row: { name: 'A', type: 'family' } }), client().c)).status).toBe(400);
    expect((await postFunder(req({ row: { name: 'A', type: 'family' } }), client('board').c)).status).toBe(403);
  });
});
