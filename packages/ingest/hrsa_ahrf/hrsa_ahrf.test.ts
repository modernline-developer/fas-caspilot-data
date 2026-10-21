import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AHRF_FIELDS, AHRF_GROUPS } from "@/lib/trust/hrsa-citation";
import { PublicIndicatorIngest, type IndicatorRow } from "../public-indicator";
import { allowlistFromCsv, assertAllowlist, assertEmitted, renderAllowlist, type AhrfField } from "./allowlist";
import { HrsaAhrf } from "./index";

const CSV = "docs/research/ahrf_2024_2025_variable_sources.csv";
const JSON_PATH = "packages/ingest/hrsa_ahrf/allowlist.json";
const FIXTURE = "tests/fixtures/hrsa_ahrf/utah-synthetic.csv";

type Row = Record<string, unknown>;
type State = { op?: string; values?: Row | Row[]; filters: [string, unknown][] };

/** In-memory stand-in. Upserts public_indicator on the real conflict key so a rerun does not double rows. */
function memoryClient() {
  const indicators: Row[] = [];
  const runs: Row[] = [];
  let n = 0;
  const client = {
    indicators,
    from(table: string) {
      const state: State = { filters: [] };
      const chain: Record<string, unknown> = {
        upsert(values: Row | Row[]) { state.op = "upsert"; state.values = values; return chain; },
        insert(values: Row) { state.op = "insert"; state.values = values; return chain; },
        update(values: Row) { state.op = "update"; state.values = values; return chain; },
        select() { return chain; },
        eq(col: string, val: unknown) { state.filters.push([col, val]); return chain; },
        single: async () => {
          if (table === "source_registry") return { data: { id: "src-ahrf" }, error: null };
          if (table === "ingest_run" && state.op === "insert") {
            const id = `run-${++n}`;
            runs.push({ ...(state.values as Row), id });
            return { data: { id }, error: null };
          }
          return { data: null, error: { message: "missing" } };
        },
        then(resolve: (v: { data: null; error: null }) => void) {
          if (table === "public_indicator" && state.op === "upsert") {
            for (const row of state.values as Row[]) {
              const i = indicators.findIndex((e) =>
                e.source_id === row.source_id && e.indicator_code === row.indicator_code
                && e.geo_fips === row.geo_fips && e.period === row.period && e.vintage === row.vintage);
              if (i >= 0) indicators[i] = { ...indicators[i], ...row };
              else indicators.push({ ...row });
            }
          }
          resolve({ data: null, error: null });
        },
      };
      return chain;
    },
  };
  return client;
}

describe("AHRF allowlist", () => {
  const csv = readFileSync(CSV, "utf8");

  it("regenerates allowlist.json with no diff and matches the citation groups", () => {
    const list = allowlistFromCsv(csv);
    expect(renderAllowlist(list)).toBe(readFileSync(JSON_PATH, "utf8"));
    expect(list.fields.map((f) => f.variable)).toEqual([...AHRF_FIELDS]);
    for (const g of AHRF_GROUPS) {
      for (const variable of g.fields) {
        expect(list.fields.find((f) => f.variable === variable)).toMatchObject({ source: g.source, year: g.year });
      }
    }
    execFileSync("node", ["--experimental-strip-types", "--no-warnings=ExperimentalWarning", "scripts/generate-ahrf-allowlist.ts", "--check"], { encoding: "utf8" });
  });

  it("rejects an injected AMA source and dent_npi_24", () => {
    const ama: AhrfField = { variable: "md_count", source: "AMA Physician Masterfile", year: "2023" };
    const dental: AhrfField = { variable: "dent_npi_24", source: "CMS NPI File", year: "2024" };
    expect(() => assertAllowlist([ama])).toThrow(/AMA/);
    expect(() => assertAllowlist([dental])).toThrow(/dental/);
    expect(() => assertAllowlist([{ variable: "hpsa_dent_25", source: "HRSA Data Warehouse", year: "2025" }])).toThrow(/dental/);
    expect(() => assertEmitted(["dent_npi_24"], new Set(["popn_est_24"]))).toThrow(/outside the allowlist/);
    expect(() => assertAllowlist(allowlistFromCsv(csv).fields)).not.toThrow();
  });
});

describe("AHRF ingest", () => {
  const text = readFileSync(FIXTURE, "utf8");

  it("keeps four Utah rows, drops the other state and the extra column, and stores source, year, and vintage", () => {
    expect(HrsaAhrf.readLocal(FIXTURE)).toBe(text);
    expect(() => HrsaAhrf.readLocal("https://data.hrsa.gov/data/download?data=AHRF")).toThrow(/local path only/);
    expect(readFileSync("packages/ingest/hrsa_ahrf/index.ts", "utf8")).not.toMatch(/\bfetch\s*\(/);
    const parsed = HrsaAhrf.parse(text);
    expect(parsed.droppedColumns).toEqual(["extra_col"]);
    expect(parsed.droppedRows).toBe(1);
    expect(parsed.rows).toHaveLength(4 * 28);
    expect(new Set(parsed.rows.map((r) => r.geo_fips))).toEqual(new Set(["49001", "49003", "49005", "49011"]));
    const pop = parsed.rows.find((r) => r.geo_fips === "49001" && r.indicator_code === "popn_est_24");
    expect(pop).toMatchObject({
      value: 11, period: "2024", vintage: "AHRF 2024-25", original_source: "Census County Pop Est", source_year: "2024", unit: "count",
    });
    const rate = parsed.rows.find((r) => r.indicator_code === "unemply_rate_ge16_24");
    expect(rate?.unit).toBe("percent");
    expect(HrsaAhrf.parse(text).rows).toEqual(parsed.rows);
    expect(parsed.rows.every((r) => r.original_source && r.source_year && r.vintage === HrsaAhrf.VINTAGE)).toBe(true);
  });

  it("upserts on the indicator key so a rerun does not add rows", async () => {
    const rows = HrsaAhrf.parse(text).rows;
    const db = memoryClient();
    const client = db as unknown as SupabaseClient;
    const first = await PublicIndicatorIngest.load(client, HrsaAhrf.SOURCE_NAME, "same", rows);
    const second = await PublicIndicatorIngest.load(client, HrsaAhrf.SOURCE_NAME, "same", rows);
    expect(first.rowsLoaded).toBe(rows.length);
    expect(second.rowsLoaded).toBe(rows.length);
    expect(db.indicators).toHaveLength(rows.length);
    expect(db.indicators.every((r) => r.original_source && r.source_year && r.vintage === "AHRF 2024-25")).toBe(true);
    const changed: IndicatorRow[] = rows.map((r) => r.indicator_code === "popn_est_24" && r.geo_fips === "49001" ? { ...r, value: 12 } : r);
    await PublicIndicatorIngest.load(client, HrsaAhrf.SOURCE_NAME, "next", changed);
    expect(db.indicators).toHaveLength(rows.length);
    expect(db.indicators.find((r) => r.indicator_code === "popn_est_24" && r.geo_fips === "49001")?.value).toBe(12);
  });
});
