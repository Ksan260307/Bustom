import * as THREE from 'three';
import { fxSprite, fxMask } from './Kit.js';
import { clamp01 } from '../zmf/math.js';
import { ringGeometry, ringTexture } from './Glow.js';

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
// ============================================================

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

/** Dust is lit by the arena, not glowing: a cool grey reads as kicked-up floor. */
const DUST_COLOR = 0x9fb0c4;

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

export class Effects {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./World.js').World} world
   */
  constructor(scene, world, {
    random = null, impacts = 10, muzzles = 10, puffs = 48, rings = 6, shadows = 10,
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
    this.flashGeo = new THREE.IcosahedronGeometry(1, 1);
    /** A streak lying along +Z, so a scale is (thickness, thickness, length). */
    this.streakGeo = new THREE.BoxGeometry(1, 1, 1);
    this.coneGeo = new THREE.ConeGeometry(1, 1, 10, 1, true);
    this.coneGeo.rotateX(-Math.PI / 2);      // opens along +Z
    this.coneGeo.translate(0, 0, 0.5);
    this.ringGeo = ringGeometry();
    this.ringTex = ringTexture();
    this.quadGeo = new THREE.PlaneGeometry(1, 1);
    /**
     * The drawn blot, kept as the fallback.
     *
     * Everything below works without a single file: a flash is a ball of
     * shaded geometry and a puff is a soft circle, exactly as they were.
     * What the sprites add is the part geometry cannot have — a muzzle
     * flash with fingers in it, smoke with a shape rather than a radius.
     */
    this.blob = blobTexture();
    /** Cards, one per burst, that carry a photograph of the effect. */
    this.cards = [];

    this.impacts = [];
    for (let i = 0; i < impacts; i++) this.impacts.push(this._makeImpact());
    this.muzzles = [];
    for (let i = 0; i < muzzles; i++) this.muzzles.push(this._makeMuzzle());
    this.puffs = [];
    for (let i = 0; i < puffs; i++) this.puffs.push(this._makePuff());
    this.rings = [];
    for (let i = 0; i < rings; i++) this.rings.push(this._makeRing());
    /** Blade arcs, and the smoke off a machine that is losing. */
    this.slashes = [];
    for (let i = 0; i < 6; i++) this.slashes.push(this._makeSlash());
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
      impact: 0, muzzle: 0, puff: 0, ring: 0, slash: 0, plume: 0, glow: 0, mark: 0,
    };
  }

  /** A number from the PRESENTATION stream, or an ordinary one. */
  _rand(a, b) {
    return this.random ? this.random.range(a, b) : a + Math.random() * (b - a);
  }

  _own(mat) { this._owned.push(mat); return mat; }

  // ---------------------------------------------------------- the pools

