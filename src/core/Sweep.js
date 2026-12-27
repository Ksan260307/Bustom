// ============================================================
//  Taking the rubbish out while nobody is looking.
//
//  Everything a fight makes and drops has to be swept up some time, and left
//  to itself the engine does it when it runs out of room, which is to say in
//  the middle of whatever is making the most of it. A big sweep is two frames
//  gone. Two frames under a pause menu are nothing at all, so that is where
//  it is done.
//
//  Only the desktop build can say WHEN: the shell is started with the switch
//  that hands `gc` to the page (see electron/main.js), and no browser gives
//  it to anybody. There the chores are still done, and what helps is making
//  less rubbish in the first place.
// ============================================================

export const SWEEP = {
  /** Seconds into a rest before it starts: the menu that began it is opening. */
  settle: 0.3,
  /** Seconds between two big ones, however many menus are opened. */
  least: 20,
  /** Seconds between two small ones. */
  between: 6,
};

export class Sweeper {
  /**
   * @param {object} [o]
   * @param {Function|null} [o.gc] the engine's own, where there is one
   * @param {Function[]} [o.chores] what else can be let go of at a rest
   */
  constructor({ gc = globalThis.gc ?? null, chores = [] } = {}) {
    this.gc = typeof gc === 'function' ? gc : null;
    this.chores = chores;
    this.lull = null;
    this._wait = 0;
    this._big = Infinity;
    this._small = Infinity;
    /** How many of each there have been, for whoever is checking. */
    this.done = { major: 0, minor: 0 };
  }

  /**
   * Once a frame, in real seconds.
   *
   * @param {number} dt
   * @param {string|null} lull what kind of rest this is, or null for none.
   *   `breath` is the moment between two waves: the fight is still on the
   *   glass and somebody is still walking about in it, so only the young are
   *   swept, which is less than a frame.
   */
  tick(dt, lull) {
    this._big += dt;
    this._small += dt;
    if (lull !== this.lull) {
      // Shutting a panel is somebody getting back to work, not a rest.
      const back = this.lull === 'panel';
      this.lull = lull;
      this._wait = lull && !back ? SWEEP.settle : 0;
      return this;
    }
    if (this._wait <= 0) return this;
    this._wait -= dt;
    if (this._wait <= 0) this.sweep(lull === 'breath' ? 'minor' : 'major');
    return this;
  }

  /** At once: something else has stopped the picture already. */
  sweep(type = 'major') {
    const big = type === 'major';
    if (big ? this._big < SWEEP.least : this._small < SWEEP.between) return false;
    this._small = 0;
    if (big) {
      this._big = 0;
      for (const chore of this.chores) chore();
    }
    this.done[type]++;
    try { this.gc?.({ type, execution: 'sync' }); } catch { this.gc = null; }
    return true;
  }
}
