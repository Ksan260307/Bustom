import { describe, it, expect } from 'vitest';
import { Music, TRACKS, trackCount } from '../src/game/Music.js';

/** The smallest Audio the player needs, so this can run without a browser. */
function fakeAudio() {
  const made = [];
  class A {
    constructor() {
      this.src = '';
      this.loop = false;
      this.preload = '';
      this.volume = 0;
      this.paused = true;
      this.plays = 0;
      made.push(this);
    }

    play() { this.paused = false; this.plays++; return Promise.resolve(); }

    pause() { this.paused = true; }

    addEventListener() {}
  }
  globalThis.Audio = A;
  globalThis.document = globalThis.document ?? { baseURI: 'http://localhost/' };
  return made;
}

describe('the soundtrack', () => {
  it('has a piece for every screen there is', () => {
    // The game had a title, a workbench and a match, and all three were
    // silent apart from what the machine itself was doing.
    expect(Object.keys(TRACKS).sort()).toEqual(['fight', 'garage', 'last', 'space', 'title']);
  });

  it('starts a track when it is asked for, and only once', () => {
    const made = fakeAudio();
    const m = new Music();
    m.play('title');
    m.play('title');
    expect(made.length, 'one element for one track').toBe(1);
    expect(made[0].plays).toBe(1);
    expect(made[0].loop, 'and it loops').toBe(true);
  });

  it('fades between them rather than cutting', () => {
    // A track that stops dead reads as the game having crashed.
    const made = fakeAudio();
    const m = new Music({ volume: 0.5 });
    m.play('title');
    for (let i = 0; i < 60; i++) m.update(1 / 60);
    expect(made[0].volume, 'up to its own level').toBeCloseTo(0.5, 2);

    m.play('fight');
    m.update(0.1);
    expect(made[0].volume, 'the old one is on its way down').toBeLessThan(0.5);
    expect(made[0].volume, 'but not gone in a tenth of a second').toBeGreaterThan(0);
    expect(made[1].volume, 'and the new one on its way up').toBeGreaterThan(0);
  });

  it('stops a track only once it is actually silent', () => {
    const made = fakeAudio();
    const m = new Music({ volume: 0.5 });
    m.play('title');
    for (let i = 0; i < 60; i++) m.update(1 / 60);
    m.play(null);
    m.update(0.1);
    expect(made[0].paused, 'still running while it fades').toBe(false);
    for (let i = 0; i < 120; i++) m.update(1 / 60);
    expect(made[0].volume).toBe(0);
    expect(made[0].paused, 'and stopped once it is').toBe(true);
  });

  it('goes quiet when the game does', () => {
    const made = fakeAudio();
    const m = new Music({ volume: 0.5 });
    m.play('garage');
    for (let i = 0; i < 60; i++) m.update(1 / 60);
    m.setMuted(true);
    for (let i = 0; i < 120; i++) m.update(1 / 60);
    expect(made[0].volume).toBe(0);
  });

  it('carries on without any files at all', () => {
    // The whole kit is optional and the game is built to run with none of
    // it, so a missing track is an ordinary outcome and not an error.
    const saved = globalThis.Audio;
    globalThis.Audio = undefined;
    const m = new Music();
    expect(m.available).toBe(false);
    expect(() => { m.play('title'); m.update(1 / 60); }).not.toThrow();
    globalThis.Audio = saved;
  });
});

describe('one fight track to a place, not one between them', () => {
  it('offers more than one piece for a fight', () => {
    expect(trackCount('fight')).toBeGreaterThan(1);
    expect(trackCount('title')).toBe(1);
    expect(trackCount('nothing')).toBe(0);
  });

  it('walks through them by stage, and comes round', () => {
    const m = new Music();
    const n = trackCount('fight');
    const seen = [];
    for (let stage = 0; stage < n; stage++) seen.push(m.fileFor('fight', stage));
    expect(new Set(seen).size, 'every stage up to the count is a new piece').toBe(n);
    expect(m.fileFor('fight', n), 'and then it repeats').toBe(seen[0]);
  });

  it('gives the same stage the same piece, every time', () => {
    // Not random: re-entering a fight must not restart the music on
    // something else.
    const m = new Music();
    expect(m.fileFor('fight', 3)).toBe(m.fileFor('fight', 3));
  });

  it('survives a pick that is not a number', () => {
    const m = new Music();
    expect(m.fileFor('fight', undefined)).toBeTruthy();
    expect(m.fileFor('fight', NaN)).toBeTruthy();
    expect(m.fileFor('fight', -2)).toBeTruthy();
  });

  it('a name with one piece ignores the pick', () => {
    const m = new Music();
    expect(m.fileFor('title', 7)).toBe(m.fileFor('title', 0));
  });
});

// ============================================================
//  Getting out of the way of a gunshot.
//
//  The music is a mastered recording; the weapons are built out of
//  oscillators at whatever level the graph adds up to. The music wins every
//  overlap, which is why a shot could be at a sensible level on its own and
//  still be inaudible in a fight. Turning the guns up alone makes both of
//  them loud. Standing the music down for a fifth of a second is what
//  actually opens a hole.
// ============================================================

