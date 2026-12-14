<script lang="ts">
  /**
   * Esportazioni: immagine (SVG/PNG, scala, sfondo), PDF, soluzione, Moodle
   * (domanda singola o varianti in blocco).
   */
  import { app } from '../../state/app.svelte';
  import {
    copyImage,
    copyTables,
    DEFAULT_MOODLE,
    savePdf,
    saveCsv,
    saveImage,
    saveMoodleBulk,
    saveMoodleSingle,
    type Background,
  } from '../../state/exports';
  import { DEFAULT_REPORT_TITLE } from '../../core';
  import { platform } from '../../platform';
  import Icon from '../Icon.svelte';
  import Modal from './Modal.svelte';

  let { onclose, initialTab = 'image' }: { onclose: () => void; initialTab?: 'image' | 'pdf' | 'solution' | 'moodle' | 'bulk' } = $props();

  // svelte-ignore state_referenced_locally
  let tab = $state(initialTab);
  let format = $state<'png' | 'svg'>('png');
  let scale = $state(2);
  let background = $state<Background>('transparent');
  let busy = $state(false);
  let progress = $state('');

  const desktop = platform().kind === 'tauri';
  let pdfTitle = $state(DEFAULT_REPORT_TITLE);
  let pdfSolution = $state(true);

  let moodle = $state({ ...DEFAULT_MOODLE });
  let bulkK = $state(10);
  // svelte-ignore state_referenced_locally
  let bulkSeed = $state(app.params.seed);

  const snapshot = () => $state.snapshot(app.topology);
  const hasContent = $derived(app.topology.routers.length > 0 || app.topology.lans.length > 0);

  async function run(fn: () => Promise<void>) {
    busy = true;
    try {
      await fn();
    } catch (e) {
      app.toast(`Operazione non riuscita: ${String(e)}`, 'error');
    } finally {
      busy = false;
      progress = '';
    }
  }

  const doSave = () =>
    run(async () => {
      const p = await saveImage(snapshot(), app.fileName, format, scale, background);
      if (p) app.toast(`Immagine ${format.toUpperCase()} esportata.`, 'success');
    });
  const doCopy = () =>
    run(async () => {
      await copyImage(snapshot(), scale, background === 'transparent' ? 'white' : background);
      app.toast("Immagine copiata negli appunti: incollala in Word o nell'editor di Moodle.", 'success');
    });
  const doPdf = () =>
    run(async () => {
      progress = 'Creazione del PDF…';
      const p = await savePdf(snapshot(), app.fileName, { title: pdfTitle, includeSolution: pdfSolution });
      if (p && desktop) app.toast(pdfSolution ? 'PDF con la soluzione esportato.' : 'PDF della traccia esportato.', 'success');
    });
  const doTables = () =>
    run(async () => {
      await copyTables(snapshot());
      app.toast('Tabelle della soluzione copiate negli appunti.', 'success');
    });
  const doCsv = () =>
    run(async () => {
      if (await saveCsv(snapshot(), app.fileName)) app.toast('Soluzione esportata in CSV.', 'success');
    });
  const doMoodle = () =>
    run(async () => {
      if (await saveMoodleSingle(snapshot(), app.fileName, $state.snapshot(moodle), app.params.seed)) app.toast('Domanda Moodle esportata.', 'success');
    });
  const doBulk = () =>
    run(async () => {
      const r = await saveMoodleBulk($state.snapshot(app.params), bulkK, bulkSeed, $state.snapshot(moodle), (d, n) => (progress = `Variante ${d} di ${n}…`));
      if (r.path) app.toast(`${r.count} varianti esportate in un unico file XML${r.skipped ? ` (${r.skipped} seed scartati perché doppi o non validi)` : ''}.`, 'success');
      else if (!r.count) app.toast('Nessuna variante valida con questi parametri.', 'error');
    });
</script>

