import * as THREE from 'three';
import { insideOf, sheetFor } from './Armour.js';
import { VOX_LEVELS } from './constants.js';
import { VoxelBlock } from './VoxelBlock.js';

// ============================================================
//  What a block somebody HAS carved is drawn as.
//
//  Armour.js draws the ones nobody has. The moment one cell of a chest was
//  gone the whole chest went back to being cells: the chamfers, the curve
//  and the light in the seams went with it, and the part that somebody had
//  put work into was the dullest one on the machine.
//
//  So: the same plate, with a hole in it. Where the skin still has something
//  behind it, it is the skin. Where it does not it is left out, and what the
//  chisel uncovered is drawn as the cells it is.
//
//  Design notes:
//
//  - EVERY CELL THE SKIN PASSES THROUGH IS KEPT OR CUT, including the ones
//    just outside, where a curve runs over the corner of a step. The skin is
//    left out where it says cut and a wall stands where the two meet, so
//    skin and wall end on the same line.
//  - A WALL STOPS AT THE SKIN and not at the edge of its last cell, or every
//    rim has teeth.
//  - THE BOX IS THE CELLS' BOX, to the bit. How high a machine rides comes
//    off it, and that is part of a fight.
//  - Only where the change is does it come to pieces. A plate with one
//    corner off is a couple of hundred triangles, not four thousand.
// ============================================================

const KEEP = 1;
const CUT = 2;
/** Cells past the shape that its skin may still pass through. */
const REACH = 3;

/** What a shape is before anybody touches it, at one resolution, from another. */
const masks = new Map();
function maskOf(shape, n, from = n) {
  const key = `${shape}|${n}|${from}`;
  let data = masks.get(key);
  if (!data) {
    data = new VoxelBlock(from, 0).fillShape(shape, 0).setResolution(n, true).data;
    if (masks.size > 40) masks.delete(masks.keys().next().value);
    masks.set(key, data);
  }
  return data;
}

const origins = new WeakMap();

function differences(data, mask) {
  let n = 0;
  for (let i = 0; i < data.length; i++) if (!data[i] !== !mask[i]) n++;
  return n;
}

/**
 * The shape this was carved out of.
 *
 * Turned up from sixteen cells to thirty-two, a carved ball is still the
 * steps of sixteen, and set against a ball of thirty-two it is notched all
 * over. So it is set against each it could have been, and what won is asked
 * first the next time: it does not change while a block is being cut. It
 * does when the block is put back to its shape, so it has to win again.
 */
function originOf(vox, shape) {
  let best = maskOf(shape, vox.n);
  let off = differences(vox.data, best);
  const had = origins.get(vox);
  if (had?.shape === shape && had.n === vox.n && differences(vox.data, had.mask) <= off) return had.mask;
  // Only ever coarser: turned DOWN, a ball is as good as one cut there.
  for (const from of off < vox.solid * 0.02 ? [] : VOX_LEVELS) {
    if (from >= vox.n) continue;
    const mask = maskOf(shape, vox.n, from);
    const d = differences(vox.data, mask);
    if (d < off) { best = mask; off = d; }
  }
  origins.set(vox, { shape, n: vox.n, mask: best });
  return best;
}

/**
 * Kept or cut, for the shape's own cells and the few past them its skin may
 * run through; what colour each is; and the box everything that has been cut
 * or built on is in. Past the shape, only what is next to something that was
 * done gets an answer: anywhere else it is the plate, as it always was.
 */
function labels({ n, data }, mask, main) {
  const label = new Uint8Array(data.length);
  const color = new Uint8Array(data.length);
  const lo = [n, n, n];
  const hi = [0, 0, 0];
  const touched = (i) => {
    const x = i % n;
    const y = ((i / n) | 0) % n;
    const z = (i / (n * n)) | 0;
    if (x < lo[0]) lo[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (x >= hi[0]) hi[0] = x + 1;
    if (y >= hi[1]) hi[1] = y + 1;
    if (z >= hi[2]) hi[2] = z + 1;
  };
  let edge = [];
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (mask[i]) {
      label[i] = v ? KEEP : CUT;
      color[i] = v;
      if (!v) touched(i);
      if (v !== main) edge.push(i);
    } else if (v) touched(i);
  }
  const around = (i, visit) => {
    const x = i % n;
    const y = ((i / n) | 0) % n;
    if (x > 0) visit(i - 1);
    if (x < n - 1) visit(i + 1);
    if (y > 0) visit(i - n);
    if (y < n - 1) visit(i + n);
    if (i >= n * n) visit(i - n * n);
    if (i < data.length - n * n) visit(i + n * n);
  };
  // Outward, each taking after most of what it touches.
  const asked = new Uint8Array(data.length);
  for (let step = 0; step < REACH; step++) {
    const next = [];
    for (const i of edge) {
      around(i, (j) => {
        if (mask[j] || label[j] || asked[j]) return;
        asked[j] = 1;
        next.push(j);
      });
    }
    const said = next.map((j) => {
      let kept = data[j] ? 9 : 0;
      let paint = data[j];
      around(j, (k) => {
        kept += label[k] === KEEP ? 1 : label[k] === CUT ? -1 : 0;
        if (!data[j] && label[k] === KEEP) paint = color[k];
      });
      return [kept >= 0 ? KEEP : CUT, paint];
    });
    next.forEach((j, k) => {
      [label[j], color[j]] = said[k];
      if (label[j] === CUT) touched(j);
    });
    edge = next;
  }
  return { label, color, worked: { lo, hi } };
}

