import { Transport } from './Transport.js';

/**
 * A connection over the internet, through whatever is in the way.
 *
 * The LAN socket works between two machines on the same network and nowhere
 * else: almost every home connection sits behind a router that will not
 * accept an incoming connection, so "just give them your address" stops
 * working the moment the other person is not in the building.
 *
 * WebRTC is the way through. Both ends ask a public STUN server what their
 * address looks like from the outside, then send packets to each other at
 * the same time — the router lets the reply in because it thinks it is the
 * answer to something that went out. Nothing in the middle relays the
 * fight; once it is up, the two computers are talking directly.
 *
 * The part that cannot be done alone is the introduction. Each side has to
 * see the other's description before either can connect, and there is no
 * connection yet to send it over. That is what SIGNALLING is, and this
 * offers two ways to do it:
 *
 *   - By hand. Each side produces a code and pastes in the other's. It is
 *     clumsy — you send it over chat, or read it out — but it needs no
 *     server at all, which means it works today and will still work when
 *     nobody is running one.
 *
 *   - Through a matchmaker. A tiny server that does nothing but pass those
 *     two codes between people waiting for a game. One ships in `tools/`.
 *
 * The fight itself never goes near either. Both are gone by the time the
 * first shot is fired.
 */

/**
 * Public STUN servers: the "what does my address look like from out there"
 * question, and nothing else. They never see the fight.
 */
export const STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

/** How long to wait for the address-gathering to finish, in ms. */
const GATHER_MS = 4000;

/** Is there a WebRTC stack here at all? */
export function rtcAvailable() {
  return typeof RTCPeerConnection !== 'undefined';
}

/**
 * The most one data-channel message may be.
 *
 * Chromium negotiates 256 KB; this leaves room under it rather than sitting
 * exactly on the edge of an implementation detail.
 */
const RTC_MESSAGE_MAX = 200 * 1024;

/**
 * Squeeze a session description into something a person can send.
 *
 * An SDP is a couple of kilobytes of text with newlines in it, which
 * survives neither a chat box nor being read aloud. This is the same thing
 * as JSON, deflated by the browser and written in base64.
 */
export async function packCode(desc) {
  const json = JSON.stringify({ t: desc.type, s: desc.sdp });
  const bytes = new TextEncoder().encode(json);
  const packed = await new Response(
    new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw')),
  ).arrayBuffer();
  let bin = '';
  for (const b of new Uint8Array(packed)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/=+$/, '');
}

export async function unpackCode(code) {
  const clean = String(code ?? '').trim().replace(/\s+/g, '');
  const bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = await new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
  ).text();
  const o = JSON.parse(json);
  return { type: o.t, sdp: o.s };
}

/**
 * Wait until the connection has finished working out its own addresses.
 *
 * Candidates could be sent one at a time as they turn up, which connects
 * faster — but each one is another thing for a person to copy and paste. So
 * they are all gathered into the one description, and the wait is capped:
 * a stubborn network can spend a very long time looking for a candidate
 * that would not have helped.
 */
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') done();
    });
  });
}

/**
 * One end of a direct connection to somebody on the internet.
 *
 * The same three verbs as every other transport, so nothing above this
 * knows or cares which kind of connection it got.
 */
