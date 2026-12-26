import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import './helpers/dom.js';
import { computeStats } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { Rig } from '../src/core/Rig.js';
import { Animator } from '../src/anim/Animator.js';
import { chase, Sprung } from '../src/anim/Spring.js';
import { POSES, blankPose, mixPoses } from '../src/anim/Poses.js';
import { BONE } from '../src/core/constants.js';

// ============================================================
//  What stops a machine looking stiff.
//
//  Most of it is not the poses. It is that everything arrives a little
//  after whatever it hangs from, goes a little past, and that no two sides
//  of anything are doing the same thing.
// ============================================================

const DEG = 180 / Math.PI;
const IDLE = {
  dt: 1 / 60, speed: 0, planarSpeed: 0, grounded: 1, airborne: 0,
  velocity: new THREE.Vector3(), bodyQ: new THREE.Quaternion(),
  aimDir: null, locked: 0, thrust: 0, jerk: 0, dashSpeed: 34, walkCap: 19,
};
const going = (x, y, z, more = {}) => ({
  ...IDLE, velocity: new THREE.Vector3(x, y, z), speed: Math.hypot(x, y, z),
  planarSpeed: Math.hypot(x, z), ...more,
});
const FLYING = { grounded: 0, airborne: 1 };

const machine = (id) => {
  const a = PRESETS[id].build();
  const rig = new Rig(a);
  return { a, rig, animator: new Animator(rig, computeStats(a, rig)) };
};
const run = (m, s, frames) => {
  for (let i = 0; i < frames; i++) m.animator.update(s);
  m.rig.root.updateMatrixWorld(true);
  return m;
};

describe('a joint with weight', () => {
  const turnTo = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), deg / DEG);
  const go = (wn, zeta, frames, dt = 1 / 60) => {
    const pose = new THREE.Quaternion();
    const vel = new THREE.Vector3();
    const path = [];
    for (let i = 0; i < frames; i++) {
      chase(pose, vel, turnTo(60), wn, zeta, dt);
      path.push(2 * Math.atan2(pose.x, pose.w) * DEG);
    }
    return path;
  };

  it('sets off slowly, carries past and comes back', () => {
    const path = go(14, 0.45, 120);
    expect(path[0], 'the first frame is the smallest step').toBeLessThan(path[3] - path[2]);
    expect(Math.max(...path)).toBeGreaterThan(64);
    expect(path[path.length - 1]).toBeCloseTo(60, 1);
  });

  it('goes the same way posed every third step as every one', () => {
    // A machine far enough off is handed three sixtieths at a time.
    const near = go(14, 0.45, 60);
    const far = go(14, 0.45, 20, 1 / 20);
    far.forEach((v, i) => expect(v).toBeCloseTo(near[i * 3 + 2], 6));
  });

  it('does not come apart however long the step', () => {
    for (const dt of [1 / 10, 1 / 3, 1]) {
      const path = go(58, 0.4, 200, dt);
      expect(Math.abs(path[path.length - 1] - 60), `${dt}s`).toBeLessThan(1);
    }
    const n = new Sprung();
    for (let i = 0; i < 200; i++) n.to(1, 40, 0.5, 0.5);
    expect(n.x).toBeCloseTo(1, 2);
  });
});

