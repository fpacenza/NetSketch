/**
 * Menu nativo dell'applicazione (File, Modifica, Visualizza, Esporta, Aiuto).
 * Le scorciatoie usano CmdOrCtrl: Cmd su macOS, Ctrl su Windows e Linux.
 * Il menu viene ricostruito quando cambiano i file recenti o lo stato delle spunte.
 */
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from '@tauri-apps/api/menu';
import type { MenuAction, MenuState } from './types';

type Handler = (a: MenuAction, arg?: string) => void;

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export async function buildMenu(state: MenuState, onAction: Handler, isMac: boolean): Promise<void> {
  const item = (id: MenuAction, text: string, accelerator?: string, enabled = true) =>
    MenuItem.new({ id, text, accelerator, enabled, action: () => onAction(id) });
  const check = (id: MenuAction, text: string, checked: boolean, accelerator?: string) =>
    CheckMenuItem.new({ id, text, checked, accelerator, action: () => onAction(id) });
  const sep = () => PredefinedMenuItem.new({ item: 'Separator' });

  const recentItems = state.recent.length
    ? await Promise.all(
        state.recent.map((path, i) =>
          MenuItem.new({ id: `recent-${i}`, text: `${i + 1}. ${baseName(path)}`, action: () => onAction('open', path) }),
        ),
      )
    : [await MenuItem.new({ text: 'Nessun file recente', enabled: false })];

  const file = await Submenu.new({
    text: 'File',
    items: [
      await item('new', 'Nuovo', 'CmdOrCtrl+N'),
      await item('open', 'Apri…', 'CmdOrCtrl+O'),
      await Submenu.new({ text: 'File recenti', items: recentItems }),
      await sep(),
      await item('save', 'Salva', 'CmdOrCtrl+S'),
      await item('saveAs', 'Salva con nome…', 'CmdOrCtrl+Shift+S'),
      ...(isMac ? [] : [await sep(), await item('quit', 'Esci', 'CmdOrCtrl+Q')]),
    ],
  });

  // Taglia/Copia/Incolla predefiniti servono ai campi di testo (soprattutto su macOS)
  const edit = await Submenu.new({
    text: 'Modifica',
    items: [
      await item('undo', 'Annulla', 'CmdOrCtrl+Z', state.canUndo),
      await item('redo', 'Ripristina', isMac ? 'CmdOrCtrl+Shift+Z' : 'CmdOrCtrl+Y', state.canRedo),
      await sep(),
      await PredefinedMenuItem.new({ item: 'Cut', text: 'Taglia' }),
      await PredefinedMenuItem.new({ item: 'Copy', text: 'Copia' }),
      await PredefinedMenuItem.new({ item: 'Paste', text: 'Incolla' }),
      await item('selectAll', 'Seleziona tutto', 'CmdOrCtrl+A'),
      // Nessuna scorciatoia: Canc deve continuare a funzionare nei campi di testo
      await item('delete', 'Elimina selezione (Canc)'),
      await sep(),
      await item('generate', 'Genera topologia', 'CmdOrCtrl+G'),
      await item('relayout', 'Riordina layout', 'CmdOrCtrl+L'),
      await item('renumber', 'Rinumera BD e PC', 'CmdOrCtrl+Shift+R'),
    ],
  });

  const view = await Submenu.new({
    text: 'Visualizza',
    items: [
      await item('zoomIn', 'Ingrandisci', 'CmdOrCtrl+='),
      await item('zoomOut', 'Riduci', 'CmdOrCtrl+-'),
      await item('zoomReset', 'Dimensioni reali', 'CmdOrCtrl+0'),
      await item('zoomFit', 'Adatta alla finestra', 'CmdOrCtrl+9'),
      await sep(),
      await check('toggleGrid', 'Griglia', state.grid),
      await check('toggleSnap', 'Aggancio alla griglia', state.snap),
      await check('toggleAreas', 'Mostra aree', state.areas),
      await check('toggleSolution', 'Soluzione (vista docente)', state.solution, 'CmdOrCtrl+Shift+D'),
    ],
  });

  const exp = await Submenu.new({
    text: 'Esporta',
    items: [
      await item('exportImage', 'Immagine (SVG/PNG)…', 'CmdOrCtrl+E'),
      await item('copyImage', "Copia l'immagine negli appunti", 'CmdOrCtrl+Shift+C'),
      await item('exportPdf', 'PDF con soluzione…', 'CmdOrCtrl+P'),
      await sep(),
      await item('copyTables', 'Copia le tabelle della soluzione'),
      await item('exportCsv', 'Soluzione in CSV…'),
      await sep(),
      await item('exportMoodle', 'Domanda Moodle (XML)…'),
      await item('exportMoodleBulk', 'Varianti in blocco per Moodle…'),
    ],
  });

  const help = await Submenu.new({
    text: 'Aiuto',
    items: [
      await item('guide', 'Guida rapida', 'F1'),
      await item('checkUpdates', 'Controlla aggiornamenti…'),
      ...(isMac ? [] : [await sep(), await item('about', 'Informazioni su NetSketch')]),
    ],
  });

  const items = [file, edit, view, exp, help];
  if (isMac) {
    // Su macOS il primo sottomenu è il menu dell'applicazione
    const app = await Submenu.new({
      text: 'NetSketch',
      items: [
        await item('about', 'Informazioni su NetSketch'),
        await sep(),
        await PredefinedMenuItem.new({ item: 'Hide', text: 'Nascondi NetSketch' }),
        await PredefinedMenuItem.new({ item: 'HideOthers', text: 'Nascondi altre' }),
        await PredefinedMenuItem.new({ item: 'ShowAll', text: 'Mostra tutte' }),
        await sep(),
        await item('quit', 'Esci da NetSketch', 'CmdOrCtrl+Q'),
      ],
    });
    items.unshift(app);
  }
  const menu = await Menu.new({ items });
  await menu.setAsAppMenu();
}
