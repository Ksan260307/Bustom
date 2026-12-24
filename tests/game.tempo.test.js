import { describe, it, expect } from 'vitest';
import { Tempo } from '../src/game/Tempo.js';

// ============================================================
//  Holding the clock, without ever touching the size of a step.
// ============================================================

const FRAME = 1 / 60;
/** What the fight is given over `n` frames of real time. */
const over = (t, n, allowed = true) => {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += t.take(FRAME, allowed);
  return sum;
};

describe('how fast the fight is let run', () => {
  it('is a clock, until somebody asks for something else', () => {
    const t = new Tempo();
    expect(t.idle).toBe(true);
    expect(over(t, 60)).toBeCloseTo(1, 9);
  });

  it('stops for as long as it was asked to and then carries on', () => {
    const t = new Tempo().hold(0.05);
    expect(t.take(FRAME)).toBe(0);
    // Three frames' worth, whatever the frames were cut into.
    expect(over(t, 5) + 0).toBeCloseTo(6 * FRAME - 0.05, 9);
    expect(t.idle).toBe(true);
  });

  it('two at once are one, and none of them is a freeze', () => {
    // Four machines going up together must not stop the game for four times
    // as long, and nothing may stop it for as long as somebody notices.
    const t = new Tempo().hold(0.05).hold(0.05).hold(0.05);
    expect(t.held).toBeCloseTo(0.05, 9);
    expect(new Tempo().hold(3).held).toBeLessThan(0.2);
  });

  it('slows down, and eases back rather than jumping', () => {
    const t = new Tempo().slow(0.4, 0.8);
    const rates = [];
    while (!t.idle) rates.push(t.take(FRAME) / FRAME);
    expect(rates[0]).toBeCloseTo(0.4, 5);
    expect(rates.at(-1)).toBeGreaterThan(0.9);
    for (let i = 1; i < rates.length; i++) {
      expect(rates[i] - rates[i - 1], `step ${i}`).toBeGreaterThanOrEqual(-1e-9);
      expect(rates[i] - rates[i - 1], `step ${i} is not a jump`).toBeLessThan(0.1);
    }
  });

  it('is never allowed to hold a clock that is not ours', () => {
    // A match is stepped by everybody's presses arriving. Holding one side
    // of it back is a side that falls behind.
    const t = new Tempo().hold(0.1).slow(0.3, 2);
    expect(over(t, 10, false)).toBeCloseTo(10 * FRAME, 9);
    expect(t.idle, 'and what was asked for is forgotten, not saved up').toBe(true);
  });
});