describe('poses', () => {
  it('has none that is the same on both sides', () => {
    // A machine with its knees together and both arms out is on a stand.
    for (const [name, p] of Object.entries(POSES)) {
      expect(Math.abs(p.hip[0] - p.hip[1]), `${name}: one leg leads`).toBeGreaterThan(5);
      expect(Math.abs(p.knee[0] - p.knee[1]), `${name}: one knee is up`).toBeGreaterThan(5);
    }
  });

  it('adds up to one pose however many are asked for at once', () => {
    const out = mixPoses(blankPose(), { forward: 1, rise: 1, side: 1 });
    const knees = ['forward', 'rise', 'side'].map((k) => POSES[k].knee[0]);
    expect(out.knee[0]).toBeLessThanOrEqual(Math.max(...knees));
    expect(out.knee[0]).toBeGreaterThanOrEqual(Math.min(...knees));
  });

  it('mirrors the sideways one and leaves the rest alone', () => {
    const right = mixPoses(blankPose(), { side: 1 }, 1);
    const left = mixPoses(blankPose(), { side: 1 }, -1);
    expect(left.hip).toEqual([right.hip[1], right.hip[0]]);
    expect(left.roll).toBe(-right.roll);
  });

  it('gives each way of flying a shape of its own', () => {
    const shape = (...v) => {
      const m = run(machine('vesper'), going(...v, FLYING), 120);
      return m.rig.joints.map((n) => n.joint.quaternion.clone());
    };
    const all = [shape(0, 0, 26), shape(0, 0, -20), shape(20, 0, 0), shape(0, 14, 0), shape(0, -16, 0)];
    for (let i = 0; i < all.length; i++) {
      for (let j = 0; j < i; j++) {
        const most = Math.max(...all[i].map((q, k) => q.angleTo(all[j][k]) * DEG));
        expect(most, `${i} against ${j}`).toBeGreaterThan(20);
      }
    }
  });

  it('never holds still hovering, and holds still going somewhere', () => {
    // Alive standing in the air, and one clean shape flat out. It shivered
    // in every joint at any speed, which at a fight's speed read as loose.
    const moved = (v) => {
      const m = run(machine('vesper'), going(0, 0, v, FLYING), 120);
      const limbs = [...m.rig.armBones, ...m.rig.limbs.flatMap((l) => l.chain)];
      const from = limbs.map((n) => n.joint.quaternion.clone());
      run(m, going(0, 0, v, FLYING), 45);
      return limbs.map((n, i) => n.joint.quaternion.angleTo(from[i]) * DEG);
    };
    expect(moved(0).filter((a) => a > 1).length).toBeGreaterThan(moved(0).length / 2);
    expect(Math.max(...moved(24))).toBeLessThan(1.5);
  });

  it('is in the next one inside a fifth of a second', () => {
    const m = run(machine('vesper'), going(0, 0, 30, FLYING), 90);
    run(m, going(30, 0, 0, FLYING), 12);
    const joints = [...m.rig.armBones, ...m.rig.limbs.flatMap((l) => l.chain)];
    const then = joints.map((n) => n.joint.quaternion.clone());
    run(m, going(30, 0, 0, FLYING), 60);
    const left = Math.max(...joints.map((n, i) => n.joint.quaternion.angleTo(then[i]) * DEG));
    expect(left, 'degrees still to go').toBeLessThan(13);
  });

  it('stays carried from one dash to the next', () => {
    // Skating, a few strides of a sprint with the arms going, and skating
    // again, for as long as somebody kept dashing.
    const m = run(machine('biped'), going(0, 0, 40), 30);
    let least = 1;
    for (let v = 40; v > 15; v -= 0.8) {
      m.animator.update(going(0, 0, v));
      least = Math.min(least, m.animator.loose);
    }
    expect(least).toBeGreaterThan(0.9);
    run(m, going(0, 0, 9), 90);
    expect(m.animator.loose, 'and then it walks').toBeLessThan(0.05);
  });
});

