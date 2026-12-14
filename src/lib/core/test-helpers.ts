/**
 * Utilità per i test: costruisce topologie a partire da una descrizione compatta.
 * Usato solo dai file *.test.ts.
 */
import { assignAutoInterfaces } from './interfaces';
import { autoLayout } from './layout';
import { emptyTopology, type Topology } from './model';

export interface Spec {
  start?: string;
  /** Per ogni router: elenco di [minIP, numero di PC]. */
  routers: [number, number][][];
  /** Collegamenti come coppie di numeri di router (1-based). */
  links: [number, number][];
  /** Nomi delle aree per router (null = nessuna area esplicita). */
  areas?: (string | null)[];
}

/**
 * Le LAN sono numerate BD1… in ordine di router, i collegamenti proseguono
 * la numerazione nell'ordine dato. Gli id seguono lo schema del generatore.
 */
export function buildTopology(spec: Spec): Topology {
  const t = emptyTopology(spec.start ?? '10.0.0.0/15');
  let bd = 1;
  let pc = 1;
  spec.routers.forEach((lans, i) => {
    t.routers.push({ id: `r${i + 1}`, name: `R${i + 1}`, pos: { x: i * 600, y: 300 } });
    const areaName = spec.areas?.[i];
    if (areaName) t.areas.push({ id: `a${i + 1}`, name: areaName, color: '#16a34a' });
    for (const [minIP, pcs] of lans) {
      const id = `l${bd}`;
      t.lans.push({
        id,
        name: `BD${bd++}`,
        minIP,
        routerId: `r${i + 1}`,
        routerIface: { value: '', auto: true },
        areaId: areaName ? `a${i + 1}` : null,
        pos: { x: 0, y: 0 },
      });
      for (let k = 0; k < pcs; k++)
        t.pcs.push({ id: `p${pc}`, name: `PC${pc++}`, lanId: id, iface: { value: '', auto: true }, pos: { x: 0, y: 0 } });
    }
  });
  for (const [a, b] of spec.links) {
    t.links.push({
      id: `k${bd}`,
      name: `BD${bd++}`,
      a: `r${a}`,
      b: `r${b}`,
      ifaceA: { value: '', auto: true },
      ifaceB: { value: '', auto: true },
      pos: null,
    });
  }
  assignAutoInterfaces(t);
  autoLayout(t, { order: t.routers.map((r) => r.id) });
  return t;
}

/** L'esempio dell'immagine di riferimento: 3 router a triangolo, aree GREEN, RED, DMZ. */
export function referenceTopology(): Topology {
  return buildTopology({
    routers: [
      [
        [1500, 3],
        [730, 2],
        [260, 1],
      ],
      [
        [3100, 3],
        [95, 2],
      ],
      [
        [600, 2],
        [410, 1],
        [37, 3],
      ],
    ],
    links: [
      [1, 2],
      [2, 3],
      [1, 3],
    ],
    areas: ['GREEN', 'RED', 'DMZ'],
  });
}
