// The rooftop kit (AAA-ROADMAP.md section I): the pigeon tower that marks the loft as home, water tanks,
// stair huts and domed pavilions so no walkable roof is a bare slab, and the paper kites over the city by day
// (the kite fights of side quest S1). Tanks, huts and pavilion columns are solid; they go only where they keep
// clear of every way on and off the roof (the `keep` points the caller gives).
import * as THREE from 'three';
import { xf, box, lathe } from '../world.js';
import { mulberry32 } from '../utils.js';
import { bar, chhatri, matka } from './dressing.js';
import { farHouseMat, farColours, tagFar, mergeFar } from './farshade.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ roof furniture

/** Half the footprint of each piece (w along x, d along z). */
const SIZE = { tank: { w: 1.08, d: 1.08 }, hut: { w: 1.7, d: 1.5 }, chhatri: { w: 1.9, d: 1.9 } };
const CLEAR = 0.35; // m: Azar's half width and a little, round every keep point
const EDGE = 0.2;   // m: from a piece to the roof's edge

/** A water tank: a banded drum with a lid, on two stone sleepers. */
function tank(gb, x, z, y) {
  for (const s of [-0.3, 0.3]) gb.B.add('buff', box(0.22, 0.3, 1.0).translate(x + s, y + 0.15, z));
  gb.B.add('clay', new THREE.CylinderGeometry(0.5, 0.46, 0.9, 14).translate(x, y + 0.75, z));
  for (const h of [0.48, 1.02]) gb.B.add('iron', new THREE.CylinderGeometry(0.52, 0.52, 0.06, 14, 1, true).translate(x, y + h, z));
  gb.B.add('woodDark', new THREE.CylinderGeometry(0.54, 0.54, 0.07, 14).translate(x, y + 1.23, z));
  gb.col.addCyl(x, z, 0.52, y, y + 1.27, { climb: false });
}

/** A stair hut: where the stairs from the house below come out. door: the side its door is on (±1 along x). */
function hut(gb, x, z, y, door, mat) {
  const { w, d } = SIZE.hut, h = 1.9;
  gb.B.add(mat, box(w, h, d).translate(x, y + h / 2, z));
  gb.B.add('buff', xf(box(w + 0.3, 0.12, d + 0.3), { x, y: y + h + 0.1, z, rx: 0.07 }));
  gb.B.add('woodDark', box(0.05, 1.6, 0.86).translate(x + door * (w / 2 + 0.01), y + 0.8, z));
  gb.B.add('dark', box(0.06, 1.45, 0.66).translate(x + door * (w / 2 + 0.012), y + 0.73, z));
  gb.col.addBox(x, z, w / 2, d / 2, y, y + h + 0.16, 0, { climb: false });
}

