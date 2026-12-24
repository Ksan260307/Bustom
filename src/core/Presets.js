import * as THREE from 'three';
import { Assembly } from './Assembly.js';
import { SHAPE } from './Shapes.js';
import { BONE, EQUIP } from './constants.js';
import { t } from '../ui/i18n.js';

// ============================================================
//  The machines that come with the game.
//
//  There were four, all within a metre or two of the same height, and all
//  built the same way: a torso, two or four limbs, a plate or three. Four
//  machines that differ only in leg count are one machine seen four times —
//  and as opponents they gave a run nothing to escalate WITH, because the
//  thing that makes a fight feel different is how big the other thing is.
//
//  So: twenty-four, across five size classes from a drone you could pick up
//  to a frame the size of a building. A run climbs them; the editor offers
//  them all as starting points.
//
//  ---- what a preset owes the player
//
//  1. IT STANDS UP AND MOVES. A preset that falls over is not a starting
//     point, it is a bug report. Legs get the gains and the lag the walk
//     model actually wants; anything that flies gets lift.
//  2. NO BARE CORE. The core is a metre of unpainted silver and every build
//     that leaves it showing has a bright square in its stomach.
//  3. IT READS AT A GLANCE. Size class is the first thing you should be
//     able to tell, from any angle, at any distance.
//  4. IT BENDS WHERE IT LOOKS AS IF IT BENDS. A joint turns half way down
//     its own bone, and what is above that point is rigid with whatever the
//     bone hangs from. Every leg here used to be one bone the length of the
//     thigh with the thigh block round it, so the block sat above the joint
//     and was welded to the pelvis: on twenty-two of these machines the
//     thighs and the upper arms had never once moved. So a joint is a SHORT
//     bone inside the ball it turns in, and the limb is hung off its end.
//  5. IT IS MADE OF POINTS. Dark structure, armour over it that comes to an
//     edge at both ends, and light only where something is happening. Eighteen
//     of the twenty-four were boxes with legs on.
// ============================================================

/**
 * How each machine MOVES, as opposed to what it is made of.
 *
 * Every walking preset used to hand its shoulders `gain: 0.4` and its legs
 * `gain: 1`, so twenty machines that look nothing alike all walked with the
 * same temperament — and the shoulder figure was actively wrong once the
 * joints started using all three of their axes, because the extra two scale
 * with the gain like everything else. Forty percent of a ball joint is a
 * hinge again.
 *
 * These are the knobs the bone system already had, used for what they are
 * for:
 *
 *   hip   how far a leg swings, and with it how far it opens and rolls
 *   arm   the same at the shoulder — the one that was flat 0.4 everywhere
 *   lag   how far each link trails the one above it, in cycles. Zero is a
 *         rigid limb moving as one piece; a lot is a whip. This is the
 *         single most legible difference between a scout and a siege frame
 *   chain how much of the swing each link further down keeps
 *
 * A light machine gets a loose, whippy limb; a heavy one gets a deliberate
 * one that arrives all at once. Same code, same gait, different animal.
 */
const TEMPER = {
  /** Quick and loose: everything trails, nothing is planted. */
  scout: { hip: 1.15, arm: 1.1, lag: 0.14, chain: 0.7 },
  /** Nimble but controlled — the shape most people picture. */
  soldier: { hip: 1, arm: 0.95, lag: 0.09, chain: 0.6 },
  /** Low and scuttling: short steps, and the chain barely gives. */
  crawler: { hip: 0.9, arm: 0.8, lag: 0.05, chain: 0.5 },
  /** Deliberate. It swings once, all of it together, and means it. */
  heavy: { hip: 0.78, arm: 0.6, lag: 0.03, chain: 0.45 },
  /** A building that walks. Almost no give anywhere. */
  siege: { hip: 0.62, arm: 0.45, lag: 0.015, chain: 0.4 },
};

/** The stock colours, by name. */
const C = {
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
class Frame {
  constructor(name, core = 1) {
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
    const p = vec(at);
    const q = !rot ? new THREE.Quaternion()
      : Array.isArray(rot) ? turned(...rot) : rot.clone();
    return this._keep(
      this.a.addBlock(host.id, this._mount(host, p, q), color, { size, shape, label }), p, q,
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
      const p = vec(places[i]);
      const dir = vec(places[i + 1]).sub(p).normalize();
      const radius = radii[Math.min(i, radii.length - 1)];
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
    return this.limb(host, BONE.LEG, places, radii, (i) => ({
      gain: i ? temper.hip * 0.9 : temper.hip,
      // Trailing the thigh by the machine's own temperament, rather than
      // by one number every machine shared. An ankle answers to the floor.
      lag: i === 1 ? temper.lag : 0,
      chain: temper.chain,
      ...(i === 2 ? { gain: 1 } : null),
    }));
  }

  /** An arm: shoulder and elbow. Hung off a ball, that ball is its shoulder. */
  arm(host, places, radii, temper) {
    return this.limb(host, BONE.ARM, places, radii, (i) => ({
      gain: i ? 1 : temper.arm,
      lag: temper.lag * 1.3 * i,
      chain: temper.chain,
      limit: i ? 120 : 100,
    }));
  }

  /** The joint a chest turns on. The animator does the rest of it. */
  waist(host, at, radius, custom = { axis: 'x', amp: 2, freq: 0.35, source: 'time' }, limit = 44) {
    return this.limb(host, BONE.CUSTOM, [at, [at[0], at[1] + 1, at[2]]], [radius], () => ({
      limit, custom: { wave: 'sine', ...custom },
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
const both = (make) => SIDES.map((s, i) => make(s, (x, y, z) => [x * s, y, z], i));

// ============================================================
//  TINY — two to three metres. A person could pick one up.
// ============================================================

/** GNAT: a flying eye with one gun. The smallest thing that fights. */
export function presetGnat() {
  const f = new Frame('GNAT');
  const pod = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'POD');
  f.blade(pod, [0, 0.42, 1.3], [0, 0.85, -1.35], [0.75, 0.25], C.blue, 'SHELL', [0, 1, 0]);
  const lens = f.block(pod, [0, -0.05, 0.7], [0.5, 0.5, 0.25], SHAPE.HEX, C.glow, 'LENS', [90, 0, 0]);
  // One gun, and that is the whole machine. GNAT carries the least of
  // anything in the game and is the only preset for which "and nothing
  // else" is the point rather than an omission.
  f.plate(lens, 2, EQUIP.SHOT, 0.35);
  f.plate(pod, 5, EQUIP.BOOST, 0.45);
  f.plate(pod, 3, EQUIP.FLOAT, 0.6);
  both((s, at) => {
    const wing = f.vane(pod, at(0.6, 0.2, -0.15), at(1.4, 0.75, -0.95), 0.08, { amp: 9 * s, freq: 3.1 });
    const sail = f.blade(wing, at(0.5, 0.15, -0.05), at(1.65, 1.0, -1.25), [0.25, 0.5], C.blue, 'WING');
    f.plate(sail, 5, EQUIP.BOOST, 0.3);
    f.blade(pod, at(0.35, -0.3, 0.35), at(0.15, -0.7, 1.45), [0.25, 0.25], C.silver, 'FANG');
  });
  return f.a;
}

/** MITE: two legs, no arms, and a gun where its head should be. */
export function presetMite() {
  const f = new Frame('MITE');
  const T = TEMPER.scout;
  const body = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.3, 1.35], [0, 0.6, -1.0], [1.25, 0.25], C.white, 'BROW', [0, 1, 0]);
  f.block(body, [0, 0.1, 0.62], [0.75, 0.25, 0.25], SHAPE.BEVEL, C.glow, 'VISOR');
  // A scout carries a gun and an answer, not a gun and nothing.
  const chin = f.span(body, [0, -0.35, 0.3], [0, -0.45, 1.25], [0.25, 0.25], SHAPE.HEX, C.steel, 'CHIN');
  f.plate(chin, 2, EQUIP.SHOT, 0.35);
  f.plate(body, 2, EQUIP.LASER, 0.5);
  f.plate(body, 5, EQUIP.BOOST, 0.6);
  both((s, at) => {
    f.blade(body, at(0.35, 0.5, -0.2), at(0.75, 1.35, -1.1), [0.25, 0.25], C.white, 'EAR');
    const hip = f.block(body, at(0.7, -0.2, 0.05), [0.25, 0.5, 0.5], SHAPE.SPHERE, C.steel, 'HIP');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(0.74, -0.2, 0.1), at(0.8, -0.85, -0.45), at(0.82, -1.6, 0.05), at(0.82, -2, 0.05)], [0.13, 0.12, 0.1], T,
    );
    f.blade(thigh, at(0.78, 0.05, 0.3), at(0.82, -1.0, -0.6), [0.25, 0.5], C.white, 'THIGH');
    f.span(shin, at(0.8, -0.9, -0.4), at(0.82, -1.5, 0), [0.25, 0.25], SHAPE.HEX, C.dark, 'SHIN');
    f.foot(ankle, at(0.82, -1.9, 0.2), [0.25, 0.25, 0.75], C.white);
  });
  return f.a;
}

/** SPARK: a marble on a spindle, in a cage of blades that goes round it. */
export function presetSpark() {
  const f = new Frame('SPARK');
  // Big enough to swallow the core whole. A sphere's surface pulls away from
  // the corners of the box inside it, so it has to be wider than the core in
  // every direction before the corners are covered — 1.2 against a 1m core
  // left twenty of the twenty-six test points in the open.
  const shell = f.hull([1.75, 1.75, 1.75], SHAPE.SPHERE, C.dark, 'SHELL');
  f.blade(shell, [0, 1.9, 0], [0, -1.5, 0], [0.5, 0.5], C.indigo, 'SPINDLE');
  const eye = f.block(shell, [0, 0.1, 0.85], [0.5, 0.25, 0.5], SHAPE.HEX, C.glow, 'EYE', [90, 0, 0]);
  // Not the gun GNAT has. Two machines this small carrying one identical
  // weapon between them are one machine painted twice, and GNAT is the one
  // whose character is carrying nothing — so the difference is SPARK's.
  f.plate(eye, 2, EQUIP.LASER, 0.4);
  f.plate(shell, 3, EQUIP.FLOAT, 0.45);
  f.plate(shell, 5, EQUIP.BOOST, 0.5);
  // The plate draws a line round the top of the ball and whatever is standing
  // on the line goes round with it.
  const ring = 1.25;
  f.plate(shell, 2, EQUIP.CIRCLE, 0.45, { ringRadius: ring, spin: { dir: 1, rpm: 34 } });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    f.blade(
      shell, [x * (ring - 0.25), 1.6, z * (ring - 0.25)], [x * (ring + 0.1), -0.6, z * (ring + 0.1)],
      [0.5, 0.25], C.indigo, 'BIT', [x, 0, z],
    );
  }
  return f.a;
}

/** TICK: a mantis. All blade, and it has to reach you to be worth anything. */
export function presetTick() {
  const f = new Frame('TICK');
  const T = TEMPER.scout;
  const body = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.52, 1.1], [0, 0.66, -0.9], [1, 0.25], C.orange, 'SHELL', [0, 1, 0]);
  const tail = f.vane(body, [0, 0.1, -0.6], [0, 0.45, -1.6], 0.1, { axis: 'x', amp: 6, freq: 0.9 });
  f.blade(tail, [0, 0.05, -0.55], [0, 0.95, -2.2], [0.5, 0.25], C.orange, 'TAIL', [0, 1, 0]);
  f.block(body, [0, 0.05, 0.62], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(body, 5, EQUIP.BOOST, 0.7);
  both((s, at) => {
    f.blade(body, at(0.15, 0.5, 0.5), at(0.5, 1.3, 1.0), [0.25, 0.25], C.orange, 'FEELER');
    // Both of them. TICK's entire argument is that it got close.
    const ball = f.block(body, at(0.72, 0.15, 0.3), [0.25, 0.25, 0.25], SHAPE.SPHERE, C.dark, 'SHOULDER');
    const [upper, fore] = f.arm(ball, [at(0.76, 0.15, 0.3), at(1.05, -0.35, 0.8), at(0.95, 0.35, 1.6)], [0.09, 0.08], T);
    f.span(upper, at(0.78, 0.1, 0.35), at(1.04, -0.35, 0.8), [0.25, 0.25], SHAPE.CAPSULE, C.dark, 'UPPER ARM');
    const edge = f.blade(fore, at(1.1, -0.65, 0.55), at(0.9, 0.95, 2.2), [0.25, 0.5], C.orange, 'SCYTHE');
    f.plate(edge, 4, EQUIP.BLADE, 0.5);

    const hip = f.block(body, at(0.66, -0.35, -0.1), [0.25, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(0.7, -0.4, 0), at(0.82, -0.8, -0.55), at(0.85, -1.45, -0.05), at(0.85, -1.8, -0.05)], [0.12, 0.11, 0.09], T,
    );
    f.blade(thigh, at(0.74, -0.15, 0.25), at(0.83, -0.95, -0.7), [0.25, 0.5], C.orange, 'THIGH');
    f.blade(shin, at(0.82, -0.65, -0.65), at(0.85, -1.6, 0.05), [0.25, 0.25], C.dark, 'SHIN');
    f.foot(ankle, at(0.85, -1.7, 0.12), [0.25, 0.25, 0.75], C.orange);
  });
  return f.a;
}

