/** Allowlist built from docs/research/ahrf_2024_2025_variable_sources.csv. No AMA, AHA, ADA, or dental field. */

export type AhrfField = { variable: string; source: string; year: string };
export type AhrfAllowlist = { vintage: "AHRF 2024-25"; fields: AhrfField[] };

export const AHRF_VINTAGE = "AHRF 2024-25" as const;
const DENTAL = /(?:^|_)dent(?:_|$)/i;
const COPYRIGHT = /\b(AMA|AHA|ADA)\b/;

export function parseSourcesCsv(text: string): AhrfField[] {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const [header, ...rows] = lines;
  if (header !== "variable,source,year") throw new Error("AHRF sources CSV header must be variable,source,year");
  return rows.filter(Boolean).map((line) => {
    const parts = line.split(",");
    const [variable, source, year] = parts;
    if (parts.length !== 3 || !variable || !source || !year) throw new Error(`AHRF sources CSV row: ${line}`);
    return { variable, source, year };
  });
}

/** Throws when a source matches AMA, AHA, or ADA, or a dental field is listed. */
export function assertAllowlist(fields: readonly AhrfField[]): void {
  const seen = new Set<string>();
  for (const f of fields) {
    if (COPYRIGHT.test(f.source) || COPYRIGHT.test(f.variable)) throw new Error(`AHRF allowlist rejects copyrighted source: ${f.variable} (${f.source})`);
    if (DENTAL.test(f.variable)) throw new Error(`AHRF allowlist rejects dental field: ${f.variable}`);
    if (seen.has(f.variable)) throw new Error(`AHRF allowlist duplicate: ${f.variable}`);
    seen.add(f.variable);
  }
}

export function allowlistFromCsv(text: string): AhrfAllowlist {
  const fields = parseSourcesCsv(text);
  assertAllowlist(fields);
  return { vintage: AHRF_VINTAGE, fields };
}

/** Stable JSON: key order from the type, two-space indent, trailing newline. */
export function renderAllowlist(list: AhrfAllowlist): string {
  return `${JSON.stringify(list, null, 2)}\n`;
}

export function assertEmitted(codes: readonly string[], allowed: ReadonlySet<string>): void {
  for (const code of codes) {
    if (!allowed.has(code)) throw new Error(`AHRF ingest emitted a column outside the allowlist: ${code}`);
  }
}
