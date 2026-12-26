import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Frame, C } from '../src/core/Frame.js';
import { Rig } from '../src/core/Rig.js';
import { PRESET_LIST } from '../src/core/Roster.js';
import { EQUIP, SIZE_MAX } from '../src/core/constants.js';
import { SHAPE } from '../src/core/Shapes.js';

// ============================================================
//  What a machine is drawn with.
//
//  No block is longer than four metres. A longer one used to come out four
//  metres long in the middle of where it was drawn, and nothing said so: the
//  keel of a warship was a brick with a warship's distance round it.
// ============================================================

const boxOf = (a) => {
  const rig = new Rig(a);
  const size = rig.bounds.getSize(new THREE.Vector3());
  rig.dispose();
  return size;
};
/** Every block but the core, by where it is along the way it was laid. */
const pieces = (f, label) => [...f.a.parts.values()].filter((p) => p.label === label)
  .map((p) => ({ ...p, at: f.at.get(p.id).p })).sort((a, b) => a.at.y - b.at.y);

describe('something longer than a block may be', () => {
  for (const shape of [SHAPE.BOX, SHAPE.BEVEL, SHAPE.HEX, SHAPE.CYLINDER, SHAPE.OCTA]) {
    it(`is as long as it was drawn: ${shape}`, () => {
      const f = new Frame('LONG');
      f.span(f.core, [0, 1, 0], [0, 11, 0], [1, 1], shape, C.white, 'SPAR');
      const run = pieces(f, 'SPAR');
      expect(run.length).toBeGreaterThan(2);
      for (const p of run) expect(Math.max(...p.size)).toBeLessThanOrEqual(SIZE_MAX);
      // From half a metre under the middle of the core to the far end of it.
      expect(boxOf(f.a).y).toBeCloseTo(11.5, 0);
      // And no daylight anywhere along it.
      for (let i = 1; i < run.length; i++) {
        const [lo, hi] = [run[i - 1], run[i]];
        expect(hi.at.y - hi.size[1] / 2, `${i}`).toBeLessThan(lo.at.y + lo.size[1] / 2);
      }
    });
  }

  it('gives back the middle of it, and a plate goes on the end that looks that way', () => {
    const f = new Frame('LONG');
    const spar = f.block(f.core, [0, 6, 0], [1, 10, 1], SHAPE.BOX, C.white, 'SPAR');
    expect(f.at.get(spar.id).p.y).toBeCloseTo(6, 5);
    const run = pieces(f, 'SPAR');
    const top = f.plate(spar, 2, EQUIP.BEAM, 0.5);
    const bottom = f.plate(spar, 3, EQUIP.SHOT, 0.5);
    expect(top.parent).toBe(run.at(-1).id);
    expect(bottom.parent).toBe(run[0].id);
  });

  it('has one on the core, where it is what the core is under', () => {
    const f = new Frame('LONG');
    const hull = f.hull([1.5, 1.5, 7], SHAPE.BEVEL, C.white);
    expect(f.at.get(hull.id).p.length()).toBeCloseTo(0, 5);
  });

  it('is one block, where one will do', () => {
    const f = new Frame('SHORT');
    f.block(f.core, [0, 3, 0], [1, 4, 1], SHAPE.BOX, C.white, 'SPAR');
    expect(pieces(f, 'SPAR').length).toBe(1);
  });
});

describe('what is drawn with it', () => {
  it('is a machine anybody could lay by hand: nothing on it is over the size', () => {
    for (const p of PRESET_LIST) {
      for (const part of p.build().parts.values()) {
        if (part.size?.length === 3) expect(Math.max(...part.size), `${p.id}: ${part.label}`).toBeLessThanOrEqual(SIZE_MAX);
      }
    }
  });
});
