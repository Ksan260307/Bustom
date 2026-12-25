import * as THREE from 'three';
import { SHAPE, shapeMask } from './Shapes.js';

// ============================================================
//  What a block that nobody has carved is drawn as.
//
//  A block IS a voxel grid, and until somebody takes a chisel to it that
//  grid is one of twenty known shapes. Drawing it cell by cell put a
//  staircase on every curve: a thigh was a stack of thirty-two discs, and a
//  whole machine of them read as a wooden doll. The note at the top of
//  Shapes.js argues that a smooth sphere would look out of place beside
//  voxels. Beside a voxel somebody CUT, it would. There are none of those in
//  a machine until its builder makes some, and then they are the point.
//
//  So: a plate with its edges broken, cut to the metre rather than to the
//  cell, because a chamfer that stretches with the block is a wide one on a
//  big part and none at all on a small one.
//
//  Design notes:
//
//  - NOTHING ELSE KNOWS. Mass, hits, carving, saving and share codes all
//    read the grid, which has not changed.
//  - THE BOX IS THE SAME BOX. How high a machine rides comes off the bounds
//    of what is drawn, so every shape here fills 0..1 exactly as its cells do.
//  - IT IS ALSO THE CHEAP ONE. STRIDER was 41,000 triangles of staircase.
// ============================================================

/** How far an edge is broken, for the thinnest way through a part. */
const chamferOf = (h) => Math.min(0.07, Math.max(0.01, Math.min(h[0], h[1], h[2]) * 0.13));

/** Half-spaces `a.x <= d`, in the -1..1 the shapes are written in. */
const SIDES = [
  [1, 0, 0, 1], [-1, 0, 0, 1], [0, 1, 0, 1], [0, -1, 0, 1], [0, 0, 1, 1], [0, 0, -1, 1],
];
const corners = (d) => [1, -1].flatMap((x) => [1, -1].flatMap(
  (y) => [1, -1].map((z) => [x, y, z, d]),
));
const S3 = Math.sqrt(3) / 2;
const SOLIDS = {
  [SHAPE.BOX]: SIDES,
  [SHAPE.BEVEL]: [...SIDES, ...corners(2.47)],
  [SHAPE.HEX]: [...SIDES, [S3, 0, 0.5, 1], [-S3, 0, 0.5, 1], [S3, 0, -0.5, 1], [-S3, 0, -0.5, 1]],
  [SHAPE.OCTA]: corners(1),
  [SHAPE.PYRAMID]: [[0, -1, 0, 1], [1, 0.5, 0, 0.5], [-1, 0.5, 0, 0.5], [0, 0.5, 1, 0.5], [0, 0.5, -1, 0.5]],
  [SHAPE.TETRA]: [[1, 1, 1, 1], [1, -1, -1, 1], [-1, 1, -1, 1], [-1, -1, 1, 1]],
  [SHAPE.WEDGE]: [[1, 0, 0, 1], [-1, 0, 0, 1], [0, -1, 0, 1], [0, 0, 1, 1], [0, 1, -1, 0]],
  [SHAPE.PRISM]: [[0, 0, 1, 1], [0, 0, -1, 1], [0, -1, 0, 1], [1, 0.5, 0, 0.5], [-1, 0.5, 0, 0.5]],
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/**
 * The face plane `i` has left once every other plane has had its cut, as
 * corners in order. `by[k]` is the plane that made the edge from corner k.
 */
function faceOf(planes, i) {
  const { n, d } = planes[i];
  const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = cross(n, u);
  const far = 1e3;
  let pts = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [0, 1, 2].map(
    (k) => n[k] * d + u[k] * a * far + v[k] * b * far,
  ));
  let by = [-1, -1, -1, -1];
  for (let j = 0; j < planes.length && pts.length; j++) {
    if (j === i) continue;
    const side = pts.map((p) => dot(p, planes[j].n) - planes[j].d);
    if (side.every((s) => s <= 1e-7)) continue;
    const outP = [];
    const outBy = [];
    for (let k = 0; k < pts.length; k++) {
      const m = (k + 1) % pts.length;
      const a = side[k];
      const b = side[m];
      if (a <= 1e-7) { outP.push(pts[k]); outBy.push(by[k]); }
      if ((a <= 1e-7) !== (b <= 1e-7)) {
        const f = a / (a - b);
        outP.push([0, 1, 2].map((q) => pts[k][q] + (pts[m][q] - pts[k][q]) * f));
        // Leaving, the edge that follows runs along the plane that cut it.
        outBy.push(a <= 1e-7 ? j : by[k]);
      }
    }
    pts = outP;
    by = outBy;
  }
  return { pts, by };
}

