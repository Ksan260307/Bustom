import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import { KeyConfig } from '../src/ui/KeyConfig.js';
import { InputManager, ACTION_LABEL } from '../src/zmf/InputManager.js';

// ============================================================
//  The key config panel itself.
//
//  There was already a test called `ui.keyconfig`, and it tested
//  InputManager — the layer underneath. The panel that people actually
//  press keys at had nothing on it at all: it builds its own DOM, and until
//  now there was no document in the tests to build one in.
//
//  What is worth checking here is not that a binding changes — that is
//  InputManager's job and it is covered. It is the panel's own promises:
//  that a key the browser needs cannot be taken, that arming a row and then
//  pressing Escape leaves the bindings exactly as they were, and that the
//  panel says which binding it took a key away from rather than silently
//  leaving one key doing two jobs.
// ============================================================

/** The canvas InputManager binds to. */
function stubCanvas() {
  return {
    style: {},
    addEventListener() {}, removeEventListener() {},
    requestPointerLock() {}, setPointerCapture() {}, releasePointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
}

describe('the key config panel', () => {
  let dom;
  let input;
  let panel;
  let changes;

  beforeEach(() => {
    dom = installDom();
    input = new InputManager(stubCanvas());
    changes = 0;
    panel = new KeyConfig(input, { onChange: () => { changes++; } });
    panel.show();
  });

  afterEach(() => { dom.restore(); });

  /** Press a key at the window, the way the panel listens for it. */
  const press = (code) => {
    for (const fn of dom.window._listeners.get('keydown') ?? []) {
      fn({ code, preventDefault() {}, stopPropagation() {} });
    }
  };

  it('builds itself, and opens and closes', () => {
    expect(panel.el).toBeTruthy();
    expect(panel.open).toBe(true);
    expect(panel.el.classList.contains('hidden')).toBe(false);
    panel.close();
    expect(panel.open).toBe(false);
    expect(panel.el.classList.contains('hidden')).toBe(true);
  });

  it('lists every action there is to bind', () => {
    // A panel that silently omits an action is a control nobody can reach.
    const text = panel.el.textContent;
    for (const action of Object.keys(ACTION_LABEL)) {
      const label = ACTION_LABEL[action];
      expect(text.includes(label), `${action} (${label}) is not on the panel`).toBe(true);
    }
  });

  it('will not let the browser keys be taken', () => {
    /*
     * Escape closes things, F5 reloads, F11 is fullscreen, F12 is the
     * inspector. Binding one of those to "fire" means a player who can no
     * longer leave the fight, and no way to unbind it either.
     */
    const before = [...input.keysFor('fire')];
    panel.listen('fire', 0);
    for (const code of ['F5', 'F11', 'F12']) {
      press(code);
      expect(input.keysFor('fire'), `${code} was captured`).toEqual(before);
    }
  });

  it('and Escape abandons the row rather than binding itself to it', () => {
    const before = [...input.keysFor('fire')];
    panel.listen('fire', 0);
    expect(panel.listening).toBeTruthy();
    press('Escape');
    expect(panel.listening, 'still waiting for a key').toBe(null);
    expect(input.keysFor('fire')).toEqual(before);
  });

  it('binds the key that was pressed, and stops listening', () => {
    panel.listen('fire', 0);
    press('KeyJ');
    expect(input.keysFor('fire')).toContain('KeyJ');
    expect(panel.listening).toBe(null);
    expect(changes, 'nothing was told the bindings moved').toBeGreaterThan(0);
  });

  it('takes a key away from whoever had it, and says so', () => {
    // One key doing two jobs is how a control scheme rots, so the panel
    // moves it and reports the move rather than duplicating it.
    panel.listen('fire', 0);
    press('KeyJ');
    panel.listen('up', 0);
    press('KeyJ');
    expect(input.keysFor('up')).toContain('KeyJ');
    expect(input.keysFor('fire'), 'two actions kept the same key')
      .not.toContain('KeyJ');
    expect(panel.el.textContent).toContain('KeyJ'.replace('Key', ''));
  });

  it('ignores a key pressed while no row is armed', () => {
    const before = JSON.stringify(input.bindings);
    press('KeyQ');
    press('KeyZ');
    expect(JSON.stringify(input.bindings)).toBe(before);
  });

  it('ignores keys entirely while it is closed', () => {
    panel.listen('fire', 0);
    panel.close();
    const before = [...input.keysFor('fire')];
    press('KeyM');
    expect(input.keysFor('fire')).toEqual(before);
  });

  it('puts everything back where it started', () => {
    const before = JSON.stringify(input.bindings);
    panel.listen('fire', 0);
    press('KeyJ');
    panel.listen('up', 0);
    press('KeyK');
    expect(JSON.stringify(input.bindings)).not.toBe(before);
    panel.reset();
    expect(JSON.stringify(input.bindings), 'reset did not restore the defaults')
      .toBe(before);
  });

  it('lets the last change be taken back', () => {
    // Added in an earlier pass across three screens; this is the one that
    // had no test on the screen itself.
    const before = [...input.keysFor('fire')];
    panel.listen('fire', 0);
    press('KeyJ');
    expect(input.keysFor('fire')).toContain('KeyJ');
    panel.undo();
    expect(input.keysFor('fire')).toEqual(before);
  });
});
