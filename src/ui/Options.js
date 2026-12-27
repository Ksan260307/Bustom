import { h, resizable } from './dom.js';
import {
  QUALITY, QUALITY_ORDER, UI_SCALE_MIN, UI_SCALE_MAX,
} from '../core/Settings.js';
import {
  t, num, locale, setLocale, LOCALES, LOCALE_ORDER,
} from './i18n.js';

// ============================================================
//  Options.
//
//  The screen that was missing. Five of the things this game could not do
//  were not missing features at all — the mixer had a mute, the input had
//  an invert, the renderer had every knob — they were features with no
//  door on them. This is the door.
//
//  Laid out as sections rather than tabs: there are four of them and they
//  fit, and a tab you have to find is how the invert-Y setting stays lost.
//
//  Changing the language REBUILDS the interface rather than patching it.
//  Every panel here already knows how to render itself from the tables, so
//  rebuilding is both correct and less code than tracking which text nodes
//  hold which string — and it is the only way the parts of the UI built in
//  a constructor pick the new language up.
// ============================================================

/** A labelled row with a control on the right. */
function row(label, control, note = null) {
  return h('div', { class: 'optrow' },
    h('div', { class: 'optlabel' },
      h('span', {}, label),
      note ? h('small', {}, note) : null),
    h('div', { class: 'optctl' }, control));
}

/** A row of buttons where exactly one is on. */
function choice(options, current, onPick) {
  return h('div', { class: 'optchoice' },
    ...options.map((o) => h('button', {
      class: o.id === current ? 'active' : '',
      title: o.blurb ?? null,
      onClick: () => onPick(o.id),
    }, o.label)));
}

export class Options {
  /**
   * @param {object} deps
   * @param {import('../core/Settings.js').Settings} deps.settings
   * @param {() => void} [deps.onLanguage]  rebuild the interface
   */
  constructor({ settings, onLanguage = () => {} }) {
    this.settings = settings;
    this.onLanguage = onLanguage;
    this.open = false;

    this.bodyEl = h('div', { class: 'optbody' });
    this.box = h('div', { class: 'keybox optbox' },
      h('div', { class: 'keyhead' },
        h('div', { class: 'brand' }, 'OPTIONS', h('small', {}, 'BLOSTOM')),
        h('div', { class: 'spacer' }),
        h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕'),
      ),
      this.bodyEl,
      h('div', { class: 'keyfoot' },
        h('button', { onClick: () => this._reset() }, t('初期設定に戻す')),
        // One step back. "Back to defaults" throws away everything else you
        // have set as the price of taking back the one thing you did not
        // mean; this is the offer the editor has had all along and this
        // screen did not.
        (this.undoBtn = h('button', { onClick: () => this._undo() }, t('元に戻す'))),
        h('div', { class: 'spacer' }),
        h('button', { class: 'primary', onClick: () => this.close() }, t('閉じる')),
      ),
    );
    resizable(this.box, {
      key: 'options', edges: 'es', minW: 360, minH: 300, speed: 2,
    });
    this.el = h('div', { id: 'options', class: 'hidden' }, this.box);

    this._onKey = (e) => {
      if (!this.open) return;
      if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    };
    window.addEventListener('keydown', this._onKey);
  }

  // ---------------------------------------------------------- open / close

  setOpen(on) {
    this.open = !!on;
    this.el.classList.toggle('hidden', !this.open);
    if (this.open) this.render();
    return this;
  }

  show() { return this.setOpen(true); }

  close() { return this.setOpen(false); }

