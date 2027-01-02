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

const { installDom, stripEquips } = await import('./helpers/dom.js');
const { FieldScene } = await import('../src/game/FieldScene.js');
const { InputManager } = await import('../src/zmf/InputManager.js');
const { KineticFeedback } = await import('../src/zmf/KineticFeedback.js');
const { PRESETS } = await import('../src/core/Roster.js');
const { ARENA_ORDER } = await import('../src/game/Arenas.js');
const { hashFight } = await import('../src/net/StateHash.js');
const { LoopbackHub } = await import('../src/net/Transport.js');
const { Session } = await import('../src/net/Session.js');
const { Replay } = await import('../src/game/Replay.js');
const { EQUIP_META, WEAPON_TYPES, STEP } = await import('../src/core/constants.js');
const { ARMS } = await import('../src/core/Arms.js');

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

  it('hears a dash that happened, and not a key that was pressed', () => {
    field.load(PRESETS.biped.build());
    const heard = [];
    field.feedback.dash = (w, from) => heard.push(from);
    field.feedback.ignite = () => heard.push('lit');
    const { body } = field.player;
    field._launches();
    field.input.dash = { dir: { x: 1, y: 0, z: 0 } };
    field._launches();
    expect(heard, 'pressed is not thrown').toEqual([]);
    body.dashes++;
    field._launches();
    field._launches();
    expect(heard, 'once, and here').toEqual([null]);
    body.boosting = true;
    for (let i = 0; i < 5; i++) field._launches();
    expect(heard, 'and it catches once').toEqual([null, 'lit']);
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

  /** The trigger held for `n` steps, and what came out of the machine. */
  const NOTHING = {
    rounds: 0, hits: 0, beams: 0, tracers: 0, glow: 0, shield: false,
  };
  const holding = (n) => {
    const out = { ...NOTHING };
    field.input.keys.add(field.input.keysFor('fire')[0]);
    for (let i = 0; i < n; i++) {
      field.input.update(STEP);
      field.update(STEP);
      field.input.endFrame();
      const lit = (list) => list.filter((x) => x.life > 0).length;
      const { player, projectiles } = field;
      out.rounds = Math.max(out.rounds, lit(projectiles.pool), lit(projectiles.traces));
      // The quick ones are gone again inside the step that fired them.
      out.hits += projectiles.hits.length;
      out.beams = Math.max(out.beams, lit(projectiles.beams));
      out.tracers = Math.max(out.tracers, lit(field.tracers));
      out.glow = Math.max(out.glow, player.weapons.bladeGlow);
      out.shield ||= !!player.shield;
    }
    return out;
  };

  it.each(['no plate', ...WEAPON_TYPES])('is out of it once shot down, with %s', (type) => {
    // Its trigger was still wired: held down, a gatling put five more rounds
    // into the field from a machine that was not there, and what they hit
    // counted. Nothing of an opponent's does, and nothing does in a match.
    const build = stripEquips(PRESETS.biped.build());
    if (type !== 'no plate') build.addEquipOnFace(build.core.id, 4, type, { size: 0.7 });
    field.load(build);
    field.restart(3);
    field.enter();
    field.setEnemyFire(false);
    field.world.colliders = [];
    expect(field.player.weapons.active?.type ?? 'no plate').toBe(type);

    // It does fire, or not firing it afterwards says nothing. In front of
    // somebody, for the ones that are swung.
    const foe = field.enemies[0];
    const near = () => foe.revive(field.player.position.clone()
      .addScaledVector(field.player.body.forward, 4));
    near();
    expect(holding(40), 'it never fired at all').not.toEqual(NOTHING);

    // From the step it goes down on: being put back to new is part of going
    // down, so the ones that fire once a press had one more ready.
    near();
    field.player.damage(1e9, foe.position);
    field.projectiles.clear();
    for (const t of field.tracers) t.life = 0;
    const { hp } = foe;
    expect(holding(100)).toEqual(NOTHING);
    expect(foe.hp, 'and it hurt somebody').toBe(hp);
    expect(field.player.alive).toBe(false);

    // And again as soon as it is back, with the trigger never let go, and not
    // still leaning into a beam from before.
    field.respawn();
    field.player.syncBrace(STEP);
    expect(field.player.body.bracing).toBe(0);
    near();
    expect(holding(40)).not.toEqual(NOTHING);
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

  it('does not keep every machine there has ever been', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    field.director = rules();
    field.retireEnemies();
    const real = [...field.retired];
    const gone = [];
    const old = Array.from({ length: 60 }, (_, i) => ({ presetKey: `old${i}`, dispose() { gone.push(i); } }));
    field.retired = [...old, ...real];
    for (const robot of old) field.ais.push({ robot });
    field.prepare(['old3', real[0].presetKey]);
    expect(field.retired.length).toBeLessThanOrEqual(40);
    expect(gone.slice(0, 5), 'the oldest first, and not one that is wanted').toEqual([0, 1, 2, 4, 5]);
    for (const e of real) expect(field.retired).toContain(e);
    expect(field.ais.filter((a) => gone.some((i) => a.robot === old[i])), 'and nobody is still thinking for them').toEqual([]);
    field.retired = real;
    field.ais = field.ais.filter((a) => !old.includes(a.robot));
  });

  it('comes with the set it was asked for, and the first of its two in its hand', () => {
    field.load(PRESETS.biped.build());
    field.enter();
    field.director = rules();
    field.retireEnemies();
    const plain = field.spawnEnemy({ preset: 'turtle', gun: 'magnum' });
    const other = field.spawnEnemy({ preset: 'turtle', gun: 'magnum', lead: 'wall', kit: true });
    const types = (e) => e.weapons.slots.map((s) => s.type);
    expect(other.presetKey).not.toBe(plain.presetKey);
    expect(types(plain)).not.toContain('wall');
    expect(types(other)).toContain('wall');
    expect(other.weapons.active.type).toBe('magnum');
    field.retireEnemies();
    expect(field.spawnEnemy({ preset: 'turtle', gun: 'magnum', kit: true }), 'and off the shelf again').toBe(other);
    expect(field.spawnEnemy({ preset: 'turtle', gun: 'magnum' })).toBe(plain);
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

// ============================================================
//  One fight, on several computers.
//
//  Everything here is a WHOLE computer: its own field, its own keyboard, its
//  own session, and the real handshake between them. The tests that drive
//  two robots off two lists of presses agreed for as long as they existed,
//  because what forked was never the robots. It was the screen round them:
//  it read its own keyboard, it put its own machine first, and it let
//  things only it knew about into the fight.
//
//  So the computers are also made as unlike each other as people's are.
// ============================================================

describe('the same fight on every computer', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  /** One person's computer, with whatever they were doing before. */
  function computer(before = () => {}) {
    const canvas = dom.document.createElement('canvas');
    const field = new FieldScene({
      renderer: fakeRenderer(),
      hudCanvas: canvas,
      input: new InputManager(canvas),
      feedback: new KineticFeedback(),
      post: null,
    });
    before(field);
    field.exit();
    return field;
  }

  /** Keys, as the person at that computer presses them. */
  const code = (field, action) => field.input.keysFor(action)[0];
  function keys(field, held) {
    const { input } = field;
    const want = new Set(held.map((a) => code(field, a)));
    for (const k of [...input.keys]) if (!want.has(k)) input._onKeyUp({ code: k });
    for (const k of want) {
      if (!input.keys.has(k)) input._onKeyDown({ code: k, preventDefault() {} });
    }
  }

  /** Everybody in a room, connected and ready, and the match begun. */
  function match(fields, builds, { rules = {}, latency = 2, delay = 4 } = {}) {
    const hub = new LoopbackHub({ latency });
    const sessions = fields.map((f, i) => new Session({
      transport: hub.connect(`p${i}`), isHost: i === 0, name: `P${i}`, delay,
      rules: i === 0 ? { arena: 'proving', readySeconds: 0, ...rules } : null,
    }));
    hub.pump(40);
    for (const s of sessions) s.setReady(true);
    hub.pump(60);
    return fields.map((field, seat) => {
      const session = sessions[seat];
      field.setArena(session.rules.arena);
      field.setNetplay(session, builds.map((b) => b.clone()), seat);
      field.startRecording({
        seed: session.seed, order: [...session.order], rules: session.rules,
        roster: session.order.map((id) => ({ id, name: id, machine: null })),
        arena: session.rules.arena,
      });
      field.enter();
      return watch(field, { field, session, hub, seat });
    });
  }

  /** Every step it runs, as one number each. */
  function watch(field, pc) {
    pc.marks = [];
    const step = field.update.bind(field);
    field.update = (dt) => {
      step(dt);
      pc.marks.push(hashFight({
        robots: field.netSeats, projectiles: field.projectiles, random: field.random,
      }));
    };
    return pc;
  }

  /** Play it: `script(seat, t)` is what that person is holding down. */
  function play(pcs, steps, script, also = () => {}) {
    for (let t = 0; t < steps; t++) {
      for (const pc of pcs) {
        const { field } = pc;
        if (!field.paused) keys(field, script(pc.seat, t, field));
        field.input.update(STEP);
        field.netAdvance(STEP);
        field.input.endFrame();
        also(pc, t);
      }
      pcs[0].hub.pump(1);
    }
  }

  /** The first step any two of them do not agree about, or -1. */
  function forked(pcs) {
    const n = Math.min(...pcs.map((pc) => pc.marks.length));
    for (let i = 0; i < n; i++) {
      if (pcs.some((pc) => pc.marks[i] !== pcs[0].marks[i])) return i;
    }
    return -1;
  }

  /**
   * Somebody who locks on, shoots with everything they have and dodges.
   *
   * A second and a half a weapon, the trigger let go every so often so the
   * ones that fire once a press fire more than once, and a dash every three
   * quarters of a second.
   */
  const brawler = (seat, t, { input }) => {
    const s = t + seat * 17;
    // And looks about, in whole pixels, a third of the time not at all.
    if (s % 90 < 60) input.mouse.dx += Math.round(24 * Math.sin(s / 13));
    if (s % 70 < 30) input.mouse.dy += Math.round(9 * Math.cos(s / 9));
    const held = [];
    if (t > 20 && t < 26 + seat) held.push('lock');
    if (s % 90 === 89) held.push(seat % 2 ? 'weaponPrev' : 'weaponNext');
    if (t > 60 && s % 40 < 31) held.push('fire');
    if (t % 300 === 200 + seat * 20) held.push('lockRight');
    // Two taps of the same key inside a quarter of a second.
    if (s % 45 === 3 || s % 45 === 9) held.push(seat % 2 ? 'left' : 'right');
    else if (s % 45 > 14) held.push('forward');
    if (s % 210 < 12) held.push('up');
    return held;
  };

  const BUILDS = {
    four: ['hopper', 'turtle', 'anvil', 'lance'],
    two: ['spider', 'hopper'],
    acts: ['tatsu', 'izba', 'scorpio', 'rota'],
  };
  const made = (ids) => ids.map((id) => PRESETS[id].build());

  /** What everybody on this computer has fired, by the end of it. */
  const fired = (pc) => new Set(pc.field.netSeats.flatMap((r) => r.shot ?? []));
  /** Written down as it happens: a rack does not remember. */
  const noting = (pc) => {
    for (const r of pc.field.netSeats) {
      const type = r.weapons.active?.type;
      if (!type || !(r.weapons.shooting || r.weapons.swing.on || r.shield)) continue;
      if (!(r.shot ??= []).includes(type)) r.shot.push(type);
    }
  };

  it('for two', () => {
    const pcs = match([computer(), computer()], made(BUILDS.two));
    const did = new Set();
    play(pcs, 600, brawler, ({ field }) => {
      for (const r of field.netSeats) {
        if (r.body.locked) did.add('locked on');
        if (r.body.dashCooldown > 0) did.add('dashed');
      }
    });
    expect(pcs[0].marks.length, 'nothing ran').toBeGreaterThan(550);
    expect([...did].sort()).toEqual(['dashed', 'locked on']);
    expect(forked(pcs)).toBe(-1);
  });

  it('and for four, with every weapon that only flies, cuts or blocks', () => {
    const pcs = match(BUILDS.four.map(() => computer()), made(BUILDS.four));
    play(pcs, 600, brawler, noting);
    expect(forked(pcs)).toBe(-1);
    // Or it proves nothing about the ones that stayed in the rack.
    const plain = WEAPON_TYPES.filter((type) => !EQUIP_META[type].act);
    expect([...fired(pcs[0])].sort()).toEqual([...plain].sort());
  });

  it('and with every one whose round does something on the way', () => {
    const builds = made(BUILDS.acts);
    // Nine of them between the four as they come, and the tenth in place of
    // the gun the wheel keeps for when its blades are out.
    builds[3].equips().find((p) => p.equipType === 'shot').equipType = 'bouncer';
    const pcs = match(BUILDS.acts.map(() => computer()), builds);
    play(pcs, 600, brawler, noting);
    expect(forked(pcs)).toBe(-1);
    const acts = WEAPON_TYPES.filter((type) => EQUIP_META[type].act && !ARMS[type]);
    expect(acts).toHaveLength(10);
    const shot = fired(pcs[0]);
    expect(acts.filter((type) => !shot.has(type)), 'left in the rack').toEqual([]);
  });

  it('for a machine with nothing bolted to it, which has a gun all the same', () => {
    const pcs = match([computer(), computer()], made(['core', 'biped']));
    play(pcs, 400, brawler);
    expect(forked(pcs)).toBe(-1);
  });

  it('whatever each of them was doing before, and has the settings on', () => {
    const fields = [
      // Straight off the title screen.
      computer(),
      // Out of the practice field, with somebody shot down in it.
      computer((f) => {
        f.load(PRESETS.gnat.build());
        f.enter();
        f.enemies[0].damage(1e9, f.player.position);
        for (let i = 0; i < 90; i++) f.update(STEP);
      }),
      // Out of a run, in the break, with the next wave still being built.
      computer((f) => {
        f.load(PRESETS.biped.build());
        f.setDirector({ remaining: 1, onDown() {}, update() {}, begin() {}, readout: {} });
        f.enter();
        f.prepare(['gnat', 'dart', 'mite']);
        f.update(STEP);
      }),
      // Somebody the movement makes ill, who steers the other way round.
      computer((f) => {
        f.setReducedMotion(true);
        f.input.setProfile({ invertStrafe: false, sensitivity: 2 });
      }),
    ];
    const pcs = match(fields, made(BUILDS.four), { rules: { arena: 'works' } });
    fields[2].setDetailDistance(10);
    // And one draws every step, one every third, one never.
    play(pcs, 360, brawler, ({ field, seat }, t) => {
      if (seat === 0 || (seat === 1 && t % 3 === 0)) field.present(STEP);
    });
    expect(forked(pcs)).toBe(-1);
    // Whether or not anybody has bumped into it yet.
    const cover = pcs.map(({ field }) => field.world.moverTime);
    expect(cover[0]).toBeGreaterThan(1);
    expect(new Set(cover).size, 'the cover is somewhere else for one of them').toBe(1);
  });

  it('while somebody has the menu up', () => {
    const pcs = match([computer(), computer()], made(BUILDS.two));
    play(pcs, 420, brawler, ({ field, seat }, t) => {
      if (seat === 1 && t === 150) field.setPaused(true);
      if (seat === 1 && t === 260) field.setPaused(false);
    });
    expect(pcs[1].marks.length, 'the fight went on without them').toBe(pcs[0].marks.length);
    expect(forked(pcs)).toBe(-1);
  });

  /** Something done to the fight on step `tick`, on every computer alike. */
  const happens = (pcs, tick, fn) => {
    for (const { field } of pcs) {
      const step = field.update;
      field.update = (dt) => { if (field.netTick === tick) fn(field); step(dt); };
    }
  };

  it('through somebody being shot down, and the rounds after it', () => {
    const pcs = match(['biped', 'dart', 'gnat'].map(() => computer()), made(['biped', 'dart', 'gnat']), {
      rules: { readySeconds: 1, breakSeconds: 4 },
    });
    happens(pcs, 150, (f) => f.netSeats[1].damage(1e9, f.netSeats[0].position));
    happens(pcs, 400, (f) => f.netSeats[0].damage(1e9, f.netSeats[2].position));
    // And the round after that runs out of time, with somebody locked on to
    // somebody who is still standing: the first step that anybody is, which is
    // the same step on all three.
    let holding = 0;
    for (const { field } of pcs) {
      const step = field.update;
      let rung = false;
      field.update = (dt) => {
        const held = field.netSeats.filter((r) => r.body.locked).length;
        if (!rung && field.netTick >= 800 && held > 0) {
          rung = true;
          holding = held;
          field.match.clock = field.match.roundTicks;
        }
        step(dt);
      };
    }
    let stayedDown = true;
    play(pcs, 1000, brawler, ({ field, seat }) => {
      if (seat === 0 && field.netTick > 151 && field.netTick < 400) {
        stayedDown &&= !field.netSeats[1].alive;
      }
    });
    expect(forked(pcs)).toBe(-1);
    expect(stayedDown, 'and nobody comes back in the middle of one').toBe(true);
    expect(pcs[0].field.match.round, 'there was a round after it').toBeGreaterThan(1);
    expect(holding, 'nobody had anybody at the bell').toBeGreaterThan(0);
  });

  it('after somebody has left it, and in the recording of it', () => {
    const pcs = match([
      computer(),
      // Somebody who keeps the practice field quiet. Their own business.
      computer((f) => f.setEnemyFire(false)),
      computer(),
    ], made(['biped', 'dart', 'gnat']));
    play(pcs, 200, brawler);
    pcs[2].session.close();
    const left = pcs.slice(0, 2);
    play(left, 400, brawler);
    expect(left[0].field.taken.has(2), 'nobody took it over').toBe(true);
    expect(forked(left)).toBe(-1);

    // Read back from nothing, on a computer that was in none of it.
    const doc = JSON.parse(JSON.stringify(left[1].field.recorder.toJSON()));
    const replay = new Replay(doc);
    const field = computer((f) => f.load(PRESETS.gnat.build()));
    field.setArena(replay.arena);
    field.setReplay(replay, made(['biped', 'dart', 'gnat']));
    field.enter();
    const back = watch(field, { field });
    for (let i = 0; i < 2000 && !replay.done; i++) field.netAdvance(STEP);
    expect(back.marks.length).toBe(left[1].marks.length);
    expect(forked([left[1], back])).toBe(-1);
  });

  it('and everybody knows who everybody has locked', () => {
    const pcs = match(BUILDS.four.map(() => computer()), made(BUILDS.four));
    const [me, other] = pcs;
    const pressing = (action) => (seat, t) => (seat === 0 && t === 5 ? [action] : []);
    // With nothing to hide behind: a lock is not made through a wall.
    for (const { field } of pcs) field.world.colliders.length = 0;
    // Everybody is put on a corner when the round goes live.
    play(pcs, 20, () => []);
    const looked = me.field._pickTarget();
    play(pcs, 40, pressing('lock'));
    // By number. A machine that is not the one expected is printed in full, and
    // that is two gigabytes of it.
    expect(me.field.lock?.robot.seat, 'whoever was on screen').toBe(looked.seat);
    let shown = null;
    me.field.hud.draw = (s) => { shown = s; };
    me.field._drawHud(0);
    expect(shown.lock?.robot.seat, 'and drawn on it').toBe(looked.seat);
    expect(other.field.netSeats[0].lockTarget?.seat).toBe(looked.seat);
    expect(other.field.netSeats[0].body.locked).toBe(true);
    expect(other.field.lock === null, 'and it is not theirs').toBe(true);

    // Along the screen, the way the arrow says.
    const row = me.field._targetsAcross();
    const next = row[(row.indexOf(looked) + 1) % row.length];
    play(pcs, 40, pressing('lockRight'));
    expect(me.field.lock?.robot.seat).toBe(next.seat);
    expect(other.field.netSeats[0].lockTarget?.seat).toBe(next.seat);

    // And the same key lets go of it.
    play(pcs, 40, pressing('lock'));
    expect(me.field.lock === null).toBe(true);
    expect(other.field.netSeats[0].body.locked).toBe(false);
    expect(forked(pcs)).toBe(-1);
  });

  /** Which way it is pointing, seen from above. */
  const heading = (r) => Math.atan2(r.body.forward.x, r.body.forward.z);
  /** And how far round it came while `run` was going on. */
  const turned = (r, run) => {
    const was = heading(r);
    run();
    const by = heading(r) - was;
    return Math.atan2(Math.sin(by), Math.cos(by));
  };

  it('and a mouse turns your machine as far as it does anywhere else', () => {
    // What the same hand does on the practice field, with nobody shoving it.
    const alone = computer();
    alone.load(PRESETS.biped.build());
    alone.setEnemyFire(false);
    alone.restart(3);
    alone.enter();
    const solo = (steps, px, held = []) => {
      for (let i = 0; i < steps; i++) {
        keys(alone, held);
        alone.input.mouse.dx += px;
        alone.input.update(STEP);
        alone.update(STEP);
        alone.input.endFrame();
      }
    };
    solo(60, 0);
    const want = turned(alone.player, () => { solo(30, 25); solo(40, 0); });
    expect(Math.abs(want), 'it did not turn on the practice field').toBeGreaterThan(0.2);

    const pcs = match([computer(), computer()], made(['biped', 'biped']));
    const [me, other] = pcs;
    const hand = (steps, px, held = []) => play(pcs, steps, (seat, t, { input }) => {
      if (seat === 0) input.mouse.dx += px;
      return seat === 0 ? held : [];
    });
    hand(60, 0);
    const mine = me.field.netSeats[0];
    expect(turned(mine, () => { hand(30, 25); hand(40, 0); })).toBeCloseTo(want, 2);
    expect(heading(other.field.netSeats[0])).toBe(heading(mine));

    // Looking round yourself is the camera, and nobody else's business.
    expect(turned(mine, () => hand(30, 25, ['camera']))).toBeCloseTo(0, 3);
    expect(forked(pcs)).toBe(-1);
  });

  it('and a stick pushed half way is half way on every screen', () => {
    const pcs = match([computer(), computer()], made(['biped', 'biped']));
    const { pad } = pcs[0].field.input;
    pad.poll = () => {
      Object.assign(pad.move, { x: 0.3, z: 0.5 });
      Object.assign(pad.look, { yaw: 1.2, pitch: 0 });
      pad.lookMagnitude = 0.4;
      return true;
    };
    play(pcs, 60, () => []);
    for (const { field } of pcs) {
      const got = field.netInputs[0];
      expect(got.move.x).toBeCloseTo(0.3, 2);
      expect(got.move.z).toBeCloseTo(0.5, 2);
      expect(got.look.yaw).toBeCloseTo(1.2, 2);
      expect(got.lookMagnitude).toBeCloseTo(0.4, 2);
    }
    expect(forked(pcs)).toBe(-1);
  });

  it('and leaves the practice field as it found it', () => {
    const field = computer((f) => f.load(PRESETS.biped.build()));
    const [pc] = match([field, computer()], made(BUILDS.two));
    const theirs = pc.field.netSeats[1];
    field.exit();
    field.setNetplay(null);
    expect(field.match, 'the score is still on the glass').toBe(null);
    expect(theirs.object3D.parent === null, 'their machine is still in the scene').toBe(true);
    field.load(PRESETS.biped.build());
    field.setDirector(null);
    field.restart(5);
    field.enter();
    expect(field.enemies).toHaveLength(3);
    const was = field.enemies.map((e) => e.position.clone());
    for (let i = 0; i < 120; i++) field.update(STEP);
    field.enemies.forEach((e, i) => {
      expect(e.position.distanceTo(was[i]), `${e.name} is standing there`).toBeGreaterThan(1);
    });
  });
});
