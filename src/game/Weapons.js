import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  EQUIP_META, weaponLead, STAGGER, WEAPON_VOICE, DEFAULT_VOICE, PROJECTILE_POOL,
} from '../core/constants.js';
import { clamp01 } from '../zmf/math.js';
import { Ribbon } from './Glow.js';
import { Strokes } from './Light.js';
import { Swing } from './Melee.js';

// ============================================================
//  Weapons : what the equipment plates actually do in the field.
//
//  One plate is one gun. Each carries its own magazine, its own reload
//  and its own trigger discipline, so a machine's firepower is a
//  consequence of what the player stuck on it rather than a stat.
//
//  Two objects live here:
//    Projectiles   a pool of live shots, shared by everything that fires
//    WeaponSystem  one machine's plates, their ammo and their triggers
// ============================================================

const _v = new THREE.Vector3();
const _to = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _localUp = new THREE.Vector3();
const _lead = new THREE.Vector3();
const _prev = new THREE.Vector3();
const _seg = new THREE.Vector3();
const _near = new THREE.Vector3();

/**
 * How a held trigger loosens up, in seconds to reach full bloom, seconds to
 * settle back, and how much wider the cone gets at the top.
 *
 * The point is a reason to let go, not a punishment for shooting: a long
 * burst still lands, it just stops being precise. Settling is faster than
 * warming so a short tap costs nothing at all.
 */
const WARM_UP = 1.6;
const WARM_DOWN = 0.7;
const WARM_BLOOM = 1.5;
const _near2 = new THREE.Vector3();
const _hitAt = new THREE.Vector3();
/** Where a beam ends, and the line it is looked for along. */
const _burn = new THREE.Vector3();
const _wall = new THREE.Vector3();
const _ray = new THREE.Ray();
const _up = new THREE.Vector3(0, 1, 0);
const _zero = new THREE.Vector3();
/** +Z, the axis every bolt and beam is modelled along. */
const _FORWARD = new THREE.Vector3(0, 0, 1);
const _back = new THREE.Vector3();
const _front = new THREE.Vector3();
const _turn = new THREE.Quaternion();
const _put = new THREE.Matrix4();
const _big = new THREE.Vector3();

/**
 * Closest approach of the segment a→b to a sphere. Writes the contact point
 * into `out` and returns it, or null for a miss.
 *
 * Shared by the projectile sweep and the laser: both are asking the same
 * question — "does this line touch that machine" — and a second copy of it
 * is a second place for the answer to drift.
 */
export function segmentHitsSphere(a, b, centre, radius, out) {
  _seg.copy(b).sub(a);
  const len2 = _seg.lengthSq();
  let u = 0;
  if (len2 > 1e-9) u = clamp01(_v.copy(centre).sub(a).dot(_seg) / len2);
  out.copy(a).addScaledVector(_seg, u);
  return out.distanceTo(centre) <= radius ? out : null;
}

/**
 * Closest approach of the segment a→b to an upright capsule: a vertical
 * segment of half-length `halfHeight` centred on `centre`, thickened by
 * `radius`. Writes the contact point on the SHOT into `out` and returns it,
 * or null for a miss.
 *
 * A machine is not a ball. Modelled as one, the sphere has to be as wide as
 * the machine is tall or its head and feet stop existing — and a seven-metre
 * walker then eats every round that passes three metres to the side of it.
 * That is most of what "everything hits" was: not the aim, the target.
 *
 * A standing column is the honest shape. It is as wide as the machine
 * actually is, so stepping aside works; it is as tall as the machine
 * actually is, so shooting one in the legs still counts.
 */
export function segmentHitsCapsule(a, b, centre, halfHeight, radius, out) {
  if (!(halfHeight > 0)) return segmentHitsSphere(a, b, centre, radius, out);
  _seg.copy(b).sub(a);                      // d
  _v.copy(a).sub(centre);                   // w

  // With the axis exactly upright, the vertical term drops out of the
  // distance the moment the axis point is free to slide: what is left is the
  // horizontal miss, and that is what picks the point along the shot.
  const flat2 = _seg.x * _seg.x + _seg.z * _seg.z;
  let u = flat2 > 1e-12
    ? clamp01(-(_v.x * _seg.x + _v.z * _seg.z) / flat2)
    : 0;
  let t = _v.y + u * _seg.y;

  // Past the end of the column the axis point is pinned, and the best point
  // along the shot has to be solved again against that fixed end — the cap.
  if (t < -halfHeight || t > halfHeight) {
    t = t < -halfHeight ? -halfHeight : halfHeight;
    const len2 = _seg.lengthSq();
    if (len2 > 1e-12) {
      u = clamp01(-((_v.x * _seg.x) + (_v.y - t) * _seg.y + (_v.z * _seg.z)) / len2);
    }
  }

  out.copy(a).addScaledVector(_seg, u);
  _near2.copy(centre).setY(centre.y + t);
  return out.distanceTo(_near2) <= radius ? out : null;
}

/**
 * Where a shot that passed through `at` went into a machine.
 *
 * What a hit is worked out from is the point on the shot nearest the MIDDLE
 * of what it hit, and that is where its sparks were drawn: two thirds of the
 * way in to the centre of the machine, behind its own armour.
 */
export function onSkin(at, dir, t, out) {
  const flat = Math.max(0.3, Math.hypot(dir.x, dir.z));
  const x = at.x - t.position.x;
  const z = at.z - t.position.z;
  const along = (x * dir.x + z * dir.z) / flat;
  const wide = (t.hitRadius ?? t.radius) * 1.12;
  const chord = wide * wide - (x * x + z * z - along * along);
  const back = chord > 0 ? along + Math.sqrt(chord) : 0;
  return out.copy(at).addScaledVector(dir, -Math.max(0, back) / flat);
}

// ---------------------------------------------------------- how a round looks
//
// Most of them are light and nothing else, drawn as strokes: see Light.js.
// Two are THINGS, with a motor or a fuse in them, and those have a body.

/**
 * What each weapon's round is drawn as.
 *
 * `wide` is in radii of the round, light and all; `long` multiplies how far
 * it reaches back along its own path. `trace` leaves the whole line it flew
 * hanging in the air for that many seconds.
 *
 * Kept here and not in EQUIP_META on purpose. Every number in that table is
 * a rule, and `balanceStamp` reads all of them: a glow made a hand wider in
 * there would have turned away every recording ever made.
 */
export const ROUND_LOOK = {
  beam: { wide: 3.4, long: 1.35, hot: 1 },
  gatling: { wide: 2.0, long: 1.15, hot: 0.75 },
  shot: { wide: 2.1, long: 1.7, hot: 0.7 },
  spread: { wide: 1.7, long: 2.4, hot: 0.85 },
  magnum: { wide: 2.6, long: 3.0, hot: 1 },
  sniper: { wide: 4.4, long: 1.6, hot: 1, trace: 0.55 },
};
const PLAIN_LOOK = { wide: 2.2, long: 1, hot: 0.8 };

