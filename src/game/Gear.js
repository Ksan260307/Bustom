import * as THREE from 'three';
import { EQUIP_META } from '../core/constants.js';
import { NO_MODS, addMods, holdMods } from '../core/Plates.js';

// ============================================================
//  Gear : what the plates that are not guns do, while a fight is going on.
//
//  What each of them is worth is a row in core/Plates.js. This is what the
//  headings of a row mean, and there is nothing in it about any one plate.
//
//  A machine asks it four things:
//
//    update   before the body moves: what is it changed by, just now
//    moved    after: has it jumped, dashed, landed, run dry
//    act      with the rounds and everybody else to hand: what goes off
//    takes / deals / landed / shot    at a blow, either end of it
//
//  And it is where a machine keeps what somebody ELSE has done to it that
//  lasts: slowed, jammed, alight, marked. See `afflict`.
//
//  All of it is the fight. No dice, no clocks, and everything it remembers is
//  in `numbers`, which goes in the match's fingerprint.
// ============================================================

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _dir = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Where each condition holds. The words for them are in Plates.js. */
export const WHEN = {
  running: 2, chasing: 30, airfire: 0.4, still: 0.3, low: 0.3, dashed: 0.35, brim: 0.97, killed: 6, stung: 1.5,
  near: 14, far: 45, behind: 0.5, heavier: 1.3, rested: 3, drawn: 1.2, dodged: 2.5, close: 9,
};

/** Longer ago than anything asks about. A number, because it is hashed. */
const NEVER = 999;

/** What can be done to a machine that lasts, and what it says while it does. */
export const ILLS = {
  slow: { label: '鈍足', en: 'SLOWED', color: 0x9fe8ff },
  jam: { label: 'EMP', en: 'JAMMED', color: 0xffe14a },
  burn: { label: '炎上', en: 'BURNING', color: 0xff7a26 },
  mark: { label: 'マーク', en: 'MARKED', color: 0xff4fd8 },
};
/** And one it does to itself, for as long as it is holding a guard up. */
const ILL_KINDS = [...Object.keys(ILLS), 'guard'];
/** Seconds between one bite of a fire and the next. */
const BURN_TICK = 0.4;

export class Gear {
  /** @param {import('./Robot.js').Robot} robot */
  constructor(robot) {
    this.robot = robot;
    const rows = robot.stats.fitted ?? [];
    this.rows = rows;
    this.base = { ...NO_MODS };
    this.during = [];
    this.versus = [];
    this.shots = [];
    /** What it has that happens, all in one: no two rows share a name. */
    this.does = {};
    for (const m of rows) {
      if (m.gives) addMods(this.base, m.gives);
      if (m.during) this.during.push(m.during);
      if (m.versus) this.versus.push(m.versus);
      if (m.shot) this.shots.push(m.shot);
      if (m.does) Object.assign(this.does, m.does);
    }
    this.mods = { ...this.base };
    holdMods(this.mods);
    this.plain = !rows.length;
    this.reset();
  }

  reset() {
    /** Seconds since each of these last happened. */
    this.since = {
      hurt: NEVER, hit: NEVER, kill: NEVER, dash: NEVER, fire: NEVER, swap: NEVER, dodge: NEVER,
      reserve: NEVER, drop: NEVER, pulse: NEVER, film: NEVER, ran: 0, stood: 0, burnt: 0,
    };
    this.ills = {};
    this.hops = this.does.hop?.times ?? 0;
    this.combo = 0;
    this.volley = NEVER;
    this.crust = (this.does.crust?.share ?? 0) * (this.robot.maxHp ?? 0);
    this.crustFull = this.crust;
    this.saved = false;
    /** Which way up the lift key was, the last time anybody looked. */
    this._up = false;
    this._dashes = this.robot.body?.dashes ?? 0;
    this._armed = 0;
    /** What has still to be done where the rounds are. See `act`. */
    this.owed = [];
    this.foe = null;
    return this;
  }

  /** Everything it remembers that a fight turns on. */
  numbers() {
    if (this.plain && !this.ailing) return null;
    const out = [...Object.values(this.since), this.hops, this.combo, this.volley, this.crust, this.saved ? 1 : 0, this.owed.length];
    for (const k of ILL_KINDS) out.push(this.ills[k]?.t ?? 0, this.ills[k]?.k ?? 0);
    return out;
  }

