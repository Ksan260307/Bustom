import * as THREE from 'three';
import { Assembly, boneAnchor } from './Assembly.js';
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
//  So: twenty, across five size classes from a two-metre drone to a
//  thirty-metre siege frame. A run climbs them; the editor offers them all
//  as starting points.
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

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/** A bone chained off another's tip, bent by `deg`. */
function bent(bone, deg) {
  _q.setFromAxisAngle(_v.set(1, 0, 0), (deg * Math.PI) / 180);
  return { pos: boneAnchor(bone.length), rot: _q.toArray() };
}

/** Degrees about each axis, for a part set at an angle rather than on a face. */
const tilt = (x, y, z) => new THREE.Quaternion()
  .setFromEuler(new THREE.Euler(...[x, y, z].map((d) => (d * Math.PI) / 180))).toArray();

/**
 * Dark underneath, armour on top.
 *
 * A limb was one colour from hip to toe, and that colour was usually
 * gunmetal, so at any distance a leg was a dark stick. What is structure is
 * dark now and what is plate carries the paint, or silver where a machine
 * was built in greys: the joints read as joints because something ends there.
 */
const UNDER = 1;
const trimOf = (color) => (color <= 2 ? 0 : color);

/** Turned about the vertical, for anything arranged in a ring. */
const spun = (ang) => new THREE.Quaternion().setFromAxisAngle(UP, -ang).toArray();

/**
 * A pair of legs, mirrored, with the joints the walk model wants.
 *
 * Every walking machine here is built from this rather than from its own
 * copy of the same twelve lines: what makes CRAWLER different from TITAN is
 * how many, how long and how thick — not a different idea about knees.
 *
 * @param {Assembly} a
 * @param {string} hipId   what the legs hang off
 * @param {object} o
 * @param {number[]} o.faces which faces of the host to hang them from
 * @param {number} o.length  thigh length; the shin follows from it
 * @param {string} o.gauge
 * @param {number} o.thigh   how wide the thigh block is
 * @param {number[]} o.foot
 * @param {number} [o.bend]  how far the knee is set back
 * @param {number} [o.gain]
 */
function legs(a, hipId, {
  faces = [0, 1], length = 1.6, gauge = 'mid', thigh = 0.65, foot = [0.75, 0.35, 1.25],
  bend = -14, gain = null, color = 1, hipSize = null, segments = 2,
  temper = TEMPER.soldier,
}) {
  const swing = gain ?? temper.hip;
  const trim = trimOf(color);
  const out = [];
  for (const face of faces) {
    const hip = a.addBlockOnFace(hipId, face, 2, {
      size: hipSize ?? [thigh * 0.4, thigh * 0.8, thigh * 0.8], shape: SHAPE.SPHERE, label: 'HIP',
    });
    const upper = a.addBoneOnFace(hip.id, 3, BONE.LEG, {
      length, gauge, gain: swing, chain: temper.chain,
    });
    a.addBlockOnBone(upper.id, length * 0.45, UNDER, {
      size: [thigh, length * 0.94, thigh * 1.08], shape: SHAPE.HEX, label: 'THIGH',
    });
    let last = upper;
    for (let i = 1; i < segments; i++) {
      const seg = a.addBone(last.id, bent(last, bend), BONE.LEG, {
        length: length * 0.88,
        gauge,
        gain: swing * 0.9,
        // Trailing the thigh by the machine's own temperament, rather than
        // by one number every machine shared.
        lag: temper.lag * i,
        chain: temper.chain,
      });
      // Pointed, and proud of the leg: the one place a knee is seen from.
      //
      // Not much bigger than the ball it replaced, and the shin a full one.
      // What a machine can push with comes from the outside of its blocks and
      // what it weighs from the inside, so big hollow shapes are speed nobody
      // chose: drawn half as large again the biped ran at 23.9 metres a
      // second instead of 21.0, which is faster than its legs can step.
      a.addBlockOnBone(seg.id, 0, trim, {
        size: [thigh * 0.75, thigh * 1.2, thigh * 0.85], shape: SHAPE.OCTA, label: 'KNEE',
      });
      a.addBlockOnBone(seg.id, length * 0.44, trim, {
        size: [thigh * 0.85, length * 0.84, thigh * 0.92], shape: SHAPE.HEX, label: 'SHIN',
      });
      last = seg;
    }
    // Forward is -Z down here: a bone hung off a downward face carries its
    // frame over with it. Every foot in the game was on backwards. And over
    // again, so the flat side of the wedge is the sole and the point the toe.
    //
    // And level. Set square to a shin that leans, it stood on its heel with
    // its toe in the air, which took nine centimetres off the biped's leg:
    // enough that its longest stride no longer covered the ground at its own
    // cruising speed, and it slid. The drop puts the sole back where it was.
    const lean = -bend * (segments - 1) * (Math.PI / 180);
    const fore = foot[2] * 0.2;
    const drop = foot[2] * 0.68 * Math.sin(lean);
    const pad = a.addBlock(last.id, {
      pos: [
        0,
        last.length * 0.92 + drop * Math.cos(lean) + fore * Math.sin(lean),
        drop * Math.sin(lean) - fore * Math.cos(lean),
      ],
      rot: tilt((lean * 180) / Math.PI, 0, 180),
    }, trim, {
      size: foot, shape: SHAPE.WEDGE, label: 'FOOT',
    });
    out.push({ hip, foot: pad });
  }
  return out;
}

/**
 * A pair of arms, mirrored, ending in a hand you can hang a gun on.
 *
 * @returns {{hand: object}[]}
 */
function arms(a, hostId, {
  faces = [0, 1], length = 1.05, gauge = 'mid', thick = 0.5, color = 1,
  pauldron = [0.65, 0.8, 1.15], segments = 2, temper = TEMPER.soldier,
}) {
  const out = [];
  const trim = trimOf(color);
  for (const face of faces) {
    const shoulder = a.addBlockOnFace(hostId, face, trim, {
      size: pauldron, shape: SHAPE.PRISM, label: 'PAULDRON',
    });
    // The SHOULDER is the joint that gives; everything past it swings with
    // the arm. Its gain is the machine's own, not a flat 0.4 — that figure
    // was halving the swing on every machine in the game, and once the
    // shoulder started using all three of its axes it was halving those too.
    let last = a.addBoneOnFace(shoulder.id, 3, BONE.ARM, {
      length, gauge, gain: temper.arm, chain: temper.chain,
    });
    a.addBlockOnBone(last.id, length * 0.45, UNDER, {
      size: [thick, length * 0.95, thick], shape: SHAPE.HEX, label: 'UPPER ARM',
    });
    for (let i = 1; i < segments; i++) {
      const seg = a.addBone(last.id, bent(last, 12), BONE.ARM, {
        length: length * 0.9,
        gauge: 'thin',
        gain: 1,
        lag: temper.lag * 1.3 * i,
        chain: temper.chain,
      });
      a.addBlockOnBone(seg.id, length * 0.42, trim, {
        size: [thick * 0.9, length * 0.86, thick * 0.9], shape: SHAPE.FRUSTUM, label: 'FOREARM',
      });
      last = seg;
    }
    const hand = a.addBlockOnBone(last.id, 1, UNDER, {
      size: [thick, thick, thick * 1.1], shape: SHAPE.BEVEL, label: 'HAND',
    });
    out.push({ hand, shoulder });
  }
  return out;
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
 * A hull that wraps the core, so no bare silver shows anywhere.
 *
 * The shape is checked here rather than left to a test, because "which
 * shapes can cover a box" is a fact about the shapes and belongs next to
 * the code that relies on it.
 */
function hull(a, core, size, shape = SHAPE.BEVEL, color = 1, label = 'HULL') {
  if (!FILLS_ITS_BOX.has(shape)) {
    throw new Error(
      `${label}: ${shape} tapers, so it cannot cover the core. `
      + 'Wrap the core in a box-filling shape and put the taper on top of it.',
    );
  }
  return a.addBlock(core.id, { pos: [0, 0, 0] }, color, { size, shape, label });
}

/** Thrusters arranged round the back of something. */
function thrusters(a, hostId, count, radius, size, y = 0) {
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const pod = a.addBlock(hostId, {
      pos: [Math.cos(ang) * radius, y + Math.sin(ang) * radius * 0.4, -radius * 0.6],
      rot: spun(ang),
    }, 2, { size: [size, size, size * 1.3], shape: SHAPE.CYLINDER, label: 'THRUSTER' });
    a.addEquipOnFace(pod.id, 5, EQUIP.BOOST, { size: size * 0.8 });
  }
}

