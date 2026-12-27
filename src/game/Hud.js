import * as THREE from 'three';

/** Scratch, so drawing the read-out allocates nothing per frame. */
const _right = new THREE.Vector3();
import { clamp01, damp, lerp } from '../zmf/math.js';
import { LOCK_COLOR, SEAT_CSS } from '../core/constants.js';

/**
 * Which colour a seat is drawn in.
 *
 * Falls back to the accent for anything that is not a numbered seat — a
 * solo run has no seats, and its one opponent colour is not a seat colour.
 */
const seatColor = (seat) => SEAT_CSS[seat] ?? LOCK_COLOR;
import { t } from '../ui/i18n.js';
import { illsOf } from './Ills.js';

// ============================================================
//  HUD : the lock-on reticle and the telemetry strip.
//
//  Thin lines and points, and one colour of light: the menus' own. The
//  ring round the thing you are aiming at is the brightest line on the
//  glass, so that it stays the thing you actually read.
// ============================================================

const _ndc = new THREE.Vector3();

/** What the read-out is written in: pale ice, and one light. */
const INK = '#e2f8f5';
const DIM = '#9cc4c4';
const ENERGY = '#5ff0dc';
const GOOD = '#a4ffd2';
const GOLD = '#ffd166';
const WARM = '#ff9a5c';
const HOT = '#ff6a4a';

/** The face the menus are set in. It used to be whatever the machine had. */
const FACE = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const type = (weight, px) => `${weight} ${px}px ${FACE}`;

/**
 * How far down the run's read-out starts.
 *
 * Clear of the control legend that sits across the top of the field. That
 * legend folds away after a few seconds now, but it can be called back at
 * any moment, and a read-out that hides when you ask for help is no better
 * than one that was hidden all along.
 */
export const MISSION_TOP = 64;

/**
 * Where the run's read-out starts, given how much the control legend is
 * currently taking off the top.
 *
 * A fixed number cannot do this: the legend wraps to more lines in a narrow
 * window, so what clears it at 1440 across is underneath it at 900.
 */
export const missionTop = (inset = 0) => Math.max(MISSION_TOP, inset + 12);
const TAU = Math.PI * 2;

/**
 * When your own condition starts showing, and how loudly.
 *
 * Silent while healthy on purpose. A border that is always red is a border
 * nobody sees any more, and then it cannot tell you anything when it
 * matters.
 */
const VITALS = {
  /** Health fraction at which the frame begins to redden. */
  showBelow: 0.6,
  /** How far in it reaches, as a fraction of the shorter screen edge. */
  depth: 0.16,
  alpha: 0.42,
};

/**
 * The dial in the corner: how big, how far off the edge, and how much of
 * the arena fits in it.
 *
 * `reach` above 1 leaves a margin of empty ground round the arena's own
 * edge, so the boundary reads as a boundary rather than as the rim of the
 * dial.
 */
const MAP = { size: 132, margin: 18, reach: 1.12 };

/**
 * The same read-out, under two thumbs.
 *
 * On glass the two bottom corners are not corners, they are hands. So what
 * lived down there moves: the gauges to the middle of the bottom edge, and
 * the weapons to the top beside the dial, where a row of them is also
 * something to press. Upright there is no middle left between the two hands,
 * so the gauges take the bottom edge and the buttons stand above them.
 */
const GLASS = {
  phone: { map: 92, margin: 10, row: 26, foot: -4 },
  slab: { map: 132, margin: 18, row: 32, foot: 4 },
  /** Past the pause button in the corner. */
  corner: 52,
};

/** A packed colour and an opacity, as something a canvas will take. */
function css(hex, alpha = 1) {
  return `rgba(${(hex >> 16) & 255}, ${(hex >> 8) & 255}, ${hex & 255}, ${alpha})`;
}

/** A shard: the shape everything small on this read-out is made of. */
function shard(ctx, x, y, w, h = w) {
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x - w, y);
  ctx.closePath();
}

/** A box with two corners off, the same two as every panel in the menus. */
function cutBox(ctx, x, y, w, h, c) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.closePath();
}

/** A bar that leans the way the machine does: what is left, over what fits. */
function gauge(ctx, x, y, w, h, frac, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.8, 1, 0, 0);
  ctx.globalAlpha = 0.18 * alpha;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 0.95 * alpha;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w * clamp01(frac), h);
  ctx.restore();
}

/**
 * The same bar in as many pieces as there are cuts in a blade.
 *
 * Bright is one that can be used. Dim is one on its way: the next along if it
 * was put away with something left, and all of them together if it was not,
 * which is the whole of how a blade comes back without a word of it.
 */
function notches(ctx, x, y, w, h, { left, max, frac }, color, alpha = 1) {
  const each = w / Math.max(1, max);
  const wide = each - Math.min(3, each * 0.3);
  ctx.save();
  ctx.translate(x, y);
  ctx.transform(1, 0, -0.8, 1, 0, 0);
  for (let i = 0; i < max; i++) {
    ctx.globalAlpha = 0.18 * alpha;
    ctx.fillStyle = INK;
    ctx.fillRect(i * each, 0, wide, h);
    const coming = left > 0 ? Number(i === left) * frac : clamp01(frac * max - i);
    ctx.globalAlpha = (i < left ? 0.95 : 0.45) * alpha;
    ctx.fillStyle = color;
    ctx.fillRect(i * each, 0, wide * (i < left ? 1 : coming), h);
  }
  ctx.restore();
}

/** The largest this may be set and still fit across, up to the size asked. */
function fit(ctx, text, weight, px, most) {
  ctx.font = type(weight, px);
  const wide = ctx.measureText(text).width;
  if (wide > most) ctx.font = type(weight, Math.max(11, Math.floor((px * most) / wide)));
}

