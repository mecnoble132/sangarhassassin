// The bazaar guards (PLAN.md M1 piece 3): three of the Kotwal's men walking their beats in the cloth lane,
// round the chowk and down the back lane. They use the full guard AI (ai/guard-brain.js: sight, hearing, chase,
// search) but take no notice of Azar until someone raises the alarm: in the busy bazaar by day he is
// just one more man in the crowd. M1: Mir Bakhsh's shout (m1.js) sends the guards near him after Azar.
//
//   alarm(at)  the guards who hear it turn alert and run for `at`; from then on they see and hear him
//   a grab     game.capture(): the step-well prison (the prison rule; M1 is replayed after the escape)
//   joining    while the hunt is on, a guard on his beat joins it if Azar runs past him (joinIn)
//   shaken     out of sight long enough, they search where they last saw him, give up and walk their
//              beats again; once calm they stop looking for him (perceptive = false)
//   roofs      two lookouts walk flat roofs above the lanes (ROOF_BEATS). They pay no heed to the crowd
//              below, only to someone up on the roofs (Azar's feet above ON_ROOF). When one spots him he
//              shouts and the street guards within earshot come too. They keep to their own roofs (levelNav,
//              small steps only): a jump across a lane loses them, and they stop at an edge, never step off.
//   takedown   E from behind a guard who isn't alert: the choke hold (ai/guard-brain.js, player.js). He stays down
//              for 2–3 min, then comes round and hunts Azar (bazaar-unrest.js); all are back on their beats the next day (or after a capture). Anyone who sees it raises the alarm: a guard in view
//              runs for Azar, a townsperson cries out and the guards near them come. A guard on his beat
//              who comes across a body raises the alarm (each body is found once).
//   the drum   bazaar-alarm.js: a guard runs for an alarm drum; if he beats it, the whole bazaar hunts Azar
//              and the guardhouse sends reserves up the street in waves. Reserves are in `guards` too, but
//              off duty (hidden, not updated) until sent.
import { Guard } from '../ai/guard-brain.js';
import { BazaarAlarm } from './bazaar-alarm.js';
import { BazaarUnrest } from './bazaar-unrest.js';
import { NavGrid, levelNav } from '../collision.js';
import { angleDiff } from '../utils.js';
import { CALENDAR } from '../data/campaign-data.js';

