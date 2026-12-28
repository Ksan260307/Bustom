import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { KineticFeedback } from '../src/zmf/KineticFeedback.js';
import { WEAPON_VOICE, DEFAULT_VOICE, WEAPON_TYPES } from '../src/core/constants.js';

// ============================================================
//  Eleven guns that do not sound alike.
//
//  There is no speaker here, so what a shot SOUNDS like cannot be checked.
//  What can be checked is everything that would go wrong silently: a layer
//  naming a shape that does not exist, a recipe that builds no nodes at
//  all, a weapon that quietly falls back to the default report, and a
//  parameter that would make the Web Audio API throw on a real machine —
//  an exponential ramp to zero, a negative duration, a start time in the
//  past. All four are invisible until somebody has headphones on.
// ============================================================

/** Enough of Web Audio to record what a sound was built out of. */
function fakeAudio() {
  const built = [];
  const note = (kind, node) => { built.push({ kind, node }); return node; };

  const param = () => {
    const p = {
      value: 0,
      calls: [],
      setValueAtTime(v, t) { p.calls.push(['set', v, t]); p.value = v; return p; },
      exponentialRampToValueAtTime(v, t) {
        // The one call that throws on a real context. Catching it here is
        // the entire reason this stub is not a bag of no-ops.
        if (v === 0) throw new RangeError('exponential ramp to zero');
        if (!Number.isFinite(v) || !Number.isFinite(t)) {
          throw new RangeError('non-finite ramp');
        }
        p.calls.push(['ramp', v, t]);
        return p;
      },
      linearRampToValueAtTime(v, t) { p.calls.push(['lin', v, t]); return p; },
      cancelScheduledValues() { return p; },
    };
    return p;
  };

  const node = (kind, extra = {}) => note(kind, {
    kind,
    connect() {}, disconnect() {},
    ...extra,
  });

  class Ctx {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 48000;
      this.destination = node('destination');
      this.state = 'running';
      this.built = built;
    }

    createGain() { return node('gain', { gain: param() }); }

    createOscillator() {
      return node('osc', {
        type: 'sine',
        frequency: param(),
        detune: param(),
        start(t) { if (t < 0) throw new RangeError('start in the past'); },
        stop(t) { if (t < 0) throw new RangeError('stop in the past'); },
        set onended(fn) { this._ended = fn; },
        get onended() { return this._ended; },
      });
    }

    createBiquadFilter() {
      return node('filter', { type: 'lowpass', frequency: param(), Q: param() });
    }

    createBufferSource() {
      return node('source', {
        buffer: null, loop: false,
        start(t, off) {
          if (t < 0) throw new RangeError('start in the past');
          if (off !== undefined && off < 0) throw new RangeError('negative offset');
        },
        stop(t) { if (t < 0) throw new RangeError('stop in the past'); },
        set onended(fn) { this._ended = fn; },
        get onended() { return this._ended; },
      });
    }

    createDynamicsCompressor() {
      return node('compressor', {
        threshold: param(), knee: param(), ratio: param(),
        attack: param(), release: param(),
      });
    }

    createWaveShaper() { return node('shaper', { curve: null, oversample: 'none' }); }

    createStereoPanner() { return node('panner', { pan: param() }); }

    createConvolver() { return node('convolver', { buffer: null }); }

    createBuffer(ch, len, rate) {
      return { duration: len / rate, getChannelData: () => new Float32Array(len) };
    }

    createBufferSourceNode() { return this.createBufferSource(); }

    decodeAudioData() { return Promise.reject(new Error('no decoding in a test')); }

    resume() { return Promise.resolve(); }
  }

  return { Ctx, built, of: (k) => built.filter((b) => b.kind === k).length };
}

function armed() {
  const audio = fakeAudio();
  globalThis.window = { AudioContext: audio.Ctx };
  const fb = new KineticFeedback();
  fb.init();
  return { fb, audio };
}

