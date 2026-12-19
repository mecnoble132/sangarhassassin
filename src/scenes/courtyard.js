// The Stage 0 test courtyard: one guard, torches you can snuff, the fountain. Kept as a test scene
// (open index.html?scene=courtyard). What used to be in main.js before the game skeleton.
import * as THREE from 'three';
import { GameScene } from './base.js';
import { NavGrid } from '../collision.js';
import { buildWorld, buildAwnings } from '../world.js';
import { buildPlants } from '../plants.js';
import { Effects } from '../effects.js';
import { Guard } from '../ai/guard-brain.js';

export class CourtyardScene extends GameScene {
  constructor(game) {
    super(game, 'courtyard');
    this.title = 'Courtyard at Dusk';
  }

  async build() {
    const g = this.game, q = g.quality, scene = this.scene, col = this.col;
    const world = buildWorld(scene, g.T, col, q);
    const awnings = buildAwnings(scene, g.T, col);
    const plants = buildPlants(scene, g.T, world, q);
    const cp = plants.canopy;
    col.addCyl(cp.x, cp.z, cp.r, cp.y0, cp.y1, { solid: false });
    this.torches = world.torches;
    this.makeLighting();
    this.effects = new Effects(scene, g.camera, g.renderer, g.T, world, q);
    this.nav = new NavGrid(col);
    this.guard = new Guard(scene, g.T, col, this.nav, g.audio, g.S);
    Object.assign(this, { world, awnings, plants });
    this.spawns.default = { pos: world.spawn, yaw: world.spawnYaw };
    this.fountain = world.fountain;
    // crickets, and pigeons cooing on the parapets round the courtyard
    const rnd = Math.random;
    this.sound = {
      crickets: () => true,
      pigeonSpot: () => {
        const side = Math.floor(rnd() * 4), s = rnd() * 28 - 14;
        return side === 0 ? { x: s, y: 8.3, z: -15.3 } : side === 1 ? { x: s, y: 8.3, z: 15.3 } : side === 2 ? { x: 15.3, y: 8.3, z: s } : { x: -15.3, y: 7.3, z: s };
      },
    };

    this.guard.cbs = {
      onSuspicious: () => g.audio.suspicious(),
      onAlert: () => { g.audio.alert(); g.flashRed(0.6); g.ui.message('<span style="color:#ff6a50">Spotted!</span>', 1.5); },
      onCaught: () => {
        // in the story (M1 on) a capture means the step-well prison; otherwise this test scene resets
        if (g.capture({ by: this.guard.pos ?? this.guard.position })) return;
        g.audio.caught();
        g.ui.message('You were caught.<br><span style="font-size:16px;color:#cdb">Resetting…</span>', 2.5);
        g.fadeThen(() => this.reset(), { delay: 0.4 });
      },
    };
  }

  reset() {
    const { player, audio } = this.game;
    const s = this.spawns.default;
    player.reset(s.pos, s.yaw);
    this.guard.reset();
    this.torches.forEach((t, i) => { if (!t.lit) { t.lit = true; audio.setTorch(i, true); } });
  }

  update(dt, t) {
    const { player, camera } = this.game;
    const guard = this.guard;
    guard.update(dt, t, player, guard.cbs);
    player.extraColliders = (guard.state === 'down' || guard.state === 'takedown') ? [] : [{ type: 'cyl', x: guard.pos.x, z: guard.pos.z, r: 0.3, y0: guard.pos.y, y1: guard.pos.y + 1.8, solid: true }];
    this.lighting.update(t, dt);
    this.effects.update(dt, t);
    this.effects.updateDustLight(this.col, 12);
    this.plants.update(t);
    this.awnings.update(t);
    guard.cone.visible = this.game.coneOn && guard.state !== 'down' && guard.state !== 'takedown';
    if (guard.state === 'alert') this.game.flashRed(0.12, true);
  }

  // Which torch (if any) is in reach and roughly in view?
  torchInReach() {
    const cam = this.game.camera;
    const eye = cam.position;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    let best = null, bd = 1e9;
    for (const t of this.torches) {
      const to = t.pos.clone().sub(eye);
      const d = to.length();
      if (d > 2.3) continue;
      if (dir.angleTo(to) > 0.55) continue;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  tryInteract() {
    const { player, audio, ui } = this.game;
    const guard = this.guard;
    if (guard.canTakedown(player)) {
      player.startTakedown(guard);
      guard.beginTakedown();
      audio.takedown();
      ui.message('Silent takedown', 2);
      return true;
    }
    const t = this.torchInReach();
    if (t) {
      player.interact = { active: true, t: 0, target: t.pos.clone(), done: false, torch: t };
      return true;
    }
    return false;
  }

  onInteractHit(torch) {
    if (!torch) return;
    const audio = this.game.audio;
    torch.lit = !torch.lit;
    audio.setTorch(this.torches.indexOf(torch), torch.lit);
    if (torch.lit) audio.ignite();
  }

  promptHtml() {
    const { player } = this.game;
    if (!player.takedown.active && this.guard.canTakedown(player)) return '<b>E</b>Silent takedown';
    if (!player.interact.active && !player.takedown.active) {
      const tr = this.torchInReach();
      if (tr) return tr.lit ? '<b>E</b>Snuff torch' : '<b>E</b>Light torch';
    }
    return '';
  }

  guardState() { return { state: this.guard.state, awareness: this.guard.awareness }; }

  applyQuality(q) { super.applyQuality(q); this.effects?.setQuality(q); }
  onResize() { super.onResize(); this.effects?.setQuality(this.game.quality); }
}