/** A domed pavilion you can walk into: the columns are solid. */
function pavilion(gb, x, z, y) {
  const s = 0.95;
  chhatri(gb, x, z, y, s);
  for (const [dx, dz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) {
    gb.col.addBox(x + dx * s, z + dz * s, 0.1, 0.1, y, y + 1.75 * s, 0, { climb: false, sight: false });
  }
}

/** Is a footprint (centre x, z, size s) clear of the keep points {x, z}, segments {x, z, x1, z1} and pieces {x, z, w, d}? */
function clear(x, z, s, keep) {
  return keep.every((k) => {
    if (k.w !== undefined) return Math.abs(k.x - x) > (k.w + s.w) / 2 + 0.8 || Math.abs(k.z - z) > (k.d + s.d) / 2 + 0.8; // a way between
    let px = k.x, pz = k.z;
    if (k.x1 !== undefined) { // the nearest point of the segment
      const ax = k.x1 - k.x, az = k.z1 - k.z, t = Math.max(0, Math.min(1, ((x - k.x) * ax + (z - k.z) * az) / (ax * ax + az * az || 1)));
      px = k.x + ax * t; pz = k.z + az * t;
    }
    return Math.hypot(Math.max(0, Math.abs(px - x) - s.w / 2), Math.max(0, Math.abs(pz - z) - s.d / 2)) > CLEAR;
  });
}

/**
 * Put one piece on a flat roof (centre x, z, size w × d, height y): the first of the kinds asked for that
 * fits in a corner clear of the keep points, else nothing. Returns the kind placed, and adds the piece to
 * `keep`, so a second call on the same roof keeps off it.
 */
export function roofPiece(gb, { x, z, w, d, y }, kinds, keep = [], rnd = Math.random) {
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const first = Math.floor(rnd() * 4);
  for (const kind of kinds) {
    const s = SIZE[kind];
    for (let i = 0; i < 4; i++) {
      const [cx, cz] = corners[(first + i) % 4];
      const px = x + cx * (w / 2 - s.w / 2 - EDGE), pz = z + cz * (d / 2 - s.d / 2 - EDGE);
      if (w < s.w + 0.8 || d < s.d + 0.8 || !clear(px, pz, s, keep)) continue;
      if (kind === 'tank') tank(gb, px, pz, y);
      else if (kind === 'hut') hut(gb, px, pz, y, -cx, rnd() < 0.5 ? 'plaster' : 'sand');
      else pavilion(gb, px, pz, y);
      if (kind === 'hut' && rnd() < 0.5) matka(gb, px - cx * 0.4, pz - cz * (s.d / 2 + 0.3), 0.8, y);
      keep.push({ x: px, z: pz, w: s.w, d: s.d });
      return kind;
    }
  }
  return null;
}

/**
 * The places on a roof to leave free: where you pull yourself up each climbing column of its holds
 * (faces: side -> columns, m from the middle of the face, as climbFace returns them).
 */
export function pullUps({ x, z, w, d }, faces) {
  const out = [];
  for (const [side, cols] of Object.entries(faces)) for (const a of cols) for (const inset of [0.35, 1.0]) {
    if (side === 'N') out.push({ x: x + a, z: z - d / 2 + inset });
    else if (side === 'S') out.push({ x: x + a, z: z + d / 2 - inset });
    else if (side === 'E') out.push({ x: x + w / 2 - inset, z: z + a });
    else out.push({ x: x - w / 2 + inset, z: z + a });
  }
  return out;
}

// ------------------------------------------------------------------ the pigeon tower

/**
 * The tower on the loft's roof: a tall lattice of perches and nest boxes with a flag above it, the one
 * thing on the skyline that says where home is. Visual only (the loft's roof can't be reached).
 * Returns the flag's foot, for Sky.addFlag.
 */
export function pigeonTower(gb, x, z, y) {
  const h = 4.2, half = 0.8, top = half * 0.62;
  const leg = (sx, sz, t) => V3(x + sx * (half + (top - half) * t), y + h * t, z + sz * (half + (top - half) * t));
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  corners.forEach(([sx, sz], i) => {
    const [nx, nz] = corners[(i + 1) % 4];
    bar(gb, 'woodDark', leg(sx, sz, 0), leg(sx, sz, 1), 0.1);
    for (let k = 0; k < 3; k++) { // braces crossing on each face, and a rail above them
      bar(gb, 'woodDark', leg(sx, sz, k / 3), leg(nx, nz, (k + 1) / 3), 0.05);
      bar(gb, 'woodDark', leg(nx, nz, k / 3), leg(sx, sz, (k + 1) / 3), 0.05);
      bar(gb, 'wood', leg(sx, sz, (k + 1) / 3), leg(nx, nz, (k + 1) / 3), 0.08);
    }
  });
  // the nest house at the top: a white box of pigeon holes under a little dome, a perch ledge round it
  const ty = y + h;
  gb.B.add('wood', box(1.7, 0.08, 1.7).translate(x, ty + 0.04, z));
  gb.B.add('plaster', box(1.2, 0.85, 1.2).translate(x, ty + 0.5, z));
  for (let k = 0; k < 4; k++) for (const [a, b] of [[-0.3, 0.3], [0.3, 0.3], [-0.3, 0.66], [0.3, 0.66], [0, 0.48]]) {
    gb.B.add('dark', box(0.17, 0.2, 0.02).translate(a, ty + b, 0.61).rotateY(k * Math.PI / 2).translate(x, 0, z));
  }
  gb.B.add('buff', box(1.45, 0.09, 1.45).translate(x, ty + 0.97, z));
  gb.B.add('plaster', lathe([[0.55, 0], [0.6, 0.14], [0.5, 0.36], [0.28, 0.54], [0.04, 0.62]], 12).translate(x, ty + 1.0, z), 'keep');
  // the flag pole
  const foot = V3(x, ty + 1.6, z);
  bar(gb, 'woodDark', foot, V3(x, ty + 4.4, z), 0.035, true);
  // pigeons at rest on the ledge
  for (const [a, b] of [[-0.6, 0.72], [-0.2, 0.74], [0.55, 0.7], [0.74, -0.3], [-0.72, -0.5]]) {
    gb.B.add('plaster', new THREE.SphereGeometry(0.09, 7, 5).scale(1, 0.85, 1.4).translate(x + a, ty + 0.17, z + b));
  }
  // the tower shows from far off too (the chunk's stand-in)
  gb.farBox(x, y, z, 1.1, h, 1.1, 0x6e5a48);
  gb.farBox(x, ty, z, 1.3, 1.4, 1.3, 0xc9a27a);
  return V3(x, ty + 4.4, z);
}

// ------------------------------------------------------------------ flags and kites

/** A geometry in one colour for the far material (lit and fogged like the city, no windows, no new shader). */
const tinted = (g, color) => farColours(tagFar(g, 999, -1), color);

/** One geometry from several tinted ones. */
function joined(parts) {
  const colours = parts.flatMap((g) => Array.from((g.index ? g.toNonIndexed() : g).attributes.color.array));
  const out = mergeFar(parts);
  out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colours), 3));
  return out;
}

