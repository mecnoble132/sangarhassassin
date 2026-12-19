// M2 "Below the Step-Well", the city part (STORY.md M2 step 1, PLAN.md "M2"): getting caught on purpose.
//
//   melon   : a basket of melons in front of the fruit stall on the chowk's south side, on the chowk
//             patrol's beat. E takes one. Only a street guard who sees it (in front of him, in range,
//             nothing between) makes it a theft: he shouts 'm2.thief' and comes for Azar (the full guard
//             AI, bazaar-guards.js). Nobody watching: Azar puts it back ('m2.melon_unseen').
//   grabbed : the guard's grab is game.capture(), which in M2 is the scripted capture (campaign.caught
//             { scripted }: not counted, costs nothing). Running off until they give up takes the step
//             back ('m2.lost_them'): steal another.
//   Kotwal  : after the grab's fade, Azar is held in the chowk; the Kotwal lifts his chin with his mace
//             ('m2.kotwal'), then a fade to the step-well prison's cell (prison.js wake, scripted).
import * as THREE from 'three';
import { flat, toPalette } from '../render/materials.js';
import { Npc, OUTFITS } from '../people.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const BASKET = { x: -8.85, z: -131.7 };         // in front of the fruit stall at (−11.5, −130.6)
const SEE_RANGE = 16;                            // m: a street guard sees the theft this far
const SEE_FOV = 75 * Math.PI / 180;              // either side of where his head points
// where Azar is held for the Kotwal: in the chowk, facing east towards the well and the tea stall's lamp
const HELD = { x: -6.0, z: -136.5, yaw: -Math.PI / 2 };
const GUARD_KIT = { outfit: { veil: false, shield: false }, colors: { coat: 0x7c2c24, turban: 0xd88d2a } };

export class M2City {
  constructor(city) {
    this.city = city;
    this.game = city.game;
  }

