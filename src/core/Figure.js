import { Frame, both, C } from './Frame.js';
import { SHAPE as S } from './Shapes.js';
import { TEMPER } from './Temper.js';
import { EQUIP } from './constants.js';

// ============================================================
//  A machine with a head, two arms and two legs.
//
//  Most of what comes with the game is one of these, and drawn one at a time
//  every one of them put its shoulders, its knees and its soles somewhere
//  slightly different for no reason anybody could have given. Here the bones
//  are worked out once from a dozen measurements and everything else hangs
//  off where they came to: a tall one and a squat one wear the same greave
//  and are still two machines.
//
//  ---- what makes two of them different
//
//  In this order, seen from across a field: how tall it is for its width,
//  how it stands, what is on its back, what is on its shoulders, what it is
//  holding, its head, its colours. So those are what a machine is asked for,
//  and no two are given the same answers.
//
//  It is still a Frame. Whatever the stock does not have is drawn on top of
//  it by hand, and most of them have something.
//
//  Measurements are in the machine's own metres, with STRIDER for the ruler:
//  eight tall, the middle of the hips at nought.
// ============================================================

/** A place on the way from one to the other, and a little off it. */
export const mid = (a, b, u, off = [0, 0, 0]) => a.map((v, i) => v + (b[i] - v) * u + off[i]);

const DEFAULTS = {
  /** How big all of it is, and how big the core in the middle of it. */
  scale: 1, core: null, temper: 'soldier',
  /** Half the width of the hips, and how much wider than that it stands. */
  hip: 0.6, stance: 0.35,
  /** From the hip to the sole; how far the knee is forward; the ankle, back. */
  leg: 3.95, knee: 0.22, ankle: -0.12,
  /** The heights of the waist and the neck, and the box the chest is. */
  waist: 0.8, neck: 2.55, chest: [2, 1.25, 1.6], pelvis: [1.25, 1.25, 1.25],
  /** Half the width of the shoulders, how far the hands are out from them. */
  broad: 1.25, out: 0.4, arm: 2.4,
  /** How thick its limbs are, and how big its head. */
  girth: 1, head: 1,
  /** What is armour, what is picked out, what holds it together. */
  paint: [],
};

export class Figure extends Frame {
  constructor(name, opts = {}) {
    const o = { ...DEFAULTS, ...opts };
    // As much of the hips as a core can be and stay out of sight.
    const room = Math.min(...o.pelvis) * o.scale * 0.8;
    super(name, o.core ?? Math.min(1, Math.max(0.5, Math.floor(room * 4) / 4)), o.scale);
    this.o = o;
    this.T = TEMPER[o.temper];
    const tone = (c) => (c > 0xff ? this.a.palette.ensure(c) : c);
    [this.main, this.trim, this.dark, this.steel] = [C.white, C.orange, C.dark, C.steel].map((c, i) => tone(o.paint[i] ?? c));
    const { hip, stance, leg, knee, ankle, neck, broad, out, arm } = o;
    this.hipAt = [hip, -0.45, 0];
    this.kneeAt = [hip + stance * 0.45, -0.45 - leg * 0.42, knee];
    this.ankleAt = [hip + stance * 0.9, -0.45 - leg * 0.85, ankle];
    this.soleAt = [hip + stance, -0.45 - leg, ankle];
    this.shoulderAt = [broad, neck - 0.55, 0];
    this.elbowAt = [broad + out * 0.6, neck - 0.55 - arm * 0.48, -0.12];
    this.handAt = [broad + out, neck - 0.55 - arm, 0.12];
    /** The middle of the chest, and how far each way it goes from there. */
    this.cy = neck - o.chest[1] / 2 - 0.05;
    this.half = o.chest.map((d) => d / 2);
    this.pelvis = this.hull(o.pelvis, S.BEVEL, this.dark, 'PELVIS');
  }

  tone(hex) { return this.a.palette.ensure(hex); }

  /** A plate as big for the machine as it was drawn. */
  plate(host, face, type, size, opts = {}) {
    const d = Math.round(Math.min(1.6, Math.max(0.3, size * this.scale)) * 10) / 10;
    return super.plate(host, face, type, d, opts);
  }

  glow(host, at, size = [0.25, 0.25, 0.25], shape = S.OCTA, rot = null) {
    return this.block(host, at, size, shape, C.glow, 'LIGHT', rot);
  }

  // ---- the middle of it

  /** A waist that turns, a belly, and the box everything on top is hung from. */
  trunk(shape = S.BEVEL, color = this.dark) {
    const { waist, neck, chest, girth } = this.o;
    const base = neck - chest[1] - 0.05;
    this.spine = this.waist(this.core, [0, waist, 0], 0.24 * girth, {
      axis: 'y', amp: 12, freq: 1, source: 'stride',
    });
    const tall = Math.max(0.5, base - waist + 0.55);
    this.block(this.spine, [0, waist + tall / 2 - 0.12, 0], [0.9 * girth, tall, 0.75 * girth], S.HEX, this.dark, 'BELLY');
    this.chest = this.block(this.spine, [0, this.cy, 0], chest, shape, color, 'CHEST');
    return this.chest;
  }

  torso(style, ...rest) { TORSO[style](this, ...rest); return this; }

  skirt(style, ...rest) { SKIRT[style](this, ...rest); return this; }

  // ---- what it stands on

