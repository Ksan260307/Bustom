import * as THREE from 'three';
import { boxOf } from '../core/Assembly.js';
import { EQUIP, EQUIP_META, FACE_NORMAL } from '../core/constants.js';

// ============================================================
//  Kits : what else an opponent may turn up with.
//
//  Every machine a run sends had one gun, and always the same one. There are
//  fifty guns and a hundred plates now, and twenty-seven of the hundred and
//  fifty were ever met by anybody. So each of them has a second set, and a
//  run draws which of the two it is this time. See `waveSpecs`.
//
//    gun     what it fights with
//    lead    something it uses first, when it has it, and then goes back to
//            `gun`: put a wall up and shoot through it, get behind you and cut
//    taps    how often it presses in one burst, where a press is a shot and one
//            of them is not much
//    fits    plates that are not guns
//    style, range, habit   how it fights, where the new gun asks for that
//
//  Nothing in here is anything a player cannot have. The set is put on by
//  swapping plates that are already on the machine for others, through the
//  same calls the workbench makes and under the same limits, so what comes
//  at you can be built.
//
//  One of `fits` is always a light. Two machines that look the same and fight
//  differently would be a trick; this way there is something to see it by.
// ============================================================

/**
 * How far each of them wants to be. In SoloRun, REACH, by the same names, and
 * one more: what goes round a machine only works on whoever it is standing in.
 */
const TOUCH = 5;
const CONTACT = 12;
const CLOSE = 26;
const MID = 46;

const E = EQUIP;