/** How many cells in any box are not simply kept and the usual colour. */
function tally(n, label, color, main) {
  const m = n + 1;
  const sum = new Uint32Array(m * m * m);
  for (let z = 0; z < n; z++) {
    for (let y = 0; y < n; y++) {
      let row = 0;
      for (let x = 0; x < n; x++) {
        const i = x + y * n + z * n * n;
        if (label[i] === CUT || (label[i] === KEEP && color[i] !== main)) row++;
        const at = (x + 1) + (y + 1) * m + (z + 1) * m * m;
        sum[at] = row + sum[at - m] + sum[at - m * m] - sum[at - m - m * m];
      }
    }
  }
  const s = (x, y, z) => sum[x + y * m + z * m * m];
  return (x0, y0, z0, x1, y1, z1) => (
    s(x1, y1, z1) - s(x0, y1, z1) - s(x1, y0, z1) - s(x1, y1, z0)
    + s(x0, y0, z1) + s(x0, y1, z0) + s(x1, y0, z0) - s(x0, y0, z0));
}

/** A flat piece in two, along a line of the grid. */
function split(piece, axis, at) {
  const below = [];
  const above = [];
  const last = piece.length - 1;
  for (let i = 0; i <= last; i++) {
    const p = piece[i];
    const q = piece[i === last ? 0 : i + 1];
    const a = p[axis] - at;
    const b = q[axis] - at;
    if (a <= 0) below.push(p);
    if (a >= 0) above.push(p);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
      const f = a / (a - b);
      const cut = [
        p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f,
        p[3] + (q[3] - p[3]) * f, p[4] + (q[4] - p[4]) * f, p[5] + (q[5] - p[5]) * f,
      ];
      cut[axis] = at;
      below.push(cut);
      above.push(cut);
    }
  }
  return [below, above];
}

/** Collects triangles, in cells, with what each is painted. */
class Pile {
  constructor(n, size, palette) {
    Object.assign(this, { n, size, palette, used: 0, paints: new Map() });
    this.arrays = null;
    this._room(1 << 14);
  }

  _room(floats) {
    const old = this.arrays;
    this.arrays = {};
    for (const name of ['position', 'normal', 'color', 'cell', 'span']) {
      this.arrays[name] = new Float32Array(floats);
      if (old) this.arrays[name].set(old[name]);
    }
  }

  /** Flat and convex, corners in order; `[x, y, z, nx, ny, nz]` each. */
  piece(corners, paint, marked) {
    let c = this.paints.get(paint);
    if (!c) {
      c = new THREE.Color().setHex(this.palette.get(paint - 1)).toArray();
      this.paints.set(paint, c);
    }
    const { size, n } = this;
    const count = corners.length;
    if (this.used + count * 9 > this.arrays.position.length) this._room(this.arrays.position.length * 2);
    const { position, normal, color, cell, span } = this.arrays;
    let o = this.used;
    for (let k = 2; k < count; k++) {
      for (let v = 0; v < 3; v++) {
        const p = corners[v === 0 ? 0 : k - 2 + v];
        for (let a = 0; a < 3; a++, o++) {
          position[o] = p[a] / n;
          normal[o] = p[a + 3];
          color[o] = c[a];
          // The seams are cut into the plate. What is under it has none.
          if (!marked) continue;
          cell[o] = (p[a] / n - 0.5) * size[a];
          span[o] = Math.max(1e-3, size[a] / 2);
        }
      }
    }
    this.used = o;
  }

  geometry() {
    const geo = new THREE.BufferGeometry();
    for (const [name, array] of Object.entries(this.arrays)) {
      geo.setAttribute(name, new THREE.BufferAttribute(array.slice(0, this.used), 3));
    }
    return geo;
  }
}

