import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Projectiles } from '../src/game/Weapons.js';
import { Robot, SimpleAI, HABITS } from '../src/game/Robot.js';
import { KITS, buildKey, kitted, outfit, readKey } from '../src/game/Kits.js';
import { KIT_FROM, OPPONENTS, SOLO_WAVES, SoloRun, THEMES, kitChance } from '../src/game/SoloRun.js';
import { assemblyFault, withinBudget } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { ARMS } from '../src/core/Arms.js';
import { PLATES } from '../src/core/Plates.js';
import { EQUIP, EQUIP_META, WEAPON_SAME_MAX, WEAPON_SLOTS } from '../src/core/constants.js';
import { Random } from '../src/core/Random.js';
import { testWorld, stripEquips } from './helpers/dom.js';

/*
 * The other set each opponent may have on: that there is one, that anybody
 * could build it, that a run sends it, and that what wears it knows what to do
 * with it.
 */

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DT = 1 / 60;
const made = new Map();
/** One of them with its other set on. Once each: nobody here changes it. */
const dressed = (o) => {
  if (!made.has(o.preset)) {
    const a = PRESETS[o.preset].build();
    made.set(o.preset, { a, left: outfit(a, o.gun, KITS[o.preset]) });
  }
  return made.get(o.preset);
};
const count = (a) => {
  const n = {};
  for (const e of a.equips()) n[e.equipType] = (n[e.equipType] ?? 0) + 1;
  return n;
};

describe('the other set', () => {
  it('there is one for every machine a run sends, and for nothing else', () => {
    expect(Object.keys(KITS).sort()).toEqual(OPPONENTS.map((o) => o.preset).sort());
  });

  it('between them they wear every new gun and every new plate there is', () => {
    const worn = new Set(Object.values(KITS).flatMap((k) => [k.gun, k.lead, ...k.fits]));
    expect(Object.keys(ARMS).filter((t) => !worn.has(t))).toEqual([]);
    expect(Object.keys(PLATES).filter((t) => !worn.has(t))).toEqual([]);
  });

  it('all of it goes on, and it is a machine anybody could have built', () => {
    for (const o of OPPONENTS) {
      const kit = KITS[o.preset];
      const { a, left } = dressed(o);
      expect(left, `${o.preset}: nowhere to put it`).toEqual([]);
      const saved = a.toJSON();
      expect(assemblyFault(saved), o.preset).toBeFalsy();
      expect(withinBudget(saved), o.preset).toBeTruthy();
      const on = count(a);
      for (const t of [kit.gun, kit.lead, ...kit.fits].filter(Boolean)) expect(on[t], `${o.preset}: ${t}`).toBeGreaterThan(0);
      let guns = 0;
      for (const [t, n] of Object.entries(on)) {
        const m = EQUIP_META[t];
        if (m.unique) expect(n, `${o.preset}: ${t}`).toBe(1);
        if (m.category === 'weapon') { guns += n; expect(n, `${o.preset}: ${t}`).toBeLessThanOrEqual(WEAPON_SAME_MAX); }
      }
      expect(guns, o.preset).toBeLessThanOrEqual(WEAPON_SLOTS);
    }
  });

  it('has a light on it to be told by, and the first set has none', () => {
    const lights = (a) => a.equips().filter((e) => EQUIP_META[e.equipType].group === 'light').length;
    for (const o of OPPONENTS) {
      expect(lights(dressed(o).a), o.preset).toBe(1);
      expect(lights(PRESETS[o.preset].build()), o.preset).toBe(0);
    }
  });

  it('only moves blocks that nothing else is built on', () => {
    for (const o of OPPONENTS) {
      const { a } = dressed(o);
      for (const e of a.equips()) {
        if (!EQUIP_META[e.equipType].drives) continue;
        const kinds = a.parts.get(e.parent).children.map((id) => a.parts.get(id).kind);
        expect(kinds.every((k) => k === 'equip'), `${o.preset}: ${e.equipType}`).toBe(true);
      }
    }
  });

  it('leaves the machine the player picks alone', () => {
    for (const o of OPPONENTS.slice(0, 6)) {
      const before = count(PRESETS[o.preset].build());
      expect(count(dressed(o).a), o.preset).not.toEqual(before);
      expect(count(PRESETS[o.preset].build()), o.preset).toEqual(before);
    }
  });

  it('is kept on the shelf as a machine of its own', () => {
    for (const kit of [false, true]) expect(readKey(buildKey({ preset: 'gnat', kit }))).toEqual({ preset: 'gnat', kit });
    expect(buildKey({ preset: 'gnat' })).toBe('gnat');
    expect(buildKey({ preset: 'gnat', kit: true })).not.toBe('gnat');
  });
});

