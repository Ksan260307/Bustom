import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { Effects } from '../src/game/Effects.js';
import { SIGN } from '../src/game/Light.js';
import { Robot } from '../src/game/Robot.js';
import { _resetIds } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { Random } from '../src/core/Random.js';
import { testWorld } from './helpers/dom.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const fx = (opts = {}) =>
  new Effects(new THREE.Scene(), testWorld(), { random: new Random(7), ...opts });

/** A machine standing `height` metres above the floor. */
function machine(height = 0) {
  const r = new Robot(PRESETS.biped.build(), testWorld());
  r.body.reset(V(0, r.body.rideHeight + height, 0));
  return r;
}

/** What is burning just now. */
const live = (pool) => pool.filter((x) => x.life > 0);
const seen = (e, kind) => live(e.pops).filter((p) => p.kind === kind);

describe('muzzle flashes', () => {
  it('a shot puts a flash on the barrel, pointing the way it went', () => {
    const e = fx();
    expect(live(e.pops), 'nothing burning to start with').toHaveLength(0);

    e.muzzle(V(1, 2, 3), V(0, 0, 1), { color: 0xff8800, scale: 1 });
    const [star] = seen(e, SIGN.FLARE);
    expect(star.at.toArray()).toEqual([1, 2, 3]);
    expect(star.tint.getHex()).toBe(0xff8800);

    // The lines go down the barrel, every one of them.
    expect(live(e.sparks).length).toBeGreaterThan(1);
    for (const s of live(e.sparks)) {
      expect(s.vel.clone().normalize().z).toBeGreaterThan(0.8);
      expect(s.tint.getHex()).toBe(0xff8800);
    }
    e.dispose();
  });

  it('and it is gone again in a few frames', () => {
    // A muzzle flash that lingers is a machine on fire.
    const e = fx();
    for (const type of [null, 'gatling', 'sniper']) {
      e.muzzle(V(), V(0, 0, 1), { type });
      e.update(0.03);
      expect(e.liveCount, `${type} is there`).toBeGreaterThan(0);
      for (let i = 0; i < 24; i++) e.update(1 / 60);
      expect(e.liveCount, `${type} is not`).toBe(0);
    }
    e.dispose();
  });

  it('a barrel pointing nowhere still gets a flash', () => {
    const e = fx();
    expect(() => e.muzzle(V(), V(0, 0, 0))).not.toThrow();
    expect(seen(e, SIGN.FLARE)).toHaveLength(1);
    for (const s of live(e.sparks)) expect(Number.isFinite(s.vel.x)).toBe(true);
    e.dispose();
  });

  it('a rifle does not go off like a gatling', () => {
    // One of them takes a third of you. They were the same cone and ball.
    const heavy = fx();
    heavy.muzzle(V(), V(0, 0, 1), { type: 'sniper' });
    const light = fx();
    light.muzzle(V(), V(0, 0, 1), { type: 'gatling' });
    expect(seen(heavy, SIGN.RING).length).toBeGreaterThan(1);
    expect(seen(light, SIGN.RING)).toHaveLength(0);
    // And its rings are square to the barrel, not to whoever is looking.
    for (const r of seen(heavy, SIGN.RING)) {
      expect(r.faces).toBe(true);
      expect(r.facing.z).toBeCloseTo(1, 5);
    }
    heavy.dispose();
    light.dispose();
  });
});

