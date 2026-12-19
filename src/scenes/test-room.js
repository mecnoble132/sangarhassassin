// A small empty interior to test the scene switcher (PLAN.md Stage 1): a plastered room with a
// wooden floor, one oil lamp, the journal board on the wall and a door back to the city. The pigeon
// loft, prison, Kotwal's house and palace rooms will be built the same way. It also holds the skinned
// guard (AAA-ROADMAP.md Phase 5) going through everything his body is asked to do (guard-demo.js).
import * as THREE from 'three';
import { GameScene } from './base.js';
import { Greybox, Chunk, greyboxMaterials } from './chunks.js';
import { GuardDemo } from './guard-demo.js';

const W = 8, D = 6, H = 3.2;

export class TestRoomScene extends GameScene {
  constructor(game) {
    super(game, 'room');
    this.title = 'Test room (interior)';
  }

  async build() {
    const g = this.game;
    const mats = greyboxMaterials(g.T);
    // room origin at (0,0,0); walls are 0.3 thick outside the 8 × 6 floor
    const holder = new Chunk({ id: 'room', name: 'Room', bounds: { x0: -W / 2, z0: -D / 2, x1: W / 2, z1: D / 2 } });
    const gb = new Greybox(mats, this.col, 3);
    gb.block(0, -0.2, 0, W, 0.2, D, 'wood', { surface: 'wood', climb: false });
    gb.block(0, H, 0, W + 0.6, 0.3, D + 0.6, 'woodDark', { climb: false });
    gb.block(0, 0, -D / 2 - 0.15, W + 0.6, H, 0.3, 'plaster', { climb: false });
    gb.block(0, 0, D / 2 + 0.15, W + 0.6, H, 0.3, 'plaster', { climb: false });
    gb.block(-W / 2 - 0.15, 0, 0, 0.3, H, D, 'plaster', { climb: false });
    gb.block(W / 2 + 0.15, 0, 0, 0.3, H, D, 'plaster', { climb: false });
    // ceiling beams
    for (let x = -3; x <= 3; x += 1.5) gb.block(x, H - 0.22, 0, 0.18, 0.22, D, 'woodDark', { collide: false });
    // the door back out (south wall), a low table and a chest you can climb on
    // doorway() draws on the outside of a box: a box a little smaller than the room puts it on the inner face
    const door = gb.doorway(0, 0, W, D - 0.1, 'S', 0);
    door.stand.set(0, 0, D / 2 - 0.9); // inside, in front of the door
    gb.block(-2.4, 0, -1.2, 1.6, 0.75, 0.9, 'wood', { surface: 'wood' });
    gb.block(3.1, 0, 1.8, 1.2, 0.6, 0.7, 'woodDark', { surface: 'wood' });
    // the journal board on the north wall
    gb.block(0.8, 1.0, -D / 2 + 0.05, 1.8, 1.2, 0.06, 'wood', { collide: false });
    gb.flushInto(holder);
    this.scene.add(holder.detail);
    holder.detail.visible = true;

    // one oil lamp in a wall niche
    const lampPos = new THREE.Vector3(-W / 2 + 0.25, 2.0, 0.5);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(4, 2.2, 0.9) }));
    lamp.position.copy(lampPos);
    lamp.userData.noAO = true;
    this.scene.add(lamp);
    this.torches = [{ pos: lampPos, normal: new THREE.Vector3(1, 0, 0), lit: true, intensity: 0, range: 9 }];
    this.makeLighting({ sky: false, sun: false, background: [0.02, 0.014, 0.01], fog: { color: [0.05, 0.035, 0.03], density: 0.004 }, hemi: 0.18, env: 0.15 });

    this.spawns.fromCity = { pos: door.stand.clone(), yaw: 0 };
    this.spawns.default = this.spawns.fromCity;
    this.doors.push({ id: 'out', position: { x: 0, y: 1, z: D / 2 - 0.05 }, label: 'Go outside', to: 'city', spawn: 'fromRoom' });
    this.registerDoors();
    this.interactions.add({
      id: 'board', position: { x: 0.8, y: 1.6, z: -D / 2 + 0.1 }, radius: 1.9, label: 'Look at the journal board',
      onUse: () => g.openBoard(),
    });

    try {
      this.demo = await GuardDemo.load(this);
      this.interactions.add({
        id: 'guard-next', position: { x: -2.4, y: 0.9, z: -1.2 }, radius: 1.9, label: 'Next guard action',
        onUse: () => this.demo.next(),
      });
    } catch (e) { console.warn('test room: the skinned guard did not load', e); }
  }

  update(dt, t) {
    this.lighting.update(t, dt);
    this.demo?.update(dt, t);
  }
}
