import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import * as Shapes from '../src/game/Shapes.js';
import { KITS, buildProp } from '../src/game/Props.js';
import { FLOOR_PLANS, floorPlan, layFloor, soften } from '../src/game/FloorPlan.js';
import { ARENAS, ARENA_ORDER } from '../src/game/Arenas.js';
import { World } from '../src/game/World.js';
import { Furniture } from '../src/game/PropBake.js';
import { installDom } from './helpers/dom.js';

// ============================================================
//  What the places are built out of.
//
//  The rule all of this has to keep: how a piece of cover LOOKS is one
//  thing and what it stops is another, and only one of them is the fight.
//  A rock can be given any number of ledges as long as the box the rounds
//  hit is the box it was before; two machines playing each other over a
//  wire, or a replay from last week, are only the same fight if it is.
// ============================================================

const plain = {
  cyl: (t, b, h, seg) => new THREE.CylinderGeometry(t, b, h, seg),
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  ball: (r) => new THREE.SphereGeometry(r, 12, 9),
};
const boxOf = (g) => { g.computeBoundingBox(); return g.boundingBox; };
const real = (g) => new THREE.Box3().setFromBufferAttribute(g.attributes.position);

describe('a shape that stands in for a plainer one', () => {
  const cases = [
    ['a crag', Shapes.crag(2.1, 3.4, 14, 7), plain.cyl(2.1, 3.4, 14, 7)],
    ['a six-sided crag', Shapes.crag(1, 4, 9, 6), plain.cyl(1, 4, 9, 6)],
    ['a crystal', Shapes.crystal(1.7, 3.1, 11, 5), plain.cyl(1.7, 3.1, 11, 5)],
    ['a boulder', Shapes.boulder(4.2), plain.ball(4.2)],
    ['a slab', Shapes.slab(5, 12, 2.2), plain.box(5, 12, 2.2)],
    ['a landing pad', Shapes.pad(9).deck, plain.box(18, 1.2, 18)],
  ];

  it('says it is exactly as big as that one', () => {
    // Exactly, not nearly: nearly is a different fight.
    for (const [name, made, was] of cases) {
      expect(made.boundingBox, `${name} does not know how big it is`).toBeTruthy();
      expect(made.boundingBox.equals(boxOf(was)), `${name} has changed size`).toBe(true);
    }
  });

  it('and is about as big as it says', () => {
    for (const [name, made, was] of cases) {
      const a = real(made).getSize(new THREE.Vector3());
      const b = boxOf(was).getSize(new THREE.Vector3());
      for (const k of ['x', 'y', 'z']) {
        // A round that stops in clear air is a round that was cheated.
        expect(a[k] / b[k], `${name} fills too little of ${k}`).toBeGreaterThan(0.72);
        expect(a[k] / b[k], `${name} sticks out in ${k}`).toBeLessThan(1.16);
      }
    }
  });

  it('is the same one every time', () => {
    for (const make of [
      () => Shapes.crag(2, 3, 12), () => Shapes.crystal(2, 3, 12),
      () => Shapes.boulder(3), () => Shapes.slab(4, 9, 2),
    ]) {
      expect([...make().attributes.position.array]).toEqual([...make().attributes.position.array]);
    }
  });

  it('faces outwards', () => {
    // Wound the wrong way round it is a hole in the shape of a rock. Added up
    // over every face, what is enclosed comes out positive only if they look out.
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const [name, made] of cases) {
      const p = made.attributes.position;
      let volume = 0;
      for (let i = 0; i < p.count; i += 3) {
        [a, b, c].forEach((v, j) => v.fromBufferAttribute(p, i + j));
        volume += a.dot(b.cross(c)) / 6;
      }
      const s = made.boundingBox.getSize(new THREE.Vector3());
      expect(volume / (s.x * s.y * s.z), `${name} is inside out`).toBeGreaterThan(0.1);
    }
  });
});

describe('light on the furniture', () => {
  it('is drawn round the edge of a thing, never across it', () => {
    // From above, which is half of every fight, a lit lid is a lamp as big
    // as the block it sits on.
    const mat = (name) => Object.assign(new THREE.MeshBasicMaterial(), { name });
    const [body, trim] = [mat('body'), mat('trim')];
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (const [kit, set] of Object.entries(KITS)) {
      set.forEach((_, i) => {
        let lit = 0;
        for (const m of buildProp(kit, i, 5.2, 14, body, trim)) {
          if (m.material !== trim || m.geometry.type === 'SphereGeometry') continue;
          m.updateMatrix();
          const p = m.geometry.attributes.position;
          const idx = m.geometry.index;
          const n = idx ? idx.count : p.count;
          for (let k = 0; k < n; k += 3) {
            [a, b, c].forEach((v, j) => v.fromBufferAttribute(p, idx ? idx.getX(k + j) : k + j)
              .applyMatrix4(m.matrix));
            // As seen from straight overhead, and only what faces up.
            const up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
            if (up > 0) lit += up / 2;
          }
        }
        expect(lit, `${kit} ${i} is a lamp from above`).toBeLessThan(26);
      });
    }
  });
});

