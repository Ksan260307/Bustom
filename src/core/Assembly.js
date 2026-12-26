import * as THREE from 'three';
import {
  BONE, BONE_GAUGE, BONE_META, FACE_NORMAL, FACE_AXIS, DEFAULT_VOX, snapSize,
  RING_PLANE_DEFAULT, isRingPlane,
  BONE_LENGTH_MIN, BONE_LENGTH_MAX, BONE_RADIUS_MIN, BONE_RADIUS_MAX,
  EQUIP, EQUIP_META, EQUIP_SIZE_DEFAULT, EQUIP_THICKNESS, snapEquipSize,
  CIRCLE_RADIUS_DEFAULT, snapCircleRadius,
  SPIN_RPM_MIN, SPIN_RPM_MAX, CUSTOM_DEFAULT, SIZE_STEP, WEAPON_SLOTS,
  WEAPON_SAME_MAX,
  BUDGET, BUDGET_LABEL, VOX_LEVELS,
  BONE_GAIN_MAX, BONE_LAG_MAX, BONE_MOTION_DEFAULT,
  WEAPON_BONE_DEFAULT, BONE_FOLLOW_DEFAULT, CHAIN_FALLOFF_DEFAULT,
  CORE_TRAIT, isCoreTrait, FIGHTER,
} from './constants.js';
import { VoxelBlock } from './VoxelBlock.js';
import { SHAPE, SHAPE_DEFAULT, isShape, surfaceAlong } from './Shapes.js';
import { Palette } from './Palette.js';
import { standing } from './Plates.js';
import { t } from '../ui/i18n.js';

// ============================================================
//  Assembly : the pure-data description of a robot.
//
//  A robot is a tree of parts rooted at exactly one CORE block.
//  A part's PARENT decides which rigid segment it rides with; its
//  MOUNT is a free position + rotation inside that parent's frame.
//
//  There are no sockets. A part can sit flush against its parent, or
//  float half a metre off it — which is what makes detached bits,
//  floating pods and asymmetric silhouettes possible.
//
//  Bones are still the only articulated element: the near half is rigid
//  with the parent segment, the centre is the joint, and the far half
//  (plus anything mounted past the midpoint) forms a child segment.
// ============================================================

let _uid = 0;
const nextId = (prefix) => `${prefix}${(++_uid).toString(36)}`;

/** Test seam: keeps generated ids reproducible. */
export function _resetIds(v = 0) { _uid = v; }

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * mount = { pos: [x, y, z], rot: [x, y, z, w] }
 * Both are expressed in the parent's own frame. For a bone parent that
 * frame starts at the mount face with +Y running down the shaft, so
 * `pos[1]` is simply "how far along the bone".
 */
export const defaultMount = (m = {}) => ({ pos: [0, 0, 0], rot: [0, 0, 0, 1], ...m });

/** A spin setting that is always sane, whatever the caller or a save file says. */
function normaliseSpin(spin, meta) {
  // A non-numeric rpm from a hand-edited save would clamp to NaN and poison
  // the block's quaternion, which takes the whole transform with it.
  const rpm = Number(spin?.rpm);
  return {
    dir: (spin?.dir ?? 1) < 0 ? -1 : 1,
    rpm: clamp(Number.isFinite(rpm) ? rpm : (meta.rpm ?? 60), SPIN_RPM_MIN, SPIN_RPM_MAX),
  };
}

/** Quaternion that points a bone's +Y shaft along a face normal. */
export function alignYToFace(face, roll = 0) {
  _v.fromArray(FACE_NORMAL[face]);
  if (_v.y < -0.9999) _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  else _q.setFromUnitVectors(UP, _v);
  if (roll) _q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, (roll * Math.PI) / 2));
  return _q.toArray();
}

// ---------------------------------------------------------- ring geometry

const _radial = new THREE.Vector3();
const _up = new THREE.Vector3();
/** Enough to survive a quarter-metre placement being run through a matrix. */
const RING_TOUCH_EPS = 1e-6;
const _axX = new THREE.Vector3();
const _axY = new THREE.Vector3();
const _axZ = new THREE.Vector3();
const _ringLocal = new THREE.Vector3();
const _ringQ = new THREE.Quaternion();
const _ringQ2 = new THREE.Quaternion();

/**
 * How far this part reaches from its own centre along `u`, in metres.
 *
 * The support function of its box, so a block turned on the spot is measured
 * by the corner it actually presents rather than by the side it started
 * with. All three of its axes count: a block tipped over leans its height
 * into the plane of the ring.
 */
export function reachAlong(part, quat, u) {
  if (part.kind !== 'block' && part.kind !== 'core') return part.radius ?? 0.25;
  const [sx = 1, sy = 1, sz = 1] = part.size ?? [];
  return Math.abs((sx / 2) * _axX.set(1, 0, 0).applyQuaternion(quat).dot(u))
    + Math.abs((sy / 2) * _axY.set(0, 1, 0).applyQuaternion(quat).dot(u))
    + Math.abs((sz / 2) * _axZ.set(0, 0, 1).applyQuaternion(quat).dot(u));
}

/**
 * Is this part TOUCHING the circle?
 *
 * The circle is a line drawn in space, and this asks the plain question the
 * builder is asking when they look at it: does the part's own body reach
 * that line? Both ways at once — out along the radius, and across the
 * ring's plane. A wide plinth straddling the line is carried; a small block
 * a hand's width inside it is not, and neither is one at the right radius
 * but a metre above.
 *
 * Across the plane it is the part's BODY that has to reach, not its centre,
 * so a tower standing on the plate is carried by its base however high it
 * goes — which is the case worth getting right, because that is how the
 * line is used.
 *
 * There is no slop on top of that. A fudge factor makes the rule impossible
 * to see: two blocks that look equally close would be decided by a number
 * nobody can read off the screen. Positions snap to a quarter metre and so
 * does the radius, so "touching" is something a builder can actually hit —
 * and a block sitting flush against the plate lands exactly on the boundary,
 * which is why the comparisons carry enough tolerance to survive being run
 * through a matrix.
 */
export function touchesLine(part, local, quat, radius) {
  // Across the plane first: it is what tells a part on the machine's own
  // body apart from one bolted to the ring.
  if (Math.abs(local.y) > reachAlong(part, quat, _up.set(0, 1, 0)) + RING_TOUCH_EPS) {
    return false;
  }
  const flat = Math.hypot(local.x, local.z);
  if (flat < RING_TOUCH_EPS) {
    // Dead centre: it touches only if it is wide enough to reach out to the
    // line on its own.
    return reachAlong(part, quat, _radial.set(1, 0, 0)) >= radius - RING_TOUCH_EPS;
  }
  _radial.set(local.x / flat, 0, local.z / flat);
  return Math.abs(flat - radius) <= reachAlong(part, quat, _radial) + RING_TOUCH_EPS;
}

/**
 * How big a part is, on each axis. A plate's own size is one number: how wide
 * it is, both ways, and always as thin as the next.
 */
export function boxOf({ size = [1, 1, 1] }) {
  return Array.isArray(size) ? size : [size, EQUIP_THICKNESS, size];
}

/**
 * Where a child would sit if you snapped it flush against one face of a
 * block. Sockets are gone, but this is still the sensible default when the
 * builder clicks on a surface, and it keeps the presets readable.
 */
export function faceAnchor(parentPart, face, childSize = [0, 0, 0], at = null, gap = 0) {
  const axis = FACE_AXIS[face];
  const n = FACE_NORMAL[face];
  const size = boxOf(parentPart);
  const half = (size[axis] ?? 1) / 2;
  const out = [0, 0, 0];
  let reach = half;

  if (at) {
    // Slide along the face to where the click landed rather than always
    // stacking on its centre — the difference between building a shoulder
    // and building a tower. Kept far enough in that the child still has its
    // whole footprint on the face it is standing on.
    const rest = [0, 1, 2].filter((i) => i !== axis);
    for (const i of rest) {
      const lim = Math.max(0, (size[i] ?? 1) / 2 - (childSize[i] ?? 0) / 2);
      out[i] = Math.min(lim, Math.max(-lim, at[i] ?? 0));
    }
    // And out to the parent's own skin at that point, not to the corner of
    // a bounding box: fourteen of the twenty-one shapes curve or taper away
    // from theirs, and a part left on the box hangs in mid-air.
    const hu = (size[rest[0]] ?? 1) / 2 || 1;
    const hv = (size[rest[1]] ?? 1) / 2 || 1;
    reach = half * surfaceAlong(
      parentPart.shape ?? SHAPE_DEFAULT, axis, n[axis] >= 0 ? 1 : -1,
      out[rest[0]] / hu, out[rest[1]] / hv,
    );
  }

  // A gap, when one was asked for: everything landed flush, which is right
  // for a hull and wrong for a row of fins or a slot somebody wants to see
  // through.
  out[axis] = n[axis] * (reach + (childSize[axis] ?? 0) / 2 + (gap || 0));
  return out;
}

/** Where a child sits when threaded onto a bone, `along` units up the shaft. */
export const boneAnchor = (along) => [0, along, 0];

