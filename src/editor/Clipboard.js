// ============================================================
//  Copying parts, and putting them back.
//
//  ---- why this is not in EditorScene.js
//
//  That file is 4,866 lines and 192 methods, and it names its own twelve
//  responsibilities in its own section banners: setup, assembly, selection,
//  clipboard, connections, gizmo drag, editing ops, pointer, placement,
//  sculpting, click, frame. It is the largest file in the project and
//  nothing tests it directly — every check it gets comes through the smoke
//  run, in a real Electron window, driving a real pointer.
//
//  This is the section with the cleanest edge. Copying a part is arithmetic
//  and bookkeeping: what was selected, where it hung, how far to move the
//  copy so it is not hiding inside its original. None of that needs a
//  scene, a renderer or a pointer, and once it is out here it can be
//  checked in a millisecond instead of a minute.
//
//  It is one section of twelve. The other eleven are still in there, and
//  moving them is not a thing to do in one pass on a file this size with
//  no tests under it — that is the order to do it in, not an excuse.
// ============================================================
import { Assembly } from '../core/Assembly.js';
import { SIZE_STEP } from '../core/constants.js';

/**
 * What a copied part carries with it.
 *
 * A standalone document, plus the three facts the document does not know:
 * what it hung off, how it was mounted there, and how big it is. The size
 * is only used to work out how far to nudge the copy.
 *
 * @typedef {{json: object, parent: string|null, size: number[]|number|null,
 *   mount: object|null}} Clipping
 */

/**
 * Copy these parts out of an assembly.
 *
 * Each becomes a standalone document, so a paste is a graft — the same
 * code path the part library uses, rather than a second way of doing it.
 *
 * @param {Assembly} assembly
 * @param {string[]} ids the topmost selected parts
 * @returns {Clipping[]}
 */
export function copyParts(assembly, ids) {
  const out = [];
  for (const id of ids ?? []) {
    const part = assembly.get(id);
    const doc = assembly.extract(id);
    if (!part || !doc) continue;
    out.push({
      json: doc.toJSON(),
      parent: part.parent,
      // A block's size is three numbers; a plate's is one. Spreading the
      // one throws, and copying a plate is a perfectly ordinary thing to do.
      size: Array.isArray(part.size) ? [...part.size] : (part.size ?? null),
      mount: part.mount
        ? { ...part.mount, pos: [...part.mount.pos], rot: [...part.mount.rot] }
        : null,
    });
  }
  return out;
}

/**
 * How far to move a copy so it is not hiding inside its original.
 *
 * Clear of the original rather than a fixed quarter of a metre: a copy of a
 * two-metre block landed all but exactly on top of the block it came from,
 * and a paste you cannot see is a paste you press again.
 *
 * @param {number[]|number|null} size
 * @returns {number} metres
 */
export function nudgeFor(size) {
  const span = Array.isArray(size)
    ? ((size[0] ?? 1) + (size[2] ?? 1)) / 2
    : (size ?? 1);
  return Math.max(SIZE_STEP, span * 0.7);
}

/**
 * Where a clipping lands, given where it came from.
 *
 * Diagonally out on the two horizontal axes, so a copy sits beside its
 * original rather than above or below it — up is where a machine is built,
 * and a copy that appears overhead reads as a new limb.
 *
 * @param {Clipping} entry
 * @param {number|null} offset override, in metres
 */
export function mountFor(entry, offset = null) {
  const base = entry.mount ?? { pos: [0, 0, 0], rot: [0, 0, 0, 1] };
  const step = offset ?? nudgeFor(entry.size);
  return {
    ...base,
    pos: [base.pos[0] + step, base.pos[1], base.pos[2] + step],
    rot: [...base.rot],
  };
}

/**
 * Graft clippings back into an assembly.
 *
 * @param {Assembly} assembly
 * @param {Clipping[]} entries
 * @param {object} opts
 * @param {string} opts.fallback where to hang anything whose parent is gone
 * @param {number|null} [opts.offset]
 * @returns {string[]} the ids of the pasted roots
 */
export function pasteParts(assembly, entries, { fallback, offset = null } = {}) {
  if (!entries?.length) return [];
  const made = [];
  for (const entry of entries) {
    // The part it hung off may have been deleted since it was copied.
    const parent = assembly.get(entry.parent) ? entry.parent : fallback;
    const doc = Assembly.fromJSON(JSON.parse(JSON.stringify(entry.json)));
    const root = assembly.graft(doc, parent, mountFor(entry, offset));
    if (root) made.push(root.id ?? root);
  }
  return made;
}