describe('a gun going off', () => {
  let prevWindow;

  beforeEach(() => { prevWindow = globalThis.window; });
  afterEach(() => { globalThis.window = prevWindow; });

  it('builds a graph for every weapon in the game without throwing', () => {
    for (const type of WEAPON_TYPES) {
      const { fb } = armed();
      const voice = WEAPON_VOICE[type] ?? DEFAULT_VOICE;
      expect(() => fb.fire(0.5, true, voice), `${type} threw while firing`).not.toThrow();
    }
  });

  it('puts a limiter between everything and the speakers', () => {
    // Weapons got much louder to be heard over the music. Four things at
    // once used to add past 1.0 and clip, which is a crackle, not a bang.
    const { audio } = armed();
    expect(audio.of('compressor'), 'nothing is catching the peaks').toBe(1);
  });

  it('makes a different number of things for a chaingun and a launcher', () => {
    // The old voice was one burst and one thump for all eleven, shaped by
    // three numbers. Two weapons built from the same two nodes are the same
    // sound at two sizes, however different the numbers are.
    const gat = armed();
    gat.fb.fire(0.4, true, WEAPON_VOICE.gatling);
    const mis = armed();
    mis.fb.fire(0.9, true, WEAPON_VOICE.missile);
    expect(gat.audio.built.length).not.toBe(mis.audio.built.length);
  });

  it('never asks the audio engine to ramp to zero', () => {
    // exponentialRampToValueAtTime(0) throws on a real context and takes
    // the whole frame with it. Every envelope here has to bottom out at a
    // small positive number instead.
    for (const type of WEAPON_TYPES) {
      const { fb } = armed();
      expect(() => fb.fire(1, true, WEAPON_VOICE[type] ?? DEFAULT_VOICE)).not.toThrow();
      expect(() => fb.fire(0, false, WEAPON_VOICE[type] ?? DEFAULT_VOICE)).not.toThrow();
    }
  });

  it('asks the music to stand down, in proportion to what went off', () => {
    const { fb } = armed();
    const asked = [];
    fb.onDuck = (v) => asked.push(v);
    fb.fire(0.5, true, WEAPON_VOICE.gatling);
    fb.fire(0.5, true, WEAPON_VOICE.sniper);
    expect(asked.length).toBe(2);
    expect(asked[0], 'a gatling round is worth less of a hole').toBeLessThan(asked[1]);
    for (const v of asked) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('asks for less room on somebody else’s shot than on our own', () => {
    const { fb } = armed();
    const asked = [];
    fb.onDuck = (v) => asked.push(v);
    fb.fire(0.5, true, WEAPON_VOICE.magnum);
    fb.fire(0.5, false, WEAPON_VOICE.magnum);
    expect(asked[1]).toBeLessThan(asked[0]);
  });

  it('still fires when handed nothing but a recording name', () => {
    // Callers that only know a sample predate the recipe and still exist.
    const { fb, audio } = armed();
    const before = audio.built.length;
    expect(() => fb.fire(0.5, true, 'fire-light')).not.toThrow();
    expect(audio.built.length, 'silent fallback').toBeGreaterThan(before);
  });

  it('and when handed nothing at all', () => {
    const { fb } = armed();
    expect(() => fb.fire()).not.toThrow();
    expect(() => fb.fire(0.5, true, undefined)).not.toThrow();
    expect(() => fb.fire(0.5, true, null)).not.toThrow();
  });

  it('says nothing when it has been turned off', () => {
    const { fb, audio } = armed();
    fb.muted = true;
    const before = audio.built.length;
    fb.fire(0.9, true, WEAPON_VOICE.sniper);
    expect(audio.built.length, 'muted still built nodes').toBe(before);
  });
});

describe('and everything else that happens', () => {
  let prevWindow;

  beforeEach(() => { prevWindow = globalThis.window; });
  afterEach(() => { globalThis.window = prevWindow; });

  /** The loudest any one shape in it is asked to be, before the curve. */
  const loudest = (audio, from) => Math.max(...audio.built.slice(from)
    .filter((b) => b.kind === 'gain')
    .map((b) => Math.max(0, ...b.node.gain.calls.map((c) => c[1]))));

  it('drives what happens a long way over what is always there', () => {
    // A dash went out at -45 against music at -16. It was playing the whole
    // time, and nobody had ever heard one.
    const { fb } = armed();
    expect(fb.events.gain.value * 5, 'what happens').toBeGreaterThan(2);
    expect(fb.loopGain.gain.value, 'and what is held').toBeLessThan(0.3);
  });

  it('makes a dash out of more than a hiss, and as big as a gun', () => {
    const { fb, audio } = armed();
    const from = audio.built.length;
    fb.dash(0.5);
    const made = audio.built.slice(from);
    expect(made.filter((b) => b.kind === 'osc').length, 'nothing with a pitch').toBeGreaterThan(2);
    expect(made.filter((b) => b.kind === 'source').length, 'no air in it').toBeGreaterThan(1);
    const dash = loudest(audio, from);
    const gun = audio.built.length;
    fb.fire(0.5, true, WEAPON_VOICE.shot);
    expect(dash).toBeGreaterThan(loudest(audio, gun) * 0.7);
  });

  it('puts the weight of a heavy gun under it, and leaves a light one alone', () => {
    const thumps = (voice) => {
      const { fb, audio } = armed();
      const from = audio.built.length;
      fb.fire(0.5, true, voice);
      return audio.built.slice(from).filter((b) => b.kind === 'osc').length
        - voice.layers.filter((l) => l.kind === 'thump').length;
    };
    expect(thumps(WEAPON_VOICE.magnum)).toBe(1);
    expect(thumps(WEAPON_VOICE.gatling)).toBe(0);
  });

  it('hears somebody else from where they are, and quieter from further off', () => {
    const { fb } = armed();
    fb.listen({ x: 0, y: 0, z: 0 }, 1, 0);
    const seat = () => fb.seats[fb._seat];
    fb.dash(0.5, { x: 10, y: 0, z: 0 });
    const near = seat();
    expect(near.pan.pan.value, 'on the right').toBeGreaterThan(0.4);
    fb.dash(0.5, { x: -70, y: 0, z: 0 });
    const far = seat();
    expect(far.pan.pan.value, 'on the left').toBeLessThan(-0.4);
    expect(far.level.gain.value).toBeLessThan(near.level.gain.value);
    expect(far.far.frequency.value, 'and duller').toBeLessThan(near.far.frequency.value);
    expect(fb._to, 'and what is ours is still here').toBe(fb.events);
  });

  it('does not add up eight of them shooting at once', () => {
    const { fb, audio } = armed();
    fb.ctx.currentTime = 1;
    fb.fire(0.5, false, WEAPON_VOICE.gatling, { x: 5, y: 0, z: 0 });
    const once = audio.built.length;
    for (let i = 0; i < 7; i++) fb.fire(0.5, false, WEAPON_VOICE.gatling, { x: 5, y: 0, z: 0 });
    expect(audio.built.length).toBe(once);
    fb.fire(0.5, true, WEAPON_VOICE.gatling);
    expect(audio.built.length, 'ours always goes off').toBeGreaterThan(once);
  });

  it('stops the fight when it is paused, and not the menu over it', () => {
    const { fb } = armed();
    fb.setGain(0.6);
    fb.resume();
    expect(fb.fight.gain.value).toBe(1);
    fb.suspend();
    // Moved while it is paused, which is where the slider is.
    fb.setGain(0.8);
    expect(fb.fight.gain.value, 'the fight came back by itself').toBe(0);
    expect(fb.master.gain.value).toBe(0.8);
    expect(fb.menu.gain.value).toBeGreaterThan(0);
  });

  it('has every one of them ready before it is wanted', () => {
    // Decoded when it was first asked for, the first of everything was silent.
    const asked = [];
    const real = KineticFeedback.prototype._ready;
    KineticFeedback.prototype._ready = function (name) { asked.push(name); return real.call(this, name); };
    try { armed(); } finally { KineticFeedback.prototype._ready = real; }
    for (const name of ['dash', 'jump', 'land', 'boom', 'hit-landed', 'fire-heavy']) expect(asked).toContain(name);
  });
});
