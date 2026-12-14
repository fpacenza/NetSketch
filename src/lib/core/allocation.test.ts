import { describe, expect, it } from 'vitest';
import { allocate, lanBlockSize, requiredAddresses, supernetSize } from './allocation';
import { formatCidr, formatIp } from './ip';
import { computeSolution } from './solution';
import { buildTopology, referenceTopology } from './test-helpers';

describe('blocchi VLSM', () => {
  it('lanBlockSize rispetta 2^k − 2 ≥ minIP', () => {
    expect(lanBlockSize(1)).toBe(4);
    expect(lanBlockSize(2)).toBe(4);
    expect(lanBlockSize(3)).toBe(8);
    expect(lanBlockSize(37)).toBe(64);
    expect(lanBlockSize(62)).toBe(64);
    expect(lanBlockSize(63)).toBe(128);
    expect(lanBlockSize(1500)).toBe(2048);
    expect(lanBlockSize(4094)).toBe(4096);
    expect(lanBlockSize(4096)).toBe(8192);
  });

  it('supernetSize arrotonda la somma alla potenza di 2', () => {
    expect(supernetSize([2048, 1024, 512])).toBe(4096);
    expect(supernetSize([4096, 128])).toBe(8192);
    expect(supernetSize([1024, 512, 64])).toBe(2048);
  });

  it('requiredAddresses somma supernet e /30', () => {
    expect(requiredAddresses([[1500, 730, 260], [3100, 95], [600, 410, 37]], 3)).toBe(4096 + 8192 + 2048 + 12);
  });
});

describe("allocazione dell'esempio di riferimento (verificata a mano)", () => {
  const t = referenceTopology();
  const a = allocate(t);
  const lan = (name: string) => a.lans.find((l) => l.name === name)!;
  const cidr = (name: string) => `${formatIp(lan(name).network)}/${lan(name).prefix}`;

  it('ordina le aree per supernet decrescente: RED, GREEN, DMZ', () => {
    expect(a.areas.map((x) => x.name)).toEqual(['RED', 'GREEN', 'DMZ']);
    expect(a.areas.map((x) => formatCidr(x.supernet))).toEqual(['10.0.0.0/19', '10.0.32.0/20', '10.0.48.0/21']);
  });

  it('ordina le LAN per dimensione decrescente dentro ogni area', () => {
    expect(cidr('BD4')).toBe('10.0.0.0/20');
    expect(cidr('BD5')).toBe('10.0.16.0/25');
    expect(cidr('BD1')).toBe('10.0.32.0/21');
    expect(cidr('BD2')).toBe('10.0.40.0/22');
    expect(cidr('BD3')).toBe('10.0.44.0/23');
    expect(cidr('BD6')).toBe('10.0.48.0/22');
    expect(cidr('BD7')).toBe('10.0.52.0/23');
    expect(cidr('BD8')).toBe('10.0.54.0/26');
  });

  it('calcola rete, primo/ultimo host e broadcast', () => {
    const b = lan('BD5');
    expect(formatIp(b.firstHost)).toBe('10.0.16.1');
    expect(formatIp(b.lastHost)).toBe('10.0.16.126');
    expect(formatIp(b.broadcast)).toBe('10.0.16.127');
    expect(b.usable).toBe(126);
    expect(b.hostBits).toBe(7);
  });

  it('mette i /30 dopo la fine dell’ultima supernet, in ordine di nome', () => {
    expect(a.links.map((l) => `${l.name} ${formatIp(l.network)}`)).toEqual([
      'BD9 10.0.56.0',
      'BD10 10.0.56.4',
      'BD11 10.0.56.8',
    ]);
    // Il router con numero più basso riceve il primo host
    const bd11 = a.links.find((l) => l.name === 'BD11')!;
    expect(bd11.firstRouterId).toBe('r1');
    expect(formatIp(bd11.firstIp)).toBe('10.0.56.9');
  });

  it('trova il blocco più piccolo che contiene il piano', () => {
    expect(a.covering && formatCidr(a.covering)).toBe('10.0.0.0/18');
    expect(a.fits).toBe(true);
  });

  it('ogni supernet è allineata e contiene le sue LAN', () => {
    for (const area of a.areas) {
      const size = 2 ** (32 - area.supernet.prefix);
      expect(area.supernet.network % size).toBe(0);
      for (const id of area.lanIds) {
        const l = a.lans.find((x) => x.lanId === id)!;
        expect(l.network).toBeGreaterThanOrEqual(area.supernet.network);
        expect(l.broadcast).toBeLessThan(area.supernet.network + size);
        expect(l.network % l.size).toBe(0);
      }
    }
  });

  it('nessuna sovrapposizione tra blocchi', () => {
    const blocks = [
      ...a.lans.map((l) => [l.network, l.broadcast]),
      ...a.links.map((l) => [l.network, l.broadcast]),
    ].sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < blocks.length; i++) expect(blocks[i][0]).toBeGreaterThan(blocks[i - 1][1]);
  });
});

