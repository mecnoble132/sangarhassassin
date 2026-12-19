// What makes the forecourt a palace ground (forecourt.js has the gardens and the people): the triple-arched
// entrance gateway from the royal avenue, the processional way from it to the great gate, arcaded galleries
// round the maidan, long pools, stone elephants, standards, banners, cannons, drums, a palanquin, peacocks.
// Everything here is static and merged into the forecourt chunk's per-material meshes.
import * as THREE from 'three';
import { box, lathe, xf } from '../world.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sweep } from '../animals.js';
import { flat } from '../render/materials.js';
import { addLamp } from './night-lamps.js';
import { foliageMats, leafMass, bloom } from './foliage.js';
import { elephantStatueParts, elephantStatueCloth, peacockParts } from './sculpted.js';
import { archPanel, bar, chhatri, parapet } from './dressing.js';
import { mulberry32 } from '../utils.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** The palette colours this needs, added once to the city's material set. */
export function royalMats(mats) {
  const two = { side: THREE.DoubleSide };
  mats.kumkum ??= flat(0xa81e22, 1);
  mats.crimson ??= flat(0x8a1420, 0.9, two);
  mats.saffron ??= flat(0xd8741a, 0.9, two);
  mats.royalBlue ??= flat(0x1f3470, 0.9, two);
  mats.gold ??= flat(0xd9a82e, 0.35, { metalness: 0.9 });
  mats.stoneDark ??= flat(0x5a4a42, 0.9);
  mats.peacockBlue ??= flat(0x14508c, 0.5);
  mats.peacockGreen ??= flat(0x1e7a58, 0.6, two);
}

/**
 * A local frame: origin (x, z), turned by yaw. put() places a geometry built in the frame (+z is its front),
 * solid() a box collider, round() a round one.
 */
function frame(gb, x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  return {
    at,
    put: (mat, g, uv) => gb.B.add(mat, g.rotateY(yaw).translate(x, 0, z), uv),
    solid: (lx, lz, hx, hz, y0, y1, o = { climb: false }) => { const [wx, wz] = at(lx, lz); gb.col.addBox(wx, wz, hx, hz, y0, y1, yaw, o); },
    round: (lx, lz, r, y0, y1, o = { climb: false }) => { const [wx, wz] = at(lx, lz); gb.col.addCyl(wx, wz, r, y0, y1, o); },
  };
}

/** A column: square plinth, eight-sided shaft, lotus capital. */
function column(f, lx, lz, y, h, r = 0.22) {
  f.put('buff', box(r * 3, 0.32, r * 3).translate(lx, y + 0.16, lz));
  f.put('buff', new THREE.CylinderGeometry(r * 0.82, r, h - 0.7, 8).translate(lx, y + 0.32 + (h - 0.7) / 2, lz));
  f.put('buff', new THREE.CylinderGeometry(r * 1.6, r * 0.82, 0.22, 8).translate(lx, y + h - 0.27, lz));
  f.put('buff', box(r * 3.2, 0.16, r * 3.2).translate(lx, y + h - 0.08, lz));
}

/** A balcony window (jharokha) on a wall face at local z, facing the frame's +z, its floor at y. */
function jharokha(f, lx, y, lz, w = 2.2) {
  f.put('buff', box(w + 0.3, 0.18, 0.95).translate(lx, y, lz + 0.45));
  for (const s of [-1, 0, 1]) {
    f.put('buff', box(0.14, 0.55, 0.3).translate(lx + s * (w / 2 - 0.15), y - 0.35, lz + 0.15));
    f.put('buff', box(0.12, 0.2, 0.62).translate(lx + s * (w / 2 - 0.15), y - 0.17, lz + 0.32));
  }
  f.put('dark', box(w - 0.3, 1.55, 0.06).translate(lx, y + 0.86, lz + 0.04));
  for (const dx of [-w / 2, -w / 6, w / 6, w / 2]) f.put('buff', new THREE.CylinderGeometry(0.06, 0.07, 1.6, 8).translate(lx + dx, y + 0.89, lz + 0.82));
  for (let k = -1; k <= 1; k++) f.put('buff', archPanel(w / 3, 1.3, 0.3, 1.72, { cusps: 5, cusp: 0.05 }).translate(lx + k * w / 3, y, lz + 0.82));
  for (let k = 0; k < 7; k++) f.put('buff', box(0.05, 0.4, 0.05).translate(lx - w / 2 + 0.16 + k * (w - 0.32) / 6, y + 0.3, lz + 0.86));
  f.put('buff', box(w, 0.06, 0.08).translate(lx, y + 0.52, lz + 0.86));
  f.put('clay', box(w + 0.6, 0.1, 1.3).rotateX(0.2).translate(lx, y + 1.86, lz + 0.62));
  f.put('plaster', lathe([[w * 0.34, 0], [w * 0.36, 0.18], [w * 0.27, 0.45], [w * 0.12, 0.62], [0.03, 0.7]], 12).scale(1, 1, 0.6).translate(lx, y + 1.95, lz + 0.42), 'keep');
  f.put('brass', new THREE.ConeGeometry(0.07, 0.4, 6).translate(lx, y + 2.82, lz + 0.42), 'keep');
}

