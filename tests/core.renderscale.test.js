import { describe, it, expect } from 'vitest';
import {
  RenderScale, GpuTimer, RENDER_STEPS, GPU_BUDGET, stepsFor,
} from '../src/core/RenderScale.js';

// ============================================================
//  How many pixels the fight is drawn into.
//
//  A controller that watches its own output is the kind of thing that works
//  in the first minute and hunts up and down for the rest of the evening,
//  so most of what is held here is about it staying PUT.
// ============================================================

/**
 * Run a tuner against a machine that would take `full` ms for a frame at
 * the top step, and count how often the picture changed.
 */
function play(tuner, { full, seconds, clock = true, fps = 60, wobble = 0 }) {
  let changes = 0;
  let n = 0;
  for (let t = 0; t < seconds; t += 1 / fps) {
    const ms = full * tuner.step.cost * (1 + wobble * Math.sin(n * 1.7));
    // An answer from the clock comes back every few frames, not every one.
    if (clock && n % 4 === 0) tuner.gpu(ms);
    // A screen shows whole refreshes: a frame that misses one waits for two.
    const gap = Math.ceil(ms / 16.67) / 60;
    if (tuner.frame(gap)) changes++;
    n++;
  }
  return changes;
}

describe('a fight on a machine that can keep up', () => {
  it('is drawn in full, and left alone', () => {
    const t = new RenderScale();
    expect(play(t, { full: 6, seconds: 60 })).toBe(0);
    expect(t.step.scale).toBe(1);
    expect(t.step.msaa).toBe(4);
  });
});

describe('a fight on one that cannot', () => {
  it('comes down until it fits, in one move', () => {
    // 22.2 ms is this game on the integrated GPU it was measured on.
    const t = new RenderScale();
    const changes = play(t, { full: 22.2, seconds: 5 });
    expect(22.2 * t.step.cost).toBeLessThanOrEqual(GPU_BUDGET);
    expect(changes, 'the picture went soft once, not five times').toBe(1);
  });

  it('and then stays there', () => {
    const t = new RenderScale();
    play(t, { full: 20, seconds: 5, wobble: 0.04 });
    expect(play(t, { full: 20, seconds: 120, wobble: 0.04 })).toBe(0);
  });

  it('goes back up when the arena gets cheaper', () => {
    const t = new RenderScale();
    play(t, { full: 24, seconds: 5 });
    const down = t.index;
    play(t, { full: 9, seconds: 60 });
    expect(down).toBeGreaterThan(0);
    expect(t.index).toBe(0);
  });

  it('stops at the last step rather than falling off it', () => {
    const t = new RenderScale();
    play(t, { full: 400, seconds: 20 });
    expect(t.index).toBe(RENDER_STEPS.length - 1);
  });
});

describe('a machine whose GPU will not say', () => {
  it('still comes down, by the frames it misses', () => {
    const t = new RenderScale();
    play(t, { full: 22.2, seconds: 20, clock: false });
    expect(22.2 * t.step.cost).toBeLessThanOrEqual(16.7);
  });

  it('asks to go back up more and more rarely when the answer is no', () => {
    // All it can do is try. What it must not do is try every twelve
    // seconds for an hour: each try is half a second at thirty.
    const t = new RenderScale();
    const first = play(t, { full: 22.2, seconds: 60, clock: false });
    const later = play(t, { full: 22.2, seconds: 60, clock: false });
    expect(later).toBeLessThan(first);
    expect(later).toBeLessThanOrEqual(2);
  });
});

describe('turning it off', () => {
  it('is full size, whatever it had settled on', () => {
    const t = new RenderScale();
    play(t, { full: 40, seconds: 5 });
    expect(t.step.scale).toBeLessThan(1);
    t.setEnabled(false);
    expect(t.step.scale).toBe(1);
    expect(play(t, { full: 40, seconds: 5 })).toBe(0);
  });
});

describe('a tab that was away', () => {
  it('is not a slow frame', () => {
    const t = new RenderScale();
    for (let i = 0; i < 400; i++) t.frame(0.25);
    expect(t.index).toBe(0);
  });
});

describe('the ladder', () => {
  it('gets cheaper on every rung', () => {
    for (let i = 1; i < RENDER_STEPS.length; i++) {
      expect(RENDER_STEPS[i].cost).toBeLessThan(RENDER_STEPS[i - 1].cost);
    }
  });

  it('has no rung that changes nothing', () => {
    for (const msaa of [0, 2, 4]) {
      const steps = stepsFor(msaa);
      const seen = new Set(steps.map((s) => `${s.scale}/${s.msaa}`));
      expect(seen.size).toBe(steps.length);
      for (const s of steps) expect(s.msaa).toBeLessThanOrEqual(msaa);
    }
  });
});

describe('the clock', () => {
  it('does nothing at all where there is not one', () => {
    for (const gl of [undefined, null, { getExtension: () => null }]) {
      const c = new GpuTimer(gl);
      c.begin();
      c.end();
      expect(c.read()).toBe(null);
    }
  });

  /** Just enough of a context to ask a question of. */
  const context = () => {
    const gl = {
      made: 0, dropped: 0, ready: false, disjoint: false, ns: 12e6,
      QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
      getExtension: () => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 }),
      createQuery: () => { gl.made++; return {}; },
      deleteQuery: () => { gl.dropped++; },
      beginQuery() {}, endQuery() {},
      getQueryParameter: (_q, what) => (what === 1 ? gl.ready : gl.ns),
      getParameter: () => gl.disjoint,
      isContextLost: () => false,
    };
    return gl;
  };

  it('asks once and waits, rather than once a frame', () => {
    const gl = context();
    const c = new GpuTimer(gl);
    for (let i = 0; i < 5; i++) { c.begin(); c.end(); expect(c.read()).toBe(null); }
    expect(gl.made).toBe(1);
    gl.ready = true;
    expect(c.read()).toBeCloseTo(12);
    expect(c.read(), 'and is not read twice').toBe(null);
    expect(gl.dropped).toBe(1);
  });

  it('throws away a reading the clock itself disowns', () => {
    const gl = context();
    const c = new GpuTimer(gl);
    c.begin();
    c.end();
    gl.ready = true;
    gl.disjoint = true;
    expect(c.read()).toBe(null);
  });
});
