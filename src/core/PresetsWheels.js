import { Frame, both, C } from './Frame.js';
import { SHAPE as S } from './Shapes.js';
import { BONE, EQUIP as E } from './constants.js';
import { TEMPER } from './Temper.js';
import { Figure } from './Figure.js';
import { HOLD } from './Fittings.js';

// ============================================================
//  The ones that are not people.
//
//  Tracks, wheels, wings, rotors, and two that go on four legs. A machine
//  with nothing to walk on glides, and what makes it a tank and not a sledge
//  is that its wheels go round exactly as far as it has gone: they are told
//  `roll`, like anybody else's.
// ============================================================

const ROLLS = { axis: 'y', wave: 'saw', amp: 0, freq: 1, source: 'roll', bounded: false };
const spins = (freq) => ({ axis: 'y', wave: 'saw', amp: 0, freq, source: 'time', bounded: false });

/** A wheel on a joint of its own. The joint lies along the axle. */
function tyre(f, host, [x, y, z], r, w, color) {
  const q = f.vane(host, [x, y, z], [x + 1, y, z], 0.08, ROLLS, 90);
  const s = Math.sign(x) || 1;
  f.block(q, [x, y, z], [r * 2, w, r * 2], S.CYLINDER, C.black, 'TYRE', [0, 0, 90]);
  f.block(q, [x + s * w * 0.42, y, z], [r * 1.15, 0.25, r * 1.15], S.HEX, color, 'HUB', [0, 0, 90]);
  // Off the middle, or it would be impossible to see that it is turning.
  f.block(q, [x + s * w * 0.5, y + r * 0.62, z], [0.25, r * 0.5, 0.25], S.BEVEL, color, 'BOLT');
  return q;
}

/** A track: a belt, a guard over it, and what it runs on. */
function track(f, host, [x, y, z], [w, h, l], n, [paint, guard]) {
  const s = Math.sign(x);
  const base = f.block(host, [x, y, z], [w * 0.8, h * 0.7, l * 0.85], S.BEVEL, C.dark, 'BOGIE');
  const belt = f.block(base, [x, y, z], [h, w, l], S.CAPSULE, C.black, 'BELT', [0, 0, 90]);
  f.blade(base, [x + s * 0.05, y + h * 0.5, z + l * 0.62], [x + s * 0.05, y + h * 0.62, z - l * 0.6], [w * 1.25, 0.4], guard, 'GUARD', [0, 1, 0]);
  for (let i = 0; i < n; i++) {
    const at = z + ((i + 0.5) / n - 0.5) * (l - h * 0.55);
    const r = Math.min(h * 0.42, (l / n) * 0.42);
    const q = f.vane(base, [x + s * w * 0.35, y - h * 0.02, at], [x + s * w * 0.35 + 1, y - h * 0.02, at], 0.07, ROLLS, 90);
    f.block(q, [x + s * w * 0.5, y - h * 0.02, at], [r * 2, 0.25, r * 2], S.CYLINDER, C.steel, 'WHEEL', [0, 0, 90]);
    f.block(q, [x + s * (w * 0.5 + 0.1), y - h * 0.02 + r * 0.55, at], [0.25, 0.25, 0.25], S.BEVEL, paint, 'BOLT');
  }
  return belt;
}

/** What a turret turns on. It looks at whatever the machine is looking at. */
const ring = (f, host, at, r) => f.limb(host, BONE.FACE, [at, [at[0], at[1] + 1, at[2]]], [r])[0];

/** A ducted fan: a ring, and what goes round in it. */
function fan(f, host, [x, y, z], r, color, freq = 2.2) {
  const duct = f.block(host, [x, y, z], [r * 2, 0.5, r * 2], S.TORUS, color, 'DUCT');
  const q = f.vane(duct, [x, y, z], [x, y + 1, z], 0.08, spins(freq), 90);
  f.blade(q, [x - r * 0.85, y, z], [x + r * 0.85, y, z], [0.35, 0.25], C.silver, 'ROTOR', [0, 0.5, 1]);
  f.blade(q, [x, y, z - r * 0.85], [x, y, z + r * 0.85], [0.35, 0.25], C.silver, 'ROTOR', [1, 0.5, 0]);
  return duct;
}

// ============================================================
//  TINY
// ============================================================

/** PAWN: the smallest thing that can be called a tank. */
export function presetPawn() {
  const f = new Frame('PAWN', 0.5, 0.8);
  const paint = f.a.palette.ensure(0x8d9a5b);
  const hull = f.hull([1.25, 0.9, 1.9], S.BEVEL, paint, 'HULL');
  f.blade(hull, [0, 0.35, 0.75], [0, -0.35, 1.5], [1.4, 0.4], paint, 'GLACIS', [0, 1, 0.5]);
  both((s, at) => {
    track(f, hull, at(0.95, -0.4, 0), [0.6, 0.95, 2.6], 3, [C.orange, paint]);
    f.block(hull, at(0.42, 0.22, 1), [0.3, 0.3, 0.3], S.SPHERE, C.glow, 'LAMP');
  });
  f.plate(hull, 5, E.BOOST, 0.6);
  const q = ring(f, hull, [0, 0.55, -0.1], 0.3);
  const turret = f.block(q, [0, 0.85, -0.15], [1.35, 0.7, 1.4], S.HEX, paint, 'TURRET');
  const barrel = f.span(turret, [0, 0.88, 0.3], [0, 0.94, 2.3], [0.35, 0.35], S.HEX, C.steel, 'BARREL', [0, 1, 0]);
  f.block(barrel, [0, 0.94, 2.25], [0.5, 0.5, 0.35], S.BEVEL, C.orange, 'BRAKE');
  f.block(turret, [0.3, 1.25, -0.3], [0.5, 0.3, 0.5], S.CYLINDER, C.orange, 'HATCH');
  f.span(turret, [-0.45, 1.1, -0.6], [-0.6, 2.4, -1], [0.25, 0.25], S.CONE, C.dark, 'AERIAL');
  f.plate(barrel, 2, E.SHOT, 0.5);
  f.plate(turret, 4, E.HEAVYROUND, 0.4);
  return f.a;
}