/** Free-floating bits on a ring, the way FUNNEL carries them. */
function bits(a, core, { count = 6, radius = 1.9, size = [0.5, 0.3, 0.9], weapon = EQUIP.SHOT }) {
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const bit = a.addBlock(core.id, {
      pos: [Math.cos(ang) * radius, 0.35 + Math.sin(ang * 2) * radius * 0.16, Math.sin(ang) * radius],
      rot: spun(ang),
    }, 15, { size, shape: SHAPE.PRISM, label: 'BIT' });
    if (i % 2 === 0) {
      a.addEquipOnFace(bit.id, 2, EQUIP.ROLLING, {
        size: size[0] * 0.8, spin: { dir: i % 4 === 0 ? 1 : -1, rpm: 90 },
      });
    } else {
      a.addEquipOnFace(bit.id, 2, weapon, { size: size[0] * 0.8 });
    }
  }
}

// ============================================================
//  TINY — two to three metres. A person could pick one up.
// ============================================================

/** GNAT: a flying eye with one gun. The smallest thing that fights. */
export function presetGnat() {
  const a = new Assembly('GNAT');
  const core = a.addCore();
  // A bevelled box, not an octahedron. A tapering shape has to be far
  // bigger than the core before its faces clear the core's corners, and at
  // this size that would stop it being the smallest machine in the game.
  const pod = hull(a, core, [1.3, 1.2, 1.4], SHAPE.BEVEL, 9, 'POD');
  const lens = a.addBlockOnFace(pod.id, 4, 15, { size: [0.5, 0.35, 0.18], shape: SHAPE.DISH });
  // One gun, and that is the whole machine. GNAT carries the least of
  // anything in the game and is the only preset for which "and nothing
  // else" is the point rather than an omission.
  a.addEquipOnFace(lens.id, 4, EQUIP.SHOT, { size: 0.3 });
  a.addEquipOnFace(pod.id, 5, EQUIP.BOOST, { size: 0.45 });
  a.addEquipOnFace(pod.id, 2, EQUIP.FLOAT, { size: 0.4 });
  for (const face of [0, 1]) {
    const fin = a.addBlockOnFace(pod.id, face, 2, {
      size: [0.22, 0.5, 0.75], shape: SHAPE.WEDGE, label: 'FIN',
    });
    a.addEquipOnFace(fin.id, 5, EQUIP.BOOST, { size: 0.28 });
  }
  return a;
}

/** MITE: two legs, no arms, and a gun where its head should be. */
export function presetMite() {
  const a = new Assembly('MITE');
  const core = a.addCore();
  const body = hull(a, core, [1.25, 1.2, 1.3], SHAPE.BEVEL, 1, 'BODY');
  const cap = a.addBlockOnFace(body.id, 2, 15, { size: [0.55, 0.3, 0.55], shape: SHAPE.DOME });
  // A scout carries a gun and an answer, not a gun and nothing.
  a.addEquipOnFace(cap.id, 4, EQUIP.SHOT, { size: 0.35 });
  a.addEquipOnFace(cap.id, 2, EQUIP.LASER, { size: 0.3 });
  legs(a, body.id, {
    temper: TEMPER.crawler,
    length: 0.85, gauge: 'thin', thigh: 0.34, foot: [0.42, 0.2, 0.66], gain: 1.2,
  });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.4 });
  return a;
}

/** SPARK: three bits round a marble. No body to speak of. */
export function presetSpark() {
  const a = new Assembly('SPARK');
  const core = a.addCore();
  // Big enough to swallow the core whole. A sphere's surface pulls away from
  // the corners of the box inside it, so it has to be wider than the core in
  // every direction before the corners are covered — 1.2 against a 1m core
  // left twenty of the twenty-six test points in the open.
  const shell = hull(a, core, [1.8, 1.75, 1.8], SHAPE.SPHERE, 9, 'SHELL');
  a.addEquipOnFace(shell.id, 2, EQUIP.FLOAT, { size: 0.45 });
  a.addEquipOnFace(shell.id, 5, EQUIP.BOOST, { size: 0.5 });
  // Not the gun GNAT has. Two machines this small carrying one identical
  // weapon between them are one machine painted twice, and GNAT is the one
  // whose character is carrying nothing — so the difference is SPARK's.
  bits(a, core, {
    count: 3, radius: 1.15, size: [0.34, 0.22, 0.6], weapon: EQUIP.LASER,
  });
  return a;
}

/** TICK: all blade, and it has to reach you to be worth anything. */
export function presetTick() {
  const a = new Assembly('TICK');
  const core = a.addCore();
  // A wedge cuts a whole corner off, so it can never cover a box on its own.
  // The wedge goes on the FRONT of a hull that does.
  const body = hull(a, core, [1.2, 1.15, 1.25], SHAPE.BEVEL, 5, 'BODY');
  const prow = a.addBlockOnFace(body.id, 4, 5, {
    size: [1.0, 0.9, 0.9], shape: SHAPE.WEDGE, label: 'PROW',
  });
  // Both of them. TICK's entire argument is that it got close.
  a.addEquipOnFace(prow.id, 4, EQUIP.BLADE, { size: 0.5 });
  a.addEquipOnFace(prow.id, 0, EQUIP.BLADE, { size: 0.4 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.55 });
  legs(a, body.id, {
    temper: TEMPER.scout,
    length: 0.7, gauge: 'thin', thigh: 0.3, foot: [0.34, 0.18, 0.5], gain: 1.4, color: 5,
  });
  return a;
}

// ============================================================
//  SMALL — four to six metres. Head height on a STRIDER.
// ============================================================

