import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Projectiles } from '../src/game/Weapons.js';
import { ACTS } from '../src/game/Rounds.js';
import { ARMS } from '../src/core/Arms.js';
import { Robot, SimpleAI } from '../src/game/Robot.js';
import { PRESETS } from '../src/core/Assembly.js';
import { EQUIP, EQUIP_META, WEAPON_TYPES, STAGGER } from '../src/core/constants.js';
import { hashProjectiles } from '../src/net/StateHash.js';
import { testWorld, stripEquips } from './helpers/dom.js';

/*
 * What the second ten do, each of them the one thing that no other weapon
 * does, and the one thing that beats it.
 */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DT = 1 / 60;
/** Nobody touching anything. */
const idle = {
  move: V(), look: { yaw: 0, pitch: 0 }, lookMagnitude: 0, intensity: 0, dash: null,
  isDown: () => false, wasPressed: () => false, endFrame() {},
};
const TEN = WEAPON_TYPES.filter((t) => EQUIP_META[t].act && !ARMS[t]);
const M = EQUIP_META;

function put(r, x, z, up = 0) {
  r.body.reset(V(x, r.body.rideHeight + up, z));
  r.syncTransform();
  r.object3D.updateMatrixWorld(true);
  return r;
}
function armed(type, { world = testWorld(), preset = 'biped' } = {}) {
  const a = stripEquips(PRESETS[preset].build());
  a.addEquipOnFace(a.core.id, 4, type, { size: 0.7 });
  const r = put(new Robot(a, world), 0, 0);
  r.side = 'a';
  return r;
}
function foeAt(z, { world = testWorld(), preset = 'biped', x = 0, up = 0 } = {}) {
  const f = put(new Robot(PRESETS[preset].build(), world), x, z, up);
  f.side = 'b';
  return f;
}
const lost = (f) => f.maxHp - f.hp;

/** A fight with nobody steering it: `hold` steps of trigger, then the rest. */
function fight(type, foes, { world = testWorld(), hold = 1, secs = 3, each = null, me = armed(type, { world }), lock = foes[0] } = {}) {
  const p = new Projectiles(new THREE.Scene(), world, { max: 128 });
  const hits = [];
  for (let i = 0; i < secs * 60; i++) {
    me.weapons.update({ firing: i < hold, projectiles: p, targets: foes, lockTarget: lock }, DT);
    p.update(DT, [me, ...foes]);
    for (const h of p.hits) hits.push({ ...h, i });
    each?.(p, i, me);
  }
  return { p, me, hits, on: (f) => hits.filter((h) => h.robot === f) };
}
const live = (p) => p.pool.filter((s) => s.life > 0);