/**
 * The tag a saved machine carries, and what it used to carry.
 *
 * The old one is still accepted on the way IN. A game changing its name is
 * not a reason for a file somebody saved last week to stop opening.
 */
export const ASSEMBLY_FORMAT = 'blostom.assembly';
export const ASSEMBLY_FORMAT_WAS = 'brostom.assembly';
/** Is this the tag of a machine document of ours, old name or new? */
export const isAssemblyFormat = (tag) =>
  tag === ASSEMBLY_FORMAT || tag === ASSEMBLY_FORMAT_WAS;

/**
 * What `toJSON` writes, and the highest `fromJSON` knows how to read.
 *
 * It was the bare literal `4` in `toJSON` and nothing anywhere read it
 * back — a version stamp with no reader, which is a version stamp that
 * does nothing except look like there is a plan. There is one now: a
 * document from a LATER build is refused rather than read as though it
 * were this one, because the fields that changed would be misread in
 * silence and the machine would come out subtly wrong.
 *
 * Older is fine and always has been. Every migration in `fromJSON` works
 * by asking whether a field is there, so a v1 document simply arrives
 * without the things v1 did not have.
 */
export const ASSEMBLY_VERSION = 4;

/** What a part is called until somebody calls it something. */
export const PLAIN_LABEL = { core: 'CORE', block: 'BLOCK', bone: 'BONE', equip: 'EQUIP' };

/** A name longer than this is not one. It arrives from strangers, too. */
const LABEL_MAX = 40;

/** The name somebody gave this part, or null if nobody has. */
export const givenName = (part) => {
  const { label, kind } = part;
  return typeof label === 'string' && label && label !== PLAIN_LABEL[kind] ? label : null;
};

/**
 * Everything a document is allowed to be, before any of it is believed.
 *
 * ---- why this is here at all
 *
 * `fromJSON` read whatever it was given. It is reached from four places
 * and one of them — a pasted share code, or a QR image somebody sent —
 * is THE LEAST TRUSTED INPUT IN THE GAME, and it had no validation of
 * any kind. Measured, before this:
 *
 *     parts: 'nope'      loaded. A string is iterable, so it walked the
 *                        characters and produced a one-part machine
 *     root: 'zzz'        loaded, with no such part: a machine with no core
 *     400 blocks         loaded, against a documented limit of 80
 *     voxRes: 64         loaded, against a list of 16 / 32 / 50 / 100
 *     null               threw `Cannot read properties of null`
 *
 * The last one matters as much as the rest: the caller catches it and
 * shows the message, so a person who was sent a broken code was told
 * "Cannot read properties of null (reading 'name')".
 *
 * The budgets are the interesting ones. Their own note says the limits
 * exist because "left open, one build could make the fight stutter for
 * everybody in it" — and a share code is precisely how somebody else's
 * build arrives. The editor has enforced them since they were written;
 * the door they were written for did not.
 *
 * @param {*} data
 * @returns {string|null} what is wrong with it, in the player's language
 */
export function assemblyFault(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return t('機体データではありません');
  }
  if (data.format !== undefined && !isAssemblyFormat(data.format)) {
    return t('機体データではありません');
  }
  // A document from a build that knows something this one does not.
  const v = data.version;
  if (v !== undefined && (typeof v !== 'number' || v > ASSEMBLY_VERSION)) {
    return t('新しいバージョンで作られた機体です（{0} > {1}）', [String(v), ASSEMBLY_VERSION]);
  }
  // `Array.isArray`, not truthiness: a string is iterable and got through.
  if (!Array.isArray(data.parts)) return t('機体データが壊れています');
  if (!data.parts.length) return t('パーツがありません');
  if (typeof data.root !== 'string') return t('機体データが壊れています');
  if (!data.parts.some((o) => o && o.id === data.root)) return t('コアがありません');

  const count = { block: 0, bone: 0, equip: 0 };
  for (const o of data.parts) {
    if (!o || typeof o !== 'object' || typeof o.id !== 'string') {
      return t('機体データが壊れています');
    }
    if (o.kind === 'bone') count.bone++;
    else if (o.kind === 'equip') count.equip++;
    else count.block++;
  }
  for (const k of ['block', 'bone', 'equip']) {
    if (count[k] > BUDGET[k]) {
      return t('{0}が多すぎます（{1} / 上限 {2}）',
        [t(BUDGET_LABEL[k]), count[k], BUDGET[k]]);
    }
  }
  /*
   * A part cannot be its own ancestor.
   *
   * Found by a test written against the machine PORTRAIT, which walks up
   * the parent chain to place a box and hung for ever on a part whose
   * parent was itself — no error, no frame, the interface thread simply
   * gone. The portrait guards its own walk now, and so does this: a circle
   * is not a machine, and it should be refused at the door rather than
   * survived by every reader in turn.
   */
  const parentOf = new Map(data.parts.map((o) => [o.id, o.parent]));
  for (const o of data.parts) {
    const walked = new Set();
    for (let id = o.id; id != null && !walked.has(id); id = parentOf.get(id)) walked.add(id);
    const last = [...walked].pop();
    if (walked.has(parentOf.get(last))) return t('パーツの繋がりが輪になっています');
  }

  if (data.voxRes !== undefined && !VOX_LEVELS.includes(data.voxRes)) {
    return t('細かさの値が正しくありません（{0}）', [String(data.voxRes)]);
  }
  /*
   * And the cells, which are the other limit on a block and were the one
   * nothing checked.
   *
   * There is a cap on how MANY blocks a machine has and a separate cap on
   * how many voxels they add up to. Only the first was enforced anywhere a
   * stranger's file could reach: eighty blocks — perfectly legal — at the
   * highest resolution is eighty million cells against a budget of four
   * million, and it loaded. What that costs is a rig build and a mesh per
   * block, on the machine of whoever opened the code.
   */
  {
    let cells = 0;
    for (const o of data.parts) {
      if (!o?.vox) continue;
      const n = o.vox.n ?? data.voxRes ?? 0;
      if (Number.isFinite(n)) cells += n ** 3;
    }
    if (cells > BUDGET.voxel) {
      return t('細かさが上限を超えています（{0} / 上限 {1}）',
        [String(cells), String(BUDGET.voxel)]);
    }
  }
  return null;
}

/** More than this is not a machine that got away from somebody. */
const TRIM_MOST = 5000;

/**
 * A document with no more in it than a machine may have.
 *
 * Laying copies round a circle did not look at the limits, and a machine of
 * 1,075 blocks saved without a murmur. The door it comes back in by has
 * always looked, so it was refused there: the work was in the file, and the
 * game started on a preset and said it could not be read.
 *
 * What was put on last goes first, which is the copies and not what they
 * are copies of, and nothing goes while something still hangs off it unless
 * there is no other way.
 *
 * @param {object} data as `Assembly.toJSON` writes it; not changed
 * @returns {{ data: object, left: number }} and how many were left off
 */
export function withinBudget(data) {
  const all = data?.parts;
  if (!Array.isArray(all) || all.length > TRIM_MOST || !all.every((o) => o && typeof o === 'object')) {
    return { data, left: 0 };
  }
  const kind = (o) => (o.kind === 'bone' || o.kind === 'equip' ? o.kind : 'block');
  const cells = (o) => (o.vox ? (Number(o.vox.n ?? data.voxRes) || 0) ** 3 : 0);
  const used = { block: 0, bone: 0, equip: 0, voxel: 0 };
  const kids = new Map(all.map((o) => [o.id, 0]));
  for (const o of all) {
    used[kind(o)]++;
    used.voxel += cells(o);
    if (kids.has(o.parent)) kids.set(o.parent, kids.get(o.parent) + 1);
  }
  const over = (k) => used[k] > BUDGET[k];
  const helps = (o) => o.id !== data.root && (over(kind(o)) || (over('voxel') && cells(o) > 0));

  let parts = all;
  while (over('block') || over('bone') || over('equip') || over('voxel')) {
    let at = parts.findLastIndex((o) => helps(o) && !kids.get(o.id));
    if (at < 0) at = parts.findLastIndex(helps);
    if (at < 0) break;
    const gone = new Set([parts[at].id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const o of parts) if (gone.has(o.parent) && !gone.has(o.id)) { gone.add(o.id); grew = true; }
    }
    if (gone.has(data.root)) break;
    for (const o of parts) {
      if (!gone.has(o.id)) continue;
      used[kind(o)]--;
      used.voxel -= cells(o);
      if (kids.has(o.parent)) kids.set(o.parent, kids.get(o.parent) - 1);
    }
    parts = parts.filter((o) => !gone.has(o.id));
  }
  return parts === all ? { data, left: 0 } : { data: { ...data, parts }, left: all.length - parts.length };
}

export class Assembly {
  constructor(name = 'NEW ROBO') {
    /** How many parts were left off to get it open. See `openOwn`. */
    this.trimmed = 0;
    this.name = name;
    this.parts = new Map();
    this.rootId = null;
    this.palette = new Palette();
    /** Sculpt resolution shared by every block in the build. */
    this.voxRes = DEFAULT_VOX;
    /**
     * Any leg turned round on this one is somebody's own choice, and not
     * left over from when the twin of every pair was. See `evenLegs`.
     */
    this.evened = true;
  }