/** The plate, less the parts of it with nothing behind them. */
function skin(pile, sheet, { n, label, color, main, strange }) {
  const { position: p, normal: m } = sheet;
  /** One piece, and the cells it lies on: `lo` up to `hi`. */
  const lay = (piece, x0, y0, z0, x1, y1, z1) => {
    if (piece.length < 3) return;
    if (!strange(x0, y0, z0, x1, y1, z1)) { pile.piece(piece, main, true); return; }
    const x = x1 - x0;
    const y = y1 - y0;
    const z = z1 - z0;
    if (x === 1 && y === 1 && z === 1) {
      const at = x0 + y0 * n + z0 * n * n;
      if (label[at] !== CUT) pile.piece(piece, color[at] || main, true);
    } else if (x >= y && x >= z) {
      const line = (x0 + x1) >> 1;
      const [below, above] = split(piece, 0, line);
      lay(below, x0, y0, z0, line, y1, z1);
      lay(above, line, y0, z0, x1, y1, z1);
    } else if (y >= z) {
      const line = (y0 + y1) >> 1;
      const [below, above] = split(piece, 1, line);
      lay(below, x0, y0, z0, x1, line, z1);
      lay(above, x0, line, z0, x1, y1, z1);
    } else {
      const line = (z0 + z1) >> 1;
      const [below, above] = split(piece, 2, line);
      lay(below, x0, y0, z0, x1, y1, line);
      lay(above, x0, y0, line, x1, y1, z1);
    }
  };
  const lo = [0, 0, 0];
  const hi = [0, 0, 0];
  for (let i = 0; i < p.length; i += 9) {
    const piece = [];
    for (let k = i; k < i + 9; k += 3) {
      piece.push([p[k] * n, p[k + 1] * n, p[k + 2] * n, m[k], m[k + 1], m[k + 2]]);
    }
    // Whose cells it lies on: the ones just under it.
    for (let a = 0; a < 3; a++) {
      const u = piece[0][a] - piece[0][a + 3] * 0.02;
      const v = piece[1][a] - piece[1][a + 3] * 0.02;
      const w = piece[2][a] - piece[2][a + 3] * 0.02;
      lo[a] = Math.max(0, Math.min(n - 1, Math.floor(Math.min(u, v, w))));
      hi[a] = Math.max(lo[a] + 1, Math.min(n, Math.ceil(Math.max(u, v, w))));
    }
    lay(piece, lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]);
  }
}

/** The side of a square that is inside, its edges found to within a hair. */
function trimmed(square, inside, n) {
  const isIn = square.map((p) => inside(p[0] / n, p[1] / n, p[2] / n));
  const out = [];
  square.forEach((p, i) => {
    const j = (i + 1) % 4;
    if (isIn[i]) out.push(p);
    if (isIn[i] === isIn[j]) return;
    let [a, b] = isIn[i] ? [p, square[j]] : [square[j], p];
    for (let k = 0; k < 10; k++) {
      const half = a.map((v, q) => (v + b[q]) / 2);
      if (inside(half[0] / n, half[1] / n, half[2] / n)) a = half; else b = half;
    }
    out.push(a);
  });
  return out;
}

