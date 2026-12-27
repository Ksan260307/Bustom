import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';
import * as THREE from 'three';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  FIELD_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
  makeSkyline: () => null,
}));
vi.mock('../src/game/Kit.js', async (importOriginal) => ({
  ...(await importOriginal()),
  spaceMap: () => null,
  fxSprite: () => null,
  skyPanorama: () => null,
  sfxBytes: () => null,
}));

const { installDom, testWorld } = await import('./helpers/dom.js');
const { FieldScene } = await import('../src/game/FieldScene.js');
const { SoloRun, DIFFICULTY_ORDER } = await import('../src/game/SoloRun.js');
const { SOLO_BALANCE } = await import('../src/game/SoloBalance.js');
const { Crystals, CRYSTAL } = await import('../src/game/Crystals.js');
const { Robot } = await import('../src/game/Robot.js');
const { InputManager } = await import('../src/zmf/InputManager.js');
const { KineticFeedback } = await import('../src/zmf/KineticFeedback.js');
const { PRESETS } = await import('../src/core/Roster.js');

// ============================================================
//  What is true of a run and not of a match: how long your machine lasts,
//  and what there is to pick up. See SoloBalance.js.
// ============================================================

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const STEP = 1 / 60;

describe('a run has numbers of its own', () => {
  it('for every setting there is', () => {
    expect(Object.keys(SOLO_BALANCE).sort()).toEqual([...DIFFICULTY_ORDER].sort());
  });

  it('five times the hull on NORMAL, and less the harder it gets', () => {
    expect(SOLO_BALANCE.normal.hull).toBe(5);
    const hulls = DIFFICULTY_ORDER.map((id) => SOLO_BALANCE[id].hull);
    for (let i = 1; i < hulls.length; i++) expect(hulls[i]).toBeLessThan(hulls[i - 1]);
    expect(Math.min(...hulls)).toBeGreaterThan(1);
  });

  it('and something to pick up only on the low ones', () => {
    const { easy, normal, ...rest } = SOLO_BALANCE;
    for (const { crystals } of Object.values(rest)) expect(crystals).toBe(null);
    const worth = ({ crystals: c }) => c.heals / c.every;
    expect(worth(easy)).toBeGreaterThan(worth(normal));
    for (const { crystals: c } of [easy, normal]) expect(c.ace).toBeGreaterThan(c.heals);
  });
});

describe('a machine that lasts longer', () => {
  const made = (stout = 1) => {
    const r = new Robot(PRESETS.biped.build(), testWorld());
    r.body.reset(V(0, r.body.rideHeight, 0));
    return r.setStout(stout);
  };

  it('takes that many times as much', () => {
    const one = made();
    const five = made(5);
    expect(five.maxHp).toBe(one.maxHp * 5);
    expect(five.hp).toBe(five.maxHp);
    let hits = 0;
    while (five.alive && hits < 1000) { five.damage(one.maxHp / 10); hits++; }
    expect(hits).toBe(50);
  });

  it('and is rocked, lit up and thrown by a blow exactly as it was', () => {
    const felt = [1, 5].map((k) => {
      const r = made(k);
      r.damage(r.frame * 0.3, V(0, 2, 3), { dir: V(0, 0, -1) });
      const { rocked, hitFlash, hurtThisFrame } = r;
      const v = r.body.inertia.velocity.length();
      return { rocked, hitFlash, hurtThisFrame, v };
    });
    expect(felt[0].rocked).toBeGreaterThan(0);
    for (const k of Object.keys(felt[0])) expect(felt[1][k], k).toBeCloseTo(felt[0][k], 6);
  });

  it('keeps what share of itself it had, whichever way it is changed', () => {
    const r = made();
    r.hp = r.maxHp * 0.4;
    r.setStout(5);
    expect(r.hp / r.maxHp).toBeCloseTo(0.4, 6);
    r.setStout(1);
    expect(r.hp / r.maxHp).toBeCloseTo(0.4, 6);
    expect(r.maxHp).toBe(made().maxHp);
  });

  it('and what it picks up on the way is on top of that', () => {
    const r = made(5);
    const was = r.maxHp;
    r.setToughness(1.2);
    expect(r.maxHp).toBeCloseTo(was * 1.2, -1);
    expect(r.setToughness(1).maxHp).toBe(was);
  });

  it('is mended by a share, up to whole and no further, and not when it is gone', () => {
    const r = made(5);
    r.hp = r.maxHp * 0.5;
    expect(r.mend(0.2)).toBeCloseTo(r.maxHp * 0.2, 3);
    expect(r.mend(9)).toBeCloseTo(r.maxHp * 0.3, 3);
    expect(r.hp).toBe(r.maxHp);
    r.alive = false;
    r.hp = 0;
    expect(r.mend(0.5)).toBe(0);
    expect(r.hp).toBe(0);
  });
});

