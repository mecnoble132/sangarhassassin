// Clothes for the slimmed bodies (AAA-ROADMAP.md D3 garment kit), made in code: no Blender on this machine.
//   node tools/build-bodies.mjs && node tools/build-garments.mjs
//   ->  assets-src/characters/{guard,townsman,townswoman}.glb
// Tight clothes are cut out of the body itself (offset along a smoothed copy of its skin, edges clipped
// straight), so they carry its bone weights and follow every clip. Skirts, sashes, turbans and the dupatta's
// fall are built round the body's outline and weighted here. Colours are in the vertices: one material for
// cloth and skin, one for metal. Skin that the clothes hide is cut away.
// Each person has one painted texture: cloth weave and small prints (tinted by the vertex colour) in its top
// half, the skirt unrolled in its bottom half. Skirts, sash ends and the turban's tail hang on bones of their own, moved by src/anim/cloth.js.
// An outfit marked `game` (the guard) is drawn instead with the game's own materials, as the city's guards are
// (src/body/skinned-body.js): one part a material (cloth, sash, leather, skin, brass, steel), its colour in the
// vertices, its texture coordinates in metres; no painted texture, and no head: the sculpted one is worn.
import { readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { Document, NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { towardDye } from '../src/data/palette.js';

const DIR = 'assets-src/characters';
const BUDGET = 8000; // triangles a finished person (roadmap 3.5); an outfit may ask for more (its cloth moves)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const linear = (hex) => [16, 8, 0].map((s) => { const c = ((hex >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

// ---------------------------------------------------------------------------------------- the body, read in
function load(sex) {
  const gltf = JSON.parse(readFileSync(`${DIR}/${sex}.gltf`, 'utf8'));
  const bin = readFileSync(`${DIR}/${sex}.bin`);
  const read = (i) => {
    const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView];
    const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const stride = v.byteStride ?? size * n, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const get = { 5121: 'readUInt8', 5123: 'readUInt16LE', 5125: 'readUInt32LE', 5126: 'readFloatLE' }[a.componentType];
    return Array.from({ length: a.count }, (_, e) => Array.from({ length: n }, (_, c) => bin[get](start + e * stride + c * size)));
  };
  const skin = gltf.skins[0];
  const ibm = read(skin.inverseBindMatrices);
  const bone = {}, at = {};
  skin.joints.forEach((node, k) => {
    const name = gltf.nodes[node].name, m = ibm[k];
    bone[name] = k;
    at[name] = [0, 1, 2].map((r) => -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]));
  });
  const meshes = {};
  for (const node of gltf.nodes) {
    if (node.mesh == null) continue;
    const prim = gltf.meshes[node.mesh].primitives[0], A = prim.attributes;
    const P = read(A.POSITION), N = read(A.NORMAL), J = read(A.JOINTS_0), W = read(A.WEIGHTS_0);
    const verts = P.map((p, i) => {
      const w = new Map();
      J[i].forEach((j, c) => { if (W[i][c] > 0) w.set(j, (w.get(j) ?? 0) + W[i][c]); });
      return { p, n: N[i], w };
    });
    const idx = read(prim.indices).map((v) => v[0]);
    const tris = [];
    for (let i = 0; i < idx.length; i += 3) tris.push([verts[idx[i]], verts[idx[i + 1]], verts[idx[i + 2]]]);
    const name = /brow/i.test(node.name) ? 'brows' : /eye/i.test(node.name) ? 'eyes' : 'body';
    meshes[name] = { verts, tris };
  }
  soften(meshes.body);
  return { gltf, ibm, bone, at, ...meshes };
}

/** A smoothed copy of the skin (`s`, `sn` on each vertex): cloth laid on it doesn't show every muscle. */
function soften({ verts, tris }) {
  const key = (p) => p.map((x) => Math.round(x * 1e4)).join();
  const welded = new Map();
  for (const v of verts) {
    const k = key(v.p);
    if (!welded.has(k)) welded.set(k, { s: v.p, next: new Set(), all: [] });
    welded.get(k).all.push(v);
    v.weld = welded.get(k);
  }
  for (const t of tris) for (let i = 0; i < 3; i++) { t[i].weld.next.add(t[(i + 1) % 3].weld); t[i].weld.next.add(t[(i + 2) % 3].weld); }
  const nodes = [...welded.values()];
  for (let pass = 0; pass < 8; pass++) {
    for (const n of nodes) {
      const sum = [0, 0, 0];
      for (const m of n.next) for (let c = 0; c < 3; c++) sum[c] += m.s[c];
      n.t = n.s.map((x, c) => x * 0.5 + (sum[c] / (n.next.size || 1)) * 0.5);
    }
    for (const n of nodes) n.s = n.t;
  }
  for (const n of nodes) n.sn = [0, 0, 0];
  for (const t of tris) {
    const n = cross(sub(t[1].weld.s, t[0].weld.s), sub(t[2].weld.s, t[0].weld.s));
    for (const v of t) v.weld.sn = add(v.weld.sn, n);
  }
  for (const v of verts) { v.s = v.weld.s; v.sn = norm(v.weld.sn); }
}

// ---------------------------------------------------------------------------------------- cutting
const mix = (a, b, t) => {
  const lerp = (x, y) => x.map((v, i) => v + (y[i] - v) * t);
  const w = new Map();
  for (const [j, x] of a.w) w.set(j, x * (1 - t));
  for (const [j, x] of b.w) w.set(j, (w.get(j) ?? 0) + x * t);
  return { p: lerp(a.p, b.p), n: norm(lerp(a.n, b.n)), s: lerp(a.s ?? a.p, b.s ?? b.p), sn: norm(lerp(a.sn ?? a.n, b.sn ?? b.n)), w };
};

/** The part of the triangles where `field` (metres inside the cloth's edge) is positive, edges straight. */
function cut(tris, field) {
  const out = [];
  const seen = new Map();
  const value = (v) => { if (!seen.has(v)) seen.set(v, field(v.p)); return seen.get(v); };
  for (const t of tris) {
    const f = t.map(value);
    if (f.every((x) => x >= 0)) { out.push(t); continue; }
    if (f.every((x) => x < 0)) continue;
    const poly = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (f[i] >= 0) poly.push(t[i]);
      if ((f[i] >= 0) !== (f[j] >= 0)) poly.push(mix(t[i], t[j], f[i] / (f[i] - f[j])));
    }
    for (let i = 1; i + 1 < poly.length; i++) out.push([poly[0], poly[i], poly[i + 1]]);
  }
  return out;
}

