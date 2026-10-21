import { readFileSync } from "node:fs";
import { parseCsv } from "../csv";
import type { IndicatorRow } from "../public-indicator";
import { AHRF_VINTAGE, assertEmitted, type AhrfAllowlist } from "./allowlist";
import allowlistJson from "./allowlist.json";

const FIPS_HEADERS = ["fips_st_cnty", "fips", "FIPS"] as const;

function unitFor(code: string): string {
  if (code.includes("_pct") || code.includes("rate")) return "percent";
  if (code.startsWith("rural_urban")) return "code";
  return "count";
}

/** Synthetic fixture wraps a long header with a trailing backslash. A one-line extract is unchanged. */
function joinWrappedLines(text: string): string {
  return text.replace(/\\\r?\n/g, "");
}

export class HrsaAhrf {
  static readonly SOURCE_NAME = "hrsa-ahrf";
  static readonly VINTAGE = AHRF_VINTAGE;

  static allowlist(): AhrfAllowlist {
    return allowlistJson as AhrfAllowlist;
  }

  /** Local path only. A URL is refused so the raw file is never fetched into the repo or storage. */
  static readLocal(path: string, read: (p: string) => string = (p) => readFileSync(p, "utf8")): string {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) throw new Error("AHRF ingest reads a local path only");
    return read(path);
  }

  /**
   * Keep Utah counties (FIPS 49*) and allowlisted columns. Extra columns and other states are dropped.
   * Each value stores the original source, that source's year, and vintage "AHRF 2024-25".
   */
  static parse(text: string, list: AhrfAllowlist = HrsaAhrf.allowlist()): { rows: IndicatorRow[]; droppedColumns: string[]; droppedRows: number } {
    const { header, records } = parseCsv(joinWrappedLines(text));
    const fipsHeader = FIPS_HEADERS.find((h) => header.includes(h));
    if (!fipsHeader) throw new Error("AHRF: no county FIPS column");
    const allowed = new Map(list.fields.map((f) => [f.variable, f]));
    const present = header.filter((h) => allowed.has(h));
    const droppedColumns = header.filter((h) => h !== fipsHeader && !allowed.has(h));
    const rows: IndicatorRow[] = [];
    let droppedRows = 0;
    for (const rec of records) {
      const digits = (rec[fipsHeader] ?? "").replace(/\D/g, "");
      if (!/^49\d{3}$/.test(digits)) {
        droppedRows += 1;
        continue;
      }
      for (const code of present) {
        const raw = (rec[code] ?? "").trim();
        const value = raw === "" ? null : Number(raw);
        if (value != null && !Number.isFinite(value)) throw new Error(`AHRF non-numeric ${code} for ${digits}`);
        const field = allowed.get(code);
        if (!field) continue;
        rows.push({
          indicator_code: code, geo_fips: digits, period: field.year, value, moe: null,
          unit: value == null ? "not_published" : unitFor(code), vintage: list.vintage,
          original_source: field.source, source_year: field.year,
        });
      }
    }
    assertEmitted(rows.map((r) => r.indicator_code), new Set(allowed.keys()));
    return { rows, droppedColumns, droppedRows };
  }
}
