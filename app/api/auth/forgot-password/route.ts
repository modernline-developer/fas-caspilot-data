import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { requestReset, RESET_UNAVAILABLE } from '@/lib/auth/forgot-password';

export async function POST(request: Request) {
  // JSON only: a cross-site form post cannot send this content type without a CORS preflight.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: RESET_UNAVAILABLE }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null); // requestReset answers 400 for a missing or bad body
  const result = await requestReset(await createClient(), body);
  return NextResponse.json(result.body, { status: result.status });
}
