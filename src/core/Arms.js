// ============================================================
//  Arms : the last twenty-nine guns, and what kinds of gun there are.
//
//  The first twenty-one are in constants.js with the reasons for every one of
//  their numbers beside them. These are the same kind of row, and each does
//  one thing that none of the others does. How is game/Tricks.js, by `act`;
//  the numbers it is done with are under the same name.
//
//  What they have in common with each other and with everything before them:
//
//    - none of them follows anybody about. Bits fly to where they were told
//      and stay there, a bomb sticks to whoever it hit;
//    - none is any good for being held down: one press, one of it;
//    - each has something that beats it, and it can be seen coming.
//
//  `damage` is what one of it does to somebody it gets to, and everything
//  else an act does is a multiple of that, so whatever makes a round worth
//  more makes all of it worth more.
// ============================================================

/** What kinds there are, in the order they are shown. */
export const WEAPON_GROUPS = [
  { id: 'gun', label: '撃つ', note: '弾や光をまっすぐ撃つ' },
  { id: 'melee', label: '斬る・殴る', note: '近づいて当てる' },
  { id: 'bomb', label: '爆発', note: '投げる、転がす、置く。爆風が当たる' },
  { id: 'wide', label: '広い範囲', note: '一度に広くなぎ払う' },
  { id: 'deploy', label: '置く・守る', note: '場に残って働く。身を守る' },
  { id: 'status', label: '効果', note: '遅くする、止める、背後へ飛ぶ' },
];

/** Which of the first twenty-one is which. */
export const FIRST_GROUPS = {
  beam: 'gun', gatling: 'gun', shot: 'gun', spread: 'gun', magnum: 'gun', sniper: 'gun', charge: 'gun', bouncer: 'gun',
  laser: 'gun', missile: 'gun',
  blade: 'melee', pile: 'melee', chakram: 'melee', anchor: 'melee',
  grenade: 'bomb', mine: 'bomb', cluster: 'bomb',
  wave: 'wide', orbital: 'wide', vortex: 'wide',
  shield: 'deploy',
};
/** Which of them are light, for a coat that is good against it. */
export const FIRST_LIGHT = ['beam', 'laser', 'charge', 'orbital'];

const rows = {};
const voices = {};
const looks = {};
function arm(group, key, label, en, color, blurb, row, voice, look = null) {
  rows[key] = {
    label, en, category: 'weapon', group, plate: 0x2b3a49, accent: color, colorable: true, bullet: color,
    shots: 1, spread: 0, auto: false, lead: 0.93, heft: 1, act: key, ...row, blurb,
  };
  voices[key] = voice;
  if (look) looks[key] = look;
}

// ---- how they sound. The kinds of layer there are is in zmf/KineticFeedback.js.
const click = (gain, freq, life, at = 0) => ({ kind: 'click', at, gain, freq, life });
const boom = (gain, from, to, life, at = 0) => ({ kind: 'thump', at, gain, from, to, life });
const hiss = (gain, from, to, life, q = 0.8, at = 0) => ({ kind: 'burst', at, gain, from, to, life, q });
const zap = (gain, from, to, life, type = 'sawtooth', at = 0) => ({ kind: 'zap', at, gain, from, to, life, type, detune: 12 });
const wind = (gain, from, to, life, q = 0.6) => ({ kind: 'air', gain, from, to, life, q });
const ring = (gain, freq, life, partials = [1, 2.1, 3.4], at = 0) => ({ kind: 'ring', at, gain, freq, life, partials });
const voice = (duck, sample, sampleGain, ...layers) => ({ duck, sample, sampleGain, layers });

// ---------------------------------------------------------------- 撃つ