  toggle() { return this.setOpen(!this.open); }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    return this;
  }

  _reset() {
    this.settings.reset();
    this.render();
  }

  _undo() {
    if (!this.settings.undo()) return;
    this.render();
  }

  /** A 0..1 setting, shown as a percentage. */
  _pct(key) {
    const s = this.settings;
    const out = h('span', { class: 'optval' }, `${Math.round(s.get(key) * 100)}%`);
    const input = h('input', {
      type: 'range',
      min: 0,
      max: 1,
      step: 0.05,
      value: s.get(key),
      onInput: (e) => {
        const v = Number(e.target.value);
        out.textContent = `${Math.round(v * 100)}%`;
        s.set(key, v);
      },
    });
    return h('div', { class: 'optslider' }, input, out);
  }

  // ---------------------------------------------------------- render

  render() {
    const s = this.settings;
    this.bodyEl.replaceChildren(
      ...this._language(),
      ...this._sound(s),
      ...this._picture(s),
      ...this._controls(s),
    );
    this.bodyEl.scrollTop = 0;
    // Nothing to take back reads as a dead button rather than a missing one.
    if (this.undoBtn) this.undoBtn.disabled = !this.settings.canUndo;
    return this;
  }

  _language() {
    return [
      h('h4', { class: 'opthead' }, t('言語')),
      row(t('表示言語'), choice(
        LOCALE_ORDER.map((id) => ({ id, label: LOCALES[id].label })),
        locale(),
        (id) => {
          if (!setLocale(id)) return;
          // The whole interface is rebuilt, this panel included, so it is
          // reopened afterwards rather than re-rendered in place.
          this.onLanguage(id);
        },
      ), t('切り替えると画面を作り直します')),
    ];
  }

  _sound(s) {
    return [
      h('h4', { class: 'opthead' }, t('音')),
      row(t('全体の音量'), this._pct('volumeMaster')),
      row(t('音楽'), this._pct('volumeMusic')),
      row(t('効果音'), this._pct('volumeSfx')),
      row(t('消音'), h('label', { class: 'optswitch' },
        h('input', {
          type: 'checkbox',
          ...(s.get('muted') ? { checked: 'checked' } : {}),
          onChange: (e) => s.set('muted', e.target.checked),
        }),
        h('span', {}, t('すべての音を止める')))),
    ];
  }

  _picture(s) {
    const q = s.get('quality');
    return [
      h('h4', { class: 'opthead' }, t('画質')),
      row(t('描画の重さ'), choice(
        QUALITY_ORDER.map((id) => ({
          id, label: t(QUALITY[id].label), blurb: t(QUALITY[id].blurb),
        })),
        q,
        (id) => { s.set('quality', id); this.render(); },
      ), t(QUALITY[q].blurb)),

      row(t('解像度の自動調整'), h('label', { class: 'optswitch' },
        h('input', {
          type: 'checkbox',
          ...(s.get('adaptive') ? { checked: 'checked' } : {}),
          onChange: (e) => s.set('adaptive', e.target.checked),
        }),
        h('span', {}, t('重いときだけ粗く描いて、なめらかさを保つ')))),

      row(t('フレームレート表示'), h('label', { class: 'optswitch' },
        h('input', {
          type: 'checkbox',
          ...(s.get('showFps') ? { checked: 'checked' } : {}),
          onChange: (e) => s.set('showFps', e.target.checked),
        }),
        h('span', {}, t('画面の隅に出す')))),

      h('h4', { class: 'opthead' }, t('読みやすさ')),
      row(t('文字の大きさ'), (() => {
        const out = h('span', { class: 'optval' }, `${Math.round(s.get('uiScale') * 100)}%`);
        return h('div', { class: 'optslider' },
          h('input', {
            type: 'range',
            min: UI_SCALE_MIN,
            max: UI_SCALE_MAX,
            step: 0.05,
            value: s.get('uiScale'),
            onInput: (e) => {
              const v = Number(e.target.value);
              out.textContent = `${Math.round(v * 100)}%`;
              s.set('uiScale', v);
            },
          }), out);
      })(), t('高解像度の画面で小さすぎるときに')),

      row(t('動きを抑える'), choice([
        { id: 'auto', label: t('OSに従う') },
        { id: 'on', label: t('抑える') },
        { id: 'off', label: t('抑えない') },
      ], (() => {
        const v = s.get('reduceMotion');
        return v === null ? 'auto' : (v ? 'on' : 'off');
      })(), (id) => {
        s.set('reduceMotion', id === 'auto' ? null : id === 'on');
        this.render();
      }), t('画面の揺れ・にじみ・カメラの慣性を弱めます')),
    ];
  }

  /** A number on a slider, said the way it is asked for. */
  _num(key, min, max, step, say) {
    const s = this.settings;
    const out = h('span', { class: 'optval' }, say(s.get(key)));
    return h('div', { class: 'optslider' },
      h('input', {
        type: 'range', min, max, step, value: s.get(key),
        onInput: (e) => {
          const v = Number(e.target.value);
          out.textContent = say(v);
          s.set(key, v);
        },
      }), out);
  }

  /**
   * The buttons on the glass. Always here and not only under a finger: a
   * tablet with a keyboard on it is still a tablet when that comes off.
   */
  _glass(s) {
    return [
      h('h4', { class: 'opthead' }, t('タッチ操作')),
      row(t('視点の速さ'), this._num('touchSensitivity', 0.3, 2.5, 0.05, (v) => v.toFixed(2)),
        t('なぞった長さに対して、どれだけ向きが変わるか')),
      row(t('ボタンの大きさ'), this._num('touchSize', 0.8, 1.4, 0.05, (v) => `${Math.round(v * 100)}%`)),
      row(t('撃つとロックオン'), h('label', { class: 'optswitch' },
        h('input', {
          type: 'checkbox',
          ...(s.get('touchAutoLock') ? { checked: 'checked' } : {}),
          onChange: (e) => s.set('touchAutoLock', e.target.checked),
        }),
        h('span', {}, t('何もロックしていないとき、撃つボタンで近くの敵をロックする')))),
    ];
  }

  _controls(s) {
    return [
      ...this._glass(s),
      h('h4', { class: 'opthead' }, t('操作')),
      row(t('マウス感度'), (() => {
        const out = h('span', { class: 'optval' }, s.get('mouseSensitivity').toFixed(2));
        return h('div', { class: 'optslider' },
          h('input', {
            type: 'range',
            min: 0.2,
            max: 3,
            step: 0.05,
            value: s.get('mouseSensitivity'),
            onInput: (e) => {
              const v = Number(e.target.value);
              out.textContent = v.toFixed(2);
              s.set('mouseSensitivity', v);
            },
          }), out);
      })()),
      row(t('上下を反転'), h('label', { class: 'optswitch' },
        h('input', {
          type: 'checkbox',
          ...(s.get('invertY') ? { checked: 'checked' } : {}),
          onChange: (e) => s.set('invertY', e.target.checked),
        }),
        h('span', {}, t('マウスを上げると下を向く')))),
      row(t('横移動を反転'), h('label', { class: 'optswitch' },
        h('input', {
          type: 'checkbox',
          ...(s.get('invertStrafe') ? { checked: 'checked' } : {}),
          onChange: (e) => s.set('invertStrafe', e.target.checked),
        }),
        h('span', {}, t('左右の移動キーを入れ替える')))),
      h('div', { class: 'keynote' }, t('キーの割り当ては「キー設定」から変えられます')),

      h('h4', { class: 'opthead' }, t('起動にかかった時間')),
      /*
       * The boot breakdown, on screen.
       *
       * These marks were added to answer "where do 4.7 seconds go" and were
       * then left in the shipped build on a global — `window.__blostom.boot`
       * — which in an Electron shell with no dev tools is a place nobody
       * can look. A diagnostic that ships is part of the product whether or
       * not that was the intention, so it goes where it can be read.
       */
      ...this._boot(),
    ];
  }

  /** What each phase of the last start-up cost, slowest first. */
  _boot() {
    // Read off the global rather than imported: this module is reached
    // FROM main.js, and importing back into it to call one pure function
    // would close a cycle for no gain. main.js publishes the finished
    // breakdown at start-up; that is the thing to read.
    const phases = globalThis.__blostom?.boot;
    if (!Array.isArray(phases) || !phases.length) {
      return [h('div', { class: 'keynote' }, t('計測できませんでした'))];
    }
    const total = phases.reduce((n, x) => n + x.ms, 0);
    return [
      ...phases.slice(0, 6).map((x) => row(x.phase, h('span', { class: 'optval' },
        t('{0} ms', [num(Math.round(x.ms))])))),
      h('div', { class: 'keynote' }, t('合計 {0} ms', [num(Math.round(total))])),
    ];
  }
}
