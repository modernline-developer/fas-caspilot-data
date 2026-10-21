import { CircleDashed } from "lucide-react";
import { ExplainCard } from "@/components/trust/explain";
import { Badge } from "@/components/ui/badge";
import { PARTIAL_LABEL, PARTIAL_SCORE, partialRows } from "@/lib/need-score/reliability";

/** D-042 amendment: the marker says "Partial score" in words; screen readers also hear the missing input, and the card names it. Never colour alone. Wraps rather than widening its column. */
export function PartialScore({ missing }: { missing: string[] }) {
  return (
    <ExplainCard term={PARTIAL_SCORE} rows={partialRows(missing)} label={PARTIAL_LABEL} className="max-w-full rounded-full no-underline">
      <Badge variant="warning" data-slot="partial-score" className="whitespace-normal text-left" prefix={<CircleDashed aria-hidden />}>Partial score</Badge>
    </ExplainCard>
  );
}
