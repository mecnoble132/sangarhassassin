// The bazaar (STORY.md M1, M2's melon): the cloth market lane, a side lane that doglegs into the
// chowk (square) with the old well and a neem tree, the tea stall in the chowk's north-east corner,
// and a back lane out east. Replaces the Stage 1 test bazaar (chunk B). Mir Bakhsh's tail runs
// cloth shop → up the lane → west lane → chowk → tea stall → east lane (where he drops the list);
// see BAZAAR below for the spots the M1 script uses.
//
//                 north (−z): tall houses at the edge of the play area (city.js)
//   z −151 ┌──────────────────────────── chowk ─────────────────────────┐
//          │   tree            well (0,−139)              tea stall ▣  │── east lane ──┐
//   z −128 └──┐ ┌──────────┐ lane ┌────────────────────────────────────┘  (z −133…−138) │ back lane
//   west lane │ │ shops  ▯ │      │ ▯ shops                                             │ x 34…40
//   x −19…−15 │ └─────┐ ▯ │      │ ▯                                                   │ south to
//   z −112…−115.5 ────┘ ▯ │cloth │ ▯                                                   │ z −88
//                       ▯ │market│ ▯                                                   │
//   z −90 ─────────────── street (city.js) ───────────────────────────────────────────┘
import * as THREE from 'three';
import { PALETTE } from '../data/palette.js';
import { Chunk, Greybox } from './chunks.js';
import { xf, box, lathe } from '../world.js';
import { matFromSet, flat, untextured } from '../render/materials.js';
import { bolt } from '../render/bolts.js';
import { roofPiece, pullUps } from './rooftops.js';
import { ROOF_BEATS } from './bazaar-guards.js';
import { bar, parapet, vigas, chhajja, archPanel, jharokha, matka, sack, charpai } from './dressing.js';
import { Npc } from '../people.js';
import { propMats, NO_CAST, PRINTS, pickCloth, clothCabinet, gaddiProps, hangingLamp, toran, saggingAwning, marketStall, drain, litter } from './bazaar-props.js';
import { mulberry32 } from '../utils.js';
import { climbFace } from './climb-quarter.js';
import { addLamp, bazaarLamps } from './night-lamps.js';
import { shrine } from './bazaar-life.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Where things are, for the M1 script (piece 2) and the townsfolk. */
export const BAZAAR = {
  bounds: { x0: -40, z0: -152, x1: 40, z1: -88 },
  lane: { x0: -3.5, x1: 3.5, z0: -128, z1: -90 },
  clothShop: { x: -3.0, z: -101.25 },              // Mir Bakhsh argues with the merchant here
  westLane: { z0: -115.5, z1: -112, x: -17 },
  chowk: { x0: -22, x1: 22, z0: -151, z1: -128 },
  well: { x: 0, z: -139 },
  teaStall: { x: 15.5, z: -147.5 },
  teaBench: { x: 12.6, z: -143.2 },                 // the charpai where the captain waits
  cover: { x: 9.6, z: -140.4 },                     // crates within 4 m of the bench (eavesdrop)
  eastLane: { z0: -138.5, z1: -133, x0: 22, x1: 34 },
  listDrop: { x: 31.5, z: -135.8 },
  backLane: { x0: 34, x1: 40 },
  climb: { x: 27.5, z: -132.2 },                    // shed + crate up onto the east lane's low roof
};

// silk and cotton for the bolts and the cloth hung out in front of the shops
const SILKS = [0xb8241e, 0xd8861a, 0x2c3c8a, 0x2f6a3a, 0xc85a8a, 0xe2c23a, 0x6a2a6a, 0xe8e0d0, 0x1f7a7a];

function bazaarMats(mats, T) {
  if (mats.silk0) return;
  // hung out in front of the shops: thin cloth, the sun shows through; one mesh for all dyes (render/bolts.js)
  SILKS.forEach((c, i) => { mats['silk' + i] = bolt(T.clothPlain, { color: c, normalScale: 1.1, span: 0.6 }); });
  mats.gaddi = matFromSet(T.clothPlain, { color: 0xeae4d8, normalScale: 0.8, span: 0.8 });
  // plain colours: merged into the chunk's palette mesh (chunks.js, render/materials.js)
  mats.leaf = flat(PALETTE.neem, 0.85);
  mats.turmeric = flat(0xd89a1a, 1);
  mats.chilli = flat(0x9a2214, 1);
  mats.henna = flat(0x4a6a28, 1);
  mats.ember = untextured({ color: 0x1a0a06, roughness: 1, emissive: new THREE.Color(1, 0.35, 0.08), emissiveIntensity: 1.6 });
}

