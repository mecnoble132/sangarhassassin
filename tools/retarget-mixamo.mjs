// Fits Mixamo moves onto the game's skinned bodies (AAA-ROADMAP.md Phase 5).
//
//   node tools/retarget-mixamo.mjs
//
// Reads every assets-src/characters/mixamo/<name>.fbx (Mixamo export: FBX, without skin, 30 fps) and writes
// assets-src/characters/mixamo-clips.json: one clip per file, named "mx_<name>", on the bodies' own bone names
// (the UAL skeleton of assets-src/characters/guard.glb), in the same form as the UAL clips: bone rotations plus
// the pelvis position for the pack's mannequin (hip height CLIP_HIP), which the animator scales to each body.
//
// How a bone is fitted: Mixamo's rest pose is a T-pose, the bodies' is not, so each body bone is first turned
// so it points the way its Mixamo bone points at rest (towards its child); after that it takes the Mixamo
// bone's turn away from rest, in world space. Bones with no child to aim at take their parent's correction.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { CLIP_HIP } from '../src/data/anims.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const SRC_DIR = path.join(ROOT, 'assets-src/characters/mixamo');
const BODY = path.join(ROOT, 'assets-src/characters/guard.glb');
const OUT = path.join(ROOT, 'assets-src/characters/mixamo-clips.json');
const FPS = 30;

// body bone ← Mixamo bone (without the "mixamorig" prefix)
const MAP = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head' };
for (const [s, S] of [['l', 'Left'], ['r', 'Right']]) {
  Object.assign(MAP, {
    [`clavicle_${s}`]: `${S}Shoulder`, [`upperarm_${s}`]: `${S}Arm`, [`lowerarm_${s}`]: `${S}ForeArm`, [`hand_${s}`]: `${S}Hand`,
    [`thigh_${s}`]: `${S}UpLeg`, [`calf_${s}`]: `${S}Leg`, [`foot_${s}`]: `${S}Foot`, [`ball_${s}`]: `${S}ToeBase`,
  });
  for (const [f, F] of [['thumb', 'Thumb'], ['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky']]) {
    for (let i = 1; i <= 3; i++) MAP[`${f}_0${i}_${s}`] = `${S}Hand${F}${i}`;
  }
}
// which child a bone aims at, when it has several
const AIM = { pelvis: 'spine_01', spine_03: 'neck_01', hand_l: 'middle_01_l', hand_r: 'middle_01_r' };

