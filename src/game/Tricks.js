import * as THREE from 'three';
import { STAGGER } from '../core/constants.js';
import { clamp01 } from '../zmf/math.js';
import { SIGN } from './Light.js';
import { blow } from './Gear.js';
import { sameSide } from './Sides.js';

// ============================================================
//  Tricks : what the last twenty-nine weapons do.
//
//  The same thing Rounds.js is and read by the same few places in Projectiles
//  (see the top of that), with one more word in it:
//
//    bound    it is not a round. It is a swing, a flame, a wall: something
//             that belongs to whoever is doing it, and cannot be shot down,
//             parried or blown away
//
//  Everything somebody is hurt by in here is a multiple of `s.damage`, which
//  already has whoever fired it in it.
//
//  All of it but `draw` is the fight: no clocks and no dice.
// ============================================================

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _p = new THREE.Vector3();
const _side = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _out = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(0, 0, 1);
const _tint = new THREE.Color();
/** What a flame is by the time it is going out. */
const EMBER = new THREE.Color(0xc01800);
/** And what it is at the bottom of it. */
const HOT = new THREE.Color(0xffa030);

// ---------------------------------------------------------- where things are

/** Where the middle of a machine is, as far as being hit goes. */
export const middle = (t, out) => out.copy(t.position).setY(t.position.y + (t.hitOffsetY ?? 0));
/** How far down it goes. */
export const feet = (t) => t.position.y + (t.hitOffsetY ?? 0) - (t.hitHalfHeight ?? 0) - (t.hitRadius ?? t.radius);
/** From here to the outside of it. */
export const gapTo = (at, t) => at.distanceTo(middle(t, _v)) - t.radius;

/**
 * Which way the surface faces that something going from `from` to `at` came up
 * against: the side of the box it is least far inside of.
 */
export function facing(world, from, at, out) {
  let best = Infinity;
  for (const box of world?.colliders ?? []) {
    if (!box.containsPoint(at)) continue;
    for (const k of ['x', 'y', 'z']) {
      // Only a side it could have come in by.
      const lo = at[k] - box.min[k];
      const hi = box.max[k] - at[k];
      if (from[k] <= box.min[k] + 1e-3 && lo < best) { best = lo; out.set(0, 0, 0)[k] = -1; }
      if (from[k] >= box.max[k] - 1e-3 && hi < best) { best = hi; out.set(0, 0, 0)[k] = 1; }
    }
  }
  return best < Infinity;
}

const _ray = new THREE.Ray();
/** Nothing solid between the two of them. */
function clear(world, a, b) {
  _ray.origin.copy(a);
  _ray.direction.copy(b).sub(a);
  const far = _ray.direction.length();
  if (far < 1e-3) return true;
  _ray.direction.divideScalar(far);
  for (const box of world?.colliders ?? []) {
    if (box.containsPoint(a)) return false;
    if (_ray.intersectBox(box, _p) && _p.distanceTo(a) < far - 0.2) return false;
  }
  return true;
}

/** Where the gun is, for something nobody has let go of. */
function gunAt(s, out) {
  const plate = s.gun?.node?.plate;
  return plate ? plate.getWorldPosition(out) : middle(s.owner, out);
}

/** Along the floor. */
const flat = (v) => { v.y = 0; return v.lengthSq() > 1e-8 ? v.normalize() : v.set(0, 0, 1); };
const wideOf = (t) => t.hitRadius ?? t.radius;
const longer = (s) => s.owner?.gear?.mods.edge ?? 1;
/** Whoever is doing this has been knocked out of doing it. */
const undone = (s) => !s.owner?.alive || (s.owner.body?.stagger ?? 0) > STAGGER.fireBlock;

/** The place on the outside of somebody that faces the way this came from. */
const skinOf = (t, dir, out) => middle(t, out).addScaledVector(dir, -wideOf(t) * 0.9);

/** Hurt somebody with something that is not the round itself arriving. */
function hurt(pool, s, t, n, dir, { heft = s.heft, blast = false, glare = 1, at = null } = {}) {
  const where = at ?? skinOf(t, dir, new THREE.Vector3());
  const from = s.owner?.position ?? s.origin;
  const came = blow(s.owner, t, n, where, {
    type: s.type, range: from.distanceTo(where), dir: _out.copy(dir), heft, blast, glare,
  });
  pool.hits.push({
    position: where.clone(), robot: t, damage: came, color: s.color, dir: dir.clone(), radius: s.radius, type: s.type, by: s.owner,
  });
  return came;
}

/** Something going off, to be seen. */
const seen = (pool, at, radius, tint = null) => pool.hits.push({ position: at.clone(), robot: null, damage: 0, blast: radius, tint });

/** Everybody within `radius` of a place, less the further off they are. */
function around(pool, s, at, radius, n, targets, more = {}) {
  let caught = 0;
  for (const t of pool.foes(s, targets)) {
    const d = Math.max(0, gapTo(at, t));
    if (d > radius) continue;
    _dir.copy(t.position).sub(at);
    if (_dir.lengthSq() < 1e-6) _dir.copy(UP);
    _dir.normalize();
    more.each?.(t, d);
    hurt(pool, s, t, n * (1 - 0.65 * clamp01(d / radius)) * (more.worth?.(t) ?? 1), _dir.clone(), { blast: true });
    caught++;
  }
  return caught;
}

/** A round of the other side's that is still on its way, and can be stopped. */
const loose = (o, s) => o.life > 0 && o.owner && o !== s && o.owner !== s.owner && !sameSide(o.owner, s.owner)
  && !o.does?.bound && o.velocity.lengthSq() > 4;

/** Something this one lets off, that is not to be charged for its owner twice. */
function child(pool, s, more) {
  const scale = s.owner?.damageScale ?? 1;
  return pool.spawn({ color: s.color, owner: s.owner, type: s.type, heft: s.heft, ...more, damage: more.damage / scale });
}

/** Stuck to a machine: where on it, and there from now on. */
function stick(s, t) {
  s.stage = 1;
  s.target = t;
  s.velocity.set(0, 0, 0);
  s.gravity = 0;
  s.on.copy(s.mesh.position).sub(t.position);
  if (t.body?.quaternion) s.on.applyQuaternion(_q.copy(t.body.quaternion).invert());
}
function stuckAt(s) {
  s.mesh.position.copy(s.on);
  if (s.target.body?.quaternion) s.mesh.position.applyQuaternion(s.target.body.quaternion);
  return s.mesh.position.add(s.target.position);
}
/** ...or to a wall, or the floor. */
function rest(pool, s, at, from, what) {
  s.on.copy(UP);
  if (what === 'cover') {
    if (!facing(pool.world, from, at, s.on)) s.on.copy(UP);
    at.copy(from);
  }
  s.stage = 2;
  s.velocity.set(0, 0, 0);
  s.gravity = 0;
}

/** Go off where it is, with everything it has. */
function goOff(pool, s, targets) {
  pool.detonate(s, s.mesh.position, targets);
  pool.mark('ring', s.mesh.position, { scale: s.blast.radius * 0.45, color: s.color, dir: UP });
  pool.kill(s);
}

/** Which way round a machine is standing, flat. */
const noseOf = (t, out) => flat(out.copy(t.body?.forward ?? FORWARD));

// ---------------------------------------------------------- how some are drawn

/** A flame standing on the floor, or coming out of something. */
function lick(pool, s, at, dir, long, wide, k, i) {
  const beat = 0.7 + 0.3 * Math.sin(pool.clock * (17 + (i % 5) * 3) + i * 2.1);
  // Widest at the foot, and to a point: the other way up it is a lollipop.
  _b.copy(at).addScaledVector(dir, long * beat);
  pool.strokes.add(_b, at, s.tint, wide, 0.75 * k, 0.3, 0);
  _b.copy(at).addScaledVector(dir, long * beat * 0.6);
  pool.strokes.add(_b, at, HOT, wide * 0.6, 0.9 * k, 0.8, 0);
  // And coming off the top of it, on its way out.
  const u = (pool.clock * 1.7 + i * 0.317) % 1;
  _b.copy(at).addScaledVector(dir, long * (0.5 + 1.1 * u));
  _tint.copy(s.tint).lerp(EMBER, u);
  pool.signs.add(SIGN.GLOW, _b, _tint, wide * (0.9 + 0.8 * u), 0.55 * (1 - u) * k);
}

/** A blinking body stuck to something, with the light going faster and faster. */
function drawBomb(pool, s, quick, size = 2.1) {
  const at = s.mesh.position;
  const k = s.shown * size;
  if (s.stage === 0) _q.setFromAxisAngle(_v.set(s.velocity.z, 0.4, -s.velocity.x).normalize(), s.life * 9);
  else _q.setFromUnitVectors(UP, s.stage === 2 ? s.on : UP);
  pool.solid('bomb', at, _q, k);
  const beat = Math.max(0, Math.sin(pool.clock * quick)) ** 4;
  pool.strokes.add(at, at, s.tint, k * (2 + beat * 2.4), 0.45 + beat * 0.55, 0.8);
  if (s.stage === 0) pool.strokes.add(_a.copy(at).addScaledVector(s.velocity, -0.07), at, s.tint, k * 1.6, 0.8, 0.4);
  return beat;
}

