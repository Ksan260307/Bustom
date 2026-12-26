import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Assembly, assemblyFault } from '../src/core/Assembly.js';
import { PRESETS, PRESET_LIST } from '../src/core/Roster.js';
import { BUDGET, EQUIP_META, SIZE_MAX, SIZE_MIN } from '../src/core/constants.js';
import { STANDARD_COLORS } from '../src/core/Palette.js';
import { C } from '../src/core/Frame.js';
import { Rig } from '../src/core/Rig.js';
import { ON } from '../src/core/parts/Kit.js';
import { PART_GROUPS, PART_LIST, buildPart, partOf } from '../src/core/parts/index.js';
import {
  FIT_SIZES, coloursOf, fitPart, goesLeft, handed, lieOf, lieOut, sizeFor,
} from '../src/core/parts/Fit.js';
import { EN } from '../src/ui/strings.en.js';

// ============================================================
//  Two hundred ready-made parts.
//
//  Whether one of them is any good is for somebody to look at. What is held
//  here is what nobody would see until it was on a machine: that every one of
//  them opens, at every size, says what it is, and leaves enough of the
//  budget to build the rest of a robot with.
// ============================================================

describe('what is in the box', () => {
  it('has two hundred of them, twenty of each kind, all called something else', () => {
    expect(PART_LIST.length).toBe(200);
    for (const g of PART_GROUPS) expect(g.list.length, g.id).toBe(20);
    for (const of of ['id', 'label', 'blurb']) expect(new Set(PART_LIST.map((p) => p[of])).size, of).toBe(200);
    expect(new Set(PART_LIST.map((p) => EN[p.label])).size, 'in English').toBe(200);
  });

  it('says so in a line that fits its card, in both languages', () => {
    for (const p of PART_LIST) {
      expect(p.label.length, p.id).toBeLessThanOrEqual(12);
      expect(p.blurb.length, p.id).toBeLessThanOrEqual(34);
      expect(EN[p.label]?.length, p.id).toBeLessThanOrEqual(24);
      expect(EN[p.blurb]?.length, p.id).toBeLessThanOrEqual(84);
    }
  });

  it('knows which side each of them goes on by', () => {
    const faces = Object.values(ON);
    for (const p of PART_LIST) {
      expect(faces, p.id).toContain(p.on);
      expect(['square', 'lean', 'flush'], p.id).toContain(p.sit);
    }
  });

  it('has nothing for an id nobody drew', () => {
    expect(partOf('no-such-part')).toBeNull();
    expect(buildPart('no-such-part')).toBeNull();
    expect(fitPart('no-such-part')).toBeNull();
  });
});

describe('every one of them', () => {
  it('is a document like any other, and is the same one after being put away', () => {
    for (const p of PART_LIST) {
      const doc = buildPart(p.id);
      const kept = JSON.parse(JSON.stringify(doc.toJSON()));
      expect(assemblyFault(kept), p.id).toBeNull();
      expect(JSON.parse(JSON.stringify(Assembly.fromJSON(kept).toJSON())), p.id).toEqual(kept);
    }
  });

  it('leaves room for the rest of a machine', () => {
    for (const p of PART_LIST) {
      const { block, bone, equip } = buildPart(p.id).usage();
      expect(block, p.id).toBeLessThanOrEqual(BUDGET.block / 5);
      expect(bone, p.id).toBeLessThanOrEqual(BUDGET.bone / 4);
      expect(equip, p.id).toBeLessThanOrEqual(2);
      expect(block, p.id).toBeGreaterThan(0);
    }
  });

  it('is held on at a face, and is not a cloud of bits', () => {
    const box = new THREE.Box3();
    for (const p of PART_LIST) {
      const { bounds } = new Rig(buildPart(p.id));
      const size = box.copy(bounds).getSize(new THREE.Vector3()).toArray();
      for (const v of size) expect(Number.isFinite(v) && v > 0.05 && v < 9, `${p.id} ${size}`).toBe(true);
    }
  });

  it('is cut to the smallest size and the largest, and stays inside what a block may be', () => {
    for (const p of PART_LIST) {
      // The ends of it: everything between them is between them.
      for (const scale of [FIT_SIZES[0], FIT_SIZES.at(-1)]) {
        const doc = fitPart(p.id, { scale });
        const { block, voxel: _cells, ...rest } = doc.usage();
        const { block: drawn, voxel: _drawnCells, ...asDrawn } = buildPart(p.id).usage();
        expect(rest, `${p.id} at ${scale}`).toEqual(asDrawn);
        // What comes out longer than a block may be is laid as several.
        if (scale > 1) expect(block, `${p.id} at ${scale}`).toBeGreaterThanOrEqual(drawn);
        else expect(block, `${p.id} at ${scale}`).toBe(drawn);
        doc.walk((b) => {
          if (b.kind !== 'block') return;
          for (const v of b.size) expect(v >= SIZE_MIN && v <= SIZE_MAX, `${p.id} at ${scale}: ${v}`).toBe(true);
        });
      }
    }
  });

  it('has the plate on it that its card says it has', () => {
    for (const p of PART_LIST) {
      const said = /(?:、|。)?([ァ-ヶー]+)(?:のプレート)?つき$/.exec(p.blurb)?.[1];
      const on = buildPart(p.id).equips().map((e) => EQUIP_META[e.equipType].label);
      if (said && Object.values(EQUIP_META).some((m) => m.label === said)) expect(on, p.id).toContain(said);
    }
  });
});

