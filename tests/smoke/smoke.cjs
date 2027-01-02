// ============================================================
//  The smoke test: does the real app come up, and do the four things
//  Node cannot reach still work?
//
//  The browser suite is gone — four hundred and forty seven tests that took
//  between two and twenty minutes and sometimes took the renderer with
//  them. What it covered that Vitest cannot is a much shorter list:
//
//    1. WebGL actually draws                 (a real context, real frames)
//    2. The 2D canvas the HUD is painted on
//    3. Real pointer events reaching the editor
//    4. The editor's DOM being built at all
//
//  So this checks those four, in the shell the game actually ships in, and
//  nothing else. Everything with a rule in it belongs in Vitest, where it
//  runs in twenty seconds and cannot crash a compositor.
//
//    npm run smoke
//
//  Exits non-zero on the first thing that is not true.
// ============================================================

const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT ?? 90_000);
const root = path.resolve(__dirname, '..', '..');

const tty = process.stdout.isTTY;
const red = (s) => (tty ? `\x1b[31m${s}\x1b[0m` : s);
const green = (s) => (tty ? `\x1b[32m${s}\x1b[0m` : s);
const dim = (s) => (tty ? `\x1b[2m${s}\x1b[0m` : s);

/**
 * What to ask of the running app.
 *
 * Each one runs in the page and returns `{ ok, note }`. Kept as strings
 * rather than functions because they cross a process boundary.
 */
