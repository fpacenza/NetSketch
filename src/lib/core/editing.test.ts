import { describe, expect, it } from 'vitest';
import { allocate } from './allocation';
import { addArea, addLan, addPc, addRouter, connect, deleteElements } from './edit';
import { parseProject, serializeProject, DEFAULT_VIEW } from './fileformat';
import { History } from './history';
import { emptyTopology, type Topology } from './model';
import { defaultParams } from './params';
import { applyNaming, renumber } from './renumber';
import { referenceTopology } from './test-helpers';
import { validateTopology } from './validation';

const codes = (t: Topology) => validateTopology(t, allocate(t)).map((i) => i.code);

describe('validazione', () => {
  it('la topologia di riferimento non ha errori', () => {
    expect(validateTopology(referenceTopology(), allocate(referenceTopology())).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('segnala LAN senza router, PC senza LAN e router isolati', () => {
    const t = referenceTopology();
    t.lans[0].routerId = null;
    t.pcs[0].lanId = null;
    t.links = t.links.filter((k) => k.a !== 'r3' && k.b !== 'r3');
    const issues = validateTopology(t, allocate(t));
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(['lan-no-router', 'pc-no-lan', 'graph-disconnected']));
    const disc = issues.find((i) => i.code === 'graph-disconnected')!;
    expect(disc.refs).toEqual([{ kind: 'router', id: 'r3' }]);
  });

  it('segnala l’area non accorpabile', () => {
    const t = referenceTopology();
    t.lans.find((l) => l.name === 'BD4')!.areaId = 'a1';
    expect(codes(t)).toContain('area-not-aggregatable');
  });

  it('segnala la rete di partenza insufficiente senza bloccare', () => {
    const t = referenceTopology();
    t.startNetwork = '10.0.0.0/19';
    expect(codes(t)).toContain('start-too-small');
  });

  it('segnala nomi e interfacce duplicati', () => {
    const t = referenceTopology();
    t.pcs[1].name = 'PC1';
    t.lans[1].routerIface = { value: 'G0/0', auto: false };
    expect(codes(t)).toEqual(expect.arrayContaining(['duplicate-name', 'duplicate-iface']));
  });
});

describe('editing manuale', () => {
  it('costruisce una topologia valida da zero', () => {
    const t = emptyTopology('192.168.0.0/24');
    const r1 = addRouter(t, { x: 100, y: 100 });
    const r2 = addRouter(t, { x: 600, y: 100 });
    const l1 = addLan(t, { x: 100, y: 400 }, r1, 50);
    const l2 = addLan(t, { x: 600, y: 400 });
    expect(connect(t, { kind: 'router', id: r1 }, { kind: 'router', id: r2 }).ok).toBe(true);
    expect(connect(t, { kind: 'lan', id: l2 }, { kind: 'router', id: r2 }).ok).toBe(true);
    addPc(t, { x: 100, y: 600 }, l1);
    expect(t.routers.map((r) => r.name)).toEqual(['R1', 'R2']);
    expect(t.lans.map((l) => l.name)).toEqual(['BD1', 'BD2']);
    expect(t.links[0].name).toBe('BD3');
    expect(t.lans[1].routerIface.value).toBe('G0/0');
    expect(validateTopology(t, allocate(t)).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('rifiuta collegamenti non ammessi o duplicati', () => {
    const t = referenceTopology();
    expect(connect(t, { kind: 'router', id: 'r1' }, { kind: 'router', id: 'r2' }).ok).toBe(false);
    expect(connect(t, { kind: 'router', id: 'r1' }, { kind: 'pc', id: 'p1' }).ok).toBe(false);
    expect(connect(t, { kind: 'lan', id: 'l1' }, { kind: 'lan', id: 'l2' }).ok).toBe(false);
  });

  it('eliminare un router toglie i suoi collegamenti e lascia le LAN scollegate', () => {
    const t = referenceTopology();
    deleteElements(t, [{ kind: 'router', id: 'r2' }]);
    expect(t.links.map((k) => k.name)).toEqual(['BD11']);
    expect(t.lans.filter((l) => l.routerId === null).map((l) => l.name)).toEqual(['BD4', 'BD5']);
    // Le interfacce di R1 vengono rinumerate: resta solo G1/0
    expect(t.links[0].ifaceA.value).toBe('G1/0');
  });

  it('eliminare una LAN elimina i suoi PC; eliminare un’area libera le LAN', () => {
    const t = referenceTopology();
    deleteElements(t, [{ kind: 'lan', id: 'l1' }, { kind: 'area', id: 'a2' }]);
    expect(t.pcs.some((p) => p.lanId === 'l1')).toBe(false);
    expect(t.lans.filter((l) => l.routerId === 'r2').every((l) => l.areaId === null)).toBe(true);
  });

  it('rinumera BD e PC dopo le eliminazioni', () => {
    const t = referenceTopology();
    deleteElements(t, [{ kind: 'lan', id: 'l2' }]);
    renumber(t);
    expect(t.lans.map((l) => l.name).sort()).toEqual(['BD1', 'BD2', 'BD3', 'BD4', 'BD5', 'BD6', 'BD7']);
    expect(t.links.map((k) => k.name)).toEqual(['BD8', 'BD9', 'BD10']);
    expect(t.pcs.map((p) => p.name)).toEqual(t.pcs.map((_, i) => `PC${i + 1}`));
  });

  it('cambiare i prefissi rinomina solo i nomi standard', () => {
    const t = referenceTopology();
    t.lans[0].name = 'UFFICIO';
    applyNaming(t, { ...t.naming, bdPrefix: 'LAN', ifLan: 'Gi0/' });
    expect(t.lans[0].name).toBe('UFFICIO');
    expect(t.lans[1].name).toBe('LAN2');
    expect(t.lans[1].routerIface.value).toMatch(/^Gi0\//);
  });

  it('nuova area con nome e colore', () => {
    const t = referenceTopology();
    const id = addArea(t);
    expect(t.areas.find((a) => a.id === id)!.name).toBe('AREA4');
  });
});

describe('annulla/ripristina', () => {
  it('ripristina gli stati nell’ordine corretto', () => {
    const h = new History<{ n: number }>();
    let s = { n: 0 };
    h.record(s);
    s = { n: 1 };
    h.record(s);
    s = { n: 2 };
    s = h.undo(s)!;
    expect(s.n).toBe(1);
    s = h.undo(s)!;
    expect(s.n).toBe(0);
    expect(h.undo(s)).toBeNull();
    s = h.redo(s)!;
    expect(s.n).toBe(1);
    h.record(s);
    expect(h.canRedo).toBe(false);
  });
});

describe('formato .topo', () => {
  const project = () => ({
    topology: referenceTopology(),
    params: defaultParams(),
    manuallyEdited: true,
    view: { ...DEFAULT_VIEW },
    createdAt: '2026-01-01T00:00:00.000Z',
  });

  it('andata e ritorno senza perdite', () => {
    const text = serializeProject(project(), '1.0.0', new Date('2026-02-01T00:00:00Z'));
    const r = parseProject(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.project.topology).toEqual(project().topology);
      expect(r.project.manuallyEdited).toBe(true);
      expect(r.readOnly).toBe(false);
    }
    expect(JSON.parse(text)).toMatchObject({ format: 'netsketch-topo', formatVersion: 1, modifiedAt: '2026-02-01T00:00:00.000Z' });
  });

  it('rifiuta file non validi con un messaggio chiaro', () => {
    expect(parseProject('non json').ok).toBe(false);
    expect(parseProject('{"format":"altro"}').ok).toBe(false);
    const broken = JSON.parse(serializeProject(project(), '1.0.0'));
    broken.topology.routers[0].pos = 'x';
    const r = parseProject(JSON.stringify(broken));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/router/);
  });

  it('un file di versione futura si apre in sola lettura', () => {
    const f = JSON.parse(serializeProject(project(), '1.0.0'));
    f.formatVersion = 99;
    const r = parseProject(JSON.stringify(f));
    expect(r.ok && r.readOnly).toBe(true);
  });
});
