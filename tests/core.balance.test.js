import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  EQUIP_META, WEAPON_TYPES, BUDGET, SEAT_CSS, SEAT_COLORS, balanceStamp, VOX_LEVELS,
} from '../src/core/constants.js';
import { ARMS, pressDamage } from '../src/core/Arms.js';
import { Assembly, computeStats, assemblyFault } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { Rig } from '../src/core/Rig.js';
import { armourGeometry } from '../src/core/Armour.js';
import { ZMFBody } from '../src/zmf/ZMFBody.js';
import { SyntheticInput } from '../src/game/Robot.js';
import { CUTS } from '../src/anim/Poses.js';
import { testWorld } from './helpers/dom.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** What a weapon is worth per second, splash and absorption included. */
function valuePerSecond(type) {
  const m = EQUIP_META[type];
  if (m.beam) {
    const duty = (1 / m.beam.drain) / ((1 / m.beam.drain) + m.reload);
    return m.beam.dps * duty;
  }
  // All four, over the time they take and the wait after them.
  if (m.combo) return m.combo / (CUTS.reduce((n, c) => n + c.seconds, 0) + m.reload);
  if (m.shield) return m.shield.hp / m.shield.seconds;
  // The last twenty-nine say what one press of them comes to.
  if (ARMS[type]) return (m.ammo * pressDamage(m)) / (m.ammo * (m.interval + (m.windup?.wind ?? 0)) + m.reload);
  const shots = m.shots ?? 1;
  // What comes before a shot is part of what it costs, and so is what comes
  // back: a disc is one round and two hits.
  const interval = (m.interval || 1 / 60) + (m.charge?.seconds ?? m.pile?.wind ?? 0);
  const twice = m.chakram ? 2 : 1;
  const cycle = m.ammo ? m.ammo * interval + (m.reload ?? 0) : interval;
  // A direct hit is all of what a grenade does: the blast is what a miss does.
  // And of a shell it is what comes out of it, a third of which lands.
  const perVolley = m.cluster ? (m.cluster.count * m.cluster.damage) / 3 : (m.damage ?? 0) * shots * twice;
  return (m.ammo ? m.ammo * perVolley : perVolley) / cycle;
}

describe('what a weapon costs against what it is worth', () => {
  it('prices every weapon within the same band as everything else', () => {
    /*
     * Durability across the roster spans 5.1x and thrust-to-mass 4.2x —
     * both set deliberately. Weapons were the one axis nobody had measured,
     * and they spanned 13.7x per kilogram: a blade was worth 140 damage per
     * second per kilo and a grenade 10.3. The player pays for a weapon in
     * mass, so mass is what has to buy a comparable amount.
     *
     * The shield is excluded on purpose. It deals no damage at all — what it
     * is worth is what it absorbs, which is a different axis, and pretending
     * otherwise is how it ended up looking like the worst weapon in the game.
     */
    // A wall of light deals none either, and a parry deals whatever was
    // thrown at it.
    const armed = WEAPON_TYPES.filter((t) => !['shield', 'wall', 'parry'].some((k) => EQUIP_META[t][k]));
    const perKg = armed.map((t) => valuePerSecond(t) / EQUIP_META[t].mass);
    const spread = Math.max(...perKg) / Math.min(...perKg);
    expect(spread, `weapons span ${spread.toFixed(1)}x per kilogram`).toBeLessThan(5);
  });

  it('and still makes weight a choice', () => {
    // The fix for the above must not be "make every weapon weigh the same".
    // A heavy gun costing mobility is the whole reason mass is a number.
    const mass = WEAPON_TYPES.map((t) => EQUIP_META[t].mass);
    expect(Math.max(...mass) / Math.min(...mass), 'weights collapsed').toBeGreaterThan(2.5);
  });

  it('and does not quietly make every weapon heavier', () => {
    // The lesson from an earlier pass: asked to widen a spread, it is easy
    // to move the MEAN instead and change how every machine in the game
    // flies. The mean is the thing to hold still.
    const mass = WEAPON_TYPES.map((t) => EQUIP_META[t].mass);
    const mean = mass.reduce((a, b) => a + b, 0) / mass.length;
    expect(mean).toBeGreaterThan(0.75);
    expect(mean).toBeLessThan(0.95);
  });

  it('leaves nothing reloading for three quarters of its life', () => {
    for (const t of WEAPON_TYPES) {
      const m = EQUIP_META[t];
      if (!m.ammo || !m.reload) continue;
      // A blade is, and is meant to be. Held down it was fighting on its own,
      // so it is two seconds of cutting and five of doing something else.
      if (m.combo) continue;
      // A barrier is in use for as long as it is up, and the wait is after that.
      const cycle = m.ammo * (m.shield?.seconds ?? m.interval ?? 0) + m.reload;
      expect(m.reload / cycle, `${t} is reloading most of the time`).toBeLessThan(0.7);
    }
  });
});

