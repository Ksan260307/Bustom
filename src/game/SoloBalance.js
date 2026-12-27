// ============================================================
//  What a fight against the computer is allowed to change.
//
//  There are two games here with one set of machines in them. Between people
//  everything has to come out even, so what a weapon does and what a machine
//  can take are in the tables both sides read (constants.js, Arms.js,
//  Plates.js), and `balanceStamp` keeps two that disagree from meeting.
//
//  A run is one machine against forty, and what is fair there is something
//  else. Whatever is only true of a run goes HERE, and nothing between people
//  reads this file: turning a run up or down must never be able to move a
//  match, nor the other way about. If a number is wanted for one of the two
//  it does not belong in the tables they share.
//
//  - `hull` is how many times over the machine you brought can take what it
//    could take in a match. Only that. What rocks it, what throws it and how
//    hard the picture shakes go on being measured against the machine as it
//    was built (see `Robot.setStout`), or being shot would stop being
//    anything that happens to you.
//
//  - `crystals` are what comes out of one that has been put down: a share of
//    your whole hull, from every so many of them, and more from one that
//    leads. Only where a run is for learning a machine rather than for being
//    beaten by. `null` is none.
// ============================================================

export const SOLO_BALANCE = {
  easy: { hull: 6, crystals: { every: 1, heals: 0.1, ace: 0.3 } },
  normal: { hull: 5, crystals: { every: 3, heals: 0.08, ace: 0.2 } },
  hard: { hull: 4, crystals: null },
  superhard: { hull: 3, crystals: null },
  hell: { hull: 2, crystals: null },
};
