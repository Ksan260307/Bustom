// ============================================================
//  Where things are kept between one session and the next.
//
//  ---- why this is its own file
//
//  main.js is two thousand three hundred lines and holds nine unrelated
//  jobs at once: the renderer, the editor's undo history, the mode
//  machine, the key bindings, the netplay handshake, the music, the solo
//  run, the interface wiring — and this, the persistence. The cost of that
//  turned up in an unexpected place: a five-thousand-line change could not
//  be split into more than TWO commits, because every one of those jobs
//  runs through the same file and nothing could be separated from anything
//  else.
//
//  This is the piece that comes away cleanly. Every localStorage key the
//  game has, every read that has to survive a disk holding something other
//  than what was written, and every write that has to survive a full disk
//  or a private window — in one place, with tests, instead of nineteen
//  `try { localStorage… } catch {}` blocks spread through the largest file
//  in the project.
//
//  What stays in main.js is the DECISIONS: when to write a draft, whether
//  a slot is worth keeping, what to do when a read comes back empty. Those
//  are the application's business. Which string the bytes live under is
//  not.
//
//  ---- the rule every read here follows
//
//  A value off a disk is an INPUT. It was written by an older build, or by
//  a different build, or by a browser that stopped halfway, or by nobody
//  at all — so every read states what it expects and returns a usable
//  answer when it does not get it. Never a throw, and never a half-read
//  object handed on to a caller who assumed it was whole. This is the same
//  rule Settings.js follows for the same reason.
// ============================================================

/**
 * Every key the game writes, in one list.
 *
 * They were spread across main.js, Title.js, Replay.js, Settings.js and
 * KeyConfig.js, which meant that "what does this game leave on a machine"
 * had no answer short of grepping. Named here whether or not this file is
 * the one that touches them, because the list is the point.
 */
export const KEYS = {
  /** The machine on the bench, as last deliberately saved. */
  save: 'blostom.assembly.v1',
  /** What that was called before the rename. Read as a fallback, never written. */
  saveWas: 'brostom.assembly.v1',
  /** The safety net: written constantly, offered back only when it is newer. */
  draft: 'blostom.draft.v1',
  /** Named saves, so more than one machine can be kept. */
  slots: 'blostom.slots.v1',
  /** Where the player last chose to fight. */
  arena: 'blostom.arena.v1',
  /** Whether the guns were cold in the free field. */
  fire: 'blostom.enemyfire.v1',
  /** Which setting a run is fought at. */
  difficulty: 'blostom.difficulty.v1',
  /** The part library. */
  parts: 'blostom.parts.v1',
  /*
   * The rest of them.
   *
   * This list was written to be the one place every storage key lives, and
   * it held eight of the nineteen. The other eleven were a `const` at the
   * top of whichever module happened to need one — including a second copy
   * of `parts` above, in PartLibrary, free to drift away from this one
   * without anything noticing.
   */
  /** Recordings: the index, and one body per id underneath it. */
  replays: 'blostom.replays.v1',
  /** The versus record — won, lost, and against whom. */
  standing: 'blostom.versus.record.v1',
  /** Only the key bindings the player changed. */
  keys: 'blostom.keys.v1',
  /** Everything on the options screen. */
  settings: 'blostom.settings.v1',
  /** Which language, when it is not the system one. */
  locale: 'blostom.locale.v1',
  /** Panel sizes the player has dragged. */
  panelSize: 'blostom.ui.size.v1',
  /** The last few plates picked out of the catalogue. */
  recentPlates: 'blostom.recent.v1',
  /** Whether the workbench welcome has been shown. */
  seenWelcome: 'blostom.seen.v1',
  /** Best solo run, and the per-difficulty table that replaced it. */
  soloBest: 'blostom.solo.best.v1',
  soloBests: 'blostom.solo.bests.v1',
  /**
   * Where to find other people.
   *
   * The one key with no version on it. Left exactly as it is on purpose:
   * renaming it to match the others would read as "no matchmaker set" to
   * everybody who has already set one, and an address somebody typed in
   * once is not worth losing for a tidier name.
   */
  matchmaker: 'blostom.matchmaker',
};

/** One recording's body, which is stored beside the index rather than in it. */
export const replayBodyKey = (id) => `${KEYS.replays}.${id}`;

/**
 * Read a string, or null.
 *
 * `localStorage` itself throws in a private window — not on the value, on
 * the ACCESS — so even asking whether something is there has to be guarded.
 */
export function readRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Read the first of these keys that has anything under it.
 *
 * For the renamed keys: a save written by the build before the rename is
 * still somebody's machine, and losing it to a string change would be the
 * worst kind of bug — invisible, permanent, and entirely our fault.
 */
export function readFirst(...keys) {
  for (const k of keys) {
    const v = readRaw(k);
    if (v !== null && v !== undefined) return v;
  }
  return null;
}

/**
 * Write a string. False if it did not land.
 *
 * The caller is told rather than thrown at, because every caller has
 * something better to do about it than unwind: say "could not save", keep
 * the document in memory, and let the player decide.
 */
export function writeRaw(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Remove a key. True unless the store itself refused to be touched. */
export function removeRaw(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read JSON, with a fallback for anything that is not what was expected.
 *
 * @param {string} key
 * @param {*} fallback returned for missing, unparseable, or wrong-shaped
 * @param {(v: *) => boolean} [shape] what "right" looks like
 */
export function readJSON(key, fallback = null, shape = null) {
  const raw = readRaw(key);
  if (raw === null) return fallback;
  try {
    const v = JSON.parse(raw);
    if (shape && !shape(v)) return fallback;
    return v;
  } catch {
    return fallback;
  }
}

/** Write JSON. False if it did not land — a full disk, or a private window. */
export function writeJSON(key, value) {
  try {
    return writeRaw(key, JSON.stringify(value));
  } catch {
    // JSON.stringify itself can throw: a cycle, or a BigInt. Not something
    // this codebase produces, and not something worth crashing a save over.
    return false;
  }
}

/** An array, or an empty one. The shape half the reads in the game want. */
export const readArray = (key) => readJSON(key, [], Array.isArray);

/**
 * A remembered choice, checked against what is actually on offer.
 *
 * A saved arena name, a saved difficulty. The value is a string on a disk
 * and the list is in this build, so a name that was valid once and is not
 * any more falls back rather than putting the game somewhere it cannot go.
 */
export function readChoice(key, allowed, fallback) {
  const v = readRaw(key);
  return allowed.includes(v) ? v : fallback;
}

/** A remembered switch. Absent reads as false, which is every caller's default. */
export const readFlag = (key) => readRaw(key) === '1';

/** And back. */
export const writeFlag = (key, on) => writeRaw(key, on ? '1' : '0');
