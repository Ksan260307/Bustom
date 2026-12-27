import * as THREE from 'three';
import { fxSprite, fxMask } from './Kit.js';
import { clamp01 } from '../zmf/math.js';
import { ringGeometry, ringTexture } from './Glow.js';
import { SIGN, Signs, Strokes } from './Light.js';

// ============================================================
//  Effects : the small, constant feedback a fight is made of.
//
//    muzzle flash   something left the barrel
//    impact         something arrived
//    dust           the machine is on the ground and moving
//    landing        a heavy machine just planted itself
//    fireball       something went off: flash, fire, smoke, a burnt floor
//    contact shadow where the machine is, relative to the floor
//
//  All of it is DECORATION. Nothing here is read back by the fight, and
//  every random number it draws comes from the presentation stream — so
//  throwing more sparks can never move a bullet. See FieldScene's two
//  Random instances.
//
//  Everything is pooled and built once. A muzzle flash that allocates is a
//  muzzle flash that stutters the first time each weapon is fired.
//
//  What burns is drawn by Light.js and made of two things: a POP, which is a
//  mark that opens and goes out where it was put, and a SPARK, which is a
//  line that flies. A hit, a shot, a cut and a blast are different handfuls
//  of the two. What does not burn — dust, smoke, soot — is still cards.
// ============================================================

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Dust is lit by the arena, not glowing: a cool grey reads as kicked-up floor. */
const DUST_COLOR = 0x9fb0c4;

/**
 * What each weapon looks like leaving the barrel.
 *
 * They all left it the same way: a small cone and a ball, in the colour of
 * the round. From in front of it, which is where it matters, a rifle that
 * takes a third of you and a gatling round that takes a hundredth were the
 * same event. `star` is the flare, in metres; `spikes` lines go forward
 * inside `open` of straight; and `rings` is what the heavy ones push ahead
 * of them: [which sign, how far down the barrel, how wide].
 */
const MUZZLE_LOOK = {
  beam: { star: 3.2, glow: 2.2, spikes: 5, open: 0.2, reach: 3.2, life: 0.15, rings: [[SIGN.RING, 0.9, 1.7]] },
  gatling: { star: 3.6, glow: 2.6, spikes: 3, open: 0.3, reach: 2.8, life: 0.06 },
  shot: { star: 3, glow: 2.6, spikes: 8, open: 0.34, reach: 2.4, life: 0.1 },
  spread: { star: 3, glow: 2.6, spikes: 14, open: 0.6, reach: 2.4, life: 0.12 },
  magnum: {
    star: 3.2, glow: 2.8, spikes: 9, open: 0.4, reach: 2.8, life: 0.18,
    rings: [[SIGN.HEX, 0.7, 1.6], [SIGN.HEX, 1.8, 1.0]],
  },
  sniper: {
    star: 3.4, glow: 2.6, spikes: 4, open: 0.05, reach: 6, life: 0.26,
    rings: [[SIGN.RING, 0.8, 1.6], [SIGN.RING, 2.6, 1.15], [SIGN.RING, 4.6, 0.75]],
  },
  missile: { star: 1.8, glow: 1.7, spikes: 6, open: 1.1, reach: 1.4, life: 0.12, smoke: 0.9 },
  grenade: { star: 2.4, glow: 2, spikes: 5, open: 0.4, reach: 1.6, life: 0.13, smoke: 0.6, rings: [[SIGN.RING, 0.5, 1.3]] },
  laser: {
    star: 3.6, glow: 3, spikes: 10, open: 0.5, reach: 2.6, life: 0.24,
    rings: [[SIGN.RING, 0.6, 1.9], [SIGN.RING, 2.6, 1.3]],
  },
  charge: {
    star: 3.8, glow: 3.2, spikes: 9, open: 0.3, reach: 3.4, life: 0.2,
    rings: [[SIGN.HEX, 0.7, 1.9], [SIGN.RING, 2.2, 1.35]],
  },
  pile: {
    star: 3.4, glow: 3.2, spikes: 14, open: 0.5, reach: 3.6, life: 0.2, smoke: 1.4,
    rings: [[SIGN.HEX, 0.4, 2.2], [SIGN.HEX, 2, 1.5], [SIGN.HEX, 3.6, 1]],
  },
  wave: { star: 2.4, glow: 2.6, spikes: 7, open: 0.8, reach: 2, life: 0.14, smoke: 0.8 },
  mine: { star: 1.4, glow: 1.4, spikes: 3, open: 0.6, reach: 1.2, life: 0.1, smoke: 0.5 },
  chakram: { star: 2, glow: 2, spikes: 5, open: 0.5, reach: 2, life: 0.12, rings: [[SIGN.RING, 0.4, 1.6]] },
  bouncer: { star: 2.6, glow: 2.4, spikes: 7, open: 0.55, reach: 2.2, life: 0.11, rings: [[SIGN.RING, 0.6, 1.2]] },
  cluster: {
    star: 2.8, glow: 2.4, spikes: 7, open: 0.4, reach: 2, life: 0.16, smoke: 1.3,
    rings: [[SIGN.RING, 0.6, 1.7]],
  },
  vortex: {
    star: 2.4, glow: 3, spikes: 6, open: 0.9, reach: 1.8, life: 0.2,
    rings: [[SIGN.RING, 0.5, 1.4], [SIGN.RING, 1.3, 1.9]],
  },
  anchor: { star: 1.8, glow: 1.7, spikes: 5, open: 0.2, reach: 2.6, life: 0.1, smoke: 0.5 },
  orbital: { star: 2, glow: 2.4, spikes: 0, open: 0.1, reach: 1, life: 0.2, rings: [[SIGN.HEX, 0.1, 1.5]] },
};
const PLAIN_MUZZLE = { star: 1.8, glow: 2, spikes: 3, open: 0.3, reach: 2, life: 0.075 };

