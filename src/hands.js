// First-person arms: jointed fingers, cloth sleeves, leather bracers, two-bone IK, procedural animation.
// Everything lives on HANDS_LAYER and is rendered in a separate pass so it never clips into walls.
import * as THREE from 'three';
import { SkinnedHand } from './handmesh.js';
import { HANDS_LAYER } from './lighting.js';
import { matFromSet, skinShading, sharedNail, untextured } from './render/materials.js';
import { PALETTE, tintOver } from './data/palette.js';
import { mergeStatic } from './merge.js';
import { clamp, lerp, smoothstep, noise2 } from './utils.js';
import { POSES, MOVES, STRIKES, sampleMove } from './data/hand-poses.js';
import { buildHeldProps } from './props/held-props.js';

const UPPER = 0.29, FORE = 0.27;

function setLayer(obj) {
  obj.traverse((o) => { o.layers.set(HANDS_LAYER); if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; } });
}

// Lathe-based limb piece with elliptical cross-section and optional cloth folds.
function limbLathe(profile, segs, folds = 0, seed = 0) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    if (folds > 0) {
      const f = 1 + folds * (Math.sin(a * 5 + y * 70 + seed) * 0.6 + noise2(a * 2 + seed, y * 30, 9) * 0.8);
      x *= f; z *= f;
    }
    p.setXYZ(i, x * 1.18, y, z * 0.9);
    uv.setXY(i, uv.getX(i) * 0.33, y);
  }
  g.computeVertexNormals();
  return g;
}

class Arm {
  constructor(side, mats, root) {
    this.s = side; // +1 right, -1 left
    this.shoulder = new THREE.Vector3(0.2 * side, -0.27, 0.13);
    // upper arm (sleeve)
    this.upper = new THREE.Group();
    const sleeveU = new THREE.Mesh(limbLathe([[0.064, -0.02], [0.068, 0.08], [0.066, 0.2], [0.062, 0.3]], 18, 0.05, side * 3), mats.sleeve);
    this.upper.add(sleeveU);
    root.add(this.upper);
    // forearm: skin, sleeve bunch at elbow, leather bracer with laces and studs
    this.fore = new THREE.Group();
    const arm = new THREE.Mesh(limbLathe([[0.044, -0.02], [0.047, 0.05], [0.042, 0.13], [0.036, 0.2], [0.031, 0.236]], 16), mats.armSkin);
    this.fore.add(arm);
    const elbowCloth = new THREE.Mesh(new THREE.SphereGeometry(0.066, 14, 10), mats.sleeve);
    elbowCloth.scale.set(1.15, 1.0, 0.95);
    this.fore.add(elbowCloth);
    const bunch = new THREE.Mesh(limbLathe([[0.066, -0.03], [0.068, 0.02], [0.062, 0.06], [0.056, 0.095], [0.05, 0.11]], 18, 0.09, side * 7), mats.sleeve);
    this.fore.add(bunch);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 6, 18), mats.sleeve);
    cuff.rotation.x = Math.PI / 2; cuff.position.y = 0.108; cuff.scale.set(1.1, 0.9, 1);
    this.fore.add(cuff);
    const bracer = new THREE.Mesh(limbLathe([[0.0505, 0.118], [0.0535, 0.124], [0.0505, 0.13], [0.046, 0.17], [0.039, 0.215], [0.0395, 0.228], [0.0365, 0.236], [0.034, 0.238]], 18), mats.leather);
    this.fore.add(bracer);
    // lacing on the back of the forearm (local +z)
    const bracerR = (y) => 0.0505 - (y - 0.13) * 0.1353;
    const lace = new THREE.BoxGeometry(0.03, 0.0035, 0.003);
    for (let k = 0; k < 6; k++) {
      const y = 0.137 + k * 0.0155;
      for (const sgn of [-1, 1]) {
        const l = new THREE.Mesh(lace, mats.lace);
        l.position.set(0, y, bracerR(y) * 0.9 + 0.0014);
        l.rotation.set(-0.12, 0, sgn * 0.55);
        this.fore.add(l);
      }
    }
    for (const y of [0.147, 0.205]) {
      const r = bracerR(y) + 0.0016;
      const strap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 4, 24), mats.lace);
      strap.scale.set(r * 1.18, r * 0.9, 0.08);
      strap.rotation.x = Math.PI / 2;
      strap.position.y = y;
      this.fore.add(strap);
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 6), mats.brass);
      stud.position.set(0.018 * side, y, r * 0.9 * 0.97); stud.scale.z = 0.6;
      this.fore.add(stud);
    }
    root.add(this.fore);
    // hand: one skinned mesh driven by the hand bones and a forearm bone at the wrist
    this.hand = new SkinnedHand(mats.handAssets, mats.skin, mats.nail);
    this.fore.add(this.hand.forearm);
    this.hand.forearm.position.set(0, FORE, 0);
    root.add(this.hand.root);
    if (side < 0) {
      this.hand.root.scale.x = -1; this.hand.forearm.scale.x = -1;
      const mirror = new THREE.Group(); mirror.scale.x = -1; // keeps the mirrored mesh's faces the right way round
      mirror.add(this.hand.mesh); root.add(mirror);
    } else root.add(this.hand.mesh);
  }

  // Solve two-bone IK from shoulder to wrist; place meshes.
  solve(wrist, handQuat) {
    const S = this.shoulder.clone();
    const d = new THREE.Vector3().subVectors(wrist, S);
    let dist = d.length();
    const maxR = (UPPER + FORE) * 0.995;
    // a long reach (hanging, shimmying): the shoulder blade slides out after the hand before the arm falls short
    if (this.stretch > 0 && dist > maxR) {
      const out = Math.min(dist - maxR, this.stretch);
      S.addScaledVector(d, out / dist); d.subVectors(wrist, S); dist = d.length();
    }
    if (dist > maxR) { d.multiplyScalar(maxR / dist); dist = maxR; wrist.copy(S).add(d); }
    const dir = d.clone().normalize();
    const cosA = clamp((UPPER * UPPER + dist * dist - FORE * FORE) / (2 * UPPER * dist), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    const pole = this.pole ? this.pole.clone() : new THREE.Vector3(this.s * 0.75, -1, 0.35);
    const perp = pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const elbow = S.clone().addScaledVector(dir, UPPER * cosA).addScaledVector(perp, UPPER * sinA);
    // dorsal direction of the hand drives forearm twist
    const dorsal = new THREE.Vector3(0, 0, 1).applyQuaternion(handQuat);
    placeAlong(this.upper, S, elbow, dorsal);
    placeAlong(this.fore, elbow, wrist, dorsal);
    this.hand.root.position.copy(wrist);
    this.hand.root.quaternion.copy(handQuat);
  }
}