  /** Both of them: the bones, the ball at the hip, and what goes on them. */
  legs(style, ...rest) {
    const { girth: g } = this.o;
    both((s, at) => {
      const side = (p) => at(...p);
      const [hip, knee, ankle, sole] = [this.hipAt, this.kneeAt, this.ankleAt, this.soleAt].map(side);
      const ball = this.block(this.pelvis, mid(hip, hip, 0, [0, 0.05, 0]), [0.5 * g, 0.75 * g, 0.75 * g], S.SPHERE, this.dark, 'HIP');
      const [thigh, shin, foot] = this.leg(ball, [hip, knee, ankle, sole], [0.24 * g, 0.22 * g, 0.16 * g], this.T);
      LEG[style](this, { s, at, hip, knee, ankle, sole, ball, thigh, shin, foot, g }, ...rest);
    });
    return this;
  }

  // ---- what it reaches with

  /**
   * Both arms.
   *
   * @param {string} style what is on the forearm
   * @param {string} cap   what is on the shoulder
   * @param {Function[]} hands what is in each: the right one, then the left
   */
  arms(style, cap, hands = [], ...rest) {
    const { girth: g } = this.o;
    both((s, at, i) => {
      const side = (p) => at(...p);
      const [shoulder, elbow, hand] = [this.shoulderAt, this.elbowAt, this.handAt].map(side);
      const ball = this.block(this.chest, mid(shoulder, shoulder, 0, [s * -0.05, 0.12, 0]), [0.5 * g, 0.75 * g, 0.75 * g], S.SPHERE, this.dark, 'SHOULDER');
      const j = { s, at, shoulder, elbow, hand, ball, g, holding: !!hands[i] && !hands[i].bare };
      (Array.isArray(cap) ? CAP[cap[i]] : CAP[cap])?.(this, j, ...rest);
      [j.upper, j.fore] = this.arm(ball, [shoulder, elbow, hand], [0.17 * g, 0.14 * g], this.T);
      ARM[style](this, j);
      hands[i]?.(this, j);
    });
    return this;
  }

  /** What is behind it. A pack of some sort, and it is what does the pushing. */
  back(style, ...rest) {
    const [, h, d] = this.half;
    this.packAt = [0, this.cy + 0.05, -d - 0.2];
    this.pack = this.block(this.chest, this.packAt, [1, Math.max(0.75, h * 1.5), 0.5], S.BEVEL, this.dark, 'PACK');
    BACK[style](this, ...rest);
    return this;
  }

  headed(style, ...rest) {
    const { neck, head: k } = this.o;
    this.nape = this.neck(this.chest, [0, neck, 0.08], 0.12 * Math.max(1, k));
    HEAD[style](this, (x, y, z) => [x * k, neck + y * k, 0.12 + z * k], (...d) => d.map((v) => v * k), ...rest);
    return this;
  }
}

// ============================================================
//  Chests.
// ============================================================

