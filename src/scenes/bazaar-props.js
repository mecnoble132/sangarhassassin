// Props for the bazaar (bazaar.js): printed cloth, the inside of a cloth shop, market stalls and
// their goods, and the small things on the ground that make a lane look used. Everything goes
// through the Greybox builder (gb.B), so it merges into one mesh per material.
//
// Printed cloth is painted on canvases (256 px = 0.5 m): bandhani (tie-dye dots), leheriya (wave-dyed
// diagonal stripes), ajrakh (block-printed stars on indigo or madder), sanganeri (small flowers on cream),
// a cotton check, and a chunri (dots in diamonds). They keep the woven cloth's normal map.
import * as THREE from 'three';
import { box, lathe } from '../world.js';
import { matFromSet, untextured, flat as palette } from '../render/materials.js';
import { bolt, printLayers } from '../render/bolts.js';
import { bar } from './dressing.js';
import { mulberry32 } from '../utils.js';
import { towardDye } from '../data/palette.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// print colours are pulled towards the palette's dyes (data/palette.js), keeping the pattern's variety
const css = (c) => '#' + towardDye(c, 0.5).toString(16).padStart(6, '0');

// ------------------------------------------------------------------ printed cloth

export const PRINTS = ['bandhaniRed', 'bandhaniYellow', 'leheriya', 'ajrakhIndigo', 'ajrakhMadder', 'sanganeri', 'check', 'chunri'];

function printCanvas(draw, seed) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), r = mulberry32(seed);
  draw(x, S, r);
  // hand-dyed, sun-faded: blotches of lighter and darker, and a fine speckle
  for (let i = 0; i < 40; i++) {
    const gx = r() * S, gy = r() * S, g = x.createRadialGradient(gx, gy, 0, gx, gy, 20 + r() * 60);
    const k = r() < 0.5;
    g.addColorStop(0, k ? 'rgba(255,240,210,0.10)' : 'rgba(20,10,0,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  const img = x.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(img, 0, 0);
  return c;
}

// wrap-around helper: draw f at (x, y) and at its copies across the tile's edges
function tiled(S, x, y, rad, f) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    const X = x + ox, Y = y + oy;
    if (X > -rad && X < S + rad && Y > -rad && Y < S + rad) f(X, Y);
  }
}

