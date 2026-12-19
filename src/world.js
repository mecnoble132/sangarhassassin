// The courtyard: walls, arcade (dalan), jharokha, chhatri, gate, fountain, props and colliders.
// Static geometry is merged per material to keep draw calls low.
import { bevelBox } from './bevel.js';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { subdivideQuads, useBake, surfacePieces, stampSurface } from './bake.js';
import { matFromSet, uniqueMatFromSet, weather, isFlat, stampPalette } from './render/materials.js';
import { isBolt, stampBolt } from './render/bolts.js';
import { withTrim, splitTrims } from './trim.js';
import { SANGARH_OLD, thinCloth, windCloth, hungCloth } from './render/sangarh.glsl.js';
import { mulberry32, fbm2, noise2 } from './utils.js';
import { mergeStatic } from './merge.js';

export const SUN_DIR = new THREE.Vector3(-0.8, 0.29, 0.52).normalize();

// ------------------------------------------------------------------ geometry helpers
const _m = new THREE.Matrix4();
function xf(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  _m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

function box(w, h, d) { return new THREE.BoxGeometry(w, h, d); }

// Lathe with UVs in metres (u around circumference at radius rRef, v = height).
function lathe(profile, segs = 24, rRef = null, phiStart = 0, phiLen = Math.PI * 2) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
  const g = new THREE.LatheGeometry(pts, segs, phiStart, phiLen);
  const R = rRef || Math.max(...profile.map((p) => p[0]));
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * R * (phiLen / (Math.PI * 2)), pos.getY(i));
  return g;
}

// Pointed (two-centred) arch points from (x0,spring) to (x0+w,spring), optionally cusped (multifoil).
function archPoints(x0, w, spring, rise, cusps = 0, cuspDepth = 0.06, nBase = 14) {
  const half = w / 2, cx = x0 + half;
  const c = Math.max(0.001, (rise * rise - half * half) / w);
  const R = c + half;
  const thApex = Math.atan2(rise, -c);
  const n = cusps ? Math.max(nBase, cusps * 7) : nBase;
  const left = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const th = Math.PI + (thApex - Math.PI) * t;
    const px = cx + c + R * Math.cos(th), py = spring + R * Math.sin(th);
    left.push({ x: px, y: py, nx: (cx + c - px) / R, ny: (spring - py) / R, s: t * 0.5 });
  }
  const pts = [...left];
  for (let i = n - 1; i >= 0; i--) {
    const p = left[i];
    pts.push({ x: 2 * cx - p.x, y: p.y, nx: -p.nx, ny: p.ny, s: 1 - p.s });
  }
  if (cusps) {
    const env = (s) => THREE.MathUtils.smoothstep(s, 0, 0.07) * THREE.MathUtils.smoothstep(1 - s, 0, 0.07);
    for (const p of pts) {
      const d = cuspDepth * Math.pow(1 - Math.abs(Math.sin(Math.PI * cusps * p.s)), 1.5) * env(p.s);
      p.x += p.nx * d; p.y += p.ny * d;
    }
  }
  return pts;
}

// Arcade facade outline: piers + arches + spandrel, as a single shape (no holes).
function combShape({ bays, pierW, openW, spring, rise, H, cusps = 0, cuspDepth = 0.06 }) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  let x = pierW;
  s.lineTo(x, 0);
  for (let b = 0; b < bays; b++) {
    s.lineTo(x, spring);
    const pts = archPoints(x, openW, spring, rise, cusps, cuspDepth);
    for (let i = 1; i < pts.length - 1; i++) s.lineTo(pts[i].x, pts[i].y);
    s.lineTo(x + openW, spring);
    s.lineTo(x + openW, 0);
    x += openW + pierW;
    s.lineTo(x, 0);
  }
  const L = x;
  s.lineTo(L, H);
  s.lineTo(0, H);
  return s;
}

// Rectangular panel with an arch-shaped hole (blind niche frame / inlay frame).
function archFrameShape(W, Hh, holeX, holeW, holeBase, spring, rise, cusps = 0) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(W, 0); s.lineTo(W, Hh); s.lineTo(0, Hh);
  const hole = new THREE.Path();
  hole.moveTo(holeX, holeBase);
  hole.lineTo(holeX + holeW, holeBase);
  hole.lineTo(holeX + holeW, spring);
  const pts = archPoints(holeX, holeW, spring, rise, cusps);
  for (let i = pts.length - 2; i >= 1; i--) hole.lineTo(pts[i].x, pts[i].y);
  hole.lineTo(holeX, spring);
  s.holes.push(hole);
  return s;
}

// Thin band following an arch (outer arch minus inner arch) – marble inlay.
function archBandShape(x0, w, spring, rise, width) {
  const s = new THREE.Shape();
  const outer = archPoints(x0 - width, w + width * 2, spring, rise + width * 1.1);
  const inner = archPoints(x0, w, spring, rise);
  s.moveTo(outer[0].x, outer[0].y);
  for (const p of outer) s.lineTo(p.x, p.y);
  for (let i = inner.length - 1; i >= 0; i--) s.lineTo(inner[i].x, inner[i].y);
  return s;
}

function extrude(shape, depth, bevel = 0.02, curveSegments = 8) {
  return new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments,
  });
}

// Displace vertices with noise (uneven stone, chipped look).
function roughen(geo, amt, freq = 3, seed = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + noise2(y * freq, z * freq, seed) * amt, y + noise2(x * freq, z * freq, seed + 1) * amt, z + noise2(x * freq, y * freq, seed + 2) * amt);
  }
  geo.computeVertexNormals();
  return geo;
}

// Collects world-space geometry per material and merges it.
const CELL_PART = 1500; // triangles: fewer than this are not worth a draw call of their own

/**
 * The pieces (not indexed) sorted into squares of `size` metres by their middles: one list a mesh. A square
 * with little in it joins the nearest that has enough; long pieces (walls, lips) are kept together, so they
 * don't stretch a square's bounds over half the district.
 */
