// The skinned guard (AAA-ROADMAP.md Phase 5): the dressed body from tools/build-garments.mjs, moved by
// anim/animator.js, answering the same calls as GuardBody (which keeps the motion state, the fight smoothing,
// the indicator and the dropped spear). Arms, head and spear are worked over the clips here: the pack has no
// spear clips. In the test room only, for now.
import * as THREE from 'three';
import { GuardBody, buildSpear, buildShield, buildSword, buildDagger, eyeMap } from './guard-body.js';
import { Animator } from '../anim/animator.js';
import { reach } from '../anim/ik.js';
import { createCloth } from '../anim/cloth.js';
import { Feet } from '../anim/feet.js';
import { loadModel, instance } from '../assets/manager.js';
import { matFromSet, shared, untextured, skinShading } from '../render/materials.js';
import { tintOver, towardDye } from '../data/palette.js';
import { wrapLight } from '../shading.js';
import { EYES, EYE_R } from '../headmesh.js';
import { OCCLUDER_LAYER } from '../lighting.js';
import { mergeStatic } from '../merge.js';
import { clamp, lerp, smoothstep, damp, angleDiff } from '../utils.js';

const GUARD_URL = new URL('../../assets-src/characters/guard.glb', import.meta.url).href;
const CLIPS_URL = new URL('../../assets-src/characters/ual1.glb', import.meta.url).href;
// Mixamo moves fitted to the same skeleton by tools/retarget-mixamo.mjs
const MX_CLIPS_URL = new URL('../../assets-src/characters/mixamo-clips.json', import.meta.url).href;

/** Fetch the guard and the clips; pass the result as opts.files. */
export async function loadSkinnedGuard() {
  const [body, clips, mx] = await Promise.all([
    loadModel(GUARD_URL), loadModel(CLIPS_URL), fetch(MX_CLIPS_URL).then((r) => r.json()),
  ]);
  return { body, animations: [...clips.gltf.animations, ...mx.map((c) => THREE.AnimationClip.parse(c))] };
}

const UP = new THREE.Vector3(0, 1, 0);
const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _fwd = new THREE.Vector3();
const _grip = new THREE.Vector3(), _axis = new THREE.Vector3(), _fingers = new THREE.Vector3(), _wrist = new THREE.Vector3();
const _pole = new THREE.Vector3(), _t = new THREE.Vector3(), _level = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qh = new THREE.Quaternion();
const _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _rot = new THREE.Vector3(), _shift = new THREE.Vector3();
const _qc = new THREE.Quaternion(), _nb = new THREE.Vector3();
const [_v1, _v2, _v3, _v4, _v5, _v6, _v7, _v8] = Array.from({ length: 8 }, () => new THREE.Vector3());
// the spear's length about the grip (guard-body.js buildSpear): butt cap to blade tip
const SPEAR_FROM = -1.04, SPEAR_TO = 1.66;
const LEFT_REACH = 0.55; // left shoulder to the middle of the fist round the shaft, the arm not quite straight

/** How far `p` lies inside a capsule a–b of radius r; `n` is set to the way out. */
function inCapsule(p, a, b, r, n) {
  _a.subVectors(b, a);
  const t = clamp(_b.subVectors(p, a).dot(_a) / Math.max(_a.lengthSq(), 1e-6), 0, 1);
  n.copy(a).addScaledVector(_a, t);
  n.subVectors(p, n);
  const d = n.length();
  if (d >= r) return 0;
  if (d < 1e-5) n.set(1, 0, 0); else n.multiplyScalar(1 / d);
  return r - d;
}

// the sculpted face as a skinned mesh of one joint: the skin shading is compiled for skinned meshes only
// (render/materials.js PARTS); its buffers shared with the sculpt, its own weights made once
const oneJoint = new WeakMap();
function skinnedRigid(geo, mat, joint) {
  let g = oneJoint.get(geo);
  if (!g) {
    g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a);
    g.setIndex(geo.index);
    const n = geo.attributes.position.count, w = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) w[i * 4] = 1;
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
    oneJoint.set(geo, g);
  }
  const m = new THREE.SkinnedMesh(g, mat);
  m.frustumCulled = false;
  joint.add(m);
  joint.updateMatrixWorld(true);
  m.bind(new THREE.Skeleton([joint]), m.matrixWorld);
  return m;
}