const DRAW = {
  bandhaniRed: (x, S, r) => bandhani(x, S, r, 0x9a1418, [0xf2e8d0, 0xe8b830, 0xf2e8d0]),
  bandhaniYellow: (x, S, r) => bandhani(x, S, r, 0xd8a01a, [0x8a1418, 0x2f6a3a, 0xf4ecd8]),
  leheriya: (x, S) => {
    const cols = [0xc8243a, 0xe8b830, 0x2f7a5a, 0xe86a2a, 0x3a3a8a];
    const img = x.createImageData(S, S), d = img.data;
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const u = (px + py) / S * 6 + Math.sin(py / S * Math.PI * 8) * 0.12;
      const f = u - Math.floor(u), band = Math.floor(u) % cols.length;
      const c = f < 0.12 ? 0xf2e8d0 : cols[(band + cols.length) % cols.length];
      const i = (py * S + px) * 4; d[i] = c >> 16; d[i + 1] = (c >> 8) & 255; d[i + 2] = c & 255; d[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
  },
  ajrakhIndigo: (x, S, r) => ajrakh(x, S, r, 0x1c2a5a, 0x8a1a1a, 0xe8e0cc),
  ajrakhMadder: (x, S, r) => ajrakh(x, S, r, 0x7a1616, 0x1a1a2a, 0xe8d8b8),
  sanganeri: (x, S, r) => {
    x.fillStyle = css(0xeee4cc); x.fillRect(0, 0, S, S);
    const n = 6, step = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const cx = (i + (j % 2) * 0.5) * step + step / 2, cy = j * step + step / 2;
      tiled(S, cx, cy, 20, (X, Y) => {
        x.fillStyle = css(0x3e6a2a);
        for (const s of [-1, 1]) { x.beginPath(); x.ellipse(X + s * 7, Y + 7, 6, 3, s * 0.6, 0, Math.PI * 2); x.fill(); }
        x.fillStyle = css(r() < 0.5 ? 0xb8241e : 0xc85a2a);
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; x.beginPath(); x.arc(X + Math.cos(a) * 5, Y - 2 + Math.sin(a) * 5, 4, 0, Math.PI * 2); x.fill(); }
        x.fillStyle = css(0xe8b830); x.beginPath(); x.arc(X, Y - 2, 2.5, 0, Math.PI * 2); x.fill();
        x.strokeStyle = 'rgba(30,20,15,0.8)'; x.lineWidth = 0.8;
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; x.beginPath(); x.arc(X + Math.cos(a) * 5, Y - 2 + Math.sin(a) * 5, 4, 0, Math.PI * 2); x.stroke(); }
      });
    }
  },
  check: (x, S) => {
    x.fillStyle = css(0xd8c8a0); x.fillRect(0, 0, S, S);
    const bands = [[0, 40, 'rgba(40,52,110,0.75)'], [60, 12, 'rgba(160,30,30,0.7)'], [100, 36, 'rgba(40,52,110,0.75)'], [160, 8, 'rgba(230,180,50,0.8)'], [190, 30, 'rgba(160,30,30,0.6)']];
    for (const [p, w, c] of bands) { x.fillStyle = c; x.fillRect(p, 0, w, S); x.fillRect(0, p, S, w); }
  },
  chunri: (x, S, r) => {
    x.fillStyle = css(0xb8202a); x.fillRect(0, 0, S, S);
    const n = 4, step = S / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const cx = i * step + step / 2, cy = j * step + step / 2;
      for (let k = -3; k <= 3; k++) for (const [dx, dy] of [[k, 3 - Math.abs(k)], [k, -(3 - Math.abs(k))]]) {
        tiled(S, cx + dx * 9, cy + dy * 9, 6, (X, Y) => { x.fillStyle = css(0xf2e0a0); x.beginPath(); x.arc(X, Y, 2.6, 0, Math.PI * 2); x.fill(); });
      }
      tiled(S, cx, cy, 6, (X, Y) => { x.fillStyle = css(0xf4ecd8); x.beginPath(); x.arc(X, Y, 4, 0, Math.PI * 2); x.fill(); });
    }
  },
};

function bandhani(x, S, r, base, dots) {
  x.fillStyle = css(base); x.fillRect(0, 0, S, S);
  const n = 16, step = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + (j % 2) * 0.5) * step + (r() - 0.5) * 3, cy = j * step + step / 2 + (r() - 0.5) * 3;
    // a diamond of brighter dots every few cells
    const di = Math.abs((i % 8) - 4) + Math.abs((j % 8) - 4);
    const c = dots[di === 3 ? 1 : di === 0 ? 2 : 0];
    tiled(S, cx, cy, 5, (X, Y) => {
      x.fillStyle = css(c); x.beginPath(); x.arc(X, Y, 2.8, 0, Math.PI * 2); x.fill();
      x.fillStyle = css(base); x.beginPath(); x.arc(X, Y, 1.0, 0, Math.PI * 2); x.fill(); // the tied centre
    });
  }
}

function ajrakh(x, S, r, base, ink, light) {
  x.fillStyle = css(base); x.fillRect(0, 0, S, S);
  const n = 4, step = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = i * step + step / 2, cy = j * step + step / 2;
    // an eight-pointed star in the light colour, its centre in ink, a dot ring round it
    x.fillStyle = css(light); x.beginPath();
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, rr = k % 2 ? 11 : 26; x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    x.closePath(); x.fill();
    x.fillStyle = css(ink); x.beginPath(); x.arc(cx, cy, 8, 0, Math.PI * 2); x.fill();
    x.fillStyle = css(light); x.beginPath(); x.arc(cx, cy, 3, 0, Math.PI * 2); x.fill();
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + Math.PI / 4; x.fillStyle = css(light); x.beginPath(); x.arc(cx + Math.cos(a) * step * 0.5, cy + Math.sin(a) * step * 0.5, 4, 0, Math.PI * 2); x.fill(); }
  }
  // the grid of fine lines the blocks leave
  x.strokeStyle = css(ink); x.lineWidth = 2;
  for (let k = 0; k <= n; k++) { x.beginPath(); x.moveTo(k * step, 0); x.lineTo(k * step, S); x.stroke(); x.beginPath(); x.moveTo(0, k * step); x.lineTo(S, k * step); x.stroke(); }
}

