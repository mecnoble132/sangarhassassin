// Garden plants built leaf by leaf (no textures or alpha test: each leaf is a small folded shape, drawn
// both ways), merged into the chunk's plain-colour mesh with everything else.
import * as THREE from 'three';
import { lathe } from '../world.js';
import { flat } from '../render/materials.js';

export function foliageMats(mats) {
  mats.leaf ??= flat(0x3f5f2a, 0.85);
  mats.leafDark ??= flat(0x27421f, 0.9);
  mats.leafLight ??= flat(0x6c8a34, 0.85);
  mats.marigold ??= flat(0xe8930f, 0.9);
  mats.marigoldDeep ??= flat(0xc85e0a, 0.9);
  mats.rose ??= flat(0xb0182c, 0.9);
  mats.petalPale ??= flat(0xe8d8c8, 0.9);
}

const V3 = () => new THREE.Vector3();

/** Collects leaves (pointed, four corners, both faces) and turns them into one geometry. */
function sheet() {
  const pos = [], nor = [];
  const side = V3(), n = V3(), tip = V3(), mid = V3(), a = V3(), b = V3();
  return {
    /** A leaf from `base` along `dir` (unit), `len` long, `w` wide, lit as if facing `out`. */
    leaf(base, dir, len, w, out) {
      side.crossVectors(dir, out).normalize();
      if (!side.lengthSq()) side.set(1, 0, 0);
      tip.copy(base).addScaledVector(dir, len);
      mid.copy(base).addScaledVector(dir, len * 0.45).addScaledVector(out, w * 0.25);
      a.copy(mid).addScaledVector(side, w / 2); b.copy(mid).addScaledVector(side, -w / 2);
      n.copy(out).normalize();
      for (const p of [base, a, tip, base, tip, b, base, tip, a, base, b, tip]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); }
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
      return g;
    },
  };
}

/** A tall clipped cypress: a dark core, a trunk, and upright sprays of leaves all over it in two greens. */
export function cypressTree(gb, x, z, h, rnd) {
  gb.B.add('woodDark', new THREE.CylinderGeometry(0.09, 0.15, 0.7, 8).translate(x, 0.35, z));
  const prof = [[0.05, 0.45], [0.34, 0.8], [0.52, h * 0.3], [0.44, h * 0.56], [0.24, h * 0.8], [0.03, h * 0.97]];
  gb.B.add('leafDark', lathe(prof.map(([r, y]) => [r * 0.72, y]), 10).translate(x, 0, z), 'keep');
  const radius = (y) => {
    let i = 0;
    while (i < prof.length - 2 && y > prof[i + 1][1]) i++;
    const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
    return r0 + (r1 - r0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
  };
  const dark = sheet(), light = sheet(), base = V3(), dir = V3(), out = V3();
  const n = Math.round(h * 150);
  for (let i = 0; i < n; i++) {
    const y = 0.5 + rnd() * (h - 0.75), q = i * 2.399963, r = radius(y) * (0.72 + rnd() * 0.3);
    out.set(Math.cos(q), 0.25, Math.sin(q)).normalize();
    base.set(x + Math.cos(q) * r, y, z + Math.sin(q) * r);
    dir.set(out.x * 0.35 + (rnd() - 0.5) * 0.25, 1, out.z * 0.35 + (rnd() - 0.5) * 0.25).normalize();
    (rnd() < 0.3 ? light : dark).leaf(base, dir, 0.2 + rnd() * 0.16, 0.085, out);
  }
  for (let i = 0; i < 14; i++) { // the pointed tip
    base.set(x + (rnd() - 0.5) * 0.08, h - 0.45 + rnd() * 0.25, z + (rnd() - 0.5) * 0.08);
    light.leaf(base, dir.set((rnd() - 0.5) * 0.25, 1, (rnd() - 0.5) * 0.25).normalize(), 0.3, 0.07, out.set(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), i));
  }
  gb.B.add('leaf', dark.geometry(), 'keep');
  gb.B.add('leafLight', light.geometry(), 'keep');
}

