// RNG for casino games. An rng is { u32(), next(), int(n), shuffle(arr) }; every game takes one.
const M = 4294967296;

function wrap(u32) {
  const int = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > M) throw new RangeError('int(n): n must be an integer in 1..2^32');
    const lim = M - (M % n); // rejection sampling: no modulo bias
    let x;
    do x = u32(); while (x >= lim);
    return x % n;
  };
  return {
    u32,
    next: () => u32() / M,
    int,
    shuffle(a) { // Fisher-Yates, in place, returns a
      for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    },
  };
}

/** Seeded deterministic PRNG (mulberry32) for tests; no seed -> crypto-backed default. */
export function makeRng(seed) {
  if (seed === undefined) return defaultRng;
  let s = seed >>> 0;
  return wrap(() => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  });
}

const buf = new Uint32Array(1);
const c = globalThis.crypto;
export const defaultRng = wrap(() =>
  c && c.getRandomValues ? c.getRandomValues(buf)[0] : Math.floor(Math.random() * M)); // fallback only if no crypto
