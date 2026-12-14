<script lang="ts">
  /** Barra degli strumenti: file, generazione, palette dell'editor, vista, esportazioni. */
  import { app, type Tool } from '../state/app.svelte';
  import Icon from './Icon.svelte';

  let { onexport, onhelp }: { onexport: () => void; onhelp: () => void } = $props();
  const mod = navigator.userAgent.includes('Mac') ? '⌘' : 'Ctrl+';

  const tools: { id: Tool; icon: string; label: string; key: string }[] = [
    { id: 'select', icon: 'select', label: 'Seleziona e sposta', key: 'V' },
    { id: 'router', icon: 'router', label: 'Aggiungi router', key: 'R' },
    { id: 'lan', icon: 'lan', label: 'Aggiungi dominio LAN (clic su un router per collegarlo)', key: 'L' },
    { id: 'pc', icon: 'pc', label: 'Aggiungi PC (clic su una LAN per collegarlo)', key: 'P' },
    { id: 'connect', icon: 'connect', label: 'Collega: trascina da un elemento a un altro', key: 'C' },
  ];
</script>

<header class="toolbar" role="toolbar" aria-label="Strumenti">
  <div class="brand" aria-hidden="true">
    <svg width="22" height="22" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="6" fill="#1d4a86" /><path d="M7 15h10M12 7v8M7 15v2M17 15v2M12 7" stroke="#fff" stroke-width="2" stroke-linecap="round" /></svg>
    <span class="lbl">NetSketch</span>
  </div>

  <div class="group">
    <button class="btn icon" title="Nuovo ({mod}N)" aria-label="Nuovo progetto" onclick={() => app.newDocument()}><Icon name="new" /></button>
    <button class="btn icon" title="Apri ({mod}O)" aria-label="Apri progetto" onclick={() => app.open()}><Icon name="open" /></button>
    <button class="btn icon" title="Salva ({mod}S)" aria-label="Salva progetto" onclick={() => app.save()}><Icon name="save" /></button>
  </div>

  <div class="group">
    <button class="btn primary" aria-label="Genera" title="Genera una topologia casuale ({mod}G)" onclick={() => app.generate()} disabled={app.paramErrors.length > 0}>
      <Icon name="play" size={16} /> Genera
    </button>
    <label class="seed">
      <span>Seed</span>
      <input type="number" min="0" value={app.params.seed} aria-label="Seed"
        oninput={(e) => (app.params.seed = Number((e.currentTarget as HTMLInputElement).value))} />
    </label>
    <button class="btn icon" title="Nuovo seed casuale" aria-label="Nuovo seed casuale e genera" onclick={() => app.newSeedAndGenerate()}><Icon name="dice" /></button>
  </div>

  <div class="group" role="radiogroup" aria-label="Strumento dell'editor">
    {#each tools as tl}
      <button class="btn icon" class:active={app.tool === tl.id} role="radio" aria-checked={app.tool === tl.id}
        title="{tl.label} ({tl.key})" aria-label={tl.label} onclick={() => (app.tool = tl.id)}>
        <Icon name={tl.icon} />
      </button>
    {/each}
    <button class="btn icon" title="Elimina selezione (Canc)" aria-label="Elimina selezione" disabled={!app.selection.length && !app.selectedCable}
      onclick={() => app.deleteSelection()}><Icon name="trash" /></button>
  </div>

  <div class="group">
    <button class="btn icon" title="Annulla ({mod}Z)" aria-label="Annulla" disabled={!app.canUndo} onclick={() => app.undo()}><Icon name="undo" /></button>
    <button class="btn icon" title="Ripristina ({mod}{mod === '⌘' ? '⇧Z' : 'Y'})" aria-label="Ripristina" disabled={!app.canRedo} onclick={() => app.redo()}><Icon name="redo" /></button>
    <button class="btn icon" title="Riordina layout ({mod}L)" aria-label="Riordina layout" onclick={() => app.relayout()}><Icon name="layout" /></button>
    <button class="btn icon" title="Rinumera BD e PC" aria-label="Rinumera domini e PC" onclick={() => app.renumberNow()}><Icon name="renumber" /></button>
  </div>

  <div class="group">
    <button class="btn icon" class:active={app.view.grid} aria-pressed={app.view.grid} title="Griglia" aria-label="Griglia"
      onclick={() => ((app.view.grid = !app.view.grid), app.savePrefs())}><Icon name="grid" /></button>
    <button class="btn icon" class:active={app.view.snap} aria-pressed={app.view.snap} title="Aggancio alla griglia" aria-label="Aggancio alla griglia"
      onclick={() => ((app.view.snap = !app.view.snap), app.savePrefs())}><Icon name="magnet" /></button>
    <button class="btn icon" class:active={app.params.showAreas} aria-pressed={app.params.showAreas} title="Mostra le aree" aria-label="Mostra le aree"
      onclick={() => (app.params.showAreas = !app.params.showAreas)}><Icon name="area" /></button>
    <button class="btn icon" title="Riduci" aria-label="Riduci" onclick={() => app.zoomAt(1 / 1.2)}><Icon name="zoomOut" /></button>
    <button class="btn zoom" title="Dimensioni reali" aria-label="Zoom al 100%" onclick={() => app.resetZoom()}>{Math.round(app.view.zoom * 100)}%</button>
    <button class="btn icon" title="Ingrandisci" aria-label="Ingrandisci" onclick={() => app.zoomAt(1.2)}><Icon name="zoomIn" /></button>
    <button class="btn icon" title="Adatta alla finestra" aria-label="Adatta alla finestra" onclick={() => app.fitView()}><Icon name="fit" /></button>
  </div>

  <div class="spacer"></div>

  <div class="group">
    <button class="btn" aria-label="Esporta" onclick={onexport} title="Esporta immagine, soluzione o Moodle ({mod}E)"><Icon name="export" size={16} /> <span class="lbl">Esporta</span></button>
    <button class="btn" class:active={app.showSolution} aria-pressed={app.showSolution} aria-label="Soluzione" title="Soluzione — vista docente ({mod}⇧D)"
      onclick={() => ((app.showSolution = !app.showSolution), app.savePrefs())}><Icon name="solution" size={16} /> <span class="lbl">Soluzione</span></button>
    <button class="btn icon" title="Guida rapida (F1)" aria-label="Guida rapida" onclick={onhelp}><Icon name="help" /></button>
  </div>
</header>

<style>
  .toolbar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 700;
    font-size: 15px;
    margin-right: 4px;
  }
  .group {
    display: flex;
    gap: 4px;
    align-items: center;
    padding-right: 8px;
    border-right: 1px solid var(--border);
  }
  .group:last-child {
    border-right: 0;
    padding-right: 0;
  }
  .spacer {
    flex: 1;
  }
  .seed {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-2);
    font-size: 12px;
    font-weight: 600;
  }
  .seed input {
    width: 92px;
    height: 32px;
    padding: 0 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--panel);
  }
  .zoom {
    min-width: 58px;
    justify-content: center;
    font-variant-numeric: tabular-nums;
  }
  /* Su finestre strette le etichette spariscono e restano le icone
     (il nome resta disponibile come aria-label e tooltip). */
  @media (max-width: 1560px) {
    .lbl {
      display: none;
    }
  }
  @media (pointer: coarse) {
    .toolbar :global(.btn) {
      height: 42px;
      min-width: 42px;
    }
  }
</style>
