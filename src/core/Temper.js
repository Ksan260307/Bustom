import { BONE, CUSTOM_DEFAULT, EQUIP_META } from './constants.js';

// ============================================================
//  How a machine MOVES, as opposed to what it is made of.
// ============================================================

/**
 * Every walking preset used to hand its shoulders `gain: 0.4` and its legs
 * `gain: 1`, so twenty machines that look nothing alike all walked with the
 * same temperament — and the shoulder figure was actively wrong once the
 * joints started using all three of their axes, because the extra two scale
 * with the gain like everything else. Forty percent of a ball joint is a
 * hinge again.
 *
 * These are the knobs the bone system already had, used for what they are
 * for:
 *
 *   hip   how far a leg swings, and with it how far it opens and rolls
 *   arm   the same at the shoulder — the one that was flat 0.4 everywhere
 *   lag   how far each link trails the one above it, in cycles. Zero is a
 *         rigid limb moving as one piece; a lot is a whip. This is the
 *         single most legible difference between a scout and a siege frame
 *   chain how much of the swing each link further down keeps
 *
 * A light machine gets a loose, whippy limb; a heavy one gets a deliberate
 * one that arrives all at once. Same code, same gait, different animal.
 *
 * It lives here rather than with the presets because it is not theirs. This
 * table was the one thing about how a preset moves that a machine somebody
 * put together by hand could not have: a joint placed in the editor came
 * with a stop at forty-five degrees and nothing trailing anything, so the
 * same parts in the same places walked stiffly, and nothing anywhere said
 * why. Both read this now.
 */
export const TEMPER = {
  /** Quick and loose: everything trails, nothing is planted. */
  scout: { hip: 1.15, arm: 1.1, lag: 0.14, chain: 0.7 },
  /** Nimble but controlled — the shape most people picture. */
  soldier: { hip: 1, arm: 0.95, lag: 0.09, chain: 0.6 },
  /** Low and scuttling: short steps, and the chain barely gives. */
  crawler: { hip: 0.9, arm: 0.8, lag: 0.05, chain: 0.5 },
  /** Deliberate. It swings once, all of it together, and means it. */
  heavy: { hip: 0.78, arm: 0.6, lag: 0.03, chain: 0.45 },
  /** A building that walks. Almost no give anywhere. */
  siege: { hip: 0.62, arm: 0.45, lag: 0.015, chain: 0.4 },
};

/** What each one is called, and what it is for, in the order they are offered. */
export const TEMPERS = [
  { id: 'scout', label: '軽快', note: '軽い機体。手足がしなって、先のほうほど遅れて付いてくる' },
  { id: 'soldier', label: '標準', note: '二足の人型。迷ったらこれ' },
  { id: 'crawler', label: '低く這う', note: '多脚。歩幅が小さく、足が先に出る' },
  { id: 'heavy', label: '重い', note: '大型。ゆっくり大きく、全体で一度に動く' },
  { id: 'siege', label: '巨大', note: '超大型。ほとんどしならない' },
];

export const TEMPER_DEFAULT = 'soldier';
export const isTemper = (v) => Object.hasOwn(TEMPER, v);

/** The hip, the knee, the hock and the ankle, counting down from the body. */
export const legJoint = (temper, i) => ({
  // Trailing the thigh by the machine's own temperament, rather than by one
  // number every machine shared. An ankle answers to the floor.
  gain: i === 0 ? temper.hip : i === 1 ? temper.hip * 0.9 : 1,
  lag: i === 1 ? temper.lag : 0,
  chain: temper.chain,
  limit: 70,
});

/** The shoulder, the elbow, and whatever there is after that. */
export const armJoint = (temper, i) => ({
  gain: i ? 1 : temper.arm,
  lag: temper.lag * 1.3 * i,
  chain: temper.chain,
  limit: i ? 120 : 100,
});

/** The joint a chest turns on. The animator does the rest of it. */
export const waistJoint = () => ({
  limit: 44,
  custom: { axis: 'x', wave: 'sine', amp: 2, freq: 0.35, source: 'time' },
});

/** The joint in the middle of a back, for a body that bends as it runs. */
export const backJoint = () => ({
  limit: 40,
  custom: { axis: 'x', wave: 'sine', amp: 0, freq: 0.35, source: 'time' },
});

/**
 * How many joints of the same kind there are between this one and the body.
 *
 * Everything above goes by it, so it has to be the same count the rig makes:
 * whatever else is in between does not matter, only bones of its own kind.
 */
export function placeOf(assembly, part, boneType = part?.boneType) {
  let depth = 0;
  let up = part?.parent ? assembly.get(part.parent) : null;
  while (up) {
    if (up.kind === 'bone' && up.boneType === boneType) depth++;
    up = up.parent ? assembly.get(up.parent) : null;
  }
  return depth;
}

