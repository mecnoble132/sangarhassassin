// The palace, from the service side (STORY.md M3; later M6 and M7): an interior scene behind the
// service gate in the precinct wall (scenes/palace-approach.js). M3 piece 1: the places only. The
// disguise rules (piece 2) and the mission (piece 3) use PALACE below: its zones (servant areas and
// restricted ones), the store's task items, the lamps to light, the mirror's seam, the hall's pillars.
//
//   (north, −z)                                      Moon Chamber, 14 × 24 m, a dome 22 m high; the great mirror on
//        ┌ chamber A ┐┌ chamber B ┐┌── Moon Chamber ──┐│stair│  its north wall (z −42); the Hall of Echoes
//        │  6 … 14   ││ 16 … 24   ││  26 … 40         ││42…45│  lies under it and chamber B (y −5, x 16…41.4,
//   z −18┴───────────┴┴───────────┴┴──────────────────┴┴─────┐  z −42…−16), 36 pillars, down the stair
//        grand gallery (x 2 … 46, z −18 … −10, 8 m high)      │
//   z −10┬──┬──────────────────────────────────────────────────┘
//        │  │ servants' passage (x 2 … 5)
//   z 0 ┌┴──┴──────────────── service court (open sky, x 0 … 32) ─────────────┐
//  store│  verandah                                                           │ kitchen (shut)
//  −7…0 │        tank      long pool and fountains       Mir Bakhsh's table   │
//   z 14└──────── service gate (x 8.5 … 11.5) ────────────────────────────────┘  → the forecourt (city)
import * as THREE from 'three';
import { GameScene } from './base.js';
import { Chunk, Greybox, greyboxMaterials } from './chunks.js';
import { makeFlame } from './figures.js';
import { matFromSet } from '../render/materials.js';
import { thinCloth } from '../shading.js';
import { archPoints, box, lathe } from '../world.js';
import { recipeForSlot } from '../data/lighting.js';
import { charpai, matka, woodpile } from './dressing.js';
import { interiorMaterials, INTERIOR_NOCAST, dressCourt, dressStore, dressGallery, dressChambers, dressMoon, dressHall, dressStair, dressAudience, dressVestibule } from './palace-interior.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const HALL_Y = -5;

/** Where things are, for the disguise rules (M3 piece 2) and the mission (piece 3). */
export const PALACE = {
  // kind: 'servant' (a servant may be here), 'task' (only with a task item: a lamp to light, linen to
  // carry), 'restricted' (never, without good reason). below: the zone is under y 0 (the hall); any: at
  // any height (the stair).
  zones: [
    { id: 'court', name: 'Service court', kind: 'servant', x0: 0, x1: 32, z0: 0, z1: 14 },
    { id: 'store', name: 'Linen store', kind: 'servant', x0: -7, x1: 0, z0: 3, z1: 11 },
    { id: 'passage', name: "Servants' passage", kind: 'servant', x0: 2, x1: 5, z0: -10, z1: 0 },
    { id: 'corridor', name: 'East wing, grand gallery', kind: 'servant', x0: 2, x1: 46, z0: -18, z1: -10 },
    { id: 'vestibule', name: 'Portal to the Hall of Audience', kind: 'servant', x0: 46, x1: 52, z0: -17, z1: -11 },
    { id: 'audience', name: 'Hall of Audience (Diwan-i-Aam)', kind: 'task', x0: 52, x1: 112, z0: -36, z1: 8 },
    { id: 'chamberA', name: 'East wing, guest chamber', kind: 'task', x0: 6, x1: 14, z0: -32, z1: -18 },
    { id: 'chamberB', name: 'East wing, robing room', kind: 'task', x0: 16, x1: 24, z0: -32, z1: -18 },
    { id: 'moon', name: 'The Moon Chamber', kind: 'restricted', x0: 26, x1: 40, z0: -42, z1: -18 },
    { id: 'stair', name: "Servants' stair", kind: 'restricted', x0: 42, x1: 45, z0: -32, z1: -18, any: true },
    { id: 'hall', name: 'The Hall of Echoes', kind: 'restricted', x0: 16, x1: 41.4, z0: -42, z1: -16, below: true },
  ],
  serviceGate: { x0: 8.5, x1: 11.5, z: 14 },
  inspection: { table: { x: 14, z: 9 }, mirBakhsh: { x: 14, z: 8.1, yaw: 0 }, line: [[9, 10.6], [10.2, 10.6], [11.4, 10.6], [12.6, 10.6]] },
  // things to carry, on the store's shelves (west wall)
  storeItems: { linen: { x: -6.3, y: 1.0, z: 5 }, tray: { x: -6.3, y: 1.0, z: 7.4 }, lamp: { x: -6.3, y: 1.0, z: 9.6 } },
  mirror: { x: 33, z: -42, w: 3.2, h: 5.0, y0: 0.6 },
  seam: { x: 34.83, y: 2.7, z: -41.97 },               // a hairline seam beside the mirror's frame (board pin)
  hallPillars: [],                                     // filled when built: { x, z, r }
  hallFloor: HALL_Y,
};

// ---------------------------------------------------------------------------- the scene

export class PalaceScene extends GameScene {
  constructor(game) {
    super(game, 'palace');
    this.title = 'The palace (service side)';
    this.lamps = [];   // { id, torch, pos, zone }: the lamps a servant lights (M3 step 2)
  }

