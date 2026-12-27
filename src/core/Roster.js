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
 * `by` and `arms` are how it gets about and what it is holding, as `signsOf`
 * reads them off the machine itself. They are written down because the shelf
 * shows a hundred of these at once and looks through all of them for a word,
 * and building a hundred machines to do it is three seconds; a test builds
 * them and holds the two against each other.
 *
 * There was a sentence here for each, about what it is for. A hundred of them
 * is a page to read before anybody gets to play, and they went out of date
 * whenever a machine was rebuilt. No two of these have the same signs.
 *
 * `like` is not shown to anybody. It is what somebody would type who is
 * looking for the wolf.
 */
const is = (size, kind, id, build, by, arms, like = '', label = id.toUpperCase()) => ({
  id, label, size, kind, build, by, arms: arms.split(' '), like,
});

/** How a machine gets about, and what it is holding, whoever built it. */
export function signsOf(stats) {
  return {
    by: stats.fighter ? 'jet' : stats.floatPlates ? 'float' : stats.legs || 'wheels',
    arms: [...new Set(stats.weapons.map((w) => w.equipType))],
  };
}

/** The size classes, smallest first. */
export const SIZE_CLASSES = ['tiny', 'small', 'medium', 'large', 'huge'];

/** The three sorts, and how many in a hundred there are of each. */
export const KINDS = { classic: 70, offbeat: 20, wild: 10 };