describe('the seat colours are written down once', () => {
  it('and the CSS is derived from them rather than typed again', () => {
    expect(SEAT_CSS.length).toBe(SEAT_COLORS.length);
    for (const [i, n] of SEAT_COLORS.entries()) {
      expect(SEAT_CSS[i]).toBe(`#${n.toString(16).padStart(6, '0')}`);
    }
  });
});

describe('the numbers a recording was made under', () => {
  it('is a stable fingerprint, not a fresh one every call', () => {
    expect(balanceStamp()).toBe(balanceStamp());
    expect(balanceStamp()).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('a machine that is too detailed to build', () => {
  it('is refused rather than assembled twenty times over the cell budget', () => {
    /*
     * There are two limits on blocks — how many, and how many voxels they
     * add up to — and only the first was enforced on the way in. Eighty
     * blocks is legal; eighty blocks at the finest resolution is eighty
     * million cells against a budget of four, and it loaded, on the machine
     * of whoever opened the share code.
     */
    const hi = Math.max(...VOX_LEVELS);
    const parts = [{ id: 'core', kind: 'block', size: [1, 1, 1], vox: { n: hi } }];
    for (let i = 0; i < 40; i++) {
      parts.push({
        id: `b${i}`, kind: 'block', parent: 'core', size: [1, 1, 1],
        mount: { pos: [0, 1, 0], rot: [0, 0, 0, 1] }, vox: { n: hi },
      });
    }
    const fault = assemblyFault({ format: 'blostom.machine', version: 1, root: 'core', parts });
    expect(fault, 'a machine well over the cell budget was accepted').toBeTruthy();
  });

  it('while an ordinary machine is still fine', () => {
    for (const id of ['gnat', 'biped', 'myriapod', 'colossus']) {
      const doc = PRESETS[id].build().toJSON();
      expect(assemblyFault(doc), `${id} was refused`).toBe(null);
    }
  });

  it('and hasRoomFor counts cells, not only blocks', () => {
    const a = new Assembly('T');
    a.addCore();
    expect(typeof a.cellsFor(0)).toBe('number');
    // Room for one more at the current resolution, but never for a million.
    expect(a.hasRoomFor('block', 1)).toBe(true);
    expect(a.hasRoomFor('block', BUDGET.voxel)).toBe(false);
  });
});

describe('building a machine does not mesh the same block twice', () => {
  it('shares one geometry between identical blocks', () => {
    /*
     * The largest machine in the game is 65 blocks and 9 distinct shapes:
     * 56 of them were a repeat of something already meshed, and meshing was
     * 356ms of the 375ms the whole rig cost.
     */
    const a = PRESETS.myriapod.build();
    const rig = new Rig(a);
    const geometries = new Set();
    let blockMeshes = 0;
    rig.root.traverse((o) => {
      if (!o.isMesh || o.userData.kind !== 'block') return;
      blockMeshes++;
      geometries.add(o.geometry);
    });
    expect(blockMeshes, 'no blocks found to check').toBeGreaterThan(20);
    expect(geometries.size, 'every block still meshed on its own')
      .toBeLessThan(blockMeshes / 2);
  });

  it('and still gives every block the right shape', () => {
    // Sharing is only safe because the key is the block's own encoding: two
    // blocks that encode differently must never come out the same object.
    const a = PRESETS.biped.build();
    const rig = new Rig(a);
    const byPart = new Map();
    rig.root.traverse((o) => {
      if (o.isMesh && o.userData.partId) byPart.set(o.userData.partId, o.geometry);
    });
    for (const [id, geo] of byPart) {
      const part = a.get(id);
      if (!part?.vox) continue;
      const own = armourGeometry(part.shape, part.size);
      expect(geo.attributes.position.count,
        `${id} got a geometry that is not its own shape`)
        .toBe(own.attributes.position.count);
    }
  });
});

describe('what the read-out is allowed to call speed', () => {
  function standing(id = 'biped') {
    const a = PRESETS[id].build();
    const rig = new Rig(a);
    const b = new ZMFBody(computeStats(a, rig), testWorld(), { rideHeight: 2 });
    b.reset(V(0, 2, 0));
    return b;
  }

  it('counts the ground it crosses, not the air it falls through', () => {
    const b = standing();
    b.reset(V(0, 400, 0));
    const input = new SyntheticInput();
    for (let n = 0; n < 60; n++) { b.update(input, 1 / 60); input.endFrame(); }
    // Straight down from four hundred metres: fast, and going nowhere.
    expect(b.speed, 'it really is falling').toBeGreaterThan(50);
    expect(b.planarSpeed, 'and not travelling at all').toBeLessThan(0.5);
  });

  it('is exactly nothing when the machine is standing still', () => {
    /*
     * The one that stays. A parked machine holds a permanent -0.0122 m/s
     * downward: gravity is applied after the ground constraint within a
     * step, so `speed` — the three-dimensional magnitude — is never once
     * zero for anything that asks.
     *
     * Nothing asks. Every threshold in the game reading `.speed` belongs to
     * something else (a projectile's, a landing's), and the two places it
     * WAS visible — the speedometer and the speed lines — read the
     * horizontal figure now. So the residue is left alone and this is what
     * holds the half that a player can see: exactly zero, not nearly.
     *
     * Correcting the residue itself means reordering the integrator, which
     * is a much larger change than a number nobody reads deserves.
     */
    for (const id of ['gnat', 'biped', 'colossus']) {
      const a = PRESETS[id].build();
      const rig = new Rig(a);
      const b = new ZMFBody(computeStats(a, rig), testWorld(), { rideHeight: 2 });
      b.reset(V(0, 2, 0));
      const input = new SyntheticInput();
      for (let n = 0; n < 900; n++) { b.update(input, 1 / 60); input.endFrame(); }
      expect(b.planarSpeed, `${id} drifts across the ground at rest`).toBe(0);
    }
  });

  it('agrees with the real thing when the machine is actually moving', () => {
    const b = standing();
    const input = new SyntheticInput();
    input.move.set(0, 0, 1);
    input.intensity = 1;
    for (let n = 0; n < 180; n++) { b.update(input, 1 / 60); input.endFrame(); }
    expect(b.planarSpeed).toBeGreaterThan(1);
    expect(Math.abs(b.planarSpeed - b.speed), 'on the flat these should agree')
      .toBeLessThan(0.5);
  });
});

describe('a frame time that cannot be integrated', () => {
  function driven() {
    const a = PRESETS.biped.build();
    const rig = new Rig(a);
    const b = new ZMFBody(computeStats(a, rig), testWorld(), { rideHeight: 2 });
    b.reset(V(0, 2, 0));
    const input = new SyntheticInput();
    input.move.set(0, 0, 1);
    input.intensity = 1;
    for (let n = 0; n < 60; n++) { b.update(input, 1 / 60); input.endFrame(); }
    return { b, input };
  }

  const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

  it('does not take the machine with it, for good', () => {
    /*
     * Everything downstream multiplies by dt and integrates, so one NaN put
     * a non-finite number into the position and every ordinary step after it
     * kept it there — measured: the machine never came back, whatever it was
     * handed next. The caller's `Math.min(delta, 0.25)` does nothing for NaN,
     * because every comparison with NaN is false, and nothing for a negative.
     */
    for (const dt of [0, -0.016, Number.NaN, Infinity, -Infinity, 1e6, 1e-9]) {
      const { b, input } = driven();
      b.update(input, dt);
      b.update(input, 1 / 60);
      expect(finite(b.position), `dt=${dt} left the position non-finite`).toBe(true);
      expect(finite(b.velocity), `dt=${dt} left the velocity non-finite`).toBe(true);
    }
  });

  it('and an enormous step advances by the clamp rather than by the step', () => {
    const { b, input } = driven();
    const was = b.position.clone();
    b.update(input, 1e6);
    expect(b.position.distanceTo(was), 'a million seconds moved a million metres')
      .toBeLessThan(50);
  });
});