/** A string of marigolds with a sag, between two points (local to the frame). */
function garland(f, x0, x1, y, z, sag) {
  const n = Math.max(6, Math.round(Math.abs(x1 - x0) / 0.16));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    f.put(i % 3 === 0 ? 'kumkum' : 'turmeric', new THREE.OctahedronGeometry(0.085).translate(x0 + (x1 - x0) * u, y - Math.sin(Math.PI * u) * sag, z), 'keep');
  }
}

/** A long hanging banner: a gold pole, the cloth with a pointed tail, a gold sun on it. Faces +z. */
function banner(f, lx, top, lz, w, h, cloth) {
  f.put('gold', new THREE.CylinderGeometry(0.05, 0.05, w + 0.4, 8).rotateZ(Math.PI / 2).translate(lx, top, lz), 'keep');
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -h); s.lineTo(0, -h - w * 0.55); s.lineTo(-w / 2, -h); s.closePath();
  f.put(cloth, new THREE.ShapeGeometry(s).translate(lx, top, lz + 0.01), 'keep');
  const sun = (g) => f.put('gold', g.translate(lx, top - h * 0.42, lz + 0.04), 'keep');
  sun(new THREE.CircleGeometry(w * 0.19, 20));
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    sun(new THREE.ConeGeometry(w * 0.045, w * 0.16, 4).rotateZ(a).translate(-Math.sin(a) * w * 0.3, Math.cos(a) * w * 0.3, 0));
  }
  for (const y of [-0.18, -h + 0.18]) f.put('gold', box(w, 0.09, 0.02).translate(lx, top + y, lz + 0.03), 'keep');
}

// ------------------------------------------------------------------ the entrance gateway

/**
 * The triple gate (tripolia) where the avenue opens into the forecourt, centred on (0, zc): a tall middle
 * arch and two low ones, a storey of balconies over them, domed pavilions on top, a round tower at each end.
 */
