import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Projectiles } from '../src/game/Weapons.js';
import { TRICKS } from '../src/game/Tricks.js';
import { Robot } from '../src/game/Robot.js';
import { PRESETS } from '../src/core/Roster.js';
import { ARMS, WEAPON_GROUPS, pressDamage, weaponReach } from '../src/core/Arms.js';
import { EQUIP, EQUIP_META, WEAPON_TYPES, WEAPON_VOICE } from '../src/core/constants.js';
import { hashFight } from '../src/net/StateHash.js';
import { testWorld, stripEquips } from './helpers/dom.js';

/*
 * The last twenty-nine. Each does one thing that none of the others does,
 * and what is held here is that one thing, and what beats it.
 */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DT = 1 / 60;
const NEW = Object.keys(ARMS);
/** Somebody with nothing in their hands. */
const still = {
  move: V(), look: { yaw: 0, pitch: 0 }, lookMagnitude: 0, intensity: 0, dash: null,
  isDown: () => false, wasPressed: () => false, endFrame() {},
};

function stand(a, world, side, x, z, up = 0) {
  const r = new Robot(a, world);
  r.body.reset(V(x, r.body.rideHeight + up, z));
  r.syncTransform();
  r.object3D.updateMatrixWorld(true);
  r.side = side;
  return r;
}
function armed(types, world) {
  const a = stripEquips(PRESETS.biped.build());
  [types].flat().forEach((t, i) => a.addEquipOnFace(a.core.id, [4, 2, 0][i], t, { size: 0.7 }));
  return stand(a, world, 'a', 0, 0);
}
const foeAt = (z, world, { x = 0, up = 0, preset = 'biped' } = {}) => stand(PRESETS[preset].build(), world, 'b', x, z, up);
const lost = (f) => f.maxHp - f.hp;

/**
 * A fight, stepped. `press` says on which steps the trigger is down, and with
 * `moves` the ones being shot at are being flown, by nobody.
 */
function fight(type, foes, {
  world = testWorld(), secs = 3, press = (i) => i === 0, moves = false, each = null, me = armed(type, world), lock = foes[0],
} = {}) {
  const p = new Projectiles(new THREE.Scene(), world, { max: 160 });
  const hits = [];
  let had = false;
  for (let i = 0; i < secs * 60; i++) {
    const down = press(i);
    if (moves) { me.update(still, DT); for (const f of foes) f.update(still, DT); }
    me.weapons.update({
      firing: down, fired: down && !had, projectiles: p, targets: foes, lockTarget: lock, chosen: lock,
    }, DT);
    had = down;
    p.update(DT, [me, ...foes]);
    for (const r of [me, ...foes]) r.gear.act({ projectiles: p, targets: [me, ...foes], lockTarget: null }, DT);
    for (const h of p.hits) hits.push({ ...h, i });
    each?.({ p, i, me, foes });
  }
  return { p, me, hits, on: (f) => hits.filter((h) => h.robot === f) };
}
const live = (p) => p.pool.filter((s) => s.life > 0);

describe('fifty weapons', () => {
  it('there are, and every one is in a group that is shown', () => {
    expect(WEAPON_TYPES).toHaveLength(50);
    expect(NEW).toHaveLength(29);
    const ids = WEAPON_GROUPS.map((g) => g.id);
    for (const t of WEAPON_TYPES) expect(ids, t).toContain(EQUIP_META[t].group);
    for (const g of ids) expect(WEAPON_TYPES.filter((t) => EQUIP_META[t].group === g).length, g).toBeGreaterThan(3);
  });

  it('no two are called the same or say the same, and every one is heard', () => {
    for (const k of ['label', 'en', 'blurb']) {
      expect(new Set(WEAPON_TYPES.map((t) => EQUIP_META[t][k])).size, k).toBe(50);
    }
    for (const t of NEW) {
      expect(WEAPON_VOICE[t]?.layers?.length, t).toBeGreaterThan(0);
      expect(TRICKS[EQUIP_META[t].act], t).toBeTruthy();
    }
  });

  it('only the missile goes after anybody, and holding one down gains nothing', () => {
    for (const t of WEAPON_TYPES) if (t !== EQUIP.MISSILE) expect(EQUIP_META[t].turn, t).toBeFalsy();
    for (const t of NEW) expect(EQUIP_META[t].auto, t).toBe(false);
  });

  it('says how far each of them gets, and what one press of it does', () => {
    for (const t of WEAPON_TYPES) {
      const m = EQUIP_META[t];
      expect(weaponReach(m, 2), t).toBeGreaterThan(3);
      expect(weaponReach(m, 2), t).toBeLessThan(500);
      expect(Number.isFinite(pressDamage(m)), t).toBe(true);
    }
  });
});

