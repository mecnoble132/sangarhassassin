// Procedural texture generation. Every texture is computed here at load time:
// colour (sRGB), normal (from a height field) and roughness (+ metalness in B).
import * as THREE from 'three';
import { dyeRGB } from './data/palette.js';
import { mulberry32, tfbm, pnoise2, clamp, smoothstep, lerp, fract, makeCells, worley } from './utils.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// ---------------------------------------------------------------- helpers
function heightToNormal(h, S, strength) {
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const ym = ((y - 1 + S) % S) * S, yp = ((y + 1) % S) * S, yc = y * S;
    for (let x = 0; x < S; x++) {
      const xm = (x - 1 + S) % S, xp = (x + 1) % S;
      const dx = (h[yc + xp] - h[yc + xm]) * strength;
      const dy = (h[yp + x] - h[ym + x]) * strength;
      let nx = -dx, ny = -dy, nz = 1;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const i = (yc + x) * 4;
      out[i] = (nx * l * 0.5 + 0.5) * 255;
      out[i + 1] = (ny * l * 0.5 + 0.5) * 255;
      out[i + 2] = (nz * l * 0.5 + 0.5) * 255;
      out[i + 3] = 255;
    }
  }
  return out;
}

function dataTex(data, S, { srgb = false, aniso = 4 } = {}) {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Average linear colour of an RGBA sRGB byte array (every 7th pixel). */
function linearMean(col) {
  const s = [0, 0, 0]; let n = 0;
  for (let k = 0; k < col.length; k += 28, n++) for (let c = 0; c < 3; c++) { const v = col[k + c] / 255; s[c] += v < 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }
  return s.map((v) => v / Math.max(1, n));
}

class Canvas {
  constructor(S) {
    this.S = S;
    this.col = new Uint8Array(S * S * 4);
    this.h = new Float32Array(S * S);
    this.rm = new Uint8Array(S * S * 4); // R unused, G roughness, B metalness
  }
  set(i, r, g, b, h, rough, metal = 0, a = 255) {
    const k = i * 4;
    this.col[k] = clamp(r, 0, 255); this.col[k + 1] = clamp(g, 0, 255); this.col[k + 2] = clamp(b, 0, 255); this.col[k + 3] = a;
    this.h[i] = h;
    this.rm[k] = 255; this.rm[k + 1] = clamp(rough * 255, 0, 255); this.rm[k + 2] = clamp(metal * 255, 0, 255); this.rm[k + 3] = 255;
  }
  build(normalStrength, aniso, span) {
    const S = this.S;
    const set = {
      map: dataTex(this.col, S, { srgb: true, aniso }),
      normalMap: dataTex(heightToNormal(this.h, S, normalStrength), S, { aniso }),
      roughnessMap: dataTex(this.rm, S, { aniso }),
      span,
    };
    for (const k of ['map', 'normalMap', 'roughnessMap']) set[k].repeat.set(1 / span, 1 / span);
    set.mean = linearMean(this.col); // the colour map's average, for palette tints (data/palette.js tintOver)
    return set;
  }
}

function mix3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

// ---------------------------------------------------------------- sandstone ashlar
// 2 m x 2 m tile, four 0.5 m courses of red Mughal sandstone with lime mortar.
function genSandstone(S, aniso, seed = 11, palette = 'red') {
  const c = new Canvas(S);
  const rnd = mulberry32(seed);
  const pxPerM = S / 2;
  const rows = 3, rowH = S / rows;
  const rowCuts = [];
  for (let r = 0; r < rows; r++) {
    const cuts = [];
    let x = rnd() * S;
    const start = x;
    while (x < start + S - 0.7 * pxPerM) {
      cuts.push(x % S);
      x += (0.8 + rnd() * 0.9) * pxPerM;
    }
    cuts.sort((a, b) => a - b);
    const blocks = cuts.map((cx, i) => {
      const nx = i + 1 < cuts.length ? cuts[i + 1] : cuts[0] + S;
      return { x0: cx, len: nx - cx, tone: rnd(), buff: rnd() < 0.06 ? rnd() : 0, bulge: (rnd() - 0.5), sx: rnd() * 2 - 1, sy: rnd() * 2 - 1 };
    });
    rowCuts.push(blocks);
  }
  const reds = palette === 'red'
    ? [[164, 98, 76], [172, 106, 82], [156, 92, 72], [178, 114, 88]]
    : [[196, 160, 120], [184, 146, 110], [206, 172, 132], [176, 136, 100]];
  const buffCol = palette === 'red' ? [196, 146, 104] : [214, 188, 150];
  const mortar = palette === 'red' ? [168, 128, 106] : [180, 160, 136];
  const mortarW = 0.005 * pxPerM, bevel = 0.022 * pxPerM;
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / rowH);
    const ly = y - row * rowH;
    const blocks = rowCuts[row];
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      // find block
      let b = blocks[blocks.length - 1], lx = 0;
      for (let k = 0; k < blocks.length; k++) {
        const bk = blocks[k];
        let d = x - bk.x0; if (d < 0) d += S;
        if (d < bk.len) { b = bk; lx = d; break; }
      }
      const edgeNoise = tfbm(u, v, 24, 2, seed + 3) * 0.012 * pxPerM;
      const ex = Math.min(lx, b.len - lx), ey = Math.min(ly, rowH - ly);
      const edge = Math.min(ex, ey) + edgeNoise;
      const i = y * S + x;
      const fine = tfbm(u, v, 64, 3, seed + 5);
      const blot = tfbm(u, v, 6, 3, seed + 7);
      if (edge < mortarW) {
        const m = 0.85 + fine * 0.2 + blot * 0.1;
        c.set(i, mortar[0] * m * 0.92, mortar[1] * m * 0.9, mortar[2] * m * 0.88, -0.008 + fine * 0.001, 0.97);
        continue;
      }
      // chipped edges: near block borders, carve away where noise is high
      const chipN = tfbm(u, v, 12, 3, seed + 9) * 0.5 + 0.5;
      const nearEdge = 1 - smoothstep(0, 0.07 * pxPerM, edge);
      const chip = Math.max(0, chipN - 0.58) * 6 * nearEdge;
      const bev = smoothstep(0, bevel, edge);
      const pits = Math.max(0, -tfbm(u, v, 96, 2, seed + 13) - 0.35);
      // faint, broken bedding layers in the stone (kept subtle so it doesn't read as wood grain)
      const strata = (Math.sin((v * rows * 5 + tfbm(u, v, 3, 3, seed + 15) * 2.2) * Math.PI) * 0.5 + 0.5) * (tfbm(u, v, 5, 2, seed + 16) * 0.5 + 0.5);
      let h = bev * 0.0035 + b.bulge * 0.0015 * (1 - (lx / b.len - 0.5) ** 2 * 4) + fine * 0.0006 + strata * 0.0003 - pits * 0.004 - chip * 0.006;
      // colour
      let col = mix3(reds[0], reds[1 + Math.floor(b.tone * 3) % 3], b.tone);
      if (b.buff > 0) col = mix3(col, buffCol, 0.2 + b.buff * 0.25);
      const st = (strata - 0.5) * 0.035 + blot * 0.14 + fine * 0.05;
      let r = col[0] * (1 + st), g = col[1] * (1 + st * 1.1), bb = col[2] * (1 + st * 1.15);
      // fresh stone revealed in chips is lighter
      if (chip > 0.02) { const t = Math.min(1, chip * 2); r = lerp(r, r * 1.18 + 10, t); g = lerp(g, g * 1.2 + 10, t); bb = lerp(bb, bb * 1.2 + 8, t); h -= 0.001; }
      // grain speckles
      const sp = pnoise2(x * 0.9, y * 0.9, S * 0.9, S * 0.9, seed + 21);
      if (sp > 0.62) { r *= 0.82; g *= 0.82; bb *= 0.85; }
      else if (sp < -0.66) { r *= 1.08; g *= 1.1; bb *= 1.1; }
      // dark edge grime
      const eg = 1 - smoothstep(0, 0.03 * pxPerM, edge);
      r *= 1 - eg * 0.06; g *= 1 - eg * 0.07; bb *= 1 - eg * 0.07;
      c.set(i, r, g, bb, h, 0.82 + pits * 0.3 + eg * 0.08 - strata * 0.04 + fine * 0.04);
    }
  }
  return c.build(pxPerM * 0.9, aniso, 2);
}

