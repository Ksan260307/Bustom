// ============================================================
//  Solo play : waves of opponents, a score, and a few lives.
//
//  This is the RULES of a run and nothing else. It never touches a mesh, a
//  camera or the DOM — it asks the arena for opponents, is told when
//  something dies, and decides what happens next. Two reasons for the split:
//
//    - it can be tested without a renderer, at a hundred waves a second
//    - the arena stays one thing (a place where machines fight) instead of
//      growing a second job (deciding who wins)
//
//  It runs on the simulation clock, in the fixed step, because everything it
//  decides — when the next wave lands, when the run ends — is part of the
//  fight and must not depend on how fast the screen happens to be.
// ============================================================

import { Random } from '../core/Random.js';
import { drawUpgrades, perksOf, tally } from './Upgrades.js';
import { EQUIP } from '../core/constants.js';
import { buildKey, kitted } from './Kits.js';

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
export const OPPONENTS = [
  // ---- tiny: fast, fragile, and they arrive in numbers
  {
    preset: 'gnat', size: 'tiny', gun: EQUIP.SHOT,
    style: 'flyer', range: REACH.close, habit: 'steady', label: 'GNAT',
  },
  {
    preset: 'mite', size: 'tiny', gun: EQUIP.SHOT,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'MITE',
  },
  {
    preset: 'spark', size: 'tiny', gun: EQUIP.LASER,
    style: 'flyer', range: REACH.close, habit: 'salvo', label: 'SPARK',
  },
  {
    preset: 'tick', size: 'tiny', gun: EQUIP.BLADE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'TICK',
  },
  {
    preset: 'quill', size: 'tiny', gun: EQUIP.MAGNUM,
    style: 'rusher', range: REACH.close, habit: 'peak', label: 'QUILL',
  },

  // ---- small
  {
    preset: 'hopper', size: 'small', gun: EQUIP.BEAM,
    style: 'flyer', range: REACH.mid, habit: 'peak', label: 'POGO',
  },
  {
    preset: 'dart', size: 'small', gun: EQUIP.BEAM,
    style: 'flyer', range: REACH.mid, habit: 'steady', label: 'DART',
  },
  {
    preset: 'scarab', size: 'small', gun: EQUIP.GATLING,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'SCARAB',
  },
  {
    preset: 'pip', size: 'small', gun: EQUIP.SNIPER,
    style: 'orbit', range: REACH.far, habit: 'salvo', label: 'PIP',
  },
  {
    preset: 'fang', size: 'small', gun: EQUIP.BLADE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'FANG',
  },
  {
    preset: 'kasa', size: 'small', gun: EQUIP.ORBITAL,
    style: 'flyer', range: REACH.mid, habit: 'steady', label: 'KASA',
  },
  {
    preset: 'rota', size: 'small', gun: EQUIP.CHAKRAM,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'ROTA',
  },

  // ---- large
  {
    preset: 'anvil', size: 'large', gun: EQUIP.BEAM,
    style: 'rusher', range: REACH.close, habit: 'steady', label: 'ANVIL',
  },
  {
    preset: 'myriapod', size: 'large', gun: EQUIP.MISSILE,
    style: 'orbit', range: REACH.far, habit: 'salvo', label: 'MYRIAPOD',
  },

  // ---- medium: the scale everything else is read against
  {
    preset: 'biped', size: 'medium', gun: EQUIP.LASER,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'STRIDER',
  },
  {
    preset: 'multileg', size: 'medium', gun: EQUIP.MISSILE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'CRAWLER',
  },
  {
    preset: 'bits', size: 'medium', gun: EQUIP.BEAM,
    style: 'flyer', range: REACH.mid, habit: 'salvo', label: 'FUNNEL',
  },
  {
    preset: 'lance', size: 'medium', gun: EQUIP.SNIPER,
    style: 'orbit', range: REACH.mid, habit: 'salvo', label: 'LANCE',
  },
  {
    preset: 'turtle', size: 'medium', gun: EQUIP.MAGNUM,
    style: 'rusher', range: REACH.close, habit: 'steady', label: 'TURTLE',
  },
  {
    preset: 'sagitta', size: 'medium', gun: EQUIP.SNIPER,
    style: 'orbit', range: REACH.far, habit: 'salvo', label: 'SAGITTA',
  },
  {
    preset: 'triad', size: 'medium', gun: EQUIP.LASER,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'TRIAD',
  },
  {
    preset: 'raptor', size: 'medium', gun: EQUIP.GRENADE,
    style: 'rusher', range: REACH.mid, habit: 'salvo', label: 'RAPTOR',
  },
  {
    preset: 'naga', size: 'medium', gun: EQUIP.BEAM,
    style: 'rusher', range: REACH.close, habit: 'steady', label: 'NAGA',
  },
  {
    preset: 'crane', size: 'medium', gun: EQUIP.SHOT,
    style: 'orbit', range: REACH.mid, habit: 'peak', label: 'CRANE',
  },
  {
    preset: 'bias', size: 'medium', gun: EQUIP.BLADE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'BIAS',
  },
  {
    preset: 'manus', size: 'medium', gun: EQUIP.WAVE,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'MANUS',
  },
  {
    preset: 'jester', size: 'medium', gun: EQUIP.BOUNCER,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'JESTER',
  },
  {
    preset: 'manta', size: 'medium', gun: EQUIP.MINE,
    style: 'flyer', range: REACH.contact, habit: 'steady', label: 'MANTA',
  },
  {
    preset: 'scorpio', size: 'medium', gun: EQUIP.PILE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'SCORPIO',
  },

  // ---- large: it looks down at you
  {
    preset: 'titan', size: 'large', gun: EQUIP.MISSILE,
    style: 'rusher', range: REACH.close, habit: 'steady', label: 'TITAN',
  },
  {
    preset: 'spider', size: 'large', gun: EQUIP.MISSILE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'SPIDER',
  },
  {
    preset: 'hauler', size: 'large', gun: EQUIP.SNIPER,
    style: 'flyer', range: REACH.far, habit: 'salvo', label: 'HAULER',
  },
  {
    preset: 'wyvern', size: 'large', gun: EQUIP.BEAM,
    style: 'flyer', range: REACH.mid, habit: 'peak', label: 'WYVERN',
  },
  {
    preset: 'asura', size: 'large', gun: EQUIP.BLADE,
    style: 'rusher', range: REACH.contact, habit: 'closer', label: 'ASURA',
  },
  {
    preset: 'brute', size: 'large', gun: EQUIP.SPREAD,
    style: 'rusher', range: REACH.close, habit: 'steady', label: 'BRUTE',
  },
  {
    preset: 'gemini', size: 'large', gun: EQUIP.ANCHOR,
    style: 'rusher', range: REACH.close, habit: 'closer', label: 'GEMINI',
  },
  {
    preset: 'hydra', size: 'large', gun: EQUIP.VORTEX,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'HYDRA',
  },
  {
    preset: 'izba', size: 'large', gun: EQUIP.CLUSTER,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'IZBA',
  },

  // ---- huge: one of these IS the wave
  {
    preset: 'colossus', size: 'huge', gun: EQUIP.GATLING,
    style: 'orbit', range: REACH.close, habit: 'salvo', label: 'COLOSSUS',
  },
  {
    preset: 'leviathan', size: 'huge', gun: EQUIP.MISSILE,
    style: 'rusher', range: REACH.mid, habit: 'closer', label: 'LEVIATHAN',
  },
  {
    preset: 'kraken', size: 'huge', gun: EQUIP.LASER,
    style: 'orbit', range: REACH.close, habit: 'steady', label: 'KRAKEN',
  },
  {
    preset: 'tatsu', size: 'huge', gun: EQUIP.CHARGE,
    style: 'flyer', range: REACH.mid, habit: 'salvo', label: 'TATSU',
  },
  {
    preset: 'fortress', size: 'huge', gun: EQUIP.BEAM,
    style: 'orbit', range: REACH.far, habit: 'salvo', label: 'FORTRESS',
  },
];

