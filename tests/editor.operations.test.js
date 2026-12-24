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
const { Assembly, PRESETS } = await import('../src/core/Assembly.js');
const { History } = await import('../src/editor/History.js');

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