<Modal title="Esporta" {onclose} width={640}>
  <div class="tabs" role="tablist">
    {#each [['image', 'Immagine'], ['pdf', 'PDF'], ['solution', 'Soluzione'], ['moodle', 'Moodle'], ['bulk', 'Varianti in blocco']] as [id, label]}
      <button role="tab" aria-selected={tab === id} class:active={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
    {/each}
  </div>

  {#if tab === 'image'}
    <div class="grid">
      <fieldset>
        <legend class="field-label">Formato</legend>
        <label class="check"><input type="radio" bind:group={format} value="png" /> PNG ad alta risoluzione</label>
        <label class="check"><input type="radio" bind:group={format} value="svg" /> SVG vettoriale (font incorporati)</label>
      </fieldset>
      <fieldset disabled={format === 'svg'}>
        <legend class="field-label">Scala del PNG</legend>
        {#each [1, 2, 3] as s}<label class="check"><input type="radio" bind:group={scale} value={s} /> {s}x</label>{/each}
      </fieldset>
      <fieldset>
        <legend class="field-label">Sfondo</legend>
        <label class="check"><input type="radio" bind:group={background} value="transparent" /> Trasparente</label>
        <label class="check"><input type="radio" bind:group={background} value="white" /> Bianco</label>
      </fieldset>
    </div>
    <p class="hint">Il PNG viene generato con i font incorporati nell'app: è identico su Windows, macOS e Linux. Negli appunti l'immagine ha sempre lo sfondo bianco, che Word e Moodle gestiscono meglio.</p>
    <div class="actions">
      <button class="btn" disabled={busy || !hasContent} onclick={doCopy}><Icon name="copy" size={15} /> Copia negli appunti</button>
      <button class="btn primary" disabled={busy || !hasContent} onclick={doSave}><Icon name="export" size={15} /> Salva…</button>
    </div>
  {:else if tab === 'pdf'}
    <div class="field">
      <label for="pdf-title">Titolo del documento</label>
      <input id="pdf-title" bind:value={pdfTitle} placeholder={DEFAULT_REPORT_TITLE} />
    </div>
    <fieldset>
      <legend class="field-label">Contenuto</legend>
      <label class="check"><input type="radio" bind:group={pdfSolution} value={true} /> Traccia e soluzione (versione docente)</label>
      <label class="check"><input type="radio" bind:group={pdfSolution} value={false} /> Solo la traccia (da consegnare agli studenti)</label>
    </fieldset>
    <p class="hint">
      A4 orizzontale. La prima pagina contiene il disegno della topologia; con la soluzione seguono strategia di allocazione,
      domini, supernet, indirizzi delle interfacce e dei PC, tabelle di instradamento e blocco minimo.
      {#if desktop}Il PDF è vettoriale, con testo selezionabile e font incorporati.{:else}Nel browser si apre la finestra di stampa: scegli «Salva come PDF».{/if}
    </p>
    {#if busy && progress}<p class="hint">{progress}</p>{/if}
    <div class="actions">
      <button class="btn primary" disabled={busy || !hasContent} onclick={doPdf}><Icon name="export" size={15} /> Salva PDF…</button>
    </div>
  {:else if tab === 'solution'}
    <p>Esporta tutte le tabelle della soluzione: domini, supernet, interfacce, PC, tabelle di instradamento e blocco minimo.</p>
    <div class="actions">
      <button class="btn" disabled={busy} onclick={doTables}><Icon name="copy" size={15} /> Copia le tabelle (Word/Excel)</button>
      <button class="btn primary" disabled={busy} onclick={doCsv}><Icon name="export" size={15} /> Salva CSV…</button>
    </div>
  {:else}
    <div class="field">
      <label for="m-cat">Categoria Moodle</label>
      <input id="m-cat" bind:value={moodle.category} />
      <span class="hint">Le sottocategorie si separano con «/». Tutte le domande finiscono nella stessa categoria.</span>
    </div>
    <div class="pair">
      <div class="field">
        <label for="m-name">Nome della domanda</label>
        <input id="m-name" bind:value={moodle.namePrefix} />
      </div>
      <div class="field">
        <label for="m-grade">Punteggio</label>
        <input id="m-grade" type="number" min="1" bind:value={moodle.grade} />
      </div>
    </div>
    <div class="field">
      <label for="m-text">Testo della traccia (HTML)</label>
      <textarea id="m-text" rows="7" class="mono small" bind:value={moodle.template}></textarea>
      <span class="hint">{'{rete}'} = rete di partenza, {'{immagine}'} = posizione della figura. L'immagine è incorporata in base64 nel file (niente link esterni: funziona in Safe Exam Browser). La soluzione va nelle informazioni per il valutatore, visibili solo al docente.</span>
    </div>
    {#if tab === 'bulk'}
      <div class="pair">
        <div class="field">
          <label for="b-k">Numero di varianti (K)</label>
          <input id="b-k" type="number" min="1" max="200" bind:value={bulkK} />
        </div>
        <div class="field">
          <label for="b-seed">Seed iniziale</label>
          <input id="b-seed" type="number" min="0" bind:value={bulkSeed} />
        </div>
      </div>
      <p class="hint">Le varianti usano i parametri correnti e i seed {bulkSeed}, {bulkSeed + 1}, {bulkSeed + 2}…; quelle identiche vengono scartate. Usa la categoria con la «domanda casuale» di Moodle per dare a ogni studente una verifica diversa.</p>
    {/if}
    {#if progress}<p class="hint" aria-live="polite">{progress}</p>{/if}
    <div class="actions">
      {#if tab === 'moodle'}
        <button class="btn primary" disabled={busy || !hasContent} onclick={doMoodle}><Icon name="export" size={15} /> Salva XML…</button>
      {:else}
        <button class="btn primary" disabled={busy || bulkK < 1 || app.paramErrors.length > 0} onclick={doBulk}><Icon name="export" size={15} /> Genera e salva {bulkK} varianti…</button>
      {/if}
    </div>
  {/if}
</Modal>

<style>
  .tabs {
    display: flex;
    gap: 2px;
    margin: -4px 0 14px;
    border-bottom: 1px solid var(--border);
  }
  .tabs button {
    border: 0;
    background: none;
    padding: 8px 12px;
    border-bottom: 2px solid transparent;
    cursor: pointer;
    color: var(--text-2);
    font-weight: 600;
  }
  .tabs button.active {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }
  fieldset {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 12px 4px;
    margin: 0;
  }
  fieldset:disabled {
    opacity: 0.5;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 14px;
  }
  .small {
    font-size: 12px;
  }
</style>
