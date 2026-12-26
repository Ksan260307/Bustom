import { both, C } from './Frame.js';
import { SHAPE as S } from './Shapes.js';
import { EQUIP } from './constants.js';
import {
  BACK, HEAD, mid, pushes,
} from './Figure.js';

// ============================================================
//  Heads, backs, and what goes in a hand.
//
//  The three things a machine is told apart by once the light is behind it.
//  See Figure.js, which knows where to put them.
// ============================================================

// ---- heads. `p` is a place over the neck, `d` a size, both by the size of
//      the head: a drone is a third head and a siege frame a tenth.

const skullOf = (m, p, d, shape = S.BEVEL, color = m.main, size = [0.5, 0.5, 0.5], at = [0, 0.36, 0.02]) => (
  m.block(m.nape, p(...at), d(...size), shape, color, 'HEAD'));
const eyes = (m, h, p, d, at = [0, 0.36, 0.3], size = [0.5, 0.25, 0.25], shape = S.OCTA) => m.block(h, p(...at), d(...size), shape, C.glow, 'EYES');

Object.assign(HEAD, {
  /** The one with the V on its brow. */
  crest(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [0.55, 0.6, 0.6]);
    m.block(h, p(0, 0.3, 0.24), d(0.35, 0.4, 0.3), S.BEVEL, m.dark, 'FACE');
    eyes(m, h, p, d, [0, 0.4, 0.34], [0.4, 0.25, 0.25]);
    m.blade(h, p(0, 0.3, 0.42), p(0, -0.05, 0.36), d(0.25, 0.25), m.trim, 'CHIN');
    both((s) => m.blade(h, p(s * 0.02, 0.55, 0.36), p(s * 0.72, 1.12, 0.05), d(0.25, 0.25), m.trim, 'FIN'));
    m.blade(h, p(0, 0.72, 0.35), p(0, 0.7, -0.45), d(0.25, 0.3), m.main, 'COMB', [0, 1, 0]);
  },
  /** One eye in a slot, under a bowl. */
  mono(m, p, d, horn = false) {
    const h = skullOf(m, p, d, S.HEX, m.dark, [0.6, 0.35, 0.6], [0, 0.32, 0.02]);
    m.block(h, p(0, 0.58, 0), d(0.8, 0.45, 0.8), S.DOME, m.main, 'BOWL');
    m.block(h, p(0, 0.34, 0.27), d(0.25, 0.25, 0.25), S.SPHERE, C.glow, 'EYE');
    m.block(h, p(0, 0.08, 0.18), d(0.6, 0.3, 0.6), S.BEVEL, m.main, 'JAW');
    if (horn) m.blade(h, p(0, 0.6, 0.35), p(0, 1.35, 0.1), d(0.25, 0.3), m.trim, 'HORN');
  },
  visor(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [0.55, 0.55, 0.7]);
    eyes(m, h, p, d, [0, 0.4, 0.28], [0.55, 0.25, 0.25], S.BEVEL);
    m.blade(h, p(0, 0.6, 0.62), p(0, 0.72, -0.55), d(0.7, 0.25), m.main, 'PEAK', [0, 1, 0]);
    both((s) => m.blade(h, p(s * 0.3, 0.3, 0.05), p(s * 0.36, 1.0, -0.5), d(0.25, 0.25), m.trim, 'AERIAL'));
  },
  /** Bars, a crown and a feather. */
  helm(m, p, d) {
    const h = skullOf(m, p, d, S.CYLINDER, m.main, [0.6, 0.65, 0.6]);
    m.block(h, p(0, 0.7, 0.02), d(0.65, 0.3, 0.65), S.DOME, m.main, 'CROWN');
    eyes(m, h, p, d, [0, 0.42, 0.24], [0.55, 0.25, 0.25], S.BEVEL);
    m.blade(h, p(0, 0.82, 0.3), p(0, -0.05, 0.42), d(0.4, 0.3), m.trim, 'VISOR');
    const q = m.vane(h, p(0, 0.75, -0.1), p(0, 1.0, -0.6), 0.07, { axis: 'x', amp: 6, freq: 0.8 });
    m.blade(q, p(0, 0.65, 0.05), p(0, 1.35, -0.95), d(0.25, 0.5), m.trim, 'PLUME');
  },
  /** A bowl, a crescent, and the boards that hang from behind it. */
  kabuto(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.dark, [0.5, 0.5, 0.5]);
    m.block(h, p(0, 0.66, 0), d(0.8, 0.45, 0.8), S.DOME, m.main, 'BOWL');
    eyes(m, h, p, d, [0, 0.4, 0.26], [0.4, 0.25, 0.25]);
    both((s) => {
      m.blade(h, p(s * 0.05, 0.6, 0.38), p(s * 0.5, 1.5, 0.3), d(0.25, 0.25), m.trim, 'KUWAGATA');
      m.span(h, p(s * 0.34, 0.55, -0.12), p(s * 0.62, 0.05, -0.18), d(0.25, 0.7), S.BEVEL, m.main, 'SHIKORO');
    });
  },
  /** A long face and two tall ears. */
  jackal(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.dark, [0.45, 0.45, 0.55]);
    m.blade(h, p(0, 0.62, -0.2), p(0, 0.16, 0.82), d(0.5, 0.45), m.main, 'MASK', [0, 1, 0]);
    both((s) => {
      m.block(h, p(s * 0.15, 0.4, 0.34), d(0.25, 0.25, 0.3), S.OCTA, C.glow, 'EYE');
      m.blade(h, p(s * 0.14, 0.4, -0.02), p(s * 0.3, 1.5, -0.35), d(0.25, 0.35), m.main, 'EAR');
    });
  },
  /** A beak, and a crest laid back. */
  hawk(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [0.5, 0.5, 0.65]);
    m.blade(h, p(0, 0.45, 0), p(0, 0.2, 0.85), d(0.4, 0.35), m.trim, 'BEAK', [0, 1, 0]);
    eyes(m, h, p, d, [0, 0.44, 0.28], [0.5, 0.25, 0.25]);
    m.blade(h, p(0, 0.5, 0.35), p(0, 1.2, -0.95), d(0.25, 0.4), m.main, 'CREST');
    both((s) => m.blade(h, p(s * 0.2, 0.42, 0.15), p(s * 0.4, 0.85, -0.85), d(0.25, 0.3), m.trim, 'CREST'));
  },
  /** A box, two goggles, and a stick to listen with. */
  goggle(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [0.7, 0.55, 0.65]);
    both((s) => m.block(h, p(s * 0.18, 0.4, 0.32), d(0.3, 0.3, 0.3), S.CYLINDER, C.glow, 'GOGGLE', [90, 0, 0]));
    m.block(h, p(0, 0.68, -0.02), d(0.75, 0.25, 0.75), S.BEVEL, m.dark, 'LID');
    m.block(h, p(0.42, 0.42, -0.08), d(0.25, 0.4, 0.4), S.BEVEL, m.trim, 'RADIO');
    m.span(h, p(0.42, 0.5, -0.12), p(0.46, 1.5, -0.4), d(0.25, 0.25), S.CONE, m.dark, 'AERIAL');
  },
  crown(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.dark, [0.5, 0.6, 0.55]);
    m.blade(h, p(0, 0.78, 0.18), p(0, -0.12, 0.42), d(0.55, 0.4), m.main, 'MASK');
    eyes(m, h, p, d, [0, 0.4, 0.36], [0.45, 0.25, 0.25]);
    m.blade(h, p(0, 0.5, 0.3), p(0, 1.45, 0.15), d(0.3, 0.25), m.trim, 'POINT');
    both((s) => m.blade(h, p(s * 0.2, 0.5, 0.15), p(s * 0.62, 1.25, -0.05), d(0.3, 0.25), m.trim, 'POINT'));
  },
  /** Somewhere in there, two lights. */
  hood(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, C.black, [0.45, 0.5, 0.45]);
    eyes(m, h, p, d, [0, 0.36, 0.24], [0.4, 0.25, 0.25]);
    m.blade(h, p(0, 0.75, 0.5), p(0, 0.4, -0.95), d(0.7, 0.45), m.main, 'HOOD', [0, 1, 0]);
    both((s) => m.blade(h, p(s * 0.16, 0.85, 0.12), p(s * 0.5, -0.25, 0.1), d(0.3, 0.65), m.main, 'COWL'));
  },
  oni(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [0.65, 0.6, 0.6]);
    eyes(m, h, p, d, [0, 0.42, 0.28], [0.5, 0.25, 0.25]);
    m.block(h, p(0, 0.12, 0.2), d(0.6, 0.3, 0.45), S.BEVEL, m.dark, 'JAW');
    both((s) => {
      m.blade(h, p(s * 0.1, 0.5, 0.2), p(s * 0.45, 1.2, 0.35), d(0.3, 0.3), m.trim, 'HORN');
      m.blade(h, p(s * 0.18, -0.02, 0.42), p(s * 0.2, 0.4, 0.45), d(0.25, 0.25), C.white, 'TUSK');
    });
  },
  /** No neck to speak of, and one long window. */
  bunker(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [1, 0.5, 0.85], [0, 0.18, 0.05]);
    m.block(h, p(0, 0.2, 0.36), d(0.75, 0.25, 0.25), S.BEVEL, C.glow, 'WINDOW');
    m.block(h, p(0, 0.44, -0.08), d(0.65, 0.25, 0.6), S.BEVEL, m.trim, 'HATCH');
  },
  /** Lenses, and nothing that looks like a face. */
  lens(m, p, d) {
    const h = skullOf(m, p, d, S.HEX, m.dark, [0.6, 0.6, 0.5]);
    m.block(h, p(0.06, 0.4, 0.3), d(0.4, 0.35, 0.4), S.CYLINDER, C.glow, 'LENS', [90, 0, 0]);
    m.block(h, p(-0.24, 0.58, 0.24), d(0.25, 0.25, 0.25), S.CYLINDER, C.glow, 'LENS', [90, 0, 0]);
    m.blade(h, p(0, 0.72, 0.55), p(0, 0.62, -0.6), d(0.65, 0.3), m.main, 'HOOD', [0, 1, 0]);
    m.blade(h, p(0.32, 0.35, 0.1), p(0.42, 1.25, -0.25), d(0.25, 0.3), m.trim, 'AERIAL');
  },
  /** Smooth, with one tall fin from front to back. */
  fin(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.dark, [0.45, 0.5, 0.5]);
    m.blade(h, p(0, 0.72, 0.05), p(0, 0.02, 0.5), d(0.6, 0.55), m.main, 'MASK');
    eyes(m, h, p, d, [0, 0.4, 0.32], [0.55, 0.25, 0.25]);
    m.blade(h, p(0, 0.35, 0.3), p(0, 1.25, -0.75), d(0.25, 0.7), m.trim, 'FIN');
  },
  /** Curls, one each side, like a ram's. */
  ram(m, p, d) {
    const h = skullOf(m, p, d, S.BEVEL, m.main, [0.6, 0.6, 0.65]);
    m.blade(h, p(0, 0.72, 0.28), p(0, 0.02, 0.45), d(0.5, 0.35), m.dark, 'FACE');
    eyes(m, h, p, d, [0, 0.42, 0.36], [0.4, 0.25, 0.25]);
    both((s) => {
      m.blade(h, p(s * 0.18, 0.6, 0.1), p(s * 0.72, 0.68, -0.5), d(0.35, 0.35), m.trim, 'HORN');
      m.blade(h, p(s * 0.66, 0.78, -0.42), p(s * 0.72, 0, 0.12), d(0.3, 0.3), m.trim, 'HORN');
    });
  },
  /** A lamp on a pole, more or less. */
  dome(m, p, d) {
    const h = skullOf(m, p, d, S.CYLINDER, m.dark, [0.6, 0.35, 0.6], [0, 0.22, 0]);
    m.block(h, p(0, 0.5, 0), d(0.65, 0.45, 0.65), S.DOME, C.glow, 'LAMP');
    m.block(h, p(0, 0.3, 0.02), d(0.8, 0.25, 0.8), S.CYLINDER, m.main, 'BRIM');
    m.blade(h, p(0, 0.4, -0.3), p(0, 1.15, -0.15), d(0.25, 0.3), m.trim, 'COMB');
  },
});

