import { C } from './Frame.js';
import { Figure } from './Figure.js';
import { HOLD } from './Fittings.js';
import { EQUIP as E } from './constants.js';

// ============================================================
//  The line: machines with a head, two arms and two legs.
//
//  What anybody means by the word. Each is a few measurements, a way of
//  standing, and one thing it is for that can be seen from behind. What they
//  are put together out of is in Figure.js and Fittings.js, and nothing in
//  there is out of reach of the workbench.
//
//  Colours past the sixteen on the shelf are mixed here, the way the colour
//  box in the editor mixes them.
// ============================================================

const NAVY = 0x24407a;
const SKY = 0x7fb6e8;
const OLIVE = 0x6f7a45;
const SAND = 0xc9ae7c;
const WINE = 0x8e2a3c;
const GOLD = 0xd9a93a;
const MINT = 0x8fd6b8;
const PLUM = 0x5a3a72;
const SLATE = 0x46536a;
const RUST = 0xb4552e;
const CREAM = 0xf0e4c8;
const ICE = 0xbfe4f2;
const FOREST = 0x2f6b4a;
const CORAL = 0xf08a72;

const {
  rifle, long, gatling, shotgun, pistol, sword, katana, axe, spear, lance, scythe, hammer, shield, bow, flamer, claw, drill, fist, bare,
} = HOLD;

// ============================================================
//  TINY
// ============================================================

/** PICO: a whole machine, with all of its fingers, at a third the size. */
export function presetPico() {
  const m = new Figure('PICO', {
    scale: 0.5, core: 0.5, temper: 'scout', hip: 0.6, stance: 0.5, leg: 2.9, arm: 1.9, neck: 2.2, chest: [2.1, 1.2, 1.7],
    girth: 1.2, head: 1.8, paint: [C.yellow, C.black],
  });
  m.torso('hero').skirt('none').legs('plain').arms('plain', 'round', [rifle(E.SHOT, { long: 1.4, wide: 0.5 }), null]);
  m.back('plain', E.BOOST).headed('visor');
  m.plate(m.pack, 2, E.SPRINT, 0.9);
  return m.a;
}

/** SPRITE: four wings and a needle, and it does not come down. */
export function presetSprite() {
  const m = new Figure('SPRITE', {
    scale: 0.55, core: 0.5, temper: 'scout', hip: 0.45, stance: 0.1, leg: 3.8, knee: 0.1, ankle: -0.4, arm: 2, out: 0.7, neck: 2.4, broad: 1, chest: [1.5, 1.2, 1.3],
    pelvis: [1.2, 1.2, 1.2], girth: 0.85, head: 1.4, paint: [MINT, C.white],
  });
  m.torso('slim').skirt('none').legs('blade').arms('slim', 'none', [spear(E.NEEDLE, { long: 2.2 }), null]);
  m.back('cross', E.BOOST, { long: 4 }).headed('fin');
  m.plate(m.pelvis, 3, E.FLOAT, 1.2);
  return m.a;
}

// ============================================================
//  SMALL
// ============================================================

/** GRUNT: there are a great many of these, and they all have the same gun. */
export function presetGrunt() {
  const m = new Figure('GRUNT', {
    scale: 0.66, core: 0.75, temper: 'soldier', stance: 0.45, leg: 3.5, neck: 2.4, chest: [2.1, 1.3, 1.7], pelvis: [1.4, 1.4, 1.4], girth: 1.15, head: 1.15, paint: [OLIVE, C.steel],
  });
  m.torso('barrel').skirt('plates').legs('plain').arms('plain', 'round', [gatling(E.GATLING), null]);
  m.back('plain', E.BOOST).headed('mono');
  m.plate(m.pack, 2, E.RAPID, 0.6);
  return m.a;
}

