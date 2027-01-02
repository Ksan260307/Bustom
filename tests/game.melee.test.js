import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { Projectiles, onSkin } from '../src/game/Weapons.js';
import { pressApart } from '../src/game/Contact.js';
import { cutDamage, landsAt } from '../src/game/Melee.js';
import { perksOf } from '../src/game/Upgrades.js';
import { CUTS } from '../src/anim/Poses.js';
import { Robot, SyntheticInput } from '../src/game/Robot.js';
import { _resetIds } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { EQUIP, EQUIP_META, MELEE, SHOVE } from '../src/core/constants.js';
import { CameraDynamics } from '../src/zmf/CameraDynamics.js';
import { testWorld, stripEquips } from './helpers/dom.js';

// ============================================================
//  Being hit, and hitting.
//
//  Two complaints and one cause. "Rounds land and nothing happens": six of
//  the ten weapons moved nobody at all, because the only thing that pushed a
//  machine was a blow worth a twelfth of its hull. "I cannot land a blade":
//  one held down for six seconds at a run, without a lock, did between
//  nothing and a quarter of what it was worth, because all it could do was
//  overlap somebody. What is held here is that both are now things that
//  happen, and that they are still the same fight on every computer.
// ============================================================

const STEP = 1 / 60;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let world;
beforeEach(() => { _resetIds(0); world = testWorld(); });

const holding = (type, { id = 'biped', ...opts } = {}) => {
  const a = stripEquips(PRESETS[id].build());
  a.addEquipOnFace(a.core.id, 4, type, { size: 0.7 });
  return new Robot(a, world, { isPlayer: true, ...opts });
};
/** Somebody to do it to, who can take any amount of it. */
const foe = (id = 'biped', opts = {}) => {
  const r = new Robot(PRESETS[id].build(), world, opts);
  r.hp = 1e5;
  return r;
};

/** One step of two machines and everything in the air between them. */
function step(me, them, { firing = false, a = new SyntheticInput(), b = new SyntheticInput(), pool = null, ...ctx } = {}) {
  me.update(a, STEP);
  for (const t of [them].flat()) t.update(b, STEP);
  me.weapons.update({ firing, projectiles: pool, targets: [them].flat(), aimPoint: [them].flat()[0].position, ...ctx }, STEP);
  pool?.update(STEP, [me, ...[them].flat()]);
  a.endFrame();
  b.endFrame();
}