/** Paint a whole geometry one colour, so several can share a material. */
function painted(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.deleteAttribute('uv');
  return geo.index ? geo.toNonIndexed() : geo;
}

/**
 * A missile, nose along +Z, about seven radii long: a dart with four fins
 * swept off the back of it.
 *
 * It was a cone drawn as light, which next to its own trail is a brighter
 * piece of the trail. What makes it a missile is that the front of it is
 * dark and the back of it is burning.
 */
function missileGeometry() {
  const parts = [
    painted(new THREE.CylinderGeometry(0.62, 0.46, 3.6, 6).rotateX(Math.PI / 2), 0x4a5262),
    painted(new THREE.ConeGeometry(0.62, 2.3, 6).rotateX(Math.PI / 2).translate(0, 0, 2.95), 0xd6dce6),
  ];
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.BufferGeometry();
    // A triangle, and the same one from behind.
    const v = [0, 0.4, 0.3, 0, 1.75, -2.4, 0, 0.4, -1.8];
    fin.setAttribute('position', new THREE.Float32BufferAttribute(
      [...v, v[0], v[1], v[2], v[6], v[7], v[8], v[3], v[4], v[5]], 3,
    ));
    fin.computeVertexNormals();
    parts.push(painted(fin.rotateZ((i + 0.5) * Math.PI / 2), 0x8d97a8));
  }
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return geo;
}

/** A grenade: a faceted shell with a band round it that says it is live. */
function grenadeGeometry() {
  const parts = [
    painted(new THREE.IcosahedronGeometry(1, 0), 0x3a4250),
    painted(new THREE.CylinderGeometry(1.02, 1.02, 0.24, 8), 0xe6ecf4),
  ];
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return geo;
}

/**
 * Are these two on the same side?
 *
 * Only ever true when BOTH of them say which side they are on. Anything
 * without an answer — a stand-in, a wreck, a test dummy — is fair game,
 * which is the safe way round: a shot that fails to hit is a bug you can
 * see, and a shot that hits its own team is a bug you cannot.
 */
export function sameSide(owner, target) {
  return owner != null
    && owner.side !== undefined && target.side !== undefined
    && owner.side === target.side;
}

/**
 * How far along a straight line the first solid thing is, or Infinity.
 *
 * For the weapon with no rounds in it. A round finds cover by arriving
 * inside it; a beam arrives everywhere at once, and until this it went
 * through every pillar in the arena as though it were not there.
 */
function distanceToCover(world, from, direction, range) {
  _ray.origin.copy(from);
  _ray.direction.copy(direction);
  let best = Infinity;
  for (const box of world?.colliders ?? []) {
    // A muzzle already poking into a wall is a beam that stops there.
    if (box.containsPoint(from)) return 0;
    if (!_ray.intersectBox(box, _wall)) continue;
    const d = _wall.distanceTo(from);
    if (d < best) best = d;
  }
  return best <= range ? best : Infinity;
}


/**
 * How far a missile has to open up past its closest approach before it
 * accepts that it missed, in metres.
 *
 * Not zero: a target jinking across the nose makes the range wobble by a
 * few centimetres, and a missile that gave up on that would never reach
 * anything. Not large either — the whole point is that it gives up.
 */
const HOMING_GIVE_UP = 2;

export class Projectiles {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./World.js').World} world
   */
  constructor(scene, world, { max = PROJECTILE_POOL } = {}) {
    this.scene = scene;
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'projectiles';
    scene.add(this.group);

    /** Every round, beam and trace there is, in one draw. */
    this.strokes = new Strokes(max * 2 + 128);
    this.group.add(this.strokes.mesh);

    // The two that have a body, each of them one draw however many there are.
    this.bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.missiles = this._makeBodies(missileGeometry(), Math.min(max, 160));
    this.grenades = this._makeBodies(grenadeGeometry(), Math.min(max, 48));

    /**
     * Beams are not projectiles: a laser exists between two points for as
     * long as the trigger is held. They get their own short-lived pool so
     * the weapon can simply re-issue one every frame.
     */
    this.beams = Array.from({ length: 8 }, () => ({
      from: new THREE.Vector3(), to: new THREE.Vector3(), tint: new THREE.Color(), width: 0, life: 0,
    }));
    /** Lines still hanging in the air after the round that drew them. */
    this.traces = Array.from({ length: 10 }, () => ({
      from: new THREE.Vector3(), to: new THREE.Vector3(), tint: new THREE.Color(),
      width: 0, life: 0, maxLife: 1,
    }));
    /** How long this has been running, for the light that moves along a beam. */
    this.clock = 0;

    /** @type {Array<object>} every slot, live or not */
    this.pool = [];
    for (let i = 0; i < max; i++) this.pool.push(this._makeSlot());
    this._cursor = 0;
    /**
     * How many times a round was taken from a slot still in flight.
     *
     * Zero for anything the weapon table allows. Anything else means the
     * pool is now the thing deciding whether a shot lands.
     */
    this.starved = 0;
    /** Hits accumulated this frame, for the caller to turn into feedback. */
    this.hits = [];
    /**
     * Cover brought down since anybody last looked. Emptied by the caller
     * and not by `update`: a beam wears a wall before the rounds have moved.
     */
    this.broken = [];
  }

  _makeSlot() {
    const slot = {
      // Where it is, and whether it is there. Not in the scene: what is drawn
      // is a row in `strokes`, and four hundred meshes with a material each
      // was a call for every round in the air.
      mesh: new THREE.Object3D(),
      life: 0, kind: 'bolt', color: 0xffffff, tint: new THREE.Color(), look: PLAIN_LOOK,
      velocity: new THREE.Vector3(),
      damage: 0, radius: 0.2, speed: 0, turn: 0, owner: null, target: null,
      /**
       * Where it was fired from, and how distance changes what it does.
       *
       * Only the sniper carries a `rangeGain`; everything else leaves it
       * null and pays nothing for this. The origin is kept on every round
       * anyway because it costs one copy at spawn and it is the only way to
       * answer "how far has this come" without a second vector per frame.
       */
      origin: new THREE.Vector3(), rangeGain: null,
      /** Which weapon fired it, so a hit can say what hit. */
      type: null,
      /** Homing state: whether it is still steering, and its best approach. */
      homing: false, closest: Infinity,
      gravity: 0, blast: null, streak: 0, trail: null,
    };
    slot.mesh.visible = false;
    return slot;
  }

