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
//  - THE STICK STAYS PUT. It used to come to wherever the thumb landed, and
//    a ring that is somewhere else every time is one more thing moving on a
//    screen full of them. The ring is drawn in one place and the knob is what
//    moves; the thumb may still come down well outside it.
//
//  - ONE WHEEL, AND THE TRIGGER IS THE HUB OF IT. Seven discs scattered over
//    the corner had to be read one at a time. There is one ring round the
//    trigger, all of it in pieces of a size: down, dash and up stand over one
//    another the way they go, and the weapon and the lock follow on.
//
//  - A BUTTON IS ALSO A PLACE TO LOOK FROM. There is one right thumb, and
//    holding the trigger must not cost the aim: slide off any button that is
//    held and the view turns with it.
//
//  - ONE BUTTON THROWS AND THEN PUSHES. A dash is a tap and the boost is a
//    hold, and nobody wants the second without the first. Swiped at the
//    button for up or the one for down, which stand above it and below, it
//    throws that way instead; and rested and swiped again, that way next,
//    without having been let go of.
//
//  - HELD STILL AND THEN SWIPED, THE TRIGGER CHANGES WHAT IT FIRES. The thumb
//    is on it already, and the button for it is somewhere else. It used to be
//    a flick, straight off the press, and that is also what shooting in a
//    hurry looks like: weapons changed that nobody had asked to change. So
//    the thumb has to have rested first, and the wheel says when it has.
//
//  - FIRING TAKES A LOCK. Aiming a machine at sixty metres with a thumb is
//    not the game. Pressing fire with nothing locked asks for the lock the
//    lock button asks for, at the same price, and it can be turned off.
// ============================================================

/** What is drawn on each of them, in a box of 24. */
const MARK = {
  dash: 'M3 6l6 6-6 6M9 6l6 6-6 6M15 6l6 6-6 6',
  up: 'M4 13l8-8 8 8M4 20l8-8 8 8',
  down: 'M5 7l7 7 7-7M8 17h8',
  arm: 'M4 8h13l-4-4M20 16H7l4 4',
  // Reach for somebody; go on to the next of them; let the only one go.
  lock: 'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4M12 9l3 3-3 3-3-3z',
  next: 'M8 4H4v4M8 20H4v-4M10 6l6 6-6 6M16 6l6 6-6 6',
  drop: 'M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4M9 9l6 6M15 9l-6 6',
  pause: 'M8 5v14M16 5v14',
  // The trigger wears what it lets go of.
  gun: 'M12 2v6M12 16v6M2 12h6M16 12h6M12 10l2 2-2 2-2-2z',
  melee: 'M20 3L9 14M20 3l-2 6-7 7-3-3 7-7zM5 13l6 6M8 16l-4 4',
  bomb: 'M12 8a6 6 0 1 0 0 12a6 6 0 1 0 0-12M12 8V5l4-2M9 13l2-2',
  wide: 'M4 18a11 11 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 8.4a4 4 0 0 1 4 0',
  deploy: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  status: 'M12 3v18M4 7.5l16 9M20 7.5l-16 9',
};

/** The middle of the trigger, in from the bottom right corner, and its size. */
const HUB = { x: 78, y: 100, r: 43 };

/**
 * Everything round it: a stretch of ring, from one angle to another. Nought is
 * straight out to the left, where a thumb comes from, and ninety is straight
 * up.
 */
export const FAN = [
  { id: 'down', label: '下降', from: -66, to: -26, in: 50, out: 107 },
  { id: 'dash', label: 'ダッシュ', from: -26, to: 14, in: 50, out: 107 },
  { id: 'up', label: '上昇', from: 14, to: 54, in: 50, out: 107 },
  { id: 'arm', label: '武器', from: 54, to: 94, in: 50, out: 107 },
  { id: 'target', label: 'ロック', from: 94, to: 134, in: 50, out: 107 },
];

/** How far the wheel comes in from the side, and the stick from the other. */
const WHEEL_WIDE = 192;
/** And how far up it goes. */
const WHEEL_HIGH = 210;
const STICK_WIDE = 128;
/** The same for the stick on a phone held sideways, where it stands further in. */
const STICK_LONG = 154;
/** Smaller than this a thumb is on two of them. */
const LEAST = 0.8;

