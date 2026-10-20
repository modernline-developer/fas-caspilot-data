import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DATA_SOURCES, GROUPS, anchorFor, sourcesIn } from "./registry";

const INGEST_DIR = join(__dirname, "..", "ingest");
/** Derived or internal names that have an ingest module but are not a public data source. */
const NOT_A_SOURCE = new Set(["need-score"]);

function ingestSourceNames(): string[] {
  return readdirSync(INGEST_DIR)
    .filter((f) => f.endsWith("-http.ts") && !f.endsWith(".test.ts"))
    .flatMap((f) => [...readFileSync(join(INGEST_DIR, f), "utf8").matchAll(/SOURCE_NAME = '([^']+)'/g)].map((m) => m[1]!))
    .filter((n) => !NOT_A_SOURCE.has(n));
}

describe("data source registry", () => {
  it("describes every public source an ingest module writes, by its source_registry name", () => {
    const ids = DATA_SOURCES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const name of ingestSourceNames()) expect(ids, `${name} needs a definition`).toContain(name);
  });

  it("gives each source the three plain-language answers, an https site and at least one app page", () => {
    for (const s of DATA_SOURCES) {
      for (const field of ["name", "owner", "whatItIs", "whatTheyDo", "howWeUseIt", "geography", "cadence", "license"] as const) expect(s[field].trim().length, `${s.id}.${field}`).toBeGreaterThan(0);
      expect(s.siteUrl, s.id).toMatch(/^https:\/\//);
      expect(s.usedIn.length, s.id).toBeGreaterThan(0);
      expect(GROUPS).toContain(s.group);
    }
  });

  it("groups need data before grants and funders and makes unique anchors", () => {
    expect(GROUPS.flatMap((g) => sourcesIn(g))).toHaveLength(DATA_SOURCES.length);
    expect(sourcesIn("Need data")[0]?.id).toBe("census-sahie");
    const anchors = DATA_SOURCES.map(anchorFor);
    expect(new Set(anchors).size).toBe(anchors.length);
    expect(anchors.every((a) => /^source-[a-z0-9-]+$/.test(a))).toBe(true);
  });
});
