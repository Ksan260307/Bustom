import { h, resizable } from './dom.js';
import {
  BONE_META, EQUIP_META, WEAPON_TYPES, SYSTEM_TYPES, VOX_LEVELS,
  SIZE_MIN, SIZE_MAX, BONE_GAIN_MAX,
} from '../core/constants.js';
import { SHAPE_GROUPS, SHAPES } from '../core/Shapes.js';
import { WEAPON_GROUPS } from '../core/Arms.js';
import { PLATE_GROUPS } from '../core/Plates.js';
import { PART_GROUPS, PART_LIST } from '../core/parts/index.js';
import { ACTION_GROUPS, ACTION_LABEL, keyLabel, padLabel } from '../zmf/InputManager.js';
import {
  SoloRun, SOLO_RULES, SOLO_STAGES, SOLO_WAVES,
  DIFFICULTIES, DIFFICULTY_ORDER, THEMES, KIT_FROM, powerAt,
} from '../game/SoloRun.js';
import { UPGRADES } from '../game/Upgrades.js';
import { PRESETS, SIZE_CLASSES, presetsOfSize } from '../core/Roster.js';

/** What each size class is called where a player will read it. */
const SIZE_HELP = {
  tiny: '極小', small: '小型', medium: '中型', large: '大型', huge: '超大型',
};
import { ARENAS, ARENA_ORDER } from '../game/Arenas.js';
import { ASSEMBLE_TOOLS, SCULPT_LIST } from './EditorUI.js';
import { t, num } from './i18n.js';

// ============================================================
//  Help.
//
//  Everything here is GENERATED from the tables the game actually runs on —
//  the equipment table, the shape table, the bone table, the player's own
//  key bindings. A help screen that restates them by hand is a help screen
//  that is wrong a week later, and wrong help is worse than none: it costs
//  the reader the time to try it before they find out.
//
//  So: add a plate to EQUIP_META and it appears here, with its own numbers.
// ============================================================

/** Rows of `[keys, what it does]`, rendered as a two-column table. */
function keyTable(rows) {
  return h('div', { class: 'helpkeys' },
    ...rows.flatMap(([k, v]) => [
      h('div', { class: 'hk' }, ...[].concat(k).map((s) => h('kbd', {}, s))),
      h('div', { class: 'hv' }, v),
    ]));
}

const para = (...kids) => h('p', { class: 'helpp' }, ...kids);

export class Help {
  constructor(app) {
    this.app = app;
    this.open = false;
    this.section = 'start';

    this.tabsEl = h('div', { class: 'helptabs' });
    this.bodyEl = h('div', { class: 'helpbody' });

    this.box = h('div', { class: 'keybox helpbox' },
      h('div', { class: 'keyhead' },
        h('div', { class: 'brand' }, 'HELP', h('small', {}, 'BLOSTOM')),
        h('div', { class: 'spacer' }),
        h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕'),
      ),
      this.tabsEl,
      this.bodyEl,
      h('div', { class: 'keyfoot' },
        h('span', { class: 'keynote nottouch' }, t('F1 または ？ で開閉 / Esc で閉じる')),
        h('div', { class: 'spacer' }),
        h('button', { class: 'primary', onClick: () => this.close() }, t('閉じる')),
      ),
    );
    resizable(this.box, { key: 'help', edges: 'es', minW: 380, minH: 300, speed: 2 });
    this.el = h('div', { id: 'help', class: 'hidden' }, this.box);
  }

  // ---------------------------------------------------------- open / close

  setOpen(on) {
    this.open = on;
    this.el.classList.toggle('hidden', !on);
    if (on) this.render();
    return this;
  }

  show(section = null) {
    if (section) this.section = section;
    return this.setOpen(true);
  }

  close() { return this.setOpen(false); }
  toggle() { return this.setOpen(!this.open); }

  // ---------------------------------------------------------- render

  render() {
    const pages = this.pages();
    this.tabsEl.replaceChildren(...pages.map((p) => h('button', {
      class: p.id === this.section ? 'active' : '',
      onClick: () => { this.section = p.id; this.render(); },
    }, t(p.label))));

    const page = pages.find((p) => p.id === this.section) ?? pages[0];
    this.bodyEl.replaceChildren(...page.body());
    this.bodyEl.scrollTop = 0;
    return this;
  }

