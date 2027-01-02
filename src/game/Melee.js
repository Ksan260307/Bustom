import * as THREE from 'three';
import { MELEE, STAGGER } from '../core/constants.js';
import { CUTS, cutAt } from '../anim/Poses.js';
import { lerp } from '../zmf/math.js';
import { blow } from './Gear.js';

// ============================================================
//  Melee : getting there, and the blow.
//
//  A press is a whole cut whether or not the key is still down at the end of
//  it, and it has three parts. It draws back, and stays drawn back while the
//  machine goes in; it lands, once, on everything the edge goes through; and
//  it holds on to whoever it is cutting so that the next one lands as well.
//
//  Design notes:
//
//  - THE CLOCK IS HERE. The animator used to keep one of its own and the
//    damage was dealt without looking at it, so nothing that was hurt was
//    ever hurt by a swing. Now it is told how far round the blade is.
//  - WHERE A POSED ARM HAS GOT TO DECIDES NOTHING. Reach is measured once,
//    off the machine as it was built: a cut that lands or misses by which
//    frame an elbow was on is one nobody can learn.
//  - IT CAN BE REFUSED. Cover stops it, a dash the other way breaks off,
//    being rocked drops it, and whoever it is meant for can dash out of it.
//  - IT GOES AFTER SOMEBODY ONCE. The first cut runs them down, and the rest
//    of the four are for whoever is still in front of it. Lost, it used to
//    find them again a quarter of a second later, and again after that, so
//    dashing clear of one bought a quarter of a second.
//  - A CUT IS A ROUND. Four to a blade, and one is spent as the edge goes
//    through. Broken off before that it costs nothing, because nothing
//    happened; nor does one thrown with nobody in reach, unless a later one
//    of the same four lands, and then they are all paid for. Somebody who
//    was there and got out of it has cost it a cut. How they come back:
//    WeaponSystem.
//  - A PRESS IS HEARD. In the middle of a cut it is the next one, whenever in
//    it that was. Only the instant the cut ended used to be looked at, so
//    of somebody pressing in time with it half the presses went nowhere.
//  - HELD, IT IS ONE FOUR. Another is another press, or a blade would be a
//    thing to lean on again.
//  - AND ON TO THE NEXT. Whoever goes down to it gives back every cut in it,
//    and there is another run in it at once.
// ============================================================

const _dir = new THREE.Vector3();
const _want = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _ray = new THREE.Ray();
const _still = new THREE.Vector3();

/** When, out of one, the edge is on whatever it is going through. */
export const landsAt = (cut) => lerp(cut.wind, cut.hit, 0.35);

/** What cut number `k` takes off, for a blade worth `combo` all told. */
export const cutDamage = (combo, k) => combo * MELEE.share[k % CUTS.length];

/** How much of a machine there is above the middle of it. */
const halfHigh = (t) => (t.hitHalfHeight ?? 0) + (t.hitRadius ?? t.radius);

export class Swing {
  /** @param {import('./Robot.js').Robot} robot */
  constructor(robot) {
    this.robot = robot;
    this.face = new THREE.Vector3();
    /**
     * Cuts that landed since anybody last looked, for whoever draws them.
     * Capped, because in a fight nobody is drawing nobody drains it.
     */
    this.landed = [];
    this.reset();
  }

  reset() {
    /** Cuts so far, and how far through this one. What the animator plays. */
    this.t = 0;
    this.on = false;
    /** Which plate it is being done with. */
    this.slot = null;
    this.target = null;
    /** How long it has been drawn back on the way in. */
    this.waited = 0;
    /** How far up it was looking when this one started. */
    this.tilt = 0;
    /** How long since the last one finished: soon enough and it carries on. */
    this.idle = 0;
    /** Not steering, for this much longer. */
    this.free = 0;
    /** Whether the one run at somebody that this four has is under way, and over. */
    this.going = false;
    this.went = false;
    /** Cuts of this four that went through nobody, and are not paid for yet. */
    this.owed = 0;
    /** Whether there has been somebody for this one. */
    this.meant = false;
    /** Pressed again since it began. */
    this.more = false;
    /** Somebody has gone down to this one; and it is the run after that. */
    this.felled = false;
    this.onward = false;
    /** True on the step a cut starts, for whoever makes the noise. */
    this.began = false;
    this.landed.length = 0;
    return this;
  }

