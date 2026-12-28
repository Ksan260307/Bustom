import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

// ============================================================
//  The files the game ships with.
//
//  Everything in BLOSTOM used to be drawn by code — surfaces painted into
//  canvases, the sky a vertical gradient, every sound an oscillator. That
//  is a good default and it stays the fallback: nothing here is required,
//  and a machine that cannot read any of it plays exactly the game it
//  played before.
//
//  What files buy is the thing code is worst at. A photographed surface has
//  grain that nobody would sit down and write; a real night sky has shapes
//  in it that a gradient cannot have, and metal reflects shapes. Both are
//  CC0 — see LICENSES.md, which also records what was done to each file.
//
//  Loaded in the BACKGROUND, never awaited by the boot. The title screen
//  comes up on the procedural version and the arena picks these up when
//  they land, which for three megabytes off local disk is long before
//  anybody has chosen where to fight.
// ============================================================

/** Which surface painters have a photographed set to go with them. */
export const KIT_SURFACES = [
  'concrete', 'asphalt', 'stone', 'deckplate', 'saltpan', 'regolith', 'rust', 'strata',
];

/** The skies. All levelled to the same average brightness when baked. */
export const KIT_ENVS = ['dikhololo_night', 'modern_buildings_night', 'moonless_golf'];

/**
 * Sprites for the things that happen: shots, hits, thrust, dust.
 *
 * Every one is a MASK, not a picture. The game multiplies it by the colour
 * of whatever made the effect — the player's own accent for a muzzle flash,
 * the arena's dust for a puff — so two machines firing the same gun still
 * look like two machines.
 */
export const KIT_FX = [
  'muzzle', 'spark', 'flame', 'smoke', 'dirt', 'flare', 'trace', 'blob', 'scorch',
  // An arc for the blade, a ring for a shockwave, and a softer smoke for a
  // machine that is losing.
  'slash', 'ring', 'plume',
];

/**
 * The sky over the two places that have no weather.
 *
 * Space and the Moon were lit by the same painted gradient as everywhere
 * else, with drawn dots for stars and a flat circle for a planet. That reads
 * as a dark arena rather than as space, and no amount of tuning the gradient
 * fixes it: what is missing is not colour, it is that there was nothing up
 * there to look at.
 */
export const KIT_SPACE = ['milkyway', 'earth', 'moon'];

/**
 * The sky the five weather arenas are seen against.
 *
 * Each of them was a four-stop vertical gradient, chosen to agree with the
 * fog — which it does, and which is the whole of what it has. Standing on
 * the salt flat, the top half of the screen was one colour with a visible
 * band across it where two stops met.
 *
 * "Pure sky" panoramas: no ground in them, so the arena keeps the bottom of
 * its own picture and nothing fights.
 */
export const KIT_SKIES = [
  'kloppenheim_02_puresky', 'kloppenheim_07_puresky',
  'qwantani_dusk_1_puresky', 'qwantani_moon_noon_puresky',
];

/**
 * What every baked sky averages out to, in sRGB.
 *
 * The arena tints its sky to its own palette, and a tint is a multiply — so
 * the thing being multiplied has to be a known quantity, or each of the
 * five needs an exposure guessed by eye and re-guessed whenever a sky is
 * swapped.
 */
export const SKY_MEAN = 0.32;

/**
 * The recorded sounds. The synthesised ones stay underneath every one of
 * them, and are what plays when a file is missing.
 *
 * Every one was picked by DECODING all 175 sounds in the CC0 packs and
 * measuring them — length, attack, body, brightness, and whether the two
 * ends match well enough to be held down. See tools/fetch-assets.py for the
 * numbers beside each choice. Picking by filename is how a sprite called
 * `spark` turned out to be lightning.
 */