/** ROOK: a door with somebody behind it. */
export function presetRook() {
  const m = new Figure('ROOK', {
    scale: 0.57, core: 0.75, temper: 'soldier', stance: 0.6, leg: 3, neck: 2.2, chest: [2.3, 1.3, 1.8], pelvis: [1.6, 1.4, 1.6], broad: 1.4, girth: 1.3, head: 1.15, paint: [SLATE, C.yellow],
  });
  m.torso('slab').skirt('none').legs('block').arms('block', 'box', [shotgun(E.SPREAD), shield(E.SHIELD, { shape: 'tower' })]);
  m.back('plain', E.BOOST).headed('bunker');
  m.plate(m.pack, 2, E.FRONTGUARD, 0.7);
  return m.a;
}

/** SABRE: one thin sword, and quick feet to get out of the way on. */
export function presetSabre() {
  const m = new Figure('SABRE', {
    scale: 0.76, core: 0.75, temper: 'scout', hip: 0.5, stance: 0.35, leg: 4.2, neck: 2.5, chest: [1.7, 1.25, 1.4], pelvis: [1.25, 1.25, 1.25], broad: 1.1, arm: 2.5, paint: [C.white, WINE],
  });
  m.torso('slim').skirt('coat').legs('blade').arms('blade', 'wing', [sword(E.BLADE, { long: 3.2, wide: 0.4 }), bare(E.PARRY)]);
  m.back('plain', E.BOOST).headed('helm');
  m.plate(m.pack, 2, E.BACKSTEP, 0.7);
  return m.a;
}

/** KAGE: you find out it was behind you from the noise. */
export function presetKage() {
  const m = new Figure('KAGE', {
    scale: 0.74, core: 0.75, temper: 'scout', hip: 0.55, stance: 0.55, leg: 3.9, knee: 0.4, ankle: -0.3, neck: 2.4, chest: [1.8, 1.2, 1.4], pelvis: [1.3, 1.25, 1.3], broad: 1.15, paint: [PLUM, C.red, C.black],
  });
  m.torso('laced').skirt('none').legs('blade').arms('slim', 'none', [katana(E.BLADE, { long: 2.4 }), claw(E.WARP, { long: 1 })]);
  m.back('sheaths', E.BOOST).headed('hood');
  // A scarf: two ends of it, one behind the other.
  const q = m.vane(m.chest, [0.2, 2.35, -0.55], [0.5, 2.3, -1.6], 0.09, { axis: 'x', amp: 7, freq: 0.9 });
  m.blade(q, [0.1, 2.4, -0.4], [0.75, 2.3, -2.3], [0.25, 0.5], C.red, 'SCARF');
  const w = m.vane(q, [0.55, 2.3, -1.7], [0.7, 2.1, -2.7], 0.08, { axis: 'x', amp: 11, freq: 0.9, phase: 0.2 });
  m.blade(w, [0.5, 2.35, -1.5], [0.95, 1.9, -3.4], [0.25, 0.4], C.red, 'SCARF');
  m.plate(m.pack, 2, E.AFTERIMAGE, 0.6);
  return m.a;
}

/** KITE: more wing than machine, and it lands on its feet anyway. */
export function presetKite() {
  const m = new Figure('KITE', {
    scale: 0.72, core: 0.75, temper: 'scout', hip: 0.5, stance: 0.3, leg: 3.9, neck: 2.45, chest: [1.7, 1.2, 1.5], pelvis: [1.3, 1.25, 1.3], broad: 1.15, paint: [SKY, C.white],
  });
  m.torso('jet').skirt('none').legs('jet').arms('plain', 'none', [rifle(E.BEAM), rifle(E.BEAM)]);
  m.back('delta', E.BOOST, { span: 3.8, rise: 0.8 }).headed('hawk');
  m.plate(m.pack, 2, E.GLIDER, 0.7);
  return m.a;
}

