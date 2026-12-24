import * as THREE from 'three';

// ============================================================
//  An arena's furniture, handed over in a few pieces instead of a hundred.
//
//  A pillar is three or four meshes and a platform is two, and the practice
//  field came to 101 of them, each submitted for the picture and again for
//  its shadow. They are two materials between the lot and they never move,
//  so they are poured into one mesh per material and drawn in two.
//
//  A pillar does come DOWN, though, which is the one thing that would have
//  been lost. So each one remembers which stretch of the poured mesh is
//  its own, and is taken out by folding that stretch flat: every corner on
//  the same spot is no triangles at all, and putting it back is a copy.
// ============================================================

const _normal = new THREE.Matrix3();
const _v = new THREE.Vector3();

/** What has to match for two meshes to be drawn as one. */
const kind = (m) => `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}`;

/** Pour one kind. @returns {{mesh: THREE.Mesh, spans: Map<THREE.Mesh, number[]>}} */
function pour(list) {
  let verts = 0;
  let count = 0;
  for (const m of list) {
    const g = m.geometry;
    verts += g.attributes.position.count;
    count += g.index ? g.index.count : g.attributes.position.count;
  }
  const position = new Float32Array(verts * 3);
  const normal = new Float32Array(verts * 3);
  const uv = new Float32Array(verts * 2);
  const index = verts > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  const spans = new Map();
  let v = 0;
  let t = 0;
  for (const m of list) {
    const { position: p, normal: n, uv: w } = m.geometry.attributes;
    m.updateMatrix();
    _normal.getNormalMatrix(m.matrix);
    spans.set(m, [v, p.count]);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(m.matrix).toArray(position, (v + i) * 3);
      _v.fromBufferAttribute(n, i).applyMatrix3(_normal).normalize()
        .toArray(normal, (v + i) * 3);
      uv[(v + i) * 2] = w.getX(i);
      uv[(v + i) * 2 + 1] = w.getY(i);
    }
    const idx = m.geometry.index;
    const total = idx ? idx.count : p.count;
    for (let i = 0; i < total; i++) index[t++] = v + (idx ? idx.getX(i) : i);
    v += p.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, list[0].material);
  mesh.name = 'furniture';
  mesh.castShadow = list[0].castShadow;
  mesh.receiveShadow = list[0].receiveShadow;
  mesh.matrixAutoUpdate = false;
  return { mesh, spans };
}

/**
 * Everything in an arena that stands still.
 *
 * The meshes handed in are kept but not drawn: they are what the rest of the
 * game calls a pillar, and `visible` on one goes on meaning what it did.
 */
export class Furniture {
  /** @param {THREE.Mesh[]} meshes placed, and not in the scene */
  constructor(meshes) {
    const kinds = new Map();
    for (const m of meshes) {
      const k = kind(m);
      if (!kinds.has(k)) kinds.set(k, []);
      kinds.get(k).push(m);
    }
    /** What goes in the scene. */
    this.meshes = [];
    /** Which stretch of which poured mesh each one became. */
    this._spans = new Map();
    for (const list of kinds.values()) {
      const { mesh, spans } = pour(list);
      this.meshes.push(mesh);
      for (const [m, span] of spans) this._spans.set(m, { mesh, span, kept: null });
    }
    // Poured, so the originals are never uploaded and never drawn.
    for (const m of meshes) m.geometry.dispose();
  }

  /** Stand one up, or take it away. */
  show(m, on) {
    m.visible = !!on;
    const s = this._spans.get(m);
    if (!s) return this;
    const attr = s.mesh.geometry.attributes.position;
    const from = s.span[0] * 3;
    const size = s.span[1] * 3;
    if (on) {
      if (!s.kept) return this;
      attr.array.set(s.kept, from);
      s.kept = null;
    } else {
      if (s.kept) return this;
      s.kept = attr.array.slice(from, from + size);
      for (let i = 0; i < size; i++) attr.array[from + i] = s.kept[i % 3];
    }
    attr.addUpdateRange(from, size);
    attr.needsUpdate = true;
    return this;
  }
}
