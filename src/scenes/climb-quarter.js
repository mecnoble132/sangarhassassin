// Climbable houses (Stage 3, piece 5: climbing a facade). A house of one to four storeys whose
// "climb faces" carry the holds you go up by, hand over hand: a beam over the ground floor, a moulded
// band at every floor, a stone sill under every window in a column, and a cornice at the roof that
// you pull yourself over. The other faces are plain plaster: the holds are the visual language that
// says "you can climb here" (holds are level-authored, hang: true; see player.js findHangStep).
//
//   cornice  ▬▬▬▬▬▬▬▬▬▬▬▬▬  h + 0.14   ← pull over onto the roof
//   sill        ▬      ▬    h − 1.5
//   band     ▬▬▬▬▬▬▬▬▬▬▬▬▬  every 3 m (shimmy along it to the next column)
//   sill        ▬      ▬    3 m · k + 1.5
//   band     ▬▬▬▬▬▬▬▬▬▬▬▬▬  3.0
//   beam        ▬      ▬    2.2        ← jump (Space) to grab it from the street
//
// Each hold is within one reach (HOP_REACH, 1.9 m) of the next in its column, and all stick out about
// the same from the wall, so the body hanging under one never hits the one below.
import * as THREE from 'three';
import { xf, box } from '../world.js';
import { mulberry32 } from '../utils.js';
import { parapet, vigas } from './dressing.js';
import { roofPiece, pullUps } from './rooftops.js';

export const STOREY = 3.0;
const BAND = 0.22, SILL = 0.26, CORNICE = 0.26; // how far each sticks out from the wall

/** A hold: a box sticking out of the wall face, its top at y, `along` the face, `out` deep. */
function hold(gb, x, z, w, d, side, along, y, len, out, th, mat) {
  const p = gb._face(x, z, w, d, side, along, out / 2);
  gb.B.add(mat, xf(box(len, th, out), { x: p.x, y: y - th / 2, z: p.z, ry: p.ry }));
  gb.col.addBox(p.x, p.z, len / 2, out / 2, y - th, y, p.ry, { hang: true, sight: false, surface: mat.startsWith('wood') ? 'wood' : 'stone' });
}

/**
 * A house with climbable faces. h: a multiple of STOREY (3, 6, 9, 12).
 * climb: sides with holds ('N'|'S'|'E'|'W'); cols: the climbing columns along each face (m from its
 * centre; default: two, either side of the middle); door: a side for a (closed) door, in the middle.
 */
export function climbHouse(gb, x, z, w, d, h, { mat = 'sand', climb = [], cols = null, door = null, far = 0x9a6a52, rnd = Math.random, faces = {} } = {}) {
  // faces: filled with side -> climbing columns, for whoever furnishes the roof (rooftops.js pullUps)
  gb.block(x, 0, z, w, h, d, mat, { far, farWin: true });
  const floors = Math.round(h / STOREY);
  for (const side of ['N', 'S', 'E', 'W']) {
    const along = side === 'N' || side === 'S' ? w : d;
    const climbable = climb.includes(side);
    const cs = (climbable && cols?.[side]) || (along > 5.2 ? [-along * 0.24, along * 0.24] : [0]);
    if (climbable) {
      faces[side] = climbFace(gb, x, z, w, d, side, h, { cols: door === side ? cs.filter((c) => Math.abs(c) >= 1) : cs });
    } else {
      // plain faces: a moulded lip at the roof (visual), a few small windows, a parapet
      const p = gb._face(x, z, w, d, side, 0, 0.06);
      gb.B.add('buff', xf(box(along + 0.2, 0.18, 0.12), { x: p.x, y: h - 0.09, z: p.z, ry: p.ry }));
      for (let k = 0; k < floors; k++) for (const a of cs) {
        if (k === 0 && door === side && Math.abs(a) < 1) continue;
        if (rnd() < 0.4) gb.window(x, z, w, d, side, a, k * STOREY + 1.8);
      }
      const e = { N: [x - w / 2, z - d / 2 + 0.12, x + w / 2, z - d / 2 + 0.12], S: [x - w / 2, z + d / 2 - 0.12, x + w / 2, z + d / 2 - 0.12], W: [x - w / 2 + 0.12, z - d / 2, x - w / 2 + 0.12, z + d / 2], E: [x + w / 2 - 0.12, z - d / 2, x + w / 2 - 0.12, z + d / 2] }[side];
      parapet(gb, ...e, h, { h: 0.3 }); // low enough to step over to a plank or a jump
    }
  }
  return door ? gb.doorway(x, z, w, d, door, 0) : null;
}

/**
 * The holds on one face of a box (x, z, w, d) whose roof is at h (any height): floor bands at every
 * storey, the cornice, and in each column a beam (or a band, firstBand) at `first`, then sills under
 * windows. Extra sills go in wherever two holds in a column would be more than one reach apart.
 */