// ---------------------------------------------------------------- paving
// 4 m tile of sandstone flags in running courses, uneven, cracked, dirt in joints.
function genPaving(S, aniso, seed = 21) {
  const c = new Canvas(S);
  const rnd = mulberry32(seed);
  const span = 4, pxPerM = S / span;
  // rows of varying height summing to S
  const hs = [];
  let tot = 0;
  while (tot < span - 0.3) { const hh = [0.45, 0.6, 0.7, 0.55][Math.floor(rnd() * 4)]; hs.push(hh); tot += hh; }
  const scale = span / tot;
  const rows = [];
  let y0 = 0;
  for (const hh of hs) {
    const h = hh * scale * pxPerM;
    const slabs = [];
    let x = rnd() * S; const start = x;
    while (x < start + S - 0.5 * pxPerM) { slabs.push(x % S); x += (0.6 + rnd() * 0.9) * pxPerM; }
    slabs.sort((a, b) => a - b);
    rows.push({ y0, h, slabs: slabs.map((sx, i) => ({ x0: sx, len: (i + 1 < slabs.length ? slabs[i + 1] : slabs[0] + S) - sx, gx: rnd() - 0.5, gy: rnd() - 0.5, tone: rnd(), crack: rnd() < 0.3 ? rnd() * 100 : -1, worn: rnd() })) });
    y0 += h;
  }
  const pal = [[170, 134, 108], [156, 116, 92], [184, 150, 118], [146, 104, 84], [176, 128, 98]];
  const dirt = [74, 58, 44];
  const jointW = 0.007 * pxPerM;
  for (let y = 0; y < S; y++) {
    let row = rows[rows.length - 1];
    for (const r of rows) if (y >= r.y0 && y < r.y0 + r.h) { row = r; break; }
    const ly = y - row.y0;
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      let s = row.slabs[row.slabs.length - 1], lx = 0;
      for (const sk of row.slabs) { let d = x - sk.x0; if (d < 0) d += S; if (d < sk.len) { s = sk; lx = d; break; } }
      const i = y * S + x;
      const wob = tfbm(u, v, 20, 2, seed + 2) * 0.01 * pxPerM;
      const ex = Math.min(lx, s.len - lx), ey = Math.min(ly, row.h - ly);
      const edge = Math.min(ex, ey) + wob;
      const fine = tfbm(u, v, 80, 3, seed + 4);
      const blot = tfbm(u, v, 8, 4, seed + 6);
      if (edge < jointW) {
        const moss = Math.max(0, tfbm(u, v, 30, 2, seed + 8) - 0.25) * 3;
        const k = 0.8 + fine * 0.3;
        let col = [dirt[0] * k, dirt[1] * k, dirt[2] * k];
        if (moss > 0) col = mix3(col, [70, 84, 44], Math.min(1, moss));
        c.set(i, col[0], col[1], col[2], -0.012, 1.0);
        continue;
      }
      const tx = lx / s.len - 0.5, ty = ly / row.h - 0.5;
      let h = (s.gx * tx + s.gy * ty) * 0.012 + smoothstep(0, 0.035 * pxPerM, edge) * 0.004 + fine * 0.0006 + blot * 0.0015;
      // cracks
      let crackDark = 0;
      if (s.crack >= 0) {
        const cn = Math.abs(tfbm(u, v, 10, 3, seed + Math.floor(s.crack)));
        if (cn < 0.018) { h -= 0.004 * (1 - cn / 0.018); crackDark = 1 - cn / 0.018; }
      }
      // small chips on slab corners
      const chipN = tfbm(u, v, 16, 2, seed + 10) * 0.5 + 0.5;
      const chip = Math.max(0, chipN - 0.6) * 5 * (1 - smoothstep(0, 0.05 * pxPerM, edge));
      h -= chip * 0.005;
      const ti = Math.floor(s.tone * pal.length) % pal.length;
      let col = mix3(pal[ti], pal[(ti + 1) % pal.length], fract(s.tone * 7));
      const shade = 1 + blot * 0.16 + fine * 0.06;
      // dirt near joints, polish towards slab centres
      const nearJ = 1 - smoothstep(0, 0.06 * pxPerM, edge);
      const centre = 1 - smoothstep(0.1, 0.45, Math.max(Math.abs(tx), Math.abs(ty)));
      col = mix3(col, dirt, nearJ * 0.35 + crackDark * 0.5);
      let r = col[0] * shade, g = col[1] * shade, b = col[2] * shade;
      if (chip > 0.05) { r *= 1.1; g *= 1.12; b *= 1.12; }
      const sp = pnoise2(x * 0.8, y * 0.8, S * 0.8, S * 0.8, seed + 12);
      if (sp > 0.6) { r *= 0.85; g *= 0.85; b *= 0.86; }
      const rough = 0.86 - centre * 0.2 * s.worn + nearJ * 0.1 + fine * 0.05;
      c.set(i, r, g, b, h, rough);
    }
  }
  return c.build(pxPerM * 0.7, aniso, span);
}

