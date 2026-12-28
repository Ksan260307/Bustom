import { h, resizable } from './dom.js';
import {
  ACTION_GROUPS, ACTION_LABEL, TOOL_ACTIONS, WHEEL_ACTIONS, keyLabel, padLabel,
} from '../zmf/InputManager.js';
import { t } from './i18n.js';

// ============================================================
//  Key config : rebind anything, one key to one job.
//
//  The panel talks only to InputManager, which is the single place that
//  knows what a key means. Assigning a key that is already spoken for
//  takes it away from its old owner and says so — silently ending up with
//  one key doing two things is how a control scheme rots.
// ============================================================

/** Keys the browser or the app itself needs; never let them be captured. */
const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12']);

export class KeyConfig {
  /**
   * @param {import('../zmf/InputManager.js').InputManager} input
   * @param {{ onChange?: () => void }} [opts]
   */
  constructor(input, { onChange = () => {} } = {}) {
    this.input = input;
    this.onChange = onChange;
    /** The row waiting for a key, or null. */
    this.listening = null;
    this.open = false;

    this.rowsEl = h('div', { class: 'keyrows' });
    this.noteEl = h('div', { class: 'keynote' }, '');

    this.box = h('div', { class: 'keybox' },
        h('div', { class: 'keyhead' },
          h('div', { class: 'brand' }, 'KEY', h('small', {}, 'CONFIG')),
          h('div', { class: 'spacer' }),
          h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕'),
        ),
        this.rowsEl,
        this.noteEl,
        h('div', { class: 'keyfoot' },
          h('button', { onClick: () => this.reset() }, t('初期設定に戻す')),
          // Moving a key and changing your mind used to mean remembering,
          // unaided, what it had been — and "back to defaults" is not the
          // same offer, since it throws away every other binding as the
          // price of taking back one.
          (this.undoBtn = h('button', { onClick: () => this.undo() }, t('元に戻す'))),
          h('div', { class: 'spacer' }),
          h('button', { class: 'primary', onClick: () => this.close() }, t('閉じる')),
        ),
    );
    // Centred on screen, so one pixel of drag only moves its edge half a
    // pixel: `speed` is what keeps the grip under the pointer.
    resizable(this.box, { key: 'keyconfig', edges: 'es', minW: 320, minH: 220, speed: 2 });
    this.el = h('div', { id: 'keyconfig', class: 'hidden' }, this.box);

    // Capture phase, so a rebind beats every other handler on the page.
    this._onKey = (e) => this._capture(e, e.code);
    this._onMouse = (e) => this._capture(e, `Mouse${e.button}`);
    // Only for a row that could use it. Anywhere else it scrolls the list.
    this._onWheel = (e) => {
      if (!e.deltaY || !WHEEL_ACTIONS.includes(this.listening?.action)) return;
      this._capture(e, e.deltaY > 0 ? 'WheelDown' : 'WheelUp');
    };
    window.addEventListener('keydown', this._onKey, true);
    window.addEventListener('mousedown', this._onMouse, true);
    window.addEventListener('wheel', this._onWheel, { capture: true, passive: false });

    this.render();
  }

  // ---------------------------------------------------------- open / close

  setOpen(on) {
    this.open = on;
    this.el.classList.toggle('hidden', !on);
    this.listening = null;
    if (on) this.render();
    return this;
  }

  show() { return this.setOpen(true); }
  close() { return this.setOpen(false); }
  toggle() { return this.setOpen(!this.open); }

  // ---------------------------------------------------------- rebinding

  /** Arm a row: the next key or button pressed lands here. */
  listen(action, index) {
    this.listening = { action, index };
    this._note(t('「{0}」に割り当てるキーを押してください（Esc で中止）', [t(ACTION_LABEL[action])]));
    this.render();
  }