// beats: points with a pause and a look (radians either side of the way they face) like GUARD_ROUTE
const ROUTES = [
  // the cloth lane, from the gateway to the chowk and back
  [{ x: 0.9, z: -93, pause: 3, look: [-1.0, 1.0] }, { x: 0.6, z: -108 }, { x: 0.9, z: -124.5, pause: 3, look: [-1.2, 1.2] }, { x: 0.6, z: -108 }],
  // round the chowk, past the well and the tea stall
  [{ x: -6, z: -134.5, pause: 2.5, look: [-1.0, 1.0] }, { x: 6, z: -135 }, { x: 8.5, z: -145.5, pause: 3, look: [-1.2, 0.8] }, { x: -5, z: -146 }, { x: -9, z: -139 }],
  // the back lane, between the east lane and the street
  [{ x: 37.2, z: -128, pause: 3, look: [-1.2, 1.0] }, { x: 37.2, z: -112 }, { x: 37.2, z: -97, pause: 3, look: [-1.0, 1.0] }, { x: 37.2, z: -112 }],
];
// the Kotwal's men: red coats like the gate guards, two with spears and shields, one with a lathi-like spear only
const KIT = [
  { outfit: { veil: false }, colors: { coat: 0x7c2c24, turban: 0xd88d2a } },
  { outfit: { veil: false, shield: false }, colors: { coat: 0x6e2a22, turban: 0xe6dcc6 } },
  { outfit: { veil: false }, colors: { coat: 0x7c2c24, turban: 0xb83020 } },
];
// the roof lookouts: a roof each (its height where the beat starts), a beat round it, the area of his grid
// (he may step onto neighbouring roofs a sill's height up or down, never across a lane: levelNav)
export const ROOF_BEATS = [
  // the east block behind the cloth lane's shops (6.2 m), looking down on the shop roofs and the lane
  { y: 6.2, area: { min: 2, max: 36, minZ: -131 }, route: [
    { x: 12, z: -126, pause: 3, look: [-1.2, 1.2] }, { x: 20, z: -126 }, { x: 20, z: -108, pause: 3, look: [-1.0, 1.2] }, { x: 12, z: -108 }] },
  // the roof west of the chowk (6.6 m), looking out over the square
  { y: 6.6, area: { min: -41, max: -15, minZ: -153 }, route: [
    { x: -22.9, z: -147, pause: 3, look: [-1.2, 1.2] }, { x: -22.9, z: -131, pause: 3, look: [-1.2, 1.2] }, { x: -34, z: -131 }, { x: -34, z: -147 }] },
];
const ROOF_KIT = [
  { outfit: { veil: false, shield: false }, colors: { coat: 0x6e2a22, turban: 0x2a2a2a } },
  { outfit: { veil: false, shield: false }, colors: { coat: 0x7c2c24, turban: 0x2a2a2a } },
];
const ON_ROOF = 2.4;           // m: Azar's feet above this are up on the roofs, where the lookouts watch
const ROOF_SHOUT = 32;         // m: street guards who hear a lookout's shout come too
const JOIN_RUN = 14;           // m: Azar running past a guard on his beat, during a hunt, brings him in
const JOIN_SEE = 7;            // m: or walking close in front of him
const JOIN_FOV = 80 * Math.PI / 180;
const WITNESS_GUARD = 20;      // m: a guard who sees a takedown this close runs for Azar
const WITNESS_FOLK = 14;       // m: a townsperson who sees it cries out
const WITNESS_HEAR = 4;        // m: this close they notice it whichever way they face
const WITNESS_FOV = 80 * Math.PI / 180;
const CRY_RANGE = 32;          // m: guards who hear a townsperson's cry come (like Mir Bakhsh's shout)
const BODY_SEE = 12;           // m: a guard on his beat notices a body on the ground
const BODY_FOV = 70 * Math.PI / 180;
const CHASE_SPEED = 4.1; // m/s: Azar runs at 5, so a straight lane is not enough to lose them, corners are

