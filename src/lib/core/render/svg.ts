/**
 * Disegno SVG della topologia, come stringhe di markup.
 *
 * Le stesse funzioni sono usate:
 *  - dai componenti Svelte dell'editor, che le inseriscono in gruppi interattivi;
 *  - dall'esportazione, che compone il documento SVG autonomo.
 * Così ciò che si vede nell'editor è identico a ciò che si esporta.
 */
import type { AreaBox, Cable, Geometry, Pill } from '../geometry';
import type { LanDomain, Topology } from '../model';
import { COLORS, FONT_MONO, FONT_SANS, SIZE, textWidth } from '../theme';

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();

/** Gradienti e ombre, da includere una sola volta nel documento. */
export function defsMarkup(): string {
  const lin = (id: string, [a, b]: string[], vertical = true) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  return [
    `<filter id="ns-shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.13"/></filter>`,
    `<filter id="ns-shadow-strong" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0b1b33" flood-opacity="0.28"/></filter>`,
    lin('ns-router-top', COLORS.routerTop),
    lin('ns-router-body', COLORS.routerBody),
    lin('ns-lan-top', COLORS.lanSwitchTop),
    lin('ns-lan-front', COLORS.lanSwitchFront),
    lin('ns-link-top', COLORS.linkSwitchTop),
    lin('ns-link-front', COLORS.linkSwitchFront),
    lin('ns-pc-screen', COLORS.pcScreen),
  ].join('');
}

/** Freccia piena da (x1,y1) a (x2,y2), punta in (x2,y2). */
function arrow(x1: number, y1: number, x2: number, y2: number, shaft: number, head: number, fill: string): string {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const px = -uy;
  const py = ux;
  const bx = x2 - ux * head;
  const by = y2 - uy * head;
  const s = shaft / 2;
  const h = head * 0.62;
  const pts = [
    [x1 + px * s, y1 + py * s],
    [bx + px * s, by + py * s],
    [bx + px * h, by + py * h],
    [x2, y2],
    [bx - px * h, by - py * h],
    [bx - px * s, by - py * s],
    [x1 - px * s, y1 - py * s],
  ];
  return `<polygon points="${pts.map(([x, y]) => `${f(x)},${f(y)}`).join(' ')}" fill="${fill}"/>`;
}

/** Router: cilindro blu con le quattro frecce in stile Cisco e il nome in bianco. */
export function routerMarkup(x: number, y: number, name: string): string {
  const { rx, ry } = SIZE.router;
  const top = y - 22;
  const bottom = y + 22;
  // Frecce disegnate in un sistema non schiacciato e poi compresse sull'ellisse superiore
  const arrows =
    arrow(-50, 0, -13, 0, 6, 15, '#fff') +
    arrow(50, 0, 13, 0, 6, 15, '#fff') +
    arrow(0, -9, 0, -44, 6, 15, '#fff') +
    arrow(0, 9, 0, 44, 6, 15, '#fff');
  return (
    `<g filter="url(#ns-shadow-strong)">` +
    `<path d="M${f(x - rx)},${f(top)} L${f(x - rx)},${f(bottom)} A${rx},${ry} 0 0 0 ${f(x + rx)},${f(bottom)} L${f(x + rx)},${f(top)} Z" fill="url(#ns-router-body)"/>` +
    `<ellipse cx="${f(x)}" cy="${f(top)}" rx="${rx}" ry="${ry}" fill="url(#ns-router-top)" stroke="#7aa6dd" stroke-width="1"/>` +
    `</g>` +
    `<g transform="translate(${f(x)} ${f(top)}) scale(1 0.4)">${arrows}</g>` +
    `<text x="${f(x)}" y="${f(y + 21)}" text-anchor="middle" font-family="${esc(FONT_SANS)}" font-weight="700" font-size="20" fill="#fff">${esc(name)}</text>`
  );
}

