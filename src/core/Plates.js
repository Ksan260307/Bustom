// ============================================================
//  Plates : the ones that are not guns, and that nobody has to press.
//
//  Boost, tank, gravity, float, roll and circle are in constants.js with the
//  code that knows each of them by name. These ninety-four are not known by
//  name anywhere. Each is a row of numbers under four headings, and
//  game/Gear.js knows the headings:
//
//    gives    what it changes, all of the time
//    during   [when, what it changes for as long as that lasts]
//    versus   [of whom, what a hit on them is worth, what it is worth on
//             anybody else]
//    shot     [when, what the next shot is worth]
//    does     something that happens: a blast on landing, a second jump
//
//  and two that are only to look at, which core/Rig.js knows:
//
//    drives   moves the block it is stuck to
//    shines   a light
//
//  Everything the workbench says about one of them is read out of the row it
//  is made of (see `plateLines`), so what it says and what it does cannot come
//  apart.
//
//  Every one that is worth having costs something: a number the other way, a
//  condition, or the weight. There are sixteen places for plates on a machine
//  and six of them are guns, so ten things that only ever helped would be a
//  machine that everybody builds.
// ============================================================

/** What can be changed, and what it is when nothing has been. */
export const NO_MODS = Object.freeze({
  // ---- getting about
  ground: 1, air: 1, spool: 1, turn: 1, grip: 1, reverse: 1, counter: 1,
  dash: 1, dashSide: 1, dashFore: 1, dashBack: 1, dashWait: 1,
  boostCap: 1, boostCost: 1, liftCost: 1,
  jump: 1, fall: 1, dive: 1, plant: 1, airSide: 0, airStop: 0,
  charge: 1, airCharge: 0, tank: 1,
  // ---- being shot at
  hull: 1, hurt: 1, front: 1, rear: 1, flank: 1, hurtBlast: 1, hurtNear: 1, hurtLight: 1, shove: 1, poise: 1,
  // ---- shooting
  damage: 1, reload: 1, rate: 1, rounds: 1, speed: 1, size: 1, life: 1, spread: 1, heft: 1, blast: 1, edge: 1,
});

/** Those that are added up. The rest are multiplied. */
const SUMS = new Set(['airSide', 'airStop', 'airCharge']);

/** Those of which less is better. */
export const LESS = new Set([
  'dashWait', 'boostCost', 'liftCost', 'fall', 'plant', 'hurt', 'front', 'rear', 'flank', 'hurtBlast', 'hurtNear',
  'hurtLight', 'shove', 'poise', 'reload', 'spread',
]);

/**
 * As far as any of them goes, however many plates are pulling the same way.
 * What a fight can stand, and not what somebody could add up to.
 */
const ENDS = {
  damage: [0.6, 1.55], hurt: [0.5, 1.6], ground: [0.6, 1.5], air: [0.6, 1.5], reload: [0.55, 1.8], rate: [0.6, 1.6],
  dashWait: [0.55, 2], hull: [0.6, 1.8], tank: [0.5, 3],
};

/** One set of changes on top of another. Written into the first. */
export function addMods(into, more, times = 1) {
  for (const k in more) {
    if (SUMS.has(k)) into[k] += more[k] * times;
    else into[k] *= times === 1 ? more[k] : more[k] ** times;
  }
  return into;
}

/** ...and none of it past where it stops. */
export function holdMods(m) {
  for (const k in ENDS) m[k] = Math.min(ENDS[k][1], Math.max(ENDS[k][0], m[k]));
  return m;
}

