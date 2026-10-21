import Link from "next/link";
import { Grid, PageHeader, Stack } from "@/components/layout";
import { HighlightsCard } from "@/components/staff/HighlightsCard";
import { FundersCard } from "@/components/staff/FundersCard";
import { FundingCard } from "@/components/staff/FundingCard";
import { NewsCard } from "@/components/staff/NewsCard";
import { HomeTiles } from "@/components/staff/HomeTiles";
import { TodoList } from "@/components/staff/TodoList";
import { FreshnessChip } from "@/components/trust";
import { Hint } from "@/components/trust/explain";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NOT_AVAILABLE } from "@/lib/dashboard/cards";
import { latestCompleteQuarter } from "@/lib/dashboard/filters";
import type { FreshnessPageView } from "@/lib/freshness/query";
import { fundersCard, listFunders, type FundersCard as FundersData } from "@/lib/funders/funder";
import { Funding, type FundingCard as FundingData } from "@/lib/home/funding";
import { Highlights, type Highlight } from "@/lib/home/highlights";
import { dateEyebrow, firstName, greeting, sourceName, StaffHome, summary, vintageWords, type StaffHomeData } from "@/lib/staff/home";
import { loadNews } from "@/lib/news/feed";
import { createClient } from "@/lib/supabase/server";
import { GLOSSARY } from "@/lib/trust/glossary";
import { cn } from "@/lib/utils";

export type HomeLinks = readonly (readonly [label: string, href: string])[];
/** `[label, href, description?]`; a description is shown under its button. */
export type HomeAction = readonly [label: string, href: string, description?: string];
type Props = { heading: string; links: HomeLinks; actions: readonly [secondary: HomeAction, primary: HomeAction]; tag: "staff" | "admin" };
const H2 = "text-xl font-semibold", FOOT = "text-xs font-medium tracking-wide text-muted-foreground";

/** Up to five public sources, worst first, each with its status in words; the whole list sits behind "Open data freshness". */
function PublicSources({ view }: { view: FreshnessPageView | null }) {
  return (
    <section aria-labelledby="home-sources" data-slot="public-sources"><Card className="h-full">
      <CardHeader><CardTitle><h2 id="home-sources" className={H2}>Public sources</h2></CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!view ? <p className="font-medium">{NOT_AVAILABLE}</p> : view.rows.length === 0 ? <p className="text-sm text-muted-foreground">No sources registered yet</p> : (
          <ul className="divide-y">
            {view.rows.slice(0, 5).map((r) => (
              <li key={r.name} data-status={r.status} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1 text-sm">
                <span className="font-medium">{sourceName(r.name)}</span>
                <span className="row-span-2 justify-self-end">{r.status === "not_published"
                  ? <Hint text={GLOSSARY.not_published.plain} className="rounded-full"><Badge variant="muted" className="border-dashed border-border" prefix={<span aria-hidden>○</span>}>Not published</Badge></Hint>
                  : <FreshnessChip status={r.status} />}</span>
                <span data-slot="vintage" className="text-muted-foreground"><Hint text={vintageWords(r.latestVintage).hint} className="underline decoration-dotted underline-offset-4">{vintageWords(r.latestVintage).text}</Hint></span>
              </li>
            ))}
          </ul>
        )}
        {view ? <p data-slot="source-footer" className={FOOT}>Source registry · {view.asOf ? `as of ${view.asOf}` : "date not available yet"}</p> : null}
        <Link href="/data-freshness" className={cn(buttonVariants({ variant: "outline" }), "self-start")}>Open data freshness</Link>
      </CardContent>
    </Card></section>
  );
}

/** A role's home (DS-10a): dated eyebrow, greeting, one sentence about the quarter, three KPI cards, then public sources beside that role's quick links. */
export async function HomePage({ heading, links, actions, tag }: Props) {
  const now = new Date(), newsLoad = loadNews();
  let data: StaffHomeData | null = null, name: string | null = null, highlights: Highlight[] | null = null, funding: FundingData | null = null, funders: FundersData | null = null;
  try {
    const client = await createClient();
    if (client) {
      const user = (await client.auth.getUser()).data.user;
      name = firstName(user?.user_metadata);
      const meta = user?.app_metadata ?? {};
      [data, highlights, funding, funders] = await Promise.all([
        StaffHome.load(client, now, typeof meta.role === "string" ? meta.role : null, typeof meta.org_id === "string" ? meta.org_id : null),
        Highlights.load(client).catch((e: unknown) => { console.error(`[${tag}] highlights failed`, { message: e instanceof Error ? e.message : "unknown" }); return null; }),
        Funding.load(client, now).catch((e: unknown) => { console.error(`[${tag}] funding failed`, { message: e instanceof Error ? e.message : "unknown" }); return null; }),
        listFunders(client).then(fundersCard).catch((e: unknown) => { console.error(`[${tag}] funders failed`, { message: e instanceof Error ? e.message : "unknown" }); return null; }),
      ]);
    }
  } catch (e) {
    console.error(`[${tag}] load failed`, { message: e instanceof Error ? e.message : "unknown" });
  }
  const news = await newsLoad;
  const period = data?.period ?? latestCompleteQuarter(now), id = `${tag}-links`;
  return (
    <Stack gap={8}>
      <PageHeader eyebrow={dateEyebrow(now)} title={greeting(now, name)} actions={<>
        {actions.map(([label, href, about], i) => (
          <span key={href} className="flex flex-col gap-1">
            <Link href={href} className={buttonVariants(i === 0 ? { variant: "outline" } : {})}>{label}</Link>
            {about ? <span data-slot="action-description" className="text-xs text-muted-foreground">{about}</span> : null}
          </span>
        ))}
      </>} description={<span data-slot="home-summary" className="block max-w-prose font-serif text-xl leading-snug lg:text-2xl">{summary(data?.metrics ?? null)}</span>} />
      <HomeTiles cards={StaffHome.cards(data?.metrics ?? null, period)} period={period} href={`/${tag}`} />
      <Grid cols={2}>
        <HighlightsCard items={highlights} />
        <NewsCard view={news} />
      </Grid>
      <Grid cols={2}>
        <FundingCard card={funding} />
        <FundersCard data={funders} />
      </Grid>
      <TodoList view={data?.todo ?? null} />
      <Grid cols={2}>
        <PublicSources view={data?.freshness ?? null} />
        <section aria-labelledby={id}><Card className="h-full">
          <CardHeader><CardTitle><h2 id={id} className={H2}>{heading}</h2></CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-3">{links.map(([label, href]) => <Link key={href} href={href} className={buttonVariants({ variant: "outline" })}>{label}</Link>)}</CardContent>
        </Card></section>
      </Grid>
    </Stack>
  );
}
