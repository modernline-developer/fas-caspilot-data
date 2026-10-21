import { postFunder } from '@/lib/funders/http';
import { createClient } from '@/lib/supabase/server';

export const POST = async (request: Request): Promise<Response> => postFunder(request, await createClient());