/** Every face of a flat-sided solid once its edges are broken, in metres. */
function brokenPlanes(spec, h) {
  const planes = spec.map(([a, b, c, d]) => {
    const n = [a / h[0], b / h[1], c / h[2]];
    const l = Math.hypot(...n);
    return { n: [n[0] / l, n[1] / l, n[2] / l], d: d / l };
  });
  // Against how deep the solid really is: an octahedron is a good deal
  // thinner than the box it comes in.
  const cut = Math.min(chamferOf(h), 0.1 * Math.min(...planes.map((p) => p.d)));
  const broken = [];
  planes.forEach((plane, i) => {
    const { pts, by } = faceOf(planes, i);
    pts.forEach((p, k) => {
      const j = by[k];
      // Once per edge, and not where two faces barely turn.
      if (j <= i || dot(plane.n, planes[j].n) > 0.9) return;
      const n = unit([0, 1, 2].map((q) => plane.n[q] + planes[j].n[q]));
      broken.push({ n, d: dot(n, p) - cut });
    });
  });
  return [...planes, ...broken];
}

/** A solid with flat faces, its edges broken. `h` is half its size, in metres. */
function solid(out, spec, h) {
  const all = brokenPlanes(spec, h);
  all.forEach((plane, i) => {
    const { pts } = faceOf(all, i);
    for (let k = 2; k < pts.length; k++) {
      for (const p of [pts[0], pts[k - 1], pts[k]]) out.metre(p, plane.n, h);
    }
  });
}

/** Points along a curve; a corner in the outline is where one run ends. */
const arc = (n, at) => Array.from({ length: n + 1 }, (_, i) => at(i / n));

/** Outlines to spin, bottom to top, `[radius, height]` in -1..1. */
const TURNED = {
  [SHAPE.SPHERE]: () => [arc(9, (t) => [Math.sin(t * Math.PI), -Math.cos(t * Math.PI)])],
  [SHAPE.CAPSULE]: () => [[
    ...arc(5, (t) => [Math.sin(t * Math.PI / 2), -0.5 - 0.5 * Math.cos(t * Math.PI / 2)]),
    ...arc(5, (t) => [Math.cos(t * Math.PI / 2), 0.5 + 0.5 * Math.sin(t * Math.PI / 2)]),
  ]],
  [SHAPE.CYLINDER]: (r, y) => [
    [[0, -1], [1 - r, -1]], [[1 - r, -1], [1, -1 + y]], [[1, -1 + y], [1, 1 - y]],
    [[1, 1 - y], [1 - r, 1]], [[1 - r, 1], [0, 1]],
  ],
  [SHAPE.DOME]: () => [
    [[0, -1], [1, -1]], arc(7, (t) => [Math.cos(t * Math.PI / 2), -1 + 2 * Math.sin(t * Math.PI / 2)]),
  ],
  [SHAPE.CONE]: () => [[[0, -1], [1, -1]], [[1, -1], [0, 1]]],
  [SHAPE.FRUSTUM]: (r, y) => [
    [[0, -1], [1 - r, -1]], [[1 - r, -1], [1 - y * 0.25, -1 + y]],
    [[1 - y * 0.25, -1 + y], [0.5 + y * 0.25, 1 - y]],
    [[0.5 + y * 0.25, 1 - y], [0.5 - r, 1]], [[0.5 - r, 1], [0, 1]],
  ],
  [SHAPE.TUBE]: (r, y) => [
    [[0.5 + r, -1], [1 - r, -1]], [[1 - r, -1], [1, -1 + y]], [[1, -1 + y], [1, 1 - y]],
    [[1, 1 - y], [1 - r, 1]], [[1 - r, 1], [0.5 + r, 1]],
    [[0.5 + r, 1], [0.5, 1 - y]], [[0.5, 1 - y], [0.5, -1 + y]], [[0.5, -1 + y], [0.5 + r, -1]],
  ],
  [SHAPE.TORUS]: () => [arc(10, (t) => [
    0.72 + 0.28 * Math.cos(t * Math.PI * 2), Math.sin(t * Math.PI * 2),
  ])],
  [SHAPE.DISH]: () => {
    const outer = Math.acos(-0.35);
    const inner = Math.acos(-0.35 / Math.sqrt(0.38));
    return [
      arc(7, (t) => [Math.sin(t * outer), -Math.cos(t * outer)]),
      [[Math.sin(outer), 0.35], [Math.sqrt(0.38) * Math.sin(inner), 0.35]],
      arc(5, (t) => [
        Math.sqrt(0.38) * Math.sin((1 - t) * inner), -Math.sqrt(0.38) * Math.cos((1 - t) * inner),
      ]),
    ];
  },
};

