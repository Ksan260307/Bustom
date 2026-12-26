import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/World.js';
import { Projectiles, sameSide } from '../src/game/Weapons.js';
import { Robot } from '../src/game/Robot.js';
import { PRESETS } from '../src/core/Assembly.js';
import { EQUIP } from '../src/core/constants.js';
import { testWorld, stripEquips } from './helpers/dom.js';

// ============================================================
//  Who can hurt whom, and what stops it.
//
//  Rounds had both answers right and nothing else did. A blade, a beam and
//  a raised barrier were written later, each with its own loop over the
//  targets, and each one was missing the same two lines — so an opponent
//  swinging at the player cut down whoever was standing next to them, and
//  a beam went through every pillar in the arena.
// ============================================================

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const STEP = 1 / 60;

function machine(world, plate, opts, at = V(0, 4.5, 0)) {
  const a = stripEquips(PRESETS.biped.build());
  if (plate) a.addEquipOnFace(a.core.id, 4, plate, { size: 0.7 });
  const r = new Robot(a, world, opts);
  r.body.reset(at);
  r.syncTransform();
  return r;
}

describe('which side a machine is on', () => {
  const world = testWorld();

  it('follows the screen it is on, against the computer', () => {
    const me = machine(world, null, { isPlayer: true });
    const a = machine(world, null, {});
    const b = machine(world, null, {});
    expect(sameSide(a, b), 'the opposition is one side').toBe(true);
    expect(sameSide(me, a)).toBe(false);
  });

  it('is the seat, between people, and the same on every screen', () => {
    // Three of the four are "not the player" on anybody's computer, and a
    // different three on each. Asked that way, seats 1 and 2 could not hurt
    // each other on seat 0's screen, and could on their own.
    for (const local of [0, 1, 2, 3]) {
      const seats = [0, 1, 2, 3].map((i) => machine(world, null, {
        isPlayer: i === local, side: i,
      }));
      for (const x of seats) {
        for (const y of seats) expect(sameSide(x, y)).toBe(x === y);
      }
    }
  });

  it('anything that does not say is fair game', () => {
    const me = machine(world, null, { isPlayer: true });
    expect(sameSide(me, { alive: true })).toBe(false);
    expect(sameSide(null, me)).toBe(false);
  });
});

describe('a weapon with no rounds in it', () => {
  const world = testWorld();
  /** Two seconds of holding the trigger down next to `other`. */
  const holdNextTo = (plate, mine, theirs, setup = () => {}) => {
    const r = machine(world, plate, mine);
    const other = machine(world, null, theirs, V(0, 4.5, 1.5));
    const hp = other.hp;
    setup(r);
    const projectiles = new Projectiles(new THREE.Scene(), world, { max: 8 });
    for (let i = 0; i < 30; i++) {
      r.weapons.update({
        firing: true, projectiles, targets: [other], aimPoint: other.position.clone(),
      }, STEP);
    }
    return { dealt: hp - other.hp, other };
  };

  for (const plate of [EQUIP.BLADE, EQUIP.LASER, EQUIP.SHIELD]) {
    it(`${plate}: hurts the other side and leaves its own alone`, () => {
      expect(holdNextTo(plate, {}, { isPlayer: true }).dealt).toBeGreaterThan(0);
      expect(holdNextTo(plate, {}, {}).dealt).toBe(0);
    });

    it(`${plate}: is worth what the machine holding it is worth`, () => {
      // Difficulty is a scale on the opposition, and it reached the guns
      // only. On the easiest setting a blade was as bad as on the hardest.
      const full = holdNextTo(plate, {}, { isPlayer: true }).dealt;
      const half = holdNextTo(plate, {}, { isPlayer: true }, (r) => r.setDamageScale(0.5)).dealt;
      expect(half / full).toBeCloseTo(0.5, 1);
    });

    it(`${plate}: says what it was, to whoever asks what killed them`, () => {
      const { other } = holdNextTo(plate, {}, { isPlayer: true });
      expect([...other.hurtLog.keys()]).toEqual([plate]);
    });
  }
});

describe('a beam and a wall', () => {
  let world;
  beforeEach(() => { world = new World(new THREE.Scene()); });

  /** A beam fired along +Z at a pillar, with somebody hiding behind it. */
  const scene = () => {
    // The widest pillar there is, so the line is certain to cross it.
    const pillar = [...world.pillars].sort((a, b) => {
      const w = (p) => p.box.max.x - p.box.min.x;
      return w(b) - w(a);
    })[0];
    const c = pillar.box.getCenter(V());
    const y = Math.min(c.y, 4);
    const r = machine(world, EQUIP.LASER, { isPlayer: true }, V(c.x, y, pillar.box.min.z - 8));
    const hiding = machine(world, null, {}, V(c.x, y, pillar.box.max.z + 5));
    const projectiles = new Projectiles(new THREE.Scene(), world, { max: 8 });
    const fire = (n) => {
      for (let i = 0; i < n; i++) {
        r.weapons.update({
          firing: true, projectiles, targets: [hiding], aimPoint: hiding.position.clone(),
        }, STEP);
      }
    };
    return { pillar, r, hiding, projectiles, fire };
  };

  it('stops at it, and the wall pays', () => {
    const { pillar, hiding, fire } = scene();
    const hp = hiding.hp;
    // A quarter of a second of that is it gathering.
    fire(34);
    expect(hiding.hp, 'standing behind a tower is cover').toBe(hp);
    expect(pillar.hp, 'which wears out').toBeLessThan(pillar.maxHp);
  });

  it('and gets through once it has come down', () => {
    const { pillar, hiding, projectiles, fire } = scene();
    pillar.hp = 1;
    fire(22);
    expect(projectiles.broken, 'and it is known to have fallen').toContain(pillar);
    const hp = hiding.hp;
    fire(8);
    expect(hiding.hp).toBeLessThan(hp);
  });

  it('a round that brings one down says so too', () => {
    const pillar = world.pillars[0];
    pillar.hp = 1;
    const at = pillar.box.getCenter(V());
    const p = new Projectiles(new THREE.Scene(), world, { max: 8 });
    p.spawn({
      position: at.clone().add(V(0, 0, -6)), direction: V(0, 0, 1),
      speed: 60, life: 3, damage: 9, owner: null,
    });
    for (let i = 0; i < 30; i++) p.update(STEP, []);
    expect(p.broken).toEqual([pillar]);
    p.clear();
    expect(p.broken).toEqual([]);
  });
});
