import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COUNTIES, generate } from '@/lib/synthetic/generate';
import { MetricsQuery, type M2Row, type O1Row } from '@/lib/dashboard/metrics-query';
import { MethodologyQuery } from '@/lib/methodology/query';
import { NeedMapQuery } from '@/lib/need-map/query';
import { assertPacket, CASE_FIELDS, EXACT_DATE, renderText } from './assert';
import { BOM, CSV_HEADER, csvCell, csvRows, packetToCsv } from './csv';
import { pictureCaption } from '@/lib/charts/svg';
import { docxText, packetToDocx } from './docx';
import { exportFilename, renderExport } from './export';
import { aggregateTotals } from '@/lib/dashboard/aggregates';
import { AGGREGATE_NOTE, AGGREGATE_PREFIX, buildPacket, PICTURE_SECTION, preparedFor, scopeLabel, serviceArea, type Packet, type PacketInput } from './model';
import { PacketQuery, parsePacketParams } from './query';
type Rec = Record<string, unknown>;
const s = (v: unknown) => (v == null ? null : String(v)), NOW = new Date('2024-11-01T00:00:00Z');
const b = generate(20, 20);
const m2: M2Row[] = b.application.map((a: Rec) => ({ application_id: String(a.id), case_id: String(a.case_id), application_date: s(a.application_date), decision_date: s(a.decision_date) }));
const o1: O1Row[] = b.outcome_measure.map((o: Rec) => ({ measure_code: String(o.measure_code), baseline_score: o.baseline_score as number | null, followup_score: o.followup_score as number | null, followup_date: s(o.followup_date) }));
const metrics = MetricsQuery.build({ m1: null, m2, m3: null, eps: null, o1 }, { period: '2024-Q3', county: 'all', referral: 'all', compare: 'prior' });
const pub = {
  configs: [{ version: 'v2-synthetic', weights: { uninsured: 1 }, created_at: '2026-10-01T00:00:00Z', approved_by: 'u1' }], sources: [{ id: 's1', name: 'census-sahie', last_success_at: '2026-10-03T12:00:00Z' }],
  scores: [{ version: 'v2-synthetic', geo_fips: '49035', score: 1.5 }, { version: 'v2-synthetic', geo_fips: '49049', score: 0.5 }, { version: 'v2-synthetic', geo_fips: '49011', score: -0.5 }],
  indicators: [{ source_id: 's1', indicator_code: 'uninsured_rate', geo_fips: '49035', value: 9.1, moe: 0.4, unit: 'percent', vintage: '2023' }],
  fas: [],
};
const input = (over: Partial<PacketInput> = {}): PacketInput => ({ variant: 'grant', scope: { county: '49035' }, now: NOW, period: '2024-Q3', asOf: 'Dec 2024', metrics, need: NeedMapQuery.build(pub), method: MethodologyQuery.build(pub), serviceCounties: ['Davis', 'Salt Lake'], ...over });
const ORDER = ['County need profile', 'FAS results', 'Outcomes', 'Methodology and sources', 'Suppression note', 'Related-party disclosure'];
describe('buildPacket (F-403)', () => {
  it('grant packet for a county: six sections in order, county profile with ranked score and sourced indicators, hidden metrics read fewer than 11, zero violations', () => {
    const p = buildPacket(input()), text = renderText(p).join('\n');
    expect(p.sections.map((x) => x.title)).toEqual(ORDER);
    expect([p.title, p.prepared, p.asOf, p.ribbon, p.footer]).toEqual(['FAS Evidence packet · Grant attachment · Salt Lake County', 'Prepared Nov 2024', 'Data as of Dec 2024', 'DRAFT · for review', 'FAS Evidence · Counts under 11 are hidden · Nov 2024']);
    expect(p.sections[0]?.paragraphs[0]).toMatch(/^Salt Lake County ranks 1 of 3 Utah counties with a need score \(version v2-synthetic, score \+1\.50; 3 of 29 counties scored\)/);
    expect(p.sections[0]?.figures).toEqual([{ label: 'Uninsured rate', value: '9.1% ± 0.4', kind: 'value', sourceLabel: 'Census SAHIE 2023', asOf: 'Oct 2026' }]);
    expect(p.sections[1]?.figures.find((f) => f.label.startsWith('Days from application'))).toMatchObject({ value: 'fewer than 11', asOf: 'Oct 2024', sourceLabel: 'FAS records · Jul–Sep 2024 (Q3)' });
    expect(text).toMatch(/Fewer than 11 applications were decided/);
    expect(p.sections[3]?.figures[0]).toEqual({ label: 'Uninsured rate', value: 'weight 1 (100%)', kind: 'value', sourceLabel: 'Census SAHIE 2023', asOf: 'Oct 2026' });
    expect(p.sections[5]?.paragraphs[0]).toMatch(/Connections Counseling Services/);
    expect(assertPacket(p)).toEqual([]);
  });
  it('board packet is statewide whatever county is passed, lists service counties and the top-ranked counties, and has zero violations; a statewide grant omits the service list', () => {
    const p = buildPacket(input({ variant: 'board' }));
    expect([p.title, scopeLabel('board', { county: '49035' }), scopeLabel('grant', { county: 'nope' })]).toEqual(['FAS Evidence packet · Board packet · Statewide', 'Statewide', 'Statewide']);
    expect(p.sections[0]?.paragraphs).toEqual(['Highest-need Utah counties on the FAS need score (version v2-synthetic; 3 of 29 counties scored): Salt Lake County (rank 1 of 3), Utah County (rank 2 of 3), Davis County (rank 3 of 3).', 'FAS service counties: Davis, Salt Lake.']);
    expect(assertPacket(p)).toEqual([]);
    const g = buildPacket(input({ scope: {}, need: null, method: null, metrics: null }));
    expect(g.sections[0]?.paragraphs).toEqual(['The county need score is not available yet.']);
    expect([g.sections[1]?.paragraphs, g.sections[3]?.paragraphs[0], assertPacket(g)]).toEqual([['This quarter’s numbers are not available yet.'], 'Need score methodology is not available yet.', []]);
  });
  it('D-043: a service list of all 29 Utah counties reads statewide in the sentence and the figure, never as 29 names', () => {
    const p = buildPacket(input({ variant: 'board', serviceCounties: COUNTIES.map((c) => c.name) }));
    expect([p.sections[0]?.paragraphs[1], p.sections[0]?.figures[0]?.value]).toEqual(['FAS serves all 29 Utah counties (statewide).', 'All 29 Utah counties (statewide)']);
    expect([serviceArea(COUNTIES.slice(1).map((c) => c.name)).split(', ').length, serviceArea([]), assertPacket(p)]).toEqual([28, '', []]);
  });
  it('carries the board pictures with a section for each, the quarter, and none without metrics', () => {
    const p = buildPacket(input());
    expect(p.period).toBe('2024-Q3');
    expect(p.pictures.length).toBeGreaterThan(0);
    for (const pic of p.pictures) expect(['fas-results', 'outcomes']).toContain(PICTURE_SECTION[pic.id]);
    expect(buildPacket(input({ metrics: null })).pictures).toEqual([]);
  });
  it('assertPacket catches each injected violation on its own', () => {
    const inject = (f: (p: Packet) => void) => { const p = buildPacket(input()); f(p); return assertPacket(p).map((v) => `${v.rule}:${v.text}`); };
    const sec = (p: Packet) => p.sections[1] as NonNullable<Packet['sections'][1]>;
    expect(inject((p) => sec(p).paragraphs.push('Court order dated 2024-07-01.'))).toEqual(['exact-date:2024-07-01']);
    expect(inject((p) => sec(p).paragraphs.push('First session on Jul 1, 2024 and 7/1/2024 and 1 Jul 2024.'))).toEqual(['exact-date:Jul 1, 2024', 'exact-date:7/1/2024', 'exact-date:1 Jul 2024']);
    expect(inject((p) => sec(p).paragraphs.push('Shown for n = 4 cases (3 of 14).'))).toEqual(['small-cell:n = 4', 'small-cell:(3 of 14)']);
    // F-306 complement rule: "(12 of 13)" prints 1 who did not finish; 0 or 11+ who did not finish pass.
    expect(inject((p) => sec(p).paragraphs.push('Finished (12 of 13), (30 of 40), (30 of 30) and (19 of 30).'))).toEqual(['small-cell:(12 of 13)', 'small-cell:(30 of 40)']);
    expect(inject((p) => sec(p).figures.push({ label: 'Cases', value: '7', kind: 'count', sourceLabel: 'FAS records', asOf: 'Sep 2024' }))).toEqual(['small-cell:Cases: 7']);
    expect(inject((p) => sec(p).paragraphs.push('Exported case_id and zip_code and dob columns.'))).toEqual(['case-field:case_id', 'case-field:zip_code', 'case-field:dob']);
    expect(inject((p) => sec(p).paragraphs.push('Exported npi beside the CMS NPI File source.'))).toEqual(['case-field:npi']);
    expect(inject((p) => sec(p).figures.push({ label: 'Wait', value: '12 days', kind: 'value', sourceLabel: '', asOf: 'Sep 2024' }))).toEqual(['unsourced:Wait: 12 days (no source · Sep 2024)']);
    expect(inject((p) => sec(p).figures.push({ label: 'Wait', value: '12 days', kind: 'value', sourceLabel: 'FAS records', asOf: '2024-09-30' }))).toEqual(['exact-date:2024-09-30', 'unsourced:Wait: 12 days (FAS records · 2024-09-30)']);
    expect(inject((p) => { sec(p).source = ''; })).toEqual(['unsourced:numbers without a section source']);
    expect(inject((p) => sec(p).figures.push({ label: 'Cases', value: '12', kind: 'count', sourceLabel: 'FAS records', asOf: 'Sep 2024' }))).toEqual([]);
  });
  it('a day-level vintage (HPSA run date) prints as its month in a county packet, so no exact date leaks', () => {
    const hpsa = { ...pub, sources: [...pub.sources, { id: 's2', name: 'hrsa-hpsa-mh', last_success_at: '2026-10-18T06:21:31Z' }],
      indicators: [...pub.indicators, { source_id: 's2', indicator_code: 'mh_hpsa_designated', geo_fips: '49035', value: 1, moe: null, unit: 'flag', vintage: '2026-10-18' }] };
    const p = buildPacket(input({ need: NeedMapQuery.build(hpsa) }));
    expect(p.sections[0]?.figures.map((f) => f.sourceLabel)).toContain('HRSA mental health shortage areas Oct 2026');
    expect(assertPacket(p).filter((v) => v.rule === 'exact-date')).toEqual([]);
  });
});
describe('PacketQuery (F-403)', () => {
  it('parses params safely; load reads the metric views with the county filter, writes export_job + audit_log for a staff actor only, and survives a failed table', async () => {
    expect([parsePacketParams({ variant: 'board', county: '49035' }), parsePacketParams({ variant: 'x', county: '12345' }), parsePacketParams({})]).toEqual([{ variant: 'board', scope: { county: '49035' } }, { variant: 'grant', scope: {} }, { variant: 'grant', scope: {} }]);
    const calls: string[] = [], inserts: Rec[] = [];
    const chain = (table: string) => {
      const served = table === 'fas_service_county', fail = table === 'need_score_config' || served;
      const c: Record<string, unknown> = { then: (res: (v: unknown) => void, rej?: (e: unknown) => void) => (served && rej ? rej(new Error('boom')) : res(fail ? { data: null, error: { message: 'boom' } } : { data: table === 'export_job' ? { id: 'job-1' } : [], error: null })) };
      for (const k of ['select', 'gte', 'lte', 'order', 'limit', 'single']) c[k] = () => c;
      c.eq = (col: string, v: string) => { calls.push(`${table}.${col}=${v}`); return c; };
      c.insert = (row: Rec) => { inserts.push({ table, ...row }); return c; };
      return c;
    };
    const client = { from: (table: string) => { calls.push(table); return chain(table); } } as never;
    const p = await PacketQuery.load(client, 'grant', { county: '49035' }, new Date('2026-10-14T00:00:00Z'), { userId: 'u1', orgId: 'o1' }, 'preview');
    expect(calls).toEqual(expect.arrayContaining(['m1_court_to_first_session.county_fips=49035', 'm4_m5_m6_episodes.county_fips=49035', 'fas_service_county', 'need_score_config']));
    expect(inserts).toEqual([{ table: 'export_job', org_id: 'o1', type: 'packet-html', params: { variant: 'grant', scope: { county: '49035' }, status: 'rendered', asOf: 'Data date not available yet' }, suppression_applied: true, created_by: 'u1' },
      { table: 'audit_log', org_id: 'o1', actor: 'u1', action: 'packet.render', entity: 'export_job', entity_id: 'job-1', details: expect.objectContaining({ variant: 'grant' }) }]);
    expect([p.scopeLabel, p.sections[0]?.paragraphs[0], assertPacket(p)]).toEqual(['Salt Lake County', 'The county need score is not available yet.', []]);
    inserts.length = 0;
    const board = await PacketQuery.load(client, 'board', { county: '49035' }, new Date('2026-10-14T00:00:00Z'), null, 'preview');
    expect([inserts, board.scopeLabel, board.sections[0]?.paragraphs[1]]).toEqual([[], 'Statewide', 'FAS service counties are not available yet.']);
  });
});
describe('DOCX and CSV exports (F-404)', () => {
  /** The three text rules of `assertPacket`, run over any list of strings (the DOCX text or the CSV). */
  const scan = (texts: string[]) => texts.flatMap((t) => [...t.matchAll(EXACT_DATE), ...t.matchAll(CASE_FIELDS), ...t.matchAll(/\bn = (\d+)\b|\((\d+) of (\d+)\)/g)].map((m) => m[0]));
  it('docxText carries every model string, passes the exact-date / small-cell / case-field checks on the golden packets, and catches an injected violation', async () => {
    for (const p of [buildPacket(input()), buildPacket(input({ variant: 'board' })), buildPacket(input({ scope: {}, need: null, method: null, metrics: null }))]) {
      const text = docxText(p), joined = text.join('\n');
      expect(scan(text)).toEqual([]);
      for (const t of renderText(p)) expect(joined).toContain(t.includes(' · as of ') ? t.split(': ')[0] : t);
      expect([text[0], text[1], text[2], text.at(-1)]).toEqual(['DRAFT · for review', p.title, `${p.prepared} · ${p.asOf}`, p.footer]);
    }
    const bad = buildPacket(input()); bad.sections[1]?.paragraphs.push('Court order dated 2024-07-01 for case_id 12 (3 of 14).');
    expect(scan(docxText(bad))).toEqual(['2024-07-01', 'case_id', '(3 of 14)']);
    const badFigure = buildPacket(input());
    badFigure.sections[1]?.figures.push({ label: 'case_id on 2024-07-01 (n = 7)', value: '7', kind: 'count', sourceLabel: 'FAS records', asOf: 'Oct 2024' });
    const expected = ['2024-07-01', 'case_id', 'n = 7'];
    expect(scan(docxText(badFigure))).toEqual(expected);
    expect(scan(packetToCsv(badFigure).split('\r\n'))).toEqual(expected);
    expect(assertPacket(badFigure).map((v) => v.rule)).toEqual(['exact-date', 'case-field', 'small-cell', 'small-cell']);
    const pictured = buildPacket(input()), captions = docxText(pictured);
    expect(pictured.pictures.length).toBeGreaterThan(0);
    for (const pic of pictured.pictures) expect(captions).toContain(pictureCaption(pic));
    const bytes = await packetToDocx(pictured);
    const zipNames = Buffer.from(bytes).toString('latin1');
    expect(zipNames).toMatch(/word\/media\/[^"]*\.svg/); expect(zipNames).toMatch(/word\/media\/[^"]*\.png/);
    expect([bytes[0], bytes[1], bytes.length > 4000]).toEqual([0x50, 0x4b, true]);
  });
  it('CSV: BOM + header, one row per figure, suppressed figures carry fewer_than_11 / hidden with an empty value, RFC 4180 quoting, no exact dates', () => {
    const p = buildPacket(input()), csv = packetToCsv(p), lines = csv.split('\r\n'), figures = p.sections.flatMap((s) => s.figures);
    expect([csv.startsWith(BOM), lines[0], lines.length - 2, lines.at(-1)]).toEqual([true, BOM + CSV_HEADER.join(','), figures.length, '']);
    const rows = csvRows(p), m2 = rows.find((r) => r[1]?.startsWith('Days from application'));
    expect(m2).toEqual(['FAS results', m2?.[1], '', '', 'FAS records · Jul–Sep 2024 (Q3)', 'Oct 2024', 'fewer_than_11']);
    expect(rows[0]).toEqual(['County need profile', 'Uninsured rate', '9.1% ± 0.4', 'percent', 'Census SAHIE 2023', 'Oct 2026', 'shown']);
    expect(rows.every((r) => r.length === 7 && (r[6] === 'shown' ? r[2] !== '' : r[2] === '' && r[3] === ''))).toBe(true);
    expect(rows.filter((r) => r[6] === 'fewer_than_11').length).toBeGreaterThan(0);
    expect(scan(lines)).toEqual([]);
    expect(csv).not.toMatch(/Connections Counseling|Counts under 11 are hidden/);
    expect([csvCell('a,b'), csvCell('say "hi"'), csvCell('x\ny'), csvCell('plain')]).toEqual(['"a,b"', '"say ""hi"""', '"x\ny"', 'plain']);
    const hidden = buildPacket(input()); hidden.sections[1]?.figures.push({ label: 'Cases', value: 'hidden', kind: 'count', sourceLabel: 'FAS records', asOf: 'Oct 2024' });
    expect(csvRows(hidden).find((r) => r[1] === 'Cases')?.slice(2)).toEqual(['', '', 'FAS records', 'Oct 2024', 'hidden']);
  });
  it('filenames carry the month only and the scope slug; renderExport pairs body, MIME and name', async () => {
    const now = new Date('2026-10-14T12:00:00Z'), g = buildPacket(input()), b = buildPacket(input({ variant: 'board' }));
    expect([exportFilename(g, 'docx', now), exportFilename(b, 'csv', now)]).toEqual(['fas-evidence-packet-grant-salt-lake-county-2026-10.docx', 'fas-evidence-packet-board-statewide-2026-10.csv']);
    const csv = await renderExport(g, 'csv', now), docx = await renderExport(g, 'docx', now);
    expect([csv.mime, new TextDecoder('utf-8', { ignoreBOM: true }).decode(csv.body).startsWith(BOM), docx.mime.includes('wordprocessingml'), docx.body[0]]).toEqual(['text/csv; charset=utf-8', true, true, 0x50]);
  });
});
describe('F-303c: aggregate totals in the packet', () => {
  const agg = aggregateTotals([
    { metric_code: 'families_served', value: 14, county_fips: '49035', created_at: '2024-09-20T10:00:00Z' },
    { metric_code: 'episodes_completed', value: 6, county_fips: null, created_at: '2024-09-02T10:00:00Z' },
    { metric_code: 'dollars_paid', value: 4200.5, county_fips: '49035', created_at: '2024-08-02T10:00:00Z' },
  ], 'all');
  it('FAS results lists each total after the record-based figures under the Σ Aggregate label, hides counts under 11, keeps dollars, adds the note, and passes the export checks', () => {
    const p = buildPacket(input({ aggregates: agg })), s = p.sections[1]!;
    expect(s.figures.filter((f) => f.label.startsWith(AGGREGATE_PREFIX))).toEqual([
      { label: 'Σ Aggregate · Families served', value: '14', kind: 'count', sourceLabel: 'FAS aggregate total, entered by staff · Jul–Sep 2024 (Q3)', asOf: 'Sep 2024' },
      { label: 'Σ Aggregate · Episodes completed', value: 'fewer than 11', kind: 'count', sourceLabel: 'FAS aggregate total, entered by staff · Jul–Sep 2024 (Q3)', asOf: 'Sep 2024' },
      { label: 'Σ Aggregate · Dollars paid to providers', value: '$4,200.50', kind: 'value', sourceLabel: 'FAS aggregate total, entered by staff · Jul–Sep 2024 (Q3)', asOf: 'Sep 2024' },
    ]);
    expect(s.paragraphs.at(-1)).toBe(AGGREGATE_NOTE);
    expect([assertPacket(p), packetToCsv(p).includes('Σ Aggregate · Families served')]).toEqual([[], true]);
    expect(buildPacket(input({ aggregates: { ...agg, lines: [{ ...agg.lines[0]!, shown: '7' }] } })).sections[1]!.figures.at(-1)).toMatchObject({ value: '7', kind: 'count' });
    expect(assertPacket(buildPacket(input({ aggregates: { ...agg, lines: [{ ...agg.lines[0]!, shown: '7' }] } }))).map((v) => v.rule)).toEqual(['small-cell']);
  });
  it('without totals the packet is unchanged', () => {
    expect(buildPacket(input({ aggregates: null }))).toEqual(buildPacket(input()));
    expect(buildPacket(input({ aggregates: { lines: [], entries: 0, asOf: 'Not available yet' } }))).toEqual(buildPacket(input()));
  });
});

