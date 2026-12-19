// The static city's vertex bake (AAA-ROADMAP.md A4, A9, 3.3): quads split to a grid so the bake has vertices
// to live on, and the attribute aBake (four bytes a vertex, 0–255 read as 0–1):
//   x  contact occlusion  } cast in a worker (bakeworker.js) and kept in IndexedDB, so a second load costs
//   y  sky occlusion      } nothing; the meshes show at once with these at 0 (open) and darken in when they land
//   z  edge wear: 1 − (how far the vertex is below a worn top edge) / WEAR_RANGE, 0 where nothing wears
//   w  variation: a seed per building (1–127, 0 none), plus 128 on a hold (an authored hang edge), stored as
//      255 minus that, so 255 (an open bake) means neither
// z and w are set here, on the main thread, while the chunk Builder (world.js) still has its pieces apart.
// render/sangarh.glsl.js reads it all (materials with useBake: sgFlags.x): x and y dim the ambient light (never the sun); z lightens a
// few centimetres under a box's exposed top edge toward dust (all of a narrow top: sills, bands, copings,
// beams), strongly on holds, faintly elsewhere, so a pale lip says "you can hang here"; w tones each building.
// ?wear=off (and ?sangarh=old): z stays 0 and w 255 (neither wear nor variation).
import * as THREE from 'three';
import { sgOf } from './render/materials.js';

const VERSION = 'bake-v2'; // v2: bytes, not floats (v1 caches are ignored, not misread)
export const BAKE_STEP = 2; // metres: the largest grid cell a big quad is split into
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
export const WEAR_OFF = Q.get('wear') === 'off' || Q.get('sangarh') === 'old';
export const WEAR_RANGE = 2.55; // m: z's scale (1 cm a step); a grid cell is at most BAKE_STEP tall
const NARROW = 0.45;            // m: a top face no wider than this wears all over

// ---------------------------------------------------------------- quad grid
/**
 * Split big quads of a non-indexed geometry (position, normal, uv; three's box face order: (a, b, d), (b, c, d))
 * into a grid of cells no bigger than `step`. Other triangles pass through as they are.
 */
export function subdivideQuads(g, step = BAKE_STEP, maxCells = 20) {
  const P = g.attributes.position.array, N = g.attributes.normal?.array, U = g.attributes.uv?.array;
  if (!N || !U || g.index) return g;
  const tris = P.length / 9;
  const op = [], on = [], ou = [];
  const same = (i, j) => P[i * 3] === P[j * 3] && P[i * 3 + 1] === P[j * 3 + 1] && P[i * 3 + 2] === P[j * 3 + 2];
  const len = (i, j) => Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]);
  const copyVert = (i) => { op.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); on.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); ou.push(U[i * 2], U[i * 2 + 1]); };
  let changed = false;
  for (let t = 0; t < tris; t++) {
    const i = t * 3;
    // a quad: this triangle (A, B, D) and the next (B, C, D)
    if (t + 1 < tris && same(i + 1, i + 3) && same(i + 2, i + 5)) {
      const A = i, B = i + 1, D = i + 2, C = i + 4;
      const nu = Math.min(maxCells, Math.ceil(len(A, D) / step)), nv = Math.min(maxCells, Math.ceil(len(A, B) / step));
      if (nu * nv > 1) {
        changed = true;
        const at = (s, tt, out, arr, k) => {
          for (let c = 0; c < k; c++) {
            const a = arr[A * k + c], b = arr[B * k + c], cc = arr[C * k + c], d = arr[D * k + c];
            out.push((a * (1 - s) + d * s) * (1 - tt) + (b * (1 - s) + cc * s) * tt);
          }
        };
        const vert = (s, tt) => { at(s, tt, op, P, 3); at(s, tt, on, N, 3); at(s, tt, ou, U, 2); };
        for (let y = 0; y < nv; y++) for (let x = 0; x < nu; x++) {
          const s0 = x / nu, s1 = (x + 1) / nu, t0 = y / nv, t1 = (y + 1) / nv;
          vert(s0, t0); vert(s0, t1); vert(s1, t0);   // (a, b, d)
          vert(s0, t1); vert(s1, t1); vert(s1, t0);   // (b, c, d)
        }
        t++; continue;
      }
    }
    copyVert(i); copyVert(i + 1); copyVert(i + 2);
  }
  if (!changed) return g;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(op, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(on, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(ou, 2));
  return out;
}

