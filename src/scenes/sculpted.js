// The forecourt's animals, sculpted in code (sdfmesh.js): soft shapes blended into one smooth skin, in the
// same stylised look as the people. All face +z with the ground at y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Seg, Ell, smin, polygonize, paint } from '../sdfmesh.js';
import { sweep } from '../animals.js';
import { flat, toPalette } from '../render/materials.js';
import { box } from '../world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** A signed-distance field: primitives joined with a soft seam k wide. */
function blend(list) {
  return (x, y, z) => {
    let d = 1e9;
    for (const [prim, k] of list) d = smin(d, prim.d(x, y, z), k);
    return d;
  };
}

/** Sculpt a field into a mesh, with blank uvs so it merges with other geometry. */
function sculpt(sdf, min, max, cell, colour) {
  const g = polygonize(sdf, min, max, cell);
  if (colour) paint(g, colour);
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

/** Where a ray from inside the body comes out of its skin, pushed `out` beyond. */
function skin(sdf, from, dir, out = 0) {
  const d = dir.clone().normalize(), p = from.clone();
  let t = 0;
  while (t < 3 && sdf(p.x, p.y, p.z) < 0) p.copy(from).addScaledVector(d, t += 0.02);
  return p.addScaledVector(d, out);
}

/** A cloth fitted over a back: rows along z, each arching from one flank over the top to the other. */
function drape(sdf, axisY, z0, z1, A, out, nz = 14, na = 28) {
  const pos = [], idx = [], rows = [];
  for (let i = 0; i <= nz; i++) {
    const z = z0 + (z1 - z0) * i / nz, row = [];
    for (let j = 0; j <= na; j++) {
      const a = -A + 2 * A * j / na;
      const p = skin(sdf, V(0, axisY, z), V(Math.sin(a), Math.cos(a), 0), out);
      row.push(p); pos.push(p.x, p.y, p.z);
    }
    rows.push(row);
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) {
    const a = i * (na + 1) + j, b = a + na + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // the four hems, as point lists
  const hems = [rows[0], rows[nz], rows.map((r) => r[0]), rows.map((r) => r[na])];
  return { geo, hems };
}

const hem = (pts, r = 0.035) => sweep(pts, [r, r], { radial: 6, tubular: pts.length * 2, cap: false });

/** Soft patches of lighter and darker colour, darker towards the ground. */
function hideColour(base, spots, spotAt) {
  const b = new THREE.Color(base), s = new THREE.Color(spots ?? base);
  return (x, y, z, nx, ny) => {
    const n = Math.sin(x * 5.3 + Math.sin(z * 3.1) * 2) * Math.sin(y * 4.7 + x) * Math.sin(z * 4.1 + y * 2);
    const shade = 0.82 + Math.min(1, y / 2.2) * 0.2 + n * 0.07 + ny * 0.05;
    const k = spotAt ? Math.min(1, Math.max(0, spotAt(x, y, z) + n * 0.6)) : 0;
    return [(b.r + (s.r - b.r) * k) * shade, (b.g + (s.g - b.g) * k) * shade, (b.b + (s.b - b.b) * k) * shade];
  };
}

// ------------------------------------------------------------------ the elephant

const seg = (a, b, r0, r1, o) => new Seg(a, b, r0, r1, o);
const ell = (c, r, rot) => new Ell(c, r, rot);

/** An Indian elephant's body, head and legs (no ears, trunk or tail: they move). */
function elephantBody() {
  const list = [
    [ell([0, 2.02, -0.3], [0.86, 0.9, 1.28]), 0],
    [ell([0, 2.36, -0.25], [0.66, 0.66, 1.02]), 0.35], // the high, rounded back
    [ell([0, 2.05, -1.12], [0.78, 0.84, 0.62]), 0.25], // rump
    [ell([0, 2.12, 0.62], [0.76, 0.84, 0.68]), 0.25], // shoulders
    [ell([0, 1.6, -0.2], [0.72, 0.56, 0.95]), 0.3], // belly
    [seg([0, 2.35, 0.8], [0, 2.55, 1.4], 0.64, 0.5), 0.22], // neck
    [ell([0, 2.62, 1.58], [0.5, 0.64, 0.5]), 0.16], // skull
    [ell([-0.2, 3.04, 1.52], [0.29, 0.27, 0.31]), 0.14], // the two domes of the brow
    [ell([0.2, 3.04, 1.52], [0.29, 0.27, 0.31]), 0.14],
    [seg([0, 2.62, 1.88], [0, 2.22, 2.06], 0.34, 0.31, { sx: 1.15 }), 0.18], // face down to the trunk
    [seg([0, 2.14, 1.6], [0, 1.82, 1.86], 0.27, 0.11), 0.12], // lower jaw and lip
  ];
  for (const s of [-1, 1]) {
    list.push([seg([s * 0.22, 2.3, 1.78], [s * 0.3, 2.02, 2.04], 0.17, 0.13), 0.09]); // tusk sockets
    list.push([ell([s * 0.44, 2.72, 1.8], [0.12, 0.09, 0.12]), 0.07]); // brow ridge over the eye
    // front legs, nearly straight
    list.push([seg([s * 0.5, 2.0, 0.66], [s * 0.54, 1.05, 0.76], 0.4, 0.26), 0.2]);
    list.push([seg([s * 0.54, 1.05, 0.76], [s * 0.54, 0.3, 0.74], 0.26, 0.21), 0.08]);
    list.push([seg([s * 0.54, 0.26, 0.76], [s * 0.54, 0.1, 0.8], 0.24, 0.29), 0.08]);
    // hind legs, with a knee
    list.push([seg([s * 0.48, 1.95, -1.05], [s * 0.53, 1.12, -0.92], 0.46, 0.27), 0.22]);
    list.push([seg([s * 0.53, 1.12, -0.92], [s * 0.53, 0.5, -1.16], 0.27, 0.2), 0.1]);
    list.push([seg([s * 0.53, 0.5, -1.16], [s * 0.53, 0.1, -1.06], 0.21, 0.27), 0.08]);
  }
  const f = blend(list);
  return (x, y, z) => Math.max(f(x, y, z), -y + 0.005); // flat soles
}

const EAR = [0.5, 2.7, 1.3];
function elephantEar(s) {
  const c = (x, y, z) => [s * x, y, z];
  return blend([
    [ell(c(0.76, 2.5, 1.06), [0.075, 0.6, 0.44], [0, s * 0.55, 0]), 0],
    [ell(c(0.8, 2.02, 1.13), [0.055, 0.32, 0.22], [0, s * 0.55, 0]), 0.16],
    [ell(c(0.64, 2.86, 1.16), [0.09, 0.3, 0.3], [0, s * 0.55, 0]), 0.14],
    [seg(c(0.4, 2.76, 1.36), c(0.66, 2.68, 1.18), 0.13, 0.08), 0.1], // the root
  ]);
}

const TRUNK = [0, 2.3, 2.05];
function elephantTrunk() {
  const pts = [[0, 2.38, 1.98], [0, 1.85, 2.3], [0, 1.25, 2.42], [0, 0.72, 2.32], [0, 0.44, 2.3], [0, 0.4, 2.5]];
  const r = [0.3, 0.23, 0.17, 0.125, 0.095, 0.08];
  const f = blend(pts.slice(1).map((p, i) => [seg(pts[i], p, r[i], r[i + 1]), 0.05]));
  // the skin's creases
  return (x, y, z) => f(x, y, z) + (y < 2.0 ? Math.sin((y + z * 0.3) * 36) * 0.007 : 0);
}

const TAIL = [0, 2.35, -1.68];
function elephantTail() {
  return blend([
    [seg([0, 2.38, -1.62], [0, 1.6, -1.92], 0.12, 0.06), 0],
    [seg([0, 1.6, -1.92], [0, 0.95, -1.86], 0.06, 0.045), 0.04],
    [ell([0, 0.8, -1.86], [0.075, 0.19, 0.075]), 0.05],
  ]);
}

const tusk = (s) => sweep([[s * 0.29, 2.08, 2.0], [s * 0.4, 1.62, 2.42], [s * 0.4, 1.56, 2.82], [s * 0.34, 1.72, 3.04]], [0.085, 0.07, 0.04, 0.008], { radial: 10, tubular: 22 });

/** Eyes and toenails, found on the skin of the body. */
function elephantDetails(body) {
  const eyes = [], nails = [];
  for (const s of [-1, 1]) {
    const e = skin(body, V(0, 2.6, 1.66), V(s, 0.02, 0.42));
    eyes.push(new THREE.SphereGeometry(0.052, 12, 9).translate(e.x, e.y, e.z));
    for (const z of [0.78, -1.06]) for (let k = -1; k <= 1; k++) {
      const p = skin(body, V(s * 0.54, 0.11, z), V(k * 0.55, -0.02, 1), -0.02);
      nails.push(new THREE.SphereGeometry(0.075, 10, 8).scale(1, 1.25, 0.6).rotateY(k * 0.5).translate(p.x, p.y, p.z));
    }
  }
  return { eyes, nails };
}

/**
 * The elephant in one piece for a statue, coarser: a list of geometries to add in a single stone material.
 */
export function elephantStatueParts() {
  const body = elephantBody();
  const parts = [
    sculpt(body, [-1.05, 0, -1.85], [1.05, 3.45, 2.35], 0.08),
    sculpt(elephantEar(-1), [-1.3, 1.6, 0.4], [-0.2, 3.3, 1.7], 0.05),
    sculpt(elephantEar(1), [0.2, 1.6, 0.4], [1.3, 3.3, 1.7], 0.05),
    sculpt(elephantTrunk(), [-0.4, 0.25, 1.6], [0.4, 2.75, 2.75], 0.05),
    sculpt(elephantTail(), [-0.22, 0.55, -2.1], [0.22, 2.55, -1.45], 0.045),
    tusk(-1), tusk(1),
  ];
  const { eyes, nails } = elephantDetails(body);
  return [...parts, ...eyes, ...nails];
}

/** The statue's saddle cloth, fitted over its back: the cloth and its hems. */
export function elephantStatueCloth() {
  const cloth = drape(elephantBody(), 1.95, -1.0, 0.64, 1.85, 0.045);
  return { cloth: cloth.geo, hems: cloth.hems.map((h) => hem(h, 0.04)) };
}

/**
 * The king's elephant, dressed for court: a painted brow, a crimson cloth fitted over its back, a howdah
 * under a canopy. Returns the group with its moving parts (ears, trunk, tail).
 */
export function royalElephant() {
  const root = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const mesh = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const part = (geo, pivot) => {
    const g = new THREE.Group(); g.position.set(...pivot);
    mesh(g, geo.translate(-pivot[0], -pivot[1], -pivot[2]), skinMat);
    root.add(g);
    return g;
  };
  const GREY = 0x827a74, PINK = 0xb08a7c;
  const body = elephantBody();
  mesh(root, sculpt(body, [-1.05, 0, -1.85], [1.05, 3.45, 2.35], 0.055, hideColour(GREY, PINK, (x, y, z) => (z > 1.85 && y < 2.5 ? 0.35 : 0))), skinMat);
  const ears = [-1, 1].map((s) => part(
    sculpt(elephantEar(s), [s < 0 ? -1.3 : 0.2, 1.6, 0.4], [s < 0 ? -0.2 : 1.3, 3.3, 1.7], 0.036, hideColour(GREY, PINK, (x, y) => (Math.abs(x) - 0.78) * 4 + (2.25 - y) * 0.8)),
    [s * EAR[0], EAR[1], EAR[2]]));
  const trunk = part(sculpt(elephantTrunk(), [-0.4, 0.25, 1.6], [0.4, 2.75, 2.75], 0.036, hideColour(GREY, PINK, (x, y) => (1.9 - y) * 0.45)), TRUNK);
  const tail = part(sculpt(elephantTail(), [-0.22, 0.55, -2.1], [0.22, 2.55, -1.45], 0.036, hideColour(0x6c6560)), TAIL);

  // ---- tusks, eyes, nails and the court dress (plain colours)
  const dress = new THREE.Group(); root.add(dress);
  const ivory = flat(0xe8e0cc, 0.5), eye = flat(0x140c08, 0.25), gold = flat(0xd9a82e, 0.35, { metalness: 0.9 });
  const red = flat(0x8a1420, 0.9, { side: THREE.DoubleSide }), blue = flat(0x1f3470, 0.9, { side: THREE.DoubleSide }), paintM = flat(0xd8a030, 0.8);
  const add = (geo, mat) => mesh(dress, geo, mat);
  const { eyes, nails } = elephantDetails(body);
  eyes.forEach((g) => add(g, eye));
  nails.forEach((g) => add(g, ivory));
  for (const s of [-1, 1]) {
    add(tusk(s), ivory);
    add(new THREE.TorusGeometry(0.095, 0.022, 8, 18).rotateX(Math.PI / 2 - 0.75).translate(s * 0.37, 1.78, 2.27), gold);
    for (const z of [0.75, -1.1]) add(new THREE.TorusGeometry(0.24, 0.028, 8, 24).rotateX(Math.PI / 2).translate(s * 0.54, 0.34, z), gold); // anklets
  }
  // the cloth over the back: red, a blue field on it, gold hems with tassels
  const cloth = drape(body, 1.95, -1.02, 0.66, 1.9, 0.035);
  add(cloth.geo, red);
  cloth.hems.forEach((h) => add(hem(h), gold));
  const inner = drape(body, 1.95, -0.72, 0.36, 1.45, 0.05);
  add(inner.geo, blue);
  inner.hems.forEach((h) => add(hem(h, 0.022), gold));
  for (const side of [cloth.hems[2], cloth.hems[3]]) side.forEach((p, i) => {
    if (i % 2) return;
    add(new THREE.ConeGeometry(0.045, 0.17, 7).translate(p.x * 1.02, p.y - 0.11, p.z), gold);
    add(new THREE.SphereGeometry(0.03, 8, 6).translate(p.x * 1.02, p.y - 0.02, p.z), red);
  });
  for (const s of [-1, 1]) { // a sun on each flank
    const p = skin(body, V(0, 1.9, -0.18), V(s, 0, 0), 0.07);
    add(new THREE.CircleGeometry(0.2, 24).rotateY(s * Math.PI / 2).translate(p.x, p.y, p.z), gold);
    for (let k = 0; k < 12; k++) add(new THREE.ConeGeometry(0.035, 0.13, 4).rotateX(k * Math.PI / 6).translate(p.x, p.y + Math.cos(k * Math.PI / 6) * 0.28, p.z + Math.sin(k * Math.PI / 6) * 0.28), gold);
  }
  // the painted brow and the gold frontlet on it
  const onBrow = (x, y, out) => skin(body, V(x * 0.6, y - 0.15, 1.5), V(x * 0.45, 0.18, 1), out);
  for (const [y, r, mat, out] of [[2.82, 0.19, paintM, 0.012], [2.82, 0.085, red, 0.022]]) {
    const p = onBrow(0, y, out);
    add(new THREE.CircleGeometry(r, 22).rotateX(-0.2).translate(p.x, p.y, p.z), mat);
  }
  const chain = [];
  for (let k = -4; k <= 4; k++) {
    const p = onBrow(k * 0.11, 3.1 - k * k * 0.012, 0.025);
    chain.push(p);
    add(new THREE.SphereGeometry(0.045, 8, 6).translate(p.x, p.y, p.z), gold);
    if (k % 2 === 0) add(new THREE.ConeGeometry(0.03, 0.14, 6).rotateX(Math.PI).translate(p.x, p.y - 0.1, p.z + 0.02), gold);
  }
  add(hem(chain, 0.018), gold);
  // the howdah on the top of its back
  const top = skin(body, V(0, 2.2, -0.2), V(0, 1, 0)).y;
  const at = (g, x, y, z) => g.translate(x, top + y, z - 0.2);
  add(at(box(1.2, 0.16, 1.35), 0, 0.08, 0), gold);
  add(at(box(1.0, 0.12, 1.15), 0, 0.2, 0), red);
  for (const s of [-1, 1]) {
    add(at(box(0.06, 0.34, 1.25), s * 0.58, 0.34, 0), red);
    add(at(new THREE.CylinderGeometry(0.04, 0.04, 1.34, 8).rotateX(Math.PI / 2), s * 0.58, 0.53, 0), gold);
    for (let k = -3; k <= 3; k++) add(at(new THREE.SphereGeometry(0.035, 8, 6), s * 0.615, 0.34, k * 0.17), gold);
    for (const z of [-0.6, 0.6]) {
      add(at(new THREE.CylinderGeometry(0.028, 0.038, 1.15, 8), s * 0.55, 0.75, z), gold);
      add(at(new THREE.SphereGeometry(0.055, 10, 8), s * 0.55, 1.34, z), gold);
    }
  }
  add(at(box(1.16, 0.34, 0.06), 0, 0.34, -0.66), red);
  add(at(new THREE.SphereGeometry(0.85, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.9, 0.55, 0.95), 0, 1.34, 0), red);
  add(at(new THREE.TorusGeometry(0.765, 0.035, 8, 40).rotateX(Math.PI / 2).scale(1, 1, 1.055), 0, 1.35, 0), gold);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    add(at(new THREE.ConeGeometry(0.035, 0.13, 6).rotateX(Math.PI), Math.cos(a) * 0.76, 1.25, Math.sin(a) * 0.8), k % 2 ? gold : blue);
  }
  add(at(new THREE.ConeGeometry(0.085, 0.38, 10), 0, 1.98, 0), gold);
  // one mesh a material for the dress
  const byMat = new Map();
  for (const m of [...dress.children]) {
    toPalette(m);
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'surface', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!byMat.has(m.material)) byMat.set(m.material, []);
    byMat.get(m.material).push({ g, m });
  }
  for (const [mat, list] of byMat) {
    const merged = mergeGeometries(list.map((l) => l.g), false);
    if (!merged) continue; // left as they are
    list.forEach((l) => dress.remove(l.m));
    mesh(dress, merged, mat);
  }
  return { root, ears, trunk, tail };
}