/** Add the printed cloth, fruit and other prop materials to the scene's material set (once). */
/** Small props that needn't cast shadows (they're tiny, and each shadow pass costs their triangles again). */
export const NO_CAST = ['mango', 'pomegranate', 'banana', 'onion', 'potato', 'lime', 'marigold', 'marigoldY', 'mangoLeaf', 'brass', 'iron', 'ledger', 'lampFlame', 'drain', 'hay', 'turmeric', 'chilli', 'henna', 'rope', 'gaddi'];

export function propMats(mats, T) {
  if (mats.bandhaniRed) return;
  printLayers(PRINTS.map((k, i) => printCanvas(DRAW[k], 101 + i * 13)))
    .forEach((print, i) => { mats[PRINTS[i]] = bolt(T.clothPlain, { normalScale: 1.0, span: 0.5, print }); });
  const flat = (color, roughness = 0.6, o = {}) => palette(color, roughness, o); // one palette mesh per chunk (chunks.js)
  Object.assign(mats, {
    mango: flat(0xe0a024, 0.5), pomegranate: flat(0x9a1c1c, 0.45), banana: flat(0xe2cc48, 0.6), onion: flat(0x8a3a4a, 0.5),
    potato: flat(0xa88a62, 0.95), lime: flat(0x7aa032, 0.5), marigold: flat(0xf08a10, 0.85), marigoldY: flat(0xf2c020, 0.85),
    mangoLeaf: flat(0x2f5a22, 0.7, { side: THREE.DoubleSide }), ledger: flat(0x8a1a14, 0.8), lampFlame: untextured({ color: 0x220c02, roughness: 1, emissive: new THREE.Color(1, 0.6, 0.2), emissiveIntensity: 2 }),
    wicker: matFromSet(T.clothPlain, { color: 0xa88850, normalScale: 2.2, span: 0.12 }),
    drain: flat(0x3a3430, 0.35),
  });
}

// ------------------------------------------------------------------ inside a cloth shop

/**
 * A pigeon-hole cabinet against the shop's back wall, filled with folded cloth.
 * x: the wall; dir: which way the shop faces (±x); zc, wz: centre and width; y0: floor of the cabinet.
 */
export function clothCabinet(gb, x, dir, zc, wz, y0, rnd) {
  const depth = 0.48, top = 2.95, rows = 4, cols = Math.max(2, Math.round((wz - 0.5) / 0.75));
  const w = wz - 0.5, cw = w / cols, rh = (top - y0) / rows;
  const cx = x + dir * depth / 2;
  gb.B.add('woodDark', box(0.03, top - y0, w).translate(x + dir * 0.02, (y0 + top) / 2, zc));                // back panel
  for (let k = 0; k <= rows; k++) gb.B.add('wood', box(depth, 0.035, w + 0.06).translate(cx, y0 + k * rh, zc)); // shelves
  for (let k = 0; k <= cols; k++) gb.B.add('wood', box(depth, top - y0, 0.04).translate(cx, (y0 + top) / 2, zc - w / 2 + k * cw)); // dividers
  gb.B.add('woodDark', box(depth + 0.1, 0.12, w + 0.16).translate(cx + dir * 0.04, top + 0.06, zc));          // cornice
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const z = zc - w / 2 + (c + 0.5) * cw, yb = y0 + r * rh + 0.02;
    if (rnd() < 0.08) continue; // an empty hole now and then
    if (rnd() < 0.22) {
      // rolled bolts, ends showing
      const n = Math.floor((cw - 0.06) / 0.15);
      for (let k = 0; k < n; k++) {
        const rad = 0.06 + rnd() * 0.012;
        gb.B.add(pick(rnd), new THREE.CylinderGeometry(rad, rad, depth - 0.06, 10).rotateZ(Math.PI / 2).translate(cx, yb + rad, z - cw / 2 + 0.08 + k * 0.15));
      }
      continue;
    }
    // folded lengths stacked to near the shelf above, each a little offset and skewed
    let y = yb;
    const full = rh - 0.06 - rnd() * rh * 0.35;
    while (y < yb + full) {
      const t = 0.045 + rnd() * 0.035;
      gb.B.add(pick(rnd), box(depth - 0.08 - rnd() * 0.05, t, cw - 0.09 - rnd() * 0.04).rotateY((rnd() - 0.5) * 0.06).translate(cx + dir * (rnd() - 0.5) * 0.03, y + t / 2, z + (rnd() - 0.5) * 0.02));
      y += t + 0.004;
    }
  }
}

