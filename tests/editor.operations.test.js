import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

const THREE = await import('three');
const { installDom } = await import('./helpers/dom.js');
const { EditorScene } = await import('../src/editor/EditorScene.js');
const { Assembly } = await import('../src/core/Assembly.js');
const { PRESETS } = await import('../src/core/Roster.js');
const { History } = await import('../src/editor/History.js');
const { sheetFor } = await import('../src/core/Armour.js');
const { SHAPES } = await import('../src/core/Shapes.js');
const { EQUIP_META, WEAPON_SLOTS } = await import('../src/core/constants.js');
const { setLocale } = await import('../src/ui/i18n.js');
const { evenLegs } = await import('../src/editor/Mirror.js');
const { Animator } = await import('../src/anim/Animator.js');
const { Rig } = await import('../src/core/Rig.js');
const { computeStats, assemblyFault } = await import('../src/core/Assembly.js');

// ============================================================
//  Building, undone.
//
//  The editor's own tests cover sculpting, history and the clipboard as
//  separate pieces. What had nothing on it is the CHAIN: place, select,
//  delete, mirror, take it back — the sequence somebody actually performs,
//  where each step hands its result to the next.
//
//  Undo is the part worth being strict about. Everything else in the game
//  can be tried again; a machine somebody spent an hour on cannot, and an
//  undo that restores ALMOST the same machine is worse than one that
//  refuses, because nothing says which parts came back wrong.
// ============================================================

/** A workbench with a machine on it and a history behind it. */
function bench(assembly = PRESETS.biped.build()) {
  const dom = installDom();
  const canvas = dom.document.createElement('canvas');
  const editor = new EditorScene({ renderer: {}, canvas, post: null });
  const history = new History();
  /*
   * A STRING, the way the app pushes one. History measures a snapshot by
   * its `.length` to keep itself inside a byte budget, so handing it an
   * object makes that budget NaN and the trimming meaningless — and a test
   * built on the wrong shape proves nothing about the real one.
   */
  const snap = () => JSON.stringify(editor.assembly.toJSON());
  editor.onBeforeChange = (label) => history.push(label, snap());
  editor.setAssembly(assembly);
  editor.enter();
  return { dom, editor, history };
}

/** The machine as a comparable string — every part, in tree order. */
const shape = (a) => JSON.stringify(a.toJSON());

