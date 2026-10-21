/** #84 login CSRF: the login POST must be JSON (a cross-site page cannot send that without a CORS preflight, which we never
 * answer) and, when the browser names an Origin, it must be this app's own host. Returns the HTTP status to refuse with, or null. */
export function loginRefusal(request: { url: string; headers: { get(name: string): string | null } }): 403 | 415 | null {
  const type = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/json') return 415;
  const origin = request.headers.get('origin');
  if (origin === null) return null; // not a browser form post; same-origin fetches from older browsers may omit it too
  const host = (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host).split(',')[0]?.trim().toLowerCase();
  try {
    return new URL(origin).host.toLowerCase() === host ? null : 403;
  } catch {
    return 403; // "null" (sandboxed iframes, file://) or malformed
  }
}
