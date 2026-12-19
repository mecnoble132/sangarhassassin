// Trim sheet (AAA-ROADMAP.md Phase 3, task 3; A10): the narrow horizontal stone pieces of a building (string
// courses, sills, lintels, cornices, parapets, plinths) take their upright faces from one sheet of carved rows
// (textures.js genTrim) instead of a slice of the wall's blocks, so a plain box reads as a moulding. Only the
// texture coordinates and the material of those faces change: the shape, the colliders and the vertex count
// stay as they are. Tops and undersides keep the wall's stone.
//
// Which row a piece gets follows from its height. Thin pieces, which is what every hold is (sills, floor bands,
// cornices: climb-quarter.js), get plain mouldings; carving goes to the taller ones, which are never holds, so
// ornament doesn't blur "a pale worn lip means hang here".
//
// A material takes part if it has a trim form (withTrim, below). It is its family's colour over the sheet, with
// the family's own weathering, so it needs no program of its own.
// A piece marked userData.plain (chunks.js block: carve: false) stays plain: stairs, whose steps are boxes of
// every height.
// ?trim=off: plain stone, for comparing.
import * as THREE from 'three';
import { boxOf } from './bake.js';
import { variant, isShared } from './render/materials.js';

export const TRIM_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('trim') === 'off';

const MIN_LONG = 0.45, MIN_ASPECT = 1.4; // m; longest side over height: below these a block stays a block
/** The row for a piece h metres tall (by name), or null. */
function rowFor(h) {
  if (h < 0.075 || h > 0.75) return null;
  return h < 0.16 ? 'bead' : h < 0.26 ? 'cornice' : h < 0.44 ? 'lotus' : 'panel';
}

/**
 * Give stone material mat (made from texture set `family`) its trim form: the same colour on average, the same
 * weathering, the sheet's maps. Returns mat. With ?mats=old materials aren't shared and there is no trim.
 */
export function withTrim(mat, family, sheet) {
  if (TRIM_OFF || !sheet?.rows || !isShared(mat)) return mat;
  mat.userData.trim ??= variant(mat, 'trim', (m) => {
    m.map = sheet.map; m.normalMap = sheet.normalMap; m.roughnessMap = sheet.roughnessMap;
    m.normalScale.set(1, 1);
    const a = family.mean, b = sheet.mean;
    if (a && b) m.color.setRGB(m.color.r * a[0] / b[0], m.color.g * a[1] / b[1], m.color.b * a[2] / b[2]);
    m.userData.trimRows = sheet.rows;
  });
  return mat;
}

/** Texture coordinates of the four upright faces (vertices 0–23 of `uv`) of box b on row r. */
function mapFaces(P, N, uv, b, r, bottom, h) {
  for (let f = 0, o = 0; o < 24; f++, o = f * 6) {
    const nx = N[o * 3], nz = N[o * 3 + 2], tx = nz, tz = -nx; // to the right, seen from outside
    let lo = Infinity, hi = -Infinity;
    for (let i = o; i < o + 6; i++) { const s = P[i * 3] * tx + P[i * 3 + 2] * tz; lo = Math.min(lo, s); hi = Math.max(hi, s); }
    const w = Math.max(hi - lo, 1e-4), across = (w / h) * (r.v1 - r.v0); // sheets across the face, in proportion
    // a whole number of motifs on each face, so the pattern meets at the corners; a plain run starts anywhere
    const n = r.motifs ? Math.max(1, Math.round(across * r.motifs)) / r.motifs : across;
    const start = r.motifs ? 0 : ((Math.abs(b.c[0]) * 0.37 + Math.abs(b.c[2]) * 0.61) % 1);
    for (let i = o; i < o + 6; i++) {
      uv[i * 2] = start + ((P[i * 3] * tx + P[i * 3 + 2] * tz - lo) / w) * n;
      uv[i * 2 + 1] = r.v0 + ((P[i * 3 + 1] - bottom) / h) * (r.v1 - r.v0);
    }
  }
}

/** Some faces of a 36-vertex box as a geometry of their own. */
function faces(g, list) {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) {
    const s = a.itemSize, arr = new Float32Array(list.length * 6 * s);
    list.forEach((f, i) => arr.set(a.array.subarray(f * 6 * s, (f + 1) * 6 * s), i * 6 * s));
    out.setAttribute(k, new THREE.BufferAttribute(arr, s));
  }
  return out;
}

/**
 * The chunk Builder's pieces (world.js flush: key -> list of non-indexed world-space geometries) with every
 * piece that qualifies split: its upright faces under `<key> trim`, the rest under its own key. surf: the
 * pieces' surface info (bake.js surfacePieces), extended for the parts. Returns { groups, mats, trims }.
 */
export function splitTrims(groups, mats, surf) {
  if (TRIM_OFF) return { groups, mats, trims: 0 };
  const out = new Map(), used = {};
  let trims = 0;
  for (const [key, list] of groups) {
    const trim = mats[key]?.userData?.trim, rows = trim?.userData.trimRows;
    if (!rows) { out.set(key, list); continue; }
    const rest = [], carved = [];
    for (const g of list) {
      const b = surf?.get(g)?.box ?? boxOf(g);
      const up = b?.upright && !g.userData.plain ? b.ax.findIndex((a) => Math.abs(a[1]) > 0.95) : -1;
      const h = up < 0 ? 0 : b.h[up] * 2, long = up < 0 ? 0 : Math.max(...b.h.filter((_, k) => k !== up)) * 2;
      const name = up === 1 && long >= MIN_LONG && long / h >= MIN_ASPECT ? rowFor(h) : null;
      if (!name) { rest.push(g); continue; }
      const sides = faces(g, [0, 1, 4, 5]), ends = faces(g, [2, 3]); // three's box faces: +x −x +y −y +z −z
      mapFaces(sides.attributes.position.array, sides.attributes.normal.array, sides.attributes.uv.array, b, rows.find((r) => r.name === name), b.top - h, h);
      rest.push(ends); carved.push(sides);
      if (surf?.has(g)) { surf.set(sides, surf.get(g)); surf.set(ends, surf.get(g)); }
      trims++;
    }
    if (rest.length) out.set(key, rest);
    if (carved.length) { out.set(key + ' trim', carved); used[key + ' trim'] = trim; }
  }
  return { groups: out, mats: { ...mats, ...used }, trims };
}
