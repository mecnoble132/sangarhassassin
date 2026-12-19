// Animals: a resting camel and a zebu ox (the spice cart's), built from smooth swept shapes rather
// than boxes. Each returns a Group with userData.update(dt, t, speed) to animate it.
// Facing −z, origin on the ground under the middle of the body (like makeCamel/makeOx in figures.js).
import * as THREE from 'three';
import { matFromSet, uniqueMatFromSet, flat, toPalette, keptAttributes, allMaps } from './render/materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadModel, instance } from './assets/manager.js';
import { mulberry32 } from './utils.js';

/**
 * Merge each group's direct mesh children that share a material into one mesh (in that group's space),
 * all the way down. Groups that animate keep their own transforms, so the result moves the same with
 * far fewer draw calls.
 */
export function mergeChildren(node) {
  for (const c of [...node.children]) if (!c.isMesh) mergeChildren(c);
  for (const c of node.children) if (c.isMesh && !c.userData.keep) toPalette(c); // plain colours: one palette mesh
  const byMat = new Map();
  for (const c of node.children) if (c.isMesh && !c.isSkinnedMesh && !c.userData.keep) { if (!byMat.has(c.material)) byMat.set(c.material, []); byMat.get(c.material).push(c); }
  for (const [mat, list] of byMat) {
    if (list.length < 2) continue;
    const geos = list.map((m) => {
      m.updateMatrix();
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      const keep = keptAttributes(mat);
      for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      return g.applyMatrix4(m.matrix);
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    for (const m of list) node.remove(m);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = list.some((m) => m.castShadow); mesh.receiveShadow = true;
    node.add(mesh);
  }
  return node;
}

/**
 * A tube along points with a varying radius (radii: one per point, interpolated), optionally flattened:
 * squash scales the tube across (sideways, for ears and dewlaps).
 */
export function sweep(points, radii, { tubular = 16, radial = 10, squash = 1, cap = true } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))));
  const fr = curve.computeFrenetFrames(tubular, false);
  const pos = [], idx = [];
  const rAt = (u) => {
    const f = u * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(f)), k = f - i;
    const s = k * k * (3 - 2 * k);
    return radii[i] * (1 - s) + radii[i + 1] * s;
  };
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular, p = curve.getPointAt(u), r = rAt(u);
    const N = fr.normals[i], B = fr.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a) * r, s = Math.sin(a) * r * squash;
      pos.push(p.x + N.x * c + B.x * s, p.y + N.y * c + B.y * s, p.z + N.z * c + B.z * s);
    }
  }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  if (cap) {
    // round the ends off with a centre point
    for (const [i, flip] of [[0, true], [tubular, false]]) {
      const c = curve.getPointAt(i / tubular), ci = pos.length / 3;
      pos.push(c.x, c.y, c.z);
      for (let j = 0; j < radial; j++) { const a = i * (radial + 1) + j; if (flip) idx.push(ci, a + 1, a); else idx.push(ci, a, a + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = [];
  for (let k = 0; k < pos.length / 3; k++) uv.push(pos[k * 3] * 3 + pos[k * 3 + 2] * 3, pos[k * 3 + 1] * 3);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const ell = (rx, ry, rz, seg = 18) => new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)).scale(rx, ry, rz);
function add(parent, geo, mat, p = [0, 0, 0], r = null) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...p);
  if (r) m.rotation.set(...r);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function group(parent, p = [0, 0, 0]) { const g = new THREE.Group(); g.position.set(...p); parent.add(g); return g; }

const cache = new Map();
/**
 * The painted-style hide: one flat colour (the skin set's fine bumps, not its human colour map), darkened
 * towards the ground like soft contact shadow, with a faint light rim at grazing angles for short fur.
 * Matte on purpose: the animals are stylised, not photo-real (PLAN.md, "Stylised people and animals").
 */
function stylise(m) {
  m.defines = { ...m.defines, SANGARH_HIDE: '' }; // Sangarh code (render/sangarh.glsl.js)
  return m;
}
function hide(T, color, key) {
  if (!cache.has(key)) { const m = uniqueMatFromSet(T.skin, { color, normalScale: 0.1, span: 0.12, roughness: 0.95 }); m.map = allMaps({}).map; cache.set(key, stylise(m)); }
  return cache.get(key);
}
function paint(color, key, rough = 0.8) {
  return flat(color, rough); // a palette colour (render/materials.js); key: kept for the callers
}

/**
 * A body lofted through elliptical cross-sections along z (front to back), so the back line, hump and
 * belly are one smooth silhouette. Each section: [z, cy, rx, ryTop, ryBottom, rxTop?] (rxTop narrows the
 * upper half, for a hump). Returns { geo, ring(z, a, out) } where ring gives a point on the surface.
 */
function loft(sections, radial = 20, steps = 4) {
  const S = sections.map(([z, cy, rx, ryT, ryB, rxT]) => ({ z, cy, rx, ryT, ryB, rxT: rxT ?? rx })).sort((a, b) => a.z - b.z);
  const at = (z) => {
    let i = 0;
    while (i < S.length - 2 && z > S[i + 1].z === S[0].z < S[1].z) i++;
    const a = S[i], b = S[i + 1];
    let k = (z - a.z) / (b.z - a.z); k = Math.min(1, Math.max(0, k)); k = k * k * (3 - 2 * k);
    const o = {}; for (const key of ['z', 'cy', 'rx', 'ryT', 'ryB', 'rxT']) o[key] = a[key] + (b[key] - a[key]) * k;
    return o;
  };
  const ring = (z, a, out = 0) => {
    const s = at(z), c = Math.cos(a), up = Math.max(0, c), w = up * up * (3 - 2 * up);
    const rx = s.rx + (s.rxT - s.rx) * w + out, ry = (c > 0 ? s.ryT : s.ryB) + out;
    return new THREE.Vector3(Math.sin(a) * rx, s.cy + c * ry, z);
  };
  const zs = [];
  for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < steps; k++) zs.push(S[i].z + (S[i + 1].z - S[i].z) * k / steps);
  zs.push(S[S.length - 1].z);
  const pos = [], idx = [];
  for (const z of zs) for (let j = 0; j <= radial; j++) { const p = ring(z, j / radial * Math.PI * 2); pos.push(p.x, p.y, p.z); }
  const R = radial + 1;
  for (let i = 0; i < zs.length - 1; i++) for (let j = 0; j < radial; j++) { const a = i * R + j, b = a + R; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  for (const [i, flip] of [[0, false], [zs.length - 1, true]]) {
    const s = at(zs[i]), ci = pos.length / 3; pos.push(0, s.cy, zs[i]);
    for (let j = 0; j < radial; j++) { const a = i * R + j; if (flip) idx.push(ci, a + 1, a); else idx.push(ci, a, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = []; for (let k = 0; k < pos.length / 3; k++) uv.push(pos[k * 3] * 3 + pos[k * 3 + 2] * 3, pos[k * 3 + 1] * 3);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return { geo: g, ring };
}

/** A cloth draped over a lofted body between z0..z1 and angles −A..A (from the top), with a fringe. */
function drape(ring, z0, z1, A, out = 0.03, nz = 10, na = 16) {
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= nz; i++) for (let j = 0; j <= na; j++) {
    const z = z0 + (z1 - z0) * i / nz, a = -A + 2 * A * j / na;
    const p = ring(z, a, out);
    // the loose hem hangs straight down instead of hugging the belly
    const hang = Math.max(0, Math.abs(a) - 1.45) * 0.12;
    p.x += Math.sign(a) * hang * 0.4; p.y -= hang;
    pos.push(p.x, p.y, p.z); uv.push(i / nz, j / na);
  }
  const R = na + 1;
  for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) { const a = i * R + j, b = a + R; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const edge = (a) => { const pts = []; for (let i = 0; i <= nz; i++) { const k = i * R + (a < 0 ? 0 : na); pts.push(new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2])); } return pts; };
  return { geo: g, edges: [edge(-1), edge(1)] };
}
/** Bright tassels hanging along a hem (one geometry per colour). */
function fringe(parent, edges, mats, every = 1) {
  const cone = new THREE.ConeGeometry(0.022, 0.09, 5).translate(0, -0.045, 0).rotateX(Math.PI);
  let n = 0;
  for (const e of edges) for (let i = 0; i < e.length; i += every) {
    const m = new THREE.Mesh(cone, mats[n++ % mats.length]);
    m.position.copy(e[i]); m.position.y -= 0.01; m.castShadow = false; parent.add(m);
  }
}

/** A camel resting on the ground (kush): legs folded under, chewing, looking slowly about. */
export function makeCamelRealistic(T, { color = 0xb8915f, blanket = true, seed = 0 } = {}) {
  if (MODELS.camel) return camelFromModel(T, { color, blanket, seed });
  const g = new THREE.Group();
  const M = hide(T, color, 'camel' + color);
  const dark = paint(0x1a120c, 'animalEye', 0.5);
  const pad = hide(T, 0x6a5240, 'camelPad');
  // one body from chest to rump, the hump rising out of the back, belly and chest pad on the ground
  const body = loft([
    [-1.0, 0.54, 0.03, 0.04, 0.05],
    [-0.94, 0.52, 0.11, 0.16, 0.26],
    [-0.82, 0.5, 0.19, 0.24, 0.38],
    [-0.66, 0.5, 0.28, 0.3, 0.42],
    [-0.45, 0.5, 0.36, 0.36, 0.44],
    [-0.2, 0.52, 0.42, 0.5, 0.46, 0.3],
    [0.08, 0.52, 0.43, 0.92, 0.46, 0.15],
    [0.34, 0.52, 0.42, 0.5, 0.46, 0.28],
    [0.62, 0.52, 0.45, 0.34, 0.46, 0.34],
    [0.86, 0.5, 0.38, 0.28, 0.42, 0.26],
    [1.0, 0.48, 0.16, 0.16, 0.2],
    [1.06, 0.48, 0.04, 0.04, 0.05],
  ], 22, 4);
  add(g, body.geo, M);
  // folded legs: forelegs tucked under the chest (knees forward), hind thighs bulging along the sides
  for (const s of [-1, 1]) {
    add(g, sweep([[0.26 * s, 0.3, -0.55], [0.28 * s, 0.1, -0.86], [0.24 * s, 0.07, -0.55], [0.2 * s, 0.07, -0.2]], [0.1, 0.075, 0.06, 0.055], { radial: 8 }), M);
    add(g, ell(0.07, 0.03, 0.1, 10), pad, [0.2 * s, 0.03, -0.16]);
    add(g, sweep([[0.42 * s, 0.1, 0.92], [0.44 * s, 0.07, 0.6], [0.4 * s, 0.07, 0.3]], [0.07, 0.06, 0.055], { radial: 8 }), M);
    add(g, ell(0.07, 0.03, 0.1, 10), pad, [0.4 * s, 0.03, 0.28]);
  }
  // tail
  add(g, sweep([[0, 0.7, 0.98], [0, 0.45, 1.06], [0, 0.25, 1.04]], [0.035, 0.025, 0.02], { radial: 6 }), M);
  // the long U-curved neck (thick where it leaves the chest) and the head (animated)
  const neck = group(g, [0, 0.66, -0.7]);
  add(neck, sweep([[0, 0, 0.06], [0, -0.1, -0.36], [0, 0.12, -0.7], [0, 0.56, -0.82]], [0.26, 0.15, 0.115, 0.1], { radial: 12, squash: 0.8 }), M);
  const head = group(neck, [0, 0.58, -0.84]);
  add(head, sweep([[0, 0.05, 0.07], [0, 0.02, -0.1], [0, -0.04, -0.3], [0, -0.07, -0.36]], [0.1, 0.09, 0.07, 0.05], { radial: 12, squash: 0.85 }), M);
  const jaw = group(head, [0, -0.06, -0.08]);
  add(jaw, sweep([[0, 0, 0], [0, -0.02, -0.22]], [0.05, 0.038], { radial: 8 }), M);
  for (const s of [-1, 1]) {
    add(head, ell(0.02, 0.016, 0.02, 8), dark, [0.075 * s, 0.06, -0.04]);                  // eyes
    add(head, ell(0.04, 0.012, 0.03, 8), M, [0.072 * s, 0.085, -0.03]);                   // heavy brow
    add(head, ell(0.025, 0.045, 0.012, 8), M, [0.075 * s, 0.13, 0.07], [0.3, 0, 0.5 * s]); // small ears
    add(head, ell(0.014, 0.006, 0.016, 6), dark, [0.03 * s, -0.04, -0.35]);               // nostril slits
  }
  if (blanket) {
    const colors = [[0x9a2a22, 0xe0a428], [0x2a5a7a, 0xd8572a], [0x7a2a5a, 0xe8c040]][seed % 3];
    // a woven blanket over the hump with a tasselled hem and a bright halter with pom-poms
    const cloth = matFromSet(T.clothStriped, { normalScale: 0.8, span: 0.4, side: THREE.DoubleSide, color: colors[0] });
    const d = drape(body.ring, -0.16, 0.36, 1.8, 0.03);
    add(g, d.geo, cloth);
    fringe(g, d.edges, [paint(colors[1], 'tassel' + colors[1], 0.9), paint(0xe8e0d0, 'tasselW', 0.9)]);
    for (const [y, z] of [[-0.11, -0.2], [0.08, -0.2], [-0.08, -0.02]]) add(head, ell(0.025, 0.025, 0.025, 8), paint(colors[0], 'pom' + colors[0]), [0, y, z]);
  }
  mergeChildren(g);
  // chewing the cud, head drifting slowly
  const ph = seed * 1.7;
  g.userData.update = (dt, t) => {
    jaw.rotation.x = 0.06 + Math.max(0, Math.sin(t * 5.5 + ph)) * 0.12;
    jaw.rotation.y = Math.sin(t * 5.5 + ph) * 0.05;
    neck.rotation.y = Math.sin(t * 0.21 + ph) * 0.25;
    neck.rotation.x = Math.sin(t * 0.33 + ph) * 0.05;
    head.rotation.set(Math.sin(t * 0.4 + ph) * 0.08, Math.sin(t * 0.27 + ph * 2) * 0.2, 0);
  };
  return g;
}

/**
 * A zebu ox (humped, long-horned, with a dewlap): the cart's. userData.update(dt, t, speed) walks its legs
 * at the cart's speed (m/s) and flicks its tail and ears when standing. Dressed the Rajasthani way:
 * painted horns with brass tips, a bead collar with a bell, a tasselled brow band.
 */
export function makeZebu(T, { color = 0xd9ccb4 } = {}) {
  if (MODELS.bull) return zebuFromModel(T, { color });
  const g = new THREE.Group();
  const M = hide(T, color, 'ox' + color);
  const grey = hide(T, 0x7a7268, 'oxGrey');
  const hornM = paint(0x9a2a20, 'hornPaint', 0.55);
  const brass = matFromSet(T.brass, { metalness: 1, normalScale: 0.3 });
  const hoof = paint(0x1e1a16, 'hoof', 0.7);
  const beads = paint(0x2a5a8a, 'beads', 0.5), red = paint(0xb0302a, 'oxRed', 0.85), yel = paint(0xe0a428, 'tassel' + 0xe0a428, 0.9);
  // one body from rump to chest, the hump rising over the shoulders, deep chest
  const body = loft([
    [1.04, 1.05, 0.05, 0.05, 0.05],
    [0.98, 1.05, 0.16, 0.16, 0.16],
    [0.82, 1.06, 0.27, 0.27, 0.3, 0.22],
    [0.4, 1.06, 0.33, 0.3, 0.36],
    [0.0, 1.07, 0.35, 0.3, 0.38],
    [-0.28, 1.08, 0.34, 0.36, 0.38],
    [-0.45, 1.09, 0.32, 0.46, 0.37, 0.13],
    [-0.6, 1.1, 0.28, 0.36, 0.34, 0.15],
    [-0.74, 1.14, 0.19, 0.2, 0.22],
    [-0.84, 1.17, 0.08, 0.08, 0.08],
  ], 20, 4);
  add(g, body.geo, M);
  add(g, sweep([[0, 1.2, -0.66], [0, 1.18, -0.92], [0, 1.2, -1.08]], [0.22, 0.17, 0.14], { radial: 12, squash: 0.8 }), M);
  add(g, sweep([[0, 0.95, -0.55], [0, 0.8, -0.8], [0, 0.95, -1.02]], [0.06, 0.12, 0.05], { radial: 10, squash: 0.35 }), M); // dewlap
  // bead collar and bell round the neck
  add(g, new THREE.TorusGeometry(0.19, 0.022, 6, 18), beads, [0, 1.16, -0.86], [0.35, 0, 0]).scale.set(0.85, 1, 1);
  add(g, new THREE.CylinderGeometry(0.03, 0.05, 0.08, 10), brass, [0, 0.93, -0.92]);
  // head on the neck (animated): long face, dark muzzle, painted horns sweeping up and back, drooping ears
  const head = group(g, [0, 1.22, -1.08]);
  add(head, sweep([[0, 0.06, 0.03], [0, -0.1, -0.13], [0, -0.27, -0.22]], [0.13, 0.115, 0.095], { radial: 12, squash: 0.82 }), M);
  add(head, ell(0.08, 0.07, 0.08, 12), grey, [0, -0.29, -0.235]);
  for (const s of [-1, 1]) {
    add(head, sweep([[0.07 * s, 0.08, 0.02], [0.13 * s, 0.2, 0.04], [0.15 * s, 0.33, 0.1], [0.12 * s, 0.42, 0.18]], [0.036, 0.028, 0.018, 0.008], { radial: 7 }), hornM);
    add(head, new THREE.ConeGeometry(0.012, 0.06, 6), brass, [0.12 * s, 0.44, 0.19], [0.6, 0, 0.2 * s]);
    const ear = group(head, [0.12 * s, 0.0, 0.0]);
    add(ear, ell(0.035, 0.11, 0.05, 8), M, [0.05 * s, -0.06, 0], [0, 0, 0.9 * s]);
    ear.userData.s = s;
    (g.userData.ears ??= []).push(ear);
    add(head, ell(0.02, 0.018, 0.02, 8), hoof, [0.085 * s, -0.06, -0.12]);
  }
  // a red brow band with yellow tassels hanging over the forehead
  add(head, new THREE.BoxGeometry(0.2, 0.035, 0.02), red, [0, 0.05, -0.06], [0.5, 0, 0]);
  for (let k = -2; k <= 2; k++) add(head, new THREE.ConeGeometry(0.014, 0.07, 5).rotateX(Math.PI), yel, [k * 0.035, 0.0, -0.09]);
  // legs: upper part from the body, lower part from the knee/hock (animated); the joints overlap smoothly
  const legs = [];
  for (const [x, z, front] of [[-0.19, -0.48, true], [0.19, -0.48, true], [-0.2, 0.62, false], [0.2, 0.62, false]]) {
    const hip = group(g, [x, 0.95, z]);
    add(hip, sweep([[0, 0.12, 0], [0, -0.2, front ? -0.02 : 0.06], [0, -0.47, 0]], [front ? 0.12 : 0.15, 0.08, 0.058], { radial: 10 }), M);
    const knee = group(hip, [0, -0.45, 0]);
    add(knee, sweep([[0, 0.03, 0], [0, -0.22, 0], [0, -0.42, 0]], [0.06, 0.046, 0.05], { radial: 10 }), M);
    add(knee, new THREE.CylinderGeometry(0.045, 0.055, 0.09, 8), hoof, [0, -0.47, -0.01]);
    legs.push({ hip, knee, front, ph: (front ? 0 : Math.PI) + (x < 0 ? 0 : Math.PI / 2) });
  }
  // tail with a dark tuft
  const tail = group(g, [0, 1.12, 0.94]);
  add(tail, sweep([[0, 0, 0], [0, -0.3, 0.06], [0, -0.7, 0.04]], [0.03, 0.02, 0.015], { radial: 6 }), M);
  add(tail, ell(0.04, 0.1, 0.04, 8), hoof, [0, -0.76, 0.04]);
  mergeChildren(g);
  let phase = 0;
  g.userData.update = (dt, t, speed = 0) => {
    phase += speed * dt / 0.9 * Math.PI;
    const w = Math.min(1, speed / 0.8);
    for (const L of legs) {
      const p = phase + L.ph;
      L.hip.rotation.x = Math.sin(p) * 0.32 * w;
      L.knee.rotation.x = (L.front ? -1 : 1) * Math.max(0, Math.sin(p + (L.front ? -1.2 : 1.2))) * 0.6 * w;
    }
    head.position.y = 1.22 + Math.sin(phase * 2) * 0.02 * w;
    head.rotation.set(0.05 + Math.sin(t * 0.5) * 0.04 * (1 - w) + Math.sin(phase * 2) * 0.04 * w, Math.sin(t * 0.23) * 0.15 * (1 - w), 0);
    tail.rotation.set(Math.sin(t * 0.9) * 0.05, 0, Math.sin(t * 1.3) * 0.25 + Math.max(0, Math.sin(t * 0.37) - 0.92) * 6);
    for (const e of g.userData.ears) e.rotation.x = Math.max(0, Math.sin(t * 0.6 + e.userData.s) - 0.9) * 4;
  };
  return g;
}

// ------------------------------------------------------------------ third-party models
// assets/models/ (credits in assets/models/CREDITS.md): a low-poly dromedary and an animated bull, dressed
// in the same painted hide and Rajasthani tack as above so they sit with the rest of the camp. If the
// files fail to load, the code-built animals above are used instead.
const MODELS = {};
/** Fetch the animal models once, before any scene is built (game.build). */
export async function preloadAnimals() {
  const load = async (k, url) => { try { MODELS[k] = await loadModel(url); } catch (e) { console.warn(`animals: ${url} not loaded, using the built-in ${k}`, e); } };
  await Promise.all([load('camel', 'assets/models/camel.glb'), load('bull', 'assets/models/bull.glb')]);
  for (const src of Object.values(MODELS)) smoothModel(src);
  if (MODELS.camel) prepareCamel(MODELS.camel);
}

/**
 * The downloaded animals are faceted (a normal a face, vertices split at every edge). Give every vertex the
 * area-weighted normal of all the faces meeting at its position, so they shade as rounded bodies; positions,
 * UVs and skin weights stay as they are.
 */
function smoothModel(src) {
  const { scene } = instance(src);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const done = new Set();
  // a model may split one surface into several meshes (one a material): their normals are summed together
  const sum = new Map(), geos = [];
  const key = (p, i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  scene.traverse((o) => {
    if (!o.isMesh || done.has(o.geometry)) return;
    const g = o.geometry, p = g.attributes.position, idx = g.index;
    done.add(g); geos.push(g);
    const count = idx ? idx.count : p.count;
    for (let t = 0; t < count; t += 3) {
      const i = idx ? [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] : [t, t + 1, t + 2];
      a.fromBufferAttribute(p, i[0]); b.fromBufferAttribute(p, i[1]); c.fromBufferAttribute(p, i[2]);
      n.subVectors(c, b).cross(a.sub(b));
      for (const v of i) { const k = key(p, v); if (!sum.has(k)) sum.set(k, new THREE.Vector3()); sum.get(k).add(n); }
    }
  });
  for (const g of geos) {
    const p = g.attributes.position, out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { n.copy(sum.get(key(p, i)) ?? a.set(0, 1, 0)).normalize(); n.toArray(out, i * 3); }
    g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  }
}

const _v = new THREE.Vector3(), _d = new THREE.Vector3();
/** Measure the camel once: its scale, which way it faces, the hump and the nose (model space, metres). */
function prepareCamel(src) {
  const { scene } = instance(src);
  const mesh = []; scene.traverse((o) => o.isMesh && mesh.push(o));
  const geo = mesh[0].geometry; geo.computeBoundingBox();
  const bb = geo.boundingBox, k = 2.05 / (bb.max.y - bb.min.y); // about 2 m to the top of the hump
  // the head end is the one whose outer fifth reaches higher (the neck stands up; the tail hangs)
  const p = geo.attributes.position, zl = bb.max.z - bb.min.z; let hiPos = -Infinity, hiNeg = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i);
    if (z > bb.max.z - zl * 0.2) hiPos = Math.max(hiPos, y);
    if (z < bb.min.z + zl * 0.2) hiNeg = Math.max(hiNeg, y);
  }
  const flip = hiPos > hiNeg; // the model's head end goes to −z (our animals face −z)
  const root = new THREE.Group(); root.add(scene);
  scene.scale.setScalar(k); scene.rotation.y = flip ? Math.PI : 0; scene.position.y = -bb.min.y * k;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  scene.position.z -= (box.min.z + box.max.z) / 2; root.updateMatrixWorld(true);
  // the hump: highest point in the middle third; the head: highest point at the front
  let hump = new THREE.Vector3(0, -1, 0), head = new THREE.Vector3(0, -1, 0), nose = new THREE.Vector3(0, 0, 1);
  const w = new THREE.Vector3(), M = mesh[0].matrixWorld, L = box.max.z - box.min.z;
  for (let i = 0; i < p.count; i++) {
    w.fromBufferAttribute(p, i).applyMatrix4(M);
    if (Math.abs(w.z) < L * 0.17 && w.y > hump.y) hump.copy(w);
    if (w.z < -L * 0.25 && w.y > head.y) head.copy(w);
    if (w.z < nose.z && w.y > 1.0) nose.copy(w);
  }
  src.fit = { k, flip, y: scene.position.y, z: scene.position.z, hump, head, nose };
  // a blanket fitted to the hump by casting rays at the body from all round
  const ray = new THREE.Raycaster(), axisY = hump.y - 0.62;
  const ring = (z, a, out) => {
    _d.set(Math.sin(a), Math.cos(a), 0);
    ray.set(_v.set(0, axisY, z).addScaledVector(_d, 2.5), _d.clone().negate());
    const hit = ray.intersectObject(mesh[0], false)[0];
    const r = hit ? hit.distance : 2.5 - 0.35;
    return new THREE.Vector3(0, axisY, z).addScaledVector(_d, 2.5 - r + out);
  };
  mesh[0].material.side = THREE.DoubleSide;
  src.blanket = drape(ring, hump.z - 0.32, hump.z + 0.38, 1.75, 0.035, 10, 18);
}