describe('the picture on a surface', () => {
  const mesh = (g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial());

  it('is the same size on a big thing and a small one', () => {
    const across = (w) => {
      const m = Shapes.fitSurface(mesh(new THREE.BoxGeometry(w, 10, w)), [5, 5]);
      const uv = m.geometry.attributes.uv;
      let most = 0;
      for (let i = 16; i < 20; i++) most = Math.max(most, uv.getX(i));
      return most / w;
    };
    expect(across(2)).toBeCloseTo(across(16), 6);
  });

  it('is not put on twice when two pieces share a shape', () => {
    const one = mesh(new THREE.BoxGeometry(4, 4, 4));
    const two = one.clone();
    Shapes.fitSurface(one, [2, 2]);
    const once = [...one.geometry.attributes.uv.array];
    Shapes.fitSurface(two, [2, 2]);
    expect([...two.geometry.attributes.uv.array]).toEqual(once);
  });

  it('keeps the windows off the roof', () => {
    const m = Shapes.fitSurface(mesh(new THREE.BoxGeometry(6, 30, 6)), [26, 104], [0.002, 0.001]);
    const { uv, normal } = m.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      if (normal.getY(i) < 0.7) continue;
      expect(uv.getX(i)).toBeCloseTo(0.002, 6);
      expect(uv.getY(i)).toBeCloseTo(0.001, 6);
    }
  });
});

describe('what is drawn on the floor', () => {
  it('is something of its own in every place that has one', () => {
    const plans = ARENA_ORDER.filter((id) => !ARENAS[id].floorless).map((id) => ARENAS[id].plan);
    for (const plan of plans) expect(FLOOR_PLANS).toContain(plan);
    expect(new Set(plans).size, 'two places share a floor').toBe(plans.length);
    expect([...FLOOR_PLANS].sort()).toEqual([...plans].sort());
  });

  it('is nothing at all where there is nothing to draw with', () => {
    expect(floorPlan('streets', 96)).toBe(null);
    expect(floorPlan('no such thing', 96)).toBe(null);
    const m = layFloor(new THREE.MeshStandardMaterial(), null, { radius: 96, light: 0xffffff });
    expect(m.customProgramCacheKey()).toBe('floor|bare');
  });
});

describe('the lines on a floor, made soft', () => {
  const N = 1024;
  const red = (sheet, x, y) => sheet[(y * N + x) * 4];
  /** One lit texel, or a row of them, on a dark sheet with paint on it. */
  const sheet = (...lit) => {
    const out = new Uint8Array(N * N * 4);
    for (let o = 0; o < out.length; o += 4) out[o + 1] = 90;
    for (const [x, y] of lit) out[(y * N + x) * 4] = 255;
    soften(out);
    return out;
  };

  it('spreads a point the same way in every direction, and only so far', () => {
    const s = sheet([500, 300]);
    expect(red(s, 500, 300)).toBe(Math.round((255 * 16) / 144));
    for (const [x, y] of [[1, 0], [2, 0], [1, 1], [2, 1], [2, 2]]) {
      const all = [[x, y], [-x, y], [x, -y], [-x, -y], [y, x], [-y, x], [y, -x], [-y, -x]]
        .map(([u, v]) => red(s, 500 + u, 300 + v));
      expect(new Set(all).size, `${x},${y}: ${all}`).toBe(1);
      expect(all[0]).toBeGreaterThan(0);
    }
    expect(red(s, 503, 300)).toBe(0);
    expect(red(s, 500, 297)).toBe(0);
  });

  it('stops at the edge of the sheet and does not come round the other side', () => {
    const s = sheet([0, 10], [N - 1, 700], [40, 0], [90, N - 1]);
    expect([red(s, 0, 10), red(s, N - 1, 700), red(s, 40, 0), red(s, 90, N - 1)])
      .toEqual(Array(4).fill(Math.round((255 * 16) / 144)));
    expect([red(s, N - 1, 10), red(s, N - 1, 9), red(s, 0, 700), red(s, 0, 701)]).toEqual([0, 0, 0, 0]);
    expect([red(s, 40, N - 1), red(s, 90, 0)]).toEqual([0, 0]);
  });

  it('leaves the light and the paint on the same sheet alone', () => {
    const s = sheet([500, 300]);
    expect([s[1], s[2], s[(300 * N + 500) * 4 + 1]]).toEqual([90, 0, 90]);
  });
});

describe('what a fight is told about a place', () => {
  /** Every box and every pillar's strength, to the last bit. */
  const sum = (id) => {
    const w = new World(new THREE.Scene(), null, id);
    const view = new DataView(new ArrayBuffer(8));
    let h = 0x811c9dc5;
    const eat = (v) => {
      view.setFloat64(0, v);
      for (let i = 0; i < 8; i++) h = Math.imul(h ^ view.getUint8(i), 0x01000193);
    };
    for (const b of w.colliders) { b.min.toArray().forEach(eat); b.max.toArray().forEach(eat); }
    for (const p of w.pillars) eat(p.hp);
    return (h >>> 0).toString(16);
  };

  it('has not changed without anybody saying so', () => {
    // Cover may look like anything. If one of these moves, the places are
    // different places: old replays play out differently and two versions
    // cannot meet. Say so by raising RULES in core/constants.js, and then
    // write the new ones here.
    const dom = installDom();
    const now = Object.fromEntries(ARENA_ORDER.map((id) => [id, sum(id)]));
    dom.restore();
    expect(now).toMatchInlineSnapshot(`
      {
        "canyon": "bb03f012",
        "city": "fe17f130",
        "flats": "e8e4ffce",
        "moon": "6bab5b8b",
        "orbit": "23406370",
        "proving": "e1a7f1a0",
        "works": "5bdfb9b0",
      }
    `);
  });

  it('and poured furniture can still be taken away and put back', () => {
    const m = new THREE.Mesh(Shapes.crag(2, 3, 9), new THREE.MeshBasicMaterial());
    const f = new Furniture([m]);
    const at = f.meshes[0].geometry.attributes.position.array;
    const was = [...at];
    f.show(m, false);
    expect([...at]).not.toEqual(was);
    f.show(m, true);
    expect([...at]).toEqual(was);
  });
});