export const PRESET_LIST = [
  // ---- tiny
  is('tiny', 'classic', 'gnat', presetGnat, 'jet', 'shot'),
  is('tiny', 'classic', 'mite', presetMite, 2, 'shot laser'),
  is('tiny', 'classic', 'pico', presetPico, 2, 'shot'),
  is('tiny', 'classic', 'sprite', presetSprite, 'float', 'needle', '妖精'),
  is('tiny', 'classic', 'wasp', presetWasp, 'jet', 'needle', '蜂'),
  is('tiny', 'classic', 'pawn', presetPawn, 'wheels', 'shot', '戦車'),
  is('tiny', 'classic', 'hob', presetHob, 2, 'drain blade', '小鬼'),
  is('tiny', 'offbeat', 'spark', presetSpark, 'float', 'laser'),
  is('tiny', 'offbeat', 'tick', presetTick, 2, 'blade'),
  is('tiny', 'offbeat', 'quill', presetQuill, 4, 'magnum spread'),

  // ---- small
  is('small', 'classic', 'dart', presetDart, 'jet', 'beam missile', '飛行機'),
  is('small', 'classic', 'grunt', presetGrunt, 2, 'gatling', '量産機'),
  is('small', 'classic', 'rook', presetRook, 2, 'spread shield', '重装'),
  is('small', 'classic', 'sabre', presetSabre, 2, 'blade parry', '剣士'),
  is('small', 'classic', 'kage', presetKage, 2, 'blade warp', '忍者'),
  is('small', 'classic', 'kite', presetKite, 2, 'beam'),
  is('small', 'classic', 'swift', presetSwift, 2, 'burst shot', '二丁拳銃'),
  is('small', 'classic', 'ranger', presetRanger, 2, 'remote charge', '弓使い'),
  is('small', 'classic', 'warden', presetWarden, 2, 'magnum shield', '警備'),
  is('small', 'classic', 'mason', presetMason, 2, 'pile roller', '重機'),
  is('small', 'classic', 'mercy', presetMercy, 2, 'bubble freeze', '救護'),
  is('small', 'classic', 'jolt', presetJolt, 2, 'chain emp'),
  is('small', 'classic', 'hoplite', presetHoplite, 2, 'lance shield', '槍兵'),
  is('small', 'classic', 'harrier', presetHarrier, 'jet', 'burst missile', '飛行機'),
  is('small', 'classic', 'dune', presetDune, 'wheels', 'gatling mine', '車'),
  is('small', 'classic', 'sled', presetSled, 'float', 'beam repulse', '戦車'),
  is('small', 'offbeat', 'hopper', presetHopper, 1, 'beam laser shot blade', '', 'POGO'),
  is('small', 'offbeat', 'scarab', presetScarab, 4, 'gatling spread', '虫'),
  is('small', 'offbeat', 'pip', presetPip, 'float', 'missile sniper spread', '砲台'),
  is('small', 'offbeat', 'fang', presetFang, 4, 'shot blade', '狼'),
  is('small', 'wild', 'kasa', presetKasa, 1, 'orbital shot', 'お化け'),
  is('small', 'wild', 'rota', presetRota, 'wheels', 'chakram shot', '車輪'),

  // ---- medium
  is('medium', 'classic', 'vesper', presetVesper, 'float', 'blade laser missile'),
  is('medium', 'classic', 'biped', presetBiped, 2, 'missile shot laser gatling', '', 'STRIDER'),
  is('medium', 'classic', 'multileg', presetMultileg, 4, 'spread missile beam', '虫', 'CRAWLER'),
  is('medium', 'classic', 'lance', presetLance, 2, 'sniper blade shot'),
  is('medium', 'classic', 'turtle', presetTurtle, 4, 'shield missile spread magnum', '亀'),
  is('medium', 'classic', 'paladin', presetPaladin, 2, 'blade shield', '騎士'),
  is('medium', 'classic', 'ronin', presetRonin, 2, 'blade wave', '武者'),
  is('medium', 'classic', 'marshal', presetMarshal, 2, 'beam marker', '隊長機'),
  is('medium', 'classic', 'vulcan', presetVulcan, 2, 'gatling flak'),
  is('medium', 'classic', 'scope', presetScope, 2, 'railcannon needle sniper', '狙撃'),
  is('medium', 'classic', 'maul', presetMaul, 2, 'hammer repulse'),
  is('medium', 'classic', 'wraith', presetWraith, 'float', 'wave drain', '死神'),
  is('medium', 'classic', 'hussar', presetHussar, 2, 'lance shot', '騎兵'),
  is('medium', 'classic', 'bastion', presetBastion, 2, 'wall shield grenade shot', '盾'),
  is('medium', 'classic', 'corsair', presetCorsair, 2, 'anchor magnum', '海賊'),
  is('medium', 'classic', 'ignis', presetIgnis, 2, 'flame napalm', '炎'),
  is('medium', 'classic', 'glacier', presetGlacier, 2, 'freeze splitter', '氷'),
  is('medium', 'classic', 'tempest', presetTempest, 2, 'chain vortex', '雷神'),
  is('medium', 'classic', 'seraph', presetSeraph, 'float', 'laser bits', '天使'),
  is('medium', 'classic', 'eclipse', presetEclipse, 2, 'sawring orbital', '神像'),
  is('medium', 'classic', 'howitzer', presetHowitzer, 2, 'spread grenade barrage', '砲撃'),
  is('medium', 'classic', 'boxer', presetBoxer, 2, 'fist blade', '格闘'),
  is('medium', 'classic', 'oracle', presetOracle, 2, 'turret orbital', 'レーダー'),
  is('medium', 'classic', 'trident', presetTrident, 2, 'sweep bubble', '海神'),
  is('medium', 'classic', 'panzer', presetPanzer, 'wheels', 'cluster gatling', '戦車'),
  is('medium', 'classic', 'falcon', presetFalcon, 'jet', 'chain missile beam', '飛行機'),
  is('medium', 'classic', 'helix', presetHelix, 'float', 'gatling barrage napalm', 'ヘリ'),
  is('medium', 'offbeat', 'bits', presetBits, 1, 'beam missile shot', '', 'FUNNEL'),
  is('medium', 'offbeat', 'sagitta', presetSagitta, 4, 'missile blade sniper', '半人半馬'),
  is('medium', 'offbeat', 'triad', presetTriad, 3, 'grenade gatling laser'),
  is('medium', 'offbeat', 'raptor', presetRaptor, 2, 'spread grenade shot', '恐竜'),
  is('medium', 'offbeat', 'naga', presetNaga, 'float', 'shot missile blade beam', '蛇'),
  is('medium', 'offbeat', 'crane', presetCrane, 2, 'spread sniper shot'),
  is('medium', 'offbeat', 'bias', presetBias, 2, 'missile blade shield shot'),
  is('medium', 'wild', 'manus', presetManus, 5, 'wave laser missile', '手'),
  is('medium', 'wild', 'jester', presetJester, 2, 'bouncer spread', '道化'),
  is('medium', 'wild', 'manta', presetManta, 'jet', 'mine laser', 'エイ'),
  is('medium', 'wild', 'scorpio', presetScorpio, 6, 'pile anchor shot', 'サソリ'),

  // ---- large
  is('large', 'classic', 'titan', presetTitan, 2, 'spread missile grenade gatling beam'),
  is('large', 'classic', 'spider', presetSpider, 6, 'missile gatling laser spread', '蜘蛛'),
  is('large', 'classic', 'hauler', presetHauler, 'float', 'spread gatling sniper missile'),
  is('large', 'classic', 'anvil', presetAnvil, 2, 'beam gatling grenade'),
  is('large', 'classic', 'goliath', presetGoliath, 2, 'hammer cluster', '巨人'),
  is('large', 'classic', 'baron', presetBaron, 2, 'blade whip', '騎士'),
  is('large', 'classic', 'arsenal', presetArsenal, 2, 'barrage flak cluster grenade missile', '砲撃'),
  is('large', 'classic', 'shogun', presetShogun, 2, 'blade barrage', '武者'),
  is('large', 'classic', 'sentinel', presetSentinel, 2, 'laser repulse', '番人'),
  is('large', 'classic', 'atlas', presetAtlas, 2, 'pile mine railcannon'),
  is('large', 'classic', 'archon', presetArchon, 'float', 'vortex timebomb', '司祭'),
  is('large', 'classic', 'juggernaut', presetJuggernaut, 'wheels', 'railcannon cluster flak roller', '戦車'),
  is('large', 'classic', 'condor', presetCondor, 'jet', 'flak napalm cluster', '飛行機'),
  is('large', 'offbeat', 'wyvern', presetWyvern, 'jet', 'missile beam grenade shot blade', '竜'),
  is('large', 'offbeat', 'asura', presetAsura, 2, 'missile blade gatling magnum', '四本腕'),
  is('large', 'offbeat', 'brute', presetBrute, 4, 'missile grenade spread gatling blade', 'ゴリラ'),
  is('large', 'offbeat', 'myriapod', presetMyriapod, 8, 'sniper blade shot missile laser grenade', '虫'),
  is('large', 'wild', 'gemini', presetGemini, 3, 'anchor spread missile'),
  is('large', 'wild', 'hydra', presetHydra, 4, 'vortex spread beam', '竜'),
  is('large', 'wild', 'izba', presetIzba, 2, 'cluster wave mine', '家'),

  // ---- huge
  is('huge', 'classic', 'colossus', presetColossus, 2, 'shield missile gatling sniper magnum'),
  is('huge', 'classic', 'leviathan', presetLeviathan, 8, 'laser beam spread grenade missile', '虫'),
  is('huge', 'classic', 'fortress', presetFortress, 'float', 'beam gatling missile sniper spread', '要塞'),
  is('huge', 'classic', 'emperor', presetEmperor, 2, 'splitter orbital laser', '皇帝'),
  is('huge', 'classic', 'gigas', presetGigas, 2, 'fist sweep', '巨人'),
  is('huge', 'classic', 'behemoth', presetBehemoth, 4, 'railcannon grenade missile gatling flak'),
  is('huge', 'classic', 'armada', presetArmada, 'float', 'laser beam grenade missile flak', '戦艦'),
  is('huge', 'offbeat', 'kraken', presetKraken, 'float', 'missile laser beam blade spread', 'タコ'),
  is('huge', 'offbeat', 'mammoth', presetMammoth, 4, 'whip lance repulse cluster grenade', 'マンモス'),
  is('huge', 'wild', 'tatsu', presetTatsu, 'float', 'charge orbital vortex', '竜'),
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