arm('gun', 'needle', 'ニードル', 'NEEDLE', 0xd0d018,
  '細い針を3本撃つ。針は敵に刺さって残り、3本たまると爆ぜる',
  { ammo: 4, reload: 2.4, interval: 0.5, shots: 3, spread: 0.03, speed: 104, damage: 4, life: 1, radius: 0.13, mass: 0.7,
    streak: 2.6, needle: { needs: 3, seconds: 4, bursts: 6 } },
  voice(0.35, 'fire-light', 0.3, click(0.4, 4200, 0.02), click(0.34, 4600, 0.02, 0.03), click(0.3, 5000, 0.02, 0.06)),
  { wide: 4, long: 2.4, hot: 1, tail: 0.1, head: 4 });

arm('gun', 'burst', 'バースト', 'BURST', 0x5090d0,
  '1回押すと3発を続けて撃つ。狙いが甘くても1発は当たりやすい',
  { ammo: 5, reload: 2.1, interval: 0.62, speed: 112, damage: 11, life: 1.05, radius: 0.16, mass: 0.6, lead: 0.95,
    streak: 3, salvo: { count: 3, gap: 0.065 } },
  voice(0.45, 'fire-light', 0.6, hiss(0.34, 3400, 900, 0.06, 1.1), boom(0.2, 240, 90, 0.07)),
  { wide: 5.2, long: 2.2, hot: 0.95, tail: 0.25, head: 5.5 });

arm('gun', 'splitter', 'スプリッター', 'SPLITTER', 0xb05018,
  '当たると砕け、破片5つが後ろへ広がる。壁に当てると破片が跳ね返る',
  { ammo: 4, reload: 2.5, interval: 0.7, speed: 86, damage: 24, life: 1.2, radius: 0.28, mass: 0.75, heft: 1.15, lead: 0.95,
    streak: 3, splitter: { count: 5, share: 0.4, fan: 0.42, speed: 70, life: 0.45 } },
  voice(0.6, 'fire-shot', 0.4, hiss(0.4, 2800, 420, 0.12, 0.7), ring(0.2, 1200, 0.18, [1, 1.6, 2.7])),
  { wide: 5, long: 2.2, hot: 0.9, tail: 0.3, head: 6 });

arm('gun', 'railcannon', 'レールガン', 'RAILGUN', 0x3018ff,
  '0.5秒の照準線のあと、遮蔽も敵もまとめて貫く。照準線が見えたら動けばかわせる',
  { ammo: 2, reload: 3.4, interval: 0.9, speed: 0, damage: 76, life: 0.4, radius: 0.5, mass: 1.2, heft: 1.5, direct: true,
    windup: { wind: 0.52, holds: 0.16, sight: 1 }, railcannon: { range: 130 } },
  voice(1, 'fire-sniper', 0.6, zap(0.36, 5200, 120, 0.2, 'square'), boom(0.5, 200, 30, 0.4), ring(0.18, 320, 0.5, [1, 2.4, 4.9])));

arm('gun', 'drain', 'ドレイン', 'DRAIN', 0x901870,
  '与えたダメージの半分だけ、自分の耐久が戻る光弾',
  { ammo: 4, reload: 2.7, interval: 0.62, speed: 74, damage: 22, life: 1.1, radius: 0.36, mass: 0.8, light: true,
    streak: 3, drain: { share: 0.5 } },
  voice(0.5, 'fire-pistol', 0.2, zap(0.32, 260, 900, 0.26, 'triangle'), wind(0.2, 900, 300, 0.3)),
  { wide: 5.5, long: 1.6, hot: 0.7, tail: 0.5, head: 8 });

arm('gun', 'flak', 'フラック', 'FLAK', 0xffc088,
  '敵の近くで炸裂する速射砲。空中の相手には8割増しで効く',
  { ammo: 9, reload: 2.4, interval: 0.24, spread: 0.03, speed: 92, damage: 10, life: 1.05, radius: 0.2, mass: 0.75,
    streak: 2, flak: { near: 3, radius: 5, up: 1.8 } },
  voice(0.5, 'fire-heavy', 0.35, boom(0.34, 260, 80, 0.12), hiss(0.26, 1900, 500, 0.08), click(0.2, 1400, 0.03, 0.05)),
  { wide: 4.4, long: 1.8, hot: 0.8, tail: 0.3 });

