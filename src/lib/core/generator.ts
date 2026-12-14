/**
 * Generazione casuale di topologie valide.
 *
 * Ordine di consumo del generatore casuale (fisso, garantisce il determinismo):
 * per ogni tentativo → numero di router → grafo (albero + archi extra) →
 * per ogni router: numero di LAN, poi per ogni LAN minIP e numero di PC.
 * I tentativi successivi continuano lo stesso flusso, quindi anche il numero di
 * tentativi necessari dipende solo dal seed e dai parametri.
 */
import { requiredAddresses } from './allocation';
import { randomConnectedGraph, type Edge } from './graph';
import { assignAutoInterfaces } from './interfaces';
import { blockSize, formatCidr, parseCidr } from './ip';
import { autoLayout, bestRouterOrder } from './layout';
import { emptyTopology, type LanDomain, type Topology } from './model';
import { areaStylesFor, validateParams, type Params } from './params';
import { Rng } from './rng';

export const MAX_ATTEMPTS = 50;

export type GenerateResult =
  | { ok: true; topology: Topology; warnings: string[]; attempts: number }
  | { ok: false; error: string };

interface Draft {
  n: number;
  edges: Edge[];
  /** Per ogni router: elenco delle LAN come [minIP, numero di PC]. */
  lans: [number, number][][];
}

function drawMinIp(p: Params, rng: Rng): number {
  return p.minIpDistribution === 'log' ? rng.intLog(p.minIpMin, p.minIpMax) : rng.int(p.minIpMin, p.minIpMax);
}

function draw(p: Params, rng: Rng): Draft {
  const n = rng.int(p.routersMin, p.routersMax);
  const edges = randomConnectedGraph(n, p.linkDensity / 100, rng);
  const lans: [number, number][][] = [];
  for (let r = 0; r < n; r++) {
    const count = rng.int(p.lansMin, p.lansMax);
    const list: [number, number][] = [];
    for (let i = 0; i < count; i++) list.push([drawMinIp(p, rng), rng.int(p.pcsMin, p.pcsMax)]);
    lans.push(list);
  }
  return { n, edges, lans };
}

function bitsFor(addresses: number): number {
  return Math.ceil(Math.log2(Math.max(4, addresses)));
}

/** Costruisce la topologia a partire dai valori estratti. */
function build(p: Params, d: Draft): { topology: Topology; warnings: string[] } {
  const warnings: string[] = [];
  const t = emptyTopology(p.startNetwork, p.naming);
  t.showAreas = p.showAreas;

  // I router vengono numerati da sinistra a destra nell'ordine migliore sulla fila
  const order = bestRouterOrder(d.n, d.edges);
  const newIndex = new Map(order.map((old, i) => [old, i] as const));
  const edges: Edge[] = d.edges
    .map(([a, b]) => {
      const x = newIndex.get(a)!;
      const y = newIndex.get(b)!;
      return (x < y ? [x, y] : [y, x]) as Edge;
    })
    // Collegamenti numerati per ampiezza (prima quelli tra router vicini) e poi da sinistra
    .sort((e, f) => e[1] - e[0] - (f[1] - f[0]) || e[0] - f[0]);
  const lansByRouter = order.map((old) => d.lans[old]);

  const { styles, warning } = areaStylesFor(p, d.n);
  if (warning) warnings.push(warning);

  for (let i = 0; i < d.n; i++) t.routers.push({ id: `r${i + 1}`, name: `${p.naming.routerPrefix}${i + 1}`, pos: { x: 0, y: 0 } });
  styles.forEach((s, i) => {
    if (s) t.areas.push({ id: `a${i + 1}`, name: s.name, color: s.color });
  });

  let bd = 1;
  let pc = 1;
  lansByRouter.forEach((list, ri) => {
    for (const [minIP, pcCount] of list) {
      const lan: LanDomain = {
        id: `l${bd}`,
        name: `${p.naming.bdPrefix}${bd}`,
        minIP,
        routerId: `r${ri + 1}`,
        routerIface: { value: '', auto: true },
        areaId: styles[ri] ? `a${ri + 1}` : null,
        pos: { x: 0, y: 0 },
      };
      t.lans.push(lan);
      bd++;
      for (let k = 0; k < pcCount; k++) {
        t.pcs.push({ id: `p${pc}`, name: `${p.naming.pcPrefix}${pc}`, lanId: lan.id, iface: { value: '', auto: true }, pos: { x: 0, y: 0 } });
        pc++;
      }
    }
  });
  edges.forEach(([a, b], i) => {
    t.links.push({
      id: `k${i + 1}`,
      name: `${p.naming.bdPrefix}${bd}`,
      a: `r${a + 1}`,
      b: `r${b + 1}`,
      ifaceA: { value: '', auto: true },
      ifaceB: { value: '', auto: true },
      pos: null,
    });
    bd++;
  });

  assignAutoInterfaces(t);
  autoLayout(t, { order: t.routers.map((r) => r.id) });
  return { topology: t, warnings };
}

