// M1 "The Green Turban", piece 2 (STORY.md M1, PLAN.md "M1"): Mir Bakhsh and the captain in the bazaar.
//
//   argue  : Mir Bakhsh shouts at the cloth merchant (shop on the lane's west side). Coming close
//            plays 'm1.cloth_market' (overheard) and finishes the 'find' step.
//   walk   : he limps up the lane, through the west lane and the chowk to the tea stall. Now and then he
//            stops and looks back over his shoulder. Being seen close behind him fills the suspicion
//            meter: half full, he stops and stares (a warning); full, he knows he is followed.
//   meet   : the captain waits by the bench. Crouch within 4 m (the crates are cover) to hear
//            'm1.tea_stall'; if the key lines are missed they go over it again.
//            While Azar is close behind he mutters his lists to himself ('m1.mutter', in order).
//   leave  : he limps out by the east lane; the folded list flutters out of his sash ('m1.list_drop')
//            and glints on the ground; he goes south down the back lane.
//   list   : E picks it up: the page fills the screen (game.readNote, src/note.js), then Azar says what
//            it means ('m1.list') and the pins go up. Back up on a roof (the shed and crate at the east
//            lane's mouth) plays Azar's thought ('m1.rooftop'), then a fade takes him to the loft,
//            where telling Nur ('m1.debrief', loft.js) finishes M1.
//
// Spotted (the meter full): he points and shouts for the bazaar guards ('m1.shout', bazaar-guards.js),
// who run for Azar. A grab is the step-well prison (game.capture; M1 is replayed). Shaking them off
// (out of sight until they give up) lets the tail go on: he walks on, warier than before.
// Losing him (too far behind for too long) fades out and starts the tail again from the cloth shop.
import * as THREE from 'three';
import { flat, toPalette } from '../render/materials.js';
import { Npc } from '../people.js';
import { BAZAAR } from './bazaar.js';
import { clamp, damp, angleDiff } from '../utils.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const FAR = { x: 1e6, y: 0, z: 1e6 }; // the listen zone is nowhere except during the meeting

// where he stands arguing (in the lane in front of the cloth shop, facing the merchant)
const ARGUE = { x: -1.15, z: BAZAAR.clothShop.z, yaw: -Math.PI / 2 };
// the meeting at the tea stall: Mir Bakhsh stands, the captain by the bench
const MEET = { x: 12.0, z: -140.8 };
const CAPTAIN = { x: 14.1, z: -141.7 };

// the route to the tea stall; look: stop here and look back the way he came
const ROUTE = [
  { p: [-1.0, -106] },
  { p: [-1.0, -113.8], look: true },
  { p: [-9, -113.8] },
  { p: [-17, -113.8], look: true },
  { p: [-17, -121] },
  { p: [-17, -127.5], look: true },
  { p: [-13, -132] },
  { p: [-4, -134.6] },
  { p: [5, -135.4], look: true },
  { p: [9.6, -138.0] },
  { p: [MEET.x, MEET.z] },
];
// out by the east lane (the list falls on the way) and south down the back lane
const EXIT = [[17, -139.8], [21.8, -139.6], [24, -136.4], [29, -135.9], [33.5, -135.8], [37.5, -133.5], [37.5, -120], [37.5, -104], [37.5, -89]];

const SPEED = 0.85;          // m/s, with the limp
const LOOK_SECONDS = 2.4;    // a look back over his shoulder
const SIGHT = 16;            // m, how far he notices someone behind him
const CONE = 1.05;           // rad either side of where his head points
const LOSE_DIST = 32;        // m: further than this for LOSE_SECONDS and he is lost
const LOSE_SECONDS = 7;
const WARN = 0.5;            // suspicion: he stops and stares
const SHOUT_RANGE = 32;     // m: guards further from him than this don't hear his shout
const MEET_WAIT = 22;        // s the two talk (muffled) before saying it anyway
const MUTTER_RANGE = 9;      // m: close enough to hear him muttering his lists
const MUTTER_GAP = 8;        // s between mutters
const FALL = 1.1;            // s the dropped paper takes to flutter down

