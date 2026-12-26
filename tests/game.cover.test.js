import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { World } from '../src/game/World.js';
import { Projectiles } from '../src/game/Weapons.js';

// ============================================================
//  Cover.
//
//  The arena has been full of pillars since the first build and they only
//  ever did one thing: break a lock. Rounds went straight through them, so
//  standing behind one looked like it should work and did not — which is
//  worse than having no cover at all.
// ============================================================

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** A real arena, pillars and all. */
function arena() {
  return new World(new THREE.Scene());
}

/** Somewhere inside the first pillar still standing. */
function insideCover(world) {
  return world.pillars[0].box.getCenter(new THREE.Vector3());
}

describe('the arena stops rounds', () => {
  let world;
  beforeEach(() => { world = arena(); });

  it('has pillars that can be worn down', () => {
    expect(world.pillars.length, 'there are some').toBeGreaterThan(0);
    for (const p of world.pillars) expect(p.hp, p.hp).toBeGreaterThan(0);
  });

  it('knows the difference between inside a pillar and open ground', () => {
    expect(world.blocksAt(insideCover(world)), 'in cover').toBe(true);
    expect(world.blocksAt(V(0, 2, 0)), 'and out in the middle').toBe(false);
  });

  it('a round that reaches a pillar stops there', () => {
    const proj = new Projectiles(new THREE.Scene(), world, { max: 8 });
    const at = insideCover(world);
    // Fired from just outside it, straight in.
    const from = at.clone().add(V(0, 0, -6));
    proj.spawn({
      position: from, direction: V(0, 0, 1), speed: 60, life: 3,
      damage: 5, radius: 0.2, owner: null,
    });
    for (let i = 0; i < 30 && proj.liveCount > 0; i++) proj.update(1 / 60, []);
    expect(proj.liveCount, 'it did not come out the other side').toBe(0);
  });

  it('and the same shot in the open keeps going', () => {
    const proj = new Projectiles(new THREE.Scene(), world, { max: 8 });
    proj.spawn({
      position: V(0, 3, 0), direction: V(0, 0, 1), speed: 60, life: 3,
      damage: 5, radius: 0.2, owner: null,
    });
    proj.update(1 / 60, []);
    expect(proj.liveCount, 'still in the air').toBe(1);
  });

  it('enough rounds take the pillar away', () => {
    // Cover that can never be taken is a place to stand and win from; cover
    // that runs out is a decision about when to leave it.
    const pillar = world.pillars[0];
    const at = pillar.box.getCenter(new THREE.Vector3());
    const before = world.colliders.length;
    let broke = null;
    for (let i = 0; i < 400 && !broke; i++) broke = world.damageCover(at, 20);
    expect(broke, 'it came down').toBe(pillar);
    expect(world.colliders.length, 'and stopped being solid').toBe(before - 1);
    expect(world.blocksAt(at), 'the line through it is open now').toBe(false);
    for (const m of pillar.mesh) expect(m.visible, 'and it is gone from the arena').toBe(false);
  });

  it('a new match is a new arena', () => {
    const pillar = world.pillars[0];
    const at = pillar.box.getCenter(new THREE.Vector3());
    const before = world.colliders.length;
    for (let i = 0; i < 400; i++) world.damageCover(at, 20);
    world.resetCover();
    expect(pillar.hp, 'back up').toBe(pillar.maxHp);
    expect(world.colliders.length).toBe(before);
    expect(world.blocksAt(at)).toBe(true);
    for (const m of pillar.mesh) expect(m.visible).toBe(true);
  });

  it('and that goes for the pillars that were only chipped', () => {
    // They stood through the restart at whatever they had left, so the same
    // seed with the same presses was not the same fight.
    const pillar = world.pillars[0];
    world.damageCover(insideCover(world), pillar.maxHp / 2);
    expect(pillar.hp).toBeLessThan(pillar.maxHp);
    const order = [...world.colliders];
    for (let i = 0; i < 400; i++) {
      world.damageCover(world.pillars[1].box.getCenter(new THREE.Vector3()), 20);
    }
    world.resetCover();
    for (const p of world.pillars) expect(p.hp).toBe(p.maxHp);
    // The order is part of the arena too: it is the order a machine wedged
    // between two of them is pushed out in.
    expect(world.colliders).toEqual(order);
  });

  it('what is on screen comes down with it, and nothing else does', () => {
    /** Corners the drawn arena has inside a box, that are not all one spot. */
    const cornersIn = (box) => {
      const seen = new Set();
      const v = new THREE.Vector3();
      for (const mesh of world.furniture.meshes) {
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          if (box.containsPoint(v)) seen.add(v.toArray().join());
        }
      }
      return seen.size;
    };
    const slack = (p) => p.box.clone().expandByScalar(0.01);
    const before = world.pillars.map((p) => cornersIn(slack(p)));
    expect(Math.min(...before), 'every pillar is drawn').toBeGreaterThan(4);

    const pillar = world.pillars[0];
    const at = insideCover(world);
    while (pillar.hp > 0) world.damageCover(at, 50);
    // One point left per piece, which is no triangles.
    expect(cornersIn(slack(pillar))).toBeLessThanOrEqual(pillar.mesh.length);
    world.pillars.slice(1).forEach((p, i) => {
      expect(cornersIn(slack(p)), `pillar ${i + 1}`).toBe(before[i + 1]);
    });

    world.resetCover();
    expect(world.pillars.map((p) => cornersIn(slack(p)))).toEqual(before);
  });

  it('is handed over in a few pieces, however much of it there is', () => {
    expect(world.furniture.meshes.length).toBeLessThanOrEqual(4);
    // Each poured once, and not left in the scene as well.
    for (const p of world.pillars) for (const m of p.mesh) expect(m.parent).toBe(null);
  });

  it('damage outside every pillar wears nothing down', () => {
    const hp = world.pillars.map((p) => p.hp);
    expect(world.damageCover(V(0, 2, 0), 500)).toBe(null);
    world.pillars.forEach((p, i) => expect(p.hp).toBe(hp[i]));
  });
});

