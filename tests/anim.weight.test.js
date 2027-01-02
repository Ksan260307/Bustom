import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { testWorld } from './helpers/dom.js';
import { computeStats } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { Rig } from '../src/core/Rig.js';
import { Animator } from '../src/anim/Animator.js';
import { CUTS } from '../src/anim/Poses.js';
import { Robot, SyntheticInput } from '../src/game/Robot.js';

// ============================================================
//  What it looks like when a machine starts, stops, lands and hits.
//
//  Every one of these was found by putting the frames of a motion next to
//  each other and looking, and every one of them was a machine doing what
//  its numbers said and not what its body would.
// ============================================================

const DEG = 180 / Math.PI;
const DT = 1 / 60;

/** A whole machine, driven: `step` for so long, `each` after every frame. */
const drive = (id, world = {}) => {
  const robot = new Robot(PRESETS[id].build(), { ...testWorld([], world), arenaRadius: 5000, ...world });
  const input = new SyntheticInput();
  robot.body.reset(new THREE.Vector3(0, robot.body.rideHeight, 0));
  const m = {
    robot, input, an: robot.animator, body: robot.body,
    go(x, z) { input.move.set(x, 0, z); input.intensity = Math.hypot(x, z); return m; },
    step(seconds, each) {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        robot.update(input, DT);
        each?.(m);
      }
      return m;
    },
    /** How far over its hips are, in degrees. Forward is more. */
    hips: () => new THREE.Euler().setFromQuaternion(m.an.carriage, 'YXZ').x * DEG,
    /** ...and how high each of its soles is off the floor. */
    soles() {
      robot.object3D.updateMatrixWorld(true);
      return robot.rig.limbs.map((limb) => limb.sole.clone()
        .applyMatrix4(limb.chain[limb.chain.length - 1].joint.matrixWorld));
    },
  };
  return m.step(0.5);
};

/** The animator on its own, told what to do. */
const posed = (id) => {
  const a = PRESETS[id].build();
  const rig = new Rig(a);
  const an = new Animator(rig, computeStats(a, rig));
  const say = (more) => ({
    dt: DT, speed: 0, planarSpeed: 0, grounded: 1, airborne: 0,
    velocity: new THREE.Vector3(), bodyQ: new THREE.Quaternion(),
    aimDir: null, locked: 0, thrust: 0, jerk: 0, dashSpeed: 34, walkCap: 19, ...more,
  });
  return { rig, an, say };
};

describe('starting and stopping', () => {
  it('goes back to running once the dash is over, stick still held', () => {
    // It stayed on one foot for as long as the stick was down, because the run
    // it was held at is faster than the walk it was waiting to fall to.
    const m = drive('biped').go(0, 1).step(1.2);
    const running = m.hips();
    m.input.dash = { dir: new THREE.Vector3(0, 0, 1) };
    m.step(DT);
    m.input.dash = null;
    let most = 0;
    let lean = 0;
    m.step(0.5, () => { most = Math.max(most, m.an.glide); lean = Math.max(lean, m.hips()); });
    expect(most, 'carried by it').toBeGreaterThan(0.9);
    expect(lean, 'and further over than a run').toBeGreaterThan(running + 5);
    m.step(1);
    expect(m.an.glide, 'and back on its legs').toBeLessThan(0.1);
  });

  it('stops against a foot, leaning back on it', () => {
    const m = drive('biped').go(0, 1).step(1.5);
    expect(m.hips()).toBeGreaterThan(5);
    m.go(0, 0).step(0.3);
    expect(m.an.skid).toBeGreaterThan(0.7);
    expect(m.hips(), 'the weight is behind it').toBeLessThan(-5);
    const soles = m.soles();
    expect(Math.min(...soles.map((p) => p.y)), 'on the floor').toBeLessThan(0.15);
    m.step(1.5);
    expect(m.an.skid, 'and lets go of it').toBeLessThan(0.05);
  });

  it('has both feet on the floor giving ground', () => {
    const { rig, an, say } = posed('biped');
    const back = say({
      velocity: new THREE.Vector3(0, 0, -9), speed: 9, planarSpeed: 9,
      locked: 1, retreat: 1, thrust: 0.2, dashSpeed: 14, walkCap: 6,
    });
    for (let i = 0; i < 240; i++) {
      an.update(back);
      if (i < 90) continue;
      rig.root.position.set(0, 0, 0);
      rig.root.quaternion.identity();
      an.applyBodyCarriage(rig.root);
      rig.root.updateMatrixWorld(true);
      const [a, b] = rig.limbs.map((l) => l.sole.clone()
        .applyMatrix4(l.chain[l.chain.length - 1].joint.matrixWorld).y);
      expect(Math.abs(a - b), `at ${i}`).toBeLessThan(0.08);
    }
  });
});

