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

  it('draws what is on the screen before a list that has been left', () => {
    const s = studio();
    const left = [1, 2, 3].map((n) => { const c = canvas(); c.offsetParent = null; s.request({ name: `OLD${n}` }, c); return c; });
    const here = canvas();
    here.offsetParent = {};
    s.request({ name: 'NEW' }, here);
    s.tick();
    expect(here.shown).toBe('NEW');
    // The rest still get theirs, for when it is opened again.
    for (let i = 0; i < 3; i++) s.tick();
    expect(left.map((c) => c.shown)).toEqual(['OLD1', 'OLD2', 'OLD3']);
  });

  it('builds nothing until it is its turn, and waits for what has to be unpacked', async () => {
    const s = studio();
    const make = vi.fn(() => ({ name: 'BUILT' }));
    const built = canvas();
    const packed = canvas();
    s.request(async () => ({ name: 'UNPACKED' }), packed, 'slot');
    s.request(make, built, 'preset');
    expect(make).not.toHaveBeenCalled();
    s.tick();
    expect(built.shown, 'one still being unpacked holds nobody up').toBe('BUILT');
    await null;
    await null;
    s.tick();
    expect(packed.shown).toBe('UNPACKED');
    // Remembered by the name it was asked for under, and not built again.
    const again = canvas();
    s.request(make, again, 'preset');
    expect(again.shown).toBe('BUILT');
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('leaves out one that cannot be read, and goes on to the next', async () => {
    const s = studio();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good = canvas();
    s.request(() => { throw new Error('no'); }, canvas(), 'a');
    s.request(() => Promise.reject(new Error('no')), canvas(), 'b');
    s.request({ name: 'GOOD' }, good);
    s.tick();
    await null;
    expect(good.shown).toBe('GOOD');
    s.shoot = () => { throw new Error('no such shape'); };
    s.request({ name: 'BAD' }, canvas());
    expect(() => s.tick()).not.toThrow();
    warn.mockRestore();
  });

  it('does not keep them for ever', () => {
    const s = studio();
    for (let i = 0; i < 400; i++) { s.request({ name: `M${i}` }, canvas()); s.tick(); }
    expect(s.kept.size).toBeLessThanOrEqual(282);
  });
});