/** How a joint of this kind is set, in this place, on a machine like this. */
export function jointFor(boneType, place, temper = TEMPER_DEFAULT) {
  const T = TEMPER[temper] ?? TEMPER[TEMPER_DEFAULT];
  if (boneType === BONE.LEG) return legJoint(T, place);
  if (boneType === BONE.ARM) return armJoint(T, place);
  return { limit: 70 };
}

/** Whether there is a bone of one of these kinds anywhere beyond this part. */
export function carries(assembly, part, kinds) {
  const stack = [...(part?.children ?? [])];
  while (stack.length) {
    const p = assembly?.get(stack.pop());
    if (!p) continue;
    if (p.kind === 'bone' && kinds.includes(p.boneType)) return true;
    stack.push(...(p.children ?? []));
  }
  return false;
}

/** Whether there is a weapon plate on anything past a joint. */
export function isArmed(assembly, part) {
  const stack = [...(part?.children ?? [])];
  while (stack.length) {
    const p = assembly?.get(stack.pop());
    if (!p) continue;
    if (p.kind === 'equip' && EQUIP_META[p.equipType]?.category === 'weapon') return true;
    stack.push(...(p.children ?? []));
  }
  return false;
}

/**
 * Whether a joint is a waist: it carries arms or a head, and no legs.
 *
 * It does not have to have been called one, so a machine somebody built last
 * year has one too. A thing that goes round and round is not one.
 */
export function isWaist(assembly, part) {
  if (part?.boneType !== BONE.CUSTOM) return false;
  const c = part.custom ?? {};
  if (c.wave === 'saw' && !c.bounded) return false;
  return carries(assembly, part, [BONE.ARM, BONE.FACE]) && !carries(assembly, part, [BONE.LEG]);
}

/**
 * Whether a joint is a back: there are legs on the far side of it. One going
 * round and round is a wheel with feet on it, and is left to go round.
 */
export function isBack(assembly, part) {
  if (part?.boneType !== BONE.CUSTOM) return false;
  const c = part.custom ?? {};
  return !(c.wave === 'saw' && !c.bounded) && carries(assembly, part, [BONE.LEG]);
}

/** A bone that has been put down and not touched since. */
const untouched = (custom) => Object.keys(CUSTOM_DEFAULT).every((k) => custom?.[k] === CUSTOM_DEFAULT[k]);

/**
 * The joints of a limb, or of all of them, set the way one sort of machine
 * moves.
 *
 * A stop somebody has set by hand is left as it is: a knee that has been told
 * it only bends one way is still told that. So is a waist somebody has given
 * something to do. One that is still waving about as it was when it was put
 * down is made a waist.
 *
 * @param {string[]|null} ids  bones, any of a limb for all of it; null for every one
 * @returns {number} how many joints it was
 */
export function setTemper(assembly, temper, ids = null) {
  if (!isTemper(temper)) return 0;
  const limb = (p) => p?.boneType === BONE.LEG || p?.boneType === BONE.ARM;
  const which = new Set();
  const down = (p, type) => {
    if (p.boneType === type) which.add(p);
    for (const id of p.children ?? []) down(assembly.get(id), type);
  };
  if (ids) {
    for (const id of ids) {
      const part = assembly.get(id);
      if (!limb(part)) continue;
      let top = part;
      for (let up = part; up; up = up.parent ? assembly.get(up.parent) : null) {
        if (up.boneType === part.boneType) top = up;
      }
      down(top, part.boneType);
    }
  } else {
    assembly.walk((p) => {
      if (limb(p)) which.add(p);
      const back = isBack(assembly, p);
      if ((back || isWaist(assembly, p)) && untouched(p.custom)) {
        const { limit, custom } = back ? backJoint() : waistJoint();
        p.limit = limit;
        p.custom = { ...p.custom, ...custom };
        which.add(p);
      }
    });
  }
  for (const p of which) {
    if (!limb(p)) continue;
    const { limit, ...rest } = jointFor(p.boneType, placeOf(assembly, p), temper);
    Object.assign(p, rest);
    if (!p.hinge && (p.limitBack ?? null) === null) p.limit = limit;
  }
  return which.size;
}

/** The one all of a machine's limbs are set to, or null if they are not. */
export function commonTemper(assembly) {
  let all;
  assembly.walk((p) => {
    if (p.boneType !== BONE.LEG && p.boneType !== BONE.ARM) return;
    const now = temperOf(assembly, p);
    all = all === undefined || all === now ? now : null;
  });
  return all;
}

/** Which of the five a joint is set to now, or null for one of its own. */
export function temperOf(assembly, part) {
  if (part?.boneType !== BONE.LEG && part?.boneType !== BONE.ARM) return null;
  const place = placeOf(assembly, part);
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  for (const { id } of TEMPERS) {
    const want = jointFor(part.boneType, place, id);
    if (near(want.gain, part.gain) && near(want.lag, part.lag)
      && near(want.chain, part.chain)) return id;
  }
  return null;
}