  pages() {
    return [
      { id: 'start', label: t('はじめに'), body: () => this._start() },
      { id: 'editor', label: t('ガレージ'), body: () => this._editor() },
      { id: 'shapes', label: t('形'), body: () => this._shapes() },
      { id: 'bones', label: t('ボーン'), body: () => this._bones() },
      { id: 'equip', label: t('装備'), body: () => this._equip() },
      { id: 'field', label: t('操作'), body: () => this._field() },
      { id: 'solo', label: t('ソロプレイ'), body: () => this._solo() },
      { id: 'credits', label: t('クレジット'), body: () => this._credits() },
    ];
  }

  // ---------------------------------------------------------- pages

  /**
   * Who made the pictures.
   *
   * Most of what this game ships is CC0, which asks for nothing. The Milky
   * Way is not: it is CC BY 4.0, and that licence wants the credit shown to
   * the people looking at it rather than filed in a text file they will
   * never open. So it lives here, on a page anyone can reach.
   *
   * If this page goes, the sky has to go with it.
   */
  _credits() {
    const row = (what, who, link) => [
      h('span', { class: 'hk' }, what),
      h('span', { class: 'hv' }, who, link ? h('em', { class: 'dim' }, ` — ${link}`) : null),
    ];
    return [
      h('h4', {}, t('同梱している素材')),
      para(t('ゲーム内の写真・音・書体は、外部の公開素材を加工して使っています。')),
      h('div', { class: 'helpkeys' },
        ...row(t('天の川'), 'ESO / S. Brunier', 'CC BY 4.0'),
        ...row(t('地球'), 'NASA Earth Observatory (Blue Marble)', t('パブリックドメイン')),
        ...row(t('月面'), 'NASA/GSFC Scientific Visualization Studio', t('パブリックドメイン')),
        ...row(t('空'), 'Greg Zaal, Jarod Guest / Poly Haven', 'CC0'),
        ...row(t('地面・壁'), 'ambientCG', 'CC0'),
        ...row(t('エフェクト'), 'Kenney', 'CC0'),
        ...row(t('音楽'), 'Alexander Ehlers, MintoDog, yd / OpenGameArt', 'CC0'),
        ...row(t('効果音'), 'rubberduck, bart, Kenney, artisticdude, Almitory, qubodup / OpenGameArt', 'CC0'),
        ...row(t('書体'), 'Inter, JetBrains Mono, Zen Kaku Gothic New', 'SIL OFL 1.1'),
      ),
      para(t('加工の内容と全リンクは、配布物に同梱の LICENSES.md にあります。')),
    ];
  }

  _start() {
    return [
      h('h4', {}, t('ブロックでロボを組んで、戦わせる')),
      keyTable([
        [t('ソロプレイ'), t('ウェーブで来る敵を倒し続ける')],
        [t('ガレージ'), t('機体を組んで、装備を貼る')],
        [t('テストフィールド'), t('ルール無しの練習場')],
        [t('パーツ'), t('部品だけを作って、パーツ庫に入れる')],
      ]),
      h('h4', {}, t('最初の一歩')),
      h('ol', { class: 'helplist' },
        h('li', {}, t('「プリセット」から機体を選ぶ')),
        h('li', {}, t('ブロックとボーンを足す')),
        h('li', {}, t('武器とブーストを貼る')),
        h('li', {}, t('「TEST FIELD」で動かす')),
      ),
      h('h4', {}, t('覚えておくと楽なこと')),
      keyTable([
        [['Ctrl', 'Z'], t('元に戻す')],
        [['Ctrl', 'S'], t('保存')],
        ['Esc', t('ツールや選択を解除')],
        ['⧉', t('QRコードで機体を渡す・受け取る')],
        [t('窓の縁'), t('ドラッグで大きさを変える。ダブルクリックで戻る')],
      ]),
    ];
  }

