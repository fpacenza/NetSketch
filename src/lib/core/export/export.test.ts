import { describe, expect, it } from 'vitest';
import { computeGeometry } from '../geometry';
import { renderSvg } from '../render/svg';
import { computeSolution } from '../solution';
import { referenceTopology } from '../test-helpers';
import { buildMoodleXml, cdata, DEFAULT_QUESTION_TEXT, fillTemplate } from './moodle';
import { solutionToCsv, solutionToHtml, solutionToTsv } from './tables';

describe('esportazione della soluzione', () => {
  const s = computeSolution(referenceTopology());

  it('CSV con BOM, separatore ; e tutte le sezioni', () => {
    const csv = solutionToCsv(s);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv).toContain('BD1;GREEN;1500;11;/21;255.255.248.0;2046;10.0.32.0;10.0.32.1;10.0.39.254;10.0.39.255');
    expect(csv).toContain('Tabella di instradamento di R3');
    expect(csv).toContain('Blocco minimo');
  });

  it('TSV e HTML contengono le stesse informazioni', () => {
    expect(solutionToTsv(s)).toContain('RED\tR2\t10.0.0.0/19');
    const html = solutionToHtml(s);
    expect(html).toContain('<table');
    expect(html).toContain('10.0.0.0/18');
  });
});

describe('XML Moodle', () => {
  it('incorpora l’immagine in base64 e la richiama con @@PLUGINFILE@@', () => {
    const html = fillTemplate(DEFAULT_QUESTION_TEXT, { rete: '10.0.0.0/15', imageName: 'topologia 1.png', imageWidth: 900, alt: 'Topologia' });
    const xml = buildMoodleXml(
      [{ name: 'Variante 1', html, imageBase64: 'iVBORw0KGgo=', imageName: 'topologia 1.png', imageWidth: 900, graderHtml: '<p>sol ]]> x</p>' }],
      'Verifiche/Subnetting',
    );
    expect(xml).toContain('<question type="category">');
    expect(xml).toContain('$course$/top/Verifiche/Subnetting');
    expect(xml).toContain('<question type="essay">');
    expect(xml).toContain('src="@@PLUGINFILE@@/topologia%201.png"');
    expect(xml).toContain('<file name="topologia 1.png" path="/" encoding="base64">iVBORw0KGgo=</file>');
    expect(xml).toContain('<graderinfo format="html">');
    // La sequenza ]]> nella soluzione non rompe il CDATA
    expect(xml).toContain(']]]]><![CDATA[>');
    // Nessun link esterno
    expect(xml).not.toMatch(/https?:\/\//);
  });

  it('CDATA semplice', () => {
    expect(cdata('a<b')).toBe('<![CDATA[a<b]]>');
  });
});

describe('SVG', () => {
  it('è un documento autonomo con viewBox, defs e tutti gli elementi', () => {
    const t = referenceTopology();
    const svg = renderSvg(t, computeGeometry(t), { background: 'white', fontCss: '@font-face{font-family:Inter}' });
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('@font-face');
    for (const text of ['R1', 'BD11', 'minIP: 3100', 'PC17', 'GREEN', 'G1/1', 'Fa0', '10.0.0.0/15']) expect(svg).toContain(text);
  });

  it('senza aree visibili non disegna i riquadri', () => {
    const t = referenceTopology();
    t.showAreas = false;
    expect(renderSvg(t, computeGeometry(t))).not.toContain('stroke-dasharray');
  });
});
