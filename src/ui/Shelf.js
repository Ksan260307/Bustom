import { h } from './dom.js';
import { t } from './i18n.js';
import { PRESET_LIST, PRESETS, SIZE_CLASSES } from '../core/Roster.js';
import { unpackDoc } from '../core/Codec.js';
import { Album, plainWord, typedIn, walkCards } from './Browse.js';

/** What each size class is called where a player will read it. */
export const SIZE_LABEL = {
  tiny: '極小', small: '小型', medium: '中型', large: '大型', huge: '超大型',
};

/** ...and each of the three sorts of machine there are. */
export const KIND_LABEL = { classic: '正統派', offbeat: '変わり種', wild: '奇抜' };

/** What somebody might call one of them. */
const words = (p) => plainWord([
  p.label, t(p.label), p.id, p.blurb, t(p.blurb),
  SIZE_LABEL[p.size], t(SIZE_LABEL[p.size]), KIND_LABEL[p.kind], t(KIND_LABEL[p.kind]),
].join('|'));

/** The machines a typed word finds. Any of them, if there is no word. */
export function machinesLike(typed) {
  const looked = plainWord(typed);
  return looked ? PRESET_LIST.filter((p) => words(p).includes(looked)) : PRESET_LIST;
}

// ============================================================
//  The shelf: every machine there is to start from, to look at.
//
//  They were in a drop-down list, twenty-four names in capitals. The game
//  has a picture of each and a line about what each is for, and somebody
//  opening the workbench for the first time was shown neither, on the menu
//  the welcome screen had just told them to use.
//
//  There are a hundred now. All of them are still one long page, smallest
//  first; what is down the left of it makes it a shorter one, by what sort
//  of thing it is and by how big, and the two go together. Nothing in it is
//  built to be listed: a machine is stood up when somebody has scrolled to
//  it and its turn to be photographed comes (see game/Studio.js).
// ============================================================

