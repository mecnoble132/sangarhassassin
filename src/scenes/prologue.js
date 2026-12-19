// Prologue, "Into Sangarh" (STORY.md). Part of the one city scene: the caravan camp outside the
// south gate, the gate, the dark alley inside, two rooftops and the pigeon loft.
//
//   camp (outside, z 54…96)  →  Lakshmi Bai's cart  →  gate search (hold C)  →  alley  →
//   low wall  →  two roofs (planks)  →  pigeon loft door  →  loft interior (scenes/loft.js)
//
// Objective steps (src/data/objectives.js, prologue): talk_nur, cart, gate, alley, loft.
// Mid-mission progress isn't saved (objectives.js): after a reload the Prologue starts at the camp.
import * as THREE from 'three';
import { makeSpiceCart, makeFlame } from './figures.js';
import { flat, toPalette } from '../render/materials.js';
import { makeCamelRealistic } from '../animals.js';
import { Campfire } from '../campfire.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bastion, gateFacade, parapet, vigas, chhajja, jharokha, ridgeTent, shamiana, matka, sack, woodpile, charpai, hay, tripodPot, hitchRail, bar } from './dressing.js';
import { pigeonTower, roofPiece } from './rooftops.js';
import { Npc, OUTFITS } from '../people.js';
import { clamp, damp, dampAngle, lerp, mulberry32 } from '../utils.js';
import { PALETTE } from '../data/palette.js';

const smooth = (x) => x * x * (3 - 2 * x);

const GATE_Z = 52;            // middle of the south wall
const GATE_HALF = 3;          // the gateway is 6 m wide
const CART_SPEED = 1.7;       // m/s
const STILL_NEEDED = 3.5;     // seconds of holding C while the guard searches
const MOVED = 0.35;            // under the sacks: more look/walk input than this is moving
const FIDGETS_TO_BE_FOUND = 3; // moving while the spear goes in this many times: found

// Where the cart goes: camp -> the gate (stop) -> inside -> the alley (stop). [x, z]
const ROUTE_IN = [[-3, 77], [-2.2, 70], [-0.6, 63], [0, 58.6]];
const ROUTE_ALLEY = [[0, 58.6], [0, 53], [0, 50.2], [-1.0, 49.2], [-5.0, 48.9]];
const CART_PARKED_CAMP = { x: -3, z: 77, yaw: 0.1 };
const CART_PARKED_ALLEY = { x: -5.0, z: 48.9, yaw: Math.PI / 2 }; // facing west, along the alley

export const PROLOGUE_SPAWN = { pos: new THREE.Vector3(3.6, 0, 88.5), yaw: 0.2 };

// ------------------------------------------------------------------ geometry

/** The south gate: two towers, the arch over the gateway, gate torches and the two gate leaves. */
export function buildGatehouse(gb, scene, torches) {
  // round bastions with domed kiosks either side of the gate
  // (centred out in front of the wall, so they don't bulge into the alley inside)
  for (const sx of [-1, 1]) bastion(gb, sx * 5.5, GATE_Z + 1.3, 2.3, 11.5);
  gb.block(0, 5, GATE_Z, 6.2, 4, 1.6, 'sand', { climb: false });
  // the arched gateway facades, outside and in
  gateFacade(gb, GATE_Z + 0.8, 1);
  gateFacade(gb, GATE_Z - 0.8, -1, { top: 9.6 });
  // the south wall's outer face: a moulded plinth, a string course and arrow slits
  for (const [x0, x1] of [[-40.8, -7.9], [7.9, 40.8]]) {
    const cx = (x0 + x1) / 2, w = x1 - x0;
    gb.B.add('buff', new THREE.BoxGeometry(w, 0.7, 0.3).translate(cx, 0.35, GATE_Z + 0.95));
    gb.B.add('buff', new THREE.BoxGeometry(w, 0.22, 0.16).translate(cx, 8.1, GATE_Z + 0.88));
    for (let x = x0 + 1.8; x < x1 - 1; x += 3.6) gb.B.add('dark', new THREE.BoxGeometry(0.14, 0.95, 0.06).translate(x, 6.6, GATE_Z + 0.81));
  }
  // The shut gate. While it stands open (before the ride) this collider is off: the guards themselves
  // stop Azar (Prologue.gateWatch). The script turns it on once the leaves close. (sight: false, so light
  // and eyes pass through)
  const gateCol = gb.col.addBox(0, GATE_Z, GATE_HALF, 0.8, 0, 5, 0, { climb: false, sight: false });

  // torches on the outer face of the towers
  for (const sx of [-1, 1]) {
    const pos = new THREE.Vector3(sx * 3.7, 3.3, GATE_Z + 2.35);
    const flame = makeFlame(1.1);
    flame.position.copy(pos);
    const bracket = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.4, 6), flat(0x2a2420, 0.5, { metalness: 0.8 }));
    bracket.position.copy(pos).add(new THREE.Vector3(0, -0.2, -0.1));
    scene.add(flame, toPalette(bracket));
    torches.push({ pos, normal: new THREE.Vector3(0, 0, 1), lit: true, intensity: 0, flame });
  }

  // gate leaves, hinged at the outer corners of the gateway; open = swung out towards the camp
  const leafMat = gb.mats.woodDark;
  const leaves = [];
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * GATE_HALF, 0, GATE_Z + 0.85);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(GATE_HALF, 4.8, 0.18), leafMat);
    leaf.position.set(-sx * GATE_HALF / 2, 2.4, 0);
    leaf.castShadow = true; leaf.receiveShadow = true;
    // iron straps and rows of spiked bosses (against elephants), merged into one mesh per leaf
    const iron = [];
    for (let k = 0; k < 4; k++) iron.push(new THREE.BoxGeometry(GATE_HALF - 0.1, 0.1, 0.24).translate(-sx * GATE_HALF / 2, 0.55 + k * 1.25, 0));
    for (let k = 0; k < 3; k++) for (let i = 0; i < 4; i++) {
      const bx = -sx * (0.4 + i * 0.72), by = 1.2 + k * 1.25;
      for (const f of [1, -1]) iron.push(new THREE.ConeGeometry(0.06, 0.16, 6).rotateX(f * Math.PI / 2).translate(bx, by, f * 0.15));
    }
    const ironMesh = new THREE.Mesh(mergeGeometries(iron.map((g) => g.toNonIndexed()).map((g) => { g.deleteAttribute('uv'); return g; })), flat(0x2c2824, 0.5, { metalness: 0.9 }));
    ironMesh.castShadow = true;
    pivot.add(toPalette(ironMesh));
    pivot.add(leaf);
    scene.add(pivot);
    leaves.push({ pivot, sx, open: 1, target: 1 });
  }
  leaves.col = gateCol;
  return leaves;
}

