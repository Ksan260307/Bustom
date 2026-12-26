import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  EQUIP, ON, opens, part, round, sways, turns,
} from './Kit.js';

// What a machine carries on its back: wings, tails and cloth. Drawn whole,
// both sides of it, out along -Z.

const mid = (a, b, u, off = [0, 0, 0]) => a.map((v, i) => v + (b[i] - v) * u + off[i]);
const pack = (f, size = [0.75, 0.75, 0.25]) => f.root(size, S.BEVEL, C.dark, 'PACK');

export const WINGS = [
  part('wing-delta', '三角翼', '後ろへ流れる一対の固定翼。先に舵がある', ON.BACK, (f) => {
    const p = pack(f);
    both((s, at) => {
      f.blade(p, at(0.2, 0.2, -0.1), at(2.4, 0.5, -1.3), [0.25, 1], C.white, 'WING', [0, 0, 1]);
      f.blade(p, at(0.2, 0.1, -0.2), at(1.5, 0.2, -1.3), [0.25, 0.75], C.white, 'WING', [0, 0, 1]);
      f.blade(p, at(2.1, 0.05, -1.1), at(2.45, 1.2, -1.75), [0.25, 0.5], C.orange, 'WINGLET');
    });
    f.block(p, [0, 0, -0.3], [0.5, 0.5, 0.5], S.HEX, C.dark, 'JET', [90, 0, 0]);
    f.block(p, [0, 0, -0.55], [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'FLAME');
  }),
  part('wing-feather', '羽ばたく翼', '四枚ずつの羽根。空中でゆっくり羽ばたく', ON.BACK, (f) => {
    const p = pack(f);
    both((s, at) => {
      const q = f.vane(p, at(0.25, 0.25, -0.15), at(1.5, 1, -0.5), 0.1, sways('z', 14, 0.8, 'air', { amp2: 4, freq2: 0.4 }));
      f.blade(q, at(0.2, 0.25, -0.15), at(1.6, 1.15, -0.5), [0.25, 0.5], C.white, 'ARM');
      for (let i = 0; i < 4; i++) {
        const from = mid([0.45, 0.4, -0.2], [1.55, 1.1, -0.5], i / 3);
        f.blade(q, at(...from), at(from[0] + 0.35 + i * 0.28, from[1] - 1.5 + i * 0.28, from[2] - 0.75), [0.25, 0.5], i % 2 ? C.orange : C.white, 'FEATHER');
      }
    });
  }),
  part('wing-bat', '蝙蝠の翼', '骨の間に膜を張った、尖った翼', ON.BACK, (f) => {
    const p = pack(f);
    both((s, at) => {
      const q = f.vane(p, at(0.2, 0.3, -0.15), at(1, 1.2, -0.5), 0.1, sways('z', 9, 0.6));
      const top = [1.25, 1.75, -0.6];
      f.blade(q, at(0.15, 0.2, -0.15), at(...top), [0.25, 0.25], C.dark, 'BONE');
      [[2.9, 1, -1], [2.5, -0.3, -1], [1.45, -0.95, -0.8]].forEach((tip, i) => {
        f.blade(q, at(...top), at(...tip), [0.25, 0.25], C.dark, 'FINGER');
        const last = [[2.9, 1, -1], [2.5, -0.3, -1], [1.45, -0.95, -0.8], [0.4, -0.4, -0.3]][i + 1];
        f.blade(q, at(...top), at(...mid(tip, last, 0.5, [0, 0.25, 0])), [0.75, 0.25], C.violet, 'MEMBRANE');
      });
    });
  }),
  part('wing-dragonfly', '蜻蛉の翅', '透けるような四枚の細い翅が細かく震える', ON.BACK, (f) => {
    const p = pack(f, [0.5, 0.75, 0.25]);
    both((s, at) => {
      for (const [y, dy, z] of [[0.2, 0.5, -0.3], [-0.05, -0.05, -0.9]]) {
        const q = f.vane(p, at(0.2, y, -0.15), at(2, y + dy, z), 0.06, sways('z', 7, 5, 'time', { phase: y * 9 }));
        f.blade(q, at(0.2, y, -0.15), at(2.9, y + dy * 1.6, z), [0.25, 0.5], C.teal, 'WING', [0, 0, 1]);
        f.blade(q, at(2.2, y + dy * 1.2, z * 0.9), at(2.95, y + dy * 1.6, z), [0.25, 0.25], C.white, 'TIP', [0, 0, 1]);
      }
    });
  }),
  part('wing-butterfly', '蝶の翅', '大きな上翅と丸い下翅。ひらひらと閉じ開く', ON.BACK, (f) => {
    const p = pack(f, [0.25, 1, 0.25]);
    both((s, at) => {
      const q = f.vane(p, at(0.1, 0, -0.1), at(1, 0.4, -0.5), 0.08, { axis: 'z', wave: 'sine', amp: 24, freq: 0.7, source: 'time' });
      f.blade(q, at(0.1, 0.1, -0.1), at(1.75, 1.7, -0.75), [1, 0.25], C.orange, 'FORE WING');
      f.blade(q, at(0.1, 0.05, -0.1), at(1.95, 0.75, -0.8), [1, 0.25], C.yellow, 'FORE WING');
      f.blade(q, at(0.1, -0.05, -0.1), at(1.35, -1.15, -0.6), [1, 0.25], C.orange, 'HIND WING');
      f.block(q, at(1.35, 1.15, -0.6), [0.5, 0.5, 0.25], S.OCTA, C.glow, 'EYE');
      f.block(q, at(0.95, -0.75, -0.45), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
    });
  }),
  part('wing-fins', '放熱板', '背中に並ぶ六枚の板。撃つたびに開く', ON.BACK, (f) => {
    const p = pack(f, [1, 0.75, 0.25]);
    both((s, at) => {
      for (let i = 0; i < 3; i++) {
        const q = f.vane(p, at(0.15 + i * 0.18, 0.2, -0.1), at(0.35 + i * 0.35, 1.4, -0.5), 0.06, opens('z', -s * (8 + i * 8), 'recoil'));
        f.span(q, at(0.15 + i * 0.18, 0.15, -0.15), at(0.3 + i * 0.34, 1.75 - i * 0.25, -0.65), [0.25, 0.5], S.BEVEL, i === 1 ? C.orange : C.white, 'FIN');
      }
    });
    f.block(p, [0, -0.05, -0.22], [0.75, 0.25, 0.25], S.BEVEL, C.glow, 'GRILLE');
  }),
  part('wing-fold', '可変翼', 'ブーストすると後ろへ畳む、二枚の長い翼', ON.BACK, (f) => {
    const p = pack(f);
    both((s, at) => {
      f.block(p, at(0.4, 0.1, -0.2), [0.5, 0.5, 0.5], S.CYLINDER, C.dark, 'PIVOT');
      const q = f.vane(p, at(0.4, 0.1, -0.2), at(2, 0.2, -0.3), 0.09, opens('x', -52, 'boost'));
      f.blade(q, at(0.3, 0.1, -0.2), at(3.1, 0.35, -0.55), [0.25, 0.75], C.white, 'WING', [0, 0, 1]);
      f.span(q, at(1.2, 0.05, -0.3), at(1.9, 0.12, -0.38), [0.25, 0.25], S.CAPSULE, C.orange, 'TANK', [0, 0, 1]);
      f.block(q, at(3.05, 0.35, -0.5), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'TIP LIGHT');
    });
  }),
  part('wing-light', '光の翼', '光だけでできた三対の羽', ON.BACK, (f) => {
    const p = pack(f, [0.5, 0.75, 0.25]);
    both((s, at) => {
      for (let i = 0; i < 3; i++) {
        const a = 1.05 - i * 0.62;
        const q = f.vane(p, at(0.15, 0.2 - i * 0.18, -0.12), at(Math.cos(a) * 2, Math.sin(a) * 2, -0.7), 0.05, sways('z', 5, 0.5, 'time', { phase: i * 0.7 }));
        f.blade(q, at(0.25, 0.2 - i * 0.18, -0.2), at(0.2 + Math.cos(a) * (2.6 - i * 0.35), Math.sin(a) * (2.6 - i * 0.35), -0.95), [0.25, 0.5], C.glow, 'FEATHER');
      }
    });
    f.block(p, [0, 0, -0.2], [0.25, 0.5, 0.25], S.OCTA, C.white, 'SOURCE');
  }),
  part('wing-swords', '剣の翼', '六本の剣を扇に背負う', ON.BACK, (f) => {
    const p = pack(f, [0.75, 0.75, 0.25]);
    f.block(p, [0, 0.05, -0.2], [0.75, 0.25, 0.75], S.CYLINDER, C.orange, 'DISC', [90, 0, 0]);
    both((s, at) => {
      for (let i = 0; i < 3; i++) {
        const a = 1.25 - i * 0.5;
        const out = (r, z) => at(Math.cos(a) * r, 0.05 + Math.sin(a) * r, z);
        f.blade(p, out(0.75, -0.25), out(2.7 - i * 0.2, -0.45), [0.5, 0.25], C.steel, 'SWORD');
        f.span(p, out(0.35, -0.2), out(0.8, -0.25), [0.25, 0.25], S.CAPSULE, C.dark, 'GRIP');
      }
    });
  }),
  part('wing-rotor', '回転翼', '背から伸びた軸で、四枚羽根が回り続ける', ON.BACK, (f) => {
    const p = pack(f);
    f.span(p, [0, 0, -0.1], [0, 0.7, -0.6], [0.25, 0.25], S.HEX, C.white, 'MAST');
    f.span(p, [0, 0.6, -0.6], [0, 2.1, -0.6], [0.25, 0.25], S.CYLINDER, C.dark, 'SHAFT');
    const q = f.vane(p, [0, 2, -0.6], [0, 3, -0.6], 0.09, turns(1.6));
    f.block(q, [0, 2.15, -0.6], [0.5, 0.25, 0.5], S.HEX, C.orange, 'HUB');
    round(4, (at) => {
      const move = ([x, y, z]) => [x, y, z - 0.6];
      f.span(q, move(at(0.2, 2.2)), move(at(2.5, 2.25)), [0.25, 0.25], S.BEVEL, C.white, 'BLADE');
    });
  }),

  // ---- tails
  part('tail-lizard', '尾', '四つの節がなめらかに揺れる、とげのある尾', ON.BACK, (f) => {
    const p = f.root([0.75, 0.75, 0.5], S.BEVEL, C.dark, 'RUMP');
    const at = [[0, -0.1, -0.2], [0, -0.45, -1], [0, -0.75, -1.85], [0, -0.75, -2.7], [0, -0.4, -3.5]];
    const links = f.chain(p, at, [0.18, 0.15, 0.12, 0.09], (i) => sways('z', 9, 0.5, 'time', { phase: i * 0.7, amp2: 4, freq2: 0.31 }));
    links.forEach((link, i) => {
      const w = [0.75, 0.75, 0.5, 0.25][i];
      f.span(link, mid(at[i], at[i + 1], -0.05), mid(at[i], at[i + 1], 1.05), [w, w], i === 3 ? S.CONE : S.HEX, C.white, 'TAIL');
      if (i < 3) f.blade(link, mid(at[i], at[i + 1], 0.35, [0, w * 0.35, 0]), mid(at[i], at[i + 1], 0.85, [0, w * 0.5 + 0.45, 0]), [0.25, 0.25], C.orange, 'SPIKE');
    });
  }),
  part('tail-scorpion', '蠍の尾', '頭の上まで反り返り、先端から撃つ。ニードルつき', ON.BACK, (f) => {
    const p = f.root([0.75, 0.75, 0.5], S.BEVEL, C.dark, 'RUMP');
    const at = [[0, 0, -0.2], [0, 0.35, -1.1], [0, 1.3, -1.7], [0, 2.4, -1.45], [0, 3.1, -0.55]];
    const links = f.chain(p, at, [0.17, 0.15, 0.13, 0.11], (i) => sways('x', 3, 0.4, 'time', { phase: i * 0.5 }));
    links.forEach((link, i) => f.span(link, mid(at[i], at[i + 1], 0.02), mid(at[i], at[i + 1], 0.95), [0.75 - i * 0.1, 0.5], S.BEVEL, i % 2 ? C.orange : C.white, 'SEGMENT'));
    f.block(links[3], [0, 3.15, -0.45], [0.75, 0.75, 0.75], S.SPHERE, C.dark, 'BULB');
    f.blade(links[3], [0, 3.35, -0.15], [0, 2.7, 0.75], [0.25, 0.25], C.steel, 'STING');
    const g = f.block(links[3], [0, 3.55, -0.3], [0.5, 0.25, 0.75], S.BEVEL, C.dark, 'GUN');
    f.plate(g, 4, EQUIP.NEEDLE, 0.4);
  }),
  part('tail-fox', '狐の尾', 'ふくらんだ三本の尾。先が白い', ON.BACK, (f) => {
    const p = f.root([0.75, 0.5, 0.5], S.BEVEL, C.dark, 'RUMP');
    for (const x of [-1, 0, 1]) {
      const from = [x * 0.2, 0, -0.2];
      const to = [x * 1.1, 1 + (x ? 0 : 0.4), -1.9];
      const q = f.vane(p, from, to, 0.08, sways('s', 9, 0.45, 'time', { phase: x * 1.3, amp2: 4 }));
      f.blade(q, from, mid(from, to, 0.85), [0.75, 0.75], C.orange, 'BRUSH');
      f.blade(q, mid(from, to, 0.55), mid(from, to, 1.15), [0.5, 0.5], C.white, 'TIP');
    }
  }),
  part('tail-wire', 'ワイヤーテール', '細い線の先に鋭い刃。走ると後ろへ伸びる', ON.BACK, (f) => {
    const p = f.root([0.5, 0.5, 0.5], S.HEX, C.dark, 'REEL');
    const at = [[0, 0, -0.2], [0, -0.3, -1.1], [0, -0.3, -2], [0, 0, -2.9], [0, 0.45, -3.6]];
    const links = f.chain(p, at, [0.06, 0.06, 0.05, 0.05], (i) => sways('s', 13, 0.6, 'speed', { phase: i * 0.8, amp2: 6, freq2: 0.37 }));
    links.forEach((link, i) => f.span(link, at[i], at[i + 1], [0.25, 0.25], S.CAPSULE, C.dark, 'WIRE'));
    f.blade(links[3], [0, 0.25, -3.3], [0, 1.1, -4.5], [0.25, 0.75], C.orange, 'BLADE');
    f.block(links[3], [0, 0.35, -3.45], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'LAMP');
  }),
  part('tail-fish', '尾びれ', '左右に水をかく、二股の大きなひれ', ON.BACK, (f) => {
    const p = f.root([0.75, 0.75, 0.5], S.CAPSULE, C.dark, 'RUMP');
    const [a, b] = f.chain(p, [[0, 0, -0.2], [0, 0, -1.2], [0, 0, -2.2]], [0.16, 0.12], (i) => sways('z', 13, 0.7, 'speed', { phase: i * 1, amp2: 5 }));
    f.span(a, [0, 0, -0.1], [0, 0, -1.25], [0.5, 0.75], S.FRUSTUM, C.white, 'PEDUNCLE');
    f.blade(b, [0, 0, -1.05], [0, 1.5, -2.6], [0.25, 0.75], C.orange, 'LOBE');
    f.blade(b, [0, 0, -1.05], [0, -1.3, -2.5], [0.25, 0.75], C.orange, 'LOBE');
    f.blade(a, [0, 0.3, -0.4], [0, 0.95, -1.1], [0.25, 0.5], C.white, 'DORSAL');
  }),
  part('tail-peacock', '孔雀の尾', '敵をロックすると、扇のように大きく開く', ON.BACK, (f) => {
    const p = f.root([0.75, 0.5, 0.5], S.BEVEL, C.dark, 'RUMP');
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) / 3;
      const from = [x * 0.2, 0.1, -0.2];
      const to = [x * 0.5, 2.3 - Math.abs(x) * 0.2, -1.6];
      const q = f.vane(p, from, to, 0.05, opens('z', -x * 46, 'aim'), 80);
      f.blade(q, from, to, [0.25, 0.25], i % 2 ? C.teal : C.blue, 'PLUME');
    }
    f.block(p, [0, 0.2, -0.1], [0.5, 0.5, 0.5], S.OCTA, C.orange, 'CREST');
  }),

  // ---- cloth
  part('cape-cloak', 'マント', '背を覆う三段の布。走ると大きくなびく', ON.BACK, (f) => {
    const p = f.root([1.5, 0.25, 0.25], S.BEVEL, C.dark, 'YOKE');
    both((s, at) => f.block(p, at(0.7, 0.05, 0), [0.5, 0.5, 0.5], S.OCTA, C.yellow, 'CLASP'));
    const at = [[0, 0, -0.15], [0, -1.1, -0.35], [0, -2.2, -0.65], [0, -3.3, -1]];
    const links = f.chain(p, at, [0.06, 0.05, 0.05], (i) => sways('x', 9, 0.6, 'speed', { phase: i * 0.8, offsetGain: 1.1, amp2: 3 }));
    links.forEach((link, i) => {
      const w = 1.75 + i * 0.5;
      f.span(link, mid(at[i], at[i + 1], -0.03), mid(at[i], at[i + 1], 1.03), [w, 0.25], S.BEVEL, C.red, 'CLOTH');
    });
    f.span(links[2], mid(at[2], at[3], 0.98), mid(at[2], at[3], 1.12), [2.75, 0.25], S.BEVEL, C.yellow, 'HEM');
  }),
  part('cape-scarf', 'マフラー', '首から流れる二本の帯。速いほど真後ろへ', ON.BACK, (f) => {
    const p = f.root([1, 0.5, 0.25], S.BEVEL, C.red, 'KNOT');
    both((s, at) => {
      const run = [[0.25, 0, -0.1], [0.4, -0.35, -0.95], [0.5, -0.55, -1.85], [0.45, -0.6, -2.8]].map((q) => at(...q));
      const links = f.chain(p, run, [0.05, 0.05, 0.05], (i) => sways('s', 12, 0.9, 'speed', { phase: i * 0.9 + s, offsetGain: 0.6, amp2: 5 }));
      links.forEach((link, i) => f.span(link, run[i], run[i + 1], [0.5, 0.25], S.BEVEL, i === 2 ? C.white : C.red, 'SCARF', [0, 1, 0]));
    });
  }),
  part('cape-banner', '旗指物', '背中に立てた旗。風で布がはためく', ON.BACK, (f) => {
    const p = f.root([0.5, 0.75, 0.25], S.BEVEL, C.dark, 'SOCKET');
    f.span(p, [0, -0.1, -0.2], [0, 3.6, -0.35], [0.25, 0.25], S.CYLINDER, C.brown, 'POLE');
    f.span(p, [0, 3.5, -0.35], [0, 3.5, -1.5], [0.25, 0.25], S.CYLINDER, C.brown, 'ARM');
    const at = [[0, 2.35, -0.4], [0, 2.35, -0.95], [0, 2.35, -1.55]];
    const links = f.chain(p, at, [0.04, 0.04], (i) => sways('z', 12, 1.1, 'time', { phase: i }));
    links.forEach((link, i) => f.block(link, [0, 2.35, -0.68 - i * 0.58], [0.25, 2, 0.75], S.BEVEL, i ? C.white : C.red, 'FLAG'));
    f.block(p, [0, 3.7, -0.35], [0.25, 0.25, 0.25], S.OCTA, C.yellow, 'FINIAL');
  }),
  part('cape-ribbon', '大きなリボン', '背中で結んだ蝶結び。端がふわりと垂れる', ON.BACK, (f) => {
    const p = f.root([0.5, 0.5, 0.25], S.BEVEL, C.pink, 'KNOT');
    both((s, at) => {
      f.blade(p, at(0.1, 0.05, -0.1), at(1.5, 0.75, -0.35), [0.75, 0.5], C.pink, 'LOOP');
      f.blade(p, at(0.1, 0, -0.1), at(1.45, -0.1, -0.3), [0.75, 0.5], C.pink, 'LOOP');
      const q = f.vane(p, at(0.15, -0.15, -0.1), at(0.7, -1.7, -0.5), 0.05, sways('s', 8, 0.6, 'speed', { phase: s, amp2: 4, offsetGain: 0.5 }));
      f.blade(q, at(0.1, -0.1, -0.1), at(0.85, -2.1, -0.6), [0.5, 0.25], C.pink, 'TAIL');
    });
    f.block(p, [0, 0, -0.2], [0.25, 0.5, 0.25], S.BEVEL, C.white, 'BAND');
  }, { own: true }),
];