export function climbFace(gb, x, z, w, d, side, h, { cols = null, first = 2.2, firstBand = false, windows = true } = {}) {
  const along = side === 'N' || side === 'S' ? w : d;
  cols ??= along > 9 ? [-along * 0.3, 0, along * 0.3] : along > 5.2 ? [-along * 0.24, along * 0.24] : [0];
  const top = h + 0.14;
  // floor bands right across the face (shimmy along them to the next column)
  const bands = [];
  for (let y = STOREY; y <= h - 0.35; y += STOREY) if (y > first + 0.45) bands.push(y);
  if (firstBand) bands.unshift(first);
  for (const y of bands) hold(gb, x, z, w, d, side, 0, y, along - 0.1, BAND, 0.2, 'buff');
  // the cornice: sticks out like the bands, and runs back over the wall top so you stand on it
  const p = gb._face(x, z, w, d, side, 0, (CORNICE - 0.34) / 2);
  gb.B.add('buff', xf(box(along + 0.3, 0.2, CORNICE + 0.34), { x: p.x, y: h + 0.04, z: p.z, ry: p.ry }));
  gb.col.addBox(p.x, p.z, (along + 0.3) / 2, (CORNICE + 0.34) / 2, h - 0.06, top, p.ry, { hang: true, sight: false });
  for (const a of cols) {
    if (!firstBand) {
      // over the ground floor: a timber beam (a lintel over a shuttered shop front)
      hold(gb, x, z, w, d, side, a, first, 1.1, SILL, 0.16, 'woodDark');
      const q = gb._face(x, z, w, d, side, a, 0.02);
      gb.B.add('woodDark', xf(box(0.95, Math.min(1.55, first - 0.65), 0.05), { x: q.x, y: 1.0, z: q.z, ry: q.ry }));
    }
    // a sill under a window on every floor, then more wherever the next hold is out of reach
    const sills = [];
    for (let y = STOREY + 1.5; y <= h - 0.4; y += STOREY) if (y > first + 0.45) sills.push(y);
    for (let guard = 0; guard < 8; guard++) {
      const L = [first, ...bands, ...sills, top].sort((m, n) => m - n);
      const i = L.findIndex((y, k) => k < L.length - 1 && L[k + 1] - y > 1.85);
      if (i < 0) break;
      sills.push((L[i] + L[i + 1]) / 2);
    }
    for (const sy of sills) {
      hold(gb, x, z, w, d, side, a, sy, 1.0, SILL, 0.14, 'buff');
      if (windows && sy + 1.25 < h) winAbove(gb, x, z, w, d, side, a, sy);
    }
  }
  // beam ends under the cornice: more to look at than to hold
  vigas(gb, x, z, w, d, side, h - 0.3, { from: -0.42, to: 0.42 });
  return cols;
}

/** A window above a sill at sy: shutters, a dark opening (lit at night now and then), a little arch. */
function winAbove(gb, x, z, w, d, side, a, sy) {
  const p = gb._face(x, z, w, d, side, a, 0.01);
  gb.B.add(gb.rnd() < 0.35 ? 'glow' : 'dark', xf(box(0.72, 1.05, 0.04), { x: p.x, y: sy + 0.6, z: p.z, ry: p.ry }));
  const q = gb._face(x, z, w, d, side, a, 0.04);
  gb.B.add('woodDark', xf(box(0.9, 0.1, 0.08), { x: q.x, y: sy + 1.18, z: q.z, ry: q.ry }));
}

/** Laundry on a line between two points (visual only): a sagging rope and a few cloths. */
export function laundry(gb, a, b, rnd) {
  const n = 8, pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * 0.35, z: a.z + (b.z - a.z) * t });
  }
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1];
    const len = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    gb.B.add('woodDark', xf(box(0.02, 0.02, len), { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2, ry: yaw, rx: -Math.atan2(q.y - p.y, Math.hypot(q.x - p.x, q.z - p.z)) }));
    if (i > 0 && rnd() < 0.7) {
      // (the draws from rnd stay in this order: the quarter's layout after this depends on them)
      const dye = 'wash' + Math.floor(rnd() * 4), w = 0.5 + rnd() * 0.3, h = 0.6 + rnd() * 0.4;
      gb.B.add(dye, xf(new THREE.PlaneGeometry(w, h, 2, 4), { x: p.x, y: p.y - h / 2, z: p.z, ry: yaw + Math.PI / 2 }))
        .userData.hang = { top: p.y, len: h };
    }
  }
}

/**
 * District A, the climbing quarter: a loose grid of houses one to four storeys high with alleys
 * between (2.5–3 m, a running jump), climbable faces on the alleys and the square, planks between
 * roofs of the same height, sheds and crates up onto the low ones, laundry across the alleys, and a
 * four-storey haveli in the middle as the high point. Returns what CityScene needs (the test-room door).
 */
