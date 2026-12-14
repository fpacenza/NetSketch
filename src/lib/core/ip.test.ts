import { describe, expect, it } from 'vitest';
import {
  blockSize,
  contains,
  formatCidr,
  formatIp,
  formatMask,
  formatWildcard,
  nextPow2,
  parseCidr,
  parseIp,
  prefixForHosts,
  smallestCovering,
} from './ip';

describe('parsing e formattazione IPv4', () => {
  it('converte indirizzi validi in entrambe le direzioni', () => {
    expect(parseIp('10.0.0.0')).toBe(167772160);
    expect(parseIp('255.255.255.255')).toBe(4294967295);
    expect(formatIp(4294967295)).toBe('255.255.255.255');
    expect(formatIp(parseIp('192.168.1.130')!)).toBe('192.168.1.130');
  });

  it('rifiuta indirizzi malformati', () => {
    for (const bad of ['10.0.0', '10.0.0.256', '10.0.0.-1', 'a.b.c.d', '10..0.0', '1.2.3.4.5', ''])
      expect(parseIp(bad)).toBeNull();
  });

  it('calcola maschere decimali e wildcard', () => {
    expect(formatMask(8)).toBe('255.0.0.0');
    expect(formatMask(15)).toBe('255.254.0.0');
    expect(formatMask(19)).toBe('255.255.224.0');
    expect(formatMask(30)).toBe('255.255.255.252');
    expect(formatMask(32)).toBe('255.255.255.255');
    expect(formatWildcard(30)).toBe('0.0.0.3');
  });
});

describe('parseCidr', () => {
  it('accetta reti allineate', () => {
    const r = parseCidr('10.0.0.0/15');
    expect(r.ok && formatCidr(r.value)).toBe('10.0.0.0/15');
    expect(parseCidr(' 172.16.0.0 / 12 ').ok).toBe(true);
  });

  it('rifiuta reti non allineate suggerendo quella corretta', () => {
    const r = parseCidr('10.1.0.0/15');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('10.0.0.0/15');
  });

  it('rifiuta formato e prefissi non validi', () => {
    expect(parseCidr('10.0.0.0').ok).toBe(false);
    expect(parseCidr('10.0.0.0/0').ok).toBe(false);
    expect(parseCidr('10.0.0.0/31').ok).toBe(false);
    expect(parseCidr('10.0.0.0/33').ok).toBe(false);
    expect(parseCidr('300.0.0.0/8').ok).toBe(false);
  });
});

describe('dimensionamento dei blocchi', () => {
  it('sceglie il più piccolo blocco con 2^k − 2 ≥ minIP', () => {
    expect(prefixForHosts(1)).toBe(30);
    expect(prefixForHosts(2)).toBe(30);
    expect(prefixForHosts(3)).toBe(29);
    expect(prefixForHosts(6)).toBe(29);
    expect(prefixForHosts(7)).toBe(28);
    expect(prefixForHosts(62)).toBe(26);
    expect(prefixForHosts(63)).toBe(25);
    expect(prefixForHosts(4094)).toBe(20);
    expect(prefixForHosts(4096)).toBe(19);
  });

  it('nextPow2 e blockSize', () => {
    expect(nextPow2(1)).toBe(1);
    expect(nextPow2(3584)).toBe(4096);
    expect(nextPow2(4224)).toBe(8192);
    expect(blockSize(30)).toBe(4);
    expect(blockSize(1)).toBe(2 ** 31);
  });

  it('trova il blocco minimo che copre un intervallo', () => {
    const base = parseIp('10.0.0.0')!;
    expect(formatCidr(smallestCovering(base, parseIp('10.0.56.11')!))).toBe('10.0.0.0/18');
    expect(formatCidr(smallestCovering(base, base))).toBe('10.0.0.0/32');
    expect(formatCidr(smallestCovering(parseIp('10.0.0.4')!, parseIp('10.0.0.8')!))).toBe('10.0.0.0/28');
  });

  it('verifica il contenimento tra blocchi', () => {
    const r = (s: string) => {
      const c = parseCidr(s);
      if (!c.ok) throw new Error(c.error);
      return c.value;
    };
    expect(contains(r('10.0.0.0/15'), r('10.1.0.0/16'))).toBe(true);
    expect(contains(r('10.0.0.0/16'), r('10.0.0.0/15'))).toBe(false);
  });
});