describe('making one suit the machine it is going on', () => {
  it('cuts it to the height of the machine', () => {
    expect(sizeFor([4, 8, 3], 40)).toBe(1);
    expect(sizeFor([2, 4, 2], 40)).toBe(0.5);
    expect(sizeFor([9, 16, 9], 40)).toBe(2);
    // Long and low is big, too.
    expect(sizeFor([4, 4, 16], 40)).toBe(1.5);
    // Nothing to go by yet.
    expect(sizeFor([1, 1, 1], 1)).toBe(1);
    for (const { id } of PRESET_LIST) {
      const a = PRESETS[id].build();
      expect(FIT_SIZES, id).toContain(sizeFor(new Rig(a).bounds.getSize(new THREE.Vector3()).toArray(), a.usage().block));
    }
  });

  it('finds what a machine is painted, and paints the part to match', () => {
    const a = PRESETS.biped.build();
    const colours = coloursOf(a);
    expect(colours.main).not.toBe(colours.accent);
    const was = buildPart('arm-basic');
    const now = fitPart('arm-basic', { colours: { main: 0x123456, accent: 0x654321, frame: 0x010203 } });
    expect(was.palette.colors).toContain(STANDARD_COLORS[C.white]);
    expect(now.palette.colors).toContain(0x123456);
    expect(now.palette.colors).not.toContain(STANDARD_COLORS[C.white]);
    // ...and the one in the box is as it was.
    expect(buildPart('arm-basic').palette.colors).toContain(STANDARD_COLORS[C.white]);
    expect(coloursOf(new Assembly('BARE'))).toBeNull();
  });

  it('leaves alone the ones whose colours are the point of them', () => {
    const own = PART_LIST.filter((p) => p.own);
    expect(own.length).toBeGreaterThan(5);
    for (const p of own) {
      expect(fitPart(p.id, { colours: { main: 0x123456, accent: 0x654321, frame: 0x010203 } }).palette.colors, p.id)
        .toEqual(buildPart(p.id).palette.colors);
    }
  });

  it('turns it to the face it is going on, and keeps a head upright on all of them', () => {
    const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.5, 0.7, 0.5]];
    const out = new THREE.Vector3();
    for (const p of PART_LIST) {
      for (const n of FACES) {
        const left = goesLeft(p, n, n[0]);
        const q = lieOf(p, n, left);
        expect(Math.abs(q.length() - 1), p.id).toBeLessThan(1e-6);
        if (p.sit === 'square') expect(q.toArray(), p.id).toEqual([0, 0, 0, 1]);
        if (p.sit !== 'flush') continue;
        const want = new THREE.Vector3(...n).normalize();
        expect(out.copy(lieOut(p, left)).applyQuaternion(q).dot(want), `${p.id} on ${n}`).toBeGreaterThan(0.999);
      }
    }
  });

  it('has a left one and a right one of whatever goes on a side', () => {
    const side = PART_LIST.find(handed);
    expect(goesLeft(side, [-1, 0, 0], 3)).toBe(true);
    expect(goesLeft(side, [1, 0, 0], -3)).toBe(false);
    // On top, it goes by where it is.
    expect(goesLeft(side, [0, 1, 0], -1)).toBe(true);
    expect(goesLeft(side, [0, 1, 0], 1)).toBe(false);
    expect(goesLeft(PART_LIST.find((p) => !handed(p)), [-1, 0, 0], -3)).toBe(false);
  });
});
