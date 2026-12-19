// People drawn in a few draw calls (AAA-ROADMAP.md D3 interim, D4, A5).
//
// Rigid skin: a person is a tree of joints (Groups the animation turns) with rigid parts hung on them.
// Every part of one material becomes a piece of one SkinnedMesh, each vertex bound with weight 1 to the
// joint its part hung on; the joints themselves stay where they are and are used as the skeleton's bones,
// so the animation code doesn't change. A person goes from ~40 meshes to ~10.
//
// Costume families: the cloth parts (robe, coat, turban, veil …) share one material per person, their
// colours moved into vertex colours and their texture scale into the UVs; the same for leather and skin.
//
// Shadows: who casts is recorded per mesh; setPeopleShadows(false) (Low) turns all of it off, and the blob
// shadows (blobs.js) ground people instead.
//
// Far versions (AAA-ROADMAP.md D3, character LOD1): a part whose geometry has a far index (the baked head,
// veil and turban: setFarIndex, from bakedsculpts.js) gives its merged mesh a second, lighter index over the
// same vertices, kept after the full one in the same index buffer. Beyond the tier's charLod1 distance
// personLod draws that range instead (one draw-range change, no extra mesh or upload). ?charlod=off compares.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TINY = 0.07; // parts smaller than this (radius, m) merge apart, so far people can hide them (people.js)

// geometry → its far index (Uint16Array | Uint32Array over the same vertices). A WeakMap, not userData, so a
// clone or a reshaped copy never carries an index that doesn't fit it.
const FAR = new WeakMap();
export function setFarIndex(geometry, index) { FAR.set(geometry, index); }

/**
 * Merge a person's rigid parts.
 * families: [{ mats: [material…], base: material }] parts of any of `mats` merge into `base` (vertexColors).
 * exclude: objects whose subtree stays as it is (a spear that gets dropped).
 */
export function rigidSkin(root, { families = [], exclude = [] } = {}) {
  root.updateMatrixWorld(true);
  const fam = new Map();
  for (const f of families) for (const m of f.mats) if (m) fam.set(m, f);
  const skip = new Set(exclude.filter(Boolean));
  const parts = [];
  (function walk(o) {
    for (const c of [...o.children]) {
      if (skip.has(c)) continue;
      if (c.isMesh && !c.isSkinnedMesh && !c.isInstancedMesh && !c.userData.dynamic && c.children.length === 0 && !Array.isArray(c.material)) parts.push(c);
      else walk(c);
    }
  })(root);

  const buckets = new Map();
  for (const p of parts) {
    if (!p.geometry.boundingSphere) p.geometry.computeBoundingSphere();
    const tiny = p.geometry.boundingSphere.radius * Math.max(p.scale.x, p.scale.y, p.scale.z) < TINY;
    const f = fam.get(p.material);
    const key = (f ? 'f' + families.indexOf(f) : p.material.uuid) + (tiny ? ':t' : '');
    if (!buckets.has(key)) buckets.set(key, { list: [], f, tiny });
    buckets.get(key).list.push(p);
  }

  // one skeleton for the whole person: its bone matrices are worked out and uploaded once a frame, however
  // many merged meshes use it
  const merging = [...buckets.values()].filter((b) => b.list.length >= 2 || b.f);
  const joints = [];
  for (const b of merging) for (const p of b.list) if (!joints.includes(p.parent)) joints.push(p.parent);
  const skeleton = joints.length ? new THREE.Skeleton(joints, joints.map(() => new THREE.Matrix4())) : null;
  const made = [];
  for (const { list, f, tiny } of merging) {
    const base = f ? f.base : list[0].material;
    const geos = list.map((p) => partGeometry(p, joints.indexOf(p.parent), f ? base : null));
    const g = mergeGeometries(geos, false);
    if (!g) continue;
    const far = list.some((p) => FAR.has(p.geometry)) ? addFarRange(g, list, geos) : null;
    const sk = new THREE.SkinnedMesh(g, base);
    sk.bind(skeleton, new THREE.Matrix4());
    sk.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.5); // in the person's space
    sk.castShadow = list.some((p) => p.castShadow);
    sk.receiveShadow = true;
    sk.layers.mask = list[0].layers.mask;
    sk.userData.tiny = tiny;
    sk.userData.rigid = true;
    if (far) sk.userData.far = far;
    for (const p of list) p.parent.remove(p);
    root.add(sk);
    made.push(sk);
  }
  return made;
}

/**
 * Append the far triangles to the merged index g (made by mergeGeometries from geos, in order): each part's
 * far index where it has one, else its own triangles. Draws the full range; returns { near, far } as
 * [start, count] pairs for personLod.
 */
function addFarRange(g, list, geos) {
  const near = g.index.array;
  const parts = list.map((p, i) => (FAR.has(p.geometry) ? partIndex(p, FAR.get(p.geometry)) : geos[i].index.array));
  const total = near.length + parts.reduce((n, a) => n + a.length, 0);
  const out = g.attributes.position.count > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  out.set(near);
  let at = near.length, offset = 0;
  for (const [i, a] of parts.entries()) {
    for (let k = 0; k < a.length; k++) out[at + k] = a[k] + offset;
    at += a.length;
    offset += geos[i].attributes.position.count;
  }
  g.setIndex(new THREE.BufferAttribute(out, 1));
  g.setDrawRange(0, near.length);
  return { near: [0, near.length], far: [near.length, total - near.length] };
}