function cellsOf(list, size) {
  const tris = (g) => g.attributes.position.count / 3;
  if (list.reduce((n, g) => n + tris(g), 0) < 2 * CELL_PART) return [list];
  const cells = new Map();
  for (const g of list) {
    g.computeBoundingBox();
    const b = g.boundingBox, x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2;
    const long = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) > size * 1.5;
    const key = long ? 'long' : `${Math.floor(x / size)},${Math.floor(z / size)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, c = { long, x: (Math.floor(x / size) + 0.5) * size, z: (Math.floor(z / size) + 0.5) * size, n: 0, list: [] });
    c.n += tris(g); c.list.push(g);
  }
  const big = [...cells.values()].filter((c) => c.n >= CELL_PART);
  if (!big.length) return [list];
  for (const c of cells.values()) {
    if (c.n >= CELL_PART) continue;
    let to = null, best = Infinity;
    for (const d of big) {
      const far = c.long || d.long ? 1e9 : Math.hypot(d.x - c.x, d.z - c.z); // long ones only when there is nothing else
      if (!to || far < best) { to = d; best = far; }
    }
    for (const g of c.list) to.list.push(g);
  }
  return big.map((c) => c.list);
}

/** aSway for a hung piece: 0 at its line (hang.top), up to hang.amp at hang.len below it. */
function stampSway(g) {
  const { top, len, amp = 1 } = g.userData.hang, p = g.attributes.position;
  const a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = amp * Math.pow(Math.min(1, Math.max(0, (top - p.getY(i)) / len)), 1.5);
  g.setAttribute('aSway', new THREE.BufferAttribute(a, 1));
}

class Builder {
  constructor() { this.groups = new Map(); }
  add(key, geo, uvMode = 'box') {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (uvMode === 'box' || !g.attributes.uv) boxUV(g);
    if (!this.groups.has(key)) this.groups.set(key, []);
    this.groups.get(key).push(g);
    return g;
  }
  flush(scene, mats, opts = {}) {
    const meshes = {};
    // one mesh per material key; plain colours (flat() in render/materials.js) instead go into one palette mesh
    // per palette material and shadow casting, their colour, roughness and metalness stamped into the vertices
    const out = new Map(); // name -> { mat, cast, list }
    // opts.bake: each piece's edge wear and variation, worked out while the pieces are still apart (bake.js;
    // opts.col: the collision world, for the holds and the buildings)
    const surf = opts.bake ? surfacePieces(this.groups, mats, opts.col) : null;
    if (surf) console.info(`surface ${opts.label ?? ''}: ${surf.stats.pieces} pieces, ${surf.stats.boxes} boxes, ${surf.stats.holds} holds, ${surf.stats.ms.toFixed(0)} ms`);
    // narrow stone strips: their upright faces from the trim sheet (trim.js), under a key of their own
    const split = splitTrims(this.groups, mats, surf);
    for (const [key, whole] of split.groups) {
      // stone blocks get rounded upright edges (bevel.js)
      const list = surf && /^(sand|buff|plaster)$/.test(key) ? whole.map((g) => {
        const info = surf.get(g), cut = bevelBox(g, info?.box);
        if (cut !== g) surf.set(cut, info);
        return cut;
      }) : whole;
      // opts.bake: big quads split to a grid for the vertex bake, then the aBake attribute (bake.js)
      let geos = opts.bake ? list.map((g) => {
        const out = stampSurface(subdivideQuads(g), surf?.get(g));
        if (g.userData.hang) out.userData.hang = g.userData.hang;
        return out;
      }) : list;
      let mat = split.mats[key], name = key;
      const cast = !opts.noCast?.includes(key);
      if (isFlat(mat)) {
        const flat = mat;
        geos.forEach((g) => { mat = stampPalette(g, flat); });
        name = 'palette' + (mat.side === THREE.DoubleSide ? '2' : '') + (cast ? '' : '-nocast');
      } else if (isBolt(mat)) {
        // thin cloth in any dye or print: one mesh, the dye and the print's number in the vertices
        const bolt = mat;
        geos.forEach((g) => { mat = stampBolt(g, bolt); });
        name = 'bolts' + (cast ? '' : '-nocast');
        // pieces marked userData.hang = { top, len, amp } stir in the wind: a mesh of their own, since a
        // shader that moves vertices is left out of the depth pre-pass (prepass.js)
        const hung = geos.filter((g) => g.userData.hang);
        if (hung.length) {
          for (const g of hung) stampSway(g);
          const still = geos.filter((g) => !g.userData.hang);
          const n = 'bolts-hung' + (cast ? '' : '-nocast');
          if (!out.has(n)) out.set(n, { mat: hungCloth(mat), cast, list: [] });
          out.get(n).list.push(...hung);
          geos = still;
          if (!geos.length) continue;
        }
      }
      if (!out.has(name)) out.set(name, { mat, cast, list: [] });
      out.get(name).list.push(...geos);
    }
    // opts.cell: a material's pieces in squares of that size (m), a mesh each, so what is out of view is left
    // out (chunks.js)
    const all = [...out].flatMap(([name, e]) => (opts.cell ? cellsOf(e.list, opts.cell) : [e.list]).map((list, i) => [i ? `${name}#${i}` : name, { ...e, list }]));
    for (const [name, { mat, cast, list }] of all) {
      // shared vertices welded, so the merged mesh is indexed (each corner shaded once, not once per triangle)
      let merged = mergeGeometries(list, false);
      if (!merged) { console.warn('merge failed for', name); continue; }
      merged = mergeVertices(merged, 1e-4);
      if (opts.bake) useBake(mat);
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      mesh.name = 'world_' + name.split('#')[0];
      scene.add(mesh);
      meshes[name] = mesh;
    }
    this.groups.clear();
    return meshes;
  }
}

// Box-projected UVs in metres, chosen per triangle from its face normal.
function boxUV(g) {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : c;
      let u, w;
      if (ay >= ax && ay >= az) { u = v.x; w = v.z; }
      else if (ax >= az) { u = v.z * Math.sign(n.x || 1) * -1; w = v.y; }
      else { u = v.x * Math.sign(n.z || 1); w = v.y; }
      uv[(i + k) * 2] = u; uv[(i + k) * 2 + 1] = w;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// Position a shape-based piece (built in XY, extruded +Z) on an inner wall face.
// side: 'N','S','E','W'; centre: world x (N/S) or z (E/W) of the piece's centre; W: shape width.
const WALL_ROT = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 };
function onWall(geo, side, centre, y, W, offset = 0) {
  geo.rotateY(WALL_ROT[side]);
  if (side === 'N') geo.translate(centre - W / 2, y, -15 + offset);
  if (side === 'S') geo.translate(centre + W / 2, y, 15 - offset);
  if (side === 'E') geo.translate(15 - offset, y, centre - W / 2);
  if (side === 'W') geo.translate(-15 + offset, y, centre + W / 2);
  return geo;
}

