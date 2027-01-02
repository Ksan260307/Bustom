import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep } from '../zmf/math.js';
import { reachAlong } from '../core/Assembly.js';
import { seatSocket } from '../core/Rig.js';
import { carries, isArmed, isBack, isWaist } from '../core/Temper.js';
import { chase, Sprung } from './Spring.js';
import {
  aloftAt, BEAST, dutyAt, jarAt, paceAt, standsLikeABeast, tuckAt, turnAt, weightAt,
} from './Beast.js';
import { blankPose, cutAngle, cutAt, LUNGE, mixPoses, POSES } from './Poses.js';
import {
  SLIDE, RETREAT, RUN, BALL, LEG_SLEW, CHAIN_FALLOFF_DEFAULT,
} from '../core/constants.js';

// ============================================================
//  Procedural animation driven by bone ATTRIBUTE.
//
//    LEG    1 leg -> hop      2 legs -> walk      3+ -> multileg
//    ARM    swings while travelling, points at the lock while armed
//    FACE   looks down the travel vector, snaps to the lock
//    CUSTOM whatever the builder wired up in the editor
//
//  Every joint is posed in its own parent frame, but its axes are solved
//  from the BODY frame at bind time. A leg hanging straight down and a leg
//  sticking out sideways need completely different local rotation axes to
//  produce the same "step forward", and this is where that is worked out.
// ============================================================

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** The sine of the widest a hip swings, so the gait can clamp without trig. */
const SIN_SWING = Math.sin(RUN.swing * DEG);

const _q = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _axis2 = new THREE.Vector3();
const _t2 = new THREE.Vector2();
const _push = new THREE.Vector3();
const ZERO = new THREE.Vector3();
const _foot = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _armv = new THREE.Vector3();
const _paxis = new THREE.Vector3();
const _rate = new THREE.Vector3();
const _pq = new THREE.Quaternion();
const _rest = new THREE.Quaternion();
const _sq = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _bq = new THREE.Quaternion();
const _aq = new THREE.Quaternion();
const _tq = new THREE.Quaternion();
const _dir = new THREE.Vector3();
const _step = new THREE.Vector3();
const _evenHip = new THREE.Quaternion();
const _evenKnee = new THREE.Quaternion();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _pace = { trot: 0, gallop: 0 };
/** As near as a foot gets to its hip, on a thigh and a shin of these lengths. */
const leastOf = (a, b) => Math.abs(a - b) + 0.12 * Math.min(a, b);
const _backQ = new THREE.Quaternion();
const _thighQ = new THREE.Quaternion();
const _hipAt = new THREE.Vector3();
const _upper = new THREE.Vector3();
const _lower = new THREE.Vector3();

/**
 * Standing on what is there rather than on what the middle of the machine
 * is over. `reach` is how far a foot will stretch for a surface below it —
 * beyond that it is a ledge, and a leg does not reach down a ledge.
 */
const PLANT = {
  reach: 1.1,
  ease: 0.09,
  maxAngle: 0.45,
  passes: 3,
  share: 0.7,
  /** How far into a surface a foot may go before anyone minds. */
  slack: 0.03,
};
/**
 * A foot that is down, while the machine turns round over it.
 *
 * `_pivots` works out where the leg ought to be and the leg gets there a few
 * hundredths late, so a foot came down still travelling and was picked up
 * already gone: a STRIDER slid each of them two and a half metres to face the
 * other way. So once it is down it is kept where it came down, to the
 * centimetre, for as long as it is down.
 *
 * `touch` is how near the floor is down, in metres; `reach` how far from where
 * the pose has it a foot may be kept, in leg lengths; `lets` and `rests` the
 * half-lives it is given back over, in the air and standing.
 */
const HOLD = { from: 0.2, touch: 0.09, reach: 0.4, lets: 0.045, rests: 0.16, passes: 4 };
// Scratch for reading an angle's direction back off a quaternion.
const _lv = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _box = new THREE.Box3();
const _goal = new THREE.Vector3();
const BODY_X = new THREE.Vector3(1, 0, 0);
const BODY_Y = new THREE.Vector3(0, 1, 0);
const BODY_Z = new THREE.Vector3(0, 0, 1);

/**
 * How far a full stagger throws the carriage: pitch, roll and a dip, in
 * radians and metres.
 *
 * A round lands on the BODY, not on the feet, so the machine rocks away
 * from where it was hit — shot in the chest, the top goes backwards. That
 * is the opposite of the lean a run produces, where the feet drive and the
 * top lags behind, and getting the sign wrong makes a machine bow politely
 * to whoever just shot it.
 */
const FLINCH = { pitch: 0.34, roll: 0.26, drop: 0.11, sprawl: 2.6 };

/**
 * How fast one round sets it going, in degrees a second at the waist and
 * radians a second for the whole of it. The heaviest is about twenty-five
 * degrees back at the chest and ten over all, a twentieth of a second after.
 */
const JOLT = { pitch: 1500, roll: 1100, yaw: 1300, lean: 8 };

/**
 * How far a full landing folds the machine, in degrees at the hip.
 *
 * A machine that drops out of the sky and carries on running as if nothing
 * happened weighs nothing, whatever its stats say. This is where the weight
 * is actually seen.
 */
const BRACE = { bend: 40 };

/**
 * The same thing for a machine too light to plant itself.
 *
 * Its knees give and it is up again: the physics takes nothing off it for
 * coming down, so this is a picture and costs nobody anything. Without it a
 * machine came down at twenty-four metres a second and did not bend. `from`
 * and `over` are how fast it was falling, in metres a second, and `most` is
 * how much of a full landing it comes to. Down, held for `hold`, and let go.
 *
 * What stops at the floor is the machine's own height off it, and a machine in
 * the air has its feet drawn up. So for `reach` seconds the rest of it carries
 * on down at the speed it was coming until its feet are there too: it was
 * stopping dead a metre and a half up, on nothing.
 */
const TOUCH = { from: 4, over: 10, most: 0.72, hold: 0.09, fade: 0.1, reach: 0.18 };

/**
 * And the other end of it. For `held` of a second it is the push and not the
 * flight: both legs out straight behind it, and then the knee comes up.
 *
 * It left the floor in the shape it was going to be in for the next second,
 * which is a machine on a lift. `from` is how much faster upwards it has to
 * have got in one step, in metres a second.
 */
const SPRING_OFF = { held: 0.15, from: 4 };

/**
 * Round a corner: over toward the inside of it.
 *
 * It leaned the way it was sliding, and what turns faster than it can change
 * where it is going slides outwards. So every machine there is went round
 * every corner leaning out of it, like a bus. `by` is radians for a metre a
 * second a second toward the middle, `floor` and `air` the most of it on its
 * feet and off them, and `chest` how much further over the chest goes.
 */
const BANK = { by: 0.0062, floor: 0.22, air: 0.46, chest: 0.7, half: 0.07 };

/**
 * The floor coming up: how many seconds off it is when the feet start out for
 * it, when they are there, and how far back it sits on them for a metre a
 * second forward, in radians, up to `most`.
 *
 * It flew all the way down as it had flown, feet up behind it, and what came
 * down on the floor at twenty-eight metres a second was its knees.
 */
const MEET = { from: 0.4, by: 0.13, sit: 0.012, most: 0.2 };

/** Carried forward, how much further it lies down into it than it ran. */
const GLIDE = { lean: 0.16 };
/**
 * Carried forward on two legs: where the feet are on the floor, not what the
 * joints are doing over it.
 *
 * It was drawn in angles, off a body that was itself lying down into it, so
 * the further something leaned the further back its front shin went: the four
 * quickest machines there are went along flat out on one knee. So the front
 * foot is put down where a foot would go, `fore` of a leg ahead of its hip,
 * and the other one is strung out behind at `long` of its length. `low` is how
 * much of the leg the hips come down by, and `belly` how much of the room
 * there is under the machine.
 */
const STRIDE_OUT = { low: 0.27, belly: 0.6, fore: 0.27, long: 0.955, toe: 0.05 };
/**
 * ...and which foot is the front one. It changes over every so often, as a
 * skater's does, and into a corner it is the inside one.
 *
 * It was always the left. Something quick enough to be carried for as long as
 * the stick is held went from one side of the arena to the other without
 * moving, like a piece on a board. `every` is seconds on one foot, `half` how
 * quick the change is, `lift` how high the foot comes through, out of the
 * length of a leg, and `over` how far it leans onto the foot it is on.
 */
const SKATE = { every: 0.8, half: 0.045, lift: 0.1, over: 0.055, corner: 0.5 };
/** How much of its lean a machine that is carried level gives up. */
const PRONE = 0.6;
/**
 * Throwing itself: how hard the whole of it goes over the way it is going, in
 * radians a second, and how much of a dip that comes with.
 *
 * Every machine leaned by how FAST it was going, in metres a second, and the
 * big ones are slow: a COLOSSUS dashed across the arena without so much as
 * nodding, and a tank slid along its rails. A dash is the same effort for all
 * of them. This is a knock rather than a pose, so what weighs more goes over
 * further and is longer about coming back.
 *
 * Going forward on two legs it was a knock of three degrees on a machine with
 * its feet together, and before that had come to anything it was stopping. So
 * for `held` of a second it is thrown `over` this far, in radians, and is not
 * stopping. Anything that goes along level sits back on its tail instead, by
 * `squat` times the knock, as whatever has its engines behind it does. And
 * what is on wheels keeps them on the floor: `wheels` of it, and no further
 * over than `edge`.
 *
 * Up and down it is held the same way, there being no foot to go over on: chest
 * first going up, by `rise`, and head first coming down, by `dive`.
 */
const SURGE = {
  lean: 2.6, dip: 1.5, held: 0.2, over: 0.34, squat: 1.9, three: 5, wheels: 0.4, edge: 0.1,
  rise: 0.3, dive: 0.62,
};
/**
 * How far down a leg may let the body, carried along the floor: out of the
 * length of the leg, and out of how much room there is under the belly.
 *
 * The shape is drawn in angles for a leg with one knee. On four joints the
 * same angles came to seventy hundredths of the leg, and the machine did it
 * on its stomach. Tried leaning by `lean` radians, since that is how it goes.
 */
const CROUCH = { leg: 0.42, belly: 0.72, lean: 0.4 };
/**
 * Four legs that stand UNDER a body, off the ground: the front pair and the
 * back pair, in degrees, the way `Poses.js` has them.
 *
 * Curled in like a beetle's is right for legs that stand out to the sides. A
 * wolf or a horse goes up with its knees to its chest and its back legs out
 * behind it, and comes down front feet first.
 */
const LEAP = {
  front: { idle: [-16, 42], up: [-46, 88], down: [-34, 20] },
  back: { idle: [10, 32], up: [40, 14], down: [-14, 44] },
  /** How far out to the side a foot may be, for the leg to be under it. */
  under: 0.34,
  /** Carried along the floor: front feet out ahead, back ones behind. */
  skate: { front: [-24, 10], back: [44, 12] },
};
/**
 * Stopping on its feet: how far back it leans on them, in radians, and how
 * quickly it gets there and lets go.
 */
const SKID = { lean: 0.2, on: 0.035, off: 0.09 };

/**
 * How big a shot is, next to a round out of a gun that never stops. Something
 * that goes off once a second and moves nothing on the machine that fired it
 * is a noise.
 */
const KICK = {
  magnum: 5.5, sniper: 6, grenade: 5.5, shot: 5, spread: 4, missile: 2.2, beam: 2.4, laser: 6,
  charge: 5.5, pile: 7, wave: 4.5, mine: 3, chakram: 3.5, bouncer: 3, cluster: 5.5, vortex: 4.5,
  anchor: 3.5, orbital: 1.6,
};
/**
 * ...and what that comes to: degrees at the chest and radians over all, there
 * and then, and how much the knees give under it.
 *
 * It was a shove, handed to the same spring that holds the pose, and that had
 * it furthest back an eighth of a second after the flash had gone out: four
 * degrees of it, on a TITAN. It is back at once, and the spring is for coming
 * home.
 */
const RECOIL = { chest: 4.4, lean: 0.036, give: 0.08, fade: 0.11 };

/**
 * Seconds from one weapon to the next: down, across, and up with the new one.
 */
const READY = 0.3;

/**
 * A machine with nothing under it.
 *
 * Off the floor there is no stride to say how fast it is going, so the body
 * has to: it lies down into the speed, up to most of the way to flat, and
 * everything hung off it streams out behind. `lean` and `roll` are radians
 * per metre a second and `most` is where each stops.
 *
 * This was the walker's lean, sixteen degrees at the outside, and a machine
 * crossing the arena at thirty-eight metres a second stood up straight to do
 * it with its arms at its sides.
 */
const FLIGHT = {
  lean: 0.027, leanMost: 0.77, roll: 0.026, rollMost: 0.4,
  /** How the climb tips it back again. */
  climb: 0.011,
};

/**
 * How far over a machine may go in the air, all told, in radians: what is
 * carried upright, and what goes along level.
 *
 * It turns to face whoever it is locked onto, and then it leans into its speed
 * on top of that. Over the head of somebody the two came to eighty-five
 * degrees, and a tortoise hung in the air standing on its nose.
 *
 * And what goes along level is not leaning into anything. Its nose goes where
 * it is going, up on the way up and down on the way down, by `follow` of the
 * path: it went up off the floor with its head down and its tail in the air.
 */
const TIP = { upright: 0.92, level: 0.44, follow: 0.7, up: 0.42, down: 0.3, dip: 0.0035 };

/**
 * Lit up and going, which is a thing it does all at once.
 *
 * The body only answered to how fast it had got, so for the first third of a
 * second of it a machine marched along bolt upright with a flame coming out of
 * its back, and the heavy ones never did anything else. `lean` is what it lies
 * down to at least, in radians, and `rear` how hard a level one sits back on
 * its tail as it goes.
 */
const BURN = { lean: 0.34, rear: 1.5 };

/**
 * Driven backwards, by a dash or with the engines lit.
 *
 * Nothing had ever gone backwards faster than it could back away on its feet,
 * because the engines only pushed ahead, and the pose for backing away is one
 * of standing its ground: at forty-six metres a second it was a machine stood
 * to attention on a trolley. So it lies back into it, by `share` of what it
 * does going forward, and sits over its back foot. `from` is how fast that
 * starts and is all there, in shares of its own dash.
 */
const FLEE = { share: 0.8, from: [0.7, 0.95] };

/**
 * Turning round where it stands.
 *
 * The feet answered to how fast it was going and turning is not going
 * anywhere, so it went round like something on a shop counter, feet together,
 * and dragged them twelve metres across the floor to face the other way.
 *
 * `from` and `full` are how fast it has to be turning to pick them up, in
 * radians a second: under that it is only following somebody with its chest.
 * `step` is how far round it goes on one foot, and `most` how far a hip will
 * turn for it, and `knee` how far that knee comes up, in degrees.
 */
const PIVOT = { from: 0.35, full: 0.9, step: 0.62, most: 0.5, knee: 46 };

/**
 * A machine whose core says it is a fighter. See CORE_TRAITS.
 *
 * It lies down for nobody: what a body does in the air (`FLIGHT`) is a person
 * leaning into the wind, and an aircraft that does it is one on its way into
 * the ground. It goes where its nose is. Everything else it has to say it
 * says by rolling, a radian for `bank` metres a second sideways, and all the
 * way round when it dashes.
 */
const PLANE = {
  /** Radians a metre a second going sideways, a radian a second turning, and at most. */
  bank: 0.055, turn: 0.3, bankMost: 1.05,
  /** ...and how much longer a wing is than it looks, for keeping one off the floor. */
  droop: 1.3,
  /** How much of the way up or down the path it is on the nose follows, and at most. */
  climb: 0.75, climbMost: 0.45,
  /** Down a little going forward, and up a lot backing off. */
  dip: 0.004, rear: 0.015,
  /**
   * The roll: how fast it is going round at least, in radians a second, and
   * how much faster for every radian it has left. Most of it is over in a
   * fifth of a second and the last of it is let down gently: 0.41 in all.
   */
  least: 6, haste: 4,
  /** Nose up, as it throws itself backward. */
  flare: 8,
};

/**
 * What a shoulder does while the arm below it moves.
 *
 * `share` is the part of every arm movement the shoulder makes itself. The
 * arm makes the rest, so the hand ends up exactly where it was going to and
 * only the way there is different: about what a person's does, a third of
 * the reach coming from the blade and two thirds from the arm.
 *
 * The rest is what a shoulder does on its own, in degrees: `breath` and
 * `shrug` lift it, `drop` is a landing arriving in it, `kick` a shot going
 * back through it, and `lead` is each one going forward with its own arm.
 */
const SHOULDER = { share: 0.38, breath: 2.4, shrug: 9, drop: 13, kick: 12, lead: 0.4 };

/**
 * How each kind of joint gets where it is going: how quick, in radians a
 * second, and how damped. See Spring.js.
 *
 * A machine SNAPS into a shape and holds it. These were half as quick and
 * half as damped, quick at the root and slow at the tip so that every limb
 * was a whip, and in a fight that changes its mind twice a second nothing had
 * finished arriving before it was sent somewhere else: half a second for an
 * elbow to stop moving, and ten degrees past where it was going on the way.
 * One limb doing that is weight. All of them at once is a machine made of
 * rubber. What still whips is what hangs: a wing, a tail, a tentacle.
 */
const SPRING = {
  arm: [30, 0.82], fore: [28, 0.88],
  leg: [25, 0.82], shin: [23, 0.86],
  waist: [24, 0.86], face: [18, 0.9],
  /** Anything else on a bone of its own: a wing, a tail, a plate that opens. */
  fin: [13, 0.42],
  /**
   * And one that has been given a wave to follow. Loose enough to hang it was
   * also loose enough to ring: a bone told sixty degrees went eighty-two.
   */
  wave: [24, 0.75],
  /** Where a gun points is where it fires, so these two arrive. */
  aim: [36, 0.92], cut: [58, 0.82],
};

/**
 * What being thrown about does to whatever is hanging off a machine.
 *
 * `soft` is how hard a push has to be, in metres a second a second, to get
 * half way to the most it can do: a dash is ten times a walk setting off and
 * should not swing an arm ten times as far. `drag` and `whip` are radians at
 * the end of a limb, for being pushed and for being turned.
 *
 * An arm takes `arm` of it, and less again flat out. It has somebody holding
 * it up, and one that trails every turn is being worn rather than used.
 */
const THROWN = { soft: 42, drag: 0.6, whip: 0.075, wind: 0.009, most: 0.7, arm: 0.45 };

/** An arm of more links than this is a tentacle, and bends wherever it likes. */
const ELBOWED = 3;

/**
 * When a foot comes off the floor and when it is put back, in the same clock
 * the hip swings by. A quarter is as far back as the hip goes and three
 * quarters as far forward.
 *
 * The lift used to be centred on the back end of the swing, so half of it was
 * spent on a leg that was still pushing and the leg came through nearly
 * straight.
 */
const STEP = { lift: 0.2, down: 0.88, load: [24, 42], across: 9 };
/**
 * Once it is off its own legs, how long it stays off them.
 *
 * A dash is over in a fifth of a second, and a machine that was carried for
 * that long broke into a sprint on the way down from it: skating, pumping its
 * arms, skating again, twice a second, for as long as somebody kept dashing.
 * So it is carried until it has come down to `under` of what it can walk, and
 * never for less than `least` seconds.
 *
 * Or until it is not coming down any more. With the stick held forward it
 * never gets to `under`: it settles at what it runs at, and it was sliding
 * along at that with its legs behind it for as long as anybody held it. So a
 * speed that has stopped changing by more than `steady` metres a second a
 * second, for `after` seconds, and that legs can do, is one for legs. Dashes
 * come quicker than that one after another, and those are still one slide.
 */
const CARRIED = { under: 0.72, least: 0.3, steady: 9, after: 0.22 };
/** How much of a lean a machine on more than two legs keeps. */
const LEVEL = 0.16;
/**
 * And going too fast to walk, on however many legs: how much of the lean it
 * may have then, how far off the floor that may lift the feet on the high
 * side, out of the length of a leg, and how far its legs stream, in degrees,
 * going forward and going across.
 *
 * It had all of the lean, and forty degrees whichever way. Dashing sideways a
 * SPIDER was up on one row of feet with the other row eight metres in the air.
 */
const STREAM = { lean: 0.42, tip: 0.24, fore: 36, across: 15, knee: 13 };
/**
 * An insect the size of a building. It has the same legs going the same way as
 * a small one, and there is a great deal more of it to pick up each time: how
 * heavy it has to be, how much slower its feet go, and how much further it
 * goes down onto them and over from side to side.
 */
const PLOD = { from: [0.45, 0.85], freq: 0.62, sink: 2.4, rock: 2 };
/** How far an animal's head goes up and down with its front feet, in radians. */
const NOD = 0.16;
/** How much of the way toward where it is going a turret looks, of what a head does. */
const TURRET = 0.2;
/** And how far it rocks from one side's feet to the other's, in degrees. */
const ROCK = { roll: 1.5, pitch: 0.8 };
/** Arms on a body with more than two legs under it: how much of a stride they take. */
const RIDER = 0.34;
/** How much of the gap to the next leg along a foot may use up. */
const ROOM = 0.85;
/** Where in the cycle a foot lands, for anything that wants to hear it. */
const FOOTFALL = STEP.down;

/**
 * Hold a posed joint inside the travel its bone allows.
 *
 * `floorDeg` is a minimum the caller insists on — an aiming arm needs room
 * whatever the bone was set to. Which of the two limits applies is decided
 * by which way the joint has actually turned, so a knee can bend 130 forward
 * and 4 back; with `limitBack` unset both directions are the same number and
 * this behaves exactly as one cone always did.
 *
 * `limit` is the way it goes: ahead for a hip or a shoulder, shut for a knee
 * or an elbow. That is `node.ahead`. It was whichever way came out positive,
 * and what the panel calls forward was back, and a knee that goes the other
 * way, told to bend like a knee, was locked at four degrees.
 */
function limitQuat(q, part, floorDeg = 0, node = null) {
  // A shot-up joint does not open as far as an intact one.
  const wear = 1 - (node?.wear ?? 0) * 0.5;
  const fwd = Math.max(part.limit ?? 70, floorDeg) * wear;
  const back = ((part.limitBack ?? null) === null
    ? Math.max(part.limit ?? 70, floorDeg)
    : Math.max(part.limitBack, floorDeg)) * wear;

  // A hinge turns on one axis and no other. Everything the animator asked
  // for that was not about this axis is dropped here rather than being
  // limited, because a knee that wanders sideways by 5 degrees is not a knee
  // that has been limited — it is a knee that is broken.
  if (part.hinge && node) {
    const axis = Animator.spinAxisOf(node);
    if (axis) {
      const angle = 2 * Math.atan2(_lv.set(q.x, q.y, q.z).dot(axis), q.w);
      q.setFromAxisAngle(axis, angle);
    }
  }

  let maxDeg = fwd;
  if (back !== fwd && node) {
    // sin(t/2) about the axis, times cos(t/2): negative exactly when the
    // joint has swung the other way.
    const axis = Animator.spinAxisOf(node);
    maxDeg = axis && _lv.set(q.x, q.y, q.z).dot(axis) * q.w * (node.ahead ?? 1) < 0 ? back : fwd;
  }

  const max = maxDeg * DEG;
  const angle = 2 * Math.acos(clamp(Math.abs(q.w), -1, 1));
  if (angle <= max || max <= 0) return angle <= max ? q : q.slerp(_q2.identity(), 1);
  // A rotation is allowed round; a hinge is not.
  if (part.limitMode === 'wrap') return q;
  // Sprung: the overshoot comes back off the stop instead of parking on it.
  const keep = part.limitMode === 'bounce'
    ? Math.max(0, max - Math.min(angle - max, max))
    : max;
  return q.slerp(_q2.identity(), 1 - keep / angle);
}

/**
 * A joint's travel, which is not the same in both directions.
 *
 * Every joint used to be one cone: as far forward as back. A knee bends one
 * way, and there was no way to say so — so every knee could hyperextend
 * exactly as far as it could bend, which is most of why a leg chain looked
 * like a rope rather than like a leg.
 *
 * The mode decides what happens at the end. `clamp` stops dead, which is a
 * hard stop; `bounce` reflects the overshoot back, which is a sprung one;
 * `wrap` lets it carry round, for anything that is really a rotation.
 *
 * @param {number} angle signed radians about the bone's axis
 * @param {object} part the bone, for its limits and mode
 */
export function limitAngle(angle, part, wear = 0) {
  const worn = 1 - clamp01(wear) * 0.5;
  const fwd = (part.limit ?? 70) * worn * DEG;
  const back = ((part.limitBack ?? null) === null
    ? (part.limit ?? 70) : part.limitBack) * worn * DEG;
  const hi = angle >= 0 ? fwd : back;
  if (hi <= 0) return 0;
  const over = Math.abs(angle) - hi;
  if (over <= 0) return angle;
  const sign = Math.sign(angle);
  switch (part.limitMode) {
    // Reflected, and only as far as the stop again: a joint that bounces
    // past its own end stop is a joint with no end stop.
    case 'bounce': return sign * (hi - Math.min(over, hi));
    case 'wrap': return angle;
    default: return sign * hi;
  }
}

/**
 * Value noise: smooth, repeatable, and nothing like Math.random().
 *
 * A joint that jitters has to jitter the SAME way every time the machine is
 * built, or a replay of a fight is a different fight. This is a hash of the
 * integer part blended across the fraction, which costs two multiplies and
 * is deterministic for ever.
 */
function noiseAt(t) {
  const i = Math.floor(t);
  const f = t - i;
  const hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  };
  const a = hash(i);
  const b = hash(i + 1);
  const k = f * f * (3 - 2 * f);          // smoothstep, so it has no corners
  return a + (b - a) * k;
}

/**
 * A hip and a knee as `Poses.js` has them, for a leg that may fold the other way.
 *
 * They are drawn for a knee that goes forward. Turned over, what has to come
 * out the same is where the foot is, and for that the thigh goes back by as
 * much as the knee closes. It was half of it the other way round, whatever
 * the knee did: a machine on bird's legs told to put a foot out and stop put
 * it behind itself.
 */
const hipFor = (limb, hip, knee) => (limb.fold > 0 ? hip : hip + knee);

/** -1..1 for one cycle of `t` turns. */
export function waveAt(wave, t) {
  const u = ((t % 1) + 1) % 1;
  switch (wave) {
    case 'tri': return 1 - 4 * Math.abs(u - 0.5);
    case 'square': return u < 0.5 ? 1 : -1;
    case 'saw': return u * 2 - 1;
    // Sharp out, slow back. A recoil, a heartbeat, a piston — none of which
    // a sine can do, because a sine spends as long arriving as leaving.
    case 'pulse': return 2 * Math.exp(-u * 5.5) - 1;
    case 'noise': return noiseAt(t * 3.1);
    default: return Math.sin(u * TAU);
  }
}

