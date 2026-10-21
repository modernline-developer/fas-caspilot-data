import { HRSA_AHRF_CITATION, HRSA_AHRF_URL, HRSA_NOT_ENDORSED, hrsaSourceLine, type HrsaSource } from "@/lib/trust/hrsa-citation";

/**
 * Text-only AHRF footer. HHS does not allow private-sector use of its logo or seal
 * (https://www.hhs.gov/web/policies-and-standards/web-policies/logo-seal-and-symbol-policies/index.html),
 * and a logo would read as endorsement. The disclaimer stays; no logo is rendered.
 */
export function HrsaCitation({ sources }: { sources: readonly HrsaSource[] }) {
  const [before = "", after = ""] = HRSA_AHRF_CITATION.split(HRSA_AHRF_URL);
  return (
    <footer data-slot="hrsa-citation" data-logo="omitted" className="flex max-w-prose flex-col gap-1 text-sm text-muted-foreground">
      <p>
        {before}
        <a href={HRSA_AHRF_URL} className="break-all underline underline-offset-4">{HRSA_AHRF_URL}</a>
        {after}
      </p>
      <p>{hrsaSourceLine(sources)}</p>
      <p>{HRSA_NOT_ENDORSED}</p>
    </footer>
  );
}
