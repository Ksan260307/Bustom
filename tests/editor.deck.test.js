import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Deck, GUIDE } from '../src/editor/Deck.js';
import { RING_GUIDE_COLOR } from '../src/core/Rig.js';

describe('the floor of the garage', () => {
  it('goes into a scene, and comes out of it with nothing left behind', () => {
    const scene = new THREE.Scene();
    const deck = new Deck(scene);
    const made = [];
    scene.traverse((o) => { if (o.isMesh) made.push(o); });
    expect(made.length).toBeGreaterThan(0);

    let freed = 0;
    for (const m of made) m.geometry.addEventListener('dispose', () => { freed++; });
    deck.dispose();
    const left = [];
    scene.traverse((o) => { if (o.isMesh) left.push(o.name || o.type); });
    expect(left).toEqual([]);
    expect(freed).toBe(made.length);
  });

  it('has one colour for everything that is a guide', () => {
    expect(RING_GUIDE_COLOR).toBe(GUIDE);
  });
});
