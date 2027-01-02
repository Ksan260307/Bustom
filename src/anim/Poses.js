import { clamp01, lerp, smoothstep } from '../zmf/math.js';

// ============================================================
//  What a machine looks like while it is doing something.
//
//  There was one pose for a machine off the ground. It was the same going
//  forward, going up, going sideways and stopping, both sides of it were the
//  same, and it was held without moving for as long as the flight lasted:
//  eight frames taken a twelfth of a second apart came out as eight copies
//  of one picture.
//
//  Design notes:
//
//  - NEVER THE SAME ON BOTH SIDES. A machine with its knees together and
//    both arms out is a machine on a stand. Every pose here has a leg that
//    leads and a leg that is left behind, and the arms the other way round.
//  - ONE POSE FOR EACH THING IT CAN BE DOING, blended by how much of each it
//    is doing, so nothing is ever switched on. The springs do the getting
//    there; this file only says where.
//  - THE CHEST DOES NOT GO WHERE THE HIPS GO. Lying down into a run with the
//    chest pulled back up is a line with a bend in it. The same lean all the
//    way through is a plank. A few degrees between the two, then: at twenty,
//    with a knee drawn up to the chest, flat out was a machine kneeling.
//  - THE SHOULDER DOES THE POSING. An elbow is held at much the same bend
//    from one of these to the next. They went from six degrees to sixty-six
//    between going forward and going sideways, which in a fight is an arm
//    being pumped twice a second.
//
//  Degrees, all of them. For a limb that hangs: `hip` and `arm` are positive
//  going BACK, `knee` positive folding back, `elbow` positive folding
//  FORWARD, and `out` is away from the machine's middle. For the chest,
//  `pitch` is positive bowing, `yaw` toward the leading side, and `roll`
//  toward the leading side.
//
//  The first number of each pair is the side that leads.
// ============================================================

const pose = (o) => ({
  hip: [0, 0], knee: [0, 0], legOut: [0, 0],
  arm: [0, 0], armOut: [0, 0], elbow: [0, 0],
  pitch: 0, yaw: 0, roll: 0, ...o,
});

export const POSES = {
  /** Hanging in the air with nothing to do: weight on one hip, as it were. */
  idle: pose({
    hip: [-30, 8], knee: [44, 18], legOut: [5, 7],
    arm: [-4, 12], armOut: [17, 15], elbow: [34, 20],
    pitch: -4, yaw: 7,
  }),
  /** Flat out: one line from the head to the toes, and one knee off it. */
  forward: pose({
    hip: [-9, 17], knee: [37, 9], legOut: [4, 3],
    arm: [52, 66], armOut: [24, 16], elbow: [24, 16],
    pitch: -7, yaw: 8,
  }),
  /** Thrown backward: the feet and the hands are the last to hear about it. */
  back: pose({
    hip: [-58, -26], knee: [36, 20], legOut: [6, 13],
    arm: [-40, -18], armOut: [20, 34], elbow: [38, 28],
    pitch: 15, yaw: -10,
  }),
  /**
   * Sideways, and the leading side is the one it is going toward: that knee
   * comes up and that arm across, and the other half of it is strung out
   * behind.
   */
  side: pose({
    hip: [-34, 6], knee: [74, 18], legOut: [-12, 33],
    arm: [-22, 20], armOut: [10, 48], elbow: [42, 22],
    pitch: -3, yaw: 18, roll: -10,
  }),
  /** Pushing off: all of it in the one line, and the arms thrown down. */
  spring: pose({
    hip: [8, 20], knee: [6, 12], legOut: [4, 6],
    arm: [30, 44], armOut: [30, 24], elbow: [12, 10],
    pitch: -12, yaw: 4,
  }),
  /** Going up: one knee driven, the other leg left behind with its toe down. */
  rise: pose({
    hip: [-62, 16], knee: [88, 10], legOut: [3, 5],
    arm: [24, 40], armOut: [22, 14], elbow: [26, 18],
    pitch: -7, yaw: 8,
  }),
  /** Coming down: arms up off it, knees ready. */
  fall: pose({
    hip: [-46, 4], knee: [46, 30], legOut: [10, 18],
    arm: [-12, 8], armOut: [66, 54], elbow: [30, 22],
    pitch: 9, yaw: 8,
  }),
  /** About to be on the floor: feet out for it, one before the other. */
  land: pose({
    hip: [-44, -16], knee: [30, 48], legOut: [6, 14],
    arm: [4, 26], armOut: [54, 46], elbow: [34, 24],
    pitch: 4, yaw: 8,
  }),
  /** Standing on the brakes. The feet go out in front and the chest comes up. */
  brake: pose({
    hip: [-60, -28], knee: [26, 54], legOut: [9, 17],
    arm: [-24, 10], armOut: [58, 62], elbow: [36, 26],
    pitch: -17, yaw: -8,
  }),
  /** In the middle of a cut, with something to push off. */
  strike: pose({
    hip: [-44, 31], knee: [62, 24], legOut: [8, 13],
    arm: [30, 30], armOut: [44, 44], elbow: [24, 24],
  }),
  /** On the ground and carried: down low over the front foot. */
  skate: pose({
    hip: [-46, 27], knee: [68, 24], legOut: [5, 8],
    arm: [44, 60], armOut: [26, 20], elbow: [28, 20],
    pitch: 1, yaw: 10,
  }),
  /**
   * On the ground and stopping: a foot out in front to stop against, the
   * weight back over the other one. What it is leaning back by is the
   * carriage's, so the chest has nothing to add to it.
   */
  skid: pose({
    hip: [-38, -26], knee: [13, 78], legOut: [6, 12],
    // Out to the sides and down, to balance on. Forward, with the elbow shut,
    // whatever was in the hand came up across its own machine's face.
    arm: [10, 34], armOut: [50, 40], elbow: [16, 20],
    pitch: -3, yaw: -12,
  }),
};

