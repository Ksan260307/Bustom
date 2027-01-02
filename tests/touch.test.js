import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom, installFakeDom } from './helpers/dom.js';
import { TouchReader, dashWay, STICK_REST } from '../src/zmf/TouchReader.js';
import { InputManager } from '../src/zmf/InputManager.js';
import { InputFrame } from '../src/net/InputFrame.js';
import { standingFov } from '../src/zmf/CameraDynamics.js';
import { Screen, shapeOf, ECHO } from '../src/ui/Screen.js';
import { TouchPad, FAN, buttonScale } from '../src/ui/TouchPad.js';
import { Hud } from '../src/game/Hud.js';
import { Music } from '../src/game/Music.js';
import { Settings } from '../src/core/Settings.js';

// ============================================================
//  A finger.
//
//  Two thumbs have to reach everything a keyboard and a mouse do, through
//  the same door, or a phone is playing a different game. What is checked
//  here is that a push, a drag and a tap arrive as the thing they stand for,
//  that nothing stays pressed once a finger has gone, and that what is drawn
//  on the glass is where the finger is told it is.
// ============================================================

const DT = 1 / 60;

describe('what two thumbs say', () => {
  let r;
  beforeEach(() => { r = new TouchReader(); r.on = true; });

  it('a push is a direction, and up the screen is forward', () => {
    r.push(0, -1).poll(DT);
    expect(r.move.z).toBeCloseTo(1);
    expect(r.move.x).toBeCloseTo(0);
    r.push(1, 0).poll(DT);
    expect(r.move.x).toBeCloseTo(1);
  });

  it('a thumb that is only resting goes nowhere', () => {
    r.push(STICK_REST * 0.9, 0).poll(DT);
    expect(r.move.x).toBe(0);
  });

  it('a drag is paid out once, and all of it', () => {
    r.drag(40, 0);
    let turned = 0;
    for (let i = 0; i < 60; i++) { r.poll(DT); turned += r.look.yaw * DT; }
    const once = turned;
    for (let i = 0; i < 60; i++) { r.poll(DT); turned += r.look.yaw * DT; }
    expect(once, 'to the right is a turn to the right').toBeLessThan(-0.1);
    expect(turned, 'and it stops when the finger does').toBeCloseTo(once, 5);
  });

  it('turns as far at thirty frames as at a hundred and twenty', () => {
    const at = (dt) => {
      const q = new TouchReader();
      q.on = true;
      q.drag(60, 0);
      let sum = 0;
      for (let k = 0; k < 2; k += dt) { q.poll(dt); sum += q.look.yaw * dt; }
      return sum;
    };
    expect(at(1 / 30)).toBeCloseTo(at(1 / 120), 3);
  });

  it('several taps are several presses, not one long one', () => {
    r.tap('weaponNext', 3);
    let n = 0;
    for (let i = 0; i < 12; i++) { r.poll(DT); if (r.wasPressed('weaponNext')) n++; }
    expect(n).toBe(3);
  });

  it('a press shorter than a step is still a press', () => {
    r.press('fire').release('fire').poll(DT);
    expect(r.wasPressed('fire')).toBe(true);
    r.poll(DT);
    expect(r.isDown('fire')).toBe(false);
  });

  it('a dash goes the way the stick is leaning, or straight ahead', () => {
    expect(dashWay(0, 0)).toEqual([0, 0, 1]);
    expect(dashWay(-0.9, 0.1)).toEqual([-1, 0, 0]);
    expect(dashWay(0.1, 0.9)).toEqual([0, 0, -1]);
    r.push(-1, 0).askDash().poll(DT);
    expect(r.dash).toEqual([-1, 0, 0]);
    r.poll(DT);
    expect(r.dash, 'once').toBe(null);
    // Going up with the stick let go of, it is up.
    r.push(-1, 0).askDash(-1).poll(DT);
    expect(r.dash, 'told which').toEqual([0, -1, 0]);
    r.push(0, 0).press('up').askDash().poll(DT);
    expect(r.dash).toEqual([0, 1, 0]);
    r.push(0, -1).askDash().poll(DT);
    expect(r.dash).toEqual([0, 0, 1]);
  });

  it('put away, it lets go of everything', () => {
    r.press('fire').push(1, 0).poll(DT);
    r.on = false;
    expect(r.poll(DT)).toBe(false);
    expect(r.isDown('fire')).toBe(false);
    expect(r.move.x).toBe(0);
  });
});

