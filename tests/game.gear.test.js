import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Projectiles } from '../src/game/Weapons.js';
import { Gear, ILLS, WHEN, blow } from '../src/game/Gear.js';
import { Robot, SyntheticInput } from '../src/game/Robot.js';
import { PRESETS } from '../src/core/Assembly.js';
import { EQUIP, EQUIP_META, SYSTEM_TYPES } from '../src/core/constants.js';
import {
  LESS, MOD_LABEL, NO_MODS, PLATES, PLATE_GROUPS, WHEN_LABEL, addMods, holdMods, plateLines,
} from '../src/core/Plates.js';
import { DRIVES } from '../src/core/Drive.js';
import { SHINES } from '../src/core/Shine.js';
import { hashRobot } from '../src/net/StateHash.js';
import { testWorld, stripEquips } from './helpers/dom.js';

/*
 * The plates that are not guns. What each of them is worth is a row of
 * numbers, and what is held here is that every heading of a row does what it
 * says when it is on a machine, in a fight.
 */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DT = 1 / 60;

/** A machine with these on it and nothing else, standing at `z`. */
function fitted(types, { z = 0, world = testWorld(), side = 'a', up = 0 } = {}) {
  const a = stripEquips(PRESETS.biped.build());
  types.forEach((t, i) => a.addEquipOnFace(a.core.id, i % 6, t, { size: 0.5 }));
  const r = new Robot(a, world);
  r.body.reset(V(0, r.body.rideHeight + up, z));
  r.syncTransform();
  r.object3D.updateMatrixWorld(true);
  r.side = side;
  return r;
}
const pool = (world = testWorld()) => new Projectiles(new THREE.Scene(), world, { max: 64 });
/** Run one, holding whatever `keys` says. */
function run(r, seconds, keys = () => [], { p = pool(), targets = [], lock = null } = {}) {
  for (let i = 0; i < seconds * 60; i++) {
    const input = new SyntheticInput();
    for (const k of keys(i / 60, i)) {
      const way = { forward: 1, back: -1 }[k];
      if (way) { input.move.set(0, 0, way); input.intensity = 1; } else input.press(k);
    }
    r.update(input, DT);
    r.gear.act({ projectiles: p, targets, lockTarget: lock }, DT);
    p.update(DT, [r, ...targets]);
  }
  return p;
}

describe('a hundred plates', () => {
  it('there are, and every one is in a group that is shown', () => {
    expect(SYSTEM_TYPES).toHaveLength(100);
    expect(Object.keys(PLATES)).toHaveLength(94);
    const groups = PLATE_GROUPS.map((g) => g.id);
    for (const t of SYSTEM_TYPES) expect(groups, t).toContain(EQUIP_META[t].group);
    for (const g of groups) expect(SYSTEM_TYPES.filter((t) => EQUIP_META[t].group === g).length, g).toBeGreaterThan(5);
  });

  it('no two are called the same, or do the same', () => {
    const rows = Object.values(PLATES);
    for (const k of ['label', 'en', 'blurb']) expect(new Set(rows.map((m) => m[k])).size, k).toBe(rows.length);
    const does = rows.map((m) => JSON.stringify([m.gives, m.during, m.versus, m.shot, m.does, m.drives, m.shines]));
    expect(new Set(does).size).toBe(rows.length);
  });

  it('every heading of every row is one that something reads', () => {
    for (const [t, m] of Object.entries(PLATES)) {
      const mods = { ...m.gives, ...m.during?.[1] };
      for (const k of Object.keys(mods)) {
        expect(NO_MODS, `${t} ${k}`).toHaveProperty(k);
        expect(MOD_LABEL[k], `${t} ${k}`).toBeTruthy();
      }
      for (const w of [m.during?.[0], m.versus?.[0], m.shot?.[0]]) if (w) expect(WHEN_LABEL[w], `${t} ${w}`).toBeTruthy();
      if (m.drives) expect(DRIVES[m.drives], t).toBeTypeOf('function');
      if (m.shines) expect(SHINES[m.shines], t).toBeTruthy();
      expect(!!(m.gives || m.during || m.versus || m.shot || m.does || m.drives || m.shines), t).toBe(true);
    }
  });

  it('and none that helps is free', () => {
    /*
     * There are ten places on a machine that are not guns. Something that
     * only ever helped would be on every machine there is.
     */
    for (const [t, m] of Object.entries(PLATES)) {
      if (m.drives || m.shines) { expect(m.unique, t).toBe(false); continue; }
      expect(m.unique, t).toBe(true);
      const lines = plateLines(m);
      const paid = lines.some((l) => !l.good) || m.during || m.versus || m.shot || m.does || m.mass >= 0.4;
      expect(paid, t).toBeTruthy();
    }
    // Damage that is always there is always paid for by something.
    for (const [t, m] of Object.entries(PLATES)) {
      if (!(m.gives?.damage > 1)) continue;
      expect(plateLines(m).some((l) => !l.good), t).toBe(true);
    }
  });

  it('says whether each of its numbers is a good thing', () => {
    expect(plateLines(PLATES.rapid)).toEqual([
      { when: null, what: MOD_LABEL.rate, by: '+22%', good: true },
      { when: null, what: MOD_LABEL.damage, by: '−10%', good: false },
    ]);
    expect(plateLines(PLATES.reloader)[0]).toMatchObject({ by: '−25%', good: true });
    for (const k of LESS) expect(NO_MODS).toHaveProperty(k);
  });

  it('ten of them pulling one way stop somewhere', () => {
    const m = { ...NO_MODS };
    for (let i = 0; i < 10; i++) addMods(m, { damage: 1.2, hurt: 0.7 });
    holdMods(m);
    expect(m.damage).toBeLessThan(1.6);
    expect(m.hurt).toBeGreaterThan(0.45);
  });
});

