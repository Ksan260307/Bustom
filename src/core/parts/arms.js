import { C } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import { TEMPER } from '../Temper.js';
import {
  EQUIP, ON, opens, part, sways, turns, wheel,
} from './Kit.js';

// Whole arms, hung off the +X side, and hands, which go on the end of one: a
// hand's root is the wrist and it reaches down from there.

const { scout, soldier, heavy } = TEMPER;

/** A shoulder, an elbow and a wrist, and the two joints between them. */
function arm(f, { elbow = [0.8, -1.05, -0.2], wrist = [0.82, -2, 0.35], temper = soldier, radii = [0.12, 0.1], ball = 0.75, color = C.dark } = {}) {
  const p = f.root([ball, ball, ball], S.SPHERE, color, 'SHOULDER');
  const from = [0.35, -0.05, 0];
  const [upper, fore] = f.arm(p, [from, elbow, wrist], radii, temper);
  return { p, upper, fore, from, elbow, wrist };
}
/** Somewhere between two places, `u` of the way, and a bit to one side. */
const mid = (a, b, u, off = [0, 0, 0]) => a.map((v, i) => v + (b[i] - v) * u + off[i]);

export const ARMS = [
  part('arm-basic', '標準の腕', 'ひじと拳のある、どこにでも合う腕', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f);
    f.span(upper, from, elbow, [0.5, 0.5], S.CAPSULE, C.dark, 'UPPER ARM');
    f.blade(upper, mid(from, elbow, 0, [0.12, 0.2, 0]), mid(from, elbow, 1, [0.12, 0, 0]), [0.25, 0.5], C.white, 'PLATE');
    f.span(fore, mid(elbow, wrist, 0.05), mid(elbow, wrist, 0.95), [0.5, 0.75], S.BEVEL, C.white, 'FOREARM');
    f.blade(fore, mid(elbow, wrist, -0.3, [0.2, 0, -0.1]), mid(elbow, wrist, 0.8, [0.22, 0, 0]), [0.25, 0.5], C.orange, 'FIN');
    f.block(fore, mid(elbow, wrist, 1.18), [0.5, 0.5, 0.5], S.BEVEL, C.dark, 'FIST');
  }),
  part('arm-slim', '細腕', '刃のように薄い前腕。軽く速い機体に', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f, { elbow: [0.75, -1.1, -0.3], wrist: [0.72, -2.2, 0.35], temper: scout, radii: [0.1, 0.08], ball: 0.5 });
    f.blade(upper, mid(from, elbow, -0.1), mid(from, elbow, 1.1), [0.25, 0.5], C.white, 'UPPER ARM');
    f.blade(fore, mid(elbow, wrist, -0.45), mid(elbow, wrist, 1.15), [0.25, 0.5], C.white, 'FOREARM');
    f.block(fore, elbow, [0.25, 0.25, 0.25], S.OCTA, C.glow, 'ELBOW');
    for (const z of [-0.12, 0.12]) f.blade(fore, mid(elbow, wrist, 1, [0, 0, z]), mid(elbow, wrist, 1.4, [0, 0, z]), [0.25, 0.25], C.dark, 'FINGER');
  }),
  part('arm-heavy', '剛腕', '前腕が胴ほどもある怪力の腕', ON.SIDE, (f) => {
    const { p, upper, fore, from, elbow, wrist } = arm(f, { elbow: [1.05, -0.95, -0.1], wrist: [1.05, -2.1, 0.4], temper: heavy, radii: [0.2, 0.18], ball: 1 });
    f.block(p, [0.35, 0.3, 0], [1.25, 0.75, 1.25], S.DOME, C.white, 'CAP');
    f.span(upper, from, elbow, [0.75, 0.75], S.HEX, C.dark, 'UPPER ARM');
    f.span(fore, mid(elbow, wrist, 0), mid(elbow, wrist, 1), [1.25, 1.25], S.BEVEL, C.white, 'FOREARM');
    f.span(fore, mid(elbow, wrist, 0.1), mid(elbow, wrist, 0.3), [1.5, 1.5], S.BEVEL, C.orange, 'CUFF');
    f.block(fore, mid(elbow, wrist, 1.3), [1, 0.75, 1], S.BEVEL, C.dark, 'FIST');
    for (const y of [0, 0.3]) f.block(fore, mid(elbow, wrist, 0.5 + y, [0.62, 0, 0]), [0.25, 0.25, 0.5], S.BEVEL, C.glow, 'VENT');
  }),
  part('arm-long', '長い腕', '地面に届く長さ。先は四本の鉤爪', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f, { elbow: [1.05, -1.7, -0.45], wrist: [0.95, -3.4, 0.4], temper: scout, radii: [0.12, 0.1] });
    f.span(upper, from, elbow, [0.25, 0.5], S.CAPSULE, C.dark, 'UPPER ARM');
    f.blade(upper, mid(from, elbow, 0.2, [0.1, 0, 0]), mid(from, elbow, 1.15, [0.1, 0, 0]), [0.25, 0.5], C.white, 'PLATE');
    f.blade(fore, mid(elbow, wrist, -0.2), mid(elbow, wrist, 1.05), [0.5, 0.5], C.white, 'FOREARM');
    for (const [x, z] of [[-0.2, 0.15], [0, 0.25], [0.2, 0.15], [0, -0.2]]) {
      f.blade(fore, mid(elbow, wrist, 0.95, [x * 0.6, 0, z * 0.6]), mid(elbow, wrist, 1.35, [x, 0, z * 1.6]), [0.25, 0.25], C.orange, 'CLAW');
    }
  }),
  part('arm-double', '二本腕', '一つの肩から、大小二本の腕', ON.SIDE, (f) => {
    const p = f.root([0.75, 1, 0.75], S.CAPSULE, C.dark, 'SHOULDER');
    for (const [y, k, c] of [[0.2, 1, C.white], [-0.3, 0.72, C.orange]]) {
      const from = [0.35, y, 0];
      const elbow = [0.55 + 0.55 * k, y - 0.55 * k, -0.25];
      const wrist = [0.55 + 0.4 * k, y - 1.2 * k, 0.85 * k];
      const [upper, fore] = f.arm(p, [from, elbow, wrist], [0.1, 0.09], soldier);
      f.span(upper, from, elbow, [0.25, 0.5], S.CAPSULE, C.dark, 'UPPER ARM');
      f.blade(fore, mid(elbow, wrist, -0.25), mid(elbow, wrist, 1.1), [0.5, 0.5], c, 'FOREARM');
      f.block(fore, mid(elbow, wrist, 1.15), [0.25, 0.25, 0.25], S.BEVEL, C.dark, 'FIST');
    }
  }),
  part('arm-tentacle', '触腕', '五つの節が波打つ、骨のない腕', ON.SIDE, (f) => {
    const p = f.root([0.75, 0.75, 0.75], S.SPHERE, C.dark, 'SHOULDER');
    const at = [[0.3, 0, 0], [0.75, -0.35, 0], [1, -0.9, 0.05], [0.95, -1.5, 0.15], [0.75, -2.05, 0.3], [0.6, -2.55, 0.6]];
    const links = f.chain(p, at, [0.14, 0.13, 0.12, 0.1, 0.09], (i) => sways('s', 12, 0.45, 'time', { phase: i * 0.6, amp2: 7, freq2: 0.7 }));
    links.forEach((link, i) => {
      const w = [0.5, 0.5, 0.5, 0.25, 0.25][i];
      f.span(link, at[i], at[i + 1], [w, w], S.CAPSULE, i % 2 ? C.orange : C.white, 'SEGMENT');
    });
    f.block(links[4], at[5], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'TIP');
  }),
  part('arm-crane', 'クレーン', '伸ばした腕の先から、鉤が揺れて下がる', ON.SIDE, (f) => {
    const p = f.root([0.75, 0.75, 0.75], S.BEVEL, C.dark, 'TURNTABLE');
    const from = [0.3, 0.2, 0];
    const tip = [1.3, 1.5, 1.9];
    const [boom] = f.arm(p, [from, tip], [0.14], heavy);
    f.span(boom, from, tip, [0.25, 0.5], S.BEVEL, C.yellow, 'BOOM');
    f.span(boom, [0.3, -0.2, -0.3], [0.75, 0.6, 0.55], [0.25, 0.25], S.CYLINDER, C.steel, 'RAM');
    f.block(boom, tip, [0.5, 0.5, 0.5], S.HEX, C.dark, 'PULLEY', [0, 0, 90]);
    const line = f.vane(boom, tip, [1.3, 0, 1.9], 0.05, sways('s', 9, 0.4, 'stride', { amp2: 4 }));
    f.span(line, tip, [1.3, 0.1, 1.9], [0.25, 0.25], S.CYLINDER, C.black, 'CABLE');
    f.block(line, [1.3, 0, 1.9], [0.25, 0.5, 0.25], S.BEVEL, C.yellow, 'BLOCK');
    f.span(line, [1.3, -0.2, 1.9], [1.3, -0.55, 1.75], [0.25, 0.25], S.CONE, C.steel, 'HOOK');
    f.span(line, [1.3, -0.5, 1.72], [1.3, -0.3, 2.15], [0.25, 0.25], S.CONE, C.steel, 'HOOK');
  }),
  part('arm-mantis', '蟷螂の腕', '折り畳んだ鎌。撃つと前へ振り抜く', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f, { elbow: [1, 0.75, 0.75], wrist: [0.9, -0.5, 1.5], temper: scout, radii: [0.12, 0.1] });
    f.blade(upper, mid(from, elbow, -0.15), mid(from, elbow, 1.2), [0.25, 0.75], C.white, 'UPPER ARM');
    f.blade(fore, mid(elbow, wrist, -0.25), mid(elbow, wrist, 1.15), [0.5, 0.75], C.white, 'FOREARM');
    const s = f.blade(fore, [0.9, -0.55, 1.2], [0.9, 0.35, 3], [0.25, 0.5], C.orange, 'SCYTHE');
    f.blade(fore, [0.9, 0.35, 2.55], [0.9, -1.15, 3.35], [0.25, 0.5], C.orange, 'SCYTHE');
    for (const u of [0.35, 0.6, 0.85]) f.blade(s, [0.9, -0.55 + u * 0.9, 1.2 + u * 1.8], [0.9, -0.95 + u * 0.9, 1.45 + u * 1.8], [0.25, 0.25], C.dark, 'SPUR');
    f.plate(fore, 5, EQUIP.BLADE, 0.4);
  }),
  part('arm-shield', '盾の腕', '前腕がそのまま大きな盾。構えて歩く', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f, { elbow: [0.95, -0.95, 0.15], wrist: [0.85, -0.95, 1.1], temper: heavy });
    f.span(upper, from, elbow, [0.5, 0.5], S.CAPSULE, C.dark, 'UPPER ARM');
    f.span(fore, elbow, wrist, [0.5, 0.5], S.HEX, C.dark, 'FOREARM');
    const s = f.block(fore, [0.9, -0.7, 1.3], [1.75, 2.5, 0.25], S.BEVEL, C.white, 'SHIELD');
    f.blade(s, [0.9, 0.9, 1.42], [0.9, -2.4, 1.42], [0.5, 0.25], C.orange, 'SPINE');
    f.block(s, [0.9, -0.3, 1.5], [0.5, 0.5, 0.25], S.OCTA, C.glow, 'CREST');
    f.block(s, [0.9, 0.55, 1.2], [2, 0.25, 0.25], S.BEVEL, C.dark, 'RIM');
  }),
  part('arm-cannon', '砲の腕', 'ひじから先が砲身。ビームのプレートつき', ON.SIDE, (f) => {
    const { upper, fore, from, elbow } = arm(f, { elbow: [0.9, -0.85, 0.05], wrist: [0.9, -0.95, 1.2], temper: soldier, radii: [0.14, 0.13] });
    f.span(upper, from, elbow, [0.5, 0.5], S.CAPSULE, C.dark, 'UPPER ARM');
    f.block(fore, [0.9, -0.88, 0.35], [0.75, 1, 0.75], S.HEX, C.white, 'BREECH', [90, 0, 0]);
    const b = f.block(fore, [0.9, -0.92, 1.35], [0.5, 1.25, 0.5], S.CYLINDER, C.dark, 'BARREL', [90, 0, 0]);
    f.block(fore, [0.9, -0.94, 1.9], [0.75, 0.25, 0.75], S.CYLINDER, C.orange, 'MUZZLE', [90, 0, 0]);
    f.block(fore, [0.9, -0.42, 0.45], [0.25, 0.25, 0.75], S.BEVEL, C.orange, 'SIGHT');
    f.plate(b, 2, EQUIP.BEAM, 0.5);
  }),
  part('arm-wing', '翼の腕', '前腕から羽根が下がる。走るとなびく', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f, { elbow: [1.15, -0.55, -0.3], wrist: [2.1, -0.9, 0.2], temper: scout, radii: [0.1, 0.09] });
    f.blade(upper, mid(from, elbow, -0.1), mid(from, elbow, 1.15), [0.25, 0.5], C.white, 'UPPER ARM');
    f.blade(fore, mid(elbow, wrist, -0.15), mid(elbow, wrist, 1.25), [0.25, 0.5], C.white, 'FOREARM');
    for (let i = 0; i < 4; i++) {
      const at = mid(elbow, wrist, i * 0.32);
      const q = f.vane(fore, at, [at[0] + 0.1, at[1] - 1, at[2] - 0.5], 0.05, sways('z', 7, 1.1, 'speed', { phase: i * 0.4 }));
      f.blade(q, at, [at[0] + 0.15 + i * 0.08, at[1] - 1.6 + i * 0.1, at[2] - 0.75], [0.25, 0.5], i % 2 ? C.orange : C.white, 'FEATHER');
    }
  }),
  part('arm-spring', 'ばねの腕', '輪を重ねた伸び縮みする腕に、丸い拳', ON.SIDE, (f) => {
    const { upper, fore, from, elbow, wrist } = arm(f, { elbow: [0.85, -1, 0.05], wrist: [0.85, -1.9, 0.5], temper: scout, radii: [0.1, 0.1] });
    for (let i = 0; i < 3; i++) f.span(upper, mid(from, elbow, 0.15 + i * 0.3), mid(from, elbow, 0.4 + i * 0.3), [0.5, 0.5], S.TORUS, i % 2 ? C.white : C.steel, 'COIL');
    for (let i = 0; i < 3; i++) f.span(fore, mid(elbow, wrist, 0.08 + i * 0.28), mid(elbow, wrist, 0.33 + i * 0.28), [0.5, 0.5], S.TORUS, i % 2 ? C.steel : C.white, 'COIL');
    f.block(fore, mid(elbow, wrist, 1.25), [1, 1, 1], S.SPHERE, C.red, 'GLOVE');
    f.block(fore, mid(elbow, wrist, 0.95), [0.75, 0.25, 0.75], S.CYLINDER, C.white, 'CUFF', [-26, 0, 0]);
  }),

  // ---- hands
  part('hand-fist', 'こぶし', '四角い指を握り込んだ拳', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'WRIST');
    const palm = f.block(p, [0, -0.45, 0], [0.75, 0.75, 0.75], S.BEVEL, C.white, 'PALM');
    for (let i = 0; i < 4; i++) f.block(palm, [-0.33 + i * 0.22, -0.55, 0.42], [0.25, 0.5, 0.25], S.BEVEL, C.dark, 'FINGER');
    f.block(palm, [-0.45, -0.35, 0.3], [0.25, 0.25, 0.5], S.BEVEL, C.dark, 'THUMB');
  }, { sit: 'flush' }),
  part('hand-claw', '三本爪', '撃つたびに開く、反った三本の爪', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'WRIST');
    const palm = f.block(p, [0, -0.3, 0], [0.75, 0.5, 0.75], S.SPHERE, C.dark, 'PALM');
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const q = f.vane(palm, [x * 0.25, -0.4, z * 0.25], [x * 0.7, -0.9, z * 0.7], 0.06, opens('s', 24, 'recoil'));
      f.blade(q, [x * 0.2, -0.3, z * 0.2], [x * 0.72, -0.95, z * 0.72], [0.25, 0.25], C.white, 'CLAW');
      f.blade(q, [x * 0.7, -0.75, z * 0.7], [x * 0.3, -1.6, z * 0.3], [0.25, 0.25], C.orange, 'TALON');
    }
  }, { sit: 'flush' }),
  part('hand-pincer', 'はさみ', 'ゆっくり開いて閉じる、かにのはさみ', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'WRIST');
    const body = f.block(p, [0, -0.35, 0], [0.75, 0.5, 0.75], S.CAPSULE, C.white, 'KNUCKLE');
    for (const s of [1, -1]) {
      const q = f.vane(body, [s * 0.2, -0.45, 0], [s * 0.2, -1.5, 0], 0.08, { axis: 'z', wave: 'sine', amp: 14, freq: 0.3, source: 'time', offsetGain: s * 0.6, phase: s > 0 ? 0 : Math.PI });
      f.blade(q, [s * 0.15, -0.35, 0], [s * 0.55, -1.15, 0], [0.5, 0.5], C.white, 'JAW');
      f.blade(q, [s * 0.52, -0.95, 0], [s * 0.05, -1.75, 0], [0.25, 0.5], C.orange, 'TIP');
    }
  }, { sit: 'flush' }),
  part('hand-fingers', '五本指', '一本ずつ関節のある、人の手', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.25], S.BEVEL, C.dark, 'WRIST');
    const palm = f.block(p, [0, -0.42, 0], [0.75, 0.75, 0.25], S.BEVEL, C.white, 'PALM');
    for (let i = 0; i < 4; i++) {
      const x = -0.3 + i * 0.2;
      const long = [0.5, 0.62, 0.6, 0.48][i];
      const q = f.vane(palm, [x, -0.78, 0], [x, -1.5, 0.12], 0.05, sways('x', 10, 0.35, 'time', { phase: i * 0.5, offsetGain: -0.8 }));
      f.span(q, [x, -0.78, 0], [x * 1.08, -0.78 - long, 0.1], [0.25, 0.25], S.CAPSULE, C.white, 'FINGER');
      f.span(q, [x * 1.08, -0.72 - long, 0.08], [x * 1.1, -1.1 - long, 0.32], [0.25, 0.25], S.CAPSULE, C.orange, 'FINGERTIP');
    }
    f.span(palm, [-0.35, -0.35, 0], [-0.68, -0.85, 0.2], [0.25, 0.25], S.CAPSULE, C.white, 'THUMB');
  }, { sit: 'flush' }),
  part('hand-drill', 'ドリル', '回り続ける螺旋の錐', ON.UNDER, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.HEX, C.dark, 'CHUCK');
    const q = f.vane(p, [0, -0.1, 0], [0, -2, 0], 0.1, turns(1.4));
    f.span(q, [0, -0.12, 0], [0, -2.1, 0], [1, 1], S.CONE, C.steel, 'BIT');
    // Once and a half round it on the way to the point.
    const on = (i) => {
      const [a, r] = [i * 0.95, 0.5 * (1 - i / 11)];
      return [Math.sin(a) * r, -0.2 - i * 0.17, Math.cos(a) * r];
    };
    for (let i = 0; i < 9; i++) f.span(q, on(i), on(i + 1), [0.25, 0.25], S.CAPSULE, C.orange, 'FLUTE');
  }, { sit: 'flush' }),
  part('hand-saw', '丸のこ', '腕の先で回る大きな鋸', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'WRIST');
    f.span(p, [0, 0, 0], [0, -0.9, 0], [0.25, 0.5], S.BEVEL, C.white, 'FORK');
    const q = f.vane(p, [-0.1, -0.95, 0], [1, -0.95, 0], 0.08, turns(1.8));
    f.block(q, [0.22, -0.95, 0], [1.5, 0.25, 1.5], S.CYLINDER, C.steel, 'DISC', [0, 0, 90]);
    f.block(q, [0.34, -0.95, 0], [0.5, 0.25, 0.5], S.HEX, C.orange, 'HUB', [0, 0, 90]);
    wheel(8, (at) => {
      const move = ([x, y, z]) => [x + 0.22, y - 0.95, z];
      f.span(q, move(at(0.68)), move(at(1.05, 0, 0.45)), [0.25, 0.25], S.CONE, C.steel, 'TOOTH');
    });
  }, { sit: 'flush' }),
  part('hand-magnet', '磁石', 'U字の磁石。先が赤く塗られている', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'WRIST');
    f.block(p, [0, -0.35, 0], [1.25, 0.5, 0.5], S.BEVEL, C.red, 'YOKE');
    for (const s of [1, -1]) {
      f.block(p, [s * 0.44, -0.8, 0], [0.5, 0.75, 0.5], S.BEVEL, C.red, 'POLE');
      f.block(p, [s * 0.44, -1.25, 0], [0.5, 0.25, 0.5], S.BEVEL, C.silver, 'TIP');
    }
    f.block(p, [0, -1.15, 0], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'SPARK');
  }, { sit: 'flush' }),
  part('hand-knuckle', '鉄甲の刃', '構えると手の甲から三本の刃が飛び出す', ON.UNDER, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'WRIST');
    const fist = f.block(p, [0, -0.4, 0], [0.75, 0.75, 0.75], S.BEVEL, C.dark, 'FIST');
    f.block(fist, [0, -0.35, 0.42], [0.75, 0.5, 0.25], S.BEVEL, C.white, 'GUARD');
    const q = f.stance(fist, [0, -0.15, 0.5], [0, -1, 0.5], 0.06, EQUIP.BLADE, [165, 0]);
    for (const x of [-0.25, 0, 0.25]) f.blade(q, [x, -0.2, 0.5], [x, -1.6, 0.55], [0.25, 0.25], C.steel, 'BLADE');
    const e = f.block(q, [0, -0.35, 0.5], [0.75, 0.25, 0.25], S.BEVEL, C.orange, 'BAR');
    f.plate(e, 4, EQUIP.BLADE, 0.3);
  }, { sit: 'flush' }),
];

