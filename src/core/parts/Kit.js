import { Frame } from '../Frame.js';
import { BONE, EQUIP } from '../constants.js';

// ============================================================
//  What a part off the shelf is drawn with.
//
//  A preset is a whole machine and everything about it is measured from its
//  core. A part has no core: it has the one block it is stuck on by. That is
//  the ROOT, it sits at the origin and square to everything, and whatever
//  face of a machine is clicked is the face it ends up against.
//
//  Everything is drawn nose along +Z and right way up, at the size that
//  belongs on a machine as big as STRIDER, and a part with a left and a right
//  is drawn for the +X side. The editor sees to the other side, to the other
//  sizes and to the colours: see `fit` in `index.js`.
// ============================================================

/** Which way a part goes out from what it is stuck to. */
export const ON = {
  TOP: 'top', UNDER: 'under', SIDE: 'side', FRONT: 'front', BACK: 'back',
};

/** Straight up from the root, and the other way. */
export const UPWARD = [0, 1, 0];

export class Piece extends Frame {
  /** The block it is stuck on by. Everything else is measured from it. */
  root(size, shape, color, label = 'MOUNT') {
    this.base = this.block(this.core, [0, 0, 0], size, shape, color, label);
    return this.base;
  }

  /** Something that comes round to the weapon it is for, and folds away. */
  stance(host, at, toward, radius, when, [stowed, deployed], more = {}) {
    return this.limb(host, BONE.WEAPON, [at, toward], [radius], () => ({
      limit: 170, weapon: { when, axis: 'x', stowed, deployed, speed: 7, overshoot: 0.2, ...more },
    }))[0];
  }

  /** A chain of joints that each do what the one before did, a little later. */
  chain(host, places, radii, motion, limit = 40) {
    return this.limb(host, BONE.CUSTOM, places, radii, (i) => ({
      limit, custom: { axis: 's', wave: 'sine', source: 'time', ...motion(i) },
    }));
  }

  /** A plate grows with what it is on, as far as a plate goes. */
  plate(host, face, type, size, opts = {}) {
    const d = Math.round(Math.min(1.6, Math.max(0.3, size * this.scale)) * 10) / 10;
    return super.plate(host, face, type, d, opts);
  }

  /** ...and it is a document of its own, with nothing of the core in it. */
  lift(name) {
    const doc = this.a.extract(this.base.id);
    doc.name = name;
    return doc;
  }
}

// ---- what a loose joint can be told to do

/** Swings either side of where it was built. */
export const sways = (axis, amp, freq, source = 'time', more = {}) => ({
  axis, amp, freq, source, wave: 'sine', offsetGain: 0, ...more,
});

/** Goes `deg` that way while something is happening, and comes back. */
export const opens = (axis, deg, source, more = {}) => ({
  axis, amp: Math.abs(deg), freq: 0, source, wave: 'sine', offsetGain: Math.sign(deg), ...more,
});

/** Goes round and does not stop. */
export const turns = (freq, source = 'time') => ({
  axis: 'y', wave: 'saw', amp: 0, freq, source, bounded: false,
});

/** A ring of places round an upright: `n` of them, `turn` of a step round. */
export const round = (n, make, turn = 0) => {
  for (let i = 0; i < n; i++) {
    const a = ((i + turn) / n) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    make((r, y) => [x * r, y, z * r], [x, 0, z], i);
  }
};

/** The same round something that lies along +X, as a wheel does. */
export const wheel = (n, make, turn = 0) => {
  for (let i = 0; i < n; i++) {
    const at = (r, x = 0, step = 0) => {
      const a = ((i + turn + step) / n) * Math.PI * 2;
      return [x, Math.sin(a) * r, Math.cos(a) * r];
    };
    make(at, at(1), i);
  }
};

/** ...or along +Z, as a gun does. */
export const barrel = (n, make, turn = 0) => {
  for (let i = 0; i < n; i++) {
    const a = ((i + turn) / n) * Math.PI * 2;
    const [x, y] = [Math.sin(a), Math.cos(a)];
    make((r, z = 0) => [x * r, y * r, z], [x, y, 0], i);
  }
};

/**
 * One entry on the shelf.
 *
 * @param {string} id
 * @param {string} label  what it is called
 * @param {string} blurb  what it does, in a line
 * @param {string} on     which way out it goes. See ON.
 * @param {(f: Piece) => void} draw
 * @param {object} [more]
 * @param {boolean} [more.own]   it is the colour it is: a pumpkin is orange
 * @param {boolean} [more.stand] it hangs from a side and stays upright
 * @param {string} [more.sit]    how it takes to a face it was not drawn for,
 *   when that is not how the rest of its group does. See `lieOf`.
 */
export const part = (id, label, blurb, on, draw, { stand = false, ...more } = {}) => ({
  id, label, blurb, on, draw, own: false, ...(stand ? { sit: 'square' } : null), ...more,
});

export { EQUIP };
