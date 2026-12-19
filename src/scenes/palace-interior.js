// The palace's interior detail (scenes/palace.js builds the rooms; this dresses them): painted dado panels
// and floral ceilings, inlaid floors, carpets, cusped arcades, chini-khana niches (rows of little arched
// shelves for flasks) and each room's furniture. All merged into the palace's per-material meshes.
// Colliders only on the things you would walk into; doorways, lamps to light and the mirror's seam stay clear.
import * as THREE from 'three';
import { box, lathe } from '../world.js';
import { flat, matFromSet, untextured } from '../render/materials.js';
import { bolt } from '../render/bolts.js';
import { PALETTE } from '../data/palette.js';
import { mulberry32 } from '../utils.js';
import { archPanel, matka, sack } from './dressing.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

// ------------------------------------------------------------------ painted surfaces
// Canvas paintings in palette colours, made once and kept.

const TEX = new Map();
function painting(name, w, h, draw) {
  if (!TEX.has(name)) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h, mulberry32(name.length * 977 + w));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    t.name = 'palace-' + name;
    TEX.set(name, t);
  }
  return TEX.get(name);
}

/** A painted material. span: metres a repeat covers, for pieces with box UVs (floors, ceilings). */
function painted(tex, roughness, span) {
  let map = tex;
  if (span) { map = tex.clone(); map.repeat.set(1 / span, 1 / span); map.needsUpdate = true; }
  return untextured({ map, roughness });
}

const disc = (g, x, y, r, c) => { g.fillStyle = hex(c); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
/** A flower: n petals round (x, y). */
function flower(g, x, y, r, petal, heart, n = 6) {
  g.fillStyle = hex(petal);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.55, r * 0.3, a, 0, Math.PI * 2); g.fill();
  }
  disc(g, x, y, r * 0.3, heart);
}
/** A star of n points. */
function star(g, x, y, R, r, n, c, turn = 0) {
  g.fillStyle = hex(c); g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = turn + (i / (n * 2)) * Math.PI * 2, q = i % 2 ? r : R;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath(); g.fill();
}

/** One bay of the dado: a flowering plant under a cusped arch, inside a double border. */
function dado(name, ground, line, bloom) {
  return painting(name, 256, 288, (g, w, h) => {
    g.fillStyle = hex(ground); g.fillRect(0, 0, w, h);
    g.strokeStyle = hex(line); g.lineWidth = 9; g.strokeRect(10, 10, w - 20, h - 20);
    g.strokeStyle = hex(PALETTE.goldLeaf); g.lineWidth = 3; g.strokeRect(21, 21, w - 42, h - 42);
    // the arch, lobed
    g.strokeStyle = hex(line); g.lineWidth = 4;
    g.beginPath(); g.moveTo(44, h - 36); g.lineTo(44, 120);
    for (let i = 1; i <= 8; i++) {
      const u = i / 8, x = 44 + u * (w - 88), y = 120 - Math.sin(u * Math.PI) * 74, um = (i - 0.5) / 8;
      g.quadraticCurveTo(44 + um * (w - 88), 120 - Math.sin(um * Math.PI) * 74 - 17, x, y);
    }
    g.lineTo(w - 44, h - 36); g.stroke();
    // the plant: a stem, paired leaves, three blooms
    g.strokeStyle = hex(PALETTE.leaf); g.lineWidth = 5;
    g.beginPath(); g.moveTo(128, h - 46); g.quadraticCurveTo(118, 170, 128, 92); g.stroke();
    for (const s of [-1, 1]) {
      g.beginPath(); g.moveTo(125, 190); g.quadraticCurveTo(128 + s * 34, 170, 128 + s * 46, 132); g.stroke();
      for (const [y, l] of [[222, 34], [190, 28], [158, 22]]) {
        g.fillStyle = hex(PALETTE.leaf); g.beginPath(); g.ellipse(128 + s * l * 0.8, y, l * 0.7, 7, s * -0.45, 0, Math.PI * 2); g.fill();
      }
      flower(g, 128 + s * 46, 126, 17, bloom, PALETTE.turmeric);
    }
    flower(g, 128, 86, 25, bloom, PALETTE.turmeric, 7);
    g.fillStyle = hex(line); g.fillRect(84, h - 46, 88, 10);
  });
}

/** Marble inlaid with a star-and-diamond lattice. One tile. */
const inlay = () => painting('inlay', 512, 512, (g, w, h, rnd) => {
  g.fillStyle = hex(PALETTE.marbleWhite); g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.05; // the marble's veins
  g.strokeStyle = hex(PALETTE.iron); g.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    let x = rnd() * w, y = rnd() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rnd() - 0.3) * 40; y += (rnd() - 0.5) * 30; g.lineTo(x, y); }
    g.stroke();
  }
  g.globalAlpha = 1;
  g.strokeStyle = hex(PALETTE.stoneRedShade); g.lineWidth = 7;
  g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.closePath(); g.stroke();
  g.strokeStyle = hex(PALETTE.stoneBuffShade); g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) { star(g, x, y, 82, 40, 8, PALETTE.stoneRed); star(g, x, y, 34, 15, 8, PALETTE.marbleWhite); }
  star(g, w / 2, h / 2, 74, 34, 8, PALETTE.indigo); star(g, w / 2, h / 2, 40, 22, 8, PALETTE.marbleWhite); flower(g, w / 2, h / 2, 26, PALETTE.madder, PALETTE.goldLeaf, 8);
});

/** A painted ceiling coffer: a gilt rosette in a star, on a coloured ground. */
const coffer = (name, ground, panel) => painting(name, 512, 512, (g, w, h) => {
  g.fillStyle = hex(ground); g.fillRect(0, 0, w, h);
  g.strokeStyle = hex(PALETTE.goldLeaf); g.lineWidth = 14; g.strokeRect(18, 18, w - 36, h - 36);
  g.lineWidth = 4; g.strokeRect(46, 46, w - 92, h - 92);
  star(g, w / 2, h / 2, 186, 132, 8, PALETTE.goldLeaf, Math.PI / 8);
  star(g, w / 2, h / 2, 172, 122, 8, panel, Math.PI / 8);
  flower(g, w / 2, h / 2, 96, PALETTE.madder, PALETTE.goldLeaf, 12);
  flower(g, w / 2, h / 2, 46, PALETTE.muslin, PALETTE.madder, 8);
  for (const [x, y] of [[92, 92], [w - 92, 92], [92, h - 92], [w - 92, h - 92]]) flower(g, x, y, 40, PALETTE.muslin, PALETTE.goldLeaf, 8);
  for (const [x, y] of [[w / 2, 46], [w / 2, h - 46], [46, h / 2], [w - 46, h / 2]]) star(g, x, y, 24, 9, 4, PALETTE.goldLeaf);
});

/** A carpet's woven field and borders. runner: borders along the sides only, so it repeats end to end. */
function weave(name, field, border, runner) {
  return painting(name, 256, runner ? 512 : 384, (g, w, h) => {
    g.fillStyle = hex(field); g.fillRect(0, 0, w, h);
    for (let y = 0; y <= h; y += 64) for (let x = 0; x <= w; x += 64) {
      flower(g, x, y, 14, PALETTE.saffron, PALETTE.muslin);
      flower(g, x + 32, y + 32, 9, PALETTE.muslin, PALETTE.madder, 4);
    }
    const band = (inset, width, c) => {
      g.strokeStyle = hex(c); g.lineWidth = width;
      if (runner) for (const x of [inset, w - inset]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      else g.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    };
    band(20, 40, border); band(3, 6, PALETTE.muslin); band(42, 5, PALETTE.goldLeaf);
    for (let y = 16; y < h; y += 32) for (const x of [20, w - 20]) flower(g, x, y, 11, PALETTE.muslin, PALETTE.saffron, 5);
    if (!runner) for (let x = 48; x < w - 32; x += 32) for (const y of [20, h - 20]) flower(g, x, y, 11, PALETTE.muslin, PALETTE.saffron, 5);
    // the medallion (a runner has one to each repeat)
    star(g, w / 2, h / 2, 68, 46, 12, PALETTE.goldLeaf); star(g, w / 2, h / 2, 56, 38, 12, border);
    flower(g, w / 2, h / 2, 34, PALETTE.muslin, PALETTE.madder, 8);
    for (const s of [-1, 1]) star(g, w / 2, h / 2 + s * 92, 22, 9, 4, PALETTE.muslin);
  });
}

/** The floor medallion under the Moon Chamber's oculus. */
const moonDisc = () => painting('moondisc', 512, 512, (g, w) => {
  const c = w / 2;
  disc(g, c, c, 256, PALETTE.indigo); disc(g, c, c, 236, PALETTE.silver); disc(g, c, c, 222, PALETTE.indigo);
  star(g, c, c, 214, 112, 16, PALETTE.silver); star(g, c, c, 168, 100, 16, PALETTE.plasterIndigo, Math.PI / 16);
  disc(g, c, c, 92, PALETTE.indigo); disc(g, c, c, 76, PALETTE.marbleWhite); disc(g, c + 24, c - 14, 62, PALETTE.silver);
  for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2; flower(g, c + Math.cos(a) * 196, c + Math.sin(a) * 196, 13, PALETTE.marbleWhite, PALETTE.indigo, 6); }
});