export function buildBazaar(city) {
  const { mats, col } = city;
  bazaarMats(mats, city.game.T);
  propMats(mats, city.game.T);
  const B = city.chunks.add(new Chunk({ id: 'B', name: 'Bazaar', bounds: BAZAAR.bounds }));
  const gb = new Greybox(mats, col, 23);
  gb.noCast = NO_CAST;
  const rnd = mulberry32(57);
  const silk = () => 'silk' + Math.floor(rnd() * SILKS.length);

  // ---------------------------------------------------------------- the cloth market lane
  // shops on both sides: open fronts on a raised gaddi, living rooms above on an overhang
  const westShops = [[-90, -94.5], [-94.5, -99], [-99, -103.5], [-103.5, -108], [-108, -112], [-115.5, -120], [-120, -124], [-124, -128]];
  const eastShops = [[-90, -94.6], [-94.6, -99.2], [-99.2, -103.8], [-103.8, -108.4], [-108.4, -113], [-113, -117.6], [-117.6, -122.2], [-122.2, -128]];
  // each shop's hanging oil lamp is a real (dim) light: all burn in the evening, every other one at night
  const shopLamp = (pos, i) => addLamp(city, pos, new THREE.Vector3(0, -1, 0), { power: 0.4, range: 5.5, flame: false, when: i % 2 ? 'night' : 'dusk' });
  westShops.forEach(([a, b], i) => shopLamp(shop(gb, -3.5, +1, (a + b) / 2, a - b, rnd, silk, i), i));
  eastShops.forEach(([a, b], i) => shopLamp(shop(gb, 3.5, -1, (a + b) / 2, a - b, rnd, silk, i + 3), i + 1));

  // ---------------------------------------------------------------- houses round the lanes
  const houses = [];
  const H = (x0, z0, x1, z1, h, o = {}) => houses.push(townHouse(gb, x0, z0, x1, z1, h, rnd, o));
  // west of the lane: the block south of the west lane, the block north of it, the far west row
  H(-19, -101, -9.5, -90, 7.2, { faces: ['S', 'W'], climb: ['S'] });
  H(-19, -112, -9.5, -101, 6.4, { faces: ['N', 'W'], climb: ['N'] });
  H(-15, -128, -9.5, -115.5, 5.6, { faces: ['S', 'W', 'N'], climb: ['N', 'W', 'S'] });
  H(-28, -112, -19, -90, 6.8, { faces: ['E', 'S'], climb: ['S'] });
  H(-28, -128, -19, -112, 5.2, { faces: ['E', 'N'], climb: ['E'] }); // its north side is mostly behind the next house
  H(-40, -110, -28, -90, 7.6, {});
  H(-40, -128, -28, -110, 6.0, {});
  H(-40, -151, -22, -128, 6.6, { faces: ['E', 'S'], climb: ['E'], cols: [-10, -1.5, 7.5] }); // clear of the stalls
  // east of the lane
  H(9.5, -104, 22, -90, 7.0, { faces: ['S'], climb: ['S'] });
  H(9.5, -128, 22, -104, 6.2, { faces: ['N'], climb: ['N'] });
  H(22, -110, 34, -90, 6.6, { faces: ['E'], climb: ['E'] });
  H(22, -128, 34, -110, 5.8, { faces: ['E'], climb: ['E'] });
  // the chowk's east side, either side of the east lane; the low one south of it is the climb out
  H(22, -133, 34, -128, 3.4, { faces: ['N', 'W'], climbable: true });
  H(22, -151, 34, -138.5, 6.0, { faces: ['S', 'W'], climb: ['S', 'W'] });
  H(34, -151, 40, -138.5, 6.4, {});
  furnishRoofs(gb, houses);
  // the way up: a lean-to shed against the low house, a crate to reach it
  gb.shed(BAZAAR.climb.x, BAZAAR.climb.z, 2.2, 1.4, 1.7);
  gb.crate(BAZAAR.climb.x + 1.7, BAZAAR.climb.z - 0.6, 0.95);
  sack(gb, BAZAAR.climb.x - 1.6, BAZAAR.climb.z - 0.5, 0.3, 1);

  // ---------------------------------------------------------------- the chowk
  // the old well: a round stone kerb with a wooden frame and a pulley
  const cz = BAZAAR.well.z;
  gb.B.add('buff', lathe([[1.75, 0], [1.75, 0.85], [1.55, 0.85], [1.55, 0.2], [0.01, 0.2]], 20).translate(0, 0, cz), 'keep');
  gb.col.addCyl(0, cz, 1.75, 0, 0.85, { surface: 'stone' });
  gb.B.add('dark', new THREE.CircleGeometry(1.5, 20).rotateX(-Math.PI / 2).translate(0, 0.25, cz));
  // the well's frame: the posts and the crossbar are solid (thin: they don't hide Azar from the guards)
  for (const sx of [-1, 1]) { gb.block(sx * 1.6, 0.85, cz, 0.16, 2.1, 0.16, 'woodDark', { collide: false }); gb.col.addBox(sx * 1.6, cz, 0.08, 0.08, 0.85, 2.95, 0, { sight: false, climb: false, surface: 'wood' }); }
  gb.block(0, 2.9, cz, 3.5, 0.14, 0.14, 'woodDark', { collide: false });
  gb.col.addBox(0, cz, 1.75, 0.07, 2.9, 3.04, 0, { sight: false, climb: false, surface: 'wood' });
  gb.B.add('woodDark', new THREE.CylinderGeometry(0.16, 0.16, 0.08, 12).rotateX(Math.PI / 2).translate(0, 2.72, cz));
  bar(gb, 'rope', V3(0.16, 2.72, cz), V3(0.16, 1.2, cz), 0.01);
  gb.B.add('iron', lathe([[0.02, 0], [0.13, 0.02], [0.15, 0.2], [0.16, 0.24]], 10).translate(0.16, 0.95, cz), 'keep');
  matka(gb, 2.2, cz + 0.6, 1); matka(gb, 2.5, cz + 0.2, 0.85);

  // a neem tree in the west of the chowk, with a raised platform round its trunk (a step up)
  neem(gb, -12, -144);

  // market stalls along the chowk's south side: fruit, spices, pots
  const goods = ['fruit', 'spice', 'pots', 'veg', 'fruit'];
  [[-11.5, -130.6], [-6.2, -130.6], [7.0, -130.6], [12.4, -130.6], [17.6, -130.6]].forEach(([x, z], i) => marketStall(gb, x, z, Math.PI, goods[i], rnd, [{}, { parasol: true }, { rise: 0.35 }, { rise: -0.2 }, {}][i]));
  // and two on the west side, facing east
  [[-19.4, -136], [-19.4, -146]].forEach(([x, z], i) => marketStall(gb, x, z, Math.PI / 2, i ? 'pots' : 'veg', rnd, i ? { rise: 0.3 } : { parasol: true }));

  // lean-to stalls along the chowk's north side, against the tall houses, with sacks and a charpai between them
  [[-15, -149.4], [-4.5, -149.4], [2.2, -149.4], [8.6, -149.4]].forEach(([x, z], i) => marketStall(gb, x, z, 0, ['pots', 'spice', 'fruit', 'veg'][i], rnd, [{ rise: -0.15 }, {}, { parasol: true }, { rise: 0.25 }][i]));
  for (const [x, z, y] of [[-10.2, -149.8, 0], [-9.6, -149.2, 0], [-9.9, -149.5, 0.5], [5.4, -150, 0]]) sack(gb, x, z, rnd() * 3, 0.95, y);
  charpai(gb, -0.8, -148.6, 0.05);

  // the tall houses closing the chowk to the north (city.js, the edge of the play area) get a face onto
  // it: street doors under little eaves, jharokhas above, beam ends under a cornice
  const N = { z: -156, d: 8 };                         // their row: centre z −156, 8 m deep (front z −152)
  for (const x of [-11, 19.8]) { gb.doorway(x, N.z, 2, N.d, 'S', 0); chhajja(gb, x, N.z, 2, N.d, 'S', 0, 2.6, 1.6); }
  for (const x of [-18, -6.5, 4.2, 16.2]) jharokha(gb, x, N.z, 3, N.d, 'S', 0, 4.4);
  for (const x of [-1, 8.4, -13]) { gb.window(x, N.z, 2, N.d, 'S', 0, 2.3); }
  gb.B.add('buff', box(44, 0.22, 0.35).translate(0, 7.1, -151.85));
  vigas(gb, 0, N.z, 44, N.d, 'S', 6.85);

  // ---------------------------------------------------------------- the tea stall (north-east corner)
  teaStall(gb, BAZAAR.teaStall.x, BAZAAR.teaStall.z);
  charpai(gb, BAZAAR.teaBench.x, BAZAAR.teaBench.z, Math.PI / 2);
  charpai(gb, 17.6, -142.4, 0.1);
  // cover close to the bench: crates and sacks (crouch behind them, about 3 m from the bench)
  gb.crate(BAZAAR.cover.x, BAZAAR.cover.z, 1.0, 0.95);
  gb.crate(BAZAAR.cover.x - 0.2, BAZAAR.cover.z + 1.05, 0.9, 0.8);
  sack(gb, BAZAAR.cover.x + 0.9, BAZAAR.cover.z + 0.4, 0.4, 1); sack(gb, BAZAAR.cover.x + 0.7, BAZAAR.cover.z + 1.2, 1.2, 0.9);
  // a handcart left by the east lane
  handcart(gb, 20.2, -137.0, 0.4);

  // ---------------------------------------------------------------- the east lane and the back lane
  // a few things in the lanes so they read as used: pots, sacks, a charpai stood on end
  sack(gb, 26.5, -137.6, 0.2, 1); sack(gb, 27.2, -137.9, 1.4, 0.85); matka(gb, 33.1, -137.8, 1);
  for (const [x, z] of [[36.2, -120], [38.6, -104], [36.6, -95]]) gb.crate(x, z, 0.9);
  // the cloth lane's mouth onto the street: a carved gateway (two piers and a beam)
  for (const sx of [-1, 1]) {
    gb.block(sx * 3.9, 0, -89.6, 0.8, 4.6, 0.8, 'sand', { far: 0x9a6a52 });
    gb.B.add('buff', box(1.0, 0.25, 1.0).translate(sx * 3.9, 4.6, -89.6));
    gb.col.addBox(sx * 3.9, -89.6, 0.5, 0.5, 4.475, 4.725, 0, {}); // the pier's cap
  }
  // the beam (solid from the caps up, so nothing passes through the gap under it) and the merlons on it:
  // all solid, and you can stand on the beam between the merlons
  gb.block(0, 4.85, -89.6, 8.6, 0.7, 0.7, 'sand', { collide: false, far: 0x9a6a52 });
  gb.col.addBox(0, -89.6, 4.3, 0.35, 4.725, 5.55, 0, {});
  for (let i = 0; i < 9; i++) {
    gb.B.add('buff', box(0.5, 0.45, 0.4).translate(-3.6 + i * 0.9, 5.75, -89.6));
    gb.col.addBox(-3.6 + i * 0.9, -89.6, 0.25, 0.2, 5.525, 5.975, 0, {});
  }

  // the lane's drains, and the petals, leaves, straw and scraps that collect underfoot
  drain(gb, -3.1, -90.4, -127.8); drain(gb, 3.1, -90.4, -127.8);
  litter(gb, -3, -127, 3, -91, 260, rnd);
  litter(gb, -21, -150, 21, -129, 320, rnd);
  litter(gb, -18.5, -127, -15.5, -113, 50, rnd);

  bazaarLamps(city, gb); // wall torches for the evening and night (night-lamps.js)
  // shrines where the lanes turn: the two walls of the west lane's mouth, the chowk side of it, the east lane
  shrine(city, gb, -12.25, -115.5, 1);
  shrine(city, gb, -12.25, -128, -1);
  shrine(city, gb, 26.2, -138.5, 1);
  gb.flushInto(B);
  city.bazaar = B;
  return B;
}