/** WASP: two fans, one sting. */
export function presetWasp() {
  const f = new Frame('WASP', 0.5, 0.9);
  f.fighter();
  const body = f.hull([0.9, 0.9, 1.4], S.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.4, -0.5], [0, -0.1, 1.9], [0.9, 0.9], C.yellow, 'NOSE', [0, 1, 0]);
  f.block(body, [0, 0.2, 0.85], [0.7, 0.5, 0.8], S.SPHERE, C.glow, 'CANOPY');
  for (const [z, w, c] of [[-0.95, 0.95, C.yellow], [-1.5, 0.75, C.black], [-2, 0.55, C.yellow]]) {
    f.block(body, [0, 0.1 - (z + 0.95) * 0.12, z], [w, w, 0.6], S.SPHERE, c, 'ABDOMEN');
  }
  const sting = f.span(body, [0, -0.35, 0.2], [0, -0.5, 1.9], [0.25, 0.25], S.HEX, C.steel, 'STING', [0, 1, 0]);
  f.plate(sting, 2, E.NEEDLE, 0.4);
  f.plate(body, 3, E.FLOAT, 0.5);
  f.plate(body, 5, E.BOOST, 0.5);
  both((s, at) => {
    f.span(body, at(0.3, 0.25, -0.1), at(1.1, 0.4, -0.15), [0.3, 0.5], S.BEVEL, C.dark, 'PYLON');
    fan(f, body, at(1.55, 0.42, -0.15), 0.85, C.yellow);
    f.blade(body, at(0.1, 0.35, -1.7), at(0.75, 1.2, -2.6), [0.25, 0.5], C.black, 'TAIL FIN');
    f.blade(body, at(0.3, -0.3, 0.3), at(0.7, -1.05, 0.7), [0.25, 0.25], C.black, 'SKID');
  });
  return f.a;
}

/** HOB: knee high, and it bites. */
export function presetHob() {
  const m = new Figure('HOB', {
    scale: 0.62, core: 0.6, temper: 'scout', hip: 0.7, stance: 0.4, leg: 3.1, knee: -0.6, ankle: 0.15, waist: 0.65, neck: 1.9, chest: [1.9, 1.1, 1.8], pelvis: [1.2, 1.2, 1.2],
    broad: 1.15, arm: 2.2, out: 0.6, head: 1.7, paint: [0x4f8a55, C.orange],
  });
  m.torso('slim').skirt('none').legs('bird').arms('blade', 'none', [HOLD.claw(E.DRAIN), HOLD.claw(E.BLADE)]);
  m.back('plain', E.BOOST).headed('oni');
  m.plate(m.pack, 2, E.SPRING, 0.8);
  return m.a;
}

// ============================================================
//  SMALL
// ============================================================

/** HARRIER: wings on back to front, because it turns better. */
export function presetHarrier() {
  const f = new Frame('HARRIER', 0.75, 0.88);
  f.fighter();
  const grey = f.a.palette.ensure(0x8fa3b8);
  const body = f.hull([1.2, 1.1, 2.6], S.BEVEL, grey, 'FUSELAGE');
  const nose = f.span(body, [0, 0, 1.2], [0, -0.12, 3.6], [1.05, 0.9], S.CONE, grey, 'NOSE', [0, 1, 0]);
  f.blade(body, [0, 0.35, 2.4], [0, 0.7, -0.5], [0.65, 0.6], C.glow, 'CANOPY', [0, 1, 0]);
  f.blade(body, [0, 0.6, 0.2], [0, 0.55, -2.4], [0.6, 0.5], C.white, 'SPINE', [0, 1, 0]);
  f.plate(nose, 3, E.BURST, 0.5);
  f.plate(body, 3, E.FLOAT, 0.6);
  f.plate(body, 2, E.HIVELOCITY, 0.5);
  both((s, at) => {
    f.block(body, at(0.8, -0.05, 0.4), [0.6, 0.75, 1.6], S.BEVEL, C.white, 'INTAKE');
    const engine = f.span(body, at(0.7, 0, -0.6), at(0.72, 0.02, -2.1), [0.75, 0.75], S.HEX, C.dark, 'ENGINE');
    f.span(engine, at(0.72, 0.02, -2.5), at(0.72, 0.02, -1.9), [0.8, 0.8], S.FRUSTUM, C.steel, 'NOZZLE');
    f.plate(engine, 2, E.BOOST, 0.6);
    // Forward swept.
    const wing = f.vane(body, at(0.8, 0.1, -0.9), at(1.9, 0.1, -0.4), 0.1, { axis: 'z', amp: 2, freq: 0.7, offsetGain: s * 0.4, source: 'boost' }, 30);
    f.blade(wing, at(0.5, 0.1, -1.4), at(3.3, 0.2, 0.7), [0.25, 1.5], grey, 'WING');
    f.blade(wing, at(1, 0.12, -1.6), at(3.1, 0.22, 0.05), [0.25, 0.5], C.red, 'FLAP');
    const pod = f.span(wing, at(2, -0.1, -0.9), at(2, -0.1, 0.9), [0.4, 0.4], S.CAPSULE, C.white, 'STORE');
    if (s > 0) f.plate(pod, 2, E.MISSILE, 0.4);
    f.blade(body, at(0.75, 0.3, -1.3), at(1.25, 1.5, -2.7), [0.25, 0.9], grey, 'TAIL FIN');
    f.blade(body, at(0.45, 0.05, 1.7), at(1.45, 0.15, 1.2), [0.25, 0.6], C.red, 'CANARD');
  });
  return f.a;
}

