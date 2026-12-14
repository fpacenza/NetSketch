/**
 * Esportazioni: compongono le funzioni pure del core con l'adattatore di piattaforma.
 */
import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import interSemi from '@fontsource/inter/files/inter-latin-600-normal.woff2?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import monoBold from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2?url';
import {
  buildMoodleXml,
  computeGeometry,
  computeSolution,
  DEFAULT_QUESTION_TEXT,
  DEFAULT_REPORT_TITLE,
  fillTemplate,
  fingerprint,
  generate,
  renderSvg,
  reportPages,
  solutionToCsv,
  solutionToHtml,
  solutionToTsv,
  type MoodleQuestion,
  type Params,
  type Topology,
} from '../core';
import { platform } from '../platform';

export type Background = 'transparent' | 'white';

let fontCssCache: string | null = null;

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

/** Regole @font-face con Inter e JetBrains Mono incorporati in base64 (per l'SVG esportato). */
export async function fontCss(): Promise<string> {
  if (fontCssCache !== null) return fontCssCache;
  const face = async (url: string, family: string, weight: number) => {
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    return `@font-face{font-family:'${family}';font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${toBase64(buf)}) format('woff2');}`;
  };
  try {
    fontCssCache = (
      await Promise.all([face(interSemi, 'Inter', 600), face(interBold, 'Inter', 700), face(monoBold, 'JetBrains Mono', 700)])
    ).join('');
  } catch {
    fontCssCache = '';
  }
  return fontCssCache;
}

let regularCssCache: string | null = null;

/** Come fontCss(), più Inter normale (400) usato dal testo delle pagine PDF. */
async function reportFontCss(): Promise<string> {
  if (regularCssCache === null) {
    try {
      const buf = new Uint8Array(await (await fetch(interRegular)).arrayBuffer());
      regularCssCache = `@font-face{font-family:'Inter';font-weight:400;font-style:normal;src:url(data:font/woff2;base64,${toBase64(buf)}) format('woff2');}`;
    } catch {
      regularCssCache = '';
    }
  }
  return regularCssCache + (await fontCss());
}

export interface RenderedSvg {
  svg: string;
  width: number;
  height: number;
}

export async function exportSvg(t: Topology, background: Background, embedFonts = true): Promise<RenderedSvg> {
  const g = computeGeometry(t);
  const svg = renderSvg(t, g, { background, fontCss: embedFonts ? await fontCss() : undefined });
  return { svg, width: g.bounds.w, height: g.bounds.h };
}

export async function renderPng(t: Topology, scale: number, background: Background): Promise<Uint8Array> {
  // Per il PNG su desktop i font arrivano da resvg (incorporati nel binario): l'SVG può restare leggero
  const desktop = platform().kind === 'tauri';
  const { svg, width, height } = await exportSvg(t, background, !desktop);
  return platform().rasterizeSvg(svg, scale, width, height);
}

function baseName(name: string | null): string {
  return (name ?? 'topologia').replace(/ \(recuperato\)$/, '').replace(/\.topo$/i, '');
}

export async function saveImage(t: Topology, fileName: string | null, format: 'svg' | 'png', scale: number, background: Background): Promise<string | null> {
  const base = baseName(fileName);
  if (format === 'svg') {
    const { svg } = await exportSvg(t, background);
    return platform().saveTextFile({ title: 'Esporta SVG', defaultName: `${base}.svg`, filters: [{ name: 'Immagine SVG', extensions: ['svg'] }] }, svg);
  }
  const png = await renderPng(t, scale, background);
  return platform().saveBinaryFile({ title: 'Esporta PNG', defaultName: `${base}${scale > 1 ? `@${scale}x` : ''}.png`, filters: [{ name: 'Immagine PNG', extensions: ['png'] }] }, png);
}

export async function copyImage(t: Topology, scale: number, background: Background): Promise<void> {
  await platform().copyImage(await renderPng(t, scale, background));
}

export interface PdfOptions {
  title: string;
  includeSolution: boolean;
}

/**
 * Documento PDF: pagina con il disegno e, se richiesto, pagine con la soluzione.
 * Su desktop i font sono quelli incorporati in Rust; nel browser vanno nell'SVG.
 */
