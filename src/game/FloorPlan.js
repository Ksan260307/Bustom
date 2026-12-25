import * as THREE from 'three';
import { Random } from '../core/Random.js';

// ============================================================
//  What is on the floor.
//
//  Half of every frame is floor, and it was one photograph of a hand's
//  width of concrete, tiled. That tells you how big a machine is and nothing
//  else: the city had no streets in it, the yard had no aisles marked, the
//  Moon had not one crater, and the only thing that said which way you were
//  facing was the furniture.
//
//  So each place has a plan, drawn once over the whole of it: where the
//  roads go, where the rails are, where water used to run. One picture, with
//  three things in it, because they are read together and a read of a picture
//  is most of what this costs.
//
//    red    lines of light. Drawn soft and sharpened where they are read, so
//           a line is as crisp two metres off as it is at a hundred
//    green  how light the ground is, half being as it was. Relief is in here
//           too: the sun in this game never moves, so a hollow is a drawing
//    blue   paint, laid on by somebody and mostly worn off since
//
//  Output only. Nothing here is asked about by anything that decides a fight.
// ============================================================

/** Texels a side. Twenty centimetres of city, thirty of the Moon. */
const N = 1024;
/** And of the ground's own shape, which is broader than what is drawn on it. */
const M = 384;
const TAU = Math.PI * 2;

/** From the floor to the sun. World.keyOffset, which never turns. */
const SUN = new THREE.Vector3(38, 62, 24).normalize();

/** A canvas whose units are metres, with the middle of the arena at nought. */
function sheet(radius, base) {
  const cv = document.createElement('canvas');
  cv.width = N;
  cv.height = N;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, N, N);
  ctx.translate(N / 2, N / 2);
  ctx.scale(N / (radius * 2), N / (radius * 2));
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  return ctx;
}

/** Straight through these places, and shut if asked. */
function path(ctx, points, shut = false) {
  ctx.beginPath();
  points.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
  if (shut) ctx.closePath();
}
export function stroke(ctx, points, width, shut = false) {
  path(ctx, points, shut);
  ctx.lineWidth = width;
  ctx.stroke();
}
export function fill(ctx, points) {
  path(ctx, points, true);
  ctx.fill();
}

/** Corners of a regular shape. */
const ngon = (n, r, turn = 0) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * TAU + turn;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

/** The same drawing four times round, for places that are turned. */
function quarters(ctxs, draw) {
  for (let q = 0; q < 4; q++) {
    for (const c of ctxs) { c.save(); c.rotate((q * Math.PI) / 2); }
    draw(q);
    for (const c of ctxs) c.restore();
  }
}

// ------------------------------------------------------------ the ground

/** Smooth noise on a lattice, the same every time. */
function noise(seed) {
  const rng = new Random(seed);
  const table = Float32Array.from({ length: 4096 }, () => rng.range(-1, 1));
  const at = (x, y) => table[(Math.imul(x, 73) + Math.imul(y, 1571)) & 4095];
  return (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * u;
    const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * u;
    return a + (b - a) * v;
  };
}

/** The shape of the ground, in metres, on a coarser lattice. */
function field(radius, height) {
  const h = new Float32Array(M * M);
  const step = (radius * 2) / M;
  for (let j = 0; j < M; j++) {
    const z = (j + 0.5) * step - radius;
    for (let i = 0; i < M; i++) h[j * M + i] = height((i + 0.5) * step - radius, z);
  }
  return h;
}

/**
 * A hole with a lip on it, dug into a field that is already there.
 *
 * Shape alone does not say which way it goes: lit from the wrong side of the
 * picture a hole is a hill. So the dust is told as well, darker at the bottom
 * and fresh along the lip, and thrown out past it in streaks.
 */
