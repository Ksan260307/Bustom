import { C, Frame, both } from './Frame.js';
import { SHAPE } from './Shapes.js';
import { TEMPER } from './Temper.js';
import { BONE, EQUIP } from './constants.js';

// ============================================================
//  Ten that are put together some other way.
//
//  The twenty-four before them come in four plans: a body on two legs with
//  two arms, a body slung between legs that stand out to the sides, one leg,
//  and none. What moves a machine has to work for whatever somebody builds,
//  and it had only ever been looked at on those — so these are the plans that
//  were missing. A chest with four legs under it. Three legs, one of them on
//  the centre line. Legs that stand under a body rather than beside it. A
//  back leg shorter than the front one. Four joints to a leg. Four arms. An
//  arm of five links, six times over. A body that is one long tail. Two sides
//  that are nothing like each other.
//
//  They are machines to fight in as well, and they are held to everything
//  the others are: see the head of `Presets.js`.
// ============================================================

/** FANG: a wolf. The legs are under it, so it runs instead of scuttling. */
export function presetFang() {
  const f = new Frame('FANG', 0.8, 1.42);
  const T = TEMPER.scout;
  f.beast();
  const body = f.hull([0.75, 0.75, 1.25], SHAPE.BEVEL, C.black, 'CHEST');
  f.blade(body, [0, 0.35, 1.0], [0, 0.6, -0.9], [0.75, 0.25], C.steel, 'WITHERS', [0, 1, 0]);
  f.blade(body, [0, -0.1, 1.05], [0, -0.55, -0.3], [0.5, 0.25], C.steel, 'KEEL', [0, 1, 0]);
  // It runs with its back as much as with its legs.
  const loin = f.back(body, [0, 0.02, -0.3], [0, 0.02, -0.9], 0.14);
  const croup = f.block(loin, [0, 0.02, -0.95], [0.5, 0.5, 1], SHAPE.HEX, C.black, 'CROUP', [90, 0, 0]);
  f.blade(croup, [0, 0.3, -0.4], [0, 0.42, -1.6], [0.5, 0.25], C.steel, 'SADDLE', [0, 1, 0]);
  f.plate(body, 5, EQUIP.BOOST, 0.5);

  const neck = f.limb(body, BONE.FACE, [[0, 0.25, 0.65], [0, 0.6, 1.1]], [0.1])[0];
  f.span(neck, [0, 0.25, 0.65], [0, 0.6, 1.15], [0.25, 0.25], SHAPE.HEX, C.black, 'NECK');
  const head = f.block(neck, [0, 0.68, 1.32], [0.35, 0.35, 0.55], SHAPE.BEVEL, C.black, 'HEAD');
  f.blade(neck, [0, 0.62, 2.25], [0, 0.85, 1.05], [0.5, 0.25], C.steel, 'MUZZLE', [0, 1, 0]);
  f.blade(neck, [0, 0.42, 2.05], [0, 0.5, 1.2], [0.25, 0.25], C.steel, 'JAW', [0, 1, 0]);
  f.block(neck, [0, 0.76, 1.52], [0.4, 0.18, 0.18], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(neck, at(0.12, 0.8, 1.4), at(0.38, 1.5, 0.85), [0.25, 0.25], C.red, 'EAR'));
  f.plate(head, 3, EQUIP.SHOT, 0.3);

  // Three links, each late after the one before it, and side to side: a tail
  // that goes up and down is a pump handle.
  const curl = [[0, 0.15, -1.4], [0, 0.35, -2.0], [0, 0.65, -2.6]];
  let on = croup;
  for (let i = 0; i < 2; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.09 - i * 0.02, {
      axis: 's', amp: 7, freq: 1.1, phase: -i * 0.18, source: 'time',
    }, 50);
    f.blade(on, [0, curl[i][1] - 0.05, curl[i][2] + 0.1], [0, curl[i + 1][1] + 0.1, curl[i + 1][2] - 0.35], [0.25, 0.25], i ? C.red : C.steel, 'TAIL');
  }

  both((s, at) => {
    // The blades it runs past you with.
    const fin = f.blade(body, at(0.42, 0.35, 0.55), at(1.0, 0.8, -1.3), [0.25, 0.5], C.red, 'EDGE', at(1, 0, 0));
    f.plate(fin, 0, EQUIP.BLADE, 0.4);

    const shoulder = f.block(body, at(0.36, -0.05, 0.5), [0.25, 0.5, 0.5], SHAPE.SPHERE, C.steel, 'HIP');
    const [arm, fore, paw] = f.leg(
      shoulder, [at(0.4, -0.1, 0.5), at(0.46, -0.85, 0.22), at(0.46, -1.6, 0.52), at(0.46, -2.0, 0.52)], [0.1, 0.09, 0.07], T,
    );
    f.blade(arm, at(0.4, 0.15, 0.62), at(0.46, -1.0, 0.15), [0.25, 0.5], C.steel, 'FORELEG');
    f.blade(fore, at(0.46, -0.65, 0.12), at(0.46, -1.85, 0.6), [0.25, 0.25], C.black, 'SHANK');
    f.blade(paw, at(0.46, -1.5, 0.46), at(0.46, -2.0, 0.7), [0.18, 0.18], C.black, 'PASTERN');
    f.foot(paw, at(0.46, -2.02, 0.62), [0.25, 0.18, 0.6], C.steel);

    const haunch = f.block(croup, at(0.3, 0, -1.05), [0.25, 0.5, 0.5], SHAPE.SPHERE, C.steel, 'HIP');
    const [thigh, shin, hock] = f.leg(
      haunch, [at(0.36, 0, -1.05), at(0.46, -0.75, -0.7), at(0.46, -1.45, -1.3), at(0.46, -2.0, -1.2)], [0.11, 0.09, 0.07], T,
    );
    f.blade(thigh, at(0.38, 0.3, -1.15), at(0.46, -0.95, -0.62), [0.25, 0.75], C.steel, 'HAUNCH');
    f.blade(shin, at(0.46, -0.55, -0.55), at(0.46, -1.65, -1.45), [0.25, 0.25], C.black, 'SHANK');
    f.blade(hock, at(0.46, -1.35, -1.38), at(0.46, -2.0, -1.0), [0.18, 0.18], C.black, 'PASTERN');
    f.foot(hock, at(0.46, -2.02, -1.08), [0.25, 0.18, 0.6], C.steel);
  });
  return f.a;
}