function gateway(gb, city, zc) {
  const f = frame(gb, 0, zc);
  const T = 3; // thickness
  const arch = (cx, w, spring, rise, top, cusps) => {
    f.put('sand', archPanel(w, spring, rise, top, { cusps, cusp: 0.2, depth: T }).translate(cx, 0, 0));
    f.put('buff', archPanel(w, spring, rise, spring + rise + 0.3, { cusps, cusp: 0.2, depth: T + 0.14 }).translate(cx, 0, 0));
    for (const s of [-1, 1]) f.put('buff', box(0.34, 0.3, T + 0.3).translate(cx + s * (w / 2 - 0.1), spring - 0.1, 0));
    for (const z of [T / 2 + 0.1, -T / 2 - 0.1]) garland(f, cx - w / 2 + 0.2, cx + w / 2 - 0.2, spring + 0.25, z, rise * 0.22);
  };
  arch(0, 8, 6.2, 3.4, 10.6, 11);
  for (const s of [-1, 1]) {
    arch(s * 7.5, 3, 3.9, 1.6, 10.6, 7);
    // the piers, faced with a plinth, a string course and shallow niches
    for (const [x0, x1] of [[4, 6], [9, 12.4]]) {
      const cx = s * (x0 + x1) / 2, w = x1 - x0;
      f.put('sand', box(w, 10.6, T).translate(cx, 5.3, 0));
      f.put('buff', box(w + 0.24, 0.9, T + 0.3).translate(cx, 0.45, 0));
      f.put('buff', box(w + 0.14, 0.22, T + 0.2).translate(cx, 6.1, 0));
      for (const face of [1, -1]) for (const y of [2.5, 7.6]) {
        f.put('buff', box(1.0, 1.7, 0.08).translate(cx, y, face * (T / 2 + 0.02)));
        f.put('dark', box(0.66, 1.34, 0.09).translate(cx, y - 0.05, face * (T / 2 + 0.03)));
        f.put('buff', archPanel(0.66, y + 0.2, 0.42, y + 0.68, { cusps: 5, cusp: 0.04 }).translate(cx, 0, face * (T / 2 + 0.09)));
      }
      f.solid(cx, 0, w / 2, T / 2, 0, 10.6);
    }
    // the end tower
    const tx = s * 14;
    f.put('sand', new THREE.CylinderGeometry(1.75, 2.0, 14, 16).translate(tx, 7, 0));
    for (const y of [0.4, 6.1, 10.8, 13.6]) f.put('buff', new THREE.CylinderGeometry(2.05, 2.05, y === 0.4 ? 0.8 : 0.3, 16).translate(tx, y, 0));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      for (const y of [8.4, 12.2]) f.put('dark', xf(box(0.3, 1.1, 0.1), { x: tx + Math.sin(a) * 1.82, y, z: Math.cos(a) * 1.82, ry: a }));
    }
    chhatri(gb, tx, zc, 14, 1.35);
    f.round(tx, 0, 2.0, 0, 14);
    gb.farBox(tx, 0, zc, 3.6, 16, 3.6, 0x9a6a52);
    banner(f, s * 10.7, 6.0, T / 2 + 0.35, 1.3, 3.2, 'crimson');
    banner(f, s * 10.7, 6.0, -T / 2 - 0.35, 1.3, 3.2, 'saffron');
    addLamp(city, V3(s * 5, 3.4, zc + T / 2 + 0.3), V3(0, 0, 1), { power: 0.7, range: 10 });
    addLamp(city, V3(s * 5, 3.4, zc - T / 2 - 0.3), V3(0, 0, -1), { power: 0.7, range: 10 });
  }
  // the storey over the arches, both faces
  f.put('buff', box(25.4, 0.45, T + 0.8).translate(0, 10.8, 0));
  f.put('sand', box(24.8, 3.4, T - 0.5).translate(0, 12.7, 0));
  f.put('clay', box(25.8, 0.14, T + 1.2).translate(0, 14.45, 0));
  f.put('buff', box(25.2, 0.3, T + 0.4).translate(0, 14.65, 0));
  for (const yaw of [0, Math.PI]) {
    const face = frame(gb, 0, zc, yaw);
    for (const x of [-7.5, 0, 7.5]) jharokha(face, x, 11.5, (T - 0.5) / 2, x ? 2.1 : 3.3);
    for (const x of [-11, -4, 4, 11]) {
      face.put('buff', box(1.3, 2.2, 0.08).translate(x, 12.6, (T - 0.5) / 2 + 0.02));
      face.put('jali', new THREE.PlaneGeometry(0.95, 1.75).translate(x, 12.55, (T - 0.5) / 2 + 0.07), 'box');
    }
  }
  for (const z of [T / 2, -T / 2]) parapet(gb, -12.4, zc + z, 12.4, zc + z, 14.8, { h: 0.5, t: 0.28, collide: false });
  for (const [x, s] of [[-10, 0.9], [-4.4, 1], [0, 1.6], [4.4, 1], [10, 0.9]]) chhatri(gb, x, zc, 14.8, s);
  gb.farBox(0, 9.5, zc, 25, 5.4, T, 0x9a6a52);
  for (const x of [-10.7, -5, 5, 10.7]) gb.farBox(x, 0, zc, 2.2, 10.6, T, 0x9a6a52);
}

// ------------------------------------------------------------------ arcaded galleries

/**
 * A colonnaded gallery: `n` bays of 4 m, its front columns on the line through (x, z) along the frame's x,
 * `depth` deep behind them, an upper storey with balconies on its back wall.
 */