// ---------------------------------------------------------------- wood planks
function genWood(S, aniso, seed = 31) {
  const c = new Canvas(S);
  const rnd = mulberry32(seed);
  const span = 1, pxPerM = S / span;
  const nPl = 5, plH = S / nPl;
  const planks = [];
  for (let p = 0; p < nPl; p++) {
    planks.push({ off: rnd() * 10, tone: rnd(), knotX: rnd(), knotY: 0.3 + rnd() * 0.4, knot: rnd() < 0.6, grey: rnd(), nails: [0.06 + rnd() * 0.04, 0.54 + rnd() * 0.04] });
  }
  for (let y = 0; y < S; y++) {
    const p = Math.floor(y / plH), pl = planks[p];
    const ly = (y - p * plH) / plH; // 0..1 across plank
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const i = y * S + x;
      const gap = Math.min(ly, 1 - ly) * plH;
      if (gap < 0.0035 * pxPerM) { c.set(i, 34, 24, 18, -0.006, 1.0); continue; }
      const warp = tfbm(u, v, 3, 3, seed + p) * 0.35;
      let ringCoord = (ly - 0.5 + warp) * 9 + pl.off;
      // knot distortion
      let knotDark = 0;
      if (pl.knot) {
        let dx = u - pl.knotX; dx -= Math.round(dx);
        const dy = (ly - pl.knotY) * plH / pxPerM;
        const d = Math.sqrt((dx * 3.5) ** 2 + (dy * 9) ** 2);
        if (d < 0.25) { ringCoord += (0.25 - d) * 14 * Math.sign(dy + 0.0001); }
        knotDark = 1 - smoothstep(0.02, 0.07, d);
      }
      const ring = fract(ringCoord);
      const ringLine = smoothstep(0.75, 0.95, ring) * (1 - smoothstep(0.95, 1.0, ring));
      const streak = tfbm(u * 1, v, 2, 2, seed + 40 + p) * 0.5 + pnoise2(u * 6, v * 160, 6, 160, seed + 41) * 0.5;
      const weather = tfbm(u, v, 5, 3, seed + 50) * 0.5 + 0.5;
      const base = mix3([128, 90, 58], [104, 70, 44], pl.tone);
      let col = mix3(base, [70, 46, 30], ringLine * 0.6 + knotDark * 0.8);
      col = mix3(col, [128, 118, 104], smoothstep(0.45, 0.9, weather) * (0.4 + pl.grey * 0.4));
      const k = 1 + streak * 0.14;
      let h = 0.002 * smoothstep(0, 0.012 * pxPerM, gap) - ringLine * 0.0004 + streak * 0.0003;
      let rough = 0.78 + ringLine * 0.08 + weather * 0.08;
      let metal = 0;
      // nail heads
      for (const nx of pl.nails) {
        let dx = (u - nx) * pxPerM; dx -= Math.round(dx / S) * S;
        const dy = (ly - 0.5) * plH;
        const d = Math.sqrt(dx * dx + dy * dy) / pxPerM;
        if (d < 0.007) { col = [70, 66, 62]; h = 0.0035; rough = 0.55; metal = 0.8; }
        else if (d < 0.012) { col = mix3(col, [60, 38, 24], 0.6); }
      }
      c.set(i, col[0] * k, col[1] * k, col[2] * k, h, rough, metal);
    }
  }
  return c.build(pxPerM * 0.8, aniso, span);
}

