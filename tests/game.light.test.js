import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SIGN, Signs, Strokes } from '../src/game/Light.js';
import { Barriers } from '../src/game/Barrier.js';
import { Ribbon } from '../src/game/Glow.js';
import { Wake } from '../src/game/Wake.js';
import { Rig } from '../src/core/Rig.js';
import { PRESETS } from '../src/core/Assembly.js';

// ============================================================
//  The light itself: the buffers it is written into, the shell a barrier is,
//  and the sheet a blade leaves.
//
//  What it LOOKS like is read back off the screen by the smoke run, which is
//  the only place there is one. What is here is what can go wrong before it
//  gets that far: a row left over from the last frame, a cell whose corners
//  disagree, a sheet with its bright edge along the hand.
// ============================================================

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WHITE = new THREE.Color(0xffffff);

describe('strokes and signs', () => {
  it('draws what was written since the last time, and nothing older', () => {
    const s = new Strokes(8);
    s.begin();
    for (let i = 0; i < 5; i++) s.add(V(), V(0, 0, i), WHITE, 0.1);
    s.end();
    expect(s.geo.instanceCount).toBe(5);
    s.begin();
    s.add(V(), V(0, 0, 1), WHITE, 0.1);
    s.end();
    expect(s.geo.instanceCount).toBe(1);
    s.dispose();
  });

  it('sends only as much of the buffer as there is something in', () => {
    const s = new Strokes(500);
    s.begin();
    s.add(V(), V(0, 0, 1), WHITE, 0.1);
    s.end();
    expect(s.rows.updateRanges).toEqual([{ start: 0, count: 14 }]);
    s.dispose();
  });

  it('runs out rather than running over', () => {
    const s = new Signs(2);
    s.begin();
    expect(s.add(SIGN.RING, V(), WHITE, 1)).toBe(true);
    expect(s.add(SIGN.RING, V(), WHITE, 1)).toBe(true);
    expect(s.add(SIGN.RING, V(), WHITE, 1)).toBe(false);
    s.end();
    expect(s.spilt).toBe(1);
    expect(s.geo.instanceCount).toBe(2);
    s.dispose();
  });

  it('goes through the renderer once with nothing in it, and then only when there is', () => {
    // The shader is built the first time it is drawn, and that must not be
    // the first shot of the fight.
    const s = new Strokes(4);
    s.begin().end();
    expect(s.mesh.visible, 'asked for before it is needed').toBe(true);
    s.ready = true;
    s.begin().end();
    expect(s.mesh.visible, 'and never again for nothing').toBe(false);
    s.dispose();
  });
});

describe('a barrier', () => {
  const machine = () => ({
    alive: true, radius: 2, position: V(1, 2, 3), body: { forward: V(0, 0, 1) },
    shield: { hp: 100, maxHp: 100, t: 4, seconds: 4, reach: 1, color: 0x6a5cff },
  });

  it('is cells that agree with their neighbours about which cell they are', () => {
    // Each corner of a triangle carries a number, and the same corner is in
    // five or six triangles. If they drew differently a cell going out would
    // take a wedge of itself and leave the rest.
    const b = new Barriers(new THREE.Scene());
    const { position, corner, lot } = b.geo.attributes;
    const drew = new Map();
    for (let i = 0; i < position.count; i++) {
      const k = i % 3;
      expect([corner.getX(i), corner.getY(i), corner.getZ(i)]).toEqual([0, 1, 2].map((j) => +(j === k)));
      const key = [position.getX(i), position.getY(i), position.getZ(i)].map((x) => x.toFixed(3) + 0).join();
      const mine = [lot.getX(i), lot.getY(i), lot.getZ(i)][k];
      if (drew.has(key)) expect(mine).toBe(drew.get(key));
      drew.set(key, mine);
    }
    expect(drew.size, 'enough of them to be a skin').toBeGreaterThan(100);
    b.dispose();
  });

  it('goes up, is struck, and thins out', () => {
    const b = new Barriers(new THREE.Scene());
    const m = machine();
    b.update([m], 1 / 60);
    const mesh = b.of.get(m);
    const u = mesh.material.uniforms;
    expect(mesh.visible).toBe(true);
    expect(mesh.position.toArray()).toEqual([1, 2, 3]);
    expect(mesh.scale.x, 'as big as what it stops').toBe(3);
    expect(u.uOpen.value, 'not all at once').toBeLessThan(0.1);
    m.shield.t -= 1;
    b.update([m], 1 / 60);
    expect(u.uOpen.value).toBe(1);

    b.struck(m, V(1, 2, 13));
    expect([u.uHit.value.x, u.uHit.value.y, u.uHit.value.z, u.uHit.value.w]).toEqual([0, 0, 1, 0]);
    m.shield.hp = 25;
    b.update([m], 1 / 60);
    expect(u.uHit.value.w).toBeGreaterThan(0);
    expect(u.uLeft.value).toBeCloseTo(0.25, 5);

    m.shield = null;
    b.update([m], 1 / 60);
    expect(mesh.visible).toBe(false);
    b.dispose();
  });

  it('takes its shell back from a machine that is gone', () => {
    // They were kept by machine, and machines are rebuilt at every edit: one
    // ball of geometry and one material left behind each time.
    const scene = new THREE.Scene();
    const b = new Barriers(scene);
    for (let i = 0; i < 20; i++) b.update([machine()], 1 / 60);
    expect(b.of.size).toBe(1);
    expect(scene.children.length).toBeLessThan(4);
    b.dispose();
    expect(scene.children).toHaveLength(0);
  });
});

