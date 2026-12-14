/**
 * Rinumerazione automatica di domini di broadcast e PC (facoltativa, dopo aggiunte
 * o eliminazioni). L'ordine segue la disposizione sul canvas:
 *  - LAN: per router da sinistra a destra, poi per posizione orizzontale;
 *  - collegamenti: prima quelli tra router vicini sulla fila, poi da sinistra;
 *  - PC: per LAN (nell'ordine appena calcolato), poi da sinistra.
 * Dopo la rinumerazione vengono ricalcolati i nomi automatici delle interfacce.
 */
import { assignAutoInterfaces } from './interfaces';
import { naturalCompare, type Topology } from './model';

export function renumber(t: Topology): void {
  const { bdPrefix, pcPrefix } = t.naming;
  const routersByX = [...t.routers].sort((a, b) => a.pos.x - b.pos.x || naturalCompare(a.name, b.name));
  const rank = new Map(routersByX.map((r, i) => [r.id, i] as const));
  const big = routersByX.length + 1;

  const lans = [...t.lans].sort((a, b) => {
    const ra = a.routerId !== null && rank.has(a.routerId) ? rank.get(a.routerId)! : big;
    const rb = b.routerId !== null && rank.has(b.routerId) ? rank.get(b.routerId)! : big;
    return ra - rb || a.pos.x - b.pos.x || naturalCompare(a.name, b.name);
  });
  const links = [...t.links].sort((a, b) => {
    const sa = Math.abs((rank.get(a.a) ?? big) - (rank.get(a.b) ?? big));
    const sb = Math.abs((rank.get(b.a) ?? big) - (rank.get(b.b) ?? big));
    const la = Math.min(rank.get(a.a) ?? big, rank.get(a.b) ?? big);
    const lb = Math.min(rank.get(b.a) ?? big, rank.get(b.b) ?? big);
    return sa - sb || la - lb || naturalCompare(a.name, b.name);
  });
  let n = 1;
  for (const l of lans) l.name = `${bdPrefix}${n++}`;
  for (const k of links) k.name = `${bdPrefix}${n++}`;

  const lanOrder = new Map(lans.map((l, i) => [l.id, i] as const));
  const pcs = [...t.pcs].sort((a, b) => {
    const la = a.lanId !== null && lanOrder.has(a.lanId) ? lanOrder.get(a.lanId)! : lans.length;
    const lb = b.lanId !== null && lanOrder.has(b.lanId) ? lanOrder.get(b.lanId)! : lans.length;
    return la - lb || a.pos.x - b.pos.x || naturalCompare(a.name, b.name);
  });
  pcs.forEach((pc, i) => (pc.name = `${pcPrefix}${i + 1}`));
  assignAutoInterfaces(t);
}

/**
 * Applica nuovi prefissi di nome: i nomi che seguono il vecchio schema
 * (vecchio prefisso + numero) vengono convertiti, quelli personalizzati restano.
 */
export function applyNaming(t: Topology, next: Topology['naming']): void {
  const old = t.naming;
  const swap = (name: string, from: string, to: string) => {
    if (from === to || !name.startsWith(from)) return name;
    const rest = name.slice(from.length);
    return /^\d+$/.test(rest) ? to + rest : name;
  };
  for (const r of t.routers) r.name = swap(r.name, old.routerPrefix, next.routerPrefix);
  for (const l of t.lans) l.name = swap(l.name, old.bdPrefix, next.bdPrefix);
  for (const k of t.links) k.name = swap(k.name, old.bdPrefix, next.bdPrefix);
  for (const p of t.pcs) p.name = swap(p.name, old.pcPrefix, next.pcPrefix);
  t.naming = { ...next };
  assignAutoInterfaces(t);
}