/** The materials the interior adds to the palace's. */
export function interiorMaterials(T, mats) {
  mats.inlay = painted(inlay(), 0.32, 1.6);
  mats.ceilRed = painted(coffer('ceil-red', PALETTE.madder, PALETTE.indigo), 0.85, 2);
  mats.ceilBlue = painted(coffer('ceil-blue', PALETTE.indigo, PALETTE.leaf), 0.85, 2);
  mats.dado = painted(dado('dado', PALETTE.marbleWhite, PALETTE.stoneRed, PALETTE.madder), 0.55);
  mats.dadoMoon = painted(dado('dado-moon', PALETTE.silver, PALETTE.indigo, PALETTE.plasterIndigo), 0.4);
  mats.runner = painted(weave('runner', PALETTE.madder, PALETTE.indigo, true), 0.95);
  mats.runnerBlue = painted(weave('runner-blue', PALETTE.indigo, PALETTE.madder, true), 0.95);
  mats.rug = painted(weave('rug', PALETTE.madder, PALETTE.indigo, false), 0.95);
  mats.rugBlue = painted(weave('rug-blue', PALETTE.indigo, PALETTE.madder, false), 0.95);
  mats.medallion = painted(moonDisc(), 0.35);
  // small things in one colour (they merge into the palette mesh)
  mats.cBrass = flat(PALETTE.brass, 0.35, { metalness: 0.9 });
  mats.cSilver = flat(PALETTE.silver, 0.3, { metalness: 0.8 });
  mats.cGold = flat(PALETTE.goldLeaf, 0.35, { metalness: 0.9 });
  mats.cBlue = flat(PALETTE.indigo, 0.35);
  mats.cRed = flat(PALETTE.madder, 0.4);
  mats.cWhite = flat(PALETTE.marbleWhite, 0.4);
  mats.cGreen = flat(PALETTE.leaf, 0.6);
  mats.cSaffron = flat(PALETTE.saffron, 0.7);
  mats.cWood = flat(PALETTE.woodDark, 0.7);
  for (const [key, color] of [['madder', PALETTE.madder], ['indigo', PALETTE.indigo], ['saffron', PALETTE.saffron], ['muslin', PALETTE.muslin], ['leafc', PALETTE.leaf], ['rose', PALETTE.rose]]) {
    mats[key] = bolt(T.clothPlain, { color, normalScale: 1.0, span: 0.5 });
  }
  mats.flameGlow = untextured({ color: 0x000000, roughness: 1, emissive: new THREE.Color().setRGB(1.0, 0.6, 0.2), emissiveIntensity: 1.8 });
  mats.fan = matFromSet(T.clothPlain, { color: PALETTE.leaf, normalScale: 1.6, span: 0.2, side: THREE.DoubleSide });
}

/** Material keys above that cast no shadow (they lie flat on a floor or a wall). */
export const INTERIOR_NOCAST = ['dado', 'dadoMoon', 'runner', 'runnerBlue', 'rug', 'rugBlue', 'medallion', 'inlay',
  // small things indoors: their shadows would cost a second draw and barely show
  'cBrass', 'cSilver', 'cGold', 'cBlue', 'cRed', 'cWhite', 'cGreen', 'cSaffron', 'cWood', 'madder', 'indigo', 'saffron', 'muslin', 'leafc', 'rose', 'fan', 'flameGlow'];

// ------------------------------------------------------------------ pieces

// the way a wall-hung piece faces: 'S' looks to +z (it hangs on a north wall), 'E' to +x, and so on
const TURN = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
/** Puts geometry built facing +z, centred on x = 0, at (x, y, z) facing `face`. */
const hung = (gb, x, y, z, face) => (mat, g, uv) => gb.B.add(mat, g.rotateY(TURN[face]).translate(x, y, z), uv);

/**
 * A painted dado along a wall face, from a to b (x for faces N/S, z for E/W) at the plane `at`, leaving the
 * gaps (doorways) clear: the panels, a plinth under them and a carved rail over them.
 */
function dadoRun(gb, face, at, a, b, gaps = [], { mat = 'dado', y = 0, h = 1.35 } = {}) {
  const alongX = face === 'N' || face === 'S', out = face === 'S' || face === 'E' ? 1 : -1;
  const spans = [];
  let u = a;
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) { if (g0 > u) spans.push([u, Math.min(g0, b)]); u = Math.max(u, g1); }
  if (b > u) spans.push([u, b]);
  for (const [s0, s1] of spans) {
    const len = s1 - s0;
    if (len < 0.3) continue;
    const mid = (s0 + s1) / 2, n = Math.max(1, Math.round(len / 1.2));
    const put = (o, yy) => (alongX ? [mid, yy, at + o * out] : [at + o * out, yy, mid]);
    const plane = new THREE.PlaneGeometry(len, h);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n); // whole bays only
    hung(gb, ...put(0.025, y + h / 2 + 0.14), face)(mat, plane, 'keep');
    const bar = (mat2, hh, d, yy) => gb.B.add(mat2, (alongX ? box(len, hh, d) : box(d, hh, len)).translate(...put(d / 2, yy)));
    bar('sand', 0.14, 0.09, y + 0.07);
    bar('buff', 0.09, 0.11, y + h + 0.185);
    bar('gold', 0.025, 0.125, y + h + 0.14);
  }
}

// flask shapes for the niches and shelves: [radius, height] up the side
const FLASKS = [
  [[0.01, 0], [0.05, 0.01], [0.085, 0.08], [0.06, 0.15], [0.02, 0.19], [0.022, 0.27], [0.035, 0.29]],
  [[0.01, 0], [0.06, 0], [0.04, 0.03], [0.09, 0.12], [0.095, 0.15], [0.005, 0.16]],
  [[0.01, 0], [0.04, 0], [0.075, 0.07], [0.08, 0.17], [0.04, 0.23], [0.05, 0.26]],
];
const FLASK_MATS = ['cBrass', 'cSilver', 'cBlue', 'cWhite', 'cRed', 'cGreen'];
const flask = (rnd, s = 1) => lathe(FLASKS[Math.floor(rnd() * FLASKS.length)], 8).scale(s, s, s);

/** A wall of little arched niches, each with its flask. (x, z) is on the wall face, y0 the bottom. */
function chiniKhana(gb, x, y0, z, face, cols, rows, rnd) {
  const cw = 0.42, rh = 0.5, w = cols * cw, H = rows * rh, add = hung(gb, x, y0, z, face);
  add('dark', box(w, H, 0.02).translate(0, H / 2, 0.012));
  for (let r = 0; r < rows; r++) {
    add('buff', box(w + 0.08, 0.04, 0.16).translate(0, r * rh, 0.09));
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) * cw - w / 2;
      add('buff', archPanel(cw - 0.07, rh - 0.2, 0.14, rh, { cusps: 3, cusp: 0.035, depth: 0.05 }).translate(u, r * rh, 0.13));
      add(FLASK_MATS[Math.floor(rnd() * FLASK_MATS.length)], flask(rnd, 0.95).translate(u, r * rh + 0.02, 0.085), 'keep');
    }
  }
  for (let c = 0; c <= cols; c++) add('buff', box(0.07, H, 0.14).translate(c * cw - w / 2, H / 2, 0.08));
  add('buff', box(w + 0.2, 0.12, 0.2).translate(0, H + 0.06, 0.1));
  add('gold', box(w + 0.22, 0.03, 0.22).translate(0, H + 0.13, 0.1));
}

