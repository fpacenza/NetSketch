<script lang="ts">
  /**
   * Soluzione completa (vista docente), ricalcolata in tempo reale.
   * Si nasconde con il pulsante della barra o con Ctrl/Cmd+Maiusc+D, ad esempio
   * quando lo schermo è proiettato in classe.
   */
  import { app } from '../../state/app.svelte';
  import { copyTables, saveCsv } from '../../state/exports';
  import Icon from '../Icon.svelte';

  const s = $derived(app.solution);
  let tab = $state<'domains' | 'supernets' | 'ifaces' | 'routing'>('domains');

  async function copy() {
    try {
      await copyTables($state.snapshot(app.topology));
      app.toast('Tabelle copiate negli appunti: incollale in Word, Excel o Moodle.', 'success');
    } catch (e) {
      app.toast(`Copia non riuscita: ${String(e)}`, 'error');
    }
  }
  async function csv() {
    const p = await saveCsv($state.snapshot(app.topology), app.fileName);
    if (p) app.toast('Soluzione esportata in CSV.', 'success');
  }
</script>

<aside class="solution" aria-label="Soluzione (vista docente)">
  <header>
    <h2>Soluzione</h2>
    <div class="row">
      <button class="btn" onclick={copy} title="Copia tutte le tabelle negli appunti"><Icon name="copy" size={15} /> Copia</button>
      <button class="btn" onclick={csv} title="Salva la soluzione in CSV"><Icon name="export" size={15} /> CSV</button>
      <button class="btn icon" aria-label="Nascondi la soluzione" title="Nascondi la soluzione" onclick={() => ((app.showSolution = false), app.savePrefs())}>
        <Icon name="close" size={15} />
      </button>
    </div>
  </header>

  <div class="summary">
    <div><span class="k">Rete di partenza</span> <span class="mono">{s.start ?? '—'}</span></div>
    <div><span class="k">Blocco minimo del piano</span> <span class="mono">{s.covering?.cidr ?? '—'}</span></div>
    {#if s.shortage}<div class="error-text">{s.shortage}</div>{/if}
  </div>

  <div class="tabs" role="tablist" aria-label="Sezioni della soluzione">
    {#each [['domains', 'Domini'], ['supernets', 'Supernet'], ['ifaces', 'Indirizzi'], ['routing', 'Routing']] as [id, label]}
      <button role="tab" aria-selected={tab === id} class:active={tab === id} onclick={() => (tab = id as typeof tab)}>{label}</button>
    {/each}
  </div>

  <div class="content" role="tabpanel">
    {#if tab === 'domains'}
      <table>
        <thead>
          <tr><th>BD</th><th>minIP</th><th>Rete / mask</th><th>Primo – ultimo host</th><th>Broadcast</th></tr>
        </thead>
        <tbody>
          {#each s.domains as d (d.id)}
            <tr class:link={d.kind === 'link'}>
              <td><strong>{d.name}</strong><div class="sub">{d.owner}</div></td>
              <td>{d.minIP}<div class="sub">{d.hostBits} bit host</div></td>
              <td class="mono">{d.network}<span class="pfx">/{d.prefix}</span><div class="sub mono">{d.mask}</div></td>
              <td class="mono">{d.firstHost}<br />{d.lastHost}<div class="sub">{d.usable} host utilizzabili</div></td>
              <td class="mono">{d.broadcast}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else if tab === 'supernets'}
      <table>
        <thead><tr><th>Area</th><th>Router</th><th>Supernet</th><th>Mask</th><th>LAN</th></tr></thead>
        <tbody>
          {#each s.supernets as a (a.key)}
            <tr>
              <td><span class="dot" style:background={a.color ?? '#94a3b8'}></span><strong>{a.name}</strong>{#if !a.aggregatable}<div class="error-text">non accorpabile</div>{/if}</td>
              <td>{a.router}</td>
              <td class="mono">{a.cidr}<div class="sub">{a.used}/{a.size} indirizzi</div></td>
              <td class="mono">{a.mask}</td>
              <td>{a.lans.join(', ')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else if tab === 'ifaces'}
      <h3>Interfacce dei router</h3>
      <table>
        <thead><tr><th>Router</th><th>Interfaccia</th><th>Dominio</th><th>IP / mask</th></tr></thead>
        <tbody>
          {#each s.interfaces as i}
            <tr><td>{i.router}</td><td class="mono">{i.iface}</td><td>{i.domain}</td><td class="mono">{i.ip}<span class="pfx">/{i.prefix}</span><div class="sub">{i.mask}</div></td></tr>
          {/each}
        </tbody>
      </table>
      <h3>Esempio di indirizzamento dei PC</h3>
      <table>
        <thead><tr><th>PC</th><th>BD</th><th>IP / mask</th><th>Gateway</th></tr></thead>
        <tbody>
          {#each s.pcs as p}
            <tr class:bad={!p.ok}><td>{p.pc}</td><td>{p.lan}</td><td class="mono">{p.ip}<span class="pfx">/{p.prefix}</span><div class="sub">{p.mask}</div></td><td class="mono">{p.gateway}</td></tr>
          {/each}
        </tbody>
      </table>
    {:else}
      {#each s.routing as rt (rt.routerId)}
        <h3>{rt.router}</h3>
        <table>
          <thead><tr><th></th><th>Destinazione</th><th>Mask</th><th>Next hop</th><th>Uscita</th></tr></thead>
          <tbody>
            {#each rt.routes as r}
              <tr class:connected={r.type === 'C'}>
                <td title={r.type === 'C' ? 'Rete connessa' : 'Rotta statica'}>{r.type}</td>
                <td class="mono">{r.destination}<span class="pfx">/{r.prefix}</span><div class="sub">{r.label}</div></td>
                <td class="mono">{r.mask}</td>
                <td class="mono">{r.nextHop}</td>
                <td class="mono">{r.iface}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if rt.unreachable.length}<p class="error-text">Non raggiungibili: {rt.unreachable.join(', ')}</p>{/if}
      {/each}
    {/if}
    <p class="hint strategy"><strong>Strategia.</strong> {s.strategy}</p>
  </div>
</aside>

<style>
  .solution {
    flex: none;
    width: 480px;
    display: flex;
    flex-direction: column;
    background: var(--panel);
    border-left: 1px solid var(--border);
    min-height: 0;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 13px;
  }
  .summary {
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    background: var(--panel-2);
    border-bottom: 1px solid var(--border);
  }
  .k {
    color: var(--text-3);
    display: inline-block;
    min-width: 170px;
  }
  .tabs {
    display: flex;
    gap: 2px;
    padding: 6px 8px 0;
    border-bottom: 1px solid var(--border);
  }
  .tabs button {
    border: 0;
    background: none;
    padding: 7px 12px;
    border-bottom: 2px solid transparent;
    cursor: pointer;
    color: var(--text-2);
    font-weight: 600;
  }
  .tabs button.active {
    color: var(--accent);
    border-bottom-color: var(--accent);
  }
  .content {
    flex: 1;
    overflow: auto;
    padding: 6px 12px 16px;
    user-select: text;
    -webkit-user-select: text;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  th {
    text-align: left;
    color: var(--text-3);
    font-weight: 600;
    padding: 6px 6px;
    border-bottom: 1px solid var(--border-strong);
    position: sticky;
    top: 0;
    background: var(--panel);
  }
  td {
    padding: 5px 6px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  td.mono {
    font-size: 11.5px;
    white-space: nowrap;
  }
  tr.link td {
    background: var(--panel-2);
  }
  tr.connected td {
    color: var(--text-3);
  }
  tr.bad td {
    color: var(--danger);
  }
  .pfx {
    color: var(--accent);
  }
  .sub {
    font-size: 11px;
    color: var(--text-3);
    font-family: var(--font);
  }
  .dot {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    margin-right: 6px;
  }
  .strategy {
    margin-top: 16px;
    line-height: 1.45;
  }
</style>
