import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Rig } from '../src/core/Rig.js';
import { Assembly } from '../src/core/Assembly.js';
import { PRESETS, PRESET_LIST } from '../src/core/Roster.js';

// ============================================================
//  One mesh per joint.
//
//  Everything here is one claim said several ways: a machine that has been
//  poured is the same machine. Same surface in the same place, in the same
//  pose, throwing the same wreck and firing from the same plate — and only
//  cheaper to draw.
// ============================================================

/** What is on screen: every solid mesh that is really visible. */
function drawn(root) {
  const out = [];
  root.traverseVisible((o) => {
    if (o.isMesh && o.material.isMeshStandardMaterial && !o.material.transparent) out.push(o);
  });
  return out;
}

/** Total surface area and its centre, in the world. */
function surface(root) {
  root.updateMatrixWorld(true);
  let area = 0;
  const centre = new THREE.Vector3();
  const [a, b, c, ab, ac] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (const mesh of drawn(root)) {
    const pos = mesh.geometry.attributes.position;
    const idx = mesh.geometry.index;
    const n = idx ? idx.count : pos.count;
    const at = (i) => (idx ? idx.getX(i) : i);
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(pos, at(i)).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(pos, at(i + 1)).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(pos, at(i + 2)).applyMatrix4(mesh.matrixWorld);
      const s = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() / 2;
      area += s;
      centre.addScaledVector(a.add(b).add(c).divideScalar(3), s);
    }
  }
  return { area, centre: centre.divideScalar(area) };
}

/** Bend everything that bends, and turn everything that turns. */
function pose(rig) {
  rig.joints.forEach((n, i) => n.joint.rotation.set(0.3 + i * 0.05, 0.1, -0.2));
  rig.updateRollers(0.37);
}

describe('a machine poured for a fight', () => {
  for (const { id } of PRESET_LIST) {
    it(`${id} has the same surface in the same place`, () => {
      const plain = new Rig(PRESETS[id].build());
      const baked = new Rig(PRESETS[id].build()).bake();
      for (const posed of [false, true]) {
        if (posed) { pose(plain); pose(baked); }
        const was = surface(plain.root);
        const is = surface(baked.root);
        expect(is.area / was.area).toBeCloseTo(1, 4);
        expect(is.centre.distanceTo(was.centre), posed ? 'posed' : 'at rest').toBeLessThan(1e-3);
      }
      plain.dispose();
      baked.dispose();
    });
  }

  it('is a fraction of the meshes', () => {
    const rig = new Rig(PRESETS.biped.build());
    const before = drawn(rig.root).length;
    rig.bake();
    const after = drawn(rig.root).length;
    expect(before).toBeGreaterThan(80);
    // One per joint, the body, and the odd lamp that lights up on its own.
    expect(after).toBeLessThanOrEqual(rig.joints.length + 1 + rig.equipNodes.length);
    expect(after).toBeLessThan(before / 3);
    rig.dispose();
  });

  it('keeps its parts exactly where they were, for what asks them', () => {
    // A shot leaves from its plate and a wreck is thrown from the parts.
    const plain = new Rig(PRESETS.biped.build());
    const baked = new Rig(PRESETS.biped.build()).bake();
    pose(plain);
    pose(baked);
    expect(baked.pickables.length).toBe(plain.pickables.length);
    baked.pickables.forEach((mesh, i) => {
      mesh.updateWorldMatrix(true, false);
      plain.pickables[i].updateWorldMatrix(true, false);
      // To the bit. This decides where a round starts, and two players
      // will have poured the same machine on different steps.
      expect(mesh.matrixWorld.elements).toEqual(plain.pickables[i].matrixWorld.elements);
    });
    plain.dispose();
    baked.dispose();
  });

  it('is poured once, however often it is asked', () => {
    const rig = new Rig(PRESETS.biped.build()).bake();
    const first = rig.baked;
    const n = drawn(rig.root).length;
    rig.bake();
    expect(rig.baked).toBe(first);
    expect(drawn(rig.root).length).toBe(n);
    rig.dispose();
    expect(rig.baked).toBe(null);
  });
});

describe('what told the parts apart', () => {
  const plated = (type) => {
    const a = Assembly.createDefault();
    const plate = a.addEquipOnFace(a.rootId, 5, type, { size: 0.7 });
    return { rig: new Rig(a), plate };
  };

  it('a plate’s lamp is still a lamp, and a block is not one', () => {
    const { rig } = plated('beam');
    rig.bake();
    const surf = rig.baked.meshes[0].geometry.attributes.surf;
    const glows = new Set();
    for (let i = 0; i < surf.count; i++) glows.add(surf.array[i * 4 + 2]);
    expect(glows.has(0)).toBe(true);
    expect(glows.size, 'one lamp brightness, and dark').toBe(2);
    rig.dispose();
  });

  it('a lamp that changes brightness keeps a mesh of its own', () => {
    for (const type of ['blade', 'boost']) {
      const { rig, plate } = plated(type);
      rig.bake();
      const node = rig.nodes.get(plate.id);
      expect(node.accent.visible, type).toBe(true);
      expect(node.plate.visible, 'the plate under it does not').toBe(false);
      rig.dispose();
    }
  });

  it('the light in its markings is its side, before and after baking', () => {
    const rig = new Rig(PRESETS.biped.build());
    rig.setEnergy(0xff4a26);
    rig.bake();
    rig.setPower(1.7, 3);
    for (const mat of [rig.bodyMaterial, rig.baked.material]) {
      const { uEnergy, uPower, uFlow } = mat.userData.livery;
      expect(uEnergy.value.getHex()).toBe(0xff4a26);
      expect([uPower.value, uFlow.value]).toEqual([1.7, 3]);
    }
    rig.dispose();
  });

  it('a machine hit in the middle of a flash is not poured glowing', () => {
    const { rig } = plated('beam');
    rig.setHitFlash(0.8);
    rig.bake();
    const surf = rig.baked.meshes[0].geometry.attributes.surf;
    let lit = 0;
    for (let i = 0; i < surf.count; i++) if (surf.array[i * 4 + 2]) lit++;
    expect(lit).toBeLessThan(surf.count / 2);
    // And the flash itself still reaches it.
    rig.setHitFlash(0.5);
    expect(rig.baked.material.emissiveIntensity).toBeCloseTo(0.5);
    rig.setHitFlash(0);
    expect(rig.baked.material.emissiveIntensity).toBe(0);
    rig.dispose();
  });
});