// ------------------------------------------------------------------ pieces

/**
 * A cloth shop facing the lane. frontX: the lane edge; dir: +1 if the lane is towards +x (a west-side
 * shop), −1 for the east side. zc, wz: the shop's middle and width along the lane.
 */
function shop(gb, frontX, dir, zc, wz, rnd, silk, i) {
  const D = 6, rec = 1.9, H = 6.2 + (i % 3) * 0.5, floor1 = 3.1;
  const xBack = frontX - dir * D, xRec = frontX - dir * rec;
  const X = (a, b) => [(a + b) / 2, Math.abs(a - b)];
  const mat = i % 2 ? 'sand' : 'buff';
  const [bx, bw] = X(xBack, xRec);
  gb.block(bx, 0, zc, bw, H, wz - 0.02, mat, { far: 0x9a6a52, farWin: true });
  const [ox, ow] = X(xRec, frontX);
  gb.block(ox, floor1, zc, ow, H - floor1, wz - 0.02, mat, { far: 0x9a6a52 });
  gb.farBox(ox, 0, zc, ow * 0.6, floor1, wz - 0.4, 0x4a3226);               // the dark shop mouth, far
  const face = dir > 0 ? 'E' : 'W';
  // the gaddi: a raised platform under a white sheet, with a stone step up from the lane
  gb.block(xRec + dir * (rec - 0.25) / 2, 0, zc, rec - 0.25, 0.55, wz - 0.3, 'buff', { surface: 'stone' });
  gb.B.add('gaddi', box(rec - 0.45, 0.06, wz - 0.5).translate(xRec + dir * (rec - 0.25) / 2, 0.58, zc));
  gb.block(frontX - dir * 0.065, 0, zc, 0.37, 0.24, wz - 1.2, 'sand', { surface: 'stone' });
  // inside: a pigeon-hole cabinet of folded and rolled cloth, the shopkeeper's things on the gaddi
  clothCabinet(gb, xRec, dir, zc, wz, 0.61, rnd);
  gaddiProps(gb, xRec, dir, zc, wz, 0.61, rnd);
  // lengths opened out for a customer, one half-unrolled over the edge
  for (let k = 0; k < 2; k++) gb.B.add(pickCloth(rnd), box(0.7, 0.02, 0.55).rotateY(rnd() * 0.5).translate(frontX - dir * (0.75 + k * 0.1), 0.63 + k * 0.025, zc - 0.6 + k * 0.9));
  if (rnd() < 0.6) {
    const g = new THREE.PlaneGeometry(0.6, 0.5, 1, 4), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) { const yy = p.getY(v) + 0.25; p.setXYZ(v, p.getX(v), 0.6 - Math.max(0, yy - 0.12) * 1.0, Math.min(yy, 0.12) * 1.0); }
    g.computeVertexNormals();
    g.rotateY(dir > 0 ? Math.PI / 2 : -Math.PI / 2).translate(frontX - dir * 0.32, 0.03, zc + 0.5);
    gb.B.add(pickCloth(rnd), g);
  }
  const lamp = hangingLamp(gb, xRec + dir * 1.0, floor1 - 0.05, zc + (rnd() - 0.5) * 0.8);
  // masonry side walls make each shop a niche (and close the end shops off from the chowk and lanes),
  // a beam under the overhang carried on carved, stepped brackets
  const [sx, sw] = X(xRec, frontX);
  for (const s of [-1, 1]) {
    gb.block(sx, 0, zc + s * (wz / 2 - 0.13), sw, floor1, 0.26, mat, { climb: false });
    for (let k = 0; k < 3; k++) gb.B.add('buff', box(0.22 + k * 0.12, 0.12, 0.3).translate(frontX - dir * (0.05 + (2 - k) * 0.06) + dir * 0.0, floor1 - 0.5 + k * 0.12, zc + s * (wz / 2 - 0.13)));
  }
  gb.B.add('woodDark', box(0.16, 0.18, wz).translate(frontX - dir * 0.1, floor1 - 0.09, zc));
  // a cusped stone arch across the shop front, low enough to show under the sign boards and awnings
  gb.B.add(mat, archPanel(wz - 0.5, floor1 - 1.45, 0.7, floor1 - 0.18, { cusps: 9, cusp: 0.13, depth: 0.14 }).rotateY(Math.PI / 2).translate(frontX - dir * 0.1, 0, zc));
  // a marigold toran across most shop fronts
  if (rnd() < 0.7) toran(gb, V3(frontX - dir * 0.04, floor1 - 0.2, zc - wz / 2 + 0.3), V3(frontX - dir * 0.04, floor1 - 0.2, zc + wz / 2 - 0.3), 0.12, rnd);
  // cloth hung out from a pole along the front: long lengths, gently bowed, mostly prints
  // (not on the climbable fronts, i odd: the body hanging from the sign board would go through it)
  const pole = frontX + dir * 0.15, hung = i % 2 === 0;
  if (hung) bar(gb, 'woodDark', V3(pole, floor1 - 0.3, zc - wz / 2 + 0.25), V3(pole, floor1 - 0.3, zc + wz / 2 - 0.25), 0.025, true);
  const nh = 3 + Math.floor(rnd() * 3);
  for (let k = 0; k < nh; k++) {
    const z = zc - wz / 2 + 0.6 + (k + rnd() * 0.3) * ((wz - 1.2) / nh);
    const len = 1.2 + rnd() * 0.9, w = 0.4 + rnd() * 0.25;
    const g = new THREE.PlaneGeometry(w, len, 2, 8);
    const p = g.attributes.position;
    // folded over the pole at the top, bellied and a little twisted below
    for (let v = 0; v < p.count; v++) {
      const yy = p.getY(v), u = yy / len + 0.5, xx = p.getX(v);
      p.setXYZ(v, xx * (1 - (1 - u) * 0.08), yy, Math.sin(u * Math.PI) * 0.06 + xx * (1 - u) * 0.25 * (k % 2 ? 1 : -1) * 0.3);
    }
    g.computeVertexNormals();
    g.rotateY(Math.PI / 2 + (rnd() - 0.5) * 0.3).translate(pole + dir * 0.03, floor1 - 0.3 - len / 2, z);
    const m = rnd() < 0.75 ? PRINTS[Math.floor(rnd() * PRINTS.length)] : pickCloth(rnd);
    // (a small swing: they hang close to the shop front)
    if (hung) gb.B.add(m, g).userData.hang = { top: floor1 - 0.3, len, amp: 0.45 };
  }
  // half the shops put a sagging printed awning out over the lane, on two struts
  if (i % 2 === 0) {
    saggingAwning(gb, PRINTS[Math.floor(rnd() * PRINTS.length)], frontX - dir * 0.02, floor1 - 0.05, frontX + dir * 1.2, floor1 - 0.45, zc - wz / 2 + 0.2, zc + wz / 2 - 0.2);
    for (const s of [-1, 1]) bar(gb, 'woodDark', V3(frontX + dir * 1.2, floor1 - 0.46, zc + s * (wz / 2 - 0.25)), V3(frontX + dir * 0.05, floor1 - 1.1, zc + s * (wz / 2 - 0.25)), 0.025, true);
  }
  // the upper floor: windows, a jharokha on every other house, beam ends and a parapet
  const zLen = wz - 0.02;
  vigas(gb, ox, zc, ow, zLen, face, floor1 - 0.05, { from: -0.4, to: 0.4 });
  if (i % 2 === 1) {
    // no awning: a climbable front (climb-quarter.js). A painted sign board hung under the overhang on
    // two straps is the first hold (a standing jump from the lane reaches it), then sills either side of
    // the jharokha and the cornice; the shop roofs join up with the houses behind
    jharokha(gb, ox, zc, ow, zLen, face, 0, floor1 + 0.9);
    const SIGN = 2.55;
    climbFace(gb, ox, zc, ow, zLen, face, H, { first: SIGN, firstBand: true, cols: [-wz * 0.31, wz * 0.31], windows: false });
    for (const s of [-1, 1]) gb.B.add('woodDark', box(0.06, floor1 - SIGN + 0.05, 0.06).translate(frontX + dir * 0.11, (floor1 + SIGN) / 2, zc + s * (wz / 2 - 0.3)));
    return lamp;
  }
  gb.window(ox, zc, ow, zLen, face, -wz * 0.22, floor1 + 1.5); gb.window(ox, zc, ow, zLen, face, wz * 0.22, floor1 + 1.5);
  if (H - floor1 > 3) chhajja(gb, ox, zc, ow, zLen, face, 0, H - 0.6, wz - 0.6);
  parapet(gb, frontX, zc - wz / 2 + 0.05, frontX, zc + wz / 2 - 0.05, H, { collide: false });
  return lamp;
}

