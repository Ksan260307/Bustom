import * as THREE from 'three';

// ============================================================
//  Drive : what a plate can do to the block it is stuck to.
//
//  A ROLLING plate turned its block round and round, and that was the only
//  way anything on a machine could move without a joint in it. These are the
//  same idea eight more ways: the block, with everything on it, rides a group
//  that is free to move, and each of these is what moves it.
//
//  The plate's own facing is the axis, as it always was: where it is stuck
//  decides which way the thing goes, with no extra setting. More than one on
//  a block and they add up.
// ============================================================

const TAU = Math.PI * 2;
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const ease = (u) => u * u * (3 - 2 * u);

/** How far through the block is along that way. */
const deep = (size, axis) => Math.abs(size[0] * axis.x) + Math.abs(size[1] * axis.y) + Math.abs(size[2] * axis.z);

/** Round a line through `at` instead of through the middle. */
function hinge(spin, at, axis, angle) {
  _q.setFromAxisAngle(axis, angle);
  _v.copy(at).applyQuaternion(_q).negate().add(at);
  spin.position.add(_v);
  spin.quaternion.premultiply(_q);
}

/**
 * Each is told the roller, whose `turns` is how many times round it has been
 * and `cue` what the machine is doing, and moves `spin`.
 */
export const DRIVES = {
  roll(r, spin) {
    spin.quaternion.premultiply(_q.setFromAxisAngle(r.axis, r.angle));
  },

  swing(r, spin) {
    spin.quaternion.premultiply(_q.setFromAxisAngle(r.axis, Math.sin(r.turns * TAU) * 0.48));
  },

  piston(r, spin) {
    // Out quickly and back slowly, which is what makes it a push.
    const u = r.turns - Math.floor(r.turns);
    const k = u < 0.3 ? ease(u / 0.3) : 1 - ease((u - 0.3) / 0.7);
    spin.position.addScaledVector(r.axis, k * Math.min(1.2, deep(r.host.size, r.axis) * 0.55 + 0.15));
  },

  throb(r, spin) {
    // Twice, close together, and then a wait.
    const u = r.turns - Math.floor(r.turns);
    const beat = (at, wide) => Math.max(0, 1 - Math.abs(u - at) / wide);
    spin.scale.multiplyScalar(1 + 0.16 * ease(Math.max(beat(0.12, 0.12), beat(0.36, 0.14) * 0.7)));
  },

  bob(r, spin) {
    const t = r.turns * TAU;
    spin.position.addScaledVector(r.axis, Math.sin(t) * 0.22);
    spin.quaternion.premultiply(_q.setFromAxisAngle(_v.set(1, 0, 0), Math.sin(t * 0.73) * 0.07));
    spin.quaternion.premultiply(_q.setFromAxisAngle(_v.set(0, 0, 1), Math.sin(t * 0.61 + 1) * 0.07));
  },

  shiver(r, spin) {
    const t = r.turns * TAU;
    spin.position.x += Math.sin(t * 3.1) * 0.028;
    spin.position.y += Math.sin(t * 4.3 + 1) * 0.028;
    spin.position.z += Math.sin(t * 3.7 + 2) * 0.028;
  },

  ratchet(r, spin) {
    // Still for most of it, and over in a snap.
    const n = Math.floor(r.turns);
    const u = r.turns - n;
    const go = ease(Math.min(1, Math.max(0, (u - 0.72) / 0.28)));
    spin.quaternion.premultiply(_q.setFromAxisAngle(r.axis, ((n % 4) + go) * (Math.PI / 2) * r.part.spin.dir));
  },

  hatch(r, spin, dt) {
    r.open += ((r.cue.locked ? 1 : 0) - r.open) * (1 - Math.exp(-dt * 7 * (r.part.spin.rpm / 60)));
    // Round whichever edge is the top of it, seen from in front of the plate.
    const up = Math.abs(r.axis.y) > 0.7 ? _w.set(0, 0, -1) : _w.copy(UP);
    up.addScaledVector(r.axis, -up.dot(r.axis)).normalize();
    const at = up.clone().multiplyScalar(deep(r.host.size, up) / 2);
    hinge(spin, at, _w.crossVectors(r.axis, up).normalize(), -r.open * 1.25 * r.part.spin.dir);
  },

  kickback(r, spin, dt) {
    if (r.cue.fired) r.kick = 1;
    else r.kick *= Math.exp(-dt * 8 * (r.part.spin.rpm / 60));
    spin.position.addScaledVector(r.axis, -r.kick * Math.min(1.1, deep(r.host.size, r.axis) * 0.4 + 0.1));
  },
};

/** One plate's worth of moving. `first` puts the block back before it starts. */
export function drive(r, cue, dt) {
  const { dir, rpm } = r.part.spin;
  if (!r.paused) {
    r.angle = (r.angle + dir * rpm * (Math.PI / 30) * dt) % TAU;
    r.turns += (rpm / 60) * dt;
  }
  r.cue = cue;
  if (r.first) {
    r.spin.position.set(0, 0, 0);
    r.spin.quaternion.identity();
    r.spin.scale.setScalar(1);
  }
  DRIVES[r.kind](r, r.spin, r.paused ? 0 : dt);
}

/** What there is to show on the bench, where nobody is being fought. */
export function pretend(time) {
  return { fired: (time % 1.4) < 0.02, locked: (time % 4) < 2, landed: (time % 2.2) < 0.02, velocity: null };
}