/** The triangles near where `field` is positive split in four, `levels` times: thin bands come out whole. */
function refine(tris, field, levels) {
  for (let l = 0; l < levels; l++) {
    const next = [];
    for (const t of tris) {
      const f = t.map((v) => field(v.p));
      if (Math.max(...f) < -0.03 || Math.min(...f) > 0.03) { next.push(t); continue; } // only along the edges
      const [a, b, c] = t, ab = mix(a, b, 0.5), bc = mix(b, c, 0.5), ca = mix(c, a, 0.5);
      next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    tris = next;
  }
  return tris;
}

/**
 * A cloth layer: the body where `field` is positive, pushed `off(p)` metres out. opts.fine: split the body's
 * triangles that many times first (narrow pieces); opts.weights(p, w): bone weights of its own from the skin's
 * `w` (a rigid plate must not bend with the skin under it); opts.face: +1 or -1, a plate facing along ±z keeps
 * the outline its field drew (the smoothed skin drifts sideways).
 */
function shell(body, field, off, color, print, { fine = 0, weights = null, face = 0 } = {}) {
  const tris = cut(fine ? refine(body.tris, field, fine) : body.tris, field);
  const made = new Map();
  const lay = (v) => {
    if (!made.has(v)) {
      const d = typeof off === 'function' ? off(v.p) : off;
      let p = add(v.s, v.sn, d);
      const clear = dot(sub(p, v.p), v.n); // never inside the skin it covers
      if (clear < d * 0.6) p = add(p, v.n, d * 0.6 - clear);
      if (face) p = [v.p[0], v.p[1], face > 0 ? Math.max(p[2], v.p[2] + d * 0.8) : Math.min(p[2], v.p[2] - d * 0.8)];
      made.set(v, { p, n: v.sn, w: weights ? weights(v.p, v.w) : v.w });
    }
    return made.get(v);
  };
  return { tris: tris.map((t) => t.map(lay)), color, print, fine };
}

// ---------------------------------------------------------------------------------------- the painted texture
const TEX = 1024, HALF = TEX / 2, PX = 256; // pixels to a metre on the tight clothes
const SKIN_UV = [4 / TEX, 4 / TEX]; // a white patch: skin and anything unpatterned
const rgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const noise = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const weave = (x, y) => 0.9 + 0.1 * noise(x >> 1, y) * 0.6 + 0.04 * noise(x, y >> 2) + ((x + y) & 1 ? 0.035 : 0);

/** A small four-petalled flower: 2 at its heart, 1 on a petal, 0 elsewhere. */
function buti(dx, dy, r) {
  if (Math.hypot(dx, dy) < r * 0.34) return 2;
  for (const [ox, oy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) if (Math.hypot(dx - ox * r * 0.62, dy - oy * r * 0.62) < r * 0.42) return 1;
  return 0;
}
/** Flowers in staggered rows, `step` apart. */
const sprig = (x, y, step, r) => {
  const row = Math.floor(y / step), shift = (row & 1) * step / 2;
  return buti((((x + shift) % step) + step) % step - step / 2, (y % step) - step / 2, r);
};

function canvas() {
  const data = Buffer.alloc(TEX * TEX * 3, 255);
  return { data, set(x, y, c, k = 1) { const i = (y * TEX + x) * 3; for (let n = 0; n < 3; n++) data[i + n] = Math.min(255, c[n] * k); } };
}

/** Top half: plain weave on the left, weave with small butis on the right. Grey: the cloth's colour tints it. */
function paintWeave(img) {
  for (let y = 0; y < HALF; y++) {
    for (let x = 0; x < TEX; x++) {
      if (x < 8 && y < 8) continue;
      let k = weave(x, y);
      if (x >= HALF) { const f = sprig(x, y, 26, 5.5); if (f) k *= f === 2 ? 0.45 : 0.62; }
      img.set(x, y, [255, 255, 255], k);
    }
  }
}

/** Bottom half: the skirt unrolled, waist at the top, hem at the bottom, full colour. */
function paintSkirt(img, { color, trim, motif, heart = trim }) {
  const base = rgb(color), band = rgb(trim), dot = rgb(motif), core = rgb(heart);
  for (let j = 0; j < HALF; j++) {
    const k = j / (HALF - 1);
    for (let x = 0; x < TEX; x++) {
      const a = (x / TEX) * Math.PI * 2;
      // the folds, shaded as they are shaped
      const fold = 1 + 0.16 * Math.pow(k, 0.7) * (Math.sin(a * 15) * 0.75 + Math.sin(a * 7 + 1.3) * 0.35 + Math.sin(a * 23 + 0.4) * 0.15); // as skirt() folds it
      let c = base;
      if (k < 0.8) { const f = sprig(x, j, 64, 11); if (f) c = f === 2 ? core : dot; }
      // the border: two thin lines, a wide band with its own flowers
      if (k > 0.82 && k < 0.84) c = band;
      if (k > 0.865) {
        c = band;
        const f = buti((x % 32) - 16, j - HALF * 0.925, 10);
        if (f) c = f === 2 ? core : base;
        if (k > 0.985) c = base;
      }
      img.set(x, HALF + j, c, weave(x, j) * fold);
    }
  }
}

function png({ data }) {
  const chunk = (type, body) => {
    const head = Buffer.alloc(4), tail = Buffer.alloc(4), all = Buffer.concat([Buffer.from(type), body]);
    head.writeUInt32BE(body.length); tail.writeUInt32BE(crc32(all));
    return Buffer.concat([head, all, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(TEX, 0); header.writeUInt32BE(TEX, 4); header[8] = 8; header[9] = 2;
  const rows = Buffer.alloc(TEX * (TEX * 3 + 1));
  for (let y = 0; y < TEX; y++) data.copy(rows, y * (TEX * 3 + 1) + 1, y * TEX * 3, (y + 1) * TEX * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------------------- built pieces
/** A grid of rows x cols vertices from `at(r, c)` as triangles; `closed` joins the last column to the first. */
function grid(rows, cols, at, color, closed = true, both = false) {
  const v = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => at(r, c)));
  const tris = [];
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c < (closed ? cols : cols - 1); c++) {
      const d = (c + 1) % cols;
      tris.push([v[r][c], v[r + 1][c], v[r][d]], [v[r][d], v[r + 1][c], v[r + 1][d]]);
    }
  }
  // normals from the faces
  const sum = new Map();
  for (const t of tris) {
    const n = cross(sub(t[1].p, t[0].p), sub(t[2].p, t[0].p));
    for (const x of t) sum.set(x, add(sum.get(x) ?? [0, 0, 0], n));
  }
  for (const [x, n] of sum) x.n = norm(n);
  return { tris, color, keep: true, both };
}

/**
 * A border along every open edge of a piece of cloth (its hem, openings, armholes): a ribbon `width` wide
 * lying on the cloth just inside the edge, lifted `lift` off it, on the same bones with the same weights, so it
 * moves with the cloth. For zari (gold embroidery) on the guard's coat.
 */
function trim(layer, width = 0.02, lift = 0.0025) {
  const key = (v) => v.p.map((x) => Math.round(x * 1e4)).join();
  const edges = new Map(); // "a|b" → [a, b, c] with the edge in the triangle's own order and c across it
  for (const t of layer.tris) {
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3];
      const k = key(a) + '|' + key(b), back = key(b) + '|' + key(a);
      if (edges.has(back)) edges.delete(back); else edges.set(k, [a, b, c]);
    }
  }
  // each edge vertex's way into the cloth, averaged over the edges it ends, so neighbours meet
  const inward = new Map();
  for (const [a, b, c] of edges.values()) {
    const e = norm(sub(b.p, a.p)), m = sub(c.p, a.p);
    const inn = norm(sub(m, e.map((x) => x * dot(m, e))));
    for (const v of [a, b]) inward.set(key(v), add(inward.get(key(v)) ?? [0, 0, 0], inn));
  }
  const made = new Map();
  const at = (v, inside) => {
    const k = key(v) + (inside ? 'i' : 'o');
    if (!made.has(k)) {
      const n = v.n ?? [0, 0, 1];
      let p = add(v.p, n, lift);
      if (inside) p = add(p, norm(inward.get(key(v))), width);
      made.set(k, { p, n, w: v.w });
    }
    return made.get(k);
  };
  const tris = [];
  for (const [a, b] of edges.values()) {
    const A = at(a, false), Bv = at(b, false), A2 = at(a, true), B2 = at(b, true);
    tris.push([A, Bv, B2], [A, B2, A2]);
  }
  return { tris, color: 0xffffff, keep: true, both: layer.both, mat: 'brass' };
}

/** How far the body reaches from the upright axis at height `y`, towards angle `a` (arms left out). */
function outline(body, y, a, cz, band = 0.035) {
  const dx = Math.sin(a), dz = Math.cos(a);
  let r = 0.05;
  for (const v of body.verts) {
    if (Math.abs(v.p[1] - y) > band || Math.abs(v.p[0]) > 0.24) continue;
    r = Math.max(r, v.p[0] * dx + (v.p[2] - cz) * dz);
  }
  return r;
}

const PANELS = 12, LINKS = 3; // the skirt's bones: twelve panels round the hips, three down each

/**
 * Bones of a hanging chain (cloth physics, src/anim/cloth.js): one at each of `points` but the last, which is
 * kept as the chain's tip. `parent` is a bone of the body. Returns the new bones' numbers, top first.
 */
function chain(B, name, parent, points) {
  const ids = [];
  for (let i = 0; i + 1 < points.length; i++) {
    ids.push(B.joints + B.rig.length);
    B.rig.push({ name: `${name}_${i}`, parent: i ? `${name}_${i - 1}` : parent, pos: points[i], tip: i + 2 === points.length ? points[i + 1] : undefined });
  }
  return ids;
}

/** Weights along a chain of bones `ids` at `k` (0 at the top, 1 at the tip): each bone takes its own stretch. */
function along(ids, k, w = new Map(), share = 1) {
  const n = ids.length, s = clamp(k) * n - 0.5;
  const i = Math.floor(s), t = s - i;
  const put = (j, x) => { if (x > 0.001) w.set(ids[clamp(j, 0, n - 1)], (w.get(ids[clamp(j, 0, n - 1)]) ?? 0) + x * share); };
  if (i < 0) put(0, 1); else if (i >= n - 1) put(n - 1, 1); else { put(i, 1 - smooth(0, 1, t)); put(i + 1, smooth(0, 1, t)); }
  return w;
}

/**
 * A skirt from `top` down to `hem`: hangs from the widest part above, flares, falls in folds. It is weighted to
 * twelve chains of three new bones (put in B.rig), and unrolled into the bottom of the texture.
 */
function skirt(B, { top, hem, off, flare, folds = 0.05, over = [], color = 0xffffff, curve = 1.3 }) {
  const { at, bone, body } = B;
  const cz = at.pelvis[2], SEG = 60, ROWS = 11;
  const wide = new Array(SEG).fill(0);
  const rings = Array.from({ length: ROWS }, (_, r) => {
    const k = r / (ROWS - 1), y = top + (hem - top) * k;
    return Array.from({ length: SEG }, (_, c) => {
      const a = (c / SEG) * Math.PI * 2;
      wide[c] = Math.max(wide[c], outline(body, y, a, cz, 0.05));
      return wide[c];
    });
  });
  // smoothed round the waist: the cloth bridges the dip between the legs
  const round = rings.map((ring) => ring.map((_, c) => (ring[(c + SEG - 2) % SEG] + ring[(c + SEG - 1) % SEG] * 2 + ring[c] * 3 + ring[(c + 1) % SEG] * 2 + ring[(c + 2) % SEG]) / 9));
  const radius = (r, c) => round[r][((c % SEG) + SEG) % SEG] + off + flare * Math.pow(r / (ROWS - 1), curve);
  const chains = [];
  for (let i = 0; i < PANELS; i++) {
    const a = (i / PANELS) * Math.PI * 2, c = Math.round((i / PANELS) * SEG);
    const on = (k) => { const r = (ROWS - 1) * k, r0 = Math.floor(r), rad = radius(r0, c) + (radius(Math.min(ROWS - 1, r0 + 1), c) - radius(r0, c)) * (r - r0); return [Math.sin(a) * rad, top + (hem - top) * k, cz + Math.cos(a) * rad]; };
    chains.push(chain(B, `skirt_${i}`, 'pelvis', Array.from({ length: LINKS + 1 }, (_, j) => on(j / LINKS))));
  }
  const weights = (c, k) => {
    const f = ((c % SEG) / SEG) * PANELS, i = Math.floor(f), t = f - i;
    const hips = 1 - smooth(0, 0.16, k);
    const w = new Map();
    if (hips > 0) w.set(bone.pelvis, hips);
    along(chains[i % PANELS], k, w, (1 - hips) * (1 - t));
    along(chains[(i + 1) % PANELS], k, w, (1 - hips) * t);
    return w;
  };
  // gathered folds: deep where the cloth hangs free, little at the waistband
  const fold = (a, k) => folds * Math.pow(k, 0.7) * (Math.sin(a * 15) * 0.75 + Math.sin(a * 7 + 1.3) * 0.35 + Math.sin(a * 23 + 0.4) * 0.15);
  // the last column repeats the first, for the texture's seam
  const robe = grid(ROWS, SEG + 1, (r, c) => {
    const a = (c / SEG) * Math.PI * 2, k = r / (ROWS - 1);
    const rad = radius(r, c) + fold(a, k);
    // the hem is not quite level: the cloth has its own weight
    const y = top + (hem - top) * k - 0.008 * k * k * Math.sin(a * 3 + 0.7);
    return { p: [Math.sin(a) * rad, y, cz + Math.cos(a) * rad], w: weights(c, k), uv: [c / SEG, 0.5 + 0.5 * k * 0.996] };
  }, color, false, true);
  robe.cyl = cz;
  // a skirt worn over this one (a coat's, open at the front by `gap` radians): the robe's own vertices pushed
  // out by `out` (less at the waistband, where the sash holds it), on the same bones with the same weights, so
  // the two move as one and the one under can never show through
  const layers = over.map(({ hem: h2, out, color, gap = 0 }) => {
    const rows = Math.max(3, Math.round((ROWS - 1) * (h2 - top) / (hem - top)) + 1);
    const c0 = Math.ceil((gap / 2 / (Math.PI * 2)) * SEG), c1 = SEG - c0;
    const g = grid(rows, c1 - c0 + 1, (r, cc) => {
      const c = c0 + cc, a = (c / SEG) * Math.PI * 2, k = r / (ROWS - 1);
      const rad = radius(r, c) + fold(a, k) + out * (0.4 + 0.6 * smooth(0, 0.25, k));
      const y = top + (hem - top) * k - 0.008 * k * k * Math.sin(a * 3 + 0.7);
      return { p: [Math.sin(a) * rad, y, cz + Math.cos(a) * rad], w: weights(c, k) };
    }, color, false, true);
    g.cyl = cz;
    return g;
  });
  return [robe, ...layers];
}

/** A sash round the waist, knotted in front, its two ends hanging on bones of their own. */
function sash(B, { y, off, color, trim = color, long = 0.36, wide = 1, tall = 1 }) {
  const { at, bone, body } = B;
  const cz = at.pelvis[2], SEG = 36;
  const w = () => new Map([[bone.pelvis, 0.5], [bone.spine_01, 0.5]]);
  const ring = grid(4, SEG, (r, c) => {
    const a = (c / SEG) * Math.PI * 2, h = y + [0.05, 0.025, -0.02, -0.045][r] * tall;
    const rad = outline(body, h, a, cz) + off + [0, 0.012, 0.012, 0][r] + 0.003 * Math.sin(a * 11 + r * 2);
    return { p: [Math.sin(a) * rad, h, cz + Math.cos(a) * rad], w: w() };
  }, color);
  const front = outline(body, y, 0, cz) + off + 0.02;
  const parts = [ring];
  // the knot, a little off the middle, and the two ends falling from it: one longer, lying over the other
  [[0.045, long, 0.05 * wide, 0.006], [0.085 + 0.02 * (wide - 1), long * 0.72, 0.042 * wide, 0.016]].forEach(([x, length, half, out], e) => {
    const ROWS = 8, z0 = cz + front + out;
    const pts = Array.from({ length: 4 }, (_, j) => [x, y - 0.02 - (length * j) / 3, z0 + 0.012 * j]);
    const ids = chain(B, `sash_${e}`, 'pelvis', pts);
    const body_ = grid(ROWS, 4, (r, c) => {
      const k = r / (ROWS - 1), wdt = half * (1 - 0.15 * k);
      return {
        p: [x + (c / 3 - 0.5) * 2 * wdt, y - 0.02 - length * k, z0 + 0.012 * k * 3 + (c === 1 || c === 2 ? 0.004 : 0) + 0.003 * Math.sin(c * 2.1 + k * 5)],
        w: along(ids, k, new Map([[bone.pelvis, Math.max(0, 1 - k * 6)]]), Math.min(1, k * 6)),
      };
    }, color, false, true);
    // a woven border at the end, and a fringe
    const band = grid(3, 4, (r, c) => {
      const k = 1 - (2 - r) * 0.06, wdt = half * (1 - 0.15 * k) + 0.002;
      const fringe = r === 2 ? 0.035 : 0;
      return { p: [x + (c / 3 - 0.5) * 2 * wdt, y - 0.02 - length * k - fringe, z0 + 0.036 + 0.002 + (c === 1 || c === 2 ? 0.004 : 0)], w: along(ids, 1, new Map()) };
    }, trim, false, true);
    parts.push(body_, band);
  });
  return parts;
}

/** The skull's box, for what is worn on the head. */
function skull(B) {
  const y0 = B.at.Head[1] + 0.05;
  const box = { min: [9, 9, 9], max: [-9, -9, -9] };
  for (const v of B.body.verts) {
    if (v.p[1] < y0) continue;
    v.p.forEach((x, c) => { box.min[c] = Math.min(box.min[c], x); box.max[c] = Math.max(box.max[c], x); });
  }
  const c = box.min.map((x, i) => (x + box.max[i]) / 2);
  return { c, rx: box.max[0], rz: (box.max[2] - box.min[2]) / 2, top: box.max[1] };
}

/** A wound turban: rolls of cloth crossing each other over a dome, and its loose end hanging down the back. */
// The city guard's sculpted head (src/headmesh.js) as the skinned guard wears it: its origin, `size` times its
// own size, put where the body's eyes were (its eyes are 1.25 cm over and 7.65 cm in front of its origin)
const WORN_HEAD = 1.06;
function wornHead(B) {
  const e = B.eyes.verts, mid = [0, 1, 2].map((c) => e.reduce((s, v) => s + v.p[c], 0) / e.length);
  return [mid[0], mid[1] - 0.0125 * WORN_HEAD, mid[2] - 0.0765 * WORN_HEAD + 0.004];
}

function turban(B, { color, second, tail = 0.26, tailOnly = false }) {
  const S = skull(B), head = new Map([[B.bone.Head, 1]]);
  const brow = S.top - 0.075, SEG = 28, TUBE = 8;
  const parts = [];

  // [height over the brow, forward tilt, side tilt, radius of the roll, size]
  const rolls = [[0.004, 0.16, 0.0, 0.02, 1.04], [0.024, 0.06, 0.18, 0.021, 1.045], [0.038, 0.07, -0.2, 0.021, 1.02], [0.058, -0.04, 0.11, 0.02, 0.91], [0.071, -0.02, -0.12, 0.018, 0.77]];
  if (!tailOnly) rolls.forEach(([h, tx, tz, tube, size], i) => {
    parts.push(grid(SEG, TUBE, (r, c) => {
      const a = (r % SEG / SEG) * Math.PI * 2, b = (c / TUBE) * Math.PI * 2;
      const out = [Math.sin(a), 0, Math.cos(a)];
      const y = brow + h - Math.cos(a) * tx * S.rz + Math.sin(a) * tz * S.rx;
      // the cloth is pulled flat where it is wound tight, and puffs a little between
      const puff = 1 + 0.06 * Math.sin(a * 5 + i * 1.7);
      const p = [S.c[0] + out[0] * (S.rx * size + 0.004), y, S.c[2] + out[2] * (S.rz * size + 0.004)];
      return { p: add(add(p, out, Math.cos(b) * tube * 0.75 * puff), [0, 1, 0], -Math.sin(b) * tube * 1.08), w: head };
    }, i % 2 ? second : color));
    // close the loop
    const g = parts[parts.length - 1];
    const first = g.tris.slice(0, TUBE * 2), last = g.tris.slice(-TUBE * 2);
    for (let c = 0; c < TUBE; c++) {
      const a = last[c * 2 + 1][2], d = last[((c + TUBE - 1) % TUBE) * 2 + 1][2], e = first[c * 2][0], f = first[((c + TUBE - 1) % TUBE) * 2][0];
      g.tris.push([d, f, a], [a, f, e]);
    }
  });
  if (!tailOnly) parts.push(grid(7, SEG, (r, c) => {
    const t = (r / 6) * Math.PI / 2, a = -(c / SEG) * Math.PI * 2;
    const p = [S.c[0] + Math.sin(a) * S.rx * 1.02 * Math.sin(t), brow + 0.01 + Math.cos(t) * (S.top - brow + 0.028), S.c[2] + Math.cos(a) * S.rz * 1.02 * Math.sin(t)];
    return { p, w: head };
  }, color));
  if (tail > 0) {
    // the end tucked in at the back and let fall over the nape: on a chain of its own (cloth physics)
    const { at } = B;
    const y0 = brow + 0.012, ROWS = 9;
    // down the back of the skull and onto the nape, a finger's width off it
    const skullBack = S.c[2] - S.rz - 0.022, nape = at.neck_01[2] - 0.085;
    let line = (k) => [0.01 * k, y0 - tail * k, skullBack + (nape - skullBack) * smooth(0, 1, k)];
    if (tailOnly) {
      // under a sculpted turban: tucked in under its back, as the city guard's is, and falling over the veil
      const top = wornHead(B), s = WORN_HEAD, x0 = top[0] + 0.04 * s, y1 = top[1] + 0.07 * s, z1 = top[2] - 0.112 * s;
      line = (k) => [x0 + 0.006 * k, y1 - tail * k, z1 - 0.022 * k * k];
    }
    const ids = chain(B, 'tail', 'Head', [0, 1 / 3, 2 / 3, 1].map(line));
    parts.push(grid(ROWS, 4, (r, c) => {
      const k = r / (ROWS - 1), p = line(k), half = 0.036 + 0.008 * k; // it fans a little as it falls
      return { p: [p[0] + (c / 3 - 0.5) * 2 * half, p[1], p[2] - (c === 1 || c === 2 ? 0.004 : 0)], w: along(ids, k, new Map([[B.bone.Head, Math.max(0, 1 - k * 5)]]), Math.min(1, k * 5)) };
    }, second, false, true));
  }
  return parts;
}

/** A dupatta: over the crown and the sides of the head, then down the back. The face is left clear. */
function dupatta(B, { color, trim }) {
  const S = skull(B), { bone, body, at } = B;
  const cz = at.pelvis[2], SEG = 28;
  const brow = S.top - 0.06, low = at.neck_01[1] - 0.12;
  const rowsY = [S.top + 0.014, S.top - 0.004, S.top - 0.035, brow, brow - 0.05, brow - 0.1, at.neck_01[1], at.neck_01[1] - 0.06, low, at.spine_02[1], at.spine_01[1] - 0.02];
  const weights = (y) => {
    const h = smooth(at.neck_01[1] - 0.04, at.Head[1] + 0.03, y), low2 = smooth(at.spine_03[1], at.spine_01[1], y);
    const rest = 1 - h;
    return new Map([[bone.Head, h], [bone.spine_03, rest * (1 - low2)], [bone.spine_02, rest * low2]]);
  };
  const hood = (r, c) => {
    const y = rowsY[r], k = c / (SEG - 1);
    // open in front: the gap is narrow over the crown, wide round the face, then only the back hangs
    const gap = r < 3 ? 0.001 : r === 3 ? 0.55 : r < 6 ? 0.95 : r < 8 ? 1.25 : 1.75;
    const a = gap + k * (Math.PI * 2 - gap * 2);
    let rx, rz;
    if (r < 3) { const s = [0.18, 0.62, 0.94][r]; rx = (S.rx + 0.02) * s; rz = (S.rz + 0.02) * s; } else {
      const spread = [1, 1.02, 1.04, 1.06, 1.25, 1.7, 1.75, 1.65][r - 3];
      rx = (S.rx + 0.018) * spread; rz = (S.rz + 0.018) * Math.min(spread, 1.25);
    }
    let x = Math.sin(a) * rx, z = S.c[2] + Math.cos(a) * rz;
    if (r >= 6) { // outside the shoulders and the back
      const out = outline(body, y, a, cz, 0.04) + 0.028;
      const flat = Math.hypot(x, z - cz);
      if (out > flat) { x = Math.sin(a) * out; z = cz + Math.cos(a) * out; }
    }
    const fold = 1 + 0.035 * Math.sin(k * 40 + r) * smooth(S.top, low, y);
    return { p: [x * fold, y, z], w: weights(y) };
  };
  const main = grid(rowsY.length, SEG, hood, color, false, true);
  const edge = grid(rowsY.length - 3, 2, (r, c) => {
    const v = hood(r + 3, 0);
    return { p: add(v.p, [1, 0, 0.3], c * 0.022 + 0.001), w: v.w };
  }, trim, false, true);
  const edge2 = grid(rowsY.length - 3, 2, (r, c) => {
    const v = hood(r + 3, SEG - 1);
    return { p: add(v.p, [-1, 0, 0.3], (1 - c) * 0.022 + 0.001), w: v.w };
  }, trim, false, true);
  return [main, edge, edge2];
}

// ---------------------------------------------------------------------------------------- outfits
/** Fields for the common cuts, from this body's joints. */
function cuts({ at }) {
  const waist = at.spine_01[1] + 0.02, neck = at.neck_01[1], shoulder = at.upperarm_l[0], elbow = at.lowerarm_l[0], wrist = at.hand_l[0], ankle = at.foot_l[1], knee = at.calf_l[1];
  const isArm = (p) => p[1] > at.spine_03[1] - 0.02 && Math.abs(p[0]) > shoulder - 0.01;
  return {
    waist, neck, shoulder, elbow, wrist, ankle, knee,
    /** Body and sleeves from `hem` up to the neckline, sleeves to `cuff` (|x|). */
    top: (hem, cuff, dip = 0.02) => (p) => {
      if (isArm(p)) return cuff - Math.abs(p[0]);
      if (p[1] > neck + 0.045) return neck + 0.045 - p[1]; // nothing above the collar (the ears were taken)
      const v = p[2] > -0.02 ? dip * clamp(1 - Math.abs(p[0]) / 0.07) * 2.5 : 0; // a V at the throat
      return Math.min(p[1] - hem, Math.max(neck + 0.012 - v - p[1], Math.abs(p[0]) - 0.075));
    },
    legs: (from, to) => (p) => Math.min(p[1] - from, to - p[1]),
    feet: (p) => ankle + 0.015 - p[1],
    arm: (from, to) => (p) => (p[1] > at.spine_03[1] ? Math.min(Math.abs(p[0]) - from, to - Math.abs(p[0])) : -1),
  };
}

const salwar = (C, color) => (p) => {
  const bag = 0.03 * smooth(C.ankle + 0.12, C.knee, p[1]) * smooth(C.waist, C.waist - 0.22, p[1]);
  const gather = 0.007 * Math.max(0, Math.sin(p[1] * 230 + Math.sin(p[0] * 90 + p[2] * 70) * 1.4)) * smooth(C.ankle + 0.26, C.ankle + 0.04, p[1]);
  return 0.009 + bag + gather;
};

const OUTFITS = {
  // the city's guard (src/body/guard-body.js), cut to fit: a long white jama to the shins, a sleeveless red
  // coat open down the front over it, a steel char-aina in a brass frame on the chest held by leather straps,
  // steel forearm guards, a striped patka with a long end, churidar and red jutti. Head, turban, veil, shield
  // and sword are the old guard's own, worn by src/body/skinned-body.js.
  guard: {
    sex: 'male',
    game: true,
    budget: 12000,
    skirt: { color: 0xe6dac2, trim: 0x7c2c24, motif: 0xc99a6a, heart: 0xb0603c },
    colors: { skin: 0xc0947a, eyes: 0x241610, brows: 0x1a100a },
    make(B) {
      const C = cuts(B), cuff = C.wrist - 0.025, hem = C.waist - 0.05, sz = B.at.spine_02[2];
      const plate = (hx, y0, y1, r) => (p) => {
        if (p[2] < sz) return -1;
        const qx = Math.abs(p[0]) - hx + r, qy = Math.abs(p[1] - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
        return r - (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0));
      };
      const cy = C.neck - 0.22, y0 = cy - 0.1, y1 = cy + 0.1;
      const front = plate(0.092, y0, y1, 0.02);
      // the boss, a ring round it and eight studs on the steel
      const boss = (p) => {
        if (p[2] < sz) return -1;
        const dx = p[0], dy = p[1] - cy, d = Math.hypot(dx, dy);
        let f = Math.max(0.021 - d, 0.0045 - Math.abs(d - 0.043));
        for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; f = Math.max(f, 0.0075 - Math.hypot(dx - Math.cos(a) * 0.066, dy - Math.sin(a) * 0.074)); }
        return f;
      };
      const { bone, at } = B;
      const torso = (p) => { const k = smooth(at.spine_02[1], at.spine_03[1] + 0.04, p[1]); return new Map([[bone.spine_03, k], [bone.spine_02, 1 - k]]); };
      const nearPlates = (p, w) => {
        const k = 1 - smooth(0, 0.05, -front(p));
        if (k <= 0) return w;
        const out = new Map();
        for (const [j, x] of w) out.set(j, x * (1 - k));
        for (const [j, x] of torso(p)) out.set(j, (out.get(j) ?? 0) + x * k);
        return out;
      };
      // the straps: from the plate's top corners up over the shoulders and down the back
      const strap = (p) => {
        if (p[1] > C.neck + 0.05 || Math.abs(p[0]) > C.shoulder - 0.04) return -1;
        if (p[2] > sz ? p[1] < y1 - 0.012 : p[1] < C.neck - 0.24) return -1;
        return 0.0095 - Math.abs(Math.abs(p[0]) - 0.076 - 0.012 * smooth(y1, C.neck + 0.03, p[1]));
      };
      const coat = (p) => Math.min(C.top(hem, C.shoulder + 0.012, 0.045)(p), p[2] < 0 ? 1 : Math.abs(p[0]) - 0.058);
      const under = (field, over) => (p) => Math.min(field(p), 0.015 - over(p));
      const robe = 0xe9dfcc, red = 0x7c2c24;
      // where the old guard's rigid pieces go (src/body/skinned-body.js): the sash's front and side, the back
      const sashY = C.waist - 0.01, cz = at.pelvis[2], backY = C.neck - 0.3;
      B.marks = {
        sash: [sashY, cz + outline(B.body, sashY, 0, cz) + 0.062, outline(B.body, sashY, Math.PI / 2, cz) + 0.062],
        back: [backY, cz - outline(B.body, backY, Math.PI, cz) - 0.03],
      };
      const coatTop = shell(B.body, under(coat, front), 0.023, red, null, { weights: nearPlates });
      // fitted at the waist, the fullness falling from the hips (16 Dec: "his waist is too wide")
      const skirts = skirt(B, { top: C.waist, hem: C.ankle + 0.15, off: 0.03, flare: 0.1, curve: 1.9, folds: 0.016, color: robe,
        over: [{ hem: C.knee - 0.05, out: 0.018, color: red, gap: 0.9 }] });
      return {
        cover: [C.legs(C.ankle + 0.02, C.waist), C.top(hem, cuff), C.feet, (p) => p[1] - (C.neck + 0.035)],
        cloth: [
          shell(B.body, C.legs(C.ankle + 0.015, C.waist + 0.03), salwar(C), 0xd8d0c0),
          shell(B.body, under(C.top(hem, cuff, 0), coat), 0.012, robe), // closed at the throat, under the veil
          coatTop,
          { ...shell(B.body, strap, 0.034, 0x8a5a44, null, { fine: 2 }), mat: 'leather' },
          { ...shell(B.body, C.feet, 0.009, 0x8a3a2a), outer: true, mat: 'leather' },
          ...skirts,
          ...sash(B, { y: C.waist - 0.01, off: 0.048, color: 0xffffff, long: 0.36, wide: 0.7, tall: 0.6 }).map((L) => ({ ...L, mat: 'sash' })),
          ...turban(B, { color: 0xd88d2a, second: 0xd88d2a, tail: 0.2, tailOnly: true }),
        ],
        metal: [
          { ...shell(B.body, (p) => front(p) - 0.006, 0.036, 0xffffff, null, { fine: 1, weights: torso, face: 1 }), mat: 'steel' },
          { ...shell(B.body, (p) => Math.min(front(p) + 0.003, 0.011 - front(p)), 0.045, 0xffffff, null, { fine: 2, weights: torso, face: 1 }), mat: 'brass' },
          { ...shell(B.body, boss, 0.05, 0xffffff, null, { fine: 2, weights: torso, face: 1 }), mat: 'brass' },
          // zari: gold borders on every edge of the red coat, its skirt's opening and hem (19 Dec: the plain
          // coat read as cheap)
          trim(coatTop, 0.018), trim(skirts[1], 0.024, 0.003),
          { ...shell(B.body, C.arm(C.elbow + 0.06, C.wrist - 0.02), 0.022, 0xffffff), mat: 'steel' },
          { ...shell(B.body, C.arm(C.wrist - 0.04, C.wrist - 0.02), 0.027, 0xffffff), mat: 'brass' },
          { ...shell(B.body, C.arm(C.elbow + 0.06, C.elbow + 0.08), 0.027, 0xffffff), mat: 'brass' },
        ],
      };
    },
  },
  townsman: {
    sex: 'male',
    skirt: { color: 0x4a6a78, trim: 0xc9a44a, motif: 0xb9c6b0, heart: 0xd8b45a },
    colors: { skin: 0xa87c62, eyes: 0x241610, brows: 0x1a100a },
    make(B) {
      const C = cuts(B), cuff = C.wrist - 0.03, hem = C.waist - 0.05;
      return {
        cover: [C.legs(C.ankle + 0.02, C.waist), C.top(hem, cuff), C.feet],
        cloth: [
          shell(B.body, C.legs(C.ankle + 0.015, C.waist + 0.03), salwar(C), 0xcfc4ac),
          shell(B.body, C.top(hem, cuff, 0.04), 0.014, 0x4a6a78, 'buti'),
          shell(B.body, C.arm(cuff - 0.035, cuff), 0.018, 0xc9a44a),
          shell(B.body, C.feet, 0.008, 0x5a3a24),
          ...skirt(B, { top: C.waist, hem: C.knee + 0.1, off: 0.043, flare: 0.035, folds: 0.007 }),
          ...sash(B, { y: C.waist - 0.01, off: 0.058, color: 0x8a2a20 }),
          ...turban(B, { color: 0xb02a48, second: 0x96203c }),
        ],
        metal: [],
      };
    },
  },
  townswoman: {
    sex: 'female',
    skirt: { color: 0xb04a1c, trim: 0x7a1c30, motif: 0xe8b83a, heart: 0xf0e0b0 },
    colors: { skin: 0xb88a6c, eyes: 0x241610, brows: 0x1c120c },
    make(B) {
      const C = cuts(B), cuff = C.elbow + 0.05, hem = C.waist - 0.03;
      return {
        cover: [C.legs(C.ankle + 0.07, C.waist), C.top(hem, cuff), C.feet],
        cloth: [
          shell(B.body, C.top(hem, cuff, 0.015), 0.009, 0x2e6a5a, 'buti'),
          shell(B.body, C.arm(cuff - 0.03, cuff), 0.012, 0xd0a040),
          shell(B.body, C.arm(C.wrist - 0.05, C.wrist - 0.022), 0.006, 0xd8a832),
          shell(B.body, C.legs(C.ankle + 0.015, C.knee), 0.007, 0x6a2a18),
          shell(B.body, C.feet, 0.007, 0x7a3020),
          ...skirt(B, { top: C.waist + 0.01, hem: C.ankle + 0.045, off: 0.018, flare: 0.13, folds: 0.016 }),
          ...sash(B, { y: C.waist, off: 0.036, color: 0x6a1a30 }),
          ...dupatta(B, { color: 0x9a1f2c, trim: 0xd8a832 }),
        ],
        metal: [],
      };
    },
  },
};