describe('impacts', () => {
  it('the sparks come back OUT of what was hit', () => {
    // Continuing through the surface is what a MISS looks like. The whole
    // job of the burst is to say the round stopped here.
    const e = fx();
    e.impact(V(0, 4, 10), V(0, 0, 1), { scale: 1 });
    const sparks = live(e.sparks);
    const facing = sparks.filter((s) => s.vel.z < 0);
    expect(facing.length, 'most of them, at least').toBeGreaterThan(sparks.length / 2);
    e.dispose();
  });

  it('it is tinted by the round that made it', () => {
    const e = fx();
    e.impact(V(), V(0, 0, 1), { color: 0x7fd4ff });
    for (const x of [...live(e.sparks), ...live(e.pops)]) expect(x.tint.getHex()).toBe(0x7fd4ff);
    e.dispose();
  });

  it('the sparks travel and the whole thing goes out', () => {
    const e = fx();
    e.impact(V(), V(0, 0, 1), { life: 0.3 });
    const [one] = live(e.sparks);
    e.update(1 / 60);
    const near = one.at.length();
    for (let i = 0; i < 6; i++) e.update(1 / 60);
    expect(one.at.length(), 'thrown outward').toBeGreaterThan(near);
    for (let i = 0; i < 40; i++) e.update(1 / 60);
    expect(e.liveCount, 'and gone').toBe(0);
    e.dispose();
  });

  it('a full pool recycles rather than dropping the newest hit', () => {
    // A busy second is exactly when the player most needs to see where the
    // rounds are landing, so the pool must never simply refuse.
    const e = fx({ sparks: 12, pops: 3 });
    for (let i = 0; i < 8; i++) e.impact(V(i, 0, 0), V(0, 0, 1));
    expect(live(e.pops)).toHaveLength(3);
    expect(live(e.sparks)).toHaveLength(12);
    expect(live(e.pops).some((p) => p.at.x === 7), 'the last one is there').toBe(true);
    e.dispose();
  });

  it('a barrier taking it does not look like armour taking it', () => {
    // Only one of the two is worth going on shooting at.
    const e = fx();
    e.impact(V(), V(0, 0, 1), { barrier: 0x6a5cff });
    const [cell] = seen(e, SIGN.HEX);
    expect(cell.tint.getHex(), 'in the colour of the barrier').toBe(0x6a5cff);
    expect(cell.facing.z, 'lying on the face of it').toBeCloseTo(-1, 5);
    e.clear();
    e.impact(V(), V(0, 0, 1));
    expect(seen(e, SIGN.HEX)).toHaveLength(0);
    e.dispose();
  });
});

describe('what is drawn', () => {
  it('is one draw for every line and one for every mark, however many', () => {
    const e = fx();
    const had = e.group.children.length;
    for (let i = 0; i < 12; i++) e.impact(V(i, 0, 0), V(0, 0, 1), { type: 'magnum' });
    e.draw();
    expect(e.group.children.length).toBe(had);
    expect(e.strokes.count).toBe(live(e.sparks).length);
    expect(e.signs.count).toBe(live(e.pops).length);
    e.dispose();
  });

  it('and is nothing at all the moment it is cleared', () => {
    // A paused game draws no more frames, so what was last written stays up.
    const e = fx();
    e.impact(V(), V(0, 0, 1));
    e.draw();
    e.clear();
    expect(e.strokes.count + e.signs.count).toBe(0);
    expect(e.strokes.geo.instanceCount).toBe(0);
    e.dispose();
  });

  it('a mark that is waiting its turn is not there yet', () => {
    const e = fx();
    e.muzzle(V(), V(0, 0, 1), { type: 'sniper' });
    const waiting = live(e.pops).filter((p) => p.wait > 0).length;
    expect(waiting, 'rings go down the barrel one after another').toBeGreaterThan(0);
    e.draw();
    expect(e.signs.count).toBe(live(e.pops).length - waiting);
    e.dispose();
  });
});

