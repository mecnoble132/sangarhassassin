// The layered animator for the skinned characters (AAA-ROADMAP.md D3, Phase 5):
//   1. locomotion: idle (now and then another idle, see IDLE_VARIANTS), walk, jog and sprint blended by speed, all driven by one stride cycle so the feet
//      don't slide (the caller advances the cycle by the distance walked, see cycleLength());
//   2. upper body: a clip over whatever the legs do (talking);
//   3. additive: a flinch;
//   4. death: a clip scrubbed by the takedown timeline, over everything.
// Procedural work (arms, head, spear) goes on after update(): change bones only through turn() / set(), so
// the clip pose can be put back before the next frame (the mixer only rewrites a bone when its clip value
// changes, so a change left on a bone would pile up).
import * as THREE from 'three';
import { CLIPS, GRIPS, UPPER_ROOT, CLIP_HIP, IDLE_VARIANTS } from '../data/anims.js';

const GAITS = ['walk', 'jog', 'sprint'];
const FIGHT_LEGS = 0.5; // how much of the fighting clip's stance the legs take
const _p = new THREE.Quaternion(), _q = new THREE.Quaternion(), _v = new THREE.Vector3();
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export class Animator {
  /** `model`: a dressed body in its bind pose; `animations`: the pack's clips. */
  constructor(model, animations) {
    this.model = model;
    this.bones = {};
    model.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    model.updateWorldMatrix(true, true);
    const hipScale = model.worldToLocal(this.bones.pelvis.getWorldPosition(_v)).y / CLIP_HIP;
    const upper = new Set();
    this.bones[UPPER_ROOT].traverse((o) => upper.add(o.name));
    const clip = (name) => {
      const c = THREE.AnimationClip.findByName(animations, name);
      if (!c) throw new Error(`animator: no clip ${name}`);
      return c;
    };
    // rotations only, plus the root and hips moved to this body's height: other position tracks would undo
    // the narrowed shoulders (tools/build-bodies.mjs)
    const retarget = (c) => {
      const tracks = [];
      for (const t of c.tracks) {
        const [bone, prop] = t.name.split('.');
        if (!this.bones[bone]) continue;
        if (prop === 'quaternion') tracks.push(t);
        else if (prop === 'position' && (bone === 'root' || bone === 'pelvis')) {
          const s = t.clone(); s.values = s.values.map((x) => x * hipScale); tracks.push(s);
        }
      }
      return tracks;
    };

    this.mixer = new THREE.AnimationMixer(model);
    const action = (name, tracks, duration, mode) => {
      const a = this.mixer.clipAction(new THREE.AnimationClip(name, duration, tracks, mode));
      a.play(); a.setEffectiveWeight(0);
      a.timeScale = 0; // update() sets every clip's time itself
      return a;
    };
    this.layers = {}; // key → { duration, lower, upper }
    this.idles = ['idle', ...IDLE_VARIANTS.filter((n) => THREE.AnimationClip.findByName(animations, n))];
    for (const key of ['fightIdle', 'walk', 'jog', 'sprint', 'talk', 'death', ...this.idles]) {
      const c = clip(CLIPS[key] ?? key), tracks = retarget(c);
      const up = tracks.filter((t) => upper.has(t.name.split('.')[0]));
      const low = tracks.filter((t) => !upper.has(t.name.split('.')[0]));
      this.layers[key] = { duration: c.duration, lower: action(key + ':lower', low, c.duration), upper: action(key + ':upper', up, c.duration) };
    }
    const hit = new THREE.AnimationClip('hit', clip(CLIPS.hit).duration, retarget(clip(CLIPS.hit)).filter((t) => upper.has(t.name.split('.')[0])).map((t) => t.clone()));
    THREE.AnimationUtils.makeClipAdditive(hit);
    this.hitAction = this.mixer.clipAction(hit);
    this.hitAction.setLoop(THREE.LoopOnce, 1);

    // the finger bones' rotations in a closed hand
    this.grips = {};
    for (const [side, name] of Object.entries(GRIPS)) {
      this.grips[side] = retarget(clip(name))
        .map((t) => [t.name.split('.')[0], t])
        .filter(([b]) => /^(index|middle|ring|pinky|thumb)_0[1-3]_/.test(b) && b.endsWith(side))
        .map(([b, t]) => [this.bones[b], new THREE.Quaternion().fromArray(t.values, 0)]);
    }

    this.touched = new Map(); // bone → its clip pose [turn, place], while changed by hand
    this.measure();
    this.fight = 0; this.time = 0; this.talk = 0;
    // the idle playing (`cur`, faded in by `fade`) over the one before it; `at`: time in `cur`
    this.idle = { cur: 'idle', prev: 'idle', fade: 1, at: 0, prevAt: 0, loops: 0 };
  }

  /** Move the idle on: at the end of a plain idle's cycle, now and then another; at that one's end, back. */
  stepIdle(dt, standing) {
    const I = this.idle;
    I.at += dt; I.prevAt += dt;
    I.fade = Math.min(1, I.fade + dt / 0.8);
    if (I.fade < 1) return;
    const D = this.layers[I.cur].duration;
    let next = null;
    if (I.cur !== 'idle') { if (!standing || I.at >= D - 0.8) next = 'idle'; }
    else if (Math.floor(I.at / D) > I.loops) {
      I.loops = Math.floor(I.at / D);
      if (standing && this.idles.length > 1 && Math.random() < 0.4) next = this.idles[1 + Math.floor(Math.random() * (this.idles.length - 1))];
    }
    if (next) Object.assign(I, { prev: I.cur, prevAt: I.at, cur: next, at: 0, loops: 0, fade: 0 });
  }

  /**
   * How far each walking clip goes in one cycle on this body (from how fast the planted foot slides back),
   * and where in the clip the left foot comes down: that point is cycle 0.
   */
  measure() {
    const N = 60, foot = this.bones.ball_l;
    this.gait = {};
    for (const key of GAITS) {
      const L = this.layers[key];
      L.lower.setEffectiveWeight(1);
      const at = [];
      for (let i = 0; i < N; i++) {
        L.lower.time = (i / N) * L.duration;
        this.mixer.update(0);
        this.model.updateWorldMatrix(true, true);
        at.push(this.model.worldToLocal(foot.getWorldPosition(new THREE.Vector3())));
      }
      L.lower.setEffectiveWeight(0);
      const floor = Math.min(...at.map((p) => p.y));
      let slid = 0, time = 0, contact = 0, front = -Infinity;
      for (let i = 0; i < N; i++) {
        const a = at[i], b = at[(i + 1) % N];
        if (a.y < floor + 0.035 && b.y < floor + 0.035 && b.z < a.z) { slid += a.z - b.z; time += L.duration / N; }
        if (a.z > front) { front = a.z; contact = i / N; }
      }
      const speed = slid / Math.max(time, 1e-3);
      this.gait[key] = { speed, length: speed * L.duration, contact };
    }
  }

  /** The blend between idle and the walking clips at `speed` m/s: { idle, walk, jog, sprint }, summing to 1. */
  blend(speed) {
    const w = { idle: 0, walk: 0, jog: 0, sprint: 0 };
    const points = [['idle', 0], ['walk', this.gait.walk.speed], ['jog', this.gait.jog.speed], ['sprint', this.gait.sprint.speed]];
    let i = 0;
    while (i < points.length - 2 && speed > points[i + 1][1]) i++;
    const [a, va] = points[i], [b, vb] = points[i + 1];
    // a slow patrol is still a walk: only near standing does idle come in
    const k = i === 0 ? clamp01(speed / (vb * 0.6)) : clamp01((speed - va) / (vb - va));
    w[a] = 1 - k; w[b] = k;
    return w;
  }

  /** Metres covered by one full stride cycle (two steps) at `speed`. */
  cycleLength(speed) {
    const w = this.blend(speed);
    let sum = 0, moving = 0;
    for (const key of GAITS) { sum += w[key] * this.gait[key].length; moving += w[key]; }
    if (moving <= 0) return this.gait.walk.length;
    // part-way from idle the step is shorter by as much
    return (sum / moving) * Math.max(0.45, moving);
  }

  /** A blow lands: flinch. */
  hit() { this.hitAction.reset().setEffectiveWeight(1).play(); }

  /**
   * Pose the clips for this frame. `speed`: what the legs show (m/s); `cycle`: strides walked (whole numbers
   * are left-foot contacts); `fight`: standing ready to fight; `talk` 0…1; `death` 0…1 weight and `deathAt`
   * 0…1 through the fall.
   */
  update(dt, { speed = 0, cycle = 0, fight = false, talk = 0, death = 0, deathAt = 0 } = {}) {
    for (const [bone, [q, p]] of this.touched) { bone.quaternion.copy(q); bone.position.copy(p); }
    this.touched.clear();
    this.time += dt;
    this.fight += ((fight ? 1 : 0) - this.fight) * (1 - Math.exp(-8 * dt));

    const w = this.blend(speed), alive = 1 - death;
    const set = (key, lower, upper, time) => {
      const L = this.layers[key];
      L.lower.setEffectiveWeight(lower); L.upper.setEffectiveWeight(upper);
      L.lower.time = L.upper.time = time;
    };
    const loop = (key) => this.time % this.layers[key].duration;
    const over = talk * alive; // how much of the upper body the talk clip takes
    const base = (k) => [k * alive, k * alive * (1 - talk)];
    // the sword clip's crouch is deeper than a spearman stands: its legs only go half way
    const legs = this.fight * FIGHT_LEGS, [, upIdle] = base(w.idle * (1 - this.fight)), [, upFight] = base(w.idle * this.fight);
    this.stepIdle(dt, w.idle > 0.6 && this.fight < 0.2 && talk < 0.5);
    const I = this.idle;
    for (const key of this.idles) {
      const share = (key === I.cur ? I.fade : 0) + (key === I.prev ? 1 - I.fade : 0);
      const at = key === I.cur ? I.at : key === I.prev ? I.prevAt : 0;
      set(key, w.idle * (1 - legs) * alive * share, upIdle * share, at % this.layers[key].duration);
    }
    set('fightIdle', w.idle * legs * alive, upFight, loop('fightIdle'));
    for (const key of GAITS) {
      const t = (((cycle + this.gait[key].contact) % 1) + 1) % 1;
      set(key, ...base(w[key]), t * this.layers[key].duration);
    }
    set('talk', 0, over, loop('talk'));
    set('death', death, death, deathAt * (this.layers.death.duration - 1e-3));
    this.mixer.update(dt);
    this.model.updateWorldMatrix(true, true);
  }

  /** Close the hand on side 'r' or 'l', `k` of the way. */
  grip(side, k = 1) {
    for (const [bone, q] of this.grips[side]) { this.keep(bone); bone.quaternion.slerp(q, k); bone.updateMatrixWorld(true); }
  }

  keep(bone) { if (!this.touched.has(bone)) this.touched.set(bone, [bone.quaternion.clone(), bone.position.clone()]); }

  /** Move `bone` by `delta` (world), on top of its clip pose. */
  move(bone, delta) {
    this.keep(bone);
    bone.getWorldPosition(_v).add(delta);
    bone.position.copy(bone.parent.worldToLocal(_v));
    bone.updateMatrixWorld(true);
  }

  /** Turn `bone` by `angle` about a world axis, on top of its clip pose. */
  turn(bone, axis, angle) {
    if (!angle) return;
    this.keep(bone);
    bone.parent.getWorldQuaternion(_p);
    _q.setFromAxisAngle(axis, angle);
    bone.quaternion.premultiply(_p).premultiply(_q).premultiply(_p.invert());
    bone.updateMatrixWorld(true);
  }

  /** Give `bone` the world orientation `q`, `k` of the way there. */
  set(bone, q, k = 1) {
    this.keep(bone);
    bone.parent.getWorldQuaternion(_p);
    bone.quaternion.slerp(_p.invert().multiply(q), k);
    bone.updateMatrixWorld(true);
  }
}
