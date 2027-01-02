// ============================================================
//  BLOSTOM : core constants
// ============================================================

import { PLATES } from './Plates.js';
import { ARMS, ARM_VOICES, FIRST_GROUPS, FIRST_LIGHT } from './Arms.js';

/** The nominal block edge, in world units. Parts scale freely around it. */
export const BLOCK = 1.0;

/**
 * Sculpt resolutions: how many cuts a block edge is divided into.
 * 1/100 is the finest the format allows; it costs 1MB per block, so the
 * default sits at 1/32 and the builder raises it only where detail is wanted.
 */
export const VOX_LEVELS = [16, 32, 50, 100];
export const DEFAULT_VOX = 32;

/** Chunk edge used for incremental re-meshing at each resolution. */
export function chunkSizeFor(n) {
  if (n <= 16) return 8;
  if (n <= 32) return 8;
  if (n <= 50) return 10;
  return 20;
}

/** Free part sizing, quantised so blocks still bite together cleanly. */
export const SIZE_STEP = 0.25;
export const SIZE_MIN = 0.25;
export const SIZE_MAX = 4.0;

export const snapSize = (v) =>
  Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(v / SIZE_STEP) * SIZE_STEP));

/** Free bone geometry. */
export const BONE_LENGTH_MIN = 0.5;
export const BONE_LENGTH_MAX = 12;
export const BONE_RADIUS_MIN = 0.04;
export const BONE_RADIUS_MAX = 0.6;

/** Free mount nudge, in world units, on top of the socket position. */
export const OFFSET_LIMIT = 1.5;

/** Face indices. Order matters: it is baked into serialized data. */
export const FACE = { PX: 0, NX: 1, PY: 2, NY: 3, PZ: 4, NZ: 5 };

/** Unit normal per face index. */
export const FACE_NORMAL = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

/** Which size component a face normal runs along. */
export const FACE_AXIS = [0, 0, 1, 1, 2, 2];

export const FACE_NAME = ['+X (右)', '-X (左)', '+Y (上)', '-Y (下)', '+Z (前)', '-Z (後)'];

/** Opposite face lookup. */
export const FACE_OPPOSITE = [1, 0, 3, 2, 5, 4];

/**
 * The core block's local +Z is FORWARD (Object3D.lookAt aligns +Z),
 * +Y is UP. Everything downstream relies on this.
 */
export const FORWARD_AXIS = [0, 0, 1];
export const UP_AXIS = [0, 1, 0];

/** Bone attributes. */
export const BONE = {
  LEG: 'leg',
  ARM: 'arm',
  FACE: 'face',
  CUSTOM: 'custom',
  WEAPON: 'weapon',
};

export const BONE_META = {
  [BONE.LEG]: {
    label: 'レッグボーン', color: 0x6fe3ff, mass: 1.4, torque: 26,
    blurb: '脚になる。多いほど安定する',
  },
  [BONE.ARM]: {
    label: 'アームボーン', color: 0xffc861, mass: 1.0, torque: 18,
    blurb: '腕になる。ロックした敵を狙う',
  },
  [BONE.FACE]: {
    label: 'フェイスボーン', color: 0xff7ba6, mass: 0.6, torque: 12,
    blurb: '顔になる。ロックした敵を見る',
  },
  [BONE.CUSTOM]: {
    label: 'カスタムボーン', color: 0xb98cff, mass: 0.9, torque: 15,
    blurb: '動きを自分で決める',
  },
  [BONE.WEAPON]: {
    label: 'ウェポンボーン', color: 0x8effc9, mass: 0.9, torque: 15,
    blurb: '決めた武器を持つ間だけ構える',
  },
};

/**
 * A weapon bone's two poses, and how it moves between them.
 *
 * Bound to a weapon TYPE rather than to a rack index: an index shifts the
 * moment another plate is fitted, so every bone on the machine would change
 * meaning. "The arm that raises for the sniper" stays that arm for ever.
 */
export const WEAPON_BONE_DEFAULT = {
  when: 'any',        // an EQUIP id, or 'any' for "something is selected"
  axis: 'x',
  stowed: 0,
  deployed: -60,
  speed: 3.2,
  overshoot: 0.18,
};

/**
 * Custom-bone waveforms. `saw` is the odd one out: it is a continuous
 * rotation rather than a swing, so it ignores both the amplitude and the
 * joint limit — a propeller that stops at 70° is not a propeller.
 */
export const CUSTOM_WAVES = {
  sine: { label: '波（なめらか）' },
  tri: { label: '往復（一定速）' },
  square: { label: 'パタパタ' },
  pulse: { label: '打つ（鋭く出る）' },
  noise: { label: 'ゆらぎ（不規則）' },
  saw: { label: '回転（ぐるぐる）', spins: true },
};

/**
 * What a bone can listen to.
 *
 * The first six are all about MOVING. Nothing here was about fighting, which
 * is why a machine looked the same whether it was full of holes and out of
 * ammunition or fresh off the bench.
 */
export const CUSTOM_SOURCES = [
  ['time', '常時'], ['stride', '歩調'], ['speed', '速度'],
  ['thrust', '推力'], ['jerk', '衝撃'], ['aim', 'ロックオン'],
  ['boost', 'ブースト'], ['landing', '着地'],
  ['recoil', '発砲'], ['damage', '被弾'],
  ['hp', '損傷'], ['energy', 'EN残量'], ['weapon', '武器切替'],
  // Off the floor, for anything that opens on the way down. And a wheel: one
  // that turns turns by as much as the ground has gone past under it.
  ['air', '空中'], ['roll', '転がり'],
];

/** Default motion for a freshly placed custom bone. */
export const CUSTOM_DEFAULT = {
  axis: 'x', amp: 30, freq: 1.0, phase: 0, offset: 0, wave: 'sine', source: 'time',
  /**
   * A second wave, added on top of the first.
   *
   * One wave can be slow and wide or quick and small, never both — so
   * "sways heavily while trembling" was not expressible at all. Zero
   * amplitude means it costs nothing and does nothing, which is the default.
   */
  amp2: 0, freq2: 4, wave2: 'sine',
  /**
   * Whether a continuous rotation still respects the joint's travel.
   *
   * `saw` ignores the limit outright, because a propeller that stops at 70°
   * is not a propeller. But that left no way to build a fast, wide SWEEP
   * that still stops — a radar head, a turret ring with end stops.
   */
  bounded: false,
  /** How much the resting angle itself moves with the drive. */
  offsetGain: 0,
};

/**
 * How a bone follows the pose being asked of it.
 *
 * Every joint used to be slerped at one global rate, so a two-tonne arm and
 * a whip aerial settled at exactly the same speed. `damping` under 1 lets a
 * joint overshoot and come back, which is most of what makes a light part
 * read as light.
 */
export const BONE_FOLLOW_DEFAULT = {
  /** Half-life towards the target, in seconds. 0 uses the global rate. */
  ease: 0,
  /** 1 = settles straight onto it, below 1 = overshoots and returns. */
  damping: 1,
};

/**
 * Every bone carries these two, whatever its attribute. Together they turn
 * the four bone types into the joints a robot actually has:
 *
 *   肩       an ARM bone at the root of an arm chain, gain ~0.4
 *   股関節   the LEG bone at the root of a leg chain, gain to taste
 *   腰       a CUSTOM bone twisting on Y, driven by the stride
 *
 * `gain` scales whatever motion the bone's attribute gives it; `lag` slides
 * it round the gait cycle so a chain ripples instead of swinging as one
 * rigid stick.
 */
export const BONE_GAIN_MAX = 2;
export const BONE_LAG_MAX = 1;
export const BONE_MOTION_DEFAULT = { gain: 1, lag: 0 };

/**
 * How far a chained bone takes of what its root is doing.
 *
 * Hard-wired at 0.55 per link, which puts a third link at 0.166 — fine for
 * a forearm and useless for a tentacle, where every segment should take
 * nearly all of it.
 */
export const CHAIN_FALLOFF_DEFAULT = 0.55;

/**
 * What happens when a bone is asked for more travel than it has.
 *
 * It always stopped. A joint that stops dead is right for a hard end stop
 * and wrong for a sprung one, and there was no way to ask for the other.
 */
export const LIMIT_MODES = [
  ['clamp', '止まる'], ['bounce', '跳ね返る'], ['wrap', '回り込む'],
];

/** Named thickness presets. The radius itself stays freely adjustable. */
export const BONE_GAUGE = {
  thin:  { radius: 0.10, label: '細' },
  mid:   { radius: 0.16, label: '中' },
  thick: { radius: 0.22, label: '太' },
};

// ============================================================
//  Equipment : flat "sticker" parts stuck onto the build.
//
//  Every equip shares one silhouette — a thin plate — so a machine reads
//  as "armour with kit on it" rather than as a pile of gun models. Round
//  plates are weapons, square plates are systems.
// ============================================================

export const EQUIP = {
  BEAM: 'beam',
  GATLING: 'gatling',
  SHOT: 'shot',
  BLADE: 'blade',
  MISSILE: 'missile',
  SNIPER: 'sniper',
  LASER: 'laser',
  SPREAD: 'spread',
  MAGNUM: 'magnum',
  GRENADE: 'grenade',
  SHIELD: 'shield',
  CHARGE: 'charge',
  PILE: 'pile',
  WAVE: 'wave',
  MINE: 'mine',
  CHAKRAM: 'chakram',
  BOUNCER: 'bouncer',
  CLUSTER: 'cluster',
  VORTEX: 'vortex',
  ANCHOR: 'anchor',
  ORBITAL: 'orbital',
  BOOST: 'boost',
  TANK: 'tank',
  GRAVITY: 'gravity',
  ROLLING: 'rolling',
  FLOAT: 'float',
  CIRCLE: 'circle',
  // And the rest of them, by the name they have in their own tables.
  ...Object.fromEntries([...Object.keys(ARMS), ...Object.keys(PLATES)].map((k) => [k.toUpperCase(), k])),
};

/** How wide a CIRCLE plate's turning ring can be, in metres. */
export const CIRCLE_RADIUS_MIN = 0.5;
export const CIRCLE_RADIUS_MAX = 6;
export const CIRCLE_RADIUS_STEP = 0.25;
export const CIRCLE_RADIUS_DEFAULT = 2;

export const snapCircleRadius = (v) => Math.min(
  CIRCLE_RADIUS_MAX,
  Math.max(CIRCLE_RADIUS_MIN, Math.round(v / CIRCLE_RADIUS_STEP) * CIRCLE_RADIUS_STEP),
);

/** Plate thickness. Fixed: this is what makes every equip read as a sticker. */
export const EQUIP_THICKNESS = 0.09;
export const EQUIP_SIZE_MIN = 0.3;
export const EQUIP_SIZE_MAX = 1.6;
export const EQUIP_SIZE_STEP = 0.1;
export const EQUIP_SIZE_DEFAULT = 0.7;

export const snapEquipSize = (v) => Math.min(
  EQUIP_SIZE_MAX,
  Math.max(EQUIP_SIZE_MIN, Math.round(v / EQUIP_SIZE_STEP) * EQUIP_SIZE_STEP),
);

/**
 * One row per equip. `category` decides the silhouette (weapon = round,
 * system = square) and everything downstream reads its numbers from here,
 * so balance lives in exactly one table.
 *
 *  ammo / reload   magazine size and the pause once it runs dry, in seconds
 *  interval        minimum seconds between shots from one plate
 *  auto            true = held trigger keeps firing; false = one per press
 *  shots / spread  pellets per trigger pull, and their half-angle in radians
 *  speed           projectile speed, m/s
 *  lead            how much of the intercept a locked shot aims off by, 0..1
 *  colorable       may the player pick the bullet colour?
 *
 * Rounds travel slowly enough to be SEEN, and a lock leads by less than the
 * intercept it can solve. See WEAPON_LEAD below.
 */