describe('coming down', () => {
  for (const id of ['biped', 'titan']) {
    it(`${id} stops where it lands, on its feet`, () => {
      const m = drive(id);
      m.body.reset(new THREE.Vector3(0, m.body.rideHeight + 14, 0));
      let down = -1;
      let t = 0;
      let rose = 0;
      let low = 0;
      m.step(3, () => {
        t += DT;
        if (down < 0 && m.body.position.y < m.body.rideHeight + 0.2) down = t;
        if (down < 0) return;
        rose = Math.max(rose, m.body.velocity.y);
        low = Math.min(low, m.an.bodyBob);
        if (t > down + 0.2 && t < down + 0.4) {
          expect(Math.min(...m.soles().map((p) => p.y)), 'a foot on the floor').toBeLessThan(0.2);
        }
      });
      expect(down).toBeGreaterThan(0);
      expect(rose, 'nothing goes back up').toBeLessThan(0.5);
      expect(low, 'the knees took it').toBeLessThan(-0.5);
    });
  }

  it('bounces all the same when it was thrown', () => {
    const rose = (downed) => {
      const m = drive('titan');
      m.body.reset(new THREE.Vector3(0, m.body.rideHeight + 10, 0));
      m.body.downed = downed;
      let most = 0;
      m.step(2.5, () => { most = Math.max(most, m.body.velocity.y); });
      return most;
    };
    expect(rose(1)).toBeGreaterThan(rose(0) + 1);
  });
});

describe('one leg', () => {
  const hops = (m, seconds) => {
    let n = 0;
    let up = false;
    m.step(seconds, () => {
      const off = m.body.position.y > m.body.rideHeight + 0.35;
      if (off && !up) n++;
      up = off;
    });
    return n;
  };

  it('hops where it is going and stands where it is not', () => {
    const m = drive('hopper');
    expect(hops(m, 2), 'nothing asked').toBe(0);
    m.go(0, 1);
    expect(hops(m, 3)).toBeGreaterThanOrEqual(3);
    expect(m.body.planarSpeed, 'and gets there').toBeGreaterThan(15);
    m.go(0, 0).step(1);
    expect(hops(m, 2), 'and stops').toBe(0);
  });

  it('is on the floor when it is on the floor', () => {
    const m = drive('hopper').go(0, 1).step(1.5);
    let stood = 0;
    m.step(2, () => {
      if (m.body.position.y > m.body.rideHeight + 0.05 || m.body.velocity.y > 1) return;
      stood++;
      expect(m.soles()[0].y).toBeLessThan(0.35);
    });
    expect(stood).toBeGreaterThan(6);
  });
});

describe('more legs than two', () => {
  it('does not put one through the next', () => {
    for (const id of ['multileg', 'scarab', 'turtle', 'spider', 'myriapod', 'leviathan']) {
      const { rig, an, say } = posed(id);
      const rest = rig.limbs.map((l) => l.soleAt.z);
      const sides = [1, -1].map((side) => rig.limbs
        .map((l, i) => i).filter((i) => rig.limbs[i].root.side === side)
        .sort((a, b) => rest[b] - rest[a]));
      const walk = say({ velocity: new THREE.Vector3(0, 0, 14), speed: 14, planarSpeed: 14 });
      let past = -Infinity;
      for (let i = 0; i < 320; i++) {
        an.update(walk);
        if (i < 200) continue;
        rig.root.updateMatrixWorld(true);
        const z = rig.limbs.map((l) => l.sole.clone()
          .applyMatrix4(l.chain[l.chain.length - 1].joint.matrixWorld).z);
        for (const s of sides) {
          for (let k = 1; k < s.length; k++) past = Math.max(past, z[s[k]] - z[s[k - 1]]);
        }
      }
      expect(past, `${id}: a foot goes past the one in front of it`).toBeLessThan(0);
    }
  });
});

