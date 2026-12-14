<script lang="ts">
  /** Barra di stato: conteggio di errori e avvisi; un clic su un problema mostra l'elemento. */
  import { app } from '../state/app.svelte';
  import Icon from './Icon.svelte';

  let open = $state(false);
  const errors = $derived(app.issues.filter((i) => i.severity === 'error'));
  const warnings = $derived(app.issues.filter((i) => i.severity === 'warning'));
  const t = $derived(app.topology);
</script>

<footer class="status">
  {#if open && app.issues.length}
    <ul class="list" aria-label="Problemi della topologia">
      {#each app.issues as issue}
        <li>
          <button class="issue {issue.severity}" onclick={() => issue.refs.length && app.focus(issue.refs)}>
            <Icon name={issue.severity === 'error' ? 'error' : 'warning'} size={15} />
            <span>{issue.message}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <div class="bar">
    <button class="summary" aria-expanded={open} onclick={() => (open = !open)} disabled={!app.issues.length}>
      {#if errors.length}
        <span class="err"><Icon name="error" size={15} /> {errors.length} {errors.length === 1 ? 'errore' : 'errori'}</span>
      {/if}
      {#if warnings.length}
        <span class="warn"><Icon name="warning" size={15} /> {warnings.length} {warnings.length === 1 ? 'avviso' : 'avvisi'}</span>
      {/if}
      {#if !app.issues.length}
        <span class="ok"><Icon name="ok" size={15} /> Topologia valida</span>
      {/if}
    </button>
    <span class="meta">
      {t.routers.length} router · {t.lans.length} LAN · {t.links.length} collegamenti · {t.pcs.length} PC
      {#if !app.manuallyEdited && t.routers.length} · generata dal seed {app.params.seed}{/if}
      {#if app.manuallyEdited && t.routers.length} · modificata a mano{/if}
    </span>
    <span class="meta right">{app.fileName ?? 'Senza titolo'}{app.dirty ? ' — modifiche non salvate' : ''}</span>
  </div>
</footer>

<style>
  .status {
    background: var(--panel);
    border-top: 1px solid var(--border);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 16px;
    height: 32px;
    padding: 0 10px;
    font-size: 12.5px;
  }
  .summary {
    display: flex;
    gap: 12px;
    border: 0;
    background: none;
    cursor: pointer;
    padding: 4px 6px;
    border-radius: 6px;
  }
  .summary:hover:not(:disabled) {
    background: var(--panel-2);
  }
  .summary span {
    display: flex;
    align-items: center;
    gap: 5px;
    font-weight: 600;
  }
  .err {
    color: var(--danger);
  }
  .warn {
    color: var(--warn);
  }
  .ok {
    color: var(--ok);
  }
  .meta {
    color: var(--text-3);
  }
  .right {
    margin-left: auto;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 6px;
    max-height: 200px;
    overflow-y: auto;
    border-bottom: 1px solid var(--border);
  }
  .issue {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    width: 100%;
    text-align: left;
    border: 0;
    background: none;
    padding: 5px 8px;
    border-radius: 6px;
    cursor: pointer;
  }
  .issue:hover {
    background: var(--panel-2);
  }
  .issue.error :global(svg) {
    color: var(--danger);
    flex: none;
  }
  .issue.warning :global(svg) {
    color: var(--warn);
    flex: none;
  }
</style>
