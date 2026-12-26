import * as THREE from 'three';
import { livery } from './Livery.js';

// ============================================================
//  One mesh per thing that moves.
//
//  A rig is built as the editor needs it: every block, shaft, collar,
//  knuckle and plate its own mesh, so that any one of them can be picked,
//  painted or pulled off. STRIDER is 108 of them. In a fight none of that
//  is asked for, and all of it is paid for — each mesh is submitted once
//  for the picture and again for its shadow. Four machines were 395 meshes
//  and 6.0 ms of the 8.7 ms it took to hand a frame over, on a machine with
//  sixteen to spend on everything.
//
//  But almost none of those parts move against each other. A shin and the
//  armour bolted to it are one solid object, whatever the workbench thinks.
//  So everything riding the same joint is poured into one mesh, and what
//  told the parts apart — colour, how metal, how rough, whether it is a
//  lamp — travels on the vertices instead of on a material each.
//
//  Design notes:
//
//  - THE PARTS STAY WHERE THEY ARE, unseen. A shot leaves from where its
//    plate is and a wreck is thrown from the parts themselves, and both go
//    on asking the same objects the same questions. What a machine IS does
//    not change here, only what is drawn.
//
//  - WHICH IS WHY THIS CANNOT CHANGE A FIGHT. It happens when a machine is
//    first drawn, which is a different step on every computer. Freezing a
//    transform keeps the matrix it already had, to the bit.
//
//  - A LAMP THAT CHANGES BRIGHTNESS IS LEFT OUT. A blade or a thruster
//    lights up by turning its own material up, and it cannot do that from
//    inside somebody else's mesh.
// ============================================================

/** Groups something turns every frame. Whatever hangs below one rides it. */
const MOVING = new Set(['joint', 'spin', 'socket', 'ring']);

/** How bright a glow of 1 in the vertex means. Plates light at 1.9. */
const GLOW_RANGE = 4;

/**
 * The one material a whole machine is drawn with.
 *
 * MeshStandardMaterial with three of its uniforms turned into varyings. It
 * stays that class, rather than becoming a shader of its own, so the
 * shadows, the fog and the sky's reflection keep arriving the way they do
 * for everything else in the arena.
 */