describe('a chain of edits, and taking them back', () => {
  let made;

  beforeEach(() => { made = []; });
  afterEach(() => {
    for (const b of made) { try { b.dom.restore(); } catch { /* gone */ } }
  });

  it('deletes what was selected, and nothing else', () => {
    const b = bench(); made.push(b);
    const before = b.editor.assembly.parts.size;
    const victim = b.editor.assembly.list().find((p) => p.id !== b.editor.assembly.rootId
      && !b.editor.assembly.list().some((c) => c.parent === p.id));
    expect(victim, 'no leaf part to delete').toBeTruthy();

    b.editor.select(victim.id);
    b.editor.deleteSelected();
    expect(b.editor.assembly.parts.size, 'deleted more or less than one part')
      .toBe(before - 1);
    expect(b.editor.assembly.get(victim.id), 'the part is still there').toBeFalsy();
  });

  it('and puts it back exactly', () => {
    /*
     * Exactly, not nearly. A machine restored with one mount a millimetre
     * out is a machine somebody will find broken much later, with no way
     * left to tell what moved.
     */
    const b = bench(); made.push(b);
    const before = shape(b.editor.assembly);

    const victim = b.editor.assembly.list().find((p) => p.id !== b.editor.assembly.rootId);
    b.editor.select(victim.id);
    b.editor.deleteSelected();
    expect(shape(b.editor.assembly), 'nothing was deleted').not.toBe(before);

    const back = b.history.undo(shape(b.editor.assembly));
    b.editor.setAssembly(Assembly.fromJSON(JSON.parse(back.snapshot)));
    expect(shape(b.editor.assembly), 'undo restored a different machine')
      .toBe(before);
  });

  it('survives a long chain of them', () => {
    // Ten deletions and ten undos. Any step that restores almost-the-same
    // compounds, and the tenth undo is where somebody notices.
    const b = bench(); made.push(b);
    const start = shape(b.editor.assembly);
    const marks = [];

    for (let i = 0; i < 10; i++) {
      const parts = b.editor.assembly.list().filter((p) => p.id !== b.editor.assembly.rootId);
      if (!parts.length) break;
      marks.push(shape(b.editor.assembly));
      b.editor.select(parts[parts.length - 1].id);
      b.editor.deleteSelected();
    }
    expect(marks.length, 'nothing was built to undo').toBeGreaterThan(3);

    for (let i = marks.length - 1; i >= 0; i--) {
      const back = b.history.undo(shape(b.editor.assembly));
      if (!back) break;
      b.editor.setAssembly(Assembly.fromJSON(JSON.parse(back.snapshot)));
      expect(shape(b.editor.assembly), `undo ${marks.length - i} restored the wrong machine`)
        .toBe(marks[i]);
    }
    expect(shape(b.editor.assembly), 'the machine did not come all the way back')
      .toBe(start);
  });

  it('mirrors a selection to the other side', () => {
    const b = bench(); made.push(b);
    const before = b.editor.assembly.parts.size;
    const off = b.editor.assembly.list().find((p) => p.mount && Math.abs(p.mount.pos[0]) > 0.01);
    if (!off) return;   // a machine built entirely on the centre line

    b.editor.select(off.id);
    const made2 = b.editor.mirrorSelected();
    if (made2 === false) return;   // refused for a reason of its own
    expect(b.editor.assembly.parts.size, 'the mirrored part was not added')
      .toBeGreaterThan(before);
  });

  it('says so rather than doing nothing when only the core is selected', () => {
    /*
     * Four operations begin by filtering the core out, because it is the
     * one part with no mount to offset from. With only the core selected
     * that left an empty list and they returned in silence — the button
     * worked, the machine did not change, and there was no way to tell
     * which of those had happened.
     */
    for (const op of ['mirrorSelected', 'repeatSelected', 'repeatAround', 'duplicateAt']) {
      const b = bench(); made.push(b);
      const rejects = [];
      b.editor.onReject = (msg) => rejects.push(msg);
      b.editor.select(b.editor.assembly.rootId);
      b.editor[op]();
      expect(rejects.length, `${op} on the core said nothing`).toBeGreaterThan(0);
    }
  });

  it('nudges a part and takes the nudge back', () => {
    const b = bench(); made.push(b);
    const part = b.editor.assembly.list().find((p) => p.mount);
    const before = [...part.mount.pos];

    b.editor.select(part.id);
    b.editor.nudgeSelected(new THREE.Vector3(0.25, 0, 0));
    expect(part.mount.pos, 'the part did not move').not.toEqual(before);

    const back = b.history.undo(shape(b.editor.assembly));
    b.editor.setAssembly(Assembly.fromJSON(JSON.parse(back.snapshot)));
    expect(b.editor.assembly.get(part.id).mount.pos, 'the nudge did not come back')
      .toEqual(before);
  });

  it('copies and pastes without touching what was copied', () => {
    const b = bench(); made.push(b);
    const part = b.editor.assembly.list().find((p) => p.id !== b.editor.assembly.rootId);
    b.editor.select(part.id);
    const clip = b.editor.copySelected();
    expect(clip.length, 'nothing was copied').toBeGreaterThan(0);

    const was = JSON.stringify(part.mount?.pos ?? null);
    const pasted = b.editor.paste(clip);
    expect(pasted?.length ?? 0, 'nothing was pasted').toBeGreaterThan(0);
    expect(JSON.stringify(b.editor.assembly.get(part.id).mount?.pos ?? null),
      'pasting moved the original').toBe(was);
  });

  it('never leaves the selection pointing at a part that is gone', () => {
    /*
     * The commonest way an editor breaks: an operation removes a part and
     * the selection still names it, so the next thing the builder presses
     * reaches into nothing.
     */
    const b = bench(); made.push(b);
    const parts = b.editor.assembly.list().filter((p) => p.id !== b.editor.assembly.rootId);
    b.editor.select(parts.slice(0, 3).map((p) => p.id));
    b.editor.deleteSelected();
    for (const id of b.editor.selection) {
      expect(b.editor.assembly.get(id), `selection still names ${id}, which is gone`)
        .toBeTruthy();
    }
  });

  it('keeps the rig and the document agreeing about what exists', () => {
    // Two representations of one machine. A part in the document with no
    // node in the rig is invisible; a node with no part cannot be picked.
    const b = bench(); made.push(b);
    const parts = b.editor.assembly.list().filter((p) => p.id !== b.editor.assembly.rootId);
    b.editor.select(parts[0].id);
    b.editor.deleteSelected();
    b.editor.rebuild();

    for (const p of b.editor.assembly.list()) {
      expect(b.editor.rig.nodes.has(p.id), `${p.kind} ${p.id} has no node`).toBe(true);
    }
    for (const id of b.editor.rig.nodes.keys()) {
      expect(b.editor.assembly.get(id), `a node for ${id}, which is not a part`)
        .toBeTruthy();
    }
  });

  it('will not delete the core out from under the machine', () => {
    const b = bench(); made.push(b);
    b.editor.select(b.editor.assembly.rootId);
    b.editor.deleteSelected();
    expect(b.editor.assembly.get(b.editor.assembly.rootId), 'the core was deleted')
      .toBeTruthy();
  });

  it('starts from a bare core and builds something that stands up', () => {
    const bare = new Assembly('NEW');
    bare.addCore();
    const b = bench(bare); made.push(b);
    expect(b.editor.assembly.parts.size).toBe(1);
    expect(() => b.editor.rebuild()).not.toThrow();
    expect(b.editor.rig.nodes.size, 'a bare core has no node').toBe(1);
  });
});

