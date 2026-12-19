// First-person hand poses and keyed moves (AAA-ROADMAP.md D4, Phase 6 task 1).
//
// A pose is where one hand's wrist sits in camera space (right-hand convention: x right, y up, -z ahead; the
// left hand's values are mirrored by hands.js), its turn as pitch / yaw / roll, a curl per finger (index,
// middle, ring, little; 0 open .. 1 fist), the thumb { abd, opp, curl } and a finger spread.
// A move is a list of keys [{ k, R, L, ease }] over a 0..1 progress. hands.js blends the procedural result
// (idle, walk, run, bob, sway) towards the sampled move with a weight, so a keyed move never fights the
// procedural layer: it takes over where it has keys and lets go where it hasn't.
//
// Progress comes from the game's own timers wherever one exists (combat.js strike, throw and draw), so a
// blade arrives exactly when combat.js lands the blow; the keys only shape the motion around that moment.
import * as THREE from 'three';
import { lerp, smoothstep } from '../utils.js';

/** A pose (right-hand convention). curl: one number for all four fingers, or [index, middle, ring, little]. */
export function P(x, y, z, pitch, yaw, roll, curl, thumb, spread = 1) {
  return { pos: new THREE.Vector3(x, y, z), rot: [pitch, yaw, roll], curl: Array.isArray(curl) ? curl : [curl, curl, curl, curl], thumb, spread };
}
export const FIST = { abd: 0.05, opp: 0.9, curl: 0.85 };
const LOOSE = { abd: 0.25, opp: 0.35, curl: 0.3 };
const HOLD = { abd: 0.15, opp: 0.75, curl: 0.6 };     // round something small (a vial, a lamp's handle)
const FLAT = { abd: 0.55, opp: 0.05, curl: 0.1 };