/** A part's triangles as it is merged: a copy, the winding turned over where its matrix mirrors it. */
function partIndex(p, src) {
  const index = Uint32Array.from(src);
  if (p.matrix.determinant() < 0) for (let i = 0; i < index.length; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; }
  return index;
}

const _c = new THREE.Color();

/**
 * Recolour geometry g (copied from src, drawn with `part`) so it draws the same with the family's `base`
 * material: colour part / base (times the part's own vertex colours) into a colour attribute, so
 * base.color x vc = the part, and the part's texture repeat carried into its UVs (the base keeps its own).
 * g may be src itself (a mesh deformed every frame keeps its geometry: body/guard-body.js skirts).
 */
export function familyColours(g, src, part, base) {
  const n = g.attributes.position.count;
  _c.copy(part.color);
  const b = base.color;
  const r = _c.r / Math.max(b.r, 1e-4), gg = _c.g / Math.max(b.g, 1e-4), bb = _c.b / Math.max(b.b, 1e-4);
  const col = new Float32Array(n * 3), own = part.vertexColors ? src.attributes.color : null;
  for (let i = 0; i < n; i++) {
    col[i * 3] = r * (own ? own.getX(i) : 1); col[i * 3 + 1] = gg * (own ? own.getY(i) : 1); col[i * 3 + 2] = bb * (own ? own.getZ(i) : 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pr = part.map?.repeat, br = base.map?.repeat;
  if (pr && br && (pr.x !== br.x || pr.y !== br.y)) {
    const uv = g.attributes.uv;
    for (let i = 0; i < n; i++) uv.setXY(i, uv.getX(i) * pr.x / br.x, uv.getY(i) * pr.y / br.y);
    uv.needsUpdate = true;
  }
}

/** One part as a piece of the merged mesh: in its joint's space, bound to joint j, recoloured into base. */
function partGeometry(p, j, base) {
  p.updateMatrix();
  const src = p.geometry;
  const g = new THREE.BufferGeometry();
  const n = src.attributes.position.count;
  g.setAttribute('position', src.attributes.position.clone());
  if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal.clone());
  g.setAttribute('uv', src.attributes.uv ? src.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const index = partIndex(p, src.index ? src.index.array : Uint32Array.from({ length: n }, (_, i) => i));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.applyMatrix4(p.matrix);
  if (!src.attributes.normal) g.computeVertexNormals();
  if (base) familyColours(g, src, p.material, base);
  else if (p.material.vertexColors) {
    // its own vertex colours (a head's per-person tint: body/guard-body.js) come along; white where it has none, so every
    // part of the bucket has the attribute and they merge
    g.setAttribute('color', src.attributes.color ? src.attributes.color.clone() : new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  }
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = j; sw[i * 4] = 1; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}

// ---------------------------------------------------------------- who casts a shadow
const PEOPLE = new Set();
let peopleShadows = true;
// m: beyond this a person's merged meshes draw their far range (quality.js charLod1); Infinity = never
const CHAR_LOD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('charlod') === 'off' ? 'off' : 'on';
let lod1Dist = Infinity;

/**
 * Record which of this person's meshes cast a shadow (now), and apply the current setting. Also what the
 * distance detail (personLod) hides: tiny parts (the merged tiny meshes, eyes, jewels) and the hands; and
 * which merged meshes have a far range.
 */
export function registerPerson(root, { hands = [] } = {}) {
  const tiny = [], far = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.casts = o.castShadow;
    if (o.userData.far) far.push(o);
    if (o.userData.rigid) { if (o.userData.tiny) tiny.push(o); return; }
    if (o.isSkinnedMesh || hands.includes(o)) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < TINY) tiny.push(o);
  });
  root.userData.lod = { tiny, hands, level: 0, far, isFar: false };
  PEOPLE.add(root);
  if (!peopleShadows) setCasts(root, false);
}

/**
 * Distance detail for one person: beyond 14 m the tiny parts go (unless people.js manages them: lodManaged),
 * beyond 22 m the hands (a few pixels by then; two draw calls each); beyond the tier's charLod1 the merged
 * meshes draw their far triangles.
 */
export function personLod(root, dist) {
  const L = root.userData.lod;
  if (!L) return;
  const isFar = dist > lod1Dist;
  if (isFar !== L.isFar) {
    L.isFar = isFar;
    for (const m of L.far) m.geometry.setDrawRange(...m.userData.far[isFar ? 'far' : 'near']);
  }
  const level = dist > 22 ? 2 : dist > 14 ? 1 : 0;
  if (level === L.level) return;
  L.level = level;
  if (!root.userData.lodManaged) for (const m of L.tiny) m.visible = level === 0;
  for (const m of L.hands) m.visible = level < 2;
}
export function unregisterPerson(root) { PEOPLE.delete(root); }
function setCasts(root, on) { root.traverse((o) => { if (o.isMesh && o.userData.casts !== undefined) o.castShadow = on && o.userData.casts; }); }

/** The tier's character LOD distance (quality.js charLod1, m); people switch on their next personLod. */
export function setPeopleLod(dist) { lod1Dist = CHAR_LOD === 'off' || !(dist > 0) ? Infinity : dist; }

/** Low: people cast no shadow into the (static) map; the blob shadows stand in. */
export function setPeopleShadows(on) {
  if (on === peopleShadows) return;
  peopleShadows = on;
  for (const r of PEOPLE) setCasts(r, on);
}
export const peopleRoots = () => PEOPLE;
