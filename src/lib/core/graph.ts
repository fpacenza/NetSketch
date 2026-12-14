/**
 * Algoritmi sul grafo dei router: connessione, albero ricoprente casuale,
 * cammini minimi deterministici.
 *
 * I nodi sono indici 0…n−1 nell'ordine canonico dei router (R1, R2, …).
 */
import type { Rng } from './rng';

export type Edge = [number, number];

/** Liste di adiacenza ordinate in modo crescente (fondamentale per il determinismo). */
export function adjacency(n: number, edges: readonly Edge[]): number[][] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of edges) {
    if (a === b) continue;
    if (!adj[a].includes(b)) adj[a].push(b);
    if (!adj[b].includes(a)) adj[b].push(a);
  }
  for (const list of adj) list.sort((x, y) => x - y);
  return adj;
}

/** Componenti connesse; la prima contiene il nodo 0. */
export function components(n: number, edges: readonly Edge[]): number[][] {
  const adj = adjacency(n, edges);
  const seen = new Array<boolean>(n).fill(false);
  const result: number[][] = [];
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = true;
    while (stack.length) {
      const u = stack.pop()!;
      comp.push(u);
      for (const v of adj[u]) if (!seen[v]) (seen[v] = true), stack.push(v);
    }
    result.push(comp.sort((x, y) => x - y));
  }
  return result;
}

export function isConnected(n: number, edges: readonly Edge[]): boolean {
  return n <= 1 || components(n, edges).length === 1;
}

/**
 * Albero ricoprente casuale: i nodi vengono visitati in ordine casuale e ciascuno
 * si collega a un nodo già inserito scelto a caso. Il risultato è sempre connesso
 * e ha esattamente n−1 archi.
 */
export function randomSpanningTree(n: number, rng: Rng): Edge[] {
  const order = rng.shuffle(Array.from({ length: n }, (_, i) => i));
  const edges: Edge[] = [];
  for (let i = 1; i < order.length; i++) {
    const parent = order[rng.int(0, i - 1)];
    const child = order[i];
    edges.push(parent < child ? [parent, child] : [child, parent]);
  }
  return edges;
}

/**
 * Grafo connesso casuale: albero ricoprente più archi extra, ognuno aggiunto con
 * probabilità `density` (0…1). Le coppie candidate sono esaminate in ordine
 * lessicografico, così il risultato dipende solo dal seed.
 * density = 0 → albero (catena, stella…); density = 1 → full mesh.
 */
export function randomConnectedGraph(n: number, density: number, rng: Rng): Edge[] {
  const edges = randomSpanningTree(n, rng);
  const key = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;
  const present = new Set(edges.map(([a, b]) => key(a, b)));
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      if (present.has(key(a, b))) continue;
      if (rng.chance(density)) {
        edges.push([a, b]);
        present.add(key(a, b));
      }
    }
  }
  return edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

export interface BfsResult {
  /** Distanza in salti dalla sorgente; Infinity se irraggiungibile. */
  dist: number[];
  /** Predecessore sul cammino scelto; -1 per la sorgente e per i nodi irraggiungibili. */
  parent: number[];
}

/**
 * Visita in ampiezza con i vicini esaminati in ordine crescente.
 *
 * Regola di scelta tra cammini minimi equivalenti (documentata):
 * poiché la coda è riempita in ordine crescente, ogni nodo riceve come
 * predecessore il primo nodo del livello precedente che lo scopre. Il cammino
 * risultante è il minimo in ordine lessicografico tra tutti i cammini più brevi,
 * confrontando la sequenza dei router a partire dalla sorgente: a parità di
 * salti vince il primo salto col numero più basso, poi il secondo, e così via.
 */
export function bfs(n: number, edges: readonly Edge[], source: number): BfsResult {
  const adj = adjacency(n, edges);
  const dist = new Array<number>(n).fill(Infinity);
  const parent = new Array<number>(n).fill(-1);
  dist[source] = 0;
  const queue = [source];
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i];
    for (const v of adj[u]) {
      if (dist[v] === Infinity) {
        dist[v] = dist[u] + 1;
        parent[v] = u;
        queue.push(v);
      }
    }
  }
  return { dist, parent };
}

/** Cammino completo sorgente → destinazione secondo la regola di `bfs`; null se irraggiungibile. */
export function shortestPath(n: number, edges: readonly Edge[], source: number, target: number): number[] | null {
  const { dist, parent } = bfs(n, edges, source);
  if (dist[target] === Infinity) return null;
  const path = [target];
  while (path[0] !== source) path.unshift(parent[path[0]]);
  return path;
}

/** Primo salto da `source` verso `target` (−1 se coincidono o se irraggiungibile). */
export function firstHop(bfsResult: BfsResult, source: number, target: number): number {
  if (source === target || bfsResult.dist[target] === Infinity) return -1;
  let v = target;
  while (bfsResult.parent[v] !== source) v = bfsResult.parent[v];
  return v;
}
