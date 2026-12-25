import { h } from './dom.js';
import { t } from './i18n.js';

// ============================================================
//  One question: a line of answer, or yes or no.
//
//  The browser has this, as `window.prompt`, and Electron does not: there it
//  throws. So in the game as it is shipped, "save under a name", "name this
//  part" and "keep this selection" were three buttons that did nothing at
//  all, and in the browser, where they are tried out, all three worked.
//
//  `window.confirm` does work there. It is a grey box from the operating
//  system with the page's address on it, over a game.
// ============================================================

export class Ask {
  constructor() {
    this._done = null;
    this.head = h('div', { class: 'drafthead', id: 'askhead' });
    this.input = h('input', {
      type: 'text', maxlength: 40, spellcheck: 'false', 'aria-labelledby': 'askhead',
    });
    this.note = h('div', { class: 'note' });
    this.ok = h('button', { onClick: () => this._yes() });
    this.el = h('div', {
      id: 'ask', class: 'modal hidden', role: 'dialog', 'aria-modal': 'true',
      // Off the box is a no, and so is everything else that is not a yes.
      onPointerdown: (e) => { if (e.target === this.el) this.cancel(); },
    },
      h('div', { class: 'draftbox askbox' },
        this.head, this.input, this.note,
        h('div', { class: 'row draftrow' },
          this.ok,
          h('button', { onClick: () => this.cancel() }, t('やめる')),
        ),
      ));
    this.el.addEventListener('keydown', (e) => {
      // Nothing typed at a question is meant for the machine behind it.
      // Delete, with a button in here focused, took the selection out.
      e.stopPropagation();
      // The Enter that settles a conversion is not the one that answers.
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') { e.preventDefault(); this.cancel(); }
      if (e.key === 'Enter' && e.target === this.input) {
        e.preventDefault();
        this._yes();
      }
    });
  }

  get open() { return !!this._done; }

  /**
   * @param {string} question
   * @param {{value?: string, note?: string}} [opts]
   * @returns {Promise<string|null>} null for "never mind"
   */
  text(question, { value = '', note = '' } = {}) {
    const answer = this._put(question, { note, yes: t('決定') });
    this.input.classList.remove('hidden');
    this.input.value = value;
    this.input.focus?.();
    this.input.select?.();
    return answer;
  }

  /**
   * @param {string} question what is about to happen
   * @param {{note?: string, yes?: string, danger?: boolean}} [opts]
   *   `yes` is the button, in the words of what it does
   * @returns {Promise<boolean>}
   */
  sure(question, { note = '', yes = t('決定'), danger = false } = {}) {
    const answer = this._put(question, { note, yes, danger });
    this.input.classList.add('hidden');
    this.ok.focus?.();
    return answer.then((a) => a !== null);
  }

  _put(question, { note, yes, danger = false }) {
    // Asked twice, the first is answered no: somebody is waiting on it.
    this.cancel();
    this.head.textContent = question;
    this.note.textContent = note;
    this.note.classList.toggle('hidden', !note);
    this.ok.textContent = yes;
    this.ok.className = danger ? 'danger' : 'primary';
    this.el.classList.remove('hidden');
    return new Promise((done) => { this._done = done; });
  }

  _yes() { this._answer(this.input.value); }

  cancel() { this._answer(null); }

  _answer(what) {
    const done = this._done;
    this._done = null;
    this.el.classList.add('hidden');
    done?.(what);
  }
}
