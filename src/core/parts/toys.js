import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  EQUIP, ON, part, round, sways, turns,
} from './Kit.js';

// Nothing on this page is any use. Every one is the colour it is, whatever
// colour the machine it lands on may be.

const LIE = [90, 0, 0];
const toy = (id, label, blurb, on, draw) => part(id, label, blurb, on, draw, { own: true });

export const TOYS = [
  // ---- creatures
  toy('toy-duck', 'アヒル', 'お風呂のアヒル。歩くと首をかしげる', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.CYLINDER, C.yellow, 'BASE');
    const body = f.block(p, [0, 0.4, -0.05], [1, 0.75, 1.25], S.SPHERE, C.yellow, 'BODY');
    f.blade(body, [0, 0.5, -0.4], [0, 0.85, -0.95], [0.5, 0.25], C.yellow, 'TAIL');
    both((s, at) => f.blade(body, at(0.45, 0.45, 0.25), at(0.55, 0.55, -0.55), [0.25, 0.5], C.yellow, 'WING'));
    const q = f.vane(body, [0, 0.7, 0.3], [0, 1.5, 0.35], 0.07, sways('z', 12, 1, 'stride'));
    f.block(q, [0, 1.05, 0.35], [0.75, 0.75, 0.75], S.SPHERE, C.yellow, 'HEAD');
    f.block(q, [0, 0.98, 0.78], [0.5, 0.25, 0.5], S.CAPSULE, C.orange, 'BILL', LIE);
    both((s, at) => f.block(q, at(0.22, 1.18, 0.6), [0.25, 0.25, 0.25], S.SPHERE, C.black, 'EYE'));
  }),
  toy('toy-cat', '招き猫', '右手で手招きを続ける', ON.TOP, (f) => {
    const p = f.root([1, 0.25, 0.75], S.CYLINDER, C.red, 'CUSHION');
    const body = f.block(p, [0, 0.55, 0], [1, 1, 0.75], S.CAPSULE, C.white, 'BODY');
    const head = f.block(body, [0, 1.3, 0.05], [1, 0.75, 0.75], S.SPHERE, C.white, 'HEAD');
    both((s, at) => {
      f.span(head, at(0.3, 1.5, 0.02), at(0.42, 1.95, 0), [0.5, 0.25], S.CONE, s > 0 ? C.white : C.brown, 'EAR');
      f.block(head, at(0.2, 1.35, 0.38), [0.25, 0.25, 0.25], S.OCTA, C.black, 'EYE');
      f.block(body, at(0.28, 0.2, 0.4), [0.5, 0.25, 0.5], S.CAPSULE, C.white, 'FOOT', LIE);
    });
    f.block(body, [0, 0.95, 0.12], [1, 0.25, 0.75], S.TORUS, C.red, 'COLLAR');
    f.block(body, [0, 0.85, 0.5], [0.25, 0.25, 0.25], S.SPHERE, C.yellow, 'BELL');
    f.block(body, [-0.3, 0.5, 0.4], [0.5, 0.75, 0.25], S.CAPSULE, C.yellow, 'KOBAN');
    const q = f.vane(body, [0.45, 0.8, 0.1], [0.6, 1.8, 0.35], 0.06, sways('x', 24, 0.7));
    f.span(q, [0.45, 0.75, 0.1], [0.62, 1.55, 0.3], [0.25, 0.25], S.CAPSULE, C.white, 'ARM');
    f.block(q, [0.63, 1.62, 0.38], [0.25, 0.25, 0.5], S.SPHERE, C.white, 'PAW');
  }),
  toy('toy-turtle', '亀', '甲羅を背負った亀。のそのそ足を動かす', ON.TOP, (f) => {
    const p = f.root([1, 0.25, 1.25], S.BEVEL, C.yellow, 'PLASTRON');
    f.block(p, [0, 0.35, 0], [1.25, 0.75, 1.5], S.DOME, C.green, 'SHELL');
    round(5, (at) => f.block(p, at(0.42, 0.6), [0.25, 0.25, 0.25], S.HEX, C.teal, 'SCUTE'));
    const q = f.vane(p, [0, 0.15, 0.6], [0, 0.45, 1.4], 0.06, sways('x', 10, 0.4));
    f.span(q, [0, 0.15, 0.55], [0, 0.4, 1.1], [0.25, 0.25], S.CAPSULE, C.yellow, 'NECK');
    f.block(q, [0, 0.45, 1.2], [0.5, 0.5, 0.5], S.SPHERE, C.yellow, 'HEAD');
    both((s, at) => {
      f.block(q, at(0.17, 0.55, 1.35), [0.25, 0.25, 0.25], S.OCTA, C.black, 'EYE');
      for (const z of [0.5, -0.5]) {
        const leg = f.vane(p, at(0.45, 0.05, z), at(1.2, -0.05, z * 1.3), 0.05, sways('z', 14, 1, 'stride', { phase: (s > 0) === (z > 0) ? 0 : 0.5 }));
        f.span(leg, at(0.45, 0.05, z), at(1, -0.02, z * 1.35), [0.25, 0.5], S.CAPSULE, C.yellow, 'FLIPPER');
      }
    });
  }),
  toy('toy-goldfish', '金魚鉢', '丸い鉢の中で赤い金魚が泳ぎ回る', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.CYLINDER, C.brown, 'STAND');
    f.block(p, [0, 0.25, 0], [1, 0.25, 1], S.CYLINDER, C.teal, 'WATER');
    f.block(p, [0, 1.05, 0], [1.25, 0.25, 1.25], S.TORUS, C.white, 'RIM');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.785;
      f.span(p, [Math.sin(a) * 0.5, 0.2, Math.cos(a) * 0.5], [Math.sin(a) * 0.55, 1, Math.cos(a) * 0.55], [0.25, 0.25], S.CYLINDER, C.white, 'GLASS');
    }
    const q = f.vane(p, [0, 0.3, 0], [0, 1.2, 0], 0.05, turns(0.25));
    f.block(q, [0.3, 0.65, 0], [0.25, 0.25, 0.5], S.SPHERE, C.red, 'FISH');
    f.blade(q, [0.3, 0.65, -0.2], [0.22, 0.75, -0.6], [0.25, 0.25], C.red, 'FIN');
    f.block(q, [-0.3, 0.8, 0], [0.25, 0.25, 0.5], S.SPHERE, C.orange, 'FISH');
    f.blade(q, [-0.3, 0.8, 0.2], [-0.22, 0.88, 0.6], [0.25, 0.25], C.orange, 'FIN');
  }),
  toy('toy-robot', 'ちびロボ', '肩にのる小さなロボット。両手を交互に上げる', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.5], S.BEVEL, C.steel, 'FEET');
    const body = f.block(p, [0, 0.55, 0], [0.75, 0.75, 0.5], S.BEVEL, C.blue, 'BODY');
    f.block(body, [0, 0.6, 0.25], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'HEART');
    const q = f.vane(body, [0, 0.9, 0], [0, 2, 0], 0.05, sways('y', 25, 0.3));
    f.block(q, [0, 1.25, 0], [0.75, 0.5, 0.5], S.BEVEL, C.white, 'HEAD');
    both((s, at) => f.block(q, at(0.18, 1.28, 0.25), [0.25, 0.25, 0.25], S.HEX, C.glow, 'EYE', LIE));
    f.span(q, [0, 1.45, 0], [0, 1.85, 0], [0.25, 0.25], S.CONE, C.red, 'ANTENNA');
    both((s, at) => {
      const arm = f.vane(body, at(0.42, 0.8, 0), at(0.75, 0.2, 0), 0.05, sways('x', 40, 0.6, 'time', { phase: s > 0 ? 0 : 0.5, offsetGain: -0.4 }), 90);
      f.span(arm, at(0.42, 0.8, 0), at(0.65, 0.2, 0.1), [0.25, 0.25], S.CAPSULE, C.steel, 'ARM');
    });
  }),
  toy('toy-snowman', '雪だるま', 'バケツの帽子と、にんじんの鼻', ON.TOP, (f) => {
    const p = f.root([1.25, 1, 1.25], S.SPHERE, C.white, 'BODY');
    const head = f.block(p, [0, 0.8, 0], [0.75, 0.75, 0.75], S.SPHERE, C.white, 'HEAD');
    f.span(head, [0, 0.8, 0.3], [0, 0.78, 0.95], [0.25, 0.25], S.CONE, C.orange, 'NOSE');
    both((s, at) => {
      f.block(head, at(0.17, 0.95, 0.3), [0.25, 0.25, 0.25], S.SPHERE, C.black, 'EYE');
      f.span(p, at(0.5, 0.2, 0), at(1.15, 0.65, 0.1), [0.25, 0.25], S.CYLINDER, C.brown, 'TWIG');
    });
    f.block(head, [0.05, 1.25, -0.05], [0.75, 0.5, 0.75], S.FRUSTUM, C.red, 'BUCKET', [0, 0, -8]);
    f.block(p, [0, 0.47, 0], [0.75, 0.25, 0.75], S.TORUS, C.green, 'SCARF');
  }),
  toy('toy-daruma', 'だるま', '起き上がりこぼし。歩くと大きく傾く', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.CYLINDER, C.brown, 'STAND');
    const q = f.vane(p, [0, 0.05, 0], [0, 1.5, 0], 0.08, sways('z', 14, 0.5, 'time', { amp2: 5, freq2: 0.83 }));
    const body = f.block(q, [0, 0.75, 0], [1.25, 1.25, 1.25], S.SPHERE, C.red, 'BODY');
    const face = f.block(body, [0, 0.85, 0.42], [0.75, 0.75, 0.5], S.SPHERE, C.white, 'FACE');
    both((s, at) => {
      f.block(face, at(0.17, 0.9, 0.54), [0.25, 0.25, 0.25], S.SPHERE, s > 0 ? C.black : C.silver, 'EYE');
      f.span(face, at(0.05, 1.08, 0.56), at(0.35, 1.15, 0.46), [0.25, 0.25], S.CAPSULE, C.black, 'BROW');
      f.blade(body, at(0.12, 0.45, 0.62), at(0.4, 0.3, 0.45), [0.25, 0.25], C.yellow, 'LINE');
    });
    f.block(face, [0, 0.68, 0.64], [0.25, 0.25, 0.25], S.WEDGE, C.brown, 'BEARD');
  }),
  toy('toy-koi', 'こいのぼり', '竿につながれた鯉が風に泳ぐ', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.brown, 'BASE');
    f.span(p, [0, 0, 0], [0, 3.2, 0], [0.25, 0.25], S.CYLINDER, C.brown, 'POLE');
    f.block(p, [0, 3.3, 0], [0.25, 0.25, 0.25], S.OCTA, C.yellow, 'FINIAL');
    [[2.75, C.blue], [2, C.red]].forEach(([y, c], n) => {
      const at = [[0, y, -0.15], [0, y - 0.05, -0.85], [0, y - 0.1, -1.5]];
      const links = f.chain(p, at, [0.05, 0.05], (i) => sways('s', 11, 0.8, 'time', { phase: i * 0.8 + n * 1.3, amp2: 4 }));
      f.block(links[0], [0, y, -0.55], [0.5, 0.75, 0.5], S.CYLINDER, c, 'KOI', LIE);
      both((s, w) => f.block(links[0], w(0.22, y + 0.1, -0.35), [0.25, 0.25, 0.25], S.SPHERE, C.white, 'EYE'));
      f.block(links[1], [0, y - 0.07, -1.15], [0.5, 0.75, 0.5], S.CYLINDER, C.white, 'KOI', LIE);
      f.blade(links[1], [0, y - 0.05, -1.4], [0, y + 0.25, -2.1], [0.25, 0.25], c, 'TAIL');
      f.blade(links[1], [0, y - 0.1, -1.4], [0, y - 0.4, -2.1], [0.25, 0.25], c, 'TAIL');
    });
  }),

  // ---- the kitchen
  toy('toy-sushi', '寿司', 'まぐろの握り。海苔で巻いてある', ON.TOP, (f) => {
    const p = f.root([1.25, 0.25, 1.75], S.BEVEL, C.brown, 'BOARD');
    f.block(p, [0, 0.35, 0], [1, 1.5, 0.5], S.CAPSULE, C.white, 'RICE', LIE);
    f.block(p, [0, 0.7, 0], [0.75, 0.25, 1.75], S.BEVEL, C.red, 'TUNA');
    for (const z of [-0.45, 0.45]) f.block(p, [0, 0.78, z], [0.75, 0.25, 0.25], S.BEVEL, C.pink, 'STRIPE', [0, 25, 0]);
    f.block(p, [0, 0.5, 0], [1, 0.75, 0.25], S.BEVEL, C.black, 'NORI');
    f.block(p, [0.42, 0.25, 0.65], [0.25, 0.25, 0.25], S.SPHERE, C.green, 'WASABI');
  }),
  toy('toy-ramen', 'ラーメン', '箸が麺を持ち上げ続ける。湯気つき', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.CYLINDER, C.white, 'FOOT');
    const bowl = f.block(p, [0, 0.45, 0], [1.75, 0.75, 1.75], S.DISH, C.red, 'BOWL');
    f.block(p, [0, 0.55, 0], [1.25, 0.25, 1.25], S.CYLINDER, C.yellow, 'SOUP');
    f.plate(bowl, 2, EQUIP.SMOKER, 0.4);
    f.block(p, [0.35, 0.75, 0.3], [0.5, 0.25, 0.5], S.CYLINDER, C.white, 'NARUTO', [15, 0, 0]);
    f.block(p, [-0.4, 0.75, 0.25], [0.5, 0.25, 0.5], S.CYLINDER, C.brown, 'CHASHU', [12, 0, 10]);
    f.block(p, [-0.1, 0.95, -0.5], [0.5, 0.75, 0.25], S.BEVEL, C.black, 'NORI', [-15, 0, 0]);
    const q = f.vane(p, [0.2, 0.8, -0.1], [0.2, 2, -0.1], 0.05, sways('x', 9, 0.4));
    for (let i = 0; i < 3; i++) f.span(q, [0.05 + i * 0.13, 0.55, 0], [0.05 + i * 0.13, 1.75, 0], [0.25, 0.25], S.CAPSULE, C.yellow, 'NOODLE');
    both((s, at) => f.span(q, [0.18 + s * 0.13, 1.65, 0.35], [0.18 + s * 0.2, 2.2, -1.4], [0.25, 0.25], S.CYLINDER, C.brown, 'CHOPSTICK'));
  }),
  toy('toy-burger', 'ハンバーガー', '五段重ね。ごまもついている', ON.TOP, (f) => {
    const p = f.root([1.5, 0.25, 1.5], S.CYLINDER, C.orange, 'BUN');
    f.block(p, [0, 0.25, 0], [1.5, 0.25, 1.5], S.CYLINDER, C.brown, 'PATTY');
    f.block(p, [0, 0.42, 0], [1.25, 0.25, 1.25], S.BEVEL, C.yellow, 'CHEESE', [0, 45, 0]);
    f.block(p, [0, 0.55, 0], [1.75, 0.25, 1.75], S.HEX, C.green, 'LETTUCE');
    f.block(p, [0, 0.7, 0], [1.25, 0.25, 1.25], S.CYLINDER, C.red, 'TOMATO');
    f.block(p, [0, 1.05, 0], [1.5, 0.75, 1.5], S.DOME, C.orange, 'BUN');
    round(5, (at) => f.block(p, at(0.35, 1.32), [0.25, 0.25, 0.25], S.OCTA, C.white, 'SEED'));
  }),
  toy('toy-kettle', 'やかん', 'ふたがカタカタ鳴って、湯気が出る', ON.TOP, (f) => {
    const p = f.root([1.25, 0.25, 1.25], S.CYLINDER, C.black, 'HOB');
    f.block(p, [0, 0.55, 0], [1.25, 1, 1.25], S.SPHERE, C.yellow, 'POT');
    const lid = f.block(p, [0, 1.05, 0], [0.75, 0.25, 0.75], S.DOME, C.yellow, 'LID');
    f.plate(lid, 2, EQUIP.SHIVER, 0.3);
    f.block(lid, [0, 1.25, 0], [0.25, 0.25, 0.25], S.SPHERE, C.black, 'KNOB');
    const spout = f.span(p, [0, 0.5, 0.45], [0, 1, 1.15], [0.25, 0.25], S.FRUSTUM, C.yellow, 'SPOUT');
    f.plate(spout, 2, EQUIP.SMOKER, 0.3);
    for (const s of [1, -1]) f.span(p, [0, 0.95, s * 0.5], [0, 1.6, s * 0.4], [0.25, 0.25], S.CAPSULE, C.black, 'HANDLE');
    f.span(p, [0, 1.62, 0.5], [0, 1.62, -0.5], [0.25, 0.25], S.CAPSULE, C.black, 'HANDLE');
  }),
  toy('toy-icecream', 'ソフトクリーム', 'コーンの上に三段の渦巻き', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.CYLINDER, C.steel, 'HOLDER');
    f.span(p, [0, 1.25, 0], [0, -0.05, 0], [1, 1], S.CONE, C.brown, 'CONE');
    f.block(p, [0, 1.3, 0], [1.25, 0.25, 1.25], S.CYLINDER, C.brown, 'CUP');
    [[1.5, 1.25], [1.78, 1], [2.02, 0.75]].forEach(([y, w], i) => f.block(p, [0, y, 0], [w, 0.5, w], S.SPHERE, i === 1 ? C.pink : C.white, 'CREAM', [6, 0, 5 - i * 6]));
    f.span(p, [0, 2.1, 0], [0.08, 2.6, 0], [0.5, 0.5], S.CONE, C.white, 'PEAK');
    f.span(p, [-0.35, 1.7, 0], [-0.75, 2.6, 0], [0.25, 0.25], S.CYLINDER, C.orange, 'WAFER');
  }),

  // ---- about the house
  toy('toy-clock', '鳩時計', '針が回り、撃つと小屋から鳩が飛び出す', ON.FRONT, (f) => {
    const p = f.root([1.25, 1.25, 0.5], S.BEVEL, C.brown, 'CASE');
    f.block(p, [0, 0.9, 0], [1.5, 0.75, 0.75], S.PRISM, C.red, 'ROOF');
    f.block(p, [0, -0.05, 0.25], [1, 0.25, 1], S.CYLINDER, C.white, 'FACE', LIE);
    const long = f.vane(p, [0, -0.05, 0.3], [0, -0.05, 2], 0.05, turns(0.2));
    f.span(long, [0, -0.05, 0.42], [0, 0.38, 0.42], [0.25, 0.25], S.PYRAMID, C.black, 'MINUTE');
    const short = f.vane(p, [0, -0.05, 0.3], [0, -0.05, 2], 0.05, turns(0.017));
    f.span(short, [0, -0.05, 0.38], [0.28, -0.05, 0.38], [0.25, 0.25], S.PYRAMID, C.black, 'HOUR');
    const bird = f.block(p, [0, 0.85, 0.3], [0.25, 0.25, 0.5], S.SPHERE, C.white, 'BIRD');
    f.span(bird, [0, 0.87, 0.5], [0, 0.85, 0.85], [0.25, 0.25], S.CONE, C.orange, 'BEAK');
    f.plate(bird, 5, EQUIP.KICKBACK, 0.3);
    both((s, at) => {
      const q = f.vane(p, at(0.3, -0.6, 0), at(0.3, -2, 0), 0.04, sways('z', 12, 0.8, 'time', { phase: s > 0 ? 0 : 0.5 }));
      f.span(q, at(0.3, -0.6, 0), at(0.3, -1.4, 0), [0.25, 0.25], S.CYLINDER, C.steel, 'CHAIN');
      f.block(q, at(0.3, -1.5, 0), [0.25, 0.5, 0.25], S.CAPSULE, C.yellow, 'WEIGHT');
    });
  }),
  toy('toy-lantern', '提灯', '紐で下がった赤い提灯。灯りがともる', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.5], S.BEVEL, C.brown, 'HOOK');
    const q = f.vane(p, [0, -0.05, 0], [0, -1.5, 0], 0.05, sways('s', 9, 0.5, 'stride', { amp2: 5 }));
    f.span(q, [0, 0, 0], [0, -0.45, 0], [0.25, 0.25], S.CYLINDER, C.black, 'CORD');
    f.block(q, [0, -0.45, 0], [0.75, 0.25, 0.75], S.CYLINDER, C.black, 'CAP');
    for (let i = 0; i < 3; i++) f.block(q, [0, -0.72 - i * 0.28, 0], [i === 1 ? 1.25 : 1, 0.25, i === 1 ? 1.25 : 1], S.CAPSULE, C.red, 'PAPER');
    f.block(q, [0, -1.28, 0], [0.75, 0.25, 0.75], S.CYLINDER, C.black, 'BASE');
    const lamp = f.block(q, [0, -1, 0.5], [0.5, 0.5, 0.25], S.OCTA, C.glow, 'LIGHT');
    f.plate(lamp, 4, EQUIP.LAMP, 0.3, { color: C.orange });
    f.blade(q, [0, -1.3, 0], [0, -1.95, 0], [0.25, 0.25], C.yellow, 'TASSEL');
  }),
  toy('toy-pinwheel', '風車', '走るほど速く回る、色とりどりの羽根', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.CYLINDER, C.brown, 'BASE');
    f.span(p, [0, 0, 0], [0, 1.8, 0], [0.25, 0.25], S.CYLINDER, C.white, 'STICK');
    const q = f.vane(p, [0, 1.75, 0.05], [0, 1.75, 1], 0.06, turns(2, 'speed'));
    [C.red, C.yellow, C.blue, C.green].forEach((c, i) => {
      const a = (i / 4) * Math.PI * 2;
      const at = (r, t) => [Math.sin(a + t) * r, 1.75 + Math.cos(a + t) * r, 0.25];
      f.blade(q, at(0.1, 0), at(1.1, 0.3), [0.5, 0.25], c, 'SAIL');
    });
    f.block(q, [0, 1.75, 0.35], [0.25, 0.25, 0.25], S.SPHERE, C.white, 'PIN');
  }),
  toy('toy-balloon', '風船', '三つの風船が紐の先で揺れる', ON.TOP, (f) => {
    const p = f.root([0.25, 0.25, 0.25], S.CYLINDER, C.steel, 'KNOT');
    [[0.55, 2.3, 0.2, C.red], [-0.55, 2.55, -0.05, C.blue], [0.05, 3.2, -0.3, C.yellow]].forEach(([x, y, z, c], i) => {
      const q = f.vane(p, [0, 0.05, 0], [x, y, z], 0.04, sways('s', 7, 0.35, 'time', { phase: i * 0.9, amp2: 4, freq2: 0.23 }));
      f.span(q, [0, 0.05, 0], [x, y - 0.5, z], [0.25, 0.25], S.CYLINDER, C.white, 'STRING');
      f.block(q, [x, y, z], [1, 1.25, 1], S.SPHERE, c, 'BALLOON');
      f.block(q, [x, y - 0.62, z], [0.25, 0.25, 0.25], S.CONE, c, 'TIE');
    });
  }),
  toy('toy-tree', 'クリスマスツリー', '頂上の星が回り、玉が光る', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.CYLINDER, C.red, 'POT');
    f.span(p, [0, 0, 0], [0, 0.6, 0], [0.25, 0.25], S.CYLINDER, C.brown, 'TRUNK');
    [[0.35, 1.75, 1], [0.95, 1.5, 1], [1.55, 1, 1]].forEach(([y, w, h]) => f.span(p, [0, y, 0], [0, y + h, 0], [w, w], S.CONE, C.green, 'TREE'));
    round(5, (at, out, i) => f.block(p, at(0.66 - (i % 2) * 0.12, 0.55 + i * 0.2), [0.25, 0.25, 0.25], S.SPHERE, i % 2 ? C.yellow : C.red, 'BAUBLE'));
    const q = f.vane(p, [0, 2.4, 0], [0, 3.4, 0], 0.05, turns(0.3));
    const star = f.block(q, [0, 2.75, 0], [0.5, 0.5, 0.25], S.OCTA, C.yellow, 'STAR');
    f.block(q, [0, 2.75, 0], [0.75, 0.25, 0.25], S.OCTA, C.yellow, 'STAR');
    f.plate(star, 2, EQUIP.BEACON, 0.3, { color: C.yellow });
  }),
  toy('toy-guitar', 'エレキギター', '背負うと絵になる。弾いているように震える', ON.BACK, (f) => {
    const p = f.root([0.5, 0.25, 0.25], S.BEVEL, C.black, 'STRAP');
    const body = f.block(p, [-0.35, -0.5, -0.25], [1.25, 1, 0.25], S.CAPSULE, C.red, 'BODY', [0, 0, 38]);
    f.block(body, [-0.05, -0.12, -0.25], [1, 0.75, 0.25], S.CAPSULE, C.red, 'BODY', [0, 0, 38]);
    f.span(body, [-0.35, -0.5, -0.42], [1.35, 1.65, -0.42], [0.25, 0.25], S.BEVEL, C.brown, 'NECK');
    f.span(body, [1.3, 1.58, -0.42], [1.65, 2.05, -0.42], [0.5, 0.25], S.BEVEL, C.black, 'HEADSTOCK');
    f.span(body, [-0.5, -0.45, -0.42], [-0.25, -0.62, -0.42], [0.25, 0.25], S.BEVEL, C.white, 'BRIDGE');
    both((s, at) => f.block(body, [1.5 + s * 0.22, 1.85 - s * 0.18, -0.42], [0.25, 0.25, 0.25], S.HEX, C.yellow, 'PEG'));
    f.plate(body, 5, EQUIP.SHIVER, 0.3);
  }),
  toy('toy-torii', '鳥居', 'くぐると良いことがありそうな朱の門', ON.TOP, (f) => {
    const p = f.root([1.75, 0.25, 0.5], S.BEVEL, C.steel, 'STONE');
    both((s, at) => {
      f.span(p, at(0.72, 0, 0), at(0.6, 1.9, 0), [0.25, 0.25], S.CYLINDER, C.red, 'PILLAR');
      f.span(p, at(0, 2.05, 0), at(1.3, 2.25, 0), [0.25, 0.5], S.BEVEL, C.red, 'KASAGI', [0, 0, 1]);
      f.span(p, at(0, 2.2, 0), at(1.35, 2.42, 0), [0.25, 0.5], S.BEVEL, C.black, 'KASAGI', [0, 0, 1]);
    });
    f.block(p, [0, 1.5, 0], [1.75, 0.25, 0.25], S.BEVEL, C.red, 'NUKI');
    f.block(p, [0, 1.78, 0], [0.5, 0.5, 0.25], S.BEVEL, C.yellow, 'TABLET');
    const q = f.vane(p, [0, 1.4, 0], [0, 0.4, 0], 0.04, sways('x', 10, 0.5, 'speed', { amp2: 3 }));
    f.block(q, [0, 1.1, 0], [0.25, 0.5, 0.25], S.SPHERE, C.yellow, 'BELL');
  }),
];
