// The guard's head, sculpted in code: skull, brow ridge, eye sockets with lids, nose, cheekbones, ears and
// neck as one surface; a face veil that drapes from the nose over the chin and neck; and a wrapped turban
// whose bands bunch into folds. Head space: +z is the face, +y up, origin near the middle of the head.
import * as THREE from '../node_modules/three/build/three.module.js'; // a path, not 'three': this also runs in the sculpt worker, which has no import map (Vite maps it back to 'three')
import { Seg, Ell, smin, smax, polygonize, paint } from './sdfmesh.js';
import { clamp, smoothstep } from './utils.js';

export const EYES = [[-0.031, 0.0125, 0.0765], [0.031, 0.0125, 0.0765]];
export const EYE_R = 0.0122;

function headShape() {
  const cranium = new Ell([0, 0.012, -0.006], [0.077, 0.096, 0.094]);
  const face = new Ell([0, -0.03, 0.022], [0.064, 0.075, 0.072]);
  const chin = new Ell([0, -0.084, 0.056], [0.03, 0.022, 0.028]);
  const jaws = [1, -1].map((s) => new Seg([0.055 * s, -0.02, -0.012], [0.026 * s, -0.08, 0.048], 0.016, 0.014));
  const cheeks = [1, -1].map((s) => new Ell([0.046 * s, 0.0, 0.056], [0.02, 0.014, 0.022]));
  const brow = new Ell([0, 0.034, 0.075], [0.05, 0.012, 0.017]);
  const browSides = [1, -1].map((s) => new Ell([0.033 * s, 0.031, 0.077], [0.022, 0.009, 0.014], [0, 0, -0.18 * s]));
  const bridge = new Seg([0, 0.024, 0.089], [0, -0.016, 0.11], 0.0062, 0.0092);
  const tip = new Ell([0, -0.02, 0.107], [0.011, 0.0105, 0.011]);
  const alae = [1, -1].map((s) => new Ell([0.0115 * s, -0.026, 0.098], [0.0075, 0.0065, 0.0075]));
  const lips = new Ell([0, -0.05, 0.09], [0.022, 0.01, 0.012]);
  const ears = [1, -1].map((s) => new Ell([0.077 * s, 0.0, -0.008], [0.0075, 0.025, 0.016], [0, 0.3 * s, 0]));
  const earRims = [1, -1].map((s) => new Ell([0.081 * s, 0.004, -0.011], [0.0042, 0.022, 0.0135], [0, 0.3 * s, 0]));
  const sockets = EYES.map((e) => new Ell([e[0], e[1] + 0.0005, e[2] + 0.0105], [0.018, 0.0105, 0.014]));
  const upperLids = EYES.map((e) => new Ell([e[0], e[1] + 0.0066, e[2] + 0.0068], [0.0168, 0.0058, 0.011])); // high enough that the eyes read open
  const lowerLids = EYES.map((e) => new Ell([e[0], e[1] - 0.0074, e[2] + 0.0078], [0.0155, 0.0042, 0.0092]));
  const neck = new Seg([0, -0.06, -0.016], [0, -0.17, -0.01], 0.05, 0.052, { sx: 1, sz: 0.9, up: [0, 0, 1] });
  // the bare skull (also the base the veil drapes over)
  const skull = (x, y, z) => {
    let d = smin(cranium.d(x, y, z), face.d(x, y, z), 0.02);
    d = smin(d, chin.d(x, y, z), 0.015);
    for (const j of jaws) d = smin(d, j.d(x, y, z), 0.015);
    for (const c of cheeks) d = smin(d, c.d(x, y, z), 0.012);
    d = smin(d, brow.d(x, y, z), 0.01);
    for (const b of browSides) d = smin(d, b.d(x, y, z), 0.008);
    d = smin(d, bridge.d(x, y, z), 0.006);
    d = smin(d, tip.d(x, y, z), 0.005);
    for (const a of alae) d = smin(d, a.d(x, y, z), 0.004);
    d = smin(d, lips.d(x, y, z), 0.008);
    return d;
  };
  const head = (x, y, z) => {
    let d = skull(x, y, z);
    for (const s of sockets) d = smax(d, -s.d(x, y, z), 0.005);
    for (const l of upperLids) d = smin(d, l.d(x, y, z), 0.003);
    for (const l of lowerLids) d = smin(d, l.d(x, y, z), 0.003);
    for (let i = 0; i < 2; i++) d = smin(d, smin(ears[i].d(x, y, z), earRims[i].d(x, y, z), 0.004), 0.006);
    return smin(d, neck.d(x, y, z), 0.02);
  };
  return { skull, head, neck };
}

