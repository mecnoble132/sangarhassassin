// Bake the procedural textures to KTX2 (Basis Universal), so the game loads them instead of generating them
// on the main thread at start (AAA-ROADMAP.md Phase 2, task 3; A10). Runs the same generators the game runs
// (src/textures.js, generateTextures) at every texture size a quality tier uses (src/quality.js), and encodes
// what they make with the settings in section 5.1 step 4:
//   colour maps (sRGB)          ETC1S, quality 128; UASTC level 2 + RDO where ETC1S loses a channel below
//                               32 dB (narrow stripes in different dyes: ETC1S keeps one colour per 4×4 block)
//   normal maps                 UASTC level 2 + RDO, normal-map preset, zstd
//   data maps (roughness/metal in G/B, grime's three noises in R/G/B)
//                               UASTC level 2 + RDO, zstd: ETC1S ties the channels together, so it can't keep them apart
// Mipmaps are made here as the GPU made them: a box filter (2×2 average), in linear light for colour maps,
// wrapping round for tiling ones.
//
//   node tools/bake-textures.mjs           re-bake only if a generator's source changed
//   node tools/bake-textures.mjs --force   always regenerate (only textures whose pixels changed are encoded again)
//   node tools/bake-textures.mjs --check   decode every file with three's own transcoder and report the error
//
// Output (assets/baked/tex/): one .ktx2 per texture, named by a hash of its pixels and settings, so the
// textures both sizes share (metal, leather, skin, grime...) are one file; textures-<size>.json says which file
// is which texture and carries what isn't pixels (wrap, anisotropy, repeat, span, mean colour).
// vite.config.js runs this before the dev server and the build.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'baked', 'tex');
const VERSION = 1; // raise when the manifest layout below changes
// everything the textures depend on: a change to any of these regenerates them (src/quality.js only gives the
// sizes, and each size has its own manifest, so a new size bakes without it being hashed here)
const SOURCES = ['src/textures.js', 'src/utils.js', 'src/data/palette.js', 'tools/bake-textures.mjs',
  'node_modules/ktx2-encoder/package.json'];
const ENCODER = join(ROOT, 'node_modules', 'ktx2-encoder', 'dist', 'basis', 'basis_encoder.js');
const ANISO = 1000; // generated with this marker: such textures take the tier's anisotropy (the rest keep a fixed 1 or 2)

// encoder settings per role (part of each file's hash, so changing them re-encodes)
const SETTINGS = {
  color: { uastc: false, quality: 128, etc1sLevel: 2 },
  colorFine: { uastc: true, level: 2, rdo: 1 }, // a colour map ETC1S can't hold (FINE_BELOW)
  normal: { uastc: true, level: 2, rdo: 1, normalPreset: true },
  data: { uastc: true, level: 2, rdo: 1 },
};
const FINE_BELOW = 32; // dB, the worst colour channel after ETC1S
const MIP_FILTER = 0; // the encoder's filter index: 0 box (the GPU's glGenerateMipmap), 10 kaiser (its default, sharper)

const at = (p) => pathToFileURL(join(ROOT, p)).href;
const manifestPath = (size) => join(OUT, `textures-${size}.json`);

function sourceHash() {
  const h = createHash('sha256');
  for (const f of SOURCES) h.update(f).update(readFileSync(join(ROOT, f)));
  return h.digest('hex').slice(0, 16);
}

// ---------------------------------------------------------------- encoding (runs in the workers)
export function encode(basis, { data, width, height, role, wrap, settings }) {
  const s = settings ?? SETTINGS[role], srgb = role === 'color';
  const enc = new basis.BasisEncoder();
  try {
    if (s.normalPreset) enc.setNormalMapPreset(); // first: the calls below then set what it leaves open
    enc.setStatusOutput(false); enc.setDebug(false);
    enc.setCreateKTX2File(true);
    enc.setTexType(0); // 2D
    enc.setYFlip(false); // row 0 stays row 0, as the DataTexture uploaded it (flipY false)
    enc.setPerceptual(srgb);
    enc.setKTX2AndBasisSRGBTransferFunc(srgb);
    enc.setMipGen(true); enc.setMipFilter(MIP_FILTER); enc.setMipSRGB(srgb); enc.setMipWrapping(wrap); enc.setMipRenormalize(false);
    enc.setUASTC(s.uastc);
    if (s.uastc) {
      enc.setPackUASTCFlags(s.level);
      enc.setRDOUASTC(s.rdo > 0); if (s.rdo > 0) enc.setRDOUASTCQualityScalar(s.rdo);
      enc.setKTX2UASTCSupercompression(true);
    } else {
      enc.setQualityLevel(s.quality);
      enc.setETC1SCompressionLevel(s.etc1sLevel);
    }
    if (enc.setSliceSourceImage(0, data, width, height, 0 /* raw RGBA */) === false) throw new Error('source image rejected');
    let cap = Math.ceil(width * height * 4 * 4 / 3) + 65536;
    for (let i = 0; i < 2; i++, cap *= 2) {
      const out = new Uint8Array(cap);
      const n = enc.encode(out);
      if (n > 0) return out.slice(0, n);
    }
    throw new Error('encode failed');
  } finally {
    enc.delete();
  }
}