/** A tall vase on a stone plinth: cover to crouch by. */
function urn(gb, x, z, y = 0, mat = 'cBlue') {
  gb.B.add('buff', box(0.62, 0.34, 0.62).translate(x, y + 0.17, z));
  gb.B.add('sand', box(0.5, 0.08, 0.5).translate(x, y + 0.38, z));
  gb.B.add(mat, lathe([[0.02, 0], [0.17, 0.02], [0.13, 0.08], [0.3, 0.36], [0.31, 0.52], [0.15, 0.72], [0.11, 0.84], [0.17, 0.92], [0.15, 0.94]], 14).translate(x, y + 0.42, z), 'keep');
  for (const [r, h] of [[0.285, 0.72], [0.155, 1.14]]) gb.B.add('cBrass', new THREE.TorusGeometry(r, 0.018, 5, 18).rotateX(Math.PI / 2).translate(x, y + h + 0.05, z), 'keep');
  gb.col.addCyl(x, z, 0.34, y, y + 1.36, { climb: false });
}

/** An incense burner on three feet, with a pierced lid. */
function burner(gb, x, z, y = 0, s = 1) {
  const add = (mat, g) => gb.B.add(mat, g.scale(s, s, s).translate(x, y, z), 'keep');
  for (let i = 0; i < 3; i++) { const a = i * 2.1; add('cBrass', new THREE.CylinderGeometry(0.025, 0.04, 0.3, 6).translate(Math.cos(a) * 0.14, 0.15, Math.sin(a) * 0.14)); }
  add('cBrass', lathe([[0.02, 0.26], [0.2, 0.34], [0.23, 0.46], [0.25, 0.48], [0.18, 0.5], [0.14, 0.62], [0.06, 0.68], [0.03, 0.76], [0.05, 0.79], [0.005, 0.84]], 12));
  if (s >= 1) gb.col.addCyl(x, z, 0.25 * s, y, y + 0.8 * s, { climb: false, sight: false });
}

/** A water pipe: a bright base, a stem with the bowl, and its hose coiled beside it. */
function hookah(gb, x, z, y = 0) {
  const add = (mat, g) => gb.B.add(mat, g.translate(x, y, z), 'keep');
  add('cSilver', lathe([[0.02, 0], [0.13, 0.01], [0.15, 0.1], [0.07, 0.2], [0.03, 0.24]], 12));
  add('cWood', new THREE.CylinderGeometry(0.018, 0.022, 0.42, 6).translate(0, 0.44, 0));
  add('cBrass', lathe([[0.02, 0.62], [0.07, 0.68], [0.08, 0.72], [0.05, 0.73]], 10));
  const pts = [];
  for (let i = 0; i <= 40; i++) { const a = i * 0.42, r = 0.08 + i * 0.006; pts.push(V3(Math.cos(a) * r, Math.max(0.025, 0.2 - i * 0.012), Math.sin(a) * r)); }
  add('cRed', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.016, 5));
}

/** A low round-legged table with a silver dish of fruit, a flask and two cups. */
function fruitTable(gb, x, z, rnd, y = 0) {
  const add = (mat, g) => gb.B.add(mat, g.translate(x, y, z), 'keep');
  for (const [dx, dz] of [[-0.45, -0.3], [0.45, -0.3], [-0.45, 0.3], [0.45, 0.3]]) add('cWood', lathe([[0.05, 0], [0.03, 0.08], [0.055, 0.2], [0.035, 0.34], [0.05, 0.38]], 8).translate(dx, 0, dz));
  add('cWood', box(1.1, 0.06, 0.78).translate(0, 0.41, 0));
  add('cGold', box(1.12, 0.02, 0.8).translate(0, 0.43, 0));
  add('cSilver', lathe([[0.02, 0], [0.1, 0.02], [0.24, 0.06], [0.26, 0.09]], 16).translate(-0.2, 0.44, 0));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = i ? 0.07 + (i % 2) * 0.06 : 0;
    add(['cSaffron', 'cRed', 'cGreen'][i % 3], new THREE.SphereGeometry(0.055, 8, 6).translate(-0.2 + Math.cos(a) * r, 0.53 + (i ? 0 : 0.07), Math.sin(a) * r));
  }
  add('cSilver', flask(() => 0, 1.3).translate(0.26, 0.44, -0.1));
  for (const dz of [0.1, 0.24]) add('cBrass', lathe([[0.02, 0], [0.025, 0.04], [0.045, 0.09]], 8).translate(0.3 + (rnd() - 0.5) * 0.1, 0.44, dz));
  gb.col.addBox(x, z, 0.56, 0.4, y, y + 0.44, 0, { surface: 'wood' });
}

/** A round bolster with its end caps. along: 'x' or 'z'. */
function bolster(gb, x, y, z, len, r, mat, along = 'x') {
  const add = (m, g) => gb.B.add(m, (along === 'x' ? g.rotateZ(Math.PI / 2) : g.rotateX(Math.PI / 2)).translate(x, y, z), 'keep');
  add(mat, new THREE.CylinderGeometry(r, r, len, 12, 1, true));
  for (const s of [-1, 1]) {
    add('cGold', new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.07, 12).translate(0, s * (len / 2 - 0.03), 0));
    add('cGold', new THREE.SphereGeometry(r * 0.3, 8, 6).translate(0, s * (len / 2 + 0.03), 0));
  }
}

/** A flat carpet. along: the way a runner's length goes ('x' or 'z'); rugs take their painting once. */
function carpet(gb, mat, cx, cz, w, len, along = 'z', y = 0.012, repeat = 0) {
  const g = new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2);
  if (repeat) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * Math.round(len / repeat)); }
  if (along === 'x') g.rotateY(Math.PI / 2);
  gb.B.add(mat, g.translate(cx, y, cz), 'keep');
  // fringes at the two ends
  for (const s of [-1, 1]) for (let u = -w / 2 + 0.05; u < w / 2; u += 0.14) {
    const f = box(0.03, 0.008, 0.16).translate(u, y, s * (len / 2 + 0.08));
    if (along === 'x') f.rotateY(Math.PI / 2);
    gb.B.add('cWhite', f.translate(cx, 0, cz));
  }
}

/** A cusped arch spanning `width` at (x, z): along 'x' it faces ±z, along 'z' it faces ±x. */
function arch(gb, mat, x, z, width, spring, rise, top, along = 'x', depth = 0.3, cusps = 7) {
  const g = archPanel(width, spring, rise, top, { cusps, cusp: Math.min(0.14, width * 0.03), depth });
  if (along === 'z') g.rotateY(Math.PI / 2);
  gb.B.add(mat, g.translate(x, 0, z));
}

/** A hanging with a pointed foot and a gilt rod, on a wall or a column face. */
function banner(gb, x, y, z, face, mat, w = 0.9, h = 3) {
  const add = hung(gb, x, y, z, face);
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, -h + 0.4); s.lineTo(0, -h); s.lineTo(-w / 2, -h + 0.4); s.closePath();
  add(mat, new THREE.ShapeGeometry(s).translate(0, 0, 0.05));
  add('cGold', new THREE.CylinderGeometry(0.03, 0.03, w + 0.2, 8).rotateZ(Math.PI / 2).translate(0, 0.03, 0.06));
  add('cGold', new THREE.CircleGeometry(w * 0.22, 16).translate(0, -h * 0.34, 0.06));
  add('cGold', new THREE.ConeGeometry(0.06, 0.18, 6).rotateX(Math.PI).translate(0, -h - 0.08, 0.05));
}

