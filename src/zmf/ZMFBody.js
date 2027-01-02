import * as THREE from 'three';
import { clamp01, damp, lerp, smoothstep } from './math.js';
import { InertiaCore } from './InertiaCore.js';
import { VelocityLayerSystem } from './VelocityLayer.js';
import { AngularDynamics } from './AngularDynamics.js';
import { AssistController } from './AssistController.js';
import { RelativeSpaceMapper } from './RelativeSpace.js';
import { EnvironmentInterference } from './EnvInterference.js';
import {
  STAGGER, SHOVE, LANDING, HOP, DRIFT, FALL, AIR, HOVER, FIGHTER, DASH,
} from '../core/constants.js';
import { NO_MODS, addMods, holdMods } from '../core/Plates.js';

// ============================================================
//  ZMF §9 : the update flow, assembled.
//
//    1. input acquisition        (InputManager, upstream)
//    2. target computation       (AssistController)
//    3. substep loop
//         position update        (velocity Verlet)
//         environment            (probe + intent-aware repulsion)
//         physics prediction     (ABC mass, spool, counter-boost, drag, frame lock)
//         attitude               (bank damping, auto-horizon)
//    4. camera / reference frames (caller)
//    5. feedback sync             (caller)
// ============================================================

const _worldCmd = new THREE.Vector3();
const _thrust = new THREE.Vector3();
/** Scratch for the body-local thrust command before it goes to world space. */
const _air = new THREE.Vector3();
const _external = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _flat = new THREE.Vector3();
const _assist = new THREE.Vector3();
const _frame = new THREE.Vector3();
/** How fast it is going, in its own axes. */
const _going = new THREE.Vector3();
/** What a foot put down to stop on adds to the floor's own hold. Less, heavy. */
const PLANT = 2.2;
/** ...and how much of driving is left in a stick that has been pulled back. */
const HEEL = 0.45;
/** The fastest anything can drag a machine, in m/s. */
const TUG = 34;
const _shove = new THREE.Vector3();

/** What the engines make of the stick, and the least they push. */
const ENGINES = { push: 1.6, least: 0.35 };

/**
 * Which way the engines push: the way the stick is held, and ahead if it is
 * not held at all.
 *
 * They pushed ahead whatever was held. A dash backwards with the button kept
 * down left at 27 m/s, was going the other way an eighth of a second later,
 * and arrived at whatever it was getting away from at 33. Sideways went a
 * third of the way round to the front as well. Straight up went at an angle.
 *
 * @param {THREE.Vector3} m body-local command, modified in place
 * @param {boolean} upright  going up or down, and that is all it was asked for
 */
function engines(m, upright) {
  const held = Math.hypot(m.x, m.z);
  if (held < 0.02) m.z = upright ? 0 : ENGINES.least;
  else if (held < ENGINES.least) { m.x *= ENGINES.least / held; m.z *= ENGINES.least / held; }
  m.z *= ENGINES.push;
}

export class ZMFBody {
  constructor(stats, world, opts = {}) {
    this.world = world;
    this.position = new THREE.Vector3(0, 0, 0);
    this.quaternion = new THREE.Quaternion();

    this.inertia = new InertiaCore(stats);
    this.layers = new VelocityLayerSystem('B');
    this.angular = new AngularDynamics(stats);
    this.assist = new AssistController();
    this.space = new RelativeSpaceMapper();
    this.env = new EnvironmentInterference(world);

    this.substeps = 3;
    this.time = 0;

    /** Energy: spent on flight and boost, recovered on the ground. */
    this.energy = 1;
    this.strain = 0;
    this.gravityScale = 1;
    this.hover = 0;         // 0..1, how committed we are to flight
    /** 0..1 — giving ground with a target held. Drives the pose and the grip. */
    this.retreat = 0;
    /** True once the tank has bottomed out, until it is worth using again. */
    this.liftLocked = false;
    this.airborneTime = 0;
    this.jumpCooldown = 0;
    this.dashCooldown = 0;
    this.dashFlash = 0;      // 0..1, for feedback
    /** Seconds since the last one; one asked for while it could not, and since when. */
    this.dashAge = 9;
    this._dashNext = null;
    this._dashAsked = false;
    /** How many it has made, and which way the last one went, in its own frame. */
    this.dashes = 0;
    this.dashDir = new THREE.Vector3();

    this.locked = false;
    this.target = null;

    /**
     * How badly the machine has just been rocked, 0..1, and which way it was
     * thrown. A hit hard enough to matter takes the machine's thrust away
     * for a moment: being shot has to cost something other than a number on
     * a bar, or a fight is two machines trading damage while neither of them
     * ever notices. See STAGGER.
     */
    this.stagger = 0;
    this.staggerDir = new THREE.Vector3(0, 0, -1);
    /** How much of what it has been shoved it has not got over yet, in m/s. */
    this.shoved = 0;
    /**
     * The last shove, in m/s, and how much of it took the machine off its
     * feet. `knockback` is what was applied; `downed` is what it cost.
     */
    this.knockback = new THREE.Vector3();
    /**
     * Off its feet: 0..1, held for as long as the machine is in the air and
     * bled off once it lands. While this is up the machine has no say in
     * anything — that is the difference between being rocked and being
     * thrown.
     */
    this.downed = 0;
    /** One-frame event: how hard it was just thrown. For the effects layer. */
    this.launched = 0;

    /**
     * A heavy machine planting itself after a drop, 0..1, decaying — and
     * the one-frame event that started it, for whoever wants to throw the
     * dust. See LANDING.
     */
    this.landing = 0;
    this.landed = 0;
    /** Seconds it has still to stay down there before it starts back up. */
    this.landingHold = 0;
    /** One leg: between one hop and the next, and how long it has stood. */
    this.hopping = false;
    this.stood = 0;
    /** How fast it was falling the last time it came down. */
    this._fell = 0;
    /**
     * 0..1 — how hard the machine is holding its heading.
     *
     * Set from outside, by whatever knows a beam is lit. The body does not
     * look at the weapons itself: it is the layer underneath them.
     */
    this.bracing = 0;
    /**
     * Somewhere it has been told to look for one step, over whatever it has
     * locked and whatever the stick says. A cut turns the machine to what it
     * is cutting; see WeaponSystem._cutting.
     */
    this.facing = null;

    /**
     * What it is fitted with that changes any of this, and what has been done
     * to it by somebody else. Written by game/Gear.js before every step, and
     * nothing at all for a machine with neither.
     */
    this.mods = NO_MODS;
    /** How fast it came down, on the step that it did. */
    this.touched = 0;
    /** Something has put its thrusters out. */
    this.jammed = false;

    this.setStats(stats, opts.rideHeight ?? 1.0);
  }