async function workerMain() {
  const { default: BASIS } = await import(pathToFileURL(ENCODER).href);
  const basis = await BASIS({ print: () => {}, printErr: () => {} });
  basis.initializeBasis();
  parentPort.on('message', (job) => {
    try {
      const t = performance.now();
      const bytes = encode(basis, job);
      parentPort.postMessage({ id: job.id, bytes, ms: performance.now() - t }, [bytes.buffer]);
    } catch (e) {
      parentPort.postMessage({ id: job.id, error: String(e?.stack ?? e) });
    }
  });
}

class Pool {
  constructor(n) {
    this.workers = Array.from({ length: n }, () => new Worker(new URL(import.meta.url), { workerData: { encoder: true } }));
    this.idle = [...this.workers];
    this.queue = [];
    this.pending = new Map();
    this.nextId = 0;
    for (const w of this.workers) {
      w.on('message', (m) => {
        const p = this.pending.get(m.id); this.pending.delete(m.id);
        this.idle.push(w); this.pump();
        if (m.error) p.reject(new Error(m.error)); else p.resolve(m);
      });
      w.on('error', (e) => { for (const p of this.pending.values()) p.reject(e); this.pending.clear(); });
    }
  }
  run(job) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.queue.push({ ...job, id });
      this.pump();
    });
  }
  pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop(), job = this.queue.shift();
      w.postMessage(job, [job.data.buffer]);
    }
  }
  close() { return Promise.all(this.workers.map((w) => w.terminate())); }
}

// ---------------------------------------------------------------- what generateTextures made
const isTex = (v) => v?.isDataTexture === true;
const wrapName = (w, THREE) => (w === THREE.RepeatWrapping ? 'repeat' : w === THREE.ClampToEdgeWrapping ? 'clamp' : w === THREE.MirroredRepeatWrapping ? 'mirror' : null);

/** Every distinct texture in T with its role, and T's layout pointing at them by index. */
function collect(T, THREE) {
  const list = [], index = new Map(), entries = {};
  const add = (t, name, role) => {
    if (index.has(t)) return index.get(t);
    const { width, height, data } = t.image;
    const wrapS = wrapName(t.wrapS, THREE), wrapT = wrapName(t.wrapT, THREE);
    // the baked file reproduces exactly these sampling settings; anything else must be added here first
    if (!(data instanceof Uint8Array) || t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || !wrapS || !wrapT
      || !t.generateMipmaps || t.minFilter !== THREE.LinearMipmapLinearFilter || t.magFilter !== THREE.LinearFilter || t.flipY
      || t.offset.x || t.offset.y || t.rotation) throw new Error(`${name}: a texture setting the bake doesn't carry`);
    const srgb = t.colorSpace === THREE.SRGBColorSpace;
    if (srgb) role = 'color';
    else if (role === 'color') role = 'data';
    const e = {
      name, role, srgb, width, height, wrapS, wrapT,
      aniso: t.anisotropy === ANISO ? 'tier' : t.anisotropy,
      repeat: t.repeat.x !== 1 || t.repeat.y !== 1 ? [t.repeat.x, t.repeat.y] : undefined,
      data,
    };
    index.set(t, list.length); list.push(e);
    return list.length - 1;
  };
  for (const [name, v] of Object.entries(T)) {
    if (isTex(v)) { entries[name] = add(v, name, name === 'water' ? 'normal' : 'color'); continue; }
    const tex = {}, rest = {};
    for (const [k, x] of Object.entries(v)) {
      if (isTex(x)) tex[k] = add(x, `${name}.${k}`, k === 'normalMap' ? 'normal' : k === 'map' ? 'color' : 'data');
      else rest[k] = x;
    }
    entries[name] = { tex, ...rest };
  }
  return { list, entries };
}

function fileFor(e) {
  const h = createHash('sha256');
  h.update(JSON.stringify([e.role, e.width, e.height, e.wrapS === 'repeat' || e.wrapT === 'repeat', MIP_FILTER, SETTINGS[e.role],
    e.role === 'color' ? [FINE_BELOW, SETTINGS.colorFine] : null]));
  h.update(e.data);
  return `${e.name.replace(/\W+/g, '_')}-${h.digest('hex').slice(0, 12)}.ktx2`;
}

