// The asset manager (AAA-ROADMAP.md Phase 2, K5): every model the game loads comes through here.
// three's GLTFLoader with KTX2 textures (Basis) and meshopt-compressed geometry, so the files the asset
// build writes (tools/, section 3.5) load as they are; each file is fetched once, counted, and disposed
// when the last user lets go of it.
//
//   const src = await loadModel(url, { textures });   // once per user: the file (a reference counted)
//   const { scene, animations, nodes } = instance(src);  // per copy: new objects, shared geometry and materials
//   releaseModel(src, { keep: [texture…] });            // done with it: the last release disposes the file
//
// src: { url, json, textures: [image index → THREE.Texture], … } (users may keep their own notes on it);
// nodes: [glTF node index → object] in that copy. ?loader=legacy reads files with the old glb.js instead,
// for comparison, until this path is proven.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fetchGLB, fetchGLTF, buildGLB } from '../glb.js';

const LEGACY = typeof location !== 'undefined' && new URLSearchParams(location.search).get('loader') === 'legacy';

// The Basis transcoder (two files the KTX2 loader fetches itself when the first .ktx2 arrives): from
// three's own folder in development, copied beside the code by the build (vite.config.js).
const BASIS_PATH = import.meta.env?.PROD ? './app/basis/' : './node_modules/three/examples/jsm/libs/basis/';

// glTF texture slots by the name three gives them on the material
const SLOTS = {
  map: (m) => m.pbrMetallicRoughness?.baseColorTexture,
  metalnessMap: (m) => m.pbrMetallicRoughness?.metallicRoughnessTexture,
  normalMap: (m) => m.normalTexture,
  aoMap: (m) => m.occlusionTexture,
  emissiveMap: (m) => m.emissiveTexture,
};

/**
 * Leaves out the textures nobody asked for, so their images are never fetched (files whose maps the game
 * replaces don't have to ship them). wanted(materialName, slot) → true to load; slot is a key of SLOTS.
 */
class TextureFilter {
  constructor(parser, wanted) {
    this.name = 'ROOFTOP_texture_filter';
    this.keep = new Set();
    for (const m of parser.json.materials ?? []) {
      for (const [slot, get] of Object.entries(SLOTS)) {
        const t = get(m);
        if (t && wanted(m.name ?? '', slot)) this.keep.add(t.index);
      }
    }
  }
  loadTexture(index) { return this.keep.has(index) ? null : Promise.resolve(null); } // null: three loads it
}

export class AssetManager {
  constructor() {
    this.entries = new Map(); // url → { promise, src, refs }
    this.ktx2 = new KTX2Loader().setTranscoderPath(BASIS_PATH);
    this.supportKnown = false;
  }

  /** The renderer tells the KTX2 loader which compressed formats this GPU takes (BC7, BC1/3, ETC, ASTC). */
  setRenderer(renderer) {
    this.ktx2.detectSupport(renderer);
    this.supportKnown = true;
  }

  /** One .ktx2 texture, transcoded in the loader's workers to a format this GPU takes (BC7 on the HD 4600).
   *  Not reference-counted: the baked texture sets (bakedtextures.js) live as long as the game. */
  loadTexture(url) {
    if (!this.supportKnown) return Promise.reject(new Error('assets.setRenderer() first: the KTX2 loader needs the GPU'));
    return this.ktx2.loadAsync(url);
  }

  /** Load a .glb or .gltf (or share the copy already loaded) and count one more user. */
  async load(url, { textures = () => true } = {}) {
    let e = this.entries.get(url);
    if (!e) {
      e = { refs: 0, src: null };
      e.promise = this.#read(url, textures).then((src) => (e.src = src));
      e.promise.catch(() => this.entries.delete(url)); // a failed load can be tried again
      this.entries.set(url, e);
    }
    e.refs++;
    try { return await e.promise; } catch (err) { e.refs--; throw err; }
  }

  async #read(url, textures) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    if (this.supportKnown) loader.setKTX2Loader(this.ktx2);
    // first in line: three asks its own texture plugins (KTX2, WebP, AVIF) in order, and the first answer wins
    loader.pluginCallbacks.unshift((parser) => new TextureFilter(parser, textures));
    const gltf = await loader.loadAsync(url);
    const { parser } = gltf;
    const json = parser.json;
    const nodes = await parser.getDependencies('node');
    // the textures by image index (the files' own numbering), as glb.js gave them
    const images = [];
    await Promise.all((json.textures ?? []).map(async (t, i) => {
      const tex = await parser.getDependency('texture', i).catch(() => null);
      if (tex && t.source != null && !images[t.source]) images[t.source] = tex;
    }));
    return { url, json, gltf, nodes, textures: images, legacy: false };
  }

  /** A fresh copy: its own objects, bones and skeletons; geometry, materials and textures shared. */
  instance(src) {
    const scene = src.gltf.scene.clone(true); // shares geometry and materials
    const map = new Map();
    (function pair(a, b) { map.set(a, b); for (let i = 0; i < a.children.length; i++) pair(a.children[i], b.children[i]); })(src.gltf.scene, scene);
    // rebind every skinned mesh to the copy's own bones (Object3D.clone keeps the source skeleton)
    scene.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      const s = o.skeleton;
      o.bind(new THREE.Skeleton(s.bones.map((b) => map.get(b) ?? b), s.boneInverses), o.bindMatrix);
    });
    return { scene, animations: src.gltf.animations, nodes: src.nodes.map((n) => map.get(n) ?? null) };
  }

  /**
   * One user is done. When none are left the file is forgotten and its geometry, materials and textures
   * are disposed, except those in `keep` (a texture still shown elsewhere).
   */
  release(src, { keep = [] } = {}) {
    const e = this.entries.get(src.url);
    if (!e || e.src !== src || --e.refs > 0) return;
    this.entries.delete(src.url);
    const spare = new Set(keep), done = new Set();
    const drop = (r) => { if (r && !spare.has(r) && !done.has(r)) { done.add(r); r.dispose(); } };
    src.gltf.scene.traverse((o) => {
      drop(o.geometry);
      for (const m of [o.material].flat()) {
        if (!m) continue;
        for (const v of Object.values(m)) if (v?.isTexture) drop(v);
        drop(m);
      }
    });
    for (const t of src.textures) drop(t);
  }

  /** What is loaded now (for the debug overlay and tests). */
  stats() { return [...this.entries].map(([url, e]) => ({ url, refs: e.refs, ready: !!e.src })); }
}

export const assets = new AssetManager();

// ---------------------------------------------------------------- the calls the game uses
/** Load a model for one user (glb.js under ?loader=legacy). */
export function loadModel(url, opts = {}) {
  if (!LEGACY) return assets.load(url, opts);
  const textures = opts.textures ? (name) => opts.textures(name, 'map') : undefined;
  return (/\.gltf$/i.test(url) ? fetchGLTF(url, { textures }) : fetchGLB(url)).then((src) => ({ ...src, legacy: true }));
}
/** A fresh copy of a loaded model: { scene, animations, nodes }. */
export function instance(src) { return src.legacy ? buildGLB(src) : assets.instance(src); }
/** One user is done with a model. */
export function releaseModel(src, opts) { if (!src.legacy) assets.release(src, opts); }