  /** Room for `max` of one solid thing. */
  _makeBodies(geo, max) {
    const mesh = new THREE.InstancedMesh(geo, this.bodyMat, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    // Drawn empty once, so that its shader is built before the first of them
    // is fired rather than by it.
    mesh.onBeforeRender = () => { mesh.userData.ready = true; };
    this.group.add(mesh);
    return mesh;
  }

  /**
   * A smoke trail, made once per slot and kept. Only missiles ask for one,
   * and there are never many missiles live, so this stays cheap — but the
   * ribbon is reused rather than rebuilt, because allocating a geometry per
   * shot is how a weapon becomes a frame-rate problem.
   */
  _ensureTrail(s) {
    if (!s.trail) {
      s.trail = new Ribbon();
      this.group.add(s.trail.mesh);
    }
    return s.trail;
  }

  _resetTrail(s, at) {
    this._ensureTrail(s).start(at, s.color, Math.max(0.12, s.radius * 0.9));
  }

  _advanceTrail(s) {
    s.trail?.push(s.mesh.position, s.velocity, 0.35 + 0.6 * clamp01(s.life / Math.max(0.001, s.maxLife)));
  }

  /**
   * Draw a beam for a moment. Called every frame a laser is held, so the
   * lifetime is barely longer than a frame: no caller has to remember to
   * turn it off.
   */
  beam({ from, to, width = 0.4, color = 0xffffff }) {
    const b = this.beams.find((x) => x.life <= 0) ?? this.beams[0];
    b.life = 0.05;
    b.width = width;
    b.tint.setHex(color);
    b.from.copy(from);
    b.to.copy(to);
    return b;
  }

  /**
   * Take the next free slot. When every slot is live the oldest one is
   * recycled — dropping a shot the player asked for reads far worse than
   * clipping a tracer that is already on its way out.
   */
  _take() {
    for (let i = 0; i < this.pool.length; i++) {
      const s = this.pool[(this._cursor + i) % this.pool.length];
      if (s.life <= 0) { this._cursor = (this._cursor + i + 1) % this.pool.length; return s; }
    }
    /*
     * Every slot is live, so something has to give.
     *
     * The oldest round gets taken, which deletes it mid-flight — and since
     * the hit test lives on the round, a shot stops existing on its way to
     * something. `PROJECTILE_POOL` is sized so this cannot be reached by
     * any legal loadout; it stays as the answer for the illegal ones,
     * counted so a build that gets here says so instead of losing rounds
     * quietly for the rest of the fight.
     */
    this.starved++;
    const s = this.pool[this._cursor];
    this._cursor = (this._cursor + 1) % this.pool.length;
    return s;
  }

  spawn({
    position, direction, speed, life = 2, damage = 1, color = 0xffffff,
    radius = 0.2, kind = 'bolt', turn = 0, target = null, owner = null,
    gravity = 0, blast = null, streak = 0, trail = null, rangeGain = null, type = null,
  }) {
    const s = this._take();
    s.kind = kind;
    s.gravity = gravity;
    s.blast = blast;
    s.streak = streak;
    s.life = life;
    s.maxLife = life;
    // Whatever the machine that fired it is worth.
    //
    // Applied once, here, rather than at every place a hit is counted: a
    // direct hit, a blast, a beam and the number the read-out shows all
    // come off this, so scaling it here is the only way they can agree.
    // One for the player, always: a run's difficulty is what the OPPOSITION
    // is, not a discount on your own guns.
    const scale = owner?.damageScale ?? 1;
    s.damage = damage * scale;
    if (blast) s.blast = { ...blast, damage: blast.damage * scale };
    s.radius = radius;
    s.speed = speed;
    s.turn = turn;
    s.owner = owner;
    s.target = target;
    s.homing = turn > 0;
    s.closest = Infinity;
    s.origin.copy(position);
    s.rangeGain = rangeGain;
    s.type = type;

    s.velocity.copy(direction).normalize().multiplyScalar(speed);
    s.mesh.position.copy(position);
    s.color = color;
    s.tint.setHex(color);
    s.look = ROUND_LOOK[type] ?? PLAIN_LOOK;
    s.mesh.visible = true;
    if (trail) this._resetTrail(s, position);
    else if (s.trail) s.trail.mesh.visible = false;
    return s;
  }

  // ---------------------------------------------------------- on screen

  /**
   * Write out everything in the air, once per displayed frame.
   *
   * Reads the fight and changes nothing in it: a frame that is never drawn
   * is a frame the fight does not notice.
   */
  draw() {
    this.strokes.begin();
    this.missiles.count = 0;
    this.grenades.count = 0;
    for (const s of this.pool) if (s.life > 0) this._drawRound(s);
    for (const t of this.traces) if (t.life > 0) this._drawTrace(t);
    for (const b of this.beams) if (b.life > 0) this._drawBeam(b);
    this.strokes.end();
    for (const m of [this.missiles, this.grenades]) {
      m.visible = m.count > 0 || !m.userData.ready;
      if (m.count) m.instanceMatrix.needsUpdate = true;
    }
    return this;
  }

  _drawRound(s) {
    const at = s.mesh.position;
    _front.copy(s.velocity).normalize();
    if (s.kind === 'missile') {
      this._body(this.missiles, at, _turn.setFromUnitVectors(_FORWARD, _front), s.radius);
      // The motor: a short hot flame out of the back of it.
      _back.copy(at).addScaledVector(_front, -s.radius * 1.9);
      _front.multiplyScalar(-s.radius * 7.5).add(_back);
      this.strokes.add(_front, _back, s.tint, s.radius * 2.6, 1, 1);
      return;
    }
    if (s.kind === 'grenade') {
      // End over end, off the clock it already has.
      _turn.setFromAxisAngle(_big.set(_front.z, 0.2, -_front.x).normalize(), s.life * 11);
      this._body(this.grenades, at, _turn, s.radius);
      _back.copy(at).addScaledVector(s.velocity, -0.085);
      this.strokes.add(_back, at, s.tint, s.radius * 1.5, 0.7, 0.2);
      // Blinking, and faster the less it has left.
      const beat = 0.5 + 0.5 * Math.cos(26 / Math.max(0.12, s.life / s.maxLife));
      this.strokes.add(at, at, s.tint, s.radius * (2.2 + beat * 1.6), 0.45 + beat * 0.55, 0.9);
      return;
    }
    // Reaching back along the way it came, and never past where it started:
    // a round twenty metres long stuck ten metres out of the back of its gun.
    const long = (s.streak > 0 ? s.streak : Math.max(s.radius * 2, s.speed * 0.035)) * s.look.long;
    _back.copy(at).addScaledVector(_front, -Math.min(long, s.origin.distanceTo(at)));
    const left = clamp01(s.life / Math.max(0.001, s.maxLife) / 0.35);
    this.strokes.add(_back, at, s.tint, s.radius * s.look.wide, 0.3 + 0.7 * left, s.look.hot);
    if (s.look.trace) this.strokes.add(s.origin, at, s.tint, s.radius * 1.3, 0.9, 0.9, 0.5);
  }

  _body(mesh, at, turn, k) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(mesh.count++, _put.compose(at, turn, _big.setScalar(k)));
  }