const TORSO = {
  /** One keel down the front of it, and the light goes off either side. */
  prow(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.blade(c, [0, n + 0.05, d * 0.45], [0, y - h - 0.45, d + 0.05], [x * 1.25, 0.5], m.main, 'PROW');
    m.glow(c, [0, y + 0.1, d + 0.22], [0.25, 0.5, 0.25], S.OCTA, [-20, 0, 0]);
    both((s, at) => {
      m.blade(c, at(0.2, n - 0.1, d * 0.95), at(x * 1.02, y - h * 0.8, d * 1.05), [0.75, 0.25], m.main, 'BREAST');
      m.blade(c, at(0.25, n - 0.25, d * 0.6), at(x * 1.1, n + 0.45, -d * 0.7), [0.25, 0.75], m.main, 'COLLAR');
    });
  },

  /** Two square breasts with a duct in each, and a hatch under them. */
  hero(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    both((s, at) => {
      m.block(c, at(x * 0.56, y + h * 0.2, d * 0.8), [x * 0.95, h * 1.35, d], S.BEVEL, m.main, 'BREAST', [-12, s * 14, 0]);
      m.block(c, at(x * 0.6, y + h * 0.2, d * 1.32), [x * 0.6, 0.25, 0.25], S.BEVEL, m.trim, 'DUCT', [-12, s * 14, 0]);
      m.block(c, at(x * 0.42, n + 0.05, 0), [0.5, 0.25, d * 1.3], S.BEVEL, m.main, 'COLLAR', [0, 0, s * 24]);
    });
    m.span(c, [0, y + h * 0.1, d * 1.05], [0, y - h * 1.5, d * 0.75], [0.5, 0.5], S.BEVEL, m.trim, 'HATCH');
    m.glow(c, [0, y + h * 0.75, d * 1.05]);
  },

  /** Round, like a barrel, with a pipe down either side of it. */
  barrel(m) {
    const c = m.trunk(S.CYLINDER, m.main);
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.block(c, [0, y + h * 0.7, 0], [x * 1.7, h * 1.1, d * 1.8], S.DOME, m.main, 'DOME');
    m.block(c, [0, y - h * 0.15, d * 0.55], [x * 1.3, 0.5, d], S.BEVEL, m.dark, 'GRILLE');
    m.glow(c, [0, y - h * 0.1, d * 1.05], [x * 0.6, 0.25, 0.25], S.BEVEL);
    both((s, at) => {
      m.span(c, at(x * 0.55, y - h * 0.2, d * 1.05), at(x * 0.45, m.o.waist - 0.2, d * 0.7), [0.25, 0.25], S.CAPSULE, m.steel, 'HOSE');
      m.blade(c, at(x * 0.3, n + 0.05, d * 0.5), at(x * 1.15, y + h * 0.1, d * 0.75), [0.5, 0.25], m.trim, 'BIB');
    });
  },

  /** Slabs bolted to slabs. */
  slab(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.block(c, [0, y + h * 0.35, d * 0.95], [x * 1.7, h * 1.1, 0.5], S.BEVEL, m.main, 'GLACIS', [-18, 0, 0]);
    m.block(c, [0, y - h * 0.75, d * 0.85], [x * 1.1, h * 0.9, 0.5], S.BEVEL, m.trim, 'LOWER', [16, 0, 0]);
    m.glow(c, [0, y - h * 0.1, d + 0.22], [x * 0.7, 0.25, 0.25], S.BEVEL);
    m.block(c, [0, n - 0.02, -0.1], [x * 1.3, 0.25, d * 1.5], S.BEVEL, m.main, 'DECK');
    both((s, at) => {
      m.block(c, at(x * 0.98, y - h * 0.1, 0), [0.25, h * 1.5, d * 1.5], S.BEVEL, m.main, 'FLANK', [0, 0, s * -9]);
    });
  },

  /** A breastplate with a ridge, and a ring of steel round the throat. */
  cuirass(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.block(c, [0, y + h * 0.12, d * 0.55], [x * 1.75, h * 1.7, d * 1.25], S.BEVEL, m.main, 'CUIRASS', [-6, 0, 0]);
    m.blade(c, [0, n + 0.05, d * 0.9], [0, y - h - 0.55, d * 1.15], [0.45, 0.45], m.trim, 'RIDGE');
    m.block(c, [0, n + 0.02, 0.05], [1, 0.25, 1], S.FRUSTUM, m.main, 'GORGET');
    both((s, at) => {
      m.blade(c, at(x * 0.25, n - 0.15, -d * 0.2), at(x * 1.2, n + 0.15, -d * 0.2), [0.5, d * 1.4], m.main, 'YOKE');
      m.glow(c, at(x * 0.5, y + h * 0.35, d * 1.18), [0.25, 0.25, 0.25]);
    });
  },

  /** Lacquered boards laced one over the next. */
  laced(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    for (let i = 0; i < 4; i++) {
      m.block(c, [0, y + h * (0.62 - i * 0.55), d * (0.72 - i * 0.05)], [x * (1.85 - i * 0.17), h * 0.62, d * 0.9], S.BEVEL,
        i % 2 ? m.trim : m.main, 'BOARD', [-8, 0, 0]);
    }
    m.glow(c, [0, y + h * 0.65, d * 1.24], [0.25, 0.25, 0.25]);
    both((s, at) => {
      m.blade(c, at(x * 0.3, n - 0.3, d * 0.9), at(x * 0.55, n + 0.25, -d * 0.8), [0.5, 0.25], m.main, 'STRAP', [0, 1, 0]);
    });
  },

  /** Narrow, and narrower still in the middle. */
  slim(m) {
    const c = m.trunk(S.OCTA);
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.block(c, [0, y + 0.1, 0], [x * 1.1, h * 1.3, d * 1.2], S.BEVEL, m.dark, 'RIBCAGE');
    m.glow(c, [0, y + h * 0.2, d * 0.95], [0.25, 0.5, 0.25], S.OCTA, [-15, 0, 0]);
    both((s, at) => {
      m.blade(c, at(0.08, n, d * 0.35), at(x * 0.75, y - h * 0.6, d * 1.0), [0.5, 0.5], m.main, 'BREAST');
      m.blade(c, at(x * 0.95, n - 0.05, -0.05), at(x * 0.2, y - h * 1.7, 0.1), [0.25, 0.75], m.main, 'FLANK');
      m.blade(c, at(0.15, n - 0.1, 0.1), at(x * 1.0, n + 0.25, -0.3), [0.25, 0.5], m.trim, 'COLLAR');
    });
  },

  /** The front end of an aeroplane, glass and all. */
  jet(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.blade(c, [0, y + h * 0.1, d * 0.1], [0, y - h * 0.25, d + 1.25], [x * 0.95, h * 1.1], m.main, 'NOSE', [0, 1, 0]);
    m.blade(c, [0, y + h * 0.65, d * 0.35], [0, y + h * 0.05, d + 0.85], [0.5, 0.5], C.glow, 'CANOPY', [0, 1, 0]);
    both((s, at) => {
      m.block(c, at(x * 0.72, y - h * 0.05, d * 0.75), [x * 0.6, h * 1.1, d * 1.2], S.BEVEL, m.main, 'INTAKE', [0, s * -8, 0]);
      m.block(c, at(x * 0.74, y - h * 0.05, d * 1.32), [x * 0.42, h * 0.65, 0.25], S.BEVEL, m.dark, 'DUCT', [0, s * -8, 0]);
      m.blade(c, at(x * 0.3, n - 0.05, d * 0.4), at(x * 1.0, n + 0.3, -d * 0.9), [0.25, 0.5], m.trim, 'COLLAR');
    });
  },

  /** A furnace, left open so that it can be looked at. */
  ring(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    const r = Math.min(x, h) * 1.5;
    m.block(c, [0, y, d * 0.95], [r, 0.5, r], S.TORUS, m.trim, 'RING', [90, 0, 0]);
    m.glow(c, [0, y, d * 0.92], [r * 0.5, r * 0.5, 0.25], S.SPHERE);
    both((s, at) => {
      m.blade(c, at(x * 0.35, n + 0.05, d * 0.55), at(x * 1.05, y - h * 0.3, d * 0.9), [0.5, 0.5], m.main, 'BREAST');
      m.blade(c, at(x * 1.0, y - h * 0.1, d * 0.75), at(x * 0.25, y - h * 1.5, d * 0.7), [0.5, 0.25], m.main, 'RIB');
      m.block(c, at(x * 0.5, n - 0.02, -0.1), [x * 0.7, 0.25, d * 1.4], S.BEVEL, m.main, 'COLLAR', [0, 0, s * 14]);
    });
  },

  /** All shoulders, and a collar that stands up behind the head. */
  mantle(m) {
    const c = m.trunk();
    const [x, h, d] = m.half;
    const { cy: y } = m;
    const n = m.o.neck;
    m.block(c, [0, n - 0.2, -0.05], [x * 2.2, 0.5, d * 1.7], S.BEVEL, m.main, 'MANTLE');
    m.blade(c, [0, n - 0.05, d * 0.8], [0, y - h - 0.5, d * 0.95], [x * 0.95, 0.5], m.main, 'PLASTRON');
    m.glow(c, [0, y + h * 0.35, d * 1.22], [0.5, 0.25, 0.25]);
    both((s, at) => {
      m.blade(c, at(x * 0.95, n - 0.3, d * 0.8), at(x * 0.35, y - h * 0.9, d * 0.95), [0.5, 0.25], m.trim, 'LAPEL');
      m.blade(c, at(x * 0.35, n - 0.35, -d * 0.55), at(x * 0.7, n + 1.05, -d * 0.95), [0.5, 0.25], m.main, 'COLLAR');
    });
  },
};