/** POGO: one leg and a lot of nerve. */
export function presetHopper() {
  const a = new Assembly('POGO');
  const core = a.addCore();
  const pod = hull(a, core, [1.5, 1.4, 1.6], SHAPE.BEVEL, 1, 'POD');
  const cap = a.addBlockOnFace(pod.id, 2, 2, { size: [1.1, 0.4, 1.2], shape: SHAPE.DOME });

  // Two bits, circling the cap. The plate draws a line at 1.5m level with
  // the top of the cap and the bits sit ON it — hanging them in mid-air is
  // a good deal less convincing for something with no visible support.
  const RING = 1.5;
  a.addEquipOnFace(cap.id, 2, EQUIP.CIRCLE, {
    size: 0.6, ringRadius: RING, spin: { dir: 1, rpm: 40 },
  });
  for (const side of [-1, 1]) {
    const bit = a.addBlock(pod.id, { pos: [side * RING, 1.1, 0] }, 15, {
      size: [0.4, 0.4, 0.8], shape: SHAPE.PRISM, label: 'BIT',
    });
    a.addEquipOnFace(bit.id, 4, EQUIP.BEAM, { size: 0.4 });
  }

  const eye = a.addBoneOnFace(pod.id, 4, BONE.FACE, { length: 0.6, gauge: 'thin' });
  const lens = a.addBlockOnBone(eye.id, 0.4, 1, { size: [0.9, 0.6, 0.6], shape: SHAPE.DOME });
  a.addBlockOnFace(lens.id, 4, 15, { size: [0.6, 0.3, 0.15], shape: SHAPE.DISH });
  // Not the gun GNAT has. Two machines this small carrying one identical
  // weapon between them are one machine painted twice, and GNAT is the one
  // whose character is carrying nothing — so the difference is SPARK's.
  a.addEquipOnFace(lens.id, 2, EQUIP.LASER, { size: 0.5 });
  a.addEquipOnFace(lens.id, 0, EQUIP.SHOT, { size: 0.32 });

  for (const face of [0, 1]) {
    const fin = a.addBlock(pod.id, {
      pos: [(face === 0 ? -1 : 1) * 0.7, 0.1, -0.75],
    }, 2, { size: [0.3, 0.9, 0.8], shape: SHAPE.WEDGE });
    a.addEquipOnFace(fin.id, 5, EQUIP.BOOST, { size: 0.45 });
  }
  arms(a, pod.id, {
    temper: TEMPER.scout,
    length: 0.9, gauge: 'thin', thick: 0.35, pauldron: [0.4, 0.5, 0.6], segments: 1,
  }).forEach(({ hand }) => a.addEquipOnFace(hand.id, 4, EQUIP.BLADE, { size: 0.4 }));

  // One leg, folded, with a dish for a foot: it lands rather than walks.
  const leg = a.addBoneOnFace(pod.id, 3, BONE.LEG, { length: 1.3, gauge: 'mid', gain: 1.1 });
  a.addBlockOnBone(leg.id, 0.65, 2, { size: [0.5, 1.2, 0.5], shape: SHAPE.CAPSULE });
  const shank = a.addBone(leg.id, bent(leg, -16), BONE.LEG, {
    length: 1, gauge: 'thin', gain: 1, lag: 0.06,
  });
  a.addBlockOnBone(shank.id, 0, 9, { size: [0.45, 0.45, 0.45], shape: SHAPE.SPHERE });
  const pad = a.addBlockOnBone(shank.id, 1, 2, { size: [1.3, 0.35, 1.3], shape: SHAPE.DISH });
  a.addEquipOnFace(pad.id, 3, EQUIP.MISSILE, { size: 0.45 });
  return a;
}

/** DART: a flyer built round its thrusters. Fast, thin, and made of glass. */
export function presetDart() {
  const a = new Assembly('DART');
  const core = a.addCore();
  const fuselage = hull(a, core, [1.25, 1.2, 2.6], SHAPE.HEX, 9, 'FUSELAGE');
  const nose = a.addBlockOnFace(fuselage.id, 4, 15, {
    size: [1.0, 0.9, 1.4], shape: SHAPE.CONE, label: 'NOSE',
  });
  a.addEquipOnFace(nose.id, 4, EQUIP.BEAM, { size: 0.45 });
  for (const face of [0, 1]) {
    const wing = a.addBlockOnFace(fuselage.id, face, 2, {
      size: [1.5, 0.18, 1.1], shape: SHAPE.WEDGE, label: 'WING',
    });
    a.addEquipOnFace(wing.id, 5, EQUIP.BOOST, { size: 0.4 });
    a.addEquipOnFace(wing.id, 3, EQUIP.MISSILE, { size: 0.35 });
  }
  a.addEquipOnFace(fuselage.id, 2, EQUIP.FLOAT, { size: 0.55 });
  a.addEquipOnFace(fuselage.id, 5, EQUIP.BOOST, { size: 0.7 });
  return a;
}

/** SCARAB: four short legs under a shell. Low, and hard to knock over. */
export function presetScarab() {
  const a = new Assembly('SCARAB');
  const core = a.addCore();
  const body = hull(a, core, [1.4, 1.15, 1.5], SHAPE.BEVEL, 2, 'BODY');
  const shell = a.addBlockOnFace(body.id, 2, 2, {
    size: [2.0, 0.8, 2.3], shape: SHAPE.DOME, label: 'SHELL',
  });
  const turret = a.addBlockOnFace(shell.id, 2, 1, {
    size: [0.9, 0.55, 1.0], shape: SHAPE.HEX, label: 'TURRET',
  });
  a.addEquipOnFace(turret.id, 4, EQUIP.GATLING, { size: 0.5 });
  // Low and wide: a spread gun is the shape of how it fights.
  a.addEquipOnFace(turret.id, 2, EQUIP.SPREAD, { size: 0.45 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.5 });
  for (const z of [0.7, -0.7]) {
    const rail = a.addBlock(body.id, { pos: [0, -0.4, z] }, 2, {
      size: [1.9, 0.3, 0.4], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.crawler,
      length: 0.8, gauge: 'thin', thigh: 0.32, foot: [0.4, 0.2, 0.6], gain: 1.1, color: 2,
    });
  }
  return a;
}

/** PIP: a gun on a skirt. It does not walk; it holds ground. */
export function presetPip() {
  const a = new Assembly('PIP');
  const core = a.addCore();
  const body = hull(a, core, [1.3, 1.25, 1.35], SHAPE.BEVEL, 2, 'BODY');
  const skirt = a.addBlockOnFace(body.id, 3, 2, {
    size: [2.1, 0.8, 2.1], shape: SHAPE.FRUSTUM, label: 'SKIRT',
  });
  const ring = a.addBlockOnFace(body.id, 2, 1, {
    size: [1.3, 0.4, 1.3], shape: SHAPE.CYLINDER, label: 'RING',
  });
  const mantlet = a.addBlockOnFace(ring.id, 2, 1, {
    size: [1.1, 0.7, 1.4], shape: SHAPE.BEVEL, label: 'MANTLET',
  });
  a.addEquipOnFace(mantlet.id, 4, EQUIP.SNIPER, { size: 0.55 });
  a.addEquipOnFace(mantlet.id, 2, EQUIP.MISSILE, { size: 0.4 });
  // It cannot leave, so it needs something for whatever reaches it.
  a.addEquipOnFace(mantlet.id, 0, EQUIP.SPREAD, { size: 0.4 });
  a.addEquipOnFace(skirt.id, 3, EQUIP.FLOAT, { size: 0.6 });
  a.addEquipOnFace(skirt.id, 5, EQUIP.BOOST, { size: 0.5 });
  return a;
}

// ============================================================
//  MEDIUM — eight to twelve metres. The default scale.
// ============================================================