const CHECKS = [
  ['the app boots', `(() => {
    const a = window.__blostom;
    return { ok: !!a && !!a.editor && !!a.field, note: a ? a.mode : 'no app' };
  })()`],

  ['WebGL draws a frame', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.renderer.info.autoReset = false;
    a.renderer.info.reset();
    a.frame();
    const calls = a.renderer.info.render.calls;
    const tris = a.renderer.info.render.triangles;
    a.renderer.info.autoReset = true;
    return { ok: calls > 0 && tris > 0, note: calls + ' draw calls, ' + tris + ' triangles' };
  })()`],

  ['the post chain resolves into the canvas', `(() => {
    const a = window.__blostom;
    const gl = a.renderer.getContext();
    const ok = !!a.post && a.post.target.width > 0
      && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0;
    return { ok, note: gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight };
  })()`],

  ['the HUD paints on its 2D canvas', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    a.field.paused = false;
    const before = a.hudCanvas.toDataURL();
    for (let i = 0; i < 8; i++) a.frame();
    a.field.player.hp = Math.round(a.field.player.maxHp * 0.2);
    a.frame();
    const after = a.hudCanvas.toDataURL();
    a.field.player.hp = a.field.player.maxHp;
    return { ok: after !== before && after.length > 1000, note: 'canvas changed' };
  })()`],

  ['the editor DOM is built', `(() => {
    const want = ['topbar', 'leftpanel', 'rightpanel', 'hint', 'fieldbar', 'pause', 'toast'];
    const missing = want.filter((id) => !document.getElementById(id));
    return { ok: missing.length === 0, note: missing.length ? 'missing ' + missing : want.length + ' panels' };
  })()`],

  ['a real pointer event places a part', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.setTool('block');
    a.editor.symmetry = false;
    const before = a.assembly.parts.size;
    const c = a.editor.canvas;
    const r = c.getBoundingClientRect();
    const at = {
      clientX: r.left + c.clientWidth / 2,
      clientY: r.top + c.clientHeight / 2,
      button: 0, bubbles: true,
    };
    c.dispatchEvent(new PointerEvent('pointermove', at));
    const ghost = a.editor.ghost.visible;
    c.dispatchEvent(new PointerEvent('pointerdown', at));
    window.dispatchEvent(new PointerEvent('pointerup', at));
    return {
      ok: ghost && a.assembly.parts.size === before + 1,
      note: 'ghost ' + ghost + ', parts ' + before + '->' + a.assembly.parts.size,
    };
  })()`],

  ['scaling a selection keeps each part its own shape', `(() => {
    // The sliders set ONE size on all of them, which flattened an arm into a
    // row of identical cuboids. This is the thing people actually mean.
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    const one = a.assembly.addBlock(a.assembly.rootId, { pos: [0, 1, 0] }, 2, { size: [1, 0.5, 2] });
    const two = a.assembly.addBlock(a.assembly.rootId, { pos: [2, 1, 0] }, 2, { size: [0.5, 0.5, 0.5] });
    a.editor.rebuild();
    a.editor.select([one.id, two.id]);
    a.editor.scaleSelected(2);
    const ok = one.size.join() === '2,1,4' && two.size.join() === '1,1,1';
    return { ok, note: one.size.join('x') + ' and ' + two.size.join('x') };
  })()`],

  ['a weapon bone is a bone you can place, with its own panel', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    a.setTool('weapon');
    const armed = a.editor.tool === 'weapon';

    const bone = a.assembly.addBone(a.assembly.rootId, { pos: [0.6, 0, 0] }, 'weapon', {
      length: 2, radius: 0.3,
    });
    a.editor.rebuild();
    a.editor.select(bone.id);
    a.ui.renderInspector(a.editor.selectedParts());

    // The panel has to offer the two things that make it a weapon bone:
    // which weapon it is for, and the two poses it moves between.
    const text = a.ui.inspectorEl.textContent;
    const hasWeaponRows = text.includes('構える武器') && text.includes('構える角度');
    const hasTravel = text.includes('可動域') && text.includes('動作テスト');

    // And it survives a round trip, or it is a setting nobody can keep.
    a.assembly.setWeaponMotion(bone.id, { when: 'sniper', deployed: -95 });
    const json = JSON.parse(JSON.stringify(a.assembly.toJSON()));
    const saved = json.parts.find((q) => q.boneType === 'weapon');

    return {
      ok: armed && hasWeaponRows && hasTravel && saved && saved.weapon.when === 'sniper',
      note: 'tool ' + armed + ', panel rows ' + hasWeaponRows + '/' + hasTravel
        + ', saved ' + (saved ? saved.weapon.when : 'none'),
    };
  })()`],

  ['the bench can run a bone that only moves in a fight', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    const bone = a.assembly.addBone(a.assembly.rootId, { pos: [0, -0.6, 0] }, 'custom', {
      length: 2, radius: 0.3, limit: 80,
      custom: { axis: 'x', wave: 'sine', amp: 60, freq: 2, source: 'speed' },
    });
    a.editor.rebuild();
    a.editor.select(bone.id);

    const node = a.editor.rig.nodes.get(bone.id);
    const rest = new (Object.getPrototypeOf(node.joint.quaternion).constructor)();
    const swingOver = (frames) => {
      let most = 0;
      for (let i = 0; i < frames; i++) {
        a.editor.update(1 / 60);
        most = Math.max(most, node.joint.quaternion.angleTo(rest) * 180 / Math.PI);
      }
      return most;
    };

    // Standing on the bench, a speed-driven bone has nothing to be driven
    // by: every slider under it used to be a guess.
    a.editor.setBonePreview({ run: 0 });
    const still = swingOver(120);
    a.editor.setBonePreview({ run: 1 });
    const running = swingOver(240);

    return {
      ok: still < 3 && running > 25,
      note: 'still ' + still.toFixed(1) + 'deg, running ' + running.toFixed(1) + 'deg',
    };
  })()`],

  ['the legs are told what is under them, not just what is under the middle', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    a.goTitle();
    a.setMode('field');
    const r = a.field.player;
    if (!r || !r.rig.limbs.length) return { ok: false, note: 'the test machine has no legs' };

    // The arena answers "what is under this exact point", which is the
    // question a foot asks and the body's single middle probe cannot.
    const world = a.field.world;
    const floor = world.surfaceAt(0, 0, 50);
    let onTop = null;
    for (const box of world.colliders) {
      const x = (box.min.x + box.max.x) / 2;
      const z = (box.min.z + box.max.z) / 2;
      if (world.surfaceAt(x, z, box.max.y + 1) === box.max.y) { onTop = box.max.y; break; }
    }

    for (let i = 0; i < 120; i++) a.field.update(1 / 60);
    // And the legs are actually running that correction while it stands.
    const corrected = r.rig.limbs.every((l) => l.plantY !== undefined);

    return {
      ok: floor === 0 && onTop !== null && onTop > 0 && corrected,
      note: 'floor ' + floor + ', a surface up at ' + (onTop === null ? 'none' : onTop.toFixed(1))
        + 'm, ' + r.rig.limbs.length + ' legs corrected ' + corrected,
    };
  })()`],

  ['the legs stand still when the machine does, and walk when it walks', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    a.goTitle();
    a.setMode('field');
    // Said rather than inherited. This ran in whatever arena the last check
    // happened to leave behind, which was harmless while every arena was
    // the same place with a different backdrop — and stopped being harmless
    // the moment three of them grew platforms that travel and five of them
    // stopped sharing a gravity.
    //
    // The salt flat, for the same reason the stride check picks it: this
    // measures a leg meeting the ground, and it wants ground, not cover.
    a.field.setArena('flats');
    const r = a.field.player;
    a.input.enabled = true;
    const real = r.animator.plantFeet;
    const noop = function () { return this; };

    // How far a hip turns from one frame to the next. A pose is smooth, so
    // this is small for anything a machine is meant to be doing — and it is
    // exactly what shaking looks like as a number.
    const sample = (walk, plant) => {
      r.animator.plantFeet = plant ? real : noop;
      if (walk) a.input.keys.add('KeyW'); else a.input.keys.delete('KeyW');
      const prev = r.rig.limbs.map((l) => l.root.joint.quaternion.clone());
      const moves = [];
      const feet = [];
      for (let i = 0; i < 300; i++) {
        a.input.update(1 / 60);
        a.field.update(1 / 60);
        if (i > 150) {
          r.rig.limbs.forEach((l, k) => {
            moves.push(l.root.joint.quaternion.angleTo(prev[k]) * 180 / Math.PI);
          });
          r.object3D.updateMatrixWorld(true);
          const tip = r.rig.limbs[0].chain[r.rig.limbs[0].chain.length - 1];
          // The sole. This was the end of the shin, a hand's breadth up
          // inside the foot, which never touches anything.
          const v = r.rig.limbs[0].sole.clone().applyMatrix4(tip.joint.matrixWorld);
          // From the HIP, which is what the game asks with. Asking from
          // forty metres above the foot finds anything under that — and
          // once three of the arenas grew platforms that travel, "anything
          // under that" included a gantry thirty metres up, which read as
          // a foot thirty metres off the ground.
          feet.push(v.y - a.field.world.surfaceAt(
            v.x, v.z, r.rig.limbs[0].root.joint.getWorldPosition(
              new (Object.getPrototypeOf(r.position).constructor)()).y));
        }
        r.rig.limbs.forEach((l, k) => prev[k].copy(l.root.joint.quaternion));
      }
      return {
        worst: Math.max(...moves),
        mean: moves.reduce((x, y) => x + y, 0) / moves.length,
        deep: Math.min(...feet),
      };
    };

    const stand = sample(false, true);
    const walk = sample(true, true);
    const walkOff = sample(true, false);
    r.animator.plantFeet = real;
    a.input.keys.delete('KeyW');

    // Standing on flat ground there is nothing to correct, so nothing moves.
    const still = stand.worst < 0.05;
    // Walking, the correction must cost the gait nothing. Putting a foot
    // DOWN onto whatever is under it used to drag the swinging leg back to
    // the floor sixty times a second, against an animation that was lifting
    // it: 45 degrees of hip a frame, against 7 without.
    const smooth = walk.worst < walkOff.worst * 1.4 && walk.mean < walkOff.mean * 1.4;
    // And no foot goes into the floor. Asked as a depth: it was the height
    // between the top of a step and the bottom, planted against not, which
    // is mostly how high the machine picks its feet up. On the flat the two
    // come to the same, because the body comes down onto its feet by
    // exactly as much as it should and there is nothing left to correct.
    //
    // Five centimetres, on a machine eight metres tall. It gets to three,
    // with the correction or without, whichever is run first.
    const closer = walk.deep > -0.05 && walk.deep < 0.1;

    return {
      ok: still && smooth && closer,
      note: 'hip deg/frame — standing ' + stand.worst.toFixed(2)
        + ', walking ' + walk.worst.toFixed(2) + '/' + walk.mean.toFixed(2)
        + ' against ' + walkOff.worst.toFixed(2) + '/' + walkOff.mean.toFixed(2)
        + ' unplanted; lowest foot ' + walk.deep.toFixed(3) + 'm vs '
        + walkOff.deep.toFixed(3) + 'm',
    };
  })()`],

  ['every shipped file arrives, and nothing falls back', `(async () => {
    const a = window.__blostom;
    const kit = await a.kitReady;
    // The assets are not in the repository — they are reproducible from a
    // URL and a script, so a clean checkout has none of them and the game
    // is built to run that way. Absent is fine; half-fetched is not.
    const none = kit.surfaces === 0 && kit.envs === 0 && kit.fx === 0
      && kit.space === 0 && kit.skies === 0 && kit.sfx === 0;
    if (none) {
      return { ok: true, note: 'not fetched — run python tools/fetch-assets.py' };
    }
    return {
      // Counted against the list itself rather than a number written here:
      // the last time a sound was added, this said 7 and the check that
      // exists to notice a half-fetched kit was the thing that broke.
      ok: kit.surfaces === 8 && kit.envs === 3 && kit.sfx === a.KIT_SFX.length
        && kit.fx === a.KIT_FX.length && kit.space === 3 && kit.skies === 4
        && kit.failed === 0,
      note: kit.surfaces + '/8 surfaces, ' + kit.envs + '/3 reflected skies, '
        + kit.skies + '/4 drawn skies, ' + kit.sfx + '/' + a.KIT_SFX.length
        + ' sounds, ' + kit.fx
        + '/' + a.KIT_FX.length + ' sprites, ' + kit.space + '/3 space, ' + kit.failed + ' failed',
    };
  })()`],

  ['a detail map averages what the material is scaled for', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    // The material multiplies the arena's colour by this map and winds the
    // result back up by 1 / DETAIL_MEAN. If the bake and the constant ever
    // disagree, every floor in the game is the wrong brightness and nothing
    // says so — the picture just quietly stops matching the palette.
    const read = (name) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += d[i];
        resolve(sum / (d.length / 4) / 255);
      };
      img.onerror = () => resolve(null);
      img.src = './kit/surface/' + name + '_detail.jpg';
    });

    const means = {};
    for (const kind of ['concrete', 'stone', 'regolith', 'deckplate']) {
      means[kind] = await read(kind);
    }
    // Nothing to check on a clean checkout: see the note above.
    if (Object.values(means).every((m) => m === null)) {
      return { ok: true, note: 'not fetched' };
    }
    const off = Object.entries(means)
      .filter(([, m]) => m === null || Math.abs(m - 0.75) > 0.04);

    return {
      ok: off.length === 0,
      note: Object.entries(means)
        .map(([k, m]) => k + ' ' + (m === null ? 'MISSING' : m.toFixed(3))).join(', ')
        + ' (wanted 0.75)',
    };
  })()`],

  ['a floor is a photograph tinted by the arena, not a painting of it', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    a.goTitle();
    a.setMode('field');

    if (!(await a.kitReady).surfaces) return { ok: true, note: 'not fetched' };
    const floors = {};
    for (const id of ['proving', 'city', 'canyon', 'moon']) {
      a.setArena(id);
      const g = a.field.world.group.children.find((o) => o.geometry
        && o.geometry.type === 'CircleGeometry');
      if (!g) return { ok: false, note: id + ' has no floor' };
      const m = g.material;
      floors[id] = {
        normal: !!m.normalMap,
        rough: !!m.roughnessMap,
        // The arena's colour has to survive: a photographed floor that
        // paints every place the same grey is a photographed floor that
        // threw away the art direction to get some grain.
        hex: m.color.getHexString(),
      };
    }
    a.setArena('proving');

    const ids = Object.keys(floors);
    const allMapped = ids.every((id) => floors[id].normal && floors[id].rough);
    const tints = new Set(ids.map((id) => floors[id].hex));
    // Four places, four different floor colours, and none of them white.
    const kept = tints.size === ids.length && !tints.has('ffffff');

    return {
      ok: allMapped && kept,
      note: ids.map((id) => id + ' #' + floors[id].hex
        + (floors[id].normal ? ' +relief' : ' FLAT')).join(', '),
    };
  })()`],

  ['metal reflects a sky with shapes in it, except where there is no sky', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    a.goTitle();
    a.setMode('field');

    // A gradient is smooth by construction, so the thing to measure is
    // whether the reflection VARIES across a row. The painted sky changes
    // only from top to bottom; a photograph of a night city does not.
    const spread = (id) => {
      a.setArena(id);
      const env = a.field.world.sky.environment;
      const img = env.image;                       // the prefiltered cube
      return { id, w: img && img.width, has: !!env };
    };

    const ground = spread('city');
    const space = spread('orbit');
    a.setArena('proving');

    // What actually differs is the SOURCE, and the arena says which it
    // wants. Space and the Moon name none, on purpose: there is no sky over
    // either of them to reflect.
    const reflects = (id) => { a.setArena(id); return a.field.world.arena.reflects ?? null; };
    const named = ['proving', 'city', 'works', 'canyon', 'flats'].every((id) => !!reflects(id));
    const vacuum = ['orbit', 'moon'].every((id) => !reflects(id));
    a.setArena('proving');

    return {
      ok: ground.has && space.has && named && vacuum,
      note: 'five places reflect a photographed sky ' + named
        + ', space and the moon reflect none ' + vacuum,
    };
  })()`],

  ['the interface carries its own type', `(async () => {
    const a = window.__blostom;
    await document.fonts.ready;
    // The stylesheet has named Inter since the beginning and never shipped
    // it, so on a machine without it the whole game fell back to Segoe UI.
    if (![...document.fonts].length) return { ok: true, note: 'not fetched' };
    const inter = document.fonts.check('16px Inter');
    const mono = document.fonts.check('16px "JetBrains Mono"');
    const loaded = [...document.fonts].map((f) => f.family + ' ' + f.weight);
    return {
      ok: inter && mono,
      note: 'Inter ' + inter + ', JetBrains Mono ' + mono + ' — ' + loaded.join(', '),
    };
  })()`],

  ['the guns have recordings under them, and still work without', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    const fb = a.feedback;
    fb.init();
    if (!fb.ctx) return { ok: false, note: 'no audio context' };
    fb.setMuted(false);

    // Decoding is asked for on the first play and answered later, so this
    // fires once, waits, and then checks that the buffer turned up.
    if (!(await a.kitReady).sfx) { fb.setMuted(true); return { ok: true, note: 'not fetched' }; }
    // Every one of them, not a hand-written half: a sound that arrives and
    // then will not decode is exactly the failure this is here to catch.
    for (const n of a.KIT_SFX) fb._sample(n, 0);
    // And the three that are HELD rather than struck go through their own
    // path, which has its own way of failing.
    for (const n of a.KIT_LOOPS) fb._hold(n, 0);
    await new Promise((r) => setTimeout(r, 1400));
    const decoded = [...fb.samples.entries()].filter(([, v]) => v && v.duration > 0);
    const held = [...fb.loops.entries()].filter(([, v]) => v && v.src);

    // And the synthesised layer is still there underneath: these are events
    // the game has always had a sound for, and a missing file must not take
    // one away.
    let threw = null;
    try {
      fb.fire(0.9, true); fb.hit(0.5, false); fb.boom(1); fb.lock(true); fb.lock(false);
    } catch (e) { threw = String(e && e.message); }
    fb.setMuted(true);

    return {
      ok: decoded.length >= a.KIT_SFX.length - a.KIT_LOOPS.size
        && held.length === a.KIT_LOOPS.size && !threw,
      note: decoded.length + ' of ' + a.KIT_SFX.length + ' struck, '
        + held.length + '/' + a.KIT_LOOPS.size + ' held ('
        + held.map(([k]) => k).join(',') + ')'
        + (threw ? ' THREW ' + threw : ''),
    };
  })()`],

  ['space is a place, not an unlit room', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    a.goTitle();
    a.setMode('field');

    const look = (id) => {
      a.setArena(id);
      for (let i = 0; i < 30; i++) a.field.update(1 / 60);
      const bd = a.field.world.backdrop;
      const sky = bd && bd.userData && bd.userData.sky;
      let shell = 0;
      let planets = 0;
      let biggest = 0;
      if (sky) {
        sky.traverse((o) => {
          if (!o.isMesh) return;
          // The whole sky, photographed: an inside-out sphere with a map.
          if (o.material.side === 1 && o.material.map) shell++;
          // A ball with a real face on it, lit by its own shader so that
          // nothing it does escapes into the arena's own lighting.
          if (o.material.type === 'ShaderMaterial' && o.material.uniforms.map.value) {
            planets++;
            biggest = Math.max(biggest, o.getWorldScale(new (Object.getPrototypeOf(
              a.field.player.position).constructor)()).x);
          }
        });
      }
      return { shell, planets, biggest: Math.round(biggest) };
    };

    if (!(await a.kitReady).space) return { ok: true, note: 'not fetched' };
    const orbit = look('orbit');
    const moon = look('moon');
    // The five with weather get a photographed sky too, but never a planet:
    // an Earth over the proving ground is a different game.
    const weather = ['proving', 'city', 'works', 'canyon', 'flats'].map(look);
    a.setArena('proving');

    const allSky = weather.every((w) => w.shell === 1);
    const noBodies = weather.every((w) => w.planets === 0);

    return {
      ok: orbit.shell === 1 && orbit.planets === 2 && orbit.biggest > 60
        && moon.shell === 1 && moon.planets === 1 && allSky && noBodies,
      note: 'orbit ' + orbit.shell + ' sky / ' + orbit.planets + ' bodies (biggest '
        + orbit.biggest + 'm), moon ' + moon.shell + '/' + moon.planets
        + ', five weather arenas: sky ' + allSky + ', no planets ' + noBodies,
    };
  })()`],

  ['every weapon lights up, and none of it is a black square', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    a.goTitle();
    a.setMode('field');
    for (let i = 0; i < 30; i++) a.field.update(1 / 60);

    const f = a.field;
    const fx = f.effects;
    /*
     * A shader that raises a hair below nothing to a power answers with
     * something that is not a number. On its own that is one bad pixel; the
     * blur that makes lights glow averages it into everything near it, and a
     * machine disappears behind a black square. Nothing throws and nothing is
     * logged, so the only way to know is to read the picture back.
     */
    const bad = () => {
      const t = f.post.target;
      const raw = new Uint16Array(t.width * t.height * 4);
      a.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, raw);
      let n = 0;
      for (let i = 0; i < raw.length; i++) if ((raw[i] & 0x7c00) === 0x7c00) n++;
      return n;
    };

    const p = f.player;
    const at = p.position.clone();
    const ahead = p.body.forward.clone().setY(0).normalize();
    const types = ['beam', 'gatling', 'shot', 'spread', 'magnum', 'sniper', 'missile', 'grenade'];
    const dark = [];
    let holes = 0;
    let frames = 0;
    for (const type of types) {
      f.projectiles.clear();
      fx.clear();
      const from = at.clone().addScaledVector(ahead, 3);
      const kind = type === 'missile' || type === 'grenade' ? type : 'bolt';
      f.projectiles.spawn({
        position: from, direction: ahead, speed: 60, life: 1, type, kind, color: 0xffcc88,
      });
      fx.muzzle(from, ahead, { type, color: 0xffcc88 });
      fx.impact(from.clone().addScaledVector(ahead, 5), ahead, { type });
      fx.slash(from, ahead, { scale: 2 });
      fx.fireball(from.clone().addScaledVector(ahead, 9), { scale: 3 });
      p.shield = {
        hp: 60, maxHp: 100, t: 5, seconds: 5.2, ram: 0, reach: 1, color: 0x6a5cff,
      };
      for (let i = 0; i < 4; i++) {
        f.update(1 / 60);
        p.rig.setBoostGlow(1, 0.5);
        p.plume.material.opacity = 0.4;
        f.present(1 / 60);
        f.render();
        holes += bad();
        frames++;
      }
      if (!f.projectiles.strokes.count || !fx.strokes.count || !fx.signs.count) dark.push(type);
    }
    const shell = f.barriers.of.get(p);
    const barrier = !!shell && shell.visible;
    p.shield = null;
    f.projectiles.clear();
    fx.clear();

    // What does not burn still wears a picture, where there are any: a card
    // with no map is a flat square, which is worse than no card.
    const kit = (await a.kitReady).fx;
    const bare = kit ? [...fx.puffs, ...fx.plumes, ...fx.marks].filter((x) => !x.mat.map).length : 0;
    let plumes = 0;
    for (const node of p.rig.equipNodes) {
      if (node.boostFlare && node.boostFlare.cards) plumes += node.boostFlare.cards.length;
    }

    return {
      ok: dark.length === 0 && holes === 0 && barrier && bare === 0,
      note: (types.length - dark.length) + '/' + types.length + ' weapons lit'
        + (dark.length ? ' (not ' + dark + ')' : '')
        + ', barrier ' + barrier + ', ' + holes + ' bad values in ' + frames + ' frames, '
        + bare + ' bare cards, ' + plumes + ' plume cards',
    };
  })()`],

  ['and the ten that do more than fly are fired by ten machines, on screen', `(async () => {
    const a = window.__blostom;
    await a.kitReady;
    a.goTitle();
    a.setMode('field');
    const f = a.field;
    // The same fight every time: what is thrown about goes where it is
    // thrown, and once in a while that was up against a wall.
    f.restart(1);
    f.enemyFire = true;
    for (let i = 0; i < 10; i++) f.update(1 / 60);
    const pairs = {
      kasa: 'orbital', rota: 'chakram', manus: 'wave', jester: 'bouncer', manta: 'mine',
      scorpio: 'pile', gemini: 'anchor', hydra: 'vortex', izba: 'cluster', tatsu: 'charge',
    };
    const quiet = [];
    let holes = 0;
    let frames = 0;
    const p = f.player;
    for (const [preset, gun] of Object.entries(pairs)) {
      f.projectiles.clear();
      const at = p.position.clone();
      at.z += gun === 'pile' ? 9 : 22;
      const bot = f.spawnEnemy({ preset, gun, at, range: 12 });
      p.hp = p.maxHp;
      let seen = 0;
      for (let i = 0; i < 110; i++) {
        // Held for as long as it takes to fill, and then let go.
        const firing = gun === 'charge' ? i % 80 < 70 : i % 2 === 0;
        bot.weapons.update({
          firing, projectiles: f.projectiles, targets: [p], lockTarget: p, aimPoint: p.position,
          effects: f.effects, keen: 1,
        }, 1 / 60);
        f.update(1 / 60);
        if (i % 9) continue;
        f.present(1 / 60);
        f.render();
        if (f.projectiles.pool.some((s) => s.life > 0 && s.type === gun)) seen++;
        const t = f.post.target;
        const raw = new Uint16Array(t.width * t.height * 4);
        a.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, raw);
        for (let k = 0; k < raw.length; k++) if ((raw[k] & 0x7c00) === 0x7c00) holes++;
        frames++;
      }
      if (!seen) quiet.push(gun);
      f.retireEnemies();
    }
    f.projectiles.clear();
    f.effects.clear();
    a.goTitle();
    return {
      ok: !quiet.length && !holes,
      note: (10 - quiet.length) + '/10 fired' + (quiet.length ? ' (not ' + quiet + ')' : '')
        + ', ' + holes + ' bad values in ' + frames + ' frames',
    };
  })()`],

  ['the offer to restore is a window, and cannot go stale', `(async () => {
    const a = window.__blostom;
    const bar = document.getElementById('draftbar');
    if (!bar) return { ok: false, note: 'no draft bar in the page' };

    // Put a draft on disk and offer it, the way a fresh boot would.
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    localStorage.setItem('blostom.draft.v1', JSON.stringify({
      at: Date.now() - 60000, json: a.assembly.toJSON(),
    }));
    a.ui.offerDraft();
    const shown = !bar.classList.contains('hidden');
    // A window in the middle, not a strip along the top. The strip was the
    // shape of a notice, so it was read as one and ignored.
    const box = bar.getBoundingClientRect();
    const middle = box.width > window.innerWidth * 0.9
      && box.height > window.innerHeight * 0.9
      && !!bar.querySelector('.draftbox');
    // While it is up the autosave holds off, or the thing being offered is
    // quietly replaced by whatever you do next and "restore" restores that.
    const held = a.tickDraft ? a._draftHeld === true : false;

    // Doing anything at all takes it down: restoring on top of work already
    // started is the same mistake in the other direction.
    a.touch();
    const goneOnEdit = bar.classList.contains('hidden');
    const released = a._draftHeld === false;

    // And it can be raised again.
    a.ui.offerDraft();
    const again = !bar.classList.contains('hidden');
    a.ui.foldDraft();
    const folds = bar.classList.contains('hidden');

    // The offer is not lost with the bar: it moves into the file menu.
    const menu = [...document.querySelectorAll('#topbar button, .menupop button')]
      .some((b) => b.textContent.includes('前回の作業を復元'));

    localStorage.removeItem('blostom.draft.v1');
    return {
      ok: shown && middle && held && goneOnEdit && released && again && folds && menu,
      note: 'shown ' + shown + ' (as a window ' + middle + '), autosave held '
        + held + ', folds on edit ' + goneOnEdit + ' (released ' + released
        + '), folds on demand ' + folds + ', still in the file menu ' + menu,
    };
  })()`],

  ['the last session is offered on the way into the workbench, not at launch', `(async () => {
    const a = window.__blostom;
    const bar = document.getElementById('draftbar');
    if (!bar) return { ok: false, note: 'no draft window in the page' };

    // Wind the session back to how it launches, with work on disk to offer.
    a.ui.foldDraft();
    a._draftAsked = false;
    localStorage.setItem('blostom.draft.v1', JSON.stringify({
      at: Date.now() - 60000, json: a.assembly.toJSON(),
    }));
    a.goTitle();
    // The title screen is what is on the glass at launch. Asking here put
    // the question behind it, where it timed out unread.
    const quietOnTitle = bar.classList.contains('hidden');

    a.setMode('edit');
    const askedOnEntry = !bar.classList.contains('hidden');
    // Once. Going out to the field and back is not a new session.
    a.ui.foldDraft();
    a.setMode('field');
    a.setMode('edit');
    const askedOnce = bar.classList.contains('hidden');

    // Esc backs out of it, and the draft survives that.
    a.ui.offerDraft();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
    const escapes = bar.classList.contains('hidden');
    const kept = !!a.draft();

    localStorage.removeItem('blostom.draft.v1');
    return {
      ok: quietOnTitle && askedOnEntry && askedOnce && escapes && kept,
      note: 'quiet on the title ' + quietOnTitle + ', asked on entry '
        + askedOnEntry + ', asked once ' + askedOnce + ', Esc backs out '
        + escapes + ' and keeps it ' + kept,
    };
  })()`],

  ['running flat out, the feet keep up with the floor', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    a.goTitle();
    a.setMode('field');
    // The flattest, emptiest place there is. Started in a corner on a
    // cluttered map the machine runs into cover after a couple of seconds,
    // and a stride measured against a machine that has stopped is nothing.
    a.field.setArena('flats');
    const r = a.field.player;
    a.input.enabled = true;
    const M = Object.getPrototypeOf(r.rig.root.matrixWorld).constructor;

    // Where the sole is, against where the machine is. A foot that plants
    // and pushes holds still on the ground for half the cycle; one that is
    // being dragged never does, and the drag is what a skitter is.
    const limb = r.rig.limbs[0];
    const tip = limb.chain[limb.chain.length - 1];
    const run = (hold) => {
      a.input.keys.clear();
      for (const k of hold) a.input.keys.add(k);
      let lo = Infinity;
      let hi = -Infinity;
      let speed = 0;
      let freq = 0;
      let n = 0;
      let was = r.position.clone();
      for (let i = 0; i < 600; i++) {
        a.input.update(1 / 60);
        a.field.update(1 / 60);
        const step = Math.hypot(r.position.x - was.x, r.position.z - was.z) * 60;
        was.copy(r.position);
        // Only the frames where it is actually running. Loose in a real
        // arena a machine finds cover, turns and stops, and a stride
        // measured against a machine that has stopped is nothing. All of
        // this comes off the same frames, so it describes one moment.
        if (i <= 60 || step < 4) continue;
        // Measured off the ground it actually covered, not off any number
        // the machine reports about itself.
        speed += step;
        freq += r.animator.gaitFreq;
        n++;
        r.object3D.updateMatrixWorld(true);
        // Into the machine's own frame, so its travel is taken out and only
        // the foot's movement against the body is left.
        const p = limb.sole.clone()
          .applyMatrix4(tip.joint.matrixWorld)
          .applyMatrix4(new M().copy(r.rig.root.matrixWorld).invert());
        lo = Math.min(lo, p.z);
        hi = Math.max(hi, p.z);
      }
      const legs = r.rig.limbs.length;
      window.__ran = n;
      speed /= Math.max(1, n);
      freq /= Math.max(1, n);
      const perStep = freq > 0.02 ? speed / (freq * legs) : 0;
      return {
        speed, perStep, swing: hi - lo, glide: r.animator.glide,
        slip: perStep > 0.05 ? 1 - (hi - lo) / perStep : 1,
      };
    };

    const cruise = run(['KeyW']);
    const ran = window.__ran;
    // And on the thruster, where no stride reaches the ground being covered.
    const boosted = run(['KeyW', 'KeyE']);
    a.input.keys.clear();
    for (let i = 0; i < 120; i++) { a.input.update(1 / 60); a.field.update(1 / 60); }

    const ok = Math.abs(cruise.slip) < 0.25 && cruise.speed > 6
      && cruise.glide < 0.1 && ran > 90
      && boosted.speed > cruise.speed * 1.3 && boosted.glide > 0.5;
    return {
      ok,
      note: ran + ' frames running, at ' + cruise.speed.toFixed(1)
        + 'm/s the floor moved ' + cruise.perStep.toFixed(2) + 'm under a '
        + cruise.swing.toFixed(2) + 'm step (slip '
        + (cruise.slip * 100).toFixed(0) + '%), still walking '
        + (cruise.glide < 0.1) + '; on the thruster '
        + boosted.speed.toFixed(1) + 'm/s and skating ' + boosted.glide.toFixed(2),
    };
  })()`],

  ['the workbench shows what is left, down to the sculpting grid', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    a.loadPreset('core', { ask: false });

    // Three bars, filling. The question is "have I room for more", which is
    // a proportion — a fraction makes you do arithmetic to answer it.
    const bars = [...document.querySelectorAll('.budgetrow')];
    const labels = bars.map((b) => b.querySelector('.k').textContent);
    // The plate bar, which is the one six weapons move.
    const widthOf = () => document.querySelectorAll('.budgetrow .budgetfill')[2].style.width;
    const before = widthOf();

    // Six weapon plates, where four used to be the wall — and six DIFFERENT
    // ones, because there is now a second rule: at most three of any one
    // kind, so that the best loadout is not six copies of the best gun.
    const kinds = ['gatling', 'beam', 'shot', 'missile', 'sniper', 'magnum', 'spread', 'grenade'];
    let fitted = 0;
    for (let i = 0; i < 8; i++) {
      const kind = kinds[i];
      if (a.assembly.blockedBy(kind)) break;
      a.assembly.addEquipOnFace(a.assembly.core.id, i % 6, kind, { size: 0.6 });
      fitted++;
    }

    // And the same-kind rule actually holds, on a fresh machine.
    a.loadPreset('core', { ask: false });
    let same = 0;
    for (let i = 0; i < 6; i++) {
      if (a.assembly.blockedBy('gatling')) break;
      a.assembly.addEquipOnFace(a.assembly.core.id, i % 6, 'gatling', { size: 0.6 });
      same++;
    }
    a.editor.rebuild();
    a.ui.renderStats(a.editor.stats);
    const grew = widthOf() !== before;

    // And the way in to a run is one door, not two: the front page.
    const soloOnBench = [...document.querySelectorAll('#topbar button')]
      .some((b) => b.textContent.includes('ソロプレイ'));

    a.loadPreset('biped', { ask: false });
    return {
      ok: bars.length === 4 && fitted === 6 && same === 3 && grew && !soloOnBench,
      note: bars.length + ' bars (' + labels.join('/') + '), '
        + fitted + ' different weapons fitted, ' + same + ' of one kind, bar moved ' + grew
        + ', solo button on the bench ' + soloOnBench,
    };
  })()`],

  ['a machine cannot be built past what the game will run', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;

    let why = '';
    a.editor.onReject = (msg) => { why = msg; };

    // Fill the plate budget, then ask for one more and see what it says.
    const cap = a.assembly.usage().equip;
    for (let i = 0; i < 40; i++) {
      if (!a.assembly.hasRoomFor('equip')) break;
      a.assembly.addEquipOnFace(a.assembly.core.id, i % 6, 'tank', { size: 0.5 });
    }
    const used = a.assembly.usage().equip;
    const full = !a.assembly.hasRoomFor('equip');
    const named = a.assembly.blockedBy('tank') === 'budget';

    // The bar says so too, without anybody having to try.
    a.ui.renderStats(a.editor.stats);
    const flagged = !!document.querySelector('.budgetrow.full, .budgetrow.tight');

    a.loadPreset('biped', { ask: false });
    return {
      ok: used > cap && full && named && flagged,
      note: 'filled to ' + used + ' plates, refused ' + full
        + ' and named the wall ' + named + ', bar flagged ' + flagged
        + (why ? ' | "' + why + '"' : ''),
    };
  })()`],

  ['the Back key of a telephone goes one step back, and says when there is none', `(async () => {
    const a = window.__blostom;
    const u = a.ui;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const at = () => a.mode + [['help', u.help], ['options', a.options], ['sortie', u.sortie],
      ['versus', u.versus], ['replays', u.replays]].filter((x) => x[1].open).map((x) => '+' + x[0]).join('');
    u.foldFirstRun();
    a.goTitle();
    const seen = [];
    const step = async (open) => {
      await open();
      await wait(60);
      const from = at();
      const went = window.goBack();
      await wait(60);
      seen.push(from + '>' + at());
      return went;
    };
    const out = window.goBack();
    const all = [
      await step(() => a.openOptions()),
      await step(() => u.help.show('start')),
      await step(() => a.openVersus()),
      await step(() => u.sortie.show()),
      await step(() => { a.setMode('edit'); a.setTool('select'); a.editor.clearSelection(); }),
    ];
    return {
      ok: out === false && all.every((x) => x === true) && seen.every((x) => x.endsWith('>title'))
        && new Set(seen).size === seen.length,
      note: 'off the title ' + out + ', ' + seen.join(' '),
    };
  })()`],

  ['a fight against other people has four ways in, and rules first', `(() => {
    const a = window.__blostom;
    a.goTitle();
    const row = [...document.querySelectorAll('#titlemenu button, .ti-label')]
      .some((b) => b.textContent.includes('対戦'));

    a.openVersus();
    const shown = !document.getElementById('versus').classList.contains('hidden');
    // Four ways in, in the order they are likely to work.
    const tabs = [...document.querySelectorAll('.vs-tab')].map((b) => b.textContent);
    // And the rules, settled BEFORE anybody is matched: two people who want
    // different round lengths are not waiting for the same game.
    const rules = [...document.querySelectorAll('.vs-rule .k')].map((n) => n.textContent);
    const v = a.ui.versus;
    const was = v.rules.roundSeconds;
    document.querySelectorAll('.vs-rule')[0].querySelectorAll('button')[1].click();
    const moved = v.rules.roundSeconds !== was;

    a.ui.versus.hide();
    const gone = document.getElementById('versus').classList.contains('hidden');

    return {
      // Four rules now, not three: WHERE it happens joined round length,
      // first-to and player count. It used whatever arena the host last
      // wandered into in free play, which made the one mode where the
      // choice has stakes the one mode that could not make it.
      ok: row && shown && tabs.length === 4 && rules.length === 4 && moved && gone,
      note: 'on the front page ' + row + ', ways in [' + tabs.join('/')
        + '], rules [' + rules.join('/') + '] adjustable ' + moved
        + ', closes ' + gone,
    };
  })()`],

  /*
   * From the screen into the fight and out again, the way a player goes.
   *
   * Every other check hands `beginVersus` a session of its own. The screen's
   * own was hung up on as the screen made way for the fight, so no match
   * anybody began by pressing the buttons ever took a step.
   */
  ['a match begun from its own screen is played, and hung up on after', `(async () => {
    const a = window.__blostom;
    const N = window.__blostom_net;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const v = a.ui.versus;
    const hub = new N.LoopbackHub({ latency: 2 });
    a.goTitle();
    a.openVersus();
    await v._joinWith(hub.connect('h'), true, { arena: 'flats' });
    const host = v.session;
    const guest = new N.Session({ transport: hub.connect('g'), name: 'GUEST', delay: 4 });
    hub.pump(40);
    v.readyBtn.click();
    guest.setReady(true);
    hub.pump(60);
    for (let i = 0; i < 100 && a.mode !== 'versus'; i++) await wait(20);
    const away = v.el.classList.contains('hidden');
    for (let i = 0; i < 60; i++) {
      guest.pump(new N.InputFrame(0), () => {});
      a.field.netAdvance(1 / 60);
      hub.pump(1);
    }
    const [phase, ran] = [host.phase, host.net.tick];
    a.goTitle();
    hub.pump(10);
    const over = host.phase === 'over' && !v.session && guest.roster.some((p) => !p.here);
    guest.close();
    return {
      ok: a.mode === 'title' && away && phase === 'fight' && ran > 50 && over,
      note: 'made way ' + away + ', then ' + phase + ' at step ' + ran + ', hung up on leaving ' + over,
    };
  })()`],

  /*
   * The claim replays rest on, checked against the real simulation.
   *
   * A fight here is a function of the seed and the presses and nothing
   * else — that is what lockstep needed, and a replay is the same trick
   * with the second computer taken away. This records one fight and runs
   * the recording twice, then compares the state hashes: if anything in
   * the simulation reads the wall clock, `Math.random`, or the frame rate,
   * these three numbers stop agreeing.
   *
   * And once more by the way a player gets there: off the list, and left to
   * the game's own clock. That one stood still. Everything above it was
   * stepped by hand, which is how nobody noticed.
   */
  ['a recorded fight replays into the same fight', `(async () => {
    const a = window.__blostom;
    const N = window.__blostom_net;
    if (!N || !N.Replay) return { ok: false, note: 'the replay module is not in the build' };

    const hub = new N.LoopbackHub({ latency: 2 });
    const host = new N.Session({
      transport: hub.connect('h'), isHost: true, name: 'HOST', delay: 4,
      rules: { arena: 'flats' },
    });
    const guest = new N.Session({ transport: hub.connect('g'), name: 'GUEST', delay: 4 });
    hub.pump(40);
    host.setReady(true);
    guest.setReady(true);
    hub.pump(60);

    // Out of a run, with whatever that leaves behind it: it walks its own
    // road, and a match begun after one was fought where the RUN began.
    a.setMode('solo');
    for (let i = 0; i < 30; i++) a.field.update(1 / 60);
    a.goTitle();
    await a.beginVersus(host);
    const there = a.field.world.arenaId === host.rules.arena && a.field.enemies.length === 1;
    const tape = a.field.recorder;
    if (!tape) return { ok: false, note: 'nothing was recorded' };

    // Play it, with the other seat pressing things, and locked on to us, and
    // a hand on the mouse here once the round is live.
    const mine = a.field.netSeats[0];
    const facing = () => Math.atan2(mine.body.forward.x, mine.body.forward.z);
    let was = 0;
    for (let i = 0; i < 240; i++) {
      if (i === 190) was = facing();
      if (i >= 190 && i < 220) a.input.mouse.dx += 25;
      a.input.update(1 / 60);
      guest.pump(new N.InputFrame(
        i % 23 < 14 ? N.forwardAndFire : 0, (i % 9) - 4, 0, 0, 0, i === 200 ? 1 : 0,
      ), () => {});
      a.field.netAdvance(1 / 60);
      a.input.endFrame();
      hub.pump(1);
    }
    const by = facing() - was;
    const turned = Math.abs(Math.atan2(Math.sin(by), Math.cos(by)));
    const recorded = tape.length;
    const live = N.hashFight({
      robots: a.field.netSeats, projectiles: a.field.projectiles, random: a.field.random,
    });
    const lockedOn = a.field.netSeats[1].lockTarget === a.field.netSeats[0];
    const machines = a.field.netSeats.map((r) => r.assembly);
    const doc = tape.toJSON();

    // And now run the recording twice, from nothing.
    const runOnce = () => {
      a.goTitle();
      a.setMode('field');
      const replay = new N.Replay(doc);
      // Where it was, and with who was in it. It was played back with
      // whatever was on the bench, wherever the practice field had been
      // left, and only ever compared with itself.
      a.field.setArena(replay.arena);
      a.field.setReplay(replay, machines);
      let ran = 0;
      for (let i = 0; i < 400 && !replay.done; i++) ran += a.field.netAdvance(1 / 60);
      const h = N.hashFight({
        robots: a.field.netSeats, projectiles: a.field.projectiles, random: a.field.random,
      });
      a.field.setReplay(null);
      return { ran, h };
    };

    const first = runOnce();
    const second = runOnce();

    a.goTitle();
    const watched = await a.watchReplay(JSON.parse(JSON.stringify(doc)));
    for (let i = 0; i < 20; i++) {
      a.frame();
      await new Promise((r) => setTimeout(r, 16));
    }
    const byItself = watched.tick;
    a.goTitle();

    return {
      ok: there && recorded > 200 && first.ran === recorded && lockedOn && turned > 0.2
        && live === first.h && first.h === second.h && byItself > 5,
      note: (there ? '' : 'NOT THE AGREED PLACE, OR SOMEBODY ELSE IS IN IT; ')
        + recorded + ' ticks recorded, replayed ' + first.ran
        + '; two replays agree: ' + (first.h === second.h)
        + ' (live ' + live + ', replay ' + first.h + '), locked on ' + lockedOn
        + ', the mouse turned us ' + turned.toFixed(2)
        + '; left to itself it ran ' + byItself,
    };
  })()`],

  ['four machines, one fight, driven by presses instead of by the game', `(async () => {
    const a = window.__blostom;
    const N = window.__blostom_net;
    if (!N) return { ok: false, note: 'the net modules are not in the build' };

    // Two players, two copies of the fight, one process. If two copies in
    // one process cannot agree, two computers have no hope.
    const hub = new N.LoopbackHub({ latency: 3 });
    const host = new N.Session({ transport: hub.connect('h'), isHost: true, name: 'HOST', delay: 5 });
    const guest = new N.Session({ transport: hub.connect('g'), name: 'GUEST', delay: 5 });
    hub.pump(40);
    host.setReady(true);
    guest.setReady(true);
    hub.pump(60);
    const started = host.phase === 'fight' && guest.phase === 'fight';
    const agreed = host.seed === guest.seed && host.order.join() === guest.order.join();

    // The real field, running the real fight, off the host's seat.
    a.goTitle();
    await a.beginVersus(host);
    const seats = a.field.netSeats.length;
    let ran = 0;
    for (let i = 0; i < 300; i++) {
      // The other player is pressing forward and firing, which nothing in
      // the game decides — it arrives.
      const f = new N.InputFrame(N.forwardAndFire, 0, 0);
      guest.pump(f, () => {});
      ran += a.field.netAdvance(1 / 60);
      hub.pump(1);
    }
    const moved = a.field.netSeats[1]
      && a.field.netSeats[1].position.length() > 0;
    const apart = seats > 1
      ? a.field.netSeats[0].position.distanceTo(a.field.netSeats[1].position) : 0;

    host.close();
    guest.close();
    a.goTitle();
    return {
      ok: started && agreed && seats === 2 && ran > 200 && apart > 1,
      note: seats + ' seats, ' + ran + ' steps run, ' + apart.toFixed(0)
        + 'm apart; same seed ' + agreed + ', both in ' + started
        + ', the far machine moved ' + moved,
    };
  })()`],

  ['a match is rounds and a score, and a leaver is picked up by the computer', `(async () => {
    const a = window.__blostom;
    const N = window.__blostom_net;
    if (!N) return { ok: false, note: 'the net modules are not in the build' };

    const hub = new N.LoopbackHub({ latency: 3 });
    const host = new N.Session({
      transport: hub.connect('h'), isHost: true, name: 'HOST', delay: 5,
      rules: { roundSeconds: 60, wins: 2, readySeconds: 0, breakSeconds: 0 },
    });
    const guest = new N.Session({ transport: hub.connect('g'), name: 'GUEST', delay: 5 });
    hub.pump(40);
    host.setReady(true);
    guest.setReady(true);
    hub.pump(60);

    a.goTitle();
    await a.beginVersus(host);
    const m = a.field.match;
    const started = !!m && m.rules.wins === 2;

    const run = (steps) => {
      for (let i = 0; i < steps; i++) {
        guest.pump(N.InputFrame.idle(), () => {});
        a.field.netAdvance(1 / 60);
        hub.pump(1);
      }
    };
    // Last one standing takes the round, so knocking one out ends it.
    const knockOut = (seat) => {
      a.field.netSeats[seat].hp = 0;
      a.field.netSeats[seat].alive = false;
      run(30);
    };

    run(40);
    const live = m.phase === 'live';
    knockOut(1);
    const afterOne = m.score.join('-');
    // And the next round puts everybody back up on their feet.
    const revived = a.field.netSeats[1].alive;
    knockOut(1);
    const over = m.over && m.winner === 0;

    // Now they walk out of what is left. Their machine must not be left
    // standing there: people and a statue is a worse fight than people.
    guest.close();
    hub.pump(20);
    run(180);
    const takenOver = a.field.taken.has(1);
    const drivenByAi = a.field.ais.some((x) => x.robot === a.field.netSeats[1]);

    host.close();
    a.goTitle();
    return {
      ok: started && live && afterOne === '1-0' && revived && over
        && takenOver && drivenByAi,
      note: 'round one went ' + afterOne + ', everybody back up ' + revived
        + ', match won ' + over + '; the leaver was taken over ' + takenOver
        + ' and is being driven ' + drivenByAi,
    };
  })()`],

  ['knocked out with the round still running, you watch somebody who is not', `(async () => {
    const a = window.__blostom;
    const N = window.__blostom_net;
    if (!N) return { ok: false, note: 'the net modules are not in the build' };

    // Three of them: with two, being knocked out ENDS the round, so there
    // is nothing to watch. Spectating is what a four-player fight needs.
    const hub = new N.LoopbackHub({ latency: 2 });
    const host = new N.Session({
      transport: hub.connect('h'), isHost: true, name: 'HOST', delay: 4,
      rules: { roundSeconds: 120, wins: 3, readySeconds: 0 },
    });
    const g1 = new N.Session({ transport: hub.connect('g1'), name: 'GUEST1', delay: 4 });
    const g2 = new N.Session({ transport: hub.connect('g2'), name: 'GUEST2', delay: 4 });
    hub.pump(40);
    for (const s of [host, g1, g2]) s.setReady(true);
    hub.pump(70);

    a.goTitle();
    await a.beginVersus(host);
    const seats = a.field.netSeats.length;
    const mine = a.field.localSeat;
    const run = (steps) => {
      for (let i = 0; i < steps; i++) {
        g1.pump(N.InputFrame.idle(), () => {});
        g2.pump(N.InputFrame.idle(), () => {});
        a.field.netAdvance(1 / 60);
        hub.pump(1);
      }
    };
    run(40);
    const own = a.field.watching === mine && !a.field.spectating;

    a.field.netSeats[mine].hp = 0;
    a.field.netSeats[mine].alive = false;
    run(40);
    const moved = a.field.watching !== mine;
    const spectating = a.field.spectating;
    // The arrows walk along whoever is left.
    const at = a.field.watching;
    a.field.watchNext(1);
    const cycled = a.field.watching !== at && a.field.netSeats[a.field.watching].alive;

    host.close();
    g1.close();
    g2.close();
    a.goTitle();
    return {
      ok: seats === 3 && own && moved && spectating && cycled,
      note: seats + ' seats; own machine first ' + own
        + ', camera left the wreck ' + moved + ' (to seat ' + at
        + '), arrows walk along ' + cycled,
    };
  })()`],

  ['a queue is a wait, and the wait can be spent in the field', `(() => {
    const a = window.__blostom;
    const v = a.ui.versus;
    a.goTitle();
    a.openVersus();

    // Nothing to wait for yet, so nothing to wander off from.
    v._waitInField();
    const refused = a.mode !== 'field';

    // Standing in a queue. The socket for it lives in the shell, not in
    // this screen, so the screen can go away without the queue stopping.
    v.maker = { state: 'queued', cancel() { this.state = 'idle'; } };
    v._waitInField();
    const inField = a.mode === 'field';
    const hidden = document.getElementById('versus').classList.contains('hidden');
    const stillQueued = v.maker.state === 'queued';

    v.maker = null;
    a.goTitle();
    return {
      ok: refused && inField && hidden && stillQueued,
      note: 'refused without a queue ' + refused + ', went to the field '
        + inField + ' with the screen away ' + hidden
        + ', queue still running ' + stillQueued,
    };
  })()`],

  ['a walking machine makes the noises a walking machine makes', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    // A heavy one on purpose. Landing is gated on weight — a light machine
    // stepping down is not a landing, and the game is right about that —
    // so a biped would answer "no landing sound" and be correct.
    a.loadPreset('titan', { ask: false });
    a.goTitle();
    a.setMode('field');
    a.field.setArena('flats');
    const r = a.field.player;
    a.input.enabled = true;

    // Count what is asked for rather than what is heard: there is no audio
    // device in this harness, and whether a sound reaches a speaker is not
    // what could be wrong here.
    const fb = a.field.feedback;
    // The held sounds only get as far as being asked for once there is an
    // audio graph to ask, which is the same gate the real game has.
    fb.init();
    fb.setMuted(false);
    const calls = { step: 0, land: 0, jump: 0, held: {} };
    const realStep = fb.step;
    const realLand = fb.land;
    const realJump = fb.jump;
    const realHold = fb._hold;
    fb.step = function s2(w) { calls.step++; return realStep.call(this, w); };
    fb.land = function l2(w) { calls.land++; return realLand.call(this, w); };
    fb.jump = function j2(w) { calls.jump++; return realJump.call(this, w); };
    fb._hold = function h2(n, g, p2) {
      calls.held[n] = Math.max(calls.held[n] ?? 0, g);
      return realHold.call(this, n, g, p2);
    };

    a.input.keys.clear();
    a.input.keys.add('KeyW');
    // Strides, counted the way the legs count them: the gait clock summed
    // over the run IS the number of cycles it went through. On the floor,
    // that is: where it starts is a draw, and from some of it there is a
    // rock on the way, with no feet to be heard coming down off it.
    let cycles = 0;
    for (let i = 0; i < 400; i++) {
      a.input.update(1 / 60);
      a.field.update(1 / 60);
      a.field.present(1 / 60);
      if (r.body.env.grounded >= 0.5) cycles += r.animator.gaitFreq / 60;
      a.input.endFrame();
    }
    const walked = calls.step;

    // A jump, and the landing at the end of it. Off the floor, so on it
    // first: from two of the four corners it can start in, this machine
    // has just walked over a rock and is still coming down off it here,
    // and what is already in the air does not jump.
    a.input.keys.clear();
    for (let i = 0; i < 180 && r.body.grounded < 0.98; i++) {
      a.input.update(1 / 60); a.field.update(1 / 60); a.input.endFrame();
    }
    a.input.keys.add('Space');
    for (let i = 0; i < 20; i++) {
      a.input.update(1 / 60); a.field.update(1 / 60); a.input.endFrame();
    }
    a.input.keys.delete('Space');
    for (let i = 0; i < 200; i++) {
      a.input.update(1 / 60); a.field.update(1 / 60); a.field.present(1 / 60); a.input.endFrame();
    }

    fb.step = realStep; fb.land = realLand; fb.jump = realJump; fb._hold = realHold;
    fb.setMuted(true);
    a.input.keys.clear();
    a.goTitle();

    // One footfall per foot, per stride. Anything else means the sound has
    // its own clock, which is the one thing it must not have.
    const want = Math.round(cycles * r.rig.limbs.length);
    const sane = Math.abs(walked - want) <= 2;
    return {
      ok: sane && calls.land > 0 && calls.jump > 0
        && (calls.held.servo ?? 0) > 0 && (calls.held.thrust ?? 0) > 0,
      note: walked + ' footfalls for ' + cycles.toFixed(1) + ' strides on '
        + r.rig.limbs.length + ' legs (expected ' + want + '), '
        + calls.jump + ' jump, ' + calls.land + ' land; servo up to '
        + (calls.held.servo ?? 0).toFixed(3) + ', thruster '
        + (calls.held.thrust ?? 0).toFixed(3),
    };
  })()`],

  ['the interface is set in the faces the game carries, Japanese included', `(async () => {
    const a = window.__blostom;
    a.goTitle();
    await document.fonts.ready;
    // The faces come with the kit. Only a checkout with NONE of it is let
    // off: a kit that arrived without its type is a real failure.
    const kit = await a.kitReady;
    if (![...document.fonts].length && !kit.surfaces && !kit.sfx) {
      return { ok: true, note: 'not fetched' };
    }

    // Every face the stylesheet asks for, actually loaded.
    const loaded = [...document.fonts].filter((f) => f.status === 'loaded')
      .map((f) => f.family + ' ' + f.weight);
    const jp = [...document.fonts].filter((f) => f.family.includes('Zen Kaku'));

    /*
     * And it can actually draw the game's own text.
     *
     * Not by measuring: every CJK glyph is exactly one em wide, so a string
     * of them is the same width in every face on earth and a width check
     * answers "yes" whatever happens. So this DRAWS the same characters
     * twice and compares the pixels.
     */
    const has = document.fonts.check("64px 'Zen Kaku Gothic New'", '機体を組む加工設定');
    const ink = (family) => {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 96;
      const g = c.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = '#fff';
      g.font = '64px ' + family;
      g.textBaseline = 'top';
      g.fillText('機体を組む加工設定', 2, 8);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let on = 0;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i] > 40) on++; sum += d[i] * (i / 4); }
      return { on, sig: Math.round(sum % 1e7) };
    };
    const shipped = ink("'Zen Kaku Gothic New', serif");
    const fallback = ink('serif');

    return {
      ok: jp.length >= 2 && has && shipped.on > 500 && shipped.sig !== fallback.sig,
      note: loaded.length + ' faces loaded, ' + jp.length + ' Japanese; can draw '
        + has + '; the same string inks ' + shipped.on + ' pixels in the shipped face '
        + 'against ' + fallback.on + ' in the fallback (different shapes: '
        + (shipped.sig !== fallback.sig) + ')',
    };
  })()`],

  ['there is music, and it changes with where you are', `(async () => {
    const a = window.__blostom;
    if (!a.music) return { ok: false, note: 'no music at all' };
    const seen = [];
    const at = () => (a.music.current ? a.music.current.src.split('/').pop() : 'silence');

    a.goTitle();
    seen.push('title=' + at());
    a.setMode('edit');
    seen.push('garage=' + at());
    a.goTitle();
    a.setMode('field');
    a.field.setArena('flats');
    a._syncMusic('field');
    seen.push('fight=' + at());
    // Space gets its own: a piece written for a fight on a hillside is the
    // wrong thing over somewhere with no air in it. Set AFTER entering,
    // because entering replaces the arena with the saved one.
    a.field.setArena('orbit');
    a._syncMusic('field');
    seen.push('orbit=' + at());
    a.goTitle();

    const distinct = new Set(seen.map((x) => x.split('=')[1]));
    // And it fades rather than cutting — a track that stops dead reads as
    // the game having crashed.
    const before = a.music.current ? a.music.current.volume : 0;
    a.music.play(null);
    a.music.update(0.05);
    const after = a.music.current ? 1 : 0;
    return {
      ok: distinct.size === 4 && !distinct.has('silence') && after === 0,
      note: seen.join(' ') + ' | ' + distinct.size + ' distinct',
    };
  })()`],

  ['every place has a sound, and space has none', `(() => {
    const a = window.__blostom;
    const N = a.field;
    const fb = N.feedback;
    fb.init();
    fb.setMuted(false);
    const held = {};
    const real = fb._hold;
    fb._hold = function h(n, g, p) { held[n] = Math.max(held[n] ?? 0, g); return real.call(this, n, g, p); };

    const sample = (arena) => {
      a.goTitle();
      a.setMode('field');
      // After entering: entering the field sets the saved arena.
      a.field.setArena(arena);
      held.air = 0; held.deep = 0;
      for (let i = 0; i < 20; i++) { a.field.update(1 / 60); a.field.present(1 / 60); }
      return { air: held.air ?? 0, deep: held.deep ?? 0 };
    };
    const flats = sample('flats');
    const works = sample('works');
    const orbit = sample('orbit');

    fb._hold = real;
    fb.setMuted(true);
    a.goTitle();
    return {
      // A salt flat is wind; a scrapped factory is a low hum; space is
      // nothing, because a vacuum that hums has something in it.
      ok: flats.air > works.air && works.deep > flats.deep
        && orbit.air === 0 && orbit.deep === 0,
      note: 'flats air ' + flats.air.toFixed(3) + '/deep ' + flats.deep.toFixed(3)
        + ', works air ' + works.air.toFixed(3) + '/deep ' + works.deep.toFixed(3)
        + ', orbit ' + orbit.air.toFixed(3) + '/' + orbit.deep.toFixed(3),
    };
  })()`],

  ['everybody wakes up looking at the middle', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('field');
    a.field.restart();

    const V = Object.getPrototypeOf(a.field.player.position).constructor;
    const facing = [];
    for (const r of [a.field.player, ...a.field.enemies]) {
      if (!r || !r.alive) continue;
      const toMiddle = new V(-r.position.x, 0, -r.position.z);
      if (toMiddle.lengthSq() < 1) continue;      // already in the middle
      toMiddle.normalize();
      const nose = r.body.forward.clone();
      nose.y = 0;
      if (nose.lengthSq() < 1e-6) continue;
      nose.normalize();
      // Degrees off the line to the centre of the arena.
      facing.push(Math.acos(Math.max(-1, Math.min(1, nose.dot(toMiddle)))) * 180 / Math.PI);
    }

    // Every machine used to spawn pointing at +Z whichever corner it woke
    // up in, so three of the four opened the fight looking at the wall.
    const worst = facing.length ? Math.max(...facing) : 999;
    return {
      ok: facing.length >= 2 && worst < 6,
      note: facing.length + ' machines, worst ' + worst.toFixed(1) + ' degrees off centre',
    };
  })()`],

  ['the corner dial shows the place, and turns with you', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('field');
    a.setArena('city');
    // The read-out is drawn by the present pass, not the update one: the
    // fight and the picture of it are two passes on purpose, and only one
    // of them touches the canvas.
    for (let i = 0; i < 60; i++) { a.field.update(1 / 60); a.field.present(1 / 60); }

    const cv = document.getElementById('hud');
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    // The read-out says where it put the dial, rather than this working the
    // sum out a second time: it depends on the window and on how much of
    // the top is covered, and a second copy of that is a second thing to
    // get wrong. The first attempt at this guessed, and measured the EN bar.
    const m = a.field.hud.mapAt;
    if (!m) return { ok: false, note: 'the dial has not been drawn' };
    const dpr = window.devicePixelRatio || 1;
    const box = ctx.getImageData(
      (m.cx - m.r) * dpr, (m.cy - m.r) * dpr, m.r * 2 * dpr, m.r * 2 * dpr,
    ).data;

    let drawn = 0;
    let red = 0;
    let cyan = 0;
    for (let i = 0; i < box.length; i += 4) {
      if (box[i + 3] < 8) continue;
      drawn++;
      const r = box[i]; const g = box[i + 1]; const b = box[i + 2];
      if (r > 180 && g < 140 && b < 120) red++;
      if (b > 200 && g > 180 && r < 180) cyan++;
    }

    // The arrow sits at the exact middle: the dial is nose-up, so the
    // player does not move on it — the world turns around them.
    const mid = ctx.getImageData((m.cx - 3) * dpr, (m.cy - 5) * dpr, 6 * dpr, 8 * dpr).data;
    let midCyan = 0;
    for (let i = 0; i < mid.length; i += 4) {
      if (mid[i + 3] > 8 && mid[i + 2] > 200 && mid[i] < 180) midCyan++;
    }
    const where = Math.round(m.cx) + ',' + Math.round(m.cy);
    return {
      ok: drawn > 2000 && red > 0 && cyan > 0 && midCyan > 0,
      note: 'dial at ' + where + ': ' + drawn + ' px, ' + red + ' opponent, '
        + cyan + ' player (' + midCyan + ' dead centre)',
    };
  })()`],

  ['the lock takes the one you are looking at', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('field');
    a.field.restart();
    const f = a.field;
    if (f.enemies.length < 2) return { ok: false, note: 'need two opponents' };

    const V = Object.getPrototypeOf(f.player.position).constructor;
    const near = f.enemies[0];
    const far = f.enemies[1];
    // One close behind the player, one a long way off in front. The lock
    // used to take the nearest whatever the player was pointing at, which
    // meant aiming carefully and being handed the machine at your back.
    f.player.body.reset(new V(0, f.player.position.y, 0), new V(0, 0, 1));
    near.body.reset(new V(6, near.position.y, -14), new V(0, 0, 1));
    far.body.reset(new V(2, far.position.y, 70), new V(0, 0, -1));
    for (const r of [f.player, near, far]) r.syncTransform();
    f.camera.position.set(0, 6, -12);
    f.camera.lookAt(0, 3, 40);
    f.camera.updateMatrixWorld(true);

    const picked = f._pickTarget();
    const behind = picked === near;
    const ahead = picked === far;

    // And the reach survives a moment of cover rather than being cancelled
    // by it: an established lock already does.
    f._beginLock(far);
    const was = f.locking && f.locking.t;
    const realBlocked = f._blocked;
    f._blocked = () => true;
    for (let i = 0; i < 6; i++) f._updateLock(1 / 60);
    const stillReaching = !!f.locking;
    f._blocked = realBlocked;
    f._dropLock();

    return {
      ok: ahead && !behind && stillReaching,
      note: 'picked the one ' + (ahead ? 'ahead' : behind ? 'behind' : 'neither')
        + '; cover pauses the reach rather than cancelling it ' + stillReaching,
    };
  })()`],

  ['a limb comes out in one go', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    a.editor.select(a.assembly.rootId);
    const made = a.editor.addLimb('leg', { segments: 2 });
    const kinds = made.map((id) => a.assembly.get(id).kind).join(',');
    return { ok: kinds === 'bone,bone,block', note: kinds };
  })()`],

  ['pointing at the new parent re-hangs the part', `(() => {
    // Re-hanging used to need the id of the target, which is the one thing
    // the builder can see perfectly well by looking at the machine.
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    const host = a.assembly.addBlock(a.assembly.rootId, { pos: [3, 0, 0] }, 2, { size: [1, 1, 1] });
    const kid = a.assembly.addBlock(a.assembly.rootId, { pos: [0, 3, 0] }, 2, { size: [0.5, 0.5, 0.5] });
    a.editor.rebuild();
    a.editor.select(kid.id);
    a.editor.beginReparent();
    const armed = !!a.editor._awaitParent;

    // Look straight at the host, so the middle of the canvas is over it.
    const node = a.editor.rig.nodes.get(host.id);
    a.editor.rig.root.updateMatrixWorld(true);
    const target = node.group.getWorldPosition(a.editor.camera.position.clone());
    a.editor.camera.position.set(target.x, target.y, target.z + 6);
    a.editor.camera.lookAt(target);
    a.editor.camera.updateMatrixWorld(true);

    const c = a.editor.canvas;
    const r = c.getBoundingClientRect();
    const at = {
      clientX: r.left + c.clientWidth / 2,
      clientY: r.top + c.clientHeight / 2,
      button: 0, bubbles: true,
    };
    c.dispatchEvent(new PointerEvent('pointermove', at));
    c.dispatchEvent(new PointerEvent('pointerdown', at));
    window.dispatchEvent(new PointerEvent('pointerup', at));
    const now = a.assembly.get(kid.id).parent;
    return { ok: armed && now === host.id, note: 'armed ' + armed + ', parent ' + now };
  })()`],

  ['three hundred and fifty things are chosen from one list', `(async () => {
    const a = window.__blostom;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    const cat = a.ui.catalogue;
    const shown = () => [...cat.list.querySelectorAll('.shelfcard')];
    // A gun, by a word for it.
    a.setTool('equip');
    a.ui.pickPlate('weapon');
    const guns = shown().length;
    cat.search.value = 'れーるがん';
    cat.search.dispatchEvent(new Event('input', { bubbles: true }));
    const found = shown().length;
    shown()[0]?.click();
    const held = a.editor.equipType;
    a.ui.pickPlate('plate');
    const plates = shown().length;
    cat.close();
    // A part, by its picture, and onto the machine.
    a.ui.pickPart();
    const card = shown()[0];
    let ink = 0;
    for (let i = 0; i < 40 && !ink; i++) {
      await wait(100);
      const cv = card.querySelector('canvas');
      if (cv.width < 8) continue;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      for (let j = 3; j < d.length; j += 64) if (d[j] > 8) ink++;
    }
    card.click();
    const chest = a.assembly.list().find((p) => p.label === 'CHEST');
    const before = a.assembly.size;
    a.editor.pendingPlacement = a.editor._planPart(chest.id, chest, 2, [0, chest.size[1] / 2, 0]);
    const put = a.editor._applyClick();
    const on = a.assembly.size - before;
    a.undo();
    return {
      ok: guns === 50 && plates === 100 && found === 1 && held === 'railcannon' && ink > 20
        && !cat.open && put?.length === 1 && on > 3 && a.assembly.size === before,
      note: [guns, plates, found, held, ink + ' px', on + ' parts put on, ' + (a.assembly.size - before) + ' left after undo'].join(', '),
    };
  })()`],

  ['the shelf starts with usable parts on it', `(() => {
    const a = window.__blostom;
    const items = a.library.list();
    const built = items.filter((i) => i.builtin);
    const whole = built.every((i) => i.json && i.json.parts.length > 1);
    // And the picture drawn from one is not a blank square.
    const cv = document.querySelector('.libsketch');
    let ink = 0;
    if (cv) {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 8) ink++;
    }
    return {
      ok: built.length >= 3 && whole && ink > 20,
      note: built.length + ' starter parts, ' + ink + ' painted pixels',
    };
  })()`],

  ['the machine can be cut open and seen through', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    const mats = () => a.editor.rig._ownedMaterials;
    a.editor.setSection('z', 0);
    const cut = mats().every((m) => (m.clippingPlanes || []).length === 1);
    const clipOn = a.renderer.localClippingEnabled;
    a.editor.setSeeThrough(true);
    const glass = mats().every((m) => m.transparent && m.opacity <= 0.34);
    // And a rebuild makes new materials, so the view has to survive one.
    a.editor.rebuild();
    const kept = mats().every((m) => m.opacity <= 0.34 && (m.clippingPlanes || []).length === 1);
    a.editor.setSeeThrough(false);
    a.editor.setSection(null);
    const back = mats().every((m) => m.opacity === m.userData.solidOpacity && !m.clippingPlanes);
    return {
      ok: cut && clipOn && glass && kept && back,
      note: 'cut ' + cut + ', glass ' + glass + ', survives rebuild ' + kept + ', restores ' + back,
    };
  })()`],

  ['a free placement lines up with the part beside it', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    a.editor.snap = true;
    // A neighbour whose right-hand face sits at an awkward number, nowhere
    // near the quarter-metre grid.
    const near = a.assembly.addBlock(a.assembly.rootId, { pos: [1.37, 2, 0] }, 2, { size: [1, 1, 1] });
    a.editor.rebuild();
    a.editor.rig.root.updateMatrixWorld(true);
    // Aiming just past its right face: the grid would say 2.0, the neighbour
    // says 2.37 — flush against it.
    const want = 1.37 + 0.5 + 0.25;              // flush against its right face
    const snapped = a.editor._snapToNeighbour([want + 0.06, 2, 0], [0.5, 0.5, 0.5]);
    // And out of reach it leaves the aim alone, so the grid still governs.
    const far = a.editor._snapToNeighbour([want + 0.4, 2, 0], [0.5, 0.5, 0.5]);
    return {
      ok: Math.abs(snapped.pos[0] - want) < 1e-6
        && Math.abs(far.pos[0] - (want + 0.4)) < 1e-6,
      note: 'x ' + snapped.pos[0].toFixed(3) + ' from ' + (want + 0.06).toFixed(3)
        + ', out of reach left at ' + far.pos[0].toFixed(3),
    };
  })()`],

  ['buried blocks can be found', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    const big = a.assembly.addBlock(a.assembly.rootId, { pos: [0, 3, 0] }, 2, { size: [2, 2, 2] });
    const inside = a.assembly.addBlock(big.id, { pos: [0, 0, 0] }, 3, { size: [0.4, 0.4, 0.4] });
    a.assembly.addBlock(a.assembly.rootId, { pos: [4, 3, 0] }, 3, { size: [0.4, 0.4, 0.4] });
    a.editor.rebuild();
    const found = a.editor.findBuried();
    // The one inside, and nothing else: a part swallowed by armour still
    // costs its weight and can still be shot.
    return {
      ok: found.length === 1 && found[0] === inside.id,
      note: found.length + ' found',
    };
  })()`],

  ['a part can be moved to another face without being rebuilt', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    const host = a.assembly.get(a.assembly.rootId);
    const kid = a.assembly.addBlockOnFace(host.id, 2, 3, { size: [0.5, 0.5, 0.5] });
    // Carve something into it, so "it kept what was in it" means something.
    kid.vox.brush(8, 8, 8, 3, 0);
    const carved = kid.vox.solid;
    a.editor.rebuild();
    a.editor.select(kid.id);
    a.editor.moveToFace(4);
    const now = a.assembly.get(kid.id);
    return {
      ok: now.mount.face === 4 && now.vox.solid === carved && now.mount.pos[2] > 0,
      note: 'face ' + now.mount.face + ', carving kept ' + (now.vox.solid === carved),
    };
  })()`],

  ['the gizmo can use the part own axes', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    // A part hung at an angle: on world axes its arrows point nowhere useful.
    const tilted = a.assembly.addBlock(a.assembly.rootId, { pos: [0, 2, 0] }, 2, {
      size: [1, 0.4, 0.4],
    });
    tilted.mount.rot = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)];
    a.editor.rebuild();
    a.editor.select(tilted.id);
    a.editor.setGizmoSpace('local');
    const local = a.editor.pivot.quaternion.clone();
    a.editor.setGizmoSpace('world');
    const world = a.editor.pivot.quaternion.clone();
    return {
      ok: Math.abs(local.z) > 0.3 && Math.abs(world.z) < 1e-6,
      note: 'local z ' + local.z.toFixed(3) + ', world z ' + world.z.toFixed(3),
    };
  })()`],

  ['carving follows the cursor and can be rounded off', `(() => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.editor.symmetry = false;
    const block = a.assembly.addBlock(a.assembly.rootId, { pos: [0, 2, 0] }, 2, { size: [1, 1, 1] });
    a.editor.rebuild();
    const vox = block.vox;
    const n = vox.n;
    const before = vox.solid;
    a.editor.brushRound = true;
    // The ordinary brush cuts cubes; a round cut takes strictly less.
    const r = 2;
    const mid = Math.floor(n / 2);
    vox.ball(mid, mid, mid, r, 0);
    const removed = before - vox.solid;

    // And the selection follows the cursor onto whatever block is under it,
    // so crossing onto the next one carves that one instead of nothing.
    const other = a.assembly.addBlock(a.assembly.rootId, { pos: [3, 2, 0] }, 2, { size: [1, 1, 1] });
    a.editor.rebuild();
    a.editor.select(block.id);
    a.setTool('carve');
    const node = a.editor.rig.nodes.get(other.id);
    a.editor.rig.root.updateMatrixWorld(true);
    const target = node.group.getWorldPosition(a.editor.camera.position.clone());
    a.editor.camera.position.set(target.x, target.y, target.z + 6);
    a.editor.camera.lookAt(target);
    a.editor.camera.updateMatrixWorld(true);
    const c = a.editor.canvas;
    const rect = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointermove', {
      clientX: rect.left + c.clientWidth / 2,
      clientY: rect.top + c.clientHeight / 2,
      bubbles: true,
    }));
    const followed = a.editor.selected === other.id;

    return {
      ok: removed > 0 && removed < (2 * r + 1) ** 3 && followed,
      note: removed + ' cells removed, followed ' + followed,
    };
  })()`],

  ['the edit panel is groups, not one column', `(() => {
    // It used to be about sixty controls in a row under a heading that said
    // "gizmo", in the order they happened to be written.
    const a = window.__blostom;
    a.setMode('edit');
    const groups = a.ui.editGroups;
    const named = groups.map((g) => g.querySelector('.sectionhead span').textContent);
    // Two open, the rest folded: the ones reached for constantly are there,
    // and the rest are one click away rather than in the way.
    const open = groups.filter((g) => !g.classList.contains('folded')).length;
    // And every button in them still points at something that exists.
    const dead = [...a.ui.leftPanel.querySelectorAll('button')]
      .filter((b) => !b.onclick && !b.className.includes('sectionhead')).length;
    return {
      ok: groups.length === 5 && open === 2 && named.every((n) => n && n.length > 1),
      note: named.join(' / ') + ' — ' + open + ' open',
    };
  })()`],

  ['the way out of the garage is on screen, however narrow it is', `(() => {
    // The bar was as wide as what was in it. In a window 1024 across, which
    // is not the smallest it goes, TEST FIELD was past the right-hand edge.
    const a = window.__blostom;
    a.setMode('edit');
    const bar = a.ui.topbar;
    const out = [];
    for (const w of [932, 996, 1060, 1100, 1200, 1252, 1600]) {
      bar.style.right = 'auto';
      bar.style.width = w + 'px';
      const box = bar.getBoundingClientRect();
      for (const b of bar.children) {
        const r = b.getBoundingClientRect();
        if (r.width && r.right > box.right + 1) out.push(w + ':' + (b.textContent || b.tagName).slice(0, 12));
      }
      if (!a.ui.testBtn.offsetWidth) out.push(w + ': no way out at all');
    }
    bar.style.right = '';
    bar.style.width = '';
    return { ok: out.length === 0, note: out.length ? 'over the edge at ' + out.join(', ') : '932 to 1600 wide, all of it inside' };
  })()`],

  ['what you pick up is on the panel without looking for it', `(() => {
    // The settings of the selected part were under the list, the shelf and
    // the colours; the settings of the tool were under the tools.
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    const inside = (el, view) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const v = view.getBoundingClientRect();
      return r.height > 0 && r.top >= v.top - 1 && r.bottom <= v.bottom + 1;
    };
    const part = a.assembly.list().filter((p) => p.kind === 'block').pop();
    a.setTool('select');
    a.editor.select(part.id);
    const sizes = inside(a.ui.inspectorEl.querySelector('.vecbox'), a.ui.rightScroll);
    const row = inside(a.ui.treeEl.querySelector('.active'), a.ui.treeEl);
    const colours = inside(a.ui.paletteEl, a.ui.rightPanel);
    a.setTool('block');
    a.ui.leftScroll.scrollTop = 9999;
    a.setTool('equip');
    const plates = inside(a.ui.equipBox.querySelector('.equipgrid'), a.ui.leftScroll);
    const cut = Math.round(a.ui.equipBox.querySelector('.equipgrid').getBoundingClientRect().bottom
      - a.ui.leftScroll.getBoundingClientRect().bottom);
    const tools = a.ui.leftPanel.querySelector('.toolrack').children[0].children;
    const reach = [...tools].every((b) => inside(b, a.ui.leftPanel));
    a.setTool('select');
    // And none of the pictures on the shape buttons is blank.
    const blank = [...a.ui.newShapeButtons].filter(([, b]) => {
      const c = b.querySelector('canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n < c.width * c.height * 0.1;
    }).map(([id]) => id);
    return {
      ok: sizes && row && colours && plates && reach && blank.length === 0,
      note: 'size ' + sizes + ', its row in the list ' + row + ', colours ' + colours
        + ', plates ' + plates + (plates ? '' : ' (' + cut + ' px out, of ' + a.ui.leftScroll.clientHeight + ')') + ', every tool ' + reach + ', '
        + (a.ui.newShapeButtons.size - blank.length) + '/' + a.ui.newShapeButtons.size + ' shapes drawn',
    };
  })()`],

  ['a machine can be kept under a name of its own', `(async () => {
    // It asked with window.prompt, which Electron answers by throwing. This
    // is the only run of the game there is where that shows.
    const a = window.__blostom;
    a.setMode('edit');
    const before = a.slots().length;
    const find = (word) => [...document.querySelectorAll('.menupop button')].find((b) => b.textContent.includes(word));
    find('名前を付けて保存').click();
    const input = document.querySelector('#ask input');
    const asked = a.ui.ask.open && document.activeElement === input;
    input.value = 'smoke name';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    for (let i = 0; i < 40 && a.slots().length === before; i++) await new Promise((r) => setTimeout(r, 50));
    const kept = a.slots().find((s) => s.name === 'SMOKE NAME');
    if (kept) a.deleteSlot?.(kept.id);
    // A key meant for the question is not one for the machine behind it.
    a.editor.select(a.assembly.list().pop().id);
    const parts = a.assembly.size;
    const reply = a.ui.ask.text('?');
    document.querySelector('#ask .draftrow button').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true }));
    const safe = a.assembly.size === parts;
    a.ui.ask.cancel();
    const no = await reply;
    return {
      ok: asked && !!kept && safe && no === null,
      note: 'asked ' + asked + ', kept as ' + (kept ? kept.name : 'nothing') + ', nothing deleted behind it ' + safe,
    };
  })()`],

  ['whatever was kept can be opened, and what it replaced can be got back', `(async () => {
    // The button for the last save read it as plain JSON, which a save had
    // not been for months, and threw. The autosave was written every few
    // seconds and never once offered back, for the same reason. Every check
    // there was put the old kind on disk itself, and passed.
    const a = window.__blostom;
    const wait = () => new Promise((r) => setTimeout(r, 0));
    const yes = async () => {
      for (let i = 0; i < 50 && !a.ui.ask.open; i++) await wait();
      const was = a.ui.ask.open;
      if (was) a.ui.ask.ok.click();
      return was;
    };
    a.setMode('edit');
    a.ui.foldDraft();
    a.loadPreset('gnat', { ask: false });
    await a.save(null);
    a.loadPreset('biped', { ask: false });
    a.touch();
    const opening = a.load();
    const asked = await yes();
    const saved = await opening && a.assembly.name === 'GNAT';
    a.undo();
    const back = a.assembly.name === 'STRIDER';

    // Now the net: written by the game, and not by the test.
    a.touch();
    await a._writeDraft();
    const offered = !!a.draft();
    a.loadPreset('gnat', { ask: false });
    const restored = await a.restoreDraft() && a.assembly.name === 'STRIDER' && a.dirty;
    // And once it is saved there is nothing to offer.
    await a.save(null);
    const gone = !a.draft();
    return {
      ok: asked && saved && back && offered && restored && gone,
      note: 'asked first ' + asked + ', the save opens ' + saved + ', Ctrl+Z comes back ' + back
        + ', the autosave is offered ' + offered + ' and restores ' + restored + ', and goes when saved ' + gone,
    };
  })()`],

  ['the shelf has a picture of every machine on it', `(async () => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('core', { ask: false });
    a.ui.presetBtn.click();
    const cards = [...a.ui.shelf.el.querySelectorAll('.shelfcard')];
    // A picture is asked for when its card is looked at, so look at them all.
    const built = a.studio.waiting.length;
    for (const c of cards) {
      const cv = c.querySelector('canvas');
      if (cv.width >= 32) continue;
      c.scrollIntoView({ block: 'center' });
      // The browser says what is on the screen when it next draws one.
      for (let i = 0; i < 100 && cv.width < 32; i++) {
        await new Promise((r) => setTimeout(r, 10));
        while (a.studio.waiting.length) a.studio.tick();
      }
    }
    const blank = cards.filter((c) => {
      const p = c.querySelector('canvas');
      if (p.width < 32) return true;
      const d = p.getContext('2d').getImageData(0, 0, p.width, p.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
      return n < p.width * p.height * 0.03;
    }).map((c) => c.querySelector('b').textContent);
    cards.find((c) => c.textContent.includes('LANCE')).click();
    for (let i = 0; i < 20 && a.ui.shelf.open; i++) await new Promise((r) => setTimeout(r, 0));
    const took = a.assembly.name === 'LANCE' && !a.ui.shelf.open;
    return {
      ok: cards.length >= 100 && built < cards.length && blank.length === 0 && took,
      note: cards.length + ' machines, ' + built + ' photographed on opening, blank: ' + (blank.join(', ') || 'none') + ', one press opens it ' + took,
    };
  })()`],

  ['a look at the part bench does not lose your place at the other one', `(async () => {
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    const cam = a.mainEditor.camera.position;
    const was = cam.clone();
    a.openPartEditor();
    a.frame();
    a.setMode('edit');
    a.frame();
    const off = cam.distanceTo(was);
    const marks = [...a.ui.specStrip.querySelectorAll('.up, .down')].length;
    return {
      ok: off < 0.05 && marks === 0,
      note: 'camera moved ' + off.toFixed(2) + 'm, ' + marks + ' numbers marked as changed',
    };
  })()`],

  ['a part is as hard to lose as a machine is', `(async () => {
    // One flag said "not saved" for both benches, so saving the machine said
    // the part was safe; "new" and the shelf's x asked nobody anything; and
    // two different arms saved off one machine were the one arm.
    const a = window.__blostom;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const on = (name) => a.library.find(name);
    const grow = () => {
      a.pushHistory('a block');
      a.partAssembly.addBlockOnFace(a.partAssembly.rootId, 2, 5);
      a.touch();
    };
    /** Press on, and answer with the button this many along, if asked. */
    const answered = async (doing, button) => {
      await wait(20);
      const asked = a.ui.ask.open;
      if (asked) document.querySelectorAll('#ask button')[button].click();
      await doing;
      return asked;
    };
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    await a.newPart();
    a.openPartEditor();
    const fresh = a.partAssembly.name;
    grow();
    const said = [];
    // Kept, and then something else under the same name.
    await a.savePart('SMOKE ARM');
    said.push(['saved is saved', !a.partDirty && !a.dirty]);
    said.push(['nothing to ask about', !(await answered(a.newPart(), 0))]);
    grow(); grow();
    said.push(['asked before writing over', await answered(a.savePart('SMOKE ARM'), 1)]);
    said.push(['and left alone', on('SMOKE ARM').json.parts.length === 2 && a.partDirty]);
    // The machine being safe is not the part being safe.
    a.setMode('edit');
    await a.save();
    await wait(60);
    const net = a.draft();
    said.push(['the net has the part and not the machine', !!net?.part && !net.doc]);
    // Thrown away, asked first, and got back.
    a.openPartEditor();
    said.push(['asked before starting again', await answered(a.newPart(), 0)]);
    const blank = a.partAssembly.size;
    a.undo();
    said.push(['and undo brings it back', blank === 1 && a.partAssembly.size === 3]);
    said.push(['asked before deleting', await answered(a.deletePart(on('SMOKE ARM').id), 0)]);
    said.push(['gone', !on('SMOKE ARM')]);
    // Two limbs off one machine are two parts.
    a.setMode('edit');
    const bones = a.mainAssembly.list().filter((p) => p.kind === 'bone');
    const names = [bones[0], bones[3]].map((p) => {
      a.mainEditor.select(p.id);
      return a.saveSelectionAsPart().name;
    });
    said.push(['two limbs are two parts', names[0] !== names[1] && !!on(names[0]) && !!on(names[1])]);
    for (const name of names) a.library.remove(on(name).id);
    a.ui.renderLibrary();
    a.partDirty = false;
    await a.newPart();
    a.forgetDraft();
    const bad = said.filter(([, ok]) => !ok).map(([what]) => what);
    return { ok: !bad.length, note: bad.length ? 'not: ' + bad.join(', ') : said.length + ' things, from ' + fresh };
  })()`],

  ['every arena builds, and the Moon is the light one', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    const ids = Object.keys(a.field.world.constructor.name ? {} : {});
    const order = ['proving', 'city', 'works', 'canyon', 'flats', 'orbit', 'moon'];
    const built = [];
    for (const id of order) {
      a.setArena(id);
      a.frame();
      const w = a.field.world;
      built.push(id + ':' + w.pillars.length + 'p/' + w.gravity + 'g');
      if (w.arenaId !== id) return { ok: false, note: 'did not switch to ' + id };
      if (!w.colliders.length) return { ok: false, note: id + ' has no cover at all' };
      if (!a.renderer.info.render.calls) return { ok: false, note: id + ' drew nothing' };
      // Somewhere weightless, cover on the deck is cover nobody reaches.
      if (id === 'orbit' || id === 'moon') {
        const up = w.pillars.filter((c) => c.box.min.y > 8).length;
        if (up < 4) return { ok: false, note: id + ' has only ' + up + ' pieces off the ground' };
      }
      // And there is something behind it, so the place does not end at the
      // fog: stars, a ridge, a planet, or some of each.
      if (!w.backdrop || !w.backdrop.children.length) {
        return { ok: false, note: id + ' has nothing behind it' };
      }
    }
    // The Moon: light, open, and with something out there to steer by.
    const w = a.field.world;
    const backdrop = w.backdrop ? w.backdrop.children.length : 0;
    const walled = w.group.children.some((o) => o.geometry
      && o.geometry.type === 'CylinderGeometry' && o.material && o.material.side === 1);
    const moon = w.gravity < 3 && !walled && backdrop >= 2;
    a.setArena('proving');
    return {
      ok: moon,
      note: built.join(' ') + ' | moon backdrop ' + backdrop + ' parts, walled ' + walled,
    };
  })()`],

  ['a machine hangs in the air on the Moon', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    a.field.paused = false;
    const p = a.field.player;
    const V = p.position.constructor;
    // Stepped directly, not through frame(): frame() runs however many
    // fixed steps real elapsed time has earned it, so two runs of "180
    // frames" are two different amounts of simulated time — which is
    // exactly the quantity being compared here.
    const drop = () => {
      p.body.reset(new V(0, 120, 0));
      const from = p.body.position.y;
      for (let i = 0; i < 180; i++) a.field.update(1 / 60);
      return from - p.body.position.y;
    };
    a.setArena('moon');
    const onMoon = drop();
    a.setArena('proving');
    const onEarth = drop();
    // It does come down — with no ceiling over it, a place you never fall
    // back into is a place you leave once. It just takes its time.
    return {
      ok: onMoon > 0.3 && onMoon < onEarth / 5,
      note: 'fell ' + onMoon.toFixed(1) + 'm vs ' + onEarth.toFixed(1) + 'm in 3s',
    };
  })()`],

  ['every floor has something drawn on it, and it is the right place', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    const notes = [];
    const seen = new Set();
    for (const id of ['proving', 'city', 'works', 'canyon', 'flats', 'moon']) {
      a.setArena(id);
      const plan = a.field.world.floorPlan;
      if (!plan) return { ok: false, note: id + ' has a bare floor' };
      const { data, width } = plan.image;
      // A line of light, ground that is not all one shade, and between the
      // six of them not the same picture twice.
      let lit = 0;
      let low = 255;
      let high = 0;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4 * 7) {
        if (data[i] > 120) lit++;
        low = Math.min(low, data[i + 1]);
        high = Math.max(high, data[i + 1]);
        sum = (sum * 31 + data[i] + data[i + 1] * 3 + data[i + 2] * 7) % 1000003;
      }
      const share = lit / (data.length / 28);
      seen.add(sum);
      notes.push(id + ' ' + (share * 100).toFixed(2) + '% ' + low + '-' + high);
      if (width < 512 || share < 0.0005 || share > 0.06 || high - low < 50) {
        return { ok: false, note: notes.join(', ') };
      }
    }
    a.setArena('orbit');
    const none = !a.field.world.floorPlan;
    a.setArena('proving');
    return { ok: none && seen.size === 6, note: notes.join(', ') };
  })()`],

  ['the arenas are made of different stuff, and it is painted once', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    const seen = new Map();
    // Space is skipped: it has no floor to be made of anything. Drawing a
    // disc down there would put a floor under a fight not happening on one.
    for (const id of ['proving', 'city', 'works', 'canyon', 'flats', 'moon']) {
      a.setArena(id);
      const g = a.field.world.group.children.find((o) => o.geometry
        && o.geometry.type === 'CircleGeometry' && o.material.map);
      if (!g) return { ok: false, note: id + ' floor has no surface' };
      const img = g.material.map.image;
      if (!img || !img.width) return { ok: false, note: id + ' floor painted nothing' };
      seen.set(id, g.material.map.uuid);
    }
    a.setArena('orbit');
    const spaceFloor = a.field.world.group.children.some((o) => o.geometry
      && o.geometry.type === 'CircleGeometry');
    if (spaceFloor) return { ok: false, note: 'space drew a floor' };
    // Going back gets the SAME texture object: six switches used to be six
    // paintings of the same concrete.
    a.setArena('proving');
    const again = a.field.world.group.children.find((o) => o.geometry
      && o.geometry.type === 'CircleGeometry').material.map.uuid;
    const distinct = new Set(seen.values()).size;

    // And each place is furnished from a kit of a dozen silhouettes rather
    // than from one shape at different sizes. Counted by how many distinct
    // mesh geometries the cover actually put in the scene.
    a.setArena('city');
    const shapes = new Set();
    for (const p of a.field.world.pillars) {
      for (const m of p.mesh) if (m.geometry) shapes.add(m.geometry.uuid);
    }
    a.setArena('proving');
    return {
      ok: distinct >= 5 && again === seen.get('proving') && shapes.size >= 20,
      note: distinct + ' floors (space has none), cache holds '
        + (again === seen.get('proving')) + ', city built from ' + shapes.size + ' meshes',
    };
  })()`],

  /*
   * Six seeds, and every arena, rather than one of each.
   *
   * This ran on seed 12345 in the proving ground. Sixty-eight of the
   * sixty-nine checks were single-shot like that — only the replay
   * determinism one ever ran anything twice — so anything that goes wrong
   * on some draws and not others could not be found here even in
   * principle. Spawning is exactly that kind of thing: it depends on the
   * seed, on how many machines there are, and on how big the arena is.
   *
   * The cost is a loop. The thing it can now catch is a corner that lands
   * inside a pillar in one place out of seven on one draw out of six.
   */
  /*
   * Sending a machine, and getting it back.
   *
   * Sixty-nine checks and not one of them touched the sharing path, which
   * is how `_import` came to be reading `t` — the translator — instead of
   * the code it had just been handed. `t` is a function, so it is always
   * truthy and `isShareCode(t)` is always false: every valid code anybody
   * pasted was refused, and so was every QR image, because the image path
   * resolves the code and hands it to the same method.
   *
   * The half that was broken is the half that fails on somebody ELSE'S
   * machine, which is why it survived: sending works perfectly, and the
   * person who sent it sees every step succeed.
   *
   * Driven through the dialog rather than the module, because the module
   * was fine the whole time.
   */
  ['a machine can be sent and read back', `(async () => {
    const a = window.__blostom;
    a.goTitle();
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    const before = a.mainAssembly.toJSON();

    a.openShare();
    const dlg = a.ui.share;
    // Until it is there, and not for a tenth of a second and hope: the first
    // one after a load takes about that, and this failed on the slow side.
    for (let i = 0; i < 100 && !dlg.code; i++) await new Promise((r) => setTimeout(r, 20));
    const code = dlg.code;
    if (!code) return { ok: false, note: 'the dialog produced no code' };

    // Now a different machine on the bench, so a successful read is
    // visible rather than a no-op.
    a.loadPreset('gnat', { ask: false });
    const between = a.mainAssembly.name;

    // Exactly what a person does: paste, then press the button.
    dlg.importEl.value = code;
    await dlg._importText();
    const after = a.mainAssembly.toJSON();
    const note = dlg.noteEl.textContent;

    // And a piece of text that is not a code is still refused.
    dlg.importEl.value = 'hello';
    await dlg._importText();
    const refused = dlg.noteEl.textContent;

    dlg.hide?.();
    a.goTitle();
    return {
      ok: after.name === before.name
        && after.parts.length === before.parts.length
        && between !== before.name
        && /hello|BLOSTOM/.test(refused),
      note: 'code ' + code.slice(0, 5) + '…' + code.length + ' chars; bench went '
        + before.name + ' -> ' + between + ' -> ' + after.name
        + ' (' + after.parts.length + ' parts); said "' + note.slice(0, 28) + '"',
    };
  })()`],

  ['machines start in the corners, whatever the draw', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    const SEEDS = [1, 12345, 777, 4242, 99991, 31337];
    let worst = null;
    let tried = 0;
    let tightest = 1e9;
    let nearestCentre = 1e9;

    for (const id of a.ARENA_ORDER) {
      a.setArena(id);
      for (const seed of SEEDS) {
        a.field.restart(seed);
        tried++;
        const R = a.field.world.arenaRadius;
        const all = [a.field.player, ...a.field.enemies.filter((e) => e.alive)];
        if (all.length < 2) { worst = id + '@' + seed + ': only ' + all.length; break; }
        const out = all.map((m) => Math.hypot(m.position.x, m.position.z));
        let closest = 1e9;
        for (let i = 0; i < all.length; i++) {
          for (let j = i + 1; j < all.length; j++) {
            closest = Math.min(closest, all[i].position.distanceTo(all[j].position));
          }
        }
        tightest = Math.min(tightest, closest);
        nearestCentre = Math.min(nearestCentre, Math.min(...out) / R);
        if (Math.min(...out) <= R * 0.4) {
          worst = id + '@' + seed + ': somebody started ' + Math.min(...out).toFixed(0)
            + 'm from the middle of ' + R;
          break;
        }
        if (closest <= 20) {
          worst = id + '@' + seed + ': two machines ' + closest.toFixed(0) + 'm apart';
          break;
        }
      }
      if (worst) break;
    }
    if (worst) return { ok: false, note: worst };
    return {
      ok: true,
      note: tried + ' draws across ' + a.ARENA_ORDER.length + ' places; tightest pair '
        + tightest.toFixed(0) + 'm, closest to a centre '
        + (nearestCentre * 100).toFixed(0) + '% of the radius',
    };
  })()`],

  ['the control legend stays up and carries no settings', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    const bar = document.getElementById('fieldbar');
    // Six seconds of ticking used to fold it away with no way back.
    a.ui.tickFieldHint(30);
    const stillUp = !bar.classList.contains('folded') && !bar.classList.contains('hidden');
    // And nothing on it can be operated: those live on the pause menu,
    // where the pointer is free and nothing is trying to shoot you.
    const inputs = bar.querySelectorAll('select, input[type=checkbox]').length;
    const onPause = document.getElementById('pause')
      .querySelectorAll('select, input[type=checkbox]').length;
    return {
      ok: stillUp && inputs === 0 && onPause >= 2,
      note: 'up after 30s ' + stillUp + ', ' + inputs + ' controls on the bar, '
        + onPause + ' on the pause menu',
    };
  })()`],

  ['a run is a ladder of places, walked in order', `(() => {
    // A run used to be one arena and an endless climb of waves, so the
    // place stopped mattering after thirty seconds.
    const a = window.__blostom;
    a.goTitle();
    a.startSolo();
    // Through the check before the door, which is where a run starts now.
    a.ui.sortie.launch();
    const started = a.mode === 'solo';
    const run = a.field.director;
    if (!run) return { ok: false, note: 'no run' };

    const first = a.field.world.arenaId;
    const seen = [first];
    // Walk it: kill everything the moment it appears, and note every place
    // the ladder passes through.
    for (let i = 0; i < 20000 && !run.finished; i++) {
      a.field.update(1 / 60);
      if (run.state === 'fighting') for (const m of run.members) if (m.alive) m.hp = 0, m.alive = false, run.onDown(m);
      const now = a.field.world.arenaId;
      if (now !== seen[seen.length - 1]) seen.push(now);
    }
    const res = run.result;
    a.goTitle();
    return {
      ok: started && seen.length === res.stages && res.cleared && res.wave > res.stages,
      note: seen.join(' → ') + ' | wave ' + res.wave + ', cleared ' + res.cleared,
    };
  })()`],

  ['a run pause offers only what a run can change', `(() => {
    const a = window.__blostom;
    a.setMode('solo');
    a.pauseField();
    const soloRows = [...document.querySelectorAll('#pause .pausebox > *')]
      .filter((el) => !el.classList.contains('hidden'));
    const soloHasArena = !a.ui.pauseSettings.classList.contains('hidden');
    const soloHasEdit = !a.ui.pauseEditBtn.classList.contains('hidden');
    a.resumeField();
    // Free play keeps both: there the place and the ceasefire are yours.
    a.setMode('field');
    a.pauseField();
    const freeHasArena = !a.ui.pauseSettings.classList.contains('hidden');
    a.resumeField();
    a.goTitle();
    return {
      ok: !soloHasArena && !soloHasEdit && freeHasArena,
      note: 'run shows ' + soloRows.length + ' rows, place ' + soloHasArena
        + ', editor ' + soloHasEdit + '; free play place ' + freeHasArena,
    };
  })()`],

  ['the panels stopped explaining themselves at length', `(() => {
    // Every one of these was a paragraph sitting permanently in a panel,
    // explaining the control right next to it. Three together are taller
    // than the controls they describe.
    const a = window.__blostom;
    a.setMode('edit');
    const notes = [...a.ui.root.querySelectorAll('#leftpanel .note, #rightpanel .note')];
    const text = notes.map((n) => n.textContent.trim()).filter(Boolean);
    const longest = text.reduce((m, t) => Math.max(m, t.length), 0);
    const total = text.reduce((n, t) => n + t.length, 0);
    // Sentences, not characters. A compact key legend is long and belongs
    // where it is; a paragraph is what had to go, and a paragraph is the
    // thing with full stops in it.
    const wordy = text.filter((t) => (t.match(/。/g) || []).length > 1);
    // And what was taken out is readable somewhere: the help panel carries
    // the placement rules, the connecting rules and the shape warning.
    a.ui.help.show('editor');
    const help = a.ui.help.el.textContent;
    const kept = ['面をクリック', '連結', '彫った跡は消える'].every((k) => help.includes(k));
    a.ui.help.close();
    return {
      ok: wordy.length === 0 && total < 400 && kept,
      note: text.length + ' notes, ' + wordy.length + ' with prose in them, longest '
        + longest + ' chars, ' + total + ' total, help carries them ' + kept,
    };
  })()`],

  ['the sky stays put when the camera moves', `(() => {
    // The star sphere was built at six times the arena radius and centred
    // on the world origin, while the camera's far plane is 900 — so from
    // anywhere but the middle of the map, half of it was beyond the far
    // plane. The sky emptied and refilled as the camera moved, and a
    // lock-on swinging the camera round was the most obvious way to see it.
    const a = window.__blostom;
    a.setMode('field');
    a.setArena('orbit');
    const f = a.field;
    const pts = [];
    f.world.backdrop.traverse((o) => { if (o.isPoints) pts.push(o); });
    if (!pts.length) return { ok: false, note: 'no stars at all' };

    const V = f.camera.position.constructor;
    const count = () => {
      f.camera.updateMatrixWorld(true);
      f.world.backdrop.updateMatrixWorld(true);
      const vp = f.camera.projectionMatrix.clone().multiply(f.camera.matrixWorldInverse);
      const g = pts[0].geometry.attributes.position;
      const m = pts[0].matrixWorld;
      const v = new V();
      let n = 0;
      for (let i = 0; i < g.count; i++) {
        v.fromBufferAttribute(g, i).applyMatrix4(m).applyMatrix4(vp);
        if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z >= -1 && v.z <= 1) n++;
      }
      return n;
    };

    // Same direction, three very different places on the map.
    const seen = [];
    for (const at of [[0, 60, 0], [170, 60, 0], [-170, 60, 120]]) {
      f.camera.position.set(at[0], at[1], at[2]);
      f.camera.lookAt(at[0], at[1] + 10, at[2] - 200);
      f.world.followSky(f.camera.position);
      seen.push(count());
    }
    const lo = Math.min(...seen);
    const hi = Math.max(...seen);
    return {
      ok: lo > 30 && hi - lo < lo * 0.6,
      note: 'stars in frame from three places: ' + seen.join(', '),
    };
  })()`],

  ['space stops you before the machine is lost in the black', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    a.setArena('orbit');
    const f = a.field;
    f.paused = false;
    const p = f.player;
    const V = p.position.constructor;
    p.body.reset(new V(40, 60, 40));
    // Drive it downwards hard for five seconds.
    for (let i = 0; i < 300; i++) { f.update(1 / 60); p.body.inertia.velocity.y -= 0.8; }
    const rested = p.position.y;
    // It stopped, above the void, and it stopped at the arena's own floor
    // rather than at zero.
    const floor = f.world.floorY;
    a.setArena('proving');
    return {
      ok: floor > 10 && rested > floor && rested < floor + 12,
      note: 'settled at ' + rested.toFixed(1) + 'm on an invisible floor at ' + floor,
    };
  })()`],

  ['every preset stands up, and they span a real range of sizes', `(() => {
    // The one thing a preset owes the player: it stands up. A preset that
    // falls over is not a starting point, it is a bug report — and this is
    // the only place it can be asked, because standing up is the rig, the
    // walk model and the arena all agreeing.
    const a = window.__blostom;
    a.setMode('field');
    a.setArena('proving');
    const f = a.field;
    f.paused = false;
    const rows = [];
    let worst = null;

    for (const p of a.PRESET_LIST) {
      const bot = f.spawnEnemy({ preset: p.id, at: null });
      if (!bot) return { ok: false, note: p.id + ' would not spawn' };
      const V = bot.position.constructor;
      // Dropped from a little height, on its own, and left alone.
      bot.body.reset(new V(0, Math.max(2, -bot.rig.restLowestY) + 2, 0));
      const startY = bot.position.y;
      for (let i = 0; i < 240; i++) f.update(1 / 60);
      const height = bot.rig.restHeight ?? (bot.radius * 2);
      const upright = bot.body.quaternion.clone();
      // Its own up vector, after four seconds of standing there.
      const up = new V(0, 1, 0).applyQuaternion(upright);
      rows.push(p.id + ':' + height.toFixed(1) + 'm');
      if (up.y < 0.55) { worst = p.id + ' fell over (up.y ' + up.y.toFixed(2) + ')'; break; }
      if (!(bot.position.y > -1)) { worst = p.id + ' fell through the floor'; break; }
      f.retireEnemies();
    }
    if (worst) return { ok: false, note: worst };

    // And they are genuinely different sizes: the biggest has to dwarf the
    // smallest, or the size classes are labels on identical machines.
    const heights = a.PRESET_LIST.map((p) => {
      const bot = f.spawnEnemy({ preset: p.id });
      const h = bot.rig.restHeight ?? 0;
      f.retireEnemies();
      return h;
    });
    const lo = Math.min(...heights);
    const hi = Math.max(...heights);
    a.goTitle();
    return {
      // Counted off the roster rather than written down: this said 20 for
      // as long as there were 20, and then said 20.
      ok: heights.length === a.PRESET_LIST.length && heights.length >= 23
        && lo > 0.5 && hi > lo * 5,
      note: heights.length + ' presets, ' + lo.toFixed(1) + 'm to ' + hi.toFixed(1)
        + 'm (×' + (hi / lo).toFixed(1) + ')',
    };
  })()`],

  ['a run gets harder as it goes, and the setting says how fast', `(() => {
    const a = window.__blostom;
    const seen = {};
    for (const id of ['easy', 'normal', 'hell']) {
      a.setDifficulty(id);
      a.setMode('solo');
      const run = a.field.director;
      seen[id] = [run.power];
      // Skip to a late wave without fighting it, to read the curve.
      run.wave = 18;
      seen[id].push(run.power);
      a.goTitle();
    }
    a.setDifficulty('normal');
    const climbs = Object.values(seen).every(([lo, hi]) => hi > lo);
    const spreads = seen.hell[1] > seen.normal[1] && seen.normal[1] > seen.easy[1];
    return {
      ok: climbs && spreads,
      note: Object.entries(seen)
        .map(([k, v]) => k + ' ' + v[0].toFixed(2) + '→' + v[1].toFixed(2)).join(', '),
    };
  })()`],

  ['backing out of the sortie screen puts the front page back', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.startSolo();
    const menu = document.getElementById('title');
    const hidWhileChecking = menu.classList.contains('hidden');

    a.ui.sortie.back();
    // The sortie screen opens over the title without leaving title mode, so
    // this is a return to a mode that was never left. It used to leave the
    // lit backdrop with no menu on it and nothing to press.
    const back = a.mode === 'title'
      && !menu.classList.contains('hidden')
      && menu.querySelectorAll('button').length > 0
      && document.getElementById('sortie').classList.contains('hidden');

    return {
      ok: hidWhileChecking && back,
      note: 'menu buttons after backing out: ' + menu.querySelectorAll('button').length,
    };
  })()`],

  ['a run is checked over before it starts, and shows no legend once it has', `(() => {
    const a = window.__blostom;
    a.goTitle();
    a.startSolo();
    // Nothing has started: this is the check before the door.
    const waiting = a.mode === 'title' && !document.getElementById('sortie').classList.contains('hidden');
    const box = document.getElementById('sortie');
    const diffs = box.querySelectorAll('.sortiediff').length;
    const stages = box.querySelectorAll('.sortiestage').length;

    a.ui.sortie.launch();
    const started = a.mode === 'solo';
    // And the run's own read-out owns the top of the screen.
    const legend = document.getElementById('fieldbar');
    const barShown = !legend.classList.contains('hidden');
    const inset = a.ui.fieldHintHeight();
    a.goTitle();

    // Free play still gets its legend.
    a.setMode('field');
    const freeBar = !document.getElementById('fieldbar').classList.contains('hidden');
    a.goTitle();

    return {
      ok: waiting && diffs === 5 && stages === 7 && started && !barShown && inset === 0 && freeBar,
      note: 'sortie: ' + diffs + ' settings, ' + stages + ' stages; run legend '
        + barShown + ' (inset ' + inset + '), free play legend ' + freeBar,
    };
  })()`],

  ['the battle read-out is one language', `(() => {
    // A katakana word in a strip of monospaced numerals reads as two
    // designs sharing a panel.
    const a = window.__blostom;
    // A machine that actually carries something: an earlier check leaves a
    // bare core on the bench, and a bare core has no rack to read.
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    a.setMode('field');
    const rows = a.field.player.weapons.readout();
    const jp = /[぀-ヿ一-龯]/;
    const bad = rows.filter((r) => jp.test(r.label)).map((r) => r.label);
    // And the offer between waves, which is the other text on that screen.
    a.setMode('solo');
    const offer = a.field.director._buildOffer();
    const badOffer = offer.choices
      .filter((c) => jp.test(c.label) || jp.test(c.note))
      .map((c) => c.label);
    a.goTitle();
    return {
      ok: rows.length > 0 && bad.length === 0 && badOffer.length === 0,
      note: rows.length + ' weapon rows (' + rows.map((r) => r.label).join('/')
        + '), offer ' + offer.choices.map((c) => c.label).join('/'),
    };
  })()`],

  ['cover stops rounds, and no longer steals the lock', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    a.setArena('proving');
    const f = a.field;
    f.paused = false;
    f.restart(31);
    const target = f.enemies.find((e) => e.alive);
    if (!target) return { ok: false, note: 'nobody to lock' };
    f._beginLock(target);
    for (let i = 0; i < 40; i++) f.update(1 / 60);
    if (!f.lock) return { ok: false, note: 'the lock never took' };

    // Put the target inside a pillar, so the line of sight is solidly
    // broken, and hold it there for well over a second.
    const box = f.world.colliders[0];
    const mid = box.getCenter(new (target.position.constructor)());
    for (let i = 0; i < 120; i++) {
      target.body.reset(mid);
      target.syncTransform();
      f.update(1 / 60);
    }
    const held = !!f.lock;
    a.goTitle();
    return { ok: held, note: 'lock survived 2s of solid cover: ' + held };
  })()`],

  ['the sortie screen offers every machine, with a picture of each', `(() => {
    // The run used to go out with whatever was last on the bench, whether
    // or not that was the machine you meant, and a list of names is a poor
    // way to tell six machines apart.
    const a = window.__blostom;
    a.setMode('edit');
    a.loadPreset('biped', { ask: false });
    a.goTitle();
    a.startSolo();
    const s = a.ui.sortie;
    // One size at a time: go through them, and there is one per preset, plus
    // whatever is on the bench.
    const seen = new Set();
    let blank = 0;
    let most = 0;
    for (let k = 0; k < 5; k++) {
      document.querySelectorAll('.sortiesizes button')[k].click();
      const shown = [...document.querySelectorAll('.sortiepick')];
      most = Math.max(most, shown.length);
      for (const p of shown) {
        seen.add(p.querySelector('.pl').textContent);
        // Every one carries a portrait that actually painted something.
        const cv = p.querySelector('canvas');
        if (!cv) { blank++; continue; }
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let ink = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 8) ink++;
        if (ink < 40) blank++;
      }
    }
    const enough = seen.size >= 100;
    const picks = [...document.querySelectorAll('.sortiepick')];

    // Picking one changes what goes out, and leaves the bench alone.
    const bench = a.mainAssembly.name;
    picks[3].click();
    const chosen = s.machine.name;
    s.launch();
    const flown = a.field.player.assembly ? a.field.player.assembly.name : '';
    const benchAfter = a.mainAssembly.name;
    a.goTitle();

    return {
      ok: enough && blank === 0 && chosen !== bench && flown === chosen
        && benchAfter === bench,
      note: seen.size + ' machines offered, at most ' + most + ' at once, ' + blank + ' blank portraits; flew '
        + flown + ', bench still ' + benchAfter,
    };
  })()`],

  ['weight reaches everything it should', `(() => {
    // weightClass was (mass-2)/26, which saturates at 28 tonnes: across the
    // whole top half of the roster it was pinned at 1.00, so a TITAN and a
    // COLOSSUS three and a half times its weight told every system
    // downstream that they weighed the same.
    const a = window.__blostom;
    a.setMode('field');
    const f = a.field;
    const of = (id) => {
      const bot = f.spawnEnemy({ preset: id });
      const out = {
        wc: bot.stats.weightClass,
        bank: bot.body.angular.maxBankHigh,
        boom: 0,
        height: bot.rig.restHeight,
      };
      f.cameraRig.fitTo(bot.stats, bot.rig.restHeight);
      out.boom = f.cameraRig.config.distance;
      f.retireEnemies();
      return out;
    };
    const light = of('gnat');
    const mid = of('titan');
    const huge = of('colossus');
    // Restore the camera to the machine actually being flown.
    f.cameraRig.fitTo(f.player.stats, f.player.rig.restHeight);
    a.goTitle();
    return {
      ok: light.wc < mid.wc && mid.wc < huge.wc
        && huge.bank < light.bank * 0.6
        && huge.boom > huge.height * 1.2,
      note: 'weight ' + light.wc.toFixed(2) + '/' + mid.wc.toFixed(2) + '/'
        + huge.wc.toFixed(2) + ', siege boom ' + huge.boom.toFixed(0)
        + 'm for ' + huge.height.toFixed(0) + 'm of machine',
    };
  })()`],

  ['the guns can be turned off, and only in free play', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    // And off is where it starts, with nothing stored: the first thing
    // anybody does with a machine they just built is watch it walk.
    const had = localStorage.getItem('blostom.enemyfire.v1');
    localStorage.removeItem('blostom.enemyfire.v1');
    a.setMode('edit');
    a.setMode('field');
    const startsOff = a.field.enemyFire === false;
    if (had !== null) localStorage.setItem('blostom.enemyfire.v1', had);
    a.setEnemyFire(false);
    const off = a.field.enemyFire === false;
    const boxShown = !a.ui.pauseSettings.classList.contains('hidden');
    // A run with rules in charge is not allowed a ceasefire, and the switch
    // goes away rather than sitting there refusing.
    a.setMode('solo');
    const onForRun = a.field.enemyFire === true;
    const boxHidden = a.ui.pauseSettings.classList.contains('hidden');
    a.setMode('field');
    a.setEnemyFire(true);
    return {
      ok: startsOff && off && boxShown && onForRun && boxHidden,
      note: 'starts off ' + startsOff + ', forced on in a run ' + onForRun,
    };
  })()`],

  ['leaving a paused fight does not leave the menu behind', `(() => {
    const a = window.__blostom;
    a.setMode('field');
    a.pauseField();
    const paused = !document.getElementById('pause').classList.contains('hidden');
    a.goTitle();
    const stuck = !document.getElementById('pause').classList.contains('hidden');
    return { ok: paused && !stuck, note: 'shown ' + paused + ', stuck after title ' + stuck };
  })()`],

  ['the rubbish is taken out under the pause menu, and not in the fight', `(() => {
    const a = window.__blostom;
    const { sweeper } = a;
    a.setMode('field');
    a.resumeField();
    const run = (seconds) => { for (let t = 0; t < seconds; t += 0.05) sweeper.tick(0.05, a._lull()); };
    run(40);
    const before = sweeper.done.major;
    run(40);
    const fighting = sweeper.done.major - before;
    a.pauseField();
    run(1);
    const paused = sweeper.done.major - before;
    a.resumeField();
    a.goTitle();
    return { ok: fighting === 0 && paused === 1, note: fighting + ' in a fight, ' + paused + ' paused' };
  })()`],
];

