import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  FIELD_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
  makeSkyline: () => null,
}));

// The kit is optional assets fetched at runtime; keep the real module and
// silence only the parts that would reach for a file.
vi.mock('../src/game/Kit.js', async (importOriginal) => ({
  ...(await importOriginal()),
  spaceMap: () => null,
  fxSprite: () => null,
  skyPanorama: () => null,
  sfxBytes: () => null,
}));

const { installDom } = await import('./helpers/dom.js');
const { FieldScene } = await import('../src/game/FieldScene.js');
const { InputManager } = await import('../src/zmf/InputManager.js');
const { KineticFeedback } = await import('../src/zmf/KineticFeedback.js');
const { PRESETS } = await import('../src/core/Assembly.js');
const { ARENA_ORDER } = await import('../src/game/Arenas.js');

// ============================================================
//  The fight.
//
//  The last module in the game with nothing on it, and the one that most
//  wanted a renderer before it would build. What is worth holding here is
//  not the fighting — the physics, the weapons and the match clock all have
//  their own tests — but the SEAMS: the places where a screen-level setting
//  meets a fight that two computers have to agree about exactly.
//
//  The clearest of those is the comfort setting. Slowing the moving cover
//  down for somebody who asked for less motion is a kindness in free play
//  and a desync in a match, because where the cover IS is a fight decision.
//  Somebody had already thought of that and written the guard; nothing was
//  holding it.
// ============================================================

function fakeRenderer() {
  return {
    getDrawingBufferSize: (v) => (v ? v.set(1280, 720) : { x: 1280, y: 720 }),
    getPixelRatio: () => 1,
    setRenderTarget() {},
    render() {},
    setSize() {},
    clear() {},
    getRenderTarget: () => null,
    setClearColor() {},
    shadowMap: {},
    capabilities: { getMaxAnisotropy: () => 1 },
  };
}

