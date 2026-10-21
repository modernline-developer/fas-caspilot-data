"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Done, GrantCard, Problem } from "@/components/grants/FoundationForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FUNDER_STATUSES, FUNDER_TYPES, STATUS_WORDS, TYPE_WORDS, validateFunder, type FieldError, type Funder, type FunderInput } from "@/lib/funders/funder";

const FIELDS = [
  ["name", "Name", "text"], ["contact", "Contact (email or phone)", "text"],
  ["website_url", "Website", "url"], ["rss_url", "RSS or Atom feed (optional)", "url"],
  ["last_gift_amount", "Last gift amount ($)", "text"], ["last_gift_date", "Last gift date", "date"], ["notes", "Notes", "text"],
] as const;
const SELECT = "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm";

/** Add or edit one funder (issue #503); `funder` set means edit. Validates in the browser, then the server checks again. */
export function FunderForm({ funder }: { funder?: Funder }) {
  const router = useRouter(), [errors, setErrors] = useState<FieldError[]>([]), [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null), [busy, setBusy] = useState(false), title = funder ? `Edit ${funder.name}` : "Add a funder or donor";
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setFailure(null);
    const row = Object.fromEntries(new FormData(e.currentTarget).entries()) as FunderInput, v = validateFunder(row);
    if (!v.ok) return setErrors(v.errors);
    setBusy(true);
    const res = await fetch("/api/staff/funders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(funder ? { id: funder.id, row } : { row }) });
    const body = (await res.json().catch(() => ({}))) as { errors?: FieldError[]; error?: string };
    setBusy(false);
    if (body.errors) setErrors(body.errors); else if (!res.ok) setFailure(body.error ?? "Could not save"); else { setErrors([]); setSaved(v.ok.name); router.refresh(); }
  }
  if (saved) return <GrantCard title={title} slot="funder-form"><Done text={`Saved ${saved}`} /><Button type="button" variant="outline" onClick={() => setSaved(null)}>{funder ? "Edit again" : "Add another"}</Button></GrantCard>;
  const err = (k: string) => errors.find((x) => x.column === k)?.message;
  const errLine = (k: string) => (err(k) ? <p id={`fu-${k}-err`} className="mt-1 text-sm text-destructive">{err(k)}</p> : null);
  const val = (k: keyof Funder) => (funder?.[k] == null ? undefined : String(funder[k]));
  return (
    <GrantCard title={title} slot="funder-form">
      <form noValidate onSubmit={submit} className="flex w-full flex-col gap-4">
        {errors.length ? <Problem text={`${errors.length} ${errors.length === 1 ? "field needs" : "fields need"} attention`} /> : null}
        {failure ? <Problem text={failure} /> : null}
        {FIELDS.map(([k, label, type]) => (
          <div key={k}><Label htmlFor={`fu-${k}`}>{label}{k === "name" ? <span className="text-muted-foreground"> (Required)</span> : null}</Label>
            <Input id={`fu-${k}`} name={k} type={type} defaultValue={val(k)} aria-invalid={err(k) ? true : undefined} aria-describedby={err(k) ? `fu-${k}-err` : undefined} />{errLine(k)}</div>
        ))}
        <div><Label htmlFor="fu-type">Type</Label><select id="fu-type" name="type" defaultValue={val("type") ?? "individual"} className={SELECT}>{FUNDER_TYPES.map((t) => <option key={t} value={t}>{TYPE_WORDS[t]}</option>)}</select>{errLine("type")}</div>
        <div><Label htmlFor="fu-status">Status</Label><select id="fu-status" name="status" defaultValue={val("status") ?? "prospect"} className={SELECT}>{FUNDER_STATUSES.map((s) => <option key={s} value={s}>{STATUS_WORDS[s]}</option>)}</select>{errLine("status")}</div>
        <Button type="submit" loading={busy}>Save funder</Button>
      </form>
    </GrantCard>
  );
}
