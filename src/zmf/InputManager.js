import * as THREE from 'three';
import { deadzone, expoCurve, clamp } from './math.js';
import { t } from '../ui/i18n.js';
import { GamepadReader, defaultPadBindings, padLabelFor } from './Gamepad.js';
import { TouchReader, STICK_REST, dashWay } from './TouchReader.js';

// ============================================================
//  ZMF §8 : Input Management
//  Normalised profiles, sensitivity curve correction, input buffering.
//  Nothing downstream ever reads a raw key or a raw mouse delta.
// ============================================================

/** Radians of yaw per pixel of mouse travel, before the rate conversion. */
const PX_TO_RATE = 0.0011;
/** How long after a finger a click is still that finger's echo, ms. */
const FINGER_ECHO = 1200;
/**
 * How far the wheel has to go to be one click of it, in pixels. An ordinary
 * mouse says a hundred or so at a time. One without clicks says a few, many
 * times over, and those are added up.
 */
const NOTCH = 40;
/** What a wheel that counts in lines, or in pages, means by one. */
const WHEEL_UNIT = [1, 33, 400];
/** Clicks waiting their turn. A wheel spun loose is not forty changes of gun. */
const NOTCHES = 4;
/** Two presses inside this are a double, seconds. */
const DOUBLE = 0.26;
/** Angular rate treated as full stick deflection, rad/s. */
const RATE_REF = 6.0;
/**
 * Radians the CAMERA boom swings per pixel of mouse travel. Unlike the aim
 * stick this is a direct angle, not a rate fed through expo: a camera that
 * does not track your hand 1:1 feels broken, however good the curve is.
 */
const PX_TO_ORBIT = 0.0034;

/**
 * The factory layout. Everything downstream asks for an ACTION, never a key,
 * so the whole scheme can be rebound at runtime without anything else caring.
 */
export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  // The horizontal arrows moved the machine sideways, which WASD already
  // does. They move the LOCK now: with several opponents on the field,
  // choosing between them was a key that took whichever one the camera
  // happened to favour.
  left: ['KeyA'],
  right: ['KeyD'],
  up: ['Space'],
  down: ['ShiftLeft', 'ShiftRight'],
  boost: ['KeyE'],
  /** The way the stick is leaning. Pressing a direction twice does it as well. */
  dash: ['KeyQ'],
  fire: ['Mouse0'],
  weaponNext: ['WheelDown', 'KeyC'],
  weaponPrev: ['WheelUp', 'KeyX'],
  lock: ['KeyF'],
  cycleTarget: ['Tab'],
  lockLeft: ['ArrowLeft'],
  lockRight: ['ArrowRight'],
  layerA: ['Digit1'],
  layerB: ['Digit2'],
  layerC: ['Digit3'],
  reset: ['KeyR'],
  /** Held: the mouse swings the CAMERA instead of the machine. */
  camera: ['Mouse2', 'AltLeft', 'AltRight'],
};

/** How the key-config screen groups and names them. */
/**
 * The workbench's tool keys, which were the only bindings in the game that
 * could not be changed.
 *
 * They are `e.code`, so they name a PHYSICAL key position rather than a
 * printed letter — the right default, and exactly why they needed to be
 * rebindable: on an AZERTY keyboard the block tool sits under the key
 * marked B, but the arm tool sits under the one marked Q, because that is
 * where A is on a QWERTY board.
 *
 * Kept apart from the fight's bindings because they answer a different
 * question — `toolFor(code)` rather than `isDown(action)` — and because a
 * key may quite reasonably mean one thing on the bench and another in a
 * fight.
 */
export const TOOL_ACTIONS = [
  'toolSelect', 'toolBlock', 'toolEquip',
  'toolLeg', 'toolArm', 'toolFace', 'toolCustom', 'toolWeapon',
  'toolCarve', 'toolAdd', 'toolPaint',
];

export const DEFAULT_TOOL_BINDINGS = {
  toolSelect: ['KeyV'],
  toolBlock: ['KeyB'],
  toolEquip: ['KeyG'],
  toolLeg: ['KeyL'],
  toolArm: ['KeyA'],
  toolFace: ['KeyF'],
  toolCustom: ['KeyC'],
  toolWeapon: ['KeyW'],
  toolCarve: ['KeyX'],
  toolAdd: ['KeyZ'],
  toolPaint: ['KeyP'],
};

