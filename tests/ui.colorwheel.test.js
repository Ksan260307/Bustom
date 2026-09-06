import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import { ColorWheel } from '../src/ui/ColorWheel.js';
import { hexToCss } from '../src/core/Palette.js';

// ============================================================
//  Choosing a colour.
//
//  Small, and the one place in the editor where a value is dragged rather
//  than typed — so the thing worth pinning is not the maths, which Palette
//  already covers, but the dragging: that a pick reaches the machine while
//  the button is down, and stops reaching it when the button comes up.
//
//  It had the same asymmetry that took the fight screen down earlier this
//  round: the pointer RELEASE was wrapped against throwing and the pointer
//  CAPTURE was not. Capturing a pointer that is not down throws, and here
//  `dragging` is set before the capture is attempted — so a throw skipped
//  the pick and left the wheel following the mouse for ever, repainting the
//  machine on every move with nothing held down.
// ============================================================

/** A pointer event as the wheel reads it. */
const at = (x, y, id = 1) => ({
  pointerId: id, clientX: x, clientY: y,
  preventDefault() {}, stopPropagation() {},
});

/** Fire one of the wheel's own canvas listeners. */
function send(wheel, type, event) {
  for (const fn of wheel.canvas._listeners.get(type) ?? []) fn(event);
}

describe('the colour wheel', () => {
  let dom;
  let picked;
  let wheel;

  beforeEach(() => {
    dom = installDom();
    picked = [];
    wheel = new ColorWheel((hex) => picked.push(hex));
  });

  afterEach(() => { dom.restore(); });

  it('builds itself, and starts on a colour rather than on nothing', () => {
    expect(wheel.el).toBeTruthy();
    expect(wheel.canvas).toBeTruthy();
    expect(Number.isFinite(wheel.h)).toBe(true);
    expect(wheel.s).toBeGreaterThanOrEqual(0);
    expect(wheel.s).toBeLessThanOrEqual(1);
  });

  it('picks while the button is down', () => {
    send(wheel, 'pointerdown', at(60, 20));
    expect(picked.length, 'pressing the wheel picked nothing').toBeGreaterThan(0);
    const first = picked.length;
    send(wheel, 'pointermove', at(80, 40));
    expect(picked.length, 'dragging did not keep picking').toBeGreaterThan(first);
  });

  it('and stops when it comes up', () => {
    send(wheel, 'pointerdown', at(60, 20));
    send(wheel, 'pointerup', at(60, 20));
    const settled = picked.length;
    send(wheel, 'pointermove', at(10, 10));
    expect(picked.length, 'still following the mouse with nothing held')
      .toBe(settled);
  });

  it('does not follow the mouse before it has been pressed at all', () => {
    send(wheel, 'pointermove', at(30, 30));
    expect(picked.length).toBe(0);
  });

  it('survives a pointer that cannot be captured', () => {
    /*
     * The real failure this guards. `setPointerCapture` throws for a
     * pointer that is not currently down; the release beside it had been
     * wrapped for that and the capture had not.
     */
    wheel.canvas.setPointerCapture = () => {
      throw new DOMException('InvalidStateError');
    };
    expect(() => send(wheel, 'pointerdown', at(60, 20))).not.toThrow();
    expect(picked.length, 'the pick was skipped').toBeGreaterThan(0);

    // And the worse half: it must still stop when the button comes up.
    send(wheel, 'pointerup', at(60, 20));
    const settled = picked.length;
    send(wheel, 'pointermove', at(5, 5));
    expect(picked.length, 'left following the mouse for ever').toBe(settled);
  });

  it('survives a release that cannot be released', () => {
    wheel.canvas.releasePointerCapture = () => {
      throw new DOMException('InvalidStateError');
    };
    send(wheel, 'pointerdown', at(60, 20));
    expect(() => send(wheel, 'pointerup', at(60, 20))).not.toThrow();
  });

  it('takes a colour typed in as text', () => {
    wheel.hexInput.value = '#ff8800';
    for (const fn of wheel.hexInput._listeners.get('change') ?? []) fn({});
    expect(picked.length, 'a typed colour reached nothing').toBeGreaterThan(0);
    expect(hexToCss(picked[picked.length - 1]).toLowerCase()).toBe('#ff8800');
  });

  it('and refuses one that is not a colour without losing the one it had', () => {
    const before = wheel.h;
    wheel.hexInput.value = 'not a colour';
    for (const fn of wheel.hexInput._listeners.get('change') ?? []) fn({});
    expect(wheel.h, 'nonsense text moved the colour').toBe(before);
  });

  it('keeps the picked colour inside the wheel however far the drag goes', () => {
    // Dragged well outside the circle, the saturation still has to be a
    // saturation — the radius is clamped for exactly this.
    send(wheel, 'pointerdown', at(9999, 9999));
    expect(wheel.s).toBeLessThanOrEqual(1);
    expect(wheel.s).toBeGreaterThanOrEqual(0);
    expect(wheel.h).toBeGreaterThanOrEqual(0);
    expect(wheel.h).toBeLessThan(360);
  });

  it('reports a colour the rest of the game can use', () => {
    send(wheel, 'pointerdown', at(60, 20));
    for (const hex of picked) {
      expect(Number.isInteger(hex), `${hex} is not a colour`).toBe(true);
      expect(hex).toBeGreaterThanOrEqual(0);
      expect(hex).toBeLessThanOrEqual(0xffffff);
    }
  });
});