const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _mb = new THREE.Matrix4();
function placeAlong(obj, a, b, up) {
  _by.subVectors(b, a).normalize();
  _bz.copy(up).addScaledVector(_by, -up.dot(_by));
  if (_bz.lengthSq() < 1e-6) _bz.set(0, 0, 1);
  _bz.normalize();
  _bx.crossVectors(_by, _bz).normalize();
  _mb.makeBasis(_bx, _by, _bz);
  obj.position.copy(a);
  obj.quaternion.setFromRotationMatrix(_mb);
}

// hanging from an edge: how the hand sits on the top, fixed to the wall (not the view). With rot [0, 0, 0]
// the hand lies palm down with the fingers pointing straight at the wall (the hand model's fingers run along
// +Y, the palm faces -Z; BASE_Q turns that flat and forward); yaw turns the fingers in a little, as hands do.
// Pitch, yaw, roll as in P below, for the right hand (the left is mirrored). Exported to tune live.
export const HANG_ROT = [0, 0.3, 0];
export const HANG = { refPitch: 0, curls: [0.2, 0.2, 0.22, 0.25], thumb: { abd: 0.35, opp: 0.2, curl: 0.25 }, spread: 1.1, shX: 0.19, shY: -0.14, shZ: 0.05, stretch: 0.16 }; // shoulders while hanging: body frame (x right, y up, -z to the wall)
const _bodyQ = new THREE.Quaternion(), _camQi = new THREE.Quaternion(), _sh = new THREE.Vector3(), _pl = new THREE.Vector3();
const _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _he = new THREE.Euler();
// bracing in a shaft: the palm on the wall (fwd: the fingers lean forward), the wrist
// this far below the palm's middle and out from the stone; shoulders in the body's frame like the hang
export const BRACE = { fwd: 0.35, wristDown: 0.075, palm: 0.028, curls: [0.08, 0.08, 0.1, 0.12], thumb: { abd: 0.55, opp: 0.0, curl: 0.1 }, spread: 1.2, shX: 0.2, shY: -0.22, shZ: 0.02, stretch: 0.12 };
const _bw = new THREE.Vector3(), _bX = new THREE.Vector3(), _bY = new THREE.Vector3(), _bZ = new THREE.Vector3(), _bm = new THREE.Matrix4();