  /** What is left of a line: thinning to a hair while its light spreads. */
  _drawTrace(t) {
    const k = t.life / t.maxLife;
    this.strokes.add(t.from, t.to, t.tint, t.width * (0.35 + 0.65 * k), k * k, 1, 0.8, 1);
    this.strokes.add(t.from, t.to, t.tint, t.width * (3.2 - 2 * k), 0.3 * k * k, 0, 1, 1);
  }

  /**
   * A beam: a white wire, the light round it, and knots of brighter light
   * going down it, because a line that never changes is a line somebody
   * drew and one with something moving along it is coming OUT of the gun.
   */
  _drawBeam(b) {
    const { from, to, tint, width } = b;
    const { strokes, clock } = this;
    const shake = 1 + 0.12 * Math.sin(clock * 97) + 0.08 * Math.sin(clock * 61);
    strokes.add(from, to, tint, width * 0.8 * shake, 0.42, 0, 1, 1);
    strokes.add(from, to, tint, width * 0.3, 1, 1, 1, 1);
    const len = from.distanceTo(to);
    _front.copy(to).sub(from).divideScalar(Math.max(1e-3, len));
    const n = Math.min(14, Math.ceil(len / 6));
    for (let i = 0; i < n; i++) {
      const at = ((i + (clock * 11) % 1) / n) * len;
      _v.copy(from).addScaledVector(_front, at);
      _back.copy(from).addScaledVector(_front, Math.max(0, at - 2.6));
      strokes.add(_back, _v, tint, width * 0.72, 0.8, 0.8);
    }
    strokes.add(from, from, tint, width * 1.7 * shake, 0.8, 1);
    strokes.add(to, to, tint, width * 2.0 * shake, 0.8, 1);
  }

  /**
   * Advance every live shot and resolve what it hits.
   * @param {number} dt
   * @param {Array<import('./Robot.js').Robot>} targets everything shootable
   */
  update(dt, targets = []) {
    this.hits.length = 0;
    const r = this.world?.arenaRadius ?? 400;

    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
    }
    for (const t of this.traces) t.life = Math.max(0, t.life - dt);
    this.clock += dt;

    for (const s of this.pool) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { this._trace(s, s.mesh.position); this._kill(s); continue; }

      // ---- homing: steer, never teleport. A missile you cannot outrun is
      // not a missile, it is a cutscene.
      //
      // And it gets ONE go. The moment it has passed its closest approach —
      // flown by, or been outrun — the steering stops and it carries
      // straight on. A missile that keeps turning until its fuel runs out
      // circles back and comes at you again, and again, so dodging it buys
      // nothing: the only thing that ever ends the chase is being hit by
      // it. Giving up is what makes the dodge mean something.
      if (s.homing && s.target?.alive) {
        _to.copy(s.target.position).sub(s.mesh.position);
        const range = _to.length();
        if (range <= s.closest + HOMING_GIVE_UP) {
          if (range < s.closest) s.closest = range;
          if (range > 1e-3) {
            _to.divideScalar(range);
            _dir.copy(s.velocity).normalize();
            const cos = Math.min(1, Math.max(-1, _dir.dot(_to)));
            const step = Math.min(Math.acos(cos), s.turn * dt);
            if (step > 1e-5) {
              _v.crossVectors(_dir, _to);
              if (_v.lengthSq() < 1e-8) _v.copy(_up);
              _dir.applyAxisAngle(_v.normalize(), step);
              s.velocity.copy(_dir).multiplyScalar(s.speed);
            }
          }
        } else {
          s.homing = false;
        }
      }

      // Lobbed rounds arc. The drop is what makes a grenade a grenade
      // rather than a slow bullet.
      if (s.gravity) s.velocity.y -= s.gravity * dt;

      _prev.copy(s.mesh.position);
      s.mesh.position.addScaledVector(s.velocity, dt);
      this._advanceTrail(s);

      // ---- terrain
      const p = s.mesh.position;
      const groundY = this.world?.groundHeight?.(p.x, p.z) ?? 0;
      // Cover stops rounds, and wears out. The pillars have stood there
      // since the first build and only ever broke a lock — you could hide
      // behind one and still be shot through it, which is worse than having
      // no cover at all, because it looks like it should work.
      const inCover = this.world?.blocksAt?.(p) ?? false;
      // Cover takes what a machine standing there would have taken: a round
      // that is only a third of itself at this range does not chew through
      // a pillar as though it were at full strength.
      if (inCover) this.wear(p, Projectiles.damageAt(s, p));
      if (inCover || p.y <= groundY + 0.05 || Math.hypot(p.x, p.z) > r + 8) {
        // A plain round reports where it struck; one with a blast reports
        // the blast instead, which is the bigger event and the one worth
        // drawing.
        if (!s.blast) this.hits.push(this._hitRecord(s, p, null, 0));
        this._detonate(s, p, targets);
        this._trace(s, p);
        this._kill(s);
        continue;
      }

