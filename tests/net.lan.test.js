import {
  describe, it, expect, afterEach,
} from 'vitest';
import net from 'node:net';
import { Lan } from '../electron/lan.js';
import { DesktopTransport } from '../src/net/Transport.js';
import { Session, PHASE } from '../src/net/Session.js';
import { InputFrame } from '../src/net/InputFrame.js';

// ============================================================
//  The socket itself, on this computer, with the shell's end of it and the
//  game's end of it both real. Only the bridge between them is a stand-in.
// ============================================================

/** Until it is so, or three seconds. */
const until = async (so) => {
  const give = Date.now() + 3000;
  while (!so() && Date.now() < give) await new Promise((r) => { setTimeout(r, 2); });
  return so();
};

const open = [];
afterEach(() => {
  for (const it of open.splice(0)) it.leave?.() ?? it.close?.();
  delete globalThis.window;
});

/** What `preload.cjs` puts there, for one player. */
function shell() {
  const hears = new Set();
  const lan = new Lan((from, msg) => { for (const fn of hears) fn(from, msg); });
  open.push(lan);
  return {
    lan,
    host: (port) => lan.host(port),
    join: (host, port) => lan.join(host, port),
    send: (msg) => lan.send(msg),
    leave: () => lan.leave(),
    drop: (id) => lan.drop(id),
    onMessage: (fn) => { hears.add(fn); return () => hears.delete(fn); },
  };
}

/**
 * A length of cable between a guest and the host, which can be cut.
 *
 * Nobody is told. Each end still has a socket that is open and says nothing,
 * which is what a pulled plug, a dead router or a lost signal looks like.
 */
function cable(port) {
  const line = { cut: false };
  const pass = (from, to) => {
    from.on('data', (d) => { if (!line.cut) to.write(d); });
    from.on('close', () => { if (!line.cut) to.destroy(); });
    from.on('error', () => {});
  };
  const server = net.createServer((near) => {
    const far = net.createConnection(port, '127.0.0.1');
    open.push({ leave: () => { near.destroy(); far.destroy(); } });
    pass(near, far);
    pass(far, near);
  });
  open.push(server);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      line.port = server.address().port;
      resolve(line);
    });
  });
}

/** One host and the rest guests, all in one fight. */
async function room(n, cables = []) {
  const people = [];
  let port = 0;
  for (let i = 0; i < n; i++) {
    const bridge = shell();
    globalThis.window = { desktop: { net: bridge } };
    const transport = i === 0
      ? await DesktopTransport.host(0)
      : await DesktopTransport.join('127.0.0.1', (cables[i] ? (cables[i] = await cable(port)) : { port }).port);
    if (i === 0) port = bridge.lan.server.address().port;
    people.push(new Session({
      transport, isHost: i === 0, name: `P${i}`, delay: 4,
    }));
    await until(() => people.every((s) => s.players.size === i + 1));
  }
  for (const s of people) s.setReady(true);
  await until(() => people.every((s) => s.phase === PHASE.FIGHT));
  return people;
}

/**
 * Until they have all run so many more steps, or are plainly not going to.
 *
 * `haste` is how many turns each has between one look at the network and the
 * next. Ten seconds of standing still is six hundred, at a real sixtieth.
 */
async function fight(who, steps, haste = 1) {
  const ran = who.map(() => 0);
  await until(() => {
    for (let i = 0; i < haste; i++) {
      who.forEach((s, k) => { ran[k] += s.pump(InputFrame.idle(), () => {}); });
    }
    return ran.every((r) => r >= steps);
  });
  return Math.min(...ran);
}

