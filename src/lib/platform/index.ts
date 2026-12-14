/**
 * Punto d'accesso all'adattatore di piattaforma.
 * In Tauri carica l'implementazione desktop (import dinamico: nella versione web
 * i moduli @tauri-apps non vengono nemmeno scaricati), altrimenti quella per il browser.
 */
import type { Platform } from './types';
import { webPlatform } from './web';

export type * from './types';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

let current: Platform = webPlatform;

export async function initPlatform(): Promise<Platform> {
  if (isTauri) current = (await import('./tauri')).tauriPlatform;
  return current;
}

/** Piattaforma attiva (valida dopo `initPlatform`). */
export function platform(): Platform {
  return current;
}