// ---------------------------------------------------------------------------------------- packing
/** The rotation of a column-major matrix without scale, as [x, y, z, w]. */
function quaternion(m) {
  const [a, b, c] = [m[0], m[4], m[8]], [d, e, f] = [m[1], m[5], m[9]], [g, h, i] = [m[2], m[6], m[10]];
  const w = Math.sqrt(Math.max(0, 1 + a + e + i)) / 2;
  const x = Math.sqrt(Math.max(0, 1 + a - e - i)) / 2, y = Math.sqrt(Math.max(0, 1 - a + e - i)) / 2, z = Math.sqrt(Math.max(0, 1 - a - e + i)) / 2;
  return [Math.sign(h - f || 1) * x, Math.sign(c - g || 1) * y, Math.sign(d - b || 1) * z, w];
}

/** Shared vertices joined, the layer thinned towards `ratio` of its triangles. */
function pack(layer, ratio) {
  const color = linear(layer.color);
  const ids = new Map(), verts = [], idx = [];
  for (const t of layer.tris) {
    const tri = t.map((v) => {
      const k = v.p.map((x) => Math.round(x * 1e4)).join() + '|' + v.n.map((x) => Math.round(x * 20)).join() + '|' + (v.uv?.[0] ?? '');
      if (!ids.has(k)) { ids.set(k, verts.length); verts.push(v); }
      return ids.get(k);
    });
    if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[2] !== tri[0]) idx.push(...tri);
  }
  let out = new Uint32Array(idx);
  if (!layer.keep && ratio < 1 && out.length > 90) {
    const P = new Float32Array(verts.flatMap((v) => v.p)), N = new Float32Array(verts.flatMap((v) => v.n));
    // cloth lies within a centimetre or two of the layer over it: it may move only a few millimetres
    [out] = MeshoptSimplifier.simplifyWithAttributes(out, P, 3, N, 3, [0.5, 0.5, 0.5], null, Math.floor((out.length * ratio) / 3) * 3, layer.flat || layer.outer ? 0.012 : 0.003, ['LockBorder']);
  }
  // cloth seen from both sides: the triangles again, facing in
  let n = Array.from(out);
  const extra = [];
  if (layer.both) for (let i = 0; i < n.length; i += 3) extra.push(n[i], n[i + 2], n[i + 1]);
  return { verts, idx: n, back: extra, color, print: layer.print, flat: layer.flat, mat: layer.mat ?? 'cloth', cyl: layer.cyl };
}

