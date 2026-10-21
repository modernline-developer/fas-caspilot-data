/** Funders CSV import (issue #503): columns name, type, website, contact, notes. Every row is validated with `validateFunder`; one bad row blocks the
 * import (same rule as the foundation import). Pure; the browser previews and the server checks again. */
import { parseCsv } from '../grants/foundation-csv';
import { validateFunder, type FieldError, type FunderInput, type FunderRow } from './funder';

export const FUNDER_CSV_COLUMNS = ['name', 'type', 'website', 'contact', 'notes'] as const, MAX_FUNDER_ROWS = 1000;
export const FUNDER_TEMPLATE_CSV = 'name,type,website,contact,notes\r\nExample Family (delete me),family,https://example.org,someone@example.org,Synthetic example row\r\n';
/** Same normalisation as the `funder.name_key` column: trimmed, inner whitespace collapsed, lower case. */
export const nameKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();
export type RowError = FieldError & { row: number };
export type CsvReport = { ok: FunderRow[]; errors: RowError[]; error?: string };

/** Header names are matched case-insensitively; `name` and `type` are required, unknown columns are an error so typos are not silently dropped. */
export function parseFundersCsv(text: string): CsvReport {
  const [header, ...body] = parseCsv(text.replace(/^\uFEFF/, '')).filter((r) => r.some((c) => c.trim() !== ''));
  if (!header) return { ok: [], errors: [], error: 'The file is empty' };
  const cols = header.map((h) => h.trim().toLowerCase()), unknown = cols.filter((c) => !(FUNDER_CSV_COLUMNS as readonly string[]).includes(c));
  if (unknown.length) return { ok: [], errors: [], error: `Unknown column(s): ${unknown.join(', ')}. Use: ${FUNDER_CSV_COLUMNS.join(', ')}` };
  if (!cols.includes('name') || !cols.includes('type')) return { ok: [], errors: [], error: 'The header needs at least name and type' };
  if (body.length > MAX_FUNDER_ROWS) return { ok: [], errors: [], error: `At most ${MAX_FUNDER_ROWS} rows per import` };
  return importFunders(body.map((cells) => Object.fromEntries(cols.map((c, i) => [c === 'website' ? 'website_url' : c, cells[i] ?? ''])) as FunderInput));
}
/** Validates already-split rows; a name repeated in the file is an error (the import upserts on org + name). Rows are numbered (the server path); rows are numbered as in the file, header = row 1. */
export function importFunders(rows: FunderInput[]): CsvReport {
  const ok: FunderRow[] = [], errors: RowError[] = [];
  const seen = new Map<string, number>();
  rows.forEach((input, i) => {
    const v = validateFunder(input ?? {}), row = i + 2;
    if (!v.ok) return void errors.push(...v.errors.map((e) => ({ ...e, row })));
    const key = nameKey(v.ok.name), first = seen.get(key);
    if (first) errors.push({ row, column: 'name', message: `Same name as row ${first}` }); else { seen.set(key, row); ok.push(v.ok); }
  });
  return { ok, errors };
}