// ---------------------------------------------------------------- woven cloth
function genCloth(S, aniso, seed, stripes) {
  const c = new Canvas(S);
  const span = 1, threads = 110; // threads per metre
  for (let y = 0; y < S; y++) {
    const v = y / S;
    const fy = fract(v * threads);
    const jy = Math.floor(v * threads);
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const fx = fract(u * threads);
      const jx = Math.floor(u * threads);
      const warpTop = ((jx + jy) & 1) === 0;
      const hw = Math.sin(Math.PI * fx) * (warpTop ? 1 : 0.45);
      const hf = Math.sin(Math.PI * fy) * (warpTop ? 0.45 : 1);
      const onWarp = hw >= hf;
      const slub = pnoise2(u * 220, v * 6, 220, 6, seed) * 0.5;
      let col;
      if (stripes) {
        // colour of warp threads follows stripe pattern across u
        let sc = stripes[stripes.length - 1].c;
        for (const s of stripes) { if (u < s.to) { sc = s.c; break; } }
        col = onWarp ? sc : stripes.weft;
      } else {
        col = [222, 212, 192];
      }
      const fade = tfbm(u, v, 3, 4, seed + 5) * 0.5 + 0.5;
      const dirt = Math.max(0, tfbm(u, v, 6, 4, seed + 9) - 0.15);
      let k = 0.88 + Math.max(hw, hf) * 0.16 + slub * 0.08;
      let r = col[0] * k, g = col[1] * k, b = col[2] * k;
      // sun fading and grime
      r = lerp(r, 215, fade * 0.18); g = lerp(g, 196, fade * 0.18); b = lerp(b, 170, fade * 0.18);
      r *= 1 - dirt * 0.4; g *= 1 - dirt * 0.42; b *= 1 - dirt * 0.45;
      c.set(y * S + x, r, g, b, Math.max(hw, hf) * 0.0012 + slub * 0.0002, 0.88 + dirt * 0.08);
    }
  }
  return c.build(S * 0.9, aniso, span);
}

// ---------------------------------------------------------------- metal (iron / brass), hammered, rusty
function genMetal(S, aniso, seed = 41) {
  const span = 0.5;
  const rnd = mulberry32(seed);
  const cells = makeCells(10, rnd);
  const tmp = [0, 0, 0];
  const iron = new Canvas(S);
  const brassCol = new Uint8Array(S * S * 4);
  // scratches
  const scratches = [];
  for (let k = 0; k < 70; k++) scratches.push({ x: rnd(), y: rnd(), a: rnd() * Math.PI, l: 0.03 + rnd() * 0.15 });
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      worley(cells, u, v, tmp);
      const dent = tmp[0] * tmp[0];
      const rustN = tfbm(u, v, 5, 5, seed + 3) * 0.5 + 0.5;
      const rust = smoothstep(0.55, 0.75, rustN);
      const fine = tfbm(u, v, 48, 2, seed + 5);
      let scr = 0;
      for (const s of scratches) {
        let dx = u - s.x, dy = v - s.y; dx -= Math.round(dx); dy -= Math.round(dy);
        const ca = Math.cos(s.a), sa = Math.sin(s.a);
        const along = dx * ca + dy * sa, across = -dx * sa + dy * ca;
        if (Math.abs(along) < s.l && Math.abs(across) < 0.0015) { scr = 1; break; }
      }
      let h = dent * 0.0012 + fine * 0.0002 + rust * 0.0006 * (rustN - 0.5) - scr * 0.0002;
      const g = 1 + fine * 0.1 + (dent - 0.3) * 0.2;
      let ir = [110 * g, 106 * g, 100 * g], br = [196 * g, 150 * g, 78 * g];
      const rc = mix3([118, 58, 30], [86, 44, 24], fine * 0.5 + 0.5);
      if (scr) { ir = ir.map((q) => q * 1.4); br = br.map((q) => q * 1.2); }
      ir = mix3(ir, rc, rust);
      br = mix3(br, [64, 104, 84], rust * 0.6); // verdigris on brass
      const i = y * S + x;
      iron.set(i, ir[0], ir[1], ir[2], h, lerp(0.48 + fine * 0.08 - scr * 0.15, 0.92, rust), lerp(1, 0.15, rust));
      brassCol[i * 4] = clamp(br[0], 0, 255); brassCol[i * 4 + 1] = clamp(br[1], 0, 255); brassCol[i * 4 + 2] = clamp(br[2], 0, 255); brassCol[i * 4 + 3] = 255;
    }
  }
  const set = iron.build(S * 0.6, aniso, span);
  const brass = { ...set, map: dataTex(brassCol, S, { srgb: true, aniso }) };
  brass.map.repeat.copy(set.map.repeat);
  return { iron: set, brass };
}

// ---------------------------------------------------------------- trim sheet (carved stone strips)
// One sheet for the narrow horizontal stone pieces: string courses, sills, lintels, cornices, parapets (trim.js
// maps each piece's upright faces onto one row). Rows tile along u only, bottom to top in the sheet; sizes are in
// 512ths of it, `h` is the height in metres the relief is drawn for, `motifs` how many repeats cross the sheet
// (0: a plain run), so a face can take a whole number of them. Between rows the edges run on (PAD), so the
// smaller mipmaps don't mix neighbours. Its colour is the buff stone's; the material's colour fits it to a family.
export const TRIM_ROWS = [
  { name: 'bead', px: 48, h: 0.12, motifs: 16 },   // bead and reel between two fillets
  { name: 'cornice', px: 96, h: 0.2, motifs: 0 },  // plain moulding: hollow, fillet, round, fascia
  { name: 'lotus', px: 128, h: 0.3, motifs: 8 },   // upright lotus petals
  { name: 'panel', px: 160, h: 0.5, motifs: 4 },   // eight-pointed stars in relief, a rosette in each
];
const TRIM_PAD = 20;