/** Where a triangle of tight cloth falls in the weave: flattened along the axis it faces most. */
function project(layer, tri) {
  const [a, b, c] = tri.map((i) => layer.verts[i].p);
  const n = cross(sub(b, a), sub(c, a)).map(Math.abs);
  const axis = n[0] > n[2] && n[0] > n[1] ? 0 : n[1] > n[2] ? 1 : 2;
  const left = layer.print ? HALF : 0;
  return {
    axis,
    uv: (p) => [(left + clamp((axis === 0 ? p[2] : p[0]) + 1, 0.04, 1.96) * PX) / TEX, clamp((axis === 1 ? p[2] + 1 : 2 - p[1]) * PX, 4, HALF - 4) / TEX],
  };
}

/** Texture coordinates in metres (the game's textures repeat by the metre): round the body for a skirt, else
 * flattened along the axis the triangle faces most. */
function metres(layer, tri) {
  if (layer.cyl != null) {
    const R = 0.2, round = (p) => Math.atan2(p[0], p[2] - layer.cyl) * R;
    const us = tri.map((i) => round(layer.verts[i].p));
    const wrap = Math.max(...us) - Math.min(...us) > Math.PI * R; // across the seam at the back
    return { axis: wrap ? 4 : 5, uv: (p) => { const u = round(p); return [wrap && u < 0 ? u + Math.PI * 2 * R : u, -p[1]]; } };
  }
  const [a, b, c] = tri.map((i) => layer.verts[i].p);
  const n = cross(sub(b, a), sub(c, a)).map(Math.abs);
  const axis = n[0] > n[2] && n[0] > n[1] ? 0 : n[1] > n[2] ? 1 : 2;
  return { axis, uv: (p) => [axis === 0 ? p[2] : p[0], axis === 1 ? p[2] : -p[1]] };
}

