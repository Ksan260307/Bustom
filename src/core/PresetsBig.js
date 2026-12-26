import { C } from './Frame.js';
import { Figure } from './Figure.js';
import { HOLD } from './Fittings.js';
import { EQUIP as E } from './constants.js';

// ============================================================
//  The line again, a size up and then another.
//
//  Drawn from the same measurements as PresetsLine.js, and not the same
//  machines grown: a big one has a small head, a wide stance and a great
//  deal above the waist, which is how anybody knows it is big before there
//  is something next to it.
// ============================================================

const {
  gatling, bazooka, katana, great, axe, spear, long, fist, cannon, bare,
} = HOLD;

const GOLD = 0xd9a93a;
const CREAM = 0xf0e4c8;
const WINE = 0x8e2a3c;
const MOSS = 0x5d6b3c;
const SAND = 0xb89a68;

// ============================================================
//  LARGE
// ============================================================

/** GOLIATH: an axe the size of the thing it is about to hit. */
export function presetGoliath() {
  const m = new Figure('GOLIATH', {
    scale: 1.32, core: 1.5, temper: 'heavy', stance: 0.65, leg: 3.5, neck: 2.35, chest: [2.7, 1.5, 1.9], pelvis: [1.6, 1.4, 1.6], broad: 1.65, arm: 2.7, girth: 1.3, head: 0.8, paint: [C.brown, C.steel],
  });
  m.torso('slab').skirt('faulds').legs('pillar').arms('block', 'tier', [axe(E.HAMMER, { long: 2.9 }), cannon(E.CLUSTER)]);
  m.back('plain', E.BOOST).headed('oni');
  m.plate(m.pack, 2, E.CRUST, 0.7);
  return m.a;
}

/** BARON: the sword is taller than most of what it is used on. */
export function presetBaron() {
  const m = new Figure('BARON', {
    scale: 1.55, core: 1.5, temper: 'heavy', hip: 0.6, stance: 0.42, leg: 4.2, neck: 2.7, chest: [2.1, 1.4, 1.7], broad: 1.4, arm: 2.6, girth: 1.05, head: 0.85, paint: [0x2f3442, WINE, C.black, GOLD],
  });
  m.torso('mantle').skirt('tasset', 1.15).legs('knight').arms('flare', 'leaf', [great(E.BLADE), bare(E.WHIP)]);
  m.back('robe', E.BOOST, { long: 0.95 }).headed('crown');
  m.plate(m.pack, 2, E.LONGEDGE, 0.6);
  return m.a;
}

/** ARSENAL: it does not aim so much as decide which half of the field. */
export function presetArsenal() {
  const m = new Figure('ARSENAL', {
    scale: 1.3, core: 1.25, temper: 'heavy', stance: 0.65, leg: 3.4, neck: 2.35, chest: [2.5, 1.45, 2], pelvis: [1.5, 1.4, 1.5], broad: 1.55, arm: 2.1, girth: 1.3, head: 0.8, paint: [C.white, C.red],
  });
  m.torso('barrel').skirt('none').legs('block').arms('plain', 'pod', [gatling(E.FLAK), bazooka(E.GRENADE, { long: 1 })], [E.BARRAGE, E.CLUSTER]);
  m.back('racks', E.BOOST, { guns: [E.MISSILE, E.MISSILE] }).headed('bunker');
  m.plate(m.pack, 2, E.RELOADER, 0.7);
  return m.a;
}

/** SHOGUN: the arrows go first, and then it does. */
export function presetShogun() {
  const m = new Figure('SHOGUN', {
    scale: 1.5, core: 1.5, temper: 'heavy', hip: 0.65, stance: 0.62, leg: 3.8, knee: 0.35, neck: 2.5, chest: [2.1, 1.45, 1.6], broad: 1.4, girth: 1.1, head: 1, paint: [0x2c3a34, GOLD, C.black],
  });
  m.torso('laced').skirt('boards').legs('wide').arms('plain', 'sode', [katana(E.BLADE, { long: 3.6 }), null]);
  m.back('racks', E.BOOST, { guns: [E.BARRAGE, E.BARRAGE] }).headed('kabuto');
  m.plate(m.pack, 2, E.OPENER, 0.6);
  return m.a;
}

