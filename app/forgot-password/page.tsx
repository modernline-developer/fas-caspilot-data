'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FormField, Page } from '@/components/layout';
import { Wordmark } from '@/components/shell/ShellFrame';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ORGANIZATION_NAME } from '@/lib/branding';
import { RESET_UNAVAILABLE } from '@/lib/auth/forgot-password';
import type { LoginError } from '@/lib/auth/login-errors';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<LoginError | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error || sent) alertRef.current?.focus(); }, [error, sent]);
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
      const data = (await res.json().catch(() => null)) as { ok?: true; error?: LoginError } | null;
      if (res.ok && data?.ok) setSent(true);
      else setError(data?.error ?? RESET_UNAVAILABLE);
    } catch {
      setError(RESET_UNAVAILABLE);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Page>
      <div data-slot="login-main" className="mx-auto w-full max-w-md">
        <div data-slot="login-card">
          <div data-slot="login-brand">
            <Wordmark />
            <p data-slot="org">{ORGANIZATION_NAME}</p>
          </div>
          <h1>Reset your password</h1>
          <p data-slot="login-subtitle">Enter the email you sign in with. We will email you a link to choose a new password.</p>
          {sent ? (
            <Alert variant="info" ref={alertRef} tabIndex={-1} data-reason="reset-sent">
              <AlertTitle>Check your email.</AlertTitle>
              <AlertDescription>If an account uses that email, a reset link is on its way. It works once, for 1 hour. Check your spam folder if it does not arrive.</AlertDescription>
            </Alert>
          ) : (
            <form onSubmit={handleSubmit} data-slot="login-form" noValidate>
              {error ? (
                <Alert variant="destructive" ref={alertRef} tabIndex={-1}>
                  <AlertTitle>{error.title}</AlertTitle>
                  <AlertDescription>{error.hint}</AlertDescription>
                </Alert>
              ) : null}
              <FormField label="Email" htmlFor="email">
                <Input id="email" type="email" autoComplete="email" placeholder="director@example.org" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </FormField>
              <Button type="submit" size="lg" data-slot="login-submit" disabled={loading}>{loading ? 'Sending…' : 'Email me a reset link'}</Button>
            </form>
          )}
          <Link href="/login" data-slot="login-help" className="text-primary underline">Back to sign in</Link>
        </div>
      </div>
    </Page>
  );
}
