import * as THREE from 'three';
import { STANDARD_COLORS } from './Palette.js';

// ============================================================
//  The markings: seams, and the light that runs in them.
//
//  A machine at night was a dark shape on a dark place, told from the next
//  one by a dot on the minimap. What a person reads first is a bright line,
//  so a machine carries its own: a circuit cut into every plate, lit in the
//  colour of whose side it is on, which brightens as it pushes and fails as
//  it is shot to pieces.
//
//  Drawn from where on the part a point is, in metres, rather than from a
//  picture: there are no texture coordinates on a machine somebody built
//  out of blocks, and a line kept to a width in metres is the same line on
//  a drone and on a siege frame.
//
//  A line thinner than a pixel is dimmed instead of drawn thin, because a
//  thin one crawls. At the scale the automatic resolution settles at, most
//  of a machine's lines ARE thinner than a pixel past twenty metres.
// ============================================================

/** Whose light it is. */
export const ENERGY = { mine: 0x2ff3dc, theirs: 0xff4a26, ace: 0xffb020 };

/** The one swatch in the palette that has always been called a glow. */
const LAMP = new THREE.Color(STANDARD_COLORS[15]);

const VERTEX_HEAD = `
attribute vec3 cell;
attribute vec3 span;
varying vec3 vCell;
varying vec3 vHalf;
`;

const FRAGMENT_HEAD = `
varying vec3 vCell;
varying vec3 vHalf;
uniform vec3 uEnergy;
uniform float uPower;
uniform float uFlow;

/** How much of this pixel a line of half-width w covers, d away from it. */
float inked(float d, float w) {
  float px = max(fwidth(d), 1e-5);
  return (1.0 - smoothstep(w - px * 0.5, w + px, d)) * min(1.0, 0.25 + w / px);
}

/** x: the lit line, y: the dark seam, z: how much of a raised panel this is. */
vec3 markings(vec3 c, vec3 h) {
  vec3 n = abs(normalize(cross(dFdx(c), dFdy(c))));
  vec2 p; vec2 e;
  if (n.x > n.y && n.x > n.z) { p = c.zy; e = h.zy; }
  else if (n.z > n.y) { p = c.xy; e = h.xy; }
  else { p = c.xz; e = h.xz; }
  // Along the plate, whichever way it is long.
  if (e.x > e.y * 1.15) { p = p.yx; e = e.yx; }
  float faced = smoothstep(0.78, 0.92, max(n.x, max(n.y, n.z)));
  if (e.x < 0.1) return vec3(0.0);

  float across = abs(p.x) / e.x;
  float along = p.y / e.y;
  // Which cut of circuit, from the size: a pair of legs is a pair.
  float kind = fract(dot(h, vec3(3.17, 5.71, 7.39)));
  // Runs straight, steps outward at forty-five degrees, runs straight again.
  float turn = kind < 0.5 ? 1.0 : -1.0;
  float step_ = clamp((along * turn + 0.12) * e.y / (e.x * 0.32), 0.0, 1.0);
  float rail = mix(0.26, 0.58, step_) * e.x;
  float w = clamp(e.x * 0.022, 0.004, 0.026);
  float off = abs(abs(p.x) - rail) * mix(0.72, 1.0, step(0.001, abs(step_ - 0.5) - 0.499));
  float ends = 1.0 - smoothstep(0.80, 0.84, abs(along));
  float lit = inked(off, w) * ends;
  // One in three wears a single bar instead of a pair.
  if (kind > 0.66) lit = inked(abs(p.x), w * 1.3) * (1.0 - smoothstep(0.5, 0.54, abs(along - 0.12 * turn)));

  float seam = inked(abs(across - 0.84) * e.x, w * 0.45) * (1.0 - smoothstep(0.86, 0.9, abs(along)));
  seam = max(seam, inked(abs(abs(along) - 0.88) * e.y, w * 0.45) * (1.0 - smoothstep(0.82, 0.86, across)));
  float panel = step(abs(p.x), rail) * step(abs(along), 0.82);
  return vec3(lit, seam, panel) * faced;
}
`;

/**
 * Give a machine's paint its markings.
 *
 * @param {THREE.MeshStandardMaterial} mat drawn with vertex colours
 * @param {string} key  what else has been done to this material's shader
 * @param {(shader: object) => void} [also] and the doing of it
 */
export function livery(mat, key, also = null) {
  const fx = {
    uEnergy: { value: new THREE.Color(ENERGY.mine) },
    uPower: { value: 1 },
    uFlow: { value: 0 },
  };
  mat.userData.livery = fx;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, fx);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>${VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = cell;\nvHalf = span;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 mark = vHalf.x > 0.0 ? markings(vCell, vHalf) : vec3(0.0);
        float lamp = 1.0 - step(0.02, distance(vColor, vec3(${LAMP.toArray().map((v) => v.toFixed(4)).join(', ')})));
        mark *= 1.0 - lamp;
        diffuseColor.rgb *= (1.0 - 0.7 * mark.y) * (1.0 + 0.16 * mark.z) * (1.0 - 0.8 * max(mark.x, lamp));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // A pulse that travels up the line, so it reads as running and not as paint.
        float beat = 0.72 + 0.5 * pow(0.5 + 0.5 * sin(vCell.y * 5.0 - uFlow), 6.0);
        totalEmissiveRadiance += uEnergy * uPower * (mark.x * 2.3 * beat + lamp * 2.1);
        // The edge of a machine against the dark, which is most of what
        // tells one from the wall behind it.
        float edge = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 3.0);
        totalEmissiveRadiance += (vec3(0.10, 0.17, 0.24) + uEnergy * 0.07) * edge;`);
    also?.(shader);
  };
  mat.customProgramCacheKey = () => `livery-${key}`;
  return mat;
}
