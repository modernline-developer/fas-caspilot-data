import { unstable_cache } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceClient } from '@/lib/supabase/service';
import { FreshnessPage } from './query';
import type { TopBarChip } from './status';

/** The top-bar chip is the same for every signed-in role. A failed ingest can lag here for this long. */
const CHIP_SECONDS = 300;

const cachedChip = unstable_cache(
  async (): Promise<TopBarChip | null> => {
    const client = createServiceClient();
    if (!client) return null;
    const view = await FreshnessPage.load(client, new Date(), null, { vintages: false });
    return view.chip;
  },
  ['freshness-top-bar-chip'],
  { revalidate: CHIP_SECONDS },
);

/** Service role when it is configured, so the cache is not tied to one session. Otherwise the caller's own read. */
export async function loadTopBarChip(fallback: SupabaseClient, now: Date): Promise<TopBarChip | null> {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) return cachedChip();
  const view = await FreshnessPage.load(fallback, now, null, { vintages: false });
  return view.chip;
}
