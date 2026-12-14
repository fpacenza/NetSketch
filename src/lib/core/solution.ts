/**
 * Soluzione completa dell'esercizio, pronta per la vista docente e per le esportazioni.
 * Tutti i valori sono già formattati come stringhe (indirizzi puntati, maschere decimali).
 */
import { allocate, shortageMessage, type Allocation } from './allocation';
import { blockSize, formatCidr, formatIp, formatMask } from './ip';
import { naturalCompare, sortedRouters, type Topology } from './model';
import { routingTables, type RoutingTable } from './routing';

export interface DomainRow {
  kind: 'lan' | 'link';
  id: string;
  name: string;
  /** Area (o router, per l'area implicita) / routers del collegamento. */
  owner: string;
  minIP: number;
  hostBits: number;
  prefix: number;
  mask: string;
  size: number;
  usable: number;
  network: string;
  firstHost: string;
  lastHost: string;
  broadcast: string;
}

export interface SupernetRow {
  key: string;
  name: string;
  router: string;
  color: string | null;
  cidr: string;
  network: string;
  prefix: number;
  mask: string;
  size: number;
  used: number;
  lans: string[];
  aggregatable: boolean;
}

export interface InterfaceRow {
  router: string;
  routerId: string;
  iface: string;
  domain: string;
  ip: string;
  prefix: number;
  mask: string;
}

export interface PcRow {
  pc: string;
  pcId: string;
  lan: string;
  iface: string;
  ip: string;
  prefix: number;
  mask: string;
  gateway: string;
  /** Falso se la LAN non ha abbastanza indirizzi per il PC. */
  ok: boolean;
}

export interface RouteRow {
  type: 'C' | 'S';
  destination: string;
  prefix: number;
  mask: string;
  label: string;
  nextHop: string;
  iface: string;
  hops: number;
}

export interface RouterTableView {
  routerId: string;
  router: string;
  routes: RouteRow[];
  unreachable: string[];
}

export interface Solution {
  allocation: Allocation;
  start: string | null;
  domains: DomainRow[];
  supernets: SupernetRow[];
  interfaces: InterfaceRow[];
  pcs: PcRow[];
  routing: RouterTableView[];
  covering: { cidr: string; mask: string; size: number } | null;
  fits: boolean;
  shortage: string | null;
  /** Descrizione della strategia, mostrata nella vista docente e nel feedback Moodle. */
  strategy: string;
}

export const STRATEGY_TEXT =
  'Ogni LAN riceve il più piccolo blocco 2^k con 2^k − 2 ≥ minIP. ' +
  'Le aree sono allocate in ordine di supernet decrescente, ciascuna allineata alla propria dimensione; ' +
  "all'interno di ogni area le LAN sono ordinate per dimensione decrescente. " +
  "I collegamenti /30 seguono la fine dell'ultima supernet. " +
  "Nei collegamenti il router con numero più basso riceve il primo indirizzo; l'interfaccia LAN di un router usa il primo host. " +
  'Il next hop segue il cammino minimo in salti; tra cammini equivalenti si sceglie quello che passa per i router di numero più basso.';

