// The dyers' quarter by the old step-well (north-east of the bazaar, inside the Sun Gate): where the
// prison escape comes out (scenes/prison.js, the well shaft into the dyers' yard), and the way back to
// the bazaar. The first piece of the step-well district (PLAN.md section 2); the step-well itself is
// still the stand-in behind its colonnade wall (cityscape.js STEPWELL).
//
//   the bazaar's east lane ──(gap in the tall houses at x 40…48)── the dyers' lane, east, 138 m
//   ── at x 186…192 it turns north ── past the dyers' yard gate (west side) ── the forecourt in front of
//   the step-well's colonnade (z −211…−204).
//
// The yard is the prison scene's yard moved here: the same size, vats, cloth lines, well head and gate,
// at an offset of (+208, −192) on x/z (the prison's yard is 11.8 m up, its own scene; here it's at street
// level). Escaping, Azar steps out of the gate into the lane (spawn 'dyersGate').
import * as THREE from 'three';
import { Chunk, Greybox } from './chunks.js';
import { flat, toPalette } from '../render/materials.js';
import { bolt } from '../render/bolts.js';
import { bar } from './dressing.js';
import { PALETTE } from '../data/palette.js';
import { addLamp } from './night-lamps.js';
import { mulberry32 } from '../utils.js';

/** Where things are (the lane, the yard, the gate), for city.js, cityscape.js and the prison's exit. */
export const DYERS = {
  lane: { z0: -138.5, z1: -133, x0: 48, x1: 192 },       // east from the bazaar's east lane
  north: { x0: 186, x1: 192, z0: -204, z1: -133 },       // north to the step-well
  forecourt: { x0: 186, x1: 246, z0: -211, z1: -204 },
  yard: { x0: 168, x1: 186, z0: -202, z1: -184 },
  gate: { z0: -191, z1: -189.4 },                         // in the yard's east wall, onto the north lane
  off: { x: 208, z: -192 },                               // prison yard coordinates -> city
  /** The ring of tall houses round the play area gets a gap here (city.js), onto the lane. */
  ringGap: { z0: -138.5, z1: -133 },
  /** No far stand-in house may stand in these (cityscape.js KEEP_OUT). */
  keepOut: [[48, -147, 200, -124], [160, -220, 256, -124]],
};

const ROW_COLS = [0x9a6a52, 0xa07a5e, 0x8e5f4a, 0xa88a68];

