// The pigeon loft hideout (STORY.md, M1 "The hideout"): a wooden hut on a paper-quarter roof.
// Pigeon coops, a bedroll, a lamp, and the journal board. Nur waits here at the start of M1, and
// at its end Azar tells her what he learned in the bazaar ('m1.debrief').
// Entered from its door on the roof (scenes/prologue.js); reaching it the first time ends the Prologue.
// M2: Nur and Azar plan the capture ('m2.loft'); at dawn he comes back with Firoz ('m2.dawn', dawn()),
// which ends M2. From then on Firoz lives here, by the bedroll.
import * as THREE from 'three';
import { GameScene } from './base.js';
import { Greybox, Chunk, greyboxMaterials } from './chunks.js';
import { flat } from '../render/materials.js';
import { makeFlame } from './figures.js';
import { Npc, OUTFITS, addEyeBand } from '../people.js';
import { dressLoft, LoftLife } from './loft-detail.js';

const W = 4.6, D = 4.2, H = 2.6;
const FIROZ_HOME = { x: -1.0, z: 0.35, yaw: 1.2 };        // by the bedroll, facing the room
const FIROZ_DOOR = { x: 0.45, z: 0.0 };                    // a step ahead of Azar, inside the door (dawn)

export class LoftScene extends GameScene {
  constructor(game) {
    super(game, 'loft');
    this.title = 'Pigeon loft';
  }

  async build() {
    const g = this.game;
    const mats = greyboxMaterials(g.T);
    const holder = new Chunk({ id: 'loft', name: 'Loft', bounds: { x0: -W / 2, z0: -D / 2, x1: W / 2, z1: D / 2 } });
    const gb = new Greybox(mats, this.col, 9);
    // floor, plank walls, roof beams (the door is in the east wall, +x)
    gb.block(0, -0.2, 0, W, 0.2, D, 'woodDark', { surface: 'wood', climb: false });
    gb.block(0, H, 0, W + 0.4, 0.2, D + 0.4, 'woodDark', { climb: false });
    gb.block(0, 0, -D / 2 - 0.1, W + 0.4, H, 0.2, 'wood', { climb: false });
    gb.block(0, 0, D / 2 + 0.1, W + 0.4, H, 0.2, 'wood', { climb: false });
    gb.block(-W / 2 - 0.1, 0, 0, 0.2, H, D, 'wood', { climb: false });
    gb.block(W / 2 + 0.1, 0, 0, 0.2, H, D, 'wood', { climb: false });
    for (let z = -1.6; z <= 1.6; z += 0.8) gb.block(0, H - 0.16, z, W, 0.16, 0.12, 'woodDark', { collide: false });
    // pigeon coops along the north wall: stacked boxes with dark openings
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = -1.65 + i * 0.85, y = 0.5 + j * 0.62, z = -D / 2 + 0.32;
      gb.block(x, y, z, 0.78, 0.56, 0.6, 'wood', { collide: j === 0, surface: 'wood' });
      gb.block(x, y + 0.12, z + 0.31, 0.3, 0.3, 0.02, 'dark', { collide: false });
    }
    gb.block(-0.4, 0, -D / 2 + 0.32, 3.4, 0.5, 0.6, 'woodDark', { surface: 'wood' });
    // a bedroll, a low table, sacks of paper
    gb.block(-1.4, 0, 1.25, 0.9, 0.1, 1.9, 'cloth2', { collide: false });
    gb.block(0.7, 0, 0.9, 0.9, 0.38, 0.6, 'wood', { surface: 'wood' });
    gb.crate(1.75, 1.55, 0.6);
    // the journal board: a wooden screen against the west wall
    gb.block(-W / 2 + 0.1, 0.55, -0.1, 0.06, 1.35, 1.9, 'wood', { collide: false });
    for (const z of [-1.0, 0.8]) gb.block(-W / 2 + 0.14, 0, z, 0.08, 1.95, 0.08, 'woodDark', { collide: false });
    // a little shelf on the west wall, just south of the board (holds the oil lamp)
    gb.block(-W / 2 + 0.2, 1.25, 1.35, 0.24, 0.04, 0.4, 'woodDark', { collide: false });
    const door = gb.doorway(0, 0, W - 0.08, D, 'E', 0.6);
    dressLoft(gb); // the frame, coop fronts, shelves, bedding, hung things: visual only (loft-detail.js)
    gb.flushInto(holder);
    this.scene.add(holder.detail);
    holder.detail.visible = true;
    this.life = new LoftLife(this.scene); // rug, map and notes on the board, the window, pigeons

    // the lamp on the low table
    const lampPos = new THREE.Vector3(0.7, 0.5, 0.9);
    const flame = makeFlame(0.5);
    flame.position.copy(lampPos);
    this.scene.add(flame);
    this.torches = [{ pos: lampPos.clone().setY(0.62), normal: new THREE.Vector3(0, 1, 0), lit: true, intensity: 0, range: 8, flame }];

