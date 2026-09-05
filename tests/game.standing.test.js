import {
  describe, it, expect, beforeEach,
} from 'vitest';
import {
  loadStanding, recordMatch, clearStanding, standingLine, KEEP,
} from '../src/game/Standing.js';

/** A localStorage that lives in a variable. Same shape the other two use. */
function memoryStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

// ============================================================
//  What a match left behind, which until now was nothing.
//
//  A solo run has kept a best score per difficulty since records existed.
//  A versus match kept nothing — and FieldScene had the hook for it the
//  whole time, `onMatchOver`, called with the final status, with nothing
//  anywhere assigned to it. The event was being raised into an empty room.
// ============================================================

beforeEach(() => { globalThis.localStorage = memoryStore(); });

describe('the versus record', () => {
  it('starts empty rather than absent', () => {
    const st = loadStanding();
    expect(st.played).toBe(0);
    expect(st.won).toBe(0);
    expect(st.recent).toEqual([]);
  });

  it('counts what was played and what was won', () => {
    recordMatch({ won: true, score: [3, 1], seat: 0 });
    recordMatch({ won: false, score: [0, 3], seat: 0 });
    recordMatch({ won: true, score: [3, 2], seat: 1 });
    const st = loadStanding();
    expect(st.played).toBe(3);
    expect(st.won).toBe(2);
  });

  it('keeps the recent ones newest first', () => {
    recordMatch({ won: true, arena: 'proving' });
    recordMatch({ won: false, arena: 'orbit' });
    expect(loadStanding().recent.map((r) => r.arena)).toEqual(['orbit', 'proving']);
  });

  it('does not remember for ever', () => {
    for (let i = 0; i < KEEP + 6; i++) recordMatch({ won: i % 2 === 0 });
    const st = loadStanding();
    expect(st.recent).toHaveLength(KEEP);
    // The tally is not capped, only the list: how many you have won is a
    // different question from what happened lately.
    expect(st.played).toBe(KEEP + 6);
  });

  it('can be wiped, because a record nobody can clear is one nobody trusts', () => {
    recordMatch({ won: true });
    expect(loadStanding().played).toBe(1);
    clearStanding();
    expect(loadStanding().played).toBe(0);
  });

  describe('the one line it comes down to', () => {
    it('is won and lost while there are too few to average', () => {
      recordMatch({ won: true });
      // "100%" after one win says less than "1 - 0" does.
      expect(standingLine()).toBe('1 - 0');
    });

    it('adds the percentage once it means something', () => {
      for (let i = 0; i < 8; i++) recordMatch({ won: i < 6 });
      expect(standingLine()).toBe('6 - 2  (75%)');
    });
  });

  describe('reading a file that is not what it should be', () => {
    it('survives nonsense on disk', () => {
      localStorage.setItem('blostom.versus.record.v1', '{not json');
      expect(loadStanding().played).toBe(0);
    });

    it('and survives the right shape with the wrong contents', () => {
      localStorage.setItem('blostom.versus.record.v1', JSON.stringify({
        played: 'lots', won: null, recent: 'nope',
      }));
      const st = loadStanding();
      expect(st.played).toBe(0);
      expect(st.won).toBe(0);
      expect(st.recent).toEqual([]);
    });

    it('and a store that throws on every touch', () => {
      globalThis.localStorage = {
        getItem() { throw new Error('private mode'); },
        setItem() { throw new Error('private mode'); },
        removeItem() { throw new Error('private mode'); },
      };
      expect(() => loadStanding()).not.toThrow();
      // The match happened either way; it just is not remembered, which is
      // the state the whole mode used to be in permanently.
      expect(() => recordMatch({ won: true })).not.toThrow();
    });
  });
});