describe('the second ten', () => {
  it('are ten, and every one has something of its own to do', () => {
    expect(TEN).toHaveLength(10);
    for (const t of TEN) {
      expect(ACTS[M[t].act], t).toBeTruthy();
      expect(M[t][M[t].act], `${t} has its numbers`).toBeTruthy();
    }
  });

  it('none of them goes after anybody', () => {
    /*
     * The disc comes back to whoever threw it, and a wire has somebody on the
     * end of it already. Nothing else changes its mind: two fights in which
     * whoever it is for goes opposite ways are the same fight as far as the
     * round is concerned.
     */
    for (const t of TEN) {
      const flown = [-30, 30].map((vx) => {
        const foe = foeAt(40);
        const at = [];
        fight(t, [foe], {
          hold: 2, secs: 0.45,
          each: (p, i) => {
            if (i > 14) foe.position.x += vx * DT;
            for (const s of live(p)) at.push(s.velocity.x.toFixed(6), s.velocity.z.toFixed(6));
          },
        });
        return at.join();
      });
      expect(flown[0], t).toBe(flown[1]);
    }
  });

  it('is the same fight twice, to the last bit', () => {
    for (const t of TEN) {
      const once = () => {
        const foe = foeAt(18);
        const out = [];
        fight(t, [foe], { hold: 70, secs: 2.5, each: (p) => out.push(hashProjectiles(p).value) });
        return out.join() + foe.hp;
      };
      expect(once(), t).toBe(once());
    }
  });

  it('and one that has only waited is not the same as one that has not', () => {
    const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 2 });
    const s = p.spawn({ position: V(0, 1, 0), direction: V(0, 0, 1), speed: 5, life: 9, act: 'mine', spec: M.mine.mine });
    const was = hashProjectiles(p).value;
    s.stage = 1;
    expect(hashProjectiles(p).value).not.toBe(was);
  });

  it('a slot used again is not still a mine', () => {
    const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 1 });
    p.spawn({ position: V(0, 1, 0), direction: V(0, 0, 1), speed: 5, act: 'mine', spec: M.mine.mine });
    const s = p.spawn({ position: V(0, 5, 0), direction: V(0, 0, 1), speed: 50 });
    expect([s.act, s.does, s.spec, s.stage, s.met.length]).toEqual([null, null, null, 0, 0]);
  });

  it('all of them can be drawn, and drawing them changes nothing', () => {
    for (const t of TEN) {
      const run = (shown) => {
        const foe = foeAt(18);
        const out = [];
        let most = 0;
        fight(t, [foe], {
          hold: 70, secs: 2.5,
          each: (p) => {
            if (shown) { p.draw(); most = Math.max(most, p.strokes.count + p.signs.count); }
            out.push(hashProjectiles(p).value);
          },
        });
        return { at: out.join() + foe.hp, most };
      };
      const [a, b] = [run(true), run(false)];
      expect(a.at, t).toBe(b.at);
      expect(a.most, `${t} is there to be seen`).toBeGreaterThan(0);
    }
  });
});

describe('a charge', () => {
  const whole = Math.ceil(M.charge.charge.seconds * 60) + 2;

  it('does not go off for as long as it is held', () => {
    const foe = foeAt(20);
    const { me } = fight(EQUIP.CHARGE, [foe], { hold: 400, secs: 6 });
    expect(me.weapons.shotsFired).toBe(0);
    expect(me.weapons.readout()[0].gauge, 'and the read-out says it is ready').toBe(1);
  });

  it('goes off when it is let go of, and is worth what was gathered', () => {
    const [tap, half, all] = [2, whole / 2, whole].map((hold) => {
      const foe = foeAt(20);
      fight(EQUIP.CHARGE, [foe], { hold });
      return lost(foe);
    });
    expect(tap).toBeGreaterThan(0);
    expect(tap).toBeLessThan(M.charge.damage * 0.25);
    expect(half).toBeLessThan(all * 0.6);
    expect(all).toBeCloseTo(M.charge.damage, 5);
  });

  it('a whole one carries on into whoever is behind, and half of one does not', () => {
    const through = (hold) => {
      const row = [foeAt(16), foeAt(30)];
      fight(EQUIP.CHARGE, row, { hold });
      return row.map((f) => lost(f) > 0);
    };
    expect(through(whole)).toEqual([true, true]);
    expect(through(Math.round(whole / 2))).toEqual([true, false]);
  });

  it('is lost by being rocked', () => {
    const foe = foeAt(20);
    const { me } = fight(EQUIP.CHARGE, [foe], {
      hold: whole, each: (_, i, r) => { if (i === 40) r.body.stagger = STAGGER.fireBlock + 0.5; },
    });
    expect(lost(foe)).toBeLessThan(M.charge.damage * 0.5);
    expect(me.weapons.slots[0].pull).toBe(0);
  });
});

