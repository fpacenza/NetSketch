/**
 * Costanti grafiche condivise da layout, geometria e disegno SVG.
 * Dimensioni in unità SVG (1 unità = 1 px all'esportazione 1x).
 * Lo stile riprende l'immagine di riferimento: router cilindrici blu, card bianche
 * arrotondate con badge ambra, switch in prospettiva, monitor stilizzati.
 */

export const FONT_SANS = "Inter, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
export const FONT_MONO = "'JetBrains Mono', 'Cascadia Mono', Consolas, Menlo, monospace";

export const SIZE = {
  router: { w: 120, h: 88, rx: 60, ry: 20 },
  lanCard: { w: 150, h: 190, r: 14 },
  linkCard: { w: 140, h: 86, r: 12 },
  pc: { w: 46, h: 44 },
  pill: { h: 18, charW: 7.2, pad: 9 },
  startBox: { x: 40, y: 30, h: 52 },
  areaPad: { side: 15, top: 50, bottom: 22 },
  grid: 20,
};

export const LAYOUT = {
  /** Distanza verticale tra il centro del router e la cima delle card LAN. */
  routerToLanTop: 215,
  /** Distanza tra il fondo della card LAN e il centro dei PC. */
  lanToPc: 105,
  /** Spaziatura orizzontale tra i PC di una stessa LAN. */
  pcSpacing: 56,
  /** Spazio tra le card LAN. */
  lanGap: 30,
  /** Spazio tra i gruppi di LAN di router diversi. */
  groupGap: 70,
  /** Distanza minima tra router vicini sulla fila (lascia posto alla card di collegamento). */
  minRouterGap: 520,
  /** Altezza del primo livello di archi sopra la fila e incremento tra livelli. */
  arcBase: 230,
  arcStep: 125,
  /** Margine sinistro. */
  marginX: 50,
  /** Spazio libero sopra il primo livello di archi (per il riquadro della rete di partenza). */
  top: 130,
};

export const COLORS = {
  cable: '#3e4a5b',
  pcCable: '#8a94a3',
  routerTop: ['#4a7fc1', '#21508f'],
  routerBody: ['#1d4a86', '#0c2346'],
  lanCardStroke: '#bfe4dd',
  linkCardStroke: '#d5dae2',
  lanSwitchTop: ['#40c2ad', '#1f9c88'],
  lanSwitchFront: ['#147d6e', '#0c5f53'],
  linkSwitchTop: ['#c4ccd8', '#9aa6b7'],
  linkSwitchFront: ['#6b7789', '#4b5566'],
  lanLabel: '#0f766e',
  linkLabel: '#4b5563',
  minIpFill: '#fff4dc',
  minIpStroke: '#f2b441',
  minIpText: '#b45309',
  pillStroke: '#7b8594',
  pillText: '#1f2937',
  pcScreen: ['#5aa9ff', '#1f6fe0'],
  pcBezel: '#1e3557',
  pcLabel: '#1f2937',
  startStroke: '#1e3a5f',
  startText: '#1e3a5f',
  error: '#e11d48',
  selection: '#2563eb',
};

/** Larghezza stimata di un testo (per dimensionare pillole e riquadri senza misurare il DOM). */
export function textWidth(text: string, fontSize: number, mono = false): number {
  if (mono) return text.length * fontSize * 0.6;
  let w = 0;
  for (const ch of text) {
    if ('il.:,;|!\'1 '.includes(ch)) w += 0.32;
    else if ('mwMW'.includes(ch)) w += 0.86;
    else if (ch >= 'A' && ch <= 'Z') w += 0.68;
    else if (ch >= '0' && ch <= '9') w += 0.6;
    else w += 0.56;
  }
  return w * fontSize;
}

export function pillWidth(text: string): number {
  return Math.max(30, text.length * SIZE.pill.charW + 2 * SIZE.pill.pad);
}
