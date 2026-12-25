import { describe, it, expect } from 'vitest';
import { carvedGeometry } from '../src/core/Carved.js';
import { armourGeometry } from '../src/core/Armour.js';
import { SHAPES } from '../src/core/Shapes.js';
import { VoxelBlock } from '../src/core/VoxelBlock.js';

// ============================================================
//  A carved block, drawn as its plate with a hole in it.
//
//  There is no looking at it here. What can be asked is whether it is still
//  a solid thing: every face of one has another somewhere facing the other
//  way, so the lot of them add up to nothing, and one hole in the skin with
//  no wall behind it and they do not.
// ============================================================

const palette = { version: 1, get: (i) => [0x111111, 0xff0000, 0x00ff00, 0x0000ff][i] ?? 0xffffff };
const SIZE = [1.4, 1, 0.8];
const cut = (shape, n = 32) => new VoxelBlock(n, 0).fillShape(shape, 0);

function sums(geo) {
  const p = geo.attributes.position.array;
  const out = { volume: 0, open: [0, 0, 0], area: 0, tris: p.length / 9 };
  for (let i = 0; i < p.length; i += 9) {
    const e = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]];
    const f = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const c = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    c.forEach((v, k) => { out.open[k] += v / 2; });
    out.area += Math.hypot(...c) / 2;
    out.volume += (p[i] * c[0] + p[i + 1] * c[1] + p[i + 2] * c[2]) / 6;
  }
  out.gap = Math.hypot(...out.open);
  return out;
}

describe('a carved block keeps its plate', () => {
  for (const shape of Object.keys(SHAPES)) {
    it(`${shape} is still shut with a piece out of it`, () => {
      const whole = sums(armourGeometry(shape, SIZE));
      for (const [x, y, z, r] of [[16, 31, 16, 5], [30, 16, 20, 6], [4, 4, 4, 9], [16, 16, 31, 3]]) {
        const vox = cut(shape);
        const before = vox.solid;
        vox.ball(x, y, z, r, 0);
        if (vox.solid === before) continue;
        const got = sums(carvedGeometry(vox, shape, SIZE, palette));
        const at = `${x},${y},${z}`;
        expect(got.gap / got.area, `${at}: a way in`).toBeLessThan(0.004);
        // And it is smaller by about what was taken.
        const took = (before - vox.solid) / vox.total;
        expect(Math.abs(whole.volume - got.volume - took), at).toBeLessThan(0.012 + took * 0.2);
      }
    });
  }

  it('fills the box its cells do, to the bit', () => {
    // How high a machine rides comes off this, and that is part of a fight.
    for (const shape of Object.keys(SHAPES)) {
      for (const n of [16, 32]) {
        const vox = cut(shape, n);
        vox.ball(n >> 1, n - 1, n >> 1, n >> 2, 0);
        vox.ball(n - 1, n >> 1, n >> 1, n >> 3, 0);
        const geo = carvedGeometry(vox, shape, SIZE, palette);
        if (!geo) continue;
        const cells = vox.geometry(palette);
        cells.computeBoundingBox();
        expect(geo.boundingBox.min.toArray(), `${shape} ${n}`).toEqual(cells.boundingBox.min.toArray());
        expect(geo.boundingBox.max.toArray(), `${shape} ${n}`).toEqual(cells.boundingBox.max.toArray());
      }
    }
  });

  it('is the very same plate where nobody has been', () => {
    const vox = cut('box');
    vox.ball(31, 31, 31, 4, 0);
    const p = carvedGeometry(vox, 'box', SIZE, palette).attributes.position.array;
    const q = armourGeometry('box', SIZE).attributes.position.array;
    const floor = (a) => {
      let area = 0;
      for (let i = 0; i < a.length; i += 9) {
        if (a[i + 1] > 1e-6 || a[i + 4] > 1e-6 || a[i + 7] > 1e-6) continue;
        area += Math.abs((a[i + 3] - a[i]) * (a[i + 8] - a[i + 2]) - (a[i + 6] - a[i]) * (a[i + 5] - a[i + 2])) / 2;
      }
      return area;
    };
    expect(floor(p)).toBeCloseTo(floor(q), 5);
  });

  it('is marked where it is plate, and bare where it was cut', () => {
    const vox = cut('box');
    vox.ball(16, 31, 16, 6, 0);
    const span = carvedGeometry(vox, 'box', SIZE, palette).attributes.span.array;
    let marked = 0;
    for (let i = 0; i < span.length; i += 3) if (span[i] > 0) marked++;
    expect(marked).toBeGreaterThan(0);
    expect(marked).toBeLessThan(span.length / 3);
  });

  it('wears the paint it was given, on the plate', () => {
    const vox = cut('sphere');
    vox.paint(16, 31, 16, 6, 1, true);
    const geo = carvedGeometry(vox, 'sphere', SIZE, palette);
    const c = geo.attributes.color.array;
    const y = geo.attributes.position.array;
    let red = 0;
    let low = 0;
    for (let i = 0; i < c.length; i += 3) {
      if (c[i] < 0.9) continue;
      red++;
      if (y[i + 1] < 0.6) low++;
    }
    expect(red).toBeGreaterThan(0);
    expect(low, 'paint a long way from the brush').toBe(0);
    // Nothing was taken off, so nothing is uncovered.
    expect(sums(geo).volume).toBeCloseTo(sums(armourGeometry('sphere', SIZE)).volume, 4);
  });

  it('draws what has been built on', () => {
    // On a ball there is room inside its own box to put something.
    const vox = cut('sphere');
    const before = vox.solid;
    vox.brush(3, 28, 16, 2, 2);
    const put = (vox.solid - before) / vox.total;
    const got = sums(carvedGeometry(vox, 'sphere', SIZE, palette)).volume;
    expect(got - sums(armourGeometry('sphere', SIZE)).volume).toBeGreaterThan(put * 0.7);
  });

  it('leaves it to the cells when there is next to nothing left', () => {
    const vox = cut('box');
    vox.brush(16, 20, 16, 31, 0);
    vox.brush(2, 2, 2, 2, 1);
    expect(carvedGeometry(vox, 'box', SIZE, palette)).toBeNull();
  });

  it('knows a ball of sixteen for one after it was turned up to thirty-two', () => {
    const vox = cut('sphere', 16).setResolution(32, true);
    vox.ball(16, 31, 16, 4, 0);
    const got = sums(carvedGeometry(vox, 'sphere', SIZE, palette));
    // Against a ball of thirty-two it is notched all over: thousands.
    expect(got.tris).toBeLessThan(1600);
  });
});