describe('F-403b: a grant packet prepared for one grant', () => {
  const ID = '6f1c2b8e-3d4a-4e5f-9a0b-1c2d3e4f5a6b', grant = { title: 'Programs to address family stress', funder: 'Synthetic Foundation', close_date: '2026-11-30' };
  it('parses a UUID opportunity for the grant variant only', () => {
    expect([parsePacketParams({ opportunity: ID, county: '49035' }), parsePacketParams({ variant: 'board', opportunity: ID }), parsePacketParams({ opportunity: "x' or 1=1" })])
      .toEqual([{ variant: 'grant', scope: { county: '49035', opportunity: ID } }, { variant: 'board', scope: {} }, { variant: 'grant', scope: {} }]);
  });
  it('the cover and DOCX carry the grant line in month words; the board packet and a packet without a grant are unchanged; the CSV is figures only', async () => {
    expect([preparedFor(grant), preparedFor({ title: 'T', funder: null, close_date: null })]).toEqual(['Prepared for Programs to address family stress · Synthetic Foundation · closes Nov 2026', 'Prepared for T · Funder not recorded · no close date']);
    const p = buildPacket(input({ grant }));
    expect([p.preparedFor, assertPacket(p)]).toEqual(['Prepared for Programs to address family stress · Synthetic Foundation · closes Nov 2026', []]); // "address" is the funder's word, not a case field
    expect(docxText(p)).toContain('Prepared for Programs to address family stress · Synthetic Foundation · closes Nov 2026');
    expect((await packetToDocx(p)).byteLength).toBeGreaterThan(0);
    expect(packetToCsv(p)).toBe(packetToCsv(buildPacket(input())));
    expect(buildPacket(input({ variant: 'board', grant })).preparedFor).toBeUndefined();
    expect(buildPacket(input({ grant: null }))).toEqual(buildPacket(input()));
  });
  it('load reads the opportunity by id and keeps it in the recorded scope; an unknown id or a failed read names no grant', async () => {
    const inserts: Rec[] = [], eqs: string[] = [];
    const client = (opp: unknown, fail = false) => ({ from: (table: string) => {
      const c: Record<string, unknown> = { then: (res: (v: unknown) => void) => res({ data: table === 'export_job' ? { id: 'job-1' } : [], error: null }) };
      for (const k of ['select', 'gte', 'lte', 'order', 'limit', 'single']) c[k] = () => c;
      c.eq = (col: string, v: string) => { eqs.push(`${table}.${col}=${v}`); return c; };
      c.maybeSingle = async () => (fail ? { data: null, error: { message: 'boom' } } : { data: opp, error: null });
      c.insert = (row: Rec) => { inserts.push({ table, ...row }); return c; };
      return c;
    } }) as never;
    const now = new Date('2026-10-14T00:00:00Z'), p = await PacketQuery.load(client(grant), 'grant', { opportunity: ID }, now, { userId: 'u1', orgId: 'o1' }, 'preview');
    expect([p.preparedFor, p.scope, eqs.includes(`opportunity.id=${ID}`), (inserts[0]?.params as Rec).scope]).toEqual([preparedFor(grant), { opportunity: ID }, true, { opportunity: ID }]);
    for (const c of [client(null), client(grant, true)]) { const q = await PacketQuery.load(c, 'grant', { opportunity: ID }, now, null, 'preview'); expect([q.scope, 'preparedFor' in q]).toEqual([{}, false]); }
  });
});
/** F-404 AC2 "opens cleanly": each golden packet is reopened by a real word processor (LibreOffice, headless) and re-saved as DOCX and as PDF.
 * Skipped where `soffice`/`pdftotext` are missing (CI); run locally with `pnpm test lib/packets`. */
