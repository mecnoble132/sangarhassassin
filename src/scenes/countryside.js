// The country round Sangarh: a backdrop only, never walked on (PLAN.md Q3). A flat plain of fields and
// mango groves, a river winding past the east wall, roads out of the gates, mud-brick villages,
// rising brown hills and a ring of mountains on the horizon. Everything is a handful of merged meshes
// with flat colours (vertex colours or one colour each): seen from the city intro and from rooftops.
//
// It sits just below the city's own ground: under the walls and the caravan camp the terrain dips
// out of sight, so the real streets and the camp floor are always on top.
import * as THREE from 'three';
import { untextured } from '../render/materials.js';
import { farMat } from './chunks.js';
import { CITY, GATES } from './cityscape.js';
import { houseMat, makeLamps } from './cityscape.js';
import { farHouseMat, farPlainMat, farColours } from './farshade.js';
import { SANGARH_OLD } from '../shading.js';

// The countryside is drawn with Sangarh's far variant (farshade.js, render/sangarh.glsl.js), lit like the city and
// one program for terrain, fields, roads, villages and mountains (colours per vertex); ?sangarh=old: Lambert.
const vcMat = () => (SANGARH_OLD ? new THREE.MeshLambertMaterial({ vertexColors: true }) : farPlainMat());
/** A mesh in one flat colour: houseMat's colour (×0.6) before, now in the vertices with the shared far material. */
const flatMesh = (g, color) => (SANGARH_OLD ? new THREE.Mesh(g, houseMat(color)) : new THREE.Mesh(farColours(g, color, 0.6), farPlainMat()));
import { clamp, fbm2, lerp, mulberry32, smoothstep } from '../utils.js';

const CENTER = { x: 0, z: -248 };          // the middle of the walled city
const SIZE = 5600, SEG = 150;               // terrain: 5.6 km square, 37 m cells (it is mostly far away)
// the caravan camp's floor (city.js) and the city: the terrain stays below these
const FLOOR = [[CITY.x0 - 6, CITY.z0 - 6, CITY.x1 + 6, CITY.z1 + 2], [-74, 50, 74, 216]];
// the river, upstream (north-east) to downstream (south-west), passing east of the Sun Gate
const RIVER = [[1300, -2900], [900, -1700], [620, -900], [470, -500], [430, -200], [480, 120], [340, 520], [-60, 900], [-700, 1350], [-1500, 1900], [-2600, 2500]];
const ROADS = [
  [[0, 214], [10, 500], [70, 900], [40, 1400], [120, 2000], [80, 2800]],          // south, from the camp
  [[GATES.east[0] + 12, GATES.east[1]], [700, -260], [1200, -360], [1900, -300], [2800, -420]],  // east, over the river
  [[GATES.west[0] - 12, GATES.west[1]], [-700, -260], [-1300, -120], [-2000, -200], [-2800, -60]],
  [[GATES.north[0], GATES.north[1] - 12], [-60, -900], [-220, -1500], [-180, -2200], [-300, -2900]],
];

function distRect(x, z, r) {
  const dx = Math.max(r[0] - x, 0, x - r[2]), dz = Math.max(r[1] - z, 0, z - r[3]);
  return Math.hypot(dx, dz);
}
function distPoly(x, z, pts) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const vx = bx - ax, vz = bz - az, l = vx * vx + vz * vz;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / l, 0, 1);
    best = Math.min(best, Math.hypot(x - (ax + vx * t), z - (az + vz * t)));
  }
  return best;
}
/** A polyline smoothed through a Catmull-Rom curve, as [[x, z], …]. */
function smoothLine(pts, n) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  return c.getPoints(n).map((v) => [v.x, v.z]);
}

export class Countryside {
  constructor() {
    this.river = smoothLine(RIVER, 220);
    this.roads = ROADS.map((r) => smoothLine(r, 90));
    this.rnd = mulberry32(77);
  }

  /** How far from the city or the camp (0 inside them). */
  out(x, z) { return Math.min(...FLOOR.map((r) => distRect(x, z, r))); }
  /** 0 on the plain round the city, 1 in the hills. */
  hilly(x, z) { return smoothstep(280, 1200, this.out(x, z)) * smoothstep(60, 260, distPoly(x, z, this.river)); }