/** SWIFT: it has somewhere else to be. */
export function presetSwift() {
  const m = new Figure('SWIFT', {
    scale: 0.72, core: 0.75, temper: 'scout', hip: 0.55, stance: 0.4, leg: 4.3, knee: 0.45, ankle: -0.3, neck: 2.3, chest: [1.7, 1.15, 1.5], pelvis: [1.3, 1.25, 1.3], broad: 1.1, arm: 2.1, paint: [CORAL, C.white],
  });
  m.torso('prow').skirt('none').legs('jet').arms('slim', 'jet', [pistol(E.BURST), pistol(E.SHOT)]);
  m.back('twin', E.BOOST).headed('visor');
  // It skates. A blade under each foot says so.
  m.plate(m.pack, 2, E.SKATE, 0.7);
  return m.a;
}

/** RANGER: green, quiet, and a long way off. */
export function presetRanger() {
  const m = new Figure('RANGER', {
    scale: 0.74, core: 0.75, temper: 'scout', hip: 0.52, stance: 0.4, leg: 4.1, neck: 2.45, chest: [1.7, 1.2, 1.4], pelvis: [1.3, 1.25, 1.3], broad: 1.1, out: 0.55, paint: [FOREST, SAND],
  });
  m.torso('prow').skirt('tasset').legs('plain').arms('slim', ['leaf', 'none'], [bare(E.REMOTE), bow(E.CHARGE)]);
  m.back('cape', E.BOOST, { long: 0.7 }).headed('hood');
  m.plate(m.pack, 2, E.QUICKCHARGE, 0.6);
  return m.a;
}

/** WARDEN: a lamp on its head, and you had better stop when it goes on. */
export function presetWarden() {
  const m = new Figure('WARDEN', {
    scale: 0.66, core: 0.75, temper: 'soldier', stance: 0.45, leg: 3.7, neck: 2.4, chest: [2, 1.25, 1.6], pelvis: [1.4, 1.4, 1.4], girth: 1.1, head: 1.1, paint: [C.white, NAVY],
  });
  m.torso('hero').skirt('plates').legs('plain').arms('plain', 'round', [pistol(E.MAGNUM), shield(E.SHIELD, { shape: 'round' })]);
  m.back('plain', E.BOOST).headed('dome');
  m.plate(m.pack, 2, E.COUNTERSTEP, 0.6);
  return m.a;
}

/** MASON: it was built to dig, and nobody has told it that this is a war. */
export function presetMason() {
  const m = new Figure('MASON', {
    scale: 0.62, core: 0.75, temper: 'soldier', stance: 0.55, leg: 3.1, neck: 2.25, chest: [2.2, 1.3, 1.8], pelvis: [1.5, 1.4, 1.5], broad: 1.35, girth: 1.2, head: 1.15, paint: [C.yellow, C.black],
  });
  m.torso('slab').skirt('none').legs('pillar').arms('plain', 'box', [drill(E.PILE), claw(E.ROLLER)]);
  m.back('tanks', E.BOOST).headed('goggle');
  m.plate(m.pack, 2, E.BRACER, 0.7);
  return m.a;
}

/** MERCY: it mends, and it would rather you did not get up. */
export function presetMercy() {
  const m = new Figure('MERCY', {
    scale: 0.76, core: 0.75, temper: 'soldier', hip: 0.5, stance: 0.25, leg: 4, neck: 2.5, chest: [1.7, 1.25, 1.4], pelvis: [1.25, 1.25, 1.25], broad: 1.1, paint: [C.white, C.pink],
  });
  m.torso('ring').skirt('tasset', 1.15).legs('flare').arms('flare', 'round', [pistol(E.BUBBLE), bare(E.FREEZE)]);
  m.back('halo', E.BOOST, { wide: 2 }).headed('visor');
  m.plate(m.pelvis, 5, E.MENDER, 0.7);
  return m.a;
}

