// Stylised heads for the story people, cut from Quaternius's Universal Base Characters (CC0, see
// assets/models/CREDITS.md). The full-body models are loaded once; the head and neck are cut out of
// the body mesh in its rest pose, then scaled and moved so the eyes sit where our own sculpted head has
// them (headmesh.js EYES), so the veils, scarves and turbans fitted to that head still fit.
//   const heads = await loadHeads();   // { male, female } each { skin, eyes, brows } geometries + materials
import * as THREE from 'three';
import { loadModel, instance, releaseModel } from './assets/manager.js';
import { EYES } from './headmesh.js';
import { shared, skinShading, allMaps } from './render/materials.js';

const FILES = { male: 'assets/models/ubc/Superhero_Male_FullBody.gltf', female: 'assets/models/ubc/Superhero_Female_FullBody.gltf' };

export async function loadHeads() {
  const out = {};
  await Promise.all(Object.entries(FILES).map(async ([k, url]) => {
    // only the skin's and the eyes' base colour images: the hair (used for the brows) gets our own material
    // in cutHead, and the normal and roughness maps aren't used (or shipped)
    try {
      const src = await loadModel(url, { textures: (name, slot) => slot === 'map' && !/Hair/i.test(name) });
      out[k] = cutHead(src);
      releaseModel(src, { keep: [out[k].skinMap, out[k].eyeMap] }); // the full bodies aren't needed after the cut
    } catch (e) { console.warn(`heads: ${url} not loaded, using the sculpted head`, e); }
  }));
  return out.male && out.female ? out : null;
}

function cutHead(src) {
  const { scene, nodes } = instance(src);
  scene.updateMatrixWorld(true);
  const meshes = []; scene.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  const byName = (re) => meshes.find((m) => re.test(m.material.name));
  const body = byName(/Superhero/i), eyes = byName(/Eyes/i), brows = byName(/Hair/i);
  const neckY = nodes.find((b) => b.name === 'neck_01').getWorldPosition(new THREE.Vector3()).y;
  // eye centres → our head's frame: scale by the eye spacing, move the midpoint onto ours
  const eb = rest(eyes).box;
  const theirHalf = (eb.max.x - eb.min.x) / 2 - (eb.max.z - eb.min.z) / 2; // centre of one eyeball from the middle
  const k = EYES[1][0] / theirHalf;
  const mid = new THREE.Vector3(0, (eb.min.y + eb.max.y) / 2, eb.max.z - (eb.max.z - eb.min.z) / 2);
  const to = new THREE.Vector3(0, EYES[1][1], EYES[1][2]);
  // the crown is tucked in a little, so it stays under scarves and turbans fitted to our own head
  const place = (v) => {
    v.sub(mid).multiplyScalar(k).add(to);
    const t = THREE.MathUtils.smoothstep(v.y, 0.04, 0.1);
    const t2 = THREE.MathUtils.smoothstep(v.y, 0.068, 0.095); // the hairline: well under the cloth's edge
    if (t > 0) { v.x *= 1 - 0.07 * t; v.z = 0.01 + (v.z - 0.01) * (1 - 0.1 * t - 0.22 * t2); v.y -= 0.008 * t; }
    // the back of the neck: the model's nape bulges out behind the head (a heroic, thick neck), which reads
    // as a lump when the head bends; pulled in towards the neck's middle below the skull
    const tn = THREE.MathUtils.smoothstep(-v.y, 0.0, 0.06) * THREE.MathUtils.smoothstep(-v.z, -0.01, 0.03);
    if (tn > 0) v.z = -0.01 + (v.z + 0.01) * (1 - 0.3 * tn);
    // the sides of the neck: narrower than the jaw (the model's is wider), else they show past the jaw
    // on both sides when the head tips down towards you; the jaw and face (in front) are left alone
    const ts = THREE.MathUtils.smoothstep(-v.y, 0.06, 0.1) * (1 - THREE.MathUtils.smoothstep(v.z, 0.03, 0.07));
    if (ts > 0) v.x *= 1 - 0.2 * ts;
    // the base of the neck: the shoulders' flare is pulled in to a column and run down into the collar
    const b = THREE.MathUtils.smoothstep(-v.y, 0.085, 0.13);
    if (b > 0) {
      const lim = 0.046, zc = -0.012, zr = 0.055;
      v.x = THREE.MathUtils.lerp(v.x, Math.sign(v.x) * Math.min(Math.abs(v.x), lim), b);
      v.z = THREE.MathUtils.lerp(v.z, zc + Math.max(-zr, Math.min(zr, v.z - zc)), b);
      v.y -= 0.6 * Math.max(0, -0.085 - v.y);
    }
    return v;
  };
  // the head and neck: vertices the head and neck bones carry (a clean cut round the neck, where the
  // collar hides it), minus the top of the forehead, which would show through the gap in a scarf's front
  const bones = body.skeleton.bones.map((b) => b.name);
  const hi = [bones.indexOf('Head'), bones.indexOf('neck_01')];
  const si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight;
  const carried = (i) => { let w = 0; for (let c = 0; c < 4; c++) if (hi.includes(si.getComponent(i, c))) w += sw.getComponent(i, c); return w; };
  const keep = (p, i) => carried(i) > 0.3 && p.y > neckY - 0.08;
  const trim = (q) => !(q.y > 0.054 && q.z > 0.02);
  return {
    skin: extract(body, keep, place, trim), eyes: extract(eyes, () => true, place), brows: brows ? extract(brows, () => true, place) : null,
    skinMap: body.material.map, eyeMap: eyes.material.map,
  };
}