/** A place that is dangerous, drawn on the floor under it. */
const warn = (pool, s, at, wide, k) => {
  _c.set(at.x, pool.floorAt(at) + 0.1, at.z);
  pool.signs.add(SIGN.RING, _c, s.tint, wide * 1.16, k, 0.05, 0, UP);
};

export const TRICKS = {
  // ============================================================ 撃つ

  needle: {
    /** Three of them in somebody, and they go. */
    struck(pool, s, t, at, targets) {
      if (!t.alive) return false;
      stick(s, t);
      s.life = s.spec.seconds;
      s.maxLife = s.life;
      const stuck = pool.pool.filter((o) => o.life > 0 && o.act === s.act && o.stage === 1 && o.target === t && o.owner === s.owner);
      if (stuck.length < s.spec.needs) return true;
      _dir.copy(t.position).sub(s.origin).normalize();
      const n = s.damage * s.spec.bursts;
      const where = at.clone();
      hurt(pool, s, t, n, _dir.clone(), { at: where, heft: 1.5 });
      seen(pool, where, 2.6, s.color);
      pool.mark('burst', where, { scale: 2.4, color: s.color, dir: _dir });
      for (const o of stuck) if (o !== s) pool.kill(o);
      return false;
    },
    step(pool, s) {
      if (s.stage === 0) return false;
      if (!s.target?.alive) { pool.kill(s); return true; }
      stuckAt(s);
      return true;
    },
    draw(pool, s) {
      if (s.stage === 0) return false;
      const at = s.mesh.position;
      _dir.copy(at).sub(s.target.position).normalize();
      _b.copy(at).addScaledVector(_dir, 1.5);
      pool.strokes.add(at, _b, s.tint, 0.26, 0.95, 1, 1);
      const beat = 0.5 + 0.5 * Math.sin(pool.clock * 14);
      pool.strokes.add(_b, _b, s.tint, 0.5 + 0.4 * beat, 0.9, 0.9);
      return true;
    },
  },

  // Three to a press. That is the trigger and not the round: see WeaponSystem.
  burst: {},

  splitter: {
    struck(pool, s, t, at) {
      shatter(pool, s, at, _dir.copy(s.velocity).normalize(), t);
      return false;
    },
    landed(pool, s, at, from, what) {
      if (what === 'edge') return false;
      if (what === 'floor') _n.copy(UP);
      else if (!facing(pool.world, from, at, _n)) return false;
      _dir.copy(s.velocity).normalize();
      _dir.addScaledVector(_n, -2 * _dir.dot(_n));
      shatter(pool, s, _w.copy(from), _dir, null);
      return false;
    },
  },
  /** One of the pieces. It is not for whoever it came out of the back of. */
  shard: {},

  railcannon: {
    bound: true,
    step(pool, s, dt, targets) {
      if (s.stage === 1) return true;
      s.stage = 1;
      const from = s.mesh.position;
      const end = _a.copy(from).addScaledVector(s.aim, s.spec.range).clone();
      for (const t of pool.foes(s, targets)) {
        const at = pool.crosses(from, end, t, s.radius);
        if (at) hurt(pool, s, t, s.damage, s.aim.clone(), { at });
      }
      // What it goes through is the worse for it.
      let inside = false;
      for (let d = 1; d < s.spec.range; d += 1.5) {
        const solid = !!pool.world?.blocksAt?.(_w.copy(from).addScaledVector(s.aim, d));
        if (solid && !inside) { pool.wear(_w, s.damage); pool.mark('burst', _w, { scale: 1.6, color: s.color, dir: s.aim }); }
        inside = solid;
      }
      s.tail.copy(end);
      return true;
    },
    draw(pool, s) {
      const u = clamp01(s.life / s.maxLife);
      const from = s.origin;
      const { strokes, clock } = pool;
      strokes.add(from, s.tail, s.tint, 2.4 * u, 0.6 * u, 0, 1, 1);
      strokes.add(from, s.tail, s.tint, 1.1 * u * u, u, 1, 1, 1);
      // The air it went through, coming apart in a spiral.
      _side.crossVectors(s.aim, UP).normalize();
      _n.crossVectors(_side, s.aim);
      for (let i = 0; i < 26; i++) {
        const d = i * 2.6;
        const a = i * 0.9 + clock * 6;
        const r = 0.5 + (1 - u) * 2.2;
        _a.copy(from).addScaledVector(s.aim, d).addScaledVector(_side, Math.cos(a) * r).addScaledVector(_n, Math.sin(a) * r);
        _b.copy(from).addScaledVector(s.aim, d + 2.6)
          .addScaledVector(_side, Math.cos(a + 0.9) * r).addScaledVector(_n, Math.sin(a + 0.9) * r);
        strokes.add(_a, _b, s.tint, 0.32, u * 0.9, 0.6, 1);
      }
      strokes.add(from, from, s.tint, 7 * u, u, 1);
      return true;
    },
  },

  drain: {
    struck(pool, s, t, at) {
      const o = s.owner;
      if (!o?.alive) return false;
      const back = s.dealt * s.spec.share;
      o.hp = Math.min(o.maxHp ?? Infinity, o.hp + back);
      pool.beamOut({ from: at, to: middle(o, _a), width: 0.5, color: s.color });
      pool.mark('ring', _a, { scale: 1.6 * (o.hitRadius ?? 1), color: s.color, dir: UP });
      return false;
    },
  },

  flak: {
    burns: true,
    step(pool, s, dt, targets) {
      const at = s.mesh.position;
      for (const t of pool.foes(s, targets)) if (gapTo(at, t) < s.spec.near) { flakGoes(pool, s, targets); return true; }
      return false;
    },
    landed(pool, s, at, from, what, targets) { at.copy(from); flakGoes(pool, s, targets); return true; },
    spent: (pool, s, targets) => flakGoes(pool, s, targets),
  },

  // ============================================================ 斬る・殴る

  lance: {
    bound: true,
    step(pool, s, dt, targets) {
      if (undone(s)) { pool.kill(s); return true; }
      const o = s.owner;
      if (s.stage === 0) {
        s.stage = 1;
        s.life = s.spec.seconds;
        s.maxLife = s.life;
        // Along the floor from the floor, and any way at all off it.
        if ((o.body?.env?.grounded ?? 1) > 0.5) flat(s.aim);
      }
      o.body?.tug?.(s.aim, s.spec.thrust * dt, true);
      const from = middle(o, s.mesh.position);
      const reach = (s.spec.reach + (o.radius ?? 1)) * longer(s);
      for (const t of pool.foes(s, targets)) {
        if (s.met.includes(t)) continue;
        if (!pool.crosses(from, _a.copy(from).addScaledVector(s.aim, reach), t, s.spec.wide)) continue;
        s.met.push(t);
        skinOf(t, s.aim, _w);
        hurt(pool, s, t, s.damage, s.aim.clone());
        pool.mark('slam', _w, { scale: 2.8, color: s.color, dir: s.aim });
      }
      return true;
    },
    draw(pool, s) {
      if (!s.owner) return true;
      const from = gunAt(s, _c);
      const u = clamp01(s.life / s.maxLife);
      const out = Math.min(1, (1 - u) * 6) * Math.min(1, u * 5);
      const reach = (s.spec.reach + (s.owner.radius ?? 1)) * longer(s) * out;
      const w = s.spec.wide * 1.7;
      _b.copy(from).addScaledVector(s.aim, reach);
      pool.strokes.add(_b, from, s.tint, w * 1.8, 0.55 * out, 0, 0.05);
      pool.strokes.add(_b, from, s.tint, w * 0.8, out, 1, 0.05);
      // The air it is pushing in front of it.
      for (let i = 0; i < 3; i++) {
        const k = ((pool.clock * 3 + i / 3) % 1);
        _a.copy(_b).addScaledVector(s.aim, -reach * k);
        pool.signs.add(SIGN.RING, _a, s.tint, w * (0.5 + 1.5 * k), out * (1 - k), 0.12, 0, s.aim);
      }
      return true;
    },
  },

  whip: {
    bound: true,
    step(pool, s, dt, targets) {
      if (undone(s)) { pool.kill(s); return true; }
      if (s.stage === 0) { s.stage = 1; s.after = 0; flat(s.aim); s.life = s.spec.seconds + 0.16; s.maxLife = s.life; }
      const was = s.after;
      s.after = Math.min(1, s.after + dt / s.spec.seconds);
      const from = middle(s.owner, s.mesh.position);
      const reach = (s.spec.reach + (s.owner.radius ?? 1)) * longer(s);
      if (was >= 1) return true;
      for (const t of pool.foes(s, targets)) {
        if (s.met.includes(t)) continue;
        middle(t, _w).sub(from);
        const wide = wideOf(t);
        if (Math.abs(_w.y) > wide + (t.hitHalfHeight ?? 0) + 4) continue;
        _w.y = 0;
        const far = _w.length();
        if (far - wide > reach) continue;
        // Round from the right to the left, and there when it gets there.
        const at = Math.atan2(_w.x * s.aim.z - _w.z * s.aim.x, _w.dot(s.aim));
        const slack = Math.min(0.6, wide / Math.max(1, far));
        const u = (at + s.spec.arc / 2) / s.spec.arc;
        if (u < -slack / s.spec.arc || u > 1 + slack / s.spec.arc || u > s.after) continue;
        if (!clear(pool.world, from, middle(t, _a))) continue;
        s.met.push(t);
        flat(_w);
        _side.set(_w.z, 0, -_w.x);
        hurt(pool, s, t, s.damage, _w.clone());
        t.body?.tug?.(_side, s.spec.drag);
      }
      return true;
    },
    draw(pool, s) {
      if (!s.owner || s.stage === 0) return true;
      const from = gunAt(s, _c);
      const reach = (s.spec.reach + (s.owner.radius ?? 1)) * longer(s);
      const left = clamp01(s.life / 0.16);
      const head = -s.spec.arc / 2 + s.spec.arc * s.after;
      const n = 14;
      // The end of it is behind the hand until the last of it, and then past.
      const lag = 1.1 * (1 - s.after) + 0.12;
      for (let ghost = 0; ghost < 3; ghost++) {
        const h = head - ghost * 0.16;
        for (let i = 0; i < n; i++) {
          for (const [out, u] of [[_a, i / n], [_b, (i + 1) / n]]) {
            const a = h - lag * u * u;
            out.copy(s.aim).applyAxisAngle(UP, a).multiplyScalar(reach * u).add(from);
            out.y += Math.sin(u * 5 + pool.clock * 30) * 0.35 * u;
          }
          const k = left * (1 - ghost * 0.33);
          pool.strokes.add(_a, _b, s.tint, 0.55 * (1.15 - i / n), k * 0.9, ghost ? 0.2 : 1, 1, 1);
        }
        if (!ghost) pool.strokes.add(_b, _b, s.tint, 2.2, left, 1);
      }
      return true;
    },
  },

  hammer: {
    bound: true,
    step(pool, s, dt, targets) {
      if (undone(s) && s.stage < 2) { pool.kill(s); return true; }
      const o = s.owner;
      if (s.stage === 0) { s.stage = 1; s.after = 0; flat(s.aim); }
      if (s.stage === 2) return true;
      s.after += dt;
      middle(o, s.mesh.position);
      const down = (o.body?.env?.grounded ?? 1) > 0.5;
      if (s.after < s.spec.wind) return true;
      if (!down && s.life > 0.35) { o.body?.tug?.(_v.set(0, -1, 0), s.spec.dive * dt, true); return true; }
      // Down.
      const at = _a.copy(o.position).addScaledVector(s.aim, s.spec.ahead + (o.radius ?? 1) * 0.5);
      at.y = pool.floorAt(at) + 0.1;
      const wide = s.spec.wide * longer(s);
      const place = at.clone();
      for (const t of pool.foes(s, targets)) {
        if (feet(t) > place.y + s.spec.high) continue;
        const d = Math.max(0, Math.hypot(t.position.x - place.x, t.position.z - place.z) - wideOf(t));
        if (d > wide) continue;
        flat(_dir.copy(t.position).sub(place));
        hurt(pool, s, t, s.damage * (1 - 0.6 * clamp01(d / wide)), _dir.clone(), { blast: true });
        t.body?.tug?.(UP, 15 * (1 - 0.5 * clamp01(d / wide)));
      }
      s.stage = 2;
      s.life = 0.3;
      s.maxLife = 0.3;
      s.tail.copy(place);
      seen(pool, place, wide * 0.55, s.color);
      pool.mark('slam', place, { scale: 5, color: s.color, dir: UP });
      pool.mark('ring', place, { scale: wide * 0.6, color: s.color, dir: UP });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        pool.mark('dust', _b.set(place.x + Math.cos(a) * wide * 0.5, place.y, place.z + Math.sin(a) * wide * 0.5), {
          scale: 2, dir: _v.set(Math.cos(a), 0.3, Math.sin(a)),
        });
      }
      return true;
    },
    draw(pool, s) {
      if (!s.owner || s.stage === 0) return true;
      const o = s.owner;
      const u = s.stage === 2 ? 1 : clamp01(s.after / s.spec.wind);
      const left = s.stage === 2 ? clamp01(s.life / s.maxLife) : 1;
      const long = 3.4 + (o.hitRadius ?? 1);
      // Up over the back and down in front, most of it in the last of it.
      const a = s.stage === 2 ? -0.75 : 1.75 - 0.75 * Math.sin(u * Math.PI * 0.5);
      gunAt(s, _c);
      _side.set(s.aim.z, 0, -s.aim.x);
      _dir.copy(s.aim).applyAxisAngle(_side, -a);
      _b.copy(_c).addScaledVector(_dir, long);
      pool.strokes.add(_c, _b, s.tint, 0.5, left, 0.7, 1, 1);
      _n.crossVectors(_side, _dir).normalize();
      // The head: a block of light across the end of it, with a face on each
      // side that is wider than it is.
      _a.copy(_b).addScaledVector(_n, -2.3);
      _b.addScaledVector(_n, 2.3);
      pool.strokes.add(_a, _b, s.tint, 2.6, 0.75 * left, 0.25, 1, 1);
      for (const end of [_a, _b]) {
        pool.signs.add(SIGN.HEX, end, s.tint, 1.7, left, 0.3, 0, _n);
        pool.signs.add(SIGN.HEX, end, s.tint, 1.05, 0.9 * left, 0.4, 0, _n);
      }
      if (s.stage === 1) warn(pool, s, _a.copy(o.position).addScaledVector(s.aim, s.spec.ahead), s.spec.wide * longer(s), 0.3 + 0.5 * u);
      return true;
    },
  },

  fist: {
    struck(pool, s, t) {
      if (!t.alive) return false;
      s.stage = 1;
      s.target = t;
      s.after = s.spec.seconds;
      s.life = s.spec.seconds + 1;
      s.aim.copy(s.velocity);
      if ((t.body?.env?.grounded ?? 1) > 0.5) s.aim.y = Math.max(0, s.aim.y);
      s.aim.normalize();
      return true;
    },
    step(pool, s, dt) {
      if (s.stage === 0) return false;
      const t = s.target;
      s.after -= dt;
      if (!t?.alive || s.after <= 0) { pool.mark('puff', s.mesh.position, { scale: 1.2 }); pool.kill(s); return true; }
      t.body?.tug?.(s.aim, s.spec.push * dt);
      middle(t, s.mesh.position).addScaledVector(s.aim, -wideOf(t));
      // What is behind them.
      middle(t, _w).addScaledVector(s.aim, wideOf(t) + 1.2);
      if (pool.world?.blocksAt?.(_w) || pool.outside(_w)) {
        hurt(pool, s, t, s.damage * s.spec.wall, s.aim.clone(), { heft: 1.8 });
        pool.wear(_w, s.damage);
        pool.mark('slam', _w, { scale: 4.5, color: s.color, dir: _n.copy(s.aim).negate() });
        pool.kill(s);
      }
      return true;
    },
    draw(pool, s) {
      const at = s.mesh.position;
      const k = s.shown * 1.5;
      _dir.copy(s.stage ? s.aim : s.velocity).normalize();
      _q.setFromUnitVectors(FORWARD, _dir);
      pool.solid('fist', at, _q, k);
      _b.copy(at).addScaledVector(_dir, -k * 1.4);
      _a.copy(_b).addScaledVector(_dir, -k * (5 + Math.sin(pool.clock * 60)));
      pool.strokes.add(_a, _b, s.tint, k * 2.2, 0.9, 0.4);
      pool.strokes.add(_a, _b, s.tint, k, 1, 1);
      return true;
    },
  },

  sawring: {
    bound: true,
    step(pool, s, dt, targets) {
      const o = s.owner;
      if (!o?.alive) { pool.kill(s); return true; }
      middle(o, s.mesh.position);
      s.after -= dt;
      if (s.after > 0) return true;
      s.after += s.spec.again;
      const reach = (s.spec.wide + (o.radius ?? 1) * 0.5) * longer(s) + s.radius;
      for (const t of pool.foes(s, targets)) {
        const far = Math.hypot(t.position.x - o.position.x, t.position.z - o.position.z) - wideOf(t);
        if (far > reach) continue;
        if (Math.abs(t.position.y - o.position.y) > (t.hitHalfHeight ?? 0) + (o.hitHalfHeight ?? 0) + 2) continue;
        flat(_dir.copy(t.position).sub(o.position));
        hurt(pool, s, t, s.damage, _dir.clone());
      }
      return true;
    },
    draw(pool, s) {
      const at = s.mesh.position;
      const born = s.maxLife - s.life;
      const r = (s.spec.wide + (s.owner?.radius ?? 1) * 0.5) * longer(s) * clamp01(born * 4) * clamp01(s.life * 4 + 0.2);
      const spin = born * s.spec.turns * Math.PI * 2;
      for (let i = 0; i < 3; i++) {
        const a = spin + (i / 3) * Math.PI * 2;
        _a.set(at.x + Math.cos(a) * r, at.y, at.z + Math.sin(a) * r);
        _q.setFromAxisAngle(UP, pool.clock * 34);
        const k = s.shown * 1.7;
        pool.solid('disc', _a, _q, k);
        pool.signs.add(SIGN.RING, _a, s.tint, k * 1.8, 1, 0.14, pool.clock * 30, UP);
        // The line it leaves, bent round with it.
        for (let j = 0; j < 4; j++) {
          const p = a - j * 0.2;
          _b.set(at.x + Math.cos(p) * r, at.y, at.z + Math.sin(p) * r);
          _c.set(at.x + Math.cos(p - 0.2) * r, at.y, at.z + Math.sin(p - 0.2) * r);
          pool.strokes.add(_c, _b, s.tint, k * 0.7 * (1 - j / 4), 0.8 * (1 - j / 4), 0.4, 1, 1);
        }
      }
      return true;
    },
  },

  parry: {
    bound: true,
    step(pool, s) {
      const o = s.owner;
      if (!o?.alive) { pool.kill(s); return true; }
      if (s.stage === 0) {
        s.stage = 1;
        o.gear?.afflict('guard', s.life, s.spec.takes, { back: s.spec.back });
      }
      const at = middle(o, s.mesh.position);
      const wide = (o.hitRadius ?? o.radius ?? 1) + s.spec.wide;
      for (const r of pool.pool) {
        if (!loose(r, s)) continue;
        _w.copy(r.mesh.position).sub(at);
        // A fast one is past this and into them between two looks at it.
        const near = _w.length() - r.velocity.length() / 60;
        if (near > wide || _w.dot(r.velocity) > 0) continue;
        const back = r.owner;
        r.owner = o;
        r.target = null;
        r.homing = false;
        r.rush = 0;
        r.closest = Infinity;
        r.met.length = 0;
        r.damage *= s.spec.gains;
        r.speed = Math.max(s.spec.speed, r.speed);
        r.life = Math.max(r.life, 1.4);
        r.maxLife = Math.max(r.maxLife, r.life);
        // To where they are, and not to where they are going: it is a gift.
        middle(back, _v).sub(r.mesh.position).normalize();
        r.velocity.copy(_v).multiplyScalar(r.speed);
        r.gravity = 0;
        r.origin.copy(r.mesh.position);
        r.tail.copy(r.mesh.position);
        s.held++;
        pool.mark('ring', r.mesh.position, { scale: 1.8, color: s.color, dir: _v });
        pool.mark('burst', r.mesh.position, { scale: 1.2, color: s.color, dir: _v });
      }
      return true;
    },
    draw(pool, s) {
      if (!s.owner) return true;
      const at = s.mesh.position;
      const u = clamp01(s.life / s.maxLife);
      const r = ((s.owner.hitRadius ?? 1) + s.spec.wide) * (0.8 + 0.2 * u);
      noseOf(s.owner, _dir);
      _a.copy(at).addScaledVector(_dir, r * 0.7);
      pool.signs.add(SIGN.HEX, _a, s.tint, r * 0.95, 0.5 + 0.5 * u, 0.08, pool.clock * 2, _dir);
      pool.signs.add(SIGN.HEX, _a, s.tint, r * 0.6, 0.7 * u, 0.1, -pool.clock * 3, _dir);
      pool.signs.add(SIGN.RING, at, s.tint, r * 1.1, 0.5 * u, 0.06, 0, UP);
      return true;
    },
  },

  // ============================================================ 爆発

  barrage: {
    bound: true,
    step(pool, s, dt, targets) {
      const at = s.mesh.position;
      if (s.stage === 0) {
        s.stage = 1;
        flat(s.velocity).multiplyScalar(s.speed);
        _dir.copy(s.velocity).normalize();
        s.after = Math.max(0.05, (s.spec.starts + (s.owner?.radius ?? 1)) / s.speed);
      }
      at.addScaledVector(s.velocity, dt);
      at.y = pool.floorAt(at) + 0.4;
      if (pool.outside(at)) { pool.kill(s); return true; }
      const walled = !!pool.world?.blocksAt?.(_w.copy(at).setY(at.y + 0.6));
      s.after -= dt;
      if (s.after > 0 && !walled) return true;
      s.after += s.spec.gap / s.speed;
      const here = at.clone();
      around(pool, s, here, s.spec.wide, s.damage, targets);
      seen(pool, here, s.spec.wide * 0.75);
      pool.wear(_w, s.damage);
      if (walled) pool.kill(s);
      return true;
    },
    draw(pool, s) {
      if (s.stage === 0) return true;
      const at = s.mesh.position;
      _dir.copy(s.velocity).normalize();
      // Where the next one is going to be, and the one after that.
      for (let i = 0; i < 3; i++) {
        _a.copy(at).addScaledVector(_dir, s.after * s.speed + i * s.spec.gap);
        _a.y = pool.floorAt(_a) + 0.1;
        pool.signs.add(SIGN.RING, _a, s.tint, s.spec.wide * (0.9 - i * 0.2), 0.8 - i * 0.25, 0.08, 0, UP);
      }
      return true;
    },
  },

  napalm: {
    struck: (pool, s, t, at) => { alight(pool, s, at); return true; },
    // It bursts as it lands, or beside somebody it would have gone past, and
    // then it burns. Without the burst, somebody who went straight through had
    // been singed.
    landed(pool, s, at, from, what, targets) {
      around(pool, s, from, s.spec.wide, s.damage, targets);
      alight(pool, s, from);
      return true;
    },
    step(pool, s, dt, targets) {
      const at = s.mesh.position;
      if (s.stage === 0) {
        if (!pool._passing(s, at, targets, s.spec.fuse)) return false;
        around(pool, s, at, s.spec.wide, s.damage, targets);
        alight(pool, s, at);
        return true;
      }
      s.after -= dt;
      if (s.after > 0) return true;
      s.after += 0.25;
      for (const t of pool.foes(s, targets)) {
        if (Math.hypot(t.position.x - at.x, t.position.z - at.z) > s.spec.wide + t.radius * 0.5) continue;
        if (feet(t) > at.y + 3.5) continue;
        t.gear?.afflict('burn', s.spec.lasts, s.damage * s.spec.burns, { type: s.type, by: s.owner });
      }
      return true;
    },
    draw(pool, s) {
      if (s.stage === 0) return false;
      const at = s.mesh.position;
      const k = clamp01(s.life / 0.6) * clamp01((s.maxLife - s.life) * 5);
      warn(pool, s, at, s.spec.wide, 0.45 * k);
      pool.signs.add(SIGN.GLOW, _c, s.tint, s.spec.wide * 1.6, 0.6 * k, 0, 0, UP);
      for (let i = 0; i < 22; i++) {
        const a = i * 2.399;
        const r = s.spec.wide * Math.sqrt((i + 0.5) / 22) * 0.95;
        _a.set(at.x + Math.cos(a) * r, at.y, at.z + Math.sin(a) * r);
        _v.set(Math.sin(pool.clock * 2 + i) * 0.25, 1, Math.cos(pool.clock * 2.3 + i) * 0.25);
        lick(pool, s, _a, _v, (3.6 - r * 0.25) * k, 1.5, k, i);
      }
      return true;
    },
  },

  remote: {
    /** It does not hurt whoever it hits. It is on them. */
    touch(pool, s, t) { stick(s, t); s.after = s.spec.arms; return true; },
    landed(pool, s, at, from, what) {
      if (what === 'edge') return false;
      rest(pool, s, at, from, what);
      s.after = s.spec.arms;
      return true;
    },
    step(pool, s, dt) {
      if (s.stage === 0) return false;
      s.after = Math.max(0, s.after - dt);
      if (s.stage === 1) {
        if (!s.target?.alive) { s.stage = 0; s.gravity = 32; return true; }
        stuckAt(s);
      }
      return true;
    },
    spent: (pool, s) => pool.mark('puff', s.mesh.position, { scale: 1 }),
    draw(pool, s) {
      drawBomb(pool, s, 6);
      if (s.stage) warn(pool, s, s.mesh.position, s.blast.radius, 0.4);
      return true;
    },
  },

  timebomb: {
    touch(pool, s, t) {
      stick(s, t);
      s.after = s.spec.seconds;
      s.life = s.spec.seconds + 1;
      pool.mark('ring', s.mesh.position, { scale: 1.6, color: s.color, dir: UP });
      return true;
    },
    landed(pool, s, at, from, what) {
      if (what === 'edge') return false;
      rest(pool, s, at, from, what);
      s.after = Math.min(1, s.spec.seconds);
      s.life = s.after + 1;
      return true;
    },
    step(pool, s, dt, targets) {
      if (s.stage === 0) return false;
      s.after -= dt;
      if (s.stage === 1) {
        if (s.target?.alive) stuckAt(s);
        // Shaken off, and it goes off there and then. It used to lie where it
        // was left until its time was up, by when nobody was near it: anybody
        // with a dash in hand took nothing at all, and an opponent always has.
        // Getting away from it is worth more than half of it, and not all.
        if (!s.target?.alive || (s.target.body?.dashFlash ?? 0) > 0.9) {
          s.after = Math.min(s.after, s.spec.shaken);
          s.stage = 2;
          s.on.copy(UP);
          s.target = null;
          pool.mark('puff', s.mesh.position, { scale: 1 });
        }
      }
      if (s.after <= 0) goOff(pool, s, targets);
      return true;
    },
    draw(pool, s) {
      const left = s.stage ? clamp01(s.after / s.spec.seconds) : 1;
      drawBomb(pool, s, 10 + 40 * (1 - left) ** 2, 2.3);
      if (s.stage) {
        const at = s.mesh.position;
        pool.signs.add(SIGN.RING, at, s.tint, 1.4 + 3.4 * left, 0.9, 0.1);
        warn(pool, s, at, s.blast.radius, 0.3 + 0.5 * (1 - left));
      }
      return true;
    },
  },

  roller: {
    touch(pool, s, t) { s.stage = 9; s.target = t; return true; },
    step(pool, s, dt, targets) {
      if (s.stage === 9) { goOff(pool, s, targets); return true; }
      // Put down and not thrown. In the air for the whole of the way there it
      // was one more grenade.
      if (s.stage === 0) {
        s.stage = 1;
        flat(s.velocity).multiplyScalar(s.speed);
        s.velocity.y = -26;
      }
      return false;
    },
    landed(pool, s, at, from, what, targets) {
      if (what === 'floor') {
        // Going by somebody is near enough. It had to run into them, and
        // nothing that rolls runs into anybody who is walking.
        if (pool._passing(s, at, targets)) { s.stage = 9; return true; }
        s.velocity.y = 0;
        // Going at what it was thrown at, along the floor.
        const pace = Math.hypot(s.velocity.x, s.velocity.z);
        if (pace > 1e-3) { s.velocity.x *= s.speed / pace; s.velocity.z *= s.speed / pace; }
        if (Math.floor(s.life * 7) !== Math.floor((s.life + 1 / 60) * 7)) pool.mark('dust', at, { scale: 1.1, dir: s.velocity });
        return true;
      }
      if (s.held >= s.spec.times) { s.stage = 9; at.copy(from); return true; }
      if (what === 'edge') _n.set(-at.x, 0, -at.z).normalize();
      else if (!facing(pool.world, from, at, _n)) return false;
      const into = s.velocity.dot(_n);
      at.copy(from);
      if (into < 0) { s.velocity.addScaledVector(_n, -2 * into); s.held++; }
      pool.report(s, at);
      return true;
    },
    spent: (pool, s, targets) => goOff(pool, s, targets),
    draw(pool, s) {
      const k = s.shown;
      _a.copy(s.mesh.position);
      _a.y += k * 0.9;
      _side.set(s.velocity.z, 0, -s.velocity.x).normalize();
      _q.setFromAxisAngle(_side, ((s.maxLife - s.life) * s.speed) / k);
      pool.solid('bomb', _a, _q, k);
      // Two bands of it lit, so it can be seen to be rolling.
      _n.copy(UP).applyQuaternion(_q);
      pool.signs.add(SIGN.RING, _a, s.tint, k * 1.5, 1, 0.16, 0, _n);
      _n.set(1, 0, 0).applyQuaternion(_q);
      pool.signs.add(SIGN.RING, _a, s.tint, k * 1.5, 0.7, 0.12, 0, _n);
      pool.signs.add(SIGN.GLOW, _a, s.tint, k * 2.2, 0.4);
      _b.copy(_a).addScaledVector(s.velocity, -0.1);
      pool.strokes.add(_b, _a, s.tint, k * 1.5, 0.45, 0.1);
      return true;
    },
  },

  // ============================================================ 広い範囲

  flame: {
    bound: true,
    step(pool, s, dt, targets) {
      if (undone(s)) { pool.kill(s); return true; }
      const o = s.owner;
      const at = gunAt(s, s.mesh.position);
      // It follows round, and no faster than a hose does.
      if (s.target?.alive) middle(s.target, _w).sub(at).normalize();
      else _w.copy(o.body?.aimForward ?? o.body?.forward ?? s.aim);
      const off = s.aim.angleTo(_w);
      if (off > 1e-4) s.aim.lerp(_w, Math.min(1, (s.spec.turn * dt) / off)).normalize();
      s.after -= dt;
      if (s.after > 0) return true;
      s.after += s.spec.tick;
      for (const t of pool.foes(s, targets)) {
        middle(t, _w).sub(at);
        const far = _w.length();
        const wide = wideOf(t);
        if (far - wide > s.spec.reach) continue;
        if (_w.angleTo(s.aim) - Math.atan2(wide, far) > s.spec.wide) continue;
        if (!clear(pool.world, at, middle(t, _a))) continue;
        _w.normalize();
        hurt(pool, s, t, s.damage, _w.clone(), { glare: 0.15 });
        t.gear?.afflict('burn', s.spec.lasts, s.damage * s.spec.burns, { type: s.type, by: o });
      }
      return true;
    },
    draw(pool, s) {
      if (!s.owner) return true;
      const at = gunAt(s, _c);
      const { reach, wide } = s.spec;
      const k = clamp01((s.maxLife - s.life) * 8) * clamp01(s.life * 6);
      _side.crossVectors(s.aim, UP).normalize();
      _n.crossVectors(_side, s.aim);
      const out = (i, n, beat, share) => {
        const a = i * 2.399 + beat * 1.3;
        const r = Math.sqrt(((i * 7) % n) / n) * Math.tan(wide) * reach * beat * share;
        // Slowing down as it opens, and curling up at the end of it.
        return _a.copy(at).addScaledVector(s.aim, reach * (1 - (1 - beat) ** 1.6))
          .addScaledVector(_side, Math.cos(a) * r).addScaledVector(_n, Math.sin(a) * r + beat * beat * 2.2);
      };
      // Billows, that open and cool off as they go: round and soft, because
      // anything with an edge to it is a thing that has been thrown.
      for (let i = 0; i < 34; i++) {
        const beat = (pool.clock * (1.9 + (i % 5) * 0.17) + i * 0.137) % 1;
        out(i, 34, beat, 1);
        _tint.copy(s.tint).lerp(EMBER, beat * 0.85);
        pool.signs.add(SIGN.GLOW, _a, _tint, (1.1 + 4.6 * beat) * k, Math.min(1, beat * 8) * (1 - beat) ** 0.8 * 0.85 * k);
      }
      // And the jet inside that, going like a jet.
      for (let i = 0; i < 16; i++) {
        const beat = (pool.clock * (3.4 + (i % 4) * 0.3) + i * 0.271) % 1;
        out(i, 16, beat, 0.6);
        _b.copy(_a).addScaledVector(s.aim, 2.2 + 2.4 * beat);
        pool.strokes.add(_a, _b, s.tint, (0.5 + 0.7 * beat) * k, (1 - beat) * k, 1 - beat * 0.6, 0);
      }
      pool.strokes.add(at, at, s.tint, 3 * k, k, 1);
      return true;
    },
  },

  sweep: {
    bound: true,
    step(pool, s, dt, targets) {
      if (undone(s)) { pool.kill(s); return true; }
      if (s.stage === 0) { s.stage = 1; s.after = 0; flat(s.aim); s.life = s.spec.seconds + 0.12; s.maxLife = s.life; }
      const was = s.after;
      s.after = Math.min(1, s.after + dt / s.spec.seconds);
      const o = s.owner;
      const from = middle(o, s.mesh.position);
      if (was >= 1) return true;
      for (const t of pool.foes(s, targets)) {
        if (s.met.includes(t)) continue;
        // Over it is over it.
        if (feet(t) > pool.floorAt(t.position) + s.spec.high) continue;
        middle(t, _w).sub(from).setY(0);
        const far = _w.length();
        const wide = wideOf(t);
        if (far - wide > s.spec.reach) continue;
        const slack = Math.min(0.5, wide / Math.max(1, far));
        const u = (Math.atan2(_w.x * s.aim.z - _w.z * s.aim.x, _w.dot(s.aim)) + s.spec.arc / 2) / s.spec.arc;
        if (u < -slack / s.spec.arc || u > 1 + slack / s.spec.arc || u > s.after) continue;
        if (!clear(pool.world, _a.copy(from), middle(t, _b))) continue;
        s.met.push(t);
        flat(_w);
        const low = skinOf(t, _w, new THREE.Vector3());
        low.y = Math.max(feet(t) + 1, pool.floorAt(low) + 1);
        hurt(pool, s, t, s.damage, _w.clone(), { at: low });
      }
      return true;
    },
    draw(pool, s) {
      if (!s.owner || s.stage === 0) return true;
      const gun = gunAt(s, _c);
      const from = _p;
      const left = clamp01(s.life / 0.12);
      for (let i = 0; i < 7; i++) {
        const u = s.after - i * 0.05;
        if (u < 0) break;
        _dir.copy(s.aim).applyAxisAngle(UP, -s.spec.arc / 2 + s.spec.arc * u);
        let far = s.spec.reach;
        _b.copy(s.owner.position).addScaledVector(_dir, far);
        if (!i) {
          for (let d = 2; d < far; d += 2) {
            _a.copy(s.owner.position).addScaledVector(_dir, d);
            _a.y = pool.floorAt(_a) + 1;
            if (pool.world?.blocksAt?.(_a)) { far = d; break; }
          }
          _b.copy(s.owner.position).addScaledVector(_dir, far);
        }
        _b.y = pool.floorAt(_b) + 0.9;
        const k = left * (1 - i / 7);
        // Down to the floor in front of it, and along that. What gets out of
        // its way is being off the floor, so the floor is where it is seen.
        from.copy(s.owner.position).addScaledVector(_dir, (s.owner.hitRadius ?? 1) + 2.5);
        from.y = pool.floorAt(from) + 0.9;
        if (!i) pool.strokes.add(gun, from, s.tint, 1.4, 0.9 * k, 0.8, 1, 1);
        pool.strokes.add(from, _b, s.tint, i ? 1.2 : 2.4, (i ? 0.3 : 0.8) * k, i ? 0 : 0.3, 1, 1);
        if (!i) {
          pool.strokes.add(from, _b, s.tint, 1, k, 1, 1, 1);
          pool.strokes.add(_b, _b, s.tint, 5, k, 1);
        }
        // The line it burns along the floor.
        for (let d = 8; !i && d < far; d += 6) {
          _a.copy(s.owner.position).addScaledVector(_dir, d);
          _a.y = pool.floorAt(_a) + 0.1;
          pool.signs.add(SIGN.GLOW, _a, s.tint, 2.6, 0.5 * k, 0, 0, UP);
        }
      }
      return true;
    },
  },

  chain: {
    bound: true,
    step(pool, s, dt, targets) {
      if (s.stage === 1) return true;
      s.stage = 1;
      const from = s.mesh.position.clone();
      s.path = [from];
      const end = _a.copy(from).addScaledVector(s.aim, s.spec.reach).clone();
      // The nearest it touches, and then whoever is nearest to them.
      let best = Infinity;
      let on = null;
      for (const t of pool.foes(s, targets)) {
        const at = pool.crosses(from, end, t, s.radius);
        if (!at) continue;
        const d = from.distanceTo(at);
        if (d < best && clear(pool.world, from, middle(t, _b))) { best = d; on = t; }
      }
      let n = s.damage;
      let last = from;
      for (let i = 0; on && i < s.spec.links; i++) {
        s.met.push(on);
        const at = middle(on, new THREE.Vector3());
        _dir.copy(at).sub(last);
        if (_dir.lengthSq() < 1e-6) _dir.copy(s.aim);
        hurt(pool, s, on, n, _dir.normalize().clone());
        pool.mark('burst', at, { scale: 1.8, color: s.color, dir: _dir });
        s.path.push(at);
        n *= s.spec.keeps;
        last = at;
        let near = s.spec.leap;
        let next = null;
        for (const t of pool.foes(s, targets)) {
          if (s.met.includes(t)) continue;
          const d = gapTo(at, t);
          if (d < near && clear(pool.world, at, middle(t, _b))) { near = d; next = t; }
        }
        on = next;
      }
      if (s.path.length === 1) s.path.push(end);
      return true;
    },
    draw(pool, s) {
      const u = clamp01(s.life / s.maxLife);
      const path = s.path ?? [];
      const beat = Math.floor(pool.clock * 40);
      for (let i = 1; i < path.length; i++) {
        for (let j = 0; j < 3; j++) bolt(pool, s, path[i - 1], path[i], beat * 7 + i * 31 + j * 13, j ? 0.4 : 1.1, u * (j ? 0.7 : 1));
        pool.strokes.add(path[i], path[i], s.tint, 5 * u, u, 1);
      }
      return true;
    },
  },

  repulse: {
    bound: true,
    step(pool, s, dt, targets) {
      if (s.stage === 1) return true;
      s.stage = 1;
      const o = s.owner;
      if (!o?.alive) { pool.kill(s); return true; }
      const at = middle(o, s.mesh.position);
      const wide = s.spec.wide + (o.radius ?? 1);
      for (const r of pool.pool) {
        if (!loose(r, s) || r.mesh.position.distanceTo(at) > wide) continue;
        pool.mark('puff', r.mesh.position, { scale: 0.8 });
        pool.kill(r);
      }
      for (const t of pool.foes(s, targets)) {
        const d = Math.max(0, gapTo(at, t));
        if (d > s.spec.wide) continue;
        const k = 1 - 0.5 * (d / s.spec.wide);
        _dir.copy(t.position).sub(o.position);
        if (_dir.lengthSq() < 1e-6) _dir.copy(UP);
        _dir.normalize();
        hurt(pool, s, t, s.damage * k, _dir.clone());
        t.body?.tug?.(_dir.setY(Math.max(0.15, _dir.y)).normalize(), s.spec.push * k);
      }
      pool.mark('ring', at, { scale: wide * 0.75, color: s.color, dir: UP });
      return true;
    },
    draw(pool, s) {
      const u = 1 - clamp01(s.life / s.maxLife);
      const r = (s.spec.wide + 1) * (1 - (1 - u) ** 3);
      const at = s.mesh.position;
      const k = 1 - u;
      pool.signs.add(SIGN.RING, at, s.tint, r * 1.15, k, 0.07, 0, UP);
      pool.signs.add(SIGN.RING, at, s.tint, r * 1.15, k, 0.05);
      pool.signs.add(SIGN.GLOW, at, s.tint, r * 1.1, 0.5 * k);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        _v.set(Math.cos(a), Math.sin(i * 2.7) * 0.5, Math.sin(a)).normalize();
        _a.copy(at).addScaledVector(_v, r * 0.7);
        _b.copy(at).addScaledVector(_v, r);
        pool.strokes.add(_a, _b, s.tint, 0.7, k, 0.6);
      }
      return true;
    },
  },

  // ============================================================ 置く・守る

  turret: {
    // It is not for throwing AT anybody. It comes down beside them.
    touch(pool, s, t) { s.met.push(t); s.velocity.set(0, -2, 0); return true; },
    landed(pool, s, at, from, what) {
      if (what === 'edge') return false;
      if (what === 'cover') { at.copy(from); s.velocity.set(0, Math.min(0, s.velocity.y), 0); return true; }
      s.stage = 1;
      s.velocity.set(0, 0, 0);
      s.gravity = 0;
      s.life = s.spec.seconds;
      s.maxLife = s.life;
      s.after = 0.4;
      s.aim.set(0, 0, 1);
      pool.mark('ring', at, { scale: 2, color: s.color, dir: UP });
      const mine = pool.pool.filter((o) => o.life > 0 && o.stage === 1 && o.act === s.act && o.owner === s.owner);
      if (mine.length > s.spec.most) pool.kill(mine.reduce((x, y) => (y.life < x.life ? y : x)));
      return true;
    },
    step(pool, s, dt, targets) {
      if (s.stage === 0) return false;
      s.after -= dt;
      if (s.after > 0) return true;
      s.after += s.spec.again;
      const from = _c.copy(s.mesh.position);
      from.y += 1.8;
      let near = s.spec.reach;
      let on = null;
      for (const t of pool.foes(s, targets)) {
        const d = gapTo(from, t);
        if (d < near && clear(pool.world, from, middle(t, _b))) { near = d; on = t; }
      }
      if (!on) return true;
      middle(on, _w);
      if (on.velocity) _w.addScaledVector(on.velocity, (near / s.spec.speed) * 0.9);
      s.aim.copy(_w).sub(from).normalize();
      child(pool, s, {
        position: from.addScaledVector(s.aim, 1.4), direction: s.aim, speed: s.spec.speed, life: 0.8,
        damage: s.damage, radius: 0.2, streak: 2.4,
      });
      return true;
    },
    spent: (pool, s) => pool.mark('puff', s.mesh.position, { scale: 1.4 }),
    draw(pool, s) {
      const at = s.mesh.position;
      if (s.stage === 0) {
        _q.setFromAxisAngle(_v.set(s.velocity.z, 0.3, -s.velocity.x).normalize(), s.life * 6);
        pool.solid('turret', at, _q, 0.9);
        return true;
      }
      _dir.copy(s.aim);
      _q.setFromAxisAngle(UP, Math.atan2(_dir.x, _dir.z));
      pool.solid('turret', at, _q, 1.15);
      _a.copy(at).setY(at.y + 1.9);
      _b.copy(_a).addScaledVector(_dir, 1.9);
      // Kicking a little each time it goes.
      const kick = clamp01(1 - (s.spec.again - s.after) * 8);
      pool.strokes.add(_b, _b, s.tint, 0.7 + 2.4 * kick, 0.6 + 0.4 * kick, 1);
      pool.strokes.add(_a, _a, s.tint, 0.9, 0.9, 0.7);
      const left = clamp01(s.life / s.maxLife);
      _c.copy(at).setY(at.y + 0.1);
      pool.signs.add(SIGN.RING, _c, s.tint, 1.2 + 1.6 * left, 0.7, 0.12, 0, UP);
      return true;
    },
  },

  bits: {
    bound: true,
    step(pool, s, dt) {
      const o = s.owner;
      if (!o?.alive) { pool.kill(s); return true; }
      const at = s.mesh.position;
      if (s.stage === 0) {
        // Told once where to go. Nobody is followed about by one of these.
        s.stage = 1;
        const about = s.target?.alive ? middle(s.target, _w) : _w.copy(at).addScaledVector(s.aim, 26);
        flat(_dir.copy(about).sub(o.position));
        _dir.applyAxisAngle(UP, ((s.nth ?? 0) - 1) * 2.1 + Math.PI);
        s.on.copy(about).addScaledVector(_dir, s.spec.wide);
        s.on.y = Math.max(pool.floorAt(s.on) + 3, about.y + 4 + (s.nth ?? 0));
        s.after = 0.12 * (s.nth ?? 0);
      }
      _w.copy(s.on).sub(at);
      const far = _w.length();
      const go = s.spec.flies * dt;
      if (far > go) { at.addScaledVector(_w, go / far); return true; }
      at.copy(s.on);
      s.after -= dt;
      if (s.after > 0) return true;
      s.after += s.spec.again;
      if (s.target?.alive) {
        middle(s.target, _w);
        const takes = at.distanceTo(_w) / s.spec.speed;
        if (s.target.velocity) _w.addScaledVector(s.target.velocity, takes * 0.93);
        s.aim.copy(_w).sub(at).normalize();
      }
      child(pool, s, {
        position: at, direction: s.aim, speed: s.spec.speed, life: 0.6, damage: s.damage, radius: s.radius, streak: s.streak,
      });
      s.held++;
      if (s.held >= s.spec.times) { pool.mark('puff', at, { scale: 0.6 }); pool.kill(s); }
      return true;
    },
    draw(pool, s) {
      const at = s.mesh.position;
      _w.copy(s.on).sub(at);
      const flying = _w.lengthSq() > 1;
      _dir.copy(flying ? _w.normalize() : s.aim);
      if (!flying && s.target?.alive) middle(s.target, _dir).sub(at).normalize();
      _q.setFromUnitVectors(FORWARD, _dir);
      pool.solid('bit', at, _q, 0.75);
      _a.copy(at).addScaledVector(_dir, -1.2);
      _b.copy(_a).addScaledVector(_dir, flying ? -4 : -1);
      pool.strokes.add(_b, _a, s.tint, 0.8, 0.9, 0.6);
      return true;
    },
  },

  wall: {
    bound: true,
    step(pool, s, dt) {
      if (s.stage === 0) {
        s.stage = 1;
        const o = s.owner;
        noseOf(o, s.aim);
        if (o.lockTarget?.alive) flat(s.aim.copy(o.lockTarget.position).sub(o.position));
        s.mesh.position.copy(o.position).addScaledVector(s.aim, s.spec.ahead + (o.radius ?? 1));
        s.mesh.position.y = Math.max(pool.floorAt(s.mesh.position), feet(o));
        s.held = s.spec.hull;
      }
      for (const r of pool.pool) {
        if (!loose(r, s) || !crossesWall(s, r.mesh.position, _w.copy(r.mesh.position).addScaledVector(r.velocity, dt), r.radius)) continue;
        s.held -= r.damage;
        r.mesh.position.copy(_p);
        pool.report(r, _p);
        pool.mark('ring', _p, { scale: 1.4, color: s.color, dir: s.aim });
        pool.kill(r);
      }
      if (s.held <= 0) {
        for (const u of [-0.6, 0, 0.6]) {
          _side.set(s.aim.z, 0, -s.aim.x);
          _a.copy(s.mesh.position).addScaledVector(_side, u * s.spec.wide);
          _a.y += s.spec.high / 2;
          pool.mark('burst', _a, { scale: 2.6, color: s.color, dir: s.aim });
        }
        pool.kill(s);
      }
      return true;
    },
    draw(pool, s) {
      if (s.stage === 0) return true;
      const at = s.mesh.position;
      const { wide, high, hull } = s.spec;
      const k = clamp01((s.maxLife - s.life) * 6) * clamp01(s.life * 3);
      const worn = clamp01(s.held / hull);
      _side.set(s.aim.z, 0, -s.aim.x);
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const u = (i / n) * 2 - 1;
        _a.copy(at).addScaledVector(_side, u * wide);
        _b.copy(_a);
        _b.y += high * k;
        const shake = 0.75 + 0.25 * Math.sin(pool.clock * (6 + (1 - worn) * 30) + i * 1.7);
        pool.strokes.add(_a, _b, s.tint, i % n ? 1.7 : 0.8, (i % n ? 0.28 : 0.95) * k * shake, i % n ? 0 : 0.8, 1, 1);
      }
      for (const y of [0.05, 1]) {
        _a.copy(at).addScaledVector(_side, -wide); _a.y += high * y * k;
        _b.copy(at).addScaledVector(_side, wide); _b.y += high * y * k;
        pool.strokes.add(_a, _b, s.tint, 0.5, 0.95 * k, 0.8, 1, 1);
      }
      for (const u of [-0.55, 0, 0.55]) {
        _a.copy(at).addScaledVector(_side, u * wide);
        _a.y += high * 0.5;
        pool.signs.add(SIGN.HEX, _a, s.tint, high * 0.36 * k, 0.25 + 0.5 * worn, 0.06, 0, s.aim);
      }
      return true;
    },
  },

  bubble: {
    step(pool, s, dt) {
      s.speed = Math.max(s.spec.drifts, s.speed - s.spec.brake * dt);
      s.velocity.setLength(s.speed);
      const at = s.mesh.position;
      for (const r of pool.pool) {
        if (!loose(r, s)) continue;
        _w.copy(r.mesh.position).sub(at);
        if (_w.length() > s.radius * 1.7 + r.radius + r.velocity.length() / 120) continue;
        pool.mark('puff', r.mesh.position, { scale: 0.6 });
        pool.kill(r);
        s.stage++;
        if (s.stage >= s.spec.takes) { pop(pool, s); return true; }
      }
      return false;
    },
    struck(pool, s, t) {
      t.gear?.afflict('slow', s.spec.seconds, s.spec.slows);
      pop(pool, s);
      return true;
    },
    landed(pool, s, at, from, what) {
      if (what !== 'floor') { pop(pool, s); return true; }
      at.y += 0.1;
      s.velocity.y = Math.abs(s.velocity.y) + 0.4;
      return true;
    },
    spent: (pool, s) => pool.mark('puff', s.mesh.position, { scale: 0.8 }),
    draw(pool, s) {
      const wob = 1 + 0.07 * Math.sin(pool.clock * 5 + s.mesh.position.x * 3);
      const at = _a.copy(s.mesh.position);
      const r = s.shown * 1.7 * wob * clamp01((s.maxLife - s.life) * 5) * (1 - s.stage * 0.15);
      pool.signs.add(SIGN.RING, at, s.tint, r * 1.16, 0.95, 0.09);
      pool.signs.add(SIGN.GLOW, at, s.tint, r * 1.1, 0.4);
      // Where the light catches it.
      _b.copy(at); _b.y += r * 0.45;
      pool.strokes.add(_b, _b, s.tint, r * 0.5, 0.9, 1);
      return true;
    },
  },

  // ============================================================ 効果

  freeze: {
    struck(pool, s, t, at) {
      t.gear?.afflict('slow', s.spec.seconds, s.spec.slows);
      for (let i = 0; i < 3; i++) pool.mark('puff', at, { scale: 1.2, color: s.color });
      pool.mark('burst', at, { scale: 2, color: s.color, dir: s.velocity });
      return false;
    },
  },

  emp: {
    burns: true,
    step(pool, s, dt, targets) {
      const at = s.mesh.position;
      for (const t of pool.foes(s, targets)) if (gapTo(at, t) < s.spec.near) { shortOut(pool, s, targets); return true; }
      return false;
    },
    struck: (pool, s, t, at, targets) => { shortOut(pool, s, targets, t); return true; },
    landed: (pool, s, at, from, what, targets) => { at.copy(from); shortOut(pool, s, targets); return true; },
    spent: (pool, s, targets) => shortOut(pool, s, targets),
    draw(pool, s) {
      const at = s.mesh.position;
      const k = s.shown * 3.4;
      const beat = Math.floor(pool.clock * 30);
      pool.strokes.add(at, at, s.tint, k * 1.6, 0.9, 0.8);
      for (let i = 0; i < 5; i++) {
        const a = beat * 1.7 + i * 1.26;
        _v.set(Math.cos(a), Math.sin(a * 1.7), Math.sin(a)).normalize();
        bolt(pool, s, at, _w.copy(at).addScaledVector(_v, k * 1.3), beat + i * 5, 0.24, 0.9);
      }
      return true;
    },
  },

  warp: {
    struck(pool, s, t) {
      const o = s.owner;
      if (!o?.alive || !o.body?.blink) return false;
      const gap = s.spec.gap + wideOf(t) + (o.hitRadius ?? o.radius ?? 1);
      noseOf(t, _dir);
      middle(o, _c);
      // Behind them; and if there is a wall there, on whichever side there is not.
      for (const turn of [0, 0.8, -0.8, 1.6, -1.6]) {
        _side.copy(_dir).negate().applyAxisAngle(UP, turn);
        _w.copy(t.position).addScaledVector(_side, gap);
        _w.y = Math.max(t.position.y, pool.floorAt(_w) + (o.body.rideHeight ?? 1));
        if (pool.world?.blocksAt?.(_w) || pool.outside(_a.copy(_w).multiplyScalar(1.05))) continue;
        pool.mark('burst', _c, { scale: 3, color: s.color, dir: UP });
        pool.mark('ring', _c, { scale: 3, color: s.color, dir: UP });
        const to = _w.clone();
        o.body.blink(to, _side.negate());
        o.syncTransform?.();
        pool.beamOut({ from: _c, to: _v.copy(to).setY(to.y + (o.hitOffsetY ?? 0)), width: 1, color: s.color });
        pool.mark('burst', to, { scale: 3, color: s.color, dir: UP });
        break;
      }
      return false;
    },
  },

  marker: {
    struck(pool, s, t, at) {
      t.gear?.afflict('mark', s.spec.seconds, s.spec.more, { type: s.type });
      pool.mark('ring', at, { scale: 2.4, color: s.color, dir: s.velocity });
      return false;
    },
  },

  // ============================================================ not a weapon

  /** Left behind by a plate, and gone off a moment later. See Gear.js. */
  timer: {
    bound: true,
    step(pool, s, dt, targets) {
      s.after -= dt;
      if (s.after <= 0) goOff(pool, s, targets);
      return true;
    },
    draw(pool, s) {
      s.stage = 2;
      drawBomb(pool, s, 30, 2.6);
      pool.signs.add(SIGN.RING, s.mesh.position, s.tint, 1 + s.after * 6, 0.9, 0.1);
      return true;
    },
  },
};