// ---------------------------------------------------------------- decoding (the game's own transcoder)
async function loadTranscoder() {
  const dir = join(ROOT, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'basis');
  const src = readFileSync(join(dir, 'basis_transcoder.js'), 'utf8'), mod = { exports: {} };
  new Function('module', 'exports', 'require', '__filename', '__dirname', src)(mod, mod.exports, createRequire(join(dir, 'x.js')), join(dir, 'basis_transcoder.js'), dir);
  const basis = await mod.exports({ wasmBinary: readFileSync(join(dir, 'basis_transcoder.wasm')) });
  basis.initializeBasis();
  return basis;
}

/** The top mip as RGBA bytes, and how many mips the file has. */
function decode(basis, bytes, name) {
  const RGBA32 = 13;
  const f = new basis.KTX2File(new Uint8Array(bytes));
  try {
    if (!f.isValid() || !f.startTranscoding()) throw new Error(`${name}: the transcoder can't read it`);
    const rgba = new Uint8Array(f.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32));
    if (!f.transcodeImage(rgba, 0, 0, 0, RGBA32, 0, -1, -1)) throw new Error(`${name}: transcode failed`);
    return { rgba, levels: f.getLevels() };
  } finally { f.close(); f.delete(); }
}

/** ETC1S (BasisLZ supercompression) or UASTC, from the KTX2 header. */
const codecOf = (bytes) => (new DataView(bytes.buffer, bytes.byteOffset).getUint32(44, true) === 1 ? 'ETC1S' : 'UASTC');

/** PSNR (dB) of each channel that isn't constant in the source; {} for a constant texture. */
function channelPSNR(src, dst, channels = [0, 1, 2, 3]) {
  const out = {}, n = src.length / 4;
  for (const c of channels) {
    let varies = false;
    for (let k = c; k < src.length; k += 4) if (src[k] !== src[c]) { varies = true; break; }
    if (!varies) continue;
    let se = 0;
    for (let k = c; k < src.length; k += 4) se += (src[k] - dst[k]) ** 2;
    out['RGBA'[c]] = se === 0 ? Infinity : 10 * Math.log10(255 * 255 / (se / n));
  }
  return out;
}

/** Mean and 99th-percentile angle (degrees) between the source normals and the decoded ones. */
function normalError(src, dst) {
  const n = src.length / 4, ang = new Float32Array(n);
  let sum = 0;
  for (let p = 0, k = 0; p < n; p++, k += 4) {
    const ax = src[k] / 127.5 - 1, ay = src[k + 1] / 127.5 - 1, az = src[k + 2] / 127.5 - 1;
    const bx = dst[k] / 127.5 - 1, by = dst[k + 1] / 127.5 - 1, bz = dst[k + 2] / 127.5 - 1;
    const d = (ax * bx + ay * by + az * bz) / Math.hypot(ax, ay, az) / Math.hypot(bx, by, bz);
    ang[p] = Math.acos(Math.min(1, d)) * 180 / Math.PI; sum += ang[p];
  }
  ang.sort();
  return { mean: sum / n, p99: ang[Math.floor(n * 0.99)] };
}