describe('a round carries what it lands on', () => {
  /** How far one press, or one second of holding it, moves somebody. */
  const moved = (gun, id) => {
    const me = holding(gun);
    const t = foe(id, { z: 16 });
    const pool = new Projectiles(new THREE.Scene(), world, { max: 64 });
    for (let i = 0; i < 30; i++) step(me, t, { pool });
    const from = t.position.clone();
    const held = EQUIP_META[gun].auto;
    for (let i = 0; i < 150; i++) step(me, t, { pool, firing: i < (held ? 60 : 2) });
    return t.position.clone().sub(from);
  };

  it('whatever fired it, and however big what it hit', () => {
    for (const gun of [EQUIP.GATLING, EQUIP.BEAM, EQUIP.SHOT, EQUIP.MAGNUM, EQUIP.LASER]) {
      const light = moved(gun, 'biped');
      const heavy = moved(gun, 'colossus');
      expect(light.z, `${gun} into a biped`).toBeGreaterThan(0.8);
      expect(heavy.z, `${gun} into a siege frame`).toBeGreaterThan(0.25);
      expect(heavy.z, `${gun}: weight is what a blow has to move`).toBeLessThan(light.z);
    }
  });

  it('along the way the round was going, wherever on it that landed', () => {
    // "Away from where it landed" was as much as thirty degrees off, because
    // what is known of where is the point nearest the middle of the machine.
    for (const x of [-0.8, 0, 0.8]) {
      const t = foe();
      t.damage(60, t.position.clone().add(V(x, 0, 0.05)), { type: 'magnum', range: 9, dir: V(0, 0, 300) });
      const v = t.velocity;
      expect(Math.abs(Math.atan2(v.x, v.z)), `landed ${x} to the side`).toBeLessThan(0.02);
    }
  });

  it('pushes under held fire and does not pin', () => {
    const t = foe();
    let most = 0;
    for (let i = 0; i < 180; i++) {
      t.update(new SyntheticInput(), STEP);
      if (i % 4 === 0) t.damage(4.4, t.position, { type: 'gatling', range: 9, dir: V(0, 0, 1) });
      most = Math.max(most, t.body.shoved);
    }
    expect(most).toBeLessThan(SHOVE.most);
    // And it can still run straight at whoever is doing it.
    const run = new SyntheticInput();
    const from = t.position.z;
    for (let i = 0; i < 90; i++) {
      run.move.set(0, 0, -1);
      run.intensity = 1;
      t.update(run, STEP);
      if (i % 4 === 0) t.damage(4.4, t.position, { type: 'gatling', range: 9, dir: V(0, 0, 1) });
    }
    expect(t.position.z).toBeLessThan(from - 3);
  });

  it('bends the machine it hits, and lets it back up', () => {
    const t = foe();
    const idle = new SyntheticInput();
    for (let i = 0; i < 60; i++) t.update(idle, STEP);
    const was = t.animator._chest.pitch.x;
    t.damage(26, t.position, { type: 'beam', range: 9, dir: V(0, 0, -1) });
    let most = 0;
    for (let i = 0; i < 12; i++) {
      t.update(idle, STEP);
      most = Math.max(most, was - t.animator._chest.pitch.x);
    }
    expect(most, 'degrees back at the waist').toBeGreaterThan(8);
    for (let i = 0; i < 30; i++) t.update(idle, STEP);
    expect(Math.abs(t.animator._chest.pitch.x - was)).toBeLessThan(most / 2);
  });

  it('is drawn on the armour and not in the middle of the machine', () => {
    const t = foe('titan');
    for (const x of [-0.6, 0, 0.9]) {
      const at = onSkin(V(x, 3, 0.2).add(t.position).setY(3), V(0, 0, 1), t, V());
      const out = Math.hypot(at.x - t.position.x, at.z - t.position.z);
      expect(out).toBeGreaterThan(t.hitRadius);
      expect(at.z, 'on the side it came from').toBeLessThan(t.position.z);
    }
  });
});