  /** Which of the four this is, from nought. The last one ends it. */
  get step() { return Math.floor(this.t) % CUTS.length; }

  /** Put away, whatever it was in the middle of. */
  drop() {
    this.on = false;
    this.began = false;
    this.target = null;
    this.t = 0;
    this.more = false;
    return false;
  }

  /** A step without it. A press soon after is the next cut, not the first. */
  rest(dt) {
    this.on = false;
    this.began = false;
    this.free = Math.max(0, this.free - dt);
    this.idle += dt;
    if (this.idle > 0.3) { this.t = 0; this.felled = false; }
  }

  /**
   * One step of it.
   *
   * @param {object} slot   the plate in play
   * @param {object} ctx
   * @param {boolean} ctx.firing
   * @param {object|null} [ctx.prefer]  who to go for, if anybody was picked
   * @param {number} [ctx.keen]  how much of its range and speed it has, 0..1
   * @param {Array} foes    everything there is to cut
   * @param {number} dt
   * @returns {boolean} whether the blade is out
   */
  update(slot, { firing, prefer = null, keen = 1 }, foes, dt) {
    const { body } = this.robot;
    this.began = false;
    this.free = Math.max(0, this.free - dt);
    if (body.stagger > STAGGER.fireBlock || body.downed > 0.2) return this.drop();
    // Changed for another blade half way: that one starts its own, or it would
    // land a cut nobody had paid for.
    if (this.on && this.slot !== slot) this.drop();
    // A hand on it. What the computer does is hold, and be told when to stop.
    const hand = keen >= 1;
    const fresh = firing && slot.armed;
    if (!this.on) {
      if (!firing || slot.ammo <= 0 || (hand && !fresh)) return false;
      this._begin(slot);
    } else if (fresh) this.more = true;
    if (firing) slot.armed = false;

    const cut = cutAt(this.t);
    const u = this.t % 1;
    const lands = landsAt(cut);
    if (this.went) {
      if (this.target && !(this.target.alive && this.gap(slot, this.target) < MELEE.hold)) this.target = null;
    } else if (u < lands && !this._holds(slot, this.target, keen)) {
      // Lost on the way, that was it. Nobody to begin with was not.
      if (this.going) this._lost(); else this.target = this._pick(slot, foes, prefer, keen);
    }
    if (this.target && u < lands) this.meant = true;
    if (this.target?.alive && this.free <= 0) {
      this.going = true;
      this._goIn(slot, this.target, keen, dt);
    }

    // Drawn back until it is there, or until that has taken long enough.
    if (u <= cut.wind && this.target && this.free <= 0 && this.waited < MELEE.reach
      && u + dt / cut.seconds > cut.wind
      && this.gap(slot, this.target) > -this.span(slot) * MELEE.stand * MELEE.arrive) {
      this.waited += dt;
      this.t = Math.floor(this.t) + cut.wind;
      return true;
    }

    const next = u + dt / cut.seconds;
    if (u < lands && next >= lands) {
      const some = this._land(slot, this.step, foes, hand);
      if (this.going) this.went = true;
      const { weapons } = this.robot;
      this.owed++;
      if (this.felled) weapons.refill(slot);
      else if (some || this.meant) {
        weapons.spend(slot, this.owed, { hand, earned: some && this.step === CUTS.length - 1 });
      }
      if (some || this.meant) this.owed = 0;
    }
    if (next < 1) {
      this.t += dt / cut.seconds;
      return true;
    }
    this.t = this.felled ? 0 : Math.floor(this.t) + 1;
    this.idle = 0;
    this.on = false;
    const on = this.more || (firing && (!hand || this.felled || this.step !== 0));
    if (on && slot.ammo > (this.step === 0 ? 0 : this.owed)) this._begin(slot);
    return true;
  }

