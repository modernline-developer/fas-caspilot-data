import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { assertLocal, checkPath, main, parseArgs } from '../../scripts/funders-seed.mjs';
import { parseSeed } from './seed';

// Synthetic fixtures only (tests/fixtures/funders); real files stay outside the repo.
const FIX = join(__dirname, '..', '..', 'tests', 'fixtures', 'funders');
const FJ = join(FIX, 'funders.json'), SJ = join(FIX, 'strategies.json');
const funders = readFileSync(FJ, 'utf8'), strategies = readFileSync(SJ, 'utf8');
const ORG = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const S = (o: unknown) => JSON.stringify(o);

describe('funders seed parsing (issue #503)', () => {
  it('parses the synthetic fixtures', () => {
    const p = parseSeed(funders, strategies);
    expect(p.errors).toEqual([]);
    expect(p.funders.map((f) => [f.slug, f.name, f.type, f.website_url, f.source])).toEqual([['synthetic-family-fund', 'Synthetic Family Fund', 'family', 'https://example.org/', 'synthetic fixture'], ['example-widgets-co', 'Example Widgets Co', 'business', null, null]]);
    expect(p.strategies.map((s) => [s.slug, s.sections.length, s.rank, s.recommended_action])).toEqual([[null, 1, null, null], ['synthetic-family-fund', 1, 1, 'Send a fictional note.']]);
  });
  it('is all-or-nothing and never echoes the text', () => {
    const p = parseSeed(S([{ slug: 'a', name: 'A', type: 'family', ein: '12-3456789' }]), S({ general: null, funders: [{ slug: 'nobody', sections: [] }] }));
    expect([p.funders, p.strategies]).toEqual([[], []]);
    expect(p.errors.join(' ')).not.toMatch(/12-3456789/);
    expect(p.errors).toEqual(['funders.json entry 1: unknown field(s) ein', 'strategies.json funders entry 1: slug must match a funder in funders.json']);
    expect(parseSeed(funders, S({ general: { sections: [{ heading: 1 }] }, funders: [] })).errors).toEqual(['strategies.json general: sections must be up to 50 {heading, body_markdown} strings']);
    expect(parseSeed(funders, 'nope').errors).toEqual(['strategies.json is not valid JSON']);
    expect(parseSeed(funders, '[]').errors).toEqual(['strategies.json must be { general, funders: [...] }']);
    expect(parseSeed('{}', S({ funders: [] })).errors).toEqual(['funders.json must be an array']);
    const two = JSON.parse(funders);
    expect(parseSeed(S([...two, { ...two[0], slug: 'other' }]), S({ funders: [] })).errors).toEqual(['funders.json has duplicate names']);
    expect(parseSeed(S([two[0], { ...two[1], slug: two[0].slug }]), S({ funders: [] })).errors).toEqual(['funders.json has duplicate slugs']);
    expect(parseSeed(S([{ ...two[0], slug: 'Bad Slug' }]), S({ funders: [] })).errors[0]).toMatch(/slug must be/);
    expect(parseSeed(S([{ ...two[0], type: 'alien' }]), S({ funders: [] })).errors).toEqual(['funders.json entry 1: type is invalid']);
    const dup = { slug: two[0].slug, sections: [] };
    expect(parseSeed(funders, S({ funders: [dup, dup] })).errors[0]).toMatch(/duplicate strategy/);
    expect(parseSeed(funders, S({ funders: [{ ...dup, rank: 1.5 }] })).errors[0]).toMatch(/rank must be a whole number/);
  });
});

describe('funders seed script', () => {
  it('takes two JSON paths from args or FUNDERS_JSON / STRATEGIES_JSON, and an org uuid', () => {
    expect(parseArgs(['a.json', 'b.json', '--org', ORG, '--dry-run'])).toEqual({ funders: 'a.json', strategies: 'b.json', org: ORG, dryRun: true });
    expect(parseArgs(['--org', ORG], { FUNDERS_JSON: 'f.json', STRATEGIES_JSON: 's.json' })).toEqual({ funders: 'f.json', strategies: 's.json', org: ORG, dryRun: false });
    expect(() => parseArgs(['a.json', '--org', ORG])).toThrow(/Usage/);
    expect(() => parseArgs(['a.json', 'b.json', '--org', 'fas'])).toThrow(/Usage/);
  });
  it('refuses repo files outside tests/fixtures and any hosted database', () => {
    expect(() => checkPath(join(__dirname, 'seed.ts'))).toThrow(/outside the repo/);
    expect(checkPath(FJ)).toContain('funders.json');
    expect(() => assertLocal('https://abc.supabase.co')).toThrow(/must be local/);
    expect(() => assertLocal(undefined)).toThrow();
    expect(() => assertLocal('http://127.0.0.1:54321')).not.toThrow();
  });
  it('a dry run parses the fixtures and writes nothing, without any database env', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main(['--org', ORG, '--dry-run'], { FUNDERS_JSON: FJ, STRATEGIES_JSON: SJ } as unknown as NodeJS.ProcessEnv);
    expect(log).toHaveBeenCalledWith('2 funders, 2 strategies ok (dry run, nothing written)');
    await expect(main([FJ, SJ, '--org', ORG], { SUPABASE_URL: 'https://x.supabase.co' } as unknown as NodeJS.ProcessEnv)).rejects.toThrow(/must be local/);
    log.mockRestore();
  });
});

describe('funders seed upsert (#515)', () => {
  it('upserts on org + name_key, leaves blank fields out so stored values are kept, and replaces strategies', async () => {
    const calls: unknown[][] = [];
    const chain = (name: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ['delete', 'eq', 'is', 'select']) q[m] = (...a: unknown[]) => { calls.push([name, m, ...a]); return q; };
      q.upsert = (...a: unknown[]) => { calls.push([name, 'upsert', ...a]); return q; };
      q.insert = async (...a: unknown[]) => { calls.push([name, 'insert', ...a]); return { error: null }; };
      q.single = async () => ({ data: { id: `id-${calls.length}` }, error: null });
      q.then = (res: (v: unknown) => void) => res({ error: null });
      return q;
    };
    const db = { from: chain };
    const { upsertFunders, saveStrategies } = await import('../../scripts/funders-seed.mjs');
    const plan = parseSeed(funders, strategies);
    const ids = await upsertFunders(db, ORG, plan.funders);
    const ups = calls.filter((c) => c[1] === 'upsert');
    expect(ups.map((c) => c[3])).toEqual([{ onConflict: 'org_id,name_key' }, { onConflict: 'org_id,name_key' }]);
    expect(ups[1][2]).toEqual({ slug: 'example-widgets-co', name: 'Example Widgets Co', type: 'business', org_id: ORG });
    expect(ids.size).toBe(2);
    await saveStrategies(db, ORG, plan.strategies, ids);
    expect(calls.filter((c) => c[0] === 'funder_strategies' && c[1] === 'insert').map((c) => (c[2] as { funder_id: unknown }).funder_id)).toEqual([null, ids.get('synthetic-family-fund')]);
  });
});
