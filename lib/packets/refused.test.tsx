import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PacketRefused, packetActions } from '@/components/packets/PacketRefused';
import { DOWNLOAD_HINTS } from './words';

describe('F-403 PDF (D-004 amendment): a packet that fails the export assertions is refused, not printed', () => {
  it('names the kinds of problem once each and never echoes the offending text', () => {
    const out = renderToStaticMarkup(<PacketRefused violations={[
      { rule: 'exact-date', where: 'text[3]', text: '2026-07-01' }, { rule: 'small-cell', where: 'm1', text: 'n = 7' }, { rule: 'exact-date', where: 'text[9]', text: 'Jul 1, 2026' },
    ]} />);
    expect(out).toContain('data-slot="packet-refused"');
    expect(out).toMatch(/failed the privacy and source checks: it would show an exact date, a count under 11\./);
    expect(out).toMatch(/<svg[^>]*aria-hidden="true"/); // the warning icon leads the alert, decoration only
    for (const leak of ['2026-07-01', 'n = 7', 'Jul 1, 2026']) expect(out).not.toContain(leak);
  });

  it('the Print / Save as PDF hint says what the file is and that the same checks apply', () => {
    expect(DOWNLOAD_HINTS.pdf).toMatch(/Save as PDF/);
    expect(DOWNLOAD_HINTS.pdf).toMatch(/same privacy checks/);
    expect(DOWNLOAD_HINTS.pdf).not.toMatch(/numbered/); // Chromium ignores @page margin boxes, so no page numbers are promised (DS-17 open question 2)
  });

  it('a refused packet offers no print and no downloads; a clean one offers all three (Design, blocking)', () => {
    expect(packetActions([{ rule: 'unsourced', where: 'm1', text: 'x' }])).toEqual([]);
    expect(packetActions([])).toEqual(['print', 'docx', 'csv']);
  });
});
