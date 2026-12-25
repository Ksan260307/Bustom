import { armourGeometry } from '../core/Armour.js';

// ============================================================
//  What a shape looks like, on the button that picks it.
//
//  There are twenty, five to a row, in a panel two hundred pixels wide. As
//  words that left room for one character and an ellipsis: 立…, カ…, 円…,
//  円…, and two of those four are different shapes.
//
//  Drawn from the same sheet the block itself is cut from, so a shape that
//  is added or changed is right here without anybody drawing it again.
// ============================================================

/** Drawn at twice the size it is shown, for screens that can use it. */
const PX = 56;
/** From the front, the right, and above: the way the bench opens. */
const YAW = 0.62;
const PITCH = 0.5;
/** Over the left shoulder. */
const LIGHT = [-0.42, 0.72, 0.55];
/** In shadow, and in light. */
const DARK = [24, 62, 66];
const PALE = [226, 255, 250];

const _drawn = new Map();

function draw(id) {
  const cv = document.createElement('canvas');
  cv.width = PX;
  cv.height = PX;
  const g = cv.getContext('2d');
  const geo = g ? armourGeometry(id, [1, 1, 1]) : null;
  if (!geo) return cv;

  const p = geo.attributes.position.array;
  const cy = Math.cos(YAW); const sy = Math.sin(YAW);
  const cp = Math.cos(PITCH); const sp = Math.sin(PITCH);
  // Turned, then tipped: across, up, and towards.
  const see = (x, y, z) => {
    const a = x * cy - z * sy;
    const b = x * sy + z * cy;
    return [a, y * cp - b * sp, y * sp + b * cp];
  };
  const faces = [];
  let most = 0;
  for (let i = 0; i < p.length; i += 9) {
    const v = [0, 3, 6].map((o) => see(p[i + o] - 0.5, p[i + o + 1] - 0.5, p[i + o + 2] - 0.5));
    const [a, b, c] = v;
    for (const [x, y] of v) most = Math.max(most, Math.abs(x), Math.abs(y));
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const long = Math.hypot(nx, ny, nz);
    if (long < 1e-9 || nz <= 0) continue;
    const lit = Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / long);
    faces.push({ v, far: a[2] + b[2] + c[2], lit });
  }
  faces.sort((a, b) => a.far - b.far);

  // Up to the edges of the button, or an octahedron is a crumb beside a cube.
  const k = PX * Math.min(0.72, 0.46 / most);
  g.lineJoin = 'round';
  g.lineWidth = 1;
  for (const { v, lit } of faces) {
    const s = Math.min(1, lit * 1.05) ** 1.2;
    g.fillStyle = `rgb(${DARK.map((d, i) => Math.round(d + (PALE[i] - d) * s)).join(',')})`;
    // Outlined in itself, or the seams between triangles show through.
    g.strokeStyle = g.fillStyle;
    g.beginPath();
    v.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](PX / 2 + x * k, PX / 2 - y * k));
    g.closePath();
    g.fill();
    g.stroke();
  }
  geo.dispose();
  return cv;
}

/**
 * @param {string} id one of SHAPE
 * @returns {HTMLCanvasElement} a new one each time: an element is in one place
 */
export function shapeIcon(id) {
  if (!_drawn.has(id)) _drawn.set(id, draw(id));
  const cv = document.createElement('canvas');
  cv.width = PX;
  cv.height = PX;
  cv.className = 'shapeicon';
  cv.getContext('2d')?.drawImage?.(_drawn.get(id), 0, 0);
  return cv;
}