/** SAGITTA: a chest with a horse under it. */
export function presetSagitta() {
  const f = new Frame('SAGITTA');
  const T = TEMPER.soldier;
  f.beast();
  const body = f.hull([1.25, 1.25, 1.75], SHAPE.BEVEL, C.dark, 'BARREL');
  const loin = f.back(body, [0, 0.05, -0.55], [0, 0.05, -1.15], 0.22, 0.45);
  const croup = f.block(loin, [0, 0.05, -1.5], [1, 1, 1.5], SHAPE.BEVEL, C.dark, 'CROUP');
  f.blade(body, [0, 0.7, -0.1], [0, 0.85, -2.9], [1, 0.25], C.white, 'BACK', [0, 1, 0]);
  f.blade(body, [0, 0.75, 1.1], [0, -0.9, 1.0], [1, 0.25], C.white, 'PEYTRAL');
  both((s, at) => f.blade(body, at(0.68, 0.55, 0.7), at(0.85, -0.15, -2.3), [0.25, 0.75], C.violet, 'BARDING', at(1, 0, 0)));
  f.plate(croup, 5, EQUIP.BOOST, 0.9);
  const dock = f.vane(croup, [0, 0.4, -2.2], [0, 0.2, -3.0], 0.1, { axis: 's', amp: 8, freq: 0.6 }, 50);
  both((s, at) => f.blade(dock, at(0.05, 0.6, -2.1), at(0.35, -1.5, -3.5), [0.25, 0.25], C.white, 'TAIL'));

  // The chest stands at the front of it, over the first pair of legs, and
  // turns on its own waist: it can shoot one way while it runs another.
  const spine = f.waist(body, [0, 0.75, 0.6], 0.22);
  f.block(spine, [0, 1.15, 0.62], [0.75, 0.75, 0.75], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 1.95, 0.65], [1.5, 1, 1.25], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 2.55, 0.85], [0, 1.15, 1.35], [1, 0.5], C.white, 'PROW');
  f.block(chest, [0, 2.0, 1.42], [0.25, 0.5, 0.25], SHAPE.OCTA, C.glow, 'HEART', [-18, 0, 0]);
  both((s, at) => f.blade(chest, at(0.2, 2.4, 1.0), at(1.0, 2.95, -0.3), [0.25, 0.75], C.white, 'COLLAR'));
  const quiver = f.span(chest, [0, 1.5, -0.1], [0, 2.9, -0.55], [0.75, 0.5], SHAPE.HEX, C.dark, 'QUIVER');
  f.plate(quiver, 2, EQUIP.MISSILE, 0.6);

  const neck = f.neck(chest, [0, 2.55, 0.7]);
  const skull = f.block(neck, [0, 2.9, 0.75], [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(skull, [0, 2.96, 0.88], [0.5, 0.5, 1], SHAPE.OCTA, C.white, 'MASK', [14, 0, 0]);
  f.block(skull, [0, 2.88, 1.02], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  f.blade(skull, [0, 3.0, 1.0], [0, 4.0, -0.4], [0.25, 0.5], C.violet, 'CREST');

  both((s, at) => {
    const ball = f.block(chest, at(0.95, 2.15, 0.65), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(0.85, 2.95, 0.6), at(1.55, 1.4, 0.7), [0.5, 1], C.white, 'PAULDRON');
    const [upper, fore] = f.arm(ball, [at(1, 2.05, 0.65), at(1.15, 1.05, 0.55), at(1.2, 0, 0.75)], [0.14, 0.12], T);
    f.span(upper, at(1.0, 1.9, 0.65), at(1.13, 1.0, 0.55), [0.5, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.blade(fore, at(1.16, 1.4, 0.4), at(1.2, -0.05, 0.75), [0.5, 0.5], C.white, 'VAMBRACE');
    if (s > 0) {
      const lance = f.blade(fore, at(1.2, 1.3, 0.85), at(1.25, -3.4, 1.05), [0.25, 0.5], C.white, 'LANCE');
      f.plate(lance, 4, EQUIP.BLADE, 0.5);
    } else {
      // The bow is held across the hand and the arrow leaves along the arm.
      const grip = f.span(fore, at(1.2, 0.35, 0.85), at(1.2, -0.75, 0.95), [0.25, 0.25], SHAPE.HEX, C.dark, 'GRIP');
      f.blade(grip, at(1.2, -0.3, 1.0), at(1.2, 0.75, 2.5), [0.25, 0.25], C.violet, 'BOW');
      f.blade(grip, at(1.2, -0.3, 0.9), at(1.2, 0.35, -0.9), [0.25, 0.25], C.violet, 'BOW');
      f.plate(grip, 2, EQUIP.SNIPER, 0.45);
    }
  });

  both((s, at) => {
    const hip = f.block(body, at(0.55, -0.4, 0.5), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    const [arm, cannon, hoof] = f.leg(
      hip, [at(0.62, -0.5, 0.55), at(0.72, -1.9, 0.8), at(0.74, -3.3, 0.45), at(0.74, -3.9, 0.45)], [0.2, 0.17, 0.13], T,
    );
    f.span(arm, at(0.62, -0.6, 0.57), at(0.71, -1.8, 0.78), [0.5, 0.75], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(cannon, at(0.72, -1.35, 1.05), at(0.74, -3.5, 0.45), [0.5, 0.5], C.white, 'GREAVE');
    f.foot(hoof, at(0.74, -3.85, 0.55), [0.5, 0.75, 0.75], C.violet);

    const rump = f.block(croup, at(0.5, -0.1, -1.7), [0.5, 1, 1], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin, hock] = f.leg(
      rump, [at(0.6, -0.3, -1.7), at(0.74, -1.75, -1.25), at(0.76, -3.2, -2.05), at(0.76, -3.9, -1.95)], [0.22, 0.18, 0.13], T,
    );
    f.blade(thigh, at(0.62, 0.3, -1.95), at(0.76, -2.0, -1.1), [0.5, 1], C.white, 'HAUNCH');
    f.blade(shin, at(0.74, -1.4, -1.0), at(0.76, -3.5, -2.2), [0.5, 0.5], C.dark, 'SHANK');
    f.foot(hock, at(0.76, -3.85, -1.9), [0.5, 0.75, 0.75], C.violet);
  });
  return f.a;
}

/** TRIAD: an eye on three stilts, and one of them on the centre line. */
export function presetTriad() {
  const f = new Frame('TRIAD', 0.9);
  const T = TEMPER.crawler;
  f.insect();
  const body = f.hull([1.75, 1.25, 1.75], SHAPE.HEX, C.dark, 'HUB');
  f.blade(body, [0, 0.55, 1.6], [0, 1.05, -1.7], [2, 0.5], C.green, 'HOOD', [0, 1, 0]);
  f.blade(body, [0, -0.2, 0], [0, -2.0, 0.2], [0.75, 0.75], C.green, 'STINGER');
  both((s, at) => f.blade(body, at(0.5, 0.75, 0.3), at(1.35, 2.3, -1.3), [0.25, 0.75], C.white, 'VANE'));
  f.plate(body, 5, EQUIP.BOOST, 0.8);
  const rack = f.block(body, [0, 0.95, -0.7], [0.75, 0.5, 0.75], SHAPE.BEVEL, C.dark, 'RACK');
  f.plate(rack, 2, EQUIP.GRENADE, 0.6);

  const neck = f.limb(body, BONE.FACE, [[0, 0.05, 0.85], [0, 0, 1.8]], [0.16])[0];
  const eye = f.block(neck, [0, 0, 1.45], [1, 1, 0.75], SHAPE.BEVEL, C.dark, 'SOCKET');
  const lens = f.block(neck, [0, 0, 1.85], [0.5, 0.25, 0.5], SHAPE.HEX, C.glow, 'LENS', [90, 0, 0]);
  f.blade(neck, [0, 0.45, 2.7], [0, 0.65, 0.8], [1.25, 0.25], C.green, 'BROW', [0, 1, 0]);
  both((s, at) => f.blade(neck, at(0.5, 0.1, 1.2), at(0.2, -0.45, 2.7), [0.25, 0.25], C.white, 'CHEEK'));
  f.plate(lens, 2, EQUIP.LASER, 0.5);
  f.plate(eye, 3, EQUIP.GATLING, 0.4);

  // Two in front and one behind, a third of a turn apart.
  for (const turn of [55, -55, 180]) {
    const a = (turn * Math.PI) / 180;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    const out = (r, y) => [x * r, y, z * r];
    const hip = f.block(body, out(0.95, 0), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    const [coxa, thigh, shin] = f.leg(
      hip, [out(1.05, 0.05), out(2.1, 1.45), out(2.75, -1.2), out(3.05, -4.2)], [0.2, 0.18, 0.15], T,
    );
    f.blade(coxa, out(0.85, -0.2), out(2.35, 1.75), [0.5, 0.5], C.green, 'COXA', [x, 0, z]);
    f.blade(thigh, out(1.95, 2.1), out(2.85, -1.6), [0.25, 0.75], C.white, 'THIGH', [x, 0, z]);
    f.blade(shin, out(2.65, -0.5), out(3.08, -4.25), [0.25, 0.5], C.dark, 'STILT', [x, 0, z]);
  }
  return f.a;
}

/** RAPTOR: level from its teeth to the end of its tail, over two legs. */
export function presetRaptor() {
  const f = new Frame('RAPTOR', 0.9);
  const T = TEMPER.scout;
  const body = f.hull([1.25, 1.25, 1.5], SHAPE.BEVEL, C.dark, 'RIBS');
  const croup = f.block(body, [0, 0.05, -1.2], [1, 1, 1.25], SHAPE.BEVEL, C.dark, 'CROUP');
  f.blade(body, [0, 0.7, 1.2], [0, 0.85, -2.2], [1, 0.25], C.yellow, 'BACK', [0, 1, 0]);
  f.blade(body, [0, -0.1, 1.5], [0, -0.85, -0.8], [0.75, 0.25], C.white, 'KEEL', [0, 1, 0]);
  both((s, at) => f.blade(body, at(0.65, 0.45, 1.0), at(0.75, -0.1, -1.5), [0.25, 0.75], C.yellow, 'FLANK', at(1, 0, 0)));

  // Two joints to the neck, so it can hold its head level while the rest of
  // it is doing something else.
  const [low, high] = f.limb(body, BONE.FACE, [[0, 0.45, 0.8], [0, 1.15, 1.45], [0, 1.45, 2.3]], [0.17, 0.14]);
  f.span(low, [0, 0.45, 0.8], [0, 1.15, 1.45], [0.5, 0.5], SHAPE.HEX, C.dark, 'NECK');
  f.blade(low, [0, 0.55, 0.45], [0, 1.65, 1.3], [0.25, 0.5], C.yellow, 'MANE');
  const head = f.block(high, [0, 1.4, 1.95], [0.75, 0.5, 1], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(high, [0, 1.45, 3.5], [0, 1.75, 1.4], [0.75, 0.25], C.yellow, 'SNOUT', [0, 1, 0]);
  f.blade(high, [0, 1.1, 3.1], [0, 1.2, 1.7], [0.5, 0.25], C.white, 'JAW', [0, 1, 0]);
  f.block(high, [0, 1.55, 2.35], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(high, at(0.2, 1.6, 1.9), at(0.5, 2.3, 0.7), [0.25, 0.25], C.white, 'HORN'));
  f.plate(head, 4, EQUIP.SPREAD, 0.5);

  // As much behind the hips as there is in front of them.
  const curl = [[0, 0.1, -1.75], [0, 0.2, -2.8], [0, 0.35, -3.9], [0, 0.6, -5.0]];
  let on = croup;
  for (let i = 0; i < 3; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.18 - i * 0.03, {
      axis: 's', amp: 9, freq: 1, phase: -i * 0.15, source: 'stride',
    }, 40);
    const w = 0.75 - i * 0.25;
    f.span(on, curl[i], curl[i + 1], [w, w], SHAPE.HEX, C.dark, 'TAIL');
    f.blade(on, [0, curl[i][1] + 0.3, curl[i][2] + 0.4], [0, curl[i][1] + 0.5, curl[i][2] - 1.5], [0.5, 0.25], C.yellow, 'SCUTE', [0, 1, 0]);
  }
  f.blade(on, [0, 0.4, -4.1], [0, 0.85, -6.4], [0.25, 0.5], C.white, 'WHIP');

  // Folded along the back until it is wanted: a weapon bone, and the only
  // one on the roster.
  const mount = f.limb(body, BONE.WEAPON, [[0, 0.95, -0.75], [0, 1.0, -1.75]], [0.14], () => ({
    limit: 120, weapon: { when: EQUIP.GRENADE, axis: 'x', stowed: 0, deployed: 150, speed: 9, overshoot: 0.25 },
  }))[0];
  const mortar = f.span(mount, [0, 1.0, -0.8], [0, 1.1, -2.5], [0.5, 0.5], SHAPE.HEX, C.steel, 'MORTAR');
  f.plate(mortar, 2, EQUIP.GRENADE, 0.5);
  f.plate(croup, 5, EQUIP.BOOST, 0.7);

  both((s, at) => {
    // Small, and folded, and they come up when it has something to shoot.
    const ball = f.block(body, at(0.66, -0.2, 0.65), [0.25, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    const [upper, fore] = f.arm(ball, [at(0.72, -0.25, 0.65), at(0.8, -0.85, 0.55), at(0.78, -1.15, 1.25)], [0.1, 0.09], T);
    f.span(upper, at(0.72, -0.25, 0.65), at(0.8, -0.85, 0.55), [0.25, 0.25], SHAPE.HEX, C.dark, 'UPPER ARM');
    const claw = f.blade(fore, at(0.8, -0.75, 0.35), at(0.76, -1.3, 1.7), [0.25, 0.25], C.white, 'CLAW');
    f.plate(claw, 2, EQUIP.SHOT, 0.3);

    const hip = f.block(croup, at(0.55, -0.1, -0.95), [0.5, 1, 1], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin, foot] = f.leg(
      hip, [at(0.66, -0.2, -0.95), at(0.8, -1.55, -0.15), at(0.82, -3.0, -1.2), at(0.82, -3.7, -0.95)], [0.22, 0.18, 0.13], T,
    );
    f.blade(thigh, at(0.66, 0.4, -1.4), at(0.82, -1.9, 0.1), [0.5, 1], C.yellow, 'HAUNCH');
    f.blade(shin, at(0.8, -1.2, 0.2), at(0.82, -3.35, -1.45), [0.5, 0.5], C.dark, 'SHANK');
    f.blade(foot, at(0.82, -2.8, -1.35), at(0.82, -3.6, -0.75), [0.25, 0.5], C.dark, 'PASTERN');
    f.foot(foot, at(0.82, -3.7, -0.65), [0.5, 0.25, 1.25], C.yellow);
    f.blade(foot, at(0.6, -3.1, -0.8), at(0.55, -3.3, 0.2), [0.25, 0.25], C.white, 'SICKLE');
  });
  return f.a;
}

/** NAGA: a chest at one end of a tail, and nothing to stand on but that. */
export function presetNaga() {
  const f = new Frame('NAGA', 0.8);
  const T = TEMPER.soldier;
  const pelvis = f.hull([1, 1, 1], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.blade(pelvis, [0, 0.4, 0.5], [0, -1.35, 0.95], [0.75, 0.25], C.teal, 'TASSET');
  f.plate(pelvis, 3, EQUIP.FLOAT, 0.7);

  // Down, back along the floor, and up again at the end. Every link swings a
  // little after the one in front of it, which is all that slithering is.
  const curl = [
    [0, -0.35, -0.1], [0, -1.5, -0.35], [0, -2.35, -1.2], [0, -2.6, -2.45], [0, -2.55, -3.7], [0, -2.1, -4.8], [0, -1.3, -5.6],
  ];
  let on = pelvis;
  for (let i = 0; i < curl.length - 1; i++) {
    on = f.vane(on, curl[i], curl[i + 1], 0.2 - i * 0.02, {
      axis: 's', amp: i ? 9 + i * 1.5 : 4, freq: 0.55, phase: -i * 0.15, source: 'time',
    }, 45);
    const w = Math.max(0.25, 1 - i * 0.15);
    f.span(on, curl[i], curl[i + 1], [w, w], SHAPE.HEX, C.dark, 'COIL');
    const [a, b] = [curl[i], curl[i + 1]];
    const back = [0, (b[2] - a[2]) * -0.35, (b[1] - a[1]) * 0.35];
    f.blade(on, [0, a[1] + back[1] + 0.1, a[2] + back[2] + 0.15], [0, b[1] + back[1] * 1.3, b[2] + back[2] * 1.3 - 0.35], [w, 0.25], C.teal, 'SCALE', back);
  }
  const rattle = f.blade(on, [0, -2.0, -4.9], [0, -0.1, -6.5], [0.25, 0.5], C.white, 'RATTLE');
  f.plate(rattle, 5, EQUIP.SHOT, 0.4);

  const spine = f.waist(f.core, [0, 0.62, 0], 0.2);
  f.block(spine, [0, 0.95, 0], [0.75, 0.75, 0.5], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 1.65, 0], [1.5, 1, 1.25], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [0, 2.25, 0.2], [0, 0.95, 0.7], [1.25, 0.75], C.teal, 'PROW');
  f.block(chest, [0, 1.75, 0.85], [0.25, 0.5, 0.25], SHAPE.OCTA, C.glow, 'HEART', [-18, 0, 0]);
  const pack = f.block(chest, [0, 1.75, -0.7], [0.75, 0.75, 0.5], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 0.8);
  f.plate(pack, 2, EQUIP.MISSILE, 0.5);

  const neck = f.neck(chest, [0, 2.25, 0.05]);
  const skull = f.block(neck, [0, 2.58, 0.15], [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(skull, [0, 2.62, 0.32], [0.5, 0.5, 1.25], SHAPE.OCTA, C.teal, 'MASK', [16, 0, 0]);
  f.block(skull, [0, 2.55, 0.45], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  // The hood comes up when it has picked somebody.
  both((s, at) => {
    const hood = f.vane(skull, at(0.2, 2.5, -0.05), at(0.95, 2.75, -0.3), 0.08, {
      axis: 'y', amp: 0, freq: 0, offset: 40, source: 'aim', offsetGain: 0,
    }, 60);
    f.blade(hood, at(0.1, 2.35, 0.0), at(1.05, 3.3, -0.4), [0.25, 0.75], C.white, 'HOOD');
    f.blade(hood, at(0.1, 2.6, -0.05), at(1.0, 1.75, -0.3), [0.25, 0.5], C.teal, 'HOOD');

    const ball = f.block(chest, at(0.88, 1.85, 0), [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(0.75, 2.65, -0.05), at(1.5, 1.1, 0.05), [0.5, 0.75], C.teal, 'PAULDRON');
    const [upper, fore] = f.arm(ball, [at(0.92, 1.75, 0), at(1.1, 0.7, -0.1), at(1.14, -0.45, 0.1)], [0.14, 0.12], T);
    f.span(upper, at(0.93, 1.6, 0), at(1.08, 0.65, -0.1), [0.25, 0.5], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.blade(fore, at(1.1, 1.1, -0.2), at(1.15, -0.55, 0.12), [0.5, 0.5], C.teal, 'VAMBRACE');
    if (s > 0) {
      const edge = f.blade(fore, at(1.14, 0.2, 0.2), at(1.2, -2.6, 0.5), [0.25, 0.5], C.white, 'KRIS');
      f.plate(edge, 4, EQUIP.BLADE, 0.5);
    } else {
      const gun = f.span(fore, at(1.14, 0.1, 0.25), at(1.18, -1.35, 0.35), [0.25, 0.5], SHAPE.HEX, C.dark, 'GUN');
      f.plate(gun, 2, EQUIP.BEAM, 0.5);
    }
  });
  return f.a;
}

/** CRANE: four joints to a leg, and most of it is leg. */
export function presetCrane() {
  const f = new Frame('CRANE', 1);
  const T = TEMPER.scout;
  const body = f.hull([1.5, 1.25, 2], SHAPE.BEVEL, C.dark, 'BODY');
  f.blade(body, [0, 0.45, 1.3], [0, 0.65, -2.3], [1.25, 0.25], C.white, 'BACK', [0, 1, 0]);
  f.blade(body, [0, 0.1, 1.5], [0, -0.8, -0.7], [1, 0.25], C.white, 'BREAST', [0, 1, 0]);
  f.plate(body, 5, EQUIP.BOOST, 0.7);
  f.plate(body, 3, EQUIP.TANK, 0.6);

  const [low, high] = f.limb(body, BONE.FACE, [[0, 0.35, 0.85], [0, 1.5, 1.25], [0, 2.0, 2.1]], [0.13, 0.11]);
  f.blade(low, [0, 0.2, 0.7], [0, 1.75, 1.35], [0.25, 0.5], C.white, 'NECK');
  const head = f.block(high, [0, 1.75, 1.7], [0.5, 0.5, 0.75], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(high, [0, 1.98, 1.65], [0.5, 0.25, 0.75], SHAPE.OCTA, C.red, 'CROWN');
  f.block(high, [0, 1.8, 1.98], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  const beak = f.blade(high, [0, 1.75, 1.8], [0, 1.6, 4.4], [0.25, 0.25], C.steel, 'BEAK');
  f.plate(beak, 2, EQUIP.SNIPER, 0.35);
  f.plate(head, 3, EQUIP.SPREAD, 0.4);

  both((s, at) => {
    // Folded along its sides, and it opens them when it goes.
    const root = f.block(body, at(0.65, 0.25, 0.3), [0.5, 0.5, 0.75], SHAPE.SPHERE, C.dark, 'WING ROOT');
    const wing = f.vane(root, at(0.75, 0.3, 0.3), at(1.35, 0.5, -0.6), 0.12, {
      axis: 'z', amp: 4, freq: 0.6, offsetGain: 6, source: 'boost',
    }, 70);
    f.blade(wing, at(0.6, 0.45, 0.9), at(1.7, 0.5, -2.2), [0.25, 1], C.white, 'WING', at(0.6, 1, 0));
    const tip = f.vane(wing, at(1.35, 0.5, -0.9), at(1.8, 0.6, -2.1), 0.1, {
      axis: 'z', amp: 5, freq: 0.6, phase: -0.15, offsetGain: 4, source: 'boost',
    }, 70);
    const pinion = f.blade(tip, at(1.2, 0.5, -0.6), at(2.0, 0.3, -3.6), [0.25, 0.75], C.black, 'PINION', at(0.6, 1, 0));
    f.plate(pinion, 5, EQUIP.SHOT, 0.35);

    const hip = f.block(body, at(0.45, -0.35, -0.2), [0.5, 0.5, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shank, stilt, toe] = f.leg(hip, [
      at(0.55, -0.4, -0.2), at(0.68, -1.6, 0.55), at(0.72, -3.6, -0.65), at(0.72, -5.5, 0.1), at(0.72, -6.1, 0.1),
    ], [0.18, 0.15, 0.12, 0.1], T);
    f.blade(thigh, at(0.55, 0.1, -0.5), at(0.7, -1.85, 0.7), [0.25, 0.75], C.white, 'THIGH');
    f.blade(shank, at(0.68, -1.3, 0.75), at(0.72, -3.85, -0.8), [0.25, 0.5], C.dark, 'SHANK');
    f.blade(stilt, at(0.72, -3.2, -0.85), at(0.72, -5.75, 0.15), [0.25, 0.25], C.red, 'STILT');
    f.foot(toe, at(0.72, -6.05, 0.35), [0.5, 0.25, 1.25], C.dark);
    f.blade(toe, at(0.72, -5.85, 0.1), at(0.72, -5.95, -0.75), [0.25, 0.25], C.dark, 'SPUR');
  });
  return f.a;
}

/** BIAS: one arm it was built around, and one to keep the balance with. */
export function presetBias() {
  const f = new Frame('BIAS');
  const T = TEMPER.soldier;
  const pelvis = f.hull([1.25, 1.25, 1.25], SHAPE.BEVEL, C.dark, 'PELVIS');
  f.blade(pelvis, [0, 0.4, 0.6], [0, -1.4, 0.85], [0.75, 0.25], C.orange, 'TASSET');
  const spine = f.waist(f.core, [0, 0.8, 0], 0.26);
  f.block(spine, [0, 1.1, 0], [1, 0.75, 0.75], SHAPE.HEX, C.dark, 'BELLY');
  const chest = f.block(spine, [0, 1.85, 0], [1.75, 1.25, 1.5], SHAPE.BEVEL, C.dark, 'CHEST');
  f.blade(chest, [-0.15, 2.5, 0.3], [0.05, 1.05, 0.85], [1.25, 0.5], C.white, 'PROW');
  f.block(chest, [0.45, 1.95, 0.8], [0.5, 0.25, 0.25], SHAPE.OCTA, C.glow, 'VENT', [-15, 0, 0]);
  const pack = f.block(chest, [0, 1.9, -0.9], [1, 1, 0.75], SHAPE.BEVEL, C.dark, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 0.9);
  f.plate(pack, 2, EQUIP.MISSILE, 0.6);

  const neck = f.neck(chest, [-0.15, 2.55, 0.1]);
  const skull = f.block(neck, [-0.15, 2.85, 0.15], [0.5, 0.5, 0.5], SHAPE.BEVEL, C.dark, 'HEAD');
  f.block(skull, [-0.15, 2.92, 0.28], [0.5, 0.5, 1], SHAPE.OCTA, C.white, 'MASK', [14, 0, 0]);
  f.block(skull, [-0.05, 2.85, 0.45], [0.25, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYE');
  f.blade(skull, [-0.3, 2.95, 0.3], [-0.75, 3.9, -0.5], [0.25, 0.25], C.orange, 'HORN');

  // The drill. A turning plate on the block turns the block, so the point
  // goes round and the arm that is holding it does not.
  const big = f.block(chest, [1.35, 2.2, 0], [1.25, 1.25, 1.25], SHAPE.SPHERE, C.dark, 'SHOULDER');
  f.blade(big, [0.9, 3.5, -0.1], [2.65, 1.4, 0.1], [1, 2], C.orange, 'PAULDRON');
  f.blade(big, [1.1, 3.1, 0.6], [2.3, 2.1, -1.6], [0.5, 0.75], C.white, 'EDGE');
  const [upper, fore] = f.arm(big, [[1.6, 1.95, 0], [1.95, 0.6, -0.15], [2.05, -1.0, 0.2]], [0.27, 0.25], T);
  f.span(upper, [1.62, 1.8, 0], [1.92, 0.65, -0.12], [0.75, 0.75], SHAPE.HEX, C.dark, 'UPPER ARM');
  const cuff = f.span(fore, [1.95, 0.75, -0.15], [2.05, -0.95, 0.2], [1, 1.25], SHAPE.HEX, C.orange, 'CUFF');
  f.blade(fore, [2.35, 1.2, -0.5], [2.5, -1.1, 0.15], [0.25, 1], C.white, 'GUARD');
  const drill = f.span(cuff, [2.05, -0.85, 0.18], [2.2, -3.1, 0.62], [1, 1], SHAPE.CONE, C.steel, 'DRILL');
  f.plate(drill, 3, EQUIP.ROLLING, 0.5, { spin: { dir: 1, rpm: 240 } });
  f.plate(cuff, 4, EQUIP.BLADE, 0.6);

  // And the one that is not.
  const ball = f.block(chest, [-1.1, 2.1, 0], [0.5, 0.5, 0.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
  const [arm, hand] = f.arm(ball, [[-1.15, 2.0, 0], [-1.3, 0.95, -0.05], [-1.35, -0.1, 0.15]], [0.13, 0.11], T);
  f.span(arm, [-1.16, 1.9, 0], [-1.28, 0.95, -0.05], [0.25, 0.25], SHAPE.HEX, C.dark, 'UPPER ARM');
  f.span(hand, [-1.3, 0.9, -0.05], [-1.35, -0.1, 0.15], [0.5, 0.5], SHAPE.HEX, C.white, 'FOREARM');
  const slab = f.blade(hand, [-1.65, 1.9, 0.1], [-1.75, -1.5, 0.35], [0.25, 1.5], C.white, 'SLAB');
  f.plate(slab, 4, EQUIP.SHIELD, 0.5);
  const gun = f.span(hand, [-1.3, 0.1, 0.3], [-1.35, -1.1, 0.5], [0.25, 0.25], SHAPE.HEX, C.dark, 'GUN');
  f.plate(gun, 2, EQUIP.SHOT, 0.4);

  both((s, at) => {
    const hip = f.block(pelvis, at(0.6, -0.4, 0), [0.5, 0.75, 0.75], SHAPE.SPHERE, C.dark, 'HIP');
    f.blade(hip, at(0.8, 0.35, -0.05), at(1.2, -1.4, -0.1), [0.25, 0.75], s > 0 ? C.orange : C.white, 'SKIRT');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(0.64, -0.5, 0), at(0.8, -1.95, 0.2), at(0.86, -3.55, -0.1), at(0.86, -4.2, -0.1)], [0.25, 0.23, 0.17], T,
    );
    f.span(thigh, at(0.65, -0.6, 0.02), at(0.79, -1.85, 0.18), [0.5, 0.75], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, at(0.81, -1.35, 0.6), at(0.85, -3.75, -0.05), [0.75, 0.75], C.white, 'GREAVE');
    f.foot(ankle, at(0.86, -4.05, 0.2), [0.5, 0.5, 1.25], C.dark);
  });
  return f.a;
}

/** ASURA: two arms to cut with and two to shoot with. */
export function presetAsura() {
  const f = new Frame('ASURA', 1.3);
  const T = TEMPER.soldier;
  const pelvis = f.hull([1.75, 1.75, 1.75], SHAPE.BEVEL, C.black, 'PELVIS');
  f.blade(pelvis, [0, 0.7, 0.9], [0, -2.2, 1.3], [1, 0.5], C.red, 'TASSET');
  f.blade(pelvis, [0, 0.6, -0.8], [0, -2.0, -1.5], [1, 0.25], C.red, 'TAIL');
  const spine = f.waist(f.core, [0, 1.1, 0], 0.35);
  f.block(spine, [0, 1.6, 0], [1.25, 1, 1], SHAPE.HEX, C.black, 'BELLY');
  const chest = f.block(spine, [0, 2.95, 0], [2.25, 2, 1.75], SHAPE.BEVEL, C.black, 'CHEST');
  f.blade(chest, [0, 4.0, 0.4], [0, 1.6, 1.1], [1.5, 0.75], C.red, 'PROW');
  f.block(chest, [0, 3.1, 1.25], [0.5, 0.75, 0.25], SHAPE.OCTA, C.glow, 'HEART', [-16, 0, 0]);
  const pack = f.block(chest, [0, 3.1, -1.1], [1.25, 1.5, 0.75], SHAPE.BEVEL, C.black, 'PACK');
  f.plate(pack, 5, EQUIP.BOOST, 1.1);
  f.plate(pack, 2, EQUIP.MISSILE, 0.8);
  both((s, at) => f.blade(pack, at(0.4, 3.0, -1.2), at(1.5, 5.7, -2.6), [0.25, 0.75], C.yellow, 'HALO'));

  const neck = f.neck(chest, [0, 4.05, 0.1], 0.18);
  const skull = f.block(neck, [0, 4.55, 0.15], [0.75, 0.75, 0.75], SHAPE.BEVEL, C.black, 'HEAD');
  f.block(skull, [0, 4.65, 0.35], [0.75, 0.75, 1.25], SHAPE.OCTA, C.red, 'MASK', [14, 0, 0]);
  f.block(skull, [0, 4.55, 0.6], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(skull, at(0.15, 4.7, 0.5), at(0.9, 5.9, -0.2), [0.25, 0.25], C.yellow, 'HORN'));

  both((s, at) => {
    // The upper pair hangs outside the lower one, so that neither is ever
    // where the other wants to go.
    const high = f.block(chest, at(1.5, 3.65, 0), [1, 1, 1], SHAPE.SPHERE, C.black, 'SHOULDER');
    f.blade(high, at(1.2, 4.9, -0.1), at(2.7, 2.7, 0.05), [0.75, 1.5], C.red, 'PAULDRON');
    const [u1, f1] = f.arm(high, [at(1.7, 3.5, 0), at(2.45, 2.2, -0.25), at(2.7, 0.7, 0.1)], [0.22, 0.2], T);
    f.span(u1, at(1.75, 3.4, 0), at(2.4, 2.2, -0.25), [0.5, 0.5], SHAPE.HEX, C.black, 'UPPER ARM');
    f.blade(f1, at(2.4, 2.8, -0.5), at(2.72, 0.5, 0.12), [0.75, 0.75], C.red, 'VAMBRACE');
    const edge = f.blade(f1, at(2.7, 1.2, 0.2), at(2.85, -2.7, 0.6), [0.25, 0.75], C.yellow, 'TALWAR');
    f.plate(edge, 4, EQUIP.BLADE, 0.6);

    const low = f.block(chest, at(1.3, 2.4, 0.15), [0.75, 0.75, 0.75], SHAPE.SPHERE, C.black, 'SHOULDER');
    const [u2, f2] = f.arm(low, [at(1.4, 2.3, 0.15), at(1.65, 1.15, 0.0), at(1.6, -0.15, 0.4)], [0.18, 0.16], T);
    f.span(u2, at(1.42, 2.2, 0.15), at(1.63, 1.1, 0), [0.5, 0.5], SHAPE.HEX, C.black, 'UPPER ARM');
    f.span(f2, at(1.65, 1.1, 0), at(1.6, -0.1, 0.4), [0.5, 0.75], SHAPE.HEX, C.red, 'FOREARM');
    const gun = f.span(f2, at(1.6, 0.2, 0.6), at(1.58, -1.7, 0.9), [0.5, 0.5], SHAPE.HEX, C.steel, 'GUN');
    f.plate(gun, 2, s > 0 ? EQUIP.GATLING : EQUIP.MAGNUM, 0.6);
  });

  both((s, at) => {
    const hip = f.block(pelvis, at(0.85, -0.6, 0), [0.75, 1, 1], SHAPE.SPHERE, C.black, 'HIP');
    f.blade(hip, at(1.1, 0.5, 0), at(1.75, -2.2, -0.1), [0.25, 1.25], C.red, 'SKIRT');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(0.92, -0.75, 0), at(1.15, -3.0, 0.3), at(1.22, -5.5, -0.15), at(1.22, -6.5, -0.15)], [0.34, 0.3, 0.24], T,
    );
    f.span(thigh, at(0.94, -0.9, 0.02), at(1.13, -2.85, 0.28), [0.75, 1], SHAPE.HEX, C.black, 'THIGH');
    f.blade(shin, at(1.16, -2.0, 0.85), at(1.22, -5.8, -0.1), [1, 1], C.red, 'GREAVE');
    f.blade(shin, at(1.16, -2.2, 1.05), at(1.2, -3.9, 0.7), [0.5, 0.25], C.yellow, 'KNEE');
    f.foot(ankle, at(1.22, -6.3, 0.35), [0.75, 0.5, 2], C.black);
  });
  return f.a;
}

/** BRUTE: it walks on its fists. */
export function presetBrute() {
  const f = new Frame('BRUTE', 1.4);
  const T = TEMPER.heavy;
  f.beast();
  const body = f.hull([2, 1.75, 2], SHAPE.BEVEL, C.dark, 'BELLY');
  const chest = f.block(body, [0, 1.15, 1.35], [3, 2.25, 2], SHAPE.BEVEL, C.dark, 'CHEST', [-24, 0, 0]);
  f.blade(chest, [0, 2.6, 1.5], [0, -0.3, 2.3], [2.5, 0.75], C.brown, 'BREASTPLATE');
  f.block(chest, [0, 1.15, 2.5], [0.75, 0.5, 0.25], SHAPE.OCTA, C.glow, 'FURNACE');
  f.blade(body, [0, 2.5, 1.6], [0, 0.7, -2.2], [2, 0.5], C.brown, 'BACK', [0, 1, 0.4]);
  f.plate(chest, 5, EQUIP.BOOST, 1.2);
  f.plate(body, 3, EQUIP.TANK, 0.8);
  both((s, at) => {
    const stack = f.span(chest, at(0.8, 1.7, 0.4), at(1.1, 3.4, -0.7), [0.75, 0.75], SHAPE.HEX, C.steel, 'STACK');
    f.plate(stack, 2, s > 0 ? EQUIP.MISSILE : EQUIP.GRENADE, 0.7);
  });

  const neck = f.limb(chest, BONE.FACE, [[0, 2.05, 2.0], [0, 2.2, 3.0]], [0.25])[0];
  const head = f.block(neck, [0, 2.1, 2.75], [1, 1, 1], SHAPE.BEVEL, C.dark, 'HEAD');
  f.blade(neck, [0, 2.45, 3.9], [0, 3.0, 1.9], [1.25, 0.5], C.brown, 'BROW', [0, 1, 0]);
  f.block(neck, [0, 2.2, 3.25], [0.75, 0.25, 0.25], SHAPE.OCTA, C.glow, 'EYES');
  both((s, at) => f.blade(neck, at(0.4, 1.75, 2.8), at(0.35, 1.9, 4.0), [0.25, 0.5], C.white, 'TUSK'));
  f.plate(head, 3, EQUIP.SPREAD, 0.6);

  both((s, at) => {
    // Legs, as far as anything that moves it is concerned: they hold it up.
    // They are twice as long as the ones behind.
    const ball = f.block(chest, at(1.85, 1.65, 1.5), [1.5, 1.5, 1.5], SHAPE.SPHERE, C.dark, 'SHOULDER');
    f.blade(ball, at(1.3, 3.1, 1.4), at(3.4, 0.9, 1.6), [1.25, 2.25], C.brown, 'PAULDRON');
    const [upper, fore, fist] = f.leg(
      ball, [at(2.1, 1.4, 1.5), at(2.75, -0.7, 1.0), at(2.8, -3.0, 1.8), at(2.8, -4.0, 1.8)], [0.4, 0.38, 0.3], T,
    );
    f.span(upper, at(2.15, 1.2, 1.45), at(2.72, -0.6, 1.02), [1, 1], SHAPE.HEX, C.dark, 'UPPER ARM');
    f.block(fore, at(2.78, -1.85, 1.4), [1.5, 2.25, 1.5], SHAPE.BEVEL, C.brown, 'FOREARM', [-19, 0, 0]);
    const guard = f.blade(fore, at(3.4, 0.4, 0.7), at(3.5, -3.1, 1.9), [0.5, 1.5], C.white, 'GUARD');
    f.plate(guard, 4, s > 0 ? EQUIP.GATLING : EQUIP.BLADE, 0.7);
    f.block(fist, at(2.8, -3.6, 1.9), [1.5, 1, 1.5], SHAPE.BEVEL, C.dark, 'FIST');

    const hip = f.block(body, at(1.0, -0.4, -0.7), [1, 1.25, 1.25], SHAPE.SPHERE, C.dark, 'HIP');
    const [thigh, shin, ankle] = f.leg(
      hip, [at(1.15, -0.5, -0.7), at(1.5, -1.75, -0.1), at(1.55, -3.2, -0.75), at(1.55, -4.0, -0.75)], [0.34, 0.32, 0.26], T,
    );
    f.span(thigh, at(1.17, -0.5, -0.68), at(1.48, -1.7, -0.12), [1, 1.25], SHAPE.HEX, C.dark, 'THIGH');
    f.blade(shin, at(1.5, -1.2, 0.3), at(1.55, -3.5, -0.75), [1, 1], C.brown, 'GREAVE');
    f.foot(ankle, at(1.55, -4.1, -0.45), [1, 0.5, 1.75], C.dark);
  });
  return f.a;
}

/** KRAKEN: six arms of four links, hung in a ring round an eye. */
export function presetKraken() {
  const f = new Frame('KRAKEN', 2.6);
  const T = TEMPER.crawler;
  const bell = f.hull([4, 3.5, 4], SHAPE.BEVEL, C.dark, 'BELL');
  const dome = f.block(bell, [0, 3.3, -0.5], [3.75, 4, 3.75], SHAPE.CONE, C.dark, 'MANTLE', [-14, 0, 0]);
  f.blade(dome, [0, 1.3, 2.2], [0, 4.9, 0.2], [2.5, 0.75], C.indigo, 'HOOD');
  f.blade(dome, [0, 3.0, -1.0], [0, 6.6, -2.6], [0.75, 1.75], C.indigo, 'CREST');
  both((s, at) => {
    f.blade(dome, at(1.7, 1.2, 0.5), at(2.3, 4.6, -1.9), [0.5, 2], C.indigo, 'FIN');
    f.blade(bell, at(1.7, 1.2, 1.4), at(0.7, -2.0, 2.4), [0.75, 0.75], C.pink, 'CHEEK');
  });
  const eye = f.block(bell, [0, 0.1, 2.1], [1.75, 0.5, 1.75], SHAPE.HEX, C.glow, 'EYE', [90, 0, 0]);
  f.plate(eye, 2, EQUIP.LASER, 1.2);
  f.plate(dome, 2, EQUIP.MISSILE, 1.4);
  f.plate(dome, 5, EQUIP.BOOST, 1.5);
  f.plate(bell, 3, EQUIP.FLOAT, 1.5);

  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    const out = (r, y) => [x * r, y, z * r];
    const places = [out(1.9, -1.3), out(3.4, -2.9), out(4.2, -5.0), out(4.4, -7.2), out(5.0, -9.0)];
    const root = f.block(bell, out(1.7, -1.1), [1.5, 1.5, 1.5], SHAPE.SPHERE, C.dark, 'ROOT');
    const arm = f.arm(root, places, [0.45, 0.4, 0.34, 0.28], T);
    arm.forEach((bone, k) => {
      const w = [1.25, 1, 0.75, 0.5][k];
      if (k < 3) f.span(bone, places[k], places[k + 1], [w, w], SHAPE.HEX, k % 2 ? C.indigo : C.dark, 'ARM');
      else {
        const tip = f.blade(bone, out(4.3, -6.6), out(5.3, -10.2), [0.5, 1], C.pink, 'BARB', [x, 0, z]);
        const what = [EQUIP.BEAM, EQUIP.BLADE, EQUIP.SPREAD, EQUIP.SPREAD, EQUIP.BLADE, EQUIP.BEAM][i];
        f.plate(tip, 2, what, 0.8);
      }
    });
  }
  return f.a;
}
