import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Animator } from '../src/anim/Animator.js';
import { Rig } from '../src/core/Rig.js';
import { Assembly, computeStats } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';

// ============================================================
//  Shoulders.
//
//  A joint sits half way down its bone, so the pad, the ball and half the
//  upper arm were one piece with the chest. Whatever the arm did, nothing
//  above the biceps knew about it, and the person playing said so: "the
//  shoulders have looked frozen the whole time".
// ============================================================

const DEG = Math.PI / 180;
const REST = new THREE.Quaternion();

function stand(preset) {
  const assembly = PRESETS[preset].build();
  const rig = new Rig(assembly);
  return { assembly, rig, animator: new Animator(rig, computeStats(assembly, rig)) };
}

const still = {
  dt: 1 / 60, speed: 0, planarSpeed: 0, grounded: 1, airborne: 0,
  velocity: new THREE.Vector3(), bodyQ: new THREE.Quaternion(),
  aimDir: null, locked: 0, thrust: 0, jerk: 0,
};
const walking = { ...still, speed: 8, planarSpeed: 8, velocity: new THREE.Vector3(0, 0, 8), thrust: 0.3 };

const run = (animator, signals, frames, each = null) => {
  for (let i = 0; i < frames; i++) { animator.update(signals); each?.(i); }
};
const shoulders = (rig) => rig.armBones.filter((n) => n.socket);
const turned = (n) => n.socket.group.quaternion.angleTo(REST) / DEG;

describe('which blocks are shoulders', () => {
  for (const id of ['biped', 'vesper']) {
    it(`${id} has one on either side`, () => {
      const { rig } = stand(id);
      const xs = shoulders(rig).map((n) => {
        rig.root.updateMatrixWorld(true);
        return Math.sign(n.group.getWorldPosition(new THREE.Vector3()).x);
      });
      expect(xs.sort()).toEqual([-1, 1]);
    });
  }

  it('a chest carrying an arm is still a chest', () => {
    for (const [id, preset] of Object.entries(PRESETS)) {
      const rig = new Rig(preset.build());
      for (const node of rig.nodes.values()) {
        if (node.part.kind !== 'block' || !node.socket) continue;
        const bones = [];
        const walk = (part) => part.children.forEach((c) => {
          const p = rig.assembly.get(c);
          if (p.kind === 'bone') bones.push(p.boneType); else walk(p);
        });
        walk(node.part);
        expect(bones, `${id}: ${node.part.name}`).toEqual(['arm']);
      }
      rig.dispose();
    }
  });

  it('nothing on a built machine is anywhere it was not', () => {
    // Older saved machines get shoulders too, so standing at rest every part
    // has to be where the document puts it.
    const assembly = PRESETS.biped.build();
    const rig = new Rig(assembly);
    rig.root.updateMatrixWorld(true);
    for (const { socket } of shoulders(rig)) {
      expect(socket.group.position.length()).toBeLessThan(1e-9);
      expect(socket.group.quaternion.angleTo(REST)).toBeLessThan(1e-6);
    }
  });
});