/**
 * QUILL: a small core carried fast, on four thin legs.
 *
 * The other end of the core slider, which nothing shipped had ever shown.
 * Every one of the twenty machines that came before this used a 1x1x1 core,
 * so the toughest single decision in the editor evaluated to the same
 * number on all of them and no player had any reason to believe it did
 * anything. QUILL runs a 0.6m core: the frailest machine in the game for
 * its weight, and the only one whose answer to being shot is to not be
 * there.
 */
export function presetQuill() {
  const f = new Frame('QUILL', 0.6);
  const T = TEMPER.scout;
  const body = f.hull([1, 0.75, 2], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.25, 1.5], [0, 0.45, -1.3], [0.75, 0.25], C.pink, 'BACK', [0, 1, 0]);
  const neck = f.limb(body, BONE.FACE, [[0, 0.2, 0.85], [0, 0.55, 1.5]], [0.09])[0];
  const head = f.blade(neck, [0, 0.35, 0.95], [0, 0.6, 2.15], [0.5, 0.25], C.pink, 'HEAD', [0, 1, 0]);
  f.block(neck, [0, 0.5, 1.5], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(head, 5, EQUIP.MAGNUM, 0.5);
  f.plate(body, 2, EQUIP.SPREAD, 0.6);
  f.plate(body, 5, EQUIP.BOOST, 0.7);
  both((s, at) => f.blade(neck, at(0.12, 0.6, 1.4), at(0.35, 1.25, 0.6), [0.25, 0.25], C.white, 'HORN'));
  // What it is called after.
  both((s, at) => {
    for (const i of [0, 1, 2]) {
      const z = 0.25 - i * 0.4;
      f.blade(
        body, at(0.2, 0.2, z + 0.1), at(0.55 + i * 0.12, 1.35 - i * 0.22, z - 0.95), [0.25, 0.25],
        i % 2 ? C.white : C.pink, 'QUILL',
      );
    }
  });
  for (const z of [1, -1]) {
    both((s, at) => {
      const hip = f.block(body, at(0.5, -0.1, z * 0.6), [0.25, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin] = f.leg(
        hip, [at(0.55, -0.15, z * 0.62), at(0.72, -0.8, z * 0.62 - 0.4), at(0.8, -2, z * 0.62 + 0.15)], [0.15, 0.13], T,
      );
      f.blade(thigh, at(0.58, 0.1, z * 0.62 + 0.2), at(0.74, -0.95, z * 0.62 - 0.5), [0.25, 0.5], C.pink, 'THIGH');
      f.blade(shin, at(0.7, -0.6, z * 0.62 - 0.55), at(0.81, -2.05, z * 0.62 + 0.15), [0.25, 0.25], C.white, 'SHIN');
    });
  }
  return f.a;
}

// ============================================================
//  SMALL — two and a half to five metres. Head height on a STRIDER.
// ============================================================

/** POGO: one leg and a lot of nerve. */
export function presetHopper() {
  const f = new Frame('POGO');
  const T = TEMPER.scout;
  const pod = f.hull([1.5, 1.25, 1.5], SHAPE.BEVEL, C.dark, 'POD');
  const cap = f.block(pod, [0, 0.8, 0], [1.25, 0.5, 1.25], SHAPE.DOME, C.steel, 'CAP');
  f.blade(pod, [0, 0.7, 0.45], [0, -0.95, 0.75], [1, 0.25], C.steel, 'APRON');

  // Two bits, circling the cap. The plate draws a line at 1.5m level with
  // the top of the cap and the bits stand ON it — hanging them in mid-air is
  // a good deal less convincing for something with no visible support.
  const ring = 1.5;
  f.plate(cap, 2, EQUIP.CIRCLE, 0.8, { ringRadius: ring, spin: { dir: 1, rpm: 40 } });
  both((s, at) => {
    const bit = f.blade(pod, at(ring, 1.8, 0), at(ring, 0.1, 0), [0.25, 0.5], C.violet, 'BIT');
    f.plate(bit, 4, EQUIP.BEAM, 0.35);
  });

  const neck = f.limb(pod, BONE.FACE, [[0, 0.25, 0.6], [0, 0.3, 1.4]], [0.1])[0];
  const lens = f.block(neck, [0, 0.3, 0.95], [0.75, 0.5, 0.5], SHAPE.HEX, C.dark, 'HEAD', [90, 0, 0]);
  f.block(neck, [0, 0.42, 1.12], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.blade(neck, [0, 0.45, 1.45], [0, 0.95, 0.1], [0.75, 0.25], C.violet, 'MASK', [0, 1, 0]);
  f.plate(lens, 2, EQUIP.LASER, 0.4);
  f.plate(pod, 3, EQUIP.SHOT, 0.35);

  both((s, at) => {
    const fin = f.blade(pod, at(0.45, 0.3, -0.5), at(1.1, 1.3, -1.5), [0.25, 0.5], C.violet, 'FIN');
    f.plate(fin, 5, EQUIP.BOOST, 0.6);
    const ball = f.block(pod, at(0.85, 0.25, 0), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(0.85, 0.75, 0), at(1.3, -0.35, 0), [0.25, 0.75], C.steel, 'PAULDRON');
    const [upper, fore] = f.arm(ball, [at(0.9, 0.15, 0), at(1.15, -0.55, -0.1), at(1.1, -1.4, 0.2)], [0.1, 0.09], T);
    f.span(upper, at(0.92, 0.1, 0), at(1.14, -0.55, -0.1), [0.25, 0.25], SHAPE.CAPSULE, C.dark, 'UPPER ARM');
    const claw = f.blade(fore, at(1.17, -0.3, -0.2), at(1.08, -1.9, 0.35), [0.25, 0.5], C.violet, 'CLAW');
    f.plate(claw, 4, EQUIP.BLADE, 0.4);
    f.blade(pod, at(0.4, -0.35, 0), at(0.85, -1.4, 0), [0.25, 0.5], C.steel, 'SKIRT');
  });

  // One leg, folded: it lands rather than walks.
  const hip = f.block(pod, [0, -0.75, 0], [0.75, 0.5, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
  const [thigh, shin, ankle] = f.leg(
    hip, [[0, -0.85, 0], [0, -1.75, 0.55], [0, -3, -0.2], [0, -3.5, -0.2]], [0.22, 0.19, 0.14], T,
  );
  f.span(thigh, [0, -0.9, 0], [0, -1.7, 0.5], [0.75, 0.75], SHAPE.HEX, C.dark, 'THIGH');
  f.blade(thigh, [0, -0.75, 0.25], [0, -2.0, 0.85], [0.5, 0.5], C.violet, 'KNEE');
  f.blade(shin, [0, -1.5, 0.45], [0, -3.2, -0.2], [0.5, 0.5], C.steel, 'SHIN');
  f.foot(ankle, [0, -3.35, 0.1], [0.75, 0.25, 1.25], C.steel);
  f.blade(ankle, [0, -3.2, -0.1], [0, -3.2, -1.0], [0.25, 0.25], C.violet, 'HEEL');
  return f.a;
}

/** DART: a flyer built round its thrusters. Fast, thin, and made of glass. */
export function presetDart() {
  const f = new Frame('DART');
  const body = f.hull([1.25, 1.25, 2.5], SHAPE.BEVEL, C.dark, 'FUSELAGE');
  // Two prongs and a gun between them, so there is no doubt about the front.
  const nose = f.blade(body, [0, 0.1, 0.6], [0, -0.05, 2.9], [0.75, 0.25], C.white, 'NOSE', [0, 1, 0]);
  f.plate(nose, 2, EQUIP.BEAM, 0.4);
  f.blade(body, [0, 0.55, 1.1], [0, 0.7, -1.1], [0.5, 0.25], C.glow, 'CANOPY', [0, 1, 0]);
  f.plate(body, 3, EQUIP.FLOAT, 0.55);
  f.plate(body, 5, EQUIP.BOOST, 0.7);
  both((s, at) => {
    f.blade(body, at(0.5, -0.05, -0.2), at(0.62, -0.25, 3.7), [0.5, 0.25], C.blue, 'PRONG', [0, 1, 0]);
    const wing = f.vane(body, at(0.6, 0, -0.5), at(2, -0.35, -1.3), 0.12, { amp: 4 * s, freq: 0.8 }, 40);
    const main = f.blade(wing, at(0.4, 0.05, -0.2), at(2.7, -0.5, -1.7), [0.25, 1], C.blue, 'WING');
    f.plate(main, 0, EQUIP.MISSILE, 0.35);
    const nacelle = f.span(body, at(0.65, 0.2, 0.1), at(0.75, 0.25, -1.5), [0.75, 0.75], SHAPE.HEX, C.dark, 'NACELLE');
    f.plate(nacelle, 2, EQUIP.BOOST, 0.45);
    f.blade(nacelle, at(0.7, 0.3, -0.5), at(1.3, 1.45, -1.9), [0.25, 0.75], C.white, 'FIN');
  });
  return f.a;
}

/** SCARAB: four bent legs under a split shell, and a horn. Hard to knock over. */
export function presetScarab() {
  const f = new Frame('SCARAB');
  const T = TEMPER.crawler;
  const body = f.hull([1.75, 1.25, 2], SHAPE.BEVEL, C.dark, 'BODY');
  both((s, at) => {
    const wing = f.vane(body, at(0.25, 0.55, 0.6), at(0.45, 0.6, -0.4), 0.1, {
      axis: 'x', amp: 2, offsetGain: 2.2, source: 'boost',
    });
    f.blade(wing, at(0.4, 0.5, 1.2), at(0.55, 0.65, -1.9), [1, 0.5], C.teal, 'WING CASE', at(0.45, 1, 0));
  });
  f.plate(body, 5, EQUIP.BOOST, 0.5);
  const neck = f.neck(body, [0, 0.55, 0.65], 0.12);
  const head = f.block(neck, [0, 0.95, 0.85], [0.75, 0.5, 0.75], SHAPE.HEX, C.dark, 'HEAD');
  f.blade(neck, [0, 0.95, 0.7], [0, 2.1, 2.0], [0.25, 0.5], C.teal, 'HORN');
  f.block(neck, [0, 1.0, 1.2], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(head, 4, EQUIP.GATLING, 0.45);
  // Low and wide: a spread gun is the shape of how it fights.
  f.plate(body, 4, EQUIP.SPREAD, 0.45);
  for (const z of [1, -1]) {
    both((s, at) => {
      const hip = f.block(body, at(0.75, -0.15, z * 0.6), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin] = f.leg(
        hip, [at(0.85, -0.15, z * 0.65), at(1.6, 0.35, z * 1.1), at(2, -1.75, z * 1.45)], [0.15, 0.14], T,
      );
      f.blade(thigh, at(0.7, -0.35, z * 0.55), at(1.85, 0.6, z * 1.25), [0.25, 0.5], C.teal, 'THIGH');
      f.blade(shin, at(1.55, 0.75, z * 1.05), at(2.02, -1.8, z * 1.45), [0.25, 0.5], C.silver, 'SHIN');
    });
  }
  return f.a;
}

/** PIP: a gun on a thorn. It does not walk; it holds ground. */
export function presetPip() {
  const f = new Frame('PIP');
  const body = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'BODY');
  const root = f.block(body, [0, -1.35, 0], [1.25, 1.5, 1.25], SHAPE.FRUSTUM, C.steel, 'ROOT', [180, 0, 0]);
  f.plate(root, 2, EQUIP.FLOAT, 0.6);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    f.blade(body, [x * 0.65, 0.55, z * 0.65], [x * 1.0, -1.7, z * 1.0], [0.75, 0.25], C.yellow, 'PETAL', [x, 0, z]);
  }
  f.plate(body, 5, EQUIP.BOOST, 0.5);
  // The top of it turns to look at what it is about to hit.
  const neck = f.neck(body, [0, 0.75, 0], 0.2);
  const mantlet = f.block(neck, [0, 1.3, 0], [1.5, 0.75, 1.5], SHAPE.BEVEL, C.dark, 'MANTLET');
  const barrel = f.span(neck, [0, 1.3, 0.2], [0, 1.3, 2.6], [0.5, 0.5], SHAPE.HEX, C.steel, 'BARREL', [0, 1, 0]);
  f.plate(barrel, 2, EQUIP.SNIPER, 0.6);
  f.blade(neck, [0, 1.55, 1.9], [0, 1.95, -1.2], [1.25, 0.25], C.yellow, 'HOOD', [0, 1, 0]);
  f.block(neck, [0, 1.62, 0.62], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(mantlet, 5, EQUIP.MISSILE, 0.4);
  // It cannot leave, so it needs something for whatever reaches it.
  f.plate(body, 4, EQUIP.SPREAD, 0.4);
  both((s, at) => f.blade(neck, at(0.65, 1.7, 0.6), at(0.8, 0.95, -1.1), [0.25, 0.5], C.yellow, 'CHEEK', [0, 1, 0]));
  return f.a;
}

// ============================================================
//  MEDIUM — six to nine metres. The default scale.
// ============================================================

/** STRIDER: the two-legged one, and the shape most people picture. */
export function presetBiped() {
  const f = new Frame('STRIDER');
  const T = TEMPER.soldier;
  const pelvis = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.blade(pelvis, [0, 0.5, 0.62], [0, -1.25, 0.8], [0.75, 0.5], C.white, 'TASSET');
  f.blade(pelvis, [0, 0.4, -0.55], [0, -1.1, -0.95], [0.75, 0.25], C.white, 'TAIL');

  // The waist twists against the hips, which is most of what makes a walk
  // read as a walk. It carries the chest rather than sitting under the legs.
  const spine = f.waist(f.core, [0, 0.8, 0], 0.26, {
    axis: 'y', amp: 15, freq: 1, source: 'stride',
  });
  f.block(spine, [0, 1.1, 0], [1, 0.75, 0.75], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 1.85, 0], [2, 1.25, 1.75], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 2.5, 0.35], [0, 1.1, 0.85], [1.25, 0.5], C.white, 'PROW');
  f.block(chest, [0, 1.9, 1.02], [0.25, 0.5, 0.25], SHAPE.OCTA, C.glow, 'VENT', [-20, 0, 0]);
  both((s, at) => {
    f.blade(chest, at(0.2, 2.45, 0.75), at(1.05, 1.35, 0.9), [0.75, 0.25], C.white, 'BREAST');
    f.blade(chest, at(0.25, 2.3, 0.55), at(1.1, 2.95, -0.55), [0.25, 0.75], C.white, 'COLLAR');
    f.blade(chest, at(0.3, 1.55, 0.75), at(0.95, 1.0, 0.45), [0.25, 0.5], C.orange, 'RIB');
  });
  const pack = f.block(chest, [0, 1.95, -0.95], [1, 1, 0.75], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 0.9);
  both((s, at) => {
    const pod = f.span(pack, at(0.65, 1.6, -0.95), at(1.0, 3.0, -1.4), [0.75, 0.75], SHAPE.HEX, C.dark, 'POD');
    f.blade(pod, at(0.8, 1.0, -1.15), at(1.25, 3.7, -1.65), [0.25, 0.75], C.white, 'FIN');
    f.plate(pod, 2, s > 0 ? EQUIP.MISSILE : EQUIP.SHOT, 0.7);
  });

  const neck = f.neck(chest, [0, 2.55, 0.1]);
  const skull = f.block(neck, [0, 2.9, 0.15], [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(skull, [0, 2.98, 0.25], [0.5, 0.5, 1], SHAPE.OCTA, C.white, 'MASK', [14, 0, 0]);
  f.block(skull, [0, 2.9, 0.43], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(skull, at(0.1, 2.95, 0.4), at(0.6, 3.65, -0.35), [0.25, 0.25], C.orange, 'HORN'));
  f.plate(skull, 5, EQUIP.LASER, 0.35);

  both((s, at) => {
    const ball = f.block(chest, at(1.2, 2.1, 0), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(1.05, 3.05, 0), at(1.85, 1.3, 0.05), [0.75, 1.25], C.white, 'PAULDRON');
    f.blade(ball, at(1.15, 2.7, 0.5), at(1.65, 2.05, -1.1), [0.25, 0.5], C.orange, 'EDGE');
    const [upper, fore] = f.arm(ball, [at(1.28, 1.95, 0), at(1.45, 0.8, -0.05), at(1.5, -0.4, 0.1)], [0.17, 0.14], T);
    f.span(upper, at(1.3, 1.8, 0), at(1.43, 0.75, -0.05), [0.5, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.span(fore, at(1.46, 0.75, -0.05), at(1.5, -0.35, 0.1), [0.5, 0.75], SHAPE.HEX, C.white, 'FOREARM');
    // Carried pointing at the floor, because that is along the arm: raise the
    // arm at something and the gun is what is at the end of it.
    const gun = f.span(fore, at(1.5, -0.1, 0.4), at(1.52, -1.5, 0.45), [0.25, 0.5], SHAPE.HEX, C.dark, 'GUN');
    f.plate(gun, 2, EQUIP.GATLING, 0.5);
  });

  both((s, at) => {
    const hip = f.block(pelvis, at(0.6, -0.4, 0), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    f.blade(hip, at(0.8, 0.3, 0), at(1.15, -1.3, -0.05), [0.25, 0.75], C.white, 'SKIRT');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(0.64, -0.5, 0), at(0.78, -2.05, 0.2), at(0.82, -3.75, -0.08), at(0.82, -4.4, -0.08)], [0.25, 0.23, 0.17], T,
    );
    f.span(thigh, at(0.65, -0.6, 0.02), at(0.77, -1.95, 0.18), [0.5, 0.75], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(thigh, at(0.7, -0.6, 0.35), at(0.8, -2.0, 0.5), [0.5, 0.25], C.white, 'CUISSE');
    f.blade(shin, at(0.79, -1.55, 0.55), at(0.8, -2.6, 0.35), [0.5, 0.5], C.orange, 'KNEE');
    f.span(shin, at(0.79, -2.1, 0.12), at(0.82, -3.65, -0.08), [0.5, 0.75], SHAPE.HEX, C.white, 'GREAVE');
    f.foot(ankle, at(0.82, -4.25, 0.25), [0.5, 0.5, 1.25], C.white);
    f.blade(ankle, at(0.82, -4.1, -0.05), at(0.82, -4.05, -0.8), [0.25, 0.25], C.dark, 'HEEL');
  });
  return f.a;
}

/**
 * VESPER: a long, thin machine that never sets its feet down.
 *
 * The one the front page shows, so the one that has to say what this game is
 * like to play. It is built out of points: no plate on it is as wide as it is
 * long, both ends of every limb come to nothing, and there is no sole on the
 * foot because it has never needed one. Everything that is not armour is dark,
 * so what reads from across a field is four white blades and a fan of them.
 *
 * The fan opens under boost. That is what the bones in it are for.
 */
export function presetVesper() {
  // A smaller core than it comes with, or the middle of it is a metre across.
  const f = new Frame('VESPER', 0.75);
  const T = TEMPER.scout;
  const pelvis = f.hull([1, 1, 1], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.plate(pelvis, 3, EQUIP.FLOAT, 0.7);
  f.blade(pelvis, [0, 0.35, 0.4], [0, -1.35, 0.75], [0.5, 0.25], C.white, 'TASSET');
  const tail = f.vane(pelvis, [0, -0.1, -0.45], [0, -1, -0.95], 0.1, { axis: 'x', amp: 5, freq: 0.5 });
  f.blade(tail, [0, 0.1, -0.4], [0, -2.1, -1.45], [0.5, 0.25], C.white, 'TAIL');

  const spine = f.waist(f.core, [0, 0.62, 0], 0.2);
  f.block(spine, [0, 0.95, 0], [0.5, 0.75, 0.5], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 1.6, 0], [1.5, 1, 1.25], SHAPE.BEVEL, C.dark, 'CHEST');
  // A prow, not a plate: the light goes off either side of it.
  f.blade(chest, [0, 2.2, 0.15], [0, 0.95, 0.6], [1.25, 1], C.white, 'PROW');
  f.block(chest, [0, 1.72, 0.82], [0.25, 0.5, 0.25], SHAPE.OCTA, C.glow, 'HEART', [-18, 0, 0]);
  both((s, at) => {
    f.blade(chest, at(0.15, 1.85, 0.5), at(0.95, 2.75, -0.4), [0.25, 0.75], C.white, 'COLLAR');
  });

  const neck = f.neck(chest, [0, 2.2, 0.02]);
  const skull = f.block(neck, [0, 2.52, 0.08], [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(skull, [0, 2.6, 0.22], [0.5, 0.5, 1.25], SHAPE.OCTA, C.white, 'MASK', [12, 0, 0]);
  f.block(skull, [0, 2.53, 0.34], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(skull, at(0.2, 2.45, 0.2), at(0.42, 3.4, -0.95), [0.25, 0.25], C.white, 'HORN'));

  both((s, at) => {
    const ball = f.block(chest, at(0.82, 1.8, 0), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(0.7, 2.75, -0.15), at(1.55, 0.95, 0.05), [0.5, 1], C.white, 'PAULDRON');
    const [upper, fore] = f.arm(ball, [at(0.86, 1.7, 0), at(1.02, 0.65, -0.1), at(1.06, -0.5, 0.05)], [0.13, 0.11], T);
    f.span(upper, at(0.88, 1.6, 0), at(1.0, 0.6, -0.1), [0.25, 0.25], SHAPE.CAPSULE, C.dark, 'UPPER ARM');
    f.blade(fore, at(1.03, 1.15, -0.2), at(1.08, -0.6, 0.08), [0.5, 0.75], C.white, 'GAUNTLET');
    const hand = f.block(fore, at(1.06, -0.45, 0.04), [0.25, 0.5, 0.25], SHAPE.HEX, C.dark, 'HAND');
    // One hand cuts and the other shoots, so which side it leads with is
    // something you can see it decide.
    if (s > 0) {
      const edge = f.blade(hand, at(1.06, 0.1, 0.12), at(1.12, -2.9, 0.42), [0.25, 0.5], C.white, 'EDGE');
      f.plate(edge, 4, EQUIP.BLADE, 0.5);
    } else {
      const bow = f.span(hand, at(1.06, 0, 0.12), at(1.08, -1.25, 0.24), [0.25, 0.25], SHAPE.HEX, C.dark, 'LENS');
      f.blade(bow, at(1.3, 0.2, 0.1), at(1.12, -1.5, 0.26), [0.25, 0.5], C.white, 'BOW');
      f.plate(bow, 2, EQUIP.LASER, 0.4);
    }
  });

  const pack = f.block(chest, [0, 1.7, -0.65], [0.75, 0.75, 0.5], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 0.8);
  f.plate(pack, 2, EQUIP.MISSILE, 0.6);
  both((s, at) => {
    for (const [i, up] of [36, 72, 112].entries()) {
      const a = (up * Math.PI) / 180;
      const root = [0.3, 1.95 - i * 0.2, -0.8];
      const reach = (r) => at(
        root[0] + Math.sin(a) * r * 0.92, root[1] + Math.cos(a) * r, root[2] - r * (0.42 - i * 0.05),
      );
      const joint = f.vane(pack, at(...root), reach(1), 0.1, {
        axis: 'z', amp: 5 * s, freq: 0.7, phase: i * 0.13, offsetGain: s * (5 - i), source: 'boost',
      });
      f.blade(joint, reach(0.1), reach(2.7 - i * 0.35), [0.25, 0.5], C.white, 'FEATHER');
    }
  });

  both((s, at) => {
    const hip = f.block(pelvis, at(0.5, -0.3, 0), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'HIP');
    f.blade(hip, at(0.6, 0.35, 0), at(0.95, -1.4, -0.15), [0.25, 0.75], C.white, 'SKIRT');
    const [thigh, shin, toe] = f.leg(
      hip, [at(0.5, -0.4, 0), at(0.58, -1.95, 0.15), at(0.6, -3.7, -0.2), at(0.6, -4.7, -0.1)], [0.2, 0.17, 0.1], T,
    );
    f.span(thigh, at(0.5, -0.5, 0.02), at(0.58, -1.9, 0.14), [0.5, 0.5], SHAPE.CAPSULE, C.dark, 'THIGH');
    f.blade(thigh, at(0.54, -0.5, 0.2), at(0.6, -2.0, 0.38), [0.25, 0.5], C.white, 'CUISSE');
    f.blade(shin, at(0.58, -1.45, 0.5), at(0.6, -2.6, 0.2), [0.25, 0.5], C.white, 'KNEE');
    f.blade(shin, at(0.58, -1.75, -0.02), at(0.6, -4.0, -0.22), [0.5, 0.75], C.white, 'GREAVE');
    // It comes to a point. It has never had to stand on it.
    f.blade(toe, at(0.6, -3.4, -0.3), at(0.6, -4.9, -0.05), [0.25, 0.5], C.white, 'TOE');
  });
  return f.a;
}

/** CRAWLER: four legs, a low body, and a sting it carries over its own back. */
export function presetMultileg() {
  const f = new Frame('CRAWLER');
  const T = TEMPER.crawler;
  const body = f.hull([2, 1.25, 2.75], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.45, 2.1], [0, 0.95, -1.9], [1.75, 0.5], C.red, 'BACK', [0, 1, 0]);
  both((s, at) => f.blade(body, at(0.8, 0.2, 1.7), at(1.1, 0.45, -1.8), [0.25, 0.75], C.white, 'FLANK', at(0.8, 1, 0)));

  const neck = f.limb(body, BONE.FACE, [[0, 0, 1.3], [0, -0.05, 2.2]], [0.16])[0];
  const head = f.block(neck, [0, 0, 1.9], [1.25, 0.75, 1.25], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 0.25, 3.1], [0, 0.6, 1.0], [1.25, 0.25], C.red, 'BROW', [0, 1, 0]);
  f.block(neck, [0, 0.05, 2.5], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(neck, at(0.45, -0.1, 1.8), at(0.2, -0.45, 3.2), [0.25, 0.5], C.white, 'JAW'));
  f.plate(head, 3, EQUIP.SPREAD, 0.5);
  f.plate(body, 5, EQUIP.BOOST, 0.6);

  // Heavy enough that it gives up flight for armour — the one machine in
  // the set that trades that way, and the reason a GRAVITY plate exists.
  f.plate(body, 3, EQUIP.GRAVITY, 0.9);
  both((s, at) => {
    if (s < 0) return;
    const rack = f.block(body, [0, 0.95, -0.35], [0.75, 0.5, 0.75], SHAPE.HEX, C.dark, 'RACK');
    f.plate(rack, 2, EQUIP.MISSILE, 0.5);
  });

  // Each link is late after the one before it, so it whips rather than swings.
  const curl = [[0, 0.3, -1.3], [0, 1.25, -2.35], [0, 2.5, -2.35], [0, 3.2, -1.35], [0, 2.9, -0.3]];
  let on = body;
  for (let i = 0; i < curl.length - 1; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.15 - i * 0.02, {
      axis: 'x', amp: 5, freq: 0.7, phase: -i * 0.14, offsetGain: 0.6, source: 'speed',
    }, 40);
    if (i < curl.length - 2) {
      f.span(on, curl[i], curl[i + 1], [0.5, 0.5], SHAPE.HEX, C.dark, 'TAIL');
      const [y, z] = [(curl[i][1] + curl[i + 1][1]) / 2, (curl[i][2] + curl[i + 1][2]) / 2];
      f.blade(on, [0, y - 0.5, z - 0.6 + i * 0.2], [0, y + 0.75, z - 0.25 + i * 0.25], [0.5, 0.25], C.red, 'SCUTE', [0, 1, 0]);
    }
  }
  f.blade(on, [0, 3.6, -1.7], [0, 2.7, 0.5], [0.5, 0.5], C.white, 'STING');
  const nozzle = f.span(on, [0, 2.95, -1.1], [0, 2.6, -0.2], [0.5, 0.5], SHAPE.HEX, C.dark, 'NOZZLE');
  f.plate(nozzle, 2, EQUIP.BEAM, 0.5);

  for (const z of [1, -1]) {
    both((s, at) => {
      const hip = f.block(body, at(1, -0.1, z * 0.95), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin] = f.leg(
        hip, [at(1.15, -0.05, z), at(2.1, 0.7, z * 1.65), at(2.6, -2, z * 2.15)], [0.2, 0.18], T,
      );
      f.blade(thigh, at(0.95, -0.3, z * 0.85), at(2.4, 1.0, z * 1.85), [0.5, 0.5], C.red, 'THIGH');
      f.blade(shin, at(2.0, 1.2, z * 1.58), at(2.62, -2.05, z * 2.17), [0.25, 0.75], C.white, 'SHIN');
    });
  }
  return f.a;
}

/** FUNNEL: an idol in a ring of its own knives, and one leg to land on. */
export function presetBits() {
  const f = new Frame('FUNNEL');
  const shell = f.hull([2.25, 2.25, 2.25], SHAPE.SPHERE, C.dark, 'SHELL');
  f.blade(shell, [0, 1.45, 0.85], [0, -1.2, 1.25], [1.25, 0.25], C.white, 'FACE');
  f.block(shell, [0, 0.35, 1.3], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  const crown = f.block(shell, [0, 1.35, 0], [1, 1, 1], SHAPE.HEX, C.dark, 'CROWN');
  f.plate(crown, 4, EQUIP.BEAM, 0.45);
  both((s, at) => {
    f.blade(shell, at(0.3, 1.3, 0.35), at(0.75, 3.1, -0.75), [0.25, 0.75], C.white, 'HORN');
    f.blade(shell, at(0.85, 0.6, 0.2), at(1.35, -1.6, 0.1), [0.25, 0.75], C.white, 'ROBE');
    f.blade(shell, at(0.5, 0.4, -0.75), at(0.8, -1.7, -1.1), [0.75, 0.25], C.white, 'TRAIN');
  });
  f.plate(shell, 5, EQUIP.BOOST, 0.7);

  // The plate on the crown draws a line three metres off, level with itself,
  // and everything standing across that line goes round.
  const ring = 3;
  f.plate(crown, 2, EQUIP.CIRCLE, 0.6, { ringRadius: ring, spin: { dir: 1, rpm: 16 } });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    const bit = f.blade(
      f.core, [x * (ring - 0.35), 2.5, z * (ring - 0.35)], [x * (ring + 0.15), 0.2, z * (ring + 0.15)],
      [0.5, 0.25], i % 2 ? C.white : C.glow, 'BIT', [x, 0, z],
    );
    if (i % 2) f.plate(bit, 4, EQUIP.SHOT, 0.4);
  }

  const hip = f.block(shell, [0, -1.05, 0], [1, 0.75, 1], SHAPE.SPHERE, C.dark, 'HIP');
  const T = TEMPER.scout;
  const [thigh, shin, ankle] = f.leg(
    hip, [[0, -1.2, 0], [0, -2.3, 0.6], [0, -3.75, -0.2], [0, -4.4, -0.2]], [0.24, 0.2, 0.15], T,
  );
  f.span(thigh, [0, -1.3, 0.05], [0, -2.2, 0.55], [0.75, 0.75], SHAPE.HEX, C.dark, 'THIGH');
  f.blade(thigh, [0, -1.1, 0.4], [0, -2.7, 0.95], [0.5, 0.5], C.white, 'KNEE');
  f.blade(shin, [0, -1.9, 0.6], [0, -4.0, -0.25], [0.5, 0.5], C.white, 'SHIN');
  const foot = f.foot(ankle, [0, -4.2, 0.1], [0.75, 0.5, 1.5], C.white);
  f.plate(foot, 4, EQUIP.MISSILE, 0.4);
  return f.a;
}

/** LANCE: a knight built around one long gun it has to stand still to use. */
export function presetLance() {
  const f = new Frame('LANCE');
  const T = TEMPER.soldier;
  const pelvis = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.blade(pelvis, [0, 0.5, 0.55], [0, -1.7, 0.95], [0.75, 0.25], C.white, 'TABARD');
  const spine = f.waist(f.core, [0, 0.8, 0], 0.24);
  f.block(spine, [0, 1.1, 0], [0.75, 0.75, 0.75], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 1.85, 0], [2, 1.25, 1.5], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 2.65, 0.3], [0, 0.95, 0.9], [1.25, 0.5], C.blue, 'PROW');
  f.block(chest, [0, 1.95, 1.05], [0.25, 0.5, 0.25], SHAPE.OCTA, C.glow, 'VENT', [-20, 0, 0]);
  const pack = f.block(chest, [0, 1.9, -0.9], [1, 1, 0.5], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 0.7);
  f.plate(pack, 2, EQUIP.TANK, 0.8);
  both((s, at) => {
    f.blade(chest, at(0.3, 2.3, 0.5), at(0.95, 2.9, -0.6), [0.25, 0.75], C.blue, 'COLLAR');
    // A cape, in two halves, that hangs off a joint and is late for everything.
    const cape = f.vane(pack, at(0.5, 1.7, -1.1), at(0.75, 0.7, -1.4), 0.1, { axis: 'x', amp: 4, freq: 0.5, phase: s * 0.1 });
    f.blade(cape, at(0.45, 1.8, -1.05), at(0.95, -2.0, -2.0), [0.75, 0.25], C.blue, 'CAPE');
  });

  const neck = f.neck(chest, [0, 2.5, 0.05]);
  const skull = f.block(neck, [0, 2.85, 0.1], [0.5, 0.75, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(skull, [0, 3.35, 0.0], [0, 2.35, 0.55], [0.5, 0.5], C.white, 'VISOR');
  f.block(skull, [0, 2.92, 0.42], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.blade(skull, [0, 2.9, 0.15], [0, 3.95, -1.35], [0.25, 0.5], C.blue, 'PLUME');

  // The gun is as long as the machine is tall, and it is carried across the
  // hand rather than at the end of it, or it would have to be dragged.
  {
    const ball = f.block(chest, [1.1, 2.1, 0], [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.block(ball, [1.35, 2.35, 0], [0.75, 0.75, 1.25], SHAPE.BEVEL, C.blue, 'PAULDRON', [0, 0, 20]);
    f.blade(ball, [1.2, 3.0, 0.2], [1.8, 1.5, -0.3], [0.25, 1], C.white, 'EDGE');
    const [upper, fore] = f.arm(ball, [[1.2, 1.95, 0], [1.4, 0.75, -0.15], [1.45, -0.4, 0.15]], [0.17, 0.15], T);
    f.span(upper, [1.22, 1.8, 0], [1.38, 0.75, -0.13], [0.5, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.span(fore, [1.41, 0.7, -0.15], [1.45, -0.35, 0.13], [0.5, 0.5], SHAPE.HEX, C.blue, 'FOREARM');
    const stock = f.span(fore, [1.72, 1.7, -0.2], [1.8, -0.9, 0.5], [0.5, 0.5], SHAPE.HEX, C.dark, 'STOCK');
    f.blade(stock, [1.7, 2.3, -0.4], [1.8, -0.7, 0.45], [0.25, 0.75], C.white, 'VAMPLATE');
    const barrel = f.span(stock, [1.8, -0.7, 0.45], [1.87, -3.1, 1.05], [0.25, 0.25], SHAPE.HEX, C.steel, 'BARREL');
    const edge = f.blade(stock, [1.8, -0.5, 0.25], [1.87, -3.3, 0.9], [0.25, 0.75], C.blue, 'LANCE');
    f.plate(barrel, 2, EQUIP.SNIPER, 0.45);
    // The whole machine is built round standing still, which is the worst
    // place to be when something arrives. One edge, for exactly that.
    f.plate(edge, 4, EQUIP.BLADE, 0.4);
  }
  {
    const ball = f.block(chest, [-1.1, 2.1, 0], [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'SHOULDER');
    const [upper, fore] = f.arm(ball, [[-1.2, 1.95, 0], [-1.45, 0.75, -0.15], [-1.5, -0.4, 0.15]], [0.17, 0.15], T);
    f.span(upper, [-1.22, 1.8, 0], [-1.43, 0.75, -0.13], [0.5, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.span(fore, [-1.46, 0.7, -0.15], [-1.5, -0.6, 0.2], [0.5, 0.5], SHAPE.HEX, C.dark, 'FOREARM');
    // The other side is all shield.
    f.blade(fore, [-1.75, 2.1, -0.35], [-1.85, -1.7, 0.45], [0.25, 1.75], C.blue, 'SHIELD');
    f.blade(fore, [-1.9, 1.3, -0.1], [-1.98, -0.9, 0.3], [0.25, 1], C.white, 'BOSS');
    const gun = f.span(fore, [-1.45, -0.2, 0.35], [-1.48, -1.2, 0.6], [0.25, 0.25], SHAPE.HEX, C.steel, 'GUN');
    f.plate(gun, 2, EQUIP.SHOT, 0.4);
  }

  both((s, at) => {
    const hip = f.block(pelvis, at(0.6, -0.4, 0), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    f.blade(hip, at(0.8, 0.3, 0.1), at(1.3, -1.7, -0.1), [0.25, 0.75], C.blue, 'SKIRT');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(0.62, -0.5, 0), at(0.74, -2.0, 0.22), at(0.78, -3.7, -0.1), at(0.78, -4.3, -0.1)], [0.25, 0.22, 0.17], T,
    );
    f.span(thigh, at(0.63, -0.6, 0.02), at(0.73, -1.9, 0.2), [0.5, 0.5], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, at(0.75, -1.35, 0.6), at(0.76, -2.75, 0.25), [0.5, 0.5], C.white, 'KNEE');
    f.span(shin, at(0.75, -2.0, 0.15), at(0.78, -3.65, -0.1), [0.75, 0.75], SHAPE.HEX, C.blue, 'GREAVE');
    f.foot(ankle, at(0.78, -4.2, 0.3), [0.5, 0.5, 1.5], C.white);
    f.blade(ankle, at(0.78, -3.4, -0.4), at(0.78, -4.15, -0.65), [0.25, 0.25], C.white, 'SPUR');
  });
  return f.a;
}

/** TURTLE: four legs under a roof of slabs. Slow, and hard to move. */
export function presetTurtle() {
  const f = new Frame('TURTLE');
  const T = TEMPER.heavy;
  const body = f.hull([2.5, 1.5, 2.75], SHAPE.BEVEL, C.dark, 'BODY');
  // Three slabs, each overlapping the one behind it, the way armour is hung.
  f.block(body, [0, 0.85, 0.85], [2.75, 0.5, 1.5], SHAPE.BEVEL, C.green, 'SLAB', [14, 0, 0]);
  const top = f.block(body, [0, 1.15, -0.2], [2.5, 0.5, 1.75], SHAPE.BEVEL, C.green, 'SLAB', [-2, 0, 0]);
  f.block(body, [0, 0.9, -1.25], [2.75, 0.5, 1.5], SHAPE.BEVEL, C.green, 'SLAB', [-18, 0, 0]);
  f.blade(top, [0, 1.4, 1.3], [0, 1.7, -2.1], [0.25, 0.75], C.white, 'KEEL', [0, 1, 0]);
  both((s, at) => {
    f.blade(body, at(1.0, 0.9, 1.6), at(1.6, 0.7, -2.0), [0.25, 1], C.green, 'EAVE', at(1, 0.6, 0));
    f.blade(top, at(0.75, 1.2, -0.4), at(1.3, 2.2, -1.4), [0.25, 0.5], C.white, 'SPINE');
  });
  f.plate(top, 2, EQUIP.SHIELD, 0.7);
  const rack = f.block(body, [0, 0.55, -1.65], [1.25, 0.75, 0.75], SHAPE.BEVEL, C.dark, 'RACK');
  f.plate(rack, 2, EQUIP.MISSILE, 0.5);
  f.plate(rack, 5, EQUIP.BOOST, 0.6);

  const neck = f.limb(body, BONE.FACE, [[0, 0, 1.3], [0, 0, 2.3]], [0.22])[0];
  const head = f.block(neck, [0, 0, 2.0], [1, 0.75, 1.25], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 0.1, 3.3], [0, 0.6, 1.2], [1.25, 0.25], C.green, 'BEAK', [0, 1, 0]);
  f.block(neck, [0, 0.12, 2.6], [1, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(head, 4, EQUIP.SPREAD, 0.55);
  // A machine that will not move needs to be able to hurt what stops in
  // front of it.
  f.plate(head, 3, EQUIP.MAGNUM, 0.5);
  for (const z of [1, -1]) {
    both((s, at) => {
      const hip = f.block(body, at(1.25, -0.15, z * 1.0), [1, 1, 1], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin, ankle] = f.leg(
        hip, [at(1.4, -0.2, z * 1.05), at(1.95, -1.15, z * 1.05 + 0.35), at(2.05, -2.4, z * 1.05 - 0.05), at(2.05, -3, z * 1.05 - 0.05)],
        [0.28, 0.27, 0.22], T,
      );
      f.span(thigh, at(1.4, -0.2, z * 1.05 + 0.02), at(1.9, -1.1, z * 1.05 + 0.33), [0.75, 0.75], SHAPE.HEX, C.dark, 'THIGH');
      f.block(shin, at(2.0, -1.5, z * 1.05 + 0.25), [0.75, 1.25, 0.75], SHAPE.BEVEL, C.green, 'GREAVE', [12, 0, 0]);
      f.blade(shin, at(1.98, -0.6, z * 1.05 + 0.75), at(2.05, -2.2, z * 1.05 + 0.45), [0.5, 0.5], C.white, 'KNEE');
      f.foot(ankle, at(2.05, -2.75, z * 1.05 + 0.2), [0.75, 0.5, 1.25], C.dark);
    });
  }
  return f.a;
}

// ============================================================
//  LARGE — a dozen metres and up. It looks down at a STRIDER.
// ============================================================

/** TITAN: twice a STRIDER, most of it above the waist. */
export function presetTitan() {
  const f = new Frame('TITAN');
  const T = TEMPER.heavy;
  const pelvis = f.hull([2.5, 1.75, 2.25], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.blade(pelvis, [0, 0.8, 1.1], [0, -2.6, 1.6], [1.5, 0.5], C.steel, 'TASSET');
  f.plate(pelvis, 4, EQUIP.SPREAD, 0.7);

  const spine = f.waist(f.core, [0, 1.15, 0], 0.45);
  f.block(spine, [0, 1.6, 0], [2, 1.25, 1.75], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 3.4, 0.1], [4, 2.5, 3], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 4.6, 0.9], [0, 1.9, 1.8], [2.5, 0.75], C.steel, 'PROW');
  f.block(chest, [0, 3.5, 2.0], [0.5, 1, 0.25], SHAPE.OCTA, C.glow, 'VENT', [-18, 0, 0]);
  both((s, at) => {
    f.block(chest, at(1.25, 4.1, 1.3), [1.5, 1.25, 1], SHAPE.WEDGE, C.steel, 'BREAST', [0, s * 12, 0]);
    f.blade(chest, at(0.6, 4.7, 1.1), at(2.0, 5.6, -1.6), [0.25, 1.25], C.steel, 'COLLAR');
    f.blade(chest, at(0.7, 2.7, 1.5), at(1.9, 1.8, 0.9), [0.5, 0.75], C.orange, 'RIB');
  });

  // Sunk between the shoulders: there is nothing up there it needs to see over.
  const neck = f.neck(chest, [0, 4.75, 0.7], 0.25);
  const skull = f.block(neck, [0, 5.2, 0.9], [1, 0.75, 1], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 5.35, 2.0], [0, 5.65, 0.0], [1, 0.5], C.steel, 'MASK', [0, 1, 0]);
  f.block(skull, [0, 5.2, 1.4], [1, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.blade(neck, [0, 5.4, 1.2], [0, 6.6, -0.4], [0.25, 0.75], C.orange, 'CREST');

  // Twelve metres tall with three guns on it was a machine dressed as a
  // threat. A grenade for what is behind cover and a shotgun for what has
  // got past the arms — this thing should not have a range it is helpless at.
  const pack = f.block(chest, [0, 3.5, -1.8], [2.25, 2, 1], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 1.2);
  f.plate(pack, 3, EQUIP.TANK, 0.8);
  both((s, at) => {
    const tower = f.span(pack, at(1.2, 3.2, -1.7), at(1.7, 6.2, -2.4), [1, 1], SHAPE.HEX, C.dark, 'TOWER');
    f.blade(tower, at(1.6, 2.3, -2.1), at(2.2, 7.3, -2.9), [0.25, 1.25], C.steel, 'FIN');
    f.plate(tower, 2, s > 0 ? EQUIP.MISSILE : EQUIP.GRENADE, 0.9);
  });

  both((s, at) => {
    const ball = f.block(chest, at(2.35, 3.9, 0), [1.25, 1.5, 1.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.block(ball, at(2.85, 4.3, 0), [1.25, 1.5, 2], SHAPE.BEVEL, C.dark, 'YOKE', [0, 0, s * 24]);
    f.blade(ball, at(2.3, 6.1, 0), at(4.2, 2.3, 0.1), [1.5, 2.75], C.steel, 'PAULDRON');
    f.blade(ball, at(3.0, 5.5, 1.2), at(4.1, 3.8, -2.2), [0.25, 0.75], C.orange, 'EDGE');
    const [upper, fore] = f.arm(ball, [at(2.7, 3.6, 0), at(3.1, 1.6, -0.2), at(3.2, -0.8, 0.2)], [0.36, 0.32], T);
    f.span(upper, at(2.72, 3.4, 0), at(3.07, 1.7, -0.18), [1, 1], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.span(fore, at(3.1, 1.6, -0.2), at(3.2, -0.6, 0.15), [1.25, 1.5], SHAPE.HEX, C.steel, 'FOREARM');
    f.blade(fore, at(3.6, 3.0, -0.6), at(3.75, -1.0, 0.1), [0.25, 1], C.orange, 'GAUNTLET');
    const gun = f.span(fore, at(3.2, -0.3, 0.3), at(3.25, -2.0, 0.55), [0.75, 0.75], SHAPE.HEX, C.dark, 'GUN');
    f.plate(gun, 2, s > 0 ? EQUIP.GATLING : EQUIP.BEAM, 0.9);
  });

  both((s, at) => {
    const hip = f.block(pelvis, at(1.2, -0.6, 0), [1.25, 1.25, 1.25], SHAPE.SPHERE, C.dark, 'HIP');
    f.blade(hip, at(1.6, 0.8, 0.1), at(2.3, -2.6, -0.1), [0.25, 1.75], C.steel, 'SKIRT');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(1.25, -0.8, 0), at(1.5, -3.2, 0.4), at(1.6, -5.9, -0.15), at(1.6, -7, -0.15)], [0.39, 0.37, 0.32], T,
    );
    f.span(thigh, at(1.27, -1.0, 0.04), at(1.48, -3.1, 0.38), [1.25, 1.25], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, at(1.5, -2.2, 1.2), at(1.55, -4.3, 0.75), [1, 0.75], C.orange, 'KNEE');
    f.block(shin, at(1.56, -4.6, 0.15), [1.25, 2.5, 1.5], SHAPE.BEVEL, C.steel, 'GREAVE', [11, 0, 0]);
    f.foot(ankle, at(1.6, -6.9, 0.4), [1.25, 1, 2.75], C.steel);
    f.blade(ankle, at(1.6, -6.5, -0.4), at(1.6, -6.5, -2.0), [0.5, 0.5], C.dark, 'HEEL');
  });
  return f.a;
}

/** SPIDER: six legs that go up before they come down, and a body slung between. */
export function presetSpider() {
  const f = new Frame('SPIDER');
  const T = TEMPER.crawler;
  const body = f.hull([2.75, 1.75, 3.25], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.6, 2.2], [0, 1.0, -2.2], [2, 0.5], C.violet, 'BACK', [0, 1, 0]);
  const tail = f.vane(body, [0, 0.2, -1.6], [0, 0.6, -3], 0.3, { axis: 'x', amp: 3, freq: 0.5 }, 30);
  f.block(tail, [0, 0.7, -3.1], [2.25, 1.75, 2.75], SHAPE.HEX, C.dark, 'ABDOMEN', [102, 0, 0]);
  const rack = f.blade(tail, [0, 1.7, -1.6], [0, 1.9, -5.2], [2, 0.5], C.violet, 'SHELL', [0, 1, 0]);
  f.blade(tail, [0, 0.4, -3.6], [0, 1.3, -6.0], [0.5, 0.5], C.white, 'SPINNERET');
  both((s, at) => f.blade(tail, at(0.9, 1.3, -2.0), at(1.4, 1.7, -5.0), [0.25, 1], C.white, 'STRIPE', at(1, 1, 0)));
  f.plate(rack, 4, EQUIP.MISSILE, 0.8);
  f.plate(body, 5, EQUIP.BOOST, 0.9);

  const neck = f.limb(body, BONE.FACE, [[0, 0, 1.5], [0, -0.1, 2.5]], [0.28])[0];
  const head = f.block(neck, [0, 0, 2.3], [1.5, 1, 1.25], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 0.35, 3.6], [0, 0.75, 1.3], [1.25, 0.5], C.violet, 'BROW', [0, 1, 0]);
  for (const [x, y] of [[0.4, 0.15], [0.15, -0.15]]) {
    both((s, at) => f.block(neck, at(x, y, 2.95), [0.25, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES'));
  }
  both((s, at) => f.blade(neck, at(0.5, -0.2, 2.4), at(0.2, -1.4, 3.7), [0.25, 0.5], C.white, 'FANG'));
  f.plate(head, 4, EQUIP.GATLING, 0.7);
  // Six legs hold it steady enough for a beam that has to be aimed.
  f.plate(head, 2, EQUIP.LASER, 0.6);
  f.plate(body, 3, EQUIP.SPREAD, 0.6);

  for (const [z, out] of [[1.1, 1.5], [0, -0.2], [-1.1, -1.7]]) {
    both((s, at) => {
      const hip = f.block(body, at(1.3, 0, z), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin] = f.leg(
        hip, [at(1.45, 0.05, z), at(3.3, 2.0, z + out), at(4.6, -4, z + out * 1.7)], [0.33, 0.3], T,
      );
      f.span(thigh, at(1.5, 0.1, z), at(3.2, 1.9, z + out * 0.95), [0.5, 0.5], SHAPE.HEX, C.dark, 'THIGH');
      f.blade(thigh, at(1.3, 0.3, z - 0.1), at(3.75, 2.9, z + out * 1.2), [0.25, 0.75], C.violet, 'CUISSE');
      f.blade(shin, at(3.0, 3.4, z + out * 0.85), at(3.95, -1.0, z + out * 1.35), [0.25, 1], C.violet, 'GREAVE');
      f.blade(shin, at(3.4, 1.5, z + out), at(4.62, -4.05, z + out * 1.7), [0.25, 0.5], C.white, 'TALON');
    });
  }
  return f.a;
}

/** HAULER: two hulls with a gun deck slung between them. */
export function presetHauler() {
  const f = new Frame('HAULER');
  const mid = f.hull([2.75, 2, 4], SHAPE.BEVEL, C.dark, 'HULL');
  f.blade(mid, [0, 0.7, 4.0], [0, 1.0, -3.4], [2.25, 0.5], C.yellow, 'DECK', [0, 1, 0]);
  const keel = f.block(mid, [0, -1.3, 0], [1.75, 1, 3], SHAPE.HEX, C.dark, 'KEEL');
  f.plate(keel, 3, EQUIP.FLOAT, 1.1);
  f.plate(mid, 5, EQUIP.BOOST, 1.2);
  both((s, at) => {
    const side = f.block(mid, at(2.3, -0.3, -0.2), [1.75, 1.75, 4], SHAPE.BEVEL, C.dark, 'PONTOON');
    f.blade(side, at(2.3, 0.35, 4.6), at(2.35, 0.75, -2.8), [1.5, 0.5], C.yellow, 'PROW', [0, 1, 0]);
    f.blade(side, at(2.7, 0.2, 2.6), at(3.6, 1.0, -3.4), [0.25, 1], C.white, 'RAIL', at(1, 1, 0));
    f.blade(side, at(2.6, 0.1, -1.6), at(3.2, 2.9, -4.0), [0.25, 1.25], C.yellow, 'FIN');
    f.span(side, at(2.2, -0.3, -1.8), at(2.2, -0.3, -3.1), [1, 1], SHAPE.HEX, C.steel, 'NOZZLE');
    f.plate(side, 4, EQUIP.SPREAD, 0.6);
  });
  // Three turrets up the spine, each higher than the one in front of it so
  // that they can all see, and each of them looking for itself.
  [[1.5, 1.35, EQUIP.GATLING], [-0.2, 1.75, EQUIP.SNIPER], [-1.9, 2.15, EQUIP.MISSILE]].forEach(([z, y, gun], i) => {
    f.block(mid, [0, y - 0.55, z], [1.25, 0.75, 1.25], SHAPE.HEX, C.steel, 'RING');
    const neck = f.neck(mid, [0, y - 0.1, z], 0.3);
    const turret = f.block(neck, [0, y + 0.35, z], [1.25, 0.75, 1.5], SHAPE.BEVEL, C.dark, 'TURRET');
    f.blade(neck, [0, y + 0.65, z + 1.2], [0, y + 0.85, z - 1.2], [1, 0.25], C.yellow, 'HOOD', [0, 1, 0]);
    if (i < 2) {
      const barrel = f.span(turret, [0, y + 0.35, z + 0.4], [0, y + 0.35, z + (i ? 3 : 1.9)], [0.5, 0.5], SHAPE.HEX, C.steel, 'BARREL', [0, 1, 0]);
      f.plate(barrel, 2, gun, 0.6);
    } else f.plate(turret, 4, gun, 0.7);
  });
  return f.a;
}

/** WYVERN: wings, thrusters, claws, and nothing to stand on. */
export function presetWyvern() {
  const f = new Frame('WYVERN');
  const T = TEMPER.scout;
  // Narrow and long, so it reads as something that goes forwards.
  const body = f.hull([2, 2, 3.75], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.3, 2.9], [0, -0.9, -0.6], [1.75, 0.5], C.white, 'BREAST', [0, -1, 0]);
  f.blade(body, [0, 1.0, 2.0], [0, 1.5, -2.6], [1.5, 0.25], C.indigo, 'SPINE', [0, 1, 0]);
  f.block(body, [0, -0.25, 1.95], [0.5, 0.5, 0.5], SHAPE.OCTA, C.glow, 'HEART');
  f.plate(body, 3, EQUIP.FLOAT, 1.2);
  f.plate(body, 5, EQUIP.BOOST, 1);
  f.plate(body, 2, EQUIP.MISSILE, 0.8);

  // Up and forward, so that what it is looking at is under its chin.
  const root = f.limb(body, BONE.FACE, [[0, 0.6, 1.5], [0, 1.5, 2.7]], [0.25])[0];
  f.span(root, [0, 0.6, 1.5], [0, 1.55, 2.75], [0.75, 0.75], SHAPE.HEX, C.dark, 'NECK');
  f.blade(root, [0, 0.9, 1.1], [0, 2.2, 2.6], [0.5, 0.5], C.indigo, 'MANE');
  const head = f.block(root, [0, 1.75, 3.2], [0.75, 0.75, 1.25], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(root, [0, 1.75, 5.0], [0, 2.15, 2.4], [1, 0.5], C.white, 'SNOUT', [0, 1, 0]);
  f.blade(root, [0, 1.35, 4.5], [0, 1.4, 2.7], [0.5, 0.25], C.indigo, 'JAW', [0, 1, 0]);
  f.block(root, [0, 1.95, 3.7], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(root, at(0.3, 1.9, 3.2), at(0.85, 3.0, 1.2), [0.25, 0.5], C.white, 'HORN'));
  f.plate(head, 4, EQUIP.BEAM, 0.7);
  // Nothing to stand on, so nothing to hold ground with: it dives, hits,
  // and is somewhere else. A grenade is the one thing it can leave behind.
  f.plate(head, 3, EQUIP.GRENADE, 0.6);

  both((s, at) => {
    const ball = f.block(body, at(1.05, 0.55, 0.3), [1, 1, 1], SHAPE.SPHERE, C.dark, 'WING ROOT');
    const arm = f.vane(ball, at(1.2, 0.6, 0.3), at(3, 1.6, -0.1), 0.25, {
      amp: 9 * s, freq: 0.55, amp2: 3, freq2: 1.1, offsetGain: 0.6 * s,
    }, 40);
    f.span(arm, at(1.3, 0.65, 0.3), at(3.0, 1.55, 0), [0.5, 0.5], SHAPE.HEX, C.dark, 'SPAR');
    const inner = f.blade(arm, at(1.0, 0.7, 0.7), at(4.2, 2.0, -0.9), [0.25, 1.25], C.white, 'EDGE');
    f.blade(arm, at(1.2, 0.5, -0.2), at(3.4, 1.1, -3.4), [0.25, 1.25], C.indigo, 'WEB', at(1, 0, 1));
    // And the far half late after the near one, or it is a plank on a hinge.
    const hand = f.vane(arm, at(3.0, 1.6, -0.1), at(4.8, 1.7, -1.6), 0.2, {
      amp: 12 * s, freq: 0.55, phase: -0.16, offsetGain: 0.5 * s,
    }, 50);
    const tip = f.blade(hand, at(2.7, 1.6, 0.2), at(6.2, 1.5, -2.2), [0.25, 1.25], C.white, 'WING', at(0.4, 0, 1));
    f.blade(hand, at(2.9, 1.5, -0.4), at(5.0, 1.0, -4.2), [0.25, 1.25], C.indigo, 'WEB', at(1, 0, 0.6));
    f.plate(tip, 5, EQUIP.SHOT, 0.5);
    f.plate(inner, 5, EQUIP.BOOST, 0.7);

    // A folded claw, so it is not defenceless up close.
    const hip = f.block(body, at(0.95, -0.7, -0.2), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'SHOULDER');
    const [upper, fore] = f.arm(hip, [at(1.0, -0.8, -0.2), at(1.4, -1.9, -0.7), at(1.35, -3.0, 0.2)], [0.18, 0.16], T);
    f.span(upper, at(1.02, -0.9, -0.22), at(1.38, -1.85, -0.68), [0.5, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    const claw = f.blade(fore, at(1.45, -1.5, -1.1), at(1.32, -3.7, 0.8), [0.25, 0.75], C.indigo, 'CLAW');
    f.plate(claw, 4, EQUIP.BLADE, 0.5);
  });

  const curl = [[0, 0.1, -1.7], [0, 0.3, -3.1], [0, 0.0, -4.5], [0, 0.5, -5.8]];
  let on = body;
  for (let i = 0; i < 3; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.22 - i * 0.04, {
      axis: i % 2 ? 'x' : 'z', amp: 7, freq: 0.5, phase: -i * 0.16,
    }, 40);
    const w = 1 - i * 0.25;
    f.span(on, curl[i], curl[i + 1], [w, w], SHAPE.HEX, C.dark, 'TAIL');
    const [y, z] = [curl[i][1] + 0.35, curl[i][2]];
    f.blade(on, [0, y, z + 0.4], [0, y + 0.5, z - 1.7], [0.5, 0.25], C.indigo, 'SCUTE', [0, 1, 0]);
  }
  f.blade(on, [0, 0.2, -4.8], [0, 0.9, -8.0], [1.25, 0.25], C.white, 'FLUKE', [0, 1, 0]);
  both((s, at) => {
    const pod = f.span(body, at(0.7, -0.35, -0.9), at(0.85, -0.35, -2.5), [0.75, 0.75], SHAPE.HEX, C.steel, 'THRUSTER');
    f.plate(pod, 2, EQUIP.BOOST, 0.6);
    const upper = f.span(body, at(0.55, 0.75, -1.0), at(0.7, 0.85, -2.4), [0.5, 0.5], SHAPE.HEX, C.steel, 'THRUSTER');
    f.plate(upper, 2, EQUIP.BOOST, 0.5);
  });
  return f.a;
}

/**
 * ANVIL: most of a machine is core, and it walks anyway.
 *
 * The top of the same slider. A 2.4m core is worth three hundred hit points
 * on its own — more than a whole MITE — and it costs fourteen tonnes of
 * dead weight to carry, which is the trade the number was always supposed
 * to describe. Put ANVIL next to TITAN, which weighs five times as much for
 * a comparable amount of standing up, and the slider finally means
 * something you can see.
 */
export function presetAnvil() {
  const f = new Frame('ANVIL', 2.4);
  const T = TEMPER.heavy;
  const body = f.hull([3.25, 3, 3.25], SHAPE.BEVEL, C.dark, 'BODY');
  // Everything on the front of it is a slope.
  f.blade(body, [0, 2.0, 1.0], [0, -1.9, 2.25], [3, 0.5], C.red, 'GLACIS');
  f.block(body, [0, 0.15, 2.0], [0.75, 0.75, 0.5], SHAPE.OCTA, C.glow, 'FURNACE', [-18, 0, 0]);
  f.blade(body, [0, 1.5, 1.6], [0, 2.1, -2.4], [2.5, 0.5], C.red, 'ROOF', [0, 1, 0]);
  f.plate(body, 5, EQUIP.BOOST, 0.9);
  f.plate(body, 3, EQUIP.GRAVITY, 0.9);
  const neck = f.neck(body, [0, 1.7, 0.5], 0.3);
  const mantlet = f.block(neck, [0, 2.3, 0.7], [1.25, 0.75, 1.5], SHAPE.BEVEL, C.dark, 'MANTLET');
  f.blade(neck, [0, 2.5, 2.3], [0, 2.9, -0.8], [1.25, 0.5], C.red, 'BROW', [0, 1, 0]);
  f.block(neck, [0, 2.45, 1.45], [1, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(mantlet, 4, EQUIP.BEAM, 0.7);
  both((s, at) => {
    f.blade(neck, at(0.45, 2.5, 0.9), at(1.5, 3.7, -0.3), [0.5, 0.5], C.white, 'HORN');
    const pod = f.block(body, at(2.15, 1.15, 0), [1.25, 1.5, 2.25], SHAPE.BEVEL, C.dark, 'SPONSON');
    f.blade(pod, at(1.7, 2.6, 0.1), at(3.2, -0.4, 0), [0.5, 2.75], C.red, 'PAULDRON');
    const gun = f.span(pod, at(2.2, 1.15, 0.6), at(2.2, 1.0, 2.4), [0.75, 0.75], SHAPE.HEX, C.steel, 'GUN', [0, 1, 0]);
    f.plate(gun, 2, s > 0 ? EQUIP.GATLING : EQUIP.GRENADE, 0.8);
    f.blade(body, at(1.1, -0.4, -1.4), at(1.7, -2.8, -2.2), [1.25, 0.25], C.red, 'FENDER');

    const hip = f.block(body, at(1.45, -1.2, 0), [1.25, 1.25, 1.25], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(1.55, -1.4, 0), at(1.85, -2.7, 0.55), at(1.95, -4.3, -0.05), at(1.95, -5.2, -0.05)], [0.34, 0.33, 0.28], T,
    );
    f.span(thigh, at(1.57, -1.5, 0.05), at(1.83, -2.6, 0.5), [1.25, 1.25], SHAPE.HEX, C.dark, 'THIGH');
    f.block(shin, at(1.9, -3.4, 0.35), [1.25, 1.75, 1.25], SHAPE.BEVEL, C.red, 'GREAVE', [18, 0, 0]);
    f.blade(shin, at(1.88, -1.9, 1.3), at(1.92, -4.2, 0.95), [0.75, 0.5], C.white, 'KNEE');
    f.foot(ankle, at(1.95, -5.1, 0.4), [1.25, 0.75, 2.25], C.dark);
  });
  return f.a;
}

/**
 * MYRIAPOD: what the budget actually allows, built once so it is not a
 * rumour.
 *
 * The limits are 80 blocks, 32 bones and 16 plates, and the largest machine
 * that shipped used 48 / 16 / 7 — so a player could build almost twice the
 * machine any example demonstrated, and had nothing to look at while
 * deciding whether that was a good idea. This one runs at about four fifths
 * of every ceiling at once: eight three-jointed legs, which is where the
 * bone budget goes, and a hull long enough to need them.
 *
 * It is deliberately NOT at the cap. A limit wants headroom above the
 * biggest thing that ships, or it stops being a limit and starts being a
 * target.
 */
export function presetMyriapod() {
  const f = new Frame('MYRIAPOD', 1.8);
  const T = TEMPER.crawler;
  const body = f.hull([2.75, 2.5, 3], SHAPE.BEVEL, C.dark, 'BODY');
  // No block is longer than four metres, so a long machine is a row of them,
  // and a row of them is what a centipede is.
  const rows = [[4.6, 0.15], [2.4, 0.1], [-2.4, 0.1], [-4.6, 0.25]];
  const segments = rows.map(([z, y], i) => f.block(
    body, [0, y, z], i === 3 ? [2, 1.75, 2.5] : [2.5, 2, 2.5], SHAPE.BEVEL, C.dark, 'SEGMENT',
  ));
  for (const [z, y] of [[5.0, 1.1], [2.6, 1.35], [0.2, 1.5], [-2.2, 1.35], [-4.6, 1.25]]) {
    f.blade(body, [0, y - 0.15, z + 1.7], [0, y + 0.55, z - 1.9], [2.75, 0.5], C.yellow, 'SCUTE', [0, 1, 0]);
  }
  both((s, at) => {
    for (const z of [2.6, -2.2]) {
      f.blade(body, at(0.8, 1.3, z + 0.7), at(1.9, 3.0, z - 1.7), [0.25, 1], C.white, 'SPINE');
    }
  });
  const tail = f.vane(segments[3], [0, 0.3, -5.7], [0, 0.8, -7], 0.25, { axis: 'x', amp: 6, freq: 0.5 }, 35);
  both((s, at) => f.blade(tail, at(0.2, 0.3, -5.6), at(0.8, 1.7, -9.0), [0.25, 0.75], C.yellow, 'CERCUS'));

  const neck = f.limb(segments[0], BONE.FACE, [[0, 0, 5.8], [0, -0.2, 7]], [0.3])[0];
  const head = f.block(neck, [0, 0, 6.8], [2, 1.25, 1.75], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 0.4, 8.6], [0, 1.0, 5.6], [2, 0.5], C.yellow, 'BROW', [0, 1, 0]);
  f.block(neck, [0, 0.2, 7.7], [1.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => {
    f.blade(neck, at(0.9, -0.3, 6.6), at(0.35, -0.7, 9.4), [0.5, 0.75], C.white, 'MANDIBLE', at(1, 0, 0));
    f.blade(neck, at(0.5, 0.7, 7.0), at(1.8, 2.6, 8.9), [0.25, 0.25], C.yellow, 'ANTENNA');
  });
  f.plate(head, 4, EQUIP.SNIPER, 0.9);
  f.plate(head, 3, EQUIP.BLADE, 0.7);
  f.plate(head, 2, EQUIP.BOOST, 0.7);
  f.plate(segments[1], 2, EQUIP.MISSILE, 1.1);
  f.plate(segments[2], 2, EQUIP.LASER, 0.8);
  f.plate(segments[3], 2, EQUIP.GRENADE, 0.8);
  f.plate(segments[0], 3, EQUIP.SHOT, 0.8);
  f.plate(segments[3], 5, EQUIP.BOOST, 1.2);
  f.plate(body, 3, EQUIP.TANK, 1);
  f.plate(segments[1], 3, EQUIP.TANK, 0.6);

  // Eight legs of three joints apiece. This is where the bone budget goes.
  [4.3, 1.7, -1.7, -4.3].forEach((z, i) => {
    // Two shapes of leg rather than four, so that the largest thing on the
    // roster still fits in a QR code.
    const out = i < 2 ? 0.9 : -0.9;
    const host = i === 0 ? segments[0] : i === 3 ? segments[3] : body;
    both((s, at) => {
      const hip = f.block(host, at(1.3, -0.1, z), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
      const [coxa, thigh, shin] = f.leg(
        hip, [at(1.5, -0.1, z), at(3.0, 1.2, z + out * 0.5), at(4.4, -1.0, z + out), at(4.9, -3.6, z + out * 1.2)], [0.32, 0.3, 0.28], T,
      );
      f.blade(coxa, at(1.2, -0.4, z), at(3.3, 1.5, z + out * 0.55), [0.5, 0.5], C.yellow, 'COXA');
      f.blade(thigh, at(2.7, 1.9, z + out * 0.4), at(4.6, -1.3, z + out * 1.05), [0.25, 1], C.yellow, 'THIGH');
      f.blade(shin, at(4.25, -0.3, z + out * 0.95), at(4.92, -3.65, z + out * 1.2), [0.25, 0.75], C.white, 'TALON');
    });
  });
  return f.a;
}

// ============================================================
//  HUGE — you look up at it from a TITAN.
// ============================================================

/** COLOSSUS: a siege frame. Everything about it is a wall. */
export function presetColossus() {
  const f = new Frame('COLOSSUS');
  const T = TEMPER.siege;
  const pelvis = f.hull([4, 2.75, 3.5], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.blade(pelvis, [0, 1.4, 1.9], [0, -4.0, 2.7], [2.5, 0.75], C.white, 'TASSET');
  f.blade(pelvis, [0, 1.2, -1.9], [0, -3.6, -3.0], [2.5, 0.75], C.white, 'TAIL');

  const spine = f.waist(f.core, [0, 1.9, 0], 0.6);
  f.block(spine, [0, 2.6, 0], [3, 2, 2.75], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 5.3, 0], [4, 4, 3.75], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 7.6, 1.5], [0, 3.7, 2.9], [3.25, 1], C.white, 'PROW');
  f.block(chest, [0, 5.7, 3.0], [0.75, 1.75, 0.5], SHAPE.OCTA, C.glow, 'VENT', [-18, 0, 0]);
  f.plate(chest, 4, EQUIP.SHIELD, 1);
  const pack = f.block(chest, [0, 5.4, -2.6], [3.5, 3.25, 1.75], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 1.6);
  f.plate(pack, 3, EQUIP.TANK, 1.2);
  both((s, at) => {
    const breast = f.block(chest, at(2.3, 5.8, 0.2), [2.25, 2.5, 3], SHAPE.BEVEL, C.dark, 'BREAST');
    f.blade(breast, at(1.0, 7.0, 1.9), at(3.0, 4.4, 1.9), [1.5, 0.75], C.red, 'LAPEL');
    f.blade(chest, at(0.9, 7.3, 1.2), at(3.0, 9.6, -2.0), [0.75, 1.75], C.white, 'COLLAR');
    // Two spires, because from the ground it is a cathedral.
    const spire = f.span(pack, at(1.6, 5.0, -2.8), at(2.2, 9.6, -3.6), [1.5, 1.5], SHAPE.HEX, C.dark, 'SPIRE');
    f.blade(spire, at(2.2, 7.8, -3.5), at(2.6, 11.6, -4.1), [0.75, 1.5], C.white, 'STEEPLE');
    f.plate(spire, 5, EQUIP.MISSILE, 1);
  });

  const neck = f.neck(chest, [0, 7.5, 0.9], 0.35);
  const skull = f.block(neck, [0, 8.1, 1.1], [1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 9.1, 0.9], [0, 7.3, 2.1], [1.25, 0.75], C.white, 'MASK');
  f.block(skull, [0, 8.25, 1.85], [1.25, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(neck, at(0.3, 8.5, 1.1), at(1.3, 10.3, 0.1), [0.25, 0.75], C.red, 'CROWN'));

  both((s, at) => {
    const ball = f.block(chest, at(3.7, 6.2, 0), [2, 2, 2], SHAPE.SPHERE, C.dark, 'SHOULDER');
    // A wall on each arm, as high as a STRIDER.
    f.block(ball, at(4.7, 6.4, 0), [1.5, 2.5, 3], SHAPE.BEVEL, C.dark, 'YOKE', [0, 0, s * 14]);
    f.blade(ball, at(4.6, 8.6, 0), at(6.2, 4.7, 0), [2, 4], C.white, 'PAULDRON');
    f.blade(ball, at(5.3, 6.6, 0), at(6.6, 2.8, 0), [0.75, 3], C.white, 'LAMES');
    f.blade(ball, at(5.2, 8.4, 1.6), at(6.4, 5.6, -3.0), [0.5, 1], C.red, 'EDGE');
    const [upper, fore] = f.arm(ball, [at(4.2, 5.7, 0), at(4.8, 2.6, -0.3), at(5.0, -1.2, 0.4)], [0.55, 0.5], T);
    f.span(upper, at(4.25, 5.4, 0), at(4.75, 2.7, -0.28), [1.5, 1.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.span(fore, at(4.8, 2.7, -0.3), at(5.0, -1.0, 0.35), [2, 2.25], SHAPE.HEX, C.white, 'FOREARM');
    f.blade(fore, at(5.8, 4.6, -0.9), at(6.0, -1.4, 0.3), [0.5, 1.5], C.red, 'GAUNTLET');
    const gun = f.span(fore, at(5.0, -0.5, 0.4), at(5.1, -3.4, 0.9), [1.25, 1.25], SHAPE.HEX, C.dark, 'GUN');
    f.plate(gun, 2, s > 0 ? EQUIP.GATLING : EQUIP.SNIPER, 1.3);
    // One hand carries something that ends an argument at arm's length.
    if (s < 0) f.plate(gun, 4, EQUIP.MAGNUM, 0.9);
  });

  both((s, at) => {
    const hip = f.block(pelvis, at(2.0, -1.0, 0), [2, 2, 2], SHAPE.SPHERE, C.dark, 'HIP');
    f.blade(hip, at(2.6, 1.4, 0.2), at(3.8, -4.4, -0.2), [0.75, 2.75], C.white, 'SKIRT');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(2.1, -1.3, 0), at(2.5, -4.8, 0.6), at(2.65, -8.7, -0.2), at(2.65, -10, -0.2)], [0.5, 0.48, 0.42], T,
    );
    f.span(thigh, at(2.13, -1.6, 0.05), at(2.48, -4.7, 0.57), [2, 2], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, at(2.5, -3.4, 1.9), at(2.55, -6.6, 1.2), [1.5, 1], C.red, 'KNEE');
    f.block(shin, at(2.6, -6.9, 0.25), [2, 3.75, 2.25], SHAPE.BEVEL, C.white, 'GREAVE', [11, 0, 0]);
    f.foot(ankle, at(2.65, -10.0, 0.6), [2, 1.5, 4], C.white);
    f.blade(ankle, at(2.65, -9.4, -0.6), at(2.65, -9.4, -3.2), [0.75, 0.75], C.dark, 'HEEL');
  });
  return f.a;
}

/** LEVIATHAN: a warship that got up on eight legs. */
export function presetLeviathan() {
  const f = new Frame('LEVIATHAN');
  const T = TEMPER.siege;
  const body = f.hull([4, 2.75, 4], SHAPE.BEVEL, C.dark, 'BODY');
  const bow = f.block(body, [0, 0, 3.6], [3.5, 2.5, 3.75], SHAPE.BEVEL, C.dark, 'BOW');
  const stern = f.block(body, [0, 0.1, -3.6], [3.5, 2.5, 3.75], SHAPE.BEVEL, C.dark, 'STERN');
  f.blade(bow, [0, 0.6, 9.4], [0, 1.6, 1.4], [3.25, 0.75], C.teal, 'FORECASTLE', [0, 1, 0]);
  f.blade(body, [0, 1.4, 3.2], [0, 2.4, -4.6], [3.25, 0.75], C.teal, 'DECK', [0, 1, 0]);
  f.blade(bow, [0, -0.3, 8.6], [0, -1.7, 1.0], [1.25, 1], C.white, 'RAM', [0, 1, 0]);
  both((s, at) => {
    f.blade(bow, at(1.4, 0.2, 7.6), at(2.3, 0.7, 0.4), [0.25, 1.75], C.white, 'BULWARK', at(1, 0.8, 0));
    f.blade(stern, at(1.4, 0.5, 0.2), at(2.2, 1.6, -7.2), [0.25, 1.75], C.teal, 'QUARTER', at(1, 0.8, 0));
    const pod = f.span(stern, at(1.2, 0.2, -4.6), at(1.3, 0.2, -6.4), [1.25, 1.25], SHAPE.HEX, C.steel, 'NOZZLE');
    f.blade(pod, at(1.4, 0.8, -4.2), at(2.4, 3.8, -8.0), [0.25, 1.5], C.white, 'RUDDER');
  });
  f.block(bow, [0, 0.35, 5.5], [2, 0.5, 0.5], SHAPE.OCTA, C.glow, 'EYES');
  // Three sails, the tallest amidships.
  for (const [z, h, c] of [[1.4, 2.4, C.white], [-0.9, 3.6, C.teal], [-3.2, 2.8, C.white]]) {
    f.blade(body, [0, 1.3, z + 0.5], [0, 1.6 + h, z - 1.7], [0.25, 2], c, 'SAIL');
  }
  const bridge = f.neck(bow, [0, 1.5, 3.0], 0.4);
  const turret = f.block(bridge, [0, 2.2, 3.1], [1.75, 1, 2], SHAPE.BEVEL, C.dark, 'BRIDGE');
  const barrel = f.span(bridge, [0, 2.2, 3.6], [0, 2.2, 6.4], [0.75, 0.75], SHAPE.HEX, C.steel, 'BARREL', [0, 1, 0]);
  f.blade(bridge, [0, 2.7, 4.6], [0, 3.1, 1.4], [1.5, 0.5], C.teal, 'HOOD', [0, 1, 0]);
  f.plate(barrel, 2, EQUIP.BEAM, 0.9);
  f.plate(turret, 5, EQUIP.LASER, 0.8);
  f.plate(bow, 4, EQUIP.SPREAD, 1);
  // Nothing about this machine is restrained, and its rack should not be
  // either.
  f.plate(bow, 3, EQUIP.GRENADE, 0.8);
  f.plate(stern, 2, EQUIP.MISSILE, 1.2);
  f.plate(stern, 5, EQUIP.BOOST, 1.4);
  f.plate(body, 3, EQUIP.TANK, 1);

  [4.3, 1.5, -1.5, -4.3].forEach((z, i) => {
    const out = [1.9, 0.6, -0.6, -1.9][i];
    const host = i === 0 ? bow : i === 3 ? stern : body;
    both((s, at) => {
      const hip = f.block(host, at(1.9, -0.2, z), [1.25, 1.25, 1.25], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin] = f.leg(
        hip, [at(2.2, -0.1, z), at(4.6, 2.0, z + out), at(6.4, -6, z + out * 1.7)], [0.48, 0.44], T,
      );
      f.span(thigh, at(2.3, 0, z), at(4.5, 1.9, z + out * 0.95), [0.75, 0.75], SHAPE.HEX, C.dark, 'THIGH');
      f.blade(thigh, at(1.9, 0.2, z), at(5.3, 3.1, z + out * 1.2), [0.5, 1.25], C.teal, 'CUISSE');
      f.blade(shin, at(4.2, 3.9, z + out * 0.85), at(5.5, -2.2, z + out * 1.35), [0.5, 1.25], C.teal, 'GREAVE');
      f.blade(shin, at(4.7, 1.4, z + out), at(6.42, -6.05, z + out * 1.7), [0.5, 0.75], C.white, 'TALON');
    });
  });
  return f.a;
}

/** FORTRESS: it does not walk. It arrives, and then it is there. */
export function presetFortress() {
  const f = new Frame('FORTRESS');
  const keep = f.hull([4, 4, 4], SHAPE.BEVEL, C.black, 'KEEP');
  // A pyramid stood on its point, and nothing at all under the point.
  const base = f.block(keep, [0, -3.6, 0], [4, 3.5, 4], SHAPE.PYRAMID, C.black, 'BASE', [180, 0, 0]);
  f.plate(base, 2, EQUIP.FLOAT, 1.6);
  const roof = f.block(keep, [0, 2.6, 0], [3.25, 1.25, 3.25], SHAPE.FRUSTUM, C.yellow, 'ROOF');
  const mast = f.block(roof, [0, 4.6, 0], [0.75, 3.5, 0.75], SHAPE.OCTA, C.glow, 'MAST');
  f.plate(roof, 2, EQUIP.BEAM, 1.2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    // On the faces: a blade of gold from the roof to below the keel.
    f.blade(keep, [x * 1.7, 3.0, z * 1.7], [x * 2.6, -4.2, z * 2.6], [2, 0.5], C.yellow, 'BUTTRESS', [x, 0, z]);
    f.blade(mast, [x * 0.9, 3.2, z * 0.9], [x * 1.4, 6.4, z * 1.4], [0.5, 0.25], C.yellow, 'CROWN', [x, 0, z]);
  }
  // Four corner batteries, each an obelisk with a head that turns.
  const guns = [EQUIP.GATLING, EQUIP.MISSILE, EQUIP.SNIPER, EQUIP.SPREAD];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    const turn = [0, (a * 180) / Math.PI, 0];
    const bastion = f.block(keep, [x * 4.3, 0.3, z * 4.3], [2, 3.5, 2], SHAPE.BEVEL, C.black, 'BASTION', turn);
    f.block(bastion, [x * 4.3, -2.6, z * 4.3], [1.75, 2.5, 1.75], SHAPE.PYRAMID, C.yellow, 'SPUR', [180, turn[1], 0]);
    f.blade(bastion, [x * 4.9, 2.6, z * 4.9], [x * 5.7, -2.4, z * 5.7], [1.75, 0.25], C.yellow, 'FACING', [x, 0, z]);
    f.span(keep, [x * 2.2, -0.2, z * 2.2], [x * 3.8, 0, z * 3.8], [0.75, 0.75], SHAPE.HEX, C.steel, 'BRIDGE');
    const neck = f.neck(bastion, [x * 4.3, 2.3, z * 4.3], 0.35);
    const cap = f.block(neck, [x * 4.3, 2.9, z * 4.3], [1.5, 0.75, 1.75], SHAPE.BEVEL, C.black, 'CUPOLA');
    f.blade(neck, [x * 4.3, 3.3, z * 4.3 + 1.4], [x * 4.3, 3.6, z * 4.3 - 1.4], [1.25, 0.25], C.yellow, 'HOOD', [0, 1, 0]);
    f.plate(cap, 4, guns[i], 0.9);
    f.plate(bastion, 3, EQUIP.BOOST, 0.7);
  }
  both((s, at) => f.plate(f.block(
    keep, at(1.1, -1.2, -2.2), [1.25, 1.25, 1.25], SHAPE.HEX, C.steel, 'THRUSTER', [90, 0, 0],
  ), 3, EQUIP.BOOST, 0.9));
  return f.a;
}

export function starterParts() {
  const out = [];
  const take = (assembly, label, name) => {
    let found = null;
    assembly.walk((p) => { if (!found && p.label === label) found = p; });
    const doc = found ? assembly.extract(found.id) : null;
    if (doc) out.push({ name, json: doc.toJSON() });
  };
  const biped = presetBiped();
  take(biped, 'SHOULDER', t('腕 ARM'));
  take(biped, 'HIP', t('脚 LEG'));
  take(biped, 'HEAD', t('頭 HEAD'));
  take(biped, 'CHEST', t('上半身 UPPER BODY'));
  return out;
}

// ============================================================
//  The catalogue.
// ============================================================

/**
 * Everything the game ships, with the one thing about each that the editor
 * and the run both need: how big it is.
 *
 * `size` is a class, not a measurement — the real height comes off the built
 * machine. It is here so a run can escalate by scale rather than only by
 * numbers, and so the preset menu can be read in an order that means
 * something.
 *
 * `blurb` says what the machine is FOR. Weapons carry a line of prose,
 * arenas carry one, bones carry one, difficulties carry one — the machines,
 * which are the thing this entire game is about choosing between, carried
 * none, so a player looking at twenty silhouettes had to fly each of them to
 * find out which one answered the question they had. One line, about the
 * job rather than the parts: the picture already covers the parts.
 */
export const PRESET_LIST = [
  {
    id: 'gnat', label: 'GNAT', size: 'tiny', build: presetGnat,
    blurb: '最小。銃1つと推進だけ。当てられなければ勝てる',
  },
  {
    id: 'mite', label: 'MITE', size: 'tiny', build: presetMite,
    blurb: '二脚の斥候。軽く、素直に歩く',
  },
  {
    id: 'spark', label: 'SPARK', size: 'tiny', build: presetSpark,
    blurb: '球体の周りをビットが回る。脚は無い',
  },
  {
    id: 'tick', label: 'TICK', size: 'tiny', build: presetTick,
    blurb: 'ブレードだけ。近づけなければ何もできない',
  },

  {
    id: 'quill', label: 'QUILL', size: 'tiny', build: presetQuill,
    blurb: 'コアが小さい。同じ重さで最も脆く、最も身軽',
  },
  {
    id: 'hopper', label: 'POGO', size: 'small', build: presetHopper,
    blurb: '一本脚で跳ねる。着地の勢いがそのまま次の跳躍になる',
  },
  {
    id: 'dart', label: 'DART', size: 'small', build: presetDart,
    blurb: '翼のある高速機。地上に降りない',
  },
  {
    id: 'scarab', label: 'SCARAB', size: 'small', build: presetScarab,
    blurb: '四脚で低く構える。転びにくい',
  },
  {
    id: 'pip', label: 'PIP', size: 'small', build: presetPip,
    blurb: '動かない砲台。射線を通せる場所を選ぶ機体',
  },

  {
    id: 'vesper', label: 'VESPER', size: 'medium', build: presetVesper,
    blurb: '足を着けない細身の高機動機。斬って撃てる。迷ったらこれ',
  },
  {
    id: 'biped', label: 'STRIDER', size: 'medium', build: presetBiped,
    blurb: '標準的な二脚。歩いて撃ち合う',
  },
  {
    id: 'multileg', label: 'CRAWLER', size: 'medium', build: presetMultileg,
    blurb: '四脚の中型。安定と速さの中間',
  },
  {
    id: 'bits', label: 'FUNNEL', size: 'medium', build: presetBits,
    blurb: '浮遊ビットが自分で撃つ。本体は逃げに徹する',
  },
  {
    id: 'lance', label: 'LANCE', size: 'medium', build: presetLance,
    blurb: '突撃用の二脚。前に出るためだけの形',
  },
  {
    id: 'turtle', label: 'TURTLE', size: 'medium', build: presetTurtle,
    blurb: '厚い甲羅の四脚。削られながら前に出る',
  },

  {
    id: 'titan', label: 'TITAN', size: 'large', build: presetTitan,
    blurb: '重二脚。踏み出しは遅いが、当たれば終わる',
  },
  {
    id: 'spider', label: 'SPIDER', size: 'large', build: presetSpider,
    blurb: '六脚。足場を選ばず、どこでも立てる',
  },
  {
    id: 'hauler', label: 'HAULER', size: 'large', build: presetHauler,
    blurb: '大型の浮遊機。積載を火力に置き換えた形',
  },
  {
    id: 'wyvern', label: 'WYVERN', size: 'large', build: presetWyvern,
    blurb: '飛行大型機。真上から撃つ',
  },
  {
    id: 'anvil', label: 'ANVIL', size: 'large', build: presetAnvil,
    blurb: 'ほぼコアだけの二脚。同じ重さで最も硬い',
  },
  {
    id: 'myriapod', label: 'MYRIAPOD', size: 'large', build: presetMyriapod,
    blurb: '八脚の長胴。作れる上限に近い一機',
  },

  {
    id: 'colossus', label: 'COLOSSUS', size: 'huge', build: presetColossus,
    blurb: '最重量の二脚。近づかれるまでは無敵',
  },
  {
    id: 'leviathan', label: 'LEVIATHAN', size: 'huge', build: presetLeviathan,
    blurb: '八脚の巨体。歩く要塞',
  },
  {
    id: 'fortress', label: 'FORTRESS', size: 'huge', build: presetFortress,
    blurb: '不動の要塞。四隅の砲塔で全周を撃つ',
  },
];

/** The size classes, smallest first. */
export const SIZE_CLASSES = ['tiny', 'small', 'medium', 'large', 'huge'];

/** Which machines are in a class. */
export function presetsOfSize(size) {
  return PRESET_LIST.filter((p) => p.size === size).map((p) => p.id);
}

/**
 * Keyed by id, the shape everything already asks for.
 *
 * `core` is not a machine — it is the empty starting point the editor
 * offers, and it belongs in this list because that is where somebody looks
 * for it.
 */
export const PRESETS = Object.fromEntries([
  ...PRESET_LIST.map((p) => [p.id, { label: p.label, size: p.size, build: p.build }]),
  ['core', { label: 'コアのみ', size: 'tiny', build: () => Assembly.createDefault() }],
]);
