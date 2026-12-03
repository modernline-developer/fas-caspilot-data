import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LIST_LABELS, type FundingCard as Card_, type ListId } from "@/lib/home/funding";

/** Government grants card (issue #503): four short lists from stored Grants.gov rows; null is a failed load. */
export function FundingCard({ card }: { card: Card_ | null }) {
  const id = "home-funding-government", lists = card ? (Object.keys(LIST_LABELS) as ListId[]) : [];
  return (
    <section aria-labelledby={id} data-slot="home-funding" data-kind="government" data-state={card ? "items" : "error"}><Card className="h-full">
      <CardHeader><CardTitle><h2 id={id} className="text-xl font-semibold">Government grants</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {!card ? <p className="text-muted-foreground">Funding could not be loaded right now.</p>
          : lists.map((l) => (
            <div key={l} data-list={l}>
              <h3 className="font-medium">{LIST_LABELS[l]}</h3>
              {card.lists[l].length === 0 ? <p className="text-muted-foreground">None right now.</p> : (
                <ul>{card.lists[l].map((g) => <li key={g.id}>{g.title} · {g.funder} · {g.closes}{g.note ? ` · ${g.note}` : ""}</li>)}</ul>
              )}
            </div>
          ))}
        <Link href="/staff/grants/matches" className="inline-flex min-h-11 items-center self-start underline underline-offset-4">Open grant matches</Link>
      </CardContent>
    </Card></section>
  );
}
