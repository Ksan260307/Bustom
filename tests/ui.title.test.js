import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import {
  TitleScreen, ResultScreen, loadBests, loadBest, recordBest, clock,
} from '../src/ui/Title.js';
import { KEYS } from '../src/core/Store.js';
import { DIFFICULTY_ORDER } from '../src/game/SoloRun.js';
import { PRESETS } from '../src/core/Assembly.js';

// ============================================================
//  The front page, and the run it remembers.
//
//  The records are per-difficulty for a reason spelled out in the module:
//  one record for the whole game means the first HELL run buries every
//  easier setting for good, and somebody getting better on the easiest one
//  can never set a record again. A record that cannot be beaten is not a
//  record.
//
//  That change also had to carry the old single-record store forward, and
//  the carry-over is the part with no second chance: get it wrong once and
//  somebody's run is gone.
// ============================================================

const result = (over = {}) => ({
  difficulty: DIFFICULTY_ORDER[1], score: 1000, wave: 10, time: 300, ...over,
});

function fakeApp() {
  const app = {
    difficulty: DIFFICULTY_ORDER[1],
    went: [],
    mainAssembly: PRESETS.biped.build(),
    field: null,
    ui: {},
    setDifficulty(id) { app.difficulty = id; },
    setMode(m) { app.went.push(`mode:${m}`); },
    goTitle() { app.went.push('title'); },
    startSolo() { app.went.push('solo'); },
    openOptions() { app.went.push('options'); },
    openVersus() { app.went.push('versus'); },
  };
  return app;
}

describe('the run a player is proudest of', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('has nothing to show before anybody has run', () => {
    expect(loadBests()).toEqual({});
    expect(loadBest()).toBe(null);
    expect(loadBest(DIFFICULTY_ORDER[0])).toBe(null);
  });

  it('keeps a record, and says that it counted', () => {
    expect(recordBest(result({ score: 500 })), 'the first run always counts').toBe(true);
    expect(loadBest(DIFFICULTY_ORDER[1]).score).toBe(500);
  });

  it('and refuses one that did not beat it', () => {
    recordBest(result({ score: 900 }));
    expect(recordBest(result({ score: 400 })), 'a worse run was kept').toBe(false);
    expect(loadBest(DIFFICULTY_ORDER[1]).score).toBe(900);
  });

  it('keeps one per difficulty, so the hardest does not bury the rest', () => {
    /*
     * The whole point of the change. One record for the game meant a single
     * HELL run made every other setting unbeatable for ever.
     */
    recordBest(result({ difficulty: 'hell', score: 9000 }));
    recordBest(result({ difficulty: 'easy', score: 100 }));
    expect(loadBest('easy').score, 'the easy record was buried').toBe(100);
    expect(loadBest('hell').score).toBe(9000);
    expect(loadBest().score, 'the front page should show the best of all').toBe(9000);
  });

  it('and a better easy run still counts after a huge hard one', () => {
    recordBest(result({ difficulty: 'hell', score: 9000 }));
    expect(recordBest(result({ difficulty: 'easy', score: 200 })), 'unbeatable').toBe(true);
  });

  it('carries a record set before it was per-difficulty', () => {
    // The one-record store, written by a build that had only one.
    localStorage.setItem(KEYS.soloBest,
      JSON.stringify({ score: 4242, wave: 12, time: 400, difficulty: 'hard' }));
    expect(loadBest('hard')?.score, 'somebody lost the run they already had')
      .toBe(4242);
  });

  it('files an old record with no difficulty on it under the default', () => {
    localStorage.setItem(KEYS.soloBest, JSON.stringify({ score: 777, wave: 3, time: 90 }));
    expect(loadBest()?.score, 'an old record vanished').toBe(777);
  });

  it('does not let the old record overwrite a better new one', () => {
    recordBest(result({ difficulty: 'hard', score: 5000 }));
    localStorage.setItem(KEYS.soloBest,
      JSON.stringify({ score: 100, difficulty: 'hard', wave: 1, time: 10 }));
    expect(loadBest('hard').score).toBe(5000);
  });

  it('survives a store full of nonsense', () => {
    localStorage.setItem(KEYS.soloBests, 'not json at all');
    localStorage.setItem(KEYS.soloBest, '{{{');
    expect(() => loadBests()).not.toThrow();
    expect(loadBests()).toEqual({});
  });

  it('reads a run as a clock rather than as a pile of seconds', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(9)).toBe('0:09');
    expect(clock(75)).toBe('1:15');
    expect(clock(3600)).toBe('60:00');
    // Nothing sensible to show for a negative, so it shows zero.
    expect(clock(-5)).toBe('0:00');
  });
});

describe('the front page', () => {
  let dom;
  let app;

  beforeEach(() => {
    dom = installDom();
    app = fakeApp();
  });
  afterEach(() => { dom.restore(); });

  it('builds, and offers a way into every part of the game', () => {
    const screen = new TitleScreen(app);
    screen.render();
    const text = screen.el.textContent;
    for (const label of ['ソロプレイ', '対戦', 'ガレージ', 'テストフィールド',
      'リプレイ', '設定', 'キー設定']) {
      expect(text.includes(label), `no way to reach ${label}`).toBe(true);
    }
  });

  it('shows the record once there is one, and says which setting it was set on', () => {
    // Grouped, because a five-figure score run together is not a score.
    recordBest(result({ score: 8888, wave: 10 }));
    const screen = new TitleScreen(app);
    screen.render();
    const text = screen.el.textContent;
    expect(text, 'the record is not on the front page').toContain('8,888');
    expect(text, 'a per-difficulty record that does not say which').toContain('NORMAL');
    expect(text, 'how far the run got is half of what a record means')
      .toContain('10');
  });

  it('opens and closes', () => {
    const screen = new TitleScreen(app);
    screen.show();
    expect(screen.open).toBe(true);
    screen.close();
    expect(screen.open).toBe(false);
  });
});

describe('the screen at the end of a run', () => {
  let dom;

  beforeEach(() => { dom = installDom(); });
  afterEach(() => { dom.restore(); });

  it('builds without a record to compare against', () => {
    const screen = new ResultScreen(fakeApp());
    expect(() => screen.show?.(result())).not.toThrow();
  });
});
