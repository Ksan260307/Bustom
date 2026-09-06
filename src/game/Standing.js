import { KEYS } from '../core/Store.js';
// ============================================================
//  What happened in the fights you have had.
//
//  A solo run has kept a best score per difficulty since records existed.
//  A versus match kept nothing: you won or you lost and the game had no
//  opinion about it afterwards, which makes the mode that is supposed to be
//  the point of playing with somebody else the one mode with no memory.
//
//  `FieldScene` even had the hook for it — `onMatchOver`, called with the
//  final status — and nothing anywhere assigned it. The event was being
//  raised into an empty room.
//
//  Two things are kept, and they are different questions:
//
//    the TALLY   how many matches, how many won. One line, and the only
//                thing anybody asks about a versus record
//    the LAST    a short list of recent matches, so "who did I play and
//                how did it go" has an answer that is not a memory
//
//  Neither is a leaderboard and neither is sent anywhere. This is a file on
//  one machine describing what that machine did.
// ============================================================

const STORE = KEYS.standing;

/** How many recent matches are remembered. Enough to see a run of form. */
export const KEEP = 20;

const EMPTY = { played: 0, won: 0, recent: [] };

/** Everything that has been recorded, or an empty record. */
export function loadStanding() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return { ...EMPTY, recent: [] };
    const v = JSON.parse(raw);
    // Read defensively, the way Settings does: a value off a disk is an
    // input, and one bad field must not take the screen down with it.
    return {
      played: Number.isFinite(v?.played) ? Math.max(0, Math.floor(v.played)) : 0,
      won: Number.isFinite(v?.won) ? Math.max(0, Math.floor(v.won)) : 0,
      recent: Array.isArray(v?.recent) ? v.recent.slice(0, KEEP) : [],
    };
  } catch {
    return { ...EMPTY, recent: [] };
  }
}

/**
 * Write down how a match went.
 *
 * @param {object} p
 * @param {boolean} p.won        did the local seat take it
 * @param {number[]} p.score     rounds won, per seat
 * @param {number} p.seat        which seat was ours
 * @param {string[]} [p.names]   who was in it
 * @param {string} [p.arena]     where
 * @param {number} [p.at]        when, in epoch milliseconds
 * @returns {object} the standing after it
 */
export function recordMatch({ won, score = [], seat = 0, names = [], arena = '', at = null }) {
  const now = loadStanding();
  const entry = {
    at: at ?? Date.now(),
    won: !!won,
    seat,
    score: score.map((n) => (Number.isFinite(n) ? n : 0)),
    names: names.filter((n) => typeof n === 'string').slice(0, 4),
    arena,
  };
  const next = {
    played: now.played + 1,
    won: now.won + (won ? 1 : 0),
    recent: [entry, ...now.recent].slice(0, KEEP),
  };
  try {
    localStorage.setItem(STORE, JSON.stringify(next));
  } catch {
    // Out of room, or private mode. The match happened either way; it just
    // is not remembered, which is the state the whole mode used to be in.
  }
  return next;
}

/** Wipe it. Offered because a record nobody can clear is a record nobody trusts. */
export function clearStanding() {
  try { localStorage.removeItem(STORE); } catch { /* nothing to do */ }
  return { ...EMPTY, recent: [] };
}

/**
 * Won-lost, as one line.
 *
 * Percentage only once there are enough matches for one to mean anything:
 * "100%" after a single win is a number that says less than "1-0" does.
 */
export function standingLine(st = loadStanding()) {
  const lost = Math.max(0, st.played - st.won);
  if (st.played < 5) return `${st.won} - ${lost}`;
  return `${st.won} - ${lost}  (${Math.round((st.won / st.played) * 100)}%)`;
}
