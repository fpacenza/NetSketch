import { describe, expect, it } from 'vitest';
import { generate } from '../generator';
import { defaultParams } from '../params';
import { referenceTopology } from '../test-helpers';
import { layoutTable, PAGE, reportPages, wrapText } from './report';

describe('documento PDF (pagine SVG)', () => {
  it('senza soluzione produce solo la pagina del disegno', () => {
    const pages = reportPages(referenceTopology(), { title: 'Verifica', includeSolution: false });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain(`width="${PAGE.width}" height="${PAGE.height}"`);
    expect(pages[0]).toContain('Verifica');
    expect(pages[0]).toContain('Pagina 1 di 1');
    // Il disegno è annidato e scalato nell'area utile
    expect(pages[0]).toMatch(/<svg [^>]*preserveAspectRatio="xMidYMin meet"/);
    expect(pages[0]).not.toContain('Soluzione');
  });

  it('con la soluzione aggiunge le tabelle e numera le pagine', () => {
    const pages = reportPages(referenceTopology(), { title: '', includeSolution: true });
    expect(pages.length).toBeGreaterThan(1);
    const all = pages.join('\n');
    expect(all).toContain('Esercizio di subnetting VLSM'); // titolo predefinito
    for (const s of ['Soluzione', 'Domini di broadcast', 'Supernet', 'Interfacce dei router', 'Tabella di instradamento di R1', '10.0.32.0', '255.255.240.0'])
      expect(all).toContain(s);
    pages.forEach((p, i) => expect(p).toContain(`Pagina ${i + 1} di ${pages.length}`));
  });

  it('spezza le tabelle lunghe ripetendo l\'intestazione', () => {
    const r = generate({ ...defaultParams(), seed: 7, routersMin: 6, routersMax: 6, lansMin: 4, lansMax: 4, pcsMin: 3, pcsMax: 3 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const pages = reportPages(r.topology, { title: 'x', includeSolution: true });
    expect(pages.join('')).toContain('(continua)');
    // Nelle pagine della soluzione nessun testo oltre il margine inferiore
    // (la prima pagina contiene il disegno annidato, con coordinate proprie)
    for (const p of pages.slice(1)) {
      for (const m of p.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)) expect(Number(m[1])).toBeLessThanOrEqual(PAGE.height);
    }
  });

  it('le tabelle larghe restano nei margini', () => {
    const l = layoutTable({
      title: 't',
      headers: Array.from({ length: 11 }, (_, i) => `Colonna molto lunga ${i}`),
      rows: [Array.from({ length: 11 }, () => '255.255.255.255')],
    });
    expect(l.widths.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(PAGE.width - 2 * PAGE.margin + 0.01);
    expect(l.fs).toBeLessThan(8.5);
  });

  it('va a capo sulle parole', () => {
    const lines = wrapText('uno due tre quattro cinque sei sette otto nove dieci', 60, 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('uno due tre quattro cinque sei sette otto nove dieci');
  });

  it('esegue l\'escape dei testi', () => {
    const pages = reportPages(referenceTopology(), { title: 'A & B <test>', includeSolution: false });
    expect(pages[0]).toContain('A &amp; B &lt;test&gt;');
  });
});