/** The kinds of them, in the order they are shown. */
export const PLATE_GROUPS = [
  { id: 'move', label: '走る', accent: 0x46e0c0, plate: 0x1f3a36, note: '地上の速さ、ダッシュ、曲がりやすさ' },
  { id: 'air', label: '飛ぶ・跳ぶ', accent: 0x8cc8ff, plate: 0x24324a, note: 'ジャンプ、飛行、着地' },
  { id: 'guard', label: '守る', accent: 0x7a96ff, plate: 0x272c4a, note: '受けるダメージ、耐久、バリア' },
  { id: 'energy', label: 'エネルギー', accent: 0xffd35a, plate: 0x3a3420, note: 'ブーストと飛行に使うEN' },
  { id: 'attack', label: '撃つ・斬る', accent: 0xff7a52, plate: 0x40281f, note: '威力、弾速、射程、リロード' },
  { id: 'trigger', label: 'きっかけ', accent: 0xd58cff, plate: 0x35264a, note: '着地、回避、撃破などで働く' },
  { id: 'motion', label: '動くしかけ', accent: 0x9be564, plate: 0x2a3a22, note: '貼ったブロックが動く。強さは変わらない' },
  { id: 'light', label: '光・かざり', accent: 0xfff2c8, plate: 0x3a3830, note: '見た目だけ。強さは変わらない' },
];
const GROUP = Object.fromEntries(PLATE_GROUPS.map((g) => [g.id, g]));

const rows = {};
/** One of them. All are one to a machine, but for what is only to look at. */
const add = (group, key, label, en, mass, blurb, does) => {
  const { accent, plate } = GROUP[group];
  rows[key] = {
    label, en, category: 'system', group, plate, accent, colorable: false, mass, blurb, unique: true, ...does,
  };
};

// ---------------------------------------------------------------- 走る

add('move', 'sprint', 'スプリント', 'SPRINT', 0.6, '走りに特化する。空中では少し遅くなる',
  { gives: { ground: 1.18, air: 0.92 } });
add('move', 'skate', 'スケート', 'SKATE', 0.4, '足もとがすべり、勢いのまま流れていく',
  { gives: { grip: 0.4, ground: 1.1 } });
add('move', 'spike', 'スパイク', 'SPIKE', 0.5, '足もとがしっかり食いつき、ぴたりと止まる',
  { gives: { grip: 1.8, ground: 0.95 } });
add('move', 'gyro', 'ジャイロ', 'GYRO', 0.8, '機体の向きが素早く変わる',
  { gives: { turn: 1.3 } });
add('move', 'sidestep', 'サイドステップ', 'SIDESTEP', 0.4, '横へのダッシュが伸び、前へのダッシュは縮む',
  { gives: { dashSide: 1.35, dashFore: 0.85 } });
add('move', 'backstep', 'バックステップ', 'BACKSTEP', 0.4, '後ろへ大きく飛びのける',
  { gives: { dashBack: 1.5, dashFore: 0.9 } });
add('move', 'quickdash', 'クイックダッシュ', 'QUICK-DASH', 0.5, '短いダッシュを小刻みに出せる',
  { gives: { dashWait: 0.62, dash: 0.8 } });
add('move', 'longdash', 'ロングダッシュ', 'LONG-DASH', 0.7, '1回のダッシュが大きく伸びる。次までは待つ',
  { gives: { dash: 1.35, dashWait: 1.45 } });
add('move', 'starter', 'スターター', 'STARTER', 0.6, '動き出しと切り返しが速くなる。最高速度は落ちる',
  { gives: { spool: 1.5, ground: 0.94, air: 0.94 } });
add('move', 'reverser', 'リバース', 'REVERSER', 0.5, '後ろへ下がるときの力が強くなる',
  { gives: { reverse: 1.7 } });
add('move', 'stride', 'ロングストライド', 'STRIDE', 0.7, '走り続けるとどんどん乗ってくる。止まると元に戻る',
  { during: ['running', { ground: 1.28 }] });
add('move', 'counterstep', 'カウンターブースト', 'COUNTER-JET', 0.5, '進む向きを逆へ切り返したときの噴射が強くなる',
  { gives: { counter: 1.8 } });
add('move', 'overboost', 'オーバーブースト', 'OVERBOOST', 0.8, 'ブーストの最高速度が上がる。その間は曲がりにくい',
  { gives: { boostCap: 1.22, boostCost: 1.15 }, during: ['boosting', { turn: 0.7 }] });
add('move', 'chaser', 'チェイサー', 'CHASER', 0.6, 'ロックした相手が遠いあいだ速くなり、間合いを詰めやすい',
  { during: ['chasing', { ground: 1.22, air: 1.22 }] });