describe('through the same door as the keys', () => {
  let dom;
  let input;
  beforeEach(() => {
    dom = installFakeDom();
    input = new InputManager(dom.el);
    input.setEnabled(true);
    input.touch.on = true;
  });
  afterEach(() => { input.dispose(); dom.restore(); });

  it('a weapon changed with a finger is read where a key would be', () => {
    input.touch.tap('weaponNext');
    input.update(DT);
    expect(input.consume('weaponNext')).toBeTruthy();
  });

  it('and one changed on a controller, which never was', () => {
    input.touch.on = false;
    input.pad.poll = () => { input.pad.pressed.add('weaponNext'); return true; };
    input.update(DT);
    expect(input.consume('weaponNext')).toBeTruthy();
  });

  it('half a push is half a push by the time it is a frame', () => {
    input.touch.push(0, -0.5);
    input.update(DT);
    const f = InputFrame.capture(input);
    expect(Math.abs(f.sz)).toBeGreaterThan(0);
    input.touch.push(0, -1);
    input.update(DT);
    expect(Math.abs(InputFrame.capture(input).sz)).toBeGreaterThan(Math.abs(f.sz));
  });

  it('does nothing while the fight is paused', () => {
    input.setEnabled(false);
    input.touch.press('fire').push(1, 0);
    input.update(DT);
    expect(input.isDown('fire')).toBe(false);
    expect(Math.abs(input.move.x)).toBe(0);
  });
});

describe('what it is being played on', () => {
  const make = (touch = false) => new Screen({ touch, root: { dataset: {} } });
  const target = () => {
    const on = {};
    return {
      addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; }, on,
    };
  };

  it('knows a phone either way up, and a tablet from a phone', () => {
    expect(shapeOf(390, 844)).toEqual({ phone: true, tall: true, low: false });
    expect(shapeOf(844, 390)).toEqual({ phone: true, tall: false, low: true });
    expect(shapeOf(820, 1180).phone).toBe(false);
  });

  it('tells the stylesheet', () => {
    const s = make(true);
    s.resize(844, 390);
    expect(Object.keys(s.root.dataset).sort()).toEqual(['low', 'phone', 'slim', 'touch']);
    s.resize(1180, 820);
    expect(Object.keys(s.root.dataset)).toEqual(['touch']);
  });

  it('keeps the short top bar for a tablet held upright, and not for a window', () => {
    const s = make(true);
    s.resize(744, 1133);
    expect('slim' in s.root.dataset).toBe(true);
    const w = make(false);
    w.resize(744, 1133);
    expect('slim' in w.root.dataset).toBe(false);
  });

  it('a finger puts the buttons up and a real mouse puts them away', () => {
    const s = make();
    const w = target();
    s.listen(w);
    w.on.pointerdown({ pointerType: 'touch', timeStamp: 1000 });
    expect(s.touch).toBe(true);
    // The browser's own mouse, straight after the finger.
    w.on.pointermove({ pointerType: 'mouse', timeStamp: 1100, movementX: 3, movementY: 0 });
    expect(s.touch, 'the echo of the finger was taken for a mouse').toBe(true);
    w.on.pointermove({ pointerType: 'mouse', timeStamp: 1001 + ECHO, movementX: 3, movementY: 0 });
    expect(s.touch).toBe(false);
  });

  it('asked for bigger buttons, gives as big as there is room for', () => {
    expect(buttonScale(1.4, { phone: true, tall: true, w: 430, h: 932 })).toBeGreaterThan(1.15);
    // Two thumbs across: the wheel and the stick have the width to share.
    expect(buttonScale(1, { phone: true, tall: true, w: 320, h: 568 })).toBeCloseTo(0.99, 1);
    expect(buttonScale(1.4, { phone: true, tall: false, h: 375 })).toBeLessThan(1.2);
    // And sideways on the shortest there is, under the last of five weapons
    // and clear of the gauges, but never so small a thumb is on two of them.
    expect(buttonScale(1.4, { phone: true, tall: false, w: 568, h: 320 })).toBeCloseTo(0.8, 1);
    expect(buttonScale(1.4, { phone: true, tall: false, w: 480, h: 260 })).toBe(0.8);
    const notch = { phone: true, tall: false, w: 700, h: 390 };
    expect(buttonScale(1.4, { ...notch, safe: { l: 59 } })).toBeLessThan(buttonScale(1.4, notch));
    expect(buttonScale(0.8, { phone: true, tall: false, h: 320 })).toBe(0.8);
    expect(buttonScale(1.4, { phone: false, tall: false, h: 820 })).toBe(1.4);
  });
});

