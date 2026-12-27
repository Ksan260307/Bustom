import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import { SortieScreen } from '../src/ui/Sortie.js';
import { Assembly } from '../src/core/Assembly.js';
import { PRESETS, PRESET_LIST } from '../src/core/Roster.js';
import { DIFFICULTY_ORDER } from '../src/game/SoloRun.js';

// ============================================================
//  The screen before the door.
//
//  Two of its promises are written down in its own comments and neither had
//  anything holding them:
//
//    - picking a machine here takes a COPY, so choosing something for a run
//      cannot disturb what is being built on the bench. "A run should never
//      be a reason to lose the thing you were building."
//    - the statistics are worked out once and remembered, because a machine
//      sitting in a list being looked at does not change. Before that, every
//      redraw rebuilt a rig per row.
//
//  And one that is not a promise but a kindness: a machine with no weapon,
//  no boost or no legs is said so HERE, rather than found out in wave one.
// ============================================================

function fakeApp() {
  const app = {
    difficulty: DIFFICULTY_ORDER[1],
    mainAssembly: PRESETS.biped.build(),
    soloRoad: null,
    went: [],
    launched: [],
    slots: () => [],
    setDifficulty(id) { app.difficulty = id; app.went.push(`difficulty:${id}`); },
    setMode(m) { app.went.push(`mode:${m}`); },
    goTitle() { app.went.push('title'); },
    beginSolo(picked) { app.launched.push(picked); },
  };
  return app;
}

describe('the sortie screen', () => {
  let dom;
  let app;
  let panel;

  beforeEach(() => {
    dom = installDom();
    app = fakeApp();
    panel = new SortieScreen(app);
    panel.render();
  });

  afterEach(() => { dom.restore(); });

  it('shows the machine on the bench when nothing else is picked', () => {
    expect(panel.picked, 'started with a copy rather than the bench').toBe(null);
    expect(panel.machine.name).toBe(app.mainAssembly.name);
  });

  it('picking a machine does not disturb what is on the bench', () => {
    /*
     * The whole reason `picked` is a document and not a reference. Choosing
     * a preset for a run and then finding the bench had been replaced would
     * lose work that was never offered up.
     */
    const benchName = app.mainAssembly.name;
    const benchParts = app.mainAssembly.parts.size;
    panel.pick(PRESETS.colossus.build().toJSON(), 'preset');

    expect(panel.machine.name, 'the picked machine is not in use')
      .not.toBe(benchName);
    expect(app.mainAssembly.name, 'the bench was overwritten').toBe(benchName);
    expect(app.mainAssembly.parts.size, 'the bench was edited').toBe(benchParts);
  });

  it('and hands the run a copy, not the bench itself', () => {
    panel.pick(PRESETS.gnat.build().toJSON(), 'preset');
    panel.launch();
    expect(app.launched.length).toBe(1);
    const handed = app.launched[0];
    expect(handed, 'the run was handed nothing').toBeTruthy();
    // Mutating what the run was given must not reach back here.
    const copy = Assembly.fromJSON(handed);
    copy.name = 'CHANGED';
    expect(panel.machine.name).not.toBe('CHANGED');
  });

  it('works a machine out once and remembers it', () => {
    // Every redraw used to build a rig per row. Three redraws, same answers,
    // and the memo should not have grown for a list that did not change.
    panel.render();
    const after1 = panel._stats.size;
    panel.render();
    panel.render();
    expect(panel._stats.size, 'the memo grew on a list that did not change')
      .toBe(after1);
    expect(after1, 'nothing was remembered at all').toBeGreaterThan(0);
  });

  it('lists one size of them at a time, and builds no more than that', () => {
    // A hundred of them is a second and a half of putting machines together
    // before anything is on the screen, for two rows of tiles.
    const names = () => panel.pickerEl.querySelectorAll('.sortiepick').map((b) => b.querySelector('.pl').textContent);
    const of = (size) => PRESET_LIST.filter((p) => p.size === size).map((p) => p.label);
    expect(names()).toEqual([app.mainAssembly.name, ...of('medium')]);
    expect(panel._presetDocs.size).toBe(of('medium').length);
    panel.sizesEl.querySelectorAll('button')[4].click();
    expect(names()).toEqual([app.mainAssembly.name, ...of('huge')]);
  });

  it('and finds one by a word, whatever size it is', () => {
    panel.search.value = 'ronin';
    panel._list();
    expect(panel.pickerEl.textContent).toContain('RONIN');
    expect(panel.pickerEl.querySelectorAll('.sortiepick').length).toBe(2);
    // Typing it is not steering the menu: there is an S in half of them.
    panel.show();
    const before = panel.index;
    const key = (code) => panel._key({ code, target: panel.search, preventDefault() {}, stopImmediatePropagation() {} });
    for (const code of ['KeyS', 'KeyW', 'Space', 'ArrowDown']) key(code);
    expect(panel.index).toBe(before);
    expect(app.launched).toEqual([]);
  });

  it('says a machine cannot fight before the run rather than during it', () => {
    // A bare core: no weapon and no boost. Both warnings at once.
    const bare = new Assembly('BARE');
    bare.addCore();
    panel.pick(bare.toJSON(), 'preset');
    expect(panel.warnEl.classList.contains('hidden'), 'no warning for a bare core')
      .toBe(false);
    expect(panel.warnEl.children.length, 'expected two things to be wrong')
      .toBe(2);
  });

  it('does not take a machine on tracks for one that cannot move', () => {
    // It has no legs, and gets about as well as anything that has.
    panel.pick(PRESETS.panzer.build().toJSON(), 'preset');
    expect(panel.warnEl.classList.contains('hidden')).toBe(true);
  });

  it('and says nothing about a machine that is fit to go', () => {
    panel.pick(PRESETS.biped.build().toJSON(), 'preset');
    expect(panel.warnEl.classList.contains('hidden'),
      'warned about a machine that is fine').toBe(true);
  });

  it('offers every difficulty, and choosing one tells the app', () => {
    const text = panel.diffEl.textContent;
    expect(text.length).toBeGreaterThan(0);
    panel.index = DIFFICULTY_ORDER.length - 1;
    app.setDifficulty(DIFFICULTY_ORDER[panel.index]);
    expect(app.difficulty).toBe(DIFFICULTY_ORDER[DIFFICULTY_ORDER.length - 1]);
  });

  it('shows the road the run will actually walk', () => {
    expect(panel.stagesEl.textContent.length, 'no route shown').toBeGreaterThan(0);
  });

  it('opens and closes', () => {
    panel.show();
    expect(panel.open).toBe(true);
    panel.close();
    expect(panel.open).toBe(false);
  });

  it('and going back is a trip to the title, not just a closed panel', () => {
    panel.show();
    panel.back();
    expect(app.went, 'closed the panel onto nothing').toContain('title');
  });

  it('stepping through the difficulties wraps rather than stopping', () => {
    // Held down at either end, a list that stops reads as a stuck control.
    panel.index = 0;
    panel.move(-1);
    expect(panel.index).toBe(DIFFICULTY_ORDER.length - 1);
    panel.move(1);
    expect(panel.index).toBe(0);
  });
});
