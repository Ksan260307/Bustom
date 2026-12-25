import * as THREE from 'three';

// ============================================================
//  Light : what a weapon draws with. Two things, and only two.
//
//    a stroke   a line of light between two places: white down the middle,
//               its own colour round that, a point at the front and nothing
//               at all by the time it gets to the back
//    a sign     a flat mark somewhere in the air: a flare, a ring, a hexagon,
//               the crescent a blade leaves
//
//  A round used to be a pipe seven sides round with both ends sawn off, and
//  a muzzle flash a cone with a ball in the mouth of it. In the air those
//  read as what they were: lengths of coloured tube. The edge of a light has
//  to come from arithmetic, not from a mesh.
//
//  Design notes:
//
//  - ONE DRAW EACH, however many there are. A round was a mesh and a material
//    of its own, and so was every spark: a hit cost nine calls, and four
//    machines holding their triggers down can put three hundred rounds in the
//    air. Now it is a row in a buffer.
//  - Written out again every displayed frame from whatever is alive, and kept
//    nowhere. Nothing here has a memory, so nothing here can be left behind.
//  - No files. A copy without the art pack shoots the same light.
//  - Nothing is ever thinner than a pixel. It is drawn a pixel wide and
//    dimmer instead, or a round crossing the arena twinkles.
// ============================================================

/** Floats in one row of either buffer. */
const ROW = 14;

/** What a sign can be. */
export const SIGN = {
  /** Four points and a hot middle, one of them long and flat like a lens does. */
  FLARE: 0,
  /** A thin circle, sharp outside and trailing off behind. `form` is how thick. */
  RING: 1,
  /** The same with six sides, for things that are built rather than thrown. */
  HEX: 2,
  /** A blade went through: `form` runs 0..1 as it does. */
  CUT: 3,
  /** Just a glow, for a place that is hot. */
  GLOW: 4,
};

const PIXEL = /* glsl */`
  uniform float uPixel;                    // metres one pixel covers, a metre away
`;

const STROKE_VERT = /* glsl */`
  attribute vec4 iA;                       // the back of it, and half its width
  attribute vec4 iB;                       // the front, and how wide the back is
  attribute vec4 iC;                       // colour, strength
  attribute vec2 iD;                       // how white, how blunt
  ${PIXEL}
  varying vec3 vAt;                        // across, along, how long: in half widths
  varying vec4 vC;
  varying vec3 vK;
  void main() {
    vec3 a = (modelViewMatrix * vec4(iA.xyz, 1.0)).xyz;
    vec3 b = (modelViewMatrix * vec4(iB.xyz, 1.0)).xyz;
    vec3 p = mix(a, b, position.y);
    float far = max(0.05, -p.z);
    float w = max(iA.w, uPixel * 1.25 * far);
    vec3 ray = normalize(p);
    vec3 side = cross(b - a, ray);
    float seen = length(side);             // how much of its length faces us
    side = seen > 1e-4 ? side / seen : normalize(cross(ray, vec3(0.31, 0.95, 0.0)));
    vec3 on = cross(ray, side);
    float len = seen / w;
    gl_Position = projectionMatrix * vec4(
      p + side * (position.x * w) + on * ((position.y * 2.0 - 1.0) * w), 1.0);
    vAt = vec3(position.x, mix(-1.0, len + 1.0, position.y), len);
    // The light there was, spread over the pixel it now covers.
    vC = vec4(iC.rgb, iC.a * max(0.35, iA.w / w));
    vK = vec3(iB.w, iD);
  }`;