/** Relief (m outwards) of a trim row: u across one motif (0–1), t up the row (0–1). */
const TRIM_RELIEF = {
  bead(u, t) {
    if (t < 0.2) return 0.010;
    if (t > 0.8) return 0.016;
    const y = (t - 0.5) / 0.27;
    const b = 1 - ((u - 0.36) / 0.31) ** 2 - y * y, r = 1 - ((u - 0.84) / 0.085) ** 2 - (y / 0.8) ** 2;
    return Math.max(0.016 * Math.sqrt(Math.max(0, b)), 0.011 * Math.sqrt(Math.max(0, r)));
  },
  cornice(u, t) {
    if (t < 0.09) return 0.004;
    if (t < 0.36) { const s = (t - 0.09) / 0.27; return 0.004 + 0.018 * (1 - Math.sqrt(Math.max(0, 1 - s * s))); } // hollow
    if (t < 0.43) return 0.026;
    if (t < 0.48) return 0.014;
    if (t < 0.76) { const s = (t - 0.48) / 0.28; return 0.016 + 0.020 * Math.sin(s * Math.PI * 0.5); } // round
    if (t < 0.81) return 0.022;
    return 0.040;
  },
  lotus(u, t) {
    if (t < 0.09 || t > 0.9) return 0.024;
    if (t < 0.13 || t > 0.86) return 0.002;
    const s = (t - 0.13) / 0.73;
    const petal = (c, reach) => {
      const q = s / reach;
      if (q >= 1) return 0;
      const w = 0.47 * (q < 0.5 ? 0.82 + 0.18 * Math.sin(q * Math.PI) : Math.cos((q - 0.5) * Math.PI) ** 0.75);
      let d = Math.abs(u - c); d = Math.min(d, 1 - d) / Math.max(w, 1e-3);
      if (d >= 1) return 0;
      const rim = smoothstep(0.66, 0.8, d) * (1 - smoothstep(0.9, 1, d));
      const vein = 1 - smoothstep(0.04, 0.13, d);
      return 0.011 * Math.sqrt(1 - d * d) + 0.007 * rim + 0.004 * vein * (1 - q);
    };
    const front = petal(0.5, 0.86);
    return front > 0 ? 0.008 + front : petal(0, 1) * 0.75;
  },
  panel(u, t) {
    if (t < 0.07 || t > 0.93) return 0.026;
    if (t < 0.1 || t > 0.9) return 0.002;
    const x = u - 0.5, y = (t - 0.5) / 0.8, ax = Math.abs(x), ay = Math.abs(y), w = 0.05;
    const square = Math.abs(Math.max(ax, ay) - 0.3), diamond = Math.abs(ax + ay - 0.424) / 1.414; // the star
    const tie = Math.max(ax, ay) > 0.3 ? Math.min(ax, ay) : 1;                                     // joins it to the next
    const edge = 0.5 - ax;
    const d = Math.min(square, diamond, tie, edge);
    const line = d < w ? 0.018 * Math.cos((d / w) * Math.PI * 0.5) ** 0.6 : 0;
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    const rr = r / (0.15 * (0.82 + 0.18 * Math.abs(Math.cos(a * 4))));
    const rose = rr < 1 ? 0.016 * Math.sqrt(1 - rr * rr) * (0.7 + 0.3 * Math.abs(Math.cos(a * 4))) : 0;
    return Math.max(line, rose);
  },
};

function genTrim(S, aniso, seed = 121) {
  const c = new Canvas(S), k = S / 512, rnd = mulberry32(seed);
  const reds = [[196, 160, 120], [184, 146, 110], [206, 172, 132], [190, 152, 114]]; // the buff stone's (genSandstone)
  const rows = [];
  let y0 = 0;
  for (const r of TRIM_ROWS) {
    rows.push({ ...r, y0: y0 * k, p0: (y0 + TRIM_PAD / 2) * k, n: r.px * k, dens: r.px * k / r.h, tone: [rnd(), rnd()] });
    y0 += r.px + TRIM_PAD;
  }
  const relief = new Float32Array(S * S), rowOf = new Array(S);
  for (let y = 0; y < S; y++) {
    const r = rowOf[y] = rows.findLast((q) => y >= q.y0);
    const t = clamp((y + 0.5 - r.p0) / r.n, 0, 1), v = y / S;
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S, m = r.motifs || 1;
      relief[y * S + x] = TRIM_RELIEF[r.name](fract(u * m), t) + tfbm(u, v, 40, 3, seed + 3) * 0.0008;
    }
  }
  // how far a point lies below its surroundings: the cavities hold dirt, the high parts are rubbed clean
  const R = Math.max(2, Math.round(5 * k)), mid = new Float32Array(S * S), low = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0; for (let d = -R; d <= R; d++) s += relief[y * S + ((x + d + S) % S)]; mid[y * S + x] = s / (2 * R + 1); }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let s = 0; for (let d = -R; d <= R; d++) s += mid[clamp(y + d, 0, S - 1) * S + x]; low[y * S + x] = s / (2 * R + 1); }
  for (let y = 0; y < S; y++) {
    const r = rowOf[y], v = y / S;
    for (let x = 0; x < S; x++) {
      const i = y * S + x, u = x / S;
      const half = u < 0.5 ? 0 : 1, du = Math.min(fract(u * 2), 1 - fract(u * 2)) * 0.5 * S; // two stones to the sheet
      const fine = tfbm(u, v, 64, 3, seed + 5), blot = tfbm(u, v, 6, 3, seed + 7);
      const chip = smoothstep(0.34, 0.5, tfbm(u, v, 14, 3, seed + 9)); // worn places: the carving rubbed down
      let z = relief[i];
      z = lerp(z, low[i], chip * 0.7);
      const cav = clamp((low[i] - z) / 0.0065, 0, 1), high = clamp((z - low[i]) / 0.008, 0, 1);
      const tone = r.tone[half];
      let col = mix3(reds[0], reds[1 + Math.floor(tone * 3) % 3], 0.5);
      const sh = 1 + blot * 0.12 + fine * 0.06 - cav * 0.46 + high * 0.08;
      col = [col[0] * sh, col[1] * sh * (1 - cav * 0.03), col[2] * sh * (1 - cav * 0.06)];
      let rough = 0.84 + cav * 0.12 - high * 0.04 + fine * 0.04;
      if (du < 1.2 * k) { col = [164, 144, 118]; z -= 0.005; rough = 0.97; }
      c.set(i, col[0], col[1], col[2], z * r.dens, rough); // relief in pixels, whatever the row's density
    }
  }
  const set = c.build(0.85, aniso, 1); // (a slope is taken across two pixels: 0.5 is true to the relief; it reads better cut deeper)
  set.rows = rows.map((r) => ({ name: r.name, h: r.h, motifs: r.motifs, v0: r.p0 / S, v1: (r.p0 + r.n) / S }));
  return set;
}