// A fist closed round a shaft, worked out on the bind pose (from the inverse bind matrices, so whatever pose the
// bones are left in does not matter). The shaft lies pressed into the palm just below the knuckles, square to
// the fingers; each finger then turns joint by joint, as little as it can, until the next joint lies on the
// circle round the shaft (a finger's half thickness out from the wood), so the fingers close round it from the
// far side. The thumb lies along the shaft on the near side, pointing up it, as a spear is held.
const SHAFT = 0.019, FINGER = 0.009; // the spear's radius (buildSpear), half a finger's thickness
function fist(model, B, skel, s) {
  const bind = (bone) => new THREE.Matrix4().copy(skel.boneInverses[skel.bones.indexOf(bone)]).invert();
  const at = (m) => new THREE.Vector3().setFromMatrixPosition(m);
  const bone = (name) => B[`${name}_${s}`];
  const HW = bind(bone('hand'));
  const p = (name) => at(bind(bone(name)));
  const dir = p('middle_02').sub(p('middle_01')).normalize();
  const across = p('index_01').sub(p('pinky_01'));
  let palm = new THREE.Vector3().crossVectors(across, dir).normalize();
  if (palm.dot(p('thumb_02').sub(at(HW))) < 0) palm.negate(); // the thumb lies on the palm's side
  const axis = new THREE.Vector3().crossVectors(palm, dir).normalize();
  if (axis.dot(across) < 0) axis.negate(); // its tip leaves the fist on the thumb's side
  // in the palm: the bones run mid-hand, the palm's skin about 1.3 cm under them; 1.6 cm short of the knuckles
  const centre = p('middle_01').addScaledVector(palm, 0.013 + SHAFT).addScaledVector(dir, -0.016);
  const Rf = SHAFT + FINGER;
  const off = (q) => { const d = q.clone().sub(centre); d.addScaledVector(axis, -d.dot(axis)); return d.length(); };
  const chainOf = (f) => {
    const W = ['01', '02', '03'].map((j) => bind(bone(`${f}_${j}`)));
    const leaf = model.getObjectByName(`${f}_04_leaf_${s}`);
    const tip = leaf ? leaf.position.clone().applyMatrix4(W[2]) : at(W[2]).sub(at(W[1])).multiplyScalar(0.8).add(at(W[2]));
    return { W, tip };
  };
  const turnAbout = (C, from, pivot, q) => {
    const m = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, pivot.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    for (let k = from; k < 3; k++) C.W[k].premultiply(m);
    C.tip.applyMatrix4(m);
  };
  const next = (C, j) => (j < 2 ? at(C.W[j + 1]) : C.tip.clone());
  const grips = [];
  const locals = (f, C) => {
    let parent = HW;
    for (let j = 0; j < 3; j++) {
      const q = new THREE.Quaternion();
      new THREE.Matrix4().copy(parent).invert().multiply(C.W[j]).decompose(new THREE.Vector3(), q, new THREE.Vector3());
      grips.push([bone(`${f}_0${j + 1}`), q]);
      parent = C.W[j];
    }
  };
  const _r = new THREE.Quaternion();
  for (const f of ['index', 'middle', 'ring', 'pinky']) {
    const C = chainOf(f);
    const d = at(C.W[1]).sub(at(C.W[0])).normalize(), a = new THREE.Vector3().crossVectors(d, palm).normalize();
    for (let j = 0; j < 3; j++) {
      // the least turn towards the palm that brings the next joint in to the circle (the most it can take,
      // when it never gets that close: the fingertips of a short finger)
      const piv = at(C.W[j]), q0 = next(C, j);
      let best = 0, bestErr = Infinity;
      for (let phi = 0; phi <= 2.2; phi += 0.01) {
        const q = q0.clone().sub(piv).applyQuaternion(_r.setFromAxisAngle(a, phi)).add(piv);
        const err = off(q) - Rf;
        if (err <= 0) { best = phi; break; }
        if (err < bestErr) { bestErr = err; best = phi; }
      }
      turnAbout(C, j, piv, _r.setFromAxisAngle(a, best));
    }
    locals(f, C);
  }
  // the thumb along the shaft, its tip a few centimetres up it, lying on the wood on the near side
  const T = chainOf('thumb');
  const base = at(T.W[0]), side = base.clone().sub(centre); side.addScaledVector(axis, -side.dot(axis)).normalize();
  const target = centre.clone().addScaledVector(axis, 0.055).addScaledVector(side, Rf);
  for (let it = 0; it < 16; it++) {
    for (let j = 2; j >= 0; j--) {
      const piv = at(T.W[j]), u = T.tip.clone().sub(piv).normalize(), v = target.clone().sub(piv).normalize();
      turnAbout(T, j, piv, _r.setFromUnitVectors(u, v).slerp(new THREE.Quaternion(), 0.5));
    }
  }
  // and never into the wood: a joint inside the circle is turned out round the thumb's root
  for (let j = 1; j <= 3; j++) {
    const q = j < 3 ? at(T.W[j]) : T.tip;
    const inside = Rf - off(q);
    if (inside > 0) {
      const piv = at(T.W[0]), arm = q.clone().sub(piv), out = q.clone().sub(centre); out.addScaledVector(axis, -out.dot(axis)).normalize();
      const turn = new THREE.Vector3().crossVectors(arm, out).normalize();
      turnAbout(T, 0, piv, _r.setFromAxisAngle(turn, inside / Math.max(arm.length(), 0.02)));
    }
  }
  locals('thumb', T);
  const toHand = new THREE.Matrix4().copy(HW).invert();
  return {
    grips,
    grip: centre.applyMatrix4(toHand),
    axis: axis.transformDirection(toHand),
    fingers: dir.transformDirection(toHand),
  };
}