describe('a stake', () => {
  it('goes in first, and reaches further for it', () => {
    const foe = foeAt(13);
    const { me, on } = fight(EQUIP.PILE, [foe], { each: (_, i, r) => r.update(idle, DT) });
    expect(on(foe), 'once').toHaveLength(1);
    expect(lost(foe)).toBeCloseTo(M.pile.damage, 5);
    expect(me.position.z, 'and that is where it is now').toBeGreaterThan(2);
  });

  it('and is no use across a room', () => {
    const foe = foeAt(30);
    fight(EQUIP.PILE, [foe], { each: (_, i, r) => r.update(idle, DT) });
    expect(lost(foe)).toBe(0);
  });

  it('is the heaviest thing there is to stand in front of', () => {
    const most = Math.max(...WEAPON_TYPES.filter((t) => t !== EQUIP.PILE && !M[t].rangeGain)
      .map((t) => (M[t].damage ?? 0) * (M[t].shots ?? 1)));
    expect(M.pile.damage).toBeGreaterThan(most);
  });
});

describe('a wave', () => {
  it('goes through everybody standing in its way, once each', () => {
    const row = [foeAt(14), foeAt(26, { x: 3 }), foeAt(38, { x: -3 })];
    const { on } = fight(EQUIP.WAVE, row);
    for (const f of row) expect(on(f)).toHaveLength(1);
  });

  it('and under anybody who is not standing', () => {
    const foe = foeAt(20, { up: M.wave.wave.high + 1 });
    fight(EQUIP.WAVE, [foe]);
    expect(lost(foe)).toBe(0);
  });

  it('comes down to the floor from wherever it was fired', () => {
    const me = armed(EQUIP.WAVE);
    put(me, 0, 0, 14);
    const foe = foeAt(36);
    fight(EQUIP.WAVE, [foe], { me });
    expect(lost(foe)).toBeCloseTo(M.wave.damage, 5);
  });

  it('stops at a wall', () => {
    const world = testWorld([new THREE.Box3(V(-20, 0, 12), V(20, 9, 15))]);
    world.blocksAt = (p) => world.colliders.some((b) => b.containsPoint(p));
    const foe = foeAt(26, { world });
    fight(EQUIP.WAVE, [foe], { world });
    expect(lost(foe)).toBe(0);
  });
});

describe('a mine', () => {
  const at = (z = 18) => foeAt(z);
  const lay = (each, secs = 4) => fight(EQUIP.MINE, [at(60)], { each, secs });

  it('lies where it fell until somebody comes', () => {
    let where = null;
    const { p } = lay((q) => { const s = live(q)[0]; if (s?.stage === 1) where = s.mesh.position.clone(); });
    const [s] = live(p);
    expect(s?.stage).toBe(1);
    expect(s.velocity.length()).toBe(0);
    expect(s.mesh.position.distanceTo(where)).toBe(0);
    const walker = foeAt(where.z + 3);
    p.update(DT, [walker]);
    expect(live(p), 'and is gone').toHaveLength(0);
    expect(lost(walker)).toBeGreaterThan(M.mine.damage * 0.5);
  });

  it('is not live the moment it lands', () => {
    const me = armed(EQUIP.MINE);
    const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 8 });
    p.spawn({
      position: V(0, 0.3, 20), direction: V(0, -1, 0), speed: 20, life: 9, damage: 40, act: 'mine', spec: M.mine.mine,
      blast: M.mine.blast, gravity: 32, owner: me,
    });
    const foe = foeAt(23.5, { up: 1 });
    p.update(DT, [foe]);
    for (let i = 0; i < 10; i++) p.update(DT, [foe]);
    expect(live(p)).toHaveLength(1);
    for (let i = 0; i < 40; i++) p.update(DT, [foe]);
    expect(live(p)).toHaveLength(0);
  });

  it('does not mind its own side walking over it', () => {
    const { p, me } = lay();
    const [s] = live(p);
    put(me, s.mesh.position.x, s.mesh.position.z);
    for (let i = 0; i < 60; i++) p.update(DT, [me]);
    expect(live(p)).toHaveLength(1);
  });

  it('makes room for the next, so there are never more than so many', () => {
    const far = at(70);
    let most = 0;
    fight(EQUIP.MINE, [far], {
      secs: 13, each: (p, i, me) => {
        most = Math.max(most, live(p).filter((s) => s.stage > 0).length);
        me.weapons.update({ firing: i % 2 === 0, projectiles: p, targets: [far], lockTarget: far }, DT);
      },
    });
    expect(most).toBe(M.mine.mine.most);
  });

  it('sticks to a wall, and falls off when there is no wall', () => {
    const wall = new THREE.Box3(V(-20, 0, 8), V(20, 30, 11));
    const world = testWorld([wall]);
    world.blocksAt = (p) => world.colliders.some((b) => b.containsPoint(p));
    const p = new Projectiles(new THREE.Scene(), world, { max: 4 });
    const s = p.spawn({
      position: V(0, 10, 0), direction: V(0, 0, 1), speed: 27, life: 14, act: 'mine', spec: M.mine.mine,
      gravity: 32, blast: M.mine.blast,
    });
    for (let i = 0; i < 40; i++) p.update(DT, []);
    expect(s.stage).toBe(2);
    expect(s.on.z, 'facing back the way it came').toBe(-1);
    const { y } = s.mesh.position;
    expect(y).toBeGreaterThan(5);
    world.colliders.length = 0;
    for (let i = 0; i < 90; i++) p.update(DT, []);
    expect(s.mesh.position.y).toBeLessThan(0.2);
    expect(s.stage).toBe(1);
  });
});

