// ============================================================
//  Tempo : how fast the fight's clock is let run.
//
//  A machine coming apart was over in the same sixteen milliseconds as a
//  round going wide. Holding the picture for three frames on the blow that
//  did it is what tells the hand that the shot connected; easing back in
//  after the LAST one is what makes the end of a wave an end.
//
//  It scales the time that is BANKED, never the size of a step. The fight
//  still advances in sixtieths and still comes out the same from the same
//  seed — it only gets fewer of them for a moment. Which is also why a
//  match against other people is not allowed one: their clocks are not ours
//  to hold.
// ============================================================

/** A frame that lasts longer than this has lost its own point. */
const LONGEST_HOLD = 0.12;

export class Tempo {
  constructor() { this.reset(); }

  reset() {
    this.held = 0;
    this.slowT = 0;
    this.slowFor = 0;
    this.rate = 1;
    return this;
  }

  /** Stop, for this many real seconds. The longest one asked for wins. */
  hold(seconds) {
    this.held = Math.min(LONGEST_HOLD, Math.max(this.held, seconds));
    return this;
  }

  /** Run at `rate` and ease back up to speed over `seconds`. */
  slow(rate, seconds) {
    this.rate = Math.min(1, Math.max(0.2, rate));
    this.slowFor = Math.max(1e-3, seconds);
    this.slowT = this.slowFor;
    return this;
  }

  get idle() { return this.held <= 0 && this.slowT <= 0; }

  /**
   * How much of the last `elapsed` real seconds the fight should be given.
   *
   * @param {number} elapsed
   * @param {boolean} [allowed] false where somebody else's clock is involved,
   *   or where the player has asked for less of this sort of thing
   */
  take(elapsed, allowed = true) {
    if (!allowed) { this.reset(); return elapsed; }
    let left = elapsed;
    if (this.held > 0) {
      const spent = Math.min(this.held, left);
      this.held -= spent;
      left -= spent;
    }
    if (this.slowT > 0 && left > 0) {
      // Half speed for the first half, then eased up: a jump back to full
      // speed reads as a dropped frame, and there is one of those already.
      const t = 1 - this.slowT / this.slowFor;
      const ease = t < 0.5 ? 0 : (t - 0.5) * 2;
      this.slowT = Math.max(0, this.slowT - left);
      left *= this.rate + (1 - this.rate) * ease * ease;
    }
    return left;
  }
}