describe('a block that is built out past its own edge', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });

  /** Where everything is, in the world, and how big. */
  const where = (rig) => {
    rig.root.updateMatrixWorld(true);
    const all = {};
    for (const [id, node] of rig.nodes) {
      const o = node.mesh ?? node.group;
      all[id] = o.matrixWorld.elements.map((v) => +v.toFixed(5));
    }
    return all;
  };

  it('leaves the machine exactly as putting it together again would', () => {
    // It is not put together again any more: only what moved is moved. So
    // every block that has something on it, on machines of every build, is
    // set against one that was made from nothing.
    let patched = 0;
    for (const name of ['biped', 'spider', 'wyvern', 'scarab']) {
      const b = bench(PRESETS[name].build()); made.push(b);
      const { editor } = b;
      const again = vi.spyOn(editor, 'rebuild');
      const blocks = editor.assembly.list().filter((q) => q.vox && q.children.length).slice(0, 6);
      for (const [k, part] of blocks.entries()) {
        const node = editor.rig.nodes.get(part.id);
        again.mockClear();
        editor._hoverVoxel = () => {};
        editor._growForAdd(node, { axis: k % 3, dir: k % 2 ? 1 : -1 });
        if (!again.mock.calls.length) patched++;
        const now = where(editor.rig);
        editor.rebuild();
        expect(now, `${name} ${part.label}`).toEqual(where(editor.rig));
      }
    }
    expect(patched, 'and it is the rule, not the exception').toBeGreaterThan(8);
  });
});

describe('what is shown before it is put down', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  const reach = (geo) => {
    geo.computeBoundingBox();
    return [...geo.boundingBox.min.toArray(), ...geo.boundingBox.max.toArray()];
  };

  it('is the plate it will be, and leaves the plates on the machine alone', () => {
    const { editor } = made[made.push(bench()) - 1];
    const size = [2, 1.6, 2];
    const before = sheetFor('sphere', size).position.slice();
    const ball = editor._ghostGeometry('sphere', size);
    // Centred, and as big as it is told to be, less the flats of the curve.
    for (const v of reach(ball)) {
      expect(Math.abs(v)).toBeGreaterThan(0.48);
      expect(Math.abs(v)).toBeLessThan(0.5001);
    }
    expect(sheetFor('sphere', size).position, 'every ball there is, moved').toEqual(before);
    // A ball has no corners. Cut out of cells it had 5,868.
    expect(editor._ghostEdges('sphere', size).attributes.position.count).toBe(0);
    expect(editor._ghostEdges('box', size).attributes.position.count).toBeGreaterThan(0);
    expect(editor._ghostGeometry('sphere', size), 'made once').toBe(ball);
  });

  it('does not pile up while a size is being dragged', () => {
    const { editor } = made[made.push(bench()) - 1];
    for (let k = 0; k < 120; k++) editor._ghostEdges('bevel', [1 + k * 0.05, 1, 1]);
    expect(editor.ghostShapes.size).toBeLessThanOrEqual(40);
    expect(editor.ghostEdgeGeos.size).toBeLessThanOrEqual(40);
  });

  it('is the part itself, when it comes off the shelf', () => {
    const { editor } = made[made.push(bench()) - 1];
    editor.armStamp(PRESETS.scarab.build());
    const { stampBody, stampEdges } = editor;
    // It fills the box it is measured by, and no more than that.
    const at = reach(stampBody);
    for (const v of at) expect(Math.abs(v)).toBeLessThan(0.51);
    expect(at[3] - at[0]).toBeGreaterThan(0.9);
    expect(stampEdges.attributes.position.count).toBeGreaterThan(0);
    let freed = 0;
    for (const g of [stampBody, stampEdges]) g.addEventListener('dispose', () => { freed++; });
    editor.armStamp(null);
    expect(freed).toBe(2);
    expect(editor.stampBody).toBeNull();
  });
});