/** A flat triangle (both faces) from three points. */
function tri(a, b, c) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, b]);
  g.computeVertexNormals();
  return g;
}

/** The moving things over the roofs: the loft's flag (always) and the paper kites (by day and dusk). */
export class Sky {
  constructor(scene) {
    this.mat = farHouseMat(0xffffff, { scale: 1, fog: 0.35, fogMax: 0.6, vc: true, paint: false, own: true });
    this.group = new THREE.Group(); this.group.name = 'sky';
    this.group.userData.noAO = true; // thin things high up: nothing for ambient occlusion to do
    scene.add(this.group);
    this.kites = new THREE.Group();
    this.group.add(this.kites);
    this.flags = [];
    this.flyers = [];
    this.makeKites();
  }

  /** A long pennant from the top of a pole. */
  addFlag(at, color = 0xb83020) {
    const g = new THREE.PlaneGeometry(1.9, 0.8, 10, 1).translate(0.95, -0.4, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, -0.4 + (p.getY(i) + 0.4) * (1 - 0.75 * p.getX(i) / 1.9)); // tapering
    const flat = g.toNonIndexed();
    const back = flat.clone();
    for (const name of ['position', 'normal', 'uv']) { // the other face: each triangle wound the other way
      const a = back.attributes[name], k = a.itemSize;
      for (let i = 0; i < a.count; i += 3) for (let c = 0; c < k; c++) {
        const t = a.array[(i + 1) * k + c]; a.array[(i + 1) * k + c] = a.array[(i + 2) * k + c]; a.array[(i + 2) * k + c] = t;
      }
    }
    for (let i = 0; i < back.attributes.normal.count; i++) back.attributes.normal.setZ(i, -1);
    const geo = joined([tinted(flat, color), tinted(back, color)]);
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.position.copy(at);
    mesh.rotation.y = -0.5;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.flags.push({ mesh, base: geo.attributes.position.array.slice() });
  }

