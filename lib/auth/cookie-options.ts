export type CookieContext = {
  url?: string | null;
  protocol?: string | null;
  forwardedProto?: string | null;
  nodeEnv?: string | null;
  vercel?: string | null;
};

export type AuthCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
};

function protocolOf(input: CookieContext): string | null {
  if (input.forwardedProto) {
    return input.forwardedProto.split(',')[0]?.trim().toLowerCase() ?? null;
  }
  if (input.protocol) {
    return input.protocol.replace(/:$/, '').toLowerCase();
  }
  if (input.url) {
    try {
      return new URL(input.url).protocol.replace(/:$/, '').toLowerCase();
    } catch {
      return null;
    }
  }
  return null;
}

export function envCookieContext(): CookieContext {
  return {
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
  };
}

export function requestCookieContext(request: {
  url: string;
  headers: { get(name: string): string | null };
}): CookieContext {
  return {
    url: request.url,
    forwardedProto: request.headers.get('x-forwarded-proto'),
    nodeEnv: process.env.NODE_ENV,
    vercel: process.env.VERCEL,
  };
}

/** Secure on https (including Vercel previews). Local http stays non-Secure. */
export function isSecureCookieContext(input: CookieContext = envCookieContext()): boolean {
  const proto = protocolOf(input);
  if (proto === 'http') {
    return false;
  }
  if (proto === 'https') {
    return true;
  }
  if (input.vercel) {
    return true;
  }
  return input.nodeEnv === 'production';
}

export function authCookieOptions(input: CookieContext = envCookieContext()): AuthCookieOptions {
  return {
    httpOnly: true,
    secure: isSecureCookieContext(input),
    sameSite: 'lax',
    path: '/',
  };
}

/** #84: @supabase/ssr sets session cookies for 400 days. Cap them at 7 days; the middleware re-sets them on every request,
 * so an active user stays signed in and an idle one signs in again. A removal (maxAge 0) is never stretched. */
export const AUTH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

export function withAuthCookieOptions<T extends object>(
  options: T | undefined,
  input: CookieContext = envCookieContext(),
): Omit<T, keyof AuthCookieOptions> & AuthCookieOptions {
  const maxAge = (options as { maxAge?: unknown } | undefined)?.maxAge;
  return {
    ...(options ?? ({} as T)),
    ...(typeof maxAge === 'number' && maxAge > AUTH_COOKIE_MAX_AGE ? { maxAge: AUTH_COOKIE_MAX_AGE } : {}),
    ...authCookieOptions(input),
  };
}
