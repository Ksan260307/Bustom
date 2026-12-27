import { h } from './dom.js';
import { t } from './i18n.js';

// ============================================================
//  The controls on the glass, for a machine with no keyboard on it.
//
//  Left thumb walks. Right thumb looks, and presses. This half is the page:
//  where the buttons are and whose finger is on what. What it means is
//  zmf/TouchReader.js, which it tells.
//
//  Design notes:
//
//  - THE STICK IS WHERE THE THUMB LANDS. A stick painted in one place has to
//    be found, and the eyes that would find it are on the fight. So the
//    whole lower left is the stick, and its middle is wherever it was
//    touched.
//
//  - A BUTTON IS ALSO A PLACE TO LOOK FROM. There is one right thumb, and
//    holding the trigger must not cost the aim: slide off any button that is
//    held and the view turns with it.
//
//  - ONE BUTTON THROWS AND THEN PUSHES. A dash is a tap and the boost is a
//    hold, and nobody wants the second without the first.
//
//  - FIRING TAKES A LOCK. Aiming a machine at sixty metres with a thumb is
//    not the game. Pressing fire with nothing locked asks for the lock the
//    lock button asks for, at the same price, and it can be turned off.
// ============================================================

/** What is drawn on each of them, in a box of 24. */
const MARK = {
  fire: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 10.4l1.6 1.6-1.6 1.6-1.6-1.6z',
  dash: 'M4 6l6 6-6 6M12 6l6 6-6 6',
  up: 'M5 13l7-7 7 7M5 19l7-7 7 7',
  down: 'M5 5l7 7 7-7M5 11l7 7 7-7',
  arm: 'M4 8h13l-3-3M20 16H7l3 3',
  lock: 'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4M12 9l3 3-3 3-3-3z',
  next: 'M4 12h14M13 6l6 6-6 6',
  pause: 'M8 5v14M16 5v14',
};

/**
 * Where each of them sits: how far its middle is from the bottom right
 * corner, and how wide it is. One fan round the resting place of a thumb,
 * the trigger under it and the ones reached for least furthest out. `tall` is
 * where it goes on an upright phone, where the fan and the stick would touch.
 */
export const FAN = [
  { id: 'fire', label: '撃つ', x: 62, y: 66, d: 84 },
  { id: 'dash', label: 'ダッシュ', x: 150, y: 44, d: 64 },
  { id: 'up', label: '上昇', x: 136, y: 118, d: 62 },
  { id: 'arm', label: '武器', x: 54, y: 152, d: 54 },
  { id: 'down', label: '下降', x: 214, y: 92, d: 50, tall: [196, 98, 46] },
  { id: 'lock', label: 'ロック', x: 112, y: 190, d: 52 },
  { id: 'next', label: '次の敵', x: 182, y: 166, d: 46 },
];

/**
 * How big the buttons may really be, for how big they were asked to be.
 *
 * The fan is a fixed shape, so a size that is comfortable on a tall phone is
 * one that climbs over the list of weapons on a short one. Never under what
 * they were drawn at: a phone too short for that is a phone that size.
 */
export function buttonScale(asked, { phone, tall, h: high }) {
  if (!phone || !high) return asked;
  return Math.min(asked, Math.max(1, (high - (tall ? 360 : 146)) / 222));
}

/** Held for as long as the finger is on it, as these. */
const HOLDS = {
  fire: 'fire', up: 'up', down: 'down', dash: 'boost',
};

/** How far the thumb travels to push the stick right over. */
const STICK_R = 54;

/** Pixels off a held button before it is a look and not a tremble. */
const SLIDE = 9;

/** Seconds between asking for a lock again while the trigger is held. */
const ASK_AGAIN = 0.45;

const mark = (id) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${MARK[id]}"/></svg>`;