/*
 * ---- what a plate WEIGHS
 *
 * The eleven weapons used to run from 0.5 to 1.2 — a factor of 2.4 across
 * the whole table, on machines that run from four tonnes to two hundred and
 * eighty. Filling all six slots with the heaviest guns in the game instead
 * of the lightest cost 4.2 tonnes: a rounding error on anything above
 * medium, and not quite a decision on anything below it. Meanwhile the
 * SYSTEM plates already spanned 0.35 to 1.6, so the two halves of one table
 * were playing by different rules.
 *
 * Now 0.3 (a blade is a lit edge) to 1.6 (a laser needs a plant to run it),
 * which is 5.3x. A full rack of the heavy end costs 3.3 tonnes more than a
 * full rack of the light end: most of a MITE, and nothing at all on a
 * COLOSSUS — which is the right answer rather than a failure of the
 * change, because the reason to build heavy is that you stop having to
 * choose.
 *
 * ---- the first attempt at this was wrong, and the smoke checks said so
 *
 * It went to 0.4-2.6, which is a wider spread and also DOUBLE THE AVERAGE.
 * The spread was the finding; the average was a side effect nobody asked
 * for, and it quietly re-weighted every machine that ships — the STRIDER
 * gained 18%, and two behavioural checks failed on it: a boosted machine
 * stopped skating, because it no longer got far enough past what its legs
 * could cover, and a walking TITAN dropped a footfall over eight strides.
 *
 * Both of those were the checks being right. The presets were authored
 * against light plates and there was no reason to make all of them
 * heavier. So: same ordering, same spread, and an average within a tenth
 * of where it was (0.81 -> 0.87). What was asked for is that WHICH plates
 * you pick should matter. It was not "every machine is now heavier".
 */
/*
 * ---- and what colour the rounds are
 *
 * A round's colour is the only thing that says what is coming at you: the
 * shapes are `beam`, `missile` and `grenade`, three of them for eleven
 * weapons. Measured against the common form of red-green colour blindness,
 * five of the fifty-five pairs were closer than 30 units out of 441 and
 * the worst was SEVEN:
 *
 *     gatling / spread    7      sniper / laser    18
 *     gatling / shot     26      sniper / grenade  28
 *     beam    / shield   29
 *
 * A gatling stream and a shotgun spread arriving in the same colour is not
 * a decoration problem; it is not knowing whether to close or to back off.
 * Six colours moved — kept in the same family, so nothing changed
 * character — and no pair is now nearer than 33.
 */