export const KIT_SFX = [
  /*
   * The guns: real firearms, recorded outdoors.
   *
   * These were synthesised before, and it is exactly what you could hear —
   * a shot with no crack in front of it and no hillside behind it. A gun is
   * a transient and a room; an oscillator has neither. One per class, so a
   * shotgun and a rifle do not go off with the same voice.
   */
  'fire-light.wav', 'fire-heavy.wav', 'fire-shot.wav', 'fire-sniper.wav',
  'fire-pistol.wav',
  // What is let go of rather than fired: thin, low, and the big one.
  'fire-beam.ogg', 'fire-ion.ogg', 'fire-ray.ogg',
  /*
   * Moving: air under pressure, not a whirr.
   *
   * The dash, the jump, the thruster and the servos were all synthesised
   * too, and all four came out as the same inorganic "wiiin". A machine of
   * this size moves on hydraulics, and hydraulics are recorded steam.
   */
  'dash.wav', 'jump.wav', 'servo.wav', 'thrust.ogg', 'blade.wav',
  // Something big going past, and something thin.
  'rush.wav', 'swing-1.wav', 'swing-2.wav', 'swing-3.wav',
  /*
   * And the places themselves.
   *
   * Seven arenas and not one of them made a sound: a salt flat, a scrapped
   * factory and the inside of a canyon were distinguishable by eye and by
   * nothing else. `ambient` in Arenas.js turns out to be a LIGHTING value,
   * which is most of why nobody noticed.
   */
  'air.ogg', 'deep.ogg',
  // Recordings all along, and never the part that sounded wrong: struck
  // metal, a slammed door, a ratchet, a switch, a gong, a firework.
  'hit-landed.ogg', 'hit-taken.ogg', 'boom.ogg', 'step.ogg', 'land.ogg',
  'reload.ogg', 'swap.ogg', 'wreck.ogg', 'round.ogg',
  // Iron on iron, what falls off a machine, and the part of it that is felt.
  'slam.ogg', 'scrap.ogg', 'boom-low.ogg', 'shield.ogg',
  // Beeps, which have no honest recording and never wanted one.
  'lock-on.ogg', 'lock-off.ogg', 'alarm.ogg',
  'ui-move.ogg', 'ui-select.ogg', 'ui-back.ogg',
].map((f) => f);

/** The name a sound is asked for by: everything before the dot. */
export const sfxName = (file) => file.replace(/\.[a-z0-9]+$/i, '');

/** The ones that are held rather than struck. */
export const KIT_LOOPS = new Set(['servo', 'thrust', 'blade', 'air', 'deep']);

/**
 * What each place sounds like when nothing is happening in it.
 *
 * Two recordings and a gain, not seven files: the difference between a
 * canyon and a salt flat is how much air is moving, and one loop at two
 * volumes says that better than two loops nobody would tell apart. Space
 * gets neither, because that is the whole idea of it.
 */
export const ARENA_AIR = {
  proving: { air: 0.30, deep: 0.10 },
  city: { air: 0.22, deep: 0.26 },
  works: { air: 0.16, deep: 0.40 },
  canyon: { air: 0.46, deep: 0.16 },
  flats: { air: 0.55, deep: 0.05 },
  moon: { air: 0.00, deep: 0.22 },
  // Nothing. A vacuum that hums is a vacuum with something in it.
  orbit: { air: 0.00, deep: 0.00 },
};

/**
 * What a detail map averages out to, from the bake.
 *
 * A photograph of concrete is not white, so multiplying an arena's colour by
 * one would darken the whole place. The material scales its tint by the
 * reciprocal of this and comes out where it started.
 */
export const DETAIL_MEAN = 0.75;

const surfaces = new Map();
const envs = new Map();
const sfx = new Map();

let started = null;
const fx = new Map();
const space = new Map();
const skies = new Map();

let loaded = { surfaces: 0, envs: 0, sfx: 0, fx: 0, space: 0, skies: 0, failed: 0 };

/** Where the files sit, relative to whatever is serving the page. */
export function kitURL(rel) {
  const base = typeof document !== 'undefined' ? document.baseURI : 'http://localhost/';
  return new URL(`kit/${rel}`, base).toString();
}

function loadTexture(loader, rel, srgb, tiles = true) {
  return new Promise((resolve) => {
    loader.load(
      kitURL(rel),
      (tex) => {
        // A surface tiles; a sprite and a sky do not. Repeating a sprite
        // wraps its own soft edge back over itself and puts a seam down
        // the middle of every spark in the game.
        tex.wrapS = tiles ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.wrapT = tiles ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = 8;
        resolve(tex);
      },
      undefined,
      // A missing file is not an error worth stopping for: the painted
      // version is right there and always was.
      () => { loaded.failed++; resolve(null); },
    );
  });
}