/** STRIDER: the two-legged one, and the shape most people picture. */
export function presetBiped() {
  const a = new Assembly('STRIDER');
  const core = a.addCore();

  // The waist twists against the pelvis, which is most of what makes a walk
  // read as a walk. It carries the chest rather than sitting under the legs:
  // a bone on a downward face flips its frame, and everything under it would
  // then have to be built upside down.
  const spine = a.addBoneOnFace(core.id, 2, BONE.CUSTOM, {
    length: 0.4, gauge: 'thick', limit: 30,
    custom: { axis: 'y', wave: 'sine', amp: 16, freq: 1, phase: 0, offset: 0, source: 'stride' },
  });
  const chest = a.addBlockOnBone(spine.id, 0.5, 1, {
    size: [2, 1.25, 1.3], shape: SHAPE.BEVEL, label: 'CHEST',
  });
  const prow = a.addBlock(chest.id, { pos: [0, 0.1, 0.62], rot: tilt(-12, 0, 0) }, 0, {
    size: [1.25, 0.75, 0.75], shape: SHAPE.OCTA, label: 'PROW',
  });
  a.addBlock(prow.id, { pos: [0, 0.1, 0.25], rot: tilt(34, 0, 0) }, 15, {
    size: [0.25, 0.25, 0.25], shape: SHAPE.OCTA, label: 'VENT',
  });

  const belly = a.addBlock(core.id, { pos: [0, -0.15, 0] }, 1, {
    size: [1, 1.1, 1.15], label: 'BELLY',
  });
  const pelvis = a.addBlockOnFace(belly.id, 3, 1, {
    size: [1, 0.6, 1], shape: SHAPE.BEVEL, label: 'PELVIS',
  });

  const neck = a.addBoneOnFace(chest.id, 2, BONE.FACE, { length: 0.4, gauge: 'thin' });
  const skull = a.addBlockOnBone(neck.id, 0.35, 1, {
    size: [0.75, 0.75, 0.75], shape: SHAPE.BEVEL, label: 'HEAD',
  });
  a.addBlock(skull.id, { pos: [0, 0.16, 0.12], rot: tilt(12, 0, 0) }, 0, {
    size: [0.75, 0.75, 1.25], shape: SHAPE.OCTA, label: 'MASK',
  });
  a.addBlock(skull.id, { pos: [0, 0, 0.3] }, 15, {
    size: [0.75, 0.25, 0.25], shape: SHAPE.OCTA, label: 'EYES',
  });

  arms(a, chest.id, { length: 1.05, thick: 0.5, temper: TEMPER.soldier })
    .forEach(({ hand }) => a.addEquipOnFace(hand.id, 4, EQUIP.GATLING, { size: 0.5 }));
  legs(a, pelvis.id, { length: 1.6, thigh: 0.65, foot: [0.75, 0.35, 1.25], temper: TEMPER.soldier });

  a.addEquipOnFace(chest.id, 1, EQUIP.MISSILE, { size: 0.7 });
  // Something for close, and something for far. STRIDER is the machine
  // people learn on, so its rack should show what a rack is for.
  a.addEquipOnFace(chest.id, 0, EQUIP.SHOT, { size: 0.5 });
  a.addEquipOnFace(skull.id, 2, EQUIP.LASER, { size: 0.35 });
  a.addEquipOnFace(chest.id, 5, EQUIP.BOOST, { size: 0.8 });
  return a;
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
  const a = new Assembly('VESPER');
  const core = a.addCore();
  // Smaller than it comes, or the middle of it is a metre across.
  a.setSize(core.id, [0.75, 0.75, 0.75]);
  const waist = hull(a, core, [1, 1, 1], SHAPE.BEVEL, 1, 'WAIST');

  const spine = a.addBoneOnFace(core.id, 2, BONE.CUSTOM, {
    length: 0.75, gauge: 'thick', limit: 24,
    custom: { axis: 'x', wave: 'sine', amp: 3, freq: 0.4, source: 'time' },
  });
  const chest = a.addBlockOnBone(spine.id, 0.95, 1, {
    size: [1.5, 1, 1.25], shape: SHAPE.BEVEL, label: 'CHEST',
  });
  // A prow, not a plate: the light goes off either side of it.
  const prow = a.addBlock(chest.id, { pos: [0, 0.05, 0.5], rot: tilt(-14, 0, 0) }, 3, {
    size: [1.25, 1, 1.25], shape: SHAPE.OCTA, label: 'PROW',
  });
  a.addBlock(prow.id, { pos: [0, 0.16, 0.42], rot: tilt(34, 0, 0) }, 15, {
    size: [0.25, 0.25, 0.25], shape: SHAPE.OCTA, label: 'HEART',
  });
  for (const s of [1, -1]) {
    a.addBlock(chest.id, { pos: [s * 0.52, 0.5, 0.05], rot: tilt(-24, 0, s * -26) }, 3, {
      size: [0.25, 1.25, 0.75], shape: SHAPE.OCTA, label: 'COLLAR',
    });
  }

  const neck = a.addBoneOnFace(chest.id, 2, BONE.FACE, { length: 0.5, gauge: 'thin' });
  const skull = a.addBlockOnBone(neck.id, 0.5, 1, {
    size: [0.5, 0.5, 0.5], shape: SHAPE.BEVEL, label: 'HEAD',
  });
  a.addBlock(skull.id, { pos: [0, 0.06, 0.2], rot: tilt(10, 0, 0) }, 3, {
    size: [0.5, 0.5, 1], shape: SHAPE.OCTA, label: 'MASK',
  });
  a.addBlock(skull.id, { pos: [0, 0.02, 0.27] }, 15, {
    size: [0.5, 0.25, 0.25], shape: SHAPE.OCTA, label: 'EYES',
  });
  for (const s of [1, -1]) {
    a.addBlock(skull.id, { pos: [s * 0.27, 0.36, -0.34], rot: tilt(-56, s * -12, 0) }, 3, {
      size: [0.25, 1.5, 0.25], shape: SHAPE.OCTA, label: 'HORN',
    });
  }

  for (const s of [1, -1]) {
    const face = s > 0 ? 0 : 1;
    const shoulder = a.addBlockOnFace(chest.id, face, 1, {
      size: [0.5, 0.5, 0.5], shape: SHAPE.SPHERE, label: 'SHOULDER',
    });
    a.addBlock(shoulder.id, { pos: [s * 0.3, 0.2, -0.05], rot: tilt(-8, 0, s * -32) }, 3, {
      size: [0.75, 1.75, 1], shape: SHAPE.OCTA, label: 'PAULDRON',
    });
    const upper = a.addBoneOnFace(shoulder.id, 3, BONE.ARM, {
      length: 1, gauge: 'mid', gain: TEMPER.scout.arm, chain: TEMPER.scout.chain,
    });
    a.addBlockOnBone(upper.id, 0.45, 1, {
      size: [0.25, 0.75, 0.25], shape: SHAPE.CAPSULE, label: 'UPPER ARM',
    });
    const fore = a.addBone(upper.id, bent(upper, 14), BONE.ARM, {
      length: 1, gauge: 'thin', lag: TEMPER.scout.lag, chain: TEMPER.scout.chain,
    });
    a.addBlock(fore.id, { pos: [s * 0.06, 0.42, -0.05] }, 3, {
      size: [0.5, 1.5, 0.75], shape: SHAPE.OCTA, label: 'GAUNTLET',
    });
    const hand = a.addBlockOnBone(fore.id, 1, 1, {
      size: [0.25, 0.5, 0.25], shape: SHAPE.HEX, label: 'HAND',
    });
    // One hand cuts and the other shoots, so which side it leads with is
    // something you can see it decide.
    if (s > 0) {
      const edge = a.addBlock(hand.id, { pos: [0, 1.15, -0.05], rot: tilt(-7, 0, 0) }, 3, {
        size: [0.25, 2.5, 0.5], shape: SHAPE.OCTA, label: 'EDGE',
      });
      a.addEquipOnFace(edge.id, 4, EQUIP.BLADE, { size: 0.5 });
    } else {
      a.addEquipOnFace(hand.id, 4, EQUIP.LASER, { size: 0.5 });
    }
  }

  const pack = a.addBlockOnFace(chest.id, 5, 1, {
    size: [0.75, 0.75, 0.5], shape: SHAPE.BEVEL, label: 'PACK',
  });
  a.addEquipOnFace(pack.id, 5, EQUIP.BOOST, { size: 0.6 });
  a.addEquipOnFace(pack.id, 2, EQUIP.MISSILE, { size: 0.4 });
  for (const s of [1, -1]) {
    for (const [i, up] of [38, 74, 112].entries()) {
      const root = a.addBone(pack.id, {
        pos: [s * 0.3, 0.22 - i * 0.2, -0.12], rot: tilt(-34 + i * 6, 0, s * -up),
      }, BONE.CUSTOM, {
        length: 0.5, gauge: 'thin', limit: 60,
        custom: {
          axis: 'z', wave: 'sine', amp: 5, freq: 0.7, phase: i * 0.13,
          offsetGain: 5 - i, source: 'boost',
        },
      });
      a.addBlockOnBone(root.id, 1.35 - i * 0.12, 3, {
        size: [0.25, 2.25 - i * 0.25, 0.5], shape: SHAPE.OCTA, label: 'FEATHER',
      });
    }
  }

  const pelvis = a.addBlockOnFace(waist.id, 3, 1, {
    size: [0.75, 0.5, 0.75], shape: SHAPE.BEVEL, label: 'PELVIS',
  });
  a.addEquipOnFace(pelvis.id, 3, EQUIP.FLOAT, { size: 0.4 });
  a.addBlock(pelvis.id, { pos: [0, -0.1, 0.42], rot: tilt(-12, 0, 0) }, 3, {
    size: [0.5, 1.25, 0.25], shape: SHAPE.OCTA, label: 'TASSET',
  });
  a.addBlock(pelvis.id, { pos: [0, -0.1, -0.5], rot: tilt(24, 0, 0) }, 3, {
    size: [0.5, 1.75, 0.25], shape: SHAPE.OCTA, label: 'TAIL',
  });
  for (const s of [1, -1]) {
    const hip = a.addBlockOnFace(pelvis.id, s > 0 ? 0 : 1, 1, {
      size: [0.25, 0.5, 0.5], shape: SHAPE.SPHERE, label: 'HIP',
    });
    a.addBlock(hip.id, { pos: [s * 0.2, -0.05, -0.05], rot: tilt(6, 0, s * 14) }, 3, {
      size: [0.25, 1.5, 0.75], shape: SHAPE.OCTA, label: 'SKIRT',
    });
    const thigh = a.addBoneOnFace(hip.id, 3, BONE.LEG, {
      length: 1.5, gauge: 'mid', gain: TEMPER.scout.hip, chain: TEMPER.scout.chain,
    });
    a.addBlockOnBone(thigh.id, 0.7, 1, {
      size: [0.5, 1.25, 0.5], shape: SHAPE.CAPSULE, label: 'THIGH',
    });
    const shin = a.addBone(thigh.id, bent(thigh, -14), BONE.LEG, {
      length: 1.75, gauge: 'thin', gain: TEMPER.scout.hip * 0.9,
      lag: TEMPER.scout.lag, chain: TEMPER.scout.chain,
    });
    a.addBlock(shin.id, { pos: [0, 0, -0.22], rot: tilt(-10, 0, 0) }, 3, {
      size: [0.25, 1, 0.5], shape: SHAPE.OCTA, label: 'KNEE',
    });
    a.addBlockOnBone(shin.id, 1.05, 3, {
      size: [0.5, 2.25, 0.75], shape: SHAPE.OCTA, label: 'GREAVE',
    });
  }
  return a;
}