describe('the floor coming up', () => {
  it('has a leg out for it before it is there', () => {
    // It flew all the way down with its feet up behind it, and the first
    // thing to touch at twenty-eight metres a second was its knees.
    for (const id of ['lance', 'biped', 'colossus']) {
      const m = drive(id).go(0, 1);
      m.input.hold('up', true);
      m.step(0.5);
      m.input.hold('up', false);
      let was = null;
      for (let i = 0; i < 60 * 6; i++) {
        m.step(DT);
        if (m.body.grounded > 0.5) break;
        // Touched, and not told yet: the legs are taking it by now, and how
        // many steps that lasts is a matter of where in a step it came down.
        if (m.body.velocity.y > -2) continue;
        const hip = m.robot.rig.limbs[0].chain[0].joint.getWorldPosition(new THREE.Vector3());
        const [a, b] = m.soles();
        was = { meet: m.an.meet, hips: m.hips(), ahead: Math.max(a.z, b.z) - hip.z, reach: m.an.legReach };
      }
      expect(was.meet, id).toBeGreaterThan(0.5);
      expect(was.hips, `${id} is not lying down any more`).toBeLessThan(6);
      // Under it on something the size of a building, and in front on the rest.
      expect(was.ahead, `${id} has a foot to come down on`)
        .toBeGreaterThan(was.reach * (id === 'colossus' ? -0.05 : 0.05));
    }
  });

  it('and not while it is only going past', () => {
    const m = drive('lance').go(0, 1);
    m.input.hold('up', true);
    let most = 0;
    m.step(1.5, () => { most = Math.max(most, m.an.meet); });
    expect(most).toBeLessThan(0.05);
  });
});

describe('going sideways on more legs than two', () => {
  it('keeps its feet about where the floor is', () => {
    // Forty degrees of leg and all of the lean: a SPIDER went sideways on one
    // row of feet with the other row eight metres up, and a MYRIAPOD ten.
    for (const id of ['spider', 'leviathan', 'myriapod', 'turtle', 'scarab', 'quill']) {
      const m = drive(id).go(1, 0).step(0.8);
      // One of them is too heavy for one as it stands, and is not with a plate.
      m.body.canDash = true;
      m.input.dash = { dir: new THREE.Vector3(1, 0, 0) };
      m.step(DT);
      m.input.dash = null;
      let top = 0;
      let carried = 0;
      let round = 0;
      m.step(0.7, () => {
        top = Math.max(top, ...m.soles().map((f) => f.y));
        carried = Math.max(carried, m.an.slide);
        round = Math.max(round, m.an.veer * DEG);
      });
      // An insect is carried. An animal turns and runs that way.
      if (m.an.beast) expect(round, `${id} turns to go there`).toBeGreaterThan(25);
      else expect(carried, `${id} is being carried`).toBeGreaterThan(0.8);
      expect(top / m.an.legReach, `${id}, in lengths of its own leg`).toBeLessThan(1);
    }
  });
});

describe('running on two, whichever way', () => {
  // Across, the body banks into it, and where the feet were was worked out
  // without the bank: the low side went a third of a metre into the floor.
  // What `_settle` allows is three hundredths of a leg, for as long as it is
  // going over from being carried to stepping.
  for (const id of ['biped', 'titan', 'boxer']) {
    it(`${id} keeps its feet on top of the floor`, () => {
      for (const deg of [0, 45, 90, 135, 180]) {
        const m = drive(id).step(0.6);
        let low = 0;
        m.go(Math.sin(deg / DEG), Math.cos(deg / DEG)).step(1.6)
          .step(2.4, () => { low = Math.min(low, ...m.soles().map((p) => p.y)); });
        expect(low, `${id} going ${deg}`).toBeGreaterThan(-0.03 * m.an.legReach);
      }
    });
  }
});

