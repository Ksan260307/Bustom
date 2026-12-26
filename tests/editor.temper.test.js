import {
  describe, it, expect, vi, afterEach,
} from 'vitest';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

const THREE = await import('three');
const { installDom, testWorld } = await import('./helpers/dom.js');
const { EditorScene } = await import('../src/editor/EditorScene.js');
const { Assembly, computeStats } = await import('../src/core/Assembly.js');
const { PRESETS, PRESET_LIST } = await import('../src/core/Roster.js');
const { History } = await import('../src/editor/History.js');
const {
  commonTemper, isWaist, jointFor, placeOf, setTemper, temperOf, TEMPERS,
} = await import('../src/core/Temper.js');
const { Rig } = await import('../src/core/Rig.js');
const { Animator } = await import('../src/anim/Animator.js');
const { Robot, SyntheticInput } = await import('../src/game/Robot.js');

// ============================================================
//  Whether a machine somebody put together moves like the ones that ship.
//
//  Nothing about a motion looks at which preset it is. What it looks at is
//  how each joint is set, and the presets were set joint by joint while one
//  put down in the editor was given the same four numbers wherever it went:
//  the same parts in the same places moved 3.2 degrees a joint away from the
//  preset on average, and 115 at the most.
// ============================================================

const DEG = 180 / Math.PI;
const LIMB = ['leg', 'arm'];
const SET = ['limit', 'gain', 'lag', 'chain'];
const only = (part) => Object.fromEntries(SET.map((k) => [k, part[k]]));

const open = [];
afterEach(() => { while (open.length) open.pop().restore(); });

function bench(assembly) {
  const dom = installDom();
  open.push(dom);
  const editor = new EditorScene({ renderer: {}, canvas: dom.document.createElement('canvas'), post: null });
  const history = new History();
  editor.onBeforeChange = (label) => history.push(label, JSON.stringify(editor.assembly.toJSON()));
  editor.setAssembly(assembly);
  editor.enter();
  return { editor, history, a: assembly };
}

const bones = (a, ...types) => a.list().filter((p) => p.kind === 'bone' && types.includes(p.boneType));

/** Every joint of a machine, all the way through a run, a dash and a jump. */
function film(a) {
  const robot = new Robot(a, { ...testWorld(), arenaRadius: 5000 });
  const input = new SyntheticInput();
  robot.body.reset(new THREE.Vector3(0, robot.body.rideHeight, 0));
  const out = [];
  for (let k = 0; k < 150; k++) {
    input.move.set(k < 90 ? 0 : 1, 0, k < 90 ? 1 : 0);
    input.intensity = 1;
    input.dash = k === 50 ? { dir: new THREE.Vector3(0, 0, 1) }
      : k === 100 ? { dir: new THREE.Vector3(1, 0, 0) } : null;
    robot.update(input, 1 / 60);
    out.push(robot.rig.joints.map((n) => n.joint.quaternion.clone()));
  }
  return { out, rig: robot.rig };
}
const apart = (x, y) => Math.max(...x.out.flatMap((f, k) => f.map((q, j) => q.angleTo(y.out[k][j]) * DEG)));

describe('a joint put down by hand', () => {
  it('has nothing left to be told, on any machine that ships', () => {
    // If a preset had a joint set in some way the table does not know about,
    // nobody could build it.
    for (const { id, build } of PRESET_LIST) {
      const a = build();
      const all = bones(a, ...LIMB);
      if (!all.length) continue;
      const temper = commonTemper(a);
      expect(temper, id).toBeTruthy();
      for (const p of all) {
        expect(only(p), `${id} ${p.boneType}`).toMatchObject(jointFor(p.boneType, placeOf(a, p), temper));
      }
    }
  });

  it('comes set the way the same joint is on a preset', () => {
    for (const id of ['biped', 'titan', 'raptor', 'kraken']) {
      const { editor, a } = bench(PRESETS[id].build());
      editor.temper = commonTemper(a);
      for (const p of bones(a, ...LIMB)) {
        expect(only(editor._newJoint(p.boneType, p.parent)), id).toEqual(only(p));
      }
    }
  });

  it('so the same parts in the same places move the same', () => {
    for (const id of ['tick', 'titan', 'raptor']) {
      const shipped = PRESETS[id].build();
      const stiff = PRESETS[id].build();
      for (const p of bones(stiff, ...LIMB)) Object.assign(p, { limit: 45, gain: 1, lag: 0, chain: 0.55 });
      const was = film(shipped);
      expect(apart(was, film(stiff)), `${id}: as they used to be put down`).toBeGreaterThan(15);
      for (const p of bones(stiff, ...LIMB)) Object.assign(p, { limit: 70, limitBack: null });
      setTemper(stiff, commonTemper(shipped));
      expect(apart(was, film(stiff)), id).toBeLessThan(0.01);
    }
  });

  it('takes after the rest of its limb, and not after the last one made', () => {
    const { editor, a } = bench(PRESETS.titan.build());
    editor.temper = 'scout';
    const [shin] = bones(a, 'leg').filter((p) => placeOf(a, p) === 1);
    expect(editor._newJoint('leg', shin.id)).toMatchObject(jointFor('leg', 2, 'heavy'));
  });

  it('keeps a travel somebody has asked for', () => {
    const { editor, a } = bench(PRESETS.biped.build());
    editor.boneOpts.limit = 25;
    expect(editor._newJoint('leg', a.rootId).limit).toBe(25);
  });

  it('goes on both ends of a pair', () => {
    const { editor, a } = bench(PRESETS.biped.build());
    editor.symmetry = true;
    const tips = bones(a, 'arm').filter((p) => placeOf(a, p) === 1);
    editor.select(tips[0].id);
    const before = bones(a, 'arm').length;
    editor.addBoneOnTipSelected();
    expect(bones(a, 'arm').length - before).toBe(2);
  });
});

