import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import { TEMPER } from '../Temper.js';
import {
  ON, part, round, sways, turns, wheel,
} from './Kit.js';

// Whole legs, hung off the +X side; feet, which go on the end of one and reach
// down from the ankle; and the wheels and tracks that do without either.

const { scout, soldier, heavy, siege, crawler } = TEMPER;
const mid = (a, b, u, off = [0, 0, 0]) => a.map((v, i) => v + (b[i] - v) * u + off[i]);

/** A hip, a knee, an ankle and the floor. */
function leg(f, { hip = [0.3, -0.15, 0], knee = [0.42, -1.55, 0.3], ankle = [0.42, -3, -0.15], temper = soldier, radii = [0.17, 0.15, 0.12], ball = 0.75, color = C.dark } = {}) {
  const p = f.root([ball, ball, ball], S.SPHERE, color, 'HIP');
  const floor = [ankle[0], ankle[1] - 0.5, ankle[2]];
  const [thigh, shin, foot] = f.leg(p, [hip, knee, ankle, floor], radii, temper);
  return { p, thigh, shin, foot, hip, knee, ankle, floor };
}

const wheelBase = (f, y = 0.5) => f.root([0.25, y, 0.5], S.BEVEL, C.dark, 'AXLE');
/** It goes round by as much as the ground goes past. */
const rolls = () => turns(1, 'roll');

