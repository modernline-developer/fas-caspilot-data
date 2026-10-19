"use client";
// Org profile page (Refs F-503): the facts grant matching checks. Every choice has a "Not sure", which leaves the fact unknown.
import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";
import { saveProfile, type ProfileState } from "@/app/(app)/staff/grants/profile/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OrgProfile } from "@/lib/grants/types";

export type County = { fips: string; name: string };
const FIELD = "flex min-w-0 flex-col gap-2";
const HINT = "max-w-[72ch] text-sm text-muted-foreground";
const AREA = "min-h-32 w-full rounded-md border border-input bg-transparent p-3 text-base transition-[color,box-shadow] focus-visible:outline-2 focus-visible:outline-solid focus-visible:[outline-color:var(--ring)] focus-visible:outline-offset-2";
const tri = (v: boolean | "unknown") => (v === true ? "yes" : v === false ? "no" : "unknown");
const text = (v: string[] | "unknown") => (v === "unknown" ? "" : v.join("\n"));
const num = (v: number | "unknown") => (v === "unknown" ? "" : String(v));

function Choice({ name, legend, hint, value, options }: { name: string; legend: string; hint: string; value: string; options: [string, string][] }) {
  return (
    <fieldset className={FIELD} aria-describedby={`${name}-hint`}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <p id={`${name}-hint`} className={HINT}>{hint}</p>
      <div className="flex flex-wrap gap-x-6">
        {options.map(([v, label]) => (
          <label key={v} className="flex min-h-11 items-center gap-3 text-base"><input type="radio" name={name} value={v} defaultChecked={value === v} className="size-5 shrink-0 accent-primary" />{label}</label>
        ))}
      </div>
    </fieldset>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint: string; children: ReactNode }) {
  return <div className={FIELD}><Label htmlFor={id} className="mb-0">{label}</Label><p id={`${id}-hint`} className={HINT}>{hint}</p>{children}</div>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="flex flex-col gap-6 rounded-lg border border-border bg-card p-4 shadow-sm md:p-6"><h2 className="font-serif text-xl font-semibold">{title}</h2>{children}</section>;
}

const YES_NO: [string, string][] = [["yes", "Yes"], ["no", "No"], ["unknown", "Not sure"]];

export function OrgProfileForm({ profile, counties }: { profile: OrgProfile; counties: County[] }) {
  const [state, run, pending] = useActionState<ProfileState, FormData>(saveProfile, null);
  const [picked, setPicked] = useState(() => new Set(profile.service_counties === "unknown" ? [] : profile.service_counties));
  const toggle = (fips: string) => setPicked((s) => { const n = new Set(s); if (n.has(fips)) n.delete(fips); else n.add(fips); return n; });
  // Submit without React's automatic form reset, so a refused save keeps what was typed.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const data = new FormData(e.currentTarget); startTransition(() => run(data)); };
  return (
    <form onSubmit={onSubmit} data-slot="org-profile-form" className="flex min-w-0 max-w-3xl flex-col gap-6">
      <Group title="Registration and finances">
        <Choice name="is_501c3" legend="501(c)(3) tax-exempt status" hint="Yes if the IRS has recognized FAS as a 501(c)(3) charity. Many grants accept only 501(c)(3) applicants." value={tri(profile.is_501c3)} options={YES_NO} />
        <Choice name="sam_status" legend="SAM.gov registration" hint="Federal grants need an active SAM.gov registration. It must be renewed every year." value={profile.sam_status} options={[["active", "Active"], ["expired", "Expired"], ["unknown", "Not sure"]]} />
        <Choice name="has_audited_financials" legend="Audited financial statements" hint="Yes only if an independent accountant has audited FAS's books. Some funders require an audit." value={tri(profile.has_audited_financials)} options={YES_NO} />
      </Group>
      <Group title="Size and age">
        <Field id="years_operating" label="Years operating" hint="Whole years since FAS was founded; 0 for a new organization. Leave empty if not sure.">
          <Input id="years_operating" name="years_operating" inputMode="numeric" defaultValue={num(profile.years_operating)} aria-describedby="years_operating-hint" className="max-w-40 tabular-nums" />
        </Field>
        <Field id="annual_budget_usd" label="Annual budget, in US dollars" hint="This year's total operating budget, a whole number such as 250000. Used to check whether an award size fits.">
          <Input id="annual_budget_usd" name="annual_budget_usd" inputMode="numeric" defaultValue={num(profile.annual_budget_usd)} aria-describedby="annual_budget_usd-hint" className="max-w-60 tabular-nums" />
        </Field>
      </Group>
      <Group title="What FAS does">
        <Field id="program_themes" label="Program themes" hint="One per line, in plain words a funder would use, such as family therapy. Matching looks for these in grant listings.">
          <textarea id="program_themes" name="program_themes" rows={5} defaultValue={text(profile.program_themes)} aria-describedby="program_themes-hint" className={AREA} />
        </Field>
        <Field id="populations_served" label="Who FAS serves" hint="One group per line, such as low-income families. Describe groups, never individual people.">
          <textarea id="populations_served" name="populations_served" rows={4} defaultValue={text(profile.populations_served)} aria-describedby="populations_served-hint" className={AREA} />
        </Field>
      </Group>
      <Group title="Where FAS works">
        <fieldset className={FIELD} aria-describedby="county-hint">
          <legend className="mb-1 text-sm font-medium">Service counties</legend>
          <p id="county-hint" className={HINT}>The Utah counties where FAS pays for therapy. Some grants fund only certain counties. {picked.size} of {counties.length} chosen.</p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => setPicked(new Set(counties.map((c) => c.fips)))}>Choose all {counties.length} Utah counties</Button>
            <Button type="button" variant="outline" onClick={() => setPicked(new Set())}>Clear</Button>
          </div>
          <div className="grid grid-cols-2 gap-x-6 lg:grid-cols-3">
            {counties.map((c) => (
              <label key={c.fips} className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" name="county" value={c.fips} checked={picked.has(c.fips)} onChange={() => toggle(c.fips)} className="size-5 shrink-0 accent-primary" />{c.name}</label>
            ))}
          </div>
        </fieldset>
      </Group>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving" : "Save profile"}</Button>
        <p role="status" data-slot="profile-message" className={state && !state.ok ? "text-destructive" : "text-muted-foreground"}>{state?.message ?? ""}</p>
      </div>
    </form>
  );
}