// ---- backs. The pack is on already: `m.pack`, at `m.packAt`.

const nozzle = (m, host, from, to, wide) => m.span(host, to, from, [wide, wide], S.FRUSTUM, m.dark, 'NOZZLE');

Object.assign(BACK, {
  /** The pack, and that is all. */
  plain(m, push) { pushes(m, 0.8, push); },
  /** A pair of bottles pointing down and back. */
  twin(m, push) {
    const [, y, z] = m.packAt;
    pushes(m, 0.7, push);
    both((s, at) => {
      const b = m.span(m.pack, at(0.55, y + 0.85, z - 0.1), at(0.75, y - 0.55, z - 0.55), [0.55, 0.55], S.CAPSULE, m.main, 'BOTTLE');
      nozzle(m, b, at(0.73, y - 0.4, z - 0.5), at(0.82, y - 1.0, z - 0.7), 0.6);
      m.blade(b, at(0.7, y + 0.9, z - 0.2), at(1.15, y - 0.3, z - 1.0), [0.25, 0.5], m.trim, 'FIN');
    });
  },
  /** An aeroplane's, and they fold back when it goes. */
  delta(m, push, { span = 2.4, rise = 0.55 } = {}) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    both((s, at) => {
      const q = m.vane(m.pack, at(0.4, y + 0.35, z - 0.1), at(1.4, y + 0.6, z - 0.5), 0.1, { axis: 'y', amp: 24, freq: 0, offsetGain: -s, source: 'boost' }, 40);
      m.blade(q, at(0.3, y + 0.3, z), at(0.4 + span, y + 0.35 + rise, z - 1.1), [0.25, 1.3], m.main, 'WING');
      m.blade(q, at(0.6, y + 0.35, z - 0.45), at(0.2 + span, y + 0.25 + rise, z - 1.5), [0.25, 0.5], m.trim, 'FLAP');
    });
  },
  /** Four long ones, in a cross. */
  cross(m, push, { long = 2.6 } = {}) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    both((s, at) => {
      for (const [k, u] of [[1, 0.95], [-1, 0.75]]) {
        const q = m.vane(m.pack, at(0.35, y + 0.2 * k, z - 0.15), at(1, y + 0.8 * k, z - 0.5), 0.1, { axis: 'z', amp: 16, freq: 0, offsetGain: k * s, source: 'boost' });
        m.blade(q, at(0.25, y + 0.1 * k, z - 0.1), at(0.35 + long * 0.62 * u, y + long * 0.8 * u * k, z - 1.0), [0.25, 0.75], k > 0 ? m.main : m.trim, 'BINDER');
      }
    });
  },
  /** One over each shoulder. `guns` is what is in them. */
  cannons(m, push, { guns = [], long = 2.4, thick = 0.5, rise = 0.95 } = {}) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    both((s, at, i) => {
      const x = m.half[0] * 0.72;
      const base = m.block(m.pack, at(x, y + rise * 0.75, z + 0.05), [0.5, 0.75, 0.9], S.BEVEL, m.main, 'BREECH');
      const tube = m.span(base, at(x, y + rise, z - 0.35), at(x, y + rise + 0.12, z - 0.35 + long), [thick, thick], S.HEX, m.steel, 'BARREL', [0, 1, 0]);
      m.block(tube, at(x, y + rise + 0.12, z - 0.4 + long), [thick + 0.2, 0.3, thick + 0.2], S.CYLINDER, m.trim, 'MUZZLE', [90, 0, 0]);
      if (guns[i]) m.plate(tube, 2, guns[i], 0.5);
    });
  },
  /** Only the one, and a dish on the other side to keep it company. */
  gun(m, push, { gun = null, long = 3, side = 1 } = {}) {
    const [, y, z] = m.packAt;
    const x = m.half[0] * 0.75 * side;
    pushes(m, 0.8, push);
    const base = m.block(m.pack, [x, y + 0.7, z], [0.75, 0.9, 1], S.BEVEL, m.main, 'BREECH');
    const tube = m.span(base, [x, y + 1.05, z - 0.6], [x, y + 1.2, z - 0.6 + long], [0.6, 0.6], S.HEX, m.steel, 'BARREL', [0, 1, 0]);
    m.block(tube, [x, y + 1.2, z - 0.7 + long], [0.8, 0.4, 0.8], S.CYLINDER, m.trim, 'MUZZLE', [90, 0, 0]);
    if (gun) m.plate(tube, 2, gun, 0.6);
    m.span(m.pack, [-x, y + 0.2, z - 0.1], [-x * 1.1, y + 1.4, z - 0.3], [0.3, 0.3], S.HEX, m.dark, 'MAST');
    m.block(m.pack, [-x * 1.1, y + 1.5, z - 0.1], [0.9, 0.3, 0.9], S.DISH, m.main, 'RADAR', [70, 0, 0]);
  },
  /** Bottles of whatever it is that it throws. */
  tanks(m, push) {
    const [, y, z] = m.packAt;
    pushes(m, 0.7, push);
    both((s, at) => {
      const b = m.span(m.pack, at(0.45, y - 0.75, z - 0.35), at(0.45, y + 0.95, z - 0.35), [0.75, 0.75], S.CAPSULE, m.trim, 'TANK');
      m.block(b, at(0.45, y + 0.15, z - 0.35), [0.85, 0.25, 0.85], S.CYLINDER, m.dark, 'BAND');
      m.span(m.pack, at(0.45, y + 0.8, z - 0.3), at(0.95, y + 1.05, z + 0.35), [0.25, 0.25], S.CAPSULE, m.steel, 'PIPE');
    });
  },
  /** A fan of blades that opens when it goes. */
  fan(m, push, { n = 3, long = 2.4, wide = 0.7 } = {}) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    both((s, at) => {
      for (let i = 0; i < n; i++) {
        const a = (28 + i * (96 / n)) * (Math.PI / 180);
        const r = (k) => at(0.25 + Math.sin(a) * k, y + 0.25 - i * 0.18 + Math.cos(a) * k, z - 0.15 - k * 0.36);
        const q = m.vane(m.pack, r(0.05), r(1), 0.09, { axis: 'z', amp: 20 - i * 4, freq: 0, offsetGain: -s, source: 'boost' });
        m.blade(q, r(0), r(long - i * 0.25), [0.25, wide], i % 2 ? m.trim : m.main, 'FEATHER');
      }
    });
  },
  /** Cloth, in three, each late for the one before it. */
  cape(m, push, { long = 1 } = {}) {
    const [x, , d] = m.half;
    const n = m.o.neck;
    pushes(m, 0.6, push);
    both((s, at) => {
      const q = m.vane(m.chest, at(x * 0.5, n - 0.2, -d - 0.05), at(x * 0.6, n - 1.2, -d - 0.45), 0.1, { axis: 'x', amp: 4, freq: 0.5, phase: s * 0.1 });
      m.blade(q, at(x * 0.35, n + 0.1, -d - 0.05), at(x * 0.95, n - 3.6 * long, -d - 1.2), [1, 0.25], m.trim, 'CAPE');
      const w = m.vane(q, at(x * 0.7, n - 2 * long, -d - 0.75), at(x * 0.8, n - 3 * long, -d - 1.1), 0.08, { axis: 'x', amp: 6, freq: 0.5, phase: 0.2 + s * 0.1 });
      m.blade(w, at(x * 0.6, n - 1.4 * long, -d - 0.6), at(x * 1.05, n - 4.9 * long, -d - 1.75), [0.85, 0.25], m.trim, 'CAPE');
    });
  },
  /** The same in one width, for something too big to have the wind in it. */
  robe(m, push, { long = 1, stiff = false } = {}) {
    const [x, , d] = m.half;
    const n = m.o.neck;
    pushes(m, 0.7, push);
    const p = [[n - 0.05, 0.1], [n - 2.1 * long, 0.65], [n - 4.3 * long, 1.35]].map(([y, z]) => [0, y, -d - z]);
    const q = m.vane(m.chest, p[0], p[1], 0.1, { axis: 'x', amp: 4, freq: 0.45 });
    m.span(q, p[0], p[1], [x * 1.7, 0.25], S.BEVEL, m.trim, 'CAPE');
    const w = stiff ? q : m.vane(q, p[1], p[2], 0.1, { axis: 'x', amp: 6, freq: 0.45, phase: 0.2 });
    m.blade(w, mid(p[1], p[0], 0.5), p[2], [x * 1.85, 0.25], m.trim, 'CAPE');
  },
  /** Something that goes round. */
  radome(m, push) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    m.span(m.pack, [0, y + 0.2, z - 0.2], [0, y + 1.9, z - 0.3], [0.35, 0.35], S.HEX, m.dark, 'MAST');
    const q = m.vane(m.pack, [0, y + 1.9, z - 0.3], [0, y + 2.9, z - 0.3], 0.1, { axis: 'y', wave: 'saw', amp: 0, freq: 0.25, source: 'time', bounded: false });
    m.block(q, [0, y + 2.1, z - 0.3], [2.8, 0.4, 2.8], S.CYLINDER, m.main, 'RADOME');
    m.block(q, [0, y + 2.1, z - 0.3], [3, 0.25, 0.5], S.BEVEL, m.trim, 'STRIPE');
  },
  /** A pole and what is written on it. */
  banner(m, push) {
    const [, y, z] = m.packAt;
    pushes(m, 0.7, push);
    m.span(m.pack, [0.3, y - 0.2, z - 0.25], [0.3, y + 4, z - 0.45], [0.25, 0.25], S.HEX, m.dark, 'POLE');
    m.span(m.pack, [0.25, y + 3.85, z - 0.45], [-0.95, y + 3.85, z - 0.45], [0.25, 0.25], S.HEX, m.dark, 'YARD');
    const q = m.vane(m.pack, [0.2, y + 2.9, z - 0.45], [-0.8, y + 2.9, z - 0.6], 0.08, { axis: 'y', amp: 7, freq: 0.6 });
    m.block(q, [-0.35, y + 2.75, z - 0.5], [1, 2, 0.25], S.BOX, m.main, 'BANNER');
    m.block(q, [-0.35, y + 3, z - 0.48], [0.6, 0.6, 0.35], S.SPHERE, m.trim, 'CREST');
  },
  /** Boxes of them, facing up and forward. */
  racks(m, push, { guns = [] } = {}) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    both((s, at, i) => {
      const x = m.half[0] * 0.85;
      const box = m.block(m.pack, at(x, y + 1.05, z + 0.05), [1.1, 1, 1.25], S.BEVEL, m.main, 'RACK', [-16, 0, 0]);
      m.block(box, at(x, y + 1.22, z + 0.62), [0.85, 0.75, 0.25], S.BEVEL, m.dark, 'TUBES', [-16, 0, 0]);
      m.block(box, at(x, y + 1.6, z - 0.1), [1.15, 0.25, 0.5], S.BEVEL, m.trim, 'BAND', [-16, 0, 0]);
      if (guns[i]) m.plate(box, 4, guns[i], 0.7);
    });
  },
  /** Two sheaths, crossed. */
  sheaths(m, push) {
    const [, y, z] = m.packAt;
    pushes(m, 0.7, push);
    both((s, at) => {
      const b = m.span(m.pack, at(0.95, y + 1.35, z - 0.3 - s * 0.1), at(-0.9, y - 1.4, z - 0.45 - s * 0.1), [0.25, 0.4], S.CAPSULE, m.trim, 'SHEATH');
      m.span(b, at(1.0, y + 1.42, z - 0.3 - s * 0.1), at(1.35, y + 1.95, z - 0.27 - s * 0.1), [0.25, 0.25], S.HEX, m.dark, 'HILT');
    });
  },
  /** A wheel of light, or of gold, standing behind it. */
  halo(m, push, { wide = 3 } = {}) {
    const [, y, z] = m.packAt;
    pushes(m, 0.8, push);
    const q = m.vane(m.pack, [0, y + 1, z - 0.35], [0, y + 1, z - 1.35], 0.1, { axis: 'y', wave: 'saw', amp: 0, freq: 0.12, source: 'time', bounded: false });
    m.block(q, [0, y + 1, z - 0.55], [wide, 0.35, wide], S.TORUS, m.trim, 'HALO', [90, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const [x, h] = [Math.sin(a), Math.cos(a)];
      m.blade(q, [x * wide * 0.4, y + 1 + h * wide * 0.4, z - 0.55], [x * wide * 0.72, y + 1 + h * wide * 0.72, z - 0.55], [0.35, 0.25], i % 2 ? m.trim : m.main, 'RAY');
    }
  },
});

