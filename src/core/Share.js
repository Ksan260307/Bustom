import { Assembly, isAssemblyFormat } from './Assembly.js';
import {
  toBase64Url, fromBase64Url, deflate, inflate, hasCompression,
} from './Codec.js';
import {
  CUSTOM_DEFAULT, WEAPON_BONE_DEFAULT, BONE_FOLLOW_DEFAULT, BONE_MOTION_DEFAULT,
  CHAIN_FALLOFF_DEFAULT,
} from './constants.js';
import { t } from '../ui/i18n.js';

// ============================================================
//  Share codes : one build, one string.
//
//  A machine is twenty kilobytes of JSON, which is far too much for a QR
//  code — so it is rounded off, deflated and base64url'd, which takes a
//  biped from 20.3kB to 2.7. The limit is 2,953 bytes, and the largest
//  machine that ships comes to 2,903.
//
//  The prefix is the version marker: everything downstream can tell a
//  share code from a stray clipboard paste, and a future format change
//  gets a new one instead of a silent misread.
// ============================================================

/*
 * ---- where "what format is this" is answered
 *
 * In three files, none of which knew about the others:
 *
 *     Assembly.js   ASSEMBLY_FORMAT   'blostom.assembly'  the document tag
 *     Share.js      SHARE_PREFIX      'BLO1:'             a pasted code
 *     Codec.js      DOC_PREFIX        'BLOZ1:'            a stored document
 *
 * Each with its own `_WAS` twin from the rename, so six constants across
 * three files describe one decision: this is ours, and this is how it is
 * packed. They are listed together here because the prefixes are what a
 * person actually sees, and because the next rename should have one place
 * to look rather than three to remember.
 */
export const SHARE_PREFIX = 'BLO1:';
/** Uncompressed fallback, for environments with no CompressionStream. */
export const SHARE_PREFIX_RAW = 'BLO0:';
/**
 * What the codes were stamped with before the game was renamed.
 *
 * Read, never written. A code somebody has already shared — printed, pasted
 * into a message, saved as a QR — has to keep working, and the format on
 * the other side of the prefix never changed.
 */
export const SHARE_PREFIX_WAS = 'BRO1:';
export const SHARE_PREFIX_RAW_WAS = 'BRO0:';

/** The most a QR code can carry in byte mode (version 40, ECC L). */
export const QR_BYTE_LIMIT = 2953;

// ---------------------------------------------------------- what is sent

/** What a bone is when it does not say. `Assembly.fromJSON` fills these in. */
const BONE_DEFAULTS = {
  limitBack: null, limitMode: 'clamp', hinge: false, link: null,
  chain: CHAIN_FALLOFF_DEFAULT, ...BONE_MOTION_DEFAULT,
  follow: BONE_FOLLOW_DEFAULT, custom: CUSTOM_DEFAULT, weapon: WEAPON_BONE_DEFAULT,
};

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Four places of a turn is a hundredth of a degree; three of a metre, a millimetre. */
const turn = (n) => Math.round(n * 1e4) / 1e4;
const metre = (n) => Math.round(n * 1e3) / 1e3;

/**
 * The same machine with nothing in it that the other end would not miss.
 *
 * A part that has been turned to any angle but a quarter is stored to
 * sixteen decimal places, and digits like that do not compress: a machine
 * put together out of angled plates came to 4.5kB, and the limit is 2.9.
 * The other half of it is a bone writing out thirty settings nobody has
 * touched.
 *
 * For a code only. A save, and the machine sent to somebody about to fight
 * it, are the whole document to the last digit: two computers have to agree
 * about those.
 */
function lean(doc, { names = true } = {}) {
  return {
    ...doc,
    parts: doc.parts.map((p) => {
      const o = {};
      for (const [k, v] of Object.entries(p)) {
        if (p.kind === 'bone' && k in BONE_DEFAULTS && same(v, BONE_DEFAULTS[k])) continue;
        if (p.kind === 'equip' && v === null) continue;
        if (k === 'label' && !names) continue;
        o[k] = typeof v === 'number' ? turn(v) : v;
      }
      if (p.mount?.pos) {
        o.mount = { ...p.mount, pos: p.mount.pos.map(metre), rot: p.mount.rot.map(turn) };
      }
      return o;
    }),
  };
}

/** And the turns made whole again, which four places of each number are not. */
function square(doc) {
  for (const { mount } of doc.parts ?? []) {
    const n = Array.isArray(mount?.rot) ? Math.hypot(...mount.rot) : 0;
    if (n > 0.5 && Math.abs(n - 1) > 1e-9) mount.rot = mount.rot.map((v) => v / n);
  }
  return doc;
}

// ---------------------------------------------------------- api

/** Does this look like one of our codes at all? */
export function isShareCode(text) {
  const code = String(text ?? '').trim();
  return code.startsWith(SHARE_PREFIX) || code.startsWith(SHARE_PREFIX_RAW)
    || code.startsWith(SHARE_PREFIX_WAS) || code.startsWith(SHARE_PREFIX_RAW_WAS);
}

/**
 * Pack a build into a single shareable string.
 * @param {Assembly} assembly
 * @returns {Promise<string>}
 */
export async function encodeShare(assembly) {
  const doc = assembly.toJSON();
  const pack = async (names) => {
    const bytes = new TextEncoder().encode(JSON.stringify(lean(doc, { names })));
    if (!hasCompression()) return SHARE_PREFIX_RAW + toBase64Url(bytes);
    return SHARE_PREFIX + toBase64Url(await deflate(bytes));
  };
  // With the names people gave its parts, if a picture still holds it. A
  // machine that can be sent without them beats one that cannot be sent.
  const named = await pack(true);
  return named.length <= QR_BYTE_LIMIT ? named : pack(false);
}

/**
 * Unpack one. Throws with something a person can act on rather than a
 * decoder's own complaint about byte 37.
 * @returns {Promise<Assembly>}
 */
export async function decodeShare(text) {
  const code = String(text ?? '').trim();
  if (!isShareCode(code)) throw new Error(t('BLOSTOM の共有コードではありません'));

  // The prefix is four characters either way, and only ONE bit of it
  // matters: whether the payload behind it was compressed.
  const raw = code.startsWith(SHARE_PREFIX_RAW) || code.startsWith(SHARE_PREFIX_RAW_WAS);
  const body = code.slice(SHARE_PREFIX.length).replace(/\s+/g, '');

  let bytes;
  try {
    bytes = fromBase64Url(body);
  } catch {
    throw new Error(t('共有コードが壊れています'));
  }
  if (!raw) {
    if (!hasCompression()) throw new Error(t('この環境では圧縮コードを読めません'));
    try {
      bytes = await inflate(bytes);
    } catch {
      throw new Error(t('共有コードが壊れています'));
    }
  }

  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new Error(t('共有コードが壊れています'));
  }
  if (!isAssemblyFormat(data?.format)) throw new Error(t('BLOSTOM のデータではありません'));

  return Assembly.fromJSON(square(data));
}

/**
 * What a code would cost, without building one. The UI needs this to say
 * "this build is too detailed for a QR" before it tries and fails.
 */
export async function measureShare(assembly) {
  const code = await encodeShare(assembly);
  return {
    code,
    bytes: code.length,
    fitsQR: code.length <= QR_BYTE_LIMIT,
    isPart: assembly.isPart,
    name: assembly.name,
  };
}