/** What the chisel uncovered, and whatever has been built on. */
function walls(pile, vox, mask, inside, { n, label, color, main, worked }) {
  const { data } = vox;
  // Nothing stands further than one cell from something that was done.
  const lo = worked.lo.map((v) => Math.max(0, v - 1));
  const hi = worked.hi.map((v) => Math.min(n, v + 1));
  for (let d = 0; d < 3; d++) {
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const step = [1, n, n * n];
    const faces = new Int16Array(n * n);
    const whole = new Uint8Array(n * n);
    for (let k = lo[d] - 1; k < hi[d]; k++) {
      let any = false;
      for (let j = lo[v]; j < hi[v]; j++) {
        for (let i = lo[u]; i < hi[u]; i++) {
          const m = i + j * n;
          const b = i * step[u] + j * step[v] + (k + 1) * step[d];
          const a = b - step[d];
          const hasA = k >= 0;
          const hasB = k + 1 < n;
          const la = hasA ? label[a] : 0;
          const lb = hasB ? label[b] : 0;
          const builtA = hasA && data[a] && !mask[a];
          const builtB = hasB && data[b] && !mask[b];
          let face = 0;
          if (hasA && lb === CUT && la !== CUT) face = color[a] || main;
          else if (hasB && la === CUT && lb !== CUT) face = -(color[b] || main);
          else if (builtA && !(hasB && data[b])) face = data[a];
          else if (builtB && !(hasA && data[a])) face = -data[b];
          faces[m] = face;
          // Built on is all there. A wall may run out past the skin.
          whole[m] = face > 0 ? builtA : builtB;
          any ||= face !== 0;
        }
      }
      if (any) slab(k + 1, d, u, v, faces, whole);
    }
  }

  function slab(at, d, u, v, faces, whole) {
    const corner = (i, j, sign) => {
      const p = [0, 0, 0, 0, 0, 0];
      p[d] = at; p[u] = i; p[v] = j; p[d + 3] = sign;
      return p;
    };
    const known = new Int8Array((n + 1) * (n + 1));
    const isIn = (i, j) => {
      const o = i + j * (n + 1);
      if (!known[o]) {
        const p = corner(i, j, 1);
        known[o] = inside(p[0] / n, p[1] / n, p[2] / n) ? 1 : -1;
      }
      return known[o] > 0;
    };
    const square = (i, j, w, h, sign) => {
      const s = [corner(i, j, sign), corner(i + w, j, sign), corner(i + w, j + h, sign), corner(i, j + h, sign)];
      return sign > 0 ? s : s.reverse();
    };
    // Those on the rim first, one at a time and cut to it.
    for (let j = lo[v]; j < hi[v]; j++) {
      for (let i = lo[u]; i < hi[u]; i++) {
        const m = i + j * n;
        if (!faces[m] || whole[m]) continue;
        if (isIn(i, j) && isIn(i + 1, j) && isIn(i, j + 1) && isIn(i + 1, j + 1)) continue;
        pile.piece(trimmed(square(i, j, 1, 1, Math.sign(faces[m])), inside, n), Math.abs(faces[m]), false);
        faces[m] = 0;
      }
    }
    // And the rest in the largest oblongs they make.
    for (let j = lo[v]; j < hi[v]; j++) {
      for (let i = lo[u]; i < hi[u]; i++) {
        const m = i + j * n;
        const c = faces[m];
        if (!c) continue;
        let w = 1;
        while (i + w < n && faces[m + w] === c) w++;
        let h = 1;
        for (; j + h < n; h++) {
          let t = 0;
          while (t < w && faces[m + t + h * n] === c) t++;
          if (t < w) break;
        }
        for (let q = 0; q < h; q++) faces.fill(0, m + q * n, m + q * n + w);
        pile.piece(square(i, j, w, h, Math.sign(c)), Math.abs(c), false);
      }
    }
  }
}

/**
 * What there is in the grid: the usual colour, how much of the shape is left,
 * and the box the cells fill, in the very numbers their own mesh would have.
 */
function survey({ n, data }, mask) {
  const count = new Uint32Array(256);
  const lo = [n, n, n];
  const hi = [0, 0, 0];
  let all = 0;
  let left = 0;
  for (let z = 0, i = 0; z < n; z++) {
    for (let y = 0; y < n; y++) {
      let first = -1;
      let last = -1;
      for (let x = 0; x < n; x++, i++) {
        const v = data[i];
        if (mask[i]) all++;
        if (!v) continue;
        if (mask[i]) left++;
        count[v]++;
        if (first < 0) first = x;
        last = x;
      }
      if (first < 0) continue;
      lo[0] = Math.min(lo[0], first); hi[0] = Math.max(hi[0], last + 1);
      lo[1] = Math.min(lo[1], y); hi[1] = Math.max(hi[1], y + 1);
      lo[2] = Math.min(lo[2], z); hi[2] = z + 1;
    }
  }
  const inv = 1 / n;
  const at = (c) => new THREE.Vector3(...c.map((v) => Math.fround(v * inv)));
  return { main: count.indexOf(Math.max(...count)), left: left / all, box: new THREE.Box3(at(lo), at(hi)) };
}

/**
 * A carved or painted block, in the same 0..1 box its cells fill.
 *
 * @param {VoxelBlock} vox
 * @param {string} shape what it was cut to before anybody touched it
 * @param {number[]} size metres
 * @param {{get: (i: number) => number}} palette
 * @returns {THREE.BufferGeometry|null} null when there is too little left of
 *   the shape for its skin to mean anything, which is for its cells to draw
 */
export function carvedGeometry(vox, shape, size, palette) {
  const sheet = vox.solid ? sheetFor(shape, size) : null;
  if (!sheet) return null;
  const mask = originOf(vox, shape);
  const { main, left, box } = survey(vox, mask);
  if (left < 0.2) return null;

  const { n } = vox;
  const { label, color, worked } = labels(vox, mask, main);
  const job = { n, label, color, main, worked, strange: tally(n, label, color, main) };
  const pile = new Pile(n, size, palette);
  skin(pile, sheet, job);
  walls(pile, vox, mask, insideOf(shape, size), job);
  const geo = pile.geometry();
  geo.boundingBox = box;
  geo.computeBoundingSphere();
  return geo;
}