/**
 * The camp floor: tufts of dry grass, away from the cart's way in, the fire and the tents. Visual only.
 */
function campGround(gb) {
  gb.mats.dryGrass ??= flat(PALETTE.dryGrass, 1);
  const flatGeo = (pos) => {
    const g = new THREE.BufferGeometry(), n = pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  };
  const r = mulberry32(83), grass = [];
  const clear = [[3.5, 73.5, 5], [8.6, 70.4, 3.2], [-14, 70, 2.4], [-12.5, 84, 2.4], [14, 66, 2.4], [15, 88, 2.4], [-17.5, 77, 2], [-18.6, 63.5, 2.6]];
  for (let n = 0, tries = 0; n < 220 && tries < 2000; tries++) {
    const x = r() * 42 - 21, z = 57 + r() * 37;
    if (Math.abs(x + (z > 70 ? 2.6 : 0.5)) < 2.2 || clear.some(([cx, cz, cr]) => Math.hypot(x - cx, z - cz) < cr)) continue;
    n++;
    for (let k = 0; k < 7; k++) {
      const a = r() * Math.PI * 2, h = 0.14 + r() * 0.24, lean = 0.08 + r() * 0.14, w = 0.018;
      const bx = x + (r() - 0.5) * 0.16, bz = z + (r() - 0.5) * 0.16;
      const tip = [bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean];
      const l = [bx - Math.sin(a) * w, 0, bz + Math.cos(a) * w], rr = [bx + Math.sin(a) * w, 0, bz - Math.cos(a) * w];
      grass.push(...l, ...rr, ...tip, ...rr, ...l, ...tip);
    }
  }
  gb.B.add('dryGrass', flatGeo(grass), 'keep');
}

