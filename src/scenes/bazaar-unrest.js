// What a killing spree in the bazaar leaves behind (combat overhaul Phase 3, 8 Dec 2026). The user's calls:
// the fighting and the alarm are fine as they are; what was missing was any fallout. So:
//
//   panic        townsfolk who see violence (a fight, a takedown, a man falling) or a body, or hear the drum,
//                scream and flee. The first who can see Azar points him out to the guards (they come, like
//                a witness's cry). Panic spreads to people close by. They run for the edges of the bazaar
//                and duck out of sight; the keepers leave their stalls. Nobody comes back until the next day,
//                so after a spree there is no crowd left to blend into.
//   bodies       a guard who finds a comrade on the ground raises the alarm (bazaar-guards.js findBodies).
//                Downed guards don't stay down all day any more: after WAKE s (2–3 min) a man comes round,
//                gets up, shouts, and he and the guards who hear him hunt Azar.
//   high alert   after a spree (two men down in a day), a body found, a man coming round, or the drum, the
//                bazaar is on high alert until the next day. Lighter than a lockdown (the user's call: no
//                doors shut, nothing sealed): every guard watches for Azar and sees him like any guard
//                would (no more "one more man in the crowd"), two reserves walk extra beats, and the drum
//                takes less to sound (bazaar-alarm.js: BEAT_HIGH, SETTLE_HIGH, RETRY_HIGH).
//
// Everything is put back on a new day and after a capture.
import { mulberry32 } from '../utils.js';

const SEE = 18;                // m: a townsperson sees violence this far (in front of them)
const HEAR = 7;                // m: or notices it this close whichever way they face
const FOV = 100 * Math.PI / 180;
const BODY = 10;               // m: sees a man lying on the ground
const SPREAD = 8;              // m: a panicking person sets off the people near them
const CRY_EVERY = 8;           // s: a townsperson's cry brings the guards at most this often
const CRY_RANGE = 32;          // m: as a witness's cry (bazaar-guards.js)
const FLEE_SPEED = 3.1;        // m/s: they run (Azar runs at 5)
const WAKE = [120, 180];       // s down before a man comes round (the user: 2–3 min)
const SPREE = 2;               // men down in one day: high alert
// where people run to: the ends of the lanes and the side alleys (snapped to the walking grid)
const EXITS = [[0, -74], [37.2, -97], [37.2, -128], [-17, -113.8], [-21, -152], [20, -152], [-38, -140]];
// the extra beats walked under high alert (two reserves): up the street and the cloth lane, and round the chowk
const PATROLS = [
  [{ x: 0, z: -78, pause: 2, look: [-1, 1] }, { x: 0.8, z: -100 }, { x: 0.8, z: -121, pause: 2.5, look: [-1.2, 1.2] }, { x: 0.8, z: -100 }],
  [{ x: 12, z: -138, pause: 2.5, look: [-1.2, 1.2] }, { x: 0, z: -149 }, { x: -16, z: -144, pause: 2.5, look: [-1.2, 1.2] }, { x: -4, z: -131 }],
];

export class BazaarUnrest {
  constructor(bg) {
    this.bg = bg;                 // BazaarGuards
    this.game = bg.game;
    this.rnd = mulberry32(11);
    this.homes = null;
    this.reset();
  }

  /** Everything as it was: folk back at their stalls and loops, no alert. */
  reset() {
    this.highAlert = false;
    this.downsToday = 0;
    this.cryT = 0;
    this.checkT = 0;
    this.patrolT = 0;
    for (const g of this.bg.guards) { g.downT = 0; g.wakeAt = null; g.wasDown = false; }
    this.restoreFolk();
  }

  newDay() { this.reset(); }

  get folk() { return this.bg.city.townsfolk?.people ?? []; }

  /** Where everyone stands at the start (once the townsfolk exist): where they go back to. */
  captureHomes() {
    const T = this.bg.city.townsfolk;
    if (!this.homes && T) this.homes = new Map(T.people.map((n) => [n, { x: n.pos.x, y: n.pos.y, z: n.pos.z, yaw: n.yaw, loop: n.loop && { ...n.loop } }]));
    return !!this.homes;
  }

  restoreFolk() {
    const T = this.bg.city.townsfolk;
    if (!T || !this.captureHomes()) return;
    const detail = this.bg.city.bazaar?.state === 'detail';
    for (const n of T.people) {
      const h = this.homes.get(n);
      n.stop();
      n.place(h.x, h.z, h.yaw); n.pos.y = h.y;
      if (h.loop) Object.assign(n.loop, h.loop);
      n.panic = null; n.gone = false; n.gesture = null; n.look = null; n.noEase = false; n.arriveR = null;
      n.visible = detail;
    }
  }