// ---------------------------------------------------------------- the attribute
/** A material that reads the bake (render/sangarh.glsl.js). Meshes drawn with it that have no bake get an open one. */
export function useBake(mat) {
  if (!mat || mat.userData.bake) return;
  mat.userData.bake = true;
  sgOf(mat).sgFlags.value.x = 1; // a uniform, not a define: no program of its own (render/materials.js sgOf)
  const prev = mat.onBeforeRender;
  mat.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    if (!geometry.attributes.aBake) openBake(geometry);
    prev?.call(this, renderer, scene, camera, geometry, object, group);
  };
}

/** x, y, z 0 and w 255: no occlusion, no wear, no seed (see w above). */
function openArray(n) {
  const a = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) a[v * 4 + 3] = 255;
  return a;
}
function openBake(geo) {
  geo.setAttribute('aBake', new THREE.BufferAttribute(openArray(geo.attributes.position.count), 4, true));
}

// ---------------------------------------------------------------- edge wear and variation (z, w)
/** A BoxGeometry made non-indexed and moved into place (36 vertices, faces +x −x +y −y +z −z), or null. */
export function boxOf(g) {
  if (g.index || g.attributes.position.count !== 36 || !g.attributes.normal) return null;
  const P = g.attributes.position.array, N = g.attributes.normal.array;
  const c = [0, 0, 0];
  let top = -Infinity;
  for (let i = 0; i < 36; i++) { for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k] / 36; top = Math.max(top, P[i * 3 + 1]); }
  const faces = [];
  for (let f = 0; f < 6; f++) {
    const o = f * 6, n = [N[o * 3], N[o * 3 + 1], N[o * 3 + 2]], fc = [0, 0, 0];
    for (let i = o; i < o + 6; i++) {
      if (Math.abs(N[i * 3] - n[0]) + Math.abs(N[i * 3 + 1] - n[1]) + Math.abs(N[i * 3 + 2] - n[2]) > 1e-3) return null;
      for (let k = 0; k < 3; k++) fc[k] += P[i * 3 + k] / 6;
    }
    faces.push({ n, h: (fc[0] - c[0]) * n[0] + (fc[1] - c[1]) * n[1] + (fc[2] - c[2]) * n[2] });
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const k of [0, 2, 4]) if (dot(faces[k].n, faces[k + 1].n) > -0.999) return null;
  if (Math.abs(dot(faces[0].n, faces[2].n)) > 1e-3 || Math.abs(dot(faces[0].n, faces[4].n)) > 1e-3) return null;
  const ax = [faces[0].n, faces[2].n, faces[4].n], h = [faces[0].h, faces[2].h, faces[4].h];
  const up = ax.findIndex((a) => Math.abs(a[1]) > 0.95);
  const wide = up < 0 ? 0 : Math.min(...h.filter((_, k) => k !== up)) * 2;
  return { c, ax, h, top, upright: up >= 0, narrow: up >= 0 && wide <= NARROW };
}

/** Is (x, y, z) inside a box (a few mm in from its faces)? */
function insideBox(b, x, y, z) {
  const px = x - b.c[0], py = y - b.c[1], pz = z - b.c[2];
  for (let k = 0; k < 3; k++) if (Math.abs(px * b.ax[k][0] + py * b.ax[k][1] + pz * b.ax[k][2]) > b.h[k] - 0.004) return false;
  return true;
}

