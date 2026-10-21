import { HrsaCitation } from "@/components/trust/HrsaCitation";
import type { AhrfPanelModel } from "@/lib/need-map/ahrf-panel";

const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-border py-1.5";

/** Five AHRF sections, each closed by the shared HRSA citation. Values are already role-trimmed and suppressed. */
export function AhrfSections({ panel }: { panel: AhrfPanelModel }) {
  return (
    <div data-slot="ahrf-panel" className="grid gap-6">
      {panel.sections.map((s) => (
        <section key={s.id} data-slot="ahrf-section" data-section={s.id} className="grid min-w-0 gap-2">
          <h3 className="m-0 text-sm font-medium">{s.title}</h3>
          <dl className="m-0 grid">{s.rows.map((r) => (
            <div key={`${s.id}-${r.code}`} data-slot="ahrf-row" data-code={r.code} data-kind={r.kind} data-suppressed={r.suppressed ? "true" : undefined} className={ROW}>
              <dt className="min-w-0 text-sm break-words">{r.label}</dt>
              <dd className="m-0 text-right text-sm font-medium tabular-nums">{r.suppressed ? <><span aria-hidden>{r.value}</span><span className="sr-only">suppressed, fewer than 11</span></> : r.value}</dd>
            </div>
          ))}</dl>
          {s.note ? <p data-slot="ahrf-note" className="m-0 text-xs text-muted-foreground">{s.note}</p> : null}
          <HrsaCitation sources={s.sources} />
        </section>
      ))}
    </div>
  );
}