describe('a run sending it', () => {
  const runs = (n, make) => { for (let r = 0; r < n; r++) make(new Random(r * 7919 + 1), r); };

  it('not at first, then some of them, and never all of them', () => {
    expect(kitChance(KIT_FROM - 1)).toBe(0);
    expect(kitChance(KIT_FROM)).toBeGreaterThan(0.2);
    expect(kitChance(500)).toBeLessThan(0.8);
    let early = 0;
    let plain = 0;
    let worn = 0;
    runs(20, (rng) => {
      for (let n = 1; n <= SOLO_WAVES; n++) {
        for (const s of SoloRun.waveSpecs(n, 'hell', rng)) {
          if (n < KIT_FROM) early += s.kit ? 1 : 0;
          else if (s.kit) worn++; else plain++;
        }
      }
    });
    expect(early).toBe(0);
    expect(worn / (worn + plain)).toBeGreaterThan(0.35);
    expect(worn / (worn + plain)).toBeLessThan(0.8);
  });

  it('with the gun and the ways that go with it, whoever it was written over', () => {
    const roster = new Map(OPPONENTS.map((o) => [o.preset, o]));
    runs(4, (rng) => {
      for (const theme of [null, ...THEMES]) {
        for (let n = 1; n <= SOLO_WAVES; n++) {
          for (const s of SoloRun.waveSpecs(n, 'normal', rng, theme)) {
            const o = roster.get(s.preset);
            const want = s.kit ? kitted(o) : o;
            for (const k of ['gun', 'style', 'range', 'habit']) expect(s[k], `${s.preset} ${k}`).toBe(want[k]);
            expect(s.lead ?? null, s.preset).toBe(want.lead ?? null);
            expect(HABITS[s.habit], s.preset).toBeTruthy();
            // A wave of things that fly is made of things that fly.
            if (theme) expect(theme.takes(s) || !s.kit, `${theme.id}: ${s.preset}`).toBe(true);
          }
        }
      }
    });
  });

  it('always on the one that leads by being hard', () => {
    let aces = 0;
    runs(6, (rng) => {
      for (let n = KIT_FROM; n <= SOLO_WAVES; n++) {
        for (const s of SoloRun.waveSpecs(n, 'normal', rng)) if (s.ace) { aces++; expect(s.kit, s.preset).toBe(true); }
      }
    });
    expect(aces).toBeGreaterThan(10);
  });

  it('every one of them inside a couple of dozen runs, and the same ones for the same seed', () => {
    const seen = new Set();
    runs(24, (rng) => {
      for (let n = 1; n <= SOLO_WAVES; n++) for (const s of SoloRun.waveSpecs(n, 'normal', rng)) if (s.kit) seen.add(s.preset);
    });
    expect(OPPONENTS.filter((o) => !seen.has(o.preset)).map((o) => o.preset)).toEqual([]);
    const once = () => { const rng = new Random(5); return [3, 4, 5, 6].map((n) => SoloRun.waveSpecs(n, 'normal', rng).map(buildKey)); };
    expect(once()).toEqual(once());
  });

  it('is not in the list the help prints, which is the same for everybody', () => {
    for (let n = 1; n <= SOLO_WAVES; n++) expect(SoloRun.waveSpecs(n).some((s) => s.kit)).toBe(false);
  });
});

