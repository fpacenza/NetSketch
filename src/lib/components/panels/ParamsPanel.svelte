<script lang="ts">
  /**
   * Pannello dei parametri (ridimensionabile). Ogni campo ha la sua etichetta e
   * mostra l'errore accanto a sé. Con una topologia non modificata a mano
   * l'anteprima si aggiorna mentre si cambiano i valori.
   */
  import { EXTRA_AREA_COLORS, MAX_ROUTERS } from '../../core';
  import { app } from '../../state/app.svelte';
  import Icon from '../Icon.svelte';

  const p = $derived(app.params);
  const errorsFor = (...fields: string[]) => app.paramErrors.filter((e) => fields.includes(String(e.field))).map((e) => e.message);

  function num(e: Event): number {
    const v = (e.currentTarget as HTMLInputElement).value;
    return v === '' ? NaN : Number(v);
  }

  function addAreaStyle() {
    const n = app.params.areaStyles.length;
    app.params.areaStyles.push({ name: `AREA${n + 1}`, color: EXTRA_AREA_COLORS[n % EXTRA_AREA_COLORS.length] });
  }

  // Ridimensionamento del pannello trascinando il bordo destro
  function startResize(e: PointerEvent) {
    const startX = e.clientX;
    const startW = app.paramsWidth;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => (app.paramsWidth = Math.min(560, Math.max(250, startW + ev.clientX - startX)));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      app.savePrefs();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }
  function resizeKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') app.paramsWidth = Math.max(250, app.paramsWidth - 20);
    else if (e.key === 'ArrowRight') app.paramsWidth = Math.min(560, app.paramsWidth + 20);
  }
</script>

