import { kitURL } from './Kit.js';

/**
 * The music, and the fact that there was none.
 *
 * The game had a title screen, a workbench and a match, and all three were
 * silent apart from what the machine itself was doing. Nothing else about
 * the presentation is as cheap to fix or as loud in its absence.
 *
 * Streamed rather than decoded. Every other sound here is a one-shot that
 * has to be ready the instant something happens, so it is fetched up front
 * and decoded into memory; a piece of music is minutes long, is wanted
 * within a second rather than within a frame, and would be eighteen
 * megabytes of decoded audio sitting in the heap for the whole session. An
 * ordinary audio element streams it, loops it, and costs nothing until it
 * is asked for.
 *
 * Which also means the music does NOT hold up the boot: the title screen
 * comes up first and the music arrives underneath it.
 */

/** How long a change of scene takes, in seconds. */
const FADE = 1.1;

/**
 * How far the music stands down under gunfire, how fast it gets there, and
 * how long it takes to come back.
 *
 * Half is enough to hear a shot through, and comes back before anybody has
 * noticed the music moving. The attack is short because a dip that arrives after the
 * bang has opened a hole for nothing; the recovery is long enough that
 * sustained fire holds the music down smoothly rather than pumping it.
 */
const DUCK_DEPTH = 0.5;
const DUCK_ATTACK = 0.05;
const DUCK_RECOVER = 0.55;

/**
 * What plays where. Everything is CC0 — see LICENSES.md.
 *
 * A value may be a LIST, in which case the caller says which one it wants.
 * That exists for exactly one reason: a solo run walks seven arenas and
 * takes far longer than one 2.5-minute track, so a single fight song meant
 * the place the music is heard longest was the place it repeated soonest.
 */
export const TRACKS = {
  /** Loud and dark: the front page has to have some weight to it. */
  title: 'title.mp3',
  /** Three minutes and calm — this is the one you hear for an hour. */
  garage: 'garage.mp3',
  /**
   * The three brightest and busiest, in the order they were measured:
   * Doomed (bright 2824), Warped (1743), Great mission (1071).
   * And three by somebody else, made to go round: one for every place there
   * is a floor in. They go by ARENA_ORDER, so canyon, flats and the moon.
   */
  fight: ['fight.mp3', 'fight2.mp3', 'fight3.mp3', 'fight4.mp3', 'fight5.mp3', 'fight6.mp3'],
  /** The last wave of the last place. */
  last: 'last.mp3',
  /** Barely there. Space is supposed to be empty. */
  space: 'space.ogg',
};

/** The ones that were mastered hotter than what they take turns with. */
const TRIM = { 'fight.mp3': 0.55, 'fight4.mp3': 0.9, 'fight5.mp3': 0.8, 'fight6.mp3': 0.8, 'last.mp3': 0.95 };

/** How many pieces are on offer for one name. */
export function trackCount(name) {
  const v = TRACKS[name];
  return Array.isArray(v) ? v.length : (v ? 1 : 0);
}

export class Music {
  constructor({ volume = 0.34 } = {}) {
    /** name -> HTMLAudioElement, made the first time each is asked for. */
    this.tracks = new Map();
    this.current = null;
    this.want = null;
    /** The file behind `want`, since one name can mean several. */
    this.wantFile = null;
    this.volume = volume;
    this.muted = false;
    /** 0..1, decaying: how far out of the way the music currently is. */
    this.ducked = 0;
    this.available = typeof Audio !== 'undefined';
    /** Nobody is looking at the page. */
    this.away = false;
    /** el -> what turns it up and down, where the element will not be told. */
    this.faders = new Map();
    this.ctx = null;
  }

  /**
   * Take the music through the same graph the guns are in — on a phone that
   * needs it, and nowhere else.
   *
   * An iPhone's audio element is as loud as the phone is: `volume` reads one
   * whatever is written to it. So the slider did nothing there, nor the dip
   * under gunfire, nor the fade between two pieces, and the music sat at full
   * over everything the game had to say.
   */
  through(ctx) {
    if (this.ctx || !ctx?.createMediaElementSource || !this.available) return this;
    const probe = new Audio();
    probe.volume = 0.5;
    if (probe.volume === 0.5) return this;
    this.ctx = ctx;
    for (const [, el] of this.tracks) if (el) this._fader(el);
    return this;
  }

  _fader(el) {
    const node = this.ctx.createGain();
    node.gain.value = 0;
    this.ctx.createMediaElementSource(el).connect(node);
    node.connect(this.ctx.destination);
    this.faders.set(el, { node, level: 0 });
  }

  _levelOf(el) { return this.faders.get(el)?.level ?? el.volume; }

  _setLevel(el, v) {
    const f = this.faders.get(el);
    if (!f) { el.volume = v; return; }
    f.level = v;
    f.node.gain.value = v;
  }