/**
 * Which sizes a given wave draws from.
 *
 * A run escalates by scale as well as by number. Early waves are drones and
 * the odd walker; by the end a wave can lead with something thirty metres
 * tall. Sizes overlap deliberately — a late wave still contains small fast
 * things, because a wave made entirely of siege frames is one slow problem
 * rather than several.
 */
function sizesForWave(n) {
  if (n <= 2) return ['tiny'];
  if (n <= 4) return ['tiny', 'small'];
  if (n <= 7) return ['tiny', 'small', 'medium'];
  if (n <= 11) return ['small', 'medium'];
  if (n <= 15) return ['small', 'medium', 'large'];
  if (n <= 18) return ['medium', 'large'];
  return ['medium', 'large', 'huge'];
}

/**
 * What the biggest thing in a wave may be.
 *
 * Kept apart from the pool because the LEAD of a wave is what you see first
 * and what decides how the wave reads. It climbs a step ahead of the rest.
 */
function leadSizeForWave(n) {
  if (n <= 3) return 'tiny';
  if (n <= 6) return 'small';
  if (n <= 11) return 'medium';
  if (n <= 16) return 'large';
  return 'huge';
}

/**
 * Waves with a character.
 *
 * The table below decides how MANY and how BIG, and the mix rotated through
 * the roster in the order it is written down — so wave seven was the same
 * six machines in every run there has ever been, and after three runs a
 * player was reciting it. Some waves are now about something instead: the
 * same amount of trouble, all of one kind, so that what you brought is good
 * at it or is not.
 *
 *   from   the first wave it can turn up on
 *   takes  which machines it is made of
 *   count  how many, next to an ordinary wave
 *   tough  how hard each one is, next to an ordinary wave
 */
export const THEMES = [
  {
    id: 'swarm', label: 'SWARM', from: 4,
    blurb: '小さい機体が大量に来る',
    takes: (o) => o.size === 'tiny' || o.size === 'small', count: 1.5, tough: 0.5,
  },
  {
    id: 'air', label: 'AIR RAID', from: 4,
    blurb: '飛ぶ機体だけが来る',
    takes: (o) => o.style === 'flyer', count: 1, tough: 0.85,
  },
  {
    id: 'charge', label: 'CHARGE', from: 5,
    blurb: '突っ込んでくる機体だけが来る',
    takes: (o) => o.style === 'rusher', count: 1, tough: 0.9,
  },
  {
    id: 'crossfire', label: 'CROSSFIRE', from: 6,
    blurb: '遠くから撃つ機体だけが来る',
    takes: (o) => o.range >= REACH.mid, count: 0.8, tough: 0.9,
  },
  {
    // One machine, and nothing else on the field to hide behind.
    id: 'duel', label: 'DUEL', from: 6, blurb: '強化個体が1機だけで来る',
    takes: () => true, count: 0, tough: 3.2,
  },
];

/**
 * How likely each machine in wave `n` is to have its other set on.
 *
 * Not on the first two, where there are drones to learn the game on and what
 * they do ought to be the same every time. After that some of them, and by the
 * middle most of them; never all, so that seeing the light on one goes on
 * meaning something.
 */
export const KIT_FROM = 3;
export const kitChance = (n) => (n < KIT_FROM ? 0 : Math.min(0.7, 0.3 + (n - KIT_FROM) * 0.05));

/** How often a wave that could be about something is. */
const THEME_CHANCE = 0.55;

