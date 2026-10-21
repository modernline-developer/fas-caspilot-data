import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HrsaCitation } from "@/components/trust/HrsaCitation";
import { AhrfSection } from "@/components/methodology/ahrf";
import {
  AHRF_FIELDS, AHRF_GROUPS, HRSA_AHRF_CITATION, HRSA_AHRF_URL, HRSA_NOT_ENDORSED, ahrfSources, hrsaSourceLine,
} from "./hrsa-citation";

const BANNED = ["tot_md_do_psych", "tot_md_do_child_psych", "md_nf_psych", "md_nf_child_psych", "dent_npi_24", "hpsa_dent_25"];
const DOCS = ["docs/research/hrsa_ahrf.md", "docs/DATA_SOURCES.md", "docs/research/README.md", "lib/trust/hrsa-citation.ts", "components/trust/HrsaCitation.tsx", "components/methodology/ahrf.tsx"];

describe("HrsaCitation", () => {
  it("renders the exact citation, the link href, the original sources, and the disclaimer, with no logo", () => {
    expect(HRSA_AHRF_CITATION).toBe(
      "Health Resources and Services Administration. (2026). Area Health Resources Files [Data set]. https://data.hrsa.gov/data/download?data=AHRF",
    );
    const html = renderToStaticMarkup(createElement(HrsaCitation, { sources: ahrfSources() }));
    expect(html.replace(/<[^>]+>/g, "")).toContain(HRSA_AHRF_CITATION);
    expect(html).toContain(`href="${HRSA_AHRF_URL}"`);
    expect(html).toContain(HRSA_NOT_ENDORSED);
    expect(html).toContain("HRSA Data Warehouse (2025)");
    expect(html).toContain("Census ACS (2019-2023)");
    expect(html).toContain('data-logo="omitted"');
    expect(html).not.toContain("<img");
    expect(html).not.toMatch(/logo\.(svg|png)/);
  });

  it("collapses a repeated source and year and keeps distinct years", () => {
    expect(hrsaSourceLine([{ source: "Census SAIPE", year: "2023" }, { source: "Census SAIPE", year: "2023" }, { source: "BLS", year: "2024" }]))
      .toBe("Original sources: Census SAIPE (2023); BLS (2024).");
  });

  it("lists the allowlist by group and does not name an AMA, AHA, ADA, or dental field as used", () => {
    expect(AHRF_FIELDS).toHaveLength(28);
    expect(new Set(AHRF_FIELDS).size).toBe(28);
    expect(AHRF_GROUPS.map((g) => g.group)).toEqual([
      "Shortage areas", "Workforce", "Facilities", "NHSC", "Child poverty", "Child uninsured", "Births",
      "Disability and assistance", "SNAP", "Unemployment", "Place", "Population",
    ]);
    const markup = renderToStaticMarkup(createElement(AhrfSection));
    expect(markup).toContain("only cross-check need score v2");
    expect(markup).toContain("do not change its weights");
    expect(markup).toContain("per 10,000 residents");
    expect(markup).toContain("&lt;11");
    expect(markup).toContain("AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.");
    for (const file of DOCS) {
      const text = readFileSync(file, "utf8");
      for (const name of BANNED) expect(text, `${file} names ${name}`).not.toContain(name);
    }
    const row = readFileSync("docs/DATA_SOURCES.md", "utf8").split("\n").find((l) => l.includes("`hrsa_ahrf`"));
    expect(row).toBeTruthy();
    expect(row).not.toMatch(/Behavioral health workforce/i);
    expect(row).not.toMatch(/no usage limitations/i);
  });
});
