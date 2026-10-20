import { PageSkeleton } from "@/components/status/PageSkeleton";

/** Data sources while the server reads the role: the intro line, then the source cards. */
export default function Loading() {
  return <PageSkeleton page="the public data sources" blocks={[{ cols: 1, h: "h-6" }, { cols: 1, h: "h-48" }, { cols: 1, h: "h-48" }, { cols: 1, h: "h-48" }]} />;
}