// ---------------------------------------------------------------- 飛ぶ・跳ぶ

add('air', 'spring', 'スプリング', 'SPRING', 0.5, '脚のばねが強くなり、高く跳べる',
  { gives: { jump: 1.4 } });
add('air', 'doublejump', '二段ジャンプ', 'DOUBLE-JUMP', 0.6, '空中でもう一度だけ跳べる。着地するとまた使える',
  { does: { hop: { times: 1 } } });
add('air', 'glider', 'グライダー', 'GLIDER', 0.5, 'ゆっくり落ちる。下を押せば普通に落ちる',
  { gives: { fall: 0.4 } });
add('air', 'diver', 'ダイバー', 'DIVER', 0.6, '下を押したときの急降下が速く、着地も軽い',
  { gives: { dive: 1.8, plant: 0.5 } });
add('air', 'airbrake', 'エアブレーキ', 'AIRBRAKE', 0.4, '空中で手を離すとその場で止まる',
  { gives: { airStop: 3.2 } });
add('air', 'airstep', 'エアステップ', 'AIRSTEP', 0.6, '空中でも地上と同じように横へ動ける',
  { gives: { airSide: 1 } });
add('air', 'lifter', 'リフター', 'LIFTER', 0.6, '上昇に使うENが減り、長く飛べる',
  { gives: { liftCost: 0.62 } });
add('air', 'cruiser', 'クルーザー', 'CRUISER', 0.6, '飛行に特化する。地上では少し遅くなる',
  { gives: { air: 1.18, ground: 0.92 } });
add('air', 'absorber', 'アブソーバー', 'ABSORBER', 0.7, '高い所から降りても固まらず、すぐ動ける',
  { gives: { plant: 0 } });
add('air', 'airgunner', 'エアガンナー', 'AIR-GUNNER', 0.7, '空中で撃っているあいだ、ほとんど落ちない',
  { during: ['airfire', { fall: 0.12 }] });
add('air', 'trampoline', 'トランポリン', 'TRAMPOLINE', 0.5, '高い所から着地すると跳ね返る',
  { does: { bounce: { share: 0.55, over: 11 } } });

// ---------------------------------------------------------------- 守る

add('guard', 'frontguard', 'フロントアーマー', 'FRONT-ARMOR', 1.1, '正面が厚くなり、背中は薄くなる',
  { gives: { front: 0.76, rear: 1.2 } });
add('guard', 'rearguard', 'リアアーマー', 'REAR-ARMOR', 0.9, '背中が厚くなる。逃げながら戦う機体に',
  { gives: { rear: 0.6 } });
add('guard', 'flankguard', 'サイドアーマー', 'SIDE-ARMOR', 0.9, '左右が厚くなる。回り込みながら戦う機体に',
  { gives: { flank: 0.74 } });
add('guard', 'blastguard', '対爆装甲', 'BLAST-ARMOR', 0.8, 'グレネードや地雷などの爆風に強くなる',
  { gives: { hurtBlast: 0.55 } });
add('guard', 'edgeguard', '格闘装甲', 'CLOSE-ARMOR', 0.8, '9m以内から受ける攻撃に強くなる。剣や杭への備え',
  { gives: { hurtNear: 0.68 } });
add('guard', 'beamcoat', 'ビームコート', 'BEAM-COAT', 0.7, 'ビームやレーザーなど、光の武器に強くなる',
  { gives: { hurtLight: 0.72 } });
add('guard', 'bulkhead', '増加装甲', 'BULKHEAD', 2.0, '耐久が大きく上がる代わりに、動きが重くなる',
  { gives: { hull: 1.25, ground: 0.9, air: 0.9, dash: 0.92 } });
add('guard', 'crust', '使い捨て装甲', 'CRUST', 1.2, '最初に受けるダメージを肩代わりして、はがれ落ちる',
  { does: { crust: { share: 0.16 } } });
add('guard', 'mender', '自動修復', 'REPAIR', 1.0, '6秒間攻撃を受けないと少しずつ直る。6割まで',
  { does: { mend: { wait: 6, share: 0.015, upTo: 0.6 } } });
