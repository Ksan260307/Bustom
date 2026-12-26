import { C, both } from '../Frame.js';
import { SHAPE as S } from '../Shapes.js';
import {
  ON, opens, part, round, sways, turns,
} from './Kit.js';

// Heads. Every one comes with its neck, so it looks where the machine looks
// and at whatever it is locked on to from the moment it is put down.

const neck = (f, radius = 0.12) => {
  f.root([0.5, 0.25, 0.5], S.HEX, C.dark, 'COLLAR');
  return f.neck(f.base, [0, 0.1, 0], radius);
};

export const HEADS = [
  part('head-hero', 'ヒーロー頭', '額にV字の飾り、二つの目。迷ったらこれ', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.55, 0], [0.75, 0.75, 0.75], S.BEVEL, C.white, 'HELM');
    f.block(skull, [0, 0.45, 0.32], [0.5, 0.5, 0.25], S.BEVEL, C.dark, 'FACE');
    f.blade(skull, [0, 0.42, 0.48], [0, 0, 0.4], [0.25, 0.25], C.orange, 'CHIN');
    f.blade(skull, [0, 0.95, 0.5], [0, 0.85, -0.7], [0.25, 0.5], C.white, 'CREST', [0, 1, 0]);
    f.block(skull, [0, 0.82, 0.42], [0.25, 0.25, 0.25], S.OCTA, C.orange, 'JEWEL');
    both((s, at) => {
      f.block(skull, at(0.16, 0.57, 0.42), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(skull, at(0.04, 0.78, 0.46), at(0.85, 1.5, 0.15), [0.25, 0.25], C.orange, 'FIN');
      f.blade(skull, at(0.4, 0.9, -0.05), at(0.42, 0.1, 0.1), [0.25, 0.5], C.white, 'CHEEK');
    });
  }),
  part('head-mono', '一つ目頭', '細い窓の中を、目玉が左右に見回す', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.45, 0], [0.75, 0.5, 0.75], S.HEX, C.dark, 'SOCKET');
    f.block(skull, [0, 0.85, -0.03], [1, 0.5, 1], S.DOME, C.white, 'DOME');
    f.block(skull, [0, 0.22, 0.05], [1, 0.25, 1], S.HEX, C.white, 'JAW');
    const eye = f.vane(skull, [0, 0.46, 0], [0, 0.46, 1], 0.08, sways('s', 38, 0.23, 'time', { wave: 'tri' }));
    f.block(eye, [0, 0.46, 0.42], [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'EYE');
    f.blade(skull, [0, 0.95, 0.25], [0, 1.45, -0.55], [0.25, 0.5], C.orange, 'BLADE');
    both((s, at) => f.block(skull, at(0.5, 0.25, 0.25), [0.25, 0.25, 0.5], S.CYLINDER, C.steel, 'HOSE', [70, 0, 0]));
  }),
  part('head-visor', 'バイザー頭', '横一文字に光る窓。すっきりした兵士の顔', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.5, -0.05], [0.75, 0.75, 0.75], S.BEVEL, C.white, 'HELM');
    f.block(skull, [0, 0.58, 0.28], [0.75, 0.25, 0.25], S.BEVEL, C.glow, 'VISOR');
    f.block(skull, [0, 0.27, 0.25], [0.5, 0.25, 0.5], S.BEVEL, C.dark, 'MASK');
    f.blade(skull, [0, 0.8, 0.6], [0, 0.95, -0.6], [0.75, 0.25], C.white, 'PEAK', [0, 1, 0]);
    both((s, at) => {
      f.block(skull, at(0.42, 0.5, -0.05), [0.25, 0.5, 0.5], S.HEX, C.dark, 'EAR', [0, 0, 90]);
      f.blade(skull, at(0.46, 0.5, 0.05), at(0.55, 1.2, -0.55), [0.25, 0.25], C.orange, 'AERIAL');
    });
  }),
  part('head-knight', '騎士兜', '縦の細い隙間から光る目。羽根飾りが風になびく', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.55, 0], [0.75, 0.75, 0.75], S.CYLINDER, C.white, 'HELM');
    f.block(skull, [0, 0.98, 0], [0.75, 0.25, 0.75], S.DOME, C.white, 'CROWN');
    f.block(skull, [0, 0.62, 0.28], [0.75, 0.25, 0.25], S.BEVEL, C.glow, 'SLIT');
    f.blade(skull, [0, 1.15, 0.36], [0, 0.05, 0.5], [0.25, 0.25], C.orange, 'NASAL');
    f.blade(skull, [0, 0.45, 0.62], [0, 0.05, 0.05], [0.75, 0.25], C.white, 'BEVOR');
    const quill = f.vane(skull, [0, 1.0, -0.15], [0, 1.4, -0.35], 0.06, sways('x', 5, 0.8));
    f.blade(quill, [0, 1.0, -0.05], [0, 1.75, -0.45], [0.25, 0.5], C.orange, 'PLUME');
    const tail = f.vane(quill, [0, 1.6, -0.45], [0, 1.3, -1], 0.05, sways('x', 8, 0.8, 'time', { phase: 0.25 }));
    f.blade(tail, [0, 1.75, -0.35], [0, 0.85, -1.15], [0.25, 0.5], C.orange, 'PLUME');
  }),
  part('head-kabuto', '侍兜', '三日月の前立てと、段になったしころ', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.5, 0], [0.5, 0.5, 0.5], S.BEVEL, C.dark, 'FACE');
    f.block(skull, [0, 0.93, 0], [1, 0.5, 1], S.DOME, C.dark, 'BOWL');
    f.blade(skull, [0, 0.75, 0.85], [0, 0.8, -0.2], [1, 0.25], C.white, 'BRIM', [0, 1, 0]);
    f.block(skull, [0, 0.4, 0.22], [0.5, 0.25, 0.25], S.PRISM, C.orange, 'MENPO');
    both((s, at) => {
      f.block(skull, at(0.13, 0.56, 0.25), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(skull, at(0, 0.9, 0.52), at(0.55, 1.25, 0.5), [0.25, 0.25], C.yellow, 'MOON');
      f.blade(skull, at(0.42, 1.05, 0.5), at(0.55, 1.95, 0.4), [0.25, 0.25], C.yellow, 'MOON');
      f.span(skull, at(0.42, 0.75, -0.1), at(0.72, 0.25, -0.15), [0.25, 1], S.BEVEL, C.white, 'SHIKORO');
    });
    f.span(skull, [0, 0.75, -0.42], [0, 0.22, -0.72], [1, 0.25], S.BEVEL, C.white, 'SHIKORO');
  }),
  part('head-wolf', '狼頭', '耳を動かし、撃つと吠える', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.5, 0], [0.75, 0.75, 0.75], S.BEVEL, C.white, 'SKULL');
    f.blade(skull, [0, 0.62, 0], [0, 0.45, 1.35], [0.5, 0.5], C.white, 'MUZZLE', [0, 1, 0]);
    f.block(skull, [0, 0.5, 1.12], [0.25, 0.25, 0.25], S.OCTA, C.dark, 'NOSE');
    const jaw = f.vane(skull, [0, 0.25, 0.1], [0, 0.22, 1], 0.08, opens('x', 28, 'recoil'));
    f.blade(jaw, [0, 0.28, 0], [0, 0.22, 1.05], [0.5, 0.25], C.dark, 'JAW', [0, 1, 0]);
    both((s, at) => {
      f.block(skull, at(0.24, 0.66, 0.36), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      const ear = f.vane(skull, at(0.24, 0.8, -0.1), at(0.35, 1.4, -0.2), 0.06, sways('x', 9, 0.31, 'time', { wave: 'noise', phase: s * 0.3 }));
      f.blade(ear, at(0.2, 0.7, -0.05), at(0.42, 1.55, -0.2), [0.25, 0.5], C.white, 'EAR');
      f.blade(skull, at(0.3, 0.75, 0.05), at(0.55, 0.1, -0.5), [0.25, 0.5], C.orange, 'RUFF');
    });
  }),
  part('head-dragon', '竜頭', '後ろへ伸びる角。撃つと顎が開く', ON.TOP, (f) => {
    const skull = f.block(neck(f, 0.14), [0, 0.5, 0], [0.75, 0.75, 0.75], S.HEX, C.dark, 'SKULL');
    f.blade(skull, [0, 0.75, -0.55], [0, 0.5, 1.5], [0.75, 0.5], C.white, 'BROW', [0, 1, 0]);
    const jaw = f.vane(skull, [0, 0.2, 0], [0, 0.15, 1], 0.09, opens('x', 32, 'recoil'));
    f.blade(jaw, [0, 0.25, -0.25], [0, 0.15, 1.2], [0.5, 0.25], C.white, 'JAW', [0, 1, 0]);
    f.block(jaw, [0, 0.32, 0.45], [0.25, 0.25, 0.5], S.BEVEL, C.orange, 'TONGUE');
    both((s, at) => {
      f.block(skull, at(0.28, 0.62, 0.38), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(skull, at(0.25, 0.75, 0.05), at(0.5, 1.5, -1.35), [0.25, 0.25], C.orange, 'HORN');
      f.blade(skull, at(0.15, 0.5, 0.15), at(0.85, 0.5, -0.95), [0.25, 0.75], C.white, 'FRILL');
      f.blade(skull, at(0.14, 0.4, 1.0), at(0.16, 0.05, 1.05), [0.25, 0.25], C.white, 'FANG');
    });
  }),
  part('head-hawk', '鷹頭', '鋭いくちばしと、逆立つ冠羽', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.52, 0], [0.75, 0.75, 0.75], S.SPHERE, C.white, 'SKULL');
    f.blade(skull, [0, 0.72, 0.1], [0, 0.35, 1.15], [0.5, 0.25], C.orange, 'BEAK', [0, 1, 0]);
    f.blade(skull, [0, 0.4, 0.95], [0, 0.05, 0.98], [0.25, 0.25], C.orange, 'HOOK');
    f.blade(skull, [0, 0.78, 0.6], [0, 0.95, -0.5], [0.75, 0.25], C.white, 'BROW', [0, 1, 0]);
    both((s, at) => f.block(skull, at(0.26, 0.6, 0.3), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE'));
    for (let i = 0; i < 3; i++) {
      const crest = f.vane(skull, [0, 0.8 - i * 0.18, -0.25], [0, 1.15 - i * 0.3, -0.9], 0.05, sways('x', 6, 0.5, 'time', { phase: i * 0.15 }));
      f.blade(crest, [0, 0.8 - i * 0.18, -0.1], [0, 1.45 - i * 0.42, -1.2 + i * 0.1], [0.25, 0.5], i % 2 ? C.dark : C.orange, 'CREST');
    }
  }),
  part('head-mantis', 'カマキリ頭', '大きな複眼。口元の牙が絶えず動く', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.5, 0], [0.5, 0.5, 0.5], S.OCTA, C.dark, 'SKULL');
    f.blade(skull, [0, 0.95, 0.05], [0, 0, 0.4], [1, 0.5], C.white, 'FACE');
    both((s, at) => {
      f.block(skull, at(0.42, 0.78, 0.08), [0.5, 0.75, 0.5], S.SPHERE, C.glow, 'EYE', [0, 0, -28 * s]);
      const fang = f.vane(skull, at(0.12, 0.15, 0.35), at(0.12, -0.2, 0.5), 0.05, sways('s', 14, 1.7, 'time', { phase: s > 0 ? 0 : 0.5 }));
      f.blade(fang, at(0.2, 0.2, 0.35), at(0.04, -0.3, 0.5), [0.25, 0.25], C.orange, 'FANG');
      const feeler = f.vane(skull, at(0.12, 0.9, 0.1), at(0.35, 1.5, 0.2), 0.04, sways('x', 12, 0.45, 'time', { phase: s * 0.2 }));
      f.blade(feeler, at(0.1, 0.85, 0.1), at(0.6, 2.1, 0.35), [0.25, 0.25], C.dark, 'FEELER');
    });
  }),
  part('head-beetle', 'カブトムシ頭', '先が二股の大角。ロックオンで角を構える', ON.TOP, (f) => {
    const skull = f.block(neck(f, 0.14), [0, 0.45, 0], [1, 0.5, 0.75], S.BEVEL, C.dark, 'SKULL');
    f.block(skull, [0, 0.72, -0.05], [1, 0.5, 1], S.DOME, C.white, 'SHELL');
    both((s, at) => f.block(skull, at(0.42, 0.45, 0.3), [0.25, 0.25, 0.25], S.SPHERE, C.glow, 'EYE'));
    const horn = f.vane(skull, [0, 0.55, 0.3], [0, 0.95, 1.2], 0.11, opens('x', 26, 'aim'));
    f.span(horn, [0, 0.55, 0.25], [0, 1.05, 1.35], [0.25, 0.25], S.HEX, C.white, 'HORN');
    both((s, at) => {
      f.blade(horn, at(0, 0.95, 1.2), at(0.45, 1.6, 1.6), [0.25, 0.25], C.white, 'TINE');
      f.blade(horn, at(0.28, 1.35, 1.45), at(0.3, 1.85, 1.35), [0.25, 0.25], C.orange, 'TIP');
    });
  }),
  part('head-shark', '鮫頭', '背びれの付いた流線型。撃つと噛みつく', ON.TOP, (f) => {
    const skull = f.block(neck(f, 0.14), [0, 0.5, 0], [0.75, 0.5, 0.75], S.BEVEL, C.dark, 'SKULL');
    f.blade(skull, [0, 0.8, -1.1], [0, 0.6, 1.5], [1, 0.75], C.white, 'SNOUT', [0, 1, 0]);
    f.blade(skull, [0, 0.8, 0.1], [0, 1.75, -0.55], [0.25, 0.75], C.white, 'DORSAL');
    const jaw = f.vane(skull, [0, 0.25, -0.05], [0, 0.2, 1], 0.09, opens('x', 26, 'recoil'));
    f.blade(jaw, [0, 0.24, -0.35], [0, 0.26, 1.1], [0.75, 0.25], C.steel, 'JAW', [0, 1, 0]);
    f.block(skull, [0, 0.42, 0.62], [0.5, 0.25, 0.25], S.PRISM, C.white, 'TEETH', [180, 0, 0]);
    both((s, at) => {
      f.block(skull, at(0.36, 0.68, 0.35), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(skull, at(0.1, 0.5, 0.05), at(1.15, 0.2, -0.75), [0.75, 0.25], C.white, 'FIN', [0, 1, 0]);
    });
  }),
  part('head-angler', 'アンコウ頭', '額の先で提灯が揺れる。口は開きっぱなし', ON.TOP, (f) => {
    const skull = f.block(neck(f, 0.14), [0, 0.62, -0.1], [1, 1, 1], S.SPHERE, C.dark, 'SKULL');
    f.blade(skull, [0, 1.15, 0.75], [0, 0.85, -0.6], [1, 0.25], C.white, 'BROW', [0, 1, 0]);
    f.block(skull, [0, 0.42, 0.35], [0.75, 0.25, 0.5], S.BEVEL, C.black, 'MOUTH');
    f.blade(skull, [0, 0.2, 0.75], [0, 0.2, -0.5], [1, 0.25], C.white, 'JAW', [0, 1, 0]);
    both((s, at) => {
      f.blade(skull, at(0.2, 0.2, 0.55), at(0.22, 0.75, 0.6), [0.25, 0.25], C.white, 'FANG');
      f.block(skull, at(0.4, 0.85, 0.2), [0.25, 0.25, 0.25], S.SPHERE, C.yellow, 'EYE');
    });
    const rod = f.vane(skull, [0, 1.1, 0.1], [0, 1.6, 0.5], 0.05, sways('x', 6, 0.5));
    f.blade(rod, [0, 1.0, 0], [0, 1.75, 0.7], [0.25, 0.25], C.white, 'ROD');
    const line = f.vane(rod, [0, 1.65, 0.65], [0, 1.3, 1.1], 0.04, sways('s', 12, 0.6));
    f.blade(line, [0, 1.72, 0.6], [0, 1.25, 1.15], [0.25, 0.25], C.white, 'ROD');
    f.block(line, [0, 1.2, 1.18], [0.5, 0.5, 0.5], S.SPHERE, C.glow, 'LURE');
  }),
  part('head-skull', '髑髏頭', '落ちくぼんだ眼窩。顎がかたかた鳴る', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.68, 0], [0.75, 0.75, 1], S.SPHERE, C.white, 'CRANIUM');
    const face = f.block(skull, [0, 0.52, 0.3], [0.5, 0.5, 0.5], S.BEVEL, C.white, 'FACE');
    both((s, at) => {
      f.block(face, at(0.17, 0.62, 0.46), [0.25, 0.25, 0.25], S.SPHERE, C.black, 'SOCKET');
      f.block(face, at(0.17, 0.62, 0.56), [0.25, 0.25, 0.25], S.OCTA, C.glow, 'EYE');
      f.blade(face, at(0.3, 0.5, 0.45), at(0.35, 0.35, -0.2), [0.25, 0.25], C.white, 'CHEEK');
    });
    f.block(face, [0, 0.42, 0.52], [0.25, 0.25, 0.25], S.PYRAMID, C.black, 'NOSE');
    const jaw = f.vane(skull, [0, 0.35, 0.05], [0, 0.15, 0.6], 0.07, sways('x', 7, 3, 'time', { offset: 5, amp2: 5, freq2: 0.4 }));
    f.block(jaw, [0, 0.13, 0.36], [0.5, 0.25, 0.5], S.BEVEL, C.white, 'JAW');
  }),
  part('head-tv', 'テレビ頭', '光る画面に二本のアンテナ。横のつまみ付き', ON.TOP, (f) => {
    const box = f.block(neck(f), [0, 0.7, 0], [1.25, 1, 0.75], S.BEVEL, C.brown, 'CABINET');
    f.block(box, [-0.12, 0.72, 0.36], [0.75, 0.75, 0.25], S.BEVEL, C.dark, 'BEZEL');
    f.block(box, [-0.12, 0.72, 0.42], [0.5, 0.5, 0.25], S.BEVEL, C.glow, 'SCREEN');
    f.block(box, [0.45, 0.88, 0.38], [0.25, 0.25, 0.25], S.CYLINDER, C.yellow, 'KNOB', [90, 0, 0]);
    f.block(box, [0.45, 0.58, 0.38], [0.25, 0.25, 0.25], S.CYLINDER, C.steel, 'KNOB', [90, 0, 0]);
    f.block(box, [0, 0.72, -0.45], [0.75, 0.75, 0.5], S.BEVEL, C.dark, 'TUBE');
    both((s, at) => {
      const wire = f.vane(box, at(0.06, 1.2, 0), at(0.4, 1.8, 0), 0.04, sways('s', 5, 1.1, 'time', { phase: s * 0.2 }));
      f.span(wire, at(0.08, 1.2, 0), at(0.55, 2.1, 0), [0.25, 0.25], S.CONE, C.steel, 'AERIAL');
    });
  }, { own: true }),
  part('head-camera', '映写機頭', '二つのリールが回り、レンズが相手を追う', ON.TOP, (f) => {
    const box = f.block(neck(f), [0, 0.55, 0], [0.5, 0.75, 1], S.BEVEL, C.dark, 'BODY');
    f.span(box, [0, 0.55, 0.4], [0, 0.55, 0.95], [0.5, 0.5], S.CYLINDER, C.steel, 'LENS');
    f.block(box, [0, 0.55, 0.92], [0.5, 0.25, 0.5], S.CYLINDER, C.glow, 'GLASS', [90, 0, 0]);
    f.block(box, [0, 0.85, 0.75], [0.75, 0.25, 0.5], S.BEVEL, C.white, 'HOOD');
    [[0.38, 1.28], [-0.4, 1.4]].forEach(([z, y], i) => {
      const reel = f.vane(box, [0.02, y, z], [1, y, z], 0.08, turns(0.5 + i * 0.12));
      f.block(reel, [0, y, z], [0.75, 0.25, 0.75], S.TORUS, C.white, 'REEL', [0, 0, 90]);
      f.span(reel, [0, y - 0.35, z], [0, y + 0.35, z], [0.25, 0.25], S.BOX, C.orange, 'SPOKE');
    });
  }),
  part('head-dome', 'ドーム頭', '透ける窓の中で、灯りがくるくる回る', ON.TOP, (f) => {
    const deck = f.block(neck(f), [0, 0.35, 0], [1, 0.25, 1], S.CYLINDER, C.white, 'DECK');
    const lamp = f.vane(deck, [0, 0.5, 0], [0, 1, 0], 0.1, turns(0.7));
    f.block(lamp, [0, 0.62, 0.22], [0.25, 0.25, 0.5], S.BEVEL, C.glow, 'LAMP');
    f.block(lamp, [0, 0.62, -0.15], [0.5, 0.25, 0.25], S.BEVEL, C.dark, 'REFLECTOR');
    f.block(deck, [0, 0.98, 0], [0.75, 0.25, 0.75], S.DOME, C.white, 'CAP');
    round(4, (out) => f.span(deck, out(0.42, 0.4), out(0.36, 0.95), [0.25, 0.25], S.HEX, C.dark, 'FRAME'), 0.5);
    f.blade(deck, [0, 1.0, 0], [0, 1.75, -0.2], [0.25, 0.25], C.orange, 'AERIAL');
  }),
  part('head-sensor', '三つ目センサー', '大中小の三つのレンズ。顔のない索敵機', ON.TOP, (f) => {
    const box = f.block(neck(f), [0, 0.55, 0], [1, 0.75, 0.5], S.BEVEL, C.white, 'HOUSING');
    [[-0.2, 0.55, 0.75], [0.32, 0.75, 0.5], [0.32, 0.38, 0.25]].forEach(([x, y, d]) => {
      f.block(box, [x, y, 0.3], [d, 0.5, d], S.CYLINDER, C.dark, 'BARREL', [90, 0, 0]);
      f.block(box, [x, y, 0.5], [Math.max(0.25, d - 0.25), 0.25, Math.max(0.25, d - 0.25)], S.CYLINDER, C.glow, 'LENS', [90, 0, 0]);
    });
    f.blade(box, [-0.75, 1.0, 0.2], [0.75, 1.0, 0.2], [0.25, 0.75], C.orange, 'HOOD');
    f.span(box, [-0.42, 0.9, -0.2], [-0.42, 1.7, -0.25], [0.25, 0.25], S.HEX, C.dark, 'MAST');
  }),
  part('head-noh', '能面', '白い面に長い黒髪。向きで表情が変わる', ON.TOP, (f) => {
    const skull = f.block(neck(f), [0, 0.6, -0.05], [0.75, 0.75, 0.75], S.SPHERE, C.black, 'HEAD');
    f.block(skull, [0, 0.55, 0.2], [0.75, 1, 0.5], S.SPHERE, C.white, 'MASK');
    both((s, at) => {
      f.block(skull, at(0.16, 0.65, 0.4), [0.25, 0.25, 0.25], S.OCTA, C.black, 'EYE');
      const hair = f.vane(skull, at(0.36, 0.6, -0.05), at(0.45, -0.2, -0.1), 0.05, sways('x', 5, 0.4, 'time', { phase: s * 0.1 }));
      f.span(hair, at(0.24, 1.02, 0), at(0.42, 0.2, -0.05), [0.25, 0.5], S.CAPSULE, C.black, 'HAIR');
      f.blade(hair, at(0.4, 0.55, -0.05), at(0.5, -0.75, -0.1), [0.25, 0.5], C.black, 'HAIR');
    });
    f.block(skull, [0, 0.33, 0.42], [0.25, 0.25, 0.25], S.OCTA, C.red, 'LIPS');
    const back = f.vane(skull, [0, 0.55, -0.35], [0, -0.4, -0.5], 0.06, sways('x', 6, 0.4, 'time', { phase: 0.2 }));
    f.span(back, [0, 1.0, -0.3], [0, 0.1, -0.45], [0.75, 0.25], S.CAPSULE, C.black, 'HAIR');
    f.blade(back, [0, 0.5, -0.4], [0, -1.15, -0.6], [0.75, 0.25], C.black, 'HAIR');
  }, { own: true }),
  part('head-pumpkin', 'かぼちゃ頭', 'くり抜いた目と口が中から光る', ON.TOP, (f) => {
    const gourd = f.block(neck(f), [0, 0.6, 0], [0.75, 0.75, 0.75], S.SPHERE, C.orange, 'GOURD');
    round(6, (out) => f.block(gourd, out(0.27, 0.6), [0.5, 0.75, 0.5], S.SPHERE, C.orange, 'RIB'));
    f.span(gourd, [0, 0.9, 0], [0.12, 1.3, -0.1], [0.25, 0.25], S.HEX, C.green, 'STALK');
    both((s, at) => f.block(gourd, at(0.2, 0.7, 0.5), [0.25, 0.25, 0.25], S.PRISM, C.yellow, 'EYE'));
    f.block(gourd, [0, 0.42, 0.48], [0.5, 0.25, 0.25], S.PRISM, C.yellow, 'MOUTH', [180, 0, 0]);
  }, { own: true }),
  part('head-diver', '潜水夫の兜', '丸い窓が四つ。重い真鍮の頭', ON.TOP, (f) => {
    const ball = f.block(neck(f), [0, 0.7, 0], [1, 1, 1], S.SPHERE, C.orange, 'HELMET');
    f.block(ball, [0, 0.22, 0], [1.25, 0.25, 1.25], S.CYLINDER, C.orange, 'COLLAR');
    f.block(ball, [0, 0.72, 0.45], [0.75, 0.25, 0.75], S.TORUS, C.steel, 'PORT', [90, 0, 0]);
    f.block(ball, [0, 0.72, 0.42], [0.5, 0.25, 0.5], S.CYLINDER, C.glow, 'GLASS', [90, 0, 0]);
    both((s, at) => f.block(ball, at(0.46, 0.75, 0.05), [0.5, 0.25, 0.5], S.CYLINDER, C.steel, 'PORT', [0, 0, 90]));
    f.span(ball, [0, 1.1, -0.1], [0, 1.35, -0.25], [0.25, 0.25], S.HEX, C.steel, 'VALVE');
  }),
];
