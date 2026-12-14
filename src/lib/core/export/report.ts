/**
 * Documento PDF dell'esercizio, impaginato come una serie di pagine SVG A4
 * orizzontali (unità: punti tipografici, 1 pt = 1/72 di pollice).
 *
 * Il core produce solo gli SVG delle pagine: la conversione in PDF la fa
 * l'adattatore di piattaforma (su desktop con krilla in Rust, vettoriale e con
 * i font incorporati; nel browser con la stampa). Così l'impaginazione è unica,
 * testabile e identica ovunque.
 *
 * Struttura:
 *  1. pagina con titolo e disegno della topologia (la "consegna");
 *  2. se richiesto, la soluzione: strategia e tabelle (domini, supernet,
 *     interfacce, PC, tabelle di routing, blocco minimo), su più pagine se
 *     serve, ripetendo l'intestazione delle tabelle spezzate.
 */
import { computeGeometry } from '../geometry';
import type { Topology } from '../model';
import { esc, renderSvg } from '../render/svg';
import { computeSolution } from '../solution';
import { FONT_SANS, textWidth } from '../theme';
import { solutionTables, type Table } from './tables';

/** A4 orizzontale in punti. */
export const PAGE = { width: 842, height: 595, margin: 36 } as const;

export interface ReportOptions {
  /** Titolo stampato in cima a ogni pagina. */
  title: string;
  /** Aggiunge le pagine con la soluzione (versione docente). */
  includeSolution: boolean;
  /** Regole @font-face da incorporare (solo per la stampa dal browser). */
  fontCss?: string;
}

export const DEFAULT_REPORT_TITLE = 'Esercizio di subnetting VLSM';

const INK = '#1e293b';
const MUTED = '#64748b';
const RULE = '#cbd5e1';
const HEAD_BG = '#e8eef7';
const ZEBRA = '#f5f7fa';
const ACCENT = '#1d4a86';

const BODY_TOP = 78;
const BODY_BOTTOM = PAGE.height - 42;
const CONTENT_W = PAGE.width - 2 * PAGE.margin;

const CELL_FS = 8.5;
const MIN_CELL_FS = 6.5;
const CELL_PAD = 5;
const TITLE_FS = 11.5;

const num = (v: number) => (Math.round(v * 100) / 100).toString();

/** Larghezza stimata del testo, con un piccolo margine di sicurezza. */
function tw(text: string, fs: number, bold = false): number {
  return textWidth(text, fs) * (bold ? 1.1 : 1.04);
}

function text(x: number, y: number, s: string, fs: number, opts: { weight?: number; fill?: string; anchor?: 'start' | 'end' | 'middle' } = {}): string {
  const anchor = opts.anchor && opts.anchor !== 'start' ? ` text-anchor="${opts.anchor}"` : '';
  return `<text x="${num(x)}" y="${num(y)}" font-size="${fs}" font-weight="${opts.weight ?? 400}" fill="${opts.fill ?? INK}"${anchor}>${esc(s)}</text>`;
}

/** Divide un testo in righe che stanno nella larghezza data (a capo sulle parole). */
export function wrapText(s: string, width: number, fs: number, bold = false): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && tw(next, fs, bold) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

interface TableLayout {
  fs: number;
  widths: number[];
  headerLines: string[][];
  headerH: number;
  rowH: number;
}

/**
 * Larghezze delle colonne: quanto serve al contenuto più lungo (l'intestazione
 * può andare su due righe). Se la tabella è troppo larga si riduce il corpo del
 * testo; se occupa già buona parte della pagina si allarga fino al margine.
 */
export function layoutTable(t: Table, maxWidth = CONTENT_W): TableLayout {
  // Con wrap=false le intestazioni stanno su una riga; con wrap=true possono
  // andare a capo (si usa solo se su una riga la tabella non ci sta).
  const measure = (fs: number, wrap: boolean) =>
    t.headers.map((h, c) => {
      const words = h.split(/\s+/);
      const headW = wrap ? Math.max(Math.max(...words.map((w) => tw(w, fs, true))), tw(h, fs, true) / 2 + fs) : tw(h, fs, true);
      const cellW = Math.max(0, ...t.rows.map((r) => tw(String(r[c] ?? ''), fs)));
      return Math.max(headW, cellW) + 2 * CELL_PAD;
    });
  const sum = (w: number[]) => w.reduce((a, b) => a + b, 0);
  let fs = CELL_FS;
  let widths = measure(fs, false);
  if (sum(widths) > maxWidth) widths = measure(fs, true);
  let total = sum(widths);
  if (total > maxWidth) {
    fs = Math.max(MIN_CELL_FS, Math.floor(fs * (maxWidth / total) * 10) / 10);
    widths = measure(fs, true);
    total = sum(widths);
  }
  if (total > maxWidth || total > maxWidth * 0.65) widths = widths.map((w) => (w * maxWidth) / total);
  const headerLines = t.headers.map((h, c) => wrapText(h, widths[c] - 2 * CELL_PAD, fs, true).slice(0, 3));
  const lines = Math.max(...headerLines.map((l) => l.length));
  return { fs, widths, headerLines, headerH: lines * fs * 1.25 + 8, rowH: fs * 1.25 + 6.5 };
}

function headerRow(l: TableLayout, x0: number, y: number): string {
  const out = [`<rect x="${num(x0)}" y="${num(y)}" width="${num(l.widths.reduce((a, b) => a + b, 0))}" height="${num(l.headerH)}" fill="${HEAD_BG}"/>`];
  let x = x0;
  l.widths.forEach((w, c) => {
    l.headerLines[c].forEach((line, i) => out.push(text(x + CELL_PAD, y + 4 + l.fs * (1 + i * 1.25), line, l.fs, { weight: 600 })));
    x += w;
  });
  return out.join('');
}

