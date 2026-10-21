import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { reconcileSessionClaims } from '@/lib/auth/session-claims';
import { authCookieOptions, requestCookieContext, withAuthCookieOptions } from '@/lib/auth/cookie-options';

export async function updateSession(request: NextRequest, withAmr = false, guard = true) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return { response, user: null, amr: undefined, stale: false };
  }
  const ctx = requestCookieContext(request);
  const supabase = createServerClient(url, key, {
    cookieOptions: authCookieOptions(ctx),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, withAuthCookieOptions(options, ctx));
        });
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  // RLS reads role/org_id from the access token; a token older than the user record shows an empty app (stale-claims incident).
  if (user && guard && (await reconcileSessionClaims(supabase.auth, user.app_metadata)) === 'stale') {
    return { response, user: null, amr: undefined, stale: true };
  }
  const amr: unknown = user && withAmr ? (await supabase.auth.getClaims()).data?.claims.amr : undefined; // set-password routes only
  return { response, user, amr, stale: false };
}