describe('a blade goes in', () => {
  const inCut = (me, them, opts = {}, steps = 40) => {
    for (let i = 0; i < 40; i++) step(me, them);
    for (let i = 0; i < steps; i++) step(me, them, { firing: i < 1, ...opts });
  };

  it('from one press, across fourteen metres, without a lock', () => {
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 14 });
    inCut(me, t);
    expect(t.hp).toBeCloseTo(1e5 - cutDamage(EQUIP_META.blade.combo, 0), 3);
  });

  it('and not from across the arena, or at what is behind it', () => {
    for (const z of [45, -8]) {
      const me = holding(EQUIP.BLADE);
      const t = foe('biped', { z });
      inCut(me, t);
      expect(t.hp, `${z} m`).toBe(1e5);
      expect(Math.abs(me.position.z), 'it stayed where it was').toBeLessThan(1);
    }
  });

  it('for whoever is locked, over whoever is nearer', () => {
    const me = holding(EQUIP.BLADE);
    const [near, far] = [foe('biped', { x: -5, z: 7 }), foe('biped', { x: 6, z: 9 })];
    inCut(me, [near, far], { lockTarget: far });
    expect(far.hp).toBeLessThan(1e5);
  });

  it('not through a wall', () => {
    world = testWorld([new THREE.Box3(V(-6, 0, 6), V(6, 12, 7))]);
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 13 });
    inCut(me, t);
    expect(t.hp).toBe(1e5);
  });

  it('lands four times running, and the last of them throws', () => {
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 5 });
    for (let i = 0; i < 40; i++) step(me, t);
    const blows = [];
    let hp = t.hp;
    let before = 0;
    let after = 0;
    for (let i = 0; i < 115 && blows.length < 4; i++) {
      step(me, t, { firing: true });
      if (t.hp < hp - 1e-6) {
        blows.push(hp - t.hp);
        if (blows.length < 4) before = Math.max(before, t.velocity.length());
        else after = t.velocity.length();
      }
      hp = t.hp;
    }
    expect(blows).toHaveLength(4);
    expect(blows.reduce((n, b) => n + b, 0)).toBeCloseTo(EQUIP_META.blade.combo, 3);
    expect(MELEE.share.reduce((n, v) => n + v, 0)).toBeCloseTo(1, 9);
    expect(after, 'the last one').toBeGreaterThan(before * 1.8);
  });

  it('and throws them off their feet and well away, for a hand on it', () => {
    const thrown = (id, keen) => {
      const me = holding(EQUIP.BLADE);
      const t = foe(id, { z: 6 });
      let at = null;
      let high = 0;
      for (let i = 0; i < 260; i++) {
        const { step: k, on } = me.weapons.swing;
        const was = t.hp;
        step(me, t, { firing: i > 30 && i < 150, keen });
        if (t.hp < was && on && k === CUTS.length - 1) at ??= t.position.clone();
        if (at) high = Math.max(high, t.position.y - at.y);
      }
      return [at ? t.position.distanceTo(at) : 0, high];
    };
    const [far, up] = thrown('biped', 1);
    expect(far).toBeGreaterThan(4.5);
    expect(far, 'not out of the fight').toBeLessThan(10);
    expect(up, 'off the floor').toBeGreaterThan(0.3);
    expect(thrown('asura', 1)[0], 'the heavier, the less').toBeLessThan(far);
    expect(thrown('biped', MELEE.other)[0], 'the computer hits as hard as it did').toBeLessThan(far * 0.6);
  });

  it('is played as it lands: the edge is through when the blow is', () => {
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 5 });
    for (let i = 0; i < 40; i++) step(me, t);
    let i = 0;
    while (t.hp === 1e5 && i++ < 60) step(me, t, { firing: true });
    // The blow falls in the weapons, which run after the pose does.
    step(me, t, { firing: true });
    expect(me.animator.cutT % 1).toBeGreaterThan(landsAt(CUTS[0]) - 0.02);
    expect(me.animator.cutT % 1).toBeLessThan(CUTS[0].hit + 0.1);
  });

  it('and leaves the nose where it was, however far up that took it', () => {
    // It was turned to what it was cutting, up as well as round, and off the
    // floor nothing turns it back: a LANCE flew on from one cut thirty-four
    // degrees nose up, to thirty-two metres, on the forward key alone.
    for (const [id, up] of [['lance', 9], ['tick', 9], ['tick', 0]]) {
      const me = holding(EQUIP.BLADE, { id });
      const t = foe('biped', { z: 14 });
      const a = new SyntheticInput();
      let nose = 0;
      let high = 0;
      for (let i = 0; i < 420; i++) {
        a.move.set(0, 0, 1);
        a.intensity = 1;
        t.position.set(0, 2 + up, 14);
        t.velocity.set(0, 0, 0);
        step(me, t, { a, firing: i < 180 });
        nose = Math.max(nose, Math.abs(me.body.forward.y));
        if (i >= 180) high = Math.max(high, me.position.y);
      }
      expect(t.hp, `${id} cut it`).toBeLessThan(1e5);
      expect(nose, `${id}, ${up} m up`).toBeLessThan(0.05);
      expect(high, `${id} came down`).toBeLessThan(12);
    }
  });

  it('nor does it level one that was looking up', () => {
    const me = holding(EQUIP.BLADE, { id: 'lance' });
    const t = foe('biped', { z: 12 });
    me.body.position.y += 12;
    t.body.position.y = me.position.y;
    me.body.angular.freeForward.set(0, 0.5, Math.sqrt(0.75));
    for (let i = 0; i < 30; i++) {
      t.position.y = me.position.y;
      t.velocity.set(0, 0, 0);
      step(me, t, { firing: true });
    }
    expect(t.hp).toBeLessThan(1e5);
    expect(me.body.aimForward.y).toBeCloseTo(0.5, 1);
  });

  it('can be dashed out of', () => {
    const slipped = (when) => {
      const me = holding(EQUIP.BLADE);
      const t = foe('biped', { z: 12 });
      const b = new SyntheticInput();
      for (let i = 0; i < 40; i++) step(me, t);
      for (let i = 0; i < 30; i++) {
        if (i === when) b.dash = { dir: V(1, 0, 0), t: 0 };
        step(me, t, { firing: i < 1, b });
      }
      return t.hp === 1e5;
    };
    expect(slipped(-1), 'standing there').toBe(false);
    expect([8, 9, 10, 11, 12].some((when) => slipped(when)), 'as it arrives').toBe(true);
  });

  it('goes after somebody once in the four, and not again until the next', () => {
    // It found them again a quarter of a second after losing them, from
    // twenty metres off, for as many times as they got away.
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 12 });
    const b = new SyntheticInput();
    for (let i = 0; i < 40; i++) step(me, t);
    let i = 0;
    while (t.hp === 1e5 && i++ < 60) step(me, t, { firing: true, b });
    expect(t.hp, 'the first one gets there').toBeLessThan(1e5);
    const cut = t.hp;
    // Away, and standing there, well inside what the first would go in from.
    t.body.position.z += 11;
    t.body.inertia.velocity.set(0, 0, 0);
    const from = t.position.distanceTo(me.position);
    let near = Infinity;
    for (let k = 0; k < 75 && (me.weapons.swing.on || k < 5); k++) {
      step(me, t, { firing: me.weapons.slots[0].ammo > 1, b });
      near = Math.min(near, t.position.distanceTo(me.position));
    }
    expect(near, 'left alone for the rest of it').toBeGreaterThan(from - 6);
    expect(t.hp).toBe(cut);
    // Let go of, and pressed again: that is a new first cut.
    for (let k = 0; k < 30; k++) step(me, t, { b });
    expect(me.weapons.slots[0].ammo).toBeGreaterThan(0);
    for (let k = 0; k < 60; k++) step(me, t, { firing: k < 2, b });
    expect(t.hp).toBeLessThan(cut);
  });

  it('is dropped by being rocked', () => {
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 14 });
    for (let i = 0; i < 40; i++) step(me, t);
    step(me, t, { firing: true });
    me.body.applyStagger(1.4, V(0, 0, -1));
    step(me, t, { firing: true });
    expect(me.weapons.swing.on).toBe(false);
  });

  it('comes out the same twice', () => {
    const once = () => {
      _resetIds(0);
      const me = holding(EQUIP.BLADE);
      const t = foe('lance', { x: 3, z: 12 });
      const b = new SyntheticInput();
      for (let i = 0; i < 240; i++) {
        b.move.set(Math.sin(i / 30) > 0 ? 1 : -1, 0, 0);
        b.intensity = 1;
        // Drained or not, which is whether anybody is drawing it.
        if (i % 2) me.weapons.swing.landed.length = 0;
        step(me, t, { firing: true, b });
      }
      return [t.hp, ...me.position.toArray(), ...t.position.toArray()];
    };
    expect(once()).toEqual(once());
  });
});

