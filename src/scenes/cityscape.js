// The rest of Sangarh, as far-only stand-ins: the walled city is about 600 m × 600 m (PLAN.md Q3),
// but only the test districts round the street are playable today. Everything else inside the walls
// — thousands of flat-roofed houses, lanes and avenues, the palace on its hill, the Jama Masjid,
// a temple, the old step-well by the Sun Gate, the gates and the walls themselves — is cheap merged
// boxes (one draw call per colour, no shadows, no colliders) plus a sprinkle of lamp lights at night.
// Real districts (Stage 5) replace parts of it: add an exclusion rect in KEEP_OUT, build the chunk.
//
//   north (−z)                 palace precinct on its hill            z −548 north wall
//        west gate   Jama Masjid      avenue       old step-well · Sun Gate (east)
//                                 ┌──── play area (test districts) ────┐   z −152 … 52
//   south (+z)  ──────────────────┴──────── south gate ───────────────┴── z 52 south wall
import * as THREE from 'three';
import { farHouseMat, tagFar, mergeFar, mergeFarColours } from './farshade.js';
import { archToken } from '../data/palette.js';
import { mulberry32, clamp } from '../utils.js';
import { DYERS } from './dyers-quarter.js';
import { PALACE_ROAD } from './palace-approach.js';

export const CITY = { x0: -300, x1: 300, z0: -548, z1: 52, wallH: 9 };
/** The playable test area, ringed by tall houses (city.js) — nothing far-only may stand in it. */
export const PLAY = { x0: -49, x1: 49, z0: -161, z1: 52 };
export const PALACE = { x: 0, z: -468 };
export const STEPWELL = { x: 222, z: -232 };   // the old step-well, just inside the Sun Gate (east)
export const MOSQUE = { x: -170, z: -300 };
export const TEMPLE = { x: 128, z: -96 };
/** The south wall is real (detailed, solid) this far either side of the gate; beyond it, stand-in. */
export const SOUTH_REAL = 120;
export const GATES = { south: [0, 52], east: [300, -232], west: [-300, -300], north: [0, -548] };

// places where no ordinary house stands: the play area, the palace precinct, squares and avenues
const KEEP_OUT = [
  [PLAY.x0, PLAY.z0, PLAY.x1, PLAY.z1],
  [-130, -548, 130, -392],                     // palace precinct
  [-6, -392, 6, PLAY.z0],                      // the royal avenue, play area → palace gate
  [-300, -306, 300, -294],                     // east–west avenue (west gate → Sun Gate side)
  [6, -238, 300, -226],                        // the lane to the Sun Gate
  [MOSQUE.x - 52, MOSQUE.z - 52, MOSQUE.x + 52, MOSQUE.z + 52],
  [STEPWELL.x - 34, STEPWELL.z - 30, STEPWELL.x + 34, STEPWELL.z + 30],
  [TEMPLE.x - 24, TEMPLE.z - 24, TEMPLE.x + 24, TEMPLE.z + 24],
  [-120, -140, -70, -100],                     // a garden maidan
  [70, -420, 140, -370],                       // a second one by the palace
  ...DYERS.keepOut,                            // the dyers' lane and quarter, real (dyers-quarter.js)
  ...PALACE_ROAD.keepOut,                      // the gali, the royal avenue and the forecourt, real (palace-approach.js)
];
const inRect = (x, z, r, m = 0) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m;
const blocked = (x, z, m) => KEEP_OUT.some((r) => inRect(x, z, r, m));

// lime-washed, sandstone, ochre, mud-brick and the odd blue-washed house
const HOUSE_COLS = [0x9a6a52, 0xa07a5e, 0xb8a48a, 0x8e5f4a, 0xc2b29a, 0xa88a68, 0x7e6a5c, 0x7c868a];
const ROOF_TRIM = 0x6e5040, STONE = 0xa3735a, RED = 0x8a4636, WHITE = 0xe6ddd0, DARK = 0x3a2a22;