/** JOLT: do not stand next to anybody. */
export function presetJolt() {
  const m = new Figure('JOLT', {
    scale: 0.72, core: 0.75, temper: 'scout', hip: 0.55, stance: 0.55, leg: 3.8, knee: 0.35, neck: 2.35, chest: [1.9, 1.2, 1.5], pelvis: [1.3, 1.25, 1.3], broad: 1.2, paint: [C.indigo, C.yellow],
  });
  m.torso('ring').skirt('none').legs('blade').arms('blade', 'spike', [claw(E.CHAIN), claw(E.EMP)]);
  m.back('fan', E.BOOST, { n: 2, long: 2 }).headed('fin');
  m.plate(m.pack, 2, E.OVERCLOCK, 0.6);
  return m.a;
}

/** HOPLITE: a spear, a round shield, and a row of friends that is not here. */
export function presetHoplite() {
  const m = new Figure('HOPLITE', {
    scale: 0.7, core: 0.75, temper: 'soldier', hip: 0.55, stance: 0.5, leg: 3.8, neck: 2.45, chest: [1.9, 1.25, 1.5], pelvis: [1.35, 1.25, 1.35], broad: 1.2, paint: [0xb87a3c, C.red],
  });
  m.torso('cuirass').skirt('boards').legs('knight').arms('plain', 'leaf', [spear(E.LANCE), shield(E.SHIELD, { shape: 'round', big: 1.1 })]);
  m.back('plain', E.BOOST).headed('helm');
  m.plate(m.pack, 2, E.OPENER, 0.6);
  return m.a;
}

// ============================================================
//  MEDIUM
// ============================================================

/** PALADIN: a sword, a shield, and a plume so that they can see it coming. */
export function presetPaladin() {
  const m = new Figure('PALADIN', {
    stance: 0.42, neck: 2.6, chest: [2, 1.3, 1.7], broad: 1.3, girth: 1.05, paint: [C.white, C.blue],
  });
  m.torso('cuirass').skirt('faulds').legs('knight').arms('flare', 'tier', [sword(E.BLADE), shield(E.SHIELD)]);
  m.back('plain', E.BOOST).headed('helm');
  const q = m.vane(m.chest, [0, 2.3, -0.9], [0, 1.3, -1.35], 0.1, { axis: 'x', amp: 4, freq: 0.5 });
  m.blade(q, [0, 2.7, -0.85], [0, -2.9, -2.3], [2, 0.25], C.blue, 'CAPE');
  m.plate(m.pack, 2, E.EDGEGUARD, 0.6);
  return m.a;
}

/** RONIN: lacquer and horsehair, and four cuts. */
export function presetRonin() {
  const m = new Figure('RONIN', {
    hip: 0.65, stance: 0.6, leg: 3.8, knee: 0.35, neck: 2.5, chest: [1.9, 1.35, 1.5], broad: 1.3, paint: [WINE, GOLD, C.black],
  });
  m.torso('laced').skirt('boards').legs('wide').arms('plain', 'sode', [katana(E.BLADE), bare(E.WAVE)]);
  m.back('banner', E.BOOST).headed('kabuto');
  m.plate(m.pack, 2, E.COUNTERSTEP, 0.6);
  return m.a;
}

/** MARSHAL: the one the others are looking at. */
export function presetMarshal() {
  const m = new Figure('MARSHAL', {
    hip: 0.58, stance: 0.38, leg: 4.3, neck: 2.65, chest: [2, 1.3, 1.6], broad: 1.3, paint: [NAVY, GOLD],
  });
  m.torso('hero').skirt('tasset').legs('blade').arms('plain', 'wing', [rifle(E.BEAM), pistol(E.MARKER)]);
  m.back('delta', E.BOOST).headed('crest');
  m.plate(m.pack, 2, E.HIGHPOWER, 0.6);
  return m.a;
}

/** VULCAN: two of everything that goes round. */
export function presetVulcan() {
  const m = new Figure('VULCAN', {
    scale: 0.94, temper: 'heavy', stance: 0.6, leg: 3.4, neck: 2.4, chest: [2.4, 1.4, 1.9], pelvis: [1.4, 1.35, 1.4], broad: 1.5, arm: 2.2, girth: 1.25, paint: [FOREST, C.orange],
  });
  m.torso('barrel').skirt('none').legs('block').arms('plain', 'box', [gatling(E.GATLING), gatling(E.FLAK)]);
  m.back('tanks', E.BOOST).headed('goggle');
  m.plate(m.pack, 2, E.EXTRAMAG, 0.6);
  return m.a;
}