    // a lantern hanging from a roof beam over the coops, and a small oil lamp on a shelf by the board.
    // Three lamps in all, so even the low quality setting (3 torch lights) lights every one.
    const iron = flat(0x2a2420, 0.6, { metalness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xff9a40, emissiveIntensity: 0.6, transparent: true, opacity: 0.35, roughness: 0.2, depthWrite: false });
    const addLamp = (pos, range, hanging) => {
      const f = makeFlame(0.4);
      f.position.copy(pos);
      this.scene.add(f);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.26, 8, 1, true), glass);
      cage.position.copy(pos).add(new THREE.Vector3(0, 0.1, 0));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.1, 8), iron);
      cap.position.copy(pos).add(new THREE.Vector3(0, 0.28, 0));
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 8), iron);
      base.position.copy(pos).add(new THREE.Vector3(0, -0.03, 0));
      this.scene.add(cage, cap, base);
      if (hanging) {
        const top = H - 0.16, len = top - (pos.y + 0.33);
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 4), iron);
        rope.position.set(pos.x, pos.y + 0.33 + len / 2, pos.z);
        this.scene.add(rope);
      }
      this.torches.push({ pos: pos.clone().setY(pos.y + 0.12), normal: new THREE.Vector3(0, 1, 0), lit: true, intensity: 0, range, flame: f });
    };
    addLamp(new THREE.Vector3(-0.4, 1.75, -0.8), 6.5, true);
    addLamp(new THREE.Vector3(-W / 2 + 0.22, 1.32, 1.35), 5, false);

    // pigeons in the coops along the north wall: close cooing, now and then a shuffle of wings;
    // the wind outside is muffled by the planks
    const coop = () => ({ x: -W / 2 + 0.5 + Math.random() * (W - 2.2), y: 0.3 + Math.random() * 1.4, z: -D / 2 + 0.3 });
    let flapT = 6;
    this.sound = {
      indoor: true,
      pigeonSpot: coop,
      update: (a, dt) => {
        if (a.nextPigeon > 4) a.nextPigeon = 1.5 + Math.random() * 3; // more of them, and closer
        flapT -= dt;
        if (flapT <= 0) { a.flap(coop(), 4 + Math.floor(Math.random() * 6)); flapT = 9 + Math.random() * 16; }
      },
    };

    this.makeLighting({ sky: false, sun: false, background: [0.02, 0.014, 0.01], fog: { color: [0.05, 0.035, 0.03], density: 0.004 }, hemi: 0.3, env: 0.22 });

    // Nur by the coops: the same sculpted, dressed person as in the caravan camp (people.js, indigo shawl)
    this.nur = new Npc(g, this.scene, { ...OUTFITS.nur, pos: [0.6, 0, -0.95], yaw: -2.2, name: 'nur', steps: false });
    this.nurYaw = -2.2;
    this.col.addCyl(0.6, -0.95, 0.3, 0, 1.7, {});

    // Ustad Firoz, once he is out of the prison (M2): by the bedroll, where he sleeps
    this.firoz = new Npc(g, this.scene, { ...OUTFITS.firoz, pos: [FIROZ_HOME.x, 0, FIROZ_HOME.z], yaw: FIROZ_HOME.yaw, name: 'firoz', steps: false });
    addEyeBand(this.firoz);
    this.firozCol = this.col.addCyl(FIROZ_HOME.x, FIROZ_HOME.z, 0.3, 0, 1.7, {});

    // door back out to the roof (the inside face of the east wall)
    door.stand.set(W / 2 - 0.9, 0, 0.6);
    this.spawns.fromCity = { pos: door.stand.clone(), yaw: Math.PI / 2 }; // facing west, into the room
    this.spawns.default = this.spawns.fromCity;
    this.doors.push({ id: 'out', position: { x: W / 2 - 0.05, y: 1, z: 0.6 }, label: 'Go out onto the roof', to: 'city', spawn: 'fromLoft' });
    this.registerDoors();

    const ia = this.interactions;
    ia.add({
      id: 'board', position: { x: -W / 2 + 0.2, y: 1.2, z: -0.1 }, radius: 1.9, label: 'Look at the journal board',
      onUse: () => g.openBoard(),
    });
    let talking = false;
    ia.add({
      id: 'nur', getPosition: () => this.nur.position, radius: 2.0, label: 'Talk to Nur',
      when: () => !talking && g.campaign.currentMission?.id === 'M1' && g.objectives.isCurrent('talk_nur'),
      onUse: async () => {
        talking = true;
        const nur = this.nur;
        nur.faceTo(g.player.pos);
        nur.gesture = 'talk';
        await g.dialogue.play('m1.loft');
        // "Your board is there. Pin everything." She points at it.
        nur.pointAt = new THREE.Vector3(-W / 2 + 0.2, 1.2, -0.1);
        nur.gesture = 'point';
        setTimeout(() => { if (nur.gesture === 'point') nur.gesture = null; }, 2200);
        g.board.add('mir_bakhsh'); // "Your board is there. Pin everything."
        g.objectives.complete('talk_nur');
        g.ui.message('New pin on the journal board<br><span style="font-size:16px;color:#cdb">Press <b>J</b> to look</span>', 3.5);
        talking = false;
      },
    });
    // back from the bazaar: tell Nur what Azar learned (finishes M1)
    ia.add({
      id: 'nur:report', getPosition: () => this.nur.position, radius: 2.0, label: 'Tell Nur what you learned',
      when: () => !talking && g.campaign.currentMission?.id === 'M1' && g.objectives.isCurrent('report'),
      onUse: async () => {
        talking = true;
        const nur = this.nur;
        nur.faceTo(g.player.pos);
        const off = g.dialogue.on('line', ({ id, line }) => { if (id === 'm1.debrief') nur.gesture = line.s === 'nur' ? 'talk' : null; });
        const r = await g.dialogue.play('m1.debrief');
        off();
        nur.gesture = null;
        talking = false;
        if (!r.stopped) g.objectives.complete('report');
      },
    });
    // M2, the evening: Azar tells Nur how he'll get into the step-well prison
    ia.add({
      id: 'nur:m2', getPosition: () => this.nur.position, radius: 2.0, label: 'Talk to Nur',
      when: () => !talking && g.campaign.currentMission?.id === 'M2' && g.objectives.isCurrent('talk_nur'),
      onUse: async () => {
        talking = true;
        const nur = this.nur;
        nur.faceTo(g.player.pos);
        const off = g.dialogue.on('line', ({ id, line }) => { if (id === 'm2.loft') nur.gesture = line.s === 'nur' ? 'talk' : null; });
        const r = await g.dialogue.play('m2.loft');
        off();
        nur.gesture = null;
        talking = false;
        if (r.stopped) return;
        g.objectives.complete('talk_nur');
        g.ui.message('<span style="font-size:16px">The bazaar chowk: a basket of melons by the fruit stall, where the patrol walks.</span>', 5);
      },
    });
  }

  /** Is Firoz living here now (rescued), or coming in with Azar (dawn)? */
  get firozHome() {
    let rescued = false;
    try { rescued = this.game.campaign.flag('firoz_rescued'); } catch { rescued = false; }
    return rescued || !!this.dawning;
  }

  /**
   * M2's end (prison.js escape): Azar comes in at dawn with Firoz behind him; Nur turns ('m2.dawn').
   * Finishing the 'home' step ends M2 (the campaign sets firoz_rescued, the board gets its pins).
   */
  dawn() {
    const g = this.game, f = this.firoz, nur = this.nur;
    this.dawning = true;
    this.life.setDawn(true);
    f.place(FIROZ_DOOR.x, FIROZ_DOOR.z, Math.atan2(nur.pos.x - FIROZ_DOOR.x, nur.pos.z - FIROZ_DOOR.z));
    f.gesture = null;
    const P = g.player; // Azar looks across the room at Nur, Firoz in front of him
    P.yaw = Math.atan2(-(nur.pos.x - P.pos.x), -(nur.pos.z - P.pos.z)); P.pitch = -0.05;
    P.updateCamera(0, g.clock.t);
    nur.faceTo(P.pos);
    g.objectiveHud.showBanner?.('Day 2', 'Dawn', 3);
    setTimeout(async () => {
      const off = g.dialogue.on('line', ({ id, line }) => {
        if (id !== 'm2.dawn') return;
        nur.gesture = line.s === 'nur' ? 'talk' : null;
        f.gesture = line.s === 'firoz' ? 'talk' : null;
        nur.faceTo(line.s === 'firoz' ? f.pos : g.player.pos);
      });
      await g.dialogue.play('m2.dawn');
      off();
      nur.gesture = f.gesture = null;
      g.objectives.complete('home');
      this.dawning = false;
      g.ui.message('Journal board: <b>Escape route: overflow channel</b>, <b>Firoz — safe at the loft</b><br><span style="font-size:16px;color:#cdb">Press <b>J</b> to look</span>', 5);
      // he feels his way to the bedroll
      f.walkTo([[FIROZ_HOME.x, FIROZ_HOME.z]], 0.6).then(() => { f.wantYaw = FIROZ_HOME.yaw; });
    }, 2200);
  }

  update(dt, t) {
    this.lighting.update(t, dt);
    this.life.update(t);
    for (const tr of this.torches) tr.flame.scale.set(1, 0.8 + 0.4 * (tr.flicker ?? 1), 1);
    // Nur watches Azar while he is in the room
    const p = this.game.player.pos;
    this.nur.look = Math.hypot(p.x - this.nur.pos.x, p.z - this.nur.pos.z) < 4.5 ? p.clone().setY(1.6) : null;
    this.nur.update(dt, t);
    const fh = this.firozHome;
    this.firoz.visible = fh; this.firozCol.solid = fh;
    if (fh) {
      this.firoz.update(dt, t);
      this.firozCol.x = this.firoz.pos.x; this.firozCol.z = this.firoz.pos.z;
      // blind: he turns his head to voices and steps, not his eyes
      this.firoz.look = !this.dawning && Math.hypot(p.x - this.firoz.pos.x, p.z - this.firoz.pos.z) < 3 ? p.clone().setY(1.5) : null;
    }
  }
}