  /** Is there a leg that swings the other way? */
  get turned() {
    return this.list().some((p) => p.kind === 'bone' && p.boneType === BONE.LEG && p.invert);
  }

  // ---------------------------------------------------------- creation

  static createDefault() {
    const a = new Assembly('CORE ONLY');
    a.addCore();
    return a;
  }

  /**
   * A standalone part document. Same format as a robot, but rooted at an
   * ordinary block rather than a core — so it can be authored on its own and
   * later grafted into a machine as a real, deletable part.
   */
  static createPart(name = 'NEW PART', colorIndex = 2) {
    const a = new Assembly(name);
    const root = {
      id: nextId('p'),
      kind: 'block',
      parent: null,
      mount: null,
      children: [],
      size: [1, 1, 1],
      shape: SHAPE_DEFAULT,
      vox: new VoxelBlock(a.voxRes, colorIndex),
      label: 'PART',
    };
    a.parts.set(root.id, root);
    a.rootId = root.id;
    return a;
  }

  /** Is this a part document rather than a machine? */
  get isPart() { return this.core?.kind !== 'core'; }

  addCore() {
    const core = {
      id: nextId('c'),
      kind: 'core',
      parent: null,
      mount: null,
      children: [],
      size: [1, 1, 1],
      shape: SHAPE.BEVEL,
      vox: new VoxelBlock(this.voxRes, 0).fillShape(SHAPE.BEVEL, 0), // silver, chamfered
      label: 'CORE',
    };
    this.parts.set(core.id, core);
    this.rootId = core.id;
    return core;
  }

  get core() { return this.parts.get(this.rootId); }
  get(id) { return this.parts.get(id); }
  get size() { return this.parts.size; }
  list() { return [...this.parts.values()]; }

  addBlock(parentId, mount, colorIndex = 2, opts = {}) {
    const parent = this.parts.get(parentId);
    if (!parent) return null;
    const part = {
      id: nextId('b'),
      kind: 'block',
      parent: parentId,
      mount: defaultMount(mount),
      children: [],
      size: (opts.size ?? [1, 1, 1]).map(snapSize),
      /** Which pattern the voxel grid was cut to. Sculpting works on top. */
      shape: isShape(opts.shape) ? opts.shape : SHAPE_DEFAULT,
      vox: new VoxelBlock(this.voxRes, colorIndex),
      // What this block IS, when the builder knows. The parts list shows it,
      // and "PELVIS" tells you far more about a row than "立方体" does.
      label: opts.label ?? 'BLOCK',
    };
    if (part.shape !== SHAPE_DEFAULT) part.vox.fillShape(part.shape, colorIndex);
    this.parts.set(part.id, part);
    parent.children.push(part.id);
    return part;
  }

  addBone(parentId, mount, boneType = BONE.LEG, opts = {}) {
    const parent = this.parts.get(parentId);
    if (!parent) return null;
    const gauge = BONE_GAUGE[opts.gauge] ?? BONE_GAUGE.thick;
    const part = {
      id: nextId('n'),
      kind: 'bone',
      parent: parentId,
      mount: defaultMount(mount),
      children: [],
      boneType,
      radius: clamp(opts.radius ?? gauge.radius, BONE_RADIUS_MIN, BONE_RADIUS_MAX),
      length: clamp(opts.length ?? 3, BONE_LENGTH_MIN, BONE_LENGTH_MAX),
      limit: opts.limit ?? 70,          // joint travel, degrees
      /**
       * How far it may travel the OTHER way.
       *
       * Null means "the same as `limit`", which is what every joint used to
       * be: one cone, symmetrical. A knee bends one way, and there was no
       * way to say so — so every knee could also bend backwards just as far.
       */
      limitBack: opts.limitBack ?? null,
      /** What happens at the end stop. See LIMIT_MODES. */
      limitMode: opts.limitMode ?? 'clamp',
      /**
       * One axis only, like a door hinge.
       *
       * A cone limit lets a joint wander off its axis, which is right for a
       * shoulder and wrong for a knee. With this set, whatever the animator
       * asks for is flattened onto the bone's own axis first.
       */
      hinge: opts.hinge ?? false,
      invert: opts.invert ?? false,     // mirror the animator's swing
      /** How strongly this bone follows its attribute's motion. */
      gain: clamp(opts.gain ?? 1, 0, BONE_GAIN_MAX),
      /** Where it sits in the gait cycle, 0..1 of a stride. */
      lag: clamp(opts.lag ?? 0, 0, BONE_LAG_MAX),
      /** How much of its root's motion a chained bone takes, per link. */
      chain: clamp(opts.chain ?? CHAIN_FALLOFF_DEFAULT, 0, 1),
      /** How it settles onto the pose being asked of it. */
      follow: { ...BONE_FOLLOW_DEFAULT, ...(opts.follow ?? {}) },
      custom: { ...CUSTOM_DEFAULT, ...(opts.custom ?? {}) },
      /** A weapon bone's two poses. Ignored by every other attribute. */
      weapon: { ...WEAPON_BONE_DEFAULT, ...(opts.weapon ?? {}) },
      /**
       * Another bone this one copies, as a fraction of its angle.
       *
       * A mechanical linkage: armour that opens as the joint under it bends,
       * a counterweight that swings the other way. Null is no linkage.
       */
      link: opts.link ? { to: opts.link.to, ratio: opts.link.ratio ?? 1 } : null,
      label: 'BONE',
    };
    this.parts.set(part.id, part);
    parent.children.push(part.id);
    return part;
  }

  /**
   * Equipment: a thin plate stuck onto a part. It has no voxels and carries
   * no structure — it is kit, not chassis. `size` is the plate's diameter
   * (round) or edge (square); the thickness is fixed, because a uniform
   * silhouette is the whole point of the format.
   */
  addEquip(parentId, mount, equipType = EQUIP.BEAM, opts = {}) {
    const parent = this.parts.get(parentId);
    const meta = EQUIP_META[equipType];
    if (!parent || !meta) return null;
    if (this.blockedBy(equipType)) return null;

    const part = {
      id: nextId('e'),
      kind: 'equip',
      parent: parentId,
      mount: defaultMount(mount),
      children: [],
      equipType,
      size: snapEquipSize(opts.size ?? EQUIP_SIZE_DEFAULT),
      /** Bullet colour as a raw hex. Null on plates that cannot recolour. */
      bulletColor: meta.colorable ? (opts.bulletColor ?? meta.bullet) : null,
      /** Rotation, for plates that spin what they are stuck to. */
      spin: meta.spins ? normaliseSpin(opts.spin, meta) : null,
      /**
       * How wide a ring the plate turns, for the ones that turn a ring.
       *
       * A plain default here. Fitting it to the machine needs the built rig
       * — where the parts actually are, rather than where their mounts say
       * relative to their own parents — so the editor does that on placement
       * with Rig.fitRingRadius.
       */
      ringRadius: meta.ring
        ? snapCircleRadius(opts.ringRadius ?? CIRCLE_RADIUS_DEFAULT)
        : null,
      /** Which way that ring lies. See RING_PLANES. */
      ringPlane: meta.ring
        ? (isRingPlane(opts.ringPlane) ? opts.ringPlane : RING_PLANE_DEFAULT)
        : null,
      label: 'EQUIP',
    };
    this.parts.set(part.id, part);
    parent.children.push(part.id);
    return part;
  }

  /** A sticker laid flat on a face, its plate normal pointing outward. */
  addEquipOnFace(parentId, face, equipType, opts = {}) {
    const parent = this.parts.get(parentId);
    if (!parent) return null;
    return this.addEquip(parentId, {
      pos: faceAnchor(parent, face),
      rot: alignYToFace(face, opts.roll ?? 0),
    }, equipType, opts);
  }

  /** How many plates of one type the build already carries. */
  countEquip(type) {
    let n = 0;
    this.walk((p) => { if (p.kind === 'equip' && p.equipType === type) n++; });
    return n;
  }

  /** Would adding this type be legal right now? */
  canAddEquip(type) {
    return !this.blockedBy(type);
  }

  /**
   * How much of each budget this machine is using.
   *
   * Counted here rather than taken off `computeStats`, because the editor
   * asks before every placement and the stats are a much bigger sum.
   */
  usage(from = this.rootId) {
    const used = {
      block: 0, bone: 0, equip: 0, voxel: 0,
    };
    this.walk((p) => {
      if (p.kind === 'equip') used.equip++;
      else if (p.kind === 'bone') used.bone++;
      else {
        used.block++;
        // What it actually costs to rebuild, rather than how many things
        // there are: one enormous finely-carved block is more work than
        // twenty plain ones.
        used.voxel += p.vox?.total ?? 0;
      }
    }, from);
    return used;
  }

  /**
   * Would the whole machine still fit at this sculpting resolution?
   *
   * The resolution is a property of the build, not of one block, so turning
   * it up multiplies every block at once — which is exactly how a machine
   * that rebuilt in half a second comes to take eight.
   */
  fitsAtResolution(n) {
    let blocks = 0;
    this.walk((p) => { if (p.vox) blocks++; });
    return blocks * n ** 3 <= BUDGET.voxel;
  }