function turned(out, outline, h) {
  const wide = Math.max(h[0], h[2]);
  const sides = Math.round(Math.min(20, Math.max(10, 9 + wide * 9)) / 2) * 2;
  const cut = chamferOf(h);
  const runs = outline(
    Math.min(0.3, cut / Math.min(h[0], h[2])), Math.min(0.6, cut / h[1]),
  );
  for (const run of runs) {
    // Which way each point faces: across the outline either side of it.
    const facing = run.map((_, i) => {
      const a = run[Math.max(0, i - 1)];
      const b = run[Math.min(run.length - 1, i + 1)];
      const l = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1;
      return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
    });
    const at = (i, s) => {
      const c = Math.cos((s / sides) * Math.PI * 2);
      const z = Math.sin((s / sides) * Math.PI * 2);
      return [
        [run[i][0] * c, run[i][1], run[i][0] * z],
        [facing[i][0] * c, facing[i][1], facing[i][0] * z],
      ];
    };
    for (let i = 0; i + 1 < run.length; i++) {
      for (let s = 0; s < sides; s++) {
        const [a, b, c, d] = [at(i, s), at(i + 1, s), at(i + 1, s + 1), at(i, s + 1)];
        if (run[i][0] > 1e-6) for (const p of [a, c, d]) out.box(p[0], p[1]);
        if (run[i + 1][0] > 1e-6) for (const p of [a, b, c]) out.box(p[0], p[1]);
      }
    }
  }
}

/** An outline pushed through along one axis: `put(u, v, w)` says which. */
function extruded(out, outline, put) {
  const pts = outline.map(([x, y]) => new THREE.Vector2(x, y));
  if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(pts, [])) {
    for (const w of [1, -1]) {
      for (const p of w > 0 ? [i, j, k] : [i, k, j]) {
        out.box(put(pts[p].x, pts[p].y, w), put(0, 0, w));
      }
    }
  }
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const n = put(b.y - a.y, a.x - b.x, 0);
    const [p, q, r, s] = [put(a.x, a.y, -1), put(b.x, b.y, -1), put(b.x, b.y, 1), put(a.x, a.y, 1)];
    for (const c of [p, q, r, p, r, s]) out.box(c, n);
  });
}

function stair() {
  const pts = [[-1, -1], [1, -1]];
  for (let i = 3; i >= 0; i--) pts.push([i / 2 - 0.5, i / 2 - 0.5], [i / 2 - 1, i / 2 - 0.5]);
  return pts;
}

function arch() {
  const pts = [[-1, -1], [-0.55, -1]];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (1 - i / 10);
    pts.push([0.55 * Math.cos(a), 0.55 * Math.sin(a)]);
  }
  return [...pts, [0.55, -1], [1, -1], [1, 1], [-1, 1]];
}

/** Collects loose triangles in the 0..1 box, checking which way each faces. */
class Sheet {
  constructor() { this.position = []; this.normal = []; }

  box(p, n) {
    this.position.push((p[0] + 1) / 2, (p[1] + 1) / 2, (p[2] + 1) / 2);
    this.normal.push(...unit(n));
    if (this.position.length % 9 === 0) this._face();
  }

  /** The same, given in metres. A normal goes back through the stretch. */
  metre(p, n, h) {
    this.box([p[0] / h[0], p[1] / h[1], p[2] / h[2]], [n[0] * h[0], n[1] * h[1], n[2] * h[2]]);
  }

  /** Turn the triangle just finished over if it was wound inside out. */
  _face() {
    const { position: p, normal: m } = this;
    const o = p.length - 9;
    const e = [p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]];
    const f = [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]];
    const g = [m[o] + m[o + 3] + m[o + 6], m[o + 1] + m[o + 4] + m[o + 7], m[o + 2] + m[o + 5] + m[o + 8]];
    if (dot(cross(e, f), g) >= 0) return;
    for (const a of [p, m]) {
      for (let i = 0; i < 3; i++) [a[o + 3 + i], a[o + 6 + i]] = [a[o + 6 + i], a[o + 3 + i]];
    }
  }
}

