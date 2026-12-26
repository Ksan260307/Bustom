import * as THREE from 'three';
import { SIGN } from './Light.js';
import { ILLS } from './Gear.js';

// ============================================================
//  Ills : what is the matter with a machine, drawn on it.
//
//  Slowed, jammed, alight, marked. Somebody who has been slowed has to be
//  seen to have been: it is the moment to go in, and it is no use to anybody
//  as a number. Each of the four is a different SHAPE and not only a
//  different colour: ice hangs off it, sparks run over it, fire goes up it,
//  and a mark turns round it.
//
//  Only drawn. It is off the machine's own clock and nothing is remembered,
//  so it is the same for however many screens it is on.
// ============================================================

const TAU = Math.PI * 2;
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const TINT = Object.fromEntries(Object.entries(ILLS).map(([k, v]) => [k, new THREE.Color(v.color)]));

/** A number that is always the same one for the same `n`, 0..1. */
const pick = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

/** A place on the outside of it: `u` round it, `h` of the way up. */
function skin(r, u, h, out, far = 1) {
  const wide = r.hitRadius ?? r.radius ?? 1;
  const tall = (r.hitHalfHeight ?? wide) + wide * 0.6;
  // Round at the waist and drawn in at both ends, as a machine is.
  const k = Math.sqrt(Math.max(0.12, 1 - (h * 2 - 1) ** 2 * 0.8)) * wide * far;
  return out.set(Math.cos(u) * k, (h * 2 - 1) * tall + (r.hitOffsetY ?? 0), Math.sin(u) * k).add(r.position);
}

const DRAW = {
  /** Ice: long crystals standing off it, and the cold lying round its feet. */
  slow({ strokes, signs }, r, k, t, tint) {
    const wide = r.hitRadius ?? 1;
    for (let i = 0; i < 9; i++) {
      const u = i * 2.4;
      const h = 0.12 + 0.76 * pick(i + 1);
      skin(r, u, h, _a, 0.8);
      skin(r, u + 0.1, h - 0.1 - 0.12 * pick(i + 9), _b, 1.3);
      const glint = 0.55 + 0.45 * Math.sin(t * 3 + i * 2);
      strokes.add(_b, _a, tint, wide * 0.17, (0.55 + 0.45 * glint) * k, glint, 0.9, 1);
    }
    skin(r, 0, 0, _a, 0);
    signs.add(SIGN.RING, _a, tint, wide * (1.9 + 0.1 * Math.sin(t * 2)), 0.6 * k, 0.25, 0, UP);
  },

  /** Sparks: three of them at a time, somewhere else every time. */
  jam({ strokes }, r, k, t, tint) {
    const wide = r.hitRadius ?? 1;
    const beat = Math.floor(t * 14);
    for (let i = 0; i < 4; i++) {
      const n = beat * 3 + i * 17;
      let u = pick(n) * TAU;
      let h = pick(n + 1);
      skin(r, u, h, _a, 1.05);
      for (let j = 1; j <= 4; j++) {
        u += (pick(n + j * 5) - 0.5) * 1.5;
        h = Math.min(1, Math.max(0, h + (pick(n + j * 7) - 0.5) * 0.5));
        skin(r, u, h, _b, 1 + 0.25 * pick(n + j * 3));
        strokes.add(_a, _b, tint, wide * 0.2, 0.4 * k, 0, 1, 1);
        strokes.add(_a, _b, tint, wide * 0.06, k, 1, 1, 1);
        _a.copy(_b);
      }
    }
  },

  /** Fire: tongues of it going up, and leaning back the way it came. */
  burn({ strokes }, r, k, t, tint) {
    const wide = r.hitRadius ?? 1;
    _c.copy(r.velocity ?? _c.set(0, 0, 0)).multiplyScalar(-0.05).clampLength(0, wide * 1.4);
    for (let i = 0; i < 12; i++) {
      const go = t * (1.5 + 0.7 * pick(i + 3)) + pick(i);
      const n = Math.floor(go);
      const u = go - n;
      const round = pick(i * 7 + n * 13) * TAU;
      const from = 0.1 + 0.6 * pick(i * 3 + n * 5);
      skin(r, round, from, _a, 0.75);
      _a.y += u * wide * 1.6;
      _a.addScaledVector(_c, u);
      _b.copy(_a).addScaledVector(_c, 0.35);
      _b.y += wide * (0.9 - 0.4 * u);
      strokes.add(_b, _a, tint, wide * 0.62 * (1 - u * 0.7), 0.85 * (1 - u) * Math.min(1, u * 6) * k, 0.7 * (1 - u), 0.15);
    }
  },

  /** A mark: a frame that stands off it and turns, with its corners in. */
  mark({ strokes, signs }, r, k, t, tint) {
    const wide = Math.max(r.hitRadius ?? 1, (r.hitHalfHeight ?? 1) * 0.8) * 1.5;
    _c.copy(r.position); _c.y += r.hitOffsetY ?? 0;
    signs.add(SIGN.HEX, _c, tint, wide * (1 + 0.04 * Math.sin(t * 6)), 0.75 * k, 0.05, t * 0.8);
    for (let i = 0; i < 4; i++) {
      const u = t * 1.4 + (i * TAU) / 4;
      _a.set(Math.cos(u), 0, Math.sin(u)).multiplyScalar(wide * 1.05).add(_c);
      _b.copy(_a).lerp(_c, 0.26);
      strokes.add(_a, _b, tint, wide * 0.16, 0.9 * k, 0.8, 0.1, 1);
    }
  },
};

/** Everybody who has something the matter with them. Between begin and end. */
export function drawIlls(pool, robots) {
  for (const r of robots) {
    if (!r?.alive || !r.gear?.ailing) continue;
    for (const kind in DRAW) {
      const ill = r.gear.ills[kind];
      if (!ill) continue;
      // Going out over the last of it, so the end can be seen coming.
      DRAW[kind](pool, r, Math.min(1, 0.25 + ill.t * 1.6), pool.clock, TINT[kind]);
    }
  }
}

/** The same, in words: what a read-out has to say about somebody. */
export function illsOf(robot) {
  const out = [];
  const ills = robot?.gear?.ills;
  if (!ills) return out;
  for (const kind in ILLS) if (ills[kind]) out.push({ kind, left: ills[kind].t, ...ILLS[kind] });
  return out;
}