// ---------------------------------------------------------------- lime plaster
// 3 m tile: trowelled lime wash, a little uneven, worn thin in places, with hairline cracks.
function genPlaster(S, aniso, seed = 131) {
  const c = new Canvas(S), span = 3, pxPerM = S / span;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const big = tfbm(u, v, 3, 4, seed), mid = tfbm(u, v, 9, 3, seed + 2), fine = tfbm(u, v, 60, 3, seed + 4);
      // the trowel's sweeps: long shallow arcs
      const sweep = tfbm(u + big * 0.02, v, 4, 2, seed + 6) * 0.6 + pnoise2(u * 5 + mid * 0.5, v * 22 + big * 2, 5, 22, seed + 8) * 0.4;
      // worn patches, soft and many: one sharp flake in the tile would dot a palace wall every few metres
      const worn = smoothstep(0.05, 0.4, tfbm(u, v, 7, 5, seed + 10));
      const cr = Math.abs(tfbm(u, v, 4, 5, seed + 12)), where = smoothstep(0.05, 0.3, tfbm(u, v, 3, 2, seed + 14));
      const crack = (1 - smoothstep(0.0, 0.010, cr)) * where;
      const k = 1 + big * 0.10 + sweep * 0.05 + fine * 0.03;
      let col = mix3([222, 208, 182], [206, 186, 152], smoothstep(0.1, 0.5, mid) * 0.6); // the wash thinner in places
      col = mix3(col, [200, 178, 146], worn * 0.35);
      col = mix3(col, [150, 126, 98], crack * 0.45);
      const h = sweep * 0.0016 + big * 0.002 + fine * 0.0004 - worn * 0.0006 - crack * 0.0014;
      c.set(y * S + x, col[0] * k, col[1] * k, col[2] * k, h, 0.86 + worn * 0.06 - sweep * 0.05 + fine * 0.03);
    }
  }
  return c.build(pxPerM * 0.9, aniso, span);
}

// ---------------------------------------------------------------- marble
function genMarble(S, aniso, seed = 51) {
  const c = new Canvas(S);
  const span = 2, pxPerM = S / span;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const t = tfbm(u, v, 3, 5, seed);
      const vein = Math.abs(Math.sin((u * 4 + v * 2 + t * 3.2) * Math.PI));
      const vein2 = Math.abs(Math.sin((u * 1 - v * 5 + tfbm(u, v, 5, 4, seed + 2) * 4) * Math.PI));
      const vd = (1 - smoothstep(0.0, 0.06, vein)) * 0.6 + (1 - smoothstep(0.0, 0.03, vein2)) * 0.35;
      const yel = tfbm(u, v, 4, 4, seed + 4) * 0.5 + 0.5;
      // joints every 1 m
      const jx = Math.min(fract(u * 2), 1 - fract(u * 2)) * pxPerM / 2 * 1;
      const jy = Math.min(fract(v * 2), 1 - fract(v * 2)) * pxPerM / 2 * 1;
      const joint = Math.min(jx, jy) < 0.003 * pxPerM;
      let col = mix3([232, 226, 214], [150, 146, 140], vd);
      col = mix3(col, [222, 200, 160], smoothstep(0.55, 0.85, yel) * 0.5);
      const fine = tfbm(u, v, 64, 2, seed + 6);
      let h = fine * 0.0003 - vd * 0.0002;
      if (joint) { col = [120, 112, 100]; h = -0.003; }
      c.set(y * S + x, col[0], col[1], col[2], h, joint ? 0.9 : 0.32 + yel * 0.2 + fine * 0.05);
    }
  }
  return c.build(pxPerM * 0.8, aniso, span);
}

// ---------------------------------------------------------------- terracotta (clay pots)
function genTerracotta(S, aniso, seed = 61) {
  const c = new Canvas(S);
  const span = 1;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const rings = Math.sin(v * 140 * Math.PI + tfbm(u, v, 4, 2, seed) * 2) * 0.5 + 0.5;
      const blot = tfbm(u, v, 6, 4, seed + 2);
      const salt = smoothstep(0.25, 0.6, tfbm(u, v, 5, 5, seed + 4));
      const fine = tfbm(u, v, 60, 2, seed + 6);
      let col = mix3([170, 88, 54], [140, 70, 44], blot * 0.5 + 0.5);
      col = mix3(col, [206, 182, 160], salt * 0.55);
      const k = 1 + fine * 0.08 + (rings - 0.5) * 0.05;
      c.set(y * S + x, col[0] * k, col[1] * k, col[2] * k, rings * 0.0004 + fine * 0.0003 + salt * 0.0003, 0.8 + salt * 0.15);
    }
  }
  return c.build(S * 0.7, aniso, span);
}

