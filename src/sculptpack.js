// Moving sculpted geometry between the worker and the page, and starting the sculpting jobs.
import * as THREE from '../node_modules/three/build/three.module.js'; // a path, not 'three': this also runs in the sculpt worker, which has no import map (Vite maps it back to 'three')

/** m: the sculpt resolution of every hand but the player's (guards, the story's people). */
export const NPC_HAND_CELL = 0.008;
// the other sculpt settings, shared by the worker and the bake (tools/bake-sculpts.mjs)
export const PLAYER_HAND_SIGMA = 0.0034; // the player's hands' second setting (buildHandAssets sigma)
export const NPC_HAND_SIGMA = 0.0046;
export const GUARD_HEAD_CELL = 0.0024;   // the guards' head
export const PEOPLE_HEAD_CELL = 0.0038;  // a lighter head for the story's people (several on screen at once)

export function packGeometry(g, transfer) {
  const attrs = {};
  for (const [name, a] of Object.entries(g.attributes)) {
    const array = a.array.slice();
    attrs[name] = { array, itemSize: a.itemSize, normalized: a.normalized };
    transfer?.push(array.buffer);
  }
  let index = null;
  if (g.index) { index = g.index.array.slice(); transfer?.push(index.buffer); }
  return { attrs, index };
}

export function unpackGeometry(d) {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(d.attrs)) g.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  if (d.index) g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.computeBoundingSphere();
  return g;
}

function unpackHand(d) {
  return {
    geometry: unpackGeometry(d.geometry),
    boneInverses: d.boneInverses.map((e) => new THREE.Matrix4().fromArray(e)),
    nails: d.nails.map((n) => ({ bone: n.bone, geometry: unpackGeometry(n.geometry) })),
    verts: d.verts, ms: d.ms,
  };
}

function runJob(job, opts = {}) {
  return new Promise((resolve, reject) => {
    let w;
    try { w = new Worker(new URL('./sculptworker.js', import.meta.url), { type: 'module' }); } catch (e) { reject(e); return; }
    w.onmessage = (e) => { w.terminate(); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data.out); };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'worker failed')); };
    w.postMessage({ job, ...opts });
  }).then(null, async (err) => {
    // no module workers here: do the same work on the page instead (slower start, same result)
    console.warn('Sculpting on the main thread:', err.message);
    const { buildHandAssets } = await import('./handmesh.js');
    const { buildGuardHead } = await import('./headmesh.js');
    const p = (a) => ({ geometry: packGeometry(a.geometry), boneInverses: a.boneInverses.map((m) => Array.from(m.elements)), nails: a.nails.map((n) => ({ bone: n.bone, geometry: packGeometry(n.geometry) })), verts: a.verts, ms: a.ms });
    const ph = (h) => ({ head: packGeometry(h.head), veil: packGeometry(h.veil), turban: packGeometry(h.turban), beard: packGeometry(h.beard), brows: h.brows.map((g) => packGeometry(g)) });
    if (job === 'people') return { head: ph(buildGuardHead(PEOPLE_HEAD_CELL)) };
    if (job === 'hands') return { player: p(buildHandAssets(opts.playerCell ?? 0.0016, PLAYER_HAND_SIGMA)), guard: p(buildHandAssets(NPC_HAND_CELL, NPC_HAND_SIGMA)) };
    const h = buildGuardHead(GUARD_HEAD_CELL);
    return { head: packGeometry(h.head), veil: packGeometry(h.veil), turban: packGeometry(h.turban), beard: packGeometry(h.beard), brows: h.brows.map((g) => packGeometry(g)) };
  });
}

// Start the jobs at once (they run in parallel); resolves to ready-to-use geometry.
// playerCell: the first-person hands' resolution (quality.js handCell).
export function startSculpting({ playerCell = 0.0016 } = {}) {
  const t0 = performance.now();
  const uh = (head) => ({ head: unpackGeometry(head.head), veil: unpackGeometry(head.veil), turban: unpackGeometry(head.turban), beard: head.beard && unpackGeometry(head.beard), brows: head.brows.map(unpackGeometry) });
  return Promise.all([runJob('hands', { playerCell }), runJob('head'), runJob('people')]).then(([hands, head, people]) => {
    const guardHand = unpackHand(hands.guard);
    return {
      playerHand: unpackHand(hands.player),
      guardHand,
      guardHead: uh(head),
      // the story's people share the guards' hands; their head is a lighter sculpt (people.js)
      peopleHand: guardHand,
      peopleHead: uh(people.head),
      ms: performance.now() - t0,
    };
  });
}