/** A house filling a rectangle; faces: sides that look onto a lane get parapets, beams, balconies. */
// climb: open faces (on a lane, the street or the chowk) with holds to climb (climb-quarter.js climbFace);
// those houses' roofs can be walked on. faces: N = the z0 side, S = z1, W = x0, E = x1.
function townHouse(gb, x0, z0, x1, z1, h, rnd, { faces = [], climbable = false, climb = [], cols } = {}) {
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
  if (climb.length) climbable = true;
  gb.house(x, z, w, d, h, { mat: rnd() < 0.55 ? 'sand' : 'buff', climb: climbable });
  const holds = {};
  for (const f of faces) {
    if (climb.includes(f)) { holds[f] = climbFace(gb, x, z, w, d, f, h, { cols }); continue; }
    const edge = { N: [x0, z0 + 0.12, x1, z0 + 0.12], S: [x0, z1 - 0.12, x1, z1 - 0.12], W: [x0 + 0.12, z0, x0 + 0.12, z1], E: [x1 - 0.12, z0, x1 - 0.12, z1] }[f];
    parapet(gb, ...edge, h, { collide: climbable });
    vigas(gb, x, z, w, d, f, h - 0.32);
    const along = (f === 'N' || f === 'S' ? w : d);
    if (h > 5 && along > 6 && rnd() < 0.7) jharokha(gb, x, z, w, d, f, (rnd() - 0.5) * (along - 4), h - 3.2);
    if (rnd() < 0.6) chhajja(gb, x, z, w, d, f, (rnd() - 0.5) * (along - 3), 2.6, 1.4);
  }
  return { x, z, w, d, y: h, holds };
}

