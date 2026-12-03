import { ThemeMenu } from "@/components/shell/ThemeMenu";
import { Button } from "@/components/ui/button";
import { PageHeader, Stack } from "@/components/layout";
import { roleLabel } from "@/lib/shell/nav";
import { getVerifiedUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Account, appearance, and sign out. The sidebar account link opens this page. */
export default async function SettingsPage() {
  const { user } = await getVerifiedUser();
  const role = typeof user?.app_metadata?.role === "string" ? user.app_metadata.role : "unknown";
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="ACCOUNT" title="Settings" description={user?.email ?? "Signed in"} />
      <p className="text-sm text-muted-foreground">{roleLabel(role)}</p>
      <ThemeMenu />
      <form action="/api/auth/signout" method="post"><Button type="submit" variant="outline" size="lg">Sign out</Button></form>
    </Stack>
  );
}
