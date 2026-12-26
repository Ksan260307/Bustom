import * as THREE from 'three';
import { clamp01 } from '../zmf/math.js';
import { SIGN } from './Light.js';
import { TRICKS, facing, feet, gapTo, middle } from './Tricks.js';

// ============================================================
//  Rounds : what a round does that is not flying straight until it hits.
//
//  Eleven weapons came down to four things a round could be told: how fast,
//  how much it falls, whether it goes off, and whether it turns once. These
//  ten are the ones that did not fit, and each of them is a name in ACTS.
//
//  Projectiles does everything a round has in common with every other: it
//  moves it, sweeps it against machines, asks about cover and the floor, and
//  says what was hit. An act is what is asked at a few places on the way:
//
//    step     before it is moved. True means it has moved itself, and there is
//             nothing left to do with it this time
//    touch    it has reached somebody, and has not hurt them. True means that
//             it is not going to
//    struck   it has just hurt somebody. True means it goes on existing, and
//             'on' that it goes on through them and into whoever is next
//    landed   it has come up against cover, the floor or the edge. True means
//             the same
//    spent    it has run out of time
//    burns    what it goes off with is the colour of the round, and not fire
//    draw     instead of a line of light, or as well as one
//
//  Everything in here but `draw` is the fight, and two machines in a match
//  have to come to the same answer: no clocks, and no dice that were not
//  handed over. What an act has to remember is on the round (`stage`, `after`,
//  `met`) and goes in the match's fingerprint: see StateHash.js.
// ============================================================

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _side = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);

