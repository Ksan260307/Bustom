import { describe, it, expect, beforeEach } from 'vitest';
import {
  PAD_BUTTON, PAD_BINDINGS, defaultPadBindings, padButtonFor, padLabelFor, PAD_LABEL,
} from '../src/zmf/Gamepad.js';
import { ACTIONS, TOOL_ACTIONS } from '../src/zmf/InputManager.js';

// ============================================================
//  The controller half of the controls.
//
//  Every key in the game could be moved and not one pad button could:
//  `PAD_BINDINGS` was a constant with no screen and no store, so somebody
//  playing on a controller was stuck with whatever was decided for them and
//  had no way to find out what it was short of pressing everything.
//
//  Three actions had no button at all — layerA, layerB, layerC, sitting in
//  the "system" group beside `reset`, which has one — while four of the
//  sixteen buttons went unused. Exactly enough for the three.
// ============================================================

describe('what a controller can reach', () => {
  it('every fight action has a button or a stick', () => {
    // The four movement actions live on the left stick and correctly have
    // no button; everything else has to be pressable.
    const onTheStick = new Set(['forward', 'back', 'left', 'right']);
    for (const action of ACTIONS) {
      if (onTheStick.has(action) || TOOL_ACTIONS.includes(action)) continue;
      expect(padButtonFor(PAD_BINDINGS, action), `${action} has no pad button`)
        .toBeGreaterThanOrEqual(0);
    }
  });

  it('and the three that used to have none, specifically', () => {
    for (const action of ['layerA', 'layerB', 'layerC']) {
      expect(padButtonFor(PAD_BINDINGS, action), action).toBeGreaterThanOrEqual(0);
    }
  });

  it('one button does one job', () => {
    const seen = new Map();
    for (const [action, buttons] of Object.entries(PAD_BINDINGS)) {
      for (const b of buttons) {
        expect(seen.has(b), `${action} and ${seen.get(b)} share ${PAD_LABEL[b]}`).toBe(false);
        seen.set(b, action);
      }
    }
  });

  it('every button it names is a button that exists', () => {
    const real = new Set(Object.values(PAD_BUTTON));
    for (const [action, buttons] of Object.entries(PAD_BINDINGS)) {
      for (const b of buttons) expect(real.has(b), `${action} -> ${b}`).toBe(true);
    }
  });

  it('every button has a name somebody could read', () => {
    // Named by POSITION, not by letter: which letter is on the bottom face
    // button depends on whose controller it is.
    for (const b of Object.values(PAD_BUTTON)) {
      expect(typeof PAD_LABEL[b], `button ${b}`).toBe('string');
    }
    expect(padLabelFor(PAD_BINDINGS, 'fire')).toBe('R2');
    expect(padLabelFor(PAD_BINDINGS, 'nonesuch'), 'and nothing reads as a dash').toBe('—');
  });
});

describe('the default map is a copy, not the map', () => {
  it('two readers cannot edit each other', () => {
    // It used to be handed out by reference as a default argument, so a
    // rebind on one reader would have moved a button on every other one —
    // including the constant everything else compares against.
    const a = defaultPadBindings();
    const b = defaultPadBindings();
    a.fire = [PAD_BUTTON.SOUTH];
    expect(b.fire).toEqual(PAD_BINDINGS.fire);
    expect(PAD_BINDINGS.fire, 'and the original is untouched')
      .toEqual([PAD_BUTTON.R2]);
  });
});

describe('moving a button', () => {
  /** The manager without a browser: only what `bindPad` touches. */
  function manager() {
    return {
      pad: { bindings: defaultPadBindings() },
      bindings: {},
      onBindingsChanged() {},
      bindPad(action, button) {
        const map = this.pad.bindings;
        let stolen = null;
        for (const [other, list] of Object.entries(map)) {
          if (other === action || !list.includes(button)) continue;
          map[other] = list.filter((b) => b !== button);
          stolen = other;
        }
        map[action] = [button];
        return stolen;
      },
    };
  }

  let m;
  beforeEach(() => { m = manager(); });

  it('puts the action on the button', () => {
    m.bindPad('fire', PAD_BUTTON.WEST);
    expect(padButtonFor(m.pad.bindings, 'fire')).toBe(PAD_BUTTON.WEST);
  });

  it('takes the button off whoever had it, and says who', () => {
    // Same rule as a key: one button, one job. Silently leaving two
    // actions on one button is how a control quietly stops working.
    const stolen = m.bindPad('fire', PAD_BUTTON.NORTH);
    expect(stolen).toBe('reset');
    expect(padButtonFor(m.pad.bindings, 'reset')).toBe(-1);
  });

  it('says nothing was taken when the button was free', () => {
    // There is not one free to begin with: layer A lets go of its own.
    expect(m.bindPad('layerA', PAD_BUTTON.WEST)).toBe('dash');
    expect(m.bindPad('layerB', PAD_BUTTON.UP)).toBe(null);
  });
});
