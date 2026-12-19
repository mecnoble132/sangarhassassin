// Small shared helpers: seeded random numbers, tileable noise, math.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const fract = (x) => x - Math.floor(x);
// Frame-rate independent exponential smoothing.
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export function dampAngle(a, b, lambda, dt) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-lambda * dt));
}
export function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ---------- Periodic gradient noise (tileable) ----------
const PERM = new Uint8Array(512);
const GRAD = new Float32Array(256 * 2);
(function initNoise() {
  const r = mulberry32(1337);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = r() * Math.PI * 2;
    GRAD[i * 2] = Math.cos(a);
    GRAD[i * 2 + 1] = Math.sin(a);
  }
})();

function mod(a, n) { return ((a % n) + n) % n; }

// 2D gradient noise with period (px, py) in lattice units. Returns roughly -1..1.
export function pnoise2(x, y, px = 256, py = 256, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = mod(xi, px), x1 = mod(xi + 1, px);
  const y0 = mod(yi, py), y1 = mod(yi + 1, py);
  const s = seed & 255;
  const h00 = PERM[PERM[(x0 + s) & 255] + (y0 & 255)];
  const h10 = PERM[PERM[(x1 + s) & 255] + (y0 & 255)];
  const h01 = PERM[PERM[(x0 + s) & 255] + (y1 & 255)];
  const h11 = PERM[PERM[(x1 + s) & 255] + (y1 & 255)];
  const n00 = GRAD[h00 * 2] * xf + GRAD[h00 * 2 + 1] * yf;
  const n10 = GRAD[h10 * 2] * (xf - 1) + GRAD[h10 * 2 + 1] * yf;
  const n01 = GRAD[h01 * 2] * xf + GRAD[h01 * 2 + 1] * (yf - 1);
  const n11 = GRAD[h11 * 2] * (xf - 1) + GRAD[h11 * 2 + 1] * (yf - 1);
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = n00 + (n10 - n00) * u;
  const b = n01 + (n11 - n01) * u;
  return (a + (b - a) * v) * 1.414;
}

// Tileable fBm over the unit square: u,v in [0,1), base frequency f (integer).
export function tfbm(u, v, f, oct = 4, seed = 0, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, fr = f;
  for (let o = 0; o < oct; o++) {
    sum += pnoise2(u * fr, v * fr, fr, fr, seed + o * 17) * amp;
    norm += amp;
    amp *= gain;
    fr *= 2;
  }
  return sum / norm;
}

// Non-tiling value used for world-space props.
export function noise2(x, y, seed = 0) { return pnoise2(x, y, 256, 256, seed); }

export function fbm2(x, y, oct = 4, seed = 0) {
  let s = 0, a = 1, n = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    s += noise2(x * f, y * f, seed + o * 31) * a;
    n += a; a *= 0.5; f *= 2;
  }
  return s / n;
}

// Simple 1D noise for flicker etc.
export function noise1(t, seed = 0) { return pnoise2(t, seed * 7.31 + 0.5, 4096, 256, seed); }

// Tileable cellular (Worley) noise on unit square with n cells per side.
export function makeCells(n, rnd) {
  const pts = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      pts[(j * n + i) * 2] = (i + rnd()) / n;
      pts[(j * n + i) * 2 + 1] = (j + rnd()) / n;
    }
  return { n, pts };
}
// Returns [f1, f2, cellId]
export function worley(cells, u, v, out) {
  const { n, pts } = cells;
  const ci = Math.floor(u * n), cj = Math.floor(v * n);
  let f1 = 9, f2 = 9, id = 0;
  for (let dj = -1; dj <= 1; dj++)
    for (let di = -1; di <= 1; di++) {
      const ii = mod(ci + di, n), jj = mod(cj + dj, n);
      const k = jj * n + ii;
      let px = pts[k * 2] + Math.floor((ci + di) / n) * 1 - (ii !== ci + di ? 0 : 0);
      let py = pts[k * 2 + 1];
      // wrap offsets
      px = pts[k * 2] + (ci + di - ii) / n;
      py = pts[k * 2 + 1] + (cj + dj - jj) / n;
      const dx = px - u, dy = py - v;
      const d = Math.sqrt(dx * dx + dy * dy) * n;
      if (d < f1) { f2 = f1; f1 = d; id = k; } else if (d < f2) f2 = d;
    }
  out[0] = f1; out[1] = f2; out[2] = id;
  return out;
}
