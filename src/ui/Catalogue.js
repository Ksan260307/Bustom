import { h } from './dom.js';
import { t } from './i18n.js';
import { EQUIP_META, SYSTEM_TYPES, WEAPON_TYPES } from '../core/constants.js';
import { PLATE_GROUPS, plateLines } from '../core/Plates.js';
import { WEAPON_GROUPS, pressDamage, weaponReach } from '../core/Arms.js';
import { PART_GROUPS, PART_LIST, buildPart } from '../core/parts/index.js';
import { hexToCss } from '../core/Palette.js';
import { KEYS, readArray, writeJSON } from '../core/Store.js';
import { walkCards } from './Shelf.js';

// ============================================================
//  The catalogue: three hundred and fifty things to put on a machine.
//
//  Fifty guns, a hundred plates and two hundred parts. While there were
//  twenty-seven of them they were buttons down the side of the bench; that
//  many again are not something anybody can choose from a column.
//
//  So the side of the bench keeps what is in the hand and what was in it
//  lately, and everything else is in here: by kind, with a word to look for
//  and what each of them does on its card. One window for all three, because
//  it is one question.
// ============================================================

const KINDS = {
  weapon: {
    label: '武器', word: '武器を選ぶ', groups: WEAPON_GROUPS,
    items: () => WEAPON_TYPES.map((id) => ({ id, ...EQUIP_META[id] })),
  },
  plate: {
    label: '装備プレート', word: '装備プレートを選ぶ', groups: PLATE_GROUPS,
    items: () => SYSTEM_TYPES.map((id) => ({ id, ...EQUIP_META[id] })),
  },
  part: { label: 'カスタムパーツ', word: 'カスタムパーツを選ぶ', groups: PART_GROUPS, items: () => PART_LIST },
};

/** The same word however it was typed: ろけっと, ﾛｹｯﾄ, ROCKET, rocket. */
export function plainWord(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase()
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[\s・\-_]/g, '');
}

/** What somebody might call one of them. */
function words(item, group) {
  return plainWord([
    item.label, t(item.label), item.en, item.id, item.blurb, t(item.blurb), t(group.label), group.label,
    // A plate by what it changes, too: the word on the card is a word to look for.
    ...(item.category === 'system' ? plateLines(item).flatMap((l) => [l.what, t(l.what)]) : []),
  ].join('|'));
}

const num = (v, digits = 0) => String(Number(v.toFixed(digits)));

/** The numbers a gun is chosen by, as a row of them. */
function gunFacts(m) {
  const cell = (k, v) => h('span', { class: 'fact' }, h('i', {}, k), h('b', {}, v));
  const does = pressDamage(m);
  return h('div', { class: 'facts' },
    does > 0 ? cell(t('威力'), num(does)) : null,
    cell(t('射程'), `${num(weaponReach(m, 2))}m`),
    m.ammo ? cell(t('弾数'), String(m.combo ? 4 : m.ammo)) : null,
    m.reload ? cell(t('リロード'), `${num(m.reload, 1)}s`) : null,
    cell(t('重さ'), num(m.mass, 2)));
}

/** What a plate does to the numbers, a line for each time it does it. */
function plateFacts(m) {
  const lines = plateLines(m);
  if (!lines.length) return null;
  const whens = [...new Set(lines.map((l) => l.when))];
  return h('div', { class: 'facts' }, ...whens.map((when) => h('div', { class: 'factline' },
    when ? h('em', {}, t(when)) : null,
    ...lines.filter((l) => l.when === when).map((l) => h('span', { class: `fact ${l.good ? 'good' : 'bad'}` },
      h('i', {}, t(l.what)), h('b', {}, l.by))))));
}

/** What a gun or a plate has to say for itself, wherever it is being said. */
export const factsOf = (type) => {
  const m = EQUIP_META[type];
  return m.category === 'weapon' ? gunFacts(m) : plateFacts(m);
};

export const plateIcon = (m) => h('span', {
  class: `equipicon ${m.category === 'weapon' ? 'round' : 'square'}`, style: `background:${hexToCss(m.accent)}`,
});

