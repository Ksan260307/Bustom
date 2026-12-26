import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Projectiles, lob } from '../src/game/Weapons.js';
import { Robot, SimpleAI } from '../src/game/Robot.js';
import { PRESETS } from '../src/core/Assembly.js';
import { EQUIP, EQUIP_META, STAGGER } from '../src/core/constants.js';
import { testWorld, stripEquips } from './helpers/dom.js';

/*
 * What each weapon is worth in a fight, and not by the sum.
 *
 * Every one of these was right on paper. Nine pellets of 4.4 every half second
 * is the most damage in the game, and one of the nine hit.
 */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DT = 1 / 60;

function armed(type, world = testWorld()) {
  const a = stripEquips(PRESETS.biped.build());
  a.addEquipOnFace(a.core.id, 4, type, { size: 0.7 });
  const r = new Robot(a, world);
  r.side = 'a';
  return r;
}

function stand(r, x, z, up = 0) {
  r.body.reset(V(x, r.body.rideHeight + up, z));
  r.syncTransform();
  r.object3D.updateMatrixWorld(true);
  return r;
}

const foeAt = (z, world, preset = 'biped') => {
  const f = stand(new Robot(PRESETS[preset].build(), world ?? testWorld()), 0, z);
  f.side = 'b';
  return f;
};

/** One pull, and everything that landed on them because of it. */
function pull(type, z, { up = 0, moving = null, world = testWorld(), secs = 3 } = {}) {
  const me = stand(armed(type), 0, 0, up);
  const foe = foeAt(z);
  if (moving) foe.velocity.copy(moving);
  const p = new Projectiles(new THREE.Scene(), world, { max: 64 });
  const hits = [];
  let blast = null;
  const step = (firing) => {
    me.weapons.update({ firing, projectiles: p, targets: [foe], lockTarget: foe }, DT);
    p.update(DT, [foe]);
    if (moving) foe.position.addScaledVector(moving, DT);
    for (const h of p.hits) { if (h.robot === foe) hits.push(h); if (h.blast) blast = h.position; }
  };
  step(true);
  for (let i = 0; i < secs * 60; i++) step(false);
  return { hits, blast, foe, dealt: foe.maxHp - foe.hp };
}

describe('the distance a weapon is for is the distance it works at', () => {
  it('all nine of a shotgun land on somebody eight metres off', () => {
    expect(pull(EQUIP.SPREAD, 8).hits).toHaveLength(9);
  });

  it('and few enough at thirty that it is the wrong gun', () => {
    // It is over for the pellets at forty, whoever is there.
    expect(pull(EQUIP.SPREAD, 30).hits.length).toBeLessThan(6);
    expect(pull(EQUIP.SPREAD, 45).hits).toHaveLength(0);
  });

  it('all three slugs land at twenty-five, and the fan is open past that', () => {
    expect(pull(EQUIP.SHOT, 25).hits).toHaveLength(3);
    expect(pull(EQUIP.SHOT, 70).hits.length).toBeLessThan(3);
  });

  it('a grenade gets to where it was thrown', () => {
    for (const z of [12, 25, 40, 60]) {
      expect(pull(EQUIP.GRENADE, z).dealt, `${z}m`).toBeCloseTo(EQUIP_META.grenade.damage, 0);
    }
  });

  it('and over a pillar that would have stopped a bullet', () => {
    // Straight at them it is in the way. Thrown, the round is over it.
    const from = V(0, 3, 0);
    const to = V(0, 3, 50);
    const m = EQUIP_META.grenade;
    const takes = lob(from, to, m.speed, m.gravity);
    const top = (to.y * m.speed) ** 2 / (2 * m.gravity);
    expect(top, 'metres over the line between them').toBeGreaterThan(5);
    const down = to.y * m.speed * takes - 0.5 * m.gravity * takes * takes;
    expect(down, 'and level with them when it arrives').toBeCloseTo(0, 5);
  });
});