/** Which cloth a bolt is made of: mostly plain silks, some prints. */
function pick(rnd) { return rnd() < 0.55 ? 'silk' + Math.floor(rnd() * 9) : PRINTS[Math.floor(rnd() * PRINTS.length)]; }
export { pick as pickCloth };

/** Round cushions, the cash box, a ledger, the measuring rod and a brass water pot on the gaddi. */
export function gaddiProps(gb, x, dir, zc, wz, y, rnd) {
  // two round bolsters (masnad) against the cabinet
  for (const s of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.17, 0.17, 0.5, 14).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
    gb.B.add(rnd() < 0.5 ? 'ajrakhMadder' : 'sanganeri', g.translate(x + dir * 0.75, y + 0.17, zc + s * (wz / 2 - 0.75)));
  }
  // the cash box (galla): a low wooden chest with brass corners, and the red cloth-bound ledger on it
  const bx = x + dir * 1.05, bz = zc + (rnd() - 0.5) * 0.6;
  gb.B.add('woodDark', box(0.36, 0.22, 0.5).translate(bx, y + 0.11, bz));
  gb.B.add('woodDark', box(0.4, 0.04, 0.54).rotateZ(dir * 0.12).translate(bx, y + 0.24, bz));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) gb.B.add('brass', box(0.05, 0.05, 0.05).translate(bx + sx * 0.18, y + 0.03, bz + sz * 0.25));
  gb.B.add('ledger', box(0.22, 0.05, 0.3).rotateY(0.2).translate(bx, y + 0.3, bz + 0.03));
  gb.B.add('gaddi', box(0.2, 0.04, 0.28).rotateY(0.2).translate(bx + dir * 0.005, y + 0.3, bz + 0.03));
  // the measuring rod (gaz), lying along the front
  gb.B.add('wood', box(0.03, 0.025, 0.92).translate(x + dir * 1.55, y + 0.015, zc + (rnd() - 0.5) * (wz - 1.4)));
  // a brass lota and tumbler
  const lz = zc + (rnd() < 0.5 ? -1 : 1) * (wz / 2 - 0.4);
  gb.B.add('brass', lathe([[0.02, 0], [0.07, 0.01], [0.09, 0.07], [0.07, 0.13], [0.035, 0.16], [0.045, 0.19]], 12).translate(x + dir * 1.4, y, lz), 'keep');
  gb.B.add('brass', lathe([[0.02, 0], [0.04, 0.005], [0.045, 0.09]], 10).translate(x + dir * 1.5, y, lz + 0.16), 'keep');
}

