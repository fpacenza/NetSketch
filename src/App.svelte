<script lang="ts">
  /**
   * Componente principale: avvio, menu nativo, scorciatoie, chiusura con conferma,
   * salvataggio di recupero periodico e apertura dei file .topo dal sistema.
   */
  import { untrack } from 'svelte';
  import Canvas from './lib/components/canvas/Canvas.svelte';
  import ExportDialog from './lib/components/dialogs/ExportDialog.svelte';
  import HelpDialog from './lib/components/dialogs/HelpDialog.svelte';
  import ParamsPanel from './lib/components/panels/ParamsPanel.svelte';
  import PropertiesPanel from './lib/components/panels/PropertiesPanel.svelte';
  import SolutionPanel from './lib/components/panels/SolutionPanel.svelte';
  import StatusBar from './lib/components/StatusBar.svelte';
  import Toolbar from './lib/components/Toolbar.svelte';
  import { initPlatform, platform, type MenuAction } from './lib/platform';
  import { app } from './lib/state/app.svelte';
  import { copyImage, copyTables } from './lib/state/exports';

  let ready = $state(false);
  let exportTab = $state<null | 'image' | 'pdf' | 'solution' | 'moodle' | 'bulk'>(null);
  let helpOpen = $state(false);

  const AUTOSAVE_MS = 60_000;

  /* ---------------- avvio ---------------- */
  $effect(() => {
    let timer: ReturnType<typeof setInterval>;
    untrack(() => {
      void (async () => {
        const pf = await initPlatform();
        app.appVersion = await pf.appVersion().catch(() => app.appVersion);
        await app.loadPrefs();

        // Ripristino dopo una chiusura imprevista
        let restored = false;
        if (await pf.previousSessionCrashed()) {
          const content = await pf.readRecovery();
          if (content && (await pf.confirm(
            'NetSketch non è stato chiuso correttamente l\'ultima volta.\nVuoi ripristinare il lavoro non salvato?',
            'Ripristino', 'Ripristina', 'Ignora',
          ))) restored = app.loadProject(content, null, 'Progetto', true);
        }
        if (!restored) await pf.clearRecovery();
        await pf.markSessionOpen();

        let opened = false;
        await pf.onOpenFile((path) => {
          opened = true;
          void app.open(path);
        });
        if (!restored && !opened) app.generate(false), (app.dirty = false);

        pf.onCloseRequested(async () => {
          if (app.dirty && !(await pf.confirm(
            'Ci sono modifiche non salvate.\nVuoi uscire senza salvarle?', 'Esci da NetSketch', 'Esci senza salvare', 'Annulla',
          ))) return false;
          app.savePrefs();
          await pf.clearRecovery();
          await pf.markSessionClosed();
          return true;
        });

        timer = setInterval(() => {
          if (app.dirty) void pf.writeRecovery(app.serialize());
        }, AUTOSAVE_MS);

        if (app.autoUpdate) void checkUpdates(true);
        ready = true;
      })();
    });
    return () => clearInterval(timer);
  });

  /* ---------------- titolo della finestra ---------------- */
  $effect(() => {
    const title = app.title;
    if (ready) void platform().setTitle(title, app.dirty);
  });

  /* ---------------- parametri: anteprima in tempo reale e preferenze ---------------- */
  $effect(() => {
    JSON.stringify(app.params); // dipendenza profonda
    if (!ready) return;
    const id = setTimeout(() => {
      app.onParamsChanged();
      app.savePrefs();
    }, 180);
    return () => clearTimeout(id);
  });

  /* ---------------- menu nativo ---------------- */
  $effect(() => {
    const state = {
      recent: [...app.recent],
      canUndo: app.canUndo,
      canRedo: app.canRedo,
      grid: app.view.grid,
      snap: app.view.snap,
      areas: app.params.showAreas,
      solution: app.showSolution,
    };
    if (!ready) return;
    const id = setTimeout(() => void platform().installMenu(state, runAction).catch(() => {}), 120);
    return () => clearTimeout(id);
  });

  /* ---------------- azioni (menu e scorciatoie) ---------------- */
  function inTextField(): boolean {
    const el = document.activeElement;
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable);
  }

  async function checkUpdates(silent: boolean) {
    try {
      const u = await platform().checkForUpdates();
      if (!u) {
        if (!silent) await platform().alert('Stai usando la versione più recente di NetSketch.', 'Aggiornamenti');
        return;
      }
      if (await platform().confirm(`È disponibile NetSketch ${u.version}.\n\n${u.notes}\n\nVuoi installarla ora? L'app verrà riavviata.`, 'Aggiornamento disponibile', 'Installa', 'Più tardi')) {
        if (await app.confirmDiscard('riavviare per l\'aggiornamento')) await u.install();
      }
    } catch (e) {
      if (!silent) await platform().alert(`Impossibile controllare gli aggiornamenti:\n${String(e)}`, 'Aggiornamenti', 'warning');
    }
  }

  async function runAction(a: MenuAction, arg?: string) {
    // Nei campi di testo le voci Modifica agiscono sul testo, non sulla topologia
    if (inTextField() && (a === 'undo' || a === 'redo' || a === 'selectAll')) {
      document.execCommand(a === 'selectAll' ? 'selectAll' : a);
      return;
    }
    switch (a) {
      case 'new': return app.newDocument();
      case 'open': return app.open(arg);
      case 'save': return void app.save();
      case 'saveAs': return void app.save(true);
      case 'quit': return platform().quit();
      case 'undo': return app.undo();
      case 'redo': return app.redo();
      case 'delete': return app.deleteSelection();
      case 'selectAll': return app.selectAll();
      case 'generate': return void app.generate();
      case 'relayout': return app.relayout();
      case 'renumber': return app.renumberNow();
      case 'zoomIn': return app.zoomAt(1.2);
      case 'zoomOut': return app.zoomAt(1 / 1.2);
      case 'zoomReset': return app.resetZoom();
      case 'zoomFit': return app.fitView();
      case 'toggleGrid': app.view.grid = !app.view.grid; return app.savePrefs();
      case 'toggleSnap': app.view.snap = !app.view.snap; return app.savePrefs();
      case 'toggleAreas': app.params.showAreas = !app.params.showAreas; return;
      case 'toggleSolution': app.showSolution = !app.showSolution; return app.savePrefs();
      case 'exportImage': exportTab = 'image'; return;
      case 'exportCsv': exportTab = 'solution'; return;
      case 'exportPdf': exportTab = 'pdf'; return;
      case 'exportMoodle': exportTab = 'moodle'; return;
      case 'exportMoodleBulk': exportTab = 'bulk'; return;
      case 'copyImage':
        try {
          await copyImage($state.snapshot(app.topology), 2, 'white');
          app.toast('Immagine copiata negli appunti.', 'success');
        } catch (e) {
          app.toast(`Copia non riuscita: ${String(e)}`, 'error');
        }
        return;
      case 'copyTables':
        try {
          await copyTables($state.snapshot(app.topology));
          app.toast('Tabelle copiate negli appunti.', 'success');
        } catch (e) {
          app.toast(`Copia non riuscita: ${String(e)}`, 'error');
        }
        return;
      case 'guide': helpOpen = true; return;
      case 'about':
        return platform().alert(
          `NetSketch ${app.appVersion}\nGeneratore ed editor di topologie per esercizi di subnetting VLSM e supernetting.\nFunziona interamente offline.`,
          'Informazioni su NetSketch',
        );
      case 'checkUpdates': return checkUpdates(false);
    }
  }

  /**
   * Scorciatoie da tastiera. In Tauri quelle con Ctrl/Cmd e F1 sono gestite dal
   * menu nativo (che le intercetta prima della pagina); qui restano le lettere
   * degli strumenti e, nel browser, tutte le scorciatoie.
   */
  function onkeydown(e: KeyboardEvent) {
    const mod = platform().isMac ? e.metaKey : e.ctrlKey;
    const native = platform().kind === 'tauri';
    if (!mod && !e.altKey && !inTextField() && !exportTab && !helpOpen) {
      const tools: Record<string, typeof app.tool> = { v: 'select', r: 'router', l: 'lan', p: 'pc', c: 'connect' };
      const tl = tools[e.key.toLowerCase()];
      if (tl) {
        app.tool = tl;
        e.preventDefault();
        return;
      }
    }
    if (native) return;
    const k = e.key.toLowerCase();
    let action: MenuAction | null = null;
    if (e.key === 'F1') action = 'guide';
    else if (mod && e.shiftKey && k === 's') action = 'saveAs';
    else if (mod && e.shiftKey && k === 'z') action = 'redo';
    else if (mod && e.shiftKey && k === 'd') action = 'toggleSolution';
    else if (mod && !e.shiftKey) {
      action = ({ n: 'new', o: 'open', s: 'save', z: 'undo', y: 'redo', g: 'generate', l: 'relayout', e: 'exportImage', p: 'exportPdf', '=': 'zoomIn', '+': 'zoomIn', '-': 'zoomOut', '0': 'zoomReset', '9': 'zoomFit' } as Record<string, MenuAction>)[k] ?? null;
    }
    if (!action) return;
    if (inTextField() && (action === 'undo' || action === 'redo')) return;
    e.preventDefault();
    void runAction(action);
  }
