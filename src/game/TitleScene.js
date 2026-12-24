import * as THREE from 'three';
import { Rig } from '../core/Rig.js';
import { computeStats } from '../core/Assembly.js';
import { Animator } from '../anim/Animator.js';
import { ENERGY } from '../core/Livery.js';
import { makeSky } from './Sky.js';

// ============================================================
//  The title backdrop: the player's own machine, lit, on a slow turntable.
//
//  Deliberately NOT the arena. The arena carries three opponents, physics,
//  weapons and a HUD, and none of that is doing anything behind a menu — it
//  would be a running fight nobody can see or affect. What this needs is one
//  machine, a floor and a light, so that is all it builds.
//
//  It shows the machine you actually have. A title screen with a stock robot
//  on it is a picture; a title screen with YOUR robot on it is the reason to
//  press the first button.
// ============================================================

/** Seconds for one full turn of the stand. */
const TURN_SECONDS = 38;

/** Nearly black, and what light there is comes along the ground. */
const TITLE_SKY = {
  top: '#010304', horizon: '#06131a', glow: '#1b4c50', bottom: '#010304',
};

/**
 * The arcs behind it: radius, where each starts and how far it runs (turns),
 * how thick, how bright, and turns a minute. In machine-lengths, so a drone
 * and a siege frame stand in front of the same picture.
 */
const HALO = [
  [1.02, 0.00, 0.62, 0.006, 0.75, 0.35],
  [1.10, 0.30, 0.17, 0.028, 0.42, -0.60],
  [1.27, 0.55, 0.40, 0.004, 0.55, -0.22],
  [1.36, 0.08, 0.06, 0.045, 0.50, 0.42],
  [1.62, 0.70, 0.55, 0.003, 0.35, 0.14],
];

/** 0..1 off an index, the same every time the page is opened. */
const roll = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

const _still = new THREE.Vector3();

export class TitleScene {
  constructor({ renderer, post }) {
    this.renderer = renderer;
    this.post = post;
    this.scene = new THREE.Scene();
    // Near 0.35 for the same reason as the arena's: the machine on the
    // front page is framed from several metres away, never from inside it.
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.35, 400);
    this.time = 0;
    this.active = false;

    /** The machine, on a group that spins so the rig itself stays untouched. */
    this.stand = new THREE.Group();
    this.scene.add(this.stand);
    this.rig = null;
    this.animator = null;
    /** Everything built here and nowhere else, to be let go of with it. */
    this._owned = [];