// ---------------------------------------------------------------- 斬る・殴る

arm('melee', 'lance', 'ランス', 'LANCE', 0x50b0ff,
  '光の槍を構えて突進し、前にいる敵をまとめて貫く。突進中は曲がれない',
  { ammo: 2, reload: 3, interval: 1.1, speed: 0, damage: 62, life: 0.6, radius: 0.9, mass: 0.85, heft: 1.7, direct: true,
    lance: { seconds: 0.42, reach: 7.5, wide: 1.3, thrust: 260 } },
  voice(0.9, 'fire-heavy', 0.3, wind(0.4, 300, 2200, 0.4, 0.7), zap(0.3, 300, 1500, 0.3), boom(0.3, 160, 50, 0.22)));

arm('melee', 'whip', 'ウィップ', 'WHIP', 0xff90b0,
  '光の鞭で前方を大きく薙ぎ払う。剣の3倍届き、当てた敵を横へ引きずる',
  { ammo: 4, reload: 2.5, interval: 0.6, speed: 0, damage: 32, life: 0.4, radius: 0.5, mass: 0.55, heft: 1.1, direct: true,
    whip: { seconds: 0.24, reach: 17, arc: 2.5, drag: 11 } },
  voice(0.6, null, 0, wind(0.4, 600, 3600, 0.22, 1.2), click(0.5, 3000, 0.03, 0.17), hiss(0.3, 6000, 1500, 0.06, 1, 0.17)));

arm('melee', 'hammer', 'ハンマー', 'HAMMER', 0xb07070,
  '振りかぶって地面を叩き、まわりの敵を打ち上げる。空中なら真下へ急降下して叩く',
  { ammo: 2, reload: 3, interval: 1.2, speed: 0, damage: 68, life: 1.6, radius: 1, mass: 1.35, heft: 2.1, direct: true,
    hammer: { wind: 0.34, ahead: 4, wide: 9, high: 4, dive: 150 } },
  voice(0.8, null, 0, wind(0.36, 180, 900, 0.34, 0.8), click(0.3, 500, 0.05), ring(0.16, 180, 0.3, [1, 1.5, 2.2])));

arm('melee', 'fist', 'ロケットパンチ', 'ROCKET-FIST', 0x901818,
  '拳を飛ばし、当たった敵をそのまま押していく。壁に叩きつけると追加ダメージ',
  { ammo: 2, reload: 3, interval: 0.9, speed: 64, damage: 38, life: 0.85, radius: 0.85, mass: 0.95, heft: 1.2, lead: 0.95,
    shape: 'fist', fist: { seconds: 0.5, push: 150, wall: 1.05 } },
  voice(0.8, 'fire-heavy', 0.5, boom(0.5, 180, 46, 0.24), wind(0.34, 400, 1400, 0.5, 0.7), click(0.3, 900, 0.04)));

arm('melee', 'sawring', 'ソーサークル', 'SAW-RING', 0xd018b0,
  '3枚の丸のこが5秒間、機体のまわりを回り続ける。近づいた敵を何度も刻む',
  { ammo: 1, reload: 5, interval: 5, speed: 0, damage: 9, life: 5, radius: 0.7, mass: 0.9, heft: 1.1,
    sawring: { wide: 6, again: 0.32, turns: 1.5 } },
  voice(0.5, null, 0, ring(0.3, 620, 0.7, [1, 1.33, 2.8]), zap(0.14, 300, 900, 0.5, 'sawtooth')));

arm('melee', 'parry', 'パリィ', 'PARRY', 0xf0ffd0,
  '0.7秒だけ構える。その間に来た弾は撃った相手へ跳ね返り、近接攻撃もはね返す',
  { ammo: 2, reload: 3.4, interval: 1, speed: 0, damage: 24, life: 0.7, radius: 1, mass: 0.5, heft: 1.2,
    parry: { wide: 3.2, gains: 1.2, takes: 0.25, back: 0.6, speed: 78 } },
  voice(0.5, null, 0, ring(0.36, 1320, 0.4, [1, 2.02, 3.1]), click(0.3, 3600, 0.03)));

