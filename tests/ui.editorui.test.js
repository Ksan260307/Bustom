import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

// The workbench builds a real sky through PMREMGenerator, which wants a real
// WebGL renderer. Nothing about the panels depends on it.
vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

const { installDom } = await import('./helpers/dom.js');
const { EditorUI } = await import('../src/ui/EditorUI.js');
const { EditorScene } = await import('../src/editor/EditorScene.js');
const { Assembly, computeStats } = await import('../src/core/Assembly.js');
const { PRESETS, PRESET_LIST } = await import('../src/core/Roster.js');
const { EQUIP_META } = await import('../src/core/constants.js');
const { Rig } = await import('../src/core/Rig.js');
const { History } = await import('../src/editor/History.js');
const { InputManager } = await import('../src/zmf/InputManager.js');
const { KEYS } = await import('../src/core/Store.js');
const { BUDGET, EQUIP } = await import('../src/core/constants.js');
const { TOOL } = await import('../src/editor/EditorScene.js');
const { SHAPE_IDS } = await import('../src/core/Shapes.js');
const { shapeIcon } = await import('../src/ui/ShapeIcon.js');
const { setLocale } = await import('../src/ui/i18n.js');

// ============================================================
//  The workbench panels.
//
//  Three thousand lines, and the largest thing in the game with nothing on
//  it — which is also why it is last: it wants a document, a scene, an
//  input manager and a history before it will build at all.
//
//  What is worth holding is not the layout. It is the read-outs, because
//  every one of them is a claim about the machine that a builder makes
//  decisions from: how heavy it is, how much of the budget is gone, and —
//  newly — what it costs to draw, which no budget counts and which nothing
//  showed until this round.
// ============================================================

function bench(assembly = PRESETS.biped.build()) {
  const dom = installDom();
  const canvas = dom.document.createElement('canvas');
  const editor = new EditorScene({ renderer: {}, canvas, post: null });
  editor.setAssembly(assembly);
  const app = {
    editor,
    assembly,
    partAssembly: new Assembly('PART'),
    history: new History(),
    input: new InputManager(canvas),
    library: { list: () => [], all: () => [] },
    settings: null,
    slots: () => [],
    setTool() {},
    setMode() {},
  };
  const ui = new EditorUI(dom.body, app);
  return { dom, ui, app, editor, assembly };
}

/** The stat strip, as label -> text. */
function strip(ui) {
  const out = {};
  for (const cell of ui.specStrip.querySelectorAll('.speccell')) {
    const k = cell.querySelector('.k')?.textContent ?? '';
    const v = cell.querySelector('.v')?.textContent ?? '';
    out[k] = v;
  }
  return out;
}

