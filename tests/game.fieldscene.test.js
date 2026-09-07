import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';

vi.mock('../src/game/Sky.js', () => ({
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
});