export const ACTS = {
  // The other twenty-nine: see Tricks.js.
  ...TRICKS,

  // ------------------------------------------------------------ gathered
  charge: {
    // A whole one goes on through. See WeaponSystem._gather.
    struck: (pool, s) => (s.stage === 1 ? 'on' : false),
  },

  // ------------------------------------------------------------ the stake
  pile: {
    struck: (pool, s, t, at) => {
      pool.mark('slam', at, { scale: 3.8, color: s.color, dir: s.velocity });
      return 'on';
    },
    landed: (pool, s, at) => {
      pool.mark('slam', at, { scale: 1.7, color: s.color, dir: s.velocity });
      return false;
    },
    /** Out of the gun as a solid thing, and it stops dead where it ends. */
    draw(pool, s) {
      const at = s.mesh.position;
      const k = s.shown;
      pool.strokes.add(s.origin, at, s.tint, k * 3.6, 1, 0.6, 0.7, 0);
      pool.strokes.add(s.origin, at, s.tint, k * 1.5, 1, 1, 1, 0);
      pool.strokes.add(at, at, s.tint, k * 5.5, 0.9, 1);
      pool.signs.add(SIGN.HEX, s.origin, s.tint, k * 3, 0.9, 0.12, 0, _v.copy(s.velocity).normalize());
      return true;
    },
  },

  // ------------------------------------------------------------ along the floor
  wave: {
    step(pool, s, dt, targets) {
      const at = s.mesh.position;
      const w = s.spec;
      const from = _a.copy(at);
      at.addScaledVector(s.velocity, dt);
      const floor = pool.floorAt(at) + 0.05;
      if (s.stage === 0) {
        // Down off the gun first, and it does nothing until it is there.
        at.y = Math.max(floor, at.y - w.drop * dt);
        if (at.y > floor) return true;
        s.stage = 1;
        s.after = 0;
        pool.mark('slam', at, { scale: 1.5, color: s.color, dir: UP });
      }
      at.y = floor;
      s.after += dt;
      _dir.copy(s.velocity).setY(0).normalize();
      _side.set(_dir.z, 0, -_dir.x);
      const half = waveHalf(s);
      for (const t of pool.foes(s, targets)) {
        if (s.met.includes(t)) continue;
        const wide = t.hitRadius ?? t.radius;
        _v.copy(t.position).sub(from);
        const along = _v.dot(_dir);
        if (along < -wide || along > wide + from.distanceTo(at) + s.radius) continue;
        if (Math.abs(_v.dot(_side)) > half + wide) continue;
        if (feet(t) > floor + w.high) continue;
        s.met.push(t);
        _w.copy(t.position).addScaledVector(_dir, -wide).setY(Math.max(floor + 0.6, feet(t) + 0.8));
        pool.strike(s, t, _w);
        pool.mark('slam', _w, { scale: 1.6, color: s.color, dir: UP });
      }
      if (pool.world?.blocksAt?.(_w.copy(at).setY(floor + 0.7))) {
        pool.wear(_w, s.damage);
        pool.report(s, _w);
        pool.mark('slam', _w, { scale: 1.6, color: s.color, dir: UP });
        pool.kill(s);
        return true;
      }
      if (pool.outside(at)) { pool.kill(s); return true; }
      // Every seven metres or so, and off the round's own distance rather than
      // a clock: what is thrown up is where it has been.
      if (Math.floor(s.after * 9) !== Math.floor((s.after - dt) * 9)) {
        for (const k of [-0.6, 0.6]) {
          pool.mark('dust', _w.copy(at).addScaledVector(_side, half * k), { scale: 1.5, dir: s.velocity });
        }
      }
      return true;
    },
    /** A crest of standing light, bowed the way it is going. */
    draw(pool, s) {
      if (s.stage === 0) return false;
      const at = s.mesh.position;
      const half = waveHalf(s);
      const left = clamp01(s.life / 0.3);
      const high = s.spec.high * 1.5 * (0.4 + 0.6 * clamp01(s.after / 0.15)) * (0.45 + 0.55 * left);
      _dir.copy(s.velocity).normalize();
      _side.set(_dir.z, 0, -_dir.x);
      const n = 5;
      for (let i = -n; i <= n; i++) {
        const u = i / n;
        // Never still, and never two next to each other the same.
        const lick = 0.72 + 0.28 * Math.sin(pool.clock * 41 + i * 2.3);
        _a.copy(at).addScaledVector(_side, u * half).addScaledVector(_dir, -u * u * half * 0.5);
        _b.copy(_a).addScaledVector(_dir, 0.5 + 0.5 * lick);
        _b.y += high * (1 - 0.55 * u * u) * lick;
        pool.strokes.add(_a, _b, s.tint, half * 0.3, left * 0.85, 0.12, 0.9);
        // What it leaves on the floor behind it.
        _b.copy(_a).addScaledVector(_dir, -(2.4 + 2.6 * lick));
        if (i % 2 === 0) pool.strokes.add(_b, _a, s.tint, 0.55, 0.8 * left, 0.1);
      }
      // The lip of it, one bright line from end to end.
      for (let i = -3; i < 3; i++) {
        for (const [out, u] of [[_a, i / 3], [_b, (i + 1) / 3]]) {
          out.copy(at).addScaledVector(_side, u * half).addScaledVector(_dir, 0.7 - u * u * half * 0.5);
          out.y += high * (0.86 - 0.5 * u * u);
        }
        pool.strokes.add(_a, _b, s.tint, 0.34, left, 0.8, 1, 1);
      }
      pool.signs.add(SIGN.GLOW, _a.copy(at).setY(at.y + 0.1), s.tint, half * 1.5, 0.5 * left, 0, 0, UP);
      return true;
    },
  },

  // ------------------------------------------------------------ and stays there
  mine: {
    step(pool, s, dt, targets) {
      if (s.stage === 0) return false;
      const at = s.mesh.position;
      // Whatever it was stuck to has gone.
      if (s.stage === 2 && !pool.world?.blocksAt?.(_w.copy(at).addScaledVector(s.on, -0.4))) {
        s.stage = 0;
        s.gravity = s.held;
        return true;
      }
      s.after = Math.max(0, s.after - dt);
      if (s.after > 0) return true;
      for (const t of pool.foes(s, targets)) {
        if (gapTo(at, t) > s.spec.near) continue;
        pool.detonate(s, at, targets);
        pool.kill(s);
        return true;
      }
      return true;
    },
    landed(pool, s, at, from, what) {
      if (what === 'edge') return false;
      s.on.copy(UP);
      if (what === 'cover') {
        if (!facing(pool.world, from, at, s.on)) s.on.copy(UP);
        at.copy(from);
      }
      s.stage = what === 'cover' ? 2 : 1;
      s.held = s.gravity;
      s.gravity = 0;
      s.velocity.set(0, 0, 0);
      s.after = s.spec.arms;
      s.tail.copy(at);
      // The oldest of theirs makes room for it.
      const mine = pool.pool.filter((o) => o.life > 0 && o.stage > 0 && o.act === s.act && o.owner === s.owner);
      if (mine.length > s.spec.most) {
        pool.kill(mine.reduce((x, y) => (y.life < x.life ? y : x)));
      }
      return true;
    },
    spent: (pool, s) => pool.mark('puff', s.mesh.position, { scale: 0.8 }),
    draw(pool, s) {
      const at = s.mesh.position;
      const k = s.shown * 2.4;
      if (s.stage === 0) {
        _q.setFromAxisAngle(_v.set(s.velocity.z, 0.3, -s.velocity.x).normalize(), s.life * 9);
        pool.solid('mine', at, _q, k);
        pool.strokes.add(_a.copy(at).addScaledVector(s.velocity, -0.09), at, s.tint, k * 2, 0.9, 0.45);
        return true;
      }
      _q.setFromUnitVectors(UP, s.on);
      pool.solid('mine', _a.copy(at).addScaledVector(s.on, k * 0.3), _q, k);
      const live = s.after <= 0;
      const beat = live ? Math.max(0, Math.sin(pool.clock * 7 + at.x)) ** 6 : 1;
      _a.copy(at).addScaledVector(s.on, k * 0.75);
      pool.strokes.add(_a, _a, s.tint, k * (1.1 + beat * 1.7), 0.5 + beat * 0.5, 0.9);
      // How near is too near, for whoever has to walk past it.
      if (live) {
        _a.copy(at).addScaledVector(s.on, 0.08);
        pool.signs.add(SIGN.RING, _a, s.tint, s.spec.near * 1.16, 0.3 + 0.35 * beat, 0.05, 0, s.on);
      }
      return true;
    },
  },

  // ------------------------------------------------------------ out and back
  chakram: {
    step(pool, s, dt) {
      const at = s.mesh.position;
      const w = s.spec;
      if (s.stage === 0) {
        s.speed -= w.brake * dt;
        if (s.speed <= w.stops) comeBack(pool, s);
        else s.velocity.setLength(s.speed);
        return false;
      }
      const o = s.owner;
      if (!o?.alive) { pool.mark('puff', at, { scale: 0.7 }); pool.kill(s); return true; }
      middle(o, _w).sub(at);
      const far = _w.length();
      s.speed = Math.min(w.back, s.speed + w.brake * 1.5 * dt);
      if (far < (o.radius ?? 1) + s.radius + s.speed * dt) {
        o.weapons?.caught?.(s.gun);
        pool.mark('ring', at, { scale: 1.6, color: s.color, dir: _w });
        pool.kill(s);
        return true;
      }
      s.velocity.copy(_w).multiplyScalar(s.speed / Math.max(1e-3, far));
      return false;
    },
    struck: () => 'on',
    landed(pool, s, at, from, what) {
      if (s.stage === 0) {
        at.copy(from);
        pool.report(s, at);
        comeBack(pool, s);
        return true;
      }
      // On its way home it will follow the floor, and not go through a wall.
      if (what === 'floor') { at.y += 0.12; return true; }
      return what === 'edge';
    },
    draw(pool, s) {
      const at = s.mesh.position;
      const k = s.shown * 2.6;
      const spin = pool.clock * 26;
      // Leaning, the way a thrown disc does, and enough of it to be a ring from
      // behind: flat, whoever threw it is looking at the edge of a plate.
      _dir.copy(s.velocity).normalize();
      _side.crossVectors(UP, _dir);
      if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
      _q.setFromAxisAngle(_side, -0.55);
      _q.premultiply(_q2.setFromAxisAngle(_dir, 0.45 * (s.stage ? -1 : 1)));
      _n.copy(UP).applyQuaternion(_q);
      _q2.setFromAxisAngle(UP, spin);
      pool.solid('disc', at, _q.multiply(_q2), k);
      pool.signs.add(SIGN.RING, at, s.tint, k * 1.75, 1, 0.13, spin, _n);
      pool.signs.add(SIGN.RING, at, s.tint, k * 1.15, 0.8, 0.09, 0, _n);
      pool.signs.add(SIGN.GLOW, at, s.tint, k * 1.9, 0.3);
      // Two edges of it leave a line, one from each side.
      const back = Math.min(5, s.speed * 0.06);
      for (const i of [-1, 1]) {
        _a.copy(at).addScaledVector(_side, i * k * 1.25);
        _b.copy(_a).addScaledVector(_dir, -back);
        pool.strokes.add(_b, _a, s.tint, k * 0.55, 0.9, 0.5);
      }
      return true;
    },
  },

  // ------------------------------------------------------------ off the walls
  bouncer: {
    landed(pool, s, at, from, what) {
      if (s.stage >= s.spec.times) return false;
      if (what === 'floor') _n.copy(UP);
      else if (what === 'edge') _n.set(-at.x, 0, -at.z).normalize();
      else if (!facing(pool.world, from, at, _n)) return false;
      const into = s.velocity.dot(_n);
      if (into >= 0) return what === 'edge';
      if (what === 'cover') pool.wear(at, s.damage);
      if (what !== 'floor') at.copy(from);
      s.velocity.addScaledVector(_n, -2 * into);
      s.stage++;
      s.damage *= s.spec.gains;
      s.shown *= 1.13;
      s.tail.copy(at);
      s.met.length = 0;
      pool.report(s, at);
      pool.mark('ring', at, { scale: 1 + 0.35 * s.stage, color: s.color, dir: _n });
      return true;
    },
  },

  // ------------------------------------------------------------ opens overhead
  cluster: {
    step(pool, s, dt) {
      s.after -= dt;
      if (s.after > 0) return false;
      open(pool, s);
      return true;
    },
    struck: (pool, s) => { open(pool, s); return true; },
    landed: (pool, s, at, from) => { at.copy(from); open(pool, s); return true; },
    spent: (pool, s) => open(pool, s),
  },

  // ------------------------------------------------------------ pulls
  vortex: {
    /** What it goes off in is its own colour, and not fire. */
    burns: true,
    step(pool, s, dt, targets) {
      const at = s.mesh.position;
      const w = s.spec;
      const foes = pool.foes(s, targets);
      if (s.stage === 0) {
        // As near as it is going to get, or near enough.
        const near = Math.min(Infinity, ...foes.map((t) => gapTo(at, t)));
        if (near < w.opens || (near > s.closest && s.closest < w.reach * 0.6)) gape(pool, s);
        s.closest = Math.min(s.closest, near);
        return false;
      }
      s.after -= dt;
      if (s.after <= 0) {
        pool.detonate(s, at, targets);
        pool.kill(s);
        return true;
      }
      for (const t of foes) {
        middle(t, _w);
        _dir.copy(at).sub(_w);
        const far = _dir.length();
        if (far > w.reach + t.radius || far < 0.4) continue;
        // Harder the nearer, and gentle again right in the middle, or it
        // throws them out of the other side.
        const k = (1 - 0.55 * clamp01(far / w.reach)) * clamp01(far / 4);
        t.body?.tug?.(_dir.divideScalar(far), w.pull * k * dt);
      }
      return true;
    },
    // It does not go into anybody. It opens.
    touch: (pool, s) => { gape(pool, s); return true; },
    landed: (pool, s, at, from) => { at.copy(from); gape(pool, s); return true; },
    spent: (pool, s) => gape(pool, s),
    draw(pool, s) {
      const at = s.mesh.position;
      const k = s.shown;
      const { strokes, signs, clock } = pool;
      const wide = s.stage === 1;
      const u = wide ? 1 - clamp01(s.after / s.spec.seconds) : 0;
      // Dark in the middle is not a thing light can be, so what is drawn is
      // everything round it, going in.
      const size = wide ? k * (2.2 + 2.6 * Math.sin(Math.min(1, u * 3) * Math.PI / 2)) * (1 - 0.75 * u ** 6) : k * 1.7;
      strokes.add(at, at, s.tint, size * 1.5, 0.95, wide ? 0.6 + 0.4 * u : 0.7);
      for (let i = 0; i < 3; i++) {
        _n.set(Math.sin(clock * 3 + i * 2.1), 0.9, Math.cos(clock * 2.3 + i * 2.1)).normalize();
        signs.add(SIGN.RING, at, s.tint, size * (1.5 + i * 0.5), 0.9 - i * 0.2, 0.12, 0, _n);
      }
      if (!wide) {
        _a.copy(at).addScaledVector(s.velocity, -0.12);
        strokes.add(_a, at, s.tint, k * 2.2, 0.8, 0.5);
        return true;
      }
      const reach = s.spec.reach * 0.62;
      for (let i = 0; i < 22; i++) {
        // In along a spiral, each on its own beat.
        const beat = (clock * (1.5 + (i % 4) * 0.22) + i * 0.137) % 1;
        const a = i * 2.399 + beat * 2.4;
        const tilt = ((i % 7) / 6 - 0.5) * 1.5;
        const r = reach * (1 - beat) ** 1.3 + size * 0.7;
        _a.set(Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt));
        _b.copy(at).addScaledVector(_a, r);
        const a2 = a - 0.32;
        _v.set(Math.cos(a2) * Math.cos(tilt), Math.sin(tilt), Math.sin(a2) * Math.cos(tilt));
        _a.copy(at).addScaledVector(_v, r + 1.1 + r * 0.16);
        strokes.add(_a, _b, s.tint, 0.24 + 0.22 * beat, clamp01(beat * 3), 0.7);
      }
      const floor = pool.floorAt(at) + 0.08;
      if (at.y - floor < s.spec.reach * 0.6) {
        signs.add(SIGN.RING, _a.set(at.x, floor, at.z), s.tint, reach * (1.25 - (clock * 1.4) % 1), 0.5, 0.05, 0, UP);
      }
      return true;
    },
  },

  // ------------------------------------------------------------ on a wire
  anchor: {
    step(pool, s, dt) {
      const o = s.owner;
      if (!o?.alive) { pool.kill(s); return true; }
      if (s.stage === 0) return false;
      const t = s.target;
      const at = s.mesh.position;
      // A dash is what gets off it, whichever of the two does it.
      const slipped = (t?.body?.dashFlash ?? 0) > 0.9 || (o.body?.dashFlash ?? 0) > 0.9;
      s.after -= dt;
      if (!t?.alive || slipped || s.after <= 0) {
        if (slipped) pool.mark('ring', at, { scale: 1.8, color: s.color, dir: UP });
        pool.kill(s);
        return true;
      }
      middle(t, at);
      middle(o, _w);
      _dir.copy(_w).sub(at);
      const far = _dir.length();
      if (far - t.radius - o.radius < s.spec.near) { pool.kill(s); return true; }
      reel(s, t, o, _dir.divideScalar(far), s.spec.pull * dt);
      return true;
    },
    struck(pool, s, t) {
      const o = s.owner;
      if (!o?.alive || !t.alive) return false;
      s.stage = 1;
      s.target = t;
      s.after = s.spec.seconds;
      s.life = s.spec.seconds + 1;
      _dir.copy(middle(o, _w)).sub(middle(t, _a)).normalize();
      reel(s, t, o, _dir, s.spec.snatch);
      s.velocity.copy(_dir).multiplyScalar(-1);
      return true;
    },
    draw(pool, s) {
      const o = s.owner;
      if (!o) return true;
      const at = s.mesh.position;
      const gun = s.gun?.node?.plate;
      if (gun) gun.getWorldPosition(_a); else _a.copy(s.origin);
      const taut = s.stage === 1;
      _dir.copy(at).sub(_a);
      const far = Math.max(0.1, _dir.length());
      _dir.divideScalar(far);
      const k = s.shown * 1.5;
      _q.setFromUnitVectors(FORWARD, _dir);
      pool.solid('hook', at, _q, k);
      pool.strokes.add(_a, at, s.tint, taut ? 0.3 : 0.2, 1, taut ? 1 : 0.4, 1, 1);
      // Links, going out with it and coming in with whoever is on it.
      const n = Math.min(26, Math.ceil(far / 1.4));
      const run = (pool.clock * (taut ? -7 : 5)) % 1;
      for (let i = 0; i < n; i++) {
        const u = ((i + run + 1) % n) / n;
        _b.copy(_a).addScaledVector(_dir, u * far);
        _v.copy(_b).addScaledVector(_dir, 0.5);
        pool.strokes.add(_b, _v, s.tint, 0.34, 0.9, 0.8, 1, 1);
      }
      if (taut) pool.signs.add(SIGN.RING, at, s.tint, 2.2 + Math.sin(pool.clock * 30) * 0.25, 0.7, 0.1);
      return true;
    },
  },

  // ------------------------------------------------------------ from above
  orbital: {
    step(pool, s, dt, targets) {
      if (s.stage === 1) return true;
      s.after -= dt;
      if (s.after > 0) return true;
      s.stage = 1;
      s.life = s.spec.burns;
      s.maxLife = s.life;
      const at = s.mesh.position;
      for (const t of pool.foes(s, targets)) {
        const wide = t.hitRadius ?? t.radius;
        if (Math.hypot(t.position.x - at.x, t.position.z - at.z) > s.spec.wide + wide) continue;
        _w.copy(t.position).setY(t.position.y + (t.hitOffsetY ?? 0) + (t.hitHalfHeight ?? 0));
        // Outward along the floor, from wherever it came down beside them.
        s.velocity.set(t.position.x - at.x, -2, t.position.z - at.z);
        pool.strike(s, t, _w);
      }
      s.velocity.set(0, 0, 0);
      pool.wear(_w.copy(at).setY(at.y + 1), s.damage);
      pool.mark('pillar', at, { scale: s.spec.wide, color: s.color });
      return true;
    },
    draw(pool, s) {
      const at = s.mesh.position;
      const wide = s.spec.wide;
      const { strokes, signs, clock } = pool;
      _a.copy(at).setY(at.y + 0.1);
      _b.copy(at).setY(at.y + 130);
      if (s.stage === 0) {
        const u = 1 - clamp01(s.after / s.spec.delay);
        // Closing on the place it will come down, and there when it does.
        signs.add(SIGN.RING, _a, s.tint, wide * 1.16, 0.95, 0.09, 0, UP);
        signs.add(SIGN.RING, _a, s.tint, wide * (3.4 - 2.24 * u), 0.35 + 0.65 * u, 0.05, 0, UP);
        signs.add(SIGN.HEX, _a, s.tint, wide * 0.62, 0.4 + 0.6 * u, 0.09, clock * 3, UP);
        signs.add(SIGN.GLOW, _a, s.tint, wide * 1.5, 0.25 + 0.5 * u, 0, 0, UP);
        strokes.add(_b, _a, s.tint, 0.16 + 0.3 * u * u, 0.35 + 0.65 * u, 0.6, 1, 1);
        return true;
      }
      const left = clamp01(s.life / s.maxLife);
      const k = wide * (0.35 + 0.65 * Math.sqrt(left)) * (1 + 0.05 * Math.sin(clock * 90));
      strokes.add(_b, _a, s.tint, k * 1.5, 0.35 * left, 0, 1, 1);
      strokes.add(_b, _a, s.tint, k, left, 0.4, 1, 1);
      strokes.add(_b, _a, s.tint, k * 0.62, left, 1, 1, 1);
      for (let i = 0; i < 5; i++) {
        const y = ((clock * 5 + i / 5) % 1);
        _v.copy(at).setY(at.y + 60 * (1 - y));
        _w.copy(_v).setY(_v.y + 14);
        strokes.add(_w, _v, s.tint, k * 1.15, 0.6 * left, 0.8);
      }
      signs.add(SIGN.GLOW, _a, s.tint, wide * 2.6, left, 0, 0, UP);
      return true;
    },
  },
};

