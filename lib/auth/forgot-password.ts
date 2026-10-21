import type { LoginError } from '@/lib/auth/login-errors';

export const INVALID_EMAIL_ERROR: LoginError = { title: 'Enter a valid email address.', hint: 'Use the email you sign in with, for example director@example.org.' };
export const RESET_UNAVAILABLE: LoginError = { title: 'We could not send the reset link.', hint: 'Try again in a few minutes.' };

type AuthError = { status?: number; code?: string } | null;

/** The slice of the Supabase server client this flow uses (mocked in tests). */
export type ResetClient = {
  auth: { resetPasswordForEmail(email: string): Promise<{ error: AuthError }> };
};

export type ResetResult = { status: number; body: { ok: true } | { error: LoginError } };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fail = (status: number, error: LoginError): ResetResult => ({ status, body: { error } });

/** Emails a recovery link (Reset Password template → `/auth/confirm?token_hash=…&type=recovery` → `/set-password`).
 * Every Supabase answer to a valid email gets the same reply, so the form never reveals who has an account:
 * only a real account reaches the send, so a rate limit or a send failure would itself mean the email exists. */
export async function requestReset(supabase: ResetClient | null, body: unknown): Promise<ResetResult> {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>).email : undefined;
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) return fail(400, INVALID_EMAIL_ERROR);
  if (!supabase) return fail(503, RESET_UNAVAILABLE);
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error && error.code !== 'user_not_found') console.warn(`forgot-password: reset email not sent (${error.status ?? '-'} ${error.code ?? '-'})`); // no email in logs
  return { status: 200, body: { ok: true } };
}