export const ACTION_GROUPS = [
  { label: '移動', actions: ['forward', 'back', 'left', 'right', 'up', 'down', 'boost', 'dash'] },
  {
    label: '戦闘',
    actions: ['fire', 'weaponNext', 'weaponPrev', 'lock', 'cycleTarget',
      'lockLeft', 'lockRight'],
  },
  { label: 'カメラ', actions: ['camera'] },
  { label: 'システム', actions: ['layerA', 'layerB', 'layerC', 'reset'] },
  { label: 'ガレージのツール', actions: TOOL_ACTIONS },
];

export const ACTION_LABEL = {
  toolSelect: '選択ツール',
  toolBlock: 'ブロック',
  toolEquip: '装備プレート',
  toolLeg: 'レッグボーン',
  toolArm: 'アームボーン',
  toolFace: 'フェイスボーン',
  toolCustom: 'カスタムボーン',
  toolWeapon: 'ウェポンボーン',
  toolCarve: '削る',
  toolAdd: '盛る',
  toolPaint: '塗る',
  forward: '前進',
  back: '後退',
  left: '左移動',
  right: '右移動',
  up: '上昇 / ジャンプ',
  down: '下降',
  boost: 'ブースト',
  dash: 'ダッシュ',
  fire: '武器を撃つ',
  weaponNext: '武器を次に切替',
  weaponPrev: '武器を前に切替',
  lock: 'ロックオン',
  cycleTarget: 'ターゲット切替',
  lockLeft: 'ロックを左の敵へ',
  lockRight: 'ロックを右の敵へ',
  camera: 'カメラを回す (押しながら)',
  layerA: 'レイヤー A',
  layerB: 'レイヤー B',
  layerC: 'レイヤー C',
  reset: 'リスポーン',
};

export const ACTIONS = Object.keys(DEFAULT_BINDINGS);

/**
 * What the wheel can be given: anything that is pressed and not held. A click
 * of it is down for one step, which is no way to walk.
 */
export const WHEEL_ACTIONS = [
  'weaponNext', 'weaponPrev', 'lock', 'cycleTarget', 'lockLeft', 'lockRight',
  'layerA', 'layerB', 'layerC', 'reset',
];

const KEY_NAMES = {
  Space: 'Space',
  ShiftLeft: '左Shift', ShiftRight: '右Shift',
  ControlLeft: '左Ctrl', ControlRight: '右Ctrl',
  AltLeft: '左Alt', AltRight: '右Alt',
  Tab: 'Tab', Enter: 'Enter', Escape: 'Esc', Backspace: 'BS',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\',
  Comma: ',', Period: '.', Slash: '/',
  WheelUp: 'ホイール上', WheelDown: 'ホイール下',
};

const MOUSE_NAMES = ['左クリック', 'ホイール押し', '右クリック'];

/** A key code as a human would say it. */
/** What the pad button for an action is called, or a dash. */
export function padLabel(pad, action) { return padLabelFor(pad?.bindings, action); }

export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Mouse')) {
    const n = Number(code.slice(5));
    return MOUSE_NAMES[n] ? t(MOUSE_NAMES[n]) : t('マウス{0}', [n + 1]);
  }
  if (KEY_NAMES[code]) return t(KEY_NAMES[code]);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return t('テンキー{0}', [code.slice(6)]);
  return code;
}

/** Drop unknown actions and empty rows, so a stale save cannot break input. */
function sanitiseBindings(raw) {
  const out = {};
  for (const action of ACTIONS) {
    const codes = Array.isArray(raw?.[action]) ? raw[action].filter((c) => typeof c === 'string') : null;
    out[action] = codes?.length ? [...new Set(codes)] : [...DEFAULT_BINDINGS[action]];
  }
  return out;
}

/**
 * What a saved scheme has nothing on gets the factory's key for it, and not
 * one that scheme has already given to something else.
 */
