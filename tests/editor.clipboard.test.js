import { describe, it, expect, beforeEach } from 'vitest';
import { copyParts, pasteParts, nudgeFor, mountFor } from '../src/editor/Clipboard.js';
import { _resetIds } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { SIZE_STEP } from '../src/core/constants.js';

// ============================================================
//  The first direct test of anything from EditorScene.js.
//
//  That file is 4,834 lines and 192 methods across twelve responsibilities
//  it names itself, and until now every check it got came through the smoke
//  run: a real Electron window, a real pointer, about a minute.
//
//  The clipboard is the section with the cleanest edge — copying a part is
//  arithmetic and bookkeeping, and needs no scene at all.
// ============================================================

let a;
beforeEach(() => {
  _resetIds(0);
  a = PRESETS.biped.build();
});

/** The first block that is not the core. */
const someBlock = (asm) => [...asm.parts.values()].find((p) => p.kind === 'block' && p.parent);

describe('copying', () => {
  it('takes a standalone document, and where it hung', () => {
    const part = someBlock(a);
    const [clip] = copyParts(a, [part.id]);
    expect(clip.json.parts.length).toBeGreaterThan(0);
    expect(clip.parent).toBe(part.parent);
    expect(clip.mount.pos).toEqual(part.mount.pos);
  });

  it('copies the mount rather than sharing it', () => {
    // A clipping that aliases the part it came from is a clipping that
    // changes when you move the original.
    const part = someBlock(a);
    const [clip] = copyParts(a, [part.id]);
    clip.mount.pos[0] = 999;
    expect(part.mount.pos[0]).not.toBe(999);
  });

  it('handles a plate, whose size is one number and not three', () => {
    // Spreading the one throws, and copying a plate is an ordinary thing
    // to do. This is why `size` is carried rather than assumed.
    const plate = [...a.parts.values()].find((p) => p.kind === 'equip');
    expect(plate).toBeTruthy();
    const [clip] = copyParts(a, [plate.id]);
    expect(typeof clip.size).toBe('number');
  });

  it('skips an id that names nothing', () => {
    expect(copyParts(a, ['nope'])).toEqual([]);
    expect(copyParts(a, [])).toEqual([]);
    expect(copyParts(a, null)).toEqual([]);
  });
});

describe('how far a copy moves', () => {
  it('clears the thing it came from', () => {
    /*
     * It was a fixed quarter of a metre, so a copy of a two-metre block
     * landed all but exactly on top of the block it came from — and a
     * paste you cannot see is a paste you press again.
     */
    expect(nudgeFor([2, 2, 2])).toBeGreaterThan(1);
    expect(nudgeFor([8, 1, 8])).toBeGreaterThan(nudgeFor([2, 1, 2]));
  });

  it('never moves less than one step of the grid', () => {
    // A tiny part still has to end up somewhere you can click.
    expect(nudgeFor([0.25, 0.25, 0.25])).toBeGreaterThanOrEqual(SIZE_STEP);
    expect(nudgeFor(null)).toBeGreaterThanOrEqual(SIZE_STEP);
    expect(nudgeFor(0.3)).toBeGreaterThanOrEqual(SIZE_STEP);
  });

  it('goes sideways, not up', () => {
    // Up is where a machine is built; a copy that appears overhead reads
    // as a new limb rather than as a copy.
    const mount = mountFor({ mount: { pos: [1, 2, 3], rot: [0, 0, 0, 1] }, size: [1, 1, 1] });
    expect(mount.pos[1], 'the same height').toBe(2);
    expect(mount.pos[0]).toBeGreaterThan(1);
    expect(mount.pos[2]).toBeGreaterThan(3);
  });

  it('takes an offset when it is given one', () => {
    const mount = mountFor({ mount: { pos: [0, 0, 0], rot: [0, 0, 0, 1] }, size: [4, 4, 4] }, 0.5);
    expect(mount.pos[0]).toBeCloseTo(0.5, 6);
  });

  it('copes with a clipping that has no mount at all', () => {
    expect(() => mountFor({ size: [1, 1, 1] })).not.toThrow();
  });
});

describe('pasting', () => {
  it('puts the part back, under the same parent', () => {
    const part = someBlock(a);
    const clips = copyParts(a, [part.id]);
    const before = a.parts.size;
    const made = pasteParts(a, clips, { fallback: a.rootId });
    expect(made).toHaveLength(1);
    expect(a.parts.size).toBeGreaterThan(before);
    expect(a.get(made[0]).parent).toBe(part.parent);
  });

  it('does not land on top of what it came from', () => {
    const part = someBlock(a);
    const made = pasteParts(a, copyParts(a, [part.id]), { fallback: a.rootId });
    const copy = a.get(made[0]);
    expect(copy.mount.pos).not.toEqual(part.mount.pos);
  });

  it('falls back when the parent has been deleted since', () => {
    // Copy, delete the branch it hung off, then paste. It has to land
    // somewhere rather than throw or vanish.
    const part = someBlock(a);
    const clips = copyParts(a, [part.id]);
    a.remove(part.parent);
    const made = pasteParts(a, clips, { fallback: a.rootId });
    expect(made).toHaveLength(1);
    expect(a.get(made[0]).parent).toBe(a.rootId);
  });

  it('pastes nothing for nothing', () => {
    expect(pasteParts(a, [], { fallback: a.rootId })).toEqual([]);
    expect(pasteParts(a, null, { fallback: a.rootId })).toEqual([]);
  });

  it('a clipping can be pasted more than once', () => {
    // The clipboard is not consumed by using it, and the second paste is
    // a separate part rather than the same one moved.
    const clips = copyParts(a, [someBlock(a).id]);
    const first = pasteParts(a, clips, { fallback: a.rootId });
    const second = pasteParts(a, clips, { fallback: a.rootId });
    expect(first[0]).not.toBe(second[0]);
    expect(a.get(first[0])).toBeTruthy();
    expect(a.get(second[0])).toBeTruthy();
  });

  it('survives a round trip through JSON, the way a real clipboard does', () => {
    const clips = JSON.parse(JSON.stringify(copyParts(a, [someBlock(a).id])));
    expect(() => pasteParts(a, clips, { fallback: a.rootId })).not.toThrow();
  });

  it('and a document too big to be legal is refused', () => {
    // `Assembly.fromJSON` validates now, and a paste goes through it. A
    // clipping is normally ours, but it is JSON in memory and this is the
    // one path that rebuilds a document rather than moving parts.
    const clips = copyParts(a, [someBlock(a).id]);
    clips[0].json.parts = 'not a list';
    expect(() => pasteParts(a, clips, { fallback: a.rootId })).toThrow();
  });
});
