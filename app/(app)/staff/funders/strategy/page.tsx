import { StrategyView } from "@/components/funders/StrategyView";
import { PageHeader, Stack } from "@/components/layout";
import { loadGeneralStrategy, type Strategy } from "@/lib/funders/detail";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
/** General funders & donors strategy (issue #503): the org's funder_strategies row with no funder. */
export default async function FunderStrategyPage() {
  let strategy: Strategy | null = null;
  try { const client = await createClient(); strategy = client ? await loadGeneralStrategy(client) : null; } catch (e) { console.error("[funders/strategy] load failed", { message: e instanceof Error ? e.message : "unknown" }); }
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="FUNDERS & DONORS" title="Funding strategy" description="FAS's general approach to funders and donors." />
      <StrategyView strategy={strategy} title="General strategy" />
    </Stack>
  );
}