/** Smallest first, for reaching down when a theme is short of machines. */
const SIZE_ORDER = ['tiny', 'small', 'medium', 'large', 'huge'];

/** Everything of a given size, in the order they are listed. */
const OF_SIZE = (size) => OPPONENTS.filter((o) => o.size === size);

/**
 * How hard a run is, and how fast it gets harder.
 *
 * Not five sets of enemy statistics. Every setting fights the SAME machines
 * with the same habits at the same ranges; what changes is a single number
 * that climbs as the run goes on, and how fast it climbs.
 *
 * The reason is that a difficulty which only multiplies hit points at the
 * start is a difficulty you feel for one wave and then forget — the ramp is
 * what everybody actually remembers, because it is the thing that decides
 * whether wave fifteen is a victory lap or a wall. So the settings differ
 * mostly in `ramp`: where they START is nearly the same, and where they END
 * is not remotely.
 *
 *   power = base + ramp × (wave − 1),   capped at `ceiling`
 *
 * That one number multiplies what an opponent can take and what it does to
 * you, and pushes how hard it presses. A cap exists because an uncapped
 * ramp turns into a wall of hit points, and a wall is long rather than
 * hard.
 */
/**
 * The five settings.
 *
 * ---- what they used to change, which was six numbers
 *
 * `base`, `ramp`, `ceiling`, `press`, `lives`, `score`. The same opponents
 * turned up, in the same quantity, with an elite at the front of every
 * fifth wave, in the same places, under the same rules — so HELL and EASY
 * were the same run with a multiplier on it, and the help screen said so
 * in as many words: "the difference is mostly how fast it climbs". Honest,
 * and thin for something offered five ways.
 *
 * Three of them now change the SHAPE of a wave rather than its size:
 *
 *   atOnce    how many can be on the field together. Four is a fight you
 *             can see through; eight is a fight that surrounds you. This
 *             was 6 for everybody
 *   aceEvery  how often a wave is led by something that takes real work.
 *             Every fifth, for everybody, at every setting
 *   sizeStep  how far ahead of the wave the opponents are drawn from. At
 *             +1 the machines that would have arrived at wave twelve
 *             arrive at wave eight instead, which is a different run and
 *             not a bigger number
 *
 * EASY meets fewer, smaller, and rarely anything special. HELL is crowded
 * from the start, leads every third wave with an elite, and is a size
 * class ahead of itself throughout.
 */
export const DIFFICULTIES = {
  easy: {
    label: 'EASY',
    blurb: '機体を試すため。数も少なく、強くなるのもゆっくり。',
    base: 0.72, ramp: 0.030, ceiling: 1.8,
    press: 0.65, lives: 5, score: 0.6,
    atOnce: 4, aceEvery: 7, sizeStep: -1,
  },
  normal: {
    label: 'NORMAL',
    blurb: '基準。20ウェーブでちょうど手に負えなくなる。',
    base: 1.00, ramp: 0.060, ceiling: 2.6,
    press: 1.00, lives: 3, score: 1.0,
    atOnce: 6, aceEvery: 5, sizeStep: 0,
  },
  hard: {
    label: 'HARD',
    blurb: '最初から強く、数も多い。上がり方も速い。',
    base: 1.25, ramp: 0.095, ceiling: 3.6,
    press: 1.20, lives: 3, score: 1.6,
    atOnce: 6, aceEvery: 4, sizeStep: 0,
  },
  superhard: {
    label: 'SUPER HARD',
    blurb: '中盤で並の機体は保たない。大型機が早く出てくる。',
    base: 1.55, ramp: 0.140, ceiling: 5.0,
    press: 1.40, lives: 2, score: 2.4,
    atOnce: 7, aceEvery: 4, sizeStep: 1,
  },
  hell: {
    label: 'HELL',
    blurb: '残機1。最初から囲まれ、3ウェーブに1度は強化個体が出る。',
    base: 1.90, ramp: 0.200, ceiling: 7.0,
    press: 1.60, lives: 1, score: 4.0,
    atOnce: 8, aceEvery: 3, sizeStep: 1,
  },
};

/** The order they are offered in. */
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard', 'superhard', 'hell'];

export const DEFAULT_DIFFICULTY = 'normal';

export function getDifficulty(id) {
  return DIFFICULTIES[id] ?? DIFFICULTIES[DEFAULT_DIFFICULTY];
}

/**
 * How strong the opposition is on a given wave, at a given setting.
 *
 * One number, so it can be shown to the player — a difficulty you cannot
 * see the effect of is a difficulty you argue with rather than answer.
 */
export function powerAt(difficulty, wave) {
  const d = getDifficulty(difficulty);
  return Math.min(d.ceiling, d.base + d.ramp * Math.max(0, wave - 1));
}

/** Seconds of quiet before the first wave, and between waves. */
const INTRO = 2.4;
const BREAK = 3.4;
/** How long a wreck lies there before you are put back on the field. */
const DOWN_WAIT = 2.6;
/** And how long the last one lies there before the run is called. */
const OVER_WAIT = 2.6;
/**
 * How long the ground stays still between one place and the next.
 *
 * Longer than an ordinary break on purpose: the arena is about to be torn
 * down and rebuilt around you, and arriving somewhere new with a wave
 * already walking at you is disorienting rather than exciting.
 */
const STAGE_WAIT = 4.2;
/**
 * And how long there is to choose what to keep. Longer again, because it is
 * three things to read rather than one — and cut short by choosing.
 */
const UPGRADE_WAIT = 9;
/** What is left of a break once there is nothing left to decide in it. */
const CHOSEN_WAIT = 1.3;

/**
 * The dials of a run, in one place and exported, so the help screen can
 * state them instead of repeating them by hand and going stale.
 */
