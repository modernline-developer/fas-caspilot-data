import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({ role: null as string | null, signedIn: true }));
vi.mock('@/lib/supabase/middleware', () => ({
  updateSession: async () => ({
    response: NextResponse.next(),
    user: session.signedIn ? { id: 'synthetic-user', app_metadata: session.role ? { role: session.role } : {} } : null,
  }),
}));

import { middleware } from '@/middleware';

const get = (path: string) => middleware(new NextRequest(`http://127.0.0.1:3000${path}`));

describe('no-role "Account not set up" page status (#73)', () => {
  beforeEach(() => { session.role = null; session.signedIn = true; });

  it('answers 403 when a no-role user opens /403 directly', async () => {
    for (const path of ['/403', '/403?from=%2Fstaff']) {
      const res = await get(path);
      expect(res.status, path).toBe(403);
      expect(res.headers.get('location'), path).toBeNull();
      expect(new URL(res.headers.get('x-middleware-rewrite') ?? '').pathname, path).toBe('/403');
    }
  });

  it('still answers 403 when a no-role user is denied a guarded page', async () => {
    const res = await get('/staff');
    expect(res.status).toBe(403);
    expect(res.headers.get('x-middleware-rewrite')).toContain('/403?from=%2Fstaff');
  });

  it('leaves /403 alone for a signed-out visitor and a user with a role', async () => {
    session.signedIn = false;
    expect((await get('/403')).status).toBe(200);
    session.signedIn = true;
    session.role = 'staff';
    expect((await get('/403')).status).toBe(200);
  });
});