  setup() {
    const { game, scene, col } = this.city;
    // the basket and its melons (one goes when Azar takes it)
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.32, 14, 1, true), flat(0x8a6a3a, 0.95, { side: THREE.DoubleSide }));
    basket.position.set(BASKET.x, 0.16, BASKET.z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.025, 6, 16), basket.material);
    rim.rotation.x = Math.PI / 2; rim.position.set(BASKET.x, 0.32, BASKET.z);
    scene.add(toPalette(basket), toPalette(rim));
    col.addCyl(BASKET.x, BASKET.z, 0.42, 0, 0.32, { climb: false });
    const skin = flat(0x4f7a2a, 0.55);
    const stripe = flat(0x2f4f1a, 0.6);
    this.melons = [[-0.16, 0.34, -0.1], [0.17, 0.34, -0.06], [0.0, 0.35, 0.17], [0.02, 0.52, 0.0], [-0.2, 0.33, 0.16]].map(([x, y, z], i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), i % 2 ? stripe : skin);
      m.scale.set(1, 0.86, 1.08); m.rotation.y = i * 1.3;
      m.position.set(BASKET.x + x, y, BASKET.z + z);
      scene.add(toPalette(m));
      return m;
    });
    this.taken = 0;

    // the Kotwal and two of his men, only there while Azar is held (stageKotwal)
    this.kotwal = new Npc(game, scene, { ...OUTFITS.kotwal, name: 'kotwal', drawDist: 30 });
    this.holders = [0, 1].map((i) => new Npc(game, scene, { ...GUARD_KIT, name: 'holder' + i, drawDist: 30 }));
    for (const n of [this.kotwal, ...this.holders]) n.visible = false;

    this.city.interactions.add({
      id: 'm2:melon', position: { x: BASKET.x, y: 0.5, z: BASKET.z }, radius: 1.6, label: 'Steal a melon',
      when: () => this.live && game.objectives.isCurrent('melon') && !game.capturing,
      onUse: () => this.steal(),
    });
    // a new or restarted M2: the melons back in the basket
    game.objectives.on('start', ({ mission }) => { if (mission === 'M2') this.reset(); });
  }

  get live() {
    const g = this.game;
    return g.campaign?.currentMission?.id === 'M2' && g.objectives.missionId === 'M2' && !g.objectives.completed;
  }

  reset() {
    this.taken = 0;
    for (const m of this.melons) m.visible = true;
    this.chaser = null;
  }

  /** The street guard (not a roof lookout) who sees Azar now, or null. */
  watcher() {
    const G = this.city.guards, P = this.game.player;
    let best = null, bd = Infinity;
    for (const g of G.guards) {
      if (g.roofY != null || g.offDuty || g.state === 'down' || g.state === 'takedown') continue;
      if (!G.sees(g.pos, g.yaw + g.headYaw, 1.6, P.pos, SEE_RANGE, SEE_FOV)) continue;
      const d = Math.hypot(g.pos.x - P.pos.x, g.pos.z - P.pos.z);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  steal() {
    const g = this.game, P = g.player;
    const m = this.melons[this.melons.length - 1 - this.taken];
    if (m) m.visible = false;
    if (g.audio.ready) g.audio.burst({ dur: 0.08, type: 'lowpass', freq: 600, gain: 0.08, pos: P.pos });
    const w = this.watcher();
    if (!w) {
      // nobody saw: put it back
      setTimeout(() => { if (m) m.visible = true; }, 1400);
      if (!g.dialogue.isPlaying) g.dialogue.play('m2.melon_unseen');
      return;
    }
    this.taken++;
    g.objectives.complete('melon');
    this.chaser = w;
    const G = this.city.guards;
    G.rouse(w, P.pos, g.clock.t);
    w.cbs.onAlert();
    g.dialogue.stop();
    g.dialogue.play('m2.thief');
  }

  tick(dt, t) {
    const g = this.game;
    if (!this.live) return;
    // ran off and they gave up: the theft didn't work, steal another
    if (g.objectives.isCurrent('grabbed') && !g.capturing && !this.held && !this.city.guards.chasing) {
      g.objectives.undo('melon');
      this.chaser = null;
      if (!g.dialogue.isPlaying) g.dialogue.play('m2.lost_them');
    }
    if (this.held) {
      this.kotwal.update(dt, t);
      for (const h of this.holders) h.update(dt, t);
    }
  }

  /**
   * Called by game.capture() in M2, in the black after the grab: Azar is held in the chowk and the Kotwal
   * comes. The fade lifts on it; when the Kotwal has spoken, a fade to the prison (game.toDeepCells).
   */
  stageKotwal() {
    const g = this.game, P = g.player;
    this.held = true;
    this.city.guards.reset(); // everyone back on their beats (the patrol has him)
    g.dialogue.stop();
    g.ui.message('', 0.01); // no left-over hunt messages over the Kotwal
    P.reset(V3(HELD.x, 0, HELD.z), HELD.yaw);
    const fx = -Math.sin(HELD.yaw), fz = -Math.cos(HELD.yaw); // Azar's forward
    const rx = -fz, rz = fx;                                     // his right
    const k = this.kotwal;
    k.place(HELD.x + fx * 1.15, HELD.z + fz * 1.15);
    k.body.yaw = Math.atan2(-fx, -fz);
    k.visible = true;
    const at = [[0.62, -0.15], [-0.62, -0.15]];
    this.holders.forEach((h, i) => {
      const [side, fwd] = at[i];
      h.place(HELD.x + rx * side + fx * fwd, HELD.z + rz * side + fz * fwd);
      h.body.yaw = Math.atan2(-rx * side, -rz * side) + (i ? -0.5 : 0.5); // turned in to Azar
      h.visible = true;
    });
    const chin = V3(HELD.x + fx * 0.25, 1.45, HELD.z + fz * 0.25);
    // held: the head pulled up by the mace under the chin, a little shake
    let tt = 0;
    g.control = {
      update: (dt, t) => {
        tt += dt;
        g.hands.root.visible = false; // his arms are held behind him
        const lift = tt < 7 ? 0.22 : 0.05;
        P.pitch += (lift - P.pitch) * Math.min(1, dt * 3) + Math.sin(t * 17) * 0.002;
        P.yaw = HELD.yaw + Math.sin(t * 1.3) * 0.015;
        P.updateCamera(dt, t);
        k.look = P.pos.clone().setY(1.55);
      },
    };
    P.pitch = -0.4;
    setTimeout(async () => {
      k.gesture = 'point'; k.pointAt = chin;
      const off = g.dialogue.on('line', ({ id, line }) => {
        if (id !== 'm2.kotwal') return;
        k.gesture = line.s === 'kotwal' ? (line.how ? 'point' : 'talk') : null;
        k.pointAt = chin;
      });
      await g.dialogue.play('m2.kotwal');
      off();
      k.gesture = null;
      g.fadeThen(async () => {
        this.held = false;
        for (const n of [k, ...this.holders]) n.visible = false;
        await g.toDeepCells();
      }, { delay: 0.6 });
    }, 900);
  }
}
