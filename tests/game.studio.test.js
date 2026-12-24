import { describe, it, expect, vi } from 'vitest';
import { Studio } from '../src/game/Studio.js';

// ============================================================
//  Portraits: the queue, and not taking the same picture twice.
//
//  Taking one needs a graphics card. What decides whether the list you
//  choose a machine from stutters does not.
// ============================================================

function studio() {
  const s = new Studio({});
  s.shoot = vi.fn((json) => ({ width: 4, height: 4, of: json.name }));
  return s;
}

function canvas(isConnected = true) {
  const c = { isConnected, width: 0, height: 0, shown: null };
  c.getContext = () => ({ putImageData: (shot) => { c.shown = shot.of; } });
  return c;
}

describe('portraits', () => {
  it('takes one a frame, however many are asked for', () => {
    const s = studio();
    const cs = ['A', 'B', 'C'].map((name) => { const c = canvas(); s.request({ name }, c); return c; });
    expect(s.shoot).not.toHaveBeenCalled();
    s.tick();
    expect(cs.map((c) => c.shown)).toEqual(['A', null, null]);
    s.tick();
    s.tick();
    expect(cs.map((c) => c.shown)).toEqual(['A', 'B', 'C']);
    s.tick();
    expect(s.shoot).toHaveBeenCalledTimes(3);
  });

  it('keeps one, so a list rebuilt on every click costs nothing', () => {
    const s = studio();
    s.request({ name: 'A' }, canvas());
    s.tick();
    const again = canvas();
    s.request({ name: 'A' }, again);
    expect(again.shown, 'at once, without waiting for its turn').toBe('A');
    expect(s.shoot).toHaveBeenCalledTimes(1);
  });

  it('takes a new one when the machine has been changed', () => {
    const s = studio();
    s.request({ name: 'A', parts: 3 }, canvas());
    s.request({ name: 'A', parts: 4 }, canvas());
    s.tick();
    s.tick();
    expect(s.shoot).toHaveBeenCalledTimes(2);
  });

  it('passes over a canvas nobody can see any more', () => {
    const s = studio();
    const there = canvas();
    s.request({ name: 'A' }, canvas(false));
    s.request({ name: 'B' }, there);
    s.tick();
    expect(there.shown).toBe('B');
    expect(s.shoot).toHaveBeenCalledTimes(1);
  });

  it('does not keep them for ever', () => {
    const s = studio();
    for (let i = 0; i < 120; i++) { s.request({ name: `M${i}` }, canvas()); s.tick(); }
    expect(s.kept.size).toBeLessThanOrEqual(82);
  });
});