describe('the fight screen', () => {
  let dom;
  let field;

  beforeEach(() => {
    dom = installDom();
    const canvas = dom.document.createElement('canvas');
    field = new FieldScene({
      renderer: fakeRenderer(),
      hudCanvas: canvas,
      input: new InputManager(canvas),
      feedback: new KineticFeedback(),
      post: null,
    });
  });

  afterEach(() => { dom.restore(); });

  it('builds, with a place to fight in', () => {
    expect(field.world, 'no world').toBeTruthy();
    expect(ARENA_ORDER, 'started somewhere that is not a place')
      .toContain(field.world.arenaId);
  });

  it('moves to another place and takes the last one down', () => {
    const first = field.world.group;
    field.setArena('canyon');
    expect(field.world.arenaId).toBe('canyon');
    expect(first.parent, 'the old arena is still in the scene').toBe(null);
  });

  it('and can walk every place there is', () => {
    for (const id of ARENA_ORDER) {
      expect(() => field.setArena(id), `${id} would not build`).not.toThrow();
      expect(field.world.arenaId).toBe(id);
    }
  });

  it('does not pile arenas up over a run', () => {
    // A solo run walks seven of them. Each one left behind is an arena's
    // worth of geometry held for the rest of the session.
    const count = () => {
      let n = 0;
      field.scene.traverse(() => { n++; });
      return n;
    };
    field.setArena('city');
    const after = count();
    for (let i = 0; i < 6; i++) field.setArena(ARENA_ORDER[i % ARENA_ORDER.length]);
    field.setArena('city');
    expect(count(), 'the scene grew across arena changes').toBe(after);
  });

  it('slows the moving cover for somebody who asked for less motion', () => {
    field.setNetplay(null);
    field.setReducedMotion(true);
    expect(field.world.moverRate, 'the cover still runs at full speed')
      .toBeLessThan(1);
  });

  it('but never in a match, where the cover has to be in one place', () => {
    /*
     * Where the cover IS is a fight decision, and a fight here is
     * deterministic — so a comfort setting that moved it would put two
     * machines in different arenas and call it a desync. The guard was
     * already written; this is what holds it there.
     */
    field.netplay = {};
    field.setReducedMotion(true);
    expect(field.world.moverRate, 'a comfort setting changed a match')
      .toBe(1);
  });

  it('and turns the read-out’s speed lines off with it', () => {
    field.setReducedMotion(true);
    expect(field.hud.speedLines).toBe(false);
    field.setReducedMotion(false);
    expect(field.hud.speedLines).toBe(true);
  });

  it('lets free play have the guns cold, which a run does not', () => {
    field.setEnemyFire(false);
    expect(field.enemyFire).toBe(false);
    field.setEnemyFire(true);
    expect(field.enemyFire).toBe(true);
  });

  it('starts from the same arena for the same seed', () => {
    // Cover that was shot away comes back, or one seed gives two fights.
    // A machine goes on first: the app always loads before it restarts, and
    // restart reaches into the player to put it back on its mark.
    field.load(PRESETS.biped.build());
    field.setArena('works');
    field.restart(12345);
    const a = field.seed;
    field.restart(12345);
    expect(field.seed).toBe(a);
    expect(field.time, 'the clock did not go back to nought').toBe(0);
  });

  it('puts a machine on the field', () => {
    field.load(PRESETS.biped.build());
    expect(field.player, 'nobody is standing there').toBeTruthy();
  });

  it('hands the read-out a speed across the ground, not through the air', () => {
    /*
     * `speed` is the three-dimensional magnitude — right for the physics,
     * wrong for a player being told how fast they are travelling. Dropped
     * from a height it read 164.9 m/s while crossing the ground at 0.00.
     */
    field.load(PRESETS.biped.build());
    const tel = field.player.body.telemetry();
    expect(typeof tel.planarSpeed, 'the read-out has nothing honest to show')
      .toBe('number');
    expect(tel.planarSpeed).toBeLessThanOrEqual(tel.speed + 1e-6);
  });

  it('enters and leaves, and pauses without stopping dead', () => {
    field.load(PRESETS.biped.build());
    expect(() => {
      field.enter();
      field.setPaused(true);
      field.setPaused(false);
      field.exit();
    }).not.toThrow();
  });

  it('lights the place it opens in, not only the ones it moves to', () => {
    // Setting the arena you are already in does nothing, so the exposure
    // only ever arrived with a CHANGE of place.
    field.load(PRESETS.biped.build());
    field.enter();
    expect(field.renderer.toneMappingExposure).toBeCloseTo(field.arena.exposure);
    field.exit();
    field.enter();
    expect(field.renderer.toneMappingExposure, 'and again on the way back')
      .toBeCloseTo(field.arena.exposure);
  });

  it('lets go of a networked session when the screen does', () => {
    // Nothing good comes of a socket outliving the screen.
    field.load(PRESETS.biped.build());
    field.setNetplay({ isHost: true, seed: 1 }, [], 0);
    expect(field.netplay).toBeTruthy();
    field.setNetplay(null);
    expect(field.netplay, 'a session outlived the screen').toBe(null);
  });

  it('and of a recording', () => {
    field.setReplay(null);
    expect(field.replay ?? null).toBe(null);
  });

  // ---------------------------------------------------------- weight

  /** Step the fight, the way the app does. */
  const run = (n) => {
    for (let i = 0; i < n; i++) {
      field.input.update(1 / 60);
      field.update(1 / 60);
      field.input.endFrame();
    }
  };
  /** Rules that decide nothing, for the parts that ask whether there are any. */
  const rules = (over = {}) => ({
    remaining: 2, onDown() {}, update() {}, begin() {}, readout: {}, ...over,
  });

  it('says so when a tower comes down', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    const pillar = field.world.pillars[0];
    field.projectiles.wear(pillar.box.getCenter(pillar.box.min.clone()), 1e9);
    expect(field.debris.pieceCount).toBe(0);
    run(1);
    expect(field.debris.pieceCount, 'it was there, and then it was not').toBeGreaterThan(8);
    expect(field.projectiles.broken, 'once').toEqual([]);
    expect(field.hitPulse).toBeGreaterThan(0);
  });

  it('holds the picture on a kill, for a few frames', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    expect(field.tempo.idle).toBe(true);
    field.enemies[0].damage(1e9, field.player.position);
    run(1);
    expect(field.tempo.held).toBeGreaterThan(0.02);
    field.restart(3);
    expect(field.tempo.idle, 'and does not carry it into the next fight').toBe(true);
  });

  it('lets the last one of a wave fall slower than the rest', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    field.director = rules({ remaining: 1 });
    field.enemies[0].damage(1e9, field.player.position);
    run(1);
    expect(field.tempo.slowT, 'there is another one').toBe(0);
    field.director = rules({ remaining: 0 });
    field.enemies[1].damage(1e9, field.player.position);
    run(1);
    expect(field.tempo.slowT).toBeGreaterThan(0.3);
  });

  it('a wreck takes its neighbours with it, once you have been given that', () => {
    const beside = (perks) => {
      field.load(PRESETS.biped.build());
      field.enter();
      field.director = rules();
      field.player.setPerks(perks);
      const [a, b, c] = field.enemies;
      b.position.copy(a.position).x += 5;
      c.position.copy(a.position).x += 90;
      a.revive(a.position.clone());
      a.damage(1e9, field.player.position);
      const was = [b.hp, c.hp];
      field._checkDeaths();
      return [was[0] - b.hp, was[1] - c.hp];
    };
    expect(beside(null)).toEqual([0, 0]);
    const [near, far] = beside({ ...field.player.perks, volatile: 0.35 });
    expect(near).toBeGreaterThan(0);
    expect(far).toBe(0);
  });

  it('puts the next wave together during the break, and only what is short', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    field.director = rules();
    field.retireEnemies();
    const have = field.retired[0].presetKey;
    const shelf = field.retired.length;
    field.prepare([have, 'gnat', 'gnat']);
    run(4);
    expect(field.retired, 'not all in the first step').toHaveLength(shelf);
    run(60);
    expect(field.retired).toHaveLength(shelf + 2);
    expect(field.enemies, 'and none of them is in the fight').toHaveLength(0);
    for (const e of field.retired) expect(e.object3D.visible).toBe(false);

    // Which is then where the wave comes from.
    const waiting = field.retired.filter((e) => e.presetKey === 'gnat');
    expect(waiting).toContain(field.spawnEnemy({ preset: 'gnat' }));
  });

  it('a wave that will not wait still gets its machines, and only once', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    field.director = rules();
    field.retireEnemies();
    field.prepare(['dart']);
    const bot = field.spawnEnemy({ preset: 'dart' });
    run(60);
    expect(field.enemies).toEqual([bot]);
    expect(field.retired.some((e) => e.presetKey === 'dart'), 'built a second one').toBe(false);
  });
});