/** SCOPE: a rifle with a machine to carry it. */
export function presetScope() {
  const m = new Figure('SCOPE', {
    hip: 0.55, stance: 0.4, leg: 4.4, neck: 2.5, chest: [1.7, 1.2, 1.4], broad: 1.1, arm: 2.5, girth: 0.9, paint: [SAND, C.brown],
  });
  m.torso('prow').skirt('none').legs('plain').arms('slim', ['binder', 'leaf'], [long(E.RAILCANNON), bare(E.NEEDLE)]);
  m.back('gun', E.BOOST, { gun: E.SNIPER, long: 2, side: -1 }).headed('lens');
  m.plate(m.pelvis, 5, E.MARKSMAN, 0.6);
  return m.a;
}

/** MAUL: it only has the one idea. */
export function presetMaul() {
  const m = new Figure('MAUL', {
    scale: 0.9, temper: 'heavy', stance: 0.65, leg: 3.4, neck: 2.35, chest: [2.6, 1.5, 1.9], pelvis: [1.4, 1.4, 1.4], broad: 1.6, arm: 2.6, girth: 1.35, paint: [C.orange, C.steel],
  });
  m.torso('slab').skirt('none').legs('pillar').arms('block', 'spike', [hammer(E.HAMMER), fist(E.REPULSE)]);
  m.back('twin', E.BOOST).headed('ram');
  m.plate(m.pack, 2, E.BOOST, 0.8);
  return m.a;
}

/** WRAITH: a coat, a hood, and something long and curved. */
export function presetWraith() {
  const m = new Figure('WRAITH', {
    temper: 'scout', hip: 0.45, stance: 0.15, leg: 4.3, knee: 0.15, ankle: -0.35, neck: 2.7, chest: [1.6, 1.3, 1.3], broad: 1.15, arm: 2.8, girth: 0.85, paint: [0x3a3350, C.violet, C.black, C.steel],
  });
  m.torso('mantle').skirt('coat', 1.25).legs('blade').arms('blade', 'none', [scythe(E.WAVE), claw(E.DRAIN)]);
  m.back('robe', E.BOOST, { long: 1.05 }).headed('hood');
  m.plate(m.pelvis, 3, E.FLOAT, 0.7);
  return m.a;
}

/** HUSSAR: feathers up its back, and it is coming this way. */
export function presetHussar() {
  const m = new Figure('HUSSAR', {
    hip: 0.55, stance: 0.4, leg: 4.2, neck: 2.6, chest: [1.9, 1.3, 1.6], broad: 1.25, paint: [C.red, C.white],
  });
  m.torso('cuirass').skirt('tasset').legs('knight').arms('flare', 'leaf', [lance(E.LANCE, { long: 3.6 }), bare(E.SHOT)]);
  m.back('fan', E.BOOST, { n: 3, long: 3.4, wide: 0.9 }).headed('crown');
  m.plate(m.pack, 2, E.CHASER, 0.6);
  return m.a;
}

/** BASTION: a wall, and if that is not enough it puts up another one. */
export function presetBastion() {
  const m = new Figure('BASTION', {
    scale: 0.95, temper: 'heavy', stance: 0.65, leg: 3.4, neck: 2.35, chest: [2.5, 1.45, 1.9], pelvis: [1.4, 1.4, 1.4], broad: 1.5, girth: 1.2, paint: [C.steel, C.teal],
  });
  m.torso('slab').skirt('plates').legs('block').arms('plain', 'none', [shield(E.WALL, { shape: 'tower' }), shield(E.SHIELD, { shape: 'tower' })]);
  m.back('cannons', E.BOOST, { guns: [E.GRENADE, E.SHOT], long: 2.2 }).headed('bunker');
  m.plate(m.pack, 2, E.BULKHEAD, 0.7);
  return m.a;
}