  /**
   * Somewhere else, all at once, and facing that way. Not a spawn: it is as
   * tired and as hurt as it was, and it arrives standing still.
   */
  blink(to, facing) {
    this.position.copy(to);
    this.inertia.velocity.set(0, 0, 0);
    this.angular.reset(facing);
    /** How many times. For whoever is looking on, and nothing in the fight. */
    this.blinks = (this.blinks ?? 0) + 1;
    return this;
  }

  setStats(stats, rideHeight = this.baseRideHeight ?? this.rideHeight) {
    this.stats = stats;
    this.baseRideHeight = rideHeight;
    /**
     * A FLOAT plate holds the machine off the floor. Raising the ride height
     * is all it takes: the machine still "lands", just onto a surface that
     * is now a metre and a half up, so it hovers with its legs dangling and
     * everything else — walking, jumping, ground steering — keeps working.
     */
    this.hoverHeight = stats.hoverHeight ?? 0;
    this.rideHeight = rideHeight + this.hoverHeight;
    // A tall mech is not a big ball: keep the collision proxy close to the
    // torso so you can actually walk between the pillars.
    this.radius = Math.max(0.6, stats.extent * 0.42);
    this.inertia.setStats(stats);
    this.angular.setStats(stats);

    // Leg count sets how the machine relates to the ground.
    const legs = stats.legs;
    this.grip = legs === 0 ? 0.35 : legs === 1 ? 0.8 : legs === 2 ? 1.0 : 1.25;
    // How much a leg is worth depends on what the leg is made of. Counting
    // them and stopping there meant a machine on wire walked as well as one
    // on tree trunks, which is why bone thickness only ever cost weight.
    const drive = stats.legDrive ?? 1;
    this.jumpPower = (legs === 0 ? 6 : legs === 1 ? 15.5 : legs === 2 ? 12 : 9.5) * drive;
    this.groundSpeedCap = 8 + legs * 2.2 * drive + stats.agility * 9;
    this.airSpeedCap = 16 + stats.agility * 24;
    if (stats.fighter) this.groundSpeedCap = THREE.MathUtils.lerp(this.groundSpeedCap, this.airSpeedCap, FIGHTER.cruise);
    // BOOST plates make a dash bite harder. They stack, deliberately gently.
    // Hard and immediate. A boost you have to wait for is a boost you stop
    // using, so the impulse is big and the cooldown short.
    this.dashSpeed = (17 + stats.agility * 17) * (1 + (stats.dashBonus ?? 0));
    /** Metres out of one of them, and whether that is worth calling one. */
    this.dashReach = this._dashReach(stats);
    this.canDash = this.dashReach >= DASH.least;
    /**
     * The boost thruster is a fitted part, not a birthright: a machine with
     * no BOOST plate has nothing to light.
     */
    this.canBoost = (stats.boostPlates ?? 0) > 0;
    /**
     * How big the energy tank is, as a multiple of the standard one.
     *
     * Energy stays a 0..1 gauge, because that is what the read-out draws and
     * what everything else reasons about. What a tank changes is what one
     * second of flight, or one dash, COSTS as a share of it — and, in the
     * same proportion, what one second on the ground puts back.
     */
    this.energyCapacity = Math.max(0.4, stats.energyCapacity ?? 1);
    this.boosting = false;
    /** 0..1 smoothed, for the flare on the plates. */
    this.boostOutput = 0;
    /** A GRAVITY plate trades sustained flight for durability. */
    this.noFly = !!stats.noFly;
    this.floating = this.hoverHeight > 0;
  }

  /**
   * Put the machine back to how it comes out of the box.
   *
   * This used to leave the environment probe, the weight layers and the
   * thruster timers holding whatever the previous life ended with — so a
   * machine that respawned after dying in mid-air spent its first moments
   * on the ground believing it was still falling, and two runs of the same
   * fight could not be made to agree.
   */
  /**
   * Put the machine down, facing somewhere.
   *
   * `facing` is a direction, not a point. Everything used to spawn pointing
   * at +Z whatever corner it woke up in, so three of the four machines
   * opened a fight looking at the wall behind them.
   */
  reset(position = new THREE.Vector3(0, this.rideHeight, 0), facing = null) {
    this.position.copy(position);
    this.inertia.reset();
    this.angular.reset(facing ?? new THREE.Vector3(0, 0, 1));
    this.assist.clear();
    this.env.reset();
    this.layers.reset();
    this.space.clear();

    this.energy = 1;
    this.hover = 0;
    this.liftLocked = false;
    this.soaring = false;
    this.gravityScale = 1;
    this.airborneTime = 0;
    this.strain = 0;
    this.boosting = false;
    this.boostOutput = 0;
    this.dashCooldown = 0;
    this.dashFlash = 0;
    this.dashAge = 9;
    this._dashNext = null;
    this._dashAsked = false;
    this.dashes = 0;
    this.dashDir.set(0, 0, 0);
    this.jumpCooldown = 0;
    this.locked = false;
    this.stagger = 0;
    this.staggerDir.set(0, 0, -1);
    this.shoved = 0;
    this.knockback.set(0, 0, 0);
    this.facing = null;
    this.downed = 0;
    this.launched = 0;
    this.landing = 0;
    this.landed = 0;
    this.landingHold = 0;
    this.hopping = false;
    this.stood = 0;
    this._fell = 0;
  }

  get velocity() { return this.inertia.velocity; }
  get speed() { return this.inertia.velocity.length(); }

  /**
   * How fast the machine is crossing the ground, ignoring up and down.
   *
   * `speed` is the full three-dimensional magnitude, which is the right
   * number for the physics and the wrong one for anything a player reads.
   * Dropped from four hundred metres, a machine's read-out said 164.9 m/s
   * while it was moving 0.00 m/s across the arena, and the speed lines came
   * on and stayed on the whole way down — falling is not travelling, and
   * the picture said it was.
   */
  get planarSpeed() {
    const v = this.inertia.velocity;
    return Math.hypot(v.x, v.z);
  }
  get grounded() { return this.env.grounded; }
  get forward() { return this.angular.forward; }
  /** Where the machine is aiming, which on the ground is not where it faces. */
  get aimForward() { return this.angular.aimForward; }

  setTarget(t) {
    if (t !== this.target) this.assist.estimator.reset();
    this.target = t;
  }