// ---------------------------------------------------------------- 爆発

arm('bomb', 'barrage', 'バラージ', 'BARRAGE', 0xf0d050,
  '爆発が一列に並んで敵へ向かって進む。横へ動けばかわせる。遮蔽で止まる',
  { ammo: 2, reload: 4, interval: 1.3, speed: 46, damage: 34, life: 1.25, radius: 0.5, mass: 1.3, heft: 1.3, lead: 0.9,
    barrage: { gap: 6.5, wide: 5.2, starts: 7 } },
  voice(0.7, 'fire-heavy', 0.4, boom(0.5, 130, 40, 0.3), hiss(0.24, 1200, 300, 0.2), click(0.24, 700, 0.05, 0.1)));

arm('bomb', 'napalm', 'ナパーム', 'NAPALM', 0xe02800,
  'はじけて炎をまき、落ちた場所を4.5秒燃やし続ける。踏んだ敵は、出てもしばらく燃える',
  { ammo: 2, reload: 3, interval: 1, speed: 50, damage: 32, life: 4, radius: 0.36, mass: 0.95, gravity: 40, lead: 0.88,
    shape: 'grenade', napalm: { seconds: 4.5, wide: 8, burns: 0.42, lasts: 2.4, fuse: 5 } },
  voice(0.5, 'fire-heavy', 0.2, boom(0.34, 200, 70, 0.14), wind(0.26, 500, 200, 0.5, 0.5)),
  { wide: 2, long: 1, hot: 1 });

arm('bomb', 'remote', 'リモートボム', 'REMOTE-BOMB', 0xb0d090,
  '床や壁、敵に貼りつく爆弾。もう一度押すと好きなときに爆発する',
  { ammo: 3, reload: 3, interval: 0.75, speed: 44, damage: 58, life: 14, radius: 0.36, mass: 0.8, heft: 1.5, gravity: 32,
    lead: 0.9, shape: 'bomb', blast: { radius: 9, damage: 58 }, remote: { arms: 0.12 } },
  voice(0.35, 'fire-light', 0.2, boom(0.3, 260, 100, 0.09), click(0.3, 2400, 0.03, 0.05), click(0.26, 3000, 0.03, 0.1)));

arm('bomb', 'timebomb', '時限爆弾', 'TIME-BOMB', 0xff70ff,
  '敵に貼りつき、2.4秒後に大爆発する。ダッシュで振り落とせるが、その場ですぐ爆発する',
  { ammo: 2, reload: 3.2, interval: 0.8, speed: 70, damage: 66, life: 1.4, radius: 0.36, mass: 0.85, heft: 1.7, lead: 0.95,
    shape: 'bomb', blast: { radius: 8, damage: 66 }, timebomb: { seconds: 2.4, shaken: 0.18 } },
  voice(0.4, 'fire-light', 0.25, boom(0.28, 220, 90, 0.1), click(0.3, 1800, 0.03, 0.06), click(0.3, 1800, 0.03, 0.18)));

arm('bomb', 'roller', 'ローラーボム', 'ROLLER-BOMB', 0x18b050,
  '地面を転がって進む爆弾。壁では跳ね返り、敵のそばを通ると爆発する',
  { ammo: 3, reload: 3, interval: 0.8, speed: 46, damage: 50, life: 3.4, radius: 0.8, mass: 0.9, heft: 1.5, gravity: 40, lead: 0.92,
    shape: 'bomb', blast: { radius: 7.5, damage: 50, fuse: 4.5 }, roller: { times: 4 } },
  voice(0.5, 'fire-heavy', 0.25, boom(0.4, 170, 60, 0.18), ring(0.16, 260, 0.4, [1, 1.9, 3.3])));