export const KITS = {
  // ---- tiny
  gnat: { gun: E.BURST, fits: [E.AIRSTEP, E.STREAMER] },
  mite: { gun: E.BUBBLE, taps: 2, fits: [E.SKATE, E.CREST], range: CONTACT },
  spark: { gun: E.CHAIN, taps: 2, fits: [E.AIRCHARGE, E.BEACON] },
  tick: { gun: E.TIMEBOMB, fits: [E.QUICKDASH, E.BEACON], habit: 'steady' },
  quill: { gun: E.NEEDLE, fits: [E.GIANTKILLER, E.STREAMER] },

  // ---- small
  hopper: { gun: E.SPLITTER, taps: 2, fits: [E.TRAMPOLINE, E.DIVER, E.BOB, E.CREST] },
  dart: { gun: E.FLAK, taps: 5, fits: [E.CRUISER, E.HIVELOCITY, E.STREAMER] },
  scarab: { gun: E.FLAME, fits: [E.COUNTERSTEP, E.FRONTGUARD, E.SMOKER], range: CONTACT },
  pip: { gun: E.RAILCANNON, fits: [E.LONGBARREL, E.MARKSMAN, E.LAMP] },
  fang: { gun: E.BLADE, lead: E.WARP, fits: [E.BACKSTAB, E.SPRINT, E.STREAMER] },
  kasa: { gun: E.ORBITAL, lead: E.REPULSE, fits: [E.AIRBRAKE, E.LIFTER, E.AURA] },
  rota: { gun: E.SAWRING, fits: [E.GYRO, E.STRIDE, E.CREST], style: 'rusher', range: TOUCH },

  // ---- medium
  biped: { gun: E.BURST, lead: E.EMP, fits: [E.JUSTDODGE, E.QUICKDRAW, E.HATCH, E.AURA] },
  multileg: { gun: E.ROLLER, taps: 2, fits: [E.ABSORBER, E.EDGEGUARD, E.LAMP], habit: 'steady' },
  bits: { gun: E.BITS, fits: [E.OVERCLOCK, E.QUICKCHARGE, E.SHIVER, E.AURA] },
  lance: {
    gun: E.LANCE, fits: [E.LONGDASH, E.OVERBOOST, E.STREAMER], style: 'rusher', range: CONTACT, habit: 'steady',
  },
  turtle: { gun: E.MAGNUM, lead: E.WALL, fits: [E.BULKHEAD, E.CRUST, E.LAMP] },
  sagitta: { gun: E.BEAM, lead: E.MARKER, fits: [E.HIVELOCITY, E.RELOADER, E.BEACON], range: MID },
  triad: { gun: E.CHAIN, taps: 2, fits: [E.FLANKGUARD, E.SIPHON, E.CREST] },
  raptor: { gun: E.NAPALM, taps: 2, fits: [E.HIEXPLOSIVE, E.STARTER, E.SMOKER], range: CLOSE },
  naga: { gun: E.DRAIN, fits: [E.INFIGHTER, E.BLOODFUEL, E.SWING, E.AURA] },
  crane: { gun: E.FLAK, taps: 5, fits: [E.DOUBLEJUMP, E.AIRGUNNER, E.LAMP] },
  bias: { gun: E.BLADE, lead: E.PARRY, fits: [E.PAYBACK, E.SIDESTEP, E.CREST] },
  manus: { gun: E.FIST, fits: [E.BRUISER, E.HEAVYROUND, E.BEACON] },
  jester: { gun: E.REMOTE, fits: [E.BACKSTEP, E.AFTERIMAGE, E.OPENER, E.CREST], range: CONTACT },
  manta: { gun: E.SWEEP, fits: [E.GLIDER, E.REGENBRAKE, E.STREAMER], range: CLOSE },
  scorpio: { gun: E.NEEDLE, fits: [E.THORNS, E.CHOKE, E.BEACON], range: CLOSE, habit: 'steady' },

  // ---- large
  anvil: {
    gun: E.HAMMER, fits: [E.SPIKE, E.BALLAST, E.STOMP, E.SMOKER], range: CONTACT, habit: 'closer',
  },
  myriapod: { gun: E.BARRAGE, taps: 2, fits: [E.EXTRAMAG, E.REVERSER, E.REARGUARD, E.BEACON], range: CLOSE },
  titan: { gun: E.SPLITTER, fits: [E.STABILIZER, E.HIGHPOWER, E.LASTROUND, E.KICKBACK, E.SMOKER] },
  spider: { gun: E.FLAME, lead: E.FREEZE, fits: [E.ECOBOOST, E.RESERVE, E.CHASER, E.LAMP] },
  hauler: { gun: E.TIMEBOMB, taps: 2, fits: [E.AUTOBARRIER, E.RAPID, E.BLASTGUARD, E.BEACON], range: CLOSE },
  wyvern: {
    gun: E.FLAME, fits: [E.SKYHUNTER, E.LASTSTAND, E.HIGHPOWER, E.SMOKER], range: CONTACT, habit: 'steady',
  },
  asura: { gun: E.LANCE, fits: [E.BERSERK, E.KILLRUSH, E.STREAK, E.AURA] },
  brute: {
    gun: E.HAMMER, fits: [E.PHOENIX, E.SPRING, E.BRUISER, E.SMOKER], range: CONTACT, habit: 'closer',
  },
  gemini: { gun: E.SPREAD, lead: E.WARP, fits: [E.CONVERTER, E.DASHBOMB, E.BACKSTAB, E.STREAMER], habit: 'steady' },
  hydra: { gun: E.NAPALM, fits: [E.MENDER, E.SCAVENGER, E.THROB, E.THORNS, E.SMOKER] },
  izba: { gun: E.TURRET, fits: [E.BRACER, E.PULSE, E.AUTOBARRIER, E.LAMP], habit: 'planted' },

  // ---- huge
  colossus: {
    gun: E.BARRAGE, lead: E.REPULSE, fits: [E.STOMP, E.STABILIZER, E.HIGHPOWER, E.BULKHEAD, E.LAMP], taps: 2,
  },
  leviathan: {
    gun: E.SWEEP, fits: [E.BEAMCOAT, E.OVERBOOST, E.FRONTGUARD, E.LASTSTAND, E.CREST], range: CLOSE, habit: 'steady',
  },
  kraken: {
    gun: E.WHIP, fits: [E.LONGEDGE, E.THORNS, E.SIPHON, E.RATCHET, E.CREST], style: 'rusher', range: CONTACT,
  },
  tatsu: { gun: E.CHARGE, lead: E.CHAIN, fits: [E.AIRCHARGE, E.CRUISER, E.OVERCLOCK, E.STABILIZER, E.AURA], range: CLOSE },
  fortress: {
    gun: E.RAILCANNON, fits: [E.SOLAR, E.BRACER, E.STABILIZER, E.AUTOBARRIER, E.PISTON, E.LAMP], habit: 'planted',
  },
};

/**
 * What a machine is kept on the shelf as. The two sets are two machines: the
 * plates are built into it.
 */
export const buildKey = ({ preset, kit = false }) => (kit ? `${preset}+` : preset);
export const readKey = (key) => (key.endsWith('+') ? { preset: key.slice(0, -1), kit: true } : { preset: key, kit: false });