/** DUNE: four wheels, a cage, and somebody standing up in the back. */
export function presetDune() {
  const f = new Frame('DUNE', 0.75, 0.84);
  const sand = f.a.palette.ensure(0xcda566);
  const tub = f.hull([1.6, 1, 2.6], S.BEVEL, sand, 'TUB');
  f.blade(tub, [0, 0.45, 0.6], [0, -0.05, 2.7], [1.5, 0.6], sand, 'BONNET', [0, 1, 0]);
  f.block(tub, [0, 0.62, 0.35], [1.2, 0.5, 0.5], S.WEDGE, C.glow, 'SCREEN');
  f.span(tub, [-1, -0.35, 2.2], [1, -0.35, 2.2], [0.3, 0.3], S.CAPSULE, C.dark, 'BUMPER');
  both((s, at) => {
    for (const z of [1.45, -1.35]) {
      f.span(tub, at(0.6, -0.2, z * 0.8), at(1.3, -0.45, z), [0.3, 0.4], S.BEVEL, C.dark, 'WISHBONE');
      tyre(f, tub, at(1.45, -0.5, z), 0.75, 0.6, C.orange);
      f.blade(tub, at(1.4, 0.32, z + 0.95), at(1.45, 0.38, z - 0.95), [0.8, 0.35], sand, 'MUDGUARD', [0, 1, 0]);
    }
    f.span(tub, at(0.65, 0.5, 0.2), at(0.6, 1.35, -0.5), [0.25, 0.25], S.HEX, C.dark, 'CAGE');
    f.span(tub, at(0.6, 1.3, -0.45), at(0.7, 0.4, -1.5), [0.25, 0.25], S.HEX, C.dark, 'CAGE');
    f.block(tub, at(0.55, 0.05, 2.05), [0.4, 0.4, 0.3], S.CYLINDER, C.glow, 'LAMP', [90, 0, 0]);
    f.span(tub, at(0.5, 0.1, -1.2), at(0.55, 0.2, -2.1), [0.4, 0.4], S.HEX, C.steel, 'EXHAUST');
  });
  f.plate(tub, 5, E.BOOST, 0.7);
  f.plate(tub, 3, E.SKATE, 0.6);
  const q = ring(f, tub, [0, 1.35, -0.55], 0.2);
  const gun = f.block(q, [0, 1.75, -0.55], [0.75, 0.55, 1], S.BEVEL, C.dark, 'MOUNT');
  f.block(gun, [0, 1.8, 0.05], [1.3, 0.8, 0.25], S.BEVEL, C.orange, 'GUN SHIELD', [-14, 0, 0]);
  const barrel = f.span(gun, [0, 1.75, 0], [0, 1.8, 1.7], [0.4, 0.4], S.CYLINDER, C.steel, 'BARREL', [0, 1, 0]);
  f.plate(barrel, 2, E.GATLING, 0.5);
  f.plate(tub, 2, E.MINE, 0.5);
  return f.a;
}

/** SLED: a tank that has never touched the ground. */
export function presetSled() {
  const f = new Frame('SLED', 0.6, 0.71);
  const paint = f.a.palette.ensure(0x5f7fa8);
  const hull = f.hull([1.9, 1, 2.9], S.BEVEL, paint, 'HULL');
  f.block(hull, [0, -0.5, 0], [2.7, 0.5, 3.4], S.BEVEL, C.black, 'SKIRT');
  f.blade(hull, [0, 0.3, 0.5], [0, -0.3, 2.9], [2.2, 0.6], paint, 'PROW', [0, 1, 0]);
  f.plate(hull, 3, E.FLOAT, 1);
  f.plate(hull, 5, E.BOOST, 0.7);
  both((s, at) => {
    f.blade(hull, at(1.25, -0.1, 2.8), at(1.35, 0.15, -2.3), [0.8, 0.7], C.white, 'SPONSON', [0, 1, 0]);
    fan(f, hull, at(0.85, 0.65, -1.35), 0.6, C.orange, 1.8);
    f.blade(hull, at(1.2, 0.1, -1.2), at(1.75, 1.2, -2.6), [0.25, 0.8], paint, 'FIN');
    f.block(hull, at(0.7, 0, 1.75), [0.5, 0.25, 0.3], S.BEVEL, C.glow, 'LAMP', [0, s * 14, 0]);
  });
  const q = ring(f, hull, [0, 0.55, 0.15], 0.32);
  const turret = f.block(q, [0, 0.9, 0.1], [1.5, 0.65, 1.6], S.BEVEL, paint, 'TURRET');
  f.blade(turret, [0, 1.15, 1.1], [0, 1.25, -1.2], [1.3, 0.35], C.white, 'ROOF', [0, 1, 0]);
  both((s, at) => {
    const b = f.span(turret, at(0.32, 0.9, 0.5), at(0.32, 0.95, 2.7), [0.3, 0.3], S.HEX, C.steel, 'BARREL', [0, 1, 0]);
    f.plate(b, 2, s > 0 ? E.BEAM : E.REPULSE, 0.4);
  });
  return f.a;
}

