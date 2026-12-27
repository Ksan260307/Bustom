import * as THREE from 'three';
import { Random } from '../core/Random.js';

// ============================================================
//  Crystals : what comes out of a machine that has been put down, and goes
//  into the one that did it.
//
//  Solo only, and only where SoloBalance.js says so. It is thrown out of the
//  wreck, comes down, and hangs a little off the floor under a thread of
//  light until somebody who needs it comes near. Then it goes to them: this
//  is a thing to go and get in the middle of a fight, not a thing to walk
//  about picking up.
//
//  - PART OF THE FIGHT, not of the picture: it gives hull back. So it runs in
//    the fixed step and draws from a stream of its own, and how a spark flew
//    has no say in what is picked up.
//  - NOT WASTED. A machine that is whole leaves it lying, and one that has
//    just cleared the field has all of it come to it, from anywhere.
// ============================================================

/** As many as there can be about at once. The oldest goes for a new one. */
const MOST = 60;

export const CRYSTAL = {
  /** How many pieces it comes in, and out of one that leads. */
  pieces: 5,
  ace: 10,
  /** Seconds it is there for, and how many of them it spends going out. */
  lasts: 24,
  fades: 3,
  /** Seconds before it can be drawn to anybody: it has to be seen to fall. */
  loose: 0.45,
  /** How near somebody who needs it has to be, in metres. */
  reach: 17,
  /** How fast it comes, to begin with and for each second that it has been. */
  speed: 16,
  gains: 75,
  /** How high it hangs. */
  hangs: 1.3,
};

const _to = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _spin = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** A cut stone: every face of it a different brightness, so that it turns. */
function stoneGeometry() {
  const geo = new THREE.OctahedronGeometry(0.62);
  geo.scale(0.72, 1.35, 0.72);
  const n = geo.attributes.position.count;
  const lit = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) lit.fill([1, 0.5, 0.8, 0.36, 0.62, 0.95, 0.42, 0.72][Math.floor(i / 3) % 8], i * 3, i * 3 + 3);
  geo.setAttribute('color', new THREE.BufferAttribute(lit, 3));
  return geo;
}

/**
 * A thread of light standing on it, so that it can be found from across the
 * field, and a pool of it on the floor underneath: from behind your own
 * machine that is most of what there is to see of something that small.
 */
function threadGeometry() {
  const tall = 9;
  const thread = new THREE.CylinderGeometry(0.05, 0.24, tall, 6, 1, true).toNonIndexed();
  thread.translate(0, tall / 2, 0);
  const pool = new THREE.CircleGeometry(1.7, 20).toNonIndexed();
  pool.rotateX(-Math.PI / 2);
  pool.translate(0, 0.08 - CRYSTAL.hangs, 0);
  const at = [...thread.attributes.position.array, ...pool.attributes.position.array];
  const lit = [];
  for (let i = 0; i < at.length; i += 3) {
    const [x, y, z] = at.slice(i, i + 3);
    const k = y < 0 ? 0.55 * Math.max(0, 1 - Math.hypot(x, z) / 1.6) : 0.7 * Math.max(0, 1 - y / tall);
    lit.push(k, k, k);
  }
  thread.dispose();
  pool.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(lit, 3));
  return geo;
}

