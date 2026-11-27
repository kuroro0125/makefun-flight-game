// rng.js — deterministic seeded random numbers for SKYWARD RINGS.
//
// Every mission, terrain feature and cloud placement derives from one seed,
// so a ?scene= preview renders identically on every load. The generator is
// a small integer-hash stream (mulberry32 family): fast, deterministic and
// good enough for terrain decoration.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick an element from an array with the seeded stream.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// Random value in [min, max).
export function range(rng, min, max) {
  return min + rng() * (max - min);
}
