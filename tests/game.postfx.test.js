import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { PostFX } from '../src/game/PostFX.js';

// ============================================================
//  The pass everything is drawn through.
//
//  One HDR target for the whole app — the bench, the title screen and the
//  arena all go through here — so what it does with a setting is felt on
//  every screen at once.
//
//  Two things are worth holding. The first is that turning a quality knob
//  does not quietly leak a render target per press: the buffer is rebuilt
//  when the sample count changes and must be thrown away when it is.
//
//  The second is a rule with a reason written beside it, which is the kind
//  that gets "simplified" away later: reduced motion HALVES the hit flash
//  rather than removing it, because the flash is the one effect here that
//  carries information — it is how a player knows they were hit — while
//  chroma, lines and noise are decoration and go to nothing.
// ============================================================

/** A renderer that answers what PostFX asks and draws nothing. */
function fakeRenderer() {
  const r = {
    drawn: 0,
    targets: [],
    getDrawingBufferSize: (v) => (v ? v.set(1280, 720) : new THREE.Vector2(1280, 720)),
    getPixelRatio: () => 1,
    setRenderTarget(t) { r.targets.push(t); },
    render() { r.drawn++; },
    setSize() {},
    clear() {},
    getRenderTarget: () => null,
    getClearColor: (c) => c,
    getClearAlpha: () => 1,
    setClearColor() {},
  };
  return r;
}

const visual = (over = {}) => ({ chroma: 1, lines: 1, noise: 1, flash: 1, ...over });

describe('the post chain', () => {
  it('builds against a renderer and reports a size', () => {
    const fx = new PostFX(fakeRenderer());
    expect(fx.target, 'no scene buffer').toBeTruthy();
    expect(fx.target.width).toBeGreaterThan(0);
  });

  it('rebuilds the buffer when the sample count changes, and throws the old one away', () => {
    const fx = new PostFX(fakeRenderer());
    const first = fx.target;
    let disposed = false;
    first.dispose = () => { disposed = true; };

    fx.setQuality({ msaa: 0 });
    expect(fx.target, 'the buffer was not rebuilt').not.toBe(first);
    expect(disposed, 'the old buffer was left behind').toBe(true);
    expect(fx.uniforms.tDiffuse.value, 'the shader is still reading the old buffer')
      .toBe(fx.target.texture);
  });

  it('and does not rebuild it when nothing changed', () => {
    const fx = new PostFX(fakeRenderer());
    fx.setQuality({ msaa: 4 });
    const held = fx.target;
    fx.setQuality({ msaa: 4 });
    fx.setQuality({ msaa: 4 });
    expect(fx.target, 'a fresh buffer for a setting that did not move').toBe(held);
  });

  it('turns bloom off without pulling the buffer out from under it', () => {
    const fx = new PostFX(fakeRenderer());
    const held = fx.target;
    fx.setQuality({ bloom: false, msaa: 4 });
    expect(fx.uniforms.uBloom.value).toBe(0);
    expect(fx.target).toBe(held);
  });

  it('refuses a negative amount of bloom', () => {
    const fx = new PostFX(fakeRenderer());
    fx.setBloom(-5);
    expect(fx.bloomStrength).toBeGreaterThanOrEqual(0);
    expect(fx.uniforms.uBloom.value).toBeGreaterThanOrEqual(0);
  });

  it('carries the effects through at full strength by default', () => {
    const fx = new PostFX(fakeRenderer());
    fx.set(visual(), 1);
    expect(fx.uniforms.uChroma.value).toBe(1);
    expect(fx.uniforms.uLines.value).toBe(1);
    expect(fx.uniforms.uNoise.value).toBe(1);
    expect(fx.uniforms.uFlash.value).toBe(1);
  });

  it('takes the decoration away for somebody who asked for less motion', () => {
    const fx = new PostFX(fakeRenderer());
    fx.motionScale = 0;
    fx.set(visual(), 1);
    expect(fx.uniforms.uChroma.value, 'chroma is decoration').toBe(0);
    expect(fx.uniforms.uLines.value, 'speed lines are decoration').toBe(0);
    expect(fx.uniforms.uNoise.value, 'noise is decoration').toBe(0);
  });

  it('but keeps the hit flash, because that one says something', () => {
    /*
     * Halved, not removed. Being hit has to stay legible: it is the only
     * effect in this chain that carries information rather than mood, and
     * a player who cannot see it cannot tell they are losing.
     */
    const fx = new PostFX(fakeRenderer());
    fx.motionScale = 0;
    fx.set(visual({ flash: 1 }), 1);
    expect(fx.uniforms.uFlash.value, 'the hit flash was taken away entirely')
      .toBeGreaterThan(0);
    expect(fx.uniforms.uFlash.value, 'and it should be softened, not left alone')
      .toBeLessThan(1);
  });

  it('survives a frame with nothing happening in it', () => {
    const fx = new PostFX(fakeRenderer());
    expect(() => fx.set({}, 0)).not.toThrow();
    expect(fx.uniforms.uChroma.value).toBe(0);
    expect(fx.uniforms.uFlash.value).toBe(0);
  });

  it('draws the frame, and puts it back on the screen at the end', () => {
    const r = fakeRenderer();
    const fx = new PostFX(r);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    fx.render(scene, camera);
    expect(r.drawn, 'nothing was drawn').toBeGreaterThan(0);
    expect(r.targets[r.targets.length - 1], 'the last pass did not go to the screen')
      .toBe(null);
  });

  it('resizes without losing the shader’s hold on the buffer', () => {
    const fx = new PostFX(fakeRenderer());
    fx.setSize(640, 360);
    expect(fx.uniforms.tDiffuse.value).toBe(fx.target.texture);
    expect(fx.target.width).toBeGreaterThan(0);
  });

  it('does not copy down a depth buffer nobody reads', () => {
    // Three does unless told not to, and it was 3.6 ms of a 25.8 ms frame.
    const fx = new PostFX(fakeRenderer());
    expect(fx.target.resolveDepthBuffer).toBe(false);
    fx.setQuality({ msaa: 2 });
    expect(fx.target.resolveDepthBuffer, 'and not after a change of setting either').toBe(false);
  });

  it('draws the scene smaller without touching the glow', () => {
    const fx = new PostFX(fakeRenderer());
    fx.setSize(1280, 720);
    const glow = [fx.bright.width, fx.bloomA[0].width, fx.bloomB[0].width];
    expect(fx.uniforms.uSharp.value, 'nothing to sharpen at full size').toBe(0);

    fx.setScale(0.75);
    expect([fx.target.width, fx.target.height]).toEqual([960, 540]);
    expect([fx.bright.width, fx.bloomA[0].width, fx.bloomB[0].width],
      'every lamp would have swelled').toEqual(glow);
    expect(fx.uniforms.uSharp.value).toBeGreaterThan(0);
    expect(fx.uniforms.uTexel.value.x).toBeCloseTo(1 / 960);

    // The window can change while it is down there, and so can the setting.
    fx.setSize(800, 600);
    expect([fx.target.width, fx.target.height]).toEqual([600, 450]);
    fx.setQuality({ msaa: 0 });
    expect([fx.target.width, fx.target.height]).toEqual([600, 450]);
    fx.setScale(1);
    expect(fx.target.width).toBe(800);
  });
});
