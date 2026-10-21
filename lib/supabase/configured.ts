/** Whether the browser has the public Supabase settings, without loading supabase-js: /login signs in through
 * /api/auth/login and only needs this flag, so it does not ship the ~200 KB client (#405). */
export const supabaseConfigured = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
