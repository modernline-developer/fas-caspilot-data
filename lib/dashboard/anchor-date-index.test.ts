import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** #474 follow-up: the M4 anchor_date index migration keeps its version and can be re-applied safely. */
const file = 'supabase/migrations/20261020203000_m4_episodes_anchor_date_index.sql';

describe('m4 anchor_date index migration', () => {
  it(`${file} keeps its filename and uses non-concurrent CREATE INDEX IF NOT EXISTS`, () => {
    expect(existsSync(file)).toBe(true);
    const sql = readFileSync(file, 'utf8');
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS delivery_episode_anchor_date_idx\s+ON public\.delivery_episode \(\(COALESCE\(last_session_date, first_session_date\)\)\);/);
    expect(sql).not.toMatch(/CREATE INDEX delivery_episode_anchor_date_idx/);
    expect(sql).not.toMatch(/CONCURRENTLY/i);
  });
});