/** CORSAIR: an axe, a very large pistol, and no manners at all. */
export function presetCorsair() {
  const m = new Figure('CORSAIR', {
    hip: 0.58, stance: 0.5, leg: 4, neck: 2.5, chest: [2, 1.3, 1.6], broad: 1.3, girth: 1.05, paint: [C.black, C.red, C.dark, GOLD],
  });
  m.torso('mantle').skirt('coat').legs('flare').arms('plain', ['spike', 'leaf'], [axe(E.ANCHOR), pistol(E.MAGNUM)]);
  m.back('plain', E.BOOST).headed('mono', true);
  m.plate(m.pack, 2, E.KILLRUSH, 0.6);
  m.plate(m.chest, 5, E.TANK, 0.6);
  return m.a;
}

/** IGNIS: two bottles, one nozzle, and no sense of proportion. */
export function presetIgnis() {
  const m = new Figure('IGNIS', {
    stance: 0.5, leg: 3.8, neck: 2.45, chest: [2.1, 1.3, 1.7], broad: 1.3, girth: 1.1, paint: [C.red, C.yellow],
  });
  m.torso('barrel').skirt('tasset').legs('flare').arms('flare', 'round', [flamer(E.FLAME), bare(E.NAPALM)]);
  m.back('tanks', E.BOOST).headed('oni');
  m.plate(m.pack, 2, E.BLASTGUARD, 0.6);
  return m.a;
}

/** GLACIER: it grew. Nobody is sure that it has stopped. */
export function presetGlacier() {
  const m = new Figure('GLACIER', {
    stance: 0.5, leg: 3.9, neck: 2.5, chest: [2, 1.3, 1.6], broad: 1.3, girth: 1.05, paint: [ICE, C.blue],
  });
  m.torso('prow').skirt('tasset').legs('blade').arms('blade', 'none', [claw(E.FREEZE), claw(E.SPLITTER)]);
  m.back('plain', E.BOOST).headed('crown');
  // Out of one shoulder a good deal more than out of the other.
  for (const [x, y, z, l, c] of [[1.2, 2.2, -0.2, 2.6, ICE], [1.45, 2, 0.15, 1.9, C.blue], [1.5, 1.9, -0.45, 1.6, ICE], [-1.25, 2.1, -0.1, 1.5, ICE], [-1.45, 1.95, 0.2, 1.1, C.blue]]) {
    const s = Math.sign(x);
    m.blade(m.chest, [x - s * 0.3, y - 0.4, z], [x + s * l * 0.42, y + l * 0.85, z * 2.2 - 0.2], [0.6, 0.6], c === ICE ? m.main : c, 'CRYSTAL');
  }
  m.plate(m.pack, 2, E.THORNS, 0.6);
  return m.a;
}

/** TEMPEST: the storm is in the ring. */
export function presetTempest() {
  const m = new Figure('TEMPEST', {
    hip: 0.55, stance: 0.45, leg: 4.2, neck: 2.6, chest: [2, 1.35, 1.6], broad: 1.3, paint: [C.teal, C.yellow],
  });
  m.torso('ring').skirt('tasset').legs('jet').arms('flare', 'jet', [spear(E.CHAIN, { prongs: false }), bare(E.VORTEX)]);
  m.back('halo', E.BOOST, { wide: 2.8 }).headed('fin');
  m.plate(m.pelvis, 5, E.AIRSTEP, 0.6);
  return m.a;
}

/** SERAPH: six wings, and it looks down on you from inside them. */
export function presetSeraph() {
  const m = new Figure('SERAPH', {
    temper: 'scout', hip: 0.48, stance: 0.15, leg: 4.5, knee: 0.15, ankle: -0.35, neck: 2.65, chest: [1.7, 1.25, 1.4], broad: 1.15, arm: 2.5, girth: 0.9, paint: [C.white, GOLD],
  });
  m.torso('slim').skirt('tasset', 1.2).legs('blade').arms('blade', 'leaf', [bare(E.LASER), bare(E.BITS)]);
  m.back('fan', E.BOOST, { n: 3, long: 4.4, wide: 1.1 }).headed('crest');
  m.plate(m.pelvis, 3, E.FLOAT, 0.7);
  return m.a;
}