  /**
   * Is there room for one more of this kind?
   *
   * @param {'block'|'bone'|'equip'} kind
   */
  hasRoomFor(kind, n = 1) {
    const cap = BUDGET[kind];
    if (!cap) return true;
    if (this.usage()[kind] + n > cap) return false;
    /*
     * And the cells, which were counted by nobody at this level.
     *
     * There are two limits on blocks — how MANY (80) and how many voxels
     * they add up to (four million) — and only the first was enforced here.
     * `fitsAtResolution` knew about the second and had to be called by hand,
     * so any path that forgot could build a legal-looking machine twenty
     * times over the cell budget: eighty blocks at 100³ is eighty million
     * cells, and it assembled without complaint.
     */
    if (kind === 'block') return this.cellsFor(n) <= BUDGET.voxel;
    return true;
  }

  /**
   * How many voxel cells this machine would hold with `extra` more blocks,
   * counting each block at its own resolution rather than assuming one.
   */
  cellsFor(extra = 0, res = this.voxRes) {
    let cells = 0;
    let blocks = 0;
    this.walk((p) => {
      if (!p.vox) return;
      blocks++;
      const n = p.vox.n ?? res;
      cells += n ** 3;
    });
    void blocks;
    return cells + extra * (res ** 3);
  }

  /**
   * Why this plate cannot be fitted, as something worth showing the player.
   * Some plates argue with each other — a machine cannot both refuse to
   * leave the ground and never touch it — so saying which one is in the way
   * beats silently doing nothing.
   *
   * @param {string} type
   * @param {string|null} [instead] the plate it would be put in place of,
   *   which is then not in its way. Counted, it was: a full rack could not
   *   have one gun swapped for another, and every machine that comes with
   *   the game has a full rack.
   */
  blockedBy(type, instead = null) {
    const meta = EQUIP_META[type];
    if (!meta) return 'unknown';
    const there = this.equips().filter((p) => p.id !== instead);
    const many = (kind) => there.filter((p) => p.equipType === kind).length;
    if (meta.unique && many(type) >= 1) return 'unique';
    if (meta.category === 'weapon') {
      const guns = there.filter((p) => EQUIP_META[p.equipType]?.category === 'weapon');
      if (guns.length >= WEAPON_SLOTS) return 'rack';
      // And no more than three of one kind: see WEAPON_SAME_MAX.
      if (many(type) >= WEAPON_SAME_MAX) return 'same';
    }
    if (there.length >= BUDGET.equip) return 'budget';
    return (meta.conflicts ?? []).find((other) => many(other) > 0) ?? null;
  }

  /** How many weapon plates are fitted. Systems do not use the rack. */
  weaponCount() {
    let n = 0;
    this.walk((p) => {
      if (p.kind === 'equip' && EQUIP_META[p.equipType]?.category === 'weapon') n++;
    });
    return n;
  }

  /** Every equip plate, in stable tree order. */
  equips() {
    const out = [];
    this.walk((p) => { if (p.kind === 'equip') out.push(p); });
    return out;
  }

  setEquipType(id, type) {
    const part = this.parts.get(id);
    const meta = EQUIP_META[type];
    if (!part || part.kind !== 'equip' || !meta) return false;
    if (part.equipType === type) return true;
    if (this.blockedBy(type, id)) return false;
    /*
     * A colour somebody CHOSE follows the plate; a default follows the
     * weapon.
     *
     * `part.bulletColor ?? meta.bullet` kept whatever was there, and a
     * fresh plate's colour is its own type's default — indistinguishable
     * from a deliberate choice. So swapping a beam plate to a shot left
     * the rounds beam-cyan, which was a small oddity when colour was
     * decoration and is not one now that it is the only thing saying what
     * is coming at you.
     *
     * Compared against the OLD type's default: equal means nobody picked
     * it, and the new weapon's own colour is the right answer.
     */
    const chosen = part.bulletColor != null
      && part.bulletColor !== EQUIP_META[part.equipType]?.bullet;
    part.equipType = type;
    part.bulletColor = meta.colorable ? (chosen ? part.bulletColor : meta.bullet) : null;
    part.spin = meta.spins ? normaliseSpin(part.spin, meta) : null;
    part.ringRadius = meta.ring
      ? snapCircleRadius(part.ringRadius ?? CIRCLE_RADIUS_DEFAULT)
      : null;
    part.ringPlane = meta.ring ? (part.ringPlane ?? RING_PLANE_DEFAULT) : null;
    return true;
  }