describe('a block put back to its shape', () => {
  it('forgets that it was once turned up from sixteen', () => {
    const vox = cut('sphere', 16).setResolution(32, true);
    vox.ball(16, 31, 16, 4, 0);
    carvedGeometry(vox, 'sphere', SIZE, palette);
    vox.fillShape('sphere', 0);
    vox.ball(16, 31, 16, 14, 0);
    const fresh = cut('sphere');
    fresh.ball(16, 31, 16, 14, 0);
    const tris = (v) => sums(carvedGeometry(v, 'sphere', SIZE, palette)).tris;
    expect(tris(vox)).toBe(tris(fresh));
  });
});

describe('where a chisel is pointing', () => {
  const vox = cut('sphere');
  it('is the first cell there is, and the side of it that is facing', () => {
    const hit = vox.firstAlong([0.5, 3, 0.5], [0, -1, 0]);
    expect(hit).toMatchObject({ x: 16, z: 16, axis: 1, dir: 1 });
    expect(vox.data[vox.index(hit.x, hit.y, hit.z)]).toBeGreaterThan(0);
    expect(hit.y === 31 || !vox.data[vox.index(hit.x, hit.y + 1, hit.z)]).toBe(true);
  });

  it('goes through a hole, and past a corner that is not there', () => {
    const drilled = cut('box');
    for (let y = 0; y < 32; y++) drilled.brush(16, y, 16, 1, 0);
    expect(drilled.firstAlong([0.5, 3, 0.5], [0, -1, 0])).toBeNull();
    expect(vox.firstAlong([0.01, 3, 0.01], [0, -1, 0])).toBeNull();
    expect(vox.firstAlong([5, 5, 5], [1, 0, 0])).toBeNull();
  });

  it('is the same from every side, however long the line is drawn', () => {
    for (let a = 0; a < 3; a++) {
      for (const dir of [1, -1]) {
        for (const long of [0.01, 1, 40]) {
          const from = [0.5, 0.5, 0.5];
          from[a] += dir * 4;
          const along = [0, 0, 0];
          along[a] = -dir * long;
          expect(vox.firstAlong(from, along)).toMatchObject({ axis: a, dir });
        }
      }
    }
  });

  it('agrees with walking it a hair at a time', () => {
    const wild = cut('capsule');
    wild.ball(20, 24, 12, 6, 0);
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 200; k++) {
      const from = [rnd() * 4 - 1.5, rnd() * 4 - 1.5, 3];
      const to = [rnd(), rnd(), rnd()];
      const along = to.map((v, i) => v - from[i]);
      let want = null;
      for (let t = 0; t < 2 && !want; t += 0.0004) {
        const c = from.map((v, i) => Math.floor((v + along[i] * t) * 32));
        if (c.every((v) => v >= 0 && v < 32) && wild.data[wild.index(...c)]) want = c;
      }
      const got = wild.firstAlong(from, along);
      if (!want) continue;
      // Clipping a corner is under a step of the walk, so near is enough.
      expect(got).not.toBeNull();
      const off = Math.max(...want.map((v, i) => Math.abs(v - [got.x, got.y, got.z][i])));
      expect(off).toBeLessThanOrEqual(2);
    }
  });
});
