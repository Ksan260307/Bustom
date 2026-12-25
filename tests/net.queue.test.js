import {
  describe, it, expect, beforeEach, afterEach, vi,
} from 'vitest';
import { Matchmaker } from '../src/net/Matchmaker.js';
import { Session, PHASE } from '../src/net/Session.js';
import { InputFrame } from '../src/net/InputFrame.js';

// ============================================================
//  From a queue into a fight, with more than one other person.
//
//  The queue has always offered three and four, and three were introduced
//  to each other and then every one of them was told that the network at the
//  other end was too strict. It was not: the host made one connection, both
//  of the others answered it, and neither got in.
//
//  Everything below the queue is a stand-in — the connections, and whoever
//  does the introducing — so what is held here is who connects to whom, and
//  that they all end up in one fight. The real two are in the smoke test.
// ============================================================

/** Let everything that is on its way arrive. */
const settle = async (turns = 12) => {
  for (let i = 0; i < turns; i++) await new Promise((r) => { setImmediate(r); });
};

/** Until it is so, or two seconds, and then whatever else that set off. */
const until = async (so) => {
  const give = Date.now() + 2000;
  while (!so() && Date.now() < give) await new Promise((r) => { setTimeout(r, 2); });
  await settle();
};

/** One end of a data channel, which carries things a moment later. */
class Channel extends EventTarget {
  readyState = 'connecting';

  open() { this.readyState = 'open'; this.dispatchEvent(new Event('open')); }

  send(data) {
    if (this.readyState !== 'open') throw new Error('not open');
    const { far } = this;
    setImmediate(() => {
      if (far.readyState !== 'open') return;
      far.dispatchEvent(Object.assign(new Event('message'), { data }));
    });
  }

  close() {
    for (const end of [this, this.far]) {
      if (!end || end.readyState === 'closed') continue;
      // What was sent before it shut still gets there.
      setImmediate(() => {
        end.readyState = 'closed';
        end.dispatchEvent(new Event('close'));
      });
    }
  }
}

/** Enough of a connection to be offered, answered and hung up on. */
class Connection extends EventTarget {
  static all = [];

  iceGatheringState = 'complete';

  connectionState = 'new';

  constructor() { super(); this.at = Connection.all.push(this) - 1; }

  createDataChannel() { this.channel = new Channel(); return this.channel; }

  createOffer() { return Promise.resolve({ type: 'offer', sdp: String(this.at) }); }

  createAnswer() { return Promise.resolve({ type: 'answer', sdp: String(this.at) }); }

  setLocalDescription(d) { this.localDescription = d; return Promise.resolve(); }

  setRemoteDescription(d) {
    const other = Connection.all[Number(d.sdp)];
    if (d.type === 'offer') { this.toward = other; return Promise.resolve(); }
    // Answered. One offer is good for one answer, as it is for real.
    if (this.answered) return Promise.reject(new Error('already answered'));
    this.answered = true;
    if (other.toward !== this) return Promise.resolve();
    const far = new Channel();
    [far.far, this.channel.far] = [this.channel, far];
    other.channel = far;
    setImmediate(() => {
      other.dispatchEvent(Object.assign(new Event('datachannel'), { channel: far }));
      far.open();
      this.channel.open();
    });
    return Promise.resolve();
  }

  close() { this.channel?.close(); }
}

/** Whoever does the introducing: what `tools/matchmaker.js` does, in here. */
function introducer(players) {
  const people = [];
  let waiting = 0;
  return () => {
    const me = { hear: () => {}, seat: people.length };
    const others = () => people.filter((p) => p !== me && !p.gone);
    people.push(me);
    return {
      connect: async () => {},
      onMessage(fn) { me.hear = fn; return () => { me.hear = () => {}; }; },
      send(msg) {
        if (msg.t === 'queue' && ++waiting === players) {
          for (const p of people) {
            setImmediate(() => p.hear({
              t: 'matched', seat: p.seat, players, offerer: p.seat === 0, names: [], rules: null,
            }));
          }
        }
        if (msg.t !== 'signal' || me.gone) return;
        for (const p of others()) {
          if (msg.to !== undefined && p.seat !== msg.to) continue;
          setImmediate(() => p.hear({
            t: 'signal', from: me.seat, kind: msg.kind, code: msg.code,
          }));
        }
      },
      close() {
        if (me.gone) return;
        me.gone = true;
        for (const p of others()) setImmediate(() => p.hear({ t: 'peerGone', seat: me.seat }));
      },
    };
  };
}