  get ailing() { for (const k in this.ills) if (this.ills[k]) return true; return false; }

  // ---------------------------------------------------------- as it goes

  /** What is it like just now. Before the body moves. */
  update(input, dt) {
    const { body } = this.robot;
    if (this.plain && !this.ailing) {
      body.mods = NO_MODS;
      body.jammed = false;
      return this;
    }
    for (const k in this.since) {
      if (k !== 'ran' && k !== 'stood' && k !== 'burnt') this.since[k] = Math.min(NEVER, this.since[k] + dt);
    }
    this.volley = Math.min(NEVER, this.volley + dt);
    for (const k in this.ills) {
      const ill = this.ills[k];
      if (!ill) continue;
      ill.t -= dt;
      if (ill.t <= 0) this.ills[k] = null;
    }

    const grounded = body.env.grounded > 0.5;
    const pace = body.planarSpeed ?? Math.hypot(body.velocity.x, body.velocity.z);
    if (grounded) this.since.ran = pace > 3 ? this.since.ran + dt : 0;
    this.since.stood = grounded && pace < 1.5 ? this.since.stood + dt : 0;

    const m = Object.assign(this.mods, this.base);
    for (const [when, mods] of this.during) if (this.holds(when)) addMods(m, mods);
    const slow = this.ills.slow?.k ?? 0;
    if (slow > 0) {
      for (const k of ['ground', 'air', 'spool', 'dash', 'turn', 'jump']) m[k] *= 1 - slow;
    }
    holdMods(m);
    if (slow > 0) { m.ground *= 1 - slow * 0.4; m.air *= 1 - slow * 0.4; }
    body.mods = m;
    body.jammed = !!this.ills.jam;

    // ---- going on without
    const { blood } = this.does;
    if (blood && !body.jammed && body.energy < 0.06 && this.robot.hp > this.robot.maxHp * blood.least
      && ((input.isDown('boost') && body.canBoost) || (input.isDown('up') && !body.noFly && !grounded))) {
      body.energy = 0.06;
      this.robot.hp -= this.robot.maxHp * blood.share * dt;
    }

    // ---- and once more off nothing
    const up = input.isDown('up');
    if (this.does.hop) {
      if (body.env.grounded > 0.6) this.hops = this.does.hop.times;
      else if (up && !this._up && this.hops > 0 && body.airborneTime > 0.1 && body.downed <= 0 && !body.jammed) {
        this.hops--;
        const v = body.inertia.velocity;
        v.y = Math.max(v.y, Math.max(9, body.jumpPower) * m.jump);
        this.owe('ring', { scale: 2.4, dir: UP, down: true });
      }
    }
    this._up = up;
    return this;
  }

  /** Does this hold. Only what a machine can say about itself. */
  holds(when) {
    const { robot, since } = this;
    const { body } = robot;
    switch (when) {
      case 'running': return since.ran >= WHEN.running;
      case 'boosting': return !!body.boosting;
      case 'chasing': return !!this.foe?.alive && this.gap(this.foe) >= WHEN.chasing;
      case 'airfire': return body.env.grounded < 0.5 && since.fire < WHEN.airfire;
      case 'still': return since.stood >= WHEN.still;
      case 'low': return robot.hp <= robot.maxHp * WHEN.low;
      case 'dashed': return since.dash < WHEN.dashed;
      case 'brim': return body.energy >= WHEN.brim;
      case 'killed': return since.kill < WHEN.killed;
      case 'stung': return since.hurt < WHEN.stung;
      default: return false;
    }
  }

  /** Metres of nothing between the two of them. */
  gap(t) {
    return Math.max(0, this.robot.position.distanceTo(t.position) - (this.robot.radius ?? 1) - (t.radius ?? 1));
  }