/** Build it all into `group` (call once). Returns the lamp points (shown at night only). */
export function buildCityscape(group) {
  const rnd = mulberry32(2024);
  // key "colour:landmark": ordinary houses and walls are lit and fade into the fog like real
  // buildings; landmarks (palace, mosque, temple, gates) ignore the fog so they stand out as
  // silhouettes even from the streets
  const far = new Map();
  let landmark = false;
  // every part is tagged with its roof height and a seed for its windows (farshade.js); seeds come
  // from their own generator so the layout stays the same as before windows existed
  const srnd = mulberry32(77);
  const add = (color, g, top = 999, seed = -1) => {
    // palette tokens only (data/palette.js)
    const k = `${archToken(color)}:${landmark}`; if (!far.has(k)) far.set(k, []); far.get(k).push(tagFar(g, top, seed));
  };
  const boxAt = (color, x, y0, z, w, h, d, yaw = 0, win = false) => {
    const g = new THREE.BoxGeometry(w, h, d); g.rotateY(yaw); g.translate(x, y0 + h / 2, z);
    add(color, g.toNonIndexed(), y0 + h, win ? srnd() : -1);
  };
  const dome = (color, x, y, z, r, seg = 10) => {
    const g = new THREE.SphereGeometry(r, seg, Math.max(3, seg >> 1), 0, Math.PI * 2, 0, Math.PI / 2);
    g.translate(x, y, z); add(color, g.toNonIndexed());
  };
  const cyl = (color, x, y0, z, r0, r1, h, seg = 8) => {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg); g.translate(x, y0 + h / 2, z); add(color, g.toNonIndexed());
  };
  const cone = (color, x, y0, z, r, h, seg = 8) => {
    const g = new THREE.ConeGeometry(r, h, seg); g.translate(x, y0 + h / 2, z); add(color, g.toNonIndexed());
  };
  const lamps = [];
  const lampOn = (x, y, z) => lamps.push(x, y, z);

  // ---- houses: a jittered grid of flat roofs, taller towards the middle and the palace
  const pitch = 10.5;
  for (let z = CITY.z0 + 8; z < CITY.z1 - 4; z += pitch) {
    for (let x = CITY.x0 + 8; x < CITY.x1 - 6; x += pitch) {
      if (rnd() < 0.06) continue;                       // little yards and gaps
      const cx = x + (rnd() - 0.5) * 2.2, cz = z + (rnd() - 0.5) * 2.2;
      const w = 6 + rnd() * 3.6, d = 6 + rnd() * 3.6;
      if (blocked(cx, cz, Math.max(w, d) / 2 + 1)) continue;
      const central = 1 - clamp(Math.hypot(cx, (cz + 250) * 0.9) / 330, 0, 1);
      const h = 3.6 + rnd() * 3 + central * rnd() * 5 + (rnd() < 0.05 ? 4 : 0);
      const color = HOUSE_COLS[Math.floor(rnd() * HOUSE_COLS.length)];
      const yaw = (rnd() - 0.5) * 0.06;
      boxAt(color, cx, 0, cz, w, h, d, yaw, true);
      // a parapet lip, a rooftop room, or a little domed chhatri
      const r = rnd();
      if (r < 0.22) boxAt(color, cx + (rnd() - 0.5) * (w - 3), h, cz + (rnd() - 0.5) * (d - 3), 2.6, 2.2, 2.6, yaw, true);
      else if (r < 0.28) { cyl(WHITE, cx, h, cz, 1.2, 1.2, 1.4, 6); dome(WHITE, cx, h + 1.4, cz, 1.4, 6); }
      if (rnd() < 0.45) lampOn(cx + (rnd() < 0.5 ? -1 : 1) * (w / 2 + 0.2), h - 1.4 - rnd(), cz + (rnd() - 0.5) * d * 0.6);
    }
  }

  // ---- the walls round the city (the south wall near the gate is real, in city.js)
  const wallSide = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0);
    boxAt(STONE, (x0 + x1) / 2, 0, (z0 + z1) / 2, 2.2, CITY.wallH, len, yaw);
    const n = Math.floor(len / 46);
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
      cyl(STONE, x, 0, z, 4.2, 3.6, CITY.wallH + 3, 10);
    }
  };
  const { x0, x1, z0, z1 } = CITY;
  wallSide(x0, z0, x1, z0);                          // north
  wallSide(x1, z0, x1, GATES.east[1] - 9); wallSide(x1, GATES.east[1] + 9, x1, z1);   // east, Sun Gate gap
  wallSide(x0, z0, x0, GATES.west[1] - 9); wallSide(x0, GATES.west[1] + 9, x0, z1);   // west
  // the south wall beyond the real stretch either side of the play area
  wallSide(x0, z1, -SOUTH_REAL, z1); wallSide(SOUTH_REAL, z1, x1, z1);
  // gatehouses: two bastions and an arch block
  const gatehouse = (x, z, alongX) => {
    for (const s of [-1, 1]) {
      const bx = alongX ? x + s * 9 : x, bz = alongX ? z : z + s * 9;
      cyl(STONE, bx, 0, bz, 5, 4.4, 15, 12); cyl(RED, bx, 15, bz, 2.6, 2.6, 2.2, 8); dome(WHITE, bx, 17.2, bz, 2.8, 8);
    }
    boxAt(STONE, x, 0, z, alongX ? 14 : 5, 13, alongX ? 5 : 14);
    lampOn(alongX ? x : x + 3.2, 5, alongX ? z + 3.2 : z); lampOn(alongX ? x : x - 3.2, 5, alongX ? z - 3.2 : z);
  };
  landmark = true;
  gatehouse(GATES.east[0], GATES.east[1], false);    // the Sun Gate
  gatehouse(GATES.west[0], GATES.west[1], false);
  gatehouse(GATES.north[0], GATES.north[1], true);
  landmark = false;

  landmark = true;
  // ---- the palace precinct: a walled hill of terraces, the palace block, towers and domes
  const P = PALACE;
  // the lowest terrace starts behind the precinct wall (the wall and its gates are real, palace-approach.js)
  for (const [w, h, d, y, dz] of [[250, 24, 140, 0, -4], [190, 14, 112, 24, 0], [124, 14, 76, 38, 0]]) boxAt(RED, P.x, y, P.z + dz, w, h, d);
  // the terraces' south fronts, dressed: string courses, rows of arched niches, balconies under little
  // domes, merlons along the top and pavilions at intervals
  for (const [w, h, y, zf] of [[250, 24, 0, P.z + 66], [190, 14, 24, P.z + 56], [124, 14, 38, P.z + 38]]) {
    const top = y + h;
    boxAt(STONE, P.x, top - 1.4, zf + 0.3, w, 0.8, 1);
    boxAt(STONE, P.x, top - 8.6, zf + 0.2, w, 0.4, 0.8);
    for (let x = -w / 2 + 3; x < w / 2 - 2; x += 5.5) {
      boxAt(STONE, P.x + x, top - 7.6, zf + 0.15, 3.0, 4.2, 0.5);
      boxAt(DARK, P.x + x, top - 7.4, zf + 0.3, 2.0, 3.0, 0.4);
      cone(DARK, P.x + x, top - 4.4, zf + 0.3, 1.0, 1.4, 4);
    }
    for (let x = -w / 2 + 1; x < w / 2; x += 2.6) cone(STONE, P.x + x, top, zf - 0.3, 0.8, 1.5, 4);
    for (let x = -w / 2 + 14; x < w / 2 - 6; x += 22) {
      boxAt(STONE, P.x + x, top - 8.4, zf + 1.3, 6, 0.6, 2.4);
      for (const dx of [-2.5, -0.85, 0.85, 2.5]) cyl(WHITE, P.x + x + dx, top - 7.8, zf + 2.2, 0.22, 0.22, 3.8, 6);
      boxAt(DARK, P.x + x, top - 7.8, zf + 0.6, 4.6, 3.8, 0.3);
      boxAt(STONE, P.x + x, top - 4.0, zf + 1.4, 6.6, 0.5, 2.8);
      dome(WHITE, P.x + x, top - 3.5, zf + 1.2, 2.2, 10);
    }
    for (let x = -w / 2 + 3; x <= w / 2 - 2; x += (w - 6) / 6) {
      for (const dx of [-1.6, 1.6]) for (const dz of [-1.6, 1.6]) cyl(STONE, P.x + x + dx, top, zf - 2.6 + dz, 0.3, 0.3, 3.4, 6);
      boxAt(STONE, P.x + x, top + 3.4, zf - 2.6, 5, 0.6, 5);
      dome(WHITE, P.x + x, top + 4.0, zf - 2.6, 2.4, 12);
      cone(0xd4b04a, P.x + x, top + 6.2, zf - 2.6, 0.3, 2.2, 6);
    }
  }
  boxAt(STONE, P.x, 52, P.z - 6, 84, 26, 44, 0, true);
  boxAt(STONE, P.x, 52, P.z + 22, 40, 18, 14, 0, true);                // the darshan balcony front
  for (const sx of [-1, 1]) {
    boxAt(STONE, P.x + sx * 58, 38, P.z - 8, 26, 22, 34, 0, true);
    dome(WHITE, P.x + sx * 58, 60, P.z - 8, 9, 14);
    for (const sz of [-1, 1]) {
      cyl(STONE, P.x + sx * 44, 52, P.z - 6 + sz * 22, 3.2, 2.8, 34, 10);
      cyl(RED, P.x + sx * 44, 86, P.z - 6 + sz * 22, 3.2, 3.2, 3, 8);
      dome(WHITE, P.x + sx * 44, 89, P.z - 6 + sz * 22, 3.6, 8);
    }
    // the corner towers of the precinct wall
    for (const z of [-540, -398]) { cyl(STONE, P.x + sx * 128, 0, z, 6, 5.2, 30, 12); dome(WHITE, P.x + sx * 128, 30, z, 5.6, 10); }
  }
  cyl(STONE, P.x, 78, P.z - 6, 16, 16, 8, 16);
  dome(WHITE, P.x, 86, P.z - 6, 19, 18);                     // the great dome (the Moon Chamber below)
  cone(0xd4b04a, P.x, 105, P.z - 6, 1.4, 10, 6);
  // precinct walls
  boxAt(STONE, P.x, 0, -540, 256, 22, 3); boxAt(STONE, P.x - 128, 0, -469, 3, 22, 142); boxAt(STONE, P.x + 128, 0, -469, 3, 22, 142);
  // the south wall's middle and the great gate are real (palace-approach.js); only its ends are stand-ins
  boxAt(STONE, P.x - 92, 0, -398, 72, 22, 3); boxAt(STONE, P.x + 92, 0, -398, 72, 22, 3);
  for (let i = 0; i < 40; i++) lampOn(P.x + (rnd() - 0.5) * 120, 50 + rnd() * 30, P.z + 18 + rnd() * 6);

  // ---- the Jama Masjid: a walled courtyard, the prayer hall with three domes, two minarets
  const M = MOSQUE;
  for (const [dx, dz, w, d] of [[0, -44, 92, 4], [0, 44, 92, 4], [44, 0, 4, 92]]) boxAt(RED, M.x + dx, 0, M.z + dz, w, 8, d);
  boxAt(RED, M.x - 36, 0, M.z, 20, 16, 92, 0, true);
  for (const dz of [-24, 0, 24]) { cyl(WHITE, M.x - 36, 16, M.z + dz, 8, 8, 3, 12); dome(WHITE, M.x - 36, 19, M.z + dz, dz ? 8 : 11, 14); }
  for (const dz of [-46, 46]) { cyl(RED, M.x - 44, 0, M.z + dz, 3, 2.2, 42, 10); dome(WHITE, M.x - 44, 42, M.z + dz, 2.6, 8); }
  boxAt(RED, M.x + 44, 0, M.z, 8, 18, 18);                   // the east gate on its steps
  boxAt(0x5a4a40, M.x + 4, 0, M.z, 22, 0.6, 22);             // the tank in the courtyard

  // ---- a temple: a curved shikhara tower on a plinth, the ribbed amalaka and pot finial on top,
  // and a smaller tower over the hall in front of it
  const T = TEMPLE;
  boxAt(0xb8a48a, T.x, 0, T.z, 30, 3, 30);
  const shikhara = (x, y0, z, r, h) => {
    // a bulging, inward-curving profile; 8 sides so it keeps the square temple plan's corners
    const pts = [];
    for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(new THREE.Vector2(r * (1 - 0.62 * Math.pow(u, 2.2)), u * h)); }
    const g = new THREE.LatheGeometry(pts, 8).toNonIndexed(); g.rotateY(Math.PI / 8); g.computeVertexNormals(); // faceted
    g.translate(x, y0, z); add(0xc2b29a, g);
    cyl(0xc2b29a, x, y0 + h, z, r * 0.42, r * 0.42, r * 0.16, 16);       // amalaka, the ribbed disc
    cone(0xd4b04a, x, y0 + h + r * 0.16, z, r * 0.12, r * 0.35, 8);     // kalash finial
  };
  boxAt(0xb8a48a, T.x, 3, T.z, 13, 5, 13);
  shikhara(T.x, 8, T.z, 6.4, 24);
  boxAt(0xb8a48a, T.x, 3, T.z + 11, 10, 4.5, 9, 0, true);
  shikhara(T.x, 7.5, T.z + 11, 4.0, 8.5);

  landmark = false;
  // ---- the old step-well by the Sun Gate: a sunken tank (dark), ringed by a colonnade and pavilions
  const S = STEPWELL;
  boxAt(DARK, S.x, 0, S.z, 40, 0.15, 34);
  for (let i = 1; i < 5; i++) {                              // the steps going down, lighter rings
    const w = 40 - i * 7, d = 34 - i * 6;
    boxAt(0x4a3a30 - i * 0x080604, S.x, 0.15, S.z, w, 0.02 * i, d);
  }
  for (const [dx, dz, w, d] of [[0, -19, 46, 3], [0, 19, 46, 3], [-24, 0, 3, 40], [24, 0, 3, 40]]) boxAt(0xa07a5e, S.x + dx, 0, S.z + dz, w, 4, d);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { cyl(0xa07a5e, S.x + sx * 24, 4, S.z + sz * 19, 2.4, 2.4, 2.4, 8); dome(WHITE, S.x + sx * 24, 6.4, S.z + sz * 19, 2.6, 8); }
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; lampOn(S.x + Math.cos(a) * 25, 3.5, S.z + Math.sin(a) * 20); }

  // ---- the avenue gets lamps all the way to the palace gate
  for (let z = PLAY.z0 - 6; z > -334; z -= 12) { lampOn(-5, 3, z); lampOn(5, 3, z - 6); }
  for (let x = -290; x < 290; x += 14) lampOn(x, 3, -300 + (x % 28 ? 5 : -5));

  // ---- merge into one mesh for the houses and one for the landmarks (colours per vertex); landmarks take
  // less fog so they stand out from the streets
  const byLm = new Map();
  for (const [key, list] of far) {
    const [c, lm] = key.split(':');
    if (!byLm.has(lm)) byLm.set(lm, new Map());
    byLm.get(lm).set(Number(c), list);
  }
  for (const [lm, cols] of byLm) {
    const mat = lm === 'true' ? farHouseMat(0xffffff, { scale: 0.75, fog: 0.3, fogMax: 0.7, vc: true }) : farHouseMat(0xffffff, { vc: true });
    const m = new THREE.Mesh(mergeFarColours(cols), mat);
    m.castShadow = false; m.receiveShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.name = `cityscape:${lm === 'true' ? 'landmarks' : 'houses'}`;
    group.add(m);
  }
  return makeLamps(group, lamps);
}

// ------------------------------------------------------------------ helpers

const HOUSE_MATS = new Map();
/** Plain lit colour for the stand-in houses (not darkened by setFarHaze: the moon lights them). */
export function houseMat(color) {
  // a flat colour lights brighter than the textured stone it stands in for: take it down to match
  if (!HOUSE_MATS.has(color)) HOUSE_MATS.set(color, new THREE.MeshLambertMaterial({ color: new THREE.Color(color).multiplyScalar(0.6) }));
  return HOUSE_MATS.get(color);
}

let DOT = null;
function dotTexture() {
  if (DOT) return DOT;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,220,160,0.8)'); g.addColorStop(1, 'rgba(255,160,80,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  DOT = new THREE.CanvasTexture(c); DOT.colorSpace = THREE.SRGBColorSpace;
  return DOT;
}

/** Warm lamp points: lit windows and street lamps, seen through the haze at night. */
export function makeLamps(group, xyz, size = 2.2) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  const m = new THREE.PointsMaterial({
    size, map: dotTexture(), color: 0xffb060, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false; p.renderOrder = 2; p.userData.noAO = true;
  p.name = 'lamps';
  group.add(p);
  return p;
}