function blendPose(out, a, b, t) {
  out.pos.lerpVectors(a.pos, b.pos, t);
  for (let i = 0; i < 3; i++) out.rot[i] = lerp(a.rot[i], b.rot[i], t);
  for (let i = 0; i < 4; i++) out.curl[i] = lerp(a.curl[i], b.curl[i], t);
  out.thumb = { abd: lerp(a.thumb.abd, b.thumb.abd, t), opp: lerp(a.thumb.opp, b.thumb.opp, t), curl: lerp(a.thumb.curl, b.thumb.curl, t) };
  out.spread = lerp(a.spread, b.spread, t);
  return out;
}
function clonePose(p) { return { pos: p.pos.clone(), rot: [...p.rot], curl: [...p.curl], thumb: { ...p.thumb }, spread: p.spread }; }

const _n = new THREE.Vector3(), _h = new THREE.Vector3(), _gf = new THREE.Vector3(), _t = new THREE.Vector3();
const BASE_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const _qy = new THREE.Quaternion(), _qx = new THREE.Quaternion(), _qz = new THREE.Quaternion();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
function poseQuat(rot, side, out) {
  const [pitch, yaw, roll] = rot;
  _qy.setFromAxisAngle(AY, yaw * side);
  _qx.setFromAxisAngle(AX, pitch);
  _qz.setFromAxisAngle(AZ, -roll * side);
  return out.copy(_qy).multiply(_qx).multiply(_qz).multiply(BASE_Q);
}

// which hand holds which tool, in which pose (data/hand-poses.js)
const CARRY = {
  pebbles: { R: 'carryPebbleR' },
  cord: { L: 'carryCordL' },
  sleeping_draught: { R: 'carryVialR' },
  tray: { L: 'carryTrayL' },
  lamp: { R: 'carryLampR' },
  linen: { R: 'carryLinenR', L: 'carryLinenL' },
};

export class Hands {
  constructor(camera, T, handAssets) {
    this.camera = camera;
    const skinTex = T.skin;
    const mats = {
      skin: skinShading(matFromSet(skinTex, { color: tintOver(PALETTE.skinAzar, skinTex), // skin.azar (A15 #1)
        normalScale: 0.45, vertexColors: true, roughness: 0.9 })),
      armSkin: matFromSet(skinTex, { color: tintOver(PALETTE.skinAzar, skinTex), normalScale: 0.5 }),
      nail: sharedNail(),
      handAssets,
      sleeve: matFromSet(T.clothPlain, { color: 0x5a6484, normalScale: 1.6, span: 0.35, side: THREE.DoubleSide }),
      leather: matFromSet(T.leather, { normalScale: 1.4, span: 0.12 }),
      lace: untextured({ color: 0x2e1d12, roughness: 0.8 }),
      brass: matFromSet(T.brass, { metalness: 1, normalScale: 0.3 }),
    };
    this.mats = mats;
    this.root = new THREE.Group();
    camera.add(this.root);
    this.right = new Arm(1, mats, this.root);
    this.left = new Arm(-1, mats, this.root);
    mergeStatic(this.root);
    // held props (src/props/held-props.js): the khanjar and whatever tool is in hand, each on its hand
    this.props = buildHeldProps(T, mats);
    for (const pr of Object.values(this.props)) {
      const h = pr.userData.hand;
      (h === 'R' ? this.right.hand.root : h === 'L' ? this.left.hand.root : this.root).add(pr);
      pr.visible = false;
    }
    this.dagger = this.props.dagger;
    setLayer(this.root);
    this.belt = null;
    this.shownId = null;     // the tool prop in hand now
    this.targetId = undefined; // the tool the belt says is selected (undefined: not read yet)
    this.swapT = -1;         // 0..1 while changing tools: the hands dip out of view, the prop changes, they come up
    this.carryW = 0;
    this.busyW = 0;          // hands taken up by a climb, a hang, a swim, a vault or a takedown: props away
    this.strikeMove = 'slash'; this.strikeN = 0; this.lastStrike = -1;
    this.cur = { R: clonePose(POSES.idleR), L: clonePose(POSES.idleL) };
    this.sway = new THREE.Vector2();
    this.swayV = new THREE.Vector2();
    this.tmpQ = new THREE.Quaternion();
    this.curQ = { R: new THREE.Quaternion(), L: new THREE.Quaternion() };
    poseQuat(POSES.idleR.rot, 1, this.curQ.R); poseQuat(POSES.idleL.rot, -1, this.curQ.L);
    this.runBlend = 0; this.crouchBlend = 0; this.airBlend = 0;
    this.land = 0;
  }

