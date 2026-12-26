import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  EQUIP, ON, barrel, opens, part, sways, turns,
} from './Kit.js';

// Weapons that look like the weapon they are, with the plate already on them.
//
// Everything points along +Z whatever it is stuck to. One that is held hangs
// under a hand and its root is the grip; one that is carried stands on top.

const LIE = [90, 0, 0];
const grip = (f) => f.root([0.25, 0.5, 0.5], S.BEVEL, C.dark, 'GRIP');
const tube = (f, on, z, w, long, color, label, y = 0, x = 0, shape = S.CYLINDER) => (
  f.block(on, [x, y, z], [w, long, w], shape, color, label, LIE)
);

export const WEAPONS = [
  // ---- held
  part('gun-rifle', '長距離ライフル', '照準器つきの長い銃。スナイパーのプレートつき', ON.UNDER, (f) => {
    const p = grip(f);
    f.block(p, [0, 0.05, 0.35], [0.25, 0.5, 1.25], S.BEVEL, C.white, 'RECEIVER');
    tube(f, p, 1.9, 0.25, 2.25, C.dark, 'BARREL', 0.08);
    const m = tube(f, p, 3.05, 0.5, 0.5, C.orange, 'MUZZLE', 0.08, 0, S.HEX);
    f.block(p, [0, -0.02, -0.7], [0.25, 0.5, 0.75], S.WEDGE, C.white, 'STOCK');
    tube(f, p, 0.45, 0.25, 0.75, C.dark, 'SCOPE', 0.42);
    f.block(p, [0, 0.42, 0.85], [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'LENS');
    f.plate(m, 2, EQUIP.SNIPER, 0.4);
  }),
  part('gun-magnum', '大型拳銃', '太い銃身の回転式。マグナムのプレートつき', ON.UNDER, (f) => {
    const p = grip(f);
    f.block(p, [0, 0.05, 0.35], [0.25, 0.5, 0.75], S.BEVEL, C.steel, 'FRAME');
    tube(f, p, 0.4, 0.75, 0.5, C.dark, 'CYLINDER', 0.02, 0, S.HEX);
    const b = f.block(p, [0, 0.1, 1.25], [0.5, 0.5, 1.25], S.BEVEL, C.white, 'BARREL');
    f.block(p, [0, 0.4, 1.7], [0.25, 0.25, 0.25], S.WEDGE, C.orange, 'SIGHT', [0, 180, 0]);
    f.blade(p, [0, 0.25, -0.05], [0, 0.55, -0.35], [0.25, 0.25], C.orange, 'HAMMER');
    f.plate(b, 4, EQUIP.MAGNUM, 0.4);
  }),
  part('gun-gatling', '六連ガトリング', '撃つと六本の銃身が回る', ON.UNDER, (f) => {
    const p = grip(f);
    const body = f.block(p, [0, -0.1, 0.35], [0.75, 0.75, 1], S.BEVEL, C.white, 'BODY');
    f.block(p, [0.5, -0.2, 0.2], [0.5, 0.75, 0.75], S.CAPSULE, C.dark, 'DRUM', [0, 0, 90]);
    const q = f.vane(body, [0, -0.1, 0.8], [0, -0.1, 2], 0.1, turns(2.4, 'recoil'));
    barrel(6, (at) => {
      const [x, y] = at(0.24);
      tube(f, q, 1.75, 0.25, 1.75, C.steel, 'BARREL', y - 0.1, x);
    });
    for (const z of [1.2, 2.35]) tube(f, q, z, 0.75, 0.25, C.orange, 'CLAMP', -0.1);
    f.plate(body, 4, EQUIP.GATLING, 0.5);
  }),
  part('gun-shotgun', '二連散弾銃', '横に並んだ太い銃身。撃つと前床が動く', ON.UNDER, (f) => {
    const p = grip(f);
    const body = f.block(p, [0, 0.05, 0.35], [0.5, 0.5, 1], S.BEVEL, C.dark, 'RECEIVER');
    both((s, at) => tube(f, body, 1.6, 0.25, 1.75, C.steel, 'BARREL', 0.12, s * 0.15));
    const pump = f.block(body, [0, -0.1, 1.35], [0.5, 0.25, 0.75], S.BEVEL, C.orange, 'PUMP');
    f.plate(pump, 5, EQUIP.KICKBACK, 0.3);
    f.block(p, [0, -0.02, -0.65], [0.25, 0.5, 0.75], S.WEDGE, C.orange, 'STOCK');
    f.plate(body, 4, EQUIP.SHOT, 0.5);
  }),
  part('gun-bow', '大弓', '撃つと弓がしなる。チャージのプレートつき', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.75, 0.25], S.CAPSULE, C.dark, 'GRIP');
    const nock = f.block(p, [0, 0, 0.25], [0.25, 0.25, 0.5], S.HEX, C.orange, 'REST');
    for (const s of [1, -1]) {
      const q = f.vane(p, [0, s * 0.3, 0.05], [0, s * 2, 0], 0.07, opens('x', s * -14, 'recoil'));
      f.blade(q, [0, s * 0.1, 0.1], [0, s * 1.6, 0.5], [0.25, 0.75], C.white, 'LIMB');
      f.blade(q, [0, s * 1.15, 0.5], [0, s * 2.5, -0.45], [0.25, 0.5], C.orange, 'NOCK');
      f.blade(p, [0, s * 2.45, -0.4], [0, s * -0.1, -1.05], [0.25, 0.25], C.glow, 'STRING');
    }
    f.blade(p, [0, 0, -1.2], [0, 0, 1.5], [0.25, 0.25], C.orange, 'ARROW');
    f.plate(nock, 4, EQUIP.CHARGE, 0.4);
  }),
  part('gun-flamer', '火炎放射器', '火のともった筒先と、二本の燃料タンク', ON.UNDER, (f) => {
    const p = grip(f);
    f.block(p, [0, 0, 0.4], [0.5, 0.5, 1], S.BEVEL, C.white, 'BODY');
    both((s, at) => tube(f, p, 0.1, 0.5, 1, C.red, 'TANK', -0.35, s * 0.32, S.CAPSULE));
    tube(f, p, 1.4, 0.25, 1.25, C.dark, 'LANCE', 0.05);
    const m = f.block(p, [0, 0.05, 2.05], [0.75, 0.5, 0.75], S.FRUSTUM, C.dark, 'BELL', [-90, 0, 0]);
    f.block(p, [0, -0.28, 2], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'PILOT');
    f.plate(m, 3, EQUIP.FLAME, 0.4);
  }),
  part('gun-umbrella', '番傘', '敵をロックすると開く傘。シールドつき', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.75, 0.25], S.CAPSULE, C.dark, 'HANDLE');
    tube(f, p, 1.1, 0.25, 2.25, C.brown, 'SHAFT');
    const hub = f.block(p, [0, 0, 2.25], [0.5, 0.5, 0.25], S.HEX, C.dark, 'HUB', LIE);
    barrel(8, (at, out, i) => {
      const [bx, by] = out;
      const q = f.vane(p, [bx * 0.1, by * 0.1, 2.2], [bx * 0.4, by * 0.4, 0.6], 0.05, opens('x', 48, 'aim'), 80);
      f.blade(q, [bx * 0.1, by * 0.1, 2.25], [bx * 0.5, by * 0.5, 0.45], [0.75, 0.25], i % 2 ? C.white : C.red, 'PAPER', out);
    });
    f.plate(hub, 2, EQUIP.SHIELD, 0.4);
  }),
  part('blade-great', '大剣', '身の丈ほどの幅広い剣', ON.UNDER, (f) => {
    const p = f.root([0.25, 1, 0.25], S.CAPSULE, C.dark, 'GRIP');
    const guard = f.block(p, [0, 0, 0.35], [0.5, 1.25, 0.25], S.BEVEL, C.orange, 'GUARD');
    f.block(p, [0, 0, 1.7], [0.25, 0.75, 2.5], S.BEVEL, C.steel, 'BLADE');
    f.blade(p, [0, -0.02, 2.1], [0, 0, 4.1], [0.25, 0.75], C.steel, 'POINT', [0, 1, 0]);
    f.block(p, [0, 0, 1.55], [0.25, 0.25, 2], S.BEVEL, C.glow, 'FULLER');
    f.plate(guard, 4, EQUIP.BLADE, 0.6);
  }),
  part('blade-katana', '刀', 'ゆるく反った細身の刃', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.75], S.BEVEL, C.dark, 'TSUKA');
    const guard = f.block(p, [0, 0, 0.45], [0.75, 0.25, 0.75], S.CYLINDER, C.orange, 'TSUBA', LIE);
    f.span(p, [0, 0, 0.45], [0, 0.05, 1.75], [0.25, 0.25], S.BEVEL, C.steel, 'BLADE');
    f.span(p, [0, 0.04, 1.65], [0, 0.22, 2.8], [0.25, 0.25], S.BEVEL, C.steel, 'BLADE');
    f.blade(p, [0, 0.12, 2.4], [0, 0.55, 3.7], [0.25, 0.25], C.steel, 'KISSAKI');
    f.plate(guard, 2, EQUIP.BLADE, 0.4);
  }),
  part('blade-scythe', '大鎌', '長い柄の先に、内へ曲がる刃。ウェーブつき', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.75], S.CYLINDER, C.dark, 'GRIP');
    f.block(p, [0, 0, 0.9], [0.25, 4, 0.25], S.CYLINDER, C.dark, 'SNATH', LIE);
    const head = f.block(p, [0, 0, 2.8], [0.5, 0.75, 0.5], S.BEVEL, C.orange, 'HEEL');
    f.blade(p, [0, -0.1, 2.75], [0, 1.9, 3.15], [0.25, 0.75], C.steel, 'BLADE');
    f.blade(p, [0, 1.2, 3.15], [0, 2.6, 1.95], [0.25, 0.5], C.steel, 'BLADE');
    f.blade(p, [0, 2.2, 2.5], [0, 2.5, 0.75], [0.25, 0.25], C.steel, 'BLADE');
    f.blade(p, [0, 0, 2.7], [0, -0.8, 3], [0.25, 0.25], C.steel, 'SPIKE');
    f.plate(head, 4, EQUIP.WAVE, 0.5);
  }),
  part('blade-lance', '突撃槍', '円錐の槍。勢いをつけて突く', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.75], S.CYLINDER, C.dark, 'GRIP');
    f.block(p, [0, 0, -0.9], [0.25, 1.25, 0.25], S.CYLINDER, C.dark, 'BUTT', LIE);
    const cup = f.block(p, [0, 0, 0.6], [1.25, 0.5, 1.25], S.FRUSTUM, C.orange, 'VAMPLATE', LIE);
    f.span(p, [0, 0, 0.6], [0, 0, 4], [0.75, 0.75], S.CONE, C.white, 'LANCE');
    for (const [z, w] of [[1.3, 0.75], [2.1, 0.5]]) f.block(p, [0, 0, z], [w, 0.25, w], S.HEX, C.dark, 'BAND', LIE);
    f.plate(cup, 2, EQUIP.LANCE, 0.6);
  }),
  part('blade-hammer', '大槌', '後ろで噴射する鉄の塊。地面ごと叩く', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.75], S.CYLINDER, C.dark, 'GRIP');
    f.block(p, [0, 0, 1], [0.25, 3, 0.25], S.CYLINDER, C.dark, 'HAFT', LIE);
    const head = f.block(p, [0, 0, 2.7], [1, 2, 1], S.HEX, C.white, 'HEAD');
    for (const y of [1, -1]) f.block(head, [0, y, 2.7], [1.25, 0.5, 1.25], S.BEVEL, y > 0 ? C.orange : C.steel, 'FACE');
    f.block(head, [0, 1.35, 2.7], [0.5, 0.25, 0.5], S.FRUSTUM, C.glow, 'JET');
    f.plate(head, 4, EQUIP.HAMMER, 0.7);
  }),
  part('blade-axe', '両刃の斧', '半月の刃が二枚。中心が光る', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.75], S.CYLINDER, C.dark, 'GRIP');
    f.block(p, [0, 0, 0.9], [0.25, 3, 0.25], S.CYLINDER, C.brown, 'HAFT', LIE);
    const eye = f.block(p, [0, 0, 2.1], [0.5, 0.5, 0.75], S.BEVEL, C.orange, 'EYE');
    for (const s of [1, -1]) {
      f.span(p, [0, s * 0.1, 2.1], [0, s * 0.85, 2.1], [0.25, 0.75], S.FRUSTUM, C.white, 'CHEEK');
      f.blade(p, [0, s * 0.85, 1.15], [0, s * 0.85, 3.05], [0.25, 0.5], C.steel, 'EDGE');
    }
    f.blade(p, [0, 0, 2.2], [0, 0, 3.3], [0.25, 0.25], C.steel, 'SPIKE');
    f.plate(eye, 4, EQUIP.BLADE, 0.5);
  }),
  part('blade-flail', '鎖鉄球', '鎖の先でとげ玉が揺れる。ウィップつき', ON.UNDER, (f) => {
    const p = f.root([0.25, 0.25, 0.75], S.CYLINDER, C.dark, 'GRIP');
    const tip = f.block(p, [0, 0, 0.8], [0.25, 1, 0.25], S.CYLINDER, C.brown, 'HAFT', LIE);
    const at = [[0, 0, 1.3], [0, -0.45, 1.65], [0, -1, 1.8], [0, -1.6, 1.85]];
    const links = f.chain(p, at, [0.06, 0.06, 0.06], (i) => sways('s', 14, 0.7, 'stride', { phase: i * 0.7, amp2: 4, freq2: 0.4 }));
    links.forEach((link, i) => f.span(link, at[i], at[i + 1], [0.25, 0.25], S.CAPSULE, C.steel, 'LINK'));
    const ball = f.block(links[2], [0, -1.95, 1.88], [1, 1, 1], S.SPHERE, C.dark, 'BALL');
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) {
      f.span(ball, [x * 0.35, -1.95 + y * 0.35, 1.88 + z * 0.35], [x * 0.9, -1.95 + y * 0.9, 1.88 + z * 0.9], [0.25, 0.25], S.CONE, C.orange, 'SPIKE');
    }
    f.plate(tip, 2, EQUIP.WHIP, 0.3);
  }),
  part('blade-chainsaw', 'チェーンソー', '刃の輪が細かく震え続ける', ON.UNDER, (f) => {
    const p = grip(f);
    const body = f.block(p, [0, 0, 0.45], [0.5, 0.75, 0.75], S.BEVEL, C.orange, 'ENGINE');
    const bar = f.block(p, [0, 0, 1.9], [0.25, 0.5, 2.25], S.BEVEL, C.steel, 'BAR');
    f.plate(bar, 5, EQUIP.SHIVER, 0.3);
    for (let i = 0; i < 6; i++) {
      for (const s of [1, -1]) f.span(bar, [0, s * 0.15, 1 + i * 0.36], [0, s * 0.5, 1.12 + i * 0.36], [0.25, 0.25], S.CONE, C.dark, 'TOOTH');
    }
    f.span(p, [0.25, 0.4, 0.3], [-0.25, 0.4, 0.3], [0.25, 0.25], S.CAPSULE, C.dark, 'HANDLE');
    f.plate(body, 4, EQUIP.SAWRING, 0.4);
  }),

  // ---- carried
  part('gun-cannon', '肩の大砲', 'ふだんは立てて背負い、構えると前へ倒れる。レールガンつき', ON.TOP, (f) => {
    const p = f.root([0.75, 0.25, 0.75], S.BEVEL, C.dark, 'TURNTABLE');
    f.block(p, [0, 0.35, 0], [0.5, 0.5, 0.5], S.HEX, C.steel, 'TRUNNION', [0, 0, 90]);
    const q = f.stance(p, [0, 0.4, 0], [0, 1.4, 0], 0.13, EQUIP.RAILCANNON, [-20, 90]);
    f.block(q, [0, 0.35, 0], [0.75, 1, 0.75], S.BEVEL, C.white, 'BREECH');
    for (const x of [-0.25, 0.25]) f.block(q, [x, 2, 0], [0.25, 2.5, 0.5], S.BEVEL, C.dark, 'RAIL');
    for (const y of [1.2, 2, 2.8]) f.block(q, [0, y, 0], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'COIL');
    const m = f.block(q, [0, 3.2, 0], [0.75, 0.25, 0.75], S.BEVEL, C.orange, 'MUZZLE');
    f.plate(m, 2, EQUIP.RAILCANNON, 0.5);
  }),
  part('gun-pod', 'ミサイルポッド', '敵をロックすると蓋が開く箱', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 0.75], S.BEVEL, C.dark, 'MOUNT');
    const box = f.block(p, [0, 0.55, 0], [1.25, 1, 1.25], S.BEVEL, C.white, 'BOX');
    for (const [x, y] of [[-0.28, 0.32], [0.28, 0.32], [-0.28, 0.78], [0.28, 0.78]]) {
      f.span(box, [x, y, 0.45], [x, y, 0.85], [0.5, 0.5], S.CONE, C.red, 'WARHEAD');
    }
    const lid = f.block(box, [0, 0.55, 0.95], [1.25, 1, 0.25], S.BEVEL, C.orange, 'LID');
    f.plate(lid, 4, EQUIP.HATCH, 0.3);
    f.plate(box, 2, EQUIP.MISSILE, 0.5);
  }),
  part('gun-mortar', '迫撃砲', '斜め上を向いた三本の筒。バラージつき', ON.TOP, (f) => {
    const p = f.root([1.25, 0.25, 1], S.BEVEL, C.dark, 'BASE');
    for (const x of [-0.42, 0, 0.42]) f.span(p, [x, 0.05, -0.25], [x, 1.35, 0.45], [0.5, 0.5], S.CYLINDER, x ? C.white : C.orange, 'TUBE');
    for (const x of [-0.42, 0, 0.42]) f.span(p, [x, 1.2, 0.36], [x, 1.42, 0.5], [0.25, 0.25], S.CYLINDER, C.black, 'BORE');
    const bar = f.block(p, [0, 0.6, 0.3], [1.5, 0.25, 0.25], S.BEVEL, C.dark, 'CLAMP');
    f.plate(bar, 4, EQUIP.BARRAGE, 0.3);
  }),
  part('gun-sentry', '旋回砲塔', '台の上でゆっくり首を振る二連砲。バーストつき', ON.TOP, (f) => {
    const p = f.root([1, 0.25, 1], S.HEX, C.dark, 'RING');
    const q = f.vane(p, [0, 0.1, 0], [0, 1, 0], 0.12, sways('y', 26, 0.16));
    f.block(q, [0, 0.45, 0], [1, 0.75, 1], S.DOME, C.white, 'TURRET');
    both((s, at) => tube(f, q, 0.95, 0.25, 1.25, C.dark, 'BARREL', 0.45, s * 0.22));
    f.block(q, [0, 0.45, 0.45], [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
    const box = f.block(q, [0, 0.4, -0.5], [0.75, 0.5, 0.5], S.BEVEL, C.orange, 'MAGAZINE');
    f.plate(box, 2, EQUIP.BURST, 0.4);
  }),
  part('gun-fist', '飛ぶ拳の発射台', '大きな拳を乗せた台。ロケットパンチつき', ON.TOP, (f) => {
    const p = f.root([0.5, 0.25, 1], S.BEVEL, C.dark, 'RAIL');
    const arm = tube(f, p, -0.15, 0.75, 1.25, C.white, 'SLEEVE', 0.5);
    f.block(arm, [0, 0.5, -0.85], [0.5, 0.5, 0.25], S.FRUSTUM, C.glow, 'JET', [-90, 0, 0]);
    const fist = f.block(arm, [0, 0.5, 0.85], [1, 1, 0.75], S.BEVEL, C.red, 'FIST');
    for (let i = 0; i < 4; i++) f.block(fist, [-0.36 + i * 0.24, 0.55, 1.28], [0.25, 0.75, 0.25], S.BEVEL, C.dark, 'KNUCKLE');
    f.block(arm, [0, 0.5, 0.38], [1, 0.25, 1], S.CYLINDER, C.dark, 'CUFF', LIE);
    f.plate(fist, 2, EQUIP.FIST, 0.5);
  }),
];
