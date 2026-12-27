import { clamp, clamp01, damp } from './math.js';
import { sfxBytes } from '../game/Kit.js';

/**
 * What a gun with no recipe of its own sounds like.
 *
 * Kept here rather than imported from the weapon table so that a caller
 * who only knows a recording name — `fire(w, mine, 'fire-light')` — still
 * gets a report instead of silence. See WEAPON_VOICE in constants.js.
 */
const DEFAULT_LAYERS = [
  { kind: 'burst', gain: 0.34, from: 2600, to: 320, life: 0.12, q: 0.7 },
  { kind: 'thump', gain: 0.22, from: 170, to: 55, life: 0.14 },
];

// ============================================================
//  ZMF §8 : Kinetic Feedback — Synesthesia Link
//    real-output-driven audio, jerk-driven rumble and visual noise.
//
//  Every channel is fed from the SAME two numbers the physics produced:
//  actual thrust output, and jerk. Nothing here is triggered by an event.
// ============================================================

/**
 * What "full volume" means for everything this makes.
 *
 * This number was written into four places as a bare 0.22 and could not be
 * reached from anywhere. It is now the ceiling that the options slider
 * scales, so 100% sounds exactly as the game always did.
 */
const FULL_GAIN = 0.22;

export class KineticFeedback {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.nodes = null;
    this.muted = false;
    /** 0..1, from the options screen. Multiplies FULL_GAIN. */
    this.gain = 1;
    /** Not before this, for the next of those. See `mend`. */
    this._mendAt = 0;

    /**
     * Told when something loud happens, so the music can get out of its way.
     *
     * A hook rather than a reference to the soundtrack: this class knows
     * about oscillators and nothing else, and it is built and tested
     * without a Music anywhere near it. main.js joins the two up.
     */
    this.onDuck = () => {};

    /** Visual channel, read by the renderer / HUD each frame. */
    this.visual = { chroma: 0, noise: 0, flash: 0 };
    this.rumble = 0;

    /**
     * Recorded one-shots, decoded on first use.
     *
     * The synthesised version stays underneath every one of these and is
     * what plays if a file is missing — the oscillators are the sound of
     * this game, and a sample is a body put on them. A shot is a click of
     * filtered noise plus a recording of a shot; either alone is thinner
     * than both.
     */
    this.samples = new Map();
    this.sampleGain = null;