// ---------------------------------------------------------------- bake
export async function bakeTextures({ force = false, log = console.log } = {}) {
  const hash = sourceHash();
  const { QUALITY } = await import(at('src/quality.js'));
  const sizes = [...new Set(Object.values(QUALITY).map((q) => q.textureSize))].sort((a, b) => a - b);
  if (!force && sizes.every((s) => upToDate(s, hash))) return { skipped: true, hash, sizes };

  const t0 = performance.now();
  globalThis.requestAnimationFrame ??= (f) => setImmediate(f); // generateTextures yields a frame between steps
  const THREE = await import('three');
  const { generateTextures } = await import(at('src/textures.js'));
  mkdirSync(OUT, { recursive: true });
  const pool = new Pool(Math.max(1, Math.min(4, cpus().length)));
  const transcoder = await loadTranscoder();
  const encoding = new Map(); // file -> promise, so a texture both sizes share is encoded once
  let encoded = 0, reused = 0;
  try {
    const manifests = [];
    for (const size of sizes) {
      const tg = performance.now();
      const { list, entries } = collect(await generateTextures(size, ANISO), THREE);
      log(`  ${size}: generated ${list.length} textures in ${Math.round(performance.now() - tg)} ms`);
      const textures = list.map((e) => ({ file: fileFor(e), ...e }));
      // the biggest first, so the pool doesn't end on one long job
      const order = [...textures].sort((a, b) => b.width * b.height * (b.role === 'color' ? 1 : 6) - a.width * a.height * (a.role === 'color' ? 1 : 6));
      for (const e of order) {
        if (encoding.has(e.file)) continue;
        if (existsSync(join(OUT, e.file))) { reused++; encoding.set(e.file, Promise.resolve()); continue; }
        const job = { width: e.width, height: e.height, role: e.role, wrap: e.wrapS === 'repeat' || e.wrapT === 'repeat' };
        encoding.set(e.file, (async () => {
          let { bytes, ms } = await pool.run({ ...job, data: e.data.slice() }), note = '';
          if (e.role === 'color') {
            const worst = Math.min(...Object.values(channelPSNR(e.data, decode(transcoder, bytes, e.name).rgba)));
            if (worst < FINE_BELOW) {
              note = ` (ETC1S lost a channel to ${worst.toFixed(1)} dB)`;
              const r = await pool.run({ ...job, data: e.data.slice(), settings: SETTINGS.colorFine });
              bytes = r.bytes; ms += r.ms;
            }
          }
          writeFileSync(join(OUT, e.file), bytes);
          encoded++;
          log(`    ${e.name} ${e.width}² ${codecOf(bytes)}: ${(bytes.length / 1024).toFixed(0)} kB, ${(ms / 1000).toFixed(1)} s${note}`);
        })());
      }
      manifests.push({ size, textures, entries });
    }
    await Promise.all(encoding.values());
    const keep = new Set();
    for (const { size, textures, entries } of manifests) {
      let bytes = 0;
      const out = textures.map(({ data, name, ...e }) => {
        keep.add(e.file);
        const file = readFileSync(join(OUT, e.file)); bytes += file.length;
        return { name, ...e, codec: codecOf(file), bytes: file.length };
      });
      writeFileSync(manifestPath(size), JSON.stringify({ version: VERSION, sources: hash, size, bytes, textures: out, entries }, null, 1) + '\n');
      log(`  textures-${size}.json: ${out.length} textures, ${(bytes / 1048576).toFixed(2)} MB`);
    }
    for (const f of readdirSync(OUT)) if (f.endsWith('.ktx2') && !keep.has(f)) unlinkSync(join(OUT, f)); // no longer made
  } finally {
    await pool.close();
  }
  log(`baked textures in ${((performance.now() - t0) / 1000).toFixed(1)} s (${encoded} encoded, ${reused} unchanged)`);
  return { skipped: false, hash, sizes };
}

function upToDate(size, hash) {
  try {
    const m = JSON.parse(readFileSync(manifestPath(size), 'utf8'));
    return m.version === VERSION && m.sources === hash && m.textures.every((t) => existsSync(join(OUT, t.file)));
  } catch { return false; }
}

// ---------------------------------------------------------------- --check: decode with the game's transcoder
async function check() {
  const basis = await loadTranscoder();
  globalThis.requestAnimationFrame ??= (f) => setImmediate(f);
  const THREE = await import('three');
  const { generateTextures } = await import(at('src/textures.js'));
  const { QUALITY } = await import(at('src/quality.js'));
  for (const size of [...new Set(Object.values(QUALITY).map((q) => q.textureSize))]) {
    const m = JSON.parse(readFileSync(manifestPath(size), 'utf8'));
    const { list } = collect(await generateTextures(size, ANISO), THREE);
    const rows = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i], t = m.textures[i];
      if (fileFor(e) !== t.file) throw new Error(`${e.name}: the generators no longer make what was baked; re-bake`);
      const bytes = readFileSync(join(OUT, t.file));
      const { rgba, levels } = decode(basis, bytes, t.file);
      let error;
      if (e.role === 'normal') { const n = normalError(e.data, rgba); error = `normals ${n.mean.toFixed(2)}° mean, ${n.p99.toFixed(2)}° p99`; }
      else {
        const p = Object.entries(channelPSNR(e.data, rgba));
        error = p.length ? p.map(([c, v]) => `${c} ${v.toFixed(1)}`).join(' ') + ' dB' : 'constant';
      }
      rows.push({ texture: e.name, size: `${e.width}²`, codec: codecOf(bytes), kB: +(bytes.length / 1024).toFixed(0), mips: levels, error });
    }
    console.log(`textures-${size}.json`);
    console.table(rows);
  }
}

if (!isMainThread && workerData?.encoder) await workerMain();
else if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--check')) await check();
  else {
    const r = await bakeTextures({ force: process.argv.includes('--force') });
    if (r.skipped) console.log(`textures up to date (${r.hash})`);
  }
}
