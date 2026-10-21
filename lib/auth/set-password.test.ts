import { describe, expect, it, vi } from 'vitest';
import { isNoroleAllowed, isPublicRoute } from './role-guards';
import { EXPIRED_LINK_ERROR, SAME_PASSWORD_ERROR, SET_PASSWORD_UNAVAILABLE, WEAK_PASSWORD_ERROR, isLinkSession, mapSetPasswordError, setPassword, type PasswordClient } from './set-password';

const GOOD = 'Synthetic-Pass-2026';
const now = () => Math.floor(Date.now() / 1000);
const INVITE = [{ method: 'otp', timestamp: now() - 60 }]; // what GoTrue's POST /verify (verifyOtp with a token_hash) records

function mockClient(opts: { role?: string; updateError?: object; amr?: unknown } = {}) {
  const getClaims = vi.fn(async () => ({ data: { claims: { amr: 'amr' in opts ? opts.amr : INVITE } } }));
  const updateUser = vi.fn(async () => ({
    data: { user: opts.updateError ? null : { app_metadata: opts.role ? { role: opts.role } : {} } },
    error: (opts.updateError ?? null) as never,
  }));
  return { client: { auth: { getClaims, updateUser } } satisfies PasswordClient, updateUser };
}

describe('setPassword (Supabase mocked)', () => {
  it('happy path: updates the password and returns the role home', async () => {
    const { client, updateUser } = mockClient({ role: 'board_viewer' });
    expect(await setPassword(client, { password: GOOD })).toEqual({ status: 200, body: { ok: true, home: '/board' } });
    expect(updateUser).toHaveBeenCalledWith({ password: GOOD });
    expect((await setPassword(mockClient().client, { password: GOOD })).body).toEqual({ ok: true, home: '/' });
  });

  it('refuses a password sign-in, a missing session and a link session older than an hour', async () => {
    const recovery = mockClient({ role: 'staff', amr: [{ method: 'recovery', timestamp: now() - 120 }] });
    expect((await setPassword(recovery.client, { password: GOOD })).body).toEqual({ ok: true, home: '/staff' });
    for (const amr of [[{ method: 'password', timestamp: now() }], undefined, [{ method: 'otp', timestamp: now() - 3601 }], ['otp'], [{ method: 'oauth', timestamp: now() }]]) {
      const { client, updateUser } = mockClient({ role: 'staff', amr });
      expect(await setPassword(client, { password: GOOD }), JSON.stringify(amr)).toEqual({ status: 401, body: { error: EXPIRED_LINK_ERROR } });
      expect(updateUser).not.toHaveBeenCalled();
    }
    expect(isLinkSession([{ method: 'password', timestamp: now() }, { method: 'recovery', timestamp: now() }])).toBe(true);
  });

  it('maps a weak_password server error to a plain message', async () => {
    const updateError = { name: 'AuthWeakPasswordError', status: 422, code: 'weak_password', message: 'Password should contain at least one character of each: ...' };
    const result = await setPassword(mockClient({ updateError }).client, { password: GOOD });
    expect(result).toEqual({ status: 422, body: { error: WEAK_PASSWORD_ERROR } });
    expect(JSON.stringify(result.body)).not.toMatch(/should contain/i);
    const { client, updateUser } = mockClient();
    expect(await setPassword(client, { password: 'Short1!aA' })).toEqual({ status: 422, body: { error: WEAK_PASSWORD_ERROR } });
    expect(updateUser).not.toHaveBeenCalled(); // the shared rules reject it before Supabase is called
  });

  it('handles a missing client, a bad body, same_password, rate limits and unknown errors', async () => {
    expect(await setPassword(null, { password: GOOD })).toEqual({ status: 503, body: { error: SET_PASSWORD_UNAVAILABLE } });
    expect((await setPassword(mockClient().client, { password: 42 })).status).toBe(400);
    expect(mapSetPasswordError({ status: 422, code: 'same_password' })).toEqual({ status: 422, error: SAME_PASSWORD_ERROR });
    expect(mapSetPasswordError({ status: 429, code: 'over_request_rate_limit' }).status).toBe(429);
    expect(mapSetPasswordError({ name: 'AuthSessionMissingError', status: 400 })).toEqual({ status: 401, error: EXPIRED_LINK_ERROR });
    expect(mapSetPasswordError({ status: 500, message: 'boom' })).toEqual({ status: 500, error: SET_PASSWORD_UNAVAILABLE });
  });
});

it('invite and recovery routes are reachable without a role session', () => {
  for (const path of ['/set-password', '/auth/confirm', '/api/auth/set-password']) expect(isPublicRoute(path) && isNoroleAllowed(path), path).toBe(true);
});