{#snippet range(label: string, id: string, fMin: 'routersMin' | 'lansMin' | 'pcsMin' | 'minIpMin', fMax: 'routersMax' | 'lansMax' | 'pcsMax' | 'minIpMax', lo: number, hi: number)}
  <fieldset class="range">
    <legend class="field-label">{label}</legend>
    <div class="pair">
      <div class="field">
        <label for="{id}-min">minimo</label>
        <input id="{id}-min" type="number" min={lo} max={hi} value={p[fMin]} aria-invalid={errorsFor(fMin).length > 0}
          oninput={(e) => (app.params[fMin] = num(e))} />
      </div>
      <div class="field">
        <label for="{id}-max">massimo</label>
        <input id="{id}-max" type="number" min={lo} max={hi} value={p[fMax]} aria-invalid={errorsFor(fMax).length > 0}
          oninput={(e) => (app.params[fMax] = num(e))} />
      </div>
    </div>
    {#each errorsFor(fMin, fMax) as msg}<div class="error-text" role="alert">{msg}</div>{/each}
  </fieldset>
{/snippet}

<aside class="panel" style:width="{app.paramsWidth}px" aria-label="Parametri">
  <div class="scroll">
    <section>
      <h2>Generazione casuale</h2>
      <div class="field">
        <label for="seed">Seed</label>
        <div class="row">
          <input id="seed" class="grow" type="number" min="0" value={p.seed} aria-invalid={errorsFor('seed').length > 0}
            oninput={(e) => (app.params.seed = num(e))} />
          <button class="btn icon" title="Nuovo seed casuale e genera" aria-label="Nuovo seed casuale" onclick={() => app.newSeedAndGenerate()}>
            <Icon name="dice" />
          </button>
        </div>
        <span class="hint">Stesso seed e stessi parametri danno sempre la stessa topologia.</span>
      </div>

      <div class="field">
        <label for="start">Rete di partenza (CIDR)</label>
        <input id="start" class="mono" value={p.startNetwork} spellcheck="false" aria-invalid={errorsFor('startNetwork').length > 0}
          oninput={(e) => (app.params.startNetwork = (e.currentTarget as HTMLInputElement).value)} />
        {#each errorsFor('startNetwork') as msg}<div class="error-text" role="alert">{msg}</div>{/each}
      </div>

      {@render range(`Router (max ${MAX_ROUTERS})`, 'routers', 'routersMin', 'routersMax', 1, MAX_ROUTERS)}
      {@render range('Domini LAN per router', 'lans', 'lansMin', 'lansMax', 1, 8)}
      {@render range('PC per dominio LAN', 'pcs', 'pcsMin', 'pcsMax', 0, 8)}
      {@render range('minIP (host richiesti)', 'minip', 'minIpMin', 'minIpMax', 1, 16777214)}

      <div class="field">
        <label for="dist">Distribuzione di minIP</label>
        <select id="dist" value={p.minIpDistribution} onchange={(e) => (app.params.minIpDistribution = (e.currentTarget as HTMLSelectElement).value as 'log' | 'uniform')}>
          <option value="log">Logaritmica (valori piccoli e grandi ben mescolati)</option>
          <option value="uniform">Uniforme</option>
        </select>
      </div>

      <div class="field">
        <label for="density">Collegamenti extra tra router: {p.linkDensity}%</label>
        <input id="density" type="range" min="0" max="100" step="5" value={p.linkDensity}
          oninput={(e) => (app.params.linkDensity = num(e))} />
        <span class="hint">0% = albero (catena o stella), 100% = full mesh.</span>
      </div>

      <button class="btn primary wide" onclick={() => app.generate()} disabled={app.paramErrors.length > 0}>
        <Icon name="play" size={16} /> Genera
      </button>
      {#if app.manuallyEdited && app.paramsChangedSinceGenerate && app.topology.routers.length}
        <p class="hint notice">La topologia è stata modificata a mano: premi «Genera» per applicare i nuovi parametri.</p>
      {/if}
      {#if app.genError}
        <div class="gen-error" role="alert"><Icon name="error" size={16} /> <span>{app.genError}</span></div>
      {/if}
      {#each app.genWarnings as w}<p class="hint notice">{w}</p>{/each}
    </section>

    <section>
      <h2>Aree</h2>
      <label class="check"><input type="checkbox" checked={p.showAreas} onchange={(e) => (app.params.showAreas = (e.currentTarget as HTMLInputElement).checked)} /> Mostra le aree</label>
      <div class="areas" role="list">
        {#each p.areaStyles as a, i (i)}
          <div class="area-row" role="listitem">
            <input type="color" value={a.color} aria-label="Colore dell'area {a.name}" oninput={(e) => (app.params.areaStyles[i].color = (e.currentTarget as HTMLInputElement).value)} />
            <input class="input grow" value={a.name} aria-label="Nome dell'area {i + 1}" oninput={(e) => (app.params.areaStyles[i].name = (e.currentTarget as HTMLInputElement).value.toUpperCase())} />
            <button class="btn icon" aria-label="Rimuovi l'area {a.name}" title="Rimuovi" disabled={p.areaStyles.length <= 1}
              onclick={() => app.params.areaStyles.splice(i, 1)}><Icon name="close" size={14} /></button>
          </div>
        {/each}
      </div>
      <button class="btn" onclick={addAreaStyle}><Icon name="plus" size={14} /> Aggiungi nome</button>
      {#each errorsFor('areaStyles') as msg}<div class="error-text" role="alert">{msg}</div>{/each}
      <div class="field top">
        <label for="overflow">Se i router sono più dei nomi</label>
        <select id="overflow" value={p.areaOverflow} onchange={(e) => (app.params.areaOverflow = (e.currentTarget as HTMLSelectElement).value as 'generic' | 'none')}>
          <option value="generic">Aggiungi nomi generici (AREA4, AREA5…)</option>
          <option value="none">Segnala e lascia i router senza area</option>
        </select>
      </div>
    </section>

    <section>
      <h2>Nomi e interfacce</h2>
      <div class="pair">
        <div class="field">
          <label for="n-router">Prefisso router</label>
          <input id="n-router" value={p.naming.routerPrefix} aria-invalid={errorsFor('naming.routerPrefix').length > 0} oninput={(e) => (app.params.naming.routerPrefix = (e.currentTarget as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <label for="n-bd">Prefisso domini</label>
          <input id="n-bd" value={p.naming.bdPrefix} aria-invalid={errorsFor('naming.bdPrefix').length > 0} oninput={(e) => (app.params.naming.bdPrefix = (e.currentTarget as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <label for="n-pc">Prefisso PC</label>
          <input id="n-pc" value={p.naming.pcPrefix} aria-invalid={errorsFor('naming.pcPrefix').length > 0} oninput={(e) => (app.params.naming.pcPrefix = (e.currentTarget as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <label for="n-iflan">Interfacce LAN</label>
          <input id="n-iflan" class="mono" value={p.naming.ifLan} aria-invalid={errorsFor('naming.ifLan').length > 0} oninput={(e) => (app.params.naming.ifLan = (e.currentTarget as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <label for="n-iflink">Interfacce tra router</label>
          <input id="n-iflink" class="mono" value={p.naming.ifLink} aria-invalid={errorsFor('naming.ifLink').length > 0} oninput={(e) => (app.params.naming.ifLink = (e.currentTarget as HTMLInputElement).value)} />
        </div>
        <div class="field">
          <label for="n-ifpc">Interfacce PC</label>
          <input id="n-ifpc" class="mono" value={p.naming.ifPc} aria-invalid={errorsFor('naming.ifPc').length > 0} oninput={(e) => (app.params.naming.ifPc = (e.currentTarget as HTMLInputElement).value)} />
        </div>
      </div>
      {#each app.paramErrors.filter((e) => String(e.field).startsWith('naming.')) as err}<div class="error-text" role="alert">{err.message}</div>{/each}
    </section>

    <section>
      <h2>Editor</h2>
      <label class="check"><input type="checkbox" bind:checked={app.autoRenumber} onchange={() => app.savePrefs()} /> Rinumera BD e PC dopo aggiunte ed eliminazioni</label>
      <label class="check"><input type="checkbox" bind:checked={app.autoUpdate} onchange={() => app.savePrefs()} /> Controlla gli aggiornamenti all'avvio</label>
    </section>

    <button class="btn wide" onclick={() => app.resetParams()}><Icon name="reset" size={16} /> Ripristina valori predefiniti</button>
  </div>
  <!-- Un separatore focalizzabile è un controllo ARIA valido (si sposta con le frecce) -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="resizer" role="separator" aria-orientation="vertical" aria-label="Ridimensiona il pannello dei parametri" aria-valuenow={app.paramsWidth}
    aria-valuemin={250} aria-valuemax={560} tabindex="0" onpointerdown={startResize} onkeydown={resizeKey}></div>
</aside>

<style>
  .panel {
    position: relative;
    flex: none;
    display: flex;
    background: var(--panel);
    border-right: 1px solid var(--border);
    min-height: 0;
  }
  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 14px 16px 24px;
  }
  section {
    padding-bottom: 14px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-3);
    margin: 0 0 10px;
  }
  .range {
    border: 0;
    padding: 0;
    margin: 0 0 4px;
  }
  .range legend {
    margin-bottom: 4px;
  }
  .range .field {
    margin-bottom: 6px;
  }
  .range .field label {
    font-weight: 500;
    color: var(--text-3);
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .wide {
    width: 100%;
    justify-content: center;
  }
  .notice {
    background: var(--warn-soft);
    color: var(--warn);
    padding: 6px 8px;
    border-radius: 6px;
  }
  .gen-error {
    display: flex;
    gap: 8px;
    margin-top: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 12.5px;
    line-height: 1.4;
  }
  .gen-error :global(svg) {
    flex: none;
    margin-top: 1px;
  }
  .areas {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-bottom: 8px;
  }
  .area-row {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .area-row .input {
    height: 30px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }
  input[type='color'] {
    width: 34px;
    height: 30px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel);
  }
  .top {
    margin-top: 10px;
  }
  input[type='range'] {
    accent-color: var(--accent);
  }
  .resizer {
    position: absolute;
    right: -4px;
    top: 0;
    bottom: 0;
    width: 8px;
    cursor: col-resize;
    z-index: 5;
    touch-action: none;
  }
  .resizer:hover,
  .resizer:focus-visible {
    background: var(--accent-soft);
  }
</style>