// The beard and sideburns painted by headColour, as 0..1 (shared so cleanFace can take them off again).
function beardAt(x, y, z) {
  const side = smoothstep(0.052, 0.066, Math.abs(x)) * smoothstep(0.012, -0.01, y) * smoothstep(0.065, 0.02, z) * smoothstep(-0.03, 0.0, z);
  return Math.max(side, smoothstep(-0.03, -0.055, y) * smoothstep(-0.02, 0.02, z));
}

/** A copy of a sculpted head with no beard or sideburns (for women and boys). Also softens the brow a touch. */
export function cleanFace(geo) {
  const g = geo.clone();
  const p = g.attributes.position, c = g.attributes.color.clone();
  for (let i = 0; i < p.count; i++) {
    const b = beardAt(p.getX(i), p.getY(i), p.getZ(i));
    if (b <= 0) continue;
    c.setXYZ(i, Math.min(1, c.getX(i) / (1 - b * 0.72)), Math.min(1, c.getY(i) / (1 - b * 0.74)), Math.min(1, c.getZ(i) / (1 - b * 0.75)));
  }
  g.setAttribute('color', c);
  return g;
}

function headColour(x, y, z) {
  let r = 1, g = 1, b = 1;
  // slightly darker skin around the eyes (kept subtle: the dusk light already shadows the sockets)
  for (const e of EYES) {
    const d = Math.hypot(x - e[0], (y - e[1]) * 1.3, z - e[2]);
    const k = Math.exp(-(d * d) / (0.016 * 0.016));
    r *= 1 - 0.1 * k; g *= 1 - 0.13 * k; b *= 1 - 0.09 * k;
  }
  // warm cheeks, nose and ears
  const warm = Math.max(
    Math.exp(-((Math.abs(x) - 0.045) ** 2 + (y + 0.01) ** 2 + (z - 0.06) ** 2) / 4e-4),
    Math.exp(-(x * x + (y + 0.015) ** 2 + (z - 0.105) ** 2) / 2e-4),
    smoothstep(0.07, 0.085, Math.abs(x)) * smoothstep(0.04, 0.0, Math.abs(y)) * 0.5);
  g *= 1 - warm * 0.1; b *= 1 - warm * 0.1;
  // close-cropped beard and sideburns along the jaw (where the veil leaves them visible)
  const beard = beardAt(x, y, z);
  r = r * (1 - beard * 0.72); g = g * (1 - beard * 0.74); b = b * (1 - beard * 0.75);
  // hairline at the back of the neck
  const nape = smoothstep(-0.02, -0.06, z) * smoothstep(-0.09, -0.04, y);
  r *= 1 - nape * 0.7; g *= 1 - nape * 0.72; b *= 1 - nape * 0.73;
  return [r, g, b];
}

// A tilted, elliptical torus with soft pleats: the turban is wound from several of these.
class Band {
  constructor(y, ax, az, r, tiltX, tiltZ, seed) {
    this.e = new Ell([0, y, -0.006], [1, 1, 1], [tiltX, 0, tiltZ]);
    this.ax = ax; this.az = az; this.r = r; this.seed = seed;
    this.m = Math.min(ax, az);
  }
  d(x, y, z) {
    const e = this.e, m = e.m;
    const px = x - e.cx, py = y - e.cy, pz = z - e.cz;
    const lx = m[0] * px + m[1] * py + m[2] * pz;
    const ly = m[3] * px + m[4] * py + m[5] * pz;
    const lz = m[6] * px + m[7] * py + m[8] * pz;
    const a = Math.atan2(lz, lx);
    const q = (Math.hypot(lx / this.ax, lz / this.az) - 1) * this.m;
    // the cloth bunches into soft pleats along the band
    const rr = this.r * (1 + 0.09 * Math.sin(a * 9 + this.seed) + 0.05 * Math.sin(a * 17 + this.seed * 2.3));
    return Math.hypot(q, ly * 1.05) - rr;
  }
}