/** The camp outside the gate, the alley houses inside, the two roofs and the pigeon loft hut. */
export function buildGateQuarter(city, gb, torches) {
  const { col } = city;
  const T = city.game.T;
  // ---- camp boundary: rocky rises you can't climb, closing the camp against the city wall
  const rocks = (x0, z0, x1, z1) => {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3.2);
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
      const h = 3.4 + gb.rnd() * 1.6, s = 3.2 + gb.rnd() * 1.4;
      gb.block(x + (gb.rnd() - 0.5), 0, z + (gb.rnd() - 0.5), s, h, s, gb.rnd() < 0.5 ? 'sand' : 'clay', { climb: false, yaw: gb.rnd(), far: 0x7a5a44 });
    }
  };
  rocks(-24, 54.5, -24, 96); rocks(24, 54.5, 24, 96); rocks(-24, 97, 24, 97);
  rocks(-22, 54.5, -8.5, 54.5); rocks(8.5, 54.5, 22, 54.5);

  // ---- tents: two sloping cloth panels over a frame (not climbable)
  const tent = (x, z, yaw, cloth) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.04, 2.5, 3.6);
      g.translate(0, 1.25, 0); g.rotateZ(side * 0.62); g.rotateY(yaw);
      g.translate(x + side * 1.05 * c, 0, z - side * 1.05 * s);
      gb.B.add(cloth, g);
    }
    gb.col.addBox(x, z, 1.5, 1.8, 0, 2.1, yaw, { climb: false, surface: 'cloth' });
    gb.farBox(x, 0, z, 3, 2, 3.6, 0x7a4032, yaw);
  };
  void tent;
  ridgeTent(gb, -14, 70, 0.3, 'canvas'); ridgeTent(gb, -12.5, 84, -0.2, 'canvas2'); ridgeTent(gb, 14, 66, 1.2, 'canvas2'); ridgeTent(gb, 15, 88, 0.1, 'canvas');
  ridgeTent(gb, -17.5, 77, 1.5, 'canvas', { w: 2.2, len: 2.8, h: 2.0 });
  // a canopy by the fire where the caravan eats, with a rug and bolsters
  shamiana(gb, 8.6, 70.4, 0.2);
  // crates, sacks, water pots, firewood, fodder, a rope bed, the camels' hitching rail
  for (const [x, z] of [[-9, 74], [10, 74.6], [-17, 90], [17.5, 79]]) gb.crate(x, z, 0.9 + gb.rnd() * 0.3);
  for (const [x, z, y] of [[-8.0, 75.3, 0], [-8.6, 74.5, 0.9], [-9.9, 73.7, 0], [11.0, 73.8, 0], [-16.2, 90.6, 0], [17.2, 80.2, 0], [16.6, 79.4, 0]]) sack(gb, x, z, gb.rnd() * 3, 0.9 + gb.rnd() * 0.25, y);
  for (const [x, z, s] of [[-9.8, 76.6, 1], [-10.3, 76.2, 0.8], [-9.4, 77.1, 0.9], [6.4, 72.9, 1], [12.6, 69.6, 0.85], [-15.4, 72.6, 1]]) matka(gb, x, z, s);
  woodpile(gb, 5.9, 75.6, 0.4);
  charpai(gb, -11.0, 71.8, 0.3);
  hay(gb, 11.8, 82.0, 1); hay(gb, 7.4, 84.4, 0.8); hay(gb, 12.8, 86.8, 0.9);
  hitchRail(gb, 6.9, 87.0, 9.9, 88.3);
  tripodPot(gb, 3.5, 73.5);
  // a second, unhitched cart left by the rocks (a place to hide behind)
  gb.block(-18.6, 0.7, 63.5, 1.6, 0.1, 2.8, 'wood', { surface: 'wood', yaw: 0.5 });
  gb.col.addBox(-18.6, 63.5, 0.85, 1.45, 0, 1.2, 0.5, { surface: 'wood' });
  for (const s of [-1, 1]) {
    const c = Math.cos(0.5), sn = Math.sin(0.5);
    gb.B.add('woodDark', new THREE.TorusGeometry(0.66, 0.05, 6, 18).rotateY(Math.PI / 2 + 0.5).translate(-18.6 + s * 1.0 * c, 0.66, 63.5 - s * 1.0 * sn));
    bar(gb, 'woodDark', new THREE.Vector3(-18.6 + s * 0.45 * c - 1.4 * sn, 0.75, 63.5 - s * 0.45 * sn - 1.4 * c), new THREE.Vector3(-18.6 + s * 0.45 * c - 3.2 * sn, 0.02, 63.5 - s * 0.45 * sn - 3.2 * c), 0.07);
  }
  for (const [x, z, y] of [[-18.4, 63.2, 0.8], [-18.9, 64.2, 0.8]]) sack(gb, x, z, 0.4, 0.9, y);

  campGround(gb);

  // ---- campfire (a torch for the lighting and the visibility gem)
  const fire = new THREE.Vector3(3.5, 0.25, 73.5);
  // a ring of rough, rounded fieldstones, sooted on the inside
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + Math.sin(k * 2.3) * 0.12, r = 0.6 + Math.sin(k * 5.1) * 0.04;
    const st = new THREE.DodecahedronGeometry(0.12, 1), sp = st.attributes.position;
    for (let i = 0; i < sp.count; i++) { const v = Math.sin(sp.getX(i) * 31 + k) * Math.cos(sp.getZ(i) * 27 - k) * 0.018; sp.setXYZ(i, sp.getX(i) * (1 + v * 6), sp.getY(i) + v, sp.getZ(i) * (1 + v * 6)); }
    st.computeVertexNormals();
    st.scale(1.2 + Math.sin(k * 3.7) * 0.25, 0.75 + Math.cos(k * 1.9) * 0.15, 0.95).rotateY(-a + Math.sin(k) * 0.4);
    gb.B.add(k % 3 ? 'earth' : 'dark', st.translate(fire.x + Math.cos(a) * r, 0.06, fire.z + Math.sin(a) * r));
  }
  col.addCyl(fire.x, fire.z, 0.6, 0, 0.3, {});
  const fireTorch = { pos: fire.clone().setY(0.6), normal: new THREE.Vector3(0, 1, 0), lit: true, intensity: 0, range: 14, sound: 'fire' };
  torches.unshift(fireTorch);
  city.campfire = new Campfire(city.scene, fireTorch, fire.clone().setY(0.02), { particles: city.game.quality?.particles ?? 1, sprite: city.game.T?.sprite ?? null });

  // ---- inside the gate: a row of houses along the wall, the alley between them and the wall
  // house1 (3.2 m), then a 1 m climb to house2 and house3 (4.2 m); the pigeon loft stands on house3.
  // No gaps between the three roofs: a narrow slot between houses is a trap you can't climb out of.
  // The houses reach back to the city wall (z 40.5 … 51.2), so the alley (z 46.5 … 51.2, between the
  // yard wall and the city wall) is a dead end: its only way on is up the low wall onto house1.
  const hz = 45.85, hd = 10.7;
  const houses = [
    { x: -13.5, w: 5, h: 3.2 }, { x: -19.0, w: 6, h: 4.2 }, { x: -25.6, w: 7.2, h: 4.2 },
  ];
  for (const h of houses) gb.house(h.x, hz, h.w, hd, h.h, { mat: 'buff' });
  gb.house(-35, hz, 7.5, hd, 4.6, { mat: 'sand' });
  // the cart stops between the city wall and a yard wall (x −10.5 … −3.2), with the ox's nose
  // near the low wall that closes the alley: the first climb of the game (1.9 m), up to house1
  gb.block(-6.9, 0, 46.3, 7.4, 2.6, 0.4, 'sand', { climb: false });
  gb.block(-10.5, 0, 48.85, 0.5, 1.9, 4.7, 'sand', {});
  // street doors on the north side, so the row reads as lived-in
  gb.doorway(houses[0].x, hz, houses[0].w, hd, 'N', 0.6);
  gb.doorway(houses[1].x, hz, houses[1].w, hd, 'N', -0.8);
  chhajja(gb, houses[0].x, hz, houses[0].w, hd, 'N', 0.6, 2.55);
  chhajja(gb, houses[1].x, hz, houses[1].w, hd, 'N', -0.8, 2.55);
  // parapets on the street side, beam ends under the roofs, overhanging balconies (jharokhas)
  for (const h of [...houses, { x: -35, w: 7.5, h: 4.6 }]) {
    parapet(gb, h.x - h.w / 2, hz - hd / 2 + 0.12, h.x + h.w / 2, hz - hd / 2 + 0.12, h.h);
    vigas(gb, h.x, hz, h.w, hd, 'N', h.h - 0.32);
  }
  jharokha(gb, houses[1].x, hz, houses[1].w, hd, 'N', 1.4, 2.0);
  jharokha(gb, houses[2].x, hz, houses[2].w, hd, 'N', -1.6, 2.0);
  jharokha(gb, -35, hz, 7.5, hd, 'N', 1.8, 2.3);
  // house1's east wall faces the alley where the cart stops
  vigas(gb, houses[0].x, hz, houses[0].w, hd, 'E', houses[0].h - 0.3, { from: -0.35, to: 0.45 });
  gb.window(houses[0].x, hz, houses[0].w, hd, 'E', 2.6, 2.0);
  chhajja(gb, houses[0].x, hz, houses[0].w, hd, 'E', 2.6, 2.7, 1.2);
  // life on the roofs: a rope bed, water pots, a washing line, bundles of paper
  const r1 = houses[0].h, r2 = houses[1].h;
  charpai(gb, -12.9, 42.6, Math.PI / 2, r1);
  matka(gb, -15.4, 50.4, 1, r1); matka(gb, -15.0, 50.7, 0.8, r1);
  for (const x of [-11.5, -15.5]) bar(gb, 'woodDark', new THREE.Vector3(x, r1, 41.4), new THREE.Vector3(x, r1 + 1.9, 41.4), 0.05, true);
  bar(gb, 'rope', new THREE.Vector3(-11.5, r1 + 1.82, 41.4), new THREE.Vector3(-15.5, r1 + 1.82, 41.4), 0.008);
  for (const [x, w, h, m] of [[-12.2, 0.7, 0.9, 'cloth2'], [-13.3, 0.9, 1.1, 'canvas'], [-14.6, 0.6, 0.8, 'cloth']]) gb.B.add(m, new THREE.BoxGeometry(w, h, 0.01).translate(x, r1 + 1.8 - h / 2, 41.4));
  for (const [x, z, k] of [[-21.2, 41.6, 0], [-20.4, 41.7, 1], [-21.0, 42.4, 2]]) gb.block(x, r2 + (k === 2 ? 0 : 0), z, 0.62, 0.42, 0.45, 'canvas', { surface: 'cloth', yaw: k * 0.4 });
  gb.block(-21.0, r2 + 0.42, 41.8, 0.62, 0.38, 0.45, 'canvas', { surface: 'cloth', yaw: 0.2 });
  sack(gb, -20.2, 50.3, 0.5, 0.9, r2); matka(gb, -17.2, 41.6, 1, r2);

  // the pigeon loft: a wooden hut on house3's roof, with coops along its side
  const loft = { x: houses[2].x, z: hz, w: 3.4, d: 3.4, y: houses[2].h };
  gb.block(loft.x, loft.y, loft.z, loft.w, 2.4, loft.d, 'wood', { surface: 'wood', climb: false, far: 0x6e5a48 });
  gb.block(loft.x, loft.y + 2.4, loft.z, loft.w + 0.5, 0.14, loft.d + 0.5, 'woodDark', { collide: false });
  for (let k = 0; k < 3; k++) gb.block(loft.x - 0.9 + k * 0.9, loft.y + 2.54, loft.z + 1.2, 0.7, 0.5, 0.6, 'woodDark', { collide: false });
  for (let k = 0; k < 4; k++) gb.block(loft.x - 1.5 + k * 1.0, loft.y, loft.z - loft.d / 2 - 0.35, 0.8, 0.7, 0.6, 'wood', { surface: 'wood' });
  const loftDoor = gb.doorway(loft.x, loft.z, loft.w, loft.d, 'E', 0, loft.y);

  // the pigeon tower over the loft, seen from the camp and the roofs; a stair hut and a tank on the end house
  const flagAt = pigeonTower(gb, loft.x - 0.6, loft.z - 0.5, loft.y + 2.54);
  const end = { x: -35, z: hz, w: 7.5, d: hd, y: 4.6 };
  roofPiece(gb, end, ['hut'], [], () => 0.1);
  roofPiece(gb, end, ['tank'], [], () => 0.6);

  return { loftDoor, flagAt };
}