describe('dust', () => {
  it('a puff grows, rises and fades away', () => {
    const e = fx();
    const p = e.dust(V(0, 0, 0), V(0, 0, 6), { scale: 1, life: 0.4 });
    const y0 = p.mesh.position.y;
    const k0 = p.mesh.scale.x;
    e.update(0.1);
    expect(p.mesh.position.y, 'up off the floor').toBeGreaterThan(y0);
    expect(p.mesh.scale.x, 'and out').toBeGreaterThan(k0);
    expect(p.mat.opacity).toBeGreaterThan(0);
    e.update(1);
    expect(p.mesh.visible).toBe(false);
    expect(p.mat.opacity, 'and it leaves nothing behind').toBe(0);
    e.dispose();
  });

  it('it drifts with whatever kicked it up', () => {
    const e = fx();
    const p = e.dust(V(), V(0, 0, 20));
    expect(p.vel.z).toBeGreaterThan(1);
    e.dispose();
  });

  it('every puff fades on its own clock', () => {
    // One shared material would fade the whole trail together, which reads
    // as a light being switched off rather than as dust settling.
    const e = fx();
    const a = e.dust(V(0, 0, 0));
    const b = e.dust(V(3, 0, 0));
    expect(a.mat).not.toBe(b.mat);
    e.dispose();
  });

  it('thins out towards what it stands on, and is not cut off by it', () => {
    // A flat card through a flat floor is a ruled line, and the twenty behind
    // a machine at a run were a flight of steps.
    const world = { ...testWorld(), surfaceAt: (x) => (x > 5 ? 8 : 0) };
    const e = new Effects(new THREE.Scene(), world, { random: new Random(3) });
    const cards = [
      e.dust(V(0, 0, 0), null, { scale: 3, life: 0.5 }),
      e.dust(V(9, 8, 0), null, { scale: 3, life: 0.5 }),
      e.plume(V(9, 8, 0), null, { scale: 3, life: 0.5 }),
    ];
    const on = [0, 8, 8];
    e.fireball(V(9, 8.5, 0), { scale: 2 });
    for (let i = 0; i < 6; i++) e.update(1 / 30);
    cards.forEach((p, i) => {
      const { uFloor, uSoft } = p.mat.userData.sits;
      expect(uFloor.value, 'a roof is a floor as well').toBe(on[i]);
      expect(uSoft.value / p.mesh.scale.x, 'in proportion, as it grows').toBeCloseTo(0.36, 5);
    });
    for (const p of cards.slice(0, 2)) {
      const { uFloor } = p.mat.userData.sits;
      expect(p.mesh.position.y - uFloor.value, 'and most of it is above ground')
        .toBeGreaterThanOrEqual(p.mesh.scale.x * 0.3 - 1e-6);
    }
    const lit = e.glows.filter((g) => g.life > 0);
    expect(lit.length).toBeGreaterThan(0);
    for (const g of lit) expect(g.mat.userData.sits.uFloor.value).toBe(8);

    // What the shader is given to do it with, in every place it is needed.
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.basic.vertexShader,
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    };
    cards[0].mat.onBeforeCompile(shader);
    expect(shader.uniforms.uFloor).toBe(cards[0].mat.userData.sits.uFloor);
    expect(shader.vertexShader).toContain('vUp = (modelMatrix');
    expect(shader.fragmentShader).toContain('smoothstep(0.0, uSoft, vUp - uFloor)');
    expect(cards[0].mat.customProgramCacheKey()).toBe(lit[0].mat.customProgramCacheKey());
    e.dispose();
  });

  it('faces the camera, or it is not there at all', () => {
    const e = fx();
    const p = e.dust(V(0, 0, 0));
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(10, 6, 10);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    e.faceCamera(cam);
    const face = V(0, 0, 1).applyQuaternion(p.mesh.quaternion);
    const toCam = cam.position.clone().sub(p.mesh.position).normalize();
    expect(face.dot(toCam)).toBeGreaterThan(0.9);
    e.dispose();
  });
});

describe('landings', () => {
  it('throws a ring along the floor and a skirt of dust with it', () => {
    const e = fx();
    const r = e.landing(V(4, 3, -2), { scale: 2, power: 1 });
    expect(r.life).toBeGreaterThan(0);
    expect(r.mesh.position.y, 'the ring lies ON the floor, not where the hips are')
      .toBeCloseTo(0.06, 5);
    expect(e.puffs.filter((p) => p.life > 0).length).toBeGreaterThan(3);
    e.dispose();
  });

  it('a harder landing throws more of it', () => {
    const soft = fx();
    soft.landing(V(), { scale: 1, power: 0.2 });
    const hard = fx();
    hard.landing(V(), { scale: 1, power: 1 });
    expect(hard.puffs.filter((p) => p.life > 0).length)
      .toBeGreaterThan(soft.puffs.filter((p) => p.life > 0).length);
    expect(hard.rings[0].scale).toBeGreaterThan(soft.rings[0].scale);
    soft.dispose();
    hard.dispose();
  });

  it('the ring opens out and dies', () => {
    const e = fx();
    const r = e.landing(V(), { scale: 1, power: 1 });
    e.update(1 / 60);
    const first = r.mesh.scale.x;
    e.update(0.15);
    expect(r.mesh.scale.x).toBeGreaterThan(first);
    e.update(0.5);
    expect(r.mesh.visible).toBe(false);
    e.dispose();
  });
});

