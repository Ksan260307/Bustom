import * as THREE from 'three';
import { Assembly } from './Assembly.js';
import { SHAPE } from './Shapes.js';
import { BONE, CORE_TRAIT } from './constants.js';
import { armJoint, legJoint, waistJoint } from './Temper.js';

// ============================================================
//  What a preset is drawn with.
//
//  Nothing in here is out of reach of the editor: every method ends in the
//  same `addBlock`, `addBone` and `addEquip` a click does, and how a joint
//  is set comes out of `Temper.js`, which is what the editor's own buttons
//  read. All this adds is somewhere to do the sums.
// ============================================================

/** The stock colours, by name. */
export const C = {
  silver: 0, dark: 1, steel: 2, white: 3, red: 4, orange: 5, yellow: 6, green: 7,
  teal: 8, blue: 9, indigo: 10, violet: 11, pink: 12, brown: 13, black: 14, glow: 15,
};

const UP = new THREE.Vector3(0, 1, 0);
const FORE = new THREE.Vector3(0, 0, 1);
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const vec = (p) => new THREE.Vector3(...p);

/** Degrees about each axis, for a part set at an angle rather than on a face. */
const turned = (x, y, z) => new THREE.Quaternion()
  .setFromEuler(new THREE.Euler(...[x, y, z].map((d) => (d * Math.PI) / 180)));

/** The turn that takes +Y along `dir` and keeps +Z as near `edge` as it can. */
function along(dir, edge = FORE) {
  _y.copy(dir).normalize();
  _x.crossVectors(_y, edge);
  // Straight at it: there is no nearest, so any of them will do.
  if (_x.lengthSq() < 1e-6) _x.crossVectors(_y, UP);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _y);
  return new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/**
 * Shapes that actually fill the box they are given.
 *
 * A cone, a wedge, a frustum, an octahedron — anything that tapers — has to
 * be very much bigger than the core before its faces clear the core's
 * CORNERS, and at preset scale that means a hull four times the size of the
 * thing it is hiding. Five of the twenty machines here were first built with
 * one and every one of them had a bright silver corner poking out.
 *
 * A sphere is allowed, and has the same problem in a milder form: it is only
 * safe when it is comfortably wider than the core in all three directions.
 */
const FILLS_ITS_BOX = new Set([
  SHAPE.BOX, SHAPE.BEVEL, SHAPE.HEX, SHAPE.CYLINDER, SHAPE.SPHERE,
]);

/**
 * A machine under construction, laid out where it stands.
 *
 * A part's place is stored against whatever it is stuck to, and that is right
 * for a document and hopeless to design in: a foot is a position in the frame
 * of a shin that leans, on a thigh that leans the other way, on a hip that is
 * upside down. Every foot in the game was on backwards for months because of
 * it. Here everything is given in the machine's own frame, metres from the
 * middle of the core, nose along +Z, and the sums are done once.
 */
export class Frame {
  /** @param {number} [scale] everything but the core, this much bigger. */
  constructor(name, core = 1, scale = 1) {
    this.scale = scale;
    this.a = new Assembly(name);
    this.core = this.a.addCore();
    if (core !== 1) this.a.setSize(this.core.id, [core, core, core]);
    /** Where each part is, in the machine's frame. */
    this.at = new Map([[this.core.id, { p: new THREE.Vector3(), q: new THREE.Quaternion() }]]);
  }

  _mount(host, p, q) {
    const h = this.at.get(host.id);
    const inv = h.q.clone().invert();
    return {
      pos: p.clone().sub(h.p).applyQuaternion(inv).toArray(),
      rot: inv.multiply(q).toArray(),
    };
  }

  /** It flies. See CORE_TRAITS. */
  fighter() { this.a.setCoreTrait(CORE_TRAIT.FIGHTER); }

  _keep(part, p, q) {
    this.at.set(part.id, { p, q });
    return part;
  }

  /**
   * A block.
   *
   * @param {object} host  what it is stuck to
   * @param {number[]} at  where its middle goes
   * @param {number[]} size
   * @param {string} shape
   * @param {number} color
   * @param {string} label
   * @param {number[]|THREE.Quaternion} [rot] degrees, or a turn
   */
  block(host, at, size, shape, color, label, rot = null) {
    const p = vec(at).multiplyScalar(this.scale);
    const q = !rot ? new THREE.Quaternion()
      : Array.isArray(rot) ? turned(...rot) : rot.clone();
    return this._keep(
      this.a.addBlock(host.id, this._mount(host, p, q), color, {
        size: size.map((d) => d * this.scale), shape, label,
      }), p, q,
    );
  }