// ============================================================
//  What hangs off the hips.
// ============================================================

const SKIRT = {
  /** Next to nothing: enough to say which way is the front. */
  none(m) { m.blade(m.pelvis, [0, m.o.pelvis[1] * 0.45, m.o.pelvis[2] * 0.42], [0, -1, m.o.pelvis[2] * 0.6], [0.7, 0.5], m.main, 'TASSET'); },
  /** One before, one behind and one each side. */
  tasset(m, long = 1) {
    const w = m.o.hip;
    m.blade(m.pelvis, [0, 0.5, 0.6], [0, -1.15 * long, 0.85], [0.75, 0.5], m.main, 'TASSET');
    m.blade(m.pelvis, [0, 0.4, -0.55], [0, -1.15 * long, -0.95], [0.75, 0.25], m.main, 'TAIL');
    both((s, at) => m.blade(m.pelvis, at(w + 0.12, 0.45, 0), at(w + 0.6, -1.25 * long, -0.08), [0.25, 0.75], m.main, 'SKIRT'));
  },
  /** Square ones: two in front with a stripe, and a box on each hip. */
  plates(m) {
    const w = m.o.hip;
    m.block(m.pelvis, [0, -0.15, 0.62], [0.5, 0.75, 0.25], S.BEVEL, m.trim, 'BUCKLE', [-8, 0, 0]);
    m.block(m.pelvis, [0, -0.25, -0.68], [1.25, 1, 0.25], S.BEVEL, m.main, 'TAIL', [14, 0, 0]);
    both((s, at) => {
      m.block(m.pelvis, at(0.5, -0.4, 0.66), [0.5, 1, 0.25], S.BEVEL, m.main, 'TASSET', [-14, 0, s * 6]);
      m.block(m.pelvis, at(w + 0.38, -0.25, 0), [0.25, 1, 1], S.BEVEL, m.main, 'SKIRT', [0, 0, s * 14]);
    });
  },
  /** Tails of a coat: they hang off joints, and are late for everything. */
  coat(m, long = 1) {
    const w = m.o.hip;
    m.blade(m.pelvis, [0, 0.5, 0.55], [0, -0.9, 0.8], [0.5, 0.25], m.trim, 'BUCKLE');
    both((s, at) => {
      const tail = m.vane(m.pelvis, at(0.3, 0.1, -0.5), at(0.5, -0.9, -0.85), 0.1, { axis: 'x', amp: 5, freq: 0.5, phase: s * 0.1 });
      m.blade(tail, at(0.28, 0.35, -0.45), at(0.75, -2.7 * long, -1.45), [0.75, 0.25], m.main, 'TAIL');
      m.blade(m.pelvis, at(w + 0.1, 0.5, 0.1), at(w + 0.75, -1.9 * long, -0.25), [0.25, 0.75], m.main, 'SKIRT');
    });
  },
  /** A knight's: hoops, one under another. */
  faulds(m) {
    m.block(m.pelvis, [0, 0.1, 0], [1.6, 0.5, 1.5], S.FRUSTUM, m.main, 'FAULD');
    m.block(m.pelvis, [0, -0.25, 0], [1.9, 0.5, 1.7], S.FRUSTUM, m.trim, 'FAULD');
    m.blade(m.pelvis, [0, 0.35, 0.75], [0, -1.6, 0.95], [0.75, 0.25], m.main, 'TABARD');
    both((s, at) => m.blade(m.pelvis, at(m.o.hip + 0.1, 0.1, 0.2), at(m.o.hip + 0.62, -1.35, 0.25), [0.5, 0.75], m.main, 'TASSET'));
  },
  /** Six boards all the way round. */
  boards(m) {
    const w = m.o.hip;
    both((s, at) => {
      m.block(m.pelvis, at(0.36, -0.45, 0.7), [0.65, 1.1, 0.25], S.BEVEL, m.main, 'KUSAZURI', [-14, 0, s * 4]);
      m.block(m.pelvis, at(w + 0.42, -0.4, 0), [0.25, 1.1, 0.9], S.BEVEL, m.trim, 'KUSAZURI', [0, 0, s * 18]);
      m.block(m.pelvis, at(0.36, -0.45, -0.68), [0.65, 1.1, 0.25], S.BEVEL, m.main, 'KUSAZURI', [14, 0, s * 4]);
    });
  },
  /** A bell with nothing under it but a flame. */
  bell(m) {
    m.block(m.pelvis, [0, -0.95, 0], [2.4, 1.4, 2.2], S.FRUSTUM, m.main, 'BELL');
    m.block(m.pelvis, [0, -1.68, 0], [2, 0.25, 1.8], S.CYLINDER, m.dark, 'RIM');
    both((s, at) => m.blade(m.pelvis, at(0.55, 0.3, 0.55), at(1.25, -1.9, 0.95), [0.5, 0.25], m.trim, 'GORE'));
  },
};

