// Score of a perfect guess
export const MAX_SCORE = 5000;
// Distance (in % of the plan) at which the score drops to ~37% of MAX_SCORE
export const DISTANCE_SCALE = 10;

/** Euclidean distance between two positions, in % of the plan. */
export function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Compares a guess with the spot of the round. A guess on another floor is
 * worth 0 and has no distance: the two plans cannot be compared.
 */
export function scoreGuess({ guessFloor, guessPosition, spotFloor, spotPosition }) {
  if (String(guessFloor) !== String(spotFloor)) {
    return { distance: null, score: 0 };
  }
  const distance = distanceBetween(guessPosition, spotPosition);
  const score = Math.round(MAX_SCORE * Math.exp(-distance / DISTANCE_SCALE));
  return { distance, score };
}
