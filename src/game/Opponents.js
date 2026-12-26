import { EQUIP as E } from '../core/constants.js';

// ============================================================
//  Who a run sends, and how each of them fights.
//
//  A row a machine. Out of SoloRun.js, which is the rules, because there are
//  ninety-nine of these now and one set of rules.
// ============================================================

/** The opponents a wave is built from, in the order they get mixed in. */
/**
 * Everything a run can send at you, and how each one fights.
 *
 * The ranges are spread on purpose. Ten weapons with ten different reaches
 * mean nothing while every opponent stands at the same twenty-odd metres:
 * one gun answers all of them and the rack is decoration. Something that
 * comes right in cannot be dealt with by a weapon that only works at
 * distance, and something that stays out past forty is out of reach of
 * anything short — so what is in your hand becomes a question with an
 * answer.
 *
 * `size` is the machine's class, and it is what a run escalates ALONG: the
 * first waves are drones, the last are siege frames. Numbers alone make a
 * fight longer; a thing twice your height makes it different.
 */
/**
 * How far an opponent wants to be, in metres.
 *
 * Four distances, not twenty. The arenas are built from four widths of
 * cover on a stated principle — "a place built from four sizes reads as
 * somewhere that was built; one where every piece is its own width reads
 * as rubble" — and the opposition was carrying eighteen different numbers
 * across twenty machines, which is rubble by the project's own measure.
 *
 * These are the four distances the weapon table actually has opinions
 * about, so an opponent's range now says which kind of fight it wants
 * rather than being a number somebody picked.
 */
export const REACH = {
  /** Inside a blade or a magnum. It has to touch you. */
  contact: 12,
  /** Shotgun distance: close enough that a spread still lands whole. */
  close: 26,
  /** Where a rifle is the better gun and the falloff weapons are not. */
  mid: 46,
  /** Out where only the long guns reach, and the sniper is worth carrying. */
  far: 90,
};

/*
 * ---- who turns up
 *
 * This listed twenty machines while the roster held twenty-three. QUILL,
 * ANVIL and MYRIAPOD were added to show what the core slider and the build
 * budget actually mean, and then never appeared in the one place a player
 * would meet them — so the two machines built to demonstrate an axis could
 * only be looked at, never fought.
 *
 * Also: `style` was ten orbiters out of twenty. Half the opposition moved
 * the same way while every one of them had a different machine and a
 * different distance, which is variety spent on the axis nobody reads and
 * withheld from the one everybody does.
 *
 * ---- and which gun it turns up holding
 *
 * `gun` is written down because an opponent never picks a weapon: what it is
 * sent with is the whole of what it shoots. That used to be
 * "the first plate on the machine", which nobody had chosen — it was the order
 * the parts happened to be bolted on. So rebuilding the presets, all
 * twenty-four there were, for their looks quietly re-armed the opposition. Measured, one at a time for
 * a minute against something that keeps moving and never shoots back:
 *
 *   HAULER     sniper to spread, which stops at 49 m, on a machine that
 *              stands at 90: 463 damage a minute to none at all
 *   COLOSSUS   gatling to shield: 810 to none, from the biggest thing there is
 *   TITAN      missiles to spread: 1183 to 56
 *
 * TURTLE had been holding up its shield since before any of that, and had
 * never fired a shot in a run. It has the magnum it was given the magnum for.
 *
 * A preset may be rebuilt as often as anybody likes now. What this list says
 * it fights with is what it fights with.
 *
 * Each of them has another set as well, with another gun in it, and plates.
 * That is KITS, in Kits.js, and `kitChance` below is how often.
 */
const NAMED = { hopper: 'POGO', biped: 'STRIDER', multileg: 'CRAWLER', bits: 'FUNNEL' };

/** One row: which, holding what, moving how, from how far, and when it shoots. */
const comes = (size, preset, gun, style, range, habit, more = {}) => ({
  preset, size, gun, style, range: REACH[range], habit, label: NAMED[preset] ?? preset.toUpperCase(), ...more,
});

