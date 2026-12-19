// The guard's brain: patrol with A* on a nav grid, sight (vision cone + line of sight + light level) and
// hearing, calm / suspicious / alert, fight decisions and the takedown timeline. The model and every pose are
// the body's (body/guard-body.js): the brain only tells it how he moves and what he is doing.
import * as THREE from 'three';
import { GuardBody } from '../body/guard-body.js';
import { clamp, lerp, smoothstep, damp, angleDiff, mulberry32 } from '../utils.js';

const DEG = Math.PI / 180;
export const GUARD_ROUTE = [
  { x: -10.5, z: -8.2, pause: 3.5, look: [-1.2, 0.9] },
  { x: -2.0, z: -8.6 },
  { x: 7.6, z: -8.0, pause: 2.5, look: [0.8, -0.6] },
  { x: 11.0, z: -1.2 },
  { x: 8.4, z: 5.2, pause: 3.0, look: [1.0, -1.0] },
  { x: 1.0, z: 9.3 },
  { x: -5.6, z: 4.4 },
  { x: -11.4, z: 1.8, pause: 3.5, look: [-1.4, 1.0] },
];

const VIEW_RANGE = 19, FOV_CORE = 38 * DEG, FOV_MAX = 78 * DEG;
// fighting (PLAN.md 1a; combat.js drives the player's side): direct and physical, Minecraft-like. He
// closes in and attacks with the spear: mostly a quick jab, sometimes a slow heavy sweep (a big, clear
// wind-up: step back out of reach or block it). Every blow flashes him red, knocks him back and up off his
// feet, and makes him flinch; for a moment after (hurtFor) further blows do nothing. Hurt, he sometimes
// steps back out of reach; low on strength he staggers longer. Out of strength: unconscious. Only guards
// with `fights` set do it: the rest still grab Azar on contact. m, s.
export const FIGHT = {
  engage: 2.6,        // an alert guard this close (and seeing him) stops chasing and fights
  hold: 4.0,          // once fighting he keeps at it while Azar is within this
  spacing: 1.35,      // he steps in until this close
  reach: 2.0,         // his jab hits within this, in front of him
  windup: 0.35,       // the spear drawn back: a short tell
  thrust: 0.15,
  recover: 0.35,
  gap: [0.6, 1.2],    // between attacks (random in this range)
  flinch: 0.3,        // a blow interrupts him for this long (longer when he's low: a stagger)
  hp: 10,             // his strength: a full blow takes 2 (five of them), a weak one much less
  hurtFor: 0.45,      // after a blow lands, he can't be hurt again for this long (spamming does nothing)
  // the heavy sweep: spear swung round level at waist height, a wide arc
  sweepChance: 0.3,
  sweepWindup: 0.7,   // spear pulled right back over his shoulder: a long, clear tell
  sweepSwing: 0.22,
  sweepRecover: 0.6,  // off balance after it: an opening
  sweepReach: 2.3,
  sweepArc: 1.25,     // radians either side of where he faces
  backstep: 0.5,      // hurt, he may step back this long
  backstepSpeed: 2.4,
};

// opts: see GuardBody (outfit, colors, light, face), and below.
export class Guard {
  constructor(scene, T, col, nav, audio, S, opts = {}) {
    this.scene = scene; this.col = col; this.nav = nav; this.audio = audio;
    // city guards (scenes/bazaar-guards.js): their own patrol route, a chase speed, and perception that
    // can be switched off (calm townsfolk-like guards until someone raises the alarm)
    this.route = opts.route ?? GUARD_ROUTE;
    this.chaseSpeed = opts.chaseSpeed ?? 3.4;
    this.perceptive = opts.perceptive ?? true;
    this.darkSight = opts.darkSight ?? 0.2; // how well he sees someone in the dark (a share of full light): a silhouette
    this.rnd = mulberry32(5);
    this.body = new GuardBody(scene, T, S, { ...opts, indicator: true, cone: { range: VIEW_RANGE, fov: FOV_MAX } });
    this.reset();
  }