export class Animator {
  constructor(rig, stats) {
    this.rig = rig;
    this.stats = stats;
    /**
     * The longest step this machine can take, in metres.
     *
     * A hip swinging RUN.swing either side of centre, on a leg of the
     * length this machine actually has. Everything about the gait is
     * measured against it — how long a step is, how fast the legs have to
     * cycle to cover the ground, and the speed past which no stride works
     * at all. It is the machine's number, not a designer's.
     */
    const reach = rig.limbs?.length
      ? rig.limbs.reduce((n, l) => n + (l.reach ?? 1), 0) / rig.limbs.length
      : 1;
    this.legReach = reach;
    /** How far out to the side of itself it goes. */
    this.span = Math.max(0.5, Math.abs(rig.bounds?.min.x ?? 1), Math.abs(rig.bounds?.max.x ?? 1));
    /** Where each head is looking, when it is not looking at somebody. */
    this._looks = [];
    /** How far off the floor it is, and not all at once. For `air`. */
    this.aloft = 0;
    /** How far out from the middle its furthest foot is: x across, y fore and aft. */
    this.stands = new THREE.Vector2(0.5, 0.5);
    this.stepMax = 2 * reach * Math.sin(RUN.swing * DEG);
    /**
     * How fast its legs will go round. Short ones go round quicker, on
     * anything that has legs: held to one number, a machine a metre and a
     * half to the hip gave up walking at fourteen and ran at thirty-one.
     */
    this.quick = clamp(Math.sqrt(3 / Math.max(0.5, reach)), 1, 1.4);
    /** The fastest the legs can honestly carry the machine, in m/s. */
    this.runCap = this.stepMax * Math.max(1, rig.limbs?.length ?? 1)
      * RUN.cadence * this.quick * RUN.flight;
    /** How much of a cycle each foot is down for. See `strideAt`. */
    this.duty = 0.25;
    /**
     * The longest step it can take SIDEWAYS, which is a different number.
     *
     * Limited by how wide the machine stands rather than by how far the leg
     * reaches — see RUN.sideStep. Big machines are the ones this shows up
     * on, because their legs are long relative to how far apart they are.
     */
    // Two legs open to go sideways, and a stance that is wider has room in
    // it for a longer step. Without it a machine with its feet together
    // went across on its toes, three and a quarter steps to the second.
    const open = rig.limbs?.length === 2 ? 2 * reach * Math.sin(STEP.across * DEG) : 0;
    this.sideStepMax = Math.max(0.4, ((rig.stance ?? 1) + open) * RUN.sideStep);
    /** And the fastest a machine can side-step, as opposed to skate. */
    this.sideCap = this.sideStepMax
      * Math.min(2, Math.max(1, rig.limbs?.length ?? 1)) * RUN.sideCadence;
    this.time = 0;
    this.gaitPhase = 0;
    this.gaitFreq = 0;
    this.hopCharge = 0;
    this.bodyBob = 0;
    this.bodyLean = new THREE.Vector2(); // x = pitch, y = roll
    /** 0..1, how much of the pose is a sideways skate rather than a walk. */
    this.slide = 0;
    /**
     * 0..1 — giving ground with a target held.
     *
     * Kept apart from the skate rather than folded into it. They are two
     * different shapes: one cants the legs to a side and the other reaches
     * them out in front, and a machine doing both at once is doing neither.
     */
    this.brace = 0;
    /**
     * 0..1 — carried forward faster than the legs can stride.
     *
     * The sideways skate's opposite number. Same reason, same shape, other
     * axis: above the machine's own run cap there is no step that reaches
     * the ground it is covering.
     */
    this.glide = 0;
    this._past = false;
    /** 0..1, how much of the way down to its feet it is taking step by step. */
    this._going = 0;
    /** 0..1 — stopping, with a foot out in front. */
    this.skid = 0;
    /** 0..1, how much faster than its own side-step that skate is going. */
    this.sideDeep = 0;
    /** How hard it has just come down, 0..1, heavy or not. */
    this.load = 0;
    this.dip = 0;
    this._dipT = 0;
    this._fell = 0;
    this._reachT = 0;
    /** How fast it is losing speed, and how long it has not been. */
    this._bleed = 0;
    this._wasPlanar = 0;
    this._steadyT = 0;
    /** What its engines were giving, and how fast that is going. */
    this._wasThrust = 0;
    this._easing = 0;
    /** 0..1, feet out for a floor it is about to be on. */
    this.meet = 0;
    /** A fighter going round: how much is left of it, which way, and dashes seen. */
    this.rollLeft = 0;
    this.rollWay = 1;
    this.dashed = 0;
    /** How hard it is going round a corner, positive to the left. See BANK. */
    this.corner = 0;
    /** The front foot of two, by side; where it has got to changing; how long. */
    this.front = 1;
    this.onto = 1;
    this._frontT = 0;
    this._springT = 0;
    /** What the knees are giving under a shot. See RECOIL. */
    this.give = 0;
    /** 0..1 — on its feet and cutting; how far into it; and which foot. */
    this.lunge = 0;
    this.into = 0;
    this.stepSide = 1;
    this.deep = 1;
    /** How far through getting the next weapon up it is, 1 being done. */
    this.readyT = 1;
    this.ready = 0;
    /** Whether the one leg of a machine with one is down, and how long for. */
    this.stood = true;
    this._standT = 0;
    /** Seconds since it last left the floor, and how long between hops. */
    this._hopT = 9;
    this.hopEvery = 0.6;
    /** Which way that skate is going, +1 or -1 in body space. */
    this.slideDir = 1;
    this.aimBlend = 0;
    /**
     * Things that HAPPEN, held for a moment so a bone can react to them.
     *
     * A drive source has to be a number a bone can read every frame, but
     * firing, landing, being hit and swapping weapons are all instants.
     * Each of these is set to 1 by the event and decays on its own, so a
     * bone driven by one fires and settles rather than being held open.
     */
    this.firePulse = 0;
    this.landPulse = 0;
    this.hurtPulse = 0;
    this.swapPulse = 0;
    /** 0..1, how much of a machine in full flight this pose is. */
    this.rush = 0;
    /** 0..1, how much further along it goes than up. See `_belly`. */
    this.prone = 0;
    /** 0..1, whether it is carried level and not upright. See TIP. */
    this.level = 0;
    /** 0..1, how much of what its feet are doing is turning round. */
    this.turning = 0;
    /** 0..1, how lit its engines are, and were. */
    this.burning = 0;
    /** How much going a metre a second is worth, to one as slow as this. */
    this.effort = 1;
    /** Cuts made, and how far through the present one, as one number. */
    this.cutT = 0;
    /** 0..1, whether there is a blade out to be cutting with. */
    this.cut = 0;
    /** The hips turning into a cut, radians about the vertical. */
    this.bodyTwist = 0;
    /** The rest of what a cut is doing, in degrees. See Poses.js. */
    this.cutAngle = 0;
    this.cutBend = 0;
    this.cutTilt = 0;
    this.cutYaw = 0;
    this.cutPitch = 0;
    this.cutBow = 0;
    /** Which hand the blade is in. */
    this.cutSide = 1;
    /** Which weapon is live, so weapon bones know whether they are up. */
    this.activeWeapon = null;
    /**
     * Direction of travel in the body's own horizontal plane, as (x, z).
     * Legs step along THIS, not along the nose — strafing should put the feet
     * out sideways, the way inertia actually carries you.
     */
    this.travel = new THREE.Vector2(0, 1);
    this.travelBlend = 0;
    /** Body-local velocity, kept so the float poses can read it. */
    this.localVel = new THREE.Vector3();
    this._prevLocalVel = new THREE.Vector3();

    /** How hard it is being pushed, 0..1 along each of its own axes. */
    this.accel = new THREE.Vector3();
    /** The same, without whatever part of it is only slowing down. */
    this.push = new THREE.Vector3();
    /** And how fast it is being turned, in radians a second. */
    this.spin = new THREE.Vector3();
    this._wasVel = new THREE.Vector3();
    this._wasQ = new THREE.Quaternion();
    this._felt = false;
    /** How much of each pose in Poses.js this is, and what they come to. */
    this.flow = {
      forward: 0, back: 0, side: 0, rise: 0, fall: 0, brake: 0, land: 0,
      strike: 0, skate: 0, skid: 0, spring: 0,
    };
    this.sideWay = 1;
    this.pose = blankPose();
    /** 0..1, whether the legs have anything to push against. */
    this.loose = 0;
    /** How much longer it stays off its legs whatever its speed. */
    this._carriedT = 0;
    /** 0..1, how much of hovering about there is in what it is doing. */
    this.calm = 1;
    /** The carriage and the chest, on springs of their own. */
    this._lean = { x: new Sprung(), y: new Sprung(), twist: new Sprung(), sink: new Sprung() };
    this._chest = { pitch: new Sprung(), yaw: new Sprung(), roll: new Sprung() };
    /** The whole carriage as one turn, and how far off its spot it hangs. */
    this.carriage = new THREE.Quaternion();
    /** The same, and the way the body itself is lying under it. */
    this._tilt = new THREE.Quaternion();
    this.yaw = 0;
    this.heave = new THREE.Vector3();
    /** Once round, in the cut that goes once round. Radians. */
    this.cutSpin = 0;
    /** How far the lowest foot is off the floor its pose was drawn on. */
    this.footing = 0;
    this.running = 0;
    this._wasLoad = 0;
    /**
     * An animal rather than an insect, and which of its paces it is in: how
     * much of a trot, how much of a gallop. See Beast.js.
     */
    this.beast = false;
    /** How far round into the way it is going it has turned, in radians. */
    this.veer = 0;
    this._floorQ = new THREE.Quaternion();
    /** 0..1, driven backwards rather than walking backwards. See FLEE. */
    this.flee = 0;
    /** Seconds left of being thrown by a dash, and which way. See SURGE. */
    this._flungWay = 1;
    this._flungUp = 0;
    this._flungT = 0;
    /** How far down on its legs it goes to be carried. See STRIDE_OUT. */
    this.crouched = 0;
    /** The joints in its back, which are the ones with legs beyond them. */
    this.backs = [];
    /** The sine of the widest its hips swing. */
    this.sinSwing = SIN_SWING;
    /** How far it is from one foot to the next, and how far down it can go on them. */
    this.nextTo = Infinity;
    this.inLine = false;
    this.folds = Infinity;
    this.trot = 0;
    this.gallop = 0;
    /**
     * What its feet coming down do to the rest of it: how it rocks, how much
     * of the weight is on the front ones, and how far down on its legs it is.
     */
    this.hipGain = 1;
    this.gaits = { pitch: 0, roll: 0, jar: 0, borne: 0, fore: 0, floor: 0, flex: 0, sway: 0 };
    /** How quickly a leg goes where it is sent. See `_commit`. */
    this.slew = LEG_SLEW;
    /** Where it is aiming, in its own carriage. */
    this.aimAt = new THREE.Vector3(0, 0, 1);
    /** Heavier is slower to answer, all over. */
    this.heft = lerp(1.18, 0.6, clamp01(stats?.weightClass ?? 0.3));
    /**
     * Where a hanging leg wants to swing to, in the body's own (x, z).
     * A limb with no floor under it is a pendulum: it lags behind whatever
     * the machine is doing, trailing acceleration and dragging against
     * travel. Everything the FLOAT poses do is built on this one vector.
     */
    this.legSway = new THREE.Vector2();
    this._bind();
    // Last: it drives the gait for real, so everything the gait reads has
    // to exist first — the joint axes _bind resolves most of all.
    this._calibrate();
  }

  /**
   * Back to a machine that has just been built: standing still, mid-stride
   * of nothing, no swing left over.
   *
   * A machine that comes back from a wreck used to keep the pose and the
   * momentum of its previous life — it respawned already walking, and
   * because the limbs decide where its guns point, the first shots of the
   * new life came out of a barrel that was still finishing the old one.
   */
  reset() {
    this.time = 0;
    this.gaitPhase = 0;
    this.gaitFreq = 0;
    // A weapon bone starts wherever the weapon it is bound to says it
    // should be, rather than swinging into place on the spawn pad.
    for (const node of this.rig.weaponBones ?? []) {
      node.deployT = undefined;
      node.deployV = 0;
    }
    // Nothing about the pose it was in — or the ground it was standing on —
    // should follow a machine into its next life.
    for (const node of this.rig.joints) {
      node.poseQ = null;
      node.vel?.set(0, 0, 0);
      node.plantApplied = 0;
      node.reach = 0;
    }
    for (const limb of this.rig.limbs ?? []) { limb.plantY = 0; limb.held = false; limb.slip?.set(0, 0, 0); }
    this.hopCharge = 0;
    this.bodyBob = 0;
    this.bodyLean.set(0, 0);
    this.slide = 0;
    this.brace = 0;
    this.glide = 0;
    this._past = false;
    this._going = 0;
    this._carriedT = 0;
    this.skid = 0;
    this.sideDeep = 0;
    this.load = 0;
    this.dip = 0;
    this._dipT = 0;
    this._fell = 0;
    this._reachT = 0;
    this._bleed = 0;
    this._wasPlanar = 0;
    this._steadyT = 0;
    this._wasThrust = 0;
    this._easing = 0;
    this.meet = 0;
    this.rollLeft = 0;
    this.rollWay = 1;
    this.dashed = 0;
    this.corner = 0;
    this.front = 1;
    this.onto = 1;
    this._frontT = 0;
    this._springT = 0;
    this.give = 0;
    this.lunge = 0;
    this.into = 0;
    this.stepSide = 1;
    this.deep = 1;
    this.cutBow = 0;
    this.readyT = 1;
    this.ready = 0;
    this.stood = true;
    this._standT = 0;
    this._hopT = 9;
    this.hopEvery = 0.6;
    this.slideDir = 1;
    this.aimBlend = 0;
    this.firePulse = 0;
    this.aloft = 0;
    this.landPulse = 0;
    this.hurtPulse = 0;
    this.swapPulse = 0;
    this.rush = 0;
    this.cutT = 0;
    this.cut = 0;
    this.bodyTwist = 0;
    this.veer = 0;
    this._flungT = 0;
    this.trot = 0;
    this.gallop = 0;
    for (const k in this.gaits) this.gaits[k] = 0;
    this.activeWeapon = null;
    this.travel.set(0, 1);
    this.travelBlend = 0;
    this.localVel.set(0, 0, 0);
    this._prevLocalVel.set(0, 0, 0);
    this.legSway.set(0, 0);
    this.accel.set(0, 0, 0);
    this.push.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this._felt = false;
    for (const k in this.flow) this.flow[k] = 0;
    this.sideWay = 1;
    this.loose = 0;
    for (const k in this._lean) this._lean[k].set(0);
    for (const k in this._chest) this._chest[k].set(0);
    this.carriage.identity();
    this.heave.set(0, 0, 0);
    this.cutSpin = 0;
    this.footing = 0;
    this.running = 0;
    this._wasLoad = 0;
    for (const node of this.rig.joints) {
      node.target.identity();
      node.spinPhase = undefined;
    }
    this.rig.resetPose();
    return this;
  }

  /**
   * Resolve, once, the body-frame axes each joint should rotate about.
   *
   * Rotating a bone about axis A moves its tip along (A x S), where S is the
   * shaft direction. So to step the foot forward we want A x S along body Z,
   * which gives A = Z x S; to lift the foot we want A x S along body Y.
   */
  _bind() {
    const rig = this.rig;
    rig.root.updateMatrixWorld(true);
    const rootQInv = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert();

    // Where each leg ends, for every joint above the last one in it.
    const ends = new Map();
    for (const { chain, sole } of rig.limbs) {
      const last = chain[chain.length - 1];
      const at = (sole ?? ZERO).clone().applyMatrix4(last.joint.matrixWorld);
      for (const node of chain) if (node !== last) ends.set(node, at);
    }

    for (const node of rig.joints) {
      // Orientation of the bone root, expressed in the body frame.
      const boneQ = node.group.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQInv);
      const toBone = boneQ.clone().invert();
      node.boneWorldQ = boneQ;
      node.toBone = toBone;
      /** Where it actually turns, which is half way down the bone. */
      node.pivot = node.joint.getWorldPosition(new THREE.Vector3());
      node.vel = new THREE.Vector3();

      // Shaft direction in body space.
      const shaft = new THREE.Vector3(0, 1, 0).applyQuaternion(boneQ).normalize();
      node.shaft = shaft;
      /*
       * What a hip has to move is the foot, and the foot is not at the end
       * of the thigh. A leg that goes up before it comes down has them on
       * opposite sides of the joint: worked out from the thigh, a spider's
       * feet went forward while they were on the floor and back through the
       * air, and it walked everywhere on a moving pavement.
       */
      const foot = ends.get(node);
      const reach = foot ? foot.clone().sub(node.pivot) : shaft;
      if (foot) { if (reach.lengthSq() > 0.01) reach.normalize(); else reach.copy(shaft); }

      const stride = new THREE.Vector3().crossVectors(BODY_Z, reach);
      if (stride.lengthSq() < 1e-6) stride.copy(BODY_X);
      stride.normalize();

      // A leg hanging straight down genuinely CANNOT raise its own tip by
      // rotating the hip — that is what the knee is for. Flag it rather than
      // substituting an axis that would just double the stride.
      const lift = new THREE.Vector3().crossVectors(BODY_Y, reach);
      const liftDegenerate = lift.lengthSq() < 1e-4;
      if (liftDegenerate) lift.copy(stride);
      lift.normalize();

      /*
       * And a leg that stands out to the side swings round, like a door,
       * rather than over: pitched about the machine's own width, the front
       * pair of a spider put its knees through the floor of its own body.
       * The foot goes the same way either way.
       */
      if (foot && rig.limbs.length > 2) {
        const round = 0.85 * smoothstep(0.25, 0.65, Math.abs(reach.x));
        stride.multiplyScalar(1 - round).addScaledVector(BODY_Y, Math.sign(reach.x) * round).normalize();
      }

      const splay = new THREE.Vector3().crossVectors(BODY_X, reach);
      if (splay.lengthSq() < 1e-6) splay.copy(lift);
      splay.normalize();

      /** Fore/aft step. */
      node.axisStride = stride.clone().applyQuaternion(toBone).normalize();
      /** Raise/lower the tip. */
      node.axisLift = lift.clone().applyQuaternion(toBone).normalize();
      /** Sideways fan. */
      node.axisSplay = splay.clone().applyQuaternion(toBone).normalize();
      /*
       * Across: the turn that carries the tip toward +X. For something that
       * already points across there is no such turn, and it takes the one
       * that is left.
       */
      const across = new THREE.Vector3().crossVectors(shaft, BODY_X);
      if (across.lengthSq() < 0.02) across.copy(BODY_Y);
      node.axisSide = across.normalize().applyQuaternion(toBone).normalize();
      /** Round, as a door goes. */
      node.axisUp = BODY_Y.clone().applyQuaternion(toBone).normalize();
      /** Twist along the shaft. */
      node.axisTwist = new THREE.Vector3(0, 1, 0);
      /*
       * And the same for a joint somebody has set to twist, which is one of a
       * pair as often as not: the other way round on the left, or two fins
       * that are each other's reflection both turn to the right.
       */
      node.axisRound = new THREE.Vector3(0, node.pivot.x < -1e-3 ? -1 : 1, 0);
      /** 0 when rotating this joint cannot raise its own tip. */
      node.liftScale = liftDegenerate ? 0 : 1;

      node.target = new THREE.Quaternion();

      // Which side of the body is this bone on? Drives mirrored gaits.
      const p = node.group.getWorldPosition(new THREE.Vector3());
      node.side = Math.sign(Number(p.x.toFixed(4))) || 1;
      node.restPos = p;
    }

    // What each arm has in its hand, however far down the arm that is.
    for (const node of rig.armBones ?? []) {
      node.holds = new Set();
      const under = [...(node.part.children ?? [])];
      while (under.length) {
        const p = rig.assembly?.get(under.pop());
        if (!p) continue;
        if (p.kind === 'equip') node.holds.add(p.equipType);
        under.push(...(p.children ?? []));
      }
      if (node.holds.has('blade')) this.cutSide = node.side;
    }