// ============================================================
//  MEDIUM
// ============================================================

/** PANZER: from the waist up, one of the others. From there down, a tank. */
export function presetPanzer() {
  const m = new Figure('PANZER', {
    scale: 0.95, core: 1, temper: 'heavy', waist: 0.75, neck: 2.35, chest: [2.2, 1.4, 1.8], pelvis: [1.6, 1.3, 1.9], broad: 1.45, arm: 2.2, girth: 1.15, paint: [0x7a8a5e, C.orange],
  });
  m.torso('slab').arms('block', 'box', [HOLD.bazooka(E.CLUSTER), HOLD.gatling(E.GATLING)]);
  m.blade(m.pelvis, [0, 0.45, 0.4], [0, -0.4, 2.1], [1.6, 0.6], m.main, 'GLACIS', [0, 1, 0.4]);
  both((s, at) => track(m, m.pelvis, at(1.35, -0.75, 0), [0.9, 1.3, 3.9], 3, [m.trim, m.main]));
  m.back('plain', E.BOOST).headed('mono', true);
  m.plate(m.pack, 2, E.STABILIZER, 0.7);
  return m.a;
}

/** FALCON: a fighter, in the sense that anybody's grandmother would mean. */
export function presetFalcon() {
  const f = new Frame('FALCON', 1, 1.1);
  f.fighter();
  const body = f.hull([1.3, 1.1, 3.2], S.BEVEL, C.white, 'FUSELAGE');
  const nose = f.blade(body, [0, -0.05, 0.6], [0, -0.1, 5], [0.9, 0.85], C.white, 'NOSE', [0, 1, 0]);
  f.blade(body, [0, 0.35, 3], [0, 0.75, 0], [0.6, 0.6], C.glow, 'CANOPY', [0, 1, 0]);
  f.block(body, [0, -0.1, -0.6], [2.6, 0.6, 2.6], S.BEVEL, C.white, 'CENTRE');
  f.plate(nose, 3, E.CHAIN, 0.4);
  f.plate(body, 3, E.FLOAT, 0.7);
  f.plate(body, 2, E.QUICKDASH, 0.5);
  both((s, at) => {
    const engine = f.span(body, at(0.95, -0.15, 1), at(0.85, 0, -2.6), [0.95, 0.95], S.BEVEL, C.blue, 'NACELLE');
    f.span(engine, at(0.85, 0, -3.2), at(0.85, 0, -2.4), [1, 1], S.FRUSTUM, C.steel, 'NOZZLE');
    f.block(engine, at(0.95, -0.15, 1), [0.7, 0.65, 0.25], S.BEVEL, C.black, 'INTAKE');
    f.plate(engine, 2, E.BOOST, 0.7);
    // They swing: out to look about, back to go anywhere.
    const wing = f.vane(body, at(1.3, 0.1, -0.2), at(2.3, 0.1, -0.9), 0.12, { axis: 'x', amp: 26, freq: 0, offsetGain: 1, source: 'boost' }, 40);
    f.blade(wing, at(0.9, 0.12, 0.2), at(4.6, 0.12, -1.7), [0.25, 1.5], C.white, 'WING');
    f.blade(wing, at(1.6, 0.12, -0.7), at(4.4, 0.12, -2), [0.25, 0.5], C.red, 'STRIPE');
    const store = f.span(engine, at(1.15, -0.75, 1.2), at(1.15, -0.75, -1.4), [0.4, 0.4], S.CAPSULE, C.red, 'STORE');
    f.plate(store, 2, s > 0 ? E.MISSILE : E.BEAM, 0.4);
    f.blade(engine, at(0.95, 0.3, -1.4), at(1.45, 2, -3.1), [0.25, 1.15], C.blue, 'TAIL FIN');
    f.blade(engine, at(1.1, 0, -2), at(2.5, 0, -3.4), [0.25, 0.9], C.white, 'TAILPLANE');
    f.blade(body, at(0.6, 0.05, 2.5), at(1.3, 0.1, 0.6), [0.25, 0.8], C.blue, 'STRAKE');
  });
  return f.a;
}