// his clothes: a green turban, a long dark-plum coat over a cream robe, a steward's sash
const MIR_BAKHSH = {
  outfit: { armour: false, shield: false, sword: false, spear: false, turban: true, coat: true, veil: false },
  colors: { turban: 0x2e7a34, coat: 0x4a2238, robe: 0xe6dcc6, trousers: 0xd8cfbc, shoe: 0x5a2a18, face: 0xb08a70 },
  scale: 1.0,
};
// the palace guard captain: the guards' kit without spear or shield, a dark red coat and a white turban
const CAPTAIN_KIT = {
  outfit: { shield: false, spear: false, veil: false },
  colors: { coat: 0x6a1a1a, turban: 0xeee6d6 },
  scale: 1.04,
};

const CSS = `
.rs-sus { position: fixed; left: 22px; top: 78px; z-index: 40; pointer-events: none; opacity: 0; transition: opacity .3s;
  font: 600 11px/1 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #8fd08a;
  text-shadow: 0 1px 2px #000; }
.rs-sus.on { opacity: 1; }
.rs-sus .bar { margin-top: 5px; width: 160px; height: 6px; border-radius: 3px; background: rgba(0,0,0,.45);
  box-shadow: 0 0 0 1px rgba(255,255,255,.15); overflow: hidden; position: relative; }
.rs-sus .bar i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: #f2c230; }
.rs-sus .bar b { position: absolute; left: 50%; top: -2px; bottom: -2px; width: 1px; background: rgba(255,255,255,.5); }
.rs-sus .st { margin-top: 4px; font-weight: 500; letter-spacing: .04em; text-transform: none; color: #e9dfcf; font-size: 12px; }
`;