/** Rounds that arrive with enough behind them to throw a ring. */
const RINGS_ON_HIT = new Set([
  'beam', 'magnum', 'sniper', 'laser', 'charge', 'pile', 'chakram', 'orbital',
]);

/**
 * A soft round blot, white in the middle and transparent at the rim.
 *
 * Built as raw pixels rather than drawn into a canvas: this runs in the
 * tests too, and a texture that needs a DOM is a module that cannot be
 * tested without one.
 */
function blobTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  const r = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
      // Flat in the middle, then off quickly: a linear falloff reads as a
      // ring rather than a blot.
      const a = d >= 1 ? 0 : (1 - d) ** 1.6;
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/**
 * A card that comes to the floor and does not go into it.
 *
 * Every one of these is a flat picture standing up, and most are started at
 * somebody's feet, so its lower half is under the ground and the ground cuts
 * it off along a ruler. One is a straight edge; the twenty behind a machine
 * at a run were a flight of steps. It thins out over the last of the way down
 * instead, by how high above the floor each bit of it is.
 */
function settle(mat) {
  const sits = { uFloor: { value: -1e5 }, uSoft: { value: 1 } };
  mat.userData.sits = sits;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sits);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vUp;')
      .replace('#include <project_vertex>',
        '#include <project_vertex>\nvUp = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',
        '#include <common>\nvarying float vUp;\nuniform float uFloor;\nuniform float uSoft;')
      .replace('#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.a *= smoothstep(0.0, uSoft, vUp - uFloor);');
  };
  mat.customProgramCacheKey = () => 'settled';
  return mat;
}

/** How much of a card's own height it takes to go from nothing to all there. */
const SETTLE = 0.36;

export class Effects {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./World.js').World} world
   */
  constructor(scene, world, {
    random = null, sparks = 420, pops = 128, puffs = 48, rings = 6, shadows = 10,
    glows = 30, marks = 12,
  } = {}) {
    this.scene = scene;
    this.world = world;
    this.random = random;

    this.group = new THREE.Group();
    this.group.name = 'effects';
    scene.add(this.group);

    this._owned = [];

    // ---- shared geometry
    this.ringGeo = ringGeometry();
    this.ringTex = ringTexture();
    this.quadGeo = new THREE.PlaneGeometry(1, 1);
    /**
     * The drawn blot, kept as the fallback.
     *
     * Everything below works without a single file: a puff is a soft circle,
     * exactly as it was. What the sprites add is the part arithmetic cannot
     * have — smoke with a shape rather than a radius.
     */
    this.blob = blobTexture();

    // ---- what burns: one draw for every line, one for every mark
    this.strokes = new Strokes(sparks);
    this.signs = new Signs(pops);
    this.group.add(this.strokes.mesh, this.signs.mesh);
    this.sparks = Array.from({ length: sparks }, () => ({
      at: new THREE.Vector3(), vel: new THREE.Vector3(), tint: new THREE.Color(),
      life: 0, maxLife: 1, wait: 0, width: 0.1, streak: 0.03, drag: 0, fall: 0, hot: 1,
    }));
    this.pops = Array.from({ length: pops }, () => ({
      at: new THREE.Vector3(), facing: new THREE.Vector3(), faces: false, tint: new THREE.Color(),
      kind: SIGN.GLOW, life: 0, maxLife: 1, wait: 0, from: 1, to: 1, peak: 1,
      form: 0, formTo: 0, roll: 0,
    }));
    /** Which way the last cut went, so that the next one comes back. */
    this._hand = 1;

    this.puffs = [];
    for (let i = 0; i < puffs; i++) this.puffs.push(this._makePuff());
    this.rings = [];
    for (let i = 0; i < rings; i++) this.rings.push(this._makeRing());
    /** The smoke off a machine that is losing. */
    this.plumes = [];
    for (let i = 0; i < Math.max(8, puffs >> 1); i++) this.plumes.push(this._makePlume());

    /**
     * Fire: loose cards of light, each wearing whichever picture it was
     * given when it was lit. They always have one, so swapping it is free.
     */
    this.glows = [];
    for (let i = 0; i < glows; i++) this.glows.push(this._makeGlow());
    /** What a blast leaves on the floor. */
    this.marks = [];
    for (let i = 0; i < marks; i++) this.marks.push(this._makeMark());
    /** The pictures, by what they are used for; the drawn blot until then. */
    this.maps = {
      fire: this.blob, flare: this.blob, spray: this.blob, smoke: this.blob, dirt: this.blob,
    };

    /** Contact shadows, handed out to machines and taken back. See `track`. */
    this.shadowPool = [];
    for (let i = 0; i < shadows; i++) this.shadowPool.push(this._makeShadow());
    /** @type {Map<object, THREE.Mesh>} machine -> its blot */
    this.shadows = new Map();

    this._cursor = {
      spark: 0, pop: 0, puff: 0, ring: 0, plume: 0, glow: 0, mark: 0,
    };
  }

  /** A number from the PRESENTATION stream, or an ordinary one. */
  _rand(a, b) {
    return this.random ? this.random.range(a, b) : a + Math.random() * (b - a);
  }

  _own(mat) { this._owned.push(mat); return mat; }

  // ---------------------------------------------------------- the pools

