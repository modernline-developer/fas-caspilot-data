"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { roleLabel, syntheticBadgeVisible } from "@/lib/shell/nav";
import { resolveErrorViewer, shellDisplayName, type ErrorViewer } from "@/lib/status/error-frame";
import { loadErrorViewer } from "./error-viewer";
import { SignedOutFrame } from "./SignedOutFrame";

// The root error boundary ships with every page; load the signed-in shell only when a signed-in viewer hits an error (#405).
const ShellFrame = dynamic(() => import("@/components/shell/ShellFrame").then((m) => m.ShellFrame));

export function ErrorFrame({ children }: { children: ReactNode }) {
  const [viewer, setViewer] = useState<ErrorViewer | null>(null);
  useEffect(() => {
    let cancelled = false;
    void resolveErrorViewer(loadErrorViewer).then((next) => {
      if (!cancelled) setViewer(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (!viewer) return null;
  if (viewer.signedIn) {
    const role = viewer.role ?? "unknown";
    return (
      <ShellFrame
        role={role}
        roleLabel={roleLabel(role)}
        name={shellDisplayName(viewer.email)}
        showSynthetic={syntheticBadgeVisible(process.env.NEXT_PUBLIC_ENV)}
      >
        {children}
      </ShellFrame>
    );
  }
  return <SignedOutFrame>{children}</SignedOutFrame>;
}
