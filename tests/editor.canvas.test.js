import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// The workbench builds a real sky through PMREMGenerator, which wants a real
// WebGL renderer. None of that decides who owns the mouse, so it is stood in
// for — the rest of the scene is the genuine article.
vi.mock('../src/game/Sky.js', async (importOriginal) => ({
  ...(await importOriginal()),
  EDITOR_SKY: {},
  makeSky: () => ({ texture: null, environment: null, dispose() {} }),
}));

const { EditorScene } = await import('../src/editor/EditorScene.js');
const { Assembly } = await import('../src/core/Assembly.js');
const { PRESETS } = await import('../src/core/Roster.js');

// ============================================================
//  Who owns the mouse.
//
//  One canvas draws the title screen, the workbench and the arena. The
//  workbench wires OrbitControls straight to it, so an editor that is not
//  on screen and has not been told to let go is still listening to a fight.
//
//  That is not a tidiness complaint. The arena takes the pointer with the
//  pointer lock API, and OrbitControls — unlike TransformControls, which
//  checks `document.pointerLockElement` first — calls setPointerCapture
//  regardless. Capturing a pointer the lock already holds throws
//  InvalidStateError, which is what a player got on their first shot after
//  launching straight into the test field:
//
//    Failed to execute 'setPointerCapture' on 'Element': InvalidStateError
//
//  Boot never took the editor off the canvas: `setMode` only exits the
//  bench when it is LEAVING it, and boot clears the mode to null first, so
//  the branch never ran. Nobody who went title → fight had ever been on the
//  workbench, so nothing had ever told it to stop listening.
// ============================================================

/** A 2D context that answers everything and records nothing. */
function paintingCanvas() {
  const ctx = new Proxy({}, {
    get: (_t, k) => {
      if (k === 'canvas') return {};
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (k === 'fillStyle' || k === 'strokeStyle' || k === 'lineWidth'
        || k === 'globalAlpha') return 0;
      return () => {};
    },
    set: () => true,
  });
  return { width: 0, height: 0, getContext: () => ctx, style: {} };
}

/** A canvas that records what is listening to it, and a renderer that is never drawn with. */
function fakeCanvas() {
  const bound = new Map();
  return {
    style: {},
    bound,
    addEventListener(type, fn) {
      if (!bound.has(type)) bound.set(type, new Set());
      bound.get(type).add(fn);
    },
    removeEventListener(type, fn) { bound.get(type)?.delete(fn); },
    setPointerCapture() {},
    releasePointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    getRootNode() { return globalThis.document; },
    /** How many of the editor's own handlers are on this event. */
    count(type) { return bound.get(type)?.size ?? 0; },
  };
}

function makeScene() {
  const canvas = fakeCanvas();
  const scene = new EditorScene({ renderer: {}, canvas, post: null });
  scene.setAssembly(Assembly.fromJSON(PRESETS.biped.build().toJSON()));
  return { scene, canvas };
}

describe('an editor that is not on screen lets go of the canvas', () => {
  let made;
  let prevDoc;
  let prevWin;

  beforeEach(() => {
    prevDoc = globalThis.document;
    prevWin = globalThis.window;
    // OrbitControls binds the document as well as the canvas, and reads the
    // pointer lock off it — which is the whole hazard being tested.
    const docListeners = new Map();
    globalThis.document = {
      pointerLockElement: null,
      createElement: () => paintingCanvas(),
      addEventListener(type, fn) {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
    };
    globalThis.window = globalThis.window ?? {
      addEventListener() {}, removeEventListener() {},
    };
    made = [];
  });

  afterEach(() => {
    for (const s of made) { try { s.dispose(); } catch { /* built for one assertion */ } }
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  });

  it('starts with the camera off, because boot never says otherwise', () => {
    const { scene } = makeScene();
    made.push(scene);
    // The constructor syncs the camera buttons before `active` is even set.
    // If that turns the camera on, every screen after boot shares it.
    expect(scene.active).toBe(false);
    expect(scene.controls.enabled).toBe(false);
  });

  it('syncing the camera buttons does not put an inactive editor back on the mouse', () => {
    const { scene } = makeScene();
    made.push(scene);
    // setTool routes through _syncCameraButtons, which used to assign
    // `enabled = true` flatly — one call and an exited editor was live again.
    scene.setTool('select');
    expect(scene.controls.enabled).toBe(false);
    scene.setTool('stamp');
    expect(scene.controls.enabled).toBe(false);
  });

  it('stops listening to pointerdown entirely while it is away', () => {
    const { scene, canvas } = makeScene();
    made.push(scene);
    scene.enter();
    const listening = canvas.count('pointerdown');
    expect(listening).toBeGreaterThan(0);
    expect(scene.controls.enabled).toBe(true);

    scene.exit();
    // Not merely ignoring what it hears: off the event altogether, so the
    // arena's clicks never reach OrbitControls to be captured at all.
    expect(canvas.count('pointerdown')).toBeLessThan(listening);
    expect(scene.controls.enabled).toBe(false);
  });

  it('comes back when the bench opens again', () => {
    const { scene, canvas } = makeScene();
    made.push(scene);
    scene.enter();
    const live = canvas.count('pointerdown');
    scene.exit();
    scene.enter();
    expect(canvas.count('pointerdown')).toBe(live);
    expect(scene.controls.enabled).toBe(true);
  });

  it('leaves the gizmo off too', () => {
    const { scene } = makeScene();
    made.push(scene);
    scene.enter();
    expect(scene.gizmo.enabled).toBe(true);
    scene.exit();
    expect(scene.gizmo.enabled).toBe(false);
  });
});
