import Link from "next/link";
import { FunderForm } from "@/components/funders/FunderForm";
import { FunderImport } from "@/components/funders/FunderImport";
import { EmptyState, Grid, PageHeader, Stack } from "@/components/layout";
import { listFunders, STATUS_WORDS, TYPE_WORDS, type Funder } from "@/lib/funders/funder";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
/** Funders & Donors (issue #503): FAS's own list, add and edit. `?edit=<id>` opens that funder in the form. Staff/admin only (`/staff` guard, RLS). */
const lastGift = (f: Funder): string => (f.last_gift_amount === null ? ""
  : ` · last gift $${f.last_gift_amount.toLocaleString("en-US")}${f.last_gift_date ? ` on ${f.last_gift_date}` : ""}`);

export default async function FundersPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  let rows: Funder[] | null = null;
  try {
    const client = await createClient();
    rows = client ? await listFunders(client) : [];
  } catch (e) {
    console.error("[funders] list failed", { message: e instanceof Error ? e.message : "unknown" });
  }
  const editing = rows?.find((f) => f.id === edit);
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="FUNDING" title="Funders & Donors"
        description="People and organisations who give to FAS or might. FAS's own records only."
        actions={<Link href="/staff/funders/strategy" className="underline">General strategy</Link>} />
      <Grid cols={2}>
        <section data-slot="funder-list">
          {rows === null ? <p className="text-sm text-muted-foreground">Funders could not be loaded right now.</p>
            : rows.length === 0 ? <EmptyState title="No funders yet">Add the first funder or donor with the form.</EmptyState> : (
              <ul className="divide-y text-sm">{rows.map((f) => (
                <li key={f.id} className="py-2">
                  <Link href={`/staff/funders/${f.slug}`} className="font-medium underline">{f.name}</Link>
                  {` · ${TYPE_WORDS[f.type]} · ${STATUS_WORDS[f.status]}${lastGift(f)}`}
                  {f.website_url ? <>{" · "}<a href={f.website_url} target="_blank" rel="noopener noreferrer" className="underline">website</a></> : null}
                  {" "}<Link href={`/staff/funders?edit=${f.id}`} className="underline">Edit</Link></li>
              ))}</ul>
            )}
        </section>
        <Stack gap={6}><FunderForm key={editing?.id ?? "new"} funder={editing} /><FunderImport /></Stack>
      </Grid>
    </Stack>
  );
}