describe('a room on the LAN', () => {
  it.each([2, 3, 4])('%i of them, and the host walks out of the fight', async (n) => {
    const people = await room(n);
    expect(await fight(people, 30), 'it never got going').toBeGreaterThanOrEqual(30);
    people[0].close();
    const left = people.slice(1);
    await until(() => left.every((s) => s.players.get('h').here === false));
    // It was the host they heard each other through. They waited on one
    // another from there, and with three the fight got one more step in.
    expect(await fight(left, 60), 'it stopped').toBeGreaterThanOrEqual(60);
    for (const s of left) {
      expect(s.phase).toBe(PHASE.FIGHT);
      expect(s.net.dropped.size).toBe(n - 1);
      expect(s.notice).toContain('CPU');
    }
  });

  it('and one guest walking out costs nobody but them', async () => {
    const people = await room(4);
    await fight(people, 30);
    people[2].close();
    const left = [people[0], people[1], people[3]];
    expect(await fight(left, 60), 'it stopped').toBeGreaterThanOrEqual(60);
    const at = left.map((s) => s.net.dropAt.get(people[2].id));
    expect(new Set(at).size, 'not on the same step').toBe(1);
    for (const s of left) expect(s.net.dropped.size).toBe(1);
  });

  it('is still there for the rest when the host leaves with somebody already gone', async () => {
    const people = await room(4);
    await fight(people, 30);
    people[1].close();
    people[0].close();
    const left = people.slice(2);
    expect(await fight(left, 60), 'it stopped').toBeGreaterThanOrEqual(60);
  });
});

describe('a line that goes dead without a word', () => {
  it('takes only who was on the end of it, and on the same step for the rest', async () => {
    const cables = [null, null, true, null];
    const people = await room(4, cables);
    await fight(people, 30);
    cables[2].cut = true;
    const left = [people[0], people[1], people[3]];
    expect(await fight(left, 60, 10), 'still waiting for them').toBeGreaterThanOrEqual(60);
    for (const s of left) expect([...s.net.dropped]).toEqual([people[2].id]);
    const at = left.map((s) => s.net.dropAt.get(people[2].id));
    expect(new Set(at).size, 'not on the same step').toBe(1);
    // And whoever it was has a fight to finish as well.
    expect(await fight([people[2]], 60, 10), 'left standing there').toBeGreaterThanOrEqual(60);
    expect(people[2].net.dropped.size).toBe(3);
  });

  it('and when it is the host everybody plays on alone', async () => {
    const cables = [null, true, true];
    const people = await room(3, cables);
    await fight(people, 30);
    cables[1].cut = true;
    cables[2].cut = true;
    expect(await fight(people, 60, 10), 'still waiting').toBeGreaterThanOrEqual(60);
    for (const s of people) expect(s.net.dropped.size).toBe(2);
  });

  it('and coming back after that is too late to upset anybody', async () => {
    const cables = [null, null, true];
    const people = await room(3, cables);
    await fight(people, 30);
    cables[2].cut = true;
    await fight(people, 60, 10);
    cables[2].cut = false;
    await fight(people, 90);
    for (const s of people) expect(s.phase).toBe(PHASE.FIGHT);
  });
});

describe('dialling somebody who is not a room', () => {
  /** A matchmaker: it speaks when it is spoken to, and gives nobody a name. */
  const stranger = () => new Promise((resolve) => {
    const heard = [];
    const server = net.createServer((sock) => {
      sock.on('error', () => {});
      sock.on('data', (d) => {
        heard.push(JSON.parse(String(d)).t);
        sock.write(`${JSON.stringify({ t: 'queued' })}\n`);
      });
    });
    open.push(server);
    server.listen(0, '127.0.0.1', () => resolve({ heard, port: server.address().port }));
  });

  it('is through as soon as they pick up', async () => {
    const { heard, port } = await stranger();
    const got = [];
    const lan = new Lan((from, msg) => got.push(msg.t));
    open.push(lan);
    let through = false;
    lan.join('127.0.0.1', port, { room: false }).then(() => { through = true; });
    // It waited to be told who it was, which a room does and this does not,
    // so nobody using the game itself ever got as far as asking for a match.
    expect(await until(() => through), 'still waiting to be greeted').toBe(true);
    lan.send({ t: 'queue' });
    expect(await until(() => got.includes('queued'))).toBe(true);
    expect(heard).toEqual(['queue']);
  });

  it('and says so when nobody does', async () => {
    const { port } = await stranger();
    await new Promise((r) => { open.pop().close(r); });
    await expect(new Lan(() => {}).join('127.0.0.1', port, { room: false })).rejects.toThrow();
  });
});