// ------------------------------------------------------------------ the rooms

/** The verandah's arches and the pots in the court. */
export function dressCourt(gb) {
  const cols = [0.9, 6.4, 9.4, 12.4, 15.4, 18.4, 21.4, 24.4, 27.4, 30.4];
  for (let i = 0; i < cols.length - 1; i++) {
    const w = cols[i + 1] - cols[i] - 0.36;
    arch(gb, 'buff', (cols[i] + cols[i + 1]) / 2, 2.5, w, 4.1, 0.85, 5.4, 'x', 0.22);
  }
  dadoRun(gb, 'S', 0, -0.0, 32, [[1.7, 5.3]]);
  for (let x = 16.6; x < 28; x += 2.8) for (const z of [4.6, 9.4]) { // a row of flowering pots along the pool
    gb.B.add('pot', lathe([[0.02, 0], [0.16, 0], [0.24, 0.3], [0.27, 0.34], [0.2, 0.34]], 10).translate(x, 0, z), 'keep');
    for (let k = 0; k < 6; k++) {
      const a = k * 1.9, r = k ? 0.13 : 0;
      gb.B.add('cGreen', new THREE.IcosahedronGeometry(0.13, 0).translate(x + Math.cos(a) * r, 0.42 + (k ? 0 : 0.12), z + Math.sin(a) * r), 'keep');
      gb.B.add(k % 2 ? 'cSaffron' : 'cRed', new THREE.OctahedronGeometry(0.045).translate(x + Math.cos(a + 0.7) * 0.18, 0.54 + (k % 3) * 0.05, z + Math.sin(a + 0.7) * 0.18), 'keep');
    }
    gb.col.addCyl(x, z, 0.28, 0, 0.6, { climb: false, sight: false });
  }
}

/** The linen store: bolts of cloth, more on the shelves, sacks and jars, washing hung to air. */
export function dressStore(gb) {
  const rnd = mulberry32(5);
  const dyes = ['madder', 'indigo', 'saffron', 'muslin', 'leafc', 'rose'];
  // a rack of rolled bolts on the north wall
  for (const x of [-5.9, -4.1, -2.3]) gb.B.add('woodDark', box(0.08, 2.2, 0.45).translate(x, 1.1, 3.24));
  for (let row = 0; row < 4; row++) {
    const y = 0.35 + row * 0.5;
    gb.B.add('woodDark', box(3.7, 0.05, 0.45).translate(-4.1, y - 0.12, 3.24));
    for (let x = -5.7; x < -2.4; x += 0.24) {
      if (rnd() < 0.15) continue;
      const r = 0.085 + rnd() * 0.02;
      gb.B.add(dyes[Math.floor(rnd() * dyes.length)], new THREE.CylinderGeometry(r, r, 0.42, 9).rotateX(Math.PI / 2).translate(x, y, 3.25), 'keep');
    }
  }
  gb.col.addBox(-4.1, 3.24, 1.86, 0.24, 0, 2.1, 0, { climb: false });
  // a line of cloths hung to air along the south wall
  gb.B.add('cWood', new THREE.CylinderGeometry(0.012, 0.012, 5.4, 5).rotateZ(Math.PI / 2).translate(-3.8, 2.35, 10.6));
  for (let i = 0; i < 7; i++) gb.B.add(dyes[(i * 5 + 1) % dyes.length], box(0.55, 1.1 + (i % 3) * 0.18, 0.025).translate(-6 + i * 0.72, 1.8 - (i % 3) * 0.09, 10.6));
  for (const [x, z, s] of [[-5.4, 10.1, 1], [-4.7, 10.45, 0.8]]) sack(gb, x, z, rnd() * 3, s);
  for (const [x, z] of [[-1.1, 10.4], [-1.7, 10.5], [-1.2, 3.6]]) matka(gb, x, z, 0.9);
  // folded stacks in colour on the floor, a low folding table with an iron on it
  gb.B.add('cWood', box(1.3, 0.08, 0.8).translate(-3.7, 0.5, 7.0));
  for (const [dx, dz] of [[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32]]) gb.B.add('cWood', box(0.08, 0.46, 0.08).translate(-3.7 + dx, 0.23, 7.0 + dz));
  for (let k = 0; k < 4; k++) gb.B.add(dyes[k], box(0.44, 0.06, 0.55).translate(-4.05, 0.57 + k * 0.062, 6.98));
  gb.B.add('cBrass', lathe([[0.02, 0], [0.12, 0], [0.12, 0.08], [0.04, 0.12]], 10).translate(-3.35, 0.54, 7.1), 'keep');
  gb.col.addBox(-3.7, 7.0, 0.66, 0.42, 0, 0.54, 0, { surface: 'wood' });
  for (let k = 0; k < 3; k++) gb.B.add('woodDark', box(7, 0.14, 0.18).translate(-3.5, 3.52, 4.4 + k * 2.6)); // ceiling beams
}

/** The grand gallery: dado, arched bays with lattice lunettes, niches, urns, a long carpet. */
export function dressGallery(gb) {
  const rnd = mulberry32(11);
  const doors = [[8.6, 11.4], [18.6, 21.4], [31.1, 34.9], [41.9, 45.1]];
  dadoRun(gb, 'S', -18, 2, 46, doors);
  dadoRun(gb, 'N', -10, 2, 46, [[1.9, 5.1]]);
  dadoRun(gb, 'E', 2, -18, -10);
  // arched bays between the pilasters (pilasters at x 6, 10 ... 42), a lattice window high in each
  for (let x = 8; x <= 44; x += 4) for (const [z, out, face] of [[-18, 1, 'S'], [-10, -1, 'N']]) {
    const great = face === 'S' && x > 29 && x < 37;
    if (great || x > 43) continue;
    arch(gb, 'buff', x, z + out * 0.09, 3.5, 4.5, 1.15, 6.55, 'x', 0.14, 9);
    const add = hung(gb, x, 4.75, z, face);
    add('dark', box(1.5, 0.95, 0.02).translate(0, 0, 0.012));
    add('jali', new THREE.PlaneGeometry(1.5, 0.95).translate(0, 0, 0.035));
    for (const [w, h, dx, dy] of [[1.68, 0.09, 0, -0.52], [1.68, 0.09, 0, 0.52], [0.09, 0.95, -0.8, 0], [0.09, 0.95, 0.8, 0]]) add('buff', box(w, h, 0.1).translate(dx, dy, 0.05));
    gb.B.add('gold', new THREE.OctahedronGeometry(0.13).scale(1, 1, 0.4).translate(x - 2, 5.9, z + out * 0.18));
  }
  // brackets carrying the beams
  for (let x = 11; x < 46; x += 6) for (const [z, s] of [[-17.9, 1], [-10.1, -1]]) for (let k = 0; k < 3; k++) {
    gb.B.add('woodDark', box(0.34, 0.16, 0.24 + k * 0.2).translate(x, 7.28 + k * 0.17, z + s * (0.12 + k * 0.1)));
  }
  for (const x of [16, 24, 28, 36, 40]) chiniKhana(gb, x, 1.75, -17.99, 'S', 4, 3, rnd);
  for (const x of [12, 20, 28, 36]) chiniKhana(gb, x, 1.75, -10.01, 'N', 4, 3, rnd);
  // a gilt arch over each lamp niche
  for (const x of [8, 16, 24, 32, 40]) {
    hung(gb, x, 0, -10.02, 'N')('gold', archPanel(1.0, 2.75, 0.42, 3.4, { cusps: 5, cusp: 0.07, depth: 0.08 }).translate(0, 0, 0.05));
    banner(gb, x, 4.3, -10, 'N', x % 16 === 8 ? 'indigo' : 'madder', 0.8, 1.2);
  }
  // urns at the pilasters' feet, incense burners by the great door
  for (const [x, z] of [[14, -17.45], [26, -17.45], [38, -17.45], [10, -10.55], [22, -10.55], [34, -10.55]]) urn(gb, x, z, 0, x % 12 === 2 ? 'cBlue' : 'cBrass');
  for (const x of [30.4, 35.6]) burner(gb, x, -17.3, 0, 1.3);
  carpet(gb, 'runner', 24, -14, 3.2, 41, 'x', 0.012, 4.1);
  // benches for those who wait, with cushions
  for (const x of [18, 30]) {
    gb.B.add('cWood', box(2.2, 0.1, 0.5).translate(x, 0.42, -10.5));
    for (const dx of [-1, 1]) gb.B.add('cWood', box(0.12, 0.38, 0.44).translate(x + dx * 0.95, 0.19, -10.5));
    gb.B.add('madder', box(2.1, 0.08, 0.46).translate(x, 0.51, -10.5));
    gb.col.addBox(x, -10.5, 1.1, 0.25, 0, 0.55, 0, { surface: 'wood' });
  }
}

