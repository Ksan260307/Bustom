import { clamp01, lerp, smoothstep } from '../zmf/math.js';

// ============================================================
//  An animal's legs, as opposed to an insect's.
//
//  Everything on more than two legs used to go the one way: a high floor
//  under the cadence, a short step, and the body carried along level. That is
//  a beetle, and it is right for a beetle. A MAMMOTH did it as well.
//
//  An animal's feet go by the ground. It walks one foot after another, hind
//  then fore on the same side; it trots with a foot of each corner across from
//  one another; and something light enough gallops, off the back pair and onto
//  the front one, with nothing on the floor in between.
// ============================================================

export const BEAST = {
  /**
   * How far a foot is down for either side of the middle of its step, in
   * cycles: at a walk, a heavy one hurrying, at a trot and flat out. A
   * quarter is half of the time.
   */
  duty: { walk: 0.33, hurry: 0.22, trot: 0.21, gallop: 0.13, least: 0.11 },
  /**
   * Which of its paces it is in goes by how fast that is for legs that long:
   * its speed squared over the length of a leg, in gravities. A cat and an
   * elephant break into a trot at the same number.
   */
  trot: [1.2, 3.5],
  gallop: [7, 14],
  /** What is too heavy to leave the ground, and what is too heavy to trot. */
  grounded: [0.26, 0.36],
  stolid: [0.62, 0.9],
  /** One foot after the other on the same side, as a share of the cycle. */
  lag: { walk: 0.25, trot: 0.5 },
  /** And one side after the other: half way round, or nearly together. */
  split: { walk: 0.5, gallop: 0.13 },
  /** How much quicker a leg goes where it is sent than anything else's does. */
  slew: 3,
  /**
   * The widest a hip swings, in degrees: as it is asked to, and as it does once
   * the joint has taken its share. One that is set to move less is asked more.
   */
  swing: [56, 44],
  /**
   * How much of the way to the next foot along a step may go. At a walk a hind
   * foot comes down where the fore one has just left; at a trot the two of them
   * are coming at each other; and a hare's back feet come down ahead of where
   * its front ones were.
   */
  room: { walk: 1.25, trot: 0.82, gallop: 2.1 },
  /**
   * Feet that go by one another: how far apart across, out of the length of a
   * leg, and how much further along that lets them go.
   */
  abreast: [0.2, 1.6],
  /** And how far out the back ones go round the front ones when they have to. */
  round: 0.12,
  /** How far up a knee comes on the way through, in degrees. */
  knee: { walk: 46, trot: 66, gallop: 96 },
  /** How far off the floor a foot is carried through, out of the length of a leg. */
  clear: { walk: 0.1, trot: 0.13, gallop: 0.2 },
  /** As far as a knee shuts, in degrees from straight. */
  shut: 152,
  /** And the furthest over that a knee folding up may take it. */
  tucked: 0.45,
  /** ...the hip with it, over and above what the knee needs. */
  raise: { walk: 3, trot: 7, gallop: 12 },
  /**
   * How much of the rise and fall of a leg swinging is made up by going down on
   * its knees. The rest is legs reaching for the floor at either end of it.
   */
  even: [0.5, 0.3],
  /** How far down on its legs it goes, out of the length of one. */
  crouch: { walk: 0.02, gallop: 0.09 },
  /** What each foot coming down does to it: metres to a metre of leg. */
  dip: [0.012, 0.045],
  /** How far it rocks, in degrees, light and heavy: end to end, side to side. */
  pitch: { walk: [1.1, 1.9], trot: [0.9, 1.5], gallop: 7 },
  roll: { walk: [2.4, 3.6], trot: [1, 1.8], gallop: 0.8 },
  /**
   * How far it goes down onto its legs at a gallop and up off them again, out
   * of the length of one.
   */
  spring: { walk: 0, trot: 0.025, gallop: 0.08 },
  /**
   * How far a back bends, in degrees, if it has a joint in it: up and down with
   * the hind legs at a gallop, side to side at a walk, and round into a turn.
   */
  flex: { walk: 1, trot: 2.5, gallop: 17 },
  sway: { walk: 6, trot: 4, gallop: 0 },
  bend: [6, 15],
  /**
   * How far round into the way it is going it turns, in degrees: with nothing
   * to look at, and with somebody to keep its guns on. No animal goes sideways
   * with its chest square to where it came from. Further back than `about` it
   * is backing off, and turns the other way for it.
   */
  veer: { free: 55, aimed: 36, about: 112, half: [0.09, 0.2] },
  /** At a gallop its feet go across in pairs, and there is this much of a step in it. */
  across: 0.7,
  /** Feet as far out to the side as this are not under it. */
  under: 0.45,
};