function turbanShape() {
  const dome = new Ell([0, 0.062, -0.008], [0.09, 0.072, 0.108]);
  // wound in rolls that cross each other at the front (alternate tilts), each a flattened tube with its pleats;
  // the creases between them are kept tight so every roll reads at a distance
  const bands = [
    new Band(0.036, 0.088, 0.105, 0.0172, 0.1, 0.0, 0.3),
    new Band(0.057, 0.087, 0.104, 0.0172, -0.2, 0.09, 1.7),
    new Band(0.077, 0.083, 0.1, 0.0166, 0.21, -0.09, 3.1),
    new Band(0.096, 0.074, 0.09, 0.016, -0.17, 0.07, 4.4),
    new Band(0.113, 0.058, 0.072, 0.0152, 0.12, -0.04, 5.9),
  ];
  const top = new Ell([0, 0.118, -0.01], [0.056, 0.028, 0.068]);
  const sdf = (x, y, z) => {
    let d = dome.d(x, y, z);
    for (const b of bands) d = smin(d, b.d(x, y, z), 0.0035);
    d = smin(d, top.d(x, y, z), 0.008);
    // the bottom edge sits on the brow and above the ears
    return smax(d, -(y - 0.024 + 0.022 * smoothstep(0.02, -0.06, z) - 0.012 * smoothstep(0.03, 0.09, z)), 0.004);
  };
  // shade: darker down in the creases between rolls (how far the surface is from the nearest roll's own)
  sdf.shade = (x, y, z) => {
    let near = Infinity;
    for (const b of bands) near = Math.min(near, Math.abs(b.d(x, y, z)));
    return 1 - 0.32 * smoothstep(0.0008, 0.005, near);
  };
  // the cloth's colour (multiplies the turban material): leheriya, the tie-dyed diagonal waves of a Rajput
  // safa, in a deep red over the base colour, every other roll a shade deeper so each roll reads
  sdf.colour = (x, y, z) => {
    let near = Infinity, at = 0;
    bands.forEach((b, i) => { const d = Math.abs(b.d(x, y, z)); if (d < near) { near = d; at = i; } });
    const tone = at % 2 ? 0.88 : 1;
    const a = Math.atan2(x, z);
    const wave = Math.sin((a * 0.1 + y * 0.55 + 0.004 * Math.sin(a * 6)) * Math.PI * 2 / 0.016);
    const red = smoothstep(0.35, 0.75, wave) * (near < 0.006 ? 1 : 0.6);
    const k = sdf.shade(x, y, z) * tone;
    return [k, k * (1 - 0.58 * red), k * (1 - 0.62 * red)];
  };
  return sdf;
}

// A full, close beard over the jaw and chin up to the cheek line, sideburns to the ears, the mouth left
// clear; and a thick moustache sweeping out over the corners of the mouth and curling up at the ends
// (a Rajput guard's). Built on the bare skull, so it fits the face exactly.
function beardShape(skull) {
  const chin = new Ell([0, -0.096, 0.06], [0.028, 0.02, 0.022]);
  const mouth = new Ell([0, -0.05, 0.096], [0.021, 0.0095, 0.022]);
  const stache = [];
  for (const s of [1, -1]) {
    const pts = [[0.0, -0.037, 0.106], [0.016 * s, -0.04, 0.1], [0.03 * s, -0.047, 0.088], [0.046 * s, -0.045, 0.074], [0.058 * s, -0.032, 0.066], [0.061 * s, -0.016, 0.064]];
    const r = [0.0062, 0.0068, 0.0062, 0.0048, 0.0034, 0.0018];
    for (let i = 0; i < pts.length - 1; i++) stache.push(new Seg(pts[i], pts[i + 1], r[i], r[i + 1]));
  }
  const top = (ax) => -0.047 + 0.06 * smoothstep(0.022, 0.07, ax); // the cheek line, from mouth corner to ear
  const beard = (x, y, z) => {
    const ax = Math.abs(x), phi = Math.atan2(x, z);
    const front = z + 0.004 - 0.02 * smoothstep(0.05, 0.075, ax); // > 0 in front of the ears
    // how far inside the beard's edges: it thins out towards them, so it grows out of the skin, not off it
    const inside = Math.min(top(ax) - y, front * 0.8, y + 0.128 + 0.03);
    const edge = smoothstep(0.0, 0.016, inside);
    // thicker at the chin than the cheeks; combed strands along it
    const t = 0.0011 + edge * (0.0022 + 0.0042 * smoothstep(-0.04, -0.095, y) * smoothstep(0.065, 0.03, ax))
      + edge * (0.0008 * Math.sin(phi * 46 + y * 260) + 0.0004 * Math.sin(phi * 97 - y * 410));
    let d = skull(x, y, z) - t;
    d = smin(d, chin.d(x, y, z), 0.012);
    d = smax(d, y - top(ax), 0.003);
    d = smax(d, -front, 0.003); // stops in front of the ears
    d = smax(d, -(y + 0.128), 0.006);
    return smax(d, -mouth.d(x, y, z), 0.004);
  };
  return (x, y, z) => {
    let m = Infinity;
    for (const g of stache) m = smin(m, g.d(x, y, z), 0.004);
    return smin(beard(x, y, z), m, 0.003);
  };
}

