import { describe, expect, it } from 'vitest';
import { bfs, components, firstHop, isConnected, randomConnectedGraph, randomSpanningTree, shortestPath, type Edge } from './graph';
import { arcLevels, bestRouterOrder, orderCost } from './layout';
import { Rng } from './rng';

describe('connessione del grafo', () => {
  it('riconosce grafi connessi e non connessi', () => {
    expect(isConnected(1, [])).toBe(true);
    expect(isConnected(3, [[0, 1], [1, 2]])).toBe(true);
    expect(isConnected(4, [[0, 1], [2, 3]])).toBe(false);
    expect(components(4, [[0, 1], [2, 3]])).toEqual([[0, 1], [2, 3]]);
  });

  it('l’albero ricoprente casuale ha n−1 archi ed è connesso', () => {
    for (let seed = 0; seed < 200; seed++) {
      const n = 2 + (seed % 5);
      const tree = randomSpanningTree(n, new Rng(seed));
      expect(tree).toHaveLength(n - 1);
      expect(isConnected(n, tree)).toBe(true);
    }
  });

  it('densità 0 → albero, densità 1 → full mesh, sempre connesso', () => {
    for (let seed = 0; seed < 50; seed++) {
      for (let n = 2; n <= 6; n++) {
        expect(randomConnectedGraph(n, 0, new Rng(seed))).toHaveLength(n - 1);
        expect(randomConnectedGraph(n, 1, new Rng(seed))).toHaveLength((n * (n - 1)) / 2);
        const g = randomConnectedGraph(n, 0.5, new Rng(seed));
        expect(isConnected(n, g)).toBe(true);
        // Nessun arco duplicato
        expect(new Set(g.map(([a, b]) => `${a}-${b}`)).size).toBe(g.length);
      }
    }
  });

  it('con 2 router c’è un solo collegamento', () => {
    expect(randomConnectedGraph(2, 1, new Rng(3))).toEqual([[0, 1]]);
  });

  it('è deterministico a parità di seed', () => {
    expect(randomConnectedGraph(6, 0.3, new Rng(42))).toEqual(randomConnectedGraph(6, 0.3, new Rng(42)));
  });
});

describe('cammini minimi e next hop', () => {
  it('catena: il next hop è il vicino verso la destinazione', () => {
    const chain: Edge[] = [[0, 1], [1, 2], [2, 3]];
    const t = bfs(4, chain, 0);
    expect(t.dist).toEqual([0, 1, 2, 3]);
    expect(firstHop(t, 0, 3)).toBe(1);
    expect(shortestPath(4, chain, 3, 0)).toEqual([3, 2, 1, 0]);
  });

  it('anello: tra cammini equivalenti sceglie il router di numero più basso', () => {
    // Anello 0-1-2-3-0: da 0 a 2 si può passare per 1 o per 3 → si sceglie 1
    const ring: Edge[] = [[0, 1], [1, 2], [2, 3], [0, 3]];
    expect(shortestPath(4, ring, 0, 2)).toEqual([0, 1, 2]);
    // Da 1 a 3: via 0 o via 2 → si sceglie 0
    expect(shortestPath(4, ring, 1, 3)).toEqual([1, 0, 3]);
  });

  it('la scelta è lessicografica anche oltre il primo salto', () => {
    // 0→1 e 0→2 hanno lo stesso numero di salti verso 5; da 1 si arriva a 5 via 3 o via 4
    const g: Edge[] = [[0, 1], [0, 2], [1, 4], [1, 3], [2, 3], [3, 5], [4, 5]];
    expect(shortestPath(6, g, 0, 5)).toEqual([0, 1, 3, 5]);
  });

  it('nodo irraggiungibile', () => {
    const t = bfs(3, [[0, 1]], 0);
    expect(t.dist[2]).toBe(Infinity);
    expect(firstHop(t, 0, 2)).toBe(-1);
    expect(shortestPath(3, [[0, 1]], 0, 2)).toBeNull();
  });
});

describe('ordine dei router sulla fila e livelli degli archi', () => {
  it('una catena resta tutta orizzontale', () => {
    const order = bestRouterOrder(4, [[0, 2], [2, 1], [1, 3]]);
    expect(orderCost(order, [[0, 2], [2, 1], [1, 3]]).arcs).toBe(0);
  });

  it('un triangolo ha esattamente un arco', () => {
    expect(orderCost(bestRouterOrder(3, [[0, 1], [1, 2], [0, 2]]), [[0, 1], [1, 2], [0, 2]]).arcs).toBe(1);
  });

  it('una stella mette il centro in mezzo', () => {
    const star: Edge[] = [[0, 1], [0, 2], [0, 3], [0, 4]];
    const order = bestRouterOrder(5, star);
    expect(order[2]).toBe(0);
  });

  it('archi annidati salgono di livello, archi disgiunti restano allo stesso livello', () => {
    expect(arcLevels([[0, 2], [0, 3]])).toEqual([1, 2]);
    expect(arcLevels([[0, 2], [2, 4]])).toEqual([1, 1]);
    expect(arcLevels([[0, 5], [1, 3], [2, 4]])).toEqual([3, 1, 2]);
  });
});
