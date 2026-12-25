import * as THREE from 'three';
import { Random } from '../core/Random.js';

// ============================================================
//  What stands on the horizon.
//
//  It was a ring of loose cards, thirty to fifty of them and as many again
//  behind, each a flat colour cut to one of four outlines and each its own
//  draw. Up close the canyon was a picket fence and the crater wall a row of
//  eggs, and the join between one card and the next showed wherever two of
//  them overlapped, because both were see-through.
//
//  Now it is one long picture that closes on itself, painted once and put
//  round the arena on a single strip: a hundred and twenty-eight draws in
//  the city became two. A picture can also have things IN it. There are
//  lights on over there.
//
//  Drawn from a seeded generator, so a place looks the same every time.
// ============================================================

/** Across the whole circle, and up. Sixty centimetres a texel, nearly. */
const W = 2048;
const H = 256;
const TAU = Math.PI * 2;

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One colour, so much brighter or darker, or part of the way to another. */
function tone(hex, k, to = null, much = 0) {
  const one = (s) => {
    const v = ((hex >> s) & 255) * k;
    const w = to === null ? v : v + (((to >> s) & 255) - v) * much;
    return Math.max(0, Math.min(255, Math.round(w)));
  };
  return `rgb(${one(16)},${one(8)},${one(0)})`;
}

/**
 * Noise that comes back round to where it started, once for every column.
 *
 * Looked up from here on. It is asked for a quarter of a million times.
 */
function along(rng, waves, wave) {
  const out = new Float32Array(W);
  for (const [n, much] of waves) {
    const at = rng.range(0, TAU);
    for (let x = 0; x < W; x++) out[x] += wave((x / W) * n, at) * much;
  }
  return out;
}
const round = (rng, waves) => along(rng, waves, (t, at) => Math.sin(t * TAU + at));
/** The same with creases in it, which is what a ridge line has. */
const creased = (rng, waves) => along(rng, waves, (t, at) => 1 - 2 * Math.abs(Math.sin(t * Math.PI + at)));
/** Which column that is, going round. */
const col = (x) => ((Math.round(x) % W) + W) % W;

/**
 * Ground, from a height at every column.
 *
 * @param {Float32Array} high how high the skyline is, nought to one
 * @param {(x: number, down: number) => number} light how bright it is there
 * @param {number|null} rim the colour of the last of the sun, along the top
 */
