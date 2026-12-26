import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { testWorld } from './helpers/dom.js';
import { Assembly, computeStats, traitOf } from '../src/core/Assembly.js';
import { CORE_TRAIT, CORE_TRAITS, CUSTOM_DEFAULT } from '../src/core/constants.js';
import { decodeShare, encodeShare } from '../src/core/Share.js';
import { PRESET_LIST, PRESETS } from '../src/core/Roster.js';
import { backJoint, isBack, setTemper, TEMPER_DEFAULT } from '../src/core/Temper.js';
import { aloftAt } from '../src/anim/Beast.js';
import { Robot, SyntheticInput } from '../src/game/Robot.js';

// ============================================================
//  Animals and insects.
//
//  Everything on more than two legs went like a beetle, a MAMMOTH among them.
//  Which of the two a machine is, is a thing its core says, so that a big
//  insect is still an insect and one somebody built by hand can be either.
// ============================================================

const DEG = 180 / Math.PI;
const DT = 1 / 60;

const BEASTS = ['behemoth', 'brute', 'fang', 'gemini', 'hydra', 'mammoth', 'quill', 'sagitta', 'turtle'];
const INSECTS = ['leviathan', 'manus', 'multileg', 'myriapod', 'scarab', 'scorpio', 'spider', 'triad'];

const built = (id, trait) => {
  const a = PRESETS[id].build();
  if (trait) a.setCoreTrait(trait);
  return a;
};

/** A whole machine, driven. */
const drive = (id, trait) => {
  const robot = new Robot(built(id, trait), { ...testWorld([], {}), arenaRadius: 5000 });
  const input = new SyntheticInput();
  robot.body.reset(new THREE.Vector3(0, robot.body.rideHeight, 0));
  const m = {
    robot, an: robot.animator, body: robot.body, limbs: robot.rig.limbs,
    go(x, z) { input.move.set(x, 0, z); input.intensity = Math.hypot(x, z); return m; },
    step(seconds, each) {
      for (let i = 0; i < Math.round(seconds / DT); i++) { robot.update(input, DT); each?.(m); }
      return m;
    },
    soles() {
      robot.object3D.updateMatrixWorld(true);
      return m.limbs.map((l) => l.sole.clone().applyMatrix4(l.chain[l.chain.length - 1].joint.matrixWorld));
    },
    /** Whether each foot is meant to be on the floor, with a little to spare. */
    down: () => m.limbs.map((l) => {
      const p = (((m.an.gaitPhase + l.phaseOffset) % 1) + 1) % 1;
      return p < m.an.duty - 0.04 || p > 1 - m.an.duty + 0.06;
    }),
  };
  return m.step(0.5);
};

/** How fast the feet that are down go over the floor, out of how fast it is going. */
const slip = (m, seconds = 1) => {
  let was = null;
  let sum = 0;
  let n = 0;
  m.step(seconds, () => {
    const feet = m.soles();
    const down = m.down();
    if (was) {
      feet.forEach((f, i) => {
        if (!down[i] || !was.down[i]) return;
        sum += Math.hypot(f.x - was.feet[i].x, f.z - was.feet[i].z) / DT;
        n++;
      });
    }
    was = { feet, down };
  });
  return sum / Math.max(1, n) / m.body.planarSpeed;
};

describe('which of the two it is', () => {
  it('is something every machine on more than two legs says', () => {
    const beasts = [];
    const insects = [];
    for (const { id, build } of PRESET_LIST) {
      const a = build();
      if (computeStats(a).gait !== 'multileg') continue;
      const trait = traitOf(a.core);
      if (trait === CORE_TRAIT.BEAST) beasts.push(id);
      else if (trait === CORE_TRAIT.INSECT) insects.push(id);
      else expect.fail(`${id} does not say`);
    }
    expect(beasts.sort()).toEqual(BEASTS);
    expect(insects.sort()).toEqual(INSECTS);
  });

  it('goes with the machine, saved or sent', async () => {
    for (const trait of [CORE_TRAIT.BEAST, CORE_TRAIT.INSECT]) {
      const a = built('biped', trait);
      expect(traitOf(Assembly.fromJSON(JSON.parse(JSON.stringify(a.toJSON()))).core)).toBe(trait);
      expect(traitOf((await decodeShare(await encodeShare(a))).core)).toBe(trait);
      expect(CORE_TRAITS[trait].label).toBeTruthy();
    }
  });

  it('changes how it goes and nothing it is worth', () => {
    // The plates are the machine's own, and every one built has new names on it.
    const { tread: a, weapons: _a, ...beast } = computeStats(built('mammoth', CORE_TRAIT.BEAST));
    const { tread: b, weapons: _b, ...insect } = computeStats(built('mammoth', CORE_TRAIT.INSECT));
    expect([a, b]).toEqual(['beast', 'insect']);
    expect(beast).toEqual(insect);
  });

  it('is read off the legs of one that does not say', () => {
    for (const id of ['mammoth', 'fang', 'turtle']) {
      expect(drive(id, CORE_TRAIT.PLAIN).an.beast, `${id}, four of them, under it`).toBe(true);
    }
    for (const id of ['spider', 'leviathan', 'triad', 'multileg']) {
      expect(drive(id, CORE_TRAIT.PLAIN).an.beast, id).toBe(false);
    }
  });

  it('is up to whoever built it, and means nothing on two', () => {
    expect(drive('spider', CORE_TRAIT.BEAST).an.beast).toBe(true);
    expect(drive('mammoth', CORE_TRAIT.INSECT).an.beast).toBe(false);
    expect(drive('biped', CORE_TRAIT.BEAST).an.beast).toBe(false);
  });
});

