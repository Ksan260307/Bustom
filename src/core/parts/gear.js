import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  EQUIP, ON, barrel, opens, part, round, sways, turns, wheel,
} from './Kit.js';

// What pushes a machine along, and the machinery that hangs off one. A good
// half of these come with the plate that does what they look like they do.

const LIE = [90, 0, 0];
const pack = (f, size = [0.75, 0.75, 0.25]) => f.root(size, S.BEVEL, C.dark, 'PACK');
/** A nozzle pointing at the ground behind, and what comes out of it. */
const nozzle = (f, on, [x, y, z], w = 0.5) => {
  // The wide end of one is the end it starts from.
  f.span(on, [x, y - w * 0.8, z - w * 0.35], [x, y, z], [w, w], S.FRUSTUM, C.steel, 'NOZZLE');
  f.span(on, [x, y - w * 0.45, z - w * 0.2], [x, y - w * 1.6, z - w * 0.7], [0.25, 0.25], S.OCTA, C.glow, 'FLAME');
};

export const GEAR = [
  // ---- thrust
  part('jet-twin', '双発ブースター', '縦に並ぶ二本の噴射器。ブーストのプレートつき', ON.BACK, (f) => {
    const p = pack(f);
    both((s, at) => {
      f.block(p, at(0.48, 0.1, -0.35), [0.5, 1.5, 0.75], S.BEVEL, C.white, 'POD');
      f.block(p, at(0.48, 0.92, -0.35), [0.5, 0.25, 0.5], S.WEDGE, C.orange, 'INTAKE');
      nozzle(f, p, at(0.48, -0.6, -0.4), 0.75);
    });
    f.plate(p, 5, EQUIP.BOOST, 0.5);
  }),
  part('jet-rocket', '大型ロケット', '一本の太いロケット。オーバーブーストつき', ON.BACK, (f) => {
    const p = pack(f, [0.5, 1, 0.25]);
    f.block(p, [0, 0.2, -0.65], [1, 2.5, 1], S.CYLINDER, C.white, 'BODY');
    f.span(p, [0, 1.4, -0.65], [0, 2.3, -0.65], [1, 1], S.CONE, C.orange, 'NOSE');
    for (const a of [0.8, 2.35, 3.95, 5.5]) {
      const [x, z] = [Math.sin(a), Math.cos(a)];
      f.span(p, [x * 0.45, -0.35, z * 0.45 - 0.65], [x * 1.05, -1.25, z * 1.05 - 0.65], [0.25, 0.5], S.WEDGE, C.orange, 'FIN');
    }
    f.span(p, [0, -1.5, -0.65], [0, -0.95, -0.65], [1, 1], S.FRUSTUM, C.steel, 'NOZZLE');
    f.span(p, [0, -1.15, -0.65], [0, -1.9, -0.65], [0.5, 0.5], S.OCTA, C.glow, 'FLAME');
    f.plate(p, 4, EQUIP.OVERBOOST, 0.5);
  }),
  part('jet-gimbal', '首振りノズル', '推力の向きに合わせて首を振る噴射口', ON.BACK, (f) => {
    const p = pack(f, [1.25, 0.5, 0.25]);
    both((s, at) => {
      f.block(p, at(0.45, 0, -0.25), [0.75, 0.75, 0.75], S.SPHERE, C.dark, 'GIMBAL');
      const q = f.vane(p, at(0.45, 0, -0.25), at(0.55, -1, -0.8), 0.1, opens('x', 38, 'thrust'));
      f.span(q, at(0.45, -0.05, -0.28), at(0.56, -0.75, -0.65), [0.75, 0.75], S.FRUSTUM, C.white, 'SHROUD');
      f.span(q, at(0.62, -1.15, -0.88), at(0.55, -0.65, -0.6), [0.75, 0.75], S.FRUSTUM, C.orange, 'BELL');
      f.span(q, at(0.55, -0.8, -0.67), at(0.67, -1.65, -1.15), [0.25, 0.25], S.OCTA, C.glow, 'FLAME');
    });
  }),
  part('jet-hover', 'ホバースカート', '足もとを囲む裾。地面から浮いて滑る。フロートつき', ON.UNDER, (f) => {
    const p = f.root([1.25, 0.25, 1.25], S.HEX, C.dark, 'COLLAR');
    round(8, (at, out, i) => f.span(p, at(0.55, 0.05), at(1.35, -0.8), [1, 0.25], S.BEVEL, i % 2 ? C.white : C.orange, 'SKIRT', out));
    f.block(p, [0, -0.75, 0], [2.25, 0.25, 2.25], S.TORUS, C.dark, 'CUSHION');
    f.block(p, [0, -0.55, 0], [1.25, 0.25, 1.25], S.CYLINDER, C.glow, 'DOWNWASH');
    f.plate(p, 3, EQUIP.FLOAT, 0.5);
  }),
  part('jet-vernier', '姿勢制御スラスター', '四方を向いた小さな噴射口。サイドステップつき', ON.SIDE, (f) => {
    const p = f.root([0.25, 0.5, 0.5], S.BEVEL, C.dark, 'MOUNT');
    const box = f.block(p, [0.3, 0, 0], [0.5, 0.5, 0.5], S.BEVEL, C.white, 'BLOCK');
    for (const [y, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      f.span(box, [0.35, y * 0.2, z * 0.2], [0.45, y * 0.65, z * 0.65], [0.5, 0.5], S.DISH, C.steel, 'JET');
    }
    f.span(box, [0.45, 0, 0], [0.85, 0, 0], [0.5, 0.5], S.DISH, C.orange, 'JET');
    f.plate(box, 0, EQUIP.SIDESTEP, 0.4);
  }),
  part('jet-tanks', '増槽', '左右に抱えた細長い燃料タンク。エナジータンクつき', ON.BACK, (f) => {
    const p = pack(f, [0.75, 0.5, 0.25]);
    both((s, at) => {
      f.span(p, at(0.2, 0, -0.1), at(0.8, -0.1, -0.35), [0.25, 0.5], S.BEVEL, C.dark, 'PYLON');
      f.span(p, at(0.95, 1.1, -0.35), at(0.95, -1.5, -0.65), [0.75, 0.75], S.CAPSULE, C.white, 'TANK');
      f.span(p, at(0.95, 0.35, -0.44), at(0.95, 0.1, -0.47), [0.75, 0.75], S.HEX, C.orange, 'BAND');
    });
    f.plate(p, 5, EQUIP.TANK, 0.5);
  }),
  part('jet-fan', 'ダクトファン', '輪の中でプロペラが回る。左右に一基ずつ', ON.SIDE, (f) => {
    const p = f.root([0.25, 0.5, 0.75], S.BEVEL, C.dark, 'PYLON');
    f.span(p, [0, 0, 0], [0.6, 0.05, 0], [0.25, 0.5], S.BEVEL, C.dark, 'SPAR');
    f.block(p, [1.35, 0.05, 0], [2, 0.5, 2], S.TORUS, C.white, 'DUCT');
    f.span(p, [0.5, -0.1, 0], [2.2, -0.1, 0], [0.25, 0.25], S.BEVEL, C.dark, 'STRUT');
    const q = f.vane(p, [1.35, -0.1, 0], [1.35, 1, 0], 0.08, turns(2.2));
    round(3, (at) => {
      const move = ([x, y, z]) => [x + 1.35, y + 0.1, z];
      f.span(q, move(at(0.1, 0)), move(at(0.72, 0)), [0.25, 0.25], S.BEVEL, C.orange, 'BLADE', [0, 1, 0]);
    });
    f.block(q, [1.35, 0.15, 0], [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'HUB');
  }),
  part('jet-ion', 'イオンリング', '光る輪が三つ、だんだん小さく並ぶ', ON.BACK, (f) => {
    const p = pack(f, [0.5, 0.5, 0.25]);
    f.span(p, [0, 0, 0], [0, -0.15, -1.6], [0.25, 0.25], S.CYLINDER, C.dark, 'CORE');
    [1.5, 1.25, 0.75].forEach((w, i) => {
      const z = -0.5 - i * 0.5;
      const q = f.block(p, [0, -0.05 - i * 0.05, z], [w, 0.25, w], S.TORUS, i === 1 ? C.glow : C.white, 'RING', LIE);
      if (i !== 1) f.plate(q, 2, EQUIP.THROB, 0.3);
    });
    f.block(p, [0, -0.15, -1.75], [0.25, 0.25, 0.5], S.OCTA, C.glow, 'PLUME');
  }),

  // ---- machinery
  part('gear-dish', 'レーダー皿', '受信皿がぐるぐる回って周りを見張る', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'BASE');
    f.span(p, [0, 0, 0], [0, 0.7, 0], [0.25, 0.25], S.CYLINDER, C.steel, 'MAST');
    const q = f.vane(p, [0, 0.6, 0], [0, 2, 0], 0.08, turns(0.35));
    f.block(q, [0, 1.15, 0.15], [1.5, 0.5, 1.25], S.DISH, C.white, 'DISH', [70, 0, 0]);
    f.span(q, [0, 1.1, 0.2], [0, 1.35, 0.95], [0.25, 0.25], S.CAPSULE, C.dark, 'FEED');
    f.block(q, [0, 1.38, 1], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'HORN');
  }),
  part('gear-gyro', '三重ジャイロ', '三つの輪がそれぞれ別の向きに回る', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'BASE');
    f.span(p, [0, 0, 0], [0, 0.35, 0], [0.25, 0.25], S.HEX, C.steel, 'POST');
    const c = [0, 1.2, 0];
    const a = f.vane(p, c, [0, 2, 0], 0.05, turns(0.3));
    f.block(a, c, [1.75, 0.25, 1.75], S.TORUS, C.white, 'RING', [0, 0, 90]);
    const b = f.vane(a, c, [1, 1.2, 0], 0.05, turns(0.45));
    f.block(b, c, [1.25, 0.25, 1.25], S.TORUS, C.orange, 'RING', LIE);
    const d = f.vane(b, c, [0, 1.2, 1], 0.05, turns(0.6));
    f.block(d, c, [0.75, 0.25, 0.75], S.TORUS, C.steel, 'RING');
    const core = f.block(d, c, [0.5, 0.5, 0.5], S.OCTA, C.glow, 'CORE');
    f.plate(core, 2, EQUIP.GYRO, 0.3);
  }),
  part('gear-engine', '八気筒エンジン', '左右のピストンが順番に動く。むき出しの機関', ON.TOP, (f) => {
    const p = f.root([0.75, 0.5, 2], S.BEVEL, C.dark, 'BLOCK');
    // A bank a side on a plate each, four heads riding on the first of them.
    // One plate a head was a third of everything a machine may carry.
    both((s, at) => {
      let bank = p;
      for (let i = 0; i < 4; i++) {
        const z = -0.72 + i * 0.48;
        const head = f.span(bank, at(0.25, 0.25, z), at(0.75, 0.75, z), [0.4, 0.4], S.CYLINDER, i % 2 ? C.steel : C.orange, 'PISTON');
        if (!i) { bank = head; f.plate(head, 2, EQUIP.PISTON, 0.3, { spin: { rpm: s > 0 ? 70 : 88 } }); }
      }
    });
    f.block(p, [0, 0.45, 0], [0.5, 0.5, 1], S.BEVEL, C.white, 'BLOWER');
    f.block(p, [0, 0.8, 0.15], [0.5, 0.25, 0.5], S.WEDGE, C.orange, 'SCOOP', [0, 180, 0]);
  }),
  part('gear-dynamo', '発電機', '羽根車が回る筒。エコブーストつき', ON.BACK, (f) => {
    const p = pack(f, [1, 0.75, 0.25]);
    f.block(p, [0, 0, -0.45], [1.25, 0.75, 1.25], S.CYLINDER, C.white, 'CASE', LIE);
    f.block(p, [0, 0, -0.8], [1.25, 0.25, 1.25], S.TORUS, C.dark, 'RIM', LIE);
    const q = f.vane(p, [0, 0, -0.6], [0, 0, -2], 0.1, turns(0.9));
    barrel(5, (at) => f.blade(q, at(0.05, -0.88), at(0.55, -0.88), [0.25, 0.25], C.orange, 'VANE'));
    f.block(q, [0, 0, -0.9], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'CORE');
    f.plate(p, 2, EQUIP.ECOBOOST, 0.4);
  }),
  part('gear-barrier', 'バリア発生器', '三本の柱が光る玉を支える。自動バリアつき', ON.TOP, (f) => {
    const p = f.root([1, 0.25, 1], S.HEX, C.dark, 'BASE');
    round(3, (at) => {
      f.blade(p, at(0.4, 0), at(0.85, 0.9), [0.25, 0.25], C.white, 'PYLON');
      f.blade(p, at(0.85, 0.75), at(0.4, 1.5), [0.25, 0.25], C.white, 'PRONG');
    });
    const orb = f.block(p, [0, 0.85, 0], [0.75, 0.75, 0.75], S.SPHERE, C.glow, 'ORB');
    f.plate(orb, 2, EQUIP.BOB, 0.3);
    f.plate(p, 3, EQUIP.AUTOBARRIER, 0.5);
  }),
  part('gear-medic', '修理アーム', '背中から伸びた細い手が、ずっと機体を直している', ON.BACK, (f) => {
    const p = pack(f, [0.75, 0.5, 0.5]);
    f.block(p, [0, 0.32, -0.05], [0.5, 0.25, 0.25], S.CROSS, C.green, 'CROSS', LIE);
    both((s, at) => {
      const run = [[0.3, 0.1, -0.2], [0.95, 0.85, -0.7], [1.2, 1.1, 0.25], [0.95, 0.75, 0.75]].map((q) => at(...q));
      const links = f.chain(p, run, [0.07, 0.06, 0.05], (i) => sways('s', 10 + i * 5, 0.5 + i * 0.35, 'time', { phase: i * 1.7 + s, amp2: 6, freq2: 1.7 }));
      links.forEach((link, i) => f.span(link, run[i], run[i + 1], [0.25, 0.25], S.CAPSULE, i === 1 ? C.white : C.dark, 'LINK'));
      f.block(links[2], run[3], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'TORCH');
    });
    f.plate(p, 5, EQUIP.MENDER, 0.4);
  }),
  part('gear-search', 'サーチライト', '首を振りながら前を照らす灯り', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'BASE');
    const q = f.vane(p, [0, 0.1, 0], [0, 1, 0], 0.08, sways('y', 32, 0.14));
    both((s, at) => f.span(q, at(0.4, 0.15, 0), at(0.4, 0.85, 0), [0.25, 0.25], S.BEVEL, C.dark, 'YOKE'));
    const can = f.block(q, [0, 0.75, 0.05], [0.75, 0.75, 0.75], S.CYLINDER, C.white, 'CAN', LIE);
    const lens = f.block(can, [0, 0.75, 0.45], [0.75, 0.25, 0.75], S.CYLINDER, C.glow, 'LENS', LIE);
    f.plate(lens, 2, EQUIP.LAMP, 0.5);
    f.block(can, [0, 1.12, 0.35], [0.75, 0.25, 0.5], S.BEVEL, C.orange, 'HOOD');
  }),
  part('gear-siren', '回転灯', '赤い灯りがぐるぐる回る', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.CYLINDER, C.dark, 'BASE');
    const dome = f.block(p, [0, 0.4, 0], [0.5, 0.75, 0.5], S.CAPSULE, C.red, 'GLASS');
    const q = f.vane(p, [0, 0.35, 0], [0, 1, 0], 0.05, turns(0.8));
    f.block(q, [0, 0.4, 0.2], [0.25, 0.5, 0.25], S.BEVEL, C.glow, 'MIRROR');
    f.plate(dome, 2, EQUIP.BEACON, 0.3);
    for (const s of [1, -1]) f.span(p, [s * 0.4, 0.05, 0], [s * 0.4, 0.9, 0], [0.25, 0.25], S.CAPSULE, C.steel, 'GUARD');
    f.span(p, [0.4, 0.88, 0], [-0.4, 0.88, 0], [0.25, 0.25], S.CAPSULE, C.steel, 'GUARD');
  }),
  part('gear-stack', '煙突', '太い排気筒が二本。煙を吐き続ける', ON.BACK, (f) => {
    const p = pack(f, [1.25, 0.5, 0.25]);
    both((s, at) => {
      f.span(p, at(0.42, -0.1, -0.2), at(0.42, 0.3, -0.45), [0.5, 0.5], S.CAPSULE, C.dark, 'ELBOW');
      const pipe = f.span(p, at(0.42, 0.2, -0.42), at(0.42, 2, -0.6), [0.5, 0.5], S.CYLINDER, C.steel, 'STACK');
      const lip = f.span(pipe, at(0.42, 1.9, -0.59), at(0.42, 2.2, -0.62), [0.75, 0.75], S.FRUSTUM, C.orange, 'LIP');
      f.plate(lip, 2, EQUIP.SMOKER, 0.3);
      f.span(pipe, at(0.42, 0.8, -0.48), at(0.42, 1, -0.5), [0.75, 0.75], S.HEX, C.dark, 'CLAMP');
    });
  }),
  part('gear-solar', '太陽電池パネル', '走ると畳み、止まると左右に広がる。ソーラーつき', ON.BACK, (f) => {
    const p = pack(f, [0.5, 0.75, 0.25]);
    both((s, at) => {
      const q = f.vane(p, at(0.2, 0.2, -0.15), at(1.5, 0.5, -0.35), 0.07, opens('y', s * 55, 'speed'), 75);
      f.span(q, at(0.2, 0.2, -0.15), at(2.9, 0.85, -0.5), [0.25, 0.25], S.CYLINDER, C.steel, 'BOOM');
      for (let i = 0; i < 3; i++) {
        f.block(q, at(0.85 + i * 0.8, 0.37 + i * 0.19, -0.3 - i * 0.1), [0.75, 1.25, 0.25], S.BEVEL, C.blue, 'PANEL', [0, s * 8, s * 13.5]);
      }
    });
    f.plate(p, 5, EQUIP.SOLAR, 0.4);
  }),
  part('gear-gravity', '重力環', '傾いた輪が宙に浮いて回る。グラビティつき', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.HEX, C.dark, 'BASE');
    f.block(p, [0, 0.3, 0], [0.5, 0.5, 0.5], S.PYRAMID, C.white, 'EMITTER');
    const orb = f.block(p, [0, 1.15, 0], [0.5, 0.5, 0.5], S.SPHERE, C.black, 'MASS');
    f.plate(orb, 2, EQUIP.BOB, 0.3);
    const q = f.vane(p, [0, 1.15, 0], [0.35, 2.1, 0.1], 0.05, turns(0.4));
    f.block(q, [0, 1.15, 0], [1.75, 0.25, 1.75], S.TORUS, C.violet, 'RING', [6, 0, -20]);
    for (const s of [1, -1]) f.block(q, [s * 0.75, 1.15 + s * 0.27, 0], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'NODE');
    f.plate(p, 3, EQUIP.GRAVITY, 0.4);
  }),
  part('gear-winch', '歯車の機関', '大小三つの歯車がかみ合って回る', ON.SIDE, (f) => {
    const p = f.root([0.25, 1.25, 1.5], S.BEVEL, C.dark, 'PLATE');
    for (const [y, z, r, n, dir, c] of [[-0.1, -0.35, 0.6, 8, 1, C.orange], [0.42, 0.42, 0.38, 6, -1, C.steel], [-0.5, 0.5, 0.3, 5, -1, C.white]]) {
      const q = f.vane(p, [0.05, y, z], [1, y, z], 0.07, { ...turns(0.35 * dir * (0.6 / r)) });
      f.block(q, [0.3, y, z], [r * 2 - 0.1, 0.25, r * 2 - 0.1].map((v) => Math.max(0.25, Math.round(v * 4) / 4)), S.CYLINDER, c, 'GEAR', [0, 0, 90]);
      wheel(n, (at) => {
        const [x, ty, tz] = at(r);
        f.block(q, [0.3 + x, y + ty, z + tz], [0.25, 0.25, 0.25], S.BEVEL, c, 'TOOTH', [(-Math.atan2(ty, tz) * 180) / Math.PI, 0, 0]);
      });
    }
    f.block(p, [0.45, -0.1, -0.35], [0.25, 0.25, 0.25], S.HEX, C.glow, 'AXLE', [0, 0, 90]);
  }),
];