// ---------------------------------------------------------- what they come to

/** Into pieces, that way. */
function shatter(pool, s, at, dir, past) {
  const w = s.spec;
  const go = dir.clone();
  const where = at.clone();
  _side.crossVectors(go, UP);
  if (_side.lengthSq() < 1e-6) _side.set(1, 0, 0);
  const right = _side.normalize().clone();
  const { damage, radius } = s;
  pool.mark('burst', where, { scale: 1.6, color: s.color, dir: go });
  for (let i = 0; i < w.count; i++) {
    const a = (i / w.count) * Math.PI * 2 + 0.4;
    _w.copy(go).applyAxisAngle(right, w.fan * (i % 2 ? 1 : 0.55)).applyAxisAngle(go, a);
    const o = child(pool, s, {
      position: where, direction: _w, speed: w.speed, life: w.life, damage: damage * w.share, radius: radius * 0.6,
      streak: 1.8, act: 'shard',
    });
    if (past) o.met.push(past);
  }
}

function flakGoes(pool, s, targets) {
  const at = s.mesh.position.clone();
  around(pool, s, at, s.spec.radius, s.damage, targets, {
    worth: (t) => ((t.body?.env?.grounded ?? 1) < 0.5 ? s.spec.up : 1),
  });
  seen(pool, at, s.spec.radius * 0.7, s.color);
  pool.kill(s);
}