  /**
   * Knock the machine back along `dir`, and take its legs for a moment.
   *
   * The knock is an impulse rather than a scripted shove, so a machine hit
   * while already moving keeps what it had — being shot mid-dash throws you
   * further, which is the read a player wants from it.
   *
   * Worse never overwrites better: a second hit landing on top of the first
   * deepens the stagger, it does not reset it to whatever the newest round
   * happened to be worth.
   *
   * `power` is measured in full staggers and is NOT clamped on the way in.
   * Past 1 the blow stops rocking the machine and starts throwing it: the
   * shove grows, some of it turns upward, and the machine leaves the floor
   * with no say in anything until it lands. Capping at 1 made every heavy
   * weapon feel identical once it cleared the bar.
   *
   * @param {number} power  in full staggers; 1 is as rocked as it gets
   * @param {THREE.Vector3} dir  world direction the machine is thrown
   */
  applyStagger(power, dir, had = 0) {
    if (!(power > 0)) return this;
    // Weight is what a blow has to move. The same shell knocked a
    // two-hundred-tonne siege frame exactly as far off its feet as a
    // four-tonne drone, which is the sort of thing you only notice as
    // "everything feels the same" rather than as a bug.
    const brace = (1 + (this.stats.weightClass ?? 0) * STAGGER.brace) / Math.max(0.05, this.mods.poise);
    const braced = power / brace;
    const a = clamp01(braced);
    // Horizontal to begin with. A machine shot from above should stumble,
    // not be driven into the floor, and one shot from below should stumble
    // rather than take off — the knock is what puts it off its feet, and
    // neither of those is a thing feet do. Straight up or down leaves
    // nothing to lean on, so it goes over backwards instead.
    _shove.copy(dir).setY(0);
    if (_shove.lengthSq() < 1e-8) _shove.copy(this.forward).negate().setY(0);
    if (_shove.lengthSq() < 1e-8) _shove.set(0, 0, -1);
    _shove.normalize();
    this.staggerDir.copy(_shove);
    this.stagger = Math.max(this.stagger, a);

    // Past a full stagger the blow starts LIFTING. The vertical share is
    // what turns a shove into being thrown: the feet leave the floor, and
    // everything the machine does from here is decided by where it was
    // pointed when it was hit.
    const lift = (n) => clamp01((n - STAGGER.launchAt) / (STAGGER.launchFull - STAGGER.launchAt));
    const over = lift(braced);
    // `had` is how much of this same blow has already landed: the pellet
    // before this one. It is as rocked as the whole of it comes to, and is
    // pushed by what this one added.
    const a0 = clamp01(had / brace);
    const over0 = lift(had / brace);
    this.knockback.copy(_shove)
      .multiplyScalar(STAGGER.knockback * (a - a0) + STAGGER.launchPush * (over - over0));
    if (over > 0) {
      this.knockback.y += STAGGER.launchLift * (over - over0);
      this.downed = Math.max(this.downed, over);
      this.launched = Math.max(this.launched, over);
    }
    this.inertia.applyImpulse(this.knockback);
    return this;
  }

  /**
   * Carried along by a round. See SHOVE.
   *
   * On its feet it is pushed along the floor; off them it goes the way the
   * round was going, down included.
   *
   * @param {number} damage
   * @param {THREE.Vector3} dir  the way the round was going, any length
   * @returns {number} how much that was, in m/s
   */
  applyShove(damage, dir) {
    if (!(damage > 0)) return 0;
    _shove.copy(dir);
    if (this.env.grounded > 0.5) _shove.y = 0;
    if (_shove.lengthSq() < 1e-8) return 0;
    const room = Math.max(0, 1 - this.shoved / SHOVE.most);
    const dv = (SHOVE.full * (1 - Math.exp(-damage / SHOVE.soft)) * room * this.mods.shove)
      / (1 + (this.stats.weightClass ?? 0) * STAGGER.brace);
    if (!(dv > 1e-4)) return 0;
    this.shoved += dv;
    this.inertia.applyImpulse(_shove.normalize().multiplyScalar(dv));
    return dv;
  }

  /**
   * Dragged along `dir` by something that has hold of it, by `dv` metres a
   * second and never to faster than TUG that way.
   *
   * Not a shove: nothing about it is remembered, because whatever is pulling
   * is going to be pulling again on the next step.
   *
   * @param {THREE.Vector3} dir  a unit vector
   * @param {boolean} [weighed]  whoever asked has already allowed for how
   *   heavy it is
   */
  tug(dir, dv, weighed = false) {
    const brace = weighed ? 1 : 1 + (this.stats.weightClass ?? 0) * STAGGER.brace;
    const room = Math.max(0, TUG - this.inertia.velocity.dot(dir));
    const by = Math.min(room, dv / brace);
    if (by > 0) this.inertia.applyImpulse(_shove.copy(dir).multiplyScalar(by));
    return by;
  }

  /**
   * The machine has just come down. Decide whether that was a landing.
   *
   * Two gates, and both of them have to be open: how hard it fell, and how
   * much machine there is to feel it. A feather dropped from a great height
   * still only lands; a tank stepping off a kerb still only steps.
   *
   * @param {number} fall  downward speed at the moment of contact, m/s
   */
  /**
   * What a landing costs in forward speed.
   *
   * A machine used to touch down at any speed and carry every bit of it
   * through, so a drop from a rooftop was a free way to cross ground — the
   * landing played and nothing about it was true. Heavy machines lose more,
   * because planting two hundred tonnes is not something you do while still
   * travelling.
   */
  _plant(fall) {
    const hard = clamp01((fall - LANDING.speed) / (LANDING.speed * 2));
    if (hard <= 0) return this;
    const keep = 1 - hard * this.mods.plant * LANDING.scrub * (0.4 + (this.stats.weightClass ?? 0) * 0.6);
    this.inertia.velocity.x *= keep;
    this.inertia.velocity.z *= keep;
    return this;
  }

