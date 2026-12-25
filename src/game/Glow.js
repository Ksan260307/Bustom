import * as THREE from 'three';

// ============================================================
//  Glow : the two shapes light makes that a mesh does not.
//
//    soft edges   a ball or a tube that fades out toward its own outline
//    a ribbon     a trail with a width, turned to face whoever is looking
//
//  An explosion used to be two spheres and a beam used to be a pipe, both
//  in one flat colour right up to a hard edge. Added to the frame that is
//  not fire, it is a coloured disc — the outline was the brightest thing
//  about it. A missile's trail was a GL line, which is one pixel wide at
//  any distance and any resolution.
//
//  Neither needs a file, so a copy without the art pack has them too.
// ============================================================

/**
 * Fade a basic material out where its surface turns away from the eye.
 *
 * @param {THREE.MeshBasicMaterial} mat
 * @param {number} power how fast; 1 is a gentle roll, 3 is a small hot middle
 */
export function softEdges(mat, power = 2) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftN;\nvarying vec3 vSoftE;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vSoftN = normalMatrix * normal;
        vSoftE = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftN;\nvarying vec3 vSoftE;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.a *= pow(abs(dot(normalize(vSoftN), normalize(vSoftE))), ${power.toFixed(2)});`);
  };
  mat.customProgramCacheKey = () => `soft-edges-${power.toFixed(2)}`;
  return mat;
}

/**
 * A cone that burns: solid where it leaves the nozzle, gone by its point,
 * with no outline, and white in knots down the middle the way a jet running
 * faster than sound is.
 *
 * In one flat colour to a hard edge it is a plastic cone. There was a
 * photograph of a flame crossed over it to hide that, and from the side,
 * against a bright sky, it did not.
 *
 * The cone's own `uv.y` runs from its open end to its tip.
 */
export function burning(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftN;\nvarying vec3 vSoftE;\nvarying float vDown;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vSoftN = normalMatrix * normal;
        vSoftE = -mvPosition.xyz;
        vDown = uv.y;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftN;\nvarying vec3 vSoftE;\nvarying float vDown;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mid = abs(dot(normalize(vSoftN), normalize(vSoftE)));
        // Held to 0..1. A hair past the tip this was a hair below nothing, and
        // a negative number to a power is not a number: the blur that makes
        // things glow then spread it into a black square the size of a machine.
        float left = clamp(1.0 - vDown, 0.0, 1.0);
        float knots = 0.5 + 0.5 * cos(vDown * 26.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), mid * mid * left * (0.35 + 0.65 * knots));
        diffuseColor.a *= pow(mid, 1.8) * pow(left, 1.25) * (0.75 + 0.5 * knots) * 1.6;`);
  };
  mat.customProgramCacheKey = () => 'burning';
  return mat;
}

/**
 * A ring of pressure, seen from above: sharp on the outside, where it is
 * going, and trailing off behind.
 *
 * It was a torus. Scaled up to the size of a landing that is a hoop as thick
 * as a machine's leg, with forty sides you can count. Pixels rather than a
 * canvas, so it exists where there is no DOM.
 */
export function ringTexture(size = 128) {
  const data = new Uint8Array(size * size * 4).fill(255);
  const mid = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - mid, y + 0.5 - mid) / mid;
      const out = Math.max(0, 1 - Math.max(0, d - 0.9) / 0.07);
      const back = Math.max(0, 1 - Math.max(0, 0.9 - d) / 0.42) ** 3;
      data[(y * size + x) * 4 + 3] = Math.round(255 * out * back);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Something to put it on, lying flat, with the ring itself at one metre. */
export function ringGeometry() {
  return new THREE.PlaneGeometry(2 / 0.9, 2 / 0.9).rotateX(-Math.PI / 2);
}

/** How many places a trail remembers: a third of a second of them. */
export const RIBBON_POINTS = 22;

/**
 * A trail with a width.
 *
 * Turned to face the camera in the vertex shader rather than here, because
 * this is moved by the FIGHT, which does not know where the camera is and
 * must not start to.
 */
