import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';
import * as THREE from 'three';
import { installDom } from './helpers/dom.js';

// Panoramas and sprites are files fetched from the kit, which is optional
// and not in the repository. The backdrop is built to work without any of
// it — that is the fallback path, and it is the one worth testing.
vi.mock('../src/game/Kit.js', () => ({
  spaceMap: () => null,
  fxSprite: () => null,
  skyPanorama: () => null,
  SKY_MEAN: {},
}));

const { makeBackdrop } = await import('../src/game/Backdrop.js');
const { SKYLINES } = await import('../src/game/Skyline.js');
const { ARENAS, ARENA_ORDER } = await import('../src/game/Arenas.js');

// ============================================================
//  What sits behind an arena.
//
//  Seven places, and the backdrop is most of what tells them apart at a
//  glance — the ridge of silhouettes on the horizon, or, where there is no
//  horizon, stars. It is a pure function of the arena description, which
//  makes it one of the easier things in the game to hold still, and it had
//  nothing on it.
//
//  The part with a reason written beside it is the `sky` sub-group: stars,
//  dust and a planet ride WITH the camera, because a sphere centred on the
//  world origin has half of itself past a 900-metre far plane from anywhere
//  but the middle of the map — so the sky would empty and refill as the
//  camera crossed the arena or a lock swung it round.
// ============================================================

/** Count what a group is actually made of. */
function census(group) {
  let meshes = 0;
  let points = 0;
  let geometries = 0;
  group.traverse((o) => {
    if (o.isMesh) meshes++;
    if (o.isPoints) points++;
    if (o.geometry) geometries++;
  });
  return { meshes, points, geometries };
}

describe('the backdrop', () => {
  // Nebulae and gradients are painted into canvases, so there has to be a
  // document to make one in.
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('builds one for every place there is', () => {
    for (const id of ARENA_ORDER) {
      expect(() => makeBackdrop(ARENAS[id]), `${id} would not build`).not.toThrow();
    }
  });

  it('and puts something in every one of them', () => {
    // A place with an empty backdrop is a place that looks unfinished, and
    // it would not throw to tell anybody about it.
    for (const id of ARENA_ORDER) {
      const back = makeBackdrop(ARENAS[id]);
      const { meshes, points } = census(back);
      expect(meshes + points, `${id} has nothing behind it`).toBeGreaterThan(0);
    }
  });

  it('keeps the far-away things on a group that rides with the camera', () => {
    /*
     * Not decoration: a sphere centred on the world origin has half of
     * itself past the far plane from anywhere but the middle of the map, so
     * without this the sky empties and refills as the camera moves.
     */
    for (const id of ARENA_ORDER) {
      const back = makeBackdrop(ARENAS[id]);
      expect(back.userData.sky, `${id} has no camera-riding group`).toBeTruthy();
      expect(back.userData.sky.name).toBe('sky');
      expect(back.children, 'the sky group is not in the backdrop')
        .toContain(back.userData.sky);
    }
  });

  it('gives a place with no horizon stars instead of a ridge', () => {
    // Orbit is floorless. A ridge of silhouettes needs a ground to stand on.
    const orbit = makeBackdrop(ARENAS.orbit);
    expect(census(orbit).points, 'nothing in the sky above a floorless arena')
      .toBeGreaterThan(0);
  });

  it('and a place with a horizon something standing on it', () => {
    const city = makeBackdrop(ARENAS.city);
    expect(census(city).meshes, 'no skyline behind the city').toBeGreaterThan(0);
  });

  it('throws all of it away when asked', () => {
    const back = makeBackdrop(ARENAS.city);
    expect(typeof back.userData.dispose, 'no way to free a backdrop')
      .toBe('function');

    // Count what claims to own resources, then watch them all be released.
    const freed = new Set();
    back.traverse((o) => {
      if (o.geometry) {
        const real = o.geometry.dispose.bind(o.geometry);
        o.geometry.dispose = () => { freed.add(o.geometry); real(); };
      }
      for (const m of [o.material].flat()) {
        if (!m) continue;
        const real = m.dispose.bind(m);
        m.dispose = () => { freed.add(m); real(); };
      }
    });
    back.userData.dispose();
    expect(freed.size, 'the backdrop was thrown away without freeing anything')
      .toBeGreaterThan(0);
  });

  it('and does not mind being thrown away twice', () => {
    // Leaving one arena for another can reach this from more than one path.
    const back = makeBackdrop(ARENAS.works);
    back.userData.dispose();
    expect(() => back.userData.dispose()).not.toThrow();
  });

  it('builds the same place the same way twice', () => {
    /*
     * The silhouettes are drawn from a seeded generator, so two players in
     * the same arena see the same skyline. A backdrop that differed per
     * build would also differ between two machines in one fight.
     */
    for (const id of ['city', 'canyon', 'orbit']) {
      const a = census(makeBackdrop(ARENAS[id]));
      const b = census(makeBackdrop(ARENAS[id]));
      expect(b, `${id} built differently the second time`).toEqual(a);
    }
  });

  it('and two different places differently', () => {
    // The backdrop is most of what tells one place from another at a glance.
    // By what is on the horizon rather than by how many pieces it is in: it
    // is one strip and one more behind it, wherever you are.
    const seen = new Set();
    for (const id of ARENA_ORDER) {
      const back = makeBackdrop(ARENAS[id]);
      const kinds = back.children.map((o) => o.userData.kind).filter(Boolean);
      const { meshes, points } = census(back);
      seen.add(`${kinds}:${meshes}:${points}`);
    }
    expect(seen.size, 'several arenas share an identical backdrop').toBe(ARENA_ORDER.length);
  });

  it('is a couple of draws, not a ring of cards', () => {
    // A hundred and twenty-eight in the city, once, for something nobody
    // ever gets closer to than sixty metres.
    for (const id of ARENA_ORDER) {
      const back = makeBackdrop(ARENAS[id]);
      const { meshes, points } = census(back);
      expect(meshes + points, `${id} spends too much on the distance`).toBeLessThanOrEqual(14);
    }
  });

  it('uses every silhouette it ships', () => {
    // Six profiles are written; a profile no arena names is scenery nobody
    // will ever see, and nothing would report it.
    const used = new Set();
    for (const id of ARENA_ORDER) {
      const ridge = ARENAS[id].backdrop?.ridge;
      if (ridge) used.add(ridge);
    }
    const unused = SKYLINES.filter((p) => !used.has(p));
    expect(unused.join(', '), 'a skyline no place uses').toBe('');
  });

  it('survives an arena with no backdrop description at all', () => {
    // Adding a place is meant to be data. Forgetting the optional half of
    // it should give a plain horizon, not an exception.
    const bare = { ...ARENAS.proving, backdrop: undefined };
    expect(() => makeBackdrop(bare)).not.toThrow();
  });

  it('and one that asks for a skyline that does not exist', () => {
    const wrong = { ...ARENAS.city, backdrop: { ...ARENAS.city.backdrop, ridge: 'nowhere' } };
    expect(() => makeBackdrop(wrong)).not.toThrow();
  });

  it('sits inside the world it is drawn for', () => {
    // Everything static is placed against the arena radius, so a backdrop
    // built for a small arena must not be scaled for a large one.
    const small = makeBackdrop({ ...ARENAS.works, radius: 60 });
    const large = makeBackdrop({ ...ARENAS.works, radius: 400 });
    const reach = (g) => {
      const box = new THREE.Box3().setFromObject(g);
      return Number.isFinite(box.max.x) ? box.max.x : 0;
    };
    expect(reach(large), 'the backdrop ignores how big the place is')
      .toBeGreaterThan(reach(small));
  });
});
