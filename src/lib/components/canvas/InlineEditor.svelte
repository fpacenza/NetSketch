<script lang="ts">
  /**
   * Campo di modifica sovrapposto al disegno, aperto con doppio clic
   * (o pressione prolungata sul touch). Invio conferma, Esc annulla.
   */
  let {
    x,
    y,
    value,
    label,
    numeric = false,
    oncommit,
    oncancel,
  }: {
    x: number;
    y: number;
    value: string;
    label: string;
    numeric?: boolean;
    oncommit: (v: string) => string | null;
    oncancel: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let text = $state(value);
  let error = $state<string | null>(null);
  let input: HTMLInputElement;
  let done = false;

  $effect(() => {
    input.focus();
    input.select();
  });

  function commit() {
    if (done) return;
    const err = oncommit(text);
    if (err) {
      error = err;
      input.focus();
      return;
    }
    done = true;
  }
  function onkeydown(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Enter') commit();
    else if (e.key === 'Escape') {
      done = true;
      oncancel();
    }
  }
</script>

<div class="inline" style:left="{x}px" style:top="{y}px">
  <label class="sr-only" for="inline-edit">{label}</label>
  <input
    id="inline-edit"
    bind:this={input}
    bind:value={text}
    inputmode={numeric ? 'numeric' : 'text'}
    aria-invalid={error ? 'true' : 'false'}
    class:mono={!numeric}
    {onkeydown}
    onblur={() => (error ? oncancel() : commit())}
  />
  <div class="tip">{error ?? `${label} — Invio per confermare, Esc per annullare`}</div>
</div>

<style>
  .inline {
    position: absolute;
    transform: translate(-50%, -50%);
    z-index: 20;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }
  input {
    width: 150px;
    height: 34px;
    text-align: center;
    border: 2px solid var(--accent);
    border-radius: 8px;
    background: #fff;
    color: #111827;
    font-weight: 600;
    box-shadow: var(--shadow);
  }
  input[aria-invalid='true'] {
    border-color: var(--danger);
  }
  .tip {
    background: var(--panel);
    color: var(--text-2);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 3px 8px;
    font-size: 11.5px;
    white-space: nowrap;
    box-shadow: var(--shadow);
  }
</style>
