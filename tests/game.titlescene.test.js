import { describe, it, expect, vi } from 'vitest';

// The title screen builds a real sky through PMREMGenerator, which wants a
// real WebGL renderer. None of that decides how a machine is stood up or
// framed, so it is stood in for; everything else is the genuine article.
vi.mock('../src/game/Sky.js', () => ({
  FIELD_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
  makeSkyline: () => null,
}));

const { TitleScene } = await import('../src/game/TitleScene.js');
const { PRESETS } = await import('../src/core/Assembly.js');

// ============================================================
//  The machine on the front page.
//
//  Whatever is on the bench stands on the title screen, so this reloads
//  every time the player saves, opens a different machine, or comes back
//  from the editor. That makes the interesting part not what it draws but
//  what it does with the LAST one — a rig left behind on every visit to the
//  bench is a leak on the most-visited screen in the game.
//
//  And the framing, which is the only reason the screen looks composed: a
//  four-metre drone and a twelve-metre siege frame have to fill about the
//  same amount of the picture, with the menu's half kept clear.
// ============================================================

const scene = () => new TitleScene({ renderer: {}, post: null });

/** Every mesh currently under the stand, however deep. */
function meshes(title) {
  let n = 0;
  title.stand.traverse((o) => { if (o.isMesh) n++; });
  return n;
}

describe('the machine on the front page', () => {
  it('stands one up', () => {
    const title = scene();
    title.load(PRESETS.biped.build());
    expect(title.rig, 'nothing was built').toBeTruthy();
    expect(meshes(title)).toBeGreaterThan(0);
  });

  it('drops the last one when a new one arrives', () => {
    /*
     * The screen reloads on every trip back from the bench. Keeping the old
     * rig would leak a machine's worth of geometry per visit, on the screen
     * the player passes through most often.
     */
    const title = scene();
    title.load(PRESETS.biped.build());
    const first = title.rig;
    const after = meshes(title);

    title.load(PRESETS.gnat.build());
    expect(title.rig, 'the same rig was kept').not.toBe(first);
    expect(first.root.parent, 'the old machine is still in the scene').toBe(null);
    // A gnat is much smaller than a biped: the count must have moved, not grown.
    expect(meshes(title), 'both machines are in the scene').toBeLessThan(after);
  });

  it('and does not pile them up over a session', () => {
    const title = scene();
    for (let i = 0; i < 8; i++) {
      title.load(i % 2 ? PRESETS.gnat.build() : PRESETS.biped.build());
    }
    title.load(PRESETS.biped.build());
    const alone = scene();
    alone.load(PRESETS.biped.build());
    expect(meshes(title), 'machines accumulated across reloads')
      .toBe(meshes(alone));
  });

  it('takes a copy, so the front page cannot edit the bench', () => {
    const bench = PRESETS.biped.build();
    const title = scene();
    title.load(bench);
    title.rig.assembly.name = 'CHANGED';
    expect(bench.name, 'the title screen edited the machine on the bench')
      .not.toBe('CHANGED');
  });

  it('stands the machine on the floor rather than through it', () => {
    for (const id of ['gnat', 'biped', 'colossus']) {
      const title = scene();
      title.load(PRESETS[id].build());
      const lowest = title.rig.root.position.y + title.rig.restLowestY;
      expect(Math.abs(lowest), `${id} is not standing on the floor`)
        .toBeLessThan(0.001);
    }
  });

  it('frames a small machine and a large one about the same', () => {
    // Not the same distance — the same SHARE of the picture. A camera that
    // does not move puts a drone in the middle distance and a siege frame
    // through the lens.
    const small = scene();
    small.load(PRESETS.gnat.build());
    const large = scene();
    large.load(PRESETS.colossus.build());

    expect(large.camDistance, 'the camera did not back off for a bigger machine')
      .toBeGreaterThan(small.camDistance);
    const ratio = large.camDistance / small.camDistance;
    const sizes = large.rig.boundingRadius / small.rig.boundingRadius;
    // Distance tracks size rather than outrunning it: both fill a similar
    // share of frame, which is the whole point.
    expect(ratio).toBeLessThan(sizes * 1.4);
  });

  it('keeps the machine clear of the menu', () => {
    // The menu is down the left. A machine centred behind it is a machine
    // nobody can see.
    const title = scene();
    title.load(PRESETS.biped.build());
    expect(title.camPan, 'the machine sits behind the menu').toBeGreaterThan(0);
  });

  it('enters and leaves without complaint, and with nothing to draw', () => {
    const title = scene();
    expect(() => { title.enter(); title.update(1 / 60); title.exit(); })
      .not.toThrow();
    // Never loaded: update must not assume a machine is standing there.
    expect(() => title.update(1 / 60)).not.toThrow();
  });

  it('stands there breathing rather than as a statue', () => {
    for (const id of ['biped', 'vesper']) {
      const title = scene();
      title.load(PRESETS[id].build());
      title.enter();
      const seen = [];
      for (let i = 0; i < 240; i++) {
        title.update(1 / 60);
        const arm = title.rig.armBones.find((n) => n.socket);
        seen.push(arm.socket.group.quaternion.x);
      }
      expect(Math.max(...seen) - Math.min(...seen), id).toBeGreaterThan(0.005);
    }
  });

  it('runs for a while without growing', () => {
    const title = scene();
    title.load(PRESETS.biped.build());
    title.enter();
    const before = meshes(title);
    for (let i = 0; i < 600; i++) title.update(1 / 60);
    expect(meshes(title), 'the scene grew while it sat there').toBe(before);
  });
});
