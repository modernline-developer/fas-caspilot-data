/**
 * The public data sources FAS Evidence pulls from, in plain words for staff, board members and grant reviewers.
 * `id` is the `source_registry.name` the ingest module writes (see `SOURCE_NAME` in `lib/ingest/*-http.ts`), so the
 * Freshness page and this page describe the same row. Facts mirror `docs/DATA_SOURCES.md`; change them there first.
 */
export type SourceGroup = "Need data" | "Grants and funders" | "News";
export type DataSource = {
  id: string; name: string; owner: string; group: SourceGroup; siteUrl: string;
  whatItIs: string; whatTheyDo: string; howWeUseIt: string;
  geography: string; cadence: string; license: string; usedIn: readonly string[]; note?: string;
};

export const GROUPS: readonly SourceGroup[] = ["Need data", "Grants and funders", "News"];

export const DATA_SOURCES: readonly DataSource[] = [
  {
    id: "census-sahie", name: "Small Area Health Insurance Estimates (SAHIE)", owner: "U.S. Census Bureau", group: "Need data", siteUrl: "https://www.census.gov/programs-surveys/sahie.html",
    whatItIs: "A Census Bureau program that estimates health insurance coverage for every U.S. county.",
    whatTheyDo: "They combine survey answers, tax records and program enrollment to model how many people lack insurance, by age and income band.",
    howWeUseIt: "We load the uninsured count and rate for all 29 Utah counties. The uninsured rate is one of the inputs to the county need score.",
    geography: "County", cadence: "Annual", license: "Federal public data", usedIn: ["County need map", "Methodology", "Evidence packets"],
  },
  {
    id: "census-saipe", name: "Small Area Income and Poverty Estimates (SAIPE)", owner: "U.S. Census Bureau", group: "Need data", siteUrl: "https://www.census.gov/programs-surveys/saipe.html",
    whatItIs: "A Census Bureau program that produces yearly poverty and income estimates for counties and school districts.",
    whatTheyDo: "They model poverty from the American Community Survey, tax returns and SNAP records so small counties get a usable yearly number.",
    howWeUseIt: "We load the all-ages and under-18 poverty counts and rates, with their margins of error. Poverty and child poverty are need-score inputs.",
    geography: "County", cadence: "Annual", license: "Federal public data", usedIn: ["County need map", "Methodology", "Evidence packets"],
  },
  {
    id: "census-acs", name: "American Community Survey 5-year (ACS)", owner: "U.S. Census Bureau", group: "Need data", siteUrl: "https://www.census.gov/programs-surveys/acs",
    whatItIs: "The Census Bureau's ongoing household survey, pooled over five years so every county has reliable figures.",
    whatTheyDo: "They survey about 3.5 million addresses a year on population, housing, family structure, veterans, transport and more.",
    howWeUseIt: "We load total population, households, veterans, single-parent households and households with no vehicle, and derive the single-parent and no-vehicle percentages used in the need score.",
    geography: "County", cadence: "Annual", license: "Federal public data", usedIn: ["County need map", "Methodology", "Team dashboard"],
  },
  {
    id: "hrsa-hpsa-mh", name: "Mental Health Professional Shortage Areas (HPSA)", owner: "Health Resources and Services Administration (HRSA)", group: "Need data", siteUrl: "https://data.hrsa.gov/topics/health-workforce/shortage-areas",
    whatItIs: "HRSA's official list of places with too few mental health providers for the people who live there.",
    whatTheyDo: "They score each shortage area from 0 to 25 and publish the designated population, which drives federal provider incentives.",
    howWeUseIt: "We keep the Utah rows and roll them up to the county, so the need map can show where therapy is hardest to find.",
    geography: "Service area, rolled up to county", cadence: "Refreshed daily by HRSA", license: "Federal public data", usedIn: ["County need map", "Evidence packets"],
  },
  {
    id: "cdc-places", name: "PLACES", owner: "Centers for Disease Control and Prevention (CDC)", group: "Need data", siteUrl: "https://www.cdc.gov/places/",
    whatItIs: "A CDC project that estimates health measures for every county, city, tract and ZIP code in the country.",
    whatTheyDo: "They model local prevalence of conditions like depression and frequent mental distress from the national BRFSS phone survey.",
    howWeUseIt: "We load the county rates of depression and frequent mental distress as context for the need map and evidence packets.",
    geography: "County", cadence: "Annual", license: "Public, no restrictions", usedIn: ["County need map", "Evidence packets"],
  },
  {
    id: "ut_courts", name: "Utah Courts caseload statistics", owner: "Utah Administrative Office of the Courts", group: "Need data", siteUrl: "https://www.utcourts.gov/en/about/reports/caseload.html",
    whatItIs: "The state court system's published counts of case filings by court type and location.",
    whatTheyDo: "They publish a yearly Excel workbook of statewide filings so the public and the legislature can see court workload.",
    howWeUseIt: "We load filings by court type and county. Court activity shows the court-referred demand FAS serves. No individual cases or documents are used.",
    geography: "County and judicial district", cadence: "Annual (file download)", license: "Public records; AOC confirmed no restrictions", usedIn: ["County need map", "Evidence packets"],
  },
  {
    id: "va-vetpop", name: "VetPop county projections", owner: "U.S. Department of Veterans Affairs", group: "Need data", siteUrl: "https://www.data.va.gov/",
    whatItIs: "The VA's official model of how many veterans live in each county, now and in future years.",
    whatTheyDo: "They project the living veteran population by county, age and sex from VA and Census records.",
    howWeUseIt: "We sum age and sex groups to one veteran count per county per fiscal year and round to thousands. It sizes the veteran families FAS may serve.",
    geography: "County", cadence: "Annual", license: "CC0 public domain", usedIn: ["County need map", "Evidence packets"],
  },
  {
    id: "grants_gov", name: "Simpler.Grants.gov", owner: "U.S. Department of Health and Human Services", group: "Grants and funders", siteUrl: "https://simpler.grants.gov/",
    whatItIs: "The federal government's central listing of grant opportunities, with a modern search API.",
    whatTheyDo: "They publish every open federal funding opportunity: agency, deadlines, award range, eligibility and description.",
    howWeUseIt: "A weekly sweep pulls open opportunities for FAS's themes and Assistance Listings. Each one is scored against the FAS profile to produce grant matches.",
    geography: "National", cadence: "Weekly sweep", license: "Federal public data (free API key)", usedIn: ["Grant matches", "Applications"],
  },
  {
    id: "usaspending", name: "USAspending.gov", owner: "U.S. Department of the Treasury", group: "Grants and funders", siteUrl: "https://www.usaspending.gov/",
    whatItIs: "The official open record of where federal money goes, award by award.",
    whatTheyDo: "They publish every federal grant and contract award with the recipient, amount, program and place of performance.",
    howWeUseIt: "For each opportunity we fetch similar past awards so staff can see who won, how much, and read the award description. Subawards are incomplete, so small pass-through grantees may be missing.",
    geography: "National, filtered to place of performance", cadence: "On request, cached 30 days", license: "Federal public data (no key)", usedIn: ["Grant matches"],
  },
  {
    id: "ojp_awards", name: "DOJ Office of Justice Programs award pages", owner: "U.S. Department of Justice", group: "Grants and funders", siteUrl: "https://www.ojp.gov/funding/explore/awards",
    whatItIs: "Public pages where DOJ bureaus (OVC, BJA, OJJDP and others) describe each award they made.",
    whatTheyDo: "They publish the abstract of the original award so the public can see what a funded project proposed.",
    howWeUseIt: "We read the abstract for DOJ awards that look like FAS's work, for analysis only. Abstract text is never copied into FAS drafts or exports.",
    geography: "National", cadence: "On request, cached 30 days", license: "Public domain; 1 request per second", usedIn: ["Grant matches"],
    note: "As of October 2026 these pages redirect anonymous readers to sign in, so most rows are stored as not published.",
  },
  {
    id: "propublica_990", name: "ProPublica Nonprofit Explorer", owner: "ProPublica", group: "Grants and funders", siteUrl: "https://projects.propublica.org/nonprofits/",
    whatItIs: "A free database of nonprofit and foundation IRS filings (Form 990) built by the newsroom ProPublica.",
    whatTheyDo: "They index every public 990 filing so anyone can look up an organization's revenue, expenses and grant-making.",
    howWeUseIt: "We look up the past winners of similar awards and the filing totals of foundations FAS could approach. No officer names or pay are stored.",
    geography: "National", cadence: "Quarterly for funders; on request for winners", license: "ProPublica Data Terms of Use; attribution shown wherever used", usedIn: ["Grant matches", "Foundation grants"],
  },
  {
    id: "sam-registration", name: "SAM.gov Entity API", owner: "U.S. General Services Administration", group: "Grants and funders", siteUrl: "https://sam.gov/",
    whatItIs: "The System for Award Management, where every organization that receives federal funds must register.",
    whatTheyDo: "They issue the Unique Entity ID and track whether a registration is active, which federal grants require.",
    howWeUseIt: "A weekly check reads FAS's own public registration status and warns 60 days before it lapses. Only FAS's record is read.",
    geography: "FAS only", cadence: "Weekly check", license: "Federal public data (API key)", usedIn: ["Applications", "Ingest alerts"],
  },
  {
    id: "gdelt-news", name: "GDELT DOC 2.0 news search", owner: "The GDELT Project", group: "News", siteUrl: "https://www.gdeltproject.org/",
    whatItIs: "A free, open index of news coverage from around the world, searchable by keyword.",
    whatTheyDo: "They monitor online news in many languages and publish each article's headline, link, outlet and date.",
    howWeUseIt: "Once a day we search five topics (family courts, custody, court-referred therapy, family advocacy, mental health) and show the newest headlines on the home page.",
    geography: "National (one topic Utah)", cadence: "Daily", license: "Free for commercial and nonprofit use with credit", usedIn: ["Home"],
  },
];

export function sourcesIn(group: SourceGroup): DataSource[] {
  return DATA_SOURCES.filter((s) => s.group === group);
}

/** Anchor id for the on-page table of contents. */
export function anchorFor(source: DataSource): string {
  return `source-${source.id.replace(/_/g, "-")}`;
}