  /** Ground height (metres) of the backdrop at x, z. */
  height(x, z) {
    const d = this.out(x, z);
    if (d <= 0) return -0.45;
    let h = lerp(-0.45, -0.06, smoothstep(0, 4, d));
    const k = this.hilly(x, z);
    if (k > 0) {
      const n = fbm2(x / 520 + 11, z / 520 - 3, 4, 7) * 0.5 + 0.5;
      const ridge = 1 - Math.abs(fbm2(x / 900 - 5, z / 900 + 9, 3, 13));
      h += k * (Math.pow(n, 1.5) * 120 + ridge * ridge * 70 * k);
    }
    // the river cuts its bed through everything
    const dr = distPoly(x, z, this.river);
    if (dr < 60) h = Math.min(h, lerp(-3.6, h, smoothstep(14, 60, dr)));
    return h;
  }

  build(group) {
    this.group = group;
    this.buildTerrain();
    this.buildRiver();
    this.buildRoads();
    this.buildFields();
    this.buildTrees();
    const lamps = this.buildVillages();
    this.buildMountains();
    this.lamps = makeLamps(group, lamps, 2.6);
    return this;
  }

  buildTerrain() {
    const g = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    g.rotateX(-Math.PI / 2);
    g.translate(CENTER.x, 0, CENTER.z);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const dry = new THREE.Color(0x7d654a), green = new THREE.Color(0x5c6436), lush = new THREE.Color(0x46532c);
    const hillC = new THREE.Color(0x6e5a48), rock = new THREE.Color(0x8a7a68), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = this.height(x, z);
      p.setY(i, h);
      const k = this.hilly(x, z), dr = distPoly(x, z, this.river);
      c.copy(dry).lerp(green, clamp(fbm2(x / 260, z / 260, 3, 5) * 0.8 + 0.45, 0, 1));
      c.lerp(lush, smoothstep(220, 40, dr) * 0.8);
      c.lerp(hillC, k).lerp(rock, smoothstep(60, 170, h) * 0.8);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, vcMat());
    m.name = 'countryside:terrain';
    m.receiveShadow = false; m.userData.noAO = true;
    this.group.add(m);
  }

  /** A flat ribbon along a line: width w, at heights from yAt(x, z). */
  ribbon(line, w, yAt) {
    const pos = [], idx = [];
    for (let i = 0; i < line.length; i++) {
      const [x, z] = line[i], [ax, az] = line[Math.max(0, i - 1)], [bx, bz] = line[Math.min(line.length - 1, i + 1)];
      let nx = -(bz - az), nz = bx - ax; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      for (const s of [-1, 1]) { const px = x + nx * w / 2 * s, pz = z + nz * w / 2 * s; pos.push(px, yAt(px, pz, x, z), pz); }
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // make sure the faces point up whichever way the line runs
    const n = g.attributes.normal;
    if (n.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
    return g;
  }

  buildRiver() {
    const g = this.ribbon(this.river, 40, () => -1.4);
    const m = new THREE.Mesh(g, untextured({ color: 0x1e2a30, roughness: 0.12, metalness: 0 }));
    m.name = 'countryside:river'; m.userData.noAO = true;
    this.group.add(m);
  }

  buildRoads() {
    const geos = this.roads.map((line) => this.ribbon(line, 8, (x, z) => {
      const h = this.height(x, z);
      return Math.max(h + 0.3 + this.hilly(x, z) * 3, distPoly(x, z, this.river) < 40 ? 0.5 : -10); // a causeway over the river
    }));
    for (const g of geos) {
      const m = flatMesh(g, 0x8a7458);
      m.name = 'countryside:road'; this.group.add(m);
    }
  }

  // patchwork fields on the plain: each one a few strips of furrows in two close colours
  buildFields() {
    const COLS = [[0x6b7a3a, 0x5f6c34], [0x8a8a44, 0x7c7c3c], [0x5d6b35, 0x52602f], [0x9a8650, 0x8a7846], [0x7a5e40, 0x6a5238], [0x4f5e34, 0x46542e]];
    const pos = [], col = [], c = new THREE.Color();
    const r = this.rnd;
    this.fields = [];
    const cell = 70;
    for (let gz = CENTER.z - 1500; gz < CENTER.z + 1500; gz += cell) {
      for (let gx = -1500; gx < 1500; gx += cell) {
        const cx = gx + cell / 2, cz = gz + cell / 2;
        const d = this.out(cx, cz);
        if (d < 90 || this.hilly(cx, cz) > 0.04 || distPoly(cx, cz, this.river) < 70) continue;
        if (this.roads.some((l) => distPoly(cx, cz, l) < 26)) continue;
        if (r() < 0.12) continue;                           // fallow ground, threshing floors
        const yaw = fbm2(cx / 700, cz / 700, 2, 3) * 0.9;
        const split = 1 + Math.floor(r() * 3);              // 1–3 fields per cell
        for (let s = 0; s < split; s++) {
          const fw = (cell - 6) / split, fd = cell - 6;
          const lx = -cell / 2 + 3 + fw * (s + 0.5) - (cell - 6) / 2 + (cell - 6) / 2;
          const fx = cx + Math.cos(yaw) * (lx), fz = cz - Math.sin(yaw) * (lx);
          const [a, b] = COLS[Math.floor(r() * COLS.length)];
          const strips = 4 + Math.floor(r() * 5), y = this.height(fx, fz) + 0.35;
          this.fields.push({ x: fx, z: fz, r: Math.max(fw, fd) / 2 });
          for (let k = 0; k < strips; k++) {
            const u0 = -fw / 2 + (fw - 1) * k / strips, u1 = u0 + (fw - 1) / strips;
            c.set(k % 2 ? a : b);
            const corners = [[u0, -fd / 2], [u1, -fd / 2], [u1, fd / 2], [u0, fd / 2]].map(([u, v]) => [fx + Math.cos(yaw) * u + Math.sin(yaw) * v, fz - Math.sin(yaw) * u + Math.cos(yaw) * v]);
            for (const q of [0, 2, 1, 0, 3, 2]) { pos.push(corners[q][0], y, corners[q][1]); col.push(c.r, c.g, c.b); }
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, vcMat());
    m.name = 'countryside:fields'; m.userData.noAO = true;
    this.group.add(m);
  }

  // mango groves along the river and round villages, rows along the roads, a scatter on the plain
  buildTrees() {
    const r = this.rnd, spots = [];
    const ok = (x, z) => this.out(x, z) > 40 && distPoly(x, z, this.river) > 24 && !this.fields.some((f) => Math.hypot(f.x - x, f.z - z) < f.r * 0.9);
    const put = (x, z, s) => { if (ok(x, z)) spots.push([x, z, s]); };
    for (let i = 0; i < this.river.length; i += 1) {
      const [x, z] = this.river[i];
      for (let k = 0; k < 6; k++) { const a = r() * Math.PI * 2, d = 28 + r() * 90; put(x + Math.cos(a) * d, z + Math.sin(a) * d, 3 + r() * 3); }
    }
    for (const line of this.roads) for (let i = 2; i < line.length; i += 2) {
      const [x, z] = line[i];
      put(x + 10, z + (r() - 0.5) * 6, 3 + r()); put(x - 10, z + (r() - 0.5) * 6, 3 + r());
    }
    for (let k = 0; k < 40; k++) {                         // groves
      const a = r() * Math.PI * 2, d = 160 + r() * 1300;
      const gx = CENTER.x + Math.cos(a) * d * 1.1, gz = CENTER.z + Math.sin(a) * d;
      for (let j = 0; j < 22; j++) put(gx + (r() - 0.5) * 70, gz + (r() - 0.5) * 70, 3.5 + r() * 3);
    }
    for (let k = 0; k < 700; k++) put(CENTER.x + (r() - 0.5) * 3600, CENTER.z + (r() - 0.5) * 3600, 2.5 + r() * 3);
    const crown = new THREE.IcosahedronGeometry(1, 0);
    crown.scale(1, 0.8, 1);
    const crownMat = SANGARH_OLD ? new THREE.MeshLambertMaterial({ color: 0x334224 })
      : farHouseMat(0x334224, { scale: 1, fog: 1, fogMax: 1, paint: false }); // instance colours, no vertex colours
    const inst = new THREE.InstancedMesh(crown, crownMat, spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    spots.forEach(([x, z, s], i) => {
      e.set(0, r() * 6.28, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, this.height(x, z) + s * 0.9, z), q, new THREE.Vector3(s, s * (0.8 + r() * 0.4), s));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, new THREE.Color(0x334224).multiplyScalar(0.8 + r() * 0.45));
    });
    inst.name = 'countryside:trees'; inst.userData.noAO = true;
    inst.frustumCulled = false;
    this.group.add(inst);
  }

  // mud-brick villages: huts round a well, a little shrine, a few lamps
  buildVillages() {
    const r = this.rnd, lamps = [], far = new Map();
    const add = (color, x, y0, z, w, h, d, yaw) => {
      const g = new THREE.BoxGeometry(w, h, d); g.rotateY(yaw); g.translate(x, y0 + h / 2, z);
      if (!far.has(color)) far.set(color, []); far.get(color).push(g);
    };
    const HUTS = [0x8a6a4c, 0x7a5c42, 0x9a7a5a, 0xa58a6a];
    const sites = [[-520, 380], [640, 420], [-760, -700], [900, -380], [-300, 900], [380, -1100], [-1150, 120], [1250, 700], [150, 1350]];
    for (const [vx, vz] of sites) {
      if (distPoly(vx, vz, this.river) < 90) continue;
      const n = 14 + Math.floor(r() * 16), yaw0 = r() * 3;
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = 8 + r() * 45;
        const x = vx + Math.cos(a) * d, z = vz + Math.sin(a) * d, y = this.height(x, z) - 0.2;
        const w = 4 + r() * 4, dd = 4 + r() * 4, h = 2.8 + r() * 1.8;
        add(HUTS[Math.floor(r() * HUTS.length)], x, y, z, w, h, dd, yaw0 + (r() - 0.5) * 0.4);
        if (r() < 0.35) lamps.push(x + w / 2 + 0.3, y + 1.4, z);
      }
      const y = this.height(vx, vz);
      add(0xc2b29a, vx, y, vz, 5, 5, 5, yaw0);                 // a small whitewashed shrine
      add(0xc2b29a, vx, y + 5, vz, 3, 2.4, 3, yaw0);
    }
    for (const [color, list] of far) {
      const m = flatMesh(mergeBoxes(list), color);
      m.name = 'countryside:village'; m.userData.noAO = true;
      this.group.add(m);
    }
    return lamps;
  }

  // two rings of mountains on the horizon, the far one paler
  buildMountains() {
    for (const [r0, r1, hMin, hMax, color, seed] of [[2300, 3100, 140, 520, 0x4a4038, 3], [3300, 3800, 260, 760, 0x5a5560, 9]]) {
      const A = 256, rows = [0, 0.18, 0.45, 0.7, 1];
      const pos = [], idx = [];
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI * 2;
        const ridge = hMin + (hMax - hMin) * clamp(fbm2(Math.cos(a) * 3 + seed, Math.sin(a) * 3 - seed, 5, seed) * 0.9 + 0.5, 0, 1);
        for (const [j, f] of rows.entries()) {
          const rad = lerp(r0, r1, f) + fbm2(a * 8, f * 3, 2, seed + 1) * 60;
          const prof = [-15, 0.55, 1, 0.75, 0.25][j];
          const y = prof < 0 ? prof : ridge * prof * (0.85 + 0.3 * fbm2(a * 20, j, 2, seed + 2));
          pos.push(CENTER.x + Math.cos(a) * rad, y, CENTER.z + Math.sin(a) * rad);
        }
      }
      const R = rows.length;
      for (let i = 0; i < A; i++) for (let j = 0; j < R - 1; j++) {
        const a = i * R + j, b = (i + 1) * R + j;
        idx.push(a, b, a + 1, b, b + 1, a + 1); // wound to face the city
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      // One-sided: drawn double-sided, the slopes facing away (and thin folds where the rows' wobble
      // crosses) were lit from behind and showed as a dark broken line along the ridges by day.
      const m = new THREE.Mesh(SANGARH_OLD ? g : farColours(g), farMat(color, true));
      m.name = 'countryside:mountains'; m.userData.noAO = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }
}

function mergeBoxes(list) {
  const parts = list.map((g) => g.toNonIndexed());
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