/** HELIX: you can hear it coming. That is all the notice you get. */
export function presetHelix() {
  const f = new Frame('HELIX', 1, 1.15);
  const paint = f.a.palette.ensure(0x3d5a4a);
  const body = f.hull([1.5, 1.7, 3], S.BEVEL, paint, 'CABIN');
  f.blade(body, [0, 0.1, 0.6], [0, -0.35, 3.3], [1.4, 1.3], paint, 'NOSE', [0, 1, 0]);
  f.blade(body, [0, 0.45, 2.7], [0, 0.95, 0.2], [0.9, 0.8], C.glow, 'CANOPY', [0, 1, 0]);
  const boom = f.span(body, [0, 0.35, -1.2], [0, 0.65, -5], [0.6, 0.75], S.HEX, paint, 'BOOM', [0, 1, 0]);
  f.blade(boom, [0, 0.4, -4.3], [0, 2.3, -5.7], [0.25, 1], C.orange, 'TAIL FIN');
  const tail = f.vane(boom, [0.25, 1.3, -5], [1.25, 1.3, -5], 0.08, spins(2.6), 90);
  for (const [y, z] of [[1, 0], [0, 1]]) f.blade(tail, [0.35, 1.3 - y, -5 - z], [0.35, 1.3 + y, -5 + z], [0.25, 0.25], C.silver, 'TAIL ROTOR');
  // The mast, and the four of them on top of it.
  f.span(body, [0, 0.8, -0.2], [0, 1.6, -0.2], [0.7, 0.9], S.BEVEL, C.dark, 'GEARBOX');
  const hub = f.vane(body, [0, 1.75, -0.2], [0, 2.75, -0.2], 0.15, spins(1.7), 90);
  f.block(hub, [0, 1.85, -0.2], [0.75, 0.3, 0.75], S.CYLINDER, C.orange, 'HUB');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const p = (r) => [Math.sin(a) * r, 1.88, -0.2 + Math.cos(a) * r];
    f.span(hub, p(0.2), p(4.1), [0.45, 0.25], S.BEVEL, C.black, 'BLADE', [0, 1, 0]);
  }
  f.plate(body, 5, E.BOOST, 0.7);
  f.plate(body, 3, E.FLOAT, 0.8);
  const chin = ring(f, body, [0, -0.85, 1.6], 0.16);
  const gun = f.span(chin, [0, -1.05, 1.4], [0, -1.1, 3.1], [0.35, 0.35], S.CYLINDER, C.steel, 'CHIN GUN', [0, 1, 0]);
  f.plate(gun, 2, E.GATLING, 0.45);
  f.plate(body, 2, E.AIRGUNNER, 0.6);
  both((s, at) => {
    f.blade(body, at(0.5, 0, -0.1), at(2.5, -0.35, -0.3), [0.3, 0.9], paint, 'STUB WING');
    const pod = f.span(body, at(1.5, -0.55, -1.1), at(1.5, -0.55, 0.95), [0.75, 0.75], S.CYLINDER, C.dark, 'ROCKETS');
    f.plate(pod, 2, s > 0 ? E.BARRAGE : E.NAPALM, 0.5);
    f.span(body, at(0.75, 0.7, 0.5), at(0.8, 0.75, -1.5), [0.6, 0.6], S.CAPSULE, C.dark, 'TURBINE');
    f.span(body, at(0.95, -1.35, 1.6), at(0.95, -1.35, -1.4), [0.25, 0.25], S.CAPSULE, C.steel, 'SKID', [0, 1, 0]);
    f.span(body, at(0.5, -0.7, 0.1), at(0.95, -1.35, 0.1), [0.25, 0.25], S.HEX, C.steel, 'STRUT');
  });
  return f.a;
}

// ============================================================
//  LARGE
// ============================================================

/** JUGGERNAUT: four tracks, two barrels, one direction. */
export function presetJuggernaut() {
  const f = new Frame('JUGGERNAUT', 1.5, 1.25);
  const paint = f.a.palette.ensure(0x6d6a58);
  const hull = f.hull([2.6, 1.6, 4.6], S.BEVEL, paint, 'HULL');
  f.block(hull, [0, 0.35, 2.35], [2.9, 1.5, 0.6], S.BEVEL, paint, 'GLACIS', [-38, 0, 0]);
  f.block(hull, [0, -0.35, 2.7], [2.4, 0.5, 0.5], S.BEVEL, C.orange, 'RAM');
  both((s, at) => {
    for (const z of [1.6, -1.6]) track(f, hull, at(2.05, -0.75, z), [1.2, 1.5, 3], 2, [C.orange, paint]);
    f.block(hull, at(1.9, 0.25, 0), [1.1, 0.4, 1.6], S.BEVEL, C.dark, 'DECK');
    const stack = f.span(hull, at(0.8, 0.6, -2), at(0.95, 2, -2.5), [0.5, 0.5], S.HEX, C.dark, 'STACK');
    f.block(stack, at(0.97, 2.05, -2.52), [0.6, 0.25, 0.6], S.CYLINDER, C.orange, 'CAP');
    f.block(hull, at(1, 0.45, 2.55), [0.5, 0.35, 0.35], S.BEVEL, C.glow, 'LAMP', [-38, 0, 0]);
  });
  f.plate(hull, 5, E.BOOST, 1.4);
  f.plate(hull, 4, E.ROLLER, 0.9);
  const q = ring(f, hull, [0, 0.9, 0], 0.5);
  const turret = f.block(q, [0, 1.55, -0.1], [2.7, 1.2, 2.9], S.BEVEL, paint, 'TURRET');
  f.block(turret, [0, 1.6, 1.4], [2.2, 0.9, 0.5], S.BEVEL, C.dark, 'MANTLET', [-10, 0, 0]);
  f.block(turret, [-0.55, 2.3, -0.4], [1, 0.4, 1], S.CYLINDER, C.orange, 'CUPOLA');
  both((s, at) => {
    const b = f.span(turret, at(0.6, 1.6, 1.2), at(0.6, 1.75, 5.2), [0.65, 0.65], S.HEX, C.steel, 'BARREL', [0, 1, 0]);
    f.block(b, at(0.6, 1.74, 5), [0.95, 0.95, 0.6], S.BEVEL, C.orange, 'BRAKE');
    f.plate(b, 2, s > 0 ? E.RAILCANNON : E.CLUSTER, 0.8);
  });
  const top = ring(f, turret, [0.6, 2.2, -0.5], 0.2);
  const mg = f.block(top, [0.6, 2.6, -0.5], [0.6, 0.5, 0.9], S.BEVEL, C.dark, 'MOUNT');
  const barrel = f.span(mg, [0.6, 2.6, 0], [0.6, 2.65, 1.3], [0.3, 0.3], S.CYLINDER, C.steel, 'BARREL', [0, 1, 0]);
  f.plate(barrel, 2, E.FLAK, 0.5);
  f.plate(turret, 5, E.BRACER, 0.8);
  return f.a;
}