/** Somebody who stands there and is fought. */
function bout(preset, seconds, { type = null, at = 30, each = null } = {}) {
  const o = OPPONENTS.find((x) => x.preset === preset);
  const e = kitted(o);
  const world = testWorld();
  const put = (r, z, side) => {
    r.side = side;
    r.body.reset(V(0, r.body.rideHeight, z));
    r.syncTransform();
    r.object3D.updateMatrixWorld(true);
    return r;
  };
  const bot = put(new Robot(dressed(o).a, world), 0, 'b');
  const mine = stripEquips(PRESETS.biped.build());
  if (type) mine.addEquipOnFace(mine.core.id, 4, type, { size: 0.7 });
  const me = put(new Robot(mine, world), at, 'a');
  const p = new Projectiles(new THREE.Scene(), world, { max: 200 });
  const ai = new SimpleAI(bot, { range: e.range, style: e.style, habit: e.habit });
  ai.random = new Random(3);
  const rack = (t) => bot.weapons.slots.findIndex((s) => s.type === t);
  ai.arm(rack(e.gun), e.lead ? rack(e.lead) : -1, e.taps);
  ai.reset();
  const idle = { move: V(), look: { yaw: 0, pitch: 0 }, lookMagnitude: 0, intensity: 0, dash: null, isDown: () => false, wasPressed: () => false, endFrame() {} };
  const held = [];
  let lost = 0;
  const targets = [bot, me];
  for (let i = 0; i < seconds * 60; i++) {
    const hp = me.hp;
    ai.update(me.position, DT, { target: me, targets, projectiles: p });
    me.update(idle, DT);
    me.gear.act({ projectiles: p, targets, lockTarget: bot }, DT);
    me.weapons.update({ firing: type ? i % 30 === 0 : false, projectiles: p, targets, lockTarget: bot }, DT);
    for (const r of targets) r.object3D.updateMatrixWorld(true);
    p.update(DT, targets);
    lost += Math.max(0, hp - me.hp);
    me.hp = me.maxHp;
    bot.hp = bot.maxHp;
    const now = bot.weapons.active.type;
    if (held.at(-1) !== now) held.push(now);
    each?.({ bot, me, ai, p, i });
  }
  return { bot, me, ai, held, lost };
}

describe('where they stand', () => {
  it('nobody lobs a grenade from where it takes a second and a half to arrive', () => {
    // From 46 m or more HOWITZER, RAPTOR and ATLAS never hit anybody who was
    // walking: 14 to 75 damage a minute, where the usual is over four hundred.
    for (const o of OPPONENTS) {
      for (const e of [o, kitted(o)]) if (e.gun === EQUIP.GRENADE) expect(e.range, e.preset).toBeLessThan(30);
    }
  });
});

describe('what wears it', () => {
  // Split so that no one of them is the whole wait.
  for (const size of ['tiny', 'small', 'medium', 'large', 'huge']) {
    it(`can hurt somebody who stands still: ${size}`, () => {
      for (const o of OPPONENTS.filter((x) => x.size === size)) {
        const { lost, bot } = bout(o.preset, 9);
        expect(lost, `${o.preset} with ${KITS[o.preset].gun}`).toBeGreaterThan(5);
        expect(Number.isFinite(bot.position.x + bot.position.y + bot.position.z), o.preset).toBe(true);
      }
    });
  }

  it('uses the first of two, and goes back to the other', () => {
    for (const preset of ['turtle', 'fang', 'sagitta', 'biped']) {
      const { gun, lead } = KITS[preset];
      const { held } = bout(preset, 12);
      expect(held, preset).toContain(lead);
      expect(held.filter((t) => t === gun).length, `${preset} ${held}`).toBeGreaterThan(1);
      expect(new Set(held), preset).toEqual(new Set([gun, lead]));
    }
  });

  it('holds the one that sends things back until there is something to send', () => {
    expect(bout('bias', 8).held, 'nothing is coming').toEqual([EQUIP.BLADE]);
    expect(bout('bias', 8, { type: EQUIP.MAGNUM, at: 20 }).held).toContain(EQUIP.PARRY);
  });

  it('puts its feet down to shoot, where that is how it shoots', () => {
    let stood = 0;
    let shot = 0;
    bout('fortress', 14, {
      at: 60,
      each: ({ bot, ai }) => {
        if (!ai.aiming || bot.body.env.grounded < 0.5) return;
        shot++;
        if (ai.input.move.lengthSq() === 0) stood++;
      },
    });
    expect(shot).toBeGreaterThan(60);
    expect(stood / shot).toBeGreaterThan(0.95);
  });

  it('does not let a bomb off with nobody near it', () => {
    let wasted = 0;
    let went = 0;
    let out = [];
    bout('jester', 16, {
      each: ({ bot, me, p }) => {
        const now = p.pool.filter((s) => s.life > 0 && s.act === 'remote' && s.owner === bot);
        for (const s of out) {
          if (now.includes(s.shot)) continue;
          went++;
          if (s.at.distanceTo(me.position) > 14 && s.life > EQUIP_META.remote.life - 4) wasted++;
        }
        out = now.map((shot) => ({ shot, at: shot.mesh.position.clone(), life: shot.life }));
      },
    });
    expect(went).toBeGreaterThan(0);
    expect(wasted).toBe(0);
  });
});
