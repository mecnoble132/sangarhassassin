// The sculpted hands and heads, read from the files tools/bake-sculpts.mjs writes (assets/baked/), instead of
// sculpting them at every start (2–3 s of worker time). Gives exactly what startSculpting() gives.
//   ?sculpt=live   sculpt at start as before (sculptpack.js), for comparison; also the fallback if a file fails
import * as THREE from 'three';
import { loadModel } from './assets/manager.js';
import { QUALITY } from './quality.js';
import { startSculpting } from './sculptpack.js';
import { setFarIndex } from './rigidskin.js';

const DIR = 'assets/baked/';
const LIVE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sculpt') === 'live';

/** The player's hands file for a sculpt resolution, if one is baked for it (one per quality tier). */
export function handsFile(playerCell) {
  const tier = Object.entries(QUALITY).find(([, q]) => q.handCell === playerCell);
  return tier ? `chr_hands_${tier[0]}.glb` : null;
}

function byName(src) {
  const out = {};
  src.gltf.scene.traverse((o) => { if (o.isMesh) out[o.name] = o.geometry; });
  return out;
}

// as sculptpack.js unpackGeometry leaves it: the tight bounding sphere, not the loader's box-based one
const prep = (g) => { g.computeBoundingSphere(); return g; };

function hand(src) {
  const x = src.gltf.userData, g = byName(src);
  return {
    geometry: prep(g.hand),
    boneInverses: x.boneInverses.map((e) => new THREE.Matrix4().fromArray(e)),
    nails: x.nails.map((n) => ({ bone: n.bone, geometry: prep(g[n.mesh]) })),
    verts: x.verts, ms: 0,
  };
}

function head(src) {
  const x = src.gltf.userData, g = byName(src);
  // the far versions (tools/bake-sculpts.mjs): the same vertices with fewer triangles, drawn on far people
  for (const n of x.far ?? []) if (g[n] && g[`${n}_far`]) setFarIndex(g[n], g[`${n}_far`].index.array);
  return { head: prep(g.head), veil: prep(g.veil), turban: prep(g.turban), beard: g.beard && prep(g.beard), brows: Array.from({ length: x.brows }, (_, i) => prep(g[`brow${i}`])) };
}

async function loadBaked(playerCell) {
  const file = handsFile(playerCell);
  if (!file) throw new Error(`no baked hands for cell ${playerCell}`);
  const t0 = performance.now();
  const [player, npc, guardHead, peopleHead] = await Promise.all(
    [file, 'chr_hands_npc.glb', 'chr_head_guard.glb', 'chr_head_people.glb'].map((f) => loadModel(DIR + f)));
  const guardHand = hand(npc);
  return {
    playerHand: hand(player),
    guardHand,
    guardHead: head(guardHead),
    peopleHand: guardHand, // the story's people share the guards' hands (sculptpack.js)
    peopleHead: head(peopleHead),
    ms: performance.now() - t0,
    baked: true,
  };
}

/** The hands and heads: baked when the files are there, else sculpted now. Resolves like startSculpting(). */
export function loadSculpts({ playerCell }) {
  if (LIVE) return startSculpting({ playerCell });
  return loadBaked(playerCell).catch((e) => {
    console.warn('Baked sculpts not loaded, sculpting instead (run: node tools/bake-sculpts.mjs):', e.message);
    return startSculpting({ playerCell });
  });
}
