// A sculpted, skinned human hand built entirely in code. One continuous skin surface (palm, fingers, thumb,
// webbing, wrist) is sculpted from blended primitives in a relaxed rest pose, then bound to 17 bones:
// forearm, hand, three per finger and three for the thumb. Fingernails are separate glossy plates fitted
// to the fingertips. Used for the player's first-person hands and the guard's hands.
import * as THREE from '../node_modules/three/build/three.module.js'; // a path, not 'three': this also runs in the sculpt worker, which has no import map (Vite maps it back to 'three')
import { Seg, Ell, RBox, smin, polygonize, paint, skinWeights } from './sdfmesh.js';
import { clamp } from './utils.js';

// right hand: thumb towards -x, fingers +y, back of the hand +z. Lengths: proximal, middle, distal.
export const FINGERS = [
  { x: -0.0265, y: 0.093, len: [0.044, 0.026, 0.021], r: 0.0087, spread: 0.09 },
  { x: -0.0085, y: 0.097, len: [0.048, 0.029, 0.022], r: 0.0091, spread: 0.0 },
  { x: 0.0098, y: 0.094, len: [0.045, 0.028, 0.021], r: 0.0086, spread: -0.07 },
  { x: 0.0268, y: 0.087, len: [0.036, 0.021, 0.019], r: 0.0075, spread: -0.16 },
];
const THUMB = { base: [-0.029, 0.017, -0.009], len: [0.044, 0.032, 0.027] };

export function makeHandBones() {
  const forearm = new THREE.Bone(); forearm.name = 'forearm';
  const root = new THREE.Bone(); root.name = 'hand';
  const fingers = FINGERS.map((f, i) => {
    const b0 = new THREE.Bone(); b0.position.set(f.x, f.y, 0.001); root.add(b0);
    const b1 = new THREE.Bone(); b1.position.y = f.len[0]; b0.add(b1);
    const b2 = new THREE.Bone(); b2.position.y = f.len[1]; b1.add(b2);
    b0.name = `f${i}a`; b1.name = `f${i}b`; b2.name = `f${i}c`;
    return { joints: [b0, b1, b2], def: f };
  });
  const t0 = new THREE.Bone(); t0.position.set(...THUMB.base); root.add(t0);
  const t1 = new THREE.Bone(); t1.position.y = THUMB.len[0]; t0.add(t1);
  const t2 = new THREE.Bone(); t2.position.y = THUMB.len[1]; t1.add(t2);
  const thumb = [t0, t1, t2];
  const list = [forearm, root, ...fingers.flatMap((f) => f.joints), ...thumb];
  return { forearm, root, fingers, thumb, list };
}

// curls[4] in 0..1, thumb {abd, opp, curl}, spread scalar (same convention as before)
export function poseHand(h, curls, thumb, spread = 1) {
  h.fingers.forEach((f, i) => {
    const c = curls[i];
    // fingers further from the index curl a touch more (natural cascade)
    f.joints[0].rotation.set(-(0.1 + c * 1.45), 0, f.def.spread * spread * (1 - c * 0.6));
    f.joints[1].rotation.set(-(0.1 + c * 1.7), 0, 0);
    f.joints[2].rotation.set(-(0.06 + c * 1.0 + Math.max(0, c - 0.6) * 0.3), 0, 0);
  });
  h.thumb[0].rotation.set(-0.35 - thumb.opp * 0.45, thumb.opp * 0.7, 0.72 + thumb.abd * 0.45 - thumb.opp * 0.25);
  h.thumb[1].rotation.set(-(0.08 + thumb.curl * 0.6), 0, 0);
  h.thumb[2].rotation.set(-(0.08 + thumb.curl * 0.95), 0, 0);
}
const REST = { curls: [0.1, 0.11, 0.12, 0.13], thumb: { abd: 0.45, opp: 0.15, curl: 0.1 }, spread: 2.1 };

