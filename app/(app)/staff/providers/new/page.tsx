import { EmptyState, PageHeader, Stack } from "@/components/layout";

/** Stub route for the home CTA (issue #503): the flow is not built yet. */
export default function Page() {
  return (
    <Stack gap={6}>
      <PageHeader eyebrow="STAFF" title="Onboard Provider" description="Onboard a new FAS provider." />
      <EmptyState title="Not built yet">Provider onboarding are not available in FAS Evidence yet. This page is a placeholder.</EmptyState>
    </Stack>
  );
}
