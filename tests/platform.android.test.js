import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  shell, inApp, underGlass, saveFile, copyText, onBack,
} from '../src/platform/android.js';
import { canFullscreen, onHomeScreen, onDesktop } from '../src/platform/desktop.js';

// ============================================================
//  The third home. The other side of this is MainActivity.java, which no
//  test here can run: what these hold still is the contract between the two.
// ============================================================

/** What the app puts on the page, writing down what it was asked for. */
function fakeApp(over = {}) {
  const calls = [];
  globalThis.blostomShell = {
    copy: (text) => { calls.push(['copy', text]); },
    save: (...a) => { calls.push(['save', ...a]); return 'saved'; },
    ...over,
  };
  return calls;
}

/** Node has files and no reader for them; a web view has both. */
class Reader {
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`;
      this.onload();
    });
  }
}

afterEach(() => {
  delete globalThis.blostomShell;
  delete globalThis.goBack;
  vi.unstubAllGlobals();
});

describe('in a browser', () => {
  it('knows it is not the app', () => {
    expect(shell()).toBe(null);
    expect(inApp()).toBe(false);
  });

  it('copies with the browser, and lets a refusal through to the caller', async () => {
    const said = [];
    vi.stubGlobal('navigator', { clipboard: { writeText: async (x) => { said.push(x); } } });
    await copyText('BLO1:abc');
    expect(said).toEqual(['BLO1:abc']);
    vi.stubGlobal('navigator', {});
    await expect(copyText('BLO1:abc')).rejects.toThrow();
  });

  it('asks the browser what does the pointing', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(underGlass()).toBe(true);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(underGlass()).toBe(false);
    vi.stubGlobal('matchMedia', undefined);
    expect(underGlass()).toBe(false);
  });
});

describe('in the app', () => {
  it('is the app, and not the desktop', () => {
    fakeApp();
    expect(inApp()).toBe(true);
    expect(onDesktop()).toBe(false);
  });

  it('has the whole screen already: no row for it, and no hint how to get it', () => {
    fakeApp();
    vi.stubGlobal('document', { fullscreenEnabled: true });
    expect(canFullscreen()).toBe(false);
    expect(onHomeScreen()).toBe(true);
  });

  it('is under a finger even with a mouse plugged in', () => {
    fakeApp();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('navigator', { maxTouchPoints: 5 });
    expect(underGlass()).toBe(true);
    // A box under a television has no glass to touch.
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    expect(underGlass()).toBe(false);
  });

  it('hands a file over whole, by name and kind', async () => {
    const calls = fakeApp();
    vi.stubGlobal('FileReader', Reader);
    const how = await saveFile('機体.json', new Blob(['{"a":"あ"}'], { type: 'application/json' }));
    expect(how).toBe('saved');
    const [, name, kind, letters] = calls[0];
    expect([name, kind]).toEqual(['機体.json', 'application/json']);
    expect(Buffer.from(letters, 'base64').toString()).toBe('{"a":"あ"}');
  });

  it('says so when the phone would not take it', async () => {
    fakeApp({ save: () => { throw new Error('no room'); } });
    vi.stubGlobal('FileReader', Reader);
    expect(await saveFile('a.json', new Blob(['1']))).toBe('failed');
  });

  it('copies through the app', async () => {
    const calls = fakeApp();
    await copyText('BLO1:abc');
    expect(calls).toEqual([['copy', 'BLO1:abc']]);
  });

  it('puts the Back key where the app looks for it', () => {
    onBack(() => false);
    expect(globalThis.goBack()).toBe(false);
  });
});
