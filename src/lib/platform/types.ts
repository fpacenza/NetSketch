/**
 * Contratto tra l'interfaccia e il sistema ospite.
 * Esistono due implementazioni: Tauri (desktop) e browser (sviluppo e futura
 * versione web). Il resto dell'app usa solo questa interfaccia.
 */

export interface FileFilter {
  name: string;
  extensions: string[];
}

export interface OpenedFile {
  /** Percorso assoluto (desktop) o null (browser). */
  path: string | null;
  name: string;
  content: string;
}

export interface SaveOptions {
  title: string;
  defaultName: string;
  filters: FileFilter[];
  /** Se indicato, salva direttamente su questo percorso senza dialogo. */
  path?: string | null;
}

export type MenuAction =
  | 'new'
  | 'open'
  | 'save'
  | 'saveAs'
  | 'quit'
  | 'undo'
  | 'redo'
  | 'delete'
  | 'selectAll'
  | 'generate'
  | 'relayout'
  | 'renumber'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'zoomFit'
  | 'toggleGrid'
  | 'toggleSnap'
  | 'toggleAreas'
  | 'toggleSolution'
  | 'exportImage'
  | 'copyImage'
  | 'exportCsv'
  | 'exportPdf'
  | 'copyTables'
  | 'exportMoodle'
  | 'exportMoodleBulk'
  | 'guide'
  | 'checkUpdates'
  | 'about';

export interface MenuState {
  recent: string[];
  canUndo: boolean;
  canRedo: boolean;
  grid: boolean;
  snap: boolean;
  areas: boolean;
  solution: boolean;
}

export interface UpdateInfo {
  version: string;
  notes: string;
  install: () => Promise<void>;
}

export interface Platform {
  readonly kind: 'tauri' | 'web';
  readonly isMac: boolean;

  appVersion(): Promise<string>;

  openTextFile(title: string, filters: FileFilter[]): Promise<OpenedFile | null>;
  readTextFile(path: string): Promise<string>;
  /** Restituisce il percorso salvato (o il nome, nel browser); null se annullato. */
  saveTextFile(opts: SaveOptions, content: string): Promise<string | null>;
  saveBinaryFile(opts: SaveOptions, data: Uint8Array): Promise<string | null>;

  /** SVG → PNG. Su desktop con resvg (identico su ogni sistema), nel browser con il canvas. */
  rasterizeSvg(svg: string, scale: number, width: number, height: number): Promise<Uint8Array>;
  /**
   * Pagine SVG (A4, impaginate dal core) → PDF. Su desktop crea un PDF
   * vettoriale con krilla e chiede dove salvarlo; nel browser apre la finestra
   * di stampa (dove si sceglie «Salva come PDF»). Null se annullato.
   */
  savePdf(opts: SaveOptions, pages: string[], title: string): Promise<string | null>;
  copyImage(png: Uint8Array): Promise<void>;
  copyText(text: string, html?: string): Promise<void>;

  loadPref<T>(key: string): Promise<T | null>;
  savePref(key: string, value: unknown): Promise<void>;

  setTitle(title: string, edited: boolean): Promise<void>;
  confirm(message: string, title: string, okLabel?: string, cancelLabel?: string): Promise<boolean>;
  alert(message: string, title: string, kind?: 'info' | 'warning' | 'error'): Promise<void>;

  /** Il gestore restituisce true se la finestra può chiudersi. */
  onCloseRequested(handler: () => Promise<boolean>): void;
  quit(): Promise<void>;

  /** Salvataggio di recupero (cartella dati dell'app). */
  writeRecovery(content: string): Promise<void>;
  readRecovery(): Promise<string | null>;
  clearRecovery(): Promise<void>;
  /** Vero se la sessione precedente non si è chiusa regolarmente. */
  previousSessionCrashed(): Promise<boolean>;
  markSessionOpen(): Promise<void>;
  markSessionClosed(): Promise<void>;

  installMenu(state: MenuState, onAction: (a: MenuAction, arg?: string) => void): Promise<void>;
  /** File .topo aperti con doppio clic (all'avvio o con l'app già aperta). */
  onOpenFile(cb: (path: string) => void): Promise<void>;

  checkForUpdates(): Promise<UpdateInfo | null>;
}