// ------------------------------------------------------------------ the world
export function buildWorld(scene, T, col, quality) {
  const rnd = mulberry32(2024);
  const B = new Builder();
  const grime = T.grime;

  // ---------------- materials
  const mats = {
    sand: weather(matFromSet(T.sandstone, { normalScale: 1.2 }), grime, { damp: 1, dampH: 1.1, streak: 1, topY: 8.2, dust: 0.6, variation: 0.17 }),
    sandDark: weather(matFromSet(T.sandstone, { normalScale: 1.0, color: 0xb8a090 }), grime, { damp: 0.4, dust: 0.4, variation: 0.12 }),
    buff: weather(matFromSet(T.buffstone, { normalScale: 1.0 }), grime, { damp: 0.8, dampH: 0.5, dust: 0.8, variation: 0.14, tint: [1.05, 0.95, 0.85] }),
    marble: weather(matFromSet(T.marble, { normalScale: 0.6, color: 0xe6ddd0 }), grime, { variation: 0.08, tint: [1.0, 0.95, 0.85], tintAmt: 0.4, dust: 0.5, damp: 0.6, dampH: 0.4, roughVar: 0.06 }),
    wood: weather(matFromSet(T.wood, { normalScale: 1.0 }), grime, { variation: 0.15, dust: 0.5, tintAmt: 0.2 }),
    woodDark: weather(matFromSet(T.wood, { normalScale: 1.0, color: 0x8a7a6a }), grime, { variation: 0.12, dust: 0.3, tintAmt: 0.2 }),
    iron: matFromSet(T.iron, { metalness: 1, color: 0x8a8580 }),
    brass: matFromSet(T.brass, { metalness: 1, normalScale: 0.5 }),
    clay: weather(matFromSet(T.terracotta, { normalScale: 0.8 }), grime, { variation: 0.12, dust: 0.7, damp: 0.5, dampH: 0.25, tintAmt: 0.15 }),
    burlap: matFromSet(T.clothPlain, { color: 0xb49a76, normalScale: 1.4, span: 0.6 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 1, normalMap: T.paving.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }),
    jali: matFromSet(T.jali, { alphaTest: 0.5, side: THREE.DoubleSide, normalScale: 1 }),
    distant: new THREE.MeshStandardMaterial({ color: 0xc9a88a, roughness: 0.9 }),
    distantDome: new THREE.MeshStandardMaterial({ color: 0xe8e0d4, roughness: 0.5 }),
  };
  mats.jali.map.repeat.set(1 / 0.6, 1 / 0.6);
  mats.jali.normalMap.repeat.set(1 / 0.6, 1 / 0.6);
  mats.jali.roughnessMap.repeat.set(1 / 0.6, 1 / 0.6);

  withTrim(mats.sand, T.sandstone, T.trim); withTrim(mats.buff, T.buffstone, T.trim); // mouldings (trim.js)

  // ---------------- ground (paving)
  const groundGeo = new THREE.PlaneGeometry(33, 33, 99, 99);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const p = groundGeo.attributes.position, uv = groundGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, fbm2(x * 0.35, z * 0.35, 3, 7) * 0.012);
      uv.setXY(i, x, -z);
    }
    groundGeo.computeVertexNormals();
  }
  const groundMat = weather(matFromSet(T.paving, { normalScale: 1.3 }), grime, { ground: true, variation: 0.2, dust: 0.35, tint: [1.1, 0.95, 0.85], tintAmt: 0.4, roughVar: 0.15 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  // ---------------- perimeter walls
  const WH = { N: 8, S: 8, E: 8, W: 7 };
  B.add('sand', xf(box(33, 8, 1.5), { x: 0, y: 4, z: -15.75 }));
  B.add('sand', xf(box(33, 8, 1.5), { x: 0, y: 4, z: 15.75 }));
  B.add('sand', xf(box(1.5, 8, 30), { x: 15.75, y: 4, z: 0 }));
  B.add('sand', xf(box(1.5, 7, 11.25), { x: -15.75, y: 3.5, z: -9.375 }));
  B.add('sand', xf(box(1.5, 7, 11.25), { x: -15.75, y: 3.5, z: 9.375 }));
  col.addBox(0, -15.75, 16.5, 0.75, 0, 8, 0, { climb: false });
  col.addBox(0, 15.75, 16.5, 0.75, 0, 8, 0, { climb: false });
  col.addBox(15.75, 0, 0.75, 15, 0, 8, 0, { climb: false });
  col.addBox(-15.75, -9.375, 0.75, 5.625, 0, 7, 0, { climb: false });
  col.addBox(-15.75, 9.375, 0.75, 5.625, 0, 7, 0, { climb: false });

  // mouldings: plinth band, string course, cornice
  const band = (side, y, h, proj, len, centre = 0, key = 'sand') => {
    const g = box(len, h, proj);
    g.translate(len / 2, h / 2, proj / 2);
    B.add(key, onWall(g, side, centre, y, len));
  };
  for (const s of ['N', 'S', 'E']) {
    band(s, 0, 0.32, 0.09, 30, 0, 'buff');
    band(s, 3.1, 0.14, 0.1, 30);
    band(s, 7.55, 0.22, 0.2, 30);
  }
  for (const zc of [-9.375, 9.375]) {
    band('W', 0, 0.32, 0.09, 11.25, zc, 'buff');
    band('W', 3.1, 0.14, 0.1, 11.25, zc);
    band('W', 6.55, 0.22, 0.2, 11.25, zc);
  }

  // kangura merlons along wall tops
  const merlonShape = (() => {
    const s = new THREE.Shape();
    const w = 0.42;
    s.moveTo(0, 0); s.lineTo(w, 0); s.lineTo(w, 0.38);
    const pts = archPoints(0, w, 0.38, 0.32, 0, 0, 5);
    for (let i = pts.length - 2; i >= 1; i--) s.lineTo(pts[i].x, pts[i].y);
    s.lineTo(0, 0.38);
    return s;
  })();
  const merlon = extrude(merlonShape, 0.3, 0.015, 4);
  const addMerlons = (side, y, from, to) => {
    for (let u = from; u <= to - 0.4; u += 0.78) {
      B.add('sand', onWall(merlon.clone(), side, u + 0.21, y, 0.42, -0.4));
    }
  };
  addMerlons('N', 8, -14.8, 14.8); addMerlons('S', 8, -14.8, 14.8); addMerlons('E', 8, -14.8, 14.8);
  addMerlons('W', 7, -14.8, -4.0); addMerlons('W', 7, 4.0, 14.8);
  // wall-top walkway slabs to close the silhouette
  B.add('sand', xf(box(33, 0.12, 1.7), { y: 8.02, z: -15.75 }));
  B.add('sand', xf(box(33, 0.12, 1.7), { y: 8.02, z: 15.75 }));
  B.add('sand', xf(box(1.7, 0.12, 30), { x: 15.75, y: 8.02 }));

  // ---------------- corner bastions
  const towerProfile = [[2.95, 0], [2.95, 0.35], [2.8, 0.45], [2.8, 8.0], [2.95, 8.15], [2.95, 8.35], [2.8, 8.4], [2.8, 10.2], [3.05, 10.35], [3.05, 10.55], [0.01, 10.55]];
  for (const [tx, tz] of [[16.3, -16.3], [16.3, 16.3], [-16.3, -16.3], [-16.3, 16.3]]) {
    B.add('sand', xf(lathe(towerProfile, 28), { x: tx, z: tz }), 'keep');
    col.addCyl(tx, tz, 2.85, 0, 10.5, { climb: false });
    // crenellation ring
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      B.add('sand', xf(merlon.clone().translate(-0.21, 0, -0.15), { x: tx + Math.cos(a) * 2.85, y: 10.55, z: tz + Math.sin(a) * 2.85, ry: -a + Math.PI / 2 }));
    }
  }

  // ---------------- blind niches on walls
  const niche = (side, centre, w = 1.5, spring = 2.1, rise = 0.95) => {
    const W = w + 0.7, H = spring + rise + 0.55;
    const g = extrude(archFrameShape(W, H, 0.35, w, 0.2, spring, rise, 7), 0.14, 0.02);
    B.add('sand', onWall(g, side, centre, 0.32, W));
    // marble inlay frame lines
    const inl = extrude(archBandShape(0.35, w, spring, rise, 0.06), 0.02, 0);
    B.add('marble', onWall(inl, side, centre, 0.32, W, 0.14));
    // floor ledge inside the niche
    const ledge = box(w, 0.06, 0.25); ledge.translate(w / 2, 0.2, 0.12);
    B.add('buff', onWall(ledge, side, centre, 0.32, w));
  };
  niche('S', -10.5); niche('S', 4.5); niche('E', -10.6); niche('E', 4.5); niche('E', 10.6);
  niche('W', -9.5); niche('W', 9.5); niche('S', 12.0, 1.2, 1.9, 0.8);

  // ---------------- north arcade (dalan)
  const arc = { bays: 7, pierW: 0.8, openW: 2.6, spring: 2.6, rise: 1.6, H: 5.2, cusps: 9, cuspDepth: 0.075 };
  const arcL = arc.bays * (arc.pierW + arc.openW) + arc.pierW; // 24.6
  const arcX0 = -arcL / 2, plinthY = 0.42, faceZ = -11.0, facD = 0.7;
  {
    const g = extrude(combShape(arc), facD, 0.025, 4);
    // extrude goes +z: put back face at faceZ - facD
    g.translate(arcX0, plinthY, faceZ - facD);
    B.add('sand', g);
    // plinth and step
    B.add('buff', xf(box(arcL + 0.6, plinthY, 4.5), { x: 0, y: plinthY / 2, z: -12.75 }));
    B.add('buff', xf(box(arcL + 0.6, 0.21, 0.35), { x: 0, y: 0.105, z: -10.325 }));
    col.addBox(0, -12.75, arcL / 2 + 0.3, 2.25, 0, plinthY, 0, { climb: true });
    col.addBox(0, -10.325, arcL / 2 + 0.3, 0.175, 0, 0.21, 0);
    // roof slab, parapet, chhajja (sloping eave) with brackets
    const topY = plinthY + arc.H;
    B.add('sand', xf(box(arcL + 0.2, 0.3, 4.2), { x: 0, y: topY + 0.15, z: -13.1 }));
    B.add('sand', xf(box(arcL + 0.2, 0.5, 0.25), { x: 0, y: topY + 0.55, z: -11.12 }));
    for (let x = arcX0 + 0.3; x < -arcX0 - 0.2; x += 0.62) B.add('sand', xf(merlon.clone().translate(-0.21, 0, -0.15).scale(0.7, 0.7, 0.7), { x, y: topY + 0.8, z: -11.12 }));
    const eave = box(arcL + 0.4, 0.08, 0.95);
    B.add('sand', xf(eave, { x: 0, y: topY - 0.42, z: faceZ + 0.42, rx: 0.32 }));
    B.add('sand', xf(box(arcL + 0.2, 0.18, 0.2), { x: 0, y: topY - 0.25, z: faceZ + 0.08 }));
    col.addBox(0, -12.9, arcL / 2 + 0.1, 2.1, topY, topY + 0.8, 0, { climb: false });
    col.addBox(0, faceZ + 0.45, arcL / 2 + 0.2, 0.5, topY - 0.6, topY - 0.2, 0, { solid: false });
    // piers: colliders, engaged carved columns, brackets
    const column = makeColumn(arc.spring - 0.05, 0.14);
    const bracket = makeBracket();
    const spring = plinthY + arc.spring;
    for (let p = 0; p <= arc.bays; p++) {
      const px = arcX0 + arc.pierW / 2 + p * (arc.pierW + arc.openW);
      col.addBox(px, faceZ - facD / 2, arc.pierW / 2 + 0.05, facD / 2 + 0.16, plinthY, topY, 0, { climb: false });
      B.add('sand', xf(column.clone(), { x: px, y: plinthY, z: faceZ + 0.04 }), 'keep');
      B.add('sand', xf(column.clone(), { x: px, y: plinthY, z: faceZ - facD - 0.04 }), 'keep');
      for (let k = -1; k <= 1; k += 2) B.add('sand', xf(bracket.clone(), { x: px + k * 0.25, y: topY - 0.62, z: faceZ, ry: 0 }));
    }
    // spandrel collider above arches
    col.addBox(0, faceZ - facD / 2, arcL / 2, facD / 2, spring + arc.rise - 0.05, topY, 0, { climb: false });
    // inlay bands around each arch and rosettes in spandrels
    for (let b = 0; b < arc.bays; b++) {
      const x0 = arcX0 + arc.pierW + b * (arc.pierW + arc.openW);
      const inl = extrude(archBandShape(x0, arc.openW, spring, arc.rise, 0.07), 0.02, 0);
      inl.translate(0, 0, faceZ + 0.005);
      B.add('marble', inl);
      for (const dx of [-0.05, arc.openW + 0.05]) {
        const ros = new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16);
        B.add('marble', xf(ros, { x: x0 + dx, y: spring + arc.rise + 0.25, z: faceZ + 0.015, rx: Math.PI / 2 }));
      }
    }
    // rectangular inlay lines along top and bottom of spandrel
    B.add('marble', xf(box(arcL, 0.05, 0.02), { y: spring + arc.rise + 0.62, z: faceZ + 0.01 }));
    // niches on the back wall inside the dalan
    for (const x of [-6.8, 0, 6.8]) {
      const W = 2.0, g2 = extrude(archFrameShape(W, 3.2, 0.3, 1.4, 0.15, 2.2, 0.8, 7), 0.12, 0.02);
      B.add('sand', onWall(g2, 'N', x, plinthY, W));
    }
  }

  // ---------------- west gate (pishtaq) with doors
  {
    const pw = 7.5, ow = 4.4, sp = 4.8, rise = 2.75, H = 10;
    const g = extrude(combShape({ bays: 1, pierW: (pw - ow) / 2, openW: ow, spring: sp, rise, H, cusps: 11, cuspDepth: 0.12 }), 2.2, 0.03, 4);
    // build in XY, extrude +z, then rotate so +z points to +x (into courtyard)
    g.rotateY(Math.PI / 2);
    g.translate(-16.5, 0, pw / 2);
    B.add('sand', g);
    col.addBox(-15.4, -(ow / 2 + (pw - ow) / 4), 1.1, (pw - ow) / 4, 0, H, 0, { climb: false });
    col.addBox(-15.4, (ow / 2 + (pw - ow) / 4), 1.1, (pw - ow) / 4, 0, H, 0, { climb: false });
    col.addBox(-15.4, 0, 1.1, ow / 2, sp + rise - 0.1, H, 0, { climb: false });
    // inlay: arch band + rectangular alfiz frame + rosettes
    const band1 = extrude(archBandShape(-ow / 2, ow, sp, rise, 0.1), 0.02, 0);
    band1.rotateY(Math.PI / 2); band1.translate(-14.29, 0, 0);
    B.add('marble', band1);
    const fx = -14.285;
    for (const [z, y, w, h] of [[0, sp + rise + 0.55, ow + 1.5, 0.1], [-(ow / 2 + 0.75), (sp + rise + 0.55) / 2 + 0.2, 0.1, sp + rise + 0.15], [(ow / 2 + 0.75), (sp + rise + 0.55) / 2 + 0.2, 0.1, sp + rise + 0.15]]) {
      B.add('marble', xf(box(0.02, h, w), { x: fx, y, z }));
    }
    for (const z of [-2.85, 2.85]) B.add('marble', xf(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 20), { x: fx, y: sp + rise - 0.2, z, rz: Math.PI / 2 }));
    // cornice + merlons on top, corner turrets (guldasta)
    B.add('sand', xf(box(2.6, 0.25, pw + 0.3), { x: -15.3, y: H + 0.12 }));
    for (let z = -pw / 2 + 0.3; z < pw / 2 - 0.3; z += 0.75) B.add('sand', xf(merlon.clone().translate(-0.21, 0, -0.15), { x: -14.3, y: H + 0.25, z, ry: Math.PI / 2 }));
    const turret = lathe([[0.32, 0], [0.32, 0.2], [0.26, 0.3], [0.24, 1.2], [0.3, 1.3], [0.3, 1.4], [0.28, 1.45], [0.3, 1.6], [0.25, 1.85], [0.12, 2.05], [0.03, 2.2], [0.06, 2.3], [0.0, 2.45]], 12);
    for (const z of [-pw / 2, pw / 2]) B.add('sand', xf(turret.clone(), { x: -14.4, y: H, z }), 'keep');
    // doors (two leaves), iron bands, spikes, rings
    const doorX = -15.95, leafW = ow / 2, leafH = sp;
    for (const s of [-1, 1]) {
      const zc = s * leafW / 2;
      B.add('wood', xf(box(0.14, leafH, leafW - 0.02), { x: doorX, y: leafH / 2, z: zc }));
      for (const y of [0.6, 2.2, 3.9]) B.add('iron', xf(box(0.03, 0.12, leafW - 0.06), { x: doorX + 0.08, y, z: zc }));
      for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) {
        const spike = new THREE.ConeGeometry(0.05, 0.16, 6);
        B.add('iron', xf(spike, { x: doorX + 0.15, y: 0.95 + r * 0.6, z: zc - leafW / 2 + 0.32 + c * (leafW - 0.64) / 3, rz: -Math.PI / 2 }));
      }
      const ring = new THREE.TorusGeometry(0.11, 0.018, 6, 16);
      B.add('iron', xf(ring, { x: doorX + 0.12, y: 1.6, z: zc - s * (leafW / 2 - 0.25), ry: Math.PI / 2 }));
    }
    col.addBox(doorX, 0, 0.12, ow / 2, 0, sp + rise, 0, { climb: false, surface: 'wood' });
    // jali tympanum above the doors
    const tymp = new THREE.Shape();
    const tp = archPoints(-ow / 2, ow, sp, rise);
    tymp.moveTo(tp[0].x, tp[0].y);
    for (const p of tp) tymp.lineTo(p.x, p.y);
    const tg = new THREE.ShapeGeometry(tymp);
    tg.rotateY(Math.PI / 2); tg.translate(doorX + 0.02, 0, 0);
    B.add('jali', tg);
    B.add('wood', xf(box(0.2, 0.2, ow), { x: doorX, y: sp + 0.05 }));
  }

  // ---------------- east wall: jharokha balcony above a small door
  const jz = -4.0;
  {
    const jy = 4.2, depth = 1.1, w = 2.8;
    const x0 = 15 - depth;
    // corbelled base (stepped) and brackets
    for (let k = 0; k < 4; k++) {
      const d = depth - k * 0.22, ww = w - k * 0.35;
      B.add('sand', xf(box(d, 0.16, ww), { x: 15 - d / 2, y: jy - 0.08 - k * 0.16, z: jz }));
    }
    const brk = makeBracket(1.0);
    for (const dz of [-1.0, 0, 1.0]) B.add('sand', xf(brk.clone(), { x: 15, y: jy - 1.4, z: jz + dz, ry: -Math.PI / 2 }));
    B.add('buff', xf(box(depth + 0.1, 0.12, w + 0.1), { x: 15 - (depth + 0.1) / 2, y: jy + 0.06, z: jz }));
    // jali parapet: front and sides
    const jp = new THREE.PlaneGeometry(w - 0.1, 0.85);
    B.add('jali', xf(jp, { x: x0 + 0.04, y: jy + 0.55, z: jz, ry: -Math.PI / 2 }));
    for (const s of [-1, 1]) B.add('jali', xf(new THREE.PlaneGeometry(depth - 0.1, 0.85), { x: 15 - depth / 2, y: jy + 0.55, z: jz + s * (w / 2 - 0.04) }));
    B.add('sand', xf(box(0.12, 0.1, w), { x: x0 + 0.06, y: jy + 1.02, z: jz }));
    for (const s of [-1, 1]) B.add('sand', xf(box(depth, 0.1, 0.12), { x: 15 - depth / 2, y: jy + 1.02, z: jz + s * (w / 2 - 0.06) }));
    // slender columns
    const smallCol = makeColumn(1.35, 0.055);
    for (const dz of [-1.33, -0.45, 0.45, 1.33]) B.add('sand', xf(smallCol.clone(), { x: x0 + 0.07, y: jy + 1.07, z: jz + dz }), 'keep');
    for (const s of [-1, 1]) B.add('sand', xf(smallCol.clone(), { x: 15 - 0.15, y: jy + 1.07, z: jz + s * 1.33 }), 'keep');
    // cusped arch screen at the front
    const scr = extrude(combShape({ bays: 3, pierW: 0.12, openW: (w - 0.48) / 3, spring: 0.75, rise: 0.42, H: 1.45, cusps: 7, cuspDepth: 0.04 }), 0.1, 0.01, 4);
    scr.rotateY(-Math.PI / 2); scr.translate(x0 + 0.12, jy + 1.07, jz - w / 2);
    B.add('sand', scr);
    for (const s of [-1, 1]) {
      const ss = extrude(combShape({ bays: 1, pierW: 0.12, openW: depth - 0.36, spring: 0.75, rise: 0.3, H: 1.45, cusps: 5, cuspDepth: 0.03 }), 0.1, 0.01, 4);
      ss.translate(15 - depth, jy + 1.07, jz + s * (w / 2) - (s > 0 ? 0.1 : 0));
      B.add('sand', ss);
    }
    // chhajja and curved bangla roof
    B.add('sand', xf(box(depth + 0.35, 0.06, w + 0.6), { x: 15 - (depth + 0.35) / 2, y: jy + 2.52, z: jz, rz: -0.18 }));
    B.add('sand', xf(banglaRoof(depth + 0.25, w + 0.4, 0.75, 20, 12), { x: 15, y: jy + 2.55, z: jz }), 'box');
    const fin = lathe([[0.06, 0], [0.14, 0.05], [0.1, 0.14], [0.04, 0.2], [0.08, 0.28], [0.02, 0.4], [0, 0.45]], 10);
    B.add('brass', xf(fin, { x: 15 - 0.55, y: jy + 3.28, z: jz }), 'keep');
    col.addBox(15 - depth / 2, jz, depth / 2, w / 2, jy - 0.7, jy + 3.3, 0, { climb: false });
    // small door below
    const dW = 1.5, dS = 1.9, dR = 0.75;
    const fr = extrude(combShape({ bays: 1, pierW: 0.4, openW: dW, spring: dS, rise: dR, H: dS + dR + 0.5, cusps: 7, cuspDepth: 0.06 }), 0.3, 0.02, 4);
    B.add('sand', onWall(fr, 'E', jz, 0, dW + 0.8));
    const dg = box(0.06, dS + dR - 0.05, dW - 0.02); dg.translate(0, (dS + dR - 0.05) / 2, 0);
    B.add('wood', xf(dg, { x: 14.98, z: jz }));
    for (const y of [0.4, 1.3, 2.1]) B.add('iron', xf(box(0.03, 0.07, dW - 0.1), { x: 14.94, y, z: jz }));
    col.addBox(14.85, jz, 0.15, dW / 2 + 0.4, 0, dS + dR + 0.5, 0, { climb: false });
  }

  // ---------------- chhatri on the NE bastion
  {
    const cx = 16.3, cz = -16.3, by = 10.55;
    B.add('sand', xf(new THREE.CylinderGeometry(2.25, 2.35, 0.35, 8), { x: cx, y: by + 0.175, z: cz, ry: Math.PI / 8 }));
    const c8 = makeColumn(2.0, 0.1);
    const R = 1.75;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      B.add('sand', xf(c8.clone(), { x: cx + Math.cos(a) * R, y: by + 0.35, z: cz + Math.sin(a) * R }), 'keep');
      // arch panel between this pillar and the next
      const a2 = ((k + 0.5) / 8) * Math.PI * 2;
      const side = 2 * R * Math.sin(Math.PI / 8);
      const pan = extrude(combShape({ bays: 1, pierW: 0.08, openW: side - 0.16, spring: 1.35, rise: 0.45, H: 2.0, cusps: 7, cuspDepth: 0.05 }), 0.12, 0.01, 4);
      pan.translate(-side / 2, 0, -0.06);
      const ap = R * Math.cos(Math.PI / 8);
      B.add('sand', xf(pan, { x: cx + Math.cos(a2) * ap, y: by + 0.35, z: cz + Math.sin(a2) * ap, ry: -a2 + Math.PI / 2 }));
    }
    const top = by + 2.35;
    B.add('sand', xf(new THREE.CylinderGeometry(2.1, 2.7, 0.3, 8, 1, true), { x: cx, y: top + 0.1, z: cz, ry: Math.PI / 8 }));
    B.add('sand', xf(new THREE.CylinderGeometry(2.1, 2.1, 0.12, 8), { x: cx, y: top + 0.3, z: cz, ry: Math.PI / 8 }));
    B.add('sand', xf(new THREE.CylinderGeometry(1.85, 1.9, 0.55, 8), { x: cx, y: top + 0.63, z: cz, ry: Math.PI / 8 }));
    const dome = lathe([[1.72, 0], [1.86, 0.25], [1.88, 0.55], [1.78, 0.95], [1.5, 1.35], [1.05, 1.7], [0.55, 1.95], [0.22, 2.08], [0.12, 2.15], [0.0, 2.17]], 28);
    B.add('marble', xf(dome, { x: cx, y: top + 0.9, z: cz }), 'keep');
    const lotus = lathe([[0.32, 0], [0.38, 0.06], [0.28, 0.16], [0.1, 0.2], [0, 0.21]], 16);
    B.add('sand', xf(lotus, { x: cx, y: top + 3.0, z: cz }), 'keep');
    const kalash = lathe([[0.08, 0], [0.16, 0.08], [0.18, 0.18], [0.1, 0.3], [0.05, 0.34], [0.12, 0.42], [0.13, 0.5], [0.06, 0.58], [0.03, 0.62], [0.025, 1.0], [0, 1.05]], 12);
    B.add('brass', xf(kalash, { x: cx, y: top + 3.18, z: cz }), 'keep');
  }

  // ---------------- central fountain
  const fountain = { x: 0, z: 0, waterY: 0.44, rimY: 0.56, rIn: 2.55, rOut: 3.05 };
  {
    const lobed = (R, amp) => {
      const pts = [];
      for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2; const r = R + amp * Math.cos(a * 8); pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
      return pts;
    };
    const outer = new THREE.Shape(lobed(fountain.rOut, 0.12));
    outer.holes.push(new THREE.Path(lobed(fountain.rIn, 0.12).reverse()));
    const rim = extrude(outer, fountain.rimY - 0.06, 0.04, 6);
    rim.rotateX(-Math.PI / 2);
    B.add('marble', rim);
    // basin floor and steps of outer kerb
    const fl = new THREE.ShapeGeometry(new THREE.Shape(lobed(fountain.rIn + 0.05, 0.12)), 4);
    fl.rotateX(-Math.PI / 2); fl.translate(0, 0.12, 0);
    B.add('buff', fl);
    const kerb = new THREE.Shape(lobed(fountain.rOut + 0.35, 0.14));
    kerb.holes.push(new THREE.Path(lobed(fountain.rOut - 0.1, 0.12).reverse()));
    const kg = extrude(kerb, 0.06, 0.02, 6); kg.rotateX(-Math.PI / 2);
    B.add('buff', kg);
    // pedestal + tazza bowl
    const ped = lathe([[0.5, 0.1], [0.5, 0.22], [0.38, 0.3], [0.24, 0.42], [0.18, 0.65], [0.22, 0.78], [0.2, 0.86], [0.3, 0.95], [0.55, 1.05], [0.82, 1.16], [0.88, 1.22], [0.84, 1.26], [0.7, 1.2], [0.3, 1.16], [0.14, 1.18], [0.12, 1.3], [0.16, 1.36], [0.1, 1.44], [0.04, 1.5], [0.0, 1.5]], 32);
    B.add('marble', ped, 'keep');
    col.addRing(0, 0, fountain.rIn - 0.05, fountain.rOut + 0.08, 0, fountain.rimY, { surface: 'stone' });
    col.addCyl(0, 0, fountain.rIn, -0.2, 0.12, { surface: 'water' });
    col.addCyl(0, 0, 0.45, 0, 1.0, { climb: false });
    col.addCyl(0, 0, 0.88, 0.95, 1.28, { climb: false });
    col.addCyl(0, 0, fountain.rOut + 0.35, 0, 0.06, { surface: 'stone' });
  }

  // ---------------- torches (brackets here, flames/lights in effects/lighting)
  const torches = [];
  const ironGeo = [];
  const torch = (x, y, z, nx, nz) => {
    const ry = Math.atan2(nx, nz);
    const plate = box(0.14, 0.32, 0.03);
    B.add('iron', xf(plate, { x: x, y: y - 0.25, z: z, ry }));
    const arm = new THREE.CylinderGeometry(0.018, 0.022, 0.42, 6);
    arm.rotateX(Math.PI / 2 - 0.5); arm.translate(0, 0, 0.19);
    B.add('iron', xf(arm, { x, y: y - 0.3, z, ry }));
    const cup = lathe([[0.02, 0], [0.07, 0.04], [0.1, 0.16], [0.11, 0.2], [0.095, 0.2], [0.085, 0.17], [0.05, 0.06]], 10);
    B.add('iron', xf(cup, { x: x + nx * 0.36, y: y - 0.25, z: z + nz * 0.36 }), 'keep');
    const rag = new THREE.SphereGeometry(0.085, 8, 6); roughen(rag, 0.015, 30, torches.length);
    B.add('burlapDark', xf(rag, { x: x + nx * 0.36, y: y - 0.07, z: z + nz * 0.36, sy: 0.9 }));
    const pos = new THREE.Vector3(x + nx * 0.36, y + 0.05, z + nz * 0.36);
    torches.push({ pos, normal: new THREE.Vector3(nx, 0, nz), lit: true, wall: new THREE.Vector3(x, y, z) });
  };
  torch(-14.3, 2.9, -3.0, 1, 0);
  torch(-14.3, 2.9, 3.0, 1, 0);
  torch(-5.0, 2.8, 14.97, 0, -1);
  torch(10.5, 2.8, 14.97, 0, -1);
  torch(14.97, 2.8, 1.0, -1, 0);
  torch(-1.7, 2.7, faceZ + 0.2, 0, 1);
  mats.burlapDark = new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 1 });

  // soot stains above torches
  const sootMat = new THREE.MeshStandardMaterial({ map: T.soot, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const sootGroup = new THREE.Group();
  scene.add(sootGroup);
  for (const t of torches) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.8), sootMat);
    p.position.copy(t.wall).addScaledVector(t.normal, 0.012); p.position.y += 0.7;
    p.lookAt(p.position.clone().add(t.normal));
    p.receiveShadow = true;
    sootGroup.add(p);
  }
  mergeStatic(sootGroup);

  // ---------------- props
  const crateGeo = (s) => {
    const parts = [];
    parts.push(box(s - 0.06, s - 0.06, s - 0.06).translate(0, s / 2, 0));
    const t = 0.07, e = s / 2 - t / 2;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      parts.push(box(t, s, t).translate(a * e, s / 2, b * e));
      parts.push(box(s, t, t).translate(0, s / 2 + a * e, b * e));
      parts.push(box(t, t, s).translate(a * e, s / 2 + b * e, 0));
    }
    // diagonal brace on two faces
    parts.push(box(t * 0.8, s * 1.25, t * 0.5).rotateZ(Math.PI / 4).translate(0, s / 2, s / 2 - 0.02));
    parts.push(box(t * 0.5, s * 1.25, t * 0.8).rotateX(Math.PI / 4).translate(s / 2 - 0.02, s / 2, 0));
    return parts;
  };
  const crate = (x, y, z, s, ry = 0) => {
    const parts = crateGeo(s);
    parts.forEach((g, i) => B.add(i === 0 ? 'wood' : 'woodDark', xf(g, { x, y, z, ry })));
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [0, 1]) {
      B.add('iron', xf(box(0.1, 0.1, 0.1).translate(a * (s / 2 - 0.035), c ? s - 0.035 : 0.035, b * (s / 2 - 0.035)), { x, y, z, ry }));
    }
    col.addBox(x, z, s / 2, s / 2, y, y + s, ry, { surface: 'wood' });
  };
  crate(-12.7, 0, 11.4, 1.0, 0.1); crate(-11.55, 0, 11.75, 0.8, -0.25); crate(-12.6, 1.0, 11.45, 0.75, 0.5);
  crate(-7.5, 0, -4.2, 1.0, 0.2); crate(-6.4, 0, -4.5, 0.9, -0.15); crate(-7.3, 1.0, -4.15, 0.8, 0.7);
  crate(4.6, 0, 4.6, 0.95, 0.6); crate(5.5, 0, 5.4, 0.8, 0.2);
  crate(12.7, 0, 11.6, 1.0, 0.05); crate(13.2, 0, 10.4, 0.85, 0.4);
  crate(5.0, plinthY, -13.7, 0.9, 0.1); crate(6.05, plinthY, -13.95, 0.7, -0.3); crate(5.1, plinthY + 0.9, -13.75, 0.65, 0.4);
  crate(2.3, 0, 13.9, 1.0, -0.1); crate(3.35, 0, 14.2, 0.8, 0.3);
  crate(12.6, 0, -9.2, 0.9, 0.3);

  // clay pots (matkas)
  const potGeo = (h, belly, neck, segs = 20) => lathe([[0.001, 0], [belly * 0.45, 0.005], [belly * 0.8, h * 0.12], [belly, h * 0.42], [belly * 0.88, h * 0.7], [neck * 1.05, h * 0.86], [neck, h * 0.92], [neck * 1.25, h * 0.97], [neck * 1.3, h], [neck * 1.1, h * 1.01], [neck * 0.95, h * 0.95]], segs);
  const pot = (x, y, z, h, o = {}) => {
    const belly = o.belly || h * 0.42, neck = o.neck || h * 0.18;
    const g = potGeo(h, belly, neck);
    if (o.lying) {
      xf(g, { rz: Math.PI / 2 - 0.08, ry: o.ry || 0 });
      g.translate(x, y + belly * 0.95, z);
      B.add('clay', g, 'keep');
      col.addCyl(x, z, belly * 0.9, y, y + belly * 1.8, { climb: false, surface: 'clay' });
      return;
    }
    B.add('clay', xf(g, { x, y, z, ry: o.ry || 0 }), 'keep');
    col.addCyl(x, z, belly * 0.95, y, y + h, { climb: false, surface: 'clay' });
  };
  pot(-9.2, 0, 14.3, 0.85); pot(-8.45, 0, 14.5, 0.62); pot(-8.9, 0, 13.6, 0.5, { lying: true, ry: 0.4 });
  pot(6.6, 0, 14.3, 0.9); pot(7.25, 0, 13.85, 0.6); pot(7.6, 0, 14.5, 0.48);
  pot(-4.5, plinthY, -14.2, 0.8); pot(-3.85, plinthY, -14.45, 0.55); pot(-14.2, 0, -12.8, 0.7); pot(-13.6, 0, -13.5, 0.5);
  pot(9.6, 0, 11.4, 0.55, { lying: true, ry: -0.6 });
  pot(13.9, 0, -6.2, 0.7);
  // broken pot + shards
  {
    const g = lathe([[0.001, 0], [0.2, 0.005], [0.32, 0.08], [0.38, 0.28], [0.34, 0.45], [0.2, 0.56], [0.17, 0.6]], 18, 0.38, 0.4, Math.PI * 1.25);
    B.add('clay', xf(g, { x: -7.9, z: 13.9, rz: 0.25 }), 'keep');
    for (let k = 0; k < 7; k++) {
      const sh = new THREE.CylinderGeometry(0.36, 0.38, 0.12 + rnd() * 0.1, 6, 1, true, rnd() * 6, 0.5 + rnd() * 0.4);
      const sg = xf(sh, { x: -7.5 + rnd() * 0.9, y: 0.03, z: 13.4 + rnd() * 0.8, rx: Math.PI / 2 + (rnd() - 0.5) * 0.4, ry: rnd() * 6 });
      B.add('clay', sg);
    }
    col.addCyl(-7.9, 13.9, 0.38, 0, 0.6, { climb: false });
  }

  // sacks
  const sack = (x, y, z, s = 1, ry = 0) => {
    const g = new THREE.SphereGeometry(0.32, 14, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      py = Math.max(py, -0.22);
      const k = 1 + noise2(px * 6 + x, pz * 6 + z, 3) * 0.1;
      p.setXYZ(i, px * 1.1 * k, (py + 0.22) * 1.25 * (py > 0.2 ? 0.8 : 1), pz * 0.8 * k);
    }
    g.computeVertexNormals();
    B.add('burlap', xf(g, { x, y, z, ry, sx: s, sy: s, sz: s }));
    col.addBox(x, z, 0.34 * s, 0.26 * s, y, y + 0.6 * s, ry, { surface: 'cloth', climb: false });
  };
  sack(-11.0, 0, 14.25, 1, 0.2); sack(-10.3, 0, 14.4, 0.9, -0.3); sack(-10.65, 0.5, 14.3, 0.85, 1.4);
  sack(5.0, 0, 14.3, 1, 0.1); sack(5.65, 0, 14.15, 0.9, 0.7); sack(-10.5, plinthY, -14.2, 1, 0.4);

  // ---------------- bullock cart
  {
    const cx = 10.6, cz = 8.4, ry = 0.45;
    const cg = [];
    const W = (g, o) => cg.push(['wood', xf(g, o)]);
    W(box(2.1, 0.08, 1.3), { y: 0.9 });
    for (const s of [-1, 1]) {
      W(box(2.1, 0.08, 0.08), { y: 1.12, z: s * 0.62 });
      W(box(2.1, 0.08, 0.08), { y: 1.3, z: s * 0.62 });
      for (let k = 0; k < 6; k++) W(box(0.06, 0.42, 0.06), { x: -1.0 + k * 0.4, y: 1.1, z: s * 0.62 });
    }
    W(box(0.08, 0.3, 1.3), { x: -1.03, y: 1.08 });
    // axle and shafts (yoke pole)
    cg.push(['iron', xf(new THREE.CylinderGeometry(0.04, 0.04, 1.7, 8), { y: 0.65, rx: Math.PI / 2 })]);
    for (const s of [-1, 1]) {
      const sh = new THREE.CylinderGeometry(0.05, 0.06, 2.6, 8);
      W(sh, { x: 2.15, y: 0.48, z: s * 0.32, rz: Math.PI / 2 + 0.33 });
    }
    W(box(0.1, 0.1, 0.9), { x: 3.3, y: 0.12 });
    // wheels
    for (const s of [-1, 1]) {
      const z = s * 0.8;
      const rimG = lathe([[0.58, -0.05], [0.66, -0.05], [0.66, 0.05], [0.58, 0.05], [0.58, -0.05]], 28);
      cg.push(['woodDark', xf(rimG, { y: 0.66, z, rx: Math.PI / 2 })]);
      cg.push(['iron', xf(new THREE.CylinderGeometry(0.675, 0.675, 0.08, 28, 1, true), { y: 0.66, z, rx: Math.PI / 2 })]);
      cg.push(['woodDark', xf(new THREE.CylinderGeometry(0.12, 0.12, 0.22, 12), { y: 0.66, z, rx: Math.PI / 2 })]);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        cg.push(['woodDark', xf(new THREE.CylinderGeometry(0.025, 0.03, 0.5, 5), { x: Math.cos(a) * 0.36, y: 0.66 + Math.sin(a) * 0.36, z, rz: a - Math.PI / 2 })]);
      }
    }
    for (const [k, g] of cg) { xf(g, { ry }); g.translate(cx, 0, cz); B.add(k, g); }
    col.addBox(cx, cz, 1.1, 0.9, 0, 0.94, ry, { surface: 'wood' });
    col.addBox(cx + Math.cos(-ry) * 2.3, cz + Math.sin(-ry) * 2.3, 1.2, 0.35, 0, 0.35, ry, { surface: 'wood', climb: false, sight: false });
    // load
    sack(cx - 0.35, 0.94, cz + 0.15, 0.9, 0.6);
    sack(cx + 0.3, 0.94, cz - 0.25, 0.85, -0.4);
    pot(cx + 0.55, 0.94, cz + 0.35, 0.5);
  }

  // ---------------- planter with a tree (built in plants), potted plants
  const planter = { x: -8.5, z: 7.5, s: 2.2, h: 0.55 };
  B.add('buff', xf(box(planter.s, planter.h, planter.s), { x: planter.x, y: planter.h / 2, z: planter.z }));
  B.add('buff', xf(box(planter.s + 0.12, 0.08, planter.s + 0.12), { x: planter.x, y: planter.h, z: planter.z }));
  B.add('soil', xf(box(planter.s - 0.2, 0.02, planter.s - 0.2), { x: planter.x, y: planter.h + 0.04, z: planter.z }));
  col.addBox(planter.x, planter.z, planter.s / 2, planter.s / 2, 0, planter.h + 0.04, 0, { surface: 'soil' });
  col.addCyl(planter.x + 0.1, planter.z - 0.05, 0.16, 0, 3.0, { climb: false });

  const pottedSpots = [[-14.0, -5.4], [-14.0, 5.4], [-5.1, -9.7], [5.1, -9.7], [3.5, -3.6], [-3.5, 3.6]];
  for (const [x, z] of pottedSpots) {
    const g = lathe([[0.001, 0], [0.26, 0], [0.3, 0.06], [0.38, 0.45], [0.42, 0.55], [0.44, 0.62], [0.38, 0.62], [0.36, 0.56], [0.001, 0.56]], 20);
    B.add('clay', xf(g, { x, z }), 'keep');
    col.addCyl(x, z, 0.42, 0, 0.62, { climb: false, surface: 'clay' });
  }

  // ---------------- rubble and chipped stones near wall bases
  for (let k = 0; k < 16; k++) {
    const side = Math.floor(rnd() * 4);
    const t = rnd() * 26 - 13;
    let x = 0, z = 0;
    if (side === 0) { x = t; z = -14.6; } else if (side === 1) { x = t; z = 14.6; } else if (side === 2) { x = 14.6; z = t; } else { x = -14.6; z = t; }
    if (Math.abs(z) < 4.5 && side === 3) continue;
    const g = new THREE.DodecahedronGeometry(0.06 + rnd() * 0.12, 0);
    roughen(g, 0.02, 12, k);
    B.add(rnd() < 0.7 ? 'sand' : 'buff', xf(g, { x, y: 0.04, z, ry: rnd() * 6, sy: 0.6 }));
  }

  // ---------------- distant silhouettes beyond the walls (fogged)
  {
    const dome = lathe([[6, 0], [6.6, 2.0], [6.5, 4.5], [5.4, 7.0], [3.6, 9.0], [1.6, 10.2], [0.5, 10.7], [0, 11]], 28);
    const drum = new THREE.CylinderGeometry(6.2, 6.4, 6, 16);
    const base = box(26, 16, 22);
    const g1 = [xf(base.clone(), { x: 62, y: 8, z: -66 }), xf(drum.clone(), { x: 62, y: 19, z: -66 })];
    for (const g of g1) B.add('distant', g);
    B.add('distantDome', xf(dome.clone(), { x: 62, y: 22, z: -66 }), 'keep');
    const minaret = lathe([[1.6, 0], [1.4, 18], [1.9, 18.3], [1.9, 19], [1.2, 19.2], [1.1, 28], [1.7, 28.3], [1.7, 29], [1.0, 29.2], [1.2, 30.5], [0.6, 31.5], [0.0, 32.2]], 12);
    for (const [x, z] of [[46, -78], [78, -54]]) B.add('distant', xf(minaret.clone(), { x, z }), 'keep');
    const tower = lathe([[4, 0], [3.6, 20], [4.2, 20.4], [4.2, 21]], 12);
    const ch = lathe([[3, 0], [3.2, 1.5], [2.4, 3], [1.0, 4], [0, 4.4]], 16);
    for (const [x, z] of [[-52, 60], [-70, 28], [44, 70]]) { B.add('distant', xf(tower.clone(), { x, z }), 'keep'); B.add('distantDome', xf(ch.clone(), { x, y: 21, z }), 'keep'); }
    B.add('distant', xf(box(60, 14, 8), { x: 0, y: 7, z: -90 }));
  }

  const meshes = B.flush(scene, mats, { noCast: ['marble_inlay'] });
  // distant buildings don't need to cast shadows into the courtyard
  for (const k of ['distant', 'distantDome']) if (meshes[k]) { meshes[k].castShadow = false; meshes[k].receiveShadow = false; }

  return { mats, groundMat, torches, fountain, planter, pottedSpots, arc: { faceZ, plinthY }, spawn: new THREE.Vector3(-13.2, 0, 13.2), spawnYaw: -0.85 };
}

