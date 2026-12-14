/**
 * Aritmetica IPv4 su interi senza segno a 32 bit.
 *
 * Gli indirizzi sono rappresentati come `number` nell'intervallo 0 … 2^32−1.
 * Si usano moltiplicazioni e divisioni invece degli operatori bit a bit
 * dove il risultato potrebbe superare 2^31 (gli operatori JS lavorano su int32).
 */

export const TWO32 = 4294967296;

export interface Cidr {
  /** Indirizzo di rete (già allineato al prefisso). */
  network: number;
  prefix: number;
}

export type CidrResult = { ok: true; value: Cidr } | { ok: false; error: string };

/** Converte "a.b.c.d" in intero; restituisce null se non valido. */
export function parseIp(text: string): number | null {
  const parts = text.trim().split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value;
}

export function formatIp(value: number): string {
  const v = ((value % TWO32) + TWO32) % TWO32;
  return [Math.floor(v / 16777216) % 256, Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256].join('.');
}

/** Numero di indirizzi di un blocco con il prefisso dato. */
export function blockSize(prefix: number): number {
  return 2 ** (32 - prefix);
}

/** Maschera come intero (es. /24 → 0xFFFFFF00). */
export function maskValue(prefix: number): number {
  return TWO32 - blockSize(prefix);
}

export function formatMask(prefix: number): string {
  return formatIp(maskValue(prefix));
}

/** Wildcard (maschera inversa), utile per esercizi ACL/OSPF. */
export function formatWildcard(prefix: number): string {
  return formatIp(blockSize(prefix) - 1);
}

/**
 * Interpreta una stringa CIDR. La rete deve essere allineata:
 * "10.0.0.0/15" va bene, "10.1.0.0/15" no (l'indirizzo non è di rete).
 */
export function parseCidr(text: string): CidrResult {
  const m = /^\s*([0-9.]+)\s*\/\s*(\d{1,2})\s*$/.exec(text ?? '');
  if (!m) return { ok: false, error: 'Formato non valido: usare a.b.c.d/prefisso (es. 10.0.0.0/15).' };
  const ip = parseIp(m[1]);
  if (ip === null) return { ok: false, error: `Indirizzo IP non valido: «${m[1]}».` };
  const prefix = Number(m[2]);
  if (prefix < 1 || prefix > 30) return { ok: false, error: 'Il prefisso deve essere compreso tra /1 e /30.' };
  const size = blockSize(prefix);
  if (ip % size !== 0) {
    const net = ip - (ip % size);
    return {
      ok: false,
      error: `${m[1]} non è un indirizzo di rete per /${prefix}: forse intendevi ${formatIp(net)}/${prefix}?`,
    };
  }
  return { ok: true, value: { network: ip, prefix } };
}

export function formatCidr(c: Cidr): string {
  return `${formatIp(c.network)}/${c.prefix}`;
}

/** Prefisso del più piccolo blocco 2^k che offre almeno `hosts` indirizzi utilizzabili (k ≥ 2). */
export function prefixForHosts(hosts: number): number {
  let bits = 2;
  while (2 ** bits - 2 < hosts) bits++;
  return 32 - bits;
}

/** Bit host del blocco per `hosts` indirizzi utilizzabili. */
export function hostBitsForHosts(hosts: number): number {
  return 32 - prefixForHosts(hosts);
}

/** Più piccola potenza di 2 maggiore o uguale a n (n ≥ 1). */
export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/** log2 esatto di una potenza di 2. */
export function log2Exact(n: number): number {
  return Math.round(Math.log2(n));
}

/** Il più piccolo blocco allineato che contiene l'intervallo [first, last]. */
export function smallestCovering(first: number, last: number): Cidr {
  for (let prefix = 32; prefix >= 0; prefix--) {
    const size = blockSize(prefix);
    const net = first - (first % size);
    if (net + size - 1 >= last) return { network: net, prefix };
  }
  return { network: 0, prefix: 0 };
}

/** Vero se il blocco `inner` è interamente contenuto in `outer`. */
export function contains(outer: Cidr, inner: Cidr): boolean {
  return inner.network >= outer.network && inner.network + blockSize(inner.prefix) <= outer.network + blockSize(outer.prefix);
}