export const EQUIP_META = {
  [EQUIP.BEAM]: {
    label: 'ビーム', en: 'BEAM', category: 'weapon', plate: 0x2b3a49, accent: 0x7fd4ff,
    colorable: true, bullet: 0x7fd4ff,
    // A rifle: one heavy shot at a time, drawn as a long thin line. The slow
    // interval is the price of the damage, and it is what stops the beam
    // from being the gatling with better numbers.
    // Range brought down to about the width of the arena. At 246 metres it
    // reached further than anything could be, which made the sniper's one
    // advantage over it imaginary.
    //
    // That reason was WRONG WHEN IT WAS WRITTEN, and this note is left
    // standing as the record of it: the sniper's reach had never been
    // usable either — 768 metres of it, in arenas 176 to 380 across — so
    // cutting the rifle bought the sniper nothing and cost the rifle a
    // hundred and twenty metres. For a while this was a nerf with a story
    // attached.
    //
    // The reason is true NOW, which is why the range stays where it is: the
    // sniper's advantage is no longer reach, it is what reach is WORTH (see
    // `rangeGain` below), and 123 metres is the distance out to which this
    // rifle is the better gun. Past it the trade is real and it is supposed
    // to hurt. The number did not change; the argument under it was
    // replaced with one that holds.
    //
    // And it was the better gun close up as well: 37 a second at eight metres,
    // where a gatling did 30 and three slugs did 24. The gun for any distance
    // is not also the gun for this one, so it is empty for longer.
    ammo: 5, reload: 1.8, interval: 0.55, auto: false,
    shots: 1, spread: 0, speed: 130, damage: 26, life: 0.95, radius: 0.14, mass: 0.55,
    lead: 0.95,   // aimed, and fast enough that the dodge is tight
    shape: 'beam', streak: 6,
    blurb: '遠くまで届く細いビーム。連射は効かない',
  },
  [EQUIP.GATLING]: {
    label: 'ガトリング', en: 'GATLING', category: 'weapon', plate: 0x2b3a49, accent: 0xff8c1a,
    colorable: true, bullet: 0xff8c1a,
    // 2.4 a round made this the worst weapon in the game by a wide margin:
    // 14 sustained where the next worst was 20 and the best was 56, on the
    // one gun whose whole identity is holding the trigger down. Held fire
    // also loosens the group now, so it was being charged twice for the
    // thing it is for.
    // Still bottom of the table on both measures after the last pass — 21.2
    // sustained and 4 a trigger — with no advantage anywhere else to show
    // for it. A gun whose whole idea is holding the trigger down should not
    // be the worst gun for holding the trigger down.
    ammo: 30, reload: 2, interval: 0.07, auto: true,
    shots: 1, spread: 0.022, speed: 88, damage: 4.8, life: 1.9, radius: 0.13, mass: 0.7,
    /*
     * Small rounds, and they do not carry.
     *
     * Reach was 167 metres, which crosses most of the arenas end to end, so
     * "hold it down from wherever you happen to be standing" was the whole
     * of using this. The rounds still travel that far — walking backwards
     * out of a stream should not make it stop existing — but past thirty
     * metres they arrive with less and less behind them, and at the far end
     * they are noise.
     *
     * That is what makes this a gun you push forward with.
     */
    rangeGain: { near: 30, far: 150, min: 1.0, max: 0.55 },
    lead: 0.95,   // a stream: what it needs is to be pointed right
    blurb: '押しっぱなしで連射。近いほど効く',
  },
  [EQUIP.SHOT]: {
    label: 'ショット', en: 'SHOT', category: 'weapon', plate: 0x2b3a49, accent: 0xff9f5c,
    colorable: true, bullet: 0xff9f5c,
    // The tight one. It used to be the spread gun with a third of the
    // throughput and a slightly narrower cone, which is not a niche — so
    // the cone came in and the pellets got heavier. Three aimed slugs at
    // middle distance, against nine thrown ones up close.
    //
    // `spread` is between one slug and the NEXT, and it was set as though it
    // were the whole fan. At twenty metres the outer two went past two metres
    // either side of whoever the middle one hit, standing still: one slug in
    // three, from the distance it is for. Now all three land there, and past
    // it they open far enough that sidestepping the middle one is not enough.
    // And half as fast again, or the middle distance is where they miss.
    ammo: 6, reload: 3.0, interval: 0.42, auto: false,
    shots: 3, spread: 0.035, speed: 88, damage: 10, life: 1.35, radius: 0.2, mass: 0.65,
    /*
     * Slugs, so they fall off — gently, and over a distance the cone is
     * still tight enough to land all three across.
     *
     * The note above says "three aimed slugs at middle distance, against
     * nine thrown ones up close", and the reach said otherwise: 118 metres,
     * flat, which is most of an arena. Middle distance was a statement of
     * intent with no number behind it. This is the number.
     */
    rangeGain: { near: 25, far: 110, min: 1.0, max: 0.6 },
    lead: 0.95,
    blurb: '3発まとめて撃つ。中距離向き',
  },
  [EQUIP.BLADE]: {
    label: 'ブレード', en: 'BLADE', category: 'weapon', plate: 0x2b3a49, accent: 0xff5c7a,
    colorable: true, bullet: 0xff5c7a,
    /*
     * The colour is the player's, like every other weapon's.
     *
     * Nine of the eleven were `colorable` and this was one of the two that
     * were not — and it is the one with the least to identify it: a blade
     * has no round in flight, no trail and no report of its own, so the
     * lit edge is the whole of what says a blade is out. Refusing to let
     * that be chosen was the wrong two to pick.
     */
    /*
     * Four cuts, and five seconds.
     *
     * Its only price was the tank, and a tank fills itself: the way to use a
     * blade was to hold it down for the whole fight, and that was dull. A cut
     * is a round now. Used until it is empty, all four are back together in
     * `reload` seconds; put away with something left, they are back one after
     * another in a share of that each. See WeaponSystem for what makes it
     * sooner.
     *
     * It went on costing the tank as well for a while, a third of one a
     * second. Nobody arrives at a fight with a full one, having boosted there,
     * and of thirty-five fours begun in a run ten got to the last cut: the
     * rest stopped in the middle with the tank dry, and left whoever it was
     * standing next to somebody who could not fly away. One price is enough.
     *
     * `combo` is what the four of them take off together. Under 175, which is
     * what the machine most people start in is worth, so that standing still
     * for all four of one is not the end of it.
     */
    ammo: 4, reload: 5, interval: 0, auto: true,
    combo: 160, reach: 1.35, mass: 0.42,
    blurb: '踏み込んで斬る。4連撃で吹き飛ばす',
  },
  [EQUIP.MISSILE]: {
    label: 'ミサイル', en: 'MISSILE', category: 'weapon', plate: 0x2b3a49, accent: 0xb98cff,
    // The white trail is its own identity, so this one had the least to
    // gain — but "which nine of the eleven" was not a rule anybody stated,
    // and a rack where two plates cannot be told from a distance because
    // of a decision nobody wrote down is worse than a consistent one.
    colorable: true, bullet: 0xe8e2ff,
    // Five small ones thrown wide, each coming round once: the spread is
    // what makes a salvo read as a salvo rather than one fat round.
    ammo: 2, reload: 2.2, interval: 0.6, auto: false,
    //
    // Thirteen each made this the best gun or the second best at every
    // distance there is, against anything, without being pointed. What it is
    // for is not having to aim, and that is what the other three went on.
    shots: 5, spread: 0.34, speed: 36, damage: 9, life: 6, radius: 0.17, mass: 1.2,
    lead: 0.9,   // where it turns to, and it only turns the once
    /*
     * One turn. Out wide at `speed` until there are `run` metres of it left,
     * and for `least` seconds whatever there is; round at `turn` radians a second,
     * each of them `ripple` seconds after the one before; and then straight
     * on at `home.speed`. See `_turnOnce` in Weapons.js.
     */
    turn: 9,
    home: { least: 0.38, run: 18, ripple: 0.05, speed: 75 },
    shape: 'missile', trail: 0xffffff, scatter: 0.55,
    blurb: '5発のミサイル。一度だけ敵へ曲がる',
  },
  [EQUIP.SNIPER]: {
    label: 'スナイパー', en: 'SNIPER', category: 'weapon', plate: 0x2b3a49, accent: 0x7fffd8,
    colorable: true, bullet: 0x7fffd8,
    // The heaviest single round there is. It has to be: everything else it
    // could claim — reach — stopped being a distinction once the arena
    // turned out to be smaller than the shots.
    // Rebuilt around the one thing it is for: the shot that lands.
    //
    // On paper it was already competitive — thirty-five sustained, the same
    // as a SHOT plate. In a fight it was not, and the reason was that every
    // part of it punished a miss: 1.1s between shots, a third of the
    // magazine gone, a round slow enough (180 m/s) that a moving target had
    // a second to not be there, and an aim assist told to lead only 60% of
    // the intercept. Four separate taxes on the same event.
    //
    // So: a faster round, a better lead, a shorter gate between shots, and
    // a hit that is worth having waited for. The commitment stays — three
    // rounds, a long reload — because that IS the weapon.
    //
    // Two limits are NOT crossed, and the suite holds both:
    //
    //   - a round must take more than a tenth of a second to cross the
    //     distance at which it does its FULL damage, or the shot that
    //     matters cannot be seen coming. (This used to read "25 metres",
    //     from when every weapon hit the same everywhere. The speed note
    //     below says where it went.)
    //   - lead must stay under 1, or the lock solves the intercept exactly
    //     and the shot goes where the target is going to be whatever the
    //     target does. 0.9 is as close as it is allowed to get, and it is a
    //     long way from the 0.6 it had.
    /*
     * Slower than it was, and that is the whole fix.
     *
     * Measured over a full magazine and reload, the sniper was doing 51.4
     * sustained against the beam's 31.3 — while ALSO hitting for 96 a shot
     * against 26, at 240 m/s against 112, with no spread against none. It
     * was not a trade, it was a strictly better gun, and with six weapon
     * slots the best loadout was six of them.
     *
     * The identity is "one shot, and it hurts". So the shot stays exactly
     * as heavy and the gap between shots is what pays for it: 28.8
     * sustained now, comfortably under the beam.
     *
     * ---- and then the range itself was measured
     *
     * 240 m/s for 3.2s is 768 metres. The widest arena in the game is 380
     * across and most are between 176 and 300, so THE ONE THING THIS
     * WEAPON IS FOR could not be experienced: there was nowhere far enough
     * away to shoot from. Worse, the note further up says the rifle's range
     * was cut specifically to make the sniper's range advantage real — an
     * advantage that had never been reachable, so that change only made the
     * rifle worse.
     *
     * A long range is not a feature if every fight happens inside it. So
     * the range now DOES something: the further a round travels, the harder
     * it lands. See `rangeGain` below.
     */
    ammo: 3, reload: 3.2, interval: 1.6, auto: false,
    /*
     * 900 m/s, and 0.5s of it — 450 metres, which is just past the widest
     * arena instead of twice it.
     *
     * The old speed was capped at 250 by a rule the suite holds: a round
     * must take more than a tenth of a second to cross 25 metres, or it
     * cannot be seen, let alone avoided. That rule was right, and the
     * falloff below is what lets this cross it — a round that arrives
     * instantly at 25 metres now does a THIRD of its damage, and the
     * distance where it does full damage (125m) still takes 0.14s to
     * reach. The rule has not been dropped; it has been moved to where it
     * matters, which is where the shot hurts.
     */
    shots: 1, spread: 0, speed: 900, damage: 85, life: 0.5, radius: 0.14, mass: 1,
    /**
     * Damage by how far the round flew.
     *
     * Weak in your face, enormous across the arena. `near` and `far` are
     * metres, `min` and `max` multiply the damage, and it is linear
     * between them and clamped outside.
     *
     * The numbers are chosen against the ARENAS rather than in the
     * abstract, which is the whole point of the change:
     *
     *     廃工場  176m across  ->  reaches x1.3   (92 damage)
     *     演習場  240m         ->  x1.7          (117)
     *     塩湖    300m         ->  x2.1          (145)
     *     宇宙    380m         ->  x2.2, capped  (154)
     *
     * So WHERE you fight now decides what this weapon is worth, and a
     * sniper in a scrapyard is a bad choice rather than a free one.
     */
    rangeGain: { near: 20, far: 320, min: 0.35, max: 2.2 },
    lead: 0.95,                     // the best-aimed shot there is, still dodgeable
    shape: 'beam', streak: 20,
    blurb: '遠いほど威力が上がる。弾は最速',
  },
  [EQUIP.LASER]: {
    label: 'レーザー', en: 'LASER', category: 'weapon', plate: 0x2b3a49, accent: 0xff2fa8,
    colorable: true, bullet: 0xff2fa8,
    /*
     * One shot, and the shot is a beam: a breath to gather, a second of it
     * burning, and then it has to cool.
     *
     * It was a hose, held for three seconds at a time, and it did not hit
     * anything. Measured, locked on, against a machine that did nothing but
     * walk sideways: on the target one frame in fifteen. It was being pointed
     * where a ROUND would have met it (see `WeaponSystem.muzzle`), and light
     * does not take any time to get there. Pointed properly it would have
     * been the opposite: a line that never leaves you, for as long as
     * somebody holds a button.
     *
     * So it comes round only so fast: `turn` radians a second at the gun, and
     * `sweep` metres a second at the far end. Walking, weaving and hopping do
     * not beat that, from any distance. A dash as it goes off does, and takes
     * half of it or better.
     *
     * A whole one is 120. It was let off again after 1.8 seconds, by itself,
     * for as long as the trigger was down: 43 a second at any distance, more
     * than anything else that reaches, for holding a button. So it takes
     * longer to cool and every one of them is a press.
     *
     * `drain` is one over how long it burns, `tick` how often it bites, and
     * `width` half of how wide it really is, to the eye and to the armour.
     */
    ammo: 0, reload: 2.6, interval: 0, auto: false,
    beam: { dps: 120, range: 90, width: 1.25, drain: 1, charge: 0.22, tick: 0.1, turn: 0.7, sweep: 18 },
    speed: 0, mass: 1.35,
    blurb: '溜めて、太いビームを1秒照射する',
  },
  [EQUIP.SPREAD]: {
    label: 'スプレッド', en: 'SPREAD', category: 'weapon', plate: 0x2b3a49, accent: 0xfff3a8,
    colorable: true, bullet: 0xfff3a8,
    /*
     * The highest sustained damage in the game, so it pays for it in range:
     * walk in or do nothing.
     *
     * That was true on paper. The nine were 0.3 radians APART, side by side,
     * which is a fan 137 degrees across: standing still at eight metres, one
     * of them hit. Fifty-six a second by the sum and six by the clock, the
     * worst gun there was, and it was on ten of the machines.
     *
     * It is a cone now, `cone` radians from the middle to the edge. All of it
     * lands at ten metres, half of it at thirty if they stand still for it,
     * and past forty there is none. Fewer in it and more behind each, because a whole one in the chest
     * should stop somebody: 45, and that rocks an ordinary machine.
     */
    ammo: 4, reload: 1.8, interval: 0.65, auto: false,
    shots: 9, cone: 0.12, speed: 60, damage: 5, life: 0.7, radius: 0.16, mass: 0.68, heft: 1.3,
    lead: 0.95,   // nine pellets, and they all want the same answer
    streak: 1.1,                   // pellets, not tracers
    blurb: '9発を撒く散弾。至近ほど重い',
  },
  [EQUIP.MAGNUM]: {
    label: 'マグナム', en: 'MAGNUM', category: 'weapon', plate: 0x2b3a49, accent: 0xff8a3d,
    colorable: true, bullet: 0xff8a3d,
    // Short life is the range limit: the round simply stops existing.
    //
    // `heft` is what it knocks for beyond what it does. At one, the heaviest
    // thing there is to be hit with up close rocked an ordinary machine to a
    // hundredth short of making it let go of its trigger.
    ammo: 4, reload: 2.0, interval: 0.7, auto: false,
    shots: 1, spread: 0.01, speed: 70, damage: 44, life: 0.5, radius: 0.34, mass: 0.85, heft: 1.35,
    lead: 0.95,   // one heavy round, and it should land
    streak: 1.6,                   // a fat slug
    blurb: '射程は短いが、とても重い一撃',
  },
  [EQUIP.GRENADE]: {
    label: 'グレネード', en: 'GRENADE', category: 'weapon', plate: 0x2b3a49, accent: 0x5cffb0,
    colorable: true, bullet: 0x5cffb0,
    /*
     * Thrown so that it comes down on them. See `lob` in Weapons.js.
     *
     * It was pointed straight at whoever it was for and then it fell, so past
     * twenty-five metres it went off on the floor between the two of you, and
     * at forty it never once arrived. It reaches as far as it can be thrown
     * now, which is `speed` squared over `gravity`: seventy-two metres.
     *
     * And it goes off beside somebody it would have gone past, inside `fuse`
     * metres. Without that a miss by an arm's length carried on for thirty
     * metres and burst behind them.
     *
     * `damage` is all of what a direct hit does. It was 16, with the blast
     * left out so as not to charge for both, and the blast is 34: putting it
     * on somebody's chest was worth half of missing them by a foot.
     */
    ammo: 3, reload: 2.8, interval: 0.8, auto: false,
    shots: 1, spread: 0.02, speed: 48, damage: 46, life: 4, radius: 0.3, mass: 0.9, heft: 1.3,
    lead: 0.88,   // an eight-metre blast forgives the rest
    shape: 'grenade', gravity: 32, blast: { radius: 8, damage: 34, fuse: 5.5 },
    blurb: '山なりの爆弾。遮蔽を越える',
  },
  [EQUIP.SHIELD]: {
    label: 'シールド', en: 'SHIELD', category: 'weapon', plate: 0x2b3a49, accent: 0x6a5cff,
    colorable: true, bullet: 0x6a5cff,
    /**
     * One barrier, because there was only ever going to be one.
     *
     * `_raiseShield` writes `robot.shield`, a single object on the machine.
     * A second shield plate did not put up a second barrier — it REPLACED
     * the first one, at full health, which is not nothing but is nothing
     * like what a player paying a rack slot and 1.4 tonnes for it would
     * expect. It read as a stacking weapon and behaved as a spare trigger.
     *
     * `unique` rather than a special case in the same-kind rule: the reason
     * you cannot have two is not that two would be too strong, it is that
     * the barrier is a property of the machine, which is exactly what FLOAT
     * and GRAVITY are already saying with this flag.
     *
     * The BLADE is deliberately not unique. Each has four cuts of its own,
     * so a second is somewhere to go while the first comes back, which is a
     * plan somebody can commit to, and is the sort of thing WEAPON_SAME_MAX
     * was written to leave room for.
     */
    unique: true,
    /*
     * One, and the wait starts when it comes DOWN.
     *
     * There were two, and the wait started as the second went up, so the next
     * was ready before that one had broken. Raised every time it could be, it
     * stopped 94% of what a whole opponent does in a fight, with every other
     * gun on the machine still firing from inside it. That is not a choice of
     * when to use it, it is a machine nobody can hurt. About a third now, and
     * the question is which third.
     *
     * `ram` is a blow, like any other: what driving into somebody at a full
     * dash does, once, and then not again for `again` seconds. It was a
     * little of it sixty times a second for as long as you stood there.
     */
    ammo: 1, reload: 6, interval: 1.2, auto: false,
    speed: 0, mass: 1.1,
    shield: { hp: 120, seconds: 6, ram: 40, heft: 2.4, again: 0.8, reach: 1.1 },
    blurb: 'バリアを張る。ダッシュで体当たりできる',
  },

  /*
   * The second ten.
   *
   * The first eleven are answers to one question, which is how far away you
   * want to stand. These are for the others: when to let go, where they are
   * going to be, what is behind them, whether they are off the floor. Each of
   * them does one thing no other weapon here does, and each has one thing
   * that beats it. Where they do it is Rounds.js, by `act`; the numbers it is
   * done with are under the same name.
   *
   * None of them steers after anybody, and none is any good held down.
   */
  [EQUIP.CHARGE]: {
    label: 'チャージ', en: 'CHARGE', category: 'weapon', plate: 0x2b3a49, accent: 0x86b0d8,
    colorable: true, bullet: 0x86b0d8,
    /*
     * Held to gather and let go to fire, so the trigger works backwards: the
     * decision is when to stop holding. `damage` is a whole one. A tap is
     * `least` of it, and everything between is between. Only a whole one goes
     * through whoever it hits and on into whoever is behind them.
     *
     * Being rocked loses it, which is what somebody who can see it gathering
     * has to do about it.
     */
    ammo: 3, reload: 2.6, interval: 0.4, auto: false,
    shots: 1, spread: 0, speed: 118, damage: 72, life: 0.95, radius: 0.22, mass: 0.85, heft: 1.2,
    lead: 0.95,
    act: 'charge', charge: { seconds: 0.95, least: 0.16, swells: 1.9 },
    streak: 3.4,
    blurb: '溜めて撃つ。最大まで溜めると貫通する',
  },
  [EQUIP.PILE]: {
    label: 'パイル', en: 'PILE', category: 'weapon', plate: 0x2b3a49, accent: 0xff2418,
    colorable: true, bullet: 0xff2418,
    /*
     * A stake, driven out of the machine and back. Seven metres of it, and the
     * heaviest single thing there is to be hit by at that distance.
     *
     * `lunge` is how hard the machine goes in first, in metres a second, and
     * `wind` how long for: most of the reach is that, and it is what leaves
     * you standing in front of whoever you missed. Fired as the trigger went
     * down, it was out and back before the step had covered a metre, and hit
     * one time in six.
     */
    ammo: 2, reload: 3.4, interval: 0.95, auto: false,
    shots: 1, spread: 0, speed: 95, damage: 104, life: 0.085, radius: 0.75, mass: 1.05, heft: 2.2,
    lead: 0.95,
    act: 'pile', pile: { lunge: 34, sees: 24, wind: 0.17 },
    streak: 9,
    blurb: '目の前に杭を打ち込み、吹き飛ばす',
  },
  [EQUIP.WAVE]: {
    label: 'ウェーブ', en: 'WAVE', category: 'weapon', plate: 0x2b3a49, accent: 0x1f63e0,
    colorable: true, bullet: 0x1f63e0,
    /*
     * A crest that runs along the floor, `wide` metres to either side and
     * `high` off the ground, through everybody it meets. Stepping aside is not
     * enough and being off the floor is: the one weapon that a jump beats, and
     * the one that is no use at all against somebody flying.
     */
    ammo: 3, reload: 2.4, interval: 0.7, auto: false,
    shots: 1, spread: 0, speed: 56, damage: 30, life: 1.4, radius: 0.4, mass: 0.75, heft: 1.5,
    lead: 0.95,
    act: 'wave', wave: { wide: 5.2, high: 2.6, opens: 0.35, drop: 80 },
    blurb: '地面を走る衝撃波。空中の敵には当たらない',
  },
  [EQUIP.MINE]: {
    label: 'マイン', en: 'MINE', category: 'weapon', plate: 0x2b3a49, accent: 0xb03a4e,
    colorable: true, bullet: 0xb03a4e,
    /*
     * Thrown, and then it stays there: on the floor, or on whatever wall it
     * hit. Live after `arms` seconds, and off when anybody comes within
     * `near`. No more than `most` of anybody's at once, and the oldest goes to
     * make room, or an arena is carpeted by the end of a long fight.
     */
    ammo: 3, reload: 2.8, interval: 0.55, auto: false,
    shots: 1, spread: 0.05, speed: 27, damage: 48, life: 14, radius: 0.34, mass: 0.7, heft: 1.4,
    lead: 0.9,
    act: 'mine', mine: { arms: 0.45, near: 5, most: 6 },
    shape: 'mine', gravity: 32, blast: { radius: 8.5, damage: 48 },
    blurb: '貼りつく地雷。敵が近づくと爆発する',
  },
  [EQUIP.CHAKRAM]: {
    label: 'チャクラム', en: 'CHAKRAM', category: 'weapon', plate: 0x2b3a49, accent: 0xf4ff12,
    colorable: true, bullet: 0xf4ff12,
    /*
     * Out, and back to whoever threw it, through everybody both ways. It slows
     * by `brake` metres a second every second until it has stopped, which is
     * thirty-seven metres off, and then comes home.
     *
     * Catching it puts it back in the magazine there and then. So where you
     * are standing when it comes back is worth having thought about: with
     * somebody between the two of you it is two hits and no wait.
     */
    ammo: 2, reload: 3, interval: 0.7, auto: false,
    shots: 1, spread: 0, speed: 78, damage: 21, life: 5, radius: 0.55, mass: 0.6, heft: 1.2,
    lead: 0.93,
    act: 'chakram', chakram: { brake: 82, back: 74, stops: 5 },
    shape: 'disc',
    blurb: '戻ってくる刃。行きと帰りで当たる',
  },
  [EQUIP.BOUNCER]: {
    label: 'リコシェ', en: 'RICOCHET', category: 'weapon', plate: 0x2b3a49, accent: 0x2fae22,
    colorable: true, bullet: 0x2fae22,
    /*
     * Off the floor, the walls and the edge of the arena, `times` of them, and
     * `gains` times as hard after each. Three in a fan: the middle one is for
     * whoever you are looking at, and the other two are for wherever they are
     * going to be standing when they have got out of the way of it.
     */
    ammo: 4, reload: 2.2, interval: 0.5, auto: false,
    shots: 3, spread: 0.15, speed: 74, damage: 12, life: 2.4, radius: 0.26, mass: 0.7, heft: 1.1,
    lead: 0.95,
    act: 'bouncer', bouncer: { times: 4, gains: 1.35 },
    streak: 4,
    blurb: '跳ね返る弾。跳ねるたびに威力が上がる',
  },
  [EQUIP.CLUSTER]: {
    label: 'クラスター', en: 'CLUSTER', category: 'weapon', plate: 0x2b3a49, accent: 0xffe05a,
    colorable: true, bullet: 0xffe05a,
    /*
     * A shell that opens over them. It is thrown at a place `over` metres above
     * whoever it is for and comes apart when it gets there, into `count` that
     * fall in a ring `out` metres a second wide.
     *
     * What a grenade is for, wider and later: it does not much mind where they
     * are and they have a good second to be somewhere else.
     */
    ammo: 2, reload: 3, interval: 1.1, auto: false,
    shots: 1, spread: 0, speed: 50, damage: 26, life: 4, radius: 0.36, mass: 1.15, heft: 1.2,
    lead: 0.85,
    act: 'cluster',
    cluster: { over: 9, count: 9, out: 13, drop: 8, damage: 24, radius: 0.24, life: 3, blast: { radius: 6, damage: 20 } },
    shape: 'grenade', gravity: 30,
    blurb: '頭上で割れて、子爆弾を降らせる',
  },
  [EQUIP.VORTEX]: {
    label: 'ボルテックス', en: 'VORTEX', category: 'weapon', plate: 0x2b3a49, accent: 0xb070ff,
    colorable: true, bullet: 0xb070ff,
    /*
     * A slow ball that opens beside whoever it gets to, or on whatever it hits,
     * and pulls: everybody within `reach`, at `pull` metres a second a second
     * in the middle of it. After `seconds` it shuts, and that is the blow.
     *
     * Walking does not get out of it and a dash does. What it is really for is
     * the gun you change to while they are still in there.
     */
    ammo: 2, reload: 3.4, interval: 1.2, auto: false,
    shots: 1, spread: 0, speed: 34, damage: 56, life: 2.2, radius: 0.5, mass: 1.15, heft: 1.5,
    lead: 0.9,
    act: 'vortex', vortex: { opens: 7, reach: 18, pull: 78, seconds: 1.1 },
    blast: { radius: 10, damage: 56 },
    blurb: '敵を吸い寄せて、まとめて潰す',
  },
  [EQUIP.ANCHOR]: {
    label: 'アンカー', en: 'ANCHOR', category: 'weapon', plate: 0x2b3a49, accent: 0x9aa0a8,
    colorable: true, bullet: 0x9aa0a8,
    /*
     * A hook on a wire. It does little and brings them to you, or you to them
     * if they are the heavier: the two of you share `pull` by weight. `snatch`
     * is what the wire going tight is worth at once.
     *
     * A dash breaks it. The gun that makes a blade reach forty metres.
     */
    ammo: 2, reload: 2.4, interval: 0.8, auto: false,
    shots: 1, spread: 0, speed: 92, damage: 20, life: 0.5, radius: 0.5, mass: 0.6, heft: 1.2,
    lead: 0.95,
    act: 'anchor', anchor: { seconds: 0.6, snatch: 13, pull: 52, near: 3 },
    shape: 'hook',
    blurb: '鎖で敵を引き寄せる。重い敵には自分が飛ぶ',
  },
  [EQUIP.ORBITAL]: {
    label: 'サテライト', en: 'SATELLITE', category: 'weapon', plate: 0x2b3a49, accent: 0xa4f03a,
    colorable: true, bullet: 0xa4f03a,
    /*
     * Straight down. The place is marked, and `delay` seconds later a column of
     * light `wide` metres across to either side comes down on it, whatever is
     * overhead: the only thing here that does not care what is between you.
     *
     * It is marked where they will be if they carry on as they are. So what
     * beats it is doing something else, and there is a ring round your feet to
     * say so.
     */
    ammo: 2, reload: 3.4, interval: 1.2, auto: false,
    speed: 0, damage: 62, life: 1.4, radius: 0.5, mass: 1.25, heft: 1.5,
    lead: 0.92,
    act: 'orbital', orbital: { delay: 0.9, wide: 3.6, range: 95, burns: 0.3 },
    blurb: '真上から光の柱を落とす。遮蔽は効かない',
  },

  // Twenty-nine more: see Arms.js.
  ...ARMS,

  [EQUIP.BOOST]: {
    label: 'ブースト', en: 'BOOST', category: 'system', plate: 0x243a34, accent: 0x8effc9,
    colorable: false,
    dashBonus: 0.14, mass: 0.35,
    blurb: 'ブーストが使える。ダッシュも少し伸びる',
  },
  [EQUIP.TANK]: {
    label: 'エナジータンク', en: 'E-TANK', category: 'system', plate: 0x243a34, accent: 0xffd166,
    colorable: false,
    /**
     * A bigger tank, and a slower one to fill.
     *
     * Energy is what pays for flight, for the boost and for every dash, and
     * it was one fixed size on every machine — so how long you could stay
     * off the ground was not something anybody could build for.
     *
     * A tank buys ENDURANCE, not free fuel: everything drains as a smaller
     * fraction of a larger tank, and refills as a smaller fraction too. So
     * it suits a machine that wants one long flight, and costs a machine
     * that wants to be topped up between short hops — plus it is heavy,
     * which is felt everywhere else.
     */
    energyBonus: 0.55, mass: 1.3,
    blurb: 'ENが増えて、長く飛べる。重い',
  },
  [EQUIP.ROLLING]: {
    label: 'ローリング', en: 'ROLL', category: 'system', plate: 0x24303a, accent: 0x6fe3ff,
    colorable: false, spins: true,
    rpm: 60, mass: 0.5, drives: 'roll',
    blurb: '貼りついたブロックを回し続ける',
  },
  [EQUIP.GRAVITY]: {
    label: 'グラビティ', en: 'GRAVITY', category: 'system', plate: 0x3a2a24, accent: 0xff7043,
    colorable: false, unique: true, conflicts: [EQUIP.FLOAT],
    hpBonus: 0.45, noFly: true, mass: 1.6,
    blurb: '耐久が上がる。飛べなくなる',
  },
  [EQUIP.FLOAT]: {
    label: 'フロート', en: 'FLOAT', category: 'system', plate: 0x243044, accent: 0xa8c8ff,
    colorable: false, unique: true, conflicts: [EQUIP.GRAVITY],
    hover: 1.4, mass: 1.1,
    blurb: 'いつも地面から少し浮く',
  },
  [EQUIP.CIRCLE]: {
    label: 'サークル', en: 'CIRCLE', category: 'system', plate: 0x223a34, accent: 0x7fffd4,
    colorable: false, spins: true, ring: true,
    rpm: 40, mass: 0.7,
    blurb: 'まわりのパーツを、円に沿って回す',
  },

  // Ninety-four more that are not guns: see Plates.js.
  ...PLATES,
};