export class Ribbon {
  constructor(points = RIBBON_POINTS) {
    this.points = points;
    const geo = new THREE.BufferGeometry();
    // Each place twice, one for either side of the ribbon.
    this.at = new THREE.BufferAttribute(new Float32Array(points * 6), 3);
    this.along = new THREE.BufferAttribute(new Float32Array(points * 6), 3);
    // (which side, how old): never changes, so it is written once.
    const edge = new Float32Array(points * 4);
    const index = [];
    for (let i = 0; i < points; i++) {
      const age = 1 - i / (points - 1);
      edge.set([-1, age, 1, age], i * 4);
      if (i < points - 1) {
        const a = i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    geo.setAttribute('position', this.at);
    geo.setAttribute('along', this.along);
    geo.setAttribute('edge', new THREE.BufferAttribute(edge, 2));
    geo.setIndex(index);
    this.geo = geo;

    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffffff) },
        uOpacity: { value: 0.5 },
        uWidth: { value: 0.2 },
        uSheet: { value: 0 },
      },
      vertexShader: /* glsl */`
        attribute vec3 along;
        attribute vec2 edge;
        uniform float uWidth;
        uniform float uSheet;
        varying vec2 vEdge;
        void main() {
          vEdge = edge;
          if (uSheet > 0.5) {
            // Off an edge rather than a point: where each side goes is known,
            // and turning it to face somebody would only bend it.
            gl_Position = projectionMatrix * modelViewMatrix
              * vec4(position + along * edge.x, 1.0);
            return;
          }
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 side = cross((modelViewMatrix * vec4(along, 0.0)).xyz, mv.xyz);
          float len = length(side);
          // Narrow where it leaves the motor, spreading as it hangs there.
          float w = uWidth * (0.45 + 1.7 * edge.y);
          // Nothing at all while the whole trail is still one point.
          if (len > 1e-6) mv.xyz += side / len * edge.x * w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uSheet;
        varying vec2 vEdge;
        void main() {
          if (uSheet > 0.5) {
            /*
             * What a blade leaves: a bright line where its point went, and
             * under it the grain of the swing, thinning toward the hand.
             *
             * It was lit like a trail, brightest down the middle and soft at
             * both sides, and a trail as wide as a sword is long is a sheet
             * of frosted glass.
             */
            float out_ = clamp(vEdge.x * 0.5 + 0.5, 0.0, 1.0);
            float fresh = clamp(1.0 - vEdge.y, 0.0, 1.0);
            float line = smoothstep(0.90, 0.965, out_) * (1.0 - smoothstep(0.985, 1.0, out_));
            float grain = 0.55 + 0.45 * sin(out_ * 41.0) * sin(out_ * 97.0 + 1.0);
            float body = pow(out_, 3.0) * grain * 0.38 * pow(fresh, 2.2);
            float cut = line * pow(fresh, 1.1);
            gl_FragColor = vec4(
              uColor * (body + cut * 0.8) + vec3(cut * pow(fresh, 2.0) * 1.1), uOpacity);
            return;
          }
          // Held to what the vertices said. On a sliver thinner than a pixel
          // these are worked out for a point off the triangle altogether, and
          // a big negative number squared is a big bright one: a sword leaving
          // its resting place left a row of white holes hanging behind it.
          float across = max(0.0, 1.0 - vEdge.x * vEdge.x);
          float young = clamp(1.0 - vEdge.y, 0.0, 1.0);
          // Burning for the first stretch, smoke after that.
          vec3 hot = mix(uColor, vec3(1.0), smoothstep(0.75, 1.0, young) * 0.7);
          float a = across * across * (0.18 * young + 0.82 * pow(young, 3.0)) * uOpacity;
          gl_FragColor = vec4(hot, a);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /**
   * Lay the whole trail on one point, so a new shot has no old tail. Given
   * `half` of an edge it is a sheet coming off that edge, not a ribbon.
   */
  start(at, color, width, half = null) {
    this.mat.uniforms.uSheet.value = half ? 1 : 0;
    const p = this.at.array;
    const d = this.along.array;
    d.fill(0);
    for (let i = 0; i < p.length; i += 3) {
      at.toArray(p, i);
      half?.toArray(d, i);
    }
    this.at.needsUpdate = true;
    this.along.needsUpdate = true;
    this.mat.uniforms.uColor.value.setHex(color);
    this.mat.uniforms.uWidth.value = width;
    this.mesh.visible = true;
    return this;
  }

  /**
   * The thing pulling it is here now, going that way. For a sheet, `velocity`
   * is not a direction but half of the edge it is coming off.
   */
  push(at, velocity, opacity) {
    const p = this.at.array;
    const d = this.along.array;
    p.copyWithin(0, 6);
    d.copyWithin(0, 6);
    for (let i = p.length - 6; i < p.length; i += 3) {
      p[i] = at.x; p[i + 1] = at.y; p[i + 2] = at.z;
      d[i] = velocity.x; d[i + 1] = velocity.y; d[i + 2] = velocity.z;
    }
    this.at.needsUpdate = true;
    this.along.needsUpdate = true;
    this.mat.uniforms.uOpacity.value = opacity;
    return this;
  }

  /**
   * A sheet, laid along the curve the edge took and not from each place it
   * was seen to the next.
   *
   * A blade turns through thirty degrees and more between two pictures, and
   * straight from one to the other the swing came out as a fan with corners.
   */
  sweep(at, half, opacity, steps = 3) {
    const n = this.at.array.length;
    // The last two places it was laid: `steps` points apart, once it is going.
    _p1.fromArray(this.at.array, n - 3);
    _p2.fromArray(this.at.array, Math.max(0, n - 3 - steps * 6));
    _h1.fromArray(this.along.array, n - 3);
    _h2.fromArray(this.along.array, Math.max(0, n - 3 - steps * 6));
    const start = _from.copy(_p1);
    const was = _was.copy(_h1);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      bend(_at, start, at, _p2, t);
      bend(_half, was, half, _h2, t);
      this.push(_at, _half, opacity);
    }
    return this;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}

const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _h1 = new THREE.Vector3();
const _h2 = new THREE.Vector3();
const _from = new THREE.Vector3();
const _was = new THREE.Vector3();
const _at = new THREE.Vector3();
const _half = new THREE.Vector3();

/** From `a` to `b`, leaving `a` the way it was going when it came from `z`. */
function bend(out, a, b, z, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  for (const k of ['x', 'y', 'z']) {
    const leave = (b[k] - z[k]) / 2;
    const arrive = 2 * (b[k] - a[k]) - leave;
    out[k] = (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * leave
      + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * arrive;
  }
  return out;
}
