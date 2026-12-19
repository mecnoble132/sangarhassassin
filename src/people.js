// Story people (Nur, Lakshmi Bai, gate guards, townsfolk). They use the guard's sculpted, animated body
// (body/guard-body.js) dressed through its outfit options, with no brain: a scene's script moves them.
//   const nur = new Npc(game, scene, { outfit: {...}, colors: {...}, pos, yaw, scale });
//   nur.walkTo([[x, z], ...], speed)   follow a path on foot (resolves when there)
//   nur.faceTo(p) / nur.lookAt(p | null) / nur.gesture = 'talk' | 'point' | 'poke' | null
//   nur.update(dt, t)                  every frame while near the player
import * as THREE from 'three';
import { GuardBody } from './body/guard-body.js';
import { shared } from './render/materials.js';
import { clamp, damp, angleDiff } from './utils.js';

// clothes for the Prologue cast (STORY.md cast table)
export const OUTFITS = {
  // Nur: indigo shawl over a dark kurta, no weapons
  nur: {
    outfit: { armour: false, shield: false, sword: false, spear: false, turban: false, coat: false, scarf: 0x2c3366, longSkirt: true, veil: false, beard: false },
    colors: { robe: 0x3c4270, veil: 0x2c3366, trousers: 0x2a2c3a, shoe: 0x3a2418, face: 0xc4a08a, hand: 0xccaa94 },
    scale: 0.93, slim: true,
  },
  // Lakshmi Bai: saffron skirt, red dupatta, a plain sash
  lakshmi: {
    outfit: { armour: false, shield: false, sword: false, spear: false, turban: false, coat: false, scarf: 0x8a2420, longSkirt: true, veil: false, beard: false },
    colors: { robe: 0xb86a18, veil: 0x8a2420, trousers: 0x6a2a18, shoe: 0x5a2a18, face: 0xba947c, hand: 0xc29c86 },
    scale: 0.92, slim: true,
  },
  // the gate guards: the courtyard guard's kit
  gateGuard: { outfit: { veil: false }, colors: {}, scale: 1 },
  gateGuard2: { outfit: { shield: false, veil: false }, colors: { coat: 0x2e4a5c, turban: 0xe6dcc6 }, scale: 1.02 },
  // Ustad Firoz: an old mason in a pale prison-worn robe, bearded, bareheaded (addEyeBand: the cloth over his eyes)
  firoz: {
    outfit: { armour: false, shield: false, sword: false, spear: false, turban: false, coat: false, scarf: null, longSkirt: true, veil: false, beard: true },
    colors: { robe: 0xc9c1b0, veil: 0xd6cfc0, trousers: 0xb0a896, shoe: 0x4a3a2a, face: 0x9c7c64, hand: 0xa4846c },
    scale: 0.95,
  },
  // the Kotwal, Bhairav Singh: the guards' kit, no spear or shield, a black coat and a saffron turban, big
  kotwal: { outfit: { shield: false, spear: false, veil: false }, colors: { coat: 0x221c1c, turban: 0xc8701a }, scale: 1.08 },
};

/** Firoz's white cloth over his blinded eyes, on an Npc's head. */
export function addEyeBand(npc) {
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.1, 0.045, 18, 1, true), shared('eye band', () => new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.95, side: THREE.DoubleSide })));
  band.position.set(0, 0.012, 0.01);
  npc.body.headTop.add(band);
  return band;
}

