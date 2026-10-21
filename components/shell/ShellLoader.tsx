import { type ComponentProps, type ComponentType, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { ORGANIZATION_NAME, PRODUCT_NAME } from "@/lib/branding";
import { getVerifiedUser } from "@/lib/supabase/server";
import { roleLabel, syntheticBadgeVisible } from "@/lib/shell/nav";
import type { ShellFrame } from "./ShellFrame";

/** AppShell's loading (session, role, freshness chip) with the frame passed in, so a caller can pass a lazily loaded frame without importing ShellFrame (#405). */
export type ShellFrameComponent = ComponentType<ComponentProps<typeof ShellFrame>>;

export async function ShellLoader({ children, Frame, forbidden = false }: { children: ReactNode; Frame: ShellFrameComponent; forbidden?: boolean }) {
  const { supabase, user } = await getVerifiedUser();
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
  if (!user) redirect("/login");
  const role = typeof user.app_metadata?.role === "string" ? user.app_metadata.role : "unknown";
  return (
    <Frame role={role} roleLabel={roleLabel(role)} name={user.email ?? "Signed in"} showSynthetic={syntheticBadgeVisible(process.env.NEXT_PUBLIC_ENV)} forbidden={forbidden}>
      {children}
    </Frame>
  );
}
