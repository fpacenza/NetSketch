/**
 * Soluzione in forma tabellare: CSV (file), HTML e testo con tabulazioni (appunti).
 * L'HTML usa stili in linea, così mantiene l'aspetto quando si incolla in Word,
 * LibreOffice o nell'editor di Moodle.
 */
import { esc } from '../render/svg';
import type { Solution } from '../solution';

export interface Table {
  title: string;
  headers: string[];
  rows: (string | number)[][];
}

/** Tutte le tabelle della soluzione, nell'ordine in cui vanno presentate. */
export function solutionTables(s: Solution): Table[] {
  const tables: Table[] = [];
  tables.push({
    title: 'Domini di broadcast',
    headers: ['Dominio', 'Area / Router', 'minIP', 'Bit host', 'Prefisso', 'Subnet mask', 'Indirizzi utilizzabili', 'Indirizzo di rete', 'Primo host', 'Ultimo host', 'Broadcast'],
    rows: s.domains.map((d) => [d.name, d.owner, d.minIP, d.hostBits, `/${d.prefix}`, d.mask, d.usable, d.network, d.firstHost, d.lastHost, d.broadcast]),
  });
  tables.push({
    title: 'Supernet (accorpamento)',
    headers: ['Area', 'Router', 'Supernet', 'Subnet mask', 'Indirizzi', 'Usati dalle LAN', 'LAN accorpate'],
    rows: s.supernets.map((a) => [a.name, a.router, a.cidr, a.mask, a.size, a.used, a.lans.join(', ')]),
  });
  tables.push({
    title: 'Interfacce dei router',
    headers: ['Router', 'Interfaccia', 'Dominio', 'Indirizzo IP', 'Prefisso', 'Subnet mask'],
    rows: s.interfaces.map((i) => [i.router, i.iface, i.domain, i.ip, `/${i.prefix}`, i.mask]),
  });
  tables.push({
    title: 'Esempio di indirizzamento dei PC',
    headers: ['PC', 'Interfaccia', 'Dominio', 'Indirizzo IP', 'Subnet mask', 'Gateway'],
    rows: s.pcs.map((p) => [p.pc, p.iface, p.lan, p.ip, p.mask, p.gateway]),
  });
  for (const rt of s.routing) {
    tables.push({
      title: `Tabella di instradamento di ${rt.router}`,
      headers: ['Tipo', 'Destinazione', 'Subnet mask', 'Next hop', 'Interfaccia di uscita', 'Rete'],
      rows: rt.routes.map((r) => [r.type, `${r.destination}/${r.prefix}`, r.mask, r.nextHop, r.iface, r.label]),
    });
  }
  if (s.covering)
    tables.push({
      title: 'Blocco minimo che contiene il piano di indirizzamento',
      headers: ['Blocco', 'Subnet mask', 'Indirizzi'],
      rows: [[s.covering.cidr, s.covering.mask, s.covering.size]],
    });
  return tables;
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * CSV con separatore «;» e BOM UTF-8: Excel in italiano lo apre correttamente
 * con un doppio clic. Le tabelle sono separate da una riga vuota.
 */
export function solutionToCsv(s: Solution): string {
  const lines: string[] = [];
  lines.push(csvCell(`Rete di partenza: ${s.start ?? '—'}`));
  lines.push('');
  for (const t of solutionTables(s)) {
    lines.push(csvCell(t.title));
    lines.push(t.headers.map(csvCell).join(';'));
    for (const r of t.rows) lines.push(r.map(csvCell).join(';'));
    lines.push('');
  }
  return '﻿' + lines.join('\r\n');
}

/** Testo con tabulazioni: incollato in Excel o Calc riempie le celle. */
export function solutionToTsv(s: Solution): string {
  const out: string[] = [`Rete di partenza\t${s.start ?? '—'}`, ''];
  for (const t of solutionTables(s)) {
    out.push(t.title, t.headers.join('\t'), ...t.rows.map((r) => r.join('\t')), '');
  }
  return out.join('\n');
}

const TH = 'border:1px solid #94a3b8;background:#e2e8f0;padding:4px 8px;text-align:left;font-weight:600';
const TD = 'border:1px solid #cbd5e1;padding:4px 8px';
const MONO = "font-family:'JetBrains Mono',Consolas,monospace";

/** Una tabella in HTML con stili in linea. */
export function tableToHtml(t: Table): string {
  const head = t.headers.map((h) => `<th style="${TH}">${esc(h)}</th>`).join('');
  const body = t.rows
    .map((r) => `<tr>${r.map((c) => `<td style="${TD}${/^\d+\.\d+\.\d+\.\d+/.test(String(c)) ? ';' + MONO : ''}">${esc(String(c))}</td>`).join('')}</tr>`)
    .join('');
  return (
    `<h3 style="font-family:sans-serif;margin:16px 0 6px">${esc(t.title)}</h3>` +
    `<table style="border-collapse:collapse;font-family:sans-serif;font-size:13px"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
  );
}

/** Soluzione completa in HTML (appunti e campo «informazioni per il valutatore» di Moodle). */
export function solutionToHtml(s: Solution): string {
  const parts = [`<p style="font-family:sans-serif"><strong>Rete di partenza:</strong> <span style="${MONO}">${esc(s.start ?? '—')}</span></p>`];
  if (s.shortage) parts.push(`<p style="font-family:sans-serif;color:#b91c1c">${esc(s.shortage)}</p>`);
  for (const t of solutionTables(s)) parts.push(tableToHtml(t));
  parts.push(`<p style="font-family:sans-serif;font-size:12px;color:#475569"><em>Strategia:</em> ${esc(s.strategy)}</p>`);
  return parts.join('\n');
}
