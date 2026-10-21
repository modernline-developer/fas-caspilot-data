import { readFileSync, writeFileSync } from "node:fs";
import { allowlistFromCsv, renderAllowlist } from "../packages/ingest/hrsa_ahrf/allowlist.ts";

const csvPath = "docs/research/ahrf_2024_2025_variable_sources.csv";
const outPath = "packages/ingest/hrsa_ahrf/allowlist.json";
const next = renderAllowlist(allowlistFromCsv(readFileSync(csvPath, "utf8")));
if (process.argv.includes("--check")) {
  if (readFileSync(outPath, "utf8") !== next) {
    console.error("allowlist.json is stale. Run: node --experimental-strip-types scripts/generate-ahrf-allowlist.ts");
    process.exit(1);
  }
} else {
  writeFileSync(outPath, next);
}