/** ECLIPSE: what is behind it is brighter than it is. */
export function presetEclipse() {
  const m = new Figure('ECLIPSE', {
    hip: 0.55, stance: 0.35, leg: 4.3, neck: 2.6, chest: [1.9, 1.3, 1.5], broad: 1.25, paint: [0x2c3350, GOLD, C.black],
  });
  m.torso('prow').skirt('coat').legs('knight').arms('blade', 'wing', [bare(E.SAWRING), bare(E.ORBITAL)]);
  m.back('halo', E.BOOST, { wide: 3.6 }).headed('jackal');
  m.plate(m.pelvis, 5, E.JUSTDODGE, 0.6);
  return m.a;
}

/** HOWITZER: legs that fold the wrong way, so that the guns do not have to move. */
export function presetHowitzer() {
  const m = new Figure('HOWITZER', {
    temper: 'heavy', hip: 0.75, stance: 0.45, leg: 3.9, knee: -0.75, ankle: 0.2, neck: 2.2, chest: [2.2, 1.3, 2], pelvis: [1.4, 1.3, 1.4], broad: 1.35, arm: 1.9, girth: 1.1, paint: [OLIVE, RUST],
  });
  m.torso('slab').skirt('none').legs('bird').arms('block', 'none', [shotgun(E.SPREAD), null]);
  m.back('cannons', E.BOOST, { guns: [E.GRENADE, E.BARRAGE], long: 3.4, thick: 0.65, rise: 1.15 }).headed('lens');
  m.plate(m.pack, 2, E.BRACER, 0.7);
  return m.a;
}

/** BOXER: nothing up its sleeves, because there would not be room. */
export function presetBoxer() {
  const m = new Figure('BOXER', {
    stance: 0.55, leg: 3.8, knee: 0.35, neck: 2.4, chest: [2.3, 1.3, 1.6], broad: 1.4, arm: 2.2, girth: 1.1, paint: [C.blue, C.red],
  });
  m.torso('slab').skirt('tasset', 0.7).legs('plain').arms('plain', 'round', [fist(E.FIST, { big: 1.35 }), fist(E.BLADE, { big: 1.35 })]);
  m.back('twin', E.BOOST).headed('goggle');
  m.plate(m.pack, 2, E.QUICKDASH, 0.7);
  return m.a;
}

/** ORACLE: it does not look at you, it looks at everything. */
export function presetOracle() {
  const m = new Figure('ORACLE', {
    stance: 0.35, leg: 4, neck: 2.5, chest: [1.9, 1.3, 1.6], broad: 1.2, paint: [CREAM, C.teal],
  });
  m.torso('mantle').skirt('faulds').legs('flare').arms('flare', 'tier', [rifle(E.TURRET), bare(E.ORBITAL)]);
  m.back('radome', E.BOOST).headed('lens');
  m.plate(m.pack, 3, E.MARKSMAN, 0.6);
  return m.a;
}

/** TRIDENT: out of the sea, and not pleased about the walk. */
export function presetTrident() {
  const m = new Figure('TRIDENT', {
    hip: 0.55, stance: 0.45, leg: 4, neck: 2.5, chest: [2, 1.35, 1.6], broad: 1.3, girth: 1.05, paint: [0x1f6f8b, C.pink],
  });
  m.torso('jet').skirt('none').legs('blade').arms('blade', 'wing', [spear(E.SWEEP, { prongs: true }), bare(E.BUBBLE)]);
  m.back('cross', E.BOOST, { long: 2.4 }).headed('hawk');
  m.plate(m.pack, 2, E.AIRBRAKE, 0.6);
  return m.a;
}