add('guard', 'ballast', 'バラスト', 'BALLAST', 1.4, '吹き飛ばされにくくなる。ジャンプは低くなる',
  { gives: { shove: 0.5, jump: 0.85 } });
add('guard', 'stabilizer', 'スタビライザー', 'STABILIZER', 0.9, '強い攻撃を受けてもよろけにくい',
  { gives: { poise: 0.6 } });
add('guard', 'bracer', '踏みとどまり', 'BRACER', 0.9, '地上で足を止めているあいだ硬くなる',
  { during: ['still', { hurt: 0.76 }] });
add('guard', 'laststand', 'ラストスタンド', 'LAST-STAND', 0.8, '耐久が残り少なくなると硬くなる',
  { during: ['low', { hurt: 0.66 }] });
add('guard', 'autobarrier', '自動バリア', 'AUTO-BARRIER', 1.3, '10秒間攻撃を受けないと、薄いバリアが張られる',
  { does: { film: { wait: 10, hull: 45, seconds: 30 } } });
add('guard', 'afterimage', '残像', 'AFTERIMAGE', 0.6, 'ダッシュした直後だけダメージが減る',
  { during: ['dashed', { hurt: 0.5 }] });

// ---------------------------------------------------------------- エネルギー

add('energy', 'quickcharge', 'クイックチャージ', 'QUICK-CHARGE', 0.5, 'ENが速く戻る。貯められる量は減る',
  { gives: { charge: 1.45, tank: 0.86 } });
add('energy', 'aircharge', 'エアチャージ', 'AIR-CHARGE', 0.6, '空中でもENが戻るようになる',
  { gives: { airCharge: 0.16 } });
add('energy', 'ecoboost', 'エコブースト', 'ECO-BOOST', 0.5, 'ブーストに使うENが減る',
  { gives: { boostCost: 0.66 } });
add('energy', 'reserve', 'リザーブ', 'RESERVE', 0.9, 'ENが空になると予備に切り替わる。14秒で使い直せる',
  { does: { reserve: { share: 0.4, wait: 14 } } });
add('energy', 'siphon', 'サイフォン', 'SIPHON', 0.6, '攻撃を当てるとENが戻る',
  { does: { siphon: { share: 0.0024 } } });
add('energy', 'converter', 'コンバーター', 'CONVERTER', 0.7, '受けたダメージがENになる',
  { does: { convert: { share: 1.4 } } });
add('energy', 'solar', 'ソーラー', 'SOLAR', 0.4, '地上で止まっているあいだ、ENが速く戻る',
  { during: ['still', { charge: 2 }] });
add('energy', 'overclock', 'オーバークロック', 'OVERCLOCK', 0.8, 'ENが満タンのあいだ、速さも威力も上がる',
  { during: ['brim', { damage: 1.1, ground: 1.1, air: 1.1 }] });
add('energy', 'regenbrake', '回生ブレーキ', 'REGEN-BRAKE', 0.5, 'ブーストを0.8秒以上使ってから止めると、ENが少し戻る',
  { does: { brake: { after: 0.8, share: 0.12 } } });
add('energy', 'bloodfuel', 'ライフバーナー', 'LIFE-BURNER', 0.6, 'ENが切れても、耐久を削ってブーストと飛行を続ける',
  { does: { blood: { share: 0.035, least: 0.1 } } });

// ---------------------------------------------------------------- 撃つ・斬る

add('attack', 'highpower', 'ハイパワー', 'HIGH-POWER', 0.9, '一撃が重くなる。リロードは長くなる',
  { gives: { damage: 1.12, reload: 1.18 } });
add('attack', 'rapid', 'ラピッド', 'RAPID', 0.7, '次の弾が早く出る。1発は軽くなる',
  { gives: { rate: 1.22, damage: 0.9 } });
add('attack', 'extramag', 'マガジン', 'EXTRA-MAG', 0.9, '弾倉が大きくなる。リロードは長くなる',
  { gives: { rounds: 1.34, reload: 1.12 } });