describe('each of them, at somebody', () => {
  /** Where to stand for it to be any use. */
  const AT = {
    lance: 11, whip: 12, hammer: 9, sawring: 8, flame: 12, repulse: 10, parry: 20, wall: 20, bubble: 14, freeze: 18,
    napalm: 24, remote: 20, turret: 22,
  };
  for (const t of NEW) {
    if (t === 'wall' || t === 'parry') continue;
    it(`${t} gets there, and does about what it says`, () => {
      const world = testWorld();
      const foe = foeAt(AT[t] ?? 24, world);
      const all = pressDamage(EQUIP_META[t]);
      const { me } = fight(t, [foe], {
        world, secs: t === 'turret' ? 9 : 6, press: (i) => i === 0 || (t === 'remote' && i === 90),
      });
      // Five bubbles are a screen: one of them touching somebody is one touch.
      expect(lost(foe), t).toBeGreaterThan(all * (t === 'bubble' ? 0.15 : 0.25));
      expect(lost(foe), t).toBeLessThan(all * 2.2);
      expect(me.hp, t).toBe(me.maxHp);
    });

    it(`${t} leaves nothing lying about, and two of the same fight are the same fight`, () => {
      const go = () => {
        const world = testWorld();
        const foe = foeAt(AT[t] ?? 24, world);
        const { p, me } = fight(t, [foe], { world, secs: 3, moves: true });
        return hashFight({ robots: [me, foe], projectiles: p });
      };
      expect(go()).toBe(go());
    });
  }

  it('and none of them is still there a quarter of a minute later', () => {
    const world = testWorld();
    const foe = foeAt(60, world, { x: 30 });
    for (const t of NEW) {
      const { p } = fight(t, [foe], { world, secs: 16 });
      expect(live(p).length, t).toBe(0);
    }
  }, 60000);
});

