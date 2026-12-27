import * as THREE from 'three';
import {
  BONE_META, BONE_GAUGE, VOX_LEVELS,
  SIZE_MIN, SIZE_MAX, SIZE_STEP,
  BONE_LENGTH_MIN, BONE_LENGTH_MAX, BONE_RADIUS_MIN, BONE_RADIUS_MAX,
  EQUIP_META,
  EQUIP_SIZE_MIN, EQUIP_SIZE_MAX, EQUIP_SIZE_STEP,
  SPIN_RPM_MIN, SPIN_RPM_MAX, CUSTOM_WAVES, CUSTOM_SOURCES,
  CIRCLE_RADIUS_MIN, CIRCLE_RADIUS_MAX, CIRCLE_RADIUS_STEP,
  RING_PLANES, RING_PLANE_DEFAULT,
  BONE_GAIN_MAX, BONE_LAG_MAX, LIMIT_MODES, CHAIN_FALLOFF_DEFAULT,
  BUDGET, BUDGET_LABEL, CORE_TRAITS,
} from '../core/constants.js';
import { givenName, traitOf } from '../core/Assembly.js';
import { PRESET_LIST } from '../core/Roster.js';
import {
  backJoint, commonTemper, placeOf, TEMPER, TEMPER_DEFAULT, TEMPERS, temperOf, waistJoint,
} from '../core/Temper.js';
import { ARENAS, ARENA_ORDER } from '../game/Arenas.js';
import { SHAPES, SHAPE_GROUPS, SHAPE_DEFAULT } from '../core/Shapes.js';
import { STANDARD_COLORS, hexToCss } from '../core/Palette.js';
import { TOOL } from '../editor/EditorScene.js';
import { ColorWheel } from './ColorWheel.js';
import { TouchBar } from './TouchBar.js';
import { h, slider, vectorField, collapsible, toolSection, resizable, append } from './dom.js';
import { KeyConfig } from './KeyConfig.js';
import { ShareDialog } from './ShareDialog.js';
import { Help } from './Help.js';
import { partSketch } from './PartSketch.js';
import { shapeIcon } from './ShapeIcon.js';
import { Ask } from './Ask.js';
import { Shelf } from './Shelf.js';
import {
  Catalogue, COUNTS, factsOf, plateIcon, recentPlates, rememberPlate, weaponOptions,
} from './Catalogue.js';
import { FIT_SIZES } from '../core/parts/Fit.js';
import { buildPart } from '../core/parts/index.js';
import { TitleScreen, ResultScreen } from './Title.js';
import { SortieScreen } from './Sortie.js';
import { VersusScreen } from './Versus.js';
import { Replays } from './Replays.js';
import { t } from './i18n.js';

import { KEYS } from '../core/Store.js';
export { h, slider, vectorField };

// ============================================================
//  Editor DOM. Built in code so the whole editor stays one unit.
// ============================================================


/**
 * The order you actually work in: pick things up, then build the body, then
 * hang limbs off it head-downward, then drop in a saved part. The bones read
 * face -> arm -> leg -> custom because that is the order they sit on a robot.
 */
export const ASSEMBLE_TOOLS = [
  { tool: TOOL.SELECT, label: '選択 / 移動', key: 'V', color: '#ffd166', wide: true },
  { group: '組む' },
  { tool: TOOL.BLOCK, label: 'ブロック', key: 'B', color: '#c9d2dc' },
  { tool: TOOL.EQUIP, label: '装備プレート', key: 'G', color: '#8fd9ff' },
  { tool: TOOL.STAMP, label: 'パーツ配置', key: '—', color: '#8effc9', wide: true },
  // `short` is what the button says. Five buttons under the word "bone" do
  // not each have to say it again, and without it they go two to a row.
  { group: 'ボーン' },
  { tool: TOOL.BONE_FACE, label: t(BONE_META.face.label), short: 'フェイス', key: 'F', color: '#ff7ba6' },
  { tool: TOOL.BONE_ARM, label: t(BONE_META.arm.label), short: 'アーム', key: 'A', color: '#ffc861' },
  { tool: TOOL.BONE_LEG, label: t(BONE_META.leg.label), short: 'レッグ', key: 'L', color: '#6fe3ff' },
  { tool: TOOL.BONE_WEAPON, label: t(BONE_META.weapon.label), short: 'ウェポン', key: 'W', color: '#8effc9' },
  { tool: TOOL.BONE_CUSTOM, label: t(BONE_META.custom.label), short: 'カスタム', key: 'C', color: '#b98cff', wide: true },
];

export const SCULPT_LIST = [
  { tool: TOOL.CARVE, label: '削る', key: 'X', color: '#ff6a5c' },
  { tool: TOOL.ADD, label: '盛る', key: 'Z', color: '#8effc9' },
  { tool: TOOL.PAINT, label: '塗る', key: 'P', color: '#b98cff' },
];

/**
 * What the mouse and the keys do at this moment, for the strip along the
 * bottom.
 *
 * It was one list of eleven for every tool: three lines, over the machine's
 * feet. And it was wrong. With a part or a brush in hand the camera moves to
 * the right button, and the strip went on saying that the left one turned
 * the view. Now each says only what is so while it is up.
 */
const HINTS = {
  look: [
    ['左ドラッグ', '回転'], ['右ドラッグ', '平行移動'], ['クリック', '選択'],
    ['Ctrl+click', '複数選択'], ['Shift+ドラッグ', '囲んで選択'], ['Home', '全体'],
  ],
  picked: [
    ['T / R', '移動 / 回転'], ['矢印', '少しずつ動かす'], ['[ ]', '大きさ'],
    ['同じ所を再クリック', '奥のパーツ'], ['Ctrl+D', '複製'], ['J', '連結'], ['Del', '削除'],
  ],
  place: [
    ['クリック', '設置'], ['ドラッグ', '連続配置'], ['R', '向き'],
    ['Shift+ホイール', '高さ'], ['Alt+クリック', '写す'], ['右クリック', '削除'], ['右ドラッグ', '回転'],
  ],
  carve: [
    ['ドラッグ', '加工'], ['[ ]', 'ブラシ'], ['K', 'ならす'], ['O', '穴をあける'],
    ['I', 'スポイト'], ['右ドラッグ', '回転'], ['Ctrl+Z', '元に戻す'],
  ],
};

/**
 * The three machines a first-time player is pointed at.
 *
 * One of each shape the game can be played as, chosen so the three answers
 * are genuinely different rather than three sizes of the same idea: the
 * ordinary walker, the thing that never lands, and the one that has to
 * reach you. Anybody who does not like all three has learned something.
 */
const FIRST_PICKS = ['vesper', 'biped', 'dart'];

/** Standard bullet colours: bright, saturated, and legible against the field. */
const BULLET_COLORS = [
  0x7fd4ff, 0x4fd2ff, 0x8effc9, 0xffd166, 0xff9f5c,
  0xff5c7a, 0xb98cff, 0xffffff, 0x6bff6b, 0xff2fb0,
];

/**
 * How a part reads in a list: what it was called, or else what it is.
 *
 * The name first, whatever kind of part it is on. A bone somebody had named
 * went on being listed as 「レッグボーン」 with the other five.
 */
function partName(p) {
  const named = givenName(p);
  if (named) return t(named);
  if (p.kind === 'bone') return t(BONE_META[p.boneType].label);
  // Through the translator like everything else beside it. The two lines
  // around this one had it and this one did not, so an English editor
  // listed every plate by its Japanese name.
  if (p.kind === 'equip') return t(EQUIP_META[p.equipType]?.label ?? 'プレート');
  if (p.kind === 'core') return t('コア');
  return t(SHAPES[p.shape ?? SHAPE_DEFAULT]?.label ?? 'ブロック');
}

/**
 * Below this window width the editor's panels fold to the edge.
 *
 * At 900 they were taking 48% of the screen between them, leaving the
 * machine less room than the controls for shaping it.
 */
const PANEL_FOLD_BELOW = 1024;

/** Shown once, ever: see offerFirstRun. */
const FIRST_RUN_KEY = KEYS.seenWelcome;

