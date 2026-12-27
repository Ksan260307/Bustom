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
    expect(buttonScale(1.4, { phone: true, tall: true, h: 932 })).toBe(1.4);
    expect(buttonScale(1.4, { phone: true, tall: false, h: 375 })).toBeLessThan(1.1);
    expect(buttonScale(1.4, { phone: true, tall: false, h: 320 })).toBe(1);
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
    pad.setShown(true);
  });
  afterEach(() => { [globalThis.innerWidth, globalThis.innerHeight] = size; dom.restore(); });

  it('has everything a fight needs', () => {
    expect(FAN.map((b) => b.id).sort())
      .toEqual(['arm', 'dash', 'down', 'fire', 'lock', 'next', 'up']);
  });

  it('left thumb walks, right thumb looks, at the same time', () => {
    ev('pointerdown', 1, 100, 300);
    ev('pointermove', 1, 100, 240);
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