/** A leafy mass: `n` leaves on the shell of an ellipsoid (radii rx, ry, rz) about (x, y, z). */
export function leafMass(gb, x, y, z, rx, ry, rz, n, rnd, { len = 0.13, w = 0.07, core = true } = {}) {
  if (core) gb.B.add('leafDark', new THREE.IcosahedronGeometry(1, 1).scale(rx * 0.74, ry * 0.74, rz * 0.74).translate(x, y, z), 'keep');
  const sheets = [sheet(), sheet()], out = V3(), base = V3(), dir = V3();
  for (let i = 0; i < n; i++) {
    out.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    base.set(x + out.x * rx * (0.76 + rnd() * 0.2), y + out.y * ry * (0.76 + rnd() * 0.2), z + out.z * rz * (0.76 + rnd() * 0.2));
    dir.set(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5).addScaledVector(out, 0.7).normalize();
    sheets[rnd() < 0.35 ? 1 : 0].leaf(base, dir, len * (0.8 + rnd() * 0.6), w, out);
  }
  gb.B.add('leaf', sheets[0].geometry(), 'keep');
  gb.B.add('leafLight', sheets[1].geometry(), 'keep');
}

/** One flower head: two rings of petals round a knot, `r` across. */
export function bloom(gb, x, y, z, r, mat, rnd) {
  const outer = sheet(), base = V3(), dir = V3(), up = new THREE.Vector3(0, 1, 0), turn = rnd() * 6;
  for (const [count, lift, len, at] of [[7, 0.22, 1, 0], [5, 0.85, 0.7, 0.3]]) {
    for (let k = 0; k < count; k++) {
      const q = turn + at + (k / count) * Math.PI * 2;
      base.set(x, y + at * r * 0.4, z);
      dir.set(Math.cos(q), lift, Math.sin(q)).normalize();
      outer.leaf(base, dir, r * len, r * 0.75, up);
    }
  }
  gb.B.add(mat, outer.geometry(), 'keep');
  gb.B.add(mat === 'marigold' ? 'marigoldDeep' : 'turmeric', new THREE.OctahedronGeometry(r * 0.28).translate(x, y + r * 0.3, z), 'keep');
}

/** A bedding plant: a rosette of leaves and three flowers on short stalks. */
export function flowerPlant(gb, x, z, mat, rnd) {
  const s = sheet(), base = V3(), dir = V3(), out = V3();
  const h = 0.22 + rnd() * 0.1;
  for (let k = 0; k < 13; k++) {
    const q = k * 2.399963 + rnd() * 0.4, lift = 0.25 + (k % 4) * 0.4;
    base.set(x + Math.cos(q) * 0.03, 0.02 + (k % 4) * h * 0.14, z + Math.sin(q) * 0.03);
    dir.set(Math.cos(q), lift, Math.sin(q)).normalize();
    out.set(-Math.cos(q) * lift, 1, -Math.sin(q) * lift).normalize();
    s.leaf(base, dir, 0.17 + rnd() * 0.09, 0.085, out);
  }
  gb.B.add(k3(rnd), s.geometry(), 'keep');
  for (let k = 0; k < 3; k++) {
    const q = k * 2.1 + rnd(), fx = x + Math.cos(q) * 0.1, fz = z + Math.sin(q) * 0.1, fy = h + (rnd() - 0.4) * 0.09;
    gb.B.add('leafDark', new THREE.CylinderGeometry(0.008, 0.012, fy, 3, 1, true).translate(fx, fy / 2, fz), 'keep');
    bloom(gb, fx, fy, fz, 0.085 + rnd() * 0.02, mat, rnd);
  }
}
const k3 = (rnd) => (rnd() < 0.6 ? 'leaf' : 'leafLight');

/** A tuft of grass blades. */
export function grassTuft(gb, x, z, rnd) {
  const s = sheet(), base = V3(), dir = V3(), out = V3();
  for (let k = 0; k < 6; k++) {
    const q = k * 1.05 + rnd();
    base.set(x + Math.cos(q) * 0.03, 0, z + Math.sin(q) * 0.03);
    dir.set(Math.cos(q) * 0.45, 1, Math.sin(q) * 0.45).normalize();
    s.leaf(base, dir, 0.08 + rnd() * 0.11, 0.02, out.set(Math.cos(q), 0.6, Math.sin(q)).normalize());
  }
  gb.B.add(rnd() < 0.5 ? 'leaf' : 'leafLight', s.geometry(), 'keep');
}
