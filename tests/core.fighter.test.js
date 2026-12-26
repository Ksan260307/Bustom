import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { installDom, testWorld } from './helpers/dom.js';
import { Assembly, computeStats, traitOf } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { CORE_TRAIT, CORE_TRAITS, EQUIP } from '../src/core/constants.js';
import { encodeShare, decodeShare } from '../src/core/Share.js';
import { Robot, SyntheticInput } from '../src/game/Robot.js';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

globalThis.btoa ??= (s) => Buffer.from(s, 'binary').toString('base64');
globalThis.atob ??= (s) => Buffer.from(s, 'base64').toString('binary');

const { FieldScene } = await import('../src/game/FieldScene.js');
const { EditorScene } = await import('../src/editor/EditorScene.js');
const { History } = await import('../src/editor/History.js');

// ============================================================
//  A machine whose core says it is a fighter.
//
//  It used to be told by having no legs, and a siege platform has none
//  either: rolling a FORTRESS over because somebody dashed is not flying.
//  So it is said, on the one part every machine has, and everything that
//  follows from it follows from that.
// ============================================================

const DT = 1 / 60;
const TAU = Math.PI * 2;
const JETS = ['gnat', 'wasp', 'dart', 'harrier', 'falcon', 'manta', 'condor', 'wyvern'];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const fly = (id) => {
  const robot = new Robot(PRESETS[id].build(), { ...testWorld(), arenaRadius: 5000 });
  const input = new SyntheticInput();
  robot.body.reset(V(0, robot.body.rideHeight, 0));
  const step = (seconds, each) => {
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      robot.update(input, DT);
      input.dash = null;
      each?.();
    }
  };
  step(0.5);
  return {
    robot, input, step, an: robot.animator, body: robot.body,
    dash: (x, z) => { input.dash = { dir: V(x, 0, z) }; },
    /** Which way up it is: one is upright, minus one is on its back. */
    up: () => V(0, 1, 0).applyQuaternion(robot.animator.carriage).y,
  };
};

describe('what the core says', () => {
  it('is that of the aircraft, and of nothing else that ships', () => {
    const said = Object.keys(PRESETS)
      .filter((id) => traitOf(PRESETS[id].build().core) === CORE_TRAIT.FIGHTER);
    expect(said.sort()).toEqual([...JETS].sort());
  });

  it('goes where the machine goes: a save, a code, and back out again', async () => {
    const a = PRESETS.biped.build();
    expect(JSON.stringify(a.toJSON()), 'a plain one says nothing').not.toContain('trait');
    expect(a.setCoreTrait(CORE_TRAIT.FIGHTER)).toBe(true);
    expect(a.setCoreTrait(CORE_TRAIT.FIGHTER), 'nothing to change').toBe(false);
    expect(traitOf(Assembly.fromJSON(a.toJSON()).core)).toBe(CORE_TRAIT.FIGHTER);
    expect(traitOf((await decodeShare(await encodeShare(a))).core)).toBe(CORE_TRAIT.FIGHTER);
    a.setCoreTrait(CORE_TRAIT.PLAIN);
    expect(JSON.stringify(a.toJSON())).not.toContain('trait');
  });

  it('is not anything somebody has written in a file', () => {
    const a = PRESETS.dart.build();
    expect(a.setCoreTrait('wizard')).toBe(false);
    for (const bad of ['wizard', 'constructor', 7, null, {}]) {
      const doc = a.toJSON();
      doc.parts.find((p) => p.kind === 'core').trait = bad;
      expect(traitOf(Assembly.fromJSON(doc).core), String(bad)).toBe(CORE_TRAIT.PLAIN);
    }
    const doc = a.toJSON();
    doc.parts.find((p) => p.kind !== 'core').trait = CORE_TRAIT.FIGHTER;
    expect(JSON.stringify(Assembly.fromJSON(doc).toJSON()).match(/"trait"/g), 'nor on anything but the core')
      .toHaveLength(1);
  });

  it('has something to say for itself, each of them', () => {
    expect(Object.keys(CORE_TRAITS).sort()).toEqual(Object.values(CORE_TRAIT).sort());
    for (const [id, { label, blurb }] of Object.entries(CORE_TRAITS)) {
      expect(label, id).toBeTruthy();
      expect(blurb, id).toBeTruthy();
    }
  });

  it('is changed on the bench, and taken back', () => {
    const dom = installDom();
    const editor = new EditorScene({ renderer: {}, canvas: dom.document.createElement('canvas'), post: null });
    const history = new History();
    const doc = () => JSON.stringify(editor.assembly.toJSON());
    editor.onBeforeChange = (label) => history.push(label, doc());
    editor.setAssembly(PRESETS.biped.build());
    editor.enter();
    const before = doc();
    expect(editor.setCoreTraitSelected(CORE_TRAIT.FIGHTER)).toBe(true);
    expect(traitOf(editor.assembly.core)).toBe(CORE_TRAIT.FIGHTER);
    expect(editor.setCoreTraitSelected(CORE_TRAIT.FIGHTER), 'pressed again, it is not a change').toBe(false);
    expect(history.undo(doc()).snapshot).toBe(before);
    dom.restore();
  });

  it('costs nothing and hits no harder', () => {
    const plain = PRESETS.dart.build();
    plain.setCoreTrait(CORE_TRAIT.PLAIN);
    const was = computeStats(plain);
    const is = computeStats(PRESETS.dart.build());
    for (const k of ['durability', 'mass', 'cost', 'thrust']) expect(is[k], k).toEqual(was[k]);
  });
});