  // ------------------------------------------------------------------ high alert
  raise(why) {
    if (this.highAlert) return;
    this.highAlert = true;
    this.patrolT = 4; // the guardhouse sends the extra beats a little later
    for (const g of this.bg.guards) if (!g.offDuty && !this.bg.constructor.down(g)) g.perceptive = true;
    this.game.ui.message('The bazaar is on high alert until tomorrow', 3);
    console.info(`bazaar: high alert (${why})`);
  }

  /** Two reserves walk extra beats while the bazaar is on high alert (if the pool has men to spare). */
  sendPatrols() {
    const A = this.bg.alarmSys;
    const on = A.reserves.filter((g) => g.patrol && !g.offDuty);
    for (const route of PATROLS) {
      if (on.some((g) => g.patrolRoute === route)) continue;
      const g = A.reserves.find((r) => r.offDuty);
      if (!g) return;
      const sp = A.spawn(g);
      g.route = route; g.patrolRoute = route;
      g.reset();
      g.pos.set(sp.x, 0, sp.z);
      g.path = this.bg.nav.findPath(sp.x, sp.z, route[0].x, route[0].z); g.wp = 0;
      g.offDuty = false; g.goingHome = false; g.patrol = true;
      g.perceptive = true;
      g.root.visible = true;
      on.push(g);
    }
  }

  // ------------------------------------------------------------------ every frame
  update(dt, t) {
    const bg = this.bg, down = bg.constructor.down;
    if (!this.homes) this.captureHomes();
    this.cryT = Math.max(0, this.cryT - dt);

    // ---- men down: count them, and wake them after WAKE s
    for (const g of bg.guards) {
      if (g.offDuty) continue;
      const isDown = g.state === 'down';
      if (down(g) && !g.wasDown) {
        g.wasDown = true;
        if (++this.downsToday >= SPREE) this.raise('spree');
      }
      if (!isDown) { if (!down(g)) { g.downT = 0; g.wakeAt = null; g.wasDown = false; } continue; }
      g.downT += dt;
      if (g.wakeAt == null) g.wakeAt = WAKE[0] + this.rnd() * (WAKE[1] - WAKE[0]);
      if (g.downT >= g.wakeAt) { g.downT = 0; g.wakeAt = null; g.getUp(() => this.woke(g)); }
    }

    // ---- high alert: everyone on duty watches; extra beats
    if (this.highAlert) {
      if (bg.alarmSys.cityAlarm) this.patrolT = 4;
      else if ((this.patrolT -= dt) <= 0) { this.patrolT = 5; this.sendPatrols(); }
    }

    // ---- the townsfolk
    if (this.bg.city.bazaar?.state !== 'detail') return;
    this.checkT -= dt;
    if (this.checkT <= 0) { this.checkT = 0.25; this.look(t); }
    for (const n of this.folk) if (n.panic && !n.gone) this.flee(n, dt);
  }

  /** A downed man has come round: he shouts, and he and the guards who hear him hunt Azar. */
  woke(g) {
    const bg = this.bg, t = this.game.clock.t;
    g.perceptive = true; g.bodyFound = false; g.wasDown = false;
    bg.alarm(g.pos.clone(), g.pos, CRY_RANGE); // they come to him and search round about
    bg.rouse(g, g.pos.clone(), t);
    const d = this.game.dialogue;
    if (!d.isPlaying) d.play('bazaar.wake');
    this.raise('a man came round');
  }

  /** Where's the trouble right now? Points of violence, and the bodies lying about. */
  trouble() {
    const P = this.game.player, bg = this.bg;
    const fights = [], bodies = [];
    if (P.takedown.active) fights.push(P.pos);
    for (const g of bg.guards) {
      if (g.offDuty || !g.root.visible) continue;
      if (g.fight?.on) fights.push(P.pos);
      else if (g.state === 'takedown' && g.koT != null) fights.push(g.pos); // falling
      else if (g.state === 'down') bodies.push(g.pos);
    }
    return { fights, bodies, drum: bg.alarmSys.cityAlarm || bg.alarmSys.runner?.g.errand?.arrived };
  }

