import { RollbackHttp, intakeRoute } from '@/lib/intake/commit-http';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';
export const POST = intakeRoute(RollbackHttp, createClient, createServiceClient);