  /**
   * How far it gets in the first half second of a dash along the floor, from
   * standing, whichever way it is best at.
   *
   * Out of the same drag, the same feet and the same top speed it moves by, so
   * nothing here is a list of machines, or a weight above which there are none:
   * hang enough thrust on a heavy one, or the plates that throw it further, and
   * it dashes. What its plates only do now and then is not counted.
   */
  _dashReach(stats) {
    const mods = { ...NO_MODS };
    for (const m of stats.fitted ?? []) if (m.gives) addMods(mods, m.gives);
    holdMods(mods);
    const dt = 1 / 60;
    const slip = 2 ** (-2.4 * this.grip * mods.grip * dt);
    const cap = this.groundSpeedCap * mods.ground;
    let v = this.dashSpeed * mods.dash * Math.max(mods.dashFore, mods.dashSide, mods.dashBack * 0.9);
    let gone = 0;
    for (let i = Math.round(DASH.within / dt); i > 0; i--) {
      v *= Math.exp(-this.inertia.computeDrag(v, 0, NaN, 1) * dt) * slip;
      gone += v * dt;
      if (v > cap) v *= 1 - clamp01(((v - cap) / cap) * 3.2 * dt);
    }
    this.inertia.zeta = 0;
    return gone;
  }

  /**
   * Which way it is to dash, if it is, or null.
   *
   * One asked for a moment before it could be had was one that never
   * happened, and the moment is a quarter of a second: two dashes, one after
   * the other, came out as one. It waits its turn now.
   *
   * Only one asked for afresh. What comes over the line says the same dash
   * several steps running, and the rest of those are not another.
   */
  _dashWanted(input, dt) {
    const asked = input.dash?.dir ?? null;
    if (asked && !this._dashAsked && this.dashCooldown > 0) {
      this._dashNext = { dir: asked.clone(), left: DASH.waits };
    }
    this._dashAsked = !!asked;
    if (this._dashNext) {
      this._dashNext.left -= dt;
      if (this._dashNext.left <= 0 || !this.canDash) this._dashNext = null;
    }
    return asked ?? this._dashNext?.dir ?? null;
  }

  /**
   * Whether it could be thrown up, or down. There is nowhere to go down to from
   * the floor, nothing to go up on without a tank, and a plate that says no.
   */
  opens(way) {
    const floor = this.env.grounded > 0.5;
    if (way < 0) return !floor;
    return this.energy > 0.02 && !this.liftLocked && (!this.noFly || floor);
  }

  /**
   * How much of what it is asked to do is driving, as the floor sees it.
   *
   * Told to go the other way, it has its feet down against the way it is
   * going, and that is a foot on the brake. The floor was told the stick was
   * over and let it roll.
   */
  _driving(input) {
    const { velocity: v } = this.inertia;
    const pace = Math.hypot(v.x, v.z) * Math.hypot(_worldCmd.x, _worldCmd.z);
    if (pace < 0.5) return input.intensity;
    const way = (v.x * _worldCmd.x + v.z * _worldCmd.z) / pace;
    return input.intensity * lerp(HEEL, 1, clamp01(1 + 1.6 * way));
  }

  /**
   * One leg, going somewhere: down, off again, and down.
   *
   * Not something it is told to do. It is how it walks, so it costs nothing,
   * it steers as if it were on the floor, and it stops when the stick does. A
   * hop out of a fall takes some of the fall with it, which is what it says on
   * the box: the landing is the next jump.
   */
  _hop(input, grounded, flying, dt) {
    if (this.stats.legs !== 1 || this.floating) return;
    // Both, because the first of them lags: a tenth of a second into a hop it
    // still says there is a floor there.
    const down = grounded > 0.6 && Math.abs(this.inertia.velocity.y) < 1.5;
    // Off a ledge, or thrown, or on its thrusters: that is not a hop.
    if (flying || this.downed > 0 || this.airborneTime > 1.2) this.hopping = false;
    if (!down) { this.stood = 0; return; }
    const asked = Math.hypot(input.move.x, input.move.z) > HOP.from;
    this.stood += dt;
    if (this.stood < HOP.stand) return;
    this.hopping = false;
    if (!asked || flying || this.jumpCooldown > 0 || this.downed > 0 || this.stagger > 0.3
      || !(this.world.gravity > 0)) return;
    const up = Math.min(HOP.most, Math.max(
      Math.sqrt(2 * this.world.gravity * HOP.height), this._fell * HOP.carry,
    ));
    this.inertia.velocity.y = Math.max(this.inertia.velocity.y, up);
    this.hopping = true;
    this.stood = 0;
    this._fell = 0;
  }

  _touchdown(fall) {
    this._fell = fall;
    this._plant(fall);
    if (!(fall > LANDING.speed)) return 0;
    const hard = clamp01((fall - LANDING.speed) / (LANDING.hard - LANDING.speed));
    const heft = clamp01(
      ((this.stats.weightClass ?? 0) - LANDING.weight) / (LANDING.full - LANDING.weight),
    );
    // A machine that was THROWN here did not choose to land, so it arrives
    // badly however light it is: the weight gate is what tells a step down
    // from a drop, and being blown across the arena is neither.
    const amount = Math.max(hard * heft * this.mods.plant, hard * this.downed);
    if (amount < 0.02) return 0;
    this.landing = Math.max(this.landing, amount);
    this.landingHold = LANDING.hold;
    this.landed = amount;
    return amount;
  }

