/**
 * Geometria di disegno: dalla topologia (con le posizioni) calcola cavi,
 * pillole delle interfacce, riquadri delle aree, riquadro della rete di partenza
 * e ingombro complessivo. È l'unico punto in cui si decide «dove» disegnare;
 * `render/svg.ts` decide «come».
 */
import { autoLinkPlacements } from './layout';
import { naturalCompare, type ElementRef, type Id, type Point, type Topology } from './model';
import { pillWidth, SIZE, textWidth } from './theme';

export interface Pill {
  text: string;
  x: number;
  y: number;
  w: number;
}

export interface Cable {
  /** Chiave univoca: "lan:<id>", "pc:<id>", "link:<id>:a", "link:<id>:b". */
  key: string;
  kind: 'lan' | 'pc' | 'link';
  /** Elemento proprietario del cavo (LAN, PC o collegamento). */
  ref: ElementRef;
  /** Estremità del collegamento a cui si riferisce l'interfaccia (solo per i link). */
  end?: 'a' | 'b';
  /** Spezzata del cavo: due punti per un segmento, tre per un arco ortogonale. */
  points: Point[];
  pill: Pill;
}

export interface AreaBox {
  id: Id;
  name: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  labelW: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Geometry {
  linkPos: Map<Id, Point>;
  cables: Cable[];
  areas: AreaBox[];
  startBox: Box & { label: string; network: string; labelW: number };
  bounds: Box;
}

const ROUTER_HW = SIZE.router.w / 2;
const ROUTER_HH = SIZE.router.h / 2;
const PC_TOP = 24;
const PC_BOTTOM = 42;
/** Distanza verticale delle pillole dal centro del router (LAN) e dalla cima del PC. */
const LAN_PILL_DY = 100;
const PC_PILL_DY = 23;
/** Aggancio degli archi ortogonali sul router: primo scostamento e passo. */
const ARC_ATTACH = 14;
const ARC_ATTACH_STEP = 26;

/** Distanza dal centro del router al bordo del suo ingombro lungo la direzione (dx, dy). */
function routerExit(dx: number, dy: number): number {
  const len = Math.hypot(dx, dy) || 1;
  const ux = Math.abs(dx / len);
  const uy = Math.abs(dy / len);
  return Math.min(ux > 1e-6 ? ROUTER_HW / ux : Infinity, uy > 1e-6 ? ROUTER_HH / uy : Infinity);
}

/** Punto a distanza `d` dall'origine lungo il segmento. */
function along(x1: number, y1: number, x2: number, y2: number, d: number): Point {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const t = Math.min(1, Math.max(0, d / len));
  return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
}

/** Punto del segmento con ordinata `y`. */
function atY(x1: number, y1: number, x2: number, y2: number, y: number): Point {
  const t = y2 === y1 ? 0 : Math.min(1, Math.max(0, (y - y1) / (y2 - y1)));
  return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
}

function pillAtRouter(text: string, rx: number, ry: number, tx: number, ty: number, extra: number): Pill {
  const d = routerExit(tx - rx, ty - ry) + extra;
  const p = along(rx, ry, tx, ty, d);
  return { text, x: p.x, y: p.y, w: pillWidth(text) };
}

export function computeGeometry(t: Topology): Geometry {
  const routerPos = new Map(t.routers.map((r) => [r.id, r.pos] as const));
  const placements = autoLinkPlacements(t);

  const cables: Cable[] = [];
  // Router → LAN: dal centro del router alla cima della card
  for (const lan of t.lans) {
    const rp = lan.routerId ? routerPos.get(lan.routerId) : undefined;
    if (!rp) continue;
    const x2 = lan.pos.x;
    const y2 = lan.pos.y - SIZE.lanCard.h / 2;
    // Se il cavo scende verso la card, tutte le pillole del router stanno alla stessa altezza
    const p = y2 - rp.y > LAN_PILL_DY + 30 ? atY(rp.x, rp.y, x2, y2, rp.y + LAN_PILL_DY) : null;
    cables.push({
      key: `lan:${lan.id}`,
      kind: 'lan',
      ref: { kind: 'lan', id: lan.id },
      points: [rp, { x: x2, y: y2 }],
      pill: p ? { text: lan.routerIface.value, x: p.x, y: p.y, w: pillWidth(lan.routerIface.value) } : pillAtRouter(lan.routerIface.value, rp.x, rp.y, x2, y2, 52),
    });
  }

  // Router ↔ collegamento. Gli archi sopra la fila sono diagonali come nel disegno
  // classico, ma se un router ha più archi dallo stesso lato le diagonali si
  // sovrapporrebbero: in quel caso tutti gli archi diventano percorsi ortogonali
  // (su, orizzontale, card) con punti di aggancio distinti sul router.
  const routerById = new Map(t.routers.map((r) => [r.id, r] as const));
  const sideCount = new Map<string, number>();
  const sideOf = (rid: Id, other: Id) => ((routerById.get(other)?.pos.x ?? 0) > (routerById.get(rid)?.pos.x ?? 0) ? 'R' : 'L');
  const autoArcs = t.links.filter((k) => !k.pos && placements.get(k.id)?.arc);
  for (const k of autoArcs)
    for (const [rid, other] of [
      [k.a, k.b],
      [k.b, k.a],
    ]) {
      const key = `${rid}:${sideOf(rid, other)}`;
      sideCount.set(key, (sideCount.get(key) ?? 0) + 1);
    }
  const orthogonal = [...sideCount.values()].some((n) => n > 1);
  // Punto di aggancio sul router: gli archi più alti stanno più vicini al centro, così
  // le parti verticali non incrociano quelle orizzontali degli archi più bassi.
  // Le pillole sono sfalsate in altezza per non coprirsi a vicenda.
  const attach = (rid: Id, other: Id, linkId: Id): { x: number; slot: number } => {
    const side = sideOf(rid, other);
    const peers = autoArcs
      .filter((k) => (k.a === rid && sideOf(rid, k.b) === side) || (k.b === rid && sideOf(rid, k.a) === side))
      .sort((x, y) => placements.get(x.id)!.level - placements.get(y.id)!.level || naturalCompare(x.name, y.name));
    const i = peers.findIndex((k) => k.id === linkId);
    const n = peers.length;
    const step = n > 1 ? Math.min(ARC_ATTACH_STEP, (ROUTER_HW - 4 - ARC_ATTACH) / (n - 1)) : 0;
    const off = ARC_ATTACH + (n - 1 - i) * step;
    // Le pillole del lato destro stanno sopra quelle del lato sinistro: niente sovrapposizioni
    const leftCount = side === 'R' ? (sideCount.get(`${rid}:L`) ?? 0) : 0;
    return { x: (routerById.get(rid)?.pos.x ?? 0) + (side === 'R' ? off : -off), slot: i + leftCount };
  };

  // Posizione delle card: manuale, oppure automatica (spostata nello spazio libero
  // tra due router se gli archi sono ortogonali)
  const linkPos = new Map<Id, Point>();
  for (const k of t.links) {
    const pl = placements.get(k.id);
    const p = k.pos ?? (pl ? (pl.arc && orthogonal ? { x: pl.gapX, y: pl.pos.y } : pl.pos) : undefined);
    if (p) linkPos.set(k.id, p);
  }

  for (const k of t.links) {
    const lp = linkPos.get(k.id);
    if (!lp) continue;
    const isArc = !k.pos && placements.get(k.id)?.arc;
    for (const end of ['a', 'b'] as const) {
      const rid = end === 'a' ? k.a : k.b;
      const other = end === 'a' ? k.b : k.a;
      const rp = routerPos.get(rid);
      if (!rp) continue;
      const text = end === 'a' ? k.ifaceA.value : k.ifaceB.value;
      let points: Point[];
      let pill: Pill;
      if (isArc && orthogonal) {
        const { x, slot } = attach(rid, other, k.id);
        points = [{ x, y: rp.y }, { x, y: lp.y }, { x: lp.x, y: lp.y }];
        pill = { text, x, y: rp.y - ROUTER_HH - 26 - slot * 26, w: pillWidth(text) };
      } else {
        points = [rp, lp];
        pill = pillAtRouter(text, rp.x, rp.y, lp.x, lp.y, 38);
      }
      cables.push({ key: `link:${k.id}:${end}`, kind: 'link', ref: { kind: 'link', id: k.id }, end, points, pill });
    }
  }

  // LAN → PC: dal fondo della card alla cima del monitor, con l'interfaccia vicino al PC
  const lanPos = new Map(t.lans.map((l) => [l.id, l.pos] as const));
  for (const pc of t.pcs) {
    const lp = pc.lanId ? lanPos.get(pc.lanId) : undefined;
    if (!lp) continue;
    const x1 = lp.x;
    const y1 = lp.y + SIZE.lanCard.h / 2;
    const x2 = pc.pos.x;
    const y2 = pc.pos.y - PC_TOP;
    const p =
      y2 - y1 > PC_PILL_DY + 20
        ? atY(x1, y1, x2, y2, y2 - PC_PILL_DY)
        : along(x1, y1, x2, y2, Math.max(0, Math.hypot(x2 - x1, y2 - y1) - PC_PILL_DY));
    cables.push({
      key: `pc:${pc.id}`,
      kind: 'pc',
      ref: { kind: 'pc', id: pc.id },
      points: [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ],
      pill: { text: pc.iface.value, x: p.x, y: p.y, w: pillWidth(pc.iface.value) },
    });
  }

  // Riquadri delle aree attorno alle card LAN e ai loro PC
  const areas: AreaBox[] = [];
  for (const area of t.areas) {
    const lans = t.lans.filter((l) => l.areaId === area.id);
    if (!lans.length) continue;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const l of lans) {
      x0 = Math.min(x0, l.pos.x - SIZE.lanCard.w / 2);
      x1 = Math.max(x1, l.pos.x + SIZE.lanCard.w / 2);
      y0 = Math.min(y0, l.pos.y - SIZE.lanCard.h / 2);
      y1 = Math.max(y1, l.pos.y + SIZE.lanCard.h / 2);
      for (const pc of t.pcs.filter((p) => p.lanId === l.id)) {
        x0 = Math.min(x0, pc.pos.x - SIZE.pc.w / 2 - 6);
        x1 = Math.max(x1, pc.pos.x + SIZE.pc.w / 2 + 6);
        y1 = Math.max(y1, pc.pos.y + PC_BOTTOM);
      }
    }
    const { side, top, bottom } = SIZE.areaPad;
    areas.push({
      id: area.id,
      name: area.name,
      color: area.color,
      x: x0 - side,
      y: y0 - top,
      w: x1 - x0 + 2 * side,
      h: y1 - y0 + top + bottom,
      labelW: textWidth(area.name, 14) + 14 * 0.1 * area.name.length + 28,
    });
  }