describe('the buttons', () => {
  let dom;
  let app;
  let pad;
  let reader;
  const size = [globalThis.innerWidth, globalThis.innerHeight];
  const on = (id) => ({ closest: () => (id ? { dataset: { tp: id } } : null) });
  const ev = (type, pointerId, x, y, id = null) => pad.el.dispatchEvent({
    type, pointerId, clientX: x, clientY: y, target: on(id),
  });

  beforeEach(() => {
    dom = installDom();
    globalThis.innerWidth = 844;
    globalThis.innerHeight = 390;
    app = {
      paused: 0,
      pauseField() { app.paused++; },
      field: {
        lock: null, locking: null, enemies: [{ alive: true }], hud: { hitAt: () => null },
      },
    };
    reader = new TouchReader();
    pad = new TouchPad(app, reader);
    // Where the stylesheet puts it on this phone.
    pad.ring.getBoundingClientRect = () => ({ left: 40, top: 240, width: 124, height: 124 });
    pad.setShown(true);
  });
  afterEach(() => { [globalThis.innerWidth, globalThis.innerHeight] = size; dom.restore(); });

  it('has everything a fight needs', () => {
    expect([...pad.buttons.keys()].sort()).toEqual(['arm', 'dash', 'down', 'fire', 'target', 'up']);
  });

  it('says boost where there is no dash, and is dim where there is neither', () => {
    const says = (body) => {
      app.field.player = { body };
      pad.tick(0.016);
      const b = pad.buttons.get('dash');
      return [b.getAttribute('aria-label'), b.classList.contains('off')];
    };
    expect(says({ canDash: true, canBoost: false })).toEqual(['ダッシュ', false]);
    expect(says({ canDash: false, canBoost: true })).toEqual(['ブースト', false]);
    expect(says({ canDash: false, canBoost: false })).toEqual(['ダッシュ', true]);
  });

  it('is one wheel: no two pieces of it share any of it', () => {
    for (const a of FAN) {
      expect(a.in, `${a.id} is clear of the trigger`).toBeGreaterThan(43);
      for (const b of FAN) {
        if (a === b) continue;
        const beside = a.to <= b.from || b.to <= a.from;
        const outside = a.out <= b.in || b.out <= a.in;
        expect(beside || outside, `${a.id} and ${b.id}`).toBe(true);
      }
      // A thumb is 44 px wide wherever it comes down on it.
      const mid = (a.in + a.out) / 2;
      expect(((a.to - a.from) * Math.PI / 180) * mid, a.id).toBeGreaterThan(44);
      expect(a.out - a.in, a.id).toBeGreaterThanOrEqual(43);
    }
  });

  it('down, dash and up over one another, then the weapon and the lock, all of a size', () => {
    expect(FAN.map((b) => b.id)).toEqual(['down', 'dash', 'up', 'arm', 'target']);
    FAN.forEach((b, i) => {
      if (i) expect(b.from, b.id).toBe(FAN[i - 1].to);
      expect([b.to - b.from, b.in, b.out], b.id).toEqual([FAN[0].to - FAN[0].from, FAN[0].in, FAN[0].out]);
      // And all of it on the glass.
      const [, x, y] = /--x:(-?[\d.]+);--y:(-?[\d.]+)/.exec(pad.buttons.get(b.id).getAttribute('style'));
      expect(Math.min(+x, +y), b.id).toBeGreaterThan(0);
    });
  });

  it('the ring stays where it is, wherever the thumb comes down', () => {
    const at = () => [pad.ring.style.left, pad.ring.style.top, pad.ring.style.transform];
    const was = at();
    // Down on the right of it is already a push to the right.
    ev('pointerdown', 1, 190, 302);
    reader.poll(DT);
    expect(reader.move.x).toBeCloseTo(1);
    ev('pointermove', 1, 300, 302);
    ev('pointermove', 1, 102, 190);
    reader.poll(DT);
    expect(reader.move.z, 'measured from the ring and not from the thumb').toBeCloseTo(1);
    expect(at()).toEqual(was);
    expect(pad.knob.style.transform, 'the knob never leaves it').toMatch(/^translate\(0px, -4\d\./);
    ev('pointerup', 1, 102, 190);
    expect(pad.knob.style.transform).toBe('');
  });

  it('one button for whoever is being aimed at, and it says which', () => {
    const btn = pad.buttons.get('target');
    const says = () => { pad.tick(DT); return btn.getAttribute('aria-label'); };
    const press = () => {
      ev('pointerdown', 5, 700, 250, 'target');
      ev('pointerup', 5, 700, 250);
      reader.poll(DT);
      const got = ['lock', 'cycleTarget'].filter((a) => reader.wasPressed(a));
      // A thumb is off the glass for a step before it is on it again.
      reader.poll(DT);
      return got;
    };
    expect(says()).toBe('ロック');
    expect(press()).toEqual(['lock']);
    app.field.lock = {};
    expect(says(), 'nobody else to go to').toBe('解除');
    expect(press()).toEqual(['lock']);
    app.field.enemies.push({ alive: true });
    expect(says()).toBe('次の敵');
    expect(press()).toEqual(['cycleTarget']);
    // Held down, it lets go of whoever it is.
    ev('pointerdown', 5, 700, 250, 'target');
    reader.poll(DT);
    for (let i = 0; i < 40; i++) pad.tick(DT);
    reader.poll(DT);
    reader.poll(DT);
    expect(reader.wasPressed('lock')).toBe(true);
  });

  it('the trigger wears what is in hand, and is only drawn when that changes', () => {
    const hand = { type: 'blade', group: 'melee', label: 'BLADE', color: 0x60ffd0, back: false, left: 1 };
    app.field.player = { weapons: { slots: [{}, {}], inHand: () => hand } };
    const fire = pad.buttons.get('fire');
    pad.tick(DT);
    const drawn = fire.innerHTML;
    expect(drawn).toContain('BLADE');
    fire.innerHTML = 'untouched';
    hand.left = 0.5;
    pad.tick(DT);
    expect(fire.innerHTML).toBe('untouched');
    hand.type = 'beam'; hand.label = 'BEAM';
    pad.tick(DT);
    expect(fire.innerHTML).toContain('BEAM');
    expect(pad.buttons.get('arm').classList.contains('off')).toBe(false);
  });

  it('left thumb walks, right thumb looks, at the same time', () => {
    ev('pointerdown', 1, 102, 302);
    ev('pointermove', 1, 102, 240);
    ev('pointerdown', 2, 600, 150);
    ev('pointermove', 2, 640, 150);
    reader.poll(DT);
    expect(reader.move.z).toBeCloseTo(1);
    expect(reader.look.yaw).toBeLessThan(0);
    ev('pointerup', 1, 100, 240);
    reader.poll(DT);
    expect(reader.move.z).toBeCloseTo(0);
  });

  it('firing takes hold of somebody, unless told not to or already holding', () => {
    const locks = () => {
      let n = 0;
      for (let i = 0; i < 4; i++) { reader.poll(DT); if (reader.wasPressed('lock')) n++; }
      return n;
    };
    const fire = () => { ev('pointerdown', 3, 780, 330, 'fire'); const n = locks(); ev('pointerup', 3, 780, 330); return n; };
    expect(fire()).toBe(1);
    app.field.lock = {};
    expect(fire(), 'a lock pressed twice is a lock let go').toBe(0);
    app.field.lock = null;
    pad.autoLock = false;
    expect(fire()).toBe(0);
  });

  it('sliding off the trigger aims, and it is still held', () => {
    ev('pointerdown', 3, 780, 330, 'fire');
    for (let x = 780; x > 700; x -= 8) ev('pointermove', 3, x, 330);
    reader.poll(DT);
    expect(reader.isDown('fire')).toBe(true);
    expect(reader.look.yaw).toBeGreaterThan(0);
    ev('pointercancel', 3, 700, 330);
    reader.poll(DT);
    reader.poll(DT);
    expect(reader.isDown('fire'), 'the system took the finger away').toBe(false);
  });

  /** Everything pressed over the next few steps. */
  const heard = (steps = 12) => {
    const out = [];
    for (let i = 0; i < steps; i++) {
      pad.tick(DT);
      reader.poll(DT);
      out.push(...[...reader.pressed].filter((a) => a !== 'lock'));
    }
    return out;
  };
  /** A finger going down a list of places, a step of the fight for each. */
  const trace = (id, pts) => {
    for (const [x, y] of pts) { ev('pointermove', id, x, y); pad.tick(DT); reader.poll(DT); }
  };
  const along = (from, to, n) => Array.from({ length: n }, (_, i) => [
    from[0] + ((to[0] - from[0]) * (i + 1)) / n, from[1] + ((to[1] - from[1]) * (i + 1)) / n,
  ]);

  describe('held still and then swiped, the trigger', () => {
    const arm = (n) => {
      app.field.player = { weapons: { slots: new Array(n).fill({}), inHand: () => null, readout: () => [] } };
      pad.tick(0);
    };
    const REST = 24;
    /** Down, still for a while, and then `by` pixels up the glass in so many steps. */
    const swipe = (by, { rest = REST, n = 5 } = {}) => {
      ev('pointerdown', 3, 780, 330, 'fire');
      const first = heard(rest);
      for (const [x, y] of along([780, 330], [781, 330 - by], n)) { ev('pointermove', 3, x, y); first.push(...heard(1)); }
      first.push(...heard(6));
      ev('pointerup', 3, 781, 330 - by);
      return [...first, ...heard(4)];
    };

    beforeEach(() => arm(3));

    it('changes weapon: up is the one before, down is the next', () => {
      expect(swipe(50)).toEqual(['fire', 'weaponPrev']);
      expect(swipe(-50)).toEqual(['fire', 'weaponNext']);
    });

    it('one swipe is one weapon, however far it goes, and it turns nothing', () => {
      ev('pointerdown', 3, 780, 330, 'fire');
      heard(REST);
      const got = [];
      for (const [x, y] of along([780, 330], [781, 210], 10)) {
        ev('pointermove', 3, x, y);
        got.push(...heard(1));
        expect(reader.look.pitch).toBeCloseTo(0);
      }
      expect(got).toEqual(['weaponPrev']);
      expect(reader.isDown('fire'), 'the new one is not let off with the same press').toBe(false);
    });

    it('and not for a thumb that has not rested, however quick it is', () => {
      for (const rest of [0, 2, 4]) expect(swipe(60, { rest }), `${rest} steps`).toEqual(['fire']);
    });

    it('nor for one that is aiming: slow, or across, or straight after aiming', () => {
      expect(swipe(60, { n: 50 }), 'slow').toEqual(['fire']);
      ev('pointerdown', 3, 780, 330, 'fire');
      heard(REST);
      trace(3, along([780, 330], [720, 310], 5));
      expect(Math.abs(reader.look.yaw), 'and it aims').toBeGreaterThan(0);
      heard(9);
      trace(3, along([720, 310], [720, 260], 5));
      expect(heard(), 'it takes a longer rest after that').toEqual([]);
      expect(reader.isDown('fire')).toBe(true);
    });

    it('what was held back while it was deciding is given to the aim', () => {
      const turned = (rest) => {
        ev('pointerdown', 3, 780, 330, 'fire');
        heard(rest);
        let all = 0;
        for (const [x, y] of along([780, 330], [780, 270], 60)) {
          ev('pointermove', 3, x, y); pad.tick(DT); reader.poll(DT); all += reader.look.pitch * DT;
        }
        for (let i = 0; i < 20; i++) { reader.poll(DT); all += reader.look.pitch * DT; }
        ev('pointerup', 3, 780, 270);
        heard(4);
        return all;
      };
      const plain = turned(1);
      expect(Math.abs(plain)).toBeGreaterThan(0.2);
      expect(Math.abs(turned(REST) - plain) / Math.abs(plain)).toBeLessThan(0.2);
    });

    it('fires the moment it is touched, held or tapped', () => {
      ev('pointerdown', 3, 780, 330, 'fire');
      expect(heard(1)).toEqual(['fire']);
      expect(reader.isDown('fire'), 'held').toBe(true);
      ev('pointerup', 3, 780, 330);
      heard(2);
      ev('pointerdown', 3, 780, 330, 'fire');
      ev('pointerup', 3, 780, 330);
      reader.poll(DT);
      expect(reader.wasPressed('fire')).toBe(true);
    });

    it('says when it may be swiped, on the button next to it', () => {
      const lit = () => pad.el.classList.contains('ready');
      ev('pointerdown', 3, 780, 330, 'fire');
      heard(4);
      expect(lit()).toBe(false);
      heard(3);
      expect(lit(), 'a tenth of a second').toBe(true);
      ev('pointerup', 3, 780, 330);
      heard(1);
      expect(lit()).toBe(false);
    });

    it('with one weapon is only a trigger', () => {
      arm(1);
      ev('pointerdown', 3, 780, 330, 'fire');
      reader.poll(DT);
      expect(reader.isDown('fire')).toBe(true);
      ev('pointermove', 3, 780, 300);
      ev('pointermove', 3, 780, 290);
      expect(heard()).toEqual([]);
    });
  });

  describe('the dash', () => {
    const dashes = (steps = 14) => {
      const out = [];
      for (let i = 0; i < steps; i++) { pad.tick(DT); reader.poll(DT); if (reader.dash) out.push(reader.dash); }
      return out;
    };
    const go = (to, { wait = 0, n = 3 } = {}) => {
      ev('pointerdown', 4, 690, 320, 'dash');
      const out = dashes(wait);
      for (const [x, y] of along([690, 320], [690 + to[0], 320 + to[1]], n)) { ev('pointermove', 4, x, y); out.push(...dashes(1)); }
      out.push(...dashes());
      return out;
    };
    const done = () => { ev('pointerup', 4, 690, 320); reader.poll(DT); reader.poll(DT); };

    it('goes the way the stick does: at once for a tap, and as good as for a hold', () => {
      reader.push(-1, 0);
      ev('pointerdown', 4, 690, 320, 'dash');
      ev('pointerup', 4, 690, 320);
      expect(dashes()).toEqual([[-1, 0, 0]]);
      ev('pointerdown', 4, 690, 320, 'dash');
      expect(dashes(5), 'within five steps').toEqual([[-1, 0, 0]]);
      expect(dashes(), 'and once').toEqual([]);
      expect(reader.isDown('boost')).toBe(true);
      done();
    });

    it('goes up if it is swiped at the one for up, and down at the one for down', () => {
      reader.push(-1, 0);
      const mid = (id) => {
        const b = FAN.find((o) => o.id === id);
        const a = ((b.from + b.to) / 2) * (Math.PI / 180);
        const r = (b.in + b.out) / 2;
        return [-Math.cos(a) * r, -Math.sin(a) * r];
      };
      const from = mid('dash');
      for (const [id, way] of [['up', 1], ['down', -1]]) {
        const to = mid(id).map((v, i) => v - from[i]);
        expect(go(to), id).toEqual([[0, way, 0]]);
        expect(reader.isDown(id), 'and on that way for as long as it is held').toBe(true);
        expect(reader.isDown('boost')).toBe(true);
        done();
        expect(reader.isDown(id)).toBe(false);
      }
      expect(go([0, 40]), 'straight down is down as well').toEqual([[0, -1, 0]]);
      done();
    });

    it('turns nothing with the rest of the swipe', () => {
      ev('pointerdown', 4, 690, 320, 'dash');
      let turned = 0;
      for (const [x, y] of along([690, 320], [700, 220], 8)) {
        ev('pointermove', 4, x, y);
        dashes(1);
        turned += Math.abs(reader.look.yaw) + Math.abs(reader.look.pitch);
      }
      expect(turned).toBe(0);
      expect(reader.isDown('up')).toBe(true);
      // Rested, and then moved, it is a place to look from again.
      dashes(24);
      for (const [x, y] of along([700, 220], [640, 220], 6)) { ev('pointermove', 4, x, y); dashes(1); }
      expect(Math.abs(reader.look.yaw)).toBeGreaterThan(0);
      expect(reader.isDown('up'), 'still going').toBe(true);
      done();
    });

    it('rested and swiped again goes that way next, without being let go of', () => {
      expect(go([0, 0], { wait: 24 })).toEqual([[0, 0, 1]]);
      const on = (from, to) => {
        const out = [];
        for (const [x, y] of along([690, from], [690, to], 5)) { ev('pointermove', 4, x, y); out.push(...dashes(1)); }
        out.push(...dashes(24));
        return out;
      };
      expect(on(320, 270)).toEqual([[0, 1, 0]]);
      expect(reader.isDown('up')).toBe(true);
      expect(on(270, 330)).toEqual([[0, -1, 0]]);
      expect([reader.isDown('up'), reader.isDown('down'), reader.isDown('boost')]).toEqual([false, true, true]);
      done();
      expect(reader.isDown('down')).toBe(false);
    });

    it('is the plain one where there is no up or down to go to', () => {
      app.field.player = { body: { opens: (way) => way > 0 } };
      reader.push(1, 0);
      expect(go([0, 40]), 'on the floor').toEqual([[1, 0, 0]]);
      expect(reader.isDown('down')).toBe(false);
      expect(reader.isDown('boost')).toBe(true);
      done();
      expect(go([0, -40])).toEqual([[0, 1, 0]]);
      done();
    });

    it('held a while it is a button to look from, like the others', () => {
      reader.push(0, -1);
      expect(go([0, -60], { wait: 12 })).toEqual([[0, 0, 1]]);
      expect(reader.isDown('up')).toBe(false);
      done();
      expect(go([60, 0]), 'nor is off to the side up or down').toEqual([[0, 0, 1]]);
      done();
    });
  });

  it('two fingers move the camera and not the machine', () => {
    ev('pointerdown', 1, 600, 100);
    ev('pointerdown', 2, 700, 100);
    ev('pointermove', 2, 760, 100);
    reader.poll(DT);
    expect(reader.zoom, 'apart is closer').toBeLessThan(0);
    expect(reader.isDown('camera')).toBe(true);
    ev('pointerup', 1, 600, 100);
    reader.poll(DT);
    expect(reader.isDown('camera')).toBe(false);
  });

  it('put away with a finger still down, leaves nothing pressed', () => {
    ev('pointerdown', 3, 780, 330, 'fire');
    reader.poll(DT);
    pad.setShown(false);
    reader.poll(DT);
    expect(reader.isDown('fire')).toBe(false);
    expect(pad.fingers.size).toBe(0);
  });

  it('pauses, and picks a card', () => {
    ev('pointerdown', 1, 20, 20, 'pause');
    expect(app.paused).toBe(1);
    app.field.hud.hitAt = () => ({ what: 'offer', i: 1 });
    ev('pointerdown', 2, 420, 150);
    reader.poll(DT);
    expect(reader.wasPressed('layerB')).toBe(true);
  });

  it('clears the aiming buttons away while there are cards to press', () => {
    app.field.director = { offer: { choices: [] } };
    pad.tick(DT);
    expect(pad.el.classList.contains('choosing')).toBe(true);
    app.field.director.offer = null;
    pad.tick(DT);
    expect(pad.el.classList.contains('choosing')).toBe(false);
  });
});

describe('the read-out round two thumbs', () => {
  let dom;
  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });
  const ctx = new Proxy({}, {
    get: (_t, k) => {
      if (k === 'measureText') return (s) => ({ width: String(s).length * 6 });
      if (String(k).startsWith('create')) return () => ({ addColorStop() {} });
      return () => {};
    },
    set: () => true,
  });
  const weapons = ['a', 'b', 'c'].map((label, i) => ({
    label, color: 0xffffff, active: i === 0, ammo: 3, max: 3,
  }));
  const offer = { kind: 'offer', choices: [1, 2, 3].map((n) => ({ label: `${n}`, note: '' })) };
  const make = (w, h, safe = {}) => {
    const hud = new Hud({ width: w, height: h, style: {}, getContext: () => ctx });
    hud.scale = 1;
    hud.w = w;
    hud.h = h;
    hud.setGlass({ touch: true, ...shapeOf(w, h), safe });
    return hud;
  };

  it('says which weapon a finger is on', () => {
    for (const [w, h] of [[844, 390], [390, 844], [320, 568], [820, 1180]]) {
      const hud = make(w, h);
      hud._drawWeapons({ weapons }, ctx);
      hud.rackAt.forEach((r, i) => {
        expect(hud.hitAt(r.x + r.w / 2, r.y + r.h / 2)).toEqual({ what: 'weapon', i });
        expect(r.x, `${w}x${h} off the left`).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w, `${w}x${h} off the right`).toBeLessThanOrEqual(w);
      });
    }
  });

  it('keeps every card on the glass and pressable, and clear of the weapons', () => {
    for (const [w, h] of [[844, 390], [390, 844], [320, 568]]) {
      const hud = make(w, h, { t: 47 });
      hud._drawWeapons({ weapons, mission: { offer } }, ctx);
      expect(hud.rackAt).toBe(null);
      hud._drawOffer(offer, ctx);
      hud.offerAt.forEach((r, i) => {
        expect(r.x >= 0 && r.x + r.w <= w && r.y >= 0 && r.y + r.h <= h, `${w}x${h} card ${i}`).toBe(true);
        expect(hud.hitAt(r.x + r.w / 2, r.y + r.h / 2)).toEqual({ what: 'offer', i });
      });
      for (let i = 1; i < 3; i++) {
        const [a, b] = [hud.offerAt[i - 1], hud.offerAt[i]];
        expect(a.x + a.w <= b.x || a.y + a.h <= b.y, 'cards on top of each other').toBe(true);
      }
    }
  });

  it('stays out from under the notch', () => {
    const hud = make(844, 390, { r: 47 });
    hud._drawWeapons({ weapons }, ctx);
    for (const r of hud.rackAt) expect(r.x + r.w).toBeLessThanOrEqual(844 - 47);
  });
});

