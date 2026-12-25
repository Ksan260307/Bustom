import { h } from './dom.js';
import { t } from './i18n.js';
import { PRESET_LIST, PRESETS, SIZE_CLASSES } from '../core/Assembly.js';
import { unpackDoc } from '../core/Codec.js';

/** What each size class is called where a player will read it. */
export const SIZE_LABEL = {
  tiny: '極小', small: '小型', medium: '中型', large: '大型', huge: '超大型',
};

// ============================================================
//  The shelf: every machine there is to start from, to look at.
//
//  They were in a drop-down list, twenty-four names in capitals. The game
//  has a picture of each and a line about what each is for, and somebody
//  opening the workbench for the first time was shown neither, on the menu
//  the welcome screen had just told them to use.
//
//  Nothing in it is built to be listed. A machine is stood up when its turn
//  to be photographed comes, one a frame (see game/Studio.js): all of them
//  together are most of a second.
// ============================================================

export class Shelf {
  constructor(app, { onDelete = null } = {}) {
    this.app = app;
    this.onDelete = onDelete;
    this.list = h('div', { class: 'shelflist' });
    this.el = h('div', {
      id: 'shelf', class: 'modal hidden', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'shelfhead',
      onPointerdown: (e) => { if (e.target === this.el) this.close(); },
    },
      h('div', { class: 'shelfbox' },
        h('div', { class: 'shelftop' },
          h('div', { class: 'drafthead', id: 'shelfhead' }, t('機体を選ぶ')),
          h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕')),
        this.list));
    this.el.addEventListener('keydown', (e) => this._walk(e));
  }

  get open() { return !this.el.classList.contains('hidden'); }

  show() {
    this.el.classList.remove('hidden');
    this.render();
    this.list.scrollTop = 0;
    this.list.querySelector('.shelfcard')?.focus?.();
    return this;
  }

  close() {
    this.el.classList.add('hidden');
    // Pictures nobody is waiting for any more are not taken.
    this.list.replaceChildren();
    return this;
  }

  render() {
    const { app } = this;
    const group = (name, ...cards) => [h('div', { class: 'shelfhead' }, name),
      h('div', { class: 'shelfrow' }, ...cards)];
    const slots = app.slots();
    this.list.replaceChildren(
      ...(slots.length ? group(t('保存したもの'), ...slots.map((s) => this._card({
        key: `slot:${s.id}`,
        name: s.name || 'NO NAME',
        about: new Date(s.at).toLocaleString(),
        doc: () => (s.doc !== undefined ? unpackDoc(s.doc) : s.json),
        open: () => app.openSlot(s.id),
      }))) : []),
      ...SIZE_CLASSES.flatMap((size) => group(t(SIZE_LABEL[size]),
        ...PRESET_LIST.filter((p) => p.size === size).map((p) => this._card({
          key: `preset:${p.id}`,
          name: t(p.label),
          about: t(p.blurb),
          doc: () => p.build(),
          open: () => app.loadPreset(p.id),
        })))),
      ...group(t('まっさら'), this._card({
        key: 'preset:core',
        name: t(PRESETS.core.label),
        about: t('コアひとつから、全部自分で組む'),
        doc: () => PRESETS.core.build(),
        open: () => app.loadPreset('core'),
      })),
    );
    return this;
  }

  _card({ key, name, about, doc, open }) {
    const picture = h('canvas', { width: 1, height: 1 });
    this.app.studio?.request(doc, picture, key);
    return h('button', {
      class: 'shelfcard',
      // Shut only once it is there. A no to "what is on the bench has not been
      // saved" comes back to the shelf, not to the bench.
      onClick: async () => { if (await open()) this.close(); },
    }, picture, h('b', {}, name), h('span', {}, about));
  }

  /** The arrows go to the card that is over there, whatever row it is in. */
  _walk(e) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = document.activeElement;
    if (!way || !from?.classList?.contains('shelfcard')) return;
    e.preventDefault();
    const mid = (el) => {
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    const [x, y] = mid(from);
    let best = null;
    let least = Infinity;
    for (const card of this.list.querySelectorAll('.shelfcard')) {
      const [cx, cy] = mid(card);
      const along = (cx - x) * way[0] + (cy - y) * way[1];
      const aside = Math.abs((cx - x) * way[1]) + Math.abs((cy - y) * way[0]);
      if (along < 4) continue;
      // Sideways stays in its row.
      if (way[0] && aside > 4) continue;
      const far = along + aside * 0.5;
      if (far < least) { least = far; best = card; }
    }
    best?.focus();
    best?.scrollIntoView?.({ block: 'nearest' });
  }
}