/**
 * Pull in everything, quietly.
 *
 * Idempotent: the second call gets the first call's promise. Nothing here
 * rejects — a failure leaves that entry absent and the game falls back.
 */
export function loadKit() {
  if (started) return started;
  if (typeof document === 'undefined') {
    started = Promise.resolve(false);
    return started;
  }

  const texLoader = new THREE.TextureLoader();
  const hdrLoader = new RGBELoader();

  const jobs = [];

  for (const kind of KIT_SURFACES) {
    jobs.push(Promise.all([
      loadTexture(texLoader, `surface/${kind}_detail.jpg`, true),
      loadTexture(texLoader, `surface/${kind}_rough.jpg`, false),
      loadTexture(texLoader, `surface/${kind}_normal.jpg`, false),
    ]).then(([map, roughnessMap, normalMap]) => {
      // The detail map is the one that matters; a set without it is not a
      // set, and half-applying one would look worse than not applying it.
      if (!map) return;
      surfaces.set(kind, { map, roughnessMap, normalMap });
      loaded.surfaces++;
    }));
  }

  for (const name of KIT_ENVS) {
    jobs.push(new Promise((resolve) => {
      hdrLoader.load(
        kitURL(`env/${name}.hdr`),
        (tex) => {
          tex.mapping = THREE.EquirectangularReflectionMapping;
          envs.set(name, tex);
          loaded.envs++;
          resolve();
        },
        undefined,
        () => { loaded.failed++; resolve(); },
      );
    }));
  }

  for (const name of KIT_FX) {
    jobs.push(loadTexture(texLoader, `fx/${name}.png`, true, false).then((tex) => {
      if (!tex) return;
      fx.set(name, tex);
      loaded.fx++;
    }));
  }

  for (const name of KIT_SPACE) {
    jobs.push(loadTexture(texLoader, `space/${name}.jpg`, true, false).then((tex) => {
      if (!tex) return;
      space.set(name, tex);
      loaded.space++;
    }));
  }

  for (const name of KIT_SKIES) {
    jobs.push(loadTexture(texLoader, `sky/${name}.jpg`, true, false).then((tex) => {
      if (!tex) return;
      skies.set(name, tex);
      loaded.skies++;
    }));
  }

  // Fetched now, decoded later: an AudioContext does not exist until the
  // player has clicked something, and the bytes should already be here when
  // it does.
  for (const file of KIT_SFX) {
    const name = sfxName(file);
    jobs.push(
      fetch(kitURL(`sfx/${file}`))
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => {
          /**
           * Really a sound, and not a 404 wearing a body.
           *
           * Neither the status nor the length can be trusted here: asking
           * the desktop scheme for a file that is not there comes back as a
           * successful response with a body in it, so seven sounds that did
           * not exist were counted as loaded and then quietly failed to
           * decode much later, with nothing anywhere saying why.
           *
           * The four bytes at the front of the file cannot lie about it.
           * `OggS` for the packs that ship compressed; `RIFF` for the ones
           * cut from field recordings, which are written as plain WAV
           * because there is no Vorbis encoder in the toolchain and a
           * second-long mono clip does not need one.
           */
          const head = buf && buf.byteLength >= 4 ? new Uint8Array(buf, 0, 4) : null;
          const tag = head ? String.fromCharCode(head[0], head[1], head[2], head[3]) : '';
          if (tag !== 'OggS' && tag !== 'RIFF') { loaded.failed++; return; }
          sfx.set(name, buf);
          loaded.sfx++;
        })
        .catch(() => { loaded.failed++; }),
    );
  }

  started = Promise.all(jobs).then(() => true);
  return started;
}

const tiled = new Map();

/**
 * The three maps for a surface at a given tiling, or null if it is not here.
 *
 * Two arenas can want the same concrete at different scales, and how often a
 * texture repeats lives on the texture rather than on the material — so that
 * needs a copy. Cached by scale as well as by surface: a copy per arena
 * BUILD would upload the same picture to the card again on every trip
 * between two places, which is what the painted version was careful not to
 * do and is no less wasteful for being a photograph.
 */
