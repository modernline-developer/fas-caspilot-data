import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { setPassword, SET_PASSWORD_UNAVAILABLE } from '@/lib/auth/set-password';

export async function POST(request: Request) {
  // JSON only: a cross-site form post cannot send this content type without a CORS preflight.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: SET_PASSWORD_UNAVAILABLE }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null); // setPassword answers 400 for a missing or bad body
  const result = await setPassword(await createClient(), body);
  return NextResponse.json(result.body, { status: result.status });
}