describe('an upright screen', () => {
  it('sees wider up and down, so that it still sees something to the sides', () => {
    expect(standingFov(60, 16 / 9)).toBe(60);
    expect(standingFov(60, 1)).toBe(60);
    expect(standingFov(60, 9 / 19)).toBeGreaterThan(70);
    expect(standingFov(95, 0.3)).toBeLessThanOrEqual(100);
  });
});

describe('put away and taken out again', () => {
  let was;
  let made;
  beforeEach(() => {
    was = [globalThis.Audio, globalThis.document];
    made = [];
    globalThis.document = globalThis.document ?? { baseURI: 'http://localhost/' };
    globalThis.Audio = class {
      constructor() { this.volume = 0; this.paused = true; made.push(this); }

      play() { this.paused = !!this.refuse; return this.refuse ? Promise.reject(new Error('no')) : Promise.resolve(); }

      pause() { this.paused = true; }

      addEventListener() {}
    };
  });
  afterEach(() => { [globalThis.Audio, globalThis.document] = was; });

  it('the music stops with the page and starts with it', () => {
    const m = new Music();
    m.play('title');
    expect(made[0].paused).toBe(false);
    m.setAway(true);
    expect(made[0].paused).toBe(true);
    m.play('garage');
    expect(made.every((a) => a.paused), 'something started behind a locked phone').toBe(true);
    m.setAway(false);
    expect(made[1].paused).toBe(false);
    expect(made[0].paused).toBe(true);
  });

  it('refused before the first touch, it asks again on it', () => {
    const m = new Music();
    globalThis.Audio.prototype.refuse = true;
    m.play('title');
    expect(made[0].paused).toBe(true);
    globalThis.Audio.prototype.refuse = false;
    m.wake();
    expect(made[0].paused).toBe(false);
  });
});

describe('the settings a finger has', () => {
  it('start sensible, and refuse what is not', () => {
    const s = new Settings({});
    expect([s.get('touchSensitivity'), s.get('touchSize'), s.get('touchAutoLock')]).toEqual([1, 1, true]);
    s.set('touchSize', 9);
    expect(s.get('touchSize')).toBeLessThanOrEqual(1.4);
    s.set('touchSensitivity', -3);
    expect(s.get('touchSensitivity')).toBeGreaterThan(0);
  });
});