export class TouchPad {
  /**
   * @param {object} app
   * @param {import('../zmf/TouchReader.js').TouchReader} reader
   */
  constructor(app, reader) {
    this.app = app;
    this.reader = reader;
    /** pointerId -> what that finger is doing. */
    this.fingers = new Map();
    this.autoLock = true;
    this._ask = 0;
    this.shown = false;

    this.buttons = new Map(FAN.map((b) => [b.id, h('button', {
      class: `tpb tpb-${b.id}`,
      'data-tp': b.id,
      'aria-label': t(b.label),
      style: `--x:${b.x};--y:${b.y};--d:${b.d}`
        + (b.tall ? `;--tx:${b.tall[0]};--ty:${b.tall[1]};--td:${b.tall[2]}` : ''),
      html: `${mark(b.id)}<span>${t(b.label)}</span>`,
    })]));
    this.pauseBtn = h('button', {
      class: 'tpb tpb-pause', 'data-tp': 'pause', 'aria-label': t('一時停止'), html: mark('pause'),
    });
    this.knob = h('i', { class: 'tpknob' });
    this.ring = h('div', { class: 'tpring' }, this.knob, h('span', {}, t('移動')));
    this.tip = h('div', { class: 'tptip' }, t('なぞると向きが変わります'));
    this.el = h('div', { id: 'touchpad', class: 'hidden' },
      this.ring, this.tip, ...this.buttons.values(), this.pauseBtn);
    this._bind();
  }

  // ---------------------------------------------------------- fingers

  _bind() {
    const { el } = this;
    el.addEventListener('pointerdown', (e) => this._start(e));
    el.addEventListener('pointermove', (e) => this._move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(type, (e) => this._end(e));
    }
    // The browser's own ideas about a finger: scrolling, zooming in on a
    // double tap, a magnifying glass on a long one, and the pretend click.
    for (const type of ['touchstart', 'touchmove', 'touchend']) {
      el.addEventListener(type, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    }
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _start(e) {
    e.preventDefault?.();
    // Before a context exists a phone makes no sound, and it may only be
    // made by a finger.
    this.app.field?.feedback?.resume?.();
    try { this.el.setPointerCapture?.(e.pointerId); } catch { /* already gone */ }
    const at = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
    const id = e.target?.closest?.('[data-tp]')?.dataset.tp;
    if (id) { this._press(id, e.pointerId, at); return; }

    const on = this.app.field?.hud?.hitAt?.(e.clientX, e.clientY);
    if (on) {
      this.fingers.set(e.pointerId, { kind: 'spent', ...at });
      this._take(on);
      return;
    }
    if (this._isLeft(e.clientX, e.clientY) && !this._has('stick')) {
      this.fingers.set(e.pointerId, { kind: 'stick', ...at, cx: at.x, cy: at.y });
      this._drawStick(at.x, at.y, 0, 0);
      return;
    }
    this.fingers.set(e.pointerId, { kind: 'look', ...at });
    this._syncOrbit();
  }

  _press(id, pointerId, at) {
    if (id === 'pause') { this.app.pauseField(); return; }
    this.fingers.set(pointerId, { kind: 'button', id, slid: false, ...at });
    this.buttons.get(id)?.classList.add('down');
    const r = this.reader;
    if (id === 'dash') r.askDash();
    if (HOLDS[id]) r.press(HOLDS[id]);
    else if (id === 'arm') r.tap('weaponNext');
    else if (id === 'lock') r.tap('lock');
    else if (id === 'next') r.tap('cycleTarget');
    if (id === 'fire') this._askLock();
  }

  /** A card between waves, a row of the rack, or the badge by the gauges. */
  _take({ what, i }) {
    if (what === 'offer') { this.reader.tap(['layerA', 'layerB', 'layerC'][i]); return; }
    if (what === 'layer') { this.reader.tap(['layerA', 'layerB', 'layerC'][i]); return; }
    const list = this.app.field?.player?.weapons?.readout?.() ?? [];
    const now = Math.max(0, list.findIndex((w) => w.active));
    this.reader.tap('weaponNext', (i - now + list.length) % Math.max(1, list.length));
  }

  _move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    f.x = e.clientX;
    f.y = e.clientY;
    if (f.kind === 'stick') { this._lean(f); return; }
    if (f.kind === 'button') {
      if (!HOLDS[f.id]) return;
      if (!f.slid) {
        if (Math.hypot(f.x - f.x0, f.y - f.y0) < SLIDE) return;
        f.slid = true;
        return;
      }
      this.reader.drag(dx, dy);
      return;
    }
    if (f.kind !== 'look') return;
    this.tip.classList.add('spent');
    const both = this._looking();
    if (both.length < 2) { this.reader.drag(dx, dy); return; }
    // Two of them: each brings half of the way the pair has gone, and the
    // whole of how much further apart they are.
    const other = both.find((o) => o !== f);
    this.reader.orbit(dx / 2, dy / 2);
    const was = Math.hypot(f.x - dx - other.x, f.y - dy - other.y);
    this.reader.pinch(Math.hypot(f.x - other.x, f.y - other.y) - was);
  }

  _end(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.kind === 'stick') { this.reader.push(0, 0); this._restStick(); }
    if (f.kind === 'button') {
      // Two fingers can be on one button, and the first to leave is not the last.
      const still = [...this.fingers.values()].some((o) => o.kind === 'button' && o.id === f.id);
      if (!still) {
        this.buttons.get(f.id)?.classList.remove('down');
        if (HOLDS[f.id]) this.reader.release(HOLDS[f.id]);
      }
    }
    if (f.kind === 'look') this._syncOrbit();
  }