  /**
   * The block that hides the core, so no bare silver shows anywhere.
   *
   * The shape is checked here rather than left to a test, because "which
   * shapes can cover a box" is a fact about the shapes and belongs next to
   * the code that relies on it.
   */
  hull(size, shape, color, label = 'HULL') {
    if (!FILLS_ITS_BOX.has(shape)) {
      throw new Error(
        `${label}: ${shape} tapers, so it cannot cover the core. `
        + 'Wrap the core in a box-filling shape and put the taper on top of it.',
      );
    }
    return this.block(this.core, [0, 0, 0], size, shape, color, label);
  }

  /**
   * A block stretched between two places, its long way along the line.
   *
   * @param {number[]} thick width and depth across it. The depth is the way
   *   `edge` lies, which is forward unless told otherwise.
   */
  span(host, from, to, thick, shape, color, label, edge = null) {
    const a = vec(from);
    const b = vec(to);
    const dir = b.clone().sub(a);
    const [w, d] = Array.isArray(thick) ? thick : [thick, thick];
    const q = along(dir, edge ? vec(edge) : FORE);
    return this.block(
      host, a.add(b).multiplyScalar(0.5).toArray(), [w, dir.length(), d], shape, color, label, q,
    );
  }

  /** ...that comes to nothing at both ends. Most of the armour is one. */
  blade(host, from, to, thick, color, label, edge = null) {
    return this.span(host, from, to, thick, SHAPE.OCTA, color, label, edge);
  }

  /**
   * A chain of joints through the places given.
   *
   * Each one is a short bone whose middle is ON its place and which points
   * at the next, so what is hung off it turns about that place and nothing
   * else does. The last place is only somewhere for the last joint to point.
   *
   * @param {number[]} radii one per joint
   * @param {(i: number) => object} [each] anything else a joint is given
   * @returns {object[]} the bones, root first
   */
  limb(host, type, places, radii, each = () => ({})) {
    const out = [];
    let on = host;
    for (let i = 0; i < places.length - 1; i++) {
      const p = vec(places[i]).multiplyScalar(this.scale);
      const dir = vec(places[i + 1]).multiplyScalar(this.scale).sub(p).normalize();
      const radius = radii[Math.min(i, radii.length - 1)] * this.scale;
      const length = Math.max(0.5, radius * 2.4);
      const q = along(dir);
      const base = p.addScaledVector(dir, -length / 2);
      const bone = this.a.addBone(on.id, this._mount(on, base, q), type, {
        length, radius, ...each(i),
      });
      out.push(this._keep(bone, base, q));
      on = bone;
    }
    return out;
  }

  /** A leg: hip, knee and, if there is a fourth place, an ankle. */
  leg(host, places, radii, temper) {
    return this.limb(host, BONE.LEG, places, radii, (i) => legJoint(temper, i));
  }

  /** An arm: shoulder and elbow. Hung off a ball, that ball is its shoulder. */
  arm(host, places, radii, temper) {
    return this.limb(host, BONE.ARM, places, radii, (i) => armJoint(temper, i));
  }

  /** The joint a chest turns on. The animator does the rest of it. */
  waist(host, at, radius, custom = null, limit = null) {
    const set = waistJoint();
    return this.limb(host, BONE.CUSTOM, [at, [at[0], at[1] + 1, at[2]]], [radius], () => ({
      limit: limit ?? set.limit, custom: { ...set.custom, ...custom },
    }))[0];
  }

  neck(host, at, radius = 0.12) {
    return this.limb(host, BONE.FACE, [at, [at[0], at[1] + 1, at[2]]], [radius])[0];
  }

  /** Something that hangs, trails or opens: a wing, a tail, a fan. */
  vane(host, at, toward, radius, custom = {}, limit = 60) {
    return this.limb(host, BONE.CUSTOM, [at, toward], [radius], () => ({
      limit, custom: { axis: 'z', wave: 'sine', amp: 4, freq: 0.6, source: 'time', ...custom },
    }))[0];
  }

  /** A plate on one of a block's own faces: 0 +X, 1 -X, 2 +Y, 3 -Y, 4 +Z, 5 -Z. */
  plate(host, face, type, size, opts = {}) {
    return this.a.addEquipOnFace(host.id, face, type, { size, ...opts });
  }

  /**
   * A foot: high at the heel, nothing at the toe, and flat to the floor.
   *
   * @param {number[]} at the middle of the sole
   */
  foot(ankle, at, [w, h, d], color) {
    return this.block(
      ankle, [at[0], at[1] + h / 2, at[2]], [w, h, d], SHAPE.WEDGE, color, 'FOOT', [0, 180, 0],
    );
  }
}

/** Once each side, mirrored: +1 and then -1. */
const SIDES = [1, -1];
export const both = (make) => SIDES.map((s, i) => make(s, (x, y, z) => [x * s, y, z], i));