// ------------------------------------------------------------------ carved pieces
// Engaged/freestanding Mughal-style column: vase base, fluted shaft, bell capital.
function makeColumn(h, r) {
  const prof = [
    [r * 1.55, 0], [r * 1.55, 0.04 * h], [r * 1.3, 0.06 * h], [r * 1.35, 0.08 * h], [r * 1.1, 0.1 * h],
    [r * 1.45, 0.15 * h], [r * 1.5, 0.19 * h], [r * 1.1, 0.24 * h], [r * 0.95, 0.27 * h],
    [r * 1.0, 0.3 * h], [r * 0.95, 0.75 * h], [r * 1.08, 0.78 * h], [r * 0.98, 0.8 * h],
    [r * 1.0, 0.84 * h], [r * 1.35, 0.9 * h], [r * 1.5, 0.95 * h], [r * 1.55, 0.97 * h], [r * 1.5, h], [0.001, h],
  ];
  const g = lathe(prof, 24);
  // flutes on the shaft: modulate radius between 30% and 75% height
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.3 * h || y > 0.75 * h) continue;
    const x = p.getX(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 - 0.07 * Math.pow(Math.abs(Math.cos(a * 8)), 0.6);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// Stepped S-curve bracket supporting a chhajja; extends towards +z.
function makeBracket(scale = 1) {
  const s = new THREE.Shape();
  const k = scale;
  s.moveTo(0, 0); s.lineTo(0, 0.6 * k); s.lineTo(0.55 * k, 0.6 * k); s.lineTo(0.55 * k, 0.5 * k);
  s.bezierCurveTo(0.3 * k, 0.45 * k, 0.3 * k, 0.15 * k, 0.12 * k, 0.12 * k);
  s.lineTo(0.12 * k, 0.04 * k); s.lineTo(0.05 * k, 0);
  const g = extrude(s, 0.14 * k, 0.01, 6);
  g.rotateY(-Math.PI / 2);
  g.translate(0.07 * k, 0, 0);
  return g;
}

// Curved "bangla" roof attached to a wall at local x=0, extending towards -x.
function banglaRoof(depth, width, h, nu, nv) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv; // 0 = front eave, 1 = wall
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const ridge = 0.55 + 0.45 * Math.sin(Math.PI * u);
      const vault = Math.sin(v * Math.PI / 2);
      const y = (0.08 + h * vault) * ridge;
      pos.push(-depth * (1 - v), y, (u - 0.5) * width);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // give it thickness by adding the underside
  const under = g.clone();
  under.translate(0, -0.06, 0);
  const ui = under.index.array;
  for (let k = 0; k < ui.length; k += 3) { const t = ui[k]; ui[k] = ui[k + 1]; ui[k + 1] = t; }
  under.computeVertexNormals();
  return mergeGeometries([g.toNonIndexed(), under.toNonIndexed()]);
}