// ============================================================
//  Legs. The ball, the bones and where everything is are there already.
// ============================================================

/** A foot as long as it is asked for, and the heel behind it. */
const shoe = (m, j, [w, h, d], color = m.main, heel = m.dark) => {
  m.foot(j.foot, mid(j.sole, j.sole, 0, [0, 0, d * 0.28]), [w * j.g, h, d], color);
  if (heel !== null) m.blade(j.foot, mid(j.sole, j.sole, 0, [0, 0.3, 0]), mid(j.sole, j.sole, 0, [0, 0.28, -d * 0.6]), [0.25, 0.25], heel, 'HEEL');
};

const LEG = {
  /** The one in the picture: a dark thigh, a white shin, a coloured knee. */
  plain(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.05), mid(hip, knee, 0.95), [0.5 * g, 0.75 * g], S.HEX, m.dark, 'THIGH');
    m.blade(j.thigh, mid(hip, knee, 0, [0.05 * j.s, 0, 0.3]), mid(hip, knee, 1, [0, 0, 0.28]), [0.5 * g, 0.25], m.main, 'CUISSE');
    m.blade(j.shin, mid(knee, ankle, -0.3, [0, 0, 0.35]), mid(knee, ankle, 0.35, [0, 0, 0.35]), [0.5 * g, 0.5], m.trim, 'KNEE');
    m.span(j.shin, mid(knee, ankle, 0.05), mid(knee, ankle, 0.98), [0.5 * g, 0.75 * g], S.HEX, m.main, 'GREAVE');
    shoe(m, j, [0.5, 0.5, 1.25]);
  },
  /** Thin at the knee and wide over the foot. */
  flare(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.02), mid(hip, knee, 0.98), [0.5 * g, 0.5 * g], S.CAPSULE, m.dark, 'THIGH');
    m.blade(j.thigh, mid(hip, knee, -0.15, [0.08 * j.s, 0, 0.1]), mid(hip, knee, 0.95, [0, 0, 0.18]), [0.5 * g, 0.75 * g], m.main, 'CUISSE');
    m.span(j.shin, mid(ankle, knee, -0.18), mid(ankle, knee, 0.85), [1 * g, 1.15 * g], S.FRUSTUM, m.main, 'BELL');
    m.blade(j.shin, mid(knee, ankle, -0.3, [0, 0, 0.32]), mid(knee, ankle, 0.75, [0, 0, 0.5]), [0.5 * g, 0.25], m.trim, 'KNEE');
    shoe(m, j, [0.75, 0.25, 1.25], m.dark, null);
  },
  /** Points, all the way down. */
  blade(m, j) {
    const { hip, knee, ankle, sole, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.03), mid(hip, knee, 0.97), [0.5 * g, 0.5 * g], S.CAPSULE, m.dark, 'THIGH');
    m.blade(j.thigh, mid(hip, knee, 0, [0.1 * j.s, 0, 0.12]), mid(hip, knee, 1.02, [0.03 * j.s, 0, 0.22]), [0.25, 0.75 * g], m.main, 'CUISSE');
    m.blade(j.shin, mid(knee, ankle, -0.32, [0, 0, 0.3]), mid(knee, ankle, 0.4, [0, 0, 0.3]), [0.25, 0.5], m.trim, 'KNEE');
    m.blade(j.shin, mid(knee, ankle, -0.15, [0, 0, -0.08]), mid(knee, ankle, 1.12, [0, 0, 0]), [0.6 * g, 0.95 * g], m.main, 'GREAVE');
    m.foot(j.foot, mid(sole, sole, 0, [0, 0, 0.32]), [0.5 * g, 0.5, 1.4], m.main);
    m.blade(j.foot, mid(sole, sole, 0, [0, 0.75, -0.2]), mid(sole, sole, 0, [0, 0.12, -0.55]), [0.25, 0.25], m.trim, 'SPUR');
  },
  /** Folded the other way, on toes. */
  bird(m, j) {
    const { hip, knee, ankle, sole, g } = j;
    m.blade(j.thigh, mid(hip, knee, -0.25), mid(hip, knee, 1.2), [0.6 * g, 0.95 * g], m.main, 'THIGH');
    m.block(j.shin, knee, [0.5 * g, 0.5 * g, 0.5 * g], S.HEX, m.dark, 'HOCK', [0, 0, 90]);
    m.span(j.shin, mid(knee, ankle, 0), mid(knee, ankle, 1), [0.25 * g, 0.5 * g], S.HEX, m.dark, 'SHANK');
    m.blade(j.shin, mid(knee, ankle, -0.28, [0, 0, -0.05]), mid(knee, ankle, 0.7, [0, 0, 0.12]), [0.5 * g, 0.5 * g], m.trim, 'GREAVE');
    m.foot(j.foot, mid(sole, sole, 0, [0, 0, 0.45]), [0.75 * g, 0.5, 1.5], m.main);
    m.blade(j.foot, mid(sole, sole, 0, [0, 0.4, 0.05]), mid(sole, sole, 0, [0, 0.14, -0.75]), [0.25, 0.25], m.main, 'SPUR');
  },
  /** Boxes, and a big one to stand on. */
  block(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.02), mid(hip, knee, 0.92), [0.75 * g, 0.85 * g], S.BEVEL, m.dark, 'THIGH');
    m.block(j.thigh, mid(hip, knee, 0.42, [0.12 * j.s, 0, 0.3]), [0.6 * g, 0.9, 0.35], S.BEVEL, m.main, 'CUISSE');
    m.block(j.shin, mid(knee, ankle, 0.02, [0, 0, 0.36 * g]), [0.6 * g, 0.6, 0.4], S.BEVEL, m.trim, 'KNEE', [-10, 0, 0]);
    m.span(j.shin, mid(knee, ankle, 0.08), mid(knee, ankle, 1.05), [0.9 * g, 1.05 * g], S.BEVEL, m.main, 'GREAVE');
    shoe(m, j, [0.95, 0.5, 1.6], m.dark, null);
    m.block(j.foot, mid(j.sole, j.sole, 0, [0, 0.42, 0.2]), [0.8 * g, 0.35, 0.8], S.BEVEL, m.main, 'INSTEP', [18, 0, 0]);
  },
  /** With an engine in each calf. */
  jet(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.05), mid(hip, knee, 0.95), [0.5 * g, 0.6 * g], S.HEX, m.dark, 'THIGH');
    m.blade(j.thigh, mid(hip, knee, 0, [0.06 * j.s, 0, 0.25]), mid(hip, knee, 1, [0, 0, 0.25]), [0.5 * g, 0.25], m.main, 'CUISSE');
    m.blade(j.shin, mid(knee, ankle, -0.32, [0, 0, 0.3]), mid(knee, ankle, 1.1, [0, 0, 0.2]), [0.75 * g, 0.75 * g], m.main, 'GREAVE');
    m.span(j.shin, mid(knee, ankle, 0.05, [0.05 * j.s, 0, -0.35]), mid(knee, ankle, 0.72, [0.05 * j.s, 0, -0.5]), [0.5 * g, 0.5 * g], S.CYLINDER, m.dark, 'ENGINE');
    m.glow(j.shin, mid(knee, ankle, 0.76, [0.05 * j.s, 0, -0.51]), [0.25, 0.25, 0.25], S.SPHERE);
    m.blade(j.shin, mid(knee, ankle, 0.1, [0.3 * j.s, 0, -0.2]), mid(knee, ankle, 0.75, [0.5 * j.s, 0, -1]), [0.25, 0.5], m.trim, 'FIN');
    shoe(m, j, [0.5, 0.5, 1.4], m.main, null);
  },
  /** A knight's: a cop at the knee and a long pointed shoe. */
  knight(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.05), mid(hip, knee, 0.95), [0.5 * g, 0.5 * g], S.HEX, m.dark, 'THIGH');
    m.blade(j.thigh, mid(hip, knee, 0.05, [0.03 * j.s, 0, 0.22]), mid(hip, knee, 1.05, [0, 0, 0.3]), [0.65 * g, 0.5], m.main, 'CUISSE');
    m.block(j.shin, mid(knee, knee, 0, [0, 0.02, 0.3]), [0.75 * g, 0.6, 0.5], S.OCTA, m.trim, 'POLEYN');
    m.blade(j.shin, mid(knee, ankle, 0.02, [0, 0, 0.02]), mid(knee, ankle, 1.15, [0, 0, 0.05]), [0.8 * g, 0.95 * g], m.main, 'GREAVE');
    shoe(m, j, [0.5, 0.5, 1.75], m.main, null);
  },
  /** Drums. It is not going to fall over. */
  pillar(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(hip, knee, 0.02), mid(hip, knee, 0.95), [0.75 * g, 0.75 * g], S.CYLINDER, m.dark, 'THIGH');
    m.block(j.shin, mid(knee, knee, 0, [0, 0, 0.22]), [0.75 * g, 0.75 * g, 0.5 * g], S.SPHERE, m.trim, 'KNEE');
    m.span(j.shin, mid(ankle, knee, -0.12), mid(ankle, knee, 0.9), [1.1 * g, 1.1 * g], S.FRUSTUM, m.main, 'SHIN');
    m.block(j.shin, mid(ankle, knee, 0.05), [1.15 * g, 0.25, 1.15 * g], S.CYLINDER, m.trim, 'CUFF');
    m.block(j.foot, mid(j.sole, j.sole, 0, [0, 0.25, 0.22]), [1.1 * g, 0.5, 1.5 * g], S.BEVEL, m.dark, 'FOOT');
  },
  /** Cloth over nothing much, and a sandal. */
  wide(m, j) {
    const { hip, knee, ankle, g } = j;
    m.span(j.thigh, mid(knee, hip, -0.25), mid(knee, hip, 0.98), [1.05 * g, 1.1 * g], S.FRUSTUM, m.main, 'HAKAMA');
    m.span(j.shin, mid(knee, ankle, 0), mid(knee, ankle, 1), [0.5 * g, 0.5 * g], S.HEX, m.dark, 'SHIN');
    m.blade(j.shin, mid(knee, ankle, 0.08, [0, 0, 0.22]), mid(knee, ankle, 1.08, [0, 0, 0.18]), [0.6 * g, 0.4], m.trim, 'SUNEATE');
    shoe(m, j, [0.6, 0.35, 1.25], m.dark, null);
  },
};

