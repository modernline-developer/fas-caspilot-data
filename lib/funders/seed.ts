/** Funders seed parsing (issue #503): `funders.csv` (name, type, website, contact, notes) and `strategies.json`
 * (`[{ funder: <name> | null, summary?, sections: [{heading, body_markdown}], source_doc? }]`, null = the general strategy). Pure and all-or-nothing:
 * any bad row or entry is an error and nothing is loaded. Errors name the row and field, never the text, so private content is not logged. */
import { validateFunder, type FunderInput, type FunderRow } from './funder.ts';

export type SeedStrategy = { funder: string | null; summary: string | null; sections: { heading: string; body_markdown: string }[]; source_doc: string | null };
export type SeedPlan = { funders: FunderRow[]; strategies: SeedStrategy[]; errors: string[] };
const COLS = ['name', 'type', 'website', 'contact', 'notes'];

export function splitCsv(text: string): string[][] {
  const rows: string[][] = [], src = text.replace(/^\uFEFF/, '');
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) { if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function parseSeed(csv: string, json: string): SeedPlan {
  const errors: string[] = [], funders: FunderRow[] = [], strategies: SeedStrategy[] = [];
  const [header = [], ...body] = splitCsv(csv), cols = header.map((h) => h.trim().toLowerCase());
  const bad = cols.filter((c) => !COLS.includes(c));
  if (!cols.includes('name') || !cols.includes('type') || bad.length) errors.push(`funders.csv header must use only: ${COLS.join(', ')} (with name and type)`);
  else body.forEach((cells, i) => {
    const v = validateFunder(Object.fromEntries(cols.map((c, j) => [c === 'website' ? 'website_url' : c, cells[j] ?? ''])) as FunderInput);
    if (v.ok) funders.push(v.ok); else errors.push(...v.errors.map((e) => `funders.csv row ${i + 2}: ${e.column} is invalid`));
  });
  const names = new Set(funders.map((f) => f.name.toLowerCase()));
  if (names.size !== funders.length) errors.push('funders.csv has duplicate names');
  let data: unknown;
  try { data = JSON.parse(json); } catch { errors.push('strategies.json is not valid JSON'); data = []; }
  if (!Array.isArray(data)) { errors.push('strategies.json must be an array'); data = []; }
  const seen = new Set<string>();
  (data as Record<string, unknown>[]).forEach((s, i) => {
    const at = `strategies.json entry ${i + 1}`, funder = s?.funder ?? null, key = typeof funder === 'string' ? funder.toLowerCase() : '(general)';
    if (funder !== null && (typeof funder !== 'string' || !names.has(key))) return void errors.push(`${at}: funder must be null or a name from funders.csv`);
    if (seen.has(key)) return void errors.push(`${at}: duplicate strategy for the same funder`);
    seen.add(key);
    const sections = s.sections;
    if (!Array.isArray(sections) || sections.length > 50 || !sections.every((x) => x && typeof x.heading === 'string' && typeof x.body_markdown === 'string' && x.heading.length <= 200 && x.body_markdown.length <= 20_000))
      return void errors.push(`${at}: sections must be up to 50 {heading, body_markdown} strings`);
    for (const k of ['summary', 'source_doc'] as const) if (s[k] != null && (typeof s[k] !== 'string' || (s[k] as string).length > (k === 'summary' ? 2000 : 300))) return void errors.push(`${at}: ${k} is invalid`);
    strategies.push({ funder: funder as string | null, summary: (s.summary as string) ?? null, sections, source_doc: (s.source_doc as string) ?? null });
  });
  return errors.length ? { funders: [], strategies: [], errors } : { funders, strategies, errors };
}