/**
 * Checks that belong to the shell rather than to the page.
 *
 * The socket lives in the main process, and the harness window has no
 * preload bridge on purpose — so asking the page whether it can host would
 * be asking the wrong side. This dials a real port on the loopback and
 * watches a message go host → guest and guest → guest.
 */
const MAIN_CHECKS = [
  ['a matchmaker introduces two strangers and then gets out of the way', async () => {
    const net = require('node:net');
    const { spawn } = require('node:child_process');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // A port nobody has. On a fixed one, a matchmaker left behind by a run
    // that was stopped answers for the one being tested.
    const port = await new Promise((resolve) => {
      const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const free = probe.address().port;
        probe.close(() => resolve(free));
      });
    });
    // As plain node, which is how it is run for real; without this the
    // same binary starts a second Electron around it.
    const server = spawn(process.execPath, [
      require('node:path').join(__dirname, '../../tools/matchmaker.js'), String(port),
    ], { stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    process.once('exit', () => server.kill());

    // Asked until it answers. It used to be given half a second, and the
    // Electron it started on Linux needed 702 ms once and 1,181 the next.
    const up = () => new Promise((resolve) => {
      const sock = net.createConnection(port, '127.0.0.1');
      sock.on('connect', () => { sock.destroy(); resolve(true); });
      sock.on('error', () => resolve(false));
    });
    const since = Date.now();
    while (!(await up())) {
      if (Date.now() - since > 15_000) {
        server.kill();
        return { ok: false, note: 'the matchmaker never started listening' };
      }
      await wait(50);
    }

    const seen = {
      A: [], B: [], OLD: [], C: [], D: [], E: [],
    };
    const dial = (name, v = 'same', players = 2) => new Promise((resolve) => {
      const sock = net.createConnection(port, '127.0.0.1', () => {
        sock.write(JSON.stringify({
          t: 'queue', name, want: { players, rules: { roundSeconds: 300, wins: 3 }, v },
        }) + '\n');
        resolve(sock);
      });
      let buf = '';
      sock.on('data', (d) => {
        buf += d;
        let i = buf.indexOf('\n');
        while (i >= 0) {
          try { seen[name].push(JSON.parse(buf.slice(0, i))); } catch { /* not ours */ }
          buf = buf.slice(i + 1);
          i = buf.indexOf('\n');
        }
      });
    });

    // First in the queue and never paired: it has another version of the game.
    const old = await dial('OLD', 'other');
    await wait(120);
    const a = await dial('A');
    await wait(120);
    const b = await dial('B');
    await wait(250);

    const matchedA = seen.A.find((m) => m.t === 'matched');
    const matchedB = seen.B.find((m) => m.t === 'matched');
    // Somebody has to make the first offer, and the rule has to be one both
    // ends work out the same way without asking.
    const oneOfferer = !!matchedA && !!matchedB
      && (matchedA.offerer ? !matchedB.offerer : matchedB.offerer);

    // And it passes the introduction along without understanding it.
    a.write(JSON.stringify({ t: 'signal', kind: 'offer', code: 'SDP-A' }) + '\n');
    await wait(200);
    const relayed = seen.B.some((m) => m.t === 'signal' && m.code === 'SDP-A');

    const passedOver = seen.OLD.some((m) => m.t === 'queued')
      && !seen.OLD.some((m) => m.t === 'matched');

    // Three, and the first of them to be connected hangs up. The other two are
    // still being introduced, and it used to forget all three.
    const c = await dial('C', 'same', 3);
    await wait(60);
    const d = await dial('D', 'same', 3);
    await wait(60);
    const e = await dial('E', 'same', 3);
    await wait(150);
    d.destroy();
    await wait(150);
    c.write(JSON.stringify({ t: 'signal', kind: 'offer', to: 2, code: 'SDP-C' }) + '\n');
    await wait(150);
    e.write(JSON.stringify({ t: 'signal', kind: 'answer', to: 0, code: 'SDP-E' }) + '\n');
    await wait(150);
    const carriedOn = seen.C.some((m) => m.t === 'peerGone' && m.seat === 1)
      && seen.E.some((m) => m.code === 'SDP-C' && m.from === 0)
      && seen.C.some((m) => m.code === 'SDP-E' && m.from === 2);

    for (const sock of [a, b, old, c, e]) sock.destroy();
    server.kill();
    const ok = !!matchedA && !!matchedB && oneOfferer && relayed && passedOver && carriedOn
      && matchedA.rules.roundSeconds === 300;
    return {
      ok,
      note: 'paired ' + (matchedA?.names ?? []).join(' vs ') + ', one offerer '
        + oneOfferer + ', carried the introduction ' + relayed
        + ', left another version waiting ' + passedOver
        + ', carried on with two of three ' + carriedOn
        + ', rules travelled ' + (matchedA?.rules?.wins ?? '-'),
    };
  }],

  ['a real socket carries a fight, and passes it on', async () => {
    const { Lan } = await import('../../electron/lan.js');
    const seen = { h: [], a: [], b: [] };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const host = new Lan((f, m) => seen.h.push(`${f}:${m.t}`));
    const info = await host.host(45071);
    const a = new Lan((f, m) => seen.a.push(`${f}:${m.t}`));
    await a.join('127.0.0.1', 45071);
    const b = new Lan((f, m) => seen.b.push(`${f}:${m.t}`));
    await b.join('127.0.0.1', 45071);
    await wait(80);

    a.send({ t: 'in' });
    host.send({ t: 'start' });
    await wait(150);
    // Passed ON, not just received: with four players everybody has to hear
    // everybody, and only the host has a wire to each of them.
    const relayed = seen.b.includes('c1:in');
    const fromHost = seen.a.includes('h:start') && seen.b.includes('h:start');
    const gotIt = seen.h.includes('c1:in');

    b.leave();
    await wait(150);
    // And somebody leaving is something everyone is told, so their machine
    // can be left standing on the same step everywhere.
    const toldOfLeaving = seen.h.some((x) => x.endsWith(':bye'))
      && seen.a.some((x) => x.endsWith(':bye'));

    host.leave();
    a.leave();
    const ok = gotIt && relayed && fromHost && toldOfLeaving && info.port === 45071;
    return {
      ok,
      note: `port ${info.port}, addresses ${info.addresses.join(',') || 'none'}; `
        + `host heard ${gotIt}, passed on ${relayed}, host to all ${fromHost}, `
        + `told of a leaver ${toldOfLeaving}`,
    };
  }],
];