  /**
   * Take the shipped sprites, now that they have arrived.
   *
   * They land after the boot, and the pools are built at the boot. Rather
   * than wait for them — which would be a load screen for three megabytes —
   * the materials are simply told about them when they turn up.
   */
  useKit() {
    // The three painted OVER the frame rather than added to it take the
    // cut-out version: on black, each of these was a dark square.
    const smoke = fxMask('smoke');
    const blot = fxMask('blob');
    if (smoke) for (const p of this.puffs) { p.mat.map = smoke; p.mat.needsUpdate = true; }
    const trail = fxMask('plume');
    if (trail) for (const p of this.plumes) { p.mat.map = trail; p.mat.needsUpdate = true; }
    this.maps.fire = fxSprite('scorch') ?? this.maps.fire;
    this.maps.flare = fxSprite('flare') ?? this.maps.flare;
    this.maps.spray = fxSprite('spark') ?? this.maps.spray;
    this.maps.smoke = smoke ?? this.maps.smoke;
    this.maps.dirt = fxMask('dirt') ?? this.maps.dirt;
    const burnt = fxMask('scorch');
    if (burnt) for (const m of this.marks) { m.mat.map = burnt; m.mat.needsUpdate = true; }
    if (blot) {
      for (const mesh of this.shadowPool) {
        mesh.material.map = blot;
        mesh.material.needsUpdate = true;
      }
    }
    return this;
  }