export const POSES = {
  // standing at rest: the right hand low by the hip, near the dagger's hilt, fingers loosely curled; the left a
  // little further forward, half closed. Both sit at the bottom of the view, so the way ahead stays clear.
  idle: P(0.2, -0.265, -0.4, -0.06, 0.36, 1.1, [0.15, 0.21, 0.28, 0.35], LOOSE, 0.4),
  idleR: P(0.23, -0.275, -0.38, -0.35, 0.3, 0.35, [0.45, 0.55, 0.62, 0.68], { abd: 0.2, opp: 0.5, curl: 0.4 }, 0.35),
  idleL: P(0.2, -0.265, -0.42, -0.25, 0.3, 0.45, [0.35, 0.43, 0.5, 0.56], { abd: 0.25, opp: 0.4, curl: 0.3 }, 0.45),
  crouch: P(0.19, -0.255, -0.43, -0.14, 0.42, 0.95, [0.22, 0.28, 0.35, 0.42], { abd: 0.2, opp: 0.35, curl: 0.28 }, 0.4),
  // crouched and ready: both hands forward and a little open, as if to catch or push off
  crouchR: P(0.2, -0.25, -0.44, -0.12, 0.38, 1.0, [0.3, 0.36, 0.42, 0.48], { abd: 0.25, opp: 0.4, curl: 0.3 }, 0.5),
  crouchL: P(0.18, -0.245, -0.47, -0.08, 0.36, 0.95, [0.22, 0.28, 0.34, 0.4], { abd: 0.3, opp: 0.3, curl: 0.25 }, 0.6),
  run: P(0.24, -0.37, -0.2, 0.55, 0.35, 1.3, 0.85, { abd: 0.0, opp: 0.9, curl: 0.8 }),
  air: P(0.22, -0.17, -0.38, 0.35, 0.15, 0.6, 0.15, { abd: 0.6, opp: 0.0, curl: 0.1 }, 1.8),
  climb: P(0.2, -0.05, -0.5, -0.25, 0.1, 0.05, 0.3, { abd: 0.7, opp: 0.0, curl: 0.15 }, 1.4),
  reach: P(0.13, -0.08, -0.48, 1.15, 0.15, 0.2, [0.35, 0.4, 0.45, 0.5], { abd: 0.4, opp: 0.6, curl: 0.3 }),
  takeR: P(0.03, -0.12, -0.42, 0.05, 1.25, 1.75, 0.85, { abd: 0.0, opp: 0.8, curl: 0.7 }),
  takeL: P(0.13, -0.04, -0.5, 1.05, 0.3, 0.35, [0.45, 0.5, 0.55, 0.6], { abd: 0.5, opp: 0.3, curl: 0.3 }),
  // fighting (combat.js): the dagger in the right fist, the left hand open and forward to fend
  guardR: P(0.17, -0.24, -0.38, 0.25, 0.15, 0.6, 0.95, FIST, 0.3),
  guardL: P(0.2, -0.24, -0.44, 0.15, 0.35, 1.0, [0.3, 0.34, 0.38, 0.42], { abd: 0.35, opp: 0.3, curl: 0.2 }, 0.7),
  // block: the right forearm comes up across the face, blade angled out to take the spear on the flat
  blockR: P(0.06, -0.15, -0.39, 0.6, 1.0, 1.6, 0.95, FIST, 0.3),
  blockL: P(0.16, -0.22, -0.37, 1.1, 0.55, 0.4, [0.55, 0.6, 0.65, 0.7], { abd: 0.2, opp: 0.6, curl: 0.5 }, 0.5),
  windR: P(0.28, -0.1, -0.27, 0.5, -0.2, 0.9, 0.95, FIST, 0.3),
  cutR: P(-0.06, -0.22, -0.56, 0.1, 0.9, 0.5, 0.95, FIST, 0.3),
  throwBackR: P(0.24, -0.03, -0.22, 0.9, 0.1, 0.6, 0.8, { abd: 0.1, opp: 0.8, curl: 0.6 }, 0.4),
  throwOutR: P(0.12, -0.12, -0.6, -0.2, 0.2, 0.9, 0.1, { abd: 0.5, opp: 0.1, curl: 0.1 }, 1.2),

  // ---- carrying (held props, src/props/held-props.js). The prop's own grip offset lives with the prop.
  // pebbles: one in a loose right fist, showing between thumb and finger
  carryPebbleR: P(0.2, -0.255, -0.4, 0.1, 0.3, 1.0, [0.72, 0.8, 0.85, 0.88], { abd: 0.1, opp: 0.75, curl: 0.55 }, 0.3),
  // the cord: coiled over the left fist, low on the left, hanging
  carryCordL: P(0.235, -0.27, -0.41, 0.2, 0.2, 1.45, 0.92, FIST, 0.25),
  // the sleeping draught: the little bottle upright in the right fist
  carryVialR: P(0.2, -0.26, -0.39, 0.05, 0.45, 1.55, [0.78, 0.84, 0.88, 0.9], HOLD, 0.25),
  // the tray: up on the left palm at shoulder height, like a servant; the right hand easy by the hip
  carryTrayL: P(0.25, -0.17, -0.44, 0.05, 0.25, 2.9, [0.08, 0.1, 0.12, 0.15], { abd: 0.5, opp: 0.15, curl: 0.12 }, 0.9),
  // the lamp: held out in front by its ring handle in the right fist, flame forward
  carryLampR: P(0.16, -0.215, -0.43, 0.3, 0.25, 0.85, 0.9, { abd: 0.0, opp: 0.95, curl: 0.95 }, 0.3),
  // the linen: a folded stack carried on both palms, low in front
  carryLinenR: P(0.115, -0.325, -0.47, -0.05, 0.05, 2.9, [0.12, 0.14, 0.16, 0.2], FLAT, 0.6),
  carryLinenL: P(0.115, -0.325, -0.47, -0.05, 0.05, 2.9, [0.12, 0.14, 0.16, 0.2], FLAT, 0.6),
  // vaulting: the planting hand's shape (the wrist is placed on the obstacle in world space by hands.js)
  vaultPlant: P(0.15, -0.2, -0.45, -0.9, 0.1, 0.1, [0.15, 0.18, 0.22, 0.25], FLAT, 1.3),
  vaultFree: P(0.32, -0.12, -0.3, 0.6, -0.3, 0.6, [0.3, 0.36, 0.42, 0.48], LOOSE, 0.8),
};

// ---------------------------------------------------------------- keyed moves
// k: progress 0..1. A key may give R, L or both; a side with no key at that moment interpolates between
// its nearest keys. ease: 'in' | 'out' | 'inOut' (default) | 'snap' (fast out, for a strike).
const G = 'guard'; // a placeholder replaced by the current guard pose at sampling time