  _editor() {
    return [
      h('h4', {}, t('マウス')),
      keyTable([
        [t('左ドラッグ'), t('視点を回す')],
        [t('右ドラッグ'), t('平行移動')],
        [t('ホイール'), t('ズーム')],
        [t('クリック'), t('パーツを置く / 選ぶ')],
        [t('同じ所を再クリック'), t('奥のパーツを選ぶ')],
        [['Ctrl', t('クリック')], t('複数選択')],
      ]),

      h('h4', {}, t('ツール')),
      keyTable([...ASSEMBLE_TOOLS, ...SCULPT_LIST]
        .filter((spec) => spec.tool)
        .map((spec) => [spec.key === '—' ? [] : spec.key, t(spec.label)])),

      h('h4', {}, t('キーボード')),
      keyTable([
        [t('矢印'), t('少し動かす')],
        [['Shift', '↑↓'], t('上下に動かす')],
        [['Alt', t('矢印')], t('さらに細かく')],
        ['T / R', t('移動 / 回転')],
        ['J', t('連結')],
        [['Shift', 'J'], t('連結を解除')],
        ['Del', t('削除')],
        [['Ctrl', 'C/X/V'], t('コピー / 切り取り / 貼り付け')],
        [['Ctrl', 'D'], t('複製')],
        [['Ctrl', 'A'], t('全選択')],
        ['[ ]', t('加工ブラシの大きさ')],
        ['.', t('選んだパーツに寄る')],
        ['Home', t('機体全体を映す')],
      ]),

      h('h4', {}, t('パーツを置く')),
      keyTable([
        [t('面をクリック'), t('その面に付ける')],
        [t('何もない所をクリック'), t('浮かせて置く')],
        [['Shift', t('ホイール')], t('浮かせる高さ')],
        ['R', t('90° 回す')],
        [t('ドラッグ'), t('続けて置く')],
        [t('面からの隙間'), t('空けると、装甲を重ねられる')],
        [['Alt', t('クリック')], t('形・寸法・色を写し取る')],
        [t('右クリック'), t('削除')],
      ]),

      h('h4', {}, t('カスタムパーツ {0}種', [PART_LIST.length])),
      para(t('「パーツ配置」から選んで置きます。置いたあとは普通のブロックと同じです。')),
      h('div', { class: 'helpchips' }, ...PART_GROUPS.map((g) => h('span', { class: 'chip' }, `${t(g.label)} ${g.list.length}`))),

      h('h4', {}, t('まとめて動かす・そろえる')),
      keyTable([
        [t('連結'), t('最後に選んだパーツと、一緒に動くようになる')],
        [t('そろえる'), t('最後に選んだパーツが基準。同じパーツに付いているもの同士だけ')],
      ]),

      h('h4', {}, t('寸法と加工')),
      keyTable([
        [t('寸法'), t('{0}〜{1}', [SIZE_MIN, SIZE_MAX])],
        [t('細かさ'), VOX_LEVELS.map((n) => `1/${n}`).join(t('・'))],
        [t('盛る'), t('ブロックの外側をクリックすると、その向きへ伸びる')],
        [t('形を変える'), t('彫った跡は消える')],
        [t('角度'), t('X → Y → Z の順')],
      ]),
    ];
  }

  _shapes() {
    return [
      h('h4', {}, t('ブロックの形は {0} 種類', [SHAPE_GROUPS.reduce((n, g) => n + g.ids.length, 0)])),
      para(t('「形」で選びます。置いたあとでも変えられます。')),
      ...SHAPE_GROUPS.flatMap((g) => [
        h('h5', {}, t(g.group)),
        h('div', { class: 'helpchips' },
          ...g.ids.map((id) => h('span', { class: 'chip' }, t(SHAPES[id].label)))),
      ]),
      h('h4', {}, t('知っておくと便利')),
      keyTable([
        [t('寸法で伸びる'), t('球は楕円に、円柱は板になる')],
        [t('彫れる'), t('どの形でも、削る・盛る・塗るができる')],
        [t('軽くなる'), t('球の重さは、同じ箱の約半分')],
      ]),
    ];
  }