// Which list each of the first ones is in, in the workbench.
const GROUPS = {
  ...FIRST_GROUPS, boost: 'move', tank: 'energy', gravity: 'air', float: 'air', rolling: 'motion', circle: 'motion',
};
for (const k in GROUPS) EQUIP_META[k].group = GROUPS[k];
for (const k of FIRST_LIGHT) EQUIP_META[k].light = true;

/**
 * Which way a CIRCLE plate's line lies.
 *
 * The plate alone cannot decide this. Stuck on a deck the obvious circle is
 * flat; stuck on a chest the obvious circle is usually still flat, and the
 * plate's own facing would stand it up on edge. Before this was settable,
 * putting the plate on the wrong face drew the line somewhere nothing was
 * standing, and the answer looked like "the gimmick is broken".
 */
export const RING_PLANES = [
  { id: 'face', label: '面に沿う', note: '貼った面と同じ向き（既定）' },
  { id: 'pitch', label: '縦（前後）', note: '面から90°起こす' },
  { id: 'roll', label: '縦（左右）', note: '面から90°倒す' },
];
export const RING_PLANE_IDS = RING_PLANES.map((r) => r.id);
export const RING_PLANE_DEFAULT = 'face';
export const isRingPlane = (v) => RING_PLANE_IDS.includes(v);

/** Rotation limits for a ROLLING plate, in revolutions per minute. */
export const SPIN_RPM_MIN = 5;
export const SPIN_RPM_MAX = 400;

/**
 * How much of a solved intercept a locked shot is allowed to use.
 *
 * A weapon that leads perfectly cannot be dodged: whatever the target does,
 * the round is already on its way to where the target will be, and a lock
 * stops being aim and starts being a guarantee. Aiming SHORT of the
 * intercept is what turns "the shot lands" into "the shot is going THERE —
 * move", which is the only version of this that is worth playing.
 *
 * ---- how short, exactly
 *
 * These were 0.2 to 0.5, chosen by feel, and the feel was wrong. Worked out
 * rather than guessed, against a machine crossing at fifteen metres a
 * second — which is a walk, not a sprint:
 *
 *     weapon    aimed short by
 *     gatling   2.9m at 30m,  8.6m at 60m
 *     shot      4.4m at 30m, 13.1m at 60m
 *     magnum    4.1m at 30m
 *     missile   6.0m at 30m
 *
 * A machine is three to six metres across. Missing by nine is not the
 * target dodging — it is the gun pointing somewhere else, at a target
 * walking in a straight line, with a lock on it. That is the whole of the
 * complaint that rounds do not connect.
 *
 * The first fix aimed short by about the width of a machine. That was still
 * wrong, and wrong in a way worth writing down: a FRACTION of the intercept
 * is an error PROPORTIONAL TO RANGE, and the target does not get bigger with
 * range. Whatever fraction is chosen, there is a distance past which every
 * shot misses a target walking in a straight line — measured, a gatling at
 * 0.72 hit 7% of its rounds against a steady target at thirty-five metres.
 *
 * So the aim is allowed to be right, and the DODGE IS THE FLIGHT TIME. A
 * gatling round takes two thirds of a second to cross sixty metres; the
 * solution was computed for the course the target was on when it left the
 * barrel, and a target that changes course inside that time is not there any
 * more. That is dodging, and it is a decision the player makes rather than
 * an error the gun makes for them.
 *
 * Held just under one so that a target which is merely turning — rather than
 * reversing — is still clipped rather than cleanly missed.
 */