const STROKE_FRAG = /* glsl */`
  varying vec3 vAt;
  varying vec4 vC;
  varying vec3 vK;
  void main() {
    float len = max(vAt.z, 1e-3);
    float t = clamp(vAt.y / len, 0.0, 1.0);
    float past = max(0.0, max(-vAt.y, vAt.y - vAt.z));
    float d = length(vec2(vAt.x, past));
    // Nothing at the back, all of it near the front, and then a point. Seen
    // end-on there is no front to sharpen, and it is a dot.
    float wide = mix(vK.x, 1.0, t);
    float nose = clamp((len - vAt.y) / clamp(len * 0.4, 0.5, 6.0), 0.0, 1.0);
    wide *= mix(1.0, sqrt(nose), smoothstep(1.0, 4.0, len) * (1.0 - vK.z));
    float core = 1.0 - smoothstep(0.14, 0.40, d / max(wide, 0.03));
    float halo = pow(max(0.0, 1.0 - d / max(0.35 + 0.65 * wide, 0.03)), 2.4);
    float lit = mix(vK.x, 1.0, t * t);
    vec3 c = vC.rgb * (halo * lit * 0.85)
      + mix(vC.rgb, vec3(1.0), vK.y) * (core * (0.25 + 0.75 * lit) * 1.5);
    gl_FragColor = vec4(c, vC.a);
  }`;

const SIGN_VERT = /* glsl */`
  attribute vec4 iA;                       // where, how big
  attribute vec4 iB;                       // which way it faces (nowhere: at us), roll
  attribute vec4 iC;                       // colour, strength
  attribute vec2 iD;                       // which sign, and its one number
  ${PIXEL}
  varying vec2 vAt;
  varying vec4 vC;
  varying vec2 vK;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iA.xyz, 1.0);
    float size = max(iA.w, uPixel * 1.5 * max(0.05, -mv.z));
    float c = cos(iB.w);
    float s = sin(iB.w);
    // Out to where the last of it is, and in to where the first is: z is 1
    // round the hole in the middle, and only the two rings have one.
    // A flare is a small round middle with four thin arms, so the wheel is
    // pulled in to the middle everywhere but at the four spokes they lie on.
    float arm = abs(position.y) < 1e-3 ? 1.02
      : abs(position.x) < 1e-3 ? max(0.69, 0.27 + 0.6 * iD.y) : 0.69;
    float rim = iD.x < 0.5 ? arm
      : iD.x < 1.5 ? max(1.0, 0.86 + iD.y)
      : iD.x < 2.5 ? (0.86 + iD.y) * 1.155
      : iD.x < 3.5 ? 1.06 : 1.0;
    float hole = iD.x > 0.5 && iD.x < 2.5 ? clamp(0.84 - iD.y, 0.0, 0.55) : 0.0;
    vec2 p = position.xy * (position.z > 0.5 ? hole : rim);
    vec2 q = vec2(p.x * c - p.y * s, p.x * s + p.y * c) * size;
    if (dot(iB.xyz, iB.xyz) < 1e-6) {
      // Brought toward us, or half of every flare is inside the armour it went
      // off against. Two thirds of a metre and half of itself: from behind
      // your own shoulder a gatling was a gun that did not appear to fire.
      mv.xyz *= 1.0 - min(0.3, (0.65 + size * 0.5) / max(0.05, -mv.z));
      mv.xy += q;
    } else {
      vec3 n = normalize(iB.xyz);
      vec3 u = normalize(cross(abs(n.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), n));
      mv.xyz += mat3(modelViewMatrix) * (u * q.x + cross(n, u) * q.y);
    }
    gl_Position = projectionMatrix * mv;
    vAt = p;
    vC = iC;
    vK = iD;
  }`;