describe('a blast', () => {
  it('is worth less than putting it on them', () => {
    const { damage, blast } = EQUIP_META.grenade;
    expect(damage).toBeGreaterThan(blast.damage);
  });

  it('goes off beside somebody it would have gone past, and says who it caught', () => {
    const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 8 });
    const foe = foeAt(20);
    const owner = { side: 'a' };
    const m = EQUIP_META.grenade;
    p.spawn({
      position: V(foe.radius + 2.5, foe.position.y, 0), direction: V(0, 0, 1), speed: m.speed, life: m.life,
      damage: m.damage, radius: m.radius, blast: m.blast, kind: 'grenade', owner, type: 'grenade',
    });
    let at = null;
    const told = [];
    for (let i = 0; i < 120 && !at; i++) {
      p.update(DT, [foe]);
      for (const h of p.hits) { if (h.blast) at = h.position; else if (h.robot) told.push(h); }
    }
    expect(at, 'it went off').toBeTruthy();
    expect(Math.abs(at.z - 20), 'level with them, not behind them').toBeLessThan(2.5);
    expect(told, 'and the player is told').toHaveLength(1);
    expect(told[0]).toMatchObject({ robot: foe, by: owner, type: 'grenade' });
    expect(foe.maxHp - foe.hp).toBeCloseTo(told[0].damage, 5);
  });
});

describe('a round that is faster than the picture', () => {
  it('hits what it goes through on its way into the floor', () => {
    // Fifteen metres a step. Fired from above it was through somebody and
    // into the ground inside one, and the ground was asked first.
    for (const [up, z] of [[25, 20], [10, 20], [40, 60], [25, 61.3], [25, 64.7]]) {
      expect(pull(EQUIP.SNIPER, z, { up }).hits, `${up}m up, ${z}m off`).toHaveLength(1);
    }
  });

  it('and does not step over a wall it should have hit', () => {
    const p = (z) => {
      const wall = new THREE.Box3(V(-20, 0, z), V(20, 30, z + 1));
      const world = { ...testWorld(), colliders: [wall], blocksAt: (at) => wall.containsPoint(at) };
      return pull(EQUIP.SNIPER, 60, { world }).hits;
    };
    for (const z of [20, 24.3, 31, 38.9]) expect(p(z), `a metre of wall at ${z}`).toHaveLength(0);
  });
});

describe('weight', () => {
  const rocked = (type, z) => {
    const me = stand(armed(type), 0, 0);
    const foe = foeAt(z);
    const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 64 });
    let top = 0;
    for (let i = 0; i < 40; i++) {
      me.weapons.update({ firing: i === 0, projectiles: p, targets: [foe], lockTarget: foe }, DT);
      p.update(DT, [foe]);
      top = Math.max(top, foe.body.stagger);
    }
    return top;
  };

  it('the heavy ones make an ordinary machine let go of its trigger', () => {
    // A magnum fell a hundredth short of it, and a whole shotgun in the chest
    // was a twentieth: the blow was spent on the fourth pellet of nine.
    expect(rocked(EQUIP.MAGNUM, 10), 'magnum').toBeGreaterThan(STAGGER.fireBlock);
    expect(rocked(EQUIP.SPREAD, 7), 'spread').toBeGreaterThan(STAGGER.fireBlock);
    expect(rocked(EQUIP.GRENADE, 12), 'grenade').toBeGreaterThan(STAGGER.fireBlock);
  });

  it('and a rifle does not', () => {
    expect(rocked(EQUIP.BEAM, 10)).toBeLessThan(STAGGER.fireBlock);
  });

  it('one blow in nine pieces pushes as hard as the same blow in one', () => {
    const shove = (pieces) => {
      const foe = foeAt(0);
      for (let i = 0; i < pieces; i++) foe._takeShock(60 / pieces, V(0, 0, -9), V(0, 0, 1));
      return [foe.body.stagger, foe.velocity.z];
    };
    const [a, b] = [shove(1), shove(9)];
    expect(b[0]).toBeCloseTo(a[0], 5);
    expect(b[1]).toBeCloseTo(a[1], 3);
  });
});