add('attack', 'reloader', 'リローダー', 'RELOADER', 0.6, 'リロードが速くなる。弾倉は小さくなる',
  { gives: { reload: 0.75, rounds: 0.84 } });
add('attack', 'hivelocity', 'ハイベロシティ', 'HI-VELOCITY', 0.7, '弾が速くなって当てやすい。弾は細くなる',
  { gives: { speed: 1.25, size: 0.88 } });
add('attack', 'heavyround', 'ヘビーラウンド', 'HEAVY-ROUND', 0.8, '弾が大きくなって当てやすい。弾は遅くなる',
  { gives: { size: 1.5, speed: 0.88 } });
add('attack', 'longbarrel', 'ロングバレル', 'LONG-BARREL', 0.8, '弾が遠くまで届く。機体の向きは変えにくくなる',
  { gives: { life: 1.35, turn: 0.92 } });
add('attack', 'choke', 'チョーク', 'CHOKE', 0.4, '弾が散らばらず、まとまって飛ぶ',
  { gives: { spread: 0.55 } });
add('attack', 'bruiser', 'ブルーザー', 'BRUISER', 0.8, '当てた相手を大きく吹き飛ばす。威力は少し下がる',
  { gives: { heft: 1.45, damage: 0.95 } });
add('attack', 'hiexplosive', '高性能火薬', 'HI-EXPLOSIVE', 0.8, '爆発の範囲が広がる',
  { gives: { blast: 1.28 } });
add('attack', 'infighter', 'インファイト', 'INFIGHTER', 0.6, '近くの相手に強く、離れた相手に弱くなる',
  { versus: ['near', 1.18, 0.92] });
add('attack', 'marksman', 'マークスマン', 'MARKSMAN', 0.6, '遠くの相手に強く、近くの相手に弱くなる',
  { versus: ['far', 1.2, 0.93] });
add('attack', 'backstab', 'バックスタブ', 'BACKSTAB', 0.5, '相手の背中を撃つと威力が上がる',
  { versus: ['behind', 1.3, 1] });
add('attack', 'skyhunter', 'スカイハンター', 'SKY-HUNTER', 0.6, '空中にいる相手に強くなる',
  { versus: ['airborne', 1.2, 1] });
add('attack', 'giantkiller', '巨人殺し', 'GIANT-KILLER', 0.6, '自分よりずっと重い相手に強くなる',
  { versus: ['heavier', 1.18, 0.95] });
add('attack', 'longedge', 'ロングエッジ', 'LONG-EDGE', 0.7, '剣などの近接武器が遠くまで届く',
  { gives: { edge: 1.28 } });
add('attack', 'lastround', 'ラストラウンド', 'LAST-ROUND', 0.5, '弾倉の最後の1発だけ威力が上がる',
  { shot: ['last', 1.5] });
add('attack', 'opener', 'オープニング', 'OPENER', 0.5, '3秒撃たずにいた後の、最初の1発だけ威力が上がる',
  { shot: ['rested', 1.4] });

// ---------------------------------------------------------------- きっかけ

add('trigger', 'stomp', 'ヒップドロップ', 'STOMP', 1.2, '高い所から着地すると、まわりに衝撃波が広がる',
  { does: { stomp: { over: 13, radius: 11, damage: 32 } } });
add('trigger', 'dashbomb', 'ダッシュボム', 'DASH-BOMB', 0.9, 'ダッシュした場所に小さな爆弾を残す。3秒に1個',
  { does: { drop: { wait: 3, delay: 0.55, radius: 6.5, damage: 26 } } });
add('trigger', 'thorns', 'ソーン', 'THORNS', 0.8, '10m以内から攻撃されると、ダメージの一部をはね返す',
  { does: { thorns: { near: 10, share: 0.3 } } });
add('trigger', 'pulse', 'パルス', 'PULSE', 0.9, 'よろけるほど攻撃されると、まわりを吹き飛ばす。8秒に1回',
  { does: { pulse: { wait: 8, radius: 15, damage: 12, heft: 7 } } });
add('trigger', 'phoenix', 'フェニックス', 'PHOENIX', 1.5, '倒される一撃を1度だけ耐える。もとの耐久は下がる',
  { gives: { hull: 0.88 }, does: { phoenix: { left: 0.2 } } });