      // ---- machines
      // Swept, not sampled: a gatling round covers three metres in a frame,
      // which is further than some machines are wide. Testing only the
      // endpoint would let fast rounds pass straight through small targets.
      for (const t of targets) {
        if (!t || t === s.owner || !t.alive) continue;
        if (sameSide(s.owner, t)) continue;
        if (this._sweepHits(_prev, p, t, s.radius) === null) continue;
        const dealt = Projectiles.damageAt(s, _near);
        // The round knows where it was fired from, which is the only place
        // "how far away were they" exists. See Robot._logHurt.
        t.damage(dealt, _near, {
          type: s.type, range: s.origin.distanceTo(_near), dir: s.velocity,
        });
        this.hits.push(this._hitRecord(s, _near, t, dealt));
        this._detonate(s, _near, targets, t);
        this._trace(s, _near);
        this._kill(s);
        break;
      }
    }
    return this;
  }

  /**
   * Wear down the cover at a point, and remember it if that was the end of
   * it. The answer used to be thrown away, so a tower that had been shot out
   * from under somebody simply was not there on the next frame.
   */
  wear(point, amount) {
    const fell = this.world?.damageCover?.(point, amount);
    if (fell) this.broken.push(fell);
    return fell ?? null;
  }

  /**
   * How hard this round lands, at the point it landed.
   *
   * A weapon with no `rangeGain` answers with its damage and nothing is
   * computed. One with a gain scales linearly between two distances and
   * clamps outside them, so a shot taken across the arena is worth several
   * taken across the room.
   *
   * Computed ONCE per hit and handed to everything that reads it — the
   * machine, the read-out, the cover — for the same reason the owner's
   * damage scale is applied once at spawn: three places that work it out
   * separately are three places that can disagree.
   */
  static damageAt(s, point) {
    const g = s.rangeGain;
    if (!g) return s.damage;
    const flown = s.origin.distanceTo(point);
    const span = Math.max(1e-3, g.far - g.near);
    const t = clamp01((flown - g.near) / span);
    return s.damage * (g.min + (g.max - g.min) * t);
  }

  /**
   * What a hit looks like to whatever is going to draw it: where, on whom,
   * how hard — and the two things only the round itself knows, which way it
   * was travelling and what colour it was.
   */
  _hitRecord(s, at, robot, damage) {
    const dir = s.velocity.clone().normalize();
    return {
      position: robot ? onSkin(at, dir, robot, new THREE.Vector3()) : at.clone(),
      robot,
      damage,
      color: s.color,
      dir,
      radius: s.radius,
      type: s.type,
      by: s.owner,
    };
  }

  /**
   * Closest approach of the segment a→b to a machine's own hit volume.
   * Returns the point of contact (in the shared temp `_near`) or null.
   *
   * `hitRadius` / `hitHalfHeight` are what a Robot measures off its own
   * built body. Anything without them — a stand-in, a wreck — is still a
   * plain ball of `radius`.
   */
  _sweepHits(a, b, t, pad) {
    _hitAt.copy(t.position);
    _hitAt.y += t.hitOffsetY ?? 0;
    return segmentHitsCapsule(
      a, b, _hitAt, t.hitHalfHeight ?? 0, (t.hitRadius ?? t.radius) + pad, _near,
    );
  }

  /**
   * Blast damage, for anything that carries one. Falls off with distance so
   * a near miss still counts for something and a direct hit counts for more.
   * The machine that ate the direct hit is skipped: it has been billed once
   * already, and double-charging it makes a grenade quietly the best gun in
   * the game.
   */
  _detonate(s, at, targets, direct = null) {
    if (!s.blast) return;
    const { radius, damage } = s.blast;
    for (const t of targets) {
      if (!t || !t.alive || t === s.owner || t === direct) continue;
      if (sameSide(s.owner, t)) continue;
      const d = at.distanceTo(t.position) - t.radius;
      if (d > radius) continue;
      const falloff = 1 - clamp01(Math.max(0, d) / radius);
      t.damage(damage * falloff, at);
    }
    // Reported wherever it went off — on the floor or on somebody — so the
    // explosion is drawn in both cases.
    this.hits.push({ position: at.clone(), robot: null, damage: 0, blast: radius });
  }

  /** Leave the line it flew hanging in the air, if it is one that does. */
  _trace(s, end) {
    if (!s.look.trace) return;
    const t = this.traces.find((x) => x.life <= 0)
      ?? this.traces.reduce((a, b) => (b.life < a.life ? b : a));
    t.from.copy(s.origin);
    t.to.copy(end);
    t.tint.copy(s.tint);
    t.width = s.radius * 1.5;
    t.life = s.look.trace;
    t.maxLife = s.look.trace;
  }

  _kill(s) {
    s.life = 0;
    s.target = null;
    s.homing = false;
    s.closest = Infinity;
    s.owner = null;
    s.mesh.visible = false;
    if (s.trail) s.trail.mesh.visible = false;
  }

  get liveCount() { return this.pool.reduce((n, s) => n + (s.life > 0 ? 1 : 0), 0); }

  /**
   * Empty the pool. The cursor goes back to the start too, so a cleared
   * pool is indistinguishable from a fresh one — otherwise the same volley
   * lands in different slots depending on what was fired before it, which
   * makes two runs of the same match look different when they are not.
   */
  clear() {
    for (const s of this.pool) this._kill(s);
    for (const x of [...this.beams, ...this.traces]) x.life = 0;
    this.broken.length = 0;
    this._cursor = 0;
    // And off the screen: nothing is drawn again until the next frame, and
    // a paused game has no next frame.
    return this.draw();
  }

  dispose() {
    this.clear();
    for (const s of this.pool) s.trail?.dispose();
    this.strokes.dispose();
    for (const m of [this.missiles, this.grenades]) { m.geometry.dispose(); m.dispose(); }
    this.bodyMat.dispose();
    this.group.removeFromParent();
  }
}

// ============================================================
//  WeaponSystem
// ============================================================

/**
 * One slot per weapon plate, of which exactly ONE is live at a time. The
 * trigger fires the selected plate; a separate action cycles the set, the
 * way a sub-weapon list works. Everything not selected keeps reloading in
 * the background, so switching away is how you cover a reload.
 *
 * Nothing here reaches into the scene beyond the plate's own transform,
 * which keeps the whole thing testable in node.
 */
export class WeaponSystem {
  /** @param {import('./Robot.js').Robot} robot */
  constructor(robot) {
    this.robot = robot;
    /**
     * Where scatter comes from. Handed in by whoever owns the fight so
     * every machine draws from the same replayable stream; a private
     * generator would make the salvo depend on how many machines happened
     * to fire before it.
     */
    this.random = robot.random ?? null;
    this.slots = [];
    /**
     * Rounds this rack has put in the air since it was last zeroed.
     *
     * Counted per ROUND, not per press, so a shotgun's nine pellets are
     * nine — which is what makes it comparable with the nine hits they
     * might land, and lets a run say something about aim.
     */
    this.shotsFired = 0;
    /**
     * True on any frame a round left a barrel, cleared by whoever reads it.
     *
     * Firing was the one thing a machine did that nothing else on it could
     * see: hits were reported and feedback was driven, but the act of
     * shooting reached neither the rig nor the animator, so nothing on a
     * machine could recoil.
     */
    this.firedThisFrame = false;
    /** A gun's trigger is down, whether or not a round left this step. */
    this.shooting = false;
    /** Which plate the trigger is wired to. */
    this.activeIndex = 0;
    /** 0..1 — how lit the blades are, exported for the rig. */
    this.bladeGlow = 0;
    /**
     * True on any frame a continuous beam is actually firing.
     *
     * A beam is aimed for as long as it is held, which is the opposite of
     * every other weapon here: a gun is aimed at the instant it goes off
     * and what the machine does afterwards cannot miss. So the body needs
     * to know, and this is the only place that does.
     */
    this.beaming = false;
    /** The cut it is in the middle of. */
    this.swing = new Swing(robot);
    this.build();
  }

  build() {
    this.slots = [];
    for (const node of this.robot.rig.equipNodes ?? []) {
      const meta = EQUIP_META[node.part.equipType];
      if (!meta || meta.category !== 'weapon') continue;
      this.slots.push({
        node,
        part: node.part,
        type: node.part.equipType,
        meta,
        ammo: this.magazine(meta),
        reloadT: 0,
        cooldown: 0,
        /** Semi-auto plates fire once per press, never on the hold. */
        armed: true,
        /** Continuous weapons overheat instead of running out of rounds. */
        heat: 0,
        /**
         * How long the trigger has been held, as 0..1.
         *
         * The opponents were given burst discipline and the player was not,
         * which left holding the trigger down the strictly best thing to do
         * — the gaps are where the fight is, and only one side had any.
         * This does not reduce damage or refuse to fire: it widens the cone,
         * so a long burst is still a choice and still lands, just loosely.
         */
        warmth: 0,
        span: meta.combo ? this._span(node, meta) : 0,
      });
    }
    this.activeIndex = Math.min(this.activeIndex, Math.max(0, this.slots.length - 1));
    return this;
  }