  /** What has just happened to it. After the body has moved. */
  moved(dt) {
    if (this.plain) return this;
    const { robot, does, since } = this;
    const { body } = robot;

    if (body.dashes !== this._dashes) {
      this._dashes = body.dashes;
      since.dash = 0;
      if (does.dodge) this.owe('dodge');
      if (does.drop && since.drop >= does.drop.wait) { since.drop = 0; this.owe('drop', { at: robot.position.clone() }); }
    }

    if (body.boosting) since.burnt += dt;
    else if (since.burnt > 0) {
      if (does.brake && since.burnt >= does.brake.after) body.energy = Math.min(1, body.energy + does.brake.share);
      since.burnt = 0;
    }

    const fell = body.touched;
    if (fell > 0) {
      if (does.stomp && fell > does.stomp.over) this.owe('stomp');
      if (does.bounce && fell > does.bounce.over && body.downed <= 0) {
        body.inertia.velocity.y = Math.max(body.inertia.velocity.y, Math.min(16, fell * does.bounce.share));
        this.owe('ring', { scale: 2.2, dir: UP, down: true });
      }
    }

    if (does.reserve && body.energy <= 0.03 && since.reserve >= does.reserve.wait) {
      since.reserve = 0;
      body.energy = does.reserve.share;
      body.liftLocked = false;
      this.owe('ring', { scale: 2 });
    }
    if (does.mend && since.hurt >= does.mend.wait && robot.hp < robot.maxHp * does.mend.upTo) {
      robot.hp = Math.min(robot.maxHp * does.mend.upTo, robot.hp + robot.maxHp * does.mend.share * dt);
    }
    if (does.film && !robot.shield && since.hurt >= does.film.wait && since.film >= does.film.wait) {
      since.film = 0;
      const { hull, seconds } = does.film;
      robot.shield = {
        hp: hull, maxHp: hull, t: seconds, seconds, ram: 0, heft: 0, again: 1, wait: 0, reach: 0.8, color: 0x7a96ff, film: true,
      };
    }
    if (this.combo > 0 && since.hit > does.streak.lasts) this.combo = 0;
    return this;
  }

  // ---------------------------------------------------------- at a blow

  /**
   * What a blow of `n` from this machine is worth on them.
   * @param {object} by  what is said of it: `range`, `dir`, `type`
   */
  deals(t, n, by = {}) {
    if (this.plain || by.echo) return n;
    let k = this.mods.damage * (1 + this.combo);
    for (const [who, on, off] of this.versus) k *= this._is(who, t, by) ? on : off;
    return n * k;
  }

  _is(who, t, by) {
    switch (who) {
      case 'near': return this.gap(t) <= WHEN.near;
      case 'far': return this.gap(t) >= WHEN.far;
      case 'airborne': return (t.body?.env?.grounded ?? 1) < 0.5;
      case 'heavier': return (t.stats?.mass ?? 0) >= (this.robot.stats.mass ?? 1) * WHEN.heavier;
      case 'behind': {
        const nose = t.body?.forward;
        if (!nose) return false;
        _v.copy(by.dir ?? _w.copy(t.position).sub(this.robot.position)).setY(0);
        return _v.lengthSq() > 1e-6 && _v.normalize().dot(_w.copy(nose).setY(0).normalize()) > WHEN.behind;
      }
      default: return false;
    }
  }

  /** And what one of `n` is worth on this machine. Before any barrier. */
  takes(n, from, by) {
    if (this.plain && !this.ills.mark && !this.ills.guard) return n;
    const m = this.mods;
    let k = m.hurt;
    if (by?.blast) k *= m.hurtBlast;
    else if ((by?.range ?? NEVER) <= WHEN.close) k *= m.hurtNear;
    if (EQUIP_META[by?.type]?.light) k *= m.hurtLight;
    if (m.front !== 1 || m.rear !== 1 || m.flank !== 1) {
      if (by?.dir) _v.copy(by.dir).negate(); else if (from) _v.copy(from).sub(this.robot.position); else _v.set(0, 0, 0);
      _v.setY(0);
      if (_v.lengthSq() > 1e-6) {
        const ahead = _v.normalize().dot(_w.copy(this.robot.body.forward).setY(0).normalize());
        k *= ahead > 0.6 ? m.front : ahead < -0.6 ? m.rear : m.flank;
      }
    }
    // Held up in front of it at just the right moment: most of it goes back.
    const { guard } = this.ills;
    if (guard && by?.by && !by.echo && (by.range ?? NEVER) <= WHEN.close) {
      k *= guard.k;
      this.owe('thorns', { t: by.by, n: n * guard.back });
      this.owe('ring', { scale: 1.6 });
    }
    // Whoever has been marked is worth more to the next thing that is not
    // what marked them, once.
    const { mark } = this.ills;
    if (mark && by?.by && by.type !== mark.type && !by.echo && n >= 4) {
      k *= 1 + mark.k;
      this.ills.mark = null;
      this.owe('mark');
    }
    return n * k;
  }

