/**
 * Implementazione desktop con i plugin ufficiali di Tauri 2.
 * È l'UNICO modulo dell'app che importa @tauri-apps/*.
 */
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { appDataDir, join } from '@tauri-apps/api/path';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { writeHtml, writeImage, writeText } from '@tauri-apps/plugin-clipboard-manager';
import { ask, message, open, save } from '@tauri-apps/plugin-dialog';
import { exists, mkdir, readTextFile, remove, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { relaunch } from '@tauri-apps/plugin-process';
import { load, type Store } from '@tauri-apps/plugin-store';
import { check } from '@tauri-apps/plugin-updater';
import { buildMenu } from './menu';
import type { FileFilter, Platform, SaveOptions } from './types';

let storePromise: Promise<Store> | null = null;
function store(): Promise<Store> {
  storePromise ??= load('settings.json', { autoSave: 400, defaults: {} });
  return storePromise;
}

async function recoveryDir(): Promise<string> {
  const dir = await join(await appDataDir(), 'recovery');
  if (!(await exists(dir))) await mkdir(dir, { recursive: true });
  return dir;
}
const recoveryFile = async () => join(await recoveryDir(), 'autosave.topo');
const sessionMarker = async () => join(await recoveryDir(), 'session.lock');

async function pickSavePath(opts: SaveOptions): Promise<string | null> {
  if (opts.path) return opts.path;
  return save({ title: opts.title, defaultPath: opts.defaultName, filters: opts.filters });
}

const isMac = /Mac/.test(navigator.userAgent);

export const tauriPlatform: Platform = {
  kind: 'tauri',
  isMac,

  appVersion: () => getVersion(),

  async openTextFile(title: string, filters: FileFilter[]) {
    const path = await open({ title, filters, multiple: false, directory: false });
    if (!path || Array.isArray(path)) return null;
    return { path, name: path.split(/[\\/]/).pop() ?? path, content: await readTextFile(path) };
  },

  readTextFile: (path: string) => readTextFile(path),

  async saveTextFile(opts, content) {
    const path = await pickSavePath(opts);
    if (!path) return null;
    await writeTextFile(path, content);
    return path;
  },

  async saveBinaryFile(opts, data) {
    const path = await pickSavePath(opts);
    if (!path) return null;
    await writeFile(path, data);
    return path;
  },

  async rasterizeSvg(svg: string, scale: number) {
    // Rasterizzazione in Rust con resvg e font incorporati: PNG identico su ogni sistema
    const buf = await invoke<ArrayBuffer>('rasterize_svg', { svg, scale });
    return new Uint8Array(buf);
  },

  async savePdf(opts: SaveOptions, pages: string[], title: string) {
    // Prima si chiede dove salvare, poi si crea il PDF: se l'utente annulla non si lavora inutilmente
    const path = await pickSavePath(opts);
    if (!path) return null;
    const buf = await invoke<ArrayBuffer>('svgs_to_pdf', { pages, title });
    await writeFile(path, new Uint8Array(buf));
    return path;
  },

  copyImage: (png: Uint8Array) => writeImage(png),

  async copyText(text: string, html?: string) {
    if (html) await writeHtml(html, text);
    else await writeText(text);
  },

  async loadPref<T>(key: string) {
    const v = await (await store()).get<T>(key);
    return v ?? null;
  },

  async savePref(key: string, value: unknown) {
    await (await store()).set(key, value);
  },

  async setTitle(title: string) {
    await getCurrentWindow().setTitle(title);
  },

  confirm: (msg, title, okLabel = 'OK', cancelLabel = 'Annulla') => ask(msg, { title, kind: 'warning', okLabel, cancelLabel }),

  async alert(msg, title, kind = 'info') {
    await message(msg, { title, kind });
  },

  onCloseRequested(handler) {
    const win = getCurrentWindow();
    void win.onCloseRequested(async (event) => {
      event.preventDefault();
      if (await handler()) await win.destroy();
    });
  },

  async quit() {
    await getCurrentWindow().close();
  },

  async writeRecovery(content: string) {
    await writeTextFile(await recoveryFile(), content);
  },
  async readRecovery() {
    const f = await recoveryFile();
    return (await exists(f)) ? readTextFile(f) : null;
  },
  async clearRecovery() {
    const f = await recoveryFile();
    if (await exists(f)) await remove(f);
  },
  async previousSessionCrashed() {
    return exists(await sessionMarker());
  },
  async markSessionOpen() {
    await writeTextFile(await sessionMarker(), new Date().toISOString());
  },
  async markSessionClosed() {
    const f = await sessionMarker();
    if (await exists(f)) await remove(f);
  },

  installMenu: (state, onAction) => buildMenu(state, onAction, isMac),

  async onOpenFile(cb) {
    // File passati all'avvio (Windows/Linux: argomenti; macOS: evento «Opened»)
    await listen<string>('open-file', (e) => cb(e.payload));
    const pending = await invoke<string[]>('take_opened_files');
    for (const p of pending) cb(p);
  },

  async checkForUpdates() {
    // Il plugin updater è registrato solo se la build ha una chiave pubblica
    // di firma (vedi docs/FIRMA-E-DISTRIBUZIONE.md).
    if (!(await invoke<boolean>('updater_available'))) {
      throw new Error('Gli aggiornamenti automatici non sono attivi in questa versione. Scarica le nuove versioni dalla pagina delle release.');
    }
    const update = await check();
    if (!update) return null;
    return {
      version: update.version,
      notes: update.body ?? '',
      install: async () => {
        await update.downloadAndInstall();
        await relaunch();
      },
    };
  },
};
