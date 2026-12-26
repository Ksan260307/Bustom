import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { testWorld } from './helpers/dom.js';
import { PRESETS, PRESET_LIST } from '../src/core/Assembly.js';
import { ARMS } from '../src/core/Arms.js';
import { CUSTOM_SOURCES, EQUIP, EQUIP_META } from '../src/core/constants.js';
import { Frame } from '../src/core/Frame.js';
import { SHAPE } from '../src/core/Shapes.js';
import { Robot, SyntheticInput } from '../src/game/Robot.js';
import { OPPONENTS } from '../src/game/SoloRun.js';

// ============================================================
//  What the ten strange ones wanted, that nothing could do before them.
//
//  An umbrella, a wheel, a machine with three heads and one with three legs
//  in a row. Each of those was a thing the motion did not know about, and
//  each is tested here on something put together by hand, because that is
//  who it is for.
// ============================================================

const DT = 1 / 60;
const TAU = Math.PI * 2;

/** A whole machine, in a world with a floor and nothing else. */
const drive = (build) => {
  const world = { ...testWorld(), arenaRadius: 5000 };
  const robot = new Robot(build(), world);
  const input = new SyntheticInput();
  robot.body.reset(new THREE.Vector3(0, robot.body.rideHeight, 0));
  const m = {
    robot,
    input,
    an: robot.animator,
    go(x, z) { input.move.set(x, 0, z); input.intensity = Math.hypot(x, z); return m; },
    step(seconds, each) {
      for (let i = 0; i < Math.round(seconds / DT); i++) { robot.update(input, DT); each?.(m); }
      return m;
    },
  };
  return m.step(0.4);
};

/** Something nobody would ever ship: a box, and a drum of this radius on it. */
const barrow = (radius) => () => {
  const f = new Frame('BARROW', 1);
  const box = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, 1);
  const axle = f.vane(box, [0.5, 0, 0], [1.5, 0, 0], 0.15, {
    axis: 'y', wave: 'saw', amp: 0, freq: 1, source: 'roll',
  }, 90);
  f.block(axle, [1.1, 0, 0], [radius * 2, 0.5, radius * 2], SHAPE.CYLINDER, 4, 'DRUM', [0, 0, 90]);
  return f.a;
};
const axleOf = (m) => m.robot.rig.customBones.find((n) => n.part.custom.source === 'roll');

describe('a wheel', () => {
  /** How far it went, and how far round it was when it had. */
  const roll = (build, x, z) => {
    const m = drive(build).go(x, z).step(1);
    const node = axleOf(m);
    const from = node.spinPhase;
    // As the machine sees it: it turns to face the way it is sent.
    const gone = { x: 0, z: 0 };
    m.step(1, () => { gone.x += m.an.localVel.x * DT; gone.z += m.an.localVel.z * DT; });
    return { gone, rounds: node.spinPhase - from, rim: node.rim };
  };

  it('goes round once for every time round it the floor has gone past', () => {
    for (const radius of [0.75, 1.5]) {
      const r = roll(barrow(radius), 0, 1);
      expect(r.rim, 'as big as it looks').toBeCloseTo(radius, 1);
      expect(r.gone.z, 'it is going somewhere').toBeGreaterThan(4);
      expect(r.rounds * TAU * r.rim / r.gone.z, `${radius} m`).toBeCloseTo(1, 1);
    }
  });

  it('goes the other way when the machine does, and not at all across', () => {
    // With somebody to face, it stays facing them whichever way it goes.
    const m = drive(barrow(1));
    const node = axleOf(m);
    const pushed = (v) => {
      const from = node.spinPhase;
      m.step(0.3, () => { m.robot.velocity.copy(v).applyQuaternion(m.robot.object3D.quaternion); });
      return node.spinPhase - from;
    };
    m.go(0, 0);
    expect(pushed(new THREE.Vector3(0, 0, 12))).toBeGreaterThan(0.3);
    pushed(new THREE.Vector3());
    expect(pushed(new THREE.Vector3(0, 0, -12))).toBeLessThan(-0.3);
    pushed(new THREE.Vector3());
    expect(Math.abs(pushed(new THREE.Vector3(12, 0, 0)))).toBeLessThan(0.08);
  });

  it('is the same wheel whichever side of the machine it is on', () => {
    const f = new Frame('CART', 1);
    const box = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, 1);
    for (const s of [1, -1]) {
      const axle = f.vane(box, [s * 0.5, 0, 0], [s * 1.5, 0, 0], 0.15, {
        axis: 'y', wave: 'saw', amp: 0, freq: 1, source: 'roll',
      }, 90);
      f.block(axle, [s * 1.1, 0, 0], [2, 0.5, 2], SHAPE.CYLINDER, 4, 'DRUM', [0, 0, 90]);
    }
    const m = drive(() => f.a).go(0, 1).step(1.5);
    const turned = m.robot.rig.customBones.map((n) => {
      // Which way the top of it is going, in the machine's own frame.
      const spin = n.axle.clone().multiplyScalar(n.turns);
      return spin.cross(new THREE.Vector3(0, 1, 0)).z;
    });
    expect(turned).toHaveLength(2);
    for (const t of turned) expect(t, 'both of them roll forward').toBeGreaterThan(0.5);
  });

  it('carries on turning in the air, where there is nothing to stop it', () => {
    const m = drive(PRESETS.rota.build).go(0, 1).step(1.5);
    const node = axleOf(m);
    const rolling = node.turns;
    expect(rolling).toBeGreaterThan(0.5);
    m.robot.body.position.y += 30;
    m.go(0, 0).step(0.2);
    m.robot.body.velocity.set(0, 0, 0);
    m.step(0.4);
    expect(node.turns).toBeGreaterThan(rolling * 0.5);
  });
});

