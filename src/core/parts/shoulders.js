import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import { BONE, EQUIP } from '../constants.js';
import {
  ON, opens, part, sways, turns, wheel,
} from './Kit.js';

// Drawn for the +X side: out along +X, over the arm, which hangs below.

const socket = (f, h = 0.75, d = 0.75) => f.root([0.25, h, d], S.BEVEL, C.dark, 'SOCKET');

export const SHOULDERS = [
  part('shoulder-round', '丸肩', 'なめらかな半球。どんな機体にもなじむ', ON.SIDE, (f) => {
    const p = socket(f);
    const ball = f.block(p, [0.5, 0.05, 0], [1.25, 1.25, 1.25], S.SPHERE, C.white, 'PAULDRON');
    f.block(ball, [0.5, -0.2, 0], [1.5, 0.25, 1.5], S.CYLINDER, C.orange, 'RIM');
    f.block(ball, [0.98, 0.2, 0], [0.25, 0.5, 0.5], S.HEX, C.dark, 'BOSS', [0, 0, 72]);
  }),
  part('shoulder-box', '角肩', '四角い装甲に、前を向く灯り', ON.SIDE, (f) => {
    const p = socket(f);
    const box = f.block(p, [0.55, 0.1, 0], [1, 1, 1.25], S.BEVEL, C.white, 'PAULDRON');
    f.block(box, [0.6, 0.62, 0], [0.75, 0.25, 1.5], S.BEVEL, C.orange, 'CAP');
    f.block(box, [0.6, 0.2, 0.62], [0.5, 0.25, 0.25], S.BEVEL, C.glow, 'LAMP');
    f.block(box, [1.02, 0, 0], [0.25, 0.75, 0.75], S.BEVEL, C.dark, 'PANEL');
  }),
  part('shoulder-spike', 'とげ肩', '体当たりが似合う五本のとげ', ON.SIDE, (f) => {
    const p = socket(f);
    const ball = f.block(p, [0.45, 0.05, 0], [1.25, 1, 1.25], S.SPHERE, C.dark, 'PAULDRON');
    [[1, 0.35, 0], [0.65, 1, 0.2], [0.35, 0.75, 1], [0.35, 0.75, -1], [1, 0.05, -0.75]].forEach(([x, y, z], i) => {
      const k = 1 / Math.hypot(x, y, z);
      const out = (r) => [0.45 + x * k * r, 0.05 + y * k * r, z * k * r];
      f.span(ball, out(0.4), out(1.35 - (i > 1 ? 0.2 : 0)), [0.5, 0.5], S.CONE, i ? C.white : C.orange, 'SPIKE');
    });
  }),
  part('shoulder-sode', '大袖', '四段の板を綴じた武者の袖。腕の上で揺れる', ON.SIDE, (f) => {
    const p = socket(f, 0.5);
    const hang = f.vane(p, [0.2, 0.15, 0], [0.6, -1, 0], 0.07, sways('z', 5, 1, 'stride'));
    for (let i = 0; i < 4; i++) {
      const [x, y] = [0.28 + i * 0.13, 0.25 - i * 0.42];
      f.span(hang, [x, y, 0], [x + 0.18, y - 0.5, 0], [0.25, 1.25], S.BEVEL, i === 3 ? C.orange : C.white, 'LAME');
    }
    f.blade(p, [0.05, 0.45, 0.6], [0.35, 0.45, -0.75], [0.5, 0.25], C.dark, 'CROWN', [0, 1, 0]);
  }, { sit: 'square' }),
  part('shoulder-wing', '翼肩', '外へ跳ね上がる三枚の刃', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.35, 0, 0], [0.75, 0.75, 0.75], S.SPHERE, C.dark, 'BALL');
    f.blade(p, [0.1, 0.1, 0.2], [1.75, 1.15, -0.25], [0.25, 0.75], C.white, 'BLADE');
    f.blade(p, [0.15, 0, 0.1], [1.6, 0.4, -0.45], [0.25, 0.75], C.white, 'BLADE');
    f.blade(p, [0.2, 0, 0.1], [1.25, -0.35, -0.5], [0.25, 0.5], C.orange, 'BLADE');
  }),
  part('shoulder-fang', '牙肩', '上へ反り返る一本の大牙', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.4, 0, 0], [0.75, 0.75, 1], S.BEVEL, C.dark, 'PAULDRON');
    f.span(p, [0.35, 0.05, 0], [0.95, 0.45, 0], [0.5, 0.75], S.HEX, C.white, 'TUSK');
    f.span(p, [0.88, 0.3, 0], [0.95, 1.6, 0.05], [0.5, 0.5], S.CONE, C.white, 'TUSK');
    f.span(p, [0.45, 0.12, 0], [0.62, 0.24, 0], [0.75, 0.75], S.HEX, C.orange, 'BAND');
  }),
  part('shoulder-shield', '肩盾', '腕の外を覆う縦長の板。守りの見た目に', ON.SIDE, (f) => {
    const p = socket(f, 0.5, 0.5);
    f.span(p, [0.05, 0, 0], [0.7, 0, 0], [0.25, 0.25], S.HEX, C.steel, 'ARM');
    const slab = f.block(p, [0.75, -0.3, 0], [0.25, 1.75, 1.25], S.BEVEL, C.white, 'SHIELD');
    f.blade(slab, [0.86, 0.95, 0], [0.86, -1.6, 0], [0.75, 0.25], C.white, 'KEEL', [1, 0, 0]);
    f.blade(slab, [0.95, 0.35, 0], [0.95, -0.9, 0], [0.5, 0.25], C.orange, 'CREST', [1, 0, 0]);
    f.block(slab, [0.98, -0.2, 0], [0.25, 0.5, 0.25], S.OCTA, C.glow, 'JEWEL');
  }),
  part('shoulder-dragon', '竜の肩', '肩から前をにらむ竜の首。撃つと吠える', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.4, 0, -0.1], [0.75, 0.75, 1], S.BEVEL, C.dark, 'NECK');
    f.blade(p, [0.5, 0.4, -0.75], [0.5, 0.15, 1.35], [0.75, 0.5], C.white, 'BROW', [0, 1, 0]);
    const jaw = f.vane(p, [0.5, -0.2, 0.1], [0.5, -0.25, 1], 0.08, opens('x', 32, 'recoil'));
    f.blade(jaw, [0.5, -0.15, -0.1], [0.5, -0.2, 1.1], [0.5, 0.25], C.white, 'JAW', [0, 1, 0]);
    [0.22, 0.78].forEach((x) => {
      f.block(p, [x, 0.28, 0.4], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(p, [x, 0.35, 0], [x + (x > 0.5 ? 0.25 : -0.05), 0.95, -1.1], [0.25, 0.25], C.orange, 'HORN');
    });
  }),
  part('shoulder-tier', '段々肩', '外へ下る三段の板', ON.SIDE, (f) => {
    const p = socket(f);
    for (let i = 0; i < 3; i++) {
      f.block(p, [0.25 + i * 0.35, 0.3 - i * 0.28, 0], [0.75, 0.25, 1.5 - i * 0.25], S.BEVEL, i === 1 ? C.orange : C.white, 'LAME', [0, 0, -24]);
    }
    f.block(p, [0.35, -0.1, 0], [0.5, 0.5, 0.75], S.SPHERE, C.dark, 'BALL');
  }),
  part('shoulder-crystal', '水晶肩', '光る結晶が群れて生える', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.3, 0, 0], [0.75, 0.75, 1], S.BEVEL, C.dark, 'ROCK');
    [[1.0, 1.35, 0.1, 0], [1.5, 0.7, 0.35, 1], [1.45, 0.45, -0.55, 0], [0.45, 1.25, -0.6, 1], [0.6, 0.95, 0.75, 1]].forEach(([x, y, z, k]) => {
      f.blade(p, [0.25, 0, 0], [x, y, z], [0.5, 0.5], k ? C.white : C.glow, 'CRYSTAL');
    });
  }),
  part('shoulder-pipes', '排気管肩', '斜めに突き出す三本の筒', ON.SIDE, (f) => {
    const p = socket(f);
    const box = f.block(p, [0.45, 0, 0], [0.75, 0.75, 1.25], S.BEVEL, C.white, 'BLOCK');
    [-0.4, 0, 0.4].forEach((z, i) => {
      f.span(box, [0.5, 0.2, z], [0.85, 1.2 - i * 0.15, z - 0.25], [0.25, 0.25], S.HEX, C.steel, 'PIPE');
      f.span(box, [0.82, 1.1 - i * 0.15, z - 0.23], [0.9, 1.3 - i * 0.15, z - 0.29], [0.5, 0.5], S.TUBE, C.dark, 'MUFFLER');
    });
    f.block(box, [0.86, -0.02, 0], [0.25, 0.25, 1], S.BEVEL, C.orange, 'STRIPE');
  }, { sit: 'square' }),
  part('shoulder-lamp', '投光器肩', '二灯のライト。ロックした相手の方を向く', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.4, -0.1, 0], [0.75, 0.5, 1], S.BEVEL, C.white, 'PAULDRON');
    const yoke = f.limb(p, BONE.FACE, [[0.45, 0.2, 0], [0.45, 1.2, 0]], [0.1])[0];
    f.block(yoke, [0.45, 0.6, -0.1], [1, 0.5, 0.5], S.BEVEL, C.dark, 'HOUSING');
    [0.22, 0.7].forEach((x) => {
      f.block(yoke, [x, 0.6, 0.2], [0.5, 0.25, 0.5], S.CYLINDER, C.steel, 'BEZEL', [90, 0, 0]);
      f.block(yoke, [x, 0.6, 0.32], [0.25, 0.25, 0.25], S.CYLINDER, C.glow, 'LAMP', [90, 0, 0]);
    });
  }, { sit: 'square' }),
  part('shoulder-gear', '歯車肩', '歩くたびに回る大きな歯車', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.3, 0, 0], [0.5, 1, 1], S.BEVEL, C.dark, 'CASE');
    const cog = f.vane(p, [0.4, 0, 0], [1.4, 0, 0], 0.12, turns(0.5, 'stride'));
    f.block(cog, [0.68, 0, 0], [1.25, 0.25, 1.25], S.CYLINDER, C.orange, 'GEAR', [0, 0, 90]);
    wheel(8, (at) => f.span(cog, at(0.5, 0.68), at(0.85, 0.68), [0.25, 0.25], S.BEVEL, C.orange, 'TOOTH'));
    f.block(cog, [0.82, 0, 0], [0.5, 0.25, 0.5], S.HEX, C.steel, 'HUB', [0, 0, 90]);
  }),
  part('shoulder-flag', '旗', '背に立てる指物。三つに折れて風にはためく', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark);
    f.span(p, [0, 0, 0], [0, 3.1, 0], [0.25, 0.25], S.HEX, C.steel, 'POLE');
    f.span(p, [0, 2.95, 0.2], [0, 2.95, -1.0], [0.25, 0.25], S.HEX, C.steel, 'YARD');
    const links = f.chain(p, [[0, 2.1, -0.05], [0, 2.1, -0.5], [0, 2.1, -0.95], [0, 2.1, -1.5]], [0.04], (i) => ({
      amp: 9 + i * 4, freq: 1.1, phase: -i * 0.18,
    }), 60);
    links.forEach((b, i) => f.block(b, [0, 2.1, -0.32 - i * 0.45], [0.25, 1.5, 0.5], S.BEVEL, i === 1 ? C.orange : C.white, 'FLAG'));
  }, { sit: 'square' }),
  part('shoulder-bird', '肩の小鳥', '相棒。首をかしげてあちこちを見る', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.BEVEL, C.brown, 'PERCH');
    both((s, at) => f.span(p, at(0.1, 0.1, 0.05), at(0.1, 0.35, 0), [0.25, 0.25], S.CONE, C.orange, 'LEG'));
    f.block(p, [0, 0.55, 0], [0.5, 0.5, 0.75], S.SPHERE, C.yellow, 'BODY', [-25, 0, 0]);
    f.blade(p, [0, 0.55, -0.15], [0, 0.35, -0.85], [0.5, 0.25], C.orange, 'TAIL', [0, 1, 0]);
    both((s, at) => {
      const wing = f.vane(p, at(0.22, 0.65, 0.1), at(0.35, 0.4, -0.7), 0.04, opens('z', -70, 'air'), 90);
      f.blade(wing, at(0.25, 0.75, 0.2), at(0.35, 0.4, -0.65), [0.25, 0.5], C.orange, 'WING');
    });
    const head = f.limb(p, BONE.FACE, [[0, 0.7, 0.2], [0, 1.5, 0.2]], [0.06])[0];
    f.block(head, [0, 1.0, 0.25], [0.5, 0.5, 0.5], S.SPHERE, C.yellow, 'HEAD');
    f.span(head, [0, 0.98, 0.4], [0, 0.95, 0.72], [0.25, 0.25], S.CONE, C.orange, 'BEAK');
    both((s, at) => f.block(head, at(0.18, 1.06, 0.38), [0.25, 0.25, 0.25], S.OCTA, C.black, 'EYE'));
  }, { own: true, sit: 'square' }),
  part('shoulder-petal', '花びら肩', '五枚の花びら。ブーストで開く', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.35, 0, 0], [0.75, 0.75, 0.75], S.SPHERE, C.glow, 'PISTIL');
    wheel(5, (at, out, i) => {
      const leaf = f.vane(p, at(0.3, 0.2), at(0.6, 1), 0.05, opens(Math.abs(out[1]) > 0.5 ? 'z' : 'x', out[1] > 0.5 ? -40 : 40, 'boost'), 60);
      f.blade(leaf, at(0.3, 0.05), at(0.75, 1.25), [0.75, 0.25], i % 2 ? C.white : C.orange, 'PETAL', out);
    }, 0.25);
  }),
  part('shoulder-claw', '隠し爪', '折りたたんだ爪が、ロックオンで前へ振り出す', ON.SIDE, (f) => {
    const p = socket(f);
    f.block(p, [0.4, 0, 0], [0.75, 0.75, 1], S.BEVEL, C.white, 'PAULDRON');
    const arm = f.vane(p, [0.55, 0.35, -0.2], [0.55, 1.2, -0.9], 0.1, opens('x', -95, 'aim'), 120);
    f.span(arm, [0.55, 0.35, -0.2], [0.55, 1.1, -0.8], [0.25, 0.5], S.HEX, C.dark, 'ARM');
    const claw = f.vane(arm, [0.55, 1.05, -0.75], [0.55, 0.55, -1.6], 0.08, opens('x', -50, 'aim'), 120);
    [-0.2, 0.2].forEach((x) => f.blade(claw, [0.55 + x * 0.6, 1.2, -0.7], [0.55 + x * 1.5, 0, -1.6], [0.25, 0.5], C.orange, 'TALON'));
  }),
  part('shoulder-vernier', 'バーニア肩', '噴射口つき。ブーストのプレートも一枚付く', ON.SIDE, (f) => {
    const p = socket(f);
    const pod = f.block(p, [0.5, 0.1, 0], [0.75, 0.75, 1.25], S.BEVEL, C.white, 'POD');
    f.block(pod, [0.9, 0.1, 0.1], [0.25, 0.5, 1], S.BEVEL, C.orange, 'PANEL');
    f.span(pod, [0.5, 0.1, -0.55], [0.5, 0, -1.05], [0.75, 0.75], S.FRUSTUM, C.steel, 'BELL');
    const bell = f.span(pod, [0.5, 0.05, -0.85], [0.5, 0, -1.15], [0.5, 0.5], S.CYLINDER, C.dark, 'THROAT');
    f.plate(bell, 2, EQUIP.BOOST, 0.5);
    f.blade(pod, [0.55, 0.35, 0.5], [0.85, 1.25, -1], [0.25, 0.5], C.white, 'FIN');
  }, { sit: 'square' }),
  part('shoulder-lantern', '灯籠肩', '軒先に下げた灯りが、歩くと揺れる', ON.SIDE, (f) => {
    const p = socket(f, 0.5, 0.5);
    f.span(p, [0.05, 0.1, 0], [0.95, 0.25, 0], [0.25, 0.25], S.HEX, C.brown, 'BRACKET');
    const hang = f.vane(p, [0.85, 0.2, 0], [0.85, -0.8, 0], 0.04, sways('x', 10, 0.8, 'time', { amp2: 4, freq2: 0.5 }));
    f.block(hang, [0.85, -0.05, 0], [1, 0.25, 1], S.PYRAMID, C.black, 'ROOF');
    f.block(hang, [0.85, -0.42, 0], [0.5, 0.5, 0.5], S.BEVEL, C.yellow, 'FLAME');
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => f.span(hang, [0.85 + a * 0.27, -0.15, b * 0.27], [0.85 + a * 0.27, -0.7, b * 0.27], [0.25, 0.25], S.OCTA, C.brown, 'POST'));
    f.block(hang, [0.85, -0.75, 0], [0.75, 0.25, 0.75], S.BEVEL, C.black, 'FLOOR');
  }, { own: true, sit: 'square' }),
  part('shoulder-oni', '鬼瓦肩', '外をにらむ鬼の顔', ON.SIDE, (f) => {
    const p = socket(f);
    const face = f.block(p, [0.4, 0, 0], [0.75, 1, 1], S.BEVEL, C.white, 'FACE');
    f.block(face, [0.78, -0.02, 0], [0.25, 0.25, 0.25], S.SPHERE, C.white, 'NOSE');
    f.block(face, [0.7, -0.35, 0], [0.25, 0.25, 0.75], S.BEVEL, C.dark, 'MOUTH');
    [-1, 1].forEach((k) => {
      f.block(face, [0.75, 0.18, k * 0.25], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(face, [0.75, 0.3, k * 0.02], [0.78, 0.5, k * 0.55], [0.25, 0.25], C.orange, 'BROW');
      f.span(face, [0.45, 0.4, k * 0.3], [0.75, 1.1, k * 0.5], [0.25, 0.25], S.CONE, C.orange, 'HORN');
      f.blade(face, [0.8, -0.5, k * 0.25], [0.85, -0.05, k * 0.3], [0.25, 0.25], C.white, 'TUSK');
    });
  }),
];