export class Crystals {
  /**
   * @param {THREE.Scene} scene
   * @param {object} world read for its gravity, its floor and what is standing on it
   */
  constructor(scene, world) {
    this.world = world;
    this.random = new Random(1);
    this.time = 0;
    /** Whether there are going to be any. See `ready`. */
    this.due = false;
    this.stones = new THREE.InstancedMesh(
      stoneGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true }), MOST,
    );
    // Past white, so that it glows.
    this.stones.material.color.setHex(0x6dffa6).multiplyScalar(1.9);
    this.threads = new THREE.InstancedMesh(
      threadGeometry(), new THREE.MeshBasicMaterial({
        color: 0x7dffae, vertexColors: true, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
      }), MOST,
    );
    for (const mesh of [this.stones, this.threads]) {
      mesh.name = 'crystals';
      mesh.frustumCulled = false;
      mesh.visible = false;
      for (let i = 0; i < MOST; i++) mesh.setMatrixAt(i, NONE);
      scene.add(mesh);
    }
    this.pool = Array.from({ length: MOST }, () => ({
      left: 0, age: 0, pulled: 0, share: 0, turn: 0, floor: 0, down: false,
      at: new THREE.Vector3(), going: new THREE.Vector3(),
    }));
  }

  /** How many there are lying about. */
  get count() {
    let n = 0;
    for (const c of this.pool) if (c.left > 0) n++;
    return n;
  }

  /**
   * The start of a run, or the end of one. The same run throws the same ones.
   *
   * Drawn from here on whether or not there are any yet: what a card does the
   * first time it is shown something is stop for a moment, and the first one
   * comes out of the first thing you ever put down.
   */
  ready(seed = 1, due = false) {
    this.random.reseed(seed);
    this.due = due;
    return this.clear();
  }

  clear() {
    for (const c of this.pool) c.left = 0;
    this._draw();
    return this;
  }

  /**
   * Throw `share` of a hull out of what was at `at`, in pieces.
   *
   * @param {number} [wide] how big what they came out of was
   */
  scatter(at, share, pieces = CRYSTAL.pieces, wide = 1) {
    for (let i = 0; i < pieces; i++) {
      let c = this.pool[0];
      for (const other of this.pool) if (other.left < c.left) c = other;
      const way = ((i + this.random.unit() * 0.7) / pieces) * Math.PI * 2;
      const hard = this.random.range(4, 8) + wide * 1.5;
      c.left = CRYSTAL.lasts;
      c.age = 0;
      c.pulled = 0;
      c.down = false;
      c.share = share / pieces;
      c.turn = this.random.range(0, 6);
      c.at.copy(at);
      c.going.set(Math.cos(way) * hard, this.random.range(7, 12), Math.sin(way) * hard);
    }
    return this;
  }

  /**
   * @param {object} robot whose they are
   * @param {boolean} all  whether they come from wherever they are
   * @returns {number} the share of its hull that got to it this step
   */
  update(dt, robot, all = false) {
    this.time += dt;
    let got = 0;
    const pull = this.world.gravity ?? 22;
    const needs = robot?.alive && robot.hp < robot.maxHp;
    for (const c of this.pool) {
      if (c.left <= 0) continue;
      c.left -= dt;
      c.age += dt;
      if (needs && c.age > CRYSTAL.loose) {
        _to.copy(robot.position).sub(c.at);
        const off = _to.length();
        const near = (robot.hitRadius ?? 1) + 1;
        if (c.pulled > 0 || all || off < CRYSTAL.reach + near) {
          c.pulled += dt;
          // On its way it does not run out of time.
          c.left = Math.max(c.left, 0.5);
          const step = (CRYSTAL.speed + CRYSTAL.gains * c.pulled) * dt;
          if (off <= near + step) {
            got += c.share;
            c.left = 0;
            continue;
          }
          c.at.addScaledVector(_to, step / off);
          c.down = false;
          c.going.copy(_to).divideScalar(off);
          continue;
        }
      }
      if (c.pulled > 0) { c.pulled = 0; c.going.set(0, 0, 0); }
      if (c.down) continue;
      // Where there is nothing to come down for, it drifts to a stop.
      c.going.y -= pull * dt;
      if (pull < 1) c.going.multiplyScalar(Math.max(0, 1 - 1.6 * dt));
      _to.copy(c.at);
      c.at.addScaledVector(c.going, dt);
      // Not into the side of anything, nor out over the edge.
      if (this._walled(c.at)) {
        c.at.x = _to.x;
        c.at.z = _to.z;
        c.going.x *= -0.3;
        c.going.z *= -0.3;
      }
      const floor = this._floorUnder(c.at) + CRYSTAL.hangs;
      if (c.at.y < floor && c.going.y <= 0) {
        c.at.y = floor;
        c.going.multiplyScalar(0.4);
        c.going.y *= -0.8;
        if (Math.abs(c.going.y) < 1.2) c.down = true;
      }
    }
    this._draw();
    return got;
  }

  _floorUnder(at) {
    return this.world.surfaceAt?.(at.x, at.z, at.y) ?? this.world.groundHeight?.() ?? 0;
  }

  _walled(at) {
    const edge = (this.world.arenaRadius ?? Infinity) - 2;
    if (Math.hypot(at.x, at.z) > edge) return true;
    for (const box of this.world.colliders ?? []) if (box.containsPoint(at)) return true;
    return false;
  }

  _draw() {
    let n = 0;
    for (const c of this.pool) {
      if (c.left <= 0) continue;
      const size = Math.min(1, c.age * 6, c.left / CRYSTAL.fades + 0.15);
      // Winking, once it is nearly gone.
      const lit = c.left > CRYSTAL.fades || Math.sin(c.left * 22) > -0.3;
      _to.copy(c.at);
      if (c.down) _to.y += Math.sin(this.time * 2.4 + c.turn) * 0.16;
      _q.setFromEuler(_spin.set(0.2, this.time * 2.6 + c.turn, 0));
      _s.setScalar(size);
      // Drawn out along the way it is going, once somebody has hold of it.
      if (c.pulled > 0) {
        _q.setFromUnitVectors(UP, c.going);
        _s.set(size * 0.7, size * (1 + Math.min(3, c.pulled * 9)), size * 0.7);
      }
      this.stones.setMatrixAt(n, lit ? _m.compose(_to, _q, _s) : NONE);
      const tall = c.pulled > 0 ? 0 : size;
      this.threads.setMatrixAt(n, lit && tall > 0 ? _m.compose(_to, _q.identity(), _s.set(1, tall, 1)) : NONE);
      n++;
    }
    for (const mesh of [this.stones, this.threads]) {
      if (n || mesh.count) mesh.instanceMatrix.needsUpdate = true;
      mesh.count = n;
      mesh.visible = this.due || n > 0;
    }
  }

  dispose() {
    for (const mesh of [this.stones, this.threads]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
}
