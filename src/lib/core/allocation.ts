/**
 * Allocazione VLSM e accorpamento (supernetting).
 *
 * Strategia (fissa, documentata nella vista docente):
 *  1. ogni LAN riceve il più piccolo blocco 2^k con 2^k − 2 ≥ minIP (k ≥ 2);
 *  2. le LAN di ogni area sono ordinate per blocco decrescente (a parità: nome BD) e
 *     poste una dopo l'altra: blocchi potenza di 2 in ordine decrescente risultano
 *     automaticamente allineati e contigui;
 *  3. la supernet di un'area è la più piccola potenza di 2 ≥ somma dei blocchi;
 *  4. le aree sono ordinate per supernet decrescente (a parità: ordine del router,
 *     poi nome dell'area) e allocate dall'inizio della rete di partenza, ciascuna
 *     allineata alla propria dimensione;
 *  5. i collegamenti /30 seguono, in ordine di nome, dopo la fine dell'ultima supernet.
 *
 * Le LAN senza area esplicita formano l'«area implicita» del proprio router.
 */
import {
  blockSize,
  contains,
  formatCidr,
  hostBitsForHosts,
  nextPow2,
  log2Exact,
  parseCidr,
  smallestCovering,
  type Cidr,
} from './ip';
import { naturalCompare, sortedRouters, type Id, type Topology } from './model';

export interface LanAllocation {
  lanId: Id;
  name: string;
  minIP: number;
  hostBits: number;
  prefix: number;
  /** Indirizzi totali del blocco (2^hostBits). */
  size: number;
  /** Indirizzi host utilizzabili (size − 2). */
  usable: number;
  network: number;
  firstHost: number;
  lastHost: number;
  broadcast: number;
  areaKey: string;
}

export interface AreaAllocation {
  /** id dell'area, oppure "router:<id>" per l'area implicita di un router. */
  key: string;
  areaId: Id | null;
  name: string;
  color: string | null;
  /** Router proprietario; null se le LAN appartengono a router diversi (area non accorpabile). */
  routerId: Id | null;
  routerIds: Id[];
  lanIds: Id[];
  /** Somma dei blocchi delle LAN. */
  used: number;
  supernet: Cidr;
}

export interface LinkAllocation {
  linkId: Id;
  name: string;
  network: number;
  prefix: 30;
  /** Router che riceve il primo host (quello con ordine canonico minore). */
  firstRouterId: Id;
  secondRouterId: Id;
  firstIp: number;
  secondIp: number;
  broadcast: number;
}

export interface Allocation {
  start: Cidr | null;
  startError: string | null;
  lans: LanAllocation[];
  areas: AreaAllocation[];
  links: LinkAllocation[];
  /** Ultimo indirizzo usato dal piano (incluso); null se il piano è vuoto. */
  lastUsed: number | null;
  /** Il più piccolo blocco che contiene l'intero piano di indirizzamento. */
  covering: Cidr | null;
  /** Indirizzi totali richiesti dal piano (dall'inizio della rete di partenza). */
  required: number;
  /** Vero se tutto il piano sta nella rete di partenza. */
  fits: boolean;
}

/** Blocco della LAN: 2^k indirizzi con 2^k − 2 ≥ minIP. */
export function lanBlockSize(minIP: number): number {
  return 2 ** hostBitsForHosts(Math.max(1, Math.floor(minIP)));
}

/** Dimensione della supernet che accorpa i blocchi indicati. */
export function supernetSize(blocks: readonly number[]): number {
  return nextPow2(Math.max(1, blocks.reduce((s, b) => s + b, 0)));
}

/**
 * Indirizzi richiesti da un piano descritto solo dai numeri (usato dal generatore
 * per scartare in fretta le combinazioni che non stanno nella rete di partenza).
 */
export function requiredAddresses(minIpsPerRouter: readonly (readonly number[])[], linkCount: number): number {
  const supernets = minIpsPerRouter.filter((l) => l.length > 0).map((l) => supernetSize(l.map(lanBlockSize)));
  return supernets.reduce((s, b) => s + b, 0) + 4 * linkCount;
}

export function areaKeyOf(lan: { areaId: Id | null; routerId: Id | null }): string | null {
  if (lan.areaId) return lan.areaId;
  if (lan.routerId) return `router:${lan.routerId}`;
  return null;
}

