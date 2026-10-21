import { createServer } from 'node:http';
import net from 'node:net';
import { Agent } from 'undici';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertPublicUrl, isPrivateAddress, MAX_REDIRECTS, pinnedAgent, pinnedFetch, pinnedLookup, readCapped, safeGet } from './safe-fetch';

// Mocks only: lookups and fetches are injected; no request leaves the test.
const PUB = async () => ['93.184.216.34'];
const INIT: RequestInit = {};

describe('isPrivateAddress (issue #503 SSRF)', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1',
    '::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:169.254.169.254',
    '::ffff:10.0.0.1', '64:ff9b::a9fe:a9fe', '2002:a9fe:a9fe::1', 'not-an-ip'])('blocks %s', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['::ffff:0:127.0.0.1', '::ffff:0:a9fe:a9fe', 'fec0::1', 'feff::1', '192.0.2.1', '198.51.100.7', '203.0.113.9'])('blocks SIIT, site-local and TEST-NET %s', (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(['93.184.216.34', '8.8.8.8', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8', '::ffff:0:8.8.8.8', '192.0.3.1', '203.0.114.1'])('allows %s', (ip) => expect(isPrivateAddress(ip)).toBe(false));
});

describe('assertPublicUrl', () => {
  it('allows http(s) to a public address only', async () => {
    await expect(assertPublicUrl(new URL('https://a.test/'), PUB)).resolves.toBe('93.184.216.34');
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
  it('closes the per-hop Agent on every hop, including failures', async () => {
    const close = vi.spyOn(Agent.prototype, 'close'), agents = () => new Set(close.mock.contexts.filter((c) => c instanceof Agent)).size;
    const f = vi.fn(async (u: string) => (u.endsWith('/b') ? new Response('ok') : hop('/b')));
    await safeGet(f, 'https://a.test/a', INIT, PUB);
    expect(agents()).toBe(2);
    await expect(safeGet(async () => { throw new TypeError('fetch failed'); }, 'https://a.test/', INIT, PUB)).rejects.toThrow('fetch failed');
    expect(agents()).toBe(3);
    close.mockRestore();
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

describe('DNS pinning (rebinding)', () => {
  afterEach(() => vi.restoreAllMocks());
  it('the pinned lookup answers only the checked address, whatever the hostname', () => {
    const got: unknown[] = [];
    pinnedLookup('93.184.216.34')('other.test', {}, (...a) => got.push(a));
    pinnedLookup('2001:db8::7')('other.test', { all: true }, (...a) => got.push(a));
    expect(got).toEqual([[null, '93.184.216.34', 4], [null, [{ address: '2001:db8::7', family: 6 }]]]);
  });
  it('connects to the pinned address and keeps the hostname as Host (loopback test server, no DNS)', async () => {
    const srv = createServer((req, res) => res.end(req.headers.host)).listen(0, '127.0.0.1');
    await new Promise((r) => srv.once('listening', r));
    const port = (srv.address() as net.AddressInfo).port, agent = pinnedAgent('127.0.0.1');
    const res = await pinnedFetch(`http://never-resolves.invalid:${port}/`, { dispatcher: agent } as RequestInit);
    expect(await res.text()).toBe(`never-resolves.invalid:${port}`);
    await agent.close(); srv.close();
  });
  it('a lookup answering public, then private, cannot connect to the private address', async () => {
    let hits = 0;
    const srv = createServer((_q, res) => { hits++; res.end('secret'); }).listen(0, '127.0.0.1');
    await new Promise((r) => srv.once('listening', r));
    const port = (srv.address() as net.AddressInfo).port, answers = [['93.184.216.34'], ['127.0.0.1']];
    const lookup = vi.fn(async () => answers.shift() ?? ['127.0.0.1']), dialed: unknown[] = [];
    // Intercept the socket dial: record what its lookup resolves the host to, then fail it, so no packet leaves the box.
    vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(function (this: net.Socket, ...args: unknown[]) {
      const a0 = args[0], o = (Array.isArray(a0) ? a0[0] : a0) as { host: string; lookup?: LookupFn }; // net.connect passes normalized [options, cb]
      (o.lookup ?? (() => dialed.push('system dns')))(o.host, {}, (_e: unknown, addr: unknown) => dialed.push(addr));
      process.nextTick(() => this.destroy(Object.assign(new Error('intercepted'), { code: 'ECONNREFUSED' })));
      return this;
    } as never);
    await expect(safeGet(pinnedFetch, `http://rebind.test:${port}/`, { signal: AbortSignal.timeout(5000) }, lookup)).rejects.toThrow();
    srv.close();
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(dialed.length).toBeGreaterThan(0);
    expect(dialed).toEqual(dialed.map(() => '93.184.216.34'));
    expect(hits).toBe(0);
  });
});
type LookupFn = (h: string, o: object, cb: (e: unknown, a: unknown) => void) => void;
