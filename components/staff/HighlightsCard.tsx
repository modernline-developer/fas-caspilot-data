import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Highlight } from "@/lib/home/highlights";

/** Key-data highlights (issue #503): each number with its county, source and year; null is a failed load, [] is nothing stored yet. */
export function HighlightsCard({ items }: { items: Highlight[] | null }) {
  return (
    <section aria-labelledby="home-highlights" data-slot="home-highlights"><Card>
      <CardHeader><CardTitle><h2 id="home-highlights" className="text-xl font-semibold">Key data</h2></CardTitle></CardHeader>
      <CardContent>
        {items === null ? <p className="text-sm text-muted-foreground">Key data could not be loaded right now.</p>
          : items.length === 0 ? <p className="text-sm text-muted-foreground">No need scores or county indicators are stored yet.</p> : (
            <ul className="divide-y">
              {items.map((h) => (
                <li key={h.id} data-highlight={h.id} className="py-2 text-sm">
                  <span className="font-medium">{h.label}:</span> {h.value} · {h.county}
                  <span data-slot="highlight-source" className="block text-xs text-muted-foreground">Source: {h.source}, {h.year}</span>
                </li>
              ))}
            </ul>
          )}
      </CardContent>
    </Card></section>
  );
}
