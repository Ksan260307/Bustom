import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { NO_PERKS, UPGRADES, drawUpgrades, perksOf, tally } from '../src/game/Upgrades.js';
import {
  OPPONENTS, REACH, SOLO_RULES, SOLO_STAGES, SoloRun, THEMES,
} from '../src/game/SoloRun.js';
import { buildKey } from '../src/game/Kits.js';
import { Projectiles } from '../src/game/Weapons.js';
import { Robot } from '../src/game/Robot.js';
import { Random } from '../src/core/Random.js';
import { PRESETS } from '../src/core/Assembly.js';
import { EQUIP, EQUIP_META } from '../src/core/constants.js';
import { testWorld, stripEquips } from './helpers/dom.js';

// ============================================================
//  What a run lets you keep, and what it sends to take it off you.
// ============================================================

const STEP = 1 / 60;
const world = testWorld();
const armed = (...plates) => {
  const a = stripEquips(PRESETS.biped.build());
  plates.forEach((p, i) => a.addEquipOnFace(a.core.id, [4, 0, 1][i], p, { size: 0.6 }));
  return new Robot(a, world, { isPlayer: true });
};

/** An arena on paper, with a real machine standing in it. */
function field(player = armed(EQUIP.BEAM)) {
  return {
    player,
    asked: [],
    prepared: [],
    retireEnemies() {},
    respawn() { this.player.alive = true; },
    setArena() {},
    prepare(list) { this.prepared.push(list); },
    spawnEnemy(spec) { const bot = { alive: true, spec }; this.asked.push(spec); return bot; },
  };
}
const tick = (run, s) => { for (let i = 0; i < Math.round(s * 60); i++) run.update(STEP); };
const down = (run, m) => { m.alive = false; run.onDown(m); };
const clear = (run) => { for (const m of run.members) down(run, m); run.update(STEP); };
/** Play on until `until()` is true, taking whatever `pick` says on the way. */
function play(run, until, pick = 0) {
  for (let g = 0; g < 4000 && !until() && !run.finished; g++) {
    if (run.offer) run.choose(pick);
    if (run.state === 'fighting') clear(run); else tick(run, 0.25);
  }
}

describe('what a machine has been given', () => {
  it('nothing, until it is given something', () => {
    const r = armed(EQUIP.BEAM);
    expect(r.perks).toEqual(NO_PERKS);
    expect(perksOf([])).toEqual(NO_PERKS);
  });

  it('every one of them changes something', () => {
    for (const u of UPGRADES) expect(perksOf([u.id]), u.id).not.toEqual(NO_PERKS);
  });

  it('is measured against the machine as it was built, however often it is set', () => {
    const r = armed(EQUIP.BEAM);
    const hull = r.maxHp;
    const tank = r.body.energyCapacity;
    for (let i = 0; i < 3; i++) r.setPerks(perksOf(['plate', 'cell']));
    expect(r.maxHp).toBe(Math.round(hull * 1.2));
    expect(r.body.energyCapacity).toBeCloseTo(tank * 1.3, 9);
    r.setPerks(null);
    expect(r.maxHp).toBe(hull);
    expect(r.body.energyCapacity).toBe(tank);
    expect(r.damageScale).toBe(1);
  });

  it('thicker plate arrives with the plate on it', () => {
    const r = armed(EQUIP.BEAM);
    r.hp = 10;
    const before = r.maxHp;
    r.setPerks(perksOf(['plate']));
    expect(r.hp).toBe(10 + r.maxHp - before);
  });

  it('a deeper magazine holds more, and comes back full of it', () => {
    const r = armed(EQUIP.BEAM);
    const had = EQUIP_META.beam.ammo;
    r.setPerks(perksOf(['magazine']));
    r.rearm();
    expect(r.weapons.slots[0].ammo).toBe(Math.ceil(had * 1.35));
    expect(r.weapons.readout()[0].max).toBe(Math.ceil(had * 1.35));
  });

  /** How long from pressing the trigger until `n` rounds are away. */
  const timeFor = (perks, n) => {
    const r = armed(EQUIP.GATLING).setPerks(perks ? perksOf(perks) : null);
    r.rearm();
    const projectiles = new Projectiles(new THREE.Scene(), world, { max: 64 });
    let t = 0;
    while (r.weapons.shotsFired < n && t < 60) {
      r.weapons.update({ firing: true, projectiles }, STEP);
      t += STEP;
    }
    return t;
  };

  it('a quicker trigger and a quicker loader are each quicker', () => {
    const mag = EQUIP_META.gatling.ammo;
    expect(timeFor(['trigger', 'trigger', 'trigger'], mag)).toBeLessThan(timeFor(null, mag));
    // One round past the end of the magazine, so the reload is in it.
    expect(timeFor(['loader'], mag + 1)).toBeLessThan(timeFor(null, mag + 1));
  });
});