// ------------------------------------------------------------------ the script

const _up = new THREE.Vector3(0, 1, 0);

export class Prologue {
  constructor(city, leaves) {
    this.city = city;
    this.game = city.game;
    this.leaves = leaves;
    this.stage = 'camp';     // camp → ride_in → search → ride_alley → parked → done
    this.still = 0;
    this.pokeT = 0;
    this.searchTalkDone = false;
    this.warnT = 0;
    this.fidgets = 0;        // moves while the spear went in (3 = found)
    this.timesFound = 0;     // found under the sacks this Prologue (Nur's hint from the second time)
    this.lookYaw = 0; this.lookPitch = 0;
    this.buildActors();
  }

  get active() { return this.game.campaign.currentMission?.id === 'prologue'; }

  buildActors() {
    const { city, game } = this;
    const scene = city.scene;
    // Nur: indigo shawl (STORY.md cast). She stands by the camels.
    const npc = (kind, x, z, yaw, extra = {}) => new Npc(game, scene, { ...OUTFITS[kind], pos: [x, 0, z], yaw, name: kind, ...extra });
    this.nur = npc('nur', 6.2, 81.6, Math.atan2(PROLOGUE_SPAWN.pos.x - 6.2, PROLOGUE_SPAWN.pos.z - 81.6));
    this.nurHome = new THREE.Vector3(6.2, 0, 81.6);
    city.col.addCyl(6.2, 81.6, 0.3, 0, 1.7, {});
    this.camels = [];
    for (const [x, z, r, i] of [[8.6, 80.2, 0.5, 0], [10.2, 84.6, -0.3, 1]]) {
      const c = makeCamelRealistic(game.T, { seed: i, color: i ? 0x8c7052 : 0xa88a64 }); c.position.set(x, 0, z); c.rotation.y = r; scene.add(c);
      this.camels.push(c);
      city.col.addBox(x, z, 0.45, 1.4, 0, 2.0, r, { climb: false });
    }

    // the cart, its ox, and Lakshmi Bai walking beside it (saffron and red)
    const cart = makeSpiceCart(game.T);
    this.cart = cart;
    scene.add(cart.group);
    this.lakshmi = npc('lakshmi', 0, 0, 0);
    this.lakshmiSide = new THREE.Vector3(-1.2, 0, -2.3); // beside the ox's shoulder, on the cart's left
    // one collider for cart + ox: from the cart's back (+1.5) to the ox's nose (about −4.9)
    this.cartCol = city.col.addBox(0, 0, cart.width / 2 + 0.1, 3.2, 0, 1.4, 0, { surface: 'wood', climb: false });
    // the gate guard, red tunic and turban, with a spear
    // the gate guards: one searches the carts, the other stands his post on the far side
    this.guardHome = new THREE.Vector3(2.4, 0, 56.2);
    this.guard = npc('gateGuard', this.guardHome.x, this.guardHome.z, 0);
    city.col.addCyl(this.guardHome.x, this.guardHome.z, 0.3, 0, 1.8, {});
    this.guardCol = city.col.colliders[city.col.colliders.length - 1];
    this.guard2Home = new THREE.Vector3(-2.5, 0, 56.0);
    this.guard2 = npc('gateGuard2', this.guard2Home.x, this.guard2Home.z, 0.15);
    this.guard2Col = city.col.addCyl(this.guard2Home.x, this.guard2Home.z, 0.3, 0, 1.8, {});
    this.people = [this.nur, this.lakshmi, this.guard, this.guard2];

    // E targets
    const ia = city.interactions;
    let talking = false;
    ia.add({
      id: 'nur', getPosition: () => this.nur.position, radius: 2.3,
      label: 'Talk to Nur', when: () => this.active && !talking && this.game.objectives.isCurrent('talk_nur'),
      onUse: async () => {
        talking = true;
        const nur = this.nur;
        nur.look = game.player.pos.clone().setY(1.6);
        nur.faceTo(game.player.pos);
        nur.gesture = 'talk';
        await game.dialogue.play('prologue.nur');
        // "Lakshmi Bai's cart. Under the sacks." She points at it.
        nur.pointAt = this.cart.group.position.clone().setY(1.0);
        nur.faceTo(nur.pointAt); // turn to the cart: the arm only swings so far from where she faces
        nur.gesture = 'point';
        await game.dialogue.play('prologue.cart');
        nur.gesture = null;
        talking = false;
        game.objectives.complete('talk_nur');
      },
    });
    ia.add({
      id: 'cart', getPosition: () => this.cart.group.position, radius: 3.0,
      label: 'Hide under the sacks', when: () => this.active && this.stage === 'camp' && this.game.objectives.isCurrent('cart'),
      onUse: () => game.fadeThen(() => this.climbIn()),
    });
  }