describe('what the cursor says it is holding', () => {
  const made = [];
  afterEach(() => { setLocale('ja'); while (made.length) made.pop().dom.restore(); });

  it('says it in the language on the screen', () => {
    // The catalogue has a word for every shape and every plate, and the one
    // place somebody is looking while they put one down did not ask it.
    const { editor } = made[made.push(bench()) - 1];
    setLocale('en');
    const plan = { size: [1, 1, 1], floating: true, clamped: true };
    const said = [];
    editor.tool = 'block';
    for (const id of Object.keys(SHAPES)) { editor.newBlockShape = id; said.push(editor._planLabel(plan)); }
    editor.tool = 'equip';
    for (const id of Object.keys(EQUIP_META)) { editor.equipType = id; said.push(editor._planLabel(plan)); }
    expect(said.filter((s) => /[\u3040-\u30fa\u4e00-\u9fff]/.test(s))).toEqual([]);
  });

  it('calls a part off the shelf by its name', () => {
    const { editor } = made[made.push(bench()) - 1];
    const part = PRESETS.pip.build();
    part.name = 'LEFT CLAW';
    editor.armStamp(part);
    editor.tool = 'stamp';
    expect(editor._planLabel({ size: [1, 2, 3] })).toBe('LEFT CLAW 1.00x2.00x3.00');
  });
});