  /**
   * @param {import('./InputManager.js').InputManager} input
   * @param {number} dt  already clamped by the caller
   */
  update(input, dt) {
    /*
     * A frame time that is not a number takes the machine with it, for good.
     *
     * Everything below multiplies by `dt` and integrates, so one NaN — or
     * one Infinity, or a step of 1e6 seconds — puts a non-finite value into
     * the position and the velocity, and every ordinary step afterwards
     * keeps it there. Measured: after a single bad step the machine never
     * recovers, whatever it is handed next. The caller clamps the high side
     * with `Math.min(delta, 0.25)`, which does nothing for NaN (every
     * comparison with it is false) and nothing for a negative step.
     *
     * A frame that cannot be integrated is a frame that did not happen.
     */
    if (!Number.isFinite(dt) || dt <= 0) return this;
    dt = Math.min(dt, 0.25);
    this.time += dt;
    // A stagger bleeds off on its own. Nothing clears it early: riding it
    // out is the cost of having been hit.
    if (this.stagger > 0) {
      this.stagger *= Math.exp(-dt / (STAGGER.seconds * 0.35));
      if (this.stagger < 1e-3) this.stagger = 0;
    }
    if (this.shoved > 0) {
      this.shoved *= Math.exp(-dt / SHOVE.fade);
      if (this.shoved < 1e-3) this.shoved = 0;
    }
    // Being thrown is not on a clock: it lasts as long as the machine is in
    // the air, and only starts wearing off once it has something to stand
    // on again. You cannot shrug it off by waiting mid-flight.
    //
    // `launched` is NOT cleared here. It is a latch the effects layer takes
    // and resets, the same way blows are: a throw resolved late in one step
    // and read at the top of the next would otherwise be wiped by the very
    // update that was supposed to hand it over.
    // Settled, not merely "the smoothed contact figure says so". `grounded`
    // takes about three steps to fall away, which is long enough for a
    // machine to lose half of being thrown before its feet have left the
    // floor — so the vertical speed has to have gone too.
    const settled = this.env.grounded > 0.5 && Math.abs(this.inertia.velocity.y) < 1.5;
    if (this.downed > 0 && settled) {
      this.downed *= Math.exp(-dt / (STAGGER.riseSeconds * 0.4));
      if (this.downed < 1e-3) this.downed = 0;
    }
    // The brace does the same, and the touchdown that caused it is an event
    // rather than a state: it lasts exactly the step it happened on.
    this.landed = 0;
    if (this.landingHold > 0) this.landingHold -= dt;
    else if (this.landing > 0) {
      this.landing *= Math.exp(-dt / (LANDING.seconds * 0.4));
      if (this.landing < 1e-3) this.landing = 0;
    }
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.dashFlash = Math.max(0, this.dashFlash - dt * 4);
    this.dashAge += dt;

    // ---------------------------------------------- 1. layer selection
    if (input.wasPressed('layerA')) this.layers.set('A');
    if (input.wasPressed('layerB')) this.layers.set('B');
    if (input.wasPressed('layerC')) this.layers.set('C');

    // ---------------------------------------------- 2. target computation
    const targetInfo = this.locked && this.target
      ? { position: this.target.position, radius: this.target.radius ?? 1.6 }
      : null;

    // Soft override keys off the AIM stick, not the thrust stick. Sliding
    // sideways should not drop the lock; deliberately looking away should.
    const override = Math.min(1, (input.lookMagnitude ?? 0) * 1.6);
    this.assist.update(this.position, this.velocity, targetInfo, override, this.time, dt);

    // ---------------------------------------------- reference frames
    this.space.update(this.position, dt);

    // ---------------------------------------------- flight commitment
    // A gravity plate does not stop you jumping — it stops you HOVERING.
    // The lift key still fires a legged machine off the floor; what it no
    // longer does is buy back gravity and hold you up there.
    /**
     * An empty tank grounds the machine, and stays empty until it isn't.
     *
     * A bare "energy > 0.02" is a threshold the regen sits exactly on: the
     * trickle coming back in each frame is spent the same frame, and the
     * machine holds itself at the ceiling for ever on a tank that is empty.
     * Measured: forty seconds of holding lift, energy pinned at 0.020,
     * altitude pinned at 93.4m, vertical speed 0.0.
     *
     * So it latches. Once it bottoms out there is no more lift until there
     * is enough in the tank to be worth calling lift — which is the whole
     * of what running out is supposed to mean.
     */
    if (this.energy <= 0.02) this.liftLocked = true;
    else if (this.energy > 0.25) this.liftLocked = false;
    const hasLift = this.energy > 0.02 && !this.liftLocked;

    const { mods } = this;
    this.inertia.mods = mods;
    this.angular.quick = mods.turn;
    const wantsLift = input.isDown('up') && hasLift && !this.noFly && !this.jammed;
    const wantsJump = input.isDown('up') && hasLift;
    const wantsDown = input.isDown('down');
    const groundedNow = this.env.grounded;

    if (wantsJump && groundedNow > 0.6 && this.jumpCooldown <= 0 && this.stats.legs > 0) {
      // A legged machine leaves the ground by pushing, not by thrusting.
      this.inertia.velocity.y = Math.max(this.inertia.velocity.y, this.jumpPower * mods.jump);
      this.jumpCooldown = 0.22;
      this.justJumped = true;
    }

    /**
     * "Fabricated" gravity: committing to flight buys most of it back.
     * This is the whole reason air and ground can both feel good at once.
     *
     * It goes on slowly and comes off fast, and those are two different
     * numbers for a reason. Committing to flight should be a smooth thing
     * you feel take hold; LETTING GO should be immediate, because a
     * thruster you have stopped asking for is a thruster that has stopped.
     *
     * Measured with them the same way round: releasing after half a second
     * of climb, a machine took 1.37s to come down from twelve metres
     * against 1.05s of free fall — the whole descent happened while gravity
     * was still crawling back from a seventh of itself, so a jump ended
     * with the machine hanging in the air with nothing holding it up.
     */
    // On while it is asked for, off the moment it is not. The ramp is only
    // on the way IN — a thruster takes a moment to build, and takes none at
    // all to stop, because stopping is what happens when nothing is holding
    // the button down.
    this._hop(input, groundedNow, wantsLift || wantsDown, dt);
    this.hover = wantsLift ? damp(this.hover, 1, 0.09, dt) : 0;
    this.gravityScale = 1 - this.hover * 0.86;
    // Held up on the way down, unless down is where it is meant to be going.
    if (mods.fall !== 1 && !wantsDown && this.inertia.velocity.y < 0) this.gravityScale *= mods.fall;

    this.airborneTime = groundedNow > 0.5 ? 0 : this.airborneTime + dt;

    // ---------------------------------------------- energy
    // Decide whether the boost actually fires BEFORE billing for it: an empty
    // tank should not keep charging you for thrust you are not getting.
    const boosting = this.canBoost && !this.jammed && input.isDown('boost') && this.energy > 0.04;
    this.boosting = boosting;
    // Lights fast, dies slowly: a thruster that snaps off looks switched, not spent.
    this.boostOutput = damp(this.boostOutput, boosting ? 1 : 0, boosting ? 0.018 : 0.09, dt);
    //
    // Thrown upward and boosting on, it is the boost that is taking it there
    // and the boost that is paid for. It was both, so that going up out of a
    // dash emptied the tank in half the time going ahead out of one did.
    if (!input.isDown('up')) this.soaring = false;
    const lift = this.soaring && boosting ? 0 : this.hover * 0.30 * mods.liftCost;
    const burn = lift + this.inertia.thrustOutput * 0.11 + (boosting ? 0.34 * mods.boostCost : 0);
    /**
     * A thruster that is burning is not a thruster that is charging.
     *
     * Standing on the ground used to refill at 0.55 a second against a
     * maximum burn of 0.45, so ON THE GROUND THE TANK NEVER MOVED — you
     * could hold the boost down for ever and the gauge would not budge.
     * Energy was a flight-only resource that looked like a general one,
     * which is worse than not having it: the bar was on screen the whole
     * time saying nothing.
     *
     * Cutting regeneration while boosting is the whole fix. Everything else
     * keeps the old numbers: walk around and you recover quickly, which is
     * what makes spending it a decision rather than a countdown.
     */
    const regen = boosting ? 0.05
      : (groundedNow > 0.5 || this.hopping ? 0.55 * mods.charge : 0.10 + mods.airCharge);
    // Both sides divided by the tank: a bigger one lasts longer AND takes
    // longer to fill, which is what makes it a choice rather than a bonus.
    this.energy = clamp01(this.energy + (regen - burn) / this.energyCapacity * dt);
    this.strain = smoothstep(0.28, 0.02, this.energy);

    // ---------------------------------------------- dash
    // A dash is an impulse, not a thrust command. Routing it through the
    // spool would let the deliberately sluggish backward profile swallow a
    // backward dash entirely, and a dash you cannot feel is not a dash.
    // A dash costs no energy. Its own cooldown is what limits it, and
    // charging for it too meant a machine low on energy could neither boost
    // nor dodge — the two things you need most at exactly that moment.
    //
    // Up is no dearer than the rest. It took an eighth of a tank, to keep a
    // machine from living in the air on them, and it never did: a second and a
    // half of falling between two of them put back more than that. What an
    // empty tank does mean is no going up at all.
    if (!this.canDash) {
      // Asked upward it has the boost to go on, like any other out of a dash.
      if ((input.dash?.dir.y ?? 0) > 0.5 && this.opens(1)) this.soaring = true;
      input.dash = null;
    }
    const dash = this._dashWanted(input, dt);
    if (dash && this.dashCooldown <= 0 && !this.jammed) {
      const { y } = dash;
      const rises = y > 0.5;
      // Up is up and down is down, whichever way its nose is pointing.
      if (rises || y < -0.5) {
        _tmp.set(0, this.opens(y) ? y : 0, 0);
      } else {
        _tmp.copy(dash).applyQuaternion(this.angular.quaternion);
        if (groundedNow > 0.5) _tmp.y = 0;
      }
      if (_tmp.lengthSq() > 1e-6) {
        if (rises) this.soaring = true;
        // Whatever it was doing the other way, it stops doing.
        if (_tmp.y * y > 0.5 && this.inertia.velocity.y * y < 0) this.inertia.velocity.y = 0;
        // Backwards is a fraction weaker, but still unmistakably a dash.
        const { z } = dash;
        const back = rises || y < -0.5 ? 1
          : z < -0.5 ? 0.9 * mods.dashBack : z > 0.5 ? mods.dashFore : mods.dashSide;
        this.inertia.applyImpulse(_tmp.normalize().multiplyScalar(this.dashSpeed * back * mods.dash));
        // How soon it can do that again. Weight decides: a siege frame
        // that could sidestep as often as a drone is a siege frame with no
        // weakness worth exploiting.
        this.dashCooldown = 0.26 * (1 + (this.stats.weightClass ?? 0) * 0.9) * mods.dashWait;
        this.dashFlash = 1;
        this.dashAge = 0;
        this.dashes++;
        this.dashDir.copy(dash);
        input.dash = null;
        this._dashNext = null;
      }
    }

    // ---------------------------------------------- 3. substep loop
    // The touchdown is read out of the loop rather than from either side of
    // it. `grounded` is smoothed over about three steps, so by the time it
    // has climbed high enough to say "landed" the fall it landed from is
    // long gone — the probe knows on the substep it happens, and only then.
    const sdt = dt / this.substeps;
    this.env.limp = this.downed;
    let fell = 0;
    for (let i = 0; i < this.substeps; i++) {
      this._substep(input, sdt, boosting, wantsLift, wantsDown);
      fell = Math.max(fell, this.env.landingSpeed);
    }
    this.touched = fell;
    if (fell > 0) this._touchdown(fell);
    this.facing = null;

    // ---------------------------------------------- attitude commit
    this.quaternion.copy(this.angular.quaternion);
    const climb = this.inertia.velocity.y;
    this.angular.applyCentripetalAssist(
      this.inertia.velocity, dt, 0.45 + this.stats.agility * 0.4, this.env.grounded > 0.5,
    );
    // Following the nose is not a way up either: see _unheld.
    this.inertia.velocity.y = climb + this._unheld(this.inertia.velocity.y - climb);

    // speed ceilings, expressed as soft drag rather than a hard clamp
    // The ceiling opens up a long way under boost: the whole point of the
    // thruster is that it takes the machine somewhere its cruise cannot.
    const footed = this.hopping ? 1 : this.env.grounded;
    const cap = THREE.MathUtils.lerp(this.airSpeedCap, this.groundSpeedCap, footed)
      * THREE.MathUtils.lerp(mods.air, mods.ground, footed)
      * (boosting ? 2.35 * mods.boostCap : 1) * (1 + this.layers.jerk * 0.12);
    const sp = this.speed;
    if (sp > cap) {
      const over = (sp - cap) / cap;
      this.inertia.velocity.multiplyScalar(1 - clamp01(over * 3.2 * dt));
    }

    // Hovering is not skating.
    //
    // A machine off the ground has no friction, so a light hover build took
    // 2.1 seconds to come to a stop — LONGER than a two-hundred-tonne frame
    // on its feet, which is exactly backwards. Thrusters holding a machine
    // up can hold it still too, and only while nothing is being asked of
    // them, so a deliberate drift still drifts.
    if (this.hover > 0.3 && this.env.grounded < 0.5) {
      // Only while nothing is being asked of them. Under thrust this has to
      // be as close to nothing as makes no difference: at a tenth it was
      // still scrubbing 40% of a two-second climb's speed, which showed up
      // as the chassis refusing to pitch with the aim.
      const idle = this.inertia.thrustOutput < 0.15 ? 1 : 0.02;
      const hold = HOVER.hold * this.hover * idle * (1 - (this.stats.weightClass ?? 0) * 0.6);
      this.inertia.velocity.x *= 1 - clamp01(hold * dt);
      this.inertia.velocity.z *= 1 - clamp01(hold * dt);
    }
    // And one that has been given brakes stops in the air because it was let
    // go of, whether or not it is holding itself up.
    if (mods.airStop > 0 && this.env.grounded < 0.5 && this.downed <= 0
      && Math.hypot(input.move.x, input.move.z) < 0.1) {
      this.inertia.velocity.x *= 1 - clamp01(mods.airStop * dt);
      this.inertia.velocity.z *= 1 - clamp01(mods.airStop * dt);
    }

    /**
     * A fall has to read as a fall.
     *
     * The drag is a HANDLING model, not air: it is what makes millimetre
     * corrections possible at low speed and gives the top end a ceiling,
     * and it is applied to the whole velocity because that is how a drag
     * coefficient works. A machine that has stopped flying and started
     * falling is still being held up by it — measured, it settles a descent
     * at about 14 m/s whatever the gravity is.
     *
     * This used to be fought with a second force of its own, aimed down and
     * tuned by hand. That was always going to be a guess, and it measured
     * out at 1.19x of a free fall with the numbers turned up as far as they
     * would sensibly go.
     *
     * So instead of a counter-force, the drag's own vertical term is handed
     * straight back. Exactly what it took, no tuning, and gravity is left
     * to be gravity.
     */
    const vy = this.inertia.velocity.y;
    if (vy < 0 && this.env.grounded < 0.5) {
      // Ramped in, so a hop is untouched and a drop is a drop. Below the
      // knee the drag is what makes small vertical corrections land.
      const shed = clamp01(-vy / FALL.softFrom);
      this.inertia.velocity.y += this.inertia.zeta * vy * shed * dt;
    }

    // Somewhere with no gravity, letting go of the stick has to mean
    // something.
    //
    // Every other arena stops a machine with the floor: you come down, you
    // land, you are still. Weightless there is no floor in the way, so
    // without this a tap of the thruster is a one-way trip to the ceiling
    // and the controls stop being controls. This is the machine holding
    // itself steady — which is what a thruster does when it is not being
    // asked for anything — so it fades out the moment anything IS asked.
    if (this.world.gravity <= 0) {
      const asking = input.move.lengthSq() > 1e-4 || wantsLift || wantsDown || boosting;
      const hold = asking ? DRIFT.thrusting : DRIFT.idle;
      this.inertia.velocity.multiplyScalar(1 - clamp01(hold * dt));
    }

    return this;
  }