  /**
   * How far from the middle of the machine the edge of a blade gets.
   *
   * Taken once, off the machine as it stands on the bench, and not off the
   * arm: a cut that reaches by where an elbow was that frame is one nobody
   * can learn the length of.
   */
  _span(node, meta) {
    const { object3D } = this.robot;
    object3D.updateWorldMatrix(true, false);
    node.plate.updateWorldMatrix(true, false);
    const out = object3D.worldToLocal(node.plate.getWorldPosition(_v)).length();
    return out + meta.reach * (node.part.size / 0.7);
  }

  get hasWeapons() { return this.slots.length > 0; }

  /** The plate the trigger currently fires, or null on a bare chassis. */
  get active() { return this.slots[this.activeIndex] ?? null; }

  /** Select by index, wrapping. Out-of-range indices wrap rather than throw. */
  select(i) {
    if (!this.slots.length) { this.activeIndex = 0; return null; }
    const n = this.slots.length;
    this.activeIndex = ((i % n) + n) % n;
    return this.active;
  }

  /**
   * Nothing to pull the trigger on until something has come back.
   *
   * Not the same as "something is coming back": a blade with a cut left in it
   * is recovering the others and can still be used.
   */
  get dry() {
    const s = this.active;
    return !!s && s.reloadT > 0 && !(s.meta.combo && s.ammo > 0);
  }

  /** One gone, and the wait for it starts again from here. */
  spend(s) {
    s.ammo = Math.max(0, s.ammo - 1);
    s.reloadT = this.reloadTime(s.meta);
  }

  /**
   * The wait is over: what comes back.
   *
   * A magazine, for a gun. For a blade that was used until it was empty, the
   * same: all of it. For one that was put away with something left, one cut,
   * and then the wait starts over for the next. So finishing what was started
   * comes back four times as fast as poking with it, which is the point: a
   * blade that could be held down for a whole fight was held down for a whole
   * fight.
   */
  _comesBack(s) {
    const full = this.magazine(s.meta);
    s.ammo = s.meta.combo && s.ammo > 0 ? Math.min(full, s.ammo + 1) : full;
    if (s.ammo < full) s.reloadT = this.reloadTime(s.meta);
  }

  next() { return this.select(this.activeIndex + 1); }
  prev() { return this.select(this.activeIndex - 1); }

  reset() {
    this.activeIndex = Math.min(this.activeIndex, Math.max(0, this.slots.length - 1));
    for (const s of this.slots) {
      s.ammo = this.magazine(s.meta);
      s.reloadT = 0;
      s.cooldown = 0;
      s.armed = true;
      s.warmth = 0;
    }
    this.bladeGlow = 0;
    this.swing.reset();
    for (const s of this.slots) s.heat = 0;
    this.robot.shield = null;
    return this;
  }

  /** What the HUD draws: one row per plate, with the live one marked. */
  readout() {
    return this.slots.map((s, i) => ({
      active: i === this.activeIndex,
      // The battle read-out's own name for it. One language on that screen:
      // a katakana word in a strip of monospaced numerals reads as two
      // designs sharing a panel. The editor keeps the Japanese labels.
      label: s.meta.en ?? s.meta.label,
      color: s.part.bulletColor ?? s.meta.accent,
      melee: !!s.meta.combo,
      // A laser has no magazine, so its bar shows how far from overheating
      // it is — which is the number the player is actually managing.
      gauge: s.meta.beam ? 1 - s.heat : null,
      ammo: s.ammo,
      max: this.magazine(s.meta),
      reloading: s.reloadT > 0,
      reloadFrac: s.meta.reload ? 1 - clamp01(s.reloadT / this.reloadTime(s.meta)) : 1,
    }));
  }

  /**
   * @param {object} ctx
   * @param {boolean} ctx.firing        trigger held this frame
   * @param {THREE.Vector3|null} ctx.aimPoint  where the machine is aiming
   * @param {Projectiles} ctx.projectiles
   * @param {Array} ctx.targets         everything shootable
   * @param {object|null} ctx.lockTarget the locked machine, for homing and
   *   for whoever a blade goes for
   * @param {number} [ctx.keen]          how hard a blade goes in, 0..1
   */
  update(ctx, dt) {
    let {
      firing = false,
    } = ctx;
    const {
      aimPoint = null, projectiles = null, targets = [],
      lockTarget = null, effects = null, feedback = null, keen = 1,
    } = ctx;
    let blade = 0;
    let beaming = false;

    // World transforms are read straight off the posed rig, so a plate on a
    // swinging arm really does fire from where the arm is pointing. The
    // machine refreshes them once after posing itself; re-forcing a full
    // traversal here only recomputed matrices that were already correct.

    const live = this.active;
    this._shieldTick(targets, dt);

    // A machine that has just been rocked cannot shoot back for a moment.
    // Without this a stagger is decoration: you get knocked halfway across
    // the arena and land the same volley you were going to land anyway, and
    // the heavy weapons buy nothing that the light ones do not.
    if ((this.robot.body?.stagger ?? 0) > STAGGER.fireBlock) firing = false;
    this.shooting = firing && !!this.active && !this.active.meta.combo;

    for (const s of this.slots) {
      // Cooldowns and reloads run on EVERY plate, selected or not. Switching
      // away to let something reload is the point of having a set.
      s.cooldown = Math.max(0, s.cooldown - dt);
      // Only weapons that CAN be held matter here: a magnum fires once per
      // press and has nothing to settle down from.
      const auto = !s.meta.semi && (s.meta.interval ?? 1) < 0.25;
      const heating = auto && firing && s === this.active;
      s.warmth = clamp01(s.warmth + (heating ? dt / WARM_UP : -dt / WARM_DOWN));
      /*
       * Heat bleeds off whenever the beam is not actually burning.
       *
       * That is: when it is not the plate being held down, OR when it has
       * overheated and is serving its cooldown. The second half was
       * missing, and holding the trigger down — which is what everybody
       * does with a beam — left the weapon dead for the rest of the fight:
       * heat sat at 1.00, the cooldown ran out, it fired for one frame,
       * overheated again on the same frame, and started another cooldown.
       * Measured: two and a half seconds of laser, then one frame every
       * two seconds until the player let go of a button they had no reason
       * to think was the problem.
       *
       * A reload IS the cooldown. Making it cool is what the word means.
       */
      if (s.meta.beam && (s !== live || !firing || s.reloadT > 0)) {
        s.heat = Math.max(0, s.heat - dt / Math.max(0.2, this.reloadTime(s.meta)));
      }
      // A blade is not recovering while it is being swung. See Swing.
      if (s.reloadT > 0 && !(this.swing.on && this.swing.slot === s)) {
        s.reloadT = Math.max(0, s.reloadT - dt);
        if (s.reloadT === 0) this._comesBack(s);
      }

      // A plate you are not holding the trigger on is re-armed, so switching
      // to a semi-auto never carries a stale "already fired this press".
      if (!firing || s !== live) s.armed = true;
      if (s !== live || (!firing && !(s.meta.combo && this.swing.on))) continue;

      if (s.meta.combo) {
        /**
         * ---- blade: no projectile. A press is a cut: see Melee.js.
         *
         * Four cuts to a blade, and out of the same tank that flies the
         * machine for as long as it is lit. The tank was the only price it
         * had, and that made it dearer without making it a decision: the
         * answer was still to hold it down for the whole fight.
         */
        if (s.ammo <= 0 && !this.swing.on) continue;
        const body = this.robot.body;
        const drain = s.meta.drain ?? 0;
        if (drain > 0 && body) {
          if (body.energy <= 0.01) { s.armed = true; this.swing.drop(); continue; }
          /*
           * Divided by the tank, like every other thing that spends energy.
           *
           * Energy is a 0..1 gauge and ZMFBody divides BOTH what flight
           * costs and what standing still recovers by the tank size, so a
           * bigger tank lasts longer and refills slower. This took a flat
           * amount out of the same gauge, so fitting tanks slowed the
           * recovery and left the blade's cost alone — which made the blade
           * WORSE the more tanks you bolted on. Measured, holding it down
           * for a minute: no tank kept it lit the whole time, a double tank
           * managed 86% of it and a triple 59%, while the read-out drew a
           * longer energy bar each time. Now all three keep it lit.
           */
          body.energy = Math.max(0, body.energy - (drain / body.energyCapacity) * dt);
        }
        const foes = targets.filter((t) => t && t !== this.robot && t.alive && !sameSide(this.robot, t));
        if (this.swing.update(s, { firing, prefer: lockTarget, keen }, foes, dt)) blade = 1;
        continue;
      }

      if (s.meta.beam) {
        // ---- laser: a line that exists while the trigger is down, paid
        // for in heat rather than rounds.
        if (s.reloadT <= 0) {
          this._laser(s, { aimPoint, projectiles, targets, lockTarget, effects }, dt);
          // Aimed for as long as it is held, which nothing else here is.
          beaming = true;
        }
        continue;
      }

      if (s.reloadT > 0 || s.cooldown > 0) continue;
      if (!s.meta.auto && !s.armed) continue;
      if (s.ammo <= 0) { s.reloadT = this.reloadTime(s.meta); continue; }

      if (s.meta.shield) this._raiseShield(s);
      else this._shoot(s, { aimPoint, projectiles, lockTarget, effects, feedback });
      s.ammo--;
      s.cooldown = s.meta.interval / (this.robot.perks?.rate ?? 1);
      s.armed = false;
      if (s.ammo <= 0) s.reloadT = this.reloadTime(s.meta);
    }

    if (!blade) this.swing.rest(dt);

    // Ramp rather than snap: a blade that pops on is a blade that looks like
    // a bug rather than a weapon coming alive.
    this.beaming = beaming;
    const rate = blade > this.bladeGlow ? 16 : 8;
    this.bladeGlow += (blade - this.bladeGlow) * Math.min(1, rate * dt);
    this.robot.rig.setBladeGlow?.(this.bladeGlow);
    return this;
  }

