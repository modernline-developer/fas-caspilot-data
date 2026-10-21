import { createServerClient } from '@supabase/ssr';
import type { User } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { authCookieOptions, withAuthCookieOptions } from '@/lib/auth/cookie-options';

/** One verified user per server render. Middleware still calls `getUser()` for the route guard; this dedupes the layout and the page. */
export const getVerifiedUser = cache(async (): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; user: User | null }> => {
  const supabase = await createClient();
  if (!supabase) return { supabase: null, user: null };
  const { data: { user } } = await supabase.auth.getUser();
  return { supabase, user };
});

export async function createClient() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return null;
  }
  const ctx = {
    forwardedProto: headerStore.get('x-forwarded-proto'),
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
  };
  return createServerClient(url, key, {
    cookieOptions: authCookieOptions(ctx),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, withAuthCookieOptions(options, ctx));
          });
        } catch {
          /* Server Components cannot set cookies */
        }
      },
    },
  });
}