  _bones() {
    return [
      h('h4', {}, t('ボーンの種類')),
      keyTable(Object.entries(BONE_META).map(([, m]) => [t(m.label), t(m.blurb) ?? ''])),

      h('h4', {}, t('歩き方')),
      keyTable([
        [t('脚の本数'), t('本数で歩き方が変わる')],
        [t('動物型 / 虫型'), t('コアの「特性」で選ぶ（脚3本以上）')],
        [t('動きの型'), t('コアで機体全体、腕や脚でその1本を変える')],
      ]),

      h('h4', {}, t('関節の作り方')),
      keyTable([
        [t('肩'), t('腕の付け根のアームボーン')],
        [t('肘'), t('その先のアームボーン')],
        [t('股関節'), t('脚の付け根のレッグボーン')],
        [t('膝'), t('その先のレッグボーン')],
        [t('腰'), t('上半身を載せたカスタムボーン')],
        [t('背骨'), t('前脚と後ろ脚の間のカスタムボーン')],
      ]),

      h('h4', {}, t('細かく変える')),
      keyTable([
        [t('効き'), t('動きの大きさ。0で固定、1で標準、{0}で大振り', [BONE_GAIN_MAX])],
        [t('ずらし'), t('動くタイミング。先端ほど遅らせるとしなる')],
        [t('青い弧'), t('可動範囲')],
        [t('緑の線'), t('動く側')],
      ]),

      h('h4', {}, t('カスタムボーンの波形')),
      keyTable([
        [t('回転'), t('回り続ける')],
        [t('可動域で止める'), t('範囲の中で往復する')],
        [t('位相ずらし'), t('動きをずらして、波打たせる')],
        [t('重ねる動き'), t('小さく速い揺れを足す')],
        [t('中心角も動かす'), t('基準の角度も動かす')],
      ]),

      h('h4', {}, t('何で動かすか')),
      keyTable([
        [t('歩調 / 速さ'), t('足の運び、速度')],
        [t('ブースト / 噴射'), t('出力の強さ')],
        [t('着地 / 反動 / 被弾'), t('その瞬間だけ')],
        [t('耐久 / EN'), t('減るほど大きく')],
        [t('武器切替'), t('持ち替えた瞬間だけ')],
        [t('空中'), t('床から離れている間だけ')],
        [t('転がり'), t('進んだ分だけ回る')],
      ]),

      h('h4', {}, t('関節の当たり')),
      keyTable([
        [t('前へ / 後ろへ'), t('曲がる角度を別々に決める')],
        [t('1軸だけ動く'), t('横にぶれない')],
        [t('止まる / 跳ね返る / 回り込む'), t('端まで来たときの動き')],
        [t('なじみ / ゆれ戻り'), t('速さと、行き過ぎて戻る量')],
        [t('連動'), t('別のボーンに合わせて動く')],
        [t('被弾'), t('撃たれた関節は、動きが鈍る')],
      ]),

      h('h4', {}, t('動作テスト')),
      para(t('カスタムボーンかウェポンボーンを選ぶと、ガレージで動かして試せます。')),
    ];
  }

  _equip() {
    const row = (kind) => {
      const m = EQUIP_META[kind];
      const bits = [];
      if (m.ammo) bits.push(t('装弾{0} / リロード{1}秒', [m.ammo, m.reload]));
      if (m.combo) bits.push(t('4連撃の合計{0}', [m.combo]));
      // Said of the few it is true of: one to a machine is what most of them are.
      if (m.category === 'system' && !m.unique) bits.push(t('何枚でも'));
      return [
        h('span', { class: 'chip', style: `border-color:${cssHex(m.accent)}` }, t(m.label)),
        h('span', {}, t(m.blurb), bits.length ? h('em', { class: 'dim' }, ` (${bits.join(' / ')})`) : null),
      ];
    };
    // Shut, each kind of them: a hundred and fifty in one table is a page
    // that nobody gets to the end of.
    const drawers = (groups, types) => groups.map((g) => {
      const list = types.filter((kind) => EQUIP_META[kind].group === g.id);
      return h('details', { class: 'helpdrawer' },
        h('summary', {}, h('b', {}, t(g.label)), h('span', { class: 'dim' }, t(g.note)), h('i', {}, String(list.length))),
        h('div', { class: 'helpkeys' }, ...list.flatMap((kind) => {
          const [a, b] = row(kind);
          return [h('div', { class: 'hk' }, a), h('div', { class: 'hv' }, b)];
        })));
    });
    return [
      h('h4', {}, t('武器（丸いプレート）')),
      para(t('何種類か積んで、切り替えて使います。')),
      ...drawers(WEAPON_GROUPS, WEAPON_TYPES),

      h('h4', {}, t('システム（四角いプレート）')),
      para(t('同じプレートは1枚まで。「何枚でも」とあるものは別です。')),
      ...drawers(PLATE_GROUPS, SYSTEM_TYPES),

      h('h4', {}, t('貼る場所が効きます')),
      keyTable([
        [t('ブースト'), t('炎が出る場所。進むのはスティックの向き')],
        [t('ローリング'), t('貼った面の向きを軸に回る')],
        [t('サークル'), t('円線に触れているパーツが回る。円線はガレージだけの表示')],
        [t('ブレード'), t('貼ったブロックが刃になる。敵を倒すと弾が全部戻る')],
      ]),
      para(t('グラビティとフロートは、同時に付けられません。')),
    ];
  }