const waveHalf = (s) => s.spec.wide * (0.45 + 0.55 * clamp01(s.after / s.spec.opens));

/** A disc has gone as far as it is going. Everybody is fair game again. */
function comeBack(pool, s) {
  s.stage = 1;
  s.speed = s.spec.stops;
  s.met.length = 0;
  s.origin.copy(s.mesh.position);
  s.life = Math.max(s.life, 4);
  pool.mark('ring', s.mesh.position, { scale: 1.2, color: s.color, dir: s.velocity });
}

/** A vortex opens where it is. */
function gape(pool, s) {
  if (s.stage === 1) return;
  s.stage = 1;
  s.after = s.spec.seconds;
  s.life = s.spec.seconds + 1;
  s.velocity.set(0, 0, 0);
  pool.mark('ring', s.mesh.position, { scale: 5, color: s.color, dir: UP });
}

/** Two on one wire, and each of them moves by how much of it the other is. */
function reel(s, t, o, toOwner, dv) {
  const mt = t.stats?.mass ?? 1;
  const mo = o.stats?.mass ?? 1;
  const share = mo / Math.max(1e-6, mt + mo);
  t.body?.tug?.(toOwner, 2 * dv * share, true);
  o.body?.tug?.(_n.copy(toOwner).negate(), 2 * dv * (1 - share), true);
}

/**
 * A shell comes apart: one straight down and the rest in a ring round it,
 * evenly, because what lands is meant to be a matter of where you are and not
 * of luck.
 */
function open(pool, s) {
  const w = s.spec;
  const at = _a.copy(s.mesh.position);
  const { owner, color, type, heft } = s;
  _side.copy(s.velocity).multiplyScalar(0.18);
  _side.y = -w.drop;
  pool.mark('burst', at, { scale: 1.5, color });
  pool.kill(s);
  for (let i = 0; i < w.count; i++) {
    const a = i * 2.399963;
    const r = w.out * Math.sqrt(i / Math.max(1, w.count - 1));
    _dir.copy(_side);
    _dir.x += Math.cos(a) * r;
    _dir.z += Math.sin(a) * r;
    pool.spawn({
      position: at, direction: _dir, speed: _dir.length(), life: w.life, damage: w.damage,
      radius: w.radius, color, kind: 'grenade', gravity: 30, blast: w.blast, owner, type, heft,
    });
  }
}
