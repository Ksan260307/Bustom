import { h } from './dom.js';
import { Assembly, computeStats } from '../core/Assembly.js';
import { PRESETS, SIZE_CLASSES } from '../core/Roster.js';
import { machinePortrait } from './PartSketch.js';
import {
  DIFFICULTIES, DIFFICULTY_ORDER, SOLO_STAGES, SOLO_WAVES, powerAt,
} from '../game/SoloRun.js';
import { ARENAS } from '../game/Arenas.js';
import { EQUIP_META } from '../core/constants.js';
import { t, num } from './i18n.js';
import { plainWord } from './Browse.js';
import { SIZE_LABEL, machinesLike } from './Shelf.js';

// ============================================================
//  The last screen before a run.
//
//  A run used to start the instant the menu was pressed, which is the wrong
//  moment for two reasons. The obvious one is that the machine you are
//  about to fight twenty waves with might have no weapons on it, and you
//  find that out in wave one. The quieter one is that the difficulty was a
//  setting you changed on a menu row and then immediately stopped seeing —
//  so the thing that decides the whole run was chosen with the least
//  attention of anything on screen.
//
//  This is the check before the door: what you are taking, where it goes,
//  and how hard you asked for it to be. All three on one screen, and no
//  step between here and the fight.
// ============================================================

/** A row of the machine's own numbers. */
function stat(label, value, tone = '') {
  return h('div', { class: `sortiestat ${tone}` },
    h('span', { class: 'k' }, label),
    h('span', { class: 'v' }, value));
}

export class SortieScreen {
  /** @param {import('../main.js').App} app */
  constructor(app) {
    this.app = app;
    this.open = false;
    /** Which difficulty row is highlighted. */
    this.index = 0;

    /**
     * Which machine goes out, as a document rather than as a reference.
     *
     * Null means the one on the bench. Anything else is a copy taken when
     * it was chosen, so picking a saved machine here does not disturb what
     * is being worked on in the editor — a run should never be a reason to
     * lose the thing you were building.
     */
    this.picked = null;
    this.pickedFrom = 'bench';

    this.portraitEl = h('div', { class: 'sortieportrait' });
    this.machineEl = h('div', { class: 'sortiecol' });
    this.pickerEl = h('div', { class: 'sortiepicker' });
    /**
     * Which of the hundred are in the list. A size at a time: all of them at
     * once is fifteen rows of tiles in a window that shows two, and a second
     * and a half of putting machines together before the screen comes up.
     */
    this.size = 'medium';
    this.sizesEl = h('div', { class: 'sortiesizes' });
    this.search = h('input', {
      type: 'search', class: 'catsearch', placeholder: t('名前や特徴で探す'), 'aria-label': t('名前や特徴で探す'),
      onInput: () => this._list(),
    });
    this.statsEl = h('div', { class: 'sortiestats' });
    this.warnEl = h('div', { class: 'sortiewarn hidden' });
    this.diffEl = h('div', { class: 'sortiediffs' });
    this.stagesEl = h('div', { class: 'sortiestages' });
    /**
     * What each machine weighs and how tough it is, worked out once.
     *
     * See `compare` in `render`. A machine's statistics do not change while
     * it is sitting in a list being looked at.
     * @type {Map<string, object|null>}
     */
    this._stats = new Map();
    /** The preset documents, built once each. @type {Map<string, object>} */
    this._presetDocs = new Map();

    this.el = h('div', { id: 'sortie', class: 'hidden' },
      h('div', { class: 'sortiebox' },
        h('div', { class: 'sortiehead' },
          h('h2', {}, 'SORTIE'),
          h('span', { class: 'sortiesub nottouch' }, t('ENTER 出撃 ・ ESC 戻る')),
        ),
        h('div', { class: 'sortiebody' },
          h('div', { class: 'sortiecol' },
            h('h3', {}, 'MACHINE'),
            h('div', { class: 'sortiemachine' },
              this.portraitEl,
              h('div', { class: 'sortiemeta' }, this.machineEl, this.statsEl),
            ),
            this.warnEl,
            h('h3', {}, 'SELECT'),
            h('div', { class: 'sortiefind' }, this.sizesEl, this.search),
            this.pickerEl,
          ),
          h('div', { class: 'sortiecol' },
            h('h3', {}, 'DIFFICULTY'),
            this.diffEl,
            h('h3', {}, 'ROUTE'),
            this.stagesEl,
          ),
        ),
        h('div', { class: 'sortiefoot' },
          h('button', { class: 'ghost', onClick: () => this.back() }, t('← 戻る')),
          h('button', { class: 'ghost', onClick: () => this.toEditor() }, t('ガレージで組み直す')),
          h('div', { class: 'spacer' }),
          h('button', { class: 'primary', onClick: () => this.launch() }, t('出撃 ▶')),
        ),
      ),
    );

    this._onKey = (e) => this._key(e);
    window.addEventListener('keydown', this._onKey);
  }