const LIMBS = ['hip', 'knee', 'legOut', 'arm', 'armOut', 'elbow'];
const BODY = ['pitch', 'yaw', 'roll'];

/** Somewhere to add poses up. */
export const blankPose = () => pose({
  hip: [0, 0], knee: [0, 0], legOut: [0, 0], arm: [0, 0], armOut: [0, 0], elbow: [0, 0],
});

/**
 * The poses, added up by weight. Whatever is left over under a whole one is
 * `idle`, and past a whole one they share it out.
 *
 * @param {object} out     from `blankPose`
 * @param {object} weights name -> 0..1
 * @param {number} way     +1 or -1: which side a sideways pose leads with,
 *   against the side everything else leads with
 */
export function mixPoses(out, weights, way = 1) {
  let sum = 0;
  for (const name in weights) sum += weights[name];
  const over = sum > 1 ? 1 / sum : 1;
  for (const k of LIMBS) { out[k][0] = 0; out[k][1] = 0; }
  for (const k of BODY) out[k] = 0;
  add(out, POSES.idle, Math.max(0, 1 - sum), 1);
  for (const name in weights) {
    if (weights[name] > 1e-3) add(out, POSES[name], weights[name] * over, name === 'side' ? way : 1);
  }
  return out;
}

function add(out, p, w, way) {
  if (w <= 0) return;
  const lead = way > 0 ? 0 : 1;
  for (const k of LIMBS) {
    out[k][0] += p[k][lead] * w;
    out[k][1] += p[k][1 - lead] * w;
  }
  out.pitch += p.pitch * w;
  out.yaw += p.yaw * w * way;
  out.roll += p.roll * w * way;
}

// ============================================================
//  Cutting.
// ============================================================

/**
 * One press after another, as one thing.
 *
 * There was one cut, flat, out and back, and nothing below the shoulder took
 * any part in it. These are four, each starting about where the last one
 * finished, and the last of them ends the sentence.
 *
 * Each is a plane and how far round it the blade goes. `tilt` leans the plane
 * over: nothing is flat across at the height of the chest, ninety is straight
 * up and down. Along it zero is dead ahead, positive is out to the blade's own
 * side (or up), negative is across the body (or down). `turn` takes the whole
 * machine round once, the way the blade is going.
 *
 * `wind` and `hit` are when, out of one, it stops drawing back and when the
 * edge has gone all the way through. What is left after that is held: a cut
 * that is on its way to the next one before it has finished is a wave.
 *
 * `foot` is which foot goes in with it, against the blade's own side: a hand
 * coming across goes with the other foot, and one coming back out with its
 * own. `deep` is how far in, and `bow` how far over it the machine goes, in
 * radians. Arms alone were doing this, on a machine stood to attention.
 */
export const CUTS = [
  { seconds: 0.36, tilt: -14, from: -118, to: 104, wind: 0.26, hit: 0.52, turn: 0, foot: -1, deep: 1, bow: 0.17 },
  { seconds: 0.36, tilt: 52, from: 128, to: -96, wind: 0.28, hit: 0.54, turn: 0, foot: 1, deep: 0.85, bow: 0.06 },
  { seconds: 0.5, tilt: 10, from: -104, to: 100, wind: 0.18, hit: 0.7, turn: 1, foot: -1, deep: 0.9, bow: 0.12 },
  { seconds: 0.54, tilt: 84, from: 158, to: -66, wind: 0.34, hit: 0.52, turn: 0, foot: -1, deep: 1.15, bow: 0.3 },
];

/**
 * What the legs do about a cut, on the ground. Sat back on the hind one while
 * it is drawn, and in over the other as it lands. The first of each pair is
 * the foot that goes in.
 */
export const LUNGE = {
  drawn: { hip: [-16, 4], knee: [26, 44] },
  landed: { hip: [-52, 35], knee: [58, 22] },
  out: [5, 9],
};

/** Which cut this is, for a count of them that has been going up. */
export const cutAt = (t) => CUTS[Math.floor(t) % CUTS.length];

/**
 * How far round its plane the blade is, `u` of the way through a cut.
 *
 * Drawn back a little further first, then all of it at once, and then still
 * creeping on after it has landed.
 */
export function cutAngle(cut, u) {
  const dir = Math.sign(cut.to - cut.from);
  const back = cut.from - dir * 10 * smoothstep(0, cut.wind, u);
  const t = clamp01((u - cut.wind) / (cut.hit - cut.wind));
  const through = 1 - (1 - t) ** 3;
  return lerp(back, cut.to, through) + dir * 9 * smoothstep(cut.hit, 1, u);
}