describe('the other side of a machine', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  const whole = (a, id) => { const out = []; a.walk((p) => { out.push(p); }, id); return out; };
  /** Where every part is, and which way it is on, in the machine's frame. */
  const lie = (rig, ids) => {
    rig.root.updateMatrixWorld(true);
    return ids.map((id) => rig.nodes.get(id).group.matrixWorld.elements.map((v) => v));
  };

  it('has the whole arm on it, and not the shoulder of one', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    const [right, left] = a.list().filter((p) => p.label === 'SHOULDER');
    const was = whole(a, right.id).length;
    expect(was).toBeGreaterThan(6);
    editor.select(left.id);
    editor.deleteSelected();
    editor.select(right.id);
    // Something only on one side of it, to be on the other side of the other.
    right.vox.ball(right.vox.n - 1, 16, 16, 5, 0);
    editor.rebuild();
    const [twin] = editor.mirrorSelected();
    const src = whole(a, right.id);
    const dst = whole(a, twin);
    expect(dst.length).toBe(was);
    expect(dst.map((p) => p.kind)).toEqual(src.map((p) => p.kind));
    expect(dst.map((p) => p.length)).toEqual(src.map((p) => p.length));
    // Every one of them is where a mirror would show it.
    const flip = [-1, 1, 1];
    const from = lie(editor.rig, src.map((p) => p.id));
    const to = lie(editor.rig, dst.map((p) => p.id));
    from.forEach((m, i) => {
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 3; r++) {
          const want = m[c * 4 + r] * flip[r] * (c < 3 ? flip[c] : 1);
          expect(to[i][c * 4 + r], `${src[i].label} ${c},${r}`).toBeCloseTo(want, 4);
        }
      }
    });
    const cell = (p, x) => p.vox.data[p.vox.index(x, 16, 16)];
    const n = right.vox.n;
    expect([cell(src[0], 0) > 0, cell(src[0], n - 1)]).toEqual([true, 0]);
    expect([cell(dst[0], 0), cell(dst[0], n - 1) > 0]).toEqual([0, true]);
  });

  it('gets a part off the shelf as well, and sees it coming', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    const part = a.extract(a.list().find((p) => p.label === 'SHOULDER').id);
    // Its gun is another matter: a machine may only carry so many.
    for (const p of part.equips()) part.remove(p.id);
    const chest = a.list().find((p) => p.label === 'CHEST');
    editor.armStamp(part);
    editor.tool = 'stamp';
    const plan = { parentId: chest.id, mount: { pos: [1.4, 0.2, 0], rot: [0, 0, 0, 1] }, size: editor.stampSize };
    const before = a.size;
    editor._hoverGhostTwin(plan);
    expect(editor.ghostTwin.visible).toBe(true);
    expect(editor.ghostTwin.matrix.clone().compose(
      editor.ghostTwin.position, editor.ghostTwin.quaternion, editor.ghostTwin.scale,
    ).determinant(), 'a reflection, and not a second one').toBeLessThan(0);
    editor.pendingPlacement = plan;
    editor._applyClick();
    expect(a.size).toBe(before + part.size * 2);
    // On the line there is nothing to mirror.
    editor.pendingPlacement = { ...plan, mount: { pos: [0, 1, 0], rot: [0, 0, 0, 1] } };
    editor._applyClick();
    expect(a.size).toBe(before + part.size * 3);
  });

  it('says so when a plate could not go across', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    const said = [];
    editor.onReject = (m) => said.push(m);
    const block = a.addBlock(a.rootId, { pos: [2, 0, 0], rot: [0, 0, 0, 1] }, 0, { size: [1, 1, 1] });
    for (const p of a.equips()) a.remove(p.id);
    const only = Object.keys(EQUIP_META).find((k) => EQUIP_META[k].unique);
    a.addEquip(block.id, { pos: [0.5, 0, 0], rot: [0, 0, 0, 1] }, only, { size: 0.5 });
    editor.rebuild();
    editor.select(block.id);
    expect(editor.mirrorSelected().length).toBe(1);
    expect(a.equips().length).toBe(1);
    expect(said.length).toBe(1);
  });

  it('is not put on a machine that has no room for it', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    const said = [];
    editor.onReject = (m) => said.push(m);
    const huge = PRESETS.colossus.build();
    huge.usage = () => ({ block: 1e6, bone: 0, equip: 0, voxel: 0 });
    editor.armStamp(huge);
    editor.tool = 'stamp';
    const before = a.size;
    editor.pendingPlacement = { parentId: a.rootId, mount: { pos: [2, 0, 0], rot: [0, 0, 0, 1] }, size: [1, 1, 1] };
    expect(editor._applyClick()).toBeNull();
    expect(a.size).toBe(before);
    expect(said.length).toBe(1);
  });

  /** How fast each foot goes along the floor while it is on it. */
  const feet = (assembly, v = 5) => {
    const rig = new Rig(assembly);
    const animator = new Animator(rig, computeStats(assembly, rig));
    const s = {
      dt: 1 / 60, speed: v, planarSpeed: v, grounded: 1, airborne: 0,
      velocity: new THREE.Vector3(0, 0, v), bodyQ: new THREE.Quaternion(),
      aimDir: null, locked: 0, thrust: 0, jerk: 0, stagger: 0, landing: 0,
    };
    const at = () => {
      rig.root.updateMatrixWorld(true);
      return rig.limbs.map((l) => (l.sole ?? new THREE.Vector3()).clone()
        .applyMatrix4(l.chain[l.chain.length - 1].joint.matrixWorld));
    };
    for (let i = 0; i < 120; i++) animator.update(s);
    const sum = rig.limbs.map(() => [0, 0]);
    let was = at();
    for (let i = 0; i < 240; i++) {
      animator.update(s);
      const now = at();
      const floor = Math.min(...now.map((p) => p.y)) + 0.05;
      now.forEach((p, k) => {
        if (p.y < floor) { sum[k][0] += (p.z - was[k].z) * 60; sum[k][1]++; }
      });
      was = now;
    }
    rig.dispose();
    return sum.map(([d, n]) => d / Math.max(1, n));
  };

  it('walks the same way as this one', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    const legs = a.list().filter((p) => p.kind === 'bone' && p.boneType === 'leg'
      && a.get(p.parent)?.kind !== 'bone' && a.ancestry(p.id).filter((q) => q.boneType === 'leg').length === 1);
    expect(legs.length).toBe(2);
    editor.select(legs[1].id);
    editor.deleteSelected();
    editor.select(legs[0].id);
    editor.mirrorSelected();
    const back = feet(a);
    expect(back.length).toBe(2);
    // The floor goes by at minus five. One of them was going at plus 1.7.
    for (const v of back) expect(v).toBeLessThan(-3);
  });

  it('and one saved from when it did not is set right as it is opened', () => {
    const a = PRESETS.biped.build();
    const side = a.list().filter((p) => p.kind === 'bone' && p.boneType === 'leg');
    const half = side.slice(0, side.length / 2);
    for (const p of half) p.invert = true;
    expect(Math.max(...feet(a)), 'the fault itself').toBeGreaterThan(0);
    const old = JSON.parse(JSON.stringify(a.toJSON()));
    delete old.evened;
    const open = (doc) => Assembly.fromJSON(JSON.parse(JSON.stringify(doc)));
    const b = open(old);
    expect(evenLegs(b)).toBe(half.length);
    for (const v of feet(b)) expect(v).toBeLessThan(-3);
    // Both turned round is somebody's own idea.
    for (const p of side) p.invert = true;
    const both = JSON.parse(JSON.stringify(a.toJSON()));
    delete both.evened;
    expect(evenLegs(open(both))).toBe(0);
  });

  it('but one leg turned round on purpose stays so, however often it is opened', () => {
    const open = (doc) => { const a = Assembly.fromJSON(JSON.parse(JSON.stringify(doc))); evenLegs(a); return a; };
    const plain = PRESETS.biped.build().toJSON();
    expect(Object.keys(plain), 'nothing is said where there is nothing to say').not.toContain('evened');
    const legs = (a) => a.list().filter((p) => p.kind === 'bone' && p.boneType === 'leg');
    // From a machine that was never touched, and from one that was put right.
    const old = PRESETS.biped.build();
    legs(old).slice(0, legs(old).length / 2).forEach((p) => { p.invert = true; });
    const was = old.toJSON();
    delete was.evened;
    for (const doc of [plain, was]) {
      let a = open(doc);
      expect(legs(a).some((p) => p.invert)).toBe(false);
      legs(a)[0].invert = true;
      for (let k = 0; k < 3; k++) a = open(a.toJSON());
      expect(legs(a).map((p) => p.invert).filter(Boolean).length).toBe(1);
      expect(legs(a.extract(legs(a)[0].id))[0].invert).toBe(true);
    }
  });
});