/**
 * The run, as a ladder of places.
 *
 * A run used to be one arena and an endless climb of waves — which meant
 * the place stopped mattering after the first thirty seconds, and the only
 * thing that changed for the next twenty minutes was the size of the crowd.
 *
 * Now it walks the arenas in order, a few waves each. Every stage changes
 * the ground under the fight: what cover there is, how far you can see, and
 * on the last two, whether you fall at all. Lives and score carry across;
 * the wave count does not restart, so the pressure keeps climbing while the
 * ground keeps changing.
 *
 * Ordered so the strange ones are the reward for getting there.
 */
export const SOLO_STAGES = [
  { arena: 'proving', waves: 2 },
  { arena: 'city', waves: 3 },
  { arena: 'works', waves: 3 },
  { arena: 'canyon', waves: 3 },
  { arena: 'flats', waves: 3 },
  { arena: 'moon', waves: 3 },
  { arena: 'orbit', waves: 3 },
];

/** How many waves the whole ladder is. */
export const SOLO_WAVES = SOLO_STAGES.reduce((n, s) => n + s.waves, 0);

/**
 * The road a particular run walks.
 *
 * `SOLO_STAGES` above is the reference ladder and it was also the ONLY
 * ladder: every run, first to hundredth, went proving, city, works, canyon,
 * flats, moon, orbit, in that order, forever. The opponents were drawn from
 * the seed and the road was not, so the thing a player learned after three
 * runs was the road — which is the part that should have stayed worth
 * finding out.
 *
 * What is fixed, and why:
 *
 *   FIRST is always the proving ground. It is the place everything else is
 *   measured against, with ordinary gravity and a full spread of cover, and
 *   opening somewhere strange means learning the machine and the place at
 *   once.
 *
 *   LAST is always orbit. Weightless, no floor, the widest map in the game
 *   — it is the hardest thing here and a climb should end at the top of
 *   itself, not wherever the draw put it.
 *
 * Everything between is shuffled. The same seven places, the same twenty
 * waves, so two runs are still comparable on the scoreboard — but the
 * fourteenth wave might be in a canyon at 27 m/s^2 or on a salt flat at 15,
 * and now that the arenas differ in gravity, light and cover that is a
 * different fourteenth wave.
 *
 * @param {import('../core/Random.js').Random} rng
 * @returns {{arena: string, waves: number}[]}
 */
export function soloLadder(rng) {
  const first = SOLO_STAGES[0];
  const last = SOLO_STAGES[SOLO_STAGES.length - 1];
  const middle = SOLO_STAGES.slice(1, -1);
  // Fisher-Yates, drawn from the run's own generator so the road is part
  // of what the seed decides — a replayed seed walks the same road.
  for (let i = middle.length - 1; i > 0; i--) {
    const j = rng.next() % (i + 1);
    const t = middle[i];
    middle[i] = middle[j];
    middle[j] = t;
  }
  // The wave counts stay with their RUNG, not with their place: the second
  // rung is three waves wherever it happens to be, so the climb is the
  // same shape however it was drawn.
  const waves = SOLO_STAGES.map((st) => st.waves);
  return [first, ...middle, last].map((st, i) => ({ arena: st.arena, waves: waves[i] }));
}

export const SOLO_RULES = {
  /** Tries you get before the run is over. */
  lives: 3,
  /** Most opponents on the field at once. Past this it stops being readable. */
  maxAtOnce: 6,
  /** Every Nth wave leads with one that takes real work to put down. */
  aceEvery: 5,
  /** What a tougher-than-standard opponent is worth, as a multiplier. */
  aceScore: 3,
  /**
   * How much machine you get back when a life is spent.
   *
   * It used to be all of it, while clearing a wave repaired 35% — so at
   * low health, being shot down was BETTER than surviving. A life is meant
   * to be the expensive way out.
   */
  reviveHp: 0.6,
  /**
   * What a wave pays for being fought well, before the wave multiplier.
   *
   * Flat, these were meaningful in wave one (950 against 800) and noise by
   * wave twenty (950 against 9,450) — the skill component evaporated exactly
   * where skill starts to matter. They scale with the wave now, like
   * everything else on the scoreboard.
   */
  cleanBonus: 400,
  quickBonus: 300,
  aimBonus: 250,
  /**
   * How long a wave may take before the speed bonus is gone.
   *
   * Grows with the wave, because a later wave is a bigger wave: a fixed
   * forty-five seconds became unreachable around wave seven and then sat
   * there being unreachable, which is worse than not offering it.
   */
  quickWithin: 45,
  quickPerWave: 8,
  /** What finishing the whole ladder is worth, on top of everything else. */
  clearBonus: 20000,
  /**
   * Kills one after another are worth more than kills.
   *
   * Everything else here pays for being careful: not being hit, not
   * missing. Nothing paid for going to the next one while the last is still
   * coming down, which is the part of a fight worth watching.
   */
  chainWithin: 6,
  chainStep: 0.25,
  chainMost: 3,
  /** Hull put back between one place and the next, whatever else is taken. */
  stageRepair: 0.3,
  /** How many tries can be saved up past what the setting starts with. */
  spareLives: 2,
};

const MAX_AT_ONCE = SOLO_RULES.maxAtOnce;
const ACE_EVERY = SOLO_RULES.aceEvery;

