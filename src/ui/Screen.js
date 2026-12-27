// ============================================================
//  What sort of glass this is being played on.
//
//  The game was drawn for a monitor and a mouse, and the page it is now on
//  opens on anything. Two facts decide everything that differs: whether the
//  thing doing the pointing is a FINGER, and how much room there is.
//
//  Design notes:
//
//  - ASKED ONCE, HERE. The stylesheet, the read-out, the menus and the fight
//    all want to know, and four places each guessing from a user agent is
//    four different answers on the same iPad. The answer is written on
//    <html> for the stylesheet and kept here for everything else.
//
//  - WHAT WAS LAST USED WINS. A tablet can have a keyboard and a mouse on it
//    and a laptop can have a touch screen. So the first guess comes from the
//    browser, and after that a finger puts the buttons up and a real mouse
//    puts them away.
//
//  - THE FINGER'S OWN GHOST IS NOT A MOUSE. A browser follows every tap with
//    a pretend mouse move and a pretend click, for pages that never heard of
//    touch. Taken at their word the buttons would vanish on every press.
// ============================================================

/** Shorter side under this, in layout pixels, is a phone. */
export const PHONE_BELOW = 560;

/** Narrower than this, a finger-sized top bar has to keep half of itself in a menu. */
export const SLIM_BELOW = 900;

/** How long after a finger a mouse event is still that finger's echo, ms. */
export const ECHO = 1200;

/** Size and shape, from nothing but two numbers. */
export function shapeOf(w, h) {
  const short = Math.min(w, h);
  return {
    phone: short < PHONE_BELOW,
    tall: h > w,
    /** Too short to stack anything: a phone lying on its side. */
    low: h < 500,
  };
}

function firstGuess() {
  try {
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export class Screen {
  constructor({ touch = firstGuess(), root = globalThis.document?.documentElement ?? null } = {}) {
    this.root = root;
    this.touch = !!touch;
    this.w = 0;
    this.h = 0;
    Object.assign(this, shapeOf(1280, 720));
    /** How much of each edge belongs to a notch or a home bar, in pixels. */
    this.safe = {
      l: 0, t: 0, r: 0, b: 0,
    };
    this.listeners = new Set();
    this._fingerAt = -Infinity;
    this._down = null;
  }

  /** Whether the top bar is the short one. A tablet held upright is. */
  get slim() { return this.phone || (this.touch && this.w < SLIM_BELOW); }

  /** Start watching which of the two is being used. */
  listen(target = globalThis.window) {
    this._target = target;
    this._down = (e) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        this._fingerAt = e.timeStamp ?? 0;
        this.setTouch(true);
      }
    };
    this._move = (e) => {
      if (e.pointerType !== 'mouse' || !this.touch) return;
      if ((e.timeStamp ?? 0) - this._fingerAt < ECHO) return;
      // A mouse that did not go anywhere is a browser tidying up after itself.
      if (!e.movementX && !e.movementY) return;
      this.setTouch(false);
    };
    target?.addEventListener?.('pointerdown', this._down, true);
    target?.addEventListener?.('pointerup', this._down, true);
    target?.addEventListener?.('pointermove', this._move, true);
    return this;
  }

  dispose() {
    this._target?.removeEventListener?.('pointerdown', this._down, true);
    this._target?.removeEventListener?.('pointerup', this._down, true);
    this._target?.removeEventListener?.('pointermove', this._move, true);
    this.listeners.clear();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setTouch(on) {
    if (this.touch === !!on) return false;
    this.touch = !!on;
    this._write();
    for (const fn of [...this.listeners]) fn(this);
    return true;
  }

  /** Told by whoever owns the resize; says whether the shape is another one. */
  resize(w, h) {
    const was = `${this.phone}${this.tall}${this.low}`;
    this.w = w;
    this.h = h;
    Object.assign(this, shapeOf(w, h));
    this._readSafe();
    this._write();
    const changed = was !== `${this.phone}${this.tall}${this.low}`;
    if (changed) for (const fn of [...this.listeners]) fn(this);
    return changed;
  }

  /**
   * The notch, as numbers.
   *
   * A stylesheet can ask for it by name and a canvas cannot, so one hidden
   * element wears the four of them as padding and is measured.
   */
  _readSafe() {
    const doc = this.root?.ownerDocument;
    if (!doc?.body || typeof getComputedStyle !== 'function') return this;
    if (!this._probe) {
      this._probe = doc.createElement('div');
      this._probe.className = 'safeprobe';
      doc.body.append(this._probe);
    }
    const s = getComputedStyle(this._probe);
    const n = (v) => Number.parseFloat(v) || 0;
    this.safe = {
      l: n(s.paddingLeft), t: n(s.paddingTop), r: n(s.paddingRight), b: n(s.paddingBottom),
    };
    return this;
  }

  _write() {
    const d = this.root?.dataset;
    if (!d) return this;
    const flag = (key, on) => { if (on) d[key] = ''; else delete d[key]; };
    flag('touch', this.touch);
    flag('phone', this.phone);
    flag('tall', this.tall);
    flag('low', this.low);
    flag('slim', this.slim);
    return this;
  }
}
