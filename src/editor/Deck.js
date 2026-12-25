import * as THREE from 'three';
import { drawFloor, layFloor, stroke, fill } from '../game/FloorPlan.js';

// ============================================================
//  Where the machine is built.
//
//  It was a dark disc with a grid laid over it and a blue ring round the
//  edge, in the middle of nothing. The grid was the only measure of size and
//  was one screen pixel wide at every distance, so it crawled; the front was
//  a flat cone on a stick.
//
//  Now it is a deck. What is drawn on it is there to be read: a metre to the
//  square with the metres counted along one side, a ring marked every
//  fifteen degrees because that is what a turn snaps to, and a lane out of
//  the front, which is the way the machine will leave.
//
//  One floor and one wall, a draw call each, with nothing in them that moves.
// ============================================================

/** Metres. */
const RADIUS = 14;
const WALL = 31;
const WALL_UP = 17;
/** How many sections the wall is in. */
const BAYS = 18;

const TAU = Math.PI * 2;
/** The colour of everything on the bench that is a line and not a machine. */
export const GUIDE = 0x5ff0dc;
export const GUIDE_PALE = 0xc4fff5;

function arc(ctx, r, width, from = 0, to = TAU) {
  ctx.beginPath();
  ctx.arc(0, 0, r, from, to);
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawDeck({ glow, shade, paint }) {
  // Plates, two metres square, no two quite the same.
  for (let i = -7; i < 7; i++) {
    for (let j = -7; j < 7; j++) {
      const odd = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      const v = Math.round(112 + odd * 26);
      shade.fillStyle = `rgb(${v},${v},${v})`;
      shade.fillRect(i * 2, j * 2, 2, 2);
    }
  }
  shade.strokeStyle = 'rgb(58,58,58)';
  for (let i = -7; i <= 7; i++) {
    stroke(shade, [[i * 2, -RADIUS], [i * 2, RADIUS]], 0.05);
    stroke(shade, [[-RADIUS, i * 2], [RADIUS, i * 2]], 0.05);
  }
  // What it turns on: worn lighter than the rest.
  shade.fillStyle = 'rgb(164,164,164)';
  shade.beginPath();
  shade.arc(0, 0, 2.4, 0, TAU);
  shade.fill();

  // A metre to the square. Faint: it is a ruler, not a pattern.
  paint.strokeStyle = 'rgb(104,104,104)';
  for (let i = -13; i <= 13; i++) {
    const half = Math.sqrt(12.8 * 12.8 - Math.min(12.8, Math.abs(i)) ** 2);
    if (!half) continue;
    stroke(paint, [[i, -half], [i, half]], 0.045);
    stroke(paint, [[-half, i], [half, i]], 0.045);
  }
  paint.strokeStyle = 'rgb(150,150,150)';
  stroke(paint, [[-12.8, 0], [12.8, 0]], 0.06);
  stroke(paint, [[0, -12.8], [0, 12.8]], 0.06);

  // And how many of them, along the right-hand side.
  paint.fillStyle = '#fff';
  paint.font = '700 0.42px "JetBrains Mono", Consolas, monospace';
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  for (let m = 4; m <= 12; m += 2) {
    // The sheet is seen from above with the front at the bottom of it, so a
    // number written straight on would be read from behind the machine.
    paint.save();
    paint.translate(m, 0.36);
    paint.fillText(String(m), 0, 0);
    paint.restore();
    paint.fillRect(m - 0.03, -0.14, 0.06, 0.28);
  }

  // The turntable, and the fifteen degrees a turn goes by.
  arc(glow, 2.4, 0.055);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const long = i % 6 === 0 ? 0.42 : i % 3 === 0 ? 0.26 : 0.13;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    stroke(glow, [[c * 2.52, s * 2.52], [c * (2.52 + long), s * (2.52 + long)]], 0.055);
  }

  // The way out: three marks and two rails.
  for (let i = 0; i < 3; i++) {
    const z = 3.5 + i * 0.72;
    const w = 0.62 - i * 0.1;
    fill(glow, [[-w, z], [0, z + 0.42], [w, z], [w, z + 0.13], [0, z + 0.55], [-w, z + 0.13]]);
  }
  for (const x of [-1.7, 1.7]) {
    for (let z = 3.5; z < 12.4; z += 1) stroke(glow, [[x, z], [x, z + 0.62]], 0.06);
    paint.strokeStyle = 'rgb(200,200,200)';
    stroke(paint, [[x * 1.13, 3.4], [x * 1.13, 12.6]], 0.09);
  }

  // The edge, open where the lane goes through it.
  const gap = Math.asin(2 / 13.3);
  arc(glow, 13.3, 0.07, Math.PI / 2 + gap, Math.PI / 2 - gap + TAU);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + TAU / 24;
    if (Math.abs(Math.sin(a) - 1) < 0.05) continue;
    arc(glow, 13.62, 0.16, a - 0.1, a + 0.1);
  }
}

