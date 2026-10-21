import type { ComponentProps, ComponentType, ReactNode } from "react";
import { redirect } from "next/navigation";
import { ORGANIZATION_NAME, PRODUCT_NAME } from "@/lib/branding";
import { FreshnessPage } from "@/lib/freshness/query";
import { createClient } from "@/lib/supabase/server";
import { roleLabel, syntheticBadgeVisible } from "@/lib/shell/nav";
import type { ShellFrame } from "./ShellFrame";

/** AppShell's loading (session, role, freshness chip) with the frame passed in, so a caller can pass a lazily loaded frame without importing ShellFrame (#405). */
export type ShellFrameComponent = ComponentType<ComponentProps<typeof ShellFrame>>;

export async function ShellLoader({ children, Frame, forbidden = false }: { children: ReactNode; Frame: ShellFrameComponent; forbidden?: boolean }) {
  const supabase = await createClient();
  if (!supabase) {
    return (
      <div>
        <header><p>{PRODUCT_NAME}</p></header>
        <h1>Configuration Error</h1>
        <p>Supabase not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.</p>
        <footer><p>{ORGANIZATION_NAME}</p></footer>
      </div>
    );
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const role = typeof user.app_metadata?.role === "string" ? user.app_metadata.role : "unknown";
  // DS-05b top-bar chip: loaded here with the user's session (auth cookies are httpOnly, so the browser cannot); a failure only hides the chip.
  const freshnessChip = await FreshnessPage.load(supabase, new Date(), role, { vintages: false }).then((v) => v.chip).catch(() => null);
  return (
    <Frame role={role} roleLabel={roleLabel(role)} name={user.email ?? "Signed in"} showSynthetic={syntheticBadgeVisible(process.env.NEXT_PUBLIC_ENV)} freshnessChip={freshnessChip} forbidden={forbidden}>
      {children}
    </Frame>
  );
}
