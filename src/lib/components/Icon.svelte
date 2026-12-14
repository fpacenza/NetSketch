<script lang="ts">
  /**
   * Icone vettoriali minimali (tratto 1.8, griglia 24×24), senza librerie esterne.
   */
  const PATHS: Record<string, string> = {
    new: 'M6 3h8l4 4v14H6z M14 3v4h4 M12 11v6 M9 14h6',
    open: 'M3 7h6l2 2h10v10H3z',
    save: 'M5 3h11l3 3v15H5z M8 3v5h7V3 M8 21v-7h8v7',
    undo: 'M9 7L4 12l5 5 M4 12h11a5 5 0 0 1 0 10h-3',
    redo: 'M15 7l5 5-5 5 M20 12H9a5 5 0 0 0 0 10h3',
    select: 'M5 3l13 8-6 1.5L9 19z',
    router: 'M4 9c0-2 3.6-3.5 8-3.5S20 7 20 9v6c0 2-3.6 3.5-8 3.5S4 17 4 15z M4 9c0 2 3.6 3.5 8 3.5S20 11 20 9',
    lan: 'M3 10l3-3h15l-3 3z M3 10h15v6H3z M18 10l3-3v6l-3 3 M6 13h1 M9 13h1 M12 13h1',
    pc: 'M3 4h18v12H3z M9 20h6 M12 16v4',
    connect: 'M7 17L17 7 M5 19a2 2 0 1 0 0-.01 M19 5a2 2 0 1 0 0-.01',
    trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
    layout: 'M4 4h6v6H4z M14 4h6v6h-6z M9 14h6v6H9z M7 10v2h10v-2 M12 12v2',
    renumber: 'M4 6h3v6 M4 12h6 M14 6h4a2 2 0 0 1 0 4h-3 4a2 2 0 0 1 0 4h-5',
    grid: 'M4 4h16v16H4z M4 10h16 M4 15h16 M10 4v16 M15 4v16',
    magnet: 'M6 4v8a6 6 0 0 0 12 0V4 M6 4h4v8a2 2 0 0 0 4 0V4h4',
    zoomIn: 'M10 4a6 6 0 1 0 0 12 6 6 0 1 0 0-12z M20 20l-5.5-5.5 M10 7v6 M7 10h6',
    zoomOut: 'M10 4a6 6 0 1 0 0 12 6 6 0 1 0 0-12z M20 20l-5.5-5.5 M7 10h6',
    fit: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
    export: 'M12 3v12 M7 10l5 5 5-5 M4 17v4h16v-4',
    solution: 'M4 4h16v16H4z M4 9h16 M9 9v11',
    dice: 'M5 5h14v14H5z M9 9h.01 M15 9h.01 M12 12h.01 M9 15h.01 M15 15h.01',
    play: 'M7 5l12 7-12 7z',
    reset: 'M4 12a8 8 0 1 0 3-6.2 M4 4v5h5',
    plus: 'M12 5v14 M5 12h14',
    close: 'M6 6l12 12 M18 6L6 18',
    warning: 'M12 4l9 16H3z M12 10v4 M12 17h.01',
    error: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M12 8v5 M12 16h.01',
    ok: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M8 12l3 3 5-6',
    copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
    area: 'M4 4h16v16H4z',
    help: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14 M12 17h.01',
    menu: 'M4 6h16 M4 12h16 M4 18h16',
  };

  let { name, size = 18, label }: { name: string; size?: number; label?: string } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden={label ? undefined : 'true'}
  role={label ? 'img' : undefined}
  aria-label={label}
>
  <path d={PATHS[name] ?? ''} />
</svg>