// The camel model has no skeleton, so its idle is done in the vertex shader, in the camel's own space
// (metres, facing −z; the numbers fit assets/models/camel.glb as prepareCamel sizes it): the neck bends
// from the withers so the head looks about and dips, the lower lip chews cud side to side, and the
// barrel swells with each breath. The shadow casters get the same bend.
const CAMEL_DEFORM = /* glsl */`
uniform float uYaw; uniform float uPitch; uniform float uChew; uniform float uBreath;
const vec3 NECK = vec3(0.0, 1.42, -0.22);
mat3 camelRot(float w){
  float cy = cos(uYaw * w), sy = sin(uYaw * w), cp = cos(uPitch * w), sp = sin(uPitch * w);
  return mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
}
void camelDeform(inout vec3 p, inout vec3 n){
  // breathing: the barrel (between the legs' tops and the back) widens and the back lifts a little
  float barrel = smoothstep(-0.3, 0.0, p.z) * (1.0 - smoothstep(1.0, 1.3, p.z)) * smoothstep(0.95, 1.15, p.y);
  p.x *= 1.0 + uBreath * 0.03 * barrel;
  p.y += uBreath * 0.008 * barrel * smoothstep(1.3, 1.8, p.y);
  // chewing: the lower lip slides sideways and drops a touch
  float jaw = smoothstep(1.08, 1.22, -p.z) * (1.0 - smoothstep(1.81, 1.87, p.y));
  p.x += uChew * 0.02 * jaw;
  p.y -= abs(uChew) * 0.008 * jaw;
  // the neck bends from the withers, more towards the head
  float w = smoothstep(0.2, 0.88, -p.z) * step(1.0, p.y);
  mat3 R = camelRot(w);
  p = NECK + R * (p - NECK);
  n = R * n;
}`;
function camelBend(m, U) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CAMEL_DEFORM);
    if (sh.vertexShader.includes('#include <beginnormal_vertex>'))
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec3 cp = position; camelDeform(cp, objectNormal); }');
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 cn = vec3(0.0, 1.0, 0.0); camelDeform(transformed, cn); }');
  };
  m.customProgramCacheKey = () => 'sangarh|camel-bend';
  m.userData.movesVertices = true; // bent in the shader: no depth pre-pass (prepass.js)
  return m;
}