describe('what is put on the table', () => {
  it('is three different things', () => {
    const r = armed(EQUIP.BEAM);
    for (let seed = 1; seed < 40; seed++) {
      const ids = drawUpgrades(new Random(seed), r, []).map((u) => u.id);
      expect(new Set(ids).size, `seed ${seed}`).toBe(3);
    }
  });

  it('is only ever what this machine can use', () => {
    // A trigger is not a choice for something that carries a blade. What it
    // has in it and how soon that is back are, now that it runs out.
    const seen = new Set();
    const r = armed(EQUIP.BLADE);
    for (let seed = 1; seed < 80; seed++) {
      for (const u of drawUpgrades(new Random(seed), r, [])) seen.add(u.id);
    }
    expect([...seen].sort()).toEqual(['cell', 'loader', 'magazine', 'overcharge', 'plate', 'salvage', 'volatile']);
  });

  it('stops offering what there is no more of, and runs dry rather than looping', () => {
    const r = armed(EQUIP.BEAM);
    const all = UPGRADES.flatMap((u) => Array(u.most).fill(u.id));
    expect(drawUpgrades(new Random(3), r, all)).toEqual([]);
    const most = UPGRADES.find((u) => u.id === 'volatile').most;
    for (let seed = 1; seed < 40; seed++) {
      expect(drawUpgrades(new Random(seed), r, Array(most).fill('volatile')).map((u) => u.id))
        .not.toContain('volatile');
    }
  });

  it('is counted for the read-out', () => {
    expect(tally(['plate', 'cell', 'plate'])).toEqual([
      { id: 'plate', label: 'THICK PLATE', count: 2 },
      { id: 'cell', label: 'RESERVE CELL', count: 1 },
    ]);
  });
});

describe('keeping one for the run', () => {
  it('is what the end of a stage offers, and an ordinary break does not', () => {
    const run = new SoloRun(field()).begin();
    tick(run, 3);
    clear(run);
    expect(run.offer.kind).toBe('break');
    run.choose(0);
    play(run, () => run.state === 'stageclear');
    expect(run.offer.kind).toBe('upgrade');
    expect(run.offer.choices).toHaveLength(3);
  });

  it('goes on the machine, repairs it, and is still there in the next place', () => {
    const f = field();
    const run = new SoloRun(f).begin();
    play(run, () => run.state === 'stageclear');
    f.player.hp = 1;
    const id = run.choose(1);
    expect(run.taken).toEqual([id]);
    expect(f.player.perks).toEqual(perksOf([id]));
    expect(f.player.hp).toBeGreaterThan(f.player.maxHp * 0.29);
    play(run, () => run.stage === 1 && run.state === 'fighting');
    expect(f.player.perks).toEqual(perksOf([id]));
    expect(run.readout.taken).toHaveLength(1);
  });

  it('choosing is the end of waiting', () => {
    const run = new SoloRun(field()).begin();
    play(run, () => run.state === 'stageclear');
    expect(run.timer).toBeGreaterThan(5);
    run.choose(2);
    expect(run.timer).toBeLessThan(2);
  });

  it('is handed back at the start of the next one', () => {
    const f = field();
    const run = new SoloRun(f).begin();
    play(run, () => run.stage === 3);
    expect(run.taken).toHaveLength(3);
    run.begin();
    expect(run.taken).toEqual([]);
    expect(f.player.perks).toEqual(NO_PERKS);
  });

  it('is not offered after the last place, where there is nothing to use it on', () => {
    const run = new SoloRun(field()).begin();
    play(run, () => run.stage === SOLO_STAGES.length - 1);
    play(run, () => run.state === 'stageclear');
    expect(run.offer).toBe(null);
  });

  it('salvage pays in hull, for a machine still there to be paid', () => {
    const f = field();
    const run = new SoloRun(f).begin();
    tick(run, 3);
    f.player.setPerks(perksOf(['salvage']));
    f.player.hp = 10;
    down(run, run.members[0]);
    expect(f.player.hp).toBeCloseTo(10 + f.player.maxHp * 0.06, 5);
    f.player.alive = false;
    f.player.hp = 0;
    down(run, run.members[1]);
    expect(f.player.hp).toBe(0);
  });

  it('lives cannot be saved up for ever', () => {
    const run = new SoloRun(field()).begin();
    const seen = new Set();
    play(run, () => { if (run.offer) seen.add(run.offer.choices[2].id); return run.cleared; }, 2);
    expect(run.lives).toBe(run.startingLives + SOLO_RULES.spareLives);
    expect(seen, 'and there is something else in its place').toContain('bounty');
  });
});

