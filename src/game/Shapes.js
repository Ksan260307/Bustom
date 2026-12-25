import * as THREE from 'three';
import { Random } from '../core/Random.js';

// ============================================================
//  Shapes three does not come with, that places are made out of.
//
//  Cover used to be boxes, cylinders and balls, as they come. A ball with a
//  photograph of rock on it is a ball. And everything lit in the game was a
//  thin box laid flat: fine from the side, where it is a line, and from
//  above, which is where a machine in this game spends half its time, a
//  glowing sheet the size of a room.
//
//  Nothing here changes what anything hides. A shape that stands in for a
//  plainer one keeps that one's bounding box, and the box is what the fight
//  is told about.
// ============================================================

const TAU = Math.PI * 2;

/** Triangles, given as corners, with one flat normal each. */
class Facets {
  constructor() {
    this.position = [];
    this.uv = [];
  }

  tri(a, b, c) {
    for (const p of [a, b, c]) this.position.push(p[0], p[1], p[2]);
    // Laid flat on whichever way this face mostly looks, in metres, so rock
    // has its bedding level all the way round and never stretched.
    const nx = Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]));
    const ny = Math.abs((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]));
    const nz = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    for (const p of [a, b, c]) {
      if (ny > nx && ny > nz) this.uv.push(p[0], p[2]);
      else this.uv.push(nx > nz ? p[2] : p[0], p[1]);
    }
    return this;
  }

  quad(a, b, c, d) { return this.tri(a, b, c).tri(a, c, d); }

  /** A box between two corners. */
  bar([x0, y0, z0], [x1, y1, z1]) {
    const p = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, c, d] of [
      [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4], [4, 5, 7, 6], [1, 0, 2, 3],
    ]) this.quad(p(a), p(b), p(c), p(d));
    return this;
  }

  /**
   * A strip along a line, lying on a surface.
   *
   * @param {number[][]} line places on the surface, as [u, v]
   * @param {number} width
   * @param {(u: number, v: number) => number[]} at where that is in space
   * @param {boolean} shut whether the last place joins the first
   */
  strip(line, width, at, shut = false) {
    const n = line.length;
    const w = width / 2;
    // Mitred, so a corner is a corner and not two ends lying across it.
    const side = (i) => {
      const a = line[shut ? (i + n - 1) % n : Math.max(0, i - 1)];
      const b = line[i];
      const c = line[shut ? (i + 1) % n : Math.min(n - 1, i + 1)];
      const unit = (p, q) => {
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      };
      const e = a === b ? unit(b, c) : unit(a, b);
      const f = b === c ? e : unit(b, c);
      const m = [-(e[1] + f[1]), e[0] + f[0]];
      const l = Math.hypot(m[0], m[1]) || 1;
      const k = w / Math.max(0.35, (m[0] * -e[1] + m[1] * e[0]) / l) / l;
      return [m[0] * k, m[1] * k];
    };
    for (let i = 0; i < (shut ? n : n - 1); i++) {
      const j = (i + 1) % n;
      const [p, q, s, t] = [line[i], line[j], side(i), side(j)];
      this.quad(at(p[0] - s[0], p[1] - s[1]), at(q[0] - t[0], q[1] - t[1]),
        at(q[0] + t[0], q[1] + t[1]), at(p[0] + s[0], p[1] + s[1]));
    }
    return this;
  }

  /** @param {THREE.Box3} [box] what to say this is as big as */
  geometry(box = null) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    g.userData.metres = true;
    if (box) g.boundingBox = box.clone();
    return g;
  }
}

/** How big a plain shape would have been. */
function boxOf(geometry) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox.clone();
  geometry.dispose();
  return box;
}

const seedOf = (...n) => n.reduce((h, v) => Math.imul(h ^ Math.round(v * 977), 0x01000193), 0x51ed) >>> 0;

// ------------------------------------------------------------ light