  /** The tool belt (inventory.js): its selected tool is shown in hand. */
  bindBelt(belt) { this.belt = belt; }

  /** Which tool prop the hands should hold, and how changing, stowing and busy hands move it. */
  updateProps(dt, st) {
    const held = this.belt?.held;
    const want = held && this.props[held.id] && held.id !== 'dagger' ? held.id : null;
    if (this.targetId === undefined) { this.targetId = this.shownId = want; } // the first frame: no swap
    if (want !== this.targetId) { this.targetId = want; this.swapT = this.shownId === null && this.busyW > 0.5 ? 0.45 : 0; }
    if (this.swapT >= 0) {
      const before = this.swapT;
      this.swapT += dt / 0.42;
      if (before < 0.45 && this.swapT >= 0.45) this.shownId = this.targetId; // out of view: change it
      if (this.swapT >= 1) this.swapT = -1;
    }
    const busy = !!((st.climb && st.climb.active) || (st.hang && st.hang.active) || (st.brace && st.brace.active) || st.swim || (st.takedown && st.takedown.active) || (st.vault && st.vault.active));
    const wasBusy = this.busyW > 0.5;
    this.busyW = busy ? 1 : Math.max(0, this.busyW - dt * 6);
    if (wasBusy && !busy && this.shownId && this.swapT < 0) this.swapT = 0.45; // hands free again: bring the prop up
    const cb = st.combat;
    const fighting = !!(cb && cb.draw > 0.35);
    const throwing = !!(cb && cb.throwK >= 0);
    const show = this.shownId && !busy && !fighting;
    const carry = show ? 1 : 0;
    this.carryW = lerp(this.carryW, carry, 1 - Math.exp(-10 * dt));
    for (const [id, pr] of Object.entries(this.props)) {
      if (id === 'dagger') continue;
      let vis = !!show && id === this.shownId; // a real boolean: three only hides on visible === false
      if (id === 'pebbles' && throwing && cb.throwK > 0.42) vis = false; // gone: it left the hand
      pr.visible = vis;
      if (vis) pr.userData.update?.(st.t, dt, this.camera);
    }
  }