/** A hairline that starts somewhere and fades out on its way. */
function fadeLine(ctx, x0, y0, x1, y1, color, alpha) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, css(color, alpha));
  g.addColorStop(1, css(color, 0));
  ctx.strokeStyle = g;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    /*
     * Read once here and then whenever the display changes: this was a boot
     * value, so a window dragged onto a monitor of a different density kept
     * painting the read-out at the old one until the game was restarted.
     */
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    /** Multiplies every size the HUD paints; see setScale. */
    this.scale = 1;
    this.w = 0; this.h = 0;
    this._cssW = 0; this._cssH = 0;
    this.time = 0;

    this.lockProgress = 0;   // 0..1 acquisition animation
    this.lockPulse = 0;
    /** 1 as a piece of hull goes back on, and down from there. */
    this.mended = 0;
    this.visible = true;
    /** Where the corner dial was last drawn, or null before the first. */
    this.mapAt = null;
    /** And the weapons, and the cards of the wave break: see `hitAt`. */
    this.rackAt = null;
    this.offerAt = null;
    /** The layer badge, and which of the three comes after the one it shows. */
    this.badgeAt = null;
    /** What it is being drawn on. See `setGlass`. */
    this.glass = {
      touch: false, phone: false, tall: false, safe: { l: 0, t: 0, r: 0, b: 0 },
    };

    /** Seconds left on the "you just switched to X" banner. */
    this.weaponFlash = 0;
    this.weaponFlashLabel = '';

    /**
     * Marks for hits that have just landed on somebody else, and arcs for
     * ones that have just landed on us.
     *
     * A hit that only shows up as a number moving on a bar is a hit you do
     * not feel. These are the two halves of knowing it happened: WHERE the
     * one you landed went, and WHICH WAY the one you took came from.
     */
    this.marks = [];
    this.hurts = [];
  }

  /** A round of ours just connected, out there in the world. */
  markHit(world, weight = 0.5, killed = false) {
    if (this.marks.length >= 12) this.marks.shift();
    this.marks.push({ world: world.clone(), t: 0, life: killed ? 0.55 : 0.3, weight, killed });
    return this;
  }

  /** Something just hit US, from over there. */
  markHurt(world, weight = 0.5) {
    // One arc per direction rather than one per pellet: nine of them
    // stacked on the same bearing is a white smear, not a warning.
    for (const h of this.hurts) {
      if (h.world.distanceToSquared(world) < 36) {
        h.t = 0;
        h.weight = Math.min(1, h.weight + weight);
        return this;
      }
    }
    if (this.hurts.length >= 6) this.hurts.shift();
    this.hurts.push({ world: world.clone(), t: 0, life: 1.1, weight });
    return this;
  }

  /** Call it when the player cycles the set: the name pops, then fades. */
  flashWeapon(label) {
    this.weaponFlashLabel = label;
    this.weaponFlash = 1.1;
    return this;
  }

  /**
   * The right-hand diagnostics, as data. Pulled out of the draw call so the
   * contents can be asked about without reading pixels back off a canvas.
   * Takes the same state bag `draw` does, and nothing more: the HUD has
   * never needed the whole machine to say what it is showing.
   */
  debugRows(s) {
    const tel = s.telemetry;
    // ZETA, JERK, ASSIST and FRAME are how the motion model is TUNED. They
    // belong on the practice field, where somebody is deliberately looking
    // at how the machine behaves — and nowhere near a run, where they are
    // six rows of numbers that mean nothing and sit where something useful
    // could be.
    const rows = s.diagnostics === false ? [] : [
      ['MASS', `${tel.mass.toFixed(2)}`],
      ['ZETA', `${tel.zeta.toFixed(2)}`],
      ['JERK', `${tel.jerk.toFixed(0)}`],
      ['ASSIST', `${(tel.assist * 100).toFixed(0)}%`],
      ['GROUND', `${(tel.grounded * 100).toFixed(0)}%`],
      ['FRAME', `${(tel.frameLock * 100).toFixed(0)}%`],
    ];
    // The gait is NOT reported. It is a category the code sorts machines
    // into so it knows which legs to swing; put it on screen and it becomes
    // a label the player builds toward. How many legs there are is a fact
    // about the parts, so that is what gets said.
    if ((s.legs ?? 0) > 0) rows.push(['LEGS', `${s.legs}`]);
    return rows;
  }

  /**
   * Follow the screen the window is actually on.
   *
   * @returns {boolean} whether it changed, so the caller can re-lay-out
   */
  setPixelRatio(dpr) {
    const next = Math.max(0.5, Math.min(3, Number(dpr) || 1));
    if (this.dpr === next) return false;
    this.dpr = next;
    this.resize(this._cssW, this._cssH);
    return true;
  }

  /**
   * How large the read-out is drawn.
   *
   * The HUD paints thirty-three hard-coded font sizes onto a canvas, the
   * smallest of them 9px, and there is no cascade here to scale them with.
   *
   * That "smallest of them 9px" was not true: two labels were drawn at 8px,
   * under a note claiming the floor was 9. They are 9 now. Anyone reading
   * the read-out at arm's length wants the scale below, which is the real
   * answer — this only makes the floor match what the note promised.
   * So the scale goes on the CONTEXT instead: everything is drawn `scale`
   * times bigger and the logical canvas is `scale` times smaller, which
   * means anything anchored to `this.w` is still anchored to the edge. One
   * place, thirty-three sizes.
   */
  setScale(scale) {
    const next = Math.max(0.5, Math.min(2, Number(scale) || 1));
    if (this.scale === next) return false;
    this.scale = next;
    this.resize(this._cssW, this._cssH);
    return true;
  }

  resize(w, h) {
    this._cssW = w; this._cssH = h;
    const k = this.dpr * this.scale;
    // The logical size shrinks as the scale grows, so a panel pinned to the
    // right edge stays pinned to the right edge.
    this.w = w / this.scale;
    this.h = h / this.scale;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(k, 0, 0, k, 0, 0);
  }

  /**
   * What this is being read on, and with what in front of it.
   *
   * @param {{touch:boolean, phone:boolean, tall:boolean,
   *   safe:{l:number,t:number,r:number,b:number}}} screen see ui/Screen.js
   */
  setGlass({
    touch = false, phone = false, tall = false, safe = {},
  } = {}) {
    this.glass = {
      touch, phone, tall, safe: { l: 0, t: 0, r: 0, b: 0, ...safe },
    };
    return this;
  }

  /** The edges, in the units everything here is drawn in. */
  _edge(side) { return this.glass.safe[side] / this.scale; }

  /** How far up the page the middle of the view is: see `FieldScene.resize`. */
  get eyeY() { return this.h * (0.5 - (this.raised ?? 0)); }

  get _kind() { return this.glass.phone ? GLASS.phone : GLASS.slab; }

  /**
   * What a finger at this point on the page is on: a weapon in the rack, a
   * card between waves, the layer badge, or nothing.
   *
   * @returns {{what:'offer'|'weapon'|'layer', i:number}|null}
   */
  hitAt(cssX, cssY) {
    const x = cssX / this.scale;
    const y = cssY / this.scale;
    const inside = (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const card = this.offerAt?.findIndex(inside) ?? -1;
    if (card >= 0) return { what: 'offer', i: card };
    const row = this.rackAt?.findIndex(inside) ?? -1;
    if (row >= 0) return { what: 'weapon', i: row };
    return this.badgeAt && inside(this.badgeAt) ? { what: 'layer', i: this.badgeAt.next } : null;
  }

  project(world, camera) {
    _ndc.copy(world).project(camera);
    return {
      x: (_ndc.x * 0.5 + 0.5) * this.w,
      y: (-_ndc.y * 0.5 + 0.5) * this.h,
      behind: _ndc.z > 1,
    };
  }

  /**
   * @param {object} s
   * @param {THREE.Camera} s.camera
   * @param {import('./Robot.js').Robot} s.player
   * @param {Array} s.targets            candidate robots
   * @param {object|null} s.lock         { robot, aimPoint }
   * @param {object} s.telemetry
   */
  draw(s, dt) {
    const ctx = this.ctx;
    this.time += dt;
    ctx.clearRect(0, 0, this.w, this.h);
    if (!this.visible) return;

    // While a lock is being reached for, the ring shows how far along it
    // is rather than easing toward nothing: acquisition costs a moment now,
    // and a moment the player cannot see is a moment they think is a bug.
    const want = s.lock ? 1 : clamp01(s.locking ?? 0);
    this.lockProgress = s.locking
      ? want : damp(this.lockProgress, want, s.lock ? 0.07 : 0.05, dt);
    this.lockPulse = (this.lockPulse + dt * 0.35) % 1;
    this.weaponFlash = Math.max(0, this.weaponFlash - dt);
    this.mended = Math.max(0, this.mended - dt * 1.8);

    this._drawSpeedLines(s, ctx);
    this._drawCandidates(s, ctx);
    if (s.lock) this._drawLock(s, ctx);
    this._drawCrosshair(s, ctx);
    this._drawHits(s, ctx, dt);
    this._drawTelemetry(s, ctx);
    this._drawWeapons(s, ctx);
    this._drawIlls(s, ctx);
    this._drawThreats(s, ctx);
    this._drawMinimap(s, ctx);
    if (s.match) this._drawMatch(s.match, ctx, s.topInset ?? 0);
    if (s.mission) this._drawMission(s.mission, ctx, s.topInset ?? 0);
    if (s.practice) this._drawPractice(s.practice, ctx, s.topInset ?? 0);
    this.offerAt = null;
    if (s.mission?.offer) this._drawOffer(s.mission.offer, ctx, s.player, s.mission.offerLeft);
    // Last, over everything: how close you are to losing is not a detail to
    // be read past other details.
    this._drawVitals(s, ctx, dt);
  }

  /**
   * The arena from above, in the corner.
   *
   * Everything the read-out said about the field was relative to where the
   * camera happened to be pointing: a threat arc on the edge of the screen
   * tells you somebody is off to your left, and nothing at all about where
   * you are, where the cover is, or which way the middle went. On a
   * hundred-and-fifty-metre map with four machines on it, that is most of
   * what a player wants to know.
   *
   * Drawn NOSE-UP, not north-up. The player is a fixed arrow at the middle
   * and the world turns around them, because the question is always "what
   * is in front of me", never "what is north".
   *
   * Nothing here is read from the fight: it is handed the same positions
   * everything else on the read-out uses, and draws them. It cannot affect
   * anything, which is the rule for all of this file.
   */
  _drawMinimap(s, ctx) {
    const arena = s.arena;
    if (!arena || !s.player) return;

    const { touch } = this.glass;
    const R = (touch ? this._kind.map : MAP.size) / 2;
    const margin = touch ? this._kind.margin : MAP.margin;
    // Top right, under whatever the legend is covering. The bottom right
    // already has the telemetry in it, and a dial drawn over six rows of
    // numbers is two things you cannot read instead of one you can.
    const cx = this.w - this._edge('r') - margin - R;
    const cy = Math.max(s.topInset ?? 0, this._edge('t')) + margin + R;
    /**
     * Where the dial ended up, for anything that needs to look at it.
     *
     * Written down rather than worked out again elsewhere: the position
     * depends on the window and on how much of the top is covered, and a
     * second copy of that sum is a second thing to get wrong.
     */
    this.mapAt = { cx, cy, r: R };
    const scale = R / (arena.radius * MAP.reach);

    // Nose-up: turn the world by minus the machine's heading.
    const nose = s.player.body.forward;
    const heading = Math.atan2(nose.x, nose.z);
    const c = Math.cos(heading);
    const sn = Math.sin(heading);
    // Measured along the machine's own two axes: how far to its right, and
    // how far ahead. Forward is (sin, cos), so right is (-cos, sin) - with
    // y up, facing +Z puts +X on the LEFT.
    //
    // It used to turn by a rotation of the wrong handedness, which is right
    // at no heading at all: facing +Z it swapped left and right, and facing
    // +X something twenty metres dead ahead was drawn directly behind.
    const place = (x, z, out) => {
      const dx = x - s.player.position.x;
      const dz = z - s.player.position.z;
      out[0] = cx + (dz * sn - dx * c) * scale;
      out[1] = cy - (dx * sn + dz * c) * scale;
      return out;
    };
    /** A square piece of ground, turned with everything else on the dial. */
    const slab = (x, z, r) => {
      place(x, z, at);
      const w = Math.max(2, r * 2 * scale);
      ctx.fillRect(at[0] - w / 2, at[1] - w / 2, w, w);
    };
    const at = [0, 0];

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 8, 10, 0.58)';
    ctx.fill();
    // Everything below is clipped to the dial, so a piece of cover half off
    // the edge is cut rather than drawn into the middle of the screen.
    ctx.clip();

    // ---- the ground, and where it stops
    ctx.strokeStyle = css(arena.accent, 0.5);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    place(0, 0, at);
    ctx.arc(at[0], at[1], arena.radius * scale, 0, Math.PI * 2);
    ctx.stroke();

    // ---- cover, as it is: a square for a block, sized as it stands
    ctx.fillStyle = css(arena.grid, 0.62);
    for (const [x, z, r] of arena.pillars ?? []) {
      place(x, z, at);
      const w = Math.max(2, r * 2 * scale);
      ctx.fillRect(at[0] - w / 2, at[1] - w / 2, w, w);
    }
    // What is in the air is drawn hollow, so it is not mistaken for a wall.
    /*
     * The decks, and then the ones that travel.
     *
     * Neither was on the map. Platforms have been missing since there were
     * platforms; the movers arrived with nothing drawing them, which made
     * the one piece of cover whose position you cannot predict the one
     * piece the map did not show.
     *
     * Drawn under the standing cover so a pillar on top of a deck still
     * reads as a pillar, and the movers get the accent because "that one
     * will not be there in a moment" is worth saying.
     */
    ctx.fillStyle = css(arena.grid, 0.28);
    for (const [x, , z, r] of s.decks ?? []) slab(x, z, r);
    ctx.fillStyle = css(arena.accent, 0.45);
    for (const [x, z, r] of s.moving ?? []) slab(x, z, r);

    ctx.strokeStyle = css(arena.grid, 0.5);
    ctx.lineWidth = 1;
    for (const [x, , z, r] of arena.floaters ?? []) {
      place(x, z, at);
      const w = Math.max(2, r * 2 * scale);
      ctx.strokeRect(at[0] - w / 2, at[1] - w / 2, w, w);
    }

    // ---- what there is to pick up
    ctx.fillStyle = GOOD;
    for (const { left, at: lies } of s.crystals ?? []) {
      if (left <= 0) continue;
      place(lies.x, lies.z, at);
      ctx.fillRect(at[0] - 1.2, at[1] - 1.2, 2.4, 2.4);
    }

    // ---- the machines
    //
    // In a match, each one in its seat's colour. Four machines could be on
    // the field and the only thing telling them apart was the paint their
    // owners happened to choose, so two people who both liked blue were two
    // blue dots. A lock still overrides it: which one you are aiming at is
    // the more urgent question.
    for (const target of s.targets ?? []) {
      place(target.position.x, target.position.z, at);
      const locked = s.lock?.robot === target;
      const seat = s.match ? (target.seat ?? -1) : -1;
      ctx.fillStyle = locked ? GOLD : (seat >= 0 ? seatColor(seat) : HOT);
      ctx.beginPath();
      ctx.arc(at[0], at[1], locked ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---- and the player, always in the middle, always pointing up
    ctx.fillStyle = s.match ? seatColor(s.match.seat) : ENERGY;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.2, cy + 4.5);
    ctx.lineTo(cx, cy + 2.2);
    ctx.lineTo(cx - 4.2, cy + 4.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();

    // The rim, outside the clip: a hairline all the way round, and two arcs
    // of it lit, open at the top where the machine is facing.
    ctx.strokeStyle = ENERGY;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.6;
    for (const side of [0.12, 0.62]) {
      ctx.beginPath();
      ctx.arc(cx, cy, R + 4, -Math.PI / 2 + side * TAU, -Math.PI / 2 + (side + 0.26) * TAU);
      ctx.stroke();
    }
    ctx.fillStyle = INK;
    shard(ctx, cx, cy - R - 3, 2.4, 6);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /**
   * Who is shooting at you, and from where.
   *
   * The read-out only ever spoke about the machine that was LOCKED. With
   * six of them on the field the other five announced themselves by hitting
   * you, and the arc that says so arrives after the damage does. These are
   * the ones with a trigger down right now — a short list on purpose,
   * because a marker for every opponent is a ring of markers and says
   * nothing.
   */
  _drawThreats(s, ctx) {
    const list = s.threats;
    if (!list?.length || !s.camera) return;
    const cx = this.w / 2;
    const cy = this.eyeY;
    const edge = Math.min(this.w, this.h) * 0.38;

    ctx.save();
    for (const bot of list) {
      if (bot === s.lock?.robot) continue;      // that one already has an arc
      _ndc.copy(bot.position).project(s.camera);
      let x = (_ndc.x * 0.5 + 0.5) * this.w;
      let y = (-_ndc.y * 0.5 + 0.5) * this.h;
      // Behind the camera comes back mirrored, which would point the marker
      // at exactly the wrong side of the screen.
      if (_ndc.z > 1) { x = this.w - x; y = this.h - y; }
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy) || 1;
      const at = Math.min(1, edge / d);
      const px = cx + dx * at;
      const py = cy + dy * at;

      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = HOT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const a = Math.atan2(dy, dx);
      ctx.moveTo(px + Math.cos(a) * 7, py + Math.sin(a) * 7);
      ctx.lineTo(px + Math.cos(a + 2.5) * 7, py + Math.sin(a + 2.5) * 7);
      ctx.lineTo(px + Math.cos(a - 2.5) * 7, py + Math.sin(a - 2.5) * 7);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Where the cards go, and whether there is the width for a row of them. */
  _offerTop(n) {
    const gap = 178;
    // One under another where there is not the width for a row of them.
    const stack = n * gap > this.w;
    // Higher up under two thumbs, and clear of what they are resting on.
    const y = stack ? Math.max(this.h * 0.3, this._edge('t') + 196)
      : this.h * (this.glass.touch ? 0.42 : 0.62);
    return { y, stack, gap };
  }

  /**
   * The choice on the table between waves.
   *
   * Number keys, like the title menu: it exists for three seconds and
   * nobody should have to find it in the key settings.
   */
  _drawOffer(offer, ctx, player = null, time = null) {
    const n = offer.choices.length;
    const { touch } = this.glass;
    const { y, stack, gap } = this._offerTop(n);
    const tall = stack ? 54 : 65;
    const keep = offer.kind === 'upgrade';
    const x0 = this.w / 2 - ((n - 1) * gap) / 2;
    const at = offer.choices.map((_, i) => ({
      x: stack ? this.w / 2 : x0 + i * gap, y: stack ? y + i * 61 : y,
    }));
    this.offerAt = at.map((c) => ({
      x: c.x - 82, y: c.y - 29, w: 164, h: tall,
    }));
    const accent = keep ? GOOD : ENERGY;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = keep ? 0.95 : 0.5;
    ctx.fillStyle = keep ? accent : DIM;
    ctx.font = type(600, 10);
    // Told apart from the ordinary break, because it is not one: this is
    // the only thing in a run that is still there in the next place.
    ctx.fillText(keep ? 'UPGRADE - KEEP ONE FOR THE RUN' : 'CHOOSE ONE', this.w / 2, y - 64);
    // How long there is, under the words that say there is something to do.
    if (time !== null) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = accent;
      const w = 150 * clamp01(time);
      ctx.fillRect(this.w / 2 - w / 2, y - 58, w, 1.5);
    }

    // What the hull is at, in a number, and only here.
    //
    // During a fight the edge of the screen is the right way to know how
    // badly you are doing — it is read without looking away. But choosing
    // between armour and ammunition is not a fight, and it cannot be
    // answered by a feeling: it needs the figure.
    if (player?.maxHp) {
      const left = clamp01(player.hp / player.maxHp);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = left > 0.6 ? GOOD : left > 0.3 ? GOLD : HOT;
      ctx.font = type(700, 15);
      // The figure the garage gives for it, whatever a run makes of that.
      const full = Math.round(player.frame ?? player.maxHp);
      ctx.fillText(`HULL ${Math.round(left * full)} / ${full}`, this.w / 2, y - 38);
    }

    offer.choices.forEach((c, i) => {
      const { x, y: cy } = at[i];
      // A plate behind each: three lines of loose text over a burning arena
      // is nine things to find rather than three.
      cutBox(ctx, x - 82, cy - 29, 164, tall, 11);
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = '#030b0d';
      ctx.fill();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = accent;
      ctx.font = type(700, 15);
      // The number is the key that takes it. Under a thumb there is no key.
      if (!touch) ctx.fillText(`${i + 1}`, x, cy - 12);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = INK;
      ctx.font = type(700, 17);
      ctx.fillText(t(c.label), x, cy + (stack ? -4 : touch ? 4 : 10));
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = DIM;
      ctx.font = type(600, 10);
      ctx.fillText(t(c.note), x, cy + (stack ? 15 : 26));
    });
    ctx.restore();
  }

  /**
   * Your own health, as the EDGE of the screen rather than a number.
   *
   * There used to be nothing at all — the reticle carried an arc for the
   * target's health and the player's own was nowhere, which was survivable
   * only for as long as nothing could shoot back.
   *
   * A number would be correct and useless: it sits somewhere specific, and
   * the whole point is to know how badly you are doing WITHOUT looking away
   * from the fight. The frame darkening and then beating is read out of the
   * corner of the eye, which is the only attention a fight has spare.
   */
  _drawVitals(s, ctx, dt) {
    const p = s.player;
    if (!p || !p.maxHp) return;
    const left = clamp01(p.hp / p.maxHp);
    // Nothing at all while healthy: a permanent red border is a border you
    // stop seeing, and then it cannot warn you of anything.
    const hurt = 1 - Math.min(1, left / VITALS.showBelow);
    if (hurt <= 0.001) return;

    // Red, and only red.
    //
    // It also used to BEAT — all four edges pulsing at up to seven and a
    // half times a second once the hull was under a third. Something that
    // moves takes the eye away from the fight, which is the opposite of
    // what a read-out at the edge of vision is for. How red it is already
    // says how bad it is.
    const depth = Math.min(this.w, this.h) * VITALS.depth;
    const alpha = hurt ** 1.4 * VITALS.alpha;

    for (const [x0, y0, x1, y1] of [
      [0, 0, 0, depth], [0, this.h, 0, this.h - depth],
      [0, 0, depth, 0], [this.w, 0, this.w - depth, 0],
    ]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(255, 58, 48, ${alpha})`);
      g.addColorStop(1, 'rgba(255, 58, 48, 0)');
      ctx.fillStyle = g;
      if (x0 === x1) ctx.fillRect(0, Math.min(y0, y1), this.w, depth);
      else ctx.fillRect(Math.min(x0, x1), 0, depth, this.h);
    }
  }

  /**
   * Everything that says a hit happened: a mark where ours landed, an arc
   * for where theirs came from.
   *
   * Both are drawn in SCREEN space off a world position, so the mark sits on
   * the machine that took it and the arc points at the machine that fired
   * — and both keep working when the thing in question is off screen or
   * behind you, which is precisely when you need to be told.
   */
  _drawHits(s, ctx, dt) {
    const cam = s.camera;
    if (!cam) return;
    const cx = this.w / 2;
    const cy = this.eyeY;

    // ---- ours, landing on them
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.t += dt;
      if (m.t >= m.life) { this.marks.splice(i, 1); continue; }
      const p = this.project(m.world, cam);
      if (p.behind) continue;
      const k = m.t / m.life;
      // Snaps out and fades: the shape carries the weight, the timing
      // carries the impact.
      const r = (10 + m.weight * 18) * (0.35 + k * 0.9);
      ctx.save();
      ctx.globalAlpha = (1 - k) ** 1.5;
      ctx.strokeStyle = m.killed ? '#ff8a6a' : '#ffffff';
      ctx.lineWidth = m.killed ? 3.2 : 2 + m.weight * 2;
      ctx.lineCap = 'round';
      // Four ticks around the point, angled: a cross reads as a reticle, an
      // X reads as a hit.
      const gap = r * 0.42;
      for (let a = 0; a < 4; a++) {
        const ang = Math.PI / 4 + a * (Math.PI / 2);
        const dx = Math.cos(ang);
        const dy = Math.sin(ang);
        ctx.beginPath();
        ctx.moveTo(p.x + dx * gap, p.y + dy * gap);
        ctx.lineTo(p.x + dx * r, p.y + dy * r);
        ctx.stroke();
      }
      if (m.killed) {
        ctx.globalAlpha = (1 - k) ** 2 * 0.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.25, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ---- theirs, landing on us
    for (let i = this.hurts.length - 1; i >= 0; i--) {
      const hrt = this.hurts[i];
      hrt.t += dt;
      if (hrt.t >= hrt.life) { this.hurts.splice(i, 1); continue; }
      const p = this.project(hrt.world, cam);
      // Behind the camera the projection flips, so the bearing has to be
      // turned back round or you get told to look the wrong way.
      const dx = (p.behind ? -1 : 1) * (p.x - cx);
      const dy = (p.behind ? -1 : 1) * (p.y - cy);
      const ang = Math.atan2(dy, dx);
      const k = hrt.t / hrt.life;
      const radius = Math.min(this.w, this.h) * 0.30;
      const half = 0.34;

      ctx.save();
      ctx.globalAlpha = (1 - k) ** 1.6 * (0.4 + hrt.weight * 0.6);
      ctx.strokeStyle = HOT;
      ctx.lineWidth = 3 + hrt.weight * 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, radius * (1 + k * 0.12), ang - half, ang + half);
      ctx.stroke();
      ctx.restore();
    }
  }

  /**
   * The run: which wave, how many are left, the score and the lives.
   *
   * All of it lives along the TOP edge, because everything the player reads
   * while actually fighting — speed, energy, the rack — is already along the
   * bottom, and the middle belongs to the reticle.
   */
  /**
   * The match: the clock, the rounds each side has, and whose fight this is.
   *
   * Across the top middle, where a fighting game puts it, because that is
   * where people already look for it. The clock is the big thing — it is
   * the number that changes what you should be doing when it gets low.
   */
  _drawMatch(m, ctx, inset = 0) {
    const cx = this.w / 2;
    const top = inset + 20;
    ctx.save();
    ctx.textAlign = 'center';

    // The clock.
    const secs = Math.ceil(m.secondsLeft);
    const low = m.phase === 'live' && secs <= 15;
    ctx.font = type(700, 28);
    ctx.fillStyle = low ? WARM : INK;
    ctx.globalAlpha = low ? 0.6 + Math.abs(Math.sin(this.time * 6)) * 0.4 : 0.9;
    const mm = Math.floor(secs / 60);
    const ss = `${secs % 60}`.padStart(2, '0');
    ctx.fillText(`${mm}:${ss}`, cx, top + 24);

    // Rounds won, as pips: a number you can read without reading.
    ctx.globalAlpha = 0.9;
    const n = m.score.length;
    const pip = 7;
    const gap = 5;
    for (let seat = 0; seat < n; seat++) {
      const side = seat === m.seat ? -1 : 1;
      const lane = seat === m.seat ? 0 : Math.max(0, seat - (seat > m.seat ? 1 : 0));
      const baseX = cx + side * (74 + lane * 46);
      for (let i = 0; i < m.wins; i++) {
        const x = baseX + (i - (m.wins - 1) / 2) * (pip + gap);
        shard(ctx, x, top + 16, pip / 2, pip * 0.8);
        ctx.fillStyle = i < m.score[seat] ? seatColor(seat) : '#2a3a48';
        ctx.fill();
      }
      const label = m.names?.[seat] ?? `P${seat + 1}`;
      ctx.font = type(600, 9);
      ctx.globalAlpha = seat === m.watching ? 0.95 : 0.5;
      ctx.fillStyle = seat === m.seat ? seatColor(seat) : INK;
      ctx.fillText(label.slice(0, 10), baseX, top + 34);
    }

    // What the match is doing, when it is not simply running.
    let banner = '';
    if (m.phase === 'ready') banner = `ROUND ${m.round}`;
    else if (m.phase === 'done') {
      banner = m.lastWinner < 0 ? 'DRAW'
        : `${m.names?.[m.lastWinner] ?? `P${m.lastWinner + 1}`} WINS THE ROUND`;
    } else if (m.phase === 'match') {
      banner = m.winner < 0 ? 'DRAW'
        : `${m.names?.[m.winner] ?? `P${m.winner + 1}`} WINS`;
    }
    if (banner) {
      ctx.globalAlpha = 0.95;
      fit(ctx, banner, 700, 22, this.w - 24);
      ctx.fillStyle = GOLD;
      ctx.fillText(banner, cx, this.h * 0.42);
    }

    // Watching somebody else is a thing you must be able to tell you are
    // doing, or the HUD is quietly about a machine that is not yours.
    if (m.spectating) {
      ctx.globalAlpha = 0.8;
      ctx.font = type(600, 11);
      ctx.fillStyle = GOLD;
      ctx.fillText(
        `SPECTATING ${m.names?.[m.watching] ?? `P${m.watching + 1}`}  ←/→`,
        cx, this.glass.touch ? this.h * 0.24 : this.h - 26,
      );
    }
    ctx.restore();
  }

  /**
   * The practice read-out: how long, how many shots, how many landed.
   *
   * The test field is where a machine is checked and it had no way to say
   * whether the check went well — no targets, no clock, no record, no
   * signal that anything had worked. These four numbers are all counted
   * already for the run's aim bonus and were simply never shown anywhere
   * a player could reach without being in a run.
   *
   * Deliberately small and in the same place a run puts its own read-out,
   * because it is the same kind of thing and there is never both.
   */
  _drawPractice(p, ctx, inset = 0) {
    const acc = p.fired > 0 ? Math.round((p.landed / p.fired) * 100) : null;
    ctx.save();
    this._toCorner(ctx, inset);
    ctx.font = type(600, 9);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const sec = Math.max(0, Math.floor(p.seconds));
    const rows = [
      [t('経過'), `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`],
      [t('撃った'), String(p.fired)],
      [t('当てた'), acc === null ? String(p.landed) : `${p.landed}  ${acc}%`],
      [t('落とした'), String(p.downed)],
    ];
    let y = 0;
    for (const [k, v] of rows) {
      ctx.fillStyle = css(0x9cc4c4, 0.62);
      ctx.fillText(k, 22, 26 + y);
      ctx.fillStyle = INK;
      ctx.fillText(v, 22 + 58, 26 + y);
      y += 14;
    }
    ctx.restore();
  }

  /** To the corner the run is read in: under the legend, or past the thumb's button. */
  _toCorner(ctx, inset) {
    if (this.glass.touch) ctx.translate(this._edge('l') + GLASS.corner - 14, this._edge('t') - 8);
    else ctx.translate(0, missionTop(inset));
  }

  _drawMission(m, ctx, inset = 0) {
    // Below the control legend, and all of it in one column.
    //
    // The wave sat top left and the score top right, which put both of them
    // under a panel that spans the screen — and scattered the four things a
    // run IS across two corners. One block, one place to look.
    const pad = 22;
    ctx.save();
    this._toCorner(ctx, inset);
    fadeLine(ctx, pad - 9.5, pad - 6, pad - 9.5, pad + 96, 0x5ff0dc, 0.8);

    // ---- wave and what is left of it, top left
    ctx.textAlign = 'left';
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = DIM;
    ctx.font = type(600, 9);
    // Which rung of the ladder, and how many there are. A run is a walk
    // through the places now, and how far along that walk you are is the
    // thing a player wants to know that the wave number cannot tell them.
    ctx.fillText(m.stages ? `STAGE ${m.stage}/${m.stages}` : 'WAVE', pad, pad + 4);
    // The setting, and how far up its curve the opposition has climbed.
    //
    // A difficulty you cannot see the effect of is a difficulty you argue
    // with rather than answer: ×2.1 says plainly why the same opponent that
    // died in a second now takes four.
    //
    // On a line of its own: it shared one with the lives, and three lit pips
    // sat on top of the end of the word.
    if (m.difficulty) {
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#ffb37a';
      ctx.fillText(`${m.difficulty}  ×${m.power.toFixed(1)}`, pad, pad + 64);
      ctx.fillStyle = DIM;
    }
    // What this run has been given so far.
    (m.taken ?? []).forEach((u, i) => {
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = GOOD;
      ctx.fillText(u.count > 1 ? `${t(u.label)} ×${u.count}` : t(u.label), pad, pad + 82 + i * 13);
      ctx.fillStyle = DIM;
    });
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = INK;
    ctx.font = type(700, 26);
    ctx.fillText(String(m.wave).padStart(2, '0'), pad, pad + 30);

    ctx.font = type(600, 10);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = DIM;
    ctx.fillText('LEFT', pad + 58, pad + 18);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = m.remaining > 0 ? INK : GOOD;
    ctx.font = type(700, 16);
    ctx.fillText(String(m.remaining), pad + 58, pad + 34);

    // ---- score and lives, under the wave rather than across the screen
    //
    // Wide enough for the score a finished run comes to. At 132 the fourth
    // digit was already standing on the number of machines left.
    const { touch, phone, tall } = this.glass;
    const rx = pad + (touch && phone && tall ? 178 : 204);
    // Clear of the weapons, which on glass are up here as well.
    // And of the cards, when there are any: over the words that are over
    // them, which upright is a thin place and wants a thin line.
    const cards = touch && m.offer ? this._offerTop(m.offer.choices.length) : null;
    const by = !cards ? this.h * (touch && tall ? 0.42 : 0.3)
      : cards.stack ? cards.y - 88 : this.h * 0.2;
    ctx.textAlign = 'right';
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = DIM;
    ctx.font = type(600, 9);
    ctx.fillText('SCORE', rx, pad + 4);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = INK;
    ctx.font = type(700, 22);
    ctx.fillText(m.score.toLocaleString('en-US'), rx, pad + 28);

    // Lives are pips rather than a number: how many tries you have left is
    // something to take in at a glance, not to read.
    const pips = Math.max(0, m.lives);
    for (let i = 0; i < Math.max(pips, 3); i++) {
      const on = i < pips;
      ctx.globalAlpha = on ? 0.95 : 0.22;
      ctx.fillStyle = ENERGY;
      ctx.strokeStyle = DIM;
      ctx.lineWidth = 1.2;
      shard(ctx, rx - i * 12 - 4, pad + 43, 3.4, 6);
      if (on) ctx.fill(); else ctx.stroke();
    }

    // Back to the corner of the screen, whatever size the read-out is set
    // to. This used to put the pixel ratio back by hand and leave the size
    // out, so at anything but 100% the banner was the wrong size in the
    // wrong place.
    ctx.restore();
    ctx.save();
    this._drawChain(m, ctx);
    // ---- the banner: what just happened, briefly, where the eyes are
    if (m.banner) {
      const a = clamp01(m.bannerFade ?? 1);
      ctx.textAlign = 'center';
      ctx.globalAlpha = a * 0.95;
      ctx.fillStyle = INK;
      fit(ctx, m.banner, 400, cards?.stack ? 17 : touch && phone ? 25 : 34, this.w - 60);
      ctx.fillText(m.banner, this.w / 2, by);
      // Struck out to both sides as it arrives, and gone with it.
      const half = ctx.measureText(m.banner).width / 2 + 26;
      const run = 60 + 220 * (1 - (1 - a) ** 2);
      const at = by - 12;
      for (const side of [1, -1]) {
        ctx.globalAlpha = a;
        fadeLine(ctx, this.w / 2 + side * half, at, this.w / 2 + side * (half + run), at, 0x5ff0dc, 0.9);
        ctx.fillStyle = ENERGY;
        shard(ctx, this.w / 2 + side * (half - 6), at, 7, 2.4);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * Kills one after another, and how long the next one has.
   *
   * Over the fight rather than in the corner with the score. It lasts six
   * seconds and the whole point of it is to be acted on.
   */
  _drawChain(m, ctx) {
    if (!((m.chain ?? 0) >= 2)) return;
    const beside = this.glass.touch && this.glass.tall;
    const x = this.w * (beside ? 0.26 : 0.5);
    const y = this.h * (beside ? 0.25 : 0.19);
    const left = clamp01(m.chainLeft ?? 0);
    ctx.textAlign = 'center';
    // Goes out rather than off: the last second of it is a warning.
    ctx.globalAlpha = 0.35 + 0.6 * clamp01(left * 4);
    ctx.fillStyle = GOLD;
    ctx.font = type(700, 22);
    ctx.fillText(`${m.chain} CHAIN`, x, y);
    ctx.font = type(600, 10);
    ctx.fillText(`SCORE ×${m.chainWorth.toFixed(2)}`, x, y + 15);
    const w = 120 * left;
    ctx.fillRect(x - w / 2, y + 22, w, 2);
  }

  /**
   * One row per fitted plate: name, magazine, and the reload creeping back.
   * Drawn in each weapon's own bullet colour, so the row you are watching is
   * the one whose tracers you can see.
   */
  _drawWeapons(s, ctx) {
    const list = s.weapons ?? [];
    this.rackAt = null;
    // The cards stand where this does, and they are the question.
    if (!list.length || (this.glass.touch && s.mission?.offer)) return;

    const pad = 22;
    const { touch, phone, tall } = this.glass;
    // Half the width of an upright phone is too much for a list.
    const slim = touch && phone && tall;
    const wide = slim ? 140 : 178;
    const [count, bar] = slim ? [78, 50] : [100, 62];
    const rowH = touch ? this._kind.row : 20;
    const { x, top } = this._rackPlace(pad, list.length, rowH, wide);
    let y = top;
    this.rackAt = list.map((_, i) => ({
      x: x - 8, y: top + i * rowH - rowH / 2 - 4, w: wide + 8, h: rowH,
    }));

    ctx.save();
    ctx.font = type(600, 10);
    ctx.textAlign = 'left';

    for (const w of list) {
      const hex = `#${w.color.toString(16).padStart(6, '0')}`;
      // Only one plate is wired to the trigger; the rest are a menu.
      const on = w.active;
      const fade = on ? 1 : 0.42;

      if (touch) {
        // Something to press looks like it: one line under each of them.
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = INK;
        ctx.fillRect(x - 2, y + rowH / 2 - 5, wide - 6, 1);
      }
      if (on) {
        const g = ctx.createLinearGradient(x, 0, x + wide, 0);
        g.addColorStop(0, css(w.color, 0.42));
        g.addColorStop(1, css(w.color, 0));
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(x, y - rowH / 2 - 3, wide, rowH - 2);
      }

      ctx.globalAlpha = 0.95 * fade;
      ctx.fillStyle = on ? INK : hex;
      shard(ctx, x, y - 4, on ? 3 : 2.2, on ? 10 : 4.5);
      ctx.fill();

      ctx.globalAlpha = (on ? 0.95 : 0.55) * 1;
      ctx.fillStyle = INK;
      if (slim) ctx.fillText(t(w.label), x + 14, y, count - 18);
      else ctx.fillText(t(w.label), x + 18, y);

      if (w.melee) {
        notches(ctx, x + count, y - 6.5, bar, 4, {
          left: w.ammo, max: w.max, frac: w.reloading ? w.reloadFrac : 0,
        }, hex, fade);
      } else if (w.gauge !== null && w.gauge !== undefined) {
        /*
         * A weapon with no magazine, showing what it does have.
         *
         * The weapon system has always published this — "a laser has no
         * magazine, so its bar shows how far from overheating it is" — and
         * this read-out has never once looked at it. So every beam weapon
         * fell through to the rounds branch and printed ` 0 /0` in the
         * colour that means EMPTY, which is exactly what a gun that has run
         * out looks like.
         *
         * Nobody saw it because no machine that shipped carried one. The
         * moment a preset did, it read as the ammo having gone to zero and
         * staying there however many machines you tried.
         */
        const heat = clamp01(w.gauge);
        // Its own colour while there is room, and the warning colour as it
        // runs out — the same reading as a magazine, in the unit this
        // weapon actually spends.
        gauge(ctx, x + count, y - 6.5, bar, 4, heat, heat < 0.25 ? WARM : hex, fade);
      } else if (w.reloading) {
        // The bar IS the wait: no number, just the thing filling back up.
        gauge(ctx, x + count, y - 6.5, bar, 4, w.reloadFrac, hex, fade);
      } else {
        ctx.globalAlpha = 0.95 * fade;
        ctx.fillStyle = w.ammo > 0 ? INK : WARM;
        ctx.fillText(`${w.ammo}`.padStart(2, ' '), x + count, y);
        ctx.globalAlpha = 0.4 * fade;
        ctx.fillText(`/${w.max}`, x + count + 16, y);
      }
      y += rowH;
    }

    // ---- the switch banner, over the middle of the screen where the eyes are
    if (this.weaponFlash > 0 && this.weaponFlashLabel) {
      const a = clamp01(this.weaponFlash / 0.5);
      ctx.globalAlpha = a * 0.9;
      ctx.textAlign = 'center';
      ctx.font = type(700, 15);
      ctx.fillStyle = INK;
      const at = this.h * (touch && tall ? 0.47 : 0.62);
      ctx.fillText(this.weaponFlashLabel, this.w / 2, at);
      ctx.globalAlpha = a * 0.4;
      ctx.font = type(600, 9);
      ctx.fillText('WEAPON', this.w / 2, at - 16);
    }

    ctx.restore();
  }

  /** Bottom left over the gauges; or, under two thumbs, up beside the dial. */
  _rackPlace(pad, n, rowH, wide) {
    if (!this.glass.touch) return { x: pad, top: this.h - pad - 96 - n * rowH };
    const { map, margin } = this._kind;
    const right = this.w - this._edge('r') - margin;
    const under = this._edge('t') + margin + rowH / 2 + 4;
    return this.glass.tall
      ? { x: right - wide + 6, top: under + map + 12 }
      : { x: right - map - 12 - wide, top: under };
  }

  /**
   * What is the matter with your own machine, under the middle of the screen.
   * A dash that will not come is a broken game, unless something says why.
   */
  _drawIlls(s, ctx) {
    const list = illsOf(s.player);
    if (!list.length) return;
    ctx.save();
    ctx.font = type(700, 12);
    const wide = 84;
    list.forEach((ill, i) => {
      const y = this.h * (this.glass.touch && this.glass.tall ? 0.56 : 0.7);
      this._ill(ctx, ill, this.w / 2 + (i - list.length / 2) * wide + 10, y);
    });
    ctx.restore();
  }

  /** One of them: a word in its own colour, and how much of it is left. */
  _ill(ctx, ill, x, y) {
    const hex = `#${ill.color.toString(16).padStart(6, '0')}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = hex;
    ctx.shadowColor = hex;
    ctx.shadowBlur = 8;
    ctx.fillText(t(ill.label), x, y);
    ctx.shadowBlur = 0;
    ctx.fillRect(x, y + 4, Math.min(1, ill.left / 3) * 56, 2);
  }

  // ---------------------------------------------------------- reticle

  _drawCandidates(s, ctx) {
    for (const target of s.targets) {
      if (s.lock && target === s.lock.robot) continue;
      const p = this.project(target.position, s.camera);
      if (p.behind) continue;
      const r = this._screenRadius(target, s.camera, p);
      ctx.save();
      // Its four points and nothing between them: a closed ring round every
      // machine on the field was the busiest thing on the glass.
      const k = Math.max(11, r * 0.72);
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = HOT;
      ctx.lineWidth = 1;
      for (const [ux, uy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const wing = Math.min(7, k * 0.3);
        ctx.beginPath();
        ctx.moveTo(p.x + ux * (k - wing) + uy * wing, p.y + uy * (k - wing) + ux * wing);
        ctx.lineTo(p.x + ux * k, p.y + uy * k);
        ctx.lineTo(p.x + ux * (k - wing) - uy * wing, p.y + uy * (k - wing) - ux * wing);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _screenRadius(target, camera, projected) {
    // Project a point offset by the target radius to get an honest size.
    const edge = target.position.clone().addScaledVector(camera.up, target.radius ?? 1.5);
    const pe = this.project(edge, camera);
    return Math.max(14, Math.hypot(pe.x - projected.x, pe.y - projected.y) * 1.45);
  }

  _drawLock(s, ctx) {
    const target = s.lock.robot;
    const p = this.project(target.position, s.camera);
    if (p.behind) { this._drawOffscreenChevron(s, ctx, target); return; }

    const r = this._screenRadius(target, s.camera, p);
    const prog = this.lockProgress;
    const ease = 1 - Math.pow(1 - prog, 3);

    ctx.save();
    ctx.lineCap = 'round';

    // --- acquisition ring: contracts onto the target, then fades out
    if (prog < 0.995) {
      const rr = lerp(r * 2.6, r, ease);
      ctx.globalAlpha = (1 - ease) * 0.85;
      ctx.strokeStyle = LOCK_COLOR;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr, 0, TAU);
      ctx.stroke();
    }

    // --- the ring, in three pieces, turning. Thin, and lit.
    const spin = this.time * 0.55;
    ctx.globalAlpha = ease;
    ctx.strokeStyle = LOCK_COLOR;
    ctx.lineWidth = 1.35;
    ctx.shadowColor = LOCK_COLOR;
    ctx.shadowBlur = 9;
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, a, a + TAU / 3 - 0.34);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // --- four points closing on it, which is what says LOCKED at a glance:
    // they come in from outside as it is taken and stand there once it is.
    ctx.globalAlpha = ease * 0.95;
    ctx.fillStyle = LOCK_COLOR;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * TAU) / 4;
      const near = r * lerp(2.1, 1.02, ease);
      const c = Math.cos(a);
      const sn = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(p.x + c * near, p.y + sn * near);
      ctx.lineTo(p.x + c * (near + 13) - sn * 2.6, p.y + sn * (near + 13) + c * 2.6);
      ctx.lineTo(p.x + c * (near + 13) + sn * 2.6, p.y + sn * (near + 13) - c * 2.6);
      ctx.closePath();
      ctx.fill();
    }

    // --- a sweeping arc: reads as "tracking", costs one stroke
    ctx.globalAlpha = ease * 0.55;
    ctx.lineWidth = 1.8;
    const sweep = this.lockPulse * TAU;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 1.16, sweep, sweep + 0.9);
    ctx.stroke();

    // --- lead indicator: where the assist actually wants you to shoot
    if (s.lock.aimPoint) {
      const a = this.project(s.lock.aimPoint, s.camera);
      if (!a.behind && Math.hypot(a.x - p.x, a.y - p.y) > 4) {
        ctx.globalAlpha = ease * 0.7;
        ctx.setLineDash([2, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(a.x, a.y);
        ctx.stroke();
        ctx.setLineDash([]);

        shard(ctx, a.x, a.y, 5.5);
        ctx.stroke();
        ctx.fillStyle = LOCK_COLOR;
        ctx.globalAlpha = ease * 0.35;
        ctx.fill();
      }
    }

    // --- range readout, hung off the circle
    ctx.globalAlpha = ease * 0.85;
    ctx.fillStyle = LOCK_COLOR;
    ctx.font = type(500, 11);
    ctx.textAlign = 'left';
    const range = s.telemetry.range;
    if (Number.isFinite(range)) {
      ctx.fillText(`${range.toFixed(1)}m`, p.x + r * 1.16 + 10, p.y - 3);
      const closing = s.telemetry.closing;
      ctx.globalAlpha = ease * 0.5;
      ctx.fillText(`${closing >= 0 ? '-' : '+'}${Math.abs(closing).toFixed(1)}`, p.x + r * 1.16 + 10, p.y + 10);
    }

    // --- what it is holding, if the arena sent it: in a run each of them may
    // turn up with either of two, and which one decides what to do about it.
    const holds = target.presetKey ? target.weapons?.active?.meta : null;
    if (holds) {
      ctx.globalAlpha = ease * 0.85;
      ctx.font = type(600, 10);
      ctx.fillText(holds.en ?? holds.label, p.x + r * 1.16 + 10, p.y + 25);
    }

    // --- and what is the matter with it, under that
    const under = holds ? 42 : 27;
    illsOf(target).forEach((ill, i) => {
      ctx.globalAlpha = ease * 0.95;
      this._ill(ctx, ill, p.x + r * 1.16 + 10, p.y + under + i * 16);
    });

    // --- health arc on the target
    if (target.maxHp) {
      const frac = clamp01(target.hp / target.maxHp);
      ctx.globalAlpha = ease * 0.8;
      ctx.strokeStyle = frac > 0.35 ? LOCK_COLOR : HOT;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.3, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * frac);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawOffscreenChevron(s, ctx, target) {
    const v = target.position.clone().sub(s.camera.position);
    const right = _right.crossVectors(s.camera.up, v).normalize();
    const cx = this.w / 2, cy = this.eyeY;
    const side = -Math.sign(right.x) || 1;
    const x = cx + side * this.w * 0.34;
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = LOCK_COLOR;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, cy, 13, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - side * 4, cy - 6);
    ctx.lineTo(x + side * 5, cy);
    ctx.lineTo(x - side * 4, cy + 6);
    ctx.stroke();
    ctx.restore();
  }

  _drawCrosshair(s, ctx) {
    const cx = this.w / 2, cy = this.eyeY;
    const tel = s.telemetry;
    ctx.save();
    // Drawn dark first, then light on top.
    //
    // A one-pixel pale ring on a pale background is not a reticle, and the
    // background it most often has is the machine's own glowing core, which
    // sits exactly there. The dark ring underneath means the outline holds
    // against anything.
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = '#04080d';
    ctx.lineWidth = 3;
    shard(ctx, cx, cy, 4);
    ctx.stroke();

    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    shard(ctx, cx, cy, 4);
    ctx.stroke();

    // thrust arc around the crosshair — the machine's actual output
    if (tel.thrust > 0.02) {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = tel.layer.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, -Math.PI * 0.5, -Math.PI * 0.5 + TAU * clamp01(tel.thrust));
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawSpeedLines(s, ctx) {
    // The shader owns the real speed lines; this is the horizon tell.
    // Off entirely for somebody who asked for less motion: it is the only
    // thing on the read-out that exists to convey movement and nothing else.
    if (this.speedLines === false) return;
    const tel = s.telemetry;
    // Across the ground, not through the air. Streaming lines while a
    // machine drops straight down told the player they were moving fast
    // when they were not moving at all.
    const across = tel.planarSpeed ?? tel.speed;
    if (across < 22) return;
    // A breath of it. At a fifth, a machine at full speed was flying through
    // green fog, and full speed is most of a fight.
    const a = clamp01((across - 22) / 40) * 0.07;
    const g = ctx.createRadialGradient(
      this.w / 2, this.eyeY, this.h * 0.25, this.w / 2, this.eyeY, this.h * 0.75,
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(110,240,225,${a})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
  }

  // ---------------------------------------------------------- telemetry

  _drawTelemetry(s, ctx) {
    const tel = s.telemetry;
    const pad = 22;
    const { touch, tall } = this.glass;
    const bottom = this.h - (touch ? this._edge('b') + this._kind.foot : pad);

    ctx.save();
    ctx.font = type(600, 10);
    ctx.textAlign = 'left';

    // ---- ABC layer badge
    const bx = !touch ? pad : tall ? this._edge('l') + 16 : this.w * 0.47 - 116;
    const by = bottom - 74;
    this.badgeAt = {
      x: bx - 4, y: by - 4, w: 50, h: 58, next: ('ABC'.indexOf(tel.layer.key) + 1) % 3,
    };
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = tel.layer.color;
    ctx.fillStyle = tel.layer.color;
    ctx.lineWidth = 1.2;
    cutBox(ctx, bx + 0.5, by + 0.5, 40, 40, 9);
    ctx.stroke();
    ctx.globalAlpha = 0.13;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = type(400, 22);
    ctx.textAlign = 'center';
    ctx.fillText(tel.layer.key, bx + 20, by + 28);
    ctx.font = type(600, 9);
    ctx.globalAlpha = 0.65;
    ctx.fillText(t(tel.layer.label), bx + 20, by + 50);

    // ---- speed
    ctx.textAlign = 'left';
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = INK;
    ctx.font = type(400, 30);
    // The same number the speed lines use: a speedometer that counts a
    // fall is a speedometer nobody can trust.
    const shown = tel.planarSpeed ?? tel.speed;
    ctx.fillText(shown.toFixed(1), bx + 56, by + 30);
    // Measured in the font it was drawn in. It was measured in the next one
    // and doubled, which put the unit on top of the last digit.
    const past = ctx.measureText(shown.toFixed(1)).width;
    ctx.font = type(600, 9);
    ctx.globalAlpha = 0.5;
    ctx.fillText('m/s', bx + 56 + past + 5, by + 30);

    // ---- energy bar
    //
    // As long as the tank is big. A machine carrying tanks holds more, and a
    // gauge that is always the same width says the opposite — it would look
    // like the fuel simply drains more slowly for no reason.
    const ex = bx + 60;
    const ey = by + 40;
    // And never under a thumb.
    const room = !touch ? Infinity
      : this.w - ex - this._edge('r') - (tall ? 14 : this.glass.phone ? 200 : 250);
    gauge(ctx, ex, ey, Math.min(room, 172 * Math.min(2, tel.energyCapacity ?? 1)), 5, tel.energy,
      tel.energy > 0.3 ? ENERGY : WARM);
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = INK;
    ctx.font = type(600, 9);
    ctx.fillText('EN', ex - 4, ey + 16);

    // ---- and the hull, thinner, over it
    //
    // The edge of the screen says how badly it is going without being looked
    // at, and only below sixty per cent. This is for the other question, the
    // one asked between fights: how much of it is left.
    const p = s.player;
    if (p?.maxHp) {
      const left = clamp01(p.hp / p.maxHp);
      const back = this.mended;
      gauge(ctx, ex + 3, ey - 4.5, 172, 2.5 + back * 2.5, left,
        back > 0.05 ? GOOD : left > 0.6 ? INK : left > 0.3 ? GOLD : HOT);
    }

    // ---- right-hand diagnostics
    ctx.textAlign = 'right';
    const rx = this.w - pad;
    // Under the right thumb, on glass, and nobody tunes a machine with a thumb.
    const rows = touch ? [] : this.debugRows(s);
    ctx.font = type(600, 10);
    rows.forEach(([k, v], i) => {
      const y = bottom - (rows.length - 1 - i) * 15;
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = DIM;
      ctx.fillText(k, rx - 58, y);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = INK;
      ctx.fillText(v, rx, y);
    });

    ctx.restore();
  }
}