    this._buildStage();
  }

  _buildStage() {
    const scene = this.scene;

    this.sky = makeSky(this.renderer, TITLE_SKY);
    scene.background = this.sky.texture;
    scene.environment = this.sky.environment;
    scene.backgroundIntensity = 0.8;

    // A disc rather than the arena's whole floor, but wide enough that its
    // edge falls outside the frame: a visible rim reads as the world ending
    // a few metres behind the machine.
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(70, 72),
      new THREE.MeshStandardMaterial({
        color: 0x070d10, roughness: 0.34, metalness: 0.55,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(5.4, 5.44, 128),
      new THREE.MeshBasicMaterial({
        color: ENERGY.mine, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    scene.add(ring);
    this.ring = ring;

    this._buildHalo();
    this._buildShards();

    // Lit like something on show. This is the player's own machine, on the
    // first screen anybody sees, and it was a silhouette: the only light on
    // the side facing the camera was what the sky gave it.
    scene.add(new THREE.HemisphereLight(0xbfe4e6, 0x1c2a30, 0.8));

    const key = new THREE.DirectionalLight(0xfff2e2, 3.6);
    key.position.set(6, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 40;
    const d = 9;
    Object.assign(key.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    key.shadow.camera.updateProjectionMatrix();
    scene.add(key);

    // From beside the camera, low and cool, so no way the stand turns shows
    // a side with nothing on it.
    const fill = new THREE.DirectionalLight(0x9fb4ff, 1.3);
    fill.position.set(-4, 3, 9);
    scene.add(fill);

    // And hard from behind, which is what cuts it out of the dark.
    const rim = new THREE.DirectionalLight(0x7ff0e0, 4.4);
    rim.position.set(-7, 5, -6);
    scene.add(rim);

    this._owned.push(floor.geometry, floor.material, ring.geometry, ring.material);
  }

  /**
   * A few arcs of light standing behind the machine.
   *
   * There were thirty blue rectangles out on the horizon, which was the only
   * thing on the page besides the machine and looked like a bar chart.
   */
  _buildHalo() {
    this.halo = new THREE.Group();
    this.halo.name = 'halo';
    for (const [r, start, run, thick, bright, rate] of HALO) {
      const geo = new THREE.RingGeometry(
        r, r + thick, 160, 1, start * Math.PI * 2, run * Math.PI * 2,
      );
      const mat = new THREE.MeshBasicMaterial({
        color: ENERGY.mine, transparent: true, opacity: bright,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const arc = new THREE.Mesh(geo, mat);
      arc.userData.rate = rate;
      this.halo.add(arc);
      this._owned.push(geo, mat);
    }
    this.scene.add(this.halo);
  }

  /** What is out past the light: a field of the shape machines are made of. */
  _buildShards() {
    const geo = new THREE.OctahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x0e1b1f, roughness: 0.62, metalness: 0.6, flatShading: true,
    });
    const count = 84;
    const field = new THREE.InstancedMesh(geo, mat, count);
    const at = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      // Round the back and both sides, and none between here and the camera.
      const a = Math.PI * (0.96 + roll(i, 1) * 1.08);
      const d = 17 + roll(i, 2) ** 0.7 * 46;
      const tall = (1.4 + roll(i, 3) ** 2.4 * 8.5) * (0.55 + d / 46);
      at.position.set(Math.cos(a) * d, tall * 0.42, Math.sin(a) * d);
      at.rotation.set((roll(i, 4) - 0.5) * 0.5, roll(i, 5) * 6.28, (roll(i, 6) - 0.5) * 0.5);
      at.scale.set(tall * 0.15, tall, tall * 0.15);
      at.updateMatrix();
      field.setMatrixAt(i, at.matrix);
    }
    field.name = 'shards';
    this.scene.add(field);
    this._owned.push(geo, mat, field);
  }

  /**
   * Show this machine. Called on the way in, so the title always reflects
   * whatever is on the workbench right now.
   */
  load(assembly) {
    this._dropRig();
    this.rig = new Rig(assembly.clone());
    this.stand.add(this.rig.root);
    // Stand it on the floor rather than through it, whatever it is built of.
    this.floorY = -this.rig.restLowestY;
    this.rig.root.position.y = this.floorY;
    // Finished, and alive: joints in one colour with the rest of it, and
    // breathing. It was the bench's drawing of it, standing to attention.
    this.rig.bake();
    const stats = computeStats(this.rig.assembly);
    this.animator = new Animator(this.rig, stats);
    this.hover = Math.min(stats.hoverHeight ?? 0, this.rig.restHeight * 0.16);

    // Frame it by its own size: a four-metre walker and a twelve-metre one
    // should both fill about the same amount of screen.
    const reach = Math.max(2.2, this.rig.boundingRadius);
    this.camDistance = reach * 3.45 + 2.4;
    this.camHeight = Math.max(1.6, this.rig.restHeight * 0.62);
    /**
     * How far the camera looks PAST the machine, which slides the machine
     * across to the right of the frame. The menu sits on the left, and a
     * machine centred behind it is a machine nobody can see.
     */
    this.camPan = reach * 0.62;
    this.ring.scale.setScalar(Math.max(0.75, reach / 3.4));
    this.halo.scale.setScalar(reach * 1.06);
    this.halo.position.set(0, this.hover + this.rig.restHeight * 0.52, -reach * 1.5);
    return this;
  }

  _dropRig() {
    if (!this.rig) return;
    this.rig.root.removeFromParent();
    this.rig.dispose();
    this.rig = null;
    this.animator = null;
  }

  /**
   * Its own exposure, the way every arena has one.
   *
   * It had whatever was left lying about: 1.18 on the way in from the
   * desktop, 1.5 on the way back from a fight. And the workbench got the
   * same, depending on whether you had been anywhere first.
   */
  enter() {
    this.active = true;
    if (this.renderer) this.renderer.toneMappingExposure = 1.6;
    return this;
  }

  exit() {
    this.active = false;
    if (this.renderer) this.renderer.toneMappingExposure = 1.5;
    return this;
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Turn the stand and drift the camera. Runs on real elapsed time — there
   * is no fight here to keep honest, only something to look at.
   */
  update(dt) {
    this.time += dt;
    // Starting a little off square, so the first thing seen is its face and
    // the turn is toward the light rather than away from it.
    this.stand.rotation.y = (this.time / TURN_SECONDS) * Math.PI * 2 - 0.6;

    const dist = this.camDistance ?? 9;
    const sway = Math.sin(this.time * 0.24) * 0.09;
    this.camera.position.set(
      Math.sin(sway) * dist,
      (this.camHeight ?? 2.4) + Math.sin(this.time * 0.33) * 0.35,
      Math.cos(sway) * dist,
    );
    this.camera.lookAt(-(this.camPan ?? 0), (this.camHeight ?? 2.4) * 0.78 + (this.hover ?? 0) * 0.7, 0);

    this.ring.material.opacity = 0.5 + Math.sin(this.time * 1.1) * 0.15;
    for (const arc of this.halo.children) {
      arc.rotation.z = this.time * arc.userData.rate * (Math.PI * 2 / 60);
    }
    this._breathe(dt);
    return this;
  }

  /** The pose of a machine with its engine running and nothing to do. */
  _breathe(dt) {
    if (!this.animator) return;
    this.animator.update({
      dt, speed: 0, planarSpeed: 0, grounded: 1, airborne: 0, velocity: _still,
      bodyQ: this.stand.quaternion, aimDir: null, locked: 0, thrust: 0.1, jerk: 0,
    });
    const { bodyLean, bodyBob } = this.animator;
    const { root } = this.rig;
    root.rotation.set(bodyLean.x, 0, bodyLean.y);
    root.position.y = this.floorY + bodyBob
      + (this.hover ? this.hover * (1 + 0.14 * Math.sin(this.time * 0.9)) : 0);
    this.rig.setPower(1 + 0.16 * Math.sin(this.time * 1.4), this.time * 0.6);
  }

  render() {
    this.post.render(this.scene, this.camera);
    return this;
  }

  dispose() {
    this._dropRig();
    for (const item of this._owned) item.dispose?.();
    this.sky.dispose();
    return this;
  }
}
