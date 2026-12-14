/**
 * Modello dati della topologia.
 *
 * Ogni elemento ha un `id` interno stabile, indipendente dal nome mostrato:
 * rinominare o rinumerare non rompe i riferimenti tra gli elementi.
 * Questo modulo è TypeScript puro: niente DOM, niente Tauri.
 */

export type Id = string;

export interface Point {
  x: number;
  y: number;
}

/** Nome di un'interfaccia: `auto` vale false quando l'utente l'ha modificato a mano. */
export interface IfaceName {
  value: string;
  auto: boolean;
}

export interface Router {
  id: Id;
  name: string;
  /** Centro del cilindro. */
  pos: Point;
}

/** Dominio di broadcast LAN (switch con la sua card). */
export interface LanDomain {
  id: Id;
  name: string;
  /** Indirizzi host utilizzabili richiesti. */
  minIP: number;
  /** Router a cui è collegata la LAN; null = LAN isolata (errore di validazione). */
  routerId: Id | null;
  /** Interfaccia del router verso questa LAN. */
  routerIface: IfaceName;
  /** Area (supernet) di appartenenza; null = area implicita del router. */
  areaId: Id | null;
  /** Centro della card. */
  pos: Point;
}

/** Dominio di broadcast di collegamento tra due router (/30 implicita). */
export interface RouterLink {
  id: Id;
  name: string;
  a: Id;
  b: Id;
  ifaceA: IfaceName;
  ifaceB: IfaceName;
  /** Centro della card; null = posizione calcolata automaticamente dal layout. */
  pos: Point | null;
}

export interface Pc {
  id: Id;
  name: string;
  lanId: Id | null;
  iface: IfaceName;
  /** Centro del monitor. */
  pos: Point;
}

export interface Area {
  id: Id;
  name: string;
  /** Colore in formato #rrggbb. */
  color: string;
}

/** Prefissi usati per i nomi generati automaticamente. */
export interface Naming {
  routerPrefix: string;
  bdPrefix: string;
  pcPrefix: string;
  ifLan: string;
  ifLink: string;
  ifPc: string;
}

export interface Topology {
  /** Rete di partenza in notazione CIDR, es. "10.0.0.0/15". */
  startNetwork: string;
  naming: Naming;
  showAreas: boolean;
  routers: Router[];
  lans: LanDomain[];
  links: RouterLink[];
  pcs: Pc[];
  areas: Area[];
}

export type ElementKind = 'router' | 'lan' | 'link' | 'pc' | 'area';

export interface ElementRef {
  kind: ElementKind;
  id: Id;
}

export const DEFAULT_NAMING: Naming = {
  routerPrefix: 'R',
  bdPrefix: 'BD',
  pcPrefix: 'PC',
  ifLan: 'G0/',
  ifLink: 'G1/',
  ifPc: 'Fa',
};

/** Topologia vuota, punto di partenza dell'editor manuale. */
export function emptyTopology(startNetwork = '10.0.0.0/15', naming: Naming = DEFAULT_NAMING): Topology {
  return {
    startNetwork,
    naming: { ...naming },
    showAreas: true,
    routers: [],
    lans: [],
    links: [],
    pcs: [],
    areas: [],
  };
}

/** Copia profonda (la topologia contiene solo dati JSON). */
export function cloneTopology(t: Topology): Topology {
  return JSON.parse(JSON.stringify(t)) as Topology;
}

/**
 * Nuovo id univoco con il prefisso dato (es. "r", "l", "k", "p", "a"):
 * il numero è il massimo esistente + 1, quindi il risultato è deterministico.
 */
export function newId(t: Topology, prefix: string): Id {
  let max = 0;
  const all = [...t.routers, ...t.lans, ...t.links, ...t.pcs, ...t.areas];
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const e of all) {
    const m = re.exec(e.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}

/**
 * Confronto «naturale» tra nomi: "R2" < "R10", "BD9" < "BD11".
 * Usato ovunque serva un ordine stabile e prevedibile per il docente.
 */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, 'it', { numeric: true, sensitivity: 'base' });
}

/** Router ordinati per nome naturale (R1, R2, …): l'ordine canonico usato dal routing. */
export function sortedRouters(t: Topology): Router[] {
  return [...t.routers].sort((x, y) => naturalCompare(x.name, y.name) || naturalCompare(x.id, y.id));
}

export function findElement(t: Topology, ref: ElementRef): { name: string } | undefined {
  switch (ref.kind) {
    case 'router':
      return t.routers.find((e) => e.id === ref.id);
    case 'lan':
      return t.lans.find((e) => e.id === ref.id);
    case 'link':
      return t.links.find((e) => e.id === ref.id);
    case 'pc':
      return t.pcs.find((e) => e.id === ref.id);
    case 'area':
      return t.areas.find((e) => e.id === ref.id);
  }
}