describe('a machine that can be built can be opened again', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  const WAYS = {
    'round a circle': (e) => e.repeatAround(12),
    'in a row': (e) => e.repeatSelected('x', 4),
    'by the numbers': (e) => e.duplicateAt([1, 0, 0]),
    'to the other side': (e) => e.mirrorSelected(),
    'off the clipboard': (e) => e.paste(e.copySelected()),
    'where it is': (e) => { e.selectSubtree(); return e.duplicateSelected() || []; },
    'bone on bone': (e) => e.addBoneOnTipSelected() || [],
    'a limb at a time': (e) => { e.boneOpts.length = 0.5; return e.addLimb('leg', { segments: 4, foot: true }); },
  };
  for (const [how, once] of Object.entries(WAYS)) {
    it(`copied ${how}, as often as anybody likes`, () => {
      const { editor } = made[made.push(bench()) - 1];
      const a = editor.assembly;
      const said = [];
      editor.onReject = (m) => said.push(m);
      const arm = a.list().find((p) => p.label === 'SHOULDER');
      let last = null;
      const from = how === 'bone on bone' ? a.list().find((p) => p.kind === 'bone') : arm;
      for (let k = 0; k < 60 && last?.length !== 0; k++) { editor.select(from.id); last = once(editor); }
      expect(last, 'and stopped in the end').toEqual([]);
      expect(said.length, 'saying so').toBeGreaterThan(0);
      expect(assemblyFault(JSON.parse(JSON.stringify(a.toJSON())))).toBeNull();
    });
  }
});

describe('a row laid in one drag', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  /** Put the first one down at `plan`, then go where the cursor would. */
  const drag = (editor, plan, cursors) => {
    editor.snap = true;
    editor.symmetry = false;
    editor._press = { laid: 0 };
    editor.pendingPlacement = plan;
    editor._layAlong();
    const before = editor.assembly.size;
    for (const at of cursors) {
      editor.pendingPlacement = null;
      vi.spyOn(THREE.Ray.prototype, 'intersectPlane').mockImplementationOnce((_p, out) => out.copy(at));
      editor.pendingPlacement = editor._proposeRaw();
      editor._layAlong();
    }
    vi.restoreAllMocks();
    return editor.assembly.size - before;
  };

  for (const tool of ['block', 'equip']) {
    it(`goes down a bone one after another, with a ${tool} in hand`, () => {
      const { editor } = made[made.push(bench()) - 1];
      const a = editor.assembly;
      for (const p of a.equips()) a.remove(p.id);
      const bone = a.addBone(a.rootId, { pos: [3, 0, 0], rot: [0, 0, 0, 1] }, 'arm', { length: 3 });
      editor.rebuild();
      editor.tool = tool;
      editor.equipType = 'beam';
      editor.newBlockSize = [0.5, 0.5, 0.5];
      editor.newEquipSize = 0.5;
      const node = editor.rig.nodes.get(bone.id);
      const at = (y) => node.group.localToWorld(new THREE.Vector3(0.1, y, 0));
      const plan = { parentId: bone.id, mount: { pos: [0, 0.5, 0], rot: [0, 0, 0, 1] }, size: [0.5, 0.5, 0.5] };
      // Down it, a hand that wavers, and off the end of it.
      const more = drag(editor, plan, [at(0.6), at(1.02), at(1.5), at(1.04), at(0.5), at(1.52), at(9)]);
      expect(more).toBe(2);
      const on = a.list().filter((p) => p.parent === bone.id).map((p) => p.mount.pos[1]);
      expect(on.map((y) => +y.toFixed(3))).toEqual([0.5, 1, 1.5]);
    });
  }

  it('and lies flush on a plate, not half a metre off it', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    for (const p of a.equips()) a.remove(p.id);
    const plate = a.addEquip(a.rootId, { pos: [3, 0, 0], rot: [0, 0, 0, 1] }, 'beam', { size: 1 });
    editor.rebuild();
    editor.tool = 'block';
    editor.newBlockSize = [0.25, 0.25, 0.25];
    const node = editor.rig.nodes.get(plate.id);
    const at = (x) => node.group.localToWorld(new THREE.Vector3(x, 0.045, 0));
    const plan = editor._planOnFace(plate.id, plate, 2, [0.25, 0.25, 0.25], false, new THREE.Vector3(-0.25, 0, 0));
    expect(drag(editor, plan, [at(0), at(0.25)])).toBe(2);
    for (const p of a.list().filter((q) => q.parent === plate.id)) {
      expect(p.mount.pos[1]).toBeCloseTo(0.045 + 0.125, 5);
    }
  });

  it('has a cell to show the size of with a plate selected', () => {
    const { editor } = made[made.push(bench()) - 1];
    editor.select(editor.assembly.equips()[0].id);
    expect(editor.cellSize()).toBeCloseTo(1 / editor.assembly.voxRes, 6);
  });
});

