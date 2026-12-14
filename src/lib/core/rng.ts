/**
 * Generatore pseudo-casuale deterministico (mulberry32).
 *
 * A parità di seed produce sempre la stessa sequenza, su ogni sistema operativo
 * e in ogni motore JavaScript: è ciò che permette di rigenerare esattamente
 * una verifica o di creare file diversi per la stessa classe.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    // Normalizza qualunque numero (anche negativo o decimale) a uint32
    this.state = (Math.floor(Math.abs(seed)) % 4294967296) >>> 0;
  }

  /** Numero in [0, 1). */
  next(): number {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Intero uniforme in [min, max] estremi inclusi. */
  int(min: number, max: number): number {
    if (max < min) [min, max] = [max, min];
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /**
   * Intero in [min, max] con distribuzione log-uniforme: valori piccoli e grandi
   * sono ugualmente probabili come ordine di grandezza (37, 410, 3100…),
   * il che rende gli esercizi più vari di una distribuzione uniforme.
   */
  intLog(min: number, max: number): number {
    if (max < min) [min, max] = [max, min];
    const lo = Math.log(Math.max(1, min));
    const hi = Math.log(Math.max(1, max) + 1);
    const v = Math.floor(Math.exp(lo + this.next() * (hi - lo)));
    return Math.min(max, Math.max(min, v));
  }

  /** Vero con probabilità p (0…1). */
  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Mescolamento di Fisher–Yates su una copia. */
  shuffle<T>(items: readonly T[]): T[] {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

/** Seed casuale per il pulsante «nuovo seed» (non deterministico per scelta). */
export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}