/**
 * How big the buttons may really be, for how big they were asked to be.
 *
 * The wheel is a fixed shape, so a size that is comfortable on a tall phone is
 * one that climbs over the list of weapons on a short one. Upright, the stick
 * and the wheel have the width to share; sideways the stick has the gauges
 * next to it, which start a little short of the middle.
 */
export function buttonScale(asked, {
  phone, tall, w: wide, h: high, safe,
}) {
  if (!phone || !high) return asked;
  const up = tall ? Math.max(1, (high - 340) / 200) : (high - 146) / WHEEL_HIGH;
  const across = !wide ? Infinity
    : tall ? wide / (WHEEL_WIDE + STICK_WIDE)
      : (wide * 0.47 - 122 - Math.max(10, safe?.l ?? 0)) / STICK_LONG;
  return Math.min(asked, Math.max(LEAST, Math.min(up, across)));
}

const f1 = (v) => v.toFixed(1);

/** A point of the wheel, in from the right and up from the bottom. */
function spot(deg, r) {
  const a = (deg * Math.PI) / 180;
  return [HUB.x + Math.cos(a) * r, HUB.y + Math.sin(a) * r];
}

/**
 * One stretch of ring as a box to lay out, a shape to press and one to draw.
 *
 * Pressed is the whole of it, with nothing left between it and the next one.
 * Drawn is that with a little taken off all round, which is the gap.
 */