add('trigger', 'berserk', 'バーサーク', 'BERSERK', 0.8, '耐久が残り少なくなると攻撃が激しくなる',
  { during: ['low', { damage: 1.2, rate: 1.15 }] });
add('trigger', 'killrush', 'キルラッシュ', 'KILL-RUSH', 0.6, '敵を倒すと全武器の弾が戻り、6秒間速くなる',
  { during: ['killed', { ground: 1.25, air: 1.25 }], does: { rearm: { share: 1 } } });
add('trigger', 'scavenger', 'スカベンジャー', 'SCAVENGER', 0.8, '敵を倒すと耐久が戻る',
  { does: { scavenge: { share: 0.14 } } });
add('trigger', 'quickdraw', 'クイックドロー', 'QUICK-DRAW', 0.5, '武器を持ち替えた直後の1発だけ威力が上がる',
  { shot: ['drawn', 1.3] });
add('trigger', 'justdodge', 'ジャストドッジ', 'JUST-DODGE', 0.6, '弾が目の前まで来てからダッシュすると、ENが戻り次の1発が強くなる',
  { shot: ['dodged', 1.35], does: { dodge: { near: 9, share: 0.3 } } });
add('trigger', 'payback', 'ペイバック', 'PAYBACK', 0.6, '攻撃を受けた直後は、こちらの威力が上がる',
  { during: ['stung', { damage: 1.2 }] });
add('trigger', 'streak', 'コンボメーター', 'STREAK', 0.6, '続けて当てるほど威力が上がる。2.5秒当てないと元に戻る',
  { does: { streak: { each: 0.025, most: 0.2, lasts: 2.5 } } });

// ---------------------------------------------------------------- 動くしかけ

/** Moves the block it is stuck to, and everything on that. As many as you like. */
const moves = (drives, rpm) => ({ unique: false, spins: true, rpm, drives });
add('motion', 'swing', 'スイング', 'SWING', 0.3, '貼りついたブロックを、振り子のように左右へ揺らす', moves('swing', 24));
add('motion', 'piston', 'ピストン', 'PISTON', 0.3, '貼りついたブロックを、プレートの向きへ出し入れする', moves('piston', 40));
add('motion', 'throb', '脈動', 'THROB', 0.3, '貼りついたブロックが、鼓動のようにふくらむ', moves('throb', 60));
add('motion', 'bob', '浮き沈み', 'BOB', 0.3, '貼りついたブロックが、水に浮くように漂う', moves('bob', 12));
add('motion', 'shiver', '振動', 'SHIVER', 0.3, '貼りついたブロックが、エンジンのように細かく震える', moves('shiver', 200));
add('motion', 'ratchet', 'ラチェット', 'RATCHET', 0.3, '貼りついたブロックが、かちりと90度ずつ回る', moves('ratchet', 15));
add('motion', 'hatch', 'ハッチ', 'HATCH', 0.3, 'ロックオンしているあいだ、貼りついたブロックが開く', moves('hatch', 60));
add('motion', 'kickback', 'キックバック', 'KICKBACK', 0.3, '撃つたびに、貼りついたブロックが後ろへ下がって戻る', moves('kickback', 60));

// ---------------------------------------------------------------- 光・かざり

const shine = (shines, bullet) => ({ unique: false, colorable: true, bullet, accent: bullet, shines });
add('light', 'lamp', 'ランプ', 'LAMP', 0.1, '貼った向きを照らす明かり', shine('lamp', 0xfff2c8));
add('light', 'beacon', 'ビーコン', 'BEACON', 0.1, 'ゆっくり点滅する灯り', shine('beacon', 0xff5a5a));
add('light', 'aura', 'オーラ', 'AURA', 0.2, '機体のまわりを光の輪が回る', shine('aura', 0x8cf5ff));
add('light', 'streamer', 'トレイル', 'TRAIL', 0.1, '動いた跡に光の帯が残る', shine('trail', 0x7ab8ff));
add('light', 'smoker', 'スモーク', 'SMOKE', 0.2, '煙を吐き続ける。ブースト中は勢いが増す', shine('smoke', 0xc8d0dc));
add('light', 'crest', '足もとの紋章', 'CREST', 0.1, '着地やダッシュのたびに、足もとへ紋章が広がる', shine('crest', 0xffd35a));