// ============================================================
//  Where the weight sits, and what the colours are called.
//
//  Both are things the editor could not say: mass was reported without its
//  place, and sixteen swatches had no names at all.
// ============================================================

describe('what the machine is made of', () => {
  it('says where the weight sits, not just how much of it there is', async () => {
    const { computeStats } = await import('../src/core/Assembly.js');
const { PRESETS } = await import('../src/core/Roster.js');
    const { Rig } = await import('../src/core/Rig.js');
    const a = PRESETS.biped.build();
    const s = computeStats(a, new Rig(a));
    expect(s.balance, 'a centre of mass').toBeTruthy();
    expect(s.balance).toHaveLength(3);
    // A machine built symmetrically balances on its own centre line.
    expect(Math.abs(s.balance[0]), 'centred left to right').toBeLessThan(0.2);
    expect(Number.isFinite(s.balance[1])).toBe(true);
  });

  it('and says nothing rather than guessing without a rig', async () => {
    const { computeStats } = await import('../src/core/Assembly.js');
const { PRESETS } = await import('../src/core/Roster.js');
    expect(computeStats(PRESETS.biped.build()).balance).toBe(null);
  });

  it('the standard colours have names', async () => {
    const { COLOR_NAMES, colorName, STANDARD_COLORS } = await import('../src/core/Palette.js');
    expect(COLOR_NAMES).toHaveLength(STANDARD_COLORS.length);
    expect(colorName(0)).toBe(COLOR_NAMES[0]);
    // One somebody mixed is numbered rather than left blank.
    expect(colorName(STANDARD_COLORS.length)).toContain('カスタム');
  });

  it('a colour can be swapped for another throughout a block', async () => {
    const { VoxelBlock } = await import('../src/core/VoxelBlock.js');
    const v = new VoxelBlock(8, 3);
    expect(v.dominantColor()).toBe(3);
    expect(v.recolor(3, 6), 'it found some').toBe(true);
    expect(v.dominantColor(), 'and changed them').toBe(6);
    expect(v.recolor(3, 6), 'and says so when there are none').toBe(false);
  });
});