/** A brass oil lamp hung on chains from the beam, with a small flame. */
export function hangingLamp(gb, x, y, z) {
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; bar(gb, 'iron', V3(x, y, z), V3(x + Math.cos(a) * 0.09, y - 0.5, z + Math.sin(a) * 0.09), 0.006); }
  gb.B.add('brass', lathe([[0.01, 0], [0.09, 0.02], [0.12, 0.06], [0.125, 0.075]], 12).translate(x, y - 0.58, z), 'keep');
  gb.B.add('lampFlame', new THREE.ConeGeometry(0.018, 0.06, 6).translate(x + 0.09, y - 0.48, z));
  return new THREE.Vector3(x + 0.09, y - 0.46, z); // the flame (night-lamps.js makes it a light)
}

/** A marigold garland with mango leaves (toran) hung across a doorway, from a to b, sagging by sag. */
export function toran(gb, a, b, sag = 0.25, rnd = Math.random) {
  const n = Math.max(6, Math.round(a.distanceTo(b) / 0.07));
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * sag;
    gb.B.add(i % 3 ? 'marigold' : 'marigoldY', new THREE.IcosahedronGeometry(0.04, 0).translate(p.x, p.y, p.z));
    if (i % 4 === 2) { // a mango leaf hanging below
      const g = new THREE.PlaneGeometry(0.05, 0.16); g.translate(0, -0.08, 0).rotateY(rnd() * Math.PI).rotateX((rnd() - 0.5) * 0.3);
      gb.B.add('mangoLeaf', g.translate(p.x, p.y - 0.03, p.z));
    }
  }
  // strings of marigolds hanging down at either end
  for (const e of [a, b]) for (let k = 1; k < 9; k++) gb.B.add(k % 2 ? 'marigold' : 'marigoldY', new THREE.IcosahedronGeometry(0.038, 0).translate(e.x, e.y - k * 0.07, e.z));
}

/**
 * A cloth awning that sags between its wall edge and its front pole, with a scalloped valance.
 * Along z from z0 to z1; from the wall at x = xw (height yw) out to x = xf (height yf).
 */
export function saggingAwning(gb, mat, xw, yw, xf, yf, z0, z1) {
  const segU = 6, segV = 8;
  const g = new THREE.PlaneGeometry(1, 1, segU, segV), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5;
    const sag = Math.sin(u * Math.PI) * 0.12 + Math.sin(v * Math.PI) * Math.sin(u * Math.PI) * 0.06;
    p.setXYZ(i, xw + (xf - xw) * u, yw + (yf - yw) * u - sag, z0 + (z1 - z0) * v);
  }
  g.computeVertexNormals();
  gb.B.add(mat, g);
  // the valance: a strip of scallops hanging from the front edge
  const n = Math.max(3, Math.round(Math.abs(z1 - z0) / 0.3));
  for (let k = 0; k < n; k++) {
    const zz = z0 + (z1 - z0) * (k + 0.5) / n, w = Math.abs(z1 - z0) / n;
    const s = new THREE.CircleGeometry(w / 2, 8, Math.PI, Math.PI).rotateY(Math.PI / 2).translate(xf, yf, zz);
    gb.B.add(mat, s);
  }
  bar(gb, 'woodDark', V3(xf, yf + 0.01, z0), V3(xf, yf + 0.01, z1), 0.03, true);
}

// ------------------------------------------------------------------ market stalls

/**
 * A market stall: a raised wooden platform (takhat) on legs, a sloped display front, four bamboo
 * poles lashed at the top, a sagging printed canopy. Faces along yaw (yaw 0: the customer is at +z).
 * kind: 'fruit' | 'veg' | 'spice' | 'pots'. Returns the counter's front for a stallholder.
 */
