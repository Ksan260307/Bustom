import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep } from '../zmf/math.js';
import { seatSocket } from '../core/Rig.js';
import { chase, Sprung } from './Spring.js';
import { blankPose, cutAngle, cutAt, mixPoses } from './Poses.js';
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
const WORLD_UP = new THREE.Vector3(0, 1, 0);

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
// Scratch for reading an angle's direction back off a quaternion.
const _lv = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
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
  lean: 0.027, leanMost: 0.66, roll: 0.026, rollMost: 0.4,
  /** How the climb tips it back again. */
  climb: 0.011,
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
 */
const CARRIED = { under: 0.72, least: 0.3 };
/** How much of a lean a machine on more than two legs keeps. */
const LEVEL = 0.05;
/** Where in the cycle a foot lands, for anything that wants to hear it. */
export const FOOTFALL = STEP.down;

/**
 * Hold a posed joint inside the travel its bone allows.
 *
 * `floorDeg` is a minimum the caller insists on — an aiming arm needs room
 * whatever the bone was set to. Which of the two limits applies is decided
 * by which way the joint has actually turned, so a knee can bend 130 forward
 * and 4 back; with `limitBack` unset both directions are the same number and
 * this behaves exactly as one cone always did.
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
    maxDeg = axis && _lv.set(q.x, q.y, q.z).dot(axis) * q.w < 0 ? back : fwd;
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
      forward: 0, back: 0, side: 0, rise: 0, fall: 0, brake: 0, strike: 0, skate: 0,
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
    this.yaw = 0;
    this.heave = new THREE.Vector3();
    /** Once round, in the cut that goes once round. Radians. */
    this.cutSpin = 0;
    /** How far the lowest foot is off the floor its pose was drawn on. */
    this.footing = 0;
    this.running = 0;
    this._wasLoad = 0;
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
    for (const limb of this.rig.limbs ?? []) limb.plantY = 0;
    this.hopCharge = 0;
    this.bodyBob = 0;
    this.bodyLean.set(0, 0);
    this.slide = 0;
    this.brace = 0;
    this.glide = 0;
    this._carriedT = 0;
    this.slideDir = 1;
    this.aimBlend = 0;
    this.firePulse = 0;
    this.landPulse = 0;
    this.hurtPulse = 0;
    this.swapPulse = 0;
    this.rush = 0;
    this.cutT = 0;
    this.cut = 0;
    this.bodyTwist = 0;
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
      /** Twist along the shaft. */
      node.axisTwist = new THREE.Vector3(0, 1, 0);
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
  }

  /**
   * What is above the hips: which joints are a waist, what each arm and head
   * has over it, and which part of a head is its face.
   */
  _bindUpper() {
    const { rig } = this;
    const under = (part, want) => {
      const stack = [...(part.children ?? [])];
      while (stack.length) {
        const p = rig.assembly?.get(stack.pop());
        if (!p) continue;
        if (p.kind === 'bone' && want.includes(p.boneType)) return true;
        stack.push(...(p.children ?? []));
      }
      return false;
    };
    // A waist carries arms or a head and no legs. It does not have to have
    // been called one, so a machine somebody built last year has one too.
    this.spines = (rig.customBones ?? []).filter((n) => {
      const c = n.part.custom ?? {};
      if (c.wave === 'saw' && !c.bounded) return false;
      return under(n.part, ['arm', 'face']) && !under(n.part, ['leg']);
    });
    for (const n of this.spines) n.isWaist = true;
    this.strideWaist = this.spines.some((n) => n.part.custom?.source === 'stride');

    for (const node of rig.joints) {
      node.over = [];
      let cur = node.part.parent ? rig.assembly?.get(node.part.parent) : null;
      while (cur) {
        const up = cur.kind === 'bone' ? rig.nodes.get(cur.id) : null;
        if (up?.joint) node.over.unshift(up);
        cur = cur.parent ? rig.assembly.get(cur.parent) : null;
      }
      node.points = UP;
      if (node.part.boneType === 'arm') node.hasFore = under(node.part, ['arm']);
      if (node.part.boneType === 'face') {
        // An eye on a stalk points down its stalk. A head on a neck does not:
        // aimed the same way it put the top of its skull at whatever it was
        // looking at, and every machine with a neck bowed to its target.
        node.gaze = node.shaft.z > 0.6 ? node.shaft.clone() : BODY_Z.clone();
        node.points = node.gaze.clone().applyQuaternion(node.toBone).normalize();
      }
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
   * By which SIDE a leg is on, and only then by which was fitted first. It
   * went by the order they were fitted in, while the hips, the chest and the
   * arms all go by side, so which foot a hand came forward with was up to
   * whoever built the machine.
   */
  _assignPhases() {
    const limbs = this.rig.limbs;
    const rows = Math.max(1, Math.ceil(limbs.length / 2));
    const seen = [0, 0];
    for (const limb of limbs) {
      const right = limb.root.side > 0 ? 1 : 0;
      // left/right alternation on top of a front-to-back sweep
      const row = seen[right]++;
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
    // Set by the event, decayed here. Landing arrives as a speed, so it is
    // scaled against what counts as a hard one rather than used raw.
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
    const reach = lerp(this.stepMax, this.sideStepMax, across);
    // The stride opens over the same FRACTION of its own range whichever
    // way it is pointed. Without this a machine going sideways ran out of
    // step almost at once and made up the difference in cadence — which is
    // the skitter again, wearing a different hat.
    const openAt = Math.max(2, (s.walkCap ?? 8) * RUN.openAt)
      * (reach / Math.max(0.01, this.stepMax));
    const step = reach * Math.max(RUN.minStep, clamp01(s.planarSpeed / openAt));
    // A hop is not a stride: a machine on one leg covers ground by leaving
    // it, so there is no foot down to keep up with the floor and nothing
    // here to solve. Those keep the old rate, which was only ever wrong for
    // gaits that put a foot down and pushed.
    const striding = gait === 'walk' || gait === 'multileg';
    const strideLen = striding
      ? Math.max(0.2, legs * step)
      : lerp(2.4, 1.0, clamp01((legs - 1) / 4)) * (0.7 + this.stats.extent * 0.35);
    const moving = clamp01(s.planarSpeed / 0.8);
    const targetFreq = gait === 'multileg'
      // Multi-leg machines scuttle: a high floor frequency even at a crawl,
      // otherwise four small legs just look like they are vibrating.
      ? (1.6 + clamp(s.planarSpeed / strideLen, 0, 6) * 1.6) * moving
      // Capped, because past this the joint slew eats the swing faster than
      // the extra rate adds to it — see RUN.cadence. Over the cap the legs
      // stop keeping up, which is what the forward skate is for. A hop keeps
      // the ceiling it always had, having no swing to lose.
      : clamp(s.planarSpeed / strideLen, 0, striding ? RUN.cadence * this.quick : 4.2);
    // Hovering machines have no stride: the clock stops, which also settles
    // the arms into their idle float and stills a stride-driven waist.
    this.gaitFreq = damp(this.gaitFreq, floating ? 0 : targetFreq * s.grounded, 0.12, dt);
    this.gaitPhase = (this.gaitPhase + this.gaitFreq * dt) % 1;
    // Out of leg and out of cadence, there is still being in the air for
    // more of it: the foot comes down later, goes through faster, and the
    // floor it does not touch goes past underneath.
    this.duty = 0.25 / clamp(this._perStep(s) / Math.max(0.1, this.stepMax), 1, RUN.flight);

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
      ? 0.02 + 0.015 * this.legReach : 0.05 * this.legReach * this.running;
    const apart = Math.sin(this.gaitPhase * TAU) ** 2;
    const bounce = striding && !floating
      ? spring * clamp01(this.gaitFreq * 0.8) * s.grounded * apart * (1 - this.loose)
      : 0;

    // `_q` holds the inverse of the body's orientation from here on: the
    // flinch below reads its push direction out of the same one.
    const localVel = this.localVel.copy(s.velocity).applyQuaternion(_q.copy(s.bodyQ).invert());
    // Lean INTO the run. A machine that stays bolt upright while sprinting is
    // the other half of looking rigid: the legs move and the body does not.
    const air = this.air = floating ? 1 : clamp01(1 - s.grounded);
    const pitchMost = lerp(0.28, FLIGHT.leanMost, air);
    const rollMost = lerp(0.20, FLIGHT.rollMost, air);
    let pitch = clamp(localVel.z * lerp(0.019, FLIGHT.lean, air), -pitchMost * 0.7, pitchMost)
      - clamp(localVel.y * FLIGHT.climb, -0.16, 0.16) * air;
    let roll = clamp(-localVel.x * lerp(0.014, FLIGHT.roll, air), -rollMost, rollMost);
    this.rush = damp(
      this.rush, air * clamp01((s.planarSpeed - 7) / Math.max(6, (s.dashSpeed ?? 30) * 0.62)), 0.07, dt,
    );
    this._feel(s, dt);
    // Into a push. And over into a turn: a machine that changes direction
    // standing up straight has been picked up and put down. Only the push:
    // a dash is over in a fifth of a second and the air takes it back over
    // the next one, and answering both had every dash rock the machine
    // forward and then back again. Pulling up has a pose of its own.
    pitch += this.push.z * lerp(0.05, 0.14, air);
    roll -= this.push.x * lerp(0.03, 0.1, air);
    roll -= clamp(this.spin.y * 0.035, -0.14, 0.14) * clamp01(s.planarSpeed / 12);
    // Standing on all of its legs, a machine with more than two cannot tip
    // without picking half of them up: at seven degrees a LEVIATHAN had its
    // front feet down and its back ones half a metre off the floor. It goes
    // along level, the way anything on six legs does.
    if (gait === 'multileg' && !floating) {
      const level = lerp(LEVEL, 1, Math.max(air, this.loose));
      pitch *= level;
      roll *= level;
    }
    this._cutting(s, dt);
    if (s.jolt?.lengthSq() > 1e-6) this._jolted(s);
    let drop = 0;
    // ---- flinch: rocked away from the blow, and snappier than a lean.
    // Folded into the same carriage rather than posed separately, so it
    // reads as the machine's own weight moving. The half-life drops with
    // it: a flinch that eases in over a fifth of a second is not a flinch,
    // it is a machine changing its mind.
    const shock = clamp01(s.stagger ?? 0);
    const load = clamp01(s.landing ?? 0);
    // Skating sideways, the feet are held back and the top carries on: the
    // machine tips the way it is being taken, further than a strafe ever
    // does. Same sign as the strafe lean, just more of it.
    if (this.slide > 1e-3) roll -= SLIDE.lean * this.slide * this.slideDir;
    // Giving ground, it leans the other way: toward what it is backing away
    // from, which is also where it is still shooting.
    if (this.brace > 1e-3) pitch += RETREAT.lean * this.brace;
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
    // Sprung, so a machine that stops does not stop all at once.
    this.bodyLean.set(lean.x.to(pitch, quick, damped, dt), lean.y.to(roll, quick, damped, dt));
    this._carry(s, dt);

    // ---- travel direction
    // Rotated toward the target rather than lerped: a straight reversal would
    // otherwise interpolate through the origin, collapse, and snap back to
    // forward — so walking backwards would never reverse the stride at all.
    const planar = Math.hypot(localVel.x, localVel.z);
    if (planar > 0.4) _t2.set(localVel.x / planar, localVel.z / planar);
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
    const walk = Math.min(s.walkCap ?? 0, this.sideCap);
    // Fully skating at twice what it can step, or at the dash, whichever
    // comes first. Stretching the hand-over all the way to the dash speed
    // left the machine part-walking at speeds its legs had already given up
    // on, and the walking part is the part that skids.
    const full = Math.min(dash, walk * 2);
    const sideways = full > walk + 1
      ? clamp01((Math.abs(localVel.x) - walk) / (full - walk))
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
    const most = Math.min(this.runCap, s.dashSpeed ? s.dashSpeed * 0.88 : Infinity);
    const over = clamp01((localVel.z - most) / Math.max(1, most * RUN.overrun));
    if (Math.max(sideways, over) * s.grounded > 0.5) this._carriedT = CARRIED.least;
    else if (this._carriedT > 0) {
      const slow = planar < (s.walkCap ?? 8) * CARRIED.under;
      this._carriedT = slow ? this._carriedT - dt : Math.max(this._carriedT - dt, 1e-3);
    }
    const carried = this._carriedT > 0 && planar > 1 ? 1 / planar : 0;
    const along = (v) => smoothstep(0.35, 0.8, v * carried);
    const want = Math.max(sideways, along(Math.abs(localVel.x))) * s.grounded;
    this.slide = damp(
      this.slide, want,
      want > this.slide ? SLIDE.riseHalfLife : SLIDE.fallHalfLife, dt,
    );
    // Which way the legs plant: into the direction of travel. Only the
    // skate asks, and the skate always has a side.
    this.slideDir = Math.abs(localVel.x) > 0.05
      ? Math.sign(localVel.x)
      : (this.slideDir || 1);

    // And the retreat, on its own channel. No direction to it: backwards is
    // backwards, which is the whole reason it could not share the skate.
    const braceWant = Math.max(backing, along(-localVel.z)) * s.grounded;
    this.brace = damp(
      this.brace, braceWant,
      braceWant > this.brace ? RETREAT.riseHalfLife : RETREAT.fallHalfLife, dt,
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
    const glideWant = Math.max(over, along(localVel.z)) * s.grounded;
    this.glide = damp(
      this.glide, glideWant,
      glideWant > this.glide ? RUN.riseHalfLife : RUN.fallHalfLife, dt,
    );

    this._sway(dt);
    this._flow(s, dt);

    // ---- limbs
    if (floating) {
      this._floatLegs(s, dt);
    } else {
      switch (gait) {
        case 'hop': this._hop(s, dt); break;
        case 'walk': this._walk(s, dt); break;
        case 'multileg': this._multileg(s, dt); break;
        default: this._hover(s, dt); break;
      }
      // A walker off its feet is not walking, and it is not sitting down
      // either. It hangs the way anything else in the air does.
      if (striding && air > 0.01) this._floatLegs(s, dt, air);
    }

    this._brace(s);
    this._trunk(s, dt);
    this._arms(s, dt);
    this._faces(s, dt);
    this._customs(s, dt);
    this._weapons(s, dt);
    // Last, because a linked bone copies whatever its partner ended up at.
    this._links();
    this._recoil(s);
    this._commit(dt);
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
    this.footing = floating || s.grounded <= 0.01 ? 0 : this._lowestFoot();
    const down = this.footing * s.grounded;
    const going = striding ? clamp01(this.gaitFreq * 2) * (1 - this.loose) : 0;
    if (load > this._wasLoad + 0.2) sink.kick(-3.2 * load * Math.sqrt(this.legReach));
    this._wasLoad = load;
    sink.to(-(down * (1 - going) + drop), 24 * this.heft, 0.66, dt);
    sink.within(-this.legReach * 0.6, this.legReach * 0.15);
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
    const full = Math.max(7, (s.dashSpeed ?? 30) * 0.5);
    const v = Math.hypot(x, y, z);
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
      forward: at(z, 4, full), back: at(-z, 3, full * 0.7), side: at(Math.abs(x), 3, full * 0.7),
      rise: at(y, 3, 12), fall: at(-y, 4, 15), brake: slowing * at(v, 5, 9),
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
      const to = want[k] * air * smoothstep(0.45, 0.95, want[k] * (1 + 0.3 * flow[k]) / top);
      flow[k] = damp(flow[k], to, to > flow[k] ? 0.03 : 0.05, dt);
    }
    flow.strike = this.cut * lerp(0.55, 0.9, air);
    // On the ground and carried, whichever of the ways that is.
    flow.skate = Math.max(this.glide, this.slide * 0.7) * (1 - air);
    if (Math.abs(x) > 1.5) this.sideWay = Math.sign(x);
    mixPoses(this.pose, flow, this.sideWay);
    this.loose = clamp01(Math.max(air, this.slide, this.glide, this.brace));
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
    // The hips go with the legs, and the chest goes the other way. On two:
    // on six there is no leg for them to go with, and turning them swept
    // feet five metres out sideways across the floor.
    const hips = -Math.sin(this.gaitPhase * TAU) * BALL.waist
      * clamp01(this.gaitFreq / 2.2) * (1 - this.loose) * (this.rig.limbs.length > 2 ? 0 : 1);
    // No waist to give it to: some of what the chest is doing goes here.
    const c = this._chest;
    const share = this.spines.length ? 0 : 0.4 * DEG;
    this.yaw = this.bodyTwist + hips + this.cutSpin + c.yaw.x * share;
    _euler.set(
      this.bodyLean.x + c.pitch.x * share + Math.sin(t * 0.97 + 2) * 0.018 * still,
      this.yaw,
      this.bodyLean.y - c.roll.x * share + Math.sin(t * 0.71) * 0.028 * still,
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
      const { chain } = limb;
      if (!limb.soleAt || !chain[0].pivot) return 0;
      _bq.identity();
      _foot.copy(chain[0].pivot);
      for (let i = 0; i < chain.length; i++) {
        const node = chain[i];
        _bq.multiply(node.boneWorldQ).multiply(node.poseQ ?? _rest).multiply(node.toBone);
        _step.subVectors(chain[i + 1]?.pivot ?? limb.soleAt, node.pivot).applyQuaternion(_bq);
        _foot.add(_step);
      }
      low = Math.min(low, _foot.applyQuaternion(this.carriage).y - limb.soleAt.y);
    }
    return Number.isFinite(low) ? low : 0;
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
  _brace(s) {
    const load = clamp01(s.landing ?? 0);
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
    this.bodyTwist = this._lean.twist.to(
      this.cutYaw * DEG * (this.spines.length ? 0.35 : 0.8), 22, 0.75, dt,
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
    const compressTarget = s.grounded > 0.5 ? 0.85 : -0.25 * smoothstep(0.35, 0, s.airborne);
    this.hopCharge = damp(this.hopCharge, compressTarget, s.grounded > 0.5 ? 0.07 : 0.11, dt);

    const sway = Math.sin(this.time * 3.1) * 0.06 * airborne;
    const dir = clamp(_v.copy(s.velocity).setY(0).length() * 0.03, 0, 0.35);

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
    if (!limbs?.length || !this.rig.root?.updateMatrixWorld) return this;
    // Only gaits that put a foot down and push have a stride to measure.
    if (this.stats.gait !== 'walk' && this.stats.gait !== 'multileg') return this;

    // Half a stride: far enough to measure, near enough that the joint stops
    // and the sine between here and full swing stay out of it.
    const legs = Math.max(1, limbs.length);
    const test = this.stepMax * 0.5;
    const probe = { planarSpeed: 1, grounded: 1, walkCap: 8 };
    // Driven by the machine's OWN gait. A four-legger measured through the
    // two-legged pose would be calibrated against a walk it never runs.
    const pose = this.stats.gait === 'multileg'
      ? (a, b) => this._multileg(a, b)
      : (a, b) => this._walk(a, b);
    const swept = limbs.flatMap((l) => l.chain);
    const held = swept.map((n) => n.joint.quaternion.clone());
    const wasFreq = this.gaitFreq;
    this.duty = 0.25;
    const wasPhase = this.gaitPhase;
    this.gaitFreq = probe.planarSpeed / (test * 2);

    // Back to the geometric guess first. A leftover measurement from a
    // previous build would make the swing being driven disagree with the
    // swing being solved for, and the answer would chase its own tail.
    for (const limb of limbs) limb.lever = limb.reach ?? 1;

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
    this.stepMax = 2 * this.legLever * SIN_SWING;
    this.runCap = this.stepMax * legs * RUN.cadence * this.quick * RUN.flight;

    swept.forEach((n, i) => {
      n.joint.quaternion.copy(held[i]);
      n.poseQ?.copy(held[i]);
    });
    this.rig.root.updateMatrixWorld(true);
    this.gaitFreq = wasFreq;
    this.gaitPhase = wasPhase;
    return this;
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
    const slew = clamp01(1 - Math.pow(0.0008, dt * LEG_SLEW * this.quick));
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
    return Math.asin(clamp(perStep * this.duty * 4 / (2 * lever), 0, SIN_SWING));
  }

  _walk(s, dt) {
    const perStep = this._perStep(s);
    const pull = this._slewPull(dt);
    // The knee follows how open the stride is, not how fast it is running:
    // a long slow step bends as much as a long quick one.
    const openness = clamp01(perStep / Math.max(0.01, this.stepMax));
    const kneeAmp = lerp(24, 84, openness) * DEG;
    const idle = 1 - clamp01(this.gaitFreq * 2.2);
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
    const { glide } = this;
    const planted = Math.max(plant, glide);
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
            + idle * (lead ? 12 + 10 * guard : -(5 + 7 * guard)) * DEG) * fold;
        } else if (i === 1) {
          bend = (lift * kneeAmp * pull + this.running * 7 * DEG + load
            + idle * (lead ? 24 + 20 * guard : 13 + 7 * guard) * DEG) * mirror * fold;
        } else {
          swing = -stride * amp * 0.35 * pull * mirror;
          bend = -lift * kneeAmp * 0.4 * pull * mirror * fold;
        }
        const g = walking * Animator.gainOf(node);
        _q.setFromAxisAngle(this._strideAxis(node), swing * g);
        _q.multiply(_q2.setFromAxisAngle(node.axisStride, bend * g));
        if (i === 0) {
          const out = idle * (2 + 5 * guard) + across * STEP.across;
          _q.multiply(_q2.setFromAxisAngle(node.axisSplay, -node.side * out * DEG * g));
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
            SLIDE.tilt * DEG * skate * this.slideDir * taper * Animator.gainOf(node),
          );
          // And down onto the leading knee, with the other leg strung out.
          const near = node.side === this.slideDir;
          _q2.setFromAxisAngle(
            node.axisStride,
            skate * (i === 0 ? (near ? -24 : 4) : (near ? 52 : 14)) * DEG * fold * Animator.gainOf(node),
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
        if (glide > 1e-3) this._hang(limb, node, i, glide);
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
          const reach = i === 1 ? RETREAT.knee : -RETREAT.plant * ahead;
          _q.setFromAxisAngle(
            node.axisStride,
            reach * DEG * plant * taper * mirror * Animator.gainOf(node),
          );
          node.target.multiply(_q);
          limitQuat(node.target, node.part, 0, node);
        }
      });
    }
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
    const carried = Math.max(this.glide, this.slide);

    for (const limb of this.rig.limbs) {
      const strideAmp = this._swingFor(limb, perStep) * pull;
      const p = this._phaseFor(limb.root, limb.phaseOffset);
      const stride = Animator.strideAt(p, this.duty);
      // Swing occupies the first half of the cycle; stance drags along the floor.
      const swing = Animator.liftAt(p, this.duty) * (1 - idle);
      const mirror = limb.root.part.invert ? -1 : 1;
      const splay = 22 * DEG * -limb.root.side;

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
          _q2.setFromAxisAngle(this._strideAxis(node), (i === 0 ? 40 + wave : 14) * mirror * DEG * g);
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
    const g = Animator.gainOf(node);
    const follow = 0.68 ** i;
    // The two legs breathe out of phase, so the pair never reads as one
    // rigid fork.
    const idle = Math.sin(this.time * 0.9 + (side > 0 ? 0 : Math.PI) - i * 0.6) * 3 * this.calm;
    let pitch;
    if (i === 0) pitch = pose.hip[k] * (limb.fold > 0 ? 1 : -0.5) - sway.y * 18 + idle;
    else {
      pitch = (pose.knee[k] * (i === 1 ? 1 : 0.4) + Math.hypot(sway.x, sway.y) * 9) * limb.fold
        - sway.y * 16 * follow + idle * 1.4;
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
    const up = Math.max(this.air, flow.skate, this.slide * 0.8);
    const g = clamp01(this.gaitFreq / 2.2) * (1 - this.loose);
    const beat = this.gaitPhase * TAU;
    const idle = (1 - clamp01(this.gaitFreq * 2.2)) * (1 - up);
    const guard = this.aimBlend;

    let pitch = pose.pitch * up + Math.sin(this.time * 1.7) * 1.2;
    let yaw = pose.yaw * up * (1 - guard * 0.7) + idle * (6 + 6 * guard);
    let roll = pose.roll * up * this.sideWay;
    // Running: against the hips, and down onto each foot as it lands.
    if (!this.strideWaist) yaw += Math.sin(beat) * 15 * g;
    pitch += (5 * this.running - Math.cos(beat * 2) * 2.4) * g;
    roll += Math.sin(beat) * 3 * g;
    // The side with the gun in it goes forward.
    yaw -= this._gunSide() * 17 * guard * (1 - this.cut);
    // Late to a push, early to a turn. Not by much: this is the other way to
    // whatever the hips are doing, and every degree of it is a bend in the
    // middle of a machine that ought to be one line.
    pitch -= this.push.z * 9;
    roll += this.push.x * 6;
    yaw += clamp(this.spin.y * 2, -8, 8);
    pitch += clamp01(s.landing ?? 0) * 22;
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
    const drive = clamp01(this.gaitFreq / 2.6) * (1 - this.loose);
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
    const fold = lerp(16, 74, drive);
    const idle = 1 - clamp01(this.gaitFreq * 2.2);
    const { pose, loose } = this;
    const up = Math.max(loose, this.cut * 0.9);
    const guard = this.aimBlend;
    // Only the hand with the gun in it. The other one was pointing as well,
    // so a machine with a rifle in one hand and a blade in the other held
    // both of them out in front of it like a sleepwalker.
    const armed = this.rig.armBones.some((n) => this._bears(n));

    for (const node of this.rig.armBones) {
      // Forward with the OTHER side's foot. It was the same one: on all five
      // of the machines that ship walking on two legs with two arms, a hand
      // and the foot below it went forward together.
      const phaseSide = node.side >= 0 ? 0.5 : 0;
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
      let out = depth === 0 ? 5 + idle * 5 : 0;
      // With something to fight and nothing in this hand to fight it with,
      // the arm still comes up. A blade is carried back and ready instead.
      if (depth === 0) {
        pitch += guard * (blade ? 24 : -16) * (1 - drive * 0.6);
        out += guard * (blade ? 22 : 8);
      } else if (!blade) pitch -= guard * 26;

      // Off them, or being carried.
      pitch = lerp(pitch, depth === 0 ? pose.arm[k] : -pose.elbow[k] / depth, up) + breath;
      out = lerp(out, depth === 0 ? pose.armOut[k] : 0, up);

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
      node.pointing = points ? guard : 0;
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
        _q.slerp(_q2, guard);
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
    // Ahead, by default, and part of the way round toward where it is going.
    const look = _push.set(0, 0, 1);
    if (speed > 1.1) look.addScaledVector(travel, 0.8 / speed);
    // Nothing doing: it looks about, now and then, and holds each look.
    const bored = (1 - clamp01(speed / 3)) * (1 - this.aimBlend);
    if (bored > 0.01) {
      const at = this.time * 0.42;
      const held = Math.floor(at) + smoothstep(0.55, 0.8, at % 1);
      look.x += noiseAt(held + 40) * 0.42 * bored;
      look.y += noiseAt(held + 90) * 0.12 * bored;
    }
    look.applyQuaternion(_bq.copy(this.carriage).invert()).normalize();

    for (const node of this.rig.faceBones) {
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
    for (const node of this.rig.customBones) {
      const c = node.part.custom ?? {};
      const axis = this._axisOf(node, c.axis);
      const drive = this._customDrive(c, s);
      const gain = Animator.gainOf(node);

      if ((c.wave ?? 'sine') === 'saw' && !c.bounded) {
        // A continuous turn: the drive scales the SPEED, not the angle, so
        // easing off does not snap the joint back to where it started.
        node.spinPhase = (node.spinPhase ?? c.phase ?? 0)
          + (c.freq ?? 1) * drive * gain * dt;
        _q.setFromAxisAngle(axis, node.spinPhase * TAU + (c.offset ?? 0) * DEG);
        node.target.copy(_q);          // no joint limit: it is a rotation
        continue;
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
      } else if (this._drag(node, gain, _dq, THROWN.wind)) {
        // And anything that is not a waist is a wing or a tail, and hangs.
        limitQuat(_q.premultiply(_dq), node.part, 0, node);
      }
      node.target.copy(_q);
    }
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
    let from = 0;
    for (const node of this.rig.armBones) {
      if (!this._bears(node)) continue;
      const deep = (node.chainDepth ?? 0) > 0;
      if (!deep) from = from ? 0 : node.side;
      node.vel.addScaledVector(node.axisStride, -(deep ? 11 : 6) * k * this.heft);
    }
    const c = this._chest;
    c.pitch.kick(-95 * k * this.heft);
    c.yaw.kick(150 * from * k * this.heft);
    this._lean.x.kick(-0.75 * k * this.heft);
  }

  /**
   * The things that HAPPEN, set by their event and decayed on their own.
   *
   * Landing arrives as a speed, so it is scaled against what counts as a
   * hard one rather than used raw. A swap is noticed rather than announced:
   * the weapon system already knows which plate is live, and comparing it to
   * last frame is both cheaper and impossible to forget to call.
   */
  _pulses(s, dt) {
    const decay = Math.pow(0.02, dt);
    // How much of this shot is news, for a gun that is already going.
    this.fresh = s.fired ? 1 - this.firePulse * decay * 0.9 : 0;
    this.firePulse = Math.max(s.fired ? 1 : 0, this.firePulse * decay);
    this.hurtPulse = Math.max(s.hurt ? clamp01(s.hurt) : 0, this.hurtPulse * decay);
    this.landPulse = Math.max(clamp01((s.landing ?? 0) / 12), this.landPulse * decay);
    const nowWeapon = s.activeWeapon ?? null;
    if (nowWeapon !== this.activeWeapon) {
      this.swapPulse = 1;
      this.activeWeapon = nowWeapon;
    } else {
      this.swapPulse *= decay;
    }
    return this;
  }

  /** Which of the bone's three axes a setting names. */
  _axisOf(node, axis) {
    return axis === 'y' ? node.axisTwist : axis === 'z' ? node.axisLift : node.axisStride;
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
    if (named === 'y') return node.axisTwist;
    if (named === 'z') return node.axisLift;
    return node.axisStride;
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
    const stepping = clamp01(1 - Math.pow(0.0008, dt * LEG_SLEW * this.quick));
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
      if (part.follow?.ease || spins || type === 'weapon' || part.link?.to
        || (type === 'leg' && this.loose < 0.5)) {
        pose.slerp(node.target, Animator.followOf(node, dt, type === 'leg' ? stepping : still));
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
    const toe = going * lerp(0.4, 1, this.running) * (
      38 * smoothstep(0.04, 0.2, p) * (1 - smoothstep(0.28, 0.52, p))
      - 15 * smoothstep(0.52, 0.64, p) * (1 - smoothstep(0.68, 0.76, p)));
    this._level(limb, (n) => n.poseQ ?? _rest, toe * DEG, _q);
    if (this.loose > 0.01) {
      // Nothing to stand on: the toe hangs.
      _q2.setFromAxisAngle(node.axisStride, 30 * DEG);
      _q.slerp(_q2, Math.max(this.air, this.loose * 0.4));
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
