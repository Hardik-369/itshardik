/**
 * Deterministic seeded noise helpers for Deccan basalt terrain,
 * floating island strata, debris shards, and procedural rock textures.
 */

export function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(Math.floor(x), 374761393) + Math.imul(Math.floor(y), 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function hash3(x: number, y: number, z: number, seed = 1337): number {
  let n =
    Math.imul(Math.floor(x), 374761393) +
    Math.imul(Math.floor(y), 668265263) +
    Math.imul(Math.floor(z), 2147483647) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function valueNoise2D(x: number, y: number, seed = 1337): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = fade(xf);
  const v = fade(yf);

  const aa = hash2(xi, yi, seed);
  const ba = hash2(xi + 1, yi, seed);
  const ab = hash2(xi, yi + 1, seed);
  const bb = hash2(xi + 1, yi + 1, seed);

  return lerp(lerp(aa, ba, u), lerp(ab, bb, u), v) * 2 - 1;
}

export function valueNoise3D(x: number, y: number, z: number, seed = 1337): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const w = fade(z - zi);

  const c000 = hash3(xi, yi, zi, seed);
  const c100 = hash3(xi + 1, yi, zi, seed);
  const c010 = hash3(xi, yi + 1, zi, seed);
  const c110 = hash3(xi + 1, yi + 1, zi, seed);
  const c001 = hash3(xi, yi, zi + 1, seed);
  const c101 = hash3(xi + 1, yi, zi + 1, seed);
  const c011 = hash3(xi, yi + 1, zi + 1, seed);
  const c111 = hash3(xi + 1, yi + 1, zi + 1, seed);

  const x00 = lerp(c000, c100, u);
  const x10 = lerp(c010, c110, u);
  const x01 = lerp(c001, c101, u);
  const x11 = lerp(c011, c111, u);

  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w) * 2 - 1;
}

export function fbm2D(
  x: number,
  y: number,
  octaves = 5,
  lacunarity = 2.04,
  gain = 0.48,
  seed = 1337,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq, seed + i * 97);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

/**
 * Multi-octave ridged multifractal noise [0..1] suitable for sharp basalt crags and escarpments.
 */
export function ridgedFbm2D(
  x: number,
  y: number,
  octaves = 5,
  lacunarity = 2.1,
  gain = 0.5,
  seed = 4201,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(valueNoise2D(x * freq, y * freq, seed + i * 131));
    n = n * n * weight;
    weight = Math.min(1, Math.max(0.2, n * 1.65));
    sum += n * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

/**
 * Soft-edged geological terrace quantizer producing flat basalt ledges with steep fractured risers.
 */
export function terraceSteps(h: number, stepHeight: number, sharpness = 0.24): number {
  const scaled = h / stepHeight;
  const idx = Math.floor(scaled);
  const f = scaled - idx;
  // Hold flat on the first portion of the step, then transition steeply up to the next ledge
  const t = Math.min(1, Math.max(0, (f - (1 - sharpness)) / sharpness));
  const eased = t * t * (3 - 2 * t);
  return (idx + eased) * stepHeight;
}
