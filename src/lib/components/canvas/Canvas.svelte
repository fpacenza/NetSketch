<script lang="ts">
  /**
   * Editor grafico della topologia.
   *
   * Il disegno è prodotto dalle stesse funzioni di markup usate dall'esportazione
   * (core/render/svg.ts), inserite in gruppi interattivi: ciò che si vede è ciò
   * che si esporta. Interazione con Pointer Events: mouse, penna e touch (anche
   * sulla LIM) con lo stesso codice; due dita = pan e zoom.
   */
  import {
    areaMarkup,
    cableMarkup,
    defsMarkup,
    lanCardMarkup,
    linkCardMarkup,
    pcMarkup,
    pillMarkup,
    roundedPath,
    routerMarkup,
    SIZE,
    startBoxMarkup,
    type ElementRef,
    type Point,
  } from '../../core';
  import { app, refKey } from '../../state/app.svelte';
  import InlineEditor from './InlineEditor.svelte';

  let wrap: HTMLDivElement;
  let svgEl: SVGSVGElement;

  const t = $derived(app.topology);
  const g = $derived(app.geometry);
  const defs = defsMarkup();

  // Dimensioni del canvas, per «adatta alla finestra»
  $effect(() => {
    const ro = new ResizeObserver(([entry]) => {
      const first = app.canvasSize.w < 60;
      app.canvasSize = { w: entry.contentRect.width, h: entry.contentRect.height };
      if (first) app.fitView();
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  });

  /* ------------------------------------------------------------------ */
  /* Coordinate                                                          */
  /* ------------------------------------------------------------------ */

  function toWorld(clientX: number, clientY: number): Point {
    const r = svgEl.getBoundingClientRect();
    return { x: (clientX - r.left - app.view.pan.x) / app.view.zoom, y: (clientY - r.top - app.view.pan.y) / app.view.zoom };
  }
  function toScreen(p: Point): Point {
    return { x: p.x * app.view.zoom + app.view.pan.x, y: p.y * app.view.zoom + app.view.pan.y };
  }

  /** Riquadro di un elemento (per selezione, errori e maniglia di collegamento). */
  function boxOf(ref: ElementRef): { x: number; y: number; w: number; h: number } | null {
    switch (ref.kind) {
      case 'router': {
        const r = t.routers.find((e) => e.id === ref.id);
        return r ? { x: r.pos.x - 66, y: r.pos.y - 50, w: 132, h: 100 } : null;
      }
      case 'lan': {
        const l = t.lans.find((e) => e.id === ref.id);
        return l ? { x: l.pos.x - SIZE.lanCard.w / 2 - 6, y: l.pos.y - SIZE.lanCard.h / 2 - 6, w: SIZE.lanCard.w + 12, h: SIZE.lanCard.h + 12 } : null;
      }
      case 'link': {
        const p = g.linkPos.get(ref.id);
        return p ? { x: p.x - SIZE.linkCard.w / 2 - 6, y: p.y - SIZE.linkCard.h / 2 - 6, w: SIZE.linkCard.w + 12, h: SIZE.linkCard.h + 12 } : null;
      }
      case 'pc': {
        const p = t.pcs.find((e) => e.id === ref.id);
        return p ? { x: p.pos.x - 32, y: p.pos.y - 30, w: 64, h: 76 } : null;
      }
      case 'area': {
        const a = g.areas.find((e) => e.id === ref.id);
        return a ? { x: a.x - 4, y: a.y - 4, w: a.w + 8, h: a.h + 8 } : null;
      }
    }
  }

  /** Elemento interattivo sotto il puntatore. */
  function hit(target: EventTarget | null): { kind: string; id: string; key?: string } | null {
    const el = (target as Element | null)?.closest?.('[data-kind]') as HTMLElement | SVGElement | null;
    if (!el) return null;
    return { kind: el.dataset.kind!, id: el.dataset.id ?? '', key: el.dataset.key };
  }
  const isElement = (k: string): k is ElementRef['kind'] => ['router', 'lan', 'link', 'pc', 'area'].includes(k);

  /* ------------------------------------------------------------------ */
  /* Gesti                                                               */
  /* ------------------------------------------------------------------ */

  type Gesture =
    | { type: 'drag'; id: number; sx: number; sy: number }
    | { type: 'pan'; id: number; sx: number; sy: number; px: number; py: number }
    | { type: 'connect'; id: number; from: ElementRef }
    | { type: 'pinch'; d0: number; z0: number; m0: Point; p0: Point };

  const pointers = new Map<number, Point>();
  let gesture: Gesture | null = null;
  let rubber = $state<{ from: Point; to: Point } | null>(null);
  let longPress: ReturnType<typeof setTimeout> | null = null;
  let downAt: Point = { x: 0, y: 0 };

  function cancelLongPress() {
    if (longPress) clearTimeout(longPress);
    longPress = null;
  }

  function centerOf(ref: ElementRef): Point | null {
    const b = boxOf(ref);
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null;
  }

  function onpointerdown(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === 'mouse') {
      // Tasto centrale: pan
      if (e.button === 1) startPan(e);
      return;
    }
    svgEl.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svgEl.setPointerCapture(e.pointerId);
    downAt = { x: e.clientX, y: e.clientY };

    // Due dita: pan + zoom, annulla il gesto in corso
    if (pointers.size === 2) {
      cancelLongPress();
      if (gesture?.type === 'drag') app.endDrag();
      rubber = null;
      const [a, b] = [...pointers.values()];
      const r = svgEl.getBoundingClientRect();
      gesture = {
        type: 'pinch',
        d0: Math.hypot(a.x - b.x, a.y - b.y),
        z0: app.view.zoom,
        m0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
        p0: { ...app.view.pan },
      };
      return;
    }
    if (pointers.size > 2) return;

    const h = hit(e.target);
    const world = toWorld(e.clientX, e.clientY);

    // Maniglia di collegamento
    if (h?.kind === 'handle') {
      const from = app.selection[0];
      gesture = { type: 'connect', id: e.pointerId, from };
      rubber = { from: centerOf(from)!, to: world };
      return;
    }

    const ref: ElementRef | null = h && isElement(h.kind) ? { kind: h.kind, id: h.id } : null;

    // Strumenti di aggiunta
    if (app.tool === 'router' || app.tool === 'lan' || app.tool === 'pc') {
      app.addAt(app.tool, world, ref);
      if (!e.shiftKey) app.tool = 'select';
      return;
    }

    // Strumento «collega»
    if (app.tool === 'connect') {
      if (ref && ref.kind !== 'area' && ref.kind !== 'link') {
        gesture = { type: 'connect', id: e.pointerId, from: ref };
        rubber = { from: centerOf(ref)!, to: world };
      } else startPan(e);
      return;
    }

    // Selezione e trascinamento
    if (ref) {
      const already = app.selectionKeys.has(refKey(ref));
      if (e.shiftKey || e.ctrlKey || e.metaKey) app.select([ref], true);
      else if (!already) app.select([ref]);
      app.beginDrag(app.selection.length ? app.selection : [ref]);
      gesture = { type: 'drag', id: e.pointerId, sx: e.clientX, sy: e.clientY };
      if (e.pointerType !== 'mouse') {
        longPress = setTimeout(() => {
          gesture = null;
          app.endDrag();
          editDefault(ref, world);
        }, 550);
      }
      return;
    }
    if (h?.kind === 'cable' && h.key) {
      app.selection = [];
      app.selectedCable = h.key;
      return;
    }
    if (h?.kind === 'pill' && h.key) {
      const owner = pillOwner(h.key);
      app.select([owner.ref]);
      if (e.pointerType !== 'mouse') longPress = setTimeout(() => app.requestEdit(owner.ref, owner.field), 550);
      return;
    }
    // Spazio vuoto: deseleziona e sposta la vista
    app.selection = [];
    app.selectedCable = null;
    startPan(e);
  }

  function startPan(e: PointerEvent) {
    gesture = { type: 'pan', id: e.pointerId, sx: e.clientX, sy: e.clientY, px: app.view.pan.x, py: app.view.pan.y };
  }

  function onpointermove(e: PointerEvent) {
    if (!pointers.has(e.pointerId) && gesture?.type !== 'pan') return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8) cancelLongPress();
    if (!gesture) return;
    if (gesture.type === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const r = svgEl.getBoundingClientRect();
      const m = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const z = Math.min(4, Math.max(0.15, gesture.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / (gesture.d0 || 1))));
      // Il punto del disegno sotto il centro iniziale delle dita resta sotto il centro attuale
      const wx = (gesture.m0.x - gesture.p0.x) / gesture.z0;
      const wy = (gesture.m0.y - gesture.p0.y) / gesture.z0;
      app.view.zoom = z;
      app.view.pan = { x: m.x - wx * z, y: m.y - wy * z };
      return;
    }
    if (gesture.type === 'drag' && e.pointerId === gesture.id) {
      app.dragBy((e.clientX - gesture.sx) / app.view.zoom, (e.clientY - gesture.sy) / app.view.zoom);
    } else if (gesture.type === 'pan' && e.pointerId === gesture.id) {
      app.view.pan = { x: gesture.px + e.clientX - gesture.sx, y: gesture.py + e.clientY - gesture.sy };
    } else if (gesture.type === 'connect' && rubber) {
      rubber = { from: rubber.from, to: toWorld(e.clientX, e.clientY) };
    }
  }

  function onpointerup(e: PointerEvent) {
    cancelLongPress();
    pointers.delete(e.pointerId);
    if (!gesture) return;
    if (gesture.type === 'pinch') {
      if (pointers.size < 2) gesture = null;
      return;
    }
    if (gesture.type === 'drag') app.endDrag();
    if (gesture.type === 'connect') {
      const under = hit(document.elementFromPoint(e.clientX, e.clientY));
      if (under && isElement(under.kind) && under.kind !== 'area') app.connect(gesture.from, { kind: under.kind, id: under.id });
      rubber = null;
    }
    gesture = null;
  }

  function onwheel(e: WheelEvent) {
    e.preventDefault();
    const r = svgEl.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      // Pinch del trackpad o Ctrl+rotellina: zoom attorno al puntatore
      app.zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top);
    } else {
      app.view.pan = { x: app.view.pan.x - (e.shiftKey ? e.deltaY : e.deltaX), y: app.view.pan.y - (e.shiftKey ? 0 : e.deltaY) };
    }
  }
  $effect(() => {
    // Listener non passivo: serve per impedire lo scorrimento della pagina
    svgEl.addEventListener('wheel', onwheel, { passive: false });
    return () => svgEl.removeEventListener('wheel', onwheel);
  });

  /* ------------------------------------------------------------------ */
  /* Modifica in linea                                                    */
  /* ------------------------------------------------------------------ */

  function pillOwner(key: string): { ref: ElementRef; field: string } {
    const [kind, id, end] = key.split(':');
    if (kind === 'lan') return { ref: { kind: 'lan', id }, field: 'routerIface' };
    if (kind === 'pc') return { ref: { kind: 'pc', id }, field: 'iface' };
    return { ref: { kind: 'link', id }, field: end === 'a' ? 'ifaceA' : 'ifaceB' };
  }

  /** Campo modificato col doppio clic: sulla card LAN, la parte alta è il badge minIP. */
  function editDefault(ref: ElementRef, world: Point) {
    if (ref.kind === 'lan') {
      const l = t.lans.find((e) => e.id === ref.id)!;
      app.requestEdit(ref, world.y < l.pos.y - SIZE.lanCard.h / 2 + 58 ? 'minIP' : 'name');
    } else app.requestEdit(ref, 'name');
  }

  function ondblclick(e: MouseEvent) {
    // Con la cattura del puntatore il bersaglio dell'evento è l'SVG: si cerca l'elemento sotto il mouse
    const h = hit(document.elementFromPoint(e.clientX, e.clientY));
    if (!h) return;
    if (h.kind === 'pill' && h.key) {
      const o = pillOwner(h.key);
      app.requestEdit(o.ref, o.field);
    } else if (isElement(h.kind)) editDefault({ kind: h.kind, id: h.id }, toWorld(e.clientX, e.clientY));
  }

  const editing = $derived.by(() => {
    const req = app.editRequest;
    if (!req) return null;
    const { ref, field } = req;
    let value = '';
    let at: Point | null = null;
    let label = 'Nome';
    if (ref.kind === 'router') {
      const r = t.routers.find((e) => e.id === ref.id);
      if (!r) return null;
      value = r.name;
      at = { x: r.pos.x, y: r.pos.y + 14 };
      label = 'Nome del router';
    } else if (ref.kind === 'lan') {
      const l = t.lans.find((e) => e.id === ref.id);
      if (!l) return null;
      if (field === 'minIP') {
        value = String(l.minIP);
        at = { x: l.pos.x, y: l.pos.y - SIZE.lanCard.h / 2 + 35 };
        label = 'minIP (host richiesti)';
      } else if (field === 'routerIface') {
        const c = g.cables.find((x) => x.key === `lan:${l.id}`);
        value = l.routerIface.value;
        at = c ? { x: c.pill.x, y: c.pill.y } : null;
        label = 'Interfaccia del router';
      } else {
        value = l.name;
        at = { x: l.pos.x, y: l.pos.y + 69 };
        label = 'Nome del dominio';
      }
    } else if (ref.kind === 'link') {
      const k = t.links.find((e) => e.id === ref.id);
      if (!k) return null;
      if (field === 'ifaceA' || field === 'ifaceB') {
        const c = g.cables.find((x) => x.key === `link:${k.id}:${field === 'ifaceA' ? 'a' : 'b'}`);
        value = field === 'ifaceA' ? k.ifaceA.value : k.ifaceB.value;
        at = c ? { x: c.pill.x, y: c.pill.y } : null;
        label = 'Interfaccia del router';
      } else {
        const p = g.linkPos.get(k.id);
        value = k.name;
        at = p ? { x: p.x, y: p.y + 24 } : null;
        label = 'Nome del dominio di collegamento';
      }
    } else if (ref.kind === 'pc') {
      const p = t.pcs.find((e) => e.id === ref.id);
      if (!p) return null;
      if (field === 'iface') {
        const c = g.cables.find((x) => x.key === `pc:${p.id}`);
        value = p.iface.value;
        at = c ? { x: c.pill.x, y: c.pill.y } : null;
        label = 'Interfaccia del PC';
      } else {
        value = p.name;
        at = { x: p.pos.x, y: p.pos.y + 33 };
        label = 'Nome del PC';
      }
    } else if (ref.kind === 'area') {
      const a = g.areas.find((e) => e.id === ref.id);
      if (!a) return null;
      value = a.name;
      at = { x: a.x + 18 + a.labelW / 2, y: a.y };
      label = "Nome dell'area";
    }
    if (!at) return null;
    return { req, value, label, screen: toScreen(at), numeric: field === 'minIP' };
  });

  /* ------------------------------------------------------------------ */
  /* Tastiera                                                            */
  /* ------------------------------------------------------------------ */

  function onkeydown(e: KeyboardEvent) {
    const step = e.shiftKey ? 1 : SIZE.grid;
    switch (e.key) {
      case 'Delete':
      case 'Backspace':
        app.deleteSelection();
        break;
      case 'ArrowLeft':
        app.nudge(-step, 0);
        break;
      case 'ArrowRight':
        app.nudge(step, 0);
        break;
      case 'ArrowUp':
        app.nudge(0, -step);
        break;
      case 'ArrowDown':
        app.nudge(0, step);
        break;
      case 'Enter':
        if (app.selection.length === 1) app.requestEdit(app.selection[0], 'name');
        break;
      case 'Escape':
        app.selection = [];
        app.selectedCable = null;
        app.tool = 'select';
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  /* ------------------------------------------------------------------ */
  /* Stato visivo                                                        */
  /* ------------------------------------------------------------------ */

  const status = (kind: ElementRef['kind'], id: string) => {
    const k = `${kind}:${id}`;
    return app.errorKeys.has(k) ? 'error' : app.warningKeys.has(k) ? 'warning' : null;
  };

  /** Riquadri di evidenziazione: selezione (blu), errori (rosso), avvisi (ambra); l'errore prevale. */
  const highlights = $derived.by(() => {
    const severity = new Map<string, { ref: ElementRef; cls: 'error' | 'warning' }>();
    for (const i of app.issues)
      for (const r of i.refs) {
        const k = refKey(r);
        if (severity.get(k)?.cls !== 'error') severity.set(k, { ref: r, cls: i.severity });
      }
    const out: { key: string; box: { x: number; y: number; w: number; h: number }; cls: string }[] = [];
    const push = (ref: ElementRef, cls: string) => {
      if (ref.kind === 'area' && !t.showAreas) return;
      const b = boxOf(ref);
      if (b) out.push({ key: `${refKey(ref)}:${cls}`, box: b, cls });
    };
    for (const { ref, cls } of severity.values()) push(ref, cls);
    for (const r of app.selection) push(r, 'selected');
    return out;
  });

  const handle = $derived.by(() => {
    if (app.selection.length !== 1 || app.readOnly) return null;
    const r = app.selection[0];
    if (r.kind === 'area' || r.kind === 'link') return null;
    const b = boxOf(r);
    return b ? { x: b.x + b.w, y: b.y } : null;
  });

  const cursor = $derived(app.tool === 'select' ? 'default' : app.tool === 'connect' ? 'crosshair' : 'copy');
  const label = (kind: string, name: string) => `${kind} ${name}`;
</script>

<div class="wrap" bind:this={wrap}>
  <!-- role="application": l'editor gestisce da sé tastiera e puntatore -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <svg
    bind:this={svgEl}
    class="canvas"
    role="application"
    aria-label="Editor della topologia. Frecce per spostare, Canc per eliminare, Invio per rinominare."
    tabindex="0"
    style:cursor
    {onpointerdown}
    {onpointermove}
    {onpointerup}
    onpointercancel={onpointerup}
    {ondblclick}
    {onkeydown}
  >
    <defs>
      {@html defs}
      <pattern id="ns-grid" width={SIZE.grid} height={SIZE.grid} patternUnits="userSpaceOnUse">
        <circle cx="0.5" cy="0.5" r="1" fill="#94a3b8" fill-opacity="0.55" />
      </pattern>
    </defs>
    <g transform="translate({app.view.pan.x} {app.view.pan.y}) scale({app.view.zoom})">
      <!-- Foglio: corrisponde all'area esportata -->
      <rect class="paper" x={g.bounds.x} y={g.bounds.y} width={g.bounds.w} height={g.bounds.h} rx="6" />
      {#if app.view.grid}
        <rect x={g.bounds.x} y={g.bounds.y} width={g.bounds.w} height={g.bounds.h} fill="url(#ns-grid)" pointer-events="none" />
      {/if}

      {#if t.showAreas}
        {#each g.areas as a (a.id)}
          <g data-kind="area" data-id={a.id} class="el" role="button" tabindex="-1" aria-label={label('Area', a.name)}>
            {@html areaMarkup(a)}
          </g>
        {/each}
      {/if}

      {#each g.cables as c (c.key)}
        <g data-kind="cable" data-key={c.key} class="cable" class:sel={app.selectedCable === c.key}>
          <path d={roundedPath(c.points)} class="hitline" />
          {@html cableMarkup(c)}
        </g>
      {/each}

      {#each t.links as k (k.id)}
        {@const p = g.linkPos.get(k.id)}
        {#if p}
          <g data-kind="link" data-id={k.id} class="el" role="button" tabindex="0" aria-label={label('Dominio di collegamento', k.name)}
            onfocus={() => app.select([{ kind: 'link', id: k.id }])}>
            {@html linkCardMarkup(k.name, p.x, p.y)}
          </g>
        {/if}
      {/each}

      {#each t.routers as r (r.id)}
        <g data-kind="router" data-id={r.id} class="el" role="button" tabindex="0" aria-label={label('Router', r.name)}
          onfocus={() => app.select([{ kind: 'router', id: r.id }])}>
          <rect x={r.pos.x - 62} y={r.pos.y - 46} width="124" height="92" fill="transparent" />
          {@html routerMarkup(r.pos.x, r.pos.y, r.name)}
        </g>
      {/each}

      {#each t.lans as l (l.id)}
        <g data-kind="lan" data-id={l.id} class="el" role="button" tabindex="0" aria-label={`Dominio LAN ${l.name}, minIP ${l.minIP}`}
          onfocus={() => app.select([{ kind: 'lan', id: l.id }])}>
          {@html lanCardMarkup(l, l.pos.x, l.pos.y)}
        </g>
      {/each}

      {#each t.pcs as p (p.id)}
        <g data-kind="pc" data-id={p.id} class="el" role="button" tabindex="0" aria-label={label('PC', p.name)}
          onfocus={() => app.select([{ kind: 'pc', id: p.id }])}>
          <rect x={p.pos.x - 30} y={p.pos.y - 28} width="60" height="74" fill="transparent" />
          {@html pcMarkup(p.name, p.pos.x, p.pos.y)}
        </g>
      {/each}

      {#each g.cables as c (c.key)}
        {#if c.pill.text}
          <g data-kind="pill" data-key={c.key} class="pill">{@html pillMarkup(c.pill)}</g>
        {/if}
      {/each}

      <g pointer-events="none">{@html startBoxMarkup(g.startBox)}</g>

      <!-- Evidenziazioni -->
      <g pointer-events="none">
        {#each highlights as h (h.key)}
          <rect class="hl {h.cls}" x={h.box.x} y={h.box.y} width={h.box.w} height={h.box.h} rx="12" />
        {/each}
        {#if rubber}
          <line class="rubber" x1={rubber.from.x} y1={rubber.from.y} x2={rubber.to.x} y2={rubber.to.y} />
        {/if}
      </g>
      {#if handle}
        <g data-kind="handle" class="handle" transform="translate({handle.x} {handle.y}) scale({1 / Math.max(app.view.zoom, 0.5)})">
          <title>Trascina su un altro elemento per collegarli</title>
          <circle r="13" />
          <path d="M-6 0h12M0 -6v12" />
        </g>
      {/if}
    </g>
  </svg>

  {#if editing}
    {#key editing.req.key}
      <InlineEditor
        x={editing.screen.x}
        y={editing.screen.y}
        value={editing.value}
        label={editing.label}
        numeric={editing.numeric}
        oncommit={(v) => {
          const err = v === editing.value ? null : app.setField(editing.req.ref, editing.req.field, v);
          if (!err) app.editRequest = null;
          return err;
        }}
        oncancel={() => (app.editRequest = null)}
      />
    {/key}
  {/if}
</div>

<style>
  .wrap {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    background: var(--canvas-bg);
    overflow: hidden;
  }
  .canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
  }
  .canvas:focus-visible {
    box-shadow: inset 0 0 0 3px rgb(29 95 209 / 0.35);
  }
  .paper {
    fill: var(--paper);
    filter: drop-shadow(0 2px 8px rgb(15 23 42 / 0.12));
  }
  .el {
    cursor: grab;
  }
  .el:active {
    cursor: grabbing;
  }
  .el:focus {
    outline: none;
  }
  .hitline {
    fill: none;
    stroke: transparent;
    stroke-width: 14;
    cursor: pointer;
  }
  .cable.sel :global(path:not(.hitline)) {
    stroke: #2563eb;
    stroke-width: 4.5;
  }
  .pill {
    cursor: text;
  }
  .hl {
    fill: none;
    stroke-width: 2.5;
  }
  .hl.selected {
    stroke: #2563eb;
    stroke-dasharray: 6 4;
  }
  .hl.error {
    stroke: #e11d48;
    stroke-width: 3.5;
    fill: #e11d48;
    fill-opacity: 0.06;
  }
  .hl.warning {
    stroke: #f59e0b;
    stroke-width: 3;
  }
  .rubber {
    stroke: #2563eb;
    stroke-width: 3;
    stroke-dasharray: 8 5;
  }
  .handle {
    cursor: crosshair;
  }
  .handle circle {
    fill: #2563eb;
    stroke: #fff;
    stroke-width: 2.5;
  }
  .handle path {
    stroke: #fff;
    stroke-width: 2.5;
    stroke-linecap: round;
  }
</style>