/** CONDOR: a wing. The rest of it is inside. */
export function presetCondor() {
  const f = new Frame('CONDOR', 1.5, 1.32);
  f.fighter();
  const slate = f.a.palette.ensure(0x3c4658);
  const body = f.hull([1.9, 1.5, 4], S.BEVEL, slate, 'BODY');
  const nose = f.blade(body, [0, 0, 0.8], [0, -0.15, 4.9], [1.7, 1.1], slate, 'NOSE', [0, 1, 0]);
  f.blade(body, [0, 0.45, 3.1], [0, 0.95, 0.4], [1.1, 0.7], C.glow, 'CANOPY', [0, 1, 0]);
  f.blade(body, [0, 0.75, 1], [0, 0.6, -3.6], [1.2, 0.7], C.red, 'SPINE', [0, 1, 0]);
  f.plate(nose, 3, E.FLAK, 0.6);
  f.plate(body, 3, E.FLOAT, 1.1);
  f.plate(body, 2, E.CRUISER, 0.8);
  both((s, at) => {
    f.block(body, at(1.7, 0, -0.4), [2.2, 0.8, 3.2], S.BEVEL, slate, 'ROOT', [0, s * 16, 0]);
    const wing = f.vane(body, at(2, 0.05, -0.5), at(3.4, 0.15, -1.1), 0.2, { axis: 'z', amp: 2.5, freq: 0.35, offsetGain: s * 0.4, source: 'boost' }, 30);
    f.blade(wing, at(0.9, 0.05, 1.1), at(7, 0.45, -3), [0.45, 2.6], slate, 'WING');
    f.blade(wing, at(1.6, 0.1, -0.7), at(6.7, 0.48, -3.5), [0.3, 0.8], C.red, 'FLAP');
    f.blade(wing, at(6.1, 0.3, -1.9), at(6.7, 1.9, -3.9), [0.3, 1], slate, 'WINGLET');
    for (const x of [1.35, 2.75]) {
      const pod = f.span(x > 2 ? wing : body, at(x, 0.4, 0.5), at(x, 0.42, -2.5), [0.9, 0.9], S.HEX, C.dark, 'ENGINE');
      f.block(pod, at(x, 0.4, 0.5), [0.95, 0.95, 0.35], S.CYLINDER, C.steel, 'LIP', [90, 0, 0]);
      f.plate(pod, 2, E.BOOST, 0.7);
    }
    const bay = f.span(body, at(0.8, -0.7, 1.4), at(0.8, -0.7, -1.6), [0.6, 0.6], S.CAPSULE, C.red, 'BOMBS');
    f.plate(bay, 2, s > 0 ? E.NAPALM : E.CLUSTER, 0.6);
  });
  return f.a;
}

// ============================================================
//  HUGE
// ============================================================