/** CRAWLER: six legs and a low body. It comes all the way in. */
export function presetMultileg() {
  const a = new Assembly('CRAWLER');
  const core = a.addCore();
  const body = hull(a, core, [2.2, 1.0, 3.0], SHAPE.BEVEL, 2, 'BODY');
  const back = a.addBlockOnFace(body.id, 2, 1, {
    size: [1.5, 0.6, 2.0], shape: SHAPE.DOME, label: 'BACK',
  });
  const head = a.addBlockOnFace(body.id, 4, 1, {
    size: [1.0, 0.7, 0.9], shape: SHAPE.HEX, label: 'HEAD',
  });
  a.addBlockOnFace(head.id, 4, 15, { size: [0.7, 0.2, 0.12], shape: SHAPE.DISH });
  a.addEquipOnFace(head.id, 4, EQUIP.SPREAD, { size: 0.5 });
  a.addEquipOnFace(back.id, 2, EQUIP.MISSILE, { size: 0.5 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.6 });

  // Heavy enough that it gives up flight for armour — the one machine in
  // the set that trades that way, and the reason a GRAVITY plate exists.
  a.addEquipOnFace(back.id, 2, EQUIP.GRAVITY, { size: 0.6 });

  const tail = a.addBoneOnFace(body.id, 5, BONE.CUSTOM, {
    length: 2.2,
    gauge: 'thin',
    custom: { axis: 'x', amp: 24, freq: 1.6, phase: 0, source: 'speed' },
  });
  a.addBlockOnBone(tail.id, 0.9, 2, { size: [0.3, 1.6, 0.3], shape: SHAPE.CAPSULE });
  const tip = a.addBlockOnBone(tail.id, 1.9, 15, { size: [0.45, 0.6, 0.45], shape: SHAPE.OCTA });
  a.addEquipOnFace(tip.id, 2, EQUIP.BEAM, { size: 0.45 });

  for (const z of [1.1, -1.1]) {
    const rail = a.addBlock(body.id, { pos: [0, -0.15, z] }, 2, {
      size: [2.1, 0.35, 0.5], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.crawler,
      length: 1.1, gauge: 'thin', thigh: 0.4, foot: [0.5, 0.24, 0.8], gain: 1.05, color: 2,
    });
  }
  return a;
}

/** FUNNEL: a ball, a ring of bits, and one leg to land on. */
export function presetBits() {
  const a = new Assembly('FUNNEL');
  const core = a.addCore();
  const shell = hull(a, core, [2.1, 2.0, 2.1], SHAPE.SPHERE, 1, 'SHELL');
  const crown = a.addBlockOnFace(shell.id, 2, 9, { size: [1.1, 0.6, 1.1], shape: SHAPE.DOME });
  a.addBlockOnFace(crown.id, 4, 15, { size: [0.5, 0.25, 0.2], shape: SHAPE.DISH });
  a.addEquipOnFace(crown.id, 4, EQUIP.BEAM, { size: 0.5 });
  a.addEquipOnFace(shell.id, 5, EQUIP.BOOST, { size: 0.7 });
  // A skirt of vanes round the middle. Without it FUNNEL came out lighter
  // than every SMALL machine while being classed MEDIUM, which makes the
  // classes labels rather than facts.
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + 0.5;
    a.addBlock(shell.id, {
      pos: [Math.cos(ang) * 1.0, -0.35, Math.sin(ang) * 1.0], rot: spun(ang),
    }, 2, { size: [0.55, 0.4, 0.95], shape: SHAPE.WEDGE, label: 'VANE' });
  }
  bits(a, core, { count: 8, radius: 2.1, size: [0.55, 0.34, 1.0] });

  const leg = a.addBoneOnFace(shell.id, 3, BONE.LEG, { length: 1.3, gauge: 'mid', gain: 1.1 });
  a.addBlockOnBone(leg.id, 0.65, 2, { size: [0.5, 1.2, 0.5], shape: SHAPE.CAPSULE });
  const shank = a.addBone(leg.id, bent(leg, -16), BONE.LEG, {
    length: 1, gauge: 'thin', gain: 1, lag: 0.06,
  });
  a.addBlockOnBone(shank.id, 0, 9, { size: [0.45, 0.45, 0.45], shape: SHAPE.SPHERE });
  const pad = a.addBlockOnBone(shank.id, 1, 2, { size: [1.3, 0.35, 1.3], shape: SHAPE.DISH });
  a.addEquipOnFace(pad.id, 3, EQUIP.MISSILE, { size: 0.45 });
  return a;
}

/** LANCE: a biped built around one long gun it has to stand still to use. */
export function presetLance() {
  const a = new Assembly('LANCE');
  const core = a.addCore();
  const chest = hull(a, core, [1.5, 1.5, 1.4], SHAPE.HEX, 9, 'CHEST');
  const pelvis = a.addBlockOnFace(chest.id, 3, 1, {
    size: [0.95, 0.55, 1.1], shape: SHAPE.BEVEL, label: 'PELVIS',
  });
  const head = a.addBlockOnFace(chest.id, 2, 1, {
    size: [0.7, 0.55, 0.8], shape: SHAPE.WEDGE, label: 'HEAD',
  });
  a.addBlockOnFace(head.id, 4, 15, { size: [0.5, 0.16, 0.1], shape: SHAPE.DISH });

  // The gun is an arm's worth of machine on its own, braced to the shoulder.
  const brace = a.addBlockOnFace(chest.id, 0, 2, {
    size: [0.6, 0.7, 1.0], shape: SHAPE.DOME, label: 'BRACE',
  });
  const barrel = a.addBlockOnFace(brace.id, 4, 2, {
    size: [0.45, 0.45, 3.2], shape: SHAPE.CYLINDER, label: 'BARREL',
  });
  a.addEquipOnFace(barrel.id, 4, EQUIP.SNIPER, { size: 0.6 });
  // The whole machine is built round standing still, which is the worst
  // place to be when something arrives. One blade, for exactly that.
  a.addEquipOnFace(barrel.id, 0, EQUIP.BLADE, { size: 0.4 });
  arms(a, chest.id, { faces: [1], length: 1.0, thick: 0.45, temper: TEMPER.soldier })
    .forEach(({ hand }) => a.addEquipOnFace(hand.id, 4, EQUIP.SHOT, { size: 0.45 }));

  legs(a, pelvis.id, { length: 1.7, thigh: 0.6, foot: [0.85, 0.35, 1.4], temper: TEMPER.soldier });
  a.addEquipOnFace(chest.id, 5, EQUIP.BOOST, { size: 0.7 });
  a.addEquipOnFace(chest.id, 2, EQUIP.TANK, { size: 0.5 });
  return a;
}

