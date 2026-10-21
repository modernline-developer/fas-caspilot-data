import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LIST_LABELS, type FundingCard as Card_, type Kind, type ListId } from "@/lib/home/funding";

const TITLE: Record<Kind, string> = { government: "Government grants", foundation: "Foundations and private donors" };
/** Funding card (issue #503): four short lists per kind; null is a failed load; a foundation card with no stored source says so. */
export function FundingCard({ kind, card }: { kind: Kind; card: Card_ | null }) {
  const id = `home-funding-${kind}`, lists = card ? (Object.keys(LIST_LABELS) as ListId[]) : [];
  return (
    <section aria-labelledby={id} data-slot="home-funding" data-kind={kind} data-state={card?.state ?? "error"}><Card className="h-full">
      <CardHeader><CardTitle><h2 id={id} className="text-xl font-semibold">{TITLE[kind]}</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {!card ? <p className="text-muted-foreground">Funding could not be loaded right now.</p>
          : card.state === "not-connected" ? <p className="text-muted-foreground">Source not connected. No foundation or private-donor opportunities are stored yet; add them by hand or CSV on the Grants page.</p>
          : lists.map((l) => (
            <div key={l} data-list={l}>
              <h3 className="font-medium">{LIST_LABELS[l]}</h3>
              {card.lists[l].length === 0 ? <p className="text-muted-foreground">None right now.</p> : (
                <ul>{card.lists[l].map((g) => <li key={g.id}>{g.title} · {g.funder} · {g.closes}{g.note ? ` · ${g.note}` : ""}</li>)}</ul>
              )}
            </div>
          ))}
        <Link href={kind === "government" ? "/staff/grants/matches" : "/staff/grants"} className="self-start underline underline-offset-4">{kind === "government" ? "Open grant matches" : "Open grants"}</Link>
      </CardContent>
    </Card></section>
  );
}