export const PLATES = rows;

// ============================================================
//  What a row says, in words
// ============================================================

/** What each of them is called. */
export const MOD_LABEL = {
  ground: '地上の最高速度', air: '空中の最高速度', spool: '加速', turn: '旋回の速さ', grip: '足もとの食いつき',
  reverse: '後退の力', counter: '切り返しの噴射',
  dash: 'ダッシュの勢い', dashSide: '横ダッシュ', dashFore: '前ダッシュ', dashBack: '後ろダッシュ', dashWait: 'ダッシュの間隔',
  boostCap: 'ブーストの最高速度', boostCost: 'ブーストのEN消費', liftCost: '飛行のEN消費',
  jump: 'ジャンプの力', fall: '落ちる速さ', dive: '急降下の速さ', plant: '着地の硬直',
  airSide: '空中での横移動', airStop: '空中でのブレーキ',
  charge: 'ENの回復', airCharge: '空中でのEN回復', tank: 'ENの容量',
  hull: '耐久', hurt: '受けるダメージ', front: '正面から受けるダメージ', rear: '背中に受けるダメージ',
  flank: '横から受けるダメージ', hurtBlast: '爆風のダメージ', hurtNear: '近距離で受けるダメージ',
  hurtLight: '光の武器のダメージ', shove: '吹き飛ばされ方', poise: 'よろけ方',
  damage: '与えるダメージ', reload: 'リロード時間', rate: '連射の速さ', rounds: '装弾数', speed: '弾の速さ',
  size: '弾の大きさ', life: '射程', spread: '弾の散らばり', heft: '吹き飛ばす力', blast: '爆発の範囲', edge: '近接武器の長さ',
};

/** When each condition holds. `{0}` is where it is set, in game/Gear.js. */
export const WHEN_LABEL = {
  running: '2秒走り続けると', boosting: 'ブースト中', chasing: 'ロックした相手が30m以上先',
  airfire: '空中で射撃中', still: '地上で停止中', low: '耐久30%以下', dashed: 'ダッシュ後0.35秒', brim: 'ENが満タン',
  killed: '撃破後6秒', stung: '被弾後1.5秒',
  near: '14m以内の相手', far: '45m以上先の相手', behind: '相手の背後から', airborne: '空中の相手', heavier: '1.3倍以上重い相手',
  last: '弾倉の最後の1発', rested: '3秒撃たずにいた後の1発', drawn: '持ち替え後1.2秒以内の1発', dodged: '直前回避のあとの1発',
};

const pct = (v) => `${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}%`;

/**
 * Everything one of them does to the numbers, a line each.
 * @returns {{ when: string|null, what: string, by: string, good: boolean }[]}
 */
export function plateLines(meta) {
  const out = [];
  const say = (mods, when) => {
    for (const [k, v] of Object.entries(mods)) {
      const by = SUMS.has(k) ? '▲' : v === 0 ? '−100%' : pct(v);
      out.push({ when, what: MOD_LABEL[k], by, good: SUMS.has(k) ? v > 0 : (v < 1) === LESS.has(k) });
    }
  };
  if (meta.gives) say(meta.gives, null);
  if (meta.during) say(meta.during[1], WHEN_LABEL[meta.during[0]]);
  if (meta.versus) {
    const [who, on, off] = meta.versus;
    say({ damage: on }, WHEN_LABEL[who]);
    if (off !== 1) say({ damage: off }, 'それ以外の相手');
  }
  if (meta.shot) say({ damage: meta.shot[1] }, WHEN_LABEL[meta.shot[0]]);
  return out;
}

/**
 * What a list of them comes to before the fight starts, for the numbers a
 * machine is described by.
 */
export function standing(metas) {
  const m = { ...NO_MODS };
  for (const meta of metas) if (meta.gives) addMods(m, meta.gives);
  return holdMods(m);
}