function camelFromModel(T, { color, blanket, seed }) {
  const src = MODELS.camel, f = src.fit;
  const g = new THREE.Group();
  const rig = group(g); // the whole camel, for its slow weight shift
  const { scene } = instance(src);
  scene.scale.setScalar(f.k); scene.rotation.y = f.flip ? Math.PI : 0; scene.position.set(0, f.y, f.z);
  scene.updateMatrixWorld(true);
  // its painted texture under our matte hide shading, tinted per camel; each camel has its own
  // material so it can move its own head
  const U = { uYaw: { value: 0 }, uPitch: { value: 0 }, uChew: { value: 0 }, uBreath: { value: 0 } };
  const m = stylise(new THREE.MeshStandardMaterial({ map: src.textures[0] ?? null, color: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45), roughness: 0.95 }));
  camelBend(m, U);
  const depth = camelBend(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), U);
  const dist = camelBend(new THREE.MeshDistanceMaterial(), U);
  // bake the model's meshes into the camel's own space, where the bend is measured
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mesh = new THREE.Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld), m);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.keep = true;
    mesh.customDepthMaterial = depth; mesh.customDistanceMaterial = dist;
    rig.add(mesh);
  });
  // the halter's pom-poms ride on the head
  const head = group(rig);
  if (blanket) {
    const colors = [[0x9a2a22, 0xe0a428], [0x2a5a7a, 0xd8572a], [0x7a2a5a, 0xe8c040]][seed % 3];
    const cloth = matFromSet(T.clothStriped, { normalScale: 0.8, span: 0.4, side: THREE.DoubleSide, color: colors[0] });
    add(rig, src.blanket.geo, cloth);
    fringe(rig, src.blanket.edges, [paint(colors[1], 'tassel' + colors[1], 0.9), paint(0xe8e0d0, 'tasselW', 0.9)]);
    // pom-poms on the halter: on the nose band and up the cheek
    const pom = paint(colors[0], 'pom' + colors[0]), n = f.nose, h = f.head;
    for (let i = 0; i < 4; i++) { const t = i / 3; add(head, ell(0.03, 0.03, 0.03, 8), pom, [0.07 * (i % 2 ? 1 : -1), n.y + (h.y - n.y) * t * 0.7 + 0.02, n.z + (h.z - n.z) * t * 0.7 + 0.06]); }
  }
  mergeChildren(g);

  // idle: looks about now and then (sometimes nosing at the ground), chews cud in bouts, breathes,
  // shakes off a fly, and shifts its weight. Each camel has its own rhythm.
  const rnd = mulberry32(1000 + seed * 77);
  const NECK = new THREE.Vector3(0, 1.42, -0.22), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion();
  const st = { yaw: 0, pitch: 0, vy: 0, vp: 0, ty: 0, tp: 0, look: 1 + rnd() * 2, chewing: true, chewT: 4 + rnd() * 6, chewAmp: 0, chewPh: 0, shake: 0, shakeT: 8 + rnd() * 15 };
  const spring = (x, v, target, k, dt) => { const a = k * k * (target - x) - 2 * k * v; v += a * dt; return [x + v * dt, v]; };
  const ph = seed * 1.7;
  g.userData.pose = U; // the head, lip and breath uniforms (for tests and scripted moments)
  g.userData.update = (dt, t) => {
    dt = Math.min(dt, 0.1);
    // pick somewhere new to look
    if ((st.look -= dt) <= 0) {
      const r = rnd();
      if (r < 0.2) { st.ty = (rnd() - 0.5) * 0.5; st.tp = -0.5 - rnd() * 0.15; st.look = 3 + rnd() * 3; } // nose down at the ground
      else if (r < 0.35) { st.ty = 0; st.tp = 0.05; st.look = 4 + rnd() * 4; } // straight ahead, head up
      else { st.ty = (rnd() - 0.5) * 1.1; st.tp = -0.2 + rnd() * 0.3; st.look = 2.5 + rnd() * 5; }
    }
    [st.yaw, st.vy] = spring(st.yaw, st.vy, st.ty, 1.6, dt);
    [st.pitch, st.vp] = spring(st.pitch, st.vp, st.tp, 1.4, dt);
    // chew in bouts (not while nosing the ground)
    if ((st.chewT -= dt) <= 0) { st.chewing = !st.chewing; st.chewT = st.chewing ? 6 + rnd() * 8 : 2 + rnd() * 4; }
    const chewOn = st.chewing && st.tp > -0.4;
    st.chewAmp += ((chewOn ? 1 : 0) - st.chewAmp) * Math.min(1, dt * 3);
    st.chewPh += dt * 5.2;
    const chew = Math.sin(st.chewPh) * st.chewAmp;
    // now and then a quick shake of the head
    if ((st.shakeT -= dt) <= 0) { st.shake = 1; st.shakeT = 10 + rnd() * 20; }
    st.shake = Math.max(0, st.shake - dt * 1.4);
    const shake = Math.sin(st.shake * 40) * 0.09 * st.shake;
    const breath = Math.sin(t * 1.35 + ph);
    U.uYaw.value = st.yaw + shake;
    U.uPitch.value = st.pitch + Math.sin(st.chewPh * 2) * 0.008 * st.chewAmp + breath * 0.01;
    U.uChew.value = chew;
    U.uBreath.value = breath;
    // the pom-poms follow the head (fully bent there)
    _e.set(U.uPitch.value, U.uYaw.value, 0); _q.setFromEuler(_e);
    head.quaternion.copy(_q);
    head.position.copy(NECK).sub(_v.copy(NECK).applyQuaternion(_q));
    // a slow shift of weight from side to side
    rig.rotation.z = Math.sin(t * 0.5 + ph) * 0.006;
  };
  return g;
}

