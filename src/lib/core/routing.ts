/**
 * Tabelle di instradamento con rotte accorpate.
 *
 * Per ogni router R:
 *  - rotte connesse (C): le sue LAN e i suoi collegamenti /30;
 *  - rotte statiche (S): la supernet di ogni area degli altri router e ogni /30
 *    non direttamente connessa a R.
 *
 * Il next hop è il primo salto del cammino minimo (numero di salti) sul grafo
 * dei router. Tra cammini equivalenti vale la regola di `bfs` (graph.ts): vince
 * il cammino lessicograficamente minimo nell'ordine dei router R1, R2, …
 * Per una /30 lontana si punta all'estremo più vicino; a parità di distanza,
 * all'estremo con numero di router più basso.
 */
import type { Allocation } from './allocation';
import { bfs, firstHop, type Edge } from './graph';
import { formatIp, formatMask, type Cidr } from './ip';
import { sortedRouters, type Id, type Topology } from './model';

export interface Route {
  type: 'C' | 'S';
  destination: Cidr;
  /** Nome del dominio o dell'area di destinazione (es. "BD3", "GREEN"). */
  label: string;
  /** Indirizzo IP del next hop; null per le reti connesse. */
  nextHop: number | null;
  nextHopRouterId: Id | null;
  /** Interfaccia di uscita di R. */
  iface: string;
  /** Numero di salti fino alla rete (0 per le connesse). */
  hops: number;
}

export interface RoutingTable {
  routerId: Id;
  routerName: string;
  routes: Route[];
  /** Destinazioni non raggiungibili (grafo non connesso o aree non accorpabili). */
  unreachable: string[];
}

/** Grafo dei router con indici nell'ordine canonico. */
export function routerGraph(t: Topology): { ids: Id[]; edges: Edge[]; linkByPair: Map<string, Id> } {
  const ids = sortedRouters(t).map((r) => r.id);
  const index = new Map(ids.map((id, i) => [id, i] as const));
  const edges: Edge[] = [];
  const linkByPair = new Map<string, Id>();
  for (const k of t.links) {
    const a = index.get(k.a);
    const b = index.get(k.b);
    if (a === undefined || b === undefined || a === b) continue;
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    // Se esistono collegamenti doppi tra la stessa coppia, si usa il primo (segnalato dalla validazione)
    if (!linkByPair.has(key)) {
      linkByPair.set(key, k.id);
      edges.push([Math.min(a, b), Math.max(a, b)]);
    }
  }
  return { ids, edges, linkByPair };
}

export function routingTables(t: Topology, alloc: Allocation): RoutingTable[] {
  const { ids, edges, linkByPair } = routerGraph(t);
  const index = new Map(ids.map((id, i) => [id, i] as const));
  const n = ids.length;
  const routerName = new Map(t.routers.map((r) => [r.id, r.name] as const));
  const linkById = new Map(t.links.map((k) => [k.id, k] as const));
  const linkAlloc = new Map(alloc.links.map((l) => [l.linkId, l] as const));
  const lanById = new Map(t.lans.map((l) => [l.id, l] as const));

  /** IP del vicino e interfaccia locale sul collegamento diretto tra due router. */
  const hopInfo = (from: number, to: number): { ip: number; iface: string } | null => {
    const id = linkByPair.get(`${Math.min(from, to)}-${Math.max(from, to)}`);
    if (!id) return null;
    const k = linkById.get(id)!;
    const la = linkAlloc.get(id);
    if (!la) return null;
    const fromId = ids[from];
    const toId = ids[to];
    const ip = la.firstRouterId === toId ? la.firstIp : la.secondIp;
    const iface = k.a === fromId ? k.ifaceA.value : k.ifaceB.value;
    return { ip, iface };
  };

  const tables: RoutingTable[] = [];
  for (let r = 0; r < n; r++) {
    const rid = ids[r];
    const tree = bfs(n, edges, r);
    const routes: Route[] = [];
    const unreachable: string[] = [];

    // Reti direttamente connesse: LAN del router
    for (const la of alloc.lans) {
      const lan = lanById.get(la.lanId)!;
      if (lan.routerId !== rid) continue;
      routes.push({
        type: 'C',
        destination: { network: la.network, prefix: la.prefix },
        label: la.name,
        nextHop: null,
        nextHopRouterId: null,
        iface: lan.routerIface.value,
        hops: 0,
      });
    }
    // Reti direttamente connesse: collegamenti del router
    for (const la of alloc.links) {
      const k = linkById.get(la.linkId)!;
      if (k.a !== rid && k.b !== rid) continue;
      routes.push({
        type: 'C',
        destination: { network: la.network, prefix: 30 },
        label: la.name,
        nextHop: null,
        nextHopRouterId: null,
        iface: k.a === rid ? k.ifaceA.value : k.ifaceB.value,
        hops: 0,
      });
    }

    const pushStatic = (dest: Cidr, label: string, target: number) => {
      const hop = firstHop(tree, r, target);
      const info = hop >= 0 ? hopInfo(r, hop) : null;
      if (!info) {
        unreachable.push(label);
        return;
      }
      routes.push({
        type: 'S',
        destination: dest,
        label,
        nextHop: info.ip,
        nextHopRouterId: ids[hop],
        iface: info.iface,
        hops: tree.dist[target],
      });
    };

    // Supernet delle aree degli altri router
    for (const area of alloc.areas) {
      if (area.routerIds.includes(rid) && area.routerId === rid) continue;
      if (area.routerId === null) {
        // Area con LAN di router diversi: non accorpabile, nessuna rotta unica possibile
        if (!area.routerIds.includes(rid)) unreachable.push(`${area.name} (area non accorpabile)`);
        continue;
      }
      const target = index.get(area.routerId);
      if (target === undefined) continue;
      pushStatic(area.supernet, area.name, target);
    }

    // Collegamenti /30 non direttamente connessi
    for (const la of alloc.links) {
      const k = linkById.get(la.linkId)!;
      if (k.a === rid || k.b === rid) continue;
      const ia = index.get(k.a)!;
      const ib = index.get(k.b)!;
      const da = tree.dist[ia];
      const db = tree.dist[ib];
      const target = da < db || (da === db && ia < ib) ? ia : ib;
      pushStatic({ network: la.network, prefix: 30 }, la.name, target);
    }

    // Ordine di presentazione: prima le connesse, poi le statiche per indirizzo
    routes.sort((x, y) => (x.type === y.type ? x.destination.network - y.destination.network : x.type === 'C' ? -1 : 1));
    tables.push({ routerId: rid, routerName: routerName.get(rid) ?? rid, routes, unreachable });
  }
  return tables;
}

/** Riga di tabella in formato testo (per debug e test). */
export function formatRoute(route: Route): string {
  const dest = `${formatIp(route.destination.network)} ${formatMask(route.destination.prefix)}`;
  return route.type === 'C'
    ? `C ${dest} connessa ${route.iface}`
    : `S ${dest} via ${formatIp(route.nextHop!)} ${route.iface}`;
}