  _has(kind) { return [...this.fingers.values()].some((f) => f.kind === kind); }

  _looking() { return [...this.fingers.values()].filter((f) => f.kind === 'look'); }

  _syncOrbit() {
    if (this._looking().length >= 2) this.reader.press('camera');
    else this.reader.release('camera');
  }

  /** The lower left of the glass, however it is being held. */
  _isLeft(x, y) {
    const w = globalThis.innerWidth || 1;
    const hgt = globalThis.innerHeight || 1;
    return x < w * (hgt > w ? 0.46 : 0.42) && y > hgt * (hgt > w ? 0.52 : 0.3);
  }

  // ---------------------------------------------------------- the stick

  _lean(f) {
    let dx = f.x - f.cx;
    let dy = f.y - f.cy;
    const far = Math.hypot(dx, dy);
    if (far > STICK_R) {
      // It comes along, so that turning back is felt at once and not after
      // the thumb has walked all the way home.
      const over = (far - STICK_R) / far;
      f.cx += dx * over;
      f.cy += dy * over;
      dx = f.x - f.cx;
      dy = f.y - f.cy;
    }
    this.reader.push(dx / STICK_R, dy / STICK_R);
    this._drawStick(f.cx, f.cy, dx, dy);
  }

  _drawStick(cx, cy, dx, dy) {
    this.ring.classList.add('held');
    this.ring.style.left = `${cx}px`;
    this.ring.style.top = `${cy}px`;
    this.ring.style.bottom = 'auto';
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  _restStick() {
    this.ring.classList.remove('held');
    this.ring.style.left = '';
    this.ring.style.top = '';
    this.ring.style.bottom = '';
    this.knob.style.transform = '';
  }

  // ---------------------------------------------------------- the fight

  /** Take the nearest thing in front, if nothing is taken. */
  _askLock() {
    const { field } = this.app;
    this._ask = ASK_AGAIN;
    if (!this.autoLock || !field || field.lock || field.locking) return;
    if (!field.enemies?.some((e) => e.alive)) return;
    this.reader.tap('lock');
  }

  /** Once a frame, in real seconds. */
  tick(dt) {
    if (!this.shown) return this;
    const { field } = this.app;
    if (this.reader.isDown('fire')) {
      this._ask -= dt;
      if (this._ask <= 0) this._askLock();
    }
    const locked = !!(field?.lock || field?.locking);
    if (locked !== this._locked) {
      this._locked = locked;
      this.buttons.get('lock').classList.toggle('lit', locked);
    }
    // Said once. Somebody eight seconds into a fight has found it out.
    this._told = (this._told ?? 0) + dt;
    if (this._told > 8) this.tip.classList.add('spent');
    // Between waves there are cards to press, and nothing to aim at.
    const choosing = !!field?.director?.offer;
    if (choosing !== this._choosing) {
      this._choosing = choosing;
      this.el.classList.toggle('choosing', choosing);
    }
    // Only where there is another one to go to.
    const more = (field?.enemies?.filter((e) => e.alive).length ?? 0) > 1;
    if (more !== this._more) {
      this._more = more;
      this.buttons.get('next').classList.toggle('hidden', !more);
    }
    return this;
  }

  setShown(on) {
    if (this.shown === !!on) return this;
    this.shown = !!on;
    this.reader.on = this.shown;
    this.el.classList.toggle('hidden', !this.shown);
    if (!this.shown) {
      this.fingers.clear();
      this.reader.clear();
      for (const b of this.buttons.values()) b.classList.remove('down');
      this._restStick();
    }
    return this;
  }

  /** A pad has been picked up: the buttons are only in the way of the view. */
  setBare(on) {
    if (this._bare === !!on) return this;
    this._bare = !!on;
    this.el.classList.toggle('bare', this._bare);
    return this;
  }

  dispose() {
    this.setShown(false);
    this.el.remove();
  }
}