  makeKites() {
    const rnd = mulberry32(211);
    // [kite: x, y, z], [where its string goes down: behind the tall houses, out of sight], colours
    const K = [
      [[-30, 27, 4], [-60, 7, 14], 0xb83020, 0xd88d2a],
      [[14, 34, -40], [58, 7, -30], 0x2f4a7a, 0xe6dcc6],
      [[34, 25, 22], [62, 7, 34], 0xd88d2a, 0x4a6a28],
      [[-10, 38, -96], [-62, 7, -86], 0x7c2c24, 0xe6dcc6],
      [[24, 29, -138], [60, 7, -150], 0x4a6a28, 0xd88d2a],
    ];
    for (const [at, down, c1, c2] of K) {
      const top = V3(0, 0.75, 0), left = V3(-0.55, 0.1, 0), right = V3(0.55, 0.1, 0), foot = V3(0, -0.6, 0);
      const parts = [tinted(tri(top, left, foot), c1), tinted(tri(top, foot, right), c2)];
      // a tail of little paper twists
      for (let i = 0; i < 6; i++) {
        const y = -0.75 - i * 0.28, x = Math.sin(i * 1.4) * 0.12;
        parts.push(tinted(tri(V3(x - 0.11, y, 0), V3(x, y - 0.1, 0), V3(x + 0.11, y + 0.02, 0)), i % 2 ? c1 : c2));
      }
      const mesh = new THREE.Mesh(joined(parts), this.mat);
      mesh.scale.setScalar(1.3);
      // the string: a thin ribbon from the kite's middle, sagging, to the far roof
      const end = V3(...down).sub(V3(...at)), sag = end.length() * 0.09, strings = [];
      const pt = (t) => end.clone().multiplyScalar(t).add(V3(0, -Math.sin(Math.PI * t) * sag, 0));
      const side = V3(-end.z, 0, end.x).normalize().multiplyScalar(0.012);
      for (let i = 0; i < 10; i++) {
        const a = pt(i / 10), b = pt((i + 1) / 10);
        strings.push(tinted(tri(a.clone().add(side), a.clone().sub(side), b.clone().add(side)), 0x8a7a66));
        strings.push(tinted(tri(a.clone().sub(side), b.clone().sub(side), b.clone().add(side)), 0x8a7a66));
      }
      const holder = new THREE.Group();
      holder.position.set(...at);
      const string = new THREE.Mesh(joined(strings), this.mat);
      // the kite faces down its string
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.atan2(end.x, end.z);
      holder.add(mesh, string);
      this.kites.add(holder);
      this.flyers.push({ holder, mesh, string, at: V3(...at), end, yaw: mesh.rotation.y, phase: rnd() * 7, speed: 0.5 + rnd() * 0.4 });
    }
  }

  /** Kites come down for the night. */
  setTime(kind) { this.kites.visible = kind !== 'night'; }

  update(t) {
    for (const f of this.flags) {
      const p = f.mesh.geometry.attributes.position, b = f.base;
      for (let i = 0; i < p.count; i++) {
        const x = b[i * 3], k = x / 1.9;
        p.setZ(i, b[i * 3 + 2] + Math.sin(t * 5 - x * 3.4) * 0.2 * k);
        p.setY(i, b[i * 3 + 1] + Math.sin(t * 2.3 - x * 2) * 0.06 * k - 0.12 * k * k);
      }
      p.needsUpdate = true;
    }
    if (!this.kites.visible) return;
    for (const f of this.flyers) {
      const a = t * f.speed + f.phase;
      // the kite swoops; its string's far end stays put
      const dx = Math.sin(a) * 2.6 + Math.sin(a * 2.7) * 0.5, dy = Math.sin(a * 1.7) * 1.3;
      f.holder.position.set(f.at.x + dx, f.at.y + dy, f.at.z);
      f.string.scale.set((f.end.x - dx) / (f.end.x || 1), (f.end.y - dy) / (f.end.y || 1), 1);
      f.mesh.rotation.z = Math.sin(a * 2.7) * 0.25 - Math.cos(a) * 0.2;
    }
  }
}