export const MOVES = {
  // dagger out (keyed on combat.anim.draw, 0..1): the hand drops to the sash at the right hip, closes on the
  // hilt, the blade comes up point first, then settles on guard. Sheathing runs the same keys backwards.
  draw: [
    { k: 0, R: 'idleR', L: 'idleL' },
    { k: 0.32, R: P(0.26, -0.44, -0.2, -0.6, 0.6, 1.5, 0.75, HOLD, 0.3), L: 'idleL', ease: 'in' },
    { k: 0.42, R: P(0.25, -0.43, -0.22, -0.5, 0.5, 1.5, 0.95, FIST, 0.3) },
    { k: 0.72, R: P(0.21, -0.29, -0.33, 0.55, 0.1, 0.8, 0.95, FIST, 0.3), L: P(0.2, -0.26, -0.43, 0.1, 0.35, 1.0, [0.32, 0.36, 0.4, 0.44], LOOSE, 0.7), ease: 'out' },
    { k: 1, R: G, L: G },
  ],
  // three strikes, chosen in turn (keyed on combat.anim.strike; the blow lands at HIT = 0.07 / 0.32 s)
  // forehand slash: a short pull back up and right, snapped across low to the left, recover
  slash: [
    { k: 0, R: G, L: G },
    { k: 0.1, R: P(0.29, -0.11, -0.28, 0.55, -0.25, 0.95, 0.95, FIST, 0.3), L: P(0.18, -0.22, -0.4, 0.4, 0.4, 0.9, 0.5, LOOSE, 0.6), ease: 'out' },
    { k: 0.22, R: P(0.06, -0.19, -0.55, 0.2, 0.55, 0.6, 0.97, FIST, 0.3), ease: 'snap' },
    { k: 0.38, R: P(-0.12, -0.27, -0.5, -0.05, 1.05, 0.45, 0.97, FIST, 0.3), L: P(0.24, -0.27, -0.33, 0.2, 0.45, 1.1, 0.45, LOOSE, 0.6), ease: 'out' },
    { k: 0.55, R: P(-0.08, -0.27, -0.48, 0.0, 0.95, 0.5, 0.95, FIST, 0.3) },
    { k: 1, R: G, L: G },
  ],
  // backhand: wound across the chest to the left, whipped out to the right
  backhand: [
    { k: 0, R: G, L: G },
    { k: 0.1, R: P(-0.02, -0.15, -0.32, 0.45, 1.25, 1.9, 0.95, FIST, 0.3), L: P(0.22, -0.26, -0.36, 0.3, 0.45, 1.0, 0.5, LOOSE, 0.6), ease: 'out' },
    { k: 0.22, R: P(0.12, -0.2, -0.56, 0.15, 0.1, 0.35, 0.97, FIST, 0.3), ease: 'snap' },
    { k: 0.38, R: P(0.34, -0.25, -0.45, 0.0, -0.35, 0.7, 0.97, FIST, 0.3), L: P(0.2, -0.23, -0.43, 0.2, 0.35, 1.0, 0.4, LOOSE, 0.7), ease: 'out' },
    { k: 0.55, R: P(0.31, -0.25, -0.44, 0.05, -0.25, 0.7, 0.95, FIST, 0.3) },
    { k: 1, R: G, L: G },
  ],
  // thrust: drawn back by the ribs, driven straight in, held a beat, pulled out
  thrust: [
    { k: 0, R: G, L: G },
    { k: 0.11, R: P(0.21, -0.26, -0.27, 0.05, -0.95, 0.3, 0.97, FIST, 0.3), L: P(0.17, -0.2, -0.47, 0.25, 0.3, 0.9, 0.35, LOOSE, 0.8), ease: 'out' },
    { k: 0.22, R: P(0.07, -0.18, -0.62, 0.0, -1.2, 0.2, 0.98, FIST, 0.3), ease: 'snap' },
    { k: 0.4, R: P(0.08, -0.185, -0.6, 0.03, -1.15, 0.2, 0.98, FIST, 0.3), L: P(0.21, -0.25, -0.38, 0.2, 0.4, 1.0, 0.45, LOOSE, 0.6) },
    { k: 0.6, R: P(0.15, -0.23, -0.44, 0.15, -0.4, 0.6, 0.95, FIST, 0.3), ease: 'out' },
    { k: 1, R: G, L: G },
  ],
  // pebble throw (keyed on combat.anim.throwK; the stone leaves the hand at 0.45): weigh it, wind back past the
  // ear, whip forward, fingers open on release, follow through low; the left hand points the way
  throw: [
    { k: 0, R: 'carryPebbleR', L: 'idleL' },
    { k: 0.16, R: P(0.26, -0.01, -0.2, 0.95, 0.05, 0.6, 0.78, { abd: 0.1, opp: 0.8, curl: 0.6 }, 0.4), L: P(0.12, -0.15, -0.55, 0.5, 0.15, 0.4, [0.05, 0.45, 0.6, 0.65], { abd: 0.3, opp: 0.3, curl: 0.4 }, 0.6), ease: 'out' },
    { k: 0.3, R: P(0.25, -0.02, -0.24, 0.85, 0.08, 0.6, 0.8, { abd: 0.1, opp: 0.8, curl: 0.6 }, 0.4) },
    { k: 0.45, R: P(0.13, -0.11, -0.58, -0.15, 0.2, 0.9, 0.12, { abd: 0.5, opp: 0.1, curl: 0.1 }, 1.2), ease: 'snap' },
    { k: 0.62, R: P(0.02, -0.25, -0.55, -0.4, 0.45, 0.9, 0.25, { abd: 0.4, opp: 0.2, curl: 0.2 }, 0.9), L: P(0.2, -0.27, -0.38, 0.1, 0.35, 1.0, 0.4, LOOSE, 0.5), ease: 'out' },
    { k: 1, R: 'carryPebbleR', L: 'idleL' },
  ],
  // pouring the sleeping draught (keyed on the interaction's own timer): reach, tip, shake the last drops, back
  pour: [
    { k: 0, R: 'carryVialR' },
    { k: 0.3, R: P(0.08, -0.16, -0.5, 0.15, 0.4, 1.6, [0.78, 0.84, 0.88, 0.9], HOLD, 0.25), ease: 'out' },
    { k: 0.45, R: P(0.07, -0.15, -0.51, 0.15, 0.3, 3.0, [0.78, 0.84, 0.88, 0.9], HOLD, 0.25) },
    { k: 0.62, R: P(0.07, -0.16, -0.51, 0.2, 0.3, 3.1, [0.78, 0.84, 0.88, 0.9], HOLD, 0.25) },
    { k: 0.7, R: P(0.07, -0.14, -0.51, 0.1, 0.3, 2.95, [0.78, 0.84, 0.88, 0.9], HOLD, 0.25) },
    { k: 1, R: 'carryVialR' },
  ],
};
// the strike moves, taken in this order (a run of the same swing reads mechanical)
export const STRIKES = ['slash', 'backhand', 'slash', 'thrust'];

