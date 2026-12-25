import * as THREE from 'three';

// ============================================================
//  Barrier : the shell a shield plate throws up round a machine.
//
//  It was a wireframe ball: every triangle of it, front and back, in one
//  flat colour. That is what a sphere looks like in a modelling program.
//
//  This is a skin of cells. Bright round the rim, where you are looking
//  along it, and next to nothing in the middle, where the machine is; and
//  the three things worth knowing about one are drawn on it:
//
//    it opens      cells light from the front backward as it goes up
//    it is hit     light runs out across the cells from where
//    it is failing cells go out, one by one, as what is left of it does
//
//  The cells are the triangles of a cut-up icosahedron turned inside out:
//  each corner owns the ground nearer to it than to the other two, which is
//  six sides nearly everywhere and five in twelve places. No texture, and
//  nothing to stretch at the poles.
// ============================================================

const VERT = /* glsl */`
  attribute vec3 corner;                   // how near each corner of this triangle
  attribute vec3 lot;                      // and the number each of them drew
  varying vec3 vCorner;
  varying vec3 vLot;
  varying vec3 vAt;
  varying vec3 vN;
  varying vec3 vE;
  void main() {
    vCorner = corner;
    vLot = lot;
    vAt = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalMatrix * vAt;
    vE = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uOpen;                     // 0..1, going up
  uniform float uLeft;                     // 0..1, what is left of it
  uniform float uFade;
  uniform float uTime;
  uniform vec4 uHit;                       // where it was last hit, and how long ago
  uniform vec3 uFront;
  varying vec3 vCorner;
  varying vec3 vLot;
  varying vec3 vAt;
  varying vec3 vN;
  varying vec3 vE;
  void main() {
    float most = max(vCorner.x, max(vCorner.y, vCorner.z));
    float least = min(vCorner.x, min(vCorner.y, vCorner.z));
    float next = 1.0 - most - least;
    float lot = most == vCorner.x ? vLot.x : most == vCorner.y ? vLot.y : vLot.z;
    // The seam between two cells, as wide as it is and never under a pixel.
    float gap = most - next;
    float line = 1.0 - smoothstep(0.02, 0.02 + max(0.05, fwidth(gap) * 1.6), gap);

    float rim = 1.0 - abs(dot(normalize(vN), normalize(vE)));
    float edge = rim * rim * rim;

    // Going up from the front, with a bright edge to where it has got to.
    float turn = acos(clamp(dot(vAt, uFront), -1.0, 1.0)) / 3.14159;
    float up = smoothstep(turn - 0.02, turn + 0.10, uOpen * 1.15);
    float lip = up * (1.0 - smoothstep(turn + 0.04, turn + 0.30, uOpen * 1.3));

    // Cells go out in the order of the number they drew.
    float there = smoothstep(lot * 0.9 - 0.06, lot * 0.9 + 0.02, uLeft);
    float spark = there * (1.0 - smoothstep(0.0, 0.12, uLeft - lot * 0.9));

    // And light runs out from where it was struck.
    float away = acos(clamp(dot(vAt, uHit.xyz), -1.0, 1.0));
    float ran = uHit.w * 5.0;
    float wave = (1.0 - smoothstep(0.0, 0.55, abs(away - ran))) * max(0.0, 1.0 - uHit.w * 2.4);

    float breath = 0.5 + 0.5 * sin(uTime * 1.7 + lot * 40.0);
    float a = there * (line * (0.10 + 0.55 * edge) + edge * 0.42 + 0.012 + 0.05 * breath * rim)
      + spark * line * 0.5 * breath
      + wave * there * (0.10 + 0.75 * line)
      + lip * (0.12 + line * 0.7);
    vec3 c = mix(uColor, vec3(1.0), clamp(edge * line * 0.5 + wave * line * 0.7 + lip * 0.5, 0.0, 1.0));
    gl_FragColor = vec4(c * 1.35, a * up * uFade);
  }`;

/** The shell every barrier shares, one metre in radius. */
function shell() {
  const geo = new THREE.IcosahedronGeometry(1, 3);     // three.js does not index it
  const p = geo.attributes.position;
  const corner = new Float32Array(p.count * 3);
  const lot = new Float32Array(p.count * 3);
  // The same place draws the same number whichever triangle is asking.
  const draw = (i) => {
    const n = Math.sin(
      Math.round(p.getX(i) * 1e3) * 12.9898 + Math.round(p.getY(i) * 1e3) * 78.233
      + Math.round(p.getZ(i) * 1e3) * 37.719,
    ) * 43758.5453;
    return n - Math.floor(n);
  };
  for (let i = 0; i < p.count; i += 3) {
    const n = [draw(i), draw(i + 1), draw(i + 2)];
    for (let k = 0; k < 3; k++) {
      corner[(i + k) * 3 + k] = 1;
      lot.set(n, (i + k) * 3);
    }
  }
  geo.setAttribute('corner', new THREE.BufferAttribute(corner, 3));
  geo.setAttribute('lot', new THREE.BufferAttribute(lot, 3));
  return geo;
}

