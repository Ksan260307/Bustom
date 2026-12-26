import { Assembly } from './Assembly.js';
import {
  presetAnvil, presetBiped, presetBits, presetColossus, presetDart, presetFortress,
  presetGnat, presetHauler, presetHopper, presetLance, presetLeviathan, presetMite,
  presetMultileg, presetMyriapod, presetPip, presetQuill, presetScarab, presetSpark,
  presetSpider, presetTick, presetTitan, presetTurtle, presetVesper, presetWyvern,
} from './Presets.js';
import {
  presetAsura, presetBias, presetBrute, presetCrane, presetFang, presetKraken, presetNaga,
  presetRaptor, presetSagitta, presetTriad,
} from './PresetsOdd.js';
import {
  presetGemini, presetHydra, presetIzba, presetJester, presetKasa, presetManta,
  presetManus, presetRota, presetScorpio, presetTatsu,
} from './PresetsStrange.js';
import {
  presetBastion, presetBoxer, presetCorsair, presetEclipse, presetGlacier, presetGrunt,
  presetHoplite, presetHowitzer, presetHussar, presetIgnis, presetJolt, presetKage,
  presetKite, presetMarshal, presetMason, presetMaul, presetMercy, presetOracle,
  presetPaladin, presetPico, presetRanger, presetRonin, presetRook, presetSabre,
  presetScope, presetSeraph, presetSprite, presetSwift, presetTempest, presetTrident,
  presetVulcan, presetWarden, presetWraith,
} from './PresetsLine.js';
import {
  presetArchon, presetArsenal, presetAtlas, presetBaron, presetEmperor, presetGigas,
  presetGoliath, presetSentinel, presetShogun,
} from './PresetsBig.js';
import {
  presetArmada, presetBehemoth, presetCondor, presetDune, presetFalcon, presetHarrier,
  presetHelix, presetHob, presetJuggernaut, presetMammoth, presetPanzer, presetPawn,
  presetSled, presetWasp,
} from './PresetsWheels.js';

// ============================================================
//  The roster: the hundred machines that come with the game.
//
//  What each of them is built out of is in the Presets files. This is the
//  list: the one place that says there is such a machine, how big it is,
//  what sort of thing it is, and what it is for.
//
//  ---- what sort of thing
//
//  Seventy of them are what somebody who has never seen this game would draw
//  if they were asked for a robot, or a tank, or a jet: a head, two arms, two
//  legs, and something in its hand. Twenty are what you get when one of those
//  answers is changed: three legs, four arms, a wolf. Ten are what you get
//  when the question is ignored. The strange ones are the ones people talk
//  about, and they are only strange while most of the rest are not: with a
//  roster that is all exceptions there is nothing for them to be one to.
// ============================================================

/**
 * One line of it.
 *
 * `size` is a class, not a measurement: the real height comes off the built
 * machine. It is here so a run can escalate by scale rather than only by
 * numbers, and so the shelf can be read in an order that means something.
 *
 * `blurb` says what the machine is FOR: one line, about the job rather than
 * the parts. The picture already covers the parts.
 */
const is = (size, kind, id, build, blurb, label = id.toUpperCase()) => ({ id, label, size, kind, build, blurb });

/** The size classes, smallest first. */
export const SIZE_CLASSES = ['tiny', 'small', 'medium', 'large', 'huge'];

/** The three sorts, and how many in a hundred there are of each. */
export const KINDS = { classic: 70, offbeat: 20, wild: 10 };