describe('what a weapon does to whoever is holding it', () => {
  const kick = (weapon) => {
    const { an, say } = posed('biped');
    const at = (more) => say({
      aimDir: new THREE.Vector3(0, 0, 1), locked: 1, activeWeapon: weapon, ...more,
    });
    for (let i = 0; i < 120; i++) an.update(at());
    // What is on the screen: the chest as the bone has it, and the hips.
    const waist = an.spines[0];
    const up = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const tip = () => {
      q.copy(waist.boneWorldQ).multiply(waist.joint.quaternion).multiply(waist.toBone);
      up.set(0, 1, 0).applyQuaternion(q);
      return Math.atan2(up.z, up.y) * DEG + an.bodyLean.x * DEG;
    };
    const was = tip();
    const back = [];
    for (let i = 0; i < 60; i++) {
      an.update(at({ fired: i === 0 }));
      back.push(was - tip());
    }
    const most = Math.max(...back);
    return { most, first: back[1] };
  };

  it('rocks it back by what it weighs', () => {
    for (const heavy of ['magnum', 'sniper', 'grenade', 'shot', 'spread']) {
      const { most, first } = kick(heavy);
      expect(most, heavy).toBeGreaterThan(7);
      expect(most, heavy).toBeLessThan(16);
      // It was furthest back an eighth of a second after the flash went out.
      expect(first, `${heavy}, there and then`).toBeGreaterThan(most * 0.3);
    }
    const [stream, beam] = [kick('gatling').most, kick('beam').most];
    expect(stream, 'one round out of a stream of them').toBeLessThan(4);
    expect(beam, 'more than that, and less than anything heavy').toBeGreaterThan(stream);
    expect(beam).toBeLessThan(7);
  });

  it('is a step in when it is a blade, and a different one each time', () => {
    const { rig, an, say } = posed('lance');
    for (let i = 0; i < 60; i++) an.update(say());
    const stood = an.bodyBob;
    const cuts = CUTS.map(() => ({ sunk: 0, bow: 0, apart: 0, lead: 0 }));
    while (an.cutT < CUTS.length) {
      an.update(say({ cut: 1 }));
      const c = cuts[Math.floor(an.cutT)];
      if (!c) break;
      rig.root.position.set(0, 0, 0);
      rig.root.quaternion.identity();
      an.applyBodyCarriage(rig.root);
      rig.root.updateMatrixWorld(true);
      const feet = rig.limbs.map((l) => l.sole.clone()
        .applyMatrix4(l.chain[l.chain.length - 1].joint.matrixWorld));
      const apart = feet[0].z - feet[1].z;
      if (an.into < 0.99) continue;
      if (Math.abs(apart) > c.apart) { c.apart = Math.abs(apart); c.lead = Math.sign(apart); }
      c.sunk = Math.max(c.sunk, stood - an.bodyBob);
      c.bow = Math.max(c.bow, an.bodyLean.x * DEG);
    }
    cuts.forEach((c, i) => {
      expect(c.apart, `cut ${i + 1}: a foot goes in`).toBeGreaterThan(1);
      expect(c.sunk, `cut ${i + 1}: and the hips go down`).toBeGreaterThan(0.2);
    });
    expect(new Set(cuts.map((c) => c.lead)).size, 'not the same foot every time').toBe(2);
    expect(cuts[3].bow, 'the last one goes furthest over').toBeGreaterThan(cuts[0].bow);
  });

  it('is brought up when it is picked', () => {
    const { rig, an, say } = posed('biped');
    for (let i = 0; i < 90; i++) an.update(say({ activeWeapon: 'beam' }));
    const was = rig.armBones.map((n) => n.joint.quaternion.clone());
    let far = 0;
    for (let i = 0; i < 40; i++) {
      an.update(say({ activeWeapon: 'missile' }));
      rig.armBones.forEach((n, k) => { far = Math.max(far, n.joint.quaternion.angleTo(was[k])); });
    }
    expect(far * DEG).toBeGreaterThan(25);
  });
});

