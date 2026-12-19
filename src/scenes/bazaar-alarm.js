// The bazaar's alarm (combat overhaul Phase 2, 8 Dec 2026): the alarm is a man, not magic.
//
//   drums        two nagara drums on stands, each with a red pennant to spot it by: in the street just
//                outside the cloth lane's gateway, and on the west side of the chowk (POSTS).
//   the runner   once a hunt has two or more street guards after Azar (or a guard fighting him is losing), one
//                of them shouts and runs for the nearest drum, ignoring Azar (ai/guard-brain.js `errand`). He runs
//                a little slower than Azar: catch him and knock him out (or take him down) and there is
//                no city alarm. If a runner is stopped, the next can't be sent for RETRY s.
//   the drum     at the drum he beats it for BEAT s. Then the city alarm is up: every guard in the bazaar
//                comes for Azar, and the guardhouse sends reinforcements up the street from the south.
//   reserves     a pool of RESERVES guards, sent in waves of two (WAVES: seconds after the drum). The pool
//                is limited (the user's call: a very skilled player can beat them all): a reserve knocked
//                out stays down for the rest of the day like any guard. Once the hunt is over the ones
//                still standing walk back down the street and go off duty.
//   no lockdown  knocking out many guards doesn't seal the city (the user's call, 8 Dec); it puts the
//                bazaar on high alert till the next day instead (bazaar-unrest.js).
import * as THREE from 'three';
import { flat, toPalette } from '../render/materials.js';
import { Guard } from '../ai/guard-brain.js';

// where the drums stand, where the drummer stands to beat it (on the nav grid), and his facing
const POSTS = [
  { id: 'gateway', pos: { x: 6.3, z: -87.0 }, stand: { x: 5.5, z: -87.6 } },   // the street, east of the cloth lane's gateway
  { id: 'chowk', pos: { x: -12.8, z: -140.6 }, stand: { x: -12, z: -140 } },  // the chowk's west side
];
// the guardhouse is down the street to the south: reserves come running up it from here (the edge of the
// bazaar's walking grid), two abreast
const SPAWNS = [{ x: -1.6, z: -72.6 }, { x: 1.6, z: -72.6 }];
const RESERVES = 4;
const WAVES = [8, 26];         // s after the drum: when each pair is sent (if the hunt is still on)
const BEAT = 2.6;              // s of drumming before the alarm is up
const RETRY = 6;               // s after a runner is stopped before another is sent
const HUNT_SETTLE = 1.2;       // s a hunt has run before a runner is picked (they shout first)
const LOSING = 0.4;            // a fighting guard at or below this share of his strength may run for help
const RUN_FOR_HELP = 0.6;      // ...with this chance (once per guard per fight)
const QUIET = 5;               // s with nobody hunting Azar, then the city alarm dies down
const BEAT_HIGH = 1.3, SETTLE_HIGH = 0.4, RETRY_HIGH = 3; // on high alert (bazaar-unrest.js) the drum takes less
const RESERVE_KIT = [
  { outfit: { veil: false }, colors: { coat: 0x7c2c24, turban: 0xc0a060 } },
  { outfit: { veil: false, shield: false }, colors: { coat: 0x6e2a22, turban: 0xd88d2a } },
  { outfit: { veil: false }, colors: { coat: 0x7a3026, turban: 0xe6dcc6 } },
  { outfit: { veil: false, shield: false }, colors: { coat: 0x6e2a22, turban: 0xb83020 } },
];

export class BazaarAlarm {
  constructor(bg) {
    this.bg = bg;                 // BazaarGuards
    this.game = bg.game;
    this.reserves = [];
    this.drums = [];
  }

