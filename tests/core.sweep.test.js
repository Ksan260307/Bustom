import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { SWEEP, Sweeper } from '../src/core/Sweep.js';

// ============================================================
//  When the rubbish goes out.
//
//  A big sweep is two frames with nothing moving, so the whole of the rule is
//  about when: at a rest, once it has settled, and never in a fight.
// ============================================================

const DT = 1 / 60;

const make = () => {
  const asked = [];
  let chores = 0;
  const s = new Sweeper({ gc: (o) => asked.push(o.type), chores: [() => { chores++; }] });
  return {
    s, asked, chores: () => chores,
    run(seconds, lull) { for (let i = 0; i < Math.round(seconds / DT); i++) s.tick(DT, lull); return this; },
  };
};

describe('taking the rubbish out', () => {
  it('never in a fight, however long it goes on', () => {
    const m = make().run(600, null);
    expect(m.asked).toEqual([]);
    expect(m.chores()).toBe(0);
  });

  it('once a menu is up and has finished opening, and only once', () => {
    const m = make().run(5, null).run(SWEEP.settle * 0.5, 'paused');
    expect(m.asked, 'still opening').toEqual([]);
    m.run(120, 'paused');
    expect(m.asked).toEqual(['major']);
    expect(m.chores()).toBe(1);
  });

  it('not for a menu that is shut again at once', () => {
    const m = make().run(5, null).run(0.1, 'paused').run(30, null);
    expect(m.asked).toEqual([]);
  });

  it('not again for every menu somebody opens on the way through', () => {
    const m = make();
    for (let i = 0; i < 8; i++) m.run(1, 'title').run(1, 'panel');
    expect(m.asked).toEqual(['major']);
    m.run(SWEEP.least, null).run(1, 'result');
    expect(m.asked).toEqual(['major', 'major']);
  });

  it('shutting a panel is somebody getting back to work', () => {
    const m = make().run(1, 'edit').run(SWEEP.least, 'edit');
    const n = m.asked.length;
    m.run(SWEEP.settle * 0.5, 'panel').run(5, 'edit');
    expect(m.asked.length).toBe(n);
  });

  it('between two waves only the small one, which is less than a frame', () => {
    const m = make().run(30, null).run(3, 'breath');
    expect(m.asked).toEqual(['minor']);
    expect(m.chores()).toBe(0);
  });

  it('in a browser, where nobody is given the means, the chores are still done', () => {
    let done = 0;
    const s = new Sweeper({ gc: null, chores: [() => { done++; }] });
    for (let i = 0; i < 60; i++) s.tick(DT, 'title');
    expect(done).toBe(1);
  });

  it('and one that throws is not asked twice', () => {
    let n = 0;
    const s = new Sweeper({ gc: () => { n++; throw new Error('no'); } });
    s.sweep();
    s.tick(100, null);
    s.sweep();
    expect(n).toBe(1);
  });

  it('the shell hands the page the means before there is a page', () => {
    const shell = readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
    const said = shell.indexOf("appendSwitch('js-flags', '--expose-gc')");
    expect(said).toBeGreaterThan(0);
    expect(said).toBeLessThan(shell.indexOf('app.whenReady()'));
  });
});