/** The outline of a flat rectangle, instead of the rectangle. */
export function frame(w, d, tall = 0.34, thick = 0.3) {
  const f = new Facets();
  const [x, z, y] = [w / 2, d / 2, tall / 2];
  const t = Math.min(thick, x * 0.5, z * 0.5);
  f.bar([-x, -y, -z], [x, y, -z + t]).bar([-x, -y, z - t], [x, y, z]);
  f.bar([-x, -y, -z + t], [-x + t, y, z - t]).bar([x - t, -y, -z + t], [x, y, z - t]);
  return f.geometry();
}

/** The same for something round. */
export function hoop(r, tall = 0.34, thick = 0.24, seg = 24) {
  const f = new Facets();
  const y = tall / 2;
  const at = (i, k, h) => [Math.cos((i / seg) * TAU) * k, h, Math.sin((i / seg) * TAU) * k];
  const n = r - Math.min(thick, r * 0.5);
  for (let i = 0; i < seg; i++) {
    const j = i + 1;
    f.quad(at(j, r, -y), at(i, r, -y), at(i, r, y), at(j, r, y));
    f.quad(at(j, r, y), at(i, r, y), at(i, n, y), at(j, n, y));
    f.quad(at(i, r, -y), at(j, r, -y), at(j, n, -y), at(i, n, -y));
  }
  return f.geometry();
}

/** Cells of something, seen by the lines between them. */
export function grille(w, d, across, thick = 0.09, tall = 0.06) {
  const f = new Facets();
  const [x, z, y] = [w / 2, d / 2, tall / 2];
  for (let i = 0; i <= across; i++) {
    const at = -x + (w * i) / across;
    f.bar([at - thick / 2, -y, -z], [at + thick / 2, y, z]);
  }
  for (const at of [-z, 0, z]) f.bar([-x, -y, at - thick / 2], [x, y, at + thick / 2]);
  return f.geometry();
}

/**
 * A line of light up each face of a block, the way the machines have them:
 * straight, one turn at forty-five degrees, straight, and a mark at the end.
 */
export function traces(w, h, d, wide = 0.16) {
  const f = new Facets();
  const out = 0.03;
  const faces = [
    [w, (u, v) => [u, v, d / 2 + out]], [w, (u, v) => [-u, v, -d / 2 - out]],
    [d, (u, v) => [w / 2 + out, v, -u]], [d, (u, v) => [-w / 2 - out, v, u]],
  ];
  faces.forEach(([span, at], i) => {
    // Handed, so that going round a corner the pattern carries on.
    const s = i < 2 ? 1 : -1;
    const [a, b] = [span * 0.34 * s, span * 0.12 * s];
    const turn = Math.min(h * 0.62, h - Math.abs(a - b) - 0.6);
    f.strip([[a, h * 0.06], [a, turn], [b, turn + Math.abs(a - b)], [b, h * 0.9]], wide, at);
    f.strip([[-a, h * 0.42], [-a, h * 0.94]], wide, at);
    const m = Math.min(0.55, span * 0.12);
    f.strip([[-a - m, h * 0.42 - m], [-a, h * 0.42 - m * 2], [-a + m, h * 0.42 - m], [-a, h * 0.42]], wide, at, true);
  });
  return f.geometry();
}

/** The posts and rails a container is built out of. */
export function cage(w, h, d, thick = 0.26, proud = 0.06) {
  const f = new Facets();
  const [x, z] = [w / 2 + proud, d / 2 + proud];
  const t = Math.min(thick, w * 0.2, d * 0.2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [a, b] = [sx * x, sx * (x - t)];
      const [c, e] = [sz * z, sz * (z - t)];
      f.bar([Math.min(a, b), 0, Math.min(c, e)], [Math.max(a, b), h, Math.max(c, e)]);
    }
  }
  for (const y of [0, h - t]) {
    for (const s of [-1, 1]) {
      const [a, b] = [s * z, s * (z - t)];
      f.bar([-x + t, y, Math.min(a, b)], [x - t, y + t, Math.max(a, b)]);
      const [c, e] = [s * x, s * (x - t)];
      f.bar([Math.min(c, e), y, -z + t], [Math.max(c, e), y + t, z - t]);
    }
  }
  return f.geometry();
}