  // ------------------------------------------------------------------ state
  reset() {
    const B = this.body;
    B.reset();
    const RT = this.route, a = RT === GUARD_ROUTE ? 2 : 0, b = (a + 1) % RT.length;
    this.pos.set(RT[a].x, RT[a].y ?? 0, RT[a].z); // y: a roof guard's roof (bazaar-guards.js)
    this.yaw = Math.atan2(RT[b].x - this.pos.x, RT[b].z - this.pos.z);
    this.wp = b;
    this.path = this.nav.findPath(this.pos.x, this.pos.z, RT[b].x, RT[b].z);
    this.pauseT = 0;
    this.state = 'calm';
    this.sub = 'patrol';
    this.awareness = 0;
    this.lookTarget = null;
    this.stimulus = null;
    this.lastSeen = null;
    this.lastSeenT = -99;
    this.lastStimT = -99;
    this.stateT = 0;
    this.sight = 0;
    this.repathT = 0;
    this.takedownT = 0;
    this.thudded = false;
    this.downPose = 0;
    B.root.rotation.set(0, this.yaw, 0);
    this.caught = false;
    this.stepSide = 0;
    this.fight = { on: false, ph: 'ready', t: 0, gap: 0.8, kind: 'jab', back: false }; // decisions; the pose is the body's
    this.hp = FIGHT.hp;
    this.knock = new THREE.Vector3();
    this.koT = null;
    this.riseT = null;          // getting up after lying out cold (getUp)
    this.errand = null;         // a job that overrides the hunt (bazaar-guards.js: run for the alarm drum)
    this.hurtLeft = 0;          // s of the moment after a blow when he can't be hurt again
  }

  // ------------------------------------------------------------------ fighting (combat.js)
  /**
   * Azar's blow lands (combat.js checked reach and aim): `dmg` off his strength, knocked back along
   * (dx, dz) at `force` m/s. Returns 'hit' or 'ko' (out cold: he collapses where he stands).
   */
  takeHit(dmg, dx, dz, force, { lift = 0, heavy = false } = {}) {
    const F = this.fight;
    if (this.hurtLeft > 0) return 'immune'; // still reeling from the last one
    this.hp -= dmg;
    this.hurtLeft = FIGHT.hurtFor;
    const l = Math.hypot(dx, dz) || 1;
    this.knock.set(dx / l * force, 0, dz / l * force);
    this.body.play('hit', { reel: Math.min(1, 0.35 + dmg / 3), lift });
    if (this.hp <= 0) { this.knockOut(); return 'ko'; }
    // a jab already on its way still comes (they trade blows); a full blow breaks a heavy sweep's wind-up
    // (punish the tell); otherwise the blow throws him off his stride
    const coming = F.ph === 'thrust' || (F.ph === 'windup' && !(F.kind === 'sweep' && heavy));
    if (!coming) {
      F.ph = 'flinch'; F.t = 0;
      // hurt, he sometimes gives ground afterwards; when he's low, nearly always
      F.back = this.rnd() < (this.hp <= FIGHT.hp * 0.4 ? 0.7 : 0.3);
    }
    return 'hit';
  }

  /** Out cold: he goes limp and falls, the takedown's collapse without the hold (updateTakedown). */
  knockOut() {
    this.errand = null;
    this.state = 'takedown';
    this.koT = 0;
    this.takedownT = 0.46;
    this.thudded = false;
    this.speed = 0; this.awareness = 0; this.indKey = '';
    Object.assign(this.fight, { on: false, ph: 'ready', t: 0 });
    this.body.play('steady');
  }

  /**
   * Coming round after lying out cold (bazaar-unrest.js): the collapse played backwards, slowly (he gets
   * to his knees, then up, a hand at his throat), then he picks up his spear and `done` is called.
   */
  getUp(done) {
    if (this.state !== 'down') return;
    this.state = 'takedown';
    this.koT = null;
    this.riseT = 0;
    this.onRise = done;
  }

  /** How long the current attack's phase lasts (jab or sweep). */
  phaseDur(ph) {
    const sw = this.fight.kind === 'sweep';
    if (ph === 'windup') return sw ? FIGHT.sweepWindup : FIGHT.windup;
    if (ph === 'thrust') return sw ? FIGHT.sweepSwing : FIGHT.thrust;
    return sw ? FIGHT.sweepRecover : FIGHT.recover;
  }