export class RtcTransport extends Transport {
  constructor(id, peer = id === 'h' ? 'g' : 'h') {
    super(id);
    /**
     * Who is on the other end: the host, or the one guest of it that this is.
     *
     * By the name they go by themselves. It said 'peer', so the host wrote
     * down 'h' and 'peer', the guest looked for 'g' in that and was in no
     * seat at all, and both of them waited on it: a match over a swapped
     * code or a queue began and got three steps in.
     */
    this.peer = peer;
    this.gone = false;
    this.pc = new RTCPeerConnection({ iceServers: STUN });
    this.channel = null;
    this.onState = () => {};
    this.pc.addEventListener('connectionstatechange', () => {
      this.onState(this.pc.connectionState);
      if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'disconnected') {
        this._hungUp();
      }
    });
  }

  /** A guest hears the others through its host, as `RtcRoom` has it. */
  get star() { return true; }

  /** The other end is not there any more, however we found out. Said once. */
  _hungUp() {
    if (this.gone) return;
    this.gone = true;
    this._deliver(this.peer, { t: 'bye' });
  }

  hangUp() {
    this._hungUp();
    return this.close();
  }

  _heard(msg) {
    // Only a host passes anything on, so only a guest is told whose it was.
    if (this.id !== 'h' && msg?.__from) this._deliver(msg.__from, msg.m);
    else if (msg?.t === 'bye') this._hungUp();
    else this._deliver(this.peer, msg);
  }

  _wire(channel) {
    this.channel = channel;
    // Unordered and unreliable would be wrong here. Lockstep needs every
    // frame and needs to know which step each is for; a lost one stops the
    // fight for everybody, so it is worth the retransmit.
    channel.addEventListener('message', (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; /* not ours */ }
      this._heard(msg);
    });
    channel.addEventListener('open', () => this.onState('open'));
    // Hung up without a word: the game was shut, or they gave up on us.
    channel.addEventListener('close', () => this._hungUp());
    return channel;
  }

  /**
   * Start a game: make a code to give the other person.
   *
   * @returns {{code: string, accept: (theirs: string) => Promise<void>}}
   */
  static async offer(id = 'h', peer = undefined) {
    const t = new RtcTransport(id, peer);
    t._wire(t.pc.createDataChannel('fight', { ordered: true }));
    await t.pc.setLocalDescription(await t.pc.createOffer());
    await gathered(t.pc);
    return {
      transport: t,
      code: await packCode(t.pc.localDescription),
      /** Their answer, which finishes the introduction. */
      accept: async (theirs) => {
        await t.pc.setRemoteDescription(await unpackCode(theirs));
      },
    };
  }

  /**
   * Join one: take their code, make the code that answers it.
   */
  static async answer(theirCode, id = 'g') {
    const t = new RtcTransport(id);
    t.pc.addEventListener('datachannel', (e) => t._wire(e.channel));
    await t.pc.setRemoteDescription(await unpackCode(theirCode));
    await t.pc.setLocalDescription(await t.pc.createAnswer());
    await gathered(t.pc);
    return { transport: t, code: await packCode(t.pc.localDescription) };
  }

  /** Wait until the channel is actually carrying, or give up. */
  ready(ms = 15000) {
    if (this.channel?.readyState === 'open') return Promise.resolve(this);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), ms);
      const check = () => {
        // Given up on while we waited. No reason to wait out the clock.
        if (this.closed) { clearTimeout(timer); reject(new Error('closed')); return; }
        if (this.channel?.readyState !== 'open') return;
        clearTimeout(timer);
        resolve(this);
      };
      this.onState = check;
      this.pc.addEventListener('datachannel', () => setTimeout(check, 0));
      check();
    });
  }

  send(msg) {
    if (this.channel?.readyState !== 'open') return this;
    const text = JSON.stringify(msg);
    /*
     * A data channel negotiates a maximum message size — 256 KB in
     * Chromium — and `send` past it throws or takes the channel down with
     * it. This used to hand it the whole machine, which was 1.79 MB.
     * Packed, that is 45 KB; the check is here so that if a message ever
     * does grow past this, it says so instead of killing the connection
     * mid-fight.
     */
    if (text.length > RTC_MESSAGE_MAX) {
      console.warn(`rtc: refusing a ${text.length}B '${msg?.t}' message`);
      this.onMessage?.({ t: 'error', why: 'oversize' });
      return this;
    }
    this.channel.send(text);
    return this;
  }

  close() {
    try { this.channel?.close(); } catch { /* already gone */ }
    try { this.pc.close(); } catch { /* already gone */ }
    super.close();
    this.onState('closed');
    return this;
  }
}

/**
 * The host's end of a room with more than one guest in it.
 *
 * A star, as a LAN game is and for the same reasons (`electron/lan.js`):
 * three connections for four people instead of six, only the host has to be
 * reachable by everybody, and everything reaches everybody in one order. The
 * matchmaker used to make one connection however many it had introduced, both
 * of the others answered it, and nobody got in at all.
 */
export class RtcRoom extends Transport {
  constructor() {
    super('h');
    /** What a guest is called, and the connection to it. */
    this.links = new Map();
  }

  get others() { return this.links.size; }

  /** An offer for one guest, who answers to `guest`. */
  async offer(guest) {
    const made = await RtcTransport.offer('h', guest);
    if (this.closed) { made.transport.close(); return made; }
    this.links.set(guest, made.transport);
    made.transport.onMessage((from, msg) => {
      // Off the list before anybody hears of it: they count who is on it.
      if (msg?.t === 'bye') this.drop(guest);
      // Passed on first, so it is behind nothing that it makes us say.
      for (const [id, link] of this.links) {
        if (id !== guest) link.send({ __from: guest, m: msg });
      }
      this._deliver(guest, msg);
    });
    return made;
  }

  /** As if they had, so that the rest of them are told. */
  hangUp(guest) { this.links.get(guest)?.hangUp(); return this; }

  /** Without this one. */
  drop(guest) {
    const link = this.links.get(guest);
    this.links.delete(guest);
    link?.close();
    return this;
  }

  /** Wait for all of them, and go on with whoever there is. */
  async ready(ms = 15000) {
    await Promise.all([...this.links].map(([id, link]) => link.ready(ms)
      .catch(() => { this.drop(id); })));
    if (!this.links.size) throw new Error('nobody');
    return this;
  }

  send(msg) {
    for (const link of this.links.values()) link.send(msg);
    return this;
  }

  close() {
    for (const id of [...this.links.keys()]) this.drop(id);
    return super.close();
  }
}