export function computeSolution(t: Topology, alloc: Allocation = allocate(t)): Solution {
  const routerName = new Map(t.routers.map((r) => [r.id, r.name] as const));
  const lanById = new Map(t.lans.map((l) => [l.id, l] as const));
  const linkById = new Map(t.links.map((k) => [k.id, k] as const));
  const areaName = new Map(alloc.areas.map((a) => [a.key, a.name] as const));

  const domains: DomainRow[] = [];
  for (const la of alloc.lans) {
    domains.push({
      kind: 'lan',
      id: la.lanId,
      name: la.name,
      owner: areaName.get(la.areaKey) ?? '',
      minIP: la.minIP,
      hostBits: la.hostBits,
      prefix: la.prefix,
      mask: formatMask(la.prefix),
      size: la.size,
      usable: la.usable,
      network: formatIp(la.network),
      firstHost: formatIp(la.firstHost),
      lastHost: formatIp(la.lastHost),
      broadcast: formatIp(la.broadcast),
    });
  }
  for (const la of alloc.links) {
    domains.push({
      kind: 'link',
      id: la.linkId,
      name: la.name,
      owner: `${routerName.get(la.firstRouterId)}–${routerName.get(la.secondRouterId)}`,
      minIP: 2,
      hostBits: 2,
      prefix: 30,
      mask: formatMask(30),
      size: 4,
      usable: 2,
      network: formatIp(la.network),
      firstHost: formatIp(la.firstIp),
      lastHost: formatIp(la.secondIp),
      broadcast: formatIp(la.broadcast),
    });
  }

  const supernets: SupernetRow[] = alloc.areas.map((a) => ({
    key: a.key,
    name: a.name,
    router: a.routerIds.map((id) => routerName.get(id)).join(', '),
    color: a.color,
    cidr: formatCidr(a.supernet),
    network: formatIp(a.supernet.network),
    prefix: a.supernet.prefix,
    mask: formatMask(a.supernet.prefix),
    size: blockSize(a.supernet.prefix),
    used: a.used,
    lans: a.lanIds.map((id) => lanById.get(id)?.name ?? id),
    aggregatable: a.routerId !== null,
  }));

  // Indirizzi delle interfacce dei router
  const interfaces: InterfaceRow[] = [];
  for (const r of sortedRouters(t)) {
    const rows: InterfaceRow[] = [];
    for (const la of alloc.lans) {
      const lan = lanById.get(la.lanId)!;
      if (lan.routerId !== r.id) continue;
      rows.push({ router: r.name, routerId: r.id, iface: lan.routerIface.value, domain: la.name, ip: formatIp(la.firstHost), prefix: la.prefix, mask: formatMask(la.prefix) });
    }
    for (const la of alloc.links) {
      const k = linkById.get(la.linkId)!;
      if (k.a !== r.id && k.b !== r.id) continue;
      const ip = la.firstRouterId === r.id ? la.firstIp : la.secondIp;
      rows.push({ router: r.name, routerId: r.id, iface: k.a === r.id ? k.ifaceA.value : k.ifaceB.value, domain: la.name, ip: formatIp(ip), prefix: 30, mask: formatMask(30) });
    }
    rows.sort((x, y) => naturalCompare(x.iface, y.iface));
    interfaces.push(...rows);
  }

  // Esempio di indirizzamento dei PC: host successivi al gateway, in ordine di nome
  const pcs: PcRow[] = [];
  const pcsByLan = new Map<string, typeof t.pcs>();
  for (const pc of t.pcs) {
    if (!pc.lanId) continue;
    if (!pcsByLan.has(pc.lanId)) pcsByLan.set(pc.lanId, []);
    pcsByLan.get(pc.lanId)!.push(pc);
  }
  const lanOrder = [...alloc.lans].sort((x, y) => naturalCompare(x.name, y.name));
  for (const la of lanOrder) {
    const list = (pcsByLan.get(la.lanId) ?? []).sort((x, y) => naturalCompare(x.name, y.name));
    list.forEach((pc, i) => {
      const ip = la.firstHost + 1 + i;
      pcs.push({
        pc: pc.name,
        pcId: pc.id,
        lan: la.name,
        iface: pc.iface.value,
        ip: formatIp(ip),
        prefix: la.prefix,
        mask: formatMask(la.prefix),
        gateway: formatIp(la.firstHost),
        ok: ip <= la.lastHost,
      });
    });
  }
  pcs.sort((x, y) => naturalCompare(x.pc, y.pc));

  const tables: RoutingTable[] = routingTables(t, alloc);
  const routing: RouterTableView[] = tables.map((tb) => ({
    routerId: tb.routerId,
    router: tb.routerName,
    unreachable: tb.unreachable,
    routes: tb.routes.map((r) => ({
      type: r.type,
      destination: formatIp(r.destination.network),
      prefix: r.destination.prefix,
      mask: formatMask(r.destination.prefix),
      label: r.label,
      nextHop: r.nextHop === null ? 'connessa' : formatIp(r.nextHop),
      iface: r.iface,
      hops: r.hops,
    })),
  }));

  return {
    allocation: alloc,
    start: alloc.start ? formatCidr(alloc.start) : null,
    domains,
    supernets,
    interfaces,
    pcs,
    routing,
    covering: alloc.covering
      ? { cidr: formatCidr(alloc.covering), mask: formatMask(alloc.covering.prefix), size: blockSize(alloc.covering.prefix) }
      : null,
    fits: alloc.fits,
    shortage: shortageMessage(alloc),
    strategy: STRATEGY_TEXT,
  };
}
