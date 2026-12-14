/**
 * Validazione della topologia (in tempo reale, anche durante l'editing manuale).
 * Ogni problema indica gli elementi coinvolti, che l'editor evidenzia sul canvas.
 * Gli errori non bloccano l'editing: la soluzione viene calcolata per la parte valida.
 */
import type { Allocation } from './allocation';
import { shortageMessage } from './allocation';
import { components } from './graph';
import { naturalCompare, type ElementRef, type Topology } from './model';
import { routerGraph } from './routing';

export type Severity = 'error' | 'warning';

export interface Issue {
  severity: Severity;
  code: string;
  message: string;
  refs: ElementRef[];
}

export function validateTopology(t: Topology, alloc: Allocation): Issue[] {
  const issues: Issue[] = [];
  const err = (code: string, message: string, refs: ElementRef[] = []) => issues.push({ severity: 'error', code, message, refs });
  const warn = (code: string, message: string, refs: ElementRef[] = []) => issues.push({ severity: 'warning', code, message, refs });
  const routerIds = new Set(t.routers.map((r) => r.id));
  const lanIds = new Set(t.lans.map((l) => l.id));
  const routerName = new Map(t.routers.map((r) => [r.id, r.name] as const));

  if (alloc.startError) err('start-network', `Rete di partenza non valida: ${alloc.startError}`);
  if (t.routers.length === 0) err('no-routers', 'La topologia non contiene router.');

  // LAN
  for (const lan of t.lans) {
    const ref: ElementRef = { kind: 'lan', id: lan.id };
    if (!lan.routerId || !routerIds.has(lan.routerId)) err('lan-no-router', `${lan.name} non è collegata a nessun router.`, [ref]);
    if (!Number.isInteger(lan.minIP) || lan.minIP < 1) err('lan-minip', `${lan.name}: minIP deve essere un intero positivo.`, [ref]);
  }
  // PC
  for (const pc of t.pcs) {
    if (!pc.lanId || !lanIds.has(pc.lanId)) err('pc-no-lan', `${pc.name} non è collegato a nessun dominio LAN.`, [{ kind: 'pc', id: pc.id }]);
  }
  // Router senza LAN
  for (const r of t.routers) {
    if (!t.lans.some((l) => l.routerId === r.id)) warn('router-no-lan', `${r.name} non ha domini LAN.`, [{ kind: 'router', id: r.id }]);
  }
  // Collegamenti
  const seenPairs = new Map<string, string>();
  for (const k of t.links) {
    const ref: ElementRef = { kind: 'link', id: k.id };
    if (!routerIds.has(k.a) || !routerIds.has(k.b)) {
      err('link-broken', `${k.name} non collega due router esistenti.`, [ref]);
      continue;
    }
    if (k.a === k.b) err('link-self', `${k.name} collega un router con sé stesso.`, [ref]);
    const key = [k.a, k.b].sort().join('|');
    if (seenPairs.has(key))
      warn('link-duplicate', `${k.name} duplica il collegamento ${seenPairs.get(key)} tra ${routerName.get(k.a)} e ${routerName.get(k.b)}.`, [ref]);
    else seenPairs.set(key, k.name);
  }

  // Connessione del grafo dei router
  const { ids, edges } = routerGraph(t);
  if (ids.length > 1) {
    const comps = components(ids.length, edges);
    if (comps.length > 1) {
      // La componente più grande è considerata «principale»; le altre sono irraggiungibili
      const main = [...comps].sort((a, b) => b.length - a.length || a[0] - b[0])[0];
      for (const c of comps) {
        if (c === main) continue;
        const names = c.map((i) => routerName.get(ids[i])).join(', ');
        err(
          'graph-disconnected',
          `${names} ${c.length > 1 ? 'non sono raggiungibili' : 'non è raggiungibile'} dagli altri router: aggiungi un collegamento.`,
          c.map((i) => ({ kind: 'router', id: ids[i] })),
        );
      }
    }
  }

  // Aree
  for (const area of t.areas) {
    const lans = t.lans.filter((l) => l.areaId === area.id);
    const ref: ElementRef = { kind: 'area', id: area.id };
    if (!lans.length) {
      warn('area-empty', `L'area ${area.name} non contiene LAN.`, [ref]);
      continue;
    }
    const owners = [...new Set(lans.map((l) => l.routerId).filter((x): x is string => !!x))];
    if (owners.length > 1)
      err(
        'area-not-aggregatable',
        `Area ${area.name} non accorpabile: contiene LAN di router diversi (${owners.map((o) => routerName.get(o)).join(', ')}). ` +
          'Una supernet deve avere un unico next hop.',
        [ref, ...lans.map((l) => ({ kind: 'lan' as const, id: l.id }))],
      );
  }

  // Spazio di indirizzamento
  if (!alloc.fits && alloc.start) err('start-too-small', `Rete di partenza insufficiente. ${shortageMessage(alloc)}`);

  // Nomi duplicati
  const dupCheck = (kind: ElementRef['kind'], list: { id: string; name: string }[], label: string) => {
    const by = new Map<string, string[]>();
    for (const e of list) {
      const k = e.name.trim().toUpperCase();
      if (!by.has(k)) by.set(k, []);
      by.get(k)!.push(e.id);
    }
    for (const [name, idsDup] of by)
      if (idsDup.length > 1) warn('duplicate-name', `Nome ${label} duplicato: ${name}.`, idsDup.map((id) => ({ kind, id })));
  };
  dupCheck('router', t.routers, 'di router');
  dupCheck('lan', [...t.lans, ...t.links] as { id: string; name: string }[], 'di dominio');
  dupCheck('pc', t.pcs, 'di PC');
  dupCheck('area', t.areas, "d'area");

  // Interfacce duplicate sullo stesso router
  for (const r of t.routers) {
    const names: { name: string; ref: ElementRef }[] = [];
    for (const l of t.lans) if (l.routerId === r.id) names.push({ name: l.routerIface.value, ref: { kind: 'lan', id: l.id } });
    for (const k of t.links) {
      if (k.a === r.id) names.push({ name: k.ifaceA.value, ref: { kind: 'link', id: k.id } });
      if (k.b === r.id) names.push({ name: k.ifaceB.value, ref: { kind: 'link', id: k.id } });
    }
    const by = new Map<string, ElementRef[]>();
    for (const n of names) {
      const key = n.name.trim().toUpperCase();
      if (!by.has(key)) by.set(key, []);
      by.get(key)!.push(n.ref);
    }
    for (const [name, refs] of by)
      if (refs.length > 1) warn('duplicate-iface', `${r.name}: interfaccia ${name} usata più volte.`, [{ kind: 'router', id: r.id }, ...refs]);
  }

  // PC in eccesso rispetto agli indirizzi della LAN
  for (const la of alloc.lans) {
    const count = t.pcs.filter((p) => p.lanId === la.lanId).length;
    if (count > la.usable - 1)
      warn('lan-too-many-pcs', `${la.name}: ${count} PC ma solo ${la.usable - 1} indirizzi liberi oltre al gateway.`, [{ kind: 'lan', id: la.lanId }]);
  }

  return issues.sort((a, b) => (a.severity === b.severity ? naturalCompare(a.message, b.message) : a.severity === 'error' ? -1 : 1));
}
