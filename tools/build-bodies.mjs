// Ordinary proportions for the Universal Base Characters (AAA-ROADMAP.md D3; open question 3, answered
// 13 Dec 2026: edit the free superhero bodies). Blender isn't needed: the bind pose is reshaped here.
//   node tools/build-bodies.mjs   ->  assets-src/characters/{male,female}.gltf (+ .bin)
// The bones keep their names and rotations, so the Universal Animation Library clips still fit; only the
// shoulders' bones get shorter. Every vertex follows its bones: each bone thins the flesh around it.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const SRC = 'assets/models/ubc', OUT = 'assets-src/characters';

// Per bone, how thick the flesh round it stays: [side to side, front to back] for the trunk (world x and z),
// or one number across the bone's own axis for limbs. `_l` / `_r` share an entry. Unlisted bones: unchanged.
const SHAPE = {
  male: {
    // 16 Dec 2026: broader again (the city's guards are broad and upright; the first slimming read as weak)
    trunk: { pelvis: [0.97, 0.95], spine_01: [0.97, 0.93], spine_02: [0.95, 0.9], spine_03: [0.93, 0.88], clavicle: [0.95, 0.9] },
    limb: { neck_01: 0.92, upperarm: 0.86, lowerarm: 0.9, hand: 0.96, thigh: 0.92, calf: 0.93 },
    shoulder: 0.95, // the collar bone's length
  },
  female: {
    trunk: { pelvis: [0.97, 0.95], spine_01: [0.98, 0.94], spine_02: [0.95, 0.91], spine_03: [0.91, 0.88], clavicle: [0.92, 0.9] },
    limb: { neck_01: 0.92, upperarm: 0.86, lowerarm: 0.9, thigh: 0.91, calf: 0.92 },
    shoulder: 0.9,
  },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const rot = (q, v) => qmul(qmul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]).slice(0, 3);
const inv = (q) => [-q[0], -q[1], -q[2], q[3]];
const det3 = (m) => m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
// cofactor matrix: the inverse transpose up to a scale, which normalising removes
const cof = (m) => [
  m[4] * m[8] - m[5] * m[7], m[5] * m[6] - m[3] * m[8], m[3] * m[7] - m[4] * m[6],
  m[2] * m[7] - m[1] * m[8], m[0] * m[8] - m[2] * m[6], m[1] * m[6] - m[0] * m[7],
  m[1] * m[5] - m[2] * m[4], m[2] * m[3] - m[0] * m[5], m[0] * m[4] - m[1] * m[3],
];
const mul3 = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];

