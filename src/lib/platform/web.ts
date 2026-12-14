/**
 * Implementazione per il browser: usata con `npm run dev` senza Tauri e pronta
 * per la futura versione web. Dialoghi e file passano per le API standard.
 */
import type { FileFilter, OpenedFile, Platform, SaveOptions } from './types';

function download(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PREFIX = 'netsketch:';

export const webPlatform: Platform = {
  kind: 'web',
  isMac: /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),

  async appVersion() {
    return '0.1.0-web';
  },

  openTextFile(_title: string, filters: FileFilter[]): Promise<OpenedFile | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(',');
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        resolve({ path: null, name: file.name, content: await file.text() });
      };
      input.oncancel = () => resolve(null);
      input.click();
    });
  },

  async readTextFile() {
    throw new Error('Nel browser non è possibile leggere un percorso arbitrario.');
  },

  async saveTextFile(opts: SaveOptions, content: string) {
    download(opts.defaultName, new Blob([content], { type: 'text/plain;charset=utf-8' }));
    return opts.defaultName;
  },

  async saveBinaryFile(opts: SaveOptions, data: Uint8Array) {
    download(opts.defaultName, new Blob([data as BlobPart]));
    return opts.defaultName;
  },

  async savePdf(opts: SaveOptions, pages: string[], title: string) {
    // Nel browser non c'è un motore PDF: si stampa un iframe con le pagine A4
    // e l'utente sceglie «Salva come PDF» nella finestra di stampa.
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0';
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    frame.srcdoc =
      `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${esc(title)}</title><style>` +
      '@page{size:A4 landscape;margin:0}html,body{margin:0}' +
      '.p{width:297mm;height:210mm;overflow:hidden;break-after:page}.p:last-child{break-after:auto}.p svg{width:100%;height:100%;display:block}' +
      `</style></head><body>${pages.map((p) => `<div class="p">${p}</div>`).join('')}</body></html>`;
    document.body.appendChild(frame);
    await new Promise<void>((r) => frame.addEventListener('load', () => r(), { once: true }));
    await frame.contentDocument?.fonts?.ready;
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 60_000);
    return opts.defaultName;
  },

  async rasterizeSvg(svg: string, scale: number, width: number, height: number) {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error('Impossibile convertire il disegno in PNG.'));
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/png'));
      return new Uint8Array(await blob.arrayBuffer());
    } finally {
      URL.revokeObjectURL(url);
    }
  },

  async copyImage(png: Uint8Array) {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([png as BlobPart], { type: 'image/png' }) })]);
  },

  async copyText(text: string, html?: string) {
    if (html && 'ClipboardItem' in window) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        }),
      ]);
    } else await navigator.clipboard.writeText(text);
  },

  async loadPref<T>(key: string) {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? null : (JSON.parse(raw) as T);
  },

  async savePref(key: string, value: unknown) {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  },

  async setTitle(title: string) {
    document.title = title;
  },

  async confirm(message: string) {
    return window.confirm(message);
  },

  async alert(message: string) {
    window.alert(message);
  },

  onCloseRequested(handler) {
    // Nel browser si può solo chiedere conferma con il dialogo standard
    window.addEventListener('beforeunload', (e) => {
      void handler;
      if (document.title.startsWith('•')) e.preventDefault();
    });
  },

  async quit() {
    window.close();
  },

  async writeRecovery(content: string) {
    localStorage.setItem(PREFIX + 'recovery', content);
  },
  async readRecovery() {
    return localStorage.getItem(PREFIX + 'recovery');
  },
  async clearRecovery() {
    localStorage.removeItem(PREFIX + 'recovery');
  },
  async previousSessionCrashed() {
    return localStorage.getItem(PREFIX + 'session') === 'open';
  },
  async markSessionOpen() {
    localStorage.setItem(PREFIX + 'session', 'open');
    window.addEventListener('pagehide', () => localStorage.setItem(PREFIX + 'session', 'closed'));
  },
  async markSessionClosed() {
    localStorage.setItem(PREFIX + 'session', 'closed');
  },

  async installMenu() {
    // Nessun menu nativo nel browser: i comandi sono nella barra degli strumenti
  },
  async onOpenFile() {},
  async checkForUpdates() {
    return null;
  },
};
