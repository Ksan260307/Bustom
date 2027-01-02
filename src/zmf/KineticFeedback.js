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
 * How hard everything that HAPPENS is driven, and how the rest sits under it.
 *
 * All of it used to go out at 0.22. Weighed the way an ear does it and set
 * beside the music, a dash came out at -45 against -16: it was playing, and
 * nobody has ever heard it. So what happens is pushed into a curve that
 * squares it off, which is where the weight of it comes from, and what is
 * always there stays about where it was.
 */
const DRIVE = 4;
/** How far past full the curve reaches before it is flat. */
const REACH = 5;
const DRONE = 0.26;
const HELD = 0.13;
/** Recordings are mastered already, and arrive hotter than the oscillators. */
const TAPE = 0.5;
/** Menus are heard with nothing going on behind them. */
const MENU = 0.5;
/** How many of other people's shots can be placed at once. */
const SEATS = 10;

/**
 * Thrown sideways: the crack of it lighting, the jet, the floor going out from
 * under it and something winding down behind.
 */
const DASH = [
  { kind: 'burst', gain: 0.5, from: 7600, to: 1200, life: 0.07, q: 0.5 },
  { kind: 'burst', gain: 0.62, from: 3600, to: 240, life: 0.42, q: 0.75 },
  { kind: 'thump', gain: 0.62, from: 170, to: 34, life: 0.26 },
  { kind: 'zap', gain: 0.17, from: 2300, to: 210, life: 0.27, type: 'sawtooth', detune: 21 },
  { kind: 'ring', gain: 0.07, freq: 1250, life: 0.2, slide: 0.45, partials: [1, 1.51, 2.7] },
];

/** The afterburner catching. What it does after that is held: see `update`. */
const IGNITE = [
  { kind: 'thump', gain: 0.7, from: 120, to: 30, life: 0.42 },
  { kind: 'burst', gain: 0.55, from: 5200, to: 340, life: 0.34, q: 0.5 },
  { kind: 'air', gain: 0.4, from: 420, to: 3000, life: 0.5, q: 0.7 },
  { kind: 'zap', gain: 0.12, from: 180, to: 1500, life: 0.36, type: 'sawtooth', detune: 14 },
];

/** A machine coming apart: it goes, and then what was in it goes. */
const BOOM = [
  { kind: 'burst', gain: 0.6, from: 5200, to: 700, life: 0.09, q: 0.5 },
  { kind: 'burst', gain: 0.62, from: 1900, to: 70, life: 0.85, q: 0.45 },
  { kind: 'thump', gain: 0.9, from: 130, to: 24, life: 0.95 },
];
const COOKS_OFF = [
  { kind: 'burst', at: 0.11, gain: 0.34, from: 2600, to: 160, life: 0.32, q: 0.6 },
  { kind: 'thump', at: 0.11, gain: 0.45, from: 150, to: 40, life: 0.3 },
  { kind: 'burst', at: 0.25, gain: 0.26, from: 1700, to: 120, life: 0.5, q: 0.6 },
  { kind: 'ring', at: 0.06, gain: 0.12, freq: 410, life: 0.7, partials: [1, 2.31, 3.87] },
];

/** Everything that is struck rather than held, wanted ready. */
const STRUCK = [
  'fire-light', 'fire-pistol', 'fire-shot', 'fire-sniper', 'fire-heavy',
  'fire-beam', 'fire-ion', 'fire-ray', 'rush', 'swing-1', 'swing-2', 'swing-3',
  'slam', 'scrap', 'boom-low', 'shield',
  'hit-landed', 'hit-taken', 'boom', 'wreck', 'dash', 'jump', 'land', 'step',
  'lock-on', 'lock-off', 'reload', 'swap', 'alarm', 'round',
  'ui-move', 'ui-select', 'ui-back',
];