export class EditorUI {
  /** @param {HTMLElement} root  @param {object} app */
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this._wasNarrow = null;
    this._build();
    this.syncPanelWidth();
    // Named, so `dispose` can actually take it off again: an anonymous
    // handler here survives every rebuild of the interface and goes on
    // calling a panel that is no longer on screen.
    this._onWinResize = () => this.syncPanelWidth();
    window.addEventListener('resize', this._onWinResize);
  }

  /** Keep the free-placement height read-out in step with the scene. */
  showWorkPlane(y) {
    if (this.planeReadout) this.planeReadout.textContent = Number(y).toFixed(2);
    return this;
  }

  _toggleMenu(menu) {
    const wasOpen = !menu.classList.contains('hidden');
    this._closeMenus();
    if (!wasOpen) menu.classList.remove('hidden');
    return this;
  }

  _closeMenus() {
    for (const m of [this.fileMenu, this.historyMenu]) m?.classList.add('hidden');
    return this;
  }

  /**
   * Say where the weight sits, in words.
   *
   * Mass was reported and its PLACE was not, so "why does this keep tipping"
   * had no answer anywhere on screen.
   */
  showBalance() {
    const s = this.app.editor.stats;
    const b = s?.balance;
    const el = this.balanceNote;
    if (!el) return this;
    if (!b) { el.textContent = t('重心を出せません'); el.classList.remove('hidden'); return this; }
    const side = Math.abs(b[0]) < 0.05 ? t('中央') : (b[0] > 0 ? t('右に {0}m', [b[0].toFixed(2)]) : t('左に {0}m', [(-b[0]).toFixed(2)]));
    const fore = Math.abs(b[2]) < 0.05 ? '' : (b[2] > 0 ? t(' / 前に {0}m', [b[2].toFixed(2)]) : t(' / 後ろに {0}m', [(-b[2]).toFixed(2)]));
    el.textContent = t('重心: 高さ {0}m ・ {1}{2}', [b[1].toFixed(2), side, fore]);
    el.classList.remove('hidden');
    return this;
  }

  /**
   * Five ways of moving, to pick one of.
   *
   * @param {string|null} now  the one it is set to, or null for one of its own
   */
  _temperRow(now, pick) {
    return [
      h('h3', { class: 'inline' }, t('動きの型')),
      h('div', { class: 'equipgrid' }, ...TEMPERS.map(({ id, label, note }) => h('button', {
        class: id === now ? 'active' : '',
        'aria-pressed': String(id === now),
        title: t(note),
        onClick: () => pick(id),
      }, t(label)))),
      h('div', { class: 'note' },
        t(TEMPERS.find((x) => x.id === now)?.note ?? '一つずつ決めた動き。押すと上書きします')),
    ];
  }

  /** The one the next bone gets. Picking one also gives the travel back to it. */
  syncTemper() {
    const { editor } = this.app;
    this.temperBox?.replaceChildren(...this._temperRow(editor.temper ?? TEMPER_DEFAULT, (id) => {
      editor.temper = id;
      editor.boneOpts.limit = null;
      this.boneLimit.set(70);
      this.syncTemper();
    }));
    return this;
  }

  /** Redraw the kept mixes. */
  renderRecipes(list) {
    const box = this.recipeRow;
    if (!box) return this;
    const app = this.app;
    box.replaceChildren(
      h('button', { title: t('いまの形・寸法・色を覚えます'), onClick: () => app.editor.keepRecipe() }, '＋'),
      ...(list ?? []).map((r, i) => h('button', {
        class: 'recipe',
        title: `${t(SHAPES[r.shape]?.label ?? '')} ${r.size.map((n) => n.toFixed(2)).join('x')}`,
        style: `border-color:${hexToCss(app.assembly.palette.get(r.color))}`,
        onClick: () => app.editor.useRecipe(i),
      }, shapeIcon(r.shape))),
    );
    return this;
  }

  /**
   * Ask before something takes work away.
   *
   * Undo can put it back, but a carve is the slowest thing anybody does
   * here and losing one silently is not a thing to find out about later.
   */
  async confirmAction({ message, note, yes, danger, accept, cancel }) {
    const ok = await this.ask.sure(message, { note, yes, danger });
    if (ok) accept?.(); else cancel?.();
    return ok;
  }

  /** Draw the selection rectangle, or take it away. */
  showMarquee(rect) {
    const el = this.marquee;
    if (!el) return this;
    if (!rect || rect.w < 2 || rect.h < 2) { el.classList.add('hidden'); return this; }
    el.classList.remove('hidden');
    el.style.left = `${rect.x}px`;
    el.style.top = `${rect.y}px`;
    el.style.width = `${rect.w}px`;
    el.style.height = `${rect.h}px`;
    return this;
  }

  /** Say how much of the machine is currently out of sight or pinned down. */
  syncVisibility(hidden, locked) {
    const el = this.hiddenNote;
    if (!el) return this;
    const bits = [];
    if (hidden) bits.push(t('{0}個を隠しています', [hidden]));
    if (locked) bits.push(t('{0}個を固定しています', [locked]));
    el.textContent = bits.join(' / ');
    el.classList.toggle('hidden', !bits.length);
    return this;
  }

  /** Say whether there is anything unsaved, next to the machine's name. */
  /**
   * Take the interface down.
   *
   * Only needed because the language can change, and the language cannot be
   * changed by re-rendering: half of what is on screen — the tool buttons,
   * the title's menu rows — is built in a constructor. So the whole thing
   * is made again, and this is the half of that which the DOM cannot do by
   * itself: the listeners that live on `window` and `document`.
   */
  dispose() {
    window.removeEventListener('resize', this._onWinResize);
    document.removeEventListener('pointerdown', this._onDocDown);
    this.keyConfig?.dispose?.();
    this.title?.dispose?.();
    this.sortie?.dispose?.();
    this.help?.dispose?.();
    this.share?.dispose?.();
    this.versus?.dispose?.();
    this.replays?.dispose?.();
    return this;
  }

  /** Repaint everything that is generated from a table. */
  syncAll() {
    this.renderPalette?.();
    this.renderLibrary?.();
    this.syncHistory?.();
    this.renderInspector?.(this.app?.editor?.selectedParts?.() ?? null);
    this.renderStats?.(this.app?.editor?.stats);
    return this;
  }

  syncDirty() {
    this.dirtyDot?.classList.toggle('hidden', !this.app.dirty);
    this.partDirtyDot?.classList.toggle('hidden', !this.app.partDirty);
    return this;
  }

  /**
   * The undo stack, newest first, with how far back each one is. Clicking a
   * row walks back to it — the same thing as pressing Ctrl+Z that many
   * times, except you can see where you are going.
   */
  renderHistory() {
    const box = this.historyList;
    if (!box) return this;
    const past = this.app.history.past;
    if (!past.length) {
      box.replaceChildren(h('div', { class: 'inspector-empty' }, t('まだ何もしていません。')));
      return this;
    }
    box.replaceChildren(...past.slice(-24).reverse().map((entry, i) => h('button', {
      class: 'historyrow',
      onClick: () => { for (let k = 0; k <= i; k++) this.app.undo(); this.renderHistory(); },
    }, h('span', { class: 'k' }, i === 0 ? t('直前') : t('{0}手前', [i + 1])), t(entry.label))));
    return this;
  }

  /** Redraw the list of named saves. */
  renderSlots() {
    const box = this.slotList;
    if (!box) return this;
    const list = this.app.slots();
    if (!list.length) {
      box.replaceChildren(h('div', { class: 'inspector-empty' },
        t('まだありません。「名前を付けて保存」で残せます。')));
      return this;
    }
    box.replaceChildren(...list.map((entry) => h('div', { class: 'slotrow' },
      h('button', {
        class: 'slotopen', title: new Date(entry.at).toLocaleString(),
        // Awaited. All three of these used to close the menu, or fold the
        // bar, on the way past — while the read was still in flight — so
        // the thing that says what happened had already gone by the time
        // anything happened.
        onClick: async () => { await this.app.openSlot(entry.id); this._closeMenus(); },
      }, entry.name || 'NO NAME'),
      h('button', {
        class: 'danger', title: t('この保存を削除'),
        // It went on the first press, and it is the one thing in here that
        // Ctrl+Z does not bring back.
        onClick: (e) => {
          e.stopPropagation();
          this.confirmAction({
            message: t('「{0}」を削除します', [entry.name || 'NO NAME']),
            note: t('この保存は元に戻せません。いま編集中の機体は変わりません。'),
            yes: t('削除する'),
            danger: true,
            accept: () => this.app.deleteSlot(entry.id),
          });
        },
      }, '×'),
    )));
    return this;
  }

  /** True while the offer to restore is on screen. */
  get draftOpen() {
    return !!this.draftBar && !this.draftBar.classList.contains('hidden');
  }

  /**
   * Offer the safety net back, once, when the workbench first opens.
   *
   * Only an offer: restoring over the top of what somebody meant to open
   * would be the same mistake in the other direction.
   *
   * It used to be a strip across the top of the workbench, put up at launch
   * and taken down again on a timer. Both of those were wrong. A bar at the
   * top of the screen is the shape of a notice, so it got read as one and
   * ignored — and being put up at launch meant it was raised behind the
   * title screen, so by the time anybody reached the workbench the timer
   * had run it out. The one question worth asking about the last session
   * was being asked to nobody.
   *
   * So it is a small window now, in the middle, and it waits: it is asked
   * on the way into the workbench, which is the first moment the answer
   * means anything, and it stays until it is answered. That is affordable
   * because while it is up the autosave holds off — the draft cannot be
   * quietly replaced by the machine on the bench behind it, so the offer is
   * still true whenever it is finally read.
   */
  offerDraft() {
    const d = this.app.draft();
    if (!d || !this.draftBar) return this;
    this.draftWhen.textContent = new Date(d.at).toLocaleString();
    this.draftBar.classList.remove('hidden');
    this.app.holdDraft?.(true);
    return this;
  }

  /**
   * Take the offer down without answering it.
   *
   * Not the same as declining: the draft stays on disk, and the file menu
   * still has "前回の作業を復元" in it. Only the window goes.
   */
  /**
   * Show the welcome, once ever.
   *
   * Not shown at all when there is a draft to restore: two dialogs at once
   * on the first screen is worse than either, and somebody with a draft has
   * been here before by definition.
   */
  offerFirstRun() {
    if (!this.firstRun) return this;
    try {
      if (localStorage.getItem(FIRST_RUN_KEY)) return this;
    } catch {
      return this;               // no store, no way to stop showing it again
    }
    if (this.draftOpen) return this;
    this.firstRun.classList.remove('hidden');
    for (const picture of this.firstRun.querySelectorAll('canvas')) {
      const id = picture.getAttribute('data-of');
      const { build } = PRESET_LIST.find((p) => p.id === id);
      this.app.studio?.request(() => build(), picture, `preset:${id}`);
    }
    return this;
  }

  foldFirstRun() {
    this.firstRun?.classList.add('hidden');
    try { localStorage.setItem(FIRST_RUN_KEY, '1'); } catch { /* private mode */ }
    return this;
  }

  foldDraft() {
    if (!this.draftOpen) return this;
    this.draftBar.classList.add('hidden');
    // The net is let go here, not before: from now on this session's own
    // work is what gets kept.
    this.app.holdDraft?.(false);
    return this;
  }

  /** Set the size the next block will be placed at, sliders and all. */
  _setNewSize(size) {
    this.app.editor.newBlockSize = [...size];
    this.newSizeSliders.forEach((s, i) => s.set(size[i]));
    return size;
  }

  /**
   * What the cursor is about to put down, beside the cursor.
   *
   * The shape is picked on the left, the colour on the right and the spot in
   * the middle, so placing one block meant reading three corners of the
   * screen. This is the answer where the question is being asked.
   */
  showPlacementHint(hint) {
    const el = this.placeHint;
    if (!el) return;
    if (!hint) { el.classList.add('hidden'); return; }
    el.replaceChildren();
    if (typeof hint.tint === 'number') {
      el.append(h('span', {
        class: 'tintchip',
        style: `background:${hexToCss(hint.tint)}`,
      }));
    }
    el.append(hint.text);
    el.classList.toggle('blocked', !!hint.blocked);
    el.classList.remove('hidden');
    el.style.left = `${hint.x + 16}px`;
    el.style.top = `${hint.y + 18}px`;
  }

  // ---------------------------------------------------------- build

  _build() {
    const app = this.app;

    // The machine bar and the part-bench bar: see `_buildTopBars`.
    this._buildTopBars();

    // ---------------------------------------------------- left panel
    this.toolButtons = new Map();

    const mkTool = (spec) => {
      if (t(spec.group)) return h('div', { class: 'toolgroup' }, t(spec.group));
      const btn = h('button', {
        class: `toolbtn${spec.wide ? ' wide' : ''}`, style: `--tint:${spec.color}`, title: t(spec.label),
        onClick: () => {
          app.setTool(spec.tool);
          // Nothing to put down yet, so: which.
          if (spec.tool === TOOL.STAMP && !app.editor.stampSource) this.pickPart();
        },
      },
        h('span', { class: 'toolname' }, t(spec.short ?? spec.label)),
        spec.key === '—' ? null : h('span', { class: 'key' }, spec.key),
      );
      this.toolButtons.set(spec.tool, btn);
      return btn;
    };

    // --- gizmo
    this.gizmoButtons = [
      h('button', { title: t('ギズモで位置を動かす'), class: 'active', onClick: () => app.setGizmoMode('translate') }, t('移動 (T)')),
      h('button', { title: t('ギズモで向きを変える'), onClick: () => app.setGizmoMode('rotate') }, t('回転 (R)')),
    ];
    this.snapToggle = h('input', {
      type: 'checkbox', checked: 'checked',
      onChange: (e) => app.editor.setSnap(e.target.checked),
    });
    /**
     * How coarse the grid is.
     *
     * One fixed quarter of a metre is too coarse for a small detail and too
     * fine for a big frame, and the same person wants both within a minute.
     */
    this.snapStep = h('select', {
      onChange: (e) => app.editor.setSnapStep(Number(e.target.value)),
    }, ...[0.05, 0.125, 0.25, 0.5].map((n) => h('option', {
      value: n, ...(n === SIZE_STEP ? { selected: 'selected' } : {}),
    }, `${n} m`)));

    /**
     * How far one notch of the rotation gizmo turns.
     *
     * Fifteen degrees was fixed while the placement grid became adjustable:
     * a quarter turn was six drags, and five degrees was not available at
     * all — so anything deliberately off-square had to be typed in.
     */
    this.turnStep = h('select', {
      onChange: (e) => { app.editor.setTurnStep(Number(e.target.value)); },
    }, ...[5, 15, 30, 45, 90].map((n) => h('option', {
      value: n, ...(n === 15 ? { selected: 'selected' } : {}),
    }, `${n}°`)));

    /**
     * Which way the machine is cut open, and how far along.
     *
     * Everything past the first layer of armour was invisible, so a block
     * buried in the chest could not be inspected or even known about.
     */
    this.sectionAxis = h('select', {
      onChange: () => this._applySection(),
    },
      h('option', { value: '' }, t('切らない')),
      h('option', { value: 'x' }, t('左右で切る')),
      h('option', { value: 'y' }, t('上下で切る')),
      h('option', { value: 'z' }, t('前後で切る')),
    );
    this.sectionAt = h('input', {
      type: 'range', min: -3, max: 3, step: 0.05, value: 0,
      onInput: () => this._applySection(),
    });
    this.seeThrough = h('input', {
      type: 'checkbox',
      onChange: (e) => app.editor.setSeeThrough(e.target.checked),
    });

    /** World axes or the part's own. */
    this.spaceButtons = [
      h('button', {
        class: 'active', title: t('上下・前後・左右のまま動かします'),
        onClick: () => this.setGizmoSpace('world'),
      }, t('地面の向き')),
      h('button', {
        title: t('そのパーツが向いている方向に沿って動かします'),
        onClick: () => this.setGizmoSpace('local'),
      }, t('パーツの向き')),
    ];

    // Move, pick, grow, align, look: see `_buildEditGroups`.
    this._buildEditGroups();

    // --- new block size
    /** Linked by default: most blocks anyone places are cubes. */
    this.sizeLinked = h('input', { type: 'checkbox', checked: 'checked' });
    this.newSizeSliders = ['X', 'Y', 'Z'].map((axis, i) => slider(t('幅 {0}', [axis]), {
      min: SIZE_MIN, max: SIZE_MAX, step: SIZE_STEP, value: 1, fixed: 2,
    }, (v) => {
      app.editor.newBlockSize[i] = v;
      // Three sliders to make a cube bigger was three chances to make it
      // very slightly not a cube.
      if (this.sizeLinked.checked) this._setNewSize([v, v, v]);
    }));

    this.planeReadout = h('span', { class: 'val', style: 'min-width:52px;text-align:center' }, '0.00');

    this.newShapeButtons = new Map();
    this.shapeName = h('span', { class: 'shapename' });
    this.blockBox = h('div', {},
      h('div', { class: 'shapehead' }, h('span', { class: 'k' }, t('形')), this.shapeName),
      ...this._shapeGrid(
        () => app.editor.newBlockShape,
        (id) => app.setNewBlockShape(id),
        this.newShapeButtons,
      ),
      h('h3', { class: 'inline' }, t('寸法')),
      h('label', { class: 'checkline' }, this.sizeLinked, t('縦横高さを揃える')),
      h('div', { class: 'row tight' },
        ...[0.25, 0.5, 1, 2].map((n) => h('button', {
          onClick: () => this._setNewSize([n, n, n]),
        }, String(n))),
      ),
      ...this.newSizeSliders,
      h('h3', { class: 'inline' }, t('空中の高さ')),
      // Reachable by tapping.
      //
      // The height of the free-placement plane was on Shift+wheel, the
      // eyedropper on Alt+click and deleting on the right button — three
      // things a touch screen simply cannot do, which left a tablet unable
      // to place anything above the floor or take anything back off.
      h('div', { class: 'row tight stepper' },
        h('button', { onClick: () => app.editor.liftWorkPlane(-1) }, '−'),
        this.planeReadout,
        h('button', { onClick: () => app.editor.liftWorkPlane(1) }, '＋'),
      ),
      h('h3', { class: 'inline' }, t('よく使う組み合わせ')),
      this.recipeRow,
    );

    // --- equipment: pick a plate, then click the machine to stick it on
    //
    // The one in the hand, the last few that were, and the way to the rest.
    // All of them were here while there were twenty-seven. There are a
    // hundred and fifty.
    this.equipButtons = new Map();
    this.equipNow = h('div', { class: 'equipnow' });
    this.equipRecent = h('div', { class: 'equipgrid' });

    this.equipSize = slider(t('プレート径'), {
      min: EQUIP_SIZE_MIN, max: EQUIP_SIZE_MAX, step: EQUIP_SIZE_STEP,
      value: app.editor.newEquipSize, fixed: 2,
    }, (v) => app.setNewEquipSize(v));

    // What is chosen with first, and what was chosen under it: with the
    // sculpting tools unfolded there is only room for the one of them.
    this.equipBox = h('div', {},
      h('div', { class: 'row tight' },
        h('button', { class: 'primary', onClick: () => this.pickPlate('weapon') },
          t('武器一覧')),
        h('button', { class: 'primary', onClick: () => this.pickPlate('plate') },
          t('装備一覧'))),
      h('div', { class: 'equiplast' }, t('最近使ったもの')),
      this.equipRecent,
      this.equipNow,
      this.equipSize,
    );

    // --- new bone shape
    this.boneLen = slider(t('長さ'), {
      min: BONE_LENGTH_MIN, max: BONE_LENGTH_MAX, step: 0.25, value: app.editor.boneOpts.length, fixed: 2,
    }, (v) => { app.editor.boneOpts.length = v; app.applyBoneOptionToSelection('length', v); });

    this.boneRadius = slider(t('太さ'), {
      min: BONE_RADIUS_MIN, max: BONE_RADIUS_MAX, step: 0.01, value: app.editor.boneOpts.radius, fixed: 2,
    }, (v) => { app.editor.boneOpts.radius = v; app.applyBoneOptionToSelection('radius', v); });

    this.gaugeRow = h('div', { class: 'row tight' },
      ...Object.entries(BONE_GAUGE).map(([k, g]) => h('button', {
        onClick: () => {
          app.editor.boneOpts.radius = g.radius;
          this.boneRadius.set(g.radius);
          app.applyBoneOptionToSelection('radius', g.radius);
        },
      }, t(g.label))),
    );

    this.boneLimit = slider(t('可動域'), {
      min: 10, max: 170, step: 5, value: app.editor.boneOpts.limit ?? 70, unit: '°',
    }, (v) => { app.editor.boneOpts.limit = v; app.applyBoneOptionToSelection('limit', v); });

    // What sort of machine it is for. Everything about how a joint moves is
    // decided by this and by where in the limb it is, and can be changed after.
    this.temperBox = h('div', {});
    this.boneBox = h('div', {},
      this.boneLen, this.gaugeRow, this.boneRadius, this.temperBox, this.boneLimit);
    this.syncTemper();

    // --- sculpt
    this.brushSlider = slider(t('ブラシ'), {
      min: 1, max: 25, step: 1, value: app.editor.brushPercent, unit: '%',
    }, (v) => { app.editor.setBrush(v); });

    this.resSelect = h('select', {
      onChange: (e) => app.setVoxResolution(Number(e.target.value)),
    }, ...VOX_LEVELS.map((n) => h('option', { value: n }, `1/${n}`)));

    /**
     * The ordinary brush cuts cubes, so every carved edge has corners in it.
     * This one cuts spheres: drilled holes, and recesses that curve.
     */
    this.brushShape = h('input', {
      type: 'checkbox',
      onChange: (e) => { app.editor.brushRound = e.target.checked; },
    });

    /** The same cut on both sides at once. */
    this.sculptMirror = h('input', {
      type: 'checkbox', checked: 'checked',
      onChange: (e) => this.syncSymmetry(e.target.checked),
    });

    /*
     * How big the brush actually is, in the world.
     *
     * The slider is a percentage of a fixed metre, which is a number about
     * the tool rather than about the machine. What a builder needs to know
     * is whether this cut will be wider than the strut they are cutting it
     * into, and that is a length.
     */
    this.brushSize = h('span', { class: 'brushsize' }, '');
    /** How much of the block being carved is still there. */
    this.blockLeft = h('span', { class: 'brushsize' }, '');

    this.sculptAxis = h('select', {
      onChange: (e) => { app.editor.sculptAxis = Number(e.target.value); },
    },
    h('option', { value: '0' }, t('左右')),
    h('option', { value: '1' }, t('上下')),
    h('option', { value: '2' }, t('前後')));

    /** The cuts a brush cannot make, each one press and one undo step. */
    const once = (label, what, title) => h('button', {
      title, onClick: () => app.editor.sculptOnce(what),
    }, label);

    this.sculptBox = h('div', {},
      this.brushSlider,
      h('div', { class: 'row tight' }, this.brushSize, this.blockLeft),
      h('label', { class: 'checkline' }, this.brushShape, t('丸いブラシ')),
      h('label', { class: 'checkline' }, this.sculptMirror, t('対称に加工する')),
      h('label', { class: 'field' }, h('span', {}, t('対称の向き')), this.sculptAxis),
      h('div', { class: 'row tight' },
        once(t('ならす'), 'smooth', t('カーソルの周りの段差をなだらかにします（K）')),
        once(t('平らに'), 'flatten', t('見ている面から手前を平らに削ります（⇧J）')),
      ),
      h('div', { class: 'row tight' },
        once(t('穴をあける'), 'drill', t('ブロックを貫通する穴をあけます（O）')),
        once(t('塗りつぶし'), 'fill', t('つながっている同じ色をまとめて塗ります')),
      ),
      h('div', { class: 'row tight' },
        h('button', {
          title: t('カーソルの下の色を取ります（I）'),
          onClick: () => {
            const i = app.editor.pickColorUnderCursor();
            if (i >= 0) app.setColor(i);
          },
        }, t('スポイト')),
        h('button', {
          class: 'danger',
          title: t('このブロックの加工をすべて取り消し、元の形に戻します'),
          onClick: () => app.editor.resetBlock(),
        }, t('形に戻す')),
      ),
      h('label', { class: 'field' }, h('span', {}, t('加工の細かさ'))),
      this.resSelect,
      h('div', { class: 'note' }, t('細かいほど重くなります。')),
    );

    this.symmetryToggle = h('input', {
      type: 'checkbox', checked: 'checked',
      onChange: (e) => this.syncSymmetry(e.target.checked),
    });
    this.previewToggle = h('input', {
      type: 'checkbox', onChange: (e) => app.editor.setPreviewMotion(e.target.checked),
    });
    this.ringGuideToggle = h('input', {
      type: 'checkbox', checked: 'checked',
      onChange: (e) => app.editor.setRingGuides(e.target.checked),
    });

    // Each tool brings its own settings and takes them away again: with a
    // dozen sliders stacked up, the panel is longer than the screen and the
    // three that matter right now are lost in it.
    this.blockSection = toolSection(t('新規ブロック寸法'), this.blockBox);
    this.equipSection = toolSection(t('装備プレート'), this.equipBox);
    this.boneSection = toolSection(t('新規ボーン寸法'), this.boneBox);
    this.sculptSection = toolSection(t('加工設定'), this.sculptBox);

    // What is being put down, and how it is cut. The parts that came in the
    // box are cut to the machine they are held up to; somebody's own are put
    // down the size they were made.
    this.stampNow = h('div', { class: 'equipnow' });
    this.fitSize = h('select', { onChange: (e) => { app.setPartFit({ scale: Number(e.target.value) }); this.syncStamp(); } },
      h('option', { value: '0' }, t('機体に合わせる')),
      ...FIT_SIZES.map((k) => h('option', { value: k }, `×${k}`)));
    this.fitPaint = h('input', {
      type: 'checkbox', checked: 'checked', onChange: (e) => app.setPartFit({ paint: e.target.checked }),
    });
    this.fitBox = h('div', {},
      h('label', { class: 'field' }, h('span', {}, t('大きさ')), this.fitSize),
      h('label', { class: 'checkline' }, this.fitPaint, t('機体の色に合わせる')),
      h('button', {
        class: 'ghost wide', title: t('このパーツをパーツ編集で開き、自分用に作り変える'),
        onClick: () => app.reworkReady(),
      }, t('作り変える')));
    this.stampSection = toolSection(t('パーツ配置'), h('div', {},
      this.stampNow,
      h('button', { class: 'primary wide', onClick: () => this.pickPart() },
        t('カスタムパーツの一覧'), h('span', { class: 'count' }, String(COUNTS.part))),
      this.fitBox,
      h('div', { class: 'note' }, t('自分で作ったパーツは、右の「パーツ庫」から置けます。'))));

    this.toolSections = [
      this.blockSection, this.equipSection,
      this.boneSection, this.sculptSection, this.stampSection,
    ];

    /**
     * What the SELECT tool has to say for itself.
     *
     * Nothing: the five edit groups below apply whatever tool is in hand,
     * and hiding them behind one tool was most of why they were hard to
     * find. This says so, rather than leaving an empty gap.
     */
    this.selectSection = toolSection(t('選択ツール'), null);
    this.toolSections.unshift(this.selectSection);

    // The sculpting tools start folded: they are the advanced half, and
    // three more buttons is three more rows between you and everything else.
    this.sculptTools = collapsible(t('加工 (上級)'),
      h('div', { class: 'body toolgrid three' }, ...SCULPT_LIST.map(mkTool)), { open: false });

    // Rides over the viewport, next to the cursor, out of the way of the
    // pointer itself.
    this.placeHint = h('div', { class: 'placehint hidden' });
    this.root.append(this.placeHint);
    this.root.append(this.draftBar);
    this.root.append(this.marquee);
    // A click anywhere else puts the menus away.
    this._onDocDown = () => this._closeMenus();
    document.addEventListener('pointerdown', this._onDocDown);

    this.leftScroll = h('div', { class: 'panelscroll' });
    this.leftPanel = resizable(
      h('div', { class: 'panel', id: 'leftpanel' },
        // The tools do not scroll. What does is the settings of the one in
        // hand, which start at the top each time another is picked up.
        h('div', { class: 'toolrack' },
          h('div', { class: 'body toolgrid' }, ...ASSEMBLE_TOOLS.map(mkTool)),
          this.sculptTools),
        append(this.leftScroll,
          h('div', { class: 'body tooloptions' },
            ...this.toolSections,
            h('label', { class: 'checkline' }, this.symmetryToggle, t('左右対称でつける')),
            h('label', { class: 'checkline' }, this.previewToggle, t('歩行プレビュー')),
            h('label', { class: 'checkline' }, this.ringGuideToggle, t('サークルの円線を表示')),
          ),
          // Everything you can do to what is already there, in five groups
          // named after what you are trying to do. Always available: none of
          // it depends on which tool is in hand.
          h('h3', {}, t('編集')),
          ...this.editGroups,
        ),
      ),
      { key: 'leftpanel', edges: 'es', minW: 168 },
    );

    // ---------------------------------------------------- right panel
    this.paletteEl = h('div', { class: 'palette' });
    this.customEl = h('div', { class: 'palette' });

    this.wheel = new ColorWheel((hex) => app.setCustomColor(hex));
    this.wheelWrap = h('div', { class: 'collapsed' }, this.wheel.el);
    this.wheelToggle = h('button', {
      class: 'ghost wide',
      onClick: () => {
        const open = this.wheelWrap.classList.toggle('collapsed');
        this.wheelToggle.textContent = open ? t('カラーサークル ▾') : t('カラーサークル ▴');
        if (!open) this.wheel.redraw();
      },
    }, t('カラーサークル ▾'));

    this.inspectorEl = h('div', { class: 'body' });
    this.inspectorSection = collapsible(t('選んだパーツ'), this.inspectorEl);
    this.statsEl = h('div', { class: 'body' });
    /**
     * The three numbers that decide how the machine will PLAY, on screen at
     * all times.
     *
     * They used to live in a panel that started folded, so a builder could
     * add twenty blocks and get no hint that the thing now handles like a
     * filing cabinet. This is the feedback loop the editor is missing
     * without it — the full panel is still there for the rest.
     */
    this.specStrip = h('div', { class: 'specstrip' });
    this.libraryEl = h('div', { class: 'body' });
    this.librarySection = collapsible(t('パーツ庫'), this.libraryEl, {
      open: false, onOpen: () => this._photographLibrary(),
    });

    // Anchored to the right, so its width grip is on the LEFT edge: that is
    // the side that actually moves when the panel gets wider.
    this.treeEl = h('div', { class: 'tree' });
    this.treeCount = h('span', { class: 'count' }, '0');
    this.treeSection = collapsible(
      t('パーツ一覧'),
      h('div', { class: 'body' },
        h('div', { class: 'treetools' }, this.treeSearch, this.treeFilter),
        this.treeEl,
      ),
      // Open: this is the only way to reach a part that something else is
      // covering, which is most of them on a finished machine.
      { open: true, aside: this.treeCount },
    );
    this.treeSection.title = t('見えない所のパーツもここから');

    this.rightScroll = h('div', { class: 'panelscroll' });
    this.rightPanel = resizable(
      h('div', { class: 'panel', id: 'rightpanel' },
        // Numbers at the top and colours at the bottom, neither of which
        // scrolls: one is watched while the other is being used. Between
        // them, what the machine is made of and then the piece in hand.
        //
        // The piece in hand was last of six, under the list, the shelf and
        // the colours. Pick something on a 720-line screen and its settings
        // came up a hundred pixels below the bottom of the panel.
        this.specStrip,
        append(this.rightScroll,
          this.treeSection,
          this.inspectorSection,
          this.librarySection,
          collapsible(t('スペック'), this.statsEl, { open: false }),
        ),
        h('div', { class: 'colourdock' },
          this.paletteEl,
          this.customEl,
          this.recentEl,
          this.wheelToggle,
          this.wheelWrap,
        ),
      ),
      { key: 'rightpanel', edges: 'ws', minW: 186 },
    );

    // ---------------------------------------------------- hints
    this.hint = h('div', { id: 'hint' });

    // ---------------------------------------------------- field mode
    // Built from the live bindings, so it stays true after a rebind — and
    // the weapon keys come FIRST, because "how do I shoot" is the one
    // question a control hint has to answer.
    this.fieldWeaponHint = h('span', { class: 'fieldkeys hot' });
    this.fieldMoveHint = h('span', { class: 'fieldkeys' });

    this.fieldLabel = h('span', {
      style: 'color:var(--accent);font-family:var(--mono);letter-spacing:.14em',
    }, 'TEST FIELD');

    // The tab that brings a folded panel back.
    this.leftTab = h('button', {
      class: 'panelfold', title: t('パネルを開く / たたむ'),
      onClick: () => this.togglePanel('left'),
    }, '▸');
    this.rightTab = h('button', {
      class: 'panelfold right', title: t('パネルを開く / たたむ'),
      onClick: () => this.togglePanel('right'),
    }, '◂');

    /** Which place this is. Read-only: changing it is a pause-menu job. */
    this.fieldPlace = h('span', { class: 'fieldplace' }, '');

    this.fieldBar = h('div', { id: 'fieldbar', class: 'hidden' },
      this.fieldLabel,
      this.fieldPlace,
      h('div', { class: 'sep' }),
      this.fieldWeaponHint,
      h('div', { class: 'sep' }),
      this.fieldMoveHint,
      h('div', { class: 'spacer' }),
      h('button', { onClick: () => this.app.openOptions() }, t('設定')),
      h('button', { onClick: () => this.keyConfig.show() }, t('キー設定')),
      h('button', { onClick: () => this.help.show('field') }, t('使い方')),
    );
    // The legend does not count down any more: it stays up. Anything that
    // needs OPERATING — the arena, the ceasefire — is on the pause menu,
    // where the pointer is free and nothing is trying to shoot you.

    this.pauseRestartBtn = h('button', { title: t('機体を出発地点に戻す'),
      class: 'wide', onClick: () => app.restartField(),
    }, t('⟲ リスポーン'));

    // The same two settings again, where somebody who is losing will look
    // for them. A field switch mid-fight is a legitimate thing to want.
    this.pauseArena = h('select', {
      onChange: (e) => app.setArena(e.target.value),
    }, ...ARENA_ORDER.map((id) => h('option', { value: id }, t(ARENAS[id].label))));
    this.pauseCeasefire = h('label', { class: 'checkline' },
      h('input', {
        type: 'checkbox',
        onChange: (e) => app.setEnemyFire(!e.target.checked),
      }), t('敵に撃たせない'));

    this.pauseMenu = h('div', { id: 'pause', class: 'hidden' },
      h('div', { class: 'pausebox' },
        h('div', { class: 'pausetitle' }, 'PAUSED'),
        h('div', { class: 'pausesub nottouch' }, t('ESC で再開')),
        h('button', { title: t('一時停止を解除して戦闘に戻る'), class: 'primary wide', onClick: () => app.resumeField() }, t('▶ 再開する')),
        this.pauseRestartBtn,
        // Only where they mean something.
        //
        // A run walks its own ladder of places, so choosing one is choosing
        // which to skip; and a run where nothing shoots is not a run. Both
        // go away rather than sitting there refusing — a control that
        // cannot be moved is still a question the player has to answer.
        this.pauseSettings = h('div', { class: 'pausefield' },
          h('label', { class: 'field' }, h('span', {}, t('場所')), this.pauseArena),
          this.pauseCeasefire,
        ),
        h('button', { title: t('言語・音量・画質・操作'), class: 'wide', onClick: () => app.openOptions() }, t('設定')),
        h('button', { title: t('キーの割り当てを変える'), class: 'wide nottouch', onClick: () => this.keyConfig.show() }, t('⌨ キー設定')),
        h('button', { title: t('操作と仕組みの説明'), class: 'wide', onClick: () => this.help.show('field') }, t('？ 使い方')),
        // Nor this, mid-run: the editor rebuilds the machine the run is
        // being fought with, and there is no coming back to the wave you
        // left. Leaving is what タイトルへ is for.
        this.pauseEditBtn = h('button', { title: t('戦闘をやめてガレージに戻る'),
          class: 'wide', onClick: () => app.setMode('edit'),
        }, t('← ガレージに戻る')),
        h('button', { title: t('タイトル画面に戻る'), class: 'wide', onClick: () => app.goTitle() }, t('⌂ タイトルへ')),
      ),
    );

    this.toast = h('div', { id: 'toast' });

    this.keyConfig = new KeyConfig(app.input, {
      onChange: () => { app.saveBindings(); this.syncFieldHint(); },
    });
    this.share = new ShareDialog(app);
    this.ask = new Ask();
    this.shelf = new Shelf(app);
    this.catalogue = new Catalogue(app);
    this.help = new Help(app);
    this.title = new TitleScreen(app);
    this.sortie = new SortieScreen(app);
    this.versus = new VersusScreen(app);
    this.replays = new Replays(app);
    this.result = new ResultScreen(app);

    /** What the strip along the bottom is under a finger. See TouchBar.js. */
    this.touchBar = new TouchBar(this);

    this.root.append(
      this.topbar, this.partBar, this.leftPanel, this.rightPanel, this.hint, this.touchBar.el,
      this.leftTab, this.rightTab,
      this.fieldBar, this.pauseMenu, this.keyConfig.el, this.share.el,
      this.firstRun,
      this.help.el, this.title.el, this.sortie.el, this.versus.el, this.replays.el,
      this.result.el, this.shelf.el, this.catalogue.el, this.ask.el, this.toast,
    );

    this._bindGestures();
    this.renderPalette();
    this.syncBlockShape(app.editor.newBlockShape);
    this.syncTool(app.editor.tool);
    this.syncResolution(app.assembly.voxRes);
    this.syncFieldHint();
  }

  /**
   * The two strips across the top: the machine, and the part bench.
   *
   * More of `_build`, along the section banner it already carried. It
   * was 991 lines; the last pass called it the longest method in the
   * file at 960 and then wrote thirty more into it.
   */
  _buildTopBars() {
    const app = this.app;
  // ---------------------------------------------------- top bar
  this.nameInput = h('input', {
    type: 'text', value: app.assembly.name,
    onInput: (e) => { app.assembly.name = e.target.value.toUpperCase(); },
  });

  // A dot beside the name, lit while there is unsaved work. There was no
  // sign at all: the only way to know whether the last hour was safe was
  // to remember whether you had pressed the button.
  this.dirtyDot = h('span', { class: 'dirtydot hidden', title: t('保存していない変更があります') });

  this.slotList = h('div', { class: 'slotlist' });

  /**
   * Narrow the parts list to one kind of thing.
   *
   * The list was the tree and only the tree, so "every plate on this
   * machine" meant reading forty rows looking for the plate icon.
   */
  this.treeFilter = h('select', {
    onChange: (e) => { this.treeKind = e.target.value; this.renderTree(); },
  },
    h('option', { value: '' }, t('すべて')),
    h('option', { value: 'block' }, t('ブロックだけ')),
    h('option', { value: 'bone' }, t('ボーンだけ')),
    h('option', { value: 'equip' }, t('装備プレートだけ')),
    h('option', { value: 'color' }, t('選択中と同じ色だけ')),
    h('option', { value: 'picked' }, t('選択中のものだけ')),
  );
  this.treeKind = '';

  /**
   * Find a row by what it is called or what it is cut from.
   *
   * On a machine of forty parts the list is a wall, and the thing you want
   * is usually one you named — but naming it bought you nothing, because
   * there was no way to ask for it back.
   */
  this.treeSearch = h('input', {
    type: 'search', placeholder: t('名前・形で探す'), 'aria-label': t('パーツを探す'),
    onInput: (e) => { this.treeQuery = e.target.value.trim().toLowerCase(); this.renderTree(); },
  });
  this.treeQuery = '';

  /** Whether typing one size changes the other two to match. */
  this.keepAspect = h('input', { type: 'checkbox' });

  /** Named selections: the row of them, and the verb that makes one. */
  this.setRow = h('div', { class: 'row tight wrap' });

  /** The last few colours used, most recent first. */
  this.recentColors = [];
  this.recentEl = h('div', { class: 'swatches hidden' });

  /** Says how much is out of sight, because hidden work is easy to forget. */
  this.hiddenNote = h('div', { class: 'note hidden' });

  /** Where the weight sits, when somebody asks. */
  this.balanceNote = h('div', { class: 'note hidden' });

  /** Mixes worth keeping: shape, size and colour together. */
  this.recipeRow = h('div', { class: 'row tight recipes' });

  /** The rectangle drawn while Shift-dragging a selection. */
  this.marquee = h('div', { class: 'marquee hidden' });

  this.draftWhen = h('span', { class: 'k' }, '');
  /*
   * The first time anybody opens the workbench.
   *
   * The help screen is good and generated from the real tables — and it
   * is behind F1, which somebody who has never played has no reason to
   * press. So the hardest question in this game (「何を作ればいいのか」,
   * not 「どのボタンか」) was answered nowhere anyone would look.
   *
   * Four lines, once, dismissed for ever. Not a tutorial: a tutorial that
   * takes the mouse away from somebody who wants to build a robot is
   * worse than nothing.
   */
  this.firstRun = h('div', {
    id: 'firstrun',
    class: 'hidden',
    onClick: (e) => { if (e.target === this.firstRun) this.foldFirstRun(); },
  },
    h('div', { class: 'draftbox' },
      h('div', { class: 'drafthead' }, t('ようこそ')),
      h('div', { class: 'firstlist' },
        h('p', {}, t('① 上の「プリセット」から機体を選ぶ。まずはそれで十分です')),
        h('p', {}, t('② 左のツールでブロックを足し、ボーンで関節を作る')),
        h('p', {}, t('③ 「装備プレート」で武器とブーストを貼る')),
        h('p', {}, t('④ 右上の「TEST FIELD」で動かしてみる')),
      ),
      /*
       * And an actual answer to the hard part.
       *
       * The four lines above say WHICH BUTTON. The difficult question in
       * this game is what to build, and it went unanswered — the twenty
       * presets were the answer and they said nothing about themselves,
       * so "pick one from the menu" meant opening them one at a time.
       *
       * They carry a line each now, so three of them can be offered here
       * with the reason to take one. Loading one is the same thing the
       * preset menu does; what is new is knowing why.
       */
      h('div', { class: 'firstpicks' },
        h('div', { class: 'k' }, t('迷ったら、ここから')),
        ...FIRST_PICKS.map((id) => {
          const p = PRESET_LIST.find((x) => x.id === id);
          if (!p) return null;
          return h('button', {
            class: 'firstpick',
            title: t(p.blurb),
            onClick: () => { this.app.loadPreset(id); this.foldFirstRun(); },
          }, h('canvas', { width: 1, height: 1, 'data-of': id }), h('b', {}, t(p.label)), h('span', {}, t(p.blurb)));
        }),
      ),
      h('div', { class: 'row draftrow' },
        h('button', { title: t('案内を閉じて編集をはじめる'),
          class: 'primary',
          onClick: () => this.foldFirstRun(),
        }, t('はじめる')),
        h('button', { title: t('使い方の画面を開く'),
          onClick: () => { this.foldFirstRun(); this.help.show('start'); },
        }, t('もっと詳しく')),
      ),
    ),
  );

  this.draftBar = h('div', {
    id: 'draftbar',
    class: 'hidden',
    // Clicking off it is the same as 「あとで」: the draft keeps, and the
    // file menu still has it. Only a click on the dimmed part counts, or
    // every button inside would close the window under its own answer.
    onClick: (e) => { if (e.target === this.draftBar) this.foldDraft(); },
  },
    h('div', { class: 'draftbox' },
      h('div', { class: 'drafthead' }, t('前回の作業が残っています')),
      this.draftWhen,
      h('div', { class: 'row draftrow' },
        h('button', { title: t('保存せずに閉じたときの続きから再開する'),
          class: 'primary',
          // Folded only if it worked: a restore that failed used to hide
          // the offer to try again.
          onClick: async () => { if (await this.app.restoreDraft()) this.foldDraft(); },
        }, t('復元する')),
        h('button', { title: t('この案内をいまは閉じる。作業を始めると自動で消える'), onClick: () => this.foldDraft() }, t('あとで')),
        h('button', { title: t('前回の作業を捨てて、まっさらから始める'),
          class: 'danger',
          onClick: () => { this.app.forgetDraft(); this.foldDraft(); },
        }, t('破棄')),
      ),
    ),
  );

  /**
   * The undo stack, as a list.
   *
   * Sixty snapshots were kept and none could be seen: going back twenty
   * steps meant pressing Ctrl+Z twenty times and watching for the moment
   * it looked right.
   */
  this.historyList = h('div', { class: 'historylist' });
  this.historyMenu = h('div', { class: 'menupop hidden' }, this.historyList);
  this.historyBtn = h('button', {
    class: 'icon historybtn', title: t('編集の履歴'),
    onClick: (e) => { e.stopPropagation(); this._toggleMenu(this.historyMenu); this.renderHistory(); },
  }, '⋮');

  this.presetBtn = h('button', {
    title: t('はじめから用意されている機体と、保存した機体を、写真で選ぶ'),
    onClick: () => this.shelf.show(),
  }, t('プリセット'));

  /*
   * The way back to the front page.
   *
   * It was a house glyph and nothing else, which is a symbol you have to
   * already know. Everything either side of it in that bar is a word, so
   * this is one too — a picture among words reads as decoration.
   */
  this.titleBtn = h('button', {
    class: 'ghost notphone', title: t('タイトル画面に戻ります'), onClick: () => app.goTitle(),
  }, t('⌂ タイトル'));
  this.editBtn = h('button', { title: t('機体を組む画面'), class: 'active here notphone', onClick: () => app.setMode('edit') }, t('ガレージ'));
  this.partBtn = h('button', { class: 'notphone', title: t('腕や脚などの部品を単体で作る画面。作ったものはパーツ庫に入る'), onClick: () => app.openPartEditor() }, t('パーツ編集'));
  this.testBtn = h('button', { title: t('組んだ機体をそのまま動かして確かめる'), class: 'primary', onClick: () => app.setMode('field') },
    '▶ TEST', h('span', { class: 'secondword' }, ' FIELD'));

  this.undoBtn = h('button', { class: 'icon', title: t('元に戻す (Ctrl+Z)'), onClick: () => app.undo() }, '↶');
  this.redoBtn = h('button', { class: 'icon', title: t('やり直し (Ctrl+Y)'), onClick: () => app.redo() }, '↷');

  this.fileMenu = h('div', { class: 'menupop hidden' },
    // What there is no room for along the top of a phone.
    h('div', { class: 'phoneonly menumore' },
      h('button', {
        onClick: async () => {
          this._closeMenus();
          const name = await this.ask.text(t('機体の名前'), { value: app.assembly.name });
          if (name) { this.nameInput.value = name.toUpperCase(); this.nameInput.dispatchEvent(new Event('input')); }
        },
      }, t('機体の名前を変える')),
      h('button', { onClick: () => { this._closeMenus(); app.openPartEditor(); } }, t('パーツ編集')),
      h('button', { onClick: () => { this._closeMenus(); this.help.show('start'); } }, t('使い方')),
      h('button', { onClick: () => { this._closeMenus(); app.openOptions(); } }, t('設定')),
      h('button', { onClick: () => { this._closeMenus(); app.goTitle(); } }, t('⌂ タイトルへ')),
      h('div', { class: 'k', style: 'padding:8px 8px 2px' }, t('ファイル'))),
    h('button', { title: t('編集中の機体を上書き保存（Ctrl+S）'),
      onClick: async () => { await app.save(); this._closeMenus(); },
    }, t('保存（上書き）')),
    h('button', { title: t('名前を付けて別枠に保存する。8枠まで'),
      onClick: async () => {
        this._closeMenus();
        const name = await this.ask.text(t('名前を付けて保存'), {
          value: app.assembly.name, note: t('いまの機体を別枠に残します。8枠まで'),
        });
        if (name !== null) app.saveAs(name);
      },
    }, t('名前を付けて保存…')),
    h('button', { title: t('最後に上書き保存した機体を開く'), onClick: () => { app.load(); this._closeMenus(); } }, t('上書き保存から読込')),
    h('button', { title: t('保存せずに閉じたときの続きから開く'),
      onClick: async () => {
        const ok = await app.restoreDraft();
        if (ok) this.foldDraft();
        this._closeMenus();
      },
    }, t('前回の作業を復元')),
    h('div', { class: 'k', style: 'padding:6px 8px 2px' }, t('保存したもの')),
    this.slotList,
    h('button', { title: t('機体を .json ファイルとして保存する'), onClick: () => { app.exportJson(); this._closeMenus(); } }, t('ファイルに書き出す')),
    h('button', { title: t('.json ファイルから機体を開く'), onClick: () => { app.importJson(); this._closeMenus(); } }, t('ファイルから読み込む')),
    h('button', { title: t('機体をQRコードにして渡す、または受け取る'), onClick: () => { this.share.show(); this._closeMenus(); } }, t('QRで共有 / 読み込み')),
  );
  this.fileBtn = h('button', {
    onClick: (e) => { e.stopPropagation(); this._toggleMenu(this.fileMenu); this.renderSlots(); },
  },
  h('span', { class: 'notphone' }, t('ファイル ▾')),
  // Three lines, drawn: it is the one sign for this that everybody knows,
  // and there is no room beside it for the word.
  h('span', {
    class: 'phoneonly threelines', 'aria-label': t('メニュー'), html: '<i></i><i></i><i></i>',
  }));

  this.topbar = h('div', { id: 'topbar' },
    h('div', { class: 'brand notphone' }, 'BLOSTOM', h('small', {}, 'BLOCK ROBO ARENA')),
    h('div', { class: 'sep' }),
    this.nameInput,
    this.dirtyDot,
    this.presetBtn,
    h('div', { class: 'sep' }),
    this.undoBtn,
    this.redoBtn,
    this.historyBtn,
    h('div', { class: 'sep' }),
    // Sixteen controls in one undifferentiated row is sixteen things to
    // read every time you want one of them. Everything to do with keeping
    // the machine now lives behind one word.
    h('div', { class: 'menuwrap' }, this.fileBtn, this.fileMenu),
    h('button', {
      class: 'icon notphone', title: t('使い方 (F1)'), onClick: () => this.help.toggle(),
    }, '？'),
    h('button', { class: 'icon notphone', title: t('設定'), onClick: () => app.openOptions() }, '⚙'),
    h('button', { class: 'icon lesser nottouch', title: t('キー設定'), onClick: () => this.keyConfig.show() }, '⌨'),
    h('div', { class: 'spacer' }),
    this.titleBtn,
    this.editBtn,
    this.partBtn,
    this.testBtn,
  );

  // ---------------------------------------------------- part workbench bar
  this.partNameInput = h('input', {
    type: 'text', value: app.partAssembly.name,
    onInput: (e) => { app.partAssembly.name = e.target.value.toUpperCase(); },
  });

  this.partDirtyDot = h('span', { class: 'dirtydot hidden', title: t('保存していない変更があります') });
  this.partUndoBtn = h('button', { class: 'icon', title: t('元に戻す (Ctrl+Z)'), onClick: () => app.undo() }, '↶');
  this.partRedoBtn = h('button', { class: 'icon', title: t('やり直し (Ctrl+Y)'), onClick: () => app.redo() }, '↷');

  this.partBar = h('div', { id: 'partbar', class: 'hidden' },
    h('div', { class: 'brand notphone' }, 'PART', h('small', {}, 'WORKBENCH')),
    h('div', { class: 'sep' }),
    this.partNameInput,
    this.partDirtyDot,
    h('div', { class: 'sep' }),
    this.partUndoBtn,
    this.partRedoBtn,
    h('div', { class: 'sep' }),
    h('button', { title: t('いま作っているパーツをパーツ庫に入れて、どの機体にも置けるようにする'), class: 'primary', onClick: () => app.savePart(this.partNameInput.value) }, t('パーツ庫に保存')),
    h('button', { title: t('QRで共有 / 読み込み'), onClick: () => this.share.show() }, t('⧉ 共有')),
    h('button', { title: t('空のパーツから作りはじめる'), onClick: () => app.newPart() }, t('新規')),
    h('div', { class: 'spacer' }),
    h('span', { class: 'note nottouch', style: 'margin:0' }, t('「パーツ庫」から呼び出せます')),
    h('button', { title: t('パーツ編集をやめてガレージに戻る'), onClick: () => app.setMode('edit') }, t('← ガレージに戻る')),
  );

    return this;
  }

  /**
   * The five things you can do to parts that are already there.
   *
   * Lifted out of `_build`, which was 960 lines when the last pass
   * called it the longest method in the file and 991 after that pass
   * added tooltips and the first-run picks to it — writing more into
   * the place it had just said was too long.
   *
   * The cut is the section banner that was already there. Nothing about
   * the panels changed.
   */
  _buildEditGroups() {
    const app = this.app;
  // ============================================================
  //  What you can do to whatever is selected.
  //
  //  This was one unbroken column of about sixty controls under a heading
  //  that said "ギズモ" — snapping, hiding, aligning, limb-building, camera
  //  angles and the clipboard, in the order they happened to be written.
  //  Nothing said what any group was for, so finding a verb meant reading
  //  all of them, and it sat behind the select tool even though most of it
  //  applies whatever tool is in hand.
  //
  //  Now it is five groups named after what you are trying to DO, with the
  //  two reached for constantly open and the rest folded. The contents are
  //  unchanged: this is about being able to find them.
  // ============================================================
  const row = (...kids) => h('div', { class: 'row tight' }, ...kids);
  const btn = (label, title, onClick) => h('button', { title, onClick }, label);

  // ---- 動かす : the gizmo, and the rules it snaps to
  this.moveGroup = collapsible(t('動かす'), h('div', { class: 'body' },
    row(...this.gizmoButtons),
    row(...this.spaceButtons),
    h('label', { class: 'checkline' }, this.snapToggle, t('グリッドと角度にスナップ')),
    h('label', { class: 'field' }, h('span', {}, t('グリッド')), this.snapStep),
    h('label', { class: 'field' }, h('span', {}, t('角度')), this.turnStep),
    slider(t('面からの隙間'), {
      min: 0, max: 0.3, step: 0.01, value: 0, unit: ' m', fixed: 2,
    }, (v) => { app.editor.placeGap = v; }),
    row(
      btn(t('中心へ'), t('えらんだパーツを機体の中心線に戻します'),
        () => app.editor.centreSelected()),
      btn(t('傾きを戻す'), t('親から受け継いだ傾きを打ち消して、まっすぐにします'),
        () => app.editor.straightenSelected()),
      btn(t('その場で反転'), t('コピーせず、その場で向きを反転します（⇧F）'),
        () => app.editor.flipSelected('x')),
    ),
    row(
      btn(t('あいだに置く'), t('最初に選んだ2つの中間に、残りを置きます'),
        () => app.editor.centreBetween()),
      btn(t('面いっぱい'), t('ついている面いっぱいの大きさにします'),
        () => app.editor.fitToHost()),
    ),
  ));

  // ---- 選ぶ : getting hold of the right parts in the first place
  this.pickGroup = collapsible(t('選ぶ'), h('div', { class: 'body' },
    row(
      btn(t('全選択'), null, () => app.editor.selectAll()),
      btn(t('配下ごと'), t('選んだパーツの下にあるもの全部を足します（削除で消えるのと同じ範囲）'),
        () => app.editor.selectSubtree()),
      btn(t('同じ種類'), t('同じ形のブロック・同じ種類のプレートを全部足します'),
        () => app.editor.selectSimilar()),
    ),
    row(
      btn(t('同じ色'), t('同じ色のブロックを全部選びます'), () => app.editor.selectByColor()),
      btn(t('反対側'), t('反対側の相棒に飛びます'), () => app.editor.selectTwin()),
      btn(t('選択を戻す'), t('ひとつ前の選択に戻ります'), () => app.editor.selectBack()),
    ),
    row(
      btn(t('最後に置いたもの'), t('最後に置いたパーツに戻ります'),
        () => app.editor.selectLastPlaced()),
      btn(t('名前を付ける'), t('えらんだパーツに名前を付けます'), () => this.askName()),
    ),
    h('h3', { class: 'inline' }, t('まとまりとして残す')),
    this.setRow,
    row(btn(t('今の選択を残す'), t('選び出すのに手間のかかる組を、名前を付けて残します'),
      () => this.keepSelectionSet())),
  ));

  // ---- ふやす : anything that ends with more parts than it started with
  this.growGroup = collapsible(t('ふやす'), h('div', { class: 'body' },
    row(
      btn(t('コピー'), null, () => app.copySelected()),
      btn(t('切取'), null, () => app.copySelected({ cut: true })),
      btn(t('貼付'), t('Shift+V でカーソルの面に貼れます'), () => app.pasteClipboard()),
      btn(t('複製'), null, () => app.editor.duplicateSelected()),
    ),
    row(
      btn(t('左右反転コピー'), t('選択したパーツを、機体の中心線の反対側にコピーします'),
        () => app.editor.mirrorSelected()),
      btn(t('もう一度'), t('直前の操作をもう一度（Ctrl+R）'), () => app.editor.repeatLast()),
    ),
    h('h3', { class: 'inline' }, t('肢をつくる')),
    row(
      btn(t('脚'), null, () => app.editor.addLimb('leg', { segments: 2 })),
      btn(t('腕'), null, () => app.editor.addLimb('arm', { segments: 2, foot: false })),
      btn(t('脚（3節）'), null, () => app.editor.addLimb('leg', { segments: 3 })),
    ),
    h('h3', { class: 'inline' }, t('円周にならべる')),
    row(...[4, 6, 8].map((n) => btn(n + t('個'), null, () => app.editor.repeatAround(n, 'y')))),
    h('h3', { class: 'inline' }, t('つなぐ')),
    row(
      btn(t('連結 (J)'), null, () => app.connectSelected()),
      btn(t('解除 (⇧J)'), null, () => app.disconnectSelected()),
      btn(t('つなぎ替え'), t('クリックしたパーツを新しい連結先にします'),
        () => app.editor.beginReparent()),
    ),
  ), { open: false });

  // ---- そろえる : two or more parts, made to agree with each other
  //
  // Which way, and then what. It was the five buttons three times over, once
  // for each axis, and fifteen of them did not fit across the panel.
  let axis = 'x';
  const along = (how) => () => app.editor.arrangeSelected(axis, how);
  const ways = [['x', t('左右 X')], ['y', t('上下 Y')], ['z', t('前後 Z')]].map(([id, label]) => btn(label, null, () => {
    axis = id;
    ways.forEach((b, i) => b.classList.toggle('active', 'xyz'[i] === id));
  }));
  ways[0].classList.add('active');
  this.alignGroup = collapsible(t('そろえる'), h('div', { class: 'body' },
    row(...ways),
    row(
      btn(t('手前で'), t('いちばん手前のものに合わせます'), along('min')),
      btn(t('揃える'), t('平均の位置へ。いちばん動かす距離が短くなります'), along('align')),
      btn(t('奥で'), t('いちばん奥のものに合わせます'), along('max')),
    ),
    row(
      btn(t('均等'), null, along('spread')),
      btn('×4', t('この向きに、自分の幅ぶんずつ繰り返します'),
        () => app.editor.repeatSelected(axis, 3)),
    ),
    h('h3', { class: 'inline' }, t('基準に合わせる')),
    h('div', { class: 'note' }, t('基準は最後に選んだパーツ（水色の枠）。')),
    row(
      btn(t('傾き'), t('最後に選んだパーツの傾きを、他の全部に写します'),
        () => app.editor.matchRotationSelected()),
      btn(t('見た目'), t('最後に選んだブロックの形と色を、他の全部に写します'),
        () => app.editor.matchLookSelected()),
      btn(t('骨の太さ'), t('ボーンの長さと太さを、最後に選んだものに揃えます'),
        () => app.editor.matchBoneSelected()),
    ),
  ), { open: false });

  // ---- 見る・確かめる : nothing in here changes the machine
  this.viewGroup = collapsible(t('見る・確かめる'), h('div', { class: 'body' },
    row(...[['front', t('正面')], ['left', t('側面')], ['top', t('上')], ['iso', t('斜め')]]
      .map(([id, label]) => btn(label, null, () => app.editor.setView(id)))),
    h('h3', { class: 'inline' }, t('中を見る')),
    h('label', { class: 'field' }, h('span', {}, t('断面')), this.sectionAxis),
    this.sectionAt,
    h('label', { class: 'checkline' }, this.seeThrough, t('機体を透かす')),
    h('h3', { class: 'inline' }, t('隠す・固定')),
    row(
      btn(t('隠す'), null, () => app.editor.hideSelected()),
      btn(t('選択だけ'), null, () => app.editor.isolateSelected()),
      btn(t('全部出す'), null, () => app.editor.showAll()),
    ),
    row(
      btn(t('固定する'), t('選んだパーツを、クリックでもギズモでも掴めなくします'),
        () => app.editor.lockSelected(true)),
      btn(t('固定を解除'), null, () => app.editor.unlockAll()),
    ),
    this.hiddenNote,
    h('h3', { class: 'inline' }, t('調べる')),
    row(
      btn(t('左右の食い違い'), t('左右で相方のいないパーツをえらびます'),
        () => app.editor.findAsymmetry()),
      btn(t('埋まったブロック'), t('他のブロックの中に完全に埋まっているものを探します'),
        () => app.editor.findBuried()),
      btn(t('重心'), t('重心の位置を出します'), () => this.showBalance()),
    ),
    this.balanceNote,
  ), { open: false });

  this.editGroups = [
    this.moveGroup, this.pickGroup, this.growGroup,
    this.alignGroup, this.viewGroup,
  ];
    return this.editGroups;
  }

  /**
   * Treat a held slider as ONE change, everywhere, forever.
   *
   * Bound once by delegation rather than passed into fifteen slider call
   * sites: every slider on the panel is covered, including the ones that do
   * not exist yet, and no future one can forget to opt in. A range input is
   * the only control here that a player holds on to — everything else
   * commits on release already.
   */
  _bindGestures() {
    const app = this.app;
    const isSlider = (el) => el && el.tagName === 'INPUT' && el.type === 'range';

    this.root.addEventListener('pointerdown', (e) => {
      if (isSlider(e.target)) app.beginGesture();
    }, true);
    // On the window, because a drag that leaves the panel still ends.
    for (const type of ['pointerup', 'pointercancel']) {
      window.addEventListener(type, () => app.endGesture(), true);
    }
    // Arrow keys nudge a focused slider, and holding one repeats: same deal.
    this.root.addEventListener('keydown', (e) => {
      if (isSlider(e.target) && !e.repeat) app.beginGesture();
    }, true);
    this.root.addEventListener('keyup', (e) => {
      if (isSlider(e.target)) app.endGesture();
    }, true);
  }

  /** Redraw the field control strip from whatever the keys are bound to now. */
  syncFieldHint() {
    const k = (a) => this.app.input.primary(a);
    const pair = (keys, what) => h('span', { class: 'keypair' }, h('b', {}, keys), what);
    this.fieldWeaponHint.replaceChildren(
      pair(k('fire'), t('武器を撃つ')),
      pair(`${k('weaponNext')} / ${k('weaponPrev')}`, t('武器切替')),
      pair(k('lock'), t('ロックオン')),
      pair(k('cycleTarget'), t('ターゲット切替')),
    );
    this.fieldMoveHint.replaceChildren(
      pair(`${k('forward')}${k('left')}${k('back')}${k('right')}`, t('移動（2回押しでダッシュ）')),
      pair(k('up'), t('上昇・跳躍')),
      pair(k('down'), t('下降')),
      pair(k('boost'), t('ブースト')),
      pair(`${k('layerA')}·${k('layerB')}·${k('layerC')}`, 'ABC'),
      pair(k('reset'), t('リスポーン')),
      pair(k('camera'), t('カメラ回転（ホイールでズーム）')),
      pair('Esc', t('ポーズ')),
    );
  }

  // ---------------------------------------------------------- sync

  /**
   * Show the settings the current tool actually uses, and hide the rest.
   * Dimming them was not enough: they still took up the panel.
   */
  syncTool(tool) {
    for (const [id, b] of this.toolButtons) b.classList.toggle('active', id === tool);
    const isBone = [
      TOOL.BONE_LEG, TOOL.BONE_ARM, TOOL.BONE_FACE, TOOL.BONE_CUSTOM, TOOL.BONE_WEAPON,
    ].includes(tool);
    const isSculpt = [TOOL.CARVE, TOOL.ADD, TOOL.PAINT].includes(tool);

    this.selectSection.setVisible(tool === TOOL.SELECT);
    this.blockSection.setVisible(tool === TOOL.BLOCK);
    this.equipSection.setVisible(tool === TOOL.EQUIP);
    this.boneSection.setVisible(isBone);
    this.sculptSection.setVisible(isSculpt);
    if (isSculpt) {
      this.syncBrush(this.app.editor.brushPercent, this.app.editor.brushMetres());
      this.sculptAxis.value = String(this.app.editor.sculptAxis ?? 0);
      this.brushShape.checked = !!this.app.editor.brushRound;
    }
    this.stampSection.setVisible(tool === TOOL.STAMP);

    // Reaching a sculpt tool by keyboard should not leave its button folded away.
    if (isSculpt) this.sculptTools.setOpen(true);

    this.syncEquipType(this.app.editor.equipType);
    this.syncStamp();
    this._revealToolSettings();
    this.syncHint();
  }

  /** Say what the hands can do now: with this tool, and with that selected. */
  syncHint() {
    const { tool } = this.app.editor;
    const which = [TOOL.CARVE, TOOL.ADD, TOOL.PAINT].includes(tool) ? 'carve'
      : tool !== TOOL.SELECT ? 'place'
        : this.app.editor.selection?.size ? 'picked' : 'look';
    if (which !== this._hinted) {
      this._hinted = which;
      this.hint.replaceChildren(...HINTS[which].map(([key, what]) => h('span', {},
        h('b', {}, t(key)), t(what))));
    }
    this.touchBar.sync(which);
    // Messages come up over the strip and not through it. Measured here,
    // where it changes, and never in a frame.
    const up = this.hint.offsetHeight || this.touchBar.el.offsetHeight || 0;
    this.toast.style.bottom = `calc(${up ? up + 26 : 56}px + var(--sb, 0px))`;
    return this;
  }

  /** The bar again, when what a finger means has changed under it. */
  syncTouchBar() {
    this.touchBar?.sync(this._hinted);
    return this;
  }

  /**
   * Told what it is being drawn on. See ui/Screen.js.
   *
   * Most of the difference is in the stylesheet. What is left is what depends
   * on how much room there is, and the rows of the title, some of which are
   * about a keyboard.
   */
  syncScreen(screen) {
    this._wasNarrow = undefined;
    this._foldAt = screen?.touch && !screen.phone ? 900 : PANEL_FOLD_BELOW;
    this.syncPanelWidth();
    this._syncRoom();
    this.syncTouchBar();
    if (this.title.open) this.title.render();
    return this;
  }

  /**
   * On a phone each panel is one long strip, so opening one goes to the part
   * of it that was meant: the piece in hand, or the settings of the tool.
   */
  _showPicked(side) {
    if (!this.app.screen?.phone) return this;
    const to = side === 'left'
      ? (this.app.editor.tool === TOOL.SELECT ? null : this.leftScroll)
      : (this.app.editor.selection?.size ? this.inspectorSection : null);
    const panel = side === 'left' ? this.leftPanel : this.rightPanel;
    if (to === this.inspectorSection) this.inspectorSection.setOpen?.(true);
    panel.scrollTop = !to ? 0
      : panel.scrollTop + to.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    return this;
  }

  /** Let the machine stand in what the panels leave of a phone. */
  _syncRoom() {
    const { screen, editor } = this.app;
    if (!editor?.setCovered) return this;
    const up = (panel) => !panel.classList.contains('folded') && !panel.classList.contains('hidden');
    const left = up(this.leftPanel);
    const right = up(this.rightPanel);
    if (!screen?.touch || !screen.phone || !(left || right)) { editor.setCovered(); return this; }
    const r = (left ? this.leftPanel : this.rightPanel).getBoundingClientRect();
    editor.setCovered(screen.tall ? { bottom: r.height + 60 }
      : { left: left ? r.right : 0, right: right ? screen.w - r.left : 0 });
    return this;
  }

  /** Open one of the two panels, or put it away; a phone has room for one. */
  togglePanel(side) {
    const [it, other] = side === 'left'
      ? [this.leftPanel, this.rightPanel] : [this.rightPanel, this.leftPanel];
    it.classList.toggle('folded');
    if (!it.classList.contains('folded')) {
      if (window.innerWidth < 760 || this.app.screen?.phone) other.classList.add('folded');
      this._showPicked(side);
    }
    this._syncRoom();
    this.syncTouchBar();
    return this;
  }

  /**
   * Bring the armed tool's own settings into view.
   *
   * They are the first thing in the part that scrolls, so the way to them is
   * the top. It used to be a matter of scrolling down past the tools, which
   * put the settings on screen and took the tools off it.
   */
  _revealToolSettings() {
    const { tool } = this.app.editor;
    // The same tool again is not a request to be taken back to the top.
    if (tool === this._shownTool) return;
    this._shownTool = tool;
    this.leftScroll.scrollTop = 0;
    this._showPicked('left');
    if (tool !== TOOL.STAMP || this.app.editor.stampPart) return;
    // Somebody's own are picked on the other panel, in a section that was
    // folded away under the settings of whatever was selected last.
    this.librarySection.setOpen(true);
    this.rightScroll.scrollTop += this.librarySection.getBoundingClientRect().top
      - this.rightScroll.getBoundingClientRect().top;
  }

  /**
   * Keep the machine bigger than the tools that shape it.
   *
   * The panels are a fixed width, so on a 1440-wide window they take 30% of
   * it and on a 900-wide one they take 48% — the thing being built ends up
   * with less room than the controls for building it. Under that width they
   * fold to their edge, and the button on each edge brings them back.
   */
  syncPanelWidth() {
    // The legend wraps to more lines in a narrower window, so its height is
    // one of the things a resize changes.
    this._forgetFieldHintHeight();
    this.syncHint();
    const narrow = window.innerWidth < (this._foldAt ?? PANEL_FOLD_BELOW);
    if (narrow === this._wasNarrow) return this;
    this._wasNarrow = narrow;
    // Only ever folds them ON THE WAY DOWN. Someone who opened a panel in a
    // narrow window meant it, and having it shut again on the next resize
    // tick would be the window arguing with them.
    if (narrow) {
      this.leftPanel.classList.add('folded');
      this.rightPanel.classList.add('folded');
    } else {
      this.leftPanel.classList.remove('folded');
      this.rightPanel.classList.remove('folded');
    }
    return this;
  }

  /**
   * Put the control legend up, and leave it there.
   *
   * It used to fold itself away after six seconds and there was no way to
   * bring it back — F1 opens the help panel, not this — so anything on it
   * was readable exactly once per visit to the field. A legend you cannot
   * consult is a legend for somebody who did not need it.
   *
   * The parameter is kept so old callers still read sensibly; a positive
   * number no longer starts a clock.
   */
  showFieldHint() {
    this.fieldBar.classList.remove('folded');
    this._forgetFieldHintHeight();
    return this;
  }

  /**
   * How much of the top of the screen the control legend is covering, in
   * layout pixels. Zero when it is folded or not up at all.
   */
  fieldHintHeight() {
    const bar = this.fieldBar;
    if (this.app.screen?.touch) return 0;   // no legend: there are no keys
    if (!bar || bar.classList.contains('hidden') || bar.classList.contains('folded')) return 0;
    // Remembered, not measured.
    //
    // This is read once a frame, and `offsetHeight` forces the browser to
    // recompute layout to answer it — which doubled the running time of
    // everything in the app. It only changes when the legend appears or the
    // window resizes, so it is measured there instead.
    if (!this._fieldHintH) this._fieldHintH = bar.offsetTop + bar.offsetHeight;
    return this._fieldHintH;
  }

  /** Forget the remembered height, so the next read measures again. */
  _forgetFieldHintHeight() {
    this._fieldHintH = 0;
    return this;
  }

  /** Fold it away now. Nothing does this by itself any more. */
  hideFieldHint() {
    this.fieldBar.classList.add('folded');
    return this;
  }

  /**
   * Run the legend's clock. Driven from the app's frame, in real seconds:
   * this is a piece of screen furniture, not part of the fight.
   */
  tickFieldHint() {
    // Nothing to run any more: the legend stays up. Kept so the app's frame
    // does not have to know that.
    return this;
  }

  /** Enable / disable the undo buttons and say what they would reverse. */
  syncHistory() {
    const hist = this.app.history;
    for (const btn of [this.undoBtn, this.partUndoBtn]) {
      btn.disabled = !hist.canUndo;
      btn.title = hist.canUndo ? t('元に戻す: {0} (Ctrl+Z)', [hist.undoLabel]) : t('元に戻す (Ctrl+Z)');
    }
    for (const btn of [this.redoBtn, this.partRedoBtn]) {
      btn.disabled = !hist.canRedo;
      btn.title = hist.canRedo ? t('やり直し: {0} (Ctrl+Y)', [hist.redoLabel]) : t('やり直し (Ctrl+Y)');
    }
  }

  /** The shelf of saved parts, with what you can do to each. */
  renderLibrary() {
    const app = this.app;
    const items = app.library.list();

    if (!items.length) {
      this.libraryEl.replaceChildren(
        h('div', { class: 'inspector-empty' },
          t('まだパーツがありません。'),
          h('br'), t('「パーツ編集」で作るか、選択中のパーツを下のボタンで登録できます。')),
        h('button', { title: t('選んだパーツをパーツ庫に入れて、他の機体でも使えるようにする'),
          class: 'ghost wide', onClick: () => app.saveSelectionAsPart(),
        }, t('選択パーツを登録')),
      );
      return;
    }

    const ready = h('button', { class: 'ghost wide', onClick: () => this.pickPart() },
      t('カスタムパーツの一覧'), h('span', { class: 'count' }, String(COUNTS.part)));
    this.libraryEl.replaceChildren(
      ready,
      ...items.map((item) => h('div', { class: 'libitem' },
        partSketch(item.json, 56),
        h('div', { class: 'libbody' },
          h('div', { class: 'libname', title: item.name }, item.name),
          // Which of these you made and which came with the game. Deleting
          // your own work and deleting a starter part are not the same act,
          // and the row said nothing either way.
          item.builtin ? h('div', { class: 'libtag' }, t('最初から入っているパーツ')) : null,
          h('div', { class: 'row tight' },
            h('button', { title: t('機体に置く'), onClick: () => app.placePart(item.id) }, t('配置')),
            h('button', { title: t('パーツ編集で開く'), onClick: () => app.openPartEditor(item.id) }, t('編集')),
            h('button', {
              class: 'danger', title: t('パーツ庫から削除'), onClick: () => app.deletePart(item.id),
            }, '×'),
          ),
        ),
      )),
      h('button', {
        class: 'ghost wide', onClick: () => app.saveSelectionAsPart(),
      }, t('選択パーツを登録')),
    );
    this._photographLibrary();
  }

  /**
   * The same pictures the machines have, in place of a plan of the parts.
   *
   * Not until the section is open: each is a part stood up and photographed,
   * and most visits to the bench never look in here.
   */
  _photographLibrary() {
    if (this.librarySection.classList.contains('folded')) return;
    const pictures = this.libraryEl.querySelectorAll('.libsketch');
    this.app.library.list().forEach(({ id, updatedAt, json }, i) => {
      if (pictures[i]) this.app.studio?.request(json, pictures[i], `part:${id}:${updatedAt}`);
    });
  }

  /** Show the plate that is in the hand, what it does, and the last few. */
  syncEquipType(type) {
    const meta = EQUIP_META[type];
    if (!meta) return;
    this.equipNow.replaceChildren(
      h('b', {}, plateIcon(meta), t(meta.label)),
      h('div', { class: 'note' }, t(meta.blurb)),
      ...[factsOf(type)].filter(Boolean));
    this.equipButtons.clear();
    this.equipRecent.replaceChildren(...recentPlates().map((id) => {
      const m = EQUIP_META[id];
      const b = h('button', {
        class: `equipbtn${id === type ? ' active' : ''}`, title: t(m.blurb), onClick: () => this.app.setEquipType(id),
      }, plateIcon(m), h('span', {}, t(m.label)));
      this.equipButtons.set(id, b);
      return b;
    }));
  }

  /** All of them, to choose from. What is chosen is in the hand. */
  pickPlate(kind = null) {
    const { equipType } = this.app.editor;
    this.catalogue.show({
      kind: kind ?? (EQUIP_META[equipType]?.category === 'weapon' ? 'weapon' : 'plate'),
      current: equipType,
      onPick: (id) => { rememberPlate(id); this.app.setEquipType(id); },
    });
  }

  /** ...to put in place of the one that is there. */
  swapPlate(part) {
    this.catalogue.show({
      kind: EQUIP_META[part.equipType]?.category === 'weapon' ? 'weapon' : 'plate',
      current: part.equipType,
      onPick: (id) => { rememberPlate(id); this.app.editor.setEquipTypeSelected(id); },
    });
  }

  pickPart() {
    this.catalogue.show({
      kinds: ['part'], current: this.app.editor.stampPart?.id ?? null, onPick: (id) => this.app.placeReady(id),
    });
  }

  /** What the next click puts down. */
  syncStamp() {
    const { editor } = this.app;
    const part = editor.stampPart;
    const own = part ? null : editor.stampSource;
    this.fitBox.classList.toggle('hidden', !part);
    if (part) {
      const picture = h('canvas', { width: 1, height: 1 });
      this.app.studio?.request(() => buildPart(part.id), picture, `ready:${part.id}`);
      const { block, bone, equip } = editor.stampSource?.usage?.() ?? {};
      this.stampNow.replaceChildren(picture, h('b', {}, t(part.label)),
        h('div', { class: 'note' }, t(part.blurb)),
        h('div', { class: 'note' }, t('ブロック{0}・ボーン{1}・プレート{2}', [block, bone, equip])));
    } else {
      this.stampNow.replaceChildren(own ? h('b', {}, own.name)
        : h('div', { class: 'note' }, t('置くパーツを一覧から選んでください。')));
    }
    return this;
  }

  /**
   * Name what is selected now, so it can be picked again in one click.
   *
   * Picking out "the eight thruster housings" is a minute of careful
   * clicking that the next click throws away.
   */
  async keepSelectionSet() {
    if (!this.app.editor.selection.size) { this.toastMsg(t('残す選択がありません')); return; }
    const name = await this.ask.text(t('このまとまりの名前'));
    if (name === null) return;
    if (this.app.editor.keepSelection(name)) this.toastMsg(t('「{0}」として残しました', [name]));
  }

  /** Draw one button per saved selection, plus a way to forget one. */
  renderSelectionSets(names) {
    const app = this.app;
    this.setRow.replaceChildren(
      ...(names ?? []).map((name) => h('button', {
        title: t('{0} を選び直す（右クリックで削除）', [name]),
        onClick: () => app.editor.useSelection(name),
        onContextmenu: (e) => { e.preventDefault(); app.editor.dropSelection(name); },
      }, name)),
      ...(names?.length ? [] : [h('span', { class: 'note', style: 'margin:0' }, t('まだありません'))]),
    );
    return this;
  }

  /** One of two axis frames, and the buttons say which. */
  setGizmoSpace(space) {
    this.app.editor.setGizmoSpace(space);
    this.spaceButtons[0].classList.toggle('active', space !== 'local');
    this.spaceButtons[1].classList.toggle('active', space === 'local');
    return this;
  }

  _applySection() {
    const axis = this.sectionAxis.value || null;
    this.app.editor.setSection(axis, Number(this.sectionAt.value));
    this.sectionAt.classList.toggle('hidden', !axis);
    return this;
  }

  syncGizmoMode(mode) {
    this.gizmoButtons[0].classList.toggle('active', mode === 'translate');
    this.gizmoButtons[1].classList.toggle('active', mode === 'rotate');
  }

  /**
   * Symmetry is one setting with a box in two places — beside placement and
   * beside carving — because it matters in both and walking to the other
   * panel to find it is how people end up carving one side only.
   */
  syncSymmetry(on) {
    this.app.editor.setSymmetry(on);
    this.symmetryToggle.checked = on;
    this.sculptMirror.checked = on;
    return this;
  }

  /**
   * Name the selection.
   *
   * A machine of forty parts is forty rows called 「ブロック」, and the one
   * you want is the one you would have named if naming had been possible.
   */
  async askName() {
    const parts = this.app.editor.selectedParts();
    if (!parts.length) { this.toastMsg(t('名前を付けるパーツを選んでください')); return; }
    const now = parts.length === 1 ? partName(parts[0]) : '';
    const next = await this.ask.text(t('パーツの名前'), { value: now });
    if (next === null) return;
    const n = this.app.editor.renameSelected(next);
    if (n) { this.renderTree(); this.toastMsg(t('{0} 個に名前を付けました', [n])); }
  }

  /**
   * Show which place is being fought in, and whether the guns are cold.
   *
   * The controls appear twice — on the field bar and in the pause menu —
   * so this is the one place that decides what either of them says.
   *
   * @param {string} arenaId
   * @param {boolean} enemyFire
   * @param {boolean} canCeasefire false under a set of rules: a run where
   *   nothing shoots is not a run
   */
  syncArena(arenaId, enemyFire, canCeasefire) {
    const arena = ARENAS[arenaId] ?? ARENAS[ARENA_ORDER[0]];
    this.pauseArena.value = arenaId;
    this.pauseCeasefire.firstChild.checked = !enemyFire;
    // The whole block goes in a run: the ladder decides the place, and a
    // run with the guns off is not a run.
    this.pauseSettings.classList.toggle('hidden', !canCeasefire);
    this.pauseEditBtn.classList.toggle('hidden', !canCeasefire);
    // The legend says where you are, since it is no longer where you change it.
    this.fieldPlace.textContent = t(arena.label);
    return this;
  }

  syncResolution(n) { this.resSelect.value = String(n); }

  syncColor(i) {
    for (const el of this.root.querySelectorAll('.swatch')) {
      el.classList.toggle('active', Number(el.dataset.index) === i);
    }
    const hex = this.app.assembly.palette.get(i);
    if (hex !== undefined) this.wheel.setHex(hex);
  }

  /** Standard swatches are fixed; custom ones grow as the wheel is used. */
  renderPalette() {
    const app = this.app;
    const pal = app.assembly.palette;

    const mk = (hex, index, title) => h('div', {
      class: `swatch${index === app.editor.colorIndex ? ' active' : ''}`,
      style: `background:${hexToCss(hex)}`,
      title,
      'data-index': index,
      onClick: () => app.setColor(index),
    });

    this.paletteEl.replaceChildren(
      ...STANDARD_COLORS.map((c, i) => mk(pal.get(i), i, i === 0 ? t('コアシルバー') : t('標準色 {0}', [i]))),
    );

    const custom = pal.customEntries();
    this.customEl.replaceChildren(
      ...custom.map((e) => mk(e.hex, e.index, hexToCss(e.hex))),
    );
    this.customEl.classList.toggle('hidden', !custom.length);

    // The last few colours actually used, in the order they were used.
    //
    // A scheme is three or four colours out of thirty-odd swatches, and
    // every switch between them was a hunt across two grids — including the
    // switch back to the one used a second ago.
    this.recentEl.replaceChildren(
      ...this.recentColors
        .filter((i) => pal.get(i) !== undefined)
        .map((i) => mk(pal.get(i), i, t('最近使った色 {0}', [hexToCss(pal.get(i))]))),
    );
    this.recentEl.classList.toggle('hidden', !this.recentColors.length);
  }

  /** Remember a colour the moment it is chosen, most recent first. */
  noteColor(index) {
    this.recentColors = [index, ...this.recentColors.filter((i) => i !== index)].slice(0, 8);
    this.renderPalette();
    return this;
  }

  syncMode(mode) {
    const editing = mode === 'edit' || mode === 'part';
    const isPart = mode === 'part';
    const isTitle = mode === 'title';
    const isSolo = mode === 'solo';

    this.editBtn.classList.toggle('active', mode === 'edit');
    this.partBtn.classList.toggle('active', isPart);

    for (const el of [this.leftPanel, this.rightPanel, this.leftTab, this.rightTab, this.hint,
      this.touchBar.el]) {
      el.classList.toggle('hidden', !editing);
    }
    if (!editing) { this.ask.cancel(); this.shelf.close(); this.catalogue.close(); }
    this.topbar.classList.toggle('hidden', mode !== 'edit');
    this.partBar.classList.toggle('hidden', !isPart);
    // The control legend is a greeting, not furniture.
    //
    // It is 98% of the screen wide and sits across the top — which is where
    // the run's own read-out is drawn, so for the whole of solo play the
    // wave, the count of what is left, the score and the LIVES were behind
    // it. It says its piece for a few seconds now and folds away; ? or F1
    // brings it back, and so does pausing.
    // Not in a run.
    //
    // The legend is 98% of the screen wide and sits across the top, which
    // is exactly where the run's own read-out is drawn — so for the whole
    // of a run the stage, the wave, the score and the LIVES were behind a
    // strip of key hints. The test field is where you are learning the
    // controls; a run is where you are using them.
    const wantBar = !editing && !isTitle && !isSolo;
    this.fieldBar.classList.toggle('hidden', !wantBar);
    // A pause menu belongs to a fight and to nothing else.
    //
    // It was only ever put away by whoever opened it, so leaving a paused
    // fight for the title screen — which does not go through resume — left
    // it sitting over the menu. Owning it here means no exit can forget.
    if (!wantBar) this.setPaused(false);
    if (wantBar && !this._fieldBarWasOn) this.showFieldHint();
    this._fieldBarWasOn = wantBar;

    // The title owns the whole screen; a run keeps its own read-out.
    this.title.setOpen(isTitle);
    if (!isSolo) this.result.close();
    this.fieldLabel.textContent = isSolo ? 'SOLO PLAY' : 'TEST FIELD';
    // In a run, restarting means starting the run over, not just standing
    // back up — those are different enough to be worth different words.
    this.pauseRestartBtn.textContent = isSolo ? t('⟲ 最初からやり直す') : t('⟲ リスポーン');
    // Between people there is neither: the round decides who stands up when.
    this.pauseRestartBtn.classList.toggle('hidden', mode === 'versus');
    // The read-out owns the top of the screen in a run, so nothing else may
    // reserve space up there.
    if (isSolo) this._fieldHintH = 0;

    // The library is a machine-editor concern; on the workbench you ARE the part.
    this.librarySection.classList.toggle('hidden', isPart);
    // And with no library to pick from, the tool that places from it is a
    // button that does nothing.
    this.toolButtons.get(TOOL.STAMP)?.classList.toggle('hidden', isPart);
    if (isPart) this.partNameInput.value = this.app.partAssembly.name;
    if (editing) { this.setPaused(false); this.syncHint(); this._syncRoom(); }
  }

  setPaused(on) { this.pauseMenu.classList.toggle('hidden', !on); }

  /**
   * A message, on screen for as long as it takes to read.
   *
   * It was a flat 1.7 seconds for everything. "Saved" and "Select two or
   * more; the last one you pick is what they join to" got the same window
   * — the long one went before it had been read and the short one sat
   * there long after it was finished.
   *
   * About twelve characters a second, which is a comfortable reading pace
   * for a line you were not expecting, with the old 1.7s as the floor so
   * nothing gets faster than it used to be. Capped at five seconds:
   * anything that needs longer than that is not a toast.
   */
  toastMsg(msg) {
    const text = String(msg ?? '');
    this.toast.textContent = text;
    this.toast.classList.add('show');
    clearTimeout(this._toastT);
    const ms = Math.min(5000, Math.max(1700, 700 + text.length * 85));
    this._toastT = setTimeout(() => this.toast.classList.remove('show'), ms);
  }

  // ---------------------------------------------------------- inspector

  /** @param {Array} parts every selected part */
  /**
   * The parts list: every part in the build, as the tree it actually is.
   *
   * The 3D view can only ever select what a ray can reach, and a machine
   * worth building hides things on purpose — a core inside a hull, a bone
   * inside a limb, a plate under armour. Before this there was no way to
   * select those at all. Indentation is the parent chain, so it also answers
   * "what is this hanging off?", which the viewport cannot show either.
   */
  renderTree() {
    const app = this.app;
    const asm = app.assembly;
    const selected = new Set(app.editor.selection ?? []);
    // Which colour "the same colour" means: the one the selection is wearing.
    const seed = asm.get(app.editor.selected);
    const wantColor = seed?.vox?.dominantColor?.() ?? null;
    const rows = [];

    const KIND = {
      core: { icon: '◈', label: t('コア') },
      block: { icon: '▪', label: t('ブロック') },
      bone: { icon: '⌇', label: t('ボーン') },
      equip: { icon: '⬢', label: t('プレート') },
    };

    // Only when something is being looked for. Which colour a part mostly is
    // takes counting every cell in it, and doing that for seventy parts to
    // light up one row was 37 of the 49 ms a click on the machine cost.
    const haystack = (part, name) => {
      const shapeName = t(SHAPES[part.shape ?? SHAPE_DEFAULT]?.label ?? '');
      // The colour is in it too: "the red ones" is how people describe a
      // part far more often than by the shape it was cut from.
      const main = part.vox?.dominantColor?.() ?? -1;
      const hex = main >= 0 ? hexToCss(asm.palette.get(main) ?? 0) : '';
      return `${name} ${shapeName} ${part.kind} ${hex}`.toLowerCase();
    };

    const walk = (id, depth) => {
      const part = asm.get(id);
      if (!part) return;
      // Narrowed to one kind: the tree was the tree and only the tree, so
      // "every plate on this machine" meant reading forty rows looking for
      // an icon. The shape of the tree is kept — a hidden row's children
      // still hang off where it was.
      const name = partName(part);
      const kindOk = !this.treeKind
        || (this.treeKind === 'picked' ? selected.has(id)
          : this.treeKind === 'color' ? (wantColor !== null
            && part.vox?.dominantColor?.() === wantColor)
          : part.kind === this.treeKind);
      const wanted = kindOk && (!this.treeQuery || haystack(part, name).includes(this.treeQuery));
      const kind = KIND[part.kind] ?? KIND.block;

      const row = h('button', {
        class: `treerow${selected.has(id) ? ' active' : ''}`,
        style: `padding-left:${6 + depth * 11}px`,
        // How deep it is, because a part seven levels down takes everything
        // below it when it goes and nothing on screen said so.
        title: t('{0} / 第{1}階層 / {2}', [t(kind.label), depth + 1, id]),
        onClick: (e) => {
          app.editor.select(id, e.ctrlKey || e.metaKey);
          // Selecting something you cannot see is only useful if the view
          // then goes and finds it.
          if (!(e.ctrlKey || e.metaKey)) app.editor.frameSelection();
        },
      },
        h('span', { class: 'tk' }, kind.icon),
        h('span', { class: 'tn' }, name),
      );
      if (wanted) rows.push(row);
      for (const child of part.children) walk(child, depth + 1);
    };

    if (asm.rootId) walk(asm.rootId, 0);
    this.treeEl.replaceChildren(...rows);
    this._showRow(rows.find((r) => r.className.includes('active')));
    this.treeCount.textContent = this.treeKind ? `${rows.length} / ${asm.size}` : `${asm.size}`;
    return this;
  }

  /**
   * Bring a row of the list into the list's own window.
   *
   * Picked on the machine, a part lit up its row, and on a machine of
   * seventy the row was somewhere in the fifty that were not showing. Only
   * the list moves: `scrollIntoView` moves everything it is inside as well.
   */
  _showRow(row) {
    const list = this.treeEl;
    if (!row || !list.clientHeight) return;
    const top = row.offsetTop - list.offsetTop;
    const over = top + row.offsetHeight - (list.scrollTop + list.clientHeight);
    if (top < list.scrollTop) list.scrollTop = Math.max(0, top - 24);
    else if (over > 0) list.scrollTop += over + 24;
  }

  renderInspector(parts) {
    const list = Array.isArray(parts) ? parts : (parts ? [parts] : []);
    this.inspectorEl.replaceChildren();

    this.renderTree();
    this.syncHint();

    if (!list.length) {
      this.inspectorEl.append(h('div', { class: 'inspector-empty' },
        t('パーツをクリックすると、ここで設定できます。')));
      return;
    }

    if (list.length > 1) {
      const anchor = this.app.assembly.get(this.app.editor.anchorId);
      const anchorName = anchor
        ? `${partName(anchor)} (${anchor.id})`
        : '—';

      this.inspectorEl.append(
        h('div', { class: 'partname' }, t('{0} パーツ選択中', [list.length])),
        h('div', { class: 'stat' },
          h('span', { class: 'k' }, t('連結先')),
          h('span', { class: 'v', style: 'color:var(--accent)' }, anchorName)),

        h('div', { class: 'row tight', style: 'margin-top:6px' },
          h('button', { onClick: () => this.app.connectSelected() }, t('連結 (J)')),
          h('button', { onClick: () => this.app.disconnectSelected() }, t('解除 (⇧J)')),
        ),
        h('div', { class: 'row tight' },
          h('button', { onClick: () => this.app.editor.duplicateSelected() }, t('複製')),
          h('button', { onClick: () => this.app.editor.clearSelection() }, t('選択解除')),
        ),
        ...this._bulkEdits(list),
        h('button', {
          class: 'danger wide', style: 'margin-top:8px',
          onClick: () => this.app.editor.deleteSelected(),
        }, t('{0} パーツを削除 (Del)', [this.app.editor.doomedCount()])),
      );
      return;
    }

    this.inspectorEl.append(...this._singleInspector(list[0]));
  }

  /**
   * What can be changed about a whole selection at once.
   *
   * Selecting four legs and making them all thicker is the entire reason to
   * select four things, and this panel used to offer connect, duplicate and
   * delete — the operations that do not care WHAT you picked. Everything
   * that describes a part was single-only, so the shortest route to "these
   * four, but wider" was to do it four times.
   *
   * Each block only appears when the selection actually holds something it
   * applies to, so a mixed bag of blocks and bones shows the blocks' row and
   * says nothing about bones.
   */
  _bulkEdits(list) {
    const app = this.app;
    const rows = [];
    const blocks = list.filter((p) => p.kind === 'block' || p.kind === 'core');
    const bones = list.filter((p) => p.kind === 'bone');
    const plates = list.filter((p) => p.kind === 'equip');

    if (blocks.length) {
      rows.push(h('h3', { class: 'inline' }, t('寸法 — {0} ブロック', [blocks.length])));
      // Started from the first one rather than from nothing: a slider with
      // no value is a slider you have to find the right end of first.
      const base = blocks[0].size;
      const set = (i, v) => {
        const size = [...(app.editor.assembly.get(blocks[0].id)?.size ?? base)];
        size[i] = v;
        app.editor.resizeSelected(size);
      };
      // Sliders set ONE size on all of them, which is right for four
      // identical legs and destructive for anything else. Say so, and put
      // the thing people actually mean next to it.
      if (blocks.length > 1 && new Set(blocks.map((b) => b.size.join())).size > 1) {
        rows.push(h('div', { class: 'note warn' },
          t('えらんだブロックの寸法はばらばらです。下のスライダーは全部を同じ寸法にします。')));
      }
      rows.push(h('div', { class: 'row tight' },
        h('button', {
          title: t('えらんだものを、それぞれの寸法のまま大きくします'),
          onClick: () => app.editor.scaleSelected(1.1),
        }, '× 1.1'),
        h('button', { onClick: () => app.editor.scaleSelected(1 / 1.1) }, '÷ 1.1'),
        h('button', {
          title: t('最後にえらんだものの寸法に揃えます'),
          onClick: () => app.editor.matchSizeSelected(),
        }, t('寸法を揃える')),
      ));
      rows.push(...['X', 'Y', 'Z'].map((axis, i) => slider(t('幅 {0}', [axis]), {
        min: SIZE_MIN, max: SIZE_MAX, step: SIZE_STEP, value: base[i], fixed: 2,
      }, (v) => set(i, v))));
      rows.push(vectorField(t('寸法'), base, SIZE_STEP, (v) => {
        // Three independent fields, unless the lock says otherwise: making
        // a part "a bit bigger" without squashing it meant working out two
        // more numbers by hand, every time.
        if (!this.keepAspect.checked || blocks.length !== 1) {
          app.editor.resizeSelected(v);
          return;
        }
        const was = blocks[0].size;
        const axis = v.findIndex((n, i) => Math.abs(n - was[i]) > 1e-6);
        if (axis < 0) return;
        app.editor.resizeKeepingShape(axis, v[axis]);
        this.renderInspector(app.editor.selectedParts());
      }));
      rows.push(h('label', { class: 'checkline' }, this.keepAspect, t('縦横比を保つ')));

      rows.push(h('h3', { class: 'inline' }, t('形')));
      rows.push(...this._shapeGrid(() => blocks[0].shape, (id) => app.editor.setBlockShapeSelected(id)));

    }

    if (bones.length) {
      rows.push(h('h3', { class: 'inline' }, t('ボーン — {0} 本', [bones.length])));
      const b = bones[0];
      rows.push(slider(t('長さ'), {
        min: BONE_LENGTH_MIN, max: BONE_LENGTH_MAX, step: 0.25, value: b.length, fixed: 2,
      }, (v) => app.editor.setBoneShapeSelected({ length: v })));
      rows.push(slider(t('太さ'), {
        min: BONE_RADIUS_MIN, max: BONE_RADIUS_MAX, step: 0.01, value: b.radius, fixed: 2,
      }, (v) => app.editor.setBoneShapeSelected({ radius: v })));
      rows.push(slider(t('可動域'), {
        min: 10, max: 170, step: 5, value: b.limit, unit: '°',
      }, (v) => app.editor.setBoneShapeSelected({ limit: v })));
    }

    if (plates.length) {
      rows.push(h('h3', { class: 'inline' }, t('プレート — {0} 枚', [plates.length])));
      rows.push(slider(t('プレート径'), {
        min: EQUIP_SIZE_MIN, max: EQUIP_SIZE_MAX, step: EQUIP_SIZE_STEP,
        value: plates[0].size, fixed: 2,
      }, (v) => app.editor.setEquipSizeSelected(v)));
    }

    return rows;
  }

  /**
   * The panel for one selected part, split three ways.
   *
   * It was 345 lines and the second-longest method in the file. A block, a
   * bone and a plate have almost nothing in common past "where is it and
   * what is it stuck to" — a bone has a length and a swing, a plate has a
   * magazine and a bullet colour, a block has three dimensions and a shape
   * — and one function held all of it, so reading about plates meant
   * scrolling past everything there is to know about bones.
   *
   * The cut is the branch that was already there. Nothing about the panel
   * changed; the `if / else if / else` became three methods with names.
   * Each takes the rows so far and adds its own, which is what the branches
   * were doing anyway.
   */
  _singleInspector(part) {
    const app = this.app;
    const isCore = part.kind === 'core';
    // What it is, and the two things done to a part more than any other.
    const rows = [
      h('div', { class: 'parthead' },
        h('button', {
          class: 'partname', title: t('名前を付ける'), onClick: () => this.askName(),
        }, partName(part)),
        h('span', { class: 'tag' }, part.kind.toUpperCase())),
    ];
    if (!isCore) {
      rows.push(h('div', { class: 'row tight' },
        h('button', { onClick: () => app.editor.duplicateSelected() }, t('複製')),
        h('button', {
          class: 'danger',
          onClick: () => app.editor.deleteSelected(),
        }, (() => {
          // Say what goes WITH it. Deleting one block takes everything
          // standing on it, and the outline only ever drew the one.
          const n = app.editor.doomedCount();
          return n > 1 ? t('削除 {0}個 (Del)', [n]) : t('削除 (Del)');
        })()),
      ));
    }

    // The part itself, and then where it is. It was the other way about, and
    // the size of a block was under eleven rows of coordinates and parents.
    if (isCore) this._inspectTrait(part, rows);
    if (part.kind === 'bone') this._inspectBone(part, rows);
    else if (part.kind === 'equip') this._inspectPlate(part, rows);
    else this._inspectBlock(part, rows);

    if (part.mount) {
      rows.push(h('h3', { class: 'inline' }, t('位置')));
      rows.push(vectorField('POS', part.mount.pos, SIZE_STEP, (v) => {
        app.editor.setMountSelected({ pos: v });
      }));

      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().fromArray(part.mount.rot), 'XYZ');
      const deg = [e.x, e.y, e.z].map((r) => THREE.MathUtils.radToDeg(r));
      rows.push(vectorField('ROT°', deg, 15, (v) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          ...v.map((d) => THREE.MathUtils.degToRad(d)), 'XYZ',
        ));
        app.editor.setMountSelected({ rot: q.toArray() });
      }));
      // Three angles do not commute, and the order they are applied in
      // decides where the part ends up. Typing 90 into Y after 90 into X
      // gives a different answer than the other way round, and the panel
      // never said which one it was doing.
      rows.push(h('div', { class: 'note' }, t('X → Y → Z の順。')));

      // Where it sits on the machine, not on its parent.
      //
      // The fields above are measured against whatever the part hangs off,
      // so the same height on two limbs reads as two different numbers and
      // "are these level?" had no answer anywhere on screen.
      const world = app.editor.machinePosition(part.id);
      if (world) {
        rows.push(h('div', { class: 'stat' },
          h('span', { class: 'k' }, t('機体基準')),
          h('span', { class: 'v' }, world.map((n) => n.toFixed(2)).join(' , '))));
      }

      // Which face it is on. Getting this wrong used to mean deleting the
      // part and placing it again, which loses everything carved into it.
      if (part.mount?.face !== undefined) {
        rows.push(h('h3', { class: 'inline' }, t('ついている面')));
        rows.push(h('div', { class: 'row tight wrap' },
          ...[[t('右'), 0], [t('左'), 1], [t('上'), 2], [t('下'), 3], [t('前'), 4], [t('後'), 5]]
            .map(([label, face]) => h('button', {
              class: part.mount.face === face ? 'active' : '',
              onClick: () => app.editor.moveToFace(face),
            }, label)),
        ));
      }

      // --- which segment does it ride with?
      rows.push(h('button', {
        class: 'ghost wide',
        title: t('クリックしたパーツを新しい連結先にします'),
        onClick: () => app.editor.beginReparent(),
      }, t('クリックでつなぎ替え')));
      const options = [...app.assembly.parts.values()]
        .filter((p) => app.assembly.canReparent(part.id, p.id))
        .map((p) => h('option', {
          value: p.id, ...(p.id === part.parent ? { selected: 'selected' } : {}),
        }, `${partName(p)} (${p.id})`));

      rows.push(h('h3', { class: 'inline' }, t('連結先')));
      rows.push(h('select', {
        onChange: (ev) => app.editor.reparentSelected(ev.target.value),
      }, ...options));
      const half = app.editor.boneHalfOf(part.id);
      if (half) {
        rows.push(h('div', { class: 'stat' },
          h('span', { class: 'k' }, t('ボーン')),
          h('span', { class: `v ${half === 'far' ? 'good' : 'warn'}` },
            half === 'far' ? t('可動側') : t('固定側'))));
        rows.push(h('div', { class: 'note' }, half === 'far'
          ? t('この関節から先なので、ボーンと一緒に振れます。')
          : t('ボーンの手前半分なので動きません。中点より先へ動かすと可動側になります。')));
        rows.push(h('div', { class: 'row tight' },
          h('button', { title: t('ボーンの根元へ'), onClick: () => app.editor.slideAlongBone(0) }, t('根元へ')),
          h('button', { title: t('関節の少し先へ'), onClick: () => app.editor.slideAlongBone(0.55) }, t('可動側へ')),
          h('button', { title: t('ボーンの先端へ'), onClick: () => app.editor.slideAlongBone(1) }, t('先端へ')),
        ));
      }

      rows.push(h('button', {
        class: 'ghost wide', onClick: () => app.disconnectSelected(),
      }, t('連結を解除 (⇧J)')));
    }

    if (isCore) {
      rows.push(h('div', { class: 'inspector-empty', style: 'margin-top:6px' },
        t('コアブロックは削除できません。前面 (+Z) が進行方向です。')));
    }

    return rows;
  }

  /** What kind of machine this is. Before how big its core is: it decides more. */
  _inspectTrait(part, rows) {
    const now = traitOf(part);
    rows.push(h('h3', { class: 'inline' }, t('特性')));
    rows.push(h('div', { class: 'row tight' }, ...Object.entries(CORE_TRAITS).map(([id, trait]) => h('button', {
      class: id === now ? 'active' : '',
      'aria-pressed': String(id === now),
      onClick: () => {
        this.app.editor.setCoreTraitSelected(id);
        this.renderInspector(this.app.editor.selectedParts());
      },
    }, t(trait.label)))));
    rows.push(h('div', { class: 'note' }, t(CORE_TRAITS[now].blurb)));

    // And how it moves, all of it at once.
    const moves = commonTemper(this.app.assembly);
    if (moves !== undefined) {
      rows.push(...this._temperRow(moves, (id) => {
        this.app.editor.setTemperSelected(id);
        this.syncTemper();
        this.renderInspector(this.app.editor.selectedParts());
      }));
    }
  }

  /** A bone: how long, how thick, how far it swings. */
  _inspectBone(part, rows) {
    const app = this.app;
    rows.push(h('h3', { class: 'inline' }, t('寸法')));
    rows.push(slider(t('長さ'), {
      min: BONE_LENGTH_MIN, max: BONE_LENGTH_MAX, step: 0.25, value: part.length, fixed: 2,
    }, (v) => app.editor.setBoneShapeSelected({ length: v })));
    rows.push(slider(t('太さ'), {
      min: BONE_RADIUS_MIN, max: BONE_RADIUS_MAX, step: 0.01, value: part.radius, fixed: 2,
    }, (v) => app.editor.setBoneShapeSelected({ radius: v })));
    rows.push(h('label', { class: 'checkline' },
      h('input', {
        type: 'checkbox', ...(part.invert ? { checked: 'checked' } : {}),
        onChange: (ev) => { part.invert = ev.target.checked; app.editor.rebuild(); },
      }), t('動きを反転')));

    rows.push(h('button', {
      class: 'ghost wide',
      title: t('選んだ他のボーンを、このボーンの長さと太さに揃えます'),
      onClick: () => app.editor.matchBoneSelected(),
    }, t('他のボーンをこれに揃える')));

    if (part.boneType === 'leg' || part.boneType === 'arm') {
      rows.push(...this._temperRow(temperOf(app.assembly, part), (id) => {
        app.editor.setTemperSelected(id);
        this.syncTemper();
        this.renderInspector(app.editor.selectedParts());
      }));
    }
    rows.push(...this._boneTravel(part));
    rows.push(...this._boneMotion(part));

    rows.push(h('h3', { class: 'inline' }, t('つなげる')));
    rows.push(h('button', {
      class: 'ghost wide',
      title: t('このボーンの先端に、もう1本つなげます'),
      onClick: () => app.editor.addBoneOnTipSelected(),
    }, t('＋ 先端に{0}', [t(BONE_META[part.boneType].label)])));
    rows.push(...this._boneLink(part));

    if (part.boneType === 'custom') rows.push(...this._customMotion(part));
    if (part.boneType === 'weapon') rows.push(...this._weaponMotion(part));
    if (part.boneType === 'custom' || part.boneType === 'weapon') {
      rows.push(...this._bonePreview(part));
    }
    return rows;
  }

  /** A plate: what it does, what it costs, and what colour it fires. */
  _inspectPlate(part, rows) {
    const app = this.app;
    const meta = EQUIP_META[part.equipType];

    rows.push(h('div', { class: 'note' }, t(meta.blurb)));

    rows.push(h('h3', { class: 'inline' }, t('種類')));
    rows.push(h('button', { class: 'wide swapplate', title: t('一覧から選んで取り替える'), onClick: () => this.swapPlate(part) },
      plateIcon(meta), h('span', {}, t(meta.label)), h('span', { class: 'count' }, t('取り替える'))));
    const facts = factsOf(part.equipType);
    if (facts) rows.push(facts);

    rows.push(h('h3', { class: 'inline' }, t('大きさ')));
    rows.push(slider(t('径'), {
      min: EQUIP_SIZE_MIN, max: EQUIP_SIZE_MAX, step: EQUIP_SIZE_STEP,
      value: part.size, fixed: 2,
    }, (v) => app.editor.setEquipSizeSelected(v)));

    if (meta.category === 'weapon' && meta.ammo) {
      rows.push(h('div', { class: 'stat' },
        h('span', { class: 'k' }, t('装弾 / リロード')),
        h('span', { class: 'v' }, t('{0} 発 / {1}s', [meta.ammo, meta.reload.toFixed(1)]))));
    }
    if (meta.combo) {
      rows.push(h('div', { class: 'stat' },
        h('span', { class: 'k' }, t('4連撃の合計')),
        h('span', { class: 'v' }, `${meta.combo}`)));
    }

    if (part.spin) {
      const parent = app.assembly.get(part.parent);
      rows.push(h('h3', { class: 'inline' }, t('回転')));

      // A gimmick that never stops is a gimmick you cannot build on: the
      // ring carries its riders out from under the cursor. This stops it
      // here and only here — in the field it turns regardless.
      const running = app.editor.gimmickRunning(part.id);
      rows.push(h('div', { class: 'row tight' },
        ...[[true, t('動かす')], [false, t('止める')]].map(([on, label]) => h('button', {
          class: running === on ? 'active' : '',
          onClick: () => {
            app.editor.setGimmickRunning(part.id, on);
            this.renderInspector(app.editor.selectedParts());
          },
        }, label)),
        h('div', { class: 'spacer' }),
        h('span', { class: 'note', style: 'margin:0' }, t('編集中だけ')),
      ));
      rows.push(h('div', { class: 'row tight' },
        ...[[1, t('正転 ↻')], [-1, t('逆転 ↺')]].map(([d, label]) => h('button', {
          class: part.spin.dir === d ? 'active' : '',
          onClick: () => {
            app.editor.setEquipSpinSelected({ dir: d });
            this.renderInspector(app.editor.selectedParts());
          },
        }, label))));
      rows.push(slider(t('速さ'), {
        min: SPIN_RPM_MIN, max: SPIN_RPM_MAX, step: 5, value: part.spin.rpm, unit: ' rpm',
      }, (v) => app.editor.setEquipSpinSelected({ rpm: v })));
      if (meta.ring) {
        rows.push(slider(t('半径'), {
          min: CIRCLE_RADIUS_MIN, max: CIRCLE_RADIUS_MAX, step: CIRCLE_RADIUS_STEP,
          value: part.ringRadius, fixed: 2, unit: ' m',
        }, (v) => app.editor.setEquipRingSelected(v)));

        // Which way the circle lies. Without this the answer is decided
        // entirely by which face the plate went on, and a plate on a chest
        // draws its circle standing on edge — where nothing is standing.
        rows.push(h('h3', { class: 'inline' }, t('円線の向き')));
        rows.push(h('div', { class: 'row tight' },
          ...RING_PLANES.map((planeOpt) => h('button', {
            class: (part.ringPlane ?? RING_PLANE_DEFAULT) === planeOpt.id ? 'active' : '',
            title: t(planeOpt.note),
            onClick: () => {
              app.editor.setEquipRingPlaneSelected(planeOpt.id);
              this.renderInspector(app.editor.selectedParts());
            },
          }, t(planeOpt.label)))));

        const riders = app.editor.rig.nodes.get(part.id)?.ring?.members?.length ?? 0;
        rows.push(h('div', { class: 'stat' },
          h('span', { class: 'k' }, t('回るパーツ')),
          h('span', { class: `v ${riders ? 'good' : 'warn'}` }, `${riders}`)));

        // Zero riders is the one state that reads as "broken", so it says
        // what would fix it instead of just showing a 0.
        if (!riders) {
          rows.push(h('div', { class: 'inspector-empty warn' },
            t('線の上にパーツがありません。よくある原因は4つ:'),
            h('br'), t('① 円線の向きが違う（上のボタンで変える）'),
            h('br'), t('② 円の'), h('b', {}, t('中')), t('に置いてある（線の上に動かすか半径を合わせる）'),
            h('br'), t('③ 線から'), h('b', {}, t('軸の方向に離れている')),
            t('（半径は合っていても、線の高さから外れていると乗りません）'),
            h('br'), t('④ 回したいパーツが、プレートより先の'),
            h('b', {}, t('関節にぶら下がっている')),
            t('（関節から先は、その関節が動かすので巻き取りません）'),
            h('br'), t('パーツを先に置いてからプレートを貼ると、'),
            h('b', {}, t('半径はそれに合わせて決まります')), '。'));
        }

        rows.push(h('div', { class: 'note' },
          t('円線に触れているパーツが回ります。'),
          h('br'), t('円の中に置いただけ・線から高さがずれているものは回りません。'),
          h('br'), t('線の上に立っていれば、足元が触れているので、'),
          h('br'), t('高く伸びたパーツもまるごと一緒に回ります。'),
          h('br'), t('円線はガレージだけの表示です（左パネルで消せます）。')));
      } else {
        rows.push(h('div', { class: 'note' },
          t('貼った面の向きが回転軸。')));
      }
      if (parent?.kind === 'bone' && !meta.ring) {
        rows.push(h('div', { class: 'inspector-empty warn' },
          t('ボーンに貼っても回りません。ブロックに貼ってください。')));
      } else if (part.parent === app.assembly.rootId) {
        rows.push(h('div', { class: 'inspector-empty warn' },
          t('コアは回せません（機体ごと回ってしまうため）。')));
      }
    }

    rows.push(h('h3', { class: 'inline' }, t('弾の色')));
    if (meta.colorable) {
      rows.push(h('div', { class: 'palette' },
        ...BULLET_COLORS.map((hex) => h('button', {
          class: `swatch${part.bulletColor === hex ? ' active' : ''}`,
          style: `background:${hexToCss(hex)}`,
          title: hexToCss(hex),
          onClick: () => app.setBulletColor(hex),
        }))));
      rows.push(h('label', { class: 'field' },
        h('span', {}, t('自由な色')),
        h('input', {
          type: 'color', value: hexToCss(part.bulletColor ?? meta.bullet),
          onInput: (ev) => app.setBulletColor(parseInt(ev.target.value.slice(1), 16)),
        })));
    } else {
      rows.push(h('div', { class: 'inspector-empty' },
        t('{0}は弾の色を変えられません。', [t(meta.label)])));
    }
    return rows;
  }

  /** A block, or the core: three dimensions and a shape. */
  _inspectBlock(part, rows) {
    const app = this.app;
    rows.push(h('h3', { class: 'inline' }, t('寸法')));
    rows.push(vectorField(t('数値'), part.size, SIZE_STEP,
      (v) => app.editor.resizeSelected(v)));
    rows.push(h('div', { class: 'row tight' },
      h('button', { onClick: () => app.editor.scaleSelected(1.1) }, '× 1.1'),
      h('button', { onClick: () => app.editor.scaleSelected(1 / 1.1) }, '÷ 1.1'),
    ));
    ['X', 'Y', 'Z'].forEach((axis, i) => {
      rows.push(slider(axis, {
        min: SIZE_MIN, max: SIZE_MAX, step: SIZE_STEP, value: part.size[i], fixed: 2,
      }, (v) => {
        const next = part.size.slice();
        next[i] = v;
        app.editor.resizeSelected(next);
      }));
    });
    rows.push(h('div', { class: 'row tight' },
      h('button', { onClick: () => app.uniformSize(1) }, '1.0'),
      h('button', { onClick: () => app.uniformSize(2) }, '2.0'),
      h('button', { onClick: () => app.uniformSize(0.5) }, '0.5'),
    ));

    // Twenty buttons is most of the panel's height, and a block's shape is
    // settled long before its size is. Say what it IS, and open the rack
    // on request.
    const now = part.shape ?? SHAPE_DEFAULT;
    const shapeGrid = h('div', { class: 'collapsed' });
    const caret = h('span', { class: 'caret' }, '▾');
    const shapeBtn = h('button', { class: 'shapepick' },
      shapeIcon(now), h('span', {}, t(SHAPES[now]?.label ?? now)), caret);
    shapeBtn.addEventListener('click', () => {
      const shut = shapeGrid.classList.toggle('collapsed');
      caret.textContent = shut ? '▾' : '▴';
      // Made when it is asked for: this panel is built again at every step
      // of a drag, and twenty pictures nobody has opened are twenty too many.
      if (!shut && !shapeGrid.children.length) {
        shapeGrid.append(...this._shapeGrid(
          () => now,
          (id) => {
            app.editor.setBlockShapeSelected(id);
            this.renderInspector(app.editor.selectedParts());
          },
        ));
      }
    });
    rows.push(h('h3', { class: 'inline' }, t('形')), shapeBtn, shapeGrid);

    rows.push(h('h3', { class: 'inline' }, t('中身')));
    const vox = part.vox;
    rows.push(h('div', { class: 'stat' },
      h('span', { class: 'k' }, `1/${vox.n}`),
      h('span', { class: 'v' }, t('{0}% 充填', [Math.round((vox.solid / vox.total) * 100)]))));
    rows.push(h('div', { class: 'meter' }, h('i', { style: `width:${(vox.solid / vox.total) * 100}%` })));
    rows.push(h('div', { class: 'row tight' },
      h('button', { onClick: () => app.fillSelected() }, t('全埋め')),
      h('button', { onClick: () => app.bevelSelected() }, t('角落とし')),
      h('button', { onClick: () => app.repaintSelected() }, t('全塗り')),
    ));
    return rows;
  }

  /**
   * The custom bone's motion, laid out as "what moves / how / how fast".
   * It used to be three unlabelled sliders and a dropdown; the shape of the
   * motion was invisible until you deployed.
   */
  /**
   * Shoulders, hips and waists without adding bone types.
   *
   * The four attributes say WHAT a bone does; these two say how much of it
   * and when. A shoulder is an arm bone that only takes a little of the
   * swing; a hip is the leg bone at the root of the chain; a waist is a
   * custom bone twisting on Y off the stride.
   */
  /**
   * The 20 shapes, five to a row, grouped the way they are in the table.
   *
   * `current` is a getter rather than a value so the same rows can be reused
   * by the tool panel, which outlives any one selection.
   */
  /** Light up the shape the block tool is armed with. */
  syncBlockShape(shape) {
    for (const [id, btn] of this.newShapeButtons) btn.classList.toggle('active', id === shape);
    this.shapeName.textContent = t(SHAPES[shape]?.label ?? shape);
  }

  _shapeGrid(current, onPick, registry = null) {
    const now = current();
    return SHAPE_GROUPS.map((row) => h('div', { class: 'shapegrid' },
      ...row.ids.map((id) => {
        const btn = h('button', {
          class: id === now ? 'active' : '',
          title: t(SHAPES[id].label),
          'aria-label': t(SHAPES[id].label),
          onClick: () => onPick(id),
        }, shapeIcon(id));
        registry?.set(id, btn);
        return btn;
      }),
    ));
  }

  /**
   * How far the joint goes, and what happens when it gets there.
   *
   * A joint used to be one number: a cone, as far back as forward. A knee
   * bends one way and there was no way to say so, so every knee in the game
   * could hyperextend exactly as far as it could bend.
   */
  _boneTravel(part) {
    const app = this.app;
    const set = (patch) => app.editor.setBoneTravelSelected(patch);
    const redraw = () => this.renderInspector(app.editor.selectedParts());
    const rows = [h('h3', { class: 'inline' }, t('可動域'))];

    const even = (part.limitBack ?? null) === null;
    // Past the first joint of a limb there is no forward and back. There is
    // the way it shuts.
    const shuts = (part.boneType === 'leg' || part.boneType === 'arm') && placeOf(app.assembly, part) > 0;
    rows.push(slider(shuts ? t('曲がる側') : t('前へ'), {
      min: 0, max: 170, step: 5, value: part.limit, unit: '°',
    }, (v) => set({ limit: v })));
    rows.push(h('label', { class: 'checkline' },
      h('input', {
        type: 'checkbox', ...(even ? { checked: 'checked' } : {}),
        onChange: (ev) => { set({ limitBack: ev.target.checked ? null : part.limit }); redraw(); },
      }), shuts ? t('両側おなじ') : t('前後おなじ')));
    if (!even) {
      rows.push(slider(shuts ? t('反る側') : t('後ろへ'), {
        min: 0, max: 170, step: 5, value: part.limitBack, unit: '°',
      }, (v) => set({ limitBack: v })));
    }

    rows.push(h('div', { class: 'row tight' },
      ...LIMIT_MODES.map(([id, label]) => h('button', {
        class: (part.limitMode ?? 'clamp') === id ? 'active' : '',
        onClick: () => { set({ limitMode: id }); redraw(); },
      }, t(label)))));

    rows.push(h('label', { class: 'checkline' },
      h('input', {
        type: 'checkbox', ...(part.hinge ? { checked: 'checked' } : {}),
        onChange: (ev) => set({ hinge: ev.target.checked }),
      }), t('1軸だけ動く')));

    // What it is actually reaching, as opposed to what it is allowed to.
    // The arc drawn round a joint is the setting; whether the motion under
    // it ever gets there was not knowable from looking.
    const reach = app.editor.boneReach(part.id);
    if (reach > 0) {
      rows.push(h('div', { class: 'stat' },
        h('span', { class: 'k' }, t('実測')),
        h('span', { class: 'v' }, reach + '° / ' + part.limit + '°')));
    }

    rows.push(h('h3', { class: 'inline' }, t('追従')));
    rows.push(slider(t('なじみ'), {
      min: 0, max: 0.6, step: 0.01, value: part.follow?.ease ?? 0, fixed: 2, unit: t(' 秒'),
    }, (v) => set({ follow: { ease: v } })));
    rows.push(slider(t('ゆれ戻り'), {
      min: 0.2, max: 1, step: 0.05, value: part.follow?.damping ?? 1, fixed: 2,
    }, (v) => set({ follow: { damping: v } })));
    rows.push(slider(t('先へ伝わる量'), {
      min: 0, max: 1, step: 0.05, value: part.chain ?? CHAIN_FALLOFF_DEFAULT, fixed: 2,
    }, (v) => set({ chain: v })));

    return rows;
  }

  /**
   * One bone driven by another, as a fraction of its angle.
   *
   * A mechanical linkage: armour that opens as the joint under it bends, a
   * counterweight that swings the other way.
   */
  _boneLink(part) {
    const app = this.app;
    const redraw = () => this.renderInspector(app.editor.selectedParts());
    const others = [];
    app.assembly.walk((p) => {
      if (p.kind === 'bone' && p.id !== part.id) others.push(p);
    });
    if (!others.length) return [];

    const rows = [h('h3', { class: 'inline' }, t('連動'))];
    rows.push(h('select', {
      onChange: (ev) => {
        const to = ev.target.value;
        app.editor.setBoneTravelSelected({
          link: to ? { to, ratio: part.link?.ratio ?? 1 } : null,
        });
        redraw();
      },
    },
    h('option', { value: '', ...(part.link?.to ? {} : { selected: 'selected' }) }, t('なし')),
    ...others.map((p) => h('option', {
      value: p.id, ...(part.link?.to === p.id ? { selected: 'selected' } : {}),
    }, t(BONE_META[p.boneType].label) + ' ' + p.id))));

    if (part.link?.to) {
      rows.push(slider(t('比率'), {
        min: -1.5, max: 1.5, step: 0.05, value: part.link.ratio ?? 1, fixed: 2,
      }, (v) => app.editor.setBoneTravelSelected({ link: { to: part.link.to, ratio: v } })));
    }
    return rows;
  }

  /** What this machine is carrying, first: it is about one of those. */
  _guns() { return this.app.assembly?.equips?.().map((p) => p.equipType) ?? []; }

  /**
   * The weapon bone: the stance a machine takes for the gun in its hands.
   *
   * Bound to a weapon TYPE rather than to a rack position, because a rack
   * position changes the moment another plate is fitted — and "the arm that
   * raises for the sniper" should stay that arm for ever.
   */
  _weaponMotion(part) {
    const app = this.app;
    const w = part.weapon ?? {};
    const set = (patch) => app.editor.setWeaponMotionSelected(patch);
    const redraw = () => this.renderInspector(app.editor.selectedParts());
    const rows = [h('h3', { class: 'inline' }, t('構える武器'))];

    rows.push(h('select', { onChange: (ev) => { set({ when: ev.target.value }); redraw(); } },
      h('option', { value: 'any', ...(w.when === 'any' ? { selected: 'selected' } : {}) }, t('どれでも')),
      ...weaponOptions(w.when, this._guns())));

    rows.push(h('div', { class: 'row tight' },
      ...this._axisButtons(w.axis ?? 'x', (axis) => { set({ axis }); redraw(); })));

    rows.push(slider(t('しまう角度'), {
      min: -170, max: 170, step: 5, value: w.stowed ?? 0, unit: '°',
    }, (v) => set({ stowed: v })));
    rows.push(slider(t('構える角度'), {
      min: -170, max: 170, step: 5, value: w.deployed ?? -60, unit: '°',
    }, (v) => set({ deployed: v })));
    rows.push(slider(t('速さ'), {
      min: 0.5, max: 12, step: 0.1, value: w.speed ?? 3.2, fixed: 1,
    }, (v) => set({ speed: v })));
    rows.push(slider(t('行き過ぎ'), {
      min: 0, max: 0.9, step: 0.05, value: w.overshoot ?? 0, fixed: 2,
    }, (v) => set({ overshoot: v })));

    return rows;
  }

  /**
   * The bench, pretending.
   *
   * A machine on the workbench stands still with full hit points, full
   * energy and nothing in its hands, so every drive except the clock read
   * zero: a bone set to move with speed, with boost or with damage did not
   * move at all while you were setting it up, and every slider above this
   * was a guess.
   */
  _bonePreview(part) {
    const app = this.app;
    const ed = app.editor;
    const redraw = () => this.renderInspector(ed.selectedParts());
    const rows = [h('h3', { class: 'inline' }, t('動作テスト'))];

    rows.push(slider(t('走らせる'), {
      min: 0, max: 1, step: 0.05, value: ed.bonePreview.run, fixed: 2,
    }, (v) => ed.setBonePreview({ run: v })));
    rows.push(h('div', { class: 'row tight' },
      h('button', { onClick: () => ed.setBonePreview({ fire: true }) }, t('撃つ')),
      h('button', {
        class: ed.bonePreview.solo ? 'active' : '',
        onClick: () => { ed.setBonePreview({ solo: !ed.bonePreview.solo }); redraw(); },
      }, t('選択中だけ')),
    ));

    if (part.boneType === 'weapon') {
      rows.push(h('select', {
        onChange: (ev) => ed.setBonePreview({ weapon: ev.target.value || null }),
      },
      h('option', { value: '' }, t('武器なし')),
      ...weaponOptions(ed.bonePreview.weapon, this._guns())));
    }

    rows.push(h('button', {
      class: 'ghost wide',
      title: t('反対側の同じボーンに、この設定をそのまま写します'),
      onClick: () => ed.copyBoneSettingsToTwin(),
    }, t('反対側にも同じ設定')));
    rows.push(h('div', { class: 'row tight' },
      h('button', { onClick: () => ed.scaleChainGainSelected(0.8) }, t('先まで弱く')),
      h('button', { onClick: () => ed.scaleChainGainSelected(1.25) }, t('先まで強く')),
    ));

    return rows;
  }

  _boneMotion(part) {
    const app = this.app;
    const redraw = () => this.renderInspector(app.editor.selectedParts());
    const rows = [h('h3', { class: 'inline' }, t('関節の効き'))];

    rows.push(slider(t('効き'), {
      min: 0, max: BONE_GAIN_MAX, step: 0.01, value: part.gain ?? 1, fixed: 2,
    }, (v) => app.editor.setBoneMotionSelected({ gain: v })));
    rows.push(slider(t('ずらし'), {
      min: 0, max: BONE_LAG_MAX, step: 0.005, value: part.lag ?? 0, fixed: 3,
    }, (v) => app.editor.setBoneMotionSelected({ lag: v })));

    const recipe = (label, title, motion) => h('button', {
      title, onClick: () => app.editor.setBoneMotionSelected(motion),
    }, label);
    rows.push(h('div', { class: 'row tight' },
      recipe(t('肩'), t('アームの根元。脚と逆に、大きく振る'), { gain: TEMPER[app.editor.temper ?? TEMPER_DEFAULT].arm, lag: 0 }),
      recipe(t('股関節'), t('レッグの根元。しっかり踏み出す'), { gain: TEMPER[app.editor.temper ?? TEMPER_DEFAULT].hip, lag: 0 }),
      recipe(t('しなり'), t('ひと呼吸遅れて追従。先端側に付けるとムチのように動く'), { gain: 0.8, lag: 0.12 }),
      recipe(t('固定'), t('まったく動かさない'), { gain: 0, lag: 0 }),
    ));
    // The travel is part of the joint, not a separate decision: a knee that
    // takes the full swing and can also bend backwards is not a knee.
    const shape = (label, title, patch) => h('button', {
      title, onClick: () => { app.editor.setBoneTravelSelected(patch); redraw(); },
    }, label);
    rows.push(h('div', { class: 'row tight' },
      shape(t('ひざ'), t('片方にだけ深く曲がる'), {
        limit: 130, limitBack: 4, hinge: true, limitMode: 'clamp',
      }),
      shape(t('ひじ'), t('ひざより浅く、同じく片方だけ'), {
        limit: 105, limitBack: 6, hinge: true, limitMode: 'clamp',
      }),
      shape(t('球'), t('前後にも横にも自由'), {
        limit: 70, limitBack: null, hinge: false, limitMode: 'clamp',
      }),
      shape(t('バネ'), t('端まで行くと跳ね返る'), {
        limit: 55, limitBack: null, hinge: false, limitMode: 'bounce',
      }),
    ));



    return rows;
  }

  /** The four ways a joint of its own can be turned. */
  _axisButtons(now, pick) {
    return ['x', 'z', 's', 'y'].map((ax) => h('button', {
      class: now === ax ? 'active' : '',
      onClick: () => pick(ax),
    }, { x: t('前後'), y: t('ひねり'), z: t('上下'), s: t('左右') }[ax]));
  }

  _customMotion(part) {
    const app = this.app;
    const c = part.custom;
    const set = (patch) => app.editor.setCustomMotionSelected(patch);
    const rows = [h('h3', { class: 'inline' }, t('カスタム動作'))];

    const redraw = () => this.renderInspector(app.editor.selectedParts());

    rows.push(h('label', { class: 'field' }, h('span', {}, t('軸'))));
    rows.push(h('div', { class: 'row tight' },
      ...this._axisButtons(c.axis, (axis) => { set({ axis }); redraw(); })));

    rows.push(h('label', { class: 'field' }, h('span', {}, t('動き方'))));
    rows.push(h('div', { class: 'equipgrid' },
      ...Object.entries(CUSTOM_WAVES).map(([k, w]) => h('button', {
        class: c.wave === k ? 'active' : '',
        onClick: () => { set({ wave: k }); redraw(); },
      }, t(w.label)))));

    const spins = CUSTOM_WAVES[c.wave]?.spins && !c.bounded;
    if (spins) {
      // A propeller ignores both the amplitude and the joint limit, which
      // is right for a propeller and wrong for anything that has to stay
      // inside a machine.
      rows.push(h('label', { class: 'checkline' },
        h('input', {
          type: 'checkbox', ...(c.bounded ? { checked: 'checked' } : {}),
          onChange: (ev) => { set({ bounded: ev.target.checked }); redraw(); },
        }), t('可動域で止める')));
    } else {
      rows.push(slider(t('振幅'), { min: 0, max: 90, step: 1, value: c.amp, unit: '°' },
        (v) => set({ amp: v })));
      if (CUSTOM_WAVES[c.wave]?.spins) {
        rows.push(h('label', { class: 'checkline' },
          h('input', {
            type: 'checkbox', checked: 'checked',
            onChange: (ev) => { set({ bounded: ev.target.checked }); redraw(); },
          }), t('可動域で止める')));
      }
    }

    rows.push(slider(spins ? t('回転速度') : t('速さ'),
      { min: 0, max: 4, step: 0.05, value: c.freq, fixed: 2, unit: spins ? t(' 回転/秒') : ' Hz' },
      (v) => set({ freq: v })));

    rows.push(slider(t('中心角'), { min: -90, max: 90, step: 5, value: c.offset ?? 0, unit: '°' },
      (v) => set({ offset: v })));
    // The resting angle itself can move with the drive: a waist that leans
    // forward the faster you go, rather than only twisting harder.
    rows.push(slider(t('中心角も動かす'), {
      min: -1, max: 1, step: 0.05, value: c.offsetGain ?? 0, fixed: 2,
    }, (v) => set({ offsetGain: v })));
    rows.push(slider(t('位相ずらし'), { min: 0, max: 1, step: 0.05, value: c.phase ?? 0, fixed: 2 },
      (v) => set({ phase: v })));

    /**
     * A second wave, laid over the first.
     *
     * One wave is either slow and wide or quick and small; it cannot be
     * both, so "sways heavily while trembling" was not expressible at all.
     */
    rows.push(h('h3', { class: 'inline' }, t('重ねる動き')));
    rows.push(slider(t('振幅'), { min: 0, max: 45, step: 1, value: c.amp2 ?? 0, unit: '°' },
      (v) => { set({ amp2: v }); redraw(); }));
    if (c.amp2) {
      rows.push(slider(t('速さ'), {
        min: 0, max: 12, step: 0.5, value: c.freq2 ?? 4, fixed: 1, unit: ' Hz',
      }, (v) => set({ freq2: v })));
      rows.push(h('div', { class: 'equipgrid' },
        ...Object.entries(CUSTOM_WAVES).map(([k, w]) => h('button', {
          class: (c.wave2 ?? 'sine') === k ? 'active' : '',
          onClick: () => { set({ wave2: k }); redraw(); },
        }, t(w.label)))));
    }

    rows.push(h('label', { class: 'field' }, h('span', {}, t('駆動ソース'))));
    rows.push(h('select', { onChange: (ev) => set({ source: ev.target.value }) },
      ...CUSTOM_SOURCES.map(([v, l]) => h('option', {
        value: v, ...(c.source === v ? { selected: 'selected' } : {}),
      }, t(l)))));

    // Ready-made joints. These used to live in the help text as prose, so
    // building a waist meant reading a paragraph and then guessing at five
    // sliders that would produce it.
    const recipe = (label, title, motion) => h('button', {
      title,
      onClick: () => { set(motion); redraw(); },
    }, label);
    rows.push(h('div', { class: 'row tight' },
      recipe(t('腰'), t('上半身を支える腰。ひねりも前のめりも機体が自分で決める'), {
        ...waistJoint().custom, offset: 0, offsetGain: 0, amp2: 0,
      }),
      recipe(t('背骨'), t('先に脚の付いた胴の継ぎ目。動物型の機体が走ると、ここでしなる'), {
        ...backJoint().custom, offset: 0, offsetGain: 0, amp2: 0,
      }),
      recipe(t('腰ひねり'), t('歩調に合わせてひねる'), {
        axis: 'y', wave: 'sine', amp: 14, freq: 1, source: 'stride', offsetGain: 0,
      }),
      recipe(t('首'), t('ロックオン中だけゆっくり動く'), {
        axis: 'y', wave: 'sine', amp: 10, freq: 0.4, source: 'aim',
      }),
      recipe(t('尾'), t('走るほど大きく揺れる'), {
        axis: 's', wave: 'sine', amp: 14, freq: 1, source: 'speed', offsetGain: 0, amp2: 0,
      }),
      recipe(t('翼'), t('ゆっくり羽ばたき、ブーストで開く'), {
        axis: 'z', wave: 'sine', amp: 5, freq: 0.7, source: 'boost', offsetGain: 1, amp2: 0,
      }),
    ));
    rows.push(h('div', { class: 'row tight' },
      recipe(t('プロペラ'), t('回りっぱなし'), {
        axis: 'y', wave: 'saw', freq: 2, source: 'time', bounded: false,
      }),
      recipe(t('車輪'), t('進んだぶんだけ回る。軸を機体の横へ向けて置く'), {
        axis: 'y', wave: 'saw', freq: 1, source: 'roll', bounded: false,
      }),
      recipe(t('傘'), t('宙に浮いている間だけ開く'), {
        axis: 'z', wave: 'sine', amp: 60, freq: 0, source: 'air', offset: 0, offsetGain: -1, amp2: 0,
      }),
      recipe(t('排熱フィン'), t('ENが減るほど開く'), {
        axis: 'x', wave: 'sine', amp: 0, freq: 0, source: 'energy', offsetGain: 1, amp2: 0,
      }),
      recipe(t('反動'), t('撃った瞬間だけ跳ねる'), {
        axis: 'x', wave: 'pulse', amp: 18, freq: 3, source: 'recoil',
      }),
    ));

    return rows;
  }

  // ---------------------------------------------------------- stats

  renderStats(stats) {
    const pct = (v) => `${Math.round(v * 100)}%`;

    // What moved since the last time this was drawn.
    //
    // The numbers changed as you built and never said which way, so whether
    // the last five minutes made the machine better or worse was something
    // you had to have written down beforehand.
    //
    // Of THIS machine. The part bench reports through here as well, and a
    // trip to it and back had the machine's weight in green for having gone
    // up by nineteen tonnes.
    const bench = this.app.mode;
    const was = this._lastBench === bench ? this._lastStats : null;
    this._lastBench = bench;
    const delta = (key, now) => {
      const before = was?.[key];
      if (before === undefined || Math.abs(now - before) < 0.05) return '';
      return now > before ? 'up' : 'down';
    };
    const cell = (k, v, cls = '') => h('div', { class: 'speccell' },
      h('span', { class: 'k' }, k), h('span', { class: `v ${cls}` }, v));
    // Three to play by, and the rest to know. Seven in one row had thirty
    // pixels each, and 20.7 and 50.8 ran together into one number.
    this.specStrip.replaceChildren(h('div', { class: 'specrow lead' },
      cell(t('質量'), stats.mass.toFixed(1), delta('mass', stats.mass)),
      cell(t('機動'), stats.thrustToMass.toFixed(1),
        delta('thrustToMass', stats.thrustToMass)
        || (stats.agility > 0.55 ? 'good' : stats.agility < 0.22 ? 'warn' : '')),
      cell(t('耐久'), String(Math.round(stats.durability * (1 + (stats.hpBonus ?? 0)))),
        delta('durability', stats.durability)),
    ), h('div', { class: 'specrow' },
      cell(t('脚'), String(stats.legs)),
      // How big the thing is. A builder of robots never said.
      cell(t('全高'), `${(this.app.editor.measure().whole.y).toFixed(1)}m`),
      // Only when there is something to say. A row reading "x1.0" on every
      // machine that has never fitted a tank is a row nobody reads.
      ...((stats.energyCapacity ?? 1) > 1
        ? [cell('EN', `x${stats.energyCapacity.toFixed(2)}`, 'good')] : []),
      // Part count, which is what decides how heavy the editor itself feels.
      cell(t('パーツ'), String(this.app.assembly.parts.size),
        this.app.assembly.parts.size > 220 ? 'warn' : ''),
      /*
       * And what it costs to DRAW, which no budget counts.
       *
       * The limits are all on the document — blocks, bones, plates, cells.
       * What the graphics card is handed is meshes, and there was nothing
       * anywhere connecting the two: the largest machine that fits every
       * limit is 258 of them, and four of those in an arena is a million
       * triangles. A builder could not see that number and so could not
       * make a decision about it.
       *
       * Warned above 200, which is where four machines start to be a lot
       * of draw calls for a fight that also has weapons and debris in it.
       */
      ...(stats.meshCount
        ? [cell(t('描画'), String(stats.meshCount), stats.meshCount > 200 ? 'warn' : '')]
        : []),
    ));
    this._lastStats = {
      mass: stats.mass, thrustToMass: stats.thrustToMass, durability: stats.durability,
    };

    this.statsEl.replaceChildren(
      // The machine's gait is not named here, and deliberately. Stamping a
      // build with "one leg" / "two legs" / "many" turns something you MADE
      // into something that belongs to a category, and the next thing you
      // do is build toward the label. The leg COUNT is below, because that
      // is a fact about the parts; what it implies, the machine shows you
      // by moving.
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('質量')),
        h('span', { class: 'v' }, stats.mass.toFixed(2))),
      h('div', { class: 'meter' }, h('i', { style: `width:${stats.weightClass * 100}%` })),

      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('機動性')),
        h('span', { class: `v ${stats.agility > 0.55 ? 'good' : stats.agility < 0.22 ? 'warn' : ''}` },
          stats.thrustToMass.toFixed(1))),
      h('div', { class: 'meter' }, h('i', { style: `width:${stats.agility * 100}%` })),

      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('ブロック')), h('span', { class: 'v' }, stats.blockCount)),
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('体積')), h('span', { class: 'v' }, stats.volume.toFixed(2))),
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('密度')), h('span', { class: 'v' }, pct(stats.density))),
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('推力')), h('span', { class: 'v' }, stats.thrust.toFixed(0))),
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('慣性')), h('span', { class: 'v' }, stats.inertia.toFixed(1))),
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('脚 / 腕')),
        h('span', { class: 'v' }, `${stats.legs} / ${stats.arms}`)),
      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('顔 / カスタム')),
        h('span', { class: 'v' }, `${stats.faces} / ${stats.customs}`)),

      h('div', { class: 'stat' }, h('span', { class: 'k' }, t('装備 / 武装')),
        h('span', { class: 'v' }, `${stats.equipCount ?? 0} / ${stats.weaponCount ?? 0}`)),
      this._budgetBars(),
      ...(stats.dashBonus
        ? [h('div', { class: 'stat' }, h('span', { class: 'k' }, t('ダッシュ')),
          h('span', { class: 'v good' }, `+${Math.round(stats.dashBonus * 100)}%`))]
        : []),
      ...(stats.noFly
        ? [h('div', { class: 'stat' }, h('span', { class: 'k' }, t('グラビティ')),
          h('span', { class: 'v warn' }, t('浮遊不可 / 耐久 +{0}%', [Math.round(stats.hpBonus * 100)])))]
        : []),
    );
  }

  /**
   * What the machine is made of, against what it is allowed to be made of.
   *
   * Three bars rather than three numbers. The question this answers is not
   * "how many blocks is that" — it is "have I got room for more", and that
   * is a question about a proportion, which a bar answers at a glance and a
   * fraction makes you do arithmetic for.
   *
   * The bar turns as it fills, so running out is something you see coming
   * rather than something you are told about when a placement is refused.
   */
  _budgetBars() {
    const used = this.app.assembly.usage();
    return h('div', { class: 'budget' },
      ...['block', 'bone', 'equip', 'voxel'].map((kind) => {
        const cap = BUDGET[kind];
        const n = used[kind];
        const frac = Math.min(1, n / cap);
        const tone = frac >= 1 ? 'full' : frac > 0.85 ? 'tight' : '';
        // Seven digits is not a reading. What the sculpting grid costs is
        // worth knowing as a proportion and nothing else — the exact cell
        // count is a number nobody can do anything with.
        const shown = kind === 'voxel'
          ? `${Math.round(frac * 100)}%`
          : `${n}/${cap}`;
        return h('div', {
          class: `budgetrow ${tone}`,
          title: kind === 'voxel'
            ? t('加工グリッド {0}M / {1}M セル', [(n / 1e6).toFixed(2), (cap / 1e6).toFixed(0)])
            : `${t(BUDGET_LABEL[kind])} ${n} / ${cap}`,
        },
        h('span', { class: 'k' }, t(BUDGET_LABEL[kind])),
        h('span', { class: 'budgetbar' },
          h('span', { class: 'budgetfill', style: `width:${(frac * 100).toFixed(1)}%` })),
        h('span', { class: 'v' }, shown));
      }),
    );
  }

  /**
   * The brush, in metres, and how much of the block is left.
   *
   * The bracket keys used to move a slider nobody was looking at, so the
   * feedback for pressing one was nothing. This is the readout they move.
   */
  syncBrush(percent, metres) {
    if (this.brushSlider?.set) this.brushSlider.set(percent);
    const ed = this.app.editor;
    if (this.brushSize) {
      // The brush, and how fine one cell of the grid is — the two lengths
      // that decide whether a cut will land where it is meant to.
      const cell = ed?.cellSize?.() ?? 0;
      this.brushSize.textContent = t('太さ {0}cm', [(metres * 100).toFixed(0)])
        + (cell ? t(' ・ 1マス {0}cm', [(cell * 100).toFixed(1)]) : '');
      // Bigger than the block is a brush that takes the whole thing out in
      // one dab, which reads as the tool being broken.
      const big = !!ed?.brushTooBig?.();
      this.brushSize.classList.toggle('warn', big);
      this.brushSize.title = big ? t('ブラシがブロックより大きくなっています') : '';
    }
    this.syncBlockLeft();
    return this;
  }

  /** How much of the block being carved is still there. */
  syncBlockLeft() {
    if (!this.blockLeft) return this;
    const left = this.app.editor?.blockSolidShare?.() ?? 1;
    this.blockLeft.textContent = t('残り {0}%', [Math.round(left * 100)]);
    this.blockLeft.classList.toggle('warn', left < 0.15);
    return this;
  }

  syncName(name) {
    if (this.app.mode === 'part') this.partNameInput.value = name;
    else this.nameInput.value = name;
  }
}