describe('a fighter near the floor', () => {
  for (const id of JETS) {
    it(`${id} holds clear of it, right the way round`, () => {
      const m = fly(id);
      expect(m.body.floating).toBe(true);
      m.dash(1, 0);
      let low = Infinity;
      const at = V();
      m.step(0.6, () => {
        m.robot.object3D.updateMatrixWorld(true);
        for (const { group, part } of m.robot.rig.nodes.values()) {
          if (!Array.isArray(part.size)) continue;
          for (let i = 0; i < 8; i++) {
            const [w, h, d] = part.size;
            at.set(i & 1 ? w / 2 : -w / 2, i & 2 ? h / 2 : -h / 2, i & 4 ? d / 2 : -d / 2);
            low = Math.min(low, at.applyMatrix4(group.matrixWorld).y);
          }
        }
      });
      expect(low, 'the lowest any corner of it gets').toBeGreaterThan(-0.35);
    });
  }

  it('raises no dust, and something on feet still does', () => {
    const raised = (id) => {
      const m = fly(id);
      m.robot.velocity.set(0, 0, 25);
      m.body.env.grounded = 1;
      let puffs = 0;
      const field = Object.assign(Object.create(FieldScene.prototype), {
        _machines: () => [m.robot], _dustBank: new WeakMap(), world: testWorld(),
        effects: { dust: () => { puffs++; } },
      });
      for (let i = 0; i < 60; i++) field._groundDust(DT);
      return puffs;
    };
    for (const id of [...JETS, 'hauler', 'spark']) expect(raised(id), id).toBe(0);
    expect(raised('biped')).toBeGreaterThan(0);
  });

  it('and a GRAVITY plate keeps it down like anything else', () => {
    const a = PRESETS.core.build();
    a.setCoreTrait(CORE_TRAIT.FIGHTER);
    expect(computeStats(a).fighter).toBe(true);
    expect(a.addEquipOnFace(a.rootId, 2, EQUIP.GRAVITY)).toBeTruthy();
    expect(computeStats(a).fighter).toBeFalsy();
    expect(computeStats(a).hoverHeight).toBe(0);
  });
});

describe('a fighter that dashes', () => {
  const round = (m, seconds = 0.6) => {
    let most = 0;
    let least = 1;
    m.step(seconds, () => { most = Math.max(most, m.an.rollLeft); least = Math.min(least, m.up()); });
    return { most, least };
  };

  for (const [name, x, way] of [['right', 1, -1], ['left', -1, 1]]) {
    it(`goes once round, to the ${name}, and is level again`, () => {
      const m = fly('dart');
      m.dash(x, 0);
      const { least } = round(m);
      expect(least, 'on its back half way').toBeLessThan(-0.9);
      expect(m.an.rollWay).toBe(way);
      expect(m.an.rollLeft).toBe(0);
      m.step(0.6);
      expect(m.up(), 'and the right way up after').toBeGreaterThan(0.9);
    });
  }

  it('is round before the next one could start', () => {
    const m = fly('dart');
    m.dash(1, 0);
    let took = 0;
    m.step(1, () => { if (m.an.rollLeft > 0) took += DT; });
    expect(took).toBeGreaterThan(0.3);
    expect(took).toBeLessThan(0.5);
  });

  it('takes turns going forward, and does not go round at all backing off', () => {
    const m = fly('dart');
    const ways = [];
    for (let i = 0; i < 3; i++) {
      m.dash(0, 1);
      expect(round(m).least).toBeLessThan(-0.9);
      ways.push(m.an.rollWay);
      m.step(0.8);
    }
    expect(ways[1]).toBe(-ways[0]);
    expect(ways[2]).toBe(ways[0]);
    m.dash(0, -1);
    expect(round(m).least, 'nose up, and never over').toBeGreaterThan(0.5);
  });

  it('never winds up more than it can undo', () => {
    const m = fly('dart');
    m.an.rollLeft = 0;
    for (let i = 0; i < 12; i++) {
      m.body.dashes++;
      m.body.dashDir.set(i % 3 ? 1 : -1, 0, 0);
      m.step(DT * 3, () => {
        expect(m.an.rollLeft).toBeGreaterThanOrEqual(0);
        expect(m.an.rollLeft).toBeLessThan(TAU * 1.6 + 1e-6);
      });
    }
  });

  it('and nothing else on the field rolls', () => {
    for (const id of ['biped', 'spider', 'fortress', 'hauler', 'spark']) {
      const m = fly(id);
      m.dash(1, 0);
      expect(round(m).most, id).toBe(0);
      expect(m.up(), id).toBeGreaterThan(0.7);
    }
  });

  it('starts its next life the right way up', () => {
    const m = fly('dart');
    m.dash(1, 0);
    m.step(0.1);
    expect(m.an.rollLeft).toBeGreaterThan(0);
    m.body.reset(V(0, m.body.rideHeight, 0));
    m.an.reset();
    m.step(DT);
    expect(m.an.rollLeft).toBe(0);
  });
});
