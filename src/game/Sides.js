/**
 * Are these two on the same side?
 *
 * Only ever true when BOTH of them say which side they are on. Anything
 * without an answer — a stand-in, a wreck, a test dummy — is fair game,
 * which is the safe way round: a shot that fails to hit is a bug you can
 * see, and a shot that hits its own team is a bug you cannot.
 */
export function sameSide(owner, target) {
  return owner != null
    && owner.side !== undefined && target.side !== undefined
    && owner.side === target.side;
}
