// Background worker: sculpts the hands and the guard's head off the main thread while textures generate.
import { buildHandAssets } from './handmesh.js';
import { buildGuardHead } from './headmesh.js';
import { packGeometry, NPC_HAND_CELL, PLAYER_HAND_SIGMA, NPC_HAND_SIGMA, GUARD_HEAD_CELL, PEOPLE_HEAD_CELL } from './sculptpack.js';

self.onmessage = (e) => {
  const { job, playerCell = 0.0016 } = e.data;
  try {
    const transfer = [];
    let out;
    if (job === 'hands') {
      const pack = (a) => ({
        geometry: packGeometry(a.geometry, transfer),
        boneInverses: a.boneInverses.map((m) => Array.from(m.elements)),
        nails: a.nails.map((n) => ({ bone: n.bone, geometry: packGeometry(n.geometry, transfer) })),
        verts: a.verts, ms: a.ms,
      });
      // the player's hands at the quality's resolution (quality.js handCell); everyone else's hands are small
      // on screen, so one coarse sculpt serves guards and the story's people (AAA-ROADMAP.md D4)
      out = { player: pack(buildHandAssets(playerCell, PLAYER_HAND_SIGMA)), guard: pack(buildHandAssets(NPC_HAND_CELL, NPC_HAND_SIGMA)) };
    } else if (job === 'head') {
      const h = buildGuardHead(GUARD_HEAD_CELL);
      out = { head: packGeometry(h.head, transfer), veil: packGeometry(h.veil, transfer), turban: packGeometry(h.turban, transfer), beard: packGeometry(h.beard, transfer), brows: h.brows.map((g) => packGeometry(g, transfer)) };
    } else if (job === 'people') {
      // a lighter head for the story's people (several on screen at once, on integrated graphics)
      const h = buildGuardHead(PEOPLE_HEAD_CELL);
      out = { head: { head: packGeometry(h.head, transfer), veil: packGeometry(h.veil, transfer), turban: packGeometry(h.turban, transfer), beard: packGeometry(h.beard, transfer), brows: h.brows.map((g) => packGeometry(g, transfer)) } };
    }
    self.postMessage({ job, out }, transfer);
  } catch (err) {
    self.postMessage({ job, error: String(err && err.stack || err) });
  }
};
