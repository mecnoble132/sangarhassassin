// The step-well prison (M2 piece 1, STORY.md "Prison rule" and M2): where Azar wakes after every capture,
// and the escape route Firoz describes in M2. Grey-box, built to be played through.
//
// The route, south to north and then west (yaw 0 looks north, towards −z):
//   1. The cell. One of four along the south side of the flooded court. E at the grate: the third bar from
//      the left is rusted through; it snaps off and levers its neighbours apart (this.gap stops blocking).
//   2. The court. Ankle-deep water, four pillars, the old step-well's terraces rising to a square of night
//      sky 12 m up (street level: the yard's). A jailer walks round it with a lamp (the only moving light). The deepest cell, on the
//      north side, is Firoz's (empty until M2 piece 2). The jailers' stair door (east) is barred.
//   3. The sump and the overflow grate. In the court's west corner the floor drops into deep water. The
//      channel leaves west under an iron grate that stops 1.4 m above the bottom: dive (C) and swim under.
//   4. The overflow channel. 12 m under a rock ceiling, one air pocket after 4.7 m, then 6.2 m more.
//   5. The cistern. Comes up in a big dark tank. Steps up onto a landing in its south-east corner. A lip
//      runs along the south wall 2.2 m above the landing: Space to grab it, shimmy west (D, facing the
//      wall) past a wall torch, W to climb into the niche at the far end. Nobody keeps watch over stored water at
//      night: the jailers' walkway along the north wall is empty, and the cistern is dark but for the torch.
//   6. The well shaft. A passage from the niche to the old well: E to brace, W to climb 9 m.
//   7. The dyers' yard. Pull out onto the rim. The dyers pay a night watchman to guard their vats: he
//      leans by the gate under its lamp and dozes, and now and then wakes and walks round the vats with his
//      lantern. Out through the gate (east wall): campaign.escape, into the city.
//
// Getting seen: the court jailer and the watchman both chase and grab (the watchman shouts "Thief!").
// Either way Azar is thrown back in the cell, with no extra cost (he is already caught), and the bar has
// to be worked again. Takedowns from behind work on both (E), as in the bazaar. A dozing watchman sees
// nothing and hears only what's close (half the distance): crouch past him and he sleeps on; walk and he
// stirs. Once something has woken him he stays awake for a while (WAKEFUL s) before he dozes again.
import * as THREE from 'three';
import { GameScene } from './base.js';
import { Greybox, Chunk, greyboxMaterials } from './chunks.js';
import { flat, toPalette } from '../render/materials.js';
import { makeFlame } from './figures.js';
import { Guard } from '../ai/guard-brain.js';
import { levelNav } from '../collision.js';
import { Npc, OUTFITS, addEyeBand } from '../people.js';
import { dressPrison, PrisonLife, LooseBars, PRY_TIME, SNAP_AT, BEND_AT } from './prison-detail.js';

const TOP = 20;          // the invisible walls go up this far (the court is open to the sky)
const CELL_H = 3.2;      // the cells' ceiling, and the top of the court's lower walls
const WATER = -0.05;     // the surface of the deep water (the sump, the channel, the cistern)
const BOTTOM = -3.0;     // the bottom of the deep water
const LEDGE_Y = 2.8;     // the cistern's lip (and the niche floor beyond it)
const SX = -30.4, SZ = -1.0, SHAFT_BASE = 2.8, SHAFT_H = 9; // the old well shaft
const YARD_Y = SHAFT_BASE + SHAFT_H; // 11.8: the dyers' yard
const BAR_X = 0.833;
// M2: Firoz in the deepest cell, and the jailers' keys by the stair door
const FIROZ_SIT = { x: 3.6, z: -20.4 };   // sitting in the knee-deep water, facing the grate
const FIROZ_FLOOR = -0.6;
const KEYS = { x: 5.86, y: 1.5, z: -13.2 };
const lerpN = (a, b, k) => a + (b - a) * k;
const LEAD_SPEED = 1.25;                  // Azar's walk with Firoz's hand on his shoulder
const TOW = { speed: 0.75, breath: 1.35 }; // towing Firoz under water: slower, and the breath goes faster
const BELOW_NICHE = { x: -30.4, z: -7.6 };   // where Firoz waits in the water to be pulled up
const HAUL_TIME = 9;                      // s on the windlass to bring him up the shaft
const _hand = new THREE.Vector3();      // the loose bar: third from the left in Azar's cell grate (x 0..3)

// the jailers' beats (like the bazaar guards' routes: a pause, and how far either way he looks)
const COURT_BEAT = [
  { x: 5.0, z: -7.6, pause: 3, look: [-1.3, 1.0] }, { x: 5.0, z: -17.0 }, { x: -2.7, z: -17.0, pause: 3, look: [-1.0, 1.0] }, { x: -2.7, z: -7.6 },
];
const WALK_Y = 4.5;      // the jailers' walkway in the cistern (empty: no one watches the water at night)
// the dyers' night watchman: his post by the gate (dozing, facing into the yard), then a slow round of the
// vats with his lantern, a look at each corner, and back. First point: the post (see update()).
const GATE_Z0 = 1.0, GATE_Z1 = 2.6;  // the yard gate in the east wall (x −22)
const POST_YAW = -Math.PI / 2;      // at his post he faces west, into the yard
const WAKEFUL = 45;                 // s awake after anything stirred him
const WATCH_BEAT = [
  { x: -23.1, z: 3.5, y: 11.8, pause: 32 },
  { x: -25.0, z: 5.2, pause: 2.5, look: [-0.9, 0.7] }, { x: -33.6, z: 4.6 }, { x: -37.4, z: -1.5, pause: 3, look: [-1.1, 1.0] },
  { x: -33.2, z: -7.6 }, { x: -26.6, z: -7.6, pause: 2.5, look: [-0.8, 1.0] }, { x: -24.0, z: -2.2 },
];
const JAILER = { outfit: { veil: false, shield: false, spear: false, armour: false }, colors: { coat: 0x4a3a2c, turban: 0x3a3028 } };
const WATCHMAN = { outfit: { veil: false, shield: false, spear: false, armour: false }, colors: { coat: 0x5c5040, turban: 0x8a7a5a } };

export class PrisonScene extends GameScene {
  constructor(game) {
    super(game, 'prison');
    this.title = 'Step-well prison';
    this.outdoor = false;
  }