  look() {
    const { fights, bodies, drum } = this.trouble();
    const scared = this.folk.filter((n) => n.panic && !n.gone);
    // once half the bazaar has run, the rest don't stay behind either
    const emptying = this.folk.filter((n) => n.panic || n.gone).length * 2 >= this.folk.length;
    for (const n of this.folk) {
      if (n.panic || n.gone || !n.visible) continue;
      const yaw = n.yaw + (n.body.headYaw || 0);
      let at = null, why = null;
      if (drum) { at = this.game.player.pos; why = 'drum'; }
      for (const p of fights) if (!at && this.bg.sees(n.pos, yaw, 1.55, p, SEE, FOV, HEAR)) { at = p; why = 'fight'; }
      for (const p of bodies) if (!at && this.bg.sees(n.pos, yaw, 1.55, p, BODY, FOV, 2)) { at = p; why = 'body'; }
      if (!at) for (const s of scared) {
        if (Math.hypot(s.pos.x - n.pos.x, s.pos.z - n.pos.z) < SPREAD) { at = s.panic.from; why = 'spread'; break; }
      }
      if (!at && emptying) { at = scared[0]?.panic.from ?? this.game.player.pos; why = 'spread'; }
      if (at) this.scare(n, at, why);
    }
  }

  /**
   * `n` takes fright at what's at `at`: a moment's shock (a scream, and if they can see Azar they point
   * him out and cry for the guards), then they run.
   */
  scare(n, at, why, cried = false) {
    if (n.panic || n.gone) return;
    const P = this.game.player;
    n.stop(); n.faceTo(at);
    n.look = at;
    const seesAzar = this.bg.sees(n.pos, n.yawTo(P.pos), 1.55, P.pos, SEE, Math.PI, HEAR);
    const shock = why === 'spread' ? 0.2 + this.rnd() * 0.5 : 0.7 + this.rnd() * 0.6;
    n.panic = { t: 0, shock, from: at.clone ? at.clone() : at, running: false, point: seesAzar && why !== 'spread' };
    if (n.loop) n.loop.wait = Infinity;
    if (n.panic.point) { n.gesture = 'point'; n.pointAt = P.pos.clone().setY(1.0); }
    if (why !== 'spread' && this.game.audio.ready) this.scream(n);
    // the first to see Azar points him out: the guards within earshot come (at most every CRY_EVERY s)
    if (n.panic.point && !cried && this.cryT <= 0) {
      this.cryT = CRY_EVERY;
      const d = this.game.dialogue;
      if (!d.isPlaying) d.play(why === 'body' ? 'bazaar.panic_body' : 'bazaar.panic');
      this.bg.alarm(P.pos.clone(), n.pos, CRY_RANGE);
    }
  }

  scream(n) {
    const woman = n.slim, f0 = (woman ? 360 : 250) * (0.92 + this.rnd() * 0.16);
    this.game.audio.call({ x: n.pos.x, y: 1.6, z: n.pos.z }, {
      f0, gain: 0.07,
      parts: [[0, 0.55 + this.rnd() * 0.3, [850, 1250], [750, 1400]], ...(this.rnd() < 0.5 ? [[0.75, 0.4, [800, 1200], [650, 1000]]] : [])],
    });
  }

  /** After the shock, run for the exit furthest from the trouble; there, duck out of sight. */
  flee(n, dt) {
    const Pn = n.panic;
    Pn.t += dt;
    if (Pn.running) {
      if (!n.moving) { n.visible = false; n.gone = true; n.panic.running = false; }
      return;
    }
    if (Pn.t < Pn.shock) return;
    if (Pn.point && Pn.t < Pn.shock + 0.8) return; // a little longer pointing
    n.gesture = null; n.look = null;
    const P = this.game.player, nav = this.bg.nav;
    let best = null, bs = -Infinity;
    for (const [x, z] of EXITS) {
      const dMe = Math.hypot(x - n.pos.x, z - n.pos.z);
      const dHim = Math.hypot(x - P.pos.x, z - P.pos.z);
      // away from Azar, not past him, and not too far
      const away = (x - n.pos.x) * (n.pos.x - P.pos.x) + (z - n.pos.z) * (n.pos.z - P.pos.z);
      const s = dHim - dMe * 0.6 + (away > 0 ? 8 : 0);
      if (s > bs) { bs = s; best = [x, z]; }
    }
    const path = nav.findPath(n.pos.x, n.pos.z, best[0], best[1]);
    if (!path?.length) { n.visible = false; n.gone = true; return; }
    n.pos.y = 0; // off the tea stall's platform
    n.noEase = true; n.arriveR = 0.6; // at a run: arrive without slowing
    n.walkTo(path.map((p) => [p.x, p.z]), FLEE_SPEED * (0.9 + this.rnd() * 0.2));
    Pn.running = true;
  }
}
