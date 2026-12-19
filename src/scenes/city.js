// The outdoor city: one connected scene with no loading screens, split into district chunks
// (PLAN.md Q4). Sangarh is about 600 m × 600 m inside its walls (PLAN.md Q3). Today only the test
// area round the street is playable — two TEST districts, ringed by tall unclimbable houses; the
// rest of the city (cityscape.js) and the country round it (countryside.js, never explorable) are
// far-only stand-ins. Real districts (Stage 5) replace stand-ins one chunk at a time.
//
//   north (−z)          palace precinct · Jama Masjid · old step-well by the Sun Gate (stand-ins)
//                ┌──────── tall houses (edge of the playable area) ────────┐
//                │   B  bazaar: cloth market lane, chowk, tea stall (bazaar.js)  z −152 … −88
//                │            street (always detailed)                    │   z  −90 … −10
//                │   A  climbing quarter: 1–4 storey houses to climb     │   z  −10 …  40
//                │      door → test room (interior)                       │
//                └──────────────────── south wall + gate ─────────────────┘   z 52
//   south (+z)                      caravan camp (Prologue)
import * as THREE from 'three';
import { roofPiece, pullUps, Sky } from './rooftops.js';
import { roofEave, parapet, chhatri } from './dressing.js';
import { GameScene } from './base.js';
import { Chunk, ChunkManager, Greybox, greyboxMaterials, setFarHaze } from './chunks.js';
import { getRecipe, recipeForSlot } from '../data/lighting.js';
import { clamp, mulberry32 } from '../utils.js';
import { buildGatehouse, buildGateQuarter, Prologue, PROLOGUE_SPAWN } from './prologue.js';
import { CityIntro } from './intro.js';
import { buildCityscape, CITY, PLAY, SOUTH_REAL } from './cityscape.js';
import { Countryside } from './countryside.js';
import { FAR } from './farshade.js';
import { buildBazaar, addTownsfolk } from './bazaar.js';
import { M1Tail } from './m1.js';
import { M2City } from './m2.js';
import { BazaarGuards } from './bazaar-guards.js';
import { MemoryReel } from '../memory.js';
import { CitySound } from './city-sound.js';
import { ForecourtLife } from './forecourt.js';
import { BazaarLife } from './bazaar-life.js';
import { Ambient } from './ambient.js';
import { buildClimbQuarter, climbHouse } from './climb-quarter.js';
import { quarterLamps, setNightLamps } from './night-lamps.js';
import { buildDyersQuarter, DYERS } from './dyers-quarter.js';
import { buildPalaceApproach, PALACE_ROAD } from './palace-approach.js';
import { DepthPrepass, PREPASS_OFF } from '../prepass.js';

const WALL = { x0: -40, x1: 40, z0: -152, z1: 52, h: 9 };

export class CityScene extends GameScene {
  constructor(game) {
    super(game, 'city');
    this.title = 'Sangarh (test city)';
  }

  async build() {
    const g = this.game;
    this.sky = new Sky(this.scene); // flags and kites over the roofs (rooftops.js)
    this.mats = greyboxMaterials(g.T);
    this.mats.cell = 20; // merged meshes in 20 m squares, so what is out of view isn't drawn (AAA-ROADMAP.md J5)
    this.chunks = new ChunkManager(this.scene);

    this.buildBase();
    this.buildRooftops();
    buildBazaar(this); // the cloth market, the chowk and the tea stall (bazaar.js)
    buildDyersQuarter(this); // the lane east and north to the dyers' yard by the step-well, where the prison escape comes out
    buildPalaceApproach(this); // the gali north out of the chowk, the royal avenue, the palace forecourt and service gate (M3)
    this.buildGateQuarter();
    this.buildSkyline();
    this.sky.addFlag(this.flagAt);
    this.ambient = new Ambient(this, this.flagAt); // pigeons and footfall dust (ambient.js)
    // lights last: the torches (campfire, gate) must exist first.
    // The lighting recipe follows the story's slot: the mission's mood, or the slot's default (data/lighting.js)
    const time = recipeForSlot(g.campaign?.current);
    this.makeLighting({ time });
    this.applyTime(time);
    g.campaign?.on('slot', () => this.applyTime(recipeForSlot(g.campaign.current)));

    addTownsfolk(this);
    this.guards = new BazaarGuards(this); // the Kotwal's men on their beats (bazaar-guards.js)
    this.guards.setup();
    this.guard = this.guards;              // Azar's noises go to them (game.js onNoise)
    this.m1 = new M1Tail(this); // M1: Mir Bakhsh and the captain in the bazaar (m1.js)
    this.m1.setup();
    this.m2 = new M2City(this); // M2: the melon and the Kotwal (m2.js)
    this.m2.setup();
    this.forecourt = new ForecourtLife(this); // the sentries and the servants' queue (forecourt.js)
    this.life = new BazaarLife(this); // the cart, the tea seller's call and the sun shafts (bazaar-life.js)
    this.prologue = new Prologue(this, this.gateLeaves);
    this.prologue.setup();
    // the streets' walls, roofs and ground into depth before the main pass (prepass.js): about 5 ms a frame
    // in the bazaar on the HD 4600
    if (!PREPASS_OFF) this.lighting.prepass = new DepthPrepass(this.scene, [...this.chunks.chunks.map((c) => c.detail), this.scene.getObjectByName('city_ground')]);
    this.sound = new CitySound(this); // camp, cart, gate, night and day ambience
    this.registerDoors();
    this.chunks.onSwap = (c, s) => console.info(`chunk ${c.id} -> ${s === 'detail' ? 'detail' : 'stand-in'}`);
  }

