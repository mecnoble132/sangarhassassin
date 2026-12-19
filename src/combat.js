// Fighting and thrown pebbles (PLAN.md 1a, 1b). Azar's side of a fight; the guards' side is in ai/guard-brain.js
// (fightStep: close in, jab, flinch, knockout).
//
// Direct and physical, Minecraft-like (rebuilt 8 Dec at the user's call): aim at a guard and click, and the
// blow lands at once. The arm needs a moment to recover after each swing (the small bar under the
// crosshair, CHARGE): a blow with the bar full does full harm, knocks him back and up off his feet, flashes
// him red and freezes the action for a heartbeat; clicking fast gives feeble blows. Just after a blow he
// can't be hurt again for a moment (ai/guard-brain.js FIGHT.hurtFor), so spamming does nothing. A full blow while
// falling from a jump is a critical (half as much again, gold sparks), one at a run knocks him further, one
// on a man who never saw it coming counts double. Five full blows and he's out cold.
// He fights back: a quick spear jab, or a slow heavy sweep with a big wind-up (step back out of reach or
// block it; blocking it knocks the guard down off your blade for a moment). Azar's strength is five hearts;
// after a hit he can't be hurt again for HURT_FOR. Strength comes back once he has a moment's peace.
//
//   left mouse   strike when a guard is close (or no throwing tool is in hand), else throw the tool in hand:
//                a pebble flies, clatters where it lands and guards within earshot go to look
//   right mouse  block (hold)
//
// A fight is loud: guards within FIGHT_HEAR join in, and two spears at once are hard to stand against.
// Beaten = captured (the guard's onCaught, i.e. game.capture: the step-well prison; the test courtyard
// resets). Never death. Guards knocked out lie there like a taken-down guard (found, back the next day).
//
// Only scenes in COMBAT_SCENES have guards that fight (the city's bazaar guards, the test courtyard);
// elsewhere guards still grab on contact. Pebbles work everywhere a scene's guards can hear (scene.guard.hear).
import * as THREE from 'three';
import { Guard, FIGHT } from './ai/guard-brain.js';
import { angleDiff, clamp } from './utils.js';

const COMBAT_SCENES = new Set(['city', 'courtyard']);
const HP = 10;                // Azar's strength: five hearts of two
const JAB = 2;                // what one jab that lands takes (one heart: five to beat him)
const SWEEP = 4;              // what a heavy sweep that lands takes (two hearts)
const HURT_FOR = 0.5;         // s after a hit when nothing else hurts him
const HEAL_AFTER = 5;         // s without being hit, then one back every HEAL_EVERY s
const HEAL_EVERY = 2.5;
const STRIKE_REACH = 2.6;     // m
const STRIKE_DUR = 0.32, STRIKE_HIT = 0.07;
const CHARGE = 0.6;           // s for the arm to recover fully after a swing (the bar under the crosshair)
const MIN_SWING = 0.2;        // s: a new swing can't start sooner than this after the last
const FULL = 2;               // what a full blow takes off a guard (FIGHT.hp 10: five of them)
const KNOCK = 4.5, KNOCK_RUN = 7.5;     // m/s a full blow sends a guard back (sliding ~0.5 m, ~0.8 m running)
const LIFT = 2.8, LIFT_CRIT = 3.6;      // m/s up: a full blow knocks him off his feet (~0.2 m, crit ~0.3 m)
const STOP = 0.055, STOP_CRIT = 0.09;   // s the action freezes when a full blow lands (hit-stop)
const KNOCK_AZAR = 6;         // m/s a jab sends Azar back
const KNOCK_SWEEP = 8.5;      // m/s a heavy sweep sends him back
const GUARD_BREAK = 0.7;      // s: blocking a heavy sweep knocks the blade aside, no block for this long
const BLOCK_FOV = 75 * Math.PI / 180;   // a jab from further round than this gets past the block
// two or more on him (the user's call: two is too many): they work round to his sides and back, jab in
// quick turns, the block only covers the one he's facing, and each jab that lands hurts more
const GANG_BLOCK = 20 * Math.PI / 180;  // ganged: the block stops only a jab from straight ahead
const GANG_JAB = 3;                     // ganged: what a jab that lands takes (four beat him)
const GANG_GAP = [0.25, 0.5];           // ganged: the pause between jabs
const FLANK = 1.6;                      // m/s: the guard he isn't facing works round behind him
const FIGHT_HEAR = 22;        // m: guards who hear the fight come running
const CLOSE = 3.5;            // m: an alert guard this close and left mouse strikes, not throws
const THROW_DUR = 0.45, THROW_SPEED = 13, PEBBLE_HEAR = 10, GRAVITY = 9.8, MAX_PEBBLES = 12;

