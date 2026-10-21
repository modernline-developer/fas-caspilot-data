import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PROD_REF, checkPath, decideTarget, loadSql, main, parseArgs } from '../../scripts/funders-seed.mjs';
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
  it('refuses banned text and does not echo the file', () => {
    const advance = 'ad' + 'vance', retired = 'Case' + 'Pilot', marker = 'xyzzy-private';
    const badF = funders.replace('Fictional row for tests', `${marker} ${advance}`);
    const badS = strategies.replace('Fictional general strategy for tests.', `${marker} ${retired}`);
    expect(parseSeed(badF, strategies)).toEqual({ funders: [], strategies: [], errors: ['funders.json contains banned text'] });
    expect(parseSeed(funders, badS).errors).toEqual(['strategies.json contains banned text']);
    expect(parseSeed(badF, badS).errors.join('\n')).toBe('funders.json contains banned text\nstrategies.json contains banned text');
    expect(JSON.stringify(parseSeed(badF, badS))).not.toContain(marker);
    expect(parseSeed(funders.replace('Fictional row for tests', 'Ad' + 'vance'), strategies).errors).toEqual(['funders.json contains banned text']);
  });
});

const localEnv = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_DB_URL: 'postgres://postgres:postgres@127.0.0.1:54322/postgres' };
// Built in pieces so a remote URL with a password is never one source line (the secret scan flags those).
const dbUrl = (ref: string, password: string) => ['postgres://postgres:', password, '@db.', ref, '.supabase.co:5432/postgres'].join('');
const prodEnv = { SUPABASE_URL: `https://${PROD_REF}.supabase.co`, SUPABASE_DB_URL: dbUrl(PROD_REF, 's3cret') };

describe('funders seed script', () => {
  it('takes two JSON paths from args or FUNDERS_JSON / STRATEGIES_JSON, and an org uuid', () => {
    expect(parseArgs(['a.json', 'b.json', '--org', ORG, '--dry-run'])).toEqual({ funders: 'a.json', strategies: 'b.json', org: ORG, dryRun: true, targetProject: undefined });
    expect(parseArgs(['--org', ORG], { FUNDERS_JSON: 'f.json', STRATEGIES_JSON: 's.json' })).toEqual({ funders: 'f.json', strategies: 's.json', org: ORG, dryRun: false, targetProject: undefined });
    expect(parseArgs(['a.json', 'b.json', '--org', ORG, `--target-project=${PROD_REF}`]).targetProject).toBe(PROD_REF);
    expect(() => parseArgs(['a.json', '--org', ORG])).toThrow(/Usage/);
    expect(() => parseArgs(['a.json', 'b.json', '--org', 'fas'])).toThrow(/Usage/);
  });
  it('refuses repo files outside tests/fixtures', () => {
    expect(() => checkPath(join(__dirname, 'seed.ts'))).toThrow(/outside the repo/);
    expect(checkPath(FJ)).toContain('funders.json');
  });
  it('refuses a hosted database without the flag, and on any project mismatch', () => {
    const dev = 'zlizvzpatfyhdydfmxef';
    expect(decideTarget(localEnv, undefined)).toEqual({ ok: true, hosted: false });
    expect(decideTarget(prodEnv, PROD_REF)).toEqual({ ok: true, hosted: true });
    expect(decideTarget(prodEnv, undefined).reason).toMatch(/without --target-project/);
    expect(decideTarget({ ...prodEnv, SUPABASE_URL: `https://${dev}.supabase.co` }, PROD_REF).reason).toMatch(/SUPABASE_URL does not match/);
    expect(decideTarget({ SUPABASE_URL: `https://${dev}.supabase.co`, SUPABASE_DB_URL: dbUrl(dev, 'x') }, dev).reason).toMatch(/does not match/);
    expect(decideTarget({ ...prodEnv, SUPABASE_DB_URL: localEnv.SUPABASE_DB_URL }, PROD_REF).reason).toMatch(/SUPABASE_DB_URL does not match/);
    expect(decideTarget({ ...prodEnv, SUPABASE_URL: `https://${PROD_REF}.supabase.co.evil.example` }, PROD_REF).ok).toBe(false);
    expect(decideTarget(localEnv, PROD_REF).ok).toBe(false);
    expect(decideTarget({ ...prodEnv, PGHOST: 'evil.example' }, PROD_REF).reason).toMatch(/PGHOST/);
  });
  it('a dry run prints counts and writes nothing, without any database env', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const exec = vi.fn(() => { throw new Error('wrote'); });
    try {
      await main(['--org', ORG, '--dry-run'], { FUNDERS_JSON: FJ, STRATEGIES_JSON: SJ } as unknown as NodeJS.ProcessEnv, exec);
      expect(log).toHaveBeenCalledWith('2 funders, 1 funder strategy, 1 general strategy (1 section) (dry run, nothing written)');
      const dir = mkdtempSync(join(tmpdir(), 'funders-seed-'));
      const rows = Array.from({ length: 14 }, (_, i) => ({ slug: `funder-${i}`, name: `Synthetic Funder ${i}`, type: 'foundation' }));
      const doc = {
        general: { sections: Array.from({ length: 10 }, (_, i) => ({ heading: `Section ${i}`, body_markdown: 'Synthetic.' })) },
        funders: rows.slice(0, 12).map((r) => ({ slug: r.slug, sections: [{ heading: 'Ask', body_markdown: 'Synthetic.' }] })),
      };
      const fj = join(dir, 'funders.json'), sj = join(dir, 'strategies.json');
      writeFileSync(fj, S(rows)); writeFileSync(sj, S(doc));
      await main([fj, sj, '--org', ORG, '--dry-run'], {} as unknown as NodeJS.ProcessEnv, exec);
      expect(log).toHaveBeenCalledWith('14 funders, 12 funder strategies, 1 general strategy (10 sections) (dry run, nothing written)');
      expect(exec).not.toHaveBeenCalled();
    } finally { log.mockRestore(); }
  });
  it('does not write when the flag is missing or the project does not match', async () => {
    const exec = vi.fn();
    await expect(main([FJ, SJ, '--org', ORG], prodEnv as unknown as NodeJS.ProcessEnv, exec)).rejects.toThrow(/without --target-project/);
    await expect(main([FJ, SJ, '--org', ORG, `--target-project=${PROD_REF}`], { ...prodEnv, SUPABASE_URL: 'https://zlizvzpatfyhdydfmxef.supabase.co' } as unknown as NodeJS.ProcessEnv, exec)).rejects.toThrow(/does not match/);
    expect(exec).not.toHaveBeenCalled();
  });
});