  /** Which way and how fast a ROLLING plate turns its block. */
  setEquipSpin(id, { dir, rpm } = {}) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'equip' || !part.spin) return false;
    if (dir !== undefined) part.spin.dir = dir < 0 ? -1 : 1;
    if (rpm !== undefined) part.spin.rpm = clamp(rpm, SPIN_RPM_MIN, SPIN_RPM_MAX);
    return true;
  }

  setEquipSize(id, size) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'equip') return false;
    part.size = snapEquipSize(size);
    return true;
  }

  /** Only bites on plates whose meta says they may be recoloured. */
  /** How wide a ring a CIRCLE plate turns. */
  setEquipRing(id, radius) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'equip' || !EQUIP_META[part.equipType]?.ring) return false;
    part.ringRadius = snapCircleRadius(Number(radius) || CIRCLE_RADIUS_DEFAULT);
    return true;
  }

  /** Which way the ring lies: see RING_PLANES. */
  setEquipRingPlane(id, plane) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'equip' || !EQUIP_META[part.equipType]?.ring) return false;
    if (!isRingPlane(plane)) return false;
    part.ringPlane = plane;
    return true;
  }

  /** What kind of machine it is. See CORE_TRAITS. */
  setCoreTrait(trait) {
    if (!isCoreTrait(trait) || !this.core || traitOf(this.core) === trait) return false;
    this.core.trait = trait;
    return true;
  }

  setBulletColor(id, hex) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'equip') return false;
    if (!EQUIP_META[part.equipType]?.colorable) return false;
    part.bulletColor = hex & 0xffffff;
    return true;
  }

  /** Convenience for presets and for click-to-place: flush against a face. */
  addBlockOnFace(parentId, face, colorIndex = 2, opts = {}) {
    const parent = this.parts.get(parentId);
    if (!parent) return null;
    const size = (opts.size ?? [1, 1, 1]).map(snapSize);
    // The face goes on the mount, the way a click-placed block records it.
    // Without it a preset's blocks sink into their host when resized, and
    // cannot be moved to a different face at all — the editor knows which
    // way is "out" only from this.
    return this.addBlock(
      parentId,
      { pos: faceAnchor(parent, face, size), face },
      colorIndex,
      { ...opts, size },
    );
  }

  addBoneOnFace(parentId, face, boneType, opts = {}) {
    const parent = this.parts.get(parentId);
    if (!parent) return null;
    return this.addBone(parentId, {
      pos: faceAnchor(parent, face),
      rot: alignYToFace(face, opts.roll ?? 0),
    }, boneType, opts);
  }

  /** Thread a block onto a bone, `along` units up the shaft. */
  addBlockOnBone(boneId, along, colorIndex = 2, opts = {}) {
    return this.addBlock(boneId, { pos: boneAnchor(along) }, colorIndex, opts);
  }

  /** Chain a bone off the far tip of another bone. */
  addBoneOnTip(boneId, boneType, opts = {}) {
    const bone = this.parts.get(boneId);
    if (!bone || bone.kind !== 'bone') return null;
    return this.addBone(boneId, {
      pos: boneAnchor(bone.length),
      rot: alignYToFace(opts.face ?? 2, opts.roll ?? 0),
    }, boneType, opts);
  }

  /** Remove a part and everything mounted on it. Never removes the root. */
  remove(id) {
    const part = this.parts.get(id);
    if (!part || id === this.rootId) return false;
    for (const d of this.subtree(id)) this.parts.delete(d);
    const parent = this.parts.get(part.parent);
    if (parent) parent.children = parent.children.filter((c) => c !== id);
    return true;
  }

  // ---------------------------------------------------------- editing

  /** Every id at or below `id`. */
  subtree(id) {
    const out = [];
    const stack = [id];
    while (stack.length) {
      const cur = this.parts.get(stack.pop());
      if (!cur) continue;
      out.push(cur.id);
      stack.push(...cur.children);
    }
    return out;
  }

  /** Can `id` legally hang off `parentId`? */
  canReparent(id, parentId) {
    const part = this.parts.get(id);
    if (!part || !this.parts.get(parentId)) return false;
    if (part.kind === 'core') return false;
    if (id === parentId) return false;
    return !this.subtree(id).includes(parentId);
  }

  /**
   * Change which segment a part rides with, keeping its mount as given.
   * Free positioning means this is now only about ARTICULATION: what the
   * part moves with, not where it is.
   */
  reparent(id, parentId, mount = null) {
    if (!this.canReparent(id, parentId)) return false;
    const part = this.parts.get(id);
    const old = this.parts.get(part.parent);
    if (old) old.children = old.children.filter((c) => c !== id);
    part.parent = parentId;
    if (mount) part.mount = defaultMount(mount);
    this.parts.get(parentId).children.push(id);
    return true;
  }

  setMount(id, { pos, rot } = {}) {
    const part = this.parts.get(id);
    if (!part || !part.mount) return false;
    if (pos) part.mount.pos = [pos[0], pos[1], pos[2]];
    if (rot) part.mount.rot = [rot[0], rot[1], rot[2], rot[3]];
    return true;
  }

  /** Shift a part by a delta in its own parent's frame. */
  translate(id, delta) {
    const part = this.parts.get(id);
    if (!part || !part.mount) return false;
    part.mount.pos = part.mount.pos.map((v, i) => v + delta[i]);
    return true;
  }

  setSize(id, size) {
    const part = this.parts.get(id);
    if (!part || part.kind === 'bone' || part.kind === 'equip') return false;
    part.size = size.map(snapSize);
    return true;
  }

  /**
   * Grow a block outward on one face, keeping everything already sculpted
   * exactly where it is. This is what lets the ADD tool build past the edge
   * of a block instead of stopping dead at it.
   *
   * The block's own mount takes up the slack so the shape does not shift.
   * The root has no mount, so there its children move instead — either way
   * the sculpted material stays put and the build stays coherent.
   *
   * @param {string} id
   * @param {number} axis 0..2
   * @param {number} dir  +1 grows the positive face, -1 the negative one
   * @param {number} amount world units, snapped to the size grid
   * @returns {boolean} false if it is already as big as a block may be
   */
  growBlock(id, axis, dir, amount = SIZE_STEP) {
    const part = this.parts.get(id);
    if (!part || !part.vox) return false;

    const grow = snapSize(part.size[axis] + Math.abs(amount)) - part.size[axis];
    if (grow <= 0) return false;

    const before = part.size[axis];
    const after = before + grow;
    part.size = part.size.slice();
    part.size[axis] = after;

    const keep = [1, 1, 1];
    const offset = [0, 0, 0];
    keep[axis] = before / after;
    offset[axis] = dir < 0 ? grow / after : 0;
    part.vox.regrid(keep, offset);

    // Put the material back where it was: the box grew on one side, so its
    // centre moved half the growth that way.
    _v.set(0, 0, 0);
    _v.setComponent(axis, (dir < 0 ? -1 : 1) * (grow / 2));

    // Anything mounted on this block would ride the shift, so it is walked
    // back by the same amount: growing a block must not drag the arm bolted
    // to its far side along with it.
    for (const childId of part.children) {
      const child = this.parts.get(childId);
      if (child?.mount) {
        child.mount.pos = child.mount.pos.map((p, i) => p - _v.getComponent(i));
      }
    }

    if (part.mount) {
      _q.fromArray(part.mount.rot);
      _v.applyQuaternion(_q);
      part.mount.pos = part.mount.pos.map((p, i) => p + _v.getComponent(i));
    }
    return true;
  }

  setBoneShape(id, {
    length, radius, limit, limitBack, limitMode, hinge, gain, lag, chain, follow, link,
  } = {}) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'bone') return false;
    if (length !== undefined) part.length = clamp(length, BONE_LENGTH_MIN, BONE_LENGTH_MAX);
    if (radius !== undefined) part.radius = clamp(radius, BONE_RADIUS_MIN, BONE_RADIUS_MAX);
    // The joint limit lives here too. It used to be written onto the part
    // from the panel directly, which meant it was the one bone property
    // that could not be undone.
    if (limit !== undefined) part.limit = clamp(limit, 1, 180);
    if (limitBack !== undefined) {
      part.limitBack = limitBack === null ? null : clamp(limitBack, 0, 180);
    }
    if (limitMode !== undefined) part.limitMode = limitMode;
    if (hinge !== undefined) part.hinge = !!hinge;
    if (gain !== undefined) part.gain = clamp(gain, 0, BONE_GAIN_MAX);
    if (lag !== undefined) part.lag = clamp(lag, 0, BONE_LAG_MAX);
    if (chain !== undefined) part.chain = clamp(chain, 0, 1);
    if (follow) part.follow = { ...(part.follow ?? BONE_FOLLOW_DEFAULT), ...follow };
    if (link !== undefined) {
      part.link = link ? { to: link.to, ratio: link.ratio ?? 1 } : null;
    }
    return true;
  }

  /** Change a weapon bone's poses. */
  setWeaponMotion(id, patch = {}) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'bone') return false;
    part.weapon = { ...(part.weapon ?? WEAPON_BONE_DEFAULT), ...patch };
    return true;
  }

  /** Change what a custom bone does. */
  setCustomMotion(id, patch = {}) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'bone') return false;
    part.custom = { ...(part.custom ?? CUSTOM_DEFAULT), ...patch };
    return true;
  }

  /**
   * Re-cut a block to a named shape.
   *
   * This REPLACES the contents: a shape is the block's material, not a
   * modifier laid over it, so anything carved here goes with it. That is
   * worth one undo step rather than a confusing partial merge.
   */
  setBlockShape(id, shape, colorIndex = null) {
    const part = this.parts.get(id);
    if (!part || !part.vox || !isShape(shape)) return false;
    part.shape = shape;
    part.vox.fillShape(shape, colorIndex ?? part.vox.mainColor());
    return true;
  }

  /** How much of its attribute's motion a bone takes, and when. */
  setBoneMotion(id, { gain, lag } = {}) {
    const part = this.parts.get(id);
    if (!part || part.kind !== 'bone') return false;
    if (gain !== undefined) part.gain = clamp(Number(gain) || 0, 0, BONE_GAIN_MAX);
    if (lag !== undefined) part.lag = clamp(Number(lag) || 0, 0, BONE_LAG_MAX);
    return true;
  }

  /** Change sculpt resolution for the whole build, resampling every block. */
  setVoxResolution(n) {
    if (this.voxRes === n) return false;
    this.voxRes = n;
    this.walk((p) => {
      if (!p.vox) return;
      // A block nobody has carved is re-CUT at the new resolution rather than
      // resampled: resampling a sphere just enlarges its existing steps,
      // where re-cutting actually makes it rounder, which is the whole point
      // of turning the resolution up.
      const shape = p.shape ?? SHAPE_DEFAULT;
      const pristine = p.vox.isPristine(shape);
      const colour = pristine ? p.vox.mainColor() : 0;
      p.vox.setResolution(n, !pristine);
      if (pristine) p.vox.fillShape(shape, colour);
    });
    return true;
  }

  // ---------------------------------------------------------- extract / graft

  /**
   * Lift a subtree out into a standalone part document, carrying only the
   * colours it actually uses. This is the single mechanism behind copy,
   * duplicate and "save as a part".
   */
  extract(id) {
    const src = this.parts.get(id);
    if (!src) return null;

    const out = new Assembly(this.name);
    out.voxRes = this.voxRes;
    out.evened = this.evened;
    out.parts.clear();

    const colorMap = new Map();
    const mapColor = (i) => {
      if (!colorMap.has(i)) colorMap.set(i, Math.max(0, out.palette.ensure(this.palette.get(i))));
      return colorMap.get(i);
    };

    const idMap = new Map();
    this.walk((p) => {
      const isRoot = p.id === id;
      const copy = {
        id: p.id,
        kind: isRoot ? (p.kind === 'core' ? 'block' : p.kind) : p.kind,
        parent: isRoot ? null : idMap.get(p.parent) ?? p.parent,
        mount: isRoot ? null : defaultMount({ pos: [...p.mount.pos], rot: [...p.mount.rot] }),
        children: [],
        label: p.label,
      };
      if (p.kind === 'bone') {
        Object.assign(copy, {
          boneType: p.boneType, radius: p.radius, length: p.length,
          limit: p.limit, limitBack: p.limitBack, limitMode: p.limitMode, hinge: p.hinge,
          invert: p.invert, gain: p.gain, lag: p.lag,
          chain: p.chain, link: p.link ? { ...p.link } : null,
          follow: { ...p.follow }, custom: { ...p.custom }, weapon: { ...p.weapon },
        });
      } else if (p.kind === 'equip') {
        Object.assign(copy, {
          equipType: p.equipType, size: p.size, bulletColor: p.bulletColor,
          spin: p.spin ? { ...p.spin } : null,
          ringRadius: p.ringRadius, ringPlane: p.ringPlane,
        });
      } else {
        copy.size = [...p.size];
        copy.shape = p.shape ?? SHAPE_DEFAULT;
        copy.vox = p.vox.clone();
        const remap = new Map();
        for (const c of copy.vox.usedColors()) remap.set(c, mapColor(c));
        copy.vox.remapColors(remap);
      }
      out.parts.set(copy.id, copy);
      idMap.set(p.id, copy.id);
      if (isRoot) out.rootId = copy.id;
    }, id);

    for (const p of out.parts.values()) {
      if (p.parent && out.parts.has(p.parent)) out.parts.get(p.parent).children.push(p.id);
    }
    return out;
  }

  /**
   * Insert a whole part document under `parentId`, at `mount`.
   * Ids are regenerated, and the source palette is merged into this one so
   * the colours the author picked survive the trip.
   * @returns the newly created root part, or null
   */
  graft(source, parentId, mount) {
    if (!source || !this.parts.get(parentId)) return null;

    const colorMap = new Map();
    const mapColor = (i) => {
      if (!colorMap.has(i)) {
        const idx = this.palette.ensure(source.palette.get(i));
        colorMap.set(i, idx < 0 ? 0 : idx);
      }
      return colorMap.get(i);
    };

    const idMap = new Map();
    const links = [];
    let rootCopy = null;

    source.walk((p) => {
      const isRoot = p.id === source.rootId;
      const destParent = isRoot ? parentId : idMap.get(p.parent);
      if (!destParent) return;
      const m = isRoot
        ? defaultMount(mount)
        : defaultMount({ pos: [...p.mount.pos], rot: [...p.mount.rot] });

      let copy;
      if (p.kind === 'bone') {
        copy = this.addBone(destParent, m, p.boneType, {
          // All of it. This was a list of the settings bones had when it was
          // written, so a copied knee bent both ways and a copied tail
          // followed at the default instead of at what it had been given.
          length: p.length, radius: p.radius, limit: p.limit, invert: p.invert,
          limitBack: p.limitBack, limitMode: p.limitMode, hinge: p.hinge,
          gain: p.gain, lag: p.lag, chain: p.chain,
          custom: p.custom, follow: p.follow, weapon: p.weapon,
        });
        if (p.link) links.push([copy, p.link]);
      } else if (p.kind === 'equip') {
        // A unique plate the destination already carries is dropped rather
        // than quietly becoming a second one.
        copy = this.addEquip(destParent, m, p.equipType, {
          size: p.size, bulletColor: p.bulletColor, spin: p.spin,
          ringRadius: p.ringRadius, ringPlane: p.ringPlane,
        });
      } else {
        copy = this.addBlock(destParent, m, 0, {
          size: [...p.size], shape: p.shape ?? SHAPE_DEFAULT,
        });
        copy.vox = p.vox.clone();
        // The destination document owns the resolution.
        if (copy.vox.n !== this.voxRes) copy.vox.setResolution(this.voxRes, true);
        const remap = new Map();
        for (const c of copy.vox.usedColors()) remap.set(c, mapColor(c));
        copy.vox.remapColors(remap);
      }
      if (!copy) return;
      copy.label = givenName(p) ?? copy.label;
      idMap.set(p.id, copy.id);
      if (isRoot) rootCopy = copy;
    });
    // A linkage goes to the copy's own joint. One that leads out of what was
    // copied is dropped: the id means something else over here, or nothing.
    for (const [copy, link] of links) {
      if (idMap.has(link.to)) copy.link = { to: idMap.get(link.to), ratio: link.ratio ?? 1 };
    }

    return rootCopy;
  }

  // ---------------------------------------------------------- queries

  /** Every part on the path from the core down to `id`, inclusive. */
  ancestry(id) {
    const out = [];
    let cur = this.parts.get(id);
    while (cur) { out.unshift(cur); cur = cur.parent ? this.parts.get(cur.parent) : null; }
    return out;
  }

  /** Depth-first walk from the core. */
  walk(fn, id = this.rootId, depth = 0) {
    const part = this.parts.get(id);
    if (!part) return;
    fn(part, depth);
    for (const c of [...part.children]) this.walk(fn, c, depth + 1);
  }

  /** Bones grouped by attribute, in stable tree order. */
  bonesByType(type) {
    const out = [];
    this.walk((p) => { if (p.kind === 'bone' && p.boneType === type) out.push(p); });
    return out;
  }

  /** Palette indices referenced anywhere in the build. */
  usedColors() {
    const all = new Set();
    this.walk((p) => {
      if (!p.vox) return;
      for (const c of p.vox.usedColors()) all.add(c);
    });
    return all;
  }

  /** Drop unreferenced custom colours and rewrite every voxel index. */
  prunePalette() {
    const remap = this.palette.prune(this.usedColors());
    this.walk((p) => { if (p.vox) p.vox.remapColors(remap); });
    return remap;
  }

  // ---------------------------------------------------------- serialisation

  toJSON() {
    const parts = [];
    this.walk((p) => {
      const o = { id: p.id, kind: p.kind, parent: p.parent, mount: p.mount };
      // Names were never written. Undo is a save and a load, so every name on
      // the machine went with the first Ctrl+Z, and again at every launch.
      const called = givenName(p);
      if (called) o.label = called;
      if (p.kind === 'bone') {
        Object.assign(o, {
          boneType: p.boneType, radius: p.radius, length: p.length,
          limit: p.limit, limitBack: p.limitBack, limitMode: p.limitMode, hinge: p.hinge,
          invert: p.invert, gain: p.gain, lag: p.lag,
          chain: p.chain, follow: p.follow, link: p.link,
          custom: p.custom, weapon: p.weapon,
        });
      } else if (p.kind === 'equip') {
        Object.assign(o, {
          equipType: p.equipType, size: p.size, bulletColor: p.bulletColor,
          spin: p.spin, ringRadius: p.ringRadius, ringPlane: p.ringPlane,
        });
      } else {
        o.size = p.size;
        o.shape = p.shape ?? SHAPE_DEFAULT;
        // Said only when there is something to say, like everything else that
        // came along after the first of these was written down.
        if (p.kind === 'core' && traitOf(p) !== CORE_TRAIT.PLAIN) o.trait = p.trait;
        // A block nobody has carved is stored as "this shape, this colour"
        // rather than as a grid of cells. The grid for a sphere is thousands
        // of runs even before anyone touches it, and writing those out is
        // what pushes a share code past what a QR code can carry — so a
        // machine made of round parts could not be shared at all.
        if (p.vox.isPristine(o.shape)) o.color = p.vox.mainColor();
        else o.vox = p.vox.encode();
      }
      parts.push(o);
    });
    return {
      format: ASSEMBLY_FORMAT,
      version: ASSEMBLY_VERSION,
      name: this.name,
      root: this.rootId,
      voxRes: this.voxRes,
      palette: this.palette.toJSON(),
      // Only where it says something, so that every other document is byte
      // for byte what it was, and no longer to put in a QR code.
      ...(this.evened && this.turned ? { evened: true } : null),
      parts,
    };
  }

  /**
   * A machine out of somebody's own drawer: what is over the limits is left
   * off, and counted, where `fromJSON` refuses the lot. A code from someone
   * else, a match and a recording still go in by `fromJSON`: those have to be
   * exactly what they were, or nothing.
   */
  static openOwn(data) {
    const { data: fits, left } = withinBudget(data);
    const a = Assembly.fromJSON(fits);
    a.trimmed = left;
    return a;
  }

  /**
   * Read a document back into a machine.
   *
   * Refuses anything `assemblyFault` objects to, with a message a person
   * can act on rather than a TypeError about our internals. Everything
   * past this line may assume the shape it was promised.
   */
  static fromJSON(data) {
    const fault = assemblyFault(data);
    if (fault) throw new Error(fault);
    const a = new Assembly(data.name ?? 'ROBO');
    a.parts.clear();
    a.rootId = data.root;
    a.voxRes = data.voxRes ?? DEFAULT_VOX;
    a.palette = Palette.fromJSON(data.palette);

    const raw = new Map();
    for (const o of data.parts) raw.set(o.id, o);

    for (const o of data.parts) {
      const part = { ...o, children: [] };
      part.label = (typeof o.label === 'string' && o.label.slice(0, LABEL_MAX))
        || PLAIN_LABEL[o.kind] || PLAIN_LABEL.block;
      if (o.kind === 'bone') {
        delete part.vox;
        // v1 builds carried a named gauge instead of a free radius
        if (part.radius === undefined) {
          part.radius = (BONE_GAUGE[o.gauge] ?? BONE_GAUGE.thick).radius;
        }
        delete part.gauge;
        part.custom = { ...CUSTOM_DEFAULT, ...(o.custom ?? {}) };
        part.weapon = { ...WEAPON_BONE_DEFAULT, ...(o.weapon ?? {}) };
        part.follow = { ...BONE_FOLLOW_DEFAULT, ...(o.follow ?? {}) };
        part.gain = clamp(o.gain ?? BONE_MOTION_DEFAULT.gain, 0, BONE_GAIN_MAX);
        part.lag = clamp(o.lag ?? BONE_MOTION_DEFAULT.lag, 0, BONE_LAG_MAX);
        // Everything a save from before these existed simply does not have.
        part.chain = clamp(o.chain ?? CHAIN_FALLOFF_DEFAULT, 0, 1);
        part.limitBack = o.limitBack ?? null;
        part.limitMode = o.limitMode ?? 'clamp';
        part.hinge = o.hinge ?? false;
        part.link = o.link ? { to: o.link.to, ratio: o.link.ratio ?? 1 } : null;
      } else if (o.kind === 'equip') {
        delete part.vox;
        const type = EQUIP_META[o.equipType] ? o.equipType : EQUIP.BEAM;
        part.equipType = type;
        part.size = snapEquipSize(o.size ?? EQUIP_SIZE_DEFAULT);
        part.bulletColor = EQUIP_META[type].colorable
          ? (o.bulletColor ?? EQUIP_META[type].bullet)
          : null;
        part.spin = EQUIP_META[type].spins ? normaliseSpin(o.spin, EQUIP_META[type]) : null;
        part.ringRadius = EQUIP_META[type].ring
          ? snapCircleRadius(o.ringRadius ?? CIRCLE_RADIUS_DEFAULT)
          : null;
        // Builds saved before the ring could be turned all used the plate's
        // own facing, which is what 'face' means.
        part.ringPlane = EQUIP_META[type].ring
          ? (isRingPlane(o.ringPlane) ? o.ringPlane : RING_PLANE_DEFAULT)
          : null;
      } else {
        part.size = (o.size ?? [1, 1, 1]).map(snapSize);
        // Builds saved before shapes existed are all boxes, which is what
        // they were, so nothing needs re-cutting on load.
        part.shape = isShape(o.shape) ? o.shape : SHAPE_DEFAULT;
        delete part.trait;
        if (o.kind === 'core' && isCoreTrait(o.trait)) part.trait = o.trait;
        // Either the cells were written out, or the block was untouched and
        // can simply be cut again from its shape.
        part.vox = o.vox
          ? VoxelBlock.decode(a.voxRes, o.vox)
          : new VoxelBlock(a.voxRes, o.color ?? 0).fillShape(part.shape, o.color ?? 0);
      }
      part.mount = o.mount ? upgradeMount(o, raw) : null;
      a.parts.set(part.id, part);
      // keep the uid counter ahead of any loaded id
      const n = parseInt(String(o.id).slice(1), 36);
      if (Number.isFinite(n) && n > _uid) _uid = n;
    }
    for (const p of a.parts.values()) {
      if (p.parent && a.parts.has(p.parent)) a.parts.get(p.parent).children.push(p.id);
    }
    a.evened = data.evened === true || !a.turned;
    return a;
  }

  clone() { return Assembly.fromJSON(JSON.parse(JSON.stringify(this.toJSON()))); }
}