  _field() {
    // Straight from the player's OWN bindings, so rebinding a key rewrites
    // the help rather than making it lie.
    const input = this.app.input;
    return [
      h('h4', {}, t('画面をさわって操作する')),
      keyTable([
        [t('左側をなぞる'), t('移動')],
        [t('右側をなぞる'), t('向きを変える。2本指でカメラ')],
        [t('撃つ'), t('押したまま、なぞって狙える。長押しして上下にスワイプで武器切替')],
        [t('ダッシュ'), t('スティックの向きへ。上昇・下降の方へスワイプで上下に。押し続けるとブースト')],
        [t('上昇 / 下降'), t('跳ぶ・飛ぶ、降りる。2回押すとダッシュ')],
        [t('ロック'), t('押すたびに次の敵。長押しで外す')],
        [t('武器'), t('次の武器に替える')],
        ['A / B / C', t('速さの段階。計器の左の文字で切り替える')],
      ]),
      h('h4', {}, t('操作')),
      // Keys and pad buttons on the same row.
      //
      // The pad map was a constant with no screen anywhere: the only way to
      // find out what a button did was to press it and watch. This table is
      // generated from the bindings, so it was already showing every key —
      // it simply had no column for the other half of the controls.
      ...ACTION_GROUPS.flatMap((g) => [
        h('h5', {}, t(g.label)),
        keyTable(g.actions.map((a) => [
          [...input.keysFor(a).slice(0, 2).map(keyLabel), padLabel(input.pad, a)]
            .filter((x) => x && x !== '—'),
          t(ACTION_LABEL[a] ?? a),
        ])),
      ]),
      para(t('割り当ては ⌨ から変えられます。')),
      h('h4', {}, t('覚えておくこと')),
      keyTable([
        [t('ダッシュ'), t('移動・上昇・下降を2回続けて押すか、{0}', [input.primary('dash')])],
        [t('ダッシュ不可'), t('とても重い機体。ガレージに出る')],
        [t('ズーム'), t('{0}＋ホイール', [input.primary('camera')])],
        [t('ブースト'), t('{0}プレートが要る', [t(EQUIP_META.boost.label)])],
        ['Esc', t('一時停止')],
      ]),
      // Generated from the arenas themselves, so adding a place adds a row
      // here rather than leaving this list quietly out of date.
      h('h4', {}, t('戦う場所')),
      /*
       * This paragraph used to end "gravity is different in each place
       * too", which was prose — and prose in a help screen generated from
       * tables is prose that goes out of date without anybody noticing. It
       * had: five of the seven arenas ran at exactly 22, so the sentence
       * was true of two places out of seven.
       *
       * They differ now, all seven of them. So the sentence is gone and the
       * NUMBER is in the table instead, which cannot be wrong about itself.
       */
      para(t('テストフィールドでは、場所を選べます。敵に撃たせないこともできます。')),
      keyTable(ARENA_ORDER.map((id) => [
        t(ARENAS[id].label),
        `${t(ARENAS[id].blurb)}（${t('重力')} ${num(ARENAS[id].gravity)}）`,
      ])),
    ];
  }