function yieldTo(saved, bindings) {
  const taken = new Set(Object.values(saved ?? {}).flat());
  for (const action of Object.keys(bindings)) {
    if (!saved?.[action]?.length) bindings[action] = bindings[action].filter((c) => !taken.has(c));
  }
  return bindings;
}

export class InputManager {
  constructor(domElement, { bindings = null } = {}) {
    this.dom = domElement;
    /** action -> key codes. Rebindable; nothing else in the game reads keys. */
    this.bindings = sanitiseBindings(null);
    /** Bumped whenever the scheme changes, so UI can re-render on it. */
    this.onBindingsChanged = () => {};
    this.keys = new Set();
    this.pressed = new Set();     // edge: went down this frame
    this.released = new Set();
    this.buffer = [];             // { action, t } — command buffer
    this.bufferWindow = 0.28;     // seconds a buffered command stays live
    this.mouse = { dx: 0, dy: 0, wheel: 0 };
    /** Clicks of the wheel still to be read, the one that is down, and what is left over. */
    this._notches = [];
    this._notched = null;
    this._rolled = 0;
    this.pointerLocked = false;
    this.enabled = false;
    this.time = 0;

    /** Normalised profile — every consumer works in 0..1 space. */
    this.profile = {
      lookSensitivity: 1.0,
      expo: 0.42,
      /**
       * None, for a mouse. A stick wanders when nobody is touching it and a
       * mouse does not, and what this threw away was every move slower than
       * three hundred pixels a second: the whole of taking aim.
       */
      deadzone: 0,
      invertY: false,
      /**
       * Strafe mapping. true = A steers right, D steers left (the requested
       * layout); set false for the conventional A=left / D=right.
       */
      invertStrafe: true,
      /** Filled in from the build's stats: heavier machines get slower look. */
      massSensitivityScale: 1.0,
    };

    this.move = new THREE.Vector3();      // local: x=right, y=up, z=forward
    this.moveRaw = new THREE.Vector3();
    this.look = { yaw: 0, pitch: 0 };
    /** Radians to swing the camera boom THIS frame, while orbiting. */
    this.cameraLook = { yaw: 0, pitch: 0 };
    /** Wheel travel for this frame, consumed by the camera as zoom. */
    this.zoomDelta = 0;
    this.intensity = 0;                   // |move|, used for soft-override
    this._lastTap = new Map();
    this.dash = null;                     // { dir: Vector3, t } on double-tap

    /**
     * The controller, read once a frame and merged with the keyboard.
     *
     * Not an alternative to the keyboard — an addition. Both are live at
     * once, which is what somebody who builds with a mouse and fights with
     * a pad actually needs, and it means there is no mode to be in.
     */
    /**
     * The workbench's tool keys. Copied, not shared: rebinding one must not
     * edit the table every future InputManager starts from.
     */
    this.toolBindings = Object.fromEntries(
      Object.entries(DEFAULT_TOOL_BINDINGS).map(([k, v]) => [k, [...v]]),
    );

    this.pad = new GamepadReader();
    /** Two thumbs on the glass. Told what they did by ui/TouchPad.js. */
    this.touch = new TouchReader();
    /**
     * How far over the move stick is, whichever stick that is: the further of
     * the pad's and the thumb's. A match sends this and not the keys, because
     * a key is all the way or not at all.
     */
    this.stick = { x: 0, z: 0 };
    /** When a finger was last on the glass, by the browser's own clock. */
    this._fingerAt = -Infinity;
    /** True while a pad is the thing being used, for the on-screen prompts. */
    this.usingPad = false;

    // All of what was saved: the bench's keys and the pad's buttons are in
    // there too, and were written down every time and never once read.
    if (bindings) this.loadBindings(bindings);
    this._bind();
  }