const CSS = `
.rs-hp { position: fixed; left: 50%; bottom: 82px; transform: translateX(-50%); z-index: 40; display: flex; gap: 3px;
  pointer-events: none; opacity: 0; transition: opacity .4s; }
.rs-hp.on { opacity: 1; }
.rs-hp svg { width: 20px; height: 18px; filter: drop-shadow(0 1px 1px #000); overflow: visible; }
.rs-hp .bg { fill: rgba(40,14,10,.8); stroke: rgba(0,0,0,.6); stroke-width: 1; }
.rs-hp .fg { fill: #c8322a; }
.rs-hp .hl { fill: rgba(255,210,190,.55); }
.rs-hp .half .fg, .rs-hp .half .hl { clip-path: inset(0 50% 0 0); }
.rs-hp .empty .fg, .rs-hp .empty .hl { display: none; }
.rs-hp.hit svg { animation: rs-hp-hit .35s; }
.rs-hp.low svg:nth-child(odd) { animation: rs-hp-low .5s infinite; }
.rs-hp.low svg:nth-child(even) { animation: rs-hp-low .5s infinite .25s; }
@keyframes rs-hp-hit { 0% { transform: translateY(0); filter: brightness(3) drop-shadow(0 1px 1px #000); } 30% { transform: translateY(-3px); } 100% { transform: none; } }
@keyframes rs-hp-low { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
.rs-charge { position: fixed; left: 50%; top: 50%; width: 22px; height: 3px; margin: 13px 0 0 -11px; z-index: 40;
  background: rgba(20,12,8,.6); box-shadow: 0 0 2px #000; pointer-events: none; opacity: 0; transition: opacity .15s; }
.rs-charge.on { opacity: 1; }
.rs-charge i { display: block; height: 100%; width: 0; background: #e8dcc8; }
.rs-aim { position: fixed; left: 50%; top: 50%; width: 16px; height: 16px; margin: -8px 0 0 -8px; z-index: 40; pointer-events: none;
  border: 1.5px solid rgba(255,230,200,.85); border-radius: 50%; box-shadow: 0 0 2px #000; opacity: 0; transform: scale(1.4);
  transition: opacity .1s, transform .1s; }
.rs-aim.on { opacity: 1; transform: scale(1); }
.rs-gbar { position: fixed; left: 0; top: 0; width: 46px; height: 5px; margin-left: -23px; z-index: 39; pointer-events: none;
  background: rgba(20,10,8,.75); box-shadow: 0 0 0 1px rgba(0,0,0,.6); opacity: 0; transition: opacity .3s; }
.rs-gbar.on { opacity: 1; }
.rs-gbar b, .rs-gbar i { position: absolute; left: 0; top: 0; bottom: 0; }
.rs-gbar b { background: #f3e6c8; transition: width .5s .25s; }
.rs-gbar i { background: #c8322a; }`;
const HEART = '<svg viewBox="0 0 20 18"><path class="bg" d="M10 17 L2 9 A4.6 4.6 0 0 1 10 3 A4.6 4.6 0 0 1 18 9 Z"/>'
  + '<path class="fg" d="M10 15.5 L3.2 8.7 A3.5 3.5 0 0 1 10 4.6 A3.5 3.5 0 0 1 16.8 8.7 Z"/>'
  + '<path class="hl" d="M5 6.2 A2 2 0 0 1 8 5.6 L7 7 A1 1 0 0 0 5.6 7.6 Z"/></svg>';
const _v = new THREE.Vector3();

