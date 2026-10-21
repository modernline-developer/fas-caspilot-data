import { type NextRequest, NextResponse } from 'next/server';
import { staleGuardMode } from '@/lib/auth/session-claims';
import { updateSession } from '@/lib/supabase/middleware';
import { authCookieOptions, requestCookieContext } from '@/lib/auth/cookie-options';
import { EXPIRED_LINK_ERROR, isLinkSession } from '@/lib/auth/set-password';
import { canonicalizePath, hadSession, isNoroleAllowed, isPublicRoute, isRouteAllowed, matchGuardedPrefix, roleHome, signedInLoginTarget, type UserRole } from '@/lib/auth/role-guards';

function deny(request: NextRequest, from: NextResponse, pathname: string): NextResponse {
  const forbidden = new URL('/403', request.url);
  forbidden.searchParams.set('from', pathname);
  return withCookies(request, from, NextResponse.rewrite(forbidden, { status: 403 }));
}

function toLogin(request: NextRequest, from: NextResponse, pathname: string): NextResponse {
  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('redirect', pathname + request.nextUrl.search);
  if (hadSession(request.cookies.getAll().map((c) => c.name))) {
    loginUrl.searchParams.set('reason', 'expired');
  }
  return withCookies(request, from, NextResponse.redirect(loginUrl));
}

export async function middleware(request: NextRequest) {
  const rawPath = request.nextUrl.pathname;
  const canonical = canonicalizePath(rawPath);
  const linkRoute = canonical === '/set-password' || canonical === '/api/auth/set-password';
  const guard = staleGuardMode(canonical ?? rawPath);
  const { response, user, amr, stale } = await updateSession(request, linkRoute, guard !== 'skip');
  if (stale && guard === 'json') {
    return withCookies(request, response, NextResponse.json({ error: 'session_stale' }, { status: 401 }));
  }
  // Signed out above; /login is skipped by the guard, so the redirect cannot loop.
  if (stale) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('reason', 'stale');
    return withCookies(request, response, NextResponse.redirect(loginUrl));
  }
  // A percent-encoded /api path must not be rewritten onto a real route. Next has
  // answered these with a generic 500; fail closed with 404. Page paths stay decoded.
  if (rawPath.startsWith('/api/') && rawPath.includes('%')) {
    return withCookies(request, response, new NextResponse(null, { status: 404 }));
  }
  const userRole = (user?.app_metadata?.role as UserRole) || null;

  if (canonical === null) {
    return withCookies(request, response, new NextResponse(null, { status: 400 }));
  }

  // Only a fresh invite or recovery session reaches the set-password form or API; anyone else sees the expired-link notice.
  if (linkRoute && !isLinkSession(amr) && !(canonical === '/set-password' && request.nextUrl.searchParams.get('error') === 'link')) {
    return withCookies(request, response, canonical === '/set-password' ? NextResponse.redirect(new URL('/set-password?error=link', request.url)) : NextResponse.json({ error: EXPIRED_LINK_ERROR }, { status: 401 }));
  }
  if (canonical === '/login' && user) {
    const target = signedInLoginTarget(userRole, request.nextUrl.searchParams.get('redirect'), request.nextUrl.origin);
    return withCookies(request, response, NextResponse.redirect(new URL(target, request.url)));
  }

  // #73: the no-role "Account not set up" page answers 403 even when /403 is opened directly.
  if (user && roleHome(userRole) === null && canonical === '/403') {
    const page = request.nextUrl.clone();
    page.pathname = '/403';
    return withCookies(request, response, NextResponse.rewrite(page, { status: 403 }));
  }
  if (user && roleHome(userRole) === null && !isNoroleAllowed(canonical)) {
    return deny(request, response, rawPath);
  }

  if (isPublicRoute(canonical)) {
    return response;
  }

  if (!user) {
    return toLogin(request, response, rawPath);
  }

  const home = roleHome(userRole);
  if (canonical === '/' && home) {
    return withCookies(request, response, NextResponse.redirect(new URL(home, request.url)));
  }

  const isGuarded = matchGuardedPrefix(canonical) !== null || canonical === '/';
  if (isGuarded && !isRouteAllowed(canonical, userRole)) {
    return deny(request, response, rawPath);
  }

  if (canonical !== rawPath) {
    const dest = request.nextUrl.clone();
    dest.pathname = canonical;
    return withCookies(request, response, NextResponse.rewrite(dest));
  }

  return response;
}

function withCookies(request: NextRequest, from: NextResponse, to: NextResponse): NextResponse {
  const flags = authCookieOptions(requestCookieContext(request));
  for (const cookie of from.cookies.getAll()) {
    to.cookies.set({
      ...cookie,
      ...flags,
    });
  }
  return to;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
