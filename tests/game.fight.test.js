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
const { PROJECTILE_POOL, EQUIP } = await import('../src/core/constants.js');
const { OPPONENTS, REACH } = await import('../src/game/SoloRun.js');
const { ARENAS } = await import('../src/game/Arenas.js');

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

describe('what an opponent turns up holding', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('is what the roster says, the first time and off the shelf', () => {
    /*
     * An opponent never changes weapon, and for as long as it simply held the
     * first plate on the machine, rebuilding a preset for its looks re-armed
     * it: a siege frame stood in the last wave holding up a shield it never
     * raised, and nothing anywhere had been asked to notice.
     */
    const field = fight(dom, { seed: 12 });
    for (const pass of ['built', 'shelved']) {
      field.retireEnemies();
      for (const o of OPPONENTS) {
        const bot = field.spawnEnemy(o);
        expect(bot.weapons.active?.type, `${o.label}, ${pass}`).toBe(o.gun);
      }
    }
  });

  it('and reaches the player from where it likes to stand', () => {
    // The half that a name in a table cannot promise: HAULER keeps ninety
    // metres and had been handed a gun whose rounds stop existing at
    // forty-nine, so it circled the arena and never once pulled the trigger.
    const field = fight(dom, { seed: 13 });
    field.retireEnemies();
    for (const o of OPPONENTS) {
      const bot = field.spawnEnemy(o);
      const ai = field.ais.find((x) => x.robot === bot);
      // A blade has no reach. What it has instead is a machine that comes in.
      if (o.gun === EQUIP.BLADE) expect(o.range, o.label).toBe(REACH.contact);
      else expect(ai._reach(), `${o.label} cannot reach from ${o.range} m`).toBeGreaterThan(o.range);
    }
  });
});

/** One of the roster, alone, against somebody who cannot be shot down. */
const alone = (field, label) => {
  field.retireEnemies();
  field.restart(5);
  field.enter();
  field.retireEnemies();
  const listed = OPPONENTS.find((o) => o.label === label);
  const bot = field.spawnEnemy({ ...listed, aggression: 1 });
  field.player.damage = () => {};
  return { listed, bot, ai: field.ais.find((a) => a.robot === bot) };
};

describe('an opponent where nothing pulls it back down', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('stays near the distance it fights at, on the Moon', () => {
    /*
     * The rhythms were written for a floor that is there again two seconds
     * after a hop. At 1.62 the next hop came seven seconds into a fall that
     * takes twenty, so each was stacked on the last: MITE and POGO spent
     * ninety-nine seconds in a hundred out of the range they are listed at,
     * which from below is an arena with nobody in it.
     *
     * One of each way of moving, and TICK, which has a blade. See below.
     */
    const field = fight(dom, { arena: 'moon' });
    for (const label of ['MITE', 'POGO', 'LANCE', 'QUILL', 'TICK']) {
      const { listed, bot } = alone(field, label);
      const far = Math.max(60, listed.range * 1.8);
      let out = 0;
      let top = 0;
      for (let i = 0; i < 60 * 45; i++) {
        field.update(1 / 60);
        top = Math.max(top, bot.position.y);
        // It starts in the far corner. Getting here is not what is asked.
        if (i >= 60 * 15 && bot.position.distanceTo(field.player.position) > far) out++;
      }
      expect(out / (60 * 30), `${label}, share of the time out of range`).toBeLessThan(0.1);
      expect(top, `${label}, how high it got`).toBeLessThan(45);
    }
  });

  it('and still hops clean over a building, floats, and is back before the next one', () => {
    // The other way to pass the test above is to nail them to the floor, or
    // to cut a hop short the moment it looks high, or to hold them all in a
    // row under the limit. What the place says about itself is one jump over
    // a building and a long time in the air; and it has to END, because left
    // to fall by itself this one is still up there when the next begins.
    const field = fight(dom, { arena: 'moon' });
    const tallest = Math.max(...ARENAS.moon.pillars.map((p) => p[3]));
    const { bot } = alone(field, 'MITE');
    let peak = 0;
    let left = 0;
    let back = 0;
    for (let i = 1; i <= 60 * 40 && !back; i++) {
      field.update(1 / 60);
      const { y } = bot.position;
      peak = Math.max(peak, y);
      if (!left && y > 8) left = i;
      if (left && y < 5) back = i;
    }
    expect(peak, 'one hop, against the tallest thing standing').toBeGreaterThan(tallest * 1.5);
    expect((back - left) / 60, 'seconds up there').toBeGreaterThan(5);
    expect((back - left) / 60, 'seconds up there').toBeLessThan(12);
  });

  it('and does none of it anywhere else', () => {
    // Ordinary gravity brings a machine down by itself, and weightless there
    // is no down. Asked from sixty metres up, where the Moon would have it
    // pushing for the floor.
    const field = fight(dom);
    for (const id of Object.keys(ARENAS)) {
      field.setArena(id);
      for (const label of ['MITE', 'POGO', 'QUILL']) {
        const { bot, ai } = alone(field, label);
        bot.position.set(0, 60, 20);
        let pushed = false;
        for (let i = 0; i < 60 * 2; i++) {
          field.update(1 / 60);
          pushed ||= ai.input.isDown('down') || ai.input.look.pitch !== 0;
        }
        expect(pushed, `${label} in ${id}`).toBe(id === 'moon');
      }
    }
  });
});

describe('an opponent that has just cut something', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('does not ride its own boost to the ceiling', () => {
    /*
     * A cut turns the whole machine to what it is cutting, up and down as
     * well as round. The stick brings a player's nose back; an opponent had
     * nothing that would, so the first cut made up at something taller left
     * it pointing at the sky, and it lit its boost to close the distance. TICK
     * is the only one that fights with a blade, and it spent four fifths of a
     * fight pressed against the top of an arena with ordinary gravity in it.
     */
    for (const arena of ['proving', 'flats']) {
      const field = fight(dom, { arena });
      const { bot } = alone(field, 'TICK');
      let cut = false;
      let out = 0;
      let top = 0;
      const steps = 60 * 60;
      for (let i = 0; i < steps; i++) {
        // Somebody who keeps moving. Against one who stands still it may
        // never get its blade out, and then this has asked nothing.
        field.input.move.set(Math.sin(i / 50) > 0 ? 1 : -1, 0, 0);
        field.input.intensity = 1;
        field.update(1 / 60);
        cut ||= bot.weapons.swing.on;
        top = Math.max(top, bot.position.y);
        if (i >= 60 * 15 && bot.position.distanceTo(field.player.position) > 60) out++;
      }
      expect(cut, `${arena}: it never made a cut`).toBe(true);
      expect(top, `${arena}, how high it got`).toBeLessThan(45);
      expect(out / (steps - 60 * 15), `${arena}, share of the time out of reach`).toBeLessThan(0.1);
    }
  });
});