  /**
   * One arrival: a flash, and a handful of streaks thrown back out of it.
   *
   * Every piece shares ONE material, so the whole burst takes one colour
   * and one fade. That is what lets a hit be tinted by the round that made
   * it without paying for a material per spark.
   */
  _makeImpact() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const group = new THREE.Group();
    group.visible = false;
    const flash = new THREE.Mesh(this.flashGeo, mat);
    flash.frustumCulled = false;
    group.add(flash);
    const streaks = [];
    for (let i = 0; i < 7; i++) {
      const mesh = new THREE.Mesh(this.streakGeo, mat);
      mesh.frustumCulled = false;
      group.add(mesh);
      streaks.push({ mesh, dir: new THREE.Vector3(0, 1, 0), speed: 1, len: 1 });
    }
    const card = this._makeCard('spark', mat);
    group.add(card);
    this.group.add(group);
    return { group, mat, flash, streaks, card, life: 0, maxLife: 1, scale: 1 };
  }

  /**
   * One departure: a stubby cone down the barrel, and a bright core at the
   * mouth of it.
   *
   * Two shapes rather than one, because a muzzle flash has to read from
   * behind the gun (where the player is) AND from the side (where everyone
   * else is). A cone alone all but vanishes when you are looking down it,
   * which is exactly the angle the player has.
   */
  _makeMuzzle() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const group = new THREE.Group();
    group.visible = false;
    const cone = new THREE.Mesh(this.coneGeo, mat);
    const core = new THREE.Mesh(this.flashGeo, mat);
    cone.frustumCulled = false;
    core.frustumCulled = false;
    group.add(cone, core);
    const card = this._makeCard('muzzle', mat);
    group.add(card);
    this.group.add(group);
    return { group, mat, cone, core, card, life: 0, maxLife: 1, scale: 1 };
  }

  /**
   * A flat card carrying one of the shipped sprites.
   *
   * Shares the burst's material for colour and fade, and carries its own for
   * the map — one material per burst was the point of the pooling, and a
   * card that faded on its own schedule would come apart from the flash it
   * belongs to. Hidden outright when there is no sprite to put on it.
   */
  _makeCard(sprite, source) {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    this.cards.push({ mesh, mat, source, sprite });
    return mesh;
  }

  /**
   * Take the shipped sprites, now that they have arrived.
   *
   * They land after the boot, and the pools are built at the boot. Rather
   * than wait for them — which would be a load screen for three megabytes —
   * the materials are simply told about them when they turn up.
   */
  useKit() {
    for (const card of this.cards) {
      const tex = fxSprite(card.sprite);
      if (!tex) continue;
      card.mat.map = tex;
      card.mat.needsUpdate = true;
      card.mesh.visible = true;
      card.ready = true;
    }
    // The three painted OVER the frame rather than added to it take the
    // cut-out version: on black, each of these was a dark square.
    const smoke = fxMask('smoke');
    const blot = fxMask('blob');
    if (smoke) for (const p of this.puffs) { p.mat.map = smoke; p.mat.needsUpdate = true; }
    // Pooled sprites, not cards riding a hidden group: they are handed
    // their map the way the puffs are, and stay switched off until fired.
    const arc = fxSprite('slash');
    if (arc) for (const e of this.slashes) { e.mat.map = arc; e.mat.needsUpdate = true; }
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
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return {
      mesh, mat, life: 0, maxLife: 1, spin: 0, roll: 0,
      vel: new THREE.Vector3(), from: 1, to: 2,
    };
  }

  /** One blade arc: a card, turned across the swing. */
  _makeSlash() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(this.quadGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return { mesh, mat, life: 0, maxLife: 1, scale: 1, roll: 0 };
  }

  /** One puff of the smoke a damaged machine trails. */
  _makePlume() {
    const mat = this._own(new THREE.MeshBasicMaterial({
      // The drawn blot until a file turns up: with no map at all this is a
      // flat dark square, which is what a copy without the kit was showing.
      color: 0x2b3038, map: this.blob, transparent: true, opacity: 0,
      depthWrite: false,
    }));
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
      depthWrite: false, side: THREE.DoubleSide,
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

  /**
   * A round arrived here.
   *
   * `dir` is the way it was travelling, so the sparks come back OUT of the
   * surface rather than continuing through it — which is the whole
   * difference between a hit and a pass-through.
   */
  impact(at, dir = null, { scale = 1, color = 0xffffff, life = 0.24 } = {}) {
    const e = this._next('impact', this.impacts);
    e.life = life;
    e.maxLife = life;
    e.scale = scale;
    e.mat.color.setHex(color);
    e.group.position.copy(at);
    e.group.visible = true;
    e.flash.visible = true;

    // The spray is centred on the way back out, opened into a wide cone.
    _v.copy(dir ?? UP);
    if (_v.lengthSq() < 1e-8) _v.copy(UP); else _v.normalize().negate();
    for (const s of e.streaks) {
      _v2.set(this._rand(-1, 1), this._rand(-1, 1), this._rand(-1, 1));
      if (_v2.lengthSq() < 1e-8) _v2.copy(UP);
      s.dir.copy(_v).addScaledVector(_v2.normalize(), 0.85).normalize();
      s.speed = this._rand(5, 13) * scale;
      s.len = this._rand(0.22, 0.6) * scale;
      s.mesh.position.set(0, 0, 0);
      s.mesh.quaternion.setFromUnitVectors(FORWARD, s.dir);
    }
    return e;
  }

  /**
   * A blade went through here.
   *
   * The blade had no visual of its own: swinging it drew the same spray a
   * bullet landing draws, so the one weapon you have to be in reach to use
   * looked exactly like the ones you do not. This is an arc, turned to lie
   * across the swing, and it is the only sprite in the pack that is more
   * than twice as long as it is wide.
   */
  slash(at, dir = null, { scale = 1, color = 0xffffff, life = 0.16 } = {}) {
    const e = this._next('slash', this.slashes);
    e.life = life;
    e.maxLife = life;
    e.scale = scale;
    e.mat.color.setHex(color);
    e.mesh.position.copy(at);
    // Which way the blade went, as a roll on a card that faces the camera.
    // Turning the card to face along the cut would hide it edge-on from
    // exactly the angle the player usually has.
    _v.copy(dir ?? UP);
    e.roll = _v.lengthSq() > 1e-8
      ? Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) + this._rand(-0.3, 0.3)
      : this._rand(0, Math.PI * 2);
    e.mesh.visible = true;
    return e;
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

  /** The top of whatever is under this point. */
  _floorAt(p) {
    // A little above it, so standing exactly ON a roof counts as over it.
    return this.world?.surfaceAt?.(p.x, p.z, p.y + 0.3)
      ?? this.world?.groundHeight?.(p.x, p.z) ?? 0;
  }

  /** Something left the barrel here, pointing that way. */
  muzzle(at, dir, { scale = 1, color = 0xffffff, life = 0.075 } = {}) {
    const e = this._next('muzzle', this.muzzles);
    e.life = life;
    e.maxLife = life;
    e.scale = scale;
    e.mat.color.setHex(color);
    e.group.position.copy(at);
    _v.copy(dir ?? FORWARD);
    if (_v.lengthSq() < 1e-8) _v.copy(FORWARD);
    e.group.quaternion.setFromUnitVectors(FORWARD, _v.normalize());
    e.group.visible = true;
    return e;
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
    for (const [robot, mesh] of [...this.shadows]) {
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

    for (const e of this.impacts) {
      if (e.life <= 0) continue;
      e.life -= dt;
      if (e.life <= 0) { e.group.visible = false; continue; }
      const t = 1 - clamp01(e.life / e.maxLife);
      // The flash is gone in the first third; the streaks carry the rest.
      const flash = clamp01(t / 0.34);
      e.flash.scale.setScalar(e.scale * (0.11 + flash * 0.3));
      e.flash.visible = flash < 1;
      for (const s of e.streaks) {
        s.mesh.position.copy(s.dir).multiplyScalar(s.speed * t * e.maxLife);
        const len = s.len * (1 - t * 0.55);
        s.mesh.scale.set(0.035 * e.scale, 0.035 * e.scale, len);
      }
      e.mat.opacity = (1 - t) ** 1.5;
      // The card carries the fade of the burst it belongs to, and grows
      // faster than the flash: a photograph of sparks is already spread out,
      // so it wants to arrive open rather than open up.
      // Held well under the geometry it sits on. A photograph of a burst
      // is already a whole burst; at full strength it swallows the flash
      // and the streaks and the hit becomes a white disc.
      e.card.material.opacity = e.mat.opacity * 0.5;
      e.card.material.color.copy(e.mat.color);
      e.card.scale.setScalar(e.scale * (0.35 + t * 0.85));
    }

    for (const e of this.muzzles) {
      if (e.life <= 0) continue;
      e.life -= dt;
      if (e.life <= 0) { e.group.visible = false; continue; }
      const t = 1 - clamp01(e.life / e.maxLife);
      const k = e.scale * (0.75 + t * 0.7);
      e.cone.scale.set(k * 0.17, k * 0.17, k * 0.6);
      e.core.scale.setScalar(k * 0.13);
      e.mat.opacity = (1 - t) ** 1.4;
      e.card.material.opacity = e.mat.opacity * 0.75;
      e.card.material.color.copy(e.mat.color);
      // Square on to the barrel rather than to the camera. A muzzle flash
      // has a direction — it is the one effect in the game that should NOT
      // look the same from every angle.
      e.card.scale.setScalar(k * 0.34);
      e.card.position.set(0, 0, k * 0.2);
    }

    for (const e of this.slashes) {
      if (e.life <= 0) continue;
      e.life -= dt;
      if (e.life <= 0) { e.mesh.visible = false; e.mat.opacity = 0; continue; }
      const t = 1 - clamp01(e.life / e.maxLife);
      // Opens along the cut as it goes, which is the shape of a swing
      // rather than of a stamp.
      e.mesh.scale.set(e.scale * (0.7 + t * 1.5), e.scale * (1.1 - t * 0.5), 1);
      e.mat.opacity = clamp01(t / 0.12) * (1 - t) ** 1.4;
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
    // Smoke, the same. An arc too: a flat card turned across a swing is a
    // line the moment you are standing in the wrong place, and the roll is
    // what carries which way the blade went.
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
    for (const e of this.slashes) {
      if (e.life <= 0) continue;
      e.mesh.quaternion.copy(_q);
      e.mesh.rotateZ(e.roll);
    }
    // Impact cards too. A hit is a thing that happened at a point and has
    // no direction of its own, so it should read the same wherever you are
    // standing — the opposite of the muzzle card, which keeps the barrel's.
    // The impact group is only ever moved, never turned, so the camera's
    // own orientation is already the right local one.
    for (const e of this.impacts) {
      if (e.life <= 0 || !e.card.visible) continue;
      e.card.quaternion.copy(_q);
    }
    return this;
  }

  get liveCount() {
    let n = 0;
    for (const e of this.impacts) if (e.life > 0) n++;
    for (const e of this.muzzles) if (e.life > 0) n++;
    for (const p of this.puffs) if (p.life > 0) n++;
    for (const r of this.rings) if (r.life > 0) n++;
    for (const e of this.slashes) if (e.life > 0) n++;
    for (const p of this.plumes) if (p.life > 0) n++;
    for (const e of this.glows) if (e.life > 0) n++;
    for (const m of this.marks) if (m.life > 0) n++;
    return n;
  }

  clear() {
    for (const e of this.impacts) { e.life = 0; e.group.visible = false; }
    for (const e of this.muzzles) { e.life = 0; e.group.visible = false; }
    for (const p of this.puffs) { p.life = 0; p.mesh.visible = false; p.mat.opacity = 0; }
    for (const r of this.rings) { r.life = 0; r.mesh.visible = false; }
    for (const e of this.slashes) { e.life = 0; e.mesh.visible = false; e.mat.opacity = 0; }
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
    this.flashGeo.dispose();
    this.streakGeo.dispose();
    this.coneGeo.dispose();
    this.ringGeo.dispose();
    this.quadGeo.dispose();
    this.blob.dispose();
    this.ringTex.dispose();
    this.group.removeFromParent();
  }
}