/** TURTLE: four legs under a slab of armour. Slow, and hard to move. */
export function presetTurtle() {
  const a = new Assembly('TURTLE');
  const core = a.addCore();
  const body = hull(a, core, [2.6, 1.4, 2.8], SHAPE.BEVEL, 2, 'BODY');
  const carapace = a.addBlockOnFace(body.id, 2, 1, {
    size: [2.8, 0.9, 3.0], shape: SHAPE.DOME, label: 'CARAPACE',
  });
  const head = a.addBlockOnFace(body.id, 4, 1, {
    size: [0.9, 0.8, 0.9], shape: SHAPE.HEX, label: 'HEAD',
  });
  a.addEquipOnFace(head.id, 4, EQUIP.SPREAD, { size: 0.55 });
  a.addEquipOnFace(carapace.id, 2, EQUIP.SHIELD, { size: 0.7 });
  a.addEquipOnFace(carapace.id, 0, EQUIP.MISSILE, { size: 0.5 });
  // A machine that will not move needs to be able to hurt what stops in
  // front of it.
  a.addEquipOnFace(head.id, 0, EQUIP.MAGNUM, { size: 0.5 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.6 });
  for (const z of [0.9, -0.9]) {
    const rail = a.addBlock(body.id, { pos: [0, -0.3, z] }, 2, {
      size: [2.5, 0.4, 0.6], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.heavy,
      length: 1.15, gauge: 'thick', thigh: 0.55, foot: [0.7, 0.3, 1.0], gain: 0.9, color: 2,
    });
  }
  return a;
}

// ============================================================
//  LARGE — fifteen to twenty metres. It looks down at a STRIDER.
// ============================================================

/** TITAN: a STRIDER at twice the size, and built like a building. */
export function presetTitan() {
  const a = new Assembly('TITAN');
  const core = a.addCore();
  const chest = hull(a, core, [3.4, 2.6, 2.8], SHAPE.BEVEL, 1, 'CHEST');
  const collar = a.addBlockOnFace(chest.id, 2, 2, {
    size: [3.0, 0.7, 2.4], shape: SHAPE.DOME, label: 'COLLAR',
  });
  const head = a.addBlockOnFace(collar.id, 2, 1, {
    size: [1.1, 1.0, 1.2], shape: SHAPE.HEX, label: 'HEAD',
  });
  a.addBlockOnFace(head.id, 4, 15, { size: [0.8, 0.24, 0.14], shape: SHAPE.DISH });
  const pelvis = a.addBlockOnFace(chest.id, 3, 1, {
    size: [2.2, 1.2, 2.2], shape: SHAPE.BEVEL, label: 'PELVIS',
  });

  arms(a, chest.id, { length: 2.2, gauge: 'thick', thick: 1.0, pauldron: [1.3, 1.6, 2.2], temper: TEMPER.heavy })
    .forEach(({ hand }, i) => a.addEquipOnFace(
      hand.id, 4, i === 0 ? EQUIP.GATLING : EQUIP.BEAM, { size: 0.9 },
    ));
  legs(a, pelvis.id, {
    temper: TEMPER.heavy,
    length: 3.2, gauge: 'thick', thigh: 1.3, foot: [1.6, 0.7, 2.6], gain: 0.85,
  });

  a.addEquipOnFace(collar.id, 2, EQUIP.MISSILE, { size: 1.0 });
  // Twelve metres tall with three guns on it was a machine dressed as a
  // threat. A grenade for what is behind cover and a shotgun for what has
  // got past the arms — this thing should not have a range it is helpless at.
  a.addEquipOnFace(collar.id, 0, EQUIP.GRENADE, { size: 0.8 });
  a.addEquipOnFace(pelvis.id, 4, EQUIP.SPREAD, { size: 0.7 });
  a.addEquipOnFace(chest.id, 5, EQUIP.BOOST, { size: 1.2 });
  a.addEquipOnFace(chest.id, 0, EQUIP.TANK, { size: 0.8 });
  return a;
}

/** SPIDER: six long legs and a body slung between them. */
export function presetSpider() {
  const a = new Assembly('SPIDER');
  const core = a.addCore();
  const body = hull(a, core, [3.2, 1.6, 4.0], SHAPE.HEX, 2, 'BODY');
  const dome = a.addBlockOnFace(body.id, 2, 1, {
    size: [2.4, 1.1, 2.6], shape: SHAPE.DOME, label: 'DOME',
  });
  a.addEquipOnFace(dome.id, 2, EQUIP.MISSILE, { size: 0.8 });
  const head = a.addBlockOnFace(body.id, 4, 1, {
    size: [1.3, 1.0, 1.2], shape: SHAPE.WEDGE, label: 'HEAD',
  });
  a.addEquipOnFace(head.id, 4, EQUIP.GATLING, { size: 0.7 });
  // Six legs hold it steady enough for a beam that has to be aimed.
  a.addEquipOnFace(head.id, 2, EQUIP.LASER, { size: 0.5 });
  a.addEquipOnFace(head.id, 0, EQUIP.SPREAD, { size: 0.45 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.9 });

  for (const z of [1.4, 0, -1.4]) {
    const rail = a.addBlock(body.id, { pos: [0, 0.1, z] }, 2, {
      size: [3.0, 0.5, 0.7], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.crawler,
      length: 2.6, gauge: 'mid', thigh: 0.55, foot: [0.6, 0.3, 1.1],
      gain: 1.0, bend: -24, color: 2,
    });
  }
  return a;
}

/** HAULER: a gun platform on a skirt, with everything bolted to the roof. */
export function presetHauler() {
  const a = new Assembly('HAULER');
  const core = a.addCore();
  const hullBlock = hull(a, core, [4.2, 2.0, 5.4], SHAPE.BEVEL, 2, 'HULL');
  const deck = a.addBlockOnFace(hullBlock.id, 2, 1, {
    size: [3.4, 0.6, 4.4], shape: SHAPE.BEVEL, label: 'DECK',
  });
  const skirt = a.addBlockOnFace(hullBlock.id, 3, 2, {
    size: [4.6, 1.0, 5.6], shape: SHAPE.FRUSTUM, label: 'SKIRT',
  });
  a.addEquipOnFace(skirt.id, 3, EQUIP.FLOAT, { size: 1.1 });
  a.addEquipOnFace(hullBlock.id, 5, EQUIP.BOOST, { size: 1.2 });

  // Three turrets down the spine, each on its own ring.
  [1.4, 0, -1.4].forEach((z, i) => {
    const ring = a.addBlock(deck.id, { pos: [0, 0.5, z] }, 1, {
      size: [1.2, 0.4, 1.2], shape: SHAPE.CYLINDER, label: 'RING',
    });
    const turret = a.addBlockOnFace(ring.id, 2, 1, {
      size: [1.0, 0.8, 1.4], shape: SHAPE.HEX, label: 'TURRET',
    });
    a.addEquipOnFace(turret.id, 4, [EQUIP.SNIPER, EQUIP.GATLING, EQUIP.MISSILE][i], { size: 0.6 });
  });
  for (const face of [0, 1]) {
    const sponson = a.addBlockOnFace(hullBlock.id, face, 2, {
      size: [0.9, 1.1, 3.0], shape: SHAPE.BEVEL, label: 'SPONSON',
    });
    a.addEquipOnFace(sponson.id, 2, EQUIP.SPREAD, { size: 0.55 });
  }
  return a;
}