describe('turning round on the spot', () => {
  /** Two seconds of it: how far round, how far each sole was dragged, and how high it got. */
  const round = (id, rate) => {
    const m = drive(id, { surfaceAt: () => 0 });
    m.input.look.yaw = rate;
    let was = null;
    let dragged = 0;
    let high = 0;
    let far = 0;
    let reach = 0;
    let yaw = null;
    m.step(1.5, () => {
      const at = m.soles();
      const now = Math.atan2(m.body.forward.x, m.body.forward.z);
      if (was) {
        const d = now - yaw;
        far += Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
        at.forEach((p, i) => {
          high = Math.max(high, p.y);
          if (p.y < 0.06 && was[i].y < 0.06) dragged += Math.hypot(p.x - was[i].x, p.z - was[i].z) / at.length;
        });
      }
      reach = Math.max(reach, ...at.map((p) => Math.hypot(p.x - m.body.position.x, p.z - m.body.position.z)));
      was = at;
      yaw = now;
      // Read once and dropped, as the real one is.
      m.input.look.yaw = rate;
    });
    return { far, dragged, high, reach, gait: m.an.gaitFreq };
  };

  it('is done with its feet', () => {
    // They answered to how fast it was going, and turning is not going
    // anywhere: it went round like something on a shop counter, and a CRAWLER
    // dragged every foot twelve metres to face the other way.
    // Working out where the leg ought to be left a third of that. The rest is
    // that a foot which is down is kept where it came down: see HOLD.
    const all = { biped: 0.05, titan: 0.05, colossus: 0.05, raptor: 0.05, fang: 0.05, sagitta: 0.05, turtle: 0.08, multileg: 0.09, spider: 0.09 };
    for (const [id, share] of Object.entries(all)) {
      const { far, dragged, high, reach } = round(id, 3);
      expect(far, `${id} came round`).toBeGreaterThan(3);
      expect(high, `${id} picks them up`).toBeGreaterThan(0.25);
      expect(dragged, `${id} leaves them where it put them`).toBeLessThan(far * reach * share);
    }
  });

  it('and not at all for a little of it', () => {
    for (const id of ['biped', 'multileg']) expect(round(id, 0.2).gait, id).toBeLessThan(0.2);
  });
});

describe('lighting the engines', () => {
  it('has it over and off its feet at once, however heavy', () => {
    // A third of a second of it was spent marching along bolt upright, and
    // the heavy ones never did anything else.
    for (const id of ['biped', 'lance', 'titan', 'colossus', 'anvil']) {
      const m = drive(id).go(0, 1);
      m.input.hold('boost', true);
      m.step(0.35);
      expect(m.hips(), `${id} lies down into it`).toBeGreaterThan(12);
      expect(m.an.glide, `${id} is not walking`).toBeGreaterThan(0.6);
    }
  });
});

describe('the way up in the air a machine is', () => {
  /** How far down its nose is, all told, after a second of doing this. */
  const nose = (id, look, vy, vz) => {
    const { an, say } = posed(id);
    const bodyQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), look);
    for (let i = 0; i < 60; i++) {
      an.update(say({
        bodyQ, velocity: new THREE.Vector3(0, vy, vz), planarSpeed: vz, speed: vz, grounded: 0, airborne: 1, above: 40,
      }));
    }
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(an.carriage).applyQuaternion(bodyQ);
    return -Math.asin(f.y) * DEG;
  };

  it('is never standing on its nose, whoever it is looking down at', () => {
    // Turned to face somebody underneath, and leaning into its speed on top
    // of that: eighty-five degrees, between them.
    for (const id of ['turtle', 'spider', 'fang']) expect(nose(id, 1.05, 0, 22), id).toBeLessThan(32);
    for (const id of ['biped', 'lance', 'vesper']) expect(nose(id, 1.05, 0, 26), id).toBeLessThan(60);
  });

  it('is nose first for one that goes along level: up, and then down', () => {
    for (const id of ['fang', 'spider', 'multileg', 'raptor']) {
      expect(nose(id, 0, 13, 20), `${id} going up`).toBeLessThan(-6);
      expect(nose(id, 0, -13, 20), `${id} coming down`).toBeGreaterThan(8);
    }
    // And one carried upright still leans into it.
    expect(nose('biped', 0, 13, 20)).toBeGreaterThan(10);
  });

  it('shows on the slowest of them', () => {
    const { an, say } = posed('colossus');
    for (let i = 0; i < 60; i++) {
      an.update(say({ velocity: new THREE.Vector3(0, 0, 8), planarSpeed: 8, grounded: 0, airborne: 1, above: 40, walkCap: 13 }));
    }
    expect(new THREE.Euler().setFromQuaternion(an.carriage, 'YXZ').x * DEG).toBeGreaterThan(20);
  });
});

