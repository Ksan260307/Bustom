import { describe, it, expect, beforeEach } from 'vitest';
import {
  encodeShare, decodeShare, isShareCode, measureShare,
  SHARE_PREFIX, SHARE_PREFIX_RAW, QR_BYTE_LIMIT,
} from '../src/core/Share.js';
import { Assembly, computeStats, _resetIds, assemblyFault, ASSEMBLY_VERSION } from '../src/core/Assembly.js';
import { PRESETS } from '../src/core/Roster.js';
import { EQUIP, BUDGET } from '../src/core/constants.js';

// Node has no btoa/atob on older majors; the browser always does.
globalThis.btoa ??= (s) => Buffer.from(s, 'binary').toString('base64');
globalThis.atob ??= (s) => Buffer.from(s, 'base64').toString('binary');

describe('share codes', () => {
  beforeEach(() => _resetIds(0));

  it('round-trips a whole machine', async () => {
    const a = PRESETS.biped.build();
    a.name = 'ROUND TRIP';
    const back = await decodeShare(await encodeShare(a));

    expect(back.name).toBe('ROUND TRIP');
    expect(back.size).toBe(a.size);
    expect(back.core.kind).toBe('core');
    expect(computeStats(back).durability).toBe(computeStats(a).durability);
  });

  it('puts every part back within a millimetre of where it was', async () => {
    // A code leaves out what the other end would not miss: the last twelve
    // digits of an angle, and every setting nobody has touched. MYRIAPOD is
    // the one with the longest chains for that to add up along.
    const a = PRESETS.myriapod.build();
    const back = await decodeShare(await encodeShare(a));
    for (const [id, p] of a.parts) {
      const q = back.get(id);
      expect(q?.kind, id).toBe(p.kind);
      if (!p.mount) continue;
      p.mount.pos.forEach((v, i) => expect(Math.abs(q.mount.pos[i] - v), id).toBeLessThan(6e-4));
      expect(Math.hypot(...q.mount.rot), `${id} is a whole turn`).toBeCloseTo(1, 9);
      const off = Math.abs(p.mount.rot.reduce((n, v, i) => n + v * q.mount.rot[i], 0));
      expect(2 * Math.acos(Math.min(1, off)), `${id} faces the same way`).toBeLessThan(5e-4);
      if (p.kind === 'bone') {
        expect(q.custom, id).toEqual(p.custom);
        expect(q.follow, id).toEqual(p.follow);
        expect(q.weapon, id).toEqual(p.weapon);
        for (const k of ['limit', 'limitBack', 'limitMode', 'hinge', 'invert', 'link']) {
          expect(q[k], `${id} ${k}`).toEqual(p[k]);
        }
      }
    }
  });

  it('keeps everything that makes a build what it is', async () => {
    const a = PRESETS.biped.build();
    // By name, not by size: picking a part out by how wide it happens to be
    // means the test breaks the next time anyone redraws the machine.
    const chest = [...a.parts.values()].find((p) => p.label === 'CHEST');
    const shotId = a.addEquipOnFace(chest.id, 4, EQUIP.SHOT, {
      size: 0.9, bulletColor: 0x6bff6b,
    }).id;
    const rollId = a.addEquipOnFace(chest.id, 2, EQUIP.ROLLING, {
      spin: { dir: -1, rpm: 210 },
    }).id;
    const ball = a.addBlockOnFace(chest.id, 5, 5, { shape: 'sphere', size: [1, 1, 1] });
    const custom = a.addBoneOnFace(chest.id, 0, 'custom', { length: 2 });
    Object.assign(custom.custom, { wave: 'saw', freq: 2.5, offset: 30 });
    a.core.vox.brush(8, 8, 8, 4, 0);
    a.setSize(a.rootId, [1.5, 1.5, 1.5]);

    const back = await decodeShare(await encodeShare(a));
    const shot = back.get(shotId);
    const roll = back.get(rollId);
    expect(shot.equipType).toBe(EQUIP.SHOT);
    expect(shot.bulletColor).toBe(0x6bff6b);
    expect(shot.size).toBeCloseTo(0.9, 6);
    expect(roll.spin).toEqual({ dir: -1, rpm: 210 });
    expect(back.get(custom.id).custom).toMatchObject({ wave: 'saw', freq: 2.5, offset: 30 });
    expect(back.get(ball.id).shape).toBe('sphere');
    expect(back.get(ball.id).vox.solid).toBe(ball.vox.solid);
    expect(back.core.size).toEqual([1.5, 1.5, 1.5]);
    expect(back.core.shape, 'the core is still chamfered').toBe(a.core.shape);
    expect(back.core.vox.solid).toBe(a.core.vox.solid);
  });

  it('round-trips a part document as a part', async () => {
    const doc = Assembly.createPart('SHOULDER POD');
    doc.addBlockOnFace(doc.rootId, 2, 5, { size: [0.5, 0.5, 0.5] });
    const back = await decodeShare(await encodeShare(doc));
    expect(back.isPart).toBe(true);
    expect(back.name).toBe('SHOULDER POD');
    expect(back.size).toBe(2);
  });

  it('is marked, so a stray paste is not mistaken for one', async () => {
    const code = await encodeShare(PRESETS.core.build());
    expect(code.startsWith(SHARE_PREFIX) || code.startsWith(SHARE_PREFIX_RAW)).toBe(true);
    expect(isShareCode(code)).toBe(true);
    expect(isShareCode(`  ${code}  `), 'whitespace is forgiven').toBe(true);
    expect(isShareCode('hello')).toBe(false);
    expect(isShareCode('')).toBe(false);
    expect(isShareCode(null)).toBe(false);
  });

  it('is url-safe and has no padding, so it survives being pasted anywhere', async () => {
    const code = await encodeShare(PRESETS.multileg.build());
    expect(code.slice(SHARE_PREFIX.length)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  // One test a machine rather than one for the roster. All of them together
  // are 3 s of work with nothing else running and went past the 5 s a test is
  // given with the rest of the suite beside it, which says nothing about
  // whether they fit.
  it.each(Object.keys(PRESETS))('compresses %s hard enough to fit in a QR', async (key) => {
    const machine = PRESETS[key].build();
    const raw = JSON.stringify(machine.toJSON());
    const info = await measureShare(machine);
    expect(info.bytes, key).toBeLessThan(QR_BYTE_LIMIT);
    // Only claimed where there is something to squeeze: a bare core is a
    // few hundred bytes of JSON with no redundancy in it, and base64 adds
    // a third back on top. Halving that would be a claim about arithmetic,
    // not about the codec.
    if (raw.length > 2000) {
      expect(info.bytes, `${key} is much smaller than the raw JSON`)
        .toBeLessThan(raw.length / 2);
    }
  });

  it('measure says what it is without the caller decoding it', async () => {
    const machine = await measureShare(PRESETS.biped.build());
    expect(machine.isPart).toBe(false);
    expect(machine.name).toBe('STRIDER');
    expect(machine.fitsQR).toBe(true);

    const part = await measureShare(Assembly.createPart('POD'));
    expect(part.isPart).toBe(true);
  });

  it('refuses anything that is not one of ours, with a reason', async () => {
    await expect(decodeShare('hello')).rejects.toThrow('共有コード');
    await expect(decodeShare('')).rejects.toThrow('共有コード');
    await expect(decodeShare(`${SHARE_PREFIX}!!!!`)).rejects.toThrow('壊れています');
    await expect(decodeShare(`${SHARE_PREFIX_RAW}aGVsbG8`), 'valid base64, not our JSON')
      .rejects.toThrow('壊れています');
  });

  it('refuses a well-formed document that is not a build', async () => {
    const notOurs = `${SHARE_PREFIX_RAW}${btoa('{"format":"something.else"}')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    await expect(decodeShare(notOurs)).rejects.toThrow('BLOSTOM のデータではありません');
  });

  it('an uncompressed code still loads', async () => {
    const a = PRESETS.core.build();
    const json = JSON.stringify(a.toJSON());
    const b64 = btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const back = await decodeShare(SHARE_PREFIX_RAW + b64);
    expect(back.size).toBe(a.size);
  });

  it('survives a code broken across lines, the way a chat app would', async () => {
    const code = await encodeShare(PRESETS.hopper.build());
    const wrapped = code.slice(0, 5) + code.slice(5).replace(/(.{40})/g, '$1\n');
    const back = await decodeShare(wrapped);
    expect(back.size).toBe(PRESETS.hopper.build().size);
  });
});

describe('the rename does not orphan anything', () => {
  it('a code stamped with the old name still opens', async () => {
    // Somebody has already shared one of these — printed it, pasted it into
    // a message, saved the QR. The format on the other side of the prefix
    // never changed, so the only thing standing between them and their
    // machine would be four characters of branding.
    const code = await encodeShare(PRESETS.biped.build());
    const old = code.replace(/^BLO/, 'BRO');
    expect(old).not.toBe(code);
    expect(isShareCode(old), 'still recognised').toBe(true);
    const back = await decodeShare(old);
    expect(back.size).toBe(PRESETS.biped.build().size);
  });

  it('a machine saved under the old name still loads', () => {
    const json = PRESETS.hopper.build().toJSON();
    expect(json.format).toBe('blostom.assembly');
    const older = { ...json, format: 'brostom.assembly' };
    expect(Assembly.fromJSON(older).size).toBe(json.parts.length);
  });

  it('and a document that was never ours is still refused', async () => {
    const notOurs = 'BLO0:' + btoa(JSON.stringify({ format: 'something.else' }))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await expect(decodeShare(notOurs)).rejects.toThrow('BLOSTOM のデータではありません');
  });
});

/** The smallest thing that counts as a machine, and a way to bend one field. */
const core = (id = 'c') => ({ id, kind: 'core', size: [1, 1, 1], children: [] });
const doc = (over = {}) => ({ root: 'c', parts: [core()], ...over });

describe('what a machine document is allowed to be', () => {
  it('lets a real one through', () => {
    expect(assemblyFault(PRESETS.biped.build().toJSON())).toBe(null);
  });

  it('refuses what is not an object at all', () => {
    for (const v of [null, undefined, 42, 'x', [], true]) {
      expect(assemblyFault(v), String(v)).toBeTruthy();
    }
  });

  it('refuses a parts list that is not a list', () => {
    // The one that mattered. A string is iterable, so `for (const o of
    // data.parts)` walked the characters and built a one-part machine.
    expect(assemblyFault(doc({ parts: 'nope' }))).toBeTruthy();
    expect(assemblyFault(doc({ parts: {} }))).toBeTruthy();
    expect(assemblyFault(doc({ parts: [] }))).toBeTruthy();
  });

  it('refuses a root that names nothing', () => {
    // It loaded, with zero parts and a dangling root: a machine with no
    // core, in a game whose preset rules open with "no bare core".
    expect(assemblyFault({ root: 'zzz', parts: [core('a')] })).toBeTruthy();
    expect(assemblyFault({ root: 42, parts: [core()] })).toBeTruthy();
  });

  it('refuses a part that is not a part', () => {
    expect(assemblyFault(doc({ parts: [core(), null] }))).toBeTruthy();
    expect(assemblyFault(doc({ parts: [core(), { kind: 'block' }] }))).toBeTruthy();
  });

  it('refuses more of anything than the budget allows', () => {
    const parts = [core()];
    for (let i = 0; i < BUDGET.block + 1; i++) {
      parts.push({ id: `b${i}`, kind: 'block', parent: 'c', size: [1, 1, 1], children: [] });
    }
    const fault = assemblyFault({ root: 'c', parts });
    expect(fault, 'too many blocks').toBeTruthy();
    expect(fault, 'and it says the number').toContain(String(BUDGET.block));
  });

  it('and counts bones and plates against their own limits', () => {
    for (const [kind, key] of [['bone', 'bone'], ['equip', 'equip']]) {
      const parts = [core()];
      for (let i = 0; i < BUDGET[key] + 1; i++) {
        parts.push({ id: `x${i}`, kind, parent: 'c', children: [] });
      }
      expect(assemblyFault({ root: 'c', parts }), key).toBeTruthy();
    }
  });

  it('refuses parts linked in a circle', () => {
    /*
     * Found by a test written against the machine portrait, which walks up
     * the parent chain to place each box and hung for ever on a part whose
     * parent was itself: no error, no frame, the interface thread simply
     * gone. A share code could carry one.
     */
    expect(assemblyFault({ root: 'c', parts: [core(), { id: 'a', kind: 'block', parent: 'a' }] }))
      .toBeTruthy();
    expect(assemblyFault({
      root: 'c',
      parts: [core(), { id: 'a', kind: 'block', parent: 'b' }, { id: 'b', kind: 'block', parent: 'a' }],
    })).toBeTruthy();
    // And an ordinary chain of parents is not a circle.
    expect(assemblyFault(PRESETS.leviathan.build().toJSON())).toBe(null);
  });

  it('refuses a sculpting resolution that is not one of the four', () => {
    expect(assemblyFault(doc({ voxRes: 64 }))).toBeTruthy();
    expect(assemblyFault(doc({ voxRes: 32 }))).toBe(null);
  });

  it('refuses a document from a build newer than this one', () => {
    // The version was written every time and read by nothing, so a document
    // whose meaning had changed was read as though it had not.
    expect(assemblyFault(doc({ version: ASSEMBLY_VERSION + 1 }))).toBeTruthy();
    expect(assemblyFault(doc({ version: ASSEMBLY_VERSION }))).toBe(null);
    // Older is fine and always was: every migration works by asking whether
    // a field is there.
    expect(assemblyFault(doc({ version: 1 }))).toBe(null);
  });

  it('refuses a document tagged as something else entirely', () => {
    expect(assemblyFault(doc({ format: 'some.other.thing' }))).toBeTruthy();
    expect(assemblyFault(doc({ format: 'brostom.assembly' })), 'the old name still opens')
      .toBe(null);
  });

  it('says what is wrong in words a person can act on', () => {
    // It used to be "Cannot read properties of null (reading 'name')",
    // shown to somebody who had just been sent a broken code.
    for (const v of [null, doc({ parts: 'nope' }), doc({ voxRes: 64 })]) {
      const fault = assemblyFault(v);
      expect(fault).toBeTruthy();
      expect(fault, 'not a TypeError leaking out').not.toMatch(/undefined|null|TypeError/);
    }
  });

  it('fromJSON refuses rather than half-building', () => {
    expect(() => Assembly.fromJSON(doc({ parts: 'nope' }))).toThrow();
    expect(() => Assembly.fromJSON(null)).toThrow();
    expect(() => Assembly.fromJSON(PRESETS.mite.build().toJSON())).not.toThrow();
  });
});

describe('sending a machine and getting it back', () => {
  /*
   * The round trip nothing checked.
   *
   * `ShareDialog._import` read `t` — the translator — where it meant the
   * code it had just put in `code`. `t` is a function, so it is always
   * truthy and `isShareCode(t)` is always false: every valid code anybody
   * pasted was refused, and so was every QR image, because the image path
   * resolves the code and hands it to the same method. Sending worked
   * perfectly, which is why nobody found it: the failure only ever happens
   * to the person on the other end.
   */
  it('a code made here reads as a code', async () => {
    const code = await encodeShare(PRESETS.mite.build());
    expect(code.startsWith(SHARE_PREFIX) || code.startsWith('BLO0:')).toBe(true);
    expect(isShareCode(code), 'the check the dialog makes').toBe(true);
  });

  it('and the translator is not a code, which is what was being asked', () => {
    const translator = (s) => s;
    expect(isShareCode(translator)).toBe(false);
    expect(isShareCode('')).toBe(false);
    expect(isShareCode('hello')).toBe(false);
  });

  it('comes back as the machine that went in', async () => {
    const before = PRESETS.biped.build();
    const back = await decodeShare(await encodeShare(before));
    expect(back.name).toBe(before.name);
    expect(back.parts.size).toBe(before.parts.size);
    // To a tenth of a millimetre, a hundredth of a degree. Where its parts
    // are is a separate question: see "puts every part back".
    const settings = (a) => JSON.stringify(
      a.toJSON().parts.map(({ mount, label, ...rest }) => ({ ...rest, on: mount ? Object.keys(mount) : null })),
      (_, v) => (typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v),
    );
    expect(settings(back)).toBe(settings(before));
    expect(back.toJSON().palette).toEqual(before.toJSON().palette);
  });

  it('brings the names too, unless it is the names that would not fit', async () => {
    const small = PRESETS.mite.build();
    const last = small.list().at(-1);
    last.label = 'おきにいり';
    const back = await decodeShare(await encodeShare(small));
    expect(back.get(last.id).label).toBe('おきにいり');

    // The one nearest the limit goes without rather than not at all.
    const big = PRESETS.colossus.build();
    const code = await encodeShare(big);
    expect(code.length).toBeLessThanOrEqual(QR_BYTE_LIMIT);
    expect((await decodeShare(code)).parts.size).toBe(big.parts.size);
  });

  it('survives every machine on the roster', async () => {
    for (const id of ['gnat', 'quill', 'anvil', 'myriapod', 'colossus']) {
      const before = PRESETS[id].build();
      const back = await decodeShare(await encodeShare(before));
      expect(back.parts.size, id).toBe(before.parts.size);
    }
  });

  it('and refuses a code carrying an over-budget machine', async () => {
    const a = PRESETS.mite.build();
    const json = a.toJSON();
    for (let i = 0; i < BUDGET.block + 4; i++) {
      json.parts.push({ id: `pad${i}`, kind: 'block', parent: json.root, size: [1, 1, 1] });
    }
    // Encoded by hand rather than through `encodeShare`, because the point
    // is a code somebody else made, not one this build would produce.
    const { toBase64Url } = await import('../src/core/Codec.js');
    const bytes = new TextEncoder().encode(JSON.stringify(json));
    await expect(decodeShare(`BLO0:${toBase64Url(bytes)}`)).rejects.toThrow();
  });
});