/** Switch in prospettiva: faccia superiore con due frecce, faccia frontale con le porte. */
export function switchMarkup(cx: number, cy: number, w: number, variant: 'lan' | 'link'): string {
  const depth = variant === 'lan' ? 16 : 12;
  const frontH = variant === 'lan' ? 30 : 22;
  const slant = variant === 'lan' ? 14 : 11;
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const y0 = cy - (depth + frontH) / 2;
  const ym = y0 + depth;
  const y1 = ym + frontH;
  const topId = variant === 'lan' ? 'ns-lan-top' : 'ns-link-top';
  const frontId = variant === 'lan' ? 'ns-lan-front' : 'ns-link-front';
  const sideFill = variant === 'lan' ? '#0a4f45' : '#3d4655';
  const topFace = `<polygon points="${f(x0)},${f(ym)} ${f(x0 + slant)},${f(y0)} ${f(x1)},${f(y0)} ${f(x1 - slant)},${f(ym)}" fill="url(#${topId})"/>`;
  const front = `<rect x="${f(x0)}" y="${f(ym)}" width="${f(w - slant)}" height="${frontH}" fill="url(#${frontId})"/>`;
  const side = `<polygon points="${f(x1 - slant)},${f(ym)} ${f(x1)},${f(y0)} ${f(x1)},${f(y1 - depth)} ${f(x1 - slant)},${f(y1)}" fill="${sideFill}"/>`;
  // Due frecce opposte sulla faccia superiore (prospettiva simulata con uno spostamento)
  const ay1 = y0 + depth * 0.33;
  const ay2 = y0 + depth * 0.72;
  const inset = w * 0.22;
  const arrows =
    arrow(x0 + inset + slant * 0.6, ay1, x1 - inset + slant * 0.2, ay1, 1.8, 6, '#fff') +
    arrow(x1 - inset - slant * 0.4, ay2, x0 + inset - slant * 0.1, ay2, 1.8, 6, '#fff');
  // Porte sulla faccia frontale
  const ports: string[] = [];
  const n = variant === 'lan' ? 8 : 7;
  const pw = variant === 'lan' ? 6 : 5;
  const usable = w - slant - 24;
  for (let i = 0; i < n; i++) {
    const px = x0 + 12 + (usable / (n - 1)) * i - pw / 2;
    ports.push(`<rect x="${f(px)}" y="${f(ym + frontH * 0.55)}" width="${pw}" height="3" rx="0.8" fill="#fff" fill-opacity="0.92"/>`);
  }
  return `<g>${topFace}${side}${front}${arrows}${ports.join('')}</g>`;
}

export function minIpPillWidth(minIP: number): number {
  return textWidth(`minIP: ${minIP}`, 16) + 30;
}

/** Card bianca della LAN: badge ambra «minIP», switch verde acqua e nome del dominio. */
export function lanCardMarkup(lan: Pick<LanDomain, 'name' | 'minIP'>, x: number, y: number): string {
  const { w, h, r } = SIZE.lanCard;
  const left = x - w / 2;
  const top = y - h / 2;
  const label = `minIP: ${lan.minIP}`;
  const pw = minIpPillWidth(lan.minIP);
  return (
    `<rect x="${f(left)}" y="${f(top)}" width="${w}" height="${h}" rx="${r}" fill="#fff" stroke="${COLORS.lanCardStroke}" stroke-width="1.6" filter="url(#ns-shadow)"/>` +
    `<rect x="${f(x - pw / 2)}" y="${f(top + 18)}" width="${f(pw)}" height="34" rx="17" fill="${COLORS.minIpFill}" stroke="${COLORS.minIpStroke}" stroke-width="1.8"/>` +
    `<text x="${f(x)}" y="${f(top + 41)}" text-anchor="middle" font-family="${esc(FONT_SANS)}" font-weight="600" font-size="16" fill="${COLORS.minIpText}">${esc(label)}</text>` +
    switchMarkup(x, top + 103, 110, 'lan') +
    `<text x="${f(x)}" y="${f(top + 164)}" text-anchor="middle" font-family="${esc(FONT_SANS)}" font-weight="700" font-size="22" fill="${COLORS.lanLabel}">${esc(lan.name)}</text>`
  );
}

/** Card del dominio di collegamento tra router (niente minIP: vale una /30). */
export function linkCardMarkup(name: string, x: number, y: number): string {
  const { w, h, r } = SIZE.linkCard;
  return (
    `<rect x="${f(x - w / 2)}" y="${f(y - h / 2)}" width="${w}" height="${h}" rx="${r}" fill="#fff" stroke="${COLORS.linkCardStroke}" stroke-width="1.6" filter="url(#ns-shadow)"/>` +
    switchMarkup(x, y - 9, 92, 'link') +
    `<text x="${f(x)}" y="${f(y + 30)}" text-anchor="middle" font-family="${esc(FONT_SANS)}" font-weight="600" font-size="18" fill="${COLORS.linkLabel}">${esc(name)}</text>`
  );
}

/** PC come monitor stilizzato con il nome sotto. */
export function pcMarkup(name: string, x: number, y: number): string {
  return (
    `<g filter="url(#ns-shadow)">` +
    `<rect x="${f(x - 23)}" y="${f(y - 24)}" width="46" height="32" rx="4" fill="${COLORS.pcBezel}"/>` +
    `<rect x="${f(x - 20)}" y="${f(y - 21)}" width="40" height="25" rx="2" fill="url(#ns-pc-screen)"/>` +
    `<path d="M${f(x - 20)},${f(y - 21)} h24 l-14,25 h-10 Z" fill="#fff" fill-opacity="0.16"/>` +
    `<rect x="${f(x - 3)}" y="${f(y + 8)}" width="6" height="6" fill="${COLORS.pcBezel}"/>` +
    `<rect x="${f(x - 13)}" y="${f(y + 13)}" width="26" height="4.5" rx="2" fill="${COLORS.pcBezel}"/>` +
    `</g>` +
    `<text x="${f(x)}" y="${f(y + 38)}" text-anchor="middle" font-family="${esc(FONT_SANS)}" font-weight="600" font-size="14" fill="${COLORS.pcLabel}">${esc(name)}</text>`
  );
}

