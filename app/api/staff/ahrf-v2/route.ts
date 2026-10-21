import { AhrfHttp, loadAhrfPoints, loadV2Inputs } from '@/lib/ahrf/share';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/** Staff report: AHRF percents compared with the SAIPE and SAHIE inputs of need score v2. Weights stay as stored. */
export async function GET(): Promise<Response> {
  const client = await createClient();
  const user = client ? (await client.auth.getUser()).data.user : null;
  const role = user ? String(user.app_metadata?.role ?? '') : null;
  const denied = AhrfHttp.staffOnly(role);
  if (denied || !client) return denied ?? Response.json({ error: 'unavailable' }, { status: 503 });
  const [ahrf, inputs] = await Promise.all([loadAhrfPoints(client), loadV2Inputs(client)]);
  return AhrfHttp.crosscheck(role, ahrf, inputs);
}
