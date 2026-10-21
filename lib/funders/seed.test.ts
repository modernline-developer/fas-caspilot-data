import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { assertLocal, checkPath, main, parseArgs } from '../../scripts/funders-seed.mjs';
import { parseSeed } from './seed';

// Synthetic fixtures only (tests/fixtures/funders); real files stay outside the repo.
const FIX = join(__dirname, '..', '..', 'tests', 'fixtures', 'funders');
const csv = readFileSync(join(FIX, 'funders.csv'), 'utf8'), json = readFileSync(join(FIX, 'strategies.json'), 'utf8');
const ORG = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

describe('funders seed parsing (issue #503)', () => {
  it('parses the synthetic fixtures', () => {
    const p = parseSeed(csv, json);
    expect(p.errors).toEqual([]);
    expect(p.funders.map((f) => [f.name, f.type, f.website_url])).toEqual([['Synthetic Family Fund', 'family', 'https://example.org/'], ['Example Widgets Co', 'business', null]]);
    expect(p.strategies.map((s) => [s.funder, s.sections.length])).toEqual([[null, 1], ['Synthetic Family Fund', 1]]);
  });
  it('is all-or-nothing and never echoes the text', () => {
    const p = parseSeed('name,type,ein\r\nA,family,12-3456789\r\n', '[{"funder":"Nobody","sections":[]}]');
    expect([p.funders, p.strategies]).toEqual([[], []]);
    expect(p.errors.join(' ')).not.toMatch(/12-3456789/);
    expect(parseSeed(csv, '[{"funder":null,"sections":[{"heading":1}]}]').errors).toEqual(['strategies.json entry 1: sections must be up to 50 {heading, body_markdown} strings']);
    expect(parseSeed(csv, 'nope').errors).toEqual(['strategies.json is not valid JSON']);
    expect(parseSeed(`${csv}Synthetic Family Fund,family,,,\r\n`, '[]').errors).toEqual(['funders.csv has duplicate names']);
    expect(parseSeed(csv, '[{"funder":null,"sections":[]},{"funder":null,"sections":[]}]').errors[0]).toMatch(/duplicate strategy/);
  });
});

describe('funders seed script', () => {
  it('needs two files and an org uuid', () => {
    expect(parseArgs(['a.csv', 'b.json', '--org', ORG, '--dry-run'])).toEqual({ csv: 'a.csv', json: 'b.json', org: ORG, dryRun: true });
    expect(() => parseArgs(['a.csv', '--org', ORG])).toThrow(/Usage/);
    expect(() => parseArgs(['a.csv', 'b.json', '--org', 'fas'])).toThrow(/Usage/);
  });
  it('refuses repo files outside tests/fixtures and any hosted database', () => {
    expect(() => checkPath(join(__dirname, 'seed.ts'))).toThrow(/outside the repo/);
    expect(checkPath(join(FIX, 'funders.csv'))).toContain('funders.csv');
    expect(() => assertLocal('https://abc.supabase.co')).toThrow(/must be local/);
    expect(() => assertLocal(undefined)).toThrow();
    expect(() => assertLocal('http://127.0.0.1:54321')).not.toThrow();
  });
  it('a dry run parses the fixtures and writes nothing, without any database env', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await main([join(FIX, 'funders.csv'), join(FIX, 'strategies.json'), '--org', ORG, '--dry-run'], {} as NodeJS.ProcessEnv);
    expect(log).toHaveBeenCalledWith('2 funders, 2 strategies ok (dry run, nothing written)');
    await expect(main([join(FIX, 'funders.csv'), join(FIX, 'strategies.json'), '--org', ORG], { SUPABASE_URL: 'https://x.supabase.co' } as unknown as NodeJS.ProcessEnv)).rejects.toThrow(/must be local/);
    log.mockRestore();
  });
});