/** BEHEMOTH: a gun, and a hill to put it on that can walk. */
export function presetBehemoth() {
  const f = new Frame('BEHEMOTH', 2, 1.45);
  const T = TEMPER.siege;
  f.beast();
  const paint = f.a.palette.ensure(0x8a7f66);
  const hull = f.hull([3.1, 1.9, 4.2], S.BEVEL, C.dark, 'HULL');
  f.block(hull, [0, 0.75, 0.2], [3.5, 0.9, 4.6], S.BEVEL, paint, 'DECK');
  f.block(hull, [0, 0.1, 2.35], [2.4, 1.2, 0.7], S.BEVEL, paint, 'BOW', [16, 0, 0]);
  f.block(hull, [0, 0.15, 2.75], [1.6, 0.3, 0.3], S.BEVEL, C.glow, 'WINDOW', [16, 0, 0]);
  f.plate(hull, 5, E.BOOST, 1.6);
  for (const z of [1, -1]) {
    both((s, at) => {
      const hip = f.block(hull, at(1.65, 0, z * 1.55), [1.1, 1.1, 1.1], S.SPHERE, C.dark, 'HIP');
      const [thigh, shin, foot] = f.leg(hip, [at(1.75, 0, z * 1.6), at(2.75, -0.35, z * 2.3), at(3, -2.35, z * 2.5), at(3, -2.95, z * 2.5)], [0.42, 0.38, 0.26], T);
      f.span(thigh, at(1.6, 0.15, z * 1.5), at(2.95, -0.25, z * 2.4), [1, 1.15], S.BEVEL, paint, 'THIGH', [0, 1, 0]);
      f.span(shin, at(3, -2.45, z * 2.5), at(2.8, 0.1, z * 2.35), [1.35, 1.35], S.FRUSTUM, paint, 'SHIN');
      f.block(shin, at(3.05, -0.35, z * 2.45), [1.05, 0.75, 1.05], S.HEX, C.orange, 'KNEE');
      f.block(foot, at(3, -2.7, z * 2.5), [1.75, 0.5, 1.9], S.BEVEL, C.dark, 'FOOT');
    });
  }
  // The gun turns on a ring as wide as the hull, and it needs all of it.
  const q = ring(f, hull, [0, 1.35, -0.2], 0.7);
  const house = f.block(q, [0, 2.15, -0.5], [2.6, 1.6, 3.2], S.BEVEL, paint, 'GUNHOUSE');
  f.block(house, [0, 3.05, -0.8], [1.6, 0.5, 1.8], S.BEVEL, C.orange, 'ROOF');
  const gun = f.span(house, [0, 2.2, 0.8], [0, 2.75, 6.8], [1.1, 1.1], S.HEX, C.steel, 'BARREL', [0, 1, 0]);
  f.span(gun, [0, 2.28, 1.4], [0, 2.5, 3.6], [1.5, 1.5], S.HEX, C.dark, 'JACKET', [0, 1, 0]);
  f.span(gun, [0, 2.8, 7.2], [0, 2.7, 6.2], [1.7, 1.7], S.FRUSTUM, C.orange, 'MUZZLE', [0, 1, 0]);
  f.plate(gun, 2, E.RAILCANNON, 1.2);
  both((s, at) => {
    const pod = f.block(house, at(1.75, 2.3, -0.6), [0.9, 1.1, 1.8], S.BEVEL, C.dark, 'POD');
    f.plate(pod, 4, s > 0 ? E.GRENADE : E.MISSILE, 0.8);
    const side = f.block(hull, at(1.9, 0.75, 0), [0.7, 0.6, 1.1], S.BEVEL, C.orange, 'CASEMATE');
    f.plate(side, 4, s > 0 ? E.GATLING : E.FLAK, 0.6);
  });
  f.plate(house, 5, E.BULKHEAD, 1.2);
  return f.a;
}

/** ARMADA: it is a ship. Nobody said what it had to float in. */
export function presetArmada() {
  const f = new Frame('ARMADA', 2, 1.5);
  const grey = f.a.palette.ensure(0x7c8797);
  const hull = f.hull([2.2, 1.8, 7], S.BEVEL, grey, 'HULL');
  f.blade(hull, [0, 0.35, 1.6], [0, -0.2, 7.2], [2.1, 1.7], grey, 'BOW', [0, 1, 0]);
  f.blade(hull, [0, -0.8, 5], [0, -1.2, -3.6], [1.2, 0.9], C.red, 'KEEL', [0, 1, 0]);
  f.block(hull, [0, 0.95, -0.6], [2.5, 0.35, 6.2], S.BEVEL, C.dark, 'DECK');
  f.plate(hull, 3, E.FLOAT, 1.4);
  f.plate(hull, 5, E.BOOST, 1.4);
  // The bridge.
  const tower = f.block(hull, [0, 1.75, -1.1], [1.4, 1.5, 1.9], S.BEVEL, grey, 'TOWER');
  f.block(tower, [0, 2.7, -1.05], [1.7, 0.6, 1.4], S.BEVEL, C.white, 'BRIDGE');
  f.block(tower, [0, 2.72, -0.35], [1.4, 0.3, 0.25], S.BEVEL, C.glow, 'WINDOWS');
  f.blade(tower, [0, 2.6, -1.4], [0, 4.7, -1.8], [0.3, 0.8], grey, 'MAST');
  const dish = f.vane(tower, [0, 3.3, -1.5], [0, 4.3, -1.5], 0.12, spins(0.3), 90);
  f.span(dish, [-1, 3.75, -1.55], [1, 3.75, -1.55], [0.35, 0.3], S.BEVEL, C.red, 'RADAR');
  // Three turrets, two ahead of it and one behind, each over the last.
  [[3.2, 1.35, 1, E.LASER], [1.35, 1.75, 1, E.BEAM], [-3.2, 1.35, -1, E.GRENADE]].forEach(([z, y, way, gun]) => {
    const q = ring(f, hull, [0, y - 0.15, z], 0.3);
    const t = f.block(q, [0, y + 0.2, z], [1.4, 0.65, 1.5], S.BEVEL, grey, 'TURRET');
    both((s, at) => {
      const b = f.span(t, at(0.35, y + 0.25, z + way * 0.4), at(0.35, y + 0.4, z + way * 2.3), [0.3, 0.3], S.HEX, C.steel, 'BARREL', [0, 1, 0]);
      if (s > 0 && way > 0) f.plate(b, 2, gun, 0.7);
    });
    if (way < 0) f.plate(t, 2, gun, 0.7);
  });
  both((s, at) => {
    f.blade(hull, at(0.9, -0.1, 1.4), at(3.9, -0.5, -2.8), [0.4, 1.9], grey, 'WING');
    const pod = f.span(hull, at(2.4, -0.3, -0.2), at(2.4, -0.3, -4.2), [1.1, 1.1], S.HEX, C.dark, 'ENGINE');
    f.span(pod, at(2.4, -0.3, -4.8), at(2.4, -0.3, -3.9), [1.25, 1.25], S.FRUSTUM, C.red, 'NOZZLE');
    f.plate(pod, 2, E.BOOST, 1.1);
    const side = f.block(hull, at(1.25, 0.25, 0.9), [0.6, 0.7, 1.3], S.BEVEL, C.dark, 'BATTERY');
    f.plate(side, 4, s > 0 ? E.MISSILE : E.FLAK, 0.7);
  });
  f.plate(hull, 2, E.BULKHEAD, 1);
  return f.a;
}

