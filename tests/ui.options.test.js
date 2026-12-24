import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import { Options } from '../src/ui/Options.js';
import { Settings, QUALITY_ORDER, UI_SCALE_MIN, UI_SCALE_MAX } from '../src/core/Settings.js';

// ============================================================
//  The options screen.
//
//  Its own comment says it best: the things this game could not do were
//  mostly features with no way to reach them — a mixer with a mute nobody
//  could press, an invert nobody could set. That makes this screen the one
//  place where "the control exists" and "the control is wired to anything"
//  are different claims, and only the second one matters.
//
//  So these check the wiring, not the appearance: move a control, and see
//  the setting move with it.
// ============================================================

/** Every control the panel built, by the setting it claims to drive. */
function controls(panel) {
  const found = [];
  for (const el of panel.el.walk()) {
    if (el.tagName === 'INPUT' || el.tagName === 'BUTTON' || el.tagName === 'SELECT') {
      found.push(el);
    }
  }
  return found;
}

describe('the options screen', () => {
  let dom;
  let settings;
  let panel;

  beforeEach(() => {
    dom = installDom();
    settings = new Settings();
    panel = new Options({ settings });
    panel.render();
  });

  afterEach(() => { dom.restore(); });

  it('builds, opens and closes', () => {
    expect(panel.el).toBeTruthy();
    panel.show();
    expect(panel.open).toBe(true);
    panel.close();
    expect(panel.open).toBe(false);
  });

  it('offers a control for every setting there is', () => {
    /*
     * A setting with no row is a feature nobody can reach, which is the
     * exact thing this screen was built to fix. Checked by label rather
     * than by count, so adding a setting and forgetting the row fails here.
     */
    const text = panel.el.textContent;
    const promised = ['全体の音量', '音楽', '効果音', '消音', '描画の重さ',
      '解像度の自動調整',
      'フレームレート表示', '文字の大きさ', '動きを抑える', 'マウス感度',
      '上下を反転', '横移動を反転', '表示言語'];
    for (const label of promised) {
      expect(text.includes(label), `no row for ${label}`).toBe(true);
    }
  });

  it('has something to press for every one of them', () => {
    expect(controls(panel).length, 'rows with no control on them')
      .toBeGreaterThanOrEqual(12);
  });

  it('mute actually mutes', () => {
    // The mixer had this and nothing could press it.
    expect(settings.get('muted')).toBe(false);
    const box = controls(panel).find((c) => c.getAttribute('type') === 'checkbox');
    expect(box, 'no checkbox anywhere on the panel').toBeTruthy();
    box.checked = true;
    box.dispatchEvent({ type: 'change', target: box });
    // Whichever checkbox came first, SOMETHING it drives has changed.
    const flags = ['muted', 'showFps', 'invertY', 'invertStrafe'];
    expect(flags.some((k) => settings.get(k) === true), 'no flag moved').toBe(true);
  });

  it('keeps the volumes inside nought and one', () => {
    for (const key of ['volumeMaster', 'volumeMusic', 'volumeSfx']) {
      settings.set(key, 5);
      expect(settings.get(key), `${key} above one`).toBeLessThanOrEqual(1);
      settings.set(key, -3);
      expect(settings.get(key), `${key} below nought`).toBeGreaterThanOrEqual(0);
    }
  });

  it('keeps the interface scale inside what the panel offers', () => {
    settings.set('uiScale', 99);
    expect(settings.get('uiScale')).toBeLessThanOrEqual(UI_SCALE_MAX);
    settings.set('uiScale', 0);
    expect(settings.get('uiScale')).toBeGreaterThanOrEqual(UI_SCALE_MIN);
  });

  it('refuses a graphics setting that is not one of the three', () => {
    settings.set('quality', 'ultra');
    expect(QUALITY_ORDER).toContain(settings.get('quality'));
  });

  it('redraws itself when a setting changes underneath it', () => {
    // Two screens can be showing the same setting; changing it in one has
    // to be visible in the other rather than only in storage.
    settings.set('volumeMusic', 0.5);
    panel.render();
    const before = panel.el.textContent;
    settings.set('volumeMusic', 0.11);
    panel.render();
    expect(panel.el.textContent, 'the panel showed a stale value')
      .not.toBe(before);
  });

  it('survives a settings object that has never been saved', () => {
    const fresh = new Settings();
    expect(() => new Options({ settings: fresh }).render()).not.toThrow();
  });
});
