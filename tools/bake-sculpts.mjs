// Bake the sculpted hands and heads to .glb files, so the game loads them instead of sculpting at start
// (AAA-ROADMAP.md Phase 2, task 3; section 3.5 names). Runs the same sculptors the worker runs
// (src/handmesh.js, src/headmesh.js), with the same settings (src/sculptpack.js, src/quality.js), and
// writes the geometry exactly as made: meshopt compression without quantizing, so it is lossless.
//
//   node tools/bake-sculpts.mjs           re-bake only if a sculptor's source changed (assets/baked/sculpts.json)
//   node tools/bake-sculpts.mjs --force   always re-bake
//
// Output (assets/baked/): chr_hands_{low,medium,high}.glb (the player's hands per tier), chr_hands_npc.glb
// (everyone else's), chr_head_guard.glb, chr_head_people.glb. Each file's extras carry what isn't geometry
// (bone inverses, which bone each nail rides on). vite.config.js runs this before the dev server and the build.
// The head files also hold a far version of the sculpted head, veil and turban (`<name>_far`): the same
// vertices, a simplified index (meshoptimizer, FAR_ERROR), drawn on people beyond the tier's charLod1
// distance (rigidskin.js personLod).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Document, NodeIO, VertexLayout } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'baked');
const MANIFEST = join(OUT, 'sculpts.json');
const VERSION = 2; // raise when the file layout below changes (2: the heads' far versions)
// m: how far a far version's surface may stray from the sculpt. At the nearest a far version is drawn (12 m on
// Low, 576 lines; 25 m on High) a pixel covers 29–45 mm, so 2 mm is under a tenth of a pixel. The people's
// turban goes from 13.4k triangles to 0.6k, the guards' from 33.8k to 0.6k (measured 10 Dec 2026).
const FAR_ERROR = 0.002;
const FAR_PARTS = ['head', 'veil', 'turban'];
// everything the sculpted shapes depend on: a change to any of these re-bakes
// (of src/quality.js only the tiers' names and hand cells count, so other tier settings can change freely)
const SOURCES = ['src/handmesh.js', 'src/headmesh.js', 'src/sdfmesh.js', 'src/utils.js', 'src/sculptpack.js', 'tools/bake-sculpts.mjs'];

const at = (p) => pathToFileURL(join(ROOT, p)).href;

async function sourceHash() {
  const h = createHash('sha256');
  for (const f of SOURCES) h.update(f).update(readFileSync(join(ROOT, f)));
  const { QUALITY } = await import(at('src/quality.js'));
  h.update(JSON.stringify(Object.entries(QUALITY).map(([tier, q]) => [tier, q.handCell])));
  return h.digest('hex').slice(0, 16);
}

// glTF attribute names for three's
const NAMES = { position: 'POSITION', normal: 'NORMAL', color: 'COLOR_0', uv: 'TEXCOORD_0', skinIndex: 'JOINTS_0', skinWeight: 'WEIGHTS_0' };

function addMesh(doc, buffer, scene, name, g) {
  if (g.far) return addFar(doc, buffer, scene, name, g);
  const prim = doc.createPrimitive();
  for (const [n, a] of Object.entries(g.attributes)) {
    const gl = NAMES[n];
    if (!gl) throw new Error(`${name}: attribute "${n}" has no glTF name`);
    const type = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' }[a.itemSize];
    // the arrays as they are (a copy: the sculptor may share its buffers)
    prim.setAttribute(gl, doc.createAccessor(`${name}.${n}`).setType(type).setArray(a.array.slice()).setNormalized(!!a.normalized).setBuffer(buffer));
  }
  if (g.index) prim.setIndices(doc.createAccessor(`${name}.index`).setType('SCALAR').setArray(g.index.array.slice()).setBuffer(buffer));
  const mesh = doc.createMesh(name).addPrimitive(prim);
  scene.addChild(doc.createNode(name).setMesh(mesh));
  return prim;
}

/** A far version: the near mesh's own vertex accessors, its own index (so the file holds the vertices once). */
function addFar(doc, buffer, scene, name, { far, index }) {
  const prim = doc.createPrimitive();
  for (const sem of far.listSemantics()) prim.setAttribute(sem, far.getAttribute(sem));
  prim.setIndices(doc.createAccessor(`${name}.index`).setType('SCALAR').setArray(index).setBuffer(buffer));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  return prim;
}

/** The simplified index of g: only the triangles, over the same vertices (so it shares their buffers). */
function farIndex(g) {
  const near = g.index.array;
  const [out] = MeshoptSimplifier.simplify(Uint32Array.from(near), Float32Array.from(g.attributes.position.array), 3, 0, FAR_ERROR, ['ErrorAbsolute']);
  return near instanceof Uint16Array ? Uint16Array.from(out) : out;
}

