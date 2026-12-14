/// <reference types="node" />
/**
 * Garantisce che il core resti "puro": nessun import da Svelte, Tauri, dalle
 * altre cartelle dell'app o da moduli Node, e nessun uso di API del browser.
 * Così può essere riusato tale e quale in una futura versione web o in uno script.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith('test-helpers.ts') ? [p] : [];
  });
}

const FORBIDDEN_IMPORT = /from\s+['"](svelte|@tauri-apps\/[^'"]*|node:[^'"]*|\.\.\/(\.\.\/)*(state|platform|components)[^'"]*)['"]/;
const FORBIDDEN_GLOBAL = /\b(window|document|localStorage|navigator|fetch)\s*[.(]/;

describe('purezza del core', () => {
  const files = sources(ROOT);

  it('trova i sorgenti', () => expect(files.length).toBeGreaterThan(10));

  it.each(files.map((f) => [f.slice(ROOT.length + 1), f]))('%s non dipende da DOM, Svelte o Tauri', (_n, file) => {
    // I commenti possono citare liberamente queste parole
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(FORBIDDEN_IMPORT);
    expect(code).not.toMatch(FORBIDDEN_GLOBAL);
  });
});