export class Shelf {
  constructor(app) {
    this.app = app;
    /** What is being looked at: 'saved' or nothing, and which of each. */
    this.mine = false;
    this.kind = null;
    this.size = null;

    this.search = h('input', {
      type: 'search', class: 'catsearch', placeholder: t('名前や特徴で探す'), 'aria-label': t('名前や特徴で探す'),
      onInput: () => this.render(),
      onKeydown: (e) => typedIn(e, this._typing),
    });
    this.side = h('div', { class: 'catside' });
    this.list = h('div', { class: 'shelflist' });
    this.album = new Album(this.list);
    this._typing = { search: this.search, list: this.list, render: () => this.render(), close: () => this.close() };
    this.el = h('div', {
      id: 'shelf', class: 'modal hidden', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'shelfhead',
      onPointerdown: (e) => { if (e.target === this.el) this.close(); },
    },
      h('div', { class: 'shelfbox' },
        h('div', { class: 'shelftop' },
          h('div', { class: 'drafthead', id: 'shelfhead' }, t('機体を選ぶ')),
          this.search,
          h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕')),
        h('div', { class: 'catbody' }, this.side, this.list)));
    this.el.addEventListener('keydown', (e) => walkCards(e, this.list));
  }

  get open() { return !this.el.classList.contains('hidden'); }

  show() {
    this.search.value = '';
    this.el.classList.remove('hidden');
    this.render();
    this.list.scrollTop = 0;
    this.list.querySelector('.shelfcard')?.focus?.();
    return this;
  }

  close() {
    this.el.classList.add('hidden');
    this.album.clear();
    // Pictures nobody is waiting for any more are not taken.
    this.list.replaceChildren();
    return this;
  }

  /** Look at these instead. A word is looked for everywhere, so it goes. */
  _narrow(to) {
    Object.assign(this, to);
    this.search.value = '';
    this.render();
    this.list.scrollTop = 0;
  }

  render() {
    const { app } = this;
    this.album.clear();
    const typed = this.search.value;
    const looked = plainWord(typed);
    const slots = app.slots();
    if (!slots.length) this.mine = false;
    const like = machinesLike(typed);
    const kind = looked ? null : this.kind;
    const size = looked ? null : this.size;
    const mine = !looked && this.mine;
    const everything = !looked && !mine && !kind && !size;

    // What it would come to, next to the name of it.
    const tab = (name, n, on, to) => h('button', {
      class: `cattab${on ? ' active' : ''}`, 'aria-pressed': String(on), ...(n ? {} : { disabled: 'disabled' }),
      onClick: () => this._narrow(to),
    }, h('span', {}, name), h('span', { class: 'count' }, String(n)));
    this.side.replaceChildren(
      tab(t('すべて'), like.length, everything, { mine: false, kind: null, size: null }),
      ...(slots.length ? [tab(t('保存したもの'), slots.length, mine, { mine: true, kind: null, size: null })] : []),
      h('div', { class: 'cathead' }, t('系統')),
      ...Object.entries(KIND_LABEL).map(([id, name]) => tab(t(name),
        like.filter((p) => p.kind === id && (!size || p.size === size)).length, kind === id,
        { mine: false, kind: kind === id ? null : id })),
      h('div', { class: 'cathead' }, t('大きさ')),
      ...SIZE_CLASSES.map((id) => tab(t(SIZE_LABEL[id]),
        like.filter((p) => p.size === id && (!kind || p.kind === kind)).length, size === id,
        { mine: false, size: size === id ? null : id })));

    const group = (name, ...cards) => (cards.length ? [h('div', { class: 'shelfhead' }, name),
      h('div', { class: 'shelfrow' }, ...cards)] : []);
    const saved = slots.filter((s) => (looked ? plainWord(s.name).includes(looked) : mine || everything));
    const shown = mine ? [] : like.filter((p) => (!kind || p.kind === kind) && (!size || p.size === size));
    const rows = [
      ...group(t('保存したもの'), ...saved.map((s) => this._card({
        key: `slot:${s.id}`,
        name: s.name || 'NO NAME',
        about: new Date(s.at).toLocaleString(),
        doc: () => (s.doc !== undefined ? unpackDoc(s.doc) : s.json),
        open: () => app.openSlot(s.id),
      }))),
      ...SIZE_CLASSES.flatMap((id) => group(t(SIZE_LABEL[id]),
        ...shown.filter((p) => p.size === id).map((p) => this._card({
          key: `preset:${p.id}`,
          name: t(p.label),
          // What everything else is, nobody has to be told.
          tag: p.kind === 'classic' ? null : t(KIND_LABEL[p.kind]),
          about: t(p.blurb),
          doc: () => p.build(),
          open: () => app.loadPreset(p.id),
        })))),
      ...(everything ? group(t('まっさら'), this._card({
        key: 'preset:core',
        name: t(PRESETS.core.label),
        about: t('コアひとつから、全部自分で組む'),
        doc: () => PRESETS.core.build(),
        open: () => app.loadPreset('core'),
      })) : []),
    ];
    this.list.replaceChildren(...(rows.length ? rows
      : [h('div', { class: 'inspector-empty' }, looked
        ? t('「{0}」に合うものはありません', [typed]) : t('この組み合わせの機体はありません'))]));
    return this;
  }

  _card({ key, name, tag = null, about, doc, open }) {
    const picture = h('canvas', { width: 1, height: 1 });
    this.album.add(picture, () => this.app.studio?.request(doc, picture, key));
    return h('button', {
      class: 'shelfcard',
      // Shut only once it is there. A no to "what is on the bench has not been
      // saved" comes back to the shelf, not to the bench.
      onClick: async () => { if (await open()) this.close(); },
    }, picture, h('b', {}, name, tag ? h('small', { class: 'cattag' }, tag) : null), h('span', {}, about));
  }
}