/** MAMMOTH: it has not noticed the ice go. */
export function presetMammoth() {
  const f = new Frame('MAMMOTH', 2.5, 1.6);
  const T = TEMPER.siege;
  f.beast();
  const fur = f.a.palette.ensure(0x8a5a3c);
  const body = f.hull([2.7, 2.6, 3.8], S.BEVEL, C.dark, 'BODY');
  f.block(body, [0, 1.15, 0.35], [2.7, 2, 3.4], S.DOME, fur, 'HUMP', [6, 0, 0]);
  f.block(body, [0, 0.55, -1.55], [2.5, 1.7, 1.7], S.SPHERE, fur, 'RUMP');
  both((s, at) => {
    f.block(body, at(0.75, 0.35, 0.35), [1.9, 2.2, 2.5], S.SPHERE, fur, 'SHOULDER');
    // It hangs, in points, longest over the front leg.
    for (const [z, y] of [[1.35, -2.1], [0.55, -1.75], [-0.3, -1.5]]) f.blade(body, at(1.25, 1.15, z), at(1.8, y, z - 0.3), [0.45, 1.35], z === 0.55 ? C.brown : fur, 'FUR');
  });
  f.plate(body, 5, E.BOOST, 1.6);

  for (const z of [1.35, -1.45]) {
    both((s, at) => {
      const hip = f.block(body, at(1, -0.75, z), [1.1, 1.1, 1.1], S.SPHERE, C.dark, 'HIP');
      const [thigh, shin, foot] = f.leg(hip, [at(1.1, -0.9, z), at(1.2, -2.1, z + 0.2), at(1.25, -3.35, z), at(1.25, -3.85, z)], [0.38, 0.35, 0.26], T);
      f.span(thigh, at(1.18, -2.2, z + 0.15), at(1.05, -0.5, z), [1.15, 1.25], S.FRUSTUM, fur, 'THIGH');
      f.span(shin, at(1.25, -3.5, z), at(1.2, -1.95, z + 0.18), [1.25, 1.25], S.FRUSTUM, C.steel, 'SHIN');
      f.block(foot, at(1.25, -3.6, z + 0.1), [1.3, 0.5, 1.45], S.HEX, C.dark, 'FOOT');
    });
  }

  const neck = ring(f, body, [0, 1.1, 1.9], 0.45);
  const head = f.block(neck, [0, 1.35, 2.6], [1.6, 1.8, 1.5], S.BEVEL, C.dark, 'HEAD');
  f.block(neck, [0, 2.1, 2.55], [1.6, 1.1, 1.6], S.DOME, fur, 'CROWN');
  f.blade(neck, [0, 2.3, 2.9], [0, 0.4, 3.55], [1.2, 0.6], C.steel, 'FACE');
  both((s, at) => {
    f.block(neck, at(0.62, 1.5, 3.25), [0.35, 0.35, 0.35], S.OCTA, C.glow, 'EYE');
    const ear = f.vane(neck, at(0.8, 1.7, 2.3), at(1.8, 1.6, 2), 0.12, { axis: 'x', amp: 7, freq: 0.4 });
    f.block(ear, at(1.4, 1.3, 2.1), [1.3, 0.3, 1.7], S.CYLINDER, fur, 'EAR', [90, 0, s * 22]);
    // Down, out, and up again.
    const tusk = f.span(neck, at(0.55, 0.75, 3), at(1.05, -0.65, 4.2), [0.5, 0.5], S.CAPSULE, C.white, 'TUSK');
    f.blade(tusk, at(1, -0.75, 3.9), at(0.7, 0.35, 6.2), [0.45, 0.45], C.white, 'TUSK', [0, 1, 0]);
    f.plate(tusk, 2, s > 0 ? E.LANCE : E.REPULSE, 0.8);
    const gun = f.block(body, at(1.05, 2.3, -0.5), [0.9, 0.8, 1.5], S.BEVEL, C.steel, 'HOWDAH');
    f.plate(gun, 4, s > 0 ? E.CLUSTER : E.GRENADE, 0.8);
  });
  // The trunk, and it is a whip.
  const p = [[0, 0.7, 3.4], [0, -0.45, 4], [0, -1.5, 4.1], [0, -2.4, 4.5]];
  let on = head;
  for (let i = 0; i < 3; i++) {
    on = f.vane(on, p[i], p[i + 1], 0.2, { axis: 'x', amp: 6, freq: 0.45, phase: -i * 0.15 }, 45);
    f.span(on, p[i], p[i + 1], [0.75 - i * 0.14, 0.75 - i * 0.14], S.HEX, i % 2 ? C.dark : fur, 'TRUNK');
  }
  const tip = f.block(on, [0, -2.45, 4.55], [0.5, 0.5, 0.5], S.OCTA, C.steel, 'TIP');
  f.plate(tip, 4, E.WHIP, 0.6);
  f.plate(body, 2, E.STOMP, 1.2);
  return f.a;
}