  /** Where Lakshmi Bai walks: beside the ox's shoulder, wherever the cart is. */
  lakshmiSpot() {
    const g = this.cart.group;
    return this.lakshmiSide.clone().applyAxisAngle(_up, g.rotation.y).add(g.position);
  }

  /** Put everything where the story says it is (called when the city is built or the story resets). */
  setup() {
    const done = this.game.campaign.state.missions.prologue === 'done';
    this.stage = done ? 'done' : 'camp';
    this.placeCart(done ? CART_PARKED_ALLEY : CART_PARKED_CAMP);
    this.lakshmi.visible = !done;
    this.nur.visible = !done;
    for (const l of this.leaves) { l.target = l.open = done ? 0 : 1; }
    this.updateLeaves(0);
    const ls = this.lakshmiSpot();
    this.lakshmi.place(ls.x, ls.z, this.cart.group.rotation.y + Math.PI);
    this.lakshmi.gesture = null; this.lakshmi.look = null;
    this.lakshmiGone = done; this.lakshmiLeaving = false;
    this.nur.place(this.nurHome.x, this.nurHome.z, Math.atan2(PROLOGUE_SPAWN.pos.x - 6.2, PROLOGUE_SPAWN.pos.z - 81.6));
    this.nur.gesture = null; this.nur.look = null;
    this.guard.place(this.guardHome.x, this.guardHome.z, 0);
    this.guard.gesture = null; this.guard.look = null;
    this.guardCol.x = this.guardHome.x; this.guardCol.z = this.guardHome.z;
    this.guardState = 'post';
    this.guard2.place(this.guard2Home.x, this.guard2Home.z, 0.15);
    this.guard2.gesture = null; this.guard2.look = null;
    this.guard2Col.x = this.guard2Home.x; this.guard2Col.z = this.guard2Home.z;
    this.leaves.col.solid = done; // the open gate is held by the guards, not by a wall
    this.resetWatch();
  }

  // ---------------- walking up to the gate on foot: the guards warn, shove, then seize Azar
  resetWatch() {
    this.watch = { state: 'idle', actor: null, strikes: 0, warned: -99, t: 0, knock: 0, kx: 0, kz: 0 };
  }

  homeOf(gd) { return gd === this.guard ? this.guardHome : this.guard2Home; }

  sendHome(gd) {
    const h = this.homeOf(gd);
    gd.gesture = null;
    gd.walkTo([[h.x, h.z]], 1.2).then(() => { if (this.watch.state !== 'seize') gd.faceTo(new THREE.Vector3(h.x, 0, h.z + 5)); });
  }

  gateWatch(dt, t) {
    const g = this.game, P = g.player, p = P.pos, w = this.watch;
    w.t += dt;
    const front = p.z - GATE_Z;              // how far out in front of the gate (the camp side is +z)
    const inLine = Math.abs(p.x) < 6.5;
    const chest = p.clone().setY(1.3);
    const guards = [this.guard, this.guard2];

    // the shove: keep pushing Azar's velocity back towards the camp for a moment (player.js resolves walls)
    if (w.knock > 0) {
      w.knock -= dt;
      const k = Math.max(0, w.knock / 0.45);
      P.vel.x = w.kx * 7 * k; P.vel.z = w.kz * 7 * k;
    }

    if (w.state === 'idle') {
      if (inLine && front < 9 && front > -3) {
        w.state = 'watch'; w.t = 0;
        w.actor = guards.reduce((a, b) => (Math.hypot(p.x - a.pos.x, p.z - a.pos.z) <= Math.hypot(p.x - b.pos.x, p.z - b.pos.z) ? a : b));
        if (t - w.warned > 12) { w.warned = t; g.dialogue.play('prologue.gate_warn'); g.audio.suspicious(); }
      }
      return;
    }
    if (w.state === 'seize') return;
    const A = w.actor;

    // slipping through between them, or back a third time: they grab him
    if (front < 1.2 && Math.abs(p.x) < GATE_HALF + 0.4) {
      this.seize();
      return;
    }

    // both guards watch Azar; the nearer one levels his spear at him
    for (const gd of guards) gd.look = chest;
    if (w.state === 'watch') {
      if (!A.moving) A.faceTo(p);
      A.pointAt = chest; A.gesture = !A.moving && front < 6.5 ? 'poke' : null;
      A.pokeT = 0; // levelled, not thrusting
      if (inLine && front < 3.4) {
        w.state = 'charge'; w.t = 0;
        A.gesture = null;
        A.arrived = null; // drop any walk-home promise, so it can't turn him away mid-shove
      } else if (!inLine || front > 11) {
        // he walked away: back to their posts
        w.state = 'idle';
        for (const gd of guards) { gd.look = null; this.sendHome(gd); }
      }
    } else if (w.state === 'charge') {
      // stride at him, spear upright, and ram him back with the shaft
      const d = Math.hypot(p.x - A.pos.x, p.z - A.pos.z);
      A.path = [new THREE.Vector2(p.x, p.z)]; A.walkSpeed = 2.6;
      if (d < 1.45) {
        A.stop();
        A.faceTo(p); A.pointAt = chest; A.gesture = 'poke'; A.pokeT = 0.66; // straight into the thrust
        let kx = p.x - A.pos.x, kz = p.z - A.pos.z + 0.8; // back, and always towards the camp
        const l = Math.hypot(kx, kz) || 1;
        w.kx = kx / l; w.kz = kz / l; w.knock = 0.45;
        P.pitch = clamp(P.pitch + 0.16, -1.45, 1.45);
        P.yaw += (Math.random() - 0.5) * 0.25;
        g.flashRed(0.5);
        if (g.audio.ready) {
          g.audio.burst({ dur: 0.14, type: 'lowpass', freq: 380, q: 0.8, gain: 0.55 });
          g.audio.burst({ dur: 0.08, freq: 1500, q: 1.2, gain: 0.2 });
        }
        w.strikes++;
        g.dialogue.play(w.strikes >= 2 ? 'prologue.gate_seize' : 'prologue.gate_shove');
        w.state = 'shoved'; w.t = 0;
      } else if (w.t > 3 || front > 9) {
        w.state = 'watch'; w.t = 0;
        this.sendHome(A);
      }
    } else if (w.state === 'shoved') {
      // the second shove: "That's enough. Grab him!"
      if (w.strikes >= 2 && w.t > 0.35) this.seize();
      else if (w.t > 0.9) { w.state = 'watch'; w.t = 0; this.sendHome(A); }
    }
  }

