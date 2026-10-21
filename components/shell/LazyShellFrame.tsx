"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { ShellFrame } from "./ShellFrame";

// The root not-found boundary ships its client code with every page; the signed-in shell loads only when a signed-in viewer sees it (#405).
const Frame = dynamic(() => import("./ShellFrame").then((m) => m.ShellFrame));

export function LazyShellFrame(props: ComponentProps<typeof ShellFrame>) {
  return <Frame {...props} />;
}
