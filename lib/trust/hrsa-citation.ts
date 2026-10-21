/** AHRF attribution shared by every view and export that shows these fields. */

export const HRSA_AHRF_URL = "https://data.hrsa.gov/data/download?data=AHRF";

/** Exact citation string. The URL is also the link href. */
export const HRSA_AHRF_CITATION =
  `Health Resources and Services Administration. (2026). Area Health Resources Files [Data set]. ${HRSA_AHRF_URL}`;

export const HRSA_NOT_ENDORSED = "Not endorsed by HRSA/HHS.";

export type HrsaSource = { source: string; year: string };

type Group = { group: string; source: string; year: string; fields: readonly string[] };

/** Fields FAS uses, by group, with the original source and year. No AMA, AHA, ADA, or dental field. */
export const AHRF_GROUPS: readonly Group[] = [
  { group: "Shortage areas", source: "HRSA Data Warehouse", year: "2025", fields: ["hpsa_mentl_hlth_25", "hpsa_prim_care_25"] },
  { group: "Workforce", source: "CMS NPI File", year: "2024", fields: ["np_npi_24", "pa_npi_24", "aprn_npi_24"] },
  { group: "Facilities", source: "CMS Provider of Services", year: "2024", fields: ["fedly_qualfd_hlth_ctr_24", "rural_hlth_clincs_24", "comn_mentl_hlth_ctr_24"] },
  { group: "NHSC", source: "HRSA DNHSC", year: "2024", fields: ["nhsc_mentl_hlth_sites_24", "nhsc_fte_mentl_hlth_provdr_24"] },
  { group: "Child poverty", source: "Census SAIPE", year: "2023", fields: ["pers_povty_0_17_pct_23", "pers_povty_0_17_23", "child_povty_famls_5_17_pct_23", "child_povty_famls_5_17_23"] },
  { group: "Child uninsured", source: "Census SAHIE", year: "2022", fields: ["pers_noins_lt19_pct_22", "pers_noins_lt19_22"] },
  { group: "Births", source: "NCHS Natality", year: "2021-2023", fields: ["births_3yr_avg_23", "lo_birth_wgt_3yr_avg_23"] },
  {
    group: "Disability and assistance", source: "Census ACS", year: "2019-2023",
    fields: ["disbld_civ_nonnstl_lt18_23", "disbld_civ_nonnstl_lt18_pct_23", "disbld_civ_nonnstl_18_64_23", "disbld_civ_nonnstl_18_64_pct_23", "hhld_publc_assistnc_incom_23", "hhld_ssi_23"],
  },
  { group: "SNAP", source: "Census SNAP File", year: "2022", fields: ["food_stamp_recpnt_snap_est_22"] },
  { group: "Unemployment", source: "BLS", year: "2024", fields: ["unemply_rate_ge16_24"] },
  { group: "Place", source: "ERS/USDA", year: "2023", fields: ["rural_urban_contnm_23"] },
  { group: "Population", source: "Census County Pop Est", year: "2024", fields: ["popn_est_24"] },
];

export const AHRF_FIELDS: readonly string[] = AHRF_GROUPS.flatMap((g) => g.fields);

/** One {source, year} per group, in group order. Callers may pass a longer list; duplicates collapse. */
export function ahrfSources(): HrsaSource[] {
  return AHRF_GROUPS.map((g) => ({ source: g.source, year: g.year }));
}

/** Sources for the fields a section actually shows, in group order, duplicates collapsed. */
export function sourcesFor(fields: readonly string[]): HrsaSource[] {
  const want = new Set(fields), seen = new Set<string>(), out: HrsaSource[] = [];
  for (const g of AHRF_GROUPS) {
    const key = `${g.source}\0${g.year}`;
    if (!g.fields.some((f) => want.has(f)) || seen.has(key)) continue;
    seen.add(key);
    out.push({ source: g.source, year: g.year });
  }
  return out;
}

/** `Original sources: Name (year); …` with duplicate source-and-year pairs dropped. */
export function hrsaSourceLine(sources: readonly HrsaSource[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const s of sources) {
    const key = `${s.source}\0${s.year}`;
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(`${s.source} (${s.year})`);
  }
  return `Original sources: ${parts.join("; ")}.`;
}
