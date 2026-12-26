import { C, Frame, both } from './Frame.js';
import { SHAPE } from './Shapes.js';
import { TEMPER } from './Temper.js';
import { BONE, EQUIP } from './constants.js';

// ============================================================
//  Ten more, and none of them is an animal anybody has met.
//
//  The ten in `PresetsOdd.js` are plans that were missing. These are ideas
//  that have no business being a machine at all: an umbrella, a wheel with
//  somebody in the middle of it, a hand, an acrobat, a fish, a scorpion, two
//  people with a leg tied together, a neck too many twice over, a house, and
//  the thing off the temple ceiling. Each is built round one of the second
//  ten weapons, so there is somewhere to see every one of those used by
//  something that was meant to have it.
//
//  What they found out about the motion went into the motion, where a machine
//  put together by hand gets it too: a wheel that turns by as much floor as
//  has gone past, something that opens because it is off the ground, heads
//  that do not all have the same thought, and three legs in a row.
// ============================================================

/** A ring of places: `n` of them, `turn` of a step round from dead ahead. */
const round = (n, make, turn = 0) => {
  for (let i = 0; i < n; i++) {
    const a = ((i + turn) / n) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    make((r, y) => [x * r, y, z * r], [x, 0, z], i);
  }
};

/** KASA: the umbrella in the corner of the temple, with an eye and a sandal. */
export function presetKasa() {
  const f = new Frame('KASA', 0.95, 1.3);
  const T = TEMPER.scout;
  const boss = f.hull([0.85, 1.5, 0.85], SHAPE.BEVEL, C.brown, 'BODY');
  f.block(boss, [0, 1.05, 0], [0.5, 0.75, 0.5], SHAPE.HEX, C.dark, 'COLLAR');
  const tip = f.block(boss, [0, 1.75, 0], [0.25, 1, 0.25], SHAPE.HEX, C.black, 'FERRULE');
  f.plate(tip, 2, EQUIP.ORBITAL, 0.4);
  const eye = f.block(boss, [0, 0.05, 0.42], [0.5, 0.25, 0.5], SHAPE.HEX, C.white, 'EYE', [90, 0, 0]);
  f.block(boss, [0, 0.05, 0.56], [0.25, 0.25, 0.25], SHAPE.SPHERE, C.glow, 'IRIS');
  f.plate(boss, 5, EQUIP.BOOST, 0.45);
  f.plate(eye, 2, EQUIP.SHOT, 0.3);
  const lick = f.vane(boss, [0, -0.42, 0.36], [0, -0.75, 0.75], 0.07, {
    axis: 's', amp: 14, freq: 1.3, source: 'time',
  }, 60);
  f.blade(lick, [0, -0.35, 0.3], [0, -1.15, 0.95], [0.25, 0.25], C.red, 'TONGUE');

  // It comes down on this. Shut while it is standing on the floor and open
  // when it is not, by a joint that knows which of the two it is.
  round(8, (out, side, i) => {
    const rib = f.vane(boss, out(0.3, 1.15), out(0.75, 0.2), 0.06, {
      axis: 'z', amp: 62, freq: 0, offsetGain: -1, source: 'air',
    }, 90);
    const color = i % 2 ? C.white : C.red;
    f.blade(rib, out(0.12, 1.5), out(1.1, -0.65), [1.0, 0.25], color, 'PANEL', side);
  }, 0.5);

  const hip = f.block(boss, [0, -0.75, 0], [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'HIP');
  const [thigh, shin, foot] = f.leg(
    hip, [[0, -0.8, 0], [0, -1.55, 0.32], [0, -2.35, -0.05], [0, -2.8, -0.05]], [0.13, 0.11, 0.09], T,
  );
  f.blade(thigh, [0, -0.6, -0.05], [0, -1.75, 0.4], [0.25, 0.5], C.white, 'THIGH');
  f.blade(shin, [0, -1.35, 0.42], [0, -2.6, -0.1], [0.25, 0.5], C.white, 'SHIN');
  f.block(foot, [0, -2.6, 0.12], [0.5, 0.18, 1.1], SHAPE.BEVEL, C.brown, 'GETA');
  both((s) => f.block(foot, [0, -2.78, 0.12 + s * 0.3], [0.5, 0.25, 0.18], SHAPE.BOX, C.black, 'TOOTH'));
  return f.a;
}

/** ROTA: one wheel, and whoever is driving it sits in the middle. */
export function presetRota() {
  const f = new Frame('ROTA', 0.85, 1.12);
  const pod = f.hull([0.75, 1, 1.25], SHAPE.BEVEL, C.dark, 'POD');
  const axle = f.block(pod, [0, 0, 0], [1.5, 0.5, 0.5], SHAPE.HEX, C.steel, 'AXLE', [0, 0, 0]);
  f.plate(pod, 5, EQUIP.BOOST, 0.5);

  // The rim is a joint like any other, and what it is told is `roll`. How
  // fast that is comes off how big it turned out to be.
  const wheel = f.vane(pod, [0, 0, 0], [1, 0, 0], 0.2, {
    axis: 'y', wave: 'saw', amp: 0, freq: 1, source: 'roll', bounded: false,
  }, 90);
  const R = 1.75;
  for (let i = 0; i < 8; i++) {
    const at = (k, r) => {
      const a = (k / 8) * Math.PI * 2;
      return [0, Math.sin(a) * r, Math.cos(a) * r];
    };
    const [a, b, mid] = [at(i, R), at(i + 1, R), at(i + 0.5, 1)];
    f.span(wheel, a, b, [0.5, 0.25], SHAPE.HEX, i % 2 ? C.dark : C.orange, 'RIM', mid);
    // Across the joints of the rim, leaning the way it goes, so that it can be
    // seen to be going.
    f.blade(wheel, at(i - 0.32, R * 0.86), at(i + 0.3, R * 1.13), [0.75, 0.25], C.white, 'TREAD', at(i, 1));
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const end = (s) => [0, Math.sin(a) * R * 0.98 * s, Math.cos(a) * R * 0.98 * s];
    both((s) => f.blade(wheel, [s * 0.42, end(1)[1], end(1)[2]], [s * 0.42, end(-1)[1], end(-1)[2]], [0.18, 0.25], C.steel, 'SPOKE', [s, 0, 0]));
  }

  both((s, at) => {
    // Everything that does not go round is out here.
    const arm = f.block(axle, at(1.0, 0, 0), [0.5, 0.75, 1.25], SHAPE.BEVEL, C.dark, 'NACELLE');
    f.blade(arm, at(1.05, 0.55, 1.5), at(1.15, 0.4, -1.7), [0.5, 0.25], C.orange, 'COWL', [0, 1, 0]);
    f.blade(arm, at(1.25, 0.3, 0.9), at(1.35, -0.15, -1.3), [0.25, 0.5], C.white, 'CHEEK', at(1, 0, 0));
    f.block(arm, at(1.0, 0.12, 0.66), [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'LAMP');
    const gun = f.span(arm, at(1.05, -0.25, 0.3), at(1.05, -0.25, 1.2), [0.25, 0.25], SHAPE.HEX, C.steel, 'GUN');
    f.plate(gun, 2, s > 0 ? EQUIP.CHAKRAM : EQUIP.SHOT, 0.35);
    f.plate(arm, 5, EQUIP.BOOST, 0.4);
    const fin = f.vane(arm, at(1.1, 0.3, -0.5), at(1.45, 0.9, -1.3), 0.07, {
      axis: 'z', amp: 5, freq: 0.8, offsetGain: 1, source: 'boost',
    });
    f.blade(fin, at(1.05, 0.25, -0.4), at(1.6, 1.25, -1.9), [0.25, 0.5], C.orange, 'FIN');
  });
  return f.a;
}

/** MANUS: a hand, walking on its fingers. */
export function presetManus() {
  const f = new Frame('MANUS', 1);
  const T = TEMPER.soldier;
  f.insect();
  const palm = f.hull([2.75, 1.1, 2.25], SHAPE.BEVEL, C.white, 'PALM');
  f.block(palm, [0, -0.35, 0], [2.25, 0.75, 1.75], SHAPE.BEVEL, C.dark, 'HEEL');
  f.plate(palm, 4, EQUIP.WAVE, 0.7);

  // Where it came off whatever it came off, and what it flies on.
  const wrist = f.span(palm, [0, 0.1, -0.8], [0, 1.05, -2.6], [1.5, 1.1], SHAPE.HEX, C.white, 'WRIST');
  f.span(palm, [0, 0.68, -1.9], [0, 0.98, -2.45], [2, 1.6], SHAPE.HEX, C.violet, 'CUFF');
  f.block(wrist, [0, 1.12, -2.7], [1, 0.5, 1], SHAPE.HEX, C.glow, 'STUMP', [-62, 0, 0]);
  f.plate(wrist, 2, EQUIP.BOOST, 0.9);

  // The eye is on the back of it, on a stalk no longer than itself.
  const stalk = f.limb(palm, BONE.FACE, [[0, 0.65, -0.1], [0, 0.95, 0.9]], [0.2])[0];
  const ball = f.block(stalk, [0, 0.75, 0], [1, 1, 1], SHAPE.SPHERE, C.dark, 'EYE');
  const iris = f.block(stalk, [0, 0.95, 0.4], [0.5, 0.25, 0.5], SHAPE.HEX, C.glow, 'IRIS', [65, 0, 0]);
  f.blade(ball, [0, 1.1, 0.75], [0, 1.3, -0.8], [1.25, 0.5], C.violet, 'LID', [0, 1, 0]);
  f.plate(iris, 2, EQUIP.LASER, 0.4);

  /*
   * Four of them and a thumb. Every joint is a knuckle: up out of the palm,
   * over, and down, and the last one stands on its tip.
   *
   * They stay together and they go forward, which is all the difference there
   * is between a hand and a crab.
   *
   * where it leaves the palm, how far out and forward it comes down, how high
   * it goes over, and how thick it is
   */
  const fingers = [
    { from: [1.02, 0.2, 0.95], to: [1.5, 2.75], up: 1.15, w: 0.6 },
    { from: [0.35, 0.25, 1.1], to: [0.5, 3.35], up: 1.4, w: 0.6 },
    { from: [-0.35, 0.25, 1.05], to: [-0.5, 3.15], up: 1.3, w: 0.6, ring: true },
    { from: [-1.02, 0.2, 0.9], to: [-1.5, 2.35], up: 0.9, w: 0.5 },
    { from: [1.2, -0.1, -0.55], to: [2.75, 0.75], up: 0.3, w: 0.65 },
  ];
  fingers.forEach(({ from, to, up, w, ring }) => {
    const knuckle = f.block(palm, from, [w + 0.15, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'KNUCKLE');
    const on = (t, y) => [from[0] + (to[0] - from[0]) * t, y, from[2] + (to[1] - from[2]) * t];
    const [a, b, c, d] = [from, on(0.55, up), on(0.94, -0.4), on(1, -2.0)];
    const [first, second, last] = f.leg(knuckle, [a, b, c, d], [0.2, 0.18, 0.15], T);
    const edge = [to[0] - from[0], 0, to[1] - from[2]];
    f.span(first, on(0.06, from[1] + 0.12), on(0.5, up - 0.06), [w, w], SHAPE.HEX, C.white, 'PHALANX', edge);
    f.span(second, on(0.6, up - 0.15), on(0.91, -0.2), [w * 0.92, w * 0.92], SHAPE.HEX, C.white, 'PHALANX', edge);
    f.span(last, on(0.95, -0.55), d, [w * 0.85, w * 0.85], SHAPE.CAPSULE, C.white, 'TIP', edge);
    f.blade(last, on(1.13, -0.75), on(1.2, -2.05), [w * 0.8, 0.25], C.violet, 'NAIL', edge);
    if (ring) {
      f.span(first, on(0.2, 0.55), on(0.32, 0.8), [w + 0.2, w + 0.2], SHAPE.HEX, C.yellow, 'RING', edge);
      const gem = f.block(first, on(0.12, 1.15), [0.5, 0.5, 0.5], SHAPE.OCTA, C.pink, 'GEM');
      f.plate(gem, 2, EQUIP.MISSILE, 0.4);
    }
  });
  return f.a;
}

/** JESTER: standing on its hands, and shooting out of the soles of its feet. */
export function presetJester() {
  const f = new Frame('JESTER', 0.9);
  const T = TEMPER.scout;
  const chest = f.hull([1.5, 1.25, 1], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 0.7, 0.3], [0, -0.75, 0.75], [1.25, 0.5], C.pink, 'PROW');
  f.plate(chest, 5, EQUIP.BOOST, 0.7);
  both((s, at) => f.blade(chest, at(0.15, -0.5, -0.45), at(1.0, 0.75, -1.5), [0.25, 0.75], C.yellow, 'TAILCOAT'));

  // Its head is the right way up as far as it is concerned.
  const neck = f.limb(chest, BONE.FACE, [[0, -0.6, 0.1], [0, -1.6, 0.1]], [0.12])[0];
  const skull = f.block(neck, [0, -1.0, 0.15], [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(skull, [0, -1.0, 0.36], [0.5, 0.75, 0.5], SHAPE.OCTA, C.white, 'MASK');
  f.block(skull, [0, -0.95, 0.5], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => {
    f.blade(skull, at(0.1, -1.05, 0.1), at(0.95, -1.55, -0.1), [0.25, 0.5], s > 0 ? C.pink : C.yellow, 'CAP');
    f.block(skull, at(0.95, -1.55, -0.1), [0.25, 0.25, 0.25], SHAPE.SPHERE, C.yellow, 'BELL');
  });

  // Legs, as far as anything that walks it is concerned.
  both((s, at) => {
    const ball = f.block(chest, at(0.9, 0.1, 0), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(0.75, -0.65, 0), at(1.5, 0.85, -0.1), [0.5, 0.75], s > 0 ? C.pink : C.yellow, 'PAULDRON');
    const [upper, fore, hand] = f.leg(
      ball, [at(0.95, 0, 0), at(1.2, -1.45, -0.3), at(1.15, -2.95, 0.05), at(1.15, -3.5, 0.05)], [0.17, 0.15, 0.12], T,
    );
    f.span(upper, at(0.96, -0.1, 0), at(1.19, -1.4, -0.28), [0.5, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.blade(fore, at(1.2, -1.0, -0.4), at(1.15, -3.1, 0.1), [0.5, 0.75], C.white, 'VAMBRACE');
    f.foot(hand, at(1.15, -3.45, 0.2), [0.75, 0.5, 1], s > 0 ? C.pink : C.yellow);
  });

  const spine = f.waist(chest, [0, 0.75, 0], 0.18);
  f.block(spine, [0, 1.1, 0], [0.75, 0.75, 0.75], SHAPE.HEX, C.dark, 'BELLY');
  const pelvis = f.block(spine, [0, 1.75, 0], [1.25, 0.75, 0.75], SHAPE.BEVEL, C.dark, 'PELVIS');
  both((s, at) => f.blade(pelvis, at(0.3, 2.0, s * 0.5), at(0.55, 0.75, s * 0.7), [0.5, 0.25], s > 0 ? C.yellow : C.pink, 'SKIRT'));
  // And arms, as far as anything that aims them is.
  both((s, at) => {
    const hip = f.block(pelvis, at(0.6, 1.95, 0), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin] = f.arm(
      hip, [at(0.62, 2.05, 0), at(1.05, 3.35, 0.4 * s), at(1.2, 4.6, -0.45 * s)], [0.16, 0.14], T,
    );
    f.span(thigh, at(0.65, 2.1, 0), at(1.04, 3.3, 0.38 * s), [0.5, 0.75], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, at(1.02, 2.95, 0.65 * s), at(1.2, 4.75, -0.5 * s), [0.5, 0.75], C.white, 'GREAVE');
    const sole = f.span(shin, at(1.18, 4.45, -0.35 * s), at(1.23, 4.95, -0.65 * s), [0.75, 0.75], SHAPE.HEX, s > 0 ? C.pink : C.yellow, 'SOLE');
    f.plate(sole, 2, s > 0 ? EQUIP.BOUNCER : EQUIP.SPREAD, 0.5);
    f.blade(shin, at(1.2, 4.6, -0.2 * s), at(1.35, 5.2, 0.95), [0.25, 0.25], C.yellow, 'TOE');
  });
  return f.a;
}

/** MANTA: all wing, and it leaves things behind it. */
export function presetManta() {
  const f = new Frame('MANTA', 0.95, 1.3);
  f.fighter();
  const body = f.hull([1.25, 0.75, 2], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.3, 1.5], [0, 0.45, -2.3], [1.5, 0.5], C.indigo, 'BACK', [0, 1, 0]);
  f.blade(body, [0, -0.25, 1.4], [0, -0.35, -1.8], [1.25, 0.25], C.white, 'BELLY', [0, 1, 0]);
  const bay = f.block(body, [0, -0.45, -0.35], [0.75, 0.25, 1], SHAPE.BEVEL, C.dark, 'BAY');
  f.plate(bay, 3, EQUIP.MINE, 0.6);
  const maw = f.block(body, [0, -0.02, 1.02], [1, 0.25, 0.25], SHAPE.HEX, C.glow, 'MOUTH');
  f.plate(maw, 4, EQUIP.LASER, 0.3);
  f.plate(body, 5, EQUIP.BOOST, 0.6);
  both((s, at) => {
    // It steers its dinner in with these.
    const horn = f.vane(body, at(0.45, 0, 0.95), at(0.6, -0.1, 1.7), 0.08, {
      axis: 's', amp: 9, freq: 0.7, phase: s * 0.25,
    });
    f.blade(horn, at(0.42, 0.05, 0.8), at(0.5, -0.2, 2.3), [0.25, 0.5], C.indigo, 'HORN', at(1, 0, 0));
    f.block(body, at(0.6, 0.15, 0.75), [0.25, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYE');

    // One long stroke, and it reaches the tip a third of a beat after it has
    // left the shoulder.
    const places = [at(0.55, 0.05, 0.1), at(1.55, 0.25, -0.15), at(2.55, 0.42, -0.5), at(3.6, 0.5, -1.0)];
    let on = body;
    for (let i = 0; i < 3; i++) {
      on = f.vane(on, places[i], places[i + 1], 0.13 - i * 0.03, {
        axis: 'z', amp: 9 + i * 2, freq: 0.42, phase: -i * 0.13, source: 'time',
      }, 32);
      const [ax, ay, az] = places[i];
      const [bx, by, bz] = places[i + 1];
      const deep = [2.4, 1.9, 1.1][i];
      const over = s * 0.35;
      f.blade(on, [ax - over, ay, az - 0.15], [bx + over, by, bz - 0.25], [deep, 0.25], i === 1 ? C.dark : C.indigo, 'WING', [0, 1, 0]);
    }
    f.blade(on, at(2.5, 0.45, 0.05), at(4.3, 0.55, -1.9), [0.25, 0.25], C.white, 'EDGE');
    const jet = f.block(body, at(0.45, 0.1, -1.1), [0.5, 0.5, 0.75], SHAPE.HEX, C.dark, 'JET', [90, 0, 0]);
    f.plate(jet, 3, EQUIP.BOOST, 0.35);
  });

  const curl = [[0, 0.05, -1.4], [0, 0.1, -2.2], [0, 0.2, -3.0], [0, 0.35, -3.9]];
  let on = body;
  for (let i = 0; i < 3; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.09 - i * 0.02, {
      axis: 's', amp: 7 + i * 3, freq: 0.6, phase: -i * 0.16, source: 'time',
    }, 50);
    f.blade(on, [0, curl[i][1], curl[i][2] + 0.25], [0, curl[i + 1][1], curl[i + 1][2] - 0.35], [0.25, 0.25], i % 2 ? C.white : C.dark, 'TAIL');
  }
  return f.a;
}

/** SCORPIO: it holds you with one end and hits you with the other. */
export function presetScorpio() {
  const f = new Frame('SCORPIO', 1);
  const T = TEMPER.crawler;
  f.insect();
  const body = f.hull([1.5, 1.25, 1.75], SHAPE.BEVEL, C.black, 'SHIELD');
  f.blade(body, [0, 0.4, 1.7], [0, 0.85, -1.3], [1.75, 0.5], C.red, 'CARAPACE', [0, 1, 0]);
  const back = f.block(body, [0, 0, -1.35], [1.25, 1, 1.25], SHAPE.BEVEL, C.black, 'ABDOMEN');
  f.blade(back, [0, 0.55, -0.7], [0, 0.7, -2.4], [1.5, 0.5], C.red, 'TERGITE', [0, 1, 0]);
  f.plate(back, 3, EQUIP.TANK, 0.5);
  both((s, at) => {
    f.block(body, at(0.35, 0.45, 0.95), [0.25, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYE');
    const jet = f.block(back, at(0.7, 0.15, -1.6), [0.5, 0.5, 0.75], SHAPE.HEX, C.steel, 'JET', [90, 0, 0]);
    f.plate(jet, 3, EQUIP.BOOST, 0.45);
  });

  // Up, over, and down in front. The first of it sways; the rest of it is
  // waiting, and goes when the gun on the end of it does.
  const curl = [
    [0, 0.35, -1.8], [0, 1.1, -2.7], [0, 2.35, -2.95], [0, 3.45, -2.2], [0, 3.85, -1.0], [0, 3.45, 0.15],
  ];
  let on = back;
  for (let i = 0; i < 5; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.22 - i * 0.02, i < 2
      ? { axis: 's', amp: 6, freq: 0.5, phase: -i * 0.2, source: 'time' }
      : { axis: 'x', amp: 26, freq: 0, offsetGain: 1, source: 'recoil' }, 60);
    const w = 0.75 - i * 0.07;
    f.span(on, curl[i], curl[i + 1], [w, w], SHAPE.HEX, C.black, 'TAIL');
    const [a, b] = [curl[i], curl[i + 1]];
    const [dy, dz] = [b[1] - a[1], b[2] - a[2]];
    const off = [0, -dz * 0.3, dy * -0.3];
    f.blade(on, [0, a[1] + off[1], a[2] + off[2]], [0, b[1] + off[1], b[2] + off[2]], [w, 0.25], C.red, 'TERGITE', off);
  }
  f.block(on, [0, 3.45, 0.1], [0.75, 0.75, 0.75], SHAPE.SPHERE, C.steel, 'VENOM');
  const sting = f.span(on, [0, 3.35, 0.2], [0, 2.75, 1.2], [0.25, 0.25], SHAPE.HEX, C.steel, 'STING');
  f.blade(on, [0, 3.2, 0.35], [0, 2.3, 1.75], [0.25, 0.25], C.white, 'BARB');
  f.plate(sting, 2, EQUIP.PILE, 0.5);

  both((s, at) => {
    const ball = f.block(body, at(0.8, 0.05, 0.75), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.black, 'SHOULDER');
    const [upper, fore] = f.arm(ball, [at(0.95, 0.05, 0.85), at(2.05, 0.3, 1.5), at(1.75, 0.1, 2.9)], [0.17, 0.15], T);
    f.blade(upper, at(0.8, 0.0, 0.7), at(2.2, 0.35, 1.65), [0.5, 0.5], C.red, 'ARM');
    const palm = f.span(fore, at(2.05, 0.3, 1.6), at(1.8, 0.1, 2.7), [1, 0.75], SHAPE.HEX, C.black, 'CLAW');
    f.blade(palm, at(2.15, 0.25, 2.1), at(2.1, 0.1, 4.2), [0.5, 0.5], C.red, 'FINGER');
    const jaw = f.vane(palm, at(1.5, 0.12, 2.6), at(1.4, 0.1, 3.4), 0.09, {
      axis: 's', amp: 24, freq: 0, offsetGain: -s, source: 'aim',
    });
    f.blade(jaw, at(1.5, 0.15, 2.3), at(1.6, 0.05, 3.9), [0.25, 0.5], C.white, 'THUMB');
    f.plate(palm, 2, s > 0 ? EQUIP.ANCHOR : EQUIP.SHOT, 0.45);

    for (const [z, to, reach] of [[0.35, 0.95, 2.6], [-0.45, -0.55, 2.85], [-1.45, -2.25, 2.6]]) {
      const hip = f.block(z > -1 ? body : back, at(0.7, -0.25, z), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.black, 'HIP');
      const [thigh, shin] = f.leg(
        hip, [at(0.75, -0.25, z), at(1.85, 0.8, (z + to) / 2), at(reach, -1.6, to)], [0.14, 0.11], T,
      );
      f.blade(thigh, at(0.6, -0.35, z), at(2.0, 0.95, (z + to) / 2), [0.5, 0.25], C.red, 'THIGH', [0, 0, 1]);
      f.blade(shin, at(1.7, 1.05, (z + to) / 2), at(reach, -1.65, to), [0.25, 0.25], C.black, 'SHIN');
    }
  });
  return f.a;
}

/** GEMINI: two of them, and three legs between the two. */
export function presetGemini() {
  const f = new Frame('GEMINI', 1.3, 1.45);
  const T = TEMPER.soldier;
  f.beast();
  const pelvis = f.hull([2.25, 1, 1], SHAPE.BEVEL, C.dark, 'PELVIS');
  const pack = f.block(pelvis, [0, 0.1, -0.7], [1, 0.75, 0.5], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 1);

  const twin = (s, at) => {
    // One is the day and one is the night, and they do not look the same way
    // until there is somebody to look at.
    const [main, edge] = s > 0 ? [C.white, C.blue] : [C.orange, C.yellow];
    const spine = f.waist(pelvis, at(0.95, 0.55, 0), 0.2);
    f.block(spine, at(0.95, 0.9, 0), [0.75, 0.5, 0.5], SHAPE.HEX, C.dark, 'BELLY');
    const chest = f.block(spine, at(0.95, 1.55, 0), [1.25, 1, 1], SHAPE.BEVEL, main, 'CHEST');
    f.blade(chest, at(0.95, 2.15, 0.15), at(0.95, 0.75, 0.65), [1, 0.5], edge, 'PROW');
    const wing = f.blade(chest, at(0.85, 1.4, -0.45), at(1.5, 3.1, -1.5), [0.25, 0.75], edge, 'CREST');
    f.plate(wing, 5, EQUIP.BOOST, 0.4);
    const neck = f.neck(chest, at(0.95, 2.05, 0));
    const skull = f.block(neck, at(0.95, 2.38, 0.05), [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
    f.block(skull, at(0.95, 2.45, 0.2), [0.5, 0.5, 1], SHAPE.OCTA, main, 'MASK', [14, 0, 0]);
    f.block(skull, at(0.95, 2.38, 0.36), [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');

    // Outside, the arm it fights with. Inside, the one round the other's back.
    const ball = f.block(chest, at(1.75, 1.8, 0), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(1.6, 2.5, 0), at(2.4, 1.0, 0.05), [0.5, 0.75], main, 'PAULDRON');
    const [upper, fore] = f.arm(ball, [at(1.8, 1.7, 0), at(2.05, 0.6, -0.1), at(2.1, -0.55, 0.15)], [0.15, 0.13], T);
    f.span(upper, at(1.82, 1.6, 0), at(2.03, 0.55, -0.08), [0.25, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.blade(fore, at(2.05, 1.0, -0.2), at(2.1, -0.65, 0.15), [0.5, 0.75], edge, 'VAMBRACE');
    const gun = f.span(fore, at(2.1, -0.1, 0.3), at(2.13, -1.5, 0.5), [0.5, 0.5], SHAPE.HEX, C.steel, 'GUN');
    f.plate(gun, 2, s > 0 ? EQUIP.ANCHOR : EQUIP.SPREAD, 0.6);
    const [hug] = f.arm(chest, [at(0.4, 1.7, -0.35), at(-0.35, 1.45, -0.75)], [0.13], T);
    const sleeve = f.blade(hug, at(0.55, 1.8, -0.3), at(-0.6, 1.4, -0.8), [0.5, 0.5], main, 'SLEEVE');
    if (s < 0) f.plate(sleeve, 5, EQUIP.MISSILE, 0.5);
  };
  both(twin);

  // Left, right, and the one they share.
  for (const x of [1.35, 0, -1.35]) {
    const main = x > 0 ? C.white : x < 0 ? C.orange : C.steel;
    const w = x ? 0.75 : 1;
    const hip = f.block(pelvis, [x * 0.8, -0.35, 0], [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin, ankle] = f.leg(
      hip, [[x * 0.85, -0.45, 0], [x * 1.0, -2.05, 0.25], [x * 1.05, -3.75, -0.1], [x * 1.05, -4.45, -0.1]], [0.2, 0.18, 0.14], T,
    );
    f.span(thigh, [x * 0.86, -0.55, 0.02], [x * 0.99, -2.0, 0.24], [0.5, w], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, [x * 1.0, -1.45, 0.6], [x * 1.05, -3.95, -0.05], [w, w], main, 'GREAVE');
    f.foot(ankle, [x * 1.05, -4.35, 0.2], [w, 0.5, 1.25], C.dark);
  }
  return f.a;
}

/** HYDRA: three heads, and each of them has its own opinion. */
export function presetHydra() {
  const f = new Frame('HYDRA', 1.7, 1.45);
  const T = TEMPER.heavy;
  f.beast();
  const body = f.hull([2, 1.5, 2.25], SHAPE.BEVEL, C.dark, 'BODY');
  const loin = f.back(body, [0, -0.05, -0.7], [0, -0.05, -1.4], 0.26, 0.8);
  const croup = f.block(loin, [0, -0.05, -1.7], [1.5, 1.25, 1.5], SHAPE.BEVEL, C.dark, 'CROUP');
  f.blade(body, [0, 0.8, 1.2], [0, 0.95, -2.6], [1.75, 0.5], C.green, 'BACK', [0, 1, 0]);
  f.blade(body, [0, -0.35, 1.7], [0, -0.9, -1.2], [1.25, 0.5], C.yellow, 'KEEL', [0, 1, 0]);
  f.plate(croup, 5, EQUIP.BOOST, 1);

  // Two joints and a jaw apiece. The middle one goes over the top of the
  // others, or they would spend the fight biting each other.
  const guns = [EQUIP.VORTEX, EQUIP.SPREAD, EQUIP.BEAM];
  [[0, 0.75, 1], [1, 0, 0], [-1, 0, 0]].forEach(([s, up, mid], i) => {
    const x = (a) => s * a;
    const base = [x(0.75), 0.5 + up * 0.35, 0.85 - mid * 0.35];
    const bend = [x(1.5), 1.75 + up, 1.7 - mid * 0.7];
    const poll = [x(1.55), 2.25 + up * 1.35, 2.9 - mid * 0.75];
    const [low, high] = f.limb(body, BONE.FACE, [base, bend, poll], [0.21, 0.17]);
    f.span(low, base, bend, [0.75, 0.75], SHAPE.HEX, C.dark, 'NECK');
    f.blade(low, [base[0], base[1] + 0.2, base[2] - 0.45], [bend[0], bend[1] + 0.4, bend[2] - 0.2], [0.75, 0.5], C.green, 'MANE');
    f.span(high, bend, poll, [0.5, 0.5], SHAPE.HEX, C.dark, 'NECK');
    const [hx, hy, hz] = poll;
    const head = f.block(high, [hx, hy, hz + 0.1], [0.75, 0.75, 1], SHAPE.BEVEL, C.dark, 'HEAD');
    f.blade(high, [hx, hy + 0.1, hz + 1.7], [hx, hy + 0.45, hz - 0.5], [1, 0.5], C.green, 'SNOUT', [0, 1, 0]);
    f.blade(high, [hx, hy - 0.35, hz + 1.3], [hx, hy - 0.2, hz - 0.2], [0.75, 0.25], C.yellow, 'JAW', [0, 1, 0]);
    f.block(high, [hx, hy + 0.15, hz + 0.5], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
    f.blade(high, [hx, hy + 0.3, hz], [hx + x(0.35), hy + 1.2, hz - 1.2], [0.25, 0.5], C.white, 'CREST');
    f.plate(head, 4, guns[i], 0.6);
  });

  const curl = [[0, 0, -2.3], [0, -0.1, -3.4], [0, 0.1, -4.5], [0, 0.5, -5.6]];
  let on = croup;
  for (let i = 0; i < 3; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.22 - i * 0.04, {
      axis: 's', amp: 8 + i * 3, freq: 0.4, phase: -i * 0.15, source: 'time',
    }, 45);
    const w = 1 - i * 0.25;
    f.span(on, curl[i], curl[i + 1], [w, w], SHAPE.HEX, C.dark, 'TAIL');
    f.blade(on, [0, curl[i][1] + 0.4, curl[i][2] + 0.4], [0, curl[i + 1][1] + 0.45, curl[i + 1][2] - 0.4], [0.5, 0.25], C.green, 'SCUTE', [0, 1, 0]);
  }

  both((s, at) => {
    for (const [host, z, to] of [[body, 0.6, 0.9], [croup, -1.7, -1.6]]) {
      const hip = f.block(host, at(0.95, -0.3, z), [0.75, 1, 1], SHAPE.SPHERE, C.dark, 'HIP');
      const [thigh, shin, foot] = f.leg(hip, [
        at(1.05, -0.35, z), at(1.4, -1.35, z + 0.35), at(1.45, -2.4, to), at(1.45, -3.0, to),
      ], [0.24, 0.22, 0.18], T);
      f.blade(thigh, at(1.0, 0.35, z - 0.2), at(1.45, -1.65, z + 0.45), [0.75, 1.25], C.green, 'THIGH');
      f.blade(shin, at(1.4, -0.95, z + 0.5), at(1.45, -2.65, to), [0.75, 0.75], C.dark, 'SHIN');
      f.foot(foot, at(1.45, -2.95, to + 0.25), [1, 0.5, 1.25], C.yellow);
    }
  });
  return f.a;
}

/** IZBA: a house. It has legs. Nobody has been inside. */
export function presetIzba() {
  const f = new Frame('IZBA', 1.9, 1.35);
  const T = TEMPER.heavy;
  const house = f.hull([2.75, 2, 2.5], SHAPE.BOX, C.brown, 'WALLS');
  const stack = f.block(house, [0.9, 2.35, -0.55], [0.75, 1.75, 0.75], SHAPE.BOX, C.steel, 'CHIMNEY');
  f.block(stack, [0.9, 3.2, -0.55], [1, 0.25, 1], SHAPE.BOX, C.dark, 'COPING');
  f.plate(stack, 2, EQUIP.CLUSTER, 0.7);

  f.block(house, [0, -1.1, 0], [3.25, 0.25, 3], SHAPE.BOX, C.dark, 'FLOOR');
  f.block(house, [0, 1.45, 0], [2.75, 1, 2.4], SHAPE.PRISM, C.brown, 'GABLE');
  both((s, at) => {
    f.span(house, at(-0.1, 2.3, 0), at(2.05, 0.75, 0), [0.25, 3.25], SHAPE.BOX, C.red, 'ROOF');
    f.block(house, at(1.42, 0.05, 0.1), [0.25, 0.75, 0.75], SHAPE.BOX, C.glow, 'WINDOW');
    for (const z of [0.72, -0.52]) {
      // They bang when it runs.
      const shutter = f.vane(house, at(1.42, 0.05, 0.1 + (z > 0 ? 0.42 : -0.42)), at(1.75, 0.05, 0.1 + (z > 0 ? 0.9 : -0.9)), 0.05, {
        axis: 'x', amp: 30, freq: 1, phase: z > 0 ? 0 : 0.4, wave: 'pulse', source: 'stride',
      });
      f.block(shutter, at(1.6, 0.05, z > 0 ? 0.85 : -0.65), [0.18, 0.85, 0.5], SHAPE.BOX, C.white, 'SHUTTER', [0, z > 0 ? s * 35 : s * -35, 0]);
    }
  });
  const door = f.block(house, [0, -0.3, 1.28], [0.75, 1.25, 0.25], SHAPE.BOX, C.dark, 'DOOR');
  f.block(house, [0, 1.3, 1.25], [0.5, 0.25, 0.5], SHAPE.HEX, C.glow, 'ATTIC', [90, 0, 0]);
  f.plate(door, 4, EQUIP.WAVE, 0.6);
  f.plate(house, 5, EQUIP.BOOST, 1.2);
  f.plate(house, 3, EQUIP.MINE, 0.8);

  const cock = f.vane(house, [-0.55, 2.3, 0], [-0.55, 3.3, 0], 0.06, {
    axis: 'y', amp: 40, freq: 0.3, wave: 'noise', source: 'time',
  }, 90);
  f.span(cock, [-0.55, 2.2, 0], [-0.55, 3.3, 0], [0.18, 0.18], SHAPE.HEX, C.dark, 'VANE');
  f.blade(cock, [-0.55, 3.2, 0.7], [-0.55, 3.5, -0.8], [0.18, 0.5], C.yellow, 'COCK');
  const lamp = f.vane(house, [-1.15, -0.05, 1.55], [-1.15, -0.8, 1.55], 0.05, {
    axis: 'x', amp: 7, freq: 0.6, source: 'time',
  });
  f.block(lamp, [-1.15, -0.55, 1.55], [0.25, 0.5, 0.25], SHAPE.OCTA, C.glow, 'LANTERN');

  both((s, at) => {
    const hip = f.block(house, at(0.95, -1.2, -0.2), [1, 1, 1.25], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shank, foot] = f.leg(hip, [
      at(1.0, -1.3, -0.2), at(1.25, -2.7, 0.5), at(1.3, -4.4, -0.75), at(1.3, -5.2, -0.55),
    ], [0.27, 0.2, 0.17], T);
    f.blade(thigh, at(1.0, -0.65, -0.6), at(1.28, -3.05, 0.7), [1, 1.5], C.yellow, 'DRUMSTICK');
    f.span(shank, at(1.25, -2.6, 0.45), at(1.3, -4.4, -0.75), [0.5, 0.5], SHAPE.HEX, C.orange, 'SHANK');
    for (const turn of [-32, 0, 32, 180]) {
      const a = (turn * Math.PI) / 180;
      const long = turn === 180 ? 1.0 : 1.75;
      f.blade(foot, at(1.3, -4.85, -0.65), at(1.3 + Math.sin(a) * long, -5.15, -0.65 + Math.cos(a) * long), [0.5, 0.5], C.orange, 'TOE');
    }
  });
  return f.a;
}

/** TATSU: off the ceiling of a temple. It has not come to give you advice. */
export function presetTatsu() {
  const f = new Frame('TATSU', 2.4, 2);
  const chest = f.hull([1.75, 1.75, 2], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 0.82, 1.1], [0, 1.13, -1.35], [1.25, 0.5], C.teal, 'BACK', [0, 1, 0]);
  f.blade(chest, [0, -0.6, 1.3], [0, -0.95, -1.2], [1.25, 0.5], C.yellow, 'BELLY', [0, 1, 0]);
  f.plate(chest, 3, EQUIP.FLOAT, 1.2);

  const [low, high] = f.limb(chest, BONE.FACE, [[0, 0.5, 1.0], [0, 1.6, 1.9], [0, 2.0, 3.2]], [0.24, 0.2]);
  f.span(low, [0, 0.4, 0.9], [0, 1.6, 1.9], [1, 1], SHAPE.HEX, C.dark, 'NECK');
  f.blade(low, [0, 0.7, 0.4], [0, 2.4, 1.6], [0.5, 0.75], C.red, 'MANE');
  const head = f.block(high, [0, 1.95, 2.75], [1, 0.75, 1.25], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(high, [0, 1.95, 4.55], [0, 2.4, 2.03], [1, 0.5], C.teal, 'SNOUT', [0, 1, 0]);
  f.blade(high, [0, 1.45, 4.1], [0, 1.6, 2.5], [0.75, 0.25], C.yellow, 'JAW', [0, 1, 0]);
  f.block(high, [0, 2.2, 3.15], [1, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.plate(head, 4, EQUIP.CHARGE, 0.9);
  f.blade(high, [0, 2.3, 2.5], [0, 3.1, 0.7], [0.5, 0.75], C.red, 'MANE');
  both((s, at) => {
    f.blade(high, at(0.3, 2.3, 2.6), at(0.85, 3.9, 0.9), [0.25, 0.25], C.white, 'ANTLER');
    f.blade(high, at(0.45, 1.8, 2.7), at(1.25, 1.7, 1.3), [0.25, 0.75], C.red, 'BEARD');
    const lip = f.vane(high, at(0.35, 1.85, 4.0), at(1.1, 1.6, 3.6), 0.06, {
      axis: 'z', amp: 16, freq: 0.5, phase: s * 0.12,
    });
    f.blade(lip, at(0.25, 1.85, 4.1), at(1.6, 1.3, 2.4), [0.18, 0.18], C.yellow, 'WHISKER');
  });

  // Seven links, and the wave goes down all of them. Nothing else about it
  // is holding it up.
  const ys = [0.1, 0.75, 0.95, 0.35, -0.55, -0.95, -0.5, 0.4];
  const at = (i) => [0, ys[i], -0.9 - i * 1.35];
  let on = chest;
  for (let i = 0; i < 7; i++) {
    on = f.vane(on, at(i), at(i + 1), 0.26 - i * 0.02, {
      axis: 's', amp: 10 + i * 1.5, freq: 0.32, phase: -i * 0.15, source: 'time',
    }, 45);
    const w = 1.5 - i * 0.16;
    f.span(on, at(i), at(i + 1), [w, w], SHAPE.HEX, C.dark, 'COIL');
    const [[, ay, az], [, by, bz]] = [at(i), at(i + 1)];
    if (i < 6) f.blade(on, [0, ay + w * 0.45, az + 0.35], [0, by + w * 0.5, bz - 0.35], [w * 0.9, 0.5], C.teal, 'SCALE', [0, 1, 0]);
    if (i % 2 === 0 && i < 6) f.blade(on, [0, ay + w * 0.5, az], [0, ay + w * 0.6 + 0.95, az - 1.3], [0.25, 0.75], C.red, 'FIN');
    if (i === 1 || i === 3) f.plate(on, 2, EQUIP.BOOST, 0.9);
  }
  both((s, side) => f.blade(on, side(0.05, 0.15, -9.8), side(0.75, 1.5, -11.9), [0.25, 0.75], C.red, 'PLUME'));

  // What it stands on, when it has to, and what it keeps the pearl in.
  both((s, side) => {
    const ball = f.block(chest, side(0.85, -0.3, 0.6), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'SHOULDER');
    const [upper, fore] = f.arm(ball, [side(0.95, -0.4, 0.6), side(1.75, -1.1, 0.2), side(1.7, -1.75, 1.4)], [0.18, 0.16], TEMPER.siege);
    f.blade(upper, side(0.8, -0.2, 0.7), side(1.9, -1.25, 0.1), [0.5, 0.75], C.teal, 'ARM');
    f.blade(fore, side(1.75, -1.0, 0.0), side(1.7, -1.8, 1.5), [0.5, 0.5], C.dark, 'FOREARM');
    for (const a of [-0.3, 0.3]) {
      f.blade(fore, side(1.7, -1.7, 1.25), side(1.7 + a, -2.0, 2.2), [0.18, 0.25], C.white, 'CLAW');
    }
    const pearl = f.block(fore, side(1.7, -1.45, 1.6), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.glow, 'PEARL');
    f.plate(pearl, 4, s > 0 ? EQUIP.ORBITAL : EQUIP.VORTEX, 0.6);
  });
  return f.a;
}