/** Down on to the floor under where it hit, and burning there. */
function alight(pool, s, at) {
  s.stage = 1;
  s.velocity.set(0, 0, 0);
  s.gravity = 0;
  s.life = s.spec.seconds;
  s.maxLife = s.life;
  s.after = 0;
  s.met.length = 0;
  s.mesh.position.copy(at);
  s.mesh.position.y = pool.floorAt(at) + 0.1;
  seen(pool, s.mesh.position, s.spec.wide * 0.6);
}

function pop(pool, s) {
  pool.mark('burst', s.mesh.position, { scale: 1.8, color: s.color, dir: UP });
  pool.kill(s);
}

function shortOut(pool, s, targets, direct = null) {
  const at = s.mesh.position.clone();
  const { wide, takes, seconds } = s.spec;
  const cut = (t, d) => {
    const k = 1 - 0.5 * clamp01(d / wide);
    if (t.body) t.body.energy = Math.max(0, t.body.energy - takes * k);
    t.gear?.afflict('jam', seconds * k, 1);
  };
  if (direct) cut(direct, 0);
  for (const t of pool.foes(s, targets)) {
    const d = Math.max(0, gapTo(at, t));
    if (t === direct || d > wide) continue;
    cut(t, d);
    _dir.copy(t.position).sub(at);
    if (_dir.lengthSq() < 1e-6) _dir.copy(UP);
    hurt(pool, s, t, s.damage * (1 - 0.5 * (d / wide)), _dir.normalize().clone(), { blast: true });
  }
  seen(pool, at, wide * 0.6, s.color);
  pool.mark('ring', at, { scale: wide * 0.8, color: s.color, dir: UP });
  pool.kill(s);
}

