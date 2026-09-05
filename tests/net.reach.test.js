import { describe, it, expect, beforeEach } from 'vitest';
import { packCode, unpackCode, rtcAvailable, STUN } from '../src/net/Rtc.js';
import { Matchmaker, QUEUE_PATIENCE, DEFAULT_MATCHMAKER } from '../src/net/Matchmaker.js';

// ============================================================
//  The two files that reach the internet.
//
//  Lockstep, input frames, state hashing and the session all had careful
//  tests. `Rtc.js` and `Matchmaker.js` — the two in front of them, the ones
//  that talk to a STUN server and a queue — had none at all, in a project
//  with thirteen hundred tests.
//
//  Neither can open a real connection here and neither needs to: what is
//  worth checking is the part that turns a session description into
//  something a person can paste into a chat window, and the part that
//  decides what to do when there is nothing to talk to.
// ============================================================

globalThis.btoa ??= (s) => Buffer.from(s, 'binary').toString('base64');
globalThis.atob ??= (s) => Buffer.from(s, 'base64').toString('binary');

const SDP = [
  'v=0',
  'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=ice-ufrag:abcd',
  'a=fingerprint:sha-256 AA:BB:CC:DD',
  // A short description is not a fair test of the packing: deflate plus
  // base64 has a floor, and under a couple of hundred characters the code
  // comes out LARGER than the text it replaced. Real descriptions are two
  // to four kilobytes, mostly repeated candidate lines — which is exactly
  // the shape deflate is for.
  ...Array.from({ length: 24 }, (_, i) => (
    `a=candidate:${1000 + i} 1 udp ${2122260223 - i} 192.168.1.${i} ${50000 + i} typ host generation 0`
  )),
].join('\r\n');

describe('a connection offer somebody has to paste', () => {
  it('comes back as what went in', async () => {
    const code = await packCode({ type: 'offer', sdp: SDP });
    expect(await unpackCode(code)).toEqual({ type: 'offer', sdp: SDP });
  });

  it('survives an answer as well as an offer', async () => {
    const code = await packCode({ type: 'answer', sdp: SDP });
    expect((await unpackCode(code)).type).toBe('answer');
  });

  it('is small enough to send to somebody', async () => {
    // An SDP is a couple of kilobytes of text with newlines in it, which
    // survives neither a chat box nor being read aloud.
    const code = await packCode({ type: 'offer', sdp: SDP });
    expect(code.length).toBeLessThan(SDP.length);
    expect(code, 'no newlines to be eaten on the way').not.toMatch(/\s/);
    expect(code, 'and no padding to be trimmed').not.toMatch(/=$/);
  });

  it('forgives what a chat window does to it', async () => {
    // Wrapped across lines, and with the padding it never had put back.
    const code = await packCode({ type: 'offer', sdp: SDP });
    const mangled = `  ${code.replace(/(.{24})/g, '$1\n')}  `;
    expect((await unpackCode(mangled)).sdp).toBe(SDP);
  });

  it('refuses a string that is not one of ours', async () => {
    for (const bad of ['', 'hello', 'not base64 at all!!']) {
      await expect(unpackCode(bad), bad).rejects.toThrow();
    }
  });

  it('names more than one server to ask', async () => {
    // One is a single point of failure for every player at once.
    expect(Array.isArray(STUN)).toBe(true);
    expect(STUN.length).toBeGreaterThan(1);
    for (const s of STUN) expect(String(s.urls ?? s)).toMatch(/^stuns?:/);
  });

  it('says whether it can work here at all, rather than throwing', () => {
    expect(typeof rtcAvailable()).toBe('boolean');
  });
});

describe('the queue, with nothing on the other end', () => {
  let seen;
  let mm;

  beforeEach(() => {
    seen = { state: [], notice: [] };
    mm = new Matchmaker({
      name: 'TESTER',
      onState: (s) => seen.state.push(s),
      onNotice: (n) => seen.notice.push(n),
    });
  });

  it('starts idle, in a seat that is no seat', () => {
    expect(mm.state).toBe('idle');
    expect(mm.seat).toBe(-1);
    expect(mm.players).toBe(0);
  });

  it('has no bridge outside the shell, and does not pretend otherwise', () => {
    // In a test process there is no `window.desktop`. The class has to
    // survive that, because it is also what a browser build would see.
    expect(mm.bridge ?? null).toBe(null);
  });

  it('leaving when it never joined is not an error', () => {
    expect(() => mm.leave?.()).not.toThrow();
    expect(mm.state).toBe('idle');
  });

  it('waits a bounded time', () => {
    // A queue with no patience is a queue that never says anything.
    expect(QUEUE_PATIENCE).toBeGreaterThan(10);
    expect(QUEUE_PATIENCE).toBeLessThan(600);
  });

  it('ships pointing at nothing, so nobody is contacted by accident', () => {
    // The address is something a player supplies. A default server would
    // be a default connection out of somebody's machine.
    expect(DEFAULT_MATCHMAKER).toBe('');
  });
});