export const WEAPON_LEAD_DEFAULT = 0.95;
export const weaponLead = (meta) =>
  Math.min(1, Math.max(0, meta?.lead ?? WEAPON_LEAD_DEFAULT));

/**
 * When a hit is hard enough to rock the machine.
 *
 * Measured against the durability of the machine that took it, so a heavy
 * chassis shrugs off what folds a light one, and accumulated over a short
 * window so a shotgun's nine pellets land as one blow rather than nine
 * unnoticeable ones. A stream of small rounds never reaches the threshold:
 * held fire is supposed to whittle, not to stunlock.
 */
export const STAGGER = {
  /**
   * How much of a blow a machine's own weight absorbs.
   *
   * The same shell knocked a two-hundred-tonne siege frame exactly as far
   * off its feet as a four-tonne drone. Weight is what a blow has to move.
   */
  brace: 1.6,
  /** Damage inside one window that starts a stagger, as a fraction of max HP. */
  threshold: 0.08,
  /** This much again on top of it is a full one. */
  span: 0.22,
  /** How fast the running total of recent damage bleeds away, in seconds. */
  memory: 0.18,
  /** Knockback of a full stagger, in m/s. */
  knockback: 9.5,
  /** How long a full stagger holds the machine, in seconds. */
  seconds: 0.45,
  /** How much of the machine's own thrust a full stagger takes away. */
  authority: 0.85,
  /** Rocked this hard, the trigger stops answering. */
  fireBlock: 0.35,

  /**
   * Past a full stagger, the blow stops rocking the machine and starts
   * THROWING it.
   *
   * A cap at "as rocked as it gets" makes every heavy weapon feel the same
   * once it clears the bar — a magnum and a sniper round through the chest
   * both just wobble you. Letting the figure run past 1 gives the top end
   * somewhere to go: the machine leaves the floor, loses the fight for as
   * long as it is in the air, and has to land before it can do anything.
   *
   * `launchAt` is the blow that starts lifting; `launchFull` is the one that
   * lifts as hard as it gets. Both are in units of "one full stagger", so
   * they scale with the machine that took it.
   */
  launchAt: 1,
  launchFull: 2.2,
  /** Extra shove a full launch adds along the blow, in m/s. */
  launchPush: 15,
  /** And how much of it goes UP — enough to take the feet off the floor. */
  launchLift: 8.5,
  /** How fast a downed machine gets its feet back, once it has landed. */
  riseSeconds: 0.55,
};

/**
 * What kind of machine a core says it is. One, and nearly always the first.
 *
 * It is asked for and not worked out. "Has no legs" was the obvious thing to
 * work it out from, and it is true of a fortress, a cargo lifter and a ball
 * with guns going round it, none of which ought to do a barrel roll.
 */
export const CORE_TRAIT = { PLAIN: 'plain', FIGHTER: 'fighter', BEAST: 'beast', INSECT: 'insect' };
export const CORE_TRAITS = {
  [CORE_TRAIT.PLAIN]: {
    label: '標準',
    blurb: '脚の付き方から、歩き方が決まる',
  },
  [CORE_TRAIT.FIGHTER]: {
    label: '戦闘機', blurb: '浮いて飛ぶ。ダッシュでローリングする',
  },
  [CORE_TRAIT.BEAST]: {
    label: '動物型', blurb: '動物のように歩く（脚3本以上）',
  },
  [CORE_TRAIT.INSECT]: {
    label: '虫型', blurb: '虫のように這う（脚3本以上）',
  },
};
export const isCoreTrait = (v) => typeof v === 'string' && Object.hasOwn(CORE_TRAITS, v);

/**
 * What being a fighter is.
 *
 * It costs nothing and hits no harder. It is held up where its wings clear
 * the floor whatever they are doing, and down there it goes at something
 * nearer what it does in the air, because the air is where it is.
 */
export const FIGHTER = {
  /** How high it is held, in metres, and that much again for how big it is. */
  hover: 1.6,
  clear: 0.35,
  /** How much of the way from walking pace to flying pace it does down there. */
  cruise: 0.4,
};

/**
 * What every round does to what it lands on, however light it is.
 *
 * A stagger is for the blow that matters, and it was the only thing that
 * moved a machine at all. Measured, one trigger pull at eighteen metres: a
 * magnum moved a four-tonne drone two and a half metres and a siege frame
 * nothing, and a gatling, a shotgun and a laser moved nobody anywhere. Six
 * of the ten weapons landed on something that did not know it had been hit.
 *
 * So a round carries its target with it a little, along the way the round
 * was going, by how heavy the ROUND is. It costs the machine none of its
 * thrust: that is still what a stagger is for.
 */
export const SHOVE = {
  /** The most one round can add to the lightest machine, in m/s. */
  full: 11,
  /** The damage at which it has added about two thirds of that. */
  soft: 30,
  /**
   * How much of it can be outstanding before more adds nothing, in m/s.
   *
   * Held fire pushes and does not pin: a machine under a gatling is walked
   * backward and can still walk, dodge and shoot.
   */
  most: 12,
  /** And how fast that is forgotten, in seconds. */
  fade: 0.24,
};

/**
 * Cutting.
 *
 * A blade did its damage by being near something, a little of it sixty times
 * a second, for as long as the trigger was down: no swing ever landed, it
 * only overlapped. And it reached a metre and a third past the plate, on
 * machines that cross eight metres in the time it takes to press a button,
 * so holding it was mostly a way of standing next to where somebody had been.
 *
 * Now a press is a cut. It goes to the machine it is meant for, it lands once
 * at the moment the edge gets there, and it lands all of what the old one
 * would have done in the time the cut takes.
 */
export const MELEE = {
  /** How far off a machine can be, edge to skin, and still be gone in for. */
  seek: 17,
  /** Without a lock: how far, and how far off the nose, as a cosine. */
  blindSeek: 13,
  blindCone: 0.42,
  /** How fast it goes in, as a share of the machine's own dash, and at least. */
  speed: 1.35,
  least: 34,
  /** Half-life of getting up to that, in seconds. */
  bite: 0.028,
  /** The longest it stays drawn back on the way in, in seconds. */
  reach: 0.55,
  /** Closer than this share of its reach it has arrived. */
  arrive: 0.55,
  /** How far off the line to the target the edge still catches it, as a cosine. */
  arc: 0.1,
  /** How much of the reach is kept open once it is there. */
  stand: 0.4,
  /**
   * What each of the four is worth of what the four are worth together, and
   * how hard it knocks for what it does. The last one ends it. The others are
   * worth a good deal and push very little: knocked away by the first, whoever
   * it was is not there for the second.
   */
  share: [0.2, 0.2, 0.26, 0.34],
  heft: [0.16, 0.16, 0.23, 1.1],
  /**
   * It goes after somebody once in the four. From then on it stays on them
   * while they are inside this much of the edge, in metres, and whoever gets
   * out of that is out of it until the next first cut.
   */
  hold: 1.6,
  /** What a machine that is not a player's has of `seek`. */
  other: 0.45,
  /** And what having it out costs that one, in tanks a second. */
  tank: 0.34,
  /**
   * How hard the last of the four throws whoever it lands on, in full staggers
   * (see STAGGER). It was left to what the blow was worth, which is a fifth of
   * a machine, and that is a stumble: a metre and a half. Off its feet and
   * six or seven metres away is an ending.
   */
  throws: 1.8,
  /**
   * What is left of the wait when it was the last of the four that emptied it
   * and it landed. Seeing it through is what a blade is for.
   */
  earned: 0.6,
  /**
   * Somebody goes down to it, and every cut is back and it may go after the
   * next one: as far as for a lock, and this far round, as a cosine.
   */
  onward: -0.2,
  /** Pressed this much too soon, in seconds, a cut waits for one to come back. */
  early: 0.25,
};

/**
 * Sliding: what a two-legged machine does when it is going sideways faster
 * than it could ever step.
 *
 * Past its own dash speed there is no gait left to run — the legs cannot
 * reach that far that fast — so the machine stops pretending to walk. It
 * plants both legs on the trailing side, leans into the direction it is
 * carried, and skates. That is what the numbers were already saying; it was
 * just still animating a stride.
 */
export const SLIDE = {
  /**
   * A slide begins where the machine's own legs give out — its ground
   * speed cap — and is complete at its dash speed.
   *
   * Both figures come from the machine, so this is not a number anyone
   * picked: below the cap it can walk that fast, so it walks. Above it, it
   * is being carried, and the only thing that gets it there sideways is a
   * dash — an impulse rather than a thrust. So a lateral dash starts fully
   * sideways and skates out of it as the speed bleeds back down to a walk,
   * and nothing a machine does under its own power ever slides.
   */
  /**
   * Rise and fall half-lives: it snaps on, and eases off.
   *
   * The rise is very short because the speed it is tracking is not: a dash
   * is an impulse and the drag above the walking cap eats it in about a
   * fifth of a second, so anything slower to react never sees the peak.
   */
  riseHalfLife: 0.015,
  fallHalfLife: 0.12,
  /** How far the legs cant over, in degrees. */
  tilt: 42,
  /** How much of the tilt each joint further down the leg takes. */
  taper: 0.6,
  /** Extra body lean into the slide, in radians. */
  lean: 0.16,
};

/**
 * When coming down off something counts as a LANDING rather than a step.
 *
 * A machine that drops out of the sky and carries on running as if nothing
 * happened weighs nothing, whatever the numbers say. Planting itself — a
 * brace, a ring of dust, a moment of settling — is where the weight is
 * actually felt.
 *
 * Gated on the machine's own weight, because that is the whole point: a
 * light frame touches down and a heavy one arrives. A skirmisher that
 * braced every time it hopped would just feel sluggish.
 */
/**
 * How a machine settles where there is no gravity to settle it.
 *
 * Every other arena stops a machine with the floor. Weightless, nothing is
 * in the way, so a tap of the thruster is a one-way trip to the ceiling
 * unless the machine holds itself steady when nobody is asking it to move.
 * This is per second, applied as a fraction of the velocity.
 */
export const DRIFT = {
  /** Hands off the controls: it comes to a stop in a couple of seconds. */
  idle: 1.15,
  /** Under thrust: almost none, so a burn still goes somewhere. */
  thrusting: 0.16,
};

/**
 * What the air does to a machine that is not flying through it.
 *
 * The drag model is tuned for thrust, and applied to a free drop it pinned
 * the descent at 13.5 m/s — a twenty-metre machine took eight seconds to
 * come down off a rooftop and never once looked like it was falling.
 */
export const FALL = {
  /**
   * Below this the drag model has it, and nothing here applies.
   *
   * Measured at 12: the drag settles a machine at about 14 m/s, and the
   * ramp had only reached 3% of its strength by then — so the counter to
   * the drag was, at exactly the speed the drag mattered, worth 0.8 m/s²
   * against a gravity of 22. A jump ended with the machine drifting down.
   */
  softFrom: 8,
  /** Where the extra pull is at full strength. */
  terminal: 26,
  /** How hard, in m/s². Enough to feel, not enough to be a second gravity. */
  pull: 26,
};

/**
 * How much of its sideways push a machine keeps once its feet are off the
 * ground.
 *
 * Uncapped, strafing while hovering reached 20.8 m/s against 9.9 running —
 * flying sideways was twice as good at everything and the floor became a
 * place you left and never came back to.
 */
export const AIR = {
  lateral: 0.45,
};

