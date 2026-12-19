// The way to the palace (STORY.md M3): a narrow gali out of the bazaar's chowk, a jog west, then the
// royal avenue north to the forecourt in front of the palace precinct's south wall. In that wall: the
// great gate (shut, for the king and his court) and, east of it, the service gate where the workers
// line up for Mir Bakhsh. Through the service gate is the palace interior (scenes/palace.js).
// The rest of the precinct (terraces, palace block, domes) stays the far stand-in (cityscape.js).
//
//   palace precinct wall, 22 m high (z −399.5 … −396.5)   ▓▓ great gate and gatehouse (x 0) ▓▓▓▓ service gate (x 33…36) ▓▓
//   forecourt (a maidan)  z −396.5 … −336, x −70 … 70
//                 avenue x −6 … 6, north from z −182 (about 200 m)
//   cross lane z −182 … −178 ──┐   east to x 13
//                              gali x 10 … 13, z −178 … −152, through the tall houses north of the chowk
//   the chowk (bazaar.js)
import * as THREE from 'three';
import { Chunk, Greybox } from './chunks.js';
import { addLamp } from './night-lamps.js';
import { charbagh } from './forecourt.js';
import { buildRoyalForecourt } from './royal-forecourt.js';
import { bastion, gateFacade, parapet, chhatri } from './dressing.js';
import { box, lathe, xf } from '../world.js';
import { mulberry32 } from '../utils.js';

/** Where things are, for city.js (the gap in the ring), cityscape.js (keep-out) and the M3 script. */
export const PALACE_ROAD = {
  gali: { x0: 10, x1: 13, z0: -182, z1: -152 },
  cross: { x0: -6, x1: 13, z0: -182, z1: -178 },
  avenue: { x0: -6, x1: 6, z0: -336, z1: -178 },
  forecourt: { x0: -70, x1: 70, z0: -396.5, z1: -336 },
  wall: { z0: -399.5, z1: -396.5, h: 22 },
  serviceGate: { x0: 33, x1: 36 },
  /** The gap in the play area's ring of tall houses north of the chowk (city.js). */
  ringGap: [10, 13],
  /** No far stand-in house may stand in these (cityscape.js KEEP_OUT). */
  keepOut: [[-16, -340, 23, -160], [-80, -402, 80, -326]],
};

const ROW_COLS = [0x9a6a52, 0xa07a5e, 0x8e5f4a, 0xa88a68, 0xb8a48a];

