import type { ReactNode } from "react";
import { ShellFrame } from "./ShellFrame";
import { ShellLoader } from "./ShellLoader";

/** `forbidden`: the 403 page, whose crumb reads "No access" instead of the blocked page's name. */
export function AppShell({ children, forbidden = false }: { children: ReactNode; forbidden?: boolean }) {
  return (
    <ShellLoader Frame={ShellFrame} forbidden={forbidden}>
      {children}
    </ShellLoader>
  );
}