function crater({ h, dust }, rng, radius, x, z, r, depth) {
  const step = (radius * 2) / M;
  const cx = (x + radius) / step;
  const cz = (z + radius) / step;
  const far = r > 9 ? 2.6 : 1.9;
  const reach = Math.ceil((r * far) / step);
  const rays = rng.range(0, TAU);
  for (let j = Math.max(0, Math.floor(cz - reach)); j < Math.min(M, cz + reach); j++) {
    for (let i = Math.max(0, Math.floor(cx - reach)); i < Math.min(M, cx + reach); i++) {
      const u = i + 0.5 - cx;
      const v = j + 0.5 - cz;
      const d = (Math.hypot(u, v) * step) / r;
      const at = j * M + i;
      if (d < 1) {
        // Flat at the bottom, and steep only at the side.
        const wall = Math.max(0, (d - 0.5) / 0.5);
        h[at] += depth * (wall * wall - 0.72);
        dust[at] *= 0.72 + 0.28 * wall * wall;
      } else if (d < 1.9) h[at] += depth * 0.28 * ((1.9 - d) / 0.9) ** 2;
      const lip = 1 - Math.abs(d - 1) / 0.14;
      if (lip > 0) dust[at] *= 1 + 0.34 * lip;
      if (d > 1 && d < far) {
        const ray = Math.max(0, Math.sin(Math.atan2(v, u) * 7 + rays) - 0.2);
        dust[at] *= 1 + (0.10 + 0.22 * ray) * ((far - d) / (far - 1)) ** 2;
      }
    }
  }
}

/** How the sun falls on it: one for flat ground, less in a hollow. */
function relief(h, radius) {
  const out = new Float32Array(M * M);
  const run = (radius * 4) / M;
  for (let j = 0; j < M; j++) {
    const up = Math.max(0, j - 1) * M;
    const down = Math.min(M - 1, j + 1) * M;
    for (let i = 0; i < M; i++) {
      const sx = (h[j * M + Math.min(M - 1, i + 1)] - h[j * M + Math.max(0, i - 1)]) / run;
      const sz = (h[down + i] - h[up + i]) / run;
      const lit = (SUN.y - sx * SUN.x - sz * SUN.z) / Math.sqrt(1 + sx * sx + sz * sz);
      out[j * M + i] = lit / SUN.y;
    }
  }
  return out;
}

/**
 * The lines, made soft, for the sharpening to have an edge to find.
 *
 * A blur one texel wide, across and then down, with the weights the canvas
 * has in its own. That one was 36 ms, half of the floor of a place with no
 * hills in it, and this is 17.
 */
export function soften(out) {
  // In whole numbers: one, three and four twelfths, each way.
  const across = new Uint16Array(N * (N + 4));
  for (let j = 0, o = 0, to = N * 2; j < N; j++) {
    let a = 0;
    let b = 0;
    let c = out[o];
    let d = out[o + 4];
    for (let i = 0; i < N; i++, o += 4, to++) {
      const e = i < N - 2 ? out[o + 8] : 0;
      // Most of a floor has no line on it.
      if ((a | b | c | d | e) !== 0) across[to] = a + e + 3 * (b + d) + 4 * c;
      a = b; b = c; c = d; d = e;
    }
  }
  for (let k = 0, o = 0; k < N * N; k++, o += 4) {
    const sum = across[k] + across[k + N * 4]
      + 3 * (across[k + N] + across[k + N * 3]) + 4 * across[k + N * 2];
    out[o] = sum === 0 ? 0 : (sum + 72) / 144;
  }
}

/**
 * The light on the ground's shape, laid over what was drawn there.
 *
 * Between the four nearest, or a slope comes out in steps. Where those four
 * are is the same for every row, so it is worked out once: asked again at
 * each of a million texels it was 100 ms, and this is 20.
 */
function sunlight(out, lit, { strength, dust }) {
  const cell = new Uint16Array(N);
  const part = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const u = Math.min(M - 1.001, Math.max(0, (i + 0.5) * (M / N) - 0.5));
    cell[i] = u;
    part[i] = u - cell[i];
  }
  for (let j = 0, o = 1; j < N; j++) {
    const row = cell[j] * M;
    const fv = part[j];
    const near = fv > 0.5 ? row + M : row;
    for (let i = 0; i < N; i++, o += 4) {
      const a = row + cell[i];
      const fu = part[i];
      const top = lit[a] + (lit[a + 1] - lit[a]) * fu;
      const low = lit[a + M] + (lit[a + M + 1] - lit[a + M]) * fu;
      let light = out[o] * (1 + (top + (low - top) * fv - 1) * strength);
      if (dust) light *= dust[near + cell[i] + (fu > 0.5 ? 1 : 0)];
      out[o] = light < 0 ? 0 : light > 255 ? 255 : light;
    }
  }
}

