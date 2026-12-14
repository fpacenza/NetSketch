/**
 * Layout automatico della topologia.
 *
 * - Router su una fila orizzontale. L'ordine sulla fila è scelto provando tutte le
 *   permutazioni (al massimo 6! = 720) e minimizzando, in quest'ordine:
 *   collegamenti non adiacenti (che diventano archi), incroci tra archi, lunghezza
 *   totale degli archi. A parità vince la permutazione lessicograficamente minore.
 * - Collegamenti tra router adiacenti: card a metà della linea orizzontale.
 *   Collegamenti non adiacenti: card sopra la fila, su livelli diversi se gli
 *   intervalli si sovrappongono (un arco che ne contiene un altro sale di livello).
 * - Sotto ogni router le sue LAN, sotto ogni LAN i suoi PC; la larghezza di ogni
 *   gruppo dipende da LAN e PC, quindi il canvas si allarga in base al numero di LAN.
 */
import { LAYOUT, SIZE } from './theme';
import { naturalCompare, sortedRouters, type Id, type Point, type Topology } from './model';
import type { Edge } from './graph';

/* ------------------------------------------------------------------ */
/* Ordine dei router sulla fila                                        */
/* ------------------------------------------------------------------ */

function permutations(n: number): number[][] {
  const out: number[][] = [];
  const rec = (prefix: number[], rest: number[]) => {
    if (!rest.length) return void out.push(prefix);
    rest.forEach((v, i) => rec([...prefix, v], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  rec([], Array.from({ length: n }, (_, i) => i));
  return out;
}

/** Due intervalli [a,b] e [c,d] (a<b, c<d) si incrociano se si intrecciano senza contenersi. */
function interleave(a: number, b: number, c: number, d: number): boolean {
  return (a < c && c < b && b < d) || (c < a && a < d && d < b);
}

export interface OrderCost {
  arcs: number;
  crossings: number;
  span: number;
}

export function orderCost(order: readonly number[], edges: readonly Edge[]): OrderCost {
  const pos = new Map(order.map((node, i) => [node, i] as const));
  const intervals = edges.map(([u, v]) => {
    const a = pos.get(u)!;
    const b = pos.get(v)!;
    return a < b ? [a, b] : [b, a];
  });
  const arcIntervals = intervals.filter(([a, b]) => b - a > 1);
  let crossings = 0;
  for (let i = 0; i < arcIntervals.length; i++)
    for (let j = i + 1; j < arcIntervals.length; j++)
      if (interleave(arcIntervals[i][0], arcIntervals[i][1], arcIntervals[j][0], arcIntervals[j][1])) crossings++;
  return { arcs: arcIntervals.length, crossings, span: arcIntervals.reduce((s, [a, b]) => s + (b - a), 0) };
}

/** Ordine migliore dei nodi 0…n−1 sulla fila. */
export function bestRouterOrder(n: number, edges: readonly Edge[]): number[] {
  if (n <= 1) return n === 1 ? [0] : [];
  let best: number[] = [];
  let bestCost: OrderCost | null = null;
  for (const perm of permutations(n)) {
    // Una permutazione e la sua speculare sono equivalenti: si tiene quella con il primo < ultimo
    if (perm[0] > perm[n - 1]) continue;
    const c = orderCost(perm, edges);
    if (
      !bestCost ||
      c.arcs < bestCost.arcs ||
      (c.arcs === bestCost.arcs && c.crossings < bestCost.crossings) ||
      (c.arcs === bestCost.arcs && c.crossings === bestCost.crossings && c.span < bestCost.span)
    ) {
      best = perm;
      bestCost = c;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Livelli degli archi                                                 */
/* ------------------------------------------------------------------ */

/**
 * Assegna un livello (1, 2, …) a ogni arco dato come intervallo di posizioni sulla fila.
 * Gli archi più corti vengono assegnati per primi e ricevono il livello più basso
 * libero tra quelli non occupati da archi che si sovrappongono.
 */
export function arcLevels(intervals: readonly [number, number][]): number[] {
  const idx = intervals.map((_, i) => i).sort((i, j) => {
    const [a, b] = intervals[i];
    const [c, d] = intervals[j];
    return b - a - (d - c) || a - c;
  });
  const level = new Array<number>(intervals.length).fill(0);
  const placed: number[] = [];
  for (const i of idx) {
    const [a, b] = intervals[i];
    const used = new Set<number>();
    for (const j of placed) {
      const [c, d] = intervals[j];
      // Si sovrappongono se condividono una parte interna (toccarsi in un estremo non basta)
      if (a < d && c < b) used.add(level[j]);
    }
    let l = 1;
    while (used.has(l)) l++;
    level[i] = l;
    placed.push(i);
  }
  return level;
}

/* ------------------------------------------------------------------ */
/* Posizioni automatiche delle card di collegamento                   */
/* ------------------------------------------------------------------ */

/**
 * Centro della card di un collegamento senza posizione manuale.
 * I router sono ordinati per x: se tra i due estremi non c'è nessun altro router
 * la card sta a metà; altrimenti sale sopra la fila al livello calcolato.
 */
export interface LinkPlacement {
  pos: Point;
  /** Vero se il collegamento passa sopra la fila (estremi non adiacenti). */
  arc: boolean;
  /** Livello dell'arco (1 = il più basso); 0 per i collegamenti orizzontali. */
  level: number;
  /**
   * Per gli archi: ascissa alternativa al centro dello spazio libero tra due router
   * consecutivi, usata quando gli archi sono ortogonali (vedi geometry.ts).
   */
  gapX: number;
}

export function autoLinkPlacements(t: Topology): Map<Id, LinkPlacement> {
  const byX = [...t.routers].sort((p, q) => p.pos.x - q.pos.x || naturalCompare(p.name, q.name));
  const rank = new Map(byX.map((r, i) => [r.id, i] as const));
  const pos = new Map(t.routers.map((r) => [r.id, r.pos] as const));
  const out = new Map<Id, LinkPlacement>();
  const arcs: { id: Id; iv: [number, number] }[] = [];
  for (const k of t.links) {
    const ra = rank.get(k.a);
    const rb = rank.get(k.b);
    if (ra === undefined || rb === undefined || ra === rb) continue;
    const a = Math.min(ra, rb);
    const b = Math.max(ra, rb);
    if (b - a <= 1) {
      const pa = pos.get(k.a)!;
      const pb = pos.get(k.b)!;
      out.set(k.id, { pos: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }, arc: false, level: 0, gapX: (pa.x + pb.x) / 2 });
    } else arcs.push({ id: k.id, iv: [a, b] });
  }
  const levels = arcLevels(arcs.map((a) => a.iv));
  const top = Math.min(...t.routers.map((r) => r.pos.y));
  arcs.forEach((arc, i) => {
    const k = t.links.find((l) => l.id === arc.id)!;
    const pa = pos.get(k.a)!;
    const pb = pos.get(k.b)!;
    // Con archi ortogonali la card non deve stare sopra un router intermedio (le sue
    // linee verticali la attraverserebbero): si calcola il centro dello spazio tra due
    // router consecutivi più vicino al punto medio; a parità, quello più a sinistra.
    const xs = byX.slice(arc.iv[0], arc.iv[1] + 1).map((r) => r.pos.x);
    const mid = (pa.x + pb.x) / 2;
    let gapX = mid;
    let best = Infinity;
    for (let j = 0; j + 1 < xs.length; j++) {
      const c = (xs[j] + xs[j + 1]) / 2;
      if (Math.abs(c - mid) < best - 1e-6) {
        best = Math.abs(c - mid);
        gapX = c;
      }
    }
    out.set(k.id, {
      pos: { x: mid, y: top - LAYOUT.arcBase - (levels[i] - 1) * LAYOUT.arcStep },
      arc: true,
      level: levels[i],
      gapX,
    });
  });
  return out;
}

/** Solo le posizioni automatiche delle card di collegamento. */
export function autoLinkPositions(t: Topology): Map<Id, Point> {
  return new Map([...autoLinkPlacements(t)].map(([id, p]) => [id, p.pos] as const));
}

/** Numero massimo di livelli di archi con l'ordine dato. */
function maxArcLevel(order: readonly Id[], links: Topology['links']): number {
  const rank = new Map(order.map((id, i) => [id, i] as const));
  const ivs: [number, number][] = [];
  for (const k of links) {
    const a = rank.get(k.a);
    const b = rank.get(k.b);
    if (a === undefined || b === undefined) continue;
    if (Math.abs(a - b) > 1) ivs.push([Math.min(a, b), Math.max(a, b)]);
  }
  return ivs.length ? Math.max(...arcLevels(ivs)) : 0;
}

/* ------------------------------------------------------------------ */
/* Layout completo                                                     */
/* ------------------------------------------------------------------ */

export interface LayoutOptions {
  /**
   * Ordine dei router da sinistra a destra. Se omesso viene calcolato con
   * `bestRouterOrder` (Riordina layout) partendo dall'ordine canonico.
   */
  order?: Id[];
}

/** Larghezza dello slot di una LAN: la card o la fila dei suoi PC, più lo spazio tra card. */
function lanSlotWidth(pcCount: number): number {
  return Math.max(SIZE.lanCard.w, pcCount * LAYOUT.pcSpacing) + LAYOUT.lanGap;
}

/**
 * Ridispone tutti gli elementi senza cambiare la topologia né i nomi.
 * Modifica `t` in place: posizioni di router, LAN e PC; le card di collegamento
 * tornano in posizione automatica. Le LAN senza router e i PC senza LAN vengono
 * messi in coda a destra.
 */
export function autoLayout(t: Topology, options: LayoutOptions = {}): void {
  const canonical = sortedRouters(t);
  const ids = canonical.map((r) => r.id);
  let order = options.order;
  if (!order) {
    const index = new Map(ids.map((id, i) => [id, i] as const));
    const edges: Edge[] = [];
    for (const k of t.links) {
      const a = index.get(k.a);
      const b = index.get(k.b);
      if (a !== undefined && b !== undefined && a !== b) edges.push([a, b]);
    }
    order = bestRouterOrder(ids.length, edges).map((i) => ids[i]);
  }

  const levels = maxArcLevel(order, t.links);
  const routerY = LAYOUT.top + (levels > 0 ? LAYOUT.arcBase + (levels - 1) * LAYOUT.arcStep : 0) + SIZE.router.h / 2;
  const lanTop = routerY + LAYOUT.routerToLanTop;
  const lanCenterY = lanTop + SIZE.lanCard.h / 2;
  const pcY = lanTop + SIZE.lanCard.h + LAYOUT.lanToPc;

  const pcsOf = (lanId: Id) => t.pcs.filter((p) => p.lanId === lanId).sort((a, b) => naturalCompare(a.name, b.name));
  const placeLanRow = (lans: Topology['lans'], left: number): number => {
    let x = left;
    for (const lan of lans) {
      const pcs = pcsOf(lan.id);
      const w = lanSlotWidth(pcs.length);
      const cx = x + w / 2;
      lan.pos = { x: cx, y: lanCenterY };
      pcs.forEach((pc, i) => {
        pc.pos = { x: cx + (i - (pcs.length - 1) / 2) * LAYOUT.pcSpacing, y: pcY };
      });
      x += w;
    }
    return x;
  };

  let left = LAYOUT.marginX;
  let prevRouterX: number | null = null;
  for (const rid of order) {
    const router = t.routers.find((r) => r.id === rid)!;
    const lans = t.lans.filter((l) => l.routerId === rid).sort((a, b) => naturalCompare(a.name, b.name));
    const width = lans.reduce((s, l) => s + lanSlotWidth(pcsOf(l.id).length), 0) || SIZE.lanCard.w + LAYOUT.lanGap;
    let cx = left + width / 2;
    // Garantisce lo spazio per la card di collegamento tra router vicini
    if (prevRouterX !== null && cx - prevRouterX < LAYOUT.minRouterGap) {
      const shift = LAYOUT.minRouterGap - (cx - prevRouterX);
      left += shift;
      cx += shift;
    }
    placeLanRow(lans, left);
    router.pos = { x: cx, y: routerY };
    prevRouterX = cx;
    left += width + LAYOUT.groupGap;
  }

  // Elementi non collegati: in coda a destra
  const orphans = t.lans.filter((l) => !l.routerId || !t.routers.some((r) => r.id === l.routerId));
  if (orphans.length) left = placeLanRow(orphans.sort((a, b) => naturalCompare(a.name, b.name)), left) + LAYOUT.groupGap;
  const loosePcs = t.pcs.filter((p) => !p.lanId || !t.lans.some((l) => l.id === p.lanId));
  loosePcs.forEach((pc, i) => (pc.pos = { x: left + i * LAYOUT.pcSpacing, y: pcY }));

  for (const k of t.links) k.pos = null;
}

/** Aggancio di un punto alla griglia. */
export function snapPoint(p: Point, step = SIZE.grid): Point {
  return { x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step };
}