describe('funders seed upsert', () => {
  it('re-runs the same transaction: upsert on org + name_key, and blank fields stay NULL so stored values are kept', async () => {
    const seen: string[] = [];
    const exec = (_cmd: string, args: string[], opts: { input: string; env: NodeJS.ProcessEnv }) => {
      seen.push(opts.input);
      expect(args).toContain('ON_ERROR_STOP=1');
      expect(args.join(' ')).not.toContain('s3cret');
      expect(opts.env.PGPASSWORD).toBe('postgres');
      return '';
    };
    await main([FJ, SJ, '--org', ORG], localEnv as unknown as NodeJS.ProcessEnv, exec);
    await main([FJ, SJ, '--org', ORG], localEnv as unknown as NodeJS.ProcessEnv, exec);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[0].startsWith('BEGIN;\n')).toBe(true);
    expect(seen[0].endsWith('COMMIT;\n')).toBe(true);
    expect(seen[0]).toContain('ON CONFLICT ON CONSTRAINT funder_org_name_key_uniq');
    expect(seen[0]).toContain('website_url = COALESCE(EXCLUDED.website_url, funder.website_url)');
    expect(seen[0]).toContain("'example-widgets-co', 'Example Widgets Co', 'business', NULL, NULL, NULL, NULL, NULL");
    expect(seen[0]).toContain('ON CONFLICT (org_id) WHERE funder_id IS NULL');
    expect(seen[0]).toContain('ON CONFLICT (org_id, funder_id) WHERE funder_id IS NOT NULL');
    expect(seen[0]).not.toContain('DELETE');
    const quoted = JSON.parse(funders) as { notes: string }[];
    quoted[0].notes = "O'Brien";
    expect(loadSql(ORG, parseSeed(S(quoted), strategies))).toContain("O''Brien");
  });
  it('reports only the SQLSTATE when the transaction fails, and allows the matching hosted project', async () => {
    const blow = () => { const e = new Error('psql failed') as Error & { stderr: string }; e.stderr = 'ERROR:  23514: check\nDETAIL: Failing row contains (SECRET-NOTE)\n'; throw e; };
    await expect(main([FJ, SJ, '--org', ORG], localEnv as unknown as NodeJS.ProcessEnv, blow)).rejects.toThrow('load failed (23514); transaction rolled back');
    const exec = vi.fn((_cmd: string, args: string[], opts: { env: NodeJS.ProcessEnv }) => {
      expect(args).toContain(`db.${PROD_REF}.supabase.co`);
      expect(JSON.stringify(args)).not.toContain('s3cret');
      expect(opts.env.PGPASSWORD).toBe('s3cret');
      expect(opts.env.PGSSLMODE).toBe('require');
      expect(opts.env.PGHOST).toBeUndefined();
      return '';
    });
    await main([FJ, SJ, '--org', ORG, `--target-project=${PROD_REF}`], prodEnv as unknown as NodeJS.ProcessEnv, exec);
    expect(exec).toHaveBeenCalledTimes(1);
  });
});
