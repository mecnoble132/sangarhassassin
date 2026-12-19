// The procedural textures, read from the KTX2 files tools/bake-textures.mjs writes (assets/baked/tex/), instead
// of generating them on the main thread at every start (about 2.5 s at Low). Gives what generateTextures()
// gives (textures.js): the same layout, sampling settings, spans and mean colours, as compressed textures the
// GPU samples directly (BC7 on the HD 4600: a quarter of the memory of the RGBA8 DataTextures).
//   ?tex=live   generate at start as before, for comparison; also the fallback if a file fails
import * as THREE from 'three';
import { assets } from './assets/manager.js';
import { generateTextures } from './textures.js';

const DIR = 'assets/baked/tex/';
const LIVE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('tex') === 'live';
const WRAP = { repeat: THREE.RepeatWrapping, clamp: THREE.ClampToEdgeWrapping, mirror: THREE.MirroredRepeatWrapping };

async function loadBaked(size, aniso, onProgress) {
  const t0 = performance.now();
  const res = await fetch(`${DIR}textures-${size}.json`);
  if (!res.ok) throw new Error(`no baked textures for size ${size} (${res.status})`);
  const m = await res.json();
  let done = 0;
  const tex = await Promise.all(m.textures.map(async (e) => {
    const t = await assets.loadTexture(DIR + e.file);
    t.name = e.name;
    t.wrapS = WRAP[e.wrapS]; t.wrapT = WRAP[e.wrapT];
    t.anisotropy = e.aniso === 'tier' ? aniso : e.aniso;
    t.colorSpace = e.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (e.repeat) t.repeat.set(e.repeat[0], e.repeat[1]);
    onProgress(++done / m.textures.length, e.name);
    return t;
  }));
  // the same object generateTextures() returns: a set is { map, normalMap, roughnessMap, span, mean }, the
  // rest single textures; a texture two sets share (iron's and brass's normals) is one object here too
  const T = {};
  for (const [name, v] of Object.entries(m.entries)) {
    if (typeof v === 'number') { T[name] = tex[v]; continue; }
    const { tex: maps, ...values } = v;
    T[name] = { ...values };
    for (const [k, i] of Object.entries(maps)) T[name][k] = tex[i];
  }
  Object.defineProperty(T, 'baked', { value: { ms: performance.now() - t0, files: m.textures.length, bytes: m.bytes } });
  return T;
}

/** The texture sets for a quality tier's texture size: baked if there are files for it, else generated. */
export async function loadTextures(size, aniso, onProgress = () => {}) {
  if (!LIVE) {
    try { return await loadBaked(size, aniso, onProgress); } catch (e) { console.warn('baked textures failed, generating them instead:', e); }
  }
  return generateTextures(size, aniso, onProgress);
}
