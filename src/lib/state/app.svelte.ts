/**
 * Stato dell'applicazione (Svelte 5, runes).
 *
 * Il documento (la topologia) è l'unica fonte di verità: validazione, soluzione
 * e geometria di disegno sono valori derivati, ricalcolati in tempo reale a ogni
 * modifica — anche durante il trascinamento.
 */
import {
  addArea,
  addLan,
  addPc,
  addRouter,
  allocate,
  assignAutoInterfaces,
  applyNaming,
  autoLayout,
  cloneTopology,
  computeGeometry,
  computeSolution,
  connect,
  defaultParams,
  DEFAULT_VIEW,
  deleteElements,
  disconnect,
  dragGroup,
  emptyTopology,
  FILE_EXTENSION,
  generate,
  History,
  parseProject,
  positionOf,
  randomSeed,
  renumber,
  serializeProject,
  setPosition,
  snapPoint,
  validateParams,
  validateTopology,
  type ElementRef,
  type Params,
  type Point,
  type Topology,
  type ViewState,
} from '../core';
import { platform } from '../platform';

export type Tool = 'select' | 'router' | 'lan' | 'pc' | 'connect';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'error';
}

const TOPO_FILTERS = [{ name: 'Progetto NetSketch', extensions: [FILE_EXTENSION] }];
const MAX_RECENT = 8;

/** Chiave dei parametri che influiscono sulla generazione casuale. */
function generationKey(p: Params): string {
  return JSON.stringify([
    p.seed,
    p.routersMin,
    p.routersMax,
    p.lansMin,
    p.lansMax,
    p.pcsMin,
    p.pcsMax,
    p.minIpMin,
    p.minIpMax,
    p.minIpDistribution,
    p.linkDensity,
    p.areaStyles,
    p.areaOverflow,
  ]);
}

export function refKey(r: ElementRef): string {
  return `${r.kind}:${r.id}`;
}

class AppState {
  /* ---------------- documento ---------------- */
  topology = $state<Topology>(emptyTopology());
  params = $state<Params>(defaultParams());
  /** Vero dopo la prima modifica manuale: i parametri non rigenerano più la topologia. */
  manuallyEdited = $state(false);
  filePath = $state<string | null>(null);
  fileName = $state<string | null>(null);
  dirty = $state(false);
  readOnly = $state(false);
  createdAt = new Date().toISOString();
  appVersion = $state('0.1.0');

  /* ---------------- vista ed editor ---------------- */
  view = $state<ViewState>({ ...DEFAULT_VIEW });
  selection = $state<ElementRef[]>([]);
  /** Cavo selezionato ("lan:<id>", "pc:<id>", "link:<id>:a"…), in alternativa agli elementi. */
  selectedCable = $state<string | null>(null);
  tool = $state<Tool>('select');
  showSolution = $state(true);
  autoRenumber = $state(false);
  autoUpdate = $state(false);
  paramsWidth = $state(320);
  recent = $state<string[]>([]);
  /** Dimensioni del canvas sullo schermo (per «adatta alla finestra»). */
  canvasSize = $state({ w: 800, h: 600 });

  /* ---------------- messaggi ---------------- */
  genError = $state<string | null>(null);
  genWarnings = $state<string[]>([]);
  toasts = $state<Toast[]>([]);
  /** Richiesta di modifica in linea (doppio clic): letta dal canvas. */
  editRequest = $state<{ ref: ElementRef; field: string; key: number } | null>(null);

  /* ---------------- cronologia ---------------- */
  private history = new History<Topology>();
  historyTick = $state(0);
  canUndo = $derived.by(() => (this.historyTick, this.history.canUndo));
  canRedo = $derived.by(() => (this.historyTick, this.history.canRedo));

  /* ---------------- valori derivati ---------------- */
  allocation = $derived(allocate(this.topology));
  solution = $derived(computeSolution(this.topology, this.allocation));
  issues = $derived(validateTopology(this.topology, this.allocation));
  geometry = $derived(computeGeometry(this.topology));
  paramErrors = $derived(validateParams(this.params));
  errorKeys = $derived(new Set(this.issues.filter((i) => i.severity === 'error').flatMap((i) => i.refs.map(refKey))));
  warningKeys = $derived(new Set(this.issues.filter((i) => i.severity === 'warning').flatMap((i) => i.refs.map(refKey))));
  selectionKeys = $derived(new Set(this.selection.map(refKey)));

