import { describe, expect, it } from 'vitest';
import { allocate } from './allocation';
import { fingerprint, generate } from './generator';
import { isConnected } from './graph';
import { defaultParams, type Params } from './params';
import { routerGraph } from './routing';
import { validateTopology } from './validation';

function params(over: Partial<Params> = {}): Params {
  return { ...defaultParams(), ...over };
}

describe('generatore casuale', () => {
  it('stesso seed e stessi parametri → topologia identica', () => {
    const p = params({ seed: 1234, routersMin: 2, routersMax: 6, linkDensity: 50 });
    const a = generate(p);
    const b = generate(p);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(JSON.stringify(a.topology)).toBe(JSON.stringify(b.topology));
  });

  it('seed diversi producono varianti diverse', () => {
    const prints = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const r = generate(params({ seed }));
      if (r.ok) prints.add(fingerprint(r.topology));
    }
    expect(prints.size).toBeGreaterThan(25);
  });

  it('rispetta minimi e massimi e produce sempre una topologia valida', () => {
    for (let seed = 0; seed < 150; seed++) {
      const p = params({
        seed,
        routersMin: 2,
        routersMax: 6,
        lansMin: 1,
        lansMax: 3,
        pcsMin: 0,
        pcsMax: 3,
        minIpMin: 5,
        minIpMax: 500,
        linkDensity: (seed * 7) % 101,
        startNetwork: '10.0.0.0/16',
      });
      const r = generate(p);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const t = r.topology;
      expect(t.routers.length).toBeGreaterThanOrEqual(2);
      expect(t.routers.length).toBeLessThanOrEqual(6);
      for (const router of t.routers) {
        const lans = t.lans.filter((l) => l.routerId === router.id);
        expect(lans.length).toBeGreaterThanOrEqual(1);
        expect(lans.length).toBeLessThanOrEqual(3);
      }
      for (const lan of t.lans) {
        expect(lan.minIP).toBeGreaterThanOrEqual(5);
        expect(lan.minIP).toBeLessThanOrEqual(500);
        const pcs = t.pcs.filter((x) => x.lanId === lan.id).length;
        expect(pcs).toBeLessThanOrEqual(3);
      }
      const { ids, edges } = routerGraph(t);
      expect(isConnected(ids.length, edges)).toBe(true);
      const alloc = allocate(t);
      expect(alloc.fits).toBe(true);
      expect(validateTopology(t, alloc).filter((i) => i.severity === 'error')).toEqual([]);
    }
  });

  it('numera BD, PC e interfacce in modo progressivo', () => {
    const r = generate(params({ seed: 5, routersMin: 3, routersMax: 3, linkDensity: 100 }));
    if (!r.ok) throw new Error(r.error);
    const t = r.topology;
    const n = t.lans.length;
    expect(t.lans.map((l) => l.name)).toEqual(Array.from({ length: n }, (_, i) => `BD${i + 1}`));
    expect(t.links.map((l) => l.name)).toEqual([`BD${n + 1}`, `BD${n + 2}`, `BD${n + 3}`]);
    expect(t.pcs.map((p) => p.name)).toEqual(t.pcs.map((_, i) => `PC${i + 1}`));
    // Con 3 router in full mesh i collegamenti tra vicini vengono prima dell'arco
    expect(t.links.map((k) => `${k.a}-${k.b}`)).toEqual(['r1-r2', 'r2-r3', 'r1-r3']);
    // Le interfacce di R3: G1/0 verso R2 (BD n+2), G1/1 verso R1 (BD n+3)
    const bd = (name: string) => t.links.find((k) => k.name === name)!;
    expect(bd(`BD${n + 2}`).ifaceB.value).toBe('G1/0');
    expect(bd(`BD${n + 3}`).ifaceB.value).toBe('G1/1');
    expect(t.pcs.every((p) => p.iface.value === 'Fa0')).toBe(true);
  });

  it('assegna aree e nomi generici se i router superano i nomi disponibili', () => {
    const r = generate(params({ seed: 2, routersMin: 5, routersMax: 5 }));
    if (!r.ok) throw new Error(r.error);
    expect(r.topology.areas.map((a) => a.name)).toEqual(['GREEN', 'RED', 'DMZ', 'AREA4', 'AREA5']);
    const none = generate(params({ seed: 2, routersMin: 5, routersMax: 5, areaOverflow: 'none' }));
    if (!none.ok) throw new Error(none.error);
    expect(none.topology.areas).toHaveLength(3);
    expect(none.warnings[0]).toMatch(/5/);
  });

  it('rete troppo piccola: errore chiaro, nessuna eccezione', () => {
    const r = generate(params({ startNetwork: '10.0.0.0/24', minIpMin: 4000, minIpMax: 4096 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/troppo piccola/);
  });

  it('dopo i tentativi esauriti indica minIP massimo', () => {
    // La configurazione minima sta in una /16, ma con 4 LAN da minIP fino a 30.000
    // il piano supera quasi sempre i 65.536 indirizzi
    const r = generate(params({ startNetwork: '10.0.0.0/16', minIpMin: 10, minIpMax: 30000, lansMin: 4, lansMax: 4, minIpDistribution: 'uniform' }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/50 tentativi.*minIP massimo 30\.000/s);
  });

  it('parametri non validi vengono rifiutati', () => {
    expect(generate(params({ routersMin: 4, routersMax: 2 })).ok).toBe(false);
    expect(generate(params({ startNetwork: '10.0.0.0' })).ok).toBe(false);
    expect(generate(params({ routersMax: 7 })).ok).toBe(false);
    expect(generate(params({ minIpMin: 0 })).ok).toBe(false);
  });
});
