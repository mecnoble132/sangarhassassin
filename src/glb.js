// A small reader for binary glTF (.glb) models: meshes, one texture per material, skins and
// animations: what the third-party models in assets/models/ need (see assets/models/CREDITS.md).
// The vendored three.js has no GLTFLoader, so this covers just that subset.
//   const src = await fetchGLB(url);     // once: the file, decoded textures
//   const { scene, animations } = buildGLB(src);   // per instance: new objects, shared geometry
import * as THREE from 'three';

const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** Load a .glb: the JSON, the binary chunk, and its images decoded into textures. */
export async function fetchGLB(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${url}: not a .glb`);
  let off = 12, json = null, bin = null;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    else if (type === 0x004e4942) bin = new Uint8Array(buf, off + 8, len);
    off += 8 + len;
  }
  return withTextures({ url, json, bin, textures: [], cache: new Map() });
}

/**
 * Load a .gltf with its one external .bin and its image files (beside it).
 * textures(materialName): which materials' base colour images to load (default: all). Leave out the ones
 * the game replaces, so their image files need not be shipped (or fetched).
 */
export async function fetchGLTF(url, { textures = () => true } = {}) {
  const dir = url.slice(0, url.lastIndexOf('/') + 1);
  const json = await (await fetch(url)).json();
  const bin = new Uint8Array(await (await fetch(dir + json.buffers[0].uri)).arrayBuffer());
  return withTextures({ url, dir, json, bin, textures: [], cache: new Map() }, textures);
}

// decode only the images used as base colour (normal and roughness maps are skipped)
async function withTextures(src, wanted = () => true) {
  const { json, bin } = src;
  const used = new Set((json.materials ?? []).filter((m) => wanted(m.name ?? '')).map((m) => m.pbrMetallicRoughness?.baseColorTexture?.index).filter((i) => i != null).map((t) => json.textures[t].source));
  await Promise.all((json.images ?? []).map(async (img, i) => {
    if (!used.has(i)) return;
    let blob;
    if (img.uri) {
      const r = await fetch(src.dir + img.uri);
      if (!r.ok) return; // an image we didn't ship: the material keeps its plain colour
      blob = await r.blob();
    }
    else { const v = json.bufferViews[img.bufferView]; blob = new Blob([bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)], { type: img.mimeType }); }
    const tex = new THREE.Texture(await createImageBitmap(blob, { imageOrientation: 'none' }));
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    src.textures[i] = tex;
  }));
  return src;
}

function accessor(src, i) {
  const a = src.json.accessors[i], v = src.json.bufferViews[a.bufferView];
  const T = COMP[a.componentType], n = SIZE[a.type], count = a.count * n;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = v.byteStride ?? 0, el = T.BYTES_PER_ELEMENT * n;
  let out;
  if (!stride || stride === el) out = new T(src.bin.buffer.slice(src.bin.byteOffset + start, src.bin.byteOffset + start + count * T.BYTES_PER_ELEMENT));
  else { // interleaved: copy element by element
    out = new T(count);
    const dv = new DataView(src.bin.buffer, src.bin.byteOffset);
    const get = { 1: (o) => dv.getUint8(o), 2: (o) => dv.getUint16(o, true), 4: (o) => (T === Float32Array ? dv.getFloat32(o, true) : dv.getUint32(o, true)) }[T.BYTES_PER_ELEMENT];
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = get(start + k * stride + c * T.BYTES_PER_ELEMENT);
  }
  return { array: out, itemSize: n, normalized: !!a.normalized, comp: a.componentType };
}

function geometry(src, prim) {
  const key = prim; // primitives are objects in the JSON: cache the geometry per primitive
  if (src.cache.has(key)) return src.cache.get(key);
  const g = new THREE.BufferGeometry();
  const names = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', JOINTS_0: 'skinIndex', WEIGHTS_0: 'skinWeight' };
  for (const [k, name] of Object.entries(names)) {
    if (prim.attributes[k] == null) continue;
    const a = accessor(src, prim.attributes[k]);
    let arr = a.array;
    if (name === 'skinWeight' && a.comp !== 5126) arr = Float32Array.from(arr, (x) => x / NORM[a.comp]);
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, name !== 'skinWeight' && a.normalized));
  }
  if (prim.indices != null) g.setIndex(new THREE.BufferAttribute(accessor(src, prim.indices).array, 1));
  if (!g.attributes.normal) g.computeVertexNormals();
  src.cache.set(key, g);
  return g;
}

function material(src, i) {
  const key = 'mat' + i;
  if (src.cache.has(key)) return src.cache.get(key);
  const m = src.json.materials?.[i] ?? {}, p = m.pbrMetallicRoughness ?? {};
  const c = p.baseColorFactor ?? [1, 1, 1, 1];
  const mat = new THREE.MeshStandardMaterial({ roughness: p.roughnessFactor ?? 1, metalness: p.metallicFactor ?? 0 });
  mat.color.setRGB(c[0], c[1], c[2]); // glTF factors are linear, like three's working space
  if (p.baseColorTexture) mat.map = src.textures[src.json.textures[p.baseColorTexture.index].source];
  mat.name = m.name ?? '';
  src.cache.set(key, mat);
  return mat;
}

/**
 * Build a fresh copy of the model. Geometry, materials and textures are shared between copies, so
 * recolour by replacing materials (by name: mesh.material.name), not by editing them.
 */
export function buildGLB(src) {
  const J = src.json;
  const jointSet = new Set((J.skins ?? []).flatMap((s) => s.joints));
  const objs = J.nodes.map((n, i) => {
    const o = jointSet.has(i) ? new THREE.Bone() : new THREE.Object3D();
    o.name = THREE.PropertyBinding.sanitizeNodeName(n.name ?? `node${i}`);
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  J.nodes.forEach((n, i) => { for (const c of n.children ?? []) objs[i].add(objs[c]); });
  const scene = new THREE.Group();
  const roots = J.scenes?.[J.scene ?? 0]?.nodes ?? J.nodes.map((_, i) => i).filter((i) => !objs[i].parent);
  for (const r of roots) scene.add(objs[r]);
  // meshes (skinned ones bound once the whole tree has its world matrices)
  const skinned = [];
  J.nodes.forEach((n, i) => {
    if (n.mesh == null) return;
    for (const prim of J.meshes[n.mesh].primitives) {
      const g = geometry(src, prim), mat = material(src, prim.material);
      const m = n.skin != null && g.attributes.skinIndex ? new THREE.SkinnedMesh(g, mat) : new THREE.Mesh(g, mat);
      m.name = objs[i].name;
      objs[i].add(m);
      if (m.isSkinnedMesh) skinned.push([m, n.skin]);
    }
  });
  scene.updateMatrixWorld(true);
  for (const [m, si] of skinned) {
    const s = J.skins[si];
    const ibm = s.inverseBindMatrices != null ? accessor(src, s.inverseBindMatrices).array : null;
    const bones = s.joints.map((j) => objs[j]);
    const inv = bones.map((_, k) => (ibm ? new THREE.Matrix4().fromArray(ibm, k * 16) : new THREE.Matrix4()));
    // glTF ignores a skinned mesh's own node transform (the joints alone place it), so bind with an
    // identity bind matrix: world = joint world × inverse bind × vertex
    m.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());
  }
  // animations: one clip per glTF animation, bound to nodes by name
  const animations = (J.animations ?? []).map((a) => {
    const tracks = [];
    for (const ch of a.channels) {
      const s = a.samplers[ch.sampler], node = objs[ch.target.node];
      if (!node) continue;
      const times = accessor(src, s.input).array, vals = accessor(src, s.output);
      let v = Float32Array.from(vals.array, (x) => (vals.comp === 5126 ? x : x / NORM[vals.comp]));
      const n = vals.itemSize;
      if (s.interpolation === 'CUBICSPLINE') { // keep the values, drop the tangents
        const keep = new Float32Array(times.length * n);
        for (let k = 0; k < times.length; k++) keep.set(v.subarray((k * 3 + 1) * n, (k * 3 + 2) * n), k * n);
        v = keep;
      }
      const interp = s.interpolation === 'STEP' ? THREE.InterpolateDiscrete : THREE.InterpolateLinear;
      const T = { translation: THREE.VectorKeyframeTrack, rotation: THREE.QuaternionKeyframeTrack, scale: THREE.VectorKeyframeTrack }[ch.target.path];
      const prop = { translation: 'position', rotation: 'quaternion', scale: 'scale' }[ch.target.path];
      if (!T) continue;
      tracks.push(new T(`${node.name}.${prop}`, Array.from(times), Array.from(v), interp));
    }
    return new THREE.AnimationClip(a.name ?? 'clip', -1, tracks);
  });
  return { scene, animations, nodes: objs };
}