export function buildDyersQuarter(city) {
  const { mats, col, scene } = city;
  const L = DYERS.lane, N = DYERS.north, F = DYERS.forecourt, Y = DYERS.yard, G = DYERS.gate;
  const rr = mulberry32(31);

  // tall plain houses packed wall to wall along a lane side (like the play area's ring): from..to along
  // x (alongX) or z, at the fixed coordinate band [a, b] across
  const row = (gb, alongX, a, b, from, to, { hMin = 6.5, hVar = 3.5 } = {}) => {
    for (let u = from; u < to - 0.5;) {
      const len = Math.min(to - u, 6.5 + rr() * 4.5), c = u + len / 2, h = hMin + rr() * hVar;
      const mat = rr() < 0.6 ? 'sand' : 'buff', far = ROW_COLS[Math.floor(rr() * ROW_COLS.length)];
      if (alongX) gb.house(c, (a + b) / 2, len, b - a, h, { mat, far, climb: false });
      else gb.house((a + b) / 2, c, b - a, len, h, { mat, far, climb: false });
      u += len;
    }
  };
  const lamp = (x, y, z, nx, nz, o = {}) => {
    const t = addLamp(city, new THREE.Vector3(x, y, z), new THREE.Vector3(nx, 0, nz), { power: 0.55, range: 8, ...o });
    return t;
  };

  // ---------------------------------------------------------------- the dyers' lane (east)
  const E = city.chunks.add(new Chunk({ id: 'E', name: "Dyers' lane", bounds: { x0: 40, z0: -147, x1: 192, z1: -124 } }));
  {
    const gb = new Greybox(mats, col, 51);
    row(gb, true, L.z0 - 8, L.z0, L.x0, N.x0);       // north side, up to the turn north
    row(gb, true, L.z1, L.z1 + 8, L.x0, N.x1 + 8);   // south side, closing the lane's east end too
    // the lane's east end, beyond the turn north
    gb.house(N.x1 + 4, (L.z0 + L.z1) / 2, 8, L.z1 - L.z0, 7.5, { mat: 'sand', climb: false });
    // a few lamps along it (bracketed on the north houses' fronts)
    for (let x = L.x0 + 14; x < N.x0 - 4; x += 22) lamp(x, 3.2, L.z0 + 0.2, 0, 1);
    // newly dyed lengths hung across the lane to dry, high over the head: a colour to steer by at three points
    const zm = (L.z0 + L.z1) / 2, wide = L.z1 - L.z0, rc = mulberry32(12);
    [['indigo', 78], ['madder', 118], ['turmeric', 158]].forEach(([dye, x]) => {
      mats['dyed_' + dye] ??= bolt(city.game.T.clothPlain, { color: PALETTE[dye], normalScale: 1.1, span: 0.6 });
      for (const dx of [0, 1.7]) {
        bar(gb, 'rope', new THREE.Vector3(x + dx, 4.85, L.z0), new THREE.Vector3(x + dx, 4.85, L.z1), 0.015);
        for (let z = L.z0 + 0.7; z < L.z1 - 0.5; z += 1.05) {
          const len = 1.5 + rc() * 0.7, g = new THREE.PlaneGeometry(0.9, len, 2, 6), P = g.attributes.position;
          for (let v = 0; v < P.count; v++) { const u = 0.5 - P.getY(v) / len; P.setZ(v, Math.sin(u * Math.PI * 1.3 + z) * 0.09 * u); }
          g.computeVertexNormals();
          gb.B.add('dyed_' + dye, g.rotateY(Math.PI / 2).translate(x + dx, 4.84 - len / 2, Math.min(z, zm + wide / 2 - 0.55)))
            .userData.hang = { top: 4.84, len };
        }
      }
    });
    gb.flushInto(E);
    scene.add(E.detail);
  }

  // ---------------------------------------------------------------- north lane, yard, forecourt
  const D = city.chunks.add(new Chunk({ id: 'D', name: "Dyers' quarter", bounds: { x0: 160, z0: -220, x1: 256, z1: -133 } }));
  const gb = new Greybox(mats, col, 53);
  const B = (x0, x1, z0, z1, y0, y1, mat = 'sand', o = {}) => gb.block((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat, { climb: false, ...o });
  // the north lane: houses on the west side south of the yard, the east side all along
  row(gb, false, N.x0 - 8, N.x0, Y.z1, L.z0 - 8);
  row(gb, false, N.x1, N.x1 + 8, F.z1 + 8, L.z0);
  // the forecourt: a dyer's house at its west end (north of the yard), houses along its south side,
  // one closing its east end, and the step-well's colonnade wall along its north side
  gb.house((Y.x0 + N.x0) / 2, (F.z0 + Y.z0 - 0.4) / 2, N.x0 - Y.x0, Y.z0 - 0.4 - F.z0, 7.0, { mat: 'buff', climb: false });
  row(gb, true, F.z1, F.z1 + 8, N.x1, F.x1);
  gb.house(F.x1 + 4, F.z0 - 1, 8, 17, 8.0, { mat: 'sand', climb: false });
  gb.house((N.x0 + 198.5) / 2, F.z0 - 4, 198.5 - N.x0, 8, 7.5, { mat: 'buff', climb: false });
  // the colonnade's south wall (real, over the stand-in), with a pavilion at each end on top
  B(198.4, 245.6, -214.6, F.z0, 0, 4.1, 'buff');
  for (const x of [198, 246]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 2.4, 10), mats.buff);
    p.position.set(x, 4.1 + 1.2, -213); D.detail.add(p);
    const dm = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mats.plaster);
    dm.position.set(x, 6.5, -213); D.detail.add(dm);
  }
  // its gateway, shut for now (the step-well district comes later): a dark arch with a grille
  gb.block(222, 0, F.z0 - 0.02, 3.2, 3.2, 0.06, 'dark', { collide: false });
  for (let i = 0; i < 9; i++) gb.block(220.8 + i * 0.3, 0, F.z0 + 0.05, 0.05, 3.1, 0.05, 'iron', { collide: false });
  for (const x of [219.9, 224.1]) lamp(x, 2.8, F.z0 + 0.2, 0, 1, { power: 0.5 });

  // ---------------------------------------------------------------- the dyers' yard
  // the prison scene's yard, at street level: walls 5 m (the backs of the dyers' houses), the gate east
  const H = 5;
  B(Y.x0 - 0.4, Y.x0, Y.z0, Y.z1, 0, H, 'plaster');
  B(Y.x0 - 0.4, Y.x1 + 0.4, Y.z0 - 0.4, Y.z0, 0, H, 'plaster');
  B(Y.x0 - 0.4, Y.x1 + 0.4, Y.z1, Y.z1 + 0.4, 0, H, 'plaster');
  B(Y.x1, Y.x1 + 0.4, Y.z0, G.z0, 0, H, 'plaster');
  B(Y.x1, Y.x1 + 0.4, G.z1, Y.z1, 0, H, 'plaster');
  B(Y.x1, Y.x1 + 0.4, G.z0, G.z1, 2.6, H, 'plaster');
  // the houses behind the yard's west and south walls (the dyers' own), so it's walled in from outside too
  gb.house(Y.x0 - 4.4, (Y.z0 + Y.z1 + 10) / 2, 8, Y.z1 - Y.z0 + 10, 6.5, { mat: 'sand', climb: false });
  gb.house((Y.x0 + N.x0 - 8) / 2, Y.z1 + 4.4, N.x0 - 8 - Y.x0, 8, 6.0, { mat: 'buff', climb: false });
  // one gate leaf, swung open outwards against the yard wall in the lane
  gb.block(Y.x1 + 0.45, 0, G.z0 - 0.75, 0.08, 2.5, 1.4, 'woodDark', { collide: false });
  // the watchman's stool inside the gate, and his lamp on the wall beside it
  const o = DYERS.off;
  gb.block(-22.55 + o.x, 0, 3.5 + o.z, 0.4, 0.45, 0.4, 'woodDark', { collide: false });
  lamp(-22.2 + o.x, 2.0, 0 + o.z, -1, 0, { power: 0.6, range: 9 });
  // the old well head: the shaft down to the step-well (the way out of the prison), boarded over here
  const SX = -30.4 + o.x, SZ = -1.0 + o.z;
  B(SX - 1.0, SX + 1.0, SZ - 1.0, SZ + 1.0, 0, 0.45, 'sand', { climb: true });
  gb.block(SX, 0.45, SZ, 1.3, 0.06, 1.3, 'woodDark', { collide: false });
  // its windlass (as in the prison's yard): two posts, a beam and a drum
  for (const dx of [-1.05, 1.05]) gb.block(SX + dx, 0, SZ, 0.16, 1.9, 0.16, 'woodDark', { climb: false });
  gb.block(SX, 1.75, SZ, 2.3, 0.12, 0.12, 'woodDark', { collide: false });
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.9, 10), mats.woodDark);
  drum.rotation.z = Math.PI / 2; drum.position.set(SX, 1.6, SZ); D.detail.add(drum);
  // the vats and the cloth hung to dry (as in the prison's yard)
  const dye = [[0x1d2f6e, -35, -5], [0x8c1f1f, -35, 2], [0xc9a020, -26, 3], [0x1d2f6e, -26, -6]];
  for (const [c, px, pz] of dye) {
    const x = px + o.x, z = pz + o.z;
    const vat = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.9, 16), mats.clay);
    vat.position.set(x, 0.45, z); D.detail.add(vat);
    const liq = new THREE.Mesh(new THREE.CircleGeometry(0.92, 16), flat(c, 0.15));
    liq.rotation.x = -Math.PI / 2; liq.position.set(x, 0.82, z); D.detail.add(toPalette(liq));
    col.addCyl(x, z, 1.1, 0, 0.9, { climb: false });
  }
  for (const [c, pz] of [[0x2a3f8a, -8.5], [0xa63a2a, 6.5]]) {
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.6), flat(c, 0.9, { side: THREE.DoubleSide }));
    cloth.position.set(-31 + o.x, 1.9, pz + o.z); D.detail.add(toPalette(cloth));
  }
  // lamps along the north lane
  for (let z = L.z0 - 14; z > F.z1 + 4; z -= 20) lamp(N.x1 - 0.2, 3.2, z, -1, 0);
  gb.flushInto(D);
  scene.add(D.detail);

  D.areaName = (x, z) => (x < Y.x1 && z > Y.z0 && z < Y.z1 ? "Dyers' yard" : z < F.z1 ? 'Step-well forecourt' : "Dyers' quarter");
  // out of the prison: just outside the yard gate, in the lane, facing south (towards the bazaar)
  city.spawns.dyersGate = { pos: new THREE.Vector3(N.x0 + 2.6, 0, (G.z0 + G.z1) / 2), yaw: Math.PI };
  return { E, D };
}