describe('the workbench panels', () => {
  let made;

  beforeEach(() => { made = []; });
  afterEach(() => {
    for (const b of made) { try { b.dom.restore(); } catch { /* already gone */ } }
  });

  it('builds against a real machine', () => {
    const b = bench(); made.push(b);
    expect(b.ui).toBeTruthy();
    expect(b.ui.specStrip, 'no stat strip').toBeTruthy();
  });

  it('reports the numbers a builder decides from', () => {
    const b = bench(); made.push(b);
    const stats = computeStats(b.assembly, new Rig(b.assembly));
    b.ui.renderStats(stats);
    const cells = strip(b.ui);
    for (const label of ['質量', '機動', '耐久', '脚', 'パーツ']) {
      expect(cells[label], `no ${label} on the strip`).toBeTruthy();
    }
  });

  it('and what the machine costs to draw', () => {
    /*
     * Every budget in the game counts the DOCUMENT — blocks, bones, plates,
     * cells. What the graphics card is handed is meshes, and nothing
     * connected the two, so a builder could not see the number and could
     * not make a decision about it. The largest machine that fits every
     * limit is 258 of them; four on a field is a million triangles.
     */
    const b = bench(); made.push(b);
    const stats = computeStats(b.assembly, new Rig(b.assembly));
    b.ui.renderStats(stats);
    const shown = strip(b.ui)['描画'];
    expect(shown, 'nothing says what it costs to draw').toBeTruthy();
    expect(Number(shown), 'the draw count is not a number').toBe(stats.meshCount);
    expect(stats.meshCount).toBeGreaterThan(0);
  });

  it('and says nothing about drawing when there is no rig to ask', () => {
    // Stats get computed from the document alone in plenty of places. A row
    // reading "0" would be a lie; no row is the honest answer.
    const b = bench(); made.push(b);
    b.ui.renderStats(computeStats(b.assembly));
    expect(strip(b.ui)['描画'], 'invented a draw count').toBeUndefined();
  });

  it('warns when a machine is getting heavy for the editor itself', () => {
    const b = bench(); made.push(b);
    const stats = computeStats(b.assembly, new Rig(b.assembly));
    b.ui.renderStats(stats);
    const cell = [...b.ui.specStrip.querySelectorAll('.speccell')]
      .find((c) => c.querySelector('.k')?.textContent === 'パーツ');
    expect(cell, 'no part count').toBeTruthy();
    // A biped is well inside every limit, so nothing should be shouting.
    expect(cell.querySelector('.v').className.includes('warn'),
      'warned about an ordinary machine').toBe(false);
  });

  it('shows the welcome once, and never again', () => {
    /*
     * Four lines, once, dismissed for ever — not a tutorial. A welcome that
     * comes back is the thing people close without reading.
     */
    const b = bench(); made.push(b);
    b.ui.offerFirstRun();
    expect(b.ui.firstRun.classList.contains('hidden'), 'the welcome never opened')
      .toBe(false);

    b.ui.foldFirstRun();
    expect(b.ui.firstRun.classList.contains('hidden')).toBe(true);
    expect(localStorage.getItem(KEYS.seenWelcome), 'nothing was remembered')
      .toBeTruthy();

    /*
     * A second visit, with the flag already set.
     *
     * Built in the SAME document deliberately: `installDom` hands out a
     * fresh localStorage each time, so standing up a whole new bench here
     * would wipe the very flag being tested and the check would pass on a
     * technicality — the welcome would be hidden because nothing had ever
     * asked for it, not because it was remembered.
     */
    const second = new EditorUI(b.dom.body, b.app);
    second.offerFirstRun();
    expect(second.firstRun.classList.contains('hidden'),
      'the welcome came back on a later visit').toBe(true);
  });

  it('says something to the player when asked to', () => {
    const b = bench(); made.push(b);
    b.ui.toastMsg('武器は4枚までです');
    expect(b.dom.body.textContent, 'the message reached nothing')
      .toContain('武器は4枚までです');
  });

  it('draws an inspector for a selection, and for none', () => {
    const b = bench(); made.push(b);
    expect(() => b.ui.renderInspector(null)).not.toThrow();
    const empty = b.ui.inspectorEl?.textContent ?? '';
    expect(empty.length, 'an empty inspector says nothing at all')
      .toBeGreaterThan(0);

    const part = b.assembly.list().find((p) => p.kind !== 'bone');
    expect(() => b.ui.renderInspector([part])).not.toThrow();
  });

  it('redraws every panel without complaint', () => {
    const b = bench(); made.push(b);
    expect(() => {
      b.ui.syncAll();
      b.ui.renderLibrary();
      b.ui.renderHistory();
      b.ui.renderSlots();
      b.ui.renderSelectionSets([]);
      b.ui.syncVisibility(0, 0);
      b.ui.syncDirty();
    }).not.toThrow();
  });

  it('has no Japanese in it, in English', () => {
    // Every label on the bench goes through `t`, except the ones that did
    // not: the bones and the plates in the list of parts, and what a plate
    // does, were in Japanese whatever the rest of the screen was in.
    setLocale('en');
    try {
      const b = bench(); made.push(b);
      for (const type of Object.values(EQUIP)) b.ui.syncEquipType(type);
      const kinds = ['core', 'block', 'bone', 'equip'];
      for (const kind of kinds) {
        const part = b.assembly.list().find((p) => p.kind === kind);
        expect(part, kind).toBeTruthy();
        b.editor.select(part.id);
        b.ui.renderInspector([part]);
        const read = [b.ui.leftPanel, b.ui.rightPanel, b.ui.topbar, b.ui.hint]
          .map((el) => el.textContent).join(' ');
        expect(read.match(/[ぁ-んァ-ヶ一-龠]{2,}[^ ]{0,12}/g) ?? [], kind).toEqual([]);
      }
    } finally { setLocale('ja'); }
  });

  it('says what kind of machine it is on the core, and changes it from there', () => {
    const b = bench(); made.push(b);
    const { core } = b.assembly;
    b.editor.select(core.id);
    b.ui.renderInspector([core]);
    const button = (label) => [...b.ui.inspectorEl.querySelectorAll('button')]
      .find((el) => el.textContent === label);
    expect(button('標準').getAttribute('aria-pressed')).toBe('true');
    const read = b.ui.inspectorEl.textContent;
    expect(read.indexOf('特性'), 'above how big it is').toBeLessThan(read.indexOf('寸法'));
    button('戦闘機').click();
    expect(b.assembly.core.trait).toBe('fighter');
    expect(button('戦闘機').getAttribute('aria-pressed')).toBe('true');
    expect(b.ui.inspectorEl.textContent).toContain('ローリング');
    button('動物型').click();
    expect(b.assembly.core.trait).toBe('beast');
    expect(b.ui.inspectorEl.textContent).toContain('動物のように歩く');
    button('虫型').click();
    expect(b.assembly.core.trait).toBe('insect');
    expect(button('動物型').getAttribute('aria-pressed')).toBe('false');
    b.ui.renderInspector([b.assembly.list().find((p) => p.kind === 'block' && p.id !== core.id)]);
    expect(button('戦闘機'), 'and on nothing but the core').toBeUndefined();
  });

  it('puts the piece in hand first, and where it is after that', () => {
    const b = bench(); made.push(b);
    const part = b.assembly.list().find((p) => p.kind === 'block' && p.id !== b.assembly.rootId);
    b.editor.select(part.id);
    b.ui.renderInspector([part]);
    const read = b.ui.inspectorEl.textContent;
    expect(read.indexOf('寸法')).toBeGreaterThan(-1);
    expect(read.indexOf('寸法')).toBeLessThan(read.indexOf('位置'));
    expect(read.indexOf('削除')).toBeLessThan(read.indexOf('寸法'));
  });

  it('says what the mouse does with THIS tool', () => {
    // With a part or a brush in hand the left button works and the right one
    // turns the view. The strip said the left one turned it, always.
    const b = bench(); made.push(b);
    const says = () => b.ui.hint.children.map((el) => el.textContent);
    b.editor.clearSelection();
    b.ui.syncHint();
    expect(says()).toContain('左ドラッグ回転');
    for (const tool of [TOOL.BLOCK, TOOL.EQUIP, TOOL.BONE_ARM, TOOL.CARVE, TOOL.PAINT]) {
      b.editor.setTool(tool);
      b.ui.syncTool(tool);
      expect(says(), tool).toContain('右ドラッグ回転');
      expect(says(), tool).not.toContain('左ドラッグ回転');
      expect(b.editor.controls.mouseButtons.LEFT, tool).toBe(null);
    }
  });

  it('compares a machine with itself, and not with the part on the other bench', () => {
    const b = bench(); made.push(b);
    const heavy = computeStats(b.assembly, new Rig(b.assembly));
    const mark = () => b.ui.specStrip.querySelectorAll('.v')[0].className;
    b.app.mode = 'edit';
    b.ui.renderStats(heavy);
    b.app.mode = 'part';
    b.ui.renderStats({ ...heavy, mass: 1 });
    b.app.mode = 'edit';
    b.ui.renderStats(heavy);
    expect(mark()).not.toMatch(/up|down/);
    b.ui.renderStats({ ...heavy, mass: heavy.mass + 1 });
    expect(mark()).toMatch(/up/);
  });

  it('has a picture for every shape there is', () => {
    const b = bench(); made.push(b);
    for (const id of SHAPE_IDS) {
      expect(shapeIcon(id).tagName.toLowerCase(), id).toBe('canvas');
      const btn = b.ui.newShapeButtons.get(id);
      expect(btn.getAttribute('aria-label'), `${id} has no name to be read out`).toBeTruthy();
    }
  });

  describe('the shelf', () => {
    it('has every machine on it, and what each one is', () => {
      const b = bench(); made.push(b);
      const asked = [];
      b.app.studio = { request: (what, canvas, key) => asked.push([what, key]) };
      b.app.slots = () => [{ id: 's1', name: 'MINE', at: 0, json: b.assembly.toJSON() }];
      b.ui.shelf.show();
      const cards = b.ui.shelf.list.querySelectorAll('.shelfcard');
      expect(cards.length).toBe(PRESET_LIST.length + 2);
      expect(cards[0].textContent).toContain('MINE');
      for (const p of PRESET_LIST) {
        const card = cards.find((c) => c.textContent.includes(p.label));
        const said = card?.querySelector('.signs')?.textContent;
        expect(said, p.id).toBeTruthy();
        for (const id of p.arms.slice(0, 3)) expect(said, p.id).toContain(EQUIP_META[id].label);
        expect(said.includes(`+${p.arms.length - 3}`), p.id).toBe(p.arms.length > 3);
        // What it is looked for by is nobody's business but the search box's.
        expect(card.textContent, p.id).toBe(p.label + said);
      }
      // One of somebody's own is read off the machine, the same as the rest.
      expect(cards[0].querySelector('.signs').textContent).toBeTruthy();
      // Asked for, and not built: nothing stands up until its turn comes.
      expect(asked.length).toBe(cards.length);
      expect(asked.every(([what]) => typeof what === 'function')).toBe(true);
      expect(new Set(asked.map(([, key]) => key)).size).toBe(cards.length);
    });

    it('is made shorter by how big, and never says which ones are odd', () => {
      const b = bench(); made.push(b);
      b.app.slots = () => [];
      b.ui.shelf.show();
      const { shelf } = b.ui;
      const cards = () => shelf.list.querySelectorAll('.shelfcard').map((c) => c.querySelector('b').textContent);
      const press = (name) => shelf.side.querySelectorAll('.cattab').find((x) => x.textContent.startsWith(name)).click();
      const those = (f) => PRESET_LIST.filter(f).length;
      // The mix of the hundred is ours to keep, not a drawer in the shelf.
      expect(shelf.el.textContent).not.toMatch(/正統派|変わり種|奇抜|系統/);
      press('大型');
      expect(cards().length).toBe(those((p) => p.size === 'large'));
      // Again is off again.
      press('大型');
      expect(cards().length).toBe(PRESET_LIST.length + 1);
      press('小型');
      press('すべて');
      expect(cards().length).toBe(PRESET_LIST.length + 1);
      // A word is looked for everywhere, however it was typed.
      press('極小');
      const find = (word) => { shelf.search.value = word; shelf.render(); return cards(); };
      const named = (f) => PRESET_LIST.filter(f).map((p) => p.label);
      // By what it is holding, by how it gets about, and by what it looks like.
      expect(find('すないぱー')).toEqual(named((p) => p.arms.includes('sniper')));
      expect(find('戦闘機')).toEqual(named((p) => p.by === 'jet'));
      expect(find('狼')).toEqual(['FANG']);
      expect(find('ぱそこん')).toEqual([]);
      shelf.search.value = 'ｔｉｔａｎ';
      shelf.render();
      expect(cards()).toEqual(['TITAN']);
    });

    it('stays up until something was opened', async () => {
      const b = bench(); made.push(b);
      const said = [false, true];
      b.app.loadPreset = async () => said.shift();
      b.ui.shelf.show();
      const card = b.ui.shelf.list.querySelectorAll('.shelfcard')[0];
      const press = async () => {
        card.dispatchEvent({ type: 'click', target: card });
        await new Promise((r) => { setTimeout(r, 0); });
      };
      await press();
      expect(b.ui.shelf.open, 'a no goes back to the shelf').toBe(true);
      await press();
      expect(b.ui.shelf.open).toBe(false);
    });
  });

  describe('asking for a name', () => {
    const press = (ui, key, more = {}) => ui.ask.el.dispatchEvent({
      type: 'keydown', key, target: ui.ask.input,
      preventDefault() {}, stopPropagation() {}, ...more,
    });

    it('is not left to a browser that may not have one', () => {
      // Electron has no `window.prompt`: it throws. Three buttons did nothing
      // in the game as shipped and worked everywhere it was tried out.
      const src = ['../src/ui/EditorUI.js', '../src/main.js', '../src/editor/EditorScene.js']
        .map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('');
      expect(src).not.toMatch(/\b(prompt|confirm)\(/);
    });

    it('answers with what was typed, or with nothing', async () => {
      const b = bench(); made.push(b);
      const yes = b.ui.ask.text('名前', { value: 'ONE' });
      expect(b.ui.ask.open).toBe(true);
      expect(b.ui.ask.input.value).toBe('ONE');
      b.ui.ask.input.value = 'TWO';
      press(b.ui, 'Enter');
      expect(await yes).toBe('TWO');
      expect(b.ui.ask.open).toBe(false);

      const no = b.ui.ask.text('名前');
      press(b.ui, 'Escape');
      expect(await no).toBe(null);
    });

    it('takes yes or no, on a button that says what it does', async () => {
      const b = bench(); made.push(b);
      const { ask } = b.ui;
      const asked = ask.sure('72個のパーツを削除します', { yes: '削除する', danger: true });
      expect(ask.ok.textContent).toBe('削除する');
      expect(ask.ok.className).toBe('danger');
      expect(ask.input.classList.contains('hidden'), 'nothing to type').toBe(true);
      ask.ok.dispatchEvent({ type: 'click', target: ask.ok });
      expect(await asked).toBe(true);
      const no = ask.sure('もう一度');
      ask.cancel();
      expect(await no).toBe(false);
      // And the next one that wants a name has somewhere to put it.
      ask.text('名前');
      expect(ask.input.classList.contains('hidden')).toBe(false);
      expect(ask.ok.className).toBe('primary');
    });

    it('asks before taking a limb off, and takes it off on a yes', async () => {
      const b = bench(); made.push(b);
      b.editor.onConfirm = (_kind, req) => b.ui.confirmAction(req);
      const chest = b.assembly.list().find((p) => p.label === 'CHEST');
      const size = b.assembly.size;
      b.editor.select(chest.id);
      b.editor.deleteSelected({ ask: true });
      expect(b.assembly.size, 'gone before the answer').toBe(size);
      b.ui.ask.cancel();
      await null;
      expect(b.assembly.size).toBe(size);
      b.editor.deleteSelected({ ask: true });
      b.ui.ask._yes();
      await new Promise((r) => { setTimeout(r, 0); });
      expect(b.assembly.size).toBeLessThan(size - 8);
    });

    it('waits for a conversion to be settled before taking Enter for yes', async () => {
      const b = bench(); made.push(b);
      const asked = b.ui.ask.text('名前');
      press(b.ui, 'Enter', { isComposing: true });
      press(b.ui, 'Enter', { keyCode: 229 });
      expect(b.ui.ask.open, 'the Enter that picks the kanji').toBe(true);
      b.ui.ask.input.value = '蒼';
      press(b.ui, 'Enter');
      expect(await asked).toBe('蒼');
    });

    it('never leaves the first of two questions waiting', async () => {
      const b = bench(); made.push(b);
      const first = b.ui.ask.text('ひとつめ');
      const second = b.ui.ask.text('ふたつめ');
      expect(await first).toBe(null);
      b.ui.ask.cancel();
      expect(await second).toBe(null);
    });
  });

  it('drags by the grid it says it drags by', () => {
    const b = bench(); made.push(b);
    b.editor.setSnapStep(0.05);
    expect(b.editor.gizmo.translationSnap).toBe(0.05);
    b.editor.setSnap(false);
    b.editor.setSnapStep(0.5);
    expect(b.editor.gizmo.translationSnap, 'off is off').toBe(null);
    b.editor.setSnap(true);
    expect(b.editor.gizmo.translationSnap).toBe(0.5);
  });

  it('opens the library with the tool that places from it, and photographs it then', () => {
    const b = bench(); made.push(b);
    const asked = [];
    const json = Assembly.createPart('ARM').toJSON();
    b.app.studio = { request: (what, canvas, key) => asked.push([what, canvas.className, key]) };
    b.app.library.list = () => [
      { id: 'a', name: 'ARM', updatedAt: 1, json }, { id: 'b', name: 'LEG', updatedAt: 2, json },
    ];
    b.ui.renderLibrary();
    expect(asked, 'nobody has looked in there').toEqual([]);
    const folded = () => b.ui.librarySection.classList.contains('folded');
    b.editor.setTool(TOOL.BLOCK);
    b.ui.syncTool(TOOL.BLOCK);
    expect(folded()).toBe(true);
    b.editor.setTool(TOOL.STAMP);
    b.ui.syncTool(TOOL.STAMP);
    expect(folded()).toBe(false);
    expect(asked).toEqual([[json, 'libsketch', 'part:a:1'], [json, 'libsketch', 'part:b:2']]);
    // Written over since, it is a different picture.
    b.app.library.list = () => [{ id: 'a', name: 'ARM', updatedAt: 9, json }];
    b.ui.renderLibrary();
    expect(asked.at(-1)[2]).toBe('part:a:9');
  });

  it('does not offer to place parts where there are none to pick', () => {
    const b = bench(); made.push(b);
    const hidden = () => [b.ui.librarySection, b.ui.toolButtons.get(TOOL.STAMP)]
      .map((el) => el.classList.contains('hidden'));
    b.ui.syncMode('part');
    expect(hidden()).toEqual([true, true]);
    b.ui.syncMode('edit');
    expect(hidden()).toEqual([false, false]);
  });

  it('lines things up along the way that is lit', () => {
    const b = bench(); made.push(b);
    const asked = [];
    b.editor.arrangeSelected = (axis, how) => asked.push(`${axis} ${how}`);
    b.editor.repeatSelected = (axis, n) => asked.push(`${axis} ${n}`);
    const press = (word) => {
      const btn = b.ui.alignGroup.querySelectorAll('button').find((el) => el.textContent.startsWith(word));
      btn.dispatchEvent({ type: 'click', target: btn });
      return btn;
    };
    press('揃える');
    expect(press('上下').classList.contains('active')).toBe(true);
    press('手前で');
    press('前後');
    press('×4');
    expect(asked).toEqual(['x align', 'y min', 'z 3']);
  });

  it('makes what is picked bigger and smaller on the brackets', () => {
    // It asked a Set for its `length`, so it had never once happened.
    const b = bench(); made.push(b);
    const part = b.assembly.list().find((p) => p.kind === 'block' && p.id !== b.assembly.rootId);
    b.editor.active = true;
    b.editor.select(part.id);
    const was = [...part.size];
    b.editor._key({ code: 'BracketRight', preventDefault() {} });
    const now = b.assembly.get(part.id).size;
    expect(now[0] * now[1] * now[2]).toBeGreaterThan(was[0] * was[1] * was[2]);
  });

  it('builds both arms, and not an arm and a shoulder', () => {
    // Only the first bone of a limb was mirrored: one arm of two bones on
    // the right, and one bone sticking out on the left.
    const bare = new Assembly('ARMS');
    bare.addCore();
    const b = bench(bare); made.push(b);
    b.editor.setSymmetry(true);
    b.editor.select(bare.rootId);
    b.editor.addLimb('arm', { segments: 2, foot: true });
    const reach = (id) => {
      const part = bare.get(id);
      return [part.kind, part.kind === 'bone' ? part.length : part.size, part.children.map(reach)];
    };
    const arms = bare.core.children;
    expect(arms.length).toBe(2);
    expect(reach(arms[0])[2].length, 'an arm is more than its first bone').toBe(1);
    expect(reach(arms[1])).toEqual(reach(arms[0]));
    const [a, c] = arms.map((id) => bare.get(bare.get(id).children[0]).mount);
    expect(a.pos, 'one set of numbers between two arms').not.toBe(c.pos);
    // Each side of the middle, and turned the other way at every joint.
    b.editor.rebuild();
    const at = (id) => b.editor.rig.nodes.get(id).group
      .getWorldPosition(new THREE.Vector3());
    const [right, left] = arms.map((id) => at(bare.get(id).children[0]));
    expect(left.x).toBeCloseTo(-right.x, 4);
    expect(left.y).toBeCloseTo(right.y, 4);
    const names = bare.list().filter((p) => p.kind === 'block').map((p) => p.label);
    expect(new Set(names).size, names.join(', ')).toBe(2);
  });

  it('survives a machine with nothing on it', () => {
    // A bare core is a legal document and the first thing a new build is.
    const bare = new Assembly('BARE');
    bare.addCore();
    const b = bench(bare); made.push(b);
    expect(() => b.ui.renderStats(computeStats(bare, new Rig(bare)))).not.toThrow();
    expect(strip(b.ui)['脚'], 'a legless machine broke the strip').toBe('0');
  });

  it('and one at the edge of what the budget allows', () => {
    const b = bench(); made.push(b);
    const stats = computeStats(b.assembly, new Rig(b.assembly));
    expect(() => b.ui.renderStats({ ...stats, blockCount: BUDGET.block }))
      .not.toThrow();
  });
});