describe('a whole limb in one go', () => {
  /** A box with a limb hung on it and its twin. */
  const hung = (type, segments) => {
    const a = new Assembly('HUNG');
    a.addCore();
    const hips = a.addBlock(a.rootId, { pos: [0.6, -0.3, 0], rot: [0, 0, 0, 1] }, 2, { size: [0.5, 0.5, 0.5] });
    a.addBlock(a.rootId, { pos: [-0.6, -0.3, 0], rot: [0, 0, 0, 1] }, 2, { size: [0.5, 0.5, 0.5] });
    const b = bench(a);
    b.editor.symmetry = true;
    b.editor.select(hips.id);
    b.editor.addLimb(type, { segments, foot: true });
    return b;
  };

  it('walks, with its knees going the way knees go', () => {
    for (const n of [2, 3]) {
      const { a } = hung('leg', n);
      const { rig } = film(a);
      const s = computeStats(a, rig);
      expect(s.gait).toBe('walk');
      expect(rig.limbs.map((l) => l.fold), `${n} joints`).toEqual([1, 1]);
    }
  });

  it('stands with its feet flat', () => {
    const { a } = hung('leg', 2);
    const rig = new Rig(a);
    rig.root.updateMatrixWorld(true);
    for (const p of a.list().filter((x) => x.kind === 'block' && a.get(x.parent)?.kind === 'bone')) {
      const q = rig.nodes.get(p.id).group.getWorldQuaternion(new THREE.Quaternion());
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(q).y).toBeCloseTo(1, 4);
    }
  });

  it('hangs an arm at its side, on its own side', () => {
    const { a } = hung('arm', 2);
    const rig = new Rig(a);
    rig.root.updateMatrixWorld(true);
    const at = bones(a, 'arm').map((p) => {
      const g = rig.nodes.get(p.id).group;
      const from = g.getWorldPosition(new THREE.Vector3());
      return { from, dir: new THREE.Vector3(0, p.length, 0).applyMatrix4(g.matrixWorld).sub(from).normalize() };
    });
    expect(at.length).toBe(4);
    for (const { dir } of at) expect(dir.y, 'down').toBeLessThan(-0.9);
    expect(at.filter(({ from }) => from.x > 0).length).toBe(2);
  });
});

describe('changing how a machine moves', () => {
  it('does all of it from the core, and in one step back', () => {
    const { editor, history, a } = bench(PRESETS.biped.build());
    expect(commonTemper(a)).toBe('soldier');
    const n = history.past.length;
    editor.select(a.rootId);
    for (const { id } of TEMPERS) {
      editor.setTemperSelected(id);
      expect(commonTemper(a)).toBe(id);
    }
    expect(history.past.length - n).toBe(TEMPERS.length);
  });

  it('does one limb and its other half from anywhere on it', () => {
    const { editor, a } = bench(PRESETS.biped.build());
    editor.symmetry = true;
    const shin = bones(a, 'leg').find((p) => placeOf(a, p) === 1);
    editor.select(shin.id);
    editor.setTemperSelected('siege');
    expect(bones(a, 'leg').map((p) => temperOf(a, p))).toEqual(bones(a, 'leg').map(() => 'siege'));
    expect(new Set(bones(a, 'arm').map((p) => temperOf(a, p)))).toEqual(new Set(['soldier']));
  });

  it('leaves a stop alone that was set by hand', () => {
    const a = PRESETS.biped.build();
    const [knee] = bones(a, 'leg').filter((p) => placeOf(a, p) === 1);
    Object.assign(knee, { limit: 130, limitBack: 4, hinge: true });
    setTemper(a, 'heavy');
    expect(knee).toMatchObject({ limit: 130, limitBack: 4, hinge: true, lag: jointFor('leg', 1, 'heavy').lag });
  });

  it('makes a waist of a bone that was only put there', () => {
    const a = new Assembly('WAIST');
    a.addCore();
    const joint = a.addBone(a.rootId, { pos: [0, 0.5, 0], rot: [0, 0, 0, 1] }, 'custom', { length: 0.5 });
    const chest = a.addBlock(joint.id, { pos: [0, 1, 0], rot: [0, 0, 0, 1] }, 2, { size: [1, 1, 1] });
    a.addBone(chest.id, { pos: [0.5, 0, 0], rot: [0, 0, 1, 0] }, 'arm', { length: 1 });
    expect(isWaist(a, joint)).toBe(true);
    setTemper(a, 'soldier');
    expect(joint.custom.amp, 'and does not wave about').toBeLessThan(5);
    // One that has been given something to do goes on doing it.
    joint.custom.amp = 25;
    setTemper(a, 'heavy');
    expect(joint.custom.amp).toBe(25);
  });

  it('sets a joint of its own on both sides, and takes it back', () => {
    const { editor, history, a } = bench(PRESETS.dart.build());
    editor.symmetry = true;
    const wings = bones(a, 'custom');
    editor.select(wings[0].id);
    const n = history.past.length;
    editor.setCustomMotionSelected({ amp: 33 });
    expect(wings.map((p) => p.custom.amp)).toEqual(wings.map(() => 33));
    expect(history.past.length).toBe(n + 1);
  });
});