// ---------------------------------------------------------------- 広い範囲

arm('wide', 'flame', 'フレイム', 'FLAME', 0xff9018,
  '目の前へ0.9秒間、炎を吹きつける。浴びた敵はしばらく燃え続ける',
  { ammo: 2, reload: 2.8, interval: 1.4, speed: 0, damage: 6, life: 0.9, radius: 0.8, mass: 0.8, heft: 0.5, minds: true, direct: true,
    flame: { reach: 19, wide: 0.42, tick: 0.1, burns: 1.6, lasts: 2.4, turn: 2.4 } },
  voice(0.6, null, 0, wind(0.6, 420, 1300, 0.9, 0.4), hiss(0.3, 900, 500, 0.85, 0.5)));

arm('wide', 'sweep', 'スイープ', 'SWEEP', 0x18ff70,
  '地面すれすれの光を左から右へ走らせる。ジャンプでかわせる。遮蔽で止まる',
  { ammo: 3, reload: 3.2, interval: 1.1, speed: 0, damage: 44, life: 0.7, radius: 0.6, mass: 0.95, heft: 1.3, light: true,
    direct: true, windup: { wind: 0.26, holds: 0.1 }, sweep: { seconds: 0.46, arc: 1.7, reach: 46, high: 2.4 } },
  voice(0.8, 'fire-pistol', 0.2, zap(0.4, 380, 1600, 0.46, 'sawtooth'), hiss(0.24, 3000, 5000, 0.44, 2)));

arm('wide', 'chain', 'サンダー', 'THUNDER', 0x1890ff,
  '稲妻が敵から敵へ、3体まで飛び移る。まとまった相手ほど効く',
  { ammo: 4, reload: 2.7, interval: 0.6, speed: 0, damage: 26, life: 0.28, radius: 1.6, mass: 0.85, light: true, direct: true,
    windup: { wind: 0.24, holds: 0.13 }, chain: { reach: 46, leap: 18, links: 3, keeps: 0.8 } },
  voice(0.8, null, 0, hiss(0.5, 7000, 900, 0.12, 0.6), zap(0.3, 2400, 160, 0.2, 'square'), hiss(0.26, 5000, 700, 0.1, 0.6, 0.09)));

arm('wide', 'repulse', 'リパルス', 'REPULSE', 0xb030d0,
  'まわりの敵を吹き飛ばし、飛んできた弾もまとめて消す',
  { ammo: 2, reload: 3.2, interval: 1, speed: 0, damage: 24, life: 0.4, radius: 1, mass: 0.6, heft: 1.6,
    repulse: { wide: 15, push: 24 } },
  voice(0.9, 'fire-heavy', 0.3, boom(0.6, 90, 30, 0.45), wind(0.4, 1600, 240, 0.45, 0.5)));

// ---------------------------------------------------------------- 置く・守る

arm('deploy', 'turret', 'タレット', 'TURRET', 0x507090,
  '投げた場所に9秒間居座り、近い敵を撃ち続ける砲台。同時に2つまで',
  { ammo: 2, reload: 5.4, interval: 1.8, speed: 30, damage: 6, life: 5, radius: 0.5, mass: 1.2, gravity: 32, lead: 0.9,
    shape: 'turret', streak: 2.4, turret: { seconds: 9, again: 0.42, reach: 58, speed: 96, most: 2 } },
  voice(0.4, 'fire-light', 0.2, boom(0.36, 180, 70, 0.14), click(0.34, 1200, 0.05, 0.08), ring(0.14, 700, 0.3, [1, 2], 0.12)),
  { wide: 4.6, long: 2, hot: 0.9, tail: 0.25 });

