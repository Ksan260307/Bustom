import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  EQUIP_META, MELEE, weaponLead, STAGGER, WEAPON_VOICE, DEFAULT_VOICE, BEAM_GATHERS, PROJECTILE_POOL,
} from '../core/constants.js';
import { clamp01 } from '../zmf/math.js';
import { Ribbon } from './Glow.js';
import { SIGN, Signs, Strokes } from './Light.js';
import { Swing } from './Melee.js';
import { drawIlls } from './Ills.js';
import { NO_MODS } from '../core/Plates.js';
import { blow } from './Gear.js';
import { ACTS } from './Rounds.js';
import { sameSide } from './Sides.js';
import { letOff, waiting, wallAlong } from './Tricks.js';
import { ARM_LOOKS, FIRST_GROUPS } from '../core/Arms.js';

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

export { sameSide };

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
const _from = new THREE.Vector3();
const _wanted = new THREE.Vector3();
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
 * it reaches back along its own path. `head` is the ball of light at the front
 * of it, in the same radii. `trace` leaves the whole line it flew hanging in
 * the air for that many seconds, and `tail` is how much of its width is left at
 * the back: with none, anything short and fat is a tadpole.
 *
 * All of it twice what it was and more. Filmed from where the player sits, a
 * round from a gun on a nine-metre machine was a dozen pixels, most of them
 * behind the machine: you could hold a trigger down and see nothing happen.
 *
 * Kept here and not in EQUIP_META on purpose. Every number in that table is
 * a rule, and `balanceStamp` reads all of them: a glow made a hand wider in
 * there would have turned away every recording ever made.
 */
export const ROUND_LOOK = {
  beam: { wide: 7.5, long: 1.9, hot: 1, head: 9, trace: 0.16 },
  gatling: { wide: 5, long: 1.9, hot: 0.85, tail: 0.2 },
  shot: { wide: 3.8, long: 3.2, hot: 0.85, tail: 0.35 },
  spread: { wide: 3.1, long: 4.6, hot: 0.9, tail: 0.4 },
  magnum: { wide: 5, long: 4.2, hot: 1, head: 7 },
  sniper: { wide: 10, long: 1.8, hot: 1, head: 13, trace: 0.7 },
  missile: { wide: 1.7, long: 1, hot: 1 },
  grenade: { wide: 1.6, long: 1, hot: 1 },
  charge: { wide: 9, long: 2, hot: 1, head: 12, tail: 0.15, trace: 0.28 },
  pile: { wide: 3, long: 1, hot: 1, trace: 0.2 },
  bouncer: { wide: 6, long: 2.2, hot: 0.95, head: 9.5, tail: 0.25 },
  cluster: { wide: 2.4, long: 1, hot: 1 },
  ...ARM_LOOKS,
};
const PLAIN_LOOK = { wide: 4.4, long: 1.4, hot: 0.8 };

/**
 * And a big machine's are bigger. Only to look at: a round is the size its
 * gun says it is, and this is a hand held next to it for scale.
 */
const grandOf = (robot) => Math.min(1.7, Math.max(0.8, 0.55 + (robot?.stats?.extent ?? 5) * 0.09));

/**
 * One beam, as light: how fast it opens out of the gun, how far past its own
 * width it goes doing it, and how long the last of it hangs in the air.
 */
const BEAM_LOOK = { open: 0.05, over: 0.55, settle: 0.12, trace: 0.24 };

/** How wide a beam off a plate this size is, as a share of `beam.width`. */
const beamScale = (size) => 0.45 + 0.55 * (size / 0.7);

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

/** A mine: a flat drum with six feet round it and a lamp on top, lying on XZ. */
function mineGeometry() {
  const parts = [
    painted(new THREE.CylinderGeometry(0.82, 1, 0.5, 6), 0x3a4250),
    painted(new THREE.CylinderGeometry(0.42, 0.5, 0.34, 6).translate(0, 0.36, 0), 0xc8d0dc),
  ];
  for (let i = 0; i < 3; i++) {
    parts.push(painted(new THREE.BoxGeometry(2.5, 0.16, 0.3).rotateY((i / 3) * Math.PI), 0x6d7788));
  }
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return geo;
}

/** A thrown blade: a ring with three hooked teeth on it, lying on XZ. */
function discGeometry() {
  const parts = [
    painted(new THREE.TorusGeometry(0.86, 0.13, 4, 14).rotateX(Math.PI / 2), 0x5a6474),
  ];
  for (let i = 0; i < 3; i++) {
    const tooth = new THREE.BufferGeometry();
    const v = [0.7, 0, -0.5, 0.75, 0, 0.55, 1.75, 0, 0.75];
    tooth.setAttribute('position', new THREE.Float32BufferAttribute(
      [...v, v[0], v[1], v[2], v[6], v[7], v[8], v[3], v[4], v[5]], 3,
    ));
    tooth.computeVertexNormals();
    parts.push(painted(tooth.rotateY((i / 3) * Math.PI * 2), 0xe6ecf4));
  }
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return geo;
}

/** A hook, point along +Z: a barb with three flukes swept back off it. */
function hookGeometry() {
  const parts = [
    painted(new THREE.ConeGeometry(0.42, 1.5, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5), 0xd6dce6),
  ];
  for (let i = 0; i < 3; i++) {
    const fluke = new THREE.BufferGeometry();
    const v = [0, 0.2, 0.9, 0, 1.35, -0.9, 0, 0.3, -0.1];
    fluke.setAttribute('position', new THREE.Float32BufferAttribute(
      [...v, v[0], v[1], v[2], v[6], v[7], v[8], v[3], v[4], v[5]], 3,
    ));
    fluke.computeVertexNormals();
    parts.push(painted(fluke.rotateZ((i / 3) * Math.PI * 2), 0x8d97a8));
  }
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return geo;
}

/** Several painted pieces, as one. */
function welded(parts) {
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return geo;
}

/**
 * A fist, knuckles along +Z, with a cuff behind it.
 *
 * Four fingers with dark between them, folded over, and a thumb across the
 * front. On the big machines it is two metres of the screen, and two white
 * boxes that size are two white boxes.
 */
const fistGeometry = () => welded([
  painted(new THREE.BoxGeometry(1.4, 1.1, 1.1).translate(0, 0, 0.1), 0x2f3644),
  painted(new THREE.BoxGeometry(1.24, 0.2, 0.86).translate(0, 0.62, 0), 0x9aa5b6),
  ...[-0.57, -0.19, 0.19, 0.57].flatMap((x) => [
    painted(new THREE.BoxGeometry(0.31, 0.32, 0.6).translate(x, 0.44, 0.74), 0x9aa5b6),
    painted(new THREE.BoxGeometry(0.31, 0.74, 0.34).translate(x, 0.12, 1.04), 0xc2cad6),
    painted(new THREE.BoxGeometry(0.29, 0.28, 0.6).translate(x, -0.36, 0.8), 0x6d7788),
    painted(new THREE.OctahedronGeometry(0.19, 0).translate(x, 0.5, 1.1), 0xff8a4a),
  ]),
  painted(new THREE.BoxGeometry(0.34, 0.4, 0.95).rotateY(0.2).translate(-0.86, -0.16, 0.5), 0x8d97a8),
  painted(new THREE.BoxGeometry(0.8, 0.28, 0.28).translate(-0.5, -0.24, 1.26), 0x8d97a8),
  painted(new THREE.CylinderGeometry(0.66, 0.84, 1, 8).rotateX(Math.PI / 2).translate(0, 0, -0.9), 0x3a4250),
  painted(new THREE.CylinderGeometry(0.8, 0.8, 0.2, 8).rotateX(Math.PI / 2).translate(0, 0, -0.56), 0xc2cad6),
  painted(new THREE.CylinderGeometry(0.96, 0.96, 0.24, 8).rotateX(Math.PI / 2).translate(0, 0, -1.26), 0xd2503c),
]);

/** A ball with studs on it, and a band. */
const bombGeometry = () => welded([
  painted(new THREE.IcosahedronGeometry(0.86, 1), 0x2f3644),
  painted(new THREE.CylinderGeometry(0.9, 0.9, 0.2, 10), 0xc8d0dc),
  ...[[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]].map(([x, y, z]) => painted(
    new THREE.BoxGeometry(0.3, 0.3, 0.3).translate(x * 0.88, y * 0.88, z * 0.88), 0x8d97a8,
  )),
]);