  /** Rounds in a full magazine of this, on this machine. */
  magazine(meta) {
    const base = meta.ammo ?? 0;
    // Rounded up, so a launcher that holds two gets a third out of it.
    return base > 1 ? Math.ceil(base * (this.robot.perks?.rounds ?? 1) - 1e-6) : base;
  }

  /** And how long it is empty for. */
  reloadTime(meta) { return meta.reload * (this.robot.perks?.reload ?? 1); }

  /**
   * Where a plate's shots leave from, and which way they go.
   *
   * With a target locked each weapon solves its OWN intercept, because the
   * flight time depends on how fast that particular weapon's round travels —
   * the machine's aim assist leads for steering, which is a different
   * problem and, at range, a different point in space. Two passes of
   * fixed-point iteration is plenty: the third moves the answer by
   * centimetres.
   *
   * And then it deliberately aims SHORT of the answer, by the weapon's own
   * lead figure. A gun that solves the intercept exactly cannot be dodged —
   * the round is already going wherever the target is about to be, so the
   * lock does the fighting and the player watches. Aiming short leaves the
   * shot going somewhere the target can choose not to be, which is the
   * whole game: a machine that keeps moving is missed, one that stands
   * still is not. See WEAPON_LEAD_DEFAULT.
   */
  muzzle(slot, ctx, outPos = new THREE.Vector3(), outDir = new THREE.Vector3()) {
    const { aimPoint = null, lockTarget = null } = ctx ?? {};
    slot.node.plate.getWorldPosition(outPos);

    const speed = slot.meta.speed;
    if (lockTarget?.alive && speed > 0) {
      _lead.copy(lockTarget.position);
      let t = outPos.distanceTo(_lead) / speed;
      for (let i = 0; i < 2; i++) {
        _lead.copy(lockTarget.position).addScaledVector(lockTarget.velocity ?? _zero, t);
        t = outPos.distanceTo(_lead) / speed;
      }
      // Back off the intercept toward where the target actually IS.
      _lead.copy(lockTarget.position)
        .addScaledVector(lockTarget.velocity ?? _zero, t * weaponLead(slot.meta));
      outDir.copy(_lead).sub(outPos);
    } else if (aimPoint) {
      outDir.copy(aimPoint).sub(outPos);
    } else {
      // Where you are LOOKING, not where the chassis is pointed: on the
      // ground those are different, and shooting at your feet because the
      // legs are level is not what anyone means by "fire".
      outDir.copy(this.robot.body.aimForward ?? this.robot.body.forward);
    }

    if (outDir.lengthSq() < 1e-6) outDir.copy(this.robot.body.forward);
    outDir.normalize();
    return { position: outPos, direction: outDir };
  }