describe('one after another', () => {
  it('is worth more the longer it goes on, up to a point', () => {
    const run = new SoloRun(field()).begin();
    expect(run.chainWorth).toBe(1);
    tick(run, 3);
    const paid = [];
    for (let i = 0; i < 14; i++) {
      const before = run.score;
      const m = { alive: false };
      run.members.push(m);
      run.onDown(m);
      paid.push(run.score - before);
    }
    expect(paid[1]).toBeGreaterThan(paid[0]);
    expect(paid.at(-1)).toBe(paid[0] * SOLO_RULES.chainMost);
    expect(run.bestChain).toBe(14);
  });

  it('runs out, and does not survive you', () => {
    const f = field();
    const run = new SoloRun(f).begin();
    tick(run, 3);
    down(run, run.members[0]);
    expect(run.readout.chain).toBe(1);
    tick(run, SOLO_RULES.chainWithin + 0.1);
    expect(run.chain).toBe(0);
    down(run, run.members[1]);
    run.onDown(f.player);
    expect(run.chain).toBe(0);
  });
});

describe('a wave that is about something', () => {
  /** Every wave a run of this seed sends, by theme. */
  const sent = (seed, difficulty) => {
    const run = new SoloRun(field(), { seed, difficulty }).begin();
    const out = [];
    let seen = 0;
    play(run, () => {
      if (run.wave !== seen) {
        seen = run.wave;
        out.push({ n: seen, theme: run.theme, specs: run.members.map((m) => m.spec) });
      }
      return run.cleared;
    });
    return out;
  };

  it('is made of what it says it is', () => {
    const met = new Set();
    for (let seed = 1; seed <= 12; seed++) {
      for (const { n, theme, specs } of sent(seed)) {
        if (!theme) continue;
        met.add(theme.id);
        expect(n, theme.id).toBeGreaterThanOrEqual(theme.from);
        for (const s of specs) {
          expect(theme.takes(s), `${theme.label} on wave ${n} sent ${s.preset}`).toBe(true);
        }
        if (theme.id === 'duel') expect(specs).toHaveLength(1);
        else expect(new Set(specs.map((s) => s.preset)).size, theme.id).toBeGreaterThan(1);
      }
    }
    expect([...met].sort(), 'and every one of them turns up').toEqual(THEMES.map((t) => t.id).sort());
  });

  it('never twice running, never early, and never on the wave an elite leads', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let last = null;
      for (const { n, theme } of sent(seed)) {
        if (n < 4 || n % SOLO_RULES.aceEvery === 0) expect(theme, `wave ${n}`).toBe(null);
        if (theme) { expect(theme).not.toBe(last); last = theme; }
      }
    }
  });

  it('comes out of the run’s own seed', () => {
    const shape = (seed) => JSON.stringify(sent(seed).map((w) => w.specs.map((s) => s.preset)));
    expect(shape(7)).toBe(shape(7));
    expect(shape(7), 'and another run is another run').not.toBe(shape(8));
  });

  it('asks for as much as the plain table does, near enough', () => {
    // A theme is a different wave. If it were a harder one, the difficulty
    // setting would be decided by a die.
    const trouble = (specs) => specs.reduce((sum, s) => sum + s.toughness, 0);
    for (let n = 4; n <= 20; n++) {
      if (n % SOLO_RULES.aceEvery === 0) continue;
      const plain = trouble(SoloRun.waveSpecs(n));
      for (const theme of THEMES.filter((t) => n >= t.from)) {
        const got = trouble(SoloRun.waveSpecs(n, 'normal', new Random(n), theme));
        expect(got / plain, `${theme.label} on ${n}`).toBeGreaterThan(0.45);
        expect(got / plain, `${theme.label} on ${n}`).toBeLessThan(1.15);
      }
    }
  });

  it('there is something to send for each, out of the roster there is', () => {
    for (const th of THEMES) expect(OPPONENTS.filter(th.takes).length, th.id).toBeGreaterThan(3);
    expect(REACH.mid).toBeGreaterThan(REACH.close);
  });

  it('is decided during the break, so it can be standing by', () => {
    const f = field();
    const run = new SoloRun(f).begin();
    expect(f.prepared, 'the first one, before it starts').toHaveLength(1);
    play(run, () => run.wave === 6);
    for (let i = 0, from = 0; i < 6; i++) {
      const want = f.prepared[i];
      expect(f.asked.slice(from, from + want.length).map(buildKey), `wave ${i + 1}`)
        .toEqual(want);
      from += want.length;
    }
  });
});