/**
 * How firmly a hovering machine holds its own position.
 *
 * With its feet off the ground there is no friction, so a light hover build
 * took 2.1 seconds to come to rest — LONGER than a two-hundred-tonne frame
 * on its feet, which is exactly backwards. Thrusters that can hold a machine
 * up can hold it still; per second, and only while nothing is being asked
 * of them, so a deliberate drift still drifts.
 */
export const HOVER = {
  hold: 2.6,
};

/**
 * What there has to be to a dash for a machine to have one: metres, inside so
 * many seconds of it.
 *
 * The biggest threw themselves sideways and arrived where they had been: four
 * metres, on something fourteen metres tall. That is a flash and a noise.
 */
export const DASH = { least: 4.5, within: 0.5, waits: 0.22 };

/**
 * A dash straight up, and how much of a tank it takes.
 *
 * Every other dash is free. This one goes where the lift key goes, and that
 * costs: about as much a metre as holding it down does, so it is the quick
 * way up and not the cheap one.
 */
export const SOAR = {
  cost: 0.12,
};

/**
 * Giving ground with a target held.
 *
 * The retreat borrowed the sideways skate to begin with, and it was wrong
 * in a way you could see: that pose cants the legs onto whichever side the
 * machine is being carried toward, and a machine going straight backwards
 * has no side. The tiny left-right jitter in its lateral speed decided the
 * lean, so the legs flicked between canting left and canting right.
 *
 * A retreat is a shape of its own. The feet are held out AHEAD — the floor
 * keeping them where they were while the body is taken back — and the body
 * leans into the direction it came from. Nothing in it is left or right.
 */
export const RETREAT = {
  /** On fast, off slowly: the same reasoning as the skate. */
  riseHalfLife: 0.05,
  fallHalfLife: 0.16,
  /** How far the legs reach out in front, in degrees. */
  plant: 27,
  /** How much the knee gives under it, in degrees. */
  knee: 18,
  /** How much of the plant each joint further down the leg takes. */
  taper: 0.55,
  /**
   * How much the two legs disagree about the plant, as a fraction of it.
   * Both legs reaching out by exactly the same amount is a machine standing
   * to attention while it slides; one foot ahead of the other is a stance.
   */
  stagger: 0.28,
  /** Body pitch into the retreat, in radians. */
  lean: 0.1,
};

/**
 * How the walk turns into a run, and where it gives out.
 *
 * The gait used to pick its stride length out of a formula — leg count and
 * machine size — and its swing out of a second, unrelated one. The two
 * disagreed. The clock was counting steps 2.16m long while the legs were
 * swinging 0.9m, so more than half of every step was the planted foot being
 * dragged across the floor. That drag is what a skitter IS: the machine
 * moving three times faster than its feet.
 *
 * So the step comes from the leg now, and the swing is solved for the
 * ground rather than chosen. What is left over is the interesting part —
 * above the speed the legs can honestly carry, there is no stride that
 * works, and pretending otherwise is where the skittering came from.
 */
export const RUN = {
  /** The widest a hip swings from centre, in degrees. */
  swing: 46,
  /**
   * The shortest step, as a fraction of the longest.
   *
   * Below this the machine keeps its stride and slows its feet, which is
   * what walking slowly is. Above it the stride opens instead.
   */
  minStep: 0.3,
  /**
   * Where the stride is fully open, as a fraction of the machine's own
   * ground speed. Under that it lengthens its step; over it, it can only
   * take them faster.
   */
  openAt: 0.5,
  /**
   * The fastest the legs will cycle, in strides per second.
   *
   * Not a taste: past about this the joint slew cannot deliver the swing
   * being asked for, so the pose gets quietly smaller the harder it is
   * driven. A cadence nobody can reach is the same as no cadence.
   *
   * Set where the fastest thing a machine can do UNDER ITS OWN POWER is
   * still a run. Measured in the arena: a two-legger holding forward
   * settles around 21 m/s, and a cap that gave up below that would have
   * handed normal running to the skate — which is the opposite of the
   * point. Above it is a dash or a boost, and nothing else.
   */
  cadence: 4.0,
  /**
   * How much further a stride goes than the foot does, at the most. What is
   * left over is covered in the air, which is the difference between a run
   * and a fast walk.
   */
  flight: 1.6,
  /**
   * How far the slew compensation may push a commanded swing.
   *
   * A joint stops at 70 degrees, and a swing driven past that arrives with
   * its peaks cut flat — which is its own kind of wrong. So the legs were
   * given a faster slew instead (LEG_SLEW), and what is left to make up
   * fits inside the stops.
   */
  maxDrive: 1.9,
  /**
   * How far a machine may step sideways, as a multiple of how wide it
   * stands.
   *
   * A side-step is not a stride turned ninety degrees. The stride is as
   * long as the leg reaches, and reaching that far sideways swings the leg
   * straight through the other one: a TITAN was taking 4.8m steps across a
   * stance 2.75m wide, which is two metres of leg passing through leg. It
   * opened wide, shut, and looked wrong, because it was. A little under one,
   * because at exactly one the two feet arrive in the same place.
   */
  sideStep: 0.8,
  /**
   * And the fastest it will take them. Well short of `cadence`: what is on
   * the other side of this is the sideways skate, and a machine five metres
   * tall doing four side-steps a second is worse to look at than either.
   */
  sideCadence: 2.5,
  /** Rise and fall half-lives of the forward skate. Snaps on, eases off. */
  riseHalfLife: 0.03,
  fallHalfLife: 0.09,
  /** How far past the honest top speed the skate takes over completely. */
  overrun: 0.16,
};

/**
 * How hard a leg joint chases its pose, as a multiple of the standard slew.
 *
 * Shared between the slew itself and the gait's compensation for it: the
 * gait has to know exactly how much of its swing the filter is going to
 * eat, and two copies of this number would drift apart.
 */
export const LEG_SLEW = 3.0;

/**
 * The two axes a shoulder and a hip were not using.
 *
 * Measured on a walking machine: hips swung 88 degrees fore and aft and
 * exactly ZERO about the other two. A shoulder and a hip are ball joints,
 * and the rig was working them as hinges — which is what "stiff" is. Not a
 * small swing; a swing in one flat plane, like a pendulum on a pin.
 *
 * The fix is not more of the same axis. It is a second one, driven from the
 * SAME gait phase a quarter of a cycle later — because two sines a quarter
 * apart trace an ELLIPSE, and a limb whose tip goes round a closed curve
 * reads as a joint rather than as a hinge. That phase offset is the whole
 * idea; the amplitudes below are small on purpose.
 */
export const BALL = {
  /** Hip: how far the leg opens away from the body, in degrees. */
  hipSplay: 9,
  /** Hip: how far the thigh rolls, in degrees. */
  hipTwist: 8,
  /** Shoulder: how far the arm swings away from the ribs. */
  armSplay: 9,
  /** Shoulder: how far the upper arm rolls. */
  armTwist: 7,
  /** Where the second axis sits against the first, in cycles. */
  splayPhase: 0.25,
  twistPhase: 0.5,
  /**
   * How much each link further down a chain lags the one above it, in
   * cycles.
   *
   * A forearm that moves at the same instant as the upper arm is one rigid
   * piece with a bend in it. Lagging it slightly gives the whip that says
   * the arm is being carried rather than aimed. Per-bone `lag` still wins
   * where somebody has set one — this is only the default.
   */
  chainLag: 0.06,
  /** How far the chest counter-turns against the hips, in radians. */
  waist: 0.09,
};

export const LANDING = {
  /**
   * How much of its speed a hard landing takes.
   *
   * A machine used to touch down at any speed and carry all of it through,
   * which made a drop from a rooftop a free way to cross ground: the
   * landing played and none of it was true.
   */
  scrub: 0.55,
  /** Below this weight class a machine only ever touches down... */
  weight: 0.22,
  /** ...and at this one it plants itself as hard as it gets. */
  full: 0.58,
  /** Downward speed, m/s, at which a landing starts to count... */
  speed: 8,
  /**
   * ...and at which it is as planted as it gets.
   *
   * Well under what free-fall would reach, because the machine never does:
   * drag settles a long drop at about thirteen metres a second, and a
   * ceiling nothing can touch is a ceiling that does nothing.
   */
  hard: 17,
  /** How long it takes to stand back up, in seconds... */
  seconds: 0.42,
  /**
   * ...once it has been down there this long.
   *
   * It started getting up on the step it arrived. Something that heavy stops
   * first, and the stop is the whole of what there is to see.
   */
  hold: 0.13,
};

/**
 * How a machine with one leg gets anywhere.
 *
 * It slid. The leg folded and stayed folded and the machine went along at
 * twenty-five metres a second on it, under a name that says what it was meant
 * to be doing. It hops: down for `stand` seconds, and off again.
 */
export const HOP = {
  stand: 0.1,
  /** How high it would go in no air, in metres. As it is, about 0.9... */
  height: 1.4,
  /** ...and how much of the fall it lands with it leaves with. */
  carry: 0.55,
  /** Faster than this, m/s, it is not a hop any more but a jump. */
  most: 13,
  /** Under this much of the stick it stands. */
  from: 0.2,
};

export const EQUIP_TYPES = Object.keys(EQUIP_META);
/**
 * How many weapon plates one machine may carry.
 *
 * There was no limit, and plate mass is under a tenth of what a machine
 * weighs — so bolting on all ten and cycling through them was strictly
 * better than choosing, and the ten different cost structures never became
 * a question anybody had to answer. Six leaves room for a close weapon, a
 * long one and a spread of opinions, and is still a rack somebody picked
 * rather than the whole shop.
 */
export const WEAPON_SLOTS = 6;

/**
 * The most of ANY ONE weapon that may be carried.
 *
 * The rack has six slots and, until this, no rule about what went in them —
 * so the strongest loadout was always six of whatever the strongest gun
 * was, and every choice in the weapon table was a choice between one right
 * answer and eight wrong ones. Three of a kind still lets somebody commit
 * to a plan; it just stops the plan being "take six".
 *
 * Set beside WEAPON_SLOTS rather than per weapon, because it is a rule
 * about the rack, not about any one gun.
 */
export const WEAPON_SAME_MAX = 3;

/**
 * How many rounds may be in the air at once, across everybody.
 *
 * It was 220, written where the pool is built and derived from nothing.
 * The weapon table allows more than that: taking the busiest plate there
 * is, filling a rack with as many as the same-kind rule permits, and
 * putting four machines on the field —
 *
 *     rounds in the air per plate, trigger held
 *       missile 13.6   gatling 12.1   spread 10.1   shot 6.2
 *       grenade  2.3   beam     1.3   magnum  0.4   sniper 0.1
 *
 *     worst legal rack (3 + 3)      77
 *     four machines doing that     309
 *     the pool                     220
 *
 * `_take()` overwrites the oldest slot when it has no free one, so those
 * eighty-nine rounds are not dropped at the muzzle — they are deleted IN
 * FLIGHT, and the hit test lives on the round. Shots stopped existing on
 * their way to something. That is a correctness fault wearing the clothes
 * of a rendering budget.
 *
 * Set from the table with room to spare, and `tests/game.weapons.test.js`
 * recomputes the worst case so a new weapon that outruns it fails there
 * rather than silently eating other people's rounds.
 */
export const PROJECTILE_POOL = 420;

/**
 * What one machine is allowed to be made of.
 *
 * Everything on a machine costs something every frame — a block is a mesh
 * to draw and a body to test against, a bone is a joint to pose and slew,
 * a plate is a weapon or a system to run — and four machines are on the
 * field at once. Left open, one build could make the fight stutter for
 * everybody in it.
 *
 * Set above the largest machine that ships (the LEVIATHAN, at 62 blocks
 * and 17 bones), with room to design past it. A limit that the shipped
 * examples already break is not a limit, it is a bug.
 *
 * It was 80 and 32, which was room to design past it by hand. A part out of
 * the catalogue is eight blocks at a time, and STRIDER had room for three.
 * What a block costs is its cells, and those have a line of their own below:
 * this many at the standard grid is just inside it.
 */