function primitive(doc, buffer, layers, material, game = false) {
  const P = [], N = [], C = [], J = [], W = [], T = [], I = [];
  for (const L of layers) {
    for (const [list, flip] of [[L.idx, 1], [L.back, -1]]) {
      const map = new Map();
      for (let t = 0; t < list.length; t += 3) {
        const tri = list.slice(t, t + 3);
        const own = !game && L.verts[tri[0]].uv;
        const flat = game ? metres(L, tri) : !own && !L.flat ? project(L, tri) : null;
        for (const i of tri) {
          const key = i * 8 + (flat?.axis ?? 3);
          if (!map.has(key)) {
            const v = L.verts[i];
            map.set(key, P.length / 3);
            P.push(...v.p); N.push(...v.n.map((x) => x * flip)); C.push(...L.color.map((x) => (flip < 0 ? x * 0.6 : x)));
            T.push(...((own && v.uv) || flat?.uv(v.p) || SKIN_UV));
            const top = [...v.w].sort((a, b) => b[1] - a[1]).slice(0, 4);
            const sum = top.reduce((s, [, x]) => s + x, 0);
            for (let c = 0; c < 4; c++) { J.push(top[c]?.[0] ?? 0); W.push((top[c]?.[1] ?? 0) / sum); }
          }
          I.push(map.get(key));
        }
      }
    }
  }
  const acc = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  return doc.createPrimitive().setMaterial(material)
    .setIndices(acc('SCALAR', new Uint16Array(I)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(P)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(N)))
    .setAttribute('COLOR_0', acc('VEC3', new Float32Array(C)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(T)))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(J)))
    .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(W)));
}

