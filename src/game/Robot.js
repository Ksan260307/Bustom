import * as THREE from 'three';
import { Rig } from '../core/Rig.js';
import { ENERGY } from '../core/Livery.js';
import { burning } from './Glow.js';
import { computeStats } from '../core/Assembly.js';
import { ZMFBody } from '../zmf/ZMFBody.js';
import { Animator } from '../anim/Animator.js';
import { clamp01, damp, lerp as lerpN } from '../zmf/math.js';
import { MELEE, SHOVE, STAGGER } from '../core/constants.js';
import { weaponReach } from '../core/Arms.js';
import { WeaponSystem, sameSide } from './Weapons.js';
import { Gear } from './Gear.js';
import { waiting } from './Tricks.js';
import { NO_PERKS } from './Upgrades.js';

// ============================================================
//  Robot : assembly -> rig -> ZMF body -> animator, in one object.
// ============================================================

const _v = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _flat = new THREE.Vector3();
const _knock = new THREE.Vector3();
const _wear = new THREE.Vector3();
const _face = new THREE.Vector3();
const _aft = new THREE.Vector3(0, 0, -1);

/** How near a round has to land to count as hitting a joint, in metres. */
const WEAR_REACH = 2.2;
/** A joint never seizes completely, however much it is shot. */
const WEAR_CAP = 0.8;

/**
 * How much fatter the hit column is than an equal-volume cylinder.
 *
 * The material is not spread evenly up the machine: the legs are thin and
 * the body is not, so averaging the whole solid volume over the whole height
 * understates the part anyone is actually aiming at. This puts the width
 * back where the body is.
 *
 * Measured at 1.3: a standard two-legged machine — four metres across the
 * shoulders — was a column 0.91m in radius. A round passing 1.1m from its
 * centre went through the middle of the silhouette on screen and counted as
 * a miss, which is most of the reason rounds felt like they did not connect.
 * At 1.9 the best round of a burst still passed 1.50m out against a 1.33m
 * column, which is a miss by seventeen centimetres on a machine four metres
 * wide.
 *
 * The cap below still holds it to the machine's own narrower horizontal
 * width, so this cannot make anything wider than it looks — it can only
 * stop it being far thinner.
 */
const HIT_COLUMN_SPREAD = 2.4;

/**
 * How an opponent behaves, in one place.
 *
 * Every one of these is meant to be VISIBLE from the outside. A player who
 * watches a machine for ten seconds should be able to say what it does when
 * it is reloading and what it does when it is hurt — and then use it.
 */
const AI = {
  /** How squarely it has to be facing you before it fires. */
  facing: 0.55,
  /** Below this much health it stops trading and backs off. */
  hurtAt: 0.35,
  /** How much further away it wants to be while hurt, and while reloading. */
  hurtBackoff: 1.7,
  reloadBackoff: 1.5,
  /** Reach for a weapon that has no range of its own to speak of. */
  contactReach: 4,
  /** How far inside the reach of what it is holding it stands. */
  standIn: 0.8,
  /** How little is left on a bomb stuck to it before it shakes it off. */
  shakeOff: 1.1,
  /** How far ahead it looks for a round with its name on it, in seconds. */
  seeAhead: 0.55,
  /** How near that round has to pass before it is worth dodging, in metres. */
  dodgeWithin: 3.5,
  /**
   * How long after getting out of the way it cannot do it again, in seconds,
   * and what that comes down to for the one that leads.
   *
   * There was nothing here but the dash's own quarter of a second, so it got
   * out of the way of everything. Measured with a rifle at ten metres: one
   * shot in four landed, and at thirty-five one in eight, for as long as the
   * fight went on and whoever was shooting. So the first shot moves it and
   * the second one is yours, which is something to do.
   */
  dodgeAgain: [0.9, 1.7],
  /**
   * A place marked for something to come down on: how long before it does it
   * gets out. Later than it could, because a ring round your feet is slower to
   * notice than something coming at your face.
   */
  getOut: 0.4,
  /** Something along the floor: how long before it arrives it jumps, and for. */
  hopAhead: 0.32,
  hopFor: 0.4,
  aceDodge: 0.55,

  /**
   * Fire discipline: seconds on the trigger, then seconds off it.
   *
   * Not a difficulty knob dressed up as one. Three machines holding their
   * triggers down put out more than anyone can answer, and worse, they put
   * it out CONSTANTLY — there is no moment in it to move, so the only thing
   * left to do is trade. The gap is where the game is: it is when you close,
   * when you break cover, when you line one up.
   *
   * And it has to be legible. A machine that stops firing and backs off is
   * telling you something you can use.
   */
  burst: [0.7, 1.6],
  rest: [1.0, 2.2],
  /** How much longer the gaps are at the gentlest setting. */
  restEase: 2.1,
  /**
   * The one that leads every fifth wave: longer bursts, and it CLOSES on
   * its reload instead of backing off it. Toughness alone made the same
   * fight last longer; this makes it a different fight.
   */
  aceBurst: 1.6,
  aceClose: 0.72,

  /** What is left of a burst, at the least, once the first of two has gone off. */
  followUp: 0.8,
  /** How long it leaves a bomb lying with nobody near it, in seconds. */
  givesUp: 4,

  /**
   * Below this much gravity, in m/s², what goes up has to be brought down.
   *
   * Between the Moon's 1.62 and the 15 of the lightest place with an
   * ordinary floor. Weightless is not on this scale at all: there is no down
   * to come back to there, and nothing that goes up is on its way anywhere.
   */
  floaty: 8,
  /**
   * The highest it lets itself get over what it is fighting, as a share of
   * the distance it wants, and never less than `roofLeast` metres.
   *
   * Seven tenths is forty-five degrees at the range it stands at: above
   * that, height is most of the distance, and a machine cannot be near and
   * high at once. The least is a whole hop on the Moon, so a machine that
   * fights up close still gets to make one.
   */
  roof: 0.7,
  roofLeast: 24,
  /** A flyer stops climbing here, as a share of the roof, and coasts the rest. */
  roofEase: 0.75,
  /** Further over you than this, in metres, and a hopper comes down first. */
  level: 5,
  /** How long a climb carries on once the thrust is off it, in seconds. */
  coast: 0.45,
};

/**
 * The hit flash: how hard the machine lights up when something lands on it.
 *
 * A hit that only moves a number on a bar is a hit nobody feels. This is
 * the cheapest honest answer — the machine itself reacts — and it scales
 * with the blow, so a gatling stipples and a magnum whites the thing out.
 *
 * `share` is the damage, as a fraction of the machine's own durability,
 * that lights it fully. Deliberately the same figure a stagger starts at:
 * a blow big enough to rock the machine is a blow big enough to see.
 */
const HIT_FLASH = {
  share: 0.34,
  /** Seconds to fall to about a third. Short: this is a flash, not a glow. */
  decay: 0.07,
  /**
   * Where it stops.
   *
   * Measured on screen rather than picked: the tone mapping saturates a
   * long way below 1, and anything past this is a white blob with no
   * machine left in it. At the cap the silhouette, the panel lines and the
   * plates are all still there — it just looks like it has been hit very
   * hard, which is the entire brief.
   */
  cap: 0.45,
  /** And the least a round of any size is worth. */
  least: 0.02,
  /** What it looks like when it is us, and when it is somebody else. */
  mine: 0xff6a5c,
  theirs: 0xfff0d0,
};