describe('the crystals', () => {
  let made;
  const lying = (world = testWorld()) => {
    made = new Crystals(new THREE.Scene(), world);
    return made.ready(7, true);
  };
  /** Somebody to pick them up, `share` of the way whole. */
  const hurt = (at, share = 0.5) => ({
    alive: true, hp: 100 * share, maxHp: 100, hitRadius: 1, position: at,
  });
  const run = (c, seconds, who = null, all = false) => {
    let got = 0;
    for (let i = 0; i < seconds * 60; i++) got += c.update(STEP, who, all);
    return got;
  };
  afterEach(() => made?.dispose());

  it('come out, come down, and hang off the floor', () => {
    const c = lying().scatter(V(0, 6, 0), 0.1);
    expect(c.count).toBe(CRYSTAL.pieces);
    run(c, 4);
    for (const p of c.pool) {
      if (p.left <= 0) continue;
      expect(p.at.y).toBeCloseTo(CRYSTAL.hangs, 1);
      expect(Math.hypot(p.at.x, p.at.z), 'not all in one heap').toBeGreaterThan(1);
    }
  });

  it('go to somebody who needs them, and come to what was thrown', () => {
    const c = lying().scatter(V(0, 3, 0), 0.1);
    expect(run(c, 3, hurt(V(6, 2, 0)))).toBeCloseTo(0.1, 6);
    expect(c.count).toBe(0);
  });

  it('are seen to fall before they go to anybody', () => {
    const c = lying().scatter(V(0, 3, 0), 0.1);
    expect(run(c, CRYSTAL.loose * 0.9, hurt(V(0, 2, 0)))).toBe(0);
  });

  it('wait for somebody who does not, or who is too far away', () => {
    const whole = lying().scatter(V(0, 3, 0), 0.1);
    expect(run(whole, 3, hurt(V(2, 2, 0), 1))).toBe(0);
    expect(whole.count).toBe(CRYSTAL.pieces);
    const far = lying().scatter(V(0, 3, 0), 0.1);
    expect(run(far, 3, hurt(V(60, 2, 0)))).toBe(0);
    expect(far.count).toBe(CRYSTAL.pieces);
  });

  it('and come from wherever they are once the field is clear', () => {
    const c = lying().scatter(V(-50, 3, 0), 0.1);
    expect(run(c, 4, hurt(V(50, 2, 0)), true)).toBeCloseTo(0.1, 6);
  });

  it('do not lie there for ever', () => {
    const c = lying().scatter(V(0, 3, 0), 0.1);
    run(c, CRYSTAL.lasts - 1);
    expect(c.count).toBe(CRYSTAL.pieces);
    run(c, 1.5);
    expect(c.count).toBe(0);
  });

  it('stay in the arena, and out of the walls', () => {
    const wall = new THREE.Box3(V(3, 0, -40), V(9, 30, 40));
    const c = lying(testWorld([wall]));
    for (let i = 0; i < 8; i++) c.scatter(V(i % 2 ? 0 : 114, 4, 0), 0.1, 5, 4);
    run(c, 4);
    for (const p of c.pool) {
      if (p.left <= 0) continue;
      expect(wall.containsPoint(p.at)).toBe(false);
      expect(Math.hypot(p.at.x, p.at.z)).toBeLessThan(120);
    }
  });

  it('hang where they are where nothing falls', () => {
    const c = lying(testWorld([], { gravity: 0 })).scatter(V(0, 40, 0), 0.1);
    run(c, 5);
    const were = c.pool.filter((p) => p.left > 0).map((p) => p.at.clone());
    run(c, 1);
    c.pool.filter((p) => p.left > 0).forEach((p, i) => {
      expect(p.at.distanceTo(were[i])).toBeLessThan(0.3);
      expect(p.at.y).toBeGreaterThan(20);
    });
  });

  it('are never more than there is room for, and the oldest makes way', () => {
    const c = lying();
    for (let i = 0; i < 40; i++) { c.scatter(V(0, 3, 0), 0.1); c.update(STEP, null); }
    expect(c.count).toBe(c.pool.length);
    expect(Math.min(...c.pool.map((p) => p.left))).toBeGreaterThan(CRYSTAL.lasts - 0.5);
  });

  it('fall the same way in the same run', () => {
    const where = () => {
      const c = lying().scatter(V(0, 3, 0), 0.1);
      run(c, 1);
      return c.pool.map((p) => p.at.toArray());
    };
    expect(where()).toEqual(where());
  });
});

