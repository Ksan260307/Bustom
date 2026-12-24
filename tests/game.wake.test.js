import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Wake } from '../src/game/Wake.js';
import { Rig } from '../src/core/Rig.js';
import { PRESETS } from '../src/core/Assembly.js';

// ============================================================
//  What a fast machine leaves behind it.
//
//  Picture only, so what matters is that it comes and GOES: a streak kept
//  for a machine that has been shot to pieces is one no other machine can
//  have, and there are twenty-six for the whole field.
// ============================================================

/** As much of a robot as the wake ever asks about. */
function flyer({ isPlayer = false, preset = 'vesper' } = {}) {
  const rig = new Rig(PRESETS[preset].build());
  rig.bake();
  rig.root.updateMatrixWorld(true);
  return {
    rig, isPlayer, alive: true, object3D: rig.root,
    body: { boostOutput: 0, dashFlash: 0 }, weapons: { bladeGlow: 0 },
  };
}

function run(wake, robots, frames, each = null) {
  for (let i = 0; i < frames; i++) {
    each?.(i);
    for (const r of robots) r.rig.root.updateMatrixWorld(true);
    wake.update(robots, 1 / 60);
  }
}

const make = () => new Wake(new THREE.Scene());
const streaks = (wake) => wake.streaks.filter((s) => s.robot);

describe('the light a machine leaves behind', () => {
  it('nothing at all from one standing still', () => {
    const wake = make();
    run(wake, [flyer()], 30);
    expect(wake.liveCount).toBe(0);
  });

  it('a streak while a thruster burns, and none once it has died away', () => {
    const wake = make();
    const r = flyer();
    r.body.boostOutput = 1;
    run(wake, [r], 10, () => { r.rig.root.position.z += 0.5; });
    expect(streaks(wake).length).toBeGreaterThan(0);

    r.body.boostOutput = 0;
    run(wake, [r], 2);
    expect(streaks(wake).length, 'it fades rather than vanishing').toBeGreaterThan(0);
    run(wake, [r], 90);
    expect(streaks(wake).length).toBe(0);
  });

  it('gives back what a destroyed machine was using', () => {
    const wake = make();
    const r = flyer();
    r.body.boostOutput = 1;
    run(wake, [r], 10);
    r.alive = false;
    run(wake, [r], 60);
    expect(streaks(wake).length).toBe(0);
  });

  it('no one machine can take them all', () => {
    const wake = make();
    const all = Array.from({ length: 5 }, () => flyer());
    for (const r of all) { r.body.boostOutput = 1; r.weapons.bladeGlow = 1; }
    run(wake, all, 5);
    for (const r of all) {
      const n = streaks(wake).filter((s) => s.robot === r).length;
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it('a blade leaves a sheet as long as the blade, starting on it', () => {
    const wake = make();
    const r = flyer();
    r.weapons.bladeGlow = 1;
    run(wake, [r], 1);
    const [s] = streaks(wake);
    expect(s.node.bladeGlow).toBeTruthy();
    expect(s.ribbon.mat.uniforms.uSheet.value).toBe(1);

    const block = r.rig.nodes.get(s.node.part.parent);
    const long = Math.max(...block.part.size);
    const half = new THREE.Vector3().fromArray(s.ribbon.along.array, 0);
    expect(half.length()).toBeCloseTo(long / 2, 4);
    // Every edge of it, from the first frame. Edges with no length between
    // them and the blade are slivers, and slivers were white holes.
    const { array } = s.ribbon.along;
    for (let i = 0; i < array.length; i += 3) {
      expect(Math.hypot(array[i], array[i + 1], array[i + 2])).toBeGreaterThan(0.1);
    }
  });

  it('a dash leaves the machine standing where it was, for the player only', () => {
    const wake = make();
    const mine = flyer({ isPlayer: true });
    const theirs = flyer();
    run(wake, [mine, theirs], 2);
    mine.body.dashFlash = 1;
    theirs.body.dashFlash = 1;
    run(wake, [mine, theirs], 4);
    const ghosts = wake.shades.filter((g) => g.life > 0);
    expect(ghosts.length).toBeGreaterThan(0);
    const own = new Set(mine.rig.baked.meshes.map((m) => m.geometry));
    for (const g of ghosts) for (const m of g.meshes) if (m.visible) expect(own.has(m.geometry)).toBe(true);
    run(wake, [mine, theirs], 60);
    expect(wake.shades.some((g) => g.life > 0), 'and then it is gone').toBe(false);
  });

  it('and not for somebody who asked for less movement', () => {
    const wake = make();
    wake.ghosts = false;
    const mine = flyer({ isPlayer: true });
    run(wake, [mine], 2);
    mine.body.dashFlash = 1;
    run(wake, [mine], 6);
    expect(wake.shades.some((g) => g.life > 0)).toBe(false);
  });

  it('clearing leaves nothing drawn', () => {
    const wake = make();
    const mine = flyer({ isPlayer: true });
    run(wake, [mine], 2);
    mine.body.boostOutput = 1;
    mine.body.dashFlash = 1;
    run(wake, [mine], 6);
    expect(wake.liveCount).toBeGreaterThan(0);
    wake.clear();
    expect(wake.liveCount).toBe(0);
    expect(wake.group.children.some((m) => m.visible)).toBe(false);
  });
});