/** A gun on three legs, muzzle along +Z, standing on XZ. */
const turretGeometry = () => welded([
  ...[0, 1, 2].map((i) => painted(
    new THREE.BoxGeometry(0.22, 1.5, 0.3).rotateX(0.6).translate(0, 0.6, 0.62).rotateY((i / 3) * Math.PI * 2), 0x6d7788,
  )),
  painted(new THREE.CylinderGeometry(0.5, 0.62, 0.4, 8).translate(0, 1.2, 0), 0x3a4250),
  painted(new THREE.BoxGeometry(1, 0.8, 1.3).translate(0, 1.7, 0), 0xd6dce6),
  painted(new THREE.CylinderGeometry(0.17, 0.2, 1.5, 6).rotateX(Math.PI / 2).translate(-0.24, 1.7, 1.2), 0x3a4250),
  painted(new THREE.CylinderGeometry(0.17, 0.2, 1.5, 6).rotateX(Math.PI / 2).translate(0.24, 1.7, 1.2), 0x3a4250),
]);

/** A little gun with fins that flies by itself, muzzle along +Z. */
const bitGeometry = () => welded([
  painted(new THREE.ConeGeometry(0.42, 2.4, 5).rotateX(Math.PI / 2).translate(0, 0, 0.6), 0xe6ecf4),
  painted(new THREE.BoxGeometry(2.6, 0.12, 0.7).translate(0, 0, -0.5), 0x5a6474),
  painted(new THREE.BoxGeometry(0.12, 1.2, 0.7).translate(0, 0.3, -0.6), 0x5a6474),
]);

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


/** The most a round goes round in its one turn, in radians: half way. */
const MOST_TURN = Math.PI;