/** A water tank, stair hut or pavilion on each house roof, off the lookouts' beats and the ways up. */
function furnishRoofs(gb, houses) {
  const beats = ROOF_BEATS.flatMap(({ route }) => route.map((p, i) => {
    const q = route[(i + 1) % route.length];
    return { x: p.x, z: p.z, x1: q.x, z1: q.z };
  }));
  const kit = mulberry32(139), KINDS = [['hut', 'tank'], ['tank'], ['chhatri', 'tank']];
  houses.forEach((R, i) => {
    const up = [{ x: BAZAAR.climb.x, z: R.z - R.d / 2 + 0.5 }, { x: BAZAAR.climb.x, z: R.z + R.d / 2 - 0.5 }]; // over the shed
    const keep = [...pullUps(R, R.holds), ...beats, ...up];
    // the big roofs take two or three
    for (let n = 0, m = Math.min(3, Math.ceil(R.w * R.d / 100)); n < m; n++) roofPiece(gb, R, KINDS[(i + n) % KINDS.length], keep, kit);
  });
}

/** A neem tree on a round platform (chabutra). */
function neem(gb, x, z) {
  gb.B.add('buff', lathe([[2.0, 0], [2.0, 0.5], [0.01, 0.5]], 18).translate(x, 0, z), 'keep');
  gb.col.addCyl(x, z, 2.0, 0, 0.5, { surface: 'stone' });
  // trunk: two leaning, tapering limbs
  const r = mulberry32(9);
  const limb = (a, b, r0, r1) => {
    const d = b.clone().sub(a), len = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, len, 7);
    g.translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z);
    gb.B.add('woodDark', g);
  };
  const fork = V3(x + 0.2, 2.8, z - 0.1);
  limb(V3(x, 0.4, z), fork, 0.28, 0.2);
  gb.col.addCyl(x, z, 0.3, 0.5, 2.6, {});
  for (const [dx, dy, dz] of [[-1.6, 2.2, 0.6], [1.5, 2.6, -0.9], [0.3, 3.0, 1.6], [0.2, 2.4, -1.8]]) limb(fork, V3(fork.x + dx, fork.y + dy, fork.z + dz), 0.17, 0.08);
  // crown: clusters of small leaves (no textures or alpha test: each leaf is a small diamond, drawn both ways)
  for (let i = 0; i < 11; i++) {
    const a = r() * Math.PI * 2, rr = 1.2 + r() * 2.4, R = 1.3 + r() * 0.9;
    gb.B.add('leaf', leafClump(r, R, 110).translate(x + Math.cos(a) * rr, 4.6 + r() * 1.6 - rr * 0.25, z + Math.sin(a) * rr), 'keep');
  }
}