export class Robot {
  /**
   * @param {import('../core/Assembly.js').Assembly} assembly
   * @param {import('./World.js').World} world
   */
  constructor(assembly, world, opts = {}) {
    this.assembly = assembly;
    this.world = world;
    this.isPlayer = !!opts.isPlayer;
    /**
     * Who this machine fights for. Two on the same one cannot hurt each
     * other.
     *
     * Not the same question as `isPlayer`, which asks whose SCREEN this is.
     * Against the computer the two answers agree. Between four people they
     * do not: on each of the four computers a different one of them is the
     * player, so "both of these are not the player" made the other three
     * allies of each other, and a different three on every screen.
     */
    this.side = opts.side ?? (this.isPlayer ? 0 : 1);
    this.name = opts.name ?? assembly.name;
    /** The fight's replayable number stream, when it has one. */
    this.random = opts.random ?? null;

    /**
     * How often this machine's limbs are re-posed, in simulation steps.
     *
     * Posing a machine is the most expensive thing done per machine per
     * step, and a machine forty metres away gains nothing from a fresh
     * pose sixty times a second. Note what this is derived FROM: the
     * distance between two machines, which is part of the fight. It is
     * never derived from frame time or from where the camera happens to
     * be pointed, because both of those differ between one run and the
     * next — and the posed limbs decide where a shot leaves the barrel, so
     * anything that changes them changes the fight.
     */
    this.poseInterval = 1;
    this._poseCountdown = 0;

    this.rig = new Rig(assembly);
    this.stats = computeStats(assembly, this.rig);

    this.object3D = new THREE.Group();
    this.object3D.add(this.rig.root);
    this.rig.setEnergy(this.isPlayer ? ENERGY.mine : ENERGY.theirs);
    /** How far along its markings the light has run. */
    this._flow = 0;

    const rideHeight = Math.max(0.35, -this.rig.restLowestY);
    this.body = new ZMFBody(this.stats, world, { rideHeight });
    this.animator = new Animator(this.rig, this.stats);

    // Durability follows the core and the machine's weight, then whatever
    // the plates add to it.
    this.maxHp = Math.round(this.stats.durability * (1 + (this.stats.hpBonus ?? 0)));
    /** See `setToughness` and `setStout`. */
    this.toughness = 1;
    this.stout = 1;
    this.hp = this.maxHp;
    /** What its other plates do while a fight is going on, and what has been done to it. */
    this.gear = new Gear(this);
    this.weapons = new WeaponSystem(this);
    this.alive = true;
    /**
     * Set by the arena once it has thrown the wreck, so one death produces
     * one wreck however many frames it takes to be noticed. It has to be
     * cleared when the machine comes back — carried into the next life it
     * makes the next death silent: no wreck, no shake, and nothing told to
     * whatever is keeping score.
     */
    this.wrecked = false;
    /** The barrier a SHIELD plate puts up, while it lasts. */
    this.shield = null;
    /** How hard this machine's shots land. One unless a run says otherwise. */
    this.damageScale = 1;
    /** What a run has handed it. See setPerks. */
    this.perks = NO_PERKS;
    /** How much it was hurt this frame, 0..1 of its own hull. For the bones. */
    this.hurtThisFrame = 0;
    /** Which way it was hit since it was last posed, as long as that was hard. */
    this.jolt = new THREE.Vector3();
    /** And how far round that turned it, by which side of it was hit. */
    this.joltTurn = 0;
    /**
     * Damage this machine has taken in the last moment, kept just long
     * enough for a volley to land as one blow. See `_takeShock`.
     */
    this.shock = 0;
    this.rocked = 0;
    /** How brightly the machine is lit by whatever just hit it, 0..1-ish. */
    this.hitFlash = 0;
    /**
     * Blows taken since anyone last looked, for the read-out to turn into
     * marks. Drained by the field; capped, because a shotgun at point blank
     * is one event to the player however many pellets it was.
     */
    this.blows = [];
    this.radius = Math.max(1.0, this.stats.extent * 0.8);
    this._measureHitVolume();

    this._buildThrusterFx();
    this.body.reset(new THREE.Vector3(opts.x ?? 0, rideHeight, opts.z ?? 0));
    this.syncTransform();
  }

  get position() { return this.body.position; }
  get velocity() { return this.body.velocity; }

  /**
   * The standing column a round has to actually cross to hit this machine.
   *
   * `radius` — half the bounding diagonal — is the right figure for the
   * coarse questions: how far to stand off, how wide a blast reaches, when
   * two machines are in contact. It is the wrong one for a bullet. A seven
   * metre walker measures three and a half, so anything passing three
   * metres wide of it counted as a hit, and no amount of dodging could
   * change that.
   *
   * So a bullet is answered with a column instead: as tall as the machine
   * is TALL, and as thick as the machine has SUBSTANCE to be — the width of
   * a cylinder that would hold the same amount of solid material over the
   * same height. Measuring the bounding box instead reads whatever is
   * sticking out of it, so bolting a gun barrel onto each shoulder would
   * double the width of a machine that had not gained an inch of body.
   */
  _measureHitVolume() {
    const b = this.rig.bounds;
    const height = Math.max(0.2, b.max.y - b.min.y);
    const solid = Math.max(0.05, this.stats.solidVolume ?? 0.5);
    // Never wider than the machine itself, however dense it is. Measured
    // across the NARROWER of the two horizontal axes, so a machine is not
    // easier to hit from the side it happens to be broadest on.
    const widest = Math.max(0.35, Math.min(b.max.x - b.min.x, b.max.z - b.min.z) * 0.5);
    this.hitRadius = Math.min(widest, Math.max(0.35, Math.sqrt(solid / (Math.PI * height)) * HIT_COLUMN_SPREAD));
    // The column runs the height of the machine, its own caps taken off the
    // ends so a capsule is not taller than the thing it stands for.
    const top = b.max.y - this.hitRadius;
    const bottom = b.min.y + this.hitRadius;
    this.hitOffsetY = (top + bottom) / 2;
    this.hitHalfHeight = Math.max(0, (top - bottom) / 2);
  }