/** WYVERN: wings, thrusters and nothing to stand on. */
export function presetWyvern() {
  const a = new Assembly('WYVERN');
  const core = a.addCore();
  // Narrow and long, so it reads as something that goes forwards.
  const body = hull(a, core, [1.7, 1.5, 5.6], SHAPE.HEX, 9, 'BODY');
  const nose = a.addBlockOnFace(body.id, 4, 1, {
    size: [1.4, 1.2, 2.8], shape: SHAPE.CONE, label: 'NOSE',
  });
  a.addEquipOnFace(nose.id, 4, EQUIP.BEAM, { size: 0.8 });
  // Nothing to stand on, so nothing to hold ground with: it dives, hits,
  // and is somewhere else. A grenade is the one thing it can leave behind.
  a.addEquipOnFace(nose.id, 0, EQUIP.GRENADE, { size: 0.5 });
  a.addEquipOnFace(body.id, 2, EQUIP.FLOAT, { size: 1.0 });
  const spine = a.addBlockOnFace(body.id, 2, 1, {
    size: [1.0, 0.7, 4.2], shape: SHAPE.WEDGE, label: 'SPINE',
  });
  a.addEquipOnFace(spine.id, 2, EQUIP.MISSILE, { size: 0.7 });

  for (const face of [0, 1]) {
    const root = a.addBlockOnFace(body.id, face, 2, {
      size: [0.7, 0.8, 2.6], shape: SHAPE.BEVEL, label: 'WING ROOT',
    });
    // Swept, and dropped below the spine. Flat slabs at mid-height off a
    // fat body read as a table rather than as a thing that flies; the sweep
    // is most of what says which way it is going.
    const wing = a.addBlock(root.id, {
      pos: [(face === 0 ? -1 : 1) * 2.1, -0.15, -0.9],
      rot: new THREE.Quaternion().setFromAxisAngle(UP, (face === 0 ? 1 : -1) * 0.42).toArray(),
    }, 2, { size: [4.2, 0.28, 2.0], shape: SHAPE.WEDGE, label: 'WING' });
    const tip = a.addBlock(wing.id, { pos: [(face === 0 ? -1 : 1) * 1.9, 0.5, 0] }, 2, {
      size: [0.3, 1.2, 1.4], shape: SHAPE.WEDGE, label: 'WINGLET',
    });
    a.addEquipOnFace(tip.id, 2, EQUIP.SHOT, { size: 0.4 });
    a.addEquipOnFace(wing.id, 5, EQUIP.BOOST, { size: 0.8 });
    // A folded claw, so it is not defenceless up close.
    const arm = a.addBoneOnFace(root.id, 3, BONE.ARM, {
      length: 1.6, gauge: 'mid', gain: 1.1,
    });
    a.addBlockOnBone(arm.id, 0.7, 2, { size: [0.5, 1.5, 0.5], shape: SHAPE.CAPSULE });
    const claw = a.addBlockOnBone(arm.id, 1, 5, { size: [0.5, 0.6, 0.9], shape: SHAPE.WEDGE });
    a.addEquipOnFace(claw.id, 4, EQUIP.BLADE, { size: 0.5 });
  }
  thrusters(a, body.id, 4, 1.1, 0.6, -0.4);
  return a;
}

// ============================================================
//  HUGE — twenty-five metres and up. You look up at it from a TITAN.
// ============================================================

/** COLOSSUS: a siege frame. Everything about it is a wall. */
export function presetColossus() {
  const a = new Assembly('COLOSSUS');
  const core = a.addCore();
  const chest = hull(a, core, [6.0, 4.4, 4.6], SHAPE.BEVEL, 1, 'CHEST');
  const shoulders = a.addBlockOnFace(chest.id, 2, 2, {
    size: [7.0, 1.4, 4.0], shape: SHAPE.BEVEL, label: 'SHOULDERS',
  });
  const head = a.addBlockOnFace(shoulders.id, 2, 1, {
    size: [1.8, 1.6, 2.0], shape: SHAPE.HEX, label: 'HEAD',
  });
  a.addBlockOnFace(head.id, 4, 15, { size: [1.3, 0.35, 0.2], shape: SHAPE.DISH });
  const pelvis = a.addBlockOnFace(chest.id, 3, 1, {
    size: [4.0, 2.0, 3.6], shape: SHAPE.BEVEL, label: 'PELVIS',
  });

  arms(a, chest.id, { length: 3.6, gauge: 'thick', thick: 1.7, pauldron: [2.2, 2.8, 3.6], temper: TEMPER.siege })
    .forEach(({ hand, shoulder }, i) => {
      a.addEquipOnFace(hand.id, 4, i === 0 ? EQUIP.GATLING : EQUIP.SNIPER, { size: 1.3 });
      a.addEquipOnFace(shoulder.id, 2, EQUIP.MISSILE, { size: 1.0 });
      // One hand carries something that ends an argument at arm's length.
      if (i === 1) a.addEquipOnFace(hand.id, 0, EQUIP.MAGNUM, { size: 0.9 });
    });
  legs(a, pelvis.id, {
    temper: TEMPER.siege,
    length: 5.4, gauge: 'thick', thigh: 2.2, foot: [2.8, 1.1, 4.4], gain: 0.75,
  });

  a.addEquipOnFace(shoulders.id, 5, EQUIP.BOOST, { size: 1.6 });
  a.addEquipOnFace(chest.id, 0, EQUIP.TANK, { size: 1.2 });
  a.addEquipOnFace(chest.id, 4, EQUIP.SHIELD, { size: 1.0 });
  return a;
}

/** LEVIATHAN: eight legs and a hull you could park a HAULER on. */
export function presetLeviathan() {
  const a = new Assembly('LEVIATHAN');
  const core = a.addCore();
  const body = hull(a, core, [5.4, 2.8, 8.0], SHAPE.HEX, 2, 'BODY');
  const spine = a.addBlockOnFace(body.id, 2, 1, {
    size: [3.6, 1.6, 6.4], shape: SHAPE.DOME, label: 'SPINE',
  });
  const head = a.addBlockOnFace(body.id, 4, 1, {
    size: [2.2, 1.8, 2.2], shape: SHAPE.WEDGE, label: 'HEAD',
  });
  a.addEquipOnFace(head.id, 4, EQUIP.SPREAD, { size: 1.0 });
  a.addEquipOnFace(spine.id, 2, EQUIP.MISSILE, { size: 1.2 });
  a.addEquipOnFace(spine.id, 0, EQUIP.BEAM, { size: 0.9 });
  // Eight legs and a hull you could park a HAULER on. Nothing about this
  // machine is restrained, and its rack should not be either.
  a.addEquipOnFace(head.id, 0, EQUIP.LASER, { size: 0.8 });
  a.addEquipOnFace(head.id, 2, EQUIP.GRENADE, { size: 0.8 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 1.4 });
  a.addEquipOnFace(body.id, 1, EQUIP.TANK, { size: 1.0 });

  for (const z of [2.8, 0.9, -0.9, -2.8]) {
    const rail = a.addBlock(body.id, { pos: [0, 0.2, z] }, 2, {
      size: [5.0, 0.8, 1.1], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.siege,
      length: 3.6, gauge: 'thick', thigh: 1.0, foot: [1.1, 0.5, 1.9],
      gain: 0.9, bend: -22, color: 2,
    });
  }
  return a;
}