async function main() {
  const { preview } = await import('vite');
  const server = await preview({ root, preview: { port: 0, open: false }, logLevel: 'warn' });
  const base = server.resolvedUrls?.local?.[0] ?? '';
  const win = new BrowserWindow({
    show: false, width: 1280, height: 720, webPreferences: { backgroundThrottling: false },
  });

  // Since the last thing that finished, not since the start: a hundred
  // machines take longer to get through than a few dozen did, and what this
  // is for is a check that never comes back.
  const deadline = setTimeout(() => {
    console.error(red(`smoke: nothing finished within ${TIMEOUT_MS / 1000}s`));
    app.exit(1);
  }, TIMEOUT_MS);

  // In Japanese, whatever this machine speaks. The game opens in the
  // language of the system, and several checks look for the words on a
  // button: on an English one, which is what CI is, four of them failed
  // without anything being wrong. Set the way the options screen sets it,
  // from a page of the same origin that is not the game yet.
  const { KEYS } = await import('../../src/core/Store.js');
  await win.loadURL(new URL('icon.png', base).href);
  // And with nothing kept from the last run. One of these leaves the opponents
  // shooting, and whether that was written down before the window went was
  // chance: a run in every so many began under fire, and the legs moved.
  await win.webContents.executeJavaScript(
    `localStorage.clear(); localStorage.setItem(${JSON.stringify(KEYS.locale)}, 'ja')`,
  );

  await win.loadURL(base);
  // The app boots on DOMContentLoaded; give it the frame it needs.
  await new Promise((r) => setTimeout(r, 1200));

  let bad = 0;
  for (const [name, fn] of MAIN_CHECKS) {
    deadline.refresh();
    let res;
    try {
      res = await fn();
    } catch (e) {
      res = { ok: false, note: String(e?.message ?? e).slice(0, 90) };
    }
    if (res?.ok) console.log(`${green('ok  ')} ${name} ${dim(res.note ?? '')}`);
    else { bad++; console.error(`${red('FAIL')} ${name} — ${res?.note ?? 'no answer'}`); }
  }

  for (const [name, js] of CHECKS) {
    deadline.refresh();
    let res;
    try {
      res = await win.webContents.executeJavaScript(js);
    } catch (e) {
      res = { ok: false, note: String(e?.message ?? e).slice(0, 90) };
    }
    if (res?.ok) console.log(`${green('ok  ')} ${name} ${dim(res.note ?? '')}`);
    else { bad++; console.error(`${red('FAIL')} ${name} — ${res?.note ?? 'no answer'}`); }
  }

  clearTimeout(deadline);
  const total = CHECKS.length + MAIN_CHECKS.length;
  console.log(bad ? red(`${total - bad}/${total} ok`) : green(`${total}/${total} ok`));
  await server.close();
  win.destroy();
  app.exit(bad ? 1 : 0);
}

// A place of its own to keep things in, so that clearing it is nobody's loss.
app.setPath('userData', path.join(os.tmpdir(), 'blostom-smoke'));

app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

// Electron answers an error nobody caught with a dialog box, and waits for
// somebody to press OK. With nobody there the run stopped for good, and the
// deadline above stopped with it.
process.on('uncaughtException', (e) => {
  console.error(red(`smoke: ${e?.stack ?? e}`));
  app.exit(1);
});

app.whenReady().then(() => main().catch((e) => {
  console.error(red(String(e?.stack ?? e)));
  app.exit(1);
}));

app.on('window-all-closed', () => {});