describe('on a machine, one at a time', () => {
  for (const t of SYSTEM_TYPES) {
    it(`${t} is worn through a fight without anything coming apart`, () => {
      const world = testWorld();
      const me = fitted([t], { world });
      const foe = fitted([], { world, z: 14, side: 'b' });
      const p = pool(world);
      run(me, 2.5, (s) => [
        s < 1.6 ? 'forward' : 'back', s > 0.4 && s < 1.1 ? 'up' : null, s > 1.2 && s < 1.8 ? 'boost' : null,
      ].filter(Boolean), { p, targets: [foe], lock: foe });
      blow(me, foe, 30, me.position, { type: 'beam', range: 14, dir: V(0, 0, 1) });
      blow(foe, me, 30, foe.position, { type: 'beam', range: 8, dir: V(0, 0, -1) });
      me.gear.killed();
      run(me, 0.5, () => ['down'], { p, targets: [foe], lock: foe });
      for (const v of [me.hp, me.body.energy, ...me.position.toArray(), ...me.velocity.toArray(), foe.hp]) {
        expect(Number.isFinite(v)).toBe(true);
      }
      expect(me.alive).toBe(true);
      p.dispose?.();
    });
  }
});

describe('what the ones with a trick to them do', () => {
  it('a machine with none of it on is not changed by there being any', () => {
    const r = fitted([]);
    expect(r.gear.plain).toBe(true);
    expect(r.gear.numbers()).toBeNull();
    run(r, 0.2);
    expect(r.body.mods).toBe(NO_MODS);
    expect(r.gear.deals(r, 10, {})).toBe(10);
    expect(r.gear.takes(10, null, { type: 'beam' })).toBe(10);
  });

  it('armour is on the side it says it is', () => {
    const r = fitted([EQUIP.FRONTGUARD]);
    const from = (z) => r.gear.takes(100, null, { dir: V(0, 0, z), range: 30 });
    // Somebody in front is shooting backwards, from where this one stands.
    expect(from(-1)).toBeCloseTo(76, 5);
    expect(from(1)).toBeCloseTo(120, 5);
    expect(r.gear.takes(100, null, { dir: V(1, 0, 0), range: 30 })).toBeCloseTo(100, 5);
  });

  it('a coat is against light, and a blast plate against a blast', () => {
    const coat = fitted([EQUIP.BEAMCOAT]).gear;
    expect(coat.takes(100, null, { type: 'laser', range: 30 })).toBeCloseTo(72, 5);
    expect(coat.takes(100, null, { type: 'gatling', range: 30 })).toBeCloseTo(100, 5);
    const plate = fitted([EQUIP.BLASTGUARD]).gear;
    expect(plate.takes(100, null, { blast: true, range: 5 })).toBeCloseTo(55, 5);
    expect(plate.takes(100, null, { range: 5 })).toBeCloseTo(100, 5);
  });

  it('the first of it comes off a shell that is only there once', () => {
    const r = fitted([EQUIP.CRUST]);
    const all = r.gear.crustFull;
    expect(all).toBeCloseTo(r.maxHp * 0.16, 5);
    r.damage(all * 0.6);
    expect(r.hp).toBe(r.maxHp);
    r.damage(all);
    expect(r.maxHp - r.hp).toBeCloseTo(all * 0.6, 4);
    expect(r.gear.crust).toBe(0);
  });

  it('the last of it is got up from, once', () => {
    const r = fitted([EQUIP.PHOENIX]);
    r.damage(99999);
    expect(r.alive).toBe(true);
    expect(r.hp).toBeCloseTo(r.maxHp * 0.2, 4);
    r.damage(99999);
    expect(r.alive).toBe(false);
  });

  it('a barrier comes up when it has been left alone for long enough, and not before', () => {
    const r = fitted([EQUIP.AUTOBARRIER]);
    r.damage(1);
    run(r, 9);
    expect(r.shield).toBeFalsy();
    run(r, 1.5);
    expect(r.shield?.hp).toBe(45);
  });

  it('mends, when it has been left alone, and only so far', () => {
    const r = fitted([EQUIP.MENDER]);
    r.damage(r.maxHp * 0.8);
    const was = r.hp;
    run(r, 5);
    expect(r.hp).toBe(was);
    run(r, 5);
    expect(r.hp).toBeGreaterThan(was);
    r.hp = r.maxHp * 0.7;
    run(r, 2);
    expect(r.hp).toBeCloseTo(r.maxHp * 0.7, 5);
  });

  it('coming down hard is a blow to whoever is under it', () => {
    const world = testWorld();
    const me = fitted([EQUIP.STOMP], { world, up: 26 });
    const foe = fitted([], { world, z: 7, side: 'b' });
    run(me, 3, () => ['down'], { p: pool(world), targets: [foe] });
    expect(foe.hp).toBeLessThan(foe.maxHp);
    // And stepping off a kerb is not.
    const other = fitted([], { world, z: 7, side: 'b' });
    run(me, 1, () => [], { p: pool(world), targets: [other] });
    expect(other.hp).toBe(other.maxHp);
  });

  it('jumps again off nothing, once, until it has been down', () => {
    const r = fitted([EQUIP.DOUBLEJUMP]);
    const tap = (s) => (s < 0.12 || (s > 0.5 && s < 0.6) || (s > 0.8 && s < 0.9) ? ['up'] : []);
    expect(r.gear.hops).toBe(1);
    run(r, 0.95, tap);
    expect(r.gear.hops).toBe(0);
    run(r, 3);
    expect(r.gear.hops).toBe(1);
  });

  it('gives some of it back to whoever is close, and never to the one that gave it', () => {
    const world = testWorld();
    const a = fitted([EQUIP.THORNS], { world });
    const b = fitted([EQUIP.THORNS], { world, z: 5, side: 'b' });
    const p = pool(world);
    blow(b, a, 40, b.position, { type: 'blade', range: 3 });
    for (let i = 0; i < 5; i++) {
      a.gear.act({ projectiles: p, targets: [b] }, DT);
      b.gear.act({ projectiles: p, targets: [a] }, DT);
    }
    expect(b.maxHp - b.hp).toBeCloseTo(12, 3);
    expect(a.maxHp - a.hp).toBeCloseTo(40, 3);
  });

  it('is worth more on whoever each of them is for', () => {
    const world = testWorld();
    const near = fitted([], { world, z: 8, side: 'b' });
    const far = fitted([], { world, z: 70, side: 'b' });
    const worth = (t, foe, by = {}) => fitted([t], { world }).gear.deals(foe, 100, by);
    expect(worth(EQUIP.INFIGHTER, near)).toBeCloseTo(118, 4);
    expect(worth(EQUIP.INFIGHTER, far)).toBeCloseTo(92, 4);
    expect(worth(EQUIP.MARKSMAN, far)).toBeCloseTo(120, 4);
    // Everybody here faces +Z, so whoever is ahead has their back to it.
    expect(worth(EQUIP.BACKSTAB, near, { dir: V(0, 0, 1) })).toBeCloseTo(130, 4);
    expect(worth(EQUIP.BACKSTAB, near, { dir: V(0, 0, -1) })).toBeCloseTo(100, 4);
  });

  it('is worth more on the one shot it is about', () => {
    const slot = (ammo) => ({ ammo, meta: { ammo: 4 } });
    const last = fitted([EQUIP.LASTROUND]).gear;
    expect([4, 2, 1].map((n) => last.shot(slot(n)))).toEqual([1, 1, 1.5]);
    const first = fitted([EQUIP.OPENER]).gear;
    expect(first.shot(slot(4))).toBe(1.4);
    expect(first.shot(slot(3))).toBe(1);
    first.since.fire = WHEN.rested;
    expect(first.shot(slot(2))).toBe(1.4);
  });

  it('a blade is longer, for as long as that is on', () => {
    const a = stripEquips(PRESETS.biped.build());
    a.addEquipOnFace(a.core.id, 4, EQUIP.BLADE, { size: 0.7 });
    const b = stripEquips(PRESETS.biped.build());
    b.addEquipOnFace(b.core.id, 4, EQUIP.BLADE, { size: 0.7 });
    b.addEquipOnFace(b.core.id, 5, EQUIP.LONGEDGE, { size: 0.5 });
    const [x, y] = [a, b].map((doc) => {
      const r = new Robot(doc, testWorld());
      return r.weapons.swing.span(r.weapons.slots[0]);
    });
    expect(y / x).toBeCloseTo(1.28, 5);
  });
});

