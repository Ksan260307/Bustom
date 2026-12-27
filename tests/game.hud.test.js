import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { Hud } from '../src/game/Hud.js';

// ============================================================
//  What the read-out actually paints.
//
//  The HUD is a canvas, so nothing about it is in the DOM to inspect and
//  none of it had ever been tested. What CAN be checked is the thing that
//  matters: given a machine in a particular state, which numbers and which
//  strings does it put on the glass.
//
//  This exists because of a specific wrong one. Dropped from four hundred
//  metres, the speedometer read 164.9 m/s while the machine was crossing the
//  ground at 0.00, and the speed lines came on at 22 and stayed on the whole
//  way down. `speed` is the three-dimensional magnitude — the right number
//  for the physics and the wrong one for a player, who is being told how
//  fast they are travelling.
// ============================================================

/** A 2D context that answers everything and writes down what it was told. */
function recorder() {
  const painted = { text: [], fills: 0, gradients: 0 };
  const ctx = new Proxy({}, {
    get(_t, k) {
      if (k === 'canvas') return {};
      if (k === 'fillText' || k === 'strokeText') {
        return (s) => { painted.text.push(String(s)); };
      }
      if (k === 'measureText') return (s) => ({ width: String(s).length * 6 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => { painted.gradients++; return { addColorStop() {} }; };
      }
      if (k === 'fillRect') return () => { painted.fills++; };
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      // Numbers where a number is read back, functions everywhere else.
      if (['globalAlpha', 'lineWidth', 'lineDashOffset', 'shadowBlur'].includes(k)) return 1;
      if (['fillStyle', 'strokeStyle', 'font', 'textAlign', 'textBaseline'].includes(k)) return '';
      return () => {};
    },
    set: () => true,
  });
  return { ctx, painted };
}

function makeHud() {
  const { ctx, painted } = recorder();
  const canvas = {
    width: 1280, height: 720, style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  const hud = new Hud(canvas);
  hud.resize(1280, 720);
  return { hud, painted };
}

/** A machine standing still on the ground, as the fight would hand it over. */
function telemetry(over = {}) {
  return {
    speed: 0,
    planarSpeed: 0,
    thrust: 0,
    jerk: 0,
    zeta: 1,
    mass: 12,
    layer: { key: 'B', label: 'ふつう' },
    energy: 1,
    energyCapacity: 1,
    strain: 0,
    grounded: 1,
    airborne: 0,
    bank: 0,
    turnRate: 0,
    assist: 0,
    range: 0,
    ...over,
  };
}

function scene(tel) {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 500);
  camera.position.set(0, 3, 10);
  camera.updateMatrixWorld();
  return {
    camera,
    player: null,
    targets: [],
    lock: null,
    locking: 0,
    telemetry: tel,
  };
}

describe('the speedometer', () => {
  let prevWindow;

  beforeEach(() => {
    prevWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
  });
  afterEach(() => { globalThis.window = prevWindow; });

  it('shows the ground being crossed, not the air being fallen through', () => {
    const { hud, painted } = makeHud();
    // Straight down at terminal velocity, going nowhere.
    hud.draw(scene(telemetry({ speed: 164.9, planarSpeed: 0 })), 1 / 60);
    expect(painted.text, 'painted the falling speed').not.toContain('164.9');
    expect(painted.text, 'should read zero across the ground').toContain('0.0');
  });

  it('and shows the real thing when the machine is travelling', () => {
    const { hud, painted } = makeHud();
    hud.draw(scene(telemetry({ speed: 24.3, planarSpeed: 24.1 })), 1 / 60);
    expect(painted.text).toContain('24.1');
  });

  it('falls back to the old number if a caller has not been updated', () => {
    // Anything still handing over telemetry without the horizontal figure
    // should get a speedometer, not a blank one.
    const { hud, painted } = makeHud();
    const tel = telemetry({ speed: 12.5 });
    delete tel.planarSpeed;
    hud.draw(scene(tel), 1 / 60);
    expect(painted.text).toContain('12.5');
  });
});

describe('the speed lines', () => {
  let prevWindow;

  beforeEach(() => {
    prevWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
  });
  afterEach(() => { globalThis.window = prevWindow; });

  it('stay off while a machine drops straight down', () => {
    const { hud, painted } = makeHud();
    const before = painted.gradients;
    hud.draw(scene(telemetry({ speed: 164.9, planarSpeed: 0 })), 1 / 60);
    // The lines are one radial gradient over the whole frame. Falling at a
    // hundred and sixty metres a second used to draw it at full strength.
    expect(painted.gradients, 'streaming lines while standing still')
      .toBe(before);
  });

  it('and come on when the machine is genuinely fast', () => {
    const { hud, painted } = makeHud();
    hud.draw(scene(telemetry({ speed: 40, planarSpeed: 40 })), 1 / 60);
    expect(painted.gradients).toBeGreaterThan(0);
  });

  it('are off entirely for somebody who asked for less motion', () => {
    const { hud, painted } = makeHud();
    hud.speedLines = false;
    const before = painted.gradients;
    hud.draw(scene(telemetry({ speed: 40, planarSpeed: 40 })), 1 / 60);
    expect(painted.gradients).toBe(before);
  });
});

describe('the read-out as a whole', () => {
  let prevWindow;

  beforeEach(() => {
    prevWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
  });
  afterEach(() => { globalThis.window = prevWindow; });

  it('paints nothing at all when it has been hidden', () => {
    const { hud, painted } = makeHud();
    hud.visible = false;
    hud.draw(scene(telemetry({ speed: 30, planarSpeed: 30 })), 1 / 60);
    expect(painted.text.length).toBe(0);
  });

  it('survives a machine in every state the fight can produce', () => {
    const { hud } = makeHud();
    const states = [
      { speed: 0, planarSpeed: 0, grounded: 1 },
      { speed: 200, planarSpeed: 0, grounded: 0, airborne: 9 },
      { speed: 0, planarSpeed: 0, energy: 0, strain: 1 },
      { speed: 55, planarSpeed: 55, thrust: 1, jerk: 1, bank: 0.4 },
      { speed: 0, planarSpeed: 0, energyCapacity: 3 },
    ];
    for (const over of states) {
      expect(() => hud.draw(scene(telemetry(over)), 1 / 60),
        `threw on ${JSON.stringify(over)}`).not.toThrow();
    }
  });

  it('does not paint a smaller label than the note above setScale promises', () => {
    // The doc said the floor was 9px while two labels were drawn at 8. That
    // is the kind of claim that rots quietly, so it is checked here.
    const source = hud9px();
    expect(source, 'a label smaller than the stated floor').toBe(0);
  });
});

/** How many font sizes below the stated 9px floor the HUD still paints. */
function hud9px() {
  // Read from the module's own text rather than guessed at: the sizes are
  // literals in draw calls, and there is no cascade here to inspect.
  const text = fs.readFileSync(new URL('../src/game/Hud.js', import.meta.url), 'utf8');
  return [...text.matchAll(/\b(\d+)px ui-monospace/g)]
    .map((m) => Number(m[1])).filter((n) => n < 9).length;
}

describe('the dial in the corner', () => {
  /** Where the dial drew each dot, relative to its own middle. */
  const dots = (nose, targets, extra = {}) => {
    const arcs = [];
    const ctx = new Proxy({}, {
      get: (_t, k) => (k === 'arc' ? (x, y, r) => arcs.push([x, y, r]) : () => {}),
      set: () => true,
    });
    const hud = Object.create(Hud.prototype);
    hud.w = 1280;
    hud.h = 720;
    hud.scale = 1;
    hud.setGlass();
    hud._drawMinimap({
      arena: { radius: 100, accent: 0xffffff, grid: 0xffffff },
      player: { position: new THREE.Vector3(), body: { forward: nose } },
      targets,
      ...extra,
    }, ctx);
    const { cx, cy, r } = hud.mapAt;
    return arcs.filter((a) => a[2] < r / 2).map(([x, y, size]) => ({
      right: x - cx, up: cy - y, size,
    }));
  };

  it('puts what is ahead at the top and what is right on the right', () => {
    // At four headings, because the old sum was wrong differently at each:
    // mirrored facing +Z, and back to front facing +X.
    for (const a of [0, Math.PI / 2, Math.PI, 2.3]) {
      const nose = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
      const right = new THREE.Vector3().crossVectors(nose, new THREE.Vector3(0, 1, 0));
      const [ahead, beside] = dots(nose, [
        { position: nose.clone().multiplyScalar(20) },
        { position: right.multiplyScalar(20) },
      ]);
      expect(ahead.up, `ahead, facing ${a}`).toBeGreaterThan(5);
      expect(Math.abs(ahead.right)).toBeLessThan(1e-6);
      expect(beside.right, `to the right, facing ${a}`).toBeGreaterThan(5);
      expect(Math.abs(beside.up)).toBeLessThan(1e-6);
    }
  });

  it('marks the one that is locked', () => {
    const mine = { position: new THREE.Vector3(0, 0, 20) };
    const other = { position: new THREE.Vector3(20, 0, 0) };
    const [a, b] = dots(new THREE.Vector3(0, 0, 1), [mine, other], { lock: { robot: mine } });
    expect(a.size, 'the lock is a robot AND an aim point').toBeGreaterThan(b.size);
  });
});

describe('the corners of the read-out', () => {
  let prevWindow;
  beforeEach(() => {
    prevWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
  });
  afterEach(() => { globalThis.window = prevWindow; });

  /** A context that remembers where things went, and at what size. */
  function drafting() {
    const marks = [];
    const set = { font: '10px x', fillStyle: '' };
    const at = [{ k: 1, x: 0, y: 0 }];
    const top = () => at[at.length - 1];
    const px = () => Number(/(\d+(?:\.\d+)?)px/.exec(set.font)?.[1] ?? 10);
    const does = {
      save: () => at.push({ ...top() }),
      restore: () => { if (at.length > 1) at.pop(); },
      setTransform: (k, b, c, d, x, y) => Object.assign(top(), { k, x, y }),
      translate: (x, y) => { top().x += x * top().k; top().y += y * top().k; },
      measureText: (s) => ({ width: String(s).length * px() * 0.6 }),
      fillText: (s, x, y) => marks.push({
        text: String(s), x: top().x + x * top().k, y: top().y + y * top().k,
        size: px() * top().k, width: String(s).length * px() * 0.6 * top().k,
      }),
      fillRect: (x, y, w, h) => marks.push({ rect: true, w, h, fill: set.fillStyle }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createLinearGradient: () => ({ addColorStop() {} }),
    };
    const ctx = new Proxy(set, {
      get: (t, k) => does[k] ?? (k in t ? t[k] : () => {}),
      set: (t, k, v) => { t[k] = v; return true; },
    });
    const hud = new Hud({ width: 1, height: 1, style: {}, getContext: () => ctx });
    hud.resize(1280, 720);
    return { hud, marks, find: (s) => marks.find((m) => m.text === s) };
  }

  const mission = (over = {}) => ({
    wave: 12, stage: 4, stages: 7, difficulty: 'NORMAL', power: 1.7, remaining: 3,
    score: 123456, kills: 30, lives: 3, banner: 'WAVE 12', bannerFade: 1, ...over,
  });

  it('puts the unit beside the number and not on it', () => {
    const { hud, find } = drafting();
    hud.draw(scene(telemetry({ planarSpeed: 24.1 })), 1 / 60);
    const n = find('24.1');
    expect(find('m/s').x).toBeGreaterThanOrEqual(n.x + n.width);
  });

  it('draws the heat of a beam in the colour of the beam', () => {
    // It named a function where it meant a colour, and a canvas ignores
    // that: the bar came out in whatever was used last.
    const { hud, marks } = drafting();
    hud.draw({
      ...scene(telemetry()),
      weapons: [{ label: 'LASER', color: 0xff2fa0, active: true, gauge: 0.8 }],
    }, 1 / 60);
    expect(marks.some((m) => m.rect && m.fill === '#ff2fa0' && Math.abs(m.w - 62 * 0.8) < 1e-6))
      .toBe(true);
  });

  it('draws a blade as the cuts there are, and how the rest are coming back', () => {
    /** How full each of the four is drawn, as a share of a whole one. */
    const drawn = (w) => {
      const { hud, marks } = drafting();
      hud.draw({
        ...scene(telemetry()),
        weapons: [{ label: 'BLADE', color: 0xff5c7a, active: true, melee: true, max: 4, ...w }],
      }, 1 / 60);
      const bars = marks.filter((m) => m.rect && m.fill === '#ff5c7a').map((m) => m.w);
      const whole = 62 / 4 - 3;
      return bars.map((n) => Number((n / whole).toFixed(3)));
    };
    expect(drawn({ ammo: 4, reloading: false, reloadFrac: 1 })).toEqual([1, 1, 1, 1]);
    // Put away with two left: the third is on its way, and only that one.
    expect(drawn({ ammo: 2, reloading: true, reloadFrac: 0.5 })).toEqual([1, 1, 0.5, 0]);
    // Emptied: all four of them are, as one bar.
    expect(drawn({ ammo: 0, reloading: true, reloadFrac: 0.5 })).toEqual([1, 1, 0, 0]);
  });

  it('a banner is in the middle at every size, and grows with the rest', () => {
    for (const scale of [0.8, 1, 1.5]) {
      const { hud, find } = drafting();
      hud.setScale(scale);
      hud.draw({ ...scene(telemetry()), mission: mission() }, 1 / 60);
      const b = find('WAVE 12');
      expect(b.x, `at ${scale}`).toBeCloseTo(640, 5);
      expect(b.size, `at ${scale}`).toBeCloseTo(34 * scale, 5);
    }
  });

  it('a real score does not stand on the number of machines left', () => {
    const { hud, find } = drafting();
    hud.draw({ ...scene(telemetry()), mission: mission() }, 1 / 60);
    const score = find('123,456');
    // Right-aligned, so it reaches back from where it was put.
    expect(score.x - score.width).toBeGreaterThan(find('LEFT').x + find('LEFT').width);
  });

  it('says a chain is on once there is one, and what it is worth', () => {
    const { hud, marks, find } = drafting();
    hud.draw({ ...scene(telemetry()), mission: mission({ chain: 1, chainWorth: 1, chainLeft: 1 }) }, 1 / 60);
    expect(marks.some((m) => /CHAIN/.test(m.text ?? ''))).toBe(false);
    hud.draw({ ...scene(telemetry()), mission: mission({ chain: 4, chainWorth: 1.75, chainLeft: 0.5 }) }, 1 / 60);
    expect(find('4 CHAIN')).toBeTruthy();
    expect(find('SCORE ×1.75')).toBeTruthy();
  });

  it('tells an upgrade apart from a repair, and lists what was kept', () => {
    const offer = (kind) => ({
      kind, choices: [1, 2, 3].map((i) => ({ label: `C${i}`, note: 'n', id: `${i}` })),
    });
    const { hud, find } = drafting();
    hud.draw({ ...scene(telemetry()), mission: mission({ offer: offer('break'), offerLeft: 1 }) }, 1 / 60);
    expect(find('CHOOSE ONE')).toBeTruthy();
    hud.draw({
      ...scene(telemetry()),
      mission: mission({
        offer: offer('upgrade'), offerLeft: 1, taken: [{ id: 'plate', label: 'THICK PLATE', count: 2 }],
      }),
    }, 1 / 60);
    expect(find('UPGRADE - KEEP ONE FOR THE RUN')).toBeTruthy();
    expect(find('THICK PLATE ×2')).toBeTruthy();
  });
});