function build(sex, file) {
  const gltf = JSON.parse(readFileSync(`${SRC}/${file}.gltf`, 'utf8'));
  const bin = readFileSync(`${SRC}/${file}.bin`);
  const shape = SHAPE[sex], nodes = gltf.nodes;
  const base = (n) => n.name.replace(/_[lr]$/, '');
  const parent = new Map();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));

  // world rotation and position of every node in the bind pose (the files carry no scale but 1)
  const world = [];
  const solve = (i) => {
    if (world[i]) return world[i];
    const n = nodes[i];
    if (n.scale && n.scale.some((s) => Math.abs(s - 1) > 1e-4)) throw new Error(`${file}: scaled node ${n.name}`);
    const q = n.rotation ?? [0, 0, 0, 1], t = n.translation ?? [0, 0, 0];
    if (!parent.has(i)) return (world[i] = { q, p: t });
    const P = solve(parent.get(i));
    return (world[i] = { q: qmul(P.q, q), p: add(P.p, rot(P.q, t)) });
  };
  nodes.forEach((_, i) => solve(i));

  // where the joints go: only the collar bones change length; everything below them moves along
  const moved = [];
  const move = (i) => {
    if (moved[i]) return moved[i];
    if (!parent.has(i)) return (moved[i] = world[i].p);
    const pi = parent.get(i);
    let d = sub(world[i].p, world[pi].p);
    if (base(nodes[pi]) === 'clavicle' && base(nodes[i]) === 'upperarm') d = d.map((v) => v * shape.shoulder);
    return (moved[i] = add(move(pi), d));
  };
  nodes.forEach((_, i) => move(i));

  // per node: the 3x3 applied to the flesh round it
  const childAxis = (i) => {
    const name = base(nodes[i]);
    const next = { neck_01: /^Head$/, upperarm: /^lowerarm/, lowerarm: /^hand/, hand: /^middle_01/, thigh: /^calf/, calf: /^foot/ }[name];
    const c = (nodes[i].children ?? []).find((c) => next.test(nodes[c].name));
    return norm(sub(world[c].p, world[i].p));
  };
  const matrix = (i) => {
    const name = base(nodes[i]);
    // fingers follow the hand
    if (/^(thumb|index|middle|ring|pinky)_/.test(name)) return matrix(parent.get(i));
    const tr = shape.trunk[name];
    if (tr) return [tr[0], 0, 0, 0, 1, 0, 0, 0, tr[1]];
    const r = shape.limb[name];
    if (r == null) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const a = childAxis(i), k = 1 - r;
    return [r + k * a[0] * a[0], k * a[0] * a[1], k * a[0] * a[2], k * a[1] * a[0], r + k * a[1] * a[1], k * a[1] * a[2], k * a[2] * a[0], k * a[2] * a[1], r + k * a[2] * a[2]];
  };

  const view = (i) => {
    const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView];
    const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const stride = v.byteStride ?? size * n, start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const read = { 5121: 'readUInt8', 5123: 'readUInt16LE', 5125: 'readUInt32LE', 5126: 'readFloatLE' }[a.componentType];
    const norm = a.normalized ? (a.componentType === 5121 ? 255 : 65535) : 1;
    return {
      a, count: a.count,
      get: (e) => Array.from({ length: n }, (_, c) => bin[read](start + e * stride + c * size) / norm),
      set: (e, val) => val.forEach((x, c) => bin.writeFloatLE(x, start + e * stride + c * 4)),
    };
  };

  const done = new Set();
  for (const node of nodes) {
    if (node.mesh == null) continue;
    const skin = gltf.skins[node.skin];
    const M = skin.joints.map(matrix);
    for (const prim of gltf.meshes[node.mesh].primitives) {
      const A = prim.attributes;
      if (done.has(A.POSITION)) continue;
      done.add(A.POSITION);
      const P = view(A.POSITION), N = view(A.NORMAL), J = view(A.JOINTS_0), W = view(A.WEIGHTS_0);
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (let e = 0; e < P.count; e++) {
        const v = P.get(e), j = J.get(e), w = W.get(e);
        const total = w[0] + w[1] + w[2] + w[3];
        let out = [0, 0, 0];
        const m = new Array(9).fill(0);
        for (let c = 0; c < 4; c++) {
          const k = w[c] / total;
          if (!k) continue;
          const node = skin.joints[j[c]];
          const to = add(moved[node], mul3(M[j[c]], sub(v, world[node].p)));
          out = add(out, to.map((x) => x * k));
          M[j[c]].forEach((x, q) => { m[q] += x * k; });
        }
        if (det3(m) <= 0) throw new Error(`${file}: a vertex turned inside out`);
        P.set(e, out);
        N.set(e, norm(mul3(cof(m), N.get(e))));
        out.forEach((x, c) => { min[c] = Math.min(min[c], x); max[c] = Math.max(max[c], x); });
      }
      P.a.min = min.map(Math.fround); P.a.max = max.map(Math.fround);
    }
  }

  // the joints' new places: in the nodes, and in the inverse bind matrices (translation column)
  nodes.forEach((n, i) => {
    if (!parent.has(i)) return;
    const pi = parent.get(i);
    const t = rot(inv(world[pi].q), sub(moved[i], moved[pi]));
    if (n.translation || Math.hypot(...t) > 1e-6) n.translation = t;
  });
  for (const skin of gltf.skins) {
    const ibm = view(skin.inverseBindMatrices);
    skin.joints.forEach((node, k) => {
      const m = ibm.get(k); // column major; m = R' with translation -R' p
      // the file's matrix must be the inverse of the node's bind pose, or the sums above are in the wrong space
      const back = [0, 1, 2].map((r) => -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]));
      if (Math.hypot(...sub(back, world[node].p)) > 1e-3) throw new Error(`${file}: bind pose of ${nodes[node].name} does not match`);
      const p = moved[node];
      for (let r = 0; r < 3; r++) m[12 + r] = -(m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2]);
      ibm.set(k, m);
    });
  }

  gltf.buffers[0].uri = `${sex}.bin`;
  for (const img of gltf.images ?? []) if (img.uri) img.uri = `../../assets/models/ubc/${img.uri}`;
  writeFileSync(`${OUT}/${sex}.gltf`, JSON.stringify(gltf));
  writeFileSync(`${OUT}/${sex}.bin`, bin);

  const x = (name) => [world, moved].map((s, k) => (k ? moved : world.map((w) => w.p))[nodes.findIndex((n) => n.name === name)][0]);
  const [was, now] = x('upperarm_l');
  console.log(`${sex}: shoulder joints ${(2 * was).toFixed(3)} -> ${(2 * now).toFixed(3)} m apart`);
}

mkdirSync(OUT, { recursive: true });
build('male', 'Superhero_Male_FullBody');
build('female', 'Superhero_Female_FullBody');
