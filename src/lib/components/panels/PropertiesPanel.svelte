<script lang="ts">
  /**
   * Proprietà dell'elemento selezionato: nomi, minIP, interfacce, router, area e colore.
   * Ogni modifica passa da app.setField (con annullamento e validazione).
   */
  import { naturalCompare, routerInterfaces, type ElementRef } from '../../core';
  import { app } from '../../state/app.svelte';
  import Icon from '../Icon.svelte';

  const t = $derived(app.topology);
  const ref = $derived<ElementRef | null>(app.selection.length === 1 ? app.selection[0] : null);
  let error = $state<string | null>(null);

  const router = $derived(ref?.kind === 'router' ? t.routers.find((e) => e.id === ref.id) : undefined);
  const lan = $derived(ref?.kind === 'lan' ? t.lans.find((e) => e.id === ref.id) : undefined);
  const link = $derived(ref?.kind === 'link' ? t.links.find((e) => e.id === ref.id) : undefined);
  const pc = $derived(ref?.kind === 'pc' ? t.pcs.find((e) => e.id === ref.id) : undefined);
  const area = $derived(ref?.kind === 'area' ? t.areas.find((e) => e.id === ref.id) : undefined);
  const routers = $derived([...t.routers].sort((a, b) => naturalCompare(a.name, b.name)));
  const lans = $derived([...t.lans].sort((a, b) => naturalCompare(a.name, b.name)));
  const nameOf = (id: string) => t.routers.find((r) => r.id === id)?.name ?? '?';
  const lanAlloc = $derived(lan ? app.allocation.lans.find((l) => l.lanId === lan.id) : undefined);

  function set(field: string, e: Event) {
    if (!ref) return;
    const v = (e.currentTarget as HTMLInputElement | HTMLSelectElement).value;
    error = app.setField(ref, field, v);
  }
  function newAreaFor() {
    if (!lan) return;
    const id = app.addArea();
    app.setField({ kind: 'lan', id: lan.id }, 'areaId', id);
  }
</script>

