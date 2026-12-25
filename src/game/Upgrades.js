// ============================================================
//  Upgrades : what a run makes of the machine you brought.
//
//  Every break in a run used to offer the same three things — armour,
//  ammunition, a life — from the first wave to the twentieth. All three give
//  back something you lost; none of them changes how the next wave is
//  fought. So the machine that walked onto stage seven was the machine that
//  left the bench, and one run was the last one with the waves reshuffled.
//
//  At the end of a stage you now take one thing and KEEP it. Which three are
//  on the table comes out of the run's own seed, and only things this
//  machine can use are ever put there: a quicker trigger is not a choice for
//  something that only carries a blade.
//
//  Numbers only, like the table of weapons: what each one does is a figure
//  the machine or its rack reads (see `Robot.setPerks`), so nothing here has
//  to know how a gun works.
// ============================================================

/** A machine that has been given nothing. */
export const NO_PERKS = Object.freeze({
  /** What its shots, beams and blades are worth. */
  damage: 1,
  /** How long an empty magazine takes, and how fast the trigger cycles. */
  reload: 1,
  rate: 1,
  /** How much a magazine holds; for a beam, how long before it is too hot. */
  rounds: 1,
  hull: 1,
  energy: 1,
  /** Share of the hull given back for each one put down. */
  salvage: 0,
  /** How hard a wreck goes off, as a share of the hull it had. */
  volatile: 0,
});

const hasGun = (p) => slots(p).some((s) => s.meta?.speed);
const hasBeam = (p) => slots(p).some((s) => s.meta?.beam);
const hasBlade = (p) => slots(p).some((s) => s.meta?.combo);
const slots = (p) => p?.weapons?.slots ?? [];
/** Anything that runs out and comes back. A shield is not worth offering for. */
const runsOut = (p) => hasGun(p) || hasBeam(p) || hasBlade(p);

/**
 * `most` is how many times one can be taken. Past three or four of the same
 * thing a run stops being a machine and becomes a number.
 */
export const UPGRADES = [
  {
    id: 'overcharge', label: 'OVERCHARGE', note: '+15% DAMAGE', most: 4,
    blurb: '与えるダメージが上がる',
    add: (k) => { k.damage += 0.15; },
  },
  {
    id: 'loader', label: 'FAST LOADER', note: '-20% RELOAD TIME', most: 3,
    blurb: '撃ち切ったあとの装填が速くなる',
    fits: runsOut,
    add: (k) => { k.reload *= 0.8; },
  },
  {
    id: 'trigger', label: 'HAIR TRIGGER', note: '+18% FIRE RATE', most: 3,
    blurb: '連射が速くなる',
    fits: hasGun,
    add: (k) => { k.rate += 0.18; },
  },
  {
    id: 'magazine', label: 'DEEP MAGAZINE', note: '+35% ROUNDS', most: 3,
    blurb: '弾倉が増える。ビームは長く照射できる',
    fits: runsOut,
    add: (k) => { k.rounds += 0.35; },
  },
  {
    id: 'plate', label: 'THICK PLATE', note: '+20% HULL', most: 4,
    blurb: '装甲が増える',
    add: (k) => { k.hull += 0.2; },
  },
  {
    id: 'cell', label: 'RESERVE CELL', note: '+30% ENERGY', most: 3,
    blurb: 'EN が長持ちする',
    add: (k) => { k.energy += 0.3; },
  },
  {
    id: 'salvage', label: 'SALVAGE', note: '+6% HULL PER KILL', most: 3,
    blurb: '1機倒すごとに装甲が戻る',
    add: (k) => { k.salvage += 0.06; },
  },
  {
    id: 'volatile', label: 'VOLATILE', note: 'WRECKS EXPLODE', most: 2,
    blurb: '倒した敵が爆発し、近くの敵を巻き込む',
    add: (k) => { k.volatile += 0.35; },
  },
];

const BY_ID = new Map(UPGRADES.map((u) => [u.id, u]));

/** What a list of things taken comes to, in the order they were taken. */
export function perksOf(taken) {
  const k = { ...NO_PERKS };
  for (const id of taken) BY_ID.get(id)?.add(k);
  return k;
}

/** The list as the read-out shows it: each once, with how many. */
export function tally(taken) {
  const out = [];
  for (const id of taken) {
    const row = out.find((r) => r.id === id);
    if (row) row.count += 1;
    else out.push({ id, label: BY_ID.get(id)?.label ?? id, count: 1 });
  }
  return out;
}

/**
 * Draw up to `n` different ones this machine could use and has not had
 * enough of.
 *
 * @param {import('../core/Random.js').Random} rng the RUN's generator, so a
 *   replayed seed offers the same three
 */
export function drawUpgrades(rng, player, taken, n = 3) {
  const open = UPGRADES.filter((u) => (
    (!u.fits || u.fits(player)) && taken.filter((id) => id === u.id).length < u.most
  ));
  const out = [];
  while (open.length && out.length < n) out.push(...open.splice(rng.next() % open.length, 1));
  return out;
}