export class M1Tail {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    this.state = 'off';
    this.sus = 0;
  }

  setup() {
    const { game, scene, col } = this.city;
    this.mb = new Npc(game, scene, { ...MIR_BAKHSH, pos: [ARGUE.x, 0, ARGUE.z], yaw: ARGUE.yaw, name: 'mirBakhsh', drawDist: 60 });
    this.captain = new Npc(game, scene, { ...CAPTAIN_KIT, pos: [CAPTAIN.x, 0, CAPTAIN.z], yaw: 0, name: 'captain', drawDist: 45 });
    this.captain.faceTo({ x: MEET.x, z: MEET.z });
    this.mbCol = col.addCyl(ARGUE.x, ARGUE.z, 0.3, 0, 1.7, {});
    this.capCol = col.addCyl(CAPTAIN.x, CAPTAIN.z, 0.3, 0, 1.7, {});
    this.limp = 0;

    // the folded list: a little square of paper, on the ground once he drops it
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.014, 0.15), flat(0xe9dcbc, 0.95));
    paper.visible = false;
    scene.add(toPalette(paper));
    this.list = paper;
    // a soft glint over it while it lies there, so it reads from across the lane
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.25, 'rgba(255,220,150,.55)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
    cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
    this.glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.glint.visible = false;
    scene.add(this.glint);

    // E: pick up the list
    const ia = this.city.interactions;
    ia.add({
      id: 'm1:list', getPosition: () => this.list.position, radius: 1.7, height: 1.8, label: 'Pick up the paper',
      when: () => this.list.visible && this.fallT <= 0 && game.objectives.isCurrent('list'),
      onUse: () => this.pickUpList(),
    });
    // eavesdrop at the tea stall: crouch within 4 m of Mir Bakhsh while he talks to the captain
    this.zone = ia.addListenZone({ id: 'm1:tea', getPosition: () => (this.state === 'meet' ? this.mb.pos : FAR), radius: 4, hint: 'Crouch to listen' });

    // the suspicion meter
    if (!document.getElementById('rs-sus-css')) {
      const s = document.createElement('style'); s.id = 'rs-sus-css'; s.textContent = CSS; document.head.append(s);
    }
    this.hud = document.createElement('div');
    this.hud.className = 'rs-sus';
    this.hud.innerHTML = 'Mir Bakhsh<div class="bar"><i></i><b></b></div><div class="st"></div>';
    document.body.append(this.hud);
    this.hudBar = this.hud.querySelector('i'); this.hudSt = this.hud.querySelector('.st');

    // a new or restarted M1 (after a capture) puts everyone back
    game.objectives.on('start', ({ mission }) => { if (mission === 'M1') this.reset(); });
    this.reset();
  }

  /** M1 is the mission and Azar has talked to Nur: Mir Bakhsh is in the bazaar. */
  get live() {
    const g = this.game;
    return g.campaign?.currentMission?.id === 'M1' && g.objectives.missionId === 'M1' && !g.objectives.completed;
  }

  reset() {
    this.mb.place(ARGUE.x, ARGUE.z, ARGUE.yaw);
    this.mb.gesture = null; this.mb.look = null;
    this.captain.place(CAPTAIN.x, CAPTAIN.z, 0);
    this.captain.faceTo({ x: MEET.x, z: MEET.z });
    this.list.visible = false; this.glint.visible = false; this.fallT = 0;
    this.mutterI = 0; this.mutterT = 4;
    this.sus = 0; this.warned = false; this.lostT = 0;
    this.state = 'argue'; this.heardArgue = false; this.argueTalk = null;
    this.leg = 0; this.pause = 0; this.stare = 0;
    this.meetT = 0; this.talking = false;
    this.busy = false;
    this.alarmed = false;
  }

  // ------------------------------------------------------------------ the frame
  tick(dt, t) {
    const g = this.game;
    const live = this.live;
    this.mb.visible = live && this.state !== 'gone';
    this.captain.visible = live;
    if (!live) { this.showHud(false); this.mbCol.solid = this.capCol.solid = false; return; }
    this.mbCol.solid = this.mb.visible; this.capCol.solid = true;
    const P = g.player.pos;
    const d = Math.hypot(P.x - this.mb.pos.x, P.z - this.mb.pos.z);

    switch (this.state) {
      case 'argue': this.argue(dt, t, d); break;
      case 'walk': this.walk(dt, t, d); break;
      case 'meet': this.meet(dt, t, d); break;
      case 'leave': this.leave(dt, t); break;
    }
    // back up on a roof after picking up the list
    if (g.objectives.isCurrent('rooftop') && !this.busy && g.player.grounded && P.y > 2.4) {
      this.busy = true;
      g.dialogue.play('m1.rooftop').then(() => {
        this.busy = false;
        if (!g.objectives.complete('rooftop')) return;
        // across the rooftops, home to the loft (a fade, not a long walk)
        g.ui.message('<span style="font-size:18px">Back across the rooftops to the pigeon loft…</span>', 2.5);
        setTimeout(() => g.goTo('loft', 'fromCity'), 1200);
      });
    }
    this.updateList(dt, t);

    // being seen while following (not while he is busy arguing at the start)
    const watching = this.state === 'walk' || this.state === 'meet' || (this.state === 'argue' && g.objectives.done.has('find'));
    if (this.alarmed) this.afterAlarm();
    else if (watching && !this.busy && g.fade.phase === 'none') this.updateSuspicion(dt, t, d);
    else this.sus = Math.max(0, this.sus - dt * 0.1);
    this.showHud(watching && (this.sus > 0.01 || d < 20));

    // people: the limp, the bodies' colliders
    this.mb.update(dt, t);
    this.captain.update(dt, t);
    this.applyLimp(dt);
    this.mbCol.x = this.mb.pos.x; this.mbCol.z = this.mb.pos.z;
    this.capCol.x = this.captain.pos.x; this.capCol.z = this.captain.pos.z;
  }

  // ------------------------------------------------------------------ the steps
  argue(dt, t, d) {
    const g = this.game, mb = this.mb;
    // shouting at the merchant, hands going
    mb.gesture = Math.sin(t * 0.7) > -0.4 ? 'talk' : null;
    mb.look = V3(BAZAAR.clothShop.x - 1, 1.6, BAZAAR.clothShop.z);
    if (!this.heardArgue && d < 9 && !this.argueTalk) {
      this.argueTalk = g.dialogue.play('m1.cloth_market', { canHear: () => this.distToPlayer() < 9 }).then(() => {
        this.heardArgue = true;
        g.objectives.complete('find');
        this.startWalk(2.5);
      });
    }
    // after a restart of the tail: he sets off again once Azar is in the lane
    if (this.heardArgue && this.walkAt == null && d < 11) this.startWalk(2);
    if (this.walkAt != null && (this.walkAt -= dt) <= 0) {
      this.walkAt = null;
      mb.gesture = null; mb.look = null;
      this.state = 'walk'; this.leg = 0; this.pause = 0;
      this.nextLeg();
    }
  }

  startWalk(delay) { this.walkAt = delay; }

  walk(dt, t, d) {
    const g = this.game, mb = this.mb;
    // staring at Azar (half the meter): stands still until it passes
    if (this.stare > 0) {
      this.stare -= dt;
      mb.look = g.player.pos.clone().setY(g.player.pos.y + 1.5);
      if (this.stare <= 0) { mb.look = null; this.nextLeg(); }
      return;
    }
    // a look back over his shoulder
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) { mb.look = null; this.nextLeg(); }
      return;
    }
    if (!mb.moving) {
      const w = ROUTE[this.leg - 1];
      if (this.leg >= ROUTE.length) { this.arrive(); return; }
      if (w?.look) {
        const back = ROUTE[this.leg - 2]?.p ?? [ARGUE.x, ARGUE.z];
        mb.look = V3(back[0], 1.6, back[1]);
        mb.faceTo({ x: back[0], z: back[1] });
        this.pause = LOOK_SECONDS;
        return;
      }
      this.nextLeg();
    }
    this.checkLost(dt, d);
    this.mutter(dt, d);
  }

  /** Close behind him, now and then: one of his lists, muttered to himself (in order, each once). */
  mutter(dt, d) {
    const g = this.game;
    if ((this.mutterT -= dt) > 0 || this.mutterI >= 4 || this.alarmed || g.dialogue.isPlaying || d > MUTTER_RANGE) return;
    g.dialogue.play('m1.mutter', { variant: this.mutterI++ });
    this.mutterT = MUTTER_GAP;
  }

  nextLeg() {
    if (this.leg >= ROUTE.length) { this.arrive(); return; }
    const w = ROUTE[this.leg++];
    this.mb.walkTo([w.p], SPEED);
  }

  arrive() {
    const g = this.game;
    this.state = 'meet'; this.meetT = 0;
    this.mb.faceTo({ x: CAPTAIN.x, z: CAPTAIN.z });
    this.mb.look = V3(CAPTAIN.x, 1.65, CAPTAIN.z);
    this.captain.look = V3(MEET.x, 1.6, MEET.z);
    g.objectives.complete('follow');
  }

  meet(dt, t, d) {
    const g = this.game, mb = this.mb, cap = this.captain;
    this.meetT += dt;
    // talking quietly while they wait for Azar (or for the conversation to come round again)
    if (!this.talking) {
      mb.gesture = Math.sin(t * 0.9) > 0.2 ? 'talk' : null;
      cap.gesture = Math.sin(t * 0.9 + 2.4) > 0.4 ? 'talk' : null;
      const listening = this.zone.inRange() && g.player.crouchAmt > 0.5;
      if (this.meetT > 1.5 && (listening || this.meetT > MEET_WAIT)) this.talkAtStall();
    }
  }

  async talkAtStall() {
    const g = this.game, mb = this.mb, cap = this.captain;
    this.talking = true;
    // whoever speaks gestures
    const off = g.dialogue.on('line', ({ id, line }) => {
      if (id !== 'm1.tea_stall') return;
      mb.gesture = line.s === 'mirBakhsh' ? 'talk' : null;
      cap.gesture = line.s === 'captain' ? 'talk' : null;
    });
    const r = await g.dialogue.play('m1.tea_stall', { canHear: () => this.zone.canHear() });
    off();
    mb.gesture = cap.gesture = null;
    if (this.state !== 'meet') return; // reset while they talked
    if (r.heardKey) {
      g.objectives.complete('listen');
      g.board.add('firoz_prison'); g.board.add('moon_chamber');
      g.ui.message('New pins on the journal board', 2.5);
      this.talking = false;
      this.state = 'leave';
      this.dropped = false;
      cap.look = null;
      setTimeout(() => { mb.look = null; this.mb.walkTo(EXIT, SPEED); }, 1200);
    } else {
      // missed it: they talk on, and go over it again a little later
      this.meetT = 0;
      this.talking = false;
      if (!r.stopped) g.ui.message('<span style="font-size:15px">Too far away to hear. Get closer, crouched (within 4 m).</span>', 3.5);
    }
  }

  leave(dt, t) {
    const mb = this.mb;
    // the list slips out of his sash in the east lane
    if (!this.dropped && mb.pos.x > 30.5) {
      this.dropped = true;
      // it starts at his sash and flutters down (updateList)
      this.landAt = { x: mb.pos.x - 0.4, z: mb.pos.z + 0.25 };
      this.list.position.set(mb.pos.x, 1.0, mb.pos.z);
      this.list.visible = true;
      this.fallT = FALL;
      this.game.dialogue.play('m1.list_drop');
    }
    if (!mb.moving && this.dropped) { this.state = 'gone'; mb.visible = false; }
  }

  /** The dropped paper: fluttering down, then lying there with a slow glint. */
  updateList(dt, t) {
    const L = this.list;
    if (!L.visible) { this.glint.visible = false; return; }
    if (this.fallT > 0) {
      this.fallT = Math.max(0, this.fallT - dt);
      const k = 1 - this.fallT / FALL; // 0 → 1
      const sway = Math.sin(k * 9) * 0.22 * (1 - k);
      L.position.set(this.landAt.x + 0.4 * (1 - k) + sway, 0.008 + 0.992 * (1 - k) * (1 - k * 0.3), this.landAt.z - 0.25 * (1 - k));
      L.rotation.set(Math.sin(k * 11) * 0.6 * (1 - k), 0.7 + k * 2.2, Math.cos(k * 8) * 0.5 * (1 - k));
      if (this.fallT === 0) {
        L.position.set(this.landAt.x, 0.008, this.landAt.z); L.rotation.set(0, 0.7, 0);
        if (this.game.audio.ready) this.game.audio.burst({ dur: 0.06, type: 'highpass', freq: 3000, gain: 0.05, pos: L.position });
      }
    }
    const on = this.fallT === 0;
    this.glint.visible = on;
    if (on) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
      this.glint.position.set(L.position.x, 0.12, L.position.z);
      this.glint.scale.setScalar(0.35 + pulse * 0.25);
      this.glint.material.opacity = 0.35 + pulse * 0.5;
    }
  }

  async pickUpList() {
    const g = this.game;
    if (this.reading) return;
    this.reading = true;
    this.list.visible = false; this.glint.visible = false;
    g.dialogue.stop();
    await g.readNote('m1.list');
    this.reading = false;
    if (!this.live) return;
    g.board.add('item_list'); g.board.add('servants');
    g.objectives.complete('list');
    await g.dialogue.play('m1.list');
    g.ui.message('Journal board: <b>Servants hired — Day 2 afternoon</b><br><span style="font-size:16px;color:#cdb">Press <b>J</b> to look</span>', 3.5);
  }

  // ------------------------------------------------------------------ being seen, losing him
  distToPlayer() { const P = this.game.player.pos; return Math.hypot(P.x - this.mb.pos.x, P.z - this.mb.pos.z); }

  /** Can Mir Bakhsh see Azar now? Where his head points, within SIGHT, nothing in between. */
  sees(d) {
    if (d > SIGHT) return false;
    const P = this.game.player, b = this.mb.body;
    if (P.pos.y - this.mb.pos.y > 2) return false; // up on a roof: people don't look up
    const head = b.yaw + b.headYaw;
    const toP = Math.atan2(P.pos.x - this.mb.pos.x, P.pos.z - this.mb.pos.z);
    if (Math.abs(angleDiff(head, toP)) > CONE && d > 1.5) return false;
    const eyeY = 1.6, aim = P.pos.y + (P.crouchAmt > 0.5 ? 0.8 : 1.4);
    return !this.city.col.segmentBlocked(this.mb.pos.x, eyeY, this.mb.pos.z, P.pos.x, aim, P.pos.z, this.mbCol);
  }

  updateSuspicion(dt, t, d) {
    const g = this.game, P = g.player;
    if (this.sees(d)) {
      // close behind him is what gives Azar away; crouching in the open helps a little, running hurts
      let rate = d < 3 ? 0.55 : d < 7 ? 0.3 : d < 11 ? 0.14 : 0.06;
      if (P.crouchAmt > 0.5) rate *= 0.6;
      if (Math.hypot(P.vel?.x ?? 0, P.vel?.z ?? 0) > 3.6) rate *= 1.6;
      if (this.state === 'meet' && !this.talking) rate *= 0.7; // busy with the captain
      this.sus = Math.min(1, this.sus + rate * dt);
    } else this.sus = Math.max(0, this.sus - dt * 0.07);

    if (this.sus >= WARN && !this.warned && this.state === 'walk') {
      // half full: he stops dead and looks round at Azar
      this.warned = true;
      this.mb.stop();
      this.mb.faceTo(P.pos);
      this.stare = 3.0; this.pause = 0;
      this.leg = Math.max(0, this.leg - 1); // he finishes the leg he was on afterwards
      if (g.audio.ready) g.audio.suspicious();
    }
    if (this.sus < WARN * 0.6) this.warned = false;
    if (this.sus >= 1) this.spotted();
  }

  checkLost(dt, d) {
    this.lostT = d > LOSE_DIST && !this.alarmed ? this.lostT + dt : 0; // running from the guards isn't losing him
    if (this.lostT > LOSE_SECONDS) this.restartTail('You lost him.');
  }

  /** The meter is full: he points at Azar and shouts for the bazaar guards, who come running. */
  spotted() {
    const g = this.game, mb = this.mb;
    this.alarmed = true;
    this.sus = 1;
    if (this.state === 'walk') { mb.stop(); this.leg = Math.max(0, this.leg - 1); this.stare = 3.5; this.pause = 0; }
    mb.faceTo(g.player.pos);
    mb.gesture = 'point'; mb.pointAt = g.player.pos.clone().setY(1.2);
    setTimeout(() => { if (mb.gesture === 'point') mb.gesture = null; }, 3000);
    g.dialogue.play('m1.shout');
    this.city.guards.alarm(g.player.pos, mb.pos, SHOUT_RANGE);
  }

  /** While the guards hunt Azar the meter stays full; once they give up, the tail goes on. */
  afterAlarm() {
    const g = this.game;
    if (this.city.guards.chasing || g.capturing) return;
    this.alarmed = false;
    this.sus = 0.35; this.warned = false; // still wary: it fills again sooner
    g.ui.message('They gave up looking for you.', 2.5);
  }

  restartTail(why) {
    const g = this.game;
    if (this.busy) return;
    this.busy = true;
    g.dialogue.stop();
    g.ui.message(`<span style="font-size:20px">${why}</span>`, 2.5);
    g.fadeThen(() => {
      const heard = this.heardArgue;
      this.reset();
      this.heardArgue = heard; // he doesn't need to shout at the merchant again before setting off
      this.walkAt = null;
      g.player.reset(V3(0.4, 0, -91), 0);
      g.player.updateCamera(0, g.clock.t);
    }, { delay: 1.2 });
  }

  // ------------------------------------------------------------------ the limp, the meter
  /** A limp: one step short and slow, the body dipping and leaning onto the good leg. */
  applyLimp(dt) {
    const b = this.mb.body;
    const walking = b.speed > 0.15;
    const bad = Math.sin(b.phase) > 0; // the bad leg carries the weight on every other step
    this.mb.walkSpeed = this.mb.moving ? SPEED * (bad ? 0.7 : 1.25) : this.mb.walkSpeed;
    this.limp = damp(this.limp, walking ? (bad ? 1 : -0.4) : 0, 9, dt);
    b.root.rotation.z = this.limp * 0.06;
    b.root.position.y = this.mb.pos.y - Math.max(0, this.limp) * 0.035;
  }

  showHud(on) {
    this.hud.classList.toggle('on', on);
    if (!on) return;
    this.hudBar.style.width = `${Math.round(this.sus * 100)}%`;
    this.hudBar.style.background = this.sus >= WARN ? '#e8352a' : '#f2c230';
    const seen = this.sus > 0.02;
    this.hudSt.textContent = this.alarmed ? 'He called the guards! Run, hide.' : this.stare > 0 ? 'He stopped. He is looking round.' : this.pause > 0 ? 'Looking back…' : seen ? 'He has noticed you' : 'Unaware';
  }
}