/** An entry of the roster, as it is with its other set on. */
export function kitted(entry) {
  const k = KITS[entry.preset];
  if (!k) return entry;
  const { gun, lead = null, taps = 1, style, range, habit } = k;
  return {
    ...entry, gun, lead, taps, style: style ?? entry.style, range: range ?? entry.range, habit: habit ?? entry.habit, kit: true,
  };
}

/**
 * Put the other set on.
 *
 * @param {import('../core/Assembly.js').Assembly} asm changed in place
 * @param {string} was the gun it fights with otherwise
 * @param {object} kit a row of KITS
 * @returns {string[]} whatever there was no place for, which is nothing
 */
export function outfit(asm, was, kit) {
  const guns = asm.equips().filter((p) => EQUIP_META[p.equipType].category === 'weapon');
  const left = [];
  for (const p of guns) if (p.equipType === was && !asm.setEquipType(p.id, kit.gun)) left.push(kit.gun);
  // Whatever else it carries is never fired by anybody: those are the places.
  const spare = guns.filter((p) => p.equipType !== kit.gun && p.equipType !== was);
  const size = guns[0]?.size ?? 0.5;
  const put = (type) => {
    // Something that moves a block goes on one with nothing else built on it:
    // it is an ornament, and not half of the machine.
    const moves = !!EQUIP_META[type].drives;
    const at = spare.findIndex((p) => !moves || isTip(asm, p.parent));
    if (at >= 0) {
      const [p] = spare.splice(at, 1);
      if (asm.setEquipType(p.id, type)) return;
      left.push(type);
      return;
    }
    const spot = moves ? null : openFace(asm, size);
    if (!spot || !asm.addEquipOnFace(spot.id, spot.face, type, { size })) left.push(type);
  };
  if (kit.lead) put(kit.lead);
  // Those first, because they are the ones that are particular about it.
  for (const type of kit.fits) if (EQUIP_META[type].drives) put(type);
  for (const type of kit.fits) if (!EQUIP_META[type].drives) put(type);
  return left;
}

/** Nothing but plates on it. */
const isTip = (asm, id) => asm.parts.get(id).children.every((c) => asm.parts.get(c).kind === 'equip');

/** On top for choice, then behind, then the sides. */
const FACES = [2, 5, 0, 1, 4, 3];

/**
 * Somewhere flat, big enough and not under anything, on the biggest block that
 * has any. As the machine stands before anything has moved.
 */
function openFace(asm, size) {
  const at = new Map();
  const boxes = [];
  const plates = [];
  asm.walk((p) => {
    const m = new THREE.Matrix4();
    // The first of them is not on anything.
    if (p.mount) {
      m.compose(new THREE.Vector3(...p.mount.pos), new THREE.Quaternion(...p.mount.rot), new THREE.Vector3(1, 1, 1));
      m.premultiply(at.get(p.parent));
    }
    at.set(p.id, m);
    if (p.kind === 'equip') plates.push({ where: new THREE.Vector3().setFromMatrixPosition(m), size: p.size });
    else if (p.kind !== 'bone') boxes.push({ p, box: boxOf(p), back: m.clone().invert() });
  });
  // The middle of it before anything it swings about.
  const hosts = boxes.map((o, i) => ({ ...o, i })).sort((a, b) => (b.p.kind === 'core') - (a.p.kind === 'core')
    || volume(b.box) - volume(a.box) || a.i - b.i);
  const v = new THREE.Vector3();
  const q = new THREE.Vector3();
  let fallback = null;
  for (const roomy of [0.95, 0.5]) {
    for (const { p, box } of hosts) {
      for (const face of FACES) {
        const n = FACE_NORMAL[face];
        const flat = Math.min(...[0, 1, 2].filter((i) => !n[i]).map((i) => box[i]));
        if (flat < size * roomy) continue;
        // Just off the surface, where the plate would be.
        v.set(...n.map((k, i) => k * (box[i] / 2 + 0.06))).applyMatrix4(at.get(p.id));
        if (plates.some((o) => o.where.distanceTo(v) < (o.size + size) * 0.5)) continue;
        fallback ??= { id: p.id, face };
        const under = boxes.some((o) => o.p !== p
          && q.copy(v).applyMatrix4(o.back).toArray().every((k, i) => Math.abs(k) < o.box[i] / 2));
        if (!under) return { id: p.id, face };
      }
    }
  }
  return fallback;
}
const volume = (b) => b[0] * b[1] * b[2];
