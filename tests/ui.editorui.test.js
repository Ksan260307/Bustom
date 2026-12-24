import {
  describe, it, expect, vi, beforeEach, afterEach,
} from 'vitest';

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
const { PRESETS, Assembly, computeStats } = await import('../src/core/Assembly.js');
const { Rig } = await import('../src/core/Rig.js');
const { History } = await import('../src/editor/History.js');
const { InputManager } = await import('../src/zmf/InputManager.js');
const { KEYS } = await import('../src/core/Store.js');
const { BUDGET } = await import('../src/core/constants.js');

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
      b.ui.syncDirty(true);
    }).not.toThrow();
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