  _capture(e, code) {
    if (!this.open || !this.listening) return;
    e.preventDefault();
    e.stopPropagation();

    if (code === 'Escape') {
      this.listening = null;
      this._note(t('中止しました'));
      this.render();
      return;
    }
    if (RESERVED.has(code)) {
      this._note(t('{0} は割り当てられません', [keyLabel(code)]));
      return;
    }

    const { action, index } = this.listening;

    /*
     * The workbench's tools are a second, separate set of bindings.
     *
     * They have to be, because they answer a different question on a
     * different screen — and because a key is allowed to mean the weapon
     * bone on the bench and forward in a fight. So a tool row never steals
     * from a fight row and vice versa; each set is only ever compared with
     * itself.
     */
    this._remember();

    if (TOOL_ACTIONS.includes(action)) {
      const stolen = this.input.bindTool(action, code);
      this.listening = null;
      this._note(stolen
        ? t('{0} を「{1}」から移しました', [keyLabel(code), t(ACTION_LABEL[stolen])])
        : t('{0} を割り当てました', [keyLabel(code)]));
      this.render();
      this.onChange();
      return;
    }

    const codes = this.input.keysFor(action);
    const previous = this.input.actionFor(code);

    if (index < codes.length) {
      // Replacing a slot: drop the old key, then take the new one.
      codes.splice(index, 1);
      this.input.setBinding(action, codes.length ? codes : [code]);
    }
    this.input.bind(action, code);

    this.listening = null;
    if (previous && previous !== action) {
      // Stealing is allowed — but an action left with nothing is a control
      // that has quietly stopped working, so say it out loud.
      const orphan = this.input.keysFor(previous).length === 0;
      this._note(orphan
        ? t('{0} を「{1}」から移しました — {2}が未設定です', [keyLabel(code), t(ACTION_LABEL[previous]), t(ACTION_LABEL[previous])])
        : t('{0} を「{1}」から移しました', [keyLabel(code), t(ACTION_LABEL[previous])]));
    } else {
      this._note(t('{0} を割り当てました', [keyLabel(code)]));
    }
    this.render();
    this.onChange();
  }

  remove(action, code) {
    this._remember();
    if (!this.input.unbind(action, code)) {
      // Nothing moved, so nothing to take back.
      this.undoStack.pop();
      this._note(t('最後のひとつは外せません'));
      this.render();
      return;
    }
    this._note(t('{0} を外しました', [keyLabel(code)]));
    this.render();
    this.onChange();
  }

  reset() {
    this._remember();
    this._endPad();
    this.input.resetBindings();
    this.listening = null;
    this._note(t('初期設定に戻しました'));
    this.render();
    this.onChange();
  }

  /**
   * Keep the whole map, not the one row that is about to move.
   *
   * A rebind can touch two actions at once — taking a key off whoever had
   * it — and a reset touches all of them. The map is small and serialises
   * already, for saving, so the honest snapshot is the cheap one.
   */
  _remember() {
    this.undoStack ??= [];
    this.undoStack.push(this.input.bindingsToJSON());
    if (this.undoStack.length > 12) this.undoStack.shift();
    return this;
  }

  undo() {
    const was = this.undoStack?.pop();
    if (!was) return this;
    this.input.loadBindings(was);
    this.listening = null;
    this._note(t('ひとつ前に戻しました'));
    this.render();
    this.onChange();
    return this;
  }

  _note(msg) { this.noteEl.textContent = msg; }

  // ---------------------------------------------------------- render

  /**
   * Wait for a pad button, and give it to this action.
   *
   * Polled rather than evented: the Gamepad API has no button event, and
   * the reader is already being polled every frame by the input manager —
   * so this asks it what is down rather than opening a second pump that
   * would then disagree with the first.
   */
  listenPad(action) {
    this.padListening = action;
    this._note(t('パッドのボタンを押してください'));
    this.render();
    clearInterval(this._padTimer);
    let elapsed = 0;
    this._padTimer = setInterval(() => {
      elapsed += 90;
      const pad = this.input.pad;
      const down = pad?.downButton?.();
      if (down >= 0) {
        const stolen = this.input.bindPad(action, down);
        this._note(stolen
          ? t('{0} を「{1}」から移しました', [padLabel(pad, action), t(ACTION_LABEL[stolen])])
          : t('{0} を割り当てました', [padLabel(pad, action)]));
        this._endPad();
        return;
      }
      // Ten seconds, then give up: a dialog waiting for a controller that
      // is not there is a dialog nobody can leave.
      if (elapsed > 10000) {
        this._note(t('パッドの入力がありませんでした'));
        this._endPad();
      }
    }, 90);
    return this;
  }

