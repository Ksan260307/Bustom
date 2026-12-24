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
        varying vec2 vEdge;
        void main() {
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

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.mesh.removeFromParent();
  }
}