/** The guest chamber (A) and the robing room (B). */
export function dressChambers(gb) {
  const rnd = mulberry32(23);
  for (const [id, x0, x1, door, rug] of [['A', 6, 14, 10, 'rugBlue'], ['B', 16, 24, 20, 'rug']]) {
    const cx = (x0 + x1) / 2;
    dadoRun(gb, 'E', x0, -32, -18.6);
    dadoRun(gb, 'W', x1, -32, -18.6);
    dadoRun(gb, 'S', -32, x0, x1);
    dadoRun(gb, 'N', -18.6, x0, x1, [[door - 1.3, door + 1.3]]);
    carpet(gb, rug, cx, -24.6, x1 - x0 - 2.2, 8.4);
    // a frieze of little arches above the hangings, and gilt borders and a medallion on each hanging
    for (const [wx, face] of [[x0, 'E'], [x1, 'W']]) {
      for (let z = -31.1; z < -19; z += 1.55) hung(gb, wx, 0, z, face)('buff', archPanel(1.25, 5.95, 0.42, 6.55, { cusps: 5, cusp: 0.06, depth: 0.1 }).translate(0, 0, 0.06));
      for (const z of [-22, -28]) {
        const add = hung(gb, wx, 0, z, face);
        for (const u of [-0.83, 0.83]) add('cGold', box(0.07, 4.2, 0.02).translate(u, 3.6, 0.06));
        for (const y of [1.55, 5.65]) add('cGold', box(1.8, 0.09, 0.03).translate(0, y, 0.06));
        add('cGold', new THREE.TorusGeometry(0.42, 0.035, 5, 24).translate(0, 4.1, 0.06), 'keep');
        add('cGold', new THREE.CircleGeometry(0.2, 8).translate(0, 4.1, 0.065), 'keep');
      }
    }
    // the arch over the sitting place, the niches behind it, door curtains tied back
    arch(gb, 'buff', cx, -29.2, 4.8, 4.3, 1.25, 6.1, 'x', 0.3, 9);
    for (const s of [-1, 1]) arch(gb, 'buff', cx + s * (cx - x0 - 0.8 + 2.6) / 2, -29.2, cx - x0 - 2.6 - 0.2, 4.9, 0.5, 6.1, 'x', 0.3, 3);
    chiniKhana(gb, cx, 1.9, -31.99, 'S', 8, 3, rnd);
    for (const s of [-1, 1]) {
      gb.B.add(id === 'A' ? 'indigo' : 'madder', box(0.42, 3.2, 0.1).translate(door + s * 1.25, 1.9, -18.68));
      gb.B.add('cGold', new THREE.TorusGeometry(0.2, 0.03, 6, 14).scale(1.2, 0.5, 0.5).translate(door + s * 1.25, 1.6, -18.72), 'keep');
      for (let k = 0; k < 3; k++) bolster(gb, cx + s * (0.55 + k * 0.62), 0.68, -31.55, 0.5, 0.14, ['saffron', 'madder', 'leafc'][k], 'x');
    }
    for (let k = 0; k < 2; k++) gb.B.add('woodDark', box(x1 - x0, 0.22, 0.28).translate(cx, 6.89, -27.5 + k * 6));
  }

  // chamber A: a canopied bed along the west wall, a table and a water pipe by the east
  gb.B.add('cWood', box(1.5, 0.12, 2.3).translate(7.0, 0.45, -24.6));
  gb.B.add('muslin', box(1.4, 0.16, 2.2).translate(7.0, 0.59, -24.6));
  gb.B.add('madder', box(1.44, 0.04, 0.9).translate(7.0, 0.69, -24.0));
  bolster(gb, 7.0, 0.79, -25.45, 1.2, 0.14, 'saffron');
  for (const [dx, dz] of [[-0.72, -1.12], [0.72, -1.12], [-0.72, 1.12], [0.72, 1.12]]) {
    gb.B.add('cGold', lathe([[0.07, 0], [0.04, 0.2], [0.07, 0.45], [0.035, 0.6], [0.03, 2.4], [0.06, 2.45], [0.005, 2.6]], 8).translate(7.0 + dx, 0, -24.6 + dz), 'keep');
  }
  gb.B.add('rose', box(1.6, 0.06, 2.4).translate(7.0, 2.42, -24.6));
  for (const [w, d, dx, dz] of [[1.6, 0.03, 0, -1.2], [1.6, 0.03, 0, 1.2], [0.03, 2.4, -0.8, 0], [0.03, 2.4, 0.8, 0]]) gb.B.add('madder', box(w, 0.28, d).translate(7.0 + dx, 2.27, -24.6 + dz));
  gb.col.addBox(7.0, -24.6, 0.78, 1.18, 0, 0.72, 0, { climb: false, surface: 'cloth' });
  fruitTable(gb, 12.6, -24.4, rnd);
  hookah(gb, 12.5, -25.7);
  for (const z of [-23.3, -26.6]) bolster(gb, 13.2, 0.2, z, 0.9, 0.2, 'indigo', 'z');
  burner(gb, 13.3, -21.2);

  // chamber B: rails of robes, chests of folded cloth, a standing mirror, a dressing stool
  gb.B.add('cBrass', new THREE.CylinderGeometry(0.03, 0.03, 5.2, 8).rotateX(Math.PI / 2).translate(16.6, 2.0, -24.4));
  for (const z of [-27, -21.8]) gb.B.add('cBrass', new THREE.CylinderGeometry(0.035, 0.05, 2.0, 8).translate(16.6, 1.0, z));
  const robe = ['madder', 'indigo', 'saffron', 'muslin', 'leafc', 'rose'];
  for (let i = 0; i < 9; i++) {
    const z = -26.6 + i * 0.55, m = robe[(i * 5) % robe.length];
    gb.B.add(m, lathe([[0.3, 0], [0.19, 0.7], [0.13, 0.95], [0.2, 1.2], [0.04, 1.36]], 10).scale(0.85, 1, 0.55).translate(16.62, 0.55, z), 'keep');
    for (const s of [-1, 1]) gb.B.add(m, box(0.09, 0.72, 0.09).rotateX(s * 0.14).translate(16.62, 1.4, z + s * 0.19));
    gb.B.add('cGold', box(0.3, 0.07, 0.19).translate(16.62, 1.34, z));
  }
  gb.col.addBox(16.6, -24.4, 0.3, 2.6, 0, 2.0, 0, { climb: false, surface: 'cloth' });
  for (const [z, open] of [[-22.2, true], [-23.8, false], [-25.4, true]]) {
    gb.B.add('cWood', box(0.8, 0.5, 1.2).translate(23.4, 0.25, z));
    for (const dz of [-0.4, 0.4]) gb.B.add('cBrass', box(0.82, 0.52, 0.06).translate(23.4, 0.25, z + dz));
    if (open) {
      gb.B.add('cWood', box(0.08, 0.7, 1.2).rotateZ(-0.25).translate(23.88, 0.82, z));
      for (let k = 0; k < 4; k++) gb.B.add(robe[(k + Math.round(-z)) % robe.length], box(0.55, 0.09, 0.26).translate(23.36, 0.54 + (k % 2) * 0.04, z - 0.42 + k * 0.28));
    } else gb.B.add('cWood', box(0.84, 0.16, 1.24).translate(23.4, 0.58, z));
    gb.col.addBox(23.4, z, 0.42, 0.62, 0, 0.65, 0, { surface: 'wood' });
  }
  gb.B.add('silver', new THREE.CircleGeometry(0.5, 24).scale(1, 1.5, 1).rotateY(-Math.PI / 2 - 0.5).translate(22.9, 1.45, -28.2));
  gb.B.add('cGold', new THREE.TorusGeometry(0.52, 0.05, 6, 28).scale(1, 1.5, 1).rotateY(-Math.PI / 2 - 0.5).translate(22.9, 1.45, -28.2), 'keep');
  gb.B.add('cWood', box(0.12, 0.7, 0.12).translate(22.95, 0.35, -28.2));
  gb.col.addCyl(22.9, -28.2, 0.4, 0, 2.2, { climb: false });
  gb.B.add('cWood', box(0.55, 0.36, 0.55).translate(21.6, 0.18, -27.2));
  gb.B.add('saffron', box(0.6, 0.1, 0.6).translate(21.6, 0.41, -27.2));
  gb.col.addBox(21.6, -27.2, 0.3, 0.3, 0, 0.46, 0, { surface: 'wood' });
}

