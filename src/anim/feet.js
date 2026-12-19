// Planted feet for the skinned characters (AAA-ROADMAP.md Phase 5: "no foot sliding"). Over the clips:
//   - a foot that the clip puts on the ground is pinned where it came down (at the ball, so the heel still
//     rolls up), and the leg reaches it (two-bone IK); it keeps the way it pointed while the body turns;
//   - standing or shuffling, a pinned foot that the body has left behind or turned away from takes a step of
//     its own (lifted in an arc), one foot at a time: turning on the spot is done with the feet;
//   - the hips drop a little if a leg can't otherwise reach.
//   const feet = new Feet(model)   with the model in its bind pose (before the animator poses it)
//   feet.update(anim, dt, { speed, ground, k })   after the clips and the hips' own changes; k 0…1 fades it
//   returns true on the frame a step of its own comes down (a footstep sound)
import * as THREE from 'three';
import { reach } from './ik.js';

const UP = new THREE.Vector3(0, 1, 0);
const STEP_TIME = 0.26;   // seconds a step of its own takes
const STEP_LIFT = 0.07;   // how high the foot comes up in it
const DRIFT = 0.15;       // m the foot may lag the clip's foot (standing) before it steps
const TWIST = 0.55;       // rad it may stay turned from the body
const LET_GO = 0.32;      // m before a pinned foot is let go while walking (it would drag the leg)
const CLEAR = 0.04;       // m a swinging ball is kept above its flat height (fitted clips can scuff the toe)

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _pole = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qy = new THREE.Quaternion();
const smooth = (x) => x * x * (3 - 2 * x);
/** The heading of a direction on the ground. */
const heading = (v) => Math.atan2(v.x, v.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Feet {
  constructor(model) {
    const B = {};
    model.traverse((o) => { if (o.isBone) B[o.name] = o; });
    model.updateWorldMatrix(true, true);
    const at = (b) => b.getWorldPosition(new THREE.Vector3());
    this.legs = ['l', 'r'].map((s) => {
      const thigh = B[`thigh_${s}`], calf = B[`calf_${s}`], foot = B[`foot_${s}`], ball = B[`ball_${s}`];
      return {
        thigh, calf, foot, ball,
        reach: at(thigh).distanceTo(at(calf)) + at(calf).distanceTo(at(foot)),
        rest: at(ball).y - model.getWorldPosition(new THREE.Vector3()).y, // the ball's height when flat
        pinned: false, w: 0,
        at: new THREE.Vector3(), yaw: 0,           // where the ball is pinned, and the foot's heading there
        step: null,                                // { from, t } while stepping on its own
        ballNow: new THREE.Vector3(), ankleNow: new THREE.Vector3(), turnNow: new THREE.Quaternion(), yawNow: 0,
        local: new THREE.Vector3(), swing: 0,      // the ball in the body's own space, and how fast it goes forward
        lift: 0,                                   // m the swinging foot is raised to clear the ground
      };
    });
    this.drop = 0;
  }

  /** Let go of both feet (after a jump cut). */
  reset() { for (const L of this.legs) { L.pinned = false; L.w = 0; L.step = null; } this.drop = 0; }

  update(anim, dt, { speed = 0, ground = 0, k = 1 } = {}) {
    const model = anim.model;
    let landed = false;
    // the clip's feet, before anything is done to them
    for (const L of this.legs) {
      L.ball.getWorldPosition(L.ballNow);
      L.foot.getWorldPosition(L.ankleNow);
      L.foot.getWorldQuaternion(L.turnNow);
      L.yawNow = heading(_a.subVectors(L.ballNow, L.ankleNow));
      // forward speed of the clip's foot against the body: a foot in its stance goes back, a swinging one forward
      model.worldToLocal(_a.copy(L.ballNow));
      if (dt > 0) L.swing = (_a.z - L.local.z) / dt;
      L.local.copy(_a);
    }
    const walking = speed > 0.45;
    for (const [i, L] of this.legs.entries()) {
      const other = this.legs[1 - i];
      // walking, a foot only lands on its way back under the body: some clips (Mixamo's walk) carry the toe
      // within a few centimetres of the ground as it swings through, which would otherwise pin it mid-step
      const down = L.ballNow.y - ground < L.rest + (walking ? 0.03 : 0.06) && !(walking && L.swing > 0.25);
      const far = L.pinned && Math.hypot(L.ballNow.x - L.at.x, L.ballNow.z - L.at.z) > 1; // moved by hand
      if (k <= 0.01 || far) { L.pinned = false; L.step = null; if (far) L.w = 0; }
      else if (!L.pinned && down && !L.step) {
        L.pinned = true;
        L.at.copy(L.ballNow).setY(ground + L.rest);
        L.yaw = L.yawNow;
      } else if (L.pinned && !L.step) {
        const drift = Math.hypot(L.ballNow.x - L.at.x, L.ballNow.z - L.at.z), twist = Math.abs(wrap(L.yawNow - L.yaw));
        if (walking) {
          if (!down || drift > LET_GO) L.pinned = false; // the clip lifts it: let it swing
        } else if ((drift > DRIFT || twist > TWIST) && !other.step) {
          // a step of its own: the further it has to go, the sooner (the worse one goes first)
          const worse = Math.max(drift / DRIFT, twist / TWIST);
          const theirs = other.pinned ? Math.max(Math.hypot(other.ballNow.x - other.at.x, other.ballNow.z - other.at.z) / DRIFT, Math.abs(wrap(other.yawNow - other.yaw)) / TWIST) : 0;
          if (worse >= theirs) L.step = { from: L.at.clone(), yaw: L.yaw, t: 0 };
        }
      }
      if (L.step) {
        L.step.t += dt / STEP_TIME;
        if (L.step.t >= 1 || walking) {
          L.step = null;
          L.at.copy(L.ballNow).setY(ground + L.rest);
          L.yaw = L.yawNow;
          landed = !walking;
        } else {
          const s = smooth(L.step.t);
          L.at.lerpVectors(L.step.from, _a.copy(L.ballNow).setY(ground + L.rest), s);
          L.at.y += Math.sin(Math.PI * L.step.t) * STEP_LIFT;
          L.yaw = L.step.yaw + wrap(L.yawNow - L.step.yaw) * s;
        }
      }
      L.w += ((L.pinned ? k : 0) - L.w) * (1 - Math.exp(-(L.pinned ? 30 : 12) * dt));
      // a foot swinging forward low is lifted clear of the ground, fading in and out over a few frames
      const low = walking && !L.pinned && L.swing > 0.25 ? Math.max(0, ground + L.rest + CLEAR - L.ballNow.y) : 0;
      L.lift += (low * k - L.lift) * (1 - Math.exp(-25 * dt));
    }

    // the hips come down if a pinned foot is out of reach
    let need = 0;
    const targets = this.legs.map((L) => {
      _qy.setFromAxisAngle(UP, wrap(L.yaw - L.yawNow) * L.w);
      const ball = _b.copy(L.ballNow).lerp(L.at, L.w);
      // the ankle stays where the clip has it from the ball (the heel rolls), turned with the foot
      const ankle = ball.clone().add(_c.subVectors(L.ankleNow, L.ballNow).applyQuaternion(_qy));
      ankle.y += L.lift * (1 - L.w);
      need = Math.max(need, L.thigh.getWorldPosition(_a).distanceTo(ankle) - L.reach * 0.985);
      return { ankle, turn: _q.copy(_qy).multiply(L.turnNow).clone() };
    });
    this.drop += (Math.min(0.12, Math.max(0, need)) - this.drop) * (1 - Math.exp(-14 * dt));
    if (this.drop > 1e-4) anim.move(anim.bones.pelvis, _a.set(0, -this.drop, 0));

    for (const [i, L] of this.legs.entries()) {
      if (L.w < 0.005 && L.lift < 0.002) continue;
      const { ankle, turn } = targets[i];
      // the knee goes where the clip had it
      L.calf.getWorldPosition(_a);
      _pole.copy(_a).sub(_b.copy(L.thigh.getWorldPosition(_b)).lerp(L.ankleNow, 0.5));
      if (_pole.lengthSq() < 1e-6) _pole.set(Math.sin(model.rotation.y), 0, Math.cos(model.rotation.y));
      reach(anim, L.thigh, L.calf, L.foot, ankle, _pole.normalize(), 1);
      anim.set(L.foot, turn, 1);
    }
    return landed;
  }
}