/** Integer hash (deterministic seeds: the same city every load). */
function ihash(a, b, c) {
  let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * Per piece of the chunk Builder (world.js; groups: material key -> list of non-indexed world-space geometries,
 * before the grid split): which pieces are upright boxes, their top, whether they are holds, and a variation seed
 * per building. Returns a Map(piece -> info) for stampSurface, or null with ?wear=off.
 */
export function surfacePieces(groups, mats, col) {
  if (WEAR_OFF) return null;
  const t0 = performance.now();
  const CELL = 4;
  const grid = new Map(), cellKey = (x, z) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
  const boxes = [];
  const out = new Map();
  for (const [key, list] of groups) {
    const cloth = (mats[key]?.userData?.sg?.sgLight.value.y ?? 0) > 0; // thin cloth: no wear on its edges
    for (const g of list) {
      const b = boxOf(g);
      const info = { box: b, wear: !!b?.upright && !cloth, hold: false, seed: 0 };
      if (b) {
        boxes.push(b);
        const r = Math.hypot(b.h[0], b.h[1], b.h[2]);
        for (let x = Math.floor((b.c[0] - r) / CELL); x <= Math.floor((b.c[0] + r) / CELL); x++)
          for (let z = Math.floor((b.c[2] - r) / CELL); z <= Math.floor((b.c[2] + r) / CELL); z++) {
            const k = cellKey(x * CELL, z * CELL);
            if (!grid.has(k)) grid.set(k, []);
            grid.get(k).push(b);
          }
        info.c = b.c;
      } else {
        g.computeBoundingBox();
        info.c = g.boundingBox.getCenter(new THREE.Vector3()).toArray();
      }
      out.set(g, info);
    }
  }
  /** Is there another box just there (an edge with something on it does not wear)? */
  const covered = (self, x, y, z) => {
    for (const b of grid.get(cellKey(x, z)) ?? []) if (b !== self && insideBox(b, x, y, z)) return true;
    return false;
  };
  // colliders: holds (hang: true) by their top, buildings by the largest mass around a piece
  const cols = (col?.colliders ?? []).filter((c) => (c.type === 'box' || c.type === 'cyl') && (c.solid || c.sight || c.hang));
  const inFoot = (c, x, z, m) => {
    if (c.type === 'cyl') return Math.hypot(x - c.x, z - c.z) <= c.r + m;
    const px = x - c.x, pz = z - c.z, lx = px * c.cos - pz * c.sin, lz = px * c.sin + pz * c.cos;
    return Math.abs(lx) <= c.hx + m && Math.abs(lz) <= c.hz + m;
  };
  const cgrid = new Map();
  for (const c of cols) {
    const r = c.type === 'cyl' ? c.r : Math.hypot(c.hx, c.hz);
    for (let x = Math.floor((c.x - r - 0.4) / CELL); x <= Math.floor((c.x + r + 0.4) / CELL); x++)
      for (let z = Math.floor((c.z - r - 0.4) / CELL); z <= Math.floor((c.z + r + 0.4) / CELL); z++) {
        const k = cellKey(x * CELL, z * CELL);
        if (!cgrid.has(k)) cgrid.set(k, []);
        cgrid.get(k).push(c);
      }
  }
  let holds = 0;
  for (const info of out.values()) {
    const [x, y, z] = info.c;
    let best = null, bestV = 0;
    for (const c of cgrid.get(cellKey(x, z)) ?? []) {
      if (c.hang && info.box?.upright && Math.abs(c.y1 - info.box.top) < 0.04 && inFoot(c, x, z, 0.05)) info.hold = true;
      if (!(c.solid || c.sight) || y < c.y0 - 0.35 || y > c.y1 + 0.35 || !inFoot(c, x, z, 0.35)) continue;
      const v = (c.type === 'cyl' ? c.r * c.r * 3.14 : c.hx * c.hz * 4) * (c.y1 - c.y0);
      if (v > bestV) { bestV = v; best = c; }
    }
    const h = best ? ihash(Math.round(best.x * 4), Math.round(best.z * 4), Math.round(best.y1 * 4))
      : ihash(Math.round(x * 4), Math.round(y * 4), Math.round(z * 4));
    info.seed = 1 + (h % 127);
    if (info.hold) holds++;
    info.covered = covered;
  }
  out.stats = { pieces: out.size, boxes: boxes.length, holds, ms: performance.now() - t0 };
  return out;
}

/**
 * The aBake attribute of one piece (after the grid split), z and w filled from its info (surfacePieces), x and y
 * open until the worker's bake lands. Returns the geometry.
 */
export function stampSurface(g, info) {
  const n = g.attributes.position.count, a = openArray(n);
  if (info) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, b = info.box;
    const w = 255 - (info.seed + (info.hold ? 128 : 0));
    // a narrow top wears all over unless something stands on it
    const topOpen = info.wear && b.narrow && !info.covered(b, b.c[0], b.top + 0.03, b.c[2]);
    for (let v = 0; v < n; v++) {
      a[v * 4 + 3] = w;
      if (!info.wear) continue;
      const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2];
      let zv = 0;
      if (ny > 0.9) zv = topOpen ? 255 : 0;
      else if (Math.abs(ny) < 0.3) {
        const d = b.top - P[v * 3 + 1];
        // on the top edge: worn unless the space just above it, over the box, is inside another box
        if (d < 0.005) zv = info.covered(b, P[v * 3] - nx * 0.03, b.top + 0.03, P[v * 3 + 2] - nz * 0.03) ? 0 : 255;
        else zv = Math.max(0, Math.round((1 - d / WEAR_RANGE) * 255));
      }
      a[v * 4 + 2] = zv;
    }
  }
  g.setAttribute('aBake', new THREE.BufferAttribute(a, 4, true));
  return g;
}