describe('a disc', () => {
  it('hits on the way out and again on the way back', () => {
    const foe = foeAt(20);
    const { on } = fight(EQUIP.CHAKRAM, [foe]);
    expect(on(foe)).toHaveLength(2);
    expect(on(foe)[1].dir.z, 'coming the other way').toBeLessThan(0);
  });

  it('caught, it can be thrown again there and then', () => {
    const foe = foeAt(20);
    let least = 9;
    const { me } = fight(EQUIP.CHAKRAM, [foe], { each: (_, i, r) => { least = Math.min(least, r.weapons.slots[0].ammo); } });
    expect(least).toBe(M.chakram.ammo - 1);
    expect(me.weapons.slots[0].ammo).toBe(M.chakram.ammo);
  });

  it('comes back to where they are and not to where they were', () => {
    const foe = foeAt(60);
    const { me } = fight(EQUIP.CHAKRAM, [foe], { each: (_, i, r) => { r.position.x -= 14 * DT; } });
    expect(me.weapons.slots[0].ammo).toBe(M.chakram.ammo);
  });

  it('comes back early off a wall, and nobody dead catches one', () => {
    const world = testWorld([new THREE.Box3(V(-20, 0, 12), V(20, 30, 15))]);
    world.blocksAt = (p) => world.colliders.some((b) => b.containsPoint(p));
    const { p } = fight(EQUIP.CHAKRAM, [foeAt(40, { world })], { world, secs: 1.2 });
    expect(live(p)).toHaveLength(0);
    const open = fight(EQUIP.CHAKRAM, [foeAt(40)], { secs: 1.2, each: (q, i, r) => { if (i === 60) r.alive = false; } });
    expect(live(open.p)).toHaveLength(0);
  });
});