// ------------------------------------------------------------------ sculpt
function sculpt() {
  const h = makeHandBones();
  const tmp = new THREE.Group();
  tmp.add(h.root, h.forearm);
  poseHand(h, REST.curls, REST.thumb, REST.spread);
  tmp.updateMatrixWorld(true);
  const W = (b, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(b.matrixWorld);
  const Q = (b) => b.getWorldQuaternion(new THREE.Quaternion());
  const dorsal = (b) => new THREE.Vector3(0, 0, 1).transformDirection(b.matrixWorld);
  const owner = h.list.map(() => []);
  const bi = (b) => h.list.indexOf(b);
  const own = (b, p) => { owner[bi(b)].push(p); return p; };
  const joints = []; // for colouring: { p, dir, r, kind }

  // ---- fingers
  const fingerShapes = h.fingers.map((f) => {
    const [j0, j1, j2] = f.joints, r = f.def.r, L = f.def.len;
    const P0 = W(j0, 0, 0, 0), P1 = W(j1, 0, 0, 0), P2 = W(j2, 0, 0, 0), P3 = W(j2, 0, L[2] - r * 0.62, 0);
    const rr = [r, r * 0.94, r * 0.87, r * 0.8];
    const prims = [];
    const segOpt = (b) => ({ sx: 1.1, sz: 0.86, up: dorsal(b) });
    prims.push(own(j0, new Seg(P0, P1, rr[0], rr[1], segOpt(j0))));
    prims.push(own(j1, new Seg(P1, P2, rr[1], rr[2], segOpt(j1))));
    prims.push(own(j2, new Seg(P2, P3, rr[2], rr[3], segOpt(j2))));
    // fleshy pads on the palm side of each phalanx; the fingertip pulp is the largest
    prims.push(own(j0, new Ell(W(j0, 0, L[0] * 0.5, -r * 0.34), [r * 0.82, L[0] * 0.34, r * 0.54], Q(j0))));
    prims.push(own(j1, new Ell(W(j1, 0, L[1] * 0.5, -r * 0.32), [r * 0.8, L[1] * 0.34, r * 0.52], Q(j1))));
    prims.push(own(j2, new Ell(W(j2, 0, L[2] * 0.56, -r * 0.26), [r * 0.86, L[2] * 0.4, r * 0.62], Q(j2))));
    // joint knuckles on the back of the finger
    prims.push(own(j0, new Ell(W(j0, 0, L[0] - r * 0.15, r * 0.2), [r * 0.88, r * 0.7, r * 0.64], Q(j0))));
    prims.push(own(j1, new Ell(W(j1, 0, L[1] - r * 0.12, r * 0.16), [r * 0.8, r * 0.6, r * 0.56], Q(j1))));
    const d1 = new THREE.Vector3().subVectors(P1, P0).normalize();
    const d2 = new THREE.Vector3().subVectors(P2, P1).normalize();
    const d3 = new THREE.Vector3().subVectors(P3, P2).normalize();
    joints.push({ p: P0.clone().addScaledVector(d1, 0.019), dir: d1, r, kind: 'base', b: j0 });
    joints.push({ p: P1, dir: d1.clone().add(d2).normalize(), r, kind: 'pip', b: j0 });
    joints.push({ p: P2, dir: d2.clone().add(d3).normalize(), r: r * 0.9, kind: 'dip', b: j1 });
    joints.push({ p: P3, dir: d3, r: r * 0.8, kind: 'tip', b: j2 });
    joints.push({ p: P0, dir: d1, r, kind: 'mcp', b: j0 });
    return { prims, k: 0.0032, bound: new Seg(P0, P3, r + 0.012, r + 0.012) };
  });

  // ---- palm, wrist and forearm stub
  const palmBox = new RBox([0, 0.048, -0.0006], [0.0355, 0.043, 0.0088], 0.0068);
  const palm = { d: (x, y, z) => { const w = 1 - 0.17 * clamp((0.075 - y) / 0.075, 0, 1); return palmBox.d(x / w, y, z + 2.2 * x * x) * w; } };
  const dorsalZ = (x) => 0.0082 - 2.2 * x * x;
  const vein = (pts, r) => pts.slice(1).map((p, i) => [own(h.root, new Seg([pts[i][0], pts[i][1], dorsalZ(pts[i][0]) - 0.0004], [p[0], p[1], dorsalZ(p[0]) - 0.0004], r, r)), 0.0025]);
  const palmParts = [
    [own(h.root, palm), 0],
    [own(h.root, new Ell([0.0255, 0.036, -0.0082], [0.0135, 0.034, 0.0096], [0, 0, 0.08])), 0.01], // hypothenar
    ...FINGERS.map((f) => [own(h.root, new Ell([f.x, f.y - 0.011, -0.0086], [0.0115, 0.0105, 0.0066])), 0.006]),
    ...FINGERS.map((f) => [own(h.root, new Ell([f.x, f.y - 0.003, 0.0036], [f.r * 1.15, f.r * 1.2, f.r * 0.95])), 0.005]),
    // extensor tendons: barely raised, fanning from the wrist to each knuckle
    ...FINGERS.map((f) => [own(h.root, new Seg([f.x * 0.35, 0.018, dorsalZ(f.x * 0.35) - 0.0013], [f.x, f.y - 0.008, dorsalZ(f.x) - 0.0011], 0.0021, 0.0019)), 0.006]),
    // veins on the back of the hand
    ...vein([[-0.006, -0.008], [-0.009, 0.015], [-0.014, 0.04], [-0.02, 0.07]], 0.00105),
    ...vein([[0.012, -0.008], [0.014, 0.02], [0.016, 0.046], [0.019, 0.07]], 0.001),
    ...vein([[0.0, 0.03], [0.006, 0.042], [0.016, 0.046]], 0.0008),
    [own(h.root, new Ell([0, -0.003, -0.0008], [0.0285, 0.027, 0.0195])), 0.014], // wrist
    [own(h.root, new Ell([-0.031, 0.052, 0.0004], [0.0098, 0.02, 0.0064], [0, 0, 0.5])), 0.01], // web to the thumb
  ];
  const stub = own(h.forearm, new Seg([0, -0.078, 0], [0, -0.012, 0], 0.0315, 0.0283, { sx: 1.0, sz: 0.72, up: [0, 0, 1] }));
  const styloid = own(h.forearm, new Ell([0.024, -0.012, 0.006], [0.0062, 0.0072, 0.0052]));

  // ---- thumb
  const [t0, t1, t2] = h.thumb;
  const TL = THUMB.len;
  const Q0 = W(t0, 0, 0, 0), Q1 = W(t1, 0, 0, 0), Q2 = W(t2, 0, 0, 0), Q3 = W(t2, 0, TL[2] - 0.0064, 0);
  const tOpt = (b) => ({ sx: 1.12, sz: 0.9, up: dorsal(b) });
  const thumbPrims = [
    own(t0, new Seg(Q0, Q1, 0.0128, 0.0116, tOpt(t0))),
    own(t1, new Seg(Q1, Q2, 0.0116, 0.0108, tOpt(t1))),
    own(t2, new Seg(Q2, Q3, 0.0108, 0.0094, tOpt(t2))),
    own(t1, new Ell(W(t1, 0, TL[1] * 0.5, -0.004), [0.0098, TL[1] * 0.32, 0.0062], Q(t1))),
    own(t2, new Ell(W(t2, 0, TL[2] * 0.52, -0.003), [0.0098, TL[2] * 0.4, 0.007], Q(t2))),
    own(t0, new Ell(W(t0, 0, TL[0], 0.0035), [0.0118, 0.0095, 0.008], Q(t0))),
  ];
  const thenar = own(t0, new Ell([-0.0185, 0.031, -0.0104], [0.0185, 0.03, 0.0128], [0, 0, 0.45]));
  {
    const d1 = new THREE.Vector3().subVectors(Q2, Q1).normalize(), d2 = new THREE.Vector3().subVectors(Q3, Q2).normalize();
    joints.push({ p: Q2, dir: d1.clone().add(d2).normalize(), r: 0.011, kind: 'dip', b: t1 });
    joints.push({ p: Q3, dir: d2, r: 0.0094, kind: 'tip', b: t2 });
    joints.push({ p: Q1, dir: d1, r: 0.0116, kind: 'pip', b: t0 });
  }

  // each part is only evaluated in full near its bounding capsule; far away the bound stands in for it
  const fingerD = (x, y, z) => {
    let m = Infinity;
    for (const f of fingerShapes) {
      const bd = f.bound.d(x, y, z);
      if (bd > 0.004 && (bd > m || bd > 0.03)) { if (bd < m) m = bd; continue; }
      let d = f.prims[0].d(x, y, z);
      for (let i = 1; i < f.prims.length; i++) d = smin(d, f.prims[i].d(x, y, z), f.k);
      if (d < m) m = d;
    }
    return m;
  };
  const thumbBound = new Seg(Q0, Q3, 0.026, 0.024);
  const thumbD = (x, y, z) => {
    const bd = Math.min(thumbBound.d(x, y, z), thenar.d(x, y, z));
    if (bd > 0.03) return bd;
    let t = thumbPrims[0].d(x, y, z);
    for (let i = 1; i < thumbPrims.length; i++) t = smin(t, thumbPrims[i].d(x, y, z), 0.0035);
    return smin(t, thenar.d(x, y, z), 0.009);
  };
  const palmD = (x, y, z) => {
    const pb = Math.min(palm.d(x, y, z), stub.d(x, y, z));
    if (pb > 0.03) return pb - 0.012;
    let d = palmParts[0][0].d(x, y, z);
    for (let i = 1; i < palmParts.length; i++) d = smin(d, palmParts[i][0].d(x, y, z), palmParts[i][1]);
    return smin(d, smin(stub.d(x, y, z), styloid.d(x, y, z), 0.005), 0.016);
  };
  const sdf = (x, y, z) => smin(smin(palmD(x, y, z), fingerD(x, y, z), 0.0075), thumbD(x, y, z), 0.011);
  const boneFns = owner.map((prims) => prims.length ? (x, y, z) => { let m = Infinity; for (const p of prims) { const d = p.d(x, y, z); if (d < m) m = d; } return m; } : null);
  return { h, tmp, sdf, boneFns, joints };
}

// palm lines (x, y on the palm, seen from the palm side)
const PALM_LINES = [
  [[0.038, 0.071], [0.02, 0.074], [0.004, 0.077], [-0.014, 0.084]],             // heart line
  [[-0.033, 0.061], [-0.015, 0.058], [0.008, 0.052], [0.03, 0.046]],            // head line
  [[-0.031, 0.062], [-0.017, 0.048], [-0.011, 0.03], [-0.01, 0.012], [-0.006, 0.002]], // life line
  [[0.004, 0.006], [0.001, 0.03], [-0.003, 0.055]],                             // fate line (faint)
];
function distPoly(x, y, poly) {
  let m = Infinity;
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
    if (d < m) m = d;
  }
  return m;
}

