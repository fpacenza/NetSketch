/**
 * Operazioni di editing manuale sulla topologia.
 * Sono funzioni pure rispetto all'interfaccia: modificano la topologia ricevuta
 * (l'editor lavora su una copia e registra lo snapshot per l'annullamento).
 */
import { assignAutoInterfaces } from './interfaces';
import { newId, type ElementRef, type Id, type Point, type Topology } from './model';

const AREA_PALETTE = ['#16a34a', '#dc2626', '#d97706', '#7c3aed', '#0284c7', '#db2777', '#4d7c0f'];

/** Primo numero libero per il prefisso dato tra i nomi esistenti (es. R3 se esistono R1, R2). */
function nextNumber(names: string[], prefix: string): number {
  let max = 0;
  for (const n of names) {
    if (!n.startsWith(prefix)) continue;
    const rest = n.slice(prefix.length);
    if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
  }
  return max + 1;
}

/** Area «naturale» di un router: quella che già contiene le sue LAN, se è una sola. */
export function routerArea(t: Topology, routerId: Id): Id | null {
  const areas = new Set(t.lans.filter((l) => l.routerId === routerId && l.areaId).map((l) => l.areaId!));
  return areas.size === 1 ? [...areas][0] : null;
}

export function addRouter(t: Topology, pos: Point): Id {
  const id = newId(t, 'r');
  t.routers.push({ id, name: `${t.naming.routerPrefix}${nextNumber(t.routers.map((r) => r.name), t.naming.routerPrefix)}`, pos });
  return id;
}

export function nextDomainName(t: Topology): string {
  return `${t.naming.bdPrefix}${nextNumber([...t.lans, ...t.links].map((e) => e.name), t.naming.bdPrefix)}`;
}

export function addLan(t: Topology, pos: Point, routerId: Id | null = null, minIP = 10): Id {
  const id = newId(t, 'l');
  t.lans.push({
    id,
    name: nextDomainName(t),
    minIP,
    routerId,
    routerIface: { value: '', auto: true },
    areaId: routerId ? routerArea(t, routerId) : null,
    pos,
  });
  assignAutoInterfaces(t);
  return id;
}

export function addPc(t: Topology, pos: Point, lanId: Id | null = null): Id {
  const id = newId(t, 'p');
  t.pcs.push({
    id,
    name: `${t.naming.pcPrefix}${nextNumber(t.pcs.map((p) => p.name), t.naming.pcPrefix)}`,
    lanId,
    iface: { value: `${t.naming.ifPc}0`, auto: true },
    pos,
  });
  return id;
}

export function addLink(t: Topology, a: Id, b: Id): Id {
  const id = newId(t, 'k');
  t.links.push({ id, name: nextDomainName(t), a, b, ifaceA: { value: '', auto: true }, ifaceB: { value: '', auto: true }, pos: null });
  assignAutoInterfaces(t);
  return id;
}

export function addArea(t: Topology, name?: string, color?: string): Id {
  const id = newId(t, 'a');
  const n = t.areas.length;
  t.areas.push({ id, name: name ?? `AREA${n + 1}`, color: color ?? AREA_PALETTE[n % AREA_PALETTE.length] });
  return id;
}

export type ConnectResult = { ok: true; message?: string } | { ok: false; message: string };

/**
 * Collega due elementi trascinando dall'uno all'altro:
 * router–router → nuovo dominio di collegamento; router–LAN → la LAN passa al router;
 * LAN–PC → il PC passa alla LAN. Gli altri abbinamenti non sono ammessi.
 */
export function connect(t: Topology, from: ElementRef, to: ElementRef): ConnectResult {
  const pair = [from, to].sort((x, y) => x.kind.localeCompare(y.kind));
  const kinds = `${pair[0].kind}-${pair[1].kind}`;
  if (from.id === to.id) return { ok: false, message: 'Non si può collegare un elemento con sé stesso.' };
  switch (kinds) {
    case 'router-router': {
      const exists = t.links.some((k) => (k.a === from.id && k.b === to.id) || (k.a === to.id && k.b === from.id));
      if (exists) return { ok: false, message: 'Questi due router sono già collegati.' };
      addLink(t, from.id, to.id);
      return { ok: true };
    }
    case 'lan-router': {
      const lan = t.lans.find((l) => l.id === pair[0].id)!;
      const routerId = pair[1].id;
      if (lan.routerId === routerId) return { ok: false, message: 'La LAN è già collegata a questo router.' };
      lan.routerId = routerId;
      lan.routerIface = { value: '', auto: true };
      lan.areaId = routerArea(t, routerId);
      assignAutoInterfaces(t);
      return { ok: true };
    }
    case 'lan-pc': {
      const pc = t.pcs.find((p) => p.id === pair[1].id)!;
      pc.lanId = pair[0].id;
      return { ok: true };
    }
    default:
      return {
        ok: false,
        message: 'Collegamento non ammesso: si collegano router con router, router con LAN e LAN con PC.',
      };
  }
}