  _bind() {
    this._onKeyDown = (e) => {
      if (!this.enabled) return;
      if (e.repeat) return;
      if (e.code === 'Tab') e.preventDefault();
      // Alt is the keyboard stand-in for the right button; letting it through
      // hands focus to the browser's menu bar mid-fight.
      if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this._pushBuffer(e.code);
      for (const [action, codes] of Object.entries(this.bindings)) {
        if (codes.includes(e.code)) this._checkDoubleTap(action);
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
      this.released.add(e.code);
    };
    this._onMouseMove = (e) => {
      if (!this.enabled || !this.pointerLocked) return;
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    };
    /*
     * A browser follows a tap with a pretend click, a moment later and in the
     * same place, for pages that never heard of a finger. Believed, every tap
     * anywhere on the screen pulled the trigger.
     */
    this._onFinger = (e) => { this._fingerAt = e.timeStamp ?? 0; };
    this._onMouseDown = (e) => {
      if (!this.enabled) return;
      if ((e.timeStamp ?? 0) - this._fingerAt < FINGER_ECHO) return;
      this.keys.add(`Mouse${e.button}`);
      this.pressed.add(`Mouse${e.button}`);
      this._pushBuffer(`Mouse${e.button}`);
    };
    this._onMouseUp = (e) => {
      this.keys.delete(`Mouse${e.button}`);
      this.released.add(`Mouse${e.button}`);
    };
    // The camera's, while the camera is what is being held. A key otherwise.
    this._onWheel = (e) => {
      if (!this.enabled) return;
      const far = e.deltaY * (WHEEL_UNIT[e.deltaMode] ?? 1);
      if (this.isDown('camera')) this.mouse.wheel += far;
      else this._roll(far);
    };
    // Right-drag is the orbit gesture, so it must not raise a context menu.
    this._onContextMenu = (e) => { if (this.enabled && this.pointerLocked) e.preventDefault(); };
    this._onLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.dom;
    };
    this._onBlur = () => { this.keys.clear(); };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('touchstart', this._onFinger, { passive: true, capture: true });
    window.addEventListener('touchend', this._onFinger, { passive: true, capture: true });
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('pointerlockchange', this._onLockChange);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('touchstart', this._onFinger, { capture: true });
    window.removeEventListener('touchend', this._onFinger, { capture: true });
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('pointerlockchange', this._onLockChange);
  }

  /**
   * Apply what the player chose in the options.
   *
   * `invertY` and `invertStrafe` have been read on every mouse move since
   * the beginning and could not be set from anywhere; `invertStrafe` was
   * additionally TRUE by default, so the game shipped with strafing
   * reversed and no way to change it.
   *
   * @param {{sensitivity?: number, invertY?: boolean, invertStrafe?: boolean}} opts
   */
  /**
   * Which workbench tool a key means, or null.
   *
   * Separate from `actionFor` because these are a different question asked
   * on a different screen, and because a key is allowed to mean one thing
   * on the bench and another in a fight — W is the weapon bone here and
   * forward there, and neither is wrong.
   */
  toolFor(code) {
    for (const [action, codes] of Object.entries(this.toolBindings)) {
      if (codes.includes(code)) return action;
    }
    return null;
  }

  /** Rebind one workbench tool, taking the key off whatever had it. */
  bindTool(action, code) {
    if (!TOOL_ACTIONS.includes(action)) return null;
    let stolenFrom = null;
    for (const [other, codes] of Object.entries(this.toolBindings)) {
      const at = codes.indexOf(code);
      if (at >= 0 && other !== action) {
        codes.splice(at, 1);
        stolenFrom = other;
      }
    }
    const list = this.toolBindings[action] ?? (this.toolBindings[action] = []);
    if (!list.includes(code)) list.push(code);
    return stolenFrom;
  }

  setProfile({
    sensitivity, invertY, invertStrafe, touchSensitivity,
  } = {}) {
    if (Number.isFinite(touchSensitivity)) {
      this.touch.sensitivity = Math.min(3, Math.max(0.2, touchSensitivity));
    }
    if (Number.isFinite(sensitivity)) {
      this.profile.lookSensitivity = Math.min(3, Math.max(0.2, sensitivity));
    }
    if (invertY !== undefined) this.profile.invertY = !!invertY;
    if (invertStrafe !== undefined) this.profile.invertStrafe = !!invertStrafe;
    return this;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.clearState();
  }