function colourFn(joints) {
  const v = new THREE.Vector3();
  return (x, y, z, nx, ny, nz) => {
    let r = 1, g = 1, b = 1;
    const palmar = clamp((-nz - 0.1) / 0.5, 0, 1);
    const dors = clamp((nz - 0.1) / 0.5, 0, 1);
    // palms and finger pads are paler and pinker; the back of the hand a little more tanned
    r *= 1 + 0.1 * palmar - 0.03 * dors; g *= 1 + 0.0 * palmar - 0.05 * dors; b *= 1 - 0.02 * palmar - 0.06 * dors;
    let red = 0, crease = 0;
    for (const j of joints) {
      v.set(x - j.p.x, y - j.p.y, z - j.p.z);
      const s = v.dot(j.dir);
      const lat = Math.sqrt(Math.max(0, v.lengthSq() - s * s));
      if (lat > j.r * 1.6 || Math.abs(s) > 0.012) continue;
      if (j.kind === 'tip') { red = Math.max(red, Math.exp(-(v.lengthSq()) / (0.009 * 0.009)) * 0.7); continue; }
      // redness over knuckles on the back
      if (j.kind !== 'base') red = Math.max(red, Math.exp(-(s * s) / (0.005 * 0.005)) * dors * (j.kind === 'mcp' ? 0.6 : 0.8));
      // flexion creases on the palm side
      if (j.kind === 'pip') crease = Math.max(crease, palmar * (Math.exp(-((s - 0.0011) ** 2) / 4e-7) + Math.exp(-((s + 0.0011) ** 2) / 4e-7)));
      if (j.kind === 'dip' || j.kind === 'base') crease = Math.max(crease, palmar * Math.exp(-(s * s) / 4e-7));
      // little wrinkles over the middle knuckles on the back
      if (j.kind === 'pip') crease = Math.max(crease, dors * 0.35 * Math.max(0, Math.sin(s * 2400)) * Math.exp(-(s * s) / 2e-5));
    }
    if (z < -0.003 && y > -0.005 && y < 0.09) {
      PALM_LINES.forEach((pl, i) => { const d = distPoly(x, y, pl); crease = Math.max(crease, palmar * Math.exp(-(d * d) / 5e-7) * (i === 3 ? 0.35 : 0.85)); });
    }
    r *= 1 + red * 0.04; g *= 1 - red * 0.13; b *= 1 - red * 0.12;
    r *= 1 - crease * 0.3; g *= 1 - crease * 0.36; b *= 1 - crease * 0.34;
    return [r, g, b];
  };
}

