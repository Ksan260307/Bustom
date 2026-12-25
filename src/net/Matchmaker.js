import { RtcTransport, RtcRoom, rtcAvailable } from './Rtc.js';
import { t } from '../ui/i18n.js';
import { balanceStamp } from '../core/constants.js';

/**
 * Standing in a queue until somebody who wants the same fight turns up.
 *
 * The matchmaker introduces people and nothing else — it passes two network
 * descriptions between two computers and then has no further part in
 * anything. The fight goes directly between the players; the queue could be
 * switched off mid-match and nobody in one would notice.
 *
 * Which is why the address of it is a setting rather than something built
 * in. Anybody can run `tools/matchmaker.js` and put the address in, and
 * when whoever was running one stops, the code-swap and the LAN game are
 * both still there.
 *
 * There is a DEFAULT now, which there was not. The screen used to open
 * with an empty box and "enter the matchmaking server address", which is a
 * question almost nobody can answer — so internet play shipped switched off
 * for everyone who was not already running their own. Setting
 * `DEFAULT_MATCHMAKER` below to a running instance is the whole of turning
 * it on; leaving it empty is honest about there not being one, and the
 * screen says so rather than asking for something the player has not got.
 */

/**
 * The queue this build points at, or '' for none.
 *
 * One line to fill in when a server is running. It is not a secret and not
 * a credential — the matchmaker introduces two people and then has nothing
 * further to do with the fight.
 */
export const DEFAULT_MATCHMAKER = '';

/**
 * How long to stand in a queue before saying something.
 *
 * A queue with nobody in it looked exactly like a queue that was about to
 * find somebody: "looking for an opponent (0/2)", for ever. At a quiet hour
 * that is the whole of the player's experience of internet play.
 */
export const QUEUE_PATIENCE = 90;

/**
 * How long the host waits for the last of its guests, in ms.
 *
 * Longer than they wait for it, which is 15 s from when they have answered:
 * it starts counting before they have, and working out an answer can take
 * four seconds by itself.
 */
const HOST_WAIT = 20000;

export class Matchmaker {
  constructor({ name = 'PLAYER', onState = () => {}, onNotice = () => {} } = {}) {
    this.name = name;
    this.onState = onState;
    this.onNotice = onNotice;
    /** 'idle' | 'queued' | 'matched' | 'connecting' | 'ready' | 'failed' */
    this.state = 'idle';
    this.bridge = typeof window !== 'undefined' ? window.desktop?.net?.matchmaker : null;
    this.seat = -1;
    this.players = 0;
    this.waiting = 0;
    this.names = [];
    this.rules = null;
    this.transport = null;
    this._off = null;
    /** seat -> what to do with that one's answer. The host's. */
    this._pending = new Map();
    /** Seats that have answered, and seats that went without. */
    this._answered = new Set();
    this._left = new Set();
    /** Seconds spent queued, so a quiet hour can say so. */
    this.waited = 0;
    this._timer = null;
  }

  static get available() {
    return typeof window !== 'undefined'
      && !!window.desktop?.net?.matchmaker
      && rtcAvailable();
  }

  _set(state, note) {
    this.state = state;
    if (note) this.onNotice(note);
    this.onState(state, this);
    return this;
  }

  /**
   * Count the wait, and speak up when it has gone on.
   *
   * Not a failure and not a cancel: the queue keeps running, because
   * somebody may still turn up. It just stops pretending that silence is
   * progress, and points at the two things that work with nobody else
   * online.
   */
  _startPatience() {
    this._stopPatience();
    this.waited = 0;
    this._timer = setInterval(() => {
      this.waited += 5;
      if (this.state !== 'queued') { this._stopPatience(); return; }
      if (this.waited === QUEUE_PATIENCE) {
        this.onNotice(t('まだ相手が見つかりません。ソロプレイかコード交換も使えます'));
      }
    }, 5000);
    return this;
  }

