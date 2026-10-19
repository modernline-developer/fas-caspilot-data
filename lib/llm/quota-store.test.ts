import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryQuotaStore, OpenRouterGuard, type QuotaStore } from './guard';
import { defaultQuotaStore, SupabaseQuotaStore } from './quota-store';

// A stubbed rpc only: no database, no network, no real keys. Dead code since D-003 (2026-10-18); deleted in the next PR of the train.
const rpcClient = (result: { data: unknown; error: { code?: string; message: string } | null } | Error) => {
  const rpc = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return { rpc, db: { rpc } as unknown as SupabaseClient };
};

afterEach(() => vi.unstubAllEnvs());

describe('SupabaseQuotaStore (F-508a2)', () => {
  it('calls llm_reserve with the provider and both caps and returns its answer', async () => {
    const { rpc, db } = rpcClient({ data: true, error: null });
    const store = new SupabaseQuotaStore(db, { rpm: 18, daily: 45 });
    expect(await store.reserve('openrouter')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('llm_reserve', { p_provider: 'openrouter', p_rpm_limit: 18, p_daily_limit: 45 });
    const full = new SupabaseQuotaStore(rpcClient({ data: false, error: null }).db, { rpm: 18, daily: 45 });
    expect(await full.reserve('openrouter')).toBe(false);
  });

  it('throws on a database error, naming the code only', async () => {
    const store = new SupabaseQuotaStore(rpcClient({ data: null, error: { code: '42501', message: 'permission denied' } }).db);
    await expect(store.reserve('openrouter')).rejects.toThrow('llm_reserve failed: 42501');
  });

  it('a store that throws synchronously also fails closed', async () => {
    const broken: QuotaStore = {
      reserve: () => {
        throw new Error('boom');
      },
    };
    expect(await new OpenRouterGuard(broken).admit('meta-llama/llama-3.3-70b-instruct:free')).toBe('openrouter_quota_unavailable');
  });

});

describe('defaultQuotaStore: store selection', () => {
  it('uses Postgres when the server has the Supabase URL and service-role key', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'not-a-secret');
    expect(defaultQuotaStore()).toBeInstanceOf(SupabaseQuotaStore);
  });

  it.each([
    ['no service-role key', { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' }],
    ['no URL', { NEXT_PUBLIC_SUPABASE_URL: '', SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: 'not-a-secret' }],
  ])('falls back to the in-memory store with %s', (_, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    expect(defaultQuotaStore()).toBeInstanceOf(MemoryQuotaStore);
  });
});