/** FORTRESS: it does not walk. It arrives, and then it is there. */
export function presetFortress() {
  const a = new Assembly('FORTRESS');
  const core = a.addCore();
  const keep = hull(a, core, [7.0, 4.0, 7.0], SHAPE.BEVEL, 1, 'KEEP');
  const base = a.addBlockOnFace(keep.id, 3, 2, {
    size: [9.0, 2.0, 9.0], shape: SHAPE.FRUSTUM, label: 'BASE',
  });
  a.addEquipOnFace(base.id, 3, EQUIP.FLOAT, { size: 2.0 });
  a.addEquipOnFace(base.id, 3, EQUIP.GRAVITY, { size: 1.4 });

  const roof = a.addBlockOnFace(keep.id, 2, 1, {
    size: [5.4, 1.2, 5.4], shape: SHAPE.BEVEL, label: 'ROOF',
  });
  const mast = a.addBlockOnFace(roof.id, 2, 15, {
    size: [1.0, 3.0, 1.0], shape: SHAPE.CYLINDER, label: 'MAST',
  });
  a.addEquipOnFace(mast.id, 2, EQUIP.BEAM, { size: 1.2 });

  // Four corner batteries, each on a ring so they read as turrets.
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bastion = a.addBlock(keep.id, {
      pos: [Math.cos(ang) * 3.6, 0.6, Math.sin(ang) * 3.6], rot: spun(ang),
    }, 2, { size: [2.2, 2.6, 2.2], shape: SHAPE.HEX, label: 'BASTION' });
    const cap = a.addBlockOnFace(bastion.id, 2, 1, {
      size: [1.6, 0.9, 1.6], shape: SHAPE.DOME, label: 'CUPOLA',
    });
    a.addEquipOnFace(cap.id, 4, [EQUIP.GATLING, EQUIP.MISSILE, EQUIP.SNIPER, EQUIP.SPREAD][i], {
      size: 0.8,
    });
  }
  thrusters(a, base.id, 6, 3.8, 0.9, -0.6);
  return a;
}

/**
 * Whole limbs, lifted off the built-in machines.
 *
 * A machine preset answers "give me something that works" and a bare core
 * answers "let me start clean"; nothing answered "I have a torso, now I need
 * an arm" — which is the part of a build that takes longest and looks worst
 * when done in a hurry. These are ordinary part documents: graft one on and
 * cut it about like anything else.
 */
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
  const a = new Assembly('QUILL');
  const core = a.addCore();
  a.setSize(core.id, [0.6, 0.6, 0.6]);
  const body = hull(a, core, [1.1, 0.85, 1.9], SHAPE.HEX, 12, 'BODY');
  const cowl = a.addBlockOnFace(body.id, 4, 12, {
    size: [0.8, 0.6, 0.7], shape: SHAPE.WEDGE, label: 'COWL',
  });
  a.addEquipOnFace(cowl.id, 4, EQUIP.MAGNUM, { size: 0.4 });
  a.addEquipOnFace(body.id, 2, EQUIP.SPREAD, { size: 0.4 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.45 });

  for (const z of [0.5, -0.5]) {
    const rail = a.addBlock(body.id, { pos: [0, -0.1, z] }, 12, {
      size: [1.0, 0.3, 0.4], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.scout,
      length: 0.95, gauge: 'thin', thigh: 0.3, foot: [0.34, 0.16, 0.5],
      bend: -18, color: 12,
    });
  }
  return a;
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
  const a = new Assembly('ANVIL');
  const core = a.addCore();
  a.setSize(core.id, [2.4, 2.4, 2.4]);
  const body = hull(a, core, [3.3, 3.1, 3.3], SHAPE.BEVEL, 4, 'BODY');
  const brow = a.addBlockOnFace(body.id, 2, 4, {
    size: [2.6, 0.7, 2.4], shape: SHAPE.FRUSTUM, label: 'BROW',
  });
  const mantlet = a.addBlockOnFace(brow.id, 4, 4, {
    size: [1.8, 1.1, 1.0], shape: SHAPE.BEVEL, label: 'MANTLET',
  });
  a.addEquipOnFace(mantlet.id, 4, EQUIP.BEAM, { size: 0.8 });
  a.addEquipOnFace(brow.id, 0, EQUIP.GATLING, { size: 0.7 });
  a.addEquipOnFace(brow.id, 1, EQUIP.GRENADE, { size: 0.7 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 0.9 });
  a.addEquipOnFace(body.id, 3, EQUIP.GRAVITY, { size: 0.9 });

  const pelvis = a.addBlockOnFace(body.id, 3, 4, {
    size: [2.4, 0.8, 1.6], shape: SHAPE.BEVEL, label: 'PELVIS',
  });
  legs(a, pelvis.id, {
    temper: TEMPER.heavy,
    length: 1.9, gauge: 'thick', thigh: 0.85, foot: [1.0, 0.45, 1.6],
    bend: -20, color: 4,
  });
  return a;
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
  const a = new Assembly('MYRIAPOD');
  const core = a.addCore();
  a.setSize(core.id, [1.8, 1.8, 1.8]);
  const body = hull(a, core, [4.2, 2.4, 9.5], SHAPE.HEX, 6, 'BODY');
  const carapace = a.addBlockOnFace(body.id, 2, 6, {
    size: [3.4, 1.3, 8.2], shape: SHAPE.DOME, label: 'CARAPACE',
  });
  const head = a.addBlockOnFace(body.id, 4, 6, {
    size: [2.0, 1.6, 2.0], shape: SHAPE.WEDGE, label: 'HEAD',
  });
  const jaw = a.addBlockOnFace(head.id, 3, 6, {
    size: [1.6, 0.6, 1.4], shape: SHAPE.FRUSTUM, label: 'JAW',
  });
  a.addEquipOnFace(head.id, 4, EQUIP.SNIPER, { size: 0.9 });
  a.addEquipOnFace(jaw.id, 4, EQUIP.BLADE, { size: 0.7 });
  a.addEquipOnFace(carapace.id, 2, EQUIP.MISSILE, { size: 1.1 });
  a.addEquipOnFace(carapace.id, 0, EQUIP.LASER, { size: 0.8 });
  a.addEquipOnFace(carapace.id, 1, EQUIP.SHOT, { size: 0.8 });
  a.addEquipOnFace(body.id, 5, EQUIP.BOOST, { size: 1.2 });
  a.addEquipOnFace(body.id, 3, EQUIP.TANK, { size: 1.0 });
  a.addEquipOnFace(carapace.id, 4, EQUIP.GRENADE, { size: 0.8 });
  a.addEquipOnFace(carapace.id, 3, EQUIP.SPREAD, { size: 0.7 });
  a.addEquipOnFace(jaw.id, 0, EQUIP.MAGNUM, { size: 0.6 });
  a.addEquipOnFace(jaw.id, 1, EQUIP.SHIELD, { size: 0.6 });
  a.addEquipOnFace(head.id, 2, EQUIP.BOOST, { size: 0.7 });
  a.addEquipOnFace(body.id, 0, EQUIP.ROLLING, { size: 0.6 });

  // Four rails, two legs each, three joints apiece. This is where the bone
  // budget goes and it is the only reason the machine reads as a myriapod
  // rather than as a long box on stilts.
  for (const z of [3.4, 1.1, -1.2, -3.5]) {
    const rail = a.addBlock(body.id, { pos: [0, -0.1, z] }, 6, {
      size: [4.0, 0.7, 1.0], shape: SHAPE.BEVEL, label: 'RAIL',
    });
    legs(a, rail.id, {
      temper: TEMPER.crawler,
      length: 2.2, gauge: 'mid', thigh: 0.62, foot: [0.75, 0.35, 1.25],
      bend: -26, color: 6, segments: 3,
    });
  }
  return a;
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
  take(biped, 'PAULDRON', t('腕 ARM'));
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