export const OPPONENTS = [
  // ---- tiny: fast, fragile, and they arrive in numbers
  comes('tiny', 'gnat', E.SHOT, 'flyer', 'close', 'steady'),
  comes('tiny', 'mite', E.SHOT, 'orbit', 'close', 'steady'),
  comes('tiny', 'spark', E.LASER, 'flyer', 'close', 'salvo'),
  comes('tiny', 'tick', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('tiny', 'quill', E.MAGNUM, 'rusher', 'close', 'peak'),
  comes('tiny', 'pico', E.SHOT, 'orbit', 'close', 'steady'),
  comes('tiny', 'sprite', E.NEEDLE, 'flyer', 'close', 'steady'),
  comes('tiny', 'wasp', E.NEEDLE, 'flyer', 'close', 'salvo'),
  comes('tiny', 'pawn', E.SHOT, 'orbit', 'close', 'steady'),
  comes('tiny', 'hob', E.BLADE, 'rusher', 'contact', 'closer'),

  // ---- small
  comes('small', 'hopper', E.BEAM, 'flyer', 'mid', 'peak'),
  comes('small', 'dart', E.BEAM, 'flyer', 'mid', 'steady'),
  comes('small', 'scarab', E.GATLING, 'orbit', 'close', 'steady'),
  comes('small', 'pip', E.SNIPER, 'orbit', 'far', 'salvo'),
  comes('small', 'fang', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('small', 'kasa', E.ORBITAL, 'flyer', 'mid', 'steady'),
  comes('small', 'rota', E.CHAKRAM, 'orbit', 'close', 'steady'),
  comes('small', 'grunt', E.GATLING, 'orbit', 'close', 'steady'),
  comes('small', 'rook', E.SPREAD, 'rusher', 'close', 'steady'),
  comes('small', 'sabre', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('small', 'kage', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('small', 'kite', E.BEAM, 'flyer', 'mid', 'steady'),
  comes('small', 'swift', E.BURST, 'orbit', 'close', 'steady'),
  comes('small', 'ranger', E.CHARGE, 'orbit', 'mid', 'salvo'),
  comes('small', 'warden', E.MAGNUM, 'rusher', 'close', 'steady'),
  comes('small', 'mason', E.PILE, 'rusher', 'contact', 'closer'),
  comes('small', 'mercy', E.BUBBLE, 'orbit', 'contact', 'steady', { taps: 2 }),
  comes('small', 'jolt', E.CHAIN, 'rusher', 'close', 'steady', { taps: 2 }),
  comes('small', 'hoplite', E.LANCE, 'rusher', 'contact', 'steady'),
  comes('small', 'harrier', E.MISSILE, 'flyer', 'mid', 'salvo'),
  comes('small', 'dune', E.GATLING, 'orbit', 'close', 'steady'),
  comes('small', 'sled', E.BEAM, 'orbit', 'mid', 'steady'),

  // ---- medium: the scale everything else is read against
  comes('medium', 'biped', E.LASER, 'orbit', 'close', 'steady'),
  comes('medium', 'multileg', E.MISSILE, 'rusher', 'contact', 'closer'),
  comes('medium', 'bits', E.BEAM, 'flyer', 'mid', 'salvo'),
  comes('medium', 'lance', E.SNIPER, 'orbit', 'mid', 'salvo'),
  comes('medium', 'turtle', E.MAGNUM, 'rusher', 'close', 'steady'),
  comes('medium', 'sagitta', E.SNIPER, 'orbit', 'far', 'salvo'),
  comes('medium', 'triad', E.LASER, 'orbit', 'close', 'steady'),
  comes('medium', 'raptor', E.GRENADE, 'rusher', 'close', 'salvo'),
  comes('medium', 'naga', E.BEAM, 'rusher', 'close', 'steady'),
  comes('medium', 'crane', E.SHOT, 'orbit', 'mid', 'peak'),
  comes('medium', 'bias', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('medium', 'manus', E.WAVE, 'orbit', 'close', 'steady'),
  comes('medium', 'jester', E.BOUNCER, 'orbit', 'close', 'steady'),
  comes('medium', 'manta', E.MINE, 'flyer', 'contact', 'steady'),
  comes('medium', 'scorpio', E.PILE, 'rusher', 'contact', 'closer'),
  comes('medium', 'paladin', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('medium', 'ronin', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('medium', 'marshal', E.BEAM, 'orbit', 'mid', 'steady'),
  comes('medium', 'vulcan', E.GATLING, 'orbit', 'close', 'steady'),
  comes('medium', 'scope', E.SNIPER, 'orbit', 'far', 'salvo'),
  comes('medium', 'maul', E.HAMMER, 'rusher', 'contact', 'closer'),
  comes('medium', 'wraith', E.WAVE, 'rusher', 'close', 'steady'),
  comes('medium', 'hussar', E.LANCE, 'rusher', 'contact', 'steady'),
  comes('medium', 'bastion', E.GRENADE, 'orbit', 'close', 'planted'),
  comes('medium', 'corsair', E.ANCHOR, 'rusher', 'close', 'closer'),
  comes('medium', 'ignis', E.FLAME, 'rusher', 'contact', 'steady'),
  comes('medium', 'glacier', E.SPLITTER, 'orbit', 'close', 'steady', { taps: 2 }),
  comes('medium', 'tempest', E.CHAIN, 'orbit', 'close', 'steady', { taps: 2 }),
  comes('medium', 'seraph', E.LASER, 'flyer', 'close', 'salvo'),
  comes('medium', 'eclipse', E.ORBITAL, 'orbit', 'mid', 'steady'),
  comes('medium', 'howitzer', E.GRENADE, 'orbit', 'close', 'salvo'),
  comes('medium', 'boxer', E.FIST, 'rusher', 'close', 'steady'),
  comes('medium', 'oracle', E.TURRET, 'orbit', 'close', 'planted'),
  comes('medium', 'trident', E.SWEEP, 'orbit', 'close', 'steady'),
  comes('medium', 'panzer', E.CLUSTER, 'orbit', 'close', 'steady'),
  comes('medium', 'falcon', E.MISSILE, 'flyer', 'mid', 'salvo'),
  comes('medium', 'helix', E.GATLING, 'flyer', 'close', 'steady'),

  // ---- large: it looks down at you
  comes('large', 'anvil', E.BEAM, 'rusher', 'close', 'steady'),
  comes('large', 'myriapod', E.MISSILE, 'orbit', 'far', 'salvo'),
  comes('large', 'titan', E.MISSILE, 'rusher', 'close', 'steady'),
  comes('large', 'spider', E.MISSILE, 'rusher', 'contact', 'closer'),
  comes('large', 'hauler', E.SNIPER, 'flyer', 'far', 'salvo'),
  comes('large', 'wyvern', E.BEAM, 'flyer', 'mid', 'peak'),
  comes('large', 'asura', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('large', 'brute', E.SPREAD, 'rusher', 'close', 'steady'),
  comes('large', 'gemini', E.ANCHOR, 'rusher', 'close', 'closer'),
  comes('large', 'hydra', E.VORTEX, 'orbit', 'close', 'steady'),
  comes('large', 'izba', E.CLUSTER, 'orbit', 'close', 'steady'),
  comes('large', 'goliath', E.HAMMER, 'rusher', 'contact', 'closer'),
  comes('large', 'baron', E.BLADE, 'rusher', 'contact', 'closer'),
  comes('large', 'arsenal', E.MISSILE, 'orbit', 'far', 'salvo'),
  comes('large', 'shogun', E.BARRAGE, 'orbit', 'close', 'steady', { taps: 2 }),
  comes('large', 'sentinel', E.LASER, 'orbit', 'close', 'salvo'),
  comes('large', 'atlas', E.RAILCANNON, 'orbit', 'far', 'salvo'),
  comes('large', 'archon', E.VORTEX, 'orbit', 'close', 'steady'),
  comes('large', 'juggernaut', E.CLUSTER, 'orbit', 'close', 'steady'),
  comes('large', 'condor', E.NAPALM, 'flyer', 'close', 'steady', { taps: 2 }),

  // ---- huge: one of these IS the wave
  comes('huge', 'colossus', E.GATLING, 'orbit', 'close', 'salvo'),
  comes('huge', 'leviathan', E.MISSILE, 'rusher', 'mid', 'closer'),
  comes('huge', 'kraken', E.LASER, 'orbit', 'close', 'steady'),
  comes('huge', 'tatsu', E.CHARGE, 'flyer', 'mid', 'salvo'),
  comes('huge', 'fortress', E.BEAM, 'orbit', 'far', 'salvo'),
  comes('huge', 'emperor', E.LASER, 'orbit', 'close', 'salvo'),
  comes('huge', 'gigas', E.FIST, 'rusher', 'close', 'steady'),
  comes('huge', 'behemoth', E.RAILCANNON, 'orbit', 'far', 'salvo'),
  comes('huge', 'armada', E.BEAM, 'orbit', 'mid', 'salvo'),
  comes('huge', 'mammoth', E.WHIP, 'rusher', 'contact', 'steady'),
];