// ------------------------------------------------------------ landing pads

const PAD = 1.2;

/**
 * Something to land on: a slab with its underside cut away.
 *
 * It was a plank, and from below, which is where you see one from while you
 * are deciding whether to go up, a black square. The collider is the plank
 * still.
 *
 * @returns {{deck: THREE.BufferGeometry, light: THREE.BufferGeometry}}
 */
export function pad(half) {
  const [s, y] = [half, PAD / 2];
  const deck = new Facets();
  const ring = (r, at) => [[-r, at, -r], [r, at, -r], [r, at, r], [-r, at, r]];
  const top = ring(s, y);
  const lip = ring(s, y - 0.5);
  const keel = ring(s * 0.62, -y + 0.12);
  const pit = ring(s * 0.44, -y + 0.42);
  deck.quad(top[3], top[2], top[1], top[0]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    deck.quad(top[i], top[j], lip[j], lip[i]);
    deck.quad(lip[i], lip[j], keel[j], keel[i]);
    deck.quad(keel[i], keel[j], pit[j], pit[i]);
  }
  deck.quad(pit[0], pit[1], pit[2], pit[3]);

  const light = new Facets();
  // Round the lip, where the edge is.
  const [o, n] = [s * 1.02, s * 1.02 - Math.min(0.5, s * 0.1)];
  light.bar([-o, 0.24, -o], [o, 0.44, -n]).bar([-o, 0.24, n], [o, 0.44, o]);
  light.bar([-o, 0.24, -n], [-n, 0.44, n]).bar([n, 0.24, -n], [o, 0.44, n]);
  // Four corners and a diamond on the top: somewhere to put your feet.
  const up = (u, v) => [u, y + 0.02, -v];
  const c = s * 0.72;
  for (let q = 0; q < 4; q++) {
    const [co, si] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q];
    const turn = (u, v) => up(u * co - v * si, u * si + v * co);
    light.strip([[c, c * 0.62], [c, c], [c * 0.62, c]], 0.16, turn);
  }
  light.strip([[s * 0.24, 0], [0, s * 0.24], [-s * 0.24, 0], [0, -s * 0.24]], 0.16, up, true);
  // And what is holding it up.
  const down = (u, v) => [u, -y + 0.38, v];
  const k = s * 0.3;
  light.strip([[k, k], [-k, k], [-k, -k], [k, -k]], 0.3, down, true);
  return {
    deck: deck.geometry(boxOf(new THREE.BoxGeometry(s * 2, PAD, s * 2))),
    light: light.geometry(),
  };
}

// ------------------------------------------------------------ rock

/**
 * A standing rock, in the layers it was laid down in.
 *
 * Each layer has worn back a different amount, so it is a stack of ledges
 * rather than a cone; and the same corners run up through all of them,
 * because a crack does not stop at a bedding plane.
 *
 * `seg` is how many sides the cylinder it stands in for had. Nothing is drawn
 * with it; six sides and seven do not have the same bounding box.
 */
export function crag(top, bottom, h, seg = 7) {
  const rng = new Random(seedOf(top, bottom, h));
  const sides = 9;
  const f = new Facets();
  const corner = Array.from({ length: sides }, () => rng.range(0.80, 1));
  const layers = Math.max(3, Math.min(8, Math.round(h / 2.6)));
  const cuts = [0];
  for (let i = 1; i < layers; i++) cuts.push((i + rng.range(-0.32, 0.32)) / layers);
  cuts.push(1);
  const ring = (t, worn, tilt = 0) => corner.map((k, i) => {
    const a = (i / sides) * TAU;
    const r = (bottom + (top - bottom) * t) * k * worn;
    return [Math.cos(a) * r, (t - 0.5) * h - tilt * (1 + Math.cos(a + 1.1)) * 0.5, Math.sin(a) * r];
  });
  const wrap = (low, high) => {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      f.quad(low[j], low[i], high[i], high[j]);
    }
  };
  let last = null;
  for (let l = 0; l < layers; l++) {
    const worn = l === 0 ? 1 : rng.range(0.84, 1);
    const low = ring(cuts[l], worn);
    const crown = l === layers - 1;
    const high = ring(cuts[l + 1] * (crown ? 1 : 0.995), worn * 0.95, crown ? h * 0.05 : 0);
    if (last) wrap(last, low);
    wrap(low, high);
    last = high;
  }
  const mid = [0, h / 2 - h * 0.012, 0];
  for (let i = 0; i < sides; i++) f.tri(mid, last[(i + 1) % sides], last[i]);
  return f.geometry(boxOf(new THREE.CylinderGeometry(top, bottom, h, seg)));
}

