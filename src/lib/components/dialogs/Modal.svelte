<script lang="ts">
  /** Finestra modale accessibile basata su <dialog> (focus intrappolato, Esc per chiudere). */
  import type { Snippet } from 'svelte';
  import Icon from '../Icon.svelte';

  let { title, onclose, children, width = 560 }: { title: string; onclose: () => void; children: Snippet; width?: number } = $props();
  let dlg: HTMLDialogElement;

  $effect(() => {
    dlg.showModal();
    return () => dlg.close();
  });
</script>

<dialog bind:this={dlg} style:width="{width}px" aria-label={title} oncancel={(e) => (e.preventDefault(), onclose())}>
  <header>
    <h2>{title}</h2>
    <button class="btn icon" aria-label="Chiudi" onclick={onclose}><Icon name="close" size={16} /></button>
  </header>
  <div class="body">{@render children()}</div>
</dialog>

<style>
  dialog {
    max-width: calc(100vw - 40px);
    max-height: calc(100vh - 40px);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 0;
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 20px 60px rgb(0 0 0 / 0.3);
  }
  dialog::backdrop {
    background: rgb(15 23 42 / 0.45);
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px 16px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: 16px;
  }
  .body {
    padding: 16px;
    overflow-y: auto;
    max-height: calc(100vh - 120px);
  }
</style>