  show() {
    this.index = Math.max(0, DIFFICULTY_ORDER.indexOf(this.app.difficulty));
    // Back to the bench each time it opens: the machine you just finished
    // is the one you almost always want, and a stale choice from last time
    // is a machine you did not pick going out under your name.
    this.picked = null;
    this.pickedFrom = 'bench';
    this.search.value = '';
    this.render();
    this.el.classList.remove('hidden');
    this.open = true;
    return this;
  }

  close() {
    this.el.classList.add('hidden');
    this.open = false;
    return this;
  }

  back() {
    this.close();
    this.app.goTitle();
    return this;
  }

  toEditor() {
    this.close();
    this.app.setMode('edit');
    return this;
  }

  launch() {
    this.close();
    this.app.beginSolo(this.picked);
    return this;
  }

  /**
   * Take a machine for the run.
   *
   * Copied, not referenced. The bench keeps whatever is on it.
   *
   * @param {object|null} json null puts the bench machine back
   * @param {string} from where it came from, for the label
   */
  pick(json, from) {
    this.picked = json ? JSON.parse(JSON.stringify(json)) : null;
    this.pickedFrom = from;
    this.render();
    return this;
  }

  /** A sketch at once, and the photograph over it when that is ready. */
  _portrait(json, px) {
    const canvas = machinePortrait(json, px);
    this.app.studio?.request(json, canvas);
    return canvas;
  }

  /** The machine that would go out right now. */
  get machine() {
    return this.picked ? Assembly.fromJSON(this.picked) : this.app.mainAssembly;
  }

  move(delta) {
    const n = DIFFICULTY_ORDER.length;
    this.index = ((this.index + delta) % n + n) % n;
    this.app.setDifficulty(DIFFICULTY_ORDER[this.index]);
    this.render();
    return this;
  }

