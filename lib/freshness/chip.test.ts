import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakePostgrest } from '@/tests/fixtures/postgrest-fake';
import { loadTopBarChip } from './chip';

describe('top-bar freshness chip', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the chip from the caller when the service role is unset', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const tables = {
      source_registry: [{ id: 's', name: 'census-sahie', cadence: 'annual', status: 'active', owner: 'Census', last_success_at: null }],
      ingest_run: [],
    };
    expect(await loadTopBarChip(fakePostgrest(tables), new Date('2026-10-18T12:00:00Z'))).toEqual({ status: 'not_published', label: 'Not published' });
  });

  it('the shell shares one verified user with the page and does not load the chip', () => {
    const loader = readFileSync('components/shell/ShellLoader.tsx', 'utf8');
    expect(loader).toContain('getVerifiedUser');
    expect(loader).not.toContain('FreshnessChipSlot');
    expect(loader).not.toContain('FreshnessPage.load');
  });
});
