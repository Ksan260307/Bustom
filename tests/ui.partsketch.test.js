import { describe, it, expect, beforeEach } from 'vitest';
import { Assembly } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';

// ============================================================
//  The picture of a machine, on the screens where one is chosen.
//
//  `PartSketch.js` had no tests. It draws every tile on the sortie screen,
//  every row of the part shelf and every entry in the slot menu — and it is
//  handed DOCUMENTS, including ones that came from somebody else through a
//  share code, so it is one of the few drawing paths that can be given
//  something malformed.
//
//  It needs a canvas, so it gets one: the smallest thing that answers the
//  calls it makes. What is checked is the geometry and the survival, not
//  the pixels.
// ============================================================

/** A canvas that records what was asked of it. */
function fakeCanvas() {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'canvas') return el;
      return (...args) => { calls.push([String(name), args]); };
    },
    set: () => true,
  });
  const el = {
    width: 0,
    height: 0,
    style: {},
    className: '',
    dataset: {},
    calls,
    getContext: () => ctx,
    setAttribute() {},
    addEventListener() {},
  };
  return el;
}

let sketch;

beforeEach(async () => {
  globalThis.document = {
    createElement: (tag) => (tag === 'canvas' ? fakeCanvas() : { style: {}, dataset: {}, append() {}, setAttribute() {} }),
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    documentElement: { style: {}, dataset: {} },
  };
  globalThis.devicePixelRatio = 1;
  ({ machinePortrait: sketch } = await import('../src/ui/PartSketch.js'));
});

const doc = (a) => a.toJSON();

describe('drawing a machine small', () => {
  it('draws every machine on the roster', () => {
    for (const id of ['gnat', 'quill', 'anvil', 'myriapod', 'colossus']) {
      const canvas = sketch(doc(PRESETS[id].build()), 52);
      expect(canvas.width, id).toBeGreaterThan(0);
      expect(canvas.calls.some(([n]) => n === 'fillRect'), `${id} drew something`).toBe(true);
    }
  });

  it('draws something for every part it is given', () => {
    // A picture that silently omits half a machine is worse than no
    // picture: it is a picture of a different machine.
    const small = sketch(doc(PRESETS.mite.build()), 52);
    const big = sketch(doc(PRESETS.leviathan.build()), 52);
    const rects = (c) => c.calls.filter(([n]) => n === 'fillRect').length;
    expect(rects(big)).toBeGreaterThan(rects(small));
  });

  it('is the size it was asked for', () => {
    const canvas = sketch(doc(PRESETS.biped.build()), 52);
    expect(canvas.width).toBe(52);
    expect(canvas.height).toBe(52);
  });

  describe('given something that is not a machine', () => {
    /*
     * This draws documents, and a document can arrive from somebody else
     * through a share code. `Assembly.fromJSON` refuses a malformed one
     * now — but the sketch is handed the JSON directly, before anything
     * has agreed it is a machine, so it is the one drawing path that has
     * to survive nonsense on its own.
     */
    it('survives a document with no parts', () => {
      expect(() => sketch({ parts: [] }, 52)).not.toThrow();
      expect(() => sketch({}, 52)).not.toThrow();
    });

    it('survives parts with no size, mount or colour', () => {
      expect(() => sketch({ parts: [{ id: 'a', kind: 'block' }] }, 52)).not.toThrow();
      expect(() => sketch({
        parts: [{ id: 'a', kind: 'bone' }, { id: 'b', kind: 'equip', parent: 'a' }],
      }, 52)).not.toThrow();
    });

    it('survives a parent that names nothing', () => {
      // The walk up the parent chain is the one place a bad document could
      // send this round for ever.
      expect(() => sketch({
        parts: [{ id: 'a', kind: 'block', parent: 'ghost', size: [1, 1, 1], mount: { pos: [0, 0, 0] } }],
      }, 52)).not.toThrow();
    });

    it('survives a part that is its own parent', () => {
      expect(() => sketch({
        parts: [{ id: 'a', kind: 'block', parent: 'a', size: [1, 1, 1], mount: { pos: [1, 1, 1] } }],
      }, 52)).not.toThrow();
    });
  });

  it('draws a part document as well as a machine', () => {
    const part = Assembly.createPart('SHOULDER');
    part.addBlockOnFace(part.rootId, 2, 5, { size: [0.5, 0.5, 0.5] });
    expect(() => sketch(doc(part), 40)).not.toThrow();
  });
});