    // Order each limb chain: [hip, knee, ankle, ...]
    for (const limb of this.rig.limbs) {
      limb.chain.forEach((n, i) => { n.chainIndex = i; n.chainLength = limb.chain.length; });
      this._bindLeg(limb);
    }
    this._bindUpper();
    this._assignPhases();
    this.beast = this.stats.gait === 'multileg' && this.stats.tread !== 'insect'
      && (this.stats.tread === 'beast' || standsLikeABeast(this.rig.limbs));
    if (this.beast) {
      // However far out it stands, an animal goes up with its knees to its chest.
      for (const limb of this.rig.limbs) limb.under = true;
      const { limbs } = this.rig;
      this.hipGain = limbs.reduce((n, l) => n + Animator.gainOf(l.root), 0) / limbs.length;
      this.sinSwing = Math.sin(Math.min(BEAST.swing[0], BEAST.swing[1] / Math.max(0.2, this.hipGain)) * DEG);
      this.slew = LEG_SLEW * BEAST.slew;
      for (const n of this.rig.customBones ?? []) n.isBack = isBack(this.rig.assembly, n.part);
      for (const limb of limbs) limb.backs = limb.root.over.filter((n) => n.isBack);
      this.backs = (this.rig.customBones ?? []).filter((n) => n.isBack);
      for (const n of this.backs) n.axisPitch = BODY_X.clone().applyQuaternion(n.toBone).normalize();
      this._fallIn();
    }
  }

  /** How long a step it takes, at the pace it is in. */
  _opens(trot, gallop) {
    const { walk, trot: jog, gallop: run } = BEAST.room;
    const room = Math.max(
      this.legReach * 0.12, (this.nextTo * lerp(lerp(walk, jog, trot), run, gallop)) / 2,
    );
    this.stepMax = 2 * Math.min(this.legLever * this.sinSwing, room);
    for (const limb of this.rig.limbs) limb.room = room;
  }

  /** Which foot follows which, at the pace it is in. */
  _fallIn() {
    const { limbs } = this.rig;
    if (limbs.length === 3) return;
    for (const limb of limbs) {
      const { row, rows } = limb.turn;
      limb.phaseOffset = (3 - turnAt(row, rows, limb.root.side > 0, this.trot, this.gallop)) % 1;
    }
  }

  /**
   * Which way a leg folds, and whether it has an ankle.
   *
   * Every knee in the game folded forward. A two-legged machine in the air
   * had its shins stuck out in front of it as if it were sitting on
   * something, and one running lifted its feet up ahead of its knees. It is
   * read off the leg now: whichever way the shin is already set against the
   * thigh is the way that knee goes, so a machine built with its knees behind
   * it still walks like a bird, and one built straight walks like a person.
   *
   * An ankle is a short last bone below a knee. It is not swung with the rest
   * of the leg: it keeps the foot flat on the floor while the leg goes over
   * it, which is the whole of what an ankle does.
   */
  _bindLeg(limb) {
    const { chain } = limb;
    const last = chain[chain.length - 1];
    last.ankle = chain.length > 2
      && Math.abs(last.pivot.y - this.rig.restLowestY)
        < chain[0].pivot.distanceTo(chain[1].pivot) * 0.55;
    limb.soleAt = (limb.sole ?? ZERO).clone().applyMatrix4(last.joint.matrixWorld);
    const slope = (n) => n.shaft.z / Math.max(0.2, -n.shaft.y);
    limb.fold = chain.length > 1 && slope(chain[1]) - slope(chain[0]) > 0.06 ? -1 : 1;
    // And every joint past the knee by its own bend. A leg with a hock folds
    // like a Z: closed the same way as the knee, it rolled up like a carpet.
    chain.forEach((n, i) => {
      const bent = i < 2 ? 0 : slope(n) - slope(chain[i - 1]);
      n.flex = i < 2 || Math.abs(bent) < 0.06 ? limb.fold : -Math.sign(bent);
      n.zed = i > 1 && n.flex !== limb.fold;
      n.ahead = i ? n.flex : -1;
    });
    const hip = chain[0].pivot;
    limb.under = this.rig.limbs.length > 2
      && Math.abs(limb.soleAt.x - hip.x) < LEAP.under * (limb.reach ?? 1);
    /** How much of a crouch this leg takes. See `_belly`. */
    limb.give = 1;
    limb.backs = [];
    /** Where it ends, for a leg being told where to put it, and how far that can be. */
    limb.footAt = chain.find((n) => n.ankle)?.pivot ?? limb.soleAt;
    limb.long = chain.reduce((n, at, i) => (at.ankle ? n
      : n + at.pivot.distanceTo(chain[i + 1]?.pivot ?? limb.soleAt)), 0);
  }

  /**
   * What is above the hips: which joints are a waist, what each arm and head
   * has over it, and which part of a head is its face.
   */
  _bindUpper() {
    const { rig } = this;
    this.spines = (rig.customBones ?? []).filter((n) => isWaist(rig.assembly, n.part));
    for (const n of this.spines) n.isWaist = true;
    /** Whether anything on it is a wheel, which is another way to touch the floor. */
    this.wheels = (rig.customBones ?? []).some((n) => n.part.custom?.source === 'roll');
    this.strideWaist = this.spines.some((n) => n.part.custom?.source === 'stride');
    /** Nothing under it at all: whatever hangs off it hangs, in the air or not. */
    this.hangs = !rig.limbs.length && !this.wheels;

    for (const node of rig.joints) {
      node.over = [];
      let cur = node.part.parent ? rig.assembly?.get(node.part.parent) : null;
      while (cur) {
        const up = cur.kind === 'bone' ? rig.nodes.get(cur.id) : null;
        if (up?.joint) node.over.unshift(up);
        cur = cur.parent ? rig.assembly.get(cur.parent) : null;
      }
      node.points = UP;
      if (node.part.boneType === 'arm' || node.part.boneType === 'face') node.ahead = -1;
      if (node.part.boneType === 'arm') node.hasFore = carries(rig.assembly, node.part, ['arm']);
      if (node.part.boneType === 'face') {
        // An eye on a stalk points down its stalk. A head on a neck does not:
        // aimed the same way it put the top of its skull at whatever it was
        // looking at, and every machine with a neck bowed to its target.
        node.gaze = node.shaft.z > 0.6 ? node.shaft.clone() : BODY_Z.clone();
        node.points = node.gaze.clone().applyQuaternion(node.toBone).normalize();
      }
    }

    // Three heads are three heads. They turned to look at the same nothing at
    // the same moment, which is one head and two mirrors.
    const necks = (rig.faceBones ?? []).filter((n) => !n.over.some((o) => o.part.boneType === 'face'));
    necks.forEach((n, i) => { n.mind = i; });
    for (const n of rig.faceBones ?? []) {
      n.mind ??= n.over.find((o) => o.part.boneType === 'face').mind;
    }
    this.minds = necks.length;
    // One with a gun in it is a turret, whatever it is shaped like.
    this.turrets = new Set((rig.faceBones ?? [])
      .filter((n) => isArmed(rig.assembly, n.part)).map((n) => n.mind));
    /** Something to turn under its own guns: a hull, and what stands on it. */
    this.hull = this.wheels && !rig.limbs.length && (this.turrets.size > 0 || this.spines.length > 0);

    // A tail of six links is one tail. Each of them thrown as far as a wing
    // is came to six times as far at the end of it, and it stood up on end.
    for (const n of rig.customBones ?? []) {
      let links = n.over.filter((o) => o.part.boneType === 'custom' && !o.isWaist).length + 1;
      let next = n;
      while (next) {
        const above = next;
        next = rig.customBones.find((m) => m.over[m.over.length - 1] === above);
        if (next) links++;
      }
      n.limp = Math.min(1, (2 / links) ** 0.7);
    }

    // Two or three links are an arm, and every joint in it past the shoulder
    // is an elbow. More than that is a tentacle.
    for (const top of rig.armBones ?? []) {
      if (top.chainDepth > 0) continue;
      const links = rig.armBones.filter((n) => n === top || n.over.includes(top));
      const jointed = links.every((n) => (n.chainDepth ?? 0) < ELBOWED);
      for (const n of links) { n.jointed = jointed; n.elbow = jointed && n !== top; }
    }
  }

  /**
   * Gait phase per limb. Two legs alternate; more than two fan out into an
   * alternating-tripod-ish pattern so neighbours are never in step.
   *
   * By which SIDE a leg is on, and only then by how far forward. It went by
   * the order they were fitted in, while the hips, the chest and the arms all
   * go by side, so which foot a hand came forward with was up to whoever
   * built the machine.
   */
  _assignPhases() {
    // Front to back is where the feet ARE, whatever order they went on in and
    // wherever the hips they hang from are.
    const limbs = [...this.rig.limbs].sort((a, b) => b.soleAt.z - a.soleAt.z);
    const front = limbs[0]?.soleAt.z ?? 0;
    const back = limbs[limbs.length - 1]?.soleAt.z ?? 0;
    for (const l of limbs) l.rear = front - back > 0.2 ? (front - l.soleAt.z) / (front - back) : 0;
    // Three of them go round one after another. Two of those are a pair, and
    // stepping by pairs left the odd one keeping time with half of the other.
    if (limbs.length === 3) {
      const round = [...limbs].sort((a, b) => a.soleAt.x - b.soleAt.x);
      // Unless they are side by side. Nobody has ever walked like that but two
      // people with a leg tied together, and they put the outside two down at
      // once and the one in the middle by itself.
      const abreast = front - back < 0.35 * (round[2].soleAt.x - round[0].soleAt.x);
      round.forEach((l, i) => { l.phaseOffset = abreast ? (i % 2) / 2 : i / 3; });
      return;
    }
    const rows = Math.max(1, Math.ceil(limbs.length / 2));
    const all = [0, 1].map((right) => limbs.filter((l) => (l.root.side > 0 ? 1 : 0) === right).length);
    const seen = [0, 0];
    for (const limb of limbs) {
      const right = limb.root.side > 0 ? 1 : 0;
      // left/right alternation on top of a front-to-back sweep
      const row = seen[right]++;
      limb.turn = { row: all[right] - 1 - row, rows };
      limb.phaseOffset = limbs.length < 2 ? 0 : (row / rows * 0.5 + right * 0.5) % 1;
    }
  }

  /**
   * @param {object} s  motion signals
   * @param {number} s.dt
   * @param {number} s.speed           world speed
   * @param {number} s.planarSpeed     horizontal speed
   * @param {number} s.grounded        0..1
   * @param {number} s.airborne        seconds off the ground
   * @param {THREE.Vector3} s.velocity world
   * @param {THREE.Quaternion} s.bodyQ world orientation of the rig root
   * @param {THREE.Vector3|null} s.aimDir  world direction to the lock target
   * @param {number} s.locked          0..1
   * @param {number} [s.shooting]      0..1, a trigger held with nothing locked
   * @param {number} [s.cut]           0..1, how lit the blade is
   * @param {number} s.thrust          0..1
   * @param {{x:number,z:number}} [s.push]  which way that is, in its own axes
   * @param {number} s.jerk
   * @param {number} [s.stagger]       0..1, how hard it was just hit
   * @param {THREE.Vector3} [s.staggerDir]  world direction it was thrown
   * @param {number} [s.landing]       0..1, how hard it just came down
   * @param {number} [s.downed]        0..1, thrown off its feet
   * @param {number} [s.dashSpeed]     the machine's own dash speed, m/s
   * @param {number} [s.walkCap]       ...and the fastest its legs can carry it
   */
  update(s) {
    const dt = s.dt;
    this.time += dt;

    const gait = this.stats.gait;
    /** A FLOAT plate keeps the feet off the floor, so nothing walks. */
    const floating = (this.stats.hoverHeight ?? 0) > 0 && this.rig.limbs.length > 0;
    // Up faster to shoot than to follow: the round leaves on the press.
    this.aimBlend = damp(
      this.aimBlend, Math.max(s.locked ?? 0, s.shooting ?? 0), s.shooting ? 0.035 : 0.11, dt,
    );

    // ---- the things that happen
    //
    // Set by the event, decayed here.
    this._touch(s, dt);
    this._pulses(s, dt);

    // ---- gait clock: the step comes from the leg, the rate from the ground
    /*
     * Walking slowly is short steps at a steady cadence; running is longer
     * steps, and only a sprint is faster ones. One expression does all
     * three, because the step opens with speed and then stops:
     *
     *   under RUN.minStep of the stride — the feet slow down, the step holds
     *   up to RUN.openAt of the machine's speed — the step opens, cadence holds
     *   above it — the step is as long as the leg goes, so the rate rises
     *
     * The old version had none of these: it divided speed by a stride
     * length nothing could deliver, and the whole range came out as one
     * shape running at different rates.
     */
    const legs = Math.max(1, this.rig.limbs.length);
    // A step across is shorter than a step forward, and travel is rarely
    // one or the other, so the reach is whatever this direction allows.
    const across = Math.abs(this.travel.x) * this.travelBlend;
    const reach = lerp(
      this.stepMax, lerp(this.sideStepMax, this.stepMax * BEAST.across, this.gallop), across,
    );
    // The stride opens over the same FRACTION of its own range whichever
    // way it is pointed. Without this a machine going sideways ran out of
    // step almost at once and made up the difference in cadence — which is
    // the skitter again, wearing a different hat.
    const openAt = Math.max(2, (s.walkCap ?? 8) * RUN.openAt)
      * (reach / Math.max(0.01, this.stepMax));
    const step = reach * Math.max(RUN.minStep, clamp01(s.planarSpeed / openAt));
    // A hop is not a stride: a machine on one leg covers ground by leaving
    // it, so there is no foot down to keep up with the floor and nothing
    // here to solve. It goes round once a hop.
    const striding = gait === 'walk' || gait === 'multileg';
    const strideLen = striding
      ? Math.max(0.2, legs * step)
      : lerp(2.4, 1.0, clamp01((legs - 1) / 4)) * (0.7 + this.stats.extent * 0.35);
    const moving = clamp01(s.planarSpeed / 0.8);
    const { beast } = this;
    const weight = clamp01(this.stats.weightClass ?? 0.3);
    /** A big one of the other sort goes the same way, and heavily. */
    const plod = gait === 'multileg' && !beast ? smoothstep(...PLOD.from, weight) : 0;
    let longest = 0.25;
    if (beast) {
      const pace = paceAt(s.planarSpeed * (1 - this.turning), this.legReach, weight, _pace);
      this.trot = damp(this.trot, pace.trot, 0.1, dt);
      this.gallop = damp(this.gallop, pace.gallop, 0.14, dt);
      this._fallIn();
      this._opens(this.trot, this.gallop);
      longest = dutyAt(this.trot, this.gallop, s.planarSpeed / Math.max(1, s.walkCap ?? 8));
    }
    const targetFreq = gait === 'hop' ? moving / this.hopEvery
      // By the ground, for as much of the time as there is a foot on it.
      : beast ? clamp((s.planarSpeed * 2 * longest) / Math.max(0.2, step), 0, RUN.cadence * this.quick)
        : gait === 'multileg'
      // Multi-leg machines scuttle: a high floor frequency even at a crawl,
      // otherwise four small legs just look like they are vibrating.
      ? (1.6 + clamp(s.planarSpeed / strideLen, 0, 6) * 1.6) * moving * lerp(1, PLOD.freq, plod)
      // Capped, because past this the joint slew eats the swing faster than
      // the extra rate adds to it — see RUN.cadence. Over the cap the legs
      // stop keeping up, which is what the forward skate is for.
      : clamp(s.planarSpeed / strideLen, 0, striding ? RUN.cadence * this.quick : 4.2);
    // Hovering machines have no stride: the clock stops, which also settles
    // the arms into their idle float and stills a stride-driven waist.
    const down = gait === 'hop' ? 1 - smoothstep(0.7, 1.1, s.airborne ?? 0) : s.grounded;
    // Going round on the spot is steps as well: so many of them to the turn.
    const round = Math.abs(this.spin.y);
    this.turning = striding && !floating
      ? damp(this.turning, smoothstep(PIVOT.from, PIVOT.full, round) * s.grounded
        * (1 - smoothstep(1.5, 5, s.planarSpeed)), 0.05, dt) : 0;
    const steps = Math.min(RUN.cadence * this.quick, Math.max(1.1, round / (2 * PIVOT.step)));
    this.gaitFreq = damp(
      this.gaitFreq, floating ? 0 : Math.max(targetFreq, steps * this.turning) * down, 0.12, dt,
    );
    this.gaitPhase = (this.gaitPhase + this.gaitFreq * dt) % 1;
    // Out of leg and out of cadence, there is still being in the air for
    // more of it: the foot comes down later, goes through faster, and the
    // floor it does not touch goes past underneath.
    this.duty = beast
      ? clamp(Math.max(0.1, reach) / Math.max(1e-3, 4 * this._perStep(s)), BEAST.duty.least, longest)
      : 0.25 / clamp(this._perStep(s) / Math.max(0.1, this.stepMax), 1, RUN.flight);
    if (beast) this._weigh(dt, weight, s.grounded * (1 - this.loose));

    // ---- body carriage
    // Bob twice per gait cycle regardless of leg count: one bob per leg makes
    // a four-legger oscillate faster than anybody can see, which cancels the
    // very motion it is supposed to sell.
    //
    // Up when the legs are widest apart and down as they pass: that is a run,
    // where the machine is in the air between one foot and the next. It was a
    // quarter of a stride out from its own feet, and four centimetres on a
    // machine five metres tall. It comes off how long the legs are now.
    const open = clamp01(s.planarSpeed / openAt);
    this.running = gait === 'walk' && !floating ? smoothstep(0.3, 0.9, open) * clamp01(this.gaitFreq) : 0;
    const spring = gait === 'multileg'
      ? (0.02 + 0.015 * this.legReach) * lerp(1, PLOD.sink, plod) : 0.05 * this.legReach * this.running;
    const apart = Math.sin(this.gaitPhase * TAU) ** 2;
    const bounce = striding && !floating && !beast
      ? spring * clamp01(this.gaitFreq * 0.8) * s.grounded * apart * (1 - this.loose) * (1 - this.lunge)
      : 0;

    // `_q` holds the inverse of the body's orientation from here on: the
    // flinch below reads its push direction out of the same one.
    const localVel = this.localVel.copy(s.velocity).applyQuaternion(_q.copy(s.bodyQ).invert());
    // Lean INTO the run. A machine that stays bolt upright while sprinting is
    // the other half of looking rigid: the legs move and the body does not.
    // One leg is off the floor half the time it is going anywhere, and that
    // is how it walks: it is not flying until it has been up for a while.
    const air = this.air = floating || this.stats.fighter ? 1
      : clamp01(1 - s.grounded) * (gait === 'hop' ? smoothstep(0.7, 1.1, s.airborne ?? 0) : 1);
    const pitchMost = lerp(0.28, FLIGHT.leanMost, air);
    const rollMost = lerp(0.20, FLIGHT.rollMost, air);
    // By what it is to THIS machine to be going that fast, or the slow half of
    // them never lean at all.
    const effort = this.effort = clamp(Math.sqrt(24 / Math.max(4, s.walkCap ?? 24)), 1, 1.8);
    // In the air there is nothing else to say it is trying, so the slowest of
    // them are taken at their word: a COLOSSUS flew standing to attention.
    const trying = lerp(effort, clamp((24 / Math.max(4, s.walkCap ?? 24)) ** 1.3, effort, 2.7), air);
    let pitch = clamp(localVel.z * trying * lerp(0.019, FLIGHT.lean, air), -pitchMost * 0.7, pitchMost)
      - clamp(localVel.y * FLIGHT.climb, -0.16, 0.16) * air;
    let roll = clamp(-localVel.x * effort * lerp(0.014, FLIGHT.roll, air), -rollMost, rollMost);
    this.rush = damp(
      this.rush, air * clamp01((s.planarSpeed - 7) / Math.max(6, (s.dashSpeed ?? 30) * 0.62)), 0.07, dt,
    );
    this._feel(s, dt);
    pitch *= 1 - PRONE * this.prone;
    // Into a push. And over into a turn: a machine that changes direction
    // standing up straight has been picked up and put down. Only the push:
    // a dash is over in a fifth of a second and the air takes it back over
    // the next one, and answering both had every dash rock the machine
    // forward and then back again. Pulling up has a pose of its own.
    pitch += this.push.z * lerp(0.05, 0.14, air);
    roll -= this.push.x * lerp(0.03, 0.1, air);
    const ahead = clamp01(localVel.z / Math.max(1, Math.hypot(localVel.x, localVel.z)));
    this.corner = damp(this.corner, this.spin.y * Math.max(0, localVel.z) * ahead * BANK.by, BANK.half, dt);
    const swung = this.corner * localVel.x < 0 ? smoothstep(0.03, 0.12, Math.abs(this.corner)) * ahead : 0;
    const lowest = lerp(BANK.floor, BANK.air, air);
    roll = roll * (1 - swung) - clamp(this.corner, -lowest, lowest);
    // Standing on all of its legs, a machine with more than two cannot tip
    // without picking half of them up: at seven degrees a LEVIATHAN had its
    // front feet down and its back ones half a metre off the floor. It goes
    // along level, the way anything on six legs does.
    if (gait === 'multileg' && !floating) {
      const level = lerp(lerp(LEVEL, STREAM.lean, this.loose), 1, air);
      const most = (half) => lerp(STREAM.tip * this.legReach / Math.max(0.5, 2 * half), 2, air);
      pitch = clamp(pitch * level, -most(this.stands.y), most(this.stands.y));
      roll = clamp(roll * level, -most(this.stands.x), most(this.stands.x));
      // From one side's feet onto the other's, or the body is a tray being
      // carried along by something else.
      const rocks = beast ? 0 : clamp01(this.gaitFreq / 2) * (1 - this.loose) * s.grounded
        * lerp(1, PLOD.rock, plod);
      roll += Math.sin(this.gaitPhase * TAU) * ROCK.roll * DEG * rocks;
      pitch += Math.cos(this.gaitPhase * TAU * 2) * ROCK.pitch * DEG * rocks;
    }
    if (air > 0 && this.level > 0 && !this.stats.fighter) {
      const path = Math.atan2(localVel.y, Math.max(6, Math.abs(localVel.z)));
      const nose = clamp(-path * TIP.follow, -TIP.up, TIP.down)
        + clamp(localVel.z * TIP.dip * effort, -0.1, 0.12);
      pitch = lerp(pitch, nose, air * this.level);
    }
    this._cutting(s, dt);
    this._surge(s);
    pitch = this._burn(s, pitch);
    if (this._flungT > 0) {
      const flat = 1 - PRONE * this.prone;
      const over = SURGE.over * flat;
      if (this._flungUp > 0) pitch = Math.min(pitch, -SURGE.rise * flat);
      else if (this._flungUp < 0) pitch = Math.max(pitch, SURGE.dive * flat);
      else pitch = this._flungWay > 0 ? Math.max(pitch, over) : Math.min(pitch, -over * FLEE.share);
    }
    if (s.jolt?.lengthSq() > 1e-6) this._jolted(s);
    let drop = 0;
    // ---- flinch: rocked away from the blow, and snappier than a lean.
    // Folded into the same carriage rather than posed separately, so it
    // reads as the machine's own weight moving. The half-life drops with
    // it: a flinch that eases in over a fifth of a second is not a flinch,
    // it is a machine changing its mind.
    const shock = clamp01(s.stagger ?? 0);
    const { load } = this;
    // Skating sideways, the feet are held back and the top carries on: the
    // machine tips the way it is being taken, further than a strafe ever
    // does. Same sign as the strafe lean, just more of it.
    const rolls = this.wheels && !this.rig.limbs.length;
    if (this.slide > 1e-3 && !rolls) {
      const share = gait === 'multileg' ? Math.min(1, this.legReach / (6 * this.stands.x)) * 0.4 : 1;
      roll -= SLIDE.lean * this.slide * this.slideDir * share;
    }
    // Giving ground, it leans the other way: toward what it is backing away
    // from, which is also where it is still shooting.
    if (this.brace > 1e-3) pitch += RETREAT.lean * this.brace * (1 - this.flee);
    // What is on the end of that lean is a front foot. With nothing there, or on
    // all fours, it is a nose going into the floor.
    const feet = this.rig.limbs.length;
    if (this.glide > 1e-3 && feet > 0 && feet < 3) {
      pitch += GLIDE.lean * this.glide * (1 - air) * (1 - this.prone);
      if (feet === 2) roll -= SKATE.over * this.onto * this.glide * (1 - air) * (1 - this.slide);
    }
    // Stopping, it leans back on its feet. Still tipped forward into a run it
    // was no longer making, it jogged to a halt.
    if (this.skid > 1e-3) pitch = lerp(pitch, -SKID.lean, this.skid);
    if (this.lunge > 1e-3) pitch += this.lunge * lerp(-0.05, this.cutBow, this.into);
    const falling = -(s.velocity.y ?? 0);
    const meet = air > 0 && !floating && (gait === 'walk' || gait === 'multileg') && falling > 2
      ? air * (1 - smoothstep(MEET.by, MEET.from, (s.above ?? Infinity) / falling)) : 0;
    this.meet = damp(this.meet, meet, 0.03, dt);
    if (this.meet > 1e-3) {
      pitch = lerp(pitch, -clamp(localVel.z * MEET.sit, -MEET.most, MEET.most), this.meet * 0.96);
      roll *= 1 - this.meet * 0.6;
    }
    if (this.stats.fighter) {
      this._rolls(s, dt);
      // Low down, no further over than there is room for a wing: wide enough
      // across, one of them went through the floor every time it turned.
      const high = (s.above ?? Infinity) + (s.stand ?? 0) - 0.3;
      const most = Math.min(PLANE.bankMost, Math.asin(clamp(high / (this.span * PLANE.droop), 0.2, 1)));
      roll = clamp(-localVel.x * PLANE.bank - this.spin.y * PLANE.turn, -most, most);
      const path = Math.atan2(localVel.y, Math.max(8, Math.abs(localVel.z)));
      pitch = clamp(-path * PLANE.climb, -PLANE.climbMost, PLANE.climbMost)
        + clamp(localVel.z * (localVel.z > 0 ? PLANE.dip : PLANE.rear), -0.4, 0.14);
    }
    // What it is looking at and what it is leaning into, between them.
    if (air > 0 && !this.stats.fighter) {
      const nose = Math.asin(clamp(-_dir.copy(BODY_Z).applyQuaternion(s.bodyQ).y, -1, 1));
      const most = lerp(TIP.upright, TIP.level, this.level);
      pitch = lerp(pitch, clamp(nose + pitch, -most, most) - nose, air);
    }
    // Four wheels are four wheels. Up on its edge, three hundred tonnes of it
    // was falling over every time it dodged.
    if (rolls) {
      const edge = lerp(SURGE.edge, 2, air);
      roll = clamp(roll, -edge, edge);
    }
    // Thrown off its feet, it goes right over.
    const sprawl = clamp01(s.downed ?? 0);
    const lean = this._lean;
    let quick = 20 * this.heft;
    let damped = 0.86;
    if ((shock > 1e-3 || sprawl > 1e-3) && s.staggerDir) {
      _push.copy(s.staggerDir).applyQuaternion(_q);
      const flat = Math.hypot(_push.x, _push.z);
      // Rocked is a lean. THROWN is a machine going over: the same motion,
      // several times as far, and it does not come back until it lands.
      const rock = shock + sprawl * FLINCH.sprawl;
      if (flat > 1e-5) {
        pitch += FLINCH.pitch * rock * (_push.z / flat);
        roll -= FLINCH.roll * rock * (_push.x / flat);
      }
      drop = Math.max(drop, FLINCH.drop * shock);
      quick = 32;
      damped = 0.8;
    }
    quick = lerp(quick, 34, Math.max(this.skid, this.lunge, this.meet * 0.4, this._flungT > 0 ? 1 : 0));
    // Sprung, so a machine that stops does not stop all at once.
    this.bodyLean.set(lean.x.to(pitch, quick, damped, dt), lean.y.to(roll, quick, damped, dt));
    if (beast) {
      // On top, and not by the spring: it goes with the feet, and the spring
      // would have it there as the next one came down.
      const cos = Math.cos(this.veer);
      const sin = Math.sin(this.veer);
      this.bodyLean.x += this.gaits.pitch * cos + this.gaits.roll * sin;
      this.bodyLean.y += this.gaits.roll * cos - this.gaits.pitch * sin;
    }
    this._carry(s, dt);

    // ---- travel direction
    // Rotated toward the target rather than lerped: a straight reversal would
    // otherwise interpolate through the origin, collapse, and snap back to
    // forward — so walking backwards would never reverse the stride at all.
    const planar = Math.hypot(localVel.x, localVel.z);
    // As its feet see it, which on something that turns into the way it is
    // going is not how the machine does.
    let sideOn = localVel.x;
    let headOn = localVel.z;
    if (beast || this.hull) {
      this._veers(planar, weight, floating ? 0 : s.grounded, dt);
      const cos = Math.cos(this.veer);
      const sin = Math.sin(this.veer);
      sideOn = localVel.x * cos - localVel.z * sin;
      headOn = localVel.x * sin + localVel.z * cos;
    }
    if (planar > 0.4) _t2.set(sideOn / planar, headOn / planar);
    else _t2.set(0, 1);
    const cross = this.travel.x * _t2.y - this.travel.y * _t2.x;
    const dot = clamp(this.travel.x * _t2.x + this.travel.y * _t2.y, -1, 1);
    const theta = Math.atan2(cross, dot) * clamp01(dt * 8);
    if (theta) {
      const c = Math.cos(theta);
      const sn = Math.sin(theta);
      this.travel.set(this.travel.x * c - this.travel.y * sn, this.travel.x * sn + this.travel.y * c);
      this.travel.normalize();
    }
    this.travelBlend = damp(this.travelBlend, clamp01((planar - 0.4) / 2.5), 0.12, dt);

    // ---- sliding
    // Going sideways faster than the machine could ever step. There is no
    // gait left to run at that speed — the legs cannot reach that far that
    // fast — so it stops pretending to walk, plants both legs on the
    // trailing side and skates. Measured against the machine's OWN dash,
    // because "too fast to walk" is a fact about the machine and not a
    // number that could be picked in advance.
    const dash = s.dashSpeed ?? 0;
    /*
     * Where the legs give out going sideways.
     *
     * It used to be the machine's ground speed, which is a fact about its
     * thrust and nothing to do with its legs. A machine whose legs are long
     * next to how wide it stands runs out of side-step a long way below
     * that, and until it did it kept walking — taking side-steps longer
     * than the gap between its own feet.
     */
    const walk = Math.min(s.walkCap ?? 0, lerp(this.sideCap, this.runCap * 0.5, this.gallop));
    // Fully skating at twice what it can step, or at the dash, whichever
    // comes first. Stretching the hand-over all the way to the dash speed
    // left the machine part-walking at speeds its legs had already given up
    // on, and the walking part is the part that skids.
    const full = Math.min(dash, walk * 2);
    const sideways = full > walk + 1
      ? clamp01((Math.abs(sideOn) - walk) / (full - walk))
      : 0;
    /**
     * Giving ground with a target held is the same idea, aimed backwards: a
     * machine keeping its guns on somebody while it opens the range is not
     * walking, and the gait cycle running in reverse was the tell that it
     * was being treated as one.
     *
     * It gets its own channel rather than borrowing the skate, because the
     * skate is a shape with a SIDE to it and a straight retreat has none.
     * Sharing meant `slideDir` was decided by whatever the lateral speed
     * happened to be doing, and the legs flicked left and right.
     *
     * Either way the pose reads it straight off the retreat the physics is
     * already running, so the two cannot disagree about it.
     */
    const backing = clamp01(s.retreat ?? 0);
    // On fast, off slowly. A slide that faded in would be a machine
    // deciding to slide; it is supposed to be a machine that has no choice.
    // And it stays carried until it has properly slowed down, whichever way
    // it has been turned round to since: see CARRIED.
    // An animal flat out is still running, whatever it could dash at.
    const most = Math.min(this.runCap, s.dashSpeed && !beast ? s.dashSpeed * 0.88 : Infinity);
    const over = clamp01((headOn - most) / Math.max(1, most * RUN.overrun));
    if (dt > 0) this._bleed = damp(this._bleed, (this._wasPlanar - planar) / dt, 0.04, dt);
    this._wasPlanar = planar;
    this._steadyT = over <= 0 && Math.abs(this._bleed) < CARRIED.steady ? this._steadyT + dt : 0;
    if (Math.max(sideways, over) * s.grounded > 0.5) this._carriedT = CARRIED.least;
    else if (this._carriedT > 0) {
      const slow = planar < (s.walkCap ?? 8) * CARRIED.under || this._steadyT > CARRIED.after;
      this._carriedT = slow ? this._carriedT - dt : Math.max(this._carriedT - dt, 1e-3);
    }
    this.sideDeep = damp(
      this.sideDeep, clamp01((Math.abs(sideOn) - full) / Math.max(4, dash - full)), 0.05, dt,
    );
    const carried = this._carriedT > 0 && planar > 1 ? 1 / planar : 0;
    const along = (v) => smoothstep(0.35, 0.8, v * carried);
    const want = Math.max(sideways, along(Math.abs(sideOn))) * s.grounded;
    this.slide = damp(
      this.slide, want,
      want > this.slide ? SLIDE.riseHalfLife : SLIDE.fallHalfLife, dt,
    );
    // Which way the legs plant: into the direction of travel. Only the
    // skate asks, and the skate always has a side.
    this.slideDir = Math.abs(sideOn) > 0.05
      ? Math.sign(sideOn)
      : (this.slideDir || 1);

    // And the retreat, on its own channel. No direction to it: backwards is
    // backwards, which is the whole reason it could not share the skate.
    const braceWant = Math.max(backing, along(-headOn)) * s.grounded;
    this.brace = damp(
      this.brace, braceWant,
      braceWant > this.brace ? RETREAT.riseHalfLife : RETREAT.fallHalfLife, dt,
    );
    this.flee = this.brace * Math.max(
      headOn < -2 ? clamp01(s.boost ?? 0) : 0,
      smoothstep(...FLEE.from, -headOn / Math.max(1, s.dashSpeed ?? 30)),
    );

    /**
     * And forward, past what the legs can do.
     *
     * The same thing the sideways skate is, pointed straight ahead. Above
     * `runCap` no stride covers the ground — the machine would have to take
     * steps longer than its own leg — so the gait was scaling itself down
     * to fit the cadence and the feet were skating anyway, just while
     * pretending to walk. This is that admitted: legs trailing, machine
     * carried. Only a dash or a boost gets a machine up here, which is the
     * same rule the sideways one has.
     */
    // Or most of the way to a dash, if its legs are good for more than its
    // engines are: a dash is carried, however long the legs. Nothing that
    // ships gets past 0.84 of its own dash by running. `over` is up there.
    //
    // One or the other. Something light enough settles at a speed that is only
    // just past what its legs can do, and there it stayed, a third of the way
    // from one to the other: taking steps, on feet that slid.
    this._past = over > (this._past ? 0.1 : 0.5);
    const glideWant = Math.max(this._past ? 1 : 0, along(headOn)) * s.grounded;
    this.glide = damp(
      this.glide, glideWant,
      this._flungT > 0 && this._flungWay > 0 ? 0.012 : glideWant > this.glide ? RUN.riseHalfLife : RUN.fallHalfLife, dt,
    );

    this._footed(dt, air);
    this._sway(dt);
    this._flow(s, dt);

    // ---- limbs
    if (floating) {
      this._floatLegs(s, dt);
    } else {
      switch (gait) {
        case 'hop': this._hop(s, dt); break;
        case 'walk': this._walk(s, dt); break;
        case 'multileg': if (beast) this._beast(s, dt); else this._multileg(s, dt); break;
        default: this._hover(s, dt); break;
      }
      // A walker off its feet is not walking, and it is not sitting down
      // either. It hangs the way anything else in the air does.
      // Three or more just let go of what they were curled round.
      const curled = gait === 'multileg' ? air * (1 - this.meet) : air;
      if (striding && curled > 0.01) this._floatLegs(s, dt, curled);
    }

    this._brace();
    this._trunk(s, dt);
    this._arms(s, dt);
    this._faces(s, dt);
    this._customs(s, dt);
    this._weapons(s, dt);
    // Last, because a linked bone copies whatever its partner ended up at.
    this._links();
    this._recoil(s);
    this._commit(dt);
    // As it will be seen: how it leans, on top of how it is flying. Going
    // sideways the second of those is a bank of eleven degrees, and the leg on
    // the low side of it was half a metre further down than it was taken for.
    this._tilt.copy(s.bodyQ).multiply(this.carriage);
    this._settle(s, dt, { floating, striding, load, drop, bounce, apart });
  }

  /**
   * How high the whole machine is, now that its legs are where they are.
   *
   * Down onto whatever they have done: they are asked how far off the floor
   * the lowest foot has got, lean and all, so a machine of any size that
   * folds its knees sinks by as much as they folded and one that pitches into
   * a run is not pushed into the ground toes first. On the spring standing
   * still, and to the letter when it is stepping, because a spring that is
   * late by half a step has it sinking as it should be leaving the floor.
   *
   * Asked last. It was asked first, of the pose before, and what it got wrong
   * was put right one joint at a time by `plantFeet`: a hip turned thirty-five
   * degrees between one frame and the next.
   */
  _settle(s, dt, { floating, striding, load, drop, bounce, apart }) {
    const { sink } = this._lean;
    if (this.stats.gait === 'hop' && !floating) {
      // Down onto its foot and up off it, inside a tenth of a second.
      this.footing = this._lowestFoot();
      sink.to(this.stood ? -this.footing : 0, this.stood ? 70 : 40, 1, dt);
      sink.within(-this.legReach * 0.6, this.legReach * 0.15);
      this.bodyBob = sink.x;
      return;
    }
    // Carried along the floor it is as exact as when it is stepping: going
    // down into a skate the feet had got there a tenth of a second before the
    // machine had, and then it came down on them and through.
    const sure = this._reachT > 0 ? 0 : this.loose * s.grounded;
    const on = this._reachT > 0 ? 1 : s.grounded;
    this.footing = floating || on <= 0.01 ? 0 : this._lowestFoot();
    // An animal is not let down by a foot it is only carrying past.
    const down = (this.beast ? Math.min(this.footing, Math.max(this.gaits.floor, this.footing * (1 - clamp01(this.gaitFreq * 2))))
      : this.footing) * on;
    const going = striding ? clamp01(this.gaitFreq * 2) * (1 - this.loose) : 0;
    if (load > this._wasLoad + 0.2 && !this._reachT) sink.kick(-3.2 * load * Math.sqrt(this.legReach));
    this._wasLoad = load;
    // What stepping takes over the spring gives up in the same frame. It had
    // it for a tenth of a second longer, and the machine was put down twice.
    sink.x += down * (going - this._going);
    this._going = going;
    const at = -(down * (1 - going) + drop);
    sink.to(at, lerp(24 * this.heft, 58, sure), lerp(0.66, 1, sure), dt);
    const give = on > 0.95 ? this.legReach * (0.03 + 0.25 * load) : Infinity;
    sink.within(Math.max(-this.legReach * 0.6, at - give), this.legReach * 0.15);
    // Running, it is let go again while its legs are apart: that is what
    // being in the air between steps is. Never the other way about.
    const held = down > 0 ? 1 - this.running * apart : 1;
    this.bodyBob = sink.x + bounce - down * going * held;
  }

  // ---------------------------------------------------------- what it feels

  /**
   * How hard it is being pushed and how fast it is being turned, as the
   * machine itself would know it.
   *
   * Everything that hangs off a machine is late to hear about either, and by
   * how much is most of what says how heavy it is.
   */
  _feel(s, dt) {
    if (!(dt > 0)) return;
    if (!this._felt) {
      this._wasVel.copy(s.velocity);
      this._wasQ.copy(s.bodyQ);
      this._felt = true;
    }
    _bq.copy(s.bodyQ).invert();
    const a = _dir.subVectors(s.velocity, this._wasVel).divideScalar(dt).applyQuaternion(_bq);
    const hard = a.length();
    if (hard > 1e-6 && Number.isFinite(hard)) a.multiplyScalar(1 / (hard + THROWN.soft));
    else a.set(0, 0, 0);
    this._wasVel.copy(s.velocity);
    this.accel.set(
      damp(this.accel.x, a.x, 0.03, dt), damp(this.accel.y, a.y, 0.03, dt),
      damp(this.accel.z, a.z, 0.03, dt),
    );

    // The part of it that is somebody pushing, rather than the air or the
    // floor taking the speed back off again.
    const v = this.localVel;
    const fast = v.length();
    const with_ = fast > 1 ? this.accel.dot(v) / (fast * fast) : 0;
    this.push.copy(this.accel);
    if (with_ < 0) this.push.addScaledVector(v, -with_);

    // The turn since last time, seen from inside it.
    _dq.copy(this._wasQ).invert().multiply(s.bodyQ);
    if (_dq.w < 0) _dq.set(-_dq.x, -_dq.y, -_dq.z, -_dq.w);
    const k = 2 / dt;
    const most = (x) => clamp(Number.isFinite(x) ? x * k : 0, -9, 9);
    this.spin.set(
      damp(this.spin.x, most(_dq.x), 0.04, dt), damp(this.spin.y, most(_dq.y), 0.04, dt),
      damp(this.spin.z, most(_dq.z), 0.04, dt),
    );
    this._wasQ.copy(s.bodyQ);
  }

  /** How much of each thing in Poses.js the machine is doing. */
  _flow(s, dt) {
    const { x, y, z } = this.localVel;
    const { flow, air } = this;
    const hung = this.hangs ? 1 : air;
    const full = Math.max(7, (s.dashSpeed ?? 30) * 0.5);
    const v = Math.hypot(x, y, z);
    const e = this.effort;
    // How fast it is going that way, if that is more or less the way it is
    // going. Climbing at a quarter of what it is doing forward is not rising.
    const at = (n, from, over) => clamp01((n - from) / over) * smoothstep(0.3, 0.6, n / Math.max(1, v));
    // Slowing down hard, against the way it is actually going, and because it
    // has been asked to: a dash running out of air with the engines still lit
    // stood every machine on its brakes in the middle of the next one.
    const slowing = v > 2
      ? clamp01(-(this.accel.x * x + this.accel.y * y + this.accel.z * z) / v * 2.2 - 0.35)
        * (1 - smoothstep(0.1, 0.5, s.thrust ?? 0)) : 0;
    const want = {
      forward: at(z, 4 / e, full), back: at(-z, 3 / e, full * 0.7),
      side: at(Math.abs(x), 3 / e, full * 0.7),
      rise: at(y, 1.5 / e, 6 / e), fall: at(-y, 2 / e, 7 / e), brake: slowing * at(v, 5 / e, 9),
    };
    // Standing on the brakes is not also flat out.
    want.forward *= 1 - 0.8 * want.brake;
    // ONE of them, and some of whatever comes close. Going forward and across
    // and up at once came out as the average of three shapes, which is not a
    // shape, and it slid about between them for as long as the fight went on.
    // The one it is already in is worth a little more than it was, so that a
    // machine half way between two does not dither.
    let top = 1e-6;
    for (const k in want) top = Math.max(top, want[k] * (1 + 0.3 * flow[k]));
    for (const k in want) {
      const to = want[k] * hung * smoothstep(0.45, 0.95, want[k] * (1 + 0.3 * flow[k]) / top);
      flow[k] = damp(flow[k], to, to > flow[k] ? 0.03 : 0.05, dt);
    }
    for (const k in want) flow[k] *= 1 - this.meet;
    flow.land = this.meet * air;
    flow.spring = this._springT > 0 ? air * (1 - flow.land) : damp(flow.spring, 0, 0.03, dt);
    flow.rise *= 1 - flow.spring;
    flow.strike = this.cut * lerp(0.55, 0.9, air) * (1 - flow.land);
    /*
     * On the ground there is one way of stopping, and it is with a foot. Only
     * forward: the other two ways of being carried have theirs out already.
     *
     * By what share of its speed it is losing, or nothing heavy would ever be
     * seen to stop. And from when the engines START to die: by the time they
     * had, it had jogged for a third of a second and was nearly there.
     */
    const thrust = s.thrust ?? 0;
    this._easing = dt > 0 ? damp(this._easing, (this._wasThrust - thrust) / dt, 0.02, dt) : 0;
    this._wasThrust = thrust;
    const letGo = Math.max(1 - smoothstep(0.1, 0.5, thrust), smoothstep(0.8, 2, this._easing));
    const skid = this.rig.limbs.length === 2 && !(this._flungT > 0)
      ? smoothstep(0.5, 1.1, this._bleed / Math.max(3, v)) * letGo * smoothstep(3, 6, v)
        * (1 - air) * smoothstep(0.5, 0.85, z / Math.max(1, v)) : 0;
    this.skid = damp(this.skid, skid, skid > this.skid ? SKID.on : SKID.off, dt);
    flow.skid = this.skid;
    // On the ground and carried, whichever of the ways that is.
    flow.skate = Math.max(this.glide, this.slide * 0.7) * (1 - air) * (1 - this.skid);
    if (Math.abs(x) > 1.5) this.sideWay = Math.sign(x);
    mixPoses(this.pose, flow, this.sideWay);
    this.loose = clamp01(Math.max(hung, this.slide, this.glide, this.brace, this.skid));
    // And hovering, none of them held still: a slow roll of the weight from
    // one side to the other, each part a little after the one above it. Going
    // anywhere, it is HELD. There was a shiver in every joint here as well,
    // for the wind, five degrees of it nine times a second, and at the speed
    // a fight goes at it did not read as wind. It read as loose.
    const { pose, time: t } = this;
    const calm = this.calm = 1 - smoothstep(4, 14, v);
    for (let k = 0; k < 2; k++) {
      const m = (k ? -1 : 1) * calm;
      pose.hip[k] += Math.sin(t * 1.05) * 6 * m;
      pose.knee[k] += Math.sin(t * 1.05 - 0.9) * 9 * m;
      pose.arm[k] -= Math.sin(t * 0.85 + 0.4) * 5 * m;
      pose.armOut[k] += Math.sin(t * 0.7 + k) * 4 * calm;
      pose.elbow[k] += Math.sin(t * 0.85 - 0.6) * 6 * m;
    }
    pose.yaw += Math.sin(t * 0.85) * 3 * calm;
    pose.roll += Math.sin(t * 0.62 + 1) * 4 * calm;
  }

  /**
   * A dash, for something with wings: once round, the way it went.
   *
   * Going forward there is no way it went, so it takes turns. Backward it does
   * not go round at all, it stands on its tail: rolling as well would have it
   * showing its back to what it is getting away from. Up is the same, and down
   * is the other way up.
   *
   * Dashing again before it is round adds another to the one it is making.
   * The other way, it turns back from where it has got to.
   */
  _rolls(s, dt) {
    const n = s.dashes ?? 0;
    if (n > this.dashed) {
      const { x, y, z } = s.dashDir;
      if (Math.abs(y) > 0.5) this._lean.x.kick(y > 0 ? -PLANE.flare : PLANE.flare * 0.6);
      else if (Math.abs(x) > 0.35) {
        const way = x > 0 ? -1 : 1;
        if (way === this.rollWay) this.rollLeft = Math.min(this.rollLeft + TAU, 1.6 * TAU);
        else this.rollLeft = this.rollLeft > 0 ? TAU - (this.rollLeft % TAU) : TAU;
        this.rollWay = way;
      } else if (z > 0) {
        if (this.rollLeft <= 0) this.rollWay = -this.rollWay;
        this.rollLeft = Math.min(this.rollLeft + TAU, 1.6 * TAU);
      } else this._lean.x.kick(-PLANE.flare);
    }
    this.dashed = n;
    this.rollLeft = Math.max(0, this.rollLeft - (PLANE.least + PLANE.haste * this.rollLeft) * dt);
  }

  /**
   * The engines, all of them. Knocked into it as they catch, off its feet for
   * as long as they burn, and lying down into it however slow it is. See BURN.
   */
  _burn(s, pitch) {
    const lit = clamp01(s.boost ?? 0);
    const caught = lit > 0.5 && this.burning <= 0.5;
    this.burning = lit;
    if (lit < 0.05) return pitch;
    const ahead = smoothstep(0.5, 4, this.localVel.z);
    const astern = smoothstep(0.5, 4, -this.localVel.z);
    if (caught) {
      // The way it is being pushed, which is not always ahead.
      const { x = 0, z = 1 } = s.push ?? {};
      const hard = Math.max(1e-3, Math.hypot(x, z));
      if (this.stats.fighter) this._lean.x.kick(-BURN.rear);
      else {
        this._lean.x.kick((z / hard) * lerp(SURGE.lean * 0.7, -BURN.rear * (this.air > 0.5 ? 1 : 0.5), this.level));
        if (!this.wheels) this._lean.y.kick((-x / hard) * SURGE.lean * 0.7 * (1 - this.level));
      }
      if (this.air < 0.5 && this.rig.limbs.length) this._lean.sink.kick(-SURGE.dip * Math.sqrt(this.legReach));
    }
    if (this.air < 0.5 && ahead > 0.2) this._carriedT = Math.max(this._carriedT, CARRIED.least);
    if (this.level >= 1 || this.stats.fighter) return pitch;
    if (astern > 0) return Math.min(pitch, -BURN.lean * FLEE.share * lit * astern * (1 - this.level));
    const least = BURN.lean * lit * ahead * (1 - this.level);
    return Math.max(pitch, least - (this.air < 0.5 ? GLIDE.lean * this.glide : 0));
  }

  /**
   * What turning on the spot does to a leg: which way the hip has to have
   * turned for a foot to stay where it is while the machine goes round over
   * it. The foot is put down ahead of the turn and left behind by it.
   */
  _pivots(limb, node, stride, out) {
    const half = clamp(this.spin.y * this.duty / Math.max(0.4, this.gaitFreq), -PIVOT.most, PIVOT.most);
    const by = -stride * half * this.turning;
    const lever = Math.max(0.2, limb.lever ?? limb.reach ?? 1);
    // The hip goes round the middle of the machine too, and the leg makes that
    // up. The splay axis points aft, which is what the minus is for.
    out.premultiply(_q2.setFromAxisAngle(node.axisStride, clamp(by * node.pivot.x / lever, -0.5, 0.5)));
    out.premultiply(_q2.setFromAxisAngle(node.axisSplay, clamp(-by * node.pivot.z / lever, -0.5, 0.5)));
    out.premultiply(_q2.setFromAxisAngle(node.axisUp, by));
    return out;
  }

  /** A dash, for everything else. See SURGE. */
  _surge(s) {
    const n = s.dashes ?? 0;
    const now = n > this.dashed;
    this._flungT = Math.max(0, this._flungT - s.dt);
    if (this.stats.fighter) return;
    this.dashed = n;
    if (!now) return;
    const { x, y, z } = s.dashDir;
    this._flungUp = Math.abs(y) > 0.5 ? Math.sign(y) : 0;
    if (this._flungUp) {
      this._flungT = SURGE.held;
      return;
    }
    // On six legs, by as much as it can tip without picking half of them up.
    const many = this.rig.limbs.length > 2 && this.air < 0.5;
    const share = (half) => (many ? Math.min(1, (STREAM.tip * this.legReach) / Math.max(0.5, half)) * 0.6 : 1);
    // Three legs stand under a thing rather than along it: that one is thrown
    // forward like anything upright, and there is no far foot to go over on.
    const three = this.rig.limbs.length === 3;
    const sits = this.hull ? this.air < 0.5 : this.level > 0.9 && !three;
    this._lean.x.kick(SURGE.lean * z * share(this.stands.y)
      * (sits ? -SURGE.squat : three && this.air < 0.5 ? SURGE.three : 1));
    this._lean.y.kick(-SURGE.lean * x * share(this.stands.x)
      * (this.wheels && this.air < 0.5 && !this.rig.limbs.length ? SURGE.wheels : 1));
    if (this.air < 0.5 && this.stats.gait === 'walk' && Math.abs(z) > 0.5) {
      this._flungT = SURGE.held;
      this._flungWay = Math.sign(z);
    }
    if (this.air > 0.5 || !this.rig.limbs.length) return;
    this._lean.sink.kick(-SURGE.dip * Math.sqrt(this.legReach));
    // Its feet are off the job from the first of it, however slow it is.
    this._carriedT = Math.max(this._carriedT, CARRIED.least);
  }

  /**
   * How far round and how far off its spot the whole machine is.
   *
   * Nothing holds still in the air. A machine hovering at a fixed height with
   * its joints breathing is a model on a stand with a fan blowing on it.
   */
  _carry(s, dt) {
    const { heave, air } = this;
    const still = air * (1 - 0.7 * clamp01(s.planarSpeed / 14));
    const size = Math.min(3, 0.4 + (this.stats.extent ?? 2) * 0.35);
    const t = this.time;
    heave.set(
      Math.sin(t * 0.83) * 0.05, Math.sin(t * 1.27) * 0.075, Math.sin(t * 0.61 + 1) * 0.04,
    ).multiplyScalar(size * still);
    // Up on edge it is as tall as it is wide, and the floor is where it was.
    if (this.rollLeft > 0) {
      const over = Math.abs(Math.sin(this.rollLeft));
      heave.y += over * Math.max(0, (this.stats.extent ?? 2) * 0.9 - (s.stand ?? 0)) * s.grounded;
    }
    // The hips go with the legs, and the chest goes the other way. On two:
    // on six there is no leg for them to go with, and turning them swept
    // feet five metres out sideways across the floor.
    const hips = -Math.sin(this.gaitPhase * TAU) * BALL.waist
      * clamp01(this.gaitFreq / 2.2) * (1 - this.loose) * (this.rig.limbs.length > 2 ? 0 : 1 - this.turning);
    // No waist to give it to: some of what the chest is doing goes here.
    const c = this._chest;
    const share = this.spines.length ? 0 : 0.4 * DEG;
    this.yaw = this.bodyTwist + this.veer + hips + this.cutSpin + c.yaw.x * share;
    _euler.set(
      this.bodyLean.x + c.pitch.x * share + Math.sin(t * 0.97 + 2) * 0.018 * still,
      this.yaw,
      this.bodyLean.y - c.roll.x * share + Math.sin(t * 0.71) * 0.028 * still - this.rollWay * this.rollLeft,
      'XZY',
    );
    this.carriage.setFromEuler(_euler);
    this.aimAt.copy(s.aimDir ?? BODY_Z);
    if (s.aimDir) this.aimAt.applyQuaternion(_bq.copy(s.bodyQ).invert());
    this.aimAt.applyQuaternion(_bq.copy(this.carriage).invert());
  }

  /**
   * Hit, and knocked out of shape for a moment by it.
   *
   * A blow heavy enough to stagger it threw a machine about and nothing under
   * that so much as turned its head: a magazine of thirty went into a chest
   * that did not move. Every round knocks it back at the waist now, and round
   * by whichever side it landed on. Knocked, not posed: the springs that hold
   * the pose are what bring it back, which takes about a fifth of a second.
   */
  _jolted(s) {
    _push.copy(s.jolt).applyQuaternion(_q);
    const c = this._chest;
    c.pitch.kick(_push.z * JOLT.pitch);
    c.roll.kick(_push.x * JOLT.roll);
    c.yaw.kick((s.joltTurn ?? 0) * JOLT.yaw);
    this._lean.x.kick(_push.z * JOLT.lean);
    this._lean.y.kick(-_push.x * JOLT.lean);
  }

  /**
   * How far the lowest sole is off the floor, for the pose the legs are in.
   *
   * Worked out from where the joints are at rest rather than read off the
   * scene, because whether a machine's matrices are up to date is a question
   * about how far away it is.
   */
  _lowestFoot() {
    let low = Infinity;
    for (const limb of this.rig.limbs) {
      if (!limb.soleAt || !limb.chain[0].pivot) return 0;
      low = Math.min(low, this._soleHeight(limb, 'poseQ'));
    }
    return Number.isFinite(low) ? low : 0;
  }

  /**
   * One sole, off the floor it was drawn on: where the leg is (`poseQ`), or
   * where it is being sent (`target`), whose foot has yet to be levelled.
   */
  _soleHeight(limb, key) {
    const { chain, backs } = limb;
    let flat = 0;
    _bq.identity();
    _foot.copy(chain[0].pivot);
    if (backs?.length) {
      _foot.copy(backs[0].pivot);
      backs.forEach((node, i) => {
        _bq.multiply(node.boneWorldQ).multiply(node[key] ?? _rest).multiply(node.toBone);
        _step.subVectors((backs[i + 1] ?? chain[0]).pivot, node.pivot).applyQuaternion(_bq);
        _foot.add(_step);
      });
    }
    for (let i = 0; i < chain.length; i++) {
      const node = chain[i];
      if (node.ankle && key === 'target') { flat = limb.soleAt.y - node.pivot.y; break; }
      _bq.multiply(node.boneWorldQ).multiply(node[key] ?? _rest).multiply(node.toBone);
      _step.subVectors(chain[i + 1]?.pivot ?? limb.soleAt, node.pivot).applyQuaternion(_bq);
      _foot.add(_step);
    }
    return _foot.applyQuaternion(key === 'target' ? this.carriage : this._tilt).y + flat - limb.soleAt.y;
  }

  /**
   * Both feet on the one floor.
   *
   * A stance is drawn as angles, and what those come to is up to how long the
   * thigh is next to the shin and how far over the hips are. The leg that
   * reached the floor first held the other one off it, by a metre on some. So
   * that one folds, straight up, until they are level: tried, not worked out,
   * because every machine here has different legs.
   */
  _even(much) {
    const { limbs } = this.rig;
    if (limbs.length !== 2 || !(much > 0.01)) return;
    const a = this._soleHeight(limbs[0], 'target');
    const b = this._soleHeight(limbs[1], 'target');
    const limb = a < b ? limbs[0] : limbs[1];
    const [hip, knee] = limb.chain;
    const gap = Math.abs(a - b);
    if (!knee || knee.ankle || !(gap > 0.01)) return;
    const from = Math.min(a, b);
    const way = (limb.root.part.invert ? -1 : 1) * limb.fold;
    const hipWas = _evenHip.copy(hip.target);
    const kneeWas = _evenKnee.copy(knee.target);
    const fold = (x) => {
      hip.target.copy(hipWas).multiply(_q.setFromAxisAngle(hip.axisStride, -x * way));
      knee.target.copy(kneeWas).multiply(_q.setFromAxisAngle(knee.axisStride, 2 * x * way));
      return this._soleHeight(limb, 'target') - from;
    };
    let x0 = 0;
    let y0 = 0;
    let x1 = 0.25;
    let y1 = fold(x1);
    for (let i = 0; i < 3 && Math.abs(y1 - y0) > 1e-4; i++) {
      const x = clamp(x1 + ((gap - y1) * (x1 - x0)) / (y1 - y0), 0, 0.8);
      x0 = x1;
      y0 = y1;
      x1 = x;
      y1 = fold(x);
    }
    fold(x1 * much);
    limitQuat(hip.target, hip.part, 0, hip);
    limitQuat(knee.target, knee.part, 0, knee);
  }

  /**
   * Coming down, on whatever it is coming down on.
   *
   * Read off the speed it was falling at being gone from one step to the
   * next, which is the one instant it can be told from a machine that is
   * pulling out of a dive.
   */
  _touch(s, dt) {
    const was = this._fell;
    const now = Number.isFinite(s.velocity.y) ? s.velocity.y : 0;
    this._fell = now;
    this._reachT = Math.max(0, this._reachT - dt);
    if (was < -TOUCH.from && now > was * 0.3 && s.grounded > 0.01) {
      this._reachT = TOUCH.reach;
      if (this.stats.gait === 'hop') this.stood = true;
      this._lean.sink.v = Math.min(this._lean.sink.v, was);
      // What has one leg is bending it already.
      const much = this.stats.gait === 'hop' ? 0 : TOUCH.most;
      this.dip = Math.max(this.dip, much * clamp01((-was - TOUCH.from) / TOUCH.over));
      this._dipT = TOUCH.hold;
    } else if (this._dipT > 0) this._dipT -= dt;
    else this.dip = this.dip > 1e-3 ? this.dip * Math.exp(-dt / TOUCH.fade) : 0;
    this.load = Math.max(clamp01(s.landing ?? 0), this.dip);
    this._springT = now - was > SPRING_OFF.from && was < 2 && now > SPRING_OFF.from
      ? SPRING_OFF.held : Math.max(0, this._springT - dt);
    this.give = this.give > 1e-3 ? this.give * Math.exp(-dt / RECOIL.fade) : 0;
    if (this.stats.gait === 'hop') {
      // Stood on its foot, there and then: `grounded` takes longer to make up
      // its mind than the foot is down for.
      this.stood = s.grounded > 0.4 && Math.abs(now) < 1.5;
      this._hopT = Math.min(9, this._hopT + dt);
      // Everything it swings goes by its own hops, however far apart those are.
      if (now > 1 && now - was > 1.5 && this._hopT > 0.2) {
        this.hopEvery = clamp(this._hopT, 0.3, 1.6);
        this._hopT = 0;
        this.gaitPhase = 0;
      }
    }
  }

  /**
   * A heavy machine coming down plants itself: the knees fold and the body
   * sinks onto them, and it takes a moment to stand back up.
   *
   * Added ON TOP of whatever the gait is doing rather than replacing it, so
   * a machine that lands running keeps running — it just does the first
   * fraction of a second of it from a crouch. The sign alternates down the
   * chain so the leg CLOSES like a knee rather than swinging like a
   * pendulum, which is the same trick the hop uses. How far the body goes
   * down with it is not decided here: see `_lowestFoot`.
   */
  _brace() {
    const load = this.load + this.give;
    if (load <= 1e-3) return;
    for (const limb of this.rig.limbs) {
      const mirror = (limb.root.part.invert ? -1 : 1) * limb.fold;
      limb.chain.forEach((node, i) => {
        if (node.ankle) return;
        const bend = BRACE.bend * DEG * load * (i % 2 === 0 ? -1 : 1.9) * mirror;
        _q.setFromAxisAngle(node.axisStride, bend * Animator.gainOf(node));
        node.target.multiply(_q);
        limitQuat(node.target, node.part, 0, node);
      });
    }
  }

  /**
   * The axis to swing this joint about so its tip steps along the CURRENT
   * direction of travel.
   *
   * Rotating about A moves the tip along (A x S). We want that along the
   * travel direction D = cos.Z + sin.X, and the cross product is linear in D,
   * so the answer is just the same blend of the two bound axes.
   */
  /** How much of its attribute's motion this bone takes. */
  /**
   * How hard this bone drives, with what has been shot off it taken away.
   *
   * `wear` is put there by the machine when a round lands on the joint. A
   * worn hip still walks, it just walks worse — which is the whole point of
   * shooting at one.
   */
  static gainOf(node) {
    return (node.part.gain ?? 1) * (1 - (node.wear ?? 0) * 0.75);
  }

  /**
   * The clock a blade is swung on.
   *
   * Holding the trigger lit the blade and moved nothing: a weapon with the
   * reach of an arm, carried through people like a torch.
   */
  _cutting(s, dt) {
    const out = clamp01(s.cut ?? 0);
    this.cut = damp(this.cut, out > 0.25 ? 1 : 0, out > 0.25 ? 0.03 : 0.12, dt);
    // Told how far through it is by whatever is doing the cutting, because
    // that is when it lands. On its own it only has to look like one.
    if (s.cutT !== undefined) {
      if (out > 0.05) this.cutT = s.cutT;
    } else if (out > 0.25) this.cutT += dt / cutAt(this.cutT).seconds;
    else if (this.cut < 0.02) this.cutT = 0;

    const now = cutAt(this.cutT);
    const u = this.cutT % 1;
    const way = Math.sign(now.to - now.from);
    const lean = now.tilt * DEG;
    /** How far round the plane of it the blade is, in degrees. */
    this.cutAngle = cutAngle(now, u);
    /** How far the arm still has to straighten. */
    this.cutBend = way * 46 * (1 - smoothstep(now.wind * 0.7, now.hit, u));
    this.cutTilt = lean;
    // The chest is what swings an arm, so it goes the way the blade goes.
    this.cutYaw = this.cut * this.cutSide * (this.cutAngle / 110) * 36 * Math.cos(lean);
    this.cutPitch = this.cut * -(this.cutAngle / 130) * 24 * Math.sin(lean);
    this.cutSpin = now.turn
      ? this.cutSide * way * smoothstep(now.wind, now.hit, u) * TAU : 0;
    /*
     * And the legs are what turns the chest. On its feet and not already
     * running at something: the hips sit back as the blade is drawn, and one
     * foot goes in under it as it lands.
     */
    const stood = this.stats.gait === 'walk' && this.rig.limbs.length === 2
      ? this.cut * (1 - this.air) * (1 - smoothstep(11, 20, s.planarSpeed)) : 0;
    this.lunge = damp(this.lunge, stood, stood > this.lunge ? 0.025 : 0.08, dt);
    // Going round once, it is on both of them until it has.
    this.into = now.turn
      ? smoothstep(now.hit - 0.2, now.hit, u) : smoothstep(now.wind * 0.8, now.hit, u);
    this.stepSide = now.foot * this.cutSide;
    this.deep = now.deep;
    this.cutBow = now.bow;
    this.bodyTwist = this._lean.twist.to(
      this.cutYaw * DEG * (this.spines.length ? lerp(0.35, 0.6, this.lunge) : 0.8), 22, 0.75, dt,
    );
  }

  /** Which way a blade points, `a` degrees round the plane of this cut. */
  _strokeDir(a, side, out) {
    const r = a * DEG;
    const sn = Math.sin(r);
    return out.set(
      side * Math.cos(this.cutTilt) * sn, Math.sin(this.cutTilt) * sn - 0.08, Math.cos(r),
    ).normalize();
  }

  /**
   * Where a hip is in its swing, -1 out in front to 1 out behind.
   *
   * Not a sine. A foot that is down has to go backward at exactly the speed
   * the floor does, the whole time it is down, and a sine crosses the middle
   * half as fast again as it should: the sole of a machine running at 8 m/s
   * was going past underneath it at sixteen. Straight while it is carrying
   * the machine, and round while it is not, which has it hang out in front
   * for a moment before it comes down.
   *
   * @param {number} duty how far either side of the middle it is down for, in
   *   cycles: a quarter is one foot down as the other comes up, and less is a
   *   run with nothing on the floor in between.
   */
  static strideAt(p, duty = 0.25) {
    const q = ((p % 1) + 1) % 1;
    if (q > duty && q < 1 - duty) return Math.cos(Math.PI * (q - duty) / (1 - 2 * duty));
    return (q >= 0.5 ? q - 1 : q) / duty;
  }

  /** How far off the floor that foot is being held, 0 to 1. */
  static liftAt(p, duty = 0.25) {
    const from = duty + STEP.lift - 0.25;
    const q = (((p - from) % 1) + 1) % 1;
    const over = 1 - 2 * duty;
    return q < over ? Math.sin(Math.PI * q / over) : 0;
  }

  /**
   * Where this bone sits in the gait cycle, its own lag included.
   *
   * Taken off, not added on. The editor has always called this arriving a
   * breath late, and it had the shin leading the thigh by one instead: the
   * foot was picked up while it was still pushing and put down again before
   * it had passed the other leg.
   */
  _phaseFor(node, extra = 0) {
    return (this.gaitPhase + extra - (node.part.lag ?? 0) + 2) % 1;
  }

  _strideAxis(node, out = _axis2) {
    const k = this.travelBlend;
    const cos = 1 + (this.travel.y - 1) * k;
    const sin = this.travel.x * k;
    out.copy(node.axisStride).multiplyScalar(cos).addScaledVector(node.axisSplay, sin);
    if (out.lengthSq() < 1e-8) return out.copy(node.axisStride);
    return out.normalize();
  }

  // ---------------------------------------------------------- gaits

  /** One leg: charge on contact, fire on release, tuck in the air. */
  _hop(s, dt) {
    const limb = this.rig.limbs[0];
    if (!limb) return;

    const airborne = 1 - s.grounded;
    const down = this.stood;
    const going = clamp01(s.planarSpeed / 6);
    // 1 as it leaves the floor, -1 as it comes back to it, and drawn up under
    // the machine in between.
    const rise = clamp(s.velocity.y / 6, -1, 1);
    const tuck = (1 - Math.abs(rise)) * going;
    this._standT = down ? this._standT + dt : 0;
    this.hopCharge = damp(this.hopCharge, down ? 0.85 : -0.25 + 0.75 * tuck, down ? 0.03 : 0.045, dt);

    const sway = Math.sin(this.time * 3.1) * 0.06 * airborne;
    // Out in front to land on, and behind to push off with: the machine goes
    // over the foot while it is down.
    const swept = down ? lerp(-1, 1, clamp01(this._standT / 0.12)) * (1 - smoothstep(0.2, 0.4, this._standT)) : rise;
    const dir = going * (0.1 + 0.42 * swept);

    limb.chain.forEach((node, i) => {
      const t = i / Math.max(1, limb.chain.length - 1 || 1);
      const bend = this.hopCharge * (48 - i * 12) * DEG * (i % 2 === 0 ? -1 : 1.25) * limb.fold;
      _q.setFromAxisAngle(
        this._strideAxis(node),
        (bend + (dir + sway) * (1 - t)) * Animator.gainOf(node),
      );
      node.target.copy(limitQuat(_q, node.part, 0, node));
    });
  }

  /**
   * Two legs: opposed sine stride with a knee that only bends one way —
   * unless the machine is going sideways faster than it can step, in which
   * case it stops stepping.
   *
   * Above its own dash speed there is no stride that could keep up: a leg
   * would have to swing further than it can reach, faster than it can move,
   * and the result is the machine moonwalking at thirty metres a second.
   * So the stride is blended OUT and both legs cant over onto the trailing
   * side, which is the shape a thing being carried sideways actually makes
   * — the feet held back by the floor, the body going on ahead.
   */
  /**
   * How far a foot actually moves for a given swing — measured, not assumed.
   *
   * The hip is not the only thing turning. The knee bends on the same cycle,
   * and it takes back about a third of what the hip gives; a machine with
   * three bones in its leg would take back something else again. Working
   * that out on paper was wrong by 35%, which is a third of every step spent
   * dragging the foot across the floor.
   *
   * So the gait is asked instead, with its own code: drive one cycle at a
   * known swing and watch where the sole goes. Whatever comes back is the
   * length of lever the machine really has, whatever its legs are made of.
   *
   * Asked while the foot is DOWN, which is the only part of it the floor has
   * an opinion about. It used to be the width of the whole cycle, and a foot
   * picked up behind goes a good deal further back than it ever pushed.
   *
   * Once per build. The pose is put back afterwards, so nothing outside
   * this method can tell it happened.
   */
  _calibrate() {
    const limbs = this.rig.limbs;
    if (!this.rig.root?.updateMatrixWorld) return this;
    this._belly();
    this.level = this.stats.gait === 'multileg' ? 1 : this.prone;
    if (!limbs?.length) return this;
    // Only gaits that put a foot down and push have a stride to measure.
    if (this.stats.gait !== 'walk' && this.stats.gait !== 'multileg') return this;

    // Half a stride: far enough to measure, near enough that the joint stops
    // and the sine between here and full swing stay out of it.
    const legs = Math.max(1, limbs.length);
    for (const { soleAt } of limbs) {
      if (!soleAt) continue;
      this.stands.x = Math.max(this.stands.x, Math.abs(soleAt.x));
      this.stands.y = Math.max(this.stands.y, Math.abs(soleAt.z));
    }
    const test = this.stepMax * 0.5;
    const probe = { planarSpeed: 1, grounded: 1, walkCap: 8 };
    // Driven by the machine's OWN gait. A four-legger measured through the
    // two-legged pose would be calibrated against a walk it never runs.
    const pose = this.beast ? (a, b) => this._beast(a, b) : this.stats.gait === 'multileg'
      ? (a, b) => this._multileg(a, b)
      : (a, b) => this._walk(a, b);
    const swept = limbs.flatMap((l) => l.chain);
    const held = swept.map((n) => n.joint.quaternion.clone());
    const wasFreq = this.gaitFreq;
    this.duty = 0.25;
    this.nextTo = Infinity;
    this.inLine = false;
    this.folds = Infinity;
    const wasPhase = this.gaitPhase;
    this.gaitFreq = probe.planarSpeed / (test * 2);

    // Back to the geometric guess first. A leftover measurement from a
    // previous build would make the swing being driven disagree with the
    // swing being solved for, and the answer would chase its own tail.
    for (const limb of limbs) { limb.lever = limb.reach ?? 1; limb.room = undefined; }
    if (this.stats.gait === 'multileg' && !this.beast) {
      this._fan(pose, probe);
      this.gaitFreq = probe.planarSpeed / (test * 2);
    }

    // Where the sole is early in its push and where it is late in it.
    const at = [-0.18, 0.13];
    limbs.forEach((limb) => {
      const tip = limb.chain[limb.chain.length - 1];
      const z = at.map((p) => {
        this.gaitPhase = (p - limb.phaseOffset + (limb.root.part.lag ?? 0) + 2) % 1;
        pose(probe, 1 / 60);
        for (const node of limb.chain) node.joint.quaternion.copy(node.target);
        if (tip.ankle) this._level(limb, (n) => n.target, 0, tip.joint.quaternion);
        // Only this leg moved, so only this leg is worth recomputing. Walking
        // the whole machine every time over is most of what this used to
        // cost, and every rig rebuild pays it.
        limb.root.group.updateMatrixWorld(true);
        return _v.copy(limb.sole ?? ZERO).applyMatrix4(tip.joint.matrixWorld).z;
      });
      // What the swing was worth, per unit of it: per limb, because a machine
      // can have legs of two lengths and each was driven by its own.
      const amp = Math.asin(
        clamp(test / (2 * Math.max(0.2, limb.reach ?? 1)), 0, SIN_SWING),
      );
      const unit = at.reduce((n, p) => n + Math.sin(Math.abs(Animator.strideAt(p)) * amp), 0);
      const travel = Math.abs(z[1] - z[0]);
      limb.lever = travel > 1e-3 && unit > 1e-3 ? travel / unit : (limb.reach ?? 1);
    });
    this.legLever = limbs.reduce((n, l) => n + l.lever, 0) / legs;
    if (this.beast) {
      this.nextTo = this._nextTo();
      this.folds = Math.min(...limbs.map((l) => Animator.foldOf(l)));
      for (const limb of limbs) limb.shuts = Math.max(0, BEAST.shut - Animator.bentOf(limb));
    }
    this.stepMax = 2 * this.legLever * this.sinSwing;
    if (this.beast) {
      // As fast as it goes is at the best of its paces, whichever that is.
      const weight = this.stats.weightClass ?? 0.3;
      this._opens(1 - smoothstep(...BEAST.stolid, weight), 1 - smoothstep(...BEAST.grounded, weight));
    } else if (this.stats.gait === 'multileg') {
      const room = this._room();
      this.stepMax = Math.min(this.stepMax, 2 * room);
      for (const limb of limbs) limb.room = room;
    }
    this.runCap = this.beast
      ? (this.stepMax * RUN.cadence * this.quick) / (2 * BEAST.duty.least)
      : this.stepMax * legs * RUN.cadence * this.quick * RUN.flight;
    if (this.stats.gait === 'walk') this._crouches();

    swept.forEach((n, i) => {
      n.joint.quaternion.copy(held[i]);
      n.poseQ?.copy(held[i]);
    });
    this.rig.root.updateMatrixWorld(true);
    this.gaitFreq = wasFreq;
    this.gaitPhase = wasPhase;
    return this;
  }

  /** How much of the low, carried pose these legs have room for. See CROUCH. */
  _crouches() {
    const { limbs } = this.rig;
    const room = this._belly();
    const most = Math.max(0.1, Math.min(CROUCH.leg * this.legReach, CROUCH.belly * room));
    this.crouched = Math.max(0.05, Math.min(STRIDE_OUT.low * this.legReach, STRIDE_OUT.belly * room));
    const { pose } = this;
    const { air } = this;
    this.pose = POSES.skate;
    this.air = 0;
    this.carriage.setFromAxisAngle(BODY_X, CROUCH.lean * (1 - PRONE * this.prone));
    const drop = (give) => {
      let low = Infinity;
      for (const limb of limbs) {
        limb.give = give;
        limb.chain.forEach((node, i) => this._hang(limb, node, i, 1));
        low = Math.min(low, this._soleHeight(limb, 'target'));
      }
      return low;
    };
    let give = 1;
    if (drop(1) > most) {
      let lo = 0.25;
      for (let i = 0; i < 7; i++) {
        const mid = (lo + give) / 2;
        if (drop(mid) > most) give = mid; else lo = mid;
      }
      give = lo;
    }
    for (const limb of limbs) limb.give = give;
    this.pose = pose;
    this.air = air;
    this.carriage.identity();
  }

  /** How far off the floor the lowest thing is that is not a limb. */
  _belly() {
    const { rig } = this;
    const limbs = new Set([...rig.limbs.map((l) => l.root.group), ...(rig.armBones ?? []).map((n) => n.group)]);
    const trunk = new THREE.Box3();
    const look = (o) => {
      if (limbs.has(o)) return;
      if (o.isMesh && o.geometry) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        trunk.union(_box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
      }
      for (const c of o.children) look(c);
    };
    look(rig.root);
    if (trunk.isEmpty()) return this.legReach;
    /*
     * And how far along rather than up the body goes. What is carried upright
     * leans from the ankles. What is carried level, with its head out in
     * front and a tail behind, and leans as far as that, has its nose in the
     * floor: it keeps its back flat and goes down on its knees.
     */
    const { min, max } = trunk;
    this.prone = smoothstep(1, 2.2, (max.z - min.z) / Math.max(0.1, max.y - min.y));
    return min.y - (rig.restLowestY ?? 0);
  }

  /**
   * How far the ground goes under one foot while that foot is down: half a
   * cycle's worth, however many legs there are.
   *
   * This is the number a swing has to match. Anything it falls short by is
   * the planted foot being dragged across the floor, and that drag is what
   * a skitter actually is — it used to be more than half of every step at
   * every speed, because the clock and the pose were each deciding how long
   * a step was, separately, and disagreeing.
   */
  _perStep(s) {
    return this.gaitFreq > 0.02 ? s.planarSpeed / (this.gaitFreq * 2) : 0;
  }

  /**
   * How much extra to ask a leg for, so that what arrives is what was meant.
   *
   * The slew in _commit is a one-pole filter, and a filter eats a fast
   * cycle: at four strides a second it was delivering under half the swing
   * being commanded, so the faster the machine went the LESS its legs moved.
   * This is that filter's own gain, inverted — worked out from the same
   * constant the slew uses, so the two cannot drift apart.
   */
  _slewPull(dt) {
    const slew = clamp01(1 - Math.pow(0.0008, dt * this.slew * this.quick));
    const lag = TAU * this.gaitFreq * (dt / Math.max(1e-4, slew));
    return Math.min(RUN.maxDrive, Math.sqrt(1 + lag * lag));
  }

  /**
   * The swing that carries a foot exactly as far as the floor moves under
   * it, so it plants and pushes instead of skating.
   *
   * Per limb, because a machine can have legs of two lengths and each has
   * to answer for its own. It stops at what the leg can reach — past that
   * there is no honest answer, and that is the speed the forward skate
   * takes over at.
   */
  _swingFor(limb, perStep) {
    const lever = Math.max(0.2, limb.lever ?? limb.reach ?? 1);
    const most = Math.min(this.sinSwing, (limb.room ?? Infinity) / lever);
    return Math.asin(clamp(perStep * this.duty * 4 / (2 * lever), 0, most));
  }

  /**
   * Where each leg of many stands, and how far it may go before it is
   * standing on the next one.
   *
   * What the pose does to a leg, whatever it is doing, is bend its knee and
   * spread it, and on one that sticks out forward both of those bring the
   * foot in. All four feet of a CRAWLER had gathered under the middle of it,
   * and the front two pairs of a SPIDER were stepping on the same spot, three
   * metres past one another. So each leg is swung round, like a door, until
   * its foot is under where whoever built it put it: stood still, going, and
   * going with that foot picked up, which are not bent the same. Round and
   * not over, because over is also down, and a foot being picked up would be
   * put back on the floor by it.
   */
  _fan(pose, probe) {
    const { limbs } = this.rig;
    for (const limb of limbs) limb.fan = [0, 0, 0];
    for (const [k, freq, at] of [[0, 0, 0], [1, 4, 0], [2, 4, 0.5]]) {
      this.gaitFreq = freq;
      for (const limb of limbs) {
        const tip = limb.chain[limb.chain.length - 1];
        this.gaitPhase = (2 + at - limb.phaseOffset + (limb.root.part.lag ?? 0)) % 1;
        for (let i = 0; i < 4; i++) {
          pose(probe, 1 / 60);
          for (const node of limb.chain) node.joint.quaternion.copy(node.target);
          limb.root.group.updateMatrixWorld(true);
          _v.copy(limb.sole ?? ZERO).applyMatrix4(tip.joint.matrixWorld);
          const out = _v.x - limb.root.pivot.x;
          if (Math.abs(out) < 0.2) break;
          limb.fan[k] = clamp(
            limb.fan[k] + clamp((_v.z - limb.soleAt.z) / out, -0.4, 0.4), -0.8, 0.8,
          );
        }
      }
    }
  }

  /**
   * How far shut a knee is as it was built, in degrees. One set up over its own
   * hip like a spider's is most of the way there, and folding it as far as a
   * straight one put the shin through the thigh and out of the other side.
   */
  static bentOf({ chain, soleAt }) {
    const [hip, knee] = chain;
    if (!knee || knee.ankle) return 0;
    const foot = chain.find((n) => n.ankle)?.pivot ?? soleAt;
    return _upper.subVectors(knee.pivot, hip.pivot).angleTo(_lower.subVectors(foot, knee.pivot)) / DEG;
  }

  /**
   * How far a body can come down on a leg before the leg will not fold any
   * further. A long shin under a short thigh hardly folds at all, and one
   * asked to do it anyway put its foot out in front of the machine's face.
   */
  static foldOf({ chain, soleAt }) {
    const [hip, knee] = chain;
    if (!knee || knee.ankle) return Infinity;
    const foot = chain.find((n) => n.ankle)?.pivot ?? soleAt;
    const least = leastOf(hip.pivot.distanceTo(knee.pivot), knee.pivot.distanceTo(foot));
    return Math.max(0, hip.pivot.y - foot.y - Math.sqrt(Math.max(0, least ** 2 - (hip.pivot.x - foot.x) ** 2)));
  }

  /** How far it is from one foot to the next one behind it, near enough in line. */
  _nextTo() {
    let least = Infinity;
    for (const side of [1, -1]) {
      const row = this.rig.limbs.filter((l) => l.root.side === side).sort((a, b) => b.soleAt.z - a.soleAt.z);
      for (let i = 1; i < row.length; i++) {
        const { x, z } = _v.subVectors(row[i - 1].soleAt, row[i].soleAt);
        const [across, more] = BEAST.abreast;
        const by = Math.abs(x) > this.legReach * across;
        // Two side by side are not one behind the other.
        if (by && z < this.legReach * across) continue;
        const far = z * (by ? more : 1);
        if (far < least) { least = far; this.inLine = !by; }
      }
    }
    return least;
  }

  /** Half of the longest step that keeps every foot off the next one along. */
  _room() {
    const { limbs } = this.rig;
    let most = Infinity;
    for (const side of [1, -1]) {
      const row = limbs.filter((l) => l.root.side === side).sort((a, b) => b.soleAt.z - a.soleAt.z);
      for (let i = 1; i < row.length; i++) {
        // Two of them going back and forth this far out of step close by so
        // much of a step between them.
        const apart = Math.abs(Math.sin(Math.PI * (row[i].phaseOffset - row[i - 1].phaseOffset)));
        if (apart < 0.05) continue;
        most = Math.min(most, ((row[i - 1].soleAt.z - row[i].soleAt.z) * ROOM) / (2 * apart));
      }
    }
    return Math.max(this.legReach * 0.12, most);
  }

  _walk(s, dt) {
    const perStep = this._perStep(s);
    const pull = this._slewPull(dt);
    // The knee follows how open the stride is, not how fast it is running:
    // a long slow step bends as much as a long quick one.
    const openness = clamp01(perStep / Math.max(0.01, this.stepMax));
    const kneeAmp = Math.max(lerp(24, 84, openness), PIVOT.knee * this.turning) * DEG;
    const idle = 1 - clamp01(this.gaitFreq * 2.2);
    // Turning round it still has one foot ahead of the other.
    const stood = Math.max(idle, 0.6 * this.turning);
    const skate = this.slide;
    // With somebody to shoot at it stands lower and wider.
    const guard = this.aimBlend;
    // How far a knee gives as the weight comes over it, and it gives more
    // under a machine that weighs more.
    const giving = this.running * lerp(...STEP.load, clamp01(this.stats.weightClass ?? 0.3)) * DEG;
    // Going across, the feet are apart to begin with.
    const across = Math.abs(this.travel.x) * this.travelBlend * clamp01(this.gaitFreq);
    /**
     * Giving ground, and being carried forward. Two shapes that cannot both
     * be on at once: feet out ahead of a machine going backwards, and down
     * low over one knee with the other leg behind for one going forwards.
     */
    const plant = this.brace;
    const { glide, skid, lunge } = this;
    const planted = Math.max(plant, glide, skid);
    /** A slow change of weight, or giving ground is a statue on a trolley. */
    const shift = Math.sin(this.time * 2.7) * 2.5;
    /** Under its own power it leans on its feet. A dash has it right down. */
    // A machine nobody has locked onto turns into the way it was sent, so by
    // the middle of a sideways dash it is also being carried forward. That has
    // a stance of its own, and the two on top of each other was a machine
    // sliding along on its shin.
    const tilt = SLIDE.tilt * lerp(0.62, 1, this.sideDeep) * (1 - 0.3 * glide);
    const crouch = lerp(0.45, 1, this.sideDeep) * (1 - 0.6 * glide);
    // None of these is a walk, and no two of them overlap in practice.
    const walking = clamp01(1 - skate - planted);

    for (const limb of this.rig.limbs) {
      const mirror = limb.root.part.invert ? -1 : 1;
      const { fold } = limb;
      const lead = limb.root.side > 0;

      const amp = this._swingFor(limb, perStep);

      limb.chain.forEach((node, i) => {
        if (node.ankle) { node.target.identity(); return; }
        // Each bone reads the cycle at its own point in it, so a hip set to
        // lag behind its knee gives the leg a whip rather than a hinge.
        const p = this._phaseFor(node, limb.phaseOffset);
        const stride = Animator.strideAt(p, this.duty);
        // The clock stops wherever it had got to, and what it had picked up
        // has to be put down: a machine standing still had one foot a third
        // of a metre off the floor.
        const lift = Animator.liftAt(p, this.duty) * (1 - idle);
        // With the hip's own clock, whatever the knee's says, or the foot
        // slides back and forth under the weight coming down on it.
        const load = giving * Math.max(0, Math.cos(this._phaseFor(limb.root, limb.phaseOffset) * TAU)) ** 2;

        /*
         * Two turns, because they are about two axes. What swings goes the
         * way the machine is going. What FOLDS folds the way the knee does,
         * whichever way that is: worked about the direction of travel, a
         * machine backing off bent its knees the wrong way and one stepping
         * sideways bent them out to the side.
         *
         * The compensation goes on the cycling parts only. A posture is not a
         * swing, and a filter does not eat it.
         */
        let swing = 0;
        let bend;
        if (i === 0) {
          swing = stride * amp * pull * mirror;
          // A thigh comes up in front further than it goes out behind, and
          // standing, one foot goes ahead of the other. Two feet side by side
          // is a machine waiting to be given something to do. The angles are
          // a set: the front knee takes up exactly what the back leg loses by
          // being behind, so both soles are on the same floor.
          bend = -(this.running * 9 * DEG + load * 0.5
            + stood * (lead ? 17 + 6 * guard : -(8 + 5 * guard)) * DEG) * fold;
        } else if (i === 1) {
          bend = (lift * kneeAmp * pull + this.running * 7 * DEG + load
            + stood * (lead ? 34 + 11 * guard : 20 + 2 * guard) * DEG) * mirror * fold;
        } else {
          swing = -stride * amp * 0.35 * pull * mirror;
          bend = -lift * kneeAmp * 0.4 * pull * mirror * fold;
        }
        const g = walking * Animator.gainOf(node);
        _q.setFromAxisAngle(this._strideAxis(node), swing * g);
        _q.multiply(_q2.setFromAxisAngle(node.axisStride, bend * g));
        if (i === 0) {
          const out = stood * (4 + 3 * guard) + across * STEP.across;
          _q.multiply(_q2.setFromAxisAngle(node.axisSplay, -node.side * out * DEG * g));
          if (this.turning > 0.01) this._pivots(limb, node, stride, _q);
        }
        node.target.copy(limitQuat(_q, node.part, 0, node));

        /*
         * The other two axes of a joint that has three.
         *
         * A hip swung 88 degrees fore and aft and exactly nothing about the
         * other two, which is a ball joint being worked as a hinge — and is
         * what "stiff" looks like from outside. The amplitudes here are
         * small; what does the work is the PHASE. Driven a quarter and a
         * half cycle behind the stride, the three together take the foot
         * round a closed curve instead of back and forth along a line.
         *
         * Taken from the same clock as everything else, so it cannot drift
         * out of step with the leg it belongs to.
         */
        if (walking > 1e-3 && lift > 1e-3) {
          /*
           * Only while the foot is off the ground.
           *
           * A planted foot does not swing out from the hip — the floor is
           * holding it, and the machine turns about IT rather than the other
           * way round. Moving it anyway put the foot through the floor, and
           * the foot-planting correction spent every frame hauling the
           * machine back up out of its own animation: the sole ended up
           * wandering twenty-four metres instead of fifteen centimetres.
           *
           * Gating on the swing is not a workaround for that. It is what a
           * leg does, and the collision that found it was the floor being
           * right.
           */
          const arc = g * lift * (i === 0 ? 1 : SLIDE.taper ** i);
          const open = Math.sin((p + BALL.splayPhase) * TAU);
          const roll = Math.sin((p + BALL.twistPhase) * TAU);
          // Outward is away from the machine's middle, so the sign follows
          // which side the limb is on rather than which way it is facing.
          _q.setFromAxisAngle(node.axisSplay, open * BALL.hipSplay * DEG * arc * -node.side);
          node.target.multiply(_q);
          _q.setFromAxisAngle(node.axisTwist, roll * BALL.hipTwist * DEG * arc * mirror);
          node.target.multiply(_q);
          limitQuat(node.target, node.part, 0, node);
        }

        // Cant the whole leg over onto the side it is being dragged from.
        // A positive turn about the splay axis takes the tip toward -X, so
        // travelling +X wants a positive one: the feet trail, the body goes
        // on without them.
        if (skate > 1e-3) {
          const taper = i === 0 ? 1 : SLIDE.taper ** i;
          _q.setFromAxisAngle(
            node.axisSplay,
            tilt * DEG * skate * this.slideDir * taper * Animator.gainOf(node),
          );
          // And down onto the leading knee, with the other leg strung out.
          const near = node.side === this.slideDir;
          _q2.setFromAxisAngle(
            node.axisStride,
            skate * crouch * limb.give * (i === 0 ? (near ? -22 : 4) : (near ? 42 : 12) * (i > 1 ? 0.5 : 1))
              * DEG * (i === 0 ? fold : node.flex) * Animator.gainOf(node),
          );
          _q.multiply(_q2);
          node.target.multiply(_q);
          limitQuat(node.target, node.part, 0, node);
        }

        /**
         * Carried rather than walking: the feet go one way, the machine the
         * other.
         *
         * Giving ground, the feet reach out AHEAD — the floor keeping them
         * where they were while the body is taken back.
         *
         * About the STRIDE axis, not the splay one. This is a fore-and-aft
         * shape, and putting it on the splay axis is what made the legs
         * flick left and right on a machine that was going straight back.
         */
        // Leaning into it sideways as well, that much of a bend puts the back
        // shin flat on the floor.
        if (glide > 1e-3 || skid > 1e-3) {
          this._hang(limb, node, i, Math.max(glide * (1 - 0.5 * skate), skid));
        }
        if (plant > 1e-3) {
          const taper = i === 0 ? 1 : RETREAT.taper ** i;
          // Negative about the stride axis is forward: measured, not assumed
          // — the first sign put the feet behind the machine, which is the
          // shape of somebody being shoved, not somebody backing off.
          // One foot ahead of the other, fixed rather than cycling: this
          // is a stance, not a gait. The gait's own phase offset is what
          // decides which leg is which, so it agrees with the walk it
          // replaced about which one leads.
          const ahead = 1 + RETREAT.stagger * Math.cos(limb.phaseOffset * TAU);
          const reach = i === 0
            ? hipFor(limb, -RETREAT.plant * ahead, RETREAT.knee) - shift * (lead ? 1 : -1)
            : RETREAT.knee * node.flex * (i === 1 ? 1 : 0.5);
          _q.setFromAxisAngle(
            node.axisStride,
            reach * DEG * plant * taper * mirror * Animator.gainOf(node),
          );
          node.target.multiply(_q);
          limitQuat(node.target, node.part, 0, node);
        }
        if (lunge > 1e-3) this._lunging(limb, node, i, lunge);
      });
    }
    const free = (1 - skid) * (1 - skate) * (1 - lunge);
    const out = glide * free * (1 - plant);
    const flee = this.flee * free * (1 - glide);
    if (out > 0.01) this._strideOut(s, out);
    else if (flee > 0.01) this._strideOut(s, flee, -1);
    this._even(smoothstep(0.5, 1, Math.max(plant, skid, skate, lunge)) * (1 - glide * (1 - skid)) * (1 - flee));
  }

  /** Which foot it is on, of two, being carried. See SKATE. */
  _footed(dt, air) {
    const on = this.glide > 0.5 && air < 0.5;
    this._frontT = on ? this._frontT + dt : 0;
    // Held round a corner it stays on the inside one, and it does not change
    // its mind about that more than it would have anyway.
    const inside = Math.abs(this.corner) > SKATE.corner * BANK.floor ? Math.sign(this.corner) : 0;
    if (on && (inside ? inside !== this.front && this._frontT > SKATE.every * 0.3 : this._frontT > SKATE.every)) {
      this.front = -this.front;
      this._frontT = 0;
    }
    this.onto = damp(this.onto, this.front, SKATE.half, dt);
  }

  /**
   * Both feet where STRIDE_OUT has them, by `much` of it. Driven backwards it
   * is the same thing the other way round, `way` of minus one: sat back over
   * one foot, and the other leg strung out along the floor it has just left.
   */
  _strideOut(s, much, way = 1) {
    this._floors(s);
    for (const limb of this.rig.limbs) {
      const { footAt, chain: [hip, knee] } = limb;
      if (!knee || knee.ankle) continue;
      // Nought is strung out behind and one is out in front.
      const lead = clamp01(0.5 + 0.5 * this.onto * Math.sign(limb.root.side || 1));
      // The hip as it is now, and how far over the floor it is to be.
      const at = _v.copy(hip.pivot).applyQuaternion(this._floorQ);
      const through = Math.sign(limb.root.side || 1) === this.front ? Math.sin(Math.PI * lead) * SKATE.lift : 0;
      const up = (lerp(STRIDE_OUT.toe, 0, lead) + through) * this.legReach;
      const low = Math.max(0.3 * limb.long, hip.pivot.y - footAt.y - this.crouched) - up;
      const behind = Math.sqrt(Math.max(0, (limb.long * STRIDE_OUT.long) ** 2 - low ** 2));
      _t2.set(at.x - hip.pivot.x, at.z - footAt.z + way * lerp(-behind, STRIDE_OUT.fore * limb.long, lead));
      this._stands(limb, at.y - low - footAt.y, _t2, { much, down: 1, hold: 1 });
    }
  }

  /** One joint of a leg going in under a cut. The poses are in Poses.js. */
  _lunging(limb, node, i, much) {
    if (node.ankle) return;
    const k = limb.root.side === this.stepSide ? 0 : 1;
    const { drawn, landed, out } = LUNGE;
    const at = (part) => lerp(drawn[part][k], landed[part][k] * this.deep, this.into);
    const angle = (i === 0 ? hipFor(limb, at('hip'), at('knee')) : at('knee') * (i === 1 ? 1 : 0.4) * node.flex)
      * (limb.root.part.invert ? -1 : 1);
    const g = Animator.gainOf(node);
    _q.setFromAxisAngle(node.axisStride, angle * DEG * g);
    if (i === 0) _q.multiply(_q2.setFromAxisAngle(node.axisSplay, -limb.root.side * out[k] * DEG * g));
    this._blend(node, _q, much, 0);
  }

  /**
   * Three or more legs. The previous version was far too subtle to read, so
   * this drives three separate channels per leg — a wide fore/aft stride, a
   * clear vertical lift during the swing half, and a static outward splay so
   * the legs are visible outside the body silhouette in the first place.
   */
  _multileg(s, dt) {
    // Eight legs skitter for the same reason two did: the clock counted one
    // length of step and the pose drew another. Solved the same way, so a
    // scuttle stays a scuttle without the feet washing across the floor.
    const perStep = this._perStep(s);
    const pull = this._slewPull(dt);
    // Only the fore-and-aft swing has to answer to the ground. Picking the
    // foot UP is not a distance the floor moves, and a scuttle takes short
    // steps by design — tying the lift to how long they are made a machine
    // with eight legs barely bend them.
    const drive = clamp01(this.gaitFreq / 4.0);
    const liftAmp = lerp(10, 28, drive) * DEG;
    const kneeAmp = lerp(12, 42, drive) * DEG;
    const idle = 1 - clamp01(this.gaitFreq * 1.6);
    // Faster than it can scuttle, whichever way: every leg streams out behind
    // it, and the machine goes along on its engines.
    // Backing off is the same thing with the feet left out in front of it.
    const carried = Math.max(this.glide, this.slide, this.brace);

    for (const limb of this.rig.limbs) {
      const strideAmp = this._swingFor(limb, perStep) * pull;
      const p = this._phaseFor(limb.root, limb.phaseOffset);
      const stride = Animator.strideAt(p, this.duty);
      // Swing occupies the first half of the cycle; stance drags along the floor.
      const swing = Animator.liftAt(p, this.duty) * (1 - idle);
      const mirror = limb.root.part.invert ? -1 : 1;
      const splay = 22 * DEG * -limb.root.side;
      // Going across, the row it is leaving behind is reaching that way already:
      // any further out is up.
      const reaching = clamp01(-this.travel.x * limb.root.side);
      const stream = lerp(STREAM.fore, STREAM.across, Math.abs(this.travel.x)) * (1 - 0.9 * reaching);
      const shin = STREAM.knee * (1 - 1.3 * reaching);
      const { fan: fans } = limb;
      const fan = fans
        ? lerp(fans[0], lerp(fans[1], fans[2], Animator.liftAt(p, this.duty)), drive) : 0;

      limb.chain.forEach((node, i) => {
        // Splay is posture, not motion, so gain leaves it alone: a hip turned
        // down to a shoulder's worth of swing still stands where it stood.
        const g = Animator.gainOf(node);
        if (node.ankle) { node.target.identity(); return; }
        if (i === 0) {
          // hip: step along the travel vector, lift clear of the floor on the swing
          _q.setFromAxisAngle(this._strideAxis(node), stride * strideAmp * mirror * g);
          _q2.setFromAxisAngle(
            node.axisLift,
            -swing * liftAmp * node.liftScale * g,
          );
          _q.multiply(_q2);
          _q2.setFromAxisAngle(node.axisSplay, splay * (1 + idle * 0.3));
          _q.multiply(_q2);
          if (fan) _q.premultiply(_q2.setFromAxisAngle(node.axisUp, fan));
          if (this.turning > 0.01) this._pivots(limb, node, stride, _q);
        } else {
          // knee: tuck during the swing, extend to plant
          // With a vertical hip the knee is the only thing that can pick the
          // foot up, so it carries the whole lift.
          const bend = (0.35 + swing * 0.65) * kneeAmp * g;
          _q.setFromAxisAngle(node.axisStride, bend * mirror * limb.fold);
          _q2.setFromAxisAngle(
            node.axisLift,
            swing * liftAmp * 0.5 * node.liftScale * g,
          );
          _q.multiply(_q2);
        }
        if (carried > 0.01) {
          const wave = Math.sin(this.time * 5 + limb.phaseOffset * TAU) * 4;
          let along = i === 0 ? stream + wave * (1 - reaching) : shin;
          if (limb.under) {
            // Legs under a body do not all stream one way: with the front
            // ones behind it as well there was nothing holding up the chest.
            const { front, back } = LEAP.skate;
            const to = (n) => lerp(front[n], back[n], this.travel.y < 0 ? 1 - limb.rear : limb.rear);
            const own = i === 0 ? to(0) + wave : to(1) * node.flex * (this.travel.y < 0 ? -1 : 1);
            along = lerp(own, along, Math.abs(this.travel.x));
          }
          _q2.setFromAxisAngle(this._strideAxis(node), along * mirror * DEG * g);
          if (i === 0) {
            _q2.multiply(_sq.setFromAxisAngle(node.axisLift, -9 * DEG * node.liftScale * g));
            _q2.multiply(_sq.setFromAxisAngle(node.axisSplay, splay * 0.5));
          }
          _q.slerp(_q2, carried);
        }
        node.target.copy(limitQuat(_q, node.part, 0, node));
      });
    }
  }

  /**
   * What the feet of an animal do to the rest of it as they come down.
   *
   * It goes down at the end that has just landed and over to that side, and a
   * heavy one is jarred by every one of them. Worked out from where the feet
   * are and not from the clock, so it is right at any pace and for as many
   * legs as there are.
   */
  _weigh(dt, weight, down) {
    const { limbs } = this.rig;
    const { gaits, trot, gallop } = this;
    let fore = 0;
    let aft = 0;
    let side = 0;
    let jar = 0;
    let ends = 0;
    let flex = 0;
    let sway = 0;
    for (const limb of limbs) {
      const p = this._phaseFor(limb.root, limb.phaseOffset);
      const w = weightAt(p, this.duty);
      fore += w * (1 - limb.rear);
      aft += w * limb.rear;
      ends += limb.rear;
      side += w * limb.root.side;
      jar += jarAt(p, this.duty);
      const gone = Animator.strideAt(p, this.duty) * limb.rear;
      flex += gone;
      sway += gone * limb.root.side;
    }
    fore /= Math.max(1, limbs.length - ends);
    aft /= Math.max(1, ends);
    const going = clamp01(this.gaitFreq * 1.4) * down;
    const by = (set) => lerp(
      lerp(lerp(...set.walk, weight), lerp(...set.trot, weight), trot), set.gallop, gallop,
    );
    // As late as the legs are, or the body has gone by the time they get there.
    const slew = clamp01(1 - Math.pow(0.0008, dt * this.slew * this.quick));
    const to = (key, x) => { gaits[key] += (x * going - gaits[key]) * slew; };
    to('fore', fore);
    to('pitch', (fore - aft) * by(BEAST.pitch) * DEG);
    to('roll', -(side / limbs.length) * 2 * by(BEAST.roll) * DEG);
    to('jar', jar);
    to('flex', flex / Math.max(1, ends));
    to('sway', sway / Math.max(1, ends));
    to('borne', clamp01(Math.max(fore, aft)));
  }

  /** Turns its body into the way it is going, and leaves its head and its guns. */
  _veers(speed, weight, down, dt) {
    const { free, aimed, about, half } = BEAST.veer;
    let to = 0;
    if (speed > 1.5) {
      to = Math.atan2(this.localVel.x, this.localVel.z);
      if (Math.abs(to) > about * DEG) to -= Math.sign(to) * Math.PI;
      const most = lerp(free, aimed, this.aimBlend) * DEG;
      to = clamp(to, -most, most) * smoothstep(1.5, 6, speed) * down;
    }
    this.veer = damp(this.veer, to, lerp(...half, weight), dt);
  }

  /** How the body lies on the floor, whichever way round it is facing. */
  _floors(s) {
    this._floorQ.copy(this.carriage);
    if (!s.bodyQ) return;
    const nose = _dir.copy(BODY_Z).applyQuaternion(s.bodyQ);
    this._floorQ.premultiply(s.bodyQ)
      .premultiply(_tq.setFromAxisAngle(BODY_Y, -this.yaw - Math.atan2(nose.x, nose.z)));
  }

  /**
   * One foot of an animal, at the height it ought to be off the floor its leg
   * was drawn on: folded up to it, or stretched down to it.
   *
   * In the plane the leg is in, whichever that is. A mammoth's bends fore and
   * aft and a BEHEMOTH's goes out sideways and then down, and folding that one
   * like the other left its foot where it was and twisted its knee.
   *
   * And where on the floor. Swung from the hip and left at that, a foot goes by
   * angles, and what those came to depended on how the leg was built and which
   * way it was being taken. A foot that is down is down.
   *
   * @param {number} to how high
   * @param {THREE.Vector2} off and how far from where it was built to stand
   * @param {object} by how much of it: `much` of all of it, `down` if down is
   *   the way it has to go, and `hold` of where on the floor
   */
  _stands(limb, to, off, { much, down, hold }) {
    const { chain, backs } = limb;
    const [hip, knee] = chain;
    if (!knee || knee.ankle) return;
    // Where the hip, the knee and the foot are.
    const back = _backQ.identity();
    const from = _hipAt.copy((backs[0] ?? hip).pivot);
    backs.forEach((node, i) => {
      back.multiply(node.boneWorldQ).multiply(node.target).multiply(node.toBone);
      from.add(_step.subVectors((backs[i + 1] ?? hip).pivot, node.pivot).applyQuaternion(back));
    });
    const thigh = _thighQ.copy(back).multiply(hip.boneWorldQ).multiply(hip.target).multiply(hip.toBone);
    const upper = _upper.subVectors(knee.pivot, hip.pivot).applyQuaternion(thigh);
    const lower = _lower.set(0, 0, 0);
    let stood = limb.soleAt;
    _bq.copy(thigh);
    for (let i = 1; i < chain.length; i++) {
      const node = chain[i];
      if (node.ankle) { stood = node.pivot; break; }
      _bq.multiply(node.boneWorldQ).multiply(node.target).multiply(node.toBone);
      lower.add(_step.subVectors(chain[i + 1]?.pivot ?? limb.soleAt, node.pivot).applyQuaternion(_bq));
    }
    // Where it is, as the floor sees it, and where it ought to be.
    const goal = _goal.copy(from).add(upper).add(lower).applyQuaternion(this._floorQ);
    const gap = stood.y + to - goal.y;
    goal.y += gap * (gap > 0 ? much : much * down);
    goal.y = lerp(goal.y, Math.min(goal.y, stood.y + to + BEAST.tucked * this.legReach), much);
    goal.x = lerp(goal.x, stood.x + off.x, hold * much);
    goal.z = lerp(goal.z, stood.z + off.y, hold * much);

    const a = upper.length();
    const b = lower.length();
    if (a < 0.05 || b < 0.05) return;
    // Nearer to the hip than the leg can fold, it goes round instead of under:
    // out to the side it is on, as far as it has to.
    const over = _step.copy(from).applyQuaternion(this._floorQ);
    const least = leastOf(a, b);
    const short = least * least - (goal.y - over.y) ** 2;
    if (short > 0) {
      const side = limb.root.side || 1;
      const x = goal.x - over.x;
      const z = goal.z - over.z;
      const wide = Math.sqrt(short);
      const lack = clamp01(1 - Math.hypot(x, z) / wide);
      const at = x + side * wide * smoothstep(0, 0.5, lack) * 0.5;
      const far = Math.max(1e-3, Math.hypot(at, z));
      if (lack > 0) { goal.x = over.x + (at / far) * wide; goal.z = over.z + (z / far) * wide; }
    }

    // How far shut the knee has to be for it to be there.
    const want = goal.applyQuaternion(_tq.copy(this._floorQ).invert()).sub(from);
    const long = Math.min(want.length(), (a + b) * 0.995);
    const was = Math.acos(clamp(upper.dot(lower) / (a * b), -1, 1));
    const will = Math.acos(clamp((long * long - a * a - b * b) / (2 * a * b), -1, 1));
    // About whatever it is bent round already; near enough straight, the way
    // it was built to go.
    const axis = _paxis.crossVectors(upper, lower).divideScalar(a * b);
    const straight = 1 - smoothstep(0.1, 0.25, axis.length());
    if (straight > 0) axis.lerp(_rate.copy(BODY_X).multiplyScalar(limb.fold), straight);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    _q.setFromAxisAngle(axis, will - was);
    lower.applyQuaternion(_q);
    // The knee turns in the thigh's own frame, and the hip in the back's.
    _q2.copy(thigh).invert().multiply(_q).multiply(thigh);
    knee.target.premultiply(_q2.premultiply(knee.toBone).multiply(knee.boneWorldQ));
    _q.setFromUnitVectors(upper.add(lower).normalize(), want.normalize());
    _q2.copy(back).invert().multiply(_q).multiply(back);
    hip.target.premultiply(_q2.premultiply(hip.toBone).multiply(hip.boneWorldQ));
    limitQuat(hip.target, hip.part, 0, hip);
    limitQuat(knee.target, knee.part, 0, knee);
  }

  /**
   * How a back bends: up in the middle as the hind legs come through under it
   * and hollow as they push off, and round into whichever way it is turning.
   */
  _arch(s, dt, carried) {
    const { flow, gaits, trot, gallop } = this;
    const by = (set) => lerp(lerp(set.walk, set.trot, trot), set.gallop, gallop);
    const on = 1 - carried;
    // Long and flat going up, and drawn in again to come down.
    const up = clamp01(flow.rise + flow.forward * 0.8);
    const loose = this.air * (10 * up - 9 * clamp01(flow.fall + flow.land) * (1 - up)) + 8 * carried * (1 - this.air);
    const [rate, most] = BEAST.bend;
    const round = clamp(-this.spin.y * rate, -most, most) * clamp01(s.planarSpeed / 4);
    const share = 1 / this.backs.length;
    for (const node of this.backs) {
      node.arched = (gaits.flex * by(BEAST.flex) * on * (1 - this.air) + loose) * share;
      node.bent = (gaits.sway * by(BEAST.sway) * on + round) * share;
      if (s.velocity) this._custom(node, s, dt);
      else node.target.identity();
    }
  }

  /**
   * An animal's legs. See Beast.js.
   *
   * They swing under the body, fore and aft, and what they are folded up by on
   * the way through is what keeps the foot off the floor. A leg going over a
   * planted foot is a stilt, up and over, and the other feet are left in the
   * air by it: so every one that is lower than the body is being carried at
   * folds, straight up, until it is not.
   */
  _beast(s, dt) {
    const { trot, gallop, duty, gaits } = this;
    const perStep = this._perStep(s);
    const pull = this._slewPull(dt);
    const weight = clamp01(this.stats.weightClass ?? 0.3);
    const idle = 1 - clamp01(this.gaitFreq * 1.6);
    const open = Math.max(clamp01((perStep * duty * 4) / Math.max(0.1, this.stepMax)), this.turning * 0.6);
    const by = (set) => lerp(lerp(set.walk, set.trot, trot), set.gallop, gallop);
    const tuck = by(BEAST.knee) * lerp(1, 0.72, weight) * lerp(0.55, 1, open);
    const raise = by(BEAST.raise) * lerp(1, 0.5, weight) * open;
    const clear = by(BEAST.clear) * lerp(0.5, 1, open) * (1 - idle);
    const carried = Math.max(this.glide, this.slide, this.brace);
    const shift = Math.sin(this.time * 1.1);
    /*
     * How far down on its legs the body is carried: by as much as they rise
     * and fall, or most of it, and down again onto each foot as it lands.
     */
    const swept = this.legReach * (1 - Math.cos(
      Math.asin(clamp(perStep * duty * 2 / Math.max(0.2, this.legLever ?? 1), 0, this.sinSwing)) * this.hipGain,
    ));
    const floor = (swept * lerp(...BEAST.even, weight)
      + this.legReach * (lerp(BEAST.crouch.walk, BEAST.crouch.gallop, gallop)
        + gaits.jar * lerp(...BEAST.dip, weight) * (1 - gallop)
        + (gaits.borne - 0.5) * by(BEAST.spring))) * (1 - idle);
    gaits.floor = clamp(floor, 0, this.folds);

    if (this.backs.length) this._arch(s, dt, carried);
    this._floors(s);

    const passes = this.inLine
      ? smoothstep(0.75, 1.3, Math.min(perStep * duty * 4, this.stepMax) / this.nextTo) : 0;
    for (const limb of this.rig.limbs) {
      const amp = this._swingFor(limb, perStep);
      const mirror = limb.root.part.invert ? -1 : 1;
      const { rear, backs } = limb;
      // What the back is doing for it is that much less for the hip to do.
      const lent = backs.reduce((n, b) => n + b.arched * Animator.gainOf(b), 0) * DEG;
      // Standing about, no two of them are quite square to one another.
      const stood = idle * (limb.root.side * (rear < 0.5 ? 1 : -1) * 5 + shift * 0.8);

      limb.chain.forEach((node, i) => {
        if (node.ankle) { node.target.identity(); return; }
        const g = Animator.gainOf(node);
        const p = this._phaseFor(node, limb.phaseOffset);
        const up = tuckAt(p, duty) * (1 - idle);
        let swing = 0;
        let bend;
        if (i === 0) {
          swing = (Animator.strideAt(p, duty) * amp * pull - (lent * this.travel.y) / Math.max(0.2, g)) * mirror;
          bend = -(tuck * 0.5 * limb.fold + raise) * up + stood;
        } else {
          bend = Math.min(tuck, limb.shuts ?? tuck) * (i === 1 ? 1 : 0.7) * up * node.flex;
        }
        _q.setFromAxisAngle(this._strideAxis(node), swing * g);
        _q.multiply(_q2.setFromAxisAngle(node.axisStride, bend * DEG * pull * mirror * g));
        if (i === 0 && this.turning > 0.01) this._pivots(limb, node, Animator.strideAt(p, duty), _q);
        if (carried > 0.01) {
          // Off its feet and going along on its engines: front ones out ahead
          // of it, back ones behind.
          const { front, back } = LEAP.skate;
          const to = (n) => lerp(front[n], back[n], this.travel.y < 0 ? 1 - rear : rear);
          const wave = Math.sin(this.time * 5 + limb.index * 1.7) * 4;
          const along = i === 0 ? to(0) + wave : to(1) * node.flex * (this.travel.y < 0 ? -1 : 1);
          const over = (i === 0 ? STREAM.across : STREAM.knee) * (1 - clamp01(-this.travel.x * limb.root.side));
          _q2.setFromAxisAngle(
            this._strideAxis(node), lerp(along, over, Math.abs(this.travel.x)) * mirror * DEG * g,
          );
          _q.slerp(_q2, carried);
        }
        node.target.copy(limitQuat(_q, node.part, 0, node));
      });

      const p = this._phaseFor(limb.root, limb.phaseOffset);
      const up = aloftAt(p, duty);
      const to = gaits.floor + (up > 0 ? clear * this.legReach * Math.sin(Math.PI * up) : 0);
      if (carried > 0.99) continue;
      const g = smoothstep(0, 0.4, Animator.gainOf(limb.root));
      // As far from where it was built to stand as the floor has taken it.
      const lever = Math.max(0.2, limb.lever ?? limb.reach ?? 1);
      const gone = Animator.strideAt(p, duty) * (1 - idle);
      const along = -gone * lever * Math.sin(amp);
      // And by as much as the machine has gone round, over or behind it.
      const most = 0.3 * this.legReach / Math.max(0.5, Math.hypot(limb.soleAt.x, limb.soleAt.z));
      const round = clamp((this.spin.y * gone * duty) / Math.max(0.4, this.gaitFreq), -most, most);
      // The back ones go by outside of the front ones, if they go by at all.
      const wide = rear > 0.5 ? limb.root.side * BEAST.round * this.legReach * passes : 0;
      _t2.set(
        this.travel.x * along - round * limb.soleAt.z + wide * this.travel.y,
        this.travel.y * along + round * limb.soleAt.x - wide * this.travel.x,
      );
      this._stands(limb, to, _t2, {
        much: 1 - carried,
        down: clamp01(weightAt(p, duty) * 3) * (1 - idle) * g,
        hold: (1 - idle) * g * (1 - this.turning) * (s.velocity ? 1 : 0),
      });
    }
  }

  /**
   * Update the pendulum a hanging limb swings on.
   *
   * Two forces, both read off the body's own motion: legs are thrown back
   * when the machine accelerates, and they drag against the way it is
   * already travelling. Damping toward the sum is what makes them lag —
   * they arrive late and settle late, which is the whole tell that they are
   * hanging rather than being held.
   */
  _sway(dt) {
    if (dt <= 0) return;
    _t2.set(
      (this.localVel.x - this._prevLocalVel.x) / dt,
      (this.localVel.z - this._prevLocalVel.z) / dt,
    );
    this._prevLocalVel.copy(this.localVel);

    // Acceleration throws them hard; travel drags them gently.
    const tx = clamp(-_t2.x * 0.016 - this.localVel.x * 0.030, -1, 1);
    const tz = clamp(-_t2.y * 0.016 - this.localVel.z * 0.030, -1, 1);
    this.legSway.set(damp(this.legSway.x, tx, 0.1, dt), damp(this.legSway.y, tz, 0.1, dt));
  }

  /**
   * Legs with no ground under them.
   *
   *   1 leg    a plain pendulum: it goes where inertia leaves it
   *   2 legs   hung, knees softly folded, toes pointed and trailing
   *   3+ legs  curled inward under the body, the way an insect flies
   */
  _floatLegs(s, dt, much = 1) {
    const n = this.rig.limbs.length;
    if (n === 1) this._floatSingle(s, dt);
    else if (n === 2) {
      for (const limb of this.rig.limbs) limb.chain.forEach((node, i) => this._hang(limb, node, i, much));
    } else this._floatCurl(s, dt, much);
  }

  /** Where in the cycle a foot lands, for anything that wants to hear it. */
  get footfall() { return this.beast ? 1 - this.duty : FOOTFALL; }

  /** Part or all of the way from what a joint was doing to this. */
  _blend(node, q, much, room) {
    limitQuat(q, node.part, room, node);
    node.room = room;
    if (much >= 0.999) node.target.copy(q);
    else node.target.slerp(q, much);
  }

  /**
   * Which way the angles go.
   *
   * The stride axis is Z x S, and (Z x S) x S = -Z, so turning a joint the
   * POSITIVE way about it swings the tip BACKWARD. Same story sideways:
   * positive about the splay axis carries the tip toward -X. Every float
   * pose below is written in those terms — "back" and "inboard" are the
   * positive directions — because a hanging leg is described far more
   * naturally that way than by the raw axis signs.
   */

  /** One leg, hanging free. Inertia is the only thing posing it. */
  _floatSingle(s, dt) {
    const limb = this.rig.limbs[0];
    if (!limb) return;
    const sway = this.legSway;
    const mag = Math.hypot(sway.x, sway.y);
    const idle = Math.sin(this.time * 1.15) * 3 * DEG;

    limb.chain.forEach((node, i) => {
      // Down the chain the swing arrives later and smaller: the tip of a
      // hanging limb always trails its own root.
      const follow = 0.62 ** i;
      const g = Animator.gainOf(node);
      _q.setFromAxisAngle(node.axisStride, (-sway.y * 30 * DEG * follow + idle) * g);
      _q2.setFromAxisAngle(node.axisSplay, -sway.x * 22 * DEG * follow * g);
      _q.multiply(_q2);
      if (i > 0) {
        // A trailing knee never straightens all the way.
        _q2.setFromAxisAngle(node.axisStride, (9 + mag * 13) * DEG * g);
        _q.multiply(_q2);
      }
      node.target.copy(limitQuat(_q, node.part, 0, node));
    });
  }

  /**
   * One joint of one of a pair of legs with nothing under it.
   *
   * What the pose is comes out of Poses.js. What is added here is the leg
   * being thrown about by the machine it is on, and the two of them never
   * quite keeping still.
   */
  _hang(limb, node, i, much) {
    if (node.ankle) { node.target.identity(); return; }
    const { pose, legSway: sway } = this;
    const { side } = limb.root;
    const k = side > 0 ? 0 : 1;
    // Short steps are what makes a big machine heavy on the floor. Off it they
    // are not steps, and two thirds of a pose was two straight legs hanging
    // there: there is no weight on them now to hold them stiff.
    const own = Animator.gainOf(node);
    const g = lerp(own, Math.max(own, own ** 0.4), this.air);
    const follow = 0.68 ** i;
    // The two legs breathe out of phase, so the pair never reads as one
    // rigid fork.
    const idle = Math.sin(this.time * 0.9 + (side > 0 ? 0 : Math.PI) - i * 0.6) * 3 * this.calm;
    // Flat out, trailing is what the pose already is. Trailing twice over, a
    // machine at sixty metres a second had its feet up behind its head.
    const loose = 1 - 0.85 * this.rush;
    // On the floor, no further down than there is room for.
    const give = lerp(limb.give, 1, this.air);
    let pitch;
    if (i === 0) pitch = hipFor(limb, pose.hip[k], pose.knee[k]) * give - sway.y * 18 * loose + idle;
    else {
      const share = i === 1 ? 1 : node.zed ? 0.6 : 0.4;
      pitch = (pose.knee[k] * give * share + Math.hypot(sway.x, sway.y) * 9 * loose) * node.flex
        - sway.y * 16 * follow * loose + idle * 1.4;
    }
    if (limb.root.part.invert) pitch = -pitch;
    _q.setFromAxisAngle(node.axisStride, pitch * DEG * g);
    const out = i === 0 ? pose.legOut[k] : 0;
    _q2.setFromAxisAngle(node.axisSplay, (-side * out - sway.x * 20 * follow) * DEG * g);
    _q.multiply(_q2);
    this._blend(node, _q, much, 110);
  }

  /**
   * Three legs or more: curled in under the body, tracing an arc, the way a
   * flying insect carries the legs it is not standing on. Each bone down the
   * chain turns a little further the same way, and a chain of equal turns IS
   * an arc — that is where the circle comes from.
   */
  _floatCurl(s, dt, much = 1) {
    const sway = this.legSway;
    const mag = Math.hypot(sway.x, sway.y);

    for (const limb of this.rig.limbs) {
      const side = limb.root.side;
      // Front legs fold forward and under, back legs trail back and under —
      // the way a beetle carries them in the air. Curling every leg the same
      // way just piles all the feet in the middle and they cross.
      const fore = Math.sign(Number(limb.root.restPos.z.toFixed(3))) || 1;
      // Slow, per-limb ripple: real ones never hold perfectly still.
      const idle = Math.sin(this.time * 1.3 + limb.phaseOffset * TAU) * 3 * DEG;
      if (limb.under) { this._leap(limb, idle / DEG, much); continue; }

      limb.chain.forEach((node, i) => {
        const g = Animator.gainOf(node);
        const follow = 0.7 ** i;
        // The arc: each joint turns a bit further the same way. Big enough
        // at the hip to lift the limb clear of hanging, tighter down the
        // chain to close the curl.
        if (node.ankle) { node.target.identity(); return; }
        const curl = (34 + i * 22) * DEG;
        _q.setFromAxisAngle(node.axisSplay, (side * curl - sway.x * 18 * DEG * follow) * g);
        _q2.setFromAxisAngle(
          this._strideAxis(node),
          (-fore * (16 + i * 13) * DEG - sway.y * 22 * DEG * follow + idle + mag * 5 * DEG) * g,
        );
        _q.multiply(_q2);
        this._blend(node, _q, much, 110);
      });
    }
  }

  /** One of four that stand under a body, with nothing under it. See LEAP. */
  _leap(limb, idle, much) {
    const { flow, legSway: sway } = this;
    const up = clamp01(flow.rise + flow.forward * 0.8 + flow.side * 0.5);
    const down = clamp01(flow.fall + flow.land + flow.brake + flow.back) * (1 - up);
    const at = (row, n) => row.idle[n] * (1 - up - down) + row.up[n] * up + row.down[n] * down;
    // The two of a pair are never quite together.
    const uneven = limb.root.side > 0 ? 1.12 : 0.88;
    limb.chain.forEach((node, i) => {
      if (node.ankle) { node.target.identity(); return; }
      const to = (n) => lerp(at(LEAP.front, n), at(LEAP.back, n), limb.rear) * uneven;
      const g = Animator.gainOf(node);
      let pitch = i === 0 ? hipFor(limb, to(0), to(1)) + idle
        : to(1) * (i === 1 ? 1 : 0.5) * node.flex + idle * 1.4;
      pitch -= sway.y * 14 * 0.7 ** i;
      if (limb.root.part.invert) pitch = -pitch;
      _q.setFromAxisAngle(node.axisStride, pitch * DEG * g);
      _q.multiply(_q2.setFromAxisAngle(node.axisSplay, -sway.x * 18 * 0.7 ** i * DEG * g));
      this._blend(node, _q, much, 110);
    });
  }

  /** No legs at all: everything just trails the acceleration. */
  _hover(s, dt) {
    for (const node of this.rig.joints) {
      if (node.part.boneType !== 'leg') continue;
      _q.setFromAxisAngle(node.axisStride, Math.sin(this.time * 1.6 + node.restPos.x) * 5 * DEG);
      node.target.copy(limitQuat(_q, node.part, 0, node));
    }
  }

  // ---------------------------------------------------------- arms / face

  /**
   * What the chest does that the hips do not.
   *
   * Everything above the hips used to be one piece with them, so a machine
   * could lean and could turn and could not do anything else. It answers the
   * stride, it squares up to what is being shot at, it is late to a push and
   * early to a turn, and it is where a cut comes from.
   *
   * All in degrees, and all handed to whichever joints are a waist. A machine
   * without one gets a part of it in the hips.
   */
  _trunk(s, dt) {
    const { pose, flow } = this;
    const up = Math.max(this.hangs ? 1 : this.air, flow.skate, this.slide * 0.8, this.skid);
    // By its own cadence. The heavy ones take one step to another's two, and
    // had half of this for it: a COLOSSUS walked from the hips down.
    const heavy = clamp01(this.stats.weightClass ?? 0.3);
    const g = clamp01(this.gaitFreq / lerp(2.2, 1.1, heavy)) * (1 - this.loose) * (1 - 0.75 * this.turning);
    const beat = this.gaitPhase * TAU;
    const idle = (1 - clamp01(this.gaitFreq * 2.2)) * (1 - up);
    const guard = this.aimBlend;

    let pitch = pose.pitch * up + Math.sin(this.time * 1.7) * 1.2 + idle * 4 * (1 - guard);
    let yaw = pose.yaw * up * (1 - guard * 0.7) * lerp(1, this.onto, this.glide) + idle * (6 + 6 * guard);
    // Its weight goes from one foot to the other, waiting.
    let roll = pose.roll * up * this.sideWay + Math.sin(this.time * 1.1) * 1.8 * idle;
    // Running: against the hips, and down onto each foot as it lands.
    if (this.beast) {
      // What is on top of an animal rides it: it stays level while the back
      // goes up and down under it.
      const ridden = this.spines.length ? 0.6 / DEG : 0;
      pitch -= this.gaits.pitch * ridden;
      roll += this.gaits.roll * ridden;
    } else {
      if (!this.strideWaist) yaw += Math.sin(beat) * 15 * g;
      pitch += (5 * this.running - Math.cos(beat * 2) * lerp(2.4, 4, heavy)) * g;
      roll += Math.sin(beat) * lerp(3, 9, heavy) * g;
    }
    roll -= (clamp(this.corner, -BANK.floor, BANK.floor) / DEG) * BANK.chest;
    // The side with the gun in it goes forward.
    yaw -= this._gunSide() * 17 * guard * (1 - this.cut);
    // Late to a push, early to a turn. Not by much: this is the other way to
    // whatever the hips are doing, and every degree of it is a bend in the
    // middle of a machine that ought to be one line.
    pitch -= this.push.z * 9;
    roll += this.push.x * 6;
    // On a hull that has turned into the way it is going, it has not.
    if (this.hull) yaw -= this.veer / DEG;
    // Turning where it stands, the chest goes first and the feet come after.
    yaw += clamp(this.spin.y * 2, -8, 8) * (1 + 1.2 * this.turning);
    pitch += this.load * 22;
    // Giving ground it goes back on its hips and stays over its guns.
    pitch += this.brace * 9;
    pitch += this.ready * 7;
    yaw += this.ready * 13;
    pitch -= clamp01(s.stagger ?? 0) * 9;
    yaw += this.cutYaw;
    pitch += this.cutPitch;

    const c = this._chest;
    const cutting = this.cut > 0.3;
    const [wn, zeta] = SPRING.waist;
    const quick = (cutting ? 34 : wn) * this.heft;
    c.pitch.to(pitch, quick, zeta, dt);
    c.yaw.to(yaw, quick, zeta, dt);
    c.roll.to(roll, quick, zeta, dt);
  }

  /** Which side the live gun is on: +1, -1, or 0 for both or neither. */
  _gunSide() {
    let side = 0;
    for (const n of this.rig.armBones) {
      if (!n.over.some((o) => o.part.boneType === 'arm') && this._bears(n)) side += n.side;
    }
    return clamp(side, -1, 1);
  }

  /** Whether the weapon in play is in this arm's hand. */
  _bears(node) {
    return this.activeWeapon !== null && this.activeWeapon !== 'blade'
      && node.holds?.has(this.activeWeapon);
  }

  /**
   * Arms swing against the legs while it walks and are flung about by
   * whatever it is doing when it does not; and the one with the live gun in
   * it leaves all of that and points.
   */
  _arms(s, dt) {
    // Six legs going at a scuttle under it is not something to pump an arm to:
    // a lance went up over its own machine's head four times a second.
    // Nor is going round on the spot, however quickly it is stepping.
    const drive = (this.rig.limbs.length ? clamp01(this.gaitFreq / 2.6) : 0) * (1 - this.loose)
      * (this.stats.gait === 'multileg' ? RIDER : 1) * (1 - 0.88 * this.turning);
    const swingAmp = lerp(4, 47, drive);
    /**
     * How far a chained arm folds at rest, before any swing.
     *
     * An arm that runs with its elbow locked straight is the single thing
     * that makes a walking machine read as a mannequin being dragged along —
     * the legs can be doing everything right and it still looks rigid. The
     * fold grows with the stride, so standing still keeps the arms nearly
     * straight and a run carries them up.
     */
    const fold = lerp(24, 74, drive);
    const idle = Math.max(1 - clamp01(this.gaitFreq * 2.2), 0.8 * this.turning);
    const { pose, loose } = this;
    const up = Math.max(loose, this.cut * 0.9);
    const guard = this.aimBlend;
    // Only the hand with the gun in it. The other one was pointing as well,
    // so a machine with a rifle in one hand and a blade in the other held
    // both of them out in front of it like a sleepwalker.
    const armed = this.rig.armBones.some((n) => this._bears(n));
    const changed = this.glide * (1 - clamp01(0.5 + 0.5 * this.onto));

    for (const node of this.rig.armBones) {
      // Forward with the OTHER side's foot. It was the same one: on all five
      // of the machines that ship walking on two legs with two arms, a hand
      // and the foot below it went forward together.
      // On one leg there is no other side: both of them go up with it.
      const phaseSide = this.stats.gait === 'hop' ? 0 : node.side >= 0 ? 0.5 : 0;
      // An arm hung off another arm is a forearm: it trails the shoulder and
      // takes less of the swing, or the limb bends twice as far as an arm can.
      const depth = node.chainDepth ?? 0;
      const k = node.side >= 0 ? 0 : 1;
      const { side, holds } = node;
      const blade = holds?.has('blade');
      // How much of the shoulder's swing this link takes. It was 0.55 per
      // link, hard-wired, which puts a third link at 0.166 — right for a
      // forearm, useless for a tentacle where every segment takes nearly
      // all of it.
      const perLink = node.part.chain ?? CHAIN_FALLOFF_DEFAULT;
      const chainFalloff = depth === 0 ? 1 : perLink ** depth;
      const g = Animator.gainOf(node);
      // Each link behind the one above it. A forearm that moves on the
      // same frame as the upper arm is one rigid piece with a bend in it.
      const p = this._phaseFor(node, phaseSide - depth * BALL.chainLag);
      const swing = -Math.sin(p * TAU) * swingAmp * chainFalloff;
      node.swing = swing * DEG;
      const breath = Math.sin(this.time * 1.3 + node.restPos.x * 2 - depth * 0.7) * 2.6 * this.calm;

      // On its feet. Folding is forward: the elbow closes rather than
      // opening backwards into a shape no arm makes, and closes further as
      // the arm comes through in front.
      let pitch = depth === 0
        ? swing + idle * (k === 0 ? 7 : -5) * (1 - guard) + 3
        : -(fold / depth) * (1 - swing / Math.max(8, swingAmp) * 0.35);
      let out = depth === 0 ? 5 + idle * 8 : 0;
      // With something to fight and nothing in this hand to fight it with,
      // the arm still comes up. A blade is carried back and ready instead.
      if (depth === 0) {
        pitch += guard * (blade ? 24 : -16) * (1 - drive * 0.6);
        out += guard * (blade ? 22 : 8);
      } else if (!blade) pitch -= guard * 26;

      // Changing weapons: down and in, and up again with the other one.
      const swap = this.ready * (armed && !this._bears(node) ? 0.45 : 1);
      if (depth === 0) {
        pitch += swap * 30;
        out += swap * 12;
      } else pitch -= swap * 48;

      // Off them, or being carried.
      // An elbow shuts forward. What has no elbow streams out behind it.
      const shut = node.jointed ? -1 : lerp(0.5, -1, this.calm);
      // The other way round on the other foot.
      const of = (set) => lerp(set[k], set[1 - k], changed);
      pitch = lerp(pitch, depth === 0 ? of(pose.arm) : (shut * of(pose.elbow)) / depth, up) + breath;
      out = lerp(out, depth === 0 ? of(pose.armOut) : 0, up);
      // Out to either side as it comes down on its feet, to stay on them.
      if (depth === 0) out += this.load * 30;
      else if (!blade) pitch -= this.load * 22;

      // An elbow folds the one way it folds, wherever the machine is going.
      _q.setFromAxisAngle(
        loose > 0.5 || node.elbow ? node.axisStride : this._strideAxis(node), pitch * DEG * g,
      );
      _q2.setFromAxisAngle(node.axisSplay, -side * out * DEG * g);
      _q.multiply(_q2);

      /*
       * And the shoulder's other two axes, exactly as the hip's.
       *
       * An arm that swings in one flat plane is a pendulum. A real one
       * arcs: away from the ribs as it comes forward, back in as it goes
       * behind, with the upper arm rolling through it.
       */
      if (drive > 0.02 && !node.elbow) {
        const much = g * chainFalloff * drive;
        const open = Math.sin((p + BALL.splayPhase) * TAU);
        const roll = Math.sin((p + BALL.twistPhase) * TAU);
        _q2.setFromAxisAngle(node.axisSplay, open * BALL.armSplay * DEG * much * -side);
        _q.multiply(_q2);
        _q2.setFromAxisAngle(node.axisTwist, roll * BALL.armTwist * DEG * much);
        _q.multiply(_q2);
      }

      const points = s.aimDir && guard > 0.001 && !(blade && !this._bears(node))
        && (this._bears(node) || !armed);
      const aimed = guard * (1 - 0.7 * this.ready);
      node.pointing = points ? aimed : 0;
      if (points) {
        _dir.copy(this.aimAt);
        // The upper arm of two drops below the line and out from it, and the
        // forearm makes the line. Both of them asked for the same thing put
        // the elbow straight and the hand straight up in the air.
        if (depth === 0 && node.hasFore) {
          _dir.y -= 0.8;
          _dir.x += side * 0.3;
        }
        this._aimQuat(node, _dir.normalize(), _q2);
        _q.slerp(_q2, aimed);
      }

      // Whatever is not being held on purpose is flung about, from the
      // shoulder. It was from every joint of it and in whatever direction the
      // push came from, so an elbow, which has one, was going ninety degrees
      // off to the side of it: that is what a noodle does.
      const free = node.elbow ? 0
        : (1 - 0.85 * node.pointing) * (1 - this.cut)
          * (node.jointed ? THROWN.arm * (1 - 0.5 * this.rush) : 0.8 + depth * 0.45);
      if (free > 0.02 && this._drag(node, free * g, _dq)) _q.premultiply(_dq);

      node.room = 100;
      if (this.cut > 0.01 && blade) {
        node.room = 160;
        const a = this.cutAngle * (depth === 0 && node.hasFore ? 0.84 : 1) - this.cutBend * depth;
        this._aimQuat(node, this._strokeDir(a, side, _dir), _q2, 'arm');
        _q.slerp(_q2, this.cut);
      }
      node.target.copy(limitQuat(_q, node.part, node.room, node));
    }
  }

  /**
   * A head keeps its eyes where it is going, whatever is under it is doing.
   *
   * It is the one part of a machine that does not lie down into a run or get
   * thrown back by a shot, and a level head on a body that is all over the
   * place is most of what makes the thing look as if it means it.
   */
  _faces(s, dt) {
    if (!this.rig.faceBones.length) return;
    const travel = _v.copy(this.localVel);
    travel.y *= 0.3;
    const speed = travel.length();
    // Only round: giving ground took most of the ahead out of it, and then any
    // little thing left over had a turret looking at the sky.
    travel.z = Math.max(0, travel.z);
    // Ahead, by default, and part of the way round toward where it is going.
    const ahead = _push.set(0, 0, 1);
    if (speed > 1.1) ahead.addScaledVector(travel, 0.8 / speed);
    const bored = (1 - clamp01(speed / 3)) * (1 - this.aimBlend);
    _bq.copy(this.carriage).invert();
    const looks = this._looks;
    for (let i = 0; i < this.minds; i++) {
      const look = (looks[i] ??= new THREE.Vector3()).copy(ahead);
      // A gun is not curious. It stays level and in front, whatever is under
      // it is doing: a tank went up with its barrel pointing at the moon.
      if (this.turrets.has(i)) look.set(ahead.x * TURRET, 0, 1);
      // Nothing doing: it looks about, now and then, and holds each look.
      if (bored > 0.01) {
        const at = this.time * (0.42 + i * 0.07) + i * 0.37;
        const held = Math.floor(at) + smoothstep(0.55, 0.8, at % 1) + i * 17;
        look.x += noiseAt(held + 40) * 0.42 * bored;
        look.y += noiseAt(held + 90) * 0.12 * bored;
      }
      // And with more than one of them, no two are ever quite still together.
      if (this.minds > 1) {
        look.x += Math.sin(this.time * (0.9 + i * 0.13) + i * 2.1) * 0.1;
        look.y += Math.sin(this.time * (1.2 + i * 0.17) + i * 1.3) * 0.09;
      }
      // Down with the front feet, as they take the weight.
      if (this.beast) look.y += (0.45 - this.gaits.fore) * NOD * clamp01(this.gaitFreq);
      look.applyQuaternion(_bq).normalize();
    }

    for (const node of this.rig.faceBones) {
      const look = looks[node.mind];
      _dir.copy(look);
      // An eye that was built looking off to one side still does.
      if (node.gaze.z < 0.999) {
        _dir.copy(node.gaze).applyQuaternion(_tq.setFromUnitVectors(BODY_Z, look));
      }
      this._aimQuat(node, _dir, _q);
      if (s.aimDir && this.aimBlend > 0.001) {
        this._aimQuat(node, _dir.copy(this.aimAt), _q2);
        _q.slerp(_q2, this.aimBlend);
      }
      _q2.identity();
      _q.slerp(_q2, 1 - clamp01(Animator.gainOf(node)));
      node.room = 80;
      node.target.copy(limitQuat(_q, node.part, 80, node));
    }
  }

  _customs(s, dt) {
    for (const node of this.rig.customBones) if (!node.isBack) this._custom(node, s, dt);
  }

  _custom(node, s, dt) {
    const c = node.part.custom ?? {};
    const axis = this._axisOf(node, c.axis);
    const drive = this._customDrive(c, s);
    const gain = Animator.gainOf(node);

    if ((c.wave ?? 'sine') === 'saw' && !c.bounded) {
      // A continuous turn: the drive scales the SPEED, not the angle, so
      // easing off does not snap the joint back to where it started.
      const rate = c.source === 'roll' ? this._rolling(node, c.axis, axis, s, dt) : drive;
      node.spinPhase = (node.spinPhase ?? c.phase ?? 0)
        + (c.freq ?? 1) * rate * gain * dt;
      _q.setFromAxisAngle(axis, node.spinPhase * TAU + (c.offset ?? 0) * DEG);
      node.target.copy(_q);          // no joint limit: it is a rotation
      return;
    }

    // "Stride" locks the wave to the walk cycle instead of a free clock,
    // which is what a waist has to do: twist in time with the footfalls.
    const base = c.source === 'stride'
      ? this._phaseFor(node) * (c.freq ?? 1) + (c.phase ?? 0)
      : this.time * (c.freq ?? 1) + (c.phase ?? 0);

    /**
     * A second wave, laid over the first.
     *
     * One wave is either slow and wide or quick and small; it cannot be
     * both, so "sways heavily while trembling" was not expressible at
     * all. Zero amplitude costs nothing, which is the default.
     */
    let swing = waveAt(c.wave, base) * (c.amp ?? 20);
    if (c.amp2) {
      const t2 = c.source === 'stride'
        ? this._phaseFor(node) * (c.freq2 ?? 4) + (c.phase ?? 0)
        : this.time * (c.freq2 ?? 4) + (c.phase ?? 0);
      swing += waveAt(c.wave2 ?? 'sine', t2) * c.amp2;
    }

    // The resting angle itself can move with the drive: a waist that
    // leans forward the faster you go, rather than only twisting harder.
    const rest = (c.offset ?? 0) + (c.offsetGain ?? 0) * drive * (c.amp ?? 20);
    const angle = (rest + swing * drive * gain) * DEG;
    _q.setFromAxisAngle(axis, limitAngle(angle, node.part, node.wear));
    if (node.isWaist) {
      // The chest's own business, on top of whatever the builder gave it.
      const c2 = this._chest;
      const share = (DEG * gain) / this.spines.length;
      _euler.set(c2.pitch.x * share, c2.yaw.x * share, -c2.roll.x * share, 'YXZ');
      _tq.copy(node.toBone).multiply(_dq.setFromEuler(_euler)).multiply(node.boneWorldQ);
      limitQuat(_q.premultiply(_tq), node.part, 0, node);
    } else if (node.isBack) {
      _q.multiply(_q2.setFromAxisAngle(node.axisPitch, node.arched * DEG * gain));
      _q.multiply(_q2.setFromAxisAngle(node.axisUp, node.bent * DEG * gain));
      limitQuat(_q, node.part, 0, node);
    } else if (this._drag(node, gain * node.limp, _dq, THROWN.wind)) {
      // And anything that is not a waist is a wing or a tail, and hangs.
      limitQuat(_q.premultiply(_dq), node.part, 0, node);
    }
    node.target.copy(_q);
  }

  /**
   * How fast a wheel goes round, in turns a second.
   *
   * There was a drive that went by speed, and a wheel on it was a wheel in a
   * film: it went forward while the machine backed away, flat out from
   * eighteen metres a second up, and how fast that was had nothing to do with
   * how big it was. This is the floor going past, over the distance round
   * whatever is on the axle, so anything that is as wide as it looks rolls.
   */
  _rolling(node, name, axis, s, dt) {
    if (node.wheelFor !== name) {
      node.wheelFor = name;
      node.axle = axis.clone().applyQuaternion(node.boneWorldQ).normalize();
      node.rim = this._rimOf(node);
      node.turns = 0;
    }
    // On the bench there is a speed and no machine going at it.
    const v = _push.set(0, 0, s.planarSpeed ?? 0);
    if (s.velocity) v.copy(this.localVel).applyAxisAngle(BODY_Y, -this.veer);
    const along = _dir.crossVectors(node.axle, BODY_Y).dot(v) / (TAU * node.rim);
    // Off the floor there is nothing to turn it, and nothing to stop it.
    const down = !s.velocity || (s.grounded ?? 1) > 0.5;
    node.turns = damp(node.turns, along, down ? 0.03 : 1.2, dt);
    return node.turns;
  }

  /** How far from its own axle the furthest thing on a joint is, in metres. */
  _rimOf(node) {
    const { assembly, nodes, root } = this.rig;
    const back = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    let rim = 0;
    const under = [...(node.part.children ?? [])];
    while (under.length) {
      const p = assembly?.get(under.pop());
      if (!p) continue;
      under.push(...(p.children ?? []));
      const at = p.kind === 'block' && nodes.get(p.id);
      if (!at) continue;
      at.group.getWorldPosition(_dir);
      root.worldToLocal(_dir).sub(node.pivot);
      at.group.getWorldQuaternion(_tq).premultiply(back);
      _dir.addScaledVector(node.axle, -_dir.dot(node.axle));
      const out = _dir.length();
      if (out > 1e-3) _dir.multiplyScalar(1 / out); else _dir.crossVectors(node.axle, BODY_Y).normalize();
      rim = Math.max(rim, out + reachAlong(p, _tq, _dir));
    }
    return Math.max(0.15, rim);
  }

  /**
   * How far a part is thrown by what the machine it hangs off is doing.
   *
   * Its end stays behind when the machine is pushed and when it is turned, so
   * this is a turn about whichever axis takes the end that way: one line, for
   * an arm hanging down, a wing sticking up or a tail out behind.
   *
   * @returns {boolean} whether it came to anything
   */
  _drag(node, much, out, wind = 0) {
    if (!node.shaft) return false;
    _dir.copy(this.accel).multiplyScalar(-THROWN.drag)
      .addScaledVector(_step.crossVectors(this.spin, node.shaft), -THROWN.whip);
    // A wing is blown back by its own speed as well, and not steadily.
    if (wind > 0) {
      const gust = 1 + noiseAt(this.time * 11 + node.restPos.x * 7 + node.restPos.y * 13) * 0.5;
      _dir.addScaledVector(this.localVel, -wind * gust);
    }
    _axis.crossVectors(node.shaft, _dir).multiplyScalar(much);
    const a = _axis.length();
    if (!(a > 1e-4)) return false;
    out.setFromAxisAngle(
      _axis.multiplyScalar(1 / a).applyQuaternion(node.toBone), Math.min(a, THROWN.most),
    );
    return true;
  }

  /**
   * A shot going back through the arm that fired it and into the chest.
   *
   * A knock rather than a pose: the springs are given a speed and find their
   * own way back. Something that fires ten times a second gets a tenth of it
   * each time, or it would never come back at all.
   */
  _recoil(s) {
    const k = this.fresh * (1 - this.cut);
    if (!s.fired || k < 0.02) return;
    // All of it in the chest, and what is left over in the hand: an arm
    // thrown five times as far is an arm that has let go.
    const big = KICK[this.activeWeapon] ?? 1;
    const less = Math.sqrt(big);
    let from = 0;
    for (const node of this.rig.armBones) {
      if (!this._bears(node)) continue;
      const deep = (node.chainDepth ?? 0) > 0;
      if (!deep) from = from ? 0 : node.side;
      node.vel.addScaledVector(node.axisStride, -(deep ? 11 : 6) * k * less * this.heft);
    }
    const c = this._chest;
    c.pitch.x -= RECOIL.chest * k * big;
    c.yaw.kick(150 * from * k * less * this.heft);
    this._lean.x.x -= RECOIL.lean * k * less;
    if (big > 2) this.give = Math.max(this.give, RECOIL.give * k * big * (1 - this.air));
  }

  /**
   * The things that HAPPEN, set by their event and decayed on their own.
   *
   * A swap is noticed rather than announced:
   * the weapon system already knows which plate is live, and comparing it to
   * last frame is both cheaper and impossible to forget to call.
   */
  _pulses(s, dt) {
    const decay = Math.pow(0.02, dt);
    // How much of this shot is news, for a gun that is already going.
    this.fresh = s.fired ? 1 - this.firePulse * decay * 0.9 : 0;
    this.firePulse = Math.max(s.fired ? 1 : 0, this.firePulse * decay);
    this.hurtPulse = Math.max(s.hurt ? clamp01(s.hurt) : 0, this.hurtPulse * decay);
    // Zero to one already, and it was being divided by twelve as if it were
    // metres a second: no shoulder and no bone set to it had ever moved.
    this.landPulse = Math.max(this.load, this.landPulse * decay);
    this.aloft = damp(this.aloft, 1 - clamp01(s.grounded ?? 1), 0.07, dt);
    const nowWeapon = s.activeWeapon ?? null;
    if (nowWeapon !== this.activeWeapon) {
      // Not into the first one: that is a machine arriving, holding it.
      if (this.activeWeapon !== null) this.readyT = 0;
      this.swapPulse = 1;
      this.activeWeapon = nowWeapon;
    } else {
      this.swapPulse *= decay;
    }
    // A shot is what it was getting ready for, so a shot ends it.
    this.readyT = s.fired ? 1 : Math.min(1, this.readyT + dt / READY);
    this.ready = smoothstep(0, 0.3, this.readyT) * (1 - smoothstep(0.55, 0.9, this.readyT));
    return this;
  }

  /** Which of the bone's axes a setting names. */
  _axisOf(node, axis) {
    return Animator.axisNamed(node, axis);
  }

  /**
   * Fore and aft, round, up and down, and across. A tail points backward, and
   * for that fore and aft is the same as up and down: there was no way to set
   * one that wagged.
   */
  static axisNamed(node, axis) {
    if (axis === 'y') return node.axisRound;
    if (axis === 'z') return node.axisLift;
    return axis === 's' ? node.axisSide : node.axisStride;
  }

  /**
   * What a custom bone is listening to.
   *
   * The first six are all about MOVING. Nothing here used to be about
   * fighting, which is why a machine looked the same whether it was full of
   * holes and out of ammunition or fresh off the bench.
   */
  /**
   * Weapon bones: the stance a machine takes for the gun in its hands.
   *
   * "Only moves when you switch weapons" read literally is a one-shot
   * gesture, but a gesture that plays and ends says nothing about WHICH
   * weapon you ended up holding. A pose does both: the bone is deployed
   * while its weapon is live and stowed otherwise, so it moves exactly at
   * the switch and then holds — and the machine's silhouette tells you what
   * it is carrying without a glance at the rack.
   *
   * Bound to a weapon TYPE, not to a rack index. An index shifts the moment
   * another plate is fitted, which would silently change what every weapon
   * bone on the machine means; "the arm that raises for the sniper" stays
   * that arm for ever.
   */
  _weapons(s, dt) {
    for (const node of this.rig.weaponBones) {
      const w = node.part.weapon ?? {};
      const live = s.activeWeapon ?? null;
      const want = live !== null && (w.when === 'any' || w.when === live) ? 1 : 0;

      // This is the whole of "only moves when you switch". The target is 0
      // or 1 and nothing else, so between switches it is already there and
      // nothing moves. No state machine, no timers.
      //
      // A machine that spawns holding a rifle starts with the rifle pose,
      // rather than swinging into it in front of everyone.
      if (node.deployT === undefined) {
        node.deployT = want;
        node.deployV = 0;
      }

      /**
       * A spring, not a fade.
       *
       * `overshoot` is how far under-damped it is: at 0 the bone arrives and
       * stops, and the further up it goes the more it carries past its mark
       * and comes back. A fade cannot do that at all — it can only ever
       * approach from one side, which is why a hard-swung arm read as a
       * slow one however the numbers were set.
       */
      const wn = clamp(w.speed ?? 3.2, 0.1, 12);
      const zeta = 1 - clamp(w.overshoot ?? 0, 0, 0.9);
      // A distant machine is posed every third step and hands the animator
      // all three at once. A spring integrated over a step that long comes
      // apart, so it is stepped at a length it can survive.
      const h = Math.min(dt, 1 / 30);
      node.deployV = (node.deployV ?? 0)
        + ((want - node.deployT) * wn * wn - 2 * zeta * wn * (node.deployV ?? 0)) * h;
      node.deployT += node.deployV * h;

      const angle = lerp(w.stowed ?? 0, w.deployed ?? -60, node.deployT)
        * Animator.gainOf(node) * DEG;
      _q.setFromAxisAngle(this._axisOf(node, w.axis), limitAngle(angle, node.part, node.wear));
      node.target.copy(_q);
    }
  }

  /**
   * Bones that copy another bone, as a fraction of its angle.
   *
   * A mechanical linkage: armour that opens as the joint under it bends, a
   * counterweight that swings the other way. Run after everything else,
   * because it reads the angle its partner actually ended up at rather than
   * the one it was asked for — a linkage driven by an intention rather than
   * by a result is not a linkage.
   */
  _links() {
    for (const node of this.rig.joints) {
      const link = node.part.link;
      if (!link?.to) continue;
      const from = this.rig.nodes.get(link.to);
      if (!from?.target) continue;
      // Its partner's swing, signed about the axis that partner turns on.
      // Read off the quaternion rather than remembered, because whichever
      // routine posed that bone is none of this one's business.
      if (!from.axisStride) continue;
      _v.set(from.target.x, from.target.y, from.target.z);
      const axis = Animator.spinAxisOf(from);
      const angle = 2 * Math.atan2(_v.dot(axis), from.target.w);
      _q.setFromAxisAngle(
        node.axisStride, limitAngle(angle * (link.ratio ?? 1), node.part, node.wear),
      );
      node.target.copy(_q);
    }
  }

  /**
   * How hard a joint chases the pose it has been given, this frame.
   *
   * Every joint used to be slerped at one global rate, so a two-tonne arm
   * and a whip aerial arrived at exactly the same speed. A bone can now name
   * its own half-life, and a damping under 1 lets it overshoot and come
   * back — which is most of what makes a light part read as light.
   */
  /**
   * The axis a bone is actually turning about, for reading its angle back.
   *
   * A custom or weapon bone names its own axis; everything else swings on
   * its stride axis. Guessing wrong flips the sign of a linkage, which reads
   * as the linked part moving the opposite way to the joint driving it.
   */
  static spinAxisOf(node) {
    const named = node.part.boneType === 'weapon'
      ? node.part.weapon?.axis
      : node.part.boneType === 'custom' ? node.part.custom?.axis : null;
    return Animator.axisNamed(node, named);
  }

  static followOf(node, dt, base) {
    const f = node.part.follow ?? {};
    if (!f.ease) return base;
    const k = clamp01(1 - Math.pow(0.001, dt / Math.max(0.01, f.ease)));
    // Under-damped: carry a little past, then settle. Never past 1.6, or
    // the joint oscillates instead of arriving.
    return clamp(k * (f.damping >= 1 ? 1 : (2 - f.damping)), 0, 1.6);
  }

  _customDrive(c, s) {
    switch (c.source) {
      case 'stride': return clamp01(this.gaitFreq / 1.6);
      case 'speed': return clamp01((s.planarSpeed ?? 0) / 18);
      case 'thrust': return s.thrust ?? 0;
      case 'jerk': return clamp01((s.jerk ?? 0) / 240);
      case 'aim': return this.aimBlend;
      case 'boost': return clamp01(s.boost ?? 0);
      case 'air': return this.aloft;
      // A wave on it swings as far as the machine is quick. See `_rolling`.
      case 'roll': return clamp01((s.planarSpeed ?? 0) / 18);
      // These four decay on their own, so a bone driven by them fires and
      // settles rather than being held open by a number that stays put.
      case 'landing': return clamp01(this.landPulse);
      case 'recoil': return clamp01(this.firePulse);
      case 'damage': return clamp01(this.hurtPulse);
      // How far GONE it is, not how much is left: a machine should do more
      // as it comes apart, not less.
      case 'hp': return clamp01(1 - (s.hp ?? 1));
      case 'energy': return clamp01(1 - (s.energy ?? 1));
      case 'weapon': return clamp01(this.swapPulse);
      default: return 1;
    }
  }

  /**
   * Run ONLY the custom bones, for the editor: tuning a motion you cannot
   * see until you deploy is tuning blind, but faking a whole walk cycle
   * would move everything else too.
   */
  /**
   * Run the moving bones on the workbench, and nothing else.
   *
   * Two things this has to do that a fight does not. It moves only what the
   * builder is working on, because a machine where every bone is running at
   * once tells you nothing about the one you are tuning; and it takes its
   * drive signals from the panel, because on the bench the machine is
   * standing still — so a bone driven by speed, by boost, by damage or by
   * anything else that only happens in a fight simply did not move, and
   * every slider under it was a guess.
   *
   * @param {number} dt
   * @param {object} [s] forced signals, exactly as a fight would supply them
   * @param {Set<string>|null} [only] part ids to move; null moves them all
   */
  previewBones(dt, s = {}, only = null) {
    this.time += dt;
    const signals = { planarSpeed: 0, thrust: 0, jerk: 0, ...s };
    // The gait clock does not run on the bench, so anything locked to the
    // stride would sit still. The panel drives it directly instead.
    if (s.gaitFreq !== undefined) this.gaitFreq = s.gaitFreq;
    if (s.locked !== undefined) this.aimBlend = clamp01(s.locked);
    this._pulses(signals, dt);
    this._customs(signals, dt);
    this._weapons(signals, dt);
    this._links();

    for (const node of this.rig.joints) {
      if (only && !only.has(node.part.id)) continue;
      if (node.part.boneType !== 'custom' && node.part.boneType !== 'weapon'
        && !node.part.link?.to) continue;
      const base = clamp01(1 - Math.pow(0.0008, dt));
      const pose = node.poseQ ?? (node.poseQ = node.joint.quaternion.clone());
      pose.slerp(node.target, Animator.followOf(node, dt, base));
      node.joint.quaternion.copy(pose);

      // How far it is ACTUALLY going, as opposed to how far it is allowed
      // to. The arc drawn round a joint is the setting, and whether the
      // motion under it ever reaches that arc was not knowable from looking.
      const now = node.joint.quaternion.angleTo(_rest) / DEG;
      node.reach = Math.max(now, (node.reach ?? 0) - dt * 12);
    }
    return this;
  }

  /** @deprecated the bench drives its own signals now. */
  updateCustomsOnly(dt) {
    return this.previewBones(dt);
  }

  /**
   * The turn that points a bone at something, in the joint's own parent
   * frame.
   *
   * Everything above it on the machine has already turned by some amount, and
   * that has to come off first. It was not, so a forearm was asked to turn as
   * far as the upper arm it hangs from and then as far again, and a gun on a
   * machine lying down into its speed pointed at the floor.
   *
   * @param {object} node
   * @param {THREE.Vector3} dir   in the machine's own carriage
   * @param {THREE.Quaternion} out
   * @param {string|null} [only] count only joints of this kind above it, so
   *   that a blade is carried round by the chest rather than held against it
   */
  _aimQuat(node, dir, out, only = null) {
    _aq.identity();
    for (const up of node.over) {
      if (only && up.part.boneType !== only) continue;
      _aq.multiply(up.boneWorldQ).multiply(up.poseQ ?? _rest).multiply(up.toBone);
    }
    _axis.copy(dir).applyQuaternion(_aq.invert()).applyQuaternion(node.toBone);
    if (!(_axis.lengthSq() > 1e-6)) return out.identity();
    return out.setFromUnitVectors(node.points, _axis.normalize());
  }

  // ---------------------------------------------------------- commit

  /**
   * Every joint toward its target, each in its own way.
   *
   * A leg with a floor under it still goes by the plain filter, because how
   * much of a stride that filter eats is something the gait has worked out
   * and allowed for: see `_slewPull`. So does anything whose builder said how
   * it should settle, and anything that just goes round. The rest are on
   * springs.
   */
  _commit(dt) {
    const walk = clamp01(this.gaitFreq / 2.2) * (1 - this.loose);
    const still = clamp01(1 - Math.pow(0.0008, dt));
    const stepping = clamp01(1 - Math.pow(0.0008, dt * this.slew * this.quick));
    for (const node of this.rig.joints) {
      if (node.ankle) continue;
      const { part } = node;
      const type = part.boneType;
      // The slew runs on the animator's OWN copy of the pose, and the joint
      // is then set from it. Anything that adjusts a joint afterwards —
      // foot planting does — would otherwise be slewed from next frame, so
      // its own output would come back to it as if it were the pose. That
      // is a feedback loop with a frame of lag in it, which is a shake.
      const pose = node.poseQ ?? (node.poseQ = node.joint.quaternion.clone());
      const spins = type === 'custom' && part.custom?.wave === 'saw' && !part.custom.bounded;
      if (part.follow?.ease || spins || node.isBack || type === 'weapon' || part.link?.to
        || (type === 'leg' && this.loose < 0.5)) {
        pose.slerp(node.target, Animator.followOf(node, dt, type === 'leg' || node.isBack ? stepping : still));
        node.vel.set(0, 0, 0);
      } else {
        const deep = (type === 'leg' ? node.chainIndex : node.chainDepth) > 0;
        const kind = type === 'leg' ? (deep ? 'shin' : 'leg')
          : type === 'arm' ? (deep ? 'fore' : 'arm')
            : type === 'face' ? 'face' : node.isWaist ? 'waist'
                : part.custom?.amp > 0 ? 'wave' : 'fin';
        let [wn, zeta] = SPRING[kind];
        // A stride comes round two and a half times a second, and an arm
        // loose enough to trail a dash would be a beat behind its own legs.
        if (type === 'arm') wn = lerp(wn, 34, walk);
        if (node.pointing > 0) {
          wn = lerp(wn, SPRING.aim[0], node.pointing);
          zeta = lerp(zeta, SPRING.aim[1], node.pointing);
        }
        if (this.cut > 0.01) {
          if (node.holds?.has('blade')) {
            wn = lerp(wn, SPRING.cut[0], this.cut);
            zeta = lerp(zeta, SPRING.cut[1], this.cut);
          } else if (node.isWaist) wn = lerp(wn, 40, this.cut);
        }
        // One that has been shot answers late and does not get all the way.
        const hurt = clamp01(node.wear ?? 0);
        if (hurt > 0) { wn *= 1 - 0.55 * hurt; zeta += 0.6 * hurt; }
        chase(pose, node.vel, node.target, wn * this.heft, zeta, dt);
        // Carrying past is not carrying past the end of the joint.
        const w = Math.abs(pose.w);
        limitQuat(pose, part, node.room ?? 0, node);
        if (Math.abs(pose.w) - w > 1e-6) node.vel.multiplyScalar(0.25);
      }
      if (node.socket) this._shoulder(node, pose);
      else node.joint.quaternion.copy(pose);
    }
    for (const limb of this.rig.limbs) this._ankle(limb, dt);
  }

  /**
   * The turn that keeps a foot flat however the leg over it is bent.
   *
   * @param {object} limb
   * @param {(node: object) => THREE.Quaternion} read where each joint is
   * @param {number} toe radians to point it down by
   * @param {THREE.Quaternion} out
   */
  _level(limb, read, toe, out) {
    const tip = limb.chain[limb.chain.length - 1];
    _aq.setFromAxisAngle(BODY_Y, -this.yaw).multiply(this.carriage);
    for (const node of limb.backs ?? []) {
      _aq.multiply(node.boneWorldQ).multiply(read(node)).multiply(node.toBone);
    }
    for (const node of limb.chain) {
      if (node === tip) break;
      _aq.multiply(node.boneWorldQ).multiply(read(node)).multiply(node.toBone);
    }
    out.copy(tip.toBone).multiply(_aq.invert())
      .multiply(_tq.setFromAxisAngle(BODY_X, toe)).multiply(tip.boneWorldQ);
    return limitQuat(out, tip.part, 60, tip);
  }

  _ankle(limb, dt) {
    const node = limb.chain[limb.chain.length - 1];
    if (!node.ankle) return;
    const pose = node.poseQ ?? (node.poseQ = node.joint.quaternion.clone());
    // Up onto the toe as the leg goes behind, and the toe up again before it
    // comes down in front.
    const p = this._phaseFor(limb.root, limb.phaseOffset);
    const going = clamp01(this.gaitFreq) * (1 - this.loose);
    const up = this.beast ? aloftAt(p, this.duty) : 0;
    const toe = this.beast ? going * lerp(0.6, 1, this.gallop) * (
      up < 0 ? 30 * smoothstep(0.4, 1, ((p + 0.5) % 1 - 0.5) / this.duty)
        : 30 + 34 * Math.sin(Math.PI * clamp01(up / 0.7)) - 42 * smoothstep(0.45, 0.85, up)
          + 12 * smoothstep(0.85, 1, up)
    ) : going * lerp(0.4, 1, this.running) * (
      38 * smoothstep(0.04, 0.2, p) * (1 - smoothstep(0.28, 0.52, p))
      - 15 * smoothstep(0.52, 0.64, p) * (1 - smoothstep(0.68, 0.76, p)));
    this._level(limb, (n) => n.poseQ ?? _rest, toe * DEG, _q);
    if (this.loose > 0.01) {
      // Nothing to stand on: the toe hangs.
      _q2.setFromAxisAngle(node.axisStride, 30 * DEG);
      // Unless it is standing on it to stop.
      _q.slerp(_q2, Math.max(this.air, this.loose * 0.4
        * (1 - Math.max(this.skid, this.brace, limb.root.side > 0 ? this.glide : 0))));
    }
    _q2.identity().slerp(_q, clamp01(Animator.gainOf(node)));
    chase(pose, node.vel, _q2, 46, 1, dt);
    node.joint.quaternion.copy(pose);
  }

  /** Split one arm's pose between the shoulder it hangs from and itself. */
  _shoulder(node, pose) {
    const { side, socket } = node;
    node.joint.quaternion.copy(_rest).slerp(pose, 1 - SHOULDER.share);

    const armed = node.holds?.has(this.activeWeapon);
    const kick = armed && this.cut < 0.01 ? Math.max(0, this.firePulse - 0.4) / 0.6 : 0;
    const lift = SHOULDER.breath * Math.sin(this.time * 1.7 + (side > 0 ? 0 : 0.5))
      + SHOULDER.shrug * this.rush - SHOULDER.drop * this.landPulse;
    // About the bone's own axes, so it means the same on whichever side of
    // the machine this is, and however the block it is on was turned.
    _q.setFromAxisAngle(node.axisSplay, -side * lift * DEG);
    _sq.setFromAxisAngle(node.axisStride, SHOULDER.kick * kick * DEG);
    _q.multiply(_sq);
    _sq.setFromAxisAngle(node.axisTwist, -side * (node.swing ?? 0) * SHOULDER.lead * (1 - this.air));
    _q.multiply(_sq);
    _sq.copy(_rest).slerp(pose, SHOULDER.share);
    _q.multiply(_sq);

    // Out of the bone's frame and into the shoulder's.
    const root = node.group.quaternion;
    _sq.copy(root).invert();
    socket.group.quaternion.copy(root).multiply(_q).multiply(_sq);
    seatSocket(socket);
  }

  /**
   * Put the feet on what is actually underneath each of them.
   *
   * The body is held up by ONE probe at the middle of the machine, so on a
   * step, a crate or a slope one foot is buried in the concrete and the
   * other is standing on nothing — and a walk cycle, however good, cannot
   * hide a foot that is six inches inside the floor.
   *
   * One joint per limb, the one at the top of it. Bending the whole chain
   * would be a solver; this is a correction, and a correction that moves the
   * hip is the one a real leg makes anyway.
   *
   * Called after the pose is committed and after world transforms are up to
   * date, by whoever knows what the ground is.
   * Costs one world-position read and one small matrix update per limb, and
   * only for machines close enough to matter — so it is off by default and
   * the caller turns it on.
   *
   * @param {(x: number, z: number, fromY: number) => number} surfaceAt
   * @param {number} grounded 0..1 — how much this machine is on the ground
   * @param {number} dt
   */
  plantFeet(surfaceAt, grounded, dt) {
    if (!surfaceAt || grounded <= 0.01 || !this.rig.limbs?.length) return this;

    for (const limb of this.rig.limbs) {
      const tipNode = limb.chain[limb.chain.length - 1];
      if (!limb.root?.joint || !tipNode?.far) continue;

      // Take last frame's correction back off before measuring anything.
      // Measuring through our own output makes this a loop that chases
      // itself with a frame of lag in it, and a leg chasing itself at sixty
      // hertz is a leg shaking.
      for (const node of limb.chain) {
        if (node.poseQ) node.joint.quaternion.copy(node.poseQ);
        node.plantApplied = 0;
      }
      limb.root.joint.updateMatrixWorld(true);

      // Where this leg ends when nobody has interfered with it. The sole, and
      // not the end of the last bone: that is wherever the builder stopped
      // it, and the foot goes on from there.
      const tip = _foot.copy(limb.sole);
      tipNode.joint.localToWorld(tip);
      this._hold(limb, tipNode, tip, surfaceAt, dt);

      const surface = surfaceAt(tip.x, tip.z, limb.root.joint.getWorldPosition(_pivot).y);
      /**
       * Out of the floor only. Never down onto it.
       *
       * Pulling a foot DOWN to whatever is under it sounds like the other
       * half of the same idea, and it is the half that ruins it: half the
       * time a walking leg is in the air ON PURPOSE, and there is no
       * per-foot "this one is taking the weight" to tell the two apart —
       * the machine is either on the ground or it is not. So the correction
       * spent the whole gait dragging the swinging leg back to the floor
       * and the animation spent it lifting the leg again, at sixty hertz.
       *
       * Only lifting a foot out of something it is inside cannot fight the
       * walk, because a foot in the air is already right. And it keeps the
       * thing this is for: feet do not sink into steps any more.
       */
      const delta = clamp(surface - tip.y - PLANT.slack, 0, PLANT.reach);
      // Eased, so stepping onto a crate is a step and not a snap. This is
      // the only thing carried between frames, and it is a GOAL rather than
      // an output — which is what keeps the whole thing steady.
      limb.plantY = damp(limb.plantY ?? 0, delta * grounded, PLANT.ease, dt);
      if (Math.abs(limb.plantY) < 0.004) continue;

      /**
       * Bend the leg until the foot is where it should be.
       *
       * Solved inside this frame rather than across several, because a
       * correction spread over frames is one that reads its own last answer
       * as if it were the pose.
       *
       * Shared down the chain rather than taken all at the hip: a hip alone
       * runs out of travel long before the foot arrives, and swinging one
       * joint twenty-six degrees to move a foot half a metre looks like a
       * leg being dragged rather than a leg being bent.
       */
      const goalY = tip.y + limb.plantY;
      for (let pass = 0; pass < PLANT.passes; pass++) {
        let moved = false;
        for (const node of limb.chain) {
          if (node.ankle) continue;
          tip.copy(limb.sole);
          tipNode.joint.localToWorld(tip);
          const need = goalY - tip.y;
          if (Math.abs(need) < 0.003) break;

          const pivot = node.joint.getWorldPosition(_pivot);
          // The axis about which turning this joint lifts the foot most:
          // across the line from the joint to the foot, level with the
          // world. Worked out rather than assumed, because "which way is up
          // for this bone" depends on how the machine was built.
          const arm = _armv.copy(tip).sub(pivot);
          const axis = _paxis.crossVectors(arm, WORLD_UP);
          if (axis.lengthSq() < 1e-6) continue;
          axis.normalize();
          // How far the foot rises per radian about that axis.
          const rate = _rate.crossVectors(axis, arm).y;
          if (Math.abs(rate) < 0.05) continue;

          // A share, not the lot: the joints below this one take the rest,
          // and the clamp is on each joint's TOTAL so a limit stays a limit
          // however many passes it takes to reach it.
          const was = node.plantApplied ?? 0;
          const step = clamp(was + (need / rate) * PLANT.share, -PLANT.maxAngle, PLANT.maxAngle)
            - was;
          if (Math.abs(step) < 1e-5) continue;
          node.plantApplied = was + step;

          // Applied in the joint's parent frame, so it composes with the
          // pose rather than replacing it.
          node.joint.parent.getWorldQuaternion(_pq);
          _paxis.applyQuaternion(_pq.invert());
          _q.setFromAxisAngle(_paxis, step);
          node.joint.quaternion.premultiply(_q);
          node.joint.updateMatrixWorld(true);
          moved = true;
        }
        if (!moved) break;
      }
    }
    return this;
  }

  /**
   * Keep a foot that is down where it came down. See HOLD.
   *
   * @param {THREE.Vector3} tip where the pose has the sole; written over with
   *   where it ends up
   */
  _hold(limb, tipNode, tip, surfaceAt, dt) {
    const slip = limb.slip ??= new THREE.Vector3();
    const spot = limb.spot ??= new THREE.Vector3();
    const turns = this.turning > HOLD.from;
    if (!turns && slip.lengthSq() < 1e-6) { limb.held = false; return; }
    const near = tip.y - surfaceAt(tip.x, tip.z, limb.root.joint.getWorldPosition(_pivot).y);
    const down = near < HOLD.touch;
    if (turns && down) {
      // From where it is being seen, which is not where the pose has it.
      if (!limb.held) spot.copy(tip).add(slip);
      limb.held = true;
      slip.copy(spot).sub(tip).setY(0);
      const most = HOLD.reach * this.legReach;
      if (slip.lengthSq() > most * most) {
        slip.setLength(most);
        spot.copy(tip).add(slip);
      }
    } else {
      limb.held = false;
      slip.multiplyScalar(2 ** (-dt / (down ? HOLD.rests : HOLD.lets)));
      if (slip.lengthSq() < 1e-6) slip.set(0, 0, 0);
    }
    if (slip.lengthSq() < 1e-6) return;

    // The hip goes any way it likes, and a knee only the way it bends.
    _goal.copy(tip).add(slip);
    for (let pass = 0; pass < HOLD.passes; pass++) {
      for (const node of limb.chain) {
        if (node.ankle) continue;
        _step.copy(_goal).sub(tip);
        if (_step.lengthSq() < 1e-6) return;
        const arm = _armv.copy(tip).sub(node.joint.getWorldPosition(_pivot));
        let by;
        if (node === limb.root) {
          _paxis.crossVectors(arm, _step);
          const l = _paxis.length();
          if (l < 1e-6) continue;
          _paxis.divideScalar(l);
          by = l / Math.max(0.04, arm.lengthSq());
        } else {
          node.joint.getWorldQuaternion(_pq);
          _paxis.copy(node.axisStride).applyQuaternion(_pq);
          _rate.crossVectors(_paxis, arm);
          by = _rate.dot(_step) / Math.max(0.04, _rate.lengthSq());
        }
        node.joint.parent.getWorldQuaternion(_pq);
        _q.setFromAxisAngle(_paxis.applyQuaternion(_pq.invert()), clamp(by, -0.3, 0.3));
        node.joint.quaternion.premultiply(_q);
        node.joint.updateMatrixWorld(true);
        tipNode.joint.localToWorld(tip.copy(limb.sole));
      }
    }
  }

  /**
   * Visual-only body offset: where the machine hangs, how it leans, and its
   * hips going with its legs.
   *
   * The one place it is put on. The fight, the title and the workbench each
   * used to do it for themselves, out of the parts, and none of the three
   * included the turn of the hips: it was only ever seen by its own test.
   */
  applyBodyCarriage(object) {
    object.position.y += this.bodyBob;
    object.position.add(this.heave);
    object.quaternion.multiply(this.carriage);
  }

  /** Upright and still, without touching a joint. For the workbench. */
  stand() {
    this.bodyBob = 0;
    this.bodyLean.set(0, 0);
    this.bodyTwist = 0;
    for (const k in this._lean) this._lean[k].set(0);
    for (const k in this._chest) this._chest[k].set(0);
    this.carriage.identity();
    this.heave.set(0, 0, 0);
    this.footing = 0;
    return this;
  }
}