describe('a blade runs out', () => {
  const { ammo: FULL, reload: WAIT } = EQUIP_META.blade;
  /** Everything there is to know about one, while somebody holds or does not. */
  const bench = (perks = null) => {
    const me = holding(EQUIP.BLADE);
    if (perks) me.setPerks(perks).rearm();
    const t = foe('biped', { z: 5 });
    const s = me.weapons.slots[0];
    for (let i = 0; i < 40; i++) step(me, t);
    const go = (seconds, firing) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) step(me, t, { firing });
      return s.ammo;
    };
    /** Held until that many have gone, and then let the last one finish. */
    const cut = (n) => {
      const to = s.ammo - n;
      for (let i = 0; i < 400 && s.ammo > to; i++) step(me, t, { firing: true });
      for (let i = 0; i < 60 && me.weapons.swing.on; i++) step(me, t);
    };
    return { me, t, s, go, cut };
  };

  it('after four, however long the trigger is held: nothing goes off by itself when they are back', () => {
    const { me, t, s, go } = bench();
    expect(FULL).toBe(CUTS.length);
    const lit = [];
    go(2.2, true);
    expect(s.ammo).toBe(0);
    expect(1e5 - t.hp).toBeCloseTo(EQUIP_META.blade.combo, 3);
    const { hp } = t;
    for (let i = 0; i < 60 * 6; i++) { step(me, t, { firing: true }); lit.push(me.weapons.swing.on); }
    expect(s.ammo, 'they are').toBe(FULL);
    expect(lit.some(Boolean), 'swinging nothing').toBe(false);
    expect(t.hp).toBe(hp);
    expect(me.weapons.bladeGlow, 'and it is dark').toBeLessThan(0.05);
    step(me, t);
    step(me, t, { firing: true });
    expect(me.weapons.swing.on, 'let go of and pressed').toBe(true);
  });

  it('is all there again after one wait, if it was emptied, and sooner if the last one landed', () => {
    const { s, go, cut } = bench();
    cut(FULL);
    expect(go(WAIT * MELEE.earned - 0.1, false), 'not a moment early').toBe(0);
    expect(go(0.2, false)).toBe(FULL);
    expect(s.reloadT, 'and nothing more to wait for').toBe(0);
    // And got out of before the end of it, the whole wait.
    const late = bench();
    late.cut(FULL - 1);
    late.t.position.z += 40;
    late.me.weapons.swing.target = late.t;
    late.s.ammo = 1;
    late.me.weapons.spend(late.s);
    expect(late.go(WAIT - 0.1, false)).toBe(0);
    expect(late.go(0.2, false)).toBe(FULL);
  });

  it('is there one at a time, if it was not, in its share of the wait each', () => {
    const { s, go, cut } = bench();
    const EACH = WAIT / FULL;
    cut(3);
    expect(s.ammo).toBe(1);
    // Some of the first has gone by, while the last of the three was let finish.
    const rest = s.reloadT;
    expect(go(rest - 0.05, false)).toBe(1);
    expect(go(0.1, false)).toBe(2);
    expect(go(EACH, false)).toBe(3);
    expect(go(EACH, false)).toBe(4);
    expect(s.reloadT).toBe(0);
    expect(go(WAIT * 2, false), 'and never more than it holds').toBe(FULL);
  });

  it('can be used with what is left in it, and the one on its way still comes', () => {
    const { s, go, cut } = bench();
    cut(1);
    go(WAIT / FULL - 0.4, false);
    const due = s.reloadT;
    cut(1);
    expect(s.ammo).toBe(2);
    expect(s.reloadT, 'not while it is being swung').toBeLessThanOrEqual(due + 1e-9);
    expect(go(due + 0.05, false)).toBe(3);
  });

  it('costs nothing with nobody there, nor for a cut that never came', () => {
    const { me, t, s, go } = bench();
    t.position.set(0, 2, 90);
    const thrown = [];
    for (let i = 0; i < 200; i++) { step(me, t, { firing: true }); if (me.weapons.swing.began) thrown.push(i); }
    expect(thrown, 'one four of them').toHaveLength(CUTS.length);
    expect(s.ammo).toBe(FULL);
    go(0.5, false);
    step(me, t, { firing: true });
    expect(me.weapons.swing.on).toBe(true);
    me.body.applyStagger(1.4, V(0, 0, -1));
    step(me, t, { firing: true });
    expect(me.weapons.swing.on).toBe(false);
    expect(s.ammo, 'it was knocked out of its hand').toBe(FULL);
  });

  it('but the ones thrown first are paid for when a later one lands', () => {
    // Or the way to use it would be to swing twice at nothing, and bring only
    // the two that are worth most.
    const { me, t, s } = bench();
    const home = t.position.clone();
    t.position.set(0, 2, 90);
    for (let i = 0; i < 200 && me.weapons.swing.step < 2; i++) { t.position.z = 90; step(me, t, { firing: true }); }
    expect(s.ammo).toBe(FULL);
    t.body.position.copy(home);
    t.body.inertia.velocity.set(0, 0, 0);
    for (let i = 0; i < 60 && t.hp === 1e5; i++) step(me, t, { firing: true });
    expect(t.hp).toBeLessThan(1e5);
    expect(s.ammo).toBe(FULL - 3);
  });

  it('hears every press: one in the middle of a cut is the next one', () => {
    const { me, t, s } = bench();
    // Two taps, a step each, the second of them early in the first cut.
    for (let i = 0; i < 80; i++) step(me, t, { firing: i === 0 || i === 6 });
    expect(s.ammo).toBe(FULL - 2);
    // And one a moment before there is anything in it waits for it.
    const late = bench();
    late.cut(FULL);
    while (late.s.reloadT > MELEE.early * 0.8) step(late.me, late.t);
    step(late.me, late.t, { firing: true });
    let on = false;
    for (let i = 0; i < 30; i++) { step(late.me, late.t, { firing: true }); on ||= late.me.weapons.swing.on; }
    expect(on).toBe(true);
  });

  it('is all back when somebody goes down to it, and goes on to the next of them', () => {
    const me = holding(EQUIP.BLADE);
    const [a, b] = [foe('biped', { z: 5 }), foe('biped', { z: 14, x: 6 })];
    for (const r of [a, b]) r.body.position.y = r.body.rideHeight;
    for (let i = 0; i < 40; i++) step(me, [a, b]);
    a.hp = cutDamage(EQUIP_META.blade.combo, 0) * 1.5;
    b.hp = 1e5;
    const [s] = me.weapons.slots;
    let low = FULL;
    for (let i = 0; i < 120 && a.alive; i++) { step(me, [a, b], { firing: true }); low = Math.min(low, s.ammo || FULL); }
    expect(a.alive).toBe(false);
    expect(low, 'the first cut cost it one').toBe(FULL - 1);
    expect(s.ammo, 'and all of it is back').toBe(FULL);
    for (let i = 0; i < 90 && b.hp === 1e5; i++) step(me, [a, b], { firing: true });
    expect(b.hp, 'the trigger was never let go of').toBeLessThan(1e5);
    expect(me.weapons.swing.step, 'with the first of a new four').toBe(0);
  });

  it('is what it always was for the computer: no sooner, and holding is enough', () => {
    const me = holding(EQUIP.BLADE);
    const t = foe('biped', { z: 5 });
    const [s] = me.weapons.slots;
    const go = (seconds, firing) => { for (let i = 0; i < seconds * 60; i++) step(me, t, { firing, keen: MELEE.other }); };
    for (let i = 0; i < 40; i++) step(me, t);
    go(2.2, true);
    expect(s.ammo).toBe(0);
    expect(s.reloadT, 'the whole of it').toBeGreaterThan(WAIT - 1);
    t.position.copy(me.position).z += 5;
    go(WAIT, true);
    expect(s.ammo === FULL && !me.weapons.swing.on, 'not still waiting for a press').toBe(false);
  });

  it('comes back in the background, and two of them are two', () => {
    const a = stripEquips(PRESETS.biped.build());
    for (const face of [4, 5]) a.addEquipOnFace(a.core.id, face, EQUIP.BLADE, { size: 0.7 });
    const me = new Robot(a, world, { isPlayer: true });
    const t = foe('biped', { z: 5 });
    const [one, two] = me.weapons.slots;
    for (let i = 0; i < 400 && one.ammo; i++) step(me, t, { firing: true });
    me.weapons.next();
    for (let i = 0; i < 400 && two.ammo; i++) step(me, t, { firing: true });
    expect([one.ammo, two.ammo]).toEqual([0, 0]);
    for (let i = 0; i < 60 * (WAIT * MELEE.earned - 1); i++) step(me, t);
    expect(one.ammo, 'from while the other was in use').toBe(FULL);
    expect(two.ammo).toBe(0);
  });

  it('and changing to an empty one half way does not land for nothing', () => {
    const a = stripEquips(PRESETS.biped.build());
    for (const face of [4, 5]) a.addEquipOnFace(a.core.id, face, EQUIP.BLADE, { size: 0.7 });
    const me = new Robot(a, world, { isPlayer: true });
    const t = foe('biped', { z: 5 });
    const [one, two] = me.weapons.slots;
    two.ammo = 0;
    two.reloadT = WAIT;
    step(me, t, { firing: true });
    expect(me.weapons.swing.on).toBe(true);
    me.weapons.next();
    for (let i = 0; i < 40; i++) step(me, t, { firing: true });
    expect(t.hp).toBe(1e5);
    expect(one.ammo).toBe(FULL);
  });

  it('is what a run can make deeper, and quicker to come back', () => {
    const deep = bench(perksOf(['magazine']));
    expect(deep.s.ammo).toBeGreaterThan(FULL);
    const quick = bench(perksOf(['loader']));
    quick.cut(FULL);
    expect(quick.go(WAIT * 0.8 + 0.1, false)).toBe(FULL);
  });

  it('is dry when it is empty, and not while it is getting one back', () => {
    // What an opponent backs off for. On anything coming back at all, it cut
    // once and spent the next five seconds walking away with three left.
    const { me, cut } = bench();
    cut(1);
    expect(me.weapons.slots[0].reloadT).toBeGreaterThan(0);
    expect(me.weapons.dry).toBe(false);
    cut(me.weapons.slots[0].ammo);
    expect(me.weapons.dry).toBe(true);
  });
});