  /**
   * One playable piece.
   *
   * Keyed by FILE rather than by name, so the three fight tracks are three
   * elements and switching between them is the same cross-fade as switching
   * screens — not a src swap on one element, which restarts and clicks.
   */
  _element(file) {
    let el = this.tracks.get(file);
    if (el) return el;
    if (!file || !this.available) return null;
    el = new Audio();
    el.src = kitURL(`music/${file}`);
    el.loop = true;
    el.preload = 'none';
    el.volume = 0;
    // A missing file is an ordinary outcome: the whole kit is optional and
    // the game is built to run without any of it.
    el.addEventListener('error', () => this.tracks.set(file, null));
    this.tracks.set(file, el);
    if (this.ctx) this._fader(el);
    return el;
  }

  /**
   * Which file a name means this time.
   *
   * `pick` is whatever the caller has that varies and is not random — the
   * stage number, the round — so the same fight always sounds the same and
   * a run does not repeat until it has been through all of them.
   */
  fileFor(name, pick = 0) {
    const v = TRACKS[name];
    if (!v) return null;
    if (!Array.isArray(v)) return v;
    const i = Number.isFinite(pick) ? Math.abs(Math.floor(pick)) : 0;
    return v[i % v.length];
  }

  /**
   * Ask for a piece. Nothing happens if it is already the one playing.
   *
   * `null` fades everything out, which is what a pause wants — a pause that
   * cuts the music dead reads as the game having crashed.
   */
  play(name, pick = 0) {
    const file = name ? this.fileFor(name, pick) : null;
    if (this.want === name && this.wantFile === file) return this;
    this.want = name;
    this.wantFile = file;
    if (!this.available) return this;
    const el = file ? this._element(file) : null;
    if (name && !el) return this;
    // Asked for while nobody is there, it waits for them.
    if (el && !this.away) {
      el.play().catch(() => {
        // Before the first click a browser will refuse. The next call after
        // the player has touched anything succeeds, and everything here is
        // driven by them touching something.
      });
    }
    this.current = el ?? null;
    return this;
  }

  /**
   * Move every track toward where it should be.
   *
   * Called on the real clock rather than the fight's: music does not belong
   * to the simulation, and a fight that stalls waiting for somebody else's
   * input should not make the soundtrack stall with it.
   */
  update(dt) {
    if (!this.available) return this;
    // The dip recovers on the real clock too, and quickly: this is meant to
    // open a hole for a gunshot, not to fade the music out and back.
    if (this.ducked > 0) this.ducked = Math.max(0, this.ducked - dt / DUCK_RECOVER);
    const step = dt / FADE;
    const level = this.volume * (1 - this.ducked * DUCK_DEPTH);
    for (const [file, el] of this.tracks) {
      if (!el) continue;
      const playing = el === this.current && !this.muted;
      const target = playing ? level * (TRIM[file] ?? 1) : 0;
      const v = this._levelOf(el);
      /*
       * Ducking is quick; changing scene is not.
       *
       * A dip has to arrive with the shot that asked for it, so going down
       * into one takes a twentieth of a second. Everything else keeps the
       * long cross-fade — including a track on its way OUT, which is a
       * change of scene and reads as a mistake if it snaps off.
       */
      const ducking = playing && target < v;
      const rate = ducking ? Math.max(step, dt / DUCK_ATTACK) : step;
      const now = Math.max(0, Math.min(1,
        v + Math.sign(target - v) * Math.min(rate, Math.abs(target - v))));
      this._setLevel(el, now);
      // Only stopped once it is actually silent, so a fade is a fade.
      if (now <= 0.001 && el !== this.current && !el.paused) el.pause();
    }
    return this;
  }

  /**
   * Get out of the way of something loud.
   *
   * The music is a mastered recording and the weapons are built out of
   * oscillators, so the music wins every time they overlap — which is why
   * a shot could be at a sensible level on its own and still be inaudible
   * in a fight. Raising the guns alone only makes both loud. Standing the
   * music down for a fifth of a second is what actually makes room.
   *
   * @param {number} amount 0..1 — how much of the full dip this is worth.
   *   A gatling round asks for a little, a sniper round for all of it.
   */
  duck(amount = 1) {
    this.ducked = Math.max(this.ducked, Math.max(0, Math.min(1, amount)));
    return this;
  }

  /**
   * Stop with the page and start again with it.
   *
   * An audio element plays on behind a locked phone, which is what it is for,
   * and is the last thing anybody wants of a game they put away. Stopped dead
   * rather than faded: a page in the background is given no frames to fade in.
   */
  setAway(on) {
    if (this.away === !!on) return this;
    this.away = !!on;
    if (this.away) for (const [, el] of this.tracks) el?.pause();
    else this.wake();
    return this;
  }

  /**
   * Ask again for what should be playing and is not.
   *
   * A phone refuses the first ask, before anything has been touched, and stops
   * the music itself when a call comes in. Neither is told to anybody, so the
   * next touch asks.
   */
  wake() {
    if (!this.away && this.current?.paused) this.current.play()?.catch?.(() => {});
    return this;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    return this;
  }

  setMuted(on) {
    this.muted = !!on;
    return this;
  }

  dispose() {
    for (const [, el] of this.tracks) {
      if (!el) continue;
      el.pause();
      el.src = '';
    }
    this.tracks.clear();
    this.faders.clear();
    this.current = null;
    return this;
  }
}