const has = (bin: string) => { try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; } catch { return false; } };
describe.skipIf(!has('soffice') || !has('pdftotext'))('DOCX opens in a word processor (F-404)', () => {
  it('LibreOffice converts each packet without error; the PDF has a page per section and every section title, figure label and the DRAFT ribbon', { timeout: 180_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fas-docx-'));
    const golden: [string, Packet][] = [['grant', buildPacket(input())], ['board', buildPacket(input({ variant: 'board' }))], ['empty', buildPacket(input({ scope: {}, need: null, method: null, metrics: null }))]];
    for (const [name, p] of golden) writeFileSync(join(dir, `${name}.docx`), await packetToDocx(p));
    const files = golden.map(([name]) => join(dir, `${name}.docx`)), profile = `-env:UserInstallation=file://${join(dir, 'profile')}`;
    for (const to of ['pdf', 'odt']) execFileSync('soffice', [profile, '--headless', '--convert-to', to, '--outdir', join(dir, to), ...files], { stdio: 'ignore', timeout: 150_000 });
    expect(readdirSync(join(dir, 'odt')).sort()).toEqual(['board.odt', 'empty.odt', 'grant.odt']);
    for (const [name, p] of golden) {
      const pdf = join(dir, 'pdf', `${name}.pdf`), pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [pdf]).toString())?.[1]);
      const text = execFileSync('pdftotext', [pdf, '-']).toString().replace(/\s+/g, ' ');
      expect(pages).toBeGreaterThanOrEqual(p.sections.length + 1);
      for (const t of [p.ribbon, p.title, ...p.sections.map((x) => x.title), ...p.sections.flatMap((x) => x.figures.map((f) => f.label))]) expect(text).toContain(t.replace(/\s+/g, ' '));
    }
  });
});