/** The body's skeleton, from the glb's node list (no loader needed in Node). */
function loadBody(file) {
  const b = fs.readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const objs = json.nodes.map((n) => {
    const o = new THREE.Object3D(); o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  json.nodes.forEach((n, i) => (n.children || []).forEach((c) => objs[i].add(objs[c])));
  const top = new THREE.Group();
  objs.forEach((o) => { if (!o.parent) top.add(o); });
  top.updateMatrixWorld(true);
  return top;
}

// keyframe reduction: a key goes when straight interpolation between the kept keys either side stays within
// this of every frame it replaces (quaternion components ~ half-angle radians: 0.0015 is about 0.17 degrees;
// pelvis in metres)
const QUAT_TOL = 0.0015, POS_TOL = 0.002;
function reduce(track, tol) {
  const { times, values } = track, w = values.length / times.length, n = times.length;
  const keep = [0];
  let a = 0;
  const fits = (a, b) => {
    for (let i = a + 1; i < b; i++) {
      const k = (times[i] - times[a]) / (times[b] - times[a]);
      for (let c = 0; c < w; c++) {
        const v = values[a * w + c] + (values[b * w + c] - values[a * w + c]) * k;
        if (Math.abs(v - values[i * w + c]) > tol) return false;
      }
    }
    return true;
  };
  for (let b = 2; b < n; b++) if (!fits(a, b)) { a = b - 1; keep.push(a); }
  keep.push(n - 1);
  const t = new Float32Array(keep.length), v = new Float32Array(keep.length * w);
  keep.forEach((i, j) => { t[j] = times[i]; for (let c = 0; c < w; c++) v[j * w + c] = values[i * w + c]; });
  return new track.constructor(track.name, t, v);
}

const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
const wp = (o) => o.getWorldPosition(new THREE.Vector3());

const body = loadBody(BODY);
const T = {}; body.traverse((o) => { T[o.name] = o; });
const tRestW = {}, tRestP = {};
for (const b of Object.keys(MAP)) { tRestW[b] = wq(T[b]); tRestP[b] = wp(T[b]); }
const tParentRestW = (o) => wq(o.parent);

const clips = [];
const files = fs.readdirSync(SRC_DIR).filter((f) => f.toLowerCase().endsWith('.fbx')).sort();
for (const file of files) {
  const buf = fs.readFileSync(path.join(SRC_DIR, file));
  const src = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const S = {}; src.traverse((o) => { if (o.isBone) S[o.name.replace(/^mixamorig\d*:?/, '')] = o; });
  src.updateMatrixWorld(true);
  const sRestW = {}, sRestP = {};
  for (const k of Object.values(MAP)) { sRestW[k] = wq(S[k]); sRestP[k] = wp(S[k]); }

  // facing: turn Mixamo's world about Y so its forward and left match the body's
  const fwd = (a, b) => b.clone().sub(a).setY(0).normalize();
  const sF = fwd(sRestP.LeftFoot, sRestP.LeftToeBase), tF = fwd(tRestP.foot_l, tRestP.ball_l);
  const Y = new THREE.Quaternion().setFromUnitVectors(sF, tF), Yi = Y.clone().invert();

  // each body bone's correction onto Mixamo's rest pose
  const C = {};
  T.pelvis.traverse((o) => {
    const b = o.name;
    if (!MAP[b]) return;
    const kids = o.children.filter((c) => MAP[c.name]);
    const kid = AIM[b] ? T[AIM[b]] : kids[0];
    if (!kid) { C[b] = C[o.parent.name] ? C[o.parent.name].clone() : new THREE.Quaternion(); return; }
    const dT = tRestP[kid.name].clone().sub(tRestP[b]).normalize();
    const dS = sRestP[MAP[kid.name]].clone().sub(sRestP[MAP[b]]).applyQuaternion(Y).normalize();
    C[b] = new THREE.Quaternion().setFromUnitVectors(dT, dS);
  });

  const clip = src.animations[0];
  const mixer = new THREE.AnimationMixer(src);
  mixer.clipAction(clip).play();
  const n = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const times = new Float32Array(n);
  const rot = {}; for (const b of Object.keys(MAP)) rot[b] = new Float32Array(n * 4);
  const pos = new Float32Array(n * 3);
  const sHip = sRestP.Hips.y, tHip = tRestP.pelvis.y;
  const hipScale = tHip / CLIP_HIP; // what the animator will multiply the pelvis position by
  const pelvisParentInv = tParentRestW(T.pelvis).invert();
  const W = {}, q = new THREE.Quaternion(), D = new THREE.Quaternion();

  for (let i = 0; i < n; i++) {
    const t = Math.min(clip.duration, i / FPS);
    times[i] = t;
    mixer.setTime(t);
    src.updateMatrixWorld(true);
    T.pelvis.traverse((o) => {
      const b = o.name;
      if (!MAP[b]) return;
      const s = MAP[b];
      D.copy(wq(S[s])).multiply(sRestW[s].clone().invert()); // Mixamo bone's turn from rest (its world)
      D.premultiply(Y).multiply(Yi);                          // ... in the body's world
      W[b] = D.clone().multiply(C[b]).multiply(tRestW[b]);
      const parentW = W[o.parent.name] || tParentRestW(o);
      q.copy(parentW).invert().multiply(W[b]).normalize();
      q.toArray(rot[b], i * 4);
    });
    // hips: Mixamo's move from rest, scaled to the body, in the pelvis's parent space, then to the mannequin
    const d = wp(S.Hips).sub(sRestP.Hips).applyQuaternion(Y).multiplyScalar(tHip / sHip).applyQuaternion(pelvisParentInv);
    T.pelvis.position.clone().add(d).divideScalar(hipScale).toArray(pos, i * 3);
  }
  // keep quaternions on one hemisphere so interpolation takes the short way
  for (const b of Object.keys(rot)) {
    const r = rot[b];
    for (let i = 1; i < n; i++) {
      const dot = r[i * 4] * r[i * 4 - 4] + r[i * 4 + 1] * r[i * 4 - 3] + r[i * 4 + 2] * r[i * 4 - 2] + r[i * 4 + 3] * r[i * 4 - 1];
      if (dot < 0) for (let k = 0; k < 4; k++) r[i * 4 + k] = -r[i * 4 + k];
    }
  }
  const name = 'mx_' + path.basename(file, path.extname(file)).toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const tracks = Object.keys(rot).map((b) => reduce(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, rot[b]), QUAT_TOL));
  tracks.push(reduce(new THREE.VectorKeyframeTrack('pelvis.position', times, pos), POS_TOL));
  clips.push(THREE.AnimationClip.toJSON(new THREE.AnimationClip(name, clip.duration, tracks)));
  console.log(`${name}: ${clip.duration.toFixed(2)} s, ${n} frames`);
}
// rounded to 5 decimals: about a third of the size, well under a hundredth of a degree
fs.writeFileSync(OUT, JSON.stringify(clips, (k, v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v)));
console.log(`wrote ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB, ${clips.length} clips)`);
