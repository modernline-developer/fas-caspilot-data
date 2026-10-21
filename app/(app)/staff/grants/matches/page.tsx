import { randomUUID } from "node:crypto";
import Link from "next/link";
import { MatchList } from "@/components/grants/MatchList";
import { EmptyState, ErrorState, PageHeader, Section, Stack } from "@/components/layout";
import { SourceFooter } from "@/components/trust";
import { NOT_AVAILABLE } from "@/lib/dashboard/cards";
import { MatchQuery, type MatchList as MatchData } from "@/lib/grants/match-query";
import { parseTopic, TOPICS } from "@/lib/grants/topics";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const CHIP = "inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 aria-[current=true]:border-primary aria-[current=true]:bg-primary/10 aria-[current=true]:font-medium lg:min-h-9";

export default async function GrantMatchesPage({ searchParams }: { searchParams: Promise<{ topic?: string | string[] }> }) {
  const topic = parseTopic((await searchParams).topic);
  const client = await createClient();
  const orgId = client ? (await client.auth.getUser()).data.user?.app_metadata?.org_id : null;
  const data: MatchData | null = client && typeof orgId === "string" ? await MatchQuery.list(client, orgId, new Date()).catch((e: unknown) => { console.error("[grant-matches] load failed", { message: e instanceof Error ? e.message : "unknown" }); return null; }) : null;
  const all = data?.rows ?? [], rows = topic ? all.filter((r) => r.mentalHealth) : all, mentalCount = all.filter((r) => r.mentalHealth).length;
  const rules = data?.config ? `${data.config.id}${data.config.draft ? " DRAFT" : ""}` : null;
  const description = rules ? `Scored against the ${rules} rules · ${data?.rows.length ?? 0} open opportunities${data?.asOf ? ` · as of ${data.asOf}` : ""}` : "Fit scores for open grant opportunities, with the reasons behind each one.";
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="WORKSPACE" title="Grant matches" description={description} />
      {data === null ? <ErrorState message="Couldn't load grant matches" referenceId={randomUUID()} href="/staff/grants/matches">Something went wrong loading stored matches. Try again.</ErrorState>
        : data.config === null ? <EmptyState title="Matching is not switched on yet">An admin approves the matching rules before scores appear.</EmptyState>
        : data.rows.length === 0 ? <EmptyState title="No open opportunities yet">Scores appear after the next opportunity ingest and match run.</EmptyState>
        : <Section title={`${rows.length} open ${topic ? `${TOPICS[topic].toLowerCase()} ` : ""}${rows.length === 1 ? "opportunity" : "opportunities"}, best fit first`}>
            <nav aria-label="Filter by topic" data-slot="topic-filter" className="flex flex-wrap gap-2">
              <Link href="/staff/grants/matches" aria-current={topic === null} className={CHIP}>All grants <span className="tabular-nums text-muted-foreground">{all.length}</span></Link>
              <Link href="/staff/grants/matches?topic=mental-health" aria-current={topic === "mental-health"} className={CHIP}>{TOPICS["mental-health"]} <span className="tabular-nums text-muted-foreground">{mentalCount}</span></Link>
            </nav>
            {rows.length === 0 ? (
              <EmptyState title="No mental health grants open right now" headingLevel="h3">
                Grants that mention mental health, behavioral health, therapy or counseling in their title or description appear here.{" "}
                <Link href="/staff/grants/matches" className="underline">Show all grants</Link>
              </EmptyState>
            )
              : <MatchList key={topic ?? "all"} rows={rows} asOf={data.asOf ?? undefined} />}
            <SourceFooter source="Grants.gov" period="open opportunities" n={rows.length} asOf={data.asOf ?? NOT_AVAILABLE} />
          </Section>}
    </Stack>
  );
}
