import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Suspense } from "react";
import { loadNews, type NewsView } from "@/lib/news/feed";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Denver" });
/** News card (issue #503): each story with its source and date, linking out; an empty or failed feed shows an empty state. */
export function NewsCard({ view }: { view: NewsView }) {
  return (
    <section aria-labelledby="home-news" data-slot="home-news" data-state={view.state}><Card className="h-full">
      <CardHeader><CardTitle><h2 id="home-news" className="text-xl font-semibold">In the news</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-2">
        {view.items.length === 0 ? <p className="text-sm text-muted-foreground">No news to show right now. The feeds could not be reached or returned nothing.</p> : (
          <ul className="divide-y">
            {view.items.map((n) => (
              <li key={n.url} className="py-2 text-sm">
                <a href={n.url} target="_blank" rel="noopener noreferrer" className="font-medium underline-offset-4 hover:underline">{n.title}</a>
                <span data-slot="news-source" className="block text-xs text-muted-foreground">{n.source} · {day(n.date)} · {n.topic}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{view.state === "stale" ? "Showing the last stories we could load. " : ""}News data from the <a href="https://www.gdeltproject.org/" target="_blank" rel="noopener noreferrer" className="underline">GDELT Project</a>, refreshed every few hours.</p>
      </CardContent>
    </Card></section>
  );
}

/** Placeholder shown while the paced GDELT queries warm a cold cache (about 25 s); the rest of the home page never waits for it. */
export function NewsLoading() {
  return (
    <section aria-labelledby="home-news" data-slot="home-news" data-state="loading" aria-busy="true"><Card className="h-full">
      <CardHeader><CardTitle><h2 id="home-news" className="text-xl font-semibold">In the news</h2></CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">Loading news…</p></CardContent>
    </Card></section>
  );
}
async function NewsLoaded({ load }: { load: () => Promise<NewsView> }) {
  return <NewsCard view={await load()} />;
}
/** The news card streamed behind Suspense: the page renders at once with the loading card; the stories stream in when ready. */
export function NewsSlot({ load = () => loadNews() }: { load?: () => Promise<NewsView> }) {
  return <Suspense fallback={<NewsLoading />}><NewsLoaded load={load} /></Suspense>;
}