export async function savePdf(t: Topology, fileName: string | null, o: PdfOptions): Promise<string | null> {
  const desktop = platform().kind === 'tauri';
  const pages = reportPages(t, { ...o, fontCss: desktop ? undefined : await reportFontCss() });
  const suffix = o.includeSolution ? '-soluzione' : '';
  return platform().savePdf(
    { title: 'Esporta PDF', defaultName: `${baseName(fileName)}${suffix}.pdf`, filters: [{ name: 'Documento PDF', extensions: ['pdf'] }] },
    pages,
    o.title.trim() || DEFAULT_REPORT_TITLE,
  );
}

export async function copyTables(t: Topology): Promise<void> {
  const s = computeSolution(t);
  await platform().copyText(solutionToTsv(s), solutionToHtml(s));
}

export async function saveCsv(t: Topology, fileName: string | null): Promise<string | null> {
  return platform().saveTextFile(
    { title: 'Esporta soluzione CSV', defaultName: `${baseName(fileName)}-soluzione.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] },
    solutionToCsv(computeSolution(t)),
  );
}

export interface MoodleOptions {
  category: string;
  namePrefix: string;
  template: string;
  scale: number;
  grade: number;
}

export const DEFAULT_MOODLE: MoodleOptions = {
  category: 'NetSketch/Subnetting VLSM',
  namePrefix: 'Subnetting VLSM',
  template: DEFAULT_QUESTION_TEXT,
  scale: 2,
  grade: 10,
};

async function question(t: Topology, name: string, o: MoodleOptions, imageName: string): Promise<MoodleQuestion> {
  const g = computeGeometry(t);
  const png = await renderPng(t, o.scale, 'white');
  return {
    name,
    html: fillTemplate(o.template, { rete: t.startNetwork, imageName, imageWidth: g.bounds.w, alt: 'Topologia di rete' }),
    imageBase64: toBase64(png),
    imageName,
    imageWidth: g.bounds.w,
    graderHtml: solutionToHtml(computeSolution(t)),
    defaultGrade: o.grade,
  };
}

export async function saveMoodleSingle(t: Topology, fileName: string | null, o: MoodleOptions, seed: number): Promise<string | null> {
  const q = await question(t, `${o.namePrefix} — seed ${seed}`, o, 'topologia.png');
  return platform().saveTextFile(
    { title: 'Esporta domanda Moodle', defaultName: `${baseName(fileName)}-moodle.xml`, filters: [{ name: 'XML Moodle', extensions: ['xml'] }] },
    buildMoodleXml([q], o.category),
  );
}

/**
 * K varianti diverse a partire dal seed iniziale (seed, seed+1, …), scartando quelle
 * identiche o non generabili. Tutte nella stessa categoria, per la domanda casuale di Moodle.
 */
export async function saveMoodleBulk(
  params: Params,
  k: number,
  startSeed: number,
  o: MoodleOptions,
  onProgress: (done: number, total: number) => void,
): Promise<{ path: string | null; count: number; skipped: number }> {
  const questions: MoodleQuestion[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  let seed = startSeed;
  const maxTries = k * 5 + 20;
  for (let tries = 0; questions.length < k && tries < maxTries; tries++, seed++) {
    const r = generate({ ...params, seed });
    if (!r.ok) {
      skipped++;
      continue;
    }
    const fp = fingerprint(r.topology);
    if (seen.has(fp)) {
      skipped++;
      continue;
    }
    seen.add(fp);
    const n = questions.length + 1;
    questions.push(await question(r.topology, `${o.namePrefix} — variante ${String(n).padStart(2, '0')} (seed ${seed})`, o, `topologia-${n}.png`));
    onProgress(questions.length, k);
  }
  if (!questions.length) return { path: null, count: 0, skipped };
  const path = await platform().saveTextFile(
    { title: 'Esporta varianti Moodle', defaultName: `verifica-${questions.length}-varianti.xml`, filters: [{ name: 'XML Moodle', extensions: ['xml'] }] },
    buildMoodleXml(questions, o.category),
  );
  return { path, count: questions.length, skipped };
}
