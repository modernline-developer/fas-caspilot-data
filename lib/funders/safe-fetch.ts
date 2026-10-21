/** SSRF-safe GET for the funder watch (issue #503). Every URL, the first and each redirect hop (at most MAX_REDIRECTS), must be http(s)
 * with no credentials, and every address its host resolves to must be public. Redirects are followed by hand so each hop is re-checked.
 * The body is read as a stream and cut at MAX_BYTES. DNS rebinding: each hop resolves once, and the request goes through an undici Agent whose
 * connect lookup returns only that checked address, so the socket can't reach a different one. SNI and Host stay the URL's hostname. */
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP, type LookupFunction } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

export const MAX_REDIRECTS = 3;
export type Lookup = (host: string) => Promise<string[]>;
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
/** undici's fetch, which accepts the pinned `dispatcher` below. Use it (or a mock) as the `fetcher` for safeGet. */
export const pinnedFetch = undiciFetch as unknown as Fetch;
export const systemLookup: Lookup = async (host) => (await dnsLookup(host, { all: true, verbatim: true })).map((a) => a.address);

const v4Private = (ip: string): boolean => {
  const [a, b, c] = ip.split('.').map(Number); // TEST-NET-1/2/3 (192.0.2/24, 198.51.100/24, 203.0.113/24) are never public
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32)
    || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113);
};
/** Expands an IPv6 address to eight 16-bit groups (an embedded dotted IPv4 tail becomes two groups). */
const v6Groups = (ip: string): number[] => {
  let s = ip.toLowerCase().replace(/%.*$/, '');
  const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) { const p = tail[1].split('.').map(Number); s = s.slice(0, -tail[1].length) + `${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`; }
  const [head, rest] = s.includes('::') ? s.split('::') : [s, null];
  const h = head ? head.split(':') : [], r = rest ? rest.split(':') : [];
  const g = rest === null ? h : [...h, ...Array(8 - h.length - r.length).fill('0'), ...r];
  return g.map((x) => parseInt(x || '0', 16));
};
/** True for loopback, private, link-local (incl. 169.254.169.254), CGNAT, multicast, unspecified, IPv6 ULA/link-local, and IPv4-mapped/NAT64/6to4 forms of those. */
export function isPrivateAddress(ip: string): boolean {
  const kind = isIP(ip.replace(/%.*$/, ''));
  if (kind === 4) return v4Private(ip);
  if (kind !== 6) return true;
  const g = v6Groups(ip), v4 = (hi: number, lo: number) => v4Private(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  if (g.slice(0, 7).every((x) => x === 0)) return g[7] <= 1;                                     // :: and ::1
  if (g.slice(0, 5).every((x) => x === 0) && (g[5] === 0xffff || g[5] === 0)) return v4(g[6], g[7]); // ::ffff:a.b.c.d and ::a.b.c.d
  if (g.slice(0, 4).every((x) => x === 0) && g[4] === 0xffff && g[5] === 0) return v4(g[6], g[7]);   // ::ffff:0:a.b.c.d (SIIT)
  if (g[0] === 0x64 && g[1] === 0xff9b) return v4(g[6], g[7]);                                     // NAT64
  if (g[0] === 0x2002) return v4(g[1], g[2]);                                                      // 6to4
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00; // ULA, link-local, site-local, multicast
}

/** Throws unless the URL is http(s), carries no credentials, and every resolved address is public. Returns the address to pin. */
export async function assertPublicUrl(url: URL, lookup: Lookup): Promise<string> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`blocked scheme ${url.protocol}`);
  if (url.username || url.password) throw new Error('blocked credentials in URL');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addrs = isIP(host) ? [host] : await lookup(host).catch(() => { throw new Error('DNS lookup failed'); });
  if (!addrs.length || addrs.some(isPrivateAddress)) throw new Error('blocked private address');
  return addrs[0];
}

/** A socket lookup that ignores the hostname and answers only the checked address (no second DNS query). */
export function pinnedLookup(address: string): LookupFunction {
  const family = isIP(address);
  return ((_host: string, opts: { all?: boolean } | undefined, cb: (...a: unknown[]) => void) => {
    if (opts?.all) cb(null, [{ address, family }]); else cb(null, address, family);
  }) as unknown as LookupFunction;
}
/** Dispatcher that connects to exactly `address`; undici still sends the URL's hostname as SNI and Host. */
export const pinnedAgent = (address: string): Agent => new Agent({ connect: { lookup: pinnedLookup(address) } });

/** Reads at most `max` bytes of the body; cancels the stream once the cap is reached. */
export async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader(), chunks: Uint8Array[] = [];
  let n = 0;
  while (n < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value.subarray(0, max - n)); n += value.byteLength;
  }
  if (n >= max) await reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** GET with manual, re-checked redirects. Returns the final response and its URL. */
export async function safeGet(fetcher: Fetch, start: string, init: RequestInit, lookup: Lookup): Promise<{ res: Response; url: string }> {
  let url = new URL(start);
  for (let hop = 0; ; hop++) {
    const address = await assertPublicUrl(url, lookup);
    const agent = pinnedAgent(address);
    // close() is graceful: on the final hop it lets the caller finish reading the body, then frees the pool; redirect hops are closed after cancel.
    const res = await fetcher(url.href, { ...init, redirect: 'manual', dispatcher: agent } as RequestInit).catch(async (e) => { await agent.close().catch(() => {}); throw e; });
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!loc) { void agent.close().catch(() => {}); return { res, url: url.href }; }
    await res.body?.cancel().catch(() => {});
    await agent.close().catch(() => {});
    if (hop >= MAX_REDIRECTS) throw new Error('too many redirects');
    url = new URL(loc, url);
  }
}