export class KineticFeedback {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.nodes = null;
    this.muted = false;
    /** 0..1, from the options screen. */
    this.gain = 1;
    /** There is a fight on. Off it, only the menus are heard. */
    this.live = false;
    /** Where the shape being built right now goes, and whether it rings. */
    this._to = null;
    this._wet = null;
    /** Where it is being listened from. See `listen`. */
    this.ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
    this.seats = [];
    this._seat = 0;
    /** Not before this, for the next of somebody else's. */
    this._theirsAt = 0;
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
    // An iPhone with its switch on silent plays the music and not this: an
    // audio element is media and a graph is a ringtone, unless it is told.
    try {
      const session = globalThis.navigator?.audioSession;
      if (session) session.type = 'playback';
    } catch { /* it has one and will not be told */ }
    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.gain;
    master.connect(ctx.destination);
    // The fight stops when it is paused. The menu over it does not.
    const fight = ctx.createGain();
    fight.gain.value = this.live ? 1 : 0;
    fight.connect(master);
    this.fight = fight;
    const menu = ctx.createGain();
    menu.gain.value = MENU;
    menu.connect(master);
    this.menu = menu;

    /*
     * A limiter between everything and the speakers.
     *
     * The weapons got a great deal louder in order to be heard over the
     * music, and a shotgun, a landing and two explosions on the same frame
     * used to add up past 1.0 and clip — which is a crackle, not a bang.
     * Catching that here means the shots can keep the level they need
     * without every busy moment turning to gravel.
     *
     * And in front of it a curve, for everything that happens. Added up, a
     * shot and the one after it are twice the number and no louder to an
     * ear; squared off, they are thicker. That is most of what "weight" is.
     */
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -7;
    limiter.knee.value = 6;
    limiter.ratio.value = 8;
    // Late enough to let the front of a shot past.
    limiter.attack.value = 0.004;
    limiter.release.value = 0.12;
    limiter.connect(fight);

    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      // Short of full: the limiter hands back what it takes, and a little over.
      curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * REACH) * 0.72;
    }
    const shaper = ctx.createWaveShaper();
    shaper.curve = curve;
    shaper.oversample = '2x';
    shaper.connect(limiter);

    // Everything that runs all the time, under all of that.
    const drone = ctx.createGain();
    drone.gain.value = DRONE;
    drone.connect(limiter);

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
    thrustGain.connect(drone);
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
    noiseGain.connect(drone);

    // --- afterburner: the same noise, all the way down
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 300;
    roarFilter.Q.value = 1.1;
    const roarGain = ctx.createGain();
    roarGain.gain.value = 0;
    noise.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(drone);
    noise.start();

    // A second bus for the things that HAPPEN. The drone above is driven
    // by numbers the physics produced and never starts or stops; an event
    // is the opposite of that, and mixing the two into one gain leaves no
    // way to hear a shot over your own engine.
    const events = ctx.createGain();
    events.gain.value = DRIVE / REACH;
    events.connect(shaper);
    this.events = events;
    this._to = events;

    /*
     * The place it goes off in. Nothing here was recorded anywhere, and a bang
     * with nothing after it is a bang in a cupboard: this is what comes back
     * off the walls, made rather than recorded like the rest of it.
     */
    const echo = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const e = echo.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < e.length; i++) {
        const k = i / e.length;
        // Duller the longer it has been going round.
        low += ((Math.random() * 2 - 1) - low) * (0.5 - 0.42 * k);
        e[i] = low * (1 - k) ** 3.2;
      }
    }
    const hall = ctx.createConvolver();
    hall.buffer = echo;
    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    wet.connect(hall);
    hall.connect(events);
    this.wet = wet;

    // Somebody else's: from one side, and further off is quieter and duller.
    this.seats = Array.from({ length: SEATS }, () => {
      const far = ctx.createBiquadFilter();
      far.type = 'lowpass';
      far.frequency.value = 12000;
      const level = ctx.createGain();
      const pan = ctx.createStereoPanner?.() ?? null;
      far.connect(level);
      if (pan) { level.connect(pan); pan.connect(events); } else level.connect(events);
      return { in: far, far, level, pan };
    });

    /*
     * And a quieter trim for the ones that are held.
     *
     * A servo and a thruster are running most of the time, so they sit a
     * long way under the things that happen — a hum at the volume of a
     * gunshot is a hum you turn the game off over.
     */
    const held = ctx.createGain();
    held.gain.value = HELD;
    held.connect(limiter);
    this.loopGain = held;
    this.noiseBuffer = buf;

    this.master = master;
    this.nodes = { oscA, oscB, filter, thrustGain, noiseFilter, noiseGain, roarFilter, roarGain };
    this.enabled = true;
    // Ready before they are wanted. Left until each was asked for, the first
    // of everything was silence: one dash, one shot of each gun, one kill.
    for (const name of STRUCK) this._ready(name);
    return true;
  }

  /**
   * Where all of this is being heard from: the camera, once a frame.
   *
   * @param {{x, y, z}} at
   * @param {number} rx  which way is right of it, on the flat
   * @param {number} rz
   */
  listen(at, rx, rz) {
    const e = this.ear;
    e.x = at.x; e.y = at.y; e.z = at.z;
    e.rx = rx; e.rz = rz;
    return this;
  }

  /**
   * Put what is about to be built somewhere. Nowhere in particular is here.
   *
   * @param {{x, y, z}|null} from
   * @param {boolean} rings   does it carry
   * @param {number} least    how quiet the far side of the place may make it
   */
  _place(from, rings = false, least = 0.16) {
    this._to = this.events;
    this._wet = rings ? this.wet : null;
    if (!from || !this.seats.length) return this;
    const e = this.ear;
    const x = from.x - e.x;
    const z = from.z - e.z;
    const d = Math.hypot(x, from.y - e.y, z);
    const near = Math.max(least, 1.12 - d / 95);
    const seat = this.seats[this._seat = (this._seat + 1) % this.seats.length];
    seat.level.gain.value = Math.min(1, near);
    seat.far.frequency.value = 1500 + 11000 * clamp01(near) ** 2;
    // Never all the way over: one ear of a pair of headphones is unpleasant.
    if (seat.pan) seat.pan.pan.value = d > 1 ? clamp((x * e.rx + z * e.rz) / d, -1, 1) * 0.75 : 0;
    this._to = seat.in;
    return this;
  }

  /** The end of anything that makes a sound: out to where it was put. */
  _out(g) {
    g.connect(this._to);
    if (this._wet) g.connect(this._wet);
  }

  /** Several shapes that are one sound. */
  _play(layers, level = 1, pitch = 1) {
    for (const layer of layers) {
      const o = { ...layer, gain: (layer.gain ?? 0.3) * level };
      if (pitch !== 1) {
        if (o.from) { o.from *= pitch; o.to *= pitch; }
        if (o.freq) o.freq *= pitch;
      }
      switch (layer.kind) {
        case 'thump': this._thump(o); break;
        case 'zap': this._zap(o); break;
        case 'click': this._click(o); break;
        case 'ring': this._ring(o); break;
        case 'air': this._air(o); break;
        case 'tape': this._sample(o.name, o.gain, (o.pitch ?? 1) * pitch, this._to, o.at); break;
        default: this._burst(o); break;
      }
    }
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
   * @param {number} [o.at]    seconds from now, on the audio clock
   */
  _burst({ gain, from, to, life, q = 1, at = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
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
    this._out(g);
    src.start(t, Math.max(0, offset));
    src.stop(t + life + 0.02);
    // Nothing is kept: the graph is collected once the source has stopped.
    src.onended = () => { g.disconnect(); filter.disconnect(); };
    return { t, g };
  }

  /** A sine that drops — the body under an explosion, or a heavy hit. */
  _thump({ gain, from, to, life, at = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + life);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + life);

    osc.connect(g);
    this._out(g);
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
  _zap({ gain, from, to, life, type = 'square', detune = 0, at = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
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
    this._out(g);
    made[made.length - 1].onended = () => { g.disconnect(); shaper.disconnect(); };
  }

  /**
   * A dry mechanical tick. No tail, no pitch to speak of — an action
   * working, which is most of what a chaingun actually sounds like.
   */
  _click({ gain, freq = 2400, life = 0.03, at = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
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
    this._out(g);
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
  _ring({ gain, freq, life, slide = 1, partials = [1, 2.76, 5.4], at = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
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
      this._out(g);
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
  _air({ gain, from, to, life, q = 0.8, at = 0 }) {
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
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
    this._out(g);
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
   * @param from  where, if it was somebody else's.
   */
  fire(weight = 0.5, mine = true, voice = 'fire-light', from = null) {
    if (!this.audible) return;
    if (!mine) {
      // Eight of them with a gatling each is not eight gatlings, it is a hiss.
      const now = this.ctx.currentTime;
      if (now < this._theirsAt) return;
      this._theirsAt = now + 0.035;
    }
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

    // How big a gun it is, as near as anything written down says.
    const big = clamp01(((v.duck ?? 0.6) - 0.35) / 0.65);
    this._place(mine ? null : from, big > 0.3);
    this._play(v.layers ?? DEFAULT_LAYERS, level);
    // And the part of it you feel, under whatever the rest of it is.
    if (mine && big > 0) {
      this._thump({ gain: 0.5 * big * level, from: 120 - 30 * w, to: 30, life: 0.16 + 0.24 * big });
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
    this._place(null);
  }

  /**
   * Something arrived. `mine` is a hit WE landed — the one worth hearing.
   *
   * @param {{x, y, z}|null} from  where, if neither end of it was us
   * @param {boolean} shield       it stopped on a barrier
   */
  hit(weight = 0.5, mine = true, from = null, shield = false) {
    if (!this.audible) return;
    const w = clamp01(weight);
    this._place(from, w > 0.5);
    this._burst({
      gain: (mine ? 0.3 : 0.22) * (0.5 + w),
      from: 6400,
      to: 1100 - w * 500,
      life: 0.035 + w * 0.05,
      q: 1.2,
    });
    // The plate giving, which is lower and takes longer than the crack of it.
    if (w > 0.2) this._burst({ gain: 0.42 * w, from: 1700, to: 150, life: 0.09 + w * 0.17, q: 0.6 });
    // Being hit gets a body to it, so it is never mistaken for landing one.
    if (!mine) this._thump({ gain: 0.2 + w * 0.4, from: 200, to: 42, life: 0.2 + w * 0.1 });
    // A heavy one that WE landed has one too, shorter and lower: it is the
    // round arriving in something, not somebody being hit.
    else if (w > 0.15) this._thump({ gain: 0.2 + w * 0.5, from: 190, to: 36, life: 0.11 + w * 0.13 });
    // Plate being struck, over the top of it: what says it was a machine. Or
    // glass, which says none of it got through.
    if (shield) this._ring({ gain: 0.12 + w * 0.12, freq: 1900, life: 0.3, slide: 0.86, partials: [1, 1.5, 2.02] });
    else if (mine) this._ring({ gain: 0.08 + w * 0.12, freq: 1500 - w * 800, life: 0.06 + w * 0.2, partials: [1, 2.76, 4.3] });
    // Which end of it you are on is the thing worth hearing, so the two are
    // different recordings rather than the same one at two volumes.
    this._sample(mine ? 'hit-landed' : 'hit-taken', 0.6 * (0.5 + w * 0.6), 1.15 - w * 0.35);
    if (shield) this._sample('shield', 0.14 + w * 0.2, 1.5 - w * 0.4);
    // And iron on iron under it, for what would have knocked somebody over.
    else if (w > 0.55) this._sample('slam', w * 0.8, 1.2 - w * 0.3);
    this._place(null);
  }

  /** A blade on its way round, and the one that ends it lower and longer. */
  swing(k = 0, last = false) {
    if (!this.audible) return;
    this._place(null, last);
    this._burst({
      gain: last ? 0.5 : 0.36, from: last ? 2300 : 3400 + k * 400, to: last ? 260 : 700,
      life: last ? 0.3 : 0.17, q: 1.3,
    });
    this._sample(last ? 'swing-3' : `swing-${1 + (k % 3)}`, last ? 1 : 0.8, last ? 0.7 : 0.9);
    if (last) this._sample('rush', 0.7, 1.2);
    this._zap({
      gain: last ? 0.13 : 0.09, from: last ? 900 : 1300 + k * 220, to: last ? 150 : 420,
      life: last ? 0.3 : 0.16, type: 'sawtooth', detune: 26,
    });
    this._ring({ gain: 0.07, freq: last ? 1500 : 2100 + k * 260, life: last ? 0.4 : 0.2, slide: 1.12, partials: [1, 2.76] });
    if (last) this._thump({ gain: 0.42, from: 150, to: 38, life: 0.24 });
    this._place(null);
  }

  /** Something went up. All of one, and what was in it follows. */
  boom(size = 1, from = null) {
    if (!this.audible) return;
    const w = clamp01(size);
    // A machine coming apart is the loudest thing in the game, and the one
    // moment the music has least business being on top of.
    this.onDuck(0.8 + w * 0.2);
    this._place(from, true, 0.3);
    this._play(BOOM, 0.45 + w * 0.55, 1.25 - w * 0.25);
    if (w > 0.6) this._play(COOKS_OFF, w);
    // Bigger machines come apart lower down.
    this._sample('boom', 0.7 * (0.6 + w * 0.5), 1.15 - w * 0.35);
    if (w > 0.3) this._sample('boom-low', w, 1.3 - w * 0.4);
    this._place(null);
  }

  /**
   * Play a recorded one-shot, if one shipped for this event.
   *
   * The pitch wanders slightly on every play. Ten identical shots in two
   * seconds is the single most obvious way a sampled gun gives itself away,
   * and this is presentation — nothing here is replayed, so it is allowed
   * to differ between two runs of the same fight.
   *
   * @param {string} name   which file
   * @param {number} gain   0..1
   * @param {number} pitch  centre playback rate
   * @param {number} [at]   seconds from now
   */
  _sample(name, gain, pitch = 1, to = this._to, at = 0) {
    if (!this.audible) return false;
    const entry = this._ready(name);
    if (!entry) return false;

    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = entry;
    src.playbackRate.value = pitch * (0.94 + Math.random() * 0.12);
    const g = ctx.createGain();
    g.gain.value = clamp01(gain) * TAPE;
    src.connect(g);
    g.connect(to);
    if (this._wet && to === this._to) g.connect(this._wet);
    src.start(ctx.currentTime + at);
    src.onended = () => { g.disconnect(); };
    return true;
  }

  /** One of them, decoded, or null and it is on its way. */
  _ready(name) {
    const entry = this.samples.get(name);
    if (entry !== undefined) return entry;
    const bytes = sfxBytes(name);
    // Not here YET, as often as not: the file may still be coming down.
    if (!bytes) return null;
    this.samples.set(name, null);
    // Decoding takes a copy: decodeAudioData is entitled to detach the
    // buffer it is given, and these bytes are wanted again next time.
    this.ctx.decodeAudioData(bytes.slice(0)).then((buf) => {
      this.samples.set(name, buf);
    }).catch(() => { this.samples.set(name, null); });
    return null;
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

  /** How loud everything this makes is, 0..1. */
  setGain(g) {
    this.gain = Math.max(0, Math.min(1, Number.isFinite(g) ? g : 1));
    if (this.master && !this.muted) this.master.gain.value = this.gain;
    return this;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.gain;
  }

  resume() {
    this.wake();
    this.live = true;
    if (this.fight) this.fight.gain.value = 1;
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

  /** The fight, that is. A menu over the top of it goes on being one. */
  suspend() {
    this.live = false;
    if (this.fight) this.fight.gain.value = 0;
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
    this._sample('step', 0.1 + weight * 0.22, 1.25 - weight * 0.5);
    if (weight > 0.3) this._thump({ gain: 0.12 * weight, from: 110, to: 38, life: 0.09 + weight * 0.06 });
  }

  /** Landing, which is a footfall with the whole machine behind it. */
  land(weight = 0.5) {
    if (!this.audible) return;
    this._place(null, weight > 0.5);
    this._sample('land', 0.4 + weight * 0.5, 1.2 - weight * 0.45);
    if (weight > 0.55) this._sample('slam', weight * 0.7, 1.05 - weight * 0.4);
    this._thump({ gain: 0.26 + weight * 0.4, from: 150 - weight * 50, to: 32, life: 0.18 + weight * 0.16 });
    this._burst({ gain: 0.16 + weight * 0.14, from: 1500, to: 180, life: 0.2, q: 0.6 });
    this._place(null);
  }

  /** Leaving the ground. */
  jump(weight = 0.5) {
    if (!this.audible) return;
    this._sample('jump', 0.4 + weight * 0.3, 1.15 - weight * 0.35);
    this._burst({ gain: 0.26, from: 900, to: 3200, life: 0.26, q: 0.7 });
    this._thump({ gain: 0.22 + weight * 0.2, from: 130, to: 44, life: 0.16 });
  }

  /**
   * Thrown sideways.
   *
   * @param {number} weight  a light one is higher and shorter
   * @param {{x, y, z}|null} from  where, if it was somebody else's
   */
  dash(weight = 0.5, from = null) {
    if (!this.audible) return;
    const w = clamp01(weight);
    if (!from) this.onDuck(0.55);
    this._place(from, true);
    this._play(DASH, from ? 0.5 : 0.92 + w * 0.2, 1.22 - w * 0.42);
    this._sample('dash', from ? 0.4 : 0.6, 1.2 - w * 0.35);
    this._sample('rush', from ? 0.4 : 0.8, 1.3 - w * 0.45);
    this._place(null);
  }

  /** The afterburner catching. */
  ignite(weight = 0.5) {
    if (!this.audible) return;
    const w = clamp01(weight);
    this.onDuck(0.6);
    this._place(null, true);
    this._play(IGNITE, 0.85 + w * 0.2, 1.2 - w * 0.4);
    this._place(null);
  }

  /** A magazine going back in, and a plate being wired to the trigger. */
  reload() { if (this.audible) this._sample('reload', 0.26); }

  /**
   * A cut back in a blade, and how much of it that makes: a note for each, one
   * over another, and the top one rings. What there is to cut with is heard
   * while the eyes are on whoever it is for.
   */
  whet(full = 1) {
    if (!this.audible) return;
    const all = full >= 1;
    this._sample('reload', all ? 0.26 : 0.14, 0.9 + full * 0.5);
    this._ring({
      gain: all ? 0.13 : 0.07, freq: 900 + 900 * clamp01(full), life: all ? 0.5 : 0.16, slide: all ? 1.5 : 1.12,
      partials: [1, 2.76, 5.4],
    });
    if (all) this._zap({ gain: 0.06, from: 500, to: 2400, life: 0.16, type: 'sawtooth', detune: 18 });
  }

  swap() { if (this.audible) this._sample('swap', 0.3); }

  /** A machine coming apart. Bigger than any single hit on it. */
  wreck(weight = 1, from = null) {
    if (!this.audible) return;
    this._place(from, true, 0.3);
    this._sample('wreck', 0.6 + weight * 0.35, 0.95);
    // And then what was holding on to it, coming down.
    this._sample('scrap', 0.35 + weight * 0.4, 1.2 - weight * 0.35, this._to, 0.35);
    this._place(null);
  }

  /** Something the player has to be told rather than shown. */
  alarm(gain = 0.3) { if (this.audible) this._sample('alarm', gain); }

  /** The top and bottom of a round. */
  bell(gain = 0.45) { if (this.audible) this._sample('round', gain); }

  /** The menus. Quiet: these play on every arrow key. */
  ui(which = 'move') {
    if (!this.audible) return;
    const at = { move: 0.13, select: 0.22, back: 0.18 }[which] ?? 0.15;
    this._sample(`ui-${which}`, at / TAPE, 1, this.menu);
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

    // Flat out. Deeper than the thruster and a good deal louder than it.
    const boost = clamp01(s.boost ?? 0);
    n.roarFilter.frequency.setTargetAtTime(260 + boost * 1500 + s.speed * 14, t, 0.06);
    n.roarGain.gain.setTargetAtTime(boost * 1.5, t, 0.05);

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
    this._hold('thrust', clamp01(clamp01(s.thrust) * 0.4 + boost * 0.6), 0.9 + clamp01(s.thrust) * 0.4 + boost * 0.25);
    this._hold('blade', clamp01(s.blade ?? 0) * 0.24, 1);
  }
}