describe('whatever is selected', () => {
  // A size slider with a gun in the selection, a chisel picked up with one
  // selected: each was one method reading a plate's size as a block's, found
  // by pressing things at random. So all of them are asked, with everything.
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  const ARGS = {
    scaleSelected: [1.1], resizeSelected: [[0.5, 0.75, 0.5]], setEquipTypeSelected: ['gatling'],
    setEquipSizeSelected: [0.5], nudgeSelected: [new THREE.Vector3(0.25, 0, 0)], setEquipSpinSelected: [{ rpm: 30 }],
    setBulletColorSelected: [0xff0000], setBoneShapeSelected: ['round'], setBlockShapeSelected: ['sphere', { force: true }],
    setEquipRingSelected: [1.5], setEquipRingPlaneSelected: ['x'], setBoneTravelSelected: [{ limit: 30 }],
    setWeaponMotionSelected: [{ stance: 'aim' }], scaleChainGainSelected: [1.5], setBoneMotionSelected: ['sway'],
    setMountSelected: [{ pos: [1, 1, 1] }], renameSelected: ['X'], duplicateSelected: ['x'],
  };
  const PLAIN = ['copyBoneSettingsToTwin', 'selectSimilar', 'selectSubtree', 'selectTwin', 'selectBack',
    'frameSelection', 'cellSize', 'brushMetres'];

  it('nothing that acts on it stops half way', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a0 = PRESETS.pip.build();
    // One of everything, and a circle on a bone, and a gun on a gun.
    const bone = a0.list().find((p) => p.kind === 'bone');
    const ring = a0.addEquip(bone.id, { pos: [0, 0.2, 0], rot: [0, 0, 0, 1] }, 'circle', { size: 0.5 });
    const doc = a0.toJSON();
    const pick = (a, kind) => a.list().find((p) => p.kind === kind)?.id;
    const PICKS = {
      nothing: () => [],
      core: (a) => [a.rootId],
      block: (a) => [pick(a, 'block')],
      bone: (a) => [pick(a, 'bone')],
      plate: (a) => [pick(a, 'equip')],
      circle: () => [ring.id],
      'one of each': (a) => [pick(a, 'equip'), pick(a, 'bone'), pick(a, 'block')],
      everything: (a) => a.list().map((p) => p.id),
    };
    const names = Object.getOwnPropertyNames(Object.getPrototypeOf(editor))
      .filter((n) => /Selected$/.test(n) && !n.startsWith('_')).concat(PLAIN);
    expect(names.length).toBeGreaterThan(40);
    const wrong = [];
    for (const name of names) {
      for (const [what, which] of Object.entries(PICKS)) {
        const a = Assembly.fromJSON(JSON.parse(JSON.stringify(doc)));
        editor.setAssembly(a);
        // On: what it touches then is everything it touches with it off.
        editor.symmetry = true;
        editor.select(which(a));
        try {
          const args = name === 'reparentSelected' ? [a.rootId] : (ARGS[name] ?? []);
          editor[name](...args);
          const fault = assemblyFault(JSON.parse(JSON.stringify(editor.assembly.toJSON())));
          if (fault) wrong.push(`${name} on ${what}: ${fault}`);
          if (editor.rig.nodes.size !== editor.assembly.size) wrong.push(`${name} on ${what}: half drawn`);
          // And the next frame, which is where a circle made into a gun went.
          editor.rig.updateRollers(0.016);
        } catch (e) { wrong.push(`${name} on ${what}: ${e.message}`); }
      }
    }
    expect(wrong).toEqual([]);
  }, 60000);
});