  /** That much has got to it, past the barrier. What is left for the hull. */
  hurt(n, by) {
    const { does, since, robot } = this;
    if (n > 0) since.hurt = 0;
    if (this.plain) return n;
    if (does.convert) robot.body.energy = Math.min(1, robot.body.energy + (n / Math.max(1, robot.maxHp)) * does.convert.share);
    if (does.thorns && by?.by && by.by !== robot && !by.echo && (by.range ?? NEVER) <= does.thorns.near) {
      this.owe('thorns', { t: by.by, n: n * does.thorns.share });
    }
    if (this.crust > 0) {
      const off = Math.min(this.crust, n);
      this.crust -= off;
      n -= off;
      if (this.crust <= 0) this.owe('ring', { scale: 3 });
    }
    return n;
  }

  /** It was about to be the end of it. True if it is not. */
  saves() {
    if (!this.does.phoenix || this.saved) return false;
    this.saved = true;
    this.robot.hp = this.robot.maxHp * this.does.phoenix.left;
    this.owe('ring', { scale: 5 });
    return true;
  }

  /** One of this machine's has landed on somebody. */
  landed(t, n, by) {
    if (this.plain || !(n > 0) || by?.echo) return;
    const { does, since, robot } = this;
    since.hit = 0;
    if (does.siphon) robot.body.energy = Math.min(1, robot.body.energy + n * does.siphon.share);
    // Nine pellets are one shot, however many of them got there.
    if (does.streak && this.volley > 0.1) {
      this.volley = 0;
      this.combo = Math.min(does.streak.most, this.combo + does.streak.each);
    }
  }

  /** Put somebody down. */
  killed() {
    if (this.plain) return;
    const { does, since, robot } = this;
    since.kill = 0;
    if (does.scavenge) robot.hp = Math.min(robot.maxHp, robot.hp + robot.maxHp * does.scavenge.share);
    if (does.rearm) robot.weapons?.refill?.();
  }

  /** Knocked about hard enough to notice. */
  rocked() {
    const { pulse } = this.does;
    if (!pulse || this.since.pulse < pulse.wait) return;
    this.since.pulse = 0;
    this.owe('pulse');
  }

  /**
   * It is firing, now. What this one shot is worth, over what they all are.
   * Asked once a pull, however many come out.
   */
  shot(slot) {
    if (this.plain) return 1;
    let k = 1;
    for (const [when, worth] of this.shots) {
      if (when === 'last') { if (slot.ammo === 1 && !slot.meta.combo && (slot.meta.ammo ?? 0) > 1) k *= worth; }
      else if (when === 'rested') { if (this.since.fire >= WHEN.rested) k *= worth; }
      else if (when === 'drawn') { if (this.since.swap < WHEN.drawn) { k *= worth; this.since.swap = NEVER; } }
      else if (when === 'dodged' && this.since.dodge < WHEN.dodged) { k *= worth; this.since.dodge = NEVER; }
    }
    this.since.fire = 0;
    return k;
  }

  // ---------------------------------------------------------- done to it

  /**
   * Something that lasts. The longer and the harder of what it already has
   * and what it is given, so ten of them are not ten times as long.
   */
  afflict(kind, seconds, k = 1, more = {}) {
    const had = this.ills[kind];
    this.ills[kind] = {
      ...had, ...more, t: Math.max(had?.t ?? 0, seconds), k: Math.max(had?.k ?? 0, k), next: had?.next ?? BURN_TICK,
    };
    return this;
  }

  /** Put something down to be done when there is somewhere to do it. */
  owe(what, more = {}) { if (this.owed.length < 12) this.owed.push({ what, ...more }); }

  // ---------------------------------------------------------- what goes off

