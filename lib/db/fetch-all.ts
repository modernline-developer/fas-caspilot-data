import type { SupabaseClient } from '@supabase/supabase-js';

/** Must equal PostgREST's `max_rows` (supabase/config.toml and the hosted default: 1000); `fetchAll` stops on a short page. */
export const PAGE_SIZE = 1000;
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/**
 * Every row of a read, page by page, so PostgREST's `max_rows` cap never truncates it.
 * `page(from, to)` must apply `.range(from, to)` after a total order on a unique column (e.g. `.order('id')`).
 * A page shorter than `size` is the last one, so a table under the cap costs one request; `size` must not exceed the server cap.
 */
export async function fetchAll<T>(page: (from: number, to: number) => Page<T>, size = PAGE_SIZE): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await page(out.length, out.length + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < size) return out;
  }
}

/**
 * Newest vintage per source in one read of the `public_indicator_latest_vintage` view (one row per source, year-aware
 * order in SQL), so neither the row cap nor the text order across sources (`FY2026` sorts above `2024`) decides it.
 */
export async function latestVintages(client: SupabaseClient): Promise<{ source_id: string; vintage: string }[]> {
  const { data, error } = await client.from('public_indicator_latest_vintage').select('source_id,vintage');
  if (error) throw new Error(error.message);
  return (data ?? []) as { source_id: string; vintage: string }[];
}