function land(ctx, high, colour, light, rim = null) {
  const img = ctx.createImageData?.(W, H);
  const px = img?.data;
  if (!px) return;
  const [r, g, b] = [(colour >> 16) & 255, (colour >> 8) & 255, colour & 255];
  const [rr, rg, rb] = [((rim ?? 0) >> 16) & 255, ((rim ?? 0) >> 8) & 255, (rim ?? 0) & 255];
  for (let x = 0; x < W; x++) {
    const top = H - Math.max(0, Math.min(1, high[x])) * H;
    // Only along what faces up. Down the side of a cliff the top is
    // somewhere else in every column, and the line came out as dashes.
    const flat = rim === null ? 0
      : 0.7 / (1 + (Math.abs(high[col(x + 1)] - high[col(x - 1)]) * H) ** 2);
    for (let y = Math.floor(top); y < H; y++) {
      const o = (y * W + x) * 4;
      const k = Math.max(0, light(x, (y - top) / H));
      const e = Math.max(0, 1 - (y - top) / 3.5) * flat;
      px[o] = r * k + rr * e;
      px[o + 1] = g * k + rg * e;
      px[o + 2] = b * k + rb * e;
      // The top one is only partly there, which is what keeps it smooth.
      px[o + 3] = Math.min(1, y + 1 - top) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Each is given the sheet and draws along it. `m` is texels a metre up. */
const PAINT = {
  /** Towers, in two rows, with somebody still up in some of them. */
  city({ ctx, rng, colour, accent, wrap }) {
    for (const row of [0, 1]) {
      const body = tone(colour, row ? 0.62 : 1);
      const lit = tone(accent, row ? 0.95 : 0.55);
      for (let x = 0; x < W;) {
        const w = Math.round(rng.range(14, 46));
        const h = rng.range(0.16, row ? 0.62 : 0.86) * H * (rng.chance(0.14) ? 1.15 : 0.82);
        const top = H - h;
        const cut = rng.range(0, 1);
        const windows = [];
        for (let v = top + 8; v < H - 12; v += 5) {
          if (!rng.chance(0.42)) continue;
          for (let u = 3; u < w - 3; u += 3) if (rng.chance(0.3)) windows.push([u, v]);
        }
        const mast = rng.chance(0.24) ? rng.range(12, 34) : 0;
        wrap(x, w, (at) => {
          ctx.fillStyle = body;
          ctx.beginPath();
          ctx.moveTo(at, H);
          // A slant, a step, or neither.
          ctx.lineTo(at, cut < 0.3 ? top + w * 0.5 : top);
          if (cut > 0.72) {
            ctx.lineTo(at + w * 0.28, top);
            ctx.lineTo(at + w * 0.28, top - 11);
            ctx.lineTo(at + w * 0.72, top - 11);
            ctx.lineTo(at + w * 0.72, top);
          }
          ctx.lineTo(at + w, top);
          ctx.lineTo(at + w, H);
          ctx.closePath();
          ctx.fill();
          if (mast) {
            ctx.fillRect(at + w * 0.48, top - mast, 1.4, mast);
            ctx.fillStyle = '#ff4a3a';
            ctx.fillRect(at + w * 0.48 - 0.6, top - mast - 1.6, 2.4, 2.4);
          }
          ctx.fillStyle = lit;
          for (const [u, v] of windows) ctx.fillRect(at + u, v, 1.7, 1.7);
        });
        x += w + (rng.chance(0.2) ? rng.range(6, 22) : 0);
      }
    }
  },

  /** Sheds, stacks, a cooling tower, and a crane somebody left up. */
  industry({ ctx, rng, colour, accent, wrap }) {
    const body = tone(colour, 0.46);
    const dim = tone(colour, 0.3);
    const lamp = tone(accent, 1);
    for (let x = 0; x < W;) {
      const kind = rng.range(0, 1);
      const w = kind < 0.6 ? rng.range(46, 110) : rng.range(30, 64);
      const h = rng.range(0.13, 0.28) * H;
      const tall = rng.range(0.45, 0.94) * H;
      const teeth = Math.round(w / 16);
      const lamps = Array.from({ length: teeth }, () => rng.chance(0.55));
      wrap(x, w * 1.5, (at) => {
        ctx.fillStyle = body;
        if (kind < 0.6) {
          // A shed with a saw-tooth roof, which is where the light gets in.
          ctx.beginPath();
          ctx.moveTo(at, H);
          for (let i = 0; i < teeth; i++) {
            ctx.lineTo(at + (i * w) / teeth, H - h);
            ctx.lineTo(at + ((i + 0.86) * w) / teeth, H - h - 5);
          }
          ctx.lineTo(at + w, H - h);
          ctx.lineTo(at + w, H);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = lamp;
          lamps.forEach((on, i) => {
            if (on) ctx.fillRect(at + ((i + 0.25) * w) / teeth, H - h * 0.62, 6, 2);
          });
        } else if (kind < 0.76) {
          // A cooling tower: in at the waist.
          ctx.beginPath();
          ctx.moveTo(at, H);
          ctx.quadraticCurveTo(at + w * 0.26, H - tall * 0.4, at + w * 0.16, H - tall * 0.62);
          ctx.lineTo(at + w * 0.84, H - tall * 0.62);
          ctx.quadraticCurveTo(at + w * 0.74, H - tall * 0.4, at + w, H);
          ctx.closePath();
          ctx.fill();
        } else if (kind < 0.92) {
          // Stacks, in a row, coming down.
          for (let i = 0; i < 3; i++) {
            const top = tall * (1 - i * 0.13);
            ctx.fillStyle = body;
            ctx.fillRect(at + i * 15, H - top, 6 - i * 0.6, top);
            ctx.fillStyle = '#ff5a3a';
            ctx.fillRect(at + i * 15, H - top, 6 - i * 0.6, 2);
          }
        } else {
          // A crane.
          ctx.strokeStyle = body;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(at + 14, H);
          ctx.lineTo(at + 14, H - tall);
          ctx.moveTo(at - 10, H - tall * 0.9);
          ctx.lineTo(at + w * 1.4, H - tall * 0.9);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(at - 10, H - tall * 0.9);
          ctx.lineTo(at + 14, H - tall);
          ctx.lineTo(at + w * 1.4, H - tall * 0.9);
          ctx.moveTo(at + w * 1.1, H - tall * 0.9);
          ctx.lineTo(at + w * 1.1, H - tall * 0.5);
          ctx.stroke();
        }
        ctx.fillStyle = dim;
        ctx.fillRect(at - 4, H - h * 0.3, w + 12, h * 0.3);
      });
      x += w * 0.94;
    }
  },

  /** Tables of rock, cut off level, with the bedding showing in the sides. */
  mesas({ ctx, rng, colour, accent }) {
    const broad = round(rng, [[3, 0.5], [5, 0.42], [8, 0.3], [13, 0.2]]);
    const worn = round(rng, [[37, 0.4], [71, 0.3], [131, 0.3], [223, 0.2]]);
    const gully = creased(rng, [[41, 0.5], [97, 0.35], [181, 0.25]]);
    const high = broad.map((w, x) => {
      const v = w + worn[x] * 0.09;
      return 0.17 + worn[x] * 0.012
        + smooth(-0.42, -0.32, v) * 0.18 + smooth(0.02, 0.12, v) * 0.27
        + smooth(0.52, 0.60, v) * 0.24;
    });
    const beds = Array.from({ length: 48 }, () => rng.range(-0.15, 0.15));
    land(ctx, high, colour, (x, down) => {
      // Level all the way along, so it is counted from the ground up.
      const up = (high[x] - down) * 44 + worn[x] * 0.5;
      const i = Math.max(0, Math.floor(up));
      const bed = beds[i % 48] + (beds[(i + 1) % 48] - beds[i % 48]) * smooth(0.7, 1, up - i);
      return 0.72 + bed + gully[col(x + up * 0.4)] * 0.2 - down * 0.5;
    }, accent);
  },

  /** A far range, with a side to it that the light is on. */
  mountains({ ctx, rng, colour }) {
    const big = creased(rng, [[7, 0.5], [13, 0.3]]);
    const small = creased(rng, [[29, 0.5], [61, 0.3], [127, 0.16], [251, 0.08]]);
    const high = big.map((v, x) => 0.40 + v * 0.34 + small[x] * 0.17);
    // Spurs run down and away from the ridge, so what is lit slides along
    // as you look lower, and softens.
    land(ctx, high, colour, (x, down) => {
      const s = x + down * 46;
      return 0.80 + (high[col(s + 5)] - high[col(s - 5)]) * 4.4 - down * 0.7;
    });
  },

  /** The rim of something very old and very wide, seen from inside. */
  craterWall({ ctx, rng, colour }) {
    const big = round(rng, [[2, 0.3], [5, 0.4], [9, 0.3], [17, 0.14]]);
    const small = creased(rng, [[23, 0.4], [41, 0.3], [87, 0.16], [173, 0.08]]);
    const grit = round(rng, [[311, 0.5], [457, 0.5]]);
    const high = big.map((v, x) => 0.42 + v * 0.24 + small[x] * 0.09);
    land(ctx, high, colour, (x, down) => {
      const s = x + down * 90;
      return 0.72 + (high[col(s + 9)] - high[col(s - 9)]) * 5
        + grit[col(x + down * 700)] * 0.04 - down * 0.9;
    });
  },

  /** A base: hangars, domes, a fence of masts, and five things taller. */
  compound({ ctx, rng, colour, accent, wrap }) {
    const body = tone(colour, 0.62);
    const lamp = tone(accent, 0.95);
    // The tall ones first, so the rest stands in front of their feet.
    for (let i = 0; i < 5; i++) {
      const x = ((i + rng.range(0.1, 0.8)) / 5) * W;
      const w = rng.range(26, 40);
      const h = rng.range(0.7, 0.97) * H;
      wrap(x, w, (at) => {
        ctx.fillStyle = tone(colour, 0.78);
        ctx.beginPath();
        ctx.moveTo(at, H);
        ctx.lineTo(at + w * 0.26, H - h * 0.8);
        ctx.lineTo(at + w * 0.62, H - h);
        ctx.lineTo(at + w * 0.74, H - h * 0.74);
        ctx.lineTo(at + w, H);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = lamp;
        ctx.fillRect(at + w * 0.49, H - h * 0.82, 1.6, h * 0.36);
        ctx.fillRect(at + w * 0.49, H - h * 0.40, 1.6, h * 0.08);
      });
    }
    for (let x = 0; x < W;) {
      const kind = rng.range(0, 1);
      const w = rng.range(44, 96);
      const h = rng.range(0.12, 0.24) * H;
      const mast = rng.chance(0.4) ? rng.range(0.4, 0.66) * H : 0;
      wrap(x, w, (at) => {
        ctx.fillStyle = body;
        ctx.beginPath();
        if (kind < 0.62) {
          ctx.moveTo(at, H);
          ctx.lineTo(at, H - h * 0.5);
          ctx.lineTo(at + w * 0.16, H - h);
          ctx.lineTo(at + w * 0.84, H - h);
          ctx.lineTo(at + w, H - h * 0.5);
          ctx.lineTo(at + w, H);
        } else {
          ctx.arc(at + w * 0.5, H - h * 0.5, w * 0.3, Math.PI, TAU);
          ctx.lineTo(at + w * 0.8, H);
          ctx.lineTo(at + w * 0.2, H);
        }
        ctx.closePath();
        ctx.fill();
        if (mast) ctx.fillRect(at + w * 0.9, H - mast, 1.6, mast);
        ctx.fillStyle = lamp;
        if (mast) ctx.fillRect(at + w * 0.9 - 0.7, H - mast, 3, 3);
        if (kind < 0.62) ctx.fillRect(at + w * 0.2, H - h * 0.42, w * 0.6, 1.4);
      });
      x += w * rng.range(0.9, 1.25);
    }
  },
};

/** How high the tallest thing there is, in metres. */
const TALL = {
  city: 170, industry: 105, mesas: 135, mountains: 70, craterWall: 46, compound: 78,
};

/** Every horizon there is a drawing of. */
export const SKYLINES = Object.keys(PAINT);

/** The one hanging now, kept for the ring behind it and for coming back. */
const _hung = new Map();
const KEEP = 3;

/**
 * One picture does for both rings, turned away from itself and a size up.
 * Painting two took a fifth of a second on the way into the canyon, for a
 * difference nobody could have pointed at.
 */
function painted(kind, colours) {
  const key = `${kind}|${Object.values(colours)}`;
  let map = _hung.get(key);
  if (map) _hung.delete(key);
  else map = paint(kind, colours);
  if (!map) return null;
  _hung.set(key, map);
  if (_hung.size > KEEP) {
    const [old, tex] = _hung.entries().next().value;
    tex.dispose();
    _hung.delete(old);
  }
  return map;
}

function paint(kind, { color, accent, haze }) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  /** Draw it where it is, and again on the other side if it hangs over. */
  const wrap = (x, w, draw) => {
    draw(x);
    if (x + w > W - 1) draw(x - W);
    if (x < 40) draw(x + W);
  };
  PAINT[kind]({ ctx, rng: new Random(23), colour: color, accent, wrap });
  // Down into the air at its foot, keeping the outline.
  const air = ctx.createLinearGradient(0, H, 0, H * 0.35);
  air.addColorStop(0, tone(haze, 1));
  air.addColorStop(1, `rgba(${(haze >> 16) & 255},${(haze >> 8) & 255},${haze & 255},0)`);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * A horizon, right round the arena.
 *
 * Its foot is under the ground. Standing ON it, seen from inside the edge,
 * it would float: the ground runs out before the mountain starts and the gap
 * between them shows.
 *
 * @param {number} radius the arena's own
 * @param {object} opts
 * @param {string} opts.kind one of SKYLINES
 * @param {number} opts.color
 * @param {number} [opts.accent] what its lights are
 * @param {number} [opts.haze] what it fades into at the bottom
 * @param {number} [opts.spread] how far out, as a multiple of radius
 * @param {number} [opts.opacity]
 * @param {number} [opts.scale] how much taller than usual
 * @param {number} [opts.turn] which way round to hang it, in radians
 */
export function skyline(radius, {
  kind, color, accent = 0xffffff, haze = 0, spread = 1.6, opacity = 1, scale = 1, turn = 0,
}) {
  const what = PAINT[kind] ? kind : 'mountains';
  const map = painted(what, { color, accent, haze });
  const tall = TALL[what] * scale;
  const geo = new THREE.CylinderGeometry(radius * spread, radius * spread, tall, 72, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    map, transparent: true, opacity, side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'skyline';
  mesh.position.y = tall * 0.44;
  mesh.rotation.y = turn;
  mesh.renderOrder = -2;
  mesh.userData.kind = what;
  mesh.userData.dispose = () => { geo.dispose(); mat.dispose(); };
  return mesh;
}