describe('two machines are not in the same place', () => {
  it('presses them apart, the lighter one further', () => {
    const a = foe('tick');
    const b = foe('titan', { x: 0.4 });
    const [from, to] = [a.position.x, b.position.x];
    for (let i = 0; i < 60; i++) pressApart([a, b]);
    expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z))
      .toBeGreaterThan((a.hitRadius + b.hitRadius) * 0.9);
    expect(Math.abs(a.position.x - from)).toBeGreaterThan(Math.abs(b.position.x - to));
  });

  it('leaves one flying over another alone, and the dead', () => {
    const a = foe();
    const b = foe('biped', { x: 0.4 });
    b.body.position.y += 14;
    pressApart([a, b]);
    expect(a.position.x).toBe(0);
    b.body.position.y -= 14;
    b.alive = false;
    pressApart([a, b]);
    expect(a.position.x).toBe(0);
  });

  it('takes the speed one was going into the other with, and no more', () => {
    const a = foe();
    const b = foe('biped', { z: 1 });
    a.velocity.set(9, 0, 20);
    pressApart([a, b]);
    expect(a.velocity.x, 'past it').toBeCloseTo(9, 6);
    expect(a.velocity.z - b.velocity.z, 'into it').toBeLessThan(1e-6);
  });
});

describe('the view is knocked, and comes back', () => {
  const rig = () => new CameraDynamics(new THREE.PerspectiveCamera());
  const look = (c, n = 1) => {
    const m = {
      orbiting: false, position: V(0, 3, 0), forward: V(0, 0, 1), up: V(0, 1, 0), right: V(1, 0, 0),
      velocity: V(), accel: V(), aimPoint: null, assistAuthority: 0, jerk: 0, bank: 0, thrust: 0,
      grounded: 1, groundY: 0, impact: 0, avoid: null, avoidUrgency: 0,
    };
    for (let i = 0; i < n; i++) c.update(m, STEP);
    return c.camera;
  };

  it('the way the blow went, and not for somebody who asked for less', () => {
    for (const scale of [1, 0]) {
      const c = rig();
      c.motionScale = scale;
      const still = look(c, 240).position.x;
      c.knock(V(1, 0, 0), 1);
      const far = look(c, 3).position.x - still;
      if (scale) expect(far).toBeGreaterThan(0.2); else expect(Math.abs(far)).toBeLessThan(1e-6);
      expect(Math.abs(look(c, 60).position.x - still)).toBeLessThan(0.02);
    }
  });

  it('closes the lens on a hit and opens it again', () => {
    const c = rig();
    const was = look(c, 240).fov;
    c.punch(1);
    expect(look(c, 3).fov).toBeLessThan(was - 1.5);
    expect(Math.abs(look(c, 60).fov - was)).toBeLessThan(0.1);
  });
});
