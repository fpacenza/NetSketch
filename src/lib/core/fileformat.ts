/**
 * Formato di progetto .topo (JSON con numero di versione).
 * La soluzione non viene salvata: si ricalcola sempre dal modello.
 * Specifica completa in docs/FORMATO-TOPO.md.
 */
import { DEFAULT_NAMING, type Topology } from './model';
import { defaultParams, type Params } from './params';

export const FORMAT_ID = 'netsketch-topo';
export const FORMAT_VERSION = 1;
export const FILE_EXTENSION = 'topo';

export interface ViewState {
  zoom: number;
  pan: { x: number; y: number };
  grid: boolean;
  snap: boolean;
}

export interface ProjectFile {
  format: typeof FORMAT_ID;
  formatVersion: number;
  app: { name: string; version: string };
  createdAt: string;
  modifiedAt: string;
  generation: { seed: number; params: Params; manuallyEdited: boolean };
  topology: Topology;
  view: ViewState;
}

export interface Project {
  topology: Topology;
  params: Params;
  manuallyEdited: boolean;
  view: ViewState;
  createdAt: string;
}

export type ParseResult = { ok: true; project: Project; readOnly: boolean; warnings: string[] } | { ok: false; error: string };

export const DEFAULT_VIEW: ViewState = { zoom: 1, pan: { x: 0, y: 0 }, grid: true, snap: true };

export function serializeProject(p: Project, appVersion: string, now = new Date()): string {
  const file: ProjectFile = {
    format: FORMAT_ID,
    formatVersion: FORMAT_VERSION,
    app: { name: 'NetSketch', version: appVersion },
    createdAt: p.createdAt,
    modifiedAt: now.toISOString(),
    generation: { seed: p.params.seed, params: p.params, manuallyEdited: p.manuallyEdited },
    topology: p.topology,
    view: p.view,
  };
  return JSON.stringify(file, null, 2) + '\n';
}

/**
 * Migrazioni tra versioni del formato: ogni funzione porta il file dalla
 * versione N alla N+1. Oggi esiste solo la versione 1.
 */
const MIGRATIONS: Record<number, (f: Record<string, unknown>) => Record<string, unknown>> = {};

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkIface(v: unknown): boolean {
  return isObj(v) && typeof v.value === 'string' && typeof v.auto === 'boolean';
}
function checkPoint(v: unknown): boolean {
  return isObj(v) && typeof v.x === 'number' && typeof v.y === 'number';
}

/** Controllo strutturale della topologia: tipi e riferimenti tra elementi. */
export function checkTopology(t: unknown): string | null {
  if (!isObj(t)) return 'manca la topologia.';
  for (const key of ['routers', 'lans', 'links', 'pcs', 'areas']) if (!Array.isArray(t[key])) return `il campo «${key}» non è un elenco.`;
  if (typeof t.startNetwork !== 'string') return 'manca la rete di partenza.';
  const ids = new Set<string>();
  const addId = (e: Record<string, unknown>, what: string): string | null => {
    if (typeof e.id !== 'string' || typeof e.name !== 'string') return `${what} senza id o nome.`;
    if (ids.has(e.id)) return `id duplicato «${e.id}».`;
    ids.add(e.id);
    return null;
  };
  for (const r of t.routers as unknown[]) {
    if (!isObj(r) || !checkPoint(r.pos)) return 'router non valido.';
    const e = addId(r, 'router');
    if (e) return e;
  }
  for (const a of t.areas as unknown[]) {
    if (!isObj(a) || typeof a.color !== 'string') return 'area non valida.';
    const e = addId(a, 'area');
    if (e) return e;
  }
  for (const l of t.lans as unknown[]) {
    if (!isObj(l) || typeof l.minIP !== 'number' || !checkPoint(l.pos) || !checkIface(l.routerIface)) return 'dominio LAN non valido.';
    const e = addId(l, 'dominio LAN');
    if (e) return e;
  }
  for (const k of t.links as unknown[]) {
    if (!isObj(k) || typeof k.a !== 'string' || typeof k.b !== 'string' || !checkIface(k.ifaceA) || !checkIface(k.ifaceB))
      return 'collegamento non valido.';
    if (k.pos !== null && !checkPoint(k.pos)) return 'posizione di un collegamento non valida.';
    const e = addId(k, 'collegamento');
    if (e) return e;
  }
  for (const p of t.pcs as unknown[]) {
    if (!isObj(p) || !checkPoint(p.pos) || !checkIface(p.iface)) return 'PC non valido.';
    const e = addId(p, 'PC');
    if (e) return e;
  }
  // I riferimenti mancanti sono tollerati (diventano errori di validazione), ma
  // devono comunque essere stringhe o null
  for (const l of t.lans as Record<string, unknown>[]) {
    if (l.routerId !== null && typeof l.routerId !== 'string') return `${l.name}: router non valido.`;
    if (l.areaId !== null && typeof l.areaId !== 'string') return `${l.name}: area non valida.`;
  }
  return null;
}

export function parseProject(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Il file non è un JSON valido: potrebbe essere danneggiato.' };
  }
  if (!isObj(raw) || raw.format !== FORMAT_ID) return { ok: false, error: 'Il file non è un progetto NetSketch (.topo).' };
  let version = typeof raw.formatVersion === 'number' ? raw.formatVersion : 0;
  if (version < 1) return { ok: false, error: 'Versione del formato non riconosciuta.' };
  const warnings: string[] = [];
  let readOnly = false;
  let f: Record<string, unknown> = raw;
  while (version < FORMAT_VERSION) {
    const m = MIGRATIONS[version];
    if (!m) return { ok: false, error: `Impossibile aggiornare il file dalla versione ${version}.` };
    f = m(f);
    version++;
  }
  if (version > FORMAT_VERSION) {
    readOnly = true;
    warnings.push(
      `Il file è stato creato con una versione più recente di NetSketch (formato ${version}). ` +
        'Viene aperto in sola lettura: salvalo con un nuovo nome per non perdere dati.',
    );
  }
  const problem = checkTopology(f.topology);
  if (problem) return { ok: false, error: `File non valido: ${problem}` };
  const topology = f.topology as Topology;
  topology.naming = { ...DEFAULT_NAMING, ...(topology.naming ?? {}) };
  if (typeof topology.showAreas !== 'boolean') topology.showAreas = true;

  const gen = isObj(f.generation) ? f.generation : {};
  const params: Params = { ...defaultParams(), ...(isObj(gen.params) ? (gen.params as Partial<Params>) : {}) };
  params.naming = { ...topology.naming };
  const view = isObj(f.view) ? ({ ...DEFAULT_VIEW, ...(f.view as Partial<ViewState>) } as ViewState) : { ...DEFAULT_VIEW };
  return {
    ok: true,
    readOnly,
    warnings,
    project: {
      topology,
      params,
      manuallyEdited: gen.manuallyEdited === true,
      view,
      createdAt: typeof f.createdAt === 'string' ? f.createdAt : new Date().toISOString(),
    },
  };
}