  /**
   * Off the ground you have thrusters, not feet.
   *
   * Air lateral authority was uncapped, so strafing while hovering reached
   * 21 m/s against 11 on the ground — flying sideways was better than
   * running sideways at everything, and the floor became a place you left
   * as soon as possible and never came back to. Cutting sideways and
   * backward push in the air leaves flight what it ought to be: better at
   * going up and over, worse at fencing.
   *
   * Applied to the SPOOL, in the machine's own axes. Doing it after the
   * command has been turned into world space would only be "sideways" while
   * the machine happened to be facing down +Z.
   *
   * @param {THREE.Vector3} sp body-local thrust command, modified in place
   */
  _airCut(sp, grounded) {
    if (grounded >= 0.5) return sp;
    const keep = 1 - (1 - grounded) * AIR.lateral * (1 - clamp01(this.mods.airSide));
    sp.x *= keep;
    if (sp.z < 0) sp.z *= keep;
    return sp;
  }

  /**
   * Up is what the lift key buys, and a boost. Nothing else holds a machine up.
   *
   * Locked on to somebody higher, its nose is up at them, and going forward is
   * going along its nose. So the stick alone held it in the air level with
   * them, for as long as it was held, on a tank that never went down: measured,
   * a TITAN that jumped at something eight, twenty or forty metres up was
   * still there twelve seconds later. Down is left alone. That is a dive.
   */
  _unheld(y) {
    return y > 0 ? y * Math.max(this.hover, this.boostOutput) : y;
  }