  /**
   * Everything that takes more than one machine.
   * @param {{ projectiles, targets, lockTarget }} ctx
   */
  act(ctx, dt) {
    const { robot, does } = this;
    this.foe = ctx.lockTarget ?? null;
    const armed = robot.weapons?.activeIndex ?? 0;
    if (armed !== this._armed) { this._armed = armed; this.since.swap = 0; }
    const pool = ctx.projectiles;
    if (!pool || !robot.alive) { this.owed.length = 0; return; }

    const { burn } = this.ills;
    if (burn) {
      burn.next -= dt;
      if (burn.next <= 0) {
        burn.next += BURN_TICK;
        const at = robot.position.clone();
        const got = robot.damage(burn.k * BURN_TICK, null, { type: burn.type, by: burn.by, range: NEVER, heft: 0, echo: true });
        pool.bitten({
          position: at, robot, damage: got, color: ILLS.burn.color, dir: UP.clone(), radius: 0.3, type: burn.type, by: burn.by,
        });
        if (!robot.alive) return;
      }
    }

    if (!this.owed.length) return;
    const jobs = this.owed.splice(0);
    const feet = _w.copy(robot.position).setY(robot.position.y - (robot.body.rideHeight ?? 1) + 0.15).clone();
    for (const job of jobs) {
      switch (job.what) {
        case 'ring':
          pool.mark('ring', job.down ? feet : robot.position, {
            scale: job.scale * Math.max(1, robot.hitRadius ?? 1), color: job.color ?? 0xffffff, dir: job.dir ?? UP,
          });
          break;
        case 'mark':
          pool.mark('burst', robot.position, { scale: 2.4, color: ILLS.mark.color, dir: UP });
          break;
        case 'stomp':
          pool.burst({ at: feet, owner: robot, type: 'stomp', ...does.stomp, heft: 1.6, color: 0xd58cff }, ctx.targets);
          pool.mark('slam', feet, { scale: 4, color: 0xd58cff, dir: UP });
          break;
        case 'pulse':
          pool.burst({ at: robot.position, owner: robot, type: 'pulse', ...does.pulse, color: 0xd58cff }, ctx.targets);
          pool.mark('ring', robot.position, { scale: does.pulse.radius * 0.6, color: 0xd58cff, dir: UP });
          break;
        case 'drop':
          pool.spawn({
            position: job.at, direction: UP, speed: 0, life: 3, damage: does.drop.damage, radius: 0.34, color: 0xd58cff,
            kind: 'mine', owner: robot, type: 'dashbomb', act: 'timer', spec: does.drop, after: does.drop.delay,
            blast: { radius: does.drop.radius, damage: does.drop.damage },
          });
          break;
        case 'thorns':
          if (job.t.alive) {
            _dir.copy(job.t.position).sub(robot.position).normalize();
            const n = job.t.damage(job.n, robot.position, { type: 'thorns', by: robot, range: this.gap(job.t), dir: _dir.clone(), echo: true });
            pool.bitten({
              position: job.t.position.clone(), robot: job.t, damage: n ?? job.n, color: 0xd58cff, dir: _dir.clone(),
              radius: 0.4, type: 'thorns', by: robot,
            });
          }
          break;
        case 'dodge':
          if (this._skimmed(pool)) {
            this.since.dodge = 0;
            robot.body.energy = Math.min(1, robot.body.energy + does.dodge.share);
            pool.mark('burst', robot.position, { scale: 2, color: 0xd58cff, dir: UP });
          }
          break;
        default:
      }
    }
  }

  /** Was there something about to arrive when it went. */
  _skimmed(pool) {
    const { robot } = this;
    for (const s of pool.pool) {
      if (s.life <= 0 || !s.owner || s.owner === robot || s.owner.side === robot.side) continue;
      _v.copy(robot.position).sub(s.mesh.position);
      const far = _v.length() - (robot.radius ?? 1);
      if (far < this.does.dodge.near && s.velocity.dot(_v) > 0) return true;
    }
    return false;
  }
}

/**
 * One machine hurting another. What both of them are fitted with is in it, and
 * what comes back is what it really came to, for whoever has to say so.
 */
export function blow(owner, t, n, at, by = {}) {
  const worth = owner?.gear?.deals(t, n, by) ?? n;
  const got = t.damage(worth, at, owner ? { ...by, by: owner } : by);
  const dealt = Number.isFinite(got) ? got : worth;
  owner?.gear?.landed(t, dealt, by);
  return dealt;
}