const SIGN_FRAG = /* glsl */`
  varying vec2 vAt;
  varying vec4 vC;
  varying vec2 vK;
  void main() {
    float r = length(vAt);
    float glow = 0.0;                      // in its own colour
    float hot = 0.0;                       // and in white
    if (vK.x < 0.5) {
      vec2 q = abs(vAt);
      vec2 away = max(vec2(0.0), 1.0 - q / vec2(1.0, 0.25 + 0.6 * vK.y));
      float flat_ = 1.0 - smoothstep(0.0, 0.012 + 0.05 * away.x, q.y);
      float tall = 1.0 - smoothstep(0.0, 0.012 + 0.05 * away.y, q.x);
      // Multiplied out. A pow is several times the price of anything else here
      // on a small GPU, and there were three of them for whole powers.
      float mid = max(0.0, 1.0 - r * 1.5);
      vec2 near = away * away;
      glow = mid * mid * mid * 0.8 + flat_ * near.x + tall * near.y * 0.8;
      hot = 1.0 - smoothstep(0.03, 0.16, r);
      hot += (flat_ * near.x * near.x + tall * near.y * near.y) * 0.6;
    } else if (vK.x < 2.5) {
      if (vK.x > 1.5) {
        vec2 q = abs(vAt);
        r = max(q.x * 0.8660254 + q.y * 0.5, q.y);
      }
      float line = 1.0 - smoothstep(vK.y * 0.3, vK.y, abs(r - 0.86));
      float in8 = r / 0.86;
      in8 *= in8;
      in8 *= in8;
      glow = line + step(r, 0.86) * in8 * in8 * 0.12;
      hot = line * line * 0.5;
    } else if (vK.x < 3.5) {
      // A crescent on the arc the blade took, bright where the blade is now
      // and going out behind it. Its middle is what was hit, not its centre.
      const float REACH = 1.35;
      vec2 q = vAt + vec2(0.55, 0.0);
      r = length(q);
      float a = r > 1e-4 ? atan(q.y, q.x) : 0.0;
      float edge = max(0.0, 1.0 - (a * a) / (REACH * REACH));
      float s = (r - (0.94 - 0.42 * edge)) / max(0.02, 0.42 * edge);
      // Nothing past its two points. It has no width out there, and a line of
      // no width is still a line: a hair ran on round the rest of the circle.
      float body = step(0.0, s) * (1.0 - smoothstep(0.985, 1.03, s)) * smoothstep(0.0, 0.06, edge);
      float to = mix(-REACH, REACH + 0.9, vK.y) - a;
      float swept = smoothstep(0.0, 0.12, to) * exp(-max(0.0, to) * 1.5);
      glow = body * swept * s * s * 1.1;
      hot = body * swept * smoothstep(0.72, 0.96, s) * 1.3;
    } else {
      glow = pow(max(0.0, 1.0 - r), 2.2);
    }
    if (glow + hot < 0.002) discard;       // most of it, and it is not free
    gl_FragColor = vec4(vC.rgb * glow + vec3(hot), vC.a);
  }`;

/**
 * What a sign is drawn on: a wheel, with a hole in it for the ones that are
 * rings. On a square it was mostly corners and middle, all of it black, and
 * adding black to a picture costs what adding light does: 0.9 ms of a busy
 * fight went on these, more than on everything they were lighting.
 */
const WHEEL = 16;
function wheel() {
  const at = [];
  const index = [];
  // Out far enough that the flat sides, and not the corners, reach the edge.
  const out = 1 / Math.cos(Math.PI / WHEEL);
  for (let i = 0; i < WHEEL; i++) {
    const a = (i / WHEEL) * Math.PI * 2;
    at.push(Math.cos(a) * out, Math.sin(a) * out, 0, Math.cos(a), Math.sin(a), 1);
    const o = i * 2;
    const n = ((i + 1) % WHEEL) * 2;
    index.push(o, n, o + 1, o + 1, n, n + 1);
  }
  return { at, index };
}

const _size = new THREE.Vector4();