  _begin(slot) {
    this.on = true;
    this.slot = slot;
    this.began = true;
    this.waited = 0;
    this.meant = false;
    this.more = false;
    this.tilt = this.robot.body.angular.freeForward.y;
    if (this.step !== 0) return;
    this.going = false;
    this.went = false;
    this.owed = 0;
    this.onward = this.felled;
    this.felled = false;
  }

  /** They got away, and there is not another run at them in this four. */
  _lost() {
    this.target = null;
    this.went = true;
  }

  /**
   * How far the edge is from the skin of something, with the blade out.
   *
   * Two machines standing on one floor are level however tall either of them
   * is, so up and down only counts past where they overlap.
   */
  gap(slot, t) {
    const at = this.robot.position;
    const flat = Math.hypot(t.position.x - at.x, t.position.z - at.z);
    return Math.hypot(flat, this._over(t)) - (t.hitRadius ?? t.radius) - this.span(slot);
  }

  /** How long it is, with whatever is fitted that makes it longer. */
  span(slot) { return slot.span * (this.robot.gear?.mods.edge ?? 1); }

  /** How far above it something is, past where the two of them overlap. */
  _over(t) {
    const up = t.position.y - this.robot.position.y;
    const slack = (halfHigh(this.robot) + halfHigh(t)) * 0.6;
    return Math.sign(up) * Math.max(0, Math.abs(up) - slack);
  }

  /** Still the one, once it has been picked: it has to get well away. */
  _holds(slot, t, keen) {
    return !!t?.alive && this.gap(slot, t) < MELEE.seek * keen * 1.2;
  }

  /** Whoever was locked, if they are in reach; else whoever is most in front. */
  _pick(slot, foes, prefer, keen) {
    if (prefer?.alive && this.gap(slot, prefer) < MELEE.seek * keen && this._clear(prefer)) {
      return prefer;
    }
    const { forward } = this.robot.body;
    const flat = Math.hypot(forward.x, forward.z) || 1;
    const far = (this.onward ? MELEE.seek : MELEE.blindSeek) * keen;
    const round = this.onward ? MELEE.onward : MELEE.blindCone;
    let best = null;
    let least = Infinity;
    for (const t of foes) {
      const gap = this.gap(slot, t);
      if (gap > far) continue;
      const x = t.position.x - this.robot.position.x;
      const z = t.position.z - this.robot.position.z;
      const off = Math.hypot(x, z);
      const ahead = off > 1e-3 ? (x * forward.x + z * forward.z) / (off * flat) : 1;
      if (ahead < round) continue;
      const cost = Math.max(0, gap) + (1 - ahead) * 14;
      if (cost < least && this._clear(t)) { least = cost; best = t; }
    }
    return best;
  }

  /** Whether there is nothing solid on the way. */
  _clear(t) {
    const boxes = this.robot.body.world?.colliders;
    if (!boxes?.length) return true;
    _ray.origin.copy(this.robot.position);
    _ray.direction.copy(t.position).sub(_ray.origin);
    const range = _ray.direction.length();
    if (range < 1e-3) return true;
    _ray.direction.divideScalar(range);
    for (const box of boxes) {
      if (_ray.intersectBox(box, _hit) && _hit.distanceTo(_ray.origin) < range) return false;
    }
    return true;
  }

