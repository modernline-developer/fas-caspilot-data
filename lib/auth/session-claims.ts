/** Stale-token guard: RLS reads role/org_id from the access token, the middleware reads them from getUser().
 * When they differ the user sees an empty app, so refresh once and sign out if that does not fix it. */
export const STALE_SESSION_MESSAGE = 'Your session is out of date. Please sign in again.';

type Meta = Record<string, unknown> | null | undefined;
type Result<T> = Promise<{ data: T | null; error: unknown }>;
export type ClaimsAuth = {
  getClaims(): Result<{ claims: { app_metadata?: Meta } | null }>;
  refreshSession(): Result<unknown>;
  signOut(): Promise<unknown>;
};

const pick = (m: Meta) => ({ role: m?.role ?? null, org_id: m?.org_id ?? null });

export function claimsMatch(token: Meta, user: Meta): boolean {
  const a = pick(token), b = pick(user);
  return a.role === b.role && a.org_id === b.org_id;
}

/** Which paths the guard runs on: link/auth routes are skipped, other APIs get 401 JSON, pages get the /login redirect. */
export function staleGuardMode(path: string): 'skip' | 'json' | 'redirect' {
  if (path === '/login' || path === '/set-password' || path === '/api/auth' || path.startsWith('/api/auth/')) return 'skip';
  return path === '/api' || path.startsWith('/api/') ? 'json' : 'redirect';
}

/** A getClaims error or throw counts as a mismatch: it costs one refresh, and a second failure signs out (fail closed, by design). */
async function tokenMeta(auth: ClaimsAuth): Promise<Meta | undefined> {
  try {
    const { data, error } = await auth.getClaims();
    return error || !data?.claims ? undefined : (data.claims.app_metadata ?? null);
  } catch {
    return undefined;
  }
}

/** 'ok' when the token matches the user (possibly after one refresh); 'stale' after signing the user out. */
export async function reconcileSessionClaims(auth: ClaimsAuth, userMeta: Meta): Promise<'ok' | 'stale'> {
  const before = await tokenMeta(auth);
  if (before !== undefined && claimsMatch(before, userMeta)) return 'ok';
  const refreshed = await auth.refreshSession().catch((error: unknown) => ({ data: null, error }));
  if (!refreshed.error) {
    const after = await tokenMeta(auth);
    if (after !== undefined && claimsMatch(after, userMeta)) return 'ok';
  }
  await auth.signOut().catch(() => undefined);
  return 'stale';
}