/** SENTINEL: it has been standing there since before there was a field. */
export function presetSentinel() {
  const m = new Figure('SENTINEL', {
    scale: 1.55, core: 1.5, temper: 'heavy', hip: 0.55, stance: 0.35, leg: 4.7, neck: 2.8, chest: [1.9, 1.5, 1.6], broad: 1.3, arm: 2.8, head: 0.8, paint: [C.white, C.teal],
  });
  m.torso('prow').skirt('tasset', 1.2).legs('flare').arms('flare', 'binder', [long(E.LASER, { long: 2.9 }), bare(E.REPULSE)]);
  m.back('plain', E.BOOST).headed('fin');
  m.plate(m.pack, 2, E.BEAMCOAT, 0.6);
  return m.a;
}

/** ATLAS: two rails, and shoulders that were made to put them on. */
export function presetAtlas() {
  const m = new Figure('ATLAS', {
    scale: 1.35, core: 1.25, temper: 'heavy', stance: 0.7, leg: 3.5, neck: 2.3, chest: [2.6, 1.5, 2], pelvis: [1.5, 1.4, 1.5], broad: 1.6, arm: 2.4, girth: 1.25, head: 0.85, paint: [SAND, C.teal],
  });
  m.torso('slab').skirt('plates').legs('block').arms('block', 'none', [fist(E.PILE), fist(E.MINE)]);
  m.back('cannons', E.BOOST, { guns: [E.RAILCANNON, E.RAILCANNON], long: 3.9, thick: 0.6, rise: 1.2 }).headed('bunker');
  m.plate(m.pack, 2, E.LONGBARREL, 0.7);
  return m.a;
}

/** ARCHON: whatever is under the robe, it is not feet. */
export function presetArchon() {
  const m = new Figure('ARCHON', {
    scale: 1.6, core: 1.5, temper: 'soldier', neck: 2.75, chest: [1.8, 1.4, 1.5], broad: 1.3, arm: 2.8, out: 0.75, girth: 0.95, head: 0.95, paint: [CREAM, GOLD, C.indigo],
  });
  m.torso('mantle').skirt('bell').arms('flare', 'tier', [spear(E.VORTEX, { long: 2.4, prongs: true }), bare(E.TIMEBOMB)]);
  // The robe goes on after the bell of it stops, in five, and none of them in step.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI;
    const p = (r, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
    const q = m.vane(m.pelvis, p(0.8, -1.5), p(1, -2.6), 0.1, { axis: 'x', amp: 5, freq: 0.45, phase: i * 0.2 });
    m.blade(q, p(0.75, -1.2), p(1.15, -4), [0.95, 0.3], i % 2 ? m.trim : m.main, 'HEM', p(1, 0));
  }
  m.back('halo', E.BOOST, { wide: 3 }).headed('hood');
  m.plate(m.pelvis, 3, E.FLOAT, 0.8);
  return m.a;
}

// ============================================================
//  HUGE
// ============================================================

/** EMPEROR: everybody else is standing too close. */
export function presetEmperor() {
  const m = new Figure('EMPEROR', {
    scale: 2.15, core: 2, temper: 'siege', hip: 0.62, stance: 0.45, leg: 4.2, neck: 2.75, chest: [2.2, 1.5, 1.8], broad: 1.5, arm: 2.7, girth: 1.1, head: 0.75, paint: [C.white, GOLD],
  });
  m.torso('ring').skirt('none').legs('knight').arms('flare', 'leaf', [great(E.SPLITTER, { long: 3.9 }), bare(E.ORBITAL)]);
  m.back('robe', E.BOOST, { long: 0.75, stiff: true }).headed('crown');
  m.plate(m.chest, 4, E.LASER, 0.7);
  m.plate(m.pack, 2, E.HIGHPOWER, 0.6);
  return m.a;
}

/** GIGAS: hands first. */
export function presetGigas() {
  const m = new Figure('GIGAS', {
    scale: 1.7, core: 1.75, temper: 'siege', stance: 0.75, leg: 3.4, neck: 2.35, chest: [2.9, 1.7, 2.1], pelvis: [1.6, 1.5, 1.6], broad: 1.85, arm: 2.9, out: 0.55, girth: 1.4, head: 0.7, paint: [MOSS, C.yellow],
  });
  m.torso('ring').skirt('none').legs('pillar').arms('block', 'round', [fist(E.FIST, { big: 1.6 }), fist(E.FIST, { big: 1.6 })]);
  m.back('twin', E.BOOST).headed('bunker');
  m.plate(m.chest, 4, E.SWEEP, 0.8);
  m.plate(m.pack, 2, E.BALLAST, 0.7);
  return m.a;
}