// rest-pose world positions of a skinned mesh's vertices
function rest(m) {
  const p = m.geometry.attributes.position, pts = [], v = new THREE.Vector3(), box = new THREE.Box3();
  for (let i = 0; i < p.count; i++) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); pts.push(v.clone()); box.expandByPoint(v); }
  return { pts, box };
}

// a static copy of the triangles whose three corners pass `keep`, moved by `place`
function extract(m, keep, place, trim = () => true) {
  const g = m.geometry, { pts } = rest(m);
  const idx = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()];
  const nrm = g.attributes.normal, uv = g.attributes.uv;
  const map = new Map(), P = [], N = [], U = [], I = [];
  const vert = (i) => {
    if (map.has(i)) return map.get(i);
    const p = place(pts[i].clone());
    P.push(p.x, p.y, p.z);
    N.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i));
    if (uv) U.push(uv.getX(i), uv.getY(i));
    map.set(i, P.length / 3 - 1);
    return P.length / 3 - 1;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    if (!(keep(pts[a], a) && keep(pts[b], b) && keep(pts[c], c))) continue;
    if (!(trim(place(pts[a].clone())) && trim(place(pts[b].clone())) && trim(place(pts[c].clone())))) continue;
    I.push(vert(a), vert(b), vert(c));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  out.setIndex(I);
  out.computeBoundingSphere();
  return out;
}

/**
 * The head materials, shared by everyone of one sex (render/materials.js): white, with vertex colours, so each
 * person's tint (headTints) goes into their head's vertex colours (withColour) instead of materials of their own.
 */
