import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  ON, barrel, opens, part, round, sways, turns,
} from './Kit.js';

// Armour, and what goes on a body where the armour is not.

export const BODY = [
  part('body-prow', '胸の装甲', '胸を尖らせる重ね張り。真ん中に光る吸気口', ON.FRONT, (f) => {
    const p = f.root([1, 1, 0.25], S.BEVEL, C.dark);
    f.blade(p, [0, 0.8, 0.1], [0, -0.95, 0.5], [1, 0.5], C.white, 'PROW');
    f.block(p, [0, -0.02, 0.5], [0.25, 0.5, 0.25], S.OCTA, C.glow, 'VENT');
    both((s, at) => {
      f.blade(p, at(0.05, 0.7, 0.25), at(1.15, -0.25, 0.1), [0.75, 0.25], C.white, 'BREAST');
      f.blade(p, at(0.2, -0.3, 0.25), at(0.9, -0.95, 0), [0.5, 0.25], C.orange, 'RIB');
    });
  }),
  part('body-reactor', '炉心', '輪の中で三枚の羽根が回り続ける', ON.FRONT, (f) => {
    const p = f.root([1.25, 1.25, 0.25], S.BEVEL, C.dark);
    f.block(p, [0, 0, 0.2], [1.25, 0.25, 1.25], S.TORUS, C.white, 'RING', [90, 0, 0]);
    f.block(p, [0, 0, 0.12], [0.75, 0.25, 0.75], S.CYLINDER, C.glow, 'CORE', [90, 0, 0]);
    const rotor = f.vane(p, [0, 0, 0.1], [0, 0, 1], 0.08, turns(0.4));
    barrel(3, (at) => f.blade(rotor, at(0.05, 0.3), at(0.52, 0.3), [0.25, 0.25], C.orange, 'VANE'));
    barrel(4, (at) => f.block(p, at(0.72, 0.15), [0.25, 0.25, 0.25], S.HEX, C.steel, 'BOLT', [90, 0, 0]), 0.5);
  }),
  part('body-lion', '獣面の胸', 'たてがみのある顔。撃つと口を開けて吠える', ON.FRONT, (f) => {
    const p = f.root([1, 1, 0.25], S.BEVEL, C.dark);
    barrel(9, (at, out, i) => f.blade(p, at(0.35, 0.02), at(1.05, -0.02), [0.5, 0.25], i % 2 ? C.orange : C.yellow, 'MANE'), 0.5);
    const face = f.block(p, [0, 0.1, 0.25], [0.75, 0.75, 0.5], S.BEVEL, C.white, 'FACE');
    f.block(face, [0, 0, 0.55], [0.5, 0.25, 0.5], S.BEVEL, C.white, 'MUZZLE');
    f.block(face, [0, 0.12, 0.76], [0.25, 0.25, 0.25], S.OCTA, C.dark, 'NOSE');
    f.blade(face, [0, 0.5, 0.45], [0, 0.05, 0.7], [0.25, 0.25], C.white, 'BRIDGE');
    const jaw = f.vane(face, [0, -0.2, 0.2], [0, -0.25, 1], 0.07, opens('x', 30, 'recoil'));
    f.block(jaw, [0, -0.24, 0.45], [0.5, 0.25, 0.5], S.BEVEL, C.dark, 'JAW');
    both((s, at) => f.block(face, at(0.22, 0.25, 0.48), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE'));
  }),
  part('body-ribs', '肋骨', '胸を抱える三対の骨。中で光が脈打つ', ON.FRONT, (f) => {
    const p = f.root([0.5, 1.25, 0.25], S.BEVEL, C.dark);
    f.block(p, [0, 0.05, 0.12], [0.5, 0.75, 0.25], S.OCTA, C.glow, 'HEART');
    f.blade(p, [0, 0.75, 0.42], [0, -0.75, 0.42], [0.25, 0.25], C.white, 'STERNUM');
    both((s, at) => {
      for (let i = 0; i < 3; i++) {
        const y = 0.45 - i * 0.4;
        f.blade(p, at(0, y, 0.45), at(0.95 - i * 0.12, y + 0.12, 0.2), [0.25, 0.25], C.white, 'RIB');
        f.blade(p, at(0.75 - i * 0.12, y + 0.12, 0.3), at(0.95 - i * 0.14, y - 0.08, -0.4), [0.25, 0.25], C.white, 'RIB');
      }
    });
  }),
  part('body-bricks', '増加装甲', '面に貼る六枚の厚い板。正面でも側面でも', ON.FRONT, (f) => {
    const p = f.root([1.5, 1, 0.25], S.BEVEL, C.dark);
    for (let i = 0; i < 6; i++) {
      const [x, y] = [(i % 3) - 1, i < 3 ? 0.27 : -0.27];
      f.block(p, [x * 0.53, y, 0.2], [0.5, 0.5, 0.25], S.BEVEL, i === 1 || i === 5 ? C.orange : C.white, 'BRICK', [-10, 0, 0]);
    }
  }),
  part('body-muscle', '筋肉の胸板', '盛り上がった胸と、割れた腹', ON.FRONT, (f) => {
    const p = f.root([1.25, 1.5, 0.25], S.BEVEL, C.dark);
    both((s, at) => {
      f.block(p, at(0.42, 0.42, 0.15), [1, 0.75, 0.75], S.SPHERE, C.white, 'PEC', [0, 0, -12 * s]);
      for (let i = 0; i < 3; i++) {
        f.block(p, at(0.2, -0.05 - i * 0.28, 0.15), [0.5, 0.25, 0.25], S.CAPSULE, C.white, 'AB', [0, 0, 90]);
      }
      f.blade(p, at(0.62, 0.05, 0.1), at(0.42, -0.85, 0.12), [0.25, 0.25], C.orange, 'OBLIQUE');
    });
  }),
  part('body-speaker', 'スピーカー', '大きな振動板が二つ。鳴っているように震える', ON.FRONT, (f) => {
    const p = f.root([1.75, 1, 0.5], S.BEVEL, C.dark, 'CABINET');
    both((s, at) => {
      f.block(p, at(0.42, 0, 0.25), [0.75, 0.25, 0.75], S.TORUS, C.steel, 'RIM', [90, 0, 0]);
      const cone = f.vane(p, at(0.42, 0, 0.1), at(0.42, 0, 1), 0.07, sways('x', 3, 7, 'time', { amp2: 3, freq2: 1.9 }));
      f.block(cone, at(0.42, 0, 0.26), [0.5, 0.25, 0.5], S.CYLINDER, C.orange, 'CONE', [90, 0, 0]);
      f.block(cone, at(0.42, 0, 0.36), [0.25, 0.25, 0.25], S.SPHERE, C.dark, 'CAP');
    });
    f.block(p, [0, 0.62, 0], [1, 0.25, 0.25], S.BEVEL, C.white, 'HANDLE');
    f.block(p, [0, -0.35, 0.22], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'LAMP');
  }),
  part('body-cockpit', '操縦席', '前へ張り出した光る風防', ON.FRONT, (f) => {
    const p = f.root([1, 0.75, 0.25], S.BEVEL, C.dark);
    f.blade(p, [0, -0.2, -0.4], [0, -0.35, 1.3], [1, 0.5], C.white, 'NOSE', [0, 1, 0]);
    f.blade(p, [0, 0.25, -0.35], [0, -0.05, 1.05], [0.75, 0.75], C.glow, 'CANOPY', [0, 1, 0]);
    f.blade(p, [0, 0.55, -0.3], [0, 0, 1.05], [0.25, 0.25], C.white, 'FRAME', [0, 1, 0]);
    both((s, at) => f.blade(p, at(0.5, 0.15, -0.2), at(0.3, -0.2, 0.85), [0.25, 0.25], C.orange, 'SILL', [0, 1, 0]));
  }),
  part('body-heart', 'ハート', '胸に付ける大きなハート。とくんと跳ねる', ON.FRONT, (f) => {
    const p = f.root([0.5, 0.5, 0.25], S.BEVEL, C.dark);
    const beat = f.vane(p, [0, 0, 0.05], [0, 0, 1], 0.08, sways('y', 5, 1.1, 'time', { wave: 'pulse' }));
    both((s, at) => {
      f.block(beat, at(0.27, 0.25, 0.3), [0.75, 0.75, 0.5], S.SPHERE, C.pink, 'LOBE');
      f.span(beat, at(0.36, 0.25, 0.3), at(0, -0.62, 0.3), [0.5, 0.5], S.CAPSULE, C.pink, 'HEART');
    });
    f.block(beat, [0, -0.05, 0.3], [0.5, 0.5, 0.5], S.BEVEL, C.pink, 'HEART', [0, 0, 45]);
    f.block(beat, [-0.35, 0.4, 0.5], [0.25, 0.25, 0.25], S.SPHERE, C.white, 'SHINE');
  }, { own: true }),
  part('body-belt', 'チャンピオンベルト', '金の大皿と赤い宝石。勝った機体に', ON.FRONT, (f) => {
    const p = f.root([1.75, 0.5, 0.25], S.BEVEL, C.black, 'STRAP');
    f.block(p, [0, 0, 0.18], [1, 0.25, 0.75], S.CYLINDER, C.yellow, 'PLATE', [90, 0, 0]);
    f.block(p, [0, 0, 0.32], [0.5, 0.5, 0.25], S.OCTA, C.red, 'RUBY');
    both((s, at) => {
      f.block(p, at(0.72, 0, 0.16), [0.5, 0.25, 0.5], S.HEX, C.yellow, 'PLATE', [90, 0, 0]);
      f.blade(p, at(0.2, 0.3, 0.22), at(0.55, 0.55, 0.18), [0.25, 0.25], C.yellow, 'LAUREL');
      f.blade(p, at(0.2, -0.3, 0.22), at(0.55, -0.55, 0.18), [0.25, 0.25], C.yellow, 'LAUREL');
    });
  }, { own: true }),
  part('body-collar', '立て襟', '首の後ろまで囲む高い襟', ON.TOP, (f) => {
    const p = f.root([1, 0.25, 0.75], S.BEVEL, C.dark);
    f.blade(p, [0, -0.25, -0.3], [0, 1.25, -0.65], [1.25, 0.25], C.white, 'COLLAR');
    both((s, at) => {
      f.blade(p, at(0.45, -0.3, 0.1), at(0.95, 1.15, -0.35), [0.25, 1], C.white, 'COLLAR');
      f.blade(p, at(0.4, -0.05, 0.4), at(0.7, 0.55, 0.1), [0.25, 0.5], C.orange, 'LAPEL');
    });
  }),
  part('body-tasset', '前掛け', '腰の前に下げる長い板。歩くと揺れる', ON.FRONT, (f) => {
    const p = f.root([1, 0.25, 0.25], S.BEVEL, C.dark);
    const hang = f.vane(p, [0, -0.02, 0.1], [0, -1, 0.15], 0.07, sways('x', 7, 1, 'stride'));
    f.blade(hang, [0, 0.35, 0.15], [0, -1.9, 0.3], [1, 0.25], C.white, 'TASSET');
    f.blade(hang, [0, 0.05, 0.28], [0, -1.2, 0.38], [0.25, 0.25], C.orange, 'STRIPE');
    both((s, at) => f.blade(p, at(0.3, 0.15, 0.1), at(0.75, -0.85, 0.05), [0.5, 0.25], C.white, 'FAULD'));
  }),
  part('body-skirt', '開くスカート', '腰の下に八枚。ブーストで花のように開く', ON.UNDER, (f) => {
    const p = f.root([1, 0.25, 1], S.HEX, C.dark);
    round(8, (out, side, i) => {
      const leaf = f.vane(p, out(0.5, 0), out(0.75, -1), 0.05, opens('z', -38, 'boost'), 60);
      f.blade(leaf, out(0.38, 0.3), out(0.95, -1.35), [0.75, 0.25], i % 2 ? C.orange : C.white, 'PANEL', side);
    }, 0.5);
  }),
  part('body-hip', '腰の横垂れ', '二枚重ねの腿よろい。歩調に合わせて揺れる', ON.SIDE, (f) => {
    const p = f.root([0.25, 0.5, 0.75], S.BEVEL, C.dark);
    const top = f.vane(p, [0.12, 0.05, 0], [0.35, -1, 0], 0.07, sways('z', 5, 1, 'stride'));
    f.span(top, [0.15, 0.2, 0], [0.35, -0.55, 0], [0.25, 1.25], S.BEVEL, C.white, 'FAULD');
    const low = f.vane(top, [0.3, -0.45, 0], [0.45, -1.3, 0], 0.06, sways('z', 7, 1, 'stride', { phase: -0.1 }));
    f.blade(low, [0.25, 0, 0], [0.55, -1.75, 0], [0.25, 1.25], C.white, 'FAULD');
    f.blade(low, [0.42, -0.3, 0.05], [0.58, -1.35, 0.05], [0.25, 0.5], C.orange, 'STRIPE');
  }),
  part('body-rope', 'しめ縄', '太い縄に白い紙垂。神さまの機体に', ON.FRONT, (f) => {
    const p = f.root([0.5, 0.25, 0.25], S.BEVEL, C.brown);
    const at = [[-1.25, 0.35, -0.15], [-0.65, 0.05, 0.2], [0, -0.05, 0.3], [0.65, 0.05, 0.2], [1.25, 0.35, -0.15]];
    for (let i = 0; i < 4; i++) f.span(p, at[i], at[i + 1], [i % 3 ? 0.5 : 0.25, 0.5], S.CAPSULE, C.brown, 'ROPE');
    [-0.65, 0, 0.65].forEach((x, i) => {
      const strip = f.vane(p, [x, -0.1, 0.35], [x, -1, 0.35], 0.04, sways('x', 9, 0.7, 'time', { phase: i * 0.2 }));
      f.block(strip, [x - 0.08, -0.4, 0.35], [0.25, 0.25, 0.25], S.WEDGE, C.white, 'SHIDE');
      f.block(strip, [x + 0.08, -0.65, 0.35], [0.25, 0.25, 0.25], S.WEDGE, C.white, 'SHIDE', [0, 180, 0]);
      f.block(strip, [x - 0.08, -0.9, 0.35], [0.25, 0.25, 0.25], S.WEDGE, C.white, 'SHIDE');
    });
  }, { own: true }),
  part('body-spine', '背骨', '背中を下る四つの骨。体の動きに合わせてしなる', ON.BACK, (f) => {
    const p = f.root([0.5, 0.5, 0.25], S.BEVEL, C.dark);
    const links = f.chain(p, [[0, 0.1, -0.2], [0, -0.45, -0.3], [0, -1, -0.3], [0, -1.55, -0.2], [0, -2.1, -0.05]], [0.09, 0.08, 0.08, 0.07], (i) => ({
      amp: 3, freq: 1, source: 'stride', phase: -i * 0.1,
    }));
    links.forEach((b, i) => {
      const [y, z] = [-0.12 - i * 0.54, -0.28 - (i === 1 || i === 2 ? 0.05 : 0)];
      f.block(b, [0, y, z], [0.5, 0.5, 0.5], S.HEX, C.white, 'VERTEBRA');
      f.blade(b, [0, y - 0.05, z - 0.05], [0, y + 0.3, z - 0.8 + i * 0.1], [0.25, 0.25], i % 2 ? C.white : C.orange, 'SPINE');
    });
  }),
  part('body-shell', '甲羅', '背負う大きな甲羅。後ろを向けて耐える機体に', ON.BACK, (f) => {
    const p = f.root([1.5, 1.75, 0.25], S.BEVEL, C.dark);
    f.block(p, [0, 0, -0.45], [2.25, 0.75, 2.5], S.DOME, C.white, 'SHELL', [-90, 0, 0]);
    f.block(p, [0, 0, -0.18], [2.5, 0.25, 2.75], S.CYLINDER, C.dark, 'RIM', [90, 0, 0]);
    f.block(p, [0, 0, -0.75], [0.75, 0.25, 0.75], S.HEX, C.orange, 'SCUTE', [90, 0, 0]);
    barrel(6, (at, out) => f.block(p, at(0.75, -0.6), [0.5, 0.25, 0.5], S.HEX, C.orange, 'SCUTE', [90 + out[1] * 32, 0, 0]));
  }),
  part('body-quills', '針ねずみ', '背中の針。撃たれると逆立つ', ON.BACK, (f) => {
    const p = f.root([1.25, 1.5, 0.25], S.BEVEL, C.dark);
    for (let i = 0; i < 4; i++) {
      const y = 0.6 - i * 0.4;
      const row = f.vane(p, [0, y, -0.1], [0, y - 0.35, -1], 0.06, {
        ...opens('x', 42, 'damage'), amp2: 3, freq2: 0.6,
      }, 70);
      for (const x of i % 2 ? [-0.5, 0, 0.5] : [-0.28, 0.28]) {
        f.blade(row, [x, y + 0.05, 0], [x * 1.35, y - 0.55, -1.25], [0.25, 0.25], x === 0 ? C.orange : C.white, 'QUILL');
      }
    }
  }),
  part('body-louvre', '排熱口', 'ENが減るほど、三枚の羽根が開く', ON.BACK, (f) => {
    const p = f.root([1.25, 1.25, 0.25], S.BEVEL, C.dark);
    f.block(p, [0, 0, -0.1], [1, 1, 0.25], S.BEVEL, C.glow, 'HEAT');
    for (let i = 0; i < 3; i++) {
      const y = 0.38 - i * 0.38;
      const slat = f.vane(p, [0, y + 0.1, -0.2], [0, y - 0.6, -0.55], 0.05, opens('x', 50, 'energy'), 60);
      f.block(slat, [0, y, -0.28], [1.25, 0.25, 0.5], S.WEDGE, i === 1 ? C.orange : C.white, 'SLAT', [35, 0, 0]);
    }
  }),
  part('body-cargo', '貨物コンテナ', '縞の入った荷箱。着地の衝撃でふたが跳ねる', ON.BACK, (f) => {
    const p = f.root([1, 1, 0.25], S.BEVEL, C.dark);
    const box = f.block(p, [0, 0, -0.6], [1.75, 1.25, 1], S.BEVEL, C.orange, 'CRATE');
    f.block(box, [0, -0.02, -0.6], [0.5, 1.25, 1.25], S.BEVEL, C.dark, 'STRAP');
    const lid = f.vane(box, [0, 0.65, -0.15], [0, 0.7, -1], 0.06, opens('x', 45, 'landing'), 60);
    f.block(lid, [0, 0.72, -0.6], [1.75, 0.25, 1], S.BEVEL, C.white, 'LID');
    f.block(lid, [0, 0.62, -1.1], [0.25, 0.25, 0.25], S.BEVEL, C.steel, 'LATCH');
    both((s, at) => f.block(box, at(0.9, 0, -0.6), [0.25, 0.75, 0.75], S.BEVEL, C.white, 'PANEL'));
  }),
];