// ------------------------------------------------------------------ fingernails
function buildNail(sdf, bone, L, r, isThumb) {
  const M = bone.matrixWorld, Mi = M.clone().invert();
  const NU = 9, NV = 11;
  const hw = r * (isThumb ? 0.88 : 0.82);
  const y0 = L * (isThumb ? 0.36 : 0.32), y1 = L - r * 0.62 + r * 0.32;
  const top = [], bot = [], col = [];
  const p = new THREE.Vector3(), q = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1).transformDirection(M);
  let lastZ = null;
  const rows = [];
  for (let iv = 0; iv <= NV; iv++) {
    const v = iv / NV;
    const y = y0 + (y1 - y0) * v;
    const row = [];
    for (let iu = 0; iu <= NU; iu++) {
      const u = iu / NU * 2 - 1;
      // rounded base (cuticle) and rounded free edge
      const base = v < 0.18 ? Math.sqrt(1 - ((0.18 - v) / 0.18) ** 2) : 1;
      const tip = v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.16) ** 2)) : 1;
      const x = u * hw * Math.min(base, tip) * (1 - 0.06 * v);
      // cast down onto the skin
      p.set(x, y, 0.03).applyMatrix4(M);
      let t = 0, hit = null;
      for (; t < 0.05; t += 0.0004) {
        q.copy(p).addScaledVector(dir, t);
        if (sdf(q.x, q.y, q.z) < 0) { hit = q.clone(); break; }
      }
      let lz = hit ? hit.applyMatrix4(Mi).z : -1;
      row.push([x, y, lz, u, v]);
    }
    rows.push(row);
  }
  // the nail runs straight past the fingertip instead of curling down with it
  for (let iu = 0; iu <= NU; iu++) {
    let prev = null;
    for (let iv = 0; iv <= NV; iv++) {
      const c = rows[iv][iu];
      if (prev !== null && (c[2] < prev - 0.0005 || c[2] === -1)) c[2] = prev - 0.0003;
      prev = c[2];
    }
  }
  const pos = [], cols = [], idx = [];
  const T = 0.00062, B = 0.0004;
  const put = (x, y, z, c) => { pos.push(x, y, z); cols.push(...c); return pos.length / 3 - 1; };
  const nailCol = (u, v) => {
    const lunula = v < 0.2 && Math.abs(u) < 0.7 ? 1 - v / 0.2 : 0;
    const free = clamp((v - 0.84) / 0.1, 0, 1);
    return [lerp3(0.96, 1.08, free) + lunula * 0.08, lerp3(0.8, 1.02, free) + lunula * 0.12, lerp3(0.78, 0.96, free) + lunula * 0.12];
  };
  const gT = rows.map((row) => row.map(([x, y, z, u, v]) => put(x, y, z + T * (1 - 0.3 * Math.abs(u)), nailCol(u, v))));
  const gB = rows.map((row) => row.map(([x, y, z, u, v]) => put(x, y, z - B, nailCol(u, v))));
  for (let iv = 0; iv < NV; iv++) for (let iu = 0; iu < NU; iu++) {
    const a = gT[iv][iu], b = gT[iv][iu + 1], c = gT[iv + 1][iu + 1], d = gT[iv + 1][iu];
    idx.push(a, b, c, a, c, d);
    const a2 = gB[iv][iu], b2 = gB[iv][iu + 1], c2 = gB[iv + 1][iu + 1], d2 = gB[iv + 1][iu];
    idx.push(a2, c2, b2, a2, d2, c2);
  }
  // rim
  const ring = [];
  for (let iu = 0; iu <= NU; iu++) ring.push([0, iu]);
  for (let iv = 1; iv <= NV; iv++) ring.push([iv, NU]);
  for (let iu = NU - 1; iu >= 0; iu--) ring.push([NV, iu]);
  for (let iv = NV - 1; iv >= 1; iv--) ring.push([iv, 0]);
  for (let k = 0; k < ring.length; k++) {
    const [v0, u0] = ring[k], [v1, u1] = ring[(k + 1) % ring.length];
    const a = gT[v0][u0], b = gT[v1][u1], c = gB[v1][u1], d = gB[v0][u0];
    idx.push(a, c, b, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure the plate faces outwards (+z in bone space)
  const n = g.attributes.normal;
  let sum = 0; for (let i = 0; i < n.count / 2; i++) sum += n.getZ(i);
  if (sum < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}
function lerp3(a, b, t) { return a + (b - a) * t; }

// ------------------------------------------------------------------ assets + runtime hand
const cache = new Map();
export function buildHandAssets(cell = 0.0013, sigma = 0.0034) {
  const key = cell + ':' + sigma;
  if (cache.has(key)) return cache.get(key);
  const t0 = performance.now();
  const { h, sdf, boneFns, joints } = sculpt();
  const g = polygonize(sdf, [-0.128, -0.085, -0.07], [0.078, 0.222, 0.046], cell);
  paint(g, colourFn(joints), (x, y, z) => [(x + 0.55 * z) / 0.045, (y + 0.35 * z) / 0.045]);
  skinWeights(g, boneFns, sigma);
  const boneInverses = h.list.map((b) => b.matrixWorld.clone().invert());
  const nails = [];
  h.fingers.forEach((f) => nails.push({ bone: h.list.indexOf(f.joints[2]), geometry: buildNail(sdf, f.joints[2], f.def.len[2], f.def.r, false) }));
  nails.push({ bone: h.list.indexOf(h.thumb[2]), geometry: buildNail(sdf, h.thumb[2], THUMB.len[2], 0.0108, true) });
  // nails are stored in bone space, so they ride on the posed bone directly
  const assets = { geometry: g, boneInverses, nails, ms: performance.now() - t0, verts: g.attributes.position.count };
  cache.set(key, assets);
  return assets;
}

export class SkinnedHand {
  constructor(assets, skinMat, nailMat) {
    const h = makeHandBones();
    Object.assign(this, h);
    poseHand(h, REST.curls, REST.thumb, REST.spread);
    this.mesh = new THREE.SkinnedMesh(assets.geometry, skinMat);
    this.mesh.userData.dynamic = true;
    this.mesh.frustumCulled = false;
    this.mesh.bind(new THREE.Skeleton(h.list, assets.boneInverses.map((m) => m.clone())), new THREE.Matrix4());
    this.nails = assets.nails.map((n) => {
      const m = new THREE.Mesh(n.geometry, nailMat);
      m.frustumCulled = false;
      h.list[n.bone].add(m);
      return m;
    });
  }
  pose(curls, thumb, spread = 1) { poseHand(this, curls, thumb, spread); }
}

export function nailMaterial() {
  return new THREE.MeshStandardMaterial({ color: 0xf0d0c4, roughness: 0.28, vertexColors: true });
}