describe('a barrier', () => {
  const m = EQUIP_META.shield;
  const run = (r, secs, firing = true) => {
    let up = 0;
    for (let i = 0; i < secs * 60; i++) {
      r.weapons.update({ firing: firing && i % 2 === 0, targets: [] }, DT);
      if (r.shield) up++;
    }
    return up / 60;
  };

  it('starts coming back when it is down, and not while it is up', () => {
    const r = stand(armed(EQUIP.SHIELD), 0, 0);
    run(r, m.shield.seconds - 0.5);
    expect(r.shield, 'still up').toBeTruthy();
    expect(r.weapons.slots[0].reloadT, 'and not counting').toBeCloseTo(m.reload, 5);
    r.damage(r.shield.hp);
    expect(r.shield, 'broken').toBe(null);
    expect(run(r, m.reload - 0.3), 'nothing until the wait is over').toBe(0);
    expect(run(r, 1)).toBeGreaterThan(0.5);
  });

  it('cannot be up more than about half of a fight', () => {
    // Raised every time it could be, there was always one up.
    const r = stand(armed(EQUIP.SHIELD), 0, 0);
    expect(run(r, 36) / 36).toBeLessThan(0.6);
  });

  it('driven into somebody is one blow, as hard as it was going', () => {
    const ram = (speed) => {
      const r = stand(armed(EQUIP.SHIELD), 0, 0);
      const foe = foeAt(r.radius + 1.5);
      r.weapons.update({ firing: true, targets: [] }, DT);
      r.velocity.set(0, 0, speed);
      const seen = [];
      const p = new Projectiles(new THREE.Scene(), testWorld(), { max: 4 });
      for (let i = 0; i < 20; i++) {
        const was = foe.hp;
        r.weapons.update({ firing: false, projectiles: p, targets: [foe] }, DT);
        if (foe.hp < was) seen.push(was - foe.hp);
      }
      p.update(DT, [foe]);
      return { seen, foe, told: p.hits.filter((h) => h.type === 'shield').length };
    };
    const dash = ram(28);
    const slow = ram(3);
    expect(dash.seen, 'once').toHaveLength(1);
    expect(dash.told, 'and shown').toBe(1);
    expect(dash.seen[0]).toBeGreaterThan(slow.seen[0] * 2.5);
    expect(dash.foe.body.stagger).toBeGreaterThan(STAGGER.fireBlock);
    expect(ram(-20).seen[0], 'and not for backing away from them').toBeLessThan(10);
  });
});

describe('an opponent getting out of the way', () => {
  const watch = (type, secs) => {
    const world = testWorld();
    const me = stand(armed(type, world), 0, 0);
    const foe = foeAt(24, world);
    const ai = new SimpleAI(foe, { range: 24 });
    const p = new Projectiles(new THREE.Scene(), world, { max: 64 });
    const dashes = [];
    for (let i = 0; i < secs * 60; i++) {
      foe.hp = foe.maxHp;
      ai.update(me.position, DT, { target: me, targets: [me, foe], projectiles: p, enemyFire: false });
      if (foe.body.dashes !== dashes.length) dashes.push(i * DT);
      me.weapons.update({ firing: i % 2 === 0, projectiles: p, targets: [foe], lockTarget: foe }, DT);
      p.update(DT, [foe]);
    }
    return dashes;
  };

  it('does it, and then cannot for a moment', () => {
    // It had only the dash to wait for, a quarter of a second, and got out of
    // the way of everything: three shots in four from ten metres.
    const dashes = watch(EQUIP.GATLING, 8);
    expect(dashes.length, 'it does').toBeGreaterThan(2);
    for (let i = 1; i < dashes.length; i++) {
      expect(dashes[i] - dashes[i - 1], 'and there is a gap to use').toBeGreaterThan(0.85);
    }
  });

  it('sees a laser as well', () => {
    expect(watch(EQUIP.LASER, 3).length).toBeGreaterThan(0);
  });
});