/** A lump of rock: something round with its corners knocked off. */
export function boulder(rad, cuts = 12) {
  const rng = new Random(seedOf(rad, cuts));
  const ico = new THREE.IcosahedronGeometry(rad, 3);
  const planes = Array.from({ length: cuts }, (_, i) => {
    // Even round the ball, then nudged: left to chance they bunch, and one
    // side comes out a ball after all.
    const y = 1 - (2 * (i + 0.5)) / cuts + rng.range(-0.12, 0.12);
    const a = i * 2.39996 + rng.range(-0.3, 0.3);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    return [Math.cos(a) * r, y, Math.sin(a) * r, rad * rng.range(0.72, 0.88)];
  });
  const p = ico.attributes.position;
  const f = new Facets();
  const at = (i) => {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    for (const [x, y, z, d] of planes) {
      const over = v[0] * x + v[1] * y + v[2] * z - d;
      if (over > 0) { v[0] -= x * over; v[1] -= y * over; v[2] -= z * over; }
    }
    return v;
  };
  for (let i = 0; i < p.count; i += 3) f.tri(at(i), at(i + 1), at(i + 2));
  ico.dispose();
  return f.geometry(boxOf(new THREE.SphereGeometry(rad, 12, 9)));
}

/** A slab that came off something, with its edges broken. */
export function slab(w, h, d) {
  const rng = new Random(seedOf(w, h, d));
  const f = new Facets();
  const cut = Math.min(w, d) * 0.3;
  const plan = [
    [-w / 2 + cut * rng.range(0.4, 1.4), -d / 2], [w / 2 - cut, -d / 2],
    [w / 2, -d / 2 + cut * rng.range(0.5, 1.2)], [w / 2, d / 2 - cut * 0.6],
    [w / 2 - cut * rng.range(0.6, 1.8), d / 2], [-w / 2 + cut * 0.5, d / 2],
    [-w / 2, d / 2 - cut], [-w / 2, -d / 2 + cut * 0.7],
  ];
  const levels = [[-0.5, 1], [-0.18, 0.97], [-0.17, 0.9], [0.24, 0.94], [0.25, 0.85], [0.5, 0.8]];
  const lean = rng.range(-0.06, 0.06) * w;
  const rings = levels.map(([y, k]) => plan.map(([x, z]) => [
    x * k + lean * Math.max(0, y),
    y * h - (y > 0.4 ? (h * 0.12 * (x / w + 0.5)) : 0),
    z * k,
  ]));
  for (let l = 1; l < rings.length; l++) {
    for (let i = 0; i < plan.length; i++) {
      const j = (i + 1) % plan.length;
      f.quad(rings[l - 1][j], rings[l - 1][i], rings[l][i], rings[l][j]);
    }
  }
  const lid = rings[rings.length - 1];
  const mid = lid.reduce((m, q) => m.map((v, i) => v + q[i] / lid.length), [0, 0, 0]);
  for (let i = 0; i < lid.length; i++) f.tri(mid, lid[(i + 1) % lid.length], lid[i]);
  return f.geometry(boxOf(new THREE.BoxGeometry(w, h, d)));
}

