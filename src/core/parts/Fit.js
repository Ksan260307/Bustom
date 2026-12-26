import * as THREE from 'three';
import { C } from '../Frame.js';
import { STANDARD_COLORS } from '../Palette.js';
import { Piece, ON } from './Kit.js';
import { partOf } from './index.js';

// ============================================================
//  A part off the shelf, made to suit the machine it is going on.
//
//  Three things are settled here so that nobody has to settle them by hand
//  two hundred times: which way round it goes, how big it is, and what
//  colours it is in. None of it is remembered afterwards. What lands on the
//  machine is blocks, joints and plates like any others.
// ============================================================

/** The sizes there are. Everything is drawn for a machine as tall as STRIDER. */
export const FIT_SIZES = [0.5, 0.75, 1, 1.25, 1.5, 2];
const DRAWN_FOR = 8;

/** Which of them suits a machine, from the box it stands in and what it is made of. */
export function sizeFor([w, h, d], blocks = Infinity) {
  // There is nothing to go by on a bare core, and it is about to be a machine.
  if (blocks < 4) return 1;
  const want = Math.max(h, Math.max(w, d) * 0.75) / DRAWN_FOR;
  return FIT_SIZES.reduce((best, k) => (
    Math.abs(Math.log(k / want)) < Math.abs(Math.log(best / want)) ? k : best));
}

const light = (hex) => (hex >> 16) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114;

/**
 * What a machine is painted: the colour there is most of, the one it is
 * picked out in, and the dark it is all bolted to.
 *
 * By how much of the outside of it each one is, so that a hundred rivets are
 * not a colour scheme.
 *
 * @returns {{main:number, accent:number, frame:number}|null} palette colours, or
 *   null when there is nothing there yet to go by. Any one may be missing.
 */
export function coloursOf(assembly) {
  const much = new Map();
  let n = 0;
  assembly.walk((p) => {
    if (p.kind !== 'block') return;
    n++;
    const [w, h, d] = p.size;
    const hex = assembly.palette.get(p.vox.mainColor());
    much.set(hex, (much.get(hex) ?? 0) + w * h + h * d + d * w);
  });
  if (n < 3) return null;
  const glow = STANDARD_COLORS[C.glow];
  const most = [...much].filter(([hex]) => hex !== glow).sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
  const top = Math.max(1, ...most.map((hex) => light(hex)));
  // Dark for THIS machine: on a black one the frame is what is blacker still.
  const dark = (hex) => light(hex) < top * 0.38;
  const [main, accent] = most.filter((hex) => !dark(hex));
  return { main, accent, frame: most.find(dark) };
}

/**
 * The part itself, in a document of its own.
 *
 * @param {string} id
 * @param {{scale?:number, colours?:object|null, left?:boolean}} [opts]
 */
export function fitPart(id, { scale = 1, colours = null } = {}) {
  const p = partOf(id);
  if (!p) return null;
  const f = new Piece(p.label, 1, scale);
  p.draw(f);
  const doc = f.lift(p.label);
  if (colours && !p.own) {
    for (const [from, to] of [[C.white, colours.main], [C.orange, colours.accent], [C.dark, colours.frame]]) {
      const i = doc.palette.indexOf(STANDARD_COLORS[from]);
      if (i >= 0 && to !== undefined) doc.palette.colors[i] = to;
    }
  }
  return doc;
}

// ---- which way round

const OUT = {
  [ON.TOP]: [0, 1, 0], [ON.UNDER]: [0, -1, 0], [ON.SIDE]: [1, 0, 0], [ON.FRONT]: [0, 0, 1], [ON.BACK]: [0, 0, -1],
};
const _d = new THREE.Vector3();
const _n = new THREE.Vector3();

/** The way it goes out from what it is on, as it was drawn. */
export const lieOut = (part, left = false) => {
  _d.fromArray(OUT[part.on]);
  return left ? _d.set(-_d.x, _d.y, _d.z) : _d;
};

/** Whether there are a left one and a right one. */
export const handed = (part) => part.on === ON.SIDE;

/** Which side of the machine it is going on: what the face looks at, or where it is. */
export const goesLeft = (part, normal, x) => handed(part)
  && (Math.abs(normal[0]) > 0.35 ? normal[0] < 0 : x < -0.02);

/**
 * How a part is turned, in the machine's own frame, to go on a face looking
 * along `normal`.
 *
 *   square  it stays as it was drawn, nose forward and right way up: a head,
 *           a leg, a gun
 *   lean    the same, but it leans with a face that is nearly the one it was
 *           drawn for: a pair of wings on a sloping back
 *   flush   it goes the way the face goes, whichever way that is: a plate of
 *           armour, a horn, a hand
 */
export function lieOf(part, normal, left = false) {
  const q = new THREE.Quaternion();
  if (part.sit === 'square') return q;
  lieOut(part, left);
  _n.fromArray(normal).normalize();
  const along = _d.dot(_n);
  if (part.sit === 'lean' && along < 0.6) return q;
  // Straight over: which way is a choice, and nose forward or right way up is
  // the one worth keeping.
  if (along < -0.999) return q.setFromAxisAngle(_d.set(...(Math.abs(_n.y) > 0.5 ? [0, 0, 1] : [0, 1, 0])), Math.PI);
  return q.setFromUnitVectors(_d, _n);
}