/** A gun out of fifty, in a list, by what kind it is. */
export function weaponOptions(chosen, fitted = []) {
  const option = (kind) => h('option', { value: kind, ...(chosen === kind ? { selected: 'selected' } : {}) },
    t(EQUIP_META[kind].label));
  const here = [...new Set(fitted)].filter((kind) => WEAPON_TYPES.includes(kind));
  return [
    ...(here.length ? [h('optgroup', { label: t('この機体の武器') }, ...here.map(option))] : []),
    ...WEAPON_GROUPS.map((g) => h('optgroup', { label: t(g.label) },
      ...WEAPON_TYPES.filter((k) => EQUIP_META[k].group === g.id && !here.includes(k)).map(option))),
  ];
}

// ---------------------------------------------------------- what was in the hand

/** What the side of the bench has on it the first time anybody looks. */
const FIRST = ['beam', 'blade', 'missile', 'shot', 'shield', 'boost'];
/** As many as are in sight under what is in the hand, with nothing scrolled. */
const MOST = 6;

/** The last few plates that were picked, newest first. */
export function recentPlates() {
  const list = readArray(KEYS.recentPlates).filter((k) => EQUIP_META[k]);
  return [...new Set([...list, ...FIRST])].slice(0, MOST);
}

/** One more. One that is there already stays where it is, under the finger. */
export function rememberPlate(type) {
  const list = recentPlates();
  if (!EQUIP_META[type] || list.includes(type)) return list;
  const next = [type, ...list].slice(0, MOST);
  writeJSON(KEYS.recentPlates, next);
  return next;
}

// ============================================================

export class Catalogue {
  constructor(app) {
    this.app = app;
    this.kind = 'weapon';
    this.kinds = ['weapon', 'plate'];
    /** Which group of each kind was being looked at. Null for all of them. */
    this.group = { weapon: null, plate: null, part: 'head' };
    this.current = null;
    this.onPick = null;

    this.head = h('div', { class: 'drafthead', id: 'cathead' });
    this.search = h('input', {
      type: 'search', class: 'catsearch', placeholder: t('名前や効果で探す'), 'aria-label': t('名前や効果で探す'),
      onInput: () => this.render(),
      onKeydown: (e) => this._typed(e),
    });
    this.tabs = h('div', { class: 'cattabs' });
    this.side = h('div', { class: 'catside' });
    this.list = h('div', { class: 'shelflist' });
    this.el = h('div', {
      id: 'catalogue', class: 'modal hidden', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cathead',
      onPointerdown: (e) => { if (e.target === this.el) this.close(); },
    },
      h('div', { class: 'shelfbox' },
        h('div', { class: 'shelftop' }, this.head, this.tabs, this.search,
          h('button', { class: 'icon', title: t('閉じる'), onClick: () => this.close() }, '✕')),
        h('div', { class: 'catbody' }, this.side, this.list)));
    this.el.addEventListener('keydown', (e) => walkCards(e, this.list));
  }

  get open() { return !this.el.classList.contains('hidden'); }

  /**
   * @param {object} o
   * @param {string[]} o.kinds which of the three may be chosen from
   * @param {string} [o.kind] which to open at
   * @param {string|null} [o.current] what is in the hand, or on the plate
   * @param {(id: string) => void} o.onPick
   */
  show({ kinds = ['weapon', 'plate'], kind = kinds[0], current = null, onPick }) {
    Object.assign(this, { kinds, kind, current, onPick });
    // Opened at what is there now, if that is something.
    const now = this._items().find((x) => x.id === current);
    if (now && this.group[kind] !== null) this.group[kind] = now.group;
    this.search.value = '';
    this.el.classList.remove('hidden');
    this.render();
    const at = this.list.querySelector('.shelfcard.active') ?? this.list.querySelector('.shelfcard');
    at?.focus?.();
    at?.scrollIntoView?.({ block: 'center' });
    return this;
  }

  close() {
    this.el.classList.add('hidden');
    this._watch?.disconnect();
    this._watch = null;
    // Pictures nobody is waiting for any more are not taken.
    this.list.replaceChildren();
    return this;
  }

  _items() { return KINDS[this.kind].items(); }

