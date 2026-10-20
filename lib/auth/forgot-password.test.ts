import { describe, expect, it, vi } from 'vitest';
import { INVALID_EMAIL_ERROR, RESET_UNAVAILABLE, requestReset, type ResetClient } from './forgot-password';
import { isNoroleAllowed, isPublicRoute } from './role-guards';

function client(error: { status?: number; code?: string } | null = null) {
  const resetPasswordForEmail = vi.fn(async () => ({ data: {}, error }));
  return { supabase: { auth: { resetPasswordForEmail } } satisfies ResetClient, resetPasswordForEmail };
}

describe('requestReset', () => {
  it('asks Supabase for a recovery email and answers sent', async () => {
    const { supabase, resetPasswordForEmail } = client();
    expect(await requestReset(supabase, { email: '  Staff@Example.org ' })).toEqual({ status: 200, body: { ok: true } });
    expect(resetPasswordForEmail).toHaveBeenCalledWith('staff@example.org');
  });

  it('gives the same answer for an email with no account, so it never reveals who has one', async () => {
    // GoTrue answers 200 for an unknown email; a user_not_found error is treated the same way in case a project turns that on.
    const unknown = await requestReset(client({ status: 400, code: 'user_not_found' }).supabase, { email: 'nobody@example.org' });
    expect(unknown).toEqual(await requestReset(client().supabase, { email: 'staff@example.org' }));
  });

  it('refuses a missing or malformed email without calling Supabase', async () => {
    for (const body of [null, {}, { email: 42 }, { email: '' }, { email: 'not-an-email' }, { email: 'a@b' }, { email: `${'a'.repeat(250)}@example.org` }]) {
      const { supabase, resetPasswordForEmail } = client();
      expect(await requestReset(supabase, body), JSON.stringify(body)).toEqual({ status: 400, body: { error: INVALID_EMAIL_ERROR } });
      expect(resetPasswordForEmail).not.toHaveBeenCalled();
    }
  });

  it('answers a rate limit or send failure like a send, since only an existing account reaches the send', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const unknown = await requestReset(client().supabase, { email: 'nobody@example.org' });
    const errors = [{ status: 429 }, { status: 429, code: 'over_email_send_rate_limit' }, { code: 'over_request_rate_limit' }, { status: 500, code: 'unexpected_failure' }, { status: 500 }];
    for (const error of errors) {
      expect(await requestReset(client(error).supabase, { email: 'staff@example.org' }), JSON.stringify(error)).toEqual(unknown);
    }
    expect(warn).toHaveBeenCalledTimes(errors.length);
    expect(warn).toHaveBeenCalledWith('forgot-password: reset email not sent (500 unexpected_failure)');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('example.org');
    warn.mockRestore();
  });

  it('answers 503 only when there is no Supabase client', async () => {
    expect(await requestReset(null, { email: 'a@example.org' })).toEqual({ status: 503, body: { error: RESET_UNAVAILABLE } });
  });

  it('the reset page and API are open to signed-out and no-role users', () => {
    for (const path of ['/forgot-password', '/api/auth/forgot-password']) expect(isPublicRoute(path) && isNoroleAllowed(path), path).toBe(true);
  });
});
