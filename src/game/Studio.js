import * as THREE from 'three';
import { Rig } from '../core/Rig.js';
import { Assembly } from '../core/Assembly.js';

// ============================================================
//  Portraits: a machine, photographed small.
//
//  The list you choose a machine from drew each one as rectangles, face on,
//  with every rotation thrown away. That was a fair likeness while machines
//  WERE rectangles. Half of what is on one now is a plate set at an angle,
//  and twenty-four grey crosses is not something anybody can choose from.
//
//  Design notes:
//
//  - ONE A FRAME. Standing a machine up is ten to thirty milliseconds, and
//    the list asks for all of them at once. The sketch is on the canvas
//    first and is replaced when its turn comes, so nothing waits.
//  - KEPT BY WHAT IT IS OF. The list is rebuilt on every click; the
//    document is the key, so a click photographs nothing.
//  - The same lights in the same number as the front page, because that is
//    what a compiled material is compiled FOR: a fourth light here would
//    build every shader in the game a second time.
// ============================================================

/** Pixels a side, whatever size it is shown at. */
const SIZE = 192;
/** Which side it is seen from: a little round and a little above. */
const FROM = new THREE.Vector3(0.55, 0.26, 1).normalize();

const _v = new THREE.Vector3();

/** Linear light to a byte on a screen, rolled off rather than clipped. */
function develop(x) {
  const c = Math.max(0, x * 1.5);
  const t = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  const s = t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(s * 255)));
}

export class Studio {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {() => THREE.Texture|null} environment what the metal reflects
   */
  constructor(renderer, environment = () => null) {
    this.renderer = renderer;
    this.environment = environment;
    /** @type {Map<string, ImageData>} */
    this.kept = new Map();
    this.waiting = [];
  }

  /**
   * Put this machine's portrait on this canvas, now or in its turn.
   *
   * @param {object|(() => object|Promise<object>)} json the machine or its
   *   document, or how to get either: a list of a hundred does not have to
   *   build a hundred first
   * @param {string} [key] what to remember it as; needed if it is not here yet
   */
  request(json, canvas, key = JSON.stringify(json)) {
    const have = this.kept.get(key);
    if (have) { Studio.hang(have, canvas); return this; }
    this.waiting.push({ key, json, canvas });
    return this;
  }

  /**
   * Whose turn it is: the first that can be seen.
   *
   * A list that has been left is still in the queue, and a hundred machines
   * nobody was looking at were drawn before the first card of the next one.
   */
  _next() {
    const seen = this.waiting.findIndex((job) => job.canvas.offsetParent !== null);
    return this.waiting.splice(Math.max(0, seen), 1)[0];
  }

  /** One portrait, if anybody is waiting for one. Called once a frame. */
  tick() {
    while (this.waiting.length) {
      const job = this._next();
      const have = this.kept.get(job.key);
      if (have) { Studio.hang(have, job.canvas); continue; }
      // The list was redrawn while this stood in the queue.
      if (job.canvas.isConnected === false) continue;
      let json = job.json;
      try { json = typeof json === 'function' ? json() : json; } catch { continue; }
      if (typeof json?.then === 'function') {
        // Being unpacked. It is next when it is here, and one that cannot be
        // read is a card without a picture.
        json.then((doc) => { this.waiting.unshift({ ...job, json: doc }); }, () => {});
        continue;
      }
      try {
        this._keep(job.key, this.shoot(json));
        Studio.hang(this.kept.get(job.key), job.canvas);
      } catch (e) { console.warn('no picture of that one', e); }
      return this;
    }
    return this;
  }

  _keep(key, shot) {
    // Every machine and every part there is to choose from: a hundred and
    // fifty kilobytes each, and scrolled past more often than once.
    if (this.kept.size > 280) this.kept.delete(this.kept.keys().next().value);
    this.kept.set(key, shot);
  }

  static hang(shot, canvas) {
    canvas.width = shot.width;
    canvas.height = shot.height;
    canvas.getContext('2d').putImageData(shot, 0, 0);
  }

  _set() {
    if (this.scene) return;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x2c3646, 1.5));
    const lamp = (color, power, x, y, z) => {
      const l = new THREE.DirectionalLight(color, power);
      l.position.set(x, y, z);
      this.scene.add(l);
      return l;
    };
    const key = lamp(0xfff6ec, 3.4, 5, 8, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    this.key = key;
    lamp(0x9fb4ff, 1.4, -6, 2, 6);
    lamp(0x7ff0e0, 3.6, -5, 5, -6);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
      type: THREE.HalfFloatType, samples: 4,
    });
  }

  /**
   * @param {object|Assembly} json
   * @param {THREE.Vector3} [from] which side to stand, for more than one of it
   * @returns {ImageData}
   */
  shoot(json, from = FROM) {
    this._set();
    const { renderer, scene, camera, key } = this;
    const rig = new Rig(json instanceof Assembly ? json : Assembly.fromJSON(json));
    rig.bake();
    scene.environment = this.environment();
    scene.add(rig.root);
    scene.updateMatrixWorld(true);

    const box = new THREE.Box3();
    for (const mesh of rig.baked.meshes) box.expandByObject(mesh);
    const mid = box.getCenter(new THREE.Vector3());
    const reach = Math.max(1, box.getSize(_v).length() / 2);
    camera.position.copy(mid).addScaledVector(from, reach * 3);
    camera.lookAt(mid);
    camera.updateMatrixWorld(true);
    // As big as it will go: what the corners of it come to, seen from here.
    let half = 0.1;
    for (let i = 0; i < 8; i++) {
      _v.set(
        i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z,
      ).applyMatrix4(camera.matrixWorldInverse);
      half = Math.max(half, Math.abs(_v.x), Math.abs(_v.y));
    }
    half *= 0.94;
    Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, far: reach * 6 });
    camera.updateProjectionMatrix();
    key.position.copy(mid).add(_v.set(5, 8, 6).multiplyScalar(reach / 5));
    key.target.position.copy(mid);
    key.target.updateMatrixWorld();
    Object.assign(key.shadow.camera, {
      left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 6,
    });
    key.shadow.camera.updateProjectionMatrix();

    const was = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    const color = renderer.getClearColor(new THREE.Color());
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    const raw = new Uint16Array(SIZE * SIZE * 4);
    renderer.readRenderTargetPixels(this.target, 0, 0, SIZE, SIZE, raw);
    renderer.setRenderTarget(was);
    renderer.setClearColor(color, alpha);

    rig.root.removeFromParent();
    rig.dispose();

    const shot = new ImageData(SIZE, SIZE);
    const half2 = THREE.DataUtils.fromHalfFloat;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const at = ((SIZE - 1 - y) * SIZE + x) * 4;           // GL counts up from the floor
        const to = (y * SIZE + x) * 4;
        const a = Math.min(1, half2(raw[at + 3]));
        if (a <= 0) continue;
        for (let c = 0; c < 3; c++) shot.data[to + c] = develop(half2(raw[at + c]) / a);
        shot.data[to + 3] = Math.round(a * 255);
      }
    }
    return shot;
  }

  dispose() {
    this.waiting.length = 0;
    this.kept.clear();
    this.target?.dispose();
    this.key?.shadow.map?.dispose();
  }
}