describe('duplicating what is selected', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  const start = () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    for (const p of a.equips()) a.remove(p.id);
    editor.rebuild();
    return { editor, a, arm: a.list().find((p) => p.label === 'SHOULDER') };
  };

  it('makes an arm of an arm, and not a heap of its parts', () => {
    const { editor, a, arm } = start();
    editor.select(arm.id);
    editor.selectSubtree();
    const was = editor.selection.size;
    expect(was).toBeGreaterThan(5);
    const before = a.size;
    expect(editor.duplicateSelected('y')).toBe(true);
    expect(a.size).toBe(before + was);
    // One of them hangs on the machine, and the rest on each other.
    const copies = [...editor.selection].map((id) => a.get(id));
    const ids = new Set(copies.map((p) => p.id));
    expect(copies.filter((p) => !ids.has(p.parent)).map((p) => p.parent)).toEqual([arm.parent]);
  });

  it('makes one part of one part, whatever is on it', () => {
    const { editor, a, arm } = start();
    const before = a.size;
    editor.select(arm.id);
    editor.duplicateSelected();
    expect(a.size).toBe(before + 1);
    // And two that do not touch are two, each where its own was.
    const hand = a.subtree(arm.id).map((id) => a.get(id)).find((p) => p.kind === 'block' && p.id !== arm.id && p.parent !== arm.id);
    editor.select([arm.id, hand.id]);
    editor.duplicateSelected();
    expect(a.size).toBe(before + 3);
    expect([...editor.selection].map((id) => a.get(id).parent).sort()).toEqual([arm.parent, hand.parent].sort());
  });

  it('with everything that was set on it', () => {
    const { editor, a } = start();
    const bone = a.list().find((p) => p.kind === 'bone' && p.boneType === 'arm');
    Object.assign(bone, { gain: 1.7, lag: 0.3, hinge: true, limitBack: 12, label: 'ELBOW' });
    editor.select(bone.id);
    editor.duplicateSelected();
    const copy = a.get(editor.selected);
    expect(copy.id).not.toBe(bone.id);
    for (const k of ['gain', 'lag', 'hinge', 'limitBack', 'label', 'length', 'invert']) expect(copy[k], k).toEqual(bone[k]);
    const ring = a.addEquip(a.rootId, { pos: [0, 0.5, 0], rot: [0, 0, 0, 1] }, 'circle', { size: 0.5, ringRadius: 2.5 });
    ring.spin.rpm = 77;
    editor.rebuild();
    editor.select(ring.id);
    editor.duplicateSelected();
    const other = a.get(editor.selected);
    expect([other.ringRadius, other.spin.rpm]).toEqual([2.5, 77]);
  });
});

describe('changing a plate for another', () => {
  const made = [];
  afterEach(() => { while (made.length) made.pop().dom.restore(); });
  const isGun = (p) => EQUIP_META[p.equipType].category === 'weapon';

  it('can be done with the rack full, which is when anybody wants to', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    const said = [];
    const kept = [];
    editor.onReject = (m) => said.push(m);
    editor.onBeforeChange = (l) => kept.push(l);
    const kinds = Object.keys(EQUIP_META).filter((k) => EQUIP_META[k].category === 'weapon');
    while (a.weaponCount() < WEAPON_SLOTS) {
      const k = kinds.find((x) => !a.blockedBy(x));
      a.addEquip(a.rootId, { pos: [0, 0.5, 0], rot: [0, 0, 0, 1] }, k, { size: 0.5 });
    }
    editor.rebuild();
    const gun = a.equips().find(isGun);
    const other = kinds.find((k) => !a.countEquip(k));
    expect(a.blockedBy(other), 'a fifth is still refused').toBe('rack');
    editor.select(gun.id);
    expect(editor.setEquipTypeSelected(other)).toBe(true);
    expect([gun.equipType, a.weaponCount(), said, kept.length]).toEqual([other, WEAPON_SLOTS, [], 1]);
    // To what it is already: nothing done, and nothing to undo.
    editor.setEquipTypeSelected(other);
    expect(kept.length).toBe(1);
  });

  it('and says the real reason when it cannot, leaving nothing to undo', () => {
    const { editor } = made[made.push(bench()) - 1];
    const a = editor.assembly;
    for (const p of a.equips()) a.remove(p.id);
    const put = (k) => a.addEquip(a.rootId, { pos: [0, 0.5, 0], rot: [0, 0, 0, 1] }, k, { size: 0.5 });
    const [gravity, gun] = [put('gravity'), put('beam')];
    editor.rebuild();
    const said = [];
    const kept = [];
    editor.onReject = (m) => said.push(m);
    editor.onBeforeChange = (l) => kept.push(l);
    editor.select(gun.id);
    expect(editor.setEquipTypeSelected('float')).toBe(false);
    expect(said[0]).toContain('一緒には付けられません');
    expect(kept).toEqual([]);
    // In place of the very plate it cannot be with, it can.
    editor.select(gravity.id);
    expect(editor.setEquipTypeSelected('float')).toBe(true);
  });
});