/** Scollega una LAN dal suo router o un PC dalla sua LAN (eliminazione di un cavo). */
export function disconnect(t: Topology, kind: 'lan' | 'pc', id: Id): void {
  if (kind === 'lan') {
    const lan = t.lans.find((l) => l.id === id);
    if (lan) lan.routerId = null;
  } else {
    const pc = t.pcs.find((p) => p.id === id);
    if (pc) pc.lanId = null;
  }
  assignAutoInterfaces(t);
}

/**
 * Elimina gli elementi indicati.
 * - router: spariscono i suoi collegamenti; le sue LAN restano, scollegate;
 * - LAN: spariscono anche i suoi PC;
 * - area: le sue LAN tornano nell'area implicita del router.
 */
export function deleteElements(t: Topology, refs: ElementRef[]): void {
  const del = (kind: ElementRef['kind']) => new Set(refs.filter((r) => r.kind === kind).map((r) => r.id));
  const routers = del('router');
  const lans = del('lan');
  const links = del('link');
  const pcs = del('pc');
  const areas = del('area');
  t.routers = t.routers.filter((r) => !routers.has(r.id));
  t.links = t.links.filter((k) => !links.has(k.id) && !routers.has(k.a) && !routers.has(k.b));
  for (const l of t.lans) {
    if (l.routerId && routers.has(l.routerId)) l.routerId = null;
    if (l.areaId && areas.has(l.areaId)) l.areaId = null;
  }
  t.lans = t.lans.filter((l) => !lans.has(l.id));
  t.pcs = t.pcs.filter((p) => !pcs.has(p.id) && !(p.lanId && lans.has(p.lanId)));
  t.areas = t.areas.filter((a) => !areas.has(a.id));
  assignAutoInterfaces(t);
}

/**
 * Elementi che si muovono insieme quando si trascina `ref`:
 * una LAN porta con sé i suoi PC, un'area tutte le sue LAN e i loro PC.
 */
export function dragGroup(t: Topology, refs: ElementRef[]): ElementRef[] {
  const out = new Map<string, ElementRef>();
  const add = (r: ElementRef) => out.set(`${r.kind}:${r.id}`, r);
  for (const ref of refs) {
    if (ref.kind === 'area') {
      for (const l of t.lans.filter((x) => x.areaId === ref.id)) {
        add({ kind: 'lan', id: l.id });
        for (const p of t.pcs.filter((x) => x.lanId === l.id)) add({ kind: 'pc', id: p.id });
      }
    } else {
      add(ref);
      if (ref.kind === 'lan') for (const p of t.pcs.filter((x) => x.lanId === ref.id)) add({ kind: 'pc', id: p.id });
    }
  }
  return [...out.values()];
}

/** Posizione corrente di un elemento (per i collegamenti serve la posizione automatica). */
export function positionOf(t: Topology, ref: ElementRef, autoLinkPos?: Map<Id, Point>): Point | null {
  switch (ref.kind) {
    case 'router':
      return t.routers.find((e) => e.id === ref.id)?.pos ?? null;
    case 'lan':
      return t.lans.find((e) => e.id === ref.id)?.pos ?? null;
    case 'pc':
      return t.pcs.find((e) => e.id === ref.id)?.pos ?? null;
    case 'link': {
      const k = t.links.find((e) => e.id === ref.id);
      return k ? (k.pos ?? autoLinkPos?.get(k.id) ?? null) : null;
    }
    default:
      return null;
  }
}

/** Imposta la posizione assoluta di un elemento. */
export function setPosition(t: Topology, ref: ElementRef, p: Point): void {
  const target =
    ref.kind === 'router'
      ? t.routers.find((e) => e.id === ref.id)
      : ref.kind === 'lan'
        ? t.lans.find((e) => e.id === ref.id)
        : ref.kind === 'pc'
          ? t.pcs.find((e) => e.id === ref.id)
          : ref.kind === 'link'
            ? t.links.find((e) => e.id === ref.id)
            : undefined;
  if (target) target.pos = { x: p.x, y: p.y };
}
