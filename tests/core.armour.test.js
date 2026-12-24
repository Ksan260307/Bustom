import { describe, it, expect } from 'vitest';
import { armourGeometry } from '../src/core/Armour.js';
import { SHAPES } from '../src/core/Shapes.js';
import { VoxelBlock } from '../src/core/VoxelBlock.js';

// ============================================================
//  An uncarved block, drawn as a plate instead of as its cells.
//
//  It has to be the SAME SOLID. Everything that decides a fight reads the
//  grid, so a picture that disagreed with it would be a machine that can be
//  hit where it is not.
// ============================================================

const SIZES = [[1, 1, 1], [0.5, 1.6, 0.6], [2, 0.3, 1.2]];

/** Signed volume, which also says whether every face points outward. */
function volume(geo) {
  const p = geo.attributes.position.array;
  let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    v += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7])
      - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6])
      + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
  }
  return v / 6;
}

describe('a plate stands for its block', () => {
  for (const shape of Object.keys(SHAPES)) {
    it(`${shape} fills the space its cells do`, () => {
      const vox = new VoxelBlock(32, 0).fillShape(shape, 0);
      const cells = vox.solid / vox.total;
      for (const size of SIZES) {
        const geo = armourGeometry(shape, size);
        // A cross is three bars through one another, counted where they meet.
        const v = volume(geo) - (shape === 'cross' ? 2 * 0.35 ** 3 : 0);
        expect(v / cells, size.join('×')).toBeGreaterThan(0.86);
        expect(v / cells, size.join('×')).toBeLessThan(1.05);
        const p = geo.attributes.position.array;
        for (const x of p) { expect(x).toBeGreaterThan(-1e-6); expect(x).toBeLessThan(1 + 1e-6); }
      }
    });
  }

  it('its edges are broken by the metre, not by the cell', () => {
    // The same 7 cm on a slab and on a cube, or a long part has long ones.
    const cut = (size) => {
      const p = armourGeometry('box', size).attributes.position.array;
      let widest = 0;
      for (let i = 0; i < p.length; i += 3) if (p[i + 1] > 1 - 1e-6) widest = Math.max(widest, p[i]);
      return (1 - widest) * size[0];
    };
    expect(cut([1, 1, 1])).toBeCloseTo(cut([4, 1, 1]), 5);
  });

  it('is a fraction of the triangles', () => {
    for (const shape of ['sphere', 'capsule', 'bevel', 'dome']) {
      const cells = new VoxelBlock(32, 0).fillShape(shape, 0);
      const was = cells.geometry({ version: 1, get: () => 0xffffff }).attributes.position.count;
      expect(armourGeometry(shape, [1, 1, 1]).attributes.position.count, shape).toBeLessThan(was / 3);
    }
  });

  it('says where on the part each point is, in metres', () => {
    const geo = armourGeometry('box', [2, 1, 4]);
    const { position, cell, span } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      expect(cell.getZ(i)).toBeCloseTo((position.getZ(i) - 0.5) * 4, 5);
      expect([span.getX(i), span.getY(i), span.getZ(i)]).toEqual([1, 0.5, 2]);
    }
  });
});
