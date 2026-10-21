import { HomePage } from "@/components/staff/HomePage";

export const dynamic = "force-dynamic";
/** Issue #503: neither flow exists yet, so both point at stub routes. */
const ACTIONS = [["Onboard Provider", "/staff/providers/new", "Onboard a new FAS provider."], ["Start Application", "/staff/applications/new", "Begin a care scholarship application."]] as const;
const LINKS = [["Enter a case", "/staff/entry"], ["Upload data", "/staff/intake"], ["Evidence packets", "/staff/packets"], ["Team dashboard", "/dashboard"], ["County need map", "/need-map"]] as const;
/** Staff home: greeting, the quarter in three cards, public sources, then the things staff do most. */
export default function StaffPage() {
  return <HomePage heading="What do you need to do?" links={LINKS} actions={ACTIONS} tag="staff" />;
}