/**
 * Salt, standing up: six-sided, chisel-topped, and never one on its own.
 *
 * The big one is the cover. The small ones lean out of its foot, inside the
 * width it already had.
 */
export function crystal(top, bottom, h, seg = 7) {
  const rng = new Random(seedOf(top, bottom, h, 6));
  const f = new Facets();
  const spike = (x, z, r, tall, leanX, leanZ, turn, foot = -h / 2) => {
    const n = 6;
    const ring = (t, k, chisel = 0) => Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU + turn;
      const c = Math.cos(a) * r * k;
      const s = Math.sin(a) * r * k * 0.86;
      return [
        x + c + leanX * t,
        foot + t * tall - chisel * (1 + Math.cos(a - turn + 0.5)) * 0.5,
        z + s + leanZ * t,
      ];
    });
    const rings = [ring(0, 1), ring(0.7, 0.86), ring(0.86, 0.62, tall * 0.16), ring(1, 0.16)];
    for (let l = 1; l < rings.length; l++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        f.quad(rings[l - 1][j], rings[l - 1][i], rings[l][i], rings[l][j]);
      }
    }
    const lid = rings[3];
    for (let i = 1; i < n - 1; i++) f.tri(lid[0], lid[i + 1], lid[i]);
  };
  const wide = Math.max(top, bottom);
  spike(0, 0, wide * 0.8, h, 0, 0, rng.range(0, 1));
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.range(-0.4, 0.4);
    const r = wide * rng.range(0.24, 0.4);
    const d = wide * 0.62;
    const out = wide * rng.range(0.1, 0.28);
    spike(Math.cos(a) * d, Math.sin(a) * d, r, h * rng.range(0.28, 0.62),
      Math.cos(a) * out, Math.sin(a) * out, rng.range(0, 1));
  }
  return f.geometry(boxOf(new THREE.CylinderGeometry(top, bottom, h, seg)));
}

// ------------------------------------------------------------ surfaces

/** How far across and up each face of a plain shape is, in metres. */
function spans(geometry, scale) {
  const p = geometry.parameters ?? {};
  switch (geometry.type) {
    case 'BoxGeometry': {
      const [w, h, d] = [p.width * scale.x, p.height * scale.y, p.depth * scale.z];
      const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
      return (i) => faces[Math.floor(i / 4)];
    }
    case 'CylinderGeometry': {
      const r = Math.max(p.radiusTop, p.radiusBottom) * scale.x;
      const side = (p.radialSegments + 1) * (p.heightSegments + 1);
      return (i) => (i < side ? [r * TAU, p.height * scale.y] : [r * 2, r * 2]);
    }
    case 'SphereGeometry': {
      const r = p.radius * scale.x;
      return () => [r * p.phiLength, r * p.thetaLength];
    }
    case 'TorusGeometry':
      return () => [p.radius * TAU * scale.x, p.tube * TAU * scale.x];
    default:
      return () => [1, 1];
  }
}

/**
 * Say how big the picture on a surface is, instead of stretching one across
 * every face there is.
 *
 * A texture was laid once over each face whatever its size, so a window in
 * the city was a metre and a half wide on one tower and four on the next,
 * and stood on its side along the edge of a roof.
 *
 * @param {THREE.Mesh} mesh
 * @param {number[]} tile metres across and up that one copy covers
 * @param {number[]|null} flat where to look for anything facing up or down
 */
export function fitSurface(mesh, tile, flat = null) {
  const g = mesh.geometry;
  if (g.userData.fitted) return mesh;
  g.userData.fitted = true;
  const { uv, normal } = g.attributes;
  const of = g.userData.metres ? () => [1, 1] : spans(g, mesh.scale);
  for (let i = 0; i < uv.count; i++) {
    if (flat && Math.abs(normal.getY(i)) > 0.7) uv.setXY(i, flat[0], flat[1]);
    else {
      const [u, v] = of(i);
      uv.setXY(i, (uv.getX(i) * u) / tile[0], (uv.getY(i) * v) / tile[1]);
    }
  }
  return mesh;
}