export function buildClimbQuarter(gb) {
  const rnd = mulberry32(31);
  const pitch = 9.5, size = 7, cols = 5, rows = 4;
  // storeys per house (row by row, west to east); 0 = the open square where you arrive
  const S = [
    [2, 1, 0, 2, 3],
    [3, 2, 4, 1, 2],
    [1, 3, 2, 3, 1],
    [2, 1, 2, 2, 3],
  ];
  const roofs = [];
  let door = null;
  for (let r = 0; r < rows; r++) {
    roofs.push([]);
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * pitch, z = 2 + r * pitch;
      if (!S[r][c]) { roofs[r].push(null); continue; }
      const h = S[r][c] * STOREY;
      const w = size - rnd() * 1.0, d = size - rnd() * 1.0;
      // climb faces: the ones facing the square and most alleys (each house gets two or three)
      const climb = ['N', 'S', 'E', 'W'].filter(() => rnd() < 0.6);
      if (climb.length < 2) for (const s of ['S', 'E', 'N']) if (!climb.includes(s) && climb.length < 2) climb.push(s);
      const isRoom = r === 0 && c === 1; // the house with the door to the test room (north face)
      if (isRoom) { const i = climb.indexOf('N'); if (i >= 0) climb.splice(i, 1); if (!climb.includes('E')) climb.push('E'); }
      const faces = {};
      const dw = climbHouse(gb, x, z, w, d, h, { mat: rnd() < 0.65 ? 'sand' : 'buff', climb, door: isRoom ? 'N' : null, rnd, faces, far: rnd() < 0.5 ? 0x9a6a52 : 0xa07a5e });
      if (isRoom) door = dw;
      roofs[r].push({ x, z, w, d, h, climb, faces });
      // one-storey houses: a shed and a crate up onto them, as before
      if (h <= STOREY && rnd() < 0.7) {
        const sx = x + (rnd() - 0.5) * (w - 2.4), sz = z + d / 2 + 0.6;
        gb.shed(sx, sz, 2.0, 1.2, 1.5);
        gb.crate(sx + 1.6, sz + 0.2, 0.8);
      }
    }
  }
  // planks across the alleys between roofs of the same height; laundry where they differ
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = roofs[r][c];
    if (!a) continue;
    for (const [b, dx] of [[roofs[r][c + 1], 1], [roofs[r + 1]?.[c], 0]]) {
      if (!b) continue;
      const ax = dx ? a.x + a.w / 2 - 0.4 : a.x, az = dx ? a.z : a.z + a.d / 2 - 0.4;
      const bx = dx ? b.x - b.w / 2 + 0.4 : b.x, bz = dx ? b.z : b.z - b.d / 2 + 0.4;
      if (a.h === b.h && rnd() < 0.75) gb.plank(ax, az, bx, bz, a.h + 0.14);
      else if (rnd() < 0.5) {
        const y = Math.min(a.h, b.h) - 0.4, o = (rnd() - 0.5) * 3;
        laundry(gb, { x: dx ? ax + 0.4 : ax + o, y, z: dx ? az + o : az + 0.4 }, { x: dx ? bx - 0.4 : bx + o, y: y + 0.1, z: dx ? bz + o : bz - 0.4 }, rnd);
      }
    }
  }
  // the haveli's roof: a little domed pavilion (chhatri) as the high point, and a ladder of crates in the square
  const top = roofs[1][2];
  gb.block(top.x, top.h, top.z, 2.2, 0.3, 2.2, 'buff', {});
  for (const [px, pz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) gb.block(top.x + px, top.h + 0.3, top.z + pz, 0.18, 2.0, 0.18, 'buff', { climb: false });
  gb.block(top.x, top.h + 2.3, top.z, 2.4, 0.2, 2.4, 'buff', { collide: false });
  // every other roof gets a water tank, a stair hut or a pavilion, clear of the ways up and the plank ends
  // (the middle of each side)
  const kit = mulberry32(131), KINDS = [['hut', 'tank'], ['tank'], ['chhatri', 'hut', 'tank'], ['hut', 'tank']];
  roofs.flat().forEach((R, i) => {
    if (!R || R === top) return;
    const mids = [{ x: R.x - R.w / 2 + 0.4, z: R.z }, { x: R.x + R.w / 2 - 0.4, z: R.z }, { x: R.x, z: R.z - R.d / 2 + 0.4 }, { x: R.x, z: R.z + R.d / 2 - 0.4 }];
    roofPiece(gb, { ...R, y: R.h }, KINDS[i % KINDS.length], [...pullUps(R, R.faces), ...mids], kit);
  });
  gb.crate(-1.8, 5.5, 0.9); gb.crate(-0.9, 5.9, 0.8, 0.6);
  return { door, roofs };
}