  // st: { speed, running, crouch, grounded, vy, phase, lookDX, lookDY, climb, interact, takedown, t, landImpulse }
  update(dt, st) {
    const t = st.t;
    this.runBlend = lerp(this.runBlend, st.running && st.grounded ? 1 : 0, 1 - Math.exp(-8 * dt));
    this.crouchBlend = lerp(this.crouchBlend, st.crouch, 1 - Math.exp(-8 * dt));
    this.airBlend = lerp(this.airBlend, st.grounded ? 0 : 1, 1 - Math.exp(-6 * dt));
    if (st.landImpulse) this.land = Math.min(1, this.land + st.landImpulse);
    this.land = Math.max(0, this.land - dt * 3);

    // look sway: the hands trail a little behind the view when you turn, then settle back. Two smoothing
    // stages instead of a spring, so they never wobble, and frame-to-frame mouse noise is filtered out.
    const rx = clamp(-(st.lookRX || 0) * 0.006, -0.025, 0.025), ry = clamp((st.lookRY || 0) * 0.006, -0.018, 0.018);
    const a1 = 1 - Math.exp(-10 * dt), a2 = 1 - Math.exp(-8 * dt);
    this.swayV.x = lerp(this.swayV.x, rx, a1); this.swayV.y = lerp(this.swayV.y, ry, a1);
    this.sway.x = lerp(this.sway.x, this.swayV.x, a2); this.sway.y = lerp(this.sway.y, this.swayV.y, a2);

    const targets = {};
    this.updateProps(dt, st);
    this.dagger.visible = !!(st.combat && st.combat.draw > 0.38 && st.combat.throwK < 0);
    // a new strike: take the next swing in the list (slash, backhand, slash, thrust ...)
    const sk = st.combat ? st.combat.strike : -1;
    if (sk >= 0 && (this.lastStrike < 0 || sk < this.lastStrike)) this.strikeMove = STRIKES[this.strikeN++ % STRIKES.length];
    this.lastStrike = sk;
    const carryPose = CARRY[this.shownId] || null;
    const dip = this.swapT >= 0 ? Math.sin(Math.PI * this.swapT) : 0;
    for (const side of ['R', 'L']) {
      const s = side === 'R' ? 1 : -1;
      const p = clonePose(side === 'R' ? POSES.idleR : POSES.idleL);
      blendPose(p, p, side === 'R' ? POSES.crouchR : POSES.crouchL, this.crouchBlend);
      // carrying a prop: this hand holds it (it keeps the carry pose crouched or running: no arm pump)
      const cp = carryPose && carryPose[side];
      const cw = cp ? this.carryW : 0;
      if (cw > 0.001) blendPose(p, p, POSES[cp], cw);
      blendPose(p, p, POSES.run, this.runBlend * (1 - cw));
      blendPose(p, p, POSES.air, this.airBlend * 0.8 * (1 - cw * 0.7));
      // walking / running cycle
      const ph = st.phase;
      const mv = clamp(st.speed / 2.6, 0, 1.5);
      const swing = Math.sin(ph + (s > 0 ? 0 : Math.PI));
      const rb = this.runBlend * (1 - cw);
      if (rb > 0.01) {
        // arms pump low at the sides, below the bottom of the view, so nothing blocks the way ahead
        p.pos.z += swing * 0.07 * rb;
        p.pos.y += Math.max(0, -swing) * 0.07 * rb;
        p.pos.x -= Math.max(0, -swing) * 0.03 * rb;
        p.rot[0] += swing * 0.3 * rb;
      }
      // a carried prop jogs with the stride instead (a tray rides up and down, a lamp swings a little)
      if (cw > 0.01) { p.pos.y += Math.abs(Math.sin(ph)) * 0.012 * this.runBlend * cw; p.rot[2] += swing * 0.04 * mv * cw; }
      p.pos.y += Math.sin(ph * 2) * 0.005 * mv * (1 - this.runBlend) + Math.sin(t * 1.2 + s) * 0.0015;
      p.pos.x += Math.sin(ph) * 0.005 * mv * (1 - this.runBlend);
      p.pos.z += swing * 0.012 * mv * (1 - this.runBlend);
      p.curl = p.curl.map((c, i) => c + Math.sin(t * 0.6 + i * 0.7 + s) * 0.02);
      // landing dip
      p.pos.y -= this.land * 0.05;
      // sway: the hands trail the turn and roll with it a little; falling, they float up, rising, they sink
      p.pos.x += this.sway.x * (s > 0 ? 1 : -1) * 1.0;
      p.pos.y += this.sway.y;
      p.rot[2] += this.sway.x * 1.6;
      p.pos.y += clamp(-(st.vy || 0) * 0.005, -0.03, 0.035) * this.airBlend;
      // changing tools: down out of view and back up
      if (dip > 0) { p.pos.y -= 0.2 * dip; p.pos.z += 0.06 * dip; p.rot[0] -= 0.5 * dip; }

      // ---- fighting (combat.js): dagger out, block, a strike, a throw; a blow knocks the hands down. Keyed
      // moves (data/hand-poses.js) on combat.js's own timers: the draw, three strikes in turn, the throw.
      const cb = st.combat;
      if (cb && (cb.draw > 0.001 || cb.throwK >= 0 || cb.hit > 0)) {
        const R = side === 'R';
        const gp = clonePose(R ? POSES.guardR : POSES.guardL);
        if (cb.block > 0) blendPose(gp, gp, R ? POSES.blockR : POSES.blockL, smoothstep(0, 1, cb.block));
        let fp = gp;
        if (cb.strike >= 0) fp = sampleMove(MOVES[this.strikeMove], side, cb.strike, gp, clonePose(gp), blendPose) || gp;
        fp.pos.y -= cb.hit * 0.08; fp.pos.z += cb.hit * 0.06;          // knocked down and back by a blow
        fp.pos.z += cb.recoil * 0.05; fp.pos.x += cb.recoil * 0.02 * s; // jarred by steel on steel
        if (cb.draw > 0.001) {
          // the draw: down to the sash, the hilt, the blade up, on guard (backwards to sheathe)
          const dp = cb.draw < 0.999 ? sampleMove(MOVES.draw, side, cb.draw, fp, clonePose(fp), blendPose) : fp;
          blendPose(p, p, dp || fp, smoothstep(0, 0.12, cb.draw));
        }
        if (cb.throwK >= 0) {
          const k = cb.throwK, tp = sampleMove(MOVES.throw, side, k, p, clonePose(p), blendPose);
          if (tp) blendPose(p, p, tp, smoothstep(0, 0.08, k) * (1 - smoothstep(0.85, 1, k)));
        }
      }

      // ---- swimming: a breaststroke. The hands shoot forward together, sweep out and back, come in under
      // the chin and go again; resting, they scull slowly in front. (x: outwards for this hand)
      if (st.swim) {
        const sw = st.swim, ph = sw.phase % 1, effort = clamp(sw.speed / 1.4, 0, 1);
        let x, y, z;
        if (ph < 0.3) { const k = smoothstep(0, 1, ph / 0.3); x = lerp(0.07, 0.1, k); y = lerp(-0.2, -0.1, k); z = lerp(-0.3, -0.62, k); }           // reach forward
        else if (ph < 0.65) { const k = smoothstep(0, 1, (ph - 0.3) / 0.35); x = lerp(0.1, 0.42, k); y = lerp(-0.1, -0.2, k); z = lerp(-0.62, -0.34, k); } // sweep out
        else { const k = smoothstep(0, 1, (ph - 0.65) / 0.35); x = lerp(0.42, 0.07, k); y = lerp(-0.2, -0.2, k) - Math.sin(Math.PI * k) * 0.08; z = lerp(-0.34, -0.3, k); } // in under the chin
        // resting: a slow scull in front instead
        const rx = 0.22 + Math.sin(t * 1.3) * 0.06, ry = -0.24, rz = -0.36;
        x = lerp(rx, x, effort); y = lerp(ry, y, effort); z = lerp(rz, z, effort);
        p.pos.x = lerp(p.pos.x, x, sw.k); p.pos.y = lerp(p.pos.y, y, sw.k); p.pos.z = lerp(p.pos.z, z, sw.k);
        p.curl = p.curl.map((c) => lerp(c, 0.12, sw.k)); // flat hands, fingers together
      }

      // ---- climbing: hands plant on the ledge in world space, stay while body rises, then push
      if (st.climb && st.climb.active) {
        const c = st.climb;
        const g = c.grip[side === 'R' ? 1 : 0];
        const local = this.camera.worldToLocal(g.clone());
        if (s < 0) local.x = -local.x;
        const reach = c.fromHang ? 1 : smoothstep(0.0, 0.18, c.t); // from a hang the hands are already there
        const release = smoothstep(0.62, 0.95, c.t);
        const cp = clonePose(POSES.climb);
        cp.pos.copy(local);
        const wallYaw = st.hang && st.hang.active ? st.hang.wallYaw : c.yaw;
        if (wallYaw !== undefined) {
          // world-fixed (hanging and climbing): palm flat on the top, fingers towards the wall, brought into
          // the camera's frame, so they never dip into the edge (the edge occluder would hide them)
          poseQuat(HANG_ROT, s, _hq);
          _hq2.setFromEuler(_he.set(HANG.refPitch, wallYaw, 0, 'YXZ')).multiply(_hq);
          cp.q = this.camera.quaternion.clone().invert().multiply(_hq2);
        }
        cp.curl = cp.curl.map(() => lerp(0.15, 0.55, smoothstep(0.12, 0.25, c.t)));
        // hanging: palm flat on the top, fingers out along it, the tips pressing down a little
        if (cp.q) { cp.curl = [...HANG.curls]; cp.thumb = { ...HANG.thumb }; cp.spread = HANG.spread; }
        // push phase: palms press down onto the top
        if (c.t > 0.5) { cp.rot[0] = lerp(-0.25, -0.9, smoothstep(0.5, 0.75, c.t)); cp.curl = cp.curl.map(() => lerp(0.55, 0.15, smoothstep(0.5, 0.7, c.t))); }
        // hanging and shimmying: a hand lifted off the edge opens as it moves, then grips again
        const lift = c.lift ? c.lift[side === 'R' ? 1 : 0] : 0;
        if (lift > 0) cp.curl = cp.curl.map((v) => lerp(v, 0.12, lift));
        blendPose(p, p, cp, reach * (1 - release));
        if (cp.q) p.q = cp.q;
      }
      // ---- bracing in a shaft: palms flat on the walls either side, fingers up, pressed in world space; a
      // hand reaching up comes off the stone and slides up it
      if (st.brace && st.brace.active) {
        const b = st.brace, i = side === 'R' ? 1 : 0;
        const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
        _bw.set(-fz * s, 0, fx * s);                                      // towards this hand's wall
        _bZ.copy(_bw).negate();                                           // the palm (-Z) faces the wall
        _bY.set(fx * BRACE.fwd, 1, fz * BRACE.fwd).normalize();
        _bY.addScaledVector(_bZ, -_bY.dot(_bZ)).normalize();
        _bX.crossVectors(_bY, _bZ);
        _bm.makeBasis(_bX, _bY, _bZ);
        _hq2.setFromRotationMatrix(_bm);
        const wrist = _t.copy(b.grip[i]).addScaledVector(_bY, -BRACE.wristDown).addScaledVector(_bZ, BRACE.palm);
        const local = this.camera.worldToLocal(wrist.clone());
        if (s < 0) local.x = -local.x;
        const bp = clonePose(POSES.climb);
        bp.pos.copy(local);
        bp.q = this.camera.quaternion.clone().invert().multiply(_hq2);
        const lift = b.lift ? b.lift[i] : 0;
        bp.curl = BRACE.curls.map((v) => lerp(v, 0.3, lift)); bp.thumb = { ...BRACE.thumb }; bp.spread = BRACE.spread;
        blendPose(p, p, bp, 1);
        p.q = bp.q;
      }
      // ---- interacting (right hand reaches and smothers / lights the torch)
      if (side === 'R' && st.interact && st.interact.active && this.shownId === 'sleeping_draught') {
        const it = st.interact, pp = sampleMove(MOVES.pour, 'R', it.t, p, clonePose(p), blendPose);
        if (pp) blendPose(p, p, pp, smoothstep(0, 0.15, it.t) * (1 - smoothstep(0.85, 1, it.t)));
      } else if (side === 'R' && st.interact && st.interact.active) {
        const it = st.interact;
        const k = smoothstep(0, 0.35, it.t) * (1 - smoothstep(0.65, 1.0, it.t));
        const rp = clonePose(POSES.reach);
        const local = this.camera.worldToLocal(it.target.clone());
        const len = local.length();
        if (len > 0.5) local.multiplyScalar(0.5 / len);
        rp.pos.lerp(local, 0.6);
        const close = smoothstep(0.35, 0.55, it.t);
        rp.curl = rp.curl.map((c) => lerp(c, 0.85, close));
        rp.thumb.curl = lerp(0.3, 0.8, close);
        blendPose(p, p, rp, k);
      }
      // ---- vaulting a low wall at a run: the left palm plants on its top (world-fixed, like a climb grip) and
      // takes the weight as the body swings over; the right arm flies up and out for balance
      if (st.vault && st.vault.active) {
        const v = st.vault, k = smoothstep(0, 0.14, v.t) * (1 - smoothstep(0.5, 0.78, v.t));
        if (side === 'L') {
          // the wall's top is far below the eye line as you go over, so the palm can't sit on it in world space
          // and still be seen: it presses down at the bottom of the view and slides back under you instead
          const vp = clonePose(POSES.vaultPlant), u = smoothstep(0.12, 0.62, v.t);
          vp.pos.z = lerp(-0.47, -0.2, u); vp.pos.y = lerp(-0.22, -0.34, u); vp.rot[0] = lerp(-0.7, -1.2, u);
          blendPose(p, p, vp, k);
        } else blendPose(p, p, POSES.vaultFree, k * 0.9);
      }
      // ---- takedown: right forearm across his throat, left palm pressing the back of his head.
      // Targets come from the guard's own neck and head, so the hold stays on him as he sinks down.
      if (st.takedown && st.takedown.active && st.takedown.guard) {
        const tk = st.takedown, g = tk.guard;
        const k = smoothstep(0, 0.09, tk.t) * (1 - smoothstep(0.74, 0.88, tk.t));
        g.neck.getWorldPosition(_n); (g.headTop ?? g.head).getWorldPosition(_h);
        _gf.set(Math.sin(g.yaw), 0, Math.cos(g.yaw));
        const tp = clonePose(side === 'R' ? POSES.takeR : POSES.takeL);
        const amp = tk.amp || 0;
        const jit = Math.sin(t * 27 + s) * 0.012 * amp;
        if (side === 'R') {
          _t.copy(_n).lerp(_h, 0.42).addScaledVector(_gf, 0.05);
          const L = this.camera.worldToLocal(_t);
          tp.pos.set(L.x - 0.07 + jit, L.y - 0.012 + jit * 0.6, L.z - 0.015);
        } else {
          _t.copy(_h).addScaledVector(_gf, -0.1); _t.y -= 0.035;
          const L = this.camera.worldToLocal(_t);
          tp.pos.set(-L.x + 0.015 - jit, L.y + 0.0 + jit * 0.5, L.z + 0.01);
        }
        // squeeze: fingers tighten and relax with the struggle
        if (side === 'R') tp.curl = tp.curl.map((c) => c + Math.sin(t * 9) * 0.04 * amp);
        blendPose(p, p, tp, k);
      }
      targets[side] = p;
    }

    // during the hold the shoulders lean in so the arms can reach round him
    const lean = st.takedown && st.takedown.active ? smoothstep(0, 0.09, st.takedown.t) * (1 - smoothstep(0.74, 0.88, st.takedown.t)) : 0;
    // hanging from an edge: the arms go up over the head, so the shoulders rise beside the ears and come
    // forward to the wall (the body hangs below them); that is what lets the hands reach the top from a low hang
    const hangK = 1 - Math.exp(-8 * dt);
    this.hangBlend = lerp(this.hangBlend ?? 0, st.hang && st.hang.active ? 1 : 0, hangK);
    const hb = Math.max(this.hangBlend, this.braceBlend ?? 0);
    const kb = (this.braceBlend ?? 0) / Math.max(1e-3, (this.braceBlend ?? 0) + this.hangBlend); // 1: the brace's shoulders
    // the shoulders belong to the body, which faces the wall: when you turn your head while hanging they stay
    // put (in the camera's frame they swing the other way), so the arms never sweep through the view
    const braced = !!(st.brace && st.brace.active);
    this.braceBlend = lerp(this.braceBlend ?? 0, braced ? 1 : 0, hangK);
    const hy = st.hang && st.hang.wallYaw !== undefined ? st.hang.wallYaw : braced ? st.brace.yaw : null;
    if (hy !== null) { this.hangYaw = hy; }
    if (hb > 0.001 && this.hangYaw !== undefined) {
      _bodyQ.setFromAxisAngle(AY, this.hangYaw);
      _camQi.copy(this.camera.quaternion).invert().multiply(_bodyQ); // body frame -> camera frame
    }
    for (const arm of [this.right, this.left]) {
      arm.shoulder.set(0.2 * arm.s, -0.27 + 0.03 * lean, 0.13 - 0.11 * lean);
      arm.pole = null;
      arm.stretch = lerp(HANG.stretch, BRACE.stretch, kb) * hb;
      if (hb > 0.001 && this.hangYaw !== undefined) {
        _sh.set(lerp(HANG.shX, BRACE.shX, kb) * arm.s, lerp(HANG.shY, BRACE.shY, kb), lerp(HANG.shZ, BRACE.shZ, kb)).applyQuaternion(_camQi);
        arm.shoulder.lerp(_sh, hb);
        // elbows: out and down (bracing, the arms bent out to the walls), or towards the wall (hanging)
        _pl.set(arm.s * 0.75, -1, 0.35).lerp(_sh.set(arm.s * (1 + kb * 0.3), -0.25 - kb * 0.75, 0.5 - kb * 0.3).applyQuaternion(_camQi), hb);
        arm.pole = _pl.clone();
      }
    }

    // smooth towards targets, solve IK
    const kPos = 1 - Math.exp(-14 * dt);
    for (const side of ['R', 'L']) {
      const s = side === 'R' ? 1 : -1;
      const cur = this.cur[side], tgt = targets[side];
      const fast = (st.hang && st.hang.active) || (st.brace && st.brace.active) || (st.vault && st.vault.active) ? 3 : (st.climb && st.climb.active) ? 1.8 : st.combat && (st.combat.strike >= 0 || st.combat.hit > 0.5) ? 3 : 1; // hanging: keep up with quick shimmy steps
      blendPose(cur, cur, tgt, Math.min(1, kPos * fast));
      if (tgt.q) this.tmpQ.copy(tgt.q); else poseQuat(tgt.rot, s, this.tmpQ);
      this.curQ[side].slerp(this.tmpQ, Math.min(1, kPos * fast));
      const arm = s > 0 ? this.right : this.left;
      const wrist = cur.pos.clone();
      wrist.x *= s;
      arm.solve(wrist, this.curQ[side]);
      arm.hand.pose(cur.curl, cur.thumb, cur.spread);
    }
  }
}