// ---------------------------------------------------------------- packed earth
// 3 m tile of trodden sandy earth: dusty light patches, darker damp hollows, pebbles, straw and dung bits.
function genEarth(S, aniso, seed = 91) {
  const c = new Canvas(S);
  const rnd = mulberry32(seed);
  const cells = makeCells(90, rnd);
  const tmp = [0, 0, 0];
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const big = tfbm(u, v, 3, 4, seed) * 0.5 + 0.5;
      const mid = tfbm(u, v, 9, 3, seed + 3);
      const fine = tfbm(u, v, 70, 2, seed + 5);
      worley(cells, u, v, tmp);
      const pebble = smoothstep(0.022, 0.012, tmp[0]) * (tfbm(u, v, 40, 1, seed + 9) > -0.1 ? 1 : 0);
      const hollow = smoothstep(0.55, 0.85, big);
      const dust = smoothstep(0.35, 0.05, big);
      // straw: short thin streaks
      const st = Math.abs(Math.sin((u * 0.8 + v * 1.7) * 260 + tfbm(u, v, 12, 2, seed + 11) * 8));
      const straw = smoothstep(0.985, 0.998, st) * smoothstep(0.45, 0.7, tfbm(u, v, 6, 2, seed + 13) * 0.5 + 0.5);
      let col = mix3([150, 116, 84], [118, 88, 62], hollow);
      col = mix3(col, [184, 156, 120], dust * 0.7);
      col = mix3(col, [104, 92, 80], pebble * 0.85);
      col = mix3(col, [196, 168, 104], straw * 0.8);
      const k = 1 + fine * 0.12 + mid * 0.06;
      const h = mid * 0.0012 + fine * 0.0004 + pebble * 0.0025 - hollow * 0.001 + straw * 0.0004;
      c.set(y * S + x, col[0] * k, col[1] * k, col[2] * k, h, 0.92 - pebble * 0.2 + hollow * 0.05);
    }
  }
  return c.build(S * 0.5, aniso, 3);
}

// ---------------------------------------------------------------- leather
function genLeather(S, aniso, seed = 71) {
  const c = new Canvas(S);
  const rnd = mulberry32(seed);
  const cells = makeCells(40, rnd);
  const tmp = [0, 0, 0];
  const span = 0.25;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      worley(cells, u, v, tmp);
      const crease = smoothstep(0.0, 0.12, tmp[1] - tmp[0]);
      const wear = tfbm(u, v, 4, 4, seed + 2) * 0.5 + 0.5;
      const big = Math.abs(tfbm(u, v, 3, 3, seed + 4));
      let col = mix3([92, 56, 34], [124, 82, 50], smoothstep(0.5, 0.9, wear));
      col = mix3(col, [58, 34, 22], (1 - crease) * 0.5 + (big < 0.03 ? 0.4 : 0));
      const h = crease * 0.0006 - (big < 0.03 ? 0.0006 : 0);
      c.set(y * S + x, col[0], col[1], col[2], h, 0.58 + (1 - crease) * 0.2 - wear * 0.1);
    }
  }
  return c.build(S * 0.25, aniso, span);
}

// ---------------------------------------------------------------- skin
function genSkin(S, aniso, seed = 81) {
  const c = new Canvas(S);
  const span = 0.15;
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const mott = tfbm(u, v, 4, 4, seed) * 0.5 + 0.5;
      const red = tfbm(u, v, 8, 3, seed + 2) * 0.5 + 0.5;
      const pore = pnoise2(x * 0.7, y * 0.7, S * 0.7, S * 0.7, seed + 4);
      let col = mix3([182, 136, 110], [164, 118, 94], mott);
      col = mix3(col, [182, 112, 96], smoothstep(0.55, 0.9, red) * 0.3);
      const h = -(pore > 0.55 ? (pore - 0.55) : 0) * 0.0004 + mott * 0.0001;
      c.set(y * S + x, col[0], col[1], col[2], h, 0.52 + (pore > 0.55 ? 0.08 : 0) + mott * 0.06);
    }
  }
  return c.build(S * 0.5, aniso, span);
}

// ---------------------------------------------------------------- jali lattice (alpha in colour map)
function genJali(S, aniso, seed = 91) {
  const c = new Canvas(S);
  const N = 4; // pattern cells per tile
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const cu = fract(u * N) - 0.5, cv = fract(v * N) - 0.5;
      // eight-pointed star lattice: squares + diagonals + rings
      const dSq = 0.5 - Math.max(Math.abs(cu), Math.abs(cv));
      const dDi = Math.abs(Math.abs(cu) + Math.abs(cv) - 0.5) / 1.414;
      const r = Math.sqrt(cu * cu + cv * cv);
      const dRing = Math.abs(r - 0.2);
      const dStar = Math.abs(Math.max(Math.abs(cu), Math.abs(cv)) - 0.2);
      const d = Math.min(dSq, dDi, dRing, dStar * 1.2);
      const w = 0.035;
      const solid = d < w;
      const prof = solid ? Math.cos((d / w) * Math.PI * 0.5) : 0;
      const n = tfbm(u, v, 16, 2, seed) * 0.08;
      const k = 0.85 + prof * 0.2 + n;
      c.set(y * S + x, 176 * k, 104 * k, 74 * k, prof * 0.004, 0.85, 0, solid ? 255 : 0);
    }
  }
  return c.build(S * 0.8, aniso, 0.6);
}