// ============================================================
//  Shoulders.
// ============================================================

const CAP = {
  none() {},
  /** One big leaf, with an edge to it. */
  leaf(m, { ball, shoulder: p, s, g }) {
    m.blade(ball, mid(p, p, 0, [-0.2 * s, 1.05 * g, 0]), mid(p, p, 0, [0.62 * s * g, -0.75 * g, 0.05]), [0.75 * g, 1.3 * g], m.main, 'PAULDRON');
    m.blade(ball, mid(p, p, 0, [-0.05 * s, 0.7 * g, 0.5 * g]), mid(p, p, 0, [0.5 * s * g, 0.05, -1.1 * g]), [0.25, 0.5], m.trim, 'EDGE');
  },
  box(m, { ball, shoulder: p, s, g }) {
    m.block(ball, mid(p, p, 0, [0.22 * s * g, 0.25 * g, 0]), [0.85 * g, 0.95 * g, 1.3 * g], S.BEVEL, m.main, 'PAULDRON', [0, 0, s * -10]);
    m.block(ball, mid(p, p, 0, [0.36 * s * g, -0.12 * g, 0]), [0.75 * g, 0.25, 1.4 * g], S.BEVEL, m.trim, 'BAND', [0, 0, s * -10]);
  },
  round(m, { ball, shoulder: p, s, g }) {
    m.block(ball, mid(p, p, 0, [0.16 * s * g, 0.3 * g, 0]), [1.1 * g, 0.75 * g, 1.3 * g], S.DOME, m.main, 'PAULDRON', [0, 0, s * -28]);
    m.block(ball, mid(p, p, 0, [0.12 * s * g, 0, 0]), [1.15 * g, 0.25, 1.35 * g], S.CYLINDER, m.trim, 'RIM', [0, 0, s * -28]);
  },
  /** Swept up and out: it looks as if it is already going somewhere. */
  wing(m, { ball, shoulder: p, s, g }) {
    m.blade(ball, mid(p, p, 0, [-0.15 * s, -0.15, 0.3]), mid(p, p, 0, [1.25 * s * g, 1.05 * g, -0.75 * g]), [0.35, 1.1 * g], m.main, 'PAULDRON');
    m.blade(ball, mid(p, p, 0, [0.05 * s, -0.4, 0.2]), mid(p, p, 0, [1.05 * s * g, 0.35 * g, -0.6 * g]), [0.25, 0.75 * g], m.trim, 'EDGE');
  },
  /** Boards that hang over the arm. */
  sode(m, { ball, shoulder: p, s, g }) {
    for (let i = 0; i < 3; i++) {
      m.block(ball, mid(p, p, 0, [(0.3 + i * 0.12) * s * g, (0.42 - i * 0.42) * g, 0]), [0.3, 0.5 * g, (1.2 + i * 0.1) * g], S.BEVEL,
        i % 2 ? m.trim : m.main, 'SODE', [0, 0, s * 16]);
    }
  },
  spike(m, { ball, shoulder: p, s, g }) {
    m.block(ball, mid(p, p, 0, [0.14 * s * g, 0.18 * g, 0]), [1 * g, 1 * g, 1.2 * g], S.SPHERE, m.main, 'PAULDRON');
    for (const z of [0.32, -0.32]) {
      m.span(ball, mid(p, p, 0, [0.3 * s * g, 0.35 * g, z * g]), mid(p, p, 0, [0.95 * s * g, 1.05 * g, z * 1.7 * g]), [0.35 * g, 0.35 * g], S.CONE, m.trim, 'SPIKE');
    }
  },
  /** A shield on each side, down to the hand. */
  binder(m, { ball, shoulder: p, s, g }) {
    const q = m.vane(ball, mid(p, p, 0, [0.35 * s * g, 0.4 * g, 0]), mid(p, p, 0, [0.9 * s * g, 0.2 * g, 0]), 0.1, { axis: 'z', amp: 18, freq: 0, offsetGain: s, source: 'boost' });
    m.blade(q, mid(p, p, 0, [0.35 * s * g, 1.25 * g, 0]), mid(p, p, 0, [1.05 * s * g, -2 * g, -0.1]), [0.35, 1.5 * g], m.main, 'BINDER');
    m.blade(q, mid(p, p, 0, [0.6 * s * g, 0.75 * g, 0.12]), mid(p, p, 0, [1.12 * s * g, -1.3 * g, 0]), [0.25, 0.75 * g], m.trim, 'BOSS');
  },
  /** A box with something in it. */
  pod(m, { ball, shoulder: p, s, g }, gun = null) {
    const box = m.block(ball, mid(p, p, 0, [0.25 * s * g, 0.42 * g, 0.05]), [0.95 * g, 0.95 * g, 1.3 * g], S.BEVEL, m.main, 'POD');
    m.block(ball, mid(p, p, 0, [0.25 * s * g, 0.42 * g, 0.62 * g]), [0.75 * g, 0.75 * g, 0.25], S.BEVEL, m.dark, 'MUZZLES');
    if (gun) m.plate(box, 4, Array.isArray(gun) ? gun[s > 0 ? 0 : 1] : gun, 0.6);
  },
  /** Three, each over the one below. */
  tier(m, { ball, shoulder: p, s, g }) {
    for (let i = 0; i < 3; i++) {
      m.blade(ball, mid(p, p, 0, [(-0.25 + i * 0.05) * s, (0.62 - i * 0.32) * g, 0]), mid(p, p, 0, [(0.75 + i * 0.1) * s * g, (0.55 - i * 0.5) * g, 0]), [0.4, (1.4 - i * 0.12) * g],
        i % 2 ? m.trim : m.main, 'TIER');
    }
  },
  /** A bell with a jet in it, pointing where it is not going. */
  jet(m, { ball, shoulder: p, s, g }) {
    m.block(ball, mid(p, p, 0, [0.22 * s * g, 0.28 * g, 0.05]), [0.85 * g, 0.85 * g, 1.1 * g], S.BEVEL, m.main, 'PAULDRON', [-14, 0, 0]);
    m.span(ball, mid(p, p, 0, [0.35 * s * g, 0.35 * g, -1.05 * g]), mid(p, p, 0, [0.28 * s * g, 0.32 * g, -0.4 * g]), [0.65 * g, 0.65 * g], S.FRUSTUM, m.dark, 'NOZZLE', [0, 1, 0]);
    m.blade(ball, mid(p, p, 0, [0.55 * s * g, 0.35 * g, 0.75 * g]), mid(p, p, 0, [0.75 * s * g, 0.75 * g, -1.15 * g]), [0.25, 0.5], m.trim, 'EDGE');
  },
};

