import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installDom } from './helpers/dom.js';
import { VersusScreen } from '../src/ui/Versus.js';
import { KEYS } from '../src/core/Store.js';
import { ARENA_ORDER } from '../src/game/Arenas.js';
import { PRESETS } from '../src/core/Assembly.js';
import { balanceStamp } from '../src/core/constants.js';
import { LoopbackHub } from '../src/net/Transport.js';
import { Session, PHASE } from '../src/net/Session.js';

// ============================================================
//  Setting up a fight with somebody else.
//
//  Three ways in — a matchmaking server, a code swapped by hand, and a
//  machine on the same network — and the rules panel is shared by all of
//  them. Both halves are worth pinning for the same reason: they are the
//  last screen before a fight that two computers have to agree about
//  exactly, so a rule that is off by one here is a desync there.
//
//  Nothing in here opens a socket. What is checked is what the screen does
//  on its own: the address it remembers, the rules it settles on, and what
//  it says when there is nowhere to connect to.
// ============================================================

function fakeApp() {
  const app = {
    assembly: PRESETS.biped.build(),
    went: [],
    setMode(m) { app.went.push(`mode:${m}`); },
    closeVersus() { app.went.push('closed'); },
    beginVersus(...a) { app.went.push('begin'); return a; },
  };
  return app;
}