  _substep(input, dt, boosting, wantsLift, wantsDown) {
    this.layers.update(dt);

    // -------- environment probe (resolves the previous step, feeds this one)
    _worldCmd.copy(input.move).applyQuaternion(this.angular.quaternion);
    this.env.probe(this.position, this.inertia.velocity, _worldCmd, this.radius, this.rideHeight, dt);
    const grounded = this.env.grounded;
    // What it has to push against. Half way through a hop that is still the
    // floor it is about to come down on.
    const footed = this.hopping ? 1 : grounded;

    // -------- build the thrust command in body-local space
    _tmp.copy(input.move);
    if (boosting) engines(_tmp, wantsLift || (wantsDown && grounded < 0.5));

    // On the ground, steering happens in a YAW-ONLY frame. Looking up must
    // not drive the machine into the dirt — and, just as importantly, looking
    // up must not lift it off the floor.
    const onGround = footed > 0.5;
    _flat.copy(this.angular.forward); _flat.y = 0;
    if (_flat.lengthSq() < 1e-5) _flat.set(0, 0, 1); else _flat.normalize();
    // body right = worldUp x forward, for a forward already flattened
    const rightX = _flat.z;
    const rightZ = -_flat.x;

    if (onGround) {
      _worldCmd.set(
        _flat.x * _tmp.z + rightX * _tmp.x,
        0,
        _flat.z * _tmp.z + rightZ * _tmp.x,
      );
      _tmp.set(_tmp.x, 0, _tmp.z);
    } else {
      _worldCmd.copy(_tmp).applyQuaternion(this.angular.quaternion);
    }

    // Vertical channel is always world-aligned; nobody wants to fly
    // "up" into the floor because the nose was pitched down.
    const lift = (wantsLift ? 1 : 0) - (wantsDown ? 1 : 0);

    // -------- §3.2 opposing-thruster boost, on the world command
    if (_worldCmd.lengthSq() > 0.04) {
      _tmp.copy(_worldCmd).normalize();
      _tmp.y = this._unheld(_tmp.y);
      this.inertia.tryCounterBoost(_tmp, dt);
    } else {
      this.inertia.tryCounterBoost(_tmp.set(0, 0, 0), dt);
    }

    // -------- §3.2 directional spool (body-local, so profiles mean something)
    _tmp.copy(_worldCmd).applyQuaternion(_qInv.copy(this.angular.quaternion).invert());
    _tmp.y = lift;
    /**
     * Giving ground while holding a target is a slide, not a walk.
     *
     * Backing away had the reverse gear's profile — 56% of forward thrust,
     * spooling up three times slower than a side-step — so retreating from
     * something you were locked on to felt like walking backwards, because
     * mechanically it was. A machine that keeps its guns on a target while
     * it opens the range is doing the same thing it does going sideways,
     * and it gets the same profile: quick to answer, and it carries.
     */
    // And so is one with its engines lit, whoever it is or is not holding.
    const givingGround = (this.locked || boosting) && _tmp.z < -0.05;
    this.inertia.spoolTo(
      _tmp, dt, this.layers.jerk * this.layers.jerkBoost, givingGround,
      _going.copy(this.inertia.velocity).applyQuaternion(_qInv),
    );
    /** 0..1 — how much of a retreat this is, for the pose and the friction. */
    this.retreat = givingGround && this.env.grounded > 0.4
      ? Math.min(1, -_tmp.z)
      : 0;

    // -------- world-space thrust
    if (onGround) {
      // Rotating the spool by the FULL attitude would turn a pitched-up nose
      // into vertical thrust, so tracking a target above you would quietly
      // fly the machine off the ground. Use the yaw-only frame instead, and
      // let the deliberate vertical channel be the only source of lift.
      const sp = _air.copy(this.inertia.spool);
      this._airCut(sp, footed);
      _thrust.set(
        _flat.x * sp.z + rightX * sp.x,
        sp.y,
        _flat.z * sp.z + rightZ * sp.x,
      );
    } else {
      _thrust.copy(_air.copy(this.inertia.spool));
      this._airCut(_thrust, grounded);
      _thrust.applyQuaternion(this.angular.quaternion);
      _thrust.y = this._unheld(_thrust.y);
    }
    // Legs push against the floor: more of them means more traction, which
    // is where a walker's ground speed advantage over a hover build comes from.
    _thrust.multiplyScalar((1 + (boosting ? 1.05 : 0)) * (1 + footed * this.grip * 0.55));
    // Quicker along, and not quicker up: how high a thing climbs is its lift.
    const go = THREE.MathUtils.lerp(this.mods.air, this.mods.ground, footed) * (boosting ? this.mods.boostCap : 1);
    if (go !== 1) { _thrust.x *= go; _thrust.z *= go; }
    // Rocked machines do not drive. The thrust goes, not the velocity: a
    // machine staggered at speed keeps sliding, which is what being knocked
    // off your feet looks like from outside.
    if (this.stagger > 0) _thrust.multiplyScalar(1 - this.stagger * STAGGER.authority);
    // Thrown clean off its feet, the machine has nothing to push against
    // and nothing to say about where it is going.
    if (this.downed > 0) _thrust.multiplyScalar(1 - this.downed);

    // -------- external accelerations (bypass the mass term)
    // Near the floor is on the floor, to a machine that means to stay there.
    // One in the middle of a hop came down the last half metre on a cushion.
    const held = this.hopping ? 0 : grounded;
    _external.set(0, -this.world.gravity * this.gravityScale * (1 - held * 0.9), 0);
    _external.add(this.env.repulsion);
    // Assist is an acceleration nudge, never a position override — and on the
    // ground it is a nudge in the horizontal plane only.
    _assist.copy(this.assist.command);
    _assist.y = onGround ? 0 : this._unheld(_assist.y);
    _external.addScaledVector(_assist, 0.35);
    // Frame locking: carry a share of the reference frame's motion — but the
    // VERTICAL share only as far as our weight is off the floor. Standing on
    // the ground you are riding the ground, not the target; without this a
    // hopping enemy hands you its climb the moment you close to knife range,
    // and a ground fight quietly turns into a flight.
    if (this.space.blend > 0) {
      _frame.copy(this.space.frameVelocity);
      _frame.y = this._unheld(_frame.y * (1 - grounded));
      _external.addScaledVector(_frame, 1.4 * this.space.blend);
    }

    // -------- §3.1 velocity Verlet with distance-sensitive drag
    this.inertia.integrate(this.position, _thrust, _external, dt, {
      layerMass: this.layers.mass,
      viscosity: this.layers.viscosity * (1 + grounded * 0.2),
      closingRate: this.assist.closingRate,
      range: this.assist.hasTarget ? this.assist.range : NaN,
    });

    // A retreat carries. The legs are not walking it, so they are not
    // braking it either — the same reason a lateral dash skates.
    //
    // Nor is a dash stopped short, or a machine that has been hit held up: it
    // is for somebody who has let go of the stick, or pulled it back.
    const loose = this.stagger > 0.05 || this.downed > 0;
    const plant = loose ? 0 : smoothstep(DASH.within, DASH.within + 0.25, this.dashAge);
    this.env.applyGroundFriction(
      this.inertia.velocity,
      plant > 0 ? lerp(input.intensity, this._driving(input), plant) : input.intensity,
      this.grip * this.mods.grip * (1 - this.retreat * 0.72), dt,
      plant * PLANT * this.inertia.spoolScale,
    );

    // -------- attitude
    this.angular.update({
      look: input.look,
      aimPoint: this.facing ?? (this.assist.hasTarget ? this.assist.aimPoint : null),
      assistAuthority: this.facing ? 1 : this.assist.hasTarget ? this.assist.authority : 0,
      snap: this.facing ? 2.2 : 1,
      position: this.position,
      velocity: this.inertia.velocity,
      accel: this.inertia.accel,
      layerTurn: this.layers.turn,
      grounded: footed,
      /*
       * Holding a beam on something.
       *
       * Every other weapon is aimed at the instant it goes off, so whatever
       * the machine does next cannot make that shot miss. A beam is aimed
       * for as long as it is held — so the nose settling onto the travel
       * direction, which is the right thing for a machine that is running,
       * drags the beam off the target the whole time it is lit.
       */
      bracing: this.bracing ?? 0,
    }, dt);
  }

