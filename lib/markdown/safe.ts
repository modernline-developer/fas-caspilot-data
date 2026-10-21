/** Safe markdown (issue #503): a small subset (headings, paragraphs, bullet and numbered lists, **bold**, *italic*, `code`, [links](https://…)) parsed
 * to a plain tree that React renders as text nodes. No HTML is ever passed through: tags in the source stay literal text, and only http(s) and
 * mailto links survive. No dangerouslySetInnerHTML anywhere. */
export type Inline = { t: 'text' | 'strong' | 'em' | 'code'; v: string } | { t: 'link'; v: string; href: string };
export type Block = { t: 'h'; level: 3 | 4; c: Inline[] } | { t: 'p'; c: Inline[] } | { t: 'ul' | 'ol'; items: Inline[][] };
const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
export const safeHref = (href: string): string | null => { const h = href.trim(); return SAFE_HREF.test(h) && !/[\s<>"']/.test(h) ? h : null; };

export function inline(src: string): Inline[] {
  const out: Inline[] = [], re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of src.matchAll(re)) {
    if (m.index! > last) out.push({ t: 'text', v: src.slice(last, m.index) });
    if (m[1]) out.push({ t: 'strong', v: m[1] }); else if (m[2]) out.push({ t: 'em', v: m[2] }); else if (m[3]) out.push({ t: 'code', v: m[3] });
    else { const href = safeHref(m[5]); out.push(href ? { t: 'link', v: m[4], href } : { t: 'text', v: m[4] }); }
    last = m.index! + m[0].length;
  }
  if (last < src.length) out.push({ t: 'text', v: src.slice(last) });
  return out;
}
/** Block-level parse; headings map to h3/h4 so a section never outranks the page heading. Input capped at 20,000 characters. */
export function parseMarkdown(md: string): Block[] {
  const blocks: Block[] = [], lines = String(md ?? '').slice(0, 20_000).replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [], list: { t: 'ul' | 'ol'; items: Inline[][] } | null = null;
  const flush = () => { if (para.length) blocks.push({ t: 'p', c: inline(para.join(' ')) }); para = []; if (list) blocks.push(list); list = null; };
  for (const raw of lines) {
    const line = raw.trim(), h = line.match(/^(#{1,6})\s+(.*)$/), li = line.match(/^([-*]|\d+[.)])\s+(.*)$/);
    if (!line) { flush(); continue; }
    if (h) { flush(); blocks.push({ t: 'h', level: h[1].length <= 2 ? 3 : 4, c: inline(h[2]) }); continue; }
    if (li) { const t = /\d/.test(li[1]) ? 'ol' : 'ul'; if (para.length || (list && list.t !== t)) flush(); list ??= { t, items: [] }; list.items.push(inline(li[2])); continue; }
    if (list) flush();
    para.push(line);
  }
  flush();
  return blocks;
}