export function marketStall(gb, x, z, yaw, kind, rnd, { rise = 0, parasol = false } = {}) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (lx, y, lz) => V3(x + lx * c + lz * s, y, z - lx * s + lz * c);
  const W = 2.4, D = 1.3, Y = 0.7;
  // the takhat: a plank top on four turned legs, a skirt board in front
  const top = box(W, 0.06, D); top.rotateY(yaw); const tp = at(0, Y, 0); top.translate(tp.x, tp.y, tp.z); gb.B.add('wood', top);
  for (const [lx, lz] of [[-W / 2 + 0.08, -D / 2 + 0.08], [W / 2 - 0.08, -D / 2 + 0.08], [-W / 2 + 0.08, D / 2 - 0.08], [W / 2 - 0.08, D / 2 - 0.08]]) {
    const p = at(lx, 0, lz);
    gb.B.add('woodDark', lathe([[0.045, 0], [0.055, 0.1], [0.035, 0.3], [0.05, 0.5], [0.04, Y]], 7).translate(p.x, 0, p.z), 'keep');
  }
  const skirt = box(W, 0.4, 0.03); skirt.rotateY(yaw); const sp = at(0, Y - 0.25, D / 2); skirt.translate(sp.x, sp.y, sp.z); gb.B.add('woodDark', skirt);
  gb.col.addBox(tp.x, tp.z, W / 2, D / 2, 0, Y + 0.05, yaw, { surface: 'wood' });
  const cloth = PRINTS[Math.floor(rnd() * PRINTS.length)];
  if (parasol) {
    // one tall pole behind and a round printed parasol over the whole stall
    const foot = at(0, 0, -D / 2 - 0.12);
    bar(gb, 'wood', foot, at(0, 2.75, -D / 2 - 0.12), 0.045, true);
    bar(gb, 'wood', at(0, 2.6, -D / 2 - 0.12), at(0, 2.55, 0.1), 0.03, true);
    const top = at(0, 2.55, 0.1);
    gb.B.add(cloth, new THREE.ConeGeometry(1.45, 0.5, 10, 1, true).translate(top.x, top.y, top.z)); // the prints are two-sided
    gb.col.addBox(foot.x, foot.z, 0.05, 0.05, 0, 2.75, 0, { climb: false, sight: false });
  } else {
    const lo = 2.15 + rise, hi = 2.5 + rise;
    // the poles: bamboo, lashed with rope at the top, the back pair taller
    const poles = [[-W / 2, D / 2 + 0.05, lo], [W / 2, D / 2 + 0.05, lo], [-W / 2, -D / 2 - 0.05, hi], [W / 2, -D / 2 - 0.05, hi]];
    for (const [lx, lz, h] of poles) {
      const a = at(lx, 0, lz), b = at(lx + (lx > 0 ? -0.02 : 0.02), h, lz);
      bar(gb, 'wood', a, b, 0.032, true);
      gb.B.add('rope', new THREE.CylinderGeometry(0.04, 0.04, 0.08, 7).translate(b.x, h - 0.12, b.z));
      gb.col.addBox(a.x, a.z, 0.04, 0.04, 0, h, 0, { climb: false, sight: false });
    }
    bar(gb, 'wood', at(-W / 2, lo, D / 2 + 0.05), at(W / 2, lo, D / 2 + 0.05), 0.028, true);
    bar(gb, 'wood', at(-W / 2, hi, -D / 2 - 0.05), at(W / 2, hi, -D / 2 - 0.05), 0.028, true);
    // the canopy: printed cloth sagging between the poles, its front edge scalloped
    const g = new THREE.PlaneGeometry(W + 0.3, D + 0.5, 6, 5), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i), lz = -p.getY(i), v = lz / (D + 0.5) + 0.5;
      const y = hi + (lo - hi) * v - Math.sin((lx / (W + 0.3) + 0.5) * Math.PI) * 0.1 * Math.sin(v * Math.PI);
      const q = at(lx, y + 0.03, lz); p.setXYZ(i, q.x, q.y, q.z);
    }
    g.computeVertexNormals();
    gb.B.add(cloth, g);
    for (let k = 0; k < 8; k++) {
      const lx = -W / 2 - 0.15 + (k + 0.5) * (W + 0.3) / 8, q = at(lx, lo + 0.03, D / 2 + 0.25);
      gb.B.add(cloth, new THREE.CircleGeometry((W + 0.3) / 16, 8, Math.PI, Math.PI).rotateY(yaw).translate(q.x, q.y, q.z));
    }
  }
  // the goods
  stallGoods(gb, at, Y + 0.03, W, D, kind, rnd, yaw);
  return at(0, 0, -D / 2 - 0.45);
}