describe('contact shadows', () => {
  beforeEach(() => _resetIds(0));

  it('every machine gets a blot, directly underneath it', () => {
    const e = fx();
    const r = machine();
    e.track([r]);
    const blot = e.shadows.get(r);
    expect(blot, 'it got one').toBeTruthy();
    expect(blot.visible).toBe(true);
    expect(blot.position.x).toBeCloseTo(r.position.x, 5);
    expect(blot.position.z).toBeCloseTo(r.position.z, 5);
    expect(blot.position.y, 'on the floor, not on the machine').toBeCloseTo(0.03, 5);
    e.dispose();
    r.dispose();
  });

  it('it spreads and fades with height, which is how you read your altitude', () => {
    // The key light throws a real shadow, but a real shadow lands thirty
    // metres sideways and cannot answer "how far up am I". This can.
    const e = fx();
    const low = machine(0);
    e.track([low]);
    const near = { w: e.shadows.get(low).scale.x, a: e.shadows.get(low).material.opacity };

    low.body.position.y += 12;
    e.track([low]);
    const far = { w: e.shadows.get(low).scale.x, a: e.shadows.get(low).material.opacity };

    expect(far.w, 'wider').toBeGreaterThan(near.w);
    expect(far.a, 'and fainter').toBeLessThan(near.a);
    e.dispose();
    low.dispose();
  });

  it('a machine high enough has no contact left to show', () => {
    const e = fx();
    const r = machine(40);
    e.track([r]);
    expect(e.shadows.get(r).visible).toBe(false);
    e.dispose();
    r.dispose();
  });

  it('the blot is taken back when the machine goes', () => {
    const e = fx();
    const r = machine();
    e.track([r]);
    const spare = e.shadowPool.length;

    r.alive = false;
    e.track([r]);
    expect(e.shadows.has(r)).toBe(false);
    expect(e.shadowPool.length, 'and put back for the next one').toBe(spare + 1);
    e.dispose();
    r.dispose();
  });

  it('more machines than blots is a machine without one, not a crash', () => {
    const e = fx({ shadows: 1 });
    const a = machine();
    const b = machine();
    expect(() => e.track([a, b])).not.toThrow();
    expect(e.shadows.size).toBe(1);
    e.dispose();
    a.dispose();
    b.dispose();
  });
});

describe('the effects layer as a whole', () => {
  it('draws its numbers from the stream it was given', () => {
    // Sparks come off the PRESENTATION stream, so drawing more of them can
    // never move a bullet. Same seed in, same sparks out.
    const dirs = (seed) => {
      const e = new Effects(new THREE.Scene(), testWorld(), { random: new Random(seed) });
      e.impact(V(), V(0, 0, 1));
      const out = live(e.sparks).map((s) => s.vel.toArray());
      e.dispose();
      return out;
    };
    expect(dirs(11)).toEqual(dirs(11));
    expect(dirs(11)).not.toEqual(dirs(12));
  });

  it('clear leaves nothing on screen', () => {
    const e = fx();
    const r = machine();
    e.muzzle(V(), V(0, 0, 1));
    e.impact(V(), V(0, 0, 1));
    e.dust(V());
    e.landing(V(), { power: 1 });
    e.track([r]);
    expect(e.liveCount).toBeGreaterThan(0);

    e.clear();
    expect(e.liveCount).toBe(0);
    expect(e.shadows.size).toBe(0);
    const burning = [e.strokes.mesh, e.signs.mesh];
    expect(e.group.children.every((c) => !c.visible || burning.includes(c))).toBe(true);
    expect(e.strokes.count + e.signs.count).toBe(0);
    e.dispose();
    r.dispose();
  });

  it('survives being run with nothing happening', () => {
    const e = fx();
    for (let i = 0; i < 120; i++) e.update(1 / 60);
    expect(e.liveCount).toBe(0);
    expect(() => e.dispose()).not.toThrow();
  });
});