/** Does something going from `a` to `b` go through it. Where, in `_p`. */
function crossesWall(s, a, b, pad = 0) {
  const { wide, high } = s.spec;
  const at = s.mesh.position;
  const d0 = _p.copy(a).sub(at).dot(s.aim);
  const d1 = _p.copy(b).sub(at).dot(s.aim);
  if (d0 * d1 > 0 && Math.min(Math.abs(d0), Math.abs(d1)) > 0.3) return false;
  const u = Math.abs(d0 - d1) < 1e-6 ? 0 : clamp01(d0 / (d0 - d1));
  _p.copy(a).lerp(b, u);
  if (_p.y > at.y + high + pad || _p.y < at.y - 1) return false;
  return Math.abs((_p.x - at.x) * s.aim.z - (_p.z - at.z) * s.aim.x) <= wide + pad;
}

/**
 * How far along a line somebody else's wall is, or Infinity. For a beam,
 * which is not a round and never arrives anywhere.
 */
export function wallAlong(pool, owner, from, dir, range) {
  let best = Infinity;
  for (const s of pool?.pool ?? []) {
    if (s.life <= 0 || s.act !== 'wall' || s.stage !== 1 || s.owner === owner || sameSide(s.owner, owner)) continue;
    if (!crossesWall(s, from, _w.copy(from).addScaledVector(dir, range))) continue;
    const d = _p.distanceTo(from);
    if (d < best) best = d;
  }
  return best;
}