describe('something that opens because it is off the floor', () => {
  it('is shut on the ground and open in the air, and shuts again', () => {
    const m = drive(PRESETS.kasa.build).step(1);
    const ribs = m.robot.rig.customBones.filter((n) => n.part.custom.source === 'air');
    expect(ribs).toHaveLength(8);
    const open = () => Math.min(...ribs.map((n) => (n.poseQ ? 2 * Math.acos(Math.min(1, Math.abs(n.poseQ.w))) : 0))) * 57.3;
    expect(open(), 'standing').toBeLessThan(12);
    m.robot.body.position.y += 25;
    m.step(0.7);
    expect(open(), 'coming down').toBeGreaterThan(40);
    m.step(4);
    expect(open(), 'and down').toBeLessThan(12);
  });
});

describe('three heads', () => {
  /** Which way each of them is pointed: the last joint of each neck. */
  const looks = (m) => {
    m.robot.object3D.updateMatrixWorld(true);
    const last = m.robot.rig.faceBones.filter((n) => !m.robot.rig.faceBones.some((o) => o.over.includes(n)));
    return last.map((n) => n.gaze.clone()
      .applyQuaternion(n.toBone).applyQuaternion(n.joint.getWorldQuaternion(new THREE.Quaternion())));
  };
  const spread = (all) => {
    let most = 0;
    for (const a of all) for (const b of all) most = Math.max(most, a.angleTo(b));
    return most * 57.3;
  };

  it('do not all have the same thought', () => {
    const m = drive(PRESETS.hydra.build);
    expect(looks(m)).toHaveLength(3);
    let most = 0;
    m.step(6, () => { most = Math.max(most, spread(looks(m))); });
    expect(most, 'they look about, each for itself').toBeGreaterThan(12);
  });

  it('and one of them still looks about exactly as it did', () => {
    const m = drive(PRESETS.biped.build);
    expect(m.an.minds).toBe(1);
  });
});

describe('three legs', () => {
  const phases = (id) => {
    const m = drive(PRESETS[id].build);
    return [...m.robot.rig.limbs].sort((a, b) => a.soleAt.x - b.soleAt.x).map((l) => l.phaseOffset);
  };

  it('side by side go two and one, the way a three-legged race does', () => {
    const [left, middle, right] = phases('gemini');
    expect(left).toBe(right);
    expect(Math.abs(middle - left)).toBeCloseTo(0.5, 5);
  });

  it('in a triangle still go round one after another', () => {
    expect(phases('triad')).toEqual([0, 1 / 3, 2 / 3]);
  });
});

describe('the ten of them', () => {
  const TEN = {
    kasa: 'orbital', rota: 'chakram', manus: 'wave', jester: 'bouncer', manta: 'mine',
    scorpio: 'pile', gemini: 'anchor', hydra: 'vortex', izba: 'cluster', tatsu: 'charge',
  };

  it('each bring one of the second ten, first in the rack, and fight with it', () => {
    for (const [id, gun] of Object.entries(TEN)) {
      const m = drive(PRESETS[id].build);
      expect(m.robot.weapons.slots[0].type, id).toBe(gun);
      expect(OPPONENTS.find((o) => o.preset === id).gun, id).toBe(gun);
    }
    expect(new Set(Object.values(TEN)).size).toBe(10);
  });

  it('leave none of the first twenty-one weapons without a machine that carries it', () => {
    const carried = new Set();
    for (const p of PRESET_LIST) p.build().walk((q) => { if (q.kind === 'equip') carried.add(q.equipType); });
    const guns = Object.values(EQUIP).filter((t) => EQUIP_META[t].category === 'weapon' && !ARMS[t]);
    expect(guns.filter((t) => !carried.has(t))).toEqual([]);
  });

  it('are set with nothing the workbench does not offer', () => {
    const offered = CUSTOM_SOURCES.map(([id]) => id);
    for (const id of Object.keys(TEN)) {
      PRESETS[id].build().walk((q) => {
        if (q.custom) expect(offered, id).toContain(q.custom.source);
        // The dial goes from minus one to one.
        if (q.custom) expect(Math.abs(q.custom.offsetGain ?? 0), id).toBeLessThanOrEqual(1);
      });
    }
  });
});