  /** The guards grab Azar and throw him out; he comes to by the fire with Nur standing over him. */
  seize() {
    const g = this.game, P = g.player, w = this.watch;
    w.state = 'seize'; w.knock = 0;
    const at = P.pos.clone();
    for (const gd of [this.guard, this.guard2]) {
      gd.gesture = null; gd.look = at.clone().setY(1.3);
      const side = gd === this.guard ? 0.7 : -0.7;
      gd.walkTo([[at.x + side, at.z - 0.6]], 3.0);
    }
    if (w.strikes < 2) g.dialogue.play('prologue.gate_seize'); // (the second shove already said it)
    g.audio.alert();
    g.flashRed(0.7, true);
    g.hands.root.visible = false;
    // held: the view jerks and drops while they drag him down
    let tt = 0;
    const pitch0 = P.pitch, yaw0 = P.yaw;
    g.control = {
      update: (dt, t) => {
        tt += dt;
        P.pitch = lerp(pitch0, -0.9, smooth(Math.min(1, tt / 0.9))) + Math.sin(t * 31) * 0.02 * (1 - Math.min(1, tt));
        P.yaw = yaw0 + Math.sin(t * 23) * 0.03 * (1 - Math.min(1, tt));
        P.updateCamera(dt, t);
        g.flashRed(0.5 + tt * 0.2, true);
      },
    };
    g.fadeThen(() => this.thrownOut(), { delay: 1.1 });
  }

  thrownOut() {
    const g = this.game, P = g.player;
    g.control = null;
    g.hands.root.visible = true;
    g.red = 0;
    // by the fire, facing Nur
    const pos = new THREE.Vector3(4.4, 0, 79.4), n = this.nurHome;
    P.reset(pos, Math.atan2(-(n.x - pos.x), -(n.z - pos.z)));
    P.updateCamera(0, g.clock.t);
    for (const gd of [this.guard, this.guard2]) { const h = this.homeOf(gd); gd.place(h.x, h.z, gd === this.guard ? 0 : 0.15); gd.gesture = null; gd.look = null; }
    this.resetWatch();
    this.watch.warned = g.clock.t; // no second "Halt!" the moment he looks back at the gate
    const nur = this.nur;
    nur.place(n.x, n.z);
    nur.look = pos.clone().setY(1.6); nur.faceTo(pos); nur.gesture = 'talk';
    g.dialogue.play('prologue.gate_thrown_out').then(() => {
      nur.pointAt = this.cart.group.position.clone().setY(1.0);
      nur.faceTo(nur.pointAt); // turn to the cart: the arm only swings so far from where she faces
      nur.gesture = 'point';
      setTimeout(() => { if (nur.gesture === 'point') nur.gesture = null; }, 2000);
    });
  }

  placeCart({ x, z, yaw }) {
    const g = this.cart.group;
    g.position.set(x, 0, z); g.rotation.y = yaw;
    this.syncCartCollider();
  }

  syncCartCollider() {
    // the collider covers cart + ox: its centre is 1.7 m ahead of the cart's middle
    const g = this.cart.group, c = this.cartCol;
    const f = { x: -Math.sin(g.rotation.y), z: -Math.cos(g.rotation.y) };
    c.x = g.position.x + f.x * 1.7; c.z = g.position.z + f.z * 1.7;
    c.yaw = g.rotation.y; c.cos = Math.cos(c.yaw); c.sin = Math.sin(c.yaw);
  }

  // ---------------- riding in the cart
  climbIn() {
    const g = this.game;
    g.objectives.complete('cart');
    this.stage = 'ride_in';
    this.route = ROUTE_IN.map(([x, z]) => new THREE.Vector2(x, z)); this.leg = 0;
    this.lookYaw = -Math.PI / 2 + 0.25; this.lookPitch = -0.08; // looking out through the right-hand slats
    this.still = 0; this.searchTalkDone = false; this.fidgets = 0; this.motion = 0;
    this.guardState = 'post';
    g.hands.root.visible = false;
    g.control = this;          // game.js calls update() instead of the player's
    this.nur.visible = true;
  }

  climbOut() {
    const g = this.game, p = g.player;
    g.control = null;
    g.hands.root.visible = true;
    p.reset(new THREE.Vector3(-5.0, 0, 50.55), Math.PI / 2); // between the cart and the city wall, facing west
    p.updateCamera(0, g.clock.t);
    this.stage = 'parked';
    g.objectives.complete('alley');
    g.ui.message('Climb the low wall, cross the rooftops to the pigeon loft', 4);
  }

  /** Called by game.js every frame while Azar rides (instead of player.update). */
  update(dt, t) {
    const g = this.game, p = g.player, cam = g.camera;
    // look around through the slats (no moving)
    const sens = p.sensitivity;
    // how much Azar is moving under the sacks: looking about, or trying to walk or jump, all count
    const look = Math.abs(p.mouse.dx) + Math.abs(p.mouse.dy);
    const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'].some((k) => p.down(k));
    this.motion = (this.motion ?? 0) * Math.exp(-4 * dt) + look * 0.004 + (keys ? dt * 5 : 0);
    this.lookYaw = clamp(this.lookYaw - p.mouse.dx * sens, -Math.PI / 2 - 1.3, -Math.PI / 2 + 1.3);
    this.lookPitch = clamp(this.lookPitch - p.mouse.dy * sens, -0.55, 0.45);
    p.mouse.dx = p.mouse.dy = 0;
    p.pressed.clear();
    const still = (p.down('KeyC') || p.down('ControlLeft') || p.down('ControlRight')) && this.motion < MOVED;

    if (this.stage === 'ride_in' || this.stage === 'ride_alley') this.drive(dt, t);
    else if (this.stage === 'search') this.search(dt, t, still);

    // camera: under the sacks at the back, looking out
    const grp = this.cart.group;
    grp.updateMatrixWorld();
    const eye = this.cart.hideEye.clone();
    eye.y += Math.sin(t * 7) * (this.moving ? 0.008 : 0);
    cam.position.copy(eye.applyMatrix4(grp.matrixWorld));
    cam.rotation.set(this.lookPitch, grp.rotation.y + this.lookYaw, 0, 'YXZ');
    cam.updateMatrixWorld(true);
    p.pos.set(cam.position.x, 0, cam.position.z); // for audio and anything that asks where Azar is
    // hidden under the sacks: dim, darker still when holding still
    p.lightLevel = damp(p.lightLevel, still ? 0.06 : 0.42, 5, dt);
  }