  /**
   * One step of the fight (alert, Azar close). Returns { moveTarget, speed }.
   * cb.onThrust(guard) is called as the spear goes in; combat.js decides hit, block or miss.
   */
  fightStep(dt, t, player, dP, cb) {
    const F = this.fight;
    F.t += dt;
    this.lookTarget = player.pos;
    let moveTarget = null, speed = 0;
    if (F.ph === 'ready') {
      if (dP > FIGHT.spacing + 0.2) { moveTarget = player.pos; speed = Math.min(this.chaseSpeed, dP > 2.2 ? 3 : 1.6); }
      const facing = Math.abs(angleDiff(this.yaw, Math.atan2(player.pos.x - this.pos.x, player.pos.z - this.pos.z))) < 0.45;
      if (F.t > F.gap && dP < FIGHT.reach && facing) {
        F.kind = this.rnd() < FIGHT.sweepChance ? 'sweep' : 'jab';
        F.ph = 'windup'; F.t = 0; cb.onWindup?.(this);
      }
    } else if (F.ph === 'windup') {
      if (F.t > this.phaseDur('windup')) { F.ph = 'thrust'; F.t = 0; cb.onThrust?.(this); }
    } else if (F.ph === 'thrust') {
      if (F.t > this.phaseDur('thrust')) { F.ph = 'recover'; F.t = 0; }
    } else if (F.ph === 'recover' || F.ph === 'flinch') {
      const stagger = this.hp <= FIGHT.hp * 0.4 ? 1.8 : 1; // low on strength: he reels longer
      if (F.t > (F.ph === 'recover' ? this.phaseDur('recover') : FIGHT.flinch * stagger)) {
        if (F.ph === 'flinch' && F.back) { F.ph = 'back'; F.t = 0; F.back = false; }
        else {
          F.gap = F.ph === 'flinch' ? 0 : lerp(...FIGHT.gap, this.rnd()); // after a blow he hits straight back
          F.ph = 'ready'; F.t = 0;
        }
      }
    } else if (F.ph === 'back') {
      // a few quick steps back, still facing him, then in again
      const ax = this.pos.x - player.pos.x, az = this.pos.z - player.pos.z, l = Math.hypot(ax, az) || 1;
      const k = 1 - smoothstep(0, FIGHT.backstep, F.t);
      this.pos.x += ax / l * FIGHT.backstepSpeed * k * dt;
      this.pos.z += az / l * FIGHT.backstepSpeed * k * dt;
      if (F.t > FIGHT.backstep) { F.ph = 'ready'; F.t = 0; F.gap = lerp(0.3, 0.7, this.rnd()); }
    }
    return { moveTarget, speed };
  }