  _buildThrusterFx() {
    // Sized off the machine, and mounted behind it — a plume that swallows
    // the silhouette tells the player nothing.
    const k = Math.max(0.5, this.stats.extent * 0.24);
    this.fxScale = k;

    const geo = new THREE.ConeGeometry(0.22 * k, 1.5 * k, 10, 1, true);
    // Wide at the machine and coming to a point away from it, along -Z. It was
    // on backwards: every machine in the game that was moving had a pale
    // megaphone sticking out of its back, open end last. `_updateFx` turns it
    // round to whichever side of the machine the push is coming from.
    geo.translate(0, 0.75 * k, 0);
    geo.rotateX(-Math.PI / 2);
    const mat = burning(new THREE.MeshBasicMaterial({
      color: 0x8fdcff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const plume = new THREE.Mesh(geo, mat);
    plume.position.set(0, 0, -0.55 * k);
    this._exhaust = new THREE.Vector3(0, 0, -1);
    plume.frustumCulled = false;
    this.rig.root.add(plume);
    this.plume = plume;

    // There used to be a soft radial sprite here as well, sitting on the
    // machine's origin. It read as "the core block is glowing", which is not
    // what a thruster does — and now that BOOST plates throw their own flame,
    // a second nondescript bloom in the middle of the chassis only muddied
    // which parts were actually doing something. The plume is the exhaust.
  }

  setTarget(robot) {
    this.lockTarget = robot;
    this.body.setTarget(robot ? { position: robot.position, radius: robot.radius, velocity: robot.velocity } : null);
  }

  setLocked(on) {
    this.body.locked = on && !!this.lockTarget;
    if (this.body.locked && this.lockTarget) {
      this.body.setTarget({ position: this.lockTarget.position, radius: this.lockTarget.radius });
    }
  }

  update(input, dt) {
    if (!this.alive) return;
    if (this.shock > 0) {
      this.shock *= Math.exp(-dt / STAGGER.memory);
      if (this.shock < 1e-4) this.shock = 0;
      this.rocked = Math.min(this.rocked, Math.max(0,
        (this.shock - this.frame * STAGGER.threshold) / (this.frame * STAGGER.span)));
    }
    if (this.lockTarget) {
      // keep the tracked handle pointing at live data
      this.body.target = { position: this.lockTarget.position, radius: this.lockTarget.radius };
    }
    this.gear.update(input, dt);
    this.body.update(input, dt);
    this.gear.moved(dt);
    this.syncTransform();

    // Skipped steps are folded into the next one, so a machine posed every
    // third step still swings its legs at the right speed.
    this._poseSkipped = (this._poseSkipped ?? 0) + dt;
    if (--this._poseCountdown <= 0) {
      this._animate(this._poseSkipped);
      this._poseSkipped = 0;
      this._poseCountdown = Math.max(1, this.poseInterval | 0);
    }
    this._updateFx(dt);

    // World transforms are refreshed HERE, once, after the machine is posed
    // and before anything reads it. Everything downstream — where a muzzle
    // is, where a blade reaches, what the debris copies — used to force its
    // own full traversal of ~200 objects, several times per machine per
    // frame, all recomputing the same matrices.
    this.object3D.updateMatrixWorld(true);

    // Feet last, on fresh transforms. Only for machines posed every step:
    // one that is far enough away to pose every third step is far enough
    // away that nobody can see where its feet are.
    if (this.poseInterval <= 1 && this.body.env?.world?.surfaceAt) {
      this._surface ??= (x, z, y) => this.body.env.world.surfaceAt(x, z, y);
      this.animator.plantFeet(this._surface, this.body.env.grounded, dt);
    }
  }

  /** Bring world transforms up to date if nothing has this step. */
  refreshTransforms() {
    this.object3D.updateMatrixWorld(true);
    return this;
  }

  syncTransform() {
    this.object3D.position.copy(this.body.position);
    this.object3D.quaternion.copy(this.body.quaternion);
  }

  _animate(dt) {
    const b = this.body;
    _v.copy(b.velocity); _v.y = 0;

    let aimDir = null;
    if (b.locked && b.assist.hasTarget) {
      aimDir = _aim.copy(b.assist.aimPoint).sub(b.position);
      if (aimDir.lengthSq() > 1e-4) aimDir.normalize(); else aimDir = null;
    }
    // Nothing locked and firing anyway: the arm still comes up. A gun went
    // off at the end of an arm hanging by the machine's side.
    const shooting = !aimDir && this.weapons.shooting;
    if (shooting) aimDir = _aim.copy(b.aimForward);

    this.animator.update({
      dt,
      speed: b.speed,
      planarSpeed: _v.length(),
      grounded: b.env.grounded,
      airborne: b.airborneTime,
      velocity: b.velocity,
      bodyQ: this.object3D.quaternion,
      aimDir,
      locked: b.locked ? 1 : 0,
      shooting: shooting ? 1 : 0,
      thrust: b.inertia.thrustOutput,
      push: b.inertia.spool,
      jerk: b.inertia.jerkMag,
      stagger: b.stagger,
      staggerDir: b.staggerDir,
      downed: b.downed,
      landing: b.landing,
      dashSpeed: b.dashSpeed,
      dashes: b.dashes,
      dashDir: b.dashDir,
      stand: b.rideHeight,
      above: b.position.y - b.rideHeight - b.env.groundY,
      walkCap: b.groundSpeedCap,
      /** Giving ground with a target held: the legs skate, they do not walk. */
      retreat: b.retreat ?? 0,
      // What the machine is DOING, as opposed to where it is going. None of
      // this used to reach the animator, so no bone could react to a fight.
      boost: b.boostOutput,
      hp: this.maxHp > 0 ? this.hp / this.maxHp : 1,
      energy: b.energy,
      activeWeapon: this.weapons.active?.type ?? null,
      fired: this.weapons.firedThisFrame,
      cut: this.weapons.bladeGlow,
      cutT: this.weapons.swing.t,
      hurt: this.hurtThisFrame,
      jolt: this.jolt,
      joltTurn: this.joltTurn,
    });
    if (this.rig.rollers.length || this.rig.shines.length) {
      const dashed = b.dashes !== this._stepped;
      this._stepped = b.dashes;
      this.rig.cue = {
        fired: this.weapons.firedThisFrame,
        locked: !!this.lockTarget?.alive || this.weapons.shooting,
        landed: b.env.grounded > 0.5 && (b.touched > 3 || dashed),
        floor: b.position.y - (b.rideHeight ?? 1),
        velocity: b.velocity,
        boost: b.boostOutput ?? 0,
      };
    }
    // Read once and cleared: these are instants, and an instant that stays
    // true for two frames is a bone that fires twice for one event.
    this.weapons.firedThisFrame = false;
    this.hurtThisFrame = 0;
    this.jolt.set(0, 0, 0);
    this.joltTurn = 0;

    this.rig.updateRollers(dt);

    // Bob and lean are visual carriage only — the physics body never moves.
    this.rig.root.position.set(0, 0, 0);
    this.rig.root.quaternion.identity();
    this.animator.applyBodyCarriage(this.rig.root);
  }

  /**
   * How hard the light in its markings burns: up with the thrusters, and
   * guttering once it has a third of its hull left. A machine about to go
   * says so from across the field.
   */
  _power() {
    const push = 1 + (this.body.boostOutput ?? 0) * 0.9;
    const left = this.hp / Math.max(1, this.maxHp);
    if (left > 0.34) return push;
    const t = this.body.time;
    return push * (Math.sin(t * 31) * Math.sin(t * 17.3) > 0.15 ? 0.25 : 0.85);
  }

  /**
   * Which way out of the machine its exhaust goes: the other way from the way
   * it is being pushed. Handed out as `_exhaust`, in the machine's own axes.
   *
   * @returns {boolean} whether that is a different engine from the last one.
   */
  _pointExhaust(dt) {
    const { inertia, dashDir, dashFlash } = this.body;
    _v.copy(inertia.spool).addScaledVector(dashDir, dashFlash ?? 0);
    if (_v.lengthSq() < 0.01) return false;
    _v.normalize().negate();
    // Round to the other side is another engine lighting, not this one
    // swinging through the middle of the machine to get there.
    const other = _v.dot(this._exhaust) < 0.2;
    if (other) this._exhaust.copy(_v);
    else this._exhaust.lerp(_v, 1 - Math.exp(-14 * dt)).normalize();
    return other;
  }

  _updateFx(dt) {
    const relit = this._pointExhaust(dt);
    // The boost flame belongs to the plates that produce it, not to the
    // machine's general exhaust.
    this.rig.setBoostGlow(this.body.boostOutput ?? 0, Math.sin(this.body.time * 47) * 0.5 + 0.5, this._exhaust);
    this.rig.setPower(this._power(), this._flow += dt * (4 + (this.body.boostOutput ?? 0) * 14));

    if (this.hitFlash > 0) {
      this.hitFlash *= Math.exp(-dt / HIT_FLASH.decay);
      if (this.hitFlash < 1e-3) this.hitFlash = 0;
    }
    // Red for our own machine, hot white for anyone else's: which of those
    // two things just happened is the single most useful bit on the screen.
    this.rig.setHitFlash(this.hitFlash, this.isPlayer ? HIT_FLASH.mine : HIT_FLASH.theirs);

    const { thrustOutput: out, spool } = this.body.inertia;
    // Ahead it burns however slow it is going. Any other way it is a dash or
    // a boost that does, and a side-step is a side-step.
    const flat = Math.hypot(spool.x, spool.z);
    const thrown = Math.max(this.body.dashFlash ?? 0, flat * (this.body.boostOutput ?? 0));
    const amt = clamp01(out * 0.6 + Math.max(0, spool.z, thrown) * 0.9);
    const { plume } = this;
    if (relit) plume.material.opacity = 0;
    plume.material.opacity = damp(plume.material.opacity, amt * 0.42, 0.05, dt);
    plume.scale.set(0.7 + amt * 0.4, 0.7 + amt * 0.4, 0.6 + amt * 1.4);
    plume.position.copy(this._exhaust).multiplyScalar(0.55 * this.fxScale);
    plume.quaternion.setFromUnitVectors(_aft, this._exhaust);
  }

  /**
   * What a run has given this machine to keep, or null to take it all back.
   *
   * Always set whole and always measured against the machine as it was
   * BUILT, for the reason `setToughness` is: added on top of whatever was
   * there last time, the third one would be counting the first two again.
   * See Upgrades.js for what each figure means.
   */
  setPerks(perks = null) {
    const k = perks ?? NO_PERKS;
    this.perks = k;
    this.setDamageScale(k.damage);
    const before = this.maxHp;
    this.setToughness(k.hull);
    // Thicker plate arrives with the plate on it.
    if (this.maxHp > before) this.hp += this.maxHp - before;
    this.body.energyCapacity = (this.stats.energyCapacity ?? 1) * k.energy;
    return this;
  }

  /** Reload every magazine and drop the blades. Used on respawn. */
  rearm() { this.weapons.reset(); return this; }

  /**
   * Plant the machine while a beam is lit.
   *
   * The body knows nothing about weapons and should not — it is the layer
   * underneath them. So the robot, which owns both, tells it.
   */
  syncBrace(dt) {
    const want = this.weapons?.beaming ? 1 : 0;
    const b = this.body;
    if (!b) return this;
    // On quickly and off slowly: a brace that let go the instant the
    // trigger came up would snap the nose round at exactly the moment the
    // player is looking to see whether the shot landed.
    const rate = want > b.bracing ? 14 : 4;
    b.bracing += (want - b.bracing) * Math.min(1, rate * dt);
    return this;
  }

  /**
   * Scale how much punishment this machine takes before it comes apart.
   *
   * Always measured against the durability it was BUILT with, never against
   * whatever it was set to last time: applied to the current figure, a
   * machine reused across ten waves would end up ten multipliers tough.
   */
  /**
   * How hard this machine's shots land, as a multiplier.
   *
   * For opponents this is a run's difficulty. The player's is moved only by
   * something they chose to pick up (see `setPerks`), never by the setting:
   * that is meant to say what you are up against, not to quietly re-tune the
   * guns you built.
   */
  setDamageScale(scale = 1) {
    this.damageScale = Math.max(0, scale);
    return this;
  }

  setToughness(scale = 1) {
    this.baseMaxHp = this.baseMaxHp ?? this.maxHp;
    this.toughness = scale;
    this.maxHp = Math.max(1, Math.round(this.baseMaxHp * scale * this.stout));
    this.hp = Math.min(this.hp, this.maxHp);
    return this;
  }

  /**
   * How many times over it can take what it was built to, and nothing else.
   *
   * Toughness makes a harder machine: more to get through, and more to rock.
   * This is for one that has to last longer without being hit any less. Five
   * times the hull by the other road is a machine nothing ever staggers, and a
   * fight where being shot is a number going down.
   */
  setStout(times = 1) {
    const left = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    this.stout = Math.max(0.01, times);
    this.setToughness(this.toughness);
    this.hp = Math.min(this.maxHp, this.maxHp * left);
    return this;
  }

  /** The hull a blow is felt against, however much of it there is behind. */
  get frame() { return this.maxHp / this.stout; }

  /** Give it back a share of its hull. Returns what that came to. */
  mend(share) {
    if (!this.alive || !(share > 0)) return 0;
    const was = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * share);
    return this.hp - was;
  }

  /**
   * @param {number} n
   * @param {THREE.Vector3|null} from where it landed
   * @param {{type: string, range: number}|null} by what did it, and from how
   *   far. Optional: a collision and a falling block have no weapon behind
   *   them, and neither needs one.
   * @returns {number} what it came to, with everything the machine is fitted
   *   with taken off it, for whoever has to say how much that was
   */
  damage(n, from = null, by = null) {
    if (!this.alive) return 0;
    if (n > 0) {
      n = this.gear.takes(n, from, by);
      this.gear.since.hurt = 0;
    }
    const came = n;
    if (by && n > 0) this._logHurt(by, n);
    // Remembered for one frame so a bone can flinch. Measured against this
    // machine's own hull, so a graze on a siege frame is a graze.
    if (n > 0 && this.maxHp > 0) {
      this.hurtThisFrame = Math.max(this.hurtThisFrame, Math.min(1, (n / this.frame) * 6));
    }
    // A raised barrier takes the hit first, and only what it cannot absorb
    // reaches the machine. It breaks when it runs out rather than lingering
    // at zero, so "the shield is up" always means it is doing something.
    if (this.shield && n > 0) {
      const taken = Math.min(this.shield.hp, n);
      this.shield.hp -= taken;
      n -= taken;
      if (this.shield.hp <= 0) this.shield = null;
      if (n <= 0) return came;
    }
    if (n > 0) n = this.gear.hurt(n, by);
    if (n > 0 && this.hp - n <= 0 && this.gear.saves()) n = 0;
    this.hp = Math.max(0, this.hp - n);
    // The flash goes on whether or not the blow was heavy enough to rock
    // the machine: a light round still has to LOOK like it connected, or
    // held fire reads as firing into thin air.
    this.hitFlash = Math.min(
      HIT_FLASH.cap,
      // Never nothing. By its share of the hull alone a rifle round into the
      // biggest machine there is came to a thirtieth of a flash.
      //
      // `glare` is for what lands ten times a second: a flash that never goes
      // out is a machine painted white, and the shape of it is gone.
      this.hitFlash + Math.max(
        n >= 1 ? HIT_FLASH.least * (by?.glare ?? 1) : 0, (n * (by?.glare ?? 1)) / Math.max(1, this.frame * HIT_FLASH.share),
      ),
    );
    // Lit HERE, not on the next step's effects pass. Damage is resolved
    // after every machine has already been posed, so leaving it to the pass
    // that decays it put the flash one frame behind the round that caused
    // it — and one frame is the whole of it.
    this.rig.setHitFlash(this.hitFlash, this.isPlayer ? HIT_FLASH.mine : HIT_FLASH.theirs);
    if (this.blows.length < 8) {
      this.blows.push({
        damage: n,
        from: from ? from.clone() : null,
        // Which way it was going, for the ones that know.
        along: by?.dir ? by.dir.clone().normalize() : null,
        fatal: this.hp <= 0,
      });
    }
    if (this.hp > 0) {
      this._takeShove(n * (by?.heft ?? 1), from, by?.dir ?? null);
      this._takeShock(n * (by?.heft ?? 1), from, by?.dir ?? null);
    }
    this._wearJoint(n, from);
    if (this.hp <= 0) {
      this.alive = false;
      // The wreck is produced by the caller, which owns the debris pool; all
      // this has to do is stop being a machine.
      this.object3D.visible = false;
      this.shield = null;
      this.weapons.reset();
      this.rig.setBoostGlow?.(0);
      this.rig.setBladeGlow?.(0);
      by?.by?.gear?.killed?.();
    }
    return came;
  }

  /**
   * Damage remembered for a moment, and turned into a stagger once enough
   * of it has landed at once.
   *
   * Accumulated rather than judged shot by shot, because a shotgun arrives
   * as nine pellets and ought to land as one blow — nine separate hits, none
   * of them individually heavy, would rock the machine not at all. The
   * memory is short, so a stream of small rounds settles well below the
   * threshold: held fire is meant to whittle a machine down, not to hold it
   * still while it happens.
   *
   * Measured against this machine's own durability, so the same round folds
   * a light frame and barely troubles a heavy one.
   */
  /**
   * What has been taking pieces off this machine, and from how far.
   *
   * The result screen showed stage, wave, kills, time and score — how the
   * run went. It said nothing about how it ENDED, and "what killed me" is
   * the question that decides what to change about the machine: being shot
   * from across the arena and being walked up to are different problems
   * with different answers, and the screen gave the same silence to both.
   *
   * Kept as a running total per weapon rather than a list of every hit: a
   * twenty-wave run takes thousands of them, and the answer wanted is
   * "mostly missiles, mostly from a long way off", not a ledger.
   *
   * @param {{type: string, range: number}} by
   * @param {number} n
   */
  _logHurt(by, n) {
    this.hurtLog ??= new Map();
    let row = this.hurtLog.get(by.type);
    if (!row) {
      row = { type: by.type, damage: 0, hits: 0, reach: 0 };
      this.hurtLog.set(by.type, row);
    }
    row.damage += n;
    row.hits += 1;
    // Distance weighted by how hard the hit was, so "from how far" answers
    // about the damage rather than about the number of times something
    // clipped you from the far side of the map.
    row.reach += (by.range ?? 0) * n;
    return this;
  }

  /**
   * Forget what has been hurting it.
   *
   * A run's worth, not a session's: this accumulates across the three
   * lives on purpose — being shot down twice by the same thing is the
   * finding — and across two runs by accident, which showed the first
   * run's damage inside the second run's result.
   */
  clearHurtLog() {
    this.hurtLog?.clear();
    return this;
  }

  /**
   * What hurt this machine, worst first.
   *
   * @returns {{type: string, damage: number, hits: number, range: number}[]}
   */
  hurtBreakdown() {
    if (!this.hurtLog?.size) return [];
    return [...this.hurtLog.values()]
      .map((r) => ({
        type: r.type,
        damage: r.damage,
        hits: r.hits,
        range: r.damage > 0 ? r.reach / r.damage : 0,
      }))
      .sort((a, b) => b.damage - a.damage);
  }

  _takeShock(n, from = null, along = null) {
    if (!(n > 0)) return 0;
    this.shock += n;
    const gate = this.frame * STAGGER.threshold;
    if (this.shock < gate) return 0;
    // Measured in full staggers, and NOT clamped: past 1 the body turns the
    // surplus into lift and throws the machine instead of rocking it. A cap
    // here made a magnum and a sniper round through the chest feel the same.
    //
    // Only what this adds to what it has been rocked by already. It was spent
    // the moment it passed the gate, so the fourth of nine pellets went over
    // by a hair, was a twitch, and the other five started again from nothing:
    // a whole shotgun in the chest rocked a machine a twentieth of the way.
    const all = (this.shock - gate) / (this.frame * STAGGER.span);
    const had = this.rocked;
    if (all - had < 0.01) return 0;
    this.rocked = all;
    this.stagger(all, from, along, had);
    this.gear.rocked();
    return all;
  }

  /**
   * Carried along by a round, and bent back by it.
   *
   * Along the way the ROUND was going when it is known. What is known of
   * where it landed is the point on its line nearest the middle of the
   * machine, and "away from that" is as much as thirty degrees off to one
   * side of a shot that went straight in.
   */
  _takeShove(n, from, along = null) {
    if (along) _knock.copy(along);
    else if (from) _knock.copy(this.position).sub(from);
    else return 0;
    const dv = this.body.applyShove(n, _knock);
    if (!(dv > 0)) return 0;
    const hard = Math.min(1, (dv / SHOVE.full) * 1.5);
    _knock.y *= 0.5;
    if (_knock.lengthSq() > 1e-8) this.jolt.addScaledVector(_knock.normalize(), hard).clampLength(0, 1);
    if (from) {
      const side = ((from.z - this.position.z) * _knock.x - (from.x - this.position.x) * _knock.z)
        / Math.max(0.5, this.hitRadius ?? this.radius);
      this.joltTurn = Math.max(-1, Math.min(1, this.joltTurn + side * hard));
    }
    return dv;
  }

  /**
   * Rock the machine away from `from` — the point the blow came from, if
   * anything knows it.
   *
   * Along the way the blow was going, if anything knows that either. See
   * `_takeShove`.
   */
  stagger(power, from = null, along = null, had = 0) {
    if (!this.alive || !(power > 0)) return this;
    if (along) _knock.copy(along);
    else if (from) _knock.copy(this.position).sub(from);
    else _knock.copy(this.body.forward).negate();
    if (_knock.lengthSq() < 1e-8) _knock.copy(this.body.forward).negate();
    this.body.applyStagger(power, _knock, had);
    return this;
  }

  /**
   * Mark the joint a round landed on.
   *
   * Bones have always had a hitbox and it has always meant nothing: a leg
   * could be shot to pieces and the machine walked exactly as it had. A worn
   * joint drives less hard and travels less far, so "aim for the legs" is
   * finally a thing a player can do on purpose.
   *
   * Nearest joint to the impact, within a bone's length or so. A round into
   * the middle of the torso wears nothing, which is right — that is armour,
   * and armour is what hit points are for.
   */
  _wearJoint(n, from) {
    if (!from || !(n > 0) || this.maxHp <= 0) return this;
    const joints = this.rig?.joints;
    if (!joints?.length) return this;
    let best = null;
    let bestD = WEAR_REACH * WEAR_REACH;
    for (const node of joints) {
      const d = node.joint.getWorldPosition(_wear).distanceToSquared(from);
      if (d < bestD) { bestD = d; best = node; }
    }
    if (!best) return this;
    // Capped short of seized: a joint that stops entirely reads as a broken
    // game rather than as a damaged machine.
    best.wear = Math.min(WEAR_CAP, (best.wear ?? 0) + (n / this.maxHp) * 2.4);
    return this;
  }

  /**
   * Put it back together at `position`, whole and reloaded.
   *
   * @param {THREE.Vector3} position
   * @param {THREE.Vector3|null} [facing] which way to look; a direction
   */
  revive(position, facing = null) {
    for (const node of this.rig?.joints ?? []) node.wear = 0;
    this.hp = this.maxHp;
    this.gear.reset();
    this.alive = true;
    this.wrecked = false;
    this.shock = 0;
    this.rocked = 0;
    this.hitFlash = 0;
    this.blows.length = 0;
    this.rig.setHitFlash(0);
    this.object3D.visible = true;
    /**
     * Face the middle, unless told otherwise.
     *
     * Every arena in this game is centred on the origin, so "the middle" is
     * a fact rather than a parameter. Without this every machine woke up
     * pointing at +Z whichever corner it was standing in, and three of the
     * four opened a fight looking at the wall behind them.
     */
    const at = position ?? this.position;
    this.body.reset(
      position ?? this.position.clone(),
      facing ?? _face.set(-at.x, 0, -at.z),
    );
    this.rearm();
    // Stand it up straight again. Nothing about the life it just lost
    // should follow it into the next one.
    this.animator.reset();
    this._poseCountdown = 0;
    this._poseSkipped = 0;
    this.poseInterval = 1;
    this.syncTransform();
    this.object3D.updateMatrixWorld(true);
    return this;
  }

  dispose() {
    this.rig.dispose();
    this.object3D.removeFromParent();
  }
}

// ============================================================
//  SyntheticInput : quacks like InputManager, driven by code.
// ============================================================

export class SyntheticInput {
  constructor() {
    this.move = new THREE.Vector3();
    this.look = { yaw: 0, pitch: 0 };
    this.intensity = 0;
    this.dash = null;
    this.held = new Set();
    this.justPressed = new Set();
  }

  /** Normalised 0..1 deflection, matching InputManager's contract. */
  get lookMagnitude() { return Math.min(1, Math.hypot(this.look.yaw, this.look.pitch) / 6); }
  hold(a, on) { if (on) this.held.add(a); else this.held.delete(a); }
  press(a) { this.justPressed.add(a); this.held.add(a); }
  isDown(a) { return this.held.has(a); }
  wasPressed(a) { return this.justPressed.has(a); }
  endFrame() { this.justPressed.clear(); }
}

// ============================================================
//  A deliberately readable opponent: orbit, close, break, repeat.
//  Its job is to give the assist controller something worth predicting.
// ============================================================

/**
 * How a machine uses its guns, as distinct from where it stands.
 *
 * Four opponents that differ only in preferred range are one opponent seen
 * from four distances: the shooting is identical, so nothing about them has
 * to be learned separately. A habit is a rule the player can WATCH and
 * answer — and each of these is one line of gate on the same trigger.
 *
 *   steady  fires whenever it is facing you and you are in reach
 *   closer  will not fire until it is right on top of you
 *   salvo   winds up long, then empties for a long time
 *   peak    only at the top of its hop, when it is not climbing or falling
 *   planted puts its feet down and stays there for as long as it is shooting
 */
export const HABITS = {
  steady: {},
  /** Comes in first. Its answer to being shot at on the way is to keep coming. */
  closer: { within: 1.15 },
  /** Long gaps, long bursts. Get behind something or take all of it. */
  salvo: { burst: 2.1, rest: 1.5 },
  /** Fires at the top, so its rhythm is visible from across the arena. */
  peak: { atPeak: 3.5 },
  /** Stops where it is to shoot, and does not get out of the way while it does. */
  planted: { burst: 1.7, rest: 1.3, stands: true },
};

export class SimpleAI {
  constructor(robot, opts = {}) {
    this.robot = robot;
    this.input = new SyntheticInput();
    this.random = robot.random ?? null;
    this.preferredRange = opts.range ?? 26;
    this.style = opts.style ?? 'orbit';   // orbit | rusher | flyer
    /** How it shoots, as opposed to where it stands. See HABITS. */
    this.habit = HABITS[opts.habit] ? opts.habit : 'steady';
    /**
     * The one that leads every fifth wave.
     *
     * It used to be an ordinary machine with 2.4x the hit points, which
     * makes the same fight last longer rather than making it a different
     * fight. Toughness is the weakest axis there is. What this one has
     * instead is a habit worth reading: it does NOT give you the free
     * window every other machine gives you while it reloads — it uses that
     * time to close.
     */
    this.ace = !!opts.ace;
    /** Where on the rack each of them is. See `arm`. */
    this.main = 0;
    this.lead = -1;
    /** How often it presses in one burst, with something that goes off once a press. */
    this.taps = 1;
    /**
     * How hard it presses, 0..1. Only the GAPS between bursts move with it.
     *
     * Not its damage and not its aim — a wave that hits softer teaches the
     * wrong lesson about what a round costs, and one that misses on purpose
     * teaches nothing at all. What an early wave gives you is TIME: room to
     * move between bursts, and a run that ramps by taking that room away.
     */
    this.aggression = clamp01(opts.aggression ?? 1);
    // Drawn once and kept, so restarting the match puts this machine back
    // into the same rhythm it started with rather than a new one.
    this.startT = this.random ? this.random.unit() * 10 : 0;
    this.startPhase = this.random ? this.random.unit() * Math.PI * 2 : 0;
    this.reset();
  }

  /** Back to the state it was built in. */
  /**
   * Draw this machine's rhythm again, from a stream the caller controls.
   *
   * `reset` deliberately does NOT do this — restarting a match should put a
   * machine back into the rhythm it had rather than give it a new one. But
   * that rhythm has to have come from the fight's own seed, and a brain
   * built during `load` drew it from a generator still seeded off the
   * clock. `restart` calls this once it has reseeded, so the whole fight is
   * a function of its seed and a recording plays back what was recorded.
   */
  reseed(random) {
    if (!random) return this;
    this.random = random;
    this.startT = random.unit() * 10;
    this.startPhase = random.unit() * Math.PI * 2;
    return this;
  }

  reset() {
    this.t = this.startT;
    this.phase = this.startPhase;
    this.jinkTimer = 0;
    this.jinkDir = 1;
    this.burstTimer = 0;
    this.firing = false;
    this.aiming = false;
    this.dodgeWait = 0;
    /** How much longer it is holding itself off the floor, over something. */
    this.over = 0;
    /** Which way this beat of the hop goes: up, down, or 0 between beats. */
    this.beat = 0;
    /** Reaching for the other one: `lead` until it has gone off. */
    this.leading = false;
    this.had = 0;
    this.pressed = 0;
    this.input.move.set(0, 0, 0);
    this.input.intensity = 0;
    return this;
  }

  /**
   * What it fights with, and what it uses first when it has it.
   *
   * One gun was all any of them had, and some are not worth having alone: a
   * wall, a mark, a way of getting behind somebody. Those come out at the top
   * of a burst, go off once, and the rest of the burst is the other one. So it
   * is always the same two in the same order, and seeing the first of them is
   * being told about the second.
   *
   * @param {number} main where it is on the rack
   * @param {number} [lead] and the other, or -1
   * @param {number} [taps] how often it presses in one burst
   */
  arm(main, lead = -1, taps = 1) {
    this.main = Math.max(0, main);
    this.lead = lead;
    this.taps = taps;
    this.leading = false;
    this.robot.weapons.select(this.main);
    return this;
  }

  /** The other one is in, and loaded, and not on its way out already. */
  _leadReady() {
    const s = this.lead >= 0 ? this.robot.weapons.slots[this.lead] : null;
    return !!s && !this.leading && s.ammo > 0 && s.reloadT <= 0 && s.cooldown <= 0;
  }

  _take(slot) {
    this.leading = slot === this.lead;
    this.had = this.robot.weapons.select(slot)?.ammo ?? 0;
  }

  /**
   * @param {THREE.Vector3} playerPos
   * @param {number} dt
   * @param {object} [ctx] the arena's shared things: what it shoots WITH,
   *   what it can hit, and what draws the result. Without them the machine
   *   still manoeuvres — it just cannot pull a trigger, which is exactly
   *   what it did for the whole of this game's life so far.
   */
  update(playerPos, dt, ctx = null) {
    const r = this.robot;
    const inp = this.input;
    this.t += dt;

    _v.copy(playerPos).sub(r.position);
    const range = _v.length();
    _v.y = 0;
    // Reused rather than cloned: this runs for every machine, every step.
    const flat = _flat.copy(_v);
    if (flat.lengthSq() > 1e-4) flat.normalize(); else flat.set(0, 0, 1);

    // face roughly toward the player
    const fwd = r.body.forward;
    const cross = fwd.x * flat.z - fwd.z * flat.x;
    inp.look.yaw = THREE.MathUtils.clamp(-cross * 2.4, -1, 1) * 2.6;   // rad/s
    // And hold the nose level. A cut turns the whole machine to what it is
    // cutting, up or down as well as round, and once it is off the floor
    // nothing turns it back. Left there, TICK lit its boost with the nose
    // thirty-four degrees up and rode it to the ceiling, where it spent four
    // fifths of a fight. Read off the aim, which keeps the tilt while the feet
    // are down and the chassis is held flat; it is exactly nought on a machine
    // that has never cut anything.
    inp.look.pitch = THREE.MathUtils.clamp(-r.body.aimForward.y * 2.4, -1, 1) * 2.6;

    // approach / retreat along the range error, strafe for the rest
    this.jinkTimer -= dt;
    if (this.jinkTimer <= 0) {
      const rng = this.random;
      this.jinkTimer = rng ? rng.range(0.7, 2.1) : 1.4;
      this.jinkDir = rng ? rng.sign() : 1;
    }

    // Two habits on top of the orbit, both meant to be LEARNABLE rather
    // than clever. A player has to be able to see what a machine is doing
    // and answer it; an opponent that surprises you at random is not
    // difficulty, it is noise.
    //
    //   reloading  -> back off while it is defenceless
    //   hurt       -> back off, and mean it
    const reloading = r.weapons.dry || this.firing === false;
    const hurt = r.hp < r.maxHp * AI.hurtAt;
    // The ace closes on its reload instead of backing off it. Every other
    // machine hands you a window there; this one turns the window into the
    // reason it is suddenly much nearer than it was.
    const backoff = this.ace ? AI.aceClose : AI.reloadBackoff;
    // No further off than what is in its hand is any use from. Those with a
    // blade or a hammer were told twelve metres, and a blade went off at five
    // and a hammer at eleven: they stood and looked at you, and cut only when
    // they had slid in too far.
    const wants = Math.min(this.preferredRange, this._reach() * AI.standIn || Infinity) * (reloading ? backoff : 1)
      * (hurt && !this.ace ? AI.hurtBackoff : 1);

    const err = (range - wants) / Math.max(1, wants);
    const drive = THREE.MathUtils.clamp(err * 1.6, -1, 1);
    const strafe = this.jinkDir * (0.55 + Math.sin(this.t * 1.7 + this.phase) * 0.45);

    inp.move.set(strafe, 0, drive);
    inp.intensity = Math.min(1, inp.move.length());

    // A round with its name on it. The player's own answer to being shot
    // at is to dash sideways, and an opponent that never does it is an
    // opponent that has not been taught the game it is in.
    this.dodgeWait = Math.max(0, (this.dodgeWait ?? 0) - dt);
    // Its feet are down and it is staying there. That is the time to hit it.
    const stands = !!HABITS[this.habit]?.stands && this.firing && r.body.env.grounded > 0.5
      && range < this._reach() * 0.95;
    if (stands) { inp.move.set(0, 0, 0); inp.intensity = 0; }
    if (this.dodgeWait === 0 && !stands && this._threatened(ctx)) {
      const [lo, hi] = AI.dodgeAgain;
      this.dodgeWait = (this.random ? this.random.range(lo, hi) : (lo + hi) / 2)
        * (this.ace ? AI.aceDodge : 1);
      // One that can send it back does not have to get out of its way.
      if (this._leadReady() && r.weapons.slots[this.lead].meta.parry && ctx?.enemyFire !== false) this._take(this.lead);
      else inp.dash = { dir: new THREE.Vector3(this.jinkDir, 0, 0), t: this.t };
    }

    inp.hold('up', false);
    if (this.style === 'flyer') {
      inp.hold('up', r.position.y < 16 || Math.sin(this.t * 0.6) > 0.2);
    } else if (this.style === 'rusher') {
      // To get there with. One that is backing off to reload does it on foot.
      inp.hold('boost', range > this.preferredRange * 1.4 && drive > 0);
      if (Math.sin(this.t * 1.1) > 0.94) inp.press('up');
    } else if (Math.sin(this.t * 0.9 + this.phase) > 0.93) {
      inp.press('up');
    }
    if (this.dodgeWait === 0 && this._sweptAt(ctx)) {
      const [lo, hi] = AI.dodgeAgain;
      this.dodgeWait = (this.random ? this.random.range(lo, hi) : (lo + hi) / 2) * 0.6;
      inp.press('up');
      this.over = AI.hopFor;
    }
    this.over = Math.max(0, (this.over ?? 0) - dt);
    if (this.over > 0) inp.hold('up', true);
    // A second jump is taken on the way down from the first.
    if (r.gear.hops > 0 && r.body.env.grounded < 0.2 && r.body.velocity.y < -3) inp.press('up');
    const g = r.body.world.gravity;
    if (g > 0 && g < AI.floaty) this._comeDown(playerPos);

    r.update(inp, dt);
    this._shoot(ctx, range, flat, dt);
    inp.endFrame();
  }

  /**
   * Take the hop it was about to make, or come down from the last one.
   *
   * The rhythms in `update` are written for a place where letting go of the
   * thrust is the same as coming down: up for a moment, and the floor is
   * there again two seconds later. On the Moon the drag settles a fall at a
   * metre a second, so a hop of twenty-two metres takes twenty seconds to
   * come back from and the next one starts seven seconds in. Each was stacked
   * on the one before. Alone, for ninety seconds, against somebody on the
   * ground: MITE wants to be at 26 m and was at 80, POGO wants 46 and was at
   * 105, and PIP got to 202 m up.
   *
   * Skipping the hop is not enough. A machine leaning into a strafe gets a
   * little lift out of its own thrust, and against this gravity a little is
   * all of it: at ninety metres it hung there with nobody asking it to climb.
   * So it pushes DOWN, on the beat it would have hopped on. The hop itself is
   * left whole, and so is the long float at the top of it, because that is
   * what the place is for.
   *
   * @param {THREE.Vector3} target
   */
  _comeDown(target) {
    const r = this.robot;
    const inp = this.input;
    // Where it is about to top out, over what it is fighting.
    const over = r.position.y + r.body.velocity.y * AI.coast - target.y;
    const roof = Math.max(AI.roofLeast, this.preferredRange * AI.roof);
    const tooHigh = over > roof;
    let up = inp.isDown('up');
    let down = tooHigh;
    if (this.style === 'flyer') {
      up = up && over < roof * AI.roofEase;
    } else {
      // Settled once a beat and kept for all of it. Asked every step, a hop
      // was over `level` four steps after it left the floor and spent the rest
      // of its own beat being pushed back down: eight metres, not twenty-two.
      if (!up) this.beat = 0;
      // Over what it is fighting, or off its own floor, whichever is more. On
      // the way down where it is going is the floor, and something light
      // enough took off again from nine metres up.
      else if (!this.beat) {
        const high = Math.max(over, r.position.y - r.body.rideHeight - r.body.env.groundY);
        this.beat = high > AI.level && !(r.body.grounded > 0.5) ? -1 : 1;
      }
      up = this.beat > 0 && !tooHigh;
      down ||= this.beat < 0 && over > 0;
    }
    if (!up) {
      inp.hold('up', false);
      inp.justPressed.delete('up');
    }
    inp.hold('down', down);
  }

  /**
   * Pull the trigger, if there is anything to pull it at.
   *
   * The rule is deliberately blunt: face the target, be inside the reach of
   * whatever is in hand, and fire. It does not lead, it does not pick its
   * moment — the WEAPON leads (see `WeaponSystem.muzzle`) and the weapon
   * decides how fast it can go off again.
   *
   * What makes it fair is the same thing that makes the player's shots
   * fair: the rounds are slow, the lock aims short of the intercept, and a
   * machine that keeps moving is missed. Being shot at is what all of that
   * was built for.
   */
  _shoot(ctx, range, toTarget, dt) {
    const r = this.robot;
    if (!ctx?.projectiles || !r.alive) return;
    if (ctx.enemyFire !== false) {
      r.gear.act({ projectiles: ctx.projectiles, targets: ctx.targets ?? [ctx.target], lockTarget: ctx.target }, dt);
    }
    if (!r.weapons.hasWeapons || !r.alive) return;
    // Free play can switch the shooting off: trying out a walk cycle while
    // being shot at is two jobs at once. Everything else about the machine
    // carries on — it still closes, still circles, still takes cover.
    if (ctx.enemyFire === false) { this.firing = false; this.aiming = false; return; }
    const target = ctx.target;
    if (!target?.alive) return;

    // Facing it, roughly. A machine that fires over its shoulder while
    // running away reads as a bug however correct the maths is.
    const facing = r.body.forward.dot(toTarget);
    // It has gone off, so back to what this one fights with, while the trigger
    // is still down.
    const slot = r.weapons.active;
    if (this.leading && (slot.ammo < this.had || slot.reloadT > 0)) {
      this._take(this.main);
      this.firing = true;
      this.burstTimer = Math.max(this.burstTimer, AI.followUp);
    }
    const reach = this._reach();
    const habit = this.leading ? HABITS.steady : HABITS[this.habit] ?? HABITS.steady;

    // Where the habit gates the trigger. Each of these is something a
    // player can see happening and answer, rather than a hidden number.
    let allowed = range < reach;
    // A machine that will not shoot until it is on top of you: crossing the
    // ground between you is its whole plan, and interrupting that is yours.
    if (allowed && habit.within) allowed = range < this.preferredRange * habit.within;
    // And one that only fires at the top of its arc, so its rhythm can be
    // read from the other side of the arena.
    if (allowed && habit.atPeak) allowed = Math.abs(r.body.velocity.y) < habit.atPeak;
    const able = facing > AI.facing && allowed;

    // On the trigger, then off it. See AI.burst.
    this.burstTimer -= dt;
    if (this.burstTimer <= 0) {
      this.firing = !this.firing;
      const [lo, hi] = this.firing ? AI.burst : AI.rest;
      const ease = this.firing ? 1 : lerpN(AI.restEase, 1, this.aggression);
      // A long wind-up and a long burst is a different problem from a
      // steady patter, even at the same rounds per minute.
      const shape = this.firing
        ? (habit.burst ?? 1) * (this.ace ? AI.aceBurst : 1)
        : (habit.rest ?? 1) * (this.ace ? 1 / AI.aceBurst : 1);
      this.burstTimer = (this.random ? this.random.range(lo, hi) : (lo + hi) / 2) * ease * shape;
      this.pressed = 0;
      if (!this.firing) { if (this.leading) this._take(this.main); }
      else if (this._leadReady()) {
        // Not the one for sending things back: that one waits for something.
        const { meta } = r.weapons.slots[this.lead];
        if (!meta.parry && range < weaponReach(meta, r.radius, AI.contactReach)) this._take(this.lead);
      }
    }
    // With one in hand that has to be up before it is hit, now is when.
    const now = this.leading && !!r.weapons.active.meta.parry;
    const firing = now || (able && this.firing && this._worthPressing(ctx));
    /** True while this machine is actually shooting at you — the HUD reads it. */
    this.aiming = firing;

    // Off it for a step and down again, where one press is one shot and it has
    // more than one to give.
    const held = r.weapons.active;
    const again = firing && !held.armed && !held.meta.auto && !(held.wind > 0) && !(held.left > 0)
      && held.cooldown <= 0 && held.reloadT <= 0 && this.pressed + 1 < this.taps;
    if (again) this.pressed++;

    r.syncBrace?.(dt);
    r.weapons.update({
      firing: firing && !again,
      aimPoint: target.position,
      lockTarget: target,
      // Goes in, but not from across the room. See MELEE.
      keen: MELEE.other,
      projectiles: ctx.projectiles,
      targets: ctx.targets ?? [target],
      effects: ctx.effects ?? null,
      feedback: ctx.feedback ?? null,
    }, dt);
  }

  /**
   * Is a round about to arrive?
   *
   * Only the ones actually pointed here: the closest approach of where the
   * round is going over the next half second, against where this machine
   * is. A machine that dodged everything in flight would twitch constantly
   * and read as broken; one that dodges what is aimed at it reads as
   * paying attention.
   *
   * Deliberately without prediction of its own movement. It is answering
   * "that one is going to hit me", which is the same thing the player sees.
   */
  _threatened(ctx) {
    const pool = ctx?.projectiles?.pool;
    if (!pool || this.robot.body.dashCooldown > 0) return false;
    const me = this.robot.position;
    for (const s of pool) {
      if (s.life <= 0 || !s.owner || s.owner === this.robot) continue;
      if (sameSide(s.owner, this.robot)) continue;
      _v.copy(s.mesh.position).sub(me);
      // The two that are not on their way to anywhere: a ring round its feet,
      // about to be a column of light, and something that has hold of it. Both
      // of them are what a dash is for. See Rounds.js.
      if (s.act === 'orbital') {
        if (s.stage === 0 && s.after < AI.getOut
          && Math.hypot(_v.x, _v.z) < s.spec.wide + this.robot.hitRadius) return true;
        continue;
      }
      if ((s.act === 'vortex' && s.stage === 1 && _v.length() < s.spec.reach * 0.7)
        || (s.act === 'anchor' && s.stage === 1 && s.target === this.robot)) return true;
      // And more that are a matter of where you are: stuck to you and ticking,
      // about to land, or already burning.
      if (s.act === 'timebomb' && s.stage === 1 && s.target === this.robot && s.after < AI.shakeOff) return true;
      if (s.act === 'hammer' && s.stage === 1 && _v.length() < s.spec.wide + 6) return true;
      if (s.act === 'napalm' && s.stage === 1 && Math.hypot(_v.x, _v.z) < s.spec.wide + 1) return true;
      if (s.act === 'lance' && _v.length() < 16) return true;
      const closing = -_v.dot(s.velocity) / Math.max(1e-3, s.velocity.lengthSq());
      if (closing <= 0 || closing > AI.seeAhead) continue;
      // Where it will be at its nearest, and how near that is.
      _flat.copy(s.mesh.position).addScaledVector(s.velocity, closing);
      if (_flat.distanceTo(me) < AI.dodgeWithin + this.robot.hitRadius) return true;
    }
    // A beam is not in the pool, and was the one thing nobody got out of the
    // way of. Answered as it goes off, a fifth of a second after it could
    // first be seen, which is as quick as anybody is.
    for (const t of ctx.targets ?? []) {
      if (!t?.alive || t === this.robot || sameSide(t, this.robot)) continue;
      const gun = t.weapons?.active;
      // Pointed, and not being pointed any more: now is when to move.
      const set = gun?.meta.windup && gun.wind > 0 && gun.wind <= gun.meta.windup.holds;
      if (!gun?.lit && !set) continue;
      const { aim } = gun;
      _v.copy(me).sub(t.position);
      const along = _v.dot(aim);
      if (along <= 0) continue;
      if (_v.addScaledVector(aim, -along).length() < AI.dodgeWithin + this.robot.hitRadius) return true;
    }
    return false;
  }

  /**
   * Is something running along the floor at it? That one is jumped, and
   * stepping sideways out of the way of it is not far enough.
   */
  _sweptAt(ctx) {
    if (!((this.robot.body.env?.grounded ?? 0) > 0.5)) return false;
    const me = this.robot.position;
    for (const s of ctx?.projectiles?.pool ?? []) {
      if (s.life <= 0 || s.stage === 0) continue;
      if (s.act !== 'wave' && s.act !== 'sweep') continue;
      if (!s.owner || s.owner === this.robot || sameSide(s.owner, this.robot)) continue;
      // Along the floor from one side to the other, and it goes under a jump.
      if (s.act === 'sweep') {
        if (s.after < 0.7 && s.owner.position.distanceTo(me) < s.spec.reach) return true;
        continue;
      }
      _v.copy(me).sub(s.mesh.position).setY(0);
      const along = _v.dot(s.velocity) / Math.max(1e-3, s.velocity.lengthSq());
      if (along <= 0 || along > AI.hopAhead) continue;
      if (_v.addScaledVector(s.velocity, -along).length() < s.spec.wide + this.robot.hitRadius) return true;
    }
    return false;
  }

  /**
   * Bombs it has already put somewhere go off at the next press. Not while
   * nobody is near one, unless it has waited long enough to want them back.
   */
  _worthPressing(ctx) {
    const slot = this.robot.weapons.active;
    if (!slot?.meta.remote) return true;
    const out = waiting(ctx.projectiles, this.robot);
    if (!out.length) return true;
    const near = out.some((s) => s.mesh.position.distanceTo(ctx.target.position)
      < slot.meta.blast.radius * 0.8 + (ctx.target.hitRadius ?? 1));
    return near || out.some((s) => s.life < slot.meta.life - AI.givesUp);
  }

  /** How far the weapon in hand actually carries, in metres. */
  _reach() {
    const meta = this.robot.weapons.active?.meta;
    if (!meta) return 0;
    const far = weaponReach(meta, this.robot.radius, AI.contactReach);
    // A cut goes in by itself, so it is good for as far as it goes in from.
    return meta.combo ? far + MELEE.seek * MELEE.other * AI.standIn : far;
  }
}
