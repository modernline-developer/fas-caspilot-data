import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { Violation } from "@/lib/packets/assert";

const RULE: Record<Violation["rule"], string> = {
  "exact-date": "an exact date", "small-cell": "a count under 11", "case-field": "a case-level field", unsourced: "a figure without a source or date",
};

/** F-403 (D-004 amendment): the PDF is this page printed, so a packet that fails the export assertions cannot be printed (the page hides it in print
 * and drops the print button and both downloads; the DOCX/CSV route refuses it with 422). Names the kinds of problem only, never the offending text. */
/** The packet's output actions: all three, or none for a refused packet (the export route would answer 422, so a link would be a dead end). */
export function packetActions(violations: Violation[]): ("print" | "docx" | "csv")[] {
  return violations.length ? [] : ["print", "docx", "csv"];
}

export function PacketRefused({ violations }: { violations: Violation[] }) {
  const kinds = [...new Set(violations.map((v) => RULE[v.rule]))];
  return (
    <Alert variant="destructive" data-slot="packet-refused">
      <TriangleAlert aria-hidden />
      <AlertTitle>This packet can&apos;t be printed or downloaded</AlertTitle>
      <AlertDescription>It failed the privacy and source checks: it would show {kinds.join(", ")}. You can review it below, but it won&apos;t print. Tell the engineering team so they can fix the data.</AlertDescription>
    </Alert>
  );
}