function stallGoods(gb, at, y, W, D, kind, rnd, yaw) {
  if (kind === 'fruit' || kind === 'veg') {
    const types = kind === 'fruit' ? ['mango', 'pomegranate', 'banana', 'mango', 'lime', 'pomegranate'] : ['onion', 'potato', 'lime', 'onion', 'potato', 'lime'];
    for (let k = 0; k < 6; k++) {
      const lx = -W / 2 + 0.3 + (k % 3) * (W - 0.6) / 2, lz = k < 3 ? 0.28 : -0.3;
      const p = at(lx, y, lz);
      basket(gb, p.x, y, p.z, 0.27, rnd);
      fruitPile(gb, p.x, y + 0.1, p.z, 0.25, types[k], rnd);
    }
    scale(gb, at(W / 2 - 0.25, 2.1, 0.2), yaw);
  } else if (kind === 'spice') {
    const heaps = ['turmeric', 'chilli', 'henna', 'turmeric', 'chilli', 'potato'];
    for (let k = 0; k < 6; k++) {
      const lx = -W / 2 + 0.3 + (k % 3) * (W - 0.6) / 2, lz = k < 3 ? 0.3 : -0.28;
      const p = at(lx, y, lz);
      gb.B.add('brass', lathe([[0.01, 0], [0.2, 0.01], [0.27, 0.07], [0.28, 0.08]], 14).translate(p.x, y, p.z), 'keep');
      const h = new THREE.ConeGeometry(0.24, 0.2 + rnd() * 0.06, 12, 2); const hp = h.attributes.position;
      for (let i = 0; i < hp.count; i++) if (hp.getY(i) > 0) hp.setY(i, hp.getY(i) * (0.85 + Math.sin(i) * 0.1));
      h.computeVertexNormals();
      gb.B.add(heaps[k], h.translate(p.x, y + 0.15, p.z));
    }
    // open sacks on the ground in front, rolled down, heaped with whole spice
    for (const lx of [-0.6, 0.6]) {
      const p = at(lx, 0, D / 2 + 0.35);
      gb.B.add('burlap', lathe([[0.01, 0], [0.24, 0.02], [0.27, 0.25], [0.3, 0.36], [0.26, 0.4], [0.22, 0.36]], 12).translate(p.x, 0, p.z), 'keep');
      gb.B.add(rnd() < 0.5 ? 'chilli' : 'potato', new THREE.SphereGeometry(0.22, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(p.x, 0.34, p.z));
    }
    scale(gb, at(0, 2.2, 0), yaw);
  } else {
    for (let k = 0; k < 7; k++) {
      const p = at(-W / 2 + 0.25 + k * (W - 0.5) / 6, y, (k % 2 ? 0.25 : -0.25));
      const s = 0.5 + rnd() * 0.3;
      gb.B.add('pot', lathe([[0.02, 0], [0.12, 0.02], [0.2, 0.12], [0.23, 0.24], [0.19, 0.36], [0.1, 0.43], [0.09, 0.47], [0.115, 0.5]].map(([r, h]) => [r * s, h * s]), 12).translate(p.x, y, p.z), 'keep');
    }
    // stacked clay bowls and a row of pots on the ground
    for (let k = 0; k < 5; k++) { const p = at(-0.9 + k * 0.45, 0, D / 2 + 0.3); gb.B.add('pot', lathe([[0.02, 0], [0.16, 0.02], [0.22, 0.18], [0.2, 0.28], [0.12, 0.34], [0.13, 0.37]], 12).translate(p.x, 0, p.z), 'keep'); }
  }
}

/** A shallow woven basket. */
export function basket(gb, x, y, z, r, rnd) {
  gb.B.add('wicker', lathe([[0.01, 0], [r * 0.7, 0.01], [r * 0.95, 0.08], [r, 0.12], [r * 1.04, 0.13]], 14).translate(x, y, z), 'keep');
}

/** A heap of fruit or vegetables in a basket of radius r. */
export function fruitPile(gb, x, y, z, r, type, rnd) {
  if (type === 'banana') {
    for (let k = 0; k < 3; k++) {
      for (let f = 0; f < 6; f++) {
        const g = new THREE.TorusGeometry(0.14, 0.022, 5, 8, 1.1); g.rotateZ(-0.55 + (rnd() - 0.5) * 0.1).rotateY(f * 0.22 + k * 1.9);
        gb.B.add('banana', g.translate(x + (rnd() - 0.5) * 0.06, y + 0.02 + k * 0.05, z + (rnd() - 0.5) * 0.06));
      }
    }
    return;
  }
  const size = { mango: [0.055, 0.075], pomegranate: [0.06, 0.06], lime: [0.03, 0.03], onion: [0.045, 0.04], potato: [0.045, 0.035] }[type];
  const n = type === 'lime' ? 18 : 12;
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * (r - size[0]);
    const h = (1 - rr / r) * r * 0.5;
    const g = new THREE.IcosahedronGeometry(1, type === 'mango' || type === 'pomegranate' ? 1 : 0).scale(size[0], size[1], size[0] * 0.9).rotateZ(rnd() * 0.8).rotateY(rnd() * 3);
    gb.B.add(type, g.translate(x + Math.cos(a) * rr, y + h + size[1] * 0.5, z + Math.sin(a) * rr));
    if (type === 'pomegranate' && k % 2) gb.B.add('pomegranate', new THREE.CylinderGeometry(0.012, 0.02, 0.025, 5).translate(x + Math.cos(a) * rr, y + h + size[1] * 1.45, z + Math.sin(a) * rr));
  }
}

