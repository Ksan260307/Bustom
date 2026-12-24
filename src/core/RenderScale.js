// ============================================================
//  How many pixels the fight is drawn into, decided by the machine.
//
//  Measured in the shipped shell on a small laptop (Intel N100, 1600×900):
//  the practice field ran at 23.7 frames a second, with the graphics setting
//  where it ships.
//
//  Turning things off is the wrong lever for that. With the waste taken out,
//  nothing on the list was the cost: of 18.5 ms on the GPU, no shadow pass
//  bought 2.8, no reflections 2.2, no bloom 0.9, no normal map 0.5. What it
//  was, was pixels — so this moves the number of them, a step at a time, and
//  only as far as the machine in front of it needs.
//
//  Design notes:
//
//  - IT READS THE GPU'S OWN CLOCK where there is one. A frame interval says
//    "too slow" and never says by how much, and once a screen is keeping up
//    it says nothing at all: every interval is 16.7 whether the GPU took
//    four milliseconds or sixteen. Without a clock it still comes down by
//    the interval, and goes back up by trying it, more rarely each time it
//    was wrong.
//
//  - IT KNOWS WHAT THE STEP ABOVE COSTS before taking it. Going up is only
//    done when the answer already fits with room to spare, because a picture
//    that sharpens and softens once a second is worse than either.
//
//  - THE FIGHT NEVER HEARS ABOUT IT. This is output. Two players at two
//    different scales are in the same fight, step for step.
// ============================================================

/**
 * The ladder, dearest first.
 *
 * `cost` is what each step measured at against the top one, on the machine
 * above. Another GPU will have another curve; it is only used to guess what
 * the next step would come to, and the guess is checked by taking it.
 *
 * The shadow map comes down with the first step that draws less than a pixel
 * to a pixel. An edge drawn finer than the picture it falls across is 1.5 ms
 * spent on something nobody can be shown.
 */
export const RENDER_STEPS = [
  { scale: 1.00, msaa: 4, shadow: 2048, cost: 1.00 },
  { scale: 1.00, msaa: 2, shadow: 2048, cost: 0.90 },
  { scale: 0.86, msaa: 2, shadow: 1024, cost: 0.73 },
  { scale: 0.75, msaa: 2, shadow: 1024, cost: 0.63 },
  { scale: 0.66, msaa: 2, shadow: 1024, cost: 0.57 },
  { scale: 0.57, msaa: 2, shadow: 1024, cost: 0.51 },
];

/**
 * The ladder for a graphics setting that asks for this much multisampling.
 *
 * Steps the setting has already taken are dropped: with MSAA capped at two,
 * the second rung is the first one again, and a step that changes nothing is
 * a second spent waiting to find that out.
 */
export function stepsFor(msaa) {
  const out = [];
  for (const s of RENDER_STEPS) {
    const step = { ...s, msaa: Math.min(s.msaa, msaa) };
    const last = out[out.length - 1];
    if (last && last.scale === step.scale && last.msaa === step.msaa) continue;
    out.push(step);
  }
  return out;
}

/**
 * What the GPU may spend, in milliseconds.
 *
 * Not 16.7. The browser still has the read-out canvas to lay over the top
 * and the whole thing to hand to the screen, and none of that is inside the
 * number being measured: frames arrived 2.1 ms further apart than the clock
 * accounted for.
 */
export const GPU_BUDGET = 14.4;

/** An interval past this is a screen that missed a refresh. */
const SLOW_FRAME = 20;

/** How many readings one decision is made from. */
const WINDOW = 12;

/** Seconds before the first try at going back up, and the most it waits. */
const UP_WAIT = 4;
const UP_WAIT_MAX = 90;

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1];
};

export class RenderScale {
  constructor({ steps = RENDER_STEPS, budget = GPU_BUDGET } = {}) {
    this.steps = steps;
    this.budget = budget;
    this.enabled = true;
    this.reset();
  }

  /** Back to full size, knowing nothing. */
  reset() {
    this.index = 0;
    this._gpu = [];
    this._gaps = [];
    /** Seconds since the last change of step. */
    this._held = 0;
    this._wait = UP_WAIT;
    this._wentUp = false;
    return this;
  }