  /** Everything the HUD and the feedback layer want, in one object. */
  telemetry() {
    return {
      speed: this.speed,
      // What the player is shown. See the getter: `speed` counts falling.
      planarSpeed: this.planarSpeed,
      thrust: this.inertia.thrustOutput,
      jerk: this.inertia.jerkMag,
      zeta: this.inertia.zeta,
      mass: this.inertia.baseMass * this.layers.mass,
      layer: this.layers.layer,
      energy: this.energy,
      energyCapacity: this.energyCapacity,
      strain: this.strain,
      grounded: this.env.grounded,
      airborne: this.airborneTime,
      bank: this.angular.bank,
      turnRate: this.angular.turnRate,
      assist: this.assist.authority,
      range: this.assist.range,
      closing: this.assist.closingRate,
      frameLock: this.space.blend,
      dash: this.dashFlash,
      boost: this.boostOutput,
      canBoost: this.canBoost,
      relief: this.inertia.approachRelief ?? 0,
      impact: this.env.impactImpulse,
      stagger: this.stagger,
      downed: this.downed,
      landing: this.landing,
    };
  }
}

const _qInv = new THREE.Quaternion();

/** The same, for a machine that is only on paper so far. See _dashReach. */
export const dashReach = (stats) => new ZMFBody(stats, null).dashReach;
