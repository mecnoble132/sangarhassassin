// What every scene shares. A scene is one place you can be in: the outdoor city (one connected
// scene, streamed in district chunks), a small interior (loft, prison, Kotwal's house, palace
// rooms) or a test scene (the courtyard). The game (game.js) owns the renderer, camera, player,
// hands, audio and story systems; a scene owns its THREE.Scene, collision, lights and people.
//
// Lifecycle:  build() once (the first time it is entered)  ->  enter(spawn) each time it is shown
//             -> update(dt, t) every frame while shown  ->  leave()  ->  dispose() only if unloaded.
// Leaving a scene keeps it built in memory (only its post-processing buffers are freed), so going
// back through a door is instant (PLAN.md Q4).
//
// Doors: this.doors = [{ id, position:{x,y,z}, label, to: 'sceneId', spawn: 'spawnId' }]. They become
// "E" prompts and the game fades to black and swaps scenes. Spawns: this.spawns = { id: { pos, yaw } }.
import * as THREE from 'three';
import { CollisionWorld } from '../collision.js';
import { Lighting } from '../lighting.js';
import { Interactions } from '../interact.js';
import { SUN_DIR } from '../world.js';
import { KINDS } from '../data/lighting.js';
import { clamp } from '../utils.js';

const _lc = new THREE.Vector3(); // lightLevel(): reused, it runs every frame

export class GameScene {
  constructor(game, id) {
    this.game = game;
    this.id = id;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0d0907);
    this.col = new CollisionWorld();
    this.torches = [];          // { pos, normal, lit, intensity } (lighting.js drives intensity)
    this.spawns = {};
    this.doors = [];
    this.interactions = new Interactions();
    this.lighting = null;
    this.outdoor = true;        // sunlight counts towards the visibility gem
    this.built = false;
    this.title = id;
  }

  /** Build everything. Subclasses call makeLighting() somewhere in here. */
  async build() {}

  makeLighting(opts = {}) {
    const g = this.game;
    this.lighting = new Lighting(g.renderer, this.scene, g.camera, this.torches, g.quality, opts);
    this.outdoor = opts.sun !== false;
    return this.lighting;
  }

  /** Doors -> E prompts. Called once after build(). */
  registerDoors() {
    for (const d of this.doors) {
      this.interactions.add({
        id: `door:${d.id}`, position: d.position, label: d.label, radius: d.radius ?? 1.8,
        onUse: () => this.game.goTo(d.to, d.spawn),
      });
    }
  }

  /** The scene is being shown. The game has already moved the camera into this.scene. */
  enter(spawnId) {}
  leave() {}
  update(dt, t) {}

  /** Scene-specific E actions that come before the generic prompts (takedown, torches). */
  tryInteract() { return false; }
  /** Prompt for those actions, or ''. */
  promptHtml() { return ''; }
  /** Text for the top-right status (guard state in the courtyard). */
  status() { return ''; }
  /** Called when the player is caught. Return true if the scene handled it. */
  reset() {
    // the M1 test start (Bazaar) resets to the cloth lane's gateway, not the square
    const s = (this.game.startId === 'bazaar' && this.spawns.bazaar) || this.spawns.default;
    if (s) this.game.player.reset(s.pos, s.yaw);
  }
  applyQuality(q) { this.lighting?.applyQuality(q); }
  onResize() { /* the canvas is drawn to directly: nothing sized to the window to rebuild */ }

  /** How lit the player is (0..1): open sky to the sun (outdoors) plus nearby lit torches. */
  lightLevel(p) {
    let L = 0.1;
    const c = _lc.set(p.x, p.y + 1.0, p.z);
    const col = this.col;
    // open to the sun (or the moon, which lights you much less) by day, dusk or night
    const D = this.lighting?.dir ?? SUN_DIR;
    const open = KINDS[this.lighting?.time ?? 'dusk'].open; // by kind of light, not by mood: the same for every recipe
    if (this.outdoor && !col.segmentBlocked(c.x, c.y, c.z, c.x + D.x * 60, c.y + D.y * 60, c.z + D.z * 60)) L += open;
    for (const t of this.torches) {
      const k = (t.intensity || 0) / 11;
      if (k < 0.05) continue;
      const d = c.distanceTo(t.pos);
      const e = k / (1 + (d / 2.3) ** 2);
      if (e < 0.03) continue;
      if (!col.segmentBlocked(c.x, c.y, c.z, t.pos.x, t.pos.y, t.pos.z)) L += e * 0.85;
    }
    return clamp(L, 0, 1);
  }

  dispose() {
    this.lighting?.suspend();
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      // shared materials (render/materials.js) may be drawn by other places too: they stay
      for (const x of [].concat(o.material ?? [])) if (!x.userData?.shared) x.dispose?.();
    });
    this.built = false;
  }
}