export function surfaceMaps(kind, repeat = 1) {
  const base = surfaces.get(kind);
  if (!base) return null;
  if (repeat === 1) return base;

  const key = `${kind}|${repeat}`;
  let set = tiled.get(key);
  if (!set) {
    set = {};
    for (const [slot, tex] of Object.entries(base)) {
      if (!tex) { set[slot] = null; continue; }
      const copy = tex.clone();
      copy.repeat.set(repeat, repeat);
      copy.needsUpdate = true;
      set[slot] = copy;
    }
    tiled.set(key, set);
  }
  return set;
}

/** One effect sprite, or null. */
export function fxSprite(name) {
  return fx.get(name) ?? null;
}

/**
 * Turn a sprite's pixels into a white shape with its form in the ALPHA.
 *
 * Brightness times whatever alpha was already there, so it is right for
 * either kind of file: the pack ships the same art twice, once cut out and
 * once on black, and a sprite that has already been cut out has nothing but
 * white to measure.
 *
 * @param {Uint8ClampedArray} data RGBA, rewritten in place
 */
export function maskPixels(data) {
  for (let i = 0; i < data.length; i += 4) {
    const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i + 3] = Math.round((lum * data[i + 3]) / 255);
    data[i] = data[i + 1] = data[i + 2] = 255;
  }
  return data;
}

const masks = new Map();

/**
 * One effect sprite, for anything drawn with ORDINARY blending.
 *
 * All twelve files are a white shape on opaque black: measured, every
 * corner is (0, 0, 0, 255). Added to the frame, black is nothing and the
 * file is exactly right. Painted OVER the frame, black is black — so the
 * blot under every machine was a hard dark square, and so were the dust it
 * kicked up and the smoke it trailed when it was losing. The drawn
 * fallbacks were fine, which is why the tests were: only a machine that had
 * the files saw it.
 *
 * Null without a DOM or without the file, like everything else here.
 */
export function fxMask(name) {
  const src = fx.get(name);
  if (!src?.image || typeof document === 'undefined') return null;
  const had = masks.get(name);
  if (had) return had;

  const w = src.image.width;
  const h = src.image.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext?.('2d', { willReadFrequently: true });
  if (!ctx || !w || !h) return null;
  ctx.drawImage(src.image, 0, 0);
  const px = ctx.getImageData(0, 0, w, h);
  maskPixels(px.data);
  // Handed over as raw pixels rather than as the canvas. A canvas stores
  // its colour already multiplied by the alpha, so a fully clear texel
  // comes back black and the soft edge of every puff picks up a dark rim.
  const tex = new THREE.DataTexture(new Uint8Array(px.data.buffer), w, h, THREE.RGBAFormat);
  tex.flipY = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  masks.set(name, tex);
  return tex;
}

/** One of the photographed skies, or null. */
export function skyPanorama(name) {
  return (name && skies.get(name)) ?? null;
}

/** One of the pictures the space stages are made of, or null. */
export function spaceMap(name) {
  return space.get(name) ?? null;
}

/** A sky, or null. */
export function envMap(name) {
  return (name && envs.get(name)) ?? null;
}

/** The undecoded bytes of a sound, or null. */
export function sfxBytes(name) {
  return sfx.get(name) ?? null;
}

/** What actually arrived. For the panel that reports it, and for tests. */
export function kitStatus() {
  return { ...loaded, ready: started !== null };
}

/** Drop the lot. For tests, and for a clean shutdown. */
export function clearKit() {
  for (const set of [...surfaces.values(), ...tiled.values()]) {
    for (const tex of Object.values(set)) tex?.dispose?.();
  }
  tiled.clear();
  for (const tex of [
    ...envs.values(), ...fx.values(), ...masks.values(),
    ...space.values(), ...skies.values(),
  ]) tex.dispose?.();
  masks.clear();
  surfaces.clear();
  envs.clear();
  fx.clear();
  space.clear();
  skies.clear();
  sfx.clear();
  started = null;
  loaded = { surfaces: 0, envs: 0, sfx: 0, fx: 0, space: 0, skies: 0, failed: 0 };
}