// ------------------------------------------------------------ the places
//
//  Each is handed three sheets and draws on them in metres, looking down,
//  +X to the right and +Z towards you. One that has a shape of its own gives
//  it back.

const PLANS = {
  /**
   * The proving ground: a circuit, the same one the machines have cut into
   * their armour, running out from a flower in the middle to the four masses
   * on the axes.
   */
  circuit({ glow, shade, paint, rng, radius }) {
    // Slabs, in rings. Every other one a little darker.
    [116, 92, 68, 44, 20].forEach((r, i) => {
      shade.fillStyle = i % 2 ? 'rgba(0,0,0,.22)' : 'rgba(255,255,255,.10)';
      fill(shade, ngon(8, r, Math.PI / 8));
    });
    shade.strokeStyle = 'rgba(0,0,0,.55)';
    for (const r of [116, 92, 68, 44, 20]) stroke(shade, ngon(8, r, Math.PI / 8), 0.5, true);
    for (const a of ngon(16, radius, Math.PI / 16)) {
      stroke(shade, [[a[0] * 0.17, a[1] * 0.17], a], 0.35);
    }

    // Eight petals, and what they open out of.
    ngon(8, 1).forEach(([x, z], i) => {
      const long = i % 2 ? 12.5 : 17;
      const at = (d, w) => [x * d - z * w, z * d + x * w];
      const petal = [at(4.4, 0), at(8, 1.9), at(long, 0), at(8, -1.9)];
      paint.fillStyle = 'rgba(255,255,255,.55)';
      fill(paint, petal);
      stroke(glow, petal, 0.42, true);
    });
    stroke(glow, ngon(8, 20, Math.PI / 8), 0.5, true);

    quarters([glow, shade, paint], () => {
      // Out along the axis to the mass that stands on it, and two traces
      // that turn aside on the way, in the only angle this place has.
      stroke(glow, [[20, -2], [40, -2], [44, -6], [44, -14], [58, -28], [70, -28]], 0.42);
      stroke(glow, [[20, 2], [36, 2], [44, 10], [44, 20], [52, 28], [60, 28]], 0.42);
      stroke(glow, [[56, 0], [74, 0]], 0.7);
      for (const [x, z] of [[70, -28], [60, 28], [56, 0]]) {
        stroke(glow, [[x - 1.6, z], [x, z - 1.6], [x + 1.6, z], [x, z + 1.6]], 0.42, true);
      }
      // The outer ring, broken where the machines come in.
      const ring = ngon(8, 104, Math.PI / 8);
      const [a, b] = [ring[7], ring[0]];
      const on = (k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      stroke(glow, [on(0.08), on(0.4)], 0.5);
      stroke(glow, [on(0.6), on(0.92)], 0.5);
      paint.fillStyle = 'rgba(255,255,255,.6)';
      for (let i = 0; i < 5; i++) {
        fill(paint, [[78 + i * 1.6, -9], [78.8 + i * 1.6, -9], [78.8 + i * 1.6, 9], [78 + i * 1.6, 9]]);
      }
    });
    scuffs(shade, rng, radius, 90, 0.10);
  },

  /**
   * The city: streets. The towers stand on an eight-metre lattice and what
   * is between them was always a road; now it looks like one.
   */
  streets({ glow, shade, paint, rng, radius }) {
    const R = radius;
    /** Where a street runs, and how wide it is. Both ways, both sides. */
    const roads = [[0, 8.4], [16, 7], [32, 7], [57, 17]];
    const each = roads.flatMap(([at, w]) => (at ? [[at, w], [-at, w]] : [[at, w]]));
    // The pavement is what is left over, so it goes down first.
    shade.fillStyle = 'rgb(205,205,205)';
    shade.fillRect(-R, -R, R * 2, R * 2);
    shade.strokeStyle = 'rgba(0,0,0,.30)';
    for (let i = -R; i <= R; i += 2) {
      stroke(shade, [[i, -R], [i, R]], 0.16);
      stroke(shade, [[-R, i], [R, i]], 0.16);
    }
    const flip = (c, on, draw) => {
      c.save();
      if (on) c.transform(0, 1, 1, 0, 0, 0);
      draw();
      c.restore();
    };
    // Kerbs, then the roads over all of them, so that a crossing is open.
    for (const across of [false, true]) {
      for (const [at, w] of each) {
        flip(shade, across, () => {
          shade.fillStyle = 'rgb(20,20,20)';
          shade.fillRect(at - w / 2 - 0.4, -R, w + 0.8, R * 2);
        });
      }
    }
    for (const across of [false, true]) {
      for (const [at, w] of each) {
        flip(shade, across, () => {
          shade.fillStyle = 'rgb(86,86,86)';
          shade.fillRect(at - w / 2, -R, w, R * 2);
        });
      }
    }
    /** Is this far along a street in the middle of another one? */
    const crossing = (v, room = 1) => each.some(([at, w]) => Math.abs(v - at) < w / 2 + room);
    for (const across of [false, true]) {
      for (const [at, w] of each) {
        flip(paint, across, () => {
          paint.fillStyle = 'rgba(255,255,255,.8)';
          for (let v = -R; v < R; v += 6) {
            if (!crossing(v + 1.5, 3)) paint.fillRect(at - 0.2, v, 0.4, 3);
          }
          // Lane edges on the wide one, and the stripes you cross it by.
          if (w > 12) {
            for (const [v0, v1] of runs(-R, R, (v) => crossing(v))) {
              paint.fillRect(at - w / 2 + 0.7, v0, 0.24, v1 - v0);
              paint.fillRect(at + w / 2 - 0.94, v0, 0.24, v1 - v0);
            }
          }
          if (w > 8) {
            for (const [c, cw] of each) {
              if (cw < 8) continue;
              for (const side of [-1, 1]) {
                for (let k = -w / 2 + 0.9; k < w / 2 - 0.9; k += 1.5) {
                  paint.fillRect(at + k, c + side * (cw / 2 + 2.6) - 1.3, 0.8, 2.6);
                }
              }
            }
          }
        });
        // Light in the kerb, on the two avenues and the ring road.
        if (w > 8) {
          flip(glow, across, () => {
            for (const [v0, v1] of runs(-R, R, (v) => crossing(v, 0.4))) {
              for (const side of [-1, 1]) {
                glow.fillRect(at + side * (w / 2 + 0.2) - 0.2, v0, 0.4, v1 - v0);
              }
            }
          });
        }
      }
    }
    scuffs(shade, rng, R, 120, 0.16);
  },

  /**
   * The works: aisles with their numbers on, the rails the two gantries have
   * always run along the line of, and a loading bay in the middle.
   */
  yard({ glow, shade, paint, rng, radius }) {
    const R = radius;
    for (let x = -R; x < R; x += 6) {
      for (let z = -R; z < R; z += 4) {
        shade.fillStyle = rng.chance(0.5)
          ? `rgba(0,0,0,${rng.range(0, 0.42).toFixed(3)})`
          : `rgba(255,255,255,${rng.range(0, 0.24).toFixed(3)})`;
        shade.fillRect(x, z, 5.86, 3.86);
      }
    }
    // Rails, in a pit.
    for (const x of [-40, 40]) {
      shade.fillStyle = 'rgba(0,0,0,.72)';
      shade.fillRect(x - 4.4, -58, 8.8, 116);
      shade.fillStyle = 'rgba(255,255,255,.20)';
      for (let z = -57; z < 57; z += 3) shade.fillRect(x - 3.9, z, 7.8, 0.7);
      for (const side of [-1, 1]) stroke(glow, [[x + side * 2.9, -58], [x + side * 2.9, 58]], 0.3);
      hazard(paint, x - 6.0, -58, 1.3, 116);
      hazard(paint, x + 4.7, -58, 1.3, 116);
    }
    // Aisles.
    paint.fillStyle = 'rgba(255,255,255,.7)';
    for (const z of [-32, -16, 0, 16, 32]) {
      for (const [x0, x1] of [[-80, -47], [-33, -13], [13, 33], [47, 80]]) {
        paint.fillRect(x0, z - 3.4, x1 - x0, 0.3);
        paint.fillRect(x0, z + 3.1, x1 - x0, 0.3);
      }
    }
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    paint.font = '700 5px "Inter", sans-serif';
    [[-24, 'A'], [-8, 'B'], [8, 'C'], [24, 'D']].forEach(([z, row]) => {
      for (const [x, n] of [[-88 + 9, 1], [88 - 9, 2]]) paint.fillText(`${row}${n}`, x, z);
    });
    // And the bay.
    for (const [x, z, w, d] of [[-10, -10, 20, 1.6], [-10, 8.4, 20, 1.6], [-10, -10, 1.6, 20], [8.4, -10, 1.6, 20]]) {
      hazard(paint, x, z, w, d);
    }
    stroke(glow, [[-7, -7], [7, -7], [7, 7], [-7, 7]], 0.4, true);
    scuffs(shade, rng, R, 150, 0.30);
  },

  /**
   * The canyon: where the water went, and what it left standing. A line of
   * light down in the cracks, because something is still warm under here.
   */
  wash({ glow, rng, radius }) {
    const n = noise(0x2c1f);
    const river = (z) => 26 * Math.sin(z * 0.035) + 9 * Math.sin(z * 0.081 + 1.3);
    const height = field(radius, (x, z) => {
      const off = Math.abs(x - z * 0.45 - river(z)) / 15;
      const bank = off < 1 ? -3.4 * (1 - off * off) ** 2 : 0;
      // Rippled across the way the water ran, and never in straight lines.
      const warp = n(x * 0.03, z * 0.03) * 9;
      return bank + n(x * 0.045, z * 0.045) * 2.2 + n(x * 0.13, z * 0.13) * 0.7
        + Math.sin((z + warp) * 0.62) * 0.16;
    });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rng.range(-0.2, 0.2);
      crack(glow, rng, Math.cos(a) * 12, Math.sin(a) * 12, a, rng.range(36, 104));
    }
    // What the water left in the bed is paler than what it cut through.
    const dust = field(radius, (x, z) => {
      const off = Math.abs(x - z * 0.45 - river(z)) / 15;
      const bed = off < 1 ? (1 - off * off) * 0.75 : 0;
      return 0.86 + bed + n(x * 0.02 + 5, z * 0.02) * 0.16 + n(x * 0.21, z * 0.05) * 0.07;
    });
    return { height, dust, strength: 1.8 };
  },

  /** The salt flat: polygons, which is what salt does when it dries. */
  salt({ glow, shade, paint, rng, radius }) {
    const step = 11;
    const half = Math.ceil(radius / step) + 1;
    const wide = half * 2 + 1;
    const seeds = Array.from({ length: wide * wide }, (_, i) => [
      ((i % wide) - half + rng.range(-0.38, 0.38)) * step,
      (Math.floor(i / wide) - half + rng.range(-0.38, 0.38)) * step,
      rng.range(0, 1),
    ]);
    for (let j = 1; j < wide - 1; j++) {
      for (let i = 1; i < wide - 1; i++) {
        const me = seeds[j * wide + i];
        if (Math.hypot(me[0], me[1]) > radius + step) continue;
        // Its cell: a square with a side cut off by each of its neighbours.
        let cell = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
          .map(([x, z]) => [me[0] + x * step * 2, me[1] + z * step * 2]);
        for (let v = -1; v <= 1; v++) {
          for (let u = -1; u <= 1; u++) {
            if (u || v) cell = cut(cell, me, seeds[(j + v) * wide + i + u]);
          }
        }
        shade.fillStyle = me[2] > 0.5
          ? `rgba(255,255,255,${((me[2] - 0.5) * 0.34).toFixed(3)})`
          : `rgba(0,0,0,${((0.5 - me[2]) * 0.62).toFixed(3)})`;
        fill(shade, cell);
        paint.strokeStyle = 'rgba(255,255,255,.52)';
        stroke(paint, cell, 0.4, true);
        // A few still have water under them.
        if (me[2] < 0.075) stroke(glow, cell.map(([x, z]) => [
          me[0] + (x - me[0]) * 0.8, me[1] + (z - me[1]) * 0.8,
        ]), 0.62, true);
      }
    }
    const n = noise(0x5a17);
    return { height: field(radius, (x, z) => n(x * 0.05, z * 0.05) * 1.1), strength: 1 };
  },

  /** The Moon: craters, and the tracks of whoever put the station there. */
  craters({ glow, shade, paint, rng, radius }) {
    const n = noise(0x3001);
    const height = field(radius, (x, z) => n(x * 0.02, z * 0.02) * 4 + n(x * 0.07, z * 0.07) * 0.9);
    // Old seas in it, darker than the rest.
    const dust = field(radius, (x, z) => 0.94 + n(x * 0.014 + 9, z * 0.014) * 0.17);
    for (let i = 0; i < 130; i++) {
      // Mostly small, and a few that something large made.
      const r = 1.8 + 24 * rng.range(0, 1) ** 4;
      const a = rng.range(0, TAU);
      const d = Math.sqrt(rng.range(0.03, 1)) * radius;
      crater({ h: height, dust }, rng, radius, Math.cos(a) * d, Math.sin(a) * d, r, r * 0.24);
    }
    shade.strokeStyle = 'rgba(0,0,0,.42)';
    quarters([shade], () => {
      for (const side of [-0.95, 0.95]) {
        shade.beginPath();
        shade.moveTo(13, side);
        shade.bezierCurveTo(34, side + 14, 48, side - 10, 70, 8 + side);
        shade.lineWidth = 0.55;
        shade.stroke();
      }
    });
    // Where a ship comes down.
    for (const r of [10.5, 17]) stroke(paint, ngon(48, r), 0.6, true);
    stroke(glow, ngon(8, 19.5, Math.PI / 8), 0.75, true);
    quarters([paint, glow], () => {
      paint.fillRect(11, -0.35, 5.5, 0.7);
      // Lamps out along the way in, further apart as they go.
      for (let i = 0; i < 9; i++) {
        const at = 24 + i * 4 + i * i * 0.5;
        glow.fillRect(at, -3.4, 1.6, 0.8);
        glow.fillRect(at, 2.6, 1.6, 0.8);
      }
    });
    return { height, dust, strength: 1.35 };
  },
};