/**
 * Convert a v1/v2 socket mount (face + slot + roll + offset) into the free
 * position/rotation the current format uses. Everything a socket could
 * express is a special case of a free transform, so nothing is lost.
 */
function upgradeMount(o, raw) {
  const m = o.mount;
  if (!m) return null;
  if (m.pos) return defaultMount(m);              // already v3

  const parent = raw.get(o.parent);
  const offset = m.offset ?? [0, 0, 0];
  const isBone = o.kind === 'bone';

  if (parent?.kind === 'bone') {
    const L = parent.length ?? 3;
    // How far up the shaft, in the bone's own units. Named rather than `t`
    // because this file translates now, and `t` is the translator — the
    // same shadowing that cost eleven renames the last time it happened.
    let along;
    if (m.slot === 'tip') along = L;
    else {
      const slots = Math.max(1, Math.round(L));
      along = ((m.slot + 0.5) * L) / slots;
    }
    const rot = m.slot === 'tip'
      ? alignYToFace(m.face ?? 2, m.roll ?? 0)
      : (m.roll ? new THREE.Quaternion().setFromAxisAngle(UP, (m.roll * Math.PI) / 2).toArray() : [0, 0, 0, 1]);
    return defaultMount({ pos: [offset[0], along + offset[1], offset[2]], rot });
  }

  const face = m.face ?? 2;
  const parentSize = parent?.size ?? [1, 1, 1];
  const childSize = isBone ? [0, 0, 0] : (o.size ?? [1, 1, 1]);
  const pos = faceAnchor({ size: parentSize }, face, childSize);
  return defaultMount({
    pos: [pos[0] + offset[0], pos[1] + offset[1], pos[2] + offset[2]],
    rot: isBone ? alignYToFace(face, m.roll ?? 0) : [0, 0, 0, 1],
  });
}