/** Fisher-Yates, into a copy: the roster is everybody's. */
function shuffled(list, rng) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.next() % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export class SoloRun {
  /**
   * @param {object} field the arena: supplies `player`, `spawnEnemy`,
   *   `retireEnemies` and `respawn`. Anything with those four works, which
   *   is what makes this testable without a renderer.
   */
  constructor(field, {
    lives = null, difficulty = DEFAULT_DIFFICULTY, ladder = null, seed = 1,
  } = {}) {
    /**
     * What the waves and the upgrades are drawn from.
     *
     * Its own, not the fight's. The fight draws a number for every round
     * that scatters, so sharing one would make what comes at you in wave
     * nine depend on how long you held the trigger in wave two.
     */
    this.seed = seed;
    this.rng = new Random(seed);
    /**
     * The road this run walks. Handed in so the sortie screen can show the
     * same one the run will use, rather than drawing a second one.
     */
    this.ladder = ladder ?? SOLO_STAGES;
    this.field = field;
    this.difficulty = DIFFICULTIES[difficulty] ? difficulty : DEFAULT_DIFFICULTY;
    // Lives come from the setting unless somebody insists, which is what
    // lets a test pin them without also pinning the difficulty.
    this.startingLives = lives ?? getDifficulty(this.difficulty).lives;
    this.reset();
  }

  /** The setting's own numbers. */
  get rules() { return getDifficulty(this.difficulty); }

  /** How strong the opposition is right now. Shown to the player. */
  get power() { return powerAt(this.difficulty, Math.max(1, this.wave)); }

  /** Back to the state a fresh run starts in. */
  reset() {
    this.wave = 0;
    /** Which rung of the ladder, from 0. */
    this.stage = 0;
    /** Waves cleared on this rung. */
    this.stageWave = 0;
    this.lives = this.startingLives;
    this.score = 0;
    this.kills = 0;
    this.time = 0;
    /** intro | fighting | break | stageclear | down | ending | over */
    this.state = 'intro';
    this.timer = INTRO;
    /** The machines this wave is made of, dead ones included. */
    this.members = [];
    /**
     * What the last wave was worth beyond the kills, and how it was earned.
     *
     * The score was kills plus a flat sum for clearing, which measured how
     * long you sat there and nothing else. These are the three things a
     * player can actually get better at.
     */
    this.waveStarted = 0;
    this.tookHits = false;
    this.lastBonus = null;
    /** Offered during the break; see `offers`. */
    this.offer = null;
    /** What this run has been given to keep, by id, in order. */
    this.taken = [];
    /** What the wave is about, if it is about anything. */
    this.theme = null;
    this._lastTheme = null;
    /** The next wave, once it has been drawn. See _planWave. */
    this.next = null;
    /** Kills in a row, and how long the next one has. */
    this.chain = 0;
    this.chainT = 0;
    this.bestChain = 0;
    this.banner = 'READY';
    this.bannerFor = INTRO;
    return this;
  }

  /** Make the next `begin` a different run rather than this one again. */
  redraw(seed, ladder = null) {
    this.seed = seed;
    this.ladder = ladder ?? this.ladder;
    return this;
  }

  /** Clear the field and start counting down to the first wave. */
  begin() {
    this.reset();
    this.rng.reseed(this.seed);
    this.field.retireEnemies();
    // Everything the last run handed out goes back on the shelf.
    this.field.player?.setPerks?.(null);
    // What took the machine apart LAST time is not part of this run.
    // `revive()` clears the blow list between lives and this is not on it,
    // so a second run in the same session showed the first one's damage
    // added into its own.
    this.field.player?.clearHurtLog?.();
    // The first rung. Set explicitly rather than assumed, so restarting a
    // run from the last stage puts you back at the bottom of the ladder.
    this.field.setArena?.(this.ladder[0].arena);
    this._say(this._stageBanner(), INTRO);
    this._planWave(1);
    return this;
  }

  /**
   * Decide what the next wave is, before it is wanted.
   *
   * So that the arena can have it standing by. What is drawn is the same
   * whenever it is drawn, which is why this may move and the run does not.
   */
  _planWave(n) {
    const theme = this._drawTheme(n);
    this._lastTheme = theme ?? this._lastTheme;
    const specs = SoloRun.waveSpecs(n, this.difficulty, this.rng, theme);
    this.next = { n, theme, specs };
    this.field.prepare?.(specs.map(buildKey));
    return this.next;
  }

  /** The place this rung of the ladder happens in. */
  get stageSpec() { return this.ladder[Math.min(this.stage, this.ladder.length - 1)]; }

  /** True when the ladder has been walked to the top. */
  get cleared() { return this.stage >= this.ladder.length; }

  _stageBanner() {
    return `STAGE ${this.stage + 1} / ${this.ladder.length}`;
  }

  /** True once the run is finished and the result is worth showing. */
  get finished() { return this.state === 'over'; }

  /** Opponents from this wave still standing. */
  get remaining() {
    let n = 0;
    for (const m of this.members) if (m.alive) n++;
    return n;
  }

  /** What the read-out shows. Output only — nothing here decides anything. */
  get readout() {
    return {
      wave: this.wave,
      stage: this.stage + 1,
      stages: this.ladder.length,
      difficulty: this.rules.label,
      power: this.power,
      remaining: this.remaining,
      score: this.score,
      kills: this.kills,
      lives: this.lives,
      time: this.time,
      banner: this.bannerFor > 0 ? this.banner : '',
      bannerFade: Math.min(1, this.bannerFor / 0.6),
      offer: this.offer,
      // How much of the time to choose in is left, 0..1.
      offerLeft: this.offer ? Math.max(0, Math.min(1, this.timer / this.offer.seconds)) : 0,
      bonus: this.lastBonus,
      chain: this.chain,
      chainLeft: Math.max(0, this.chainT / SOLO_RULES.chainWithin),
      chainWorth: this.chainWorth,
      taken: tally(this.taken),
    };
  }

  /** What the next kill is multiplied by. */
  get chainWorth() {
    return Math.min(SOLO_RULES.chainMost, 1 + SOLO_RULES.chainStep * Math.max(0, this.chain - 1));
  }

  /** The run, as the result screen wants it. */
  get result() {
    return {
      wave: this.wave, score: this.score, kills: this.kills, time: this.time,
      difficulty: this.difficulty,
      difficultyLabel: this.rules.label,
      stage: Math.min(this.stage + 1, this.ladder.length),
      stages: this.ladder.length,
      cleared: this.cleared,
      bestChain: this.bestChain,
      taken: tally(this.taken),
      /*
       * What took the machine apart, and from how far away.
       *
       * The rest of this object says how the run WENT. None of it says how
       * it ended, and "what killed me" is the question that decides what to
       * change about the machine — being shot from across the arena and
       * being walked up to are different problems with different answers,
       * and this screen gave the same silence to both.
       */
      hurt: this.field.player?.hurtBreakdown?.() ?? [],
    };
  }

  // ---------------------------------------------------------- the wave table

  /**
   * What wave `n` is made of.
   *
   * It grows in two directions at once — more of them, and each one tougher
   * — because either alone runs out of road: numbers alone turn into a
   * crowd you cannot see through, and toughness alone turns into one long
   * unchanging fight.
   *
   * With no generator this is the reference table, the one the help screen
   * prints. A run hands in its own and gets the same wave — as many, as big,
   * as hard — made of different machines.
   */
  static waveSpecs(n, difficulty = DEFAULT_DIFFICULTY, rng = null, theme = null) {
    const d = getDifficulty(difficulty);
    // One number, climbing. See DIFFICULTIES.
    const power = powerAt(difficulty, n);
    // How many at once is the SETTING's, not one number for all five. Four
    // is a fight you can see through and eight is one that surrounds you,
    // and that difference is not available by making the same six tougher.
    const most = d.atOnce ?? MAX_AT_ONCE;
    const usual = Math.min(most, 2 + Math.floor(n / 2));
    // A swarm may go two over what is otherwise the most there can be: they
    // are small, and there being too many of them is the entire idea.
    const count = theme
      ? Math.max(1, Math.min(most + 2, Math.round(usual * theme.count))) : usual;
    // Hit points climb gently. At 0.16 a wave, wave twenty was five thousand
    // hit points on the field — about three minutes of unbroken hitting at
    // what a good weapon actually does. Toughness makes a fight LONGER, and
    // length is not difficulty; the numbers and the pressure do that.
    // The climb IS the difficulty's climb.
    //
    // There used to be a ramp here as well, and multiplying the two gave
    // fifteen times the hit points by wave twenty on the middle setting —
    // the same climb counted twice. One curve, chosen by the player, and
    // the wave only decides where along it we are.
    const toughness = power * (theme?.tough ?? 1);
    // How hard the wave presses. The first few leave gaps you can move in;
    // by the fifth there is barely a pause. The run used to ramp only in
    // hit points, which makes later waves longer rather than harder — the
    // fight is the same fight, it just takes more rounds.
    const aggression = Math.min(1, (0.25 + (n - 1) * 0.19) * d.press);
    /*
     * What this wave is drawn from, and what leads it.
     *
     * `sizeStep` shifts WHERE ALONG THE RUN the draw is taken from, so a
     * hard setting meets the machines of a later wave rather than the same
     * machines with more hit points. Four waves either way: enough to be a
     * different run, not so much that wave one is a siege frame.
     */
    const shifted = Math.max(1, n + (d.sizeStep ?? 0) * 4);
    let pool = sizesForWave(shifted).flatMap(OF_SIZE);
    let leads = OF_SIZE(leadSizeForWave(shifted));
    if (theme) {
      // Three kinds at the least. Where this part of the run has fewer than
      // that — nothing small charges, say — it reaches down a size, never
      // up: a theme is a different wave and not a harder one.
      const at = SIZE_ORDER.indexOf(leads[0].size);
      const fit = pool.filter(theme.takes);
      for (let i = at; i >= 0 && fit.length < 3; i--) {
        for (const o of OF_SIZE(SIZE_ORDER[i])) if (theme.takes(o) && !fit.includes(o)) fit.push(o);
      }
      if (fit.length) pool = fit;
      const heads = leads.filter(theme.takes);
      leads = heads.length ? heads : pool;
    }
    // Shuffled once and then dealt from, so a wave is a spread rather than
    // whatever happened to be drawn twice.
    //
    // Whatever leads goes to the back of the line, or it leads a column of
    // itself.
    const lead = leads[(rng ? rng.next() : n - 1) % leads.length];
    const order = rng
      ? [...shuffled(pool, rng).filter((o) => o !== lead), ...pool.filter((o) => o === lead)]
      : pool;
    // From the second place on, a run deals from the top. The list in the help
    // goes on by two a wave: by one, each was the last with somebody missing.
    const from = rng ? -1 : (n - 1) * 2;

    const specs = [];
    for (let i = 0; i < count; i++) {
      // Offset by the wave number so the mix rotates rather than always
      // leading with the same machine.
      const kind = order[(i + from + order.length) % order.length];
      specs.push({
        // What it hits for. Held under the toughness on purpose: a run
        // where opponents take three times as long to kill is a slog, and
        // one where they hit three times as hard is over in a second.
        hitting: 1 + (power - 1) * 0.55, ...kind, toughness, aggression, ace: false,
      });
    }
    // The one at the front is a size up, and every fifth wave it is also
    // properly hard: something that takes real work rather than more time.
    specs[0] = { ...specs[0], ...lead };
    if (n % (d.aceEvery ?? ACE_EVERY) === 0) {
      specs[0] = { ...specs[0], toughness: toughness * 2.4, aggression: 1, ace: true };
    } else if (theme?.id === 'duel') {
      specs[0] = { ...specs[0], aggression: 1, ace: true };
    }
    if (!rng) return specs;
    // Whatever leads by being hard has something to be hard with.
    const chance = kitChance(n);
    return specs.map((spec) => {
      const wears = rng.unit() < chance || (spec.ace && n >= KIT_FROM);
      const other = wears ? kitted(spec) : spec;
      // A wave of things that charge is made of things that charge.
      return theme && !theme.takes(other) ? spec : other;
    });
  }

  /**
   * What wave `n` is about, or nothing.
   *
   * Never the first few, never the one an elite leads — that one is already
   * about something — and never the same thing twice running.
   */
  _drawTheme(n) {
    // Drawn whether or not it is used, so what a later wave gets does not
    // hang on whether this one was allowed any.
    const roll = this.rng.unit();
    const pick = this.rng.next();
    if (n % (this.rules.aceEvery ?? ACE_EVERY) === 0 || roll > THEME_CHANCE) return null;
    const open = THEMES.filter((th) => n >= th.from && th !== this._lastTheme);
    return open.length ? open[pick % open.length] : null;
  }

  /** What putting one down is worth, later waves being worth more. */
  static killScore(wave, ace = false) {
    return Math.round(100 * (1 + 0.25 * Math.max(0, wave - 1))
      * (ace ? SOLO_RULES.aceScore : 1));
  }

  // ---------------------------------------------------------- the run

  update(dt) {
    if (this.state === 'over') return this;
    this.time += dt;
    this.timer -= dt;
    this.bannerFor = Math.max(0, this.bannerFor - dt);
    if (this.chain > 0) {
      this.chainT -= dt;
      if (this.chainT <= 0) { this.chain = 0; this.chainT = 0; }
    }

    switch (this.state) {
      case 'intro':
      case 'break':
        if (this.timer <= 0) this._startWave(this.wave + 1);
        break;
      case 'fighting':
        if (this.remaining === 0) this._clearWave();
        break;
      case 'stageclear':
        if (this.timer <= 0) this._nextStage();
        break;
      case 'down':
        if (this.timer <= 0) this._backOnTheField();
        break;
      case 'ending':
        if (this.timer <= 0) { this.state = 'over'; this._say('', 0); }
        break;
      default:
        break;
    }
    return this;
  }

  /**
   * Told by the arena that a machine has just come apart.
   *
   * The arena still does the wreck and the shake; all that is decided here
   * is what it MEANS — a point, a life, or the end of the run.
   */
  onDown(robot) {
    if (robot === this.field.player) {
      this.chain = 0;
      this.chainT = 0;
      this.lives -= 1;
      if (this.lives <= 0) {
        this.lives = 0;
        this.state = 'ending';
        this.timer = OVER_WAIT;
        this._say('GAME OVER', OVER_WAIT);
      } else {
        this.state = 'down';
        this.timer = DOWN_WAIT;
        this._say(this.lives + ' LEFT', 1.8);
      }
      return this;
    }

    const i = this.members.indexOf(robot);
    if (i < 0) return this;                 // not one of ours
    this.kills += 1;
    this.chain += 1;
    this.chainT = SOLO_RULES.chainWithin;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.score += Math.round(
      SoloRun.killScore(this.wave, this.members[i].ace === true)
        * this.rules.score * this.chainWorth,
    );
    // Only for a machine that is still standing: a kill traded for your own
    // life does not hand some of it back.
    const p = this.field.player;
    const share = p?.perks?.salvage ?? 0;
    if (share > 0 && p.alive) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * share);
    return this;
  }

  // ---------------------------------------------------------- internals

  _startWave(n) {
    this.wave = n;
    // Sweep the last wave's wrecks off the field first. They have had their
    // moment, and clearing them is what puts those machines back within
    // reach of the next wave instead of leaving it to build new ones.
    this.field.retireEnemies();
    const plan = this.next?.n === n ? this.next : this._planWave(n);
    this.next = null;
    this.theme = plan.theme;
    this.members = plan.specs.map((spec) => {
      const bot = this.field.spawnEnemy(spec);
      // Remembered on the machine so the score knows what it just killed,
      // whichever wave it turns up in.
      if (bot) bot.ace = spec.ace === true;
      return bot;
    }).filter(Boolean);
    this.state = 'fighting';
    // Whatever was on the table is off it now.
    if (this.offer) { this.choose(0); }
    this.waveStarted = this.time;
    this.tookHits = false;
    const p = this.field.player;
    if (p?.weapons) p.weapons.shotsFired = 0;
    if (p) p.shotsLanded = 0;
    // What it is about gets longer on the screen than a number does: it is
    // the one banner in the run that changes what you do next.
    this._say(this.theme ? `WAVE ${n}  ${this.theme.label}` : 'WAVE ' + n, this.theme ? 2.6 : 1.8);
    return this;
  }

  _clearWave() {
    // Everything a wave pays is worth what the setting asked for it. A
    // scoreboard where HELL and EASY pay the same is a scoreboard that says
    // the choice did not matter.
    this.score += Math.round((300 * this.wave + this._payBonus()) * this.rules.score);
    this.stageWave += 1;
    // Except after the last of them, when there is nobody left to send.
    if (this.stageWave < this.stageSpec.waves || this.stage + 1 < this.ladder.length) {
      this._planWave(this.wave + 1);
    }

    // Still more to do here, so it is an ordinary break: a breath, and
    // something to choose from.
    if (this.stageWave < this.stageSpec.waves) {
      this.state = 'break';
      this.timer = BREAK;
      this._say('WAVE ' + this.wave + ' CLEAR', 2.2);
      this.offer = this._buildOffer();
      return this;
    }

    // The rung is done. Which is worth saying with a different word, and
    // worth a longer pause: the ground is about to change under you, and
    // arriving somewhere new mid-sentence is disorienting.
    this.state = 'stageclear';
    this._say(this._stageBanner() + ' CLEAR', STAGE_WAIT);
    // After the last one there is nowhere left to use anything.
    const last = this.stage + 1 >= this.ladder.length;
    this.offer = last ? null : (this._buildUpgrades() ?? this._buildOffer());
    this.timer = this.offer?.seconds ?? STAGE_WAIT;
    return this;
  }

  /**
   * One of three, to keep.
   *
   * The repair comes with it whichever is taken. Choosing between a gun and
   * a hull you need to survive the next minute is not a choice.
   */
  _buildUpgrades() {
    const p = this.field.player;
    if (!p) return null;
    const drawn = drawUpgrades(this.rng, p, this.taken);
    if (!drawn.length) return null;
    return {
      pick: 0,
      kind: 'upgrade',
      seconds: UPGRADE_WAIT,
      choices: drawn.map((u) => ({
        id: u.id,
        label: u.label,
        note: u.note,
        apply: () => {
          this.taken.push(u.id);
          p.setPerks?.(perksOf(this.taken));
          p.hp = Math.min(p.maxHp, p.hp + p.maxHp * SOLO_RULES.stageRepair);
          p.rearm?.();
        },
      })),
    };
  }

  /**
   * Move the run to the next place.
   *
   * The arena swap takes the wrecks, the rounds and the debris with it, and
   * puts the player back on their feet somewhere in the new one — so this
   * only has to decide whether there IS a next place.
   */
  _nextStage() {
    // Whatever was on the table is off it: it was offered for the last
    // place, and the offer is not carried across.
    if (this.offer) this.choose(0);
    this.stage += 1;
    this.stageWave = 0;

    if (this.cleared) {
      this.score += Math.round(SOLO_RULES.clearBonus * this.rules.score);
      this.state = 'ending';
      this.timer = OVER_WAIT;
      this._say('ALL CLEAR', OVER_WAIT);
      return this;
    }

    this.field.retireEnemies();
    this.field.setArena?.(this.stageSpec.arena);
    this.state = 'intro';
    this.timer = INTRO;
    this._say(this._stageBanner(), INTRO);
    return this;
  }

  /**
   * What the wave paid beyond the kills.
   *
   * Three things you can get better at, rather than one you can only wait
   * out. Nothing here is a multiplier on damage — the fight is the fight;
   * this is what the RUN thinks of how you had it.
   */
  _payBonus() {
    // The same multiplier the kills use, so being good at a late wave is
    // worth what a late wave is worth.
    const scale = 1 + 0.25 * Math.max(0, this.wave - 1);
    const within = SOLO_RULES.quickWithin + SOLO_RULES.quickPerWave * (this.wave - 1);
    const took = Math.max(0.001, this.time - this.waveStarted);
    const clean = this.tookHits ? 0 : Math.round(SOLO_RULES.cleanBonus * scale);
    const quick = Math.round(
      SOLO_RULES.quickBonus * scale * Math.max(0, 1 - took / within),
    );
    const shots = this.field.player?.weapons?.shotsFired ?? 0;
    const landed = this.field.player?.shotsLanded ?? 0;
    const aim = shots > 0
      ? Math.round(SOLO_RULES.aimBonus * scale * Math.min(1, landed / shots)) : 0;
    this.lastBonus = { clean, quick, aim, within, total: clean + quick + aim };
    return this.lastBonus.total;
  }

  /**
   * What the break is FOR.
   *
   * Three and a half seconds of banner and nothing else, while the supply
   * came back for free: no moment in the run asked you to give anything up.
   * Now it does, and if you say nothing the first one is taken — a run
   * should never stall on a menu.
   */
  _buildOffer() {
    const p = this.field.player;
    if (!p) return null;
    // Lives stop being on the table once there are a few saved. Taking one
    // every time was always the right answer, which is not a choice either.
    const spare = this.lives < this.startingLives + SOLO_RULES.spareLives;
    const bounty = Math.round(500 * this.wave * this.rules.score);
    return {
      pick: 0,
      kind: 'break',
      seconds: BREAK,
      choices: [
        {
          id: 'repair',
          label: 'REPAIR',
          note: '+45% HULL',
          apply: () => { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.45); },
        },
        {
          id: 'rearm',
          label: 'REARM',
          note: 'FULL AMMO +15% HULL',
          apply: () => {
            p.rearm?.();
            p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.15);
          },
        },
        spare ? {
          id: 'hold',
          label: 'RESERVE',
          note: '+1 LIFE',
          apply: () => { this.lives += 1; },
        } : {
          id: 'bounty',
          label: 'BOUNTY',
          note: `+${bounty.toLocaleString('en-US')} SCORE`,
          apply: () => { this.score += bounty; },
        },
      ],
    };
  }

  /**
   * Take one of the offers. Anything out of range is ignored rather than
   * throwing: this is driven by a key the player pressed.
   */
  choose(i) {
    const offer = this.offer;
    if (!offer) return null;
    const choice = offer.choices[i];
    if (!choice) return null;
    choice.apply();
    this.offer = null;
    // Nothing left to wait for.
    this.timer = Math.min(this.timer, CHOSEN_WAIT);
    this._say(choice.label, 1.2);
    return choice.id;
  }

  _backOnTheField() {
    this.field.respawn();
    // A life buys you a machine, not a fresh one. Coming back whole made
    // being shot down the better option whenever the hull was low, which is
    // exactly backwards.
    const p = this.field.player;
    if (p) p.hp = Math.max(1, Math.round(p.maxHp * SOLO_RULES.reviveHp));
    this.state = this.remaining > 0 ? 'fighting' : 'break';
    if (this.state === 'break') this.timer = BREAK;
    return this;
  }

  _say(text, seconds) {
    this.banner = text;
    this.bannerFor = seconds;
    return this;
  }
}