  /**
   * Forget everything half-finished: keys believed to be down, buffered
   * commands, a dash that was one tap from firing.
   *
   * Anything left over crosses into the next match. A double-tap started in
   * the editor should not launch a dash the moment the arena opens, and a
   * fight replayed from its start has to begin with the same empty hands
   * every time or it is not the same fight.
   */
  clearState() {
    this.keys.clear();
    this.pressed.clear();
    this.buffer.length = 0;
    this.dash = null;
    this._notches.length = 0;
    this._notched = null;
    this._rolled = 0;
    this.touch.clear();
    this.stick.x = this.stick.z = 0;
    this.move.set(0, 0, 0);
    this.mouse.dx = this.mouse.dy = this.mouse.wheel = 0;
    this.cameraLook.yaw = this.cameraLook.pitch = 0;
    this.zoomDelta = 0;
    return this;
  }

  requestPointerLock() {
    if (!this.dom.requestPointerLock) return;
    /*
     * Chromium hands back a promise, and refuses for reasons that are not
     * faults: the window was not in focus, the player pressed Escape a
     * moment ago and the browser is holding the lock shut, the document is
     * not allowed it at all. Unhandled, the rejection reaches the crash
     * dialog and tells somebody the game broke when it did not — the fight
     * carries on perfectly well with the mouse uncaptured.
     */
    try {
      const asked = this.dom.requestPointerLock();
      if (asked?.catch) asked.catch(() => {});
    } catch { /* older shape: throws instead of rejecting */ }
  }

  exitPointerLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------------------------------------------------- buffering

  _pushBuffer(code) {
    for (const [action, codes] of Object.entries(this.bindings)) {
      if (codes.includes(code)) this.buffer.push({ action, t: this.time });
    }
  }