  render() {
    const { groups, word } = KINDS[this.kind];
    const looked = plainWord(this.search.value);
    const all = this._items();
    const byId = new Map(groups.map((g) => [g.id, g]));
    const hit = looked ? all.filter((x) => words(x, byId.get(x.group)).includes(looked)) : all;
    // A word is looked for everywhere: whoever types one does not know where
    // it is kept.
    const at = looked ? null : this.group[this.kind];

    this.head.textContent = t(word);
    this.tabs.replaceChildren(...(this.kinds.length > 1 ? this.kinds.map((k) => h('button', {
      class: k === this.kind ? 'active' : '',
      onClick: () => { this.kind = k; this.render(); this.list.scrollTop = 0; },
    }, t(KINDS[k].label), h('span', { class: 'count' }, String(KINDS[k].items().length)))) : []));

    const tab = (id, name, n) => h('button', {
      class: `cattab${at === id && !looked ? ' active' : ''}`, ...(n ? {} : { disabled: 'disabled' }),
      onClick: () => {
        this.group[this.kind] = id;
        this.search.value = '';
        this.render();
        this.list.scrollTop = 0;
      },
    }, h('span', {}, name), h('span', { class: 'count' }, String(n)));
    this.side.replaceChildren(
      tab(null, t('すべて'), hit.length),
      ...groups.map((g) => tab(g.id, t(g.label), hit.filter((x) => x.group === g.id).length)));

    this._watch?.disconnect();
    this._watch = null;
    const rows = groups.filter((g) => at === null || g.id === at)
      .map((g) => [g, hit.filter((x) => x.group === g.id)]).filter(([, items]) => items.length);
    this.list.replaceChildren(...(rows.length ? rows.flatMap(([g, items]) => [
      h('div', { class: 'shelfhead' }, t(g.label), h('small', {}, t(g.note))),
      h('div', { class: `shelfrow ${this.kind === 'part' ? '' : 'wide'}` }, ...items.map((x) => this._card(x))),
    ]) : [h('div', { class: 'inspector-empty' }, t('「{0}」に合うものはありません', [this.search.value]))]));
    return this;
  }

  _card(item) {
    const active = item.id === this.current ? ' active' : '';
    const pick = () => { const done = this.onPick; this.close(); done?.(item.id); };
    if (this.kind === 'part') {
      const picture = h('canvas', { width: 1, height: 1 });
      this._photograph(picture, item.id);
      return h('button', { class: `shelfcard${active}`, onClick: pick },
        picture, h('b', {}, t(item.label)), h('span', {}, t(item.blurb)));
    }
    const { assembly } = this.app;
    const on = assembly?.equips?.().filter((p) => p.equipType === item.id).length ?? 0;
    return h('button', { class: `shelfcard platecard${active}`, onClick: pick },
      h('b', {}, plateIcon(item), t(item.label),
        on ? h('small', { class: 'cattag' }, on > 1 ? t('装備中 ×{0}', [on]) : t('装備中')) : null),
      h('span', {}, t(item.blurb)),
      factsOf(item.id));
  }

  /**
   * When it is looked at. Two hundred of them stood up and photographed are
   * some seconds, and nobody has scrolled past most of them yet.
   */
  _photograph(canvas, id) {
    const take = () => this.app.studio?.request(() => buildPart(id), canvas, `ready:${id}`);
    if (typeof IntersectionObserver === 'undefined') { take(); return; }
    this._watch ??= new IntersectionObserver((seen) => {
      for (const s of seen) {
        if (!s.isIntersecting) continue;
        this._watch?.unobserve(s.target);
        s.target.take?.();
      }
    }, { root: this.list, rootMargin: '200px' });
    canvas.take = take;
    this._watch.observe(canvas);
  }

  /** From the word to what it found. */
  _typed(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (this.search.value) { this.search.value = ''; this.render(); } else this.close();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
    // Enter is also how a word is finished, in Japanese.
    if (e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    const cards = this.list.querySelectorAll('.shelfcard');
    if (e.key === 'Enter' && cards.length === 1) cards[0].click(); else cards[0]?.focus();
  }
}

/** How many of each there are, for whoever has to say. */
export const COUNTS = {
  weapon: WEAPON_TYPES.length, plate: SYSTEM_TYPES.length, part: PART_LIST.length,
};