describe('the music gets out of the way', () => {
  it('drops when something loud happens, and comes back on its own', () => {
    const made = fakeAudio();
    const m = new Music({ volume: 1 });
    m.play('fight', 1);
    // Up to full first, so the dip is measured from somewhere.
    for (let i = 0; i < 40; i++) m.update(0.05);
    const settled = made[0].volume;
    expect(settled, 'playing at its own level').toBeGreaterThan(0.9);

    m.duck(1);
    m.update(0.05);
    const dipped = made[0].volume;
    expect(dipped, 'quieter with a shot going off').toBeLessThan(settled - 0.1);

    // And back up without anyone asking it to.
    for (let i = 0; i < 60; i++) m.update(0.05);
    expect(made[0].volume, 'recovered').toBeGreaterThan(settled - 0.02);
  });

  it('dips further for a heavy weapon than a light one', () => {
    const light = (() => {
      const made = fakeAudio();
      const m = new Music({ volume: 1 });
      m.play('fight');
      for (let i = 0; i < 40; i++) m.update(0.05);
      m.duck(0.25);
      m.update(0.05);
      return made[0].volume;
    })();
    const heavy = (() => {
      const made = fakeAudio();
      const m = new Music({ volume: 1 });
      m.play('fight');
      for (let i = 0; i < 40; i++) m.update(0.05);
      m.duck(1);
      m.update(0.05);
      return made[0].volume;
    })();
    expect(heavy, 'a sniper round makes more room than a gatling round')
      .toBeLessThan(light);
  });

  it('holds the dip while the firing continues rather than pumping', () => {
    const made = fakeAudio();
    const m = new Music({ volume: 1 });
    m.play('fight');
    for (let i = 0; i < 40; i++) m.update(0.05);
    const seen = [];
    // Ten rounds at about a tenth of a second apart, as a chaingun would.
    for (let i = 0; i < 10; i++) { m.duck(0.6); m.update(0.1); seen.push(made[0].volume); }
    const span = Math.max(...seen.slice(2)) - Math.min(...seen.slice(2));
    expect(span, 'the level should settle, not bounce every round')
      .toBeLessThan(0.12);
  });

  it('never ducks below silence, or above its own volume', () => {
    const made = fakeAudio();
    const m = new Music({ volume: 0.4 });
    m.play('fight');
    for (let i = 0; i < 40; i++) m.update(0.05);
    m.duck(5);          // out of range on purpose
    for (let i = 0; i < 5; i++) m.update(0.05);
    expect(made[0].volume).toBeGreaterThanOrEqual(0);
    expect(made[0].volume).toBeLessThanOrEqual(0.4);
  });

  it('a duck does not stop a track, the way a fade-out does', () => {
    const made = fakeAudio();
    const m = new Music({ volume: 1 });
    m.play('fight');
    for (let i = 0; i < 40; i++) m.update(0.05);
    m.duck(1);
    for (let i = 0; i < 3; i++) m.update(0.05);
    expect(made[0].paused, 'still playing, just quieter').toBe(false);
  });
});

describe('a phone whose audio elements will not be turned down', () => {
  /** An iPhone: `volume` is one, whatever is written to it. */
  const deaf = () => {
    const made = fakeAudio();
    const A = globalThis.Audio;
    globalThis.Audio = class extends A {
      constructor() {
        super();
        Object.defineProperty(this, 'volume', { get: () => 1, set() {} });
      }
    };
    return made;
  };
  const graph = () => {
    const faders = [];
    return {
      faders,
      destination: {},
      createGain() { const n = { gain: { value: 1 }, connect() {} }; faders.push(n); return n; },
      createMediaElementSource: () => ({ connect() {} }),
    };
  };

  it('is turned down in the graph instead, and stands down under a gun', () => {
    deaf();
    const ctx = graph();
    const m = new Music({ volume: 0.4 });
    m.play('title');
    m.through(ctx);
    expect(ctx.faders.length).toBe(1);
    for (let i = 0; i < 60; i++) m.update(0.05);
    expect(ctx.faders[0].gain.value).toBeCloseTo(0.4, 2);
    m.duck(1);
    for (let i = 0; i < 2; i++) m.update(0.05);
    expect(ctx.faders[0].gain.value).toBeLessThan(0.3);
  });

  it('and one asked for afterwards goes the same way', () => {
    deaf();
    const ctx = graph();
    const m = new Music({ volume: 0.4 });
    m.through(ctx).play('title');
    m.play('garage');
    expect(ctx.faders.length).toBe(2);
  });

  it('while everybody else is left alone', () => {
    fakeAudio();
    const ctx = graph();
    const m = new Music();
    m.play('title');
    m.through(ctx);
    expect(ctx.faders.length).toBe(0);
  });
});