export class Combat {
  constructor(game) {
    this.game = game;
    this.pebbles = [];
    this.pebbleGeo = new THREE.DodecahedronGeometry(0.028, 0);
    this.pebbleMat = new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 0.95 });
    this.anim = { draw: 0, block: 0, strike: -1, throwK: -1, hit: 0, recoil: 0 };
    this.sparks = [];
    this.bars = new Map(); // guard -> his health bar over his head (shown for a while after a blow)
    this.buildHud();
    this.reset();
  }

  reset() {
    this.hp = HP;
    this.knock = new THREE.Vector3();
    this.shake = 0;
    this.lastHitT = -99;
    this.blockHeld = false;
    this.blockLock = 0;
    this.charge = 1;
    this.strikeT = -1; this.pending = null;
    this.throwT = -1;
    this.fighting = false; this.noiseT = -99;
    this.lostT = -99;
    Object.assign(this.anim, { draw: 0, block: 0, strike: -1, throwK: -1, hit: 0, recoil: 0 });
    for (const p of this.pebbles) p.mesh.removeFromParent();
    this.pebbles = [];
    for (const s of this.sparks) { s.pts.removeFromParent(); s.pts.geometry.dispose(); s.pts.material.dispose(); }
    this.sparks = [];
    for (const b of this.bars.values()) b.el.remove();
    this.bars.clear();
    this.drawHud();
  }

  // ------------------------------------------------------------------ input
  bind() {
    const g = this.game;
    window.addEventListener('mousedown', (e) => {
      if (!g.running || !g.ready || g.boardOpen || g.noteView?.isOpen) return;
      if (g.fallbackLook && e.button === 0) return; // without mouse capture the left button looks round
      if (e.button === 0) this.attack();
      if (e.button === 2) this.block(true);
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.block(false); });
    window.addEventListener('contextmenu', (e) => { if (g.started) e.preventDefault(); });
    window.addEventListener('blur', () => this.block(false));
  }

  /** Can Azar use his hands for a fight right now (not climbing, hanging, swimming, held in the cart...)? */
  get free() {
    const { player: P, control, capturing } = this.game;
    return !control && !capturing && !P.takedown.active && !P.climb.active && !P.hang.active && !P.brace.active
      && !P.swim.active && !P.interact.active;
  }

  /** The guards of this scene who fight. */
  fighters() {
    const s = this.game.active;
    if (!s || !COMBAT_SCENES.has(s.id)) return [];
    if (s.guards?.guards) return s.guards.guards;
    return s.guard instanceof Guard ? [s.guard] : [];
  }

  static up(g) { return g.state !== 'down' && g.state !== 'takedown' && g.root.visible; }

  /** Left mouse: strike when a guard is close or in reach, else use the tool in hand (a pebble). */
  attack() {
    if (!this.free) return;
    const close = this.fighters().some((g) => Combat.up(g) && this.dist(g) < CLOSE && (g.state === 'alert' || this.dist(g) < STRIKE_REACH));
    const r = this.game.belt.useHeld({ guardClose: close });
    if (r.action === 'throw') this.throw();
    else this.strike();
  }

  block(on) { this.blockHeld = on && this.free && this.blockLock <= 0; }

  dist(g) { const P = this.game.player; return Math.hypot(g.pos.x - P.pos.x, g.pos.z - P.pos.z); }

  /** How far round from where Azar looks the guard stands (radians). */
  offView(g) {
    const P = this.game.player;
    return Math.abs(angleDiff(P.yaw, Math.atan2(-(g.pos.x - P.pos.x), -(g.pos.z - P.pos.z))));
  }

  // ------------------------------------------------------------------ Azar strikes
  /** The guard under the crosshair (his body is ~0.45 m across), in reach, on the same level. */
  aimTarget() {
    const P = this.game.player;
    let best = null, bd = Infinity;
    for (const g of this.fighters()) {
      if (!Combat.up(g)) continue;
      const d = this.dist(g);
      if (d > STRIKE_REACH || Math.abs(g.pos.y - P.pos.y) > 1.0) continue;
      if (this.offView(g) > Math.max(0.3, Math.atan2(0.5, d))) continue;
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  strike() {
    if (this.blockHeld || (this.strikeT >= 0 && this.strikeT < MIN_SWING)) return;
    const { audio, player: P } = this.game;
    const c = this.charge;
    this.charge = 0;
    this.strikeT = 0;
    if (audio.ready) audio.burst({ dur: 0.12 + c * 0.05, type: 'bandpass', freq: 1800 + c * 900, freqEnd: 800, q: 1.2, gain: 0.04 + c * 0.07, attack: 0.02 }); // the swish
    const full = c > 0.9;
    // how it's struck, fixed at the moment of the swing: falling from a jump, or at a run (full blows only)
    const g = this.aimTarget();
    this.pending = g && { g, c, crit: full && !P.grounded && P.vel.y < -0.5, run: full && P.running && P.hSpeed > 3 };
  }

  /** The blade arrives (STRIKE_HIT into the swing): still in reach? */
  land({ g, c, crit, run }, t) {
    const { audio, ui, player: P } = this.game;
    if (!Combat.up(g) || this.dist(g) > STRIKE_REACH + 0.3) return;
    const wasAlert = g.state === 'alert';
    const full = c > 0.9;
    // a weak blow (clicked too soon) does a fifth of a full one; from a jump half as much again; a man who
    // never saw it coming takes double
    let dmg = FULL * (0.2 + 0.8 * c * c);
    if (crit) dmg *= 1.5;
    if (!wasAlert) dmg *= 2;
    const force = (run ? KNOCK_RUN : KNOCK) * (0.2 + 0.8 * c);
    const lift = full ? (crit ? LIFT_CRIT : LIFT) : 0.6 * c;
    const r = g.takeHit(dmg, g.pos.x - P.pos.x, g.pos.z - P.pos.z, force, { lift, heavy: full });
    const p = { x: g.pos.x, y: g.pos.y + 1.2, z: g.pos.z };
    if (r === 'immune') { // still reeling from the last blow: the blade only glances off his coat
      if (audio.ready) audio.burst({ dur: 0.05, type: 'lowpass', freq: 900, gain: 0.08, pos: p });
      return;
    }
    this.anim.recoil = full ? 0.7 : 0.3;
    this.shake = Math.max(this.shake, crit ? 0.7 : full ? 0.4 : 0.15);
    this.game.hitStop = Math.max(this.game.hitStop || 0, crit ? STOP_CRIT : full ? STOP : 0.015);
    if (r !== 'ko' && !wasAlert) this.rouse(g, t); // struck out of the blue: now he fights
    this.loud(t);
    this.showBar(g);
    // sparks off him: gold stars for a critical, a few pale flecks for a full blow
    const at = new THREE.Vector3(g.pos.x, g.pos.y + 1.25, g.pos.z).lerp(P.pos.clone().setY(P.pos.y + 1.5), 0.25);
    if (crit) this.burst(at, 16, 0xffd25a, 3.2);
    else if (full) this.burst(at, 6, 0xf3e6c8, 2.2);
    if (audio.ready) {
      const k = 0.35 + 0.65 * c;
      audio.tone({ freq: 95, freqEnd: 45, dur: 0.16, gain: 0.35 * k, type: 'sine', pos: p });                                // the thud
      audio.burst({ dur: 0.09, type: 'lowpass', freq: crit ? 500 : 750, gain: (crit ? 0.55 : 0.4) * k, pos: p });           // the blow
      if (crit) audio.burst({ dur: 0.05, type: 'highpass', freq: 3200, gain: 0.18, pos: p, delay: 0.01 });                  // the crack
      audio.tone({ freq: 160, freqEnd: 105, dur: 0.2, gain: 0.08 * k, type: 'sawtooth', filter: 600, pos: p, delay: 0.03 }); // his grunt
      if (r === 'ko') audio.tone({ freq: 120, freqEnd: 70, dur: 0.5, gain: 0.08, type: 'sawtooth', filter: 400, pos: p, delay: 0.12 });
    }
    if (r === 'ko') ui.message('Knocked out', 1.6);
    else if (crit) ui.message('Critical blow', 0.9);
  }

  // ------------------------------------------------------------------ sparks
  burst(at, n, color, speed) {
    const pos = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const a = Math.random() * Math.PI * 2, u = Math.random() * 0.9 + 0.1, s = speed * (0.5 + Math.random() * 0.5);
      vel.push(new THREE.Vector3(Math.cos(a) * s * (1 - u * 0.5), u * s, Math.sin(a) * s * (1 - u * 0.5)));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (!Combat.dot) { // a soft round spark, not a square
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
      Combat.dot = new THREE.CanvasTexture(c);
    }
    const mat = new THREE.PointsMaterial({ color, map: Combat.dot, size: 0.035, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.game.active.scene.add(pts);
    this.sparks.push({ pts, vel, age: 0 });
  }

  updateSparks(dt) {
    const LIFE = 0.5;
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      if (s.age > LIFE) { s.pts.removeFromParent(); s.pts.geometry.dispose(); s.pts.material.dispose(); return false; }
      const a = s.pts.geometry.attributes.position;
      s.vel.forEach((v, i) => {
        v.y -= 7 * dt; v.multiplyScalar(Math.exp(-2 * dt));
        a.setXYZ(i, a.getX(i) + v.x * dt, a.getY(i) + v.y * dt, a.getZ(i) + v.z * dt);
      });
      a.needsUpdate = true;
      s.pts.material.opacity = 1 - (s.age / LIFE) ** 2;
      return true;
    });
  }

  /** A guard who wasn't fighting turns on Azar. */
  rouse(g, t) {
    const P = this.game.player;
    const calm = g.state !== 'alert';
    g.perceptive = true;
    g.setState('alert');
    g.awareness = 1;
    g.lastSeen = P.pos.clone(); g.lastSeenT = t;
    g.stimulus = P.pos.clone(); g.lastStimT = t;
    g.repathT = 0; g.pauseT = 0;
    if (calm) g.cbs?.onAlert?.();
  }

  /** A fight is loud: the guards within earshot come (the city's alarm; a lone guard has no one to call). */
  loud(t) {
    if (t - this.noiseT < 3) return;
    this.noiseT = t;
    const s = this.game.active, P = this.game.player;
    s.guards?.alarm?.(P.pos.clone(), P.pos.clone(), FIGHT_HEAR);
  }

  // ------------------------------------------------------------------ the guard jabs
  onWindup(g) {
    const a = this.game.audio;
    if (!a.ready) return;
    const p = { x: g.pos.x, y: g.pos.y + 1.4, z: g.pos.z };
    if (g.fight.kind === 'sweep') {
      // the heavy one: a deep breath drawn in and a shout, loud and clear: get out of the way
      a.burst({ dur: 0.55, type: 'bandpass', freq: 380, freqEnd: 700, q: 2, gain: 0.12, attack: 0.4, pos: p });
      a.tone({ freq: 140, freqEnd: 190, dur: 0.45, gain: 0.09, type: 'sawtooth', filter: 800, pos: p, delay: 0.15 });
    } else a.burst({ dur: 0.2, type: 'bandpass', freq: 500, q: 2, gain: 0.07, attack: 0.08, pos: p }); // cloth, a breath
  }

  onThrust(g) {
    const { player: P, audio, clock } = this.game;
    const t = clock.t;
    const p = { x: g.pos.x, y: g.pos.y + 1.3, z: g.pos.z };
    const sweep = g.fight.kind === 'sweep';
    if (audio.ready) audio.burst(sweep
      ? { dur: 0.25, type: 'bandpass', freq: 900, freqEnd: 300, q: 0.8, gain: 0.2, pos: p }   // the spear shaft whooshing round
      : { dur: 0.1, type: 'bandpass', freq: 1500, freqEnd: 600, q: 1, gain: 0.1, pos: p });
    const dx = P.pos.x - g.pos.x, dz = P.pos.z - g.pos.z, d = Math.hypot(dx, dz) || 0.1;
    const inLine = Math.abs(angleDiff(g.yaw, Math.atan2(dx, dz))) < (sweep ? FIGHT.sweepArc : 0.5);
    const reach = sweep ? FIGHT.sweepReach : FIGHT.reach;
    if (d > reach + 0.2 || !inLine || Math.abs(P.pos.y - g.pos.y) > 1.0 || t - this.lostT < 3 || P.takedown.active) return; // out of it
    if (t - this.lastHitT < HURT_FOR) return; // still reeling from the last one: it can't hurt him again yet
    if (this.blockHeld && this.offView(g) < (this.ganged ? GANG_BLOCK : BLOCK_FOV)) {
      // it glances off the blade: pushed back a little, nothing more. A heavy sweep knocks the blade aside.
      this.knockAzar(dx / d, dz / d, sweep ? KNOCK_SWEEP * 0.7 : KNOCK_AZAR * 0.4);
      this.anim.recoil = 1;
      if (sweep) { this.blockHeld = false; this.blockLock = GUARD_BREAK; this.shake = Math.max(this.shake, 0.6); this.game.hitStop = Math.max(this.game.hitStop || 0, STOP); }
      if (audio.ready) {
        audio.tone({ freq: sweep ? 900 : 1250, freqEnd: sweep ? 760 : 1150, dur: sweep ? 0.5 : 0.3, gain: sweep ? 0.15 : 0.11, type: 'triangle', pos: p }); // steel on steel
        audio.burst({ dur: 0.04, type: 'highpass', freq: 3500, gain: 0.15, pos: p });
      }
      this.burst(new THREE.Vector3(P.pos.x - dx / d * 0.5, P.pos.y + 1.35, P.pos.z - dz / d * 0.5), sweep ? 10 : 5, 0xffe2a0, 2.5);
      return;
    }
    // it lands
    this.hp -= sweep ? SWEEP : this.ganged ? GANG_JAB : JAB;
    this.lastHitT = t;
    this.anim.hit = 1;
    this.shake = 1;
    this.game.hitStop = Math.max(this.game.hitStop || 0, sweep ? STOP_CRIT : STOP);
    this.knockAzar(dx / d, dz / d, sweep ? KNOCK_SWEEP : KNOCK_AZAR);
    this.hud.classList.remove('hit'); void this.hud.offsetWidth; this.hud.classList.add('hit'); // the hearts jolt
    P.pitch = clamp(P.pitch + 0.06, -1.45, 1.45);
    this.game.flashRed(0.75);
    if (audio.ready) {
      audio.burst({ dur: 0.12, type: 'lowpass', freq: 500, gain: 0.4 });
      audio.tone({ freq: 190, freqEnd: 120, dur: 0.25, gain: 0.1, type: 'sawtooth', filter: 700 }); // Azar's gasp
    }
    this.drawHud();
    if (this.hp <= 0) this.lose(g, t);
  }

  /** A shove along (x, z) at `v` m/s, sliding to a stop over a few tenths of a second. */
  knockAzar(x, z, v) { this.knock.set(x * v, 0, z * v); }

  /** Beaten: the guard has him. The guard's own onCaught decides what that means (prison, or a test reset). */
  lose(g, t) {
    this.lostT = t;
    this.blockHeld = false;
    g.caught = true;
    g.cbs?.onCaught?.();
    this.hp = HP; // if nothing came of it (the Prologue throws him out, it doesn't jail him) he fights on
    this.drawHud();
  }

  // ------------------------------------------------------------------ pebbles
  throw() {
    const { camera, player: P, audio } = this.game;
    this.throwT = 0;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const pos = camera.position.clone().addScaledVector(dir, 0.35).add(new THREE.Vector3(0, -0.08, 0));
    const vel = dir.multiplyScalar(THROW_SPEED).add(new THREE.Vector3(P.vel.x, 2.2, P.vel.z));
    const mesh = new THREE.Mesh(this.pebbleGeo, this.pebbleMat);
    mesh.position.copy(pos); mesh.castShadow = false;
    mesh.visible = false; // shown once it leaves the hand (THROW_DUR * 0.45)
    this.game.active.scene.add(mesh);
    this.pebbles.push({ mesh, pos, vel, delay: THROW_DUR * 0.45, rest: false, age: 0, bounces: 0, spin: new THREE.Vector3(Math.random() * 20, Math.random() * 20, 0) });
    if (this.pebbles.length > MAX_PEBBLES) this.pebbles.shift().mesh.removeFromParent();
    if (audio.ready) audio.burst({ dur: 0.12, type: 'bandpass', freq: 1800, q: 1, gain: 0.04, attack: 0.04, delay: 0.15 });
  }

  updatePebbles(dt, t) {
    const col = this.game.active.col;
    for (const p of this.pebbles) {
      p.age += dt;
      if (p.rest) { if (p.age > 40) p.mesh.removeFromParent(); continue; }
      if (p.delay > 0) { p.delay -= dt; if (p.delay <= 0) p.mesh.visible = true; else continue; }
      const n = 4, h = dt / n;
      for (let i = 0; i < n && !p.rest; i++) {
        p.vel.y -= GRAVITY * h;
        const nx = p.pos.x + p.vel.x * h, ny = p.pos.y + p.vel.y * h, nz = p.pos.z + p.vel.z * h;
        if (col.segmentBlocked(p.pos.x, p.pos.y, p.pos.z, nx, ny, nz)) {
          // a wall: it knocks off it and drops
          p.vel.x *= -0.25; p.vel.z *= -0.25; p.vel.y = Math.min(p.vel.y, 0);
          this.clatter(p, t);
          continue;
        }
        const gy = col.ground(nx, nz, 0.02, p.pos.y + 0.05).y;
        if (ny <= gy + 0.02) {
          p.pos.set(nx, gy + 0.02, nz);
          this.clatter(p, t);
          if (Math.abs(p.vel.y) < 2.5 || p.bounces > 2) { p.rest = true; p.age = 0; break; }
          p.vel.y *= -0.3; p.vel.x *= 0.5; p.vel.z *= 0.5;
          continue;
        }
        p.pos.set(nx, ny, nz);
      }
      if (p.age > 6) { p.rest = true; p.age = 0; } // lost somewhere (water, off the map)
      p.mesh.position.copy(p.pos);
      if (!p.rest) { p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt; }
    }
  }

  /** It hits stone: a click, and the first clatter is heard by the guards round about. */
  clatter(p, t) {
    const a = this.game.audio, at = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
    p.bounces++;
    if (a.ready) {
      a.burst({ dur: 0.035, type: 'highpass', freq: 2600 + Math.random() * 1200, gain: 0.22 / p.bounces, pos: at });
      a.tone({ freq: 2400 + Math.random() * 600, dur: 0.05, gain: 0.04 / p.bounces, type: 'triangle', pos: at });
    }
    if (p.bounces > 1) return;
    const s = this.game.active;
    const list = s.guards?.guards ?? (s.guard instanceof Guard ? [s.guard] : null);
    if (list) {
      for (const g of list) {
        if (g.state === 'down' || g.state === 'takedown' || g.state === 'alert') continue;
        if (Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z) > PEBBLE_HEAR || Math.abs(g.pos.y - p.pos.y) > 4) continue;
        g.hear(p.pos.clone(), PEBBLE_HEAR, 'pebble', t);
      }
    } else s.guard?.hear?.(p.pos.clone(), PEBBLE_HEAR, 'pebble', t);
  }

  // ------------------------------------------------------------------ every frame
  update(dt, t) {
    const P = this.game.player, A = this.anim;
    const list = this.fighters();
    for (const g of list) {
      g.fights = true;
      if (g.cbs) { g.cbs.onThrust = (gg) => this.onThrust(gg); g.cbs.onWindup = (gg) => this.onWindup(gg); }
    }
    if (!this.free) this.blockHeld = false;
    const engaged = list.filter((g) => Combat.up(g) && g.fight.on);
    if (engaged.length && !this.fighting) this.loud(t);
    this.fighting = engaged.length > 0;
    this.ganged = engaged.length >= 2;
    if (this.ganged) {
      // the one he faces holds his attention; the others circle round behind him and all jab in quick turns
      const front = engaged.reduce((a, b) => (this.offView(b) < this.offView(a) ? b : a));
      for (const g of engaged) {
        const F = g.fight;
        if (F.ph === 'ready' && F.gap > GANG_GAP[1]) F.gap = GANG_GAP[0] + Math.random() * (GANG_GAP[1] - GANG_GAP[0]);
        if (g === front || F.ph !== 'ready' || this.offView(g) > 2.3) continue;
        const rx = g.pos.x - P.pos.x, rz = g.pos.z - P.pos.z, r = Math.hypot(rx, rz) || 1;
        // round the circle, on whichever side is nearer his back
        const side = Math.sign(angleDiff(P.yaw + Math.PI, Math.atan2(-rx, -rz))) || 1;
        const tx = -rz / r * side, tz = rx / r * side;
        g.pos.x += tx * FLANK * dt; g.pos.z += tz * FLANK * dt;
        g.col.resolve(g.pos, 0.3, g.pos.y + 0.45, g.pos.y + 1.8);
      }
    }
    // two guards on him: they spread round him instead of standing in each other
    for (let i = 0; i < engaged.length; i++) for (let j = i + 1; j < engaged.length; j++) {
      const a = engaged[i], b = engaged[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 1.2 || d < 1e-3) continue;
      const k = (1.2 - d) * 0.5 * Math.min(1, dt * 6) / d;
      a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k;
    }
    // the swing; the arm recovering for the next one; a blocked heavy sweep knocked the blade aside
    this.charge = Math.min(1, this.charge + dt / CHARGE);
    this.blockLock = Math.max(0, this.blockLock - dt);
    if (this.strikeT >= 0) {
      const prev = this.strikeT;
      this.strikeT += dt;
      if (prev < STRIKE_HIT && this.strikeT >= STRIKE_HIT && this.pending) { this.land(this.pending, t); this.pending = null; }
      if (this.strikeT >= STRIKE_DUR) this.strikeT = -1;
    }
    if (this.throwT >= 0) { this.throwT += dt; if (this.throwT >= THROW_DUR) this.throwT = -1; }
    this.updatePebbles(dt, t);
    this.updateSparks(dt);
    // knocked back: he slides, the walls stop him
    if (this.knock.lengthSq() > 1e-4 && this.free) {
      P.pos.addScaledVector(this.knock, dt);
      P.col.resolve(P.pos, 0.3, P.pos.y + 0.45, P.pos.y + 1.7, P.extraColliders);
      this.knock.multiplyScalar(Math.exp(-8 * dt));
    }
    // the view jolts with a blow given or taken
    if (this.shake > 0.01) {
      const k = this.shake * this.shake;
      P.roll += Math.sin(t * 61) * 0.012 * k;
      this.game.camera.rotation.z = P.roll;
      this.shake = Math.max(0, this.shake - dt * 4);
    }
    // slowed while blocking
    P.moveMul = this.blockHeld ? 0.55 : 1;
    // getting his breath back
    if (this.hp < HP && t - this.lastHitT > HEAL_AFTER) {
      const before = Math.ceil(this.hp);
      this.hp = Math.min(HP, this.hp + dt / HEAL_EVERY);
      if (Math.ceil(this.hp) !== before) this.drawHud();
    }
    // the hands: the dagger comes out in a fight (or to block or strike), and goes back afterwards
    const near = list.some((g) => Combat.up(g) && g.state === 'alert' && this.dist(g) < 6);
    const out = this.free && (near || this.blockHeld || this.strikeT >= 0);
    A.draw = Math.max(0, Math.min(1, A.draw + (out ? dt / 0.25 : -dt / 0.6)));
    A.block = Math.max(0, Math.min(1, A.block + (this.blockHeld ? dt / 0.12 : -dt / 0.2)));
    A.strike = this.strikeT >= 0 ? this.strikeT / STRIKE_DUR : -1;
    A.throwK = this.throwT >= 0 ? this.throwT / THROW_DUR : -1;
    A.hit = Math.max(0, A.hit - dt * 3);
    A.recoil = Math.max(0, A.recoil - dt * 4);
    this.hud.classList.toggle('on', this.fighting || this.hp < HP);
    this.hud.classList.toggle('low', this.hp <= 4 && this.hp > 0);
    // the bar under the crosshair: the arm recovering after a swing; the ring: a guard in reach to strike
    const armed = this.free && A.draw > 0.3;
    this.chargeEl.classList.toggle('on', armed && this.charge < 1);
    this.chargeFill.style.width = `${Math.round(this.charge * 100)}%`;
    this.aimEl.classList.toggle('on', armed && this.charge >= 1 && !this.blockHeld && !!this.aimTarget());
    this.updateBars(dt);
  }

  // ------------------------------------------------------------------ health bars over the guards Azar has hit
  showBar(g) {
    let b = this.bars.get(g);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'rs-gbar';
      el.innerHTML = '<b></b><i></i>';
      document.body.appendChild(el);
      b = { el, lag: el.firstChild, fill: el.lastChild, t: 0 };
      this.bars.set(g, b);
    }
    b.t = 4;
  }

  updateBars(dt) {
    const cam = this.game.camera, w = window.innerWidth, h = window.innerHeight;
    for (const [g, b] of this.bars) {
      b.t -= dt;
      const k = Math.max(0, g.hp / FIGHT.hp) * 100;
      b.fill.style.width = `${k}%`;
      b.lag.style.width = `${k}%`; // the pale part drains after a short delay (CSS transition)
      const e = g.eyePos(); // above his alert sign (eye + 0.42 m, body/guard-body.js updateIndicator)
      _v.set(e.x, e.y + 0.7 + (g.hopY || 0), e.z).project(cam);
      const show = b.t > 0 && g.root.visible && _v.z < 1 && g.state !== 'down' && this.dist(g) < 25;
      b.el.classList.toggle('on', show);
      if (!show) continue;
      b.el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * w}px, ${(-_v.y * 0.5 + 0.5) * h}px)`;
    }
  }

  /** The prompt line while fighting (game.js puts it before the scene's own). */
  promptHtml() {
    if (!this.free) return '';
    if (this.fighting) return '<b>LMB</b>Strike (bar full = full blow)&nbsp;&nbsp;<b>RMB</b>Block';
    return '';
  }

  // ------------------------------------------------------------------ HUD: Azar's strength, under the prompt
  buildHud() {
    if (!document.getElementById('rs-hp-css')) {
      const st = document.createElement('style'); st.id = 'rs-hp-css'; st.textContent = CSS; document.head.appendChild(st);
    }
    this.hud = document.createElement('div');
    this.hud.className = 'rs-hp';
    this.hud.innerHTML = HEART.repeat(HP / 2); // five hearts of two
    document.body.appendChild(this.hud);
    this.chargeEl = document.createElement('div');
    this.chargeEl.className = 'rs-charge';
    this.chargeEl.innerHTML = '<i></i>';
    this.chargeFill = this.chargeEl.firstChild;
    document.body.appendChild(this.chargeEl);
    this.aimEl = document.createElement('div');
    this.aimEl.className = 'rs-aim';
    document.body.appendChild(this.aimEl);
  }

  drawHud() {
    if (!this.hud) return;
    const hp = Math.max(0, Math.round(this.hp)); // whole points: a heart is two
    [...this.hud.children].forEach((el, i) => {
      const v = hp - i * 2;
      el.setAttribute('class', v >= 2 ? '' : v === 1 ? 'half' : 'empty');
    });
  }
}