describe('what they do', () => {
  it('swing while it walks, one forward as the other goes back', () => {
    const { rig, animator } = stand('biped');
    const [a, b] = shoulders(rig);
    run(animator, walking, 60);
    let most = 0;
    let against = 0;
    let frames = 0;
    run(animator, walking, 240, () => {
      most = Math.max(most, turned(a), turned(b));
      const fore = (n) => new THREE.Vector3(0, 1, 0).applyQuaternion(n.socket.group.quaternion).z;
      if (Math.abs(fore(a)) > 0.02 && Math.abs(fore(b)) > 0.02) {
        frames++;
        if (Math.sign(fore(a)) !== Math.sign(fore(b))) against++;
      }
    });
    expect(most, 'degrees').toBeGreaterThan(6);
    expect(against / frames, 'of the time they are opposed').toBeGreaterThan(0.6);
  });

  it('breathe when it is standing still', () => {
    const { rig, animator } = stand('biped');
    const [a] = shoulders(rig);
    run(animator, still, 60);
    let lo = Infinity;
    let hi = 0;
    run(animator, still, 240, () => { lo = Math.min(lo, turned(a)); hi = Math.max(hi, turned(a)); });
    expect(hi - lo).toBeGreaterThan(1);
    expect(hi, 'but only breathe').toBeLessThan(15);
  });

  it('go with an arm being raised to aim', () => {
    const { rig, animator } = stand('biped');
    run(animator, still, 60);
    const before = shoulders(rig).map(turned);
    run(animator, { ...still, aimDir: new THREE.Vector3(0, 0, 1), locked: 1 }, 90);
    const after = shoulders(rig).map(turned);
    expect(Math.max(...after.map((x, i) => x - before[i]))).toBeGreaterThan(12);
  });

  it('stay in the socket while they turn', () => {
    const { rig, animator } = stand('vesper');
    const sockets = shoulders(rig).map((n) => n.socket);
    run(animator, { ...walking, cut: 1 }, 120, () => {
      for (const { group, pivot } of sockets) {
        const at = pivot.clone().applyQuaternion(group.quaternion).add(group.position);
        expect(at.distanceTo(pivot)).toBeLessThan(1e-6);
      }
    });
  });

  it('come back to rest with the rest of the pose', () => {
    const { rig, animator } = stand('biped');
    run(animator, walking, 100);
    rig.resetPose();
    for (const n of shoulders(rig)) {
      expect(turned(n)).toBeLessThan(1e-3);
      expect(n.socket.group.position.length()).toBeLessThan(1e-6);
    }
  });

  it('move in the picture a finished machine is drawn from', () => {
    const { rig, animator } = stand('biped');
    rig.bake();
    const drawn = shoulders(rig).map((n) => {
      let has = false;
      n.socket.group.traverse((o) => { if (rig.baked.meshes.includes(o)) has = true; });
      return has;
    });
    expect(drawn.every(Boolean), 'baked onto the shoulder, not onto the chest').toBe(true);
    expect(() => run(animator, walking, 10)).not.toThrow();
  });
});

describe('a machine with nothing under it', () => {
  const flying = {
    ...still, grounded: 0, airborne: 1, speed: 36, planarSpeed: 36, dashSpeed: 38,
    velocity: new THREE.Vector3(0, 0, 36), thrust: 1,
  };

  it('lies down into its speed', () => {
    const { animator } = stand('vesper');
    run(animator, flying, 90);
    expect(animator.bodyLean.x / DEG).toBeGreaterThan(25);
    expect(animator.bodyLean.x / DEG).toBeLessThan(45);
    run(animator, still, 120);
    expect(Math.abs(animator.bodyLean.x) / DEG, 'and stands up again').toBeLessThan(6);
  });

  it('streams its arms out behind it', () => {
    const { rig, animator } = stand('vesper');
    const hand = () => {
      rig.root.updateMatrixWorld(true);
      return Math.min(...rig.armBones.map((n) => n.far.getWorldPosition(new THREE.Vector3()).z));
    };
    run(animator, still, 60);
    const standing = hand();
    run(animator, flying, 90);
    expect(hand()).toBeLessThan(standing - 0.1);
  });
});

describe('a blade is swung', () => {
  it('through a wide arc, and is put away after', () => {
    const { rig, animator } = stand('vesper');
    const arm = rig.armBones.find((n) => n.holds?.size && [...n.holds].includes('blade')) ?? rig.armBones[0];
    run(animator, still, 60);
    const seen = [];
    run(animator, { ...still, cut: 1 }, 60, () => {
      rig.root.updateMatrixWorld(true);
      seen.push(new THREE.Vector3(0, 1, 0).applyQuaternion(arm.far.getWorldQuaternion(new THREE.Quaternion())));
    });
    let widest = 0;
    for (const a of seen) for (const b of seen) widest = Math.max(widest, a.angleTo(b));
    expect(widest / DEG).toBeGreaterThan(60);
    run(animator, still, 120);
    expect(animator.cut).toBeLessThan(0.02);
    expect(animator.cutT, 'the next one starts from the beginning').toBe(0);
  });
});

describe('saved machines', () => {
  it('a shoulder is worked out, so nothing about it is written down', () => {
    const json = PRESETS.biped.build().toJSON();
    expect(JSON.stringify(json)).not.toMatch(/socket/);
    expect(shoulders(new Rig(Assembly.fromJSON(json)))).toHaveLength(2);
  });
});
