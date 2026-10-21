import { HrsaCitation } from "@/components/trust/HrsaCitation";
import { AHRF_GROUPS, ahrfSources } from "@/lib/trust/hrsa-citation";

export const AHRF_HEADLINE = "Area Health Resources Files cross-check need score v2 without changing its weights.";
const CMHC = "AHRF counts only Medicare-certified CMHCs; 0 does not mean no CMHC.";

/** Methodology section body: allowlist by group, exclusions, rates, suppression, and the HRSA citation. */
export function AhrfSection() {
  return (
    <div data-slot="ahrf-section" className="flex max-w-prose flex-col gap-3 text-sm leading-7">
      <p>These Utah county fields only cross-check need score v2. They are not inputs, and they do not change its weights.</p>
      <ul data-slot="ahrf-groups" className="flex list-disc flex-col gap-1 pl-5">
        {AHRF_GROUPS.map((g) => (
          <li key={g.group} className="break-words"><span className="font-medium">{g.group}.</span> {g.fields.join(", ")}. {g.source} ({g.year}).</li>
        ))}
      </ul>
      <p>
        Variables whose Technical Documentation source is the American Medical Association, the American Hospital Association,
        or the American Dental Association are excluded, because those owners restrict copying. All dental fields are excluded.
        Check that source column before adding a variable.
      </p>
      <p>
        Counts are shown per 10,000 residents. Percent fields stay percents. When the underlying count is 1 to 10, the count and any rate
        or percentage derived from it show &lt;11, including for staff. A count of 0 shows 0. Missing data shows Not published.
      </p>
      <p>{CMHC} That facility count is a staff note and is not shown on public views.</p>
      <HrsaCitation sources={ahrfSources()} />
    </div>
  );
}