export function headMaterials(heads, sex, own = null) {
  const H = heads[sex];
  // ?mats=old (own = this person's headTints): materials of their own in their colours, as before the registry
  const std = own
    ? (key, o, c) => new THREE.MeshStandardMaterial({ color: c, ...o })
    : (key, o) => shared(key, () => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  const skin = skinShading(std('head skin ' + (H.skinMap?.uuid ?? '-'), allMaps({ map: H.skinMap, roughness: 0.85 }), own?.skin));
  // both sides, though the eyes are closed shapes and look the same: the skirts' program (textured, vertex
  // colours, both sides, no skinning) then draws them too
  const eyes = std('head eyes ' + (H.eyeMap?.uuid ?? '-'), allMaps({ map: H.eyeMap, roughness: 0.35, side: THREE.DoubleSide }), own?.eyes);
  const brows = std('head brows', { roughness: 0.95 }, own?.hair);
  // facial hair: matte, drawn just in front of the skin it lies on
  const beard = std('head beard', { roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, own?.hair);
  return { skin, eyes, brows, beard };
}

/** One person's head colours: the painted skin tinted towards their face colour, their eyes and hair. */
export function headTints(faceColor, face = null) {
  const skin = new THREE.Color(faceColor).lerp(new THREE.Color(0xffffff), 0.55);
  if (face) skin.multiplyScalar(face.p.skin);
  const e = face ? face.p.eye : 0.75;
  return { skin, eyes: new THREE.Color(e, e * 0.96, e * 0.93), hair: new THREE.Color(face ? face.hair : 0x1a120c) };
}

// ---- one face per person -------------------------------------------------------------------------
// The two cut heads are reshaped per person from a seed (their name and place), so no two faces match:
// face length, jaw, cheeks, nose, lips, chin and brows; men also get a moustache (curled Rajput,
// drooping or thin) and some a beard. Every shape change is one smooth field applied to the skin, eyes,
// brows and hair together, so nothing comes apart. Landmarks are in our head's frame (EYES):
const EY = 0.0125, CHIN = -0.1, NOSE_Y = -0.024;
const ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;
const faces = new Map();

function rng(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

function params(sex, seed) {
  const r = rng(sex + ':' + seed), u = (a, b) => a + (b - a) * r();
  const m = sex === 'male';
  const p = {
    len: u(0.82, 0.95),                     // lower face length (the base model's is heroic)
    jaw: m ? u(0.9, 1.18) : u(0.9, 1.06),   // jaw width
    cheek: u(0.94, 1.1), full: u(-0.002, 0.006),
    nose: u(0.75, 1.35), noseW: u(0.88, 1.28), noseDrop: u(-0.003, 0.005),
    gap: u(0.95, 1.06),                     // eye spacing
    lips: u(-0.002, 0.003), chin: u(-0.006, 0.006),
    brow: u(-0.0025, 0.003), browT: u(0.75, 1.3),
    skin: u(0.9, 1.08), eye: u(0.55, 0.85),
  };
  const grey = m && r() < 0.18;
  const hair = new THREE.Color(grey ? 0x6e6a66 : 0x1a120c).lerp(new THREE.Color(0x3a2618), grey ? 0 : u(0, 0.5));
  const ms = m ? ['rajput', 'rajput', 'droop', 'thin'][Math.floor(r() * 4)] : 'none'; // Rajput men wore moustaches
  const beard = m ? (r() < 0.4 ? u(0.0018, 0.0035) : 0) : 0;
  return { p, hair, ms, beard };
}

// the shape field: v is in the cut head's own frame, p the person's numbers
function shape(v, p) {
  const { x, y, z } = v, ax = Math.abs(x);
  const front = ss(z, 0.0, 0.06);
  // widths: jaw (eye line down to the chin, gone again under the jaw) and cheeks
  const wj = ss(EY - y, 0.03, 0.1) * (1 - ss(CHIN - y, 0.02, 0.06));
  const wc = Math.exp(-(((y + 0.02) / 0.025) ** 2)) * front;
  const we = Math.exp(-(((y - EY) / 0.022) ** 2)) * front;
  let nx = x * (1 + (p.jaw - 1) * wj) * (1 + (p.cheek - 1) * wc) * (1 + (p.gap - 1) * we);
  let nz = z + p.full * wc * ss(ax, 0.02, 0.05);
  // nose: depth from its base, width, and how far the tip hangs
  const wn = Math.exp(-((x / 0.018) ** 2) - (((y - NOSE_Y) / 0.028) ** 2)) * ss(z, 0.085, 0.105);
  nz += wn * (p.nose - 1) * (z - 0.09);
  nx *= 1 + wn * (p.noseW - 1);
  let ny = y - wn * p.noseDrop;
  // lips and chin forward or back
  nz += Math.exp(-((x / 0.025) ** 2) - (((y + 0.055) / 0.012) ** 2)) * ss(z, 0.08, 0.1) * p.lips;
  nz += ss(EY - y, 0.08, 0.11) * (1 - ss(CHIN - y, 0.0, 0.03)) * ss(z, 0.03, 0.08) * p.chin;
  // face length: the eye line stays, the chin rises; below the chin the lift fades down the neck
  const lift = (1 - p.len) * (EY - CHIN);
  if (ny < EY) ny = ny >= CHIN ? EY + (ny - EY) * p.len : ny + lift * (1 - ss(CHIN - ny, 0.03, 0.08));
  v.set(nx, ny, nz);
  return v;
}

function reshaped(g, f) {
  const out = g.clone(), pos = out.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { f(v.fromBufferAttribute(pos, i), i); pos.setXYZ(i, v.x, v.y, v.z); }
  out.computeBoundingSphere();
  return out;
}

// smooth normals that ignore the texture seams (split vertices at the same place share one normal)
function smoothNormals(g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, acc = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), a = acc.get(k) ?? [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); acc.set(k, a); }
  for (let i = 0; i < p.count; i++) { const a = acc.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
}

// the skin surface's depth at (x, y), from the nearest front vertices
function surface(skin) {
  const p = skin.attributes.position, pts = [];
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0.03) pts.push([p.getX(i), p.getY(i), p.getZ(i)]);
  return (x, y) => {
    const near = pts.map((q) => [(q[0] - x) ** 2 + (q[1] - y) ** 2, q[2]]).sort((a, b) => a[0] - b[0]).slice(0, 4);
    let w = 0, z = 0; for (const [d, qz] of near) { const k = 1 / (d + 1e-6); w += k; z += qz * k; } return z / w;
  };
}

// a tube whose radius runs from r0 to r1, both sides of the face (mirrored)
function moustache(points, r0, r1, surf) {
  const P = [], I = [], R = 6, N = 16;
  for (const s of [1, -1]) {
    const c = new THREE.CatmullRomCurve3(points.map(([x, y, off]) => new THREE.Vector3(x * s, y, surf(x, y) + off)));
    const frames = c.computeFrenetFrames(N, false), base = P.length / 3;
    for (let k = 0; k <= N; k++) {
      const t = k / N, o = c.getPointAt(t), r = lerp(r0, r1, t ** 0.8) * (k === 0 ? 0.8 : 1);
      for (let j = 0; j < R; j++) {
        const a = (j / R) * Math.PI * 2;
        const d = frames.normals[k].clone().multiplyScalar(Math.cos(a) * r).addScaledVector(frames.binormals[k], Math.sin(a) * r * 0.75);
        P.push(o.x + d.x, o.y + d.y, o.z + d.z);
      }
    }
    for (let k = 0; k < N; k++) for (let j = 0; j < R; j++) {
      const a = base + k * R + j, b = base + k * R + (j + 1) % R, c2 = a + R, d = b + R;
      if (s > 0) I.push(a, c2, b, b, c2, d); else I.push(a, b, c2, b, d, c2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  return g;
}
const STYLES = {
  rajput: { pts: [[0.0, -0.039, 0.004], [0.014, -0.042, 0.005], [0.028, -0.048, 0.005], [0.04, -0.05, 0.005], [0.05, -0.043, 0.005], [0.054, -0.031, 0.005], [0.05, -0.023, 0.005]], r: [0.0045, 0.0013] },
  droop: { pts: [[0.0, -0.039, 0.004], [0.015, -0.043, 0.004], [0.026, -0.053, 0.004], [0.029, -0.068, 0.004]], r: [0.004, 0.0018] },
  thin: { pts: [[0.0, -0.04, 0.003], [0.015, -0.043, 0.003], [0.027, -0.049, 0.003]], r: [0.0026, 0.0012] },
};

// a beard: the jaw's skin lifted along its normals, thick at the chin. The jaw's triangles are first cut
// into a fine grid (the head is low-poly), so the beard's edge follows a smooth line instead of the
// mesh's big triangles. Weights come from the base head (`base`), positions from this person's (`skin`).
function beardFrom(base, skin, t) {
  const weight = (x, y, z) => {
    const top = lerp(-0.066, -0.036, ss(Math.abs(x), 0.022, 0.05));
    return ss(z, 0.0, 0.035) * ss(top - y, 0, 0.012) * (1 - ss(CHIN - y, -0.004, 0.012));
  };
  const B = base.attributes.position, p = skin.attributes.position, n = skin.attributes.normal, idx = skin.index.array;
  const P = [], I = [], seen = new Map(), N = 4;
  const v = (i) => [B.getX(i), B.getY(i), B.getZ(i), p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)];
  const point = (A, Bv, C, u, w) => { // barycentric mix of three vertex records, offset by the weight
    const r = A.map((a, k) => a * (1 - u - w) + Bv[k] * u + C[k] * w);
    const wt = weight(r[0], r[1], r[2]);
    const key = `${Math.round(r[3] * 2e4)},${Math.round(r[4] * 2e4)},${Math.round(r[5] * 2e4)}`;
    if (!seen.has(key)) {
      const l = Math.hypot(r[6], r[7], r[8]) || 1, k = t * wt * (1 + 0.5 * ss(-r[1], 0.075, 0.1)) / l;
      P.push(r[3] + r[6] * k, r[4] + r[7] * k, r[5] + r[8] * k);
      seen.set(key, [P.length / 3 - 1, wt]);
    }
    return seen.get(key);
  };
  for (let f = 0; f < idx.length; f += 3) {
    const A = v(idx[f]), Bv = v(idx[f + 1]), C = v(idx[f + 2]);
    if (weight(A[0], A[1], A[2]) + weight(Bv[0], Bv[1], Bv[2]) + weight(C[0], C[1], C[2]) === 0) continue;
    const g = [];
    for (let i = 0; i <= N; i++) { g[i] = []; for (let j = 0; j <= N - i; j++) g[i][j] = point(A, Bv, C, i / N, j / N); }
    const tri = (a, b, c) => { if (a[1] > 0.12 && b[1] > 0.12 && c[1] > 0.12) I.push(a[0], b[0], c[0]); };
    for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
      tri(g[i][j], g[i + 1][j], g[i][j + 1]);
      if (j < N - i - 1) tri(g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); out.setIndex(I);
  out.computeVertexNormals(); out.computeBoundingSphere();
  return out;
}

/** This person's own face: reshaped head geometry, hair colour and facial hair (cached per seed). */
export function faceFor(heads, sex, seed) {
  const key = sex + ':' + seed;
  if (faces.has(key)) return faces.get(key);
  const H = heads[sex], { p, hair, ms, beard } = params(sex, seed);
  const f = (v) => shape(v, p);
  const skin = reshaped(H.skin, f); smoothNormals(skin);
  const eyes = reshaped(H.eyes, f);
  // brows: raised or lowered, thicker or thinner about each brow's own middle line
  let brows = null;
  if (H.brows) {
    H.brows.computeBoundingBox();
    const mid = (H.brows.boundingBox.min.y + H.brows.boundingBox.max.y) / 2;
    brows = reshaped(H.brows, (v) => shape(v.set(v.x, mid + (v.y - mid) * p.browT + p.brow, v.z), p));
  }
  const hairG = [];
  if (beard > 0) hairG.push(beardFrom(H.skin, skin, beard));
  if (ms !== 'none') {
    const S = STYLES[ms], k = beard > 0 ? 1.15 : 1;
    const g = reshaped(moustache(S.pts, S.r[0] * k, S.r[1] * k, surface(H.skin)), f);
    g.computeVertexNormals(); hairG.push(g);
  }
  // hair: the colour (brows, moustache, beard); hairGeo: the moustache and beard meshes
  const out = { skin, eyes, brows, hairGeo: hairG, hair, p, ms, beard };
  faces.set(key, out);
  return out;
}

/**
 * Skin weights for a two-joint neck: joint 0 is the head, joint 1 the neck (whose pivot is down at the
 * collar). The jaw and face follow the head; the neck's base follows the neck joint, so when the head
 * pitches or turns the neck bends instead of swinging out of the collar. Added once per geometry.
 */
export function neckSkin(geo) {
  if (geo.attributes.skinIndex) return geo;
  const p = geo.attributes.position, n = p.count;
  const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    // from the collar (y -0.16, the neck joint) up to the head's pivot (y -0.05) at the back; at the front
    // it stops under the jaw, so the chin stays rigid
    const h = ss(p.getY(i), -0.155, lerp(-0.055, -0.1, ss(p.getZ(i), 0.02, 0.07)));
    idx[i * 4] = 0; idx[i * 4 + 1] = 1; w[i * 4] = h; w[i * 4 + 1] = 1 - h;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
  return geo;
}
