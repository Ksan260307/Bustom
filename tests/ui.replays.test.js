import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import { Replays } from '../src/ui/Replays.js';
import {
  saveReplay, listReplays, deleteReplay, canUndelete, REPLAY_KEEP,
} from '../src/game/Replay.js';
import { replayBodyKey } from '../src/core/Store.js';

// ============================================================
//  The recordings list.
//
//  The screen where somebody goes looking for the fight they just had. It
//  is small and it is the only way to reach a replay at all, so the things
//  worth pinning are the ones that would make it look broken: an empty list
//  that says nothing, a deletion with no way back, and a recording that
//  cannot be played telling the player nothing about why.
//
//  That last one is new. A fight here is deterministic — one seed, a fixed
//  step, the same numbers on both sides — so a recording made before a
//  balance pass reconstructs a fight that never happened. It used to load
//  happily and play back something wrong.
// ============================================================

/** An app stub that records what the list asked it to do. */
function fakeApp() {
  return {
    watched: [],
    async watchReplay(doc) { this.watched.push(doc); return true; },
  };
}

/** A head row as `saveReplay` wants it. */
function head(over = {}) {
  return {
    id: `r${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
    ticks: 1800,
    mode: 'versus',
    seats: ['ME', 'THEM'],
    won: true,
    score: 100,
    ...over,
  };
}

describe('the recordings list', () => {
  let dom;
  let app;

  beforeEach(() => {
    dom = installDom();
    app = fakeApp();
  });

  afterEach(() => { dom.restore(); });

  it('says so when there is nothing to watch yet', () => {
    // A blank panel reads as a screen that failed to load.
    const panel = new Replays(app);
    panel.render();
    expect(panel.listEl.textContent.length, 'an empty list said nothing')
      .toBeGreaterThan(0);
  });

  it('shows who fought, and which of them you won', () => {
    saveReplay(head({ seats: ['GNAT', 'TITAN'], won: true }), 'body');
    const panel = new Replays(app);
    panel.render();
    const text = panel.listEl.textContent;
    expect(text).toContain('GNAT');
    expect(text).toContain('TITAN');
    expect(text, 'the result is what tells twelve rows apart').toContain('勝ち');
  });

  it('says nothing about the result for a recording made before it was kept', () => {
    saveReplay(head({ won: undefined }), 'body');
    const panel = new Replays(app);
    panel.render();
    const text = panel.listEl.textContent;
    expect(text.includes('勝ち') || text.includes('負け'), 'guessed a result')
      .toBe(false);
  });

  it('keeps only as many as it promises to', () => {
    for (let i = 0; i < REPLAY_KEEP + 5; i++) saveReplay(head({ ticks: i }), 'body');
    expect(listReplays().length).toBe(REPLAY_KEEP);
  });

  it('deletes a recording, and can put it back', () => {
    const h = head();
    saveReplay(h, 'body');
    const panel = new Replays(app);
    panel.render();
    expect(listReplays().length).toBe(1);

    deleteReplay(h.id);
    expect(listReplays().length).toBe(0);
    expect(canUndelete(), 'no way back from a deletion').toBe(true);
  });

  it('tells the player when a recording will not open', async () => {
    // A head row that survived while its body did not — here, a body that
    // will not unpack. Either way the row is in the list and pressing it
    // has to say something rather than doing nothing at all.
    const h = head();
    saveReplay(h, 'not a packed document');
    const panel = new Replays(app);
    panel.render();
    await panel._watch(h);
    expect(panel.noteEl.textContent.length, 'failed silently').toBeGreaterThan(0);
    expect(app.watched.length, 'played a recording it could not read').toBe(0);
  });

  it('and when the body is gone entirely', async () => {
    const h = head();
    saveReplay(h, 'body');
    // The real key, taken from the module rather than guessed at — a guess
    // makes this pass for the wrong reason and prove nothing.
    localStorage.removeItem(replayBodyKey(h.id));
    const panel = new Replays(app);
    panel.render();
    await panel._watch(h);
    expect(panel.noteEl.textContent.length, 'failed silently').toBeGreaterThan(0);
    expect(app.watched.length).toBe(0);
  });

  it('will not start two at once', async () => {
    const h = head();
    saveReplay(h, 'body');
    const panel = new Replays(app);
    panel.busy = true;
    const started = await panel._watch(h);
    expect(started).toBe(false);
  });

  it('opens and closes', () => {
    const panel = new Replays(app);
    panel.show();
    expect(panel.open).toBe(true);
    panel.close();
    expect(panel.open).toBe(false);
  });
});