async function write(name, B, cloth, metal, image, game = false) {
  const doc = new Document(), buffer = doc.createBuffer(), { gltf } = B;
  const nodes = gltf.nodes.map((n) => {
    const x = doc.createNode(n.name);
    if (n.translation) x.setTranslation(n.translation);
    if (n.rotation) x.setRotation(n.rotation);
    return x;
  });
  const children = new Set();
  gltf.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => {
    children.add(c);
    if (gltf.nodes[c].mesh == null) nodes[i].addChild(nodes[c]);
  }));
  const skin = doc.createSkin();
  for (const j of gltf.skins[0].joints) skin.addJoint(nodes[j]);
  // the cloth's bones (skirt, sash ends, turban tail), hung from a bone of the body: unturned in the bind
  // pose, so each sits where its pivot is
  const made = {};
  for (const [name, k] of Object.entries(B.bone)) made[name] = nodes[gltf.skins[0].joints[k]];
  const ibm = [...B.ibm.flat()];
  const into = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  const placed = {};
  for (const bone of B.rig) {
    const node = doc.createNode(bone.name);
    if (bone.parent in B.bone) {
      const turnBack = B.ibm[B.bone[bone.parent]]; // the parent's inverse bind matrix: into its own axes
      node.setTranslation(into(turnBack, bone.pos));
      node.setRotation(quaternion(turnBack));
    } else node.setTranslation(bone.pos.map((x, c) => x - placed[bone.parent][c]));
    if (bone.tip) node.setExtras({ tip: bone.tip });
    made[bone.parent].addChild(node);
    made[bone.name] = node;
    placed[bone.name] = bone.pos;
    skin.addJoint(node);
    ibm.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -bone.pos[0], -bone.pos[1], -bone.pos[2], 1);
  }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(ibm)).setBuffer(buffer));
  const mesh = doc.createMesh(name);
  const material = (id, metalness, roughness) => doc.createMaterial(id).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(metalness).setRoughnessFactor(roughness);
  if (game) {
    // a part a material, named for the game's material it is drawn with (src/body/skinned-body.js)
    const by = new Map();
    for (const L of [...cloth, ...metal]) { if (!by.has(L.mat)) by.set(L.mat, []); by.get(L.mat).push(L); }
    for (const [id, layers] of by) mesh.addPrimitive(primitive(doc, buffer, layers, material(id, id === 'brass' || id === 'steel' ? 1 : 0, 0.8), true));
    // where the eyes were: the sculpted head is fitted to them
    made.Head.setExtras({ head: { at: wornHead(B), size: WORN_HEAD }, ...B.marks });
  } else {
    const texture = doc.createTexture(name).setImage(image).setMimeType('image/png');
    mesh.addPrimitive(primitive(doc, buffer, cloth, material('cloth', 0, 0.86).setBaseColorTexture(texture)));
    if (metal.length) mesh.addPrimitive(primitive(doc, buffer, metal, material('metal', 0.6, 0.38)));
  }
  const root = gltf.scenes[gltf.scene ?? 0].nodes;
  const scene = doc.createScene();
  nodes.forEach((n, i) => { if (!children.has(i) && root.includes(i)) scene.addChild(n); });
  const armature = nodes[root[0]];
  armature.addChild(doc.createNode(name + '_mesh').setMesh(mesh).setSkin(skin));
  // the mesh nodes of the body files are not carried over
  gltf.nodes.forEach((n, i) => { if (n.mesh != null) nodes[i].dispose(); });
  await new NodeIO().write(`${DIR}/${name}.glb`, doc);
}