// ------------------------------------------------------------------ the peacock

let BIRD = null;
function peacockBody() {
  if (BIRD) return BIRD;
  const sdf = blend([
    [ell([0, 0.54, -0.02], [0.135, 0.15, 0.25], [-0.25, 0, 0]), 0],
    [ell([0, 0.56, 0.14], [0.115, 0.135, 0.13]), 0.06], // breast
    [seg([0, 0.6, 0.18], [0, 0.82, 0.29], 0.072, 0.036), 0.05], // neck
    [seg([0, 0.82, 0.29], [0, 1.0, 0.26], 0.036, 0.03), 0.02],
    [seg([0, 1.0, 0.26], [0, 1.08, 0.31], 0.03, 0.038), 0.015],
    [ell([0, 1.09, 0.33], [0.04, 0.042, 0.058]), 0.015], // head
    [ell([0, 0.53, -0.26], [0.085, 0.08, 0.14]), 0.07], // the tail's root
  ]);
  BIRD = sculpt(sdf, [-0.2, 0.3, -0.45], [0.2, 1.2, 0.45], 0.012);
  return BIRD;
}

/** A feather from `from` to `to` lying flat to `face`: a long vane, and the eye near its end. */
function feather(out, from, to, w, face, eyed) {
  const d = to.clone().sub(from), len = d.length();
  d.normalize();
  const side = new THREE.Vector3().crossVectors(d, face).normalize();
  const n = new THREE.Vector3().crossVectors(side, d).normalize();
  const leaf = (list, a, l, wide, lift) => {
    const base = a.clone().addScaledVector(n, lift), tip = base.clone().addScaledVector(d, l);
    const L = base.clone().addScaledVector(d, l * 0.62).addScaledVector(side, wide / 2), R = base.clone().addScaledVector(d, l * 0.62).addScaledVector(side, -wide / 2);
    for (const p of [base, L, tip, base, tip, R, base, tip, L, base, R, tip]) list.push(p.x, p.y, p.z, n.x, n.y, n.z);
  };
  leaf(out.vane, from, len, w, 0);
  if (!eyed) return;
  const at = (k) => from.clone().addScaledVector(d, len * k);
  leaf(out.gold, at(0.68), w * 1.55, w * 1.05, 0.004);
  leaf(out.blue, at(0.68 + (w * 0.45) / len), w * 0.8, w * 0.62, 0.008);
}