  _endPad() {
    clearInterval(this._padTimer);
    this._padTimer = null;
    this.padListening = null;
    this.render();
    this.onChange();
    return this;
  }

  render() {
    const kids = [];
    for (const group of ACTION_GROUPS) {
      kids.push(h('h3', { class: 'inline' }, t(group.label)));
      for (const action of group.actions) {
        kids.push(this._row(action));
      }
    }
    this.rowsEl.replaceChildren(...kids);
    return this;
  }

  _row(action) {
    // A tool row reads from the bench's table, a fight row from the
    // fight's. Everything below is the same either way.
    const tool = TOOL_ACTIONS.includes(action);
    const codes = tool
      ? [...(this.input.toolBindings[action] ?? [])]
      : this.input.keysFor(action);
    const waiting = this.listening?.action === action;

    const chips = codes.map((code, i) => h('span', {
      class: `keychip${waiting && this.listening.index === i ? ' listening' : ''}`,
    },
    h('button', {
      class: 'keychiplabel',
      title: t('クリックして割り当て直す'),
      onClick: () => this.listen(action, i),
    }, waiting && this.listening.index === i ? '…' : keyLabel(code)),
    codes.length > 1
      ? h('button', { class: 'keychipx', title: t('外す'), onClick: () => this.remove(action, code) }, '×')
      : null));

    // One tool, one key: there is no case for two keys selecting the same
    // brush, and the extra chip on eleven rows is eleven chances to make
    // the panel longer than the screen.
    if (tool) {
      return h('div', { class: 'keyrow' },
        h('span', { class: 'keyaction' }, t(ACTION_LABEL[action] ?? action)),
        h('div', { class: 'keychips' }, ...chips));
    }

    return h('div', { class: `keyrow${codes.length ? '' : ' unbound'}` },
      h('span', { class: 'keyaction' }, t(ACTION_LABEL[action] ?? action)),
      h('div', { class: 'keychips' },
        ...chips,
        codes.length ? null : h('span', { class: 'keyunset' }, t('未設定')),
        h('button', {
          class: `keyadd${waiting && this.listening.index >= codes.length ? ' listening' : ''}`,
          title: t('キーを追加'),
          onClick: () => this.listen(action, codes.length),
        }, waiting && this.listening.index >= codes.length ? '…' : '＋'),
        /*
         * And the pad button, on the same row.
         *
         * Every key in the game could be moved and not one pad button
         * could — `PAD_BINDINGS` was a constant with no screen and no
         * store, so somebody playing on a controller was stuck with what
         * was decided for them, and had no way to find out what it was
         * short of pressing everything.
         *
         * Not on the tool rows: the bench is a pointer and a keyboard, and
         * a row offering a pad button for something a pad cannot reach
         * would be a promise this does not keep.
         */
        tool ? null : h('button', {
          class: `keypad${this.padListening === action ? ' listening' : ''}`,
          title: t('押しながらパッドのボタンを押すと割り当て直します'),
          onClick: () => this.listenPad(action),
        }, this.padListening === action ? '…' : padLabel(this.input.pad, action)),
      ),
    );
  }

  dispose() {
    clearInterval(this._padTimer);
    window.removeEventListener('keydown', this._onKey, true);
    window.removeEventListener('mousedown', this._onMouse, true);
    window.removeEventListener('wheel', this._onWheel, { capture: true });
    this.el.remove();
  }
}