  async build() {
    const g = this.game, T = g.T;
    const mats = this.mats = greyboxMaterials(T);
    mats.marble = matFromSet(T.paving, { color: 0xf0ebe2, normalScale: 0.35, roughness: 0.35 });
    mats.carpet = matFromSet(T.clothPlain, { color: 0x7a1c1a, normalScale: 1.3, span: 0.45 });
    mats.carpet2 = matFromSet(T.clothPlain, { color: 0x1d2f5e, normalScale: 1.3, span: 0.45 });
    mats.linen = matFromSet(T.clothPlain, { color: 0xf1ede2, normalScale: 1.0, span: 0.4 });
    mats.silver = new THREE.MeshStandardMaterial({ color: 0xc6cad2, metalness: 0.75, roughness: 0.32 });
    mats.silverIn = new THREE.MeshStandardMaterial({ color: 0xc6cad2, metalness: 0.75, roughness: 0.32, side: THREE.BackSide });
    // an old silvered glass: no real reflection (too costly on built-in graphics), so it only catches a
    // dim, soft sheen of the light instead of showing the sky map
    mats.mirror = new THREE.MeshStandardMaterial({ color: 0x8a9098, metalness: 0.9, roughness: 0.18, envMapIntensity: 0.25 });
    mats.gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 1.0, roughness: 0.3 });
    mats.silk = thinCloth(matFromSet(T.clothPlain, { color: 0x6a2a6a, normalScale: 0.8, span: 0.6, side: THREE.DoubleSide }));

    interiorMaterials(T, mats);

    this.col.groundPlane = false; // every floor here is built (the Hall of Echoes is below y 0)
    // one set of merged meshes a wing, so a wing out of view is not drawn
    const wings = [
      ['court', 71, (gb) => { this.buildCourt(gb); dressCourt(gb); this.buildStore(gb); dressStore(gb); this.buildSkyline(gb); }],
      ['east', 72, (gb) => { this.buildPassageAndCorridor(gb); dressGallery(gb); this.buildChambers(gb); dressChambers(gb); }],
      ['moon', 73, (gb) => { this.buildMoonChamber(gb); dressMoon(gb); this.buildStairAndHall(gb); dressHall(gb, HALL_Y); dressStair(gb, HALL_Y); }],
      ['audience', 74, (gb) => { this.buildAudienceHall(gb); dressAudience(gb); dressVestibule(gb); }],
    ];
    for (const [id, seed, raise] of wings) {
      const holder = new Chunk({ id: 'palace-' + id, name: 'Palace', bounds: { x0: -35, z0: -84, x1: 140, z1: 24 } });
      const gb = new Greybox(mats, this.col, seed);
      gb.noCast = ['carpet', 'carpet2', 'linen', ...INTERIOR_NOCAST];
      this.gb = gb; // lamp() and hangingLantern() add to it
      raise(gb);
      gb.flushInto(holder);
      holder.detail.visible = true;
      this.scene.add(holder.detail);
    }

    // Day 2 Afternoon in the story (STORY.md M3); the time follows the story's slot
    const time = g.startId === 'palace' ? 'palaceAfternoon' : recipeForSlot(g.campaign?.current, 1);
    this.makeLighting({ time });
    g.campaign?.on('slot', () => { if (g.startId !== 'palace') this.lighting.setTime(recipeForSlot(g.campaign.current)); });

    // the service gate: back out to the forecourt
    const SG = PALACE.serviceGate;
    this.spawns.fromCity = { pos: V3((SG.x0 + SG.x1) / 2, 0, SG.z - 1.4), yaw: 0 }; // just inside, facing north into the court
    this.spawns.default = this.spawns.fromCity;
    this.doors.push({ id: 'out', position: V3((SG.x0 + SG.x1) / 2, 1.2, SG.z - 0.2), label: 'Go out through the service gate', to: 'city', spawn: 'palaceGate' });
    this.registerDoors();
    this.sound = {};
  }

  // ---- helpers
  /** A wall or slab from x0..x1, y0..y1, z0..z1. */
  B(x0, x1, y0, y1, z0, z1, mat = 'plaster', o = {}) {
    this.gb.block((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat, { climb: false, ...o });
  }
  /** A wall along x at z0..z1 with doorway gaps [[a, b, h]] (h: the opening's height; a lintel above). */
  wallX(x0, x1, z0, z1, y0, y1, gaps = [], mat = 'plaster') {
    let u = x0;
    for (const [a, b, h] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > u) this.B(u, a, y0, y1, z0, z1, mat);
      this.B(a, b, y0 + h, y1, z0, z1, mat);
      u = b;
    }
    if (x1 > u) this.B(u, x1, y0, y1, z0, z1, mat);
  }
  wallZ(z0, z1, x0, x1, y0, y1, gaps = [], mat = 'plaster') {
    let u = z0;
    for (const [a, b, h] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (a > u) this.B(x0, x1, y0, y1, u, a, mat);
      this.B(x0, x1, y0 + h, y1, a, b, mat);
      u = b;
    }
    if (z1 > u) this.B(x0, x1, y0, y1, u, z1, mat);
  }
  /** A pointed arch frame (visual) round a doorway in a wall along x (face at z, facing ±z). */
  archFrame(cx, w, h, z, face, mat = 'buff') {
    // h: the opening's full height (to the arch's apex); the frame is a band 0.32 m wide round it
    const half = w / 2, rise = Math.min(half * 1.1, h * 0.45), spring = h - rise, o = 0.32;
    // one outline: up the outer left, across the top, down the outer right, then back along the opening
    const s = new THREE.Shape();
    s.moveTo(-half - o, 0); s.lineTo(-half - o, h + o); s.lineTo(half + o, h + o); s.lineTo(half + o, 0);
    s.lineTo(half, 0); s.lineTo(half, spring);
    for (const p of archPoints(-half, w, spring, rise).reverse()) s.lineTo(p.x, p.y);
    s.lineTo(-half, 0); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false, curveSegments: 2 });
    if (face < 0) g.rotateY(Math.PI);
    g.translate(cx, 0, z);
    this.gb.B.add(mat, g);
  }
  /** An oil lamp: a brass dish with a flame. lit: burning from the start; else one of the lamps to light. */
  lamp(id, x, y, z, { lit = false, zone = '', range = 7, power = 0.7, stand = 0 } = {}) {
    const gb = this.gb;
    if (stand > 0) { // a tall brass stand
      gb.B.add('brass', new THREE.CylinderGeometry(0.03, 0.04, stand, 8).translate(x, y - stand / 2, z));
      gb.B.add('brass', new THREE.CylinderGeometry(0.22, 0.26, 0.05, 12).translate(x, y - stand, z));
      this.col.addCyl(x, z, 0.2, y - stand, y, { climb: false, sight: false });
    }
    gb.B.add('brass', lathe([[0.02, 0], [0.11, 0.02], [0.13, 0.06], [0.1, 0.07]], 12).translate(x, y - 0.07, z));
    const pos = V3(x, y + 0.06, z);
    const flame = makeFlame(0.35);
    flame.position.copy(pos);
    flame.visible = lit;
    this.scene.add(flame);
    const torch = { pos, normal: V3(0, 1, 0), lit, intensity: 0, range, power, flame };
    this.torches.push(torch);
    if (!lit) this.lamps.push({ id, torch, pos, zone, lit: false });
    return torch;
  }
  /** Light one of the lamps (M3 step 2). */
  lightLamp(id) {
    const l = this.lamps.find((x) => x.id === id);
    if (!l || l.lit) return false;
    l.lit = true; l.torch.lit = true; l.torch.flame.visible = true;
    return true;
  }

  // ---- the service court: open to the sky, a verandah along the north side, the gate south
  buildCourt(gb) {
    const H = 10, SG = PALACE.serviceGate, X1 = 32;
    this.B(-0.6, X1 + 0.6, -0.3, 0, -0.6, 14.6, 'paving', { surface: 'stone' });         // floor
    this.wallX(-0.6, X1 + 0.6, 14, 14.6, 0, H, [[SG.x0, SG.x1, 3.0]], 'sand');           // south, the gate
    this.wallZ(-0.6, 14.6, -0.6, 0, 0, H, [[6.4, 7.6, 2.4]]);                            // west, the store's door
    this.wallZ(-0.6, 14.6, X1, X1 + 0.6, 0, H, []);                                      // east (the kitchen behind)
    this.wallX(-0.6, X1 + 0.6, -0.6, 0, 0, H, [[2, 5, 3.0]]);                            // north, the passage
    // the service gate's door (shut; E takes you out) and its arch inside
    this.B(SG.x0, SG.x1, 0, 3.0, 14.25, 14.35, 'woodDark', { collide: false });
    this.archFrame((SG.x0 + SG.x1) / 2, SG.x1 - SG.x0, 3.0, 13.95, -1, 'buff');
    this.col.addBox((SG.x0 + SG.x1) / 2, 14.3, (SG.x1 - SG.x0) / 2, 0.3, 0, 3, 0, { climb: false });
    // a cornice and a parapet along the top of the court's walls, and a red band under it
    for (const [x0, x1, z0, z1] of [[-0.8, X1 + 0.8, 13.9, 14.15], [-0.8, X1 + 0.8, -0.15, 0.1], [-0.15, 0.1, -0.6, 14.6], [X1 - 0.1, X1 + 0.15, -0.6, 14.6]]) {
      gb.B.add('buff', box(x1 - x0, 0.3, z1 - z0).translate((x0 + x1) / 2, H - 0.7, (z0 + z1) / 2));
    }
    // marble pilasters on the south and east walls, each with a cusped blind arch between
    for (let x = 1.5; x < X1; x += 4) {
      if (x > SG.x0 - 1.5 && x < SG.x1 + 1.5) continue;
      gb.B.add('buff', box(0.5, H - 0.8, 0.22).translate(x, (H - 0.8) / 2, 13.89));
      gb.B.add('buff', box(0.62, 0.3, 0.3).translate(x, H - 1.0, 13.85));
      if (x + 2 < X1 && !(x + 2 > SG.x0 - 1.5 && x + 2 < SG.x1 + 1.5)) this.B(x + 0.9, x + 3.1, 3.2, 6.8, 13.92, 13.96, 'dark', { collide: false });
    }
    for (let z = 2.5; z < 13; z += 4) gb.B.add('buff', box(0.22, H - 0.8, 0.5).translate(X1 - 0.11, (H - 0.8) / 2, z));
    // the verandah (dalan) along the north wall: a roof on tall slim columns, the passage opening behind it
    this.B(-0.6, X1 + 0.6, 5.4, 5.7, -0.6, 2.8, 'buff', { collide: true });
    gb.B.add('gold', box(X1 + 1.2, 0.1, 0.1).translate(X1 / 2, 5.25, 2.78));
    for (const x of [0.9, 6.4, 9.4, 12.4, 15.4, 18.4, 21.4, 24.4, 27.4, 30.4]) {
      gb.B.add('buff', new THREE.CylinderGeometry(0.2, 0.24, 5.4, 12).translate(x, 2.7, 2.5));
      gb.B.add('sand', box(0.7, 0.3, 0.7).translate(x, 0.15, 2.5));
      gb.B.add('buff', box(0.7, 0.3, 0.7).translate(x, 5.25, 2.5));
      this.col.addCyl(x, 2.5, 0.24, 0, 5.4, { climb: false });
    }
    // the kitchen's door in the east wall (shut), with smoke-darkened plaster round it
    this.B(X1 - 0.08, X1, 0, 3.0, 6.3, 7.7, 'woodDark', { collide: false });
    this.B(X1 - 0.1, X1 - 0.07, 2.9, 4.6, 5.9, 8.1, 'dark', { collide: false });
    // the old tank, a firewood pile, water pots, a charpai by the west wall
    this.B(8.8, 11.2, 0, 0.6, 5.0, 7.0, 'buff', { surface: 'stone' });
    gb.B.add('dark', box(2.0, 0.02, 1.6).translate(10, 0.55, 6.0));
    woodpile(gb, 30.2, 5.4, Math.PI / 2);
    for (const [x, z] of [[30.9, 9.2], [30.6, 10.0], [31.2, 10.4]]) matka(gb, x, z, 1);
    charpai(gb, 1.4, 11.6, Math.PI / 2);
    // the grand pool: a long marble basin down the court's east half with five fountain jets, a red
    // sandstone walk round it, brass finials at its corners
    this.B(15.6, 28.4, 0, 0.5, 5.4, 8.6, 'marble', { surface: 'stone' });
    gb.B.add('dark', box(12.0, 0.02, 2.8).translate(22, 0.47, 7.0));
    for (let i = 0; i < 5; i++) {
      const fx = 17.2 + i * 2.4;
      gb.B.add('silver', new THREE.CylinderGeometry(0.05, 0.12, 1.5, 8).translate(fx, 1.25, 7.0));
      gb.B.add('silver', new THREE.SphereGeometry(0.2, 8, 6).scale(1, 0.5, 1).translate(fx, 2.0, 7.0));
    }
    for (const [x, z] of [[15.6, 5.4], [28.4, 5.4], [15.6, 8.6], [28.4, 8.6]]) {
      gb.B.add('buff', box(0.5, 0.9, 0.5).translate(x, 0.45, z));
      gb.B.add('brass', new THREE.SphereGeometry(0.2, 8, 6).translate(x, 1.05, z));
    }
    gb.B.add('carpet', box(14.4, 0.012, 5.2).translate(22, 0.006, 7.0));
    // Mir Bakhsh's table by the gate: a low writing desk, a ledger and an inkpot
    const I = PALACE.inspection.table;
    this.B(I.x - 0.8, I.x + 0.8, 0, 0.72, I.z - 0.4, I.z + 0.4, 'wood', { surface: 'wood' });
    gb.B.add('linen', box(0.5, 0.05, 0.36).translate(I.x - 0.2, 0.745, I.z));
    gb.B.add('dark', new THREE.CylinderGeometry(0.05, 0.06, 0.08, 8).translate(I.x + 0.45, 0.76, I.z - 0.1));
  }

  // ---- the linen store: shelves of folded linen, brass trays, spare oil lamps
  buildStore(gb) {
    this.B(-7.6, 0, -0.3, 0, 2.4, 11.6, 'paving', { surface: 'stone' });
    this.B(-7.6, 0, 3.6, 3.9, 2.4, 11.6, 'woodDark');                  // roof
    this.wallZ(2.4, 11.6, -7.6, -7, 0, 3.6, []);
    this.wallX(-7.6, 0, 2.4, 3, 0, 3.6, []);
    this.wallX(-7.6, 0, 11, 11.6, 0, 3.6, []);
    // shelves along the west wall: three tiers, linen on the south bay, trays in the middle, lamps north
    for (const y of [0.45, 1.0, 1.55, 2.1]) this.B(-7.0, -6.2, y, y + 0.05, 3.6, 10.6, 'woodDark', { collide: y === 0.45 });
    for (const z of [3.6, 6.2, 8.6, 10.6]) this.B(-7.0, -6.2, 0, 2.15, z - 0.04, z + 0.04, 'woodDark', { collide: false });
    for (const y of [0.5, 1.05, 1.6]) for (let k = 0; k < 4; k++) {
      gb.B.add('linen', box(0.55, 0.18 + (k % 2) * 0.06, 0.5).translate(-6.6, y + 0.1, 4.0 + k * 0.55));
    }
    for (const y of [0.5, 1.05, 1.6]) for (let k = 0; k < 3; k++) {
      gb.B.add('brass', new THREE.CylinderGeometry(0.24, 0.22, 0.03, 16).translate(-6.6, y + 0.03 + k * 0.035, 7.1 + (k % 2) * 0.25));
    }
    for (const y of [0.5, 1.05]) for (let k = 0; k < 4; k++) {
      gb.B.add('brass', lathe([[0.02, 0], [0.09, 0.02], [0.1, 0.05], [0.08, 0.06]], 10).translate(-6.6, y + 0.02, 9.0 + k * 0.38));
    }
    // a big basket of linen waiting to be folded, and the store's own lamp (burning)
    gb.B.add('hay', new THREE.CylinderGeometry(0.45, 0.38, 0.6, 12).translate(-2.0, 0.3, 4.2));
    gb.B.add('linen', new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(-2.0, 0.6, 4.2));
    this.col.addCyl(-2.0, 4.2, 0.45, 0, 0.7, {});
    this.B(-1.0, -0.6, 1.4, 1.45, 9.3, 9.9, 'woodDark', { collide: false });      // a bracket shelf by the door
    this.lamp('store', -0.8, 1.52, 9.6, { lit: true, range: 6, power: 0.6 });
  }

  /** A hanging brass lantern (to look at, no flame): chain, a lathed bowl, a finial. */
  hangingLantern(x, yTop, z, drop = 1.2) {
    const gb = this.gb;
    gb.B.add('brass', new THREE.CylinderGeometry(0.015, 0.015, drop, 5).translate(x, yTop - drop / 2, z));
    gb.B.add('brass', lathe([[0.02, 0], [0.2, 0.05], [0.34, 0.2], [0.3, 0.38], [0.16, 0.5], [0.04, 0.58]], 14).translate(x, yTop - drop - 0.58, z));
    gb.B.add('gold', new THREE.SphereGeometry(0.05, 6, 4).translate(x, yTop - drop - 0.62, z));
  }

  // ---- the servants' passage north, and the grand gallery of the east wing with its lamp niches
  buildPassageAndCorridor(gb) {
    const CH = 8;                                                                       // the gallery's height
    // passage: x 2..5, z −10..0, roof at 3.6 (plain: it is for servants)
    this.B(1.4, 5.6, -0.3, 0, -10, 0, 'paving', { surface: 'stone' });
    this.B(1.4, 5.6, 3.6, 3.9, -10, 0, 'woodDark');
    this.wallZ(-9.4, -0.6, 1.4, 2, 0, 3.6, []);
    this.wallZ(-9.4, -0.6, 5, 5.6, 0, 3.6, []);
    this.lamp('passage', 4.85, 1.7, -5, { lit: true, range: 6, power: 0.5 });
    gb.B.add('brass', box(0.25, 0.04, 0.2).translate(4.9, 1.6, -5));
    // gallery: x 2..46, z −18..−10, 8 m high; marble floor, a wide red runner, pilasters, a gilt frieze
    this.B(1.4, 46.6, -0.3, 0, -18, -10, 'inlay', { surface: 'stone' });
    this.B(1.4, 46.6, CH, CH + 0.3, -18.6, -9.4, 'ceilRed');
    this.wallZ(-18.6, -9.4, 1.4, 2, 0, CH, []);                                         // west end
    this.wallZ(-18.6, -9.4, 46, 46.6, 0, CH, [[-17, -11, 6.5]]);                         // east end, the great portal to the Hall of Audience
    gb.B.add('gold', box(0.2, 0.3, 6.4).translate(46.1, 6.65, -14));
    this.wallX(1.4, 46.6, -10, -9.4, 0, CH, [[2, 5, 3.0]]);                             // south, the passage opening
    // north: doors into the chambers, the Moon Chamber's great door, the stair's opening
    const doors = [[9, 11, 3.6], [19, 21, 3.6], [31.5, 34.5, 5.5], [42, 45, 3.5]];
    this.wallX(1.4, 46.6, -18.6, -18, 0, CH, doors);
    const inDoor = (x) => doors.some(([a, b]) => x > a - 1.1 && x < b + 1.1);
    for (let x = 6; x < 46; x += 4) {
      if (!inDoor(x)) {
        gb.B.add('buff', box(0.5, CH, 0.16).translate(x, CH / 2, -17.92));
        gb.B.add('sand', box(0.7, 0.4, 0.22).translate(x, 0.2, -17.9));
        gb.B.add('sand', box(0.7, 0.3, 0.22).translate(x, CH - 0.15, -17.9));
      }
      gb.B.add('buff', box(0.5, CH, 0.16).translate(x, CH / 2, -10.08));
      gb.B.add('sand', box(0.7, 0.4, 0.22).translate(x, 0.2, -10.1));
      gb.B.add('sand', box(0.7, 0.3, 0.22).translate(x, CH - 0.15, -10.1));
    }
    gb.B.add('buff', box(44.6, 0.4, 0.22).translate(24, CH - 0.5, -17.9));
    gb.B.add('buff', box(44.6, 0.4, 0.22).translate(24, CH - 0.5, -10.1));
    gb.B.add('gold', box(44.6, 0.2, 0.1).translate(24, CH - 1.0, -17.95));
    gb.B.add('gold', box(44.6, 0.2, 0.1).translate(24, CH - 1.0, -10.05));
    for (const [cx, w, h] of [[10, 2, 3.6], [20, 2, 3.6], [33, 3, 5.5]]) this.archFrame(cx, w, h, -17.94, 1);
    // hanging lanterns down the middle, and a coffer beam across the roof between each pair
    for (let x = 8; x < 46; x += 6) {
      this.hangingLantern(x, CH, -14, 1.6);
      gb.B.add('woodDark', box(0.4, 0.3, 8).translate(x + 3, CH - 0.15, -14));
    }
    // the lamp niches in the south wall: arched recesses, an unlit lamp in each (to light, M3 step 2)
    [8, 16, 24, 32, 40].forEach((x, i) => {
      this.B(x - 0.5, x + 0.5, 1.4, 3.0, -10.04, -10.02, 'dark', { collide: false });
      gb.B.add('buff', box(1.05, 0.08, 0.26).translate(x, 1.5, -10.14));
      this.lamp(`niche${i + 1}`, x, 1.6, -10.16, { zone: 'corridor', range: 6.5, power: 0.6 });
    });
  }

  // ---- two chambers off the corridor: a guest chamber and a robing room, a lamp to light in each
  buildChambers(gb) {
    const CH = 7;
    for (const [id, x0, x1] of [['chamberA', 6, 14], ['chamberB', 16, 24]]) {
      const cx = (x0 + x1) / 2;
      this.B(x0 - 0.6, x1 + 0.6, -0.3, 0, -32.6, -18, 'inlay', { surface: 'stone' });
      this.B(x0 - 0.6, x1 + 0.6, CH, CH + 0.3, -32.6, -18, id === 'chamberA' ? 'ceilBlue' : 'ceilRed');
      this.wallZ(-32.6, -18.6, x0 - 0.6, x0, 0, CH, []);
      this.wallZ(-32.6, -18.6, x1, x1 + 0.6, 0, CH, []);
      this.wallX(x0 - 0.6, x1 + 0.6, -32.6, -32, 0, CH, []);
      // a low divan with bolsters against the north wall, a chest
      this.B(x0 + 1, x1 - 1, 0, 0.42, -31.9, -30.4, 'wood', { surface: 'wood' });
      gb.B.add('linen', box(x1 - x0 - 2.1, 0.12, 1.4).translate(cx, 0.48, -31.15));
      for (const sx of [-1, 1]) gb.B.add('silk', new THREE.CylinderGeometry(0.16, 0.16, 0.9, 10).rotateX(Math.PI / 2).translate(cx + sx * (x1 - x0 - 2.6) / 2, 0.68, -31.1));
      this.B(x1 - 1.6, x1 - 0.3, 0, 0.7, -19.6, -18.8, 'woodDark', { surface: 'wood' });
      // a gilt frieze and silk hangings on the long walls, two slim columns framing the divan
      gb.B.add('gold', box(0.06, 0.25, 13.6).translate(x0 + 0.03, CH - 1.2, -25));
      gb.B.add('gold', box(0.06, 0.25, 13.6).translate(x1 - 0.03, CH - 1.2, -25));
      for (const z of [-22, -28]) for (const x of [x0 + 0.03, x1 - 0.03]) gb.B.add('silk', box(0.03, 4.2, 1.8).translate(x, 3.6, z));
      for (const sx of [-1, 1]) {
        const px = cx + sx * 2.6;
        gb.B.add('buff', new THREE.CylinderGeometry(0.22, 0.26, CH - 0.5, 12).translate(px, (CH - 0.5) / 2, -29.2));
        gb.B.add('gold', box(0.7, 0.3, 0.7).translate(px, CH - 0.4, -29.2));
        this.col.addCyl(px, -29.2, 0.26, 0, CH, { climb: false });
      }
      this.hangingLantern(cx, CH, -24, 2.2);
      this.lamp(id, x0 + 0.9, 1.15, -19.3, { zone: id, range: 7, power: 0.7, stand: 1.05 });
    }
  }

  // ---- the Moon Chamber: silver walls, a dome with a round opening to the sky (the "moon"), the
  // great mirror on the north wall with a hairline seam beside its frame (Firoz's passage comes out
  // behind it, STORY.md M7)
  buildMoonChamber(gb) {
    const x0 = 26, x1 = 40, z0 = -42, z1 = -18, H = 13, cx = 33, cz = -30, R = 6.6;
    this.B(x0 - 0.6, x1 + 0.6, -0.3, 0, z0 - 0.6, z1, 'inlay', { surface: 'stone' });
    this.wallZ(z0 - 0.6, z1 - 0.6, x0 - 0.6, x0, 0, H, [], 'silver');                // west (24..26 is solid: B's wall)
    this.B(24, x0 - 0.6, 0, H, z0 - 0.6, z1 - 0.6, 'plaster');
    this.wallZ(z0 - 0.6, z1 - 0.6, x1, x1 + 0.6, 0, H, [], 'silver');
    this.B(x1 + 0.6, 42, 0, 8, z0 - 0.6, z1 - 0.6, 'plaster');                      // between it and the stair
    this.wallX(x0 - 0.6, x1 + 0.6, z0 - 0.6, z0, 0, H, [], 'silver');                // north, the mirror wall
    // the gallery's wall carries on up to the chamber's height over its door
    this.B(x0 - 0.6, x1 + 0.6, 8, H, -18.6, -18, 'silver');
    // the ceiling: a slab with a round hole, the dome over it with an oculus at the top
    const s = new THREE.Shape();
    // (shape y = world z: rotating it a quarter turn about x lays it flat with y → z)
    s.moveTo(x0 - 0.6, z0 - 0.6); s.lineTo(x1 + 0.6, z0 - 0.6); s.lineTo(x1 + 0.6, z1); s.lineTo(x0 - 0.6, z1); s.closePath();
    const hole = new THREE.Path(); hole.absarc(cx, cz, R, 0, Math.PI * 2, true); s.holes.push(hole);
    const slab = new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false, curveSegments: 40 });
    slab.rotateX(Math.PI / 2); slab.translate(0, H + 0.35, 0);
    gb.B.add('plaster', slab);
    const kr = R / 5.8, ky = 1.7;
    const prof = (pts, d) => pts.map(([r, y]) => [(r - d) * kr, y * ky]);
    const dome = lathe(prof([[5.8, 0], [5.75, 1.2], [5.4, 2.4], [4.7, 3.5], [3.7, 4.4], [2.6, 5.0], [1.6, 5.25]], 0), 40);
    dome.translate(cx, H + 0.35, cz);
    gb.B.add('plaster', dome, 'keep');
    const inner = lathe(prof([[5.8, 0], [5.75, 1.2], [5.4, 2.4], [4.7, 3.5], [3.7, 4.4], [2.6, 5.0], [1.6, 5.25]], 0.05).map(([r, y]) => [r, y - 0.05]), 40);
    inner.translate(cx, H + 0.35, cz);
    gb.B.add('silverIn', inner, 'keep'); // drawn from inside (back faces): seen from below
    gb.B.add('gold', new THREE.TorusGeometry(1.62 * kr, 0.08, 6, 40).rotateX(Math.PI / 2).translate(cx, H + 0.35 + 5.2 * ky, cz));
    // gold ribs up the dome, and a gold band where it meets the ceiling
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      for (let k = 0; k < 5; k++) {
        const t = k / 5, r = (5.6 - 3.7 * t) * kr - 0.04;
        gb.B.add('gold', box(0.08, 0.9, 0.08).translate(cx + Math.cos(a) * r, H + 0.35 + (0.9 + t * 4.2) * ky - 0.1, cz + Math.sin(a) * r));
      }
    }
    gb.B.add('gold', new THREE.TorusGeometry(R - 0.03, 0.09, 6, 48).rotateX(Math.PI / 2).translate(cx, H - 0.02, cz));
    // the shaft of light from the oculus, and its pool on the floor
    const shH = H + 5.4 * ky;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.5 * kr, 1.8 * kr, shH, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff2d8, transparent: true, opacity: 0.03, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    shaft.position.set(cx, shH / 2, cz);
    this.scene.add(shaft);
    this.shaft = shaft;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.8 * kr, 32), new THREE.MeshBasicMaterial({ color: 0xfff0d0, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(cx, 0.015, cz);
    this.scene.add(pool);
    this.pool = pool;
    // a silver inlaid moon on the floor under the oculus with a gold ring, a long runner from the door
    // to the mirror, the king's low takht with bolsters against the east colonnade, clear of the door
    this.B(35.0, 37.2, 0, 0.5, -24.9, -20.5, 'wood', { surface: 'wood' });
    gb.B.add('silk', box(2.1, 0.14, 4.3).translate(36.1, 0.57, -22.7));
    for (const sz of [-1, 1]) gb.B.add('silk', new THREE.CylinderGeometry(0.2, 0.2, 1.8, 12).rotateZ(Math.PI / 2).translate(36.1, 0.8, -22.7 + sz * 1.9));
    // two colonnades of gilded columns down the long walls, with a cornice of gold over them
    for (const x of [28.4, 37.6]) for (let z = -23; z > -41; z -= 4) {
      gb.B.add('buff', new THREE.CylinderGeometry(0.34, 0.4, 10, 14).translate(x, 5, z));
      gb.B.add('sand', box(1.1, 0.4, 1.1).translate(x, 0.2, z));
      gb.B.add('gold', new THREE.CylinderGeometry(0.55, 0.36, 0.6, 14).translate(x, 10.3, z));
      gb.B.add('gold', new THREE.TorusGeometry(0.36, 0.05, 5, 14).rotateX(Math.PI / 2).translate(x, 2.4, z));
      this.col.addCyl(x, z, 0.4, 0, 10.6, { climb: false });
    }
    for (const x of [28.4, 37.6]) gb.B.add('gold', box(0.2, 0.3, 19).translate(x, 10.7, -32));
    // the great mirror: a broad brass frame, a perfect silvered glass; the seam beside it (STORY.md M3 step 3)
    const M = PALACE.mirror, mz = z0 + 0.04;
    gb.B.add('mirror', box(M.w, M.h, 0.03).translate(M.x, M.y0 + M.h / 2, mz + 0.02));
    for (const [w, h, x, y] of [[M.w + 0.5, 0.25, M.x, M.y0 - 0.125], [M.w + 0.5, 0.25, M.x, M.y0 + M.h + 0.125], [0.25, M.h, M.x - M.w / 2 - 0.125, M.y0 + M.h / 2], [0.25, M.h, M.x + M.w / 2 + 0.125, M.y0 + M.h / 2]]) {
      gb.B.add('gold', box(w, h, 0.1).translate(x, y, mz + 0.05));
    }
    gb.B.add('gold', new THREE.ConeGeometry(0.45, 0.8, 4).translate(M.x, M.y0 + M.h + 0.65, mz + 0.05));
    this.B(M.x - M.w / 2 - 0.8, M.x + M.w / 2 + 0.8, 0, 0.3, z0 + 0.04, z0 + 1.3, 'sand', { surface: 'stone', collide: false }); // a step before it
    const S = PALACE.seam;
    gb.B.add('dark', box(0.008, M.h + 0.4, 0.01).translate(S.x, M.y0 + M.h / 2, z0 + 0.008));
    this.col.addBox(M.x, mz + 0.05, M.w / 2 + 0.28, 0.06, 0, M.y0 + M.h + 0.4, 0, { climb: false });
    // tall lamp stands by the mirror and halfway down the room, burning
    for (const [x, z] of [[cx - 4.4, z0 + 1.2], [cx + 4.4, z0 + 1.2], [cx - 4.4, -26], [cx + 4.4, -26]]) this.lamp('moon', x, 1.9, z, { lit: true, stand: 1.8, range: 9, power: 0.8 });
    // the great door: two leaves standing open into the chamber, gilt studs
    for (const sx of [-1, 1]) {
      this.B(cx + sx * 1.45 - 0.04, cx + sx * 1.45 + 0.04, 0, 5.4, -19.9, -18.05, 'woodDark', { collide: false });
      for (let j = 0; j < 6; j++) gb.B.add('gold', new THREE.SphereGeometry(0.04, 6, 4).translate(cx + sx * 1.5, 0.6 + j * 0.85, -19.0));
    }
    // silk hangings on the side walls between the columns
    for (const x of [x0 + 0.02, x1 - 0.02]) for (const z of [-39, -35, -31, -27, -23]) gb.B.add('silk', box(0.02, 7, 1.7).translate(x, 5.5, z));
    // four hanging lanterns from the ceiling
    for (const [x, z] of [[cx - 4, -22], [cx + 4, -22], [cx - 4, -38], [cx + 4, -38]]) this.hangingLantern(x, H, z, 3.2);
  }

  // ---- the servants' stair down from the corridor's east end, and the Hall of Echoes under the
  // Moon Chamber: a low pillared hall where every whisper from the mirror above can be heard
  buildStairAndHall(gb) {
    const Y = HALL_Y;
    // the stair: 20 steps of 0.25 m, 0.6 m deep, going north from z −18 (y 0) to z −30 (y −5)
    for (let i = 1; i <= 20; i++) {
      const top = -0.25 * i, za = -18 - 0.6 * (i - 1), zb = za - 0.6;
      this.B(42, 45, Y - 0.3, top, zb, za, 'sand', { surface: 'stone', carve: false });
    }
    this.B(42, 45, Y - 0.3, Y, -32, -30, 'sand', { surface: 'stone' });                    // the landing
    this.wallZ(-32.6, -18, 45, 45.6, Y - 0.3, 5, []);                                     // east
    this.wallX(41.4, 45.6, -32.6, -32, Y - 0.3, 5, []);                                    // north
    this.B(42, 45.6, 5, 5.3, -32.6, -18, 'plaster');                                      // its roof
    // between the stair and the hall, under the Moon Chamber's east wall: the hall's east wall, a door at the landing
    this.wallZ(-42.6, -16, 41.4, 42, Y - 0.3, 0, [[-31.8, -30.2, 2.4]]);
    this.B(41.4, 42, Y - 0.3, Y, -31.8, -30.2, 'sand', { surface: 'stone' });             // the sill under that door (the wall's gap goes right down)
    this.lamp('stair', 44.75, -1.0, -24, { lit: true, range: 6, power: 0.45 });
    gb.B.add('woodDark', box(0.3, 0.05, 0.25).translate(44.85, -1.06, -24));
    // the hall: floor at −5, ceiling at −0.6 (the chamber floors above sit on it), x 16…41.4, z −42…−16
    this.B(16, 41.4, Y - 0.3, Y, -42, -16, 'sand', { surface: 'stone' });
    this.B(15.4, 42, -0.6, -0.3, -42.6, -15.4, 'sand');
    this.wallZ(-42.6, -15.4, 15.4, 16, Y - 0.3, -0.3, []);
    this.wallX(15.4, 41.4, -42.6, -42, Y - 0.3, -0.3, []);
    this.wallX(15.4, 42, -16, -15.4, Y - 0.3, -0.3, []);
    // thirty-six pillars in six rows, with lotus capitals and bases
    PALACE.hallPillars.length = 0;
    for (const x of [19.5, 23.5, 27.5, 31.5, 35.5, 39.0]) for (const z of [-39.5, -35.5, -31.5, -27.5, -23.5, -19.5]) {
      const r = 0.45, h = -0.6 - Y;
      gb.B.add('buff', new THREE.CylinderGeometry(r, r, h, 14).translate(x, Y + h / 2, z));
      gb.B.add('sand', new THREE.CylinderGeometry(r * 1.6, r * 1.1, 0.45, 14).translate(x, -0.6 - 0.22, z));
      gb.B.add('sand', box(r * 2.6, 0.35, r * 2.6).translate(x, Y + 0.17, z));
      this.col.addCyl(x, z, r, Y, -0.6, { climb: false });
      PALACE.hallPillars.push({ x, z, r });
    }
    // the hall is half dark: four lamps on pillars, burning low
    [[31.5, -27.5, 'hall1', 0.4], [39.0, -35.5, 'hall2', 0.35], [23.5, -39.5, 'hall3', 0.35], [27.5, -19.5, 'hall4', 0.35]].forEach(([x, z, id, power]) => {
      this.lamp(id, x, Y + 2.0, z + 0.55, { lit: true, range: 7, power });
      gb.B.add('woodDark', box(0.3, 0.05, 0.2).translate(x, Y + 1.94, z + 0.45));
    });
    // under the mirror, a round brass grille in the ceiling: where the mirror's whispers come down
    gb.B.add('brass', new THREE.CylinderGeometry(0.6, 0.6, 0.06, 20).translate(33, -0.63, -41.3));
    gb.B.add('dark', new THREE.CylinderGeometry(0.5, 0.5, 0.07, 20).translate(33, -0.64, -41.3));
  }

  // ---- the Hall of Audience (Diwan-i-Aam): the king's great public hall east of the gallery, entered by a
  // portal at the gallery's east end. 60 × 44 m, 14 m high, a nave and two aisles on sixteen gilded
  // columns, a long red runner, hanging lanterns, and at the far end the throne under a gold canopy on a
  // three-step marble dais, in a niche. Domes on its roof (seen from the court).
  buildAudienceHall(gb) {
    const x0 = 52, x1 = 112, z0 = -36, z1 = 8, H = 14, cz = (z0 + z1) / 2;       // cz = −14, level with the portal
    // the vestibule from the gallery's east end: a short roofed passage
    this.B(46.6, 51.4, -0.3, 0, -17.6, -10.4, 'inlay', { surface: 'stone' });
    this.B(46.6, 51.4, 8, 8.3, -17.6, -10.4, 'ceilBlue');
    this.wallX(46.6, 51.4, -17.6, -17, 0, 8, []);
    this.wallX(46.6, 51.4, -11, -10.4, 0, 8, []);
    // floor, roof, walls (the west wall has the portal)
    this.B(x0 - 0.6, x1 + 0.6, -0.3, 0, z0 - 0.6, z1 + 0.6, 'inlay', { surface: 'stone' });
    this.B(x0 - 0.6, x1 + 0.6, H, H + 0.4, z0 - 0.6, z1 + 0.6, 'ceilRed');
    this.wallZ(z0 - 0.6, z1 + 0.6, x0 - 0.6, x0, 0, H, [[-17, -11, 6.5]]);
    this.wallZ(z0 - 0.6, z1 + 0.6, x1, x1 + 0.6, 0, H, []);
    this.wallX(x0 - 0.6, x1 + 0.6, z0 - 0.6, z0, 0, H, []);
    this.wallX(x0 - 0.6, x1 + 0.6, z1, z1 + 0.6, 0, H, []);
    // sixteen gilded columns in two rows, with a gold beam along each row (the arcade: palace-interior.js)
    const rows = [cz - 7, cz + 7], cols = [];
    for (let k = 0; k < 8; k++) cols.push(x0 + 8 + k * 6.4);
    for (const z of rows) for (const x of cols) {
      gb.B.add('buff', new THREE.CylinderGeometry(0.55, 0.68, 11.4, 16).translate(x, 5.7, z));
      gb.B.add('sand', box(1.7, 0.5, 1.7).translate(x, 0.25, z));
      gb.B.add('gold', new THREE.TorusGeometry(0.6, 0.06, 5, 16).rotateX(Math.PI / 2).translate(x, 3.0, z));
      gb.B.add('gold', new THREE.CylinderGeometry(1.15, 0.58, 0.9, 16).translate(x, 11.85, z));
      this.col.addCyl(x, z, 0.68, 0, 12.3, { climb: false });
    }
    for (const z of rows) {
      gb.B.add('gold', box(cols[cols.length - 1] - cols[0] + 2, 0.5, 0.5).translate((cols[0] + cols[cols.length - 1]) / 2, 12.5, z));
    }
    for (let k = 0; k < cols.length; k++) gb.B.add('woodDark', box(0.5, 0.35, z1 - z0 + 0.4).translate(cols[k], H - 0.2, cz));  // roof beams across the width
    // tall arched niches along the north and south walls, between gold pilasters
    for (let x = x0 + 5; x < x1 - 4; x += 6.4) {
      for (const [z, sgn] of [[z0 + 0.04, 1], [z1 - 0.04, -1]]) {
        this.B(x - 1.2, x + 1.2, 0.6, 7.6, sgn > 0 ? z : z - 0.04, sgn > 0 ? z + 0.04 : z, 'dark', { collide: false });
        gb.B.add('gold', box(2.9, 0.18, 0.12).translate(x, 7.7, z + sgn * 0.06));
        gb.B.add('gold', box(0.18, 7.2, 0.12).translate(x - 1.45, 4.2, z + sgn * 0.06));
        gb.B.add('gold', box(0.18, 7.2, 0.12).translate(x + 1.45, 4.2, z + sgn * 0.06));
        gb.B.add('gold', new THREE.ConeGeometry(0.9, 1.1, 4).translate(x, 8.4, z + sgn * 0.06));
        gb.B.add('buff', box(0.7, H - 0.5, 0.3).translate(x + 3.2, (H - 0.5) / 2, z + sgn * 0.15));
      }
    }
    // the throne end: a three-step marble dais across the east end, a niche behind it with a jali screen,
    // the throne itself under a gold canopy on four posts
    const dx = x1 - 10;
    for (let k = 0; k < 3; k++) this.B(dx + k * 2.4, x1, 0, 0.4 * (k + 1), cz - 9 + k * 1.6, cz + 9 - k * 1.6, 'marble', { surface: 'stone' });
    this.B(x1 - 0.8, x1, 1.2, 12.2, cz - 6.5, cz + 6.5, 'dark', { collide: false });                    // the niche
    gb.B.add('jali', box(0.05, 6.6, 11.6).translate(x1 - 0.82, 5.0, cz), 'box');
    gb.B.add('gold', box(0.2, 0.3, 13.4).translate(x1 - 0.7, 12.3, cz));
    gb.B.add('gold', box(0.2, 11.4, 0.3).translate(x1 - 0.7, 6.4, cz - 6.65));
    gb.B.add('gold', box(0.2, 11.4, 0.3).translate(x1 - 0.7, 6.4, cz + 6.65));
    const tx = x1 - 3.6, ty = 1.2;                                        // the throne (on the top step)
    gb.B.add('gold', box(2.8, 0.5, 3.4).translate(tx, ty + 0.25, cz));
    gb.B.add('silk', box(2.4, 0.18, 3.0).translate(tx, ty + 0.6, cz));
    gb.B.add('gold', box(0.3, 2.2, 3.4).translate(tx + 1.2, ty + 1.7, cz));                              // the high back
    gb.B.add('silk', box(0.12, 1.6, 2.8).translate(tx + 1.0, ty + 1.7, cz));
    for (const sz of [-1, 1]) gb.B.add('gold', new THREE.SphereGeometry(0.28, 10, 8).translate(tx - 1.2, ty + 0.9, cz + sz * 1.6));
    for (const [px, pz] of [[tx - 1.6, cz - 2.2], [tx - 1.6, cz + 2.2], [tx + 1.6, cz - 2.2], [tx + 1.6, cz + 2.2]]) {
      gb.B.add('gold', new THREE.CylinderGeometry(0.1, 0.12, 5.4, 10).translate(px, ty + 2.7, pz));
      this.col.addCyl(px, pz, 0.14, ty, ty + 5.4, { climb: false });
    }
    gb.B.add('gold', box(4.4, 0.3, 5.4).translate(tx, ty + 5.5, cz));
    gb.B.add('silk', lathe([[2.4, 0], [2.3, 0.4], [1.6, 1.1], [0.7, 1.6], [0.1, 1.8]], 24).translate(tx, ty + 5.6, cz), 'keep');
    gb.B.add('gold', new THREE.ConeGeometry(0.12, 0.9, 6).translate(tx, ty + 7.5, cz));
    gb.B.add('silk', box(0.04, 1.2, 5.0).translate(tx - 1.7, ty + 4.7, cz));                              // a curtain on the canopy's front edge
    this.col.addBox(x1 - 3.6, cz, 1.7, 1.4, ty, ty + 2.8, 0, { climb: false });
    // hanging lanterns down the nave and one over each aisle at the throne end
    for (let x = x0 + 8; x < x1 - 8; x += 6.4) this.hangingLantern(x + 3.2, H, cz, 3.6);
    for (const z of [cz - 14, cz + 14]) for (let x = x0 + 12; x < x1 - 10; x += 12.8) this.hangingLantern(x, H, z, 2.4);
    // tall brass lamp stands down the aisles, burning, and two flanking the throne
    for (let x = x0 + 12; x < x1 - 10; x += 12.8) for (const z of [cz - 13, cz + 13]) this.lamp('audience', x, 1.9, z, { lit: true, stand: 1.8, range: 10, power: 0.8 });
    for (const sz of [-1, 1]) this.lamp('audience', x1 - 8, 2.4, cz + sz * 5.2, { lit: true, stand: 2.2, range: 10, power: 0.9 });
    // silk hangings behind the first pair of columns, and the king's standards either side of the dais
    for (const z of [z0 + 0.04, z1 - 0.04]) for (const x of [x0 + 12, x0 + 38]) gb.B.add('silk', box(3.4, 8, 0.03).translate(x, 6.5, z + (z < cz ? 0.05 : -0.05)));
    for (const sz of [-1, 1]) {
      gb.B.add('woodDark', new THREE.CylinderGeometry(0.08, 0.1, 9, 6).translate(x1 - 7, 4.5, cz + sz * 8.6));
      gb.B.add('silk', box(0.04, 2.4, 2.2).translate(x1 - 7, 8.0, cz + sz * 8.6 + sz * 1.1));
    }
    // three domes on the roof, white with a gold finial (seen over the walls from the court)
    for (const x of [x0 + 12, (x0 + x1) / 2 - 2, x1 - 14]) {
      gb.B.add('plaster', new THREE.CylinderGeometry(5.5, 5.8, 2.2, 20).translate(x, H + 1.5, cz));
      gb.B.add('plaster', new THREE.SphereGeometry(5.4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, H + 2.6, cz));
      gb.B.add('gold', new THREE.ConeGeometry(0.3, 2.4, 6).translate(x, H + 8.6, cz));
    }
  }


  // ---- what you see over the court's walls: the rest of the palace (unreachable masses)
  buildSkyline(gb) {
    const far = (x0, x1, y1, z0, z1, mat = 'sand') => this.B(x0, x1, 0, y1, z0, z1, mat, { collide: false });
    far(-34, -9, 16, -16, 28);           // the zenana wing, west
    far(34, 50, 14, -8, 24, 'buff');     // the kitchens, east
    far(-14, 74, 19, -84, -50);          // the palace block behind the Moon Chamber
    far(116, 150, 22, -60, 24, 'buff');   // beyond the Hall of Audience
    far(52, 112, 18, 10, 40);             // the court behind its south wall
    for (const [x, z, r, y] of [[0, -64, 6, 19], [50, -64, 5, 19], [-22, 4, 4, 16], [130, -20, 6, 22]]) {
      gb.B.add('plaster', new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, y, z));
      gb.B.add('brass', new THREE.ConeGeometry(0.3, 1.8, 6).translate(x, y + r + 0.8, z));
    }
    // a chhatri on the corner of the kitchen roof
    for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) gb.B.add('buff', new THREE.CylinderGeometry(0.1, 0.12, 1.6, 8).translate(43 + dx, 14.8, 20 + dz));
    gb.B.add('plaster', new THREE.SphereGeometry(1.3, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(43, 15.7, 20));
  }

  zoneAt(x, y, z) {
    const below = y < -1;
    return PALACE.zones.find((r) => (r.any || !!r.below === below) && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ?? null;
  }

  update(dt, t) {
    const p = this.game.player.pos;
    this.lighting.follow?.(p.x, p.z);
    this.lighting.update(t, dt);
    // the light from the oculus is brightest at midday, gone at night
    const k = { day: 1, dusk: 0.5, night: 0.12 }[this.lighting.time] ?? 1;
    this.shaft.material.opacity = 0.03 * k;
    this.pool.material.opacity = 0.18 * k;
  }

  status() {
    const p = this.game.player.pos;
    const z = this.zoneAt(p.x, p.y, p.z);
    return z ? z.name : 'The palace';
  }
}