</script>

<svelte:window {onkeydown} />

<div class="app">
  <Toolbar onexport={() => (exportTab = 'image')} onhelp={() => (helpOpen = true)} />
  <div class="main">
    <ParamsPanel />
    <div class="center">
      <Canvas />
      <PropertiesPanel />
      {#if app.readOnly}
        <div class="banner" role="status">File in sola lettura: usa «Salva con nome» per modificarlo.</div>
      {/if}
    </div>
    {#if app.showSolution}
      <SolutionPanel />
    {/if}
  </div>
  <StatusBar />
</div>

<div class="toasts" aria-live="polite">
  {#each app.toasts as t (t.id)}
    <div class="toast {t.kind}" role={t.kind === 'error' ? 'alert' : 'status'}>{t.text}</div>
  {/each}
</div>

{#if exportTab}
  <ExportDialog initialTab={exportTab} onclose={() => (exportTab = null)} />
{/if}
{#if helpOpen}
  <HelpDialog onclose={() => (helpOpen = false)} />
{/if}

<style>
  .app {
    display: flex;
    flex-direction: column;
    height: 100vh;
  }
  .main {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .center {
    position: relative;
    flex: 1;
    display: flex;
    min-width: 0;
  }
  .banner {
    position: absolute;
    left: 50%;
    top: 12px;
    transform: translateX(-50%);
    background: var(--warn-soft);
    color: var(--warn);
    padding: 6px 12px;
    border-radius: 8px;
    font-weight: 600;
    box-shadow: var(--shadow);
  }
  .toasts {
    position: fixed;
    left: 50%;
    bottom: 48px;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 100;
    pointer-events: none;
  }
  .toast {
    background: var(--text);
    color: var(--bg);
    padding: 9px 14px;
    border-radius: 10px;
    box-shadow: var(--shadow);
    max-width: 560px;
    font-weight: 500;
  }
  .toast.error {
    background: var(--danger);
    color: #fff;
  }
  .toast.success {
    background: var(--ok);
    color: #fff;
  }
</style>
