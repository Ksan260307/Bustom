import * as THREE from 'three';
import { burning } from '../game/Glow.js';

// ============================================================
//  Shine : the six plates that are only to look at.
//
//  Light laid over the picture, like the flame off a BOOST plate, and read by
//  nothing in a fight. Everything that moves here is a mesh and not a group,
//  because a machine that has been baked has had its groups frozen: see
//  RigBake.js.
// ============================================================

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

const light = (own, color, opacity) => {
  const mat = burning(new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true,
  }));
  own.materials.push(mat);
  return mat;
};
const put = (own, group, geo, mat) => {
  own.geometries.push(geo);
  // Not part of how big the machine is, which decides how it is hit.
  geo.boundingBox = new THREE.Box3();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  group.add(mesh);
  return mesh;
};

/** Fading to nothing along its length: additive, so dark is not there. */
function fade(geo, from, to) {
  const p = geo.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 1 - Math.min(1, Math.max(0, (p.getY(i) - from) / (to - from)));
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
}

export const SHINES = {
  /** A beam out of the front of it. */
  lamp: {
    build(s, own, group, d, color) {
      const long = d * 7;
      const mat = light(own, color, 0.34);
      mat.vertexColors = true;
      s.beam = put(own, group, fade(new THREE.CylinderGeometry(d * 1.7, d * 0.3, long, 18, 6, true).translate(0, long / 2, 0), 0, long), mat);
      s.disc = put(own, group, new THREE.SphereGeometry(d * 0.34, 10, 6), light(own, color, 0.9));
    },
    run(s) { s.beam.material.opacity = 0.32 + 0.02 * Math.sin(s.t * 9); },
  },

  /** Off, and on, and off. */
  beacon: {
    build(s, own, group, d, color) {
      s.ball = put(own, group, new THREE.SphereGeometry(d * 0.5, 12, 8).translate(0, d * 0.2, 0), light(own, color, 0.9));
      s.halo = put(own, group, new THREE.SphereGeometry(d * 1.1, 12, 8).translate(0, d * 0.2, 0), light(own, color, 0.25));
    },
    run(s) {
      const k = Math.max(0, Math.sin(s.t * 3.2)) ** 2;
      s.ball.material.opacity = 0.1 + 0.9 * k;
      s.halo.material.opacity = 0.35 * k;
      s.halo.scale.setScalar(0.6 + 0.6 * k);
      s.node.accent.material.emissiveIntensity = 0.5 + 3.5 * k;
    },
  },

  /** Two rings round the whole machine, at the height it is stuck at. */
  aura: {
    build(s, own, group, d, color, rig) {
      s.rings = [0, 1].map((i) => put(own, rig.root,
        new THREE.TorusGeometry(1, 0.035 - i * 0.012, 5, 56, Math.PI * (1.6 - i * 0.5)).rotateX(Math.PI / 2), light(own, color, 0.85)));
    },
    run(s, rig) {
      const wide = rig.girth();
      s.node.group.getWorldPosition(_v);
      rig.root.worldToLocal(_v);
      s.rings.forEach((ring, i) => {
        ring.position.set(0, _v.y, 0);
        ring.scale.setScalar(wide * (1.12 + i * 0.12 + 0.03 * Math.sin(s.t * 2 + i)));
        ring.rotation.set(0.1 * Math.sin(s.t * 0.9 + i), s.t * (i ? -1.7 : 1.1), 0.1 * Math.cos(s.t * 0.7 + i));
      });
    },
  },

  /** A band of light left behind it, as long as it is fast. */
  trail: {
    build(s, own, group, d, color, rig) {
      const mat = light(own, color, 0.7);
      mat.vertexColors = true;
      // A cross of two, so there is always one to be seen from anywhere.
      s.bands = [0, 1].map((i) => put(own, rig.root,
        fade(new THREE.PlaneGeometry(d * 0.8, 1, 1, 5).translate(0, 0.5, 0).rotateY((i * Math.PI) / 2), 0, 1), mat));
      s.long = 0;
      s.way = new THREE.Vector3(0, 0, -1);
    },
    run(s, rig, dt, cue) {
      const v = cue.velocity;
      if (v) _w.copy(v).applyQuaternion(rig.root.getWorldQuaternion(_q).invert()); else _w.set(0, 0, 9 + 5 * Math.sin(s.t * 1.3));
      const fast = _w.length();
      const k = 1 - Math.exp(-dt * 9);
      if (fast > 0.5) s.way.lerp(_w.divideScalar(-fast), k).normalize();
      s.long += (Math.min(16, fast * 0.42) - s.long) * k;
      s.node.group.getWorldPosition(_v);
      rig.root.worldToLocal(_v);
      _q.setFromUnitVectors(UP, s.way);
      for (const b of s.bands) {
        b.position.copy(_v);
        b.quaternion.copy(_q);
        b.scale.set(1, Math.max(0.01, s.long), 1);
        b.visible = s.long > 0.4;
      }
    },
  },

  /** Puffs, out along the way it faces, bent back by going anywhere. */
  smoke: {
    build(s, own, group, d, color, rig) {
      s.puffs = Array.from({ length: 9 }, () => {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
        own.materials.push(mat);
        return put(own, rig.root, new THREE.IcosahedronGeometry(d * 0.42, 1), mat);
      });
    },
    run(s, rig, dt, cue) {
      const v = cue.velocity;
      rig.root.updateWorldMatrix(true, false);
      _m.copy(rig.root.matrixWorld).invert().multiply(s.node.group.matrixWorld);
      const wind = v ? _w.copy(v).applyQuaternion(rig.root.getWorldQuaternion(_q).invert()).multiplyScalar(-0.35) : _w.set(0, 0, 0);
      const hard = 1 + (cue.boost ?? 0) * 1.4;
      s.puffs.forEach((p, i) => {
        const u = (s.t * 0.7 * hard + i / s.puffs.length) % 1;
        p.position.set(Math.sin(i * 5.1) * 0.18 * u, 0.1 + u * 2.6 * hard, Math.cos(i * 3.7) * 0.18 * u).applyMatrix4(_m);
        p.position.addScaledVector(wind, u);
        p.position.y += u * u * 0.9;
        p.scale.setScalar(0.35 + 1.7 * u);
        p.material.opacity = 0.5 * Math.min(1, u * 8) * (1 - u) ** 1.4;
      });
    },
  },

  /** On the floor where it came down, and gone. */
  crest: {
    build(s, own, group, d, color, rig) {
      s.marks = [
        new THREE.RingGeometry(0.93, 1, 40), new THREE.RingGeometry(0.62, 0.68, 6), new THREE.RingGeometry(0.62, 0.68, 6, 1, Math.PI / 6),
        new THREE.RingGeometry(0.3, 0.36, 24),
      ].map((geo) => put(own, rig.root, geo.rotateX(-Math.PI / 2), light(own, color, 0)));
      s.at = new THREE.Vector3();
      s.age = 9;
    },
    run(s, rig, dt, cue) {
      s.age += dt;
      rig.root.updateWorldMatrix(true, false);
      if (cue.landed) {
        s.age = 0;
        s.at.setFromMatrixPosition(rig.root.matrixWorld);
        s.at.y = cue.floor ?? s.at.y - rig.stands();
      }
      const u = Math.min(1, s.age / 0.9);
      const wide = rig.girth();
      _v.copy(s.at);
      rig.root.worldToLocal(_v);
      rig.root.getWorldQuaternion(_q).invert();
      s.marks.forEach((m, i) => {
        m.visible = u < 1;
        m.position.copy(_v);
        m.position.y += 0.06 + i * 0.01;
        m.quaternion.copy(_q).multiply(_turn.setFromAxisAngle(UP, s.age * (i % 2 ? 1.4 : -1)));
        m.scale.setScalar(wide * (0.7 + 1.1 * (1 - (1 - u) ** 3)));
        m.material.opacity = 0.95 * (1 - u) ** 1.5;
      });
    },
  },
};

/** @returns what `runShines` needs, or null for a plate with none */
export function buildShine(kind, node, group, color, rig) {
  const kin = SHINES[kind];
  if (!kin) return null;
  const s = { kind, node, t: 0 };
  kin.build(s, { geometries: rig._owned, materials: rig._ownedMaterials }, group, node.part.size, color, rig);
  return s;
}

export function runShine(s, rig, dt, cue) {
  s.t += dt;
  SHINES[s.kind].run(s, rig, dt, cue);
}
