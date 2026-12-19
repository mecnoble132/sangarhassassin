// First-person player: mouse look, WASD, run, jump, crouch, ledge climbing, head bob, footsteps,
// noise emission for the guard, interaction (torches) and the takedown camera move.
// Rooftop moves (Stage 3, piece 1): a running jump that keeps its speed in the air (about 3.5 m across
// a gap), a short grace after running off an edge (coyote time) and a jump pressed just before landing
// (buffer), catching an edge you come up short of (hang, then pull up), a roll when landing a big drop
// at a run (quieter, keeps you moving) and a stagger when you land one standing (slow for a moment).
// Hanging and the ledge shimmy (Stage 3, piece 2): jump at a ledge with no room on top (a lip on a wall)
// and you hang from it; crouch-walk off an edge and you lower yourself to hang from it. Hanging: A/D
// shimmy along the edge (onto the next block if it carries on at the same height), W or Space climbs up
// where there is room, S or C lets go.
// Climbing a facade (piece 5): hanging, W (held) reaches up to the next hold on the wall (a sill, a floor
// band, the coping) one hand at a time and so on up to the roof; S climbs down hold by hold and lets go
// from the lowest; C lets go at once. Holds are level-authored (hang: true), as for the shimmy.
// Swimming (Stage 3, piece 4): water deeper than SWIM_DEEP (col.addWater) is swum in. At the surface
// Azar floats with his head out: W/A/S/D swim, Shift is faster and louder, C (held) dives, and looking
// down steeply while swimming forward dives too. Under water he swims where he looks, Space rises and C
// sinks; he drifts up when nothing is pressed. Under water he is silent and unseen, but his breath runs
// down (BREATH_TIME) and comes back at the surface. Out of breath he is forced up; if he can't reach air
// he blacks out (never death, STORY.md) and comes to where he last stood on dry ground (onBlackout).
// Space or W into the edge at the surface climbs out; where the bottom comes up he stands and wades.
// Shaft climbing (Stage 3, piece 3): in a gap 0.8 to 1.5 m wide between two walls (a well shaft, a slot
// between houses), E braces Azar's palms and feet against both walls (or hold Space while falling down one
// to catch himself, with a slip). W climbs one hand, the other hand, then a push with the legs; S slides
// down (a louder scrape); C lets go. At the top W pulls him out onto the rim, in front or to the side.
// Running vault (Phase 6): Space at a run in front of a waist-high wall (0.55 to 1.15 m, no deeper than about
// a metre, room beyond) swings Azar over it with one palm planted on the top, keeping most of his speed; a
// deep block is still climbed. Not off a roof: the far side may drop at most 2 m.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, dampAngle, angleDiff } from './utils.js';

const R = 0.32, STEP = 0.42;
const H_STAND = 1.8, H_CROUCH = 1.15;
const EYE_STAND = 1.66, EYE_CROUCH = 1.02;
const _aim = new THREE.Vector3(), _aim2 = new THREE.Vector3();
const WALK = 2.7, RUN = 5.0, CROUCH = 1.45;
const JUMP_V = 4.8, RUN_JUMP_V = 5.2, RUN_JUMP_SPEED = 5.8; // a running jump: about 0.65 s in the air, 3.8 m
const COYOTE = 0.13, JUMP_BUFFER = 0.15;
const ROLL_IMPACT = 8.5, STAGGER_IMPACT = 11;  // landing speeds (m/s): about a 2.3 m and a 3.8 m drop
const ROLL_DUR = 0.6, STAGGER_DUR = 0.8;
const HANG_PITCH_MIN = -0.4, HANG_PITCH_SIDE = 0.1; // hanging: how far down you can look facing the wall, and turned fully aside
const HANG_LOOK = 1.1;     // hanging: how far you can turn your head from the wall (radians)
const HANG_OFF = 0.24;       // the eyes this close to the edge when hanging (chest against the wall)
const HANG_DROP = 1.95;     // hanging: feet this far below the edge (the eyes ~0.3 m under it, arms up over the head)
// the shimmy, one hand at a time: the leading hand reaches out, the body follows, the other hand comes after
const SHIMMY_STEPS = [0.5, 0.3, 0.15]; // m per step: a long reach, shorter ones where the edge runs out
const T_REACH = 0.2, T_SHIFT = 0.25, T_FOLLOW = 0.18; // s: about 0.8 m/s
const SHIMMY_LEAN = 0.3; // the body leans this share of the step towards the reaching hand
const HAND_W = 0.2;
// climbing a facade from hold to hold (a sill, a floor band, the coping): how far up or down a hold can be
const HOP_MIN = 0.5, HOP_REACH = 1.9, HOP_SIDE = 0.45;
const HAND_OUT = 0.025, HAND_UP = 0.022; // the wrist: just out from the edge, the palm resting on the top         // each hand this far from the body's centre along the edge
const _hp = new THREE.Vector3();
// bracing in a shaft: hands and feet pressed against two walls either side
const BRACE_MIN = 0.8, BRACE_MAX = 1.5;   // how wide a gap can be braced across (m)
const BRACE_STEP = 0.4;                   // m gained per push of the legs
const T_BR_REACH = 0.24, T_BR_PUSH = 0.42; // s: hand, hand, push = about 0.45 m/s
const BRACE_HI = 1.9, BRACE_LO = 1.5;    // palms this high over the feet after a reach / after the push
const BRACE_FWD = 0.45;                   // palms this far in front of the body (at the edges of the view)
const BRACE_SLIDE = 1.1;                  // m/s sliding down with S
const BRACE_LOOK = 1.2;                   // how far the head turns from facing along the gap
const BRACE_PITCH_MIN = -0.35, BRACE_PITCH_SIDE = 0.08; // braced: how far down you can look ahead, and turned fully aside
const BRACE_CATCH_V = 10;                 // falling faster than this (m/s): can't catch yourself
export const TAKEDOWN_DUR = 3.6;
// the running vault
const VAULT_MIN = 0.55, VAULT_MAX = 1.15;  // obstacle top over the feet (m)
const VAULT_DEPTH = 1.05;                  // how deep a top can be and still be vaulted (deeper: climb it)
const VAULT_DROP = 2.0;                    // the far side at most this far below the feet
const VAULT_KEEP = 0.82;                   // share of the run's speed kept over the wall
// swimming
const SWIM = 1.6, SWIM_FAST = 2.5, SWIM_UNDER = 1.5; // m/s: at the surface, with Shift, under water
const SWIM_DEEP = 1.35;   // water deeper than this is swum in; shallower is waded
const H_SWIM = 0.8;       // the swimming body (lying in the water) is this tall
const EYE_SWIM = 0.6;     // the eyes this far above its bottom
const FLOAT = 0.45;       // floating: the body's bottom this far under the surface (the eyes 0.15 m out)
export const BREATH_TIME = 22; // s of breath under water
const BREATH_BACK = 4;    // s to get all of it back at the surface
const CHOKE_TIME = 3;     // s out of breath (forced up) before he blacks out