describe('what somebody else has done to it', () => {
  it('is slower while it is slowed, and only as long as that', () => {
    const go = (ill) => {
      const r = fitted([]);
      if (ill) r.gear.afflict('slow', 2, 0.42);
      run(r, 1.5, () => ['forward']);
      return r;
    };
    const [free, slowed] = [go(false), go(true)];
    expect(slowed.velocity.length()).toBeLessThan(free.velocity.length() * 0.7);
    run(slowed, 1.5, () => ['forward']);
    expect(slowed.gear.ailing).toBe(false);
    expect(slowed.velocity.length()).toBeGreaterThan(free.velocity.length() * 0.9);
  });

  it('burns, a bite at a time, and is put out', () => {
    const r = fitted([]);
    r.gear.afflict('burn', 2, 10, { type: 'flame' });
    run(r, 3);
    expect(r.maxHp - r.hp).toBeGreaterThan(12);
    expect(r.maxHp - r.hp).toBeLessThan(26);
    const left = r.hp;
    run(r, 1);
    expect(r.hp).toBe(left);
  });

  it('a mark is spent by the next thing, and not by what put it there', () => {
    const world = testWorld();
    const [me, foe] = [fitted([], { world }), fitted([], { world, z: 10, side: 'b' })];
    foe.gear.afflict('mark', 6, 0.5, { type: 'marker' });
    expect(blow(me, foe, 20, null, { type: 'marker' })).toBeCloseTo(20, 5);
    expect(blow(me, foe, 20, null, { type: 'beam' })).toBeCloseTo(30, 5);
    expect(blow(me, foe, 20, null, { type: 'beam' })).toBeCloseTo(20, 5);
  });

  it('has a word and a colour for each, and all of it is in the fingerprint', () => {
    for (const ill of Object.values(ILLS)) {
      expect(ill.label).toBeTruthy();
      expect(ill.en).toMatch(/^[A-Z0-9-]+$/);
      expect(ill.color).toBeGreaterThan(0);
    }
    const r = fitted([]);
    const was = hashRobot(r).value;
    expect(hashRobot(r).value).toBe(was);
    r.gear.afflict('jam', 1);
    expect(hashRobot(r).value).not.toBe(was);
    expect(new Gear(r).numbers()).toBeNull();
  });
});
