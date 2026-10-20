import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PROPUBLICA_ATTRIBUTION } from "@/lib/grants/winner-profile";
import { anchorFor, type DataSource, type SourceGroup } from "@/lib/data-sources/registry";

const TOC_LINK = "inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm lg:min-h-0 lg:border-0 lg:px-0 lg:py-1";
const EYEBROW = "text-xs font-semibold uppercase tracking-wide text-muted-foreground";
const QA: readonly (readonly [keyof Pick<DataSource, "whatItIs" | "whatTheyDo" | "howWeUseIt">, string])[] = [
  ["whatItIs", "What the site is"],
  ["whatTheyDo", "What they do"],
  ["howWeUseIt", "How we use their data"],
];

export function SourcesToc({ groups }: { groups: readonly { label: SourceGroup; sources: readonly DataSource[] }[] }) {
  return (
    <nav aria-label="On this page" data-slot="sources-toc" className="flex flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-1">
          <p className={EYEBROW}>{g.label}</p>
          <div className="flex flex-wrap gap-2 lg:flex-col">{g.sources.map((s) => <a key={s.id} href={`#${anchorFor(s)}`} className={TOC_LINK}>{s.name}</a>)}</div>
        </div>
      ))}
    </nav>
  );
}

/** One source: the owner and site up top, the three plain-language answers, then the facts a reviewer asks for. */
export function SourceCard({ source }: { source: DataSource }) {
  const id = anchorFor(source);
  return (
    <article aria-labelledby={id} data-slot="source-card" data-source={source.id} className="flex flex-col gap-4 rounded-lg border border-border bg-card p-6 shadow-sm">
      <div className="flex flex-col gap-1">
        <p className={EYEBROW}>{source.owner}</p>
        <h3 id={id} tabIndex={-1} className="scroll-mt-20 font-serif text-xl font-semibold leading-snug">{source.name}</h3>
        <a href={source.siteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1 text-sm underline decoration-dotted underline-offset-4 break-all">
          {source.siteUrl.replace(/^https:\/\//, "").replace(/\/$/, "")}<ExternalLink aria-hidden className="size-3.5 shrink-0" /><span className="sr-only">(opens in a new tab)</span>
        </a>
      </div>
      <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {QA.map(([key, label]) => <div key={key} className="flex flex-col gap-1"><dt className={EYEBROW}>{label}</dt><dd className="text-sm">{source[key]}</dd></div>)}
      </dl>
      <dl data-slot="source-facts" className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-border pt-4 text-sm sm:grid-cols-2">
        <Fact label="Geography">{source.geography}</Fact>
        <Fact label="Update cadence">{source.cadence}</Fact>
        <Fact label="License or terms">{source.license}</Fact>
        <Fact label="Shown in"><span className="flex flex-wrap gap-1">{source.usedIn.map((p) => <Badge key={p} variant="muted" prefix={<span aria-hidden>·</span>}>{p}</Badge>)}</span></Fact>
      </dl>
      {source.note ? <p data-slot="source-note" className="text-sm text-warning">{source.note}</p> : null}
      {source.id === "propublica_990" ? <p className="text-xs text-muted-foreground">{PROPUBLICA_ATTRIBUTION}</p> : null}
    </article>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-0.5"><dt className="text-muted-foreground">{label}</dt><dd>{children}</dd></div>;
}