export function allocate(t: Topology): Allocation {
  const parsed = parseCidr(t.startNetwork);
  const start = parsed.ok ? parsed.value : null;
  const base = start ? start.network : 0;
  const routerOrder = new Map(sortedRouters(t).map((r, i) => [r.id, i] as const));
  const routerIds = new Set(t.routers.map((r) => r.id));
  const routerName = new Map(t.routers.map((r) => [r.id, r.name] as const));
  const areaById = new Map(t.areas.map((a) => [a.id, a] as const));

  // Raggruppa le LAN valide (con router esistente) per area
  const groups = new Map<string, typeof t.lans>();
  for (const lan of t.lans) {
    if (!lan.routerId || !routerIds.has(lan.routerId)) continue;
    const key = lan.areaId && areaById.has(lan.areaId) ? lan.areaId : `router:${lan.routerId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(lan);
  }

  type Draft = { key: string; lans: typeof t.lans; size: number; order: number; name: string };
  const drafts: Draft[] = [];
  for (const [key, lans] of groups) {
    lans.sort((x, y) => lanBlockSize(y.minIP) - lanBlockSize(x.minIP) || naturalCompare(x.name, y.name));
    const size = supernetSize(lans.map((l) => lanBlockSize(l.minIP)));
    const order = Math.min(...lans.map((l) => routerOrder.get(l.routerId!) ?? 99));
    const name = key.startsWith('router:') ? (routerName.get(key.slice(7)) ?? key) : areaById.get(key)!.name;
    drafts.push({ key, lans, size, order, name });
  }
  drafts.sort((x, y) => y.size - x.size || x.order - y.order || naturalCompare(x.name, y.name));

  const lansOut: LanAllocation[] = [];
  const areasOut: AreaAllocation[] = [];
  let cursor = base;
  for (const d of drafts) {
    // Allineamento della supernet alla propria dimensione
    const offset = (cursor - base) % d.size;
    if (offset !== 0) cursor += d.size - offset;
    const supernetStart = cursor;
    let inner = supernetStart;
    for (const lan of d.lans) {
      const size = lanBlockSize(lan.minIP);
      const hostBits = log2Exact(size);
      lansOut.push({
        lanId: lan.id,
        name: lan.name,
        minIP: lan.minIP,
        hostBits,
        prefix: 32 - hostBits,
        size,
        usable: size - 2,
        network: inner,
        firstHost: inner + 1,
        lastHost: inner + size - 2,
        broadcast: inner + size - 1,
        areaKey: d.key,
      });
      inner += size;
    }
    const owners = [...new Set(d.lans.map((l) => l.routerId!))].sort(
      (a, b) => (routerOrder.get(a) ?? 0) - (routerOrder.get(b) ?? 0),
    );
    const area = d.key.startsWith('router:') ? null : areaById.get(d.key)!;
    areasOut.push({
      key: d.key,
      areaId: area ? area.id : null,
      name: d.name,
      color: area ? area.color : null,
      routerId: owners.length === 1 ? owners[0] : null,
      routerIds: owners,
      lanIds: d.lans.map((l) => l.id),
      used: inner - supernetStart,
      supernet: { network: supernetStart, prefix: 32 - log2Exact(d.size) },
    });
    cursor = supernetStart + d.size;
  }

  // Collegamenti /30 dopo l'ultima supernet
  const linksOut: LinkAllocation[] = [];
  const validLinks = t.links
    .filter((k) => routerIds.has(k.a) && routerIds.has(k.b) && k.a !== k.b)
    .sort((x, y) => naturalCompare(x.name, y.name) || naturalCompare(x.id, y.id));
  for (const k of validLinks) {
    const [first, second] = (routerOrder.get(k.a) ?? 0) <= (routerOrder.get(k.b) ?? 0) ? [k.a, k.b] : [k.b, k.a];
    linksOut.push({
      linkId: k.id,
      name: k.name,
      network: cursor,
      prefix: 30,
      firstRouterId: first,
      secondRouterId: second,
      firstIp: cursor + 1,
      secondIp: cursor + 2,
      broadcast: cursor + 3,
    });
    cursor += 4;
  }

  const empty = cursor === base;
  const lastUsed = empty ? null : cursor - 1;
  const covering = lastUsed === null ? null : smallestCovering(base, lastUsed);
  const required = cursor - base;
  const fits = !!start && (covering === null || contains(start, covering));
  return {
    start,
    startError: parsed.ok ? null : parsed.error,
    lans: lansOut,
    areas: areasOut,
    links: linksOut,
    lastUsed,
    covering,
    required,
    fits,
  };
}

/** Descrizione testuale della mancanza di spazio, per i messaggi d'errore. */
export function shortageMessage(a: Allocation): string | null {
  if (!a.start || a.fits) return null;
  const avail = blockSize(a.start.prefix);
  const needPrefix = a.covering ? a.covering.prefix : a.start.prefix;
  return (
    `La rete di partenza ${formatCidr(a.start)} offre ${avail.toLocaleString('it-IT')} indirizzi, ` +
    `ma il piano ne richiede ${a.required.toLocaleString('it-IT')} ` +
    `(servirebbe almeno una /${needPrefix}).`
  );
}