/**
 * Whether nobody having said, these are an animal's legs: four of them, and
 * the feet under the body rather than out to the sides of it.
 *
 * @param {{soleAt: {x: number}, chain: {pivot: {x: number}}[], reach?: number}[]} limbs
 */
export function standsLikeABeast(limbs) {
  if (limbs.length !== 4) return false;
  const out = limbs.reduce((n, l) => n + Math.abs(l.soleAt.x - l.chain[0].pivot.x) / (l.reach ?? 1), 0);
  return out / limbs.length < BEAST.under;
}

/**
 * How much of a trot and how much of a gallop a speed is, 0 to 1 of each.
 *
 * @param {number} speed m/s
 * @param {number} leg how long one is, in metres
 * @param {number} weight 0..1
 */
export function paceAt(speed, leg, weight, out = {}) {
  const hurry = (speed * speed) / (9.8 * Math.max(0.3, leg));
  out.trot = smoothstep(...BEAST.trot, hurry) * (1 - smoothstep(...BEAST.stolid, weight));
  out.gallop = smoothstep(...BEAST.gallop, hurry) * (1 - smoothstep(...BEAST.grounded, weight));
  return out;
}

/** How long a foot is down for at that pace. `open` is how flat out it is going. */
export function dutyAt(trot, gallop, open) {
  const { walk, hurry, trot: jog, gallop: run } = BEAST.duty;
  return lerp(lerp(lerp(walk, hurry, smoothstep(0.35, 1, open)), jog, trot), run, gallop);
}

/**
 * When a foot comes down, as a share of the cycle, after the hind foot on the
 * left.
 *
 * @param {number} row pairs of legs from the back
 * @param {number} rows how many pairs there are
 * @param {boolean} right
 */
export function turnAt(row, rows, right, trot, gallop) {
  const each = lerp((BEAST.lag.walk * 2) / Math.max(2, rows), BEAST.lag.trot, trot);
  return row * each + (right ? lerp(BEAST.split.walk, BEAST.split.gallop, gallop) : 0);
}

/** How far through the air a foot is, 0 to 1, and -1 while it is down. */
export function aloftAt(p, duty) {
  const q = ((p % 1) + 1) % 1;
  return q <= duty || q >= 1 - duty ? -1 : (q - duty) / (1 - 2 * duty);
}

/** ...and how far through being down, and -1 in the air. */
export function downAt(p, duty) {
  const q = (((p + duty) % 1) + 1) % 1;
  return q <= 2 * duty ? q / (2 * duty) : -1;
}

/**
 * How far a leg is folded up to go through: quickly, as soon as it has let go,
 * and out again in good time to be stood on.
 */
export function tuckAt(p, duty) {
  const at = aloftAt(p, duty);
  return at < 0 ? 0 : Math.sin(Math.PI * at ** 0.78);
}

/** How much of the weight is on a foot: on quickly, off slowly. */
export function weightAt(p, duty) {
  const at = downAt(p, duty);
  return at < 0 ? 0 : Math.sin(Math.PI * at ** 0.72);
}

/** The jar of it landing, over before it is half way through. */
export function jarAt(p, duty) {
  const at = downAt(p, duty);
  return at < 0 ? 0 : Math.sin(Math.PI * clamp01(at / 0.6)) ** 2;
}