  /** A lighting recipe (data/lighting.js, or day / dusk / night): the light, lamps in windows, the far skyline's haze. */
  applyTime(name) {
    const P = getRecipe(name);
    if (!P) return;
    if (getRecipe(this.lighting.recipe) !== P) this.lighting.setTime(name);
    const kind = P.kind;
    this.sky.setTime(kind);
    this.ambient.setTime(kind);
    this.forecourt?.setTime(name);
    this.life?.setTime(name); // not yet built the first time: its constructor asks for itself
    setNightLamps(this, kind); // the districts' torches and shop lamps burn at dusk and night
    this.mats.glow.emissiveIntensity = P.windows * 2.2;
    FAR.uNight.value = P.windows; // lamplit windows painted on the far houses (farshade.js)
    setFarHaze(P.fog, kind === 'night' ? 0.8 : 0.55, kind === 'night' ? 0.6 : 1);
    for (const l of [this.cityLamps, this.country?.lamps]) if (l) { l.visible = P.windows > 0.05; l.material.opacity = clamp(P.windows * 1.4, 0, 1); }
  }

  // ground, city wall and the street: always detailed (cheap, and you are always near some of it)
  buildBase() {
    const { scene, col, mats } = this;
    const W = WALL;
    // the paving covers the whole walled city (about 600 m square, cityscape.js)
    const gw = CITY.x1 - CITY.x0 + 20, gd = CITY.z1 - CITY.z0 + 20;
    const geo = new THREE.PlaneGeometry(gw, gd, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const uv = geo.attributes.uv, p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
    const ground = new THREE.Mesh(geo, mats.paving);
    ground.position.z = (CITY.z0 + CITY.z1) / 2;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -(p.getZ(i) + ground.position.z));
    ground.receiveShadow = true;
    ground.name = 'city_ground';
    scene.add(ground);
    // outside the south wall: trodden earth instead of paving (the caravan camp and beyond)
    const eg = new THREE.PlaneGeometry(140, 160, 1, 1);
    eg.rotateX(-Math.PI / 2);
    eg.translate(0, 0.006, 52.8 + 80);
    const eu = eg.attributes.uv, ep = eg.attributes.position;
    for (let i = 0; i < ep.count; i++) eu.setXY(i, ep.getX(i), -ep.getZ(i));
    const earth = new THREE.Mesh(eg, mats.earth);
    earth.receiveShadow = true;
    earth.name = 'camp_ground';
    scene.add(earth);

    const base = new Chunk({ id: 'base', name: 'Walls and street', bounds: { x0: W.x0, z0: W.z0, x1: W.x1, z1: W.z1 } });
    const gb = new Greybox(mats, col, 7);
    // city wall: tall, not climbable (keeps you in the test area), crenellations on top
    const t = 1.6;
    // the south wall of the city, real and solid either side of the gate (x −3 … 3); further along
    // it continues as a stand-in (cityscape.js) out to the city's corners
    const R = SOUTH_REAL;
    const sides = [[(-R - 3) / 2, W.z1, R - 3 + t / 2, t], [(R + 3) / 2, W.z1, R - 3 + t / 2, t]];
    for (const [x, z, w, d] of sides) {
      gb.block(x, 0, z, w, W.h, d, 'sand', { climb: false });
      const n = Math.floor(w / 2.2);
      for (let i = 0; i < n; i++) gb.block(x + ((i + 0.5) / n - 0.5) * w, W.h, z, 1.0, 0.8, t, 'sand', { collide: false });
    }
    // The playable test area ends in tall, unclimbable houses packed wall to wall (west, east and
    // north), so it reads as more city rather than a wall round a test level. Beyond them the
    // rest of Sangarh is stand-ins only (cityscape.js).
    const rr = mulberry32(5);
    // gap: [g0, g1] along the row left open (a lane through); the houses either side are cut short
    // face: the side towards the play area, which gets a skyline: an eave under the roof line and merlons on it
    let pavilion = 0;
    const row = (along, fixed, from, to, alongX, face, gap = null) => {
      const put = (a, b, h, mat, far) => {
        if (b - a < 0.5) return;
        const x = alongX ? (a + b) / 2 : fixed, z = alongX ? fixed : (a + b) / 2;
        const w = alongX ? b - a : 8, d = alongX ? 8 : b - a;
        gb.house(x, z, w, d, h, { mat, far, climb: false });
        roofEave(gb, x, z, w, d, face, h - 0.6);
        const edge = { S: [x - w / 2, z + d / 2 - 0.12, x + w / 2, z + d / 2 - 0.12], E: [x + w / 2 - 0.12, z - d / 2, x + w / 2 - 0.12, z + d / 2], W: [x - w / 2 + 0.12, z - d / 2, x - w / 2 + 0.12, z + d / 2] }[face];
        parapet(gb, ...edge, h, { collide: false });
        // every other house carries a domed pavilion near its front edge
        if (b - a >= 6 && pavilion++ % 2 === 0) chhatri(gb, x + { E: 2.6, W: -2.6, S: 0 }[face], z + (face === 'S' ? 2.6 : 0), h);
      };
      for (let u = from; u < to;) {
        const len = Math.min(to - u, 7.5 + rr() * 4.5), h = 8.5 + rr() * 3.5;
        const mat = rr() < 0.6 ? 'sand' : 'buff', far = rr() < 0.5 ? 0x9a6a52 : 0xa07a5e;
        if (gap && u < gap[1] && u + len > gap[0]) { put(u, gap[0], h, mat, far); put(gap[1], u + len, h, mat, far); }
        else put(u, u + len, h, mat, far);
        u += len;
      }
    };
    row('z', W.x0 - 4, W.z0 - 8, W.z1 - t / 2, false, 'E');
    // east: open where the bazaar's east lane runs on to the dyers' quarter (dyers-quarter.js)
    row('z', W.x1 + 4, W.z0 - 8, W.z1 - t / 2, false, 'W', [DYERS.ringGap.z0, DYERS.ringGap.z1]);
    // north: open where the gali runs out of the chowk towards the palace (palace-approach.js)
    row('x', W.z0 - 4, W.x0, W.x1, true, 'S', PALACE_ROAD.ringGap);
    // the street from A to B: low walls of yards on both sides with gaps, so it reads as a lane
    let i = 0;
    const kit = mulberry32(137);
    for (let z = -86; z < -14; z += 12, i++) {
      for (const side of [-1, 1]) {
        // two-storey houses with climbable fronts on the street (climb-quarter.js)
        if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
          const faces = {}, R = { x: side * 12, z: z + 5, w: 8, d: 9, y: 6 };
          climbHouse(gb, R.x, R.z, R.w, R.d, R.y, { mat: 'buff', climb: [side < 0 ? 'E' : 'W'], rnd: rr, faces });
          roofPiece(gb, R, i % 3 ? ['tank'] : ['hut'], pullUps(R, faces), kit);
        } else gb.block(side * 7.6, 0, z + 5, 0.6, 2.2, 8, 'buff', {});
      }
    }
    this.gateLeaves = buildGatehouse(gb, this.scene, this.torches);
    gb.flushInto(base);
    base.hasDetail = false; // always visible: the base has no stand-in to swap to
    base.detail.visible = true; base.standIn.visible = false;
    scene.add(base.detail);
    this.base = base;
  }

  // District A, the climbing quarter (climb-quarter.js): houses one to four storeys high with holds
  // on their alley faces (beams, floor bands, sills, cornices) to climb hand over hand, planks between
  // roofs of the same height, sheds and crates up onto the low ones.
  buildRooftops() {
    const A = this.chunks.add(new Chunk({ id: 'A', name: 'Climbing quarter', bounds: { x0: -28, z0: -10, x1: 28, z1: 40 } }));
    const gb = new Greybox(this.mats, this.col, 11);
    const { door, roofs } = buildClimbQuarter(gb);
    quarterLamps(this, gb, roofs); // torches for the evening and night (night-lamps.js)
    // the door to the test room: on the north face of the house left of the square
    this.doors.push({ id: 'room', position: door.door, label: 'Go inside', to: 'room', spawn: 'fromCity' });
    this.spawns.fromRoom = { pos: door.stand, yaw: door.faceOut };
    this.spawns.default = { pos: new THREE.Vector3(0, 0, 2), yaw: 0 }; // in the square, facing north up the street
    this.spawns.bazaar = { pos: new THREE.Vector3(0.4, 0, -86), yaw: 0 }; // the street at the cloth lane's gateway (testing M1)
    gb.flushInto(A);
  }

  // Far-only: the rest of the 600 m city (cityscape.js) and the country round it (countryside.js).
  // Never detailed, always drawn; lamps glow at night only (applyTime).
  buildSkyline() {
    const sky = this.chunks.add(new Chunk({ id: 'skyline', name: 'Skyline', bounds: { x0: -9000, z0: -9000, x1: -8999, z1: -8999 } }));
    this.cityLamps = buildCityscape(sky.standIn);
    this.country = new Countryside().build(sky.standIn);
    sky.standIn.userData.noAO = true; // too far for ambient occlusion: skip it in that pass
    sky.hasDetail = false;
    sky.setState('far');
  }

  // The Prologue's places: the camp outside the south gate, the alley inside, the pigeon loft roof.
  buildGateQuarter() {
    const G = this.chunks.add(new Chunk({ id: 'G', name: 'South gate', bounds: { x0: -40, z0: 38, x1: 26, z1: 97 } }));
    const gb = new Greybox(this.mats, this.col, 41);
    const refs = buildGateQuarter(this, gb, this.torches);
    gb.flushInto(G);
    // camp and alley names for the status line
    G.areaName = (x, z) => (z > 53 ? 'Caravan camp' : z > 46.4 && x < -3 ? 'Alley' : 'South gate');
    const d = refs.loftDoor;
    this.spawns.fromLoft = { pos: d.stand, yaw: d.faceOut };
    this.spawns.camp = PROLOGUE_SPAWN;
    this.flagAt = refs.flagAt;
    this.interactions.add({
      id: 'door:loft', position: d.door, radius: 1.8, height: 1.6, label: 'Go into the pigeon loft',
      onUse: () => this.prologue.enterLoft(),
    });
  }

  enter() {
    const p = this.game.player.pos;
    this.chunks.update(p, 0, 0, true);
  }

  /**
   * The story starts: on a new Prologue, first the memory (painted pictures, src/memory.js), then
   * the flight over the city at night (intro.js), which lands in Azar's eyes at the camp.
   */
  onGameStart() {
    const g = this.game;
    if (this.prologue.active && g.objectives.isCurrent('talk_nur') && g.active === this) {
      g.holdBlack(async () => {
        await new MemoryReel(g).play();
        this.intro = new CityIntro(this);
        this.intro.play(); // starts under the black; the fade-in reveals the city from above
      });
    }
  }

  /** Where the city is drawn in detail around: the player, or the intro's camera while it flies. */
  focus() { return this.game.control === this.intro && this.intro?.active ? this.intro.focus : this.game.player.pos; }

  /** Top-right HUD: the bazaar guards while they hunt Azar, else the area name (status()). */
  guardState() { return this.guards.hud(); }

  tryInteract() { return this.guards.tryTakedown() || this.prologue.tryInteract(); }
  promptHtml() { return this.guards.takedownTarget() ? '<b>E</b>Silent takedown' : this.prologue.promptHtml(); }

  update(dt, t) {
    const p = this.focus();
    this.prologue.tick(dt, t);
    this.m1.tick(dt, t);
    this.m2.tick(dt, t);
    this.guards.update(dt, t);
    this.life.update(dt, t);
    this.forecourt.update(dt, t);
    this.campfire?.update(dt, t, this.game.camera, this.game.renderer);
    this.chunks.update(p, dt, t);
    this.sky.update(t);
    this.ambient.update(dt, t);
    this.lighting.follow(p.x, p.z);
    this.lighting.update(t, dt);
  }

  status() {
    const { x, z } = this.game.player.pos;
    const c = this.chunks.at(x, z);
    return c ? (c.areaName?.(x, z) ?? c.name) : 'Street';
  }
}