/** A step longer than this could go through a pillar between two looks at it, in metres. */
const THICK = 2;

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
    this.grenades = this._makeBodies(grenadeGeometry(), Math.min(max, 160));
    this.bodies = {
      missile: this.missiles,
      grenade: this.grenades,
      mine: this._makeBodies(mineGeometry(), Math.min(max, 72)),
      disc: this._makeBodies(discGeometry(), Math.min(max, 48)),
      hook: this._makeBodies(hookGeometry(), Math.min(max, 24)),
      fist: this._makeBodies(fistGeometry(), Math.min(max, 24)),
      bomb: this._makeBodies(bombGeometry(), Math.min(max, 72)),
      turret: this._makeBodies(turretGeometry(), Math.min(max, 24)),
      bit: this._makeBodies(bitGeometry(), Math.min(max, 48)),
    };
    /** Marks that last as long as a round does: where a mine is, where light will fall. */
    this.signs = new Signs(256);
    this.group.add(this.signs.mesh);

    /**
     * Beams are not projectiles: a laser exists between two points for as
     * long as the trigger is held. They get their own short-lived pool so
     * the weapon can simply re-issue one every frame.
     */
    this.beams = Array.from({ length: 8 }, () => ({
      from: new THREE.Vector3(), to: new THREE.Vector3(), tint: new THREE.Color(),
      width: 0, life: 0, lit: 0, gather: 0,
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
    /** And what beams have landed since the last one. They go before the rounds do. */
    this.burnt = [];
    /**
     * Cover brought down since anybody last looked. Emptied by the caller
     * and not by `update`: a beam wears a wall before the rounds have moved.
     */
    this.broken = [];
    /**
     * Things worth seeing that are not hits: a disc turning round, a wave
     * coming up out of the floor. Read by whoever draws, and empty again at
     * the start of the next step. See `mark`.
     */
    this.marks = [];
    /** How many of either there were when they were last there to be read. */
    this._shown = { hits: 0, marks: 0 };
  }

  _makeSlot() {
    const slot = {
      // Where it is, and whether it is there. Not in the scene: what is drawn
      // is a row in `strokes`, and four hundred meshes with a material each
      // was a call for every round in the air.
      mesh: new THREE.Object3D(),
      life: 0, kind: 'bolt', color: 0xffffff, tint: new THREE.Color(), look: PLAIN_LOOK,
      velocity: new THREE.Vector3(),
      damage: 0, radius: 0.2, shown: 0.2, speed: 0, turn: 0, owner: null, target: null,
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
      /**
       * Homing: whether its one turn is still to come or going on, how long
       * it flies before it, how far round it may still go, and how fast it
       * leaves afterwards.
       */
      homing: false, after: 0, left: 0, rush: 0, lead: 0, burnt: 0,
      /** The nearest anything has been to one with a fuse in it. */
      closest: Infinity,
      gravity: 0, blast: null, streak: 0, trail: null,
      /**
       * What it does besides fly, out of ACTS, and the numbers it does it
       * with. `stage` is how far through that it is, `met` who it has been
       * through already, `gun` the plate it came off, and `tail` where the
       * line it is drawing starts, which is not where it was fired from once
       * it has bounced.
       */
      act: null, does: null, spec: null, stage: 0, met: [], gun: null, held: 0,
      /**
       * Which way it was let go, for what has no speed to say so; which of
       * the ones let go together it is; what it last did to somebody; and the
       * places it has been, for what is all of them at once.
       */
      aim: new THREE.Vector3(0, 0, 1), nth: 0, dealt: 0, path: null,
      on: new THREE.Vector3(0, 1, 0), tail: new THREE.Vector3(),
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
    this._ensureTrail(s).start(at, s.color, Math.max(0.12, s.shown * 1.5));
  }

  _advanceTrail(s) {
    s.trail?.push(s.mesh.position, s.velocity, 0.35 + 0.6 * clamp01(s.life / Math.max(0.001, s.maxLife)));
  }

  /**
   * Draw a beam for a moment. Called every step one is lit, so it lives until
   * the next one and no longer: no caller has to remember to turn it off.
   *
   * @param {number} p.lit     how long it has been burning, in seconds
   * @param {number} p.gather  0..1 on the way to being lit, and 0 once it is
   */
  beam({ from, to, width = 0.4, color = 0xffffff, lit = 1, gather = 0 }) {
    const b = this.beams.find((x) => x.life <= 0) ?? this.beams[0];
    b.life = 0.025;
    b.width = width;
    b.lit = lit;
    b.gather = gather;
    b.tint.setHex(color);
    b.from.copy(from);
    b.to.copy(to);
    return b;
  }

  /** And what is left of it once it goes out. */
  beamOut({ from, to, width = 0.4, color = 0xffffff }) {
    const t = this._freeTrace();
    t.from.copy(from);
    t.to.copy(to);
    t.tint.setHex(color);
    t.width = width * 0.7;
    t.life = BEAM_LOOK.trace;
    t.maxLife = BEAM_LOOK.trace;
    return t;
  }

  /** A beam bit something. Told the way a round tells it, so it is felt the same. */
  bitten(hit) { this.burnt.push(hit); }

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
    gravity = 0, blast = null, streak = 0, trail = null, rangeGain = null, type = null, heft = 1,
    after = 0, rush = 0, lead = 0, act = null, spec = null, stage = 0, gun = null, nth = 0,
  }) {
    const s = this._take();
    s.act = act;
    s.does = ACTS[act] ?? null;
    s.spec = spec;
    s.stage = stage;
    s.gun = gun;
    s.held = 0;
    s.nth = nth;
    s.dealt = 0;
    s.path = null;
    s.aim.copy(direction);
    if (s.aim.lengthSq() > 1e-9) s.aim.normalize();
    s.met.length = 0;
    s.tail.copy(position);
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
    s.closest = Infinity;
    s.homing = turn > 0;
    s.after = after;
    s.left = MOST_TURN;
    s.rush = rush;
    s.lead = lead;
    s.burnt = 0;
    s.origin.copy(position);
    s.rangeGain = rangeGain;
    s.type = type;
    s.heft = heft;

    s.velocity.copy(direction).normalize().multiplyScalar(speed);
    s.mesh.position.copy(position);
    s.color = color;
    s.tint.setHex(color);
    s.look = ROUND_LOOK[type] ?? PLAIN_LOOK;
    s.shown = radius * grandOf(owner);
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
  draw(robots = []) {
    this.strokes.begin();
    this.signs.begin();
    const bodies = this._solids ??= Object.values(this.bodies);
    for (const m of bodies) m.count = 0;
    for (const s of this.pool) if (s.life > 0) this._drawRound(s);
    for (const t of this.traces) if (t.life > 0) this._drawTrace(t);
    for (const b of this.beams) if (b.life > 0) this._drawBeam(b);
    drawIlls(this, robots);
    this.strokes.end();
    this.signs.end();
    for (const m of bodies) {
      m.visible = m.count > 0 || !m.userData.ready;
      if (m.count) m.instanceMatrix.needsUpdate = true;
    }
    return this;
  }

  _drawRound(s) {
    if (s.does?.draw?.(this, s)) return;
    const at = s.mesh.position;
    const big = s.shown;
    _front.copy(s.velocity).normalize();
    if (s.kind === 'missile') {
      const k = big * s.look.wide;
      this._body(this.missiles, at, _turn.setFromUnitVectors(_FORWARD, _front), k);
      // The motor: a short hot flame out of the back of it, and the light of
      // it. Barely lit on the way out, and all of it once it has turned, with
      // a flash as it catches: that is the moment to be somewhere else.
      const lit = s.rush ? (s.homing ? 0.45 : 1.5) : 1;
      const flash = s.rush && !s.homing ? Math.max(0, 1 - s.burnt / 0.14) : 0;
      _back.copy(at).addScaledVector(_front, -k * 1.9);
      _front.multiplyScalar(-k * 8.5 * lit).add(_back);
      this.strokes.add(_front, _back, s.tint, k * 3.2, Math.min(1, lit * 1.4), 1);
      this.strokes.add(_back, _back, s.tint, k * (4.6 + 9 * flash), 0.7 + 0.3 * flash, 0.8 + 0.2 * flash);
      return;
    }
    if (s.kind === 'grenade') {
      // End over end, off the clock it already has.
      _turn.setFromAxisAngle(_big.set(_front.z, 0.2, -_front.x).normalize(), s.life * 11);
      const k = big * s.look.wide;
      this._body(this.grenades, at, _turn, k);
      _back.copy(at).addScaledVector(s.velocity, -0.085);
      this.strokes.add(_back, at, s.tint, k * 1.9, 0.8, 0.3);
      // Blinking, and faster the less it has left.
      const beat = 0.5 + 0.5 * Math.cos(26 / Math.max(0.12, s.life / s.maxLife));
      this.strokes.add(at, at, s.tint, k * (2.4 + beat * 2.2), 0.45 + beat * 0.55, 0.9);
      return;
    }
    // Reaching back along the way it came, and never past where it started:
    // a round twenty metres long stuck ten metres out of the back of its gun.
    const long = (s.streak > 0 ? s.streak : Math.max(s.radius * 2, s.speed * 0.035)) * s.look.long;
    _back.copy(at).addScaledVector(_front, -Math.min(long, s.tail.distanceTo(at)));
    const left = clamp01(s.life / Math.max(0.001, s.maxLife) / 0.35);
    this.strokes.add(_back, at, s.tint, big * s.look.wide, 0.3 + 0.7 * left, s.look.hot, s.look.tail ?? 0);
    if (s.look.head) this.strokes.add(at, at, s.tint, big * s.look.head, 0.9 * left, 0.9);
    if (s.look.trace) this.strokes.add(s.origin, at, s.tint, big * 2, 0.7, 0.9, 0.3);
  }

  _body(mesh, at, turn, k) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(mesh.count++, _put.compose(at, turn, _big.setScalar(k)));
  }

  /** One of the solid things, for whichever act has one. */
  solid(which, at, turn, k) { this._body(this.bodies[which], at, turn, k); }

  /** What is left of a line: thinning to a hair while its light spreads. */
  _drawTrace(t) {
    const k = t.life / t.maxLife;
    this.strokes.add(t.from, t.to, t.tint, t.width * (0.35 + 0.65 * k), k * k, 1, 0.8, 1);
    this.strokes.add(t.from, t.to, t.tint, t.width * (3.2 - 2 * k), 0.3 * k * k, 0, 1, 1);
  }

  /**
   * A beam: one column of light, white through the middle, as wide as what
   * it hits is told it is.
   *
   * It opens past its own width and settles back to it, because what sells
   * the size of a thing is watching it arrive. And light runs down it, or it
   * is a line somebody drew and not one coming OUT of the gun.
   */
  _drawBeam(b) {
    const { from, to, tint } = b;
    const { strokes, clock } = this;
    const len = from.distanceTo(to);
    _front.copy(to).sub(from).divideScalar(Math.max(1e-3, len));
    if (b.gather > 0) {
      // Drawn in along the barrel, and tighter the nearer it is to going off.
      const k = b.gather;
      strokes.add(from, from, tint, b.width * (0.5 + 1.1 * k), 0.35 + 0.65 * k, k);
      // More often than not the gun is on the far side of the machine that is
      // holding it, and what can be seen from here is the light coming round.
      this.signs.add(SIGN.GLOW, from, tint, b.width * (2 + 3 * k), 0.3 + 0.5 * k);
      this.signs.add(SIGN.FLARE, from, tint, b.width * (1 + 3.2 * k), 0.4 + 0.6 * k, 0.4, clock * 0.8);
      const shut = (clock * 2.6) % 1;
      this.signs.add(SIGN.RING, from, tint, b.width * (4.6 - 3.8 * shut), 0.75 * shut, 0.05 + 0.08 * shut);
      for (let i = 0; i < 5; i++) {
        const u = (clock * 5 + i / 5) % 1;
        const a = i * 2.4 + clock * 3;
        _right.crossVectors(_front, _up).normalize();
        _localUp.crossVectors(_right, _front);
        _v.copy(from).addScaledVector(_front, b.width * 1.2 * (1 - u))
          .addScaledVector(_right, Math.cos(a) * b.width * 2.6 * (1 - u))
          .addScaledVector(_localUp, Math.sin(a) * b.width * 2.6 * (1 - u));
        _back.copy(_v).lerp(from, -0.35);
        strokes.add(_back, _v, tint, b.width * 0.16, k * u, 1);
      }
      return;
    }
    const open = clamp01(b.lit / BEAM_LOOK.open);
    const past = BEAM_LOOK.over * (1 - clamp01((b.lit - BEAM_LOOK.open) / BEAM_LOOK.settle));
    const shake = 1 + 0.05 * Math.sin(clock * 97) + 0.04 * Math.sin(clock * 61);
    const width = b.width * open * (1 + past) * shake;
    strokes.add(from, to, tint, width * 2.3, 0.3, 0, 1, 1);
    strokes.add(from, to, tint, width * 1.25, 1, 0.35, 1, 1);
    strokes.add(from, to, tint, width * 0.8, 1, 1, 1, 1);
    const n = Math.min(12, Math.ceil(len / 8));
    for (let i = 0; i < n; i++) {
      const at = ((i + (clock * 9) % 1) / n) * len;
      _v.copy(from).addScaledVector(_front, at);
      _back.copy(from).addScaledVector(_front, Math.max(0, at - 7));
      strokes.add(_back, _v, tint, width * 1.5, 0.6, 0.6);
    }
    strokes.add(from, from, tint, width * 2.5, 0.9, 1);
    strokes.add(to, to, tint, width * 3.1 * shake, 0.9, 1);
  }

  /**
   * The one turn a homing round has.
   *
   * It used to steer for as long as it was getting nearer, and somebody who
   * kept moving was followed round every corner of it: measured, a missile
   * turned three times on the way over and as many as seven. There was no
   * moment to dodge at, because whatever you did it had not finished.
   *
   * So it flies straight for `after`, comes round once on to where whoever it
   * is for is going to be, and that is all the steering there is. From there
   * it is a bullet, and a fast one. The turn is what you watch for, and going
   * the other way once it has been made is what beats it.
   */
  _turnOnce(s, dt) {
    if (s.maxLife - s.life < s.after) return;
    let done = true;
    if (s.target?.alive) {
      const t = s.target;
      const takes = s.mesh.position.distanceTo(t.position) / (s.rush || s.speed);
      _to.copy(t.position);
      if (t.velocity) _to.addScaledVector(t.velocity, takes * s.lead);
      _to.sub(s.mesh.position);
      const range = _to.length();
      if (range > 1e-3) {
        _to.divideScalar(range);
        _dir.copy(s.velocity).normalize();
        const off = Math.acos(Math.min(1, Math.max(-1, _dir.dot(_to))));
        const step = Math.min(off, s.turn * dt, s.left);
        if (step > 1e-5) {
          _v.crossVectors(_dir, _to);
          if (_v.lengthSq() < 1e-8) _v.copy(_up);
          _dir.applyAxisAngle(_v.normalize(), step);
          s.velocity.copy(_dir).multiplyScalar(s.speed);
        }
        s.left -= step;
        done = step >= off - 1e-4 || s.left <= 1e-4;
      }
    }
    if (!done) return;
    s.homing = false;
    if (s.rush) {
      s.speed = s.rush;
      s.velocity.normalize().multiplyScalar(s.speed);
    }
  }

  /**
   * Advance every live shot and resolve what it hits.
   * @param {number} dt
   * @param {Array<import('./Robot.js').Robot>} targets everything shootable
   */
  update(dt, targets = []) {
    // Not all of them: only what whoever is watching has been shown. What
    // goes off because a trigger was pulled, or because somebody has come down
    // hard, goes off before this, and emptied here it was a blast that hurt
    // people and could not be seen.
    this.hits.splice(0, this._shown.hits);
    this.marks.splice(0, this._shown.marks);
    this.hits.push(...this.burnt.splice(0));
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
      if (s.life <= 0) {
        s.does?.spent?.(this, s, targets);
        if (s.life > 0) continue;
        this._trace(s, s.mesh.position);
        this._kill(s);
        continue;
      }
      if (s.does?.step?.(this, s, dt, targets)) continue;

      if (s.homing) this._turnOnce(s, dt);
      else if (s.rush) s.burnt += dt;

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
      //
      // Asked along the whole step for a round that covers more ground in one
      // than a pillar is thick. A sniper's does fifteen metres.
      let inCover = this.world?.blocksAt?.(p) ?? false;
      const step = _prev.distanceTo(p);
      if (step > THICK) {
        _dir.copy(s.velocity).normalize();
        const wall = distanceToCover(this.world, _prev, _dir, step);
        if (wall < step) { p.copy(_prev).addScaledVector(_dir, wall + 0.05); inCover = true; }
      }
      const floor = groundY + 0.05;
      const down = p.y <= floor;
      if (down && _prev.y > floor) p.lerp(_prev, (floor - p.y) / (_prev.y - p.y));

      // ---- machines
      // Swept, not sampled: a gatling round covers three metres in a frame,
      // which is further than some machines are wide. Testing only the
      // endpoint would let fast rounds pass straight through small targets.
      //
      // And before the floor is asked, now that `p` is no further than where
      // the floor stopped it. It was the other way round, and a round that
      // went through somebody and into the ground behind them in one step had
      // hit the ground: a sniper fired downhill missed two standing targets
      // in five.
      let struck = false;
      for (const t of targets) {
        if (!t || t === s.owner || !t.alive) continue;
        if (sameSide(s.owner, t)) continue;
        if (s.does && s.met.includes(t)) continue;
        if (this._sweepHits(_prev, p, t, s.radius) === null) continue;
        if (s.does?.touch?.(this, s, t)) { struck = true; break; }
        this.strike(s, t, _near);
        if (s.does?.struck) {
          _back.copy(_near);
          s.met.push(t);
          const on = s.does.struck(this, s, t, _back, targets);
          if (on === 'on') continue;
          if (on) { struck = true; break; }
          _near.copy(_back);
        }
        this._detonate(s, _near, targets, t);
        this._trace(s, _near);
        this._kill(s);
        struck = true;
        break;
      }
      if (struck) continue;

      // Cover takes what a machine standing there would have taken: a round
      // that is only a third of itself at this range does not chew through
      // a pillar as though it were at full strength.
      if (inCover) this.wear(p, Projectiles.damageAt(s, p));
      if (inCover || down || Math.hypot(p.x, p.z) > r + 8) {
        const what = inCover ? 'cover' : down ? 'floor' : 'edge';
        if (s.does?.landed?.(this, s, p, _prev, what, targets)) continue;
        // A plain round reports where it struck; one with a blast reports
        // the blast instead, which is the bigger event and the one worth
        // drawing.
        if (!s.blast) this.hits.push(this._hitRecord(s, p, null, 0));
        this._detonate(s, p, targets);
        this._trace(s, p);
        this._kill(s);
        continue;
      }
      if (s.blast?.fuse && this._passing(s, p, targets)) {
        this._detonate(s, p, targets);
        this._trace(s, p);
        this._kill(s);
      }
    }
    this._shown.hits = this.hits.length;
    this._shown.marks = this.marks.length;
    return this;
  }

  /** It got to them: what it does to them, and that it did. */
  strike(s, t, at) {
    const dealt = Projectiles.damageAt(s, at);
    // The round knows where it was fired from, which is the only place
    // "how far away were they" exists. See Robot._logHurt.
    const came = blow(s.owner, t, dealt, at, {
      type: s.type, range: s.origin.distanceTo(at), dir: s.velocity, heft: s.heft,
    });
    s.dealt = came;
    this.hits.push(this._hitRecord(s, at, t, came));
    return came;
  }

  // What an act may ask for. See Rounds.js.

  /** Everybody this round may hurt. */
  foes(s, targets) {
    return targets.filter((t) => t && t !== s.owner && t.alive && !sameSide(s.owner, t));
  }

  /** Where the way from `a` to `b` comes up against somebody, or null. */
  crosses(a, b, t, pad = 0) {
    return this._sweepHits(a, b, t, pad) === null ? null : _near.clone();
  }

  floorAt(p) { return this.world?.groundHeight?.(p.x, p.z) ?? 0; }

  /** Past the edge of the arena, as far as a round goes. */
  outside(p) { return Math.hypot(p.x, p.z) > (this.world?.arenaRadius ?? 400) + 8; }

  /** It struck something that is not a machine: sparks, and no harm done. */
  report(s, at) { this.hits.push(this._hitRecord(s, at, null, 0)); }

  detonate(s, at, targets) { this._detonate(s, at, targets); }

  kill(s) { this._kill(s); }

  /** Something to be seen here, once. Whoever draws decides what it looks like. */
  mark(kind, at, { scale = 1, color = 0xffffff, dir = null } = {}) {
    if (this.marks.length >= 48) return;
    this.marks.push({
      kind, position: at.clone(), scale, color, dir: dir ? dir.clone().normalize() : null,
    });
  }

  /**
   * Has it just been as near to somebody as it is going to get, and near
   * enough to be worth it. On the way past and not on the way in: going off
   * as soon as they were in reach would make a direct hit impossible.
   */
  _passing(s, p, targets, fuse = s.blast.fuse) {
    let near = Infinity;
    for (const t of targets) {
      if (!t || t === s.owner || !t.alive || sameSide(s.owner, t)) continue;
      near = Math.min(near, p.distanceTo(t.position) - t.radius);
    }
    const past = near > s.closest && s.closest < fuse;
    s.closest = Math.min(s.closest, near);
    return past;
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
    const dir = s.velocity.clone();
    if (dir.lengthSq() < 1e-8) dir.set(0, -1, 0);
    dir.normalize();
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
   * The machine that ate the direct hit is skipped: its `damage` is all of it,
   * blast and all.
   *
   * Whoever it catches is reported like any other hit. It used to say only
   * that something had gone off, so throwing one at somebody's feet took a
   * fifth of them away and the game never told you that you had touched them.
   */
  _detonate(s, at, targets, direct = null) {
    if (!s.blast) return;
    const { radius, damage } = s.blast;
    for (const t of targets) {
      if (!t || !t.alive || t === s.owner || t === direct) continue;
      if (sameSide(s.owner, t)) continue;
      const d = at.distanceTo(t.position) - t.radius;
      if (d > radius) continue;
      const dealt = damage * (1 - clamp01(Math.max(0, d) / radius));
      if (dealt < 0.5) continue;
      const dir = new THREE.Vector3().copy(t.position).sub(at);
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      dir.normalize();
      const came = blow(s.owner, t, dealt, at, {
        type: s.type, range: s.origin.distanceTo(at), dir, heft: s.heft, blast: true,
      });
      this.hits.push({
        position: onSkin(t.position, dir, t, new THREE.Vector3()), robot: t, damage: came,
        color: s.color, dir, radius: s.radius, type: s.type, by: s.owner,
      });
    }
    // Reported wherever it went off — on the floor or on somebody — so the
    // explosion is drawn in both cases.
    this.hits.push({
      position: at.clone(), robot: null, damage: 0, blast: radius, tint: s.does?.burns ? s.color : null,
    });
  }

  /**
   * Something going off that was never a round: a landing, a pulse. Falls
   * off with distance the way a shell does, and is told the way one is.
   * @returns {number} how many it caught
   */
  burst({ at, owner = null, type = null, radius, damage, heft = 1, color = 0xffffff, quiet = false }, targets = []) {
    let caught = 0;
    for (const t of targets) {
      if (!t || !t.alive || t === owner || sameSide(owner, t)) continue;
      const d = at.distanceTo(t.position) - t.radius;
      if (d > radius) continue;
      const dealt = damage * (owner?.damageScale ?? 1) * (1 - 0.6 * clamp01(Math.max(0, d) / radius));
      const dir = new THREE.Vector3().copy(t.position).sub(at);
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      dir.normalize();
      const came = blow(owner, t, dealt, at, { type, range: Math.max(0, d), dir, heft, blast: true });
      this.bitten({
        position: onSkin(t.position, dir, t, new THREE.Vector3()), robot: t, damage: came, color, dir, radius: 0.5, type, by: owner,
      });
      caught++;
    }
    if (!quiet) this.bitten({ position: at.clone(), robot: null, damage: 0, blast: radius * 0.6, tint: color });
    return caught;
  }

  /** A beam has been stopped by a wall of somebody's, which is the worse for it. */
  screened(at, amount, by) {
    let near = Infinity;
    let on = null;
    for (const s of this.pool) {
      if (s.life <= 0 || s.act !== 'wall' || sameSide(s.owner, by)) continue;
      const d = s.mesh.position.distanceTo(at);
      if (d < near) { near = d; on = s; }
    }
    if (on) on.held -= amount;
  }

  /** Leave the line it flew hanging in the air, if it is one that does. */
  _trace(s, end) {
    if (!s.look.trace) return;
    const t = this._freeTrace();
    t.from.copy(s.tail);
    t.to.copy(end);
    t.tint.copy(s.tint);
    t.width = s.shown * 2.2;
    t.life = s.look.trace;
    t.maxLife = s.look.trace;
  }

  _freeTrace() {
    return this.traces.find((x) => x.life <= 0)
      ?? this.traces.reduce((a, b) => (b.life < a.life ? b : a));
  }

  _kill(s) {
    s.life = 0;
    s.target = null;
    s.homing = false;
    s.closest = Infinity;
    s.owner = null;
    s.act = null;
    s.does = null;
    s.spec = null;
    s.gun = null;
    s.met.length = 0;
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
    this.marks.length = 0;
    this._shown.marks = 0;
    this._cursor = 0;
    // And off the screen: nothing is drawn again until the next frame, and
    // a paused game has no next frame.
    return this.draw();
  }

  dispose() {
    this.clear();
    for (const s of this.pool) s.trail?.dispose();
    this.strokes.dispose();
    this.signs.dispose();
    for (const m of Object.values(this.bodies)) { m.geometry.dispose(); m.dispose(); }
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
/**
 * Which way to throw something that falls, for it to come down on a point.
 *
 * The lower of the two ways there are, and forty-five degrees when it is
 * further than it can be thrown. `to` is written over with the direction;
 * the time it takes comes back, for whoever has to lead with it.
 */
export function lob(from, to, speed, gravity) {
  to.sub(from);
  const up = to.y;
  const far = Math.max(1e-3, Math.hypot(to.x, to.z));
  const v2 = speed * speed;
  const under = v2 * v2 - gravity * (gravity * far * far + 2 * up * v2);
  const steep = under > 0 ? (v2 - Math.sqrt(under)) / (gravity * far) : 1;
  const flat = 1 / Math.sqrt(1 + steep * steep);
  to.set((to.x / far) * flat, steep * flat, (to.z / far) * flat);
  return far / (speed * flat);
}

/**
 * Where the nine of a shotgun go, as turn and how far out: one in the middle,
 * three round it, five round those. Even, so that what lands is a matter of
 * how near you are and not of luck.
 */
const CONE = [[0, 0]];
for (let i = 0; i < 3; i++) CONE.push([(i / 3) * Math.PI * 2, 0.45]);
for (let i = 0; i < 5; i++) CONE.push([((i + 0.5) / 5) * Math.PI * 2, 1]);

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
    /** What went off this step, 0..1.4 by weight. Read, and put back to nothing. */
    this.kick = 0;
    this.kickDir = new THREE.Vector3();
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
        /** How much of its shot a beam has burnt, and then has left to cool. */
        heat: 0,
        /** Lit, how long it still has to gather first, and which way it points. */
        lit: false, wind: 0, bite: 0, aim: meta.beam || meta.windup ? new THREE.Vector3(0, 0, 1) : null,
        /** Still to come of what one press lets off, and how long until the next. */
        left: 0, next: 0, worth: 1,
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
        /** How much of a charge has been gathered, 0..1. See `_gather`. */
        pull: 0,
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

  /**
   * So many cuts gone, and the wait for them.
   *
   * Emptied, for all of them together, and less of it if that was `earned`:
   * the last of the four, landed. Put away with something left, for one cut,
   * and that is its share of the whole. It was the whole for each one, so the
   * way to have four again after being dodged was to throw the rest of them
   * away at nobody.
   *
   * One that is already on its way goes on coming.
   *
   * All of which is for a `hand` on it. The computer waits the whole of it for
   * every cut, and starts again with each, as it always has, and pays out of
   * the tank: what one of them is worth in a run was settled with that.
   */
  spend(s, n = 1, { hand = true, earned = false } = {}) {
    s.ammo = Math.max(0, s.ammo - n);
    s.hand = hand;
    if (hand && s.ammo > 0 && s.reloadT > 0) return;
    s.wait = s.ammo > 0 ? this._share(s) : this.reloadTime(s.meta) * (hand && earned ? MELEE.earned : 1);
    s.reloadT = s.wait;
  }

  /** What one cut of a blade takes to come back. */
  _share(s) { return this.reloadTime(s.meta) / (s.hand ? this.magazine(s.meta) : 1); }

  /**
   * The wait is over: what comes back.
   *
   * A magazine, for a gun and for a blade that was used until it was empty.
   * For one put away with something left, one cut, and then the next.
   */
  _comesBack(s) {
    const full = this.magazine(s.meta);
    s.ammo = s.meta.combo && s.ammo > 0 ? Math.min(full, s.ammo + 1) : full;
    if (s.ammo < full) { s.wait = this._share(s); s.reloadT = s.wait; }
  }

  /** How far through the wait it is, nought to one. */
  _back(s) {
    const whole = s.meta.combo ? s.wait : this.reloadTime(s.meta);
    return whole > 0 ? 1 - clamp01(s.reloadT / whole) : 1;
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
    for (const s of this.slots) { s.heat = 0; s.lit = false; s.wind = 0; s.pull = 0; s.left = 0; }
    this.robot.shield = null;
    return this;
  }

  /**
   * The one in hand, for something that asks on every frame: the same object
   * filled in again, so that asking leaves nothing behind to be swept up.
   */
  inHand() {
    const s = this.slots[this.activeIndex];
    if (!s) return null;
    const out = this._hand ??= {};
    out.type = s.type;
    out.group = s.meta.group ?? FIRST_GROUPS[s.type];
    out.label = s.meta.en ?? s.meta.label;
    out.color = s.part.bulletColor ?? s.meta.accent;
    // A blade with something in it is not waiting for anything.
    out.back = s.reloadT > 0 && !(s.meta.combo && s.ammo > 0);
    out.left = s.meta.beam ? 1 - s.heat : s.pull > 0 ? s.pull
      : out.back ? this._back(s) : s.ammo / Math.max(1, this.magazine(s.meta));
    return out;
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
      // A laser has no magazine, so its bar is the shot itself: running out
      // as it burns, and coming back as it cools.
      // And a charge has rounds, but while one is gathering what matters is how
      // much of it there is.
      gauge: s.meta.beam ? 1 - s.heat : s.pull > 0 ? s.pull : null,
      ammo: s.ammo,
      max: this.magazine(s.meta),
      reloading: s.reloadT > 0,
      reloadFrac: s.meta.reload ? this._back(s) : 1,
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
    this._shieldTick(targets, projectiles, dt);

    // A machine that has just been rocked cannot shoot back for a moment.
    // Without this a stagger is decoration: you get knocked halfway across
    // the arena and land the same volley you were going to land anyway, and
    // the heavy weapons buy nothing that the light ones do not.
    const rocked = (this.robot.body?.stagger ?? 0) > STAGGER.fireBlock;
    if (rocked) firing = false;
    const held = firing || !!live?.lit || live?.wind > 0;
    this.shooting = held && !!live && !live.meta.combo;

    for (const s of this.slots) {
      // Cooldowns and reloads run on EVERY plate, selected or not. Switching
      // away to let something reload is the point of having a set.
      s.cooldown = Math.max(0, s.cooldown - dt);
      // Only weapons that CAN be held matter here: a magnum fires once per
      // press and has nothing to settle down from.
      const auto = !s.meta.semi && (s.meta.interval ?? 1) < 0.25;
      const heating = auto && firing && s === this.active;
      s.warmth = clamp01(s.warmth + (heating ? dt / WARM_UP : -dt / WARM_DOWN));
      // Cooling is what a beam's reload IS. Tied to the trigger it left the
      // weapon dead for anybody who never let go of it, which is everybody.
      if (s.meta.beam && !s.lit) {
        s.heat = Math.max(0, s.heat - dt / Math.max(0.2, this.reloadTime(s.meta)));
      }
      // A blade is not recovering while it is being swung (see Swing), nor a
      // barrier while it is up.
      if (s.reloadT > 0 && !(this.swing.on && this.swing.slot === s)
        && !(s.meta.shield && this.robot.shield && !this.robot.shield.film)) {
        s.reloadT = Math.max(0, s.reloadT - dt);
        if (s.reloadT === 0) this._comesBack(s);
      }

      // A plate you are not holding the trigger on is re-armed, so switching
      // to a semi-auto never carries a stale "already fired this press".
      if (!firing || s !== live) s.armed = true;
      // One pull is a whole beam, so it runs whether or not the trigger is
      // still down. What puts it out early is being hit hard enough, or
      // reaching for something else.
      if (s.meta.beam) {
        if (this._beam(s, s === live && !rocked, firing, ctx, dt)) beaming = true;
        continue;
      }
      if (s.meta.charge) {
        this._gather(s, s === live && !rocked, firing, ctx, dt);
        continue;
      }
      // The rest of what one press lets off.
      if (s.left > 0) {
        s.next -= dt;
        if (s !== live || rocked) s.left = 0;
        else if (s.next <= 0) {
          s.next += s.meta.salvo.gap;
          s.left--;
          this._shoot(s, ctx, { worth: s.worth });
        }
      }
      // One that has been put somewhere already: this press is for that one.
      if (s.meta.remote && s === live && firing && s.armed && projectiles) {
        const out = waiting(projectiles, this.robot);
        if (out.length) {
          s.armed = false;
          s.cooldown = Math.max(s.cooldown, 0.3);
          letOff(projectiles, out, targets);
          feedback?.fire?.(0.5, this.robot.isPlayer, BEAM_GATHERS, this.robot.position);
          continue;
        }
      }
      if (s.wind > 0 || s.meta.pile || s.meta.windup) {
        this._drive(s, s === live && !rocked, firing, ctx, dt);
        continue;
      }
      if (s !== live || (!firing && !(s.meta.combo && this.swing.on))) continue;

      if (s.meta.combo) {
        /**
         * ---- blade: no projectile. A press is a cut: see Melee.js.
         *
         * With nothing in it, the press is over: held down until they were
         * back, it went off by itself. A moment early it is kept.
         */
        if (s.ammo <= 0 && !this.swing.on) {
          if (s.reloadT > MELEE.early) s.armed = false;
          continue;
        }
        // The computer's still runs on the tank, and stops when that does.
        // By the size of it, like everything else that spends it: a bigger
        // one lasts longer and fills slower.
        const body = this.robot.body;
        if (keen < 1 && body) {
          if (body.energy <= 0.01) { s.armed = true; this.swing.drop(); continue; }
          body.energy = Math.max(0, body.energy - (MELEE.tank / body.energyCapacity) * dt);
        }
        const foes = targets.filter((t) => t && t !== this.robot && t.alive && !sameSide(this.robot, t));
        if (this.swing.update(s, { firing, prefer: lockTarget, keen }, foes, dt)) blade = 1;
        continue;
      }

      if (s.reloadT > 0 || s.cooldown > 0) continue;
      if (!s.meta.auto && !s.armed) continue;
      if (s.ammo <= 0) { s.reloadT = this.reloadTime(s.meta); continue; }

      if (s.meta.shield) this._raiseShield(s);
      else {
        this._shoot(s, { aimPoint, projectiles, lockTarget, effects, feedback });
        if (s.meta.salvo) { s.left = s.meta.salvo.count - 1; s.next = s.meta.salvo.gap; }
      }
      this._spent(s);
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

  /** One round gone, and what comes after that. */
  _spent(s) {
    s.ammo--;
    s.cooldown = s.meta.interval / this.rate;
    s.armed = false;
    if (s.ammo <= 0) s.reloadT = this.reloadTime(s.meta);
  }

  /**
   * A charge: gathered for as long as the trigger is down, and let go of when
   * it is.
   *
   * Every other trigger asks "now?" on the way down. This one asks it on the
   * way up, so holding it is the opposite of firing, and it is the only gun
   * that somebody can see is about to go off.
   */
  _gather(s, able, firing, ctx, dt) {
    if (!able) { s.pull = 0; return; }
    if (!firing) {
      if (!(s.pull > 0)) return;
      const { pull } = s;
      s.pull = 0;
      this._shoot(s, ctx, { pull });
      this._spent(s);
      return;
    }
    if (s.reloadT > 0 || s.cooldown > 0 || s.ammo <= 0) return;
    if (!(s.pull > 0)) {
      if (!s.armed) return;
      ctx.feedback?.fire?.(0.3, this.robot.isPlayer, BEAM_GATHERS, this.robot.position);
    }
    const was = s.pull;
    s.pull = Math.min(1, s.pull + dt / (s.meta.charge.seconds / this.rate));
    const { position, direction } = this.muzzle(s, ctx, _from, _wanted);
    const color = s.part.bulletColor ?? s.meta.bullet;
    ctx.projectiles?.beam({
      from: position, to: _to.copy(position).add(direction), color,
      width: (0.5 + 0.7 * s.pull) * (s.part.size / 0.7) * grandOf(this.robot), gather: Math.max(0.02, s.pull),
    });
    // Whole: said once, because from here on waiting buys nothing.
    if (s.pull >= 1 && was < 1) ctx.projectiles?.mark?.('ring', position, { scale: 1.9, color, dir: direction });
  }

  /**
   * A stake: the step first, and it goes off at the end of the step. And
   * anything else that has to be drawn back before it goes: it is pointed at
   * them until `holds` seconds before the end, and then it is pointed there.
   */
  _drive(s, able, firing, ctx, dt) {
    if (!able) { s.wind = 0; return; }
    const spec = s.meta.pile ?? s.meta.windup;
    if (!(s.wind > 0)) {
      if (!firing || !s.armed || s.reloadT > 0 || s.cooldown > 0 || s.ammo <= 0) return;
      s.armed = false;
      s.wind = spec.wind / this.rate;
      const { direction } = this.muzzle(s, ctx, _from, _wanted);
      if (s.meta.pile) this._stepIn(spec, direction, ctx.lockTarget);
      else { s.aim.copy(direction); ctx.feedback?.fire?.(0.3, this.robot.isPlayer, BEAM_GATHERS, this.robot.position); }
      return;
    }
    s.wind = Math.max(0, s.wind - dt);
    if (s.wind > 1e-6) {
      const { position, direction } = this.muzzle(s, ctx, _from, _wanted);
      ctx.projectiles?.beam({
        from: position, to: _to.copy(position).add(direction), color: s.part.bulletColor ?? s.meta.bullet,
        width: 0.9 * (s.part.size / 0.7) * grandOf(this.robot), gather: 1 - s.wind / spec.wind,
      });
      if (s.meta.pile) return;
      if (s.wind > spec.holds) s.aim.copy(direction);
      // Where it is going to go, for whoever is standing there.
      if (spec.sight) {
        ctx.projectiles?.beam({
          from: position, to: _to.copy(position).addScaledVector(s.aim, s.meta.railcannon.range),
          color: s.part.bulletColor ?? s.meta.bullet, width: s.wind > spec.holds ? 0.05 : 0.14,
        });
      }
      return;
    }
    s.wind = 0;
    this._shoot(s, ctx, { aimed: s.meta.windup ? s.aim : null });
    this._spent(s);
  }

  /** A disc is back in the hand that threw it, and can be thrown again. */
  caught(slot) {
    if (!slot || !this.slots.includes(slot)) return;
    const full = this.magazine(slot.meta);
    slot.ammo = Math.min(full, slot.ammo + 1);
    slot.reloadT = 0;
    slot.cooldown = Math.min(slot.cooldown, 0.12);
  }

  /** Rounds in a full magazine of this, on this machine. */
  magazine(meta) {
    const base = meta.ammo ?? 0;
    // Rounded up, so a launcher that holds two gets a third out of it.
    const more = (this.robot.perks?.rounds ?? 1) * (this.robot.gear?.mods.rounds ?? 1);
    // And to the nearest when it is fewer: a plate that says a sixth less must
    // not take one of the two rounds somebody has.
    if (more < 1) return base > 1 ? Math.max(1, Math.round(base * more)) : base;
    return base > 1 ? Math.ceil(base * more - 1e-6) : base;
  }

  /** How much faster than it is written everything it holds goes off. */
  get rate() { return (this.robot.perks?.rate ?? 1) * (this.robot.gear?.mods.rate ?? 1); }

  /** Every magazine full, or that one's, and nothing being waited for. */
  refill(one = null) {
    for (const s of this.slots) {
      if (one && s !== one) continue;
      if (s.lit || s.wind > 0) continue;
      s.ammo = this.magazine(s.meta);
      s.reloadT = 0;
      s.heat = 0;
    }
    return this;
  }

  /** And how long it is empty for. */
  reloadTime(meta) { return meta.reload * (this.robot.perks?.reload ?? 1) * (this.robot.gear?.mods.reload ?? 1); }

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

    const speed = slot.meta.speed * (this.robot.gear?.mods.speed ?? 1);
    if (lockTarget?.alive && (slot.meta.beam || slot.meta.direct)) {
      /*
       * Light gets there as it leaves, so it goes where the target IS.
       *
       * `aimPoint` is the machine's own, for steering by, and that is ahead
       * of the target by the flight time of a round. A beam sent there missed
       * everything that moved, in front, every time, and hit whatever stood
       * still: which is the last thing anybody notices about a lock.
       */
      outDir.copy(lockTarget.position).sub(outPos);
      outDir.y += lockTarget.hitOffsetY ?? 0;
    } else if (lockTarget?.alive && speed > 0) {
      _lead.copy(lockTarget.position);
      // Thrown, it goes the long way round and takes that much longer.
      // And a shell that opens is thrown at the air over them.
      const over = slot.meta.cluster?.over ?? 0;
      // What comes out of it has still to come down.
      const fall = over ? Math.sqrt((2 * over) / 30) * 0.8 : 0;
      const takes = () => {
        _lead.y += over;
        return slot.meta.gravity
          ? lob(outPos, _lead, speed, slot.meta.gravity) : outPos.distanceTo(_lead) / speed;
      };
      let t = takes();
      for (let i = 0; i < 2; i++) {
        _lead.copy(lockTarget.position).addScaledVector(lockTarget.velocity ?? _zero, t);
        t = takes();
      }
      // Back off the intercept toward where the target actually IS.
      _lead.copy(lockTarget.position)
        .addScaledVector(lockTarget.velocity ?? _zero, t * weaponLead(slot.meta) + fall);
      _lead.y += over;
      if (slot.meta.gravity) slot.flight = lob(outPos, _lead, speed, slot.meta.gravity);
      else _lead.sub(outPos);
      outDir.copy(_lead);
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

  /**
   * @param {number} [how.pull]  how much of a charge there is behind it, 0..1
   * @param {THREE.Vector3} [how.aimed]  where it goes, for what has made its
   *   mind up already
   * @param {number} [how.worth]  for the second and third of one press
   */
  _shoot(slot, ctx, { pull = 1, aimed = null, worth = this.robot.gear?.shot(slot) ?? 1 } = {}) {
    const { projectiles, lockTarget, effects = null, feedback = null } = ctx;
    if (!projectiles) return;
    const meta = slot.meta;
    slot.flight = 0;
    const { position, direction } = this.muzzle(slot, ctx);
    if (aimed) direction.copy(aimed);
    slot.worth = worth;
    const color = slot.part.bulletColor ?? meta.bullet;
    const scale = slot.part.size / 0.7;
    const shots = meta.shots ?? 1;
    // What it is fitted with that changes a round.
    const mods = this.robot.gear?.mods ?? NO_MODS;
    // How much of it there is: all of it, for everything that is not gathered.
    // Squared, so that the second half of waiting is worth more than the first.
    const whole = meta.charge ? meta.charge.least + (1 - meta.charge.least) * pull * pull : 1;
    const swell = meta.charge ? 1 + (meta.charge.swells - 1) * pull : 1;

    // The flash belongs to the PLATE, not to the round: a shotgun throwing
    // nine pellets fires once, and nine flashes stacked on one barrel is a
    // white blob rather than a gun going off.
    const heft = Math.min(1.4, meta.damage * whole * (meta.shots ?? 1) / 40);
    effects?.muzzle(position, direction, {
      scale: scale * (0.55 + heft * 0.6) * grandOf(this.robot), color, type: slot.type,
    });
    this._kick(heft, direction);
    // How big it sounds is how hard it hits, not how big the plate is —
    // and WHICH gun it sounds like is what kind of weapon it is.
    feedback?.fire?.(heft / 1.4, this.robot.isPlayer,
      WEAPON_VOICE[slot.type] ?? DEFAULT_VOICE, this.robot.position);

    if (meta.act === 'orbital') { this._callDown(slot, ctx, position, direction, color, worth); return; }
    if (meta.act === 'wave') {
      // Along the floor, whatever it was pointed at.
      if (direction.x ** 2 + direction.z ** 2 < 1e-6) direction.copy(this.robot.body.forward);
      direction.setY(0).normalize();
    }
    // Nobody to open over, so it is thrown up and opens on the way down.
    if (meta.cluster && !slot.flight) direction.setY(direction.y + 0.45).normalize();

    // Local frame of the shot: right, then up. Used for both the deliberate
    // fan of a shotgun and the random scatter of a gatling.
    _right.crossVectors(direction, _up);
    if (_right.lengthSq() < 1e-8) _right.set(1, 0, 0);
    _right.normalize();
    _localUp.crossVectors(_right, direction).normalize();

    const bloom = (1 + (slot?.warmth ?? 0) * WARM_BLOOM) * mods.spread;
    // Turned by a different amount each time, or five shots draw one flower.
    const roll = meta.cone && this.random ? this.random.unit() * Math.PI * 2 : 0;
    for (let i = 0; i < shots; i++) {
      _dir.copy(direction);
      if (meta.cone) {
        const [turn, out] = CONE[i % CONE.length];
        _dir.applyAxisAngle(_right, out * meta.cone * mods.spread).applyAxisAngle(direction, turn + roll);
      } else if (meta.spread) {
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
      // A salvo is thrown WIDE and then comes round. Without the scatter
      // five homing missiles fly as one missile with five sprites in it.
      let speed = meta.speed * mods.speed;
      if (meta.scatter && shots > 1) {
        const rng = this.random;
        _dir.applyAxisAngle(direction, (i / shots) * Math.PI * 2);
        _dir.applyAxisAngle(_right, (rng ? rng.signed() * 0.5 : 0) * meta.scatter);
        if (rng) speed *= 0.8 + rng.unit() * 0.4;
        // Up and out, never down: they are on their own until they turn, and
        // the ones thrown at the floor would be in it by then.
        const low = _dir.dot(_localUp);
        if (low < 0) _dir.addScaledVector(_localUp, -2 * low);
      }
      // One after another, and with the last of it left to do straight.
      const home = meta.home;
      const range = home && lockTarget?.alive ? position.distanceTo(lockTarget.position) : 0;
      const after = home
        ? Math.max(home.least, (range - home.run) / speed) + i * home.ripple : 0;
      projectiles.spawn({
        position,
        direction: _dir,
        speed,
        life: meta.life * mods.life,
        damage: meta.damage * whole * worth,
        radius: meta.radius * scale * swell * mods.size,
        color,
        kind: meta.shape ?? (meta.turn ? 'missile' : 'bolt'),
        streak: (meta.streak ?? 0) * scale,
        gravity: meta.gravity ?? 0,
        blast: meta.blast ? { ...meta.blast, radius: meta.blast.radius * mods.blast, damage: meta.blast.damage * worth } : null,
        trail: meta.trail ?? null,
        turn: meta.turn ?? 0,
        // A shell opens when it gets there, and part of the way through its
        // life when there is nowhere it was going.
        after: meta.cluster ? (slot.flight || 1) : after,
        act: meta.act ?? null,
        spec: meta[meta.act] ?? null,
        stage: meta.charge && pull >= 1 ? 1 : 0,
        gun: meta.act ? slot : null,
        nth: i,
        rush: home?.speed ?? 0,
        lead: home ? weaponLead(meta) : 0,
        target: meta.turn || meta.minds ? lockTarget : null,
        owner: this.robot,
        // Null for every weapon but the sniper, and the pool checks for it
        // once per hit rather than per frame.
        rangeGain: meta.rangeGain ?? null,
        heft: (meta.heft ?? 1) * mods.heft,
        type: slot.type,
      });
    }
  }

  /**
   * Going in behind a stake. Enough of a step to get there when there is
   * somebody to get to, and half of one when there is not.
   */
  _stepIn(spec, direction, foe) {
    const { body } = this.robot;
    if (!body?.tug) return;
    _lead.copy(direction).setY(direction.y * 0.5);
    let dv = spec.lunge * 0.5;
    if (foe?.alive) {
      const gap = this.robot.position.distanceTo(foe.position) - this.robot.radius - foe.radius;
      if (gap < spec.sees) dv = spec.lunge * clamp01(gap / 6);
    }
    if (_lead.lengthSq() > 1e-6 && dv > 0) body.tug(_lead.normalize(), dv, true);
  }

  /**
   * Mark a place on the floor for something to come down on.
   *
   * Where they will be when it does, if they carry on as they are. With nobody
   * locked, whatever is being looked at, or as far ahead as makes sense.
   */
  _callDown(slot, ctx, from, direction, color, worth = 1) {
    const { projectiles, lockTarget, aimPoint = null } = ctx;
    const { meta } = slot;
    const spec = meta.orbital;
    if (lockTarget?.alive) {
      _lead.copy(lockTarget.position)
        .addScaledVector(lockTarget.velocity ?? _zero, spec.delay * weaponLead(meta));
    } else if (aimPoint) _lead.copy(aimPoint);
    else {
      const down = direction.y < -0.02 ? (from.y - projectiles.floorAt(from)) / -direction.y : Infinity;
      _lead.copy(from).addScaledVector(direction, Math.min(down, spec.range * 0.45));
    }
    _lead.sub(from);
    _lead.setY(0).clampLength(0, spec.range).add(from);
    _lead.y = projectiles.floorAt(_lead);
    this.shotsFired++;
    this.firedThisFrame = true;
    projectiles.spawn({
      position: _lead, direction: _zero, speed: 0, life: meta.life, damage: meta.damage * worth,
      radius: meta.radius, color, owner: this.robot, heft: meta.heft ?? 1, type: slot.type,
      after: spec.delay, act: meta.act, spec, gun: slot,
    });
  }

  /** How hard that went off and which way, for whoever is holding the camera. */
  _kick(heft, direction) {
    this.kick = Math.max(this.kick, heft);
    this.kickDir.copy(direction);
  }

  /**
   * One beam, from the trigger to the last of it. True while there is one.
   *
   * @param {boolean} able     nothing has put it out
   * @param {boolean} pressed
   */
  _beam(slot, able, pressed, ctx, dt) {
    const { projectiles = null, effects = null, feedback = null } = ctx;
    const spec = slot.meta.beam;
    const { rate } = this;
    if (!able) {
      if (slot.lit) this._beamOut(slot, projectiles);
      slot.wind = 0;
      return false;
    }
    if (!slot.lit && !(slot.wind > 0)) {
      // One press, one of them. Held, it does not come round again by itself.
      if (!pressed || !slot.armed || slot.reloadT > 0) return false;
      slot.armed = false;
      slot.wind = spec.charge / rate;
      slot.worth = this.robot.gear?.shot(slot) ?? 1;
      slot.heat = 0;
      feedback?.fire?.(0.4, this.robot.isPlayer, BEAM_GATHERS, this.robot.position);
    }

    const { position, direction } = this.muzzle(slot, ctx, _from, _wanted);
    const look = {
      from: position,
      width: spec.width * beamScale(slot.part.size),
      color: slot.part.bulletColor ?? slot.meta.bullet,
    };
    if (slot.wind > 0) {
      slot.wind = Math.max(0, slot.wind - dt);
      // On it until the moment it goes off, and held to `turn` from there.
      slot.aim.copy(direction);
      if (slot.wind > 1e-6) {
        projectiles?.beam({
          ...look, to: _to.copy(position).add(direction),
          gather: 1 - slot.wind / spec.charge * rate,
        });
        return true;
      }
      slot.wind = 0;
      slot.lit = true;
      slot.bite = 0;
      this.firedThisFrame = true;
      effects?.muzzle(position, direction, {
        scale: 1.2 * beamScale(slot.part.size) * grandOf(this.robot), color: look.color, type: slot.type,
      });
      this._kick(1.4, direction);
      feedback?.fire?.(1, this.robot.isPlayer, WEAPON_VOICE[slot.type] ?? DEFAULT_VOICE, this.robot.position);
    } else {
      const off = slot.aim.angleTo(direction);
      const far = ctx.lockTarget?.alive ? position.distanceTo(ctx.lockTarget.position) : 0;
      const most = Math.min(spec.turn, spec.sweep / Math.max(1, far)) * dt;
      if (off > 1e-5) slot.aim.lerp(direction, Math.min(1, most / off)).normalize();
    }

    const lasts = ((this.robot.perks?.rounds ?? 1) * (this.robot.gear?.mods.rounds ?? 1)) / spec.drain;
    slot.heat += dt / lasts;
    if (slot.heat >= 1 - 1e-6) {
      slot.heat = 1;
      this._beamOut(slot, projectiles);
      return false;
    }
    this._burn(slot, look, ctx, dt);
    projectiles?.beam({ ...look, to: slot.lastBeam.to, lit: slot.heat * lasts });
    return true;
  }

  /** Out, whether it was finished or not, and cooling for as long as it burnt. */
  _beamOut(slot, projectiles) {
    slot.lit = false;
    slot.reloadT = this.reloadTime(slot.meta) * Math.max(0.3, slot.heat);
    if (!slot.lastBeam) return;
    projectiles?.beamOut({
      ...slot.lastBeam,
      width: slot.meta.beam.width * beamScale(slot.part.size),
      color: slot.part.bulletColor ?? slot.meta.bullet,
    });
  }

  /**
   * What the beam is on this step, and a bite out of it if it is time for one.
   *
   * It goes to the first machine it crosses and to nothing behind it. Bites,
   * and not a little of it sixty times a second: something taken apart in
   * sixtieths is a bar sliding down, and nobody has ever felt that happen.
   */
  _burn(slot, look, ctx, dt) {
    const { projectiles = null, targets = [], effects = null } = ctx;
    const spec = slot.meta.beam;
    const { from: position, width, color } = look;
    const direction = slot.aim;

    _to.copy(position).addScaledVector(direction, spec.range);
    let hit = null;
    // Nothing behind cover is in reach, and the cover itself is.
    const cover = distanceToCover(projectiles?.world, position, direction, spec.range);
    // Or somebody has put something up in front of it.
    const screen = wallAlong(projectiles, this.robot, position, direction, Math.min(cover, spec.range));
    const wall = Math.min(cover, screen);
    let best = wall;
    for (const t of targets) {
      if (!t || t === this.robot || !t.alive) continue;
      if (sameSide(this.robot, t)) continue;
      _hitAt.copy(t.position);
      _hitAt.y += t.hitOffsetY ?? 0;
      if (segmentHitsCapsule(
        position, _to, _hitAt, t.hitHalfHeight ?? 0, (t.hitRadius ?? t.radius) + width, _near,
      ) === null) continue;
      const d = position.distanceTo(_near);
      if (d < best) { best = d; hit = t; _burn.copy(_near); }
    }

    slot.bite -= dt;
    const bites = slot.bite <= 1e-6;
    if (bites) {
      slot.bite += spec.tick;
      this.shotsFired++;
      this._kick(0.22, direction);
    }
    // What the machine holding it is worth, the same as every round it fires.
    let bite = spec.dps * spec.tick * (this.robot.damageScale ?? 1) * (slot.worth ?? 1);
    if (hit) {
      const far = best;
      if (bites) bite = blow(this.robot, hit, bite, position, { type: slot.type, range: far, dir: direction, glare: 0.04 });
      // And drawn as far as the armour, not to the middle of the machine.
      onSkin(_burn, direction, hit, _burn);
      best = position.distanceTo(_burn);
      if (bites) {
        projectiles?.bitten({
          position: _burn.clone(), robot: hit, damage: bite, color, dir: direction.clone(),
          radius: width, type: slot.type, by: this.robot,
        });
      }
    } else if (wall < Infinity) {
      // A hand's width in, because a pillar is asked whether a point is
      // INSIDE it and the face of a box is not.
      _burn.copy(position).addScaledVector(direction, wall + 0.05);
      if (bites) {
        if (screen < cover) projectiles.screened(_burn, bite, this.robot); else projectiles.wear(_burn, bite);
        effects?.impact(_burn, direction, { color, scale: 1.1 * width, life: 0.26, type: slot.type });
      }
    }
    if (best < Infinity) _to.copy(position).addScaledVector(direction, Math.max(0.2, best));
    slot.lastBeam ??= { from: new THREE.Vector3(), to: new THREE.Vector3(), hit: false };
    slot.lastBeam.from.copy(position);
    slot.lastBeam.to.copy(_to);
    slot.lastBeam.hit = !!hit;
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
      heft: spec.heft,
      again: spec.again,
      /** Until it can be driven into somebody again. */
      wait: 0,
      reach: spec.reach * scale,
      color: slot.part.bulletColor ?? slot.meta.accent,
    };
  }

  /**
   * Run the barrier: count it down, and hit whatever the machine drives into
   * while it is up. How hard is how fast, so a shield is a weapon for a
   * machine that is actually moving: at a dash it throws people.
   */
  _shieldTick(targets, projectiles, dt) {
    const sh = this.robot.shield;
    if (!sh) return;
    sh.t -= dt;
    if (sh.t <= 0 || sh.hp <= 0) { this.robot.shield = null; return; }

    sh.wait = Math.max(0, (sh.wait ?? 0) - dt);
    if (sh.wait > 0 || !sh.ram) return;
    for (const t of targets) {
      if (!t || t === this.robot || !t.alive) continue;
      if (sameSide(this.robot, t)) continue;
      if (this.robot.position.distanceTo(t.position) > this.robot.radius + sh.reach + t.radius) continue;
      sh.wait = sh.again;
      const dir = _dir.copy(t.position).sub(this.robot.position).setY(0);
      if (dir.lengthSq() < 1e-6) dir.copy(this.robot.body.forward);
      dir.normalize();
      // How fast it is going INTO them. Backing off with somebody still
      // against the shell is not a charge.
      const drive = clamp01(0.15 + Math.max(0, this.robot.velocity?.dot(dir) ?? 0) / 20);
      const dealt = blow(this.robot, t, sh.ram * drive * (this.robot.damageScale ?? 1), this.robot.position, {
        type: 'shield', range: 0, dir, heft: sh.heft,
      });
      this._kick(1.4 * drive, dir);
      projectiles?.bitten({
        position: onSkin(t.position, dir, t, new THREE.Vector3()), robot: t, damage: dealt,
        color: sh.color, dir: dir.clone(), radius: 0.6, type: 'shield', by: this.robot,
      });
    }
  }
}