export const LEGS = [
  part('leg-basic', '標準の脚', '膝当てとかかとのある、二足向きの脚', ON.SIDE, (f) => {
    const { thigh, shin, foot, hip, knee, ankle, floor } = leg(f);
    f.span(thigh, hip, knee, [0.25, 0.5], S.CAPSULE, C.dark, 'THIGH');
    f.blade(thigh, mid(hip, knee, -0.15, [0.08, 0, 0.1]), mid(hip, knee, 1.05, [0.05, 0, 0.12]), [0.5, 0.75], C.white, 'CUISSE');
    f.span(shin, knee, ankle, [0.25, 0.5], S.CAPSULE, C.dark, 'SHIN');
    f.blade(shin, mid(knee, ankle, -0.28, [0, 0, 0.22]), mid(knee, ankle, 1.08, [0, 0, 0.08]), [0.75, 0.75], C.white, 'GREAVE');
    f.blade(shin, mid(knee, ankle, -0.35, [0, 0, 0.42]), mid(knee, ankle, 0.35, [0, 0, 0.45]), [0.25, 0.25], C.orange, 'KNEE');
    f.blade(shin, mid(knee, ankle, 0.1, [0, 0, -0.2]), mid(knee, ankle, 0.85, [0, 0, -0.45]), [0.25, 0.5], C.dark, 'CALF');
    f.foot(foot, mid(floor, floor, 0, [0, -0.1, 0.25]), [0.5, 0.5, 1.25], C.white);
  }),
  part('leg-bird', '鳥の脚', '逆関節。後ろへ折れて、三本の指で立つ', ON.SIDE, (f) => {
    const { thigh, shin, foot, hip, knee, ankle, floor } = leg(f, { knee: [0.4, -1.25, -0.75], ankle: [0.42, -2.9, 0.15], temper: scout, radii: [0.15, 0.13, 0.1] });
    f.blade(thigh, mid(hip, knee, -0.15), mid(hip, knee, 1.15), [0.5, 0.75], C.white, 'THIGH');
    f.span(shin, knee, ankle, [0.25, 0.25], S.CAPSULE, C.dark, 'SHANK');
    f.blade(shin, mid(knee, ankle, -0.35), mid(knee, ankle, 0.5), [0.25, 0.5], C.orange, 'HOCK');
    for (const x of [-0.3, 0, 0.3]) f.blade(foot, mid(floor, floor, 0, [x * 0.2, 0.25, -0.1]), mid(floor, floor, 0, [x * 1.5, -0.02, 0.95 - Math.abs(x)]), [0.25, 0.25], C.white, 'TOE');
    f.blade(foot, mid(floor, floor, 0, [0, 0.2, 0]), mid(floor, floor, 0, [0, 0, -0.55]), [0.25, 0.25], C.white, 'SPUR');
  }),
  part('leg-heel', 'ピンヒール', 'ひざ下が長く、針のようなかかとで立つ', ON.SIDE, (f) => {
    const { thigh, shin, foot, hip, knee, ankle, floor } = leg(f, { knee: [0.4, -1.35, 0.2], ankle: [0.4, -3.05, -0.15], temper: scout, radii: [0.13, 0.11, 0.09], ball: 0.5 });
    f.blade(thigh, mid(hip, knee, -0.1), mid(hip, knee, 1.1), [0.5, 0.5], C.white, 'THIGH');
    f.blade(shin, mid(knee, ankle, -0.2, [0, 0, 0.05]), mid(knee, ankle, 1.05), [0.5, 0.75], C.white, 'BOOT');
    f.blade(shin, mid(knee, ankle, -0.35, [0, 0, 0.2]), mid(knee, ankle, 0.25, [0, 0, 0.25]), [0.25, 0.25], C.orange, 'KNEE');
    f.blade(foot, mid(floor, floor, 0, [0, 0.5, -0.1]), mid(floor, floor, 0, [0, 0, 0.75]), [0.25, 0.5], C.white, 'INSTEP');
    f.span(foot, mid(floor, floor, 0, [0, 0.45, -0.15]), mid(floor, floor, 0, [0, 0, -0.35]), [0.25, 0.25], S.CONE, C.orange, 'HEEL');
  }),
  part('leg-pillar', '象の脚', '太い柱のような脚。重い機体を支える', ON.SIDE, (f) => {
    const { p, thigh, shin, foot, hip, knee, ankle, floor } = leg(f, { hip: [0.5, -0.2, 0], knee: [0.6, -1.4, 0.2], ankle: [0.6, -2.6, 0], temper: siege, radii: [0.28, 0.26, 0.24], ball: 1 });
    f.block(p, [0.55, 0.15, 0], [1.25, 0.75, 1.25], S.DOME, C.white, 'CAP');
    f.span(thigh, hip, knee, [1, 1], S.CYLINDER, C.dark, 'THIGH');
    f.span(shin, mid(knee, ankle, -0.1), mid(knee, ankle, 1), [1.25, 1.25], S.FRUSTUM, C.white, 'SHIN');
    f.block(shin, mid(knee, ankle, 0, [0, 0, 0.5]), [0.75, 0.75, 0.25], S.BEVEL, C.orange, 'KNEE');
    f.block(foot, mid(floor, floor, 0, [0, 0.12, 0.1]), [1.5, 0.5, 1.75], S.BEVEL, C.dark, 'PAD');
    for (const x of [-0.45, 0, 0.45]) f.block(foot, mid(floor, floor, 0, [x, 0.12, 0.98]), [0.25, 0.5, 0.25], S.BEVEL, C.white, 'NAIL');
  }),
  part('leg-spider', '蜘蛛の脚', '高く持ち上がって外へ降りる。何本でも並べて', ON.SIDE, (f) => {
    const p = f.root([0.5, 0.5, 0.5], S.SPHERE, C.dark, 'COXA');
    const at = [[0.2, 0.1, 0], [1.2, 0.95, 0], [2, -1.7, 0]];
    const [femur, tibia] = f.leg(p, at, [0.12, 0.1], crawler);
    f.blade(femur, mid(at[0], at[1], -0.1), mid(at[0], at[1], 1.12), [0.25, 0.5], C.white, 'FEMUR');
    f.blade(tibia, mid(at[1], at[2], -0.12), mid(at[1], at[2], 1), [0.25, 0.5], C.white, 'TIBIA');
    f.block(tibia, at[1], [0.5, 0.5, 0.5], S.OCTA, C.orange, 'JOINT');
    f.span(tibia, mid(at[1], at[2], 0.8), mid(at[1], at[2], 1.12), [0.25, 0.25], S.CONE, C.dark, 'POINT');
  }),
  part('leg-spring', 'ばねの脚', 'すねが大きなコイル。跳ねて歩きそうな脚', ON.SIDE, (f) => {
    const { thigh, shin, foot, hip, knee, ankle, floor } = leg(f, { knee: [0.4, -1.1, 0.2], ankle: [0.4, -2.7, 0.05], temper: scout });
    f.span(thigh, hip, knee, [0.5, 0.5], S.CAPSULE, C.dark, 'THIGH');
    f.block(shin, knee, [0.75, 0.5, 0.75], S.HEX, C.white, 'CAP');
    for (let i = 0; i < 4; i++) f.span(shin, mid(knee, ankle, 0.15 + i * 0.2), mid(knee, ankle, 0.32 + i * 0.2), [0.75 - (i % 2) * 0.25, 0.75 - (i % 2) * 0.25], S.TORUS, i % 2 ? C.steel : C.orange, 'COIL');
    f.block(foot, mid(floor, floor, 0, [0, 0.2, 0.05]), [1, 0.5, 1], S.DOME, C.white, 'FOOT');
  }),
  part('leg-beast', '獣の脚', '跳びかかる前の、深く折れた後ろ脚', ON.SIDE, (f) => {
    const p = f.root([0.75, 1, 1], S.SPHERE, C.dark, 'HAUNCH');
    const at = [[0.3, -0.1, -0.1], [0.45, -1.1, 0.75], [0.48, -1.95, -0.65], [0.48, -2.95, -0.1], [0.48, -3.3, -0.1]];
    const [thigh, shank, hock, paw] = f.leg(p, at, [0.18, 0.15, 0.12, 0.1], scout);
    f.blade(thigh, mid(at[0], at[1], -0.3), mid(at[0], at[1], 1.15), [0.75, 1], C.white, 'THIGH');
    f.blade(shank, mid(at[1], at[2], -0.15), mid(at[1], at[2], 1.15), [0.5, 0.5], C.white, 'SHANK');
    f.blade(hock, mid(at[2], at[3], -0.2), mid(at[2], at[3], 1.1), [0.25, 0.5], C.orange, 'HOCK');
    f.block(paw, [0.48, -3.1, 0.15], [0.5, 0.25, 0.75], S.BEVEL, C.dark, 'PAW');
    for (const x of [-0.18, 0.02, 0.22]) f.blade(paw, [0.46 + x, -3, 0.4], [0.46 + x * 1.3, -3.25, 0.95], [0.25, 0.25], C.white, 'CLAW');
  }),
  part('leg-flare', '裾広がりの脚', '足もとへ大きく広がるラッパ形の裾', ON.SIDE, (f) => {
    const { thigh, shin, foot, hip, knee, ankle, floor } = leg(f, { knee: [0.42, -1.4, 0.2], ankle: [0.42, -2.9, -0.05] });
    f.blade(thigh, mid(hip, knee, -0.1), mid(hip, knee, 1.05), [0.5, 0.75], C.white, 'THIGH');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      f.blade(shin, mid(knee, ankle, -0.15, [x * 0.1, 0, z * 0.1]), mid(knee, ankle, 1.2, [x * 0.62, 0, z * 0.62]), [0.75, 0.25], i % 2 ? C.orange : C.white, 'FLARE', [x, 0, z]);
    }
    f.span(shin, knee, ankle, [0.5, 0.5], S.CYLINDER, C.dark, 'SHIN');
    f.block(foot, mid(floor, floor, 0, [0, 0.12, 0.15]), [0.5, 0.25, 1], S.BEVEL, C.dark, 'FOOT');
  }),
  part('leg-jet', '噴射脚', 'ふくらはぎに噴射口を二つ背負う', ON.SIDE, (f) => {
    const { thigh, shin, foot, hip, knee, ankle, floor } = leg(f, { temper: heavy });
    f.span(thigh, hip, knee, [0.75, 0.75], S.BEVEL, C.white, 'THIGH');
    f.span(shin, mid(knee, ankle, -0.05), mid(knee, ankle, 0.95), [0.75, 1], S.BEVEL, C.white, 'CALF');
    f.block(shin, mid(knee, ankle, 0, [0, 0, 0.5]), [0.5, 0.5, 0.25], S.BEVEL, C.orange, 'KNEE');
    for (const x of [-0.22, 0.22]) {
      f.span(shin, mid(knee, ankle, 0.1, [x, 0, -0.6]), mid(knee, ankle, 0.85, [x, 0, -0.65]), [0.5, 0.5], S.CYLINDER, C.dark, 'BOOSTER');
      f.block(shin, mid(knee, ankle, 0.92, [x, 0, -0.66]), [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'FLAME');
    }
    f.foot(foot, mid(floor, floor, 0, [0, -0.1, 0.25]), [0.75, 0.5, 1.5], C.dark);
  }),
  part('leg-dangle', '浮遊脚', '地面に着かない、刃のように垂れた脚。浮く機体に', ON.SIDE, (f) => {
    const p = f.root([0.5, 0.75, 0.75], S.SPHERE, C.dark, 'HIP');
    const at = [[0.25, -0.2, 0], [0.45, -1.3, 0.15], [0.35, -3.1, -0.55]];
    const [upper, lower] = f.chain(p, at, [0.12, 0.1], (i) => sways('x', 7 + i * 5, 0.5, 'speed', { phase: i * 0.7, amp2: 2, offsetGain: 0.5 }));
    f.blade(upper, mid(at[0], at[1], -0.2), mid(at[0], at[1], 1.2), [0.5, 0.75], C.white, 'THIGH');
    f.blade(lower, mid(at[1], at[2], -0.2), mid(at[1], at[2], 1), [0.5, 0.75], C.white, 'KEEL');
    f.blade(lower, mid(at[1], at[2], -0.05, [0.1, 0, 0.15]), mid(at[1], at[2], 0.6, [0.15, 0, 0.1]), [0.25, 0.25], C.glow, 'LINE');
    f.blade(lower, mid(at[1], at[2], 0, [0, 0, -0.1]), mid(at[1], at[2], 0.35, [0, 0, -0.8]), [0.25, 0.25], C.orange, 'FIN');
  }),

  // ---- feet
  part('foot-claw', '鉤爪の足', '地面をつかむ三本の爪とけづめ', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'ANKLE');
    f.block(p, [0, -0.25, 0], [0.75, 0.5, 0.75], S.SPHERE, C.dark, 'HEEL');
    for (const a of [-0.55, 0, 0.55]) {
      const [x, z] = [Math.sin(a), Math.cos(a)];
      f.span(p, [x * 0.15, -0.15, z * 0.15], [x * 0.85, -0.2, z * 0.85], [0.25, 0.25], S.BEVEL, C.white, 'TOE');
      f.blade(p, [x * 0.7, -0.05, z * 0.7], [x * 1.25, -0.5, z * 1.25], [0.25, 0.25], C.orange, 'CLAW');
    }
    f.blade(p, [0, -0.1, -0.2], [0, -0.5, -0.85], [0.25, 0.25], C.white, 'SPUR');
  }),
  part('foot-ski', 'スキー板', '反り返った長い板。すべる機体の足に', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.BEVEL, C.dark, 'BINDING');
    f.block(p, [0, -0.25, 0.1], [0.5, 0.5, 0.75], S.BEVEL, C.white, 'BOOT');
    f.block(p, [0, -0.52, 0.2], [0.5, 0.25, 3], S.BEVEL, C.orange, 'SKI');
    f.span(p, [0, -0.5, 1.65], [0, -0.2, 2.15], [0.5, 0.25], S.BEVEL, C.orange, 'TIP', [0, 1, 0]);
    f.block(p, [0, -0.42, -1], [0.25, 0.25, 0.5], S.BEVEL, C.dark, 'BRAKE');
  }),
  part('foot-hoof', 'ひづめ', '毛の房のかかった、割れたひづめ', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'FETLOCK');
    both((s, at) => f.span(p, at(0.16, -0.1, 0.02), at(0.22, -0.65, 0.15), [0.5, 0.75], S.FRUSTUM, C.dark, 'HOOF'));
    round(6, (at) => f.blade(p, at(0.2, 0.15), at(0.6, -0.4), [0.25, 0.25], C.white, 'FEATHER'));
  }),
  part('foot-skate', 'ブレードスケート', '一枚刃で立つ。すべって戦う機体に', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.BEVEL, C.dark, 'ANKLE');
    f.block(p, [0, -0.25, 0.1], [0.5, 0.5, 1], S.BEVEL, C.white, 'BOOT');
    for (const z of [-0.25, 0.45]) f.block(p, [0, -0.55, z], [0.25, 0.25, 0.25], S.BEVEL, C.dark, 'POST');
    f.blade(p, [0, -0.72, -0.75], [0, -0.68, 1.4], [0.25, 0.25], C.steel, 'BLADE');
    f.block(p, [0, 0, 0.55], [0.5, 0.25, 0.25], S.WEDGE, C.orange, 'TONGUE', [0, 180, 0]);
  }),
  part('foot-geta', '一本歯の下駄', '赤い鼻緒の、天狗の高下駄', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.75], S.BEVEL, C.dark, 'ANKLE');
    f.block(p, [0, -0.25, 0.15], [0.75, 0.25, 1.5], S.BEVEL, C.brown, 'DECK');
    f.block(p, [0, -0.62, 0.05], [0.75, 0.5, 0.25], S.BEVEL, C.brown, 'TOOTH');
    both((s, at) => f.span(p, at(0.02, 0.05, 0.6), at(0.34, -0.1, -0.1), [0.25, 0.25], S.CAPSULE, C.red, 'THONG'));
  }, { own: true }),
  part('foot-sucker', '吸盤', '壁にも貼りつきそうな丸い足', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'ANKLE');
    f.span(p, [0, 0, 0], [0, -0.45, 0], [0.5, 0.5], S.CAPSULE, C.white, 'NECK');
    f.block(p, [0, -0.5, 0], [1.25, 0.5, 1.25], S.DOME, C.orange, 'CUP');
    f.block(p, [0, -0.72, 0], [1.5, 0.25, 1.5], S.TORUS, C.dark, 'LIP');
    round(3, (at) => f.block(p, at(0.42, -0.3), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'VALVE'));
  }),

  // ---- and without a leg at all
  part('wheel-big', '大車輪', '進んだぶんだけ回るスポークの車輪', ON.SIDE, (f) => {
    const p = wheelBase(f);
    f.span(p, [0, 0, 0], [0.45, 0, 0], [0.5, 0.5], S.HEX, C.dark, 'HUB');
    const q = f.vane(p, [0.2, 0, 0], [1, 0, 0], 0.12, rolls());
    f.block(q, [0.45, 0, 0], [2.5, 0.5, 2.5], S.TORUS, C.black, 'TYRE', [0, 0, 90]);
    wheel(5, (at) => f.span(q, at(0.1, 0.45), at(1.05, 0.45), [0.25, 0.25], S.BEVEL, C.white, 'SPOKE'));
    f.block(q, [0.66, 0, 0], [0.5, 0.25, 0.5], S.HEX, C.orange, 'CAP', [0, 0, 90]);
  }),
  part('wheel-tracks', 'キャタピラ', '四つの車輪にベルトを巻いた、戦車の足まわり', ON.SIDE, (f) => {
    const p = f.root([0.25, 0.75, 1.5], S.BEVEL, C.dark, 'SPONSON');
    const base = f.block(p, [0.5, -0.45, 0], [0.75, 0.5, 2.5], S.BEVEL, C.dark, 'CHASSIS');
    f.block(base, [0.5, -0.02, 0], [0.75, 0.25, 3], S.BEVEL, C.black, 'TRACK');
    f.block(base, [0.5, -0.9, 0], [0.75, 0.25, 2.5], S.BEVEL, C.black, 'TRACK');
    both((s, at) => f.block(base, [0.5, -0.46, s * 1.4], [0.75, 0.75, 0.5], S.CAPSULE, C.black, 'BEND', [0, 0, 90]));
    f.block(p, [0.5, 0.22, 0], [1, 0.25, 2.75], S.BEVEL, C.white, 'FENDER');
    for (let i = 0; i < 4; i++) {
      const z = -1.05 + i * 0.7;
      const q = f.vane(base, [0.75, -0.48, z], [1.6, -0.48, z], 0.07, rolls());
      f.block(q, [0.92, -0.48, z], [0.75, 0.25, 0.75], S.CYLINDER, C.steel, 'WHEEL', [0, 0, 90]);
      f.block(q, [1.02, -0.32, z], [0.25, 0.25, 0.25], S.BEVEL, C.orange, 'BOLT');
    }
  }),
  part('wheel-ball', '玉の足', '大きな玉に乗って、転がって進む', ON.UNDER, (f) => {
    const p = f.root([1, 0.25, 1], S.HEX, C.dark, 'MOUNT');
    round(3, (at) => f.blade(p, at(0.35, 0.05), at(1.05, -0.85), [0.5, 0.25], C.white, 'CLAW'));
    const q = f.vane(p, [-0.3, -1, 0], [1, -1, 0], 0.1, rolls());
    f.block(q, [0, -1, 0], [1.75, 1.75, 1.75], S.SPHERE, C.dark, 'BALL');
    wheel(3, (at) => {
      const [x, y, z] = at(0.72);
      f.block(q, [x, y - 1, z], [1, 0.25, 0.5], S.CAPSULE, C.orange, 'STRIPE', [0, 0, 90]);
    });
  }),
  part('wheel-caster', '補助輪', '細い脚の先に小さな車輪。数を並べて使う', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.BEVEL, C.dark, 'MOUNT');
    f.span(p, [0, 0, 0], [0, -1.1, -0.35], [0.25, 0.5], S.BEVEL, C.white, 'STRUT');
    f.span(p, [0, -0.1, -0.4], [0, -0.95, -0.4], [0.25, 0.25], S.CYLINDER, C.orange, 'DAMPER');
    const q = f.vane(p, [-0.2, -1.2, -0.38], [1, -1.2, -0.38], 0.06, rolls());
    both((s, at) => f.block(q, [s * 0.24, -1.2, -0.38], [1, 0.25, 1], S.CYLINDER, C.black, 'WHEEL', [0, 0, 90]));
    both((s, at) => f.block(q, [s * 0.38, -1.05, -0.38], [0.25, 0.25, 0.25], S.BEVEL, C.steel, 'NUT'));
  }),
];
