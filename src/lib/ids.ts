/**
 * A 32-hex-digit id for one attempt at a write, sent so a retry after a lost answer cannot post the
 * same thing twice (the credit settlement's `sourceKey`: inventory-api returns the entry it already
 * has for a key it has seen). Not a secret, so `Math.random` is enough.
 */
export function attemptId(
  random: () => number = Math.random,
  now: () => number = Date.now,
): string {
  const time = now().toString(16).padStart(12, '0').slice(-12);
  let rest = '';
  while (rest.length < 20) {
    rest += Math.floor(random() * 16).toString(16);
  }
  return `${time}${rest}`;
}