export const BUDGET = {
  block: 120,
  bone: 48,
  equip: 16,
  /**
   * Cells of sculpting grid across the whole machine.
   *
   * Counting blocks is not enough. A block holds the same grid however
   * large it is made, but the RESOLUTION multiplies every block at once —
   * and rebuilding a machine costs about what its cell count says it will.
   * Measured, on the shipped machines:
   *
   *     0.2M cells   0.18s      1.6M cells   0.42s
   *     6.0M cells   1.33s      48M cells    8.06s
   *
   * That rebuild runs every time a block is placed. Eight seconds is not a
   * setting anybody would want and half a second is already a hitch, so the
   * ceiling sits where the worst case is under a second.
   *
   * It leaves the standard grid unaffected — at 32 cells the block limit is
   * reached first — and turns the higher ones into a trade: a finely
   * carved machine is a smaller one.
   */
  voxel: 4000000,
  /**
   * Travelling platforms in one arena.
   *
   * Every other line in this table has a reason written under it about
   * what a frame costs. `movers` arrived with none — it was the only
   * entry in the arena data that could be increased without anybody
   * having to say why, which is the shape of the problem this whole table
   * exists to prevent.
   *
   * Each one is two meshes, a box rebuilt every fight step, and a
   * `carryAt` check per machine per step. Three is what the three arenas
   * that have them use; four leaves headroom to design past, on the same
   * principle as the rest of this table.
   */
  mover: 4,
};

/** What each budget is called where a player will read it. */
export const BUDGET_LABEL = {
  block: 'ブロック',
  bone: 'ボーン',
  equip: 'プレート',
  voxel: '細かさ',
};

/**
 * Which actions travel on the wire, and in what order.
 *
 * The order IS the format: bit 0 is the first entry, and changing the order
 * changes what every frame in flight means. Append, never insert.
 *
 * Not every action is here. `reset` respawns and `camera` swings the view —
 * neither is part of the fight, and a networked fight only carries what the
 * simulation reads.
 */
/**
 * The size of one simulation step, in seconds.
 *
 * Fixed, and the same everywhere. It lives down here rather than beside the
 * game loop because it is not a fact about the loop — it is the unit the
 * whole simulation is measured in, and a match clock counting ticks has to
 * read the same one the physics does.
 */
export const STEP = 1 / 60;

export const ACTION_BITS = [
  'forward', 'back', 'left', 'right', 'up', 'down',
  'boost', 'fire', 'weaponNext', 'weaponPrev',
  'lock', 'cycleTarget', 'lockLeft', 'lockRight',
  'layerA', 'layerB', 'layerC',
];

/**
 * How finely a look is measured before it is sent, in units per radian turned
 * through in one step.
 *
 * A mouse produces a double, and a double does not survive a round trip
 * through a wire unchanged. So it is rounded to a grid FIRST, and everybody
 * — the player who moved the mouse included — turns by the rounded amount.
 * At this scale one unit is under a hundredth of a degree, which nobody
 * can feel and every machine agrees on.
 */
export const LOOK_SCALE = 16384;

/**
 * And how finely a push is, from nothing to all the way: a stick, and how
 * hard somebody is looking away from what they have locked. Two per cent.
 */
export const PUSH_SCALE = 50;

/**
 * Which recording each weapon speaks with.
 *
 * Two buckets — light and heavy — was most of why the guns sounded alike:
 * a shotgun, a sniper rifle and a magnum all came out of the same file at
 * slightly different pitches, which the ear reads as one gun with a knob on
 * it. These are five separate firearms, recorded outdoors.
 *
 * Anything not named here falls back to the light one, so adding a weapon
 * cannot silence it.
 */
/**
 * What each weapon sounds like.
 *
 * ---- the problem, stated honestly
 *
 * There are five field recordings and eleven weapons, and three of the
 * five were doing double and triple duty: `fire-heavy` was the magnum, the
 * missile salvo AND the grenade launcher — a slug, a rack of rockets and a
 * lobbed bomb, all the same report. You could not tell what somebody was
 * shooting at you with.
 *
 * The obvious fix is not available and should not be taken. More
 * recordings would be the real answer, and recordings are assets: they are
 * fetched by tools/fetch-assets.py, they are not in this repository, and
 * inventing a source for one is not something a code change gets to do.
 *
 * ---- what was tried first, and why it was not enough
 *
 * The previous pass gave each weapon three numbers — how bright the crack
 * was, how much low end sat under it, how long it rang — and shaped one
 * noise burst and one sine thump with them. That is a real improvement
 * over one sample for three guns, and it is still not a chaingun and a
 * launcher: it is the same sound at eleven sizes. Loudness and brightness
 * are the two axes a player is LEAST able to name, and they are both
 * swamped the moment music is playing.
 *
 * ---- what actually tells two weapons apart
 *
 * Not size. KIND. A chaingun is a dry mechanical tick with no tail at all.
 * An energy weapon is a pitched sweep, which no firearm ever is. A blade
 * is struck metal with inharmonic partials. A launcher is moving air whose
 * band OPENS as the rocket leaves, the opposite shape to a report arriving.
 * Those are different graphs, so KineticFeedback now has four more of them
 * — _zap, _click, _ring, _air — and every weapon is a small recipe of
 * layers rather than three scalars.
 *
 * A layer is `{ kind, at, ...that shape's own parameters }`, or a second
 * recording — `{ kind: 'tape', name, gain, pitch }` — where `at` is
 * how many seconds after the trigger it starts. Staggering is what makes
 * nine pellets sound like nine pellets.
 *
 * The recordings are still under all of it where one fits, quieter now,
 * doing what a recording is good for — the room — while the synthesised
 * layers carry which gun it was.
 */
export const WEAPON_VOICE = {
  // Dry, tiny, and over immediately: this fires every hundred milliseconds
  // and anything with a tail on it turns into mud at that rate.
  [EQUIP.GATLING]: {
    duck: 0.25,
    sample: 'fire-light', sampleGain: 0.5,
    layers: [
      { kind: 'click', gain: 0.50, freq: 3200, life: 0.022 },
      { kind: 'burst', gain: 0.28, from: 3800, to: 1400, life: 0.035, q: 1.4 },
    ],
  },
  // A pitched fall. No firearm does this, which is exactly why it reads as
  // energy the instant you hear it.
  [EQUIP.BEAM]: {
    duck: 0.5,
    sample: 'fire-beam', sampleGain: 0.9,
    layers: [
      { kind: 'zap', gain: 0.22, from: 2200, to: 420, life: 0.13, type: 'square', detune: 14 },
      { kind: 'burst', gain: 0.16, from: 5200, to: 1800, life: 0.05, q: 2 },
    ],
  },
  // Wide and low, with the action working just behind it.
  [EQUIP.SHOT]: {
    duck: 0.85,
    sample: 'fire-shot', sampleGain: 0.62,
    layers: [
      { kind: 'burst', gain: 0.46, from: 2400, to: 260, life: 0.16, q: 0.55 },
      { kind: 'thump', gain: 0.34, from: 190, to: 52, life: 0.20 },
      { kind: 'click', at: 0.055, gain: 0.22, freq: 2600, life: 0.030 },
    ],
  },
  // Nine pellets, so nine does not arrive at once. Three staggered mouths
  // a few milliseconds apart is the whole difference from SHOT.
  [EQUIP.SPREAD]: {
    duck: 0.8,
    sample: 'fire-shot', sampleGain: 0.50,
    layers: [
      { kind: 'burst', gain: 0.30, from: 2000, to: 300, life: 0.18, q: 0.40 },
      { kind: 'burst', at: 0.012, gain: 0.24, from: 1700, to: 280, life: 0.17, q: 0.40 },
      { kind: 'burst', at: 0.026, gain: 0.18, from: 1450, to: 260, life: 0.16, q: 0.40 },
      { kind: 'thump', gain: 0.22, from: 150, to: 48, life: 0.16 },
    ],
  },
  // The loudest thing on the field, and the only one that rings for a third
  // of a second afterwards.
  [EQUIP.SNIPER]: {
    duck: 1.0,
    sample: 'fire-sniper', sampleGain: 0.75,
    layers: [
      { kind: 'burst', gain: 0.58, from: 7000, to: 400, life: 0.30, q: 0.9 },
      { kind: 'thump', gain: 0.40, from: 220, to: 45, life: 0.34 },
      // The crack of the round going out, over the report of the charge.
      { kind: 'zap', gain: 0.12, from: 5200, to: 1200, life: 0.05, type: 'sine' },
    ],
  },
  // One enormous slug. Everything SNIPER has, with the tail cut off.
  [EQUIP.MAGNUM]: {
    duck: 1.0,
    sample: 'fire-heavy', sampleGain: 0.70,
    layers: [
      { kind: 'burst', gain: 0.55, from: 4200, to: 300, life: 0.17, q: 0.7 },
      { kind: 'thump', gain: 0.46, from: 240, to: 42, life: 0.24 },
    ],
  },
  // Air OPENING as the rocket leaves, which is the one shape none of the
  // guns have.
  [EQUIP.MISSILE]: {
    duck: 0.9,
    sample: 'fire-heavy', sampleGain: 0.40,
    layers: [
      { kind: 'burst', gain: 0.18, from: 1800, to: 500, life: 0.07, q: 1.1 },
      { kind: 'thump', gain: 0.42, from: 130, to: 38, life: 0.30 },
      { kind: 'air', gain: 0.40, from: 300, to: 3600, life: 0.42, q: 0.7 },
      { kind: 'tape', name: 'rush', gain: 0.6, at: 0.04 },
    ],
  },
  // Hollow. Almost no crack at all — a tube, a charge, and something heavy
  // leaving slowly.
  [EQUIP.GRENADE]: {
    duck: 0.7,
    sample: 'fire-heavy', sampleGain: 0.35,
    layers: [
      { kind: 'thump', gain: 0.52, from: 320, to: 70, life: 0.16 },
      { kind: 'burst', gain: 0.14, from: 900, to: 240, life: 0.09, q: 2.2 },
      { kind: 'ring', gain: 0.10, freq: 180, life: 0.10, partials: [1, 2.4] },
    ],
  },
  // The whole second of it, off one trigger: the crack of it lighting, and
  // then a roar under it that sinks as it burns out. What comes before it is
  // BEAM_GATHERS.
  [EQUIP.LASER]: {
    duck: 1.0,
    sample: 'fire-heavy', sampleGain: 0.45,
    layers: [
      { kind: 'tape', name: 'fire-ray', gain: 1, pitch: 0.75 },
      { kind: 'burst', gain: 0.42, from: 6200, to: 500, life: 0.2, q: 0.8 },
      { kind: 'thump', gain: 0.46, from: 170, to: 38, life: 0.4 },
      { kind: 'zap', gain: 0.24, from: 210, to: 120, life: 1.05, type: 'sawtooth', detune: 16 },
      { kind: 'air', gain: 0.26, from: 2600, to: 700, life: 1.05, q: 0.6 },
    ],
  },
  // Struck metal on the way up. No report anywhere in it, because nothing
  // is being fired.
  [EQUIP.BLADE]: {
    duck: 0.3,
    sample: null,
    layers: [
      { kind: 'ring', gain: 0.30, freq: 620, life: 0.26, slide: 1.6, partials: [1, 2.76, 4.1] },
      { kind: 'air', gain: 0.20, from: 800, to: 4200, life: 0.18, q: 1.4 },
    ],
  },
  // A barrier coming up: the same struck metal, rising further and for
  // longer, so it reads as something arriving rather than something swung.
  [EQUIP.SHIELD]: {
    duck: 0.4,
    sample: 'shield', sampleGain: 0.3,
    layers: [
      { kind: 'ring', gain: 0.32, freq: 340, life: 0.45, slide: 2.2, partials: [1, 2, 3.2] },
      { kind: 'air', gain: 0.16, from: 400, to: 2200, life: 0.35, q: 1.1 },
    ],
  },
};