describe('a ricochet', () => {
  const throwAt = (world, dir, secs = 2, from = V(0, 5, 0)) => {
    const p = new Projectiles(new THREE.Scene(), world, { max: 4 });
    const s = p.spawn({
      position: from, direction: dir, speed: 74, life: 14, damage: 10, act: 'bouncer', spec: M.bouncer.bouncer,
    });
    const seen = [];
    for (let i = 0; i < secs * 60 && s.life > 0; i++) {
      p.update(DT, []);
      if (s.life > 0) seen.push({ stage: s.stage, v: s.velocity.clone(), at: s.mesh.position.clone(), damage: s.damage });
    }
    return seen;
  };

  it('comes up off the floor as steeply as it went down, and harder', () => {
    const seen = throwAt(testWorld(), V(0, -1, 2).normalize());
    const [before, after] = [seen[0], seen.find((s) => s.stage === 1)];
    expect(after.v.y).toBeCloseTo(-before.v.y, 6);
    expect(after.v.z).toBeCloseTo(before.v.z, 6);
    expect(after.damage).toBeCloseTo(before.damage * M.bouncer.bouncer.gains, 6);
  });

  it('comes back off a wall it is thrown at', () => {
    const world = testWorld([new THREE.Box3(V(-20, 0, 12), V(20, 30, 15))]);
    world.blocksAt = (p) => world.colliders.some((b) => b.containsPoint(p));
    const seen = throwAt(world, V(0.3, 0, 1).normalize(), 0.5);
    const after = seen.find((s) => s.stage === 1);
    expect(after.v.z).toBeLessThan(0);
    expect(after.v.x, 'and still going the same way along it').toBeGreaterThan(0);
  });

  it('comes back off the edge of the place, and stops in the end', () => {
    const seen = throwAt(testWorld(), V(1, 0, 0.2).normalize(), 13);
    expect(Math.max(...seen.map((s) => s.stage))).toBe(M.bouncer.bouncer.times);
    expect(Math.max(...seen.map((s) => Math.hypot(s.at.x, s.at.z)))).toBeLessThan(120 + 10);
  });
});

describe('a cluster', () => {
  it('opens over them and comes down round them', () => {
    const foe = foeAt(30);
    let opened = null;
    let most = 0;
    fight(EQUIP.CLUSTER, [foe], {
      each: (p) => {
        const up = live(p);
        if (up.length > 1) opened ??= up.map((s) => s.mesh.position.clone());
        most = Math.max(most, up.length);
      },
    });
    expect(most).toBe(M.cluster.cluster.count);
    expect(opened[0].y, 'above their heads').toBeGreaterThan(foe.position.y + 4);
    expect(Math.hypot(opened[0].x - foe.position.x, opened[0].z - foe.position.z)).toBeLessThan(3);
    expect(lost(foe)).toBeGreaterThan(40);
  });

  it('can be walked out from under', () => {
    const foe = foeAt(30);
    fight(EQUIP.CLUSTER, [foe], { each: (_, i) => { if (i > 4) foe.position.x += 18 * DT; } });
    expect(lost(foe)).toBeLessThan(30);
  });
});

describe('a vortex', () => {
  /** Machines that really are moved by what is done to them. */
  const pulled = (vx, secs = 2.6) => {
    const foe = foeAt(20);
    let open = null;
    let nearest = Infinity;
    const start = foe.position.clone();
    fight(EQUIP.VORTEX, [foe], {
      secs, each: (p, i) => {
        const s = live(p).find((x) => x.act === 'vortex' && x.stage === 1);
        if (s) { open ??= s.mesh.position.clone(); nearest = Math.min(nearest, foe.position.distanceTo(open)); }
        if (vx && i > 40) foe.body.inertia.velocity.x = vx;
        foe.update(idle, DT);
      },
    });
    return { foe, open, nearest, start };
  };

  it('opens beside them, drags them in and then shuts on them', () => {
    const { foe, open, nearest, start } = pulled(0);
    expect(open, 'it opened').toBeTruthy();
    expect(nearest, 'nearer than they were').toBeLessThan(start.distanceTo(open) - 2);
    expect(lost(foe)).toBeGreaterThan(M.vortex.damage * 0.5);
  });

  it('and is got out of by leaving fast', () => {
    expect(lost(pulled(45).foe)).toBeLessThan(M.vortex.damage * 0.25);
  });
});

