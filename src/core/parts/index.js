import { Piece } from './Kit.js';
import { HEADS } from './heads.js';
import { HORNS } from './horns.js';
import { BODY } from './body.js';
import { SHOULDERS } from './shoulders.js';
import { ARMS } from './arms.js';
import { LEGS } from './legs.js';
import { WINGS } from './wings.js';
import { WEAPONS } from './weapons.js';
import { GEAR } from './gear.js';
import { TOYS } from './toys.js';

// ============================================================
//  Two hundred things to put on a machine.
//
//  Drawn by code, as the presets are, and for the same reasons: a colour or a
//  joint that turns out to be wrong is put right once for everybody, and
//  nothing here is ever written into anybody's own shelf. What is on the
//  shelf is what somebody made; what is in here is what came in the box.
//
//  There is nothing in any of them that cannot be built by hand out of the
//  same blocks, joints and plates, and one that has been placed is exactly
//  that: loose parts, with nothing remembering where they came from.
// ============================================================

/** `sit` is how the parts of a group take to the face they are put on: see `lieOf`. */
export const PART_GROUPS = [
  { id: 'head', label: '頭', note: '首ごと。敵のほうを向く', sit: 'square', list: HEADS },
  { id: 'horn', label: '角・耳', note: '頭の上に足すもの', sit: 'flush', list: HORNS },
  { id: 'body', label: '胴', note: '胸・腰・背中の装甲と飾り', sit: 'flush', list: BODY },
  { id: 'shoulder', label: '肩', note: '側面に置くと左右の向きが合う', sit: 'flush', list: SHOULDERS },
  { id: 'arm', label: '腕・手', note: '関節つきの腕と、その先に付ける手', sit: 'square', list: ARMS },
  { id: 'leg', label: '脚・車輪', note: '歩く脚、足先、転がる車輪', sit: 'square', list: LEGS },
  { id: 'wing', label: '翼・尾・布', note: '背中に背負うもの', sit: 'lean', list: WINGS },
  { id: 'weapon', label: '武器', note: '武器プレートつき。いつも前を向く', sit: 'square', list: WEAPONS },
  { id: 'gear', label: '推進・機械', note: '噴射口や機関。多くは装備プレートつき', sit: 'lean', list: GEAR },
  { id: 'toy', label: '遊び', note: '役には立たないが、楽しい', sit: 'lean', list: TOYS },
];

export const PART_LIST = PART_GROUPS.flatMap(({ id, sit, list }) => (
  list.map((p) => ({ sit, ...p, group: id }))));

const BY_ID = new Map(PART_LIST.map((p) => [p.id, p]));
export const partOf = (id) => BY_ID.get(id) ?? null;

const made = new Map();

/** The document behind one of them. The same one every time: copy it, do not change it. */
export function buildPart(id) {
  if (!made.has(id)) {
    const p = BY_ID.get(id);
    if (!p) return null;
    const f = new Piece(p.label);
    p.draw(f);
    made.set(id, f.lift(p.label));
  }
  return made.get(id);
}