Object.assign(WEAPON_VOICE, ARM_VOICES, {
  // The gathering is BEAM_GATHERS. This is all of it let go of at once.
  [EQUIP.CHARGE]: {
    duck: 0.9,
    sample: 'fire-ray', sampleGain: 0.9,
    layers: [
      { kind: 'zap', gain: 0.30, from: 2600, to: 180, life: 0.26, type: 'sawtooth', detune: 12 },
      { kind: 'thump', gain: 0.42, from: 260, to: 44, life: 0.28 },
    ],
  },
  // Four things one after another: the catch, the charge, the stake arriving,
  // and the length of it still humming.
  [EQUIP.PILE]: {
    duck: 1.0,
    sample: 'fire-heavy', sampleGain: 0.75,
    layers: [
      { kind: 'click', gain: 0.45, freq: 1500, life: 0.03 },
      { kind: 'tape', name: 'slam', gain: 0.9, at: 0.03 },
      { kind: 'thump', at: 0.01, gain: 0.60, from: 210, to: 34, life: 0.32 },
      { kind: 'burst', at: 0.01, gain: 0.44, from: 3000, to: 260, life: 0.14, q: 0.8 },
      { kind: 'ring', at: 0.03, gain: 0.24, freq: 240, life: 0.42, partials: [1, 2.7, 5.2] },
    ],
  },
  // The floor, and not the gun.
  [EQUIP.WAVE]: {
    duck: 0.7,
    sample: 'boom-low', sampleGain: 0.7,
    layers: [
      { kind: 'thump', gain: 0.55, from: 110, to: 32, life: 0.42 },
      { kind: 'air', gain: 0.30, from: 260, to: 1500, life: 0.6, q: 0.5 },
    ],
  },
  // Hardly there: a catch letting go. What it is worth hearing is later.
  [EQUIP.MINE]: {
    duck: 0.3,
    sample: 'fire-light', sampleGain: 0.2,
    layers: [
      { kind: 'thump', gain: 0.30, from: 240, to: 90, life: 0.1 },
      { kind: 'click', at: 0.04, gain: 0.34, freq: 1900, life: 0.04 },
    ],
  },
  // A blade that does not stop when it has gone past.
  [EQUIP.CHAKRAM]: {
    duck: 0.4,
    sample: null,
    layers: [
      { kind: 'ring', gain: 0.30, freq: 880, life: 0.5, slide: 1.25, partials: [1, 1.5, 2.9] },
      { kind: 'zap', gain: 0.12, from: 700, to: 1500, life: 0.3, type: 'triangle', detune: 20 },
    ],
  },
  // Rubber. High, short and going up.
  [EQUIP.BOUNCER]: {
    duck: 0.45,
    sample: 'fire-light', sampleGain: 0.3,
    layers: [
      { kind: 'zap', gain: 0.34, from: 380, to: 1300, life: 0.09, type: 'triangle', detune: 6 },
      { kind: 'click', gain: 0.30, freq: 2200, life: 0.025 },
    ],
  },
  // A mortar, and the lid of it.
  [EQUIP.CLUSTER]: {
    duck: 0.8,
    sample: 'fire-heavy', sampleGain: 0.45,
    layers: [
      { kind: 'thump', gain: 0.56, from: 180, to: 46, life: 0.24 },
      { kind: 'air', gain: 0.22, from: 500, to: 1700, life: 0.3, q: 0.9 },
      { kind: 'click', at: 0.09, gain: 0.24, freq: 1200, life: 0.05 },
    ],
  },
  // Downwards, all of it, and it takes its time.
  [EQUIP.VORTEX]: {
    duck: 0.7,
    sample: null,
    layers: [
      { kind: 'zap', gain: 0.30, from: 520, to: 70, life: 0.7, type: 'sine', detune: 24 },
      { kind: 'air', gain: 0.26, from: 1900, to: 260, life: 0.65, q: 1.2 },
    ],
  },
  // The catch, the reel, and the wire.
  [EQUIP.ANCHOR]: {
    duck: 0.5,
    sample: 'fire-pistol', sampleGain: 0.35,
    layers: [
      { kind: 'click', gain: 0.46, freq: 1100, life: 0.05 },
      { kind: 'ring', gain: 0.20, freq: 1350, life: 0.35, slide: 0.7, partials: [1, 1.9, 3.7] },
      { kind: 'air', gain: 0.18, from: 2400, to: 900, life: 0.28, q: 2 },
    ],
  },
  // Somebody answering, from a long way up.
  [EQUIP.ORBITAL]: {
    duck: 0.5,
    sample: 'swap', sampleGain: 0.3,
    layers: [
      { kind: 'ring', gain: 0.24, freq: 1480, life: 0.2, partials: [1, 2] },
      { kind: 'ring', at: 0.13, gain: 0.24, freq: 1980, life: 0.3, partials: [1, 2] },
      { kind: 'zap', at: 0.1, gain: 0.16, from: 90, to: 420, life: 0.7, type: 'sawtooth', detune: 10 },
      { kind: 'air', at: 0.1, gain: 0.16, from: 300, to: 2600, life: 0.7, q: 0.8 },
    ],
  },
});

/** A beam drawing itself in, before what WEAPON_VOICE has for it. */
export const BEAM_GATHERS = {
  // RISES, because the thing it starts does not stop when it ends.
  duck: 0.4,
  sample: null,
  layers: [
    { kind: 'zap', gain: 0.24, from: 320, to: 1700, life: 0.24, type: 'sawtooth', detune: 9 },
    { kind: 'ring', gain: 0.12, freq: 900, life: 0.24, slide: 1.9, partials: [1, 2.1, 3.3] },
  ],
};

/** What a weapon with nothing written down sounds like. */
export const DEFAULT_VOICE = {
  duck: 0.6,
  sample: 'fire-light', sampleGain: 0.55,
  layers: [
    { kind: 'burst', gain: 0.34, from: 2600, to: 320, life: 0.12, q: 0.7 },
    { kind: 'thump', gain: 0.22, from: 170, to: 55, life: 0.14 },
  ],
};

export const WEAPON_TYPES = EQUIP_TYPES.filter((t) => EQUIP_META[t].category === 'weapon');
export const SYSTEM_TYPES = EQUIP_TYPES.filter((t) => EQUIP_META[t].category === 'system');

/** Round plate for a weapon, square plate for a system. */
export const equipShape = (type) =>
  (EQUIP_META[type]?.category === 'weapon' ? 'round' : 'square');

/**
 * A colour per seat, for a fight with more than two machines in it.
 *
 * There was none. Four machines could be on the field and the only thing
 * telling them apart was the paint each owner had chosen — so two people
 * who liked blue were two blue machines, and nothing anywhere said which
 * was which. The read-out drew the local seat in the accent and everybody
 * else in one shared orange, which answers "is that me" and not "which of
 * the other three is that".
 *
 * Chosen to stay apart for a red-green eye as well as a full-colour one:
 * the closest pair is 58 of 441 under deuteranopia, comfortably above the
 * 33 the eleven weapon colours settle at with far fewer of them to place.
 * They have to survive being a four-pixel dot on a minimap, which is a
 * harder job than a round in flight.
 *
 * Seat order is the order every machine agreed on, so this is the same
 * colour for the same player on every screen in the match.
 */
export const SEAT_COLORS = [0x4fd2ff, 0xffb454, 0x8effc9, 0xff6a9d];

/**
 * The same, as CSS, for the parts of the read-out drawn in the DOM.
 *
 * Derived rather than typed out again. These were two hand-written lists of
 * the same four colours, which is one list too many — and it showed: nothing
 * read SEAT_COLORS at all, so the numbers were free to drift away from the
 * strings that were actually on screen without anything noticing.
 */
export const SEAT_CSS = SEAT_COLORS.map((c) => `#${c.toString(16).padStart(6, '0')}`);

/** Lock-on accent colour, used by HUD + world reticle. */
export const LOCK_COLOR = '#5ff0dc';

/**
 * Gait keys.
 *
 * Internal only, and deliberately unlabelled. Naming the categories on
 * screen — "one leg", "two legs", "many" — turns a machine you BUILT into a
 * machine that belongs to a class, and invites the player to build toward
 * the label rather than toward the shape they wanted. The leg count is
 * shown, because it is a fact about the parts; what the count implies is
 * left to the machine's own behaviour.
 */
export const GAITS = ['hover', 'hop', 'walk', 'multileg'];


/**
 * A fingerprint of every number that decides how a fight plays out.
 *
 * A fight here is deterministic: one seed, a fixed step, and the same
 * numbers on both sides. A recording is therefore only meaningful against
 * the balance it was recorded under — change what a round weighs and the
 * same presses produce a different fight.
 *
 * `REPLAY_FORMAT` did not cover this. It is the version of the CONTAINER,
 * it has been 1 since recordings existed, and it says nothing about the
 * contents of this file. So every recording made before a balance pass went
 * on loading happily and playing back a fight that had never happened, with
 * nothing anywhere saying so.
 *
 * Only numbers go in. Labels and descriptions are translations: changing
 * the English for "SNIPER" does not change a single trajectory, and must
 * not throw away somebody's recordings.
 */
function numbersIn(value, out) {
  if (typeof value === 'number') { out.push(value); return out; }
  if (Array.isArray(value)) { for (const v of value) numbersIn(v, out); return out; }
  if (value && typeof value === 'object') {
    // Sorted, so a key order that differs between builds is not a change.
    for (const k of Object.keys(value).sort()) numbersIn(value[k], out);
  }
  return out;
}

/**
 * Bumped when the RULES change and no number does.
 *
 * The fingerprint below is made of numbers, and "a beam stops at a wall" is
 * not one. A recording from before that rule plays back a fight in which it
 * did not, so it has to be turned away the same as one from before a round
 * was made heavier.
 *
 *   2  beams stop at cover and wear it; blades, beams and barriers leave
 *      their own side alone and carry the difficulty of whoever holds them
 *   3  machines lean and pose further in the air, and a gun is fired from
 *      wherever the arm holding it has got to
 *   4  joints have weight and carry past, only the hand holding the live
 *      weapon aims it, and all twenty-four machines are built differently
 *   5  every round shoves what it lands on, along the way it was going; a
 *      blade goes in, and lands once a cut; elbows only bend as elbows, and
 *      a hand goes forward with the other side's foot
 *   6  in a match a lock is everybody's: it is sent, it steers and aims the
 *      machine on every screen, and a blade goes for it; whoever is shot
 *      down stays down until the next round
 *   7  in a match the mouse and the sticks steer the machine; it was turned
 *      by nothing but a lock, and by the key that swings the camera
 *   8  an opponent on the Moon comes down from one hop before it makes the
 *      next
 *   9  an opponent levels its nose after a cut, wherever it is
 *  10  a cut turns a machine round to what it is cutting and not up at it, so
 *      there is no nose to level afterwards on anybody's
 *  11  a blade has four cuts in it and not any number, and they come back all
 *      at once or one at a time by whether it was emptied
 *  12  nothing bounces off the floor unless it was thrown at it, a machine on
 *      one leg hops, and what a machine is doing with its arms, so where its
 *      guns are, is different nearly everywhere; locking on to somebody
 *      higher up is not a way of flying; a laser is one shot and goes where
 *      the target is; a core can say it is a fighter; and there are ten more
 *      weapons
 *  13  a machine can be slowed, jammed, set alight and marked, and what its
 *      plates do depends on what is going on: see Gear.js
 *  14  an animal on more than two legs walks, trots or gallops, and turns into
 *      the way it is going, guns and all; a big insect treads slower; a core
 *      says which of the two it is; and most of the machines there were are
 *      built a little differently
 *  15  an opponent stands no further off than what it is holding is any use
 *      from; napalm bursts before it burns, a time bomb that is shaken off
 *      goes off there and then, and a rolling one goes off beside somebody
 *  16  a boost pushes the way the stick is held and not always ahead
 *  17  a dash goes up and down as well, a boost straight up goes straight up, and
 *      what would hardly move does not dash
 *  18  letting go stops it and pulling back turns it round, in a third of the
 *      time; a dash asked for a moment early waits; and a shot rocks the
 *      machine at once, and its guns with it
 *  19  a blade costs nothing of the tank and nothing for cutting at nobody,
 *      comes back a cut at a time in a quarter of the time each, sooner if the
 *      last of the four landed and at once if somebody went down to it; the
 *      last of the four throws; and a press in the middle of a cut is the next
 *      one
 */
const RULES = 19;

/** FNV-1a over the collected numbers, as eight hex digits. */
export function balanceStamp() {
  const nums = [];
  for (const t of EQUIP_TYPES) numbersIn(EQUIP_META[t], nums);
  numbersIn([BUDGET, STAGGER, SHOVE, MELEE, LANDING, HOP, DRIFT, FALL, AIR, HOVER, RUN, FIGHTER, DASH, SOAR], nums);
  nums.push(RULES);
  let h = 0x811c9dc5;
  for (const n of nums) {
    // Through a float64 view, so 0.42 and 0.4200000001 are different — which
    // they are, to a simulation that integrates them sixty times a second.
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, n);
    for (let i = 0; i < 8; i++) {
      h ^= view.getUint8(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(16).padStart(8, '0');
}