/** Everything of this one's that is stuck somewhere waiting to be let off. */
export const waiting = (pool, owner) => pool.pool.filter((s) => s.life > 0 && s.act === 'remote' && s.owner === owner);
export const letOff = (pool, rounds, targets) => { for (const s of rounds) goOff(pool, s, targets); };

/** A crooked line from one place to another. The crookedness is only light. */
function bolt(pool, s, from, to, seed, width, k) {
  const far = from.distanceTo(to);
  const n = Math.max(2, Math.min(12, Math.round(far / 2.4)));
  const kink = Math.min(1.6, far * 0.09);
  const at = (i, out) => {
    out.copy(from).lerp(to, i / n);
    if (i === 0 || i === n) return out;
    out.x += Math.sin(seed * 1.7 + i * 12.9898) * kink;
    out.y += Math.sin(seed * 2.3 + i * 78.233) * kink;
    out.z += Math.sin(seed * 3.1 + i * 37.719) * kink;
    return out;
  };
  for (let i = 0; i < n; i++) {
    at(i, _a);
    at(i + 1, _b);
    pool.strokes.add(_a, _b, s.tint, width * 2.6, 0.35 * k, 0, 1, 1);
    pool.strokes.add(_a, _b, s.tint, width * 0.8, k, 1, 1, 1);
  }
}