    /**
     * The sounds that are HELD rather than struck.
     *
     * A servo is not an event. It runs for as long as the joint is moving,
     * and firing a one-shot every frame would be a machine gun made of
     * whirring. So these are one looping source each, started once and left
     * running, with only their volume moved — which is also the cheapest
     * thing to do sixty times a second.
     */
    this.loops = new Map();
    this.loopGain = null;
  }

  /** Must be called from inside a user gesture. */
  init() {
    if (this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.0;

    /*
     * A limiter between everything and the speakers.
     *
     * The weapons got a great deal louder in order to be heard over the
     * music, and a shotgun, a landing and two explosions on the same frame
     * used to add up past 1.0 and clip — which is a crackle, not a bang.
     * Catching that here means the shots can keep the level they need
     * without every busy moment turning to gravel.
     *
     * Barely any ratio: this is a safety net, not a sound. If it is
     * working audibly, something upstream is too loud.
     */
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    master.connect(limiter);
    limiter.connect(ctx.destination);

    // --- thruster: two detuned saws through a moving low-pass
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscB.detune.value = 11;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;
    filter.Q.value = 3.2;

    const thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(thrustGain);
    thrustGain.connect(master);
    oscA.start();
    oscB.start();

    // --- strain: filtered noise that rises with jerk
    const bufferSize = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) d[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 900;
    noiseFilter.Q.value = 0.8;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noise.start();

    // A second bus for the things that HAPPEN. The drone above is driven
    // by numbers the physics produced and never starts or stops; an event
    // is the opposite of that, and mixing the two into one gain leaves no
    // way to hear a shot over your own engine.
    const events = ctx.createGain();
    events.gain.value = 0.9;
    events.connect(master);
    this.events = events;

    // Recorded one-shots go through their own trim, because they were
    // mastered by somebody else and arrive far hotter than the oscillators
    // this game builds for itself.
    const samples = ctx.createGain();
    samples.gain.value = 0.42;
    samples.connect(master);
    this.sampleGain = samples;

    /*
     * And a quieter trim for the ones that are held.
     *
     * A servo and a thruster are running most of the time, so they sit a
     * long way under the things that happen — a hum at the volume of a
     * gunshot is a hum you turn the game off over.
     */
    const held = ctx.createGain();
    held.gain.value = 0.3;
    held.connect(master);
    this.loopGain = held;
    this.noiseBuffer = buf;

    this.master = master;
    this.nodes = { oscA, oscB, filter, thrustGain, noiseFilter, noiseGain };
    this.enabled = true;
    // The graph is built the first time a gesture lets it be, which is long
    // after the options were read — so it opens at whatever volume the
    // player already chose rather than at the hard-coded one.
    if (!this.muted) master.gain.value = this.gain * FULL_GAIN;
    return true;
  }

  // ---------------------------------------------------------- one-shots
  //
  //  Synthesised, not sampled. A shot is a noise burst through a filter
  //  that falls; an impact is the same burst, shorter and higher; an
  //  explosion is a long one with a sine thump under it. Three shapes cover
  //  a whole game's worth of events, they weigh nothing, and there is no
  //  audio file anywhere to go missing.
  //
  //  Every one of these is DECORATION: they read the fight and never touch
  //  it. Called with the sound off, or before the player has clicked
  //  anything, they return immediately.

  /** Is there anywhere for a sound to go right now? */
  get audible() { return !!(this.enabled && this.ctx && !this.muted); }

  /**
   * One burst of filtered noise.
   *
   * @param {object} o
   * @param {number} o.gain    peak, before the event bus
   * @param {number} o.from    filter cutoff at the attack, Hz
   * @param {number} o.to      ...and where it falls to
   * @param {number} o.life    seconds
   * @param {number} [o.q]     how tight the band is
   */
  _burst({ gain, from, to, life, q = 1 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    // Start somewhere random in the buffer, or every shot is the same shot.
    const offset = Math.random() * (this.noiseBuffer.duration - life - 0.01);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + life);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + life);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.events);
    src.start(t, Math.max(0, offset));
    src.stop(t + life + 0.02);
    // Nothing is kept: the graph is collected once the source has stopped.
    src.onended = () => { g.disconnect(); filter.disconnect(); };
    return { t, g };
  }

  /** A sine that drops — the body under an explosion, or a heavy hit. */
  _thump({ gain, from, to, life }) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + life);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + life);

    osc.connect(g);
    g.connect(this.events);
    osc.start(t);
    osc.stop(t + life + 0.02);
    osc.onended = () => { g.disconnect(); };
  }

  /*
   * ---------------------------------------------------------------------
   *  Four more shapes, because three were not enough to tell eleven guns
   *  apart.
   *
   *  A burst and a thump can be tuned until they are a heavy gun or a light
   *  one, and that is the only axis they have. Everything came out as the
   *  same shot at different sizes. What actually separates a chaingun from
   *  a launcher from an energy weapon is not how big they are — it is what
   *  KIND of sound they are: a dry mechanical click, a pitched sweep, a
   *  struck metal ring, moving air. Those are different graphs, not
   *  different numbers, so here they are as different graphs.
   * ---------------------------------------------------------------------
   */

  /**
   * A pitched sweep — the sound an energy weapon makes and a gun never does.
   *
   * @param {object} o
   * @param {number} o.gain
   * @param {number} o.from    starting pitch, Hz
   * @param {number} o.to      ...and where it lands
   * @param {number} o.life    seconds
   * @param {OscillatorType} [o.type]  square is buzzy, sine is clean
   * @param {number} [o.detune] a second voice this many cents off, for width
   */
  _zap({ gain, from, to, life, type = 'square', detune = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const made = [];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + life);

    // A little grit on top of the pitch, or a square wave alone reads as a
    // test tone rather than a weapon.
    const shaper = ctx.createBiquadFilter();
    shaper.type = 'lowpass';
    shaper.frequency.setValueAtTime(Math.max(from, to) * 4, t);
    shaper.frequency.exponentialRampToValueAtTime(Math.max(200, to * 2), t + life);

    for (const cents of detune ? [0, detune] : [0]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = cents;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + life);
      osc.connect(shaper);
      osc.start(t);
      osc.stop(t + life + 0.02);
      made.push(osc);
    }
    shaper.connect(g);
    g.connect(this.events);
    made[made.length - 1].onended = () => { g.disconnect(); shaper.disconnect(); };
  }

  /**
   * A dry mechanical tick. No tail, no pitch to speak of — an action
   * working, which is most of what a chaingun actually sounds like.
   */
  _click({ gain, freq = 2400, life = 0.03 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;

    const g = ctx.createGain();
    // Straight down from the first sample: no attack ramp at all, which is
    // what makes it read as a tick rather than a tiny hiss.
    g.gain.setValueAtTime(Math.max(0.0002, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + life);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.events);
    src.start(t, Math.random() * (this.noiseBuffer.duration - life - 0.01));
    src.stop(t + life + 0.02);
    src.onended = () => { g.disconnect(); filter.disconnect(); };
  }

  /**
   * Struck metal. A stack of partials that are deliberately NOT harmonic —
   * a harmonic stack is a musical note, and a blade is not musical.
   *
   * @param {number} [o.slide] where the pitch ends up, as a multiple of
   *   `freq`. Above 1 rises, which is a shield coming up rather than a
   *   blade being swung.
   */
  _ring({ gain, freq, life, slide = 1, partials = [1, 2.76, 5.4] }) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    let last = null;
    for (const [i, p] of partials.entries()) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * p, t);
      if (slide !== 1) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * p * slide), t + life);
      }
      const g = ctx.createGain();
      // Upper partials die first, the way they do on anything struck.
      const span = life / (1 + i * 0.9);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain / (1 + i * 1.7)), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + span);
      osc.connect(g);
      g.connect(this.events);
      osc.start(t);
      osc.stop(t + span + 0.02);
      osc.onended = () => { g.disconnect(); };
      last = osc;
    }
    return last;
  }

  /**
   * Moving air. Noise whose band OPENS rather than closes, which is a
   * launch leaving the tube instead of a report arriving.
   */
  _air({ gain, from, to, life, q = 0.8 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), t + life);

    const g = ctx.createGain();
    // Swells in, unlike a report, which is loudest on its first sample.
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + life * 0.38);
    g.gain.exponentialRampToValueAtTime(0.0001, t + life);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.events);
    src.start(t, Math.random() * (this.noiseBuffer.duration - life - 0.01));
    src.stop(t + life + 0.02);
    src.onended = () => { g.disconnect(); filter.disconnect(); };
  }

  /**
   * Something left a barrel.
   * @param {number} weight 0..1 — a pellet or a cannon
   * @param {boolean} mine  ours is brighter and louder; theirs sits behind it
   */
  /**
   * A gun going off.
   *
   * Three layers, which is what a gun in a game is made of and what a
   * single sample never sounds like:
   *
   *   - the RECORDING, which carries the crack and the room it was fired
   *     in. This is the part that was synthesised before, and the part
   *     that made every shot sound like a beep;
   *   - a filtered noise BURST on top of the transient, which puts the
   *     shot in this room rather than the one it was recorded in;
   *   - a low THUMP under the heavy ones, which is the part you feel.
   *
   * @param voice which firearm — see WEAPON_VOICE. Falls back to the light
   *   one, so a new weapon is never silent.
   */
  fire(weight = 0.5, mine = true, voice = 'fire-light') {
    if (!this.audible) return;
    const w = clamp01(weight);
    /*
     * `voice` used to be a sample name and is now the whole shape — see
     * WEAPON_VOICE. A bare string is still accepted, because the fallback
     * path below hands one in and because a caller that only knows a
     * recording should still get a shot rather than an exception.
     */
    const v = typeof voice === 'string' ? { sample: voice } : (voice ?? {});

    /*
     * Ours over theirs, and weight on top — but only gently.
     *
     * The weapon's own numbers decide what it sounds like now; weight is
     * just a nudge so two of the same gun are not bit-identical. It used to
     * be the ONLY thing shaping the noise, which is how a gatling and a
     * grenade launcher ended up the same sound at two sizes.
     */
    const level = (mine ? 1 : 0.52) * (0.82 + w * 0.36);

    // Ask the music to stand down for a moment. Ours is worth more of a
    // hole than somebody else's, and a chaingun round is worth less of one
    // than a sniper round or the music never comes back up at all.
    this.onDuck((v.duck ?? 0.6) * (mine ? 1 : 0.55));

    for (const layer of v.layers ?? DEFAULT_LAYERS) {
      const at = layer.at ?? 0;
      const play = () => {
        const gain = (layer.gain ?? 0.3) * level;
        switch (layer.kind) {
          case 'thump': this._thump({ ...layer, gain }); break;
          case 'zap': this._zap({ ...layer, gain }); break;
          case 'click': this._click({ ...layer, gain }); break;
          case 'ring': this._ring({ ...layer, gain }); break;
          case 'air': this._air({ ...layer, gain }); break;
          default: this._burst({ ...layer, gain }); break;
        }
      };
      // Staggering is what makes nine pellets sound like nine pellets, and
      // an action work just after the charge rather than with it.
      if (at > 0) setTimeout(play, at * 1000);
      else play();
    }

    // The recording underneath, doing what a recording is good for — the
    // room it was fired in — while the layers above carry which gun it was.
    // Some weapons name none, because no recording in the library is one.
    if (v.sample !== null) {
      const want = (v.sampleGain ?? 0.55) * level;
      if (!this._sample(v.sample ?? 'fire-light', want, 0.98)) {
        this._sample('fire-light', want * 0.8, 0.98);
      }
    }
  }

  /** Something arrived. `mine` is a hit WE landed — the one worth hearing. */
  hit(weight = 0.5, mine = true) {
    if (!this.audible) return;
    const w = clamp01(weight);
    this._burst({
      gain: (mine ? 0.24 : 0.22) * (0.5 + w),
      from: 5200,
      to: 900 - w * 400,
      life: 0.035 + w * 0.05,
      q: 1.6,
    });
    // Being hit gets a body to it, so it is never mistaken for landing one.
    if (!mine) this._thump({ gain: 0.12 + w * 0.16, from: 220, to: 60, life: 0.16 });
    // A heavy one that WE landed has one too, shorter and lower: it is the
    // round arriving in something, not somebody being hit.
    else if (w > 0.2) this._thump({ gain: 0.12 + w * 0.26, from: 165, to: 40, life: 0.1 + w * 0.08 });
    // Plate being struck, over the top of it: what says it was a machine.
    if (mine) this._ring({ gain: 0.05 + w * 0.09, freq: 1500 - w * 700, life: 0.05 + w * 0.09, partials: [1, 2.76, 4.3] });
    // Which end of it you are on is the thing worth hearing, so the two are
    // different recordings rather than the same one at two volumes.
    this._sample(
      mine ? 'hit-landed' : 'hit-taken',
      (mine ? 0.5 : 0.5) * (0.5 + w * 0.6),
      1.15 - w * 0.35,
    );
  }

  /** A blade on its way round, and the one that ends it lower and longer. */
  swing(k = 0, last = false) {
    if (!this.audible) return;
    this._burst({
      gain: last ? 0.2 : 0.13, from: last ? 1500 : 2600 + k * 300, to: last ? 380 : 900,
      life: last ? 0.22 : 0.13, q: 2.4,
    });
  }

  /** A machine came apart. */
  boom(size = 1) {
    if (!this.audible) return;
    const w = clamp01(size);
    // A machine coming apart is the loudest thing in the game, and the one
    // moment the music has least business being on top of.
    this.onDuck(0.8 + w * 0.2);
    this._burst({ gain: 0.26 * (0.6 + w), from: 1800, to: 90, life: 0.5 + w * 0.4, q: 0.5 });
    this._thump({ gain: 0.30 * (0.5 + w), from: 120, to: 28, life: 0.6 + w * 0.4 });
    // Bigger machines come apart lower down.
    this._sample('boom', 0.55 * (0.6 + w * 0.5), 1.15 - w * 0.35);
  }

  /**
   * Play a recorded one-shot, if one shipped for this event.
   *
   * Decoded the first time it is asked for rather than at boot: the bytes
   * arrive long before an AudioContext exists, because a context cannot be
   * made until the player has clicked something.
   *
   * The pitch wanders slightly on every play. Ten identical shots in two
   * seconds is the single most obvious way a sampled gun gives itself away,
   * and this is presentation — nothing here is replayed, so it is allowed
   * to differ between two runs of the same fight.
   *
   * @param {string} name   which file
   * @param {number} gain   0..1
   * @param {number} pitch  centre playback rate
   */
  _sample(name, gain, pitch = 1) {
    if (!this.audible || !this.sampleGain) return false;
    const ctx = this.ctx;

    let entry = this.samples.get(name);
    if (entry === undefined) {
      const bytes = sfxBytes(name);
      if (!bytes) { this.samples.set(name, null); return false; }
      // Decoding takes a copy: decodeAudioData is entitled to detach the
      // buffer it is given, and these bytes are wanted again next time.
      entry = null;
      this.samples.set(name, null);
      ctx.decodeAudioData(bytes.slice(0)).then((buf) => {
        this.samples.set(name, buf);
      }).catch(() => { this.samples.set(name, null); });
      return false;
    }
    if (!entry) return false;

    const src = ctx.createBufferSource();
    src.buffer = entry;
    src.playbackRate.value = pitch * (0.94 + Math.random() * 0.12);
    const g = ctx.createGain();
    g.gain.value = clamp01(gain);
    src.connect(g);
    g.connect(this.sampleGain);
    src.start();
    src.onended = () => { g.disconnect(); };
    return true;
  }

  /**
   * A piece of hull going back on: struck glass, and higher the more there is
   * of it. A handful of them is a run up to wherever it has got to.
   */
  mend(left = 1) {
    if (!this.audible) return;
    const t = this.ctx.currentTime;
    // One to a frame is a rattle.
    if (t < this._mendAt) return;
    this._mendAt = t + 0.045;
    this._ring({ gain: 0.1, freq: 760 + 620 * left, life: 0.34, slide: 1.06, partials: [1, 2, 3.01] });
  }

  /** A target was acquired, or lost. Two notes, one order or the other. */
  lock(on = true) {
    if (!this.audible) return;
    if (this._sample(on ? 'lock-on' : 'lock-off', 0.32)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const [i, f] of (on ? [880, 1320] : [1320, 660]).entries()) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.045, t + i * 0.055 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.055 + 0.07);
      osc.connect(g);
      g.connect(this.events);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.09);
      osc.onended = () => { g.disconnect(); };
    }
  }

  /**
   * How loud everything this makes is, 0..1.
   *
   * The master gain was 0.22, written here, with no way to reach it — so
   * `setMuted` was the only volume control and nothing called that either.
   * 0.22 is now what 1.0 means, so the game at full sounds exactly as it
   * always did and the slider only goes down from there.
   */
  setGain(g) {
    this.gain = Math.max(0, Math.min(1, Number.isFinite(g) ? g : 1));
    if (this.master && !this.muted) this.master.gain.value = this.gain * FULL_GAIN;
    return this;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.gain * FULL_GAIN;
  }

  resume() {
    this.wake();
    if (this.master && !this.muted) this.master.gain.value = this.gain * FULL_GAIN;
  }

  /**
   * Start the graph again if the browser has stopped it.
   *
   * Not only 'suspended': iOS has a third state for a call or an alarm, and
   * does not come back from it by itself.
   */
  wake() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume()?.catch?.(() => {});
    return this;
  }

  suspend() {
    if (this.master) this.master.gain.value = 0;
  }

  /**
   * @param {object} s
   * @param {number} s.thrust  actual spool output, 0..1  (NOT the input)
   * @param {number} s.jerk    |d(accel)/dt|
   * @param {number} s.speed
   * @param {number} s.impact  0..1 one-shot
   * @param {number} s.strain  0..1 energy-limit proximity
   */
  /**
   * Turn a held sound up or down.
   *
   * The source is started the first time it is asked for and never stopped:
   * starting and stopping a buffer source on every gust would click, and a
   * silent looping source costs almost nothing.
   *
   * @param {string} name  which file
   * @param {number} gain  0..1 — where it should be now
   * @param {number} pitch playback rate, for the ones that ride a speed
   */
  _hold(name, gain, pitch = 1) {
    if (!this.audible || !this.loopGain) return false;
    const ctx = this.ctx;
    const entry = this.loops.get(name);

    if (entry === undefined) {
      const bytes = sfxBytes(name);
      if (!bytes) { this.loops.set(name, null); return false; }
      this.loops.set(name, null);
      // A copy, because decodeAudioData is entitled to detach what it is
      // given and these bytes are wanted again if the context is rebuilt.
      ctx.decodeAudioData(bytes.slice(0)).then((buf) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(g);
        g.connect(this.loopGain);
        src.start();
        this.loops.set(name, { src, gain: g });
      }).catch(() => { this.loops.set(name, null); });
      return false;
    }
    if (!entry) return false;

    const t = ctx.currentTime;
    // Ramped, not set: a held sound that jumps in volume is a click, and
    // this is called every frame.
    entry.gain.gain.setTargetAtTime(clamp01(gain), t, 0.05);
    entry.src.playbackRate.setTargetAtTime(pitch, t, 0.08);
    return true;
  }

  /** A footfall. Pitched down for a heavy machine, up for a light one. */
  step(weight = 0.5) {
    if (!this.audible) return;
    this._sample('step', 0.16 + weight * 0.2, 1.25 - weight * 0.5);
  }

  /** Landing, which is a footfall with the whole machine behind it. */
  land(weight = 0.5) {
    if (!this.audible) return;
    this._sample('land', 0.2 + weight * 0.34, 1.2 - weight * 0.45);
  }

  /** Leaving the ground, and being thrown sideways. */
  jump(weight = 0.5) {
    if (!this.audible) return;
    this._sample('jump', 0.18 + weight * 0.2, 1.15 - weight * 0.35);
  }

  dash() {
    if (!this.audible) return;
    this._sample('dash', 0.3, 1.05);
  }

  /** A magazine going back in, and a plate being wired to the trigger. */
  reload() { if (this.audible) this._sample('reload', 0.26); }

  swap() { if (this.audible) this._sample('swap', 0.3); }

  /** A machine coming apart. Bigger than any single hit on it. */
  wreck(weight = 1) { if (this.audible) this._sample('wreck', 0.4 + weight * 0.25, 0.95); }

  /** Something the player has to be told rather than shown. */
  alarm(gain = 0.3) { if (this.audible) this._sample('alarm', gain); }

  /** The top and bottom of a round. */
  bell(gain = 0.45) { if (this.audible) this._sample('round', gain); }

  /** The menus. Quiet: these play on every arrow key. */
  ui(which = 'move') {
    if (!this.audible) return;
    const at = { move: 0.13, select: 0.22, back: 0.18 }[which] ?? 0.15;
    this._sample(`ui-${which}`, at);
  }

  update(s, dt) {
    const jerkN = clamp01(s.jerk / 300);

    // --- visual channel
    // Every input is clamped on the way in: these values are wired straight
    // into shader uniforms, so an out-of-range impact must not leak through.
    const impact = clamp01(s.impact ?? 0);
    const strain = clamp01(s.strain ?? 0);
    this.visual.chroma = damp(this.visual.chroma, clamp01(s.thrust * 0.85), 0.11, dt);
    this.visual.noise = damp(this.visual.noise, jerkN, 0.07, dt);
    this.visual.flash = damp(this.visual.flash, impact, 0.05, dt);
    // Haptics: jitter near the energy limit is promoted to a heavy rumble.
    this.rumble = damp(this.rumble, clamp01(jerkN * 0.7 + strain * 0.8 + impact), 0.08, dt);

    if (!this.enabled || this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const n = this.nodes;

    // --- audio pitch bound directly to output: the machine tells you its load
    const base = 52 + s.thrust * 128 + clamp(s.speed, 0, 40) * 2.4;
    n.oscA.frequency.setTargetAtTime(base, t, 0.05);
    n.oscB.frequency.setTargetAtTime(base * 1.503, t, 0.05);
    n.filter.frequency.setTargetAtTime(320 + s.thrust * 2200 + s.speed * 42, t, 0.06);
    n.thrustGain.gain.setTargetAtTime(0.03 + s.thrust * 0.30, t, 0.05);

    n.noiseFilter.frequency.setTargetAtTime(600 + jerkN * 3400, t, 0.04);
    n.noiseGain.gain.setTargetAtTime(jerkN * 0.14 + impact * 0.35, t, 0.03);

    /*
     * The three held sounds, moved rather than fired.
     *
     * Servos follow how hard the legs are working, the thruster follows
     * what it is actually being asked for, and the blade is on or off. All
     * three ride their own pitch as well, because a machine that whirrs at
     * one note however hard it is working is a machine with a tape recorder
     * in it.
     */
    /*
     * The place itself, underneath everything.
     *
     * Held the same way the servos are, and quiet: this is the floor of the
     * mix, not a thing anybody should be able to point at. Handed in by
     * whoever knows which arena is loaded — the feedback layer has never
     * heard of an arena and should not start now.
     */
    this._hold('air', clamp01(s.air ?? 0) * 0.22, 1);
    this._hold('deep', clamp01(s.deep ?? 0) * 0.3, 1);

    const gait = clamp01(s.gait ?? 0);
    this._hold('servo', gait * 0.16 * (s.grounded ?? 1), 0.85 + gait * 0.5);
    this._hold('thrust', clamp01(s.thrust) * 0.3, 0.9 + clamp01(s.thrust) * 0.4);
    this._hold('blade', clamp01(s.blade ?? 0) * 0.24, 1);
  }
}