export function buildPalaceApproach(city) {
  const { mats, col, scene } = city;
  const R = PALACE_ROAD, G = R.gali, C = R.cross, A = R.avenue, F = R.forecourt, W = R.wall;
  const rr = mulberry32(61);

  // tall plain houses packed wall to wall (as round the play area): along x (alongX) or z, from..to,
  // in the band [a, b] across. Taller along the avenue (the grand houses of the nobles).
  const row = (gb, alongX, a, b, from, to, { hMin = 7, hVar = 3.5, glow = false } = {}) => {
    for (let u = from; u < to - 0.5;) {
      const len = Math.min(to - u, 6.5 + rr() * 5), c = u + len / 2, h = hMin + rr() * hVar;
      const mat = rr() < 0.55 ? 'sand' : 'buff', far = ROW_COLS[Math.floor(rr() * ROW_COLS.length)];
      if (alongX) gb.house(c, (a + b) / 2, len, b - a, h, { mat, far, climb: false });
      else gb.house((a + b) / 2, c, b - a, len, h, { mat, far, climb: false });
      u += len;
    }
  };
  const lamp = (x, y, z, nx, nz, o = {}) => addLamp(city, new THREE.Vector3(x, y, z), new THREE.Vector3(nx, 0, nz), { power: 0.55, range: 9, ...o });

  // ---------------------------------------------------------------- the gali and the cross lane
  const P1 = city.chunks.add(new Chunk({ id: 'P1', name: 'Gali to the avenue', bounds: { x0: -16, z0: -192, x1: 23, z1: -152 } }));
  {
    const gb = new Greybox(mats, col, 63);
    // the gali's west side (north of the ring row), down to the cross lane
    row(gb, false, G.x0 - 8, G.x0, C.z1, -160, { hMin: 6.5 });
    // the block west of that, between the ring row and the cross lane, closing the avenue's south end
    row(gb, true, C.z1, -160, -16, G.x0 - 8, { hMin: 6.5 });
    // the gali's east side, all the way up past the cross lane
    row(gb, false, G.x1, G.x1 + 8, -192, -160, { hMin: 6.5 });
    // the cross lane's north side, between the avenue and the gali
    row(gb, true, C.z0 - 8, C.z0, A.x1, G.x1, { hMin: 7.5 });
    // where the gali meets the chowk it runs under a house (a covered passage through the ring row):
    // two piers at its mouth, the house's upper floors bridging over it
    for (const x of [G.x0 + 0.3, G.x1 - 0.3]) gb.block(x, 0, -152.6, 0.6, 3.6, 1.2, 'sand', { climb: false });
    gb.block((G.x0 + G.x1) / 2, 3.6, -156, G.x1 - G.x0, 5.4, 8, 'sand', { climb: false, far: 0x9a6a52 });
    gb.B.add('buff', box(G.x1 - G.x0 + 0.2, 0.3, 0.3).translate((G.x0 + G.x1) / 2, 3.75, -151.9));
    lamp(G.x0 + 0.05, 2.8, -165, 1, 0);
    lamp(G.x1 - 0.05, 2.8, -176, -1, 0);
    lamp(2, 3.0, C.z1 - 0.05, 0, -1);
    gb.flushInto(P1);
  }

  // ---------------------------------------------------------------- the royal avenue (two chunks)
  const avenue = (id, z0, z1, seed) => {
    const ch = city.chunks.add(new Chunk({ id, name: 'Royal avenue', bounds: { x0: -16, z0, x1: 16, z1 } }));
    const gb = new Greybox(mats, col, seed);
    row(gb, false, A.x0 - 9, A.x0, z0, Math.min(z1, -170), { hMin: 8, hVar: 4 });
    row(gb, false, A.x1, A.x1 + 9, z0, Math.min(z1, C.z0 - 8), { hMin: 8, hVar: 4 });
    // lamps on brackets, staggered, every 24 m
    for (let z = Math.min(z1, -186) - 6; z > z0 + 4; z -= 24) {
      lamp(A.x0 + 0.05, 3.3, z, 1, 0);
      lamp(A.x1 - 0.05, 3.3, z - 12, -1, 0);
    }
    // a raised kerb down each side (the avenue is paved for processions; you walk along the edges)
    for (const x of [A.x0 + 0.6, A.x1 - 0.6]) gb.block(x, 0, (z0 + Math.min(z1, -178)) / 2, 1.2, 0.18, Math.min(z1, -178) - z0, 'buff', { climb: false });
    // a dry fountain channel down the middle: two low stone lips either side of a dark bed (ankle high)
    const zEnd = Math.min(z1, -186), mid = (z0 + zEnd) / 2, run = zEnd - z0 - 0.4;
    for (const x of [-0.55, 0.55]) gb.block(x, 0, mid, 0.18, 0.09, run, 'buff', { collide: false });
    gb.block(0, 0, mid, 0.92, 0.015, run, 'dark', { collide: false });
    // open domed kiosks beside it every 36 m, side by side in turn: rhythm, and something to hide behind
    for (let z = zEnd - 16, n = 0; z > z0 + 4; z -= 36, n++) {
      const x = n % 2 ? 3.1 : -3.1;
      chhatri(gb, x, z, 0, 1.5);
      for (const [dx, dz] of [[-1.125, -1.125], [1.125, -1.125], [-1.125, 1.125], [1.125, 1.125]]) gb.col.addCyl(x + dx, z + dz, 0.15, 0, 2.55, { climb: false, sight: false });
      gb.col.addBox(x, z, 1.5, 1.5, 0, 0.3, 0, { climb: false, surface: 'stone' });
    }
    gb.flushInto(ch);
    return ch;
  };
  avenue('P2', -290, -178, 65);
  avenue('P3', -336, -290, 67);

  // ---------------------------------------------------------------- the forecourt and the wall
  const PF = city.chunks.add(new Chunk({ id: 'PF', name: 'Palace forecourt', bounds: { x0: -80, z0: -402, x1: 80, z1: -326 } }));
  const gb = new Greybox(mats, col, 69);
  gb.noCast = ['leaf', 'leafLight', 'marigold', 'marigoldDeep', 'rose', 'petalPale']; // small leaves and petals: their shadows cost more than they show
  // houses along the forecourt's south side either side of the avenue, and closing its ends
  row(gb, true, F.z1, F.z1 + 8, F.x0 - 8, A.x0 - 9, { hMin: 8, hVar: 3 });
  row(gb, true, F.z1, F.z1 + 8, A.x1 + 9, F.x1 + 8, { hMin: 8, hVar: 3 });
  row(gb, false, F.x0 - 8, F.x0, F.z0, F.z1, { hMin: 9, hVar: 2 });
  row(gb, false, F.x1, F.x1 + 8, F.z0, F.z1, { hMin: 9, hVar: 2 });

  // the precinct wall: 22 m of red sandstone, not climbable, merlons along the top; real from x −56 to
  // 56 (beyond it the stand-in carries on to the precinct's corners). Gaps for the two gates.
  const wz = (W.z0 + W.z1) / 2, wt = W.z1 - W.z0, SG = R.serviceGate;
  const GH = 4.2;                                       // the great gate's half width
  const wallSeg = (x0, x1) => {
    gb.block((x0 + x1) / 2, 0, wz, x1 - x0, W.h, wt, 'sand', { climb: false, far: 0xa3735a });
    // a moulded plinth and two string courses on the outer face, arrow slits between
    gb.B.add('buff', box(x1 - x0, 1.2, 0.4).translate((x0 + x1) / 2, 0.6, W.z1 + 0.2));
    gb.B.add('buff', box(x1 - x0, 0.3, 0.22).translate((x0 + x1) / 2, 11.0, W.z1 + 0.11));
    gb.B.add('buff', box(x1 - x0, 0.4, 0.3).translate((x0 + x1) / 2, W.h - 1.6, W.z1 + 0.15));
    for (let x = x0 + 1.6; x < x1 - 1; x += 3.4) {
      gb.B.add('dark', box(0.16, 1.4, 0.06).translate(x, 8.0, W.z1 + 0.02));
      gb.B.add('dark', box(0.16, 1.4, 0.06).translate(x + 1.7, 15.5, W.z1 + 0.02));
    }
  };
  wallSeg(-56, -GH - 1); wallSeg(GH + 1, SG.x0); wallSeg(SG.x1, 56);
  parapet(gb, -56, wz, 56, wz, W.h, { h: 1.0, t: 0.6, collide: false, mat: 'sand' });
  // round towers along the wall, each with its chhatri, taller than the wall
  for (const x of [-54, -36, -20, 18, 24, 46, 54]) bastion(gb, x, W.z1 + 1.2, 2.8, W.h + 3.5);

  // a stepped platform in front of the great gate, and the gate itself: bastions either side, the arched
  // facade, shut leaves studded against elephants, and a gatehouse (naubat khana) with a balcony, windows
  // and four chhatris on top of it
  for (let k = 0; k < 3; k++) gb.block(0, 0, W.z1 + (10 - k * 3.2) / 2, 30 - k * 4, 0.28 * (k + 1), 10 - k * 3.2, 'buff', { climb: false });
  for (const sx of [-1, 1]) bastion(gb, sx * (GH + 4.6), W.z1 + 1.4, 3.6, W.h + 6);
  gb.block(0, 6.0, wz, GH * 2, W.h - 6.0, wt, 'sand', { climb: false });
  gateFacade(gb, W.z1, 1, { half: GH, spring: 6.0, rise: 5.0, top: 17.5 });
  gb.block(0, 0, W.z0 + 0.6, GH * 2, 6.0, 0.25, 'woodDark', { climb: false });
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {
    gb.B.add('iron', new THREE.ConeGeometry(0.08, 0.18, 6).rotateX(Math.PI / 2).translate(-3.6 + i * 1.2, 0.9 + j * 1.2, W.z0 + 0.82));
  }
  gb.col.addBox(0, wz, GH, wt / 2, 0, 6.0, 0, { climb: false });
  const GY = W.h;                                        // the gatehouse stands on the wall
  gb.block(0, GY, wz - 0.5, 26, 9, wt + 3, 'sand', { climb: false, far: 0xa3735a });
  gb.B.add('buff', box(27, 0.5, wt + 3.6).translate(0, GY + 9.1, wz - 0.5));
  gb.B.add('buff', box(26.4, 0.4, 0.4).translate(0, GY + 0.2, W.z1 + 1.2));
  for (let x = -11; x <= 11.1; x += 2.2) {
    if (Math.abs(x) < 1.4) continue;
    gb.B.add('buff', box(1.3, 2.3, 0.1).translate(x, GY + 5.0, W.z1 + 1.05));
    gb.B.add('dark', box(0.9, 1.9, 0.12).translate(x, GY + 5.0, W.z1 + 1.06));
    gb.B.add('buff', box(1.5, 0.22, 0.5).translate(x, GY + 3.7, W.z1 + 1.2));
  }
  // the central jharokha: a balcony on brackets, four slim columns and a dome
  gb.B.add('buff', box(5.2, 0.35, 2.2).translate(0, GY + 3.2, W.z1 + 2.2));
  gb.B.add('dark', box(2.4, 3.2, 0.12).translate(0, GY + 5.0, W.z1 + 1.06));
  for (const dx of [-2.2, -0.75, 0.75, 2.2]) gb.B.add('buff', new THREE.CylinderGeometry(0.11, 0.13, 3.0, 8).translate(dx, GY + 4.85, W.z1 + 3.1));
  gb.B.add('buff', box(5.6, 0.3, 2.6).translate(0, GY + 6.5, W.z1 + 2.2));
  gb.B.add('sand', lathe([[2.5, 0], [2.4, 0.5], [1.8, 1.3], [1.0, 1.9], [0.3, 2.2], [0.05, 2.3]], 20).translate(0, GY + 6.65, W.z1 + 2.2), 'keep');
  gb.B.add('brass', new THREE.ConeGeometry(0.15, 1.0, 6).translate(0, GY + 9.2, W.z1 + 2.2));
  for (const sx of [-1, 1]) for (const dz of [-1.6, 1.6]) {                 // the four chhatris on the gatehouse's roof
    const cx = sx * 11, cz = wz - 0.5 + dz * 1.0, ty = GY + 9.4;
    for (const [ax, az] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) gb.B.add('buff', new THREE.CylinderGeometry(0.11, 0.13, 2.2, 8).translate(cx + ax, ty + 1.1, cz + az));
    gb.B.add('buff', new THREE.CylinderGeometry(1.6, 1.3, 0.2, 4, 1).rotateY(Math.PI / 4).translate(cx, ty + 2.3, cz));
    gb.B.add('sand', lathe([[1.15, 0], [1.2, 0.3], [1.05, 0.8], [0.7, 1.2], [0.3, 1.4], [0.05, 1.5]], 18).translate(cx, ty + 2.4, cz), 'keep');
  }
  parapet(gb, -13, W.z1 + 1.4, 13, W.z1 + 1.4, GY + 9.5, { h: 0.9, t: 0.4, collide: false, mat: 'sand' });
  // torches on the bastions
  for (const sx of [-1, 1]) lamp(sx * (GH + 4.6), 3.6, W.z1 + 5.1, 0, 1, { power: 0.9, range: 14, size: 0.8 });
  // two tall lamp towers (deepmala) and flagstaffs on the maidan in front of the gate
  for (const sx of [-1, 1]) {
    const tx = sx * 26, tz = W.z1 + 22;
    gb.B.add('sand', new THREE.CylinderGeometry(0.8, 1.2, 12, 8).translate(tx, 6, tz));
    for (let r = 0; r < 6; r++) gb.B.add('buff', new THREE.CylinderGeometry(1.15 - r * 0.02, 1.15 - r * 0.02, 0.35, 8).translate(tx, 2 + r * 1.6, tz));
    gb.B.add('buff', new THREE.CylinderGeometry(1.5, 0.9, 0.5, 8).translate(tx, 12.2, tz));
    gb.B.add('brass', new THREE.ConeGeometry(0.4, 1.4, 8).translate(tx, 13.2, tz));
    gb.col.addCyl(tx, tz, 1.2, 0, 12, { climb: false });
    for (const dz of [-8, 8]) {
      gb.B.add('woodDark', new THREE.CylinderGeometry(0.1, 0.14, 14, 6).translate(tx + sx * 6, 7, tz + dz));
      gb.B.add('cloth', box(0.05, 1.8, 3.2).translate(tx + sx * 6, 12.6, tz + dz + 1.7));
      gb.col.addCyl(tx + sx * 6, tz + dz, 0.15, 0, 14, { climb: false, sight: false });
    }
  }

  // a garden on each side of the way to the gate (forecourt.js)
  city.fountains = buildRoyalForecourt(city, gb, F, W.z1); // the gateway, the way, the galleries, the pools
  for (const sx of [-1, 1]) charbagh(gb, sx * 34, -351, 71 + sx);

  // the service gate: a plain low arch in the wall with a wooden door, a striped awning in front where
  // the workers wait, a bench and a rope line on posts (Mir Bakhsh inspects them here, STORY.md M3)
  const sgx = (SG.x0 + SG.x1) / 2;
  gb.block(sgx, 3.1, wz, SG.x1 - SG.x0, W.h - 3.1, wt, 'sand', { climb: false });
  gb.block(sgx, 0, W.z1 - 0.3, SG.x1 - SG.x0 - 0.2, 3.0, 0.12, 'woodDark', { collide: false });
  gb.B.add('buff', box(SG.x1 - SG.x0 + 0.8, 0.35, 0.4).translate(sgx, 3.25, W.z1 + 0.1));
  for (const x of [SG.x0 - 0.2, SG.x1 + 0.2]) gb.B.add('buff', box(0.4, 3.1, 0.4).translate(x, 1.55, W.z1 + 0.1));
  gb.col.addBox(sgx, wz, (SG.x1 - SG.x0) / 2, wt / 2, 0, 3.1, 0, { climb: false }); // the shut door: E takes you in
  // the awning on four poles, sloping out from the wall
  const aw = box(8, 0.04, 4.2); aw.rotateX(0.12); aw.translate(sgx, 3.0, W.z1 + 2.2);
  gb.B.add('cloth', aw);
  for (const [dx, dz, h] of [[-3.8, 0.2, 3.25], [3.8, 0.2, 3.25], [-3.8, 4.1, 2.75], [3.8, 4.1, 2.75]]) {
    gb.B.add('woodDark', box(0.1, h, 0.1).translate(sgx + dx, h / 2, W.z1 + dz));
    col.addBox(sgx + dx, W.z1 + dz, 0.06, 0.06, 0, h, 0, { climb: false, sight: false });
  }
  gb.block(sgx - 5.6, 0, W.z1 + 0.6, 3.2, 0.45, 0.5, 'woodDark', { surface: 'wood' }); // the bench
  for (let i = 0; i < 4; i++) {
    const x = sgx - 2.6 + i * 1.8;
    gb.B.add('woodDark', box(0.08, 1.0, 0.08).translate(x, 0.5, W.z1 + 5.4));
    if (i < 3) gb.B.add('rope', box(1.8, 0.04, 0.04).translate(x + 0.9, 0.9, W.z1 + 5.4));
  }
  lamp(SG.x1 + 0.6, 2.6, W.z1 + 0.05, 0, 1, { power: 0.6 });
  gb.flushInto(PF);
  PF.detail.add(gb.statues);
  city.palaceYard = PF;

  PF.areaName = (x) => (Math.abs(x - sgx) < 7 ? 'Palace service gate' : 'Palace forecourt');

  // into the palace (scenes/palace.js), and back out here
  city.doors.push({ id: 'palace', position: new THREE.Vector3(sgx, 1.2, W.z1 + 0.1), label: 'Go in through the service gate', to: 'palace', spawn: 'fromCity' });
  city.spawns.palaceGate = { pos: new THREE.Vector3(sgx, 0, W.z1 + 1.6), yaw: Math.PI }; // facing south, away from the door
  city.spawns.palaceRoad = { pos: new THREE.Vector3((G.x0 + G.x1) / 2, 0, -150), yaw: 0 }; // in the chowk, facing the gali
  return { P1, PF };
}
