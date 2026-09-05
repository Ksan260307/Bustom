import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { InputManager, DEFAULT_BINDINGS, ACTIONS } from '../src/zmf/InputManager.js';
import { installFakeDom } from './helpers/dom.js';

// ============================================================
//  Taking a key binding back.
//
//  The last pass added "undo" to three screens — settings, key bindings and
//  the replay list — and wrote tests for two of them. The one that missed
//  out is the only one of the three that snapshots a whole MAP rather than
//  a single value, which makes it the one most worth checking: a rebind can
//  touch two actions at once, because taking a key means taking it off
//  whoever had it, and a reset touches all of them.
//
//  The screen needs a document to draw into. The undo itself does not, so
//  this drives the manager the screen drives and keeps the same stack.
// ============================================================

/** What KeyConfig does, without the DOM it does it in. */
function screen(input) {
  return {
    input,
    stack: [],
    remember() {
      this.stack.push(input.bindingsToJSON());
      if (this.stack.length > 12) this.stack.shift();
    },
    undo() {
      const was = this.stack.pop();
      if (!was) return false;
      input.loadBindings(was);
      return true;
    },
  };
}

let dom;
let input;
let ui;

beforeEach(() => {
  dom = installFakeDom();
  input = new InputManager(dom.el);
  ui = screen(input);
});

afterEach(() => {
  input.dispose();
  dom.restore();
});

describe('one step back, on the key bindings', () => {
  it('has nothing to take back to start with', () => {
    expect(ui.undo()).toBe(false);
  });

  it('puts a moved key back where it was', () => {
    const was = input.keysFor('fire');
    ui.remember();
    input.bind('fire', 'KeyQ');
    expect(input.keysFor('fire')).toContain('KeyQ');
    ui.undo();
    expect(input.keysFor('fire')).toEqual(was);
  });

  it('puts back the key it was taken FROM, as well', () => {
    /*
     * The reason this one snapshots the whole map. Binding a key that
     * somebody else has takes it off them, so an undo that only restored
     * the row being edited would leave the other action holding nothing —
     * a control that has quietly stopped working, which is exactly what
     * the screen warns about when it happens on purpose.
     */
    const stolenFrom = input.actionFor(input.keysFor('boost')[0]);
    const theirKey = input.keysFor('boost')[0];
    const theirsBefore = input.keysFor(stolenFrom);
    ui.remember();
    input.bind('fire', theirKey);
    expect(input.keysFor(stolenFrom), 'it was taken').not.toEqual(theirsBefore);
    ui.undo();
    expect(input.keysFor(stolenFrom), 'and given back').toEqual(theirsBefore);
  });

  it('walks back one change at a time', () => {
    ui.remember();
    input.bind('fire', 'KeyQ');
    ui.remember();
    input.bind('fire', 'KeyZ');
    ui.undo();
    expect(input.keysFor('fire')).toContain('KeyQ');
    ui.undo();
    expect(input.keysFor('fire')).toEqual(DEFAULT_BINDINGS.fire);
  });

  it('takes back a reset, which touches everything', () => {
    input.bind('fire', 'KeyQ');
    input.bind('boost', 'KeyE');
    const before = input.bindingsToJSON();
    ui.remember();
    input.resetBindings();
    expect(input.keysFor('fire')).toEqual(DEFAULT_BINDINGS.fire);
    ui.undo();
    expect(input.bindingsToJSON()).toEqual(before);
  });

  it('does not remember for ever', () => {
    for (let i = 0; i < 20; i++) {
      ui.remember();
      input.bind('fire', `Key${String.fromCharCode(65 + (i % 26))}`);
    }
    expect(ui.stack.length).toBeLessThanOrEqual(12);
  });

  it('never leaves an action with nothing at all', () => {
    // `unbind` refuses to take the last key, and undo must not be a way
    // around that: a control with no key is a control that is gone.
    for (const key of [...input.keysFor('fire')]) input.unbind('fire', key);
    expect(input.keysFor('fire').length).toBeGreaterThan(0);
    ui.remember();
    ui.undo();
    for (const action of ACTIONS) {
      expect(input.keysFor(action).length, `${action} has a key`).toBeGreaterThan(0);
    }
  });

  it('carries the pad map with it', () => {
    // The pad became rebindable in the same pass. It travels in the same
    // snapshot, so undoing a key change does not silently leave a pad
    // change standing.
    const was = input.padButton('fire');
    ui.remember();
    input.bindPad('fire', 2);
    expect(input.padButton('fire')).toBe(2);
    ui.undo();
    expect(input.padButton('fire')).toBe(was);
  });
});