// ============================================================
//  Derived combat / motion statistics
// ============================================================

/**
 * Everything the ZMF body and the animators need to know about a build.
 * Mass, thrust and agility all fall out of what the player actually built —
 * this is the single place where "heavy" and "light" get their meaning.
 */
export function computeStats(assembly, rig = null) {
  let blockCount = 0;
  let volume = 0;
  let solidVolume = 0;
  let boneMass = 0;
  let legTorque = 0;
  let equipMass = 0;
  let thrust = 30;
  const bones = { leg: 0, arm: 0, face: 0, custom: 0 };
  const equips = [];

  assembly.walk((p) => {
    if (p.kind === 'equip') {
      const meta = EQUIP_META[p.equipType];
      if (!meta) return;
      // A plate weighs what its table says, scaled by how big it was made.
      equipMass += (meta.mass ?? 0.5) * (p.size / EQUIP_SIZE_DEFAULT) ** 2;
      equips.push(p);
    } else if (p.kind === 'bone') {
      // Thicker and longer bones weigh more, quadratically in radius.
      boneMass += p.length * 0.28 * Math.pow(p.radius / BONE_GAUGE.thick.radius, 1.6);
      bones[p.boneType] = (bones[p.boneType] ?? 0) + 1;
      // What this bone can PUSH with. `torque` has sat in the bone table
      // since bones existed and was read by nothing, so a machine standing
      // on tree trunks walked exactly as well as one standing on wire: leg
      // count was the whole of it. Longer and thicker is stronger, squared
      // in the thickness because that is how a strut works.
      if (p.boneType === 'leg') {
        legTorque += (BONE_META.leg.torque ?? 20) * p.length
          * Math.pow(p.radius / BONE_GAUGE.thick.radius, 2);
      }
    } else {
      blockCount++;
      const vol = p.size[0] * p.size[1] * p.size[2];
      volume += vol;
      solidVolume += vol * (p.vox.solid / p.vox.total);
      // Thrust scales with surface area, mass with volume: scaling a part up
      // makes it heavier faster than it makes it stronger.
      thrust += 34 * Math.pow(vol, 2 / 3);
    }
  });

  // A leg is a CHAIN of leg bones, not a single bone: thigh + shin is still
  // one leg. The gait therefore counts limbs, which is what "1 leg / 2 legs /
  // 3+ legs" means to anyone actually building a robot.
  const limbs = countLimbs(assembly);
  thrust += limbs * 8;

  // ---- equipment: what the plates do to the machine that carries them
  const loadout = summariseEquipment(equips);

  // ---- durability comes from the CORE and the machine's own weight.
  // The core is the thing that has to survive: making it bigger is the
  // deliberate way to buy toughness, and it costs manoeuvrability through
  // the mass it adds. Weight contributes too, so an armoured build is
  // sturdier than a skeleton with the same core — but only gently, or
  // "bolt on more bricks" would beat "design a tougher core".
  const core = assembly.core;
  const coreScale = core ? Math.cbrt(Math.max(1e-4, core.size[0] * core.size[1] * core.size[2])) : 1;

  // A GRAVITY plate says it does not leave the ground, and it wins.
  const fighter = traitOf(core) === CORE_TRAIT.FIGHTER && !loadout.noFly;

  // A solid 1x1x1 block weighs 1.0; carving it out makes it genuinely lighter.
  const mass = Math.max(0.8, solidVolume + boneMass + equipMass);

  // Density: how much of the occupied volume is actually solid. Hollowed,
  // skeletal builds are nimble; packed bricks are ponderous.
  const density = volume ? solidVolume / volume : 1;
  const thrustToMass = thrust / mass;

  // Radius of gyration from the rig, if we have one (falls back to a guess).
  let extent;
  if (rig) extent = Math.max(0.8, rig.boundingRadius);
  else extent = 0.8 + Math.cbrt(Math.max(1, volume)) * 0.55;

  const inertia = mass * extent * extent * 0.42;

  /**
   * How well the legs it has can drive the weight it is.
   *
   * Against its own mass, not in absolute terms — a siege frame's legs are
   * enormous because they have to be, and it should not be rewarded twice
   * for that. Square-rooted so the ends stay reachable: on the current
   * roster this lands between 0.91 and 1.17, and the wider bounds are for
   * machines built deliberately badly or deliberately well.
   */
  const legDrive = limbs && legTorque > 0
    ? clamp(0.72 + 0.28 * Math.sqrt((legTorque / mass) / 4.2), 0.72, 1.35)
    : 1;

  /**
   * Where the weight sits, relative to where the machine stands.
   *
   * Mass was reported and its PLACE was not, so "why does this thing keep
   * tipping" had no answer on screen. Measured in the machine's own frame
   * from the rig, so it means the same thing whichever way it is facing.
   */
  let balance = null;
  if (rig) {
    let wx = 0;
    let wy = 0;
    let wz = 0;
    let total = 0;
    for (const [id, node] of rig.nodes) {
      const part = assembly.get(id);
      if (!part || !Array.isArray(part.size)) continue;
      const w = part.size[0] * part.size[1] * part.size[2];
      if (!(w > 0)) continue;
      node.group.updateMatrixWorld(true);
      const p = node.group.getWorldPosition(new THREE.Vector3());
      rig.root.worldToLocal(p);
      wx += p.x * w; wy += p.y * w; wz += p.z * w;
      total += w;
    }
    if (total > 0) balance = [wx / total, wy / total, wz / total];
  }

  return {
    blockCount,
    volume,
    solidVolume,
    mass,
    density,
    extent,
    inertia,
    /** Centre of mass in the machine's own frame, or null without a rig. */
    balance,
    thrust,
    thrustToMass,
    legs: limbs,
    legBones: bones.leg,
    /** Total push in the leg bones, before mass is taken off it. */
    legTorque,
    /** 0.72..1.35: how much of a leg's worth each leg is actually worth. */
    legDrive,
    arms: bones.arm,
    faces: bones.face,
    customs: bones.custom,
    gait: gaitFor(limbs),
    /** Effective edge of the core cube, 0.25..4. */
    coreScale,
    /**
     * Hit points, before the equipment bonus that `loadout` carries.
     *
     * The core term was SQUARED, which made one slider worth more than
     * every other decision in the editor put together: a four-metre core
     * bought eight times the hit points of a normal machine, and the only
     * price was agility — which does not matter much when the thing you are
     * buying is ninety seconds of standing still and winning.
     *
     * ---- and then the two halves of the trade were measured against
     *      each other, which had never been done
     *
     * Across the twenty shipped machines, end to end:
     *
     *     durability      12.5x     what being heavy BUYS
     *     thrust/weight    3.1x     what being heavy COSTS
     *
     * The reward was four times the price. There was no number anywhere in
     * the game that made "light and quick" the better answer to anything,
     * which is a strange state for a game whose entire subject is the
     * machine you chose to build.
     *
     * Two things were wrong, and the second one is the interesting one:
     *
     *   1. `mass * 5` is LINEAR, so hit points tracked weight exactly while
     *      the cost of weight flattened out. Sub-linear now — the square
     *      root, near enough — so the tenth tonne is worth less than the
     *      first, which is how armour actually works.
     *
     *   2. The core term was not weak. It was CONSTANT. Every one of the
     *      twenty presets ships a 1x1x1 core, so `coreScale ** 1.4 * 60`
     *      evaluated to exactly 60 on all of them — an axis the roster
     *      never once demonstrates. Raising it to 90 makes it 16–58% of a
     *      machine's toughness instead of 4–50%, and three of the presets
     *      now vary the core so the axis can at least be SEEN. A number
     *      nothing exercises is a number nobody knows about.
     *
     * Across the roster it is now 5.1x of toughness against 4.2x of
     * mobility — the same trade read from either end, where it used to be
     * 12.5 against 3.1. A bare maximum core still lands near where it used
     * to (864 against 778), so the slider was not handed back its old power
     * on the way past.
     */
    durability: Math.round(40 + coreScale ** 1.4 * 90 + mass ** 0.55 * 20),
    /**
     * 0 = feather, 1 = siege frame. Drives drag, spool, turn rate and camera.
     *
     * This was `(mass - 2) / 26`, which SATURATES AT 28 TONNES — written when
     * the heaviest machine in the game weighed twenty. The roster now runs
     * from a four-tonne drone to a two-hundred-and-seventy-tonne siege
     * frame, and across the whole top half of it this number was pinned at
     * 1.00: a TITAN and a COLOSSUS three and a half times its weight were
     * telling every system downstream that they weighed the same. That is
     * why nothing big felt big.
     *
     * A cube root, not a line. Mass grows with the cube of size, so a linear
     * read of it spends its whole range on the first few machines and has
     * nothing left for the rest; the cube root turns mass back into
     * something proportional to how large the thing LOOKS, which is what a
     * player is actually judging it by.
     */
    weightClass: clamp01((Math.cbrt(mass) - 1.4) / (Math.cbrt(300) - 1.4)),
    agility: clamp01((thrustToMass - 18) / 42),
    /**
     * What this machine costs the renderer, which no budget counts.
     *
     * The limits are on blocks, bones, plates and voxel cells — everything
     * the DOCUMENT is made of. What the graphics card is handed is meshes,
     * and there is no relationship the builder can see: the largest legal
     * machine is 258 of them and 250,184 triangles, and four of those on a
     * field is a million triangles with a draw call each. All of it within
     * budget, because the budget has never counted this.
     *
     * Zero when there is no rig to ask — the stats are computed from the
     * document alone in plenty of places, and a missing figure is honest.
     */
    ...meshCost(rig),
    ...loadout,
    fighter,
    hoverHeight: fighter
      ? Math.max(loadout.hoverHeight, FIGHTER.hover + extent * FIGHTER.clear) : loadout.hoverHeight,
  };
}