// ---------------------------------------------------------------- worker and cache
let worker = null, nextId = 1;
const pending = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./bakeworker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const p = pending.get(e.data.id); pending.delete(e.data.id); p?.(e.data.occ); };
  return worker;
}
function runBake(pos, nor, shapes, groundY) {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    getWorker().postMessage({ id, pos, nor, shapes, groundY }, [pos.buffer, nor.buffer]);
  });
}

let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise((resolve) => {
    try {
      const r = indexedDB.open('rooftop-shade-bake', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('bake');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbP;
}
async function cacheGet(key) {
  const d = await db(); if (!d) return null;
  return new Promise((resolve) => {
    try { const r = d.transaction('bake').objectStore('bake').get(key); r.onsuccess = () => resolve(r.result ?? null); r.onerror = () => resolve(null); }
    catch { resolve(null); }
  });
}
async function cachePut(key, value) {
  const d = await db(); if (!d) return;
  try { d.transaction('bake', 'readwrite').objectStore('bake').put(value, key); } catch { /* full or private: bake again next time */ }
}

/** FNV-1a over a sample of the data: changes whenever the geometry or the city's masses change. */
function hash(arrays) {
  let h = 2166136261 >>> 0;
  for (const a of arrays) {
    const u = new Uint32Array(a.buffer, a.byteOffset, a.length);
    h = Math.imul(h ^ u.length, 16777619);
    const stride = u.length > 4096 ? 7 : 1;
    for (let i = 0; i < u.length; i += stride) h = Math.imul(h ^ u[i], 16777619);
  }
  return (h >>> 0).toString(36);
}

/** The collision world's boxes and cylinders, as the worker reads them. */
function shapesOf(col) {
  const out = [];
  for (const c of col?.colliders ?? []) {
    if (!c.sight && !c.solid) continue;
    if (c.type === 'box') out.push(c.x, c.z, c.hx, c.hz, c.y0, c.y1, c.cos, c.sin);
    else if (c.type === 'cyl') out.push(c.x, c.z, c.r * 0.89, c.r * 0.89, c.y0, c.y1, 1, 0);
  }
  return new Float32Array(out);
}

/**
 * Bake the meshes (static, world-space geometry; their materials already useBake) against the collision
 * world. Returns when every mesh has its bake.
 */
export async function bakeMeshes(meshes, col, { groundY = 0, label = '' } = {}) {
  const list = meshes.filter((m) => m?.geometry?.attributes?.normal);
  if (!list.length) return;
  for (const m of list) if (!m.geometry.attributes.aBake) openBake(m.geometry);
  const shapes = shapesOf(col);
  const t0 = performance.now();
  let fromCache = 0, verts = 0;
  await Promise.all(list.map(async (m) => {
    m.updateWorldMatrix(true, false);
    const g = m.geometry;
    let pos = g.attributes.position.array, nor = g.attributes.normal.array;
    if (!m.matrixWorld.equals(IDENTITY)) {
      const w = g.clone().applyMatrix4(m.matrixWorld);
      pos = w.attributes.position.array; nor = w.attributes.normal.array;
    }
    verts += pos.length / 3;
    const key = `${VERSION}:${hash([pos, nor, shapes])}:${groundY}`;
    let occ = await cacheGet(key);
    if (occ && occ.length === (pos.length / 3) * 2) fromCache++;
    else {
      occ = await runBake(new Float32Array(pos), new Float32Array(nor), shapes, groundY);
      cachePut(key, occ);
    }
    const a = g.attributes.aBake, arr = a.array;
    for (let v = 0, n = occ.length / 2; v < n; v++) { arr[v * 4] = occ[v * 2]; arr[v * 4 + 1] = occ[v * 2 + 1]; }
    a.needsUpdate = true;
  }));
  console.info(`bake ${label}: ${list.length} meshes, ${verts} vertices, ${fromCache} from cache, ${(performance.now() - t0).toFixed(0)} ms`);
}
const IDENTITY = new THREE.Matrix4();