// ------------------------------------------------------------ pieces

/** The stretches of a line that are not `inside` something. */
function runs(from, to, inside, step = 0.25) {
  const out = [];
  let start = null;
  for (let v = from; v <= to; v += step) {
    const open = !inside(v);
    if (open && start === null) start = v;
    if (!open && start !== null) { out.push([start, v]); start = null; }
  }
  if (start !== null) out.push([start, to]);
  return out;
}

/** Diagonal stripes filling a strip. */
function hazard(ctx, x, z, w, d) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, z, w, d);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  const far = w + d;
  for (let k = -far; k < far; k += 3) {
    fill(ctx, [[x + k, z], [x + k + 1.5, z], [x + k + 1.5 + d, z + d], [x + k + d, z + d]]);
  }
  ctx.restore();
}

/** What has been dragged, spilled and driven over it. */
function scuffs(ctx, rng, radius, count, strength) {
  for (let i = 0; i < count; i++) {
    const x = rng.range(-radius, radius);
    const z = rng.range(-radius, radius);
    const r = rng.range(1.5, 9);
    const g = ctx.createRadialGradient(x, z, 0, x, z, r);
    const a = rng.range(strength * 0.3, strength);
    g.addColorStop(0, `rgba(0,0,0,${a.toFixed(3)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, z - r, r * 2, r * 2);
  }
}

/** A crack that wanders off, forks, and closes up as it goes. */
function crack(ctx, rng, x, z, a, long, width = 0.8) {
  let left = long;
  while (left > 0) {
    const go = rng.range(2.4, 6);
    a += rng.range(-0.62, 0.62);
    const to = [x + Math.cos(a) * go, z + Math.sin(a) * go];
    // Overlapping by a hair, or the joints show.
    stroke(ctx, [[x - Math.cos(a) * 0.2, z - Math.sin(a) * 0.2], to], width * (0.35 + 0.65 * (left / long)));
    [x, z] = to;
    left -= go;
    if (left > 12 && rng.chance(0.3)) {
      crack(ctx, rng, x, z, a + (rng.chance(0.5) ? 0.9 : -0.9), left * 0.5, width * 0.7);
    }
  }
}

/** The part of a shape nearer to `a` than to `b`. */
function cut(shape, a, b) {
  const nx = b[0] - a[0];
  const nz = b[1] - a[1];
  const mid = (nx * (a[0] + b[0]) + nz * (a[1] + b[1])) / 2;
  const side = ([x, z]) => nx * x + nz * z - mid;
  const out = [];
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length];
    const sp = side(p);
    const sq = side(q);
    if (sp <= 0) out.push(p);
    if (sp < 0 !== sq < 0) {
      const t = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return out;
}

export const FLOOR_PLANS = Object.keys(PLANS);

/** The last few floors, so that going back somewhere is free. */
const _laid = new Map();
const KEEP = 3;

/**
 * A place's floor, drawn if it has not been lately.
 *
 * @param {string} kind one of FLOOR_PLANS
 * @param {number} radius the arena's own, which the picture just covers
 * @returns {THREE.DataTexture|null} null where there is nothing to draw with
 */
export function floorPlan(kind, radius) {
  const key = `${kind}|${radius}`;
  const was = _laid.get(key);
  const tex = was ?? drawFloor(PLANS[kind], radius);
  if (!tex) return null;
  _laid.delete(key);
  _laid.set(key, tex);
  if (_laid.size > KEEP) {
    const [old, gone] = _laid.entries().next().value;
    gone.dispose();
    _laid.delete(old);
  }
  return tex;
}

/**
 * A floor that is nobody's arena: the caller draws it, keeps it, and is the
 * one to throw it away.
 *
 * @param {Function} draw see PLANS for what it is given
 * @param {number} radius
 * @returns {THREE.DataTexture|null}
 */
export function drawFloor(draw, radius) {
  if (!draw || typeof document === 'undefined') return null;
  const glow = sheet(radius, '#000');
  const shade = sheet(radius, 'rgb(128,128,128)');
  const paint = sheet(radius, '#000');
  if (!glow.getImageData) return null;
  for (const c of [glow, paint]) { c.strokeStyle = '#fff'; c.fillStyle = '#fff'; }
  const shape = draw({ glow, shade, paint, rng: new Random(0x91a7), radius }) ?? null;

  // One colour of each, and all on one sheet, so that it is read once.
  [[glow, '#f00'], [shade, '#0f0'], [paint, '#00f']].forEach(([c, only]) => {
    c.resetTransform();
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = only;
    c.fillRect(0, 0, N, N);
  });
  glow.globalCompositeOperation = 'lighter';
  glow.drawImage(shade.canvas, 0, 0);
  glow.drawImage(paint.canvas, 0, 0);
  const read = glow.getImageData(0, 0, N, N).data;
  if (read?.length !== N * N * 4) return null;
  const out = new Uint8Array(read.buffer);
  soften(out);
  if (shape) sunlight(out, relief(shape.height, radius), shape);
  const tex = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lay a plan into a floor's own material.
 *
 * @param {THREE.MeshStandardMaterial} material
 * @param {THREE.Texture|null} plan
 * @param {{radius: number, light: number, bright?: number,
 *   paint?: number, shine?: number}} opts
 */
export function layFloor(material, plan, {
  radius, light, bright = 1, paint = 0xb9c2cc, shine = 0.22,
}) {
  const uniforms = {
    uPlan: { value: plan },
    uSpan: { value: 1 / (radius * 2) },
    uLight: { value: new THREE.Color(light).multiplyScalar(bright) },
    uPaint: { value: new THREE.Color(paint) },
    uShine: { value: shine },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.0)).xz;');
    let frag = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uShine;')
      // Two low lights behind the place for the edges of machines. Off a
      // floor they are a white pool a hundred metres long, always in front.
      .replace('#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directSpecular *= uShine;');
    if (plan) {
      frag = frag
        .replace('#include <common>', `#include <common>
          varying vec2 vFloor;
          uniform sampler2D uPlan;
          uniform float uSpan;
          uniform vec3 uLight;
          uniform vec3 uPaint;
          vec4 plan;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          plan = texture2D(uPlan, vFloor * uSpan + 0.5);
          // Paint has the wear of what it was put on.
          float worn = smoothstep(0.25, 0.75, plan.b) * 0.72;
          vec3 bare = diffuseColor.rgb * plan.g * 2.0;
          diffuseColor.rgb = mix(bare, uPaint * (0.10 + 1.6 * bare), worn);`)
        .replace('#include <opaque_fragment>', `{
          float w = clamp(fwidth(plan.r), 0.04, 0.5);
          outgoingLight += uLight * (smoothstep(0.42 - w, 0.42 + w, plan.r) + plan.r * 0.35);
        }
        #include <opaque_fragment>`);
    }
    shader.fragmentShader = frag;
  };
  material.customProgramCacheKey = () => `floor|${plan ? 'plan' : 'bare'}`;
  return material;
}
