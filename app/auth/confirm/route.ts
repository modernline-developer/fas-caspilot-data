import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

/** Invite and recovery email links land here (`?token_hash=…&type=invite|recovery`). The one-time token becomes the
 * cookie session server-side, as at sign-in, and the user goes on to choose a password. */
export async function GET(request: NextRequest) {
  const tokenHash = request.nextUrl.searchParams.get('token_hash');
  const type = request.nextUrl.searchParams.get('type');
  const supabase = await createClient();
  const ok = supabase && tokenHash && (type === 'invite' || type === 'recovery')
    && !(await supabase.auth.verifyOtp({ type: type as EmailOtpType, token_hash: tokenHash })).error;
  // Relative Location: request.url carries the dev server's bind address (0.0.0.0), which would drop the new cookie.
  return new NextResponse(null, { status: 303, headers: { Location: ok ? '/set-password' : '/set-password?error=link' } });
}
