"use server";

import { redirect } from "next/navigation";
import { isGrantDecision } from "@/lib/grants/decision";
import { getVerifiedUser } from "@/lib/supabase/server";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DecisionState = { error: string } | null;

export async function setGrantDecision(_prev: DecisionState, form: FormData): Promise<DecisionState> {
  const status = String(form.get("status") ?? "");
  const opportunityId = String(form.get("opportunityId") ?? "");
  const matchId = String(form.get("matchId") ?? "");
  if (!isGrantDecision(status) || !ID.test(opportunityId) || !ID.test(matchId)) return { error: "That decision could not be saved." };
  const { supabase, user } = await getVerifiedUser();
  const orgId = user?.app_metadata?.org_id;
  const role = user?.app_metadata?.role;
  if (!supabase || typeof orgId !== "string" || (role !== "staff" && role !== "admin")) return { error: "Only staff can record a grant decision." };
  const { error } = await supabase.from("pipeline_status").upsert({ opportunity_id: opportunityId, org_id: orgId, status }, { onConflict: "opportunity_id,org_id" });
  if (error) {
    console.error("[grant-decision] save failed", { message: error.message });
    return { error: "Couldn't save that decision. Try again." };
  }
  redirect(`/staff/grants/matches/${matchId}`);
}
