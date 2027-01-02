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
//    the corner had to be read one at a time. What a fight asks for all the
//    time is the ring round the trigger, what it asks for now and then is
//    the ring outside that, and there is nothing else.
//
//  - A BUTTON IS ALSO A PLACE TO LOOK FROM. There is one right thumb, and
//    holding the trigger must not cost the aim: slide off any button that is
//    held and the view turns with it.
//
//  - ONE BUTTON THROWS AND THEN PUSHES. A dash is a tap and the boost is a
//    hold, and nobody wants the second without the first.
//
//  - FLICKED UP OR DOWN, THE TRIGGER CHANGES WHAT IT FIRES. The thumb is on
//    it already, and the button for it is somewhere else. A flick and a slide
//    start out the same, so it is quick, and up or down, and only ever the
//    first thing a finger does: after that it is aiming, however it moves.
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
const HUB = { x: 78, y: 78, r: 43 };

/**
 * Everything round it: a stretch of one of two rings, from one angle to
 * another. Nought is straight out to the left, where a thumb comes from, and
 * ninety is straight up.
 */
export const FAN = [
  { id: 'dash', label: 'ダッシュ', from: -27, to: 20, in: 50, out: 107 },
  { id: 'up', label: '上昇', from: 20, to: 65, in: 50, out: 107 },
  { id: 'arm', label: '武器', from: 65, to: 111, in: 50, out: 107 },
  { id: 'down', label: '下降', from: -9, to: 20, in: 107, out: 150 },
  { id: 'target', label: 'ロック', from: 20, to: 52, in: 107, out: 150 },
];

/** How far the wheel comes in from the side, and the stick from the other. */
const WHEEL_WIDE = 228;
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
  const up = tall ? Math.max(1, (high - 340) / 200) : (high - 146) / 200;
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
  const rim = a - 2.4;
  return {
    x, y, w, h: h2,
    clip: `polygon(${edge.map((q) => `${f1(((right - q[0]) / w) * 100)}% ${f1(((top - q[1]) / h2) * 100)}%`).join(',')})`,
    shape,
    rim: `M${at(from + off(rim) * 2.4, rim).map(f1).join(' ')}${arc(rim, 0, to - off(rim) * 2.4, 1)}`,
    mid: at((from + to) / 2, (r0 + r1) / 2),
  };
}

/** The picture on one of them, and its word. */
function face(p, icon, label) {
  const [cx, cy] = p.mid;
  return `<svg viewBox="0 0 ${f1(p.w)} ${f1(p.h)}" aria-hidden="true">`
    + `<path class="tpface" d="${p.shape}"/><path class="tprim" d="${p.rim}"/>`
    + `<path class="tpmark" transform="translate(${f1(cx - 10)} ${f1(cy - 15)}) scale(.83)" d="${MARK[icon]}"/>`
    + `<text x="${f1(cx)}" y="${f1(cy + 14.5)}">${label}</text></svg>`;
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
 * A flick of the trigger: this many pixels up or down, this soon after it was
 * touched, and another `step` for each one more. After `quick` seconds it has
 * to have gone further, `more` pixels for every second of it: a thumb that has
 * only crept that far is aiming.
 *
 * The round waits `wait` seconds to see which it is, and `hold` if the finger
 * is already on its way, or every change of weapon would cost a shot of the
 * last one. Three steps of the sixty there are in a second: on the glass
 * nobody can tell, and a tap is not made to wait at all.
 */
const FLICK = {
  far: 15, step: 44, quick: 0.12, more: 300, within: 0.28, wait: 0.05, hold: 0.11, stir: 4, steep: 1.5,
};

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
        class: `tpb tpb-${b.id}${b.in > HUB.r + 20 ? ' far' : ''}`,
        'data-tp': b.id,
        'aria-label': t(b.label),
        style: `--x:${f1(p.x)};--y:${f1(p.y)};--w:${f1(p.w)};--h:${f1(p.h)};clip-path:${p.clip}`,
        html: face(p, b.id === 'target' ? 'lock' : b.id, t(b.label)),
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
      h('span', {}, t('撃つボタンを上下にはじくと武器切替')));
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
    if (id === 'dash') r.askDash();
    if (id === 'fire') { if (this._many) this.fingers.get(pointerId).age = 0; else this._shoot(); }
    else if (HOLDS[id]) r.press(HOLDS[id]);
    else if (id === 'arm') r.tap('weaponNext');
    else if (id === 'target') {
      const on = this._holding() && this._more;
      r.tap(on ? 'cycleTarget' : 'lock');
      this._grip = on ? LET_GO : 0;
    }
  }

  _shoot() { this.reader.press('fire'); this._askLock(); }

  /**
   * Is this finger flicking the trigger, or only holding it?
   *
   * By the clock on the touch where there is one. On a screen that is being
   * drawn ten times a second a whole flick goes by between two of them.
   *
   * @param {number} [stamp] milliseconds
   * @returns {boolean} whether it is the trigger's business and not the aim's
   */
  _flick(f, stamp) {
    const up = f.y0 - f.y;
    if (f.flicked !== undefined) {
      const n = Math.trunc((f.flicked - f.y) / FLICK.step);
      if (n) { f.flicked -= n * FLICK.step; this._change(n); }
      return true;
    }
    if (f.age === undefined) return false;
    const since = stamp > 0 && f.t0 > 0 ? (stamp - f.t0) / 1000 : f.age;
    if (since > FLICK.within) return false;
    if (Math.abs(up) < FLICK.far + Math.max(0, since - FLICK.quick) * FLICK.more || Math.abs(up) < FLICK.steep * Math.abs(f.x - f.x0)) return false;
    f.flicked = f.y;
    // It may have got one off. It does not get another.
    this.reader.release('fire');
    this._change(Math.sign(up));
    return true;
  }

  /** So many up the list of weapons, or down it. */
  _change(n) {
    this.reader.tap(n > 0 ? 'weaponPrev' : 'weaponNext', Math.abs(n));
    globalThis.navigator?.vibrate?.(10);
  }

  /** The round that was waiting to see what the finger was doing. */
  _waits(dt) {
    for (const f of this.fingers.values()) {
      if (f.id !== 'fire' || f.age === undefined) continue;
      // Two looks at it at the least, however long there is between them.
      const step = Math.min(dt, FLICK.wait * 0.7);
      const was = f.age;
      f.age += step;
      if (f.shot || f.flicked !== undefined) continue;
      const stirred = Math.abs(f.y - f.y0) > FLICK.stir
        && Math.abs(f.y - f.y0) > FLICK.steep * Math.abs(f.x - f.x0);
      if (was + step < (stirred ? FLICK.hold : FLICK.wait)) continue;
      f.shot = true;
      this._shoot();
    }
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
      if (f.id === 'fire' && this._flick(f, e.timeStamp)) return;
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
      // Gone before the round was: a tap is a shot, and there and then.
      if (e.type === 'pointerup' && f.id === 'fire' && f.age !== undefined && !f.shot) {
        f.x = e.clientX;
        f.y = e.clientY;
        if (!this._flick(f, e.timeStamp)) this._shoot();
      }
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
    btn.innerHTML = face(this._pieces.get('target'), says, label);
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
    btn.innerHTML = face(this._pieces.get('dash'), 'dash', label);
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