function bodyRow(l: TableLayout, x0: number, y: number, row: (string | number)[], zebra: boolean): string {
  const out: string[] = [];
  const total = l.widths.reduce((a, b) => a + b, 0);
  if (zebra) out.push(`<rect x="${num(x0)}" y="${num(y)}" width="${num(total)}" height="${num(l.rowH)}" fill="${ZEBRA}"/>`);
  let x = x0;
  l.widths.forEach((w, c) => {
    out.push(text(x + CELL_PAD, y + l.rowH / 2 + l.fs * 0.36, String(row[c] ?? ''), l.fs, { weight: c === 0 ? 600 : 400 }));
    x += w;
  });
  out.push(`<line x1="${num(x0)}" y1="${num(y + l.rowH)}" x2="${num(x0 + total)}" y2="${num(y + l.rowH)}" stroke="${RULE}" stroke-width="0.5"/>`);
  return out.join('');
}

/** Impagina il corpo della soluzione; restituisce il contenuto di ogni pagina. */
function solutionBodies(t: Topology): string[] {
  const s = computeSolution(t);
  const pages: string[][] = [[]];
  let y = BODY_TOP;
  const page = () => pages[pages.length - 1];
  const newPage = () => {
    pages.push([]);
    y = BODY_TOP;
  };
  const x0 = PAGE.margin;

  page().push(text(x0, y + 14, 'Soluzione', 16, { weight: 700, fill: ACCENT }));
  y += 28;

  const para = (s: string, fs: number, fill = INK, weight = 400) => {
    for (const line of wrapText(s, CONTENT_W, fs, weight >= 600)) {
      page().push(text(x0, y + fs, line, fs, { fill, weight }));
      y += fs * 1.4;
    }
    y += 6;
  };
  if (s.shortage) para(s.shortage, 9.5, '#b91c1c', 600);
  para(`Strategia di allocazione. ${s.strategy}`, 8.5, MUTED);

  for (const table of solutionTables(s)) {
    if (!table.rows.length) continue;
    const l = layoutTable(table);
    const titleH = TITLE_FS + 10;
    const start = () => {
      page().push(text(x0, y + TITLE_FS, table.title, TITLE_FS, { weight: 700 }));
      y += titleH;
      page().push(headerRow(l, x0, y));
      y += l.headerH;
    };
    y += 8;
    // La tabella inizia su una nuova pagina se non c'è spazio almeno per due righe
    if (y + titleH + l.headerH + 2 * l.rowH > BODY_BOTTOM) newPage();
    start();
    table.rows.forEach((row, i) => {
      if (y + l.rowH > BODY_BOTTOM) {
        newPage();
        page().push(text(x0, y + TITLE_FS, `${table.title} (continua)`, TITLE_FS, { weight: 700 }));
        y += titleH;
        page().push(headerRow(l, x0, y));
        y += l.headerH;
      }
      page().push(bodyRow(l, x0, y, row, i % 2 === 1));
      y += l.rowH;
    });
    y += 6;
  }
  return pages.map((p) => p.join('\n'));
}

/** Pagina con il disegno della topologia, adattato all'area utile. */
function drawingBody(t: Topology): string {
  const g = computeGeometry(t);
  const svg = renderSvg(t, g, { background: 'white' });
  const box = { x: PAGE.margin, y: BODY_TOP, w: CONTENT_W, h: BODY_BOTTOM - BODY_TOP };
  // SVG annidato: preserveAspectRatio lo scala mantenendo le proporzioni,
  // centrato in orizzontale e allineato in alto
  const nested = svg.replace(
    /^<svg ([^>]*?)width="[^"]*" height="[^"]*"/,
    `<svg $1x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="xMidYMin meet"`,
  );
  return nested;
}

function frame(body: string, title: string, subtitle: string, pageNo: number, pages: number, fontCss?: string): string {
  const { width: W, height: H, margin: M } = PAGE;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${esc(FONT_SANS)}">`,
    fontCss ? `<defs><style>${fontCss}</style></defs>` : '',
    `<rect width="${W}" height="${H}" fill="#fff"/>`,
    text(M, 46, title, 17, { weight: 700, fill: INK }),
    text(W - M, 46, subtitle, 9, { fill: MUTED, anchor: 'end' }),
    `<line x1="${M}" y1="58" x2="${W - M}" y2="58" stroke="${ACCENT}" stroke-width="1.2"/>`,
    body,
    `<line x1="${M}" y1="${H - 30}" x2="${W - M}" y2="${H - 30}" stroke="${RULE}" stroke-width="0.6"/>`,
    text(M, H - 17, 'Generato con NetSketch', 7.5, { fill: MUTED }),
    text(W - M, H - 17, `Pagina ${pageNo} di ${pages}`, 7.5, { fill: MUTED, anchor: 'end' }),
    '</svg>',
  ].join('\n');
}

/** Tutte le pagine del documento, come SVG A4 orizzontali autonomi. */
export function reportPages(t: Topology, o: ReportOptions): string[] {
  const title = o.title.trim() || DEFAULT_REPORT_TITLE;
  const subtitle = `Rete di partenza: ${t.startNetwork}`;
  const bodies = [drawingBody(t)];
  if (o.includeSolution) bodies.push(...solutionBodies(t));
  return bodies.map((b, i) => frame(b, title, subtitle, i + 1, bodies.length, o.fontCss));
}