describe('a hook', () => {
  const reeled = (mine, theirs, each = null) => {
    const me = armed(EQUIP.ANCHOR, { preset: mine });
    const foe = foeAt(34, { preset: theirs });
    fight(EQUIP.ANCHOR, [foe], {
      me, secs: 1.2, each: (p, i) => { each?.(foe, i); me.update(idle, DT); foe.update(idle, DT); },
    });
    return { mine: me.position.z, theirs: 34 - foe.position.z };
  };

  it('brings somebody lighter over, and takes you to somebody heavier', () => {
    const big = reeled('titan', 'gnat');
    expect(big.theirs).toBeGreaterThan(big.mine * 2);
    expect(big.theirs).toBeGreaterThan(8);
    const small = reeled('gnat', 'titan');
    expect(small.mine).toBeGreaterThan(small.theirs * 2);
    expect(small.mine).toBeGreaterThan(8);
  });

  it('a dash gets off it', () => {
    const held = reeled('biped', 'biped');
    const loose = reeled('biped', 'biped', (foe, i) => { if (i === 30) foe.body.dashFlash = 1; });
    expect(loose.theirs + loose.mine).toBeLessThan((held.theirs + held.mine) * 0.8);
  });
});

describe('from above', () => {
  const at = (each, world = testWorld()) => {
    const foe = foeAt(40, { world });
    const out = fight(EQUIP.ORBITAL, [foe], { world, each: (p, i) => each?.(foe, i, p) });
    return { foe, ...out };
  };

  it('comes down when it said it would, on somebody standing there', () => {
    const { foe, on } = at();
    expect(on(foe)).toHaveLength(1);
    expect(on(foe)[0].i / 60).toBeCloseTo(M.orbital.orbital.delay, 1);
  });

  it('finds somebody who carries on, and not somebody who changes their mind', () => {
    const walk = (turn) => {
      const foe = foeAt(40);
      foe.velocity.set(13, 0, 0);
      fight(EQUIP.ORBITAL, [foe], { each: (_, i) => { foe.position.x += (turn && i > 12 ? -13 : 13) * DT; } });
      return lost(foe);
    };
    expect(walk(false)).toBeCloseTo(M.orbital.damage, 5);
    expect(walk(true)).toBe(0);
  });

  it('does not care what is in the way', () => {
    const world = testWorld([new THREE.Box3(V(-20, 0, 12), V(20, 30, 15))]);
    world.blocksAt = (p) => world.colliders.some((b) => b.containsPoint(p));
    expect(lost(at(null, world).foe)).toBeCloseTo(M.orbital.damage, 5);
  });
});

describe('an opponent', () => {
  const dice = () => ({ unit: () => 0.5, sign: () => 1, signed: () => 0, range: (a, b) => (a + b) / 2 });
  const meets = (round) => {
    const me = armed(EQUIP.BEAM);
    const foe = foeAt(30);
    const ai = new SimpleAI(foe, { range: 30 });
    ai.random = dice();
    const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 8 });
    const s = p.spawn({ life: 5, damage: 1, owner: me, direction: V(0, 0, 1), speed: 0, position: V(), ...round(foe) });
    s.stage = round(foe).stage ?? 0;
    ai.update(me.position, DT, { target: me, projectiles: p, targets: [me, foe], enemyFire: false });
    return ai;
  };

  it('gets out from under what is about to come down, and not before', () => {
    const under = (after) => meets((f) => ({
      position: f.position.clone(), act: 'orbital', spec: M.orbital.orbital, after,
    })).dodgeWait;
    expect(under(0.8), 'too early to have noticed').toBe(0);
    expect(under(0.2)).toBeGreaterThan(0);
  });

  it('dashes off a wire', () => {
    const me = meets((f) => ({ position: f.position.clone(), act: 'anchor', spec: M.anchor.anchor, stage: 1, target: f }));
    expect(me.dodgeWait).toBeGreaterThan(0);
  });

  it('knows how far each of them carries', () => {
    for (const t of TEN) {
      const r = armed(t);
      const reach = new SimpleAI(r, { range: 30 })._reach();
      expect(reach, t).toBeGreaterThan(8);
      expect(reach, t).toBeLessThan(180);
    }
  });
});