const cache = new Map();
/** Every part of every machine in the game is under four hundred. */
const CACHE_MOST = 1500;

/**
 * Is this point inside what is drawn? In the block's own 0..1.
 *
 * The flat-sided ones by their planes, chamfers and all. The rest by the
 * rule their cells were cut to, which is the curve the cells are steps of.
 *
 * @returns {(x: number, y: number, z: number) => boolean}
 */
export function insideOf(shape, size) {
  if (SOLIDS[shape]) {
    const h = size.map((s) => Math.max(1e-3, s / 2));
    // Four numbers a plane, already in 0..1: it is asked some thousands of
    // times for one stroke of a chisel.
    const all = brokenPlanes(SOLIDS[shape], h).flatMap(({ n, d }) => [
      n[0] * 2 * h[0], n[1] * 2 * h[1], n[2] * 2 * h[2],
      d + 1e-6 + n[0] * h[0] + n[1] * h[1] + n[2] * h[2],
    ]);
    return (x, y, z) => {
      for (let i = 0; i < all.length; i += 4) {
        if (x * all[i] + y * all[i + 1] + z * all[i + 2] > all[i + 3]) return false;
      }
      return true;
    };
  }
  const mask = shapeMask(shape);
  return (x, y, z) => mask(x * 2 - 1, y * 2 - 1, z * 2 - 1);
}

/** The triangles of one shape at one size, or null for one it does not know. */
export function sheetFor(shape, size) {
  const key = `${shape}|${size.map((s) => s.toFixed(3)).join('|')}`;
  let had = cache.get(key);
  if (had) return had;
  const h = size.map((s) => Math.max(1e-3, s / 2));
  const out = new Sheet();
  if (SOLIDS[shape]) solid(out, SOLIDS[shape], h);
  else if (TURNED[shape]) turned(out, TURNED[shape], h);
  else if (shape === SHAPE.STAIR) extruded(out, stair(), (u, v, w) => [w, v, u]);
  else if (shape === SHAPE.ARCH) extruded(out, arch(), (u, v, w) => [u, v, w]);
  else if (shape === SHAPE.CROSS) {
    for (const long of [0, 1, 2]) {
      const bar = [0, 1, 2].map((i) => (i === long ? 1 : 0.35));
      const one = new Sheet();
      solid(one, SOLIDS[SHAPE.BOX], h.map((v, i) => v * bar[i]));
      for (let i = 0; i < one.position.length; i++) {
        out.position.push(0.5 + (one.position[i] - 0.5) * bar[i % 3]);
        out.normal.push(one.normal[i] / bar[i % 3]);
      }
    }
  } else return null;
  const position = new Float32Array(out.position);
  const cell = new Float32Array(position.length);
  const span = new Float32Array(position.length);
  for (let i = 0; i < position.length; i++) {
    cell[i] = (position[i] - 0.5) * size[i % 3];
    span[i] = h[i % 3];
  }
  had = { position, normal: new Float32Array(out.normal), cell, span };
  if (cache.size >= CACHE_MOST) cache.delete(cache.keys().next().value);
  cache.set(key, had);
  return had;
}

/**
 * A block nobody has carved, in the same 0..1 box its cells would fill.
 *
 * `cell` and `span` say where on the part each point is and how big the part
 * is, in metres, which is what its markings are drawn from. See Livery.js.
 *
 * @param {string} shape
 * @param {number[]} size   metres
 * @param {number} [hex]    paint
 * @returns {THREE.BufferGeometry|null} null for a shape it does not know
 */
export function armourGeometry(shape, size, hex = 0xffffff) {
  const sheet = sheetFor(shape, size);
  if (!sheet) return null;
  const color = new Float32Array(sheet.position.length);
  const c = new THREE.Color(hex);
  for (let i = 0; i < color.length; i += 3) c.toArray(color, i);
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'cell', 'span']) {
    geo.setAttribute(name, new THREE.BufferAttribute(sheet[name], 3));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  // The box it stands in, not the box it was trimmed to: breaking an edge
  // must not change how high a machine rides.
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), Math.sqrt(3) / 2);
  return geo;
}