  /** A single puff of kicked-up floor. Its own material, so it fades alone. */
  _makePuff() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: DUST_COLOR, map: this.blob, transparent: true, opacity: 0,
      depthWrite: false,
    }));
    settle(mat);
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return {
      mesh, mat, life: 0, maxLife: 1, spin: 0, roll: 0,
      vel: new THREE.Vector3(), from: 1, to: 2,
    };
  }

  /** One puff of the smoke a damaged machine trails. */
  _makePlume() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      // The drawn blot until a file turns up: with no map at all this is a
      // flat dark square, which is what a copy without the kit was showing.
      color: 0x2b3038, map: this.blob, transparent: true, opacity: 0,
      depthWrite: false,
    }));
    settle(mat);
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return {
      mesh, mat, life: 0, maxLife: 1, spin: 0, roll: 0,
      vel: new THREE.Vector3(), from: 1, to: 2,
    };
  }

  /** One card of light. */
  _makeGlow() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0xffffff, map: this.blob, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    settle(mat);
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return {
      mesh, mat, life: 0, maxLife: 1, wait: 0, spin: 0, roll: 0, peak: 1,
      vel: new THREE.Vector3(), from: 1, to: 2,
      hot: new THREE.Color(), cold: new THREE.Color(),
    };
  }

  /** A burn on the floor. */
  _makeMark() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0x050506, map: this.blob, transparent: true, opacity: 0, depthWrite: false,
      // It lies ON a floor, so it needs telling which of the two is in front.
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = -2;                   // and under the blot of whoever walks over it
    this.group.add(mesh);
    return { mesh, mat, life: 0, maxLife: 1 };
  }

  /** The ring a heavy landing throws out along the floor. */
  _makeRing() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: DUST_COLOR, map: this.ringTex, transparent: true, opacity: 0,
      depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    }));
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return { mesh, mat, life: 0, maxLife: 1, scale: 1 };
  }

  /** A soft blot for under a machine. */
  _makeShadow() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0x000000, map: this.blob, transparent: true, opacity: 0,
      depthWrite: false,
    }));
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;                   // under everything else on the floor
    this.group.add(mesh);
    return mesh;
  }

  _next(kind, pool) {
    const free = pool.find((s) => s.life <= 0);
    if (free) return free;
    // Nothing free: take the next in rotation, so a busy moment recycles
    // evenly instead of stamping on the same slot every time.
    this._cursor[kind] = (this._cursor[kind] + 1) % pool.length;
    return pool[this._cursor[kind]];
  }

  // ---------------------------------------------------------- what to show

  /** Open one mark where it is put, and let it go out. */
  _pop(kind, at, {
    from, to, life, tint, peak = 1, form = 0, formTo = form, roll = 0, facing = null, wait = 0,
  }) {
    const e = this._next('pop', this.pops);
    e.kind = kind;
    e.at.copy(at);
    e.faces = !!facing;
    if (facing) e.facing.copy(facing);
    e.tint.setHex(tint);
    e.life = life;
    e.maxLife = life;
    e.wait = wait;
    e.from = from;
    e.to = to;
    e.peak = peak;
    e.form = form;
    e.formTo = formTo;
    e.roll = roll;
    return e;
  }

  /**
   * Throw one line of light. It is as long as it is fast, so it is longest
   * as it leaves and has shrunk to a dot by the time it stops.
   */
  _spark(at, vel, {
    life, tint, width = 0.09, streak = 0.035, drag = 4, fall = 0, hot = 1, wait = 0,
  }) {
    const e = this._next('spark', this.sparks);
    e.at.copy(at);
    e.vel.copy(vel);
    e.tint.setHex(tint);
    e.life = life;
    e.maxLife = life;
    e.wait = wait;
    e.width = width;
    e.streak = streak;
    e.drag = drag;
    e.fall = fall;
    e.hot = hot;
    return e;
  }

  /** Somewhere within `open` of straight ahead, `out` and `ahead` both units. */
  _scatter(out, ahead, open) {
    out.set(this._rand(-1, 1), this._rand(-1, 1), this._rand(-1, 1));
    if (out.lengthSq() < 1e-8) out.copy(UP);
    return out.normalize().multiplyScalar(open).add(ahead).normalize();
  }

  /**
   * A round arrived here.
   *
   * `dir` is the way it was travelling, so the sparks come back OUT of the
   * surface rather than continuing through it — which is the whole
   * difference between a hit and a pass-through.
   *
   * @param {string|null} type     what fired it: the heavy ones throw a ring
   * @param {number|null} barrier  the colour of the barrier that stopped it, if
   *   one did. A shot into a barrier and a shot into armour looked the same,
   *   and only one of the two is worth going on with.
   * @param {number|null} armour   the colour of the machine it went into. Bits
   *   of it come off, and a white core says this one was not the floor.
   */
  impact(at, dir = null, {
    scale = 1, color = 0xffffff, life = 0.24, type = null, barrier = null, armour = null,
  } = {}) {
    // The spray is centred on the way back out, opened into a wide cone.
    _dir.copy(dir ?? UP);
    if (_dir.lengthSq() < 1e-8) _dir.copy(UP); else _dir.normalize().negate();
    const roll = this._rand(-0.5, 0.5);
    this._pop(SIGN.FLARE, at, {
      from: scale * 0.9, to: scale * 1.9, life: life * 0.7, tint: color, form: 0.6, roll,
    });
    // It lights up what it went into, for as long as it takes to notice.
    this._pop(SIGN.GLOW, at, {
      from: scale * 1.9, to: scale * 1.2, life: 0.1, tint: color, peak: 0.6,
    });
    // And past a certain weight it bursts: straight lines out of the middle of
    // it, all there at once, and stopped.
    for (let i = 0, burst = Math.min(9, Math.round((scale - 1.6) * 4)); i < burst; i++) {
      this._scatter(_v2, _dir, 2.6);
      this._spark(at, _v2.multiplyScalar(scale * this._rand(26, 44)), {
        life: 0.15, tint: color, width: 0.07 * scale, streak: 0.04, drag: 13, hot: 1,
      });
    }
    if (barrier !== null) {
      this._pop(SIGN.HEX, at, {
        from: scale * 0.5, to: scale * 2.1, life: life * 1.5, tint: barrier,
        form: 0.2, formTo: 0.05, facing: _dir, roll,
      });
    } else if (RINGS_ON_HIT.has(type)) {
      this._pop(SIGN.RING, at, {
        from: scale * 0.3, to: scale * 2.2, life: life * 1.3, tint: color,
        form: 0.22, formTo: 0.05, facing: _dir,
      });
    }
    if (armour !== null && barrier === null) {
      this._pop(SIGN.FLARE, at, {
        from: scale * 1.7, to: scale * 0.7, life: 0.07, tint: 0xffffff, form: 0.85, roll: roll + 0.78,
      });
      // Short, wide and slow to stop: lumps, where the sparks are lines.
      for (let i = 0, n = Math.min(9, Math.round(1 + scale * 4)); i < n; i++) {
        this._scatter(_v2, _dir, 1.1);
        _v2.y += 0.35;
        this._spark(at, _v2.multiplyScalar(this._rand(6, 13) * (0.6 + scale * 0.4)), {
          life: this._rand(0.35, 0.7), tint: armour, width: 0.1 + 0.07 * scale,
          streak: 0.014, drag: 1.1, fall: 24, hot: 0.12,
        });
      }
    }
    const n = Math.min(14, Math.round(4 + scale * 5));
    for (let i = 0; i < n; i++) {
      this._scatter(_v2, _dir, 0.85);
      this._spark(at, _v2.multiplyScalar(this._rand(9, 24) * (0.5 + scale * 0.5)), {
        life: life * this._rand(0.7, 1.5), tint: color, width: 0.05 + 0.045 * scale, fall: 9, hot: 0.85,
      });
    }
    return this;
  }

  /**
   * Something a round did that was not hitting anybody: see `mark` in
   * Weapons.js for who says so, and Rounds.js for when.
   */
  mark({ kind, position: at, scale, color, dir }) {
    const ahead = _dir.copy(dir ?? UP);
    if (kind === 'dust') {
      this.dust(at, _v.copy(ahead).multiplyScalar(3), { scale, life: 0.55 });
      return this;
    }
    if (kind === 'puff') {
      this._pop(SIGN.GLOW, at, { from: scale * 1.6, to: scale * 0.5, life: 0.2, tint: color, peak: 0.6 });
      this.dust(at, null, { scale, life: 0.4 });
      return this;
    }
    // All of them are a ring at least: across the way it was going.
    this._pop(SIGN.RING, at, {
      from: scale * 0.35, to: scale * 1.5, life: 0.26, tint: color, form: 0.2, formTo: 0.03, facing: ahead,
    });
    if (kind === 'ring') return this;
    if (kind === 'pillar') return this._pillar(at, scale, color);
    this._pop(SIGN.FLARE, at, {
      from: scale * 1.5, to: scale * 2.6, life: 0.16, tint: color, form: 0.7, roll: this._rand(-0.4, 0.4),
    });
    const n = kind === 'burst' ? 16 : 12;
    for (let i = 0; i < n; i++) {
      this._scatter(_v2, ahead, kind === 'burst' ? 6 : 1.4);
      this._spark(at, _v2.multiplyScalar(scale * this._rand(9, 24)), {
        life: this._rand(0.16, 0.4), tint: i % 3 ? color : 0xffffff, width: 0.07 + scale * 0.045,
        streak: 0.045, drag: 5, fall: 14, hot: 0.9,
      });
    }
    this.dust(at, _v.copy(ahead).multiplyScalar(2), { scale: scale * 1.1, life: 0.6 });
    return this;
  }

  /** Light has come down here from a long way up, `wide` metres to either side. */
  _pillar(at, wide, color) {
    this._pop(SIGN.FLARE, _v2.copy(at).setY(at.y + 1), {
      from: wide * 1.6, to: wide * 3.6, life: 0.24, tint: color, form: 0.8,
    });
    _v2.copy(at).setY(at.y + 0.09);
    for (let i = 0; i < 2; i++) {
      this._pop(SIGN.RING, _v2, {
        from: wide * 0.8, to: wide * (2.9 + i), life: 0.36 + i * 0.16, tint: color, form: 0.09, formTo: 0.014,
        facing: UP, wait: i * 0.05,
      });
    }
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + this._rand(-0.1, 0.1);
      const out = this._rand(0.5, 1);
      _v.set(Math.cos(a) * wide * out, 0.2, Math.sin(a) * wide * out).add(at);
      _v2.set(Math.cos(a) * this._rand(4, 16), this._rand(14, 46), Math.sin(a) * this._rand(4, 16));
      this._spark(_v, _v2, {
        life: this._rand(0.3, 0.7), tint: i % 3 ? color : 0xffffff, width: 0.16, streak: 0.05, drag: 2.6, fall: 26, hot: 0.9,
      });
      if (i % 4 === 0) this.dust(_v, _v2.setY(1).multiplyScalar(0.5), { scale: 1.9, life: 0.8 });
    }
    this.scorch(at, wide * 0.55);
    return this;
  }

  /**
   * A blade went through here.
   *
   * The one weapon you have to be in reach to use, so it gets the one shape
   * nothing else has: a crescent, thrown right across whatever it went
   * through, drawn from one end to the other the way it was swung. The next
   * comes back the other way, because the arm does.
   */
  slash(at, dir = null, { scale = 1, color = 0xffffff, life = 0.2 } = {}) {
    _v.copy(dir ?? UP);
    const pitch = _v.lengthSq() > 1e-8 ? Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) : 0;
    this._hand = -this._hand;
    // Facing the camera, with the way the blade went as a roll. Turned to
    // lie along the cut it would be edge-on from exactly the angle the
    // player usually has.
    const roll = (this._hand > 0 ? 0 : Math.PI) + pitch + this._rand(0.25, 0.8) * this._hand;
    return this._pop(SIGN.CUT, at, {
      from: scale * 1.25, to: scale * 1.5, life, tint: color, form: 0, formTo: 1, roll,
    });
  }

  /**
   * A machine that is losing, saying so.
   *
   * Damage was legible from the bar and from nothing else: two machines at
   * a hundred and at fifteen per cent looked identical from across an
   * arena, so there was no reading the fight without reading the interface.
   */
  plume(at, drift = null, { scale = 1, life = 1.1 } = {}) {
    const e = this._next('plume', this.plumes);
    e.life = life * this._rand(0.8, 1.2);
    e.maxLife = e.life;
    e.from = scale * this._rand(0.4, 0.7);
    e.to = e.from * this._rand(2.6, 4.0);
    e.spin = this._rand(-1.2, 1.2);
    e.roll = this._rand(0, Math.PI * 2);
    e.mesh.position.copy(at);
    this._sit(e, at);
    e.vel.set(this._rand(-0.4, 0.4), this._rand(1.1, 2.2), this._rand(-0.4, 0.4));
    if (drift) e.vel.addScaledVector(drift, 0.25);
    e.mesh.visible = true;
    return e;
  }

  /** Light one card. Everything a fireball is made of goes through here. */
  _glow(at, map, {
    from, to, life, peak = 1, hot = 0xffffff, cold = 0xff5a1c, wait = 0, vel = null, spin = 0,
  }) {
    const e = this._next('glow', this.glows);
    e.life = life;
    e.maxLife = life;
    e.wait = wait;
    e.from = from;
    e.to = to;
    e.peak = peak;
    e.hot.setHex(hot);
    e.cold.setHex(cold);
    e.spin = spin;
    e.roll = this._rand(0, Math.PI * 2);
    e.mat.map = map;
    e.mat.opacity = 0;
    e.mesh.position.copy(at);
    this._sit(e, at);
    if (vel) e.vel.copy(vel); else e.vel.set(0, 0, 0);
    e.mesh.visible = false;                  // lit by the next step, not by this one
    return e;
  }

  /**
   * Something went off.
   *
   * It was two spheres and a hoop. Fire is not a shape, it is a sequence: a
   * flash that is over before you can look at it, a body that boils outward
   * and goes from white through orange to nothing, sparks that leave ahead
   * of it, smoke that is still climbing when the rest has gone, and a burnt
   * floor. `cook` adds the ones that go off late — what a machine full of
   * ammunition does and a single grenade does not.
   *
   * @param {THREE.Vector3} at
   * @param {{scale?: number, cook?: number, color?: number}} [opts]
   *   `scale` is the radius of the body of it, in metres
   */
  fireball(at, { scale = 2, cook = 0, color = 0xff7a26 } = {}) {
    const rush = 0.9 + 0.25 * Math.min(2, scale / 3);     // big ones are slower
    // The edge of it first: a flare you cannot look at, a ring outrunning the
    // fire, another along the floor, and splinters of it going everywhere.
    this._pop(SIGN.FLARE, at, {
      from: scale * 2.2, to: scale * 4.4, life: 0.2 * rush, tint: color, form: 0.7, roll: this._rand(-0.3, 0.3),
    });
    this._pop(SIGN.RING, at, {
      from: scale * 0.5, to: scale * 2.7, life: 0.34 * rush, tint: color, form: 0.06, formTo: 0.014,
    });
    // The one on the floor opens in step with it. A sphere of pressure meets
    // a floor in a circle as wide as itself, and the two of them drawn
    // together are a dome standing on the ground rather than a hoop cut off.
    const floor = this._floorAt(at) + 0.08;
    if (at.y - floor < scale * 1.2) {
      _v2.set(at.x, floor, at.z);
      this._pop(SIGN.RING, _v2, {
        from: scale * 0.5, to: scale * 2.65, life: 0.34 * rush, tint: color, form: 0.06, formTo: 0.014,
        facing: UP, peak: 0.8,
      });
    }
    for (let i = 0, n = Math.min(22, Math.round(10 + scale * 3)); i < n; i++) {
      this._scatter(_v2, UP, 2.4);
      this._spark(at, _v2.multiplyScalar(scale * this._rand(7, 19)), {
        life: this._rand(0.3, 0.75) * rush, tint: i % 3 ? color : 0xffe2a8,
        width: 0.05 + scale * 0.03, streak: 0.05, drag: 3.2, fall: 16, hot: 0.9,
      });
    }
    this._glow(at, this.maps.flare, {
      from: scale * 3.2, to: scale * 5, life: 0.16 * rush, peak: 1, hot: 0xfff4dd, cold: 0xffb060,
    });
    this._glow(at, this.maps.spray, {
      from: scale * 1.2, to: scale * 4.2, life: 0.3 * rush, peak: 0.8, hot: 0xffffff, cold: color,
    });
    for (let i = 0; i < 4; i++) {
      _v.set(this._rand(-1, 1), this._rand(-0.3, 1), this._rand(-1, 1));
      _v2.copy(at).addScaledVector(_v, scale * 0.35);
      this._glow(_v2, this.maps.fire, {
        from: scale * this._rand(0.7, 1.1),
        to: scale * this._rand(2.0, 2.9),
        life: this._rand(0.32, 0.55) * rush,
        peak: 0.85,
        hot: 0xffe2a8,
        cold: i % 2 ? color : 0xc22a0c,
        wait: i * 0.03,
        vel: _v.multiplyScalar(scale * 1.4),
        spin: this._rand(-1.6, 1.6),
      });
    }
    for (let i = 0; i < cook; i++) {
      _v.set(this._rand(-1, 1), this._rand(-0.4, 0.9), this._rand(-1, 1));
      _v2.copy(at).addScaledVector(_v, scale * 0.9);
      const wait = 0.16 + i * this._rand(0.1, 0.17);
      this._glow(_v2, this.maps.fire, {
        from: scale * 0.4, to: scale * this._rand(1.3, 1.8), life: 0.3, peak: 0.9,
        hot: 0xffffff, cold: color, wait, spin: this._rand(-2, 2),
      });
    }
    for (let i = 0; i < 4; i++) {
      _v2.set(this._rand(-1, 1), this._rand(0, 1), this._rand(-1, 1))
        .multiplyScalar(scale * 0.5).add(at);
      this.plume(_v2, null, { scale: scale * 0.95, life: 1.3 + scale * 0.12 });
    }
    this.scorch(at, scale);
    return this;
  }

  /** Burn whatever is under this point, if it is near enough to be burnt. */
  scorch(at, scale = 1) {
    const floor = this._floorAt(at);
    const height = at.y - floor;
    if (height > scale * 1.6 || this.world?.weightless) return null;
    const e = this._next('mark', this.marks);
    e.life = 14;
    e.maxLife = 14;
    e.mesh.position.set(at.x, floor + 0.02, at.z);
    e.mesh.rotation.z = this._rand(0, Math.PI * 2);
    // Fainter from further up, which is how far up it was.
    e.peak = 0.72 * (1 - clamp01(height / (scale * 1.6)) * 0.6);
    e.mesh.scale.setScalar(scale * this._rand(2.6, 3.4));
    e.mat.opacity = e.peak;
    e.mesh.visible = true;
    return e;
  }

  /**
   * A tower has come down here: dust all the way round its foot, and grit
   * thrown up out of it.
   */
  collapse(box) {
    const w = (box.max.x - box.min.x + box.max.z - box.min.z) / 4;
    const h = box.max.y - box.min.y;
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this._rand(-0.25, 0.25);
      _v.set(Math.cos(a), 0, Math.sin(a));
      _v2.set(cx, box.min.y + h * this._rand(0, 0.45), cz).addScaledVector(_v, w * 0.9);
      this.dust(_v2, _v.multiplyScalar(this._rand(5, 11)), {
        scale: Math.max(1.6, w * this._rand(0.7, 1.1)), life: this._rand(1.1, 1.9),
      });
    }
    for (let i = 0; i < 4; i++) {
      _v2.set(cx, box.min.y + h * this._rand(0.2, 0.9), cz);
      this.dust(_v2, null, { scale: Math.max(1.4, w * 0.9), life: 0.9, map: 'dirt' });
    }
    return this;
  }

  /** Tell a card what it is standing on. See `settle`. */
  _sit(e, at) { e.mat.userData.sits.uFloor.value = this._floorAt(at); }

  /** The top of whatever is under this point. */
  _floorAt(p) {
    // A little above it, so standing exactly ON a roof counts as over it.
    return this.world?.surfaceAt?.(p.x, p.z, p.y + 0.3)
      ?? this.world?.groundHeight?.(p.x, p.z) ?? 0;
  }

  /**
   * Something left the barrel here, pointing that way.
   *
   * Two kinds of thing rather than one, because a muzzle flash has to read
   * from behind the gun, where the player is, AND from the side, where
   * everyone else is: the flare faces whoever is looking, and the lines and
   * the rings know which way the barrel went.
   */
  muzzle(at, dir, { scale = 1, color = 0xffffff, type = null } = {}) {
    const look = MUZZLE_LOOK[type] ?? PLAIN_MUZZLE;
    _dir.copy(dir ?? FORWARD);
    if (_dir.lengthSq() < 1e-8) _dir.copy(FORWARD);
    _dir.normalize();
    // Bigger than the gun and round it on every side: more often than not the
    // gun is behind the machine that is holding it, and what is left to see of
    // a shot from there is the light of it, coming round the edges.
    this._pop(SIGN.GLOW, at, {
      from: scale * look.glow, to: scale * look.glow * 0.6, life: look.life, tint: color, peak: 0.5,
    });
    this._pop(SIGN.FLARE, at, {
      from: scale * look.star, to: scale * look.star * 0.55, life: look.life, tint: color,
      form: 0.45, roll: this._rand(-0.4, 0.4),
    });
    for (const [kind, ahead, wide] of look.rings ?? []) {
      _v2.copy(at).addScaledVector(_dir, ahead * scale);
      this._pop(kind, _v2, {
        from: wide * scale * 0.35, to: wide * scale, life: look.life * 1.25, wait: ahead * 0.008,
        tint: color, form: 0.24, formTo: 0.05, facing: _dir,
      });
    }
    // Thrown forward and stopped almost at once: they are the shape of the
    // flash, not something that goes anywhere.
    const speed = (look.reach * scale) / 0.04;
    for (let i = 0; i < look.spikes; i++) {
      this._scatter(_v2, _dir, look.open);
      this._spark(at, _v2.multiplyScalar(speed * this._rand(0.6, 1)), {
        life: look.life, tint: color, width: 0.17 * scale, streak: 0.04, drag: 14, hot: 1,
      });
    }
    if (look.smoke) this.dust(at, null, { scale: look.smoke * scale, life: 0.45 });
    return this;
  }

  /**
   * One puff of dust at `at`, drifting along `drift`.
   *
   * It grows and fades rather than travelling far: dust that travels reads
   * as smoke, and smoke reads as damage.
   */
  dust(at, drift = null, { scale = 1, life = 0.5, map = 'smoke' } = {}) {
    const e = this._next('puff', this.puffs);
    e.mat.map = this.maps[map];
    e.life = life * this._rand(0.75, 1.25);
    e.maxLife = e.life;
    e.from = scale * this._rand(0.5, 0.8);
    e.to = e.from * this._rand(2.2, 3.4);
    e.spin = this._rand(-2.4, 2.4);
    e.roll = this._rand(0, Math.PI * 2);
    e.mesh.position.copy(at);
    this._sit(e, at);
    e.mesh.position.y += 0.04;
    e.vel.set(this._rand(-0.6, 0.6), this._rand(0.5, 1.6), this._rand(-0.6, 0.6));
    if (drift) e.vel.addScaledVector(drift, 0.35);
    e.mesh.visible = true;
    return e;
  }

  /**
   * A machine planted itself here: a ring along the floor, and a skirt of
   * dust thrown outward from the feet.
   */
  landing(at, { scale = 1, power = 1 } = {}) {
    const r = this._next('ring', this.rings);
    r.life = 0.42;
    r.maxLife = 0.42;
    r.scale = scale * (0.8 + power * 1.4);
    // Whatever it landed ON. A machine coming down on a roof threw its ring
    // out along the street, twenty metres under its feet.
    const floor = this._floorAt(at) + 0.06;
    r.mesh.position.set(at.x, floor, at.z);
    r.mesh.visible = true;

    const n = Math.round(4 + power * 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this._rand(-0.3, 0.3);
      _v.set(Math.cos(a), 0, Math.sin(a));
      _v2.set(at.x, floor, at.z).addScaledVector(_v, scale * this._rand(0.4, 1.0));
      this.dust(_v2, _v.multiplyScalar(4 * power), { scale: scale * 0.8, life: 0.65 });
    }
    return r;
  }

  // ---------------------------------------------------------- shadows

  /**
   * Give every live machine a blot on the floor beneath it, and take the
   * blots back from the ones that have gone.
   *
   * The arena already casts real shadows from the key light, but a shadow
   * thrown thirty metres sideways cannot answer the question a machine in
   * the air keeps asking: how far above the floor am I? The blot sits
   * directly underneath, and spreads and fades with height — so the
   * altitude is legible from the shadow alone, which is what makes landing
   * on top of something possible.
   */
  track(machines) {
    for (const [robot, mesh] of this.shadows) {
      if (robot.alive && machines.includes(robot)) continue;
      mesh.visible = false;
      mesh.material.opacity = 0;
      this.shadowPool.push(mesh);
      this.shadows.delete(robot);
    }
    for (const robot of machines) {
      if (!robot?.alive) continue;
      let mesh = this.shadows.get(robot);
      if (!mesh) {
        mesh = this.shadowPool.pop();
        if (!mesh) continue;          // more machines than blots: the last ones go without
        this.shadows.set(robot, mesh);
      }
      const foot = robot.position.y - (robot.body?.rideHeight ?? 0);
      _v.set(robot.position.x, foot + 0.5, robot.position.z);
      const groundY = this._floorAt(_v);
      const height = Math.max(0, foot - groundY);
      // Spread and fade together, so the blot dies out rather than shrinking
      // to a dot: a machine twenty metres up has no contact to show.
      const up = clamp01(height / 22);
      const width = Math.max(1, (robot.hitRadius ?? 1) * 4.4) * (1 + up * 1.9);
      mesh.position.set(robot.position.x, groundY + 0.03, robot.position.z);
      mesh.scale.set(width, width, 1);
      mesh.material.opacity = 0.52 * (1 - up) ** 2;
      mesh.visible = mesh.material.opacity > 0.01;
    }
    return this;
  }

  // ---------------------------------------------------------- per frame

  update(dt) {
    const g = (this.world?.gravity ?? 22) * 0.12;   // dust barely notices gravity

    for (const e of this.sparks) {
      if (e.life <= 0) continue;
      if (e.wait > 0) { e.wait -= dt; continue; }
      e.life -= dt;
      e.vel.multiplyScalar(Math.max(0, 1 - e.drag * dt));
      e.vel.y -= e.fall * dt;
      e.at.addScaledVector(e.vel, dt);
    }
    for (const e of this.pops) {
      if (e.life <= 0) continue;
      if (e.wait > 0) e.wait -= dt; else e.life -= dt;
    }

    for (const p of this.plumes) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; p.mat.opacity = 0; continue; }
      const t = 1 - clamp01(p.life / p.maxLife);
      // Smoke rises: no gravity on it, and it slows as it spreads.
      p.vel.multiplyScalar(1 - 1.1 * dt);
      p.mesh.position.addScaledVector(p.vel, dt);
      p.roll += p.spin * dt;
      const k = p.from + (p.to - p.from) * t;
      p.mesh.scale.set(k, k, 1);
      p.mat.userData.sits.uSoft.value = k * SETTLE;
      p.mat.opacity = clamp01(t / 0.2) * (1 - t) ** 1.5 * 0.55;
    }

    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.mesh.visible = false; p.mat.opacity = 0; continue; }
      const t = 1 - clamp01(p.life / p.maxLife);
      p.vel.y -= g * dt;
      p.vel.x *= 1 - 2.2 * dt;
      p.vel.z *= 1 - 2.2 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.roll += p.spin * dt;
      const k = p.from + (p.to - p.from) * t;
      p.mesh.scale.set(k, k, 1);
      p.mat.userData.sits.uSoft.value = k * SETTLE;
      // It spreads up and out, not down: left where it started, a puff three
      // times the size it was had grown mostly into the ground.
      const { uFloor } = p.mat.userData.sits;
      p.mesh.position.y = Math.max(p.mesh.position.y, uFloor.value + k * 0.3);
      // Up quickly, out slowly: a puff that fades IN reads as a puff rather
      // than as a sprite being switched on.
      p.mat.opacity = clamp01(t / 0.15) * (1 - t) ** 1.6 * 0.5;
    }

    for (const e of this.glows) {
      if (e.life <= 0) continue;
      if (e.wait > 0) { e.wait -= dt; continue; }
      e.life -= dt;
      if (e.life <= 0) { e.mesh.visible = false; e.mat.opacity = 0; continue; }
      const t = 1 - clamp01(e.life / e.maxLife);
      e.mesh.visible = true;
      e.vel.multiplyScalar(1 - 2.5 * dt);
      e.mesh.position.addScaledVector(e.vel, dt);
      e.roll += e.spin * dt;
      // Most of the way open almost at once: an explosion that grows at a
      // steady rate is a balloon.
      const k = e.from + (e.to - e.from) * (1 - (1 - t) ** 3);
      e.mesh.scale.set(k, k, 1);
      e.mat.userData.sits.uSoft.value = k * SETTLE;
      e.mat.color.copy(e.hot).lerp(e.cold, clamp01(t * 1.7));
      e.mat.opacity = e.peak * (1 - t) ** 1.7;
    }

    for (const m of this.marks) {
      if (m.life <= 0) continue;
      m.life -= dt;
      if (m.life <= 0) { m.mesh.visible = false; m.mat.opacity = 0; continue; }
      m.mat.opacity = m.peak * clamp01(m.life / 5);
    }

    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) { r.mesh.visible = false; continue; }
      const t = 1 - clamp01(r.life / r.maxLife);
      r.mesh.scale.setScalar(r.scale * (0.9 + t * 1.6));
      r.mat.opacity = (1 - t) ** 1.8 * 0.4;
    }
    return this;
  }

  /** Write out everything that burns. Once per displayed frame. */
  draw() {
    const { strokes, signs } = this;
    strokes.begin();
    for (const e of this.sparks) {
      if (e.life <= 0 || e.wait > 0) continue;
      const left = e.life / e.maxLife;
      _v.copy(e.at).addScaledVector(e.vel, -e.streak);
      strokes.add(_v, e.at, e.tint, e.width * (0.5 + 0.5 * left), Math.min(1, left * 2), e.hot);
    }
    strokes.end();
    signs.begin();
    for (const e of this.pops) {
      if (e.life <= 0 || e.wait > 0) continue;
      const t = 1 - e.life / e.maxLife;
      // Most of the way open almost at once, like everything else that goes
      // off, and then only getting fainter.
      const open = 1 - (1 - t) ** 3;
      signs.add(
        e.kind, e.at, e.tint, e.from + (e.to - e.from) * open,
        e.peak * (e.kind === SIGN.CUT ? Math.min(1, (1 - t) * 2.5) : (1 - t) ** 1.5),
        e.form + (e.formTo - e.form) * open, e.roll, e.faces ? e.facing : null,
      );
    }
    signs.end();
    return this;
  }

  /**
   * Turn the dust to face the camera. Output only, and the reason the
   * puffs are quads at all: a flat sprite seen edge-on is not there.
   */
  faceCamera(camera) {
    camera.getWorldQuaternion(_q);
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.mesh.quaternion.copy(_q);
      p.mesh.rotateZ(p.roll);
    }
    // Smoke, the same.
    for (const p of this.plumes) {
      if (p.life <= 0) continue;
      p.mesh.quaternion.copy(_q);
      p.mesh.rotateZ(p.roll);
    }
    for (const e of this.glows) {
      if (e.life <= 0) continue;
      e.mesh.quaternion.copy(_q);
      e.mesh.rotateZ(e.roll);
    }
    return this;
  }

  get liveCount() {
    let n = 0;
    for (const e of this.sparks) if (e.life > 0) n++;
    for (const e of this.pops) if (e.life > 0) n++;
    for (const p of this.puffs) if (p.life > 0) n++;
    for (const r of this.rings) if (r.life > 0) n++;
    for (const p of this.plumes) if (p.life > 0) n++;
    for (const e of this.glows) if (e.life > 0) n++;
    for (const m of this.marks) if (m.life > 0) n++;
    return n;
  }

  clear() {
    for (const e of [...this.sparks, ...this.pops]) e.life = 0;
    this.draw();
    for (const p of this.puffs) { p.life = 0; p.mesh.visible = false; p.mat.opacity = 0; }
    for (const r of this.rings) { r.life = 0; r.mesh.visible = false; }
    for (const p of this.plumes) { p.life = 0; p.mesh.visible = false; p.mat.opacity = 0; }
    for (const e of [...this.glows, ...this.marks]) {
      e.life = 0; e.mesh.visible = false; e.mat.opacity = 0;
    }
    for (const [robot, mesh] of [...this.shadows]) {
      mesh.visible = false;
      mesh.material.opacity = 0;
      this.shadowPool.push(mesh);
      this.shadows.delete(robot);
    }
    return this;
  }

  dispose() {
    this.clear();
    for (const m of this._owned) m.dispose();
    this.strokes.dispose();
    this.signs.dispose();
    this.ringGeo.dispose();
    this.quadGeo.dispose();
    this.blob.dispose();
    this.ringTex.dispose();
    this.group.removeFromParent();
  }
}
