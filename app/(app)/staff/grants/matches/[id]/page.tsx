import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GrantDecision } from "@/components/grants/GrantDecision";
import { GrantListing } from "@/components/grants/GrantListing";
import { MatchPanel } from "@/components/grants/MatchPanel";
import { EmptyState, ErrorState, PageHeader, Stack } from "@/components/layout";
import { SourceFooter } from "@/components/trust";
import { buttonVariants } from "@/components/ui/button";
import { NOT_AVAILABLE } from "@/lib/dashboard/cards";
import { grantRead } from "@/lib/grants/listing";
import { MatchQuery } from "@/lib/grants/match-query";
import { getVerifiedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function GrantMatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID.test(id)) notFound();
  const { supabase: client, user } = await getVerifiedUser();
  const orgId = user?.app_metadata?.org_id;
  const data = client && typeof orgId === "string" ? await MatchQuery.list(client, orgId, new Date()).catch((e: unknown) => { console.error("[grant-match] load failed", { message: e instanceof Error ? e.message : "unknown" }); return null; }) : null;
  const row = data?.rows.find((r) => r.id === id) ?? null;
  if (data === null) return <ErrorState message="Couldn't load this grant" referenceId={randomUUID()} href={`/staff/grants/matches/${id}`}>Something went wrong loading the stored match. Try again.</ErrorState>;
  if (data.config === null) return <EmptyState title="Matching is not switched on yet">An admin approves the matching rules before a grant can be opened.</EmptyState>;
  if (row === null) return <EmptyState title="This grant is not in the open matches"><Link href="/staff/grants/matches" className="underline">Back to matches</Link></EmptyState>;
  let listing = null;
  if (client && row.opportunityId) {
    try {
      const { data: opp, error } = await client.from("opportunity").select("description,eligibility,assistance_listing,posted_date,raw").eq("id", row.opportunityId).maybeSingle();
      if (error || !opp) console.error("[grant-match] listing failed", { message: error?.message ?? "missing" });
      else listing = grantRead(opp);
    } catch (e: unknown) {
      console.error("[grant-match] listing failed", { message: e instanceof Error ? e.message : "unknown" });
    }
  }
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="GRANT" title={row.title} description={`${row.funder} · ${row.closes} · ${row.award}`} actions={<Link href="/staff/grants/matches" className={buttonVariants({ variant: "outline" })}>All matches</Link>} />
      <div data-slot="grant-detail" className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,24rem)]">
        <GrantListing read={listing} />
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          <GrantDecision opportunityId={row.opportunityId} matchId={row.id} status={row.status} />
          <MatchPanel id="match-detail" row={row} asOf={data.asOf ?? undefined} focus={false} showTitle={false} />
        </div>
      </div>
      <SourceFooter source="Grants.gov" period="open opportunities" n={1} asOf={data.asOf ?? NOT_AVAILABLE} />
    </Stack>
  );
}