export class BazaarGuards {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    this.guards = [];
    this.alarmT = -99;
  }

  setup() {
    const { game, scene, col } = this.city;
    const t0 = performance.now();
    // a walking grid over the bazaar and the north end of the street (x −42…42, z −156…−72)
    this.nav = new NavGrid(col, { min: -42, max: 42, minZ: -156, cell: 0.5 });
    console.info(`bazaar nav grid in ${Math.round(performance.now() - t0)} ms`);
    const cbs = (g) => ({
      onSuspicious: () => { if (game.audio.ready) game.audio.suspicious(); },
      onAlert: () => { if (game.audio.ready) game.audio.alert(); game.flashRed(0.5); },
      onCaught: () => game.capture({ by: g.pos }),
    });
    this.guards = ROUTES.map((route, i) => {
      const g = new Guard(scene, game.T, col, this.nav, game.audio, game.S, {
        ...KIT[i], route, chaseSpeed: CHASE_SPEED, perceptive: false, light: true, face: 'bazaarGuard' + i,
      });
      g.cbs = cbs(g);
      return g;
    });
    // the lookouts on the roofs, each with a grid of his own roof
    const t1 = performance.now();
    for (const [i, R] of ROOF_BEATS.entries()) {
      const nav = levelNav(col, { ...R.area, lo: R.y - 1.2, hi: R.y + 1.2, sx: R.route[0].x, sz: R.route[0].z });
      const route = R.route.map((w) => ({ ...w, y: R.y }));
      const g = new Guard(scene, game.T, col, nav, game.audio, game.S, {
        ...ROOF_KIT[i], route, chaseSpeed: CHASE_SPEED * 0.85, perceptive: false, light: true, face: 'roofGuard' + i,
      });
      g.roofY = R.y;
      g.cbs = cbs(g);
      // spotted on the roofs: he shouts, and the street guards within earshot come running too
      g.cbs.onAlert = () => {
        if (game.audio.ready) game.audio.alert();
        game.flashRed(0.5);
        if (!game.dialogue.isPlaying) game.dialogue.play('bazaar.roof_spot');
        this.alarm(game.player.pos.clone(), g.pos, ROOF_SHOUT);
      };
      this.guards.push(g);
    }
    console.info(`bazaar roof grids in ${Math.round(performance.now() - t1)} ms`);
    // the alarm drums and the guardhouse's reserves (bazaar-alarm.js)
    this.alarmSys = new BazaarAlarm(this);
    this.guards.push(...this.alarmSys.setup(cbs, CHASE_SPEED));
    // the fallout of a spree: panic, men coming round, high alert till the next day (bazaar-unrest.js)
    this.unrest = new BazaarUnrest(this);
    // a capture (prison) or a new story: everyone back on their beat, not looking for anyone
    game.campaign?.on('caught', () => this.reset());
    // a guard taken down lies there for the rest of the day and is back on his beat the next day
    game.campaign?.on('slot', ({ from, to }) => { if (CALENDAR[from]?.day !== CALENDAR[to]?.day) { this.wakeDowned(); this.alarmSys.newDay(); this.unrest.newDay(); } });
    this.colliders = this.guards.map((g) => ({ type: 'cyl', x: g.pos.x, z: g.pos.z, r: 0.3, y0: g.pos.y, y1: g.pos.y + 1.8, solid: true }));
  }

  reset() {
    for (const g of this.guards) { g.reset(); g.perceptive = false; g.bodyFound = false; }
    this.alarmT = -99;
    this.witnessT = 0;
    this.alarmSys?.reset(); // the reserves go back off duty
    this.unrest?.reset();   // the townsfolk come back, no alert
  }

  /** A new day: every guard lying down gets up and starts his beat again, not looking for anyone. */
  wakeDowned() {
    for (const g of this.guards) {
      if (g.state !== 'down') continue;
      g.reset(); g.perceptive = false; g.bodyFound = false;
    }
  }

  /** Down (taken out, or being taken out right now): out of the hunt and blind. */
  static down(g) { return g.state === 'down' || g.state === 'takedown'; }

  // ------------------------------------------------------------------ takedowns
  /** The guard Azar can take down now, if any (behind him, close, he isn't alert: guard.canTakedown). */
  takedownTarget() {
    const P = this.game.player;
    if (P.takedown.active || this.game.capturing) return null;
    if (this.city.bazaar?.state !== 'detail' && !this.chasing) return null;
    return this.guards.find((g) => !g.offDuty && g.canTakedown(P)) ?? null;
  }

  tryTakedown() {
    const g = this.takedownTarget();
    if (!g) return false;
    const { player, audio, ui } = this.game;
    player.startTakedown(g);
    g.beginTakedown();
    g.perceptive = false;
    g.bodyFound = false;
    audio.takedown();
    ui.message('Silent takedown', 2);
    this.witnessT = 0;
    return true;
  }

  /** Can `from` (eye at `eyeY`) see the spot at `p`? Within `range`, in front (`fov`), nothing between. */
  sees(from, yaw, eyeY, p, range, fov, near = 0) {
    const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz);
    if (d > range || Math.abs(p.y - from.y) > 3) return false;
    if (d > near && Math.abs(angleDiff(yaw, Math.atan2(dx, dz))) > fov) return false;
    return !this.city.col.segmentBlocked(from.x, from.y + eyeY, from.z, p.x, p.y + 1.1, p.z);
  }

  /**
   * While a takedown runs (it takes 3.6 s), anyone who sees it raises the alarm: a guard turns and runs
   * for Azar; a townsperson cries out, and the guards within earshot of them come running.
   */
  witnesses(dt, t) {
    const P = this.game.player;
    if (!P.takedown.active || !this.guards.includes(P.takedown.guard)) return;
    this.witnessT -= dt;
    if (this.witnessT > 0) return;
    this.witnessT = 0.2;
    const at = P.pos;
    for (const g of this.guards) {
      if (g.offDuty || BazaarGuards.down(g) || g.state === 'alert') continue;
      if (!this.sees(g.pos, g.yaw + g.headYaw, 1.6, at, WITNESS_GUARD, WITNESS_FOV, WITNESS_HEAR)) continue;
      this.rouse(g, at, t);
      g.cbs.onAlert();
      if (!this.game.dialogue.isPlaying) this.game.dialogue.play('bazaar.guard_join');
    }
    if (this.cried) return;
    for (const n of this.city.townsfolk?.people ?? []) {
      if (!n.visible || n.gone || n.panic) continue;
      if (!this.sees(n.pos, n.yaw + (n.body.headYaw || 0), 1.55, at, WITNESS_FOLK, WITNESS_FOV, WITNESS_HEAR)) continue;
      this.cried = true;
      this.unrest.scare(n, at, 'fight', true); // a scream, pointing, then they run (bazaar-unrest.js)
      n.gesture = 'point'; n.pointAt = at.clone().setY(1.0); n.panic.point = true;
      this.game.dialogue.stop();
      this.game.dialogue.play('bazaar.witness');
      this.alarm(at.clone(), n.pos, CRY_RANGE);
      return;
    }
  }

  /** A guard on his beat who sees a downed comrade raises the alarm. Once per body. */
  findBodies(t) {
    const bodies = this.guards.filter((b) => b.state === 'down' && !b.bodyFound);
    if (!bodies.length) return;
    for (const g of this.guards) {
      if (g.offDuty || BazaarGuards.down(g) || g.state === 'alert') continue;
      for (const b of bodies) {
        if (!this.sees(g.pos, g.yaw + g.headYaw, 1.6, b.pos, BODY_SEE, BODY_FOV)) continue;
        // he shouts: the guards within earshot come running to the body and hunt round it; a hunt with
        // two men in it sends one for the drum (bazaar-alarm.js). And the bazaar is on high alert.
        b.bodyFound = true;
        this.alarm(b.pos.clone(), g.pos, CRY_RANGE);
        g.cbs.onAlert();
        this.game.dialogue.stop();
        this.game.dialogue.play('bazaar.body_found');
        this.unrest.raise('a body found');
        break;
      }
    }
  }

  /**
   * Raise the alarm: the guards who hear the shout (within `range` of `from`, and always the nearest one)
   * run for `at` (Azar's position) and hunt him from now on. The others keep walking their beats, but
   * join in if Azar comes running past them while the hunt is on (joinIn).
   */
  alarm(at, from = at, range = Infinity) {
    const t = this.game.clock.t;
    this.alarmT = t;
    const dist = (g) => Math.hypot(g.pos.x - from.x, g.pos.z - from.z);
    const up = this.guards.filter((g) => !g.offDuty && !BazaarGuards.down(g));
    if (!up.length) return;
    const nearest = up.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    for (const g of up) if (g === nearest || dist(g) <= range) this.rouse(g, at, t);
  }

  /** One guard turns alert and runs for `at`. */
  rouse(g, at, t) {
    g.perceptive = true;
    g.setState('alert');
    g.awareness = 1;
    g.lastSeen = at.clone(); g.lastSeenT = t;
    g.stimulus = at.clone(); g.lastStimT = t;
    g.repathT = 0; g.pauseT = 0; g.caught = false;
  }

  /**
   * While the hunt is on, a guard still on his beat joins it when Azar comes near him: running within
   * JOIN_RUN m (he hears the feet and the shouting and turns), or close in front of him (JOIN_SEE m,
   * within his view) at any pace. Either way only with nothing solid between them. A shout, and he runs.
   */
  joinIn(t) {
    const P = this.game.player, col = this.city.col;
    const running = P.hSpeed > 3.5 && P.grounded;
    for (const g of this.guards) {
      if (g.offDuty || g.perceptive || BazaarGuards.down(g)) continue;
      const dx = P.pos.x - g.pos.x, dz = P.pos.z - g.pos.z, d = Math.hypot(dx, dz);
      if (d > JOIN_RUN) continue;
      const inView = Math.abs(angleDiff(g.yaw + g.headYaw, Math.atan2(dx, dz))) < JOIN_FOV;
      if (!(running || (d < JOIN_SEE && inView))) continue;
      if (Math.abs(P.pos.y - g.pos.y) > 2.5) continue; // up on a roof: not near him
      if (col.segmentBlocked(g.pos.x, g.pos.y + 1.6, g.pos.z, P.pos.x, P.pos.y + 1.2, P.pos.z)) continue;
      this.rouse(g, P.pos, t);
      g.cbs.onAlert();
      if (!this.game.dialogue.isPlaying) this.game.dialogue.play('bazaar.guard_join');
    }
  }

  /** Is anyone still after Azar (alert, or searching for him)? */
  get chasing() { return this.guards.some((g) => g.perceptive && g.state !== 'calm'); }

  /** A noise Azar made (footsteps, landing): only guards who are looking for him care. */
  hear(pos, radius, kind, t) { for (const g of this.guards) if (g.perceptive) g.hear(pos, radius, kind, t); }

  update(dt, t) {
    const { game } = this;
    const near = this.city.bazaar?.state === 'detail';
    const chase = this.chasing;
    if (chase && !this.game.capturing) this.joinIn(t);
    if (near || chase) { this.witnesses(dt, t); this.findBodies(t); }
    if (!chase && !this.game.player.takedown.active) this.cried = false;
    const P = game.player, onRoofs = P.pos.y > ON_ROOF;
    this.alarmSys.update(dt, t);
    this.unrest.update(dt, t);
    const high = this.unrest.highAlert;
    for (const g of this.guards) {
      if (g.offDuty) continue; // a reserve still at the guardhouse
      g.root.visible = near || chase;
      if (!near && !chase) { g.indicator.visible = false; g.cone.visible = false; continue; }
      const lookout = g.roofY != null && !BazaarGuards.down(g);
      if ((lookout && onRoofs) || (high && !BazaarGuards.down(g))) g.perceptive = true; // someone up on the roofs: the lookouts watch him; high alert: everyone watches
      const px = g.pos.x, pz = g.pos.z;
      g.update(dt, t, P, g.cbs);
      // never off his roof: a step that would leave it (a turn cutting a corner) is taken back
      if (lookout && this.city.col.ground(g.pos.x, g.pos.z, 0.15, g.pos.y + 0.46).y < g.pos.y - 0.6) { g.pos.x = px; g.pos.z = pz; }
      if (g.perceptive && g.state === 'calm' && !(lookout && onRoofs) && !g.reserve && !high) g.perceptive = false; // gave up and back on the beat (a reserve walks home: bazaar-alarm.js)
      g.cone.visible = game.coneOn && g.perceptive && !BazaarGuards.down(g);
      if (!g.perceptive && g.state === 'calm') g.indicator.visible = false; // (a "?" still shows while he checks a pebble)
    }
    this.guards.forEach((g, i) => { const c = this.colliders[i]; c.x = g.pos.x; c.z = g.pos.z; c.y0 = g.pos.y; c.y1 = g.pos.y + 1.8; });
    // a downed guard (or one being taken down) doesn't block: Azar is holding him, or steps over him
    game.player.extraColliders = near || chase ? this.colliders.filter((c, i) => !this.guards[i].offDuty && !BazaarGuards.down(this.guards[i])) : [];
    if (this.guards.some((g) => g.perceptive && g.state === 'alert')) game.flashRed(0.1, true);
  }

  /** For the HUD's top-right line while they hunt Azar: the most alert of them. */
  hud() {
    let best = null;
    for (const g of this.guards) {
      if (g.offDuty || !g.perceptive || BazaarGuards.down(g)) continue;
      const rank = g.state === 'alert' ? 2 : g.state === 'suspicious' ? 1 : 0;
      if (!best || rank > best.rank || (rank === best.rank && g.awareness > best.awareness)) best = { rank, state: g.state, awareness: g.awareness };
    }
    return best;
  }
}

export { ROUTES as BAZAAR_GUARD_ROUTES };