  _key(e) {
    if (!this.open) return;
    const take = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    // Somebody typing a name with an S in it is not asking for HARD.
    if (e.target === this.search) {
      if (e.code !== 'Escape' && (e.code !== 'Enter' || e.isComposing)) return;
      take();
      if (e.code === 'Escape' && this.search.value) { this.search.value = ''; this._list(); } else this.search.blur();
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') { take(); this.move(-1); }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { take(); this.move(1); }
    else if (e.code === 'Enter' || e.code === 'Space') { take(); this.launch(); }
    else if (e.code === 'Escape') { take(); this.back(); }
  }

  render() {
    const asm = this.machine;
    const s = computeStats(asm);
    const doc = this.picked ?? asm.toJSON();

    this.portraitEl.replaceChildren(this._portrait(doc, 116));

    // Where it came from. A run fought with the wrong machine is a run
    // wasted, and "the one on the bench" and "the one I saved as ACE" are
    // easy to confuse when neither is named on screen.
    const SOURCE = { bench: t('編集中'), slot: t('保存'), preset: t('プリセット') };

    this.machineEl.replaceChildren(
      h('div', { class: 'sortiesource' }, SOURCE[this.pickedFrom] ?? ''),
      h('div', { class: 'sortiename' }, asm.name),
      h('div', { class: 'sortiekit' },
        ...(s.weapons.length
          ? s.weapons.map((w) => h('span', { class: 'chip' },
            t(EQUIP_META[w.equipType]?.label ?? w.equipType)))
          : [h('span', { class: 'chip warn' }, t('武器なし'))]),
      ),
    );

    // The four numbers that decide how it plays, and nothing else: this is
    // a check before the door, not the spec panel.
    this.statsEl.replaceChildren(
      stat('HULL', String(Math.round(s.durability * (1 + (s.hpBonus ?? 0))))),
      stat('MASS', s.mass.toFixed(1)),
      stat('MOBILITY', s.thrustToMass.toFixed(1),
        s.agility > 0.55 ? 'good' : s.agility < 0.22 ? 'warn' : ''),
      stat('WEAPONS', String(s.weapons.length), s.weapons.length ? '' : 'warn'),
    );

    // Said here rather than found out in wave one. Only what is so: this went
    // on to say that a machine with no legs could hardly move, of tanks that
    // cover the ground as fast as anything, and that one without a boost
    // could not dash, which it can.
    const problems = [];
    if (!s.weapons.length) problems.push(t('武器がありません。素の機関砲だけになります。'));
    if (!s.dashBonus) problems.push(t('ブーストプレートがありません。'));
    this.warnEl.replaceChildren(...problems.map((msg) => h('div', {}, msg)));
    this.warnEl.classList.toggle('hidden', !problems.length);

    this.diffEl.replaceChildren(...DIFFICULTY_ORDER.map((id, i) => {
      const d = DIFFICULTIES[id];
      return h('button', {
        class: `sortiediff${i === this.index ? ' active' : ''}`,
        onClick: () => { this.index = i; this.app.setDifficulty(id); this.render(); },
      },
        h('span', { class: 'dl' }, t(d.label)),
        h('span', { class: 'dn' }, t(d.blurb)),
        // The curve, in the only two places that matter: where it starts and
        // where it ends. A setting you cannot see the effect of is a setting
        // you argue with rather than answer.
        h('span', { class: 'dv' },
          `×${powerAt(id, 1).toFixed(1)} → ×${powerAt(id, SOLO_WAVES).toFixed(1)}`,
          h('br'), ' ', t('残機 {0} ・ スコア {1}倍', [d.lives, d.score])),
      );
    }));

    this._list();

    // The road THIS run will walk, drawn when this screen opened. It used
    // to be the module's fixed ladder, which was also the only ladder there
    // was; now that the order is drawn, showing anything but the actual
    // draw would be showing a route nobody is going to take.
    const road = this.app.soloRoad ?? SOLO_STAGES;
    this.stagesEl.replaceChildren(...road.map((st, i) => h('div', { class: 'sortiestage' },
      h('span', { class: 'sn' }, String(i + 1).padStart(2, '0')),
      h('span', { class: 'sl' }, t(ARENAS[st.arena].label)),
      h('span', { class: 'sw' }, `${st.waves}W`))));
    return this;
  }

  /** What there is to choose from, or what there is of it that was asked for. */
  _list() {
    // Everything that could go out: what is on the bench, what has been
    // saved, and everything the game ships.
    const slots = this.app.slots();
    const typed = this.search.value.trim();
    const like = machinesLike(typed);
    this.sizesEl.replaceChildren(...SIZE_CLASSES.map((id) => h('button', {
      class: !typed && id === this.size ? 'active' : '',
      onClick: () => { this.size = id; this.search.value = ''; this._list(); this.pickerEl.scrollTop = 0; },
    }, t(SIZE_LABEL[id]))));
    /*
     * ---- and what each of them IS
     *
     * The spec panel showed one machine: whichever was open on the bench.
     * Eight saved slots and every preset, and the only way to find out
     * which was heavy and which was quick was to open them one at a time
     * and remember. That is the exact question this screen exists to
     * answer, and it was showing a picture and a size class.
     *
     * Three numbers, because three is what fits and because these are the
     * three the choice actually turns on: how much it can take, how much
     * of a hurry it is in, and whether it walks. The size class it used to
     * show is already in the picture.
     */
    /*
     * ---- and what it cost, which I did not measure the first time
     *
     * This screen redraws on every machine picked and every difficulty
     * changed. With twenty-three of them, each redraw was:
     *
     *     23 presets, build()                    670 ms
     *     fromJSON + computeStats, per row       241 ms
     *     a portrait per row                     (on top of that)
     *                                          ─────────
     *     about 0.9 s per click
     *
     * The 241 ms is mine: I answered "no way to compare machines" by
     * parsing every document and recomputing its statistics on every row
     * of every redraw. A preset's statistics cannot change while the game
     * is running, and a saved slot's cannot change while it sits in a
     * slot, so this is answered once per document and kept.
     *
     * Keyed on the document itself. Two rows showing the same machine are
     * the same answer, and a slot that gets overwritten is a different
     * document and misses.
     */
    const compare = (json) => {
      if (!json) return null;
      const key = json.name + '|' + (json.parts?.length ?? 0) + '|' + (json.voxRes ?? 0);
      const held = this._stats.get(key);
      if (held !== undefined) return held;
      let out = null;
      try {
        const st = computeStats(Assembly.fromJSON(json));
        out = {
          hp: Math.round(st.durability),
          tw: st.thrust / st.mass,
          legs: st.legs,
          mass: st.mass,
        };
      } catch {
        // A slot written by an older build might not open, and one carrying
        // more than the budget allows is refused now. It is still a row on
        // this screen; it just has nothing to say about itself.
        out = null;
      }
      this._stats.set(key, out);
      return out;
    };

    const entry = (label, sub, json, from, on) => {
      const c = compare(json);
      return h('button', {
        class: `sortiepick${on ? ' active' : ''}`,
        title: c
          ? t('{0} — 耐久 {1} / 推力比 {2} / 脚 {3}',
            [label, num(c.hp), c.tw.toFixed(1), c.legs || t('なし')])
          : label,
        onClick: () => this.pick(json, from),
      },
        this._portrait(json, 52),
        h('span', { class: 'pl' }, label),
        // One size at a time is what the list is, unless a word was typed.
        sub ? h('span', { class: 'ps' }, sub) : null,
        c ? h('span', { class: 'pstats' },
          h('b', {}, num(c.hp)),
          h('i', {}, c.tw.toFixed(1)),
          h('u', {}, c.legs ? t('{0}脚', [c.legs]) : t('浮')),
        ) : null,
      );
    };

    // The heading for the three columns, so the numbers are numbers of
    // something rather than three numbers.
    this.pickerEl.replaceChildren(
      h('div', { class: 'sortiestatshead' },
        h('span', { class: 'pl' }, t('機体')),
        h('span', { class: 'pstats' },
          h('b', {}, t('耐久')), h('i', {}, t('推力比')), h('u', {}, t('脚'))),
      ),
      entry(this.app.mainAssembly.name, t('編集中'), this.app.mainAssembly.toJSON(), 'bench',
        this.pickedFrom === 'bench'),
      ...slots.filter((sl) => plainWord(sl.name).includes(plainWord(typed))).map((sl) => entry(sl.name, t('保存'), sl.json, 'slot',
        this.pickedFrom === 'slot' && this.picked?.name === sl.json.name)),
      ...like.filter((p) => typed || p.size === this.size).map((p) => {
        // Built once, and only if it is looked at: this screen redraws on
        // every click.
        if (!this._presetDocs.has(p.id)) this._presetDocs.set(p.id, PRESETS[p.id].build().toJSON());
        const json = this._presetDocs.get(p.id);
        return entry(t(p.label), typed ? t(SIZE_LABEL[p.size]) : null, json, 'preset',
          this.pickedFrom === 'preset' && this.picked?.name === json.name);
      }),
    );
    return this;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    return this;
  }
}
