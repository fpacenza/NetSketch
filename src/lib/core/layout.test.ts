import { describe, expect, it } from 'vitest';
import { generate } from './generator';
import { computeGeometry } from './geometry';
import { defaultParams } from './params';
import { SIZE } from './theme';
import { referenceTopology } from './test-helpers';

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  what: string;
}
const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function collisions(rects: Rect[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) if (overlap(rects[i], rects[j])) out.push(`${rects[i].what} × ${rects[j].what}`);
  return out;
}

describe('layout automatico senza sovrapposizioni', () => {
  it('pillole, card e router non si sovrappongono (2–6 router, densità variabile)', () => {
    for (let seed = 0; seed < 120; seed++) {
      const p = { ...defaultParams(), seed, routersMin: 2, routersMax: 6, linkDensity: (seed * 13) % 101, startNetwork: '10.0.0.0/8' };
      const r = generate(p);
      if (!r.ok) throw new Error(r.error);
      const t = r.topology;
      const g = computeGeometry(t);
      const rects: Rect[] = [];
      for (const c of g.cables)
        if (c.pill.text) rects.push({ x0: c.pill.x - c.pill.w / 2, x1: c.pill.x + c.pill.w / 2, y0: c.pill.y - 9, y1: c.pill.y + 9, what: `pill ${c.key}` });
      for (const [id, pos] of g.linkPos)
        rects.push({ x0: pos.x - SIZE.linkCard.w / 2, x1: pos.x + SIZE.linkCard.w / 2, y0: pos.y - SIZE.linkCard.h / 2, y1: pos.y + SIZE.linkCard.h / 2, what: `link ${id}` });
      for (const rt of t.routers) rects.push({ x0: rt.pos.x - 60, x1: rt.pos.x + 60, y0: rt.pos.y - 44, y1: rt.pos.y + 44, what: `router ${rt.name}` });
      for (const l of t.lans)
        rects.push({ x0: l.pos.x - SIZE.lanCard.w / 2, x1: l.pos.x + SIZE.lanCard.w / 2, y0: l.pos.y - SIZE.lanCard.h / 2, y1: l.pos.y + SIZE.lanCard.h / 2, what: `lan ${l.name}` });
      expect(collisions(rects), `seed ${seed}`).toEqual([]);
    }
  });

  it('le aree di router diversi non si sovrappongono', () => {
    for (let seed = 0; seed < 60; seed++) {
      const r = generate({ ...defaultParams(), seed, routersMin: 2, routersMax: 6, lansMin: 1, lansMax: 4, pcsMin: 0, pcsMax: 6, startNetwork: '10.0.0.0/8' });
      if (!r.ok) throw new Error(r.error);
      const g = computeGeometry(r.topology);
      const rects = g.areas.map((a) => ({ x0: a.x, x1: a.x + a.w, y0: a.y, y1: a.y + a.h, what: a.name }));
      expect(collisions(rects), `seed ${seed}`).toEqual([]);
    }
  });

  it('esempio di riferimento: i router stanno su una fila e l’arco R1–R3 sta sopra', () => {
    const t = referenceTopology();
    const g = computeGeometry(t);
    const ys = new Set(t.routers.map((r) => r.pos.y));
    expect(ys.size).toBe(1);
    const arc = g.linkPos.get('k11')!;
    expect(arc.y).toBeLessThan(t.routers[0].pos.y - 150);
    // Un solo arco: stile diagonale come nel disegno classico (due punti per cavo)
    expect(g.cables.filter((c) => c.key.startsWith('link:k11')).every((c) => c.points.length === 2)).toBe(true);
  });

  it('il canvas si allarga con il numero di LAN', () => {
    const small = generate({ ...defaultParams(), seed: 3, lansMin: 1, lansMax: 1 });
    const big = generate({ ...defaultParams(), seed: 3, lansMin: 4, lansMax: 4 });
    if (!small.ok || !big.ok) throw new Error();
    expect(computeGeometry(big.topology).bounds.w).toBeGreaterThan(computeGeometry(small.topology).bounds.w);
  });
});