describe('the versus screen', () => {
  let dom;
  let app;
  let panel;

  beforeEach(() => {
    dom = installDom();
    app = fakeApp();
    panel = new VersusScreen(app);
    panel.render();
  });

  afterEach(() => { dom.restore(); });

  it('builds, opens and closes', () => {
    expect(panel.el).toBeTruthy();
    panel.show();
    expect(panel.open).toBe(true);
    panel.hide();
    expect(panel.open).toBe(false);
    expect(app.went, 'backing out hangs up').toEqual(['closed']);
  });

  it('makes way for the fight without hanging up on it', () => {
    panel.show();
    panel.stepAside();
    expect(panel.open).toBe(false);
    expect(panel.el.classList.contains('hidden')).toBe(true);
    expect(app.went).toEqual([]);
  });

  it('starts on rules both machines would agree about', () => {
    expect(ARENA_ORDER, 'the arena is not one of the real ones')
      .toContain(panel.rules.arena);
    expect(panel.wantPlayers).toBeGreaterThanOrEqual(2);
    expect(panel.wantPlayers).toBeLessThanOrEqual(4);
  });

  it('remembers the matchmaker it was pointed at last time', () => {
    localStorage.setItem(KEYS.matchmaker, 'example.com:45080');
    const fresh = new VersusScreen(app);
    expect(fresh.serverInput.value, 'the address had to be typed again')
      .toBe('example.com:45080');
  });

  it('says something rather than nothing when no address is given', async () => {
    // Not a scolding — this build may simply not point at a server, and two
    // of the three ways to play on this screen need no server at all.
    panel.serverInput.value = '   ';
    await panel._queue?.();
    expect(panel.noteEl.textContent.length, 'pressing it did nothing visible')
      .toBeGreaterThan(0);
  });

  /**
   * The two buttons on one rule row.
   *
   * The steppers are closures inside `_renderRules`, not methods — so they
   * have to be pressed rather than called. An earlier version of this test
   * called `panel._cycleArena?.()`, which does not exist, and passed for
   * exactly that reason: the arena never moved, and never moved anywhere
   * invalid either.
   */
  function stepper(label) {
    for (const rule of panel.rulesEl.querySelectorAll('.vs-rule')) {
      const key = rule.querySelector('.k');
      if (key?.textContent !== label) continue;
      const buttons = rule.querySelectorAll('button');
      return { down: buttons[0], up: buttons[1] };
    }
    return null;
  }

  it('cycles the arena rather than running off either end', () => {
    /*
     * `(at + by + n) % n` — and `at` is an indexOf, which is -1 when the
     * arena held is not in the list. Stepping has to stay inside the list
     * whichever way it goes, and however many times.
     */
    const arena = stepper('場所');
    expect(arena, 'no arena row on the rules panel').toBeTruthy();

    const seen = new Set();
    for (let i = 0; i < ARENA_ORDER.length + 2; i++) {
      arena.up.dispatchEvent({ type: 'click', target: arena.up });
      expect(ARENA_ORDER, 'stepped off the end of the arena list')
        .toContain(panel.rules.arena);
      seen.add(panel.rules.arena);
    }
    expect(seen.size, 'the arena did not actually move').toBeGreaterThan(1);

    for (let i = 0; i < ARENA_ORDER.length + 2; i++) {
      const back = stepper('場所');
      back.down.dispatchEvent({ type: 'click', target: back.down });
      expect(ARENA_ORDER, 'stepped off the start of the arena list')
        .toContain(panel.rules.arena);
    }
  });

  it('lands somewhere real even if the arena it held is not a place', () => {
    // A rules object off the wire naming an arena this build does not have.
    // indexOf gives -1, and -1 + 1 + n modulo n is a real index, not a hole.
    panel.rules.arena = 'nowhere';
    panel._renderRules();
    const arena = stepper('場所');
    arena.up.dispatchEvent({ type: 'click', target: arena.up });
    expect(ARENA_ORDER, 'a bad arena stayed bad').toContain(panel.rules.arena);
  });

  it('leaves cleanly, without a socket outliving the screen', () => {
    panel.show();
    panel.leave();
    expect(panel.session, 'a session outlived the screen').toBe(null);
    expect(panel.maker, 'a matchmaker outlived the screen').toBe(null);
  });

  it('comes back out, and says why, when the room has another version', async () => {
    const hub = new LoopbackHub();
    const host = new Session({ transport: hub.connect('h'), isHost: true, version: '00000000' });
    panel.show();
    await panel._joinWith(hub.connect('g'), false, null);
    panel._note('接続しました');
    hub.pump(5);

    expect(panel.session, 'still sat in a room it is not in').toBe(null);
    expect(panel.lobbyEl.classList.contains('hidden')).toBe(true);
    expect(panel.noteEl.textContent).toContain('バージョン');
    expect(app.went).not.toContain('begin');
    // And can be let into the next one.
    await panel._joinWith(hub.connect('g2'), true, null);
    expect(panel.session.phase).toBe(PHASE.LOBBY);
    host.close();
  });

  it('says what happens in the fight where the fight is', async () => {
    // Its own line is behind the fight by then, and so was everything written
    // on it: who had left, and that it had come apart.
    const said = [];
    app.ui = { toastMsg: (text) => said.push(text) };
    const hub = new LoopbackHub();
    const host = new Session({ transport: hub.connect('h'), isHost: true, name: 'HOST' });
    panel.show();
    await panel._joinWith(hub.connect('g'), false, null);
    hub.pump(5);
    expect(said, 'in the lobby the line will do').toEqual([]);
    host.setReady(true);
    panel.session.setReady(true);
    hub.pump(5);
    expect(panel.session.phase).toBe(PHASE.FIGHT);
    host.close();
    hub.pump(5);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('CPU');
  });

  it('comes back out, and says why, when the host shuts the room', async () => {
    const hub = new LoopbackHub();
    const host = new Session({ transport: hub.connect('h'), isHost: true });
    panel.show();
    await panel._joinWith(hub.connect('g'), false, null);
    hub.pump(5);
    expect(panel.session.roster).toHaveLength(2);
    host.close();
    hub.pump(5);
    expect(panel.session).toBe(null);
    expect(panel.lobbyEl.classList.contains('hidden')).toBe(true);
    expect(panel.noteEl.textContent).toContain('部屋');
  });

  it('says on the list which rooms are another version, and offers no way in', async () => {
    const hosted = [];
    window.desktop = {
      net: {
        onMessage: () => () => {},
        steam: {
          support: async () => ({ ok: true }),
          host: async (...a) => { hosted.push(a); return { id: 'me' }; },
          list: async () => [
            { id: 'aaaaaa', name: 'SAME', players: 1, limit: 2, rules: hosted[0][2] },
            { id: 'bbbbbb', name: 'OTHER', players: 1, limit: 2, rules: { wins: 3, v: '00000000' } },
            { id: 'cccccc', name: 'OLD', players: 1, limit: 2, rules: { wins: 3 } },
          ],
          leave() {}, send() {},
        },
      },
    };
    await panel._steamHost();
    panel.leave();
    expect(hosted[0][2].v).toBe(balanceStamp());
    expect(hosted[0][2].wins, 'the rules went missing').toBe(panel.rules.wins);
    await panel._steamList();
    const rows = [...panel.lobbyListEl.children].map((el) => [
      el.querySelector('.vs-name').textContent,
      !!el.querySelector('button'),
      el.textContent.includes('バージョン'),
    ]);
    expect(rows).toEqual([['SAME', true, false], ['OTHER', false, true], ['OLD', false, true]]);
  });

  it('offers all three ways in', () => {
    const text = panel.el.textContent;
    // A way to play that is on the screen but unreachable is the state this
    // whole screen was built out of.
    expect(text.length).toBeGreaterThan(0);
    expect(panel.serverInput, 'no matchmaker field').toBeTruthy();
    expect(panel.addressInput, 'no direct address field').toBeTruthy();
  });
});
