// The frame clock (AAA-ROADMAP.md, E1 and Phase 0).
//
// Azar moves in fixed steps of 1/60 s, so a jump, a run-up or a drop lands the same at any frame rate.
// The rest of the world (guards, people, fights, scripted cameras) follows the real time between frames,
// cut into pieces of at most 1/15 s, so a slow frame no longer plays in slow motion. One piece covers the
// usual slow frames on integrated graphics (50–66 ms in the bazaar), so they cost one world update as
// before; the world is the expensive part, and running it twice in a slow frame would only slow it more.
// (The old loop clamped every frame to 50 ms; the guards, people and pebbles are fine with 1/15 s: they
// ease with damp() and the pebbles test their path in four sub-steps.)
//
// Between two fixed steps the camera is drawn part-way (CameraSmoother), so movement stays smooth when
// the screen refreshes faster or more unevenly than 60 times a second. The view direction is never
// smoothed: the mouse turns the view every frame (Player.beginFrame / aimCamera).
import * as THREE from 'three';

export const STEP = 1 / 60;    // s: one fixed step of the player
const MAX_STEPS = 8;           // fixed steps in one frame at most (under 7.5 fps the player slows down)
const MAX_FRAME = 0.25;        // s: a longer gap (a hitch, a tab in the background) counts as this much
const MAX_WORLD = 1 / 15;      // s: the largest step the rest of the world takes

export class FrameClock {
  constructor() { this.acc = 0; this.last = null; this.raw = 0; }

  /** Seconds since the last frame (clamped to MAX_FRAME); `raw` keeps the unclamped ms for timing. */
  tick(now) {
    const ms = this.last === null ? 1000 / 60 : now - this.last;
    this.last = now;
    this.raw = ms;
    return Math.min(MAX_FRAME, Math.max(0, ms / 1000));
  }

  /** How many fixed steps to run for dt seconds; what is left over carries to the next frame. */
  steps(dt) {
    this.acc += dt;
    let n = Math.floor(this.acc / STEP + 1e-9);
    if (n > MAX_STEPS) { n = MAX_STEPS; this.acc = 0; } else this.acc = Math.max(0, this.acc - n * STEP);
    return n;
  }

  /** How far the frame is between the last fixed step and the next one (0..1). */
  get alpha() { return Math.min(1, this.acc / STEP); }
}

/** dt cut into equal pieces of at most MAX_WORLD seconds: { n, dt }. */
export function worldSteps(dt) {
  const n = Math.max(1, Math.ceil(dt / MAX_WORLD - 1e-6));
  return { n, dt: dt / n };
}

/**
 * Draws the camera part-way between its last two fixed-step positions. Anything else that places the
 * camera (a spawn, a reset, a scripted shot) is noticed and taken as the new starting point.
 */
export class CameraSmoother {
  constructor(camera) {
    this.cam = camera;
    this.prev = new THREE.Vector3(); this.cur = new THREE.Vector3(); this.shown = new THREE.Vector3();
    this.valid = false;
  }

  /** Call before each fixed step. */
  beforeStep() {
    if (!this.valid) { this.cur.copy(this.cam.position); this.valid = true; }
    this.prev.copy(this.cur);
  }

  /** Call after each fixed step (the step has just placed the camera). */
  afterStep() {
    this.cur.copy(this.cam.position);
    // a jump of more than 2 m in one step is a teleport (a spawn, the end of a scripted move): no sliding
    if (this.prev.distanceToSquared(this.cur) > 4) this.prev.copy(this.cur);
  }

  /** Place the camera for drawing, `alpha` of the way from the previous step to the last one. */
  place(alpha) {
    const p = this.cam.position;
    if (!this.valid || (!p.equals(this.cur) && !p.equals(this.shown))) {
      // moved by something other than a fixed step since the last frame: start again from here
      this.prev.copy(p); this.cur.copy(p); this.valid = true;
    }
    p.lerpVectors(this.prev, this.cur, alpha);
    this.shown.copy(p);
  }

  reset() { this.valid = false; }
}

/** ?slow=N (testing): spend N ms of every frame doing nothing, to check that slow frames keep real time. */
const SLOW_MS = Number(new URLSearchParams(location.search).get('slow')) || 0;
export function debugSlowFrame() {
  if (!SLOW_MS) return;
  const end = performance.now() + SLOW_MS;
  while (performance.now() < end) { /* busy wait */ }
}