describe('off the queue and into one fight', () => {
  let real;
  beforeEach(() => { real = globalThis.RTCPeerConnection; globalThis.RTCPeerConnection = Connection; });
  afterEach(() => { globalThis.RTCPeerConnection = real; vi.useRealTimers(); });

  /** Everybody queues, and does what the versus screen does once connected. */
  async function queued(n, { slow = () => 0, also = () => {}, done = null } = {}) {
    const bridge = introducer(n);
    const people = [];
    for (let i = 0; i < n; i++) {
      const p = { said: [], states: [] };
      p.maker = new Matchmaker({
        name: `P${i}`,
        onNotice: (text) => p.said.push(text),
        onState: async (state, m) => {
          p.states.push(state);
          also(i, state, m);
          if (state !== 'ready') return;
          // Packing a machine takes a while, and not the same while for all.
          await settle(1 + slow(i));
          p.session = new Session({
            transport: m.transport, isHost: m.seat === 0, name: `P${i}`, delay: 4,
          });
          p.session.setReady(true);
        },
      });
      p.maker.bridge = bridge();
      people.push(p);
    }
    for (const p of people) await p.maker.queue('here:1', { players: n });
    // In a fight, or out of it one way or another.
    await until(() => (done ? done(people) : people.every((p) => (p.session
      ? p.session.phase !== PHASE.LOBBY : ['failed', 'idle'].includes(p.maker.state)))));
    return people;
  }

  /** So many steps for everybody in `who`, and how many each of them ran. */
  async function fight(who, steps) {
    const ran = who.map(() => 0);
    for (let i = 0; i < steps; i++) {
      who.forEach((p, k) => { ran[k] += p.session.pump(InputFrame.idle(), () => {}); });
      await settle(3);
    }
    return ran;
  }

  it.each([2, 3, 4])('%i of them', async (n) => {
    const people = await queued(n);
    expect(people.map((p) => p.maker.state)).toEqual(people.map(() => 'ready'));
    expect(people.map((p) => p.session.phase)).toEqual(people.map(() => PHASE.FIGHT));
    const [{ session: { order } }] = people;
    expect(order).toHaveLength(n);
    for (const { session } of people) expect(session.order).toEqual(order);
    // Everybody in a seat of their own, and in the one everybody else has
    // them in.
    expect(people.map((p) => p.session.slotOf(p.session.id)).sort())
      .toEqual(people.map((_, i) => i));
    expect(Math.min(...await fight(people, 60)), 'it stopped').toBeGreaterThan(50);
  });

  it('waits for everybody who is connected, not for the first who is ready', async () => {
    // One of them takes much longer to pack a machine than the other.
    for (const slow of [1, 2]) {
      const people = await queued(3, { slow: (i) => (i === slow ? 40 : 0) });
      for (const p of people) expect(p.session.order).toHaveLength(3);
    }
  });

  // Before the offer has reached them, with it in their hand, and with the
  // connection up and not a word said over it.
  it.each([
    ['matched', (m) => m.cancel()],
    ['connecting', (m) => m.cancel()],
    ['ready', (m) => m.transport.close()],
  ])('goes on with the rest when one of them goes as soon as it is %s', async (when, go) => {
    const people = await queued(3, {
      also: (i, state, m) => { if (i === 2 && state === when) go(m); },
      done: (all) => all.slice(0, 2).every((p) => p.session?.phase === PHASE.FIGHT),
    });
    for (const p of people.slice(0, 2)) {
      expect(p.session.phase).toBe(PHASE.FIGHT);
      expect(p.session.order).toHaveLength(2);
    }
  });

  it('says they left, not that the network is strict, when there is nobody else', async () => {
    for (const [goes, stays] of [[0, 1], [1, 0]]) {
      const people = await queued(2, {
        also: (i, state, m) => { if (i === goes && state === 'matched') m.cancel(); },
      });
      expect(people[stays].maker.state).toBe('failed');
      expect(people[stays].said.at(-1)).toBe('相手が離脱しました');
      expect(people[goes].maker.state, 'and leaving is not failing').toBe('idle');
    }
  });

  it('and leaves nobody waiting in the room of a host who gave up', async () => {
    // Two are in. The host calls it off while it is still waiting for a third.
    let host;
    const people = await queued(3, {
      done: (all) => all[1].session,
      also: (i, state, m) => {
        if (i === 0 && state === 'matched') host = m;
        if (i === 2 && state === 'matched') { m._answer = async () => {}; }
      },
    });
    expect(people[1].session.phase).toBe(PHASE.LOBBY);
    host.cancel();
    await settle(20);
    expect(people[0].maker.state, 'and calling it off is not failing').toBe('idle');
    expect(people[1].session.phase).toBe(PHASE.OVER);
    expect(people[1].session.notice).toContain('部屋');
  });

  it('carries on when a guest walks out of the fight', async () => {
    const people = await queued(3);
    await fight(people, 20);
    people[1].session.close();
    await settle(6);
    const left = [people[0], people[2]];
    expect(Math.min(...await fight(left, 60)), 'it stopped').toBeGreaterThan(50);
    const [a, b] = left.map((p) => p.session.net.dropAt.get(people[1].session.id));
    expect(a).toBeGreaterThan(0);
    expect(b, 'not from the same step').toBe(a);
  });

  it('and when a guest is there and says nothing, though the line is up', async () => {
    const people = await queued(3);
    await fight(people, 20);
    // Not a step more from them: the game has hung, or the computer is asleep.
    const left = [people[0], people[2]];
    expect(Math.min(...await fight(left, 720)), 'still waiting').toBeGreaterThan(60);
    for (const p of left) expect([...p.session.net.dropped]).toEqual([people[1].session.id]);
    // It wakes, and is not in that fight any more, and finishes its own.
    expect(Math.min(...await fight(people, 60)), 'it stopped').toBeGreaterThan(50);
    for (const p of people) expect(p.session.phase).toBe(PHASE.FIGHT);
    expect(people[1].session.net.dropped.size).toBe(2);
  });

  it('and when that is the host, though it still passes on what the rest say', async () => {
    // So it is only the host that is missing, and nobody there to hang up on
    // it but the ones who are waiting.
    const people = await queued(3);
    await fight(people, 20);
    const left = people.slice(1);
    expect(Math.min(...await fight(left, 720)), 'still waiting').toBeGreaterThan(60);
    for (const p of left) expect(p.session.net.dropped.size).toBe(2);
    expect(Math.min(...await fight(people, 60)), 'it stopped').toBeGreaterThan(50);
    for (const p of people) expect(p.session.phase).toBe(PHASE.FIGHT);
  });

  it('and when the host had said its own part and not yet passed on the rest', async () => {
    // Then it is another guest who is missing, and the host is to hang up on
    // them, and it is the host that has gone. It is the likely order, too:
    // what they say comes by way of the host, a step behind what it says.
    const people = await queued(3);
    await fight(people, 20);
    await fight([people[0], people[2]], 10);
    const [last] = people.slice(2);
    expect(last.session.net.waitingOn()).toEqual([people[1].session.id]);
    expect(Math.min(...await fight([last], 1000)), 'still waiting').toBeGreaterThan(60);
    expect(last.session.net.dropped.size).toBe(2);
  });

  it('and when it is the host, whom everybody was talking through', async () => {
    // Nobody can hear anybody then. Each plays on against the computer, which
    // is what the last one in a fight has always had.
    const people = await queued(4);
    await fight(people, 20);
    people[0].session.close();
    await settle(6);
    const left = people.slice(1);
    expect(Math.min(...await fight(left, 60)), 'it stopped').toBeGreaterThan(50);
    for (const p of left) expect(p.session.net.dropped.size).toBe(3);
  });
});