function arcade(gb, x, z, yaw, n, { depth = 6, upper = true } = {}) {
  const f = frame(gb, x, z, yaw), L = n * 4;
  f.put('buff', box(L + 0.6, 0.35, depth + 0.5).translate(0, 0.175, -depth / 2 + 0.25));
  f.solid(0, -depth / 2 + 0.25, L / 2 + 0.3, depth / 2 + 0.25, 0, 0.35, { climb: false, surface: 'stone' });
  for (let i = 0; i <= n; i++) {
    const u = -L / 2 + i * 4;
    column(f, u, 0, 0.35, 3.5, 0.24);
    column(f, u, -depth * 0.55, 0.35, 3.5, 0.2);
    f.round(u, 0, 0.3, 0.35, 3.85);
    f.round(u, -depth * 0.55, 0.26, 0.35, 3.85);
  }
  for (let i = 0; i < n; i++) {
    const u = -L / 2 + 2 + i * 4;
    f.put('sand', archPanel(4, 3.85, 1.05, 5.3, { cusps: 9, cusp: 0.13, depth: 0.36 }).translate(u, 0, 0));
    f.put('dark', box(1.7, 2.6, 0.08).translate(u, 1.65, -depth + 0.3));
    f.put('buff', archPanel(1.7, 2.3, 0.7, 3.25, { cusps: 7, cusp: 0.08, depth: 0.2 }).translate(u, 0, -depth + 0.34));
    if (i % 2 === 0) banner(f, u, 4.6, -depth + 0.42, 0.9, 1.7, i % 4 ? 'royalBlue' : 'crimson');
  }
  f.put('sand', box(L, 9.6, 0.5).translate(0, 4.8, -depth));
  f.solid(0, -depth, L / 2, 0.3, 0, 9.6);
  f.put('buff', box(L + 0.4, 0.26, depth + 0.6).translate(0, 5.42, -depth / 2 + 0.2));
  f.put('clay', box(L + 0.6, 0.1, 1.0).rotateX(0.22).translate(0, 5.22, 0.55));
  for (let k = 0; k < L / 0.62; k++) f.put('buff', box(0.12, 0.55, 0.12).translate(-L / 2 + 0.3 + k * 0.62, 5.83, 0.18));
  f.put('buff', box(L, 0.14, 0.24).translate(0, 6.16, 0.18));
  if (upper) {
    for (let i = 0; i < n; i++) {
      const u = -L / 2 + 2 + i * 4;
      if (i % 2) jharokha(f, u, 6.7, -depth + 0.25, 2.2);
      else {
        f.put('buff', box(1.5, 2.3, 0.08).translate(u, 7.7, -depth + 0.27));
        f.put('dark', box(1.1, 1.9, 0.09).translate(u, 7.65, -depth + 0.28));
        f.put('buff', archPanel(1.1, 7.9, 0.6, 8.65, { cusps: 5, cusp: 0.06 }).translate(u, 0, -depth + 0.34));
      }
    }
    f.put('buff', box(L + 0.3, 0.3, 0.9).translate(0, 9.7, -depth));
    for (let k = 0; k < L / 0.62; k++) f.put('buff', new THREE.ConeGeometry(0.2, 0.34, 4).rotateY(Math.PI / 4).translate(-L / 2 + 0.3 + k * 0.62, 10.02, -depth + 0.15));
    for (let i = 0; i <= n; i += 3) { const [wx, wz] = f.at(-L / 2 + i * 4, -depth); chhatri(gb, wx, wz, 9.85, 1.05); }
  }
  const [cx, cz] = f.at(0, -depth);
  gb.farBox(cx, 0, cz, L, 10, 1, 0x9a6a52, yaw);
}

// ------------------------------------------------------------------ the maidan's furnishings

/** The processional way from the gateway to the gate's steps: a lime-white band with red and dark inlay. */
function way(gb, z0, z1) {
  const len = z0 - z1, mid = (z0 + z1) / 2;
  gb.B.add('plaster', box(9, 0.03, len).translate(0, 0.015, mid));
  for (const s of [-1, 1]) {
    gb.B.add('sand', box(0.55, 0.05, len).translate(s * 4.1, 0.025, mid));
    gb.B.add('stoneDark', box(0.12, 0.052, len).translate(s * 3.65, 0.026, mid), 'keep');
    gb.B.add('buff', box(0.3, 0.13, len).translate(s * 4.65, 0.065, mid));
  }
  for (let z = z0 - 2.2; z > z1 + 2; z -= 3.4) {
    gb.B.add('sand', box(2.2, 0.05, 2.2).rotateY(Math.PI / 4).translate(0, 0.025, z));
    gb.B.add('buff', box(1.1, 0.06, 1.1).rotateY(Math.PI / 4).translate(0, 0.03, z));
    gb.B.add('stoneDark', box(0.5, 0.065, 0.5).translate(0, 0.033, z), 'keep');
    for (const s of [-1, 1]) gb.B.add('sand', box(0.6, 0.05, 0.6).rotateY(Math.PI / 4).translate(s * 2.6, 0.025, z - 1.7));
  }
}

