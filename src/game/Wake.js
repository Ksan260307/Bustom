import * as THREE from 'three';
import { Ribbon } from './Glow.js';
import { ENERGY } from '../core/Livery.js';

// ============================================================
//  What a fast machine leaves in the air behind it.
//
//  At thirty-eight metres a second a machine crosses the frame in a third of
//  a second, and a third of a second is twenty pictures of a machine in
//  twenty places. What joins them up is the light it was carrying: a streak
//  from each thruster while it burns, a sheet off the edge of a blade, and,
//  for the instant of a dash, the machine itself, left standing where it was.
//
//  Design notes:
//
//  - PICTURE ONLY. Laid down once a displayed frame from wherever the parts
//    have got to, and never asked anything by the fight.
//  - A streak keeps being laid after the thruster dies, dimming, so that its
//    tail runs up into it. One switched off hangs in the air and vanishes.
// ============================================================

/** Streaks there are to go round, and how many one machine may have. */
const STREAKS = 26;
const EACH = 3;
/** Points in a streak. About a third of a second of them. */
const LENGTH = 22;
/**
 * Sheets off a blade, and what each is made of. They are wide and they
 * swing, so they are laid several points to a picture, along the curve.
 */
const SHEETS = 6;
/** Straight down goes a quarter of the way round in one: three had corners. */
const SHEET_STEPS = 9;
const SHEET_LENGTH = 144;

/**
 * Ghosts standing at once, how long each lasts, and how far apart.
 *
 * Far enough that each is a machine. Five of them a step apart were one
 * smear with thirty joints in it.
 */
const GHOSTS = 3;
const GHOST_LIFE = 0.26;
const GHOST_EVERY = 0.07;

const _at = new THREE.Vector3();
const _go = new THREE.Vector3();
const _tip = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const NO_TIPS = [];
/** Wings there is light for at once, and how finely each picture of one is cut. */
const TIPS = 8;
const TIP_STEPS = 3;
const _arm = new THREE.Vector3();
const _last = new THREE.Vector3();
const _dirA = new THREE.Vector3();
const _dirB = new THREE.Vector3();
const _whole = new THREE.Quaternion();
const _part = new THREE.Quaternion();

function ghostMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    // Edges only: a solid one is a second machine, and the eye follows it.
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(uColor * 1.7 * smoothstep(0.52, 0.98, rim), uOpacity);
      }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  });
}

