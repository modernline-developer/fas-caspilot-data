'use client';
import { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormField, Page } from '@/components/layout';
import { Wordmark } from '@/components/shell/ShellFrame';
import { PasswordChecklist } from '@/components/auth/PasswordChecklist';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ORGANIZATION_NAME } from '@/lib/branding';
import { validatePassword } from '@/lib/auth/password-rules';
import { EXPIRED_LINK_ERROR, SET_PASSWORD_UNAVAILABLE, WEAK_PASSWORD_ERROR } from '@/lib/auth/set-password';
import type { LoginError } from '@/lib/auth/login-errors';

export default function SetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<LoginError | null>(null);
  const [errorCount, setErrorCount] = useState(0); // the same error constant twice is one reference; the count re-runs the focus effect
  // Middleware sends anyone without a fresh invite or recovery session to `?error=link`; `/auth/confirm` does too for a bad link.
  const [expiredOnSave, setExpiredOnSave] = useState(false);
  const expired = use(searchParams).error === 'link' || expiredOnSave;
  const [loading, setLoading] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const shown = expired ? EXPIRED_LINK_ERROR : error;
  useEffect(() => { if (shown) alertRef.current?.focus(); }, [shown, errorCount]);
  const fail = (e: LoginError) => { setError(e); setErrorCount((n) => n + 1); };
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    if (!validatePassword(password).valid) return fail(WEAK_PASSWORD_ERROR);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/set-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const data = (await res.json().catch(() => null)) as { ok?: true; home?: string; error?: LoginError } | null;
      if (res.ok && data?.ok) { router.push(data.home ?? '/'); router.refresh(); }
      else if (res.status === 401) setExpiredOnSave(true);
      else fail(data?.error ?? SET_PASSWORD_UNAVAILABLE);
    } catch { fail(SET_PASSWORD_UNAVAILABLE); } finally { setLoading(false); }
  }
  return (
    <Page>
      <div data-slot="login-main" className="mx-auto w-full max-w-md">
        <div data-slot="login-card">
          <div data-slot="login-brand"><Wordmark /><p data-slot="org">{ORGANIZATION_NAME}</p></div>
          <h1>Set your password</h1>
          <p data-slot="login-subtitle">Choose a password to finish setting up your account. You will use it with your email to sign in.</p>
          {shown ? (
            <Alert variant="destructive" ref={alertRef} tabIndex={-1} data-reason={expired ? 'expired-link' : undefined}>
              <AlertTitle>{shown.title}</AlertTitle>
              <AlertDescription>{shown.hint}</AlertDescription>
            </Alert>
          ) : null}
          {expired ? (
            <>
              <Link href="/forgot-password" data-slot="login-forgot" className="text-primary underline">Email me a new reset link</Link>
              <Link href="/login" data-slot="login-help" className="text-primary underline">Go to sign in</Link>
            </>
          ) : (
            <form onSubmit={handleSubmit} data-slot="login-form" noValidate>
              <FormField label="New password" htmlFor="new-password">
                <div data-slot="password-row">
                  <Input id="new-password" type={show ? 'text' : 'password'} autoComplete="new-password" aria-describedby="password-rules" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <button type="button" data-slot="password-toggle" aria-pressed={show} aria-controls="new-password" onClick={() => setShow(!show)}>
                    {show ? 'Hide' : 'Show'}
                    <span className="sr-only"> password</span>
                  </button>
                </div>
                <PasswordChecklist id="password-rules" password={password} />
              </FormField>
              <Button type="submit" size="lg" data-slot="login-submit" disabled={loading}>{loading ? 'Saving…' : 'Save password'}</Button>
            </form>
          )}
        </div>
      </div>
    </Page>
  );
}