describe('a stride', () => {
  it('goes backward at one speed for as long as the foot is down', () => {
    for (const duty of [0.25, 0.16]) {
      const step = 0.01;
      const rates = [];
      for (let p = -duty + step; p < duty - step; p += step) {
        rates.push((Animator.strideAt(p + step, duty) - Animator.strideAt(p, duty)) / step);
      }
      expect(Math.max(...rates) - Math.min(...rates), `duty ${duty}`).toBeLessThan(1e-6);
      expect(rates[0]).toBeCloseTo(1 / duty, 6);
    }
  });

  it('does not lift a foot that is carrying the machine', () => {
    for (const duty of [0.25, 0.16]) {
      for (let p = -duty; p < duty - 0.08; p += 0.01) {
        expect(Animator.liftAt(p, duty), `${duty}: ${p.toFixed(2)}`).toBe(0);
      }
      expect(Animator.liftAt(0.45, duty)).toBeGreaterThan(0.6);
    }
  });

  it('brings each hand forward with the foot on the other side', () => {
    /*
     * It was the same side, on every machine that walks on two legs and has
     * two arms. The arms went by which side they were on and the legs by
     * which was fitted first, and nobody had asked the two to agree.
     */
    const together = (m, v) => {
      const z = (n, at) => n.joint.localToWorld(at.clone()).z;
      const hand = (side) => m.rig.armBones.filter((n) => n.side === side)
        .reduce((a, b) => (b.chainDepth > a.chainDepth ? b : a));
      const foot = (side) => m.rig.limbs.find((l) => l.root.side === side);
      run(m, going(0, 0, v), 120);
      const hands = [];
      const feet = [];
      for (let i = 0; i < 180; i++) {
        run(m, going(0, 0, v), 1);
        hands.push(z(hand(1), new THREE.Vector3(0, 1, 0)) - z(hand(-1), new THREE.Vector3(0, 1, 0)));
        const [r, l] = [foot(1), foot(-1)];
        feet.push(z(r.chain[r.chain.length - 1], r.sole) - z(l.chain[l.chain.length - 1], l.sole));
      }
      let [both, a, b] = [0, 0, 0];
      hands.forEach((h, i) => { both += h * feet[i]; a += h * h; b += feet[i] ** 2; });
      return both / Math.sqrt(a * b);
    };
    for (const id of ['tick', 'biped', 'lance', 'titan', 'colossus']) {
      expect(together(machine(id), 5), id).toBeLessThan(-0.6);
    }
    // And with the legs fitted the other way round.
    const m = machine('biped');
    m.rig.limbs.reverse();
    m.animator._assignPhases();
    expect(together(m, 5), 'right leg first').toBeLessThan(-0.6);
  });

  it('puts both feet down when it stops', () => {
    // The clock stops wherever it had got to. One foot used to stay up there.
    for (const id of ['biped', 'titan', 'lance', 'colossus']) {
      const m = run(run(machine(id), going(0, 0, 9), 97), IDLE, 200);
      const up = m.rig.limbs.map((l) => l.chain[l.chain.length - 1].joint
        .localToWorld(l.sole.clone()).y - l.soleAt.y);
      expect(Math.abs(up[0] - up[1]), `${id}: ${up.map((v) => v.toFixed(2))}`)
        .toBeLessThan(m.animator.legReach * 0.02);
    }
  });

  it('folds a knee the way the leg is made, whichever way it is walking', () => {
    const shin = (v) => {
      const m = machine('biped');
      const [hip, knee] = m.rig.limbs[0].chain;
      let most = 0;
      for (let i = 0; i < 240; i++) {
        m.animator.update(going(...v));
        if (i < 120) continue;
        const q = knee.joint.quaternion;
        const about = 2 * Math.atan2(new THREE.Vector3(q.x, q.y, q.z).dot(knee.axisStride), q.w) * DEG;
        if (Math.abs(about) > Math.abs(most)) most = about;
      }
      expect(hip.part.boneType).toBe(BONE.LEG);
      return most;
    };
    const ahead = shin([0, 0, 9]);
    expect(Math.abs(ahead)).toBeGreaterThan(30);
    expect(Math.sign(shin([0, 0, -9])), 'backing off').toBe(Math.sign(ahead));
    expect(Math.sign(shin([6, 0, 0])), 'and going across').toBe(Math.sign(ahead));
  });

  it('keeps a planted foot flat', () => {
    const m = run(machine('titan'), IDLE, 200);
    for (const l of m.rig.limbs) {
      const tip = l.chain[l.chain.length - 1];
      expect(tip.ankle, 'it has an ankle').toBe(true);
      const was = tip.boneWorldQ;
      const now = tip.joint.getWorldQuaternion(new THREE.Quaternion());
      const tilt = new THREE.Vector3(0, 1, 0).applyQuaternion(was.clone().invert()).applyQuaternion(now);
      expect(Math.acos(Math.min(1, tilt.y)) * DEG).toBeLessThan(6);
    }
  });
});