{#if ref && (router || lan || link || pc || area)}
  <div class="props" role="region" aria-label="Proprietà dell'elemento selezionato">
    <header>
      <strong>
        {router ? 'Router' : lan ? 'Dominio LAN' : link ? 'Dominio di collegamento' : pc ? 'PC' : 'Area'}
      </strong>
      <button class="btn icon small" aria-label="Chiudi" onclick={() => (app.selection = [])}><Icon name="close" size={14} /></button>
    </header>

    {#if router}
      <div class="field">
        <label for="p-name">Nome</label>
        <input id="p-name" value={router.name} onchange={(e) => set('name', e)} />
      </div>
      <div class="field-label">Interfacce</div>
      <ul class="ifaces">
        {#each routerInterfaces(t, router.id) as i}
          <li><span class="mono">{i.iface}</span> → {i.domain}</li>
        {:else}
          <li class="hint">Nessuna interfaccia collegata.</li>
        {/each}
      </ul>
      <p class="hint">Per rinominare un'interfaccia fai doppio clic sulla sua etichetta nel disegno o seleziona il dominio collegato.</p>
    {:else if lan}
      <div class="pair">
        <div class="field">
          <label for="p-name">Nome</label>
          <input id="p-name" value={lan.name} onchange={(e) => set('name', e)} />
        </div>
        <div class="field">
          <label for="p-minip">minIP</label>
          <input id="p-minip" type="number" min="1" value={lan.minIP} onchange={(e) => set('minIP', e)} />
        </div>
      </div>
      {#if lanAlloc}
        <p class="hint">Blocco: /{lanAlloc.prefix} ({lanAlloc.size} indirizzi, {lanAlloc.usable} utilizzabili)</p>
      {/if}
      <div class="field">
        <label for="p-router">Router</label>
        <select id="p-router" value={lan.routerId ?? ''} onchange={(e) => set('routerId', e)}>
          <option value="">— nessuno —</option>
          {#each routers as r}<option value={r.id}>{r.name}</option>{/each}
        </select>
      </div>
      <div class="field">
        <label for="p-iface">Interfaccia del router</label>
        <input id="p-iface" class="mono" value={lan.routerIface.value} placeholder="automatica" onchange={(e) => set('routerIface', e)} />
        <span class="hint">{lan.routerIface.auto ? 'Numerazione automatica.' : 'Personalizzata: svuota il campo per tornare alla numerazione automatica.'}</span>
      </div>
      <div class="field">
        <label for="p-area">Area (supernet)</label>
        <div class="row">
          <select id="p-area" class="grow" value={lan.areaId ?? ''} onchange={(e) => set('areaId', e)}>
            <option value="">— area del router —</option>
            {#each t.areas as a}<option value={a.id}>{a.name}</option>{/each}
          </select>
          <button class="btn" onclick={newAreaFor} title="Crea una nuova area e assegnala"><Icon name="plus" size={14} /> Nuova</button>
        </div>
      </div>
    {:else if link}
      <div class="field">
        <label for="p-name">Nome</label>
        <input id="p-name" value={link.name} onchange={(e) => set('name', e)} />
      </div>
      <p class="hint">Collega {nameOf(link.a)} e {nameOf(link.b)} — /30, 2 host.</p>
      <div class="pair">
        <div class="field">
          <label for="p-ifa">Interfaccia {nameOf(link.a)}</label>
          <input id="p-ifa" class="mono" value={link.ifaceA.value} placeholder="automatica" onchange={(e) => set('ifaceA', e)} />
        </div>
        <div class="field">
          <label for="p-ifb">Interfaccia {nameOf(link.b)}</label>
          <input id="p-ifb" class="mono" value={link.ifaceB.value} placeholder="automatica" onchange={(e) => set('ifaceB', e)} />
        </div>
      </div>
      {#if link.pos}
        <button class="btn" onclick={() => app.edit((tt) => (tt.links.find((k) => k.id === link.id)!.pos = null))}>Posizione automatica</button>
      {/if}
    {:else if pc}
      <div class="pair">
        <div class="field">
          <label for="p-name">Nome</label>
          <input id="p-name" value={pc.name} onchange={(e) => set('name', e)} />
        </div>
        <div class="field">
          <label for="p-iface">Interfaccia</label>
          <input id="p-iface" class="mono" value={pc.iface.value} placeholder="automatica" onchange={(e) => set('iface', e)} />
        </div>
      </div>
      <div class="field">
        <label for="p-lan">Dominio LAN</label>
        <select id="p-lan" value={pc.lanId ?? ''} onchange={(e) => set('lanId', e)}>
          <option value="">— nessuno —</option>
          {#each lans as l}<option value={l.id}>{l.name}</option>{/each}
        </select>
      </div>
    {:else if area}
      <div class="row">
        <input type="color" aria-label="Colore dell'area" value={area.color} onchange={(e) => set('color', e)} />
        <div class="field grow">
          <label for="p-name">Nome</label>
          <input id="p-name" value={area.name} onchange={(e) => set('name', e)} />
        </div>
      </div>
      <p class="hint">Contiene: {t.lans.filter((l) => l.areaId === area.id).map((l) => l.name).join(', ') || 'nessuna LAN'}. Assegna le LAN dalle loro proprietà; il riquadro si adatta da solo.</p>
    {/if}

    {#if error}<div class="error-text" role="alert">{error}</div>{/if}
    <button class="btn danger" onclick={() => app.deleteSelection()}><Icon name="trash" size={15} /> Elimina</button>
  </div>
{:else if app.selection.length > 1}
  <div class="props compact" role="region" aria-label="Selezione multipla">
    <span>{app.selection.length} elementi selezionati</span>
    <button class="btn danger" onclick={() => app.deleteSelection()}><Icon name="trash" size={15} /> Elimina</button>
  </div>
{:else if app.selectedCable}
  <div class="props compact" role="region" aria-label="Cavo selezionato">
    <span>Cavo selezionato</span>
    <button class="btn danger" onclick={() => app.deleteSelection()}><Icon name="trash" size={15} /> Scollega</button>
  </div>
{/if}

<style>
  .props {
    position: absolute;
    top: 12px;
    right: 12px;
    width: 290px;
    max-height: calc(100% - 24px);
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    padding: 12px 14px;
    z-index: 10;
  }
  .props.compact {
    width: auto;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 10px;
  }
  .small {
    width: 26px;
    height: 26px;
  }
  .ifaces {
    list-style: none;
    padding: 0;
    margin: 4px 0 8px;
  }
  .ifaces li {
    padding: 3px 0;
    border-bottom: 1px dashed var(--border);
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  input[type='color'] {
    width: 38px;
    height: 34px;
    padding: 2px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--panel);
    margin-top: 8px;
  }
  .hint {
    margin: 0 0 10px;
  }
</style>