// ---------------------------------------------------------------- utility textures
function genGrime(S) {
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const i = (y * S + x) * 4;
      data[i] = (tfbm(u, v, 3, 5, 101) * 0.5 + 0.5) * 255;
      data[i + 1] = clamp((pnoise2(u * 24, v * 2, 24, 2, 103) * 0.6 + tfbm(u, v, 8, 3, 104) * 0.4) * 0.5 + 0.5, 0, 1) * 255;
      data[i + 2] = (tfbm(u, v, 6, 4, 105) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const t = dataTex(data, S, { aniso: 1 });
  return t;
}

function genWaterNormal(S) {
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    h[y * S + x] = tfbm(u, v, 4, 5, 201);
  }
  return dataTex(heightToNormal(h, S, S * 0.05), S, { aniso: 2 });
}

function genSoot(S) {
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S - 0.5, v = y / S;
    const w = 0.18 + v * 0.22;
    const n = tfbm(x / S, y / S, 4, 4, 301) * 0.12;
    const d = Math.abs(u) / w + n;
    const a = (1 - smoothstep(0.3, 1.0, d)) * smoothstep(0.0, 0.25, v) * (1 - smoothstep(0.55, 1.0, v));
    const i = (y * S + x) * 4;
    data[i] = 24; data[i + 1] = 18; data[i + 2] = 14; data[i + 3] = clamp(a * 255, 0, 255);
  }
  const t = dataTex(data, S, { srgb: true, aniso: 1 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function genStain(S, seed) {
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S - 0.5, v = y / S - 0.5;
    const n = tfbm(x / S, y / S, 3, 5, seed) * 0.35;
    const d = Math.sqrt(u * u + v * v) * 2 + n;
    const a = (1 - smoothstep(0.45, 0.95, d)) * 0.8;
    const ring = (1 - smoothstep(0.0, 0.08, Math.abs(d - 0.85))) * 0.25;
    const i = (y * S + x) * 4;
    data[i] = 40; data[i + 1] = 30; data[i + 2] = 22; data[i + 3] = clamp((a + ring) * 255, 0, 255);
  }
  const t = dataTex(data, S, { srgb: true, aniso: 1 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function genSprite(S) {
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x + 0.5) / S - 0.5, v = (y + 0.5) / S - 0.5;
    const d = Math.sqrt(u * u + v * v) * 2;
    const a = Math.pow(1 - smoothstep(0, 1, d), 1.6);
    const i = (y * S + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255; data[i + 3] = a * 255;
  }
  const t = dataTex(data, S, { aniso: 1 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ---------------------------------------------------------------- public API
/** Stripes (and weft) with their colours pulled towards the palette's dyes. */
const dyed = (stripes, weft) => Object.assign(stripes.map((s) => ({ ...s, c: dyeRGB(s.c) })), { weft: dyeRGB(weft) });

export async function generateTextures(size, aniso, onProgress = () => {}) {
  const T = {};
  const small = Math.max(256, size / 2);
  const steps = [
    ['sandstone', () => genSandstone(size, aniso, 11, 'red')],
    ['buffstone', () => genSandstone(small, aniso, 17, 'buff')],
    ['paving', () => genPaving(size, aniso)],
    ['wood', () => genWood(small, aniso)],
    ['clothStriped', () => genCloth(small, aniso, 3, dyed([
      { to: 0.08, c: [150, 36, 28] }, { to: 0.1, c: [214, 150, 44] }, { to: 0.14, c: [150, 36, 28] }, { to: 0.16, c: [36, 40, 74] },
      { to: 0.42, c: [150, 36, 28] }, { to: 0.5, c: [214, 196, 160] }, { to: 0.58, c: [150, 36, 28] }, { to: 0.6, c: [36, 40, 74] },
      { to: 0.64, c: [150, 36, 28] }, { to: 0.66, c: [214, 150, 44] }, { to: 1.0, c: [150, 36, 28] }], [170, 70, 46]))],
    ['clothStriped2', () => genCloth(small, aniso, 7, dyed([
      { to: 0.2, c: [40, 52, 96] }, { to: 0.24, c: [214, 196, 160] }, { to: 0.26, c: [40, 52, 96] }, { to: 0.3, c: [214, 196, 160] },
      { to: 0.7, c: [40, 52, 96] }, { to: 0.74, c: [200, 132, 48] }, { to: 1.0, c: [40, 52, 96] }], [60, 66, 100]))],
    ['clothPlain', () => genCloth(small, aniso, 5, null)],
    ['metal', () => genMetal(Math.max(256, size / 4), aniso)],
    ['marble', () => genMarble(small, aniso)],
    ['terracotta', () => genTerracotta(small, aniso)],
    ['earth', () => genEarth(small, aniso)],
    ['leather', () => genLeather(256, aniso)],
    ['skin', () => genSkin(256, aniso)],
    ['jali', () => genJali(small, aniso)],
    ['trim', () => genTrim(size, aniso)],
    ['plaster', () => genPlaster(small, aniso)],
    ['misc', () => ({ grime: genGrime(256), water: genWaterNormal(256), soot: genSoot(128), stain: genStain(128, 401), stain2: genStain(128, 409), sprite: genSprite(64) })],
  ];
  for (let s = 0; s < steps.length; s++) {
    const [name, fn] = steps[s];
    onProgress(s / steps.length, name);
    await nextFrame();
    const r = fn();
    if (name === 'metal') { T.iron = r.iron; T.brass = r.brass; }
    else if (name === 'misc') Object.assign(T, r);
    else T[name] = r;
  }
  onProgress(1, 'done');
  return T;
}
