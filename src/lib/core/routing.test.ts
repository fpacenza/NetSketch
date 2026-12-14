import { describe, expect, it } from 'vitest';
import { allocate } from './allocation';
import { formatIp } from './ip';
import { routingTables } from './routing';
import { computeSolution } from './solution';
import { buildTopology, referenceTopology } from './test-helpers';
import type { Topology } from './model';

function table(t: Topology, router: string) {
  const tables = routingTables(t, allocate(t));
  return tables.find((x) => x.routerName === router)!;
}
function route(t: Topology, router: string, label: string) {
  const r = table(t, router).routes.find((x) => x.label === label);
  return r ? { nextHop: r.nextHop === null ? null : formatIp(r.nextHop), iface: r.iface, type: r.type, hops: r.hops } : undefined;
}

describe('tabelle di instradamento — esempio di riferimento (triangolo)', () => {
  const t = referenceTopology();

  it('R1 raggiunge le supernet degli altri router con una sola rotta ciascuna', () => {
    expect(route(t, 'R1', 'RED')).toEqual({ nextHop: '10.0.56.2', iface: 'G1/0', type: 'S', hops: 1 });
    expect(route(t, 'R1', 'DMZ')).toEqual({ nextHop: '10.0.56.10', iface: 'G1/1', type: 'S', hops: 1 });
    // Nessuna rotta per le singole LAN degli altri router: solo la supernet
    expect(route(t, 'R1', 'BD4')).toBeUndefined();
  });

  it('le reti connesse non hanno next hop', () => {
    expect(route(t, 'R1', 'BD1')).toEqual({ nextHop: null, iface: 'G0/0', type: 'C', hops: 0 });
    expect(route(t, 'R1', 'BD9')).toEqual({ nextHop: null, iface: 'G1/0', type: 'C', hops: 0 });
  });

  it('il /30 non connesso va verso l’estremo più vicino; a parità, il router più basso', () => {
    // BD10 collega R2 e R3, entrambi a 1 salto da R1: si sceglie R2
    expect(route(t, 'R1', 'BD10')).toEqual({ nextHop: '10.0.56.2', iface: 'G1/0', type: 'S', hops: 1 });
    // BD11 (R1–R3) visto da R2: R1 e R3 a 1 salto → R1
    expect(route(t, 'R2', 'BD11')).toEqual({ nextHop: '10.0.56.1', iface: 'G1/0', type: 'S', hops: 1 });
  });

  it('ogni router ha tutte le destinazioni', () => {
    for (const tb of routingTables(t, allocate(t))) {
      expect(tb.unreachable).toEqual([]);
      // 3 aree + 3 collegamenti in totale, più le LAN connesse
      const statics = tb.routes.filter((r) => r.type === 'S').length;
      const connectedLinks = tb.routes.filter((r) => r.type === 'C' && r.destination.prefix === 30).length;
      expect(statics).toBe(2 + (3 - connectedLinks));
    }
  });
});

describe('tabelle di instradamento — topologie non complete', () => {
  it('catena R1–R2–R3: R1 arriva a R3 passando per R2', () => {
    const t = buildTopology({ routers: [[[100, 1]], [[100, 1]], [[100, 1]]], links: [[1, 2], [2, 3]] });
    const r = route(t, 'R1', 'R3')!;
    expect(r.hops).toBe(2);
    expect(r.iface).toBe('G1/0');
    // Next hop = indirizzo di R2 sul collegamento R1–R2
    const s = computeSolution(t);
    const r2 = s.interfaces.find((i) => i.router === 'R2' && i.domain === 'BD4')!;
    expect(r.nextHop).toBe(r2.ip);
    // Il /30 lontano R2–R3 è raggiunto via R2
    expect(route(t, 'R1', 'BD5')!.nextHop).toBe(r2.ip);
  });

  it('anello di 4: cammini equivalenti risolti verso il router di numero più basso', () => {
    // R1–R2, R2–R3, R3–R4, R4–R1: R1 raggiunge R3 via R2 o via R4 → R2
    const t = buildTopology({
      routers: [[[10, 1]], [[10, 1]], [[10, 1]], [[10, 1]]],
      links: [[1, 2], [2, 3], [3, 4], [1, 4]],
    });
    const viaR2 = computeSolution(t).interfaces.find((i) => i.router === 'R2' && i.domain === 'BD5')!.ip;
    expect(route(t, 'R1', 'R3')!.nextHop).toBe(viaR2);
    // Da R2, R4 è raggiungibile via R1 o via R3 → R1
    const viaR1 = computeSolution(t).interfaces.find((i) => i.router === 'R1' && i.domain === 'BD5')!.ip;
    expect(route(t, 'R2', 'R4')!.nextHop).toBe(viaR1);
  });

  it('stella: le foglie passano sempre per il centro', () => {
    const t = buildTopology({ routers: [[[10, 1]], [[10, 1]], [[10, 1]], [[10, 1]]], links: [[1, 2], [1, 3], [1, 4]] });
    const center = (d: string) => computeSolution(t).interfaces.find((i) => i.router === 'R1' && i.domain === d)!.ip;
    expect(route(t, 'R2', 'R3')!.nextHop).toBe(center('BD5'));
    expect(route(t, 'R2', 'R4')!.nextHop).toBe(center('BD5'));
    expect(route(t, 'R2', 'BD7')!.nextHop).toBe(center('BD5'));
  });

  it('grafo non connesso: le destinazioni irraggiungibili sono elencate', () => {
    const t = buildTopology({ routers: [[[10, 1]], [[10, 1]], [[10, 1]]], links: [[1, 2]] });
    expect(table(t, 'R1').unreachable).toContain('R3');
    expect(table(t, 'R3').unreachable).toEqual(expect.arrayContaining(['R1', 'R2', 'BD4']));
  });

  it('full mesh: tutte le rotte a un salto', () => {
    const t = buildTopology({
      routers: [[[10, 1]], [[10, 1]], [[10, 1]], [[10, 1]]],
      links: [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]],
    });
    for (const tb of routingTables(t, allocate(t))) for (const r of tb.routes) expect(r.hops).toBeLessThanOrEqual(1);
  });
});
