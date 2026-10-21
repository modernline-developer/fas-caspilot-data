import { SafeMarkdown } from "@/components/markdown/SafeMarkdown";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Strategy } from "@/lib/funders/detail";
import { WRAP } from "@/lib/funders/wrap";

/** Strategy section (issue #503): summary, then each section's markdown rendered safely; empty state when none is stored. */
export function StrategyView({ strategy, title = "Strategy" }: { strategy: Strategy | null; title?: string }) {
  return (
    <section aria-labelledby="funder-strategy" data-slot="funder-strategy"><Card>
      <CardHeader><CardTitle><h2 id="funder-strategy" className="text-xl font-semibold">{title}</h2></CardTitle></CardHeader>
      <CardContent className={`flex flex-col gap-4 ${WRAP}`}>
        {!strategy ? <p className="text-sm text-muted-foreground">No strategy recorded yet.</p> : <>
          {strategy.summary ? <p className="text-sm">{strategy.summary}</p> : null}
          {strategy.sections.map((s, i) => <div key={i}><h3 className="font-semibold">{s.heading}</h3><SafeMarkdown source={s.body_markdown} /></div>)}
          <p className="text-xs text-muted-foreground">Updated {strategy.updated_at.slice(0, 10)}{strategy.source_doc ? ` · Source: ${strategy.source_doc}` : ""}</p>
        </>}
      </CardContent>
    </Card></section>
  );
}
