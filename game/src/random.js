// A small seeded random number generator (mulberry32): the same seed gives the same star
// system, which is what makes the screenshot scenes repeatable.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A number between `min` (inclusive) and `max` (exclusive) from the seeded generator. */
export function randomRange(random, min, max) {
  return min + random() * (max - min);
}

/** An integer between `min` and `max` (both inclusive) from the seeded generator. */
export function randomInt(random, min, max) {
  return Math.floor(randomRange(random, min, max + 1));
}