/** What a core says it is, and "nothing in particular" if it says nothing. */
export function traitOf(core) { return core?.trait ?? CORE_TRAIT.PLAIN; }

/** Meshes and triangles in a built rig, or zeroes when there is no rig. */
function meshCost(rig) {
  if (!rig?.root?.traverse) return { meshCount: 0, triangleCount: 0 };
  let meshCount = 0;
  let triangleCount = 0;
  rig.root.traverse((o) => {
    if (!o.isMesh) return;
    meshCount++;
    const g = o.geometry;
    const verts = g?.index ? g.index.count : (g?.attributes?.position?.count ?? 0);
    triangleCount += verts / 3;
  });
  return { meshCount, triangleCount: Math.round(triangleCount) };
}

/**
 * Fold the equipped plates into the handful of numbers the rest of the game
 * asks about. Weapons stay as a list, because each plate is its own gun with
 * its own magazine; systems collapse into modifiers.
 *
 * GRAVITY is capped at one plate even if a malformed document carries two:
 * the rule is "one only", and a loader should not be able to break it.
 */
export function summariseEquipment(equips) {
  const weapons = [];
  let boostPlates = 0;
  let gravityPlates = 0;
  let floatPlates = 0;
  let circlePlates = 0;

  for (const p of equips) {
    const meta = EQUIP_META[p.equipType];
    if (!meta) continue;
    if (meta.category === 'weapon') { weapons.push(p); continue; }
    if (p.equipType === EQUIP.BOOST) boostPlates++;
    if (p.equipType === EQUIP.GRAVITY) gravityPlates++;
    if (p.equipType === EQUIP.FLOAT) floatPlates++;
    if (p.equipType === EQUIP.CIRCLE) circlePlates++;
  }

  const tankPlates = equips.filter((p) => p.equipType === EQUIP.TANK).length;
  const gravity = gravityPlates > 0;
  // What the rest of them come to before anything has happened. One of each:
  // a document with two in it is a document that did not come from here.
  const fitted = [...new Set(equips.map((p) => p.equipType))].map((k) => EQUIP_META[k])
    .filter((m) => m?.category === 'system');
  const always = standing(fitted);
  // Gravity and float are mutually exclusive when fitted, but a build loaded
  // from an older file could still carry both. Gravity is the one that says
  // "you do not leave the ground", so it wins.
  const floating = floatPlates > 0 && !gravity;
  return {
    equipCount: equips.length,
    weapons,
    weaponCount: weapons.length,
    boostPlates,
    gravityPlates: Math.min(1, gravityPlates),
    /** Dash impulse multiplier. Each plate is a small step, and they stack. */
    dashBonus: boostPlates * EQUIP_META[EQUIP.BOOST].dashBonus,
    tankPlates,
    /**
     * How big the energy tank is, as a multiple of the standard one.
     *
     * Everything that spends energy spends the same amount; a larger tank
     * just means each spend is a smaller share of it — and so is each
     * second of recharging.
     */
    energyCapacity: (1 + tankPlates * EQUIP_META[EQUIP.TANK].energyBonus) * always.tank,
    /** Sustained flight is off while a gravity plate is fitted. */
    noFly: gravity,
    /** Extra durability, as a fraction of base HP. */
    hpBonus: (1 + (gravity ? EQUIP_META[EQUIP.GRAVITY].hpBonus : 0)) * always.hull - 1,
    /** The plates it has that change it, as their rows. See Plates.js. */
    fitted: fitted.filter((m) => m.gives || m.during || m.versus || m.shot || m.does),
    floatPlates: Math.min(1, floatPlates),
    circlePlates,
    /** How far off the floor the machine rests. 0 means it stands on it. */
    hoverHeight: floating ? EQUIP_META[EQUIP.FLOAT].hover : 0,
  };
}

export function gaitFor(legs) {
  if (legs <= 0) return 'hover';
  if (legs === 1) return 'hop';
  if (legs === 2) return 'walk';
  return 'multileg';
}

/** Leg bones that have no leg bone above them: one per actual leg. */
export function countLimbs(assembly) {
  let n = 0;
  const hasLegAncestor = (part) => {
    let cur = part.parent ? assembly.get(part.parent) : null;
    while (cur) {
      if (cur.kind === 'bone' && cur.boneType === BONE.LEG) return true;
      cur = cur.parent ? assembly.get(cur.parent) : null;
    }
    return false;
  };
  assembly.walk((p) => {
    if (p.kind === 'bone' && p.boneType === BONE.LEG && !hasLegAncestor(p)) n++;
  });
  return n;
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// ============================================================
//  Presets — the editor ships with something already walking.
// ============================================================

/**
 * The machines that come with the game.
 *
 * They live in `Presets.js` — twenty of them across five size classes, and
 * a file of build recipes is a different kind of thing from the model they
 * are built with. Re-exported here because everything already asks Assembly
 * for them.
 */
export {
  PRESETS, PRESET_LIST, SIZE_CLASSES, presetsOfSize, starterParts,
} from './Presets.js';
