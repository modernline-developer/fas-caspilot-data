import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { STATUS_WORDS, type FundersCard as Data, type Funder } from "@/lib/funders/funder";

const List = ({ title, rows }: { title: string; rows: Funder[] }) => (
  <div><h3 className="font-medium">{title}</h3>{rows.length === 0 ? <p className="text-muted-foreground">None right now.</p>
    : <ul>{rows.map((f) => <li key={f.id}><Link href={`/staff/funders/${f.slug}`} className="inline-flex min-h-11 items-center underline">{f.name}</Link> · {STATUS_WORDS[f.status]}</li>)}</ul>}</div>
);
/** Funders & Donors card (issue #503), mirroring the grants card: liked/saved and in progress; null is a failed load. */
export function FundersCard({ data }: { data: Data | null }) {
  return (
    <section aria-labelledby="home-funders" data-slot="home-funders"><Card className="h-full">
      <CardHeader><CardTitle><h2 id="home-funders" className="text-xl font-semibold">Funders & Donors</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {!data ? <p className="text-muted-foreground">Funders could not be loaded right now.</p>
          : data.total === 0 ? <p className="text-muted-foreground">No funders or donors recorded yet.</p>
          : <><List title="Liked / saved" rows={data.saved} /><List title="In progress (asked or pledged)" rows={data.inProgress} />
            <div data-slot="funder-updates"><h3 className="font-medium">Latest website updates</h3>{data.updates?.length ? (
              <ul>{data.updates.map((u) => <li key={u.link}><a href={u.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">{u.title}</a> · {u.funder} · {u.date}</li>)}</ul>
            ) : <p className="text-muted-foreground">No updates seen yet.</p>}</div></>}
        <Link href="/staff/funders" className="inline-flex min-h-11 items-center self-start underline underline-offset-4">{data?.total ? "Open Funders & Donors" : "Add a funder"}</Link>
      </CardContent>
    </Card></section>
  );
}
