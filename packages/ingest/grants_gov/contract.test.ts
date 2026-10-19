import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, FIELDS, GrantsGov } from './index';

/** Recorded live from https://api.simpler.grants.gov/openapi.json on 2026-10-19 (see the file's `_recorded` header). The search
 * itself needs an API key this sandbox does not have, so the recorded contract is what the request and the parser are checked against. */
type Schema = { $ref?: string; properties?: Record<string, Schema>; items?: Schema; enum?: string[]; pattern?: string; required?: string[];
  maximum?: number; minimum?: number; minLength?: number; maxLength?: number; example?: unknown; type?: string | string[]; name?: string; in?: string };
const rec = JSON.parse(readFileSync('tests/fixtures/grants_gov/simpler-v1-openapi-recorded-2026-10-19.json', 'utf8')) as {
  _recorded: { unauthenticated_search: { status: number; body: unknown } }; securitySchemes: { ApiUserKeyAuth: Schema }; schemas: Record<string, Schema> };
const synthetic = JSON.parse(readFileSync('tests/fixtures/grants_gov/search.json', 'utf8')) as Record<string, unknown> & { data: Record<string, unknown>[] };
const S = (s: Schema): Schema => (s.$ref ? rec.schemas[s.$ref.split('/').pop()!] ?? {} : s);
const props = (name: string) => rec.schemas[name]!.properties!;

/** Problems with `value` against `schema` (subset of JSON Schema the request uses); empty means it fits. */
function check(value: unknown, schema: Schema, at: string): string[] {
  const s = S(schema), out: string[] = [];
  if (s.properties) {
    const v = value as Record<string, unknown>;
    for (const k of Object.keys(v)) out.push(...(k in s.properties ? check(v[k], s.properties[k]!, `${at}.${k}`) : [`${at}.${k} not in schema`]));
    for (const k of s.required ?? []) if (!(k in v)) out.push(`${at}.${k} required`);
  } else if (Array.isArray(value)) value.forEach((x, i) => out.push(...check(x, s.items ?? {}, `${at}[${i}]`)));
  else if (typeof value === 'string') {
    if (s.enum && !s.enum.includes(value)) out.push(`${at}=${value} not in enum`);
    if (s.pattern && !new RegExp(s.pattern).test(value)) out.push(`${at}=${value} fails ${s.pattern}`);
    if (value.length < (s.minLength ?? 0) || value.length > (s.maxLength ?? Infinity)) out.push(`${at} length`);
  } else if (typeof value === 'number' && (value < (s.minimum ?? -Infinity) || value > (s.maximum ?? Infinity))) out.push(`${at}=${value} out of range`);
  return out;
}
/** One opportunity built only from the recorded schema's own `example` values (no hand-typed field values). */
function fromExamples(name: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(props(name)).flatMap(([k, p]) => {
    if (p.example !== undefined) return [[k, p.example]];
    const ref = (p.$ref ?? p.items?.$ref)?.split('/').pop();
    return ref && rec.schemas[ref] ? [[k, p.items ? [fromExamples(ref)] : fromExamples(ref)]] : [];
  }));
}

describe('unit: Grants.gov parser with recorded fixture (live Simpler v1 OpenAPI, 2026-10-19)', () => {
  it('the search needs the X-API-Key header the ingest sends; the recorded 401 envelope fails closed in the parser', () => {
    expect(rec.securitySchemes.ApiUserKeyAuth).toEqual(expect.objectContaining({ in: 'header', name: 'X-API-Key' }));
    expect(rec._recorded.unauthenticated_search).toEqual(expect.objectContaining({ status: 401, body: expect.objectContaining({ data: {}, message: 'Unauthorized' }) }));
    expect(() => GrantsGov.parse(rec._recorded.unauthenticated_search.body)).toThrow(/data array/);
  });
  it('every sweep body the ingest sends fits the recorded request schema (keys, enums, ALN pattern, page size, sort fields)', () => {
    const configs = [DEFAULT_CONFIG, { ...DEFAULT_CONFIG, posted_within_days: 7, closes_after_days: 14 }];
    for (const cfg of configs) for (const sweep of GrantsGov.sweeps(cfg)) for (const page of [1, 2]) {
      expect(check(GrantsGov.searchBody(cfg, sweep, page), rec.schemas.OpportunitySearchRequestV1Schema!, sweep.label)).toEqual([]);
    }
    // `agency` matches full agency codes (HHS-ACF); top-level codes like HHS and USDOJ belong in `top_level_agency`.
    expect(GrantsGov.sweeps(DEFAULT_CONFIG).at(-1)?.filters).toEqual(expect.objectContaining({ top_level_agency: { one_of: ['HHS', 'USDOJ'] } }));
    expect(check({ filters: { agencies: {} }, pagination: { page_offset: 0, page_size: 5001 } }, rec.schemas.OpportunitySearchRequestV1Schema!, 'bad'))
      .toEqual(['bad.filters.agencies not in schema', 'bad.pagination.page_offset=0 out of range', 'bad.pagination.page_size=5001 out of range']);
  });
  it('the first key of every FIELDS column exists in the recorded response schema (opportunity or its summary)', () => {
    expect(Object.keys(props('OpportunitySearchResponseV1Schema'))).toContain('data');
    const known = { ...props('OpportunityV1Schema'), ...props('OpportunitySummaryV1Schema') };
    expect(Object.entries(FIELDS).filter(([, keys]) => !(keys[0] in known)).map(([col]) => col)).toEqual([]);
    expect(props('OpportunityAssistanceListingV1Schema')).toHaveProperty('assistance_listing_number');
  });
  it('parses an opportunity built from the recorded schema examples into the opportunity columns', () => {
    const item = fromExamples('OpportunityV1Schema');
    const [row] = GrantsGov.parse({ data: [item] });
    expect(row).toEqual(expect.objectContaining({
      source: 'grants_gov', external_id: '123e4567-e89b-12d3-a456-426614174000', title: 'Research into conservation techniques',
      funder: 'Department of Examples', assistance_listing: '43.012', award_floor: 10000, award_ceiling: 100000, raw: item,
      eligibility: expect.objectContaining({ applicant_eligibility_description: 'All types of domestic applicants are eligible to apply' }) }));
    expect(row!.description).toMatch(/^This opportunity aims to unravel/);
  });
  it('the hand-written SYNTHETIC fixture uses only keys the recorded schema defines', () => {
    const bad = [
      ...Object.keys(synthetic).filter((k) => !k.startsWith('_') && !(k in props('OpportunitySearchResponseV1Schema'))),
      ...synthetic.data.flatMap((o) => [
        ...Object.keys(o).filter((k) => !(k in props('OpportunityV1Schema'))),
        ...Object.keys((o.summary ?? {}) as object).filter((k) => !(k in props('OpportunitySummaryV1Schema'))).map((k) => `summary.${k}`),
        ...((o.opportunity_assistance_listings ?? []) as object[]).flatMap((l) => Object.keys(l).filter((k) => !(k in props('OpportunityAssistanceListingV1Schema')))),
      ]),
    ];
    expect(bad).toEqual([]);
  });
});