const EASE = {
  in: (x) => x * x,
  out: (x) => 1 - (1 - x) * (1 - x),
  inOut: (x) => smoothstep(0, 1, x),
  snap: (x) => 1 - Math.pow(1 - x, 3),
};

function resolve(ref, guard) {
  if (ref === G) return guard;
  return typeof ref === 'string' ? POSES[ref] : ref;
}

/** The pose of one side ('R' | 'L') of a move at progress k, into out. guard: the pose 'guard' stands for. */
export function sampleMove(move, side, k, guard, out, blend) {
  let a = null, b = null;
  for (const key of move) {
    if (!key[side]) continue;
    if (key.k <= k) a = key;
    if (key.k >= k) { b = key; break; }
  }
  if (!a && !b) return null;
  if (!a) a = b; if (!b) b = a;
  const pa = resolve(a[side], guard), pb = resolve(b[side], guard);
  const span = b.k - a.k;
  const x = span > 1e-6 ? (k - a.k) / span : 1;
  return blend(out, pa, pb, (EASE[b.ease || 'inOut'])(x));
}

/** Plain lerp between two poses (exported for tools and tests). */
export function lerpPose(out, a, b, t) {
  out.pos.lerpVectors(a.pos, b.pos, t);
  for (let i = 0; i < 3; i++) out.rot[i] = lerp(a.rot[i], b.rot[i], t);
  for (let i = 0; i < 4; i++) out.curl[i] = lerp(a.curl[i], b.curl[i], t);
  out.thumb = { abd: lerp(a.thumb.abd, b.thumb.abd, t), opp: lerp(a.thumb.opp, b.thumb.opp, t), curl: lerp(a.thumb.curl, b.thumb.curl, t) };
  out.spread = lerp(a.spread, b.spread, t);
  return out;
}
