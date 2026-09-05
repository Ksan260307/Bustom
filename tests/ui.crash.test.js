import { describe, it, expect, beforeEach, vi } from 'vitest';

// ============================================================
//  The thing that runs when everything else has failed.
//
//  `Crash.js` had no tests at all: the code that only ever executes once
//  the rest of the program has gone wrong was the least examined code in
//  the project. It also, until this pass, wrote nothing to disk — so the
//  one job it has, making "it crashed" into something somebody can act on,
//  depended entirely on the player pressing Copy before closing it.
//
//  It builds DOM, so it gets a DOM: a small one, made here, rather than a
//  browser. What is being checked is the bookkeeping, not the layout.
// ============================================================

/** Just enough document for `h()` to build with. */
function fakeDom() {
  const make = (tag) => {
    const el = {
      tagName: String(tag).toUpperCase(),
      children: [],
      style: {},
      dataset: {},
      _text: '',
      classList: {
        _set: new Set(),
        add(...c) { c.forEach((x) => this._set.add(x)); },
        remove(...c) { c.forEach((x) => this._set.delete(x)); },
        toggle(c, on) { if (on === undefined ? this._set.has(c) : !on) this._set.delete(c); else this._set.add(c); },
        contains(c) { return this._set.has(c); },
      },
      setAttribute() {},
      removeAttribute() {},
      addEventListener() {},
      removeEventListener() {},
      append(...kids) { this.children.push(...kids); },
      replaceChildren(...kids) { this.children = kids.filter(Boolean); },
      remove() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      get textContent() { return this._text; },
      set textContent(v) { this._text = String(v); },
    };
    return el;
  };
  return {
    createElement: make,
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    body: make('body'),
    // The translator stamps the chosen locale here when it loads.
    documentElement: make('html'),
  };
}

let CrashReporter;

beforeEach(async () => {
  globalThis.document = fakeDom();
  globalThis.window = {
    addEventListener() {}, removeEventListener() {}, location: { reload() {} },
  };
  delete globalThis.desktop;
  vi.resetModules();
  ({ CrashReporter } = await import('../src/ui/Crash.js'));
});

/** A canvas stand-in: the reporter only ever listens to it. */
const canvas = () => ({ addEventListener() {}, removeEventListener() {} });

describe('keeping a record of what went wrong', () => {
  it('starts with nothing and stays quiet', () => {
    const r = new CrashReporter({ canvas: canvas() });
    expect(r.log).toEqual([]);
    expect(r.shown).toBe(false);
  });

  it('remembers what happened, newest last', () => {
    const r = new CrashReporter({ canvas: canvas() });
    r.record('error', new Error('first'));
    r.record('unhandledrejection', new Error('second'));
    expect(r.log).toHaveLength(2);
    expect(r.report()).toContain('first');
    expect(r.report()).toContain('second');
  });

  it('does not eat the heap in a crash loop', () => {
    // A failure inside the frame loop fires sixty times a second.
    const r = new CrashReporter({ canvas: canvas() });
    for (let i = 0; i < 500; i++) r.record('error', new Error(`boom ${i}`));
    expect(r.log.length).toBeLessThanOrEqual(40);
    expect(r.report(), 'and it keeps the most recent').toContain('boom 499');
  });

  it('survives being handed something that is not an error', () => {
    const r = new CrashReporter({ canvas: canvas() });
    for (const thing of [null, undefined, 'a string', 42, { nope: true }]) {
      expect(() => r.record('error', thing)).not.toThrow();
    }
    expect(() => r.report()).not.toThrow();
  });
});

describe('putting it somewhere it can be found', () => {
  it('asks the shell to write it down, once', async () => {
    /*
     * The gap this closes. The shell writes a file for the three failures
     * it can see itself; the three that actually happen — an uncaught
     * exception, an unhandled rejection, the GPU going away — happen in
     * the page, and the page wrote nothing. "It crashed" from somebody who
     * closed the dialog without pressing Copy left no trace at all.
     */
    const wrote = [];
    globalThis.desktop = {
      reportCrash: (kind, detail) => { wrote.push([kind, detail]); return Promise.resolve('C:/x/crash.log'); },
    };
    const r = new CrashReporter({ canvas: canvas() });
    r.record('error', new Error('gone wrong'));
    r.show(r.log[r.log.length - 1]);
    expect(wrote).toHaveLength(1);
    expect(wrote[0][1]).toContain('gone wrong');

    // A second dialog in the same session does not write a second file:
    // the log it sends already carries everything that has happened.
    r.record('error', new Error('again'));
    r.show(r.log[r.log.length - 1]);
    expect(wrote).toHaveLength(1);
    await Promise.resolve();
    expect(r.pathEl.textContent, 'and it says where it went').toContain('crash.log');
  });

  it('still shows the dialog when there is nowhere to write', () => {
    // In a browser build there is no `desktop` at all, and the dialog is
    // the whole of what the player gets.
    const r = new CrashReporter({ canvas: canvas() });
    r.record('error', new Error('no shell here'));
    expect(() => r.show(r.log[0])).not.toThrow();
    expect(r.shown).toBe(true);
  });

  it('and when the shell refuses', async () => {
    globalThis.desktop = { reportCrash: () => Promise.reject(new Error('disk full')) };
    const r = new CrashReporter({ canvas: canvas() });
    r.record('error', new Error('two failures at once'));
    expect(() => r.show(r.log[0])).not.toThrow();
    // A reporter that throws while reporting is worse than one that misses
    // a file, so the rejection is swallowed and the dialog stands.
    await Promise.resolve();
    expect(r.shown).toBe(true);
  });
});

describe('the GPU going away', () => {
  it('says the work is safe when there is work', () => {
    const r = new CrashReporter({ canvas: canvas(), hasWork: () => true });
    r.showContextLost();
    expect(r.shown).toBe(true);
    expect(r.log.some((e) => e.kind === 'webglcontextlost')).toBe(true);
  });

  it('offers to restart, and that is what the button does', () => {
    let reloaded = 0;
    const r = new CrashReporter({ canvas: canvas(), onReload: () => { reloaded++; } });
    r.showContextLost();
    r.onReload();
    expect(reloaded).toBe(1);
  });
});