// ============================================================
//  What goes in a hand.
//
//  Along the arm, because raising the arm at something is what aims it. It
//  hangs off the forearm and not the hand, so there is a joint less between
//  the two and nothing for a wrist to do.
// ============================================================

/** Places down the arm from the hand, `z` in front of it: what a gun is laid out in. */
const grip = (j, lean = 0) => {
  const d = j.hand.map((v, i) => v - j.elbow[i]);
  const l = Math.hypot(...d);
  const way = d.map((v) => v / l);
  // Leaning forward, so that a long one does not end up in the floor.
  const [c, s] = [Math.cos(lean), Math.sin(lean)];
  const [y, z] = [way[1] * c + way[2] * s, way[2] * c - way[1] * s];
  return (u, z0 = 0, x0 = 0) => [j.hand[0] + way[0] * u + x0 * j.s, j.hand[1] + y * u, j.hand[2] + z * u + z0];
};

export const HOLD = {
  /** Something with a magazine in it. */
  rifle: (gun, { long = 1.7, wide = 0.25 } = {}) => (m, j) => {
    const p = grip(j, 0.12);
    const g = m.span(j.fore, p(-0.75, 0.32), p(long * 0.45, 0.32), [0.35 * j.g, 0.55 * j.g], S.BEVEL, m.dark, 'GUN');
    const b = m.span(g, p(long * 0.4, 0.36), p(long, 0.36), [wide, wide], S.HEX, m.steel, 'BARREL');
    m.block(g, p(-0.05, 0.68), [0.25, 0.3, 0.6], S.BEVEL, m.trim, 'MAGAZINE');
    m.plate(b, 2, gun, 0.4);
  },
  /** As long as it is tall, with a glass on it. */
  long: (gun, { long = 2.7 } = {}) => (m, j) => {
    const p = grip(j, 0.3);
    const g = m.span(j.fore, p(-1.4, 0.2), p(0.6, 0.3), [0.4 * j.g, 0.55 * j.g], S.BEVEL, m.main, 'STOCK');
    const b = m.span(g, p(0.4, 0.3), p(long, 0.3), [0.25, 0.25], S.HEX, m.steel, 'BARREL');
    m.block(b, p(long - 0.1, 0.3), [0.4, 0.3, 0.4], S.BEVEL, m.trim, 'BRAKE');
    m.span(g, p(-0.6, 0.02), p(0.2, 0.02), [0.25, 0.25], S.CYLINDER, C.glow, 'SCOPE');
    m.plate(b, 2, gun, 0.45);
  },
  /** Barrels, and they go round. */
  gatling: (gun) => (m, j) => {
    const p = grip(j, 0.1);
    const g = m.span(j.fore, p(-0.7, 0.3), p(0.35, 0.3), [0.7 * j.g, 0.75 * j.g], S.CYLINDER, m.trim, 'DRUM');
    const q = m.vane(g, p(0.3, 0.3), p(1.3, 0.3), 0.1, { axis: 'y', wave: 'saw', amp: 0, freq: 3, source: 'recoil', bounded: false });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const o = [Math.cos(a) * 0.17, Math.sin(a) * 0.17];
      const [from, to] = [p(0.25, 0.3 + o[1], o[0]), p(1.5, 0.3 + o[1], o[0])];
      m.span(q, from, to, [0.25, 0.25], S.CYLINDER, m.steel, 'BARREL');
    }
    m.plate(g, 2, gun, 0.5);
  },
  /** Two wide ones, side by side. */
  shotgun: (gun) => (m, j) => {
    const p = grip(j, 0.1);
    const g = m.span(j.fore, p(-0.65, 0.3), p(0.4, 0.32), [0.55 * j.g, 0.5 * j.g], S.BEVEL, m.trim, 'BREECH');
    for (const x of [0.17, -0.17]) m.span(g, p(0.3, 0.34, x), p(1.35, 0.34, x), [0.35, 0.35], S.HEX, m.steel, 'BARREL');
    m.plate(g, 2, gun, 0.5);
  },
  /** A drainpipe with a grudge. */
  bazooka: (gun, { long = 1.6, thick = 0.65 } = {}) => (m, j) => {
    const p = grip(j, 0.15);
    const g = m.span(j.fore, p(-1.5, 0.35), p(long, 0.35), [thick * j.g, thick * j.g], S.CYLINDER, m.main, 'TUBE');
    m.span(g, p(long + 0.25, 0.35), p(long - 0.35, 0.35), [thick * j.g * 1.4, thick * j.g * 1.4], S.FRUSTUM, m.trim, 'BELL');
    m.block(g, p(-0.6, 0.75), [0.3, 0.6, 0.5], S.BEVEL, m.dark, 'SIGHT');
    m.plate(g, 2, gun, 0.6);
  },
  pistol: (gun) => (m, j) => {
    const p = grip(j, 0.15);
    const g = m.span(j.fore, p(-0.25, 0.3), p(0.95, 0.34), [0.3 * j.g, 0.45 * j.g], S.BEVEL, m.steel, 'PISTOL');
    m.blade(g, p(-0.4, 0.55), p(0.8, 0.6), [0.25, 0.25], m.trim, 'SLIDE');
    m.plate(g, 2, gun, 0.4);
  },
  /** Straight, both edges, and a bar across it. */
  sword: (gun, { long = 3, wide = 0.6 } = {}) => (m, j) => {
    const p = grip(j, 0.5);
    const e = m.blade(j.fore, p(0.05, 0.05), p(long, 0.05), [0.25, wide], C.white, 'EDGE');
    m.blade(j.fore, p(0.15, -0.5), p(0.15, 0.6), [0.3, 0.3], m.trim, 'GUARD', [0, 1, 0]);
    m.plate(e, 4, gun, 0.45);
  },
  /** One edge, and a curve in it. */
  katana: (gun, { long = 3.1 } = {}) => (m, j) => {
    const p = grip(j, 0.5);
    const e = m.blade(j.fore, p(-0.25, 0.02), p(long * 0.68, 0.0), [0.25, 0.4], C.white, 'BLADE');
    m.blade(e, p(long * 0.3, 0.02), p(long, 0.24), [0.25, 0.3], C.white, 'POINT');
    m.block(j.fore, p(0.12, 0.02), [0.6, 0.25, 0.6], S.CYLINDER, m.trim, 'TSUBA', [35, 0, 0]);
    m.plate(e, 4, gun, 0.4);
  },
  /** Wide enough to stand behind. */
  great: (gun, { long = 3.7, wide = 1.1 } = {}) => (m, j) => {
    const p = grip(j, 0.55);
    const e = m.blade(j.fore, p(-0.05, 0.1), p(long, 0.1), [0.35, wide], C.white, 'EDGE');
    m.blade(e, p(0.3, 0.1), p(long * 0.62, 0.1), [0.45, wide * 0.4], C.glow, 'CORE');
    m.block(j.fore, p(0.2, 0.08), [0.5, 0.3, wide * 1.2], S.BEVEL, m.trim, 'GUARD', [30, 0, 0]);
    m.plate(e, 4, gun, 0.6);
  },
  axe: (gun, { long = 2.4 } = {}) => (m, j) => {
    const p = grip(j, 0.45);
    const h = m.span(j.fore, p(-1.1, 0.05), p(long, 0.05), [0.25, 0.25], S.HEX, m.dark, 'HAFT');
    m.blade(h, p(long * 0.62, 0.75), p(long * 1.02, 0.75), [0.25, 1.1], C.white, 'BIT');
    m.blade(h, p(long * 0.7, -0.45), p(long * 0.95, -0.45), [0.25, 0.8], C.white, 'BIT');
    const boss = m.block(h, p(long * 0.82, 0.08), [0.45, 0.6, 0.5], S.BEVEL, m.trim, 'BOSS');
    m.plate(boss, 4, gun, 0.45);
  },
  /** A long pole with something on the end that is mostly point. */
  spear: (gun, { long = 3.2, prongs = false } = {}) => (m, j) => {
    const p = grip(j, 0.62);
    const h = m.span(j.fore, p(-2.1, 0.05), p(long * 0.72, 0.05), [0.25, 0.25], S.HEX, m.dark, 'SHAFT');
    const e = m.blade(h, p(long * 0.55, 0.05), p(long * 1.15, 0.05), [0.25, 0.5], C.white, 'HEAD');
    if (prongs) for (const x of [0.38, -0.38]) m.blade(h, p(long * 0.6, 0.05, x * 0.6), p(long * 1.05, 0.05, x), [0.25, 0.3], C.white, 'PRONG');
    else m.blade(h, p(long * 0.6, -0.4), p(long * 0.68, 0.55), [0.25, 0.25], m.trim, 'LUG', [0, 1, 0]);
    m.plate(e, 4, gun, 0.4);
  },
  /** A cone, a great deal of it, and a bell for the hand. */
  lance: (gun, { long = 3.2 } = {}) => (m, j) => {
    const p = grip(j, 0.62);
    const e = m.span(j.fore, p(0.2, 0.05), p(long, 0.05), [0.7 * j.g, 0.7 * j.g], S.CONE, m.main, 'LANCE');
    m.span(j.fore, p(0.55, 0.05), p(-0.1, 0.05), [1.1 * j.g, 1.1 * j.g], S.FRUSTUM, m.trim, 'BELL');
    m.span(j.fore, p(-0.1, 0.05), p(-1.2, 0.05), [0.3, 0.3], S.HEX, m.dark, 'BUTT');
    m.plate(e, 3, gun, 0.5);
  },
  scythe: (gun, { long = 2.3 } = {}) => (m, j) => {
    const p = grip(j, 0.5);
    const h = m.span(j.fore, p(-1.9, 0.02), p(long, 0.02), [0.25, 0.25], S.HEX, m.dark, 'SNATH');
    const e = m.blade(h, p(long + 0.05, -0.2), p(long - 0.15, 1.6), [0.25, 0.7], C.white, 'BLADE', [0, 1, 0]);
    m.blade(e, p(long - 0.05, 1.05), p(long - 0.95, 2.25), [0.25, 0.4], C.white, 'BLADE', [0, 1, 0]);
    m.plate(e, 4, gun, 0.45);
  },
  /** With a rocket behind the head of it. */
  hammer: (gun, { long = 2.2, big = 1 } = {}) => (m, j) => {
    const p = grip(j, 0.45);
    const h = m.span(j.fore, p(-1.2, 0.05), p(long, 0.05), [0.3, 0.3], S.HEX, m.dark, 'HAFT');
    const e = m.span(h, p(long, -0.6 * big), p(long, 0.95 * big), [0.95 * big, 0.95 * big], S.BEVEL, m.main, 'HEAD', [0, 1, 0]);
    m.span(e, p(long, 0.75 * big), p(long, 1.1 * big), [1.05 * big, 1.05 * big], S.BEVEL, m.trim, 'FACE', [0, 1, 0]);
    m.span(e, p(long, -1.15 * big), p(long, -0.5 * big), [0.7 * big, 0.7 * big], S.FRUSTUM, m.dark, 'ROCKET', [0, 1, 0]);
    m.plate(e, 2, gun, 0.6);
  },
  /** On the outside of the arm, from above the shoulder to below the hand. */
  shield: (gun = EQUIP.SHIELD, { shape = 'kite', big = 1 } = {}) => (m, j) => {
    const x = (o) => j.s * o;
    const [hx, hy, hz] = j.hand;
    if (shape === 'tower') {
      const b = m.block(j.fore, [hx + x(0.45), hy + 0.55, hz + 0.15], [0.35, 3.4 * big, 1.7 * big], S.BEVEL, m.main, 'SHIELD', [-6, 0, j.s * 3]);
      m.block(b, [hx + x(0.6), hy + 0.6, hz + 0.15], [0.25, 2.3 * big, 0.6 * big], S.BEVEL, m.trim, 'BOSS', [-6, 0, j.s * 3]);
      m.plate(b, 4, gun, 0.6);
      return;
    }
    if (shape === 'round') {
      const b = m.block(j.fore, [hx + x(0.42), hy + 0.6, hz + 0.1], [2.1 * big, 0.45, 2.1 * big], S.DOME, m.main, 'SHIELD', [0, 0, j.s * -90]);
      m.block(b, [hx + x(0.62), hy + 0.6, hz + 0.1], [0.8 * big, 0.35, 0.8 * big], S.DOME, m.trim, 'BOSS', [0, 0, j.s * -90]);
      m.plate(b, 2, gun, 0.5);
      return;
    }
    const b = m.blade(j.fore, [hx + x(0.35), hy + 2.3 * big, hz - 0.2], [hx + x(0.5), hy - 1.7 * big, hz + 0.35], [0.35, 1.8 * big], m.main, 'SHIELD');
    m.blade(b, [hx + x(0.52), hy + 1.45 * big, hz], [hx + x(0.62), hy - 0.95 * big, hz + 0.3], [0.25, 0.75 * big], m.trim, 'BOSS');
    m.plate(b, 4, gun, 0.5);
  },
  /** Two limbs, each bent back at the tip, and what it is about to let go of. */
  bow: (gun) => (m, j) => {
    const p = grip(j, 0.25);
    const g = m.span(j.fore, p(-0.35, 0.3), p(0.6, 0.3), [0.35, 0.5], S.BEVEL, m.dark, 'RISER');
    for (const k of [1, -1]) {
      const l = m.blade(g, p(0.35, 0.3 + k * 0.1), p(0.1, 0.3 + k * 1.7), [0.25, 0.55], m.main, 'LIMB', [0, 1, 0]);
      m.blade(l, p(0.25, 0.3 + k * 1.3), p(-0.7, 0.3 + k * 2.5), [0.25, 0.4], m.trim, 'TIP', [0, 1, 0]);
    }
    m.blade(g, p(-0.6, 0.62), p(1.6, 0.62), [0.25, 0.25], C.glow, 'ARROW');
    m.plate(g, 2, gun, 0.45);
  },
  /** Fuel at one end and fire at the other. */
  flamer: (gun) => (m, j) => {
    const p = grip(j, 0.1);
    const g = m.span(j.fore, p(-0.8, 0.32), p(0.5, 0.32), [0.55 * j.g, 0.55 * j.g], S.CAPSULE, m.trim, 'BOTTLE');
    const b = m.span(g, p(1.45, 0.32), p(0.35, 0.32), [0.55, 0.55], S.FRUSTUM, m.steel, 'NOZZLE');
    m.glow(b, p(1.5, 0.32), [0.25, 0.25, 0.25], S.SPHERE);
    m.plate(b, 3, gun, 0.5);
  },
  /** Three hooks where the fingers would be. */
  claw: (gun, { long = 1.4 } = {}) => Object.assign((m, j) => {
    const p = grip(j, 0.1);
    let first = null;
    for (const [i, x] of [0.28, 0, -0.28].entries()) {
      const e = m.blade(j.fore, p(0, 0.15, x * 0.6), p(long - Math.abs(x), 0.35, x * 1.5), [0.25, 0.4], C.white, 'CLAW');
      if (i === 1) first = e;
    }
    m.plate(first, 4, gun, 0.4);
  }, { bare: true }),
  drill: (gun, { long = 2, big = 0.9 } = {}) => (m, j) => {
    const p = grip(j, 0.1);
    const q = m.vane(j.fore, p(0.05, 0.05), p(1, 0.05), 0.12, { axis: 'y', wave: 'saw', amp: 0, freq: 2.5, source: 'time', bounded: false });
    const e = m.span(q, p(0.05, 0.05), p(long, 0.05), [big, big], S.CONE, m.steel, 'DRILL');
    m.blade(q, p(0.15, 0.05 + big * 0.36), p(long * 0.6, 0.05), [0.3, 0.3], m.trim, 'FLUTE');
    m.plate(j.fore, 2, gun, 0.5);
    return e;
  },
  /** A hand a good deal too big for it. */
  fist: (gun, { big = 1.1 } = {}) => (m, j) => {
    const p = grip(j);
    const e = m.block(j.fore, p(0.25, 0.08), [big, big, big * 1.05], S.BEVEL, m.main, 'FIST');
    m.block(e, p(0.25 + big * 0.42, 0.12), [big * 0.9, 0.3, big * 0.8], S.BEVEL, m.trim, 'KNUCKLES');
    m.block(e, p(0.12, 0.1 + big * 0.55), [big * 0.45, big * 0.35, 0.3], S.BEVEL, m.dark, 'THUMB');
    m.plate(e, 3, gun, 0.6);
  },
  /** Nothing below the elbow but the gun itself. */
  cannon: (gun, { long = 1.5, thick = 0.8 } = {}) => (m, j) => {
    const p = grip(j);
    const g = m.span(j.fore, p(-0.6, 0), p(long, 0.05), [thick * j.g, thick * j.g], S.HEX, m.steel, 'CANNON');
    m.span(g, p(long * 0.35, 0.03), p(long * 0.75, 0.04), [thick * j.g * 1.3, thick * j.g * 1.3], S.HEX, m.trim, 'JACKET');
    m.glow(g, p(long + 0.02, 0.05), [thick * j.g * 0.5, 0.25, thick * j.g * 0.5], S.CYLINDER);
    m.plate(g, 2, gun, 0.6);
  },
  /** Only a hand, and a plate on the back of it. */
  bare: (gun) => Object.assign((m, j) => { if (gun) m.plate(j.palm, 4, gun, 0.4); }, { bare: true }),
};

export { mid, pushes };