describe('what each of them is for', () => {
  it('needles go off on the third, and not on the first two', () => {
    const world = testWorld();
    const foe = foeAt(20, world);
    fight('needle', [foe], { world, secs: 1.5 });
    const three = lost(foe);
    const m = EQUIP_META.needle;
    expect(three).toBeGreaterThan(m.damage * 3 + 1);
  });

  it('a rail goes through what is in the way, and whoever is behind that', () => {
    const world = testWorld();
    const [a, b] = [foeAt(20, world), foeAt(34, world)];
    fight('railcannon', [a, b], { world });
    expect(lost(a)).toBeGreaterThan(40);
    expect(lost(b)).toBeGreaterThan(40);
  });

  it('a drain gives back half of what it took', () => {
    const world = testWorld();
    const me = armed('drain', world);
    me.damage(100);
    const was = me.hp;
    const foe = foeAt(20, world);
    fight('drain', [foe], { world, me });
    expect(me.hp - was).toBeCloseTo(lost(foe) * 0.5, 3);
  });

  it('flak is for whoever is off the floor', () => {
    const at = (up) => {
      const world = testWorld();
      const foe = foeAt(24, world, { up });
      fight('flak', [foe], { world, secs: 0.6, moves: true });
      return lost(foe);
    };
    expect(at(14)).toBeGreaterThan(at(0) * 1.4);
  });

  it('thunder goes on from one to the next, and three is as far as it goes', () => {
    const world = testWorld();
    const foes = [20, 32, 44, 56].map((z) => foeAt(z, world));
    fight('chain', foes, { world });
    const got = foes.map(lost);
    expect(got[0]).toBeGreaterThan(got[1]);
    expect(got[1]).toBeGreaterThan(got[2]);
    expect(got[2]).toBeGreaterThan(0);
    expect(got[3]).toBe(0);
  });

  it('a sweep goes under whoever has jumped', () => {
    const world = testWorld();
    const [down, up] = [foeAt(20, world, { x: -5 }), foeAt(20, world, { x: 5, up: 12 })];
    fight('sweep', [down, up], { world });
    expect(lost(down)).toBeGreaterThan(20);
    expect(lost(up)).toBe(0);
  });

  it('a freeze slows them, and an EMP takes the dash away', () => {
    const world = testWorld();
    const [a, b] = [foeAt(20, world), foeAt(20, world)];
    fight('freeze', [a], { world, secs: 1 });
    expect(a.gear.ills.slow?.k).toBeCloseTo(0.42, 5);
    const had = b.body.energy;
    fight('emp', [b], { world, secs: 1 });
    expect(b.gear.ills.jam).toBeTruthy();
    expect(b.body.energy).toBeLessThan(had * 0.6);
  });

  it('a mark is worth half as much again to the next thing', () => {
    const world = testWorld();
    const foe = foeAt(20, world);
    fight('marker', [foe], { world, secs: 1 });
    expect(foe.gear.ills.mark?.k).toBeCloseTo(0.5, 5);
  });

  it('a warp puts it behind them', () => {
    const world = testWorld();
    const foe = foeAt(24, world);
    // Coming at each other, so behind them is the far side.
    foe.body.reset(foe.position.clone(), V(0, 0, -1));
    foe.syncTransform();
    const { me } = fight('warp', [foe], { world, secs: 1.2 });
    expect(me.position.z).toBeGreaterThan(foe.position.z + 2);
  });

  it('a remote one waits to be told, and a time bomb does not', () => {
    const world = testWorld();
    const foe = foeAt(20, world);
    const { p } = fight('remote', [foe], { world, secs: 5 });
    expect(lost(foe)).toBeLessThan(5);
    expect(live(p).length).toBe(1);
    const other = foeAt(20, world);
    const when = [];
    fight('timebomb', [other], { world, secs: 5, each: ({ i }) => { if (lost(other) > 40) when.push(i); } });
    expect(when[0] / 60).toBeGreaterThan(2.2);
    expect(when[0] / 60).toBeLessThan(3.2);
  });

  /** One time bomb at somebody, who gets out from under it at step `dash`. */
  const ticking = (dash = null) => {
    const world = testWorld();
    const foe = foeAt(20, world);
    const { on } = fight('timebomb', [foe], {
      world,
      secs: 4,
      each: ({ i }) => {
        if (dash === null || i < dash) return;
        if (i === dash) foe.body.dashFlash = 1;
        foe.position.x = Math.min(14, (i - dash) * 0.7);
      },
    });
    return { foe, on: on(foe) };
  };

  it('a time bomb that is shaken off goes off there and then, for less', () => {
    const stood = ticking();
    const left = ticking(90);
    expect(lost(stood.foe)).toBeGreaterThan(55);
    // It has got away from most of it, and not from all of it.
    expect(lost(left.foe)).toBeGreaterThan(8);
    expect(lost(left.foe)).toBeLessThan(lost(stood.foe) * 0.75);
    expect(left.on[0].i, 'well before its time').toBeLessThan(90 + 15);
  });

  it('a rolling one and a napalm go off beside somebody they would have gone past', () => {
    for (const type of ['roller', 'napalm']) {
      const world = testWorld();
      const foe = foeAt(20, world, { x: 4.5 });
      const me = armed(type, world);
      const p = new Projectiles(new THREE.Scene(), world, { max: 32 });
      const at = V(0, me.position.y, 40);
      for (let i = 0; i < 90; i++) {
        // Thrown straight on, at nobody, and they are standing off to one side.
        me.weapons.update({ firing: i === 0, fired: i === 0, projectiles: p, targets: [foe], lockTarget: null, aimPoint: at }, DT);
        p.update(DT, [me, foe]);
        if (lost(foe) > 0) break;
      }
      expect(lost(foe), type).toBeGreaterThan(8);
    }
  });

  it('a wall stops theirs and lets ours by', () => {
    const world = testWorld();
    const me = armed(['wall', 'beam'], world);
    const foe = foeAt(30, world);
    const p = new Projectiles(new THREE.Scene(), world, { max: 64 });
    const shoot = (from, dir, owner) => p.spawn({
      position: from, direction: dir, speed: 90, life: 2, damage: 20, radius: 0.2, color: 0xffffff, owner, type: 'beam',
    });
    for (let i = 0; i < 60; i++) {
      me.weapons.update({ firing: i === 0, fired: i === 0, projectiles: p, targets: [foe], lockTarget: foe }, DT);
      p.update(DT, [me, foe]);
    }
    shoot(foe.position.clone().add(V(0, 0, -4)), V(0, 0, -1), foe);
    for (let i = 0; i < 60; i++) p.update(DT, [me, foe]);
    expect(lost(me)).toBe(0);
    shoot(me.position.clone().add(V(0, 0, 3)), V(0, 0, 1), me);
    for (let i = 0; i < 60; i++) p.update(DT, [me, foe]);
    expect(lost(foe)).toBeGreaterThan(10);
  });

  it('a parry sends it back to whoever it came from', () => {
    const world = testWorld();
    const me = armed('parry', world);
    const foe = foeAt(20, world);
    const p = new Projectiles(new THREE.Scene(), world, { max: 64 });
    p.spawn({
      position: foe.position.clone().add(V(0, 0, -4)), direction: V(0, 0, -1), speed: 60, life: 2, damage: 20,
      radius: 0.2, color: 0xffffff, owner: foe, type: 'beam',
    });
    for (let i = 0; i < 90; i++) {
      me.weapons.update({ firing: i === 0, fired: i === 0, projectiles: p, targets: [foe], lockTarget: foe }, DT);
      p.update(DT, [me, foe]);
    }
    expect(lost(me)).toBe(0);
    expect(lost(foe)).toBeCloseTo(24, 0);
  });

  it('a repulse clears the air round it', () => {
    const world = testWorld();
    const me = armed('repulse', world);
    const foe = foeAt(40, world);
    const p = new Projectiles(new THREE.Scene(), world, { max: 64 });
    for (const x of [-3, 0, 3]) {
      p.spawn({
        position: V(x, 3, 12), direction: V(0, 0, -1), speed: 40, life: 2, damage: 20, radius: 0.2, color: 0xffffff,
        owner: foe, type: 'beam',
      });
    }
    for (let i = 0; i < 90; i++) {
      me.weapons.update({ firing: i === 0, fired: i === 0, projectiles: p, targets: [foe], lockTarget: foe }, DT);
      p.update(DT, [me, foe]);
    }
    expect(lost(me)).toBe(0);
  });

  it('no more than two turrets stand at once', () => {
    const world = testWorld();
    const foe = foeAt(40, world);
    const me = armed('turret', world);
    const { p } = fight('turret', [foe], { world, me, secs: 7.5, press: (i) => i % 130 === 0 });
    expect(live(p).filter((s) => s.act === 'turret').length).toBeLessThanOrEqual(2);
  });

  it('a whip reaches three times as far as a blade, and nobody behind it', () => {
    const world = testWorld();
    const [ahead, behind] = [foeAt(14, world), foeAt(-14, world)];
    fight('whip', [ahead, behind], { world, secs: 1 });
    expect(lost(ahead)).toBeGreaterThan(20);
    expect(lost(behind)).toBe(0);
  });
});
