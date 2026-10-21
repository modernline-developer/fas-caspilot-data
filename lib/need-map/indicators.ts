import type { SupabaseClient } from '@supabase/supabase-js';
import { cache } from 'react';
import { fetchAll } from '../db/fetch-all';
import type { IndicatorRow } from './query';

/** Newest vintage per indicator code, Utah counties only (`public_indicator_current`). One read per request, shared by the need map, methodology, and packets. */
export const loadCurrentIndicators = cache(async (client: SupabaseClient): Promise<IndicatorRow[]> =>
  fetchAll<IndicatorRow>((from, to) =>
    client.from('public_indicator_current').select('source_id,indicator_code,geo_fips,value,moe,unit,vintage').order('indicator_code').order('geo_fips').order('source_id').range(from, to)));