  /**
   * Go to it, and then go wherever it goes.
   *
   * A velocity and not a position: walls, the floor and the edge of the
   * arena still have the last word.
   */
  _goIn(slot, t, keen, dt) {
    const { body } = this.robot;
    const v = body.inertia.velocity;
    const over = this._over(t);
    _dir.set(t.position.x - body.position.x, 0, t.position.z - body.position.z);
    const flat = _dir.length();
    if (flat > 1e-3) _dir.divideScalar(flat); else _dir.copy(body.forward).setY(0).normalize();
    // Dashed the other way: that is somebody leaving.
    if (body.dashFlash > 0.9 && v.x * _dir.x + v.z * _dir.z < v.length() * 0.2) {
      this.free = 0.4;
      this._lost();
      return;
    }
    // And dashed out from under it: whoever sees it coming can still not be
    // there. It lands or it does not from wherever that leaves the two of them.
    if ((t.body?.dashFlash ?? 0) > 0.9) {
      this._lost();
      return;
    }
    // Round to it, and not up at it. How far apart in height the two of them
    // are is closed by going there; a nose tipped at somebody nine metres up
    // stayed tipped when the cut was over, since off the floor nothing levels
    // it, and the forward key alone then took a LANCE to thirty-two metres.
    // So it is held where it was when the cut began. A long way off, because
    // it is looked at from wherever the next step starts: a metre away, going
    // up at thirty a second was half a metre of looking down.
    body.facing = this.face.copy(_dir).multiplyScalar(Math.sqrt(1 - this.tilt * this.tilt));
    this.face.setY(this.tilt).multiplyScalar(1000).add(body.position);

    const top = Math.max(MELEE.least, body.dashSpeed * MELEE.speed) * (0.6 + 0.4 * keen);
    const stand = (t.hitRadius ?? t.radius) + this.span(slot) * (1 - MELEE.stand);
    const going = t.velocity ?? _still;
    _want.set(0, over, 0).addScaledVector(_dir, flat - stand).divideScalar(0.07);
    // Too close is only eased out of: it is a cut, not a bounce.
    if (flat < stand) _want.multiplyScalar(0.25);
    _want.add(going).clampLength(0, top);
    const k = 1 - 0.5 ** (dt / MELEE.bite);
    v.x = lerp(v.x, _want.x, k);
    v.z = lerp(v.z, _want.z, k);
    // On the floor, gravity keeps it there. A machine too heavy to fly is
    // not pulled into the air by its own arm.
    const climbs = over > 0 && !body.noFly;
    if (climbs || over < 0 || body.env.grounded < 0.5) v.y = lerp(v.y, climbs || over < 0 ? _want.y : going.y, k);
  }

  /** Off its feet and away, beyond what the blow has already rocked it by. */
  _throw(t, from) {
    const had = t.rocked ?? 0;
    if (!t.alive || t.shield || had >= MELEE.throws) return;
    t.stagger?.(MELEE.throws, from, _dir, had);
    t.rocked = MELEE.throws;
  }

  /**
   * The edge is through: everything it went through has been cut.
   * @returns {boolean} whether there was anything
   */
  _land(slot, k, foes, hand) {
    const { robot } = this;
    const { forward } = robot.body;
    const cut = CUTS[k];
    let some = false;
    for (const t of foes) {
      if (this.gap(slot, t) > 0) continue;
      _dir.copy(t.position).sub(robot.position);
      const flat = Math.hypot(_dir.x, _dir.z);
      const ahead = flat > 1e-3
        ? (_dir.x * forward.x + _dir.z * forward.z) / (flat * (Math.hypot(forward.x, forward.z) || 1)) : 1;
      // The one that takes it all the way round catches whoever is behind it.
      if (!cut.turn && t !== this.target && ahead < MELEE.arc) continue;
      if (_dir.lengthSq() < 1e-6) _dir.copy(forward);
      _dir.normalize();
      const skin = new THREE.Vector3().copy(t.position)
        .addScaledVector(_dir, -Math.min(flat * 0.8, (t.hitRadius ?? t.radius) * 1.1));
      const worth = cutDamage(slot.meta.combo, k) * (robot.damageScale ?? 1);
      const damage = blow(robot, t, worth, skin, {
        type: slot.type, range: flat, dir: _dir, heft: MELEE.heft[k] * (robot.gear?.mods.heft ?? 1),
      });
      some = true;
      if (hand && k === CUTS.length - 1) this._throw(t, skin);
      const down = !t.alive;
      if (down) this.felled = true;
      if (this.landed.length < 8) {
        this.landed.push({
          position: skin, robot: t, damage, dir: _dir.clone(), cut: k, last: k === CUTS.length - 1, down,
          color: slot.part.bulletColor ?? slot.meta.bullet, size: slot.part.size / 0.7,
        });
      }
    }
    // Thrown, and let go of: following it through the air is not an ending.
    if (k === CUTS.length - 1) {
      this.free = 0.3;
      if (hand) this.target = null;
    }
    return some;
  }
}
