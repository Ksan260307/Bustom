import { h } from './dom.js';
import { t } from './i18n.js';
import { PRESET_LIST, PRESETS, SIZE_CLASSES, signsOf } from '../core/Roster.js';
import { unpackDoc } from '../core/Codec.js';
import { Assembly, computeStats } from '../core/Assembly.js';
import { EQUIP_META } from '../core/constants.js';
import { Album, plainWord, typedIn, walkCards } from './Browse.js';

/** What each size class is called where a player will read it. */
export const SIZE_LABEL = {
  tiny: '極小', small: '小型', medium: '中型', large: '大型', huge: '超大型',
};

/** How it gets about, in a word. By the number of its legs, if it walks. */
const BY = { jet: '戦闘機', float: '浮遊', wheels: '車両' };
const byName = (by) => (BY[by] ? t(BY[by]) : t('{0}脚', [by]));

/** What somebody might call one of them. */
const words = (p) => plainWord([
  p.label, t(p.label), p.id, p.like, t(p.like), byName(p.by),
  ...p.arms.flatMap((id) => [EQUIP_META[id].label, t(EQUIP_META[id].label)]),
  SIZE_LABEL[p.size], t(SIZE_LABEL[p.size]),
].join('|'));

/** As many weapons as there is room to name on a card. */
const NAMED = 3;

/**
 * What a machine is, in signs: how it gets about, and what it is holding.
 *
 * Read off the machine, so it is the same for one somebody has built as for
 * one that came with the game, and is never wrong about either.
 */
export function signs({ by, arms }, into = h('div', { class: 'signs' })) {
  const name = (id) => t(EQUIP_META[id].label);
  into.append(h('i', { class: 'by' }, byName(by)), ...arms.slice(0, NAMED).map((id) => h('i', {}, name(id))));
  const rest = arms.slice(NAMED);
  if (rest.length) into.append(h('i', { title: rest.map(name).join(' / ') }, `+${rest.length}`));
  return into;
}

/** The machines a typed word finds. Any of them, if there is no word. */
export function machinesLike(typed) {
  const looked = plainWord(typed);
  return looked ? PRESET_LIST.filter((p) => words(p).includes(looked)) : PRESET_LIST;
}

// ============================================================
//  The shelf: every machine there is to start from, to look at.
//
//  They were in a drop-down list, twenty-four names in capitals. The game
//  has a picture of each, and somebody opening the workbench for the first
//  time was not shown it, on the menu the welcome screen had just told them
//  to use.
//
//  There are a hundred now. All of them are still one long page, smallest
//  first; what is down the left of it makes it a shorter one, by how big.
//  Which of them are the odd ones is ours to keep count of (core/Roster.js)
//  and nothing to file a machine under. Nothing in it is built to be listed: a machine is stood up when somebody has scrolled to
//  it and its turn to be photographed comes (see game/Studio.js).
// ============================================================

export class Shelf {
  constructor(app) {
    this.app = app;
    /** What is being looked at: the saved ones, or one size, or all of it. */
    this.mine = false;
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
    const size = looked ? null : this.size;
    const mine = !looked && this.mine;
    const everything = !looked && !mine && !size;

    // What it would come to, next to the name of it.
    const tab = (name, n, on, to) => h('button', {
      class: `cattab${on ? ' active' : ''}`, 'aria-pressed': String(on), ...(n ? {} : { disabled: 'disabled' }),
      onClick: () => this._narrow(to),
    }, h('span', {}, name), h('span', { class: 'count' }, String(n)));
    this.side.replaceChildren(
      tab(t('すべて'), like.length, everything, { mine: false, size: null }),
      ...(slots.length ? [tab(t('保存したもの'), slots.length, mine, { mine: true, size: null })] : []),
      h('div', { class: 'cathead' }, t('大きさ')),
      ...SIZE_CLASSES.map((id) => tab(t(SIZE_LABEL[id]),
        like.filter((p) => p.size === id).length, size === id,
        { mine: false, size: size === id ? null : id })));

    const group = (name, ...cards) => (cards.length ? [h('div', { class: 'shelfhead' }, name),
      h('div', { class: 'shelfrow' }, ...cards)] : []);
    const saved = slots.filter((s) => (looked ? plainWord(s.name).includes(looked) : mine || everything));
    const shown = mine ? [] : like.filter((p) => !size || p.size === size);
    const rows = [
      ...group(t('保存したもの'), ...saved.map((s) => this._card({
        key: `slot:${s.id}`,
        name: s.name || 'NO NAME',
        about: new Date(s.at).toLocaleString(),
        signs: (json) => signsOf(computeStats(Assembly.fromJSON(json))),
        doc: () => (s.doc !== undefined ? unpackDoc(s.doc) : s.json),
        open: () => app.openSlot(s.id),
      }))),
      ...SIZE_CLASSES.flatMap((id) => group(t(SIZE_LABEL[id]),
        ...shown.filter((p) => p.size === id).map((p) => this._card({
          key: `preset:${p.id}`,
          name: t(p.label),
          signs: () => p,
          doc: () => p.build(),
          open: () => app.loadPreset(p.id),
        })))),
      ...(everything ? group(t('まっさら'), this._card({
        key: 'preset:core',
        name: t(PRESETS.core.label),
        about: t('コアひとつから組む'),
        doc: () => PRESETS.core.build(),
        open: () => app.loadPreset('core'),
      })) : []),
    ];
    this.list.replaceChildren(...(rows.length ? rows
      : [h('div', { class: 'inspector-empty' }, looked
        ? t('「{0}」に合うものはありません', [typed]) : t('この組み合わせの機体はありません'))]));
    return this;
  }

  _card({ key, name, about = null, signs: read = null, doc, open }) {
    const picture = h('canvas', { width: 1, height: 1 });
    // One that came with the game says what it is there and then. One that has
    // to be worked out waits until somebody has scrolled to it.
    const said = about && read ? h('div', { class: 'signs' }) : read ? signs(read()) : null;
    this.album.add(picture, () => {
      this.app.studio?.request(doc, picture, key);
      if (!about || !read) return;
      try { signs(read(doc()), said); } catch { /* One that does not open has nothing to say. */ }
    });
    return h('button', {
      class: 'shelfcard',
      // Shut only once it is there. A no to "what is on the bench has not been
      // saved" comes back to the shelf, not to the bench.
      onClick: async () => { if (await open()) this.close(); },
    }, picture, h('b', {}, name), about ? h('span', {}, about) : null, said);
  }
}