/** A hanging balance (tarazu): a beam on a cord, two brass pans on strings. */
export function scale(gb, p, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const along = (d) => V3(p.x + d * c, p.y, p.z - d * s);
  bar(gb, 'rope', V3(p.x, p.y + 0.15, p.z), V3(p.x, p.y, p.z), 0.005);
  bar(gb, 'woodDark', along(-0.25), along(0.25), 0.018);
  for (const d of [-0.24, 0.24]) {
    const e = along(d), pan = V3(e.x, e.y - 0.38, e.z);
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; bar(gb, 'rope', e, V3(pan.x + Math.cos(a) * 0.1, pan.y, pan.z + Math.sin(a) * 0.1), 0.003); }
    gb.B.add('brass', lathe([[0.01, 0], [0.09, 0.01], [0.12, 0.035]], 12).translate(pan.x, pan.y - 0.03, pan.z), 'keep');
  }
}

// ------------------------------------------------------------------ the ground

/** A stone drain (nali) along a lane edge: two kerb lines with a dark, damp channel between. */
export function drain(gb, x, z0, z1) {
  const len = Math.abs(z1 - z0), zc = (z0 + z1) / 2;
  gb.B.add('drain', box(0.2, 0.01, len).translate(x, 0.004, zc));
  for (const s of [-1, 1]) gb.B.add('buff', box(0.1, 0.05, len).translate(x + s * 0.15, 0.025, zc));
}

/** Litter on the ground: marigold petals, leaves, straw, a few dropped scraps of cloth. */
export function litter(gb, x0, z0, x1, z1, n, rnd) {
  for (let k = 0; k < n; k++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), r = rnd();
    // mostly straw and fallen petals; a dry leaf now and then; very rarely a thread-end of cloth
    const m = r < 0.4 ? 'marigold' : r < 0.55 ? 'mangoLeaf' : r < 0.985 ? 'hay' : pick(rnd);
    const s = m === 'hay' ? [0.14 + rnd() * 0.1, 0.008] : m === 'marigold' ? [0.025, 0.02] : m === 'mangoLeaf' ? [0.05, 0.022] : [0.08, 0.02];
    const g = new THREE.PlaneGeometry(s[0], s[1]).rotateX(-Math.PI / 2).rotateY(rnd() * Math.PI);
    gb.B.add(m, g.translate(x, 0.006 + rnd() * 0.002, z));
  }
}
