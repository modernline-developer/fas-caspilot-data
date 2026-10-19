import { randomUUID } from "node:crypto";
import { type County, OrgProfileForm } from "@/components/grants/OrgProfileForm";
import { ErrorState, PageHeader, Stack } from "@/components/layout";
import { loadOrgProfile } from "@/lib/grants/profile";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const DESCRIPTION = "The facts grant matching checks before it scores an opportunity. Choose Not sure when you don't know: matching then flags the fact to check instead of guessing.";

/** Org profile page (Refs F-503): admin and staff edit org.settings; the route guard keeps board viewers out (/staff). */
export default async function OrgProfilePage() {
  const client = await createClient();
  const orgId = client ? (await client.auth.getUser()).data.user?.app_metadata?.org_id : null;
  const [profile, counties] = client && typeof orgId === "string"
    ? await Promise.all([loadOrgProfile(client, orgId), client.from("geo_county").select("fips,name").eq("state", "UT").order("name").then((r) => (r.error ? null : (r.data as County[])))])
    : [null, null];
  return (
    <Stack gap={8}>
      <PageHeader eyebrow="WORKSPACE" title="FAS profile" description={DESCRIPTION} />
      {profile && counties ? <OrgProfileForm profile={profile} counties={counties} />
        : <ErrorState message="Couldn't load the FAS profile" referenceId={randomUUID()} href="/staff/grants/profile">Nothing was changed. Try again.</ErrorState>}
    </Stack>
  );
}
