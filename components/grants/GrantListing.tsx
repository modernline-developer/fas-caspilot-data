import type { GrantRead } from "@/lib/grants/listing";

const LABEL = "text-sm font-medium";
const PROSE = "whitespace-pre-wrap text-base leading-7 break-words";

/** The stored grant, for reading beside the fit score. A missing listing says so; it does not invent text. */
export function GrantListing({ read }: { read: GrantRead | null }) {
  return (
    <article data-slot="grant-listing" aria-label="The grant" className="flex min-w-0 flex-col gap-8">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">The grant</p>
      {read ? (
        <>
          <div className="flex flex-col gap-2">
            <h2 className={LABEL}>Description</h2>
            <p className={PROSE}>{read.description ?? "No description is stored for this listing."}</p>
          </div>
          {read.eligibility ? <div className="flex flex-col gap-2"><h2 className={LABEL}>Eligibility</h2><p className={PROSE}>{read.eligibility}</p></div> : null}
          {read.facts.length ? (
            <dl className="grid gap-x-8 gap-y-3 border-t border-border pt-6 text-sm sm:grid-cols-2">
              {read.facts.map((f) => <div key={f.label} className="grid gap-0.5"><dt className="text-muted-foreground">{f.label}</dt><dd className="break-words">{f.value}</dd></div>)}
            </dl>
          ) : null}
          {read.contact ? <div className="flex flex-col gap-2"><h2 className={LABEL}>Contact</h2><p className={PROSE}>{read.contact}</p></div> : null}
          {read.link ? <a href={read.link.href} className="text-sm underline underline-offset-4 break-all" target="_blank" rel="noopener noreferrer">{read.link.label}</a> : null}
        </>
      ) : <p className="text-sm text-muted-foreground">The listing text could not be loaded.</p>}
    </article>
  );
}