/** Pillola con il nome dell'interfaccia, in monospace. */
export function pillMarkup(p: Pill): string {
  if (!p.text) return '';
  return (
    `<rect x="${f(p.x - p.w / 2)}" y="${f(p.y - SIZE.pill.h / 2)}" width="${f(p.w)}" height="${SIZE.pill.h}" rx="${SIZE.pill.h / 2}" fill="#fff" stroke="${COLORS.pillStroke}" stroke-width="1.2"/>` +
    `<text x="${f(p.x)}" y="${f(p.y + 4)}" text-anchor="middle" font-family="${esc(FONT_MONO)}" font-weight="700" font-size="11.5" fill="${COLORS.pillText}">${esc(p.text)}</text>`
  );
}

/** Percorso SVG di una spezzata con gli angoli arrotondati (raggio `r`). */
export function roundedPath(points: { x: number; y: number }[], r = 16): string {
  if (points.length < 2) return '';
  let d = `M${f(points[0].x)},${f(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const l1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const l2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const a = { x: p1.x - ((p1.x - p0.x) / (l1 || 1)) * rr, y: p1.y - ((p1.y - p0.y) / (l1 || 1)) * rr };
    const b = { x: p1.x + ((p2.x - p1.x) / (l2 || 1)) * rr, y: p1.y + ((p2.y - p1.y) / (l2 || 1)) * rr };
    d += ` L${f(a.x)},${f(a.y)} Q${f(p1.x)},${f(p1.y)} ${f(b.x)},${f(b.y)}`;
  }
  const last = points[points.length - 1];
  return d + ` L${f(last.x)},${f(last.y)}`;
}

export function cableMarkup(c: Cable): string {
  const pc = c.kind === 'pc';
  return `<path d="${roundedPath(c.points)}" fill="none" stroke="${pc ? COLORS.pcCable : COLORS.cable}" stroke-width="${pc ? 2 : 3.2}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** Riquadro tratteggiato dell'area con l'etichetta colorata in alto a sinistra. */
export function areaMarkup(a: AreaBox): string {
  return (
    `<rect x="${f(a.x)}" y="${f(a.y)}" width="${f(a.w)}" height="${f(a.h)}" rx="18" fill="${a.color}" fill-opacity="0.07" stroke="${a.color}" stroke-width="2.4" stroke-dasharray="10 7"/>` +
    `<rect x="${f(a.x + 18)}" y="${f(a.y - 13)}" width="${f(a.labelW)}" height="26" rx="13" fill="${a.color}"/>` +
    `<text x="${f(a.x + 18 + a.labelW / 2)}" y="${f(a.y + 5)}" text-anchor="middle" font-family="${esc(FONT_SANS)}" font-weight="700" font-size="14" letter-spacing="1.4" fill="#fff">${esc(a.name)}</text>`
  );
}

export function startBoxMarkup(g: Geometry['startBox']): string {
  return (
    `<rect x="${f(g.x)}" y="${f(g.y)}" width="${f(g.w)}" height="${g.h}" rx="10" fill="#fff" stroke="${COLORS.startStroke}" stroke-width="2" filter="url(#ns-shadow)"/>` +
    `<text x="${f(g.x + 20)}" y="${f(g.y + 33)}" font-size="18" fill="${COLORS.startText}">` +
    `<tspan font-family="${esc(FONT_SANS)}" font-weight="600">${esc(g.label.trimEnd())}</tspan>` +
    `<tspan x="${f(g.x + 22 + g.labelW)}" font-family="${esc(FONT_MONO)}" font-weight="700">${esc(g.network)}</tspan></text>`
  );
}

export interface SvgOptions {
  /** Regole @font-face con i font incorporati (base64), per un SVG identico ovunque. */
  fontCss?: string;
  background?: 'transparent' | 'white';
}

/** Documento SVG autonomo dell'intera topologia, pronto per l'esportazione. */
export function renderSvg(t: Topology, g: Geometry, options: SvgOptions = {}): string {
  const { x, y, w, h } = g.bounds;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}" height="${f(h)}" viewBox="${f(x)} ${f(y)} ${f(w)} ${f(h)}">`,
  );
  parts.push(`<defs>${options.fontCss ? `<style>${options.fontCss}</style>` : ''}${defsMarkup()}</defs>`);
  if (options.background === 'white') parts.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="#fff"/>`);
  if (t.showAreas) for (const a of g.areas) parts.push(areaMarkup(a));
  for (const c of g.cables) parts.push(cableMarkup(c));
  for (const k of t.links) {
    const p = g.linkPos.get(k.id);
    if (p) parts.push(linkCardMarkup(k.name, p.x, p.y));
  }
  for (const r of t.routers) parts.push(routerMarkup(r.pos.x, r.pos.y, r.name));
  for (const l of t.lans) parts.push(lanCardMarkup(l, l.pos.x, l.pos.y));
  for (const p of t.pcs) parts.push(pcMarkup(p.name, p.pos.x, p.pos.y));
  for (const c of g.cables) parts.push(pillMarkup(c.pill));
  parts.push(startBoxMarkup(g.startBox));
  parts.push('</svg>');
  return parts.join('\n');
}
