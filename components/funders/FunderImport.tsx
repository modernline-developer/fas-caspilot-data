"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Done, GrantCard, Problem } from "@/components/grants/FoundationForm";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FUNDER_TEMPLATE_CSV, parseFundersCsv, type CsvReport } from "@/lib/funders/csv";

/** "Import funders" (issue #503): template, file pick, browser-side preview of every row's problems; import only at zero errors. */
export function FunderImport() {
  const router = useRouter(), [report, setReport] = useState<CsvReport | null>(null), [done, setDone] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null), [busy, setBusy] = useState(false), [rows, setRows] = useState<unknown[]>([]);
  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0], r = file ? parseFundersCsv(await file.text()) : null;
    setDone(null); setFailure(null); setReport(r); setRows(r?.ok ?? []);
  }
  async function run() {
    setBusy(true);
    const res = await fetch("/api/staff/funders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rows }) });
    const body = (await res.json().catch(() => ({}))) as { inserted?: number; error?: string };
    setBusy(false);
    if (!res.ok) setFailure(body.error ?? "Could not import"); else { setDone(body.inserted ?? rows.length); setReport(null); router.refresh(); }
  }
  const ready = !!report && !report.error && report.errors.length === 0 && report.ok.length > 0;
  return (
    <GrantCard title="Import funders (CSV)" slot="funder-import">
      <p className="text-sm text-muted-foreground">Columns: name, type, website, contact, notes. Type is individual, family, business or foundation.</p>
      <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(FUNDER_TEMPLATE_CSV)}`} download="fas-funders-template.csv" className={buttonVariants({ variant: "outline" })}>Download template</a>
      <div><Label htmlFor="fu-file">CSV file</Label><Input id="fu-file" type="file" accept=".csv,text/csv" onChange={pick} /></div>
      {report?.error ? <Problem text={report.error} /> : null}
      {report && !report.error ? <p data-slot="funder-import-preview" className="text-sm">{report.ok.length} rows ready · {report.errors.length} problems</p> : null}
      {report?.errors.length ? <ul className="text-sm text-destructive">{report.errors.slice(0, 20).map((e) => <li key={`${e.row}-${e.column}`}>Row {e.row}, {e.column}: {e.message}</li>)}</ul> : null}
      {failure ? <Problem text={failure} /> : null}
      {done !== null ? <Done text={`Imported ${done} funders`} /> : null}
      <Button type="button" disabled={!ready} loading={busy} onClick={run}>Import</Button>
    </GrantCard>
  );
}