/** The buffer, the one shape in it, and the size of a pixel. */
class Batch {
  constructor(max, { at, index }, vertexShader, fragmentShader, name) {
    this.max = max;
    this.count = 0;
    /** Asked for and not drawn, since the last `begin`. */
    this.spilt = 0;
    this.data = new Float32Array(max * ROW);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geo.setIndex(index);
    this.rows = new THREE.InstancedInterleavedBuffer(this.data, ROW);
    this.rows.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(this.rows, 4, 0));
    geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(this.rows, 4, 4));
    geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(this.rows, 4, 8));
    geo.setAttribute('iD', new THREE.InterleavedBufferAttribute(this.rows, 2, 12));
    geo.instanceCount = 0;
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPixel: { value: 0.0015 } },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    /*
     * There with nothing in it until it has been through the renderer once.
     *
     * A shader is built the first time something asks for it, and the first
     * thing to ask for this one would have been the first shot of the fight,
     * which is a poor moment to stop for it. An empty draw asks just as well.
     */
    this.ready = false;
    // On top of the smoke, which is what it is lighting.
    this.mesh.renderOrder = 3;
    this.mesh.onBeforeRender = (renderer, scene, camera) => {
      this.ready = true;
      const high = Math.max(1, renderer.getCurrentViewport(_size).w);
      const tall = camera.projectionMatrix.elements[5];
      this.mat.uniforms.uPixel.value = 2 / (tall * high);
      this.mat.uniformsNeedUpdate = true;
    };
  }

  begin() {
    this.count = 0;
    this.spilt = 0;
    return this;
  }

  /** Where the next row starts, or -1 if there is no room for one. */
  _row() {
    if (this.count >= this.max) { this.spilt++; return -1; }
    return this.count++ * ROW;
  }

  /** Send what has been written since `begin`, and no more than that. */
  end() {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0 || !this.ready;
    if (this.count) {
      this.rows.clearUpdateRanges();
      this.rows.addUpdateRange(0, this.count * ROW);
      this.rows.needsUpdate = true;
    }
    return this;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}

/** Lines of light. */
export class Strokes extends Batch {
  constructor(max = 512) {
    super(max, {
      at: [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], index: [0, 1, 2, 2, 1, 3],
    }, STROKE_VERT, STROKE_FRAG, 'strokes');
  }

  /**
   * @param {THREE.Vector3} from  the back of it
   * @param {THREE.Vector3} to    the front
   * @param {THREE.Color} color   what colour the light round it is
   * @param {number} width        half of how wide, light and all, in metres
   * @param {number} opacity
   * @param {number} hot          0..1, how white the middle is
   * @param {number} tail         0..1, how much of it is left at the back
   * @param {number} blunt        1 for something that does not come to a point
   */
  add(from, to, color, width, opacity = 1, hot = 1, tail = 0, blunt = 0) {
    const i = this._row();
    if (i < 0) return false;
    const d = this.data;
    d[i] = from.x; d[i + 1] = from.y; d[i + 2] = from.z; d[i + 3] = width;
    d[i + 4] = to.x; d[i + 5] = to.y; d[i + 6] = to.z; d[i + 7] = tail;
    d[i + 8] = color.r; d[i + 9] = color.g; d[i + 10] = color.b; d[i + 11] = opacity;
    d[i + 12] = hot; d[i + 13] = blunt;
    return true;
  }
}

/** Marks in the air. */
export class Signs extends Batch {
  constructor(max = 128) {
    super(max, wheel(), SIGN_VERT, SIGN_FRAG, 'signs');
  }

  /**
   * @param {number} kind             one of SIGN
   * @param {THREE.Vector3} at
   * @param {THREE.Color} color
   * @param {number} size             half of how big, in metres
   * @param {number} opacity
   * @param {number} form             the one number each kind has
   * @param {number} roll             turned round, in its own plane
   * @param {THREE.Vector3|null} facing  which way it faces; null is at the camera
   */
  add(kind, at, color, size, opacity = 1, form = 0, roll = 0, facing = null) {
    const i = this._row();
    if (i < 0) return false;
    const d = this.data;
    d[i] = at.x; d[i + 1] = at.y; d[i + 2] = at.z; d[i + 3] = size;
    d[i + 4] = facing ? facing.x : 0;
    d[i + 5] = facing ? facing.y : 0;
    d[i + 6] = facing ? facing.z : 0;
    d[i + 7] = roll;
    d[i + 8] = color.r; d[i + 9] = color.g; d[i + 10] = color.b; d[i + 11] = opacity;
    d[i + 12] = kind; d[i + 13] = form;
    return true;
  }
}