  // Called by the player for every noise (footstep, landing, splash...)
  hear(pos, radius, kind, t) {
    if (this.state === 'down' || this.state === 'takedown') return;
    const d = Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z);
    if (d > radius) return;
    const k = 1 - d / radius;
    // a thrown pebble's clatter is short but sharp: enough to make him go and look (combat.js)
    const gain = (kind === 'pebble' ? 0.75 : kind === 'land' || kind === 'splash' ? 0.42 : 0.24) * k * (this.state === 'calm' ? 1 : 0.8);
    const cap = this.state === 'alert' ? 1.0 : 0.92; // noise alone never makes him fully alert
    this.awareness = Math.min(cap, this.awareness + gain);
    this.stimulus = pos.clone();
    this.stimKind = 'noise';
    this.lastStimT = t;
  }

  canTakedown(player) {
    if (this.state === 'down' || this.state === 'takedown') return false;
    if (!player.grounded || player.climb.active) return false;
    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (this.state === 'alert') return false;
    if (d > 1.6 || Math.abs(player.pos.y - this.pos.y) > 0.6) return false;
    const f = this.forward();
    const cosA = (dx * f.x + dz * f.z) / Math.max(d, 1e-4);
    return cosA < Math.cos(115 * DEG);
  }

  beginTakedown() {
    this.errand = null;
    this.state = 'takedown';
    this.takedownT = 0;
    this.thudded = false;
    this.speed = 0;
    this.awareness = 0;
    this.indKey = '';
    Object.assign(this.fight, { on: false, ph: 'ready', t: 0 });
    this.body.play('steady', { reel: true });
    this.koT = null;
  }

  // ------------------------------------------------------------------ perception
  perceive(dt, t, player) {
    const eye = this.eyePos();
    const pe = player.eyePos();
    const dx = pe.x - eye.x, dz = pe.z - eye.z;
    const d = Math.hypot(dx, dz);
    const lookYaw = this.yaw + this.headYaw;
    const fx = Math.sin(lookYaw), fz = Math.cos(lookYaw);
    const ang = Math.acos(clamp((dx * fx + dz * fz) / Math.max(d, 1e-4), -1, 1));
    let sight = 0;
    if (d < VIEW_RANGE && (ang < FOV_MAX || d < 1.3)) {
      // line of sight to head and chest
      const pts = [pe, new THREE.Vector3(pe.x, pe.y - (player.crouchAmt > 0.5 ? 0.3 : 0.55), pe.z)];
      let vis = 0;
      for (const q of pts) if (!this.col.segmentBlocked(eye.x, eye.y, eye.z, q.x, q.y, q.z)) vis += 0.5;
      if (vis > 0) {
        const fA = ang < FOV_CORE ? 1 : smoothstep(FOV_MAX, FOV_CORE, ang) * 0.75;
        const fD = 1 - smoothstep(2.5, VIEW_RANGE, d);
        const L = player.lightLevel;
        const fL = this.darkSight + (1 - this.darkSight) * smoothstep(0.08, 0.75, L);
        const stance = player.crouchAmt > 0.5 ? 0.5 : 1.0;
        const hs = player.hSpeed;
        const move = hs > 3.5 ? 1.35 : hs > 0.4 ? 1.05 : 0.75;
        sight = fA * fD * fL * stance * move * vis;
        if (d < 1.4) sight = Math.max(sight, 0.7 * vis * (ang < FOV_MAX ? 1 : 0.4));
      }
    }
    this.sight = sight;
    if (sight > 0.04) {
      const gain = sight * (this.state === 'alert' ? 3.0 : this.state === 'suspicious' ? 2.0 : 1.5);
      this.awareness = Math.min(1, this.awareness + gain * dt);
      // refreshed in place while he keeps seeing Azar (no new vector every frame), unless he is looking at
      // the old one: then it stays where it was, as before, and a new one is made
      if (!this._stimV || this.lookTarget === this._stimV) this._stimV = new THREE.Vector3();
      this.stimulus = this._stimV.copy(player.pos);
      this.stimKind = 'sight';
      this.lastStimT = t;
      if (sight > 0.12 || this.state === 'alert') {
        if (!this._seenV || this.lookTarget === this._seenV) this._seenV = new THREE.Vector3();
        this.lastSeen = this._seenV.copy(player.pos); this.lastSeenT = t;
      }
    } else if (t - this.lastStimT > 2.5) {
      const decay = this.state === 'alert' ? 0.0 : this.state === 'suspicious' ? 0.045 : 0.09;
      this.awareness = Math.max(0, this.awareness - decay * dt);
    }
    return sight;
  }

  // ------------------------------------------------------------------ update
  update(dt, t, player, cb) {
    this.stateT += dt;
    if (this.state === 'takedown' || this.state === 'down') {
      this.updateTakedown(dt, t, player);
      this.drive(dt, t);
      return;
    }
    if (this.perceptive) this.perceive(dt, t, player);
    else {
      this.sight = 0; // not watching for Azar: a noise he went to look at (a pebble) still wears off
      if (t - this.lastStimT > 2.5) this.awareness = Math.max(0, this.awareness - 0.045 * dt);
    }
    const prev = this.state;
    // ---- transitions
    if (this.state === 'calm' && this.awareness >= 0.32) { this.setState('suspicious'); cb.onSuspicious?.(); }
    if (this.state === 'suspicious') {
      if (this.awareness >= 0.999 && t - this.lastSeenT < 0.3) { this.setState('alert'); cb.onAlert?.(); }
      else if (this.awareness < 0.12 && this.sub !== 'notice') { this.setState('calm'); this.returnToPatrol(); }
    }
    if (this.errand && this.state !== 'alert') this.setState('alert'); // on an errand (the alarm drum): nothing distracts him
    if (this.state === 'alert' && t - this.lastSeenT > 7 && !this.errand) {
      this.setState('suspicious');
      this.awareness = 0.75;
      this.sub = 'investigate';
      this.stimulus = this.lastSeen ? this.lastSeen.clone() : this.stimulus;
      this.path = this.nav.findPath(this.pos.x, this.pos.z, this.stimulus.x, this.stimulus.z);
    }
    if (prev !== this.state && this.state === 'suspicious' && prev === 'calm') {
      this.sub = 'notice';
      this.noticeT = 0;
    }

    // ---- behaviour
    let desiredSpeed = 0, moveTarget = null;
    this.lookTarget = null;
    if (this.state === 'calm') {
      const wp = this.route[this.wp];
      if (this.pauseT > 0) {
        this.pauseT -= dt;
        const lk = wp.look || [0, 0];
        const k = 1 - this.pauseT / (wp.pause || 1);
        this.idleHead = lerp(lk[0], lk[1], smoothstep(0.15, 0.85, k)) * Math.sin(Math.PI * Math.min(1, k * 1.1));
        if (this.pauseT <= 0) this.nextWaypoint();
      } else {
        this.idleHead = Math.sin(t * 0.4) * 0.25;
        moveTarget = this.followPath();
        desiredSpeed = 1.25;
        if (!moveTarget) {
          if (wp.pause) this.pauseT = wp.pause; else this.nextWaypoint();
        }
      }
    } else if (this.state === 'suspicious') {
      this.idleHead = 0;
      // a fresh stimulus far from where he is heading: go there instead
      if (this.sub !== 'notice' && this.stimulus && t - this.lastStimT < 0.02) {
        const end = this.path.length ? this.path[this.path.length - 1] : this.pos;
        if (Math.hypot(end.x - this.stimulus.x, end.z - this.stimulus.z) > 1.5) {
          this.sub = 'investigate';
          this.path = this.nav.findPath(this.pos.x, this.pos.z, this.stimulus.x, this.stimulus.z);
        }
      }
      if (this.sub === 'notice') {
        this.noticeT += dt;
        this.lookTarget = this.stimulus;
        if (this.noticeT > 1.4) {
          this.sub = 'investigate';
          this.path = this.nav.findPath(this.pos.x, this.pos.z, this.stimulus.x, this.stimulus.z);
        }
      } else if (this.sub === 'investigate') {
        moveTarget = this.followPath();
        desiredSpeed = 1.0;
        this.lookTarget = this.stimulus;
        const near = this.stimulus && Math.hypot(this.stimulus.x - this.pos.x, this.stimulus.z - this.pos.z) < 1.2;
        if (!moveTarget || near) { this.sub = 'search'; this.searchT = 0; this.path = []; }
      } else if (this.sub === 'search') {
        this.searchT += dt;
        this.idleHead = Math.sin(this.searchT * 1.3) * 1.1;
        if (this.searchT > 5) { this.awareness = Math.min(this.awareness, 0.25); }
      }
    } else if (this.state === 'alert' && this.errand) {
      // an errand (bazaar-guards.js: running for the alarm drum): straight there at a run, ignoring Azar
      // unless he blocks the way; once there he stands and does the job (errand.arrived)
      const E = this.errand, F = this.fight;
      F.on = false; if (F.ph !== 'ready') { F.ph = 'ready'; F.t = 0; }
      const dE = Math.hypot(E.to.x - this.pos.x, E.to.z - this.pos.z);
      E.arrived = dE < 0.6;
      this.repathT -= dt;
      if (!E.arrived) {
        if (this.repathT <= 0 || !this.path) { this.path = this.nav.findPath(this.pos.x, this.pos.z, E.to.x, E.to.z); this.repathT = 1.0; }
        moveTarget = this.followPath() ?? E.to;
        desiredSpeed = E.speed ?? this.chaseSpeed;
        this.lookTarget = null;
      } else this.lookTarget = E.face ?? null;
    } else if (this.state === 'alert') {
      this.lookTarget = this.lastSeen || player.pos;
      this.repathT -= dt;
      const tgt = (t - this.lastSeenT < 0.5) ? player.pos : this.lastSeen;
      if (this.repathT <= 0 && tgt) { this.path = this.nav.findPath(this.pos.x, this.pos.z, tgt.x, tgt.z); this.repathT = 0.4; }
      moveTarget = this.followPath();
      const dP = Math.hypot(player.pos.x - this.pos.x, player.pos.z - this.pos.z);
      desiredSpeed = dP < 1.8 ? 0.6 : this.chaseSpeed;
      const F = this.fight, level = Math.abs(player.pos.y - this.pos.y) < 1.2;
      // a fighting guard squares up to Azar instead of grabbing him
      F.on = this.fights && (F.ph === 'flinch' || F.ph === 'back'
        || (level && dP < (F.on ? FIGHT.hold : FIGHT.engage) && t - this.lastSeenT < (F.on ? 1.5 : 0.3)));
      if (F.on) {
        const f = this.fightStep(dt, t, player, dP, cb);
        moveTarget = f.moveTarget; desiredSpeed = f.speed;
        this.lastSeen = player.pos.clone(); this.lastSeenT = t; // he has Azar right in front of him
      } else {
        if (F.ph !== 'ready') { F.ph = 'ready'; F.t = 0; }
        if (!this.fights && dP < 1.5 && t - this.lastSeenT < 0.2 && level && !this.caught) {
          this.caught = true;
          cb.onCaught?.();
        }
      }
      if (!moveTarget && !F.on && tgt && t - this.lastSeenT > 1.5) { this.idleHead = Math.sin(t * 1.4) * 1.0; }
    }

    // ---- locomotion
    let wantYaw = this.yaw;
    if (moveTarget) wantYaw = Math.atan2(moveTarget.x - this.pos.x, moveTarget.z - this.pos.z);
    else if (this.lookTarget && (this.state !== 'calm')) wantYaw = Math.atan2(this.lookTarget.x - this.pos.x, this.lookTarget.z - this.pos.z);
    const dy = angleDiff(this.yaw, wantYaw);
    const maxTurn = (this.state === 'alert' ? 5.5 : 2.4) * dt;
    const turn = clamp(dy, -maxTurn, maxTurn);
    this.yaw += turn;
    this.turnRate = damp(this.turnRate, turn / Math.max(dt, 1e-4), 8, dt);
    const align = Math.cos(clamp(Math.abs(dy), 0, Math.PI / 2));
    const target = moveTarget ? desiredSpeed * smoothstep(0.2, 0.9, align) : 0;
    this.speed = damp(this.speed, target, this.state === 'alert' ? 6 : 4, dt);
    const f = this.forward();
    this.pos.x += f.x * this.speed * dt;
    this.pos.z += f.z * this.speed * dt;
    if (this.knock.lengthSq() > 1e-4) { // knocked back by a blow (combat.js), sliding to a stop
      this.pos.addScaledVector(this.knock, dt);
      this.knock.multiplyScalar(Math.exp(-9 * dt));
    }
    this.col.resolve(this.pos, 0.3, this.pos.y + 0.45, this.pos.y + 1.8);
    const gy = this.col.ground(this.pos.x, this.pos.z, 0.15, this.pos.y + 0.46).y;
    this.pos.y = damp(this.pos.y, gy, 12, dt);
    const stride = this.state === 'alert' && this.speed > 1.5 ? 1.15 : 0.68;
    if (this.body.setLocomotion(this.speed, this.turnRate, dt, stride)) {
      this.audio?.guardStep(this.pos, this.speed > 2 ? 1.0 : 0.55);
    }
    // ---- head look
    this.body.lookAt(this.lookTarget, { idle: this.idleHead || 0, rate: this.state === 'alert' ? 10 : 4, dt });
    this.alertPose = damp(this.alertPose, this.state === 'alert' && !this.errand?.arrived ? 1 : 0, 5, dt); // at the drum: spear down
    this.drive(dt, t);
  }

  setState(s) {
    if (s === this.state) return;
    this.state = s; this.stateT = 0;
  }

  nextWaypoint() {
    this.wp = (this.wp + 1) % this.route.length;
    const to = this.route[this.wp];
    this.path = this.nav.findPath(this.pos.x, this.pos.z, to.x, to.z);
    this.pauseT = 0;
  }

  returnToPatrol() {
    // go to the nearest route point
    let best = 0, bd = 1e9;
    this.route.forEach((w, i) => { const d = Math.hypot(w.x - this.pos.x, w.z - this.pos.z); if (d < bd) { bd = d; best = i; } });
    this.wp = best;
    this.path = this.nav.findPath(this.pos.x, this.pos.z, this.route[best].x, this.route[best].z);
    this.sub = 'patrol';
    this.pauseT = 0;
  }

  followPath() {
    while (this.path.length) {
      const p = this.path[0];
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (d < (this.path.length > 1 ? 0.45 : 0.25)) { this.path.shift(); continue; }
      return p;
    }
    return null;
  }

  /** Tell the body what he is doing, pose it for this frame and put the sign over his head. */
  drive(dt, t) {
    const B = this.body, F = this.fight;
    if (this.state !== 'alert') F.on = false;
    this.hurtLeft = Math.max(0, this.hurtLeft - dt);
    const down = this.state === 'takedown' || this.state === 'down';
    B.setStance(down ? 'down' : F.on ? 'fight' : this.state === 'alert' ? 'alert' : 'calm');
    if (this.errand?.arrived) B.play('drum'); // at the alarm drum (bazaar-alarm.js)
    else if (F.ph === 'ready' || F.ph === 'flinch' || F.ph === 'back') B.play(F.ph);
    else B.play(`${F.kind}.${F.ph}`, { t: F.t, dur: this.phaseDur(F.ph) });
    B.animate(dt, t);
    B.updateIndicator(this.state, this.awareness);
  }

  // ------------------------------------------------------------------ takedown sequence (victim side)
  // The player drives the timeline (player.takedown.t, 0..1) and holds him: while it runs his position and
  // facing come from the player, so the choke hold lines up with the first-person arms.
  updateTakedown(dt, t, player) {
    const tk = player.takedown;
    if (this.state === 'takedown' && this.riseT != null) {
      // getting up (getUp): from lying (1) back to standing with a hand at his throat (0.46), over RISE s
      const RISE = 3.2;
      this.riseT += dt;
      const k = Math.min(1, this.riseT / RISE);
      this.takedownT = 1 - 0.54 * (k * k * (3 - 2 * k));
      if (k >= 1) {
        const p = this.pos.clone(), yaw = this.yaw, done = this.onRise;
        this.reset(); // stands, spear back in his hand, calm (`done` decides what he does next)
        this.pos.copy(p); this.yaw = yaw; this.body.root.rotation.set(0, yaw, 0);
        this.path = null;
        this.riseT = null; this.onRise = null;
        done?.();
      }
    } else if (this.state === 'takedown' && this.koT != null) {
      // knocked out in a fight: slides back with the last blow, goes limp and falls (no one holding him)
      this.koT += dt;
      this.takedownT = Math.min(1, 0.46 + this.koT * 0.42);
      this.pos.addScaledVector(this.knock, dt); this.knock.multiplyScalar(Math.exp(-9 * dt));
      this.col.resolve(this.pos, 0.3, this.pos.y + 0.45, this.pos.y + 1.8);
      if (!this.body.spearDropped) this.body.dropSpear();
      if (this.takedownT > 0.84 && !this.thudded) { this.thudded = true; this.audio?.land('stone', 0.6); }
      if (this.takedownT >= 1) { this.state = 'down'; this.koT = null; }
    } else if (this.state === 'takedown') {
      this.takedownT = tk.active && tk.guard === this ? tk.t : 1;
      if (tk.active && tk.guard === this && tk.guardPos) { this.pos.copy(tk.guardPos); this.yaw = tk.guardYaw; }
      if (this.takedownT > 0.11 && !this.body.spearDropped) this.body.dropSpear();
      if (this.takedownT > 0.84 && !this.thudded) { this.thudded = true; this.audio?.land('stone', 0.45); }
      if (!tk.active || tk.guard !== this || this.takedownT >= 1) { this.state = 'down'; this.takedownT = 1; }
    }
    const landed = this.body.updateSpearFall(dt);
    if (landed) this.audio?.spearDrop(landed);
  }
}

// The body's state and parts, as the brain and the scenes read them (g.pos, g.headYaw, g.root, ...).
for (const k of ['pos', 'yaw', 'speed', 'turnRate', 'headYaw', 'headPitch', 'alertPose', 'takedownT', 'hopY', 'indKey',
  'root', 'hips', 'neck', 'head', 'headTop', 'arms', 'spear', 'rightHand', 'indicator', 'cone']) {
  Object.defineProperty(Guard.prototype, k, { get() { return this.body[k]; }, set(v) { this.body[k] = v; } });
}
for (const k of ['eyePos', 'forward']) Guard.prototype[k] = function () { return this.body[k](); };