function piece({ from, to, in: r0, out: r1 }) {
  const N = 8;
  const edge = [];
  for (let k = 0; k <= N; k++) edge.push(spot(from + ((to - from) * k) / N, r1));
  for (let k = N; k >= 0; k--) edge.push(spot(from + ((to - from) * k) / N, r0));
  const xs = edge.map((q) => q[0]);
  const ys = edge.map((q) => q[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  const right = Math.max(...xs);
  const top = Math.max(...ys);
  const w = right - x;
  const h2 = top - y;
  const at = (deg, r) => { const q = spot(deg, r); return [right - q[0], top - q[1]]; };
  const gap = 1.6;
  const arc = (r, a, b, turn) => `A${r} ${r} 0 0 ${turn} ${at(b, r).map(f1).join(' ')}`;
  const off = (r) => (gap / r) * (180 / Math.PI);
  const [a, b] = [r1 - gap, r0 + gap];
  const shape = `M${at(from + off(a), a).map(f1).join(' ')}${arc(a, 0, to - off(a), 1)}`
    + `L${at(to - off(b), b).map(f1).join(' ')}${arc(b, 0, from + off(b), 0)}Z`;
  const rim = a - 2.2;
  return {
    x, y, w, h: h2,
    clip: `polygon(${edge.map((q) => `${f1(((right - q[0]) / w) * 100)}% ${f1(((top - q[1]) / h2) * 100)}%`).join(',')})`,
    shape,
    rim: `M${at(from + off(rim) * 2.4, rim).map(f1).join(' ')}${arc(rim, 0, to - off(rim) * 2.4, 1)}`,
    seam: `M${at(from + off(b + 4) * 2.4, b + 4).map(f1).join(' ')}${arc(b + 4, 0, to - off(b + 4) * 2.4, 1)}`,
    mid: at((from + to) / 2, (r0 + r1) / 2),
    hub: [right - HUB.x, top - HUB.y],
    reach: r1,
  };
}

/**
 * The picture on one of them, and its word.
 *
 * Lit from the rim in, in the colour of what it is for: getting about, what is
 * in hand, whoever is being fought. Which colour that is, is the stylesheet's.
 */
function face(p, id, icon, label) {
  const [cx, cy] = p.mid;
  const [hx, hy] = p.hub.map(f1);
  return `<svg viewBox="0 0 ${f1(p.w)} ${f1(p.h)}" aria-hidden="true">`
    + `<defs><radialGradient id="tpg-${id}" gradientUnits="userSpaceOnUse" cx="${hx}" cy="${hy}" r="${p.reach}">`
    + '<stop class="in" offset=".46"/><stop class="out" offset="1"/></radialGradient></defs>'
    + `<path class="tpback" d="${p.shape}"/><path class="tpface" fill="url(#tpg-${id})" d="${p.shape}"/>`
    + `<path class="tpseam" d="${p.seam}"/><path class="tprim" d="${p.rim}"/>`
    + (id === 'dash' ? `<path class="tpways" d="M${f1(cx - 4)} ${f1(cy - 19.5)}l4 -3 4 3M${f1(cx - 4)} ${f1(cy + 20.5)}l4 3 4 -3"/>` : '')
    + `<path class="tpmark" transform="translate(${f1(cx - 11)} ${f1(cy - 17)}) scale(.92)" d="${MARK[icon]}"/>`
    + `<text x="${f1(cx)}" y="${f1(cy + 15.5)}">${label}</text></svg>`;
}

/** The trigger: how much is left in it round the edge, and what it fires. */
function trigger(icon, name) {
  // The longest names there are would run out over both sides of it.
  const size = Math.min(9, 84 / Math.max(1, name.length)).toFixed(1);
  return '<svg viewBox="-43 -43 86 86" aria-hidden="true">'
    + '<circle class="tpface" r="35"/><circle class="tptrack" r="40"/>'
    + '<circle class="tpammo" r="40" transform="rotate(-90)" pathLength="100"/>'
    + '<path class="tprim" d="M-28 0A28 28 0 0 1 -14 -24.2M28 0A28 28 0 0 0 14 -24.2"/>'
    + '<path class="tpflick" d="M-6 -25l6 -4.5 6 4.5M-6 26.5l6 4.5 6 -4.5"/>'
    + `<path class="tpmark" transform="translate(-12 -20) scale(1)" d="${MARK[icon]}"/>`
    + `<text y="18" style="font-size:${size}px">${name}</text></svg>`;
}

/** The ring the stick stands in: four ways marked, and a lean to light up. */
const RING = '<svg viewBox="-62 -62 124 124" aria-hidden="true">'
  + '<circle class="tpface" r="60"/><circle class="tpdead" r="25"/>'
  + '<path class="tprim" d="M-7 -49l7-6 7 6M-7 49l7 6 7-6M-49 -7l-6 7 6 7M49 -7l6 7-6 7"/>'
  + '<path class="tplean" d="M-30 -52A60 60 0 0 1 30 -52"/></svg>';

/** Held for as long as the finger is on it, as these. */
const HOLDS = {
  fire: 'fire', up: 'up', down: 'down', dash: 'boost',
};

/** How far the thumb goes to push the stick right over, in rings. */
const THROW = 0.76;

/** How far from the middle of the ring a thumb is still the stick's. */
const REACH = 2.6;

/** Seconds on the lock button before it lets go of what it holds. */
const LET_GO = 0.45;

/** Pixels off a held button before it is a look and not a tremble. */
const SLIDE = 9;

/**
 * A swipe of something that is held. The thumb has been inside `still` pixels
 * of one place for so many seconds, and for more of them if it has been aiming
 * since it came down; then it goes `far` up or down inside `within`, never
 * slower than `least` pixels a second, and `steep` times further up than
 * across. One swipe is one weapon, or one dash, and the next has to be rested
 * for as well.
 *
 * The trigger's rest is the shorter. It is only there so that a thumb coming
 * down in a hurry and sliding is not one. The dash is aimed with for as long as
 * it is boosting, and is not to go off at every look up.
 */
const SWIPE = {
  still: 7, far: 32, within: 0.2, least: 180, steep: 1.6,
};
const RESTS = { fire: [0.1, 0.2], dash: [0.25, 0.45] };
const restOf = (f) => RESTS[f.id][f.slid ? 1 : 0];

/**
 * A dash thrown up or down: this many pixels at the one button or the other.
 *
 * It is the same press as the plain one until the thumb has gone somewhere, so
 * that one waits: `wait` seconds on a thumb that is not moving, `most` on one
 * that is. Let go of before that it is thrown there and then. A swipe
 * that was heard of too late for that, on a screen that is behind, is a second
 * one: it was `late` at the most by the clock on the touch.
 */
const THROWN = { far: 14, stir: 4, wait: 0.08, most: 0.17, late: 0.18 };

/** Which of the two a thumb that has gone this way is after. */
function upOrDown(dx, dy) {
  const a = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (Math.abs(a) < 30 || Math.abs(a) > 150) return 0;
  return Math.sign(a);
}

/** Seconds between asking for a lock again while the trigger is held. */
const ASK_AGAIN = 0.45;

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

    this._pieces = new Map(FAN.map((b) => [b.id, piece(b)]));
    this.buttons = new Map(FAN.map((b) => {
      const p = this._pieces.get(b.id);
      return [b.id, h('button', {
        class: `tpb tpb-${b.id}`,
        'data-tp': b.id,
        'aria-label': t(b.label),
        style: `--x:${f1(p.x)};--y:${f1(p.y)};--w:${f1(p.w)};--h:${f1(p.h)};clip-path:${p.clip}`,
        html: face(p, b.id, b.id === 'target' ? 'lock' : b.id, t(b.label)),
      })];
    }));
    this.buttons.set('fire', h('button', {
      class: 'tpb tpb-fire',
      'data-tp': 'fire',
      'aria-label': t('撃つ'),
      style: `--x:${HUB.x - HUB.r};--y:${HUB.y - HUB.r};--w:${HUB.r * 2};--h:${HUB.r * 2};clip-path:circle(50%)`,
      html: trigger('gun', t('撃つ')),
    }));
    this.pauseBtn = h('button', {
      class: 'tpb tpb-pause', 'data-tp': 'pause', 'aria-label': t('一時停止'),
      html: `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="tpmark" d="${MARK.pause}"/></svg>`,
    });
    this.knob = h('i', { class: 'tpknob' });
    this.ring = h('div', { class: 'tpring' }, h('div', { class: 'tpdial', html: RING }), this.knob);
    this.tip = h('div', { class: 'tptip' }, t('なぞると向きが変わります'),
      h('span', {}, t('撃つを押したまま、上下にスワイプで武器切替')));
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
    const at = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp };
    const id = e.target?.closest?.('[data-tp]')?.dataset.tp;
    if (id) { this._press(id, e.pointerId, at); return; }

    const on = this.app.field?.hud?.hitAt?.(e.clientX, e.clientY);
    if (on) {
      this.fingers.set(e.pointerId, { kind: 'spent', ...at });
      this._take(on);
      return;
    }
    const ring = this._has('stick') ? null : this._stickAt(at.x, at.y);
    if (ring) {
      const f = { kind: 'stick', ...at, ...ring };
      this.fingers.set(e.pointerId, f);
      this._lean(f);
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
    if (id === 'fire') { this._settle(this.fingers.get(pointerId), 0).clock = 0; this._shoot(); }
    else if (id === 'dash') {
      const f = this._settle(this.fingers.get(pointerId), 0);
      f.clock = 0;
      f.owes = 0;
      r.press(HOLDS.dash);
    }
    else if (HOLDS[id]) r.press(HOLDS[id]);
    else if (id === 'arm') r.tap('weaponNext');
    else if (id === 'target') {
      const on = this._holding() && this._more;
      r.tap(on ? 'cycleTarget' : 'lock');
      this._grip = on ? LET_GO : 0;
    }
  }

  _shoot() { this.reader.press('fire'); this._askLock(); }

  /** This is where the thumb is resting, as of now. */
  _settle(f, now) {
    f.ax = f.x;
    f.ay = f.y;
    f.since = now;
    f.rest = 0;
    return f;
  }

  /**
   * Is this the swipe that changes weapon, or throws it another way, or is it
   * the aim?
   *
   * By the clock on the touch where there is one. On a screen that is being
   * drawn ten times a second a whole swipe goes by between two of them.
   *
   * @param {number} [stamp] milliseconds
   * @returns {boolean} whether it has been seen to, and is not the aim's
   */
  _swipe(f, stamp) {
    if (f.id === 'fire' && !this._many) return false;
    const now = this._age(f, stamp);
    const across = Math.abs(f.x - f.ax);
    const up = f.ay - f.y;
    if (f.off === undefined) {
      if (Math.hypot(across, up) < SWIPE.still) return f.spent;
      const ready = now - f.since >= restOf(f);
      if (!ready || Math.abs(up) < SWIPE.steep * across) {
        // Rested, and off sideways: aiming again.
        if (ready) f.spent = false;
        this._settle(f, now);
        return f.spent;
      }
      f.off = now;
      f.spent = false;
    }
    const took = now - f.off;
    if (Math.abs(up) >= SWIPE.far && Math.abs(up) >= SWIPE.steep * across) {
      if (f.id === 'dash') this._goes(f, Math.sign(up));
      else {
        // It has been firing. It stops, and what comes next is a new press.
        this.reader.release('fire').tap(up > 0 ? 'weaponPrev' : 'weaponNext');
        globalThis.navigator?.vibrate?.(12);
      }
      f.spent = true;
      f.slid = false;
    } else if (took <= SWIPE.within && Math.abs(up) >= took * SWIPE.least) return true;
    // Too slow for one: it was the aim after all, and is owed what was held back.
    else { this.reader.drag(f.x - f.ax, f.y - f.ay); f.slid = true; }
    f.off = undefined;
    this._settle(f, now);
    return true;
  }

  /** How long it has been down, by the clock on the touch where there is one. */
  _age(f, stamp) { return stamp > 0 && f.t0 > 0 ? (stamp - f.t0) / 1000 : f.clock; }

  /** A dash up or down, if that is where the thumb has gone by now. */
  _throw(f, stamp) {
    const dx = f.x - f.x0;
    const dy = f.y - f.y0;
    const way = Math.hypot(dx, dy) < THROWN.far ? 0 : upOrDown(dx, dy);
    if (!way) return false;
    this._goes(f, way);
    // The rest of the swipe is that and not the aim: it turned the machine, and
    // turning it is how a lock is let go of.
    f.spent = true;
    f.slid = false;
    this._settle(f, this._age(f, stamp));
    return true;
  }

  /**
   * Thrown up or down, and on that way for as long as it is held.
   *
   * No down from the floor, and no up on an empty tank. A dash was asked for
   * all the same, and it is the plain one that there is.
   */
  _goes(f, way) {
    const can = this.app.field?.player?.body?.opens?.(way) ?? true;
    f.owes = undefined;
    f.thrown = false;
    if (f.also) this.reader.release(f.also);
    f.also = !can ? undefined : way > 0 ? 'up' : 'down';
    this.reader.askDash(can ? way : 0);
    if (can) this.reader.press(f.also);
  }

  /** What is waiting on a thumb that has not made up its mind. */
  _waits(dt) {
    let ready = false;
    for (const f of this.fingers.values()) {
      if (f.id !== 'fire' && f.id !== 'dash') continue;
      f.clock += dt;
      f.rest += dt;
      if (f.owes !== undefined) {
        // More than one look at it, however long there is between them.
        f.owes += Math.min(dt, THROWN.wait * 0.6);
        const stirred = Math.hypot(f.x - f.x0, f.y - f.y0) > THROWN.stir;
        if (f.owes < (stirred ? THROWN.most : THROWN.wait)) continue;
        f.owes = undefined;
        f.thrown = true;
        this._settle(f, f.clock);
        this.reader.askDash();
      }
      if (f.id === 'fire' && this._many && (f.off !== undefined || f.rest >= restOf(f))) ready = true;
    }
    if (ready !== this._ready) { this._ready = ready; this.el.classList.toggle('ready', ready); }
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
      // Nothing is aimed with it until it is known which way it is thrown.
      if (f.owes !== undefined) { this._throw(f, e.timeStamp); return; }
      if (f.thrown && e.timeStamp - f.t0 < THROWN.late * 1000 && this._throw(f, e.timeStamp)) return;
      if ((f.id === 'fire' || f.id === 'dash') && this._swipe(f, e.timeStamp)) return;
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
      if (e.type === 'pointerup') {
        f.x = e.clientX;
        f.y = e.clientY;
        if (f.off !== undefined) this._swipe(f, e.timeStamp);
        // Gone before the dash was: there and then.
        if (f.owes !== undefined && !this._throw(f, e.timeStamp)) this.reader.askDash();
      }
      if (f.also) this.reader.release(f.also);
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

  /** The ring, if a thumb down here means the stick. */
  _stickAt(x, y) {
    const b = this.ring.getBoundingClientRect();
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    const r = b.width / 2;
    // Outwards of it there is only the edge of the glass.
    const far = Math.hypot(Math.max(0, x - cx), Math.max(0, cy - y));
    return far <= r * REACH && x < (globalThis.innerWidth || 1) / 2 ? { cx, cy, r: r * THROW } : null;
  }

  // ---------------------------------------------------------- the stick

  _lean(f) {
    let dx = (f.x - f.cx) / f.r;
    let dy = (f.y - f.cy) / f.r;
    const far = Math.hypot(dx, dy);
    if (far > 1) { dx /= far; dy /= far; }
    this.reader.push(dx, dy);
    this.ring.classList.add('held');
    this.knob.style.transform = `translate(${dx * f.r}px, ${dy * f.r}px)`;
    // Which way, lit on the ring: a thumb is standing on the knob.
    this.ring.style.setProperty?.('--way', `${Math.atan2(dx, -dy)}rad`);
    this.ring.style.setProperty?.('--lean', Math.min(1, far).toFixed(2));
  }

  _restStick() {
    this.ring.classList.remove('held');
    this.knob.style.transform = '';
    this.ring.style.setProperty?.('--lean', '0');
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

  _holding() { return !!(this.app.field?.lock || this.app.field?.locking); }

  /** What the lock button would do if it were pressed now. */
  _syncTarget() {
    const says = !this._holding() ? 'lock' : this._more ? 'next' : 'drop';
    if (says === this._says) return;
    this._says = says;
    const btn = this.buttons.get('target');
    btn.classList.toggle('lit', says !== 'lock');
    const label = t({ lock: 'ロック', next: '次の敵', drop: '解除' }[says]);
    btn.setAttribute('aria-label', label);
    btn.innerHTML = face(this._pieces.get('target'), 'target', says, label);
  }

  /** What the first of them does for this machine: some have only the boost. */
  _syncDash() {
    const body = this.app.field?.player?.body;
    const says = body?.canDash === false ? (body.canBoost ? 'boost' : 'none') : 'dash';
    if (says === this._runs) return;
    this._runs = says;
    const btn = this.buttons.get('dash');
    const label = t(says === 'boost' ? 'ブースト' : 'ダッシュ');
    btn.classList.toggle('off', says === 'none');
    btn.setAttribute('aria-label', label);
    btn.innerHTML = face(this._pieces.get('dash'), 'dash', 'dash', label);
  }

  /** What is in hand, and how much there is of it, on the trigger. */
  _syncArm() {
    const slots = this.app.field?.player?.weapons;
    const w = slots?.inHand?.() ?? null;
    if (w?.type !== this._type) {
      this._type = w?.type;
      const btn = this.buttons.get('fire');
      btn.innerHTML = trigger(MARK[w?.group] ? w.group : 'gun', w?.label ?? t('撃つ'));
      btn.style.setProperty?.('--wc', `#${(w?.color ?? 0xffba78).toString(16).padStart(6, '0')}`);
    }
    const many = (slots?.slots?.length ?? 0) > 1;
    if (many !== this._many) {
      this._many = many;
      this.buttons.get('arm').classList.toggle('off', !many);
      this.el.classList.toggle('many', many);
    }
    const left = Math.round((w?.left ?? 1) * 100);
    const back = !!w?.back;
    if (left !== this._left) {
      this._left = left;
      this.buttons.get('fire').style.setProperty?.('--ammo', String(left));
    }
    if (back !== this._back) {
      this._back = back;
      this.buttons.get('fire').classList.toggle('back', back);
    }
  }

  /** Once a frame, in real seconds. */
  tick(dt) {
    if (!this.shown) return this;
    const { field } = this.app;
    this._waits(dt);
    if (this.reader.isDown('fire')) {
      this._ask -= dt;
      if (this._ask <= 0) this._askLock();
    }
    if (this._grip > 0) {
      const on = [...this.fingers.values()].some((f) => f.id === 'target');
      this._grip = on ? this._grip - dt : 0;
      if (on && this._grip <= 0 && this._holding()) this.reader.tap('lock');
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
    let n = 0;
    for (const e of field?.enemies ?? []) if (e.alive) n++;
    this._more = n > 1;
    this._syncTarget();
    this._syncDash();
    this._syncArm();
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