arm('deploy', 'bits', 'ビット', 'BITS', 0x7048ff,
  '3つの子機が敵を囲む位置へ飛び、別々の方向から2回ずつ撃つ',
  { ammo: 2, reload: 3.2, interval: 1.2, shots: 3, speed: 0, damage: 9, life: 3, radius: 0.24, mass: 1, light: true, minds: true,
    streak: 3.4, bits: { wide: 13, flies: 62, times: 2, again: 0.34, speed: 120 } },
  voice(0.4, null, 0, zap(0.2, 500, 1400, 0.16, 'triangle'), zap(0.2, 600, 1600, 0.16, 'triangle', 0.07), zap(0.2, 700, 1800, 0.16, 'triangle', 0.14)),
  { wide: 5.5, long: 2, hot: 1, tail: 0.2, head: 6 });

arm('deploy', 'wall', 'ライトウォール', 'LIGHT-WALL', 0xf0b0d0,
  '目の前に光の壁を立て、敵の弾やビームを止める。こちらの弾は通り抜ける',
  { ammo: 1, reload: 6, interval: 4, speed: 0, damage: 0, life: 6, radius: 0.5, mass: 0.95,
    wall: { seconds: 6, ahead: 7, wide: 7, high: 8, hull: 170 } },
  voice(0.5, null, 0, zap(0.26, 200, 800, 0.4, 'triangle'), ring(0.24, 520, 0.6, [1, 1.5, 2])));

arm('deploy', 'bubble', 'バブル', 'BUBBLE', 0x70f0f0,
  'ゆっくり漂う泡を5つ放つ。敵の弾を受け止め、触れた敵は遅くなる',
  { ammo: 3, reload: 2.7, interval: 0.8, shots: 5, spread: 0.3, speed: 26, damage: 9, life: 5, radius: 1.1, mass: 0.6, heft: 0.8,
    bubble: { brake: 26, drifts: 4, takes: 3, slows: 0.3, seconds: 1.4 } },
  voice(0.3, null, 0, zap(0.22, 300, 900, 0.1, 'sine'), zap(0.2, 420, 1200, 0.1, 'sine', 0.06), zap(0.18, 540, 1500, 0.1, 'sine', 0.12)));

// ---------------------------------------------------------------- 効果

arm('status', 'freeze', 'フリーズ', 'FREEZE', 0xb8e8ff,
  '当たった敵の動きを2.5秒間、大きく鈍らせる氷の弾',
  { ammo: 4, reload: 2.4, interval: 0.55, speed: 80, damage: 15, life: 1.15, radius: 0.36, mass: 0.65,
    streak: 2, freeze: { slows: 0.42, seconds: 2.5 } },
  voice(0.4, 'fire-light', 0.15, ring(0.3, 1760, 0.35, [1, 2.7, 4.1]), wind(0.2, 3000, 1200, 0.25)),
  { wide: 5, long: 1.6, hot: 1, tail: 0.2, head: 7 });

arm('status', 'emp', 'EMP', 'EMP', 0xfff040,
  '範囲内の敵のENを半分奪い、1.6秒間ダッシュとブーストを封じる',
  { ammo: 2, reload: 3, interval: 0.9, speed: 48, damage: 28, life: 1.6, radius: 0.5, mass: 0.75, lead: 0.9,
    streak: 1.5, emp: { near: 4, wide: 9, takes: 0.5, seconds: 1.6 } },
  voice(0.5, null, 0, zap(0.3, 1200, 200, 0.24, 'square'), hiss(0.24, 6000, 2500, 0.2, 1.5)),
  { wide: 4.5, long: 1.2, hot: 0.8, tail: 0.6, head: 7 });

arm('status', 'warp', 'ワープ', 'WARP', 0x3030b0,
  '当たった瞬間、相手の背後へ瞬間移動する。続けて斬るのに向く',
  { ammo: 2, reload: 3, interval: 0.8, speed: 96, damage: 20, life: 0.75, radius: 0.4, mass: 0.6, lead: 0.95,
    streak: 3, warp: { gap: 3.2 } },
  voice(0.5, null, 0, zap(0.34, 1800, 260, 0.2, 'sine'), zap(0.24, 260, 1800, 0.2, 'sine', 0.1)),
  { wide: 6, long: 1.8, hot: 0.6, tail: 0.6, head: 8 });

