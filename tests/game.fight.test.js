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
const { hashFight, hex } = await import('../src/net/StateHash.js');
const { PROJECTILE_POOL } = await import('../src/core/constants.js');

// ============================================================
//  A fight, actually run.
//
//  The layer above the last file: not "does the screen build" but "does a
//  fight on it behave". Everything the netcode and the recordings rest on
//  is here — one seed, a fixed step, and the same numbers on both sides —
//  and none of it had ever been run end to end in a test. The lockstep
//  tests drive the transport; the match tests drive the clock; nothing
//  drove the fight itself and asked whether it came out the same twice.
//
//  Which matters more than it sounds. Every desync, every recording that
//  plays back a fight that never happened, and every "it worked on my
//  machine" starts as a difference this would catch.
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

/** A fight, set up the way the app sets one up. */
function fight(dom, { seed = 1234, arena = 'proving', preset = 'biped' } = {}) {
  const canvas = dom.document.createElement('canvas');
  const field = new FieldScene({
    renderer: fakeRenderer(),
    hudCanvas: canvas,
    input: new InputManager(canvas),
    feedback: new KineticFeedback(),
    post: null,
  });
  field.setArena(arena);
  field.load(PRESETS[preset].build());
  field.restart(seed);
  field.enter();
  return field;
}

/** Run the simulation for `seconds`, at the step the game uses. */
function run(field, seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) field.update(1 / 60);
  return field;
}

/** What the whole fight looks like right now, as one number. */
const snapshot = (field) => hex(hashFight({
  robots: [field.player, ...field.enemies],
  projectiles: field.projectiles ?? null,
  random: field.random,
}));

describe('a fight, run twice', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('comes out identical from the same seed', () => {
    /*
     * The promise everything else is built on. Two machines in a match run
     * the same simulation from the same seed and only exchange presses; a
     * recording replays one the same way. If this is not exactly true, both
     * of those are broken and neither says so — the fight simply drifts.
     */
    const a = fight(dom, { seed: 20260907 });
    a.spawnEnemy({ preset: 'gnat', style: 'orbit', range: 20 });
    run(a, 6);
    const first = snapshot(a);

    const b = fight(dom, { seed: 20260907 });
    b.spawnEnemy({ preset: 'gnat', style: 'orbit', range: 20 });
    run(b, 6);

    expect(snapshot(b), 'the same seed produced a different fight').toBe(first);
  });

  it('and differently from a different one', () => {
    // The other half: a seed that changes nothing would be a seed that is
    // not being used, and this test would pass for the wrong reason.
    const a = fight(dom, { seed: 1 });
    a.spawnEnemy({ preset: 'gnat' });
    run(a, 6);

    const b = fight(dom, { seed: 2 });
    b.spawnEnemy({ preset: 'gnat' });
    run(b, 6);

    expect(snapshot(b), 'two seeds gave one fight').not.toBe(snapshot(a));
  });

  it('stays identical over a long one', () => {
    // Divergence compounds: a difference too small to see at six seconds is
    // a machine in the wrong place at sixty.
    const a = fight(dom, { seed: 777 });
    a.spawnEnemy({ preset: 'dart', style: 'orbit' });
    a.spawnEnemy({ preset: 'tick', style: 'rush' });
    run(a, 30);

    const b = fight(dom, { seed: 777 });
    b.spawnEnemy({ preset: 'dart', style: 'orbit' });
    b.spawnEnemy({ preset: 'tick', style: 'rush' });
    run(b, 30);

    expect(snapshot(b), 'the fights drifted apart over thirty seconds')
      .toBe(snapshot(a));
  });

  it('and in every place there is', () => {
    // The arena is part of the simulation: the ground the legs find, the
    // cover the rounds stop against, the gravity. A place that is not
    // deterministic is a place that cannot be fought in over a wire.
    for (const arena of ['proving', 'city', 'canyon', 'orbit', 'moon']) {
      const a = fight(dom, { seed: 99, arena });
      a.spawnEnemy({ preset: 'gnat' });
      run(a, 4);
      const b = fight(dom, { seed: 99, arena });
      b.spawnEnemy({ preset: 'gnat' });
      run(b, 4);
      expect(snapshot(b), `${arena} is not deterministic`).toBe(snapshot(a));
    }
  });
});

