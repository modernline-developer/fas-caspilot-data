import { describe, expect, it, vi } from 'vitest';
import { assertPublicUrl, isPrivateAddress, MAX_REDIRECTS, readCapped, safeGet } from './safe-fetch';
import { runWatch } from './watch';
import type { SupabaseClient } from '@supabase/supabase-js';

// Mocks only: lookups and fetches are injected; no request leaves the test.
const PUB = async () => ['93.184.216.34'];
const INIT: RequestInit = {};

describe('isPrivateAddress (issue #503 SSRF)', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254',
    '::ffff:10.0.0.1', '64:ff9b::a9fe:a9fe', '2002:a9fe:a9fe::1', 'not-an-ip'])('blocks %s', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe('assertPublicUrl', () => {
  it('allows http(s) to a public address only', async () => {
    await expect(assertPublicUrl(new URL('https://a.test/'), PUB)).resolves.toBeUndefined();
    await expect(assertPublicUrl(new URL('ftp://a.test/'), PUB)).rejects.toThrow('blocked scheme');
    await expect(assertPublicUrl(new URL('file:///etc/passwd'), PUB)).rejects.toThrow('blocked scheme');
    await expect(assertPublicUrl(new URL('https://u:p@a.test/'), PUB)).rejects.toThrow('credentials');
  });
  it('blocks literal private IPs and hosts that resolve to any private address', async () => {
    await expect(assertPublicUrl(new URL('http://169.254.169.254/latest/meta-data'), PUB)).rejects.toThrow('private');
    await expect(assertPublicUrl(new URL('http://[::1]/'), PUB)).rejects.toThrow('private');
    await expect(assertPublicUrl(new URL('http://localhost/'), async () => ['127.0.0.1'])).rejects.toThrow('private');
    await expect(assertPublicUrl(new URL('http://mixed.test/'), async () => ['93.184.216.34', '10.0.0.5'])).rejects.toThrow('private');
    await expect(assertPublicUrl(new URL('http://gone.test/'), async () => { throw new Error('ENOTFOUND'); })).rejects.toThrow('DNS');
  });
});

describe('safeGet redirects', () => {
  const hop = (to: string) => new Response(null, { status: 302, headers: { location: to } });
  it('follows redirects by hand, re-checking every hop', async () => {
    const f = vi.fn(async (u: string, init?: RequestInit) => { expect(init?.redirect).toBe('manual'); return u.endsWith('/b') ? new Response('ok') : hop('/b'); });
    const r = await safeGet(f, 'https://a.test/a', INIT, PUB);
    expect([r.url, await r.res.text()]).toEqual(['https://a.test/b', 'ok']);
  });
  it('refuses a redirect to a private address, to a non-http scheme, and past the hop limit', async () => {
    const lookup = async (h: string) => (h === 'inner.test' ? ['10.0.0.1'] : ['93.184.216.34']);
    await expect(safeGet(async () => hop('http://inner.test/'), 'https://a.test/', INIT, lookup)).rejects.toThrow('private');
    await expect(safeGet(async () => hop('http://169.254.169.254/'), 'https://a.test/', INIT, PUB)).rejects.toThrow('private');
    await expect(safeGet(async () => hop('file:///etc/passwd'), 'https://a.test/', INIT, PUB)).rejects.toThrow('scheme');
    const loop = vi.fn(async () => hop('/again'));
    await expect(safeGet(loop, 'https://a.test/', INIT, PUB)).rejects.toThrow('too many redirects');
    expect(loop).toHaveBeenCalledTimes(MAX_REDIRECTS + 1);
  });
  it('checks the first URL before any request', async () => {
    const f = vi.fn();
    await expect(safeGet(f, 'http://127.0.0.1/', INIT, PUB)).rejects.toThrow('private');
    expect(f).not.toHaveBeenCalled();
  });
});

describe('readCapped', () => {
  it('stops reading the stream at the cap', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { pulled++; c.enqueue(new Uint8Array(1000).fill(97)); } }); // endless
    const text = await readCapped(new Response(body), 2500);
    expect(text.length).toBe(2500);
    expect(pulled).toBeLessThan(10);
  });
});

describe('runWatch limits', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, org_id: 'o1', website_url: `https://h${i}.test/`, rss_url: null }));
  const db = (data: unknown[]) => ({ from: (t: string) => (t === 'funder' ? { select: () => ({ or: async () => ({ data, error: null }) }) }
    : { upsert: () => ({ select: async () => ({ data: [], error: null }) }) }) }) as unknown as SupabaseClient;
  it('reports Retry-After on 429 and skips a funder whose URL is private', async () => {
    const f = async (u: string) => (u.endsWith('robots.txt') ? new Response('') : new Response('', { status: 429, headers: { 'retry-after': '120' } }));
    const r = await runWatch(db([...rows(1), { id: 'bad', org_id: 'o1', website_url: 'http://169.254.169.254/', rss_url: null }]), f, new Date(), PUB);
    expect(r.skipped).toEqual([{ funder_id: 'f0', reason: 'HTTP 429, retry after 120s' }, { funder_id: 'bad', reason: 'blocked private address' }]);
  });
  it('caps hosts per run so the route stays under its 300 s limit', async () => {
    const r = await runWatch(db(rows(45)), async () => new Response('<title>t</title>'), new Date(), PUB);
    expect(r.checked).toBe(40);
    expect(r.skipped.filter((s) => s.reason.startsWith('run limit')).length).toBe(5);
  });
});