export class Wake {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'wake';
    scene.add(this.group);
    this.ghosts = true;
    this.streaks = Array.from({ length: STREAKS + SHEETS + TIPS }, (_, i) => {
      const wing = i >= STREAKS + SHEETS;
      const sheet = i >= STREAKS && !wing;
      const ribbon = new Ribbon(wing ? LENGTH * TIP_STEPS : sheet ? SHEET_LENGTH : LENGTH);
      this.group.add(ribbon.mesh);
      return {
        ribbon, sheet, wing, robot: null, node: null, glow: 0, way: 0,
        arm: wing ? new THREE.Vector3() : null, hub: wing ? new THREE.Vector3() : null,
      };
    });
    this.shades = Array.from({ length: GHOSTS }, () => ({
      mat: ghostMaterial(), meshes: [], life: 0,
    }));
    this._ends = new WeakMap();
    this._last = new WeakMap();
  }

  get liveCount() {
    return this.streaks.filter((s) => s.robot).length + this.shades.filter((g) => g.life > 0).length;
  }

  /** Whether a plate is leaving light behind, 0..1. Or the end of a wing. */
  static lit(robot, node) {
    if (node.tip) {
      const { rollLeft, bodyLean } = robot.animator;
      return Math.min(1, rollLeft * 0.8 + Math.max(0, Math.abs(bodyLean.y) - 0.35));
    }
    if (node.boostFlare) return robot.body.boostOutput ?? 0;
    return node.bladeGlow ? (robot.weapons.bladeGlow ?? 0) : 0;
  }

  /**
   * The two ends of a fighter, furthest out on either side.
   *
   * What makes a roll a roll from across a field is two lines going round each
   * other. Found once, off the machine as it stands: whatever it was built
   * with out there is its wing.
   */
  _tips(robot) {
    if (!robot.stats?.fighter) return NO_TIPS;
    let tips = this._ends.get(robot.rig);
    if (tips) return tips;
    _inv.copy(robot.object3D.matrixWorld).invert();
    const best = [null, null];
    for (const node of robot.rig.nodes.values()) {
      const { size } = node.part;
      if (!Array.isArray(size)) continue;
      for (let i = 0; i < 8; i++) {
        _tip.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5);
        _tip.set(_tip.x * size[0], _tip.y * size[1], _tip.z * size[2]);
        const x = _at.copy(_tip).applyMatrix4(node.group.matrixWorld).applyMatrix4(_inv).x;
        const side = x > 0 ? 0 : 1;
        if (Math.abs(x) > (best[side]?.x ?? 0.3)) best[side] = { x: Math.abs(x), node, at: _tip.clone() };
      }
    }
    tips = best.filter(Boolean).map((b) => ({ tip: b.at, plate: b.node.group, part: { size: 0.32 } }));
    this._ends.set(robot.rig, tips);
    return tips;
  }

  update(robots, dt) {
    for (const s of this.streaks) {
      if (!s.robot) continue;
      const gone = !s.robot.alive || !robots.includes(s.robot);
      const want = gone ? 0 : Wake.lit(s.robot, s.node);
      s.glow += (want - s.glow) * Math.min(1, dt * (want > s.glow ? 30 : 7));
      if (gone || s.glow < 0.02) { this._free(s); continue; }
      this._lay(s);
    }
    for (const robot of robots) {
      if (!robot.alive || !robot.object3D.visible) continue;
      let had = 0;
      for (const s of this.streaks) if (s.robot === robot && !s.node.tip) had++;
      const tips = this._tips(robot);
      const plates = robot.rig.equipNodes;
      for (let i = 0; i < tips.length + plates.length; i++) {
        const node = i < tips.length ? tips[i] : plates[i - tips.length];
        if (had >= EACH && !node.tip) break;
        if (Wake.lit(robot, node) < 0.12) continue;
        let free = null;
        let has = false;
        for (const s of this.streaks) {
          if (s.robot === robot && s.node === node) has = true;
          else if (!s.robot && !free && s.sheet === !!node.bladeGlow && s.wing === !!node.tip) free = s;
        }
        if (has || !free) continue;
        free.robot = robot;
        free.node = node;
        free.glow = 0.05;
        free.way = 0;
        this._place(free);
        if (free.wing) {
          free.hub.copy(robot.position);
          free.arm.subVectors(_at, free.hub);
        }
        free.ribbon.start(
          _at, robot.rig.energy ?? ENERGY.mine, node.part.size * 0.55,
          node.bladeGlow ? Wake.edge(free, _go) : null,
        );
        if (!node.tip) had++;
      }
    }
    this._fade(dt);
    if (this.ghosts) for (const robot of robots) if (robot.isPlayer) this._haunt(robot, dt);
  }

  /** Where this streak leaves from: the plate, or out along the blade. */
  _place(s) {
    const plate = s.node.plate ?? s.node.mesh;
    if (s.node.tip) {
      _at.copy(s.node.tip).applyMatrix4(plate.matrixWorld);
      return;
    }
    // A blade plate is only the switch. What it lights, and what goes through
    // people, is the block it is on, so the sheet comes off that.
    const edge = s.node.bladeGlow ? s.robot.rig.nodes.get(s.node.part.parent) : null;
    (edge?.group ?? plate).getWorldPosition(_at);
  }

  /**
   * Half of the blade, out toward its point: the long way of its block.
   *
   * The bright line runs along the end the point is on, so `s.way` says
   * which: whichever is further from what the block is mounted to. Settled
   * once, as the sheet starts. Asked again every picture it changed its mind
   * halfway through a swing and tied the sheet in a bow.
   */
  static edge(s, out) {
    const host = s.robot.rig.nodes.get(s.node.part.parent);
    const size = host?.part.size ?? [0, 0.5, 0];
    const long = size.indexOf(Math.max(...size));
    out.set(0, 0, 0).setComponent(long, 1)
      .transformDirection((host?.group ?? s.node.plate).matrixWorld);
    if (!s.way) {
      const here = (host?.group ?? s.node.plate).matrixWorld.elements;
      const hold = (s.robot.rig.nodes.get(host?.part.parent)?.group ?? s.robot.rig.root)
        .matrixWorld.elements;
      s.way = (here[12] - hold[12]) * out.x + (here[13] - hold[13]) * out.y
        + (here[14] - hold[14]) * out.z < 0 ? -1 : 1;
    }
    return out.multiplyScalar((s.way * size[long]) / 2);
  }

  _lay(s) {
    const { at, along } = s.ribbon;
    this._place(s);
    if (s.node.bladeGlow) {
      s.ribbon.sweep(_at, Wake.edge(s, _go), s.glow * 0.95, SHEET_STEPS);
      return;
    }
    if (s.wing) { this._round(s); return; }
    const n = at.array.length;
    _go.set(at.array[n - 3], at.array[n - 2], at.array[n - 1]).subVectors(_at, _go);
    // Standing still, the ribbon has no way to face. It keeps the last one.
    if (_go.lengthSq() < 1e-8) _go.fromArray(along.array, n - 3);
    s.ribbon.push(_at, _go, s.glow * 0.95);
  }

  /**
   * The end of a wing, since the last picture: round the machine and not
   * straight across to where it is now. It turns thirty degrees between one
   * and the next, and a circle of twelve straight lines is a nut.
   */
  _round(s) {
    const hub = s.robot.position;
    _arm.subVectors(_at, hub);
    const was = s.arm.length();
    const now = _arm.length();
    _dirA.copy(s.arm).divideScalar(Math.max(1e-6, was));
    _dirB.copy(_arm).divideScalar(Math.max(1e-6, now));
    _whole.setFromUnitVectors(_dirA, _dirB);
    _last.copy(s.hub).add(s.arm);
    for (let i = 1; i <= TIP_STEPS; i++) {
      const k = i / TIP_STEPS;
      _part.identity().slerp(_whole, k);
      _at.copy(_dirA).applyQuaternion(_part).multiplyScalar(was + (now - was) * k)
        .addScaledVector(s.hub, 1 - k).addScaledVector(hub, k);
      _go.subVectors(_at, _last);
      _last.copy(_at);
      if (_go.lengthSq() > 1e-10) s.ribbon.push(_at, _go, s.glow * 0.95);
    }
    s.arm.copy(_arm);
    s.hub.copy(hub);
  }

  _free(s) {
    s.robot = null;
    s.node = null;
    s.glow = 0;
    s.ribbon.mesh.visible = false;
  }

  /** Leave a machine standing where it was, a few times over, as it dashes. */
  _haunt(robot, dt) {
    const flash = robot.body.dashFlash ?? 0;
    const was = this._last.get(robot) ?? { flash: 0, left: 0, wait: 0 };
    if (flash > was.flash + 0.3) { was.left = GHOSTS; was.wait = 0; }
    was.flash = flash;
    was.wait -= dt;
    this._last.set(robot, was);
    if (was.left <= 0 || was.wait > 0 || !robot.rig.baked || !robot.alive) return;
    was.left--;
    was.wait = GHOST_EVERY;
    const g = this.shades.reduce((a, b) => (b.life < a.life ? b : a));
    g.life = GHOST_LIFE;
    g.mat.uniforms.uColor.value.setHex(robot.rig.energy ?? ENERGY.mine);
    robot.rig.baked.meshes.forEach((mesh, i) => {
      let shade = g.meshes[i];
      if (!shade) {
        shade = new THREE.Mesh(mesh.geometry, g.mat);
        shade.matrixAutoUpdate = false;
        shade.matrixWorldAutoUpdate = false;
        shade.frustumCulled = false;
        g.meshes.push(shade);
        this.group.add(shade);
      }
      shade.geometry = mesh.geometry;
      shade.matrixWorld.copy(mesh.matrixWorld);
      shade.visible = true;
    });
    for (let i = robot.rig.baked.meshes.length; i < g.meshes.length; i++) g.meshes[i].visible = false;
  }

  _fade(dt) {
    for (const g of this.shades) {
      if (g.life <= 0) continue;
      g.life -= dt;
      const k = Math.max(0, g.life / GHOST_LIFE);
      g.mat.uniforms.uOpacity.value = 0.42 * k * k;
      if (g.life <= 0) for (const m of g.meshes) m.visible = false;
    }
  }

  clear() {
    for (const s of this.streaks) this._free(s);
    for (const g of this.shades) {
      g.life = 0;
      for (const m of g.meshes) m.visible = false;
    }
    this._last = new WeakMap();
  }

  dispose() {
    for (const s of this.streaks) s.ribbon.dispose();
    // The meshes borrow a machine's own geometry, which is not theirs to free.
    for (const g of this.shades) g.mat.dispose();
    this.group.removeFromParent();
  }
}
