/**
 * Assegnazione automatica dei nomi delle interfacce.
 *
 * - LAN di un router: ordinate per nome del dominio (BD1, BD2…) → G0/0, G0/1, …
 * - collegamenti di un router: ordinati per nome del dominio → G1/0, G1/1, …
 * - PC: sempre Fa0 (una sola scheda di rete).
 *
 * Solo i nomi con `auto: true` vengono riscritti; quelli modificati a mano restano.
 * La numerazione dipende quindi da quante LAN e quanti collegamenti ha davvero ciascun router.
 */
import { naturalCompare, type Topology } from './model';

export function assignAutoInterfaces(t: Topology): void {
  const { ifLan, ifLink, ifPc } = t.naming;
  for (const r of t.routers) {
    const lans = t.lans.filter((l) => l.routerId === r.id).sort((x, y) => naturalCompare(x.name, y.name));
    lans.forEach((lan, i) => {
      if (lan.routerIface.auto) lan.routerIface.value = `${ifLan}${i}`;
    });
    const links = t.links
      .filter((k) => k.a === r.id || k.b === r.id)
      .sort((x, y) => naturalCompare(x.name, y.name) || naturalCompare(x.id, y.id));
    links.forEach((k, i) => {
      if (k.a === r.id && k.ifaceA.auto) k.ifaceA.value = `${ifLink}${i}`;
      if (k.b === r.id && k.ifaceB.auto) k.ifaceB.value = `${ifLink}${i}`;
    });
  }
  for (const pc of t.pcs) if (pc.iface.auto) pc.iface.value = `${ifPc}0`;
}

/** Interfacce di un router con il dominio collegato, nell'ordine di visualizzazione. */
export function routerInterfaces(t: Topology, routerId: string): { iface: string; domain: string; kind: 'lan' | 'link'; id: string }[] {
  const out: { iface: string; domain: string; kind: 'lan' | 'link'; id: string }[] = [];
  for (const l of t.lans) if (l.routerId === routerId) out.push({ iface: l.routerIface.value, domain: l.name, kind: 'lan', id: l.id });
  for (const k of t.links) {
    if (k.a === routerId) out.push({ iface: k.ifaceA.value, domain: k.name, kind: 'link', id: k.id });
    if (k.b === routerId) out.push({ iface: k.ifaceB.value, domain: k.name, kind: 'link', id: k.id });
  }
  return out.sort((x, y) => naturalCompare(x.iface, y.iface));
}