  setup(cbs, chaseSpeed) {
    const { game, scene, col } = this.bg.city;
    this.chaseSpeed = chaseSpeed;
    for (const P of POSTS) this.drums.push(this.buildDrum(scene, P));
    // the reserves: built now (not mid-fight), hidden until the guardhouse sends them
    for (let i = 0; i < RESERVES; i++) {
      const sp = SPAWNS[i % 2];
      const route = [{ x: sp.x, z: sp.z, pause: 2, look: [-0.8, 0.8] }, { x: sp.x, z: sp.z - 5 }];
      const g = new Guard(scene, game.T, col, this.bg.nav, game.audio, game.S, {
        ...RESERVE_KIT[i], route, chaseSpeed, perceptive: false, light: true, face: 'reserveGuard' + i,
      });
      g.cbs = cbs(g);
      g.reserve = true;
      g.homeRoute = route;
      this.offDuty(g);
      this.reserves.push(g);
    }
    this.reset();
    return this.reserves;
  }

  reset() {
    this.runner = null;
    this.drumT = 0;
    this.cityAlarm = false;
    this.alarmT = -99;
    this.quietT = 0;
    this.huntT = 0;
    this.retryT = 0;
    this.waveIdx = 0;
    for (const g of this.reserves) this.offDuty(g);
    for (const g of this.bg.guards) g.triedRun = false;
  }

  /** A new day: knocked-out reserves recover; all go off duty. */
  newDay() { for (const g of this.reserves) this.offDuty(g); }

  /** Where a reserve comes from: the guardhouse end of the street. */
  spawn(g) { return SPAWNS[this.reserves.indexOf(g) % 2]; }

  offDuty(g) {
    g.route = g.homeRoute; g.patrol = false; g.patrolRoute = null; // off a high-alert beat (bazaar-unrest.js)
    g.reset();
    g.perceptive = false; g.bodyFound = false;
    g.offDuty = true; g.goingHome = false;
    g.root.visible = false; g.indicator.visible = false; g.cone.visible = false;
  }