describe('a fight, left running', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('does not grow while it is fought', () => {
    /*
     * Two minutes of four machines shooting at each other. Everything here
     * is pooled — projectiles, effects, debris, the opponents themselves —
     * and a pool that grows is a pool that is not being returned to.
     */
    const field = fight(dom, { seed: 5 });
    for (const preset of ['gnat', 'dart', 'tick']) {
      field.spawnEnemy({ preset, style: 'rush', range: 12, aggression: 1 });
    }
    run(field, 5);

    const count = () => {
      let n = 0;
      field.scene.traverse(() => { n++; });
      return n;
    };
    /*
     * Bounded, not monotonic. Muzzle flashes, sparks and debris come and go,
     * so the count at any instant is the fight plus whatever is mid-flight —
     * measured over seven minutes it oscillates about four percent and does
     * not trend. What a leak would look like is the ceiling climbing.
     */
    const settled = count();
    let peak = settled;
    for (let m = 0; m < 4; m++) { run(field, 30); peak = Math.max(peak, count()); }
    expect(peak, 'the scene kept growing over two minutes of fighting')
      .toBeLessThan(settled * 1.15);
  });

  it('keeps the rounds inside the pool they were given', () => {
    // Sized for the worst legal case in an earlier pass. Going past it does
    // not throw — it silently deletes a round in flight, and the hit test
    // lives on the round.
    const field = fight(dom, { seed: 6 });
    for (const preset of ['biped', 'dart', 'tick']) {
      field.spawnEnemy({ preset, style: 'rush', aggression: 1, range: 8 });
    }
    let peak = 0;
    for (let i = 0; i < 60 * 90; i++) {
      field.update(1 / 60);
      peak = Math.max(peak, field.projectiles?.live?.length ?? 0);
    }
    expect(peak, `${peak} rounds in flight against a pool of ${PROJECTILE_POOL}`)
      .toBeLessThanOrEqual(PROJECTILE_POOL);
  });

  it('shelves an opponent between waves rather than building another one', () => {
    /*
     * A run is twenty waves drawn from the same two dozen machines, and
     * building a rig costs 379ms for the largest of them. So a wave does not
     * throw its opponents away: `retireEnemies` takes them off the field and
     * puts them on a shelf, and the next wave asks the shelf first.
     *
     * Dying is NOT what shelves a machine — a wreck stays where it fell, and
     * taking a machine off the field is deliberately not counted as a kill.
     * The wave ending is what clears them.
     */
    const field = fight(dom, { seed: 7 });
    const gnat = field.spawnEnemy({ preset: 'gnat' });
    const brains = field.ais.length;

    field.retireEnemies();
    expect(field.enemies.length, 'the field was not cleared').toBe(0);
    expect(field.retired, 'nothing was put on the shelf').toContain(gnat);

    const next = field.spawnEnemy({ preset: 'gnat' });
    expect(next, 'built a new machine instead of taking the shelved one')
      .toBe(gnat);
    expect(field.ais.length, 'a second brain for the same machine')
      .toBe(brains);
  });

  it('and builds a new one when the shelf has nothing of that kind', () => {
    const field = fight(dom, { seed: 8 });
    const before = field.enemies.length;
    const gnat = field.spawnEnemy({ preset: 'gnat' });
    const dart = field.spawnEnemy({ preset: 'dart' });
    expect(dart, 'two different machines came back the same').not.toBe(gnat);
    expect(field.enemies.length).toBe(before + 2);
  });

  it('survives every machine in the game being sent at it', () => {
    // A run draws from the whole roster. One preset that will not spawn is
    // a wave that never arrives.
    const field = fight(dom, { seed: 9 });
    for (const id of Object.keys(PRESETS)) {
      expect(() => field.spawnEnemy({ preset: id }), `${id} would not spawn`)
        .not.toThrow();
    }
    expect(() => run(field, 2)).not.toThrow();
  });
});