  /**
   * Consume a buffered command. Late presses still land, which is what makes
   * chained inputs feel responsive rather than dropped.
   */
  consume(action, window = this.bufferWindow) {
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      const e = this.buffer[i];
      if (e.action === action && this.time - e.t <= window) {
        this.buffer.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  /** The wheel has gone this far. One click of it is one press. */
  _roll(far) {
    if (far * this._rolled < 0) this._rolled = 0;
    this._rolled = Math.abs(far) >= NOTCH ? far : this._rolled + far;
    if (Math.abs(this._rolled) < NOTCH) return;
    if (this._notches.length < NOTCHES) this._notches.push(this._rolled > 0 ? 'WheelDown' : 'WheelUp');
    this._rolled = 0;
  }

  /**
   * One click of the wheel, down for a step and up for the next. Down for two
   * running would be one press, to anything that reads what is held.
   */
  _click() {
    if (this._notched) {
      this.keys.delete(this._notched);
      this._notched = null;
      return;
    }
    const code = this._notches.shift();
    if (!code) return;
    this._notched = code;
    this.keys.add(code);
    this.pressed.add(code);
    this._pushBuffer(code);
  }

  /** Pressed twice: a dash, any of the six ways there are to go. */
  _checkDoubleTap(action) {
    const sx = this.profile.invertStrafe ? -1 : 1;
    const dir = {
      forward: [0, 0, 1], back: [0, 0, -1],
      left: [-sx, 0, 0], right: [sx, 0, 0],
      up: [0, 1, 0], down: [0, -1, 0],
    }[action];
    if (!dir) return;
    const prev = this._lastTap.get(action) ?? -99;
    if (this.time - prev < DOUBLE) this.dash = { dir: new THREE.Vector3().fromArray(dir), t: this.time };
    this._lastTap.set(action, this.time);
  }

  // ---------------------------------------------------------- per-frame

  isDown(action) {
    if (this.pad.isDown(action) || this.touch.isDown(action)) return true;
    return (this.bindings[action] ?? []).some((c) => this.keys.has(c));
  }

  wasPressed(action) {
    if (this.pad.wasPressed(action) || this.touch.wasPressed(action)) return true;
    return (this.bindings[action] ?? []).some((c) => this.pressed.has(c));
  }

  /**
   * This press has been dealt with, whichever of the three it came from.
   *
   * A menu that has taken a key keeps it from meaning whatever it means the
   * rest of the time. Only the keyboard's half of that was being done.
   */
  swallow(action) {
    for (const code of this.bindings[action] ?? []) this.pressed.delete(code);
    this.pad.pressed.delete(action);
    this.touch.pressed.delete(action);
    return this;
  }

  // ---------------------------------------------------------- key config

  /** The codes currently bound to an action. */
  keysFor(action) { return [...(this.bindings[action] ?? [])]; }

  /** The first key bound to an action, for a hint line with no room to spare. */
  primary(action) { return keyLabel(this.bindings[action]?.[0]); }

  /** How an action reads in full: "W / ↑". */
  describe(action) {
    const codes = this.bindings[action];
    return codes?.length ? codes.map(keyLabel).join(' / ') : t('未設定');
  }

  /** Which action, if any, currently owns a key code. */
  actionFor(code) {
    for (const [action, codes] of Object.entries(this.bindings)) {
      if (codes.includes(code)) return action;
    }
    return null;
  }

  /**
   * Give a key to an action, taking it off whatever held it before: one key,
   * one job. Returns the action it was stolen from, or null.
   */
  bind(action, code) {
    if (!this.bindings[action] || !code) return null;
    const previous = this.actionFor(code);
    if (previous === action) return null;
    if (previous) {
      this.bindings[previous] = this.bindings[previous].filter((c) => c !== code);
    }
    this.bindings[action] = [...this.bindings[action], code];
    this.onBindingsChanged(this.bindings);
    return previous;
  }

  /** Take one key off an action. The last key may not be removed. */
  unbind(action, code) {
    const codes = this.bindings[action];
    if (!codes || codes.length <= 1 || !codes.includes(code)) return false;
    this.bindings[action] = codes.filter((c) => c !== code);
    this.onBindingsChanged(this.bindings);
    return true;
  }

  /** Replace one action's whole row. */
  setBinding(action, codes) {
    if (!this.bindings[action]) return false;
    const list = [...new Set((codes ?? []).filter((c) => typeof c === 'string'))];
    if (!list.length) return false;
    for (const code of list) {
      const previous = this.actionFor(code);
      if (previous && previous !== action) {
        this.bindings[previous] = this.bindings[previous].filter((c) => c !== code);
      }
    }
    this.bindings[action] = list;
    this.onBindingsChanged(this.bindings);
    return true;
  }

  resetBindings() {
    if (this.pad) this.pad.bindings = defaultPadBindings();
    this.bindings = sanitiseBindings(null);
    this.toolBindings = Object.fromEntries(
      Object.entries(DEFAULT_TOOL_BINDINGS).map(([k, v]) => [k, [...v]]),
    );
    this.onBindingsChanged(this.bindings);
    return this;
  }

  /**
   * Put an action on a pad button, taking it off whoever had it.
   *
   * The keyboard has had this since key config existed; the pad had a
   * constant with no screen and no store, so a controller player was stuck
   * with whatever was decided for them. Same rules as a key: one button
   * does one job, and the row it is taken from is reported so the screen
   * can say so.
   *
   * @returns {string|null} whose button this used to be
   */
  bindPad(action, button) {
    if (!this.pad?.bindings || !ACTIONS.includes(action)) return null;
    const map = this.pad.bindings;
    let stolen = null;
    for (const [other, list] of Object.entries(map)) {
      if (other === action || !list.includes(button)) continue;
      map[other] = list.filter((b) => b !== button);
      stolen = other;
    }
    map[action] = [button];
    this.onBindingsChanged(this.bindings);
    return stolen;
  }

  /** Which button an action is on, or -1. */
  padButton(action) { return this.pad?.bindings?.[action]?.[0] ?? -1; }

  /** Only the rows that differ from the factory layout are worth saving. */
  bindingsToJSON() {
    const out = {};
    for (const action of ACTIONS) {
      const codes = this.bindings[action];
      const base = DEFAULT_BINDINGS[action];
      if (codes.length !== base.length || codes.some((c, i) => c !== base[i])) out[action] = codes;
    }
    // The bench's tools travel under their own key, so a saved file from
    // before they were rebindable still loads and simply has none.
    const tools = {};
    for (const action of TOOL_ACTIONS) {
      const codes = this.toolBindings[action] ?? [];
      const base = DEFAULT_TOOL_BINDINGS[action] ?? [];
      if (codes.length !== base.length || codes.some((c, i) => c !== base[i])) {
        tools[action] = codes;
      }
    }
    if (Object.keys(tools).length) out.__tools = tools;
    // Said, so that a file from before the wheel changed weapon can be told
    // from one whose owner took it off.
    if (out.weaponNext || out.weaponPrev) out.__wheel = true;
    // And the pad, under its own key for the same reason the tools have
    // one: a file written before the pad was rebindable simply has none.
    const pad = {};
    const base = defaultPadBindings();
    for (const [action, codes] of Object.entries(this.pad?.bindings ?? {})) {
      const was = base[action] ?? [];
      if (codes.length !== was.length || codes.some((c, i) => c !== was[i])) pad[action] = codes;
    }
    if (Object.keys(pad).length) out.__pad = pad;
    return out;
  }

  loadBindings(raw) {
    const {
      __tools: tools, __pad: pad, __wheel: wheel, ...fight
    } = raw ?? {};
    if (!wheel) {
      for (const [action, code] of [['weaponNext', 'WheelDown'], ['weaponPrev', 'WheelUp']]) {
        if (Array.isArray(fight[action])) fight[action] = [...fight[action], code];
      }
    }
    if (this.pad) {
      const base = defaultPadBindings();
      for (const [action, codes] of Object.entries(pad ?? {})) {
        if (base[action] && Array.isArray(codes)) {
          base[action] = codes.filter((c) => Number.isInteger(c));
        }
      }
      this.pad.bindings = yieldTo(pad, base);
    }
    this.bindings = yieldTo(fight, sanitiseBindings({ ...DEFAULT_BINDINGS, ...fight }));
    this.toolBindings = Object.fromEntries(
      Object.entries(DEFAULT_TOOL_BINDINGS).map(([k, v]) => [
        k,
        Array.isArray(tools?.[k]) ? tools[k].filter((c) => typeof c === 'string') : [...v],
      ]),
    );
    this.onBindingsChanged(this.bindings);
    return this;
  }

  /** Call once per frame, before anything reads the input state. */
  update(dt) {
    this.time += dt;

    // The controller first, so everything below can add it in. A pad that
    // is not there costs one call that returns false.
    this._click();
    const hasPad = this.enabled && this.pad.poll(this.profile);
    if (hasPad && this.pad.active) this.usingPad = true;
    const hasTouch = this.enabled && this.touch.poll(dt, this.profile);
    /*
     * And what went down on either of them, into the same buffer the keys go
     * into. Changing weapon, taking a lock and standing back up are all READ
     * from there, and nothing on a pad was ever put in it: a controller could
     * steer and shoot, and those three buttons did nothing at all.
     */
    for (const from of [hasPad && this.pad, hasTouch && this.touch]) {
      for (const action of (from ? from.pressed : [])) {
        this.buffer.push({ action, t: this.time });
        this._checkDoubleTap(action);
      }
    }
    if (hasTouch && this.touch.dash) {
      this.dash = { dir: new THREE.Vector3().fromArray(this.touch.dash), t: this.time };
    }
    const dashes = this.wasPressed('dash');

    const strafeSign = this.profile.invertStrafe ? -1 : 1;
    let ax = ((this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0)) * strafeSign;
    let ay = (this.isDown('up') ? 1 : 0) - (this.isDown('down') ? 1 : 0);
    let az = (this.isDown('forward') ? 1 : 0) - (this.isDown('back') ? 1 : 0);

    this.stick.x = this.stick.z = 0;
    for (const from of [hasPad && this.pad.move, hasTouch && this.touch.move]) {
      if (!from) continue;
      // Whichever is pushed further wins per axis, rather than adding: a
      // hand resting on the stick must not cancel a key, and a key must not
      // pin an axis to 1 while the stick is being feathered.
      const pick = (a, b) => (Math.abs(b) > Math.abs(a) ? b : a);
      ax = pick(ax, from.x);
      ay = pick(ay, from.y);
      az = pick(az, from.z);
      this.stick.x = pick(this.stick.x, from.x);
      this.stick.z = pick(this.stick.z, from.z);
    }

    this.moveRaw.set(ax, ay, az);
    if (dashes) {
      // Up or down, if that is what is held and nothing else is.
      const level = Math.hypot(ax, az) < STICK_REST && ay;
      this.dash = { dir: new THREE.Vector3().fromArray(level ? [0, Math.sign(ay), 0] : dashWay(ax, -az)), t: this.time };
    }
    // Normalise the horizontal plane only — vertical thrust is its own channel.
    const h = Math.hypot(ax, az);
    if (h > 1) { this.move.set(ax / h, ay, az / h); } else { this.move.set(ax, ay, az); }
    this.intensity = Math.min(1, Math.hypot(this.move.x, this.move.y, this.move.z));

    // --- look: pixels -> angular RATE, then deadzone -> expo -> profile.
    // Working in rad/s rather than rad/frame is what keeps the feel identical
    // at 30fps and at 240fps; everything downstream just multiplies by dt.
    const s = this.profile.lookSensitivity * this.profile.massSensitivityScale;
    const invDt = 1 / Math.max(dt, 1e-4);
    const rawYaw = -this.mouse.dx * PX_TO_RATE * s * invDt;
    const rawPitch = -this.mouse.dy * PX_TO_RATE * s * invDt * (this.profile.invertY ? -1 : 1);

    const nx = clamp(rawYaw / RATE_REF, -1, 1);
    const ny = clamp(rawPitch / RATE_REF, -1, 1);

    const yawRate = expoCurve(deadzone(nx, this.profile.deadzone), this.profile.expo) * RATE_REF;
    const pitchRate = expoCurve(deadzone(ny, this.profile.deadzone), this.profile.expo) * RATE_REF;

    // While the camera modifier is held the stick drives the boom, not the
    // machine — and, crucially, it does NOT count as aim deflection, so
    // looking around never soft-overrides the lock you are holding.
    if (this.isDown('camera')) {
      const g = PX_TO_ORBIT * this.profile.lookSensitivity;
      this.cameraLook.yaw = -this.mouse.dx * g;
      this.cameraLook.pitch = -this.mouse.dy * g * (this.profile.invertY ? -1 : 1);
      this.look.yaw = 0;
      this.look.pitch = 0;
      this.lookMagnitude = 0;
    } else {
      this.cameraLook.yaw = 0;
      this.cameraLook.pitch = 0;
      // A stick is already a RATE — it reports where it is being held, not
      // how far it has moved — so it is added to the mouse's rate rather
      // than being divided by the frame time the way a mouse delta is.
      // Getting this backwards is why stick aiming speeds up when the frame
      // rate drops in so many games.
      this.look.yaw = yawRate + (hasPad ? this.pad.look.yaw : 0)
        + (hasTouch ? this.touch.look.yaw : 0);
      this.look.pitch = pitchRate + (hasPad ? this.pad.look.pitch : 0)
        + (hasTouch ? this.touch.look.pitch : 0);
      /** 0..1 normalised aim deflection — this is what soft-override reads. */
      this.lookMagnitude = Math.min(1, Math.max(
        Math.hypot(nx, ny), hasPad ? this.pad.lookMagnitude : 0,
        hasTouch ? this.touch.lookMagnitude : 0,
      ));
    }

    this.zoomDelta = this.mouse.wheel;
    if (hasTouch) {
      // Two fingers are already a hold: there is no key to keep down as well.
      this.cameraLook.yaw += this.touch.cameraLook.yaw;
      this.cameraLook.pitch += this.touch.cameraLook.pitch;
      this.zoomDelta += this.touch.zoom;
    }

    this.mouse.dx = 0;
    this.mouse.dy = 0;

    // expire the command buffer
    const cutoff = this.time - 1.0;
    while (this.buffer.length && this.buffer[0].t < cutoff) this.buffer.shift();
    if (this.dash && this.time - this.dash.t > 0.12) this.dash = null;
  }

  /** Call at the very end of the frame. */
  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.mouse.wheel = 0;
  }
}

/** Back-compat alias: the factory layout, before any rebinding. */
export { DEFAULT_BINDINGS as BINDINGS };