describe('an animal', () => {
  it('leaves a foot where it put it, whichever way it goes', () => {
    for (const id of BEASTS) {
      for (const [x, z, most] of [[0, 1, 0.2], [1, 0, 0.3], [0, -1, 0.25]]) {
        const m = drive(id).go(x, z).step(1.6);
        expect(slip(m, 0.9), `${id} going ${x},${z}`).toBeLessThan(most);
      }
    }
  });

  it('does it on legs that were never drawn for it', () => {
    for (const id of INSECTS) {
      const m = drive(id, CORE_TRAIT.BEAST).go(0, 1).step(1.6);
      expect(slip(m, 0.9), id).toBeLessThan(0.25);
      const tops = [];
      m.step(0.5, () => tops.push(...m.soles().map((f) => f.y / m.an.legReach)));
      expect(tops.every(Number.isFinite), id).toBe(true);
      expect(Math.max(...tops), `${id}: a foot over its own back`).toBeLessThan(1);
    }
  });

  it('walks if it is heavy and gallops if it is light', () => {
    /** The least and the most feet there are on the floor at once. */
    const feet = (id) => {
      const m = drive(id).go(0, 1).step(1.6);
      let least = 9;
      m.step(1, () => {
        least = Math.min(least, m.limbs
          .filter((l) => !(aloftAt(m.an._phaseFor(l.root, l.phaseOffset), m.an.duty) > 0)).length);
      });
      return { least, m };
    };
    for (const id of ['mammoth', 'behemoth']) {
      const { least, m } = feet(id);
      expect(least, `${id} always has two of them down`).toBeGreaterThanOrEqual(2);
      expect(m.an.gallop + m.an.trot, id).toBeLessThan(0.05);
    }
    for (const id of ['fang', 'quill']) {
      const { least, m } = feet(id);
      expect(least, `${id} leaves the ground`).toBe(0);
      expect(m.an.gallop, id).toBeGreaterThan(0.95);
    }
    expect(feet('turtle').m.an.trot, 'and in between it trots').toBeGreaterThan(0.95);
  });

  it('takes longer over a step than an insect does', () => {
    const rate = (trait) => drive('mammoth', trait).go(0, 0.4).step(2).an.gaitFreq;
    expect(rate(CORE_TRAIT.BEAST)).toBeLessThan(rate(CORE_TRAIT.INSECT));
  });

  it('turns into the way it is going, and less with somebody to aim at', () => {
    const m = drive('hydra').go(1, 0).step(1);
    expect(m.an.veer).toBeGreaterThan(0);
    const turned = (aim) => {
      const { an } = drive('hydra');
      an.localVel.set(12, 0, 0);
      an.aimBlend = aim;
      for (let i = 0; i < 120; i++) an._veers(12, 0.5, 1, DT);
      return an.veer * DEG;
    };
    expect(turned(0)).toBeGreaterThan(turned(1) + 10);
  });

  it('starts its next life standing still', () => {
    const m = drive('fang').go(0, 1).step(1.5);
    expect(m.an.gallop).toBeGreaterThan(0.9);
    m.an.reset();
    expect([m.an.trot, m.an.gallop, m.an.veer, m.an.gaits.floor]).toEqual([0, 0, 0, 0]);
  });
});

describe('a joint in its back', () => {
  /** How far it goes, end to end, in degrees. */
  const bend = (id, trait) => {
    const m = drive(id, trait).go(0, 1).step(1.5);
    const node = m.robot.rig.customBones.find((n) => isBack(m.robot.rig.assembly, n.part));
    let lo = 9;
    let hi = -9;
    m.step(1, () => {
      const { x, y, z, w } = node.joint.quaternion;
      const a = 2 * Math.atan2(x * node.axisStride.x + y * node.axisStride.y + z * node.axisStride.z, w);
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    });
    return (hi - lo) * DEG;
  };

  it('is what it gallops with, and an insect holds it still', () => {
    expect(bend('fang')).toBeGreaterThan(18);
    expect(bend('fang', CORE_TRAIT.INSECT)).toBeLessThan(3);
  });

  it('is one somebody can put in: a custom bone with legs beyond it', () => {
    const a = built('fang');
    const back = a.list().find((p) => isBack(a, p));
    back.custom = { ...CUSTOM_DEFAULT };
    back.limit = 70;
    setTemper(a, TEMPER_DEFAULT);
    expect(back.limit).toBe(backJoint().limit);
    expect(back.custom).toMatchObject(backJoint().custom);
    // One that has been given something to do is left to do it.
    back.custom = { ...CUSTOM_DEFAULT, amp: 31 };
    setTemper(a, TEMPER_DEFAULT);
    expect(back.custom.amp).toBe(31);
  });
});

describe('an insect', () => {
  it('goes the same way however big it is, and heavier for it', () => {
    const rate = (weight) => {
      const m = drive('leviathan');
      m.an.stats = { ...m.an.stats, weightClass: weight };
      return m.go(0, 0.5).step(2).an.gaitFreq;
    };
    expect(rate(1)).toBeLessThan(rate(0.3) * 0.75);
    expect(rate(1), 'but it does go').toBeGreaterThan(0.8);
  });

  it('holds its body level where an animal rocks', () => {
    const rock = (trait) => {
      const m = drive('turtle', trait).go(0, 0.35).step(1.5);
      const e = new THREE.Euler();
      let lo = 9;
      let hi = -9;
      m.step(1.5, () => {
        const { z } = e.setFromQuaternion(m.an.carriage, 'YXZ');
        lo = Math.min(lo, z); hi = Math.max(hi, z);
      });
      return (hi - lo) * DEG;
    };
    expect(rock(CORE_TRAIT.INSECT)).toBeLessThan(rock(CORE_TRAIT.BEAST));
  });
});