  private lastGenKey = '';
  private toastId = 0;

  /* ================================================================ */
  /* Notifiche                                                         */
  /* ================================================================ */

  toast(text: string, kind: Toast['kind'] = 'info'): void {
    const id = ++this.toastId;
    this.toasts.push({ id, text, kind });
    setTimeout(() => (this.toasts = this.toasts.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }

  /* ================================================================ */
  /* Modifiche con annullamento                                        */
  /* ================================================================ */

  /** Salva lo stato corrente nella cronologia (prima di una modifica). */
  checkpoint(): void {
    this.history.record($state.snapshot(this.topology) as Topology);
    this.historyTick++;
  }

  /** Esegue una modifica manuale registrandola per l'annullamento. */
  edit(fn: (t: Topology) => void, options: { renumber?: boolean } = {}): void {
    if (this.readOnly) {
      this.toast('Il file è aperto in sola lettura: salvalo con un nuovo nome per modificarlo.', 'error');
      return;
    }
    this.checkpoint();
    fn(this.topology);
    if (options.renumber && this.autoRenumber) renumber(this.topology);
    this.touch();
  }

  /** Segna il documento come modificato a mano. */
  touch(): void {
    this.dirty = true;
    this.manuallyEdited = true;
  }

  undo(): void {
    const prev = this.history.undo($state.snapshot(this.topology) as Topology);
    if (!prev) return;
    this.topology = prev;
    this.historyTick++;
    this.pruneSelection();
    this.dirty = true;
  }

  redo(): void {
    const next = this.history.redo($state.snapshot(this.topology) as Topology);
    if (!next) return;
    this.topology = next;
    this.historyTick++;
    this.pruneSelection();
    this.dirty = true;
  }

  private pruneSelection(): void {
    const t = this.topology;
    const exists = (r: ElementRef) =>
      (r.kind === 'router' ? t.routers : r.kind === 'lan' ? t.lans : r.kind === 'link' ? t.links : r.kind === 'pc' ? t.pcs : t.areas).some(
        (e) => e.id === r.id,
      );
    this.selection = this.selection.filter(exists);
    this.selectedCable = null;
  }

  /* ================================================================ */
  /* Generazione                                                       */
  /* ================================================================ */

  /** Genera una nuova topologia dai parametri; `record` = registra per l'annullamento. */
  generate(record = true): boolean {
    const result = generate($state.snapshot(this.params) as Params);
    this.lastGenKey = generationKey(this.params);
    if (!result.ok) {
      this.genError = result.error;
      return false;
    }
    if (record && (this.topology.routers.length || this.topology.lans.length)) this.checkpoint();
    this.genError = null;
    this.genWarnings = result.warnings;
    this.topology = result.topology;
    this.manuallyEdited = false;
    this.dirty = true;
    this.selection = [];
    this.selectedCable = null;
    this.fitView();
    return true;
  }

  newSeedAndGenerate(): void {
    this.params.seed = randomSeed();
    this.generate();
  }

  /**
   * Reazione al cambio dei parametri (chiamata da un $effect con debounce):
   * - i parametri «di presentazione» si applicano subito anche alle topologie modificate a mano;
   * - quelli di generazione rigenerano la topologia solo se non è stata modificata a mano.
   */
  onParamsChanged(): void {
    const p = this.params;
    const t = this.topology;
    if (t.startNetwork !== p.startNetwork) t.startNetwork = p.startNetwork;
    if (t.showAreas !== p.showAreas) t.showAreas = p.showAreas;
    if (JSON.stringify(t.naming) !== JSON.stringify(p.naming) && !this.paramErrors.some((e) => String(e.field).startsWith('naming.')))
      applyNaming(t, { ...p.naming });
    const key = generationKey(p);
    if (key !== this.lastGenKey && !this.manuallyEdited && this.paramErrors.length === 0) this.generate(false);
    else if (key !== this.lastGenKey && this.manuallyEdited) this.genError = null;
  }

  /** Vero se i parametri di generazione sono cambiati dopo l'ultima generazione. */
  get paramsChangedSinceGenerate(): boolean {
    return generationKey(this.params) !== this.lastGenKey;
  }

  resetParams(): void {
    const seed = this.params.seed;
    this.params = { ...defaultParams(), seed };
    this.toast('Parametri riportati ai valori predefiniti.');
  }

  /* ================================================================ */
  /* Editing                                                           */
  /* ================================================================ */

  select(refs: ElementRef[], additive = false): void {
    this.selectedCable = null;
    if (!additive) {
      this.selection = refs;
      return;
    }
    const keys = new Set(this.selection.map(refKey));
    const next = [...this.selection];
    for (const r of refs) {
      if (keys.has(refKey(r))) next.splice(next.findIndex((s) => refKey(s) === refKey(r)), 1);
      else next.push(r);
    }
    this.selection = next;
  }

  selectAll(): void {
    const t = this.topology;
    this.selection = [
      ...t.routers.map((e) => ({ kind: 'router' as const, id: e.id })),
      ...t.lans.map((e) => ({ kind: 'lan' as const, id: e.id })),
      ...t.links.map((e) => ({ kind: 'link' as const, id: e.id })),
      ...t.pcs.map((e) => ({ kind: 'pc' as const, id: e.id })),
    ];
  }

  /** Aggiunge un elemento con lo strumento attivo nel punto indicato (coordinate del disegno). */
  addAt(tool: Tool, p: Point, target: ElementRef | null): void {
    const pos = this.view.snap ? snapPoint(p) : p;
    let created: ElementRef | null = null;
    this.edit(
      (t) => {
        if (tool === 'router') created = { kind: 'router', id: addRouter(t, pos) };
        else if (tool === 'lan') {
          // Su un router: la nuova LAN nasce sotto di lui, già collegata
          if (target?.kind === 'router') {
            const r = t.routers.find((x) => x.id === target.id)!;
            const siblings = t.lans.filter((l) => l.routerId === r.id);
            const x = siblings.length ? Math.max(...siblings.map((l) => l.pos.x)) + 180 : r.pos.x;
            created = { kind: 'lan', id: addLan(t, { x, y: r.pos.y + 310 }, r.id) };
          } else created = { kind: 'lan', id: addLan(t, pos) };
        } else if (tool === 'pc') {
          if (target?.kind === 'lan') {
            const l = t.lans.find((x) => x.id === target.id)!;
            const siblings = t.pcs.filter((pc) => pc.lanId === l.id);
            const x = siblings.length ? Math.max(...siblings.map((pc) => pc.pos.x)) + 56 : l.pos.x;
            created = { kind: 'pc', id: addPc(t, { x, y: l.pos.y + 200 }, l.id) };
          } else created = { kind: 'pc', id: addPc(t, pos) };
        }
      },
      { renumber: true },
    );
    if (created) this.selection = [created];
  }

  /**
   * Modifica un campo di un elemento (pannello proprietà e modifica in linea).
   * Restituisce un messaggio d'errore se il valore non è accettabile.
   * Un nome d'interfaccia vuoto torna alla numerazione automatica.
   */
  setField(ref: ElementRef, field: string, raw: string): string | null {
    const value = raw.trim();
    const t = this.topology;
    const iface = (v: string) => (v ? { value: v, auto: false } : { value: '', auto: true });
    if (field === 'name' && !value) return 'Il nome non può essere vuoto.';
    if (field === 'minIP') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 16_777_214) return 'minIP deve essere un intero tra 1 e 16.777.214.';
    }
    if (field === 'color' && !/^#[0-9a-fA-F]{6}$/.test(value)) return 'Colore non valido (formato #rrggbb).';
    this.edit((tt) => {
      switch (ref.kind) {
        case 'router': {
          const r = tt.routers.find((e) => e.id === ref.id);
          if (r && field === 'name') r.name = value;
          break;
        }
        case 'lan': {
          const l = tt.lans.find((e) => e.id === ref.id);
          if (!l) break;
          if (field === 'name') l.name = value;
          else if (field === 'minIP') l.minIP = Number(value);
          else if (field === 'routerIface') l.routerIface = iface(value);
          else if (field === 'areaId') l.areaId = value || null;
          else if (field === 'routerId') {
            l.routerId = value || null;
            l.routerIface = { value: '', auto: true };
          }
          break;
        }
        case 'link': {
          const k = tt.links.find((e) => e.id === ref.id);
          if (!k) break;
          if (field === 'name') k.name = value;
          else if (field === 'ifaceA') k.ifaceA = iface(value);
          else if (field === 'ifaceB') k.ifaceB = iface(value);
          break;
        }
        case 'pc': {
          const p = tt.pcs.find((e) => e.id === ref.id);
          if (!p) break;
          if (field === 'name') p.name = value;
          else if (field === 'iface') p.iface = iface(value);
          else if (field === 'lanId') p.lanId = value || null;
          break;
        }
        case 'area': {
          const a = tt.areas.find((e) => e.id === ref.id);
          if (!a) break;
          if (field === 'name') a.name = value;
          else if (field === 'color') a.color = value.toLowerCase();
          break;
        }
      }
      assignAutoInterfaces(tt);
    });
    void t;
    return null;
  }

  /** Apre la modifica in linea di un campo (doppio clic o pressione prolungata). */
  requestEdit(ref: ElementRef, field: string): void {
    this.selection = [ref];
    this.editRequest = { ref, field, key: Date.now() };
  }

  addArea(): string {
    let id = '';
    this.edit((t) => (id = addArea(t)));
    return id;
  }

  connect(from: ElementRef, to: ElementRef): void {
    const probe = cloneTopology($state.snapshot(this.topology) as Topology);
    const r = connect(probe, from, to);
    if (!r.ok) {
      this.toast(r.message, 'error');
      return;
    }
    this.edit((t) => connect(t, from, to), { renumber: true });
  }

  deleteSelection(): void {
    if (this.selectedCable) {
      const [kind, id, end] = this.selectedCable.split(':');
      this.edit((t) => {
        if (kind === 'link') deleteElements(t, [{ kind: 'link', id }]);
        else disconnect(t, kind as 'lan' | 'pc', id);
      }, { renumber: true });
      void end;
      this.selectedCable = null;
      return;
    }
    if (!this.selection.length) return;
    const refs = [...this.selection];
    this.edit((t) => deleteElements(t, refs), { renumber: true });
    this.selection = [];
  }

  relayout(): void {
    this.edit((t) => autoLayout(t));
    this.fitView();
  }

  renumberNow(): void {
    this.edit((t) => renumber(t));
    this.toast('Domini e PC rinumerati.');
  }

  /* ---- trascinamento: checkpoint all'inizio, posizioni durante, aggancio alla fine ---- */
  private dragStart: { refs: ElementRef[]; start: Map<string, Point>; moved: boolean } | null = null;

  beginDrag(refs: ElementRef[]): void {
    const group = dragGroup(this.topology, refs);
    const start = new Map<string, Point>();
    for (const r of group) {
      const p = positionOf(this.topology, r, this.geometry.linkPos);
      if (p) start.set(refKey(r), { ...p });
    }
    this.dragStart = { refs: group, start, moved: false };
  }

  dragBy(dx: number, dy: number): void {
    const d = this.dragStart;
    if (!d || this.readOnly) return;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 3) return;
      this.checkpoint();
      d.moved = true;
    }
    for (const r of d.refs) {
      const s = d.start.get(refKey(r));
      if (s) setPosition(this.topology, r, { x: s.x + dx, y: s.y + dy });
    }
  }

  endDrag(): void {
    const d = this.dragStart;
    this.dragStart = null;
    if (!d?.moved) return;
    if (this.view.snap && d.refs.length) {
      // Aggancia il primo elemento e sposta il resto del gruppo della stessa quantità
      const first = positionOf(this.topology, d.refs[0], this.geometry.linkPos)!;
      const snapped = snapPoint(first);
      const ox = snapped.x - first.x;
      const oy = snapped.y - first.y;
      for (const r of d.refs) {
        const p = positionOf(this.topology, r, this.geometry.linkPos);
        if (p) setPosition(this.topology, r, { x: p.x + ox, y: p.y + oy });
      }
    }
    this.touch();
  }

  /** Spostamento da tastiera (frecce). */
  nudge(dx: number, dy: number): void {
    if (!this.selection.length) return;
    this.beginDrag(this.selection);
    if (this.dragStart) {
      this.checkpoint();
      this.dragStart.moved = true;
      for (const r of this.dragStart.refs) {
        const s = this.dragStart.start.get(refKey(r));
        if (s) setPosition(this.topology, r, { x: s.x + dx, y: s.y + dy });
      }
      this.dragStart = null;
      this.touch();
    }
  }

  /* ================================================================ */
  /* Vista                                                             */
  /* ================================================================ */

  zoomAt(factor: number, cx = this.canvasSize.w / 2, cy = this.canvasSize.h / 2): void {
    const z = Math.min(4, Math.max(0.15, this.view.zoom * factor));
    const k = z / this.view.zoom;
    this.view.pan = { x: cx - (cx - this.view.pan.x) * k, y: cy - (cy - this.view.pan.y) * k };
    this.view.zoom = z;
  }

  fitView(): void {
    const b = this.geometry.bounds;
    const { w, h } = this.canvasSize;
    if (!b.w || !b.h || w < 50 || h < 50) return;
    const z = Math.min(2, Math.max(0.15, Math.min((w - 40) / b.w, (h - 40) / b.h)));
    this.view.zoom = z;
    this.view.pan = { x: (w - b.w * z) / 2 - b.x * z, y: (h - b.h * z) / 2 - b.y * z };
  }

  resetZoom(): void {
    this.zoomAt(1 / this.view.zoom);
  }

  /** Centra la vista sugli elementi indicati (clic su un errore). */
  focus(refs: ElementRef[]): void {
    const pts = refs.map((r) => (r.kind === 'area' ? this.geometry.areas.find((a) => a.id === r.id) : positionOf(this.topology, r, this.geometry.linkPos)));
    const valid = pts.filter((p): p is Point => !!p && 'x' in p);
    if (!valid.length) return;
    const cx = valid.reduce((s, p) => s + p.x, 0) / valid.length;
    const cy = valid.reduce((s, p) => s + p.y, 0) / valid.length;
    this.view.pan = { x: this.canvasSize.w / 2 - cx * this.view.zoom, y: this.canvasSize.h / 2 - cy * this.view.zoom };
    this.selection = refs.filter((r) => r.kind !== 'area' || true);
  }

  /* ================================================================ */
  /* File                                                              */
  /* ================================================================ */

  get title(): string {
    const name = this.fileName ?? 'Senza titolo';
    return `${this.dirty ? '• ' : ''}${name}${this.readOnly ? ' (sola lettura)' : ''} — NetSketch`;
  }

  serialize(): string {
    return serializeProject(
      {
        topology: $state.snapshot(this.topology) as Topology,
        params: $state.snapshot(this.params) as Params,
        manuallyEdited: this.manuallyEdited,
        view: $state.snapshot(this.view) as ViewState,
        createdAt: this.createdAt,
      },
      this.appVersion,
    );
  }

  /** Chiede se scartare le modifiche non salvate; true = si può procedere. */
  async confirmDiscard(action: string): Promise<boolean> {
    if (!this.dirty) return true;
    return platform().confirm(
      `Le modifiche a «${this.fileName ?? 'Senza titolo'}» non sono state salvate.\nVuoi davvero ${action} e perderle?`,
      'Modifiche non salvate',
      'Scarta le modifiche',
      'Annulla',
    );
  }

  async newDocument(): Promise<void> {
    if (!(await this.confirmDiscard('creare un nuovo progetto'))) return;
    this.history.clear();
    this.historyTick++;
    this.topology = emptyTopology(this.params.startNetwork, this.params.naming);
    this.topology.showAreas = this.params.showAreas;
    this.filePath = null;
    this.fileName = null;
    this.readOnly = false;
    this.createdAt = new Date().toISOString();
    this.manuallyEdited = true;
    this.lastGenKey = generationKey(this.params);
    this.dirty = false;
    this.selection = [];
    this.genError = null;
    this.toast('Nuovo progetto vuoto: usa la palette per aggiungere elementi oppure premi «Genera».');
  }

  /** Carica il contenuto di un file .topo; restituisce false in caso d'errore. */
  loadProject(text: string, path: string | null, name: string, fromRecovery = false): boolean {
    const r = parseProject(text);
    if (!r.ok) {
      void platform().alert(r.error, 'Impossibile aprire il file', 'error');
      return false;
    }
    const p = r.project;
    this.history.clear();
    this.historyTick++;
    this.params = p.params;
    this.lastGenKey = generationKey(p.params);
    this.topology = p.topology;
    this.manuallyEdited = p.manuallyEdited;
    this.view = p.view;
    this.createdAt = p.createdAt;
    this.filePath = fromRecovery ? null : path;
    this.fileName = fromRecovery ? `${name} (recuperato)` : name;
    this.readOnly = r.readOnly;
    this.dirty = fromRecovery;
    this.selection = [];
    this.genError = null;
    for (const w of r.warnings) this.toast(w, 'info');
    if (path && !fromRecovery) this.addRecent(path);
    queueMicrotask(() => this.fitView());
    return true;
  }

  async open(path?: string): Promise<void> {
    if (!(await this.confirmDiscard('aprire un altro file'))) return;
    try {
      if (path) {
        const content = await platform().readTextFile(path);
        this.loadProject(content, path, path.split(/[\\/]/).pop() ?? path);
      } else {
        const f = await platform().openTextFile('Apri progetto', TOPO_FILTERS);
        if (f) this.loadProject(f.content, f.path, f.name);
      }
    } catch (e) {
      this.recent = this.recent.filter((r) => r !== path);
      void platform().savePref('recent', $state.snapshot(this.recent));
      await platform().alert(`Impossibile leggere il file:\n${String(e)}`, 'Errore', 'error');
    }
  }

  async save(saveAs = false): Promise<boolean> {
    const target = saveAs || this.readOnly ? null : this.filePath;
    try {
      const path = await platform().saveTextFile(
        { title: 'Salva progetto', defaultName: this.fileName?.replace(/ \(recuperato\)$/, '') ?? `topologia.${FILE_EXTENSION}`, filters: TOPO_FILTERS, path: target },
        this.serialize(),
      );
      if (!path) return false;
      if (platform().kind === 'tauri') {
        this.filePath = path;
        this.fileName = path.split(/[\\/]/).pop() ?? path;
        this.addRecent(path);
      }
      this.readOnly = false;
      this.dirty = false;
      await platform().clearRecovery();
      this.toast('Progetto salvato.', 'success');
      return true;
    } catch (e) {
      await platform().alert(`Salvataggio non riuscito:\n${String(e)}`, 'Errore', 'error');
      return false;
    }
  }

  private addRecent(path: string): void {
    this.recent = [path, ...this.recent.filter((r) => r !== path)].slice(0, MAX_RECENT);
    void platform().savePref('recent', $state.snapshot(this.recent));
  }

  /* ================================================================ */
  /* Preferenze                                                        */
  /* ================================================================ */

  async loadPrefs(): Promise<void> {
    const pf = platform();
    const saved = await pf.loadPref<Params>('params');
    if (saved) {
      const base = defaultParams();
      this.params = { ...base, ...saved, naming: { ...base.naming, ...(saved.naming ?? {}) } };
      if (validateParams(this.params).length) this.params = base;
    }
    this.recent = (await pf.loadPref<string[]>('recent')) ?? [];
    const ui = await pf.loadPref<{ paramsWidth?: number; showSolution?: boolean; autoRenumber?: boolean; autoUpdate?: boolean; grid?: boolean; snap?: boolean }>('ui');
    if (ui) {
      if (ui.paramsWidth) this.paramsWidth = ui.paramsWidth;
      if (typeof ui.showSolution === 'boolean') this.showSolution = ui.showSolution;
      if (typeof ui.autoRenumber === 'boolean') this.autoRenumber = ui.autoRenumber;
      if (typeof ui.autoUpdate === 'boolean') this.autoUpdate = ui.autoUpdate;
      if (typeof ui.grid === 'boolean') this.view.grid = ui.grid;
      if (typeof ui.snap === 'boolean') this.view.snap = ui.snap;
    }
  }

  savePrefs(): void {
    const pf = platform();
    void pf.savePref('params', $state.snapshot(this.params));
    void pf.savePref('ui', {
      paramsWidth: this.paramsWidth,
      showSolution: this.showSolution,
      autoRenumber: this.autoRenumber,
      autoUpdate: this.autoUpdate,
      grid: this.view.grid,
      snap: this.view.snap,
    });
  }
}

export const app = new AppState();