  get step() { return this.steps[this.enabled ? this.index : 0]; }

  setEnabled(on) {
    if (this.enabled === !!on) return this;
    this.enabled = !!on;
    return this.reset();
  }

  /** A different ladder, started from the top. */
  setSteps(steps) {
    this.steps = steps;
    return this.reset();
  }

  /** One reading off the GPU's clock, in milliseconds. */
  gpu(ms) {
    if (Number.isFinite(ms) && ms > 0) this._gpu.push(ms);
    return this;
  }

  /**
   * One displayed frame.
   *
   * @param {number} dt seconds since the last one
   * @returns {boolean} whether the step changed
   */
  frame(dt) {
    if (!this.enabled) return false;
    this._held += dt;
    // A gap that long is a tab that was away or an arena being built, and
    // neither is a reason to draw less. Only the GAP is thrown out: the
    // clock is believed however long the frame was, or a machine at four
    // frames a second would be the one that never got any help.
    if (dt <= 0.2) this._gaps.push(dt * 1000);
    if (this._gpu.length >= WINDOW) return this._byClock(median(this._take('_gpu')));
    // Only without a clock. With one, the readings are on their way.
    if (this._gaps.length >= WINDOW * 5) {
      const gap = median(this._take('_gaps'));
      if (!this._clocked) return this._byGap(gap);
    }
    return false;
  }

  _take(key) {
    const list = this[key];
    this[key] = [];
    return list;
  }

  _byClock(ms) {
    this._clocked = true;
    this._gaps = [];
    const here = this.steps[this.index].cost;
    const at = (i) => (ms * this.steps[i].cost) / here;
    if (ms > this.budget) {
      // Straight to the first step expected to fit, rather than one at a
      // time: a player should not watch the picture get worse five times.
      let i = this.index;
      while (i < this.steps.length - 1 && at(i) > this.budget) i++;
      return this._go(i);
    }
    if (this.index > 0 && this._held > this._wait
        && at(this.index - 1) < this.budget * 0.9) {
      return this._go(this.index - 1);
    }
    return false;
  }

  _byGap(ms) {
    if (ms > SLOW_FRAME) return this._go(Math.min(this.index + 1, this.steps.length - 1));
    if (this.index > 0 && this._held > this._wait * 3) return this._go(this.index - 1);
    return false;
  }

  _go(i) {
    if (i === this.index) return false;
    const up = i < this.index;
    if (!up && this._wentUp && this._held < this._wait) {
      // The last step up did not hold. Asking again straight away would get
      // the same answer, on screen, once every few seconds.
      this._wait = Math.min(UP_WAIT_MAX, this._wait * 3);
    }
    this._wentUp = up;
    this.index = i;
    this._held = 0;
    // Readings taken at the old size say nothing about the new one.
    this._gpu = [];
    this._gaps = [];
    return true;
  }
}

/**
 * The GPU's own clock on one stretch of drawing.
 *
 * The answer arrives a few frames after the question, so this never waits:
 * it asks again only once the last one has come back. Where the extension is
 * missing — and in a test, where there is no GPU — every call does nothing.
 */
export class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl?.getExtension?.('EXT_disjoint_timer_query_webgl2') ?? null;
    this._waiting = null;
    this._open = false;
  }

  begin() {
    if (!this.ext || this._waiting || this._open) return;
    this._waiting = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this._waiting);
    this._open = true;
  }

  end() {
    if (!this._open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this._open = false;
  }

  /** @returns {number|null} milliseconds, once, when an answer has arrived */
  read() {
    if (!this._waiting || this._open) return null;
    const { gl, ext } = this;
    if (gl.isContextLost()) { this._waiting = null; return null; }
    if (!gl.getQueryParameter(this._waiting, gl.QUERY_RESULT_AVAILABLE)) return null;
    // Disjoint means the clock itself was interrupted part way through — a
    // laptop changing power state, usually — and the number is not one.
    const broken = gl.getParameter(ext.GPU_DISJOINT_EXT);
    const ns = gl.getQueryParameter(this._waiting, gl.QUERY_RESULT);
    gl.deleteQuery(this._waiting);
    this._waiting = null;
    return broken ? null : ns / 1e6;
  }
}