  // ------------------------------------------------------------------ the drums
  buildDrum(scene, P) {
    const root = new THREE.Group();
    // plain colours: the palette material (render/materials.js), one for every drum
    const wood = flat(0x5a3e28, 0.9);
    const copper = flat(0x9a5a30, 0.45, { metalness: 0.7 });
    const hide = flat(0xd8c8a4, 0.85);
    const red = flat(0xb02a1e, 0.9, { side: THREE.DoubleSide });
    // the stand: four splayed legs and a ring
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.62, 6), wood);
      leg.position.set(Math.cos(a) * 0.24, 0.3, Math.sin(a) * 0.24);
      leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
      root.add(leg);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.025, 6, 20), wood);
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.6;
    root.add(ring);
    // the kettle: a copper bowl with a hide head laced over it
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), copper);
    bowl.scale.y = 0.75; bowl.position.y = 0.86; bowl.castShadow = true;
    root.add(bowl);
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), hide);
    head.rotation.x = -Math.PI / 2; head.position.y = 0.865;
    root.add(head);
    // two sticks resting across the head
    for (const s of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.42, 5), wood);
      st.rotation.set(0, s * 0.4, Math.PI / 2); st.position.set(0.05 * s, 0.885, 0.06 * s);
      root.add(st);
    }
    // a pole with a red pennant beside it, to spot the drum from across the square
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 2.8, 6), wood);
    pole.position.set(-0.42, 1.4, 0); root.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.34, 4, 1), red);
    flag.position.set(-0.12, 2.6, 0); root.add(flag);
    toPalette(root);
    root.position.set(P.pos.x, 0, P.pos.z);
    root.position.y = this.bg.city.col.ground(P.pos.x, P.pos.z, 0.2, 1).y;
    scene.add(root);
    return { ...P, root, head, flag, flagGeo: flag.geometry, flagBase: flag.geometry.attributes.position.array.slice(), beatT: -1 };
  }

  boom(drum) {
    const a = this.game.audio;
    drum.beatT = 0;
    if (!a.ready) return;
    const p = { x: drum.pos.x, y: 1, z: drum.pos.z };
    a.tone({ freq: 72, freqEnd: 42, dur: 0.6, gain: 0.7, type: 'sine', pos: p });
    a.burst({ dur: 0.12, type: 'lowpass', freq: 260, gain: 0.5, pos: p });
  }

  // ------------------------------------------------------------------ every frame
  get high() { return !!this.bg.unrest?.highAlert; }

  /** The guards who are hunting Azar right now (up, on duty, alert). */
  hunters() { return this.bg.guards.filter((g) => !g.offDuty && !g.reserve && g.perceptive && g.state === 'alert' && !this.bg.constructor.down(g)); }

  update(dt, t) {
    const bg = this.bg, P = this.game.player;
    this.animateDrums(dt, t);
    const chasing = bg.chasing;
    this.huntT = chasing ? this.huntT + dt : 0;
    this.retryT = Math.max(0, this.retryT - dt);

    // ---- the runner on his way, or at the drum
    const R = this.runner;
    if (R) {
      const g = R.g;
      if (!g.errand || bg.constructor.down(g)) {
        // stopped: knocked out or taken down on the way
        this.runner = null; this.drumT = 0; this.retryT = this.high ? RETRY_HIGH : RETRY;
        this.game.ui.message('The runner is down: no alarm', 2);
      } else if (g.errand.arrived) {
        if (this.drumT === 0) this.boom(R.drum);
        const before = Math.floor(this.drumT / 0.38);
        this.drumT += dt;
        if (Math.floor(this.drumT / 0.38) !== before) this.boom(R.drum);
        if (this.drumT >= (this.high ? BEAT_HIGH : BEAT)) this.raiseCityAlarm(t, g);
      }
    } else if (!this.cityAlarm && chasing && this.huntT > (this.high ? SETTLE_HIGH : HUNT_SETTLE) && this.retryT <= 0) {
      this.pickRunner(t);
    }

    // ---- the city alarm: reinforcements in waves; it dies down once nobody's hunting
    if (this.cityAlarm) {
      if (this.waveIdx < WAVES.length && t - this.alarmT >= WAVES[this.waveIdx]) { this.sendWave(t); this.waveIdx++; }
      this.shareWord(t);
      this.quietT = chasing ? 0 : this.quietT + dt;
      if (this.quietT > QUIET) {
        this.cityAlarm = false;
        this.game.ui.message('The alarm dies down', 2);
      }
    }
    if (!chasing) for (const g of bg.guards) g.triedRun = false;

    // ---- reserves who gave up the hunt walk back down the street and go off duty
    for (const g of this.reserves) {
      if (g.offDuty || bg.constructor.down(g) || g.patrol) continue; // a man on a high-alert beat stays on it
      if (g.perceptive && g.state === 'calm') { g.perceptive = false; g.goingHome = true; g.returnToPatrol(); }
      if (g.goingHome && g.state === 'calm' && Math.hypot(g.pos.x - g.route[0].x, g.pos.z - g.route[0].z) < 1.5
        && Math.hypot(P.pos.x - g.pos.x, P.pos.z - g.pos.z) > 12) this.offDuty(g);
    }
  }

  /**
   * Pick a man to run for the drum: with two or more hunting Azar, the one nearest a drum who isn't
   * fighting him right now; or a guard who is losing a fight to him breaks off and runs for help.
   */
  pickRunner(t) {
    const H = this.hunters().filter((g) => g.roofY == null); // the lookouts keep to their roofs
    let pick = null;
    // a losing fighter runs for help (once per fight)
    for (const g of H) {
      if (!g.fight.on || g.triedRun || g.hp > 10 * LOSING) continue;
      g.triedRun = true;
      if (g.rnd() < RUN_FOR_HELP) { pick = g; break; }
    }
    // two or more in the street after him: one goes for the drum, nearest it first, preferring a man who
    // isn't fighting (one of two fighting him breaks off; the other keeps him busy)
    if (!pick && H.length >= 2) {
      let bd = Infinity;
      for (const g of H) {
        const d = this.nearestDrum(g).d + (g.fight.on ? 1000 : 0);
        if (d < bd) { bd = d; pick = g; }
      }
    }
    if (!pick) return;
    const { drum } = this.nearestDrum(pick);
    pick.errand = { to: drum.stand, face: new THREE.Vector3(drum.pos.x, 1, drum.pos.z), speed: this.chaseSpeed * 1.05 };
    pick.path = null; pick.repathT = 0;
    this.runner = { g: pick, drum };
    this.drumT = 0;
    const d = this.game.dialogue;
    d.stop(); d.play('bazaar.runner');
    this.game.ui.message(`A guard is running for the alarm drum (${drum.id === 'chowk' ? 'in the chowk' : 'by the gateway'}): stop him!`, 3);
  }

  /**
   * While the city alarm is up the guards shout to each other where Azar is: the freshest sighting by any
   * of them is known to all the street guards and the reserves, so the men from the guardhouse run to
   * where he is now, not where he was. Once nobody has seen him for a while they search as usual.
   */
  shareWord(t) {
    const bg = this.bg, down = bg.constructor.down;
    let best = null;
    for (const g of bg.guards) {
      if (g.offDuty || down(g) || !g.perceptive || !g.lastSeen) continue;
      if (!best || g.lastSeenT > best.lastSeenT) best = g;
    }
    if (!best || t - best.lastSeenT > 3) return;
    for (const g of bg.guards) {
      if (g === best || g.offDuty || g.goingHome || g.errand || down(g) || g.roofY != null) continue;
      if (!g.perceptive && !g.reserve) continue; // still on his beat: the drum roused everyone who'll come
      if (g.lastSeenT >= best.lastSeenT - 0.5) continue;
      g.lastSeen = best.lastSeen.clone(); g.lastSeenT = best.lastSeenT;
      if (g.state !== 'alert') bg.rouse(g, best.lastSeen, t);
    }
  }

  nearestDrum(g) {
    let best = null, bd = Infinity;
    for (const dr of this.drums) {
      const d = Math.hypot(dr.stand.x - g.pos.x, dr.stand.z - g.pos.z);
      if (d < bd) { bd = d; best = dr; }
    }
    return { drum: best, d: bd };
  }

  /** The drum has sounded: the whole bazaar is roused and the guardhouse starts sending men. */
  raiseCityAlarm(t, drummer) {
    const P = this.game.player;
    drummer.errand = null;
    this.runner = null;
    this.drumT = 0;
    this.cityAlarm = true;
    this.alarmT = t;
    this.quietT = 0;
    this.waveIdx = 0;
    this.bg.alarm(P.pos.clone(), drummer.pos, Infinity);
    this.bg.unrest?.raise('the drum');
    this.game.flashRed(0.5);
    const d = this.game.dialogue;
    d.stop(); d.play('bazaar.drum');
    this.game.ui.message('The alarm drum! More guards are coming', 3);
  }

  /** Two reserves come running up the street from the guardhouse, for where Azar was last seen. */
  sendWave(t) {
    const P = this.game.player;
    const free = this.reserves.filter((g) => g.offDuty).slice(0, 2);
    if (!free.length) return; // the pool is spent (knocked out, or still out hunting)
    const known = this.bg.guards.find((g) => g.perceptive && g.lastSeen && !g.reserve)?.lastSeen ?? P.pos;
    for (const g of free) {
      g.reset();
      g.offDuty = false; g.goingHome = false;
      g.root.visible = true;
      this.bg.rouse(g, known, t);
    }
    if (!this.game.dialogue.isPlaying) this.game.dialogue.play('bazaar.reinforce');
  }

  animateDrums(dt, t) {
    for (const dr of this.drums) {
      // the pennant flutters
      const pa = dr.flagGeo.attributes.position, b = dr.flagBase;
      for (let i = 0; i < pa.count; i++) {
        const x = b[i * 3] + 0.3; // 0 at the pole
        pa.setZ(i, Math.sin(t * 6 + x * 7 + dr.pos.x) * 0.05 * x);
      }
      pa.needsUpdate = true;
      // the head jumps when it's struck
      if (dr.beatT >= 0) {
        dr.beatT += dt;
        const k = Math.max(0, 1 - dr.beatT / 0.25);
        dr.head.position.y = 0.865 + Math.sin(dr.beatT * 60) * 0.008 * k;
        if (dr.beatT > 0.25) dr.beatT = -1;
      }
    }
  }
}