describe('what the top half does about it', () => {
  it('aims with the hand that has the gun in it and leaves the other one alone', () => {
    const m = machine('vesper');
    m.animator.activeWeapon = 'laser';
    const armed = m.rig.armBones.filter((n) => n.holds.has('laser'));
    const other = m.rig.armBones.filter((n) => !n.holds.has('laser'));
    expect(armed.length).toBeGreaterThan(0);
    expect(other.length).toBeGreaterThan(0);
    run(m, {
      ...IDLE, activeWeapon: 'laser', aimDir: new THREE.Vector3(0, 0, 1), locked: 1, shooting: 1,
    }, 120);
    expect(Math.max(...armed.map((n) => n.pointing ?? 0))).toBeGreaterThan(0.9);
    expect(Math.max(...other.map((n) => n.pointing ?? 0))).toBeLessThan(0.1);
  });

  it('looks at a target instead of bowing to it', () => {
    // The head was aimed down its own neck, so it showed whatever it was
    // looking at the top of its skull.
    const m = run(machine('biped'), {
      ...IDLE, aimDir: new THREE.Vector3(0, 0, 1), locked: 1,
    }, 180);
    const head = m.rig.faceBones[0];
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(head.boneWorldQ.clone().invert())
      .applyQuaternion(head.joint.getWorldQuaternion(new THREE.Quaternion()));
    expect(up.y, 'the top of its head is still on top').toBeGreaterThan(0.9);
  });

  it('bends an elbow the way an elbow bends, however hard it is thrown', () => {
    // Up to ninety degrees out to the side of it, before: every push and
    // every turn was put through every joint of the arm.
    for (const id of ['biped', 'vesper', 'lance', 'titan']) {
      const m = run(machine(id), { ...IDLE, ...FLYING }, 30);
      let off = 0;
      for (const v of [[0, 0, 38], [34, 0, 0], [-34, 8, 0], [0, -9, 30], [12, 0, -20]]) {
        for (let i = 0; i < 24; i++) {
          run(m, going(...v, FLYING), 1);
          for (const n of m.rig.armBones) {
            if (!n.elbow) continue;
            const q = n.poseQ;
            const along = Math.min(1, Math.hypot(q.w, new THREE.Vector3(q.x, q.y, q.z).dot(n.axisStride)));
            off = Math.max(off, 2 * Math.acos(along) * DEG);
          }
        }
      }
      expect(m.rig.armBones.some((n) => n.elbow), id).toBe(true);
      expect(off, id).toBeLessThan(1);
    }
  });

  it('is thrown about by being thrown about', () => {
    const m = run(machine('vesper'), { ...IDLE, ...FLYING }, 120);
    const from = m.rig.armBones.map((n) => n.joint.quaternion.clone());
    run(m, going(0, 0, 38, FLYING), 6);
    const late = Math.max(...m.rig.armBones.map((n, i) => n.joint.quaternion.angleTo(from[i]) * DEG));
    expect(late, 'a tenth of a second into a dash').toBeGreaterThan(8);
  });
});

describe('every machine that ships bends where it looks as if it bends', () => {
  it('has something hanging off the far end of every leg and arm bone', () => {
    // A joint turns half way down its bone, and what is above that is welded
    // to whatever the bone hangs from. A thigh drawn round a bone the length
    // of a thigh is a thigh that never moves, and twenty-two had one.
    for (const [id, p] of Object.entries(PRESETS)) {
      const a = p.build();
      const rig = new Rig(a);
      for (const n of rig.joints) {
        if (![BONE.LEG, BONE.ARM].includes(n.part.boneType)) continue;
        expect(n.part.children.length, `${id} ${n.part.id}`).toBeGreaterThan(0);
        expect(n.part.length, `${id} ${n.part.id}: a joint, not a limb`).toBeLessThan(1.7);
      }
      rig.dispose();
    }
  });
});