describe('casi limite', () => {
  it('segnala la rete di partenza insufficiente', () => {
    const t = buildTopology({ start: '10.0.0.0/20', routers: [[[4096, 1]], [[10, 1]]], links: [[1, 2]] });
    const a = allocate(t);
    expect(a.fits).toBe(false);
    expect(computeSolution(t, a).shortage).toMatch(/10\.0\.0\.0\/20/);
  });

  it('una rete che basta esattamente è accettata', () => {
    // Due router con una /30 ciascuno di LAN (4+4) e un collegamento (4): servono 12 → /28
    const t = buildTopology({ start: '192.168.0.0/28', routers: [[[2, 1]], [[2, 1]]], links: [[1, 2]] });
    const a = allocate(t);
    expect(a.fits).toBe(true);
    expect(a.covering && formatCidr(a.covering)).toBe('192.168.0.0/28');
  });

  it('le LAN senza area formano l’area implicita del router', () => {
    const t = buildTopology({ routers: [[[100, 1], [50, 1]], [[10, 1]]], links: [[1, 2]] });
    const a = allocate(t);
    expect(a.areas.map((x) => x.name)).toEqual(['R1', 'R2']);
    expect(formatCidr(a.areas[0].supernet)).toBe('10.0.0.0/24');
  });

  it('ignora le LAN scollegate senza interrompere il calcolo', () => {
    const t = buildTopology({ routers: [[[100, 1]], [[10, 1]]], links: [[1, 2]] });
    t.lans[0].routerId = null;
    const a = allocate(t);
    expect(a.lans.map((l) => l.name)).toEqual(['BD2']);
  });

  it('rete di partenza non valida: nessuna eccezione, errore riportato', () => {
    const t = buildTopology({ start: '10.0.0.1/8', routers: [[[10, 1]]], links: [] });
    const a = allocate(t);
    expect(a.start).toBeNull();
    expect(a.startError).toBeTruthy();
    expect(a.fits).toBe(false);
  });

  it('a parità di supernet le aree seguono l’ordine dei router', () => {
    const t = buildTopology({ routers: [[[100, 1]], [[100, 1]], [[100, 1]]], links: [[1, 2], [2, 3]], areas: ['C', 'B', 'A'] });
    expect(allocate(t).areas.map((x) => x.name)).toEqual(['C', 'B', 'A']);
  });
});

describe('soluzione completa', () => {
  const s = computeSolution(referenceTopology());

  it('indirizzi delle interfacce dei router', () => {
    const iface = (r: string, i: string) => s.interfaces.find((x) => x.router === r && x.iface === i)!;
    expect(iface('R1', 'G0/0').ip).toBe('10.0.32.1');
    expect(iface('R1', 'G1/0').ip).toBe('10.0.56.1');
    expect(iface('R1', 'G1/1').ip).toBe('10.0.56.9');
    expect(iface('R3', 'G1/1').ip).toBe('10.0.56.10');
    expect(iface('R2', 'G1/1').ip).toBe('10.0.56.5');
  });

  it('esempio di indirizzamento dei PC con gateway', () => {
    const pc1 = s.pcs.find((p) => p.pc === 'PC1')!;
    expect(pc1).toMatchObject({ ip: '10.0.32.2', mask: '255.255.248.0', gateway: '10.0.32.1', ok: true });
    const pc3 = s.pcs.find((p) => p.pc === 'PC3')!;
    expect(pc3.ip).toBe('10.0.32.4');
  });

  it('tabella dei domini con maschere decimali', () => {
    const bd8 = s.domains.find((d) => d.name === 'BD8')!;
    expect(bd8).toMatchObject({ prefix: 26, mask: '255.255.255.192', usable: 62, network: '10.0.54.0', broadcast: '10.0.54.63' });
    expect(s.domains.filter((d) => d.kind === 'link')).toHaveLength(3);
  });
});