  /**
   * The rules of a run. Numbers that the game actually runs on are pulled
   * from the run itself rather than typed in here, for the same reason the
   * rest of this file is generated: help that repeats a number by hand is
   * help that is wrong the next time the number changes.
   */
  _solo() {
    const waves = [1, 3, 5, 8].map((n) => {
      const specs = SoloRun.waveSpecs(n);
      const names = [...new Set(specs.map((x) => t(x.label)))].join(' / ');
      return [`WAVE ${n}`, t('{0}機（{1}）{2}', [specs.length, names, specs[0].ace ? t(' ＋ 強化個体') : ''])];
    });
    return [
      h('h4', {}, t('難易度')),
      para(t('敵の強さは ×n.n で出ます。ウェーブとともに上がります。')),
      // Read off the table, every column of it. This paragraph used to say
      // "the difference is mostly how fast it climbs", which was true and
      // thin — five settings that changed six numbers and nothing else.
      // Now that they change the shape of a wave, the shape is shown.
      keyTable(DIFFICULTY_ORDER.map((id) => {
        const d = DIFFICULTIES[id];
        return [t(d.label), t('残機{0} ・ W1で ×{1}', [d.lives, powerAt(id, 1).toFixed(1)])
          + t(' → W{0}で ×{1}', [SOLO_WAVES, powerAt(id, SOLO_WAVES).toFixed(1)])
          + t(' ・ 同時{0}機', [d.atOnce])
          + t(' ・ {0}ウェーブごとに強化個体', [d.aceEvery])
          + t(' ・ スコア{0}倍', [d.score])];
      })),

      h('h4', {}, t('緑の結晶')),
      para(t('EASY と NORMAL で、倒した敵から出ます。近づくと耐久が戻ります。')),

      h('h4', {}, t('ステージを順に上がる')),
      para(t('残機とスコアは持ち越しです。')),
      keyTable(SOLO_STAGES.map((st, i) => [
        `STAGE ${i + 1}`, t('{0}（{1}ウェーブ）', [t(ARENAS[st.arena].label), st.waves]),
      ])),
      h('h4', {}, t('ウェーブの中身')),
      para(t('進むほど、数が増えて大きくなります。')),
      keyTable(waves),
      keyTable(SIZE_CLASSES.map((size) => [
        t(SIZE_HELP[size]),
        presetsOfSize(size).map((id) => t(PRESETS[id].label)).join(' / '),
      ])),
      para(t('途中から、名前の付いたウェーブが混ざります。')),
      keyTable(THEMES.map((th) => [th.label, t(th.blurb)])),
      h('h4', {}, t('敵の装備')),
      keyTable([
        [t('違う装備の敵'), t('{0}ウェーブ目から混ざる。光や煙が目印', [KIT_FROM])],
        [t('武器の名前'), t('ロックオンすると、円の右に出る')],
      ]),
      h('h4', {}, t('強化を選ぶ')),
      keyTable([
        [t('ウェーブの合間'), t('修理・弾・残機から1つ')],
        [t('ステージ突破'), t('強化を1つ。ランの終わりまで残る')],
      ]),
      keyTable(UPGRADES.map((u) => [u.label, `${t(u.blurb)}（${t('{0}回まで', [u.most])}）`])),
      h('h4', {}, t('残機とスコア')),
      keyTable([
        [t('残機'), t('{0}機。0で終了', [SOLO_RULES.lives])],
        [t('スコア'), t('撃破とウェーブ突破で入る。後半ほど高い')],
        [t('連続撃破'), t('{0}秒以内に続けると、点が最大{1}倍', [SOLO_RULES.chainWithin, SOLO_RULES.chainMost])],
        [t('強化個体'), t('{0}ウェーブごとに1機。点は{1}倍', [SOLO_RULES.aceEvery, SOLO_RULES.aceScore])],
        [t('全ステージ突破'), t('ALL CLEAR。{0} 点', [SOLO_RULES.clearBonus.toLocaleString('en-US')])],
      ]),
      h('h4', {}, t('持ち込む機体')),
      para(t('ガレージで組んだ機体で出ます。武器が無いと、素の機関砲だけになります。')),
    ];
  }
}

const cssHex = (n) => `#${n.toString(16).padStart(6, '0')}`;