/** The Moon Chamber: silver arcades, the phases of the moon, stars in the dome, the floor's medallion. */
export function dressMoon(gb, { x0 = 26, x1 = 40, z0 = -42, cx = 33, cz = -30, H = 13, R = 6.6 } = {}) {
  const rnd = mulberry32(31);
  dadoRun(gb, 'E', x0, z0, -18.6, [], { mat: 'dadoMoon', h: 1.7 });
  dadoRun(gb, 'W', x1, z0, -18.6, [], { mat: 'dadoMoon', h: 1.7 });
  dadoRun(gb, 'S', z0, x0, x1, [[30.2, 35.8]], { mat: 'dadoMoon', h: 1.7 }); // clear of the mirror and its seam
  // arcades between the columns, and a silver frame round each hanging's bay
  for (const x of [28.4, 37.6]) for (let z = -25; z > -39; z -= 4) arch(gb, 'silver', x, z, 3.4, 8.0, 1.5, 10.55, 'z', 0.34, 9);
  for (const [x, face] of [[x0, 'E'], [x1, 'W']]) for (const z of [-39, -35, -31, -27, -23]) {
    const add = hung(gb, x, 0, z, face);
    add('cSilver', archPanel(2.0, 8.6, 0.8, 10.1, { cusps: 7, cusp: 0.1, depth: 0.1 }).translate(0, 0, 0.09));
    for (const s of [-1, 1]) add('cSilver', box(0.1, 6.6, 0.1).translate(s * 1.0, 5.3, 0.09));
  }
  // the great arch over the mirror, and the moon's phases round it
  arch(gb, 'silver', cx, z0 + 0.14, 5.4, 6.6, 1.9, 9.1, 'x', 0.26, 11);
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * 2.4 - 1.2, x = cx + Math.sin(a) * 4.6, y = 7.3 + Math.cos(a) * 3.6, shade = (i - 3) * 0.2;
    gb.B.add('cGold', new THREE.TorusGeometry(0.46, 0.035, 5, 24).translate(x, y, z0 + 0.07), 'keep');
    gb.B.add('cWhite', new THREE.CircleGeometry(0.42, 24).translate(x, y, z0 + 0.05), 'keep');
    if (shade) gb.B.add('cBlue', new THREE.CircleGeometry(0.42 - Math.abs(shade) * 0.06, 24).translate(x + shade * 0.55, y, z0 + 0.065), 'keep');
  }
  // stars painted inside the dome (the same profile as palace.js's)
  const prof = [[5.8, 0], [5.75, 1.2], [5.4, 2.4], [4.7, 3.5], [3.7, 4.4], [2.6, 5.0]], kr = R / 5.8;
  for (let i = 0; i < 150; i++) {
    const t = rnd() * (prof.length - 1), k = Math.floor(t), f = t - k;
    const r = (prof[k][0] + (prof[k + 1][0] - prof[k][0]) * f - 0.16) * kr, y = H + 0.35 + (prof[k][1] + (prof[k + 1][1] - prof[k][1]) * f) * 1.7 - 0.08;
    const a = rnd() * Math.PI * 2, s = 0.05 + rnd() * rnd() * 0.12;
    gb.B.add(rnd() < 0.7 ? 'cGold' : 'cSilver', new THREE.OctahedronGeometry(s).translate(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r), 'keep');
  }
  // the floor: the moon medallion under the oculus
  gb.B.add('medallion', new THREE.CircleGeometry(2.6, 48).rotateX(-Math.PI / 2).translate(cx, 0.014, cz), 'keep');
  carpet(gb, 'runnerBlue', cx, -37.5, 3.6, 8.4, 'z', 0.012, 4.2);
  carpet(gb, 'rugBlue', cx, -24.9, 3.6, 4.6);
  // silver jars flanking the mirror's step, burners by the takht, low cushions round the medallion
  for (const x of [30.0, 36.1]) urn(gb, x, z0 + 0.85, 0, 'cSilver');
  for (const [x, z] of [[29.2, -20.5], [36.8, -19.4]]) burner(gb, x, z, 0, 1.4);
  for (const sx of [-1, 1]) for (const z of [-33, -27]) {
    gb.B.add('indigo', box(0.9, 0.16, 0.9).translate(cx + sx * 3.3, 0.08, z));
    bolster(gb, cx + sx * 3.75, 0.3, z, 0.8, 0.14, 'muslin', 'z');
  }
}

/** The Hall of Echoes: an arcade between the pillars, carved bands, the whisper bowl, old things left below. */
export function dressHall(gb, Y) {
  const rnd = mulberry32(41);
  const xs = [19.5, 23.5, 27.5, 31.5, 35.5, 39.0], zs = [-39.5, -35.5, -31.5, -27.5, -23.5, -19.5];
  const vault = (x, z, width, along) => {
    const g = archPanel(width, 2.55, 1.15, 4.4, { cusps: 7, cusp: 0.11, depth: 0.42 });
    if (along === 'z') g.rotateY(Math.PI / 2);
    gb.B.add('sand', g.translate(x, Y, z));
  };
  for (let i = 0; i < xs.length; i++) for (let k = 0; k < zs.length; k++) {
    const x = xs[i], z = zs[k];
    if (i < xs.length - 1) vault((x + xs[i + 1]) / 2, z, xs[i + 1] - x - 0.8, 'x');
    if (k < zs.length - 1) vault(x, (z + zs[k + 1]) / 2, zs[k + 1] - z - 0.8, 'z');
    for (const h of [0.55, 2.35, 2.5]) gb.B.add('buff', new THREE.CylinderGeometry(0.49, 0.49, h === 2.35 ? 0.05 : 0.11, 14, 1, true).translate(x, Y + h, z), 'keep');
  }
  // the floor: an inlaid ring under the grille, where the whispers fall, with a stone bowl
  gb.B.add('buff', new THREE.TorusGeometry(1.5, 0.07, 4, 36).rotateX(Math.PI / 2).translate(33, Y + 0.02, -41.0));
  gb.B.add('buff', lathe([[0.2, 0], [0.14, 0.3], [0.55, 0.52], [0.6, 0.62], [0.5, 0.62], [0.05, 0.5]], 16).translate(33, Y, -40.9), 'keep');
  gb.col.addCyl(33, -40.9, 0.6, Y, Y + 0.62, { climb: false });
  // stores long forgotten along the west wall, fallen stone in the corners
  for (const [z, s] of [[-37.6, 1], [-33.4, 0.8], [-25.2, 1.1]]) {
    for (let k = 0; k < 3; k++) sack(gb, 16.6 + rnd() * 0.3, z + k * 0.5, rnd() * 3, s, Y);
    matka(gb, 16.6, z - 0.8, s, Y);
  }
  for (const [cx, cz] of [[17.2, -41], [40.6, -17], [17, -17.2]]) for (let k = 0; k < 14; k++) {
    const s = 0.08 + rnd() * rnd() * 0.35;
    gb.B.add('sand', new THREE.DodecahedronGeometry(s, 0).translate(cx + (rnd() - 0.5) * 1.6, Y + s * 0.55, cz + (rnd() - 0.5) * 1.4));
  }
}

