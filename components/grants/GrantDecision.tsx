"use client";

import { useActionState } from "react";
import { setGrantDecision, type DecisionState } from "@/app/(app)/staff/grants/matches/[id]/actions";
import { DraftStrategyButton } from "@/components/grants/DraftStrategyButton";
import { Button } from "@/components/ui/button";
import { GRANT_DECISIONS } from "@/lib/grants/decision";

/** Pursue, pass, or keep reviewing. The fit score is not a gate: FAS may adjust the work for a fund. */
export function GrantDecision({ opportunityId, matchId, status }: { opportunityId?: string; matchId: string; status: string | null }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(setGrantDecision, null);
  const current = status?.trim().toLowerCase();
  return (
    <div data-slot="grant-decision" className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-sm">
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="opportunityId" value={opportunityId ?? ""} />
        <input type="hidden" name="matchId" value={matchId} />
        <p className="text-sm font-medium">Decision</p>
        <p className="text-sm leading-snug text-muted-foreground">A partial fit is enough to pursue. FAS can adjust the program for this fund. The score on this page stays as stored.</p>
        <div className="flex flex-col gap-2">
          {GRANT_DECISIONS.map((d) => (
            <Button key={d.status} type="submit" name="status" value={d.status} variant={current === d.status.toLowerCase() ? "default" : "outline"} aria-pressed={current === d.status.toLowerCase()} disabled={pending || !opportunityId} className="w-full">{d.label}</Button>
          ))}
        </div>
        {state?.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      </form>
      {opportunityId ? <DraftStrategyButton opportunityId={opportunityId} /> : null}
    </div>
  );
}
