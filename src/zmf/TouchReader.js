// ============================================================
//  Two thumbs on a sheet of glass.
//
//  The third thing that can drive a machine, after a keyboard and a pad,
//  and it produces what they do: a direction, a rate of turn, and a set of
//  actions held down. InputManager puts the three together and nothing
//  below it learns that there is a finger involved.
//
//  This half knows nothing about the page. It is told that a thumb moved so
//  many pixels, or that a button went down, by ui/TouchPad.js.
//
//  Design notes:
//
//  - A FINGER REPORTS A DISTANCE, like a mouse and unlike a stick — but it
//    does not come through the mouse's path. That one has a deadzone under
//    which nothing happens, sized for a hand resting on a mouse; a finger
//    is off the glass when it is resting, so every pixel is meant.
//
//  - A FLICK IS OWED, NOT LOST. A thumb covers half the screen in a tenth
//    of a second and a machine cannot turn that fast, so what is left over
//    is paid out over the next few steps.
//
//  - A TAP SHORTER THAN A STEP STILL HAPPENED. The fight reads its input
//    sixty times a second and a quick tap can come and go in between.
// ============================================================

/** Radians turned per pixel of thumb travel. Half a phone is a right angle. */
export const LOOK_PER_PX = 0.0058;

/** The most the thumb may ask for, in radians a second. */
export const LOOK_CAP = 7;

/** The rate that counts as the aim pushed all the way over. */
const LOOK_FULL = 6;

/** How much of what is owed is paid each step, at sixty steps a second. */
const PAY = 0.45;

/** Radians the camera swings per pixel while two fingers hold it. */
export const ORBIT_PER_PX = 0.0072;

/** Under this much of a push the stick is a thumb that is only resting. */
export const STICK_REST = 0.16;

/** Four ways to dash along, the same four the keyboard has. */
export function dashWay(x, y) {
  if (Math.hypot(x, y) < STICK_REST) return [0, 0, 1];
  if (Math.abs(x) > Math.abs(y)) return [x > 0 ? 1 : -1, 0, 0];
  return [0, 0, y < 0 ? 1 : -1];
}

export class TouchReader {
  constructor() {
    /** Whether anybody is using it. Set by the pad on the page. */
    this.on = false;
    this.sensitivity = 1;
    /** Actions held down, and the ones that went down this step. */
    this.held = new Set();
    this.pressed = new Set();
    /** -1..1 each, in the same three axes the pad reports. */
    this.move = { x: 0, y: 0, z: 0 };
    /** Radians a second. */
    this.look = { yaw: 0, pitch: 0 };
    this.lookMagnitude = 0;
    /** Radians, this step. Only while two fingers are on the glass. */
    this.cameraLook = { yaw: 0, pitch: 0 };
    this.zoom = 0;
    /** A dash asked for this step, as a direction, or null. */
    this.dash = null;

    this._down = new Set();
    this._new = new Set();
    this._later = [];
    this._rest = false;
    this._stick = { x: 0, y: 0 };
    this._owed = { x: 0, y: 0 };
    this._orbit = { x: 0, y: 0 };
    this._pinch = 0;
    this._dash = false;
  }

  /** Everybody's hands off. */
  clear() {
    this.held.clear();
    this.pressed.clear();
    this._down.clear();
    this._new.clear();
    this._later.length = 0;
    this._stick.x = this._stick.y = 0;
    this._owed.x = this._owed.y = 0;
    this._orbit.x = this._orbit.y = 0;
    this._pinch = 0;
    this._dash = false;
    this.dash = null;
    this.move.x = this.move.y = this.move.z = 0;
    this.look.yaw = this.look.pitch = this.lookMagnitude = 0;
    this.cameraLook.yaw = this.cameraLook.pitch = this.zoom = 0;
    return this;
  }

  // ---------------------------------------------------------- told

  press(action) { this._down.add(action); this._new.add(action); return this; }

  release(action) { this._down.delete(action); return this; }

  /** Down and up again, `times` over, one after another. */
  tap(action, times = 1) {
    for (let i = 0; i < times; i++) this._later.push(action);
    return this;
  }