function zebuFromModel(T, { color }) {
  const src = MODELS.bull, g = new THREE.Group();
  const { scene, animations, nodes } = instance(src);
  const K = 0.335; // model units → metres
  scene.scale.setScalar(K); scene.rotation.y = Math.PI; // the model faces +z
  scene.position.z = 0.2;
  g.add(scene);
  // dress it as a white zebu: our painted hide instead of the black bull's colours
  const mats = {
    Main: hide(T, color, 'ox' + color), Main_Light: hide(T, new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.3).getHex(), 'oxLight' + color),
    Muzzle: hide(T, 0x4a443e, 'oxMuzzle'), Hooves: paint(0x1e1a16, 'hoof', 0.7), Horns: paint(0x9a2a20, 'hornPaint', 0.55),
  };
  const plain = (m) => (!m.map && !m.normalMap && !m.transparent ? flat(m.color, m.roughness, { metalness: m.metalness, side: m.side }) : m); // its eyes: palette colours
  scene.traverse((o) => { if (o.isMesh) { o.material = mats[o.material.name] ?? plain(o.material); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  scene.updateMatrixWorld(true);
  const bone = (n) => nodes.find((b) => b.name === n);
  let body = null; scene.traverse((o) => { if (o.isSkinnedMesh) body ??= o; });
  // add pieces in the ox's own space at rest, then hand each to the bone that should carry it
  const put = (boneName, geo, mat, p, r) => { const m = add(g, geo, mat, p, r); g.updateMatrixWorld(true); bone(boneName).attach(m); return m; };
  // the same for a piece in the hide: skinned to the one bone, so it draws with the body's program
  const skin = (boneName, geo, mat, p, r) => {
    const m = add(g, geo, mat, p, r), b = bone(boneName), { skeleton } = body, i = skeleton.bones.indexOf(b);
    g.updateMatrixWorld(true);
    const at = geo.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(b.matrixWorld, skeleton.boneInverses[i]).invert().multiply(m.matrixWorld));
    const n = at.attributes.position.count;
    at.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4).fill(i), 4));
    at.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, k) => (k % 4 ? 0 : 1)), 4));
    const s = new THREE.SkinnedMesh(at, mat);
    s.castShadow = m.castShadow; s.receiveShadow = m.receiveShadow; s.frustumCulled = false;
    m.removeFromParent(); g.add(s); s.bind(skeleton, new THREE.Matrix4());
    return s;
  };
  const at = (n) => g.worldToLocal(bone(n).getWorldPosition(new THREE.Vector3()));
  const sh = at('Neck1'), nk = at('Neck2'), hd = at('Head');
  const brass = matFromSet(T.brass, { metalness: 1, normalScale: 0.3 });
  const beads = paint(0x2a5a8a, 'beads', 0.5), red = paint(0xb0302a, 'oxRed', 0.85), yel = paint(0xe0a428, 'tassel' + 0xe0a428, 0.9);
  // the zebu's hump over the shoulders, and a dewlap under the neck
  skin('Torso3', ell(0.14, 0.24, 0.26, 12), mats.Main, [0, sh.y + 0.36, sh.z + 0.05], [0.25, 0, 0]);
  skin('Neck1', sweep([[0, sh.y - 0.12, sh.z - 0.1], [0, sh.y - 0.3, nk.z - 0.05], [0, nk.y - 0.25, nk.z - 0.2]], [0.04, 0.09, 0.04], { radial: 10, squash: 0.35 }), mats.Main);
  // bead collar with a brass bell; red brow band with yellow tassels
  put('Neck2', new THREE.TorusGeometry(0.18, 0.02, 6, 18).scale(0.8, 1, 1), beads, [0, nk.y, nk.z], [0.5, 0, 0]);
  put('Neck2', new THREE.CylinderGeometry(0.025, 0.045, 0.07, 10), brass, [0, nk.y - 0.2, nk.z - 0.1]);
  const hb = new THREE.Box3(); scene.traverse((o) => { if (o.isSkinnedMesh && o.material === mats.Horns) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) hb.expandByPoint(o.getVertexPosition(i, _v).applyMatrix4(o.matrixWorld)); } });
  const hornTop = g.worldToLocal(hb.max.clone()), hornLow = g.worldToLocal(hb.min.clone());
  const bandY = Math.min(hornTop.y, hornLow.y) - 0.02, bandZ = Math.min(hornTop.z, hornLow.z) - 0.03;
  put('Head', new THREE.BoxGeometry(0.18, 0.035, 0.02), red, [0, bandY, bandZ], [0.3, 0, 0]);
  for (let k = -2; k <= 2; k++) put('Head', new THREE.ConeGeometry(0.013, 0.065, 5).rotateX(Math.PI), yel, [k * 0.032, bandY - 0.05, bandZ - 0.01]);
  // its own walk and idle, the walk sped up to the cart's pace
  const mixer = new THREE.AnimationMixer(scene);
  const clip = (n) => animations.find((a) => a.name === n);
  const walk = mixer.clipAction(clip('Walk')), idle = mixer.clipAction(clip('Idle'));
  walk.play(); idle.play(); walk.setEffectiveWeight(0); idle.setEffectiveWeight(1);
  let w = 0;
  g.userData.update = (dt, t, speed = 0) => {
    w += (Math.min(1, speed / 0.5) - w) * Math.min(1, dt * 4);
    walk.setEffectiveWeight(w); idle.setEffectiveWeight(1 - w);
    walk.timeScale = Math.max(0.3, speed / 0.9);
    mixer.update(dt);
  };
  g.userData.update(0, 0, 0);
  return toPalette(g); // hooves, horns and tack: palette colours
}