async function writeGLB(file, meshes, extras) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('sculpt');
  const prims = new Map();
  for (const [name, g] of meshes) prims.set(name, addMesh(doc, buffer, scene, name, g.far ? { ...g, far: prims.get(g.far) } : g));
  doc.getRoot().setDefaultScene(scene).setExtras(extras);
  // lossless: compress the bytes only (no quantize(), so the method's own pre-step does nothing)
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await MeshoptEncoder.ready;
  const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE) // one plain array per attribute, as the sculptor made them
    .registerExtensions([EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const bytes = await io.writeBinary(doc);
  writeFileSync(join(OUT, file), bytes);
  return bytes.byteLength;
}

/** Bake if the sources changed (or `force`); returns what it did. */
export async function bakeSculpts({ force = false, log = console.log } = {}) {
  const hash = await sourceHash();
  if (!force && existsSync(MANIFEST)) {
    try {
      const m = JSON.parse(readFileSync(MANIFEST, 'utf8'));
      if (m.version === VERSION && m.sources === hash && Object.keys(m.files).every((f) => existsSync(join(OUT, f)))) return { skipped: true, hash };
    } catch { /* re-bake */ }
  }
  const t0 = performance.now();
  const { buildHandAssets } = await import(at('src/handmesh.js'));
  const { buildGuardHead } = await import(at('src/headmesh.js'));
  const S = await import(at('src/sculptpack.js'));
  const { QUALITY } = await import(at('src/quality.js'));
  mkdirSync(OUT, { recursive: true });
  const files = {};
  const hands = async (file, cell, sigma) => {
    const t = performance.now();
    const a = buildHandAssets(cell, sigma);
    const ms = Math.round(performance.now() - t);
    const extras = {
      kind: 'hands', cell, sigma, verts: a.verts, sculptMs: ms,
      boneInverses: a.boneInverses.map((m) => Array.from(m.elements)),
      nails: a.nails.map((n, i) => ({ bone: n.bone, mesh: `nail${i}` })),
    };
    const bytes = await writeGLB(file, [['hand', a.geometry], ...a.nails.map((n, i) => [`nail${i}`, n.geometry])], extras);
    files[file] = { kind: 'hands', cell, sigma, bytes, verts: a.verts };
    log(`  ${file}: ${a.verts} vertices, ${(bytes / 1024).toFixed(0)} kB (sculpted in ${ms} ms)`);
  };
  const head = async (file, cell) => {
    const t = performance.now();
    const h = cell == null ? buildGuardHead() : buildGuardHead(cell);
    const ms = Math.round(performance.now() - t);
    await MeshoptSimplifier.ready;
    const far = Object.fromEntries(FAR_PARTS.map((n) => [n, farIndex(h[n])]));
    const meshes = [['head', h.head], ['veil', h.veil], ['turban', h.turban], ['beard', h.beard], ...h.brows.map((g, i) => [`brow${i}`, g]),
      ...FAR_PARTS.map((n) => [`${n}_far`, { far: n, index: far[n] }])];
    const bytes = await writeGLB(file, meshes, { kind: 'head', cell: cell ?? null, brows: h.brows.length, far: FAR_PARTS, farError: FAR_ERROR, sculptMs: ms });
    const tris = Object.fromEntries(FAR_PARTS.map((n) => [n, [h[n].index.count / 3, far[n].length / 3]]));
    files[file] = { kind: 'head', cell: cell ?? null, bytes, verts: h.head.attributes.position.count, triangles: tris };
    log(`  ${file}: ${h.head.attributes.position.count} head vertices, ${(bytes / 1024).toFixed(0)} kB (sculpted in ${ms} ms); far: `
      + FAR_PARTS.map((n) => `${n} ${tris[n][0]} → ${tris[n][1]}`).join(', '));
  };
  log('baking sculpts (sources changed or --force) …');
  for (const [tier, q] of Object.entries(QUALITY)) await hands(`chr_hands_${tier}.glb`, q.handCell, S.PLAYER_HAND_SIGMA);
  await hands('chr_hands_npc.glb', S.NPC_HAND_CELL, S.NPC_HAND_SIGMA);
  await head('chr_head_guard.glb', S.GUARD_HEAD_CELL);
  await head('chr_head_people.glb', S.PEOPLE_HEAD_CELL);
  writeFileSync(MANIFEST, JSON.stringify({ version: VERSION, sources: hash, files }, null, 1) + '\n');
  log(`baked sculpts in ${Math.round(performance.now() - t0)} ms`);
  return { skipped: false, hash, files };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await bakeSculpts({ force: process.argv.includes('--force') });
  if (r.skipped) console.log(`sculpts up to date (${r.hash})`);
}