export class Npc {
  constructor(game, scene, { outfit = {}, colors = {}, pos = [0, 0, 0], yaw = 0, scale = 1, slim = false, name = 'npc', steps = true, drawDist = 48 } = {}) {
    this.game = game;
    this.name = name;
    this.steps = steps;
    this.drawDist = drawDist; // not drawn (nor posed) further than this from the camera
    const g = this.body = new GuardBody(scene, game.T, game.S, { outfit, colors, light: true, face: name });
    this.hasSpear = outfit.spear !== false;
    g.root.scale.setScalar(scale);
    this.scale = scale; this.slim = slim;
    this.pos = g.pos; this.pos.set(...pos);
    g.yaw = yaw;
    this.path = null; this.walkSpeed = 1.1; this.arrived = null;
    this.wantYaw = null;
    this.look = null;      // Vector3 to look at, or null
    this.gesture = null;   // 'talk' | 'point' | 'poke' | null
    this.g = { talk: 0, point: 0, poke: 0 };
    this.pokeT = 0; this.thrust = 0;
    this.pointAt = null;
    this.visible = true;
    // level of detail: tiny parts (eyes, nails, jewels, buckles) are hidden beyond 12 m, and far people
    // animate less often; skirts stop rippling beyond 18 m
    this.tiny = [];
    g.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingSphere();
      // a merged mesh (rigidskin.js) knows whether it holds the tiny parts
      if (o.userData.rigid ? o.userData.tiny : o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) < 0.07) this.tiny.push(o);
    });
    g.root.userData.lodManaged = true; // its tiny parts are this class's (rigidskin.js personLod leaves them)
    this.detail = true; this.frame = 0; this.acc = 0;
    g.animate(0, 0);
  }

  get root() { return this.body.root; }
  get position() { return this.pos; }
  get yaw() { return this.body.yaw; }
  set yaw(v) { this.body.yaw = v; }
  get moving() { return !!this.path; }

  set visible(v) { this._vis = v; this.body.root.visible = v; }
  get visible() { return this._vis; }

  place(x, z, yaw) { this.pos.set(x, 0, z); if (yaw != null) this.body.yaw = yaw; this.path = null; this.body.speed = 0; this.wantYaw = null; }

  /** Walk along the points [[x, z], ...]. Resolves on arrival. */
  walkTo(points, speed = 1.1) {
    this.path = points.map(([x, z]) => new THREE.Vector2(x, z));
    this.walkSpeed = speed;
    this.wantYaw = null;
    return new Promise((res) => { this.arrived = res; });
  }
  stop() { this.path = null; this.arrived?.(); this.arrived = null; }

  yawTo(p) { return Math.atan2(p.x - this.pos.x, p.z - this.pos.z); }
  faceTo(p) { this.wantYaw = this.yawTo(p); }

  update(dt, t) {
    if (!this._vis) return;
    const b = this.body;
    // ---- walking
    let target = 0, wantYaw = this.wantYaw;
    if (this.path) {
      const w = this.path[0];
      const dx = w.x - this.pos.x, dz = w.y - this.pos.z, d = Math.hypot(dx, dz);
      if (d < (this.path.length > 1 ? 0.45 : this.arriveR ?? 0.12)) { // arriveR: running, no easing in (bazaar-unrest.js)
        this.path.shift();
        if (!this.path.length) { this.path = null; const r = this.arrived; this.arrived = null; r?.(); }
      } else {
        wantYaw = Math.atan2(dx, dz);
        const align = Math.cos(clamp(Math.abs(angleDiff(b.yaw, wantYaw)), 0, Math.PI / 2));
        // ease in to the last point
        target = this.walkSpeed * clamp(align * 1.4 - 0.4, 0, 1) * (this.path.length === 1 && !this.noEase ? clamp(d / 0.6, 0.25, 1) : 1); // noEase: following someone, no slowing at each step
      }
    }
    if (wantYaw != null) {
      const dy = angleDiff(b.yaw, wantYaw);
      const turn = clamp(dy, -2.6 * dt, 2.6 * dt) * (Math.abs(dy) > 0.01 ? 1 : 0);
      b.yaw += turn;
      b.turnRate = damp(b.turnRate, turn / Math.max(dt, 1e-4), 8, dt);
      if (!this.path && Math.abs(dy) < 0.01) this.wantYaw = null;
    } else b.turnRate = damp(b.turnRate, 0, 8, dt);
    b.speed = damp(b.speed, target, 4, dt);
    this.pos.x += Math.sin(b.yaw) * b.speed * dt;
    this.pos.z += Math.cos(b.yaw) * b.speed * dt;
    const stepped = b.setLocomotion(b.speed, b.turnRate, dt, 0.68 * this.scale);
    if (stepped && this.steps && this.game.audio.ready) this.game.audio.guardStep(this.pos, 0.35);

    // ---- head: look at the target (people turn their head, then their eyes lead)
    const wantHead = b.lookAt(this.look, { idle: Math.sin(t * 0.23 + this.pos.x) * 0.25, limit: 1.2, dt }); // idle: glancing around
    // too far round: turn the body too (while standing)
    if (this.look && !this.path && Math.abs(wantHead) > 1.0 && this.wantYaw == null) this.wantYaw = this.yawTo(this.look);
    b.headPitch = damp(b.headPitch, this.look ? clamp(-Math.atan2((this.look.y ?? 1.6) - 1.6 * this.scale, Math.hypot(this.look.x - this.pos.x, this.look.z - this.pos.z)), -0.4, 0.4) : 0.04, 4, dt);

    // ---- gestures fade in and out
    for (const k of ['talk', 'point', 'poke']) this.g[k] = damp(this.g[k], this.gesture === k ? 1 : 0, 5, dt);
    b.alertPose = this.hasSpear ? this.g.poke : 0;
    // far away: not drawn, not animated (they still walk)
    const cam = this.game.camera.position;
    const dist = Math.hypot(cam.x - this.pos.x, cam.z - this.pos.z);
    const shown = dist < this.drawDist;
    b.root.visible = shown;
    if (!shown) { b.root.position.copy(this.pos); return; }
    const detail = dist < 12;
    if (detail !== this.detail) { this.detail = detail; for (const m of this.tiny) m.visible = detail; }
    b.skirtRipple = dist < 18;
    // far: pose every 2nd (12–25 m) or 3rd (beyond) frame, with the time that passed
    this.acc += dt;
    const every = dist < 12 ? 1 : dist < 25 ? 2 : 3;
    if (++this.frame % every !== 0) { b.root.position.copy(this.pos); b.root.rotation.y = b.yaw; return; }
    const step = this.acc; this.acc = 0;
    b.animate(step, t);
    this.pose(step, t);
  }

  // gestures on top of the walk cycle
  pose(dt, t) {
    const b = this.body, { talk, point, poke } = this.g;
    b.gesture(t, { talk, point, pointAt: this.pointAt, slim: this.slim, hasSpear: this.hasSpear });
    if (this.hasSpear && poke > 0.01) {
      // the spear levelled and thrust into the target (this.pointAt), in cycles of 1.8 s; this.thrust is 0..1
      if (this.gesture === 'poke') this.pokeT += dt;
      const ph = (this.pokeT % 1.8) / 1.8;
      this.thrust = this.gesture !== 'poke' ? 0 : ph < 0.35 ? 0 : ph < 0.5 ? (ph - 0.35) / 0.15 : ph < 0.7 ? 1 : 1 - (ph - 0.7) / 0.3;
      b.aim(this.pointAt, { k: poke, thrust: this.thrust, scale: this.scale });
    }
    b.spreadNeck(); // last: after every change to the head's pitch
  }

  /** World position of the spear tip (for sounds). */
  spearTip(out = new THREE.Vector3()) {
    return out.set(0, 1.42, 0).applyMatrix4(this.body.spear.matrixWorld);
  }
}
