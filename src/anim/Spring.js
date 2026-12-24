import * as THREE from 'three';

// ============================================================
//  Getting to a pose the way something with weight gets there.
//
//  Every joint in the game chased its target through the same one-pole
//  filter: it set off at full speed, slowed the whole way in, and stopped.
//  Nothing had momentum, nothing carried past, and a hand arrived on the
//  same frame as the shoulder it hangs from. That is not a stiff pose, it is
//  a stiff way of ARRIVING at one, and no amount of better poses hides it.
//
//  So a joint has a velocity now, and is pulled at rather than moved.
//
//  Design notes:
//
//  - DAMPING IS IMPLICIT. A distant machine is posed every third step and is
//    handed all three at once, and a spring integrated the obvious way over
//    a step that long comes apart. Solved this way round it cannot.
//  - AND IT IS CUT INTO SIXTIETHS ANYWAY, so what a machine looks like does
//    not depend on how far off it is.
//  - NOTHING HERE IS RANDOM. Where an arm is decides where its gun fires
//    from, and a replay has to put it in the same place.
// ============================================================

const _d = new THREE.Quaternion();

/** How many sixtieths there are in `dt`, and how long each one is. */
const stepsIn = (dt) => Math.min(6, Math.max(1, Math.ceil(dt * 60 - 1e-6)));

/**
 * Pull `pose` toward `target`, carrying the angular velocity in `vel`.
 *
 * @param {THREE.Quaternion} pose   moved in place
 * @param {THREE.Vector3} vel       radians a second, in the pose's own parent frame
 * @param {THREE.Quaternion} target
 * @param {number} wn   how quick, in radians a second
 * @param {number} zeta how damped: 1 arrives and stops, less carries past
 * @param {number} dt
 */
export function chase(pose, vel, target, wn, zeta, dt) {
  if (!(dt > 0)) return pose;
  const n = stepsIn(dt);
  const h = Math.min(dt / n, 1 / 30);
  const pull = wn * wn * h;
  const drag = 1 / (1 + 2 * zeta * wn * h);
  for (let i = 0; i < n; i++) {
    // What is left to turn, as an axis scaled by its angle.
    _d.copy(pose).conjugate().premultiply(target);
    const flip = _d.w < 0 ? -1 : 1;
    const s = Math.hypot(_d.x, _d.y, _d.z);
    const k = (s > 1e-6 ? (2 * Math.atan2(s, _d.w * flip)) / s : 2) * flip * pull;
    vel.set((vel.x + _d.x * k) * drag, (vel.y + _d.y * k) * drag, (vel.z + _d.z * k) * drag);

    const w = vel.length() * h;
    if (w < 1e-7) continue;
    const half = Math.min(w, 1.2) * 0.5;       // never most of the way round in one go
    const m = (Math.sin(half) / w) * h;
    _d.set(vel.x * m, vel.y * m, vel.z * m, Math.cos(half));
    pose.premultiply(_d).normalize();
  }
  return pose;
}

/** One number on the same kind of spring. */
export class Sprung {
  constructor(x = 0) { this.x = x; this.v = 0; }

  set(x = 0) { this.x = x; this.v = 0; return this; }

  /** Knock it, in units a second. */
  kick(v) { this.v += v; return this; }

  to(target, wn, zeta, dt) {
    if (!(dt > 0)) return this.x;
    const n = stepsIn(dt);
    const h = Math.min(dt / n, 1 / 30);
    for (let i = 0; i < n; i++) {
      this.v = (this.v + (target - this.x) * wn * wn * h) / (1 + 2 * zeta * wn * h);
      this.x += this.v * h;
    }
    return this.x;
  }

  /** Stopped at an end, with the speed it hit it at gone. */
  within(lo, hi) {
    if (this.x < lo) { this.x = lo; this.v = Math.max(0, this.v); }
    if (this.x > hi) { this.x = hi; this.v = Math.min(0, this.v); }
    return this.x;
  }
}