  _stopPatience() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
    return this;
  }

  /** Join the queue for a game with these rules. */
  async queue(address, { players = 2, rules = null } = {}) {
    if (!this.bridge) { this._set('failed', t('この環境ではマッチングできません')); return this; }
    const [host, port] = String(address ?? '').split(':');
    this._off?.();
    this._off = this.bridge.onMessage((msg) => this._receive(msg));
    try {
      await this.bridge.connect(host, Number(port) || 45080);
    } catch (e) {
      this._set('failed', t('マッチングサーバーにつながりません（{0}）', [e?.code ?? e?.message ?? t('エラー')]));
      return this;
    }
    // And with which version. Two that cannot fight each other would only be
    // introduced, turned away at the door, and introduced again.
    this.bridge.send({
      t: 'queue', name: this.name, want: { players, rules, v: balanceStamp() },
    });
    this._set('queued', t('対戦相手を探しています'));
    this._startPatience();
    return this;
  }

  cancel() {
    this._stopPatience();
    // Unless it has been handed over, in which case it is the session's.
    if (this.state === 'connecting') this.transport?.close();
    this.bridge?.send({ t: 'cancel' });
    this.bridge?.close();
    this._off?.();
    this._off = null;
    this._set('idle', '');
    return this;
  }

  /** Done with the introduction; the fight does not need it any more. */
  release() {
    this._stopPatience();
    this.bridge?.close();
    this._off?.();
    this._off = null;
    return this;
  }

  async _receive(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'queued') {
      this.waiting = msg.waiting | 0;
      this.players = msg.want | 0;
      this.onState(this.state, this);
      return;
    }
    if (msg.t === 'peerGone') { this._peerGone(msg.seat | 0); return; }
    if (msg.t === 'matched') {
      this.seat = msg.seat | 0;
      this.players = msg.players | 0;
      this.names = msg.names ?? [];
      this.rules = msg.rules ?? null;
      this._set('matched', t('{0} — 接続しています', [this.names.join(' vs ')]));
      if (this.state !== 'matched') return;   // called off as it was said
      // Seat zero offers, everybody else answers. Somebody has to go first
      // and the rule has to be one both ends work out the same way, without
      // asking.
      if (msg.offerer) await this._offer();
      return;
    }
    if (msg.t === 'signal') {
      if (msg.kind === 'offer') await this._answer(msg.code);
      else if (msg.kind === 'answer') await this._accept(msg.from | 0, msg.code);
    }
  }

  /** What the one in this seat is called, at both ends. */
  _guest(seat) { return `g${seat}`; }

  /** One each, all at once: the slow part is the same for all of them. */
  async _offer() {
    this._set('connecting');
    const room = new RtcRoom();
    this.transport = room;
    const seats = Array.from({ length: Math.max(1, this.players - 1) }, (_, i) => i + 1);
    await Promise.all(seats.map(async (seat) => {
      const { code, accept } = await room.offer(this._guest(seat));
      if (this.state !== 'connecting') return;
      if (this._left.has(seat)) { room.drop(this._guest(seat)); return; }
      this._pending.set(seat, accept);
      this.bridge.send({ t: 'signal', kind: 'offer', to: seat, code });
    }));
    await this._settle(HOST_WAIT);
  }

  async _answer(theirCode) {
    this._set('connecting');
    const { transport, code } = await RtcTransport.answer(theirCode, this._guest(this.seat));
    // Called off while that was being worked out.
    if (this.state !== 'connecting') { transport.close(); return; }
    this.transport = transport;
    this.bridge.send({ t: 'signal', kind: 'answer', to: 0, code });
    await this._settle();
  }

  async _accept(seat, theirCode) {
    const accept = this._pending.get(seat);
    this._pending.delete(seat);
    this._answered.add(seat);
    try {
      await accept?.(theirCode);
    } catch {
      // Not an answer to anything we said. The rest are still coming.
      this.transport.drop(this._guest(seat));
    }
  }

  /**
   * Somebody has let go of the matchmaker.
   *
   * Which is also what everybody does once they are connected, and a guest is
   * connected a moment before its host knows it. So it only means they have
   * left if they had still to answer; after that the connection says.
   */
  _peerGone(seat) {
    if (this.seat === 0) {
      if (this._answered.has(seat)) return;
      this._left.add(seat);
      this._pending.delete(seat);
      this.transport?.drop(this._guest(seat));
    } else if (seat === 0 && this.state === 'matched') {
      this.release();
      this._set('failed', t('相手が離脱しました'));
    }
  }

  async _settle(ms) {
    let up = true;
    try { await this.transport.ready(ms); } catch { up = false; }
    // Called off while we waited, which is not a failure.
    if (this.state !== 'connecting') return;
    // The introduction is over. Everything from here is between the players'
    // computers, and the matchmaker never hears about it.
    this.release();
    if (up) { this._set('ready', t('接続しました')); return; }
    this.transport.close();
    this._set('failed', this._left.size
      ? t('相手が離脱しました')
      : t('接続できませんでした（相手のネットワークが厳しいようです）'));
  }
}