  drive(dt, t) {
    const grp = this.cart.group;
    const target = this.route[this.leg];
    const dx = target.x - grp.position.x, dz = target.y - grp.position.z;
    const d = Math.hypot(dx, dz);
    this.moving = true;
    if (d < 0.08) {
      this.leg++;
      if (this.leg >= this.route.length) { this.moving = false; this.arrive(); }
      return;
    }
    const step = Math.min(d, CART_SPEED * dt);
    grp.position.x += (dx / d) * step; grp.position.z += (dz / d) * step;
    const yaw = Math.atan2(-dx, -dz);
    grp.rotation.y = dampAngle(grp.rotation.y, yaw, 3, dt);
    for (const w of this.cart.wheels) w.children.forEach((c) => { c.rotation.z -= step / 0.68; });
    this.syncCartCollider();
  }

  arrive() {
    const g = this.game;
    if (this.stage === 'ride_in') {
      this.stage = 'search';
      this.searchT = 0;
      g.ui.message('<span style="font-size:18px">Hold <b>C</b> to keep still while the guard searches</span>', 4);
      g.dialogue.play('prologue.gate').then(() => { this.searchTalkDone = true; });
    } else if (this.stage === 'ride_alley') {
      this.stage = 'stopped';
      this.placeCart(CART_PARKED_ALLEY);
      g.ui.message('<span style="font-size:18px">Press <b>E</b> to slip out of the cart</span>', 4);
    }
  }

  // the guard walks to the cart's right side and pokes his spear into the sacks
  search(dt, t, still) {
    const g = this.game;
    this.searchT += dt;
    const grp = this.cart.group;
    const gd = this.guard;
    if (this.guardState === 'post') {
      this.guardState = 'walking';
      const side = new THREE.Vector3(2.0, 0, 0.5).applyAxisAngle(_up, grp.rotation.y).add(grp.position);
      gd.look = grp.position.clone().setY(1.2);
      gd.walkTo([[side.x, side.z]], 1.2).then(() => {
        if (this.guardState !== 'walking') return;
        this.guardState = 'poking';
        gd.pointAt = new THREE.Vector3(0.25, 1.15, 0.5).applyAxisAngle(_up, grp.rotation.y).add(grp.position);
        gd.faceTo(gd.pointAt);
        gd.pokeT = 0;
        gd.gesture = 'poke';
      });
    }
    if (still) this.still += dt;
    if (this.guardState !== 'poking') return;
    // the moment the spear goes in: a fidget gets noticed
    const ph = (gd.pokeT % 1.8) / 1.8;
    if (ph >= 0.5 && ph - dt / 1.8 < 0.5) {
      if (g.audio.ready) g.audio.burst({ dur: 0.12, type: 'bandpass', freq: 700, q: 0.7, gain: 0.25, pos: gd.spearTip() });
      if (!still) {
        this.fidgets++;
        if (this.fidgets >= FIDGETS_TO_BE_FOUND) { this.foundInCart(); return; }
        this.still = Math.max(0, this.still - 1.2);
        g.flashRed(0.35 + this.fidgets * 0.15);
        g.ui.message(this.fidgets === 1
          ? '<span style="color:#ffb08a">The guard hesitates… keep still: hold <b>C</b>, do not look around</span>'
          : '<span style="color:#ff8a6a">He leans closer. One more move and he has you. Hold <b>C</b></span>', 2.2);
      }
    }
    if (this.searchTalkDone && this.still >= STILL_NEEDED && gd.thrust === 0 && ph < 0.3) {
      // "...Go on." He steps back to his post and waves the cart through.
      gd.gesture = null;
      this.guardState = 'returning';
      gd.walkTo([[this.guardHome.x, this.guardHome.z]], 1.1).then(() => {
        if (this.guardState !== 'returning') return;
        this.guardState = 'post';
        gd.faceTo(new THREE.Vector3(this.guardHome.x, 0, this.guardHome.z + 5));
        gd.look = null;
      });
      g.objectives.complete('gate');
      this.stage = 'ride_alley';
      this.route = ROUTE_ALLEY.map(([x, z]) => new THREE.Vector2(x, z)); this.leg = 0;
    }
  }

  // ---------------- found under the sacks: dragged out and thrown back to the camp
  foundInCart() {
    const g = this.game, cam = g.camera, gd = this.guard, a = g.audio;
    this.stage = 'found';
    this.timesFound++;
    gd.gesture = null; this.guardState = 'grabbing';
    gd.look = cam.position.clone();
    g.ui.message('', 0.01); // clear the 'keep still' warning
    g.dialogue.stop?.();
    g.dialogue.play('prologue.cart_found');
    if (a.ready) {
      a.alert();
      for (let i = 0; i < 3; i++) a.burst({ dur: 0.22, type: 'lowpass', freq: 420, gain: 0.5, attack: 0.02, delay: 0.15 + i * 0.32 }); // sacks thrown off
      a.burst({ dur: 0.9, freq: 1600, q: 0.6, gain: 0.12, attack: 0.2, delay: 1.2 });                                 // dragged over the stones
    }
    g.flashRed(0.7, true);
    // the sacks come off, a hand hauls him up and back over the side of the cart
    const from = cam.position.clone(), yaw0 = cam.rotation.y, pitch0 = cam.rotation.x;
    const to = from.clone().add(new THREE.Vector3(0, 0.95, 0)).add(gd.pos.clone().sub(from).setY(0).normalize().multiplyScalar(0.7));
    let tt = 0;
    g.control = {
      update: (dt, t) => {
        tt += dt;
        const k = smooth(Math.min(1, Math.max(0, (tt - 0.5) / 0.8)));
        cam.position.lerpVectors(from, to, k);
        cam.rotation.set(lerp(pitch0, 0.35, k) - smooth(Math.min(1, Math.max(0, tt - 1.3))) * 1.0 + Math.sin(t * 29) * 0.03 * k,
          yaw0 + Math.sin(t * 21) * 0.05 * k, Math.sin(t * 17) * 0.06 * k, 'YXZ');
        cam.updateMatrixWorld(true);
        g.flashRed(0.5 + k * 0.3, true);
      },
    };
    g.fadeThen(() => this.thrownOutOfCart(), { delay: 2.4 });
  }