export const PRESET_LIST = [
  // ---- tiny
  is('tiny', 'classic', 'gnat', presetGnat, '最小。銃1つと推進だけ。当てられなければ勝てる'),
  is('tiny', 'classic', 'mite', presetMite, '二脚の斥候。軽く、素直に歩く'),
  is('tiny', 'classic', 'pico', presetPico, '頭でっかちの豆二脚。指まで全部そろっている'),
  is('tiny', 'classic', 'sprite', presetSprite, '四枚羽の妖精。浮いたまま針で刺して離れる'),
  is('tiny', 'classic', 'wasp', presetWasp, '二つのローターで飛ぶ蜂。針を続けて撃ち込む'),
  is('tiny', 'classic', 'pawn', presetPawn, '手のひら戦車。いちばん小さくても戦車は戦車'),
  is('tiny', 'classic', 'hob', presetHob, '逆関節の小鬼。跳びついて両手の爪でひっかく'),
  is('tiny', 'offbeat', 'spark', presetSpark, '球体の周りをビットが回る。脚は無い'),
  is('tiny', 'offbeat', 'tick', presetTick, 'ブレードだけ。近づけなければ何もできない'),
  is('tiny', 'offbeat', 'quill', presetQuill, 'コアが小さい。同じ重さで最も脆く、最も身軽'),

  // ---- small
  is('small', 'classic', 'dart', presetDart, '翼のある高速機。地上に降りない'),
  is('small', 'classic', 'grunt', presetGrunt, '一つ目の量産機。回転銃を抱えて数で押す'),
  is('small', 'classic', 'rook', presetRook, '身の丈の盾を持つ小さな重装。近づいて散弾を撃つ'),
  is('small', 'classic', 'sabre', presetSabre, '細剣の決闘機。受け流してから四連で斬る'),
  is('small', 'classic', 'kage', presetKage, '忍び。残像を置いて背後に跳び、刀で斬る'),
  is('small', 'classic', 'kite', presetKite, '大きな翼の軽量機。滑空しながら両手で撃つ'),
  is('small', 'classic', 'swift', presetSwift, '地面を滑って走る二丁拳銃。止まらないのが身上'),
  is('small', 'classic', 'ranger', presetRanger, '外套の弓使い。物陰でためて、遠くから射抜く'),
  is('small', 'classic', 'warden', presetWarden, '回転灯の警備機。丸盾で止めて大口径で撃つ'),
  is('small', 'classic', 'mason', presetMason, '作業用の重機。右腕の杭打ちが何でも貫く'),
  is('small', 'classic', 'mercy', presetMercy, '白い救護機。自分を直しながら泡で足を止める'),
  is('small', 'classic', 'jolt', presetJolt, '放電する爪。群れの中へ飛び込んで感電させる'),
  is('small', 'classic', 'hoplite', presetHoplite, '青銅色の槍兵。丸盾を構えてまっすぐ突く'),
  is('small', 'classic', 'harrier', presetHarrier, '前進翼の小型戦闘機。曲がりが速い'),
  is('small', 'classic', 'dune', presetDune, '四輪バギー。走りながら荷台の銃座で撃つ'),
  is('small', 'classic', 'sled', presetSled, '浮いて走る戦車。どの向きにも滑って撃つ'),
  is('small', 'offbeat', 'hopper', presetHopper, '一本脚で跳ねる。着地の勢いがそのまま次の跳躍になる', 'POGO'),
  is('small', 'offbeat', 'scarab', presetScarab, '四脚で低く構える。転びにくい'),
  is('small', 'offbeat', 'pip', presetPip, '動かない砲台。射線を通せる場所を選ぶ機体'),
  is('small', 'offbeat', 'fang', presetFang, '狼。脚が体の真下にあり、走って斬り抜ける'),
  is('small', 'wild', 'kasa', presetKasa, '唐傘お化け。一本脚で跳び、宙に浮くと傘が開く'),
  is('small', 'wild', 'rota', presetRota, '一輪の車輪。転がった分だけ回り、円盤を投げる'),

  // ---- medium
  is('medium', 'classic', 'vesper', presetVesper, '足を着けない細身の高機動機。斬って撃てる。迷ったらこれ'),
  is('medium', 'classic', 'biped', presetBiped, '標準的な二脚。歩いて撃ち合う', 'STRIDER'),
  is('medium', 'classic', 'multileg', presetMultileg, '四脚の中型。安定と速さの中間', 'CRAWLER'),
  is('medium', 'classic', 'lance', presetLance, '突撃用の二脚。前に出るためだけの形'),
  is('medium', 'classic', 'turtle', presetTurtle, '厚い甲羅の四脚。削られながら前に出る'),
  is('medium', 'classic', 'paladin', presetPaladin, '剣と盾の騎士。正面から受けて、斬り返す'),
  is('medium', 'classic', 'ronin', presetRonin, '旗を背負った武者。間合いに入れば四連斬り'),
  is('medium', 'classic', 'marshal', presetMarshal, '額飾りの隊長機。標的に印を付けて撃ち抜く'),
  is('medium', 'classic', 'vulcan', presetVulcan, '両腕とも回転銃。弾の壁で押し返す'),
  is('medium', 'classic', 'scope', presetScope, '長い狙撃銃と背中のレーダー。見えたら当たる'),
  is('medium', 'classic', 'maul', presetMaul, '噴射つきの大槌。遅い一発で吹き飛ばす'),
  is('medium', 'classic', 'wraith', presetWraith, '大鎌の死神。浮いて寄り、斬撃を飛ばす'),
  is('medium', 'classic', 'hussar', presetHussar, '羽飾りの突撃騎兵。長い槍を構えて突っ込む'),
  is('medium', 'classic', 'bastion', presetBastion, '両腕が盾の壁役。背中の二門だけで撃ち返す'),
  is('medium', 'classic', 'corsair', presetCorsair, '斧の海賊。錨で引き寄せ、大口径でとどめ'),
  is('medium', 'classic', 'ignis', presetIgnis, '燃料を背負った火炎機。近寄って焼き払う'),
  is('medium', 'classic', 'glacier', presetGlacier, '氷の結晶をまとう。凍らせてから砕く'),
  is('medium', 'classic', 'tempest', presetTempest, '輪を背負う雷神。稲妻が敵から敵へ跳ぶ'),
  is('medium', 'classic', 'seraph', presetSeraph, '六枚翼の熾天使。空から太い光を落とす'),
  is('medium', 'classic', 'eclipse', presetEclipse, '日輪を背負う黒い神像。頭上から光を落とす'),
  is('medium', 'classic', 'howitzer', presetHowitzer, '逆関節の砲撃機。背中の二門で山なりに撃つ'),
  is('medium', 'classic', 'boxer', presetBoxer, '大きな拳の格闘機。殴って、飛ばして、また殴る'),
  is('medium', 'classic', 'oracle', presetOracle, '大皿レーダーの指揮機。砲台を置いて戦わせる'),
  is('medium', 'classic', 'trident', presetTrident, '三つ又の海神。薙ぎ払う光線と泡を使う'),
  is('medium', 'classic', 'panzer', presetPanzer, '上半身は人型、下は履帯。止まらず撃ち続ける'),
  is('medium', 'classic', 'falcon', presetFalcon, '双発の戦闘機。加速すると翼がたたまれる'),
  is('medium', 'classic', 'helix', presetHelix, '武装ヘリ。機首の銃座とロケットで上から掃射'),
  is('medium', 'offbeat', 'bits', presetBits, '浮遊ビットが自分で撃つ。本体は逃げに徹する', 'FUNNEL'),
  is('medium', 'offbeat', 'sagitta', presetSagitta, '四脚の上に上半身。走る向きと撃つ向きが別'),
  is('medium', 'offbeat', 'triad', presetTriad, '三本脚で高く立つ。見下ろしてレーザーを撃つ'),
  is('medium', 'offbeat', 'raptor', presetRaptor, '恐竜。前傾で走り、背中の迫撃砲を起こして撃つ'),
  is('medium', 'offbeat', 'naga', presetNaga, '下半身が蛇。脚が無いので転ばず、滑って寄る'),
  is('medium', 'offbeat', 'crane', presetCrane, '四つ折りの長い脚。背は高いが胴は小さい'),
  is('medium', 'offbeat', 'bias', presetBias, '左右非対称。右腕のドリルと、左の小さな盾'),
  is('medium', 'wild', 'manus', presetManus, '巨大な手。五本の指で歩き、地を這う波を放つ'),
  is('medium', 'wild', 'jester', presetJester, '逆立ちの道化。手で歩き、足の裏から撃つ'),
  is('medium', 'wild', 'manta', presetManta, 'エイ。大きく羽ばたいて飛び、腹から機雷をまく'),
  is('medium', 'wild', 'scorpio', presetScorpio, 'サソリ。爪で引き寄せ、尾の杭でとどめを刺す'),

  // ---- large
  is('large', 'classic', 'titan', presetTitan, '重二脚。踏み出しは遅いが、当たれば終わる'),
  is('large', 'classic', 'spider', presetSpider, '六脚。足場を選ばず、どこでも立てる'),
  is('large', 'classic', 'hauler', presetHauler, '大型の浮遊機。積載を火力に置き換えた形'),
  is('large', 'classic', 'anvil', presetAnvil, 'ほぼコアだけの二脚。同じ重さで最も硬い'),
  is('large', 'classic', 'goliath', presetGoliath, '大斧の巨人。振り下ろすまでが遅く、重い'),
  is('large', 'classic', 'baron', presetBaron, '大剣と外套の黒騎士。長い刃で間合いの外から斬る'),
  is('large', 'classic', 'arsenal', presetArsenal, '全身発射台。狙うより先に、全部撃つ'),
  is('large', 'classic', 'shogun', presetShogun, '総大将。火矢の雨を降らせてから刀を抜く'),
  is('large', 'classic', 'sentinel', presetSentinel, '細く高い番人。盾を広げ、太い光で焼く'),
  is('large', 'classic', 'atlas', presetAtlas, '両肩に長い砲を担ぐ。止まって、撃ち抜く'),
  is('large', 'classic', 'archon', presetArchon, '浮かぶ法衣の司祭。渦で集めて時限弾を置く'),
  is('large', 'classic', 'juggernaut', presetJuggernaut, '履帯四つの超重戦車。二門の主砲で前だけを見る'),
  is('large', 'classic', 'condor', presetCondor, '全翼の爆撃機。上を通りすぎて火を残していく'),
  is('large', 'offbeat', 'wyvern', presetWyvern, '飛行大型機。真上から撃つ'),
  is('large', 'offbeat', 'asura', presetAsura, '四本腕。上の二本で斬り、下の二本で撃つ'),
  is('large', 'offbeat', 'brute', presetBrute, '前腕で歩く類人猿型。前が長く、後ろが短い'),
  is('large', 'offbeat', 'myriapod', presetMyriapod, '八脚の長胴。作れる上限に近い一機'),
  is('large', 'wild', 'gemini', presetGemini, '上半身が二つ、脚は三本。二人三脚で歩く'),
  is('large', 'wild', 'hydra', presetHydra, '三つ首。それぞれ別の武器をくわえ、別々に動く'),
  is('large', 'wild', 'izba', presetIzba, '鶏の脚が生えた家。煙突から子弾をばらまく'),

  // ---- huge
  is('huge', 'classic', 'colossus', presetColossus, '最重量の二脚。近づかれるまでは無敵'),
  is('huge', 'classic', 'leviathan', presetLeviathan, '八脚の巨体。歩く要塞'),
  is('huge', 'classic', 'fortress', presetFortress, '不動の要塞。四隅の砲塔で全周を撃つ'),
  is('huge', 'classic', 'emperor', presetEmperor, '冠と大剣の皇帝機。胸からも太い光を放つ'),
  is('huge', 'classic', 'gigas', presetGigas, '拳の巨神。両腕を撃ち出し、足もとを踏み鳴らす'),
  is('huge', 'classic', 'behemoth', presetBehemoth, '四脚で歩く巨砲。撃つたびに自分も下がる'),
  is('huge', 'classic', 'armada', presetArmada, '空飛ぶ戦艦。三つの砲塔と両舷の砲で囲む'),
  is('huge', 'offbeat', 'kraken', presetKraken, '六本の触手を垂らして浮く。どの腕も武器になる'),
  is('huge', 'offbeat', 'mammoth', presetMammoth, '鋼のマンモス。長い鼻を鞭にし、牙で突く'),
  is('huge', 'wild', 'tatsu', presetTatsu, '長い胴をうねらせて飛ぶ龍。ためて、一気に吐く'),
];

/** Which machines are in a class. */
export function presetsOfSize(size) {
  return PRESET_LIST.filter((p) => p.size === size).map((p) => p.id);
}

/**
 * Keyed by id, the shape everything already asks for.
 *
 * `core` is not a machine — it is the empty starting point the editor
 * offers, and it belongs in this list because that is where somebody looks
 * for it.
 */
export const PRESETS = Object.fromEntries([
  ...PRESET_LIST.map((p) => [p.id, { label: p.label, size: p.size, build: p.build }]),
  ['core', { label: 'コアのみ', size: 'tiny', build: () => Assembly.createDefault() }],
]);
