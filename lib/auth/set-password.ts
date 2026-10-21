import { roleHome, type UserRole } from '@/lib/auth/role-guards';
import { validatePassword } from '@/lib/auth/password-rules';
import { RATE_LIMIT_ERROR, RATE_LIMIT_HINT, type LoginError } from '@/lib/auth/login-errors';

export const WEAK_PASSWORD_ERROR: LoginError = { title: 'Choose a stronger password.', hint: 'Use at least 12 characters with a lowercase letter, an uppercase letter, a number and a symbol.' };
export const SAME_PASSWORD_ERROR: LoginError = { title: 'Choose a new password.', hint: 'It cannot be the same as your old one.' };
export const EXPIRED_LINK_ERROR: LoginError = { title: 'This link has expired or was already used.', hint: 'Ask your administrator to send a new invitation, then use the newest email.' };
export const SET_PASSWORD_UNAVAILABLE: LoginError = { title: 'We could not save your password.', hint: 'Try again in a few minutes.' };

type AuthError = { status?: number; code?: string; name?: string; message?: string } | null;
type AuthUser = { app_metadata?: Record<string, unknown> } | null;

/** The slice of the Supabase server client this flow uses (mocked in tests). */
export type PasswordClient = {
  auth: {
    getClaims(): Promise<{ data: { claims: { amr?: unknown } } | null }>;
    updateUser(attrs: { password: string }): Promise<{ data: { user: AuthUser }; error: AuthError }>;
  };
};

export type SetPasswordResult = { status: number; body: { ok: true; home: string } | { error: LoginError } };

const fail = (status: number, error: LoginError): SetPasswordResult => ({ status, body: { error } });

export function mapSetPasswordError(error: AuthError): { status: number; error: LoginError } {
  const code = error?.code ?? '';
  if (code === 'weak_password' || error?.name === 'AuthWeakPasswordError') return { status: 422, error: WEAK_PASSWORD_ERROR };
  if (code === 'same_password') return { status: 422, error: SAME_PASSWORD_ERROR };
  if (error?.status === 429 || code.includes('rate_limit')) return { status: 429, error: { title: RATE_LIMIT_ERROR, hint: RATE_LIMIT_HINT } };
  const expired = error?.status === 401 || error?.name === 'AuthSessionMissingError' || code === 'session_not_found' || code === 'bad_jwt';
  if (expired) return { status: 401, error: EXPIRED_LINK_ERROR };
  return { status: 500, error: SET_PASSWORD_UNAVAILABLE };
}

/** Only a session from an emailed link in the last hour (JWT `amr`) may set a password; `verifyOtp` records it as `otp`. Never a password sign-in. */
export function isLinkSession(amr: unknown, nowS = Date.now() / 1000): boolean {
  return Array.isArray(amr) && amr.some((e) => ['otp', 'invite', 'recovery', 'magiclink'].includes(e?.method) && nowS - Number(e.timestamp) < 3600);
}

/** Sets the password for the cookie session that `/auth/confirm` made from an invite or recovery link. */
export async function setPassword(supabase: PasswordClient | null, body: unknown): Promise<SetPasswordResult> {
  if (!supabase) return fail(503, SET_PASSWORD_UNAVAILABLE);
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const password = typeof input.password === 'string' ? input.password : null;
  if (password === null) return fail(400, SET_PASSWORD_UNAVAILABLE);
  if (!validatePassword(password).valid) return fail(422, WEAK_PASSWORD_ERROR);
  if (!isLinkSession((await supabase.auth.getClaims()).data?.claims.amr)) return fail(401, EXPIRED_LINK_ERROR);
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) {
    const mapped = mapSetPasswordError(error);
    return fail(mapped.status, mapped.error);
  }
  const role = (data.user?.app_metadata?.role as UserRole | undefined) ?? null;
  return { status: 200, body: { ok: true, home: roleHome(role) ?? '/' } };
}