  thrownOutOfCart() {
    const g = this.game, P = g.player;
    g.control = null;
    g.hands.root.visible = true;
    g.red = 0;
    g.dialogue.stop?.();
    // the cart is back where it waits in the camp; hide in it again
    this.stage = 'camp';
    this.moving = false;
    this.placeCart(CART_PARKED_CAMP);
    const ls = this.lakshmiSpot();
    this.lakshmi.place(ls.x, ls.z, this.cart.group.rotation.y + Math.PI);
    this.lakshmi.gesture = null; this.lakshmi.look = null;
    this.guardState = 'post';
    for (const gd of [this.guard, this.guard2]) { const h = this.homeOf(gd); gd.place(h.x, h.z, gd === this.guard ? 0 : 0.15); gd.gesture = null; gd.look = null; }
    g.objectives.undo('cart');
    // by the fire, facing Nur
    const pos = new THREE.Vector3(4.4, 0, 79.4), n = this.nurHome;
    P.reset(pos, Math.atan2(-(n.x - pos.x), -(n.z - pos.z)));
    P.updateCamera(0, g.clock.t);
    this.resetWatch();
    this.watch.warned = g.clock.t;
    const nur = this.nur;
    nur.visible = true;
    nur.place(n.x, n.z);
    nur.look = pos.clone().setY(1.6); nur.faceTo(pos); nur.gesture = 'talk';
    g.dialogue.play('prologue.cart_thrown_out')
      .then(() => (this.timesFound >= 2 ? g.dialogue.play('prologue.cart_hint') : null))
      .then(() => {
        nur.pointAt = this.cart.group.position.clone().setY(1.0);
        nur.faceTo(nur.pointAt); // turn to the cart: the arm only swings so far from where she faces
        nur.gesture = 'point';
        setTimeout(() => { if (nur.gesture === 'point') nur.gesture = null; }, 2000);
      });
  }

  /** Lakshmi Bai walks beside her ox; at the gate she talks to the guard; once Azar is out she leaves. */
  driveLakshmi(dt) {
    const L = this.lakshmi;
    if (this.lakshmiGone || !L.visible) return;
    if (this.stage === 'stopped' || this.stage === 'parked' || this.stage === 'done') {
      if (!this.lakshmiLeaving) {
        // once the cart is in the alley she goes off up the street to deliver her order (along the
        // wall side of the cart, then north), leaving Azar to slip out alone
        this.lakshmiLeaving = true;
        L.gesture = null; L.look = null;
        L.walkTo([[-2.4, 50.4], [-0.8, 47.6], [0.6, 44.5], [3.9, 37.5], [4.3, 33.5], [4.3, 29]], 1.05).then(() => { L.visible = false; this.lakshmiGone = true; });
      }
      return;
    }
    const spot = this.lakshmiSpot();
    const d = Math.hypot(spot.x - L.pos.x, spot.z - L.pos.z);
    if (d > 0.15) {
      L.path = [new THREE.Vector2(spot.x, spot.z)];
      L.walkSpeed = this.moving ? CART_SPEED * 1.1 : 1.0;
    } else if (!L.path && L.wantYaw == null && Math.abs(Math.sin((L.yaw - this.cart.group.rotation.y - Math.PI) / 2)) > 0.05) L.wantYaw = this.cart.group.rotation.y + Math.PI;
    if (this.stage === 'search') {
      L.look = this.guard.pos.clone().setY(1.6);
      L.gesture = this.searchTalkDone ? null : 'talk';
    } else if (this.stage === 'camp') {
      // waiting by her cart: she watches Azar when he comes close
      const p = this.game.player.pos;
      L.look = Math.hypot(p.x - L.pos.x, p.z - L.pos.z) < 6 ? p.clone().setY(1.6) : null;
    } else { L.look = null; L.gesture = null; }
  }

  updateLeaves(dt) {
    for (const l of this.leaves) {
      const was = l.open;
      l.open = dt ? damp(l.open, l.target, 1.5, dt) : l.target;
      l.pivot.rotation.y = l.sx * (Math.PI / 2) * l.open * 0.97;
      if (Math.abs(l.open - was) > 1e-4) this.city.lighting.invalidateShadows(); // Low's static shadows follow the leaves
    }
  }

  /** Called from the city's update every frame. */
  tick(dt, t) {
    const g = this.game;
    // shut the gate behind the cart once it is inside
    if ((this.stage === 'ride_alley' && this.cart.group.position.z < 50.2) || this.stage === 'stopped' || this.stage === 'parked' || this.stage === 'done') {
      for (const l of this.leaves) l.target = 0;
      this.leaves.col.solid = true;
    }
    this.updateLeaves(dt);
    // people (only while the gate quarter is drawn in detail)
    if (this.city.chunks.get('G')?.state === 'detail') {
      this.driveLakshmi(dt);
      // Nur watches Azar while he is near, until he is in the cart
      const nur = this.nur;
      if (!nur.gesture) {
        const p = g.player.pos;
        nur.look = !g.control && Math.hypot(p.x - nur.pos.x, p.z - nur.pos.z) < 7 ? p.clone().setY(1.6) : this.moving || this.stage !== 'camp' ? this.cart.group.position.clone().setY(1.2) : null;
      }
      for (const n of this.people) n.update(dt, t);
      this.cart.ox.userData.update(dt, t, this.moving ? CART_SPEED : 0);
      for (const c of this.camels) c.userData.update(dt, t);
      this.guardCol.x = this.guard.pos.x; this.guardCol.z = this.guard.pos.z;
      this.guard2Col.x = this.guard2.pos.x; this.guard2Col.z = this.guard2.pos.z;
    }
    // walking up to the gate on foot: the guards warn, shove and finally seize Azar
    if (this.stage === 'camp' && this.active && (!g.control || this.watch.state === 'seize') && g.fade.phase !== 'out' && g.fade.phase !== 'hold') this.gateWatch(dt, t);
    // campfire and gate torches flicker
    for (const tr of this.city.torches) if (tr.flame) tr.flame.scale.set(1, 0.8 + 0.4 * (tr.flicker ?? 1), 1);
  }

  tryInteract() {
    if (this.game.control === this && this.stage === 'stopped') {
      this.game.fadeThen(() => this.climbOut());
      return true;
    }
    return this.game.control === this; // nothing else to do from inside the cart
  }

  promptHtml() {
    if (this.game.control !== this) return '';
    if (this.stage === 'stopped') return '<b>E</b>Slip out of the cart';
    if (this.stage === 'search') return '<b>C</b>Hold to keep still';
    return '';
  }

  /** The loft door on the roof: entering it finishes the Prologue. */
  enterLoft() {
    const g = this.game;
    g.goTo('loft', 'fromCity').then(() => {
      if (g.objectives.isCurrent('loft')) g.objectives.complete('loft');
      if (this.stage !== 'done' && g.campaign.state.missions.prologue === 'done') this.stage = 'done';
    });
  }
}