describe('and in the arena', () => {
  let dom;
  let field;
  beforeEach(() => {
    dom = installDom();
    const canvas = dom.document.createElement('canvas');
    field = new FieldScene({
      renderer: {
        getDrawingBufferSize: (v) => (v ? v.set(1280, 720) : { x: 1280, y: 720 }),
        getPixelRatio: () => 1,
        setRenderTarget() {}, render() {}, setSize() {}, clear() {},
        getRenderTarget: () => null, setClearColor() {}, shadowMap: {},
        capabilities: { getMaxAnisotropy: () => 1 },
      },
      hudCanvas: canvas, input: new InputManager(canvas), feedback: new KineticFeedback(), post: null,
    });
    field.load(PRESETS.biped.build());
    field.active = true;
  });
  afterEach(() => { dom.restore(); });

  const enter = (difficulty) => {
    const run = new SoloRun(field, { difficulty, seed: 11 });
    field.setDirector(run);
    for (let i = 0; i < 600 && !run.members.length; i++) field.update(STEP);
    return run;
  };

  it('the machine you brought is tougher for as long as the run lasts', () => {
    const built = field.player.maxHp;
    enter('normal');
    expect(field.player.maxHp).toBe(built * 5);
    expect(field.player.hp).toBe(field.player.maxHp);
    field.setDirector(null);
    expect(field.player.maxHp, 'and not on the practice field after it').toBe(built);
  });

  it('nobody in a match is, whatever was being played before it', () => {
    enter('easy');
    const builds = [PRESETS.biped.build(), PRESETS.biped.build()];
    field.setNetplay({ seed: 5, rules: undefined }, builds, 0);
    const [me, them] = field.netSeats;
    expect(me.stout).toBe(1);
    expect(me.maxHp).toBe(them.maxHp);
    expect(field.crystals.count).toBe(0);
    expect(field.crystals.stones.visible).toBe(false);
  });

  it('putting one down on EASY leaves something, and picking it up mends you', () => {
    const run = enter('easy');
    const p = field.player;
    p.hp = p.maxHp * 0.5;
    const [first] = run.members;
    first.body.position.copy(p.position).add(V(5, 0, 0));
    first.syncTransform();
    first.damage(1e9);
    let most = p.hp;
    field.enemyFire = false;
    for (let i = 0; i < 150; i++) { field.update(STEP); most = Math.max(most, p.hp); }
    expect(most / p.maxHp).toBeGreaterThan(0.55);
  });

  it('and on HARD there is nothing', () => {
    const run = enter('hard');
    run.members[0].damage(1e9);
    for (let i = 0; i < 5; i++) field.update(STEP);
    expect(run.kills).toBe(1);
    expect(field.crystals.count).toBe(0);
  });
});
