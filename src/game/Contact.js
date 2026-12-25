import { clamp01 } from '../zmf/math.js';

// ============================================================
//  Contact : two machines are not in the same place.
//
//  They were. Nothing in the game knew about more than one machine at a
//  time, so running at somebody you had locked ended inside them: measured,
//  half a metre from the middle of them and going round it at twenty-nine
//  metres a second, for as long as the stick was held. Up close is where a
//  blade is used, and it is the one place nothing had a shape.
//
//  Pressed apart rather than stopped dead, over a few steps and the lighter
//  one further. The standing column a round has to cross is the one that
//  counts here too: anything wider and machines bump into air.
// ============================================================

/** How much of the two of them touching is allowed before they press. */
const GIVE = 0.92;
/** How much of what is left is put right in one step. */
const FIRM = 0.3;

const high = (r) => (r.hitHalfHeight ?? 0) + (r.hitRadius ?? r.radius);

/**
 * @param {Array} machines  in an order every client agrees on
 */
export function pressApart(machines) {
  for (let i = 0; i < machines.length; i++) {
    const a = machines[i];
    if (!a?.alive) continue;
    for (let j = i + 1; j < machines.length; j++) {
      const b = machines[j];
      if (!b?.alive) continue;
      const least = (a.hitRadius + b.hitRadius) * GIVE;
      let x = b.position.x - a.position.x;
      let z = b.position.z - a.position.z;
      let flat = Math.hypot(x, z);
      if (flat >= least) continue;
      if (Math.abs(b.position.y - a.position.y) > (high(a) + high(b)) * 0.8) continue;
      if (flat < 1e-3) { x = a.body.forward.x; z = a.body.forward.z; flat = Math.hypot(x, z) || 1; }
      x /= flat;
      z /= flat;
      const heavy = (r) => 0.35 + (r.stats?.weightClass ?? 0);
      const mine = clamp01(heavy(b) / (heavy(a) + heavy(b)));
      const by = (least - Math.min(flat, least)) * FIRM;
      a.position.x -= x * by * mine;
      a.position.z -= z * by * mine;
      b.position.x += x * by * (1 - mine);
      b.position.z += z * by * (1 - mine);
      // And neither goes on into the other. Only that much is taken: one
      // sliding past keeps all of its speed but the part that was not past.
      const closing = (a.velocity.x - b.velocity.x) * x + (a.velocity.z - b.velocity.z) * z;
      if (closing <= 0) continue;
      a.velocity.x -= x * closing * mine;
      a.velocity.z -= z * closing * mine;
      b.velocity.x += x * closing * (1 - mine);
      b.velocity.z += z * closing * (1 - mine);
    }
  }
}