arm('status', 'marker', 'マーカー', 'MARKER', 0xd03090,
  '印をつけた敵は、次に別の武器で当てた1発が5割増しになる。印は6秒残る',
  { ammo: 3, reload: 2, interval: 0.4, speed: 130, damage: 10, life: 0.95, radius: 0.2, mass: 0.42, lead: 0.95,
    streak: 4, marker: { more: 0.5, seconds: 6 } },
  voice(0.3, 'fire-pistol', 0.25, zap(0.24, 1600, 2400, 0.08, 'sine'), click(0.26, 3800, 0.02, 0.05)),
  { wide: 5, long: 2.4, hot: 1, head: 6 });

export const ARMS = rows;
export const ARM_VOICES = voices;
export const ARM_LOOKS = looks;

/**
 * How far one of them gets, in metres, off a machine this big.
 *
 * What an opponent goes by when it decides whether to pull the trigger, and
 * what the list in the workbench says, so the two of them agree.
 */
export function weaponReach(m, radius = 0, contact = 4) {
  if (m.beam) return m.beam.range;
  if (m.orbital) return m.orbital.range;
  // As far as the step in and the stake come to between them.
  if (m.pile) return radius + m.speed * m.life + m.pile.lunge * 0.2 + 2;
  // Out, and no further: it slows all the way there.
  if (m.chakram) return m.speed ** 2 / (2 * m.chakram.brake);
  // And past where it comes down, which is worth lying in wait for.
  if (m.mine) return contact + m.speed ** 2 / m.gravity;
  if (m.combo) return (m.reach ?? 1.4) + radius + 2;
  if (m.lance) return radius + m.lance.reach + 9;
  if (m.whip) return radius + m.whip.reach;
  if (m.hammer) return radius + m.hammer.ahead + m.hammer.wide * 0.6;
  if (m.sawring) return radius + m.sawring.wide + 4;
  if (m.flame) return radius + m.flame.reach;
  if (m.repulse) return radius + m.repulse.wide * 0.8;
  if (m.sweep) return m.sweep.reach;
  if (m.chain) return m.chain.reach;
  if (m.railcannon) return m.railcannon.range;
  // Not aimed at anybody: put up when somebody is near enough to be shooting.
  if (m.wall || m.parry || m.bits) return 60;
  if (m.turret) return m.turret.reach * 0.7;
  if (m.bubble) return 22;
  // Along the floor, it goes on for as long as it lasts.
  if (m.roller) return m.speed * 1.6;
  if (!m.speed) return contact;
  // Thrown, it comes down again: that is as far as it goes.
  if (m.gravity) return m.speed ** 2 / m.gravity;
  return m.speed * (m.life ?? 1);
}

/** All of what one press of it does to somebody it all gets to. */
export function pressDamage(m) {
  const n = (m.damage ?? 0) * (m.shots ?? 1) * (m.salvo?.count ?? 1);
  if (m.beam) return m.beam.dps / m.beam.drain;
  if (m.combo) return m.combo;
  if (m.shield) return m.shield.ram;
  if (m.chakram) return n * 2;
  // A third of what comes out of it lands on any one of them.
  if (m.cluster) return (m.cluster.count * m.cluster.damage) / 3;
  if (m.needle) return n + m.damage * m.needle.bursts;
  if (m.sawring) return (n * m.life) / m.sawring.again;
  if (m.flame) return (n * m.life) / m.flame.tick + m.damage * m.flame.burns * m.flame.lasts;
  if (m.napalm) return n + m.damage * m.napalm.burns * 3;
  if (m.barrage) return n * 2;
  if (m.bits) return n * m.bits.times;
  if (m.turret) return (n * m.turret.seconds) / m.turret.again;
  if (m.fist) return n * (1 + m.fist.wall);
  if (m.wall) return 0;
  return n;
}
