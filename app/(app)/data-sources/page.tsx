import Link from "next/link";
import { PageHeader, Stack } from "@/components/layout";
import { SourceCard, SourcesToc } from "@/components/data-sources";
import { buttonVariants } from "@/components/ui/button";
import { DATA_SOURCES, GROUPS, sourcesIn } from "@/lib/data-sources/registry";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const DESCRIPTION = "Every public database FAS Evidence pulls from: what the site is, what they do, and how we use their data in this app.";
const EYEBROW = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";
const BLURB: Record<(typeof GROUPS)[number], string> = {
  "Need data": "County-level public statistics that describe the families FAS serves. They feed the county need map, the need score and evidence packets.",
  "Grants and funders": "Federal and nonprofit records about funding. They feed grant matching, past-winner research and FAS's own federal eligibility check.",
  "News": "Public news headlines on the topics FAS works in. They feed the news card on the home page.",
};

export default async function DataSourcesPage() {
  const client = await createClient();
  const role = client ? (await client.auth.getUser()).data.user?.app_metadata?.role : null;
  const groups = GROUPS.map((label) => ({ label, sources: sourcesIn(label) }));
  return (
    <Stack gap={6}>
      <PageHeader eyebrow={role === "board_viewer" ? "BOARD" : "WORKSPACE"} title="Public data sources" description={DESCRIPTION} actions={<Link href="/methodology" className={buttonVariants({ variant: "outline" })}>Need score methodology</Link>} />
      <p data-slot="sources-count" className="max-w-prose text-sm">
        {DATA_SOURCES.length} sources, all free public data. Data use is limited to measuring the problem FAS solves and supporting FAS grant applications. No resale, no other use. Nothing here is FAS client data.
      </p>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <SourcesToc groups={groups} />
        <Stack gap={12}>
          {groups.map((g) => (
            <section key={g.label} aria-labelledby={`group-${g.label.replace(/\s+/g, "-").toLowerCase()}`} data-slot="source-group" className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <p className={EYEBROW}>{g.sources.length} sources</p>
                <h2 id={`group-${g.label.replace(/\s+/g, "-").toLowerCase()}`} tabIndex={-1} className="scroll-mt-20 font-serif text-2xl font-semibold leading-snug">{g.label}</h2>
                <p className="max-w-prose text-sm text-muted-foreground">{BLURB[g.label]}</p>
              </div>
              {g.sources.map((s) => <SourceCard key={s.id} source={s} />)}
            </section>
          ))}
        </Stack>
      </div>
      <p data-slot="source-footer" className="text-xs font-medium tracking-wide text-muted-foreground">Vintages and the date of each last load are on the Freshness page. Reference-only sources cited in documents but not loaded are listed in docs/DATA_SOURCES.md.</p>
    </Stack>
  );
}