describe('smoke and blade arcs are effects too', () => {
  it('are counted, and cleared with the rest', () => {
    // Both pools were added after `clear` was written and neither was in
    // it, so smoke from the last arena hung in the next one.
    const e = fx();
    e.plume(V());
    e.slash(V(), V(1, 0, 0));
    expect(e.liveCount).toBe(2);
    e.clear();
    expect(e.liveCount).toBe(0);
    for (const p of e.plumes) expect(p.mesh.visible).toBe(false);
    e.dispose();
  });

  it('a second cut comes back the other way', () => {
    // The arm does. Two the same way running is a stamp, not a swing.
    const e = fx();
    const a = e.slash(V(), V(1, 0, 0)).roll;
    const b = e.slash(V(), V(1, 0, 0)).roll;
    expect(Math.cos(a) * Math.cos(b), 'opposite sides of the target').toBeLessThan(0);
    const [cut] = seen(e, SIGN.CUT);
    expect(cut.formTo, 'drawn from one end to the other').toBeGreaterThan(cut.form);
    e.dispose();
  });

  it('smoke has a shape before any file arrives', () => {
    const e = fx();
    for (const p of e.plumes) expect(p.mat.map, 'a bare dark square').toBeTruthy();
    e.dispose();
  });
});

describe('something going off', () => {
  /** Run `e` on, collecting what it was doing at each step. */
  const watch = (e, seconds, read) => {
    const out = [];
    for (let i = 0; i < seconds * 60; i++) { e.update(1 / 60); out.push(read()); }
    return out;
  };
  const lit = (e) => e.glows.filter((g) => g.mesh.visible).length;

  it('is a flash, then fire, then smoke, and then a mark on the floor', () => {
    const e = fx();
    e.fireball(V(0, 1, 0), { scale: 2 });
    const light = watch(e, 1, () => lit(e));
    expect(Math.max(...light)).toBeGreaterThan(3);
    expect(light.at(-1), 'the fire is out').toBe(0);
    expect(e.plumes.some((p) => p.life > 0), 'the smoke is not').toBe(true);
    watch(e, 4, () => 0);
    expect(e.plumes.some((p) => p.life > 0)).toBe(false);
    expect(e.marks.filter((m) => m.life > 0), 'and the floor stays burnt').toHaveLength(1);
    watch(e, 12, () => 0);
    expect(e.liveCount, 'but not for ever').toBe(0);
    e.dispose();
  });

  it('a machine full of ammunition goes on going off', () => {
    const last = (cook) => {
      const e = fx();
      e.fireball(V(0, 1, 0), { scale: 2, cook });
      const n = watch(e, 2, () => lit(e));
      e.dispose();
      return n.findLastIndex((x) => x > 0);
    };
    expect(last(4)).toBeGreaterThan(last(0));
  });

  it('burns what is under it, and only when it is near enough to', () => {
    const e = fx();
    expect(e.scorch(V(0, 1, 0), 2)).toBeTruthy();
    expect(e.scorch(V(0, 30, 0), 2)).toBe(null);
    e.world.surfaceAt = () => 12;
    expect(e.scorch(V(0, 13, 0), 2).mesh.position.y, 'the roof, not the street')
      .toBeCloseTo(12.02, 5);
    e.dispose();
  });

  it('never asks for more cards than there are', () => {
    // A wave going up together, which is what VOLATILE is for.
    const e = fx();
    const had = e.group.children.length;
    for (let i = 0; i < 12; i++) e.fireball(V(i * 3, 1, 0), { scale: 3, cook: 4 });
    expect(e.group.children.length).toBe(had);
    e.clear();
    expect(e.liveCount).toBe(0);
    e.dispose();
  });

  it('a ring and a shadow are on whatever is underneath, not on the street', () => {
    const e = fx();
    const m = machine(0);
    m.position.y += 12;
    e.world.surfaceAt = (x, z, from) => (from >= 12 ? 12 : 0);
    e.track([m]);
    expect(e.shadows.get(m).position.y).toBeCloseTo(12.03, 5);
    expect(e.landing(V(0, 12, 0)).mesh.position.y).toBeCloseTo(12.06, 5);
    e.dispose();
  });
});
