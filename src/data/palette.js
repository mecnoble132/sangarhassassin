import * as THREE from 'three';

// The palette (AAA-ROADMAP.md section 3.2): every albedo in the game comes from these families, so code-built
// walls, sculpted hands, people and far stand-ins read as one place. sRGB hex. The mood of a mission is
// carried by its light (data/lighting.js), never by changing these.
export const PALETTE = {
  // architecture: lit albedo, and the shade variant
  stoneRed: 0xa65f44, stoneRedShade: 0x8c4e38,       // red sandstone walls, bastions, the palace precinct
  stoneBuff: 0xc9a27a, stoneBuffShade: 0xae8962,     // carved stone: jharokhas, brackets, arches, chhatris
  plasterLime: 0xe2d2b6, plasterLimeShade: 0xcdbb9c, // lime-washed houses
  plasterOchre: 0xd6a867, plasterOchreShade: 0xbd8f52, // bazaar house fronts
  plasterIndigo: 0x7d8db0,                           // a rare accent wash
  marbleWhite: 0xede6da,
  woodTeak: 0x7a5a3e, woodDark: 0x4a3324,
  terracotta: 0xa85a3a,
  groundEarth: 0xb08a64, groundPaving: 0xa88068,
  // dyes (cloth): a lane uses at most three of these plus muslin
  indigo: 0x2f3a6b, madder: 0x8e2a22, saffron: 0xd98a1e, turmeric: 0xd9a92a, leaf: 0x4f6b3a,
  muslin: 0xe8e0cf, plum: 0x5a2e48, rose: 0xc8607a,
  // skin: one shader for everyone; Azar's hands, and the range the city's people span
  skinAzar: 0xa97c5e, skinDark: 0x7a5038, skinLight: 0xc4a08a,
  // metals and accents, foliage
  brass: 0xc89b4a, iron: 0x3d3833, goldLeaf: 0xd4a84e, silver: 0xc9ccd2,
  neem: 0x4e6a34, neemShade: 0x33482a, dryGrass: 0xb79c62,
};

/** The colours a far stand-in may take: architecture (lit and shade), ground, accents. */
const ARCH = [0xa65f44, 0x8c4e38, 0xc9a27a, 0xae8962, 0xe2d2b6, 0xcdbb9c, 0xd6a867, 0xbd8f52, 0x7d8db0, 0x66779c,
  0xede6da, 0xd8cfc0, 0x7a5a3e, 0x5e4430, 0x4a3324, 0xa85a3a, 0xb08a64, 0xa88068, 0xd4a84e, 0x3d3833, 0x4e6a34];

function nearest(hex, list) {
  const c = rgb(hex);
  let best = list[0], bd = Infinity;
  for (const d of list) {
    const e = rgb(d), dist = (c[0] - e[0]) ** 2 * 0.3 + (c[1] - e[1]) ** 2 * 0.59 + (c[2] - e[2]) ** 2 * 0.11;
    if (dist < bd) { bd = dist; best = d; }
  }
  return best;
}

/** The architecture token nearest a colour: far stand-ins use these, so they match the near chunks (A15 #4). */
export const archToken = (hex) => nearest(hex, ARCH);

export const DYES = ['indigo', 'madder', 'saffron', 'turmeric', 'leaf', 'muslin', 'plum', 'rose'].map((k) => PALETTE[k]);

/** [r, g, b] 0–255 of a hex colour. */
export const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

/**
 * Pull a colour part of the way (amount 0–1) towards the nearest dye, by hue and brightness: printed cloth keeps
 * its variety of pattern but its colours come from one family.
 */
export function towardDye(hex, amount = 0.6) {
  const c = rgb(hex), e = rgb(nearest(hex, DYES));
  const m = c.map((v, i) => Math.round(v + (e[i] - v) * amount));
  return (m[0] << 16) | (m[1] << 8) | m[2];
}

/** towardDye for an [r, g, b] (0–255) colour. */
export function dyeRGB(c, amount = 0.6) {
  return rgb(towardDye((c[0] << 16) | (c[1] << 8) | c[2], amount));
}

/** Scale a set of [r, g, b] (0–255) so their mean lands on a palette colour (keeps their spread). */
export function onToken(cols, token) {
  const t = rgb(token), n = cols.length;
  const mean = [0, 1, 2].map((i) => cols.reduce((s, c) => s + c[i], 0) / n);
  return cols.map((c) => c.map((v, i) => Math.min(255, Math.round(v * t[i] / mean[i]))));
}

/**
 * The material colour that, over a generated texture set (its .mean, linear), makes the surface's average albedo
 * the palette token: the texture keeps its pattern, the token sets its colour.
 */
export function tintOver(token, set) {
  const t = new THREE.Color(token), m = set?.mean;
  if (!m) return t;
  return new THREE.Color(t.r / Math.max(m[0], 1e-3), t.g / Math.max(m[1], 1e-3), t.b / Math.max(m[2], 1e-3));
}
