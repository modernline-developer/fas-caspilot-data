import Link from "next/link";
import { notFound } from "next/navigation";
import { StrategyView } from "@/components/funders/StrategyView";
import { PageHeader, Stack } from "@/components/layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadDetail } from "@/lib/funders/detail";
import { STATUS_WORDS, TYPE_WORDS } from "@/lib/funders/funder";
import { createClient } from "@/lib/supabase/server";
import { WRAP } from "@/lib/funders/wrap";

export const dynamic = "force-dynamic";
/** One funder (issue #503): info, latest watched website updates, and its strategy. Staff/admin only; RLS scopes it to the caller's org. */
export default async function FunderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params, client = await createClient(), d = client ? await loadDetail(client, slug) : null;
  if (!d) notFound();
  const f = d.funder;
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="FUNDERS & DONORS" title={f.name} description={`${TYPE_WORDS[f.type]} · ${STATUS_WORDS[f.status]}`} />
      <Card><CardHeader><CardTitle><h2 className="text-xl font-semibold">Info</h2></CardTitle></CardHeader><CardContent className={`text-sm ${WRAP}`}>
        <ul>
          {f.contact ? <li>Contact: {f.contact}</li> : null}
          {f.website_url ? <li>Website: <a href={f.website_url} target="_blank" rel="noopener noreferrer" className="underline">{f.website_url}</a></li> : null}
          {f.last_gift_amount !== null ? <li>Last gift: ${f.last_gift_amount.toLocaleString("en-US")}{f.last_gift_date ? ` on ${f.last_gift_date}` : ""}</li> : null}
          {f.notes ? <li>Notes: {f.notes}</li> : null}
        </ul>
        <Link href={`/staff/funders?edit=${f.id}`} className="underline">Edit</Link>
      </CardContent></Card>
      <Card><CardHeader><CardTitle><h2 className="text-xl font-semibold">Latest website updates</h2></CardTitle></CardHeader><CardContent className={`text-sm ${WRAP}`}>
        {d.updates.length ? <ul>{d.updates.map((u) => <li key={u.link}><a href={u.link} target="_blank" rel="noopener noreferrer" className="underline">{u.title}</a> · {u.date}</li>)}</ul>
          : <p className="text-muted-foreground">No updates seen yet.</p>}
      </CardContent></Card>
      <StrategyView strategy={d.strategy} />
      <Link href="/staff/funders/strategy" className="underline">General funding strategy</Link>
    </Stack>
  );
}