export { archPoints, lathe, xf, box, roughen, Builder };

// ------------------------------------------------------------------ cloth awnings with wind
export function buildAwnings(scene, T, col) {
  const time = { value: 0 };
  const mk = (set) => {
    // Sangarh cloth (render/sangarh.glsl.js): wrap, the sun through it from behind, and the wind by aSway
    if (!SANGARH_OLD) return windCloth(thinCloth(matFromSet(set, { side: THREE.DoubleSide, normalScale: 1.2 })));
    // ?sangarh=old: the wind patch of its own, as before
    const m = uniqueMatFromSet(set, { side: THREE.DoubleSide, normalScale: 1.2 });
    m.onBeforeCompile = (sh) => {
      THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(m, sh); // the shared uniforms first (render/sangarh.glsl.js)
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;') // aSway: declared by the shared code
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float w1 = sin(uTime * 1.6 + position.x * 0.7) * 0.05 + sin(uTime * 2.9 + position.x * 2.1 + position.z * 1.3) * 0.018;
          transformed.y += w1 * aSway;
          transformed.z += sin(uTime * 1.3 + position.x * 0.5) * 0.02 * aSway;`);
    };
    m.customProgramCacheKey = () => 'awning';
    m.userData.movesVertices = true; // wind in the shader: no depth pre-pass (prepass.js)
    return m;
  };
  const mats = [mk(T.clothStriped), mk(T.clothStriped2)];
  const poleParts = [];
  const awn = (x0, x1, mat, seed) => {
    const nu = 18, nv = 10, zW = 14.97, zF = 12.15, yW = 3.35, yF = 2.5;
    const pos = [], uv = [], sway = [], idx = [];
    const sagAt = (u, v) => 0.2 * Math.sin(Math.PI * ((u * 3) % 1)) * Math.sin(Math.PI * v * 0.95) + 0.06 * Math.sin(Math.PI * v);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const x = lerpN(x0, x1, u), z = lerpN(zW, zF, v);
      const y = lerpN(yW, yF, v) - sagAt(u, v) + noise2(x * 3 + seed, z * 3, 5) * 0.015;
      pos.push(x, y, z); uv.push((x - x0), (zW - z) * 1.15); sway.push(v * v);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // scalloped valance hanging from the front edge
    const base = pos.length / 3;
    const nS = 36;
    for (let i = 0; i <= nS; i++) {
      const u = i / nS, x = lerpN(x0, x1, u);
      const y = yF - sagAt(u, 1);
      const scal = 0.18 + 0.07 * Math.abs(Math.sin(u * Math.PI * 12));
      pos.push(x, y, zF, x, y - scal, zF - 0.02);
      uv.push(x - x0, 3.3, x - x0, 3.5);
      sway.push(1, 1.2);
    }
    for (let i = 0; i < nS; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    // poles at the front edge, with guy ropes
    for (const u of [0, 1 / 3, 2 / 3, 1]) {
      const x = lerpN(x0, x1, u) + (u === 0 ? 0.08 : u === 1 ? -0.08 : 0);
      const top = yF - sagAt(u, 1) + 0.18;
      poleParts.push(xf(new THREE.CylinderGeometry(0.04, 0.05, top, 8), { x, y: top / 2, z: zF }));
      poleParts.push(xf(new THREE.SphereGeometry(0.06, 8, 6), { x, y: top, z: zF }));
      col.addCyl(x, zF, 0.07, 0, top, { climb: false, surface: 'wood' });
      if (u === 0 || u === 1) {
        const a = new THREE.Vector3(x, top - 0.05, zF), b = new THREE.Vector3(x + (u === 0 ? -0.0 : 0.0), 0.02, zF - 1.1);
        const len = a.distanceTo(b);
        const rope = new THREE.CylinderGeometry(0.008, 0.008, len, 4);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        rope.applyQuaternion(q); rope.translate(mid.x, mid.y, mid.z);
        poleParts.push(rope);
        poleParts.push(xf(new THREE.CylinderGeometry(0.02, 0.012, 0.25, 5), { x: b.x, y: 0.08, z: b.z, rx: 0.4 }));
      }
    }
    col.addBox((x0 + x1) / 2, (zW + zF) / 2, (x1 - x0) / 2, (zW - zF) / 2, yF - 0.3, yW, 0, { solid: false });
  };
  awn(-13.5, -7.5, mats[0], 1);
  awn(1.5, 7.5, mats[1], 2);
  const merged = mergeGeometries(poleParts.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }));
  const poleMat = matFromSet(T.wood, { color: 0x9a8a78, span: 0.6 });
  const poles = new THREE.Mesh(merged, poleMat);
  poles.castShadow = true; poles.receiveShadow = true;
  scene.add(poles);
  return { update(t) { time.value = t; } };
}
function lerpN(a, b, t) { return a + (b - a) * t; }