/** The rotation whose x axis is `x` and whose y axis is as near `y` as square to it allows. */
function basis(x, y, out) {
  const X = x.clone().normalize();
  const Y = y.clone().addScaledVector(X, -y.dot(X)).normalize();
  return out.setFromRotationMatrix(_m.makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y)));
}

export class SkinnedGuardBody extends GuardBody {
  // opts: files (loadSkinnedGuard), indicator, cone (see GuardBody)
  make(T, S, opts) {
    const root = this.root = new THREE.Group();
    const model = this.model = instance(opts.files.body).scene;
    root.add(model);
    model.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.layers.enable(OCCLUDER_LAYER); } });
    this.cloth = createCloth(model); // before any clip poses the bones
    this.feet = new Feet(model);
    this.anim = new Animator(model, opts.files.animations);
    const B = this.bones = this.anim.bones;
    this.skirts = []; this.skirtRipple = false; this.softNeck = false; this.eyes = [];
    this.neck = B.neck_01; this.head = B.Head; this.hips = B.pelvis;

    // the hands closed round a shaft (fist above): the fingers' pose, where the shaft runs through the fist
    // and which way, all in the hand's own axes
    this.hands = {};
    root.updateMatrixWorld(true);
    let skel = null;
    model.traverse((o) => { if (o.isSkinnedMesh && !skel) skel = o.skeleton; });
    for (const s of ['r', 'l']) {
      const F = fist(model, B, skel, s);
      this.anim.grips[s] = F.grips;
      this.hands[s] = { hand: B[`hand_${s}`], upper: B[`upperarm_${s}`], lower: B[`lowerarm_${s}`], grip: F.grip, frame: basis(F.axis, F.fingers, new THREE.Quaternion()).invert() };
    }
    this.arms = [this.hands.l, this.hands.r];

    // a point at eye level whose axes are the character's (eyePos, things worn on the head)
    const top = this.headTop = new THREE.Object3D();
    B.Head.add(top);
    top.position.copy(B.Head.worldToLocal(B.Head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0.02))));
    top.quaternion.copy(B.Head.getWorldQuaternion(new THREE.Quaternion()).invert());

    // the city guard's materials (guard-body.js make): the same textures, light wrap and dyes, so the two read
    // as one army. The body's parts are named for them (tools/build-garments.mjs), colours in the vertices
    const cloth = (color, o) => wrapLight(matFromSet(T.clothPlain, { color: towardDye(color, 0.4), ...o }), 0.25);
    const skin = (color, normalScale, roughness, vertexColors) => skinShading(matFromSet(T.skin, { color: tintOver(color, T.skin), normalScale, roughness, vertexColors }));
    const M = this.mats = {
      wood: matFromSet(T.wood, { color: 0x5a4636, normalScale: 0.6, span: 0.6 }),
      steel: matFromSet(T.iron, { metalness: 1, color: 0xd8d4d0, roughness: 0.55 }),
      brass: matFromSet(T.brass, { metalness: 1, normalScale: 0.4 }),
      tassel: shared('guard tassel', () => untextured({ color: 0x8c1a16, roughness: 0.9 })),
      leather: matFromSet(T.leather, { color: 0x8a5a44, normalScale: 1.2, span: 0.2 }),
      scabbard: matFromSet(T.leather, { color: 0x3a1c16, normalScale: 1.0, span: 0.15 }),
      face: skin(0xb3866c, 0.5, 0.72, true),
      veil: cloth(0x56607e, { normalScale: 1.3, span: 0.3, side: THREE.DoubleSide }),
      turbanWrap: cloth(0xd88d2a, { normalScale: 1.8, span: 0.22, vertexColors: true }),
      eye: shared('guard eye', () => new THREE.MeshStandardMaterial({ map: eyeMap(), roughness: 0.12 })),
      brow: shared('guard brow', () => untextured({ color: 0x140d09, roughness: 0.95 })),
      beard: shared('guard beard', () => untextured({ color: 0x3a281b, roughness: 0.85, vertexColors: true })),
      gem: shared('guard gem', () => untextured({ color: 0x8a0a14, roughness: 0.15, metalness: 0.1, emissive: 0x200000 })),
    };
    const parts = {
      cloth: wrapLight(matFromSet(T.clothPlain, { normalScale: 1.4, span: 0.4, vertexColors: true }), 0.25),
      sash: wrapLight(matFromSet(T.clothStriped, { normalScale: 1.0, span: 0.35, vertexColors: true }), 0.25),
      leather: matFromSet(T.leather, { normalScale: 1.1, span: 0.18, vertexColors: true }),
      skin: skin(0xc0947a, 0.45, 0.8, false),
      brass: M.brass, steel: M.steel,
    };
    model.traverse((o) => { if (o.isMesh && parts[o.material.name]) o.material = parts[o.material.name]; });

    // the old guard's sculpted head, veil and turban, fitted to where the body's own eyes were; and his shield,
    // sword and katar, each on the bone that carries it (marks from tools/build-garments.mjs)
    const fit = B.Head.userData;
    // placed by the bone's inverse bind matrix: the clothes were made on the bind pose, which for some bones
    // (the head's) is not the file's rest pose
    const anchor = (bone, at, scale = 1) => {
      const o = new THREE.Object3D();
      bone.add(o);
      _m.copy(skel.boneInverses[skel.bones.indexOf(bone)]).multiply(new THREE.Matrix4().compose(at, _q.identity(), _t.setScalar(scale)));
      _m.decompose(o.position, o.quaternion, o.scale);
      return o;
    };
    const put = (g, m, parent, pos, rot, scl) => {
      const o = new THREE.Mesh(g, m);
      if (pos) o.position.set(...pos);
      if (rot) o.rotation.set(...rot);
      if (scl) o.scale.set(...scl);
      o.castShadow = o.receiveShadow = true; o.layers.enable(OCCLUDER_LAYER);
      parent.add(o);
      return o;
    };
    if (fit.head && S.guardHead) {
      const H = S.guardHead;
      const head = anchor(B.Head, new THREE.Vector3(...fit.head.at), fit.head.size);
      const face = skinnedRigid(H.head, M.face, head);
      face.castShadow = face.receiveShadow = true; face.userData.dynamic = true;
      // a beard and moustache where the city guard wears a veil: a face, not a mask (falls back to the veil)
      if (H.beard) put(H.beard, M.beard, head); else put(H.veil, M.veil, head);
      put(H.turban, M.turbanWrap, head);
      for (const b of H.brows) put(b, M.brow, head);
      const eyeG = new THREE.SphereGeometry(EYE_R, 18, 12);
      for (const e of EYES) put(eyeG, M.eye, head, e).castShadow = false;
      const sar = new THREE.Group(); sar.position.set(0, 0.1, 0.104); sar.rotation.x = -0.25; head.add(sar);
      put(new THREE.SphereGeometry(0.014, 10, 8), M.gem, sar);
      put(new THREE.TorusGeometry(0.019, 0.0035, 6, 14), M.brass, sar);
      put(new THREE.ConeGeometry(0.01, 0.11, 6), M.brass, sar, [0, 0.065, -0.012], [-0.3, 0, 0]);
      mergeStatic(head); // a draw call a material
      this.wornHead = head;
      // the eye-level point (eyePos, things worn on the head) at the sculpted head's origin, as GuardBody's
      B.Head.remove(this.headTop);
      this.headTop = anchor(B.Head, new THREE.Vector3(...fit.head.at));
    }
    if (fit.sash) {
      const [y, front, side] = fit.sash, back = fit.back;
      const shield = this.shield = anchor(B.spine_03, new THREE.Vector3(0, back[0], back[1]));
      buildShield(shield, M);
      // the sword's hips: its hilt (at x 0.236, 2 cm under them) at the sash's side; the katar in the sash
      const hips = anchor(B.pelvis, new THREE.Vector3(side - 0.226, y + 0.02, front - 0.2));
      buildSword(hips, M);
      const dagger = new THREE.Group(); // in the hips' axes, which are the character's
      dagger.position.set(-0.08 - (side - 0.226), 0, 0.2);
      hips.add(dagger);
      buildDagger(dagger, M);
      for (const g of [shield, hips]) mergeStatic(g);
    }
    model.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.layers.enable(OCCLUDER_LAYER); } });
    const spear = this.spear = new THREE.Group();
    this.tassel = buildSpear(spear, M);
    mergeStatic(spear); // a draw call a material
    spear.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.layers.enable(OCCLUDER_LAYER); } });
    this.rightHand = B.hand_r;
    this.rightHand.add(spear);
  }

  setLocomotion(speed, turnRate, dt) {
    this.speed = speed; this.turnRate = turnRate;
    // turning on the spot is done by the feet (anim/feet.js), which step on their own
    const stepSpeed = this.stepSpeed = speed;
    const prev = this.phase;
    this.phase += stepSpeed * dt / this.anim.cycleLength(stepSpeed) * Math.PI * 2;
    const stepped = (Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI) && stepSpeed > 0.45) || this.footDown;
    this.footDown = false;
    return stepped;
  }

  play(action, opts = {}) {
    if (action === 'hit') this.anim.hit();
    super.play(action, opts);
  }

  animate(dt, t) {
    this.fightAnim(dt);
    const F = this.blow, A = this.alertPose, k = this.takedownT;
    const down = this.stance === 'down';
    const death = down ? smoothstep(0.46, 0.58, k) : 0;
    const thrust = F.thrust * F.pose;
    this.root.position.copy(this.pos);
    this.root.position.y += this.hopY;
    this.root.rotation.set(0, this.yaw, 0);
    const lunge = Math.max(0, thrust) * 0.22 - F.reel * 0.12;
    this.root.position.x += Math.sin(this.yaw) * lunge;
    this.root.position.z += Math.cos(this.yaw) * lunge;

    // weight: he leans into a turn as fast as his speed asks (v·ω against gravity), forward as he speeds up,
    // back as he pulls up; pivoting at the feet, so the planted feet stay put
    const prevGait = this.gaitSpeed ?? 0;
    this.gaitSpeed = damp(prevGait, down ? 0 : this.stepSpeed ?? 0, 10, dt);
    const accel = dt > 0 ? (this.gaitSpeed - prevGait) / dt : 0;
    const alive = 1 - death, upright = down ? 0 : 1;
    const turnRate = clamp(this.turnRate ?? 0, -4, 4);
    this.roll = damp(this.roll ?? 0, clamp(-Math.atan(this.gaitSpeed * turnRate / 9.81) * 0.85, -0.2, 0.2) * upright, 6, dt);
    this.pitch = damp(this.pitch ?? 0, clamp(accel * 0.03, -0.07, 0.09) * upright, 5, dt);
    this.model.rotation.set(this.pitch, 0, this.roll);
    this.root.updateMatrixWorld(true);

    this.anim.update(dt, {
      speed: this.gaitSpeed, cycle: this.phase / (Math.PI * 2), fight: this.stance === 'fight',
      talk: this.talk ?? 0, death, deathAt: clamp((k - 0.46) / 0.54, 0, 1),
    });
    // planted feet, and steps of their own when he turns or shuffles on the spot
    if (this.feet.update(this.anim, dt, { speed: this.gaitSpeed, ground: this.root.position.y - this.hopY, k: down || this.hopY > 0.02 ? 0 : 1 })) this.footDown = true;

    // the body's own axes, for the work by hand
    _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); // (the character's +x: its left)
    const B = this.bones;
    // the chest leads a turn and the head leads the chest; breathing, deeper after running
    this.lead = damp(this.lead ?? 0, clamp(turnRate * 0.17, -0.4, 0.4) * upright, 7, dt);
    this.puff = damp(this.puff ?? 0, Math.min(1, this.gaitSpeed / 3), this.gaitSpeed > (this.puff ?? 0) * 3 ? 0.8 : 0.15, dt);
    this.breath = (this.breath ?? 0) + dt * (1.5 + this.puff * 2.2);
    const breath = Math.sin(this.breath) * (0.012 + this.puff * 0.02) * alive;
    this.anim.turn(B.spine_01, UP, this.lead * 0.25 * alive);
    this.anim.turn(B.spine_02, UP, this.lead * 0.3 * alive);
    this.anim.turn(B.spine_03, UP, this.lead * 0.25 * alive);
    this.anim.turn(B.spine_03, _right, -breath);
    // a blow rocks him back, a jab leans him in, the sweep turns him with the spear
    this.anim.turn(B.spine_02, _right, (thrust * 0.14 - F.reel * 0.22) * alive);
    this.anim.turn(B.spine_02, UP, (F.swing * 0.5 * F.pose - thrust * 0.25) * alive);
    // the head: where he is looking, ahead of the turn, steadied against the lean. The clips carry the head
    // tipped down (an idle, a walk looking at the ground); a guard keeps his eyes up, on his ground: most of
    // the clip's tilt is taken out first, half at the neck and half at the head
    _t.set(0, 0, 1).transformDirection(this.headTop.matrixWorld);
    const tilt = Math.asin(clamp(_t.y, -1, 1)) * 0.85 * upright * alive;
    this.anim.turn(B.neck_01, _right, tilt * 0.45);
    this.anim.turn(B.Head, _right, tilt * 0.55);
    this.anim.turn(B.neck_01, UP, (this.headYaw * 0.45 + this.lead * 0.35) * alive);
    this.anim.turn(B.Head, UP, (this.headYaw * 0.55 + this.lead * 0.35) * alive);
    this.anim.turn(B.Head, _right, (this.headPitch - F.reel * 0.2 + breath * 0.6 - this.pitch * 0.5) * alive);
    this.anim.turn(B.Head, _fwd, -this.roll * 0.6 * alive);

    // the chest's bob and sway in the walk, which the hands holding the spear go with
    B.spine_03.getWorldPosition(_t);
    if (!this.chestMean) this.chestMean = _t.clone();
    this.chestMean.lerp(_t, 1 - Math.exp(-3 * dt));
    if (this.chestMean.distanceToSquared(_t) > 0.25) this.chestMean.copy(_t);
    this.bob = (this.bob ?? new THREE.Vector3()).subVectors(_t, this.chestMean);

    this.poseArms(t, A, thrust, alive);
    this.cloth?.update(dt);
  }

  /** A point given in the character's own space, in the world. */
  at(x, y, z, out) { return this.root.localToWorld(out.set(x, y, z)); }

  /** Hand `s` to hold a shaft along `axis` at `grip` (world), fingers towards `fingers`, elbow to `pole`. */
  hold(s, grip, axis, fingers, pole, k) {
    const H = this.hands[s];
    basis(axis, fingers, _qh).multiply(H.frame);
    _wrist.copy(H.grip).applyQuaternion(_qh).negate().add(grip);
    reach(this.anim, H.upper, H.lower, H.hand, _wrist, pole, k);
    this.anim.set(H.hand, _qh, k);
    this.anim.grip(s, k);
  }

  poseArms(t, A, thrust, alive) {
    const F = this.blow, down = this.stance === 'down', k = this.takedownT;
    if (down) {
      // both hands to the forearm across his throat, clawing at it; then slack
      const up = smoothstep(0, 0.1, k) * (1 - smoothstep(0.34, 0.52, k));
      for (const s of ['l', 'r']) {
        const side = s === 'l' ? 1 : -1, n = Math.sin(t * (side > 0 ? 21 : 17)) * 0.025 * up;
        this.bones.neck_01.getWorldPosition(_grip).addScaledVector(_fwd, 0.11 + n).addScaledVector(_right, side * 0.05);
        _axis.copy(_right).multiplyScalar(-side);
        _pole.copy(_right).multiplyScalar(side).addScaledVector(UP, -0.8);
        this.hold(s, _grip, _axis, _level.copy(UP), _pole, up);
      }
      return;
    }
    if (!this.spearDropped) {
      // the spear's line: upright at rest, levelled at the target when alert, drawn back and driven in
      const sweep = F.swing;
      _qa.setFromEuler(_e.set(0.1, this.yaw, -0.04, 'YXZ')); // its foot out, clear of the robe
      _qb.setFromEuler(_e.set(Math.PI / 2 - 0.1 - F.coil * 0.35, this.yaw + this.headYaw * 0.3 + sweep, 0, 'YXZ'));
      const want = _qa.slerp(_qb, A);
      _axis.set(0, 1, 0).applyQuaternion(want);
      // the right hand: by the hip at rest; low and back when levelled, moving with the blow
      const x = lerp(-0.33, -0.27 - F.coil * 0.08, A);
      const y = lerp(1.03, 1.02 + F.coil * 0.22, A);
      const z = lerp(0.17, -0.06 + thrust * 0.3 - F.coil * 0.08, A);
      const turn = sweep * 0.5 * A;
      this.at(x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn), _grip);
      _grip.addScaledVector(this.bob, 0.85);
      // levelled, the spear lies along both hands: its line goes through a point the left hand can take (in
      // front of the left shoulder, no further than the arm reaches), so the left hand is always on the wood
      if (A > 0.01) {
        this.bones.upperarm_l.getWorldPosition(_p);
        _t.copy(_grip).addScaledVector(_axis, 0.42).sub(_p);
        if (_t.length() > LEFT_REACH) _t.setLength(LEFT_REACH);
        _t.add(_p).sub(_grip).normalize();
        _b.copy(_axis);
        _axis.lerp(_t, smoothstep(0.1, 0.8, A)).normalize();
        want.premultiply(_qc.setFromUnitVectors(_b, _axis));
      }
      // never through himself: the shaft is turned about the grip (and the grip moved) out of his body
      this.clearSpear(_grip, _axis, want);
      _fingers.copy(_fwd).addScaledVector(_right, 0.6);
      _pole.copy(_right).multiplyScalar(-0.7).addScaledVector(_fwd, -1).addScaledVector(UP, -0.4);
      this.hold('r', _grip, _axis, _fingers, _pole, alive);
      this.placeSpear(want, 0);
      // the left hand takes the shaft further up when levelled: on the spear where it really is, at the point
      // of it nearest his left shoulder that the arm can take without stretching
      if (A > 0.01) {
        this.rightHand.localToWorld(_t.copy(this.hands.r.grip));
        this.bones.upperarm_l.getWorldPosition(_p);
        const along = clamp(_b.subVectors(_p, _t).dot(_axis), 0.3, 0.6);
        _t.addScaledVector(_axis, along);
        _fingers.copy(_right).multiplyScalar(-1).addScaledVector(UP, -0.4);
        _pole.copy(_right).addScaledVector(UP, -0.9);
        this.hold('l', _t, _axis, _fingers, _pole, smoothstep(0.1, 0.8, A) * alive);
      }
    }
    // at the alarm drum: the left fist beats it, hard and fast
    if (this.action === 'drum') {
      const b = Math.max(0, Math.sin(t * 16.5));
      this.at(0.14, 1.12 + (1 - b) * 0.24, 0.4 - (1 - b) * 0.08, _t);
      _t.addScaledVector(this.bob, 0.85);
      _pole.copy(_right).addScaledVector(UP, -0.6);
      this.hold('l', _t, _right, _fwd, _pole, 1);
    }
  }

  /**
   * Turn the spear about `grip` (and move the grip) until no part of it is inside him: his chest and belly, his
   * head and turban, the robe's bell round his legs (with room for its swing), his shins below it and the
   * shield on his back. `axis` (the shaft's line) and `q` (the spear's turn) are changed to match.
   */
  clearSpear(grip, axis, q) {
    const B = this.bones;
    const pelvis = B.pelvis.getWorldPosition(_v1), waist = B.spine_01.getWorldPosition(_v2).y, chest = B.neck_01.getWorldPosition(_v3);
    const head = this.headTop.getWorldPosition(_v4).addScaledVector(UP, 0.05);
    const ground = this.root.position.y - this.hopY;
    const start = _v5.copy(axis);
    const depth = (p, n) => {
      let best = 0;
      const keep = (d) => { if (d > best) { best = d; n.copy(_n); } };
      keep(inCapsule(p, B.spine_01.getWorldPosition(_v6), chest, 0.2, _n));
      _n.subVectors(p, head); { const d = _n.length(); if (d < 0.17) { _n.multiplyScalar(1 / Math.max(d, 1e-5)); keep(0.17 - d); } }
      if (p.y < waist && p.y > ground + 0.12) { // the robe's bell, widening to the hem
        const t = clamp((waist - p.y) / Math.max(waist - ground - 0.2, 0.1), 0, 1), r = lerp(0.23, 0.38, t);
        _n.set(p.x - pelvis.x, 0, p.z - pelvis.z);
        const d = _n.length();
        if (d < r) { if (d < 1e-5) _n.copy(_right).negate(); else _n.multiplyScalar(1 / d); keep(r - d); }
      }
      for (const side of ['l', 'r']) keep(inCapsule(p, B[`calf_${side}`].getWorldPosition(_v6), B[`foot_${side}`].getWorldPosition(_v7), 0.08, _n));
      if (this.shield) { // the shield's dish, outwards (its -z) or past its rim
        const L = this.shield.worldToLocal(_v6.copy(p)), rad = Math.hypot(L.x, L.y);
        if (rad < 0.33 && L.z > -0.12 && L.z < 0.05) {
          const back = L.z + 0.12, rim = 0.33 - rad;
          if (back < rim) _n.set(0, 0, -1).transformDirection(this.shield.matrixWorld);
          else this.shield.localToWorld(_n.set(L.x, L.y, L.z)).sub(this.shield.getWorldPosition(_v7)).projectOnPlane(_v8.set(0, 0, 1).transformDirection(this.shield.matrixWorld)).normalize();
          keep(Math.min(back, rim));
        }
      }
      return best;
    };
    for (let it = 0; it < 6; it++) {
      let worst = 0;
      _rot.set(0, 0, 0); _shift.set(0, 0, 0);
      for (let l = SPEAR_FROM; l <= SPEAR_TO; l += 0.08) {
        _p.copy(grip).addScaledVector(axis, l);
        const d = depth(_p, _nb);
        if (d <= 0) continue;
        if (Math.abs(l) < 0.2) { if (d > _shift.length()) _shift.copy(_nb).multiplyScalar(d); continue; }
        const turn = (d + 0.01) / Math.abs(l); // a little past, so it settles clear
        if (turn > worst) { worst = turn; _rot.crossVectors(axis, _nb).normalize().multiplyScalar(Math.sign(l) * turn); }
      }
      if (_shift.lengthSq() > 0) grip.add(_shift);
      if (worst === 0) { if (_shift.lengthSq() === 0) break; continue; }
      const a = Math.min(_rot.length(), 0.35);
      axis.applyAxisAngle(_rot.normalize(), a);
    }
    // turn the spear's own frame with its line
    q.premultiply(_qc.setFromUnitVectors(start, axis));
  }

  /** The spear in the right hand's grip, pointing as `q` says (world), slid `slide` m along its own line. */
  placeSpear(q, slide) {
    const H = this.hands.r;
    this.rightHand.updateMatrixWorld(true);
    this.rightHand.localToWorld(_t.copy(H.grip)).addScaledVector(_level.set(0, 1, 0).applyQuaternion(q), slide);
    this.spear.position.copy(this.rightHand.worldToLocal(_t));
    this.spear.quaternion.copy(this.rightHand.getWorldQuaternion(_q).invert().multiply(q));
    this.tassel.rotation.set(Math.sin(this.anim.time * 3 + this.phase) * 0.15, 0, Math.sin(this.anim.time * 2.3) * 0.1);
  }

  /** Talking and pointing (people.js). `talk` plays the clip on the upper body from the next frame. */
  gesture(t, { talk = 0, point = 0, pointAt = null } = {}) {
    this.talk = talk;
    if (point > 0.01 && pointAt) {
      const a = clamp(angleDiff(this.yaw, Math.atan2(pointAt.x - this.pos.x, pointAt.z - this.pos.z)), -0.9, 0.9);
      this.at(-0.2 + Math.sin(a) * 0.55, 1.38, Math.cos(a) * 0.55, _t);
      _pole.copy(UP).negate().addScaledVector(_right, -0.4);
      reach(this.anim, this.hands.r.upper, this.hands.r.lower, this.hands.r.hand, _t, _pole, point);
    }
  }

  aim(p, { k = 1, thrust = 0, scale = 1 } = {}) {
    let pitch = Math.PI / 2 - 0.1, yaw = this.yaw + this.headYaw * 0.3;
    if (p) {
      pitch = Math.PI / 2 + clamp(Math.atan2(1.25 * scale - (p.y ?? 1), Math.hypot(p.x - this.pos.x, p.z - this.pos.z)), -0.2, 0.7);
      yaw = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    }
    _qa.setFromEuler(_e.set(lerp(0.12, pitch, k), lerp(this.yaw, yaw, k), lerp(0.05, 0, k), 'YXZ'));
    this.placeSpear(_qa, thrust * k * 0.25);
  }
}