describe('which way a joint goes', () => {
  const still = {
    dt: 1 / 60, speed: 0, planarSpeed: 0, grounded: 1, airborne: 0,
    velocity: new THREE.Vector3(), bodyQ: new THREE.Quaternion(), aimDir: null, locked: 0,
    thrust: 0, jerk: 0, dashSpeed: 34, walkCap: 19,
  };
  const posed = (a) => {
    const rig = new Rig(a);
    return { rig, an: new Animator(rig, computeStats(a, rig)) };
  };

  it('lets a knee shut that has been told it is a knee, either way round', () => {
    // CRANE's go back like a bird's. Told to bend 130 one way and 4 the other
    // they were locked, because the 130 was the way they do not go.
    for (const id of ['biped', 'crane']) {
      const a = PRESETS[id].build();
      for (const p of bones(a, 'leg')) if (placeOf(a, p) === 1) Object.assign(p, { limit: 130, limitBack: 4, hinge: true });
      const { out, rig } = film(a);
      const knees = rig.joints.map((n, j) => [n, j]).filter(([n]) => n.part.boneType === 'leg' && placeOf(a, n.part) === 1);
      expect(knees.length).toBe(2);
      for (const [, j] of knees) {
        expect(Math.max(...out.map((f) => f[j].angleTo(new THREE.Quaternion()) * DEG)), id).toBeGreaterThan(30);
      }
    }
  });

  it('swings a tail from side to side when it is asked to', () => {
    const a = new Assembly('TAIL');
    a.addCore();
    const back = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const tail = a.addBone(a.rootId, { pos: [0, 0, -0.5], rot: back.toArray() }, 'custom', { length: 1 });
    a.addBlock(tail.id, { pos: [0, 1, 0], rot: [0, 0, 0, 1] }, 2, { size: [0.25, 1, 0.25] });
    const reach = (axis) => {
      tail.custom = { ...tail.custom, axis, wave: 'sine', amp: 30, freq: 1, source: 'time' };
      const { rig, an } = posed(a);
      const most = new THREE.Vector3();
      const n = rig.nodes.get(tail.id);
      for (let k = 0; k < 90; k++) {
        an.update(still);
        rig.root.updateMatrixWorld(true);
        const d = new THREE.Vector3(0, 1, 0).applyQuaternion(n.joint.getWorldQuaternion(new THREE.Quaternion()));
        most.max(new THREE.Vector3(Math.abs(d.x), Math.abs(d.y), 0));
      }
      return most;
    };
    const across = reach('s');
    expect(across.x).toBeGreaterThan(0.3);
    expect(across.y).toBeLessThan(0.05);
    const up = reach('z');
    expect(up.y).toBeGreaterThan(0.3);
    expect(up.x).toBeLessThan(0.05);
    // And it is still that after being sent to somebody.
    expect(Assembly.fromJSON(JSON.parse(JSON.stringify(a.toJSON()))).get(tail.id).custom.axis).toBe('z');
  });

  it('beats both wings of a pair together', () => {
    for (const id of ['gnat', 'dart', 'wyvern']) {
      const { rig, an } = posed(PRESETS[id].build());
      const wings = rig.customBones.filter((n) => Math.abs(n.restPos.x) > 0.05
        && !n.over.some((o) => o.part.boneType === 'custom')).slice(0, 2);
      let most = 0;
      for (let k = 0; k < 120; k++) {
        an.update({ ...still, grounded: 0, airborne: 1 });
        rig.root.updateMatrixWorld(true);
        const [l, r] = wings.map((n) => new THREE.Vector3(0, 1, 0)
          .applyQuaternion(n.joint.getWorldQuaternion(new THREE.Quaternion())));
        most = Math.max(most, Math.abs(l.y - r.y), Math.abs(l.x + r.x));
      }
      expect(most, id).toBeLessThan(0.06);
    }
  });
});
