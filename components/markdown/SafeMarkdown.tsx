import { Fragment } from "react";
import { parseMarkdown, type Inline } from "@/lib/markdown/safe";

const Line = ({ c }: { c: Inline[] }) => <>{c.map((x, i) => (
  <Fragment key={i}>{x.t === "strong" ? <strong>{x.v}</strong> : x.t === "em" ? <em>{x.v}</em> : x.t === "code" ? <code>{x.v}</code>
    : x.t === "link" ? <a href={x.href} target="_blank" rel="noopener noreferrer nofollow" className="underline">{x.v}</a> : x.v}</Fragment>
))}</>;
/** Renders `lib/markdown/safe` blocks as React text nodes only; raw HTML in the source shows as literal text. */
export function SafeMarkdown({ source }: { source: string }) {
  return <div data-slot="safe-markdown" className="flex flex-col gap-2 text-sm">{parseMarkdown(source).map((b, i) =>
    b.t === "h" ? (b.level === 3 ? <h3 key={i} className="font-semibold"><Line c={b.c} /></h3> : <h4 key={i} className="font-medium"><Line c={b.c} /></h4>)
      : b.t === "p" ? <p key={i}><Line c={b.c} /></p>
      : b.t === "ul" ? <ul key={i} className="list-disc pl-5">{b.items.map((it, j) => <li key={j}><Line c={it} /></li>)}</ul>
      : <ol key={i} className="list-decimal pl-5">{b.items.map((it, j) => <li key={j}><Line c={it} /></li>)}</ol>)}</div>;
}