/** A dash asked for, the way the reader asks. */
const dashes = (m, x, z) => {
  m.go(x, z);
  m.input.dash = { dir: new THREE.Vector3(x, 0, z) };
  m.step(DT);
  m.input.dash = null;
  return m;
};

describe('carried forward on two legs', () => {
  // The quickest there are, a bird's knees, and one nobody would have drawn.
  it.each(['sabre', 'jolt', 'swift', 'pico', 'hob'])('%s goes along on a foot, not on its knee', (id) => {
    const m = drive(id).go(0, 1).step(1.6);
    expect(m.an.glide, 'carried').toBeGreaterThan(0.9);
    const lead = m.robot.rig.limbs.find((l) => l.root.side > 0);
    const [foot] = m.soles().filter((_, i) => m.robot.rig.limbs[i] === lead);
    const knee = lead.chain[1].joint.getWorldPosition(new THREE.Vector3());
    expect(knee.y / m.an.legReach, 'the knee is up').toBeGreaterThan(0.25);
    expect(Math.abs(foot.y) / m.an.legReach, 'the foot is down').toBeLessThan(0.2);
  });

  it.each(['biped', 'titan', 'pico', 'howitzer', 'izba'])('%s is thrown into a dash at once, and stays there', (id) => {
    const m = dashes(drive(id), 0, 1);
    const at = [];
    m.step(0.3, () => at.push(m.hips()));
    // Four steps in, and still there at the fifth of a second: it used to
    // come to twelve degrees and be braking already.
    expect(Math.max(...at.slice(0, 5))).toBeGreaterThan(17);
    expect(at[10]).toBeGreaterThan(17);
    expect(m.an.skid).toBeLessThan(0.9);
  });
});

describe('thrown up, and down', () => {
  it.each(['biped', 'titan', 'pico'])('%s goes up chest first and comes down head first', (id) => {
    const m = drive(id);
    const dash = (y) => {
      m.input.dash = { dir: new THREE.Vector3(0, y, 0) };
      m.step(DT);
      m.input.dash = null;
    };
    let up = 90;
    dash(1);
    m.step(0.3, () => { up = Math.min(up, m.hips()); });
    expect(up, 'leaning back into it').toBeLessThan(-8);
    m.body.position.y = 60;
    m.body.velocity.set(0, 0, 0);
    m.step(1.2);
    let down = -90;
    dash(-1);
    m.step(0.3, () => { down = Math.max(down, m.hips()); });
    expect(down, 'and over the front of it').toBeGreaterThan(18);
  });
});

describe('what goes along level', () => {
  it.each(['juggernaut', 'dune', 'pawn'])('%s keeps its wheels on the floor when it dodges', (id) => {
    const m = dashes(drive(id), 1, 0);
    let most = 0;
    m.step(0.5, () => {
      const e = new THREE.Euler().setFromQuaternion(m.an.carriage, 'YXZ');
      most = Math.max(most, Math.abs(e.z) * DEG);
    });
    expect(most).toBeGreaterThan(0.5);
    expect(most).toBeLessThan(9);
  });

  /** How far a gun on a neck is off level, and off straight ahead. */
  const barrel = (m) => {
    m.robot.object3D.updateMatrixWorld(true);
    let up = 0;
    let side = 0;
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(m.body.quaternion ?? m.robot.object3D.quaternion);
    for (const n of m.robot.rig.faceBones) {
      if (!m.an.turrets.has(n.mind)) continue;
      const d = new THREE.Vector3(0, 0, 1).applyQuaternion(n.joint.getWorldQuaternion(new THREE.Quaternion()));
      up = Math.max(up, Math.abs(Math.asin(d.y)) * DEG);
      side = Math.max(side, Math.abs(Math.atan2(d.x, d.z) - Math.atan2(ahead.x, ahead.z)) * DEG);
    }
    return { up, side };
  };

  it.each(['pawn', 'dune', 'sled', 'pip'])('%s keeps its gun level and in front of it', (id) => {
    for (const way of [[0, -1], [1, 0]]) {
      const m = drive(id).go(...way).step(1);
      expect(m.an.turrets.size, 'it has one').toBeGreaterThan(0);
      expect(barrel(m).up, `${way}`).toBeLessThan(14);
      expect(barrel(m).side, `${way}`).toBeLessThan(22);
    }
    // And going up, which is where it pointed at the moon.
    const m = drive(id);
    m.input.hold('up', true);
    m.step(0.8);
    expect(m.robot.position.y, 'it is climbing').toBeGreaterThan(2);
    expect(barrel(m).up, 'up').toBeLessThan(20);
  });

  it('a thing hung with tentacles leaves them behind it', () => {
    const m = drive('kraken').go(0, 1).step(1.6);
    m.robot.object3D.updateMatrixWorld(true);
    const arms = m.robot.rig.armBones;
    const z = (n) => n.joint.getWorldPosition(new THREE.Vector3()).z;
    const roots = arms.filter((n) => n.chainDepth === 0);
    const ends = arms.filter((n) => n.chainDepth === 3);
    const mean = (list) => list.reduce((n, a) => n + z(a), 0) / list.length;
    expect(mean(ends)).toBeLessThan(mean(roots));
  });
});