export function bakedMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: 1, roughness: 1, emissiveIntensity: 0,
  });
  return livery(mat, 'baked', (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 surf;\nvarying vec4 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vSurf;')
      .replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = vSurf.y;')
      .replace('#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.x;')
      .replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor * vSurf.z * ${GLOW_RANGE.toFixed(1)};`);
  });
}

/** Everything drawn solid, by the frame it rides. */
function gather(rig) {
  const varying = new Set();
  for (const node of rig.equipNodes) {
    if (node.bladeGlow || node.boostFlare || node.shine) varying.add(node.accent);
  }
  const frames = new Map();
  const still = [];

  const walk = (object, frame, toFrame) => {
    for (const child of object.children) {
      child.updateMatrix();
      if (MOVING.has(child.name)) {
        walk(child, child, new THREE.Matrix4());
        continue;
      }
      const m = new THREE.Matrix4().multiplyMatrices(toFrame, child.matrix);
      if (child.isMesh) {
        const mat = child.material;
        // Flames, blade shells and guides are light laid over the picture,
        // not part of it, and every one of them comes and goes.
        if (!mat?.isMeshStandardMaterial || mat.transparent || varying.has(child)) continue;
        if (!frames.has(frame)) frames.set(frame, []);
        frames.get(frame).push({ mesh: child, m });
      } else if (child.isGroup) still.push(child);
      walk(child, frame, m);
    }
  };
  walk(rig.root, rig.root, new THREE.Matrix4());
  return { frames, still };
}

const _n = new THREE.Vector3();

/**
 * What a bone is made of once the machine is finished.
 *
 * Gold for an arm, blue for a leg: on the bench the colour says what a joint
 * DOES, which is the question being asked there. In a fight nobody is asking,
 * and it was the brightest thing on the machine.
 */
const BARE = { color: new THREE.Color(0x232a33), metal: 0.7, rough: 0.38 };

/** Pour `parts` into one geometry, in the space of the frame they ride. */
function pour(parts) {
  let verts = 0;
  let tris = 0;
  for (const { mesh } of parts) {
    const g = mesh.geometry;
    const n = g.attributes.position.count;
    // As many as there could be. A block arrives as loose triangles, two to
    // a face and sharing an edge, so a third of these are never written —
    // but a knuckle's neighbours need not share one, and guessing that they
    // did wrote past the end.
    verts += n;
    tris += g.index ? g.index.count : n;
  }
  const position = new Float32Array(verts * 3);
  const color = new Float32Array(verts * 3);
  // Four, for a boundary the card likes; the last is nothing.
  const normal = new Int8Array(verts * 4);
  // Where on its own part each point is, for the markings. Only plates have
  // any: a shaft leaves this at nothing, which is how the shader knows.
  const cell = new Float32Array(verts * 3);
  const span = new Float32Array(verts * 3);
  const surf = new Uint8Array(verts * 4);
  const index = verts > 65535 ? new Uint32Array(tris) : new Uint16Array(tris);
  let v = 0;
  let t = 0;

  for (const { mesh, m } of parts) {
    const g = mesh.geometry;
    const mat = mesh.material;
    const p = g.attributes.position.array;
    const c = mat.vertexColors ? g.attributes.color?.array : null;
    const e = m.elements;
    const nr = g.attributes.normal?.array;
    const nm = new THREE.Matrix3().getNormalMatrix(m).elements;
    const cl = g.attributes.cell?.array;
    const sp = g.attributes.span?.array;
    const bare = mat.userData.bone;
    const paint = bare ? BARE.color : mat.color;
    const metal = Math.round((bare ? BARE.metal : mat.metalness) * 255);
    const rough = Math.round((bare ? BARE.rough : mat.roughness) * 255);
    // The flash of being hit is an emissive too, and it is not the part's
    // own. Only a lamp's is baked in.
    const glow = mesh.userData.lamp
      ? Math.min(255, Math.round((mat.emissiveIntensity / GLOW_RANGE) * 255)) : 0;

    const put = (i) => {
      const x = p[i * 3];
      const y = p[i * 3 + 1];
      const z = p[i * 3 + 2];
      position[v * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      position[v * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      position[v * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      color[v * 3] = c ? c[i * 3] : paint.r;
      color[v * 3 + 1] = c ? c[i * 3 + 1] : paint.g;
      color[v * 3 + 2] = c ? c[i * 3 + 2] : paint.b;
      if (nr) {
        const nx = nr[i * 3];
        const ny = nr[i * 3 + 1];
        const nz = nr[i * 3 + 2];
        _n.set(
          nm[0] * nx + nm[3] * ny + nm[6] * nz,
          nm[1] * nx + nm[4] * ny + nm[7] * nz,
          nm[2] * nx + nm[5] * ny + nm[8] * nz,
        ).normalize();
        normal[v * 4] = Math.round(_n.x * 127);
        normal[v * 4 + 1] = Math.round(_n.y * 127);
        normal[v * 4 + 2] = Math.round(_n.z * 127);
      }
      if (cl) {
        for (let k = 0; k < 3; k++) {
          cell[v * 3 + k] = cl[i * 3 + k];
          span[v * 3 + k] = sp[i * 3 + k];
        }
      }
      surf[v * 4] = metal;
      surf[v * 4 + 1] = rough;
      surf[v * 4 + 2] = glow;
      return v++;
    };

    const n = g.attributes.position.count;
    if (g.index) {
      const base = v;
      for (let i = 0; i < n; i++) put(i);
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) index[t++] = base + idx[i];
      continue;
    }
    const at3 = (arr, a, b) => arr[a * 3] === arr[b * 3]
      && arr[a * 3 + 1] === arr[b * 3 + 1] && arr[a * 3 + 2] === arr[b * 3 + 2];
    const same = (a, b) => at3(p, a, b) && (!nr || at3(nr, a, b));
    for (let i = 0; i < n; i += 6) {
      const a = put(i);
      put(i + 1);
      put(i + 2);
      index[t++] = a;
      index[t++] = a + 1;
      index[t++] = a + 2;
      for (let k = i + 3; k < Math.min(i + 6, n); k++) {
        let at = -1;
        for (let j = 0; j < 3; j++) if (same(k, i + j)) { at = a + j; break; }
        index[t++] = at >= 0 ? at : put(k);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  // Copied, not viewed: a view keeps the whole of what it looks into.
  geo.setAttribute('position', new THREE.BufferAttribute(position.slice(0, v * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(color.slice(0, v * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal.slice(0, v * 4), 4, true));
  geo.setAttribute('cell', new THREE.BufferAttribute(cell.slice(0, v * 3), 3));
  geo.setAttribute('span', new THREE.BufferAttribute(span.slice(0, v * 3), 3));
  geo.setAttribute('surf', new THREE.BufferAttribute(surf.slice(0, v * 4), 4, true));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Pour a finished rig into one mesh per moving frame.
 *
 * @param {import('./Rig.js').Rig} rig
 * @returns {{material: THREE.Material, meshes: THREE.Mesh[]}}
 */
export function bakeRig(rig) {
  const { frames, still } = gather(rig);
  const material = bakedMaterial();
  const meshes = [];
  for (const [frame, parts] of frames) {
    const mesh = new THREE.Mesh(pour(parts), material);
    mesh.name = 'baked';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // It sits exactly on the frame it was poured in.
    mesh.matrixAutoUpdate = false;
    frame.add(mesh);
    meshes.push(mesh);
    for (const { mesh: part } of parts) {
      part.visible = false;
      part.matrixAutoUpdate = false;
    }
  }
  // Nothing between one joint and the next is ever written to again, and
  // working its matrix out afresh every step was most of what posing a
  // machine did.
  for (const group of still) group.matrixAutoUpdate = false;
  return { material, meshes };
}
