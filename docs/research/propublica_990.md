# ProPublica Nonprofit Explorer API

> Deep Research source card. Checked 2026-10-12, ~10:55 PM MT from the box. **VERIFIED-direct** = seen live that night · **TODO** = not yet verified from public sources; must be checked before use.

```
SOURCE: Nonprofit Explorer — ProPublica
ENDPOINT / FILE: https://projects.propublica.org/nonprofits/api/v2/search.json, /api/v2/organizations/{ein}.json   VERIFIED-direct 2026-10-12 (HTTP 200)
AUTH: none                     RATE LIMITS: none published; we self-limit to 30/min
LATEST VINTAGE: extracted financials through tax periods ending 2023; filing list through 2024 (VERIFIED-direct 2026-10-17)   CADENCE: follows IRS e-file releases, several a year (INFERENCE)
GEOGRAPHY: organization (city/state)
LICENSE / TERMS: ProPublica Data Terms of Use (linked from the API page)   PERMITTED FOR FAS GRANT USE: yes, with citation; no raw redistribution
REQUIRED NOTICES: cite ProPublica wherever its data is published (PROPUBLICA_ATTRIBUTION in lib/grants/winner-profile.ts)
FIELDS WE USE: ein, name, city, state, ntee_code, filings
KNOWN LIMITS: third-party repackaging of IRS data; IRS lag of 1–2 years
SAMPLE CALL: curl -s 'https://projects.propublica.org/nonprofits/api/v2/search.json?q=family&state%5Bid%5D=UT'
```
1. **Endpoint:** the sample call returned 200 JSON, `total_results: 584` for Utah. **VERIFIED-direct.**
2. **Terms (VERIFIED-direct 2026-10-17):** `https://projects.propublica.org/nonprofits/api` says *"Usage constitues agreement to our Data Terms of Use"*. That page resolves to `https://projects.propublica.org/datastore/terms/` and says: *"You can't republish the raw data in its entirety or otherwise distribute the data (in whole or in part) on a stand-alone basis. You can't change the data except to update or correct it. You can't charge people money to look at the data or sell advertising specifically against it. You can't sub-license or resell the data to others. If you use the data for publication, you must cite ProPublica."* **Permitted for FAS grant use: yes.** Citing funder facts inside a grant application or evidence packet is use, not stand-alone redistribution. Every place we show them carries the ProPublica citation. Never export the raw API rows as a dataset.
3. **No match (VERIFIED-direct 2026-10-17):** a search with zero results answers **HTTP 404** with a normal JSON body (`{"total_results":0,"organizations":[],...}`), and an unknown EIN is 404 too. The ingest treats both as "not found" (#210).
4. **Vintage (VERIFIED-direct 2026-10-17):** `/organizations/131624100.json` lists `filings_with_data` up to `tax_prd` 202306 (updated 2025-08-05) and `filings_without_data` up to 202406; `/organizations/942638178.json` (a Utah result) has extracted data up to 202212 and an organization record updated 2026-09-16. So extracted financials run about 2–3 years behind and the filing list about 2 years behind, in line with the IRS lag.