  _shoot(slot, ctx) {
    const { projectiles, lockTarget, effects = null, feedback = null } = ctx;
    if (!projectiles) return;
    const meta = slot.meta;
    const { position, direction } = this.muzzle(slot, ctx);
    const color = slot.part.bulletColor ?? meta.bullet;
    const scale = slot.part.size / 0.7;
    const shots = meta.shots ?? 1;

    // The flash belongs to the PLATE, not to the round: a shotgun throwing
    // nine pellets fires once, and nine flashes stacked on one barrel is a
    // white blob rather than a gun going off.
    const heft = Math.min(1.4, meta.damage * (meta.shots ?? 1) / 40);
    effects?.muzzle(position, direction, { scale: scale * (0.5 + heft), color, type: slot.type });
    // How big it sounds is how hard it hits, not how big the plate is —
    // and WHICH gun it sounds like is what kind of weapon it is.
    feedback?.fire?.(heft / 1.4, this.robot.isPlayer,
      WEAPON_VOICE[slot.type] ?? DEFAULT_VOICE);

    // Local frame of the shot: right, then up. Used for both the deliberate
    // fan of a shotgun and the random scatter of a gatling.
    _right.crossVectors(direction, _up);
    if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
    _right.normalize();
    _localUp.crossVectors(_right, direction).normalize();

    const bloom = 1 + (slot?.warmth ?? 0) * WARM_BLOOM;
    for (let i = 0; i < shots; i++) {
      _dir.copy(direction);
      if (meta.spread) {
        if (shots > 1) {
          // A deliberate fan: odd counts keep one pellet dead centre.
          _dir.applyAxisAngle(_localUp, (i - (shots - 1) / 2) * meta.spread * bloom);
        } else {
          // Scatter in both axes, so held fire reads as a stream not a line.
          const rng = this.random;
          _dir.applyAxisAngle(_localUp, (rng ? rng.signed() * 0.5 : 0) * meta.spread * bloom);
          _dir.applyAxisAngle(_right, (rng ? rng.signed() * 0.5 : 0) * meta.spread * bloom);
        }
      }
      this.shotsFired++;
      this.firedThisFrame = true;
      // A salvo is thrown WIDE and then homes back in. Without the scatter
      // five homing missiles fly as one missile with five sprites in it.
      let speed = meta.speed;
      if (meta.scatter && shots > 1) {
        const rng = this.random;
        _dir.applyAxisAngle(direction, (i / shots) * Math.PI * 2);
        _dir.applyAxisAngle(_right, (rng ? rng.signed() * 0.5 : 0) * meta.scatter);
        if (rng) speed *= 0.8 + rng.unit() * 0.4;
      }
      projectiles.spawn({
        position,
        direction: _dir,
        speed,
        life: meta.life,
        damage: meta.damage,
        radius: meta.radius * scale,
        color,
        kind: meta.shape ?? (meta.turn ? 'missile' : 'bolt'),
        streak: (meta.streak ?? 0) * scale,
        gravity: meta.gravity ?? 0,
        blast: meta.blast ?? null,
        trail: meta.trail ?? null,
        turn: meta.turn ?? 0,
        target: meta.turn ? lockTarget : null,
        owner: this.robot,
        // Null for every weapon but the sniper, and the pool checks for it
        // once per hit rather than per frame.
        rangeGain: meta.rangeGain ?? null,
      type: slot.type,
      });
    }
  }

  /**
   * The laser. A hitscan line out to `range`, damaging the first machine it
   * crosses for as long as it is held.
   *
   * Held fire is billed as HEAT rather than ammunition: the interesting
   * decision with a continuous weapon is when to let go, and a magazine
   * cannot express that.
   */
  _laser(slot, ctx, dt) {
    const {
      projectiles = null, targets = [], aimPoint = null, lockTarget = null, effects = null,
    } = ctx;
    const spec = slot.meta.beam;
    const { position, direction } = this.muzzle(slot, { aimPoint, lockTarget });
    // What the machine holding it is worth, the same as every round it fires.
    const bite = spec.dps * dt * (this.robot.damageScale ?? 1);

    // A beam's magazine is how long it can be held.
    slot.heat = clamp01(slot.heat + (spec.drain / (this.robot.perks?.rounds ?? 1)) * dt);
    if (slot.heat >= 1) {
      // Overheated: it stops, and the cool-down is a full reload.
      slot.reloadT = this.reloadTime(slot.meta);
      slot.heat = 1;
      return;
    }

    _to.copy(position).addScaledVector(direction, spec.range);
    let hit = null;
    // Nothing behind cover is in reach, and the cover itself is.
    const wall = distanceToCover(projectiles?.world, position, direction, spec.range);
    let best = wall;
    for (const t of targets) {
      if (!t || t === this.robot || !t.alive) continue;
      if (sameSide(this.robot, t)) continue;
      _hitAt.copy(t.position);
      _hitAt.y += t.hitOffsetY ?? 0;
      if (segmentHitsCapsule(
        position, _to, _hitAt, t.hitHalfHeight ?? 0,
        (t.hitRadius ?? t.radius) + spec.width, _near,
      ) === null) continue;
      const d = position.distanceTo(_near);
      if (d < best) { best = d; hit = t; _burn.copy(_near); }
    }
    if (hit) {
      hit.damage(bite, position, { type: slot.type, range: best, dir: direction });
      // And drawn as far as the armour, not to the middle of the machine.
      onSkin(_burn, direction, hit, _burn);
      best = position.distanceTo(_burn);
    } else if (wall < Infinity) {
      // A hand's width in, because a pillar is asked whether a point is
      // INSIDE it and the face of a box is not.
      _burn.copy(position).addScaledVector(direction, wall + 0.05);
      projectiles.wear(_burn, bite);
    }
    if (best < Infinity) {
      _to.copy(position).addScaledVector(direction, Math.max(0.2, best));
      // A shower where it lands, thinned out in time. Every frame would
      // recycle the whole pool into one spot and leave nothing for the
      // rounds arriving anywhere else.
      slot.sparkT = (slot.sparkT ?? 0) - dt;
      if (effects && slot.sparkT <= 0) {
        slot.sparkT = 0.06;
        effects.impact(_burn, direction, {
          color: slot.part.bulletColor ?? slot.meta.bullet, scale: 0.5, life: 0.16,
        });
      }
    }
    projectiles?.beam({
      from: position, to: _to,
      width: spec.width * (slot.part.size / 0.7),
      color: slot.part.bulletColor ?? slot.meta.bullet,
    });
    slot.lastBeam = { from: position.clone(), to: _to.clone(), hit: !!hit };
  }

  /** Put the barrier up. It runs on a clock from here on, not on the trigger. */
  _raiseShield(slot) {
    const spec = slot.meta.shield;
    const scale = slot.part.size / 0.7;
    this.robot.shield = {
      hp: spec.hp * scale,
      maxHp: spec.hp * scale,
      t: spec.seconds,
      seconds: spec.seconds,
      ram: spec.ram,
      reach: spec.reach * scale,
      color: slot.part.bulletColor ?? slot.meta.accent,
    };
  }

  /**
   * Run the barrier: count it down, and hurt whatever the machine drives
   * into while it is up. Ramming damage scales with closing speed, so a
   * shield is a weapon for a machine that is actually moving.
   */
  _shieldTick(targets, dt) {
    const sh = this.robot.shield;
    if (!sh) return;
    sh.t -= dt;
    if (sh.t <= 0 || sh.hp <= 0) { this.robot.shield = null; return; }

    const speed = this.robot.body?.speed ?? 0;
    const bite = sh.ram * dt * clamp01(0.3 + speed / 18) * (this.robot.damageScale ?? 1);
    for (const t of targets) {
      if (!t || t === this.robot || !t.alive) continue;
      if (sameSide(this.robot, t)) continue;
      if (this.robot.position.distanceTo(t.position) > this.robot.radius + sh.reach + t.radius) continue;
      t.damage(bite, this.robot.position, { type: 'shield', range: 0 });
    }
  }
}
