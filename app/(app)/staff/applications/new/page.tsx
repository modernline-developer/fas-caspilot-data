import { EmptyState, PageHeader, Stack } from "@/components/layout";

/** Stub route for the home CTA (issue #503): the flow is not built yet. */
export default function Page() {
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="STAFF" title="Start Application" description="Begin a care scholarship application." />
      <EmptyState title="Not built yet">Care scholarship applications are not available in FAS Evidence yet. This page is a placeholder.</EmptyState>
    </Stack>
  );
}