  // Riquadro «Rete di partenza»
  const label = 'Rete di partenza: ';
  const labelW = textWidth(label, 18);
  const startBox = {
    x: SIZE.startBox.x,
    y: SIZE.startBox.y,
    w: labelW + textWidth(t.startNetwork, 18, true) + 44,
    h: SIZE.startBox.h,
    label,
    network: t.startNetwork,
    labelW,
  };

  // Ingombro complessivo
  let bx0 = startBox.x;
  let by0 = startBox.y;
  let bx1 = startBox.x + startBox.w;
  let by1 = startBox.y + startBox.h;
  const grow = (x0: number, y0: number, x1: number, y1: number) => {
    bx0 = Math.min(bx0, x0);
    by0 = Math.min(by0, y0);
    bx1 = Math.max(bx1, x1);
    by1 = Math.max(by1, y1);
  };
  for (const r of t.routers) grow(r.pos.x - ROUTER_HW, r.pos.y - ROUTER_HH, r.pos.x + ROUTER_HW, r.pos.y + ROUTER_HH);
  for (const l of t.lans) grow(l.pos.x - SIZE.lanCard.w / 2, l.pos.y - SIZE.lanCard.h / 2, l.pos.x + SIZE.lanCard.w / 2, l.pos.y + SIZE.lanCard.h / 2);
  for (const p of linkPos.values()) grow(p.x - SIZE.linkCard.w / 2, p.y - SIZE.linkCard.h / 2, p.x + SIZE.linkCard.w / 2, p.y + SIZE.linkCard.h / 2);
  for (const pc of t.pcs) grow(pc.pos.x - 30, pc.pos.y - PC_TOP, pc.pos.x + 30, pc.pos.y + PC_BOTTOM);
  if (t.showAreas) for (const a of areas) grow(a.x, a.y - 14, a.x + a.w, a.y + a.h);
  for (const c of cables) grow(c.pill.x - c.pill.w / 2, c.pill.y - 10, c.pill.x + c.pill.w / 2, c.pill.y + 10);
  // L'origine resta in (0,0) se il disegno è tutto in coordinate positive,
  // così le esportazioni hanno sempre lo stesso margine attorno al riquadro della rete.
  const m = 24;
  const x = Math.min(0, bx0 - m);
  const y = Math.min(0, by0 - m);
  const bounds: Box = { x, y, w: bx1 + m - x, h: by1 + m - y };
  return { linkPos, cables, areas, startBox, bounds };
}