/**
 * The servants' stair (x 42…45, z −18 → −30, down 5 m to a landing): vaults stepping down overhead, a painted
 * dado and a stone rail that follow the slope, niches with lamps, a rope handline, pale nosings on the steps,
 * an arch into the hall and the servants' jars at the bottom. No colliders but the jars'.
 */
export function dressStair(gb, Y) {
  const rnd = mulberry32(61);
  const floorAt = (z) => Math.max(Y, Math.min(0, -0.25 * Math.ceil((-18 - z) / 0.6 - 1e-6)));
  const slope = -Math.atan(5 / 12), run = Math.hypot(12, 5);
  for (let i = 1; i <= 20; i++) {
    const top = -0.25 * i, za = -18 - 0.6 * (i - 1);
    gb.B.add('buff', box(2.98, 0.035, 0.07).translate(43.5, top + 0.006, za - 0.565)); // the step's edge
    for (const [x, o] of [[42, 1], [45, -1]]) {
      gb.B.add('cRed', box(0.014, 0.95, 0.6).translate(x + o * 0.007, top + 0.6, za - 0.3));
      gb.B.add('sand', box(0.05, 0.14, 0.6).translate(x + o * 0.025, top + 0.07, za - 0.3));
      if (i % 2) gb.B.add('cGold', new THREE.OctahedronGeometry(0.075).scale(0.15, 1, 1).translate(x + o * 0.02, top + 0.62, za - 0.3), 'keep');
    }
  }
  for (const [x, o] of [[42, 1], [45, -1]]) {
    // the rail over the dado, at the slope of the flight, level along the landing
    for (const [h, t, d] of [[1.14, 0.09, 0.09], [1.23, 0.04, 0.12]]) {
      gb.B.add('buff', box(d, t, run).rotateX(slope).translate(x + o * d / 2, -2.5 + h, -24));
      if (o < 0) gb.B.add('buff', box(d, t, 2).translate(x + o * d / 2, Y + h, -31));
    }
  }
  // the rope handline on the west wall, on brass rings
  gb.B.add('rope', new THREE.CylinderGeometry(0.022, 0.022, run, 6).rotateX(Math.PI / 2).rotateX(slope).translate(42.17, -2.5 + 1.0, -24));
  for (let z = -18.6; z > -30; z -= 1.9) gb.B.add('cBrass', new THREE.TorusGeometry(0.05, 0.012, 5, 10).rotateY(Math.PI / 2).translate(42.15, (z + 18) * (5 / 12) + 1.0, z), 'keep');

  // vaults: a cusped rib every three metres with pilasters under it, stepping down with the stair
  for (const [i, z] of [-18.5, -21.3, -24.9, -27.9, -30.3].entries()) {
    const f = floorAt(z), spring = f + 2.55;
    gb.B.add('plaster', archPanel(2.86, spring, 0.75, spring + 1.25, { cusps: 9, cusp: 0.11, depth: 0.34 }).translate(43.5, 0, z));
    gb.B.add('buff', box(3, 0.11, 0.4).translate(43.5, spring + 1.3, z));
    gb.B.add('cGold', new THREE.OctahedronGeometry(0.1).scale(1, 1, 0.35).translate(43.5, spring + 1.0, z + 0.18), 'keep');
    for (const [x, o] of [[42, 1], [45, -1]]) {
      gb.B.add('buff', box(0.1, spring - f, 0.34).translate(x + o * 0.05, (spring + f) / 2, z));
      gb.B.add('sand', box(0.17, 0.16, 0.42).translate(x + o * 0.085, spring - 0.08, z));
      gb.B.add('sand', box(0.16, 0.22, 0.4).translate(x + o * 0.08, f + 0.11, z));
    }
    // a lantern on a chain under every other rib
    if (i % 2) {
      gb.B.add('iron', box(0.012, 0.5, 0.012).translate(43.5, spring + 0.4, z));
      gb.B.add('cBrass', new THREE.ConeGeometry(0.13, 0.11, 6).translate(43.5, spring + 0.12, z), 'keep');
      gb.B.add('cBrass', new THREE.CylinderGeometry(0.1, 0.07, 0.03, 6).translate(43.5, spring - 0.16, z), 'keep');
      gb.B.add('flameGlow', new THREE.ConeGeometry(0.035, 0.13, 6).translate(43.5, spring - 0.06, z), 'keep');
      for (let k = 0; k < 6; k++) gb.B.add('cBrass', box(0.012, 0.24, 0.012).translate(43.5 + Math.cos(k * 1.047) * 0.09, spring - 0.04, z + Math.sin(k * 1.047) * 0.09));
    }
  }
  // niches between the ribs, a clay lamp in every other one (the east lamp at z −24 is palace.js's)
  for (const [i, z] of [-19.9, -23.1, -26.4, -29.1].entries()) {
    for (const [x, face] of [[42, 'E'], [45, 'W']]) {
      if (face === 'W' && i === 1) continue;
      const y = floorAt(z) + 1.5, add = hung(gb, x, y, z, face);
      add('dark', box(0.42, 0.5, 0.02).translate(0, 0.25, 0.012));
      for (const s of [-1, 1]) add('buff', box(0.06, 0.4, 0.1).translate(s * 0.24, 0.2, 0.05));
      add('buff', box(0.62, 0.06, 0.16).translate(0, -0.03, 0.08));
      add('buff', archPanel(0.52, 0.38, 0.14, 0.56, { cusps: 5, cusp: 0.04, depth: 0.08 }).translate(0, 0, 0.05));
      if ((i + (face === 'E' ? 0 : 1)) % 2 === 0) {
        add('clay', lathe([[0.02, 0], [0.05, 0.01], [0.07, 0.045]], 8).translate(0, 0.005, 0.09), 'keep');
        add('flameGlow', new THREE.ConeGeometry(0.02, 0.08, 6).translate(0, 0.085, 0.09), 'keep');
      } else add(rnd() < 0.5 ? 'cBrass' : 'cSilver', flask(rnd).translate(0, 0.005, 0.09), 'keep');
    }
  }
  // the door through to the Hall of Echoes: a stone frame on the landing side
  const door = hung(gb, 42, Y, -31, 'E');
  for (const s of [-1, 1]) door('buff', box(0.18, 2.4, 0.14).translate(s * 0.89, 1.2, 0.07));
  door('buff', archPanel(1.6, 1.85, 0.45, 2.42, { cusps: 7, cusp: 0.08, depth: 0.14 }).translate(0, 0, 0.07));
  door('sand', box(2.1, 0.12, 0.22).translate(0, 2.48, 0.11));
  // what the servants leave at the bottom: water jars, sacks, folded linen on a stool, a broom
  for (const [x, z, k] of [[44.65, -31.6, 1.3], [44.2, -31.7, 0.9], [44.7, -31.1, 0.8]]) matka(gb, x, z, k, Y);
  sack(gb, 43.55, -31.65, 0.4, 0.9, Y);
  gb.col.addBox(44.2, -31.6, 0.8, 0.4, Y, Y + 0.6, 0, { climb: false, sight: false });
  gb.B.add('woodDark', box(0.55, 0.45, 0.4).translate(44.65, Y + 0.225, -30.35));
  for (let k = 0; k < 4; k++) gb.B.add(['muslin', 'indigo', 'muslin', 'madder'][k], box(0.46, 0.06, 0.32).translate(44.65, Y + 0.48 + k * 0.062, -30.35));
  gb.col.addBox(44.65, -30.35, 0.28, 0.2, Y, Y + 0.45, 0, { surface: 'wood' });
  gb.B.add('wood', new THREE.CylinderGeometry(0.014, 0.014, 1.5, 6).rotateZ(-0.14).translate(44.88, Y + 0.95, -29.6), 'keep');
  for (let k = 0; k < 14; k++) gb.B.add('hay', box(0.008, 0.36, 0.008).rotateX((rnd() - 0.5) * 0.4).rotateZ((rnd() - 0.5) * 0.3 - 0.14).translate(44.77, Y + 0.18, -29.6 + (rnd() - 0.5) * 0.1));
}