describe('round a corner', () => {
  // Every machine there is leaned out of it: what turns faster than it can
  // change where it is going slides outwards, and it leaned the way it slid.
  const over = (id, spin, { lock = 0, v = [0, 20] } = {}) => {
    const { an, say } = posed(id);
    const bodyQ = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const velocity = new THREE.Vector3();
    let yaw = 0;
    for (let i = 0; i < 60; i++) {
      yaw += spin * DT;
      bodyQ.setFromAxisAngle(up, yaw);
      // A little behind where it is pointed, which is what a slide is.
      velocity.set(v[0], 0, v[1]).applyAxisAngle(up, yaw - Math.sign(spin) * 0.15);
      an.update(say({
        bodyQ, velocity, locked: lock, speed: Math.hypot(...v), planarSpeed: Math.hypot(...v),
      }));
    }
    return new THREE.Euler().setFromQuaternion(an.carriage, 'YXZ').z * DEG;
  };

  it('leans into it, whichever way it goes', () => {
    for (const id of ['biped', 'titan', 'sabre', 'colossus']) {
      // Turning to the left, its left side is the low one.
      expect(over(id, 2), `${id} to the left`).toBeLessThan(-2);
      expect(over(id, -2), `${id} to the right`).toBeGreaterThan(2);
    }
  });

  it('and as it always did when it is only going sideways', () => {
    const still = over('biped', 1e-6, { lock: 1, v: [14, 0] });
    expect(Math.abs(over('biped', 0.4, { lock: 1, v: [14, 0] }) - still)).toBeLessThan(3);
  });
});

describe('off the floor and onto it', () => {
  const shin = (m) => m.robot.rig.limbs.map((limb) => 2 * Math.acos(Math.min(1, Math.abs(limb.chain[1].joint.quaternion.w))) * DEG);

  it('pushes, and then brings a knee up, and has its legs out to land on', () => {
    // It left in the shape it was going to be in for the next second.
    const m = drive('biped');
    const knees = [];
    m.input.hold('up', true);
    m.step(0.1, () => knees.push(Math.max(...shin(m))));
    m.input.hold('up', false);
    m.step(0.9, () => knees.push(Math.max(...shin(m))));
    const first = Math.min(...knees.slice(3, 14));
    const top = Math.max(...knees.slice(14, 45));
    expect(top, 'the knee comes up after the push').toBeGreaterThan(first + 20);
  });
});

describe('being carried for as long as you like', () => {
  it('changes feet, and is on the inside one round a corner', () => {
    const { an, say } = posed('sabre');
    const velocity = new THREE.Vector3(0, 0, 38);
    const on = new Set();
    let changes = 0;
    let was = an.front;
    for (let i = 0; i < 240; i++) {
      an.update(say({ velocity, speed: 38, planarSpeed: 38 }));
      on.add(an.front);
      if (an.front !== was) { changes++; was = an.front; }
    }
    expect(on.size, 'one foot and then the other').toBe(2);
    expect(changes, 'and not a run').toBeLessThan(7);
  });
});