await MeshoptSimplifier.ready;
const bodies = { male: load('male'), female: load('female') };
for (const [name, o] of Object.entries(OUTFITS)) {
  const B = bodies[o.sex];
  B.rig = [];
  B.joints = B.gltf.skins[0].joints.length;
  const { cover, cloth, metal } = o.make(B);
  const image = canvas();
  paintWeave(image);
  paintSkirt(image, o.skirt);
  // the skin that shows: not under any of the clothes (2 cm kept under each edge)
  const skin = { tris: cut(B.body.tris, (p) => 0.02 - Math.max(...cover.map((f) => f(p)))), color: o.colors.skin, flat: true, mat: 'skin' };
  const face = [{ tris: B.eyes.tris, color: o.colors.eyes, flat: true }, { tris: B.brows.tris, color: o.colors.brows, flat: true }];
  const eyes = B.eyes.verts;
  B.eyesAt = [0, 1, 2].map((c) => eyes.reduce((s, v) => s + v.p[c], 0) / eyes.length);
  // hair: the back and sides of the skull, so nobody is bald below a turban
  const head = B.at.Head[1];
  const hair = { outer: true, ...shell(B.body, (p) => Math.min(p[1] - (head + 0.045 + Math.max(0, p[2] + 0.02) * 0.9), -p[2] + 0.02 + Math.max(0, p[1] - head - 0.14) * 3), 0.006, o.colors.brows) };
  for (const L of metal) L.keep = !L.fine; // refined pieces are thinned again (only where flat)
  // the game's cloth leans towards the dyes, as the city's guards' does (render/materials.js towardDye)
  if (o.game) for (const L of cloth) if ((L.mat ?? 'cloth') === 'cloth') L.color = towardDye(L.color, 0.4);
  const all = o.game ? [skin, ...cloth, ...metal] : [skin, ...face, hair, ...cloth, ...metal];
  // thin what can be thinned until the whole person fits the budget
  let ratio = 1, packed;
  for (let tries = 0; tries < 12; tries++) {
    packed = all.map((L) => pack(L, L === skin || L === face[1] ? ratio * 0.8 : ratio));
    const n = packed.reduce((s, L) => s + (L.idx.length + L.back.length) / 3, 0);
    if (n <= (o.budget ?? BUDGET)) break;
    ratio *= 0.85;
  }
  const tris = packed.reduce((s, L) => s + (L.idx.length + L.back.length) / 3, 0);
  await write(name, B, packed.slice(0, all.length - metal.length), packed.slice(all.length - metal.length), png(image), o.game);
  console.log(`${name}: ${tris} triangles`, process.env.LAYERS ? packed.map((L) => (L.idx.length + L.back.length) / 3).join() : '');
}
