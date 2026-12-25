import * as THREE from 'three';
import { BONE } from '../core/constants.js';
import { SHAPE } from '../core/Shapes.js';

// ============================================================
//  The other side of a machine.
//
//  An arm is a shoulder with twenty things hanging off it, and mirroring it
//  mirrored the shoulder. What is reflected here is the whole of a part
//  lifted out as a document of its own, which is then put down like any
//  other, so nothing about a joint, a plate or a carving can be left behind.
//
//  THE SWING IS NOT TURNED ROUND. It was, from when a joint turned about its
//  own axis and the two hips of a pair were back to back. The walk has been
//  worked out in the machine's own frame since, and turning it round as well
//  sent one of the legs backwards: on the floor, at five metres a second, one
//  foot went back at 3.8 and the other FORWARD at 1.7.
// ============================================================

/**
 * A part document as it is in a mirror, left for right, about its own root.
 * Changed in place.
 */
export function reflect(doc) {
  for (const p of doc.parts.values()) {
    if (p.mount) {
      const { pos, rot } = p.mount;
      p.mount.pos = [-pos[0], pos[1], pos[2]];
      p.mount.rot = [rot[0], -rot[1], -rot[2], rot[3]];
    }
    // The one shape that is not itself in a mirror, and whose cells would
    // not be that shape any more.
    if (p.vox && p.shape !== SHAPE.TETRA) p.vox.flipX();
    // Like a mirrored propeller.
    if (p.spin) p.spin = { ...p.spin, dir: -p.spin.dir };
  }
  return doc;
}

/**
 * Legs that were put down as the other half of a pair while the swing was
 * still being turned round, set right.
 *
 * Only one of two that match: somebody who turned both round has a machine
 * that walks backwards, and may well want it. And only once. There is a
 * switch for turning a leg round, and what is done with it from now on is
 * meant, so a document says when it has been through here.
 *
 * @returns {number} how many joints it was
 */
export function evenLegs(assembly) {
  if (assembly.evened) return 0;
  assembly.evened = true;
  const at = new Map();
  const legs = [];
  assembly.walk((p) => {
    const m = new THREE.Matrix4();
    if (p.mount) {
      m.compose(
        new THREE.Vector3(...p.mount.pos),
        new THREE.Quaternion(...p.mount.rot),
        new THREE.Vector3(1, 1, 1),
      );
    }
    if (at.has(p.parent)) m.premultiply(at.get(p.parent));
    at.set(p.id, m);
    if (p.kind === 'bone' && p.boneType === BONE.LEG) legs.push(p);
  });
  const where = (p) => new THREE.Vector3().setFromMatrixPosition(at.get(p.id));
  const wrong = legs.filter((p) => {
    if (!p.invert) return false;
    const over = where(p);
    over.x = -over.x;
    return legs.some((q) => !q.invert && Math.abs(q.length - p.length) < 0.01
      && where(q).distanceTo(over) < 0.05);
  });
  for (const p of wrong) p.invert = false;
  return wrong.length;
}