  /** Where the left thumb is, -1..1 each way, y DOWN the screen. */
  push(x, y) {
    const mag = Math.hypot(x, y);
    const k = mag > 1 ? 1 / mag : 1;
    this._stick.x = x * k;
    this._stick.y = y * k;
    return this;
  }

  /** The right thumb went this many pixels. */
  drag(dx, dy) { this._owed.x += dx; this._owed.y += dy; return this; }

  /** Two fingers together: the camera, not the machine. */
  orbit(dx, dy) { this._orbit.x += dx; this._orbit.y += dy; return this; }

  /** Two fingers apart, in pixels. Apart is closer. */
  pinch(d) { this._pinch += d; return this; }

  /**
   * Thrown the way the stick is leaning, or straight ahead, or up or down.
   * Told which of the last two, that one, whatever the stick is doing.
   */
  askDash(way = 0) { this._dash = way || true; return this; }

  // ---------------------------------------------------------- read

  isDown(action) { return this.held.has(action); }

  wasPressed(action) { return this.pressed.has(action); }

  /** Read it, once a step. Says whether there is anything to read. */
  poll(dt, profile = {}) {
    this.pressed.clear();
    this.dash = null;
    if (!this.on) {
      if (this.held.size || this._down.size) this.clear();
      return false;
    }
    // Taps queued up go out one at a time with a gap between, because the
    // same action held for two steps running is one press and not two.
    if (this._later.length && !this._rest) {
      this._new.add(this._later.shift());
      this._rest = true;
    } else this._rest = false;

    this.held.clear();
    for (const a of this._down) this.held.add(a);
    for (const a of this._new) { this.held.add(a); this.pressed.add(a); }
    this._new.clear();

    // ---- the left thumb
    const sign = profile.invertStrafe ? -1 : 1;
    const { x, y } = this._stick;
    const mag = Math.hypot(x, y);
    // From the edge of rest, and all of it by nine tenths: the last of the
    // travel is where a thumb runs out of hand.
    const out = mag <= STICK_REST ? 0 : Math.min(1, (mag - STICK_REST) / (0.9 - STICK_REST));
    const k = mag > 0 ? out / mag : 0;
    this.move.x = x * k * sign;
    this.move.z = -y * k;
    this.move.y = (this.held.has('up') ? 1 : 0) - (this.held.has('down') ? 1 : 0);

    if (this._dash) {
      // Up or down, if that is what is held and the stick is not.
      const told = this._dash === true ? 0 : this._dash;
      const up = told || (mag <= STICK_REST ? this.move.y : 0);
      const way = up ? [0, up, 0] : dashWay(x, y);
      this.dash = [way[0] * sign, way[1], way[2]];
      this._dash = false;
    }

    // ---- the right one
    const sens = this.sensitivity * (profile.massSensitivityScale ?? 1);
    const most = (LOOK_CAP * dt) / LOOK_PER_PX;
    const pay = (key) => {
      const owed = this._owed[key];
      const give = Math.abs(owed) < 0.05 ? owed : owed * PAY;
      const paid = Math.min(most, Math.max(-most, give));
      this._owed[key] -= paid;
      return paid;
    };
    const rate = (LOOK_PER_PX * sens) / Math.max(dt, 1e-4);
    // `0 -` and not a minus sign: a thumb that is not moving is nought, and
    // minus nought is a different number to anything that compares them.
    this.look.yaw = 0 - pay('x') * rate;
    this.look.pitch = 0 - pay('y') * rate * (profile.invertY ? -1 : 1);
    this.lookMagnitude = Math.min(1, Math.hypot(this.look.yaw, this.look.pitch) / LOOK_FULL);

    this.cameraLook.yaw = 0 - this._orbit.x * ORBIT_PER_PX;
    this.cameraLook.pitch = 0 - this._orbit.y * ORBIT_PER_PX * (profile.invertY ? -1 : 1);
    this.zoom = 0 - this._pinch * 4;
    this._orbit.x = this._orbit.y = this._pinch = 0;
    return true;
  }
}