/** How long one takes to go up, in seconds. */
const OPENS_IN = 0.32;

const _v = new THREE.Vector3();

export class Barriers {
  constructor(scene) {
    this.scene = scene;
    this.geo = shell();
    /** @type {Map<object, THREE.Mesh>} machine -> its shell */
    this.of = new Map();
    /** Ones whose machine has gone. */
    this.spare = [];
    // One of them put through the renderer, too small to see, before anybody
    // needs it: otherwise the shader is built on the frame the first barrier
    // goes up, and the fight stops to wait for it.
    const first = this._make();
    first.scale.setScalar(1e-4);
    first.userData.ready = false;
    first.onBeforeRender = () => { first.userData.ready = true; };
    first.visible = true;
    this.spare.push(first);
  }

  _make() {
    const had = this.spare.pop();
    if (had) { had.material.uniforms.uTime.value = Infinity; return had; }
    const mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color() },
        uOpen: { value: 0 },
        uLeft: { value: 1 },
        uFade: { value: 1 },
        uTime: { value: Infinity },
        uHit: { value: new THREE.Vector4(0, 0, 1, 9) },
        uFront: { value: new THREE.Vector3(0, 0, 1) },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      // The near half only. Both is twice the light in the middle, which is
      // where the machine you are trying to look at is.
      side: THREE.FrontSide,
    }));
    mesh.name = 'barrier';
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    return mesh;
  }

  /** Something hit this machine's barrier, coming from `at`. */
  struck(robot, at) {
    const mesh = this.of.get(robot);
    if (!mesh?.visible) return;
    _v.copy(at).sub(mesh.position);
    if (_v.lengthSq() < 1e-8) _v.set(0, 1, 0);
    _v.normalize();
    mesh.material.uniforms.uHit.value.set(_v.x, _v.y, _v.z, 0);
  }

  /** Put one on everything carrying a live barrier, and off everything else. */
  update(robots, dt) {
    // Hidden first, and taken back from anything no longer here: machines are
    // rebuilt whenever the player edits, and one left over from a Robot that
    // does not exist would hang in the arena forever.
    for (const [robot, mesh] of this.of) {
      mesh.visible = false;
      if (robots.includes(robot)) continue;
      this.of.delete(robot);
      this.spare.push(mesh);
    }
    for (const mesh of this.spare) if (mesh.userData.ready !== false) mesh.visible = false;
    for (const robot of robots) {
      const sh = robot.alive ? robot.shield : null;
      if (!sh) continue;
      let mesh = this.of.get(robot);
      if (!mesh) this.of.set(robot, mesh = this._make());
      const u = mesh.material.uniforms;
      const up = (sh.seconds ?? sh.t) - sh.t;
      if (up < u.uTime.value) {
        // A new one, going up where the last one was.
        u.uHit.value.w = 9;
        u.uFront.value.copy(robot.body?.forward ?? _v.set(0, 0, 1)).normalize();
      }
      mesh.visible = true;
      mesh.position.copy(robot.position);
      mesh.scale.setScalar(robot.radius + sh.reach);
      u.uColor.value.setHex(sh.color);
      u.uTime.value = up;
      u.uOpen.value = Math.min(1, up / OPENS_IN);
      u.uLeft.value = Math.max(0.02, sh.hp / Math.max(1, sh.maxHp));
      u.uHit.value.w += dt;
      // Flickering as it runs out of time.
      u.uFade.value = sh.t < 1.2 ? 0.5 + Math.sin(sh.t * 22) * 0.5 : 1;
    }
    return this;
  }

  clear() {
    for (const mesh of this.of.values()) {
      mesh.visible = false;
      this.spare.push(mesh);
    }
    this.of.clear();
    return this;
  }

  dispose() {
    this.clear();
    for (const mesh of this.spare) {
      mesh.material.dispose();
      mesh.removeFromParent();
    }
    this.spare.length = 0;
    this.geo.dispose();
  }
}
