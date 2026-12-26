import {
  describe, it, expect, vi, afterEach,
} from 'vitest';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

const THREE = await import('three');
const { installDom } = await import('./helpers/dom.js');
const { EditorScene } = await import('../src/editor/EditorScene.js');
const { Assembly, assemblyFault } = await import('../src/core/Assembly.js');
const { PRESETS } = await import('../src/core/Roster.js');
const { Rig } = await import('../src/core/Rig.js');
const { PART_LIST, buildPart } = await import('../src/core/parts/index.js');
const { FACE_NORMAL } = await import('../src/core/constants.js');

// ============================================================
//  Putting a ready-made part on a machine.
//
//  The promise is that it goes on where it was clicked, the right way round,
//  the size of the machine and in its colours, and that what is there
//  afterwards is parts like any others.
// ============================================================

const FACE = { RIGHT: 0, LEFT: 1, TOP: 2, UNDER: 3, FRONT: 4, BACK: 5 };

const made = [];
afterEach(() => { while (made.length) made.pop().restore(); });

function bench(assembly = PRESETS.biped.build()) {
  const dom = installDom();
  made.push(dom);
  const editor = new EditorScene({ renderer: {}, canvas: dom.document.createElement('canvas'), post: null });
  editor.setAssembly(assembly);
  editor.enter();
  editor.tool = 'stamp';
  return editor;
}

/** A block out in the open with nothing else near it. */
function bare(size = [2, 2, 2]) {
  const a = new Assembly('BARE');
  a.addCore();
  const host = a.addBlock(a.rootId, { pos: [0, 0, 0], rot: [0, 0, 0, 1] }, 0, { size });
  const editor = bench(a);
  editor.symmetry = false;
  return { editor, host };
}

/** Hold it up to a face and click. What came of it, and where that is. */
function put(editor, host, face, at = FACE_NORMAL[face]) {
  const plan = editor._planPart(host.id, host, face, [...at]);
  editor.pendingPlacement = plan;
  const ids = editor._applyClick();
  editor.pendingPlacement = null;
  editor.rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const id of ids ?? []) {
    editor.assembly.walk((part) => {
      if (part.kind === 'block') box.expandByPoint(editor.rig.nodes.get(part.id).group.getWorldPosition(p));
    }, id);
  }
  return { plan, ids, box };
}

describe('a part off the list', () => {
  it('goes on, every one of the two hundred, and the machine still opens', () => {
    const { editor, host } = bare();
    const a = editor.assembly;
    const before = a.size;
    PART_LIST.forEach((part, i) => {
      editor.armPart(part.id);
      const { ids } = put(editor, a.get(host.id), i % 6);
      expect(ids?.length, part.id).toBe(1);
      expect(a.size, part.id).toBe(before + buildPart(part.id).size);
      expect(assemblyFault(JSON.parse(JSON.stringify(a.toJSON()))), part.id).toBeNull();
      a.remove(ids[0]);
    });
  });

  it('is out in front of the face it went on, and not inside', () => {
    const { editor, host } = bare();
    const base = editor.assembly.toJSON();
    for (const [id, face, axis, sign] of [
      ['horn-v', FACE.TOP, 'y', 1], ['shoulder-spike', FACE.RIGHT, 'x', 1], ['shoulder-spike', FACE.LEFT, 'x', -1],
      ['body-prow', FACE.FRONT, 'z', 1], ['wing-delta', FACE.BACK, 'z', -1], ['leg-basic', FACE.UNDER, 'y', -1],
      ['head-hero', FACE.TOP, 'y', 1],
    ]) {
      editor.setAssembly(Assembly.fromJSON(JSON.parse(JSON.stringify(base))));
      editor.armPart(id);
      const { box } = put(editor, editor.assembly.get(host.id), face);
      // Afterwards: with a leg under it, it stands up.
      const origin = editor.rig.nodes.get(host.id).group.getWorldPosition(new THREE.Vector3());
      const mid = box.getCenter(new THREE.Vector3()).sub(origin);
      expect(mid[axis] * sign, `${id} on ${face}`).toBeGreaterThan(0.95);
    }
  });

  it('is a left one on the left', () => {
    const editor = bench();
    const chest = editor.assembly.list().find((p) => p.label === 'CHEST');
    editor.symmetry = true;
    editor.armPart('shoulder-wing');
    const { ids } = put(editor, chest, FACE.RIGHT, [chest.size[0] / 2, 0, 0]);
    expect(ids.length).toBe(2);
    editor.rig.root.updateMatrixWorld(true);
    const spots = ids.map((id) => {
      const out = [];
      editor.assembly.walk((p) => out.push(editor.rig.nodes.get(p.id).group.getWorldPosition(new THREE.Vector3()).toArray()), id);
      return out;
    });
    spots[0].forEach((p, i) => {
      expect(spots[1][i][0]).toBeCloseTo(-p[0], 3);
      expect(spots[1][i][1]).toBeCloseTo(p[1], 3);
      expect(spots[1][i][2]).toBeCloseTo(p[2], 3);
    });
  });

  it('is cut to the machine, unless it was told a size', () => {
    const size = (id) => {
      const editor = bench(PRESETS[id].build());
      editor.armPart('arm-basic');
      return [editor.stampScale, new Rig(editor.stampSource).bounds.getSize(new THREE.Vector3()).y];
    };
    const [small, large] = ['pip', 'colossus'].map(size);
    expect(small[0]).toBeLessThan(1);
    expect(large[0]).toBeGreaterThan(1);
    expect(large[1]).toBeGreaterThan(small[1] * 2);
    const editor = bench(PRESETS.pip.build());
    editor.partFit.scale = 2;
    editor.armPart('arm-basic');
    expect(editor.stampScale).toBe(2);
  });

  it('goes on being the same size while a machine is put together out of them', () => {
    const { editor, host } = bare([1, 1, 1]);
    editor.armPart('leg-basic');
    const first = editor.stampScale;
    put(editor, host, FACE.UNDER, [0, -0.5, 0]);
    editor.armPart('arm-basic');
    expect(editor.stampScale).toBe(first);
  });

  it('is put down again for one out of the parts store', () => {
    const editor = bench();
    editor.armPart('toy-duck');
    expect(editor.stampPart.id).toBe('toy-duck');
    editor.armStamp(PRESETS.pip.build());
    expect(editor.stampPart).toBeNull();
    editor.armPart('no-such-part');
    expect(editor.stampPart).toBeNull();
    expect(editor.stampSource).toBeNull();
  });

  it('says so when a plate of its had to be left off', () => {
    const { editor, host } = bare();
    const said = [];
    editor.onReject = (m) => said.push(m);
    editor.armPart('gear-gravity');
    put(editor, host, FACE.TOP);
    expect(said).toEqual([]);
    // There is only ever one of those on a machine, and it has it.
    put(editor, host, FACE.FRONT);
    expect(said.length).toBe(1);
    expect(said[0]).toMatch(/1/);
    expect(editor.assembly.equips().filter((p) => p.equipType === 'gravity').length).toBe(1);
  });
});