/**
 * The wall, worked out where it is drawn.
 *
 * Eighteen bays with a rib between each and a light up the rib. A light a
 * hand's width across and thirty metres off is thinner than a pixel, so each
 * is widened to the pixel it is in and dimmed by as much.
 */
function buildWall() {
  const geo = new THREE.CylinderGeometry(WALL, WALL, WALL_UP, 72, 1, true);
  geo.translate(0, WALL_UP / 2 - 1.2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLight: { value: new THREE.Color(GUIDE) } },
    vertexShader: `
      varying vec2 vAt;
      void main() {
        vAt = vec2(uv.x * ${BAYS.toFixed(1)}, position.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 vAt;
      uniform vec3 uLight;
      const float BAY = ${((TAU * WALL) / BAYS).toFixed(3)};
      float line(float d, float half_) {
        float px = max(fwidth(d), 1e-4);
        float w = max(half_, px * 0.5);
        return (1.0 - smoothstep(w - px * 0.5, w + px * 0.5, abs(d))) * half_ / w;
      }
      void main() {
        float n = floor(vAt.x);
        float x = (vAt.x - n - 0.5) * BAY;
        float y = vAt.y;
        float up = clamp(y / ${(WALL_UP - 1.2).toFixed(1)}, 0.0, 1.0);

        // Leaning in towards the top, so the bays are doors and not windows.
        float rib = BAY * 0.5 - 0.55 - y * 0.075;
        float door = smoothstep(rib + 0.06, rib - 0.06, abs(x));
        vec3 c = mix(vec3(0.010, 0.022, 0.027), vec3(0.0045, 0.0105, 0.0135), door);
        // Panels in the door, just.
        c *= 1.0 - 0.35 * door * line(mod(y + 0.6, 2.4) - 1.2, 0.03);
        c *= 1.0 - 0.35 * door * line(x, 0.04);
        // The deck's own light on the foot of it, and under that nothing: the
        // deck stands in the middle of a shaft.
        float foot = smoothstep(-1.1, 0.25, y);
        c = c * foot + uLight * 0.017 * exp(-max(y, 0.0) * 0.55) * foot * foot;

        float odd = mod(n, 3.0);
        float lamp = line(abs(x) - rib - 0.02, 0.035) * step(0.4, y) * step(y, 10.5);
        c += uLight * lamp * (odd < 0.5 ? 0.62 : 0.17);
        c += uLight * line(y - 0.25, 0.03) * 0.34;
        // A mark over every third door.
        float brow = line(y - 11.0 + abs(x) * 0.28, 0.05) * step(abs(x), 2.2);
        c += uLight * brow * (odd < 0.5 ? 0.45 : 0.0);

        gl_FragColor = vec4(c, 1.0 - smoothstep(0.55, 1.0, up));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    // From inside. Pull the camera back through it and it is not there.
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
  });
  const wall = new THREE.Mesh(geo, mat);
  wall.renderOrder = -1;
  return wall;
}

export class Deck {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    this.plan = drawFloor(drawDeck, RADIUS);
    this.floor = new THREE.Mesh(
      new THREE.CircleGeometry(RADIUS, 72),
      layFloor(new THREE.MeshStandardMaterial({
        color: 0x18222a, roughness: 0.55, metalness: 0.2, envMapIntensity: 0.5,
      }), this.plan, { radius: RADIUS, light: GUIDE, bright: 0.72, paint: 0xa9c4c8, shine: 0.16 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = -0.001;
    this.floor.receiveShadow = true;
    this.group.add(this.floor);

    this.wall = buildWall();
    this.group.add(this.wall);
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.floor, this.wall]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.plan?.dispose();
  }
}