export function generate(p: Params): GenerateResult {
  const errors = validateParams(p);
  if (errors.length) return { ok: false, error: errors.map((e) => e.message).join('\n') };
  const start = parseCidr(p.startNetwork);
  if (!start.ok) return { ok: false, error: start.error };
  const available = blockSize(start.value.prefix);
  const cidr = formatCidr(start.value);

  // Controllo preliminare: se non sta nemmeno la configurazione più piccola, è inutile riprovare
  const minimal = requiredAddresses(
    Array.from({ length: p.routersMin }, () => Array.from({ length: p.lansMin }, () => p.minIpMin)),
    p.routersMin - 1,
  );
  if (minimal > available) {
    return {
      ok: false,
      error:
        `La rete di partenza ${cidr} (${available.toLocaleString('it-IT')} indirizzi) è troppo piccola anche per la configurazione minima ` +
        `(${p.routersMin} router, ${p.lansMin} LAN per router, minIP ${p.minIpMin}): servono almeno ${minimal.toLocaleString('it-IT')} indirizzi, ` +
        `cioè una /${32 - bitsFor(minimal)}.`,
    };
  }

  const rng = new Rng(p.seed);
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const d = draw(p, rng);
    const need = requiredAddresses(
      d.lans.map((l) => l.map(([m]) => m)),
      d.edges.length,
    );
    if (need <= available) {
      const { topology, warnings } = build(p, d);
      return { ok: true, topology, warnings, attempts: attempt };
    }
  }

  const worst = requiredAddresses(
    Array.from({ length: p.routersMax }, () => Array.from({ length: p.lansMax }, () => p.minIpMax)),
    (p.routersMax * (p.routersMax - 1)) / 2,
  );
  return {
    ok: false,
    error:
      `Impossibile generare una topologia valida in ${MAX_ATTEMPTS} tentativi: la rete di partenza ${cidr} ` +
      `(${available.toLocaleString('it-IT')} indirizzi) è troppo piccola per minIP massimo ${p.minIpMax.toLocaleString('it-IT')} ` +
      `con fino a ${p.routersMax} router e ${p.lansMax} LAN per router (nel caso peggiore servono ${worst.toLocaleString('it-IT')} indirizzi). ` +
      `Riduci minIP massimo o il numero di LAN, oppure usa una rete di partenza più grande (es. /${32 - bitsFor(worst)}).`,
  };
}

/**
 * Impronta della struttura di una topologia (numeri e grafo, non posizioni):
 * serve all'esportazione in blocco per scartare varianti identiche.
 */
export function fingerprint(t: Topology): string {
  const lans = t.lans.map((l) => `${l.routerId}:${l.minIP}:${t.pcs.filter((p) => p.lanId === l.id).length}`).join(',');
  const links = t.links.map((k) => `${k.a}-${k.b}`).join(',');
  return `${t.routers.length}|${lans}|${links}`;
}