function sheetGeometry(data) {
  const n = data.length / 6, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos.set(data.slice(i * 6, i * 6 + 3), i * 3); nor.set(data.slice(i * 6 + 3, i * 6 + 6), i * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

/**
 * A peacock's geometries by palette material name, at the origin. fan: the tail spread upright behind it;
 * otherwise the long train trails along the ground.
 */
export function peacockParts(fan) {
  const parts = [['peacockBlue', peacockBody().clone()]];
  const add = (mat, g) => parts.push([mat, g]);
  add('gold', new THREE.ConeGeometry(0.018, 0.075, 8).rotateX(Math.PI / 2 + 0.25).translate(0, 1.075, 0.4));
  for (const s of [-1, 1]) {
    add('petalPale', new THREE.SphereGeometry(0.016, 8, 6).scale(0.5, 0.8, 1.2).translate(s * 0.037, 1.096, 0.345));
    add('stoneDark', new THREE.SphereGeometry(0.009, 8, 6).translate(s * 0.044, 1.098, 0.35));
    add('rope', sweep([[s * 0.06, 0.45, 0], [s * 0.065, 0.24, 0.05], [s * 0.065, 0.02, 0.02]], [0.028, 0.011, 0.012], { radial: 6, tubular: 8 }));
    for (const a of [-0.6, 0, 0.6]) add('rope', sweep([[s * 0.065, 0.015, 0.02], [s * 0.065 + Math.sin(a) * 0.08, 0.008, 0.02 + Math.cos(a) * 0.08]], [0.01, 0.004], { radial: 5, tubular: 3 }));
  }
  for (let k = -2; k <= 2; k++) { // the crest
    const tip = V(k * 0.02, 1.2 - Math.abs(k) * 0.008, 0.3);
    add('peacockBlue', sweep([V(0, 1.12, 0.31), tip], [0.0035, 0.0025], { radial: 4, tubular: 2 }));
    add('peacockGreen', new THREE.SphereGeometry(0.012, 7, 5).translate(tip.x, tip.y, tip.z));
  }
  const out = { vane: [], gold: [], blue: [] }, wing = { vane: [] };
  // folded wings: rows of short brown feathers along each side
  for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
    const from = V(s * (0.128 - row * 0.006), 0.62 - row * 0.045, 0.1 - i * 0.04 - row * 0.015);
    feather(wing, from, from.clone().add(V(-s * 0.012, -0.04 - row * 0.01, -0.13)), 0.045, V(s, 0.15, 0), false);
  }
  if (fan) {
    const hub = V(0, 0.55, -0.24);
    for (const [ring, count, R, z] of [[0, 27, 0.98, -0.3], [1, 23, 0.77, -0.28], [2, 17, 0.55, -0.26], [3, 11, 0.34, -0.245]]) {
      for (let i = 0; i < count; i++) {
        const a = -0.22 + (Math.PI + 0.44) * (i + 0.5 * (ring % 2)) / (count - 1 + 0.5 * (ring % 2));
        feather(out, hub, V(Math.cos(a) * R, 0.55 + Math.sin(a) * R, z + (R - 0.3) * -0.1), 0.1 - ring * 0.008, V(0, 0, 1), true);
      }
    }
  } else {
    for (let i = 0; i < 70; i++) {
      const u = ((i * 0.618) % 1) * 2 - 1, long = (i % 14) / 13, layer = i / 70;
      const from = V(u * 0.06, 0.54 + layer * 0.06, -0.26);
      const end = V(u * (0.1 + long * 0.24), 0.05 + layer * 0.12 + (1 - long) * 0.3, -0.62 - long * 1.0);
      const mid = from.clone().lerp(end, 0.45).add(V(u * 0.03, 0.1, 0));
      feather(out, from, mid, 0.06, V(u * 0.4, 1, 0), false);
      feather(out, mid.clone().lerp(from, 0.15), end, 0.085, V(u * 0.4, 1, 0), i % 2 === 0);
    }
  }
  add('peacockGreen', sheetGeometry(out.vane));
  add('gold', sheetGeometry(out.gold));
  add('peacockBlue', sheetGeometry(out.blue));
  add('woodDark', sheetGeometry(wing.vane));
  return parts;
}
