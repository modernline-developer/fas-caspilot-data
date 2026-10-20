import { NextRequest, NextResponse } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/middleware', () => ({
  updateSession: async () => ({ response: NextResponse.next(), user: null }),
}));

import { middleware } from '@/middleware';

describe('encoded /api paths (#94)', () => {
  it('returns 404 and does not rewrite or redirect', async () => {
    for (const path of ['/api/ingest/%73ahie', '/api/%68ealth', '/api/auth/%6cogin']) {
      const res = await middleware(new NextRequest(`http://127.0.0.1:3000${path}`));
      expect(res.status, path).toBe(404);
      expect(res.headers.get('location'), path).toBeNull();
      expect(res.headers.get('x-middleware-rewrite'), path).toBeNull();
    }
  });

  it('does not 404 the unencoded ingest route or skip the packets login redirect', async () => {
    const sahie = await middleware(new NextRequest('http://127.0.0.1:3000/api/ingest/sahie'));
    expect(sahie.status).not.toBe(404);
    expect(sahie.headers.get('location')).toBeNull();
    const packets = await middleware(new NextRequest('http://127.0.0.1:3000/api/packets/export'));
    expect(packets.status).toBe(307);
    expect(packets.headers.get('location')).toContain('/login');
  });
});
