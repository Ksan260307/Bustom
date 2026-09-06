import {
  describe, it, expect, beforeEach,
} from 'vitest';
import fs from 'node:fs';
import {
  KEYS, readRaw, readFirst, writeRaw, removeRaw, replayBodyKey,
  readJSON, writeJSON, readArray, readChoice, readFlag, writeFlag,
} from '../src/core/Store.js';

// ============================================================
//  The disk.
//
//  main.js had nineteen `try { localStorage… } catch {}` blocks in it, all
//  slightly different, in the largest file in the project — which is also
//  the file that holds the renderer, the undo history, the mode machine,
//  the netplay handshake and the music. That is the shape finding 41 was
//  about: five thousand lines of change could not be split into more than
//  two commits, because every job in the game runs through one file.
//
//  This is the piece that comes away cleanly, so this is the piece that
//  came away. Every read below is a read of something a disk might hold
//  rather than something we wrote.
// ============================================================

/** A localStorage that lives in a variable. */
function memoryStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

/** One that refuses to be touched at all, the way a private window does. */
function hostileStore() {
  const no = () => { throw new Error('access denied'); };
  return { getItem: no, setItem: no, removeItem: no };
}

beforeEach(() => { globalThis.localStorage = memoryStore(); });

describe('the keys', () => {
  it('are all named in one place', () => {
    // "What does this game leave on a machine" had no answer short of
    // grepping five files.
    expect(Object.keys(KEYS).length).toBeGreaterThan(6);
    for (const [name, key] of Object.entries(KEYS)) {
      expect(typeof key, name).toBe('string');
      expect(key.startsWith('blostom.') || key.startsWith('brostom.'), name).toBe(true);
    }
  });

  it('and none of them collide', () => {
    const all = Object.values(KEYS);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('reading and writing', () => {
  it('round-trips a string', () => {
    expect(writeRaw('k', 'v')).toBe(true);
    expect(readRaw('k')).toBe('v');
  });

  it('answers null for something that was never written', () => {
    expect(readRaw('nothing')).toBe(null);
  });

  it('removes', () => {
    writeRaw('k', 'v');
    removeRaw('k');
    expect(readRaw('k')).toBe(null);
  });

  it('takes the first key that has anything under it', () => {
    // A save written before the rename is still somebody's machine, and
    // losing it to a changed string would be invisible and permanent.
    writeRaw(KEYS.saveWas, 'the old one');
    expect(readFirst(KEYS.save, KEYS.saveWas)).toBe('the old one');
    writeRaw(KEYS.save, 'the new one');
    expect(readFirst(KEYS.save, KEYS.saveWas)).toBe('the new one');
  });
});

describe('reading what a disk might actually hold', () => {
  it('falls back on nonsense rather than throwing', () => {
    writeRaw('j', '{not json at all');
    expect(readJSON('j', 'fallback')).toBe('fallback');
  });

  it('falls back on the right JSON of the wrong shape', () => {
    writeRaw('j', '"a string"');
    expect(readJSON('j', [], Array.isArray)).toEqual([]);
    writeJSON('j', { a: 1 });
    expect(readJSON('j', [], Array.isArray)).toEqual([]);
  });

  it('and hands back what it was given when the shape is right', () => {
    writeJSON('j', [1, 2, 3]);
    expect(readJSON('j', [], Array.isArray)).toEqual([1, 2, 3]);
  });

  it('readArray is that, for the shape half the game wants', () => {
    expect(readArray('missing')).toEqual([]);
    writeRaw('j', '"nope"');
    expect(readArray('j')).toEqual([]);
    writeJSON('j', [{ id: 'a' }]);
    expect(readArray('j')).toEqual([{ id: 'a' }]);
  });

  it('a remembered choice is checked against what is on offer', () => {
    // A name that was valid in an older build must not put this one
    // somewhere it cannot build.
    writeRaw('a', 'atlantis');
    expect(readChoice('a', ['proving', 'orbit'], 'proving')).toBe('proving');
    writeRaw('a', 'orbit');
    expect(readChoice('a', ['proving', 'orbit'], 'proving')).toBe('orbit');
    expect(readChoice('never-written', ['proving'], 'proving')).toBe('proving');
  });

  it('a remembered switch reads false when it was never set', () => {
    expect(readFlag('f')).toBe(false);
    writeFlag('f', true);
    expect(readFlag('f')).toBe(true);
    writeFlag('f', false);
    expect(readFlag('f')).toBe(false);
  });
});

describe('a store that will not be touched', () => {
  beforeEach(() => { globalThis.localStorage = hostileStore(); });

  it('reads answer with the fallback instead of throwing', () => {
    // A private window throws on the ACCESS, not on the value — so even
    // asking whether something is there has to be guarded.
    expect(() => readRaw('k')).not.toThrow();
    expect(readRaw('k')).toBe(null);
    expect(readJSON('k', 'fallback')).toBe('fallback');
    expect(readArray('k')).toEqual([]);
    expect(readFlag('k')).toBe(false);
    expect(readChoice('k', ['a'], 'a')).toBe('a');
    expect(readFirst('a', 'b')).toBe(null);
  });

  it('writes say they failed, rather than unwinding the caller', () => {
    // Every caller has something better to do than unwind: say "could not
    // save", keep the document in memory, and let the player decide.
    expect(writeRaw('k', 'v')).toBe(false);
    expect(writeJSON('k', { a: 1 })).toBe(false);
    expect(writeFlag('k', true)).toBe(false);
    expect(removeRaw('k')).toBe(false);
  });
});

describe('a store with no localStorage at all', () => {
  beforeEach(() => { delete globalThis.localStorage; });

  it('is survivable', () => {
    expect(readRaw('k')).toBe(null);
    expect(writeRaw('k', 'v')).toBe(false);
  });
});

// ============================================================
//  One place, all of them.
//
//  This module was written to be the single list of what the game keeps in
//  storage, and it held eight keys while eleven more were a `const` at the
//  top of whichever module happened to want one. One of those eleven was a
//  SECOND copy of a key already in the list — the part library — free to
//  drift from it without anything noticing.
//
//  A list that is only most of the keys is worse than no list, because it
//  is the place somebody will look and believe.
// ============================================================

describe('every key the game stores under', () => {
  const SRC = new URL('../src/', import.meta.url);

  /** Every .js file under src, as text. */
  function sources() {
    const out = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const at = new URL(`${e.name}${e.isDirectory() ? '/' : ''}`, dir);
        if (e.isDirectory()) walk(at);
        else if (e.name.endsWith('.js')) out.push([e.name, fs.readFileSync(at, 'utf8')]);
      }
    };
    walk(SRC);
    return out;
  }

  it('is written down here and nowhere else', () => {
    const stray = [];
    for (const [name, text] of sources()) {
      if (name === 'Store.js') continue;
      for (const m of text.matchAll(/'(blostom\.[a-z][\w.]*)'/g)) {
        // The document format tag is not a storage key; it is stamped inside
        // the file rather than used to find one.
        if (m[1] === 'blostom.assembly') continue;
        stray.push(`${name}: ${m[1]}`);
      }
    }
    expect(stray.join(' | '), 'storage keys written outside Store.js').toBe('');
  });

  it('has no two names for the same key', () => {
    const seen = new Map();
    for (const [name, value] of Object.entries(KEYS)) {
      // `saveWas` is the pre-rename spelling and is deliberately different.
      expect(seen.has(value), `${name} and ${seen.get(value)} are the same key`).toBe(false);
      seen.set(value, name);
    }
  });

  it('keeps a recording body beside its index rather than somewhere else', () => {
    // The list and the bodies have to agree on a shape, or deleting a
    // recording leaves its body behind for ever.
    expect(replayBodyKey('abc')).toBe(`${KEYS.replays}.abc`);
    expect(replayBodyKey('abc')).not.toBe(KEYS.replays);
  });
});
