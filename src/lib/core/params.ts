/**
 * Parametri di generazione, valori predefiniti e validazione degli input.
 */
import { parseCidr } from './ip';
import type { Naming } from './model';

export interface AreaStyle {
  name: string;
  color: string;
}

export type AreaOverflow = 'generic' | 'none';
export type MinIpDistribution = 'log' | 'uniform';

export interface Params {
  seed: number;
  startNetwork: string;

  routersMin: number;
  routersMax: number;
  lansMin: number;
  lansMax: number;
  pcsMin: number;
  pcsMax: number;
  minIpMin: number;
  minIpMax: number;
  minIpDistribution: MinIpDistribution;
  /** Probabilità (0–100) di aggiungere collegamenti oltre all'albero ricoprente. */
  linkDensity: number;

  showAreas: boolean;
  areaStyles: AreaStyle[];
  /** Se i router superano i nomi disponibili: nomi generici AREA4… oppure nessuna area. */
  areaOverflow: AreaOverflow;

  naming: Naming;
}

export const MAX_ROUTERS = 6;
export const MAX_LANS_PER_ROUTER = 8;
export const MAX_PCS_PER_LAN = 8;
/** minIP massimo accettato: una /8 offre 16.777.214 host. */
export const MAX_MIN_IP = 16_777_214;

/** Colori per le aree generiche (AREA4, AREA5…), scelti per contrasto su sfondo bianco. */
export const EXTRA_AREA_COLORS = ['#7c3aed', '#0284c7', '#db2777', '#4d7c0f', '#b45309', '#0f766e'];

export const DEFAULT_PARAMS: Params = {
  seed: 1,
  startNetwork: '10.0.0.0/15',
  routersMin: 2,
  routersMax: 2,
  lansMin: 2,
  lansMax: 3,
  pcsMin: 1,
  pcsMax: 3,
  minIpMin: 10,
  minIpMax: 4096,
  minIpDistribution: 'log',
  linkDensity: 30,
  showAreas: true,
  areaStyles: [
    { name: 'GREEN', color: '#16a34a' },
    { name: 'RED', color: '#dc2626' },
    { name: 'DMZ', color: '#d97706' },
  ],
  areaOverflow: 'generic',
  naming: {
    routerPrefix: 'R',
    bdPrefix: 'BD',
    pcPrefix: 'PC',
    ifLan: 'G0/',
    ifLink: 'G1/',
    ifPc: 'Fa',
  },
};

export function defaultParams(): Params {
  return JSON.parse(JSON.stringify(DEFAULT_PARAMS)) as Params;
}

export interface FieldError {
  field: keyof Params | string;
  message: string;
}

function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}

/**
 * Controlla tutti i parametri. Restituisce l'elenco degli errori, vuoto se va tutto bene.
 * I messaggi sono pensati per essere mostrati accanto al campo corrispondente.
 */
export function validateParams(p: Params): FieldError[] {
  const errors: FieldError[] = [];
  const range = (fMin: keyof Params, fMax: keyof Params, lo: number, hi: number, label: string) => {
    const a = p[fMin] as unknown;
    const b = p[fMax] as unknown;
    if (!isInt(a) || a < lo || a > hi) errors.push({ field: fMin, message: `${label}: il minimo deve essere un intero tra ${lo} e ${hi}.` });
    if (!isInt(b) || b < lo || b > hi) errors.push({ field: fMax, message: `${label}: il massimo deve essere un intero tra ${lo} e ${hi}.` });
    if (isInt(a) && isInt(b) && a > b) errors.push({ field: fMax, message: `${label}: il minimo (${a}) supera il massimo (${b}).` });
  };

  if (!isInt(p.seed) || p.seed < 0) errors.push({ field: 'seed', message: 'Il seed deve essere un intero non negativo.' });
  const cidr = parseCidr(p.startNetwork);
  if (!cidr.ok) errors.push({ field: 'startNetwork', message: cidr.error });

  range('routersMin', 'routersMax', 1, MAX_ROUTERS, 'Router');
  range('lansMin', 'lansMax', 1, MAX_LANS_PER_ROUTER, 'LAN per router');
  range('pcsMin', 'pcsMax', 0, MAX_PCS_PER_LAN, 'PC per LAN');
  range('minIpMin', 'minIpMax', 1, MAX_MIN_IP, 'minIP');

  if (typeof p.linkDensity !== 'number' || p.linkDensity < 0 || p.linkDensity > 100)
    errors.push({ field: 'linkDensity', message: 'La densità dei collegamenti deve essere tra 0 e 100%.' });

  const names = p.areaStyles.map((a) => a.name.trim());
  if (names.some((n) => n === '')) errors.push({ field: 'areaStyles', message: 'I nomi delle aree non possono essere vuoti.' });
  if (new Set(names.map((n) => n.toUpperCase())).size !== names.length)
    errors.push({ field: 'areaStyles', message: 'I nomi delle aree devono essere diversi tra loro.' });
  if (p.areaStyles.some((a) => !/^#[0-9a-fA-F]{6}$/.test(a.color)))
    errors.push({ field: 'areaStyles', message: 'I colori delle aree devono essere nel formato #rrggbb.' });

  const n = p.naming;
  for (const [key, label] of [
    ['routerPrefix', 'Prefisso router'],
    ['bdPrefix', 'Prefisso domini'],
    ['pcPrefix', 'Prefisso PC'],
    ['ifLan', 'Prefisso interfacce LAN'],
    ['ifLink', 'Prefisso interfacce collegamento'],
    ['ifPc', 'Prefisso interfacce PC'],
  ] as const) {
    if (!n[key] || !n[key].trim()) errors.push({ field: `naming.${key}`, message: `${label}: il valore non può essere vuoto.` });
  }
  if (n.ifLan === n.ifLink)
    errors.push({ field: 'naming.ifLink', message: 'I prefissi delle interfacce LAN e di collegamento devono essere diversi.' });
  return errors;
}

/** Nomi e colori delle aree per `count` router, con eventuali nomi generici aggiunti. */
export function areaStylesFor(p: Params, count: number): { styles: (AreaStyle | null)[]; warning: string | null } {
  const styles: (AreaStyle | null)[] = [];
  let warning: string | null = null;
  for (let i = 0; i < count; i++) {
    if (i < p.areaStyles.length) styles.push(p.areaStyles[i]);
    else if (p.areaOverflow === 'generic')
      styles.push({ name: `AREA${i + 1}`, color: EXTRA_AREA_COLORS[(i - p.areaStyles.length) % EXTRA_AREA_COLORS.length] });
    else styles.push(null);
  }
  if (count > p.areaStyles.length && p.areaOverflow === 'none')
    warning = `I router sono ${count} ma i nomi di area disponibili sono ${p.areaStyles.length}: alcuni router non hanno un'area.`;
  return { styles, warning };
}
