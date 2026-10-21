import { handleFunderWatch } from '@/lib/funders/watch-http';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: Request): Promise<Response> {
  return handleFunderWatch(request);
}