/** The Hall of Audience: great arcades, carpets, the court's cushions, the railing and the throne's state. */
export function dressAudience(gb, { x0 = 52, x1 = 112, z0 = -36, z1 = 8, cz = -14 } = {}) {
  // the walls: dado between the niches, a lattice and an arched head inside each niche
  const niches = [];
  for (let x = x0 + 5; x < x1 - 4; x += 6.4) niches.push(x);
  const gaps = niches.map((x) => [x - 1.55, x + 1.55]);
  dadoRun(gb, 'S', z0, x0, x1 - 10, gaps, { h: 1.7 });
  dadoRun(gb, 'N', z1, x0, x1 - 10, gaps, { h: 1.7 });
  dadoRun(gb, 'E', x0, z0, z1, [[-17.2, -10.8]], { h: 1.7 });
  for (const x of niches) for (const [z, face, out] of [[z0, 'S', 1], [z1, 'N', -1]]) {
    const add = hung(gb, x, 0, z, face);
    add('buff', archPanel(2.4, 5.8, 1.3, 7.6, { cusps: 9, cusp: 0.11, depth: 0.1 }).translate(0, 0, 0.1));
    add('jali', new THREE.PlaneGeometry(2.4, 3.4).translate(0, 4.0, 0.06));
    add('buff', box(2.5, 0.14, 0.2).translate(0, 2.25, 0.12));
    if (x < x1 - 14) banner(gb, x + 3.2, 9.6, z + out * 0.34, face, Math.round(x) % 2 ? 'madder' : 'indigo', 0.62, 3.2);
    gb.B.add('gold', new THREE.OctahedronGeometry(0.3).scale(1, 1, 0.3).translate(x, 10.2, z + out * 0.08));
  }
  // a frieze of arches high on the side walls
  for (let x = x0 + 2; x < x1 - 1; x += 2.13) for (const [z, face] of [[z0, 'S'], [z1, 'N']]) {
    hung(gb, x, 0, z, face)('buff', archPanel(1.7, 11.8, 0.6, 12.8, { cusps: 5, cusp: 0.08, depth: 0.14 }).translate(0, 0, 0.08));
  }
  // the great arcade down both rows of columns (columns at x0 + 8 + k × 6.4)
  const cols = [];
  for (let k = 0; k < 8; k++) cols.push(x0 + 8 + k * 6.4);
  for (const z of [cz - 7, cz + 7]) for (let k = 0; k < cols.length - 1; k++) {
    const xm = (cols[k] + cols[k + 1]) / 2;
    arch(gb, 'buff', xm, z, 5.3, 9.2, 2.2, 12.3, 'x', 0.4, 11);
    for (const s of [-1, 1]) gb.B.add('cGold', new THREE.OctahedronGeometry(0.22).scale(1, 1, 0.3).translate(xm, 11.85, z + s * 0.22), 'keep');
  }
  // banners on the columns' faces to the nave
  for (let k = 0; k < cols.length; k += 2) {
    banner(gb, cols[k], 8.6, cz - 7 + 0.62, 'S', 'madder', 0.7, 2.6);
    banner(gb, cols[k], 8.6, cz + 7 - 0.62, 'N', 'madder', 0.7, 2.6);
  }
  // the carpets: the long one down the nave, one either side, a great rug before the dais
  carpet(gb, 'runner', (x0 + x1 - 22) / 2, cz, 5.4, x1 - x0 - 22, 'x', 0.012, 6.9);
  for (const dz of [-6, 6]) carpet(gb, 'runnerBlue', (x0 + x1 - 16) / 2, cz + dz, 1.4, x1 - x0 - 14, 'x', 0.011, 1.8);
  carpet(gb, 'rug', x1 - 12.6, cz, 8, 4.6, 'x', 0.016);
  // the nobles' places: rows of mats and bolsters in the aisles towards the throne
  for (const s of [-1, 1]) for (let x = x1 - 34; x < x1 - 14; x += 3.2) for (const d of [9.8, 16.2]) {
    gb.B.add(d > 12 ? 'indigo' : 'madder', box(2.2, 0.08, 1.8).translate(x, 0.04, cz + s * d));
    bolster(gb, x, 0.25, cz + s * (d + 0.75), 1.6, 0.17, d > 12 ? 'saffron' : 'muslin', 'x');
  }
  // the silver railing before the dais, open in the middle
  const rx = x1 - 17;
  for (const s of [-1, 1]) {
    const a = cz + s * 2.9, b = cz + s * 12, mid = (a + b) / 2, len = Math.abs(b - a);
    for (const y of [0.25, 0.95]) gb.B.add('cSilver', box(0.09, 0.08, len).translate(rx, y, mid));
    for (let z = 0; z <= len; z += 0.34) gb.B.add('cSilver', lathe([[0.025, 0], [0.055, 0.2], [0.022, 0.45], [0.03, 0.7]], 6).translate(rx, 0.25, Math.min(a, b) + z), 'keep');
    for (const z of [a, mid, b]) {
      gb.B.add('cSilver', box(0.18, 1.1, 0.18).translate(rx, 0.55, z));
      gb.B.add('cGold', new THREE.SphereGeometry(0.11, 8, 6).translate(rx, 1.18, z), 'keep');
    }
    gb.col.addBox(rx, mid, 0.1, len / 2, 0, 1.05, 0, { sight: false });
    burner(gb, x1 - 12.4, cz + s * 4.2, 0, 1.7);
    for (const d of [8.6, 11.4]) urn(gb, x1 - 11.2, cz + s * d, 0, d > 10 ? 'cBrass' : 'cBlue');
  }
  // the throne's state: a golden sun on its back, peacock fans on either side, steps' gilt edges
  const tx = x1 - 3.6, ty = 1.2;
  const sunX = tx + 0.93, sunY = ty + 3.7;
  gb.B.add('cGold', new THREE.CircleGeometry(0.55, 28).rotateY(-Math.PI / 2).translate(sunX, sunY, cz), 'keep');
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, l = i % 2 ? 0.45 : 0.8;
    gb.B.add('cGold', new THREE.ConeGeometry(0.07, l, 4).translate(0, 0.55 + l / 2, 0).rotateX(a).translate(sunX, sunY, cz), 'keep');
  }
  for (const s of [-1, 1]) {
    const z = cz + s * 2.9, x = tx - 0.6;
    gb.B.add('cSilver', new THREE.CylinderGeometry(0.03, 0.05, 2.9, 8).translate(x, ty + 1.45, z));
    gb.B.add('fan', new THREE.CircleGeometry(0.6, 24).scale(1, 1.15, 1).rotateY(-Math.PI / 2).translate(x, ty + 3.4, z), 'keep');
    for (let i = 0; i < 11; i++) {
      const a = (i / 10) * 4.2 - 2.1;
      gb.B.add('cBlue', new THREE.CircleGeometry(0.075, 10).rotateY(-Math.PI / 2).translate(x - 0.02, ty + 3.4 + Math.cos(a) * 0.5, z + Math.sin(a) * 0.45), 'keep');
      gb.B.add('cGold', new THREE.TorusGeometry(0.08, 0.014, 4, 12).rotateY(-Math.PI / 2).translate(x - 0.025, ty + 3.4 + Math.cos(a) * 0.5, z + Math.sin(a) * 0.45), 'keep');
    }
  }
  for (let k = 0; k < 3; k++) gb.B.add('gold', box(0.04, 0.05, 18 - k * 3.2).translate(x1 - 10 + k * 2.4 - 0.02, 0.4 * (k + 1) - 0.025, cz));
}

/** The vestibule between the gallery and the hall. */
export function dressVestibule(gb) {
  dadoRun(gb, 'S', -17, 46.6, 51.4);
  dadoRun(gb, 'N', -11, 46.6, 51.4);
  arch(gb, 'buff', 49, -14, 5.9, 5.4, 1.6, 8, 'z', 0.5, 11);
  carpet(gb, 'runner', 49, -14, 3.2, 4.6, 'x', 0.014);
}