/** A stone lamp post with a brass bowl, or a royal standard: a tall pole, a gold sun disc and a pennant. */
function lampPost(gb, city, x, z) {
  gb.B.add('plaster', lathe([[0.45, 0], [0.45, 0.25], [0.22, 0.45], [0.16, 2.1], [0.26, 2.3], [0.14, 2.45], [0.34, 2.7], [0.36, 2.8], [0.02, 2.8]], 10).translate(x, 0, z), 'keep');
  gb.B.add('brass', new THREE.ConeGeometry(0.22, 0.3, 8).rotateX(Math.PI).translate(x, 2.95, z), 'keep');
  gb.col.addCyl(x, z, 0.4, 0, 2.8, { climb: false });
  addLamp(city, V3(x, 3.25, z), V3(-Math.sign(x), 0, 0), { power: 0.45, range: 7 });
}

function standard(gb, x, z, cloth) {
  gb.B.add('buff', new THREE.CylinderGeometry(0.42, 0.55, 0.6, 8).translate(x, 0.3, z));
  gb.B.add('woodDark', new THREE.CylinderGeometry(0.07, 0.1, 6.4, 8).translate(x, 3.8, z));
  for (const y of [2.4, 4.4, 6.4]) gb.B.add('brass', new THREE.TorusGeometry(0.1, 0.03, 6, 10).rotateX(Math.PI / 2).translate(x, y, z), 'keep');
  gb.B.add('gold', new THREE.CircleGeometry(0.42, 18).translate(x, 7.35, z + 0.02), 'keep');
  gb.B.add('gold', new THREE.CircleGeometry(0.42, 18).rotateY(Math.PI).translate(x, 7.35, z - 0.02), 'keep');
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    gb.B.add('gold', new THREE.ConeGeometry(0.08, 0.3, 4).rotateZ(a).translate(x - Math.sin(a) * 0.55, 7.35 + Math.cos(a) * 0.55, z), 'keep');
  }
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(1.8, -0.45); s.lineTo(0, -1.3); s.closePath();
  gb.B.add(cloth, new THREE.ShapeGeometry(s).rotateY(x < 0 ? Math.PI : 0).translate(x, 6.5, z), 'keep');
  gb.col.addCyl(x, z, 0.5, 0, 6, { climb: false, sight: false });
}

let STATUE = null, CLOTH = null; // sculpted once, shared by the four

/** A stone elephant standing on a plinth, facing the frame's +z. */
function stoneElephant(gb, x, z, yaw, stones) {
  const f = frame(gb, x, z, yaw);
  f.put('buff', box(2.6, 0.3, 3.8).translate(0, 0.15, 0));
  f.put('sand', box(2.2, 0.85, 3.4).translate(0, 0.72, 0));
  f.put('buff', box(2.5, 0.22, 3.7).translate(0, 1.25, 0));
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) f.put('buff', box(0.06, 0.55, 0.45).translate(s * 1.12, 0.72, k * 0.62));
  // the sculpted elephant in white stone, with a carved red cloth and a brass finial
  STATUE ??= elephantStatueParts();
  for (const g of STATUE) stones.push(g.clone().scale(0.76, 0.76, 0.76).translate(0, 1.36, -0.36).rotateY(yaw).translate(x, 0, z));
  CLOTH ??= elephantStatueCloth();
  const onPlinth = (g) => g.clone().scale(0.76, 0.76, 0.76).translate(0, 1.36, -0.36);
  f.put('crimson', onPlinth(CLOTH.cloth), 'keep');
  for (const g of CLOTH.hems) f.put('gold', onPlinth(g), 'keep');
  f.put('brass', new THREE.ConeGeometry(0.13, 0.42, 10).translate(0, 4.0, 0.8), 'keep');
  f.solid(0, 0, 1.3, 1.9, 0, 3.6);
}

