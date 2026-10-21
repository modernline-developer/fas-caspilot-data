import { AhrfHttp, loadAhrfPoints } from '@/lib/ahrf/share';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Shared derived AHRF CSV for admin, staff, and board. audience=staff adds suppressed raw counts. */
export async function GET(request: Request): Promise<Response> {
  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  const role = user ? String(user.app_metadata?.role ?? '') : null;
  const audience = new URL(request.url).searchParams.get('audience');
  const staff = role === 'admin' || role === 'staff';
  const rows = client && (staff || (role === 'board_viewer' && audience !== 'staff')) ? await loadAhrfPoints(client) : [];
  return AhrfHttp.export(role, audience, rows);
}