function veilShape(skull, neck) {
  // the cloth hangs straight from the nose tip to the chin, then over the throat to the collar
  const tent = new Seg([0, -0.024, 0.104], [0, -0.09, 0.072], 0.008, 0.01);
  const drape = new Seg([0, -0.09, 0.012], [0, -0.21, 0.004], 0.05, 0.062, { sx: 1, sz: 0.86, up: [0, 0, 1] });
  return (x, y, z) => {
    let d = smin(skull(x, y, z), tent.d(x, y, z), 0.022);
    d = smin(d, smin(drape.d(x, y, z), neck.d(x, y, z), 0.02), 0.03);
    const phi = Math.atan2(x, z);
    const folds = 0.0016 * Math.sin(phi * 7 + y * 38) * smoothstep(0.0, -0.12, y) + 0.0008 * Math.sin(phi * 13 - y * 60);
    d -= 0.0032 + folds;
    // top edge: just below the eyes at the front, rising to tuck into the turban at the sides
    const topY = -0.003 + 0.045 * smoothstep(0.55, 1.4, Math.abs(phi)) + 0.004 * Math.sin(phi * 3);
    d = smax(d, y - topY, 0.003);
    return smax(d, -(y + 0.215), 0.004);
  };
}

function eyeTexture() {
  const c = new OffscreenCanvasOr(128, 64);
  const x = c.getContext('2d');
  x.fillStyle = '#e4d8c8'; x.fillRect(0, 0, 128, 64);
  // faint veins towards the edges
  x.strokeStyle = 'rgba(160,60,50,0.25)'; x.lineWidth = 0.6;
  for (let i = 0; i < 14; i++) { x.beginPath(); const a = i / 14 * 128; x.moveTo(a, i % 2 ? 0 : 64); x.quadraticCurveTo(a + 8, 32, 32 + (a - 32) * 0.3, 32); x.stroke(); }
  const g = x.createRadialGradient(32, 32, 1, 32, 32, 9.5);
  g.addColorStop(0, '#0a0604'); g.addColorStop(0.32, '#0a0604'); g.addColorStop(0.36, '#3a2414'); g.addColorStop(0.8, '#5a3a20'); g.addColorStop(1, '#1e120a');
  x.fillStyle = g; x.beginPath(); x.arc(32, 32, 9.5, 0, Math.PI * 2); x.fill();
  return c;
}
function OffscreenCanvasOr(w, h) {
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}

function rayToSurface(sdf, p, dir) {
  for (let t = 0; t < 0.06; t += 0.0004) {
    const q = p.clone().addScaledVector(dir, t);
    if (sdf(q.x, q.y, q.z) < 0) return q;
  }
  return p.clone();
}

// Everything returned is plain geometry, so it can be built in a worker and sent across.
export function buildGuardHead(cell = 0.0024) {
  const { skull, head, neck } = headShape();
  const hg = polygonize(head, [-0.1, -0.18, -0.105], [0.1, 0.12, 0.13], cell);
  paint(hg, headColour, (x, y, z) => [(x + z * 0.6) / 0.06, (y + z * 0.3) / 0.06]);
  const veil = veilShape(skull, neck);
  const vg = polygonize(veil, [-0.115, -0.225, -0.115], [0.115, 0.07, 0.145], cell * 1.3);
  paint(vg, null, (x, y, z) => [Math.atan2(x, z) * 0.09, y]);
  const turban = turbanShape();
  const tg = polygonize(turban, [-0.13, 0.0, -0.14], [0.13, 0.18, 0.13], cell * 1.4);
  paint(tg, turban.colour,
    (x, y, z) => [Math.atan2(x, z) * 0.1, y]);
  // beard and moustache (worn instead of the veil by the skinned guard): strands lighter and darker
  const beard = beardShape(skull);
  const bg = polygonize(beard, [-0.1, -0.14, -0.04], [0.1, 0.03, 0.13], cell * 1.25);
  paint(bg, (x, y, z) => { const k = 0.75 + 0.25 * clamp((Math.sin(Math.atan2(x, z) * 46 + y * 260) + 1) * 0.5, 0, 1); return [k, k, k]; },
    (x, y, z) => [Math.atan2(x, z) * 0.09, y]);
  // eyebrows: short thick strokes laid onto the brow ridge
  const brows = [];
  for (const s of [-1, 1]) {
    const pts = [[0.011, 0.031], [0.022, 0.035], [0.034, 0.036], [0.046, 0.032], [0.053, 0.027]].map(([ax, ay]) => {
      const p = rayToSurface(head, new THREE.Vector3(ax * s, ay, 0.14), new THREE.Vector3(0, 0, -1));
      return p.add(new THREE.Vector3(0, 0, 0.0012));
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 16, 0.0021, 6, false);
    // taper the outer end and flatten against the skin
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = clamp((Math.abs(p.getX(i)) - 0.011) / 0.042, 0, 1);
      const c = curve.getPoint(t);
      const k = 1 - 0.55 * t;
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k * 1.1, c.z + (p.getZ(i) - c.z) * k * 0.45);
    }
    g.computeVertexNormals();
    brows.push(g);
  }
  return { head: hg, veil: vg, turban: tg, beard: bg, brows, eyeCanvas: typeof document !== 'undefined' ? eyeTexture() : null };
}
export { eyeTexture };