export class Player {
  constructor(camera, canvas, col) {
    this.camera = camera; this.canvas = canvas; this.col = col;
    this.keys = new Set();
    this.pressed = new Set();
    this.virtual = new Set();      // for automated tests
    this.mouse = { dx: 0, dy: 0 };
    this.sensitivity = 0.0022;
    this.enabled = false;
    this.onStep = null;   // (surface, loudness, pos)
    this.onNoise = null;  // (pos, radius, kind)
    this.onLand = null;
    this.extraColliders = [];
    // leading someone by the hand (Firoz, M2): { speed } caps the walk; no running, no jumping
    this.leading = null;
    // towing someone through deep water (Firoz holds Azar's belt): { speed, breath } multiply the swim
    // speed and how fast the breath runs down; no fast swimming
    this.towing = null;
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas || !this.enabled) return;
      // ignore the occasional huge jump some browsers report on lock
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouse.dx += e.movementX; this.mouse.dy += e.movementY;
    });
    this.reset(new THREE.Vector3(), 0);
  }

  reset(pos, yaw) {
    this.pos = pos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = yaw; this.pitch = -0.05;
    this.crouchWanted = false; this.crouchAmt = 0;
    this.grounded = true; this.surface = 'stone';
    this.phase = 0; this.bobAmt = 0;
    this.eyeLag = 0; this.landDip = 0; this.landV = 0;
    this.roll = 0; this.fovKick = 0;
    this.kickP = 0; this.kickPV = 0; this.kickR = 0; this.kickRV = 0; // the view's kick on landing (pitch, roll)
    this.vault = { active: false, t: 0, grip: new THREE.Vector3() };
    this.climb = { active: false, t: 0, grip: [new THREE.Vector3(), new THREE.Vector3()] };
    this.interact = { active: false, t: 0, target: new THREE.Vector3(), done: false, torch: null };
    this.takedown = { active: false, t: 0 };
    this.moveMul = 1;
    this.lightLevel = 0.2;
    this.hSpeed = 0;
    this.airTime = 0;
    this.lastLook = { dx: 0, dy: 0 };
    this.landImpulse = 0;
    this.inWater = false;
    this.jumpBuf = 0; this.jumped = false;
    this.landAct = { kind: null, t: 0, dur: 1 };  // 'roll' | 'stagger' after a big drop
    this.hang = { active: false };
    this.edgeHang = null; // standing at an edge you could lower yourself over: { e, u } (E does it)
    this.hangGrip = { active: true, t: 0.25, grip: [new THREE.Vector3(), new THREE.Vector3()], lift: [0, 0] }; // for the hands
    this.brace = { active: false };
    this.braceSpot = null; // standing in a shaft you could brace in (E does it)
    this.swim = { active: false, under: false, breath: 1, choke: 0, phase: 0, speed: 0 };
    this.swimBlend = 0;    // 0 standing .. 1 swimming (eye height, hands)
    this.camUnder = false; // the camera is under a water surface (game.js tints the view, muffles sound)
    this.lastDry = pos.clone(); // the last place he stood on dry ground (a blackout brings him back here)
    this._braceTick = 0;
  }

  down(code) { return this.keys.has(code) || this.virtual.has(code); }
  hit(code) { return this.pressed.has(code); }
  press(code) { this.pressed.add(code); } // for tests

  get height() { return lerp(H_STAND, H_CROUCH, this.crouchAmt); }
  eyePos() { return new THREE.Vector3(this.pos.x, this.pos.y + lerp(EYE_STAND, EYE_CROUCH, this.crouchAmt), this.pos.z); }
  forward() { return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }

  // ------------------------------------------------------------------ ledge detection
  findLedge() {
    const f = this.forward();
    const feet = this.pos.y;
    for (const dist of [R + 0.1, R + 0.28, R + 0.48]) {
      const px = this.pos.x + f.x * dist, pz = this.pos.z + f.z * dist;
      const s = this.col.surfaceAt(px, pz, feet + 2.2);
      if (!s.c) continue;
      if (s.y < feet + STEP + 0.005 || s.y > feet + 2.2) continue;
      // room to at least crouch on top
      if (this.col.blocked(px, pz, R * 0.85, s.y + 0.05, s.y + H_CROUCH)) continue;
      // nothing overhead while hauling up
      if (this.col.ceiling(this.pos.x, this.pos.z, R * 0.8, feet + 0.2) < s.y + H_CROUCH) continue;
      // find the edge by marching forward
      let edge = R;
      for (let e = 0; e < dist + 0.05; e += 0.04) {
        const sx = this.pos.x + f.x * e, sz = this.pos.z + f.z * e;
        if (this.col.surfaceAt(sx, sz, feet + 2.2).y >= s.y - 0.02) { edge = e; break; }
      }
      // standing spot a little past the edge, still on top
      let stand = Math.max(dist, edge + R * 0.9);
      let sx = this.pos.x + f.x * stand, sz = this.pos.z + f.z * stand;
      if (this.col.surfaceAt(sx, sz, feet + 2.2).y < s.y - 0.02) { stand = dist; sx = px; sz = pz; }
      const canStand = !this.col.blocked(sx, sz, R * 0.85, s.y + 0.05, s.y + H_STAND);
      return { top: s.y, x: sx, z: sz, edge, canStand };
    }
    return null;
  }

  // ------------------------------------------------------------------ hanging from an edge
  /** The side of box c whose outward normal is closest to dir: { n, t, off, half, cx, cz, y }. */
  boxFace(c, dx, dz) {
    const faces = [
      { nx: c.cos, nz: -c.sin, off: c.hx, half: c.hz }, { nx: -c.cos, nz: c.sin, off: c.hx, half: c.hz },
      { nx: c.sin, nz: c.cos, off: c.hz, half: c.hx }, { nx: -c.sin, nz: -c.cos, off: c.hz, half: c.hx },
    ];
    let best = null, bd = -Infinity;
    for (const f of faces) { const d = f.nx * dx + f.nz * dz; if (d > bd) { bd = d; best = f; } }
    // the edge line: centre of the face's top edge, its tangent (n turned a quarter left)
    return { c, n: { x: best.nx, z: best.nz }, t: { x: -best.nz, z: best.nx }, half: best.half,
      cx: c.x + best.nx * best.off, cz: c.z + best.nz * best.off, y: c.y1 };
  }
  /** Where the hands and body are when hanging at u along face e. */
  hangPoint(e, u) {
    const gx = e.cx + e.t.x * u, gz = e.cz + e.t.z * u;
    // b: where the body (camera) hangs, in close; c: the body's centre for room checks, a radius out
    return { gx, gz, bx: gx + e.n.x * HANG_OFF, bz: gz + e.n.z * HANG_OFF, cx: gx + e.n.x * (R + 0.06), cz: gz + e.n.z * (R + 0.06), by: e.y - HANG_DROP };
  }
  /** Can Azar hang at u along e: hands on the edge, room for his body below it? */
  hangOk(e, u) {
    if (Math.abs(u) > e.half - 0.2) return false;
    // only edges the level marks for it (a lip, a sill, a ledge with handholds): not every roof edge
    if (!e.c.hang) return false;
    const h = this.hangPoint(e, u);
    // a hand's width of top to hold on to
    if (this.col.blocked(h.gx - e.n.x * 0.1, h.gz - e.n.z * 0.1, 0.05, e.y + 0.02, e.y + 0.12)) return false;
    return !this.col.blocked(h.cx, h.cz, R * 0.8, h.by + 0.05, e.y - 0.05);
  }
  /** Carry on along the same line onto a neighbouring block at the same height (a long lip in pieces). */
  nextFace(e, u) {
    const h = this.hangPoint(e, u);
    const px = h.gx - e.n.x * 0.08, pz = h.gz - e.n.z * 0.08;
    const s = this.col.surfaceAt(px, pz, e.y + 0.06);
    if (!s.c || s.c === e.c || s.c.type !== 'box' || Math.abs(s.y - e.y) > 0.06) return null;
    const f = this.boxFace(s.c, e.n.x, e.n.z);
    if (f.n.x * e.n.x + f.n.z * e.n.z < 0.98) return null;
    // the same plane?
    if (Math.abs((f.cx - e.cx) * e.n.x + (f.cz - e.cz) * e.n.z) > 0.08) return null;
    return f;
  }
  uOn(e, x, z) { return (x - e.cx) * e.t.x + (z - e.cz) * e.t.z; }

  /** A ledge to hang from in front, its top between minAbove and maxAbove over the feet. */
  findGrip(minAbove, maxAbove) {
    const f = this.forward(), feet = this.pos.y;
    // starts close in: standing against a wall, a narrow lip above is only a hand's length away
    for (const dist of [0.2, R + 0.1, R + 0.28, R + 0.48]) {
      const s = this.col.surfaceAt(this.pos.x + f.x * dist, this.pos.z + f.z * dist, feet + maxAbove);
      if (!s.c || s.c.type !== 'box' || s.y < feet + minAbove) continue;
      const e = this.boxFace(s.c, -f.x, -f.z);
      if (e.n.x * -f.x + e.n.z * -f.z < 0.5) continue; // not facing it
      const u = clamp(this.uOn(e, this.pos.x, this.pos.z), -(e.half - 0.21), e.half - 0.21);
      if (this.hangOk(e, u)) return { e, u };
    }
    return null;
  }

  /** Standing at an edge (a drop of more than 1.2 m just in front): where we could hang from it. */
  findEdgeHang() {
    const f = this.forward();
    // a drop somewhere within a step in front
    let drop = false;
    for (const d of [0.5, 0.8, 1.1]) {
      if (this.col.ground(this.pos.x + f.x * d, this.pos.z + f.z * d, 0.05, this.pos.y + 0.05).y < this.pos.y - 1.2) { drop = true; break; }
    }
    if (!drop) return null;
    // of the blocks underfoot at this height, the edge furthest out in front (a lip sticking out from a wall
    // top counts, not the wall behind it)
    let e = null, dist = -Infinity;
    for (const c of this.col.near(this.pos.x, this.pos.z, 0.55)) { // (0.55: the point in front, below)
      if (c.type !== 'box' || !c.solid || !c.climb || Math.abs(c.y1 - this.pos.y) > 0.03) continue;
      // underfoot, or just in front at the same height (a lip you'd step onto)
      if (!this.col.contains(c, this.pos.x, this.pos.z, R * 0.7) && !this.col.contains(c, this.pos.x + f.x * 0.5, this.pos.z + f.z * 0.5, 0.05)) continue;
      const fc = this.boxFace(c, f.x, f.z);
      if (fc.n.x * f.x + fc.n.z * f.z < 0.6) continue; // facing the edge, more or less
      const d = (fc.cx - this.pos.x) * fc.n.x + (fc.cz - this.pos.z) * fc.n.z; // how far in front the edge is
      if (d > dist) { dist = d; e = fc; }
    }
    if (!e || dist < -0.2 || dist > 0.9) return null;
    const u = clamp(this.uOn(e, this.pos.x, this.pos.z), -(e.half - 0.21), e.half - 0.21);
    return this.hangOk(e, u) ? { e, u } : null;
  }
  /** E at an edge: lower yourself over it and hang. */
  lowerToHang() {
    const eh = this.edgeHang;
    if (!eh || !this.grounded || this.hang.active || this.climb.active) return false;
    this.edgeHang = null;
    this.startHang(eh.e, eh.u, { dur: 0.7, lower: true });
    return true;
  }

  startHang(e, u, { dur = 0.3, lower = false, noise = lower ? 1.5 : 3.5 } = {}) {
    const h = this.hangPoint(e, u);
    this.hang = {
      active: true, e, u, t: 0, dur, lower, step: null,
      hands: [null, null], // where each hand holds (world x/z on the edge): 0 left, 1 right
      fromX: this.pos.x, fromY: this.pos.y, fromZ: this.pos.z, fromYaw: this.yaw,
      wallYaw: Math.atan2(e.n.x, e.n.z), // facing the wall: forward = -n
    };
    this.vel.set(0, 0, 0);
    this.grounded = false; this.airTime = 0; this.jumped = false;
    this.crouchWanted = false;
    this.landAct.kind = null;
    this.onNoise?.(this.pos.clone(), noise, 'climb');
    this.onClimb?.(0.6);
    if (!lower) { this.landDip = 0.06; this.landImpulse = 0.4; }
    this.hang.hands = [this.edgeAt(e, u + HAND_W), this.edgeAt(e, u - HAND_W)]; // facing the wall, right is -t
    this.setGrips();
    return h;
  }

  /**
   * Climbing a facade (Stage 3, piece 5): the next hold straight above (dir 1) or below (-1) on the same
   * wall, within one reach (a sill, a band at the next floor, the roof's coping). Holds a little to the
   * side still count; the body has to fit under the new one. { e, u } or null.
   */
  findHangStep(e, u, dir) {
    const h = this.hangPoint(e, u);
    let best = null, bd = Infinity;
    for (const c of this.nearColliders(h.gx, h.gz, 2)) {
      if (c.type !== 'box' || !c.hang || !c.climb || c === e.c) continue;
      const dy = (c.y1 - e.y) * dir;
      if (dy < HOP_MIN || dy > HOP_REACH) continue;
      const f = this.boxFace(c, e.n.x, e.n.z);
      if (f.n.x * e.n.x + f.n.z * e.n.z < 0.95) continue; // the same way out
      if (Math.abs((f.cx - e.cx) * e.n.x + (f.cz - e.cz) * e.n.z) > 0.35) continue; // about the same wall plane
      const u0 = this.uOn(f, h.gx, h.gz);
      const u2 = clamp(u0, -(f.half - 0.21), f.half - 0.21);
      const side = Math.abs(u2 - u0);
      if (side > HOP_SIDE || !this.hangOk(f, u2)) continue;
      const score = dy + side * 2;
      if (score < bd) { bd = score; best = { e: f, u: u2 }; }
    }
    return best;
  }

  /** Move from the hold we hang from to the one above or below: one hand, the body, the other hand. */
  startHop(to, dir) {
    const hg = this.hang;
    const from = [this.hangGrip.grip[0].clone(), this.hangGrip.grip[1].clone()];
    const lead = 1 - (hg.lead ?? 0);
    const dy = Math.abs(to.e.y - hg.e.y);
    this.startHang(to.e, to.u, { dur: 0.36 + 0.2 * dy, noise: 1.8 });
    this.landDip = 0; this.landImpulse = 0;
    Object.assign(this.hang, { hop: { from, lead, dir }, lead });
    this.onStep?.('stone', 0.16, this.pos);
    this.setGrips();
  }
  edgeAt(e, u) { return { x: e.cx + e.t.x * u, z: e.cz + e.t.z * u }; }

  setGrips() {
    const hg = this.hang, e = hg.e, st = hg.step;
    // moving up or down to another hold: the leading hand goes first, the body follows, the other hand last
    if (hg.hop && hg.t < 1) {
      const hp = hg.hop;
      for (let i = 0; i < 2; i++) {
        const [a, b] = i === hp.lead ? [0, 0.5] : [0.42, 0.95];
        const k = smoothstep(a, b, hg.t), lift = Math.sin(Math.PI * k);
        const p = hg.hands[i], f = hp.from[i];
        this.hangGrip.grip[i].set(
          lerp(f.x, p.x + e.n.x * HAND_OUT, k) + e.n.x * lift * 0.1,
          lerp(f.y, e.y + HAND_UP, k) + lift * 0.06,
          lerp(f.z, p.z + e.n.z * HAND_OUT, k) + e.n.z * lift * 0.1);
        this.hangGrip.lift[i] = lift;
      }
      return;
    }
    for (let i = 0; i < 2; i++) {
      let p = hg.hands[i], lift = 0;
      // the hand that is moving: lifted off, carried along in an arc, put down again
      if (st && st.hand === i && (st.phase === 'reach' || st.phase === 'follow')) {
        const k = smoothstep(0, 1, st.t);
        p = { x: lerp(st.from.x, st.to.x, k), z: lerp(st.from.z, st.to.z, k) };
        lift = Math.sin(Math.PI * st.t);
      }
      // the wrist at the edge, the palm flat on the top and the fingers over it (hands.js turns the hand)
      this.hangGrip.grip[i].set(p.x + e.n.x * HAND_OUT, e.y + HAND_UP + lift * 0.07, p.z + e.n.z * HAND_OUT);
      this.hangGrip.lift[i] = lift;
    }
  }

  updateHang(dt) {
    const hg = this.hang;
    let e = hg.e;
    // getting into the hang (lowering over the edge, or the catch)
    if (hg.t < 1) {
      hg.t = Math.min(1, hg.t + dt / hg.dur);
      const h = this.hangPoint(e, hg.u);
      const k = smoothstep(0, 1, hg.t);
      // lowering: over the edge first, then down
      // to another hold: up, the body comes after the first hand has a grip; down, it drops with it
      const kd = hg.lower ? smoothstep(0.3, 1, hg.t) : hg.hop ? smoothstep(hg.hop.dir > 0 ? 0.18 : 0.05, 0.85, hg.t) : k;
      this.pos.set(lerp(hg.fromX, h.bx, k), lerp(hg.fromY, h.by, kd), lerp(hg.fromZ, h.bz, k));
      if (hg.lower) this.yaw = hg.fromYaw + angleDiff(hg.fromYaw, hg.wallYaw) * k;
      if (this.pitch < HANG_PITCH_MIN) this.pitch += (HANG_PITCH_MIN - this.pitch) * Math.min(1, dt * 8); // see below
      this.setGrips();
      return;
    }
    // keep the view roughly towards the wall (no looking through it)
    const off = angleDiff(hg.wallYaw, this.yaw);
    if (Math.abs(off) > HANG_LOOK) this.yaw = hg.wallYaw + Math.sign(off) * HANG_LOOK;
    // there is no body to see below you (only the hands are drawn), so the view can't tip down far enough to
    // miss it: your chest is against the wall (getting into the hang eases the view up to here, above)
    // turned to one side your own shoulder comes into view below, so the further you turn, the less you can look down
    const turned = Math.min(1, Math.abs(angleDiff(hg.wallYaw, this.yaw)) / HANG_LOOK);
    const minP = lerp(HANG_PITCH_MIN, HANG_PITCH_SIDE, turned * turned);
    if (this.pitch < minP) this.pitch = minP;

    // S: down to the hold below, if there is one, else let go; C always lets go
    const downKey = this.down('KeyS') || this.down('ArrowDown');
    const below = downKey && !hg.step && !this.hit('KeyC') ? this.findHangStep(e, hg.u, -1) : null;
    if (below) { this.startHop(below, -1); return; }
    if (this.hit('KeyC') || this.hit('ControlLeft') || (downKey && !hg.step)) {
      this.hang = { active: false };
      this.vel.set(e.n.x * 0.6, 0, e.n.z * 0.6);
      this.jumped = false; // no catching straight back on
      this.onNoise?.(this.pos.clone(), 2, 'climb');
      return;
    }
    // climb up (held: keep going): over the top if there's room, else to the next hold above
    const upKey = this.down('KeyW') || this.down('Space') || this.down('ArrowUp');
    if (upKey && !hg.step) {
      const h = this.hangPoint(e, hg.u);
      const sx = h.gx - e.n.x * (R + 0.18), sz = h.gz - e.n.z * (R + 0.18);
      const canCrouch = !this.col.blocked(sx, sz, R * 0.85, e.y + 0.05, e.y + H_CROUCH);
      if (canCrouch) {
        const canStand = !this.col.blocked(sx, sz, R * 0.85, e.y + 0.05, e.y + H_STAND);
        this.hang = { active: false };
        this.climb = {
          active: true, t: 0, dur: 0.85, caught: false, hang: 0,
          fromY: this.pos.y, fromX: this.pos.x, fromZ: this.pos.z,
          toY: e.y, toX: sx, toZ: sz, canStand, h: HANG_DROP, yaw: hg.wallYaw, fromHang: true,
          grip: [this.hangGrip.grip[0].clone(), this.hangGrip.grip[1].clone()],
        };
        if (!canStand) this.crouchWanted = true;
        this.onNoise?.(this.pos.clone(), 2.8, 'climb');
        this.onClimb?.(1.2);
        return;
      }
      const above = this.findHangStep(e, hg.u, 1);
      if (above) { this.startHop(above, 1); return; }
      if (this.hit('KeyW') || this.hit('Space') || this.hit('ArrowUp')) this.onBlocked?.('Nothing to reach up here');
    }
    // shimmy: A/D along the edge, relative to facing the wall, one hand at a time
    let dir = 0;
    if (this.down('KeyD') || this.down('ArrowRight')) dir += 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) dir -= 1;
    if (!hg.step && dir) this.startShimmyStep(dir);
    let bodyU = hg.u, sway = 0;
    const st = hg.step;
    if (st) {
      st.t = Math.min(1, st.t + dt / st.dur);
      if (st.phase === 'reach') bodyU = lerp(st.u0, st.u1, SHIMMY_LEAN * smoothstep(0, 1, st.t)); // lean into the reach
      if (st.phase === 'shift') {
        const k = smoothstep(0, 1, st.t);
        bodyU = lerp(lerp(st.u0, st.u1, SHIMMY_LEAN), st.u1, k);
        sway = Math.sin(Math.PI * st.t) * 0.03; // the body swings a little as it moves under the hands
      }
      if (st.t >= 1) {
        if (st.phase === 'reach') {
          hg.hands[st.hand] = st.to;
          this.onStep?.('stone', 0.1, this.pos); this.onNoise?.(this.pos.clone(), 1.0, 'step');
          Object.assign(st, { phase: 'shift', t: 0, dur: T_SHIFT });
        } else if (st.phase === 'shift') {
          hg.u = bodyU = st.u1;
          if (st.face) { hg.e = e = st.face; hg.u = bodyU = this.uOn(e, st.bodyEnd.x, st.bodyEnd.z); }
          const other = 1 - st.hand;
          const to = this.edgeAt(e, hg.u + (other === 0 ? HAND_W : -HAND_W));
          Object.assign(st, { phase: 'follow', t: 0, dur: T_FOLLOW, hand: other, from: hg.hands[other], to });
        } else {
          hg.hands[st.hand] = st.to;
          this.onStep?.('stone', 0.08, this.pos);
          hg.step = null;
        }
      }
    }
    const h = this.hangPoint(hg.e, bodyU);
    this.pos.set(h.bx + e.t.x * sway, h.by - Math.abs(sway) * 0.4, h.bz + e.t.z * sway);
    this.hSpeed = 0;
    this.setGrips();
  }

  /** Start one shimmy step to the right (dir 1) or left (-1), if the edge goes on that way. */
  startShimmyStep(dir) {
    const hg = this.hang, e = hg.e;
    // the longest step that fits; else the edge may carry on round onto the next face
    let du = 0;
    for (const len of SHIMMY_STEPS) if (this.hangOk(e, hg.u - dir * len)) { du = -dir * len; break; } // right is -t
    if (!du) du = -dir * SHIMMY_STEPS[SHIMMY_STEPS.length - 1];
    let u1 = hg.u + du, face = null, bodyEnd = null;
    if (!this.hangOk(e, u1)) {
      // the edge carries on onto the next block at the same height?
      const nf = Math.abs(u1) > e.half - 0.2 ? this.nextFace(e, u1 + Math.sign(du) * 0.3) : null;
      if (!nf) return;
      bodyEnd = this.edgeAt(e, u1);
      if (!this.hangOk(nf, this.uOn(nf, bodyEnd.x, bodyEnd.z))) return;
      face = nf;
    }
    const lead = dir > 0 ? 1 : 0;
    // the leading hand reaches a step beyond where it will hold once the body has moved
    const to = this.edgeAt(e, u1 + (lead === 0 ? HAND_W : -HAND_W));
    hg.step = { phase: 'reach', t: 0, dur: T_REACH, hand: lead, from: hg.hands[lead], to, u0: hg.u, u1, face, bodyEnd };
  }

  startClimb(ledge, { caught = false } = {}) {
    const f = this.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x);
    const ex = this.pos.x + f.x * (ledge.edge + 0.06), ez = this.pos.z + f.z * (ledge.edge + 0.06);
    const h = ledge.top - this.pos.y;
    this.climb = {
      active: true, t: 0, dur: 0.5 + 0.32 * clamp(h / 2, 0, 1) + (caught ? 0.25 : 0),
      caught, hang: caught ? 0.28 : 0, // caught mid-air: hang from the edge for a moment, then pull up
      fromY: this.pos.y, fromX: this.pos.x, fromZ: this.pos.z,
      toY: ledge.top, toX: ledge.x, toZ: ledge.z, canStand: ledge.canStand, h, yaw: this.yaw,
      grip: [new THREE.Vector3(ex - right.x * 0.24, ledge.top + 0.015, ez - right.z * 0.24), new THREE.Vector3(ex + right.x * 0.24, ledge.top + 0.015, ez + right.z * 0.24)],
    };
    if (!ledge.canStand) this.crouchWanted = true;
    this.vel.set(0, 0, 0);
    this.onNoise?.(this.pos.clone(), caught ? 4.5 : 2.8, 'climb');
    this.onClimb?.(h);
    if (caught) { this.landDip = 0.07; this.landImpulse = 0.5; }
  }

  updateClimb(dt) {
    const c = this.climb;
    if (c.hang > 0) { c.hang -= dt; return; } // hanging from the edge, the body still swinging in
    c.t = Math.min(1, c.t + dt / c.dur);
    const up = smoothstep(0.05, 0.62, c.t);
    const over = smoothstep(0.5, 0.95, c.t);
    this.pos.y = lerp(c.fromY, c.toY + 0.02, up);
    this.pos.x = lerp(c.fromX, c.toX, over);
    this.pos.z = lerp(c.fromZ, c.toZ, over);
    if (c.t >= 1) {
      c.active = false;
      this.pos.y = c.toY;
      this.grounded = true; this.jumped = false; this.airTime = 0;
      this.vel.set(0, 0, 0);
      this.landDip = 0.04;
      this.onStep?.(this.col.ground(this.pos.x, this.pos.z, R * 0.7, this.pos.y + 0.05).surface, 0.6, this.pos);
    }
    // climbing out of a shaft sideways: the view turns towards the rim as you pull up
    if (c.turnFrom !== undefined) this.yaw = c.turnFrom + angleDiff(c.turnFrom, c.yaw) * smoothstep(0, 0.4, Math.min(1, c.t));
  }

  // ------------------------------------------------------------------ the running vault
  /** A waist-high wall just in front that can be vaulted at a run: where its top is and where we land. */
  findVault() {
    const f = this.forward(), feet = this.pos.y;
    const at = (d) => ({ x: this.pos.x + f.x * d, z: this.pos.z + f.z * d });
    // at a run Space comes about a metre early: look that far ahead
    for (const d of [R + 0.12, R + 0.3, R + 0.5, R + 0.75, R + 1.0]) {
      const p = at(d);
      const s = this.col.surfaceAt(p.x, p.z, feet + VAULT_MAX + 0.02);
      if (!s.c || s.y < feet + VAULT_MIN) continue;
      const top = s.y;
      // its near edge, and its far edge (marching over the top): a deep top is a platform to climb, not vault
      let near = d;
      for (let e = 0.1; e <= d; e += 0.04) { const q = at(e); if (this.col.surfaceAt(q.x, q.z, top + 0.02).y >= top - 0.02) { near = e; break; } }
      let far = -1;
      for (let e = near + 0.05; e < near + VAULT_DEPTH + 0.05; e += 0.05) {
        const q = at(e);
        if (this.col.surfaceAt(q.x, q.z, top + 0.02).y < top - 0.05 && !this.col.blocked(q.x, q.z, 0.05, top - 0.04, top + 0.3)) { far = e; break; }
      }
      if (far < 0) return null;
      // room to pass low over the top, and nothing overhead on the way
      const mid = at((near + far) / 2);
      if (this.col.blocked(mid.x, mid.z, R * 0.7, top + 0.04, top + H_CROUCH)) return null;
      if (this.col.ceiling(this.pos.x, this.pos.z, R * 0.8, feet + 0.2) < top + H_CROUCH + 0.1) return null;
      if (this.col.ceiling(mid.x, mid.z, R * 0.8, top + 0.04) < top + H_CROUCH + 0.1) return null;
      // landing: a body's width past the far edge, lower than the top, not a long drop, room to stand
      const land = far + R + 0.14, L = at(land);
      const g = this.col.ground(L.x, L.z, R * 0.7, top - 0.25);
      if (g.y > top - 0.3 || g.y < feet - VAULT_DROP) return null;
      if (this.col.blocked(L.x, L.z, R * 0.85, g.y + STEP, g.y + H_STAND)) return null;
      const r = { x: -f.z, z: f.x }, gp = at(Math.min(near + 0.3, (near + far) / 2)); // the palm well onto the top, where the eye can see it
      return { top, near, far, lx: L.x, lz: L.z, ly: g.y, surface: s.c.surface || 'stone',
        grip: new THREE.Vector3(gp.x - r.x * 0.13, top + 0.012, gp.z - r.z * 0.13) };
    }
    return null;
  }

  startVault(v) {
    const hs = Math.hypot(this.vel.x, this.vel.z), f = this.forward();
    const speed = Math.max(3.4, hs * VAULT_KEEP);
    const dist = Math.hypot(v.lx - this.pos.x, v.lz - this.pos.z);
    this.vault = {
      active: true, t: 0, dur: clamp(dist / speed, 0.34, 0.52), speed, f,
      fromX: this.pos.x, fromY: this.pos.y, fromZ: this.pos.z, toX: v.lx, toZ: v.lz, top: v.top,
      // a far side much lower than the top: the vault ends in the air past the edge and he falls the rest
      toY: v.ly > v.top - 1.3 ? v.ly : v.top - 0.25, lands: v.ly > v.top - 1.3, ly: v.ly,
      grip: v.grip, surface: v.surface, planted: false,
    };
    this.grounded = false; this.jumped = true; this.airTime = 0;
    this.crouchWanted = false;
    this.onNoise?.(this.pos.clone(), 4, 'climb');
    this.onJump?.();
  }

  updateVault(dt) {
    const v = this.vault;
    v.t = Math.min(1, v.t + dt / v.dur);
    const k = v.t, peak = v.top + 0.1;
    this.pos.x = lerp(v.fromX, v.toX, k);
    this.pos.z = lerp(v.fromZ, v.toZ, k);
    // up over the top (the feet just clear it), across, and down
    if (k < 0.42) this.pos.y = lerp(v.fromY, peak, Math.sin(k / 0.42 * Math.PI / 2));
    else if (k < 0.58) this.pos.y = peak;
    else { const u = (k - 0.58) / 0.42; this.pos.y = lerp(peak, v.toY, u * u); }
    // the palm meets the stone
    if (!v.planted && k > 0.16) { v.planted = true; this.onStep?.(v.surface, 0.35, this.pos); this.onDust?.(v.surface, 0.25); }
    if (k >= 1) {
      v.active = false;
      this.col.resolve(this.pos, R, this.pos.y + STEP, this.pos.y + this.height, this.extraColliders);
      this.vel.set(v.f.x * v.speed, 0, v.f.z * v.speed);
      if (v.lands) {
        this.pos.y = v.ly; this.grounded = true; this.jumped = false; this.airTime = 0;
        this.landDip = 0.035; this.landImpulse = 0.35; this.kick(3.5);
        this.onLand?.(this.col.ground(this.pos.x, this.pos.z, R * 0.7, this.pos.y + 0.05).surface, 0.45);
      } else { this.vel.y = -1; this.grounded = false; }
    }
  }

  /** A landing's kick to the view: a nod down by the impact (m/s), a tip to the side we were drifting. */
  kick(impact) {
    const f = this.forward(), side = this.vel.x * -f.z + this.vel.z * f.x;
    this.kickPV -= clamp(impact * 0.0045, 0.012, 0.06) * 16;
    this.kickRV -= clamp(side * 0.012, -0.04, 0.04) * 16;
  }

  // ------------------------------------------------------------------ bracing in a shaft
  /** Colliders near (x, z), so the wall probes don't test the whole city. */
  nearColliders(x, z, rad = 2.5) {
    const out = [];
    for (const c of this.col.colliders) {
      if (!c.solid) continue;
      const ext = c.type === 'box' ? Math.hypot(c.hx, c.hz) : c.type === 'cyl' ? c.r : c.r1;
      if (Math.abs(c.x - x) < ext + rad && Math.abs(c.z - z) < ext + rad) out.push(c);
    }
    return out;
  }
  /** How far from (x, z) along (dx, dz) the first wall is, in the height band y0..y1 (Infinity if none in
   *  reach): marched in 3 cm steps, then narrowed down to a few mm. */
  wallDist(list, x, z, dx, dz, y0, y1, reach = 1.0) {
    const out = { x: 0, z: 0 };
    const hit = (d) => {
      const px = x + dx * d, pz = z + dz * d;
      for (const c of list) {
        if (c.y1 <= y0 || c.y0 >= y1) continue;
        if (c.type === 'ring' ? this.col.contains(c, px, pz, 0.01) : this.col._push(c, px, pz, 0.01, out)) return true;
      }
      return false;
    };
    for (let d = 0; d <= reach; d += 0.03) {
      if (!hit(d)) continue;
      if (d === 0) return 0;
      let a = d - 0.03, b = d;
      for (let k = 0; k < 4; k++) { const m = (a + b) / 2; if (hit(m)) b = m; else a = m; }
      return b;
    }
    return Infinity;
  }
  /** Walls both sides along the right vector (rx, rz) at feet height y, gap braceable: { l, r } distances. */
  braceWalls(list, x, z, rx, rz, y, bands) {
    let l = 0, r = 0;
    for (const [a, b] of bands) {
      // reach right across the widest gap, so standing close to one wall still finds the other
      const dl = this.wallDist(list, x, z, -rx, -rz, y + a, y + b, BRACE_MAX), dr = this.wallDist(list, x, z, rx, rz, y + a, y + b, BRACE_MAX);
      if (!isFinite(dl) || !isFinite(dr) || dl < 0.02 || dr < 0.02) return null;
      const w = dl + dr;
      if (w < BRACE_MIN || w > BRACE_MAX) return null;
      l = Math.max(l, dl); r = Math.max(r, dr);
    }
    return { l, r };
  }
  /** A gap to brace across at the feet height y, whichever way you face in it: across the gap is the way it
   *  is narrowest (swept round in 10° steps). { yaw, x, z, w } with yaw along the gap, x/z its middle. */
  findBrace(y, { list = null, high = 2.4 } = {}) {
    list = list || this.nearColliders(this.pos.x, this.pos.z);
    if (!list.length) return null;
    // feet, hands, and (to be worth climbing) the walls carry on above the head
    const bands = [[0.45, 0.6], [BRACE_HI - 0.1, BRACE_HI + 0.05], [high, high + 0.1]];
    // the narrowest way across at chest height, starting from the view so ties keep the way you face
    const tries = [];
    for (let k = 0; k < 18; k++) {
      const a = this.yaw + k * Math.PI / 18;
      const rx = Math.cos(a), rz = -Math.sin(a);
      const dl = this.wallDist(list, this.pos.x, this.pos.z, -rx, -rz, y + 1.0, y + 1.1, BRACE_MAX);
      if (!isFinite(dl)) continue;
      const dr = this.wallDist(list, this.pos.x, this.pos.z, rx, rz, y + 1.0, y + 1.1, BRACE_MAX);
      if (isFinite(dr) && dl + dr <= BRACE_MAX + 0.05) tries.push({ a, w: dl + dr });
    }
    tries.sort((p, q) => p.w - q.w);
    for (const { a } of tries.slice(0, 8)) { // (enough to get past the corner diagonals, which are narrower)
      const rx = Math.cos(a), rz = -Math.sin(a); // right of facing a
      const w = this.braceWalls(list, this.pos.x, this.pos.z, rx, rz, y, bands);
      if (!w) continue;
      // two walls facing each other, not a corner: a step along the gap either way keeps it about as wide
      // (in a room's corner the short line across the corner shrinks one way and grows the other)
      const fx = -Math.sin(a), fz = -Math.cos(a), w0 = w.l + w.r;
      const across = (s) => {
        const px = this.pos.x + fx * s, pz = this.pos.z + fz * s;
        return this.wallDist(list, px, pz, -rx, -rz, y + 1.0, y + 1.1, BRACE_MAX + 0.4) + this.wallDist(list, px, pz, rx, rz, y + 1.0, y + 1.1, BRACE_MAX + 0.4);
      };
      // (the step is shorter where a wall is close ahead or behind, as at the end of a shaft)
      let checked = 0, corner = false;
      for (const sgn of [1, -1]) {
        const room = this.wallDist(list, this.pos.x, this.pos.z, fx * sgn, fz * sgn, y + 1.0, y + 1.1, 0.4);
        const st = Math.min(0.3, room - 0.05);
        if (st < 0.08) continue;
        checked++;
        if (!(Math.abs(across(st * sgn) - w0) < 0.15)) corner = true;
      }
      if (corner || !checked) continue;
      // centre between the walls; face along the gap the way closest to the view
      const off = (w.r - w.l) / 2;
      let yaw = a;
      if (Math.abs(angleDiff(this.yaw, a + Math.PI)) < Math.abs(angleDiff(this.yaw, a))) yaw = a + Math.PI;
      return { yaw, x: this.pos.x + rx * off, z: this.pos.z + rz * off, w: w.l + w.r };
    }
    return null;
  }
  /** E in a shaft: brace against both walls. */
  braceIn() {
    const b = this.braceSpot;
    if (!b || !this.grounded || this.hang.active || this.climb.active || this.brace.active) return false;
    this.braceSpot = null;
    this.startBrace(b);
    return true;
  }
  /** Square up to the walls: turn to run along them (from how far each wall is a little ahead and behind),
   *  then into the middle of the gap. */
  squareBrace(b, list) {
    const y0 = this.pos.y + 1.0, y1 = this.pos.y + 1.1;
    for (let it = 0; it < 2; it++) {
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = -fz, rz = fx;
      let sum = 0, n = 0;
      for (const s of [-1, 1]) {
        const d1 = this.wallDist(list, b.x + fx * 0.25, b.z + fz * 0.25, rx * s, rz * s, y0, y1, 1.2);
        const d2 = this.wallDist(list, b.x - fx * 0.25, b.z - fz * 0.25, rx * s, rz * s, y0, y1, 1.2);
        if (isFinite(d1) && isFinite(d2)) { sum += Math.atan2(s * (d1 - d2), 0.5); n++; }
      }
      if (n) b.yaw -= sum / n;
    }
    const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
    const l = this.wallDist(list, b.x, b.z, -rx, -rz, y0, y1, 1.2), r = this.wallDist(list, b.x, b.z, rx, rz, y0, y1, 1.2);
    if (isFinite(l) && isFinite(r)) { b.w = l + r; b.x += rx * (r - l) / 2; b.z += rz * (r - l) / 2; }
    return b;
  }
  startBrace(b, { caught = false, fallV = 0 } = {}) {
    b = this.squareBrace({ ...b }, this.nearColliders(b.x, b.z, 3));
    this.brace = {
      active: true, t: 0, dur: caught ? 0.15 : 0.45, yaw: b.yaw, x: b.x, z: b.z, w: b.w,
      fromX: this.pos.x, fromZ: this.pos.z, fromYaw: this.yaw, caught,
      slip: caught ? fallV : 0,   // caught while falling: slide on down, slowing, before the grip holds
      step: null, slideT: 0, list: this.nearColliders(b.x, b.z, 3), listY: this.pos.y,
      grip: [new THREE.Vector3(), new THREE.Vector3()], lift: [0, 0], push: 0,
      hands: [null, null], // each palm's height on its wall (world y): 0 left, 1 right
    };
    this.vel.set(0, 0, 0);
    this.grounded = false; this.airTime = 0; this.jumped = false;
    this.crouchWanted = false; this.landAct.kind = null;
    const hy = this.pos.y + (BRACE_HI + BRACE_LO) / 2;
    this.brace.hands = [hy + 0.06, hy - 0.06];
    this.setBraceGrips();
    this.onNoise?.(this.pos.clone(), caught ? 4.5 : 1.5, 'climb');
    this.onClimb?.(caught ? 1.2 : 0.5);
    if (caught) { this.landDip = 0.08; this.landImpulse = 0.6; }
  }
  /** Palm positions on the walls for the hands (world), from each hand's height. */
  setBraceGrips() {
    const b = this.brace;
    const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw), rx = -fz, rz = fx;
    const half = b.w / 2;
    const cx = lerp(b.fromX, b.x, smoothstep(0, 1, b.t)), cz = lerp(b.fromZ, b.z, smoothstep(0, 1, b.t));
    for (let i = 0; i < 2; i++) {
      const s = i === 1 ? 1 : -1;
      const st = b.step;
      let y = b.hands[i], lift = 0;
      if (st && st.phase === 'reach' && st.hand === i) {
        const k = smoothstep(0, 1, st.t);
        y = lerp(st.from, st.to, k);
        lift = Math.sin(Math.PI * st.t);
      }
      b.grip[i].set(cx + rx * s * (half - 0.012 - lift * 0.05) + fx * BRACE_FWD, y, cz + rz * s * (half - 0.012 - lift * 0.05) + fz * BRACE_FWD);
      b.lift[i] = lift;
    }
  }
  /** Out of the top of the shaft: a rim to pull up onto, in front, behind or to either side (the way you look first). */
  braceExit() {
    const b = this.brace, y0 = this.yaw;
    const dirs = [b.yaw, b.yaw + Math.PI, b.yaw + Math.PI / 2, b.yaw - Math.PI / 2]
      .sort((p, q) => Math.abs(angleDiff(y0, p)) - Math.abs(angleDiff(y0, q)));
    for (const d of dirs) {
      this.yaw = d;
      const ledge = this.findLedge();
      this.yaw = y0;
      if (ledge && ledge.top <= this.pos.y + 2.2) return { ledge, yaw: d };
    }
    return null;
  }
  letGoBrace() {
    this.brace = { active: false };
    this.vel.set(0, 0, 0);
    this.crouchWanted = false;
    this.jumped = false;
    this.onNoise?.(this.pos.clone(), 2, 'climb');
  }

  updateBrace(dt) {
    const b = this.brace;
    // refresh the nearby walls now and then (a long shaft)
    if (Math.abs(this.pos.y - b.listY) > 3) { b.list = this.nearColliders(b.x, b.z, 3); b.listY = this.pos.y; }
    // getting in: into the middle of the gap, facing along it
    if (b.t < 1) {
      b.t = Math.min(1, b.t + dt / b.dur);
      const k = smoothstep(0, 1, b.t);
      this.pos.x = lerp(b.fromX, b.x, k); this.pos.z = lerp(b.fromZ, b.z, k);
      this.yaw = b.fromYaw + angleDiff(b.fromYaw, b.yaw) * k;
      // no body is drawn: ease the view up off the legs (below) as you brace
      if (this.pitch < BRACE_PITCH_MIN) this.pitch += (BRACE_PITCH_MIN - this.pitch) * Math.min(1, dt * 8);
    } else {
      // the head turns, the body stays braced facing along the gap
      const off = angleDiff(b.yaw, this.yaw);
      if (Math.abs(off) > BRACE_LOOK) this.yaw = b.yaw + Math.sign(off) * BRACE_LOOK;
      // no body is drawn, so the view never tips down to where the legs would be (spread to the walls below and
      // ahead); turned towards a wall the shoulder and hip are there too, so less again
      const turned = Math.min(1, Math.abs(angleDiff(b.yaw, this.yaw)) / BRACE_LOOK);
      const minP = lerp(BRACE_PITCH_MIN, BRACE_PITCH_SIDE, turned * turned);
      if (this.pitch < minP) this.pitch = minP;
    }
    this.hSpeed = 0;
    const bands = [[0.45, 0.6], [BRACE_LO - 0.05, BRACE_LO + 0.05]];
    const rx = Math.cos(b.yaw), rz = -Math.sin(b.yaw);
    const wallsAt = (y, bs = bands) => this.braceWalls(b.list, b.x, b.z, rx, rz, y, bs);
    const groundY = this.col.ground(b.x, b.z, R * 0.7, this.pos.y + 0.05).y;
    const landOn = (y) => {
      this.brace = { active: false };
      this.pos.y = y; this.vel.set(0, 0, 0);
      this.grounded = true; this.jumped = false; this.airTime = 0;
      this.landDip = 0.03;
      this.onStep?.('stone', 0.4, this.pos);
    };
    const slideDown = (v) => {
      const sy = this.pos.y;
      this.pos.y -= v * dt;
      for (let i = 0; i < 2; i++) b.hands[i] -= sy - this.pos.y; // the palms slide down the stone with you
      b.step = null;
      b.slideT -= dt;
      if (b.slideT <= 0) { b.slideT = 0.22; this.onStep?.('stone', 0.28, this.pos); this.onNoise?.(this.pos.clone(), 3.5, 'climb'); }
      if (this.pos.y <= groundY + 0.001) { landOn(groundY); return true; }
      if (!wallsAt(this.pos.y)) { this.letGoBrace(); return true; } // the walls end: nothing to press against
      return false;
    };

    // caught while falling: slip on down, slowing, until the grip holds
    if (b.slip > 0) {
      b.slip = Math.max(0, b.slip - 26 * dt); // about 0.8 m from a 2 m fall
      if (slideDown(b.slip)) return;
      this.setBraceGrips();
      return;
    }
    if (b.t < 1) { this.setBraceGrips(); return; }

    // let go
    if (this.hit('KeyC') || this.hit('ControlLeft')) { this.letGoBrace(); return; }
    // slide down
    if (this.down('KeyS') || this.down('ArrowDown')) {
      if (slideDown(BRACE_SLIDE)) return;
      this.setBraceGrips();
      return;
    }
    const up = this.down('KeyW') || this.down('ArrowUp') || this.down('Space');
    const st = b.step;
    if (!st && up) {
      // at the top: pull out onto the rim
      const ex = this.braceExit();
      if (ex) {
        this.brace = { active: false };
        const y0 = this.yaw;
        this.yaw = ex.yaw;
        this.startClimb(ex.ledge);
        this.climb.turnFrom = y0; this.yaw = y0;
        this.climb.fromBrace = true;
        return;
      }
      // else one more hand-hand-push, if the walls carry on (and nothing overhead)
      const ny = this.pos.y + BRACE_STEP;
      const ok = wallsAt(ny, [[0.45, 0.6]]) && wallsAt(this.pos.y, [[BRACE_HI - 0.05, BRACE_HI + 0.05]]) &&
        this.col.ceiling(b.x, b.z, R * 0.8, this.pos.y + 0.3) > ny + H_STAND;
      if (ok) {
        const lead = b.hands[1] <= b.hands[0] ? 1 : 0; // the lower hand goes first
        b.step = { phase: 'reach', hand: lead, t: 0, dur: T_BR_REACH, from: b.hands[lead], to: this.pos.y + BRACE_HI, n: 0, y0: this.pos.y };
      } else if (!b.told) { b.told = true; this.onBlocked?.('Nothing to brace against higher up'); }
    }
    if (st) {
      st.t = Math.min(1, st.t + dt / st.dur);
      if (st.phase === 'push') {
        // the legs straighten: up the wall, the palms stay where they are
        const k = smoothstep(0, 1, st.t);
        this.pos.y = lerp(st.y0, st.y0 + BRACE_STEP, k);
        b.push = Math.sin(Math.PI * st.t);
      }
      if (st.t >= 1) {
        if (st.phase === 'reach') {
          b.hands[st.hand] = st.to;
          this.onStep?.('stone', 0.08, this.pos);
          if (st.n === 0) {
            const other = 1 - st.hand;
            Object.assign(st, { phase: 'reach', hand: other, t: 0, from: b.hands[other], to: st.y0 + BRACE_HI - 0.07, n: 1 });
          } else Object.assign(st, { phase: 'push', t: 0, dur: T_BR_PUSH });
        } else {
          this.pos.y = st.y0 + BRACE_STEP;
          b.push = 0;
          b.step = null; b.told = false;
          this.onStep?.('stone', 0.18, this.pos);
          this.onNoise?.(this.pos.clone(), 1.4, 'climb');
        }
      }
    }
    this.setBraceGrips();
  }

  // ------------------------------------------------------------------ swimming
  startSwim() {
    const s = this.swim, vy = this.vel.y;
    s.active = true; s.choke = 0; s.under = false;
    this.vel.y = Math.max(vy * 0.35, -4); // a fall carries him under for a moment
    this.vel.x *= 0.5; this.vel.z *= 0.5;
    this.grounded = false; this.jumped = false; this.landAct.kind = null; this.crouchWanted = false;
    this.edgeHang = null; this.braceSpot = null;
    const loud = clamp(-vy / 8, 0.25, 1);
    this.onStep?.('water', loud + 0.3, this.pos);
    this.onNoise?.(this.pos.clone(), lerp(5, 12, loud), 'splash');
  }

  updateSwim(dt, t) {
    const s = this.swim;
    const w = this.col.waterAt(this.pos.x, this.pos.z);
    const bottom = this.col.ground(this.pos.x, this.pos.z, R * 0.7, this.pos.y + 0.3).y;
    // out of the water, or the bottom comes up (steps): stand and wade
    if (!w || bottom > w.y - SWIM_DEEP + 0.15) {
      s.active = false; s.under = false;
      this.vel.y = 0; this.grounded = false; this.airTime = 0;
      return;
    }
    const f = this.forward(), r = new THREE.Vector3(-f.z, 0, f.x);
    let fwd = 0, strafe = 0;
    if (this.down('KeyW') || this.down('ArrowUp')) fwd += 1;
    if (this.down('KeyS') || this.down('ArrowDown')) fwd -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) strafe += 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) strafe -= 1;
    const up = (this.down('Space') ? 1 : 0) - (this.down('KeyC') || this.down('ControlLeft') ? 1 : 0);
    s.under = this.pos.y + EYE_SWIM < w.y - 0.02;

    // at the surface: Space or swimming into the edge climbs out, if there's an edge in reach
    if (!s.under && (this.hit('Space') || fwd > 0)) {
      const ledge = this.findLedge();
      if (ledge && ledge.top > w.y && (this.hit('Space') || this._swimPush > 0.25)) {
        s.active = false; s.under = false;
        this.startClimb(ledge);
        this.onStep?.('water', 0.5, this.pos);
        return;
      }
    }
    // where he swims: under water, where he looks; at the surface, level (unless looking steeply down)
    const fast = !this.towing && (this.down('ShiftLeft') || this.down('ShiftRight')) && fwd > 0;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const steep = s.under || this.pitch < -0.6;
    let wx = f.x * fwd * (steep ? cp : 1) + r.x * strafe;
    let wz = f.z * fwd * (steep ? cp : 1) + r.z * strafe;
    let wy = (steep ? sp * fwd : 0) + up;
    const wl = Math.hypot(wx, wy, wz);
    if (wl > 1) { wx /= wl; wy /= wl; wz /= wl; }
    const speed = (fast ? SWIM_FAST : s.under ? SWIM_UNDER : SWIM) * (this.towing?.speed ?? 1);
    const k = 1 - Math.exp(-(wl > 0 ? 2.6 : 1.4) * dt); // water: slow to get going, slow to stop
    this.vel.x = lerp(this.vel.x, wx * speed, k);
    this.vel.z = lerp(this.vel.z, wz * speed, k);
    if (Math.abs(wy) > 0.05) this.vel.y = lerp(this.vel.y, wy * speed, k);
    else this.vel.y = lerp(this.vel.y, s.under ? 0.8 : 0, 1 - Math.exp(-1.5 * dt)); // drifts up
    if (s.breath <= 0) this.vel.y = Math.max(this.vel.y, 1.3); // out of breath: kicking for the surface

    // up or down first, kept between the bottom, any ceiling and the surface; then along, against the
    // walls (the other way round, rising into a ceiling would push him sideways out from under it)
    const ce = this.col.ceiling(this.pos.x, this.pos.z, R * 0.8, this.pos.y + 0.1);
    this.pos.y += this.vel.y * dt;
    const fl = this.col.ground(this.pos.x, this.pos.z, R * 0.7, this.pos.y + 0.3).y;
    if (this.pos.y < fl) { this.pos.y = fl; if (this.vel.y < 0) this.vel.y = 0; }
    if (this.pos.y + H_SWIM > ce) { this.pos.y = ce - H_SWIM; if (this.vel.y > 0) this.vel.y = 0; }
    const top = w.y - FLOAT;
    if (this.pos.y > top) { this.pos.y = top; if (this.vel.y > 0) this.vel.y = 0; }
    const x0 = this.pos.x, z0 = this.pos.z;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this.col.resolve(this.pos, R, this.pos.y + 0.05, this.pos.y + H_SWIM, this.extraColliders);
    const moved = Math.hypot(this.pos.x - x0, this.pos.z - z0) / Math.max(dt, 1e-4);
    // swimming into something: counts up (climbing out needs a moment's push, not a brush past)
    this._swimPush = fwd > 0 && moved < 0.3 ? (this._swimPush ?? 0) + dt : 0;
    this.grounded = false; this.airTime = 0;

    // breath: runs down under water, comes back at the surface
    const wasUnder = s.under;
    s.under = this.pos.y + EYE_SWIM < w.y - 0.02;
    if (s.under) {
      s.breath = Math.max(0, s.breath - dt / BREATH_TIME * (this.towing?.breath ?? 1));
      if (s.breath <= 0) {
        s.choke += dt;
        if (s.choke > CHOKE_TIME) { this.blackout(); return; }
      }
    } else {
      if (wasUnder || s.choke > 0) { this.onSurface?.(1 - s.breath); this.onStep?.('water', 0.35, this.pos); }
      s.breath = Math.min(1, s.breath + dt / BREATH_BACK);
      s.choke = 0;
    }

    // strokes: a splash at the surface each stroke (Shift: louder); nothing to hear under water
    const hs = Math.hypot(this.vel.x, this.vel.z, s.under ? this.vel.y : 0);
    this.hSpeed = 0; s.speed = hs;
    const prev = s.phase;
    s.phase += (0.6 + hs * 0.9) * dt; // stroke cycles (one per unit)
    if (Math.floor(prev) !== Math.floor(s.phase) && hs > 0.4 && !s.under) {
      this.onStep?.('water', fast ? 0.55 : 0.25, this.pos);
      this.onNoise?.(this.pos.clone(), fast ? 7 : 3, 'splash');
    }
    this.bobAmt = 0;
    this.roll = damp(this.roll, 0, 4, dt);
    this.fovKick = damp(this.fovKick, 0, 4, dt);
  }

  /** Out of breath with no air to reach: he blacks out and comes to on the bank (the game fades it). */
  blackout() {
    const s = this.swim;
    s.active = false; s.under = false; s.breath = 1; s.choke = 0;
    this.vel.set(0, 0, 0);
    this.pos.copy(this.lastDry); this.grounded = true; // at once: no frame of him standing up under water
    this.onBlackout?.(this.lastDry.clone());
  }

  // ------------------------------------------------------------------ main update
  /**
   * Once a frame, before the fixed steps (loop.js): turn the view by the mouse movement since the last
   * frame, and start a fresh landing impulse for the hands. dt: the frame's real time.
   */
  beginFrame(dt) {
    const ldx = this.mouse.dx, ldy = this.mouse.dy;
    this.mouse.dx = this.mouse.dy = 0;
    // look rate in radians per second, for the hands to trail behind fast turns
    const L = this.lastLook, k = this.sensitivity / Math.max(dt, 1e-3);
    L.dx = ldx; L.dy = ldy; L.rx = ldx * k; L.ry = ldy * k;
    if (!this.takedown.active) {
      this.yaw -= ldx * this.sensitivity;
      this.pitch = clamp(this.pitch - ldy * this.sensitivity, -1.45, 1.45);
    }
    this.landImpulse = 0;
  }

  /**
   * One step of movement. look: also take the mouse movement and start a fresh landing impulse (true when
   * a caller steps the player by itself, as the tests do; the frame loop calls beginFrame once a frame and
   * passes false).
   */
  update(dt, t, { look = true } = {}) {
    if (look) this.beginFrame(dt);

    // crouch (C toggles, Ctrl holds)
    if (this.hit('KeyC')) this.crouchWanted = !this.crouchWanted;
    let wantCrouch = this.crouchWanted || this.down('ControlLeft');
    if (!wantCrouch && this.crouchAmt > 0.01) {
      const ceil = this.col.ceiling(this.pos.x, this.pos.z, R * 0.9, this.pos.y + H_CROUCH - 0.05);
      if (ceil < this.pos.y + H_STAND + 0.02) wantCrouch = true;
    }
    this.crouchAmt = damp(this.crouchAmt, wantCrouch ? 1 : 0, 10, dt);

    if (this.takedown.active) {
      this.updateTakedownCam(dt);
    } else if (this.climb.active) {
      this.updateClimb(dt);
    } else if (this.vault.active) {
      this.updateVault(dt);
    } else if (this.hang.active) {
      this.crouchAmt = damp(this.crouchAmt, 0, 12, dt);
      this.updateHang(dt);
    } else if (this.brace.active) {
      this.crouchAmt = damp(this.crouchAmt, 0, 12, dt);
      this.updateBrace(dt);
    } else if (this.swim.active) {
      this.crouchWanted = false;
      this.crouchAmt = damp(this.crouchAmt, 0, 12, dt);
      this.updateSwim(dt, t);
    } else {
      this.updateMove(dt, t);
    }
    this.swimBlend = damp(this.swimBlend, this.swim.active ? 1 : 0, this.swim.active ? 5 : 3, dt);
    // out of the water his breath comes back too (the bar is hidden on land)
    if (!this.swim.active) { this.swim.breath = Math.min(1, this.swim.breath + dt / BREATH_BACK); this.swim.choke = 0; }

    // interaction animation timer
    if (this.interact.active) {
      this.interact.t += dt / 0.95;
      if (this.interact.t >= 0.45 && !this.interact.done) { this.interact.done = true; this.onInteractHit?.(this.interact.torch); }
      if (this.interact.t >= 1) this.interact.active = false;
    }

    this.updateCamera(dt, t);
    this.pressed.clear();
  }

  updateMove(dt, t) {
    const f = this.forward();
    const r = new THREE.Vector3(-f.z, 0, f.x);
    let wx = 0, wz = 0, wl, fwdIn = 0;
    if (this.down('KeyW') || this.down('ArrowUp')) { wx += f.x; wz += f.z; fwdIn = 1; }
    if (this.down('KeyS') || this.down('ArrowDown')) { wx -= f.x; wz -= f.z; fwdIn = -1; }
    if (this.down('KeyD') || this.down('ArrowRight')) { wx += r.x; wz += r.z; }
    if (this.down('KeyA') || this.down('ArrowLeft')) { wx -= r.x; wz -= r.z; }
    wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }
    const running = !this.leading && (this.down('ShiftLeft') || this.down('ShiftRight')) && fwdIn > 0 && this.crouchAmt < 0.5 && this.landAct.kind !== 'stagger';
    this.running = running && wl > 0;
    let speed = this.crouchAmt > 0.5 ? CROUCH : running ? RUN : WALK;
    if (this.inWater) speed *= 0.6;
    speed *= this.moveMul; // slowed while blocking or reeling from a blow (combat.js)
    if (this.leading) speed = Math.min(speed, this.crouchAmt > 0.5 ? this.leading.speed * 0.75 : this.leading.speed);

    // after a big drop: roll on (keeps moving, no control for a moment) or stagger (slow)
    const la = this.landAct;
    if (la.kind) {
      la.t += dt / la.dur;
      if (la.t >= 1) la.kind = null;
      else if (la.kind === 'roll') {
        la.dust = (la.dust ?? 0) - dt;
        if (la.dust <= 0 && la.t < 0.75) { la.dust = 0.13; this.onDust?.(this.surface, 0.22); } // a skid of dust
        const hs = Math.hypot(this.vel.x, this.vel.z) || 1;
        wx = this.vel.x / hs; wz = this.vel.z / hs; wl = 1;
        speed = lerp(la.speed, WALK, la.t);
      } else speed = Math.min(speed, WALK) * lerp(0.3, 1, la.t * la.t);
    }

    // jump / climb (a jump pressed just before landing still counts; so does one just after running
    // off an edge)
    const space = this.hit('Space') && !this.leading;
    if (space) this.jumpBuf = JUMP_BUFFER; else this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    const coyote = !this.grounded && !this.jumped && this.airTime < COYOTE && this.vel.y <= 0;
    if (this.jumpBuf > 0 && (this.grounded || coyote) && la.kind !== 'roll') {
      this.jumpBuf = 0;
      // at a run, a waist-high wall in front is vaulted rather than climbed
      if (this.grounded && this.running && !la.kind && Math.hypot(this.vel.x, this.vel.z) > 3.5) {
        const v = this.findVault();
        if (v) { this.startVault(v); return; }
      }
      const ledge = this.grounded ? this.findLedge() : null;
      if (ledge) { this.startClimb(ledge); return; }
      const grip = this.grounded ? this.findGrip(1.5, 2.6) : null;
      if (grip) { this.startHang(grip.e, grip.u, { dur: 0.4 }); return; }
      const hs = Math.hypot(this.vel.x, this.vel.z);
      const runJump = this.running && hs > 3.5 && !la.kind;
      this.vel.y = runJump ? RUN_JUMP_V : JUMP_V;
      if (runJump) { const k = RUN_JUMP_SPEED / hs; this.vel.x *= k; this.vel.z *= k; }
      if (la.kind === 'stagger') this.vel.y *= 0.7;
      this.grounded = false; this.jumped = true;
      this.crouchWanted = false;
      this.onNoise?.(this.pos.clone(), runJump ? 3.5 : 2.5, 'jump');
      this.onJump?.();
    } else if (!this.grounded && this.jumped && this.vel.y < 2.5 && this.airTime > 0.08 && ((this.down('Space') || space) || fwdIn > 0)) {
      // in the air after a jump: holding Space, or pushing forward into a wall, catches an edge in reach.
      // Only after a jump: walking or running off a roof drops you, it doesn't carry you up the next one.
      const ledge = this.findLedge();
      if (ledge && ledge.top > this.pos.y + 0.2) { this.startClimb(ledge, { caught: this.airTime > 0.25 && ledge.top > this.pos.y + 0.9 }); return; }
      // no room on top (a lip on a wall): hang from it instead
      const grip = this.findGrip(1.3, 2.3);
      if (grip) { this.startHang(grip.e, grip.u, { dur: 0.2 }); return; }
    }
    // falling down a shaft, holding Space: press hands and feet out against both walls and slip to a stop
    if (!this.grounded && this.vel.y < -0.5 && this.airTime > 0.1 && this.down('Space') && -this.vel.y < BRACE_CATCH_V && (this._braceTick++ % 2 === 0)) {
      const b = this.findBrace(this.pos.y, { high: 1.9 });
      if (b) { this.startBrace(b, { caught: true, fallV: -this.vel.y }); return; }
    }

    // horizontal velocity
    if (this.grounded) {
      const k = 1 - Math.exp(-(wl > 0 ? 11 : 13) * dt);
      this.vel.x = lerp(this.vel.x, wx * speed, k);
      this.vel.z = lerp(this.vel.z, wz * speed, k);
    } else {
      // in the air: steer a little, but keep the jump's speed (no slowing to a walk mid-gap)
      const cur = Math.hypot(this.vel.x, this.vel.z);
      const k = 1 - Math.exp(-(wl > 0 ? 2.2 : 0.6) * dt);
      const tgt = wl > 0 ? Math.max(speed, cur) : 0;
      this.vel.x = lerp(this.vel.x, wx * tgt, k);
      this.vel.z = lerp(this.vel.z, wz * tgt, k);
    }
    this.vel.y -= 16 * dt;

    // integrate horizontal and resolve collisions
    const px0 = this.pos.x, pz0 = this.pos.z;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    const before = this.pos.clone();
    this.col.resolve(this.pos, R, this.pos.y + STEP, this.pos.y + this.height, this.extraColliders);
    // kill velocity into walls so we slide instead of sticking
    const push = new THREE.Vector3().subVectors(this.pos, before);
    if (push.lengthSq() > 1e-8) {
      push.normalize();
      const vn = this.vel.x * push.x + this.vel.z * push.z;
      if (vn < 0) { this.vel.x -= push.x * vn; this.vel.z -= push.z * vn; }
    }

    // vertical
    const g = this.col.ground(this.pos.x, this.pos.z, R * 0.7, this.pos.y + STEP + 0.01);
    // crouched and about to step off a drop: lower yourself over the edge and hang from it instead
    if (this.grounded && this.crouchAmt > 0.5 && g.y < this.pos.y - 1.2 && wl > 0) {
      // the block we were standing on (our feet overhang its edge by up to R * 0.7)
      const s = this.col.surfaceAt(px0, pz0, this.pos.y + 0.02, R * 0.7);
      if (s.c && s.c.type === 'box' && Math.abs(s.y - this.pos.y) < 0.03) {
        const hs = Math.hypot(this.vel.x, this.vel.z) || 1;
        const e = this.boxFace(s.c, this.vel.x / hs, this.vel.z / hs);
        const u = clamp(this.uOn(e, px0, pz0), -(e.half - 0.21), e.half - 0.21);
        if (this.hangOk(e, u)) { this.pos.x = px0; this.pos.z = pz0; this.startHang(e, u, { dur: 0.6, lower: true }); return; }
      }
    }
    const newY = this.pos.y + this.vel.y * dt;
    const wasGrounded = this.grounded;
    if (newY <= g.y + 0.001) {
      if (g.y > this.pos.y + 0.01) this.eyeLag -= (g.y - this.pos.y); // smooth step-ups
      if (!wasGrounded) {
        const impact = -this.vel.y;
        const hs = Math.hypot(this.vel.x, this.vel.z);
        this.jumped = false;
        if (impact > ROLL_IMPACT && hs > 3.2 && fwdIn > 0) {
          // a big drop at a run: roll it off, quieter, and keep going
          this.landAct = { kind: 'roll', t: 0, dur: ROLL_DUR, speed: Math.max(3.6, hs * 0.85) };
          this.landDip = 0.05; this.landImpulse = 0.6; this.kick(impact * 0.6);
          const loud = clamp((impact - 2) / 6, 0.2, 1) * 0.55;
          this.onNoise?.(this.pos.clone(), lerp(4, 13, loud), 'land');
          this.onLand?.(g.surface, loud);
        } else if (impact > 2.5) {
          const hard = impact > STAGGER_IMPACT;
          if (hard) this.landAct = { kind: 'stagger', t: 0, dur: STAGGER_DUR };
          this.landDip = clamp(impact * 0.012, 0.02, hard ? 0.22 : 0.12);
          this.landImpulse = clamp(impact / 10, 0.1, 1);
          this.kick(impact);
          const loud = clamp((impact - 2) / 6, 0.2, 1) * (this.crouchAmt > 0.5 && !hard ? 0.6 : 1);
          this.onNoise?.(this.pos.clone(), lerp(4, 13, loud), 'land');
          this.onLand?.(g.surface, loud);
        }
      }
      this.pos.y = g.y;
      this.vel.y = 0;
      this.grounded = true;
      this.airTime = 0;
      this.surface = g.surface;
    } else {
      // walking off a small step: snap down instead of floating
      if (wasGrounded && this.vel.y <= 0 && this.pos.y - g.y < 0.3) {
        this.eyeLag += this.pos.y - g.y;
        this.pos.y = g.y; this.vel.y = 0; this.grounded = true; this.surface = g.surface;
      } else {
        this.pos.y = newY;
        this.grounded = false;
        this.airTime += dt;
      }
    }
    // ceiling
    if (this.vel.y > 0) {
      const ceil = this.col.ceiling(this.pos.x, this.pos.z, R * 0.8, this.pos.y + 0.3);
      if (this.pos.y + this.height > ceil) { this.pos.y = ceil - this.height; this.vel.y = 0; }
    }
    this.inWater = this.grounded && this.surface === 'water';
    // into deep water (walked, jumped or fallen in): swim
    const wt = this.col.waters.length ? this.col.waterAt(this.pos.x, this.pos.z) : null;
    if (wt && this.pos.y < wt.y - FLOAT - 0.1 && this.col.ground(this.pos.x, this.pos.z, R * 0.7, this.pos.y + 0.05).y < wt.y - SWIM_DEEP) { this.startSwim(); return; }
    if (this.grounded && !wt && !this.inWater) this.lastDry.copy(this.pos);
    this.edgeHang = this.grounded && Math.hypot(this.vel.x, this.vel.z) < 3.6 && !this.landAct.kind ? this.findEdgeHang() : null;
    // in a shaft (a narrow gap with walls going on up): E braces in it. Checked a few times a second.
    if (!this.grounded || this.landAct.kind || Math.hypot(this.vel.x, this.vel.z) > 3.6) this.braceSpot = null;
    else if (this._braceTick++ % 6 === 0) this.braceSpot = this.findBrace(this.pos.y);

    // head bob & footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.hSpeed = hs;
    if (this.grounded && hs > 0.3) {
      const stride = this.crouchAmt > 0.5 ? 0.55 : hs > 3.6 ? 1.05 : 0.72;
      const prev = this.phase;
      this.phase += (hs / stride) * Math.PI * dt;
      if (Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI)) {
        const crouch = this.crouchAmt > 0.5;
        let loud = crouch ? 0.22 : hs > 3.6 ? 1 : 0.55;
        let radius = crouch ? 1.6 : hs > 3.6 ? 13 : 5.2;
        let kind = 'step';
        if (this.surface === 'water') { radius *= 1.9; loud *= 1.4; kind = 'splash'; }
        if (this.surface === 'wood') radius *= 1.2;
        this.onStep?.(this.surface, loud, this.pos);
        this.onNoise?.(this.pos.clone(), radius, kind);
      }
    }
    this.bobAmt = damp(this.bobAmt, this.grounded ? clamp(hs / WALK, 0, 1.6) : 0, 8, dt);
    // strafe lean
    const side = this.vel.x * r.x + this.vel.z * r.z;
    this.roll = damp(this.roll, -side * 0.006, 6, dt);
    this.fovKick = damp(this.fovKick, this.running && hs > 3 ? 1 : 0, 4, dt);
  }

  // ---------------- takedown: lunge in behind the guard and lock a forearm across his throat, hold him
  // through the struggle, sink down with him as he goes limp, let him slump forward onto his front, stand up.
  // The timeline t (0..1) is shared with the guard, who is positioned from here while it runs.
  startTakedown(guard) {
    const f = guard.forward();
    const r = new THREE.Vector3(-f.z, 0, f.x); // our right once we face the way he faces
    this.takedown = {
      active: true, t: 0,
      fromX: this.pos.x, fromZ: this.pos.z, fromYaw: this.yaw, fromPitch: this.pitch,
      ax: guard.pos.x, ay: guard.pos.y, az: guard.pos.z, f, r,
      toYaw: Math.atan2(-f.x, -f.z), gy0: guard.yaw, guard,
      guardPos: guard.pos.clone(), guardYaw: guard.yaw, amp: 0,
    };
    this.vel.set(0, 0, 0);
    this.crouchWanted = false;
  }
  updateTakedownCam(dt) {
    const k = this.takedown;
    k.t = Math.min(1, k.t + dt / TAKEDOWN_DUR);
    const t = k.t, T = t * TAKEDOWN_DUR;
    const grab = smoothstep(0, 0.1, t);
    const amp = k.amp = smoothstep(0.05, 0.14, t) * (1 - smoothstep(0.32, 0.6, t));
    const weak = smoothstep(0.46, 0.66, t);
    const lie = smoothstep(0.68, 0.9, t);
    const stand = smoothstep(0.86, 1.0, t);
    const { f, r } = k;
    // the two of us sway as he fights the hold; we drag him back a step
    const sway = (Math.sin(T * 5.3) * 0.6 + Math.sin(T * 8.1 + 1) * 0.4) * amp;
    const back = 0.13 * smoothstep(0.1, 0.42, t);
    const side = -0.12 + sway * 0.035;
    k.guardPos.set(k.ax - f.x * back + r.x * side, k.ay, k.az - f.z * back + r.z * side);
    k.guardYaw = k.gy0 + sway * 0.08;
    const D = 0.5 - lie * 0.06 + stand * 0.4; // step back off him as we stand up
    const tx = k.ax - f.x * (D + back) + r.x * sway * 0.02, tz = k.az - f.z * (D + back) + r.z * sway * 0.02;
    this.pos.x = lerp(k.fromX, tx, grab);
    this.pos.z = lerp(k.fromZ, tz, grab);
    // camera: lock on and shake with the struggle; once he goes limp, keep his head (then his body) in frame
    // as we sink down with him and lay him out, rather than staring at the shield on his back
    const g = k.guard;
    if (g && g.neck) {
      g.neck.getWorldPosition(_aim);
      if (lie > 0) { g.hips.getWorldPosition(_aim2); _aim.lerp(_aim2, lie * 0.5); }
      const dx = _aim.x - this.pos.x, dz = _aim.z - this.pos.z;
      const aimP = Math.atan2(_aim.y - (this.pos.y + lerp(EYE_STAND, EYE_CROUCH, this.crouchAmt)), Math.hypot(dx, dz));
      const aimY = Math.atan2(-dx, -dz);
      const a = 1 - Math.exp(-7 * dt);
      k.aimP = k.aimP === undefined ? aimP : lerp(k.aimP, aimP, a);
      k.aimY = k.aimY === undefined ? aimY : k.aimY + angleDiff(k.aimY, aimY) * a;
    }
    const follow = smoothstep(0.45, 0.7, t);
    const baseYaw = k.toYaw + (k.aimY === undefined ? 0 : angleDiff(k.toYaw, k.aimY) * follow * 0.85);
    this.yaw = k.fromYaw + angleDiff(k.fromYaw, baseYaw) * grab + sway * 0.025;
    const shake = (Math.sin(T * 31) * 0.6 + Math.sin(T * 47 + 2) * 0.4) * 0.014 * amp;
    const hold = lerp(-0.32, clamp((k.aimP ?? -0.32) - 0.04, -1.1, 0.2), follow);
    this.pitch = lerp(k.fromPitch, hold, grab) + shake;
    this.roll = sway * 0.035;
    // crouch down with him, then stand back up
    this.crouchAmt = (0.6 * weak + 0.22 * lie) * (1 - stand);
    if (t >= 1) {
      k.active = false;
      this.col.resolve(this.pos, R, this.pos.y + STEP, this.pos.y + this.height, this.extraColliders);
    }
  }

  updateCamera(dt, t) {
    const cam = this.camera;
    this.eyeLag = damp(this.eyeLag, 0, 12, dt);
    // landing dip spring
    this.landV += (-this.landDip * 120 - this.landV * 14) * dt;
    this.landDip += this.landV * dt;
    if (Math.abs(this.landDip) < 1e-4 && Math.abs(this.landV) < 1e-3) { this.landDip = 0; this.landV = 0; }
    // the landing kick: a damped spring back to level (pitch and roll)
    this.kickPV += (-this.kickP * 160 - this.kickPV * 16) * dt; this.kickP += this.kickPV * dt;
    this.kickRV += (-this.kickR * 120 - this.kickRV * 13) * dt; this.kickR += this.kickRV * dt;
    const bobY = Math.abs(Math.sin(this.phase)) * 0.045 * this.bobAmt * (this.crouchAmt > 0.5 ? 0.6 : 1) - 0.02 * this.bobAmt;
    const bobX = Math.sin(this.phase) * 0.025 * this.bobAmt;
    // swimming: the eyes just out of the water (a little bob at the surface)
    const sb = this.swimBlend, bob = this.swim.active && !this.swim.under ? Math.sin(t * 1.7) * 0.03 : 0;
    const eye = lerp(lerp(EYE_STAND, EYE_CROUCH, this.crouchAmt), EYE_SWIM + bob, sb);
    // right = (-forward.z, 0, forward.x), forward = (-sin yaw, 0, -cos yaw)
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    cam.position.set(this.pos.x + rx * bobX, this.pos.y + eye + bobY + this.eyeLag - Math.max(0, this.landDip) + Math.sin(t * 1.4) * 0.004, this.pos.z + rz * bobX);
    let pitch = this.pitch;
    if (this.climb.active) pitch -= Math.sin(Math.PI * smoothstep(0.3, 1.0, this.climb.t)) * 0.18;
    // hanging from a caught edge: looking up at it, swaying
    let hangY = 0;
    if (this.climb.active && this.climb.caught) {
      const hk = 1 - smoothstep(0, 0.35, this.climb.t);
      pitch += 0.22 * hk;
      hangY = -0.25 * hk;
    }
    // the roll: tuck, the view dips down and comes back up; the stagger: head down, a wobble
    const la = this.landAct;
    let rollY = 0, rollZ = 0;
    if (la.kind === 'roll') {
      const s = Math.sin(Math.PI * la.t);
      pitch -= 0.95 * s * s;
      rollY = -0.7 * s;
    } else if (la.kind === 'stagger') {
      const k = 1 - la.t;
      pitch -= 0.3 * k * k;
      rollY = -0.25 * k * k;
      rollZ = Math.sin(la.t * 14) * 0.05 * k;
    }
    // vaulting: the body tucks low over the wall and leans onto the planted (left) hand
    let vaultZ = 0;
    if (this.vault.active) {
      const vs = Math.sin(Math.PI * this.vault.t);
      rollY -= 0.32 * vs; pitch -= 0.24 * vs; vaultZ = 0.07 * vs;
    }
    pitch += this.kickP;
    cam.position.y += rollY + hangY;
    // kept so aimCamera() can turn the view between fixed steps with the same extra pitch and roll
    this._pitchAdd = pitch - this.pitch;
    this._rollNow = this.roll + rollZ + vaultZ + this.kickR + Math.sin(this.phase) * 0.004 * this.bobAmt;
    cam.rotation.set(pitch, this.yaw, this._rollNow, 'YXZ');
    const fov = 75 + this.fovKick * 5;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
    const cw = this.col.waters.length ? this.col.waterAt(cam.position.x, cam.position.z) : null;
    this.camUnder = !!cw && cam.position.y < cw.y;
  }

  /** Point the camera by the current yaw and pitch (the mouse may have moved since the last fixed step). */
  aimCamera() {
    const cam = this.camera;
    cam.rotation.set(this.pitch + (this._pitchAdd ?? 0), this.yaw, this._rollNow ?? 0, 'YXZ');
    cam.updateMatrixWorld(true);
  }

  animState(t) {
    return {
      t, speed: this.hSpeed, running: !!this.running, crouch: this.crouchAmt, grounded: this.grounded,
      vy: this.vel.y, phase: this.phase, lookDX: this.lastLook.dx, lookDY: this.lastLook.dy, lookRX: this.lastLook.rx || 0, lookRY: this.lastLook.ry || 0,
      vault: this.vault.active ? this.vault : null,
      climb: this.hang.active ? this.hangGrip : this.climb, hang: this.hang, brace: this.brace, interact: this.interact, takedown: this.takedown, landImpulse: this.landImpulse, landAct: this.landAct,
      swim: this.swimBlend > 0.01 ? { k: this.swimBlend, phase: this.swim.phase, speed: this.swim.speed, under: this.swim.under } : null,
    };
  }
}