// ============================================================
//  Arms, from the shoulder down.
// ============================================================

const sleeve = (m, { upper, shoulder, elbow, g }, shape = S.HEX) => m.span(upper, mid(shoulder, elbow, 0.1), mid(shoulder, elbow, 1), [0.45 * g, 0.45 * g], shape, m.dark, 'UPPER ARM');
// What is in a hand hides it.
const palm = (m, j, u = 1.02) => { if (!j.holding) j.palm = m.block(j.fore, mid(j.elbow, j.hand, u, [0, 0, 0.02]), [0.35 * j.g, 0.4 * j.g, 0.4 * j.g], S.BEVEL, m.dark, 'HAND'); };

const ARM = {
  plain(m, j) {
    sleeve(m, j);
    m.span(j.fore, mid(j.elbow, j.hand, 0.02), mid(j.elbow, j.hand, 0.92), [0.5 * j.g, 0.7 * j.g], S.HEX, m.main, 'FOREARM');
    palm(m, j);
  },
  /** Narrow at the elbow, wide over the hand. */
  flare(m, j) {
    sleeve(m, j, S.CAPSULE);
    m.span(j.fore, mid(j.hand, j.elbow, 0.05), mid(j.hand, j.elbow, 1.05), [0.8 * j.g, 0.8 * j.g], S.FRUSTUM, m.main, 'CUFF');
    palm(m, j, 1.05);
  },
  blade(m, j) {
    sleeve(m, j, S.CAPSULE);
    m.blade(j.fore, mid(j.elbow, j.hand, -0.35, [0.05 * j.s, 0, -0.1]), mid(j.elbow, j.hand, 1.02, [0.03 * j.s, 0, 0]), [0.5 * j.g, 0.8 * j.g], m.main, 'GAUNTLET');
    palm(m, j);
  },
  block(m, j) {
    sleeve(m, j);
    m.span(j.fore, mid(j.elbow, j.hand, -0.05), mid(j.elbow, j.hand, 0.92), [0.75 * j.g, 0.9 * j.g], S.BEVEL, m.main, 'FOREARM');
    m.span(j.fore, mid(j.elbow, j.hand, 0.05, [0.32 * j.s * j.g, 0, 0]), mid(j.elbow, j.hand, 0.75, [0.36 * j.s * j.g, 0, 0]), [0.25, 0.5 * j.g], S.BEVEL, m.trim, 'GUARD');
    palm(m, j);
  },
  slim(m, j) {
    sleeve(m, j, S.CAPSULE);
    m.span(j.fore, mid(j.elbow, j.hand, 0), mid(j.elbow, j.hand, 0.95), [0.35 * j.g, 0.4 * j.g], S.CAPSULE, m.dark, 'FOREARM');
    m.blade(j.fore, mid(j.elbow, j.hand, -0.25, [0.12 * j.s, 0, 0]), mid(j.elbow, j.hand, 0.95, [0.1 * j.s, 0, 0]), [0.25, 0.6 * j.g], m.main, 'BRACER');
    palm(m, j);
  },
};

// Heads, backs and what goes in a hand are in a file of their own, and come
// here by being put on these: the two would otherwise be one very long one.
export const HEAD = {};
export const BACK = {};

/** The plates nearly all of them have: something to push with. */
export const pushes = (m, size = 0.8, type = EQUIP.BOOST) => m.plate(m.pack, 5, type, size);