describe('the sheet off a blade', () => {
  it('follows the curve of the swing, not the corners of it', () => {
    // Thirty degrees a picture, three points to each. Halfway along the last
    // stretch the edge should be out near the arc, and straight across from
    // one picture to the next it is not.
    const r = new Ribbon(48);
    const at = (deg) => {
      const a = (deg * Math.PI) / 180;
      return V(Math.cos(a), 0, Math.sin(a));
    };
    r.start(at(0), 0xffffff, 1, at(0));
    for (let d = 30; d <= 120; d += 30) r.sweep(at(d), at(d), 1, 3);
    const p = r.at.array;
    const out = [];
    for (let i = p.length - 6 * 6; i < p.length; i += 6) out.push(Math.hypot(p[i], p[i + 1], p[i + 2]));
    const chord = Math.cos((30 * Math.PI) / 180 / 2);
    for (const d of out) expect(d).toBeGreaterThan(chord + 0.005);
    r.dispose();
  });

  it('has its bright edge along the point, whichever way round it was built', () => {
    for (const preset of ['vesper', 'lance', 'hopper']) {
      const rig = new Rig(PRESETS[preset].build());
      rig.root.updateMatrixWorld(true);
      for (const node of rig.equipNodes) {
        if (!node.bladeGlow) continue;
        const s = { node, robot: { rig }, way: 0 };
        const half = Wake.edge(s, V());
        const host = rig.nodes.get(node.part.parent);
        const mid = V().setFromMatrixPosition(host.group.matrixWorld);
        const hand = V().setFromMatrixPosition(rig.nodes.get(host.part.parent).group.matrixWorld);
        expect(mid.clone().add(half).distanceTo(hand), preset)
          .toBeGreaterThanOrEqual(mid.clone().sub(half).distanceTo(hand));
        // And it does not change its mind while the arm goes round.
        const { way } = s;
        rig.root.rotation.set(1, 2, 3);
        rig.root.updateMatrixWorld(true);
        Wake.edge(s, V());
        expect(s.way).toBe(way);
      }
      rig.dispose();
    }
  });
});

describe('what a sign is drawn on', () => {
  it('is a wheel round everything that is lit, with nothing left between its spokes', () => {
    const { geo } = new Signs(4);
    const at = geo.getAttribute('position');
    const index = geo.getIndex();
    // As the shader has it for something with no hole: z is the hub.
    const p = (i) => [at.getX(i), at.getY(i)].map((v) => (at.getZ(i) > 0.5 ? 0 : v));
    const inside = (x, y, a, b, d) => {
      const side = (u, v) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
      const s = [side(a, b), side(b, d), side(d, a)];
      return s.every((v) => v >= -1e-9) || s.every((v) => v <= 1e-9);
    };
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * Math.PI * 2;
      for (const r of [0.05, 0.5, 0.999]) {
        const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
        let hit = 0;
        for (let i = 0; i < index.count; i += 3) {
          const t = [0, 1, 2].map((n) => p(index.getX(i + n)));
          // A spoke with no hole has one side of no length, and is not there.
          const area = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
          if (Math.abs(area) > 1e-9 && inside(x, y, ...t)) hit++;
        }
        expect(hit, `${k} at ${r}`).toBeGreaterThan(0);
      }
    }
  });
});