/**
 * A clump of leaves filling a flattened ball of radius R. Their normals point out from the clump's middle
 * (with a little scatter), so it is lit as one soft mass with a speckle rather than as flat cards.
 */
function leafClump(r, R, n) {
  const pos = [], nor = [];
  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    d.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    c.copy(d).multiplyScalar(R * (0.62 + r() * 0.42)); c.y *= 0.7;
    u.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(d).normalize();
    v.copy(d).cross(u).addScaledVector(d, (r() - 0.5) * 0.8).normalize();
    const L = 0.2 + r() * 0.14, W = L * 0.45;
    const p = [c.clone().addScaledVector(u, -L), c.clone().addScaledVector(v, -W), c.clone().addScaledVector(u, L), c.clone().addScaledVector(v, W)];
    nn.copy(d).add(v.set(r() - 0.5, r() * 0.6, r() - 0.5)).normalize();
    for (const k of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) { pos.push(p[k].x, p[k].y, p[k].z); nor.push(nn.x, nn.y, nn.z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  return g;
}

/** The tea stall: a thatch-roofed lean-to with a clay stove, a big kettle, cups and a bench. */
function teaStall(gb, x, z) {
  // platform and roof on four posts
  gb.block(x, 0, z, 4.2, 0.35, 3.0, 'buff', { surface: 'stone' });
  for (const [dx, dz] of [[-2, -1.4], [2, -1.4], [-2, 1.4], [2, 1.4]]) {
    gb.B.add('woodDark', box(0.12, 2.7, 0.12).translate(x + dx, 0.35 + 1.35, z + dz));
    gb.col.addBox(x + dx, z + dz, 0.07, 0.07, 0, 3, 0, { climb: false, sight: false });
  }
  // a thick thatch on a frame of poles, sloping down to the front, its straw ragged at the edges
  const roof = box(4.8, 0.28, 3.8); roof.rotateX(0.16).translate(x, 3.1, z + 0.2);
  gb.B.add('hay', roof);
  for (let k = 0; k < 60; k++) {
    const u = (k + 0.5) / 60, ex = x - 2.4 + u * 4.8, front = k % 2;
    const ez = z + 0.2 + (front ? 1.9 : -1.9), ey = 3.1 - (front ? 1 : -1) * 1.9 * Math.sin(0.16) - 0.1;
    gb.B.add('hay', new THREE.ConeGeometry(0.06, 0.22 + ((k * 7) % 5) * 0.03, 4).rotateX(Math.PI).translate(ex, ey - 0.1, ez));
  }
  for (const dz of [-1.4, 0, 1.4]) bar(gb, 'woodDark', V3(x - 2.4, 3.0 - dz * Math.sin(0.16), z + 0.2 + dz), V3(x + 2.4, 3.0 - dz * Math.sin(0.16), z + 0.2 + dz), 0.05, true);
  // a hanging lamp, a printed cloth hung against the back to keep the dust off
  hangingLamp(gb, x + 0.6, 2.85, z);
  const back = new THREE.PlaneGeometry(4.0, 1.6, 4, 2); back.translate(x, 1.35, z - 1.45);
  gb.B.add('ajrakhMadder', back);
  // the clay chulha with glowing coals, a big brass kettle on it, a smaller pot beside
  gb.block(x - 0.6, 0.35, z - 0.7, 1.0, 0.6, 0.7, 'clay', { surface: 'stone' });
  gb.B.add('ember', box(0.5, 0.05, 0.3).translate(x - 0.6, 0.96, z - 0.7));
  gb.B.add('brass', lathe([[0.02, 0], [0.2, 0.02], [0.24, 0.14], [0.2, 0.28], [0.08, 0.36], [0.06, 0.42], [0.09, 0.44]], 14).translate(x - 0.6, 0.97, z - 0.7), 'keep');
  gb.B.add('brass', new THREE.CylinderGeometry(0.025, 0.03, 0.3, 6).rotateZ(-0.9).translate(x - 0.36, 1.18, z - 0.7));
  gb.B.add('iron', lathe([[0.02, 0], [0.13, 0.02], [0.14, 0.15], [0.15, 0.17]], 10).translate(x + 0.1, 0.35, z - 0.9), 'keep');
  // a plank counter with clay cups (kulhads), and a stack of them
  gb.B.add('wood', box(2.2, 0.06, 0.5).translate(x + 0.4, 1.0, z + 0.9));
  for (const s of [-1, 1]) gb.B.add('woodDark', box(0.08, 0.65, 0.08).translate(x + 0.4 + s, 0.68, z + 0.9));
  for (let k = 0; k < 7; k++) gb.B.add('pot', lathe([[0.02, 0], [0.035, 0.005], [0.045, 0.08], [0.048, 0.085]], 8).translate(x - 0.4 + k * 0.22, 1.03, z + 0.85 + (k % 2) * 0.1), 'keep');
  for (let k = 0; k < 5; k++) gb.B.add('pot', lathe([[0.02, 0], [0.035, 0.005], [0.045, 0.08], [0.048, 0.085]], 8).translate(x + 1.3, 1.03 + k * 0.07, z + 0.85), 'keep');
  // sacks of tea and sugar, water pots
  sack(gb, x + 1.5, z - 0.9, 0.3, 0.8, 0.35); sack(gb, x + 1.0, z - 1.1, 1.1, 0.7, 0.35);
  matka(gb, x - 1.6, z + 0.6, 1, 0.35); matka(gb, x - 1.6, z + 0.1, 0.9, 0.35);
}

/** A two-wheeled handcart, tipped forward onto its shafts. */
function handcart(gb, x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const bed = box(1.3, 0.08, 1.9); bed.rotateX(-0.12).rotateY(yaw).translate(x, 0.72, z);
  gb.B.add('wood', bed);
  for (const sx of [-1, 1]) {
    const [wx, wz] = at(sx * 0.75, 0.2);
    gb.B.add('woodDark', new THREE.TorusGeometry(0.55, 0.05, 6, 16).rotateY(Math.PI / 2 + yaw).translate(wx, 0.56, wz));
    const [ax, az] = at(sx * 0.45, -0.9), [bx, bz] = at(sx * 0.45, -2.3);
    bar(gb, 'woodDark', V3(ax, 0.68, az), V3(bx, 0.05, bz), 0.05);
  }
  gb.col.addBox(x, z, 0.75, 1.0, 0, 1.0, yaw, { surface: 'wood' });
  sack(gb, ...at(0.2, 0.3), 0.5, 0.85, 0.78);
}

// ------------------------------------------------------------------ townsfolk

// clothes for the people of the bazaar: plain kurtas and coats, turbans, women's dupattas
const MAN = { armour: false, shield: false, sword: false, spear: false, turban: true, coat: true, veil: false };
const WOMAN = { armour: false, shield: false, sword: false, spear: false, turban: false, coat: false, longSkirt: true, veil: false, beard: false };
const FOLK = [
  { outfit: { ...MAN }, colors: { coat: 0xe6dcc6, turban: 0xd0a040, robe: 0xe6dcc6, trousers: 0xd8d0c0 } },
  { outfit: { ...MAN, coat: false }, colors: { robe: 0x7a5a3a, turban: 0xb83020, trousers: 0x5a4a3a } },
  { outfit: { ...MAN }, colors: { coat: 0x3a4a6a, turban: 0xeae0cc, robe: 0xdad0bc, trousers: 0xcfc6b4 } },
  { outfit: { ...WOMAN, scarf: 0x2f6a3a }, colors: { robe: 0xc87a2a, veil: 0x2f6a3a, trousers: 0x6a2a18 }, scale: 0.92, slim: true },
  { outfit: { ...WOMAN, scarf: 0x8a2a5a }, colors: { robe: 0x2c3c8a, veil: 0x8a2a5a, trousers: 0x2a2c3a }, scale: 0.9, slim: true },
  { outfit: { ...MAN, coat: false }, colors: { robe: 0xd8d0be, turban: 0xe8e0d0, trousers: 0xd8d0c0 } },
];

/**
 * People of the bazaar: shopkeepers at their shops and the tea stall, and shoppers walking loops
 * through the lane and the chowk. They only update while the bazaar chunk is detailed.
 */
export function addTownsfolk(city) {
  const { game, scene } = city;
  const B = city.bazaar;
  const people = [];
  const mk = (i, name, x, z, yaw) => {
    const f = FOLK[i % FOLK.length];
    const n = new Npc(game, scene, { outfit: f.outfit, colors: f.colors, scale: f.scale ?? 1, slim: f.slim, pos: [x, 0, z], yaw, name, drawDist: 36 }); // about 30k triangles each: keep the crowd's cost down
    people.push(n);
    return n;
  };
  // shopkeepers: standing at their shop fronts (the cloth merchant is Mir Bakhsh's, piece 2)
  const keepers = [
    mk(0, 'clothMerchant', BAZAAR.clothShop.x + 0.2, BAZAAR.clothShop.z, Math.PI / 2),
    mk(5, 'silkSeller', 3.1, -110.7, -Math.PI / 2),
    mk(2, 'chaiwala', BAZAAR.teaStall.x + 0.8, BAZAAR.teaStall.z - 0.3, 0),
    mk(1, 'spiceSeller', -6.2, -129.6, Math.PI),
  ];
  keepers[2].pos.y = 0.35; // on the tea stall's platform
  for (const k of keepers) col(city, k);
  // shoppers: loops through the lane and the chowk, each starting at a different point
  const loops = [
    [[-1.2, -92], [-1.0, -108], [0, -122], [4, -132], [10, -136], [4, -134], [0, -124], [0.1, -104], [0, -92]],
    [[-0.2, -94], [0, -112], [-6, -113.8], [-17, -113.8], [-17, -126], [-12, -133], [-3, -134], [-1.5, -122], [-0.2, -94]],
    [[-8, -136], [-4, -146], [6, -147], [7, -138], [3, -133], [-8, -136]],
    [[14, -134], [6, -136], [0, -135.8], [-6, -140], [-15, -134], [-6, -133], [14, -134]],
  ];
  const shoppers = loops.map((path, i) => {
    const n = mk(i + 1 + (i > 1 ? 2 : 0), 'shopper' + i, path[0][0], path[0][1], 0);
    n.loop = { path, k: 0, speed: 0.95 + i * 0.07, wait: i * 2.3 };
    return n;
  });
  const rr = mulberry32(3);
  B.update = (dt, t) => {
    // shoppers walk their loops in game time; now and then they stop for a few seconds' chat
    for (const n of shoppers) {
      const L = n.loop;
      if (n.moving || n.panic || n.gone || n.called) continue; // called: over at the tea stall (bazaar-life.js) // fled (bazaar-unrest.js): no more shopping today
      if (L.wait > 0) { L.wait -= dt; if (L.wait <= 0) n.gesture = null; continue; }
      if (L.started && rr() < 0.3) { L.wait = 1.5 + rr() * 2.5; n.gesture = 'talk'; L.started = false; continue; }
      L.k = (L.k + 1) % L.path.length;
      n.walkTo([L.path[L.k]], L.speed);
      L.started = true;
    }
    for (const n of people) n.update(dt, t);
    if (!keepers[0].panic) keepers[0].gesture = Math.sin(t * 0.5) > 0.3 ? 'talk' : null;
  };
  // hidden while the bazaar is far (and not updating)
  const setState = B.setState.bind(B);
  B.setState = (s) => { const r = setState(s); for (const n of people) n.visible = B.state === 'detail' && !n.gone; return r; }; // gone: fled from a spree (bazaar-unrest.js)
  for (const n of people) n.visible = B.state === 'detail';
  city.townsfolk = { people, keepers, shoppers };
  return city.townsfolk;
}

function col(city, n) { city.col.addCyl(n.pos.x, n.pos.z, 0.3, 0, 1.7, {}); }
