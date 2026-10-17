import { PageSkeleton } from "@/components/status/PageSkeleton";

/** Applications while the server reads the drafts: the count line, then one bar per row. */
export default function Loading() {
  return <PageSkeleton page="applications" blocks={[{ cols: 1, h: "h-5" }, { cols: 1, h: "h-14", n: 4 }]} />;
}
