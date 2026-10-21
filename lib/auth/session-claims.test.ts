import { describe, expect, it, vi } from 'vitest';
import { claimsMatch, reconcileSessionClaims, staleGuardMode, type ClaimsAuth } from './session-claims';

const user = { role: 'admin', org_id: 'org-1' };
const claims = (app_metadata: object) => ({ data: { claims: { app_metadata } }, error: null });

type Mocked = { getClaims: ReturnType<typeof vi.fn>; refreshSession: ReturnType<typeof vi.fn>; signOut: ReturnType<typeof vi.fn> };
function auth(seq: object[], refreshError: unknown = null): ClaimsAuth & Mocked {
  const getClaims = vi.fn();
  seq.forEach((m) => getClaims.mockResolvedValueOnce(claims(m)));
  return {
    getClaims,
    refreshSession: vi.fn().mockResolvedValue({ data: refreshError ? null : {}, error: refreshError }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  } as never;
}

describe('reconcileSessionClaims', () => {
  it('claims match: no refresh, no sign-out', async () => {
    const a = auth([user]);
    expect(await reconcileSessionClaims(a, user)).toBe('ok');
    expect(a.refreshSession).not.toHaveBeenCalled();
    expect(a.signOut).not.toHaveBeenCalled();
  });

  it('refresh fixes a stale token', async () => {
    const a = auth([{}, user]);
    expect(await reconcileSessionClaims(a, user)).toBe('ok');
    expect(a.refreshSession).toHaveBeenCalledTimes(1);
    expect(a.signOut).not.toHaveBeenCalled();
  });

  it('refresh fails: signs out', async () => {
    const a = auth([{}], new Error('refresh_token_not_found'));
    expect(await reconcileSessionClaims(a, user)).toBe('stale');
    expect(a.signOut).toHaveBeenCalledTimes(1);
  });

  it('claims still differ after refresh: signs out', async () => {
    const a = auth([{ role: 'staff' }, { role: 'staff' }]);
    expect(await reconcileSessionClaims(a, user)).toBe('stale');
    expect(a.signOut).toHaveBeenCalledTimes(1);
  });

  it('compares role and org_id only', () => {
    expect(claimsMatch({ role: 'admin', org_id: 'o' }, { role: 'admin', org_id: 'o' })).toBe(true);
    expect(claimsMatch({ role: 'admin' }, { role: 'admin', org_id: 'o' })).toBe(false);
    expect(claimsMatch(null, {})).toBe(true);
  });
});

describe('getClaims failures', () => {
  it('a getClaims error costs one refresh, then ok if claims match', async () => {
    const a = auth([user]);
    a.getClaims.mockReset().mockResolvedValueOnce({ data: null, error: new Error('jwks') }).mockResolvedValueOnce(claims(user));
    expect(await reconcileSessionClaims(a, user)).toBe('ok');
    expect(a.refreshSession).toHaveBeenCalledTimes(1);
    expect(a.signOut).not.toHaveBeenCalled();
  });

  it('getClaims throwing twice signs out (fail closed)', async () => {
    const a = auth([]);
    a.getClaims.mockRejectedValue(new Error('boom'));
    expect(await reconcileSessionClaims(a, user)).toBe('stale');
    expect(a.refreshSession).toHaveBeenCalledTimes(1);
    expect(a.signOut).toHaveBeenCalledTimes(1);
  });
});

describe('staleGuardMode', () => {
  it.each([
    ['/login', 'skip'], ['/set-password', 'skip'], ['/api/auth/set-password', 'skip'], ['/api/auth/login', 'skip'], ['/api/auth', 'skip'],
    ['/api/health', 'json'], ['/api/authx', 'json'], ['/api', 'json'],
    ['/board', 'redirect'], ['/need-map', 'redirect'], ['/', 'redirect'], ['/login-help', 'redirect'],
  ])('%s -> %s', (path, mode) => expect(staleGuardMode(path)).toBe(mode));
});