  async build() {
    const g = this.game;
    const mats = greyboxMaterials(g.T);
    const holder = new Chunk({ id: 'prison', name: 'Prison', bounds: { x0: -41, z0: -23, x1: 7, z1: 9 } });
    const gb = this.gb = new Greybox(mats, this.col, 31);
    // a box by its extents; o.draw: draw only up to this height (the rest is an invisible wall)
    const B = (x0, x1, z0, z1, y0, y1, mat = 'sand', o = {}) => {
      const top = o.draw ?? y1;
      if (top > y0) gb.block((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, top - y0, z1 - z0, mat, { ...o, collide: false });
      if (o.collide !== false) this.col.addBox((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, y0, y1, 0, { surface: o.surface ?? 'stone', climb: o.climb === true, hang: o.hang === true });
    };
    this.B = B;
    this.buildCourt(B, mats);
    this.buildChannel(B);
    this.buildCistern(B);
    this.buildShaftAndYard(B);
    const glow = dressPrison(gb); // carving, arches, chains, lamps: visual only (prison-detail.js)
    gb.flushInto(holder);
    this.scene.add(holder.detail);
    holder.detail.visible = true;
    this.buildWater();
    this.life = new PrisonLife(this.scene, glow, mats.iron);
    this.buildJailers(); // before the lighting: their lamps are torches, set up by it
    this.buildFiroz();

    this.makeLighting({ sky: false, sun: false, background: [0.01, 0.012, 0.016], fog: { color: [0.02, 0.025, 0.03], density: 0.028 }, hemi: 0.95, env: 0.32 }); // ambient: what you see (the gem and the jailers go by lightLevel, not this)

    this.spawns.cell = { pos: new THREE.Vector3(1.9, 0, -3.0), yaw: 0 }; // on the straw, facing the grate
    this.spawns.default = this.spawns.cell;
    // test spawns (index.html?scene=prison, then the console: game.activate(game.active, 'cistern'))
    this.spawns.cistern = { pos: new THREE.Vector3(-20.5, 0.6, -8.0), yaw: Math.PI / 2 };
    this.spawns.shaft = { pos: new THREE.Vector3(SX, SHAFT_BASE, -4.0), yaw: Math.PI };
    this.spawns.yard = { pos: new THREE.Vector3(SX, YARD_Y, -2.4), yaw: -Math.PI / 2 };

    // drips into the water, now and then from far up the terraces
    let drip = 1;
    this.sound = {
      indoor: true,
      update: (a, dt) => {
        drip -= dt;
        if (drip <= 0) { a.drip(0.05 + Math.random() * 0.05); drip = 0.5 + Math.random() * 2.2; }
      },
    };

    this.interactions.add({
      id: 'grate', position: { x: BAR_X, y: 1.0, z: -5.8 }, radius: 1.5,
      label: 'Wrench the rusted bar out',
      when: () => !this.barOpen && !this.bending,
      onUse: () => this.bendBar(),
    });
    // M2: Firoz
    this.interactions.add({
      id: 'firoz', position: { x: 3.0, y: 1.0, z: -18.0 }, radius: 1.6,
      label: 'Speak to the old man',
      when: () => this.firozHere && !this.fz.talked && this.fz.state === 'cell' && !this.game.dialogue.isPlaying,
      onUse: () => this.talkToFiroz(),
    });
    this.interactions.add({
      id: 'keys', position: { x: KEYS.x - 0.2, y: KEYS.y, z: KEYS.z }, radius: 1.3,
      label: "Take the jailers' keys",
      when: () => this.firozHere && !this.fz.keys,
      onUse: () => this.takeKeys(),
    });
    this.interactions.add({
      id: 'firozGate', position: { x: 2.0, y: 1.0, z: -18.0 }, radius: 1.5,
      label: "Unlock Firoz's cell",
      when: () => this.firozHere && this.fz.keys && this.fz.talked && this.fz.state === 'cell' && !this.game.dialogue.isPlaying,
      onUse: () => this.unlockFiroz(),
    });
    this.interactions.add({
      id: 'firozPull', position: { x: BELOW_NICHE.x, y: LEDGE_Y + 0.5, z: -6.6 }, radius: 1.6,
      label: 'Reach down and pull Firoz up',
      when: () => this.firozHere && this.fz.state === 'belowNiche' && this.game.player.pos.y > LEDGE_Y - 0.3,
      onUse: () => this.pullFirozUp(),
    });
    this.interactions.add({
      id: 'wellRope', position: { x: SX + 0.9, y: YARD_Y + 1.0, z: SZ }, radius: 1.7,
      label: 'Let the well rope down to Firoz',
      when: () => this.firozHere && !this.fz.ropeDown && this.firozAtShaftFoot(),
      onUse: () => this.lowerRope(),
    });
    this.interactions.add({
      id: 'windlass', position: { x: SX + 0.9, y: YARD_Y + 1.0, z: SZ }, radius: 1.7,
      label: 'Wind the windlass (hold on: it creaks)',
      when: () => this.firozHere && this.fz.state === 'onRope' && !this.fz.winding,
      onUse: () => { this.fz.winding = true; },
    });
  }

  // ------------------------------------------------------------------ building
  /** The cells, the flooded court, its pillars and terraces, Firoz's cell, the sump. */
  buildCourt(B, mats) {
    // floor (top 0, under ankle-deep water), leaving a hole for the sump at x −6…−3.6, z −15.5…−11
    const fl = { surface: 'water', climb: true }; // climbable: you climb out of the sump onto it
    B(-3.6, 6, -18, -2.1, -3.2, 0, 'sand', fl);
    B(-6, -3.6, -11, -2.1, -3.2, 0, 'sand', fl);
    B(-6, -3.6, -18, -15.5, -3.2, 0, 'sand', fl);
    B(-6, -3.6, -15.5, -11, -3.2, BOTTOM, 'sand');           // the sump's bottom
    // the walls round the court and the cells: drawn up to the terraces, invisible above
    const wall = { draw: CELL_H };
    B(-6.6, 6.6, -2.1, -1.5, -3.2, TOP, 'sand', wall);         // south (the cells' back wall)
    B(6, 6.6, -18.6, -1.5, -3.2, TOP, 'sand', wall);           // east
    B(-6.6, 1.5, -18.6, -18, -3.2, TOP, 'sand', wall);         // north, west of Firoz's cell
    B(4.5, 6.6, -18.6, -18, -3.2, TOP, 'sand', wall);          // north, east of it
    B(1.5, 4.5, -18.6, -18, 2.6, TOP, 'sand', wall);           // over its door
    B(-6.6, -6, -12.25, -1.5, -3.2, TOP, 'sand', wall);        // west, south of the channel
    B(-6.6, -6, -18.6, -14.25, -3.2, TOP, 'sand', wall);       // west, north of it
    B(-6.6, -6, -14.25, -12.25, 2.5, TOP, 'sand', wall);       // over the channel's mouth
    // the cells: four along the south side, 2.7 m wide, a ceiling at 3.2 m, grates on the court side
    for (const x of [-3, 0, 3]) B(x - 0.15, x + 0.15, -6, -2.1, 0, CELL_H);
    B(-6, 6, -6.1, -2.1, CELL_H, CELL_H + 0.4, 'buff');
    for (const x0 of [-6, -3, 0, 3]) {
      const bars = this.grate(x0 + 0.15, x0 + 2.85, -6, 0, CELL_H);
      if (x0 === 0) this.makeLooseBars(bars);
      if (x0 !== 0) B(x0 + 0.15, x0 + 2.85, -6.05, -5.95, 0, CELL_H, 'sand', { draw: 0 });
    }
    // Azar's cell grate: solid either side of the loose bar; the gap is shut until the bar is bent
    B(0.15, BAR_X - 0.45, -6.05, -5.95, 0, CELL_H, 'sand', { draw: 0 });
    B(BAR_X + 0.45, 2.85, -6.05, -5.95, 0, CELL_H, 'sand', { draw: 0 });
    this.gap = this.col.addBox(BAR_X, -6, 0.45, 0.05, 0, CELL_H, 0, { climb: false });
    // straw and a water pot in each cell
    for (const x0 of [-6, -3, 0, 3]) this.gb.block(x0 + 1.9, 0, -3.0, 1.1, 0.12, 1.4, 'hay', { collide: false });
    // pillars (cover from the jailer's lamp), up to the terraces' top
    for (const [x, z] of [[-0.8, -10.5], [3.2, -10.5], [-0.8, -14.2], [3.2, -14.2]]) B(x - 0.45, x + 0.45, z - 0.45, z + 0.45, 0, TOP, 'buff', { draw: YARD_Y });
    // the old step-well's terraces: each level steps back 0.9 m, up to street level, 12 m above the water
    const TER = (YARD_Y - CELL_H) / 4; // four levels, up to the street (the yard's level)
    for (let k = 0; k < 4; k++) {
      const o = 0.9 * k, y0 = CELL_H + TER * k, y1 = y0 + TER, x0 = -6.6 - o, x1 = 6.6 + o, z0 = -18.6 - o, z1 = -1.5 + o;
      const vis = { collide: false };
      B(x0 - 0.9, x1 + 0.9, z1, z1 + 0.9, y0, y1, 'buff', vis);
      B(x0 - 0.9, x1 + 0.9, z0 - 0.9, z0, y0, y1, 'buff', vis);
      B(x0 - 0.9, x0, z0, z1, y0, y1, 'buff', vis);
      B(x1, x1 + 0.9, z0, z1, y0, y1, 'buff', vis);
      // a flight of steps down each level's east side (the old way down to the water)
      for (let s = 0; s < 6; s++) B(x1 - 0.5, x1, z0 + 2 + s * 0.5, z0 + 2.5 + s * 0.5, y0, y0 + TER / 6 * (6 - s), 'sand', vis);
    }
    // the sky: a dark square at the top of the well, a little moonlit
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(40, 44), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.035, 0.05, 0.09), fog: false }));
    sky.rotation.x = Math.PI / 2; sky.position.set(0, YARD_Y + 3, -10.05);
    this.scene.add(sky);
    // the jailers' stair door (east wall), barred
    this.gb.block(5.98, 0, -12, 0.04, 2.2, 1.2, 'dark', { collide: false });
    this.grate(-12.6, -11.4, 5.9, 0, 2.2, 'x');
    // Firoz's cell: the deepest, down in the north wall, knee-deep, behind a grate that stays locked
    B(1.5, 4.5, -21.9, -18.6, -3.2, -0.6, 'sand', fl);
    B(1.2, 1.5, -22.2, -18.6, -3.2, 2.6); B(4.5, 4.8, -22.2, -18.6, -3.2, 2.6);
    B(1.2, 4.8, -22.2, -21.9, -3.2, 2.6); B(1.2, 4.8, -22.2, -18.6, 2.6, 3.0, 'buff');
    // its grate swings open on a hinge at the west end once unlocked (M2: the jailers' keys)
    const fg = this.grate(1.5, 4.5, -18.3, -0.6, 2.6);
    this.firozGate = new THREE.Group();
    this.firozGate.position.set(1.5, 0, -18.3);
    this.scene.add(this.firozGate);
    this.firozGate.attach(fg);
    this.firozGateCol = this.col.addBox(3.0, -18.3, 1.5, 0.05, -0.6, 2.6, 0, { climb: false });
    // the jailers' keys on a peg by the stair door, in the lamp's light
    this.gb.block(KEYS.x + 0.04, KEYS.y + 0.02, KEYS.z, 0.1, 0.05, 0.05, 'woodDark', { collide: false });
    const keys = this.keysMesh = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 5, 14), this.gb.mats.iron);
    ring.rotation.y = Math.PI / 2; keys.add(ring);
    for (let i = 0; i < 3; i++) {
      const k = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.13, 0.02), this.gb.mats.iron);
      k.position.set(0, -0.1, (i - 1) * 0.025); k.rotation.x = (i - 1) * 0.25; keys.add(k);
    }
    keys.position.set(KEYS.x, KEYS.y, KEYS.z);
    this.scene.add(keys);
    // a lamp by the stair door: dim, but the court isn't pitch black
    this.lamp(new THREE.Vector3(5.82, 2.1, -10.5), new THREE.Vector3(-1, 0, 0), { power: 0.45, range: 7 });
  }

  /** The overflow grate in the court's west wall, and the channel under the rock to the cistern. */
  buildChannel(B) {
    const z0 = -14.25, z1 = -12.25;
    // (the rock is drawn only to the court's ledge: above it, it would bury the west terraces; the cistern
    // gets its east face as a thin slab of its own)
    const rock = { draw: CELL_H };
    B(-18.6, -6.6, -12.25, -4, -3.2, 9, 'sand', rock);        // rock either side of the channel
    B(-18.6, -6.6, -22, -14.25, -3.2, 9, 'sand', rock);
    B(-18.6, -18.2, -19.6, -5, CELL_H, 9, 'sand', { collide: false });
    B(-18.6, -6, z0, z1, -3.2, BOTTOM);                        // its bottom
    B(-11, -6.6, z0, z1, -0.9, 9, 'sand', rock);                          // the rock ceiling, under the water
    B(-12.4, -11, z0, z1, 1.2, 9, 'sand', rock);                          // the air pocket: a crack up into the rock
    B(-18.6, -12.4, z0, z1, -0.9, 9, 'sand', rock);
    // the grate across the mouth: down to 1.4 m above the bottom; you dive under it
    this.grate(z0, z1, -6.3, -1.6, 2.5, 'x');
    B(-6.35, -6.25, z0, z1, -1.6, 2.5, 'sand', { draw: -2 });
  }

  /** The cistern: deep water, the landing, the lip along the south wall, the jailers' walkway, the niche. */
  buildCistern(B) {
    const x0 = -32, x1 = -18.6;
    B(x0, x1, -19, -7, -3.2, BOTTOM);                          // its bottom
    B(-32.6, x1, -19.6, -19, -3.2, 9);                          // north wall
    B(-32.6, x0, -19.6, -5, -3.2, 9);                           // west wall
    B(-32.6, -18, -19.6, -5, 9, 9.6, 'buff');                   // the roof
    // south wall: the lower part (its top is the niche floor), the wall above it with the niche
    B(x0, x1, -7, -5, -3.2, LEDGE_Y);
    B(-29.4, x1, -7, -5, LEDGE_Y, 9);
    B(x0, -31.4, -7, -5, LEDGE_Y, 9);
    B(-31.4, -29.4, -7, -5, LEDGE_Y + 2.2, 9);                  // the niche's lintel: an opening 2.2 m high
    // the lip: 0.25 m deep, from above the landing to past the niche; hangable (and only it)
    B(-31.9, -23.3, -7.25, -7, LEDGE_Y - 0.2, LEDGE_Y, 'buff', { hang: true, climb: true });
    // the landing in the south-east corner, steps up to it out of the water (as on the movement course)
    // (0.4 m each, so you walk up them out of the water)
    [-1.6, -1.2, -0.8, -0.4, 0.0, 0.3].forEach((top, i) => {
      // (only at the landing's east end, in the dark, away from the torch and the jailer's stop)
      B(-21.2, x1, -12 + i * 0.5, -11.5 + i * 0.5, -3.2, top, 'sand', { surface: top < WATER ? 'water' : 'stone', climb: true });
    });
    B(-24.5, x1, -9, -7, -3.2, 0.6, 'sand', { climb: true });
    // the jailers' walkway along the north wall, 4.5 m up, and its door at the east end
    B(-31.4, -19.2, -19, -16.6, WALK_Y - 0.3, WALK_Y, 'buff');
    this.gb.block(-19.9, WALK_Y, -18.98, 1.1, 2.1, 0.04, 'dark', { collide: false });
    // the torch on the south wall over the lip: the one lit stretch of the way across
    // (on the first stretch past the landing: a short lit gap to get across while he looks away, then dark)
    this.lamp(new THREE.Vector3(-25.2, 3.9, -7.02), new THREE.Vector3(0, 0, -1), { power: 0.65, range: 5.5, bracket: true });
  }

  /** The passage from the niche, the old well shaft, and the dyers' yard at the top. */
  buildShaftAndYard(B) {
    B(-32.6, -28.2, -5, 1.2, -3.2, SHAFT_BASE);                // the floor of the passage and the shaft
    B(-32, -31.4, -5, -3, SHAFT_BASE, 9); B(-29.4, -28.8, -5, -3, SHAFT_BASE, 9); // passage walls
    B(-31.4, -29.4, -5, -3, SHAFT_BASE + 2.2, 9, 'buff');      // its ceiling
    // the shaft (as on the movement course): walls 1.4 m thick round a 1.2 m square, a doorway on the north
    const b = SHAFT_BASE, H = SHAFT_H;
    const cl = { climb: true }; // W at the top pulls you out onto the rim
    B(SX - 2.0, SX - 0.6, SZ - 2, SZ + 2, b, b + H, 'sand', cl);
    B(SX + 0.6, SX + 2.0, SZ - 2, SZ + 2, b, b + H, 'sand', cl);
    B(SX - 0.6, SX + 0.6, SZ + 0.6, SZ + 2.0, b, b + H, 'buff', cl);
    B(SX - 0.6, SX + 0.6, SZ - 2.0, SZ - 0.6, b + 2.2, b + H, 'buff', cl);
    this.gb.block(SX, b, SZ, 1.2, 0.02, 1.2, 'clay', { collide: false });
    // the dyers' yard: floor round the shaft's mouth, low walls, vats and cloth hung to dry
    const y = YARD_Y, yd = { surface: 'stone', climb: true };
    B(-40, SX - 0.6, -10, 8, 9, y, 'paving', yd);
    B(SX + 0.6, -22, -10, 8, 9, y, 'paving', yd);
    B(SX - 0.6, SX + 0.6, -10, SZ - 0.6, 9, y, 'paving', yd);
    B(SX - 0.6, SX + 0.6, SZ + 0.6, 8, 9, y, 'paving', yd);
    // its walls: the backs of the dyers' houses, 5 m (nothing to climb: the way on is through the city)
    B(-40.4, -40, -10, 8, y, y + 5, 'plaster');
    // the east wall, with the yard gate in it (the way out) and a short dark lane beyond
    B(-22, -21.6, -10, GATE_Z0, y, y + 5, 'plaster'); B(-22, -21.6, GATE_Z1, 8, y, y + 5, 'plaster');
    B(-22, -21.6, GATE_Z0, GATE_Z1, y + 2.6, y + 5, 'plaster');
    B(-21.6, -17, GATE_Z0 - 0.4, GATE_Z1 + 0.4, 9, y, 'paving', yd);
    B(-21.6, -17, GATE_Z0 - 0.8, GATE_Z0 - 0.4, y, y + 5, 'plaster'); B(-21.6, -17, GATE_Z1 + 0.4, GATE_Z1 + 0.8, y, y + 5, 'plaster');
    this.gb.block(-17.2, y, (GATE_Z0 + GATE_Z1) / 2, 0.04, 3.4, GATE_Z1 - GATE_Z0 + 0.8, 'dark', { collide: false });
    this.col.addBox(-17.1, (GATE_Z0 + GATE_Z1) / 2, 0.1, (GATE_Z1 - GATE_Z0) / 2 + 0.4, y, y + 3.4, 0, { climb: false }); // the lane's end: solid
    // one gate leaf, swung open outwards against the lane wall
    this.gb.block(-20.85, y, GATE_Z0 - 0.33, 1.4, 2.5, 0.08, 'woodDark', { collide: false });
    // his stool by the post, and a water jug
    this.gb.block(-22.55, y, 3.5, 0.4, 0.45, 0.4, 'woodDark', { collide: false });
    B(-40.4, -21.6, -10.4, -10, y, y + 5, 'plaster'); B(-40.4, -21.6, 8, 8.4, y, y + 5, 'plaster');
    this.yardRim = { x: SX, z: SZ };
    // the well's windlass: two posts on the rim, a beam with a drum, and a rope that can be let down
    for (const dx of [-1.05, 1.05]) {
      this.gb.block(SX + dx, y, SZ, 0.16, 1.9, 0.16, 'woodDark', { collide: false });
      this.col.addCyl(SX + dx, SZ, 0.1, y, y + 1.9, { climb: false });
    }
    this.gb.block(SX, y + 1.75, SZ, 2.3, 0.12, 0.12, 'woodDark', { collide: false });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.9, 10), this.gb.mats.woodDark);
    drum.rotation.z = Math.PI / 2; drum.position.set(SX, y + 1.6, SZ); this.scene.add(drum);
    this.gb.block(SX + 0.62, y + 1.38, SZ, 0.05, 0.3, 0.05, 'woodDark', { collide: false }); // the handle
    const rope = this.wellRope = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 5), this.gb.mats.rope);
    rope.visible = false; this.scene.add(rope);
    this.setRope(SHAFT_BASE + 0.25);
    const dye = [[0x1d2f6e, -35, -5], [0x8c1f1f, -35, 2], [0xc9a020, -26, 3], [0x1d2f6e, -26, -6]];
    for (const [c, x, z] of dye) {
      const vat = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.9, 16), this.gb.mats.clay);
      vat.position.set(x, y + 0.45, z); this.scene.add(vat);
      const liq = new THREE.Mesh(new THREE.CircleGeometry(0.92, 16), flat(c, 0.15));
      liq.rotation.x = -Math.PI / 2; liq.position.set(x, y + 0.82, z); this.scene.add(toPalette(liq));
      this.col.addCyl(x, z, 1.1, y, y + 0.9, { climb: false });
    }
    // the night sky over the yard, and a lamp by its gate
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.04, 0.06, 0.11), fog: false }));
    sky.rotation.x = Math.PI / 2; sky.position.set(-31, y + 5.1, -1); this.scene.add(sky);
    this.lamp(new THREE.Vector3(-22.2, y + 2.0, 0), new THREE.Vector3(-1, 0, 0), { power: 0.6, range: 9 });
  }

  /** Iron bars between a and b along x (or along z with axis 'x': a wall facing x), from y0 to y1. */
  grate(a, b, at, y0, y1, axis = 'z') {
    const iron = this.gb.mats.iron, n = Math.max(2, Math.round((b - a) / 0.3)) + 1;
    const grp = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const u = a + 0.15 + i * ((b - a - 0.3) / (n - 1));
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, y1 - y0, 6), iron);
      if (axis === 'z') bar.position.set(u, (y0 + y1) / 2, at); else bar.position.set(at, (y0 + y1) / 2, u);
      grp.add(bar);
    }
    for (const yy of [y0 + 0.15, y1 - 0.2]) {
      const r = new THREE.Mesh(axis === 'z' ? new THREE.BoxGeometry(b - a, 0.06, 0.06) : new THREE.BoxGeometry(0.06, 0.06, b - a), iron);
      if (axis === 'z') r.position.set((a + b) / 2, yy, at); else r.position.set(at, yy, (a + b) / 2);
      grp.add(r);
    }
    this.scene.add(grp);
    return grp;
  }

  /** The third bar of Azar's grate and the one each side of it, swapped for ones that can break and bend. */
  makeLooseBars(grp) {
    const three = [grp.children[1], grp.children[2], grp.children[3]];
    const xs = three.map((m) => m.position.x);
    grp.remove(...three);
    for (const m of three) m.geometry.dispose();
    this.looseBars = new LooseBars(this.scene, this.gb.mats.iron, xs, -6, CELL_H);
  }

  /** A fixed lamp (a torch for lighting.js). */
  lamp(pos, normal, { power = 1, range = 8, bracket = false } = {}) {
    const flame = makeFlame(0.45);
    flame.position.copy(pos);
    this.scene.add(flame);
    if (bracket) this.gb.block(pos.x, pos.y - 0.35, pos.z - normal.z * 0.12, 0.12, 0.3, 0.12, 'woodDark', { collide: false });
    const tr = { pos: pos.clone(), normal: normal.clone(), lit: true, intensity: 0, range, power, flame, sound: 'lamp' };
    this.torches.push(tr);
    return tr;
  }

  /** The deep water: the sump, the channel, the cistern (one dark sheet each). */
  buildWater() {
    // dark teal with a faint glow of its own, so it reads in the dark (looks only: lightLevel doesn't see it)
    const mat = new THREE.MeshStandardMaterial({ color: 0x24525a, emissive: 0x0b2a30, emissiveIntensity: 1, roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false });
    const sheet = (x0, x1, z0, z1, y, mm = mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mm);
      m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      m.userData.noAO = true;
      this.scene.add(m);
    };
    for (const [x0, x1, z0, z1] of [[-6, -3.6, -15.5, -11], [-18.6, -6, -14.25, -12.25], [-32, -18.6, -19, -7]]) {
      this.col.addWater(x0, z0, x1, z1, WATER);
      sheet(x0, x1, z0, z1, WATER);
    }
    // the ankle-deep water over the court, the cells and Firoz's cell (no swimming: just wet feet)
    const shallow = new THREE.MeshStandardMaterial({ color: 0x1c3438, emissive: 0x06161a, emissiveIntensity: 1, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.55, depthWrite: false });
    // (not over the sump, so the deep water there shows its own colour: the way out)
    for (const [x0, x1, z0, z1] of [[-3.6, 6, -21.9, -2.1], [-6, -3.6, -11, -2.1], [-6, -3.6, -18, -15.5]]) sheet(x0, x1, z0, z1, 0.06, shallow);
  }

  // ------------------------------------------------------------------ Firoz (M2 piece 2)
  // In the deepest cell, sitting in the water, a white cloth over his eyes. Azar talks to him through the
  // grate, takes the jailers' keys from their peg by the stair door, unlocks the cell (loud: the jailer
  // may hear), and Firoz comes out and puts his hand on Azar's shoulder: from then on Azar walks, never
  // runs or jumps, at Firoz's pace (player.leading). Firoz follows in Azar's steps, a pace behind; the
  // jailer can see him as well as Azar. If Azar swims, climbs or gets too far ahead, Firoz stops and waits
  // where he is, and takes the shoulder again when Azar comes back to him.
  // Only there in M2 (or started from the menu); never after he is rescued.
  /** The well rope, from the drum down to y (the bucket end). */
  setRope(yEnd) {
    const top = YARD_Y + 1.5, r = this.wellRope;
    r.scale.y = Math.max(0.05, top - yEnd);
    r.position.set(SX, (top + yEnd) / 2, SZ + 0.17);
  }

  buildFiroz() {
    const g = this.game;
    const f = this.firoz = new Npc(g, this.scene, { ...OUTFITS.firoz, name: 'firoz' });
    addEyeBand(f); // the white cloth over his eyes
    f.body.root.rotation.order = 'YXZ'; // so he can lie in the water (pitch after yaw)
    this.fz = { state: 'cell', talked: false, keys: false, trail: [], gateA: 0, opening: false, riseT: 0, noiseT: 0, waitSaid: false, said: {}, swimPath: null, haul: 0, ropeDown: false, out: false };
  }

  /** Is Firoz in the prison now? M2 (or a test from the menu), and not yet rescued. */
  get firozHere() {
    const c = this.game.campaign;
    if (!c) return true;
    let rescued = false;
    try { rescued = c.flag('firoz_rescued'); } catch { rescued = false; }
    return !rescued && (!c.inPrison || c.currentMission?.id === 'M2');
  }

  resetFiroz() {
    const fz = this.fz, f = this.firoz;
    Object.assign(fz, { state: 'cell', keys: false, trail: [], gateA: 0, opening: false, riseT: 0, waitSaid: false, swimPath: null, haul: 0, ropeDown: false, out: false });
    fz.said = { ...fz.said, tow: false, wall: false, pull: false, shaft: false, up: false };
    this.wellRope.visible = false; this.setRope(SHAFT_BASE + 0.25);
    this.game.player.towing = null;
    f.body.root.rotation.x = 0;
    // (talked stays: he remembers Azar)
    this.firozGate.rotation.y = 0;
    this.firozGateCol.solid = true;
    this.keysMesh.visible = true;
    f.visible = this.firozHere;
    f.place(FIROZ_SIT.x, FIROZ_SIT.z, 0);
    f.pos.y = FIROZ_FLOOR - 0.45; // sitting: the water hides his legs
    f.gesture = null; f.look = null;
    this.game.player.leading = null;
  }

  talkToFiroz() {
    const g = this.game;
    this.fz.talked = true;
    g.objectives.complete('firoz'); // M2 (in a test from the menu there is no M2: nothing happens)
    g.dialogue.play('m2.firoz_meet').then(() => {
      if (!this.fz.keys && !g.dialogue.isPlaying) g.dialogue.play('m2.keys_hint');
    });
  }

  takeKeys() {
    const g = this.game;
    this.fz.keys = true;
    this.keysMesh.visible = false;
    if (g.audio.ready) g.audio.creak?.(new THREE.Vector3(KEYS.x, KEYS.y, KEYS.z), { f: 2400, fEnd: 2100, dur: 0.25, gain: 0.04, bp: 3000 });
    this.guard.hear(new THREE.Vector3(KEYS.x, 0, KEYS.z), 3.5, 'keys', g.clock.t);
    g.ui.message("The jailers' keys", 2);
  }

  unlockFiroz() {
    const g = this.game, fz = this.fz;
    fz.opening = true;
    fz.state = 'rising';
    g.objectives.complete('free');
    fz.riseT = 0;
    this.firozGateCol.solid = false;
    if (g.audio.ready) g.audio.creak(new THREE.Vector3(2.0, 1, -18.3), { f: 120, fEnd: 70, dur: 1.4, gain: 0.12, bp: 700 });
    // the lock and the hinge are loud: the jailer may come to look
    this.guard.hear(new THREE.Vector3(2.0, 0, -18.3), 9, 'bar', g.clock.t);
  }

  /** Firoz down at the foot of the shaft (or in the passage to it), and Azar up in the yard. */
  firozAtShaftFoot() {
    const f = this.firoz, P = this.game.player;
    return (this.fz.state === 'wait') && Math.abs(f.pos.y - SHAFT_BASE) < 0.4 && f.pos.z > -5.2
      && Math.abs(f.pos.x - SX) < 1.6 && P.pos.y > YARD_Y - 0.3;
  }

  say(key, id) {
    const fz = this.fz, g = this.game;
    if (fz.said[key]) return;
    fz.said[key] = true;
    g.dialogue.play(id);
  }

  pullFirozUp() {
    const g = this.game, fz = this.fz;
    fz.state = 'pulling'; fz.pullT = 0;
    this.say('pull', 'm2.firoz_pull');
    if (g.audio.ready) g.audio.creak?.(new THREE.Vector3(BELOW_NICHE.x, LEDGE_Y, -7), { f: 180, fEnd: 120, dur: 0.6, gain: 0.05, bp: 600 });
    this.guard.hear(new THREE.Vector3(BELOW_NICHE.x, LEDGE_Y, -7), 6, 'splash', g.clock.t);
  }

  lowerRope() {
    const fz = this.fz, f = this.firoz;
    fz.ropeDown = true;
    this.wellRope.visible = true;
    this.setRope(SHAFT_BASE + 0.25);
    // he feels for it and takes hold, in the middle of the shaft
    fz.state = 'toRope';
    f.walkTo([[SX, Math.max(f.pos.z, -2.6)], [SX, SZ]], 0.6);
    if (this.game.audio.ready) this.game.audio.creak(new THREE.Vector3(SX, YARD_Y + 1.5, SZ), { f: 260, fEnd: 200, dur: 0.8, gain: 0.05, bp: 900 });
  }

  updateFiroz(dt, t) {
    const f = this.firoz, fz = this.fz, g = this.game, P = g.player;
    if (!f.visible) return;
    // the grate swinging open
    if (fz.opening) {
      fz.gateA = Math.min(1, fz.gateA + dt / 1.4);
      this.firozGate.rotation.y = 1.7 * (1 - (1 - fz.gateA) ** 2);
      this.lighting.invalidateShadows(); // it casts a shadow: Low's static shadows must follow it
      if (fz.gateA >= 1) fz.opening = false;
    }
    const ground = () => this.col.ground(f.pos.x, f.pos.z, 0.15, f.pos.y + 0.46).y;
    if (fz.state === 'cell') {
      // blind: he turns his head to footsteps nearby
      const d = Math.hypot(P.pos.x - f.pos.x, P.pos.z - f.pos.z);
      f.look = d < 5 && P.hSpeed > 0.3 ? P.pos.clone().setY(P.pos.y + 1.5) : (d < 2.5 ? f.look : null);
    } else if (fz.state === 'rising') {
      fz.riseT += dt;
      f.pos.y = Math.min(FIROZ_FLOOR, FIROZ_FLOOR - 0.45 + fz.riseT * 0.45);
      if (fz.riseT > 1.1) {
        fz.state = 'leaving';
        f.walkTo([[3.0, -19.4], [3.0, -17.4]], 0.7);
      }
    } else if (fz.state === 'leaving') {
      f.pos.y = ground();
      if (!f.path) { // out in the court: his hand out for Azar's shoulder
        fz.state = 'wait';
        g.dialogue.play('m2.firoz_take');
      }
    } else if (fz.state === 'tow') {
      // in the water holding Azar's belt: in his wake, lying in the water (his feet 1.9 m behind Azar,
      // his hands at Azar's belt)
      const tr = fz.trail, last = tr[tr.length - 1];
      if (P.swim.active && (!last || last.distanceTo(P.pos) > 0.2)) tr.push(P.pos.clone());
      let target = null;
      for (let i = tr.length - 1; i >= 0; i--) if (tr[i].distanceTo(P.pos) >= 1.9) { target = tr[i]; tr.splice(0, i); break; }
      if (target) this.swimToward(target, Math.min(2.4, 0.4 + target.distanceTo(f.pos) * 2.5), dt);
      if (!P.swim.active && P.grounded) {
        // Azar out of the water: in the cistern, onto the landing; anywhere else, back where he started
        P.towing = null;
        f.body.root.rotation.x = 0;
        if (P.pos.x < -18.6) {
          fz.state = 'toWall';
          fz.swimPath = [new THREE.Vector3(-21.6, WATER - 0.55, -7.8), new THREE.Vector3(BELOW_NICHE.x, WATER - 0.55, BELOW_NICHE.z)];
          this.say('wall', 'm2.firoz_wall');
        } else {
          const back = P.lastDry ? P.lastDry : P.pos;
          f.place(back.x + 0.6, back.z + 0.6); f.pos.y = this.col.ground(f.pos.x, f.pos.z, 0.15, back.y + 0.5).y;
          fz.state = 'wait';
        }
      }
      f.update(dt, t); this.layInWater(f, 1.35);
      return;
    } else if (fz.state === 'toWall') {
      // along the south wall, under the ledge, in the dark water: slow and quiet
      const w = fz.swimPath[0];
      if (w) {
        this.swimToward(w, 0.5, dt);
        if (Math.hypot(w.x - f.pos.x, w.z - f.pos.z) < 0.2) fz.swimPath.shift();
      } else fz.state = 'belowNiche';
      f.update(dt, t); this.layInWater(f, 1.1);
      return;
    } else if (fz.state === 'belowNiche') {
      // treading water, face up to the niche, waiting for Azar's hand
      f.pos.set(BELOW_NICHE.x, WATER - 1.3, BELOW_NICHE.z);
      f.body.yaw = 0; // facing the wall (the south wall, +z)
      f.update(dt, t); this.layInWater(f, 0.35);
      return;
    } else if (fz.state === 'pulling') {
      fz.pullT += dt;
      const k = Math.min(1, fz.pullT / 2.6), e = k * k * (3 - 2 * k);
      f.pos.set(BELOW_NICHE.x, lerpN(WATER - 1.3, LEDGE_Y, e), lerpN(BELOW_NICHE.z, -6.3, e));
      f.body.yaw = 0;
      f.update(dt, t); f.body.root.rotation.x = 0;
      if (k >= 1) { fz.state = 'wait'; f.pos.y = LEDGE_Y; }
      return;
    } else if (fz.state === 'toRope') {
      f.pos.y = SHAFT_BASE;
      if (!f.path) { fz.state = 'onRope'; fz.haul = 0; fz.winding = false; }
    } else if (fz.state === 'onRope') {
      // Azar on the windlass: he comes up while Azar stays at the handle; each turn creaks
      const atHandle = Math.hypot(P.pos.x - (SX + 0.9), P.pos.z - SZ) < 1.8 && P.pos.y > YARD_Y - 0.3;
      if (fz.winding && atHandle && P.hSpeed < 0.5) {
        fz.haul = Math.min(1, fz.haul + dt / HAUL_TIME);
        fz.noiseT -= dt;
        if (fz.noiseT <= 0) {
          fz.noiseT = 0.9;
          if (g.audio.ready) g.audio.creak(new THREE.Vector3(SX, YARD_Y + 1.6, SZ), { f: 210, fEnd: 150, dur: 0.5, gain: 0.07, bp: 800 });
          this.guard.hear(new THREE.Vector3(SX, YARD_Y, SZ), 10, 'climb', t);
        }
      } else if (fz.winding && !atHandle) fz.winding = false; // let go of the handle: he hangs where he is
      f.place(SX, SZ, f.body.yaw); f.pos.y = SHAFT_BASE + (YARD_Y - SHAFT_BASE) * fz.haul;
      this.setRope(f.pos.y + 1.9);
      if (fz.haul >= 1) {
        // over the rim and onto the yard
        f.place(SX + 0.0, SZ + 1.35, 0); f.pos.y = YARD_Y;
        fz.state = 'wait'; fz.winding = false;
        this.wellRope.visible = false;
        this.say('up', 'm2.firoz_up');
      }
    } else if (fz.state === 'follow' || fz.state === 'wait') {
      const free = P.grounded && !P.swim.active && !P.hang.active && !P.brace.active && !P.climb.active;
      const dP = Math.hypot(P.pos.x - f.pos.x, P.pos.z - f.pos.z);
      if (fz.state === 'follow') {
        // Azar's steps, a pace behind
        const tr = fz.trail, last = tr[tr.length - 1];
        if (free && Math.abs(P.pos.y - f.pos.y) < 0.8 && (!last || Math.hypot(P.pos.x - last.x, P.pos.z - last.y) > 0.2)) tr.push(new THREE.Vector2(P.pos.x, P.pos.z));
        // the point on his trail about 0.7 m behind Azar (his arm's length to the shoulder)
        let target = null;
        for (let i = tr.length - 1; i >= 0; i--) if (Math.hypot(tr[i].x - P.pos.x, tr[i].y - P.pos.z) >= 0.7) { target = tr[i]; tr.splice(0, i); break; }
        if (target) { f.path = [target.clone()]; f.walkSpeed = Math.min(1.9, 0.5 + Math.hypot(target.x - f.pos.x, target.y - f.pos.z) * 2.6); }
        else f.path = null;
        f.noEase = true;
        f.gesture = 'point';
        f.pointAt = new THREE.Vector3(P.pos.x, P.pos.y + 1.35, P.pos.z);
        f.look = null;
        // into deep water from beside him: he takes Azar's belt and comes too
        if (P.swim.active && dP < 2.8) {
          fz.state = 'tow'; f.path = null; f.gesture = null; f.noEase = false;
          fz.trail = [f.pos.clone().setY(P.pos.y), P.pos.clone()];
          P.leading = null; P.towing = TOW;
          this.say('tow', 'm2.firoz_tow');
          f.update(dt, t);
          return;
        }
        // he lets go: Azar up a wall, swimming off without him, or too far ahead (not just for stepping
        // down into the water: that moment before Azar swims doesn't count)
        const away = P.brace.active || P.hang.active || P.climb.active || P.swim.active || dP > 2.4;
        if (away) {
          if (P.brace.active && Math.abs(f.pos.y - SHAFT_BASE) < 0.4) this.say('shaft', 'm2.firoz_shaft');
          fz.state = 'wait'; f.path = null; f.gesture = null; f.noEase = false;
          P.leading = null;
          if (!fz.waitSaid && !P.brace.active && !P.hang.active) {
            fz.waitSaid = true;
            g.ui.message('Firoz waits where he is. Go back to him and he takes your shoulder again.', 4);
          }
        }
      } else if (free && dP < 1.4 && Math.abs(P.pos.y - f.pos.y) < 0.8 && !g.dialogue.isPlaying) {
        // back at his side: the hand on the shoulder again
        fz.state = 'follow';
        fz.trail = [new THREE.Vector2(f.pos.x, f.pos.z)];
        P.leading = { speed: LEAD_SPEED };
      } else {
        f.look = dP < 6 ? P.pos.clone().setY(P.pos.y + 1.5) : null;
      }
      f.pos.y = ground();
      // his steps in the water: the jailer can hear them
      if (f.body.speed > 0.3) {
        fz.noiseT -= dt;
        if (fz.noiseT <= 0) { fz.noiseT = 0.55; this.guard.hear(f.pos.clone(), 3.5, 'step', t); }
      }
    }
    f.update(dt, t);
  }

  /** Move Firoz straight toward p (no nav: in the water, along Azar's own wake), facing his way. */
  swimToward(p, speed, dt) {
    const f = this.firoz, d = f.pos.distanceTo(p);
    if (d > 1e-3) {
      const k = Math.min(1, speed * dt / d);
      const yaw = Math.atan2(p.x - f.pos.x, p.z - f.pos.z);
      if (Math.hypot(p.x - f.pos.x, p.z - f.pos.z) > 0.05) f.body.yaw = yaw;
      f.pos.lerp(p, k);
    }
    f.path = null;
  }

  /** Lying in the water (pitch, rad: 1.35 flat out swimming, less treading water). */
  layInWater(f, pitch) {
    f.body.root.rotation.x = pitch;
    f.body.root.position.copy(f.pos);
  }

  /** The jailers see Firoz as well as Azar once he's out of his cell (not in the water or the shaft). */
  seeFiroz(j, dt, t) {
    const f = this.firoz;
    const st = this.fz.state;
    if (!f.visible || !j.perceptive || PrisonScene.down(j) || j.state === 'takedown') return;
    if (['cell', 'rising', 'tow', 'toWall', 'belowNiche', 'pulling', 'toRope'].includes(st)) return;
    if (st === 'onRope' && this.fz.haul < 0.85) return; // down in the shaft
    const p = f.pos, sightAzar = j.sight;
    const proxy = {
      pos: p, crouchAmt: 0, hSpeed: f.body.speed, lightLevel: this.lightLevel(p),
      eyePos: () => new THREE.Vector3(p.x, p.y + 1.52, p.z),
    };
    j.perceive(dt, t, proxy);
    j.sight = Math.max(sightAzar, j.sight);
  }

  // ------------------------------------------------------------------ the jailers
  buildJailers() {
    const g = this.game;
    const t0 = performance.now();
    const courtNav = levelNav(this.col, { min: -6, max: 6, minZ: -18.5, lo: -0.3, hi: 0.3, sx: COURT_BEAT[0].x, sz: COURT_BEAT[0].z });
    const yardNav = levelNav(this.col, { min: -40.5, max: -21, minZ: -10.5, lo: YARD_Y - 0.4, hi: YARD_Y + 0.4, sx: WATCH_BEAT[0].x, sz: WATCH_BEAT[0].z });
    console.info(`prison nav grids in ${Math.round(performance.now() - t0)} ms (court ${courtNav.count} cells, yard ${yardNav.count})`);
    const mk = (nav, route, face, watch) => {
      // darkSight: underground, with no sky behind you, a still shape in the dark is nearly nothing to him;
      // the watchman, up under the open sky, sees a little more of a shape against it
      const j = new Guard(this.scene, g.T, this.col, nav, g.audio, g.S, { ...(watch ? WATCHMAN : JAILER), route, chaseSpeed: watch ? 3.3 : 3.6, perceptive: true, light: true, face, darkSight: watch ? 0.1 : 0.05 });
      j.sureT = 0;
      j.watch = watch;
      j.awakeT = 0; j.dozing = false;
      j.cbs = {
        onSuspicious: () => { if (g.audio.ready) g.audio.suspicious(); },
        onAlert: () => {
          if (g.audio.ready) g.audio.alert();
          g.flashRed(0.5);
          if (!g.dialogue.isPlaying) g.dialogue.play(watch ? 'prison.watch_spot' : 'prison.jailer_spot');
        },
        onCaught: () => this.dragBack(j.pos, 1.2),
      };
      // his lamp: a torch that goes where he goes
      j.lamp = this.lamp(j.pos.clone(), new THREE.Vector3(0, 0, 1), { power: 0.75, range: 6.5 });
      // a small brass lantern round the flame, hanging from his right hand
      const lan = new THREE.Group();
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.2, 6, 1, true), this.gb.mats.brass);
      cage.material = cage.material.clone(); cage.material.side = THREE.DoubleSide;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.07, 6), this.gb.mats.brass);
      cap.position.y = 0.135;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.006, 4, 10), this.gb.mats.iron);
      ring.position.y = 0.2;
      lan.add(cage, cap, ring);
      this.scene.add(lan);
      j.lamp.body = lan;
      return j;
    };
    this.jailers = [mk(courtNav, COURT_BEAT, 'jailer0', false), mk(yardNav, WATCH_BEAT, 'watchman', true)];
    this.colliders = this.jailers.map((j) => ({ type: 'cyl', x: j.pos.x, z: j.pos.z, r: 0.3, y0: j.pos.y, y1: j.pos.y + 1.8, solid: true }));
    // Azar's noises reach them (game.js player.onNoise -> active.guard.hear)
    // A dozing watchman hears only what's close (half the distance); whatever he hears wakes him.
    this.guard = {
      hear: (pos, radius, kind, t) => {
        for (const j of this.jailers) {
          if (PrisonScene.down(j)) continue;
          const a = j.awareness;
          j.hear(pos, j.dozing ? radius * 0.5 : radius, kind, t);
          if (j.watch && j.awareness > a) this.wakeWatch(j);
        }
      },
    };
  }

  /** Underground, the dark is darker: no sky at all, so less of a floor than outdoors (base.js gives 0.1).
   *  In the dark stretches a jailer who stares may grow suspicious, but only lamplight gives Azar away. */
  lightLevel(p) { return Math.max(0, super.lightLevel(p) - 0.06); }

  static down(j) { return j.state === 'down' || j.state === 'takedown'; }

  /** Where the jailer's lamp is: held out at his side, or on the floor beside him once he's down. */
  /** His lantern hangs from his right hand: it swings as he walks, goes with his hand when he's grabbed and
   *  comes down with him as he falls; once he's down it settles on the floor beside him, still lit. */
  placeLamp(j, dt = 1) {
    const L = j.lamp, hand = j.arms[1].hand.getWorldPosition(_hand);
    const floor = j.pos.y + 0.1; // the lantern's bottom on the floor
    if (j.state === 'down') {
      L.rest ??= L.pos.clone(); // from where it was, so there is no jump
      L.rest.y = Math.max(floor, L.rest.y - 9.8 * dt * 0.35); // the last bit of the drop, if his hand ended up off the floor
      L.pos.copy(L.rest);
    } else {
      L.rest = null;
      L.pos.set(hand.x, Math.max(floor, hand.y - 0.2), hand.z); // the ring in his fingers, the lantern below
    }
    L.lightPos?.copy(L.pos).setY(L.pos.y + 0.08);
    L.flame.position.copy(L.pos).setY(L.pos.y + 0.02);
    L.body.position.copy(L.pos).setY(L.pos.y - 0.01);
  }

  takedownTarget() {
    const P = this.game.player;
    if (P.takedown.active || this.dragging || this.leaving) return null;
    return this.jailers.find((j) => j.canTakedown(P)) ?? null;
  }

  tryInteract() {
    const j = this.takedownTarget();
    if (!j) return false;
    const { player, audio, ui } = this.game;
    player.startTakedown(j);
    j.beginTakedown();
    audio.takedown();
    ui.message('Silent takedown', 2);
    return true;
  }

  promptHtml() { return this.takedownTarget() ? '<b>E</b>Takedown' : ''; }

  /** For the visibility gem's guard ring: the most alert jailer still standing. */
  guardState() {
    let best = null;
    for (const j of this.jailers ?? []) {
      if (PrisonScene.down(j)) continue;
      const rank = j.state === 'alert' ? 2 : j.state === 'suspicious' ? 1 : 0;
      if (!best || rank > best.rank || (rank === best.rank && j.awareness > best.awareness)) best = { rank, state: j.state, awareness: j.awareness };
    }
    return best;
  }

  // ------------------------------------------------------------------ the story
  enter() {
    this.resetCell();
    this.leaving = false;
    this.hinted = false;
    this.yardHinted = false;
  }

  /** Back to how it was: the bar straight, the jailer on his beat, the watchman dozing at his post. */
  resetCell() {
    this.barOpen = false; this.bending = false; this.dragging = false;
    this.gap.solid = true;
    this.looseBars.pose(0);
    for (const j of this.jailers) {
      j.reset();
      if (j.watch) {
        const p = WATCH_BEAT[0];
        j.pos.set(p.x, YARD_Y, p.z); j.yaw = POST_YAW; j.root.rotation.set(0, POST_YAW, 0);
        j.wp = 0; j.path = []; j.pauseT = p.pause * 0.6; j.awakeT = 0; j.dozing = true; j.perceptive = false;
      }
      this.placeLamp(j);
    }
    if (this.firoz) this.resetFiroz();
  }

  /** Something stirred the watchman: he's awake (and stays so a while). At his post, he gets up for a round. */
  wakeWatch(j) {
    if (j.dozing && j.state === 'calm') j.pauseT = Math.min(j.pauseT, 1.2); // a moment to come to, then up
    j.dozing = false; j.perceptive = true;
    j.awakeT = WAKEFUL;
  }

  /** The watchman's night: at his post he dozes (sees nothing, head down) unless something woke him lately. */
  updateWatch(j, dt) {
    if (PrisonScene.down(j)) { j.dozing = false; return; }
    if (j.state !== 'calm') j.awakeT = WAKEFUL;
    else j.awakeT = Math.max(0, j.awakeT - dt);
    const atPost = j.state === 'calm' && j.wp === 0 && j.pauseT > 0;
    const doze = atPost && j.awakeT <= 0;
    if (doze && !j.dozing) j.awareness = 0;
    j.dozing = doze;
    j.perceptive = !doze;
    if (atPost) { // settle round to face the yard, his back to the wall
      let d = POST_YAW - j.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      j.yaw += d * Math.min(1, dt * 2.5);
    }
    // head down, chin on chest, while he dozes
    j.headPitch += ((doze ? 0.5 : 0) - j.headPitch) * Math.min(1, dt * (doze ? 0.8 : 4));
  }

  /** Started straight from the menu (not caught): say what to try. */
  onGameStart() {
    if (this.game.campaign.inPrison) return;
    this.game.ui.message('Step-well prison (test): E at the loose bar, then the overflow channel in the west corner of the court, the ledge, the old well.', 7);
  }

  /** Called by game.capture() once Azar is in the cell: the wake-up line and what the capture cost. */
  wake(r) {
    const g = this.game;
    if (r.scripted) {
      // M2: thrown in on purpose, after the Kotwal (game.toDeepCells)
      g.objectiveHud.showBanner?.('Below the Step-Well', 'The deep cells', 2.6);
      setTimeout(() => g.dialogue.play('m2.cell'), 1200);
      setTimeout(() => g.ui.message('<span style="font-size:16px;color:#cdb">Firoz is in the deepest cell, across the court. The third bar of your grate is loose.</span>', 6), 4200);
      return;
    }
    g.objectiveHud.showBanner?.('Caught', 'The step-well prison', 2.6);
    setTimeout(() => g.dialogue.play('prison.wake', { variant: r.wakeLine }), 1200);
    setTimeout(() => g.ui.message(`<span style="font-size:18px">${g.captureCost(r)}</span><br><span style="font-size:15px;color:#cdb">You kept everything you carried. The way out: the loose bar, the overflow channel, the ledge, the old well.</span>`, 7), 3300);
  }

  /** E at the grate: the rusted bar snaps at the foot and he levers its neighbours apart. The jailer may hear. */
  bendBar() {
    this.bending = true;
    this.bendT = 0;
    this.barSound(140, 90, 0.7, 0.1, 900);
    this.guard.hear(new THREE.Vector3(BAR_X, 0, -6), 9, 'bar', this.game.clock.t);
  }

  barSound(f, fEnd, dur, gain, bp) {
    const a = this.game.audio;
    if (a.ready) a.creak(new THREE.Vector3(BAR_X, 0.6, -6), { f, fEnd, dur, gain, bp });
  }

  /** The bar giving way, PRY_TIME s (run from update, so it keeps game time). */
  updateBar(dt) {
    if (!this.bending) return;
    const was = this.bendT, t = this.bendT = was + dt, at = (s) => was < s && t >= s;
    if (at(SNAP_AT)) this.barSound(1500, 500, 0.12, 0.16, 2600);        // the snap
    if (at(SNAP_AT + 0.6)) this.barSound(900, 850, 0.3, 0.09, 2200);    // the length hits the floor
    if (at(BEND_AT) || at(BEND_AT + 0.7)) this.barSound(95, 65, 0.6, 0.12, 700); // iron groaning
    this.looseBars.pose(t);
    this.lighting.invalidateShadows();
    if (t < PRY_TIME) return;
    this.bending = false;
    this.barOpen = true;
    this.gap.solid = false;
    if (!this.game.dialogue.isPlaying) this.game.dialogue.play('prison.bar');
  }

  /** Seen: the jailers have him and throw him back in the cell (no extra cost: he's already caught). */
  dragBack(by, delay) {
    const g = this.game;
    if (this.dragging || this.leaving) return;
    this.dragging = true;
    g.flashRed(0.6, true);
    g.fadeThen(() => {
      g.dialogue.stop();
      this.resetCell();
      const s = this.spawns.cell;
      g.player.reset(s.pos, s.yaw);
      g.red = 0;
      g.ui.message('Thrown back in the cell. <span style="font-size:15px;color:#cdb">The bar is still loose.</span>', 4);
      setTimeout(() => { if (!g.dialogue.isPlaying) g.dialogue.play('prison.thrown_back'); }, 900);
    }, { delay });
  }

  /** Out of the shaft and into the dyers' yard: free. */
  escape() {
    const g = this.game;
    this.leaving = true;
    g.dialogue.play('prison.out');
    // M2 with Firoz: over the rooftops to the loft as the sun comes up (loft.js dawn)
    if (this.fz?.out && g.campaign.currentMission?.id === 'M2' && g.objectives.complete('out')) {
      g.fadeThen(async () => {
        g.ui.message('<span style="font-size:18px">Back across the rooftops with Firoz, slowly, as the sky turns grey…</span>', 3);
        await new Promise((res) => setTimeout(res, 2200));
        const loft = await g.loadScene('loft');
        g.activate(loft, 'fromCity');
        this.leaving = false;
        loft.dawn();
      }, { delay: 1.6 });
      return;
    }
    g.fadeThen(async () => {
      if (g.campaign.inPrison) g.campaign.escape(); // autosaves; a free slot ends here, a main mission waits to be played again
      const m = g.campaign.currentMission;
      if (m && g.objectives.missionId !== m.id && g.objectives.data[m.id]) g.objectives.start(m.id);
      const city = await g.loadScene('city');
      g.activate(city, 'dyersGate');
      g.ui.message(this.fz?.out ? "Out of the dyers' yard, with Firoz <span style=\"font-size:15px;color:#cdb\">(the walk to the loft and dawn come with the rest of M2)</span>" : "Out of the dyers' yard, by the old step-well <span style=\"font-size:15px;color:#cdb\">The bazaar is down the lane: south, then west.</span>", 5);
    }, { delay: 1.6 });
  }

  update(dt, t) {
    this.lighting.update(t, dt);
    this.life.update(dt, t);
    for (const tr of this.torches) tr.flame.scale.set(1, 0.8 + 0.4 * (tr.flicker ?? 1), 1);
    const g = this.game, P = g.player;
    this.updateBar(dt);
    for (const [i, j] of this.jailers.entries()) {
      const px = j.pos.x, pz = j.pos.z;
      if (!this.dragging) { j.update(dt, t, P, j.cbs); this.seeFiroz(j, dt, t); }
      // fully suspicious and seeing him clearly (lamplight, not a shape in the half-dark): after 3 s the
      // jailer is sure (he doesn't stand staring at him forever). In the half-dark he stays unsure.
      j.sureT = j.state === 'suspicious' && j.awareness > 0.99 && j.sight > 0.09 ? j.sureT + dt : 0;
      if (j.sureT > 3 && !this.dragging) {
        j.sureT = 0; j.setState('alert'); j.lastSeen = P.pos.clone(); j.lastSeenT = t; j.cbs.onAlert();
      }
      if (j.watch) {
        this.updateWatch(j, dt);
        // he never steps down the shaft
        if (this.col.ground(j.pos.x, j.pos.z, 0.15, j.pos.y + 0.46).y < j.pos.y - 0.6) { j.pos.x = px; j.pos.z = pz; }
      }
      j.cone.visible = g.coneOn && !PrisonScene.down(j);
      this.placeLamp(j, dt);
      const c = this.colliders[i]; c.x = j.pos.x; c.z = j.pos.z; c.y0 = j.pos.y; c.y1 = j.pos.y + 1.8;
    }
    if (!this.dragging) this.updateFiroz(dt, t);
    P.extraColliders = this.colliders.filter((c, i) => !PrisonScene.down(this.jailers[i]));
    if (this.jailers.some((j) => j.state === 'alert')) g.flashRed(0.1, true);
    // the first time on the landing: Azar sees the torch over the lip and thinks what to do
    if (!this.hinted && P.grounded && P.pos.x < -18.6 && P.pos.z > -9.2 && P.pos.y > 0.4 && P.pos.y < 1) {
      this.hinted = true;
      if (!g.dialogue.isPlaying) g.dialogue.play('prison.ledge_hint');
    }
    // near the top of the shaft: the watchman's lamp by the gate
    if (!this.yardHinted && P.pos.y > YARD_Y - 1.4 && Math.hypot(P.pos.x - SX, P.pos.z - SZ) < 1.2) {
      this.yardHinted = true;
      if (!g.dialogue.isPlaying) g.dialogue.play('prison.yard_hint');
    }
    // out: through the yard gate
    if (!this.leaving && !this.dragging && P.pos.y > YARD_Y - 0.3 && P.pos.x > -21.5
      && P.pos.z > GATE_Z0 - 0.4 && P.pos.z < GATE_Z1 + 0.4) {
      const f = this.firoz, withHim = this.fz.state === 'follow' && Math.hypot(P.pos.x - f.pos.x, P.pos.z - f.pos.z) < 3;
      if (!this.firozHere || withHim) { this.fz.out = this.firozHere; this.escape(); }
      else if (!this.notWithoutT || g.clock.t - this.notWithoutT > 6) {
        this.notWithoutT = g.clock.t;
        if (!g.dialogue.isPlaying) g.dialogue.play('m2.not_without');
      }
    }
  }

  /** The top-right line: where you are on the route, and how to do the move you're in. */
  status() {
    const P = this.game.player;
    if (P.hang.active) return 'Hanging: A/D shimmy, W climb up, S climb down, C let go';
    if (P.swim.active) return P.swim.under ? `Under water · breath ${Math.round(P.swim.breath * 100)}%` : 'Swimming: C to dive';
    if (P.brace.active) return `Braced ${(P.pos.y - SHAFT_BASE).toFixed(1)} m up: W climb, S slide, C let go`;
    if (!this.barOpen && P.pos.z > -6) return 'Step-well prison · the cell';
    return 'Step-well prison';
  }
}
