import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';

vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

const { installDom } = await import('./helpers/dom.js');
const {
  Catalogue, COUNTS, recentPlates, rememberPlate, weaponOptions, factsOf,
} = await import('../src/ui/Catalogue.js');
const { plainWord } = await import('../src/ui/Browse.js');
const { EQUIP, EQUIP_META, SYSTEM_TYPES, WEAPON_TYPES } = await import('../src/core/constants.js');
const { WEAPON_GROUPS } = await import('../src/core/Arms.js');
const { PLATE_GROUPS } = await import('../src/core/Plates.js');
const { PART_LIST } = await import('../src/core/parts/index.js');
const { PRESETS } = await import('../src/core/Roster.js');
const { setLocale } = await import('../src/ui/i18n.js');

// ============================================================
//  The list of everything there is to put on a machine.
//
//  Three hundred and fifty things. What matters is that each of them can be
//  got to, by the kind it is or by a word for it, and that picking one gives
//  you that one.
// ============================================================

let dom;
let cat;
beforeEach(() => {
  dom = installDom();
  cat = new Catalogue({ assembly: PRESETS.biped.build(), studio: { request: vi.fn() } });
  dom.body.append(cat.el);
});
afterEach(() => { setLocale('ja'); dom.restore(); });

const cards = () => cat.list.querySelectorAll('.shelfcard');
const names = () => cards().map((c) => c.querySelector('b').textContent);
const lit = (list) => list.filter((e) => e.classList.contains('active'));
const type = (word) => { cat.search.value = word; cat.render(); };

describe('everything is in it', () => {
  it('has fifty guns, a hundred plates and two hundred parts', () => {
    expect(COUNTS).toEqual({ weapon: 50, plate: 100, part: 200 });
    cat.show({ onPick() {} });
    expect(cards().length).toBe(50);
    cat.show({ kind: 'plate', onPick() {} });
    expect(cards().length).toBe(100);
    cat.show({ kinds: ['part'], onPick() {} });
    expect(cards().length, 'parts open a kind at a time').toBe(20);
    cat.group.part = null;
    cat.render();
    expect(cards().length).toBe(200);
  });

  it('keeps every one of them under some kind', () => {
    const kinds = new Set([...WEAPON_GROUPS, ...PLATE_GROUPS].map((g) => g.id));
    for (const id of [...WEAPON_TYPES, ...SYSTEM_TYPES]) expect(kinds, id).toContain(EQUIP_META[id].group);
  });

  it('gives back the one that was picked, and shuts', () => {
    const got = vi.fn();
    cat.show({ kind: 'plate', onPick: got });
    cards()[7].click();
    const at = PLATE_GROUPS.flatMap((g) => SYSTEM_TYPES.filter((k) => EQUIP_META[k].group === g.id))[7];
    expect(got).toHaveBeenCalledWith(at);
    expect(cat.open).toBe(false);
  });

  it('shows what is in the hand, and what is on the machine already', () => {
    cat.show({ current: 'needle', onPick() {} });
    const active = lit(cards());
    expect(active.length).toBe(1);
    expect(active[0].textContent).toContain('ニードル');
    expect(cat.list.querySelectorAll('.cattag').length).toBeGreaterThan(0);
  });
});

describe('looking for a word', () => {
  it('finds it however it was typed', () => {
    for (const w of ['ろけっと', 'ロケット', 'ﾛｹｯﾄ', 'rocket', 'ROCKET-FIST']) {
      cat.show({ onPick() {} });
      type(w);
      expect(names(), w).toContain('ロケットパンチ');
    }
    expect(plainWord('ｴﾈﾙｷﾞｰ・タンク')).toBe('エネルギータンク');
  });

  it('looks in every kind, whichever one was open', () => {
    cat.show({ kinds: ['part'], onPick() {} });
    type('ドリル');
    expect(names()).toContain('ドリル');
    expect(lit(cat.side.querySelectorAll('.cattab')).length).toBe(0);
    type('');
    expect(lit(cat.side.querySelectorAll('.cattab')).length).toBe(1);
  });

  it('finds a plate by what it changes', () => {
    cat.show({ kind: 'plate', onPick() {} });
    type('リロード時間');
    expect(names()).toContain('リローダー');
    setLocale('en');
    type('reload time');
    expect(names()).toContain('Reloader');
  });

  it('says so when there is nothing', () => {
    cat.show({ onPick() {} });
    type('そんなものはない');
    expect(cards().length).toBe(0);
    expect(cat.list.textContent).toContain('そんなものはない');
    // A kind with nothing in it is not one to be sent to.
    for (const b of cat.side.querySelectorAll('.cattab')) expect(b.getAttribute('disabled')).not.toBeNull();
  });
});

describe('the smaller places the same things are chosen in', () => {
  it('lists the guns by kind, with the ones on this machine first', () => {
    const rows = weaponOptions('beam', ['blade', 'blade', 'laser']);
    expect(rows.length).toBe(WEAPON_GROUPS.length + 1);
    expect(rows[0].querySelectorAll('option').map((o) => o.getAttribute('value'))).toEqual(['blade', 'laser']);
    const all = rows.flatMap((r) => r.querySelectorAll('option').map((o) => o.getAttribute('value')));
    expect(all.slice().sort()).toEqual([...WEAPON_TYPES].sort());
  });

  it('keeps the last few, and does not move one that is there from under the finger', () => {
    const was = recentPlates();
    expect(was.length).toBe(6);
    expect(rememberPlate(was[5])).toEqual(was);
    const now = rememberPlate(EQUIP.CHAIN);
    expect(now[0]).toBe(EQUIP.CHAIN);
    expect(now.length).toBe(6);
    expect(recentPlates()).toEqual(now);
    // One from a version that knew something this one does not.
    expect(rememberPlate('no-such-plate')).toEqual(now);
  });

  it('has a line of numbers for every gun, and for every plate that changes one', () => {
    for (const id of WEAPON_TYPES) expect(factsOf(id).textContent, id).toContain('射程');
    for (const id of SYSTEM_TYPES) if (EQUIP_META[id].mods) expect(factsOf(id)?.textContent, id).toMatch(/[+-]\d/);
  });

  it('has a picture taken of every part it shows, and of no others', () => {
    cat.show({ kinds: ['part'], onPick() {} });
    const { calls } = cat.app.studio.request.mock;
    expect(calls.map((c) => c[2])).toEqual(PART_LIST.slice(0, 20).map((p) => `ready:${p.id}`));
  });
});