/** A long pool with a stone rim, lotus on the water and a row of fountain spouts; returns where the jets go. */
function pool(gb, cx, z0, z1, rnd) {
  const w = 5.4, len = z0 - z1, mid = (z0 + z1) / 2;
  for (const s of [-1, 1]) {
    gb.B.add('plaster', box(0.5, 0.45, len + 0.5).translate(cx + s * w / 2, 0.225, mid));
    gb.B.add('plaster', box(w - 0.5, 0.45, 0.5).translate(cx, 0.225, mid + s * len / 2));
    gb.B.add('buff', box(0.62, 0.09, len + 0.62).translate(cx + s * w / 2, 0.49, mid));
    gb.B.add('buff', box(w - 0.62, 0.09, 0.62).translate(cx, 0.49, mid + s * len / 2));
    gb.col.addBox(cx + s * w / 2, mid, 0.3, len / 2 + 0.25, 0, 0.52, 0, { climb: false, surface: 'stone' });
    gb.col.addBox(cx, mid + s * len / 2, w / 2 - 0.25, 0.3, 0, 0.52, 0, { climb: false, surface: 'stone' });
  }
  gb.B.add('dark', box(w - 0.5, 0.04, len - 0.5).translate(cx, 0.03, mid));
  for (let i = 0; i < 22; i++) {
    const x = cx + (rnd() - 0.5) * (w - 1.6), z = mid + (rnd() - 0.5) * (len - 1.6);
    gb.B.add('henna', new THREE.CircleGeometry(0.2 + rnd() * 0.14, 9, 0.4, Math.PI * 1.85).rotateX(-Math.PI / 2).translate(x, 0.355 + rnd() * 0.004, z), 'keep');
    if (i % 4 === 0) for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3;
      gb.B.add('kumkum', new THREE.ConeGeometry(0.05, 0.17, 4).rotateZ(0.7).rotateY(a).translate(x + Math.cos(a) * 0.06, 0.43, z - Math.sin(a) * 0.06), 'keep');
    }
  }
  const jets = [];
  for (let z = z0 - 2.5; z > z1 + 1.5; z -= 4) {
    gb.B.add('plaster', lathe([[0.3, 0], [0.12, 0.3], [0.26, 0.44], [0.02, 0.46]], 10).translate(cx, 0.05, z), 'keep');
    jets.push([cx, z]);
  }
  return jets;
}

/** A field gun on its wooden carriage, its muzzle towards +z of the frame. */
function cannon(gb, x, z, yaw) {
  const f = frame(gb, x, z, yaw);
  f.put('brass', lathe([[0.02, 0], [0.3, 0.05], [0.28, 0.5], [0.2, 1.8], [0.19, 2.3], [0.26, 2.36], [0.24, 2.5], [0.1, 2.5]], 14).rotateX(Math.PI / 2 - 0.08).translate(0, 0.95, -0.9), 'keep');
  f.put('dark', new THREE.CircleGeometry(0.11, 12).translate(0, 1.15, 1.6), 'box');
  for (const s of [-1, 1]) {
    f.put('woodDark', box(0.16, 0.34, 2.2).rotateX(-0.12).translate(s * 0.34, 0.62, -0.5));
    f.put('woodDark', new THREE.TorusGeometry(0.62, 0.075, 8, 22).rotateY(Math.PI / 2).translate(s * 0.62, 0.68, 0.15));
    f.put('iron', new THREE.TorusGeometry(0.69, 0.025, 6, 24).rotateY(Math.PI / 2).translate(s * 0.62, 0.68, 0.15), 'keep');
    for (let k = 0; k < 6; k++) f.put('wood', box(0.07, 1.2, 0.09).rotateX(k * Math.PI / 6).translate(s * 0.62, 0.68, 0.15));
    f.put('brass', new THREE.CylinderGeometry(0.13, 0.13, 0.14, 10).rotateZ(Math.PI / 2).translate(s * 0.68, 0.68, 0.15), 'keep');
  }
  for (const [dx, dy, dz] of [[1.15, 0, 0.3], [1.45, 0, 0.3], [1.3, 0, 0.58], [1.3, 0.24, 0.4]]) f.put('iron', new THREE.SphereGeometry(0.16, 10, 8).translate(dx, 0.16 + dy, dz), 'keep');
  f.solid(0, -0.1, 0.8, 1.4, 0, 1.3);
}

