import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  ON, opens, part, round, sways, turns,
} from './Kit.js';

// What goes on top of a head, or on anything else that wants finishing off.
// Each is one piece with a small pad under it, so that a pair is one click.

const pad = (f, w = 0.5, d = 0.5, color = C.dark) => f.root([w, 0.25, d], S.BEVEL, color, 'PAD');

export const HORNS = [
  part('horn-v', 'V字アンテナ', '額や胸に付ける定番の飾り', ON.TOP, (f) => {
    const p = pad(f);
    f.block(p, [0, 0.2, 0.12], [0.25, 0.5, 0.25], S.OCTA, C.glow, 'JEWEL');
    both((s, at) => {
      f.blade(p, at(0, 0.05, 0.1), at(1.15, 1.15, -0.15), [0.25, 0.25], C.orange, 'BLADE');
      f.blade(p, at(0.05, 0.05, 0), at(0.8, 0.45, -0.25), [0.25, 0.25], C.white, 'BLADE');
    });
  }),
  part('horn-one', '一本角', 'まっすぐ前へ突き出す角', ON.TOP, (f) => {
    const p = pad(f);
    f.span(p, [0, 0.1, -0.05], [0, 0.45, 0.25], [0.5, 0.5], S.HEX, C.dark, 'SOCKET');
    f.span(p, [0, 0.3, 0.12], [0, 1.55, 1.0], [0.5, 0.5], S.CONE, C.white, 'HORN');
    f.span(p, [0, 0.35, 0.16], [0, 0.55, 0.3], [0.5, 0.5], S.HEX, C.orange, 'RING');
  }),
  part('horn-bull', '牛の角', '横へ張り、先が上を向く', ON.TOP, (f) => {
    const p = pad(f, 0.75);
    both((s, at) => {
      f.span(p, at(0.1, 0.02, 0), at(0.8, 0.15, 0.05), [0.75, 0.75], S.FRUSTUM, C.dark, 'ROOT');
      f.span(p, at(0.65, 0.1, 0.05), at(1.3, 0.5, 0.2), [0.5, 0.5], S.FRUSTUM, C.white, 'HORN');
      f.span(p, at(1.2, 0.4, 0.17), at(1.35, 1.4, 0.55), [0.25, 0.25], S.CONE, C.white, 'POINT');
    });
  }),
  part('horn-ram', '羊の巻き角', '耳の横でぐるりと巻く', ON.TOP, (f) => {
    const p = pad(f, 0.75);
    const curl = [[0.3, 0.1, 0], [0.55, 0.35, -0.45], [0.75, 0, -0.85], [0.9, -0.5, -0.65], [1, -0.6, -0.1], [1.1, -0.25, 0.25]];
    both((s, at) => {
      for (let i = 0; i < 4; i++) {
        const w = i < 2 ? 0.75 : 0.5;
        f.span(p, at(...curl[i]), at(...curl[i + 1]), [w, w], S.FRUSTUM, i % 2 ? C.orange : C.white, 'CURL');
      }
      f.span(p, at(...curl[4]), at(...curl[5]), [0.25, 0.25], S.CONE, C.white, 'POINT');
    });
  }),
  part('horn-stag', '鹿の角', '枝分かれした大きな角', ON.TOP, (f) => {
    const p = pad(f);
    both((s, at) => {
      f.span(p, at(0.1, 0.05, 0), at(0.45, 0.75, -0.25), [0.25, 0.25], S.HEX, C.white, 'BEAM');
      f.blade(p, at(0.4, 0.6, -0.2), at(1.0, 1.85, -0.35), [0.25, 0.25], C.white, 'BEAM');
      f.blade(p, at(0.22, 0.3, -0.1), at(0.45, 0.75, 0.6), [0.25, 0.25], C.white, 'TINE');
      f.blade(p, at(0.5, 0.8, -0.22), at(1.15, 1.05, 0.2), [0.25, 0.25], C.white, 'TINE');
      f.blade(p, at(0.7, 1.2, -0.28), at(0.5, 1.95, 0.05), [0.25, 0.25], C.white, 'TINE');
    });
  }),
  part('horn-oni', '鬼の角', '短く太い二本。根元に金の輪', ON.TOP, (f) => {
    const p = pad(f, 0.75);
    both((s, at) => {
      f.span(p, at(0.24, 0, 0), at(0.28, 0.3, 0.05), [0.5, 0.5], S.HEX, C.yellow, 'RING');
      f.span(p, at(0.27, 0.2, 0.03), at(0.42, 1.1, 0.25), [0.5, 0.5], S.CONE, C.white, 'HORN');
    });
  }),
  part('horn-devil', '悪魔の角', '後ろへ流れてから跳ね上がる', ON.TOP, (f) => {
    const p = pad(f, 0.75);
    both((s, at) => {
      f.span(p, at(0.2, 0, 0.1), at(0.5, 0.5, -0.4), [0.75, 0.75], S.FRUSTUM, C.dark, 'HORN');
      f.span(p, at(0.45, 0.4, -0.25), at(0.75, 0.65, -1.0), [0.5, 0.5], S.FRUSTUM, C.dark, 'HORN');
      f.span(p, at(0.73, 0.55, -0.9), at(0.8, 1.45, -1.5), [0.25, 0.25], S.CONE, C.orange, 'POINT');
    });
  }),
  part('horn-mohawk', 'とさか', '前から後ろまで一列に並ぶ刃', ON.TOP, (f) => {
    const p = pad(f, 0.25, 1.5);
    [[0.55, 0.65, 0.95], [0.2, 0.95, 0.4], [-0.2, 1.05, -0.2], [-0.6, 0.85, -0.85], [-0.8, 0.45, -1.3]].forEach(([z, y, to], i) => {
      f.blade(p, [0, -0.05, z], [0, y, to], [0.25, 0.5], i % 2 ? C.white : C.orange, 'BLADE');
    });
  }),
  part('horn-moon', '三日月の前立て', '兜の正面に立てる大きな月', ON.TOP, (f) => {
    const p = pad(f, 0.5, 0.25);
    f.block(p, [0, 0.22, 0], [0.5, 0.5, 0.25], S.HEX, C.dark, 'BOSS', [90, 0, 0]);
    const arc = [[0, 0.1], [0.55, 0.22], [0.95, 0.65], [1.05, 1.2], [0.85, 1.8]];
    both((s, at) => {
      for (let i = 0; i < 3; i++) {
        const [a, b] = [arc[i], arc[i + 1]];
        f.span(p, at(a[0], a[1], 0), at(b[0], b[1], 0), [i ? 0.25 : 0.5, 0.25], S.BEVEL, C.yellow, 'MOON');
      }
      f.span(p, at(1.04, 1.1, 0), at(0.8, 1.9, 0), [0.25, 0.25], S.CONE, C.yellow, 'POINT');
    });
  }),
  part('horn-crown', '王冠', '五つの尖りに宝石。王様の機体に', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.CYLINDER, C.yellow, 'BAND');
    round(5, (out, side, i) => {
      f.blade(p, out(0.32, -0.05), out(0.5, 0.75), [0.5, 0.25], C.yellow, 'SPIKE', side);
      f.block(p, out(0.52, 0.78), [0.25, 0.25, 0.25], S.SPHERE, i % 2 ? C.red : C.glow, 'JEWEL');
    });
    f.block(p, [0, 0.2, 0], [0.5, 0.5, 0.5], S.DOME, C.red, 'VELVET');
  }, { own: true }),
  part('horn-halo', '天使の輪', '頭の上に浮いて、ゆっくり回る', ON.TOP, (f) => {
    const p = pad(f, 0.25, 0.25);
    const spin = f.vane(p, [0, 0.2, 0], [0, 1.2, 0], 0.04, turns(0.18));
    round(8, (out, side, i) => {
      const next = [Math.sin(((i + 1) / 8) * Math.PI * 2) * 0.75, 0.7, Math.cos(((i + 1) / 8) * Math.PI * 2) * 0.75];
      f.span(spin, out(0.75, 0.7), next, [0.25, 0.25], S.HEX, i % 4 ? C.yellow : C.glow, 'HALO');
    });
  }),
  part('horn-cat', '猫耳', 'ときどき、ぴくりと動く', ON.TOP, (f) => {
    const p = pad(f, 0.75);
    both((s, at) => {
      const ear = f.vane(p, at(0.32, 0.05, 0), at(0.42, 1, 0), 0.05, sways('s', 5, 0.35, 'time', { wave: 'noise', phase: s * 0.4 }));
      f.block(ear, at(0.4, 0.42, 0), [0.75, 0.75, 0.25], S.PRISM, C.white, 'EAR', [-6, 0, -14 * s]);
      f.block(ear, at(0.4, 0.36, 0.08), [0.5, 0.5, 0.25], S.PRISM, C.pink, 'INNER', [-6, 0, -14 * s]);
    });
  }),
  part('horn-rabbit', 'うさ耳', '走るとうしろへなびき、止まると立つ', ON.TOP, (f) => {
    const p = pad(f, 0.75);
    both((s, at) => {
      const low = f.vane(p, at(0.22, 0.05, 0), at(0.3, 1, 0), 0.06, opens('x', 30, 'speed'), 60);
      f.span(low, at(0.22, 0, 0), at(0.34, 1.0, 0), [0.5, 0.25], S.CAPSULE, C.white, 'EAR');
      const tip = f.vane(low, at(0.33, 0.95, 0), at(0.4, 1.9, -0.05), 0.05, opens('x', 40, 'speed'), 70);
      f.span(tip, at(0.33, 0.8, 0), at(0.42, 1.95, -0.05), [0.5, 0.25], S.CAPSULE, C.white, 'EAR');
      f.blade(tip, at(0.33, 0.85, 0.12), at(0.41, 1.75, 0.08), [0.25, 0.25], C.pink, 'INNER');
    });
  }),
  part('horn-feeler', '触角', '細い先が、行く先を探って揺れる', ON.TOP, (f) => {
    const p = pad(f);
    both((s, at) => {
      const low = f.vane(p, at(0.12, 0.1, 0.05), at(0.45, 0.9, 0.4), 0.04, sways('x', 8, 0.4, 'time', { phase: s * 0.2 }));
      f.blade(low, at(0.1, 0, 0), at(0.5, 1.05, 0.45), [0.25, 0.25], C.dark, 'FEELER');
      const tip = f.vane(low, at(0.47, 0.95, 0.42), at(0.7, 1.25, 1.2), 0.04, sways('s', 14, 0.6, 'time', { phase: s * 0.25 }));
      f.blade(tip, at(0.45, 0.9, 0.38), at(0.78, 1.3, 1.45), [0.25, 0.25], C.dark, 'FEELER');
      f.block(tip, at(0.78, 1.3, 1.45), [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'TIP');
    });
  }),
  part('horn-whip', 'ムチアンテナ', '長くしなる一本。止まったあとも揺れ残る', ON.TOP, (f) => {
    const p = pad(f, 0.25, 0.25);
    f.block(p, [0, 0.2, 0], [0.25, 0.25, 0.25], S.HEX, C.steel, 'SPRING');
    const links = f.chain(p, [[0, 0.2, 0], [0, 1.0, -0.05], [0, 1.8, -0.15], [0, 2.7, -0.3]], [0.05, 0.04, 0.04], (i) => ({
      axis: 'x', amp: 4 + i * 2, freq: 0.7, phase: -i * 0.12,
    }));
    links.forEach((b, i) => f.span(b, [0, 0.2 + i * 0.8, -0.03 * i], [0, 1.05 + i * 0.85, -0.05 - i * 0.12], [0.25, 0.25], i < 2 ? S.HEX : S.CONE, C.dark, 'AERIAL'));
    f.block(links[1], [0, 1.75, -0.13], [0.25, 0.25, 0.25], S.SPHERE, C.orange, 'BEAD');
  }),
  part('horn-ribbon', 'リボン', '大きな蝶結び。端が風に流れる', ON.TOP, (f) => {
    const p = pad(f, 0.25, 0.25, C.pink);
    f.block(p, [0, 0.3, 0.02], [0.25, 0.5, 0.25], S.BEVEL, C.pink, 'KNOT');
    both((s, at) => {
      f.blade(p, at(0, 0.3, 0), at(1.1, 0.55, -0.05), [0.75, 0.25], C.pink, 'LOOP', [0, 0, 1]);
      const end = f.vane(p, at(0.08, 0.2, -0.05), at(0.4, -0.5, -0.4), 0.04, sways('x', 10, 0.7, 'time', { phase: s * 0.15 }));
      f.blade(end, at(0.02, 0.35, 0), at(0.6, -0.85, -0.55), [0.5, 0.25], C.pink, 'TAIL');
    });
  }, { own: true }),
  part('horn-topknot', 'ちょんまげ', '頭の上に折り返した髷', ON.TOP, (f) => {
    const p = pad(f, 0.5, 0.75, C.black);
    f.span(p, [0, 0.05, -0.2], [0, 0.25, -0.5], [0.5, 0.5], S.FRUSTUM, C.black, 'HAIR');
    f.span(p, [0, 0.2, -0.4], [0, 0.32, -0.58], [0.25, 0.25], S.HEX, C.white, 'CORD');
    const bun = f.vane(p, [0, 0.32, -0.5], [0, 0.36, 0.4], 0.05, sways('x', 3, 1, 'stride'));
    f.span(bun, [0, 0.32, -0.75], [0, 0.33, 0.25], [0.25, 0.25], S.CAPSULE, C.black, 'KNOT');
    f.blade(bun, [0, 0.33, 0], [0, 0.3, 0.65], [0.5, 0.25], C.black, 'BRUSH', [0, 1, 0]);
  }, { own: true }),
  part('horn-ponytail', 'ポニーテール', '動きに合わせて大きく揺れる長い髪', ON.BACK, (f) => {
    const p = f.root([0.5, 0.5, 0.25], S.BEVEL, C.dark, 'PAD');
    f.span(p, [0, 0, -0.05], [0, 0.2, -0.4], [0.5, 0.5], S.HEX, C.orange, 'BAND');
    const links = f.chain(p, [[0, 0.15, -0.3], [0, 0.05, -0.95], [0, -0.75, -1.4], [0, -1.7, -1.55]], [0.07, 0.06, 0.05], (i) => ({
      amp: 7 + i * 4, freq: 1, source: 'speed', phase: -i * 0.13,
    }), 60);
    f.blade(links[0], [0, 0.15, -0.15], [0, -0.1, -1.35], [0.75, 0.5], C.white, 'HAIR', [0, 1, 0]);
    f.blade(links[1], [0, 0.25, -0.8], [0, -1.05, -1.55], [0.75, 0.5], C.white, 'HAIR');
    f.blade(links[2], [0, -0.5, -1.25], [0, -2.1, -1.6], [0.5, 0.25], C.white, 'HAIR');
  }),
  part('horn-wreath', '花かんむり', '五色の花をぐるりと編んだ輪', ON.TOP, (f) => {
    const p = f.root([1, 0.25, 1], S.TORUS, C.green, 'VINE');
    const petals = [C.pink, C.yellow, C.white, C.violet, C.red];
    round(5, (out, side, i) => {
      f.block(p, out(0.45, 0.08), [0.5, 0.25, 0.5], S.CROSS, petals[i], 'FLOWER', [side[2] * 25, i * 72, -side[0] * 25]);
      f.block(p, out(0.47, 0.18), [0.25, 0.25, 0.25], S.SPHERE, petals[(i + 1) % 5], 'HEART');
    });
  }, { own: true }),
  part('horn-flame', '炎のたてがみ', 'ゆらめく炎。ブーストで燃え上がる', ON.TOP, (f) => {
    const p = pad(f, 0.5, 1);
    [[0.35, 0.7, 0], [0.05, 1.15, 0], [-0.3, 1.45, 0], [0, 0.8, 0.28], [0, 0.8, -0.28], [-0.55, 1.0, 0]].forEach(([z, y, x], i) => {
      const lick = f.vane(p, [x * 0.6, 0, z], [x * 1.4, 1, z - 0.4], 0.05, {
        ...sways('x', 14, 0, 'boost'), amp: 22, offsetGain: 0.9, amp2: 0,
      });
      f.blade(lick, [x * 0.5, -0.1, z + 0.05], [x * 1.6, y, z - 0.35 - y * 0.35], [0.5, 0.5], i % 3 === 0 ? C.yellow : i % 3 === 1 ? C.orange : C.red, 'FLAME');
    });
  }, { own: true }),
];
