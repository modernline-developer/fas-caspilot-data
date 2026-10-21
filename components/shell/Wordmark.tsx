import { PRODUCT_NAME } from "@/lib/branding";

/** Kept out of ShellFrame so signed-out pages (/login, status pages) do not ship the whole shell (#405). */
export function Wordmark() {
  return (
    <div data-slot="wordmark">
      <span className="sr-only">{PRODUCT_NAME}</span>
      <span data-slot="fas" aria-hidden>FAS</span>
      <span data-slot="rule" data-rail="hide" aria-hidden />
      <span data-slot="evidence" data-rail="hide" aria-hidden>EVIDENCE</span>
    </div>
  );
}