/** A pair of great kettle drums (nagara) on a low stand. */
function drums(gb, x, z) {
  gb.B.add('woodDark', box(2.4, 0.3, 1.3).translate(x, 0.15, z));
  for (const s of [-1, 1]) {
    const r = s < 0 ? 0.55 : 0.45, dx = x + s * 0.55;
    gb.B.add('brass', lathe([[0.04, 0], [r * 0.55, 0.12], [r * 0.92, 0.5], [r, 0.78], [r * 1.04, 0.82]], 16).translate(dx, 0.3, z), 'keep');
    gb.B.add('canvas', new THREE.CircleGeometry(r * 1.02, 18).rotateX(-Math.PI / 2).translate(dx, 1.12, z));
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; bar(gb, 'rope', V3(dx + Math.cos(a) * r, 1.1, z + Math.sin(a) * r), V3(dx + Math.cos(a + 0.3) * r * 0.55, 0.45, z + Math.sin(a + 0.3) * r * 0.55), 0.012, true); }
  }
  bar(gb, 'wood', V3(x - 0.7, 1.16, z + 0.1), V3(x - 0.15, 1.22, z + 0.45), 0.025, true);
  gb.col.addBox(x, z, 1.2, 0.65, 0, 1.15, 0, { climb: false });
}

/** A royal palanquin set down on its feet, the bearers' pole running through it. */
function palanquin(gb, x, z, yaw) {
  const f = frame(gb, x, z, yaw);
  f.put('woodDark', box(1.2, 0.2, 2.2).translate(0, 0.55, 0));
  f.put('crimson', box(1.05, 0.12, 2.0).translate(0, 0.72, 0), 'keep');
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    f.put('woodDark', box(0.14, 0.45, 0.14).translate(s * 0.52, 0.22, t * 0.95));
    f.put('gold', new THREE.CylinderGeometry(0.04, 0.05, 1.15, 8).translate(s * 0.54, 1.22, t * 0.96), 'keep');
  }
  for (const s of [-1, 1]) {
    f.put('gold', box(0.07, 0.07, 2.05).translate(s * 0.55, 1.05, 0), 'keep');
    f.put('saffron', box(0.03, 0.55, 0.45).translate(s * 0.55, 1.5, -0.72), 'keep');
    f.put('saffron', box(0.03, 0.55, 0.45).translate(s * 0.55, 1.5, 0.72), 'keep');
  }
  f.put('crimson', new THREE.CylinderGeometry(0.72, 0.72, 2.2, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, 0.55, 1).translate(0, 1.82, 0), 'keep');
  for (const t of [-1, 0, 1]) f.put('gold', new THREE.ConeGeometry(0.09, 0.3, 8).translate(0, 2.33, t * 1.0), 'keep');
  f.put('brass', new THREE.CylinderGeometry(0.065, 0.065, 4.6, 8).rotateX(Math.PI / 2).translate(0, 2.14, 0), 'keep');
  f.solid(0, 0, 0.65, 1.15, 0, 2.2);
}

/** A peacock standing with its long tail trailing; fan: the tail spread. */
function peacock(gb, x, z, yaw, fan = false) {
  const f = frame(gb, x, z, yaw);
  for (const [mat, g] of peacockParts(fan)) f.put(mat, g, 'keep');
}

/** A big planted urn: the matka shape in white, a clipped bush in it. */
function urn(gb, x, z, y, rnd) {
  gb.B.add('plaster', lathe([[0.2, 0], [0.16, 0.12], [0.42, 0.45], [0.4, 0.66], [0.28, 0.74], [0.34, 0.8], [0.02, 0.78]], 12).translate(x, y, z), 'keep');
  leafMass(gb, x, y + 1.08, z, 0.42, 0.4, 0.42, 190, rnd);
  for (let i = 0; i < 7; i++) bloom(gb, x + Math.cos(i) * 0.3, y + 1.15 + (i % 3) * 0.12, z + Math.sin(i) * 0.3, 0.07, i % 2 ? 'marigold' : 'rose', rnd);
  gb.col.addCyl(x, z, 0.42, y, y + 1.4, { climb: false });
}

/**
 * Build it all into the forecourt's chunk builder. F: the forecourt's rectangle, wallZ: the precinct wall's
 * outer face. Returns the pools' fountain points.
 */
export function buildRoyalForecourt(city, gb, F, wallZ) {
  royalMats(city.mats);
  foliageMats(city.mats);
  const rnd = mulberry32(909);
  const zg = F.z1 - 2.5; // the gateway's middle

  gateway(gb, city, zg);
  way(gb, zg - 1.6, wallZ + 10);

  // galleries down both sides, and along the near side either way from the gateway
  for (const s of [-1, 1]) {
    arcade(gb, s * 62, -366, -s * Math.PI / 2, 13);
    arcade(gb, s * 38, F.z1 - 0.2, Math.PI, 11, { depth: 3.6, upper: false });
  }

  // along the way: lamp posts and standards in turn
  const cloths = ['crimson', 'saffron', 'royalBlue'];
  for (let i = 0; i < 6; i++) {
    const z = zg - 6 - i * 6.4;
    for (const s of [-1, 1]) {
      if (i % 2) standard(gb, s * 5.6, z, cloths[((i - 1) / 2) % 3]);
      else lampPost(gb, city, s * 5.4, z);
    }
  }

  // elephants: a pair to welcome you inside the gateway, a pair guarding the great gate
  const stones = [];
  for (const s of [-1, 1]) {
    stoneElephant(gb, s * 9.6, zg - 8, 0, stones);
    stoneElephant(gb, s * 17.6, wallZ + 10, -s * 0.35, stones);
  }
  // the statues are one mesh of their own, outside the chunk's shading bake (which speckles so fine a skin);
  // the caller adds it to the chunk after flushing
  const statues = new THREE.Mesh(mergeGeometries(stones.map((g) => (g.index ? g.toNonIndexed() : g)), false),
    new THREE.MeshStandardMaterial({ color: 0xd9d0bd, roughness: 0.55 }));
  statues.castShadow = true; statues.receiveShadow = true; statues.name = 'forecourt:statues';
  gb.statues = statues;

  const jets = [];
  for (const s of [-1, 1]) jets.push(...pool(gb, s * 11.2, -356, -378, rnd));

  // the great gate: a red carpet up its steps, banners down the bastions, urns at the step ends, garlands
  const f = frame(gb, 0, 0);
  for (let k = 0; k < 3; k++) {
    const depth = 10 - k * 3.2, y = 0.28 * (k + 1);
    f.put('crimson', box(5.2, 0.03, depth).translate(0, y + 0.012 + k * 0.001, wallZ + depth / 2), 'keep');
    for (const s of [-1, 1]) f.put('gold', box(0.14, 0.035, depth).translate(s * 2.66, y + 0.015, wallZ + depth / 2), 'keep');
    for (const s of [-1, 1]) urn(gb, s * (13.6 - k * 2), wallZ + depth - 0.8, y, rnd);
  }
  f.put('crimson', box(5.2, 0.03, 2).translate(0, 0.05, wallZ + 11), 'keep');
  for (const s of [-1, 1]) {
    banner(f, s * 8.8, 19, wallZ + 5.15, 2.4, 9, 'crimson');
    banner(f, s * 20, 17, wallZ + 4.05, 1.8, 6.5, 'saffron');
    banner(f, s * (s < 0 ? 36 : 46), 17, wallZ + 4.05, 1.8, 6.5, 'royalBlue');
  }
  garland(f, -4.6, 4.6, 12.2, wallZ + 0.75, 1.4);
  for (const s of [-1, 1]) {
    cannon(gb, s * 23, wallZ + 9, s * 0.18);
    cannon(gb, s * 28.5, wallZ + 9, s * 0.18);
  }
  drums(gb, -13.5, wallZ + 12.5);
  drums(gb, 13.5, wallZ + 12.5);
  palanquin(gb, -27, wallZ + 14, 0.5);

  // peacocks on the lawns and by the pools
  for (const [x, z, yaw, fan] of [[-30, -346, 2.2, true], [-41, -357, -1.2, false], [27, -349, 0.6, false], [43, -344, -2.4, true], [18, -372, -0.9, false], [-19, -362, 1.7, false]]) peacock(gb, x, z, yaw, fan);

  return jets;
}
