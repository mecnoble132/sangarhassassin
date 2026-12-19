// The pigeon loft's detail (scenes/loft.js builds the room and its people): a lived-in hideout. Timber
// frame with lime-plaster panels, arched coop fronts and pigeons, a window over the city, the journal board's
// map and threads, a rug, bedding, shelves, jars, sacks, things hung from the rafters. Visual only: no
// colliders, so where Azar, Nur and Firoz can stand is as before.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, lathe } from '../world.js';
import { flat, untextured } from '../render/materials.js';
import { PALETTE } from '../data/palette.js';
import { mulberry32 } from '../utils.js';
import { archPanel, matka, sack } from './dressing.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const HX = 2.3, HZ = 2.1, H = 2.6; // the room's inner faces and height (loft.js W, D, H)

// ------------------------------------------------------------------ paintings
const TEX = new Map();
function painting(name, w, h, draw) {
  if (!TEX.has(name)) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h, mulberry32(name.length * 911 + w));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.name = 'loft-' + name;
    TEX.set(name, t);
  }
  return TEX.get(name);
}

/** The city on the board: its wall, lanes, the step-well, the palace, a few places circled in red. */
const cityMap = () => painting('map', 512, 384, (g, w, h, rnd) => {
  g.fillStyle = hex(PALETTE.muslin); g.fillRect(0, 0, w, h);
  g.strokeStyle = '#4a3020'; g.lineWidth = 5; g.strokeRect(30, 30, w - 60, h - 60);
  for (let x = 40; x < w - 40; x += 34) { g.strokeRect(x, 24, 8, 8); g.strokeRect(x, h - 32, 8, 8); }
  g.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    let x = 40 + rnd() * (w - 80), y = 40 + rnd() * (h - 80);
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 4; k++) { if (k % 2) x += (rnd() - 0.5) * 130; else y += (rnd() - 0.5) * 100; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 90; i++) g.strokeRect(44 + rnd() * (w - 96), 44 + rnd() * (h - 96), 5 + rnd() * 12, 5 + rnd() * 9);
  g.lineWidth = 4; // the palace, top middle; the step-well's terraces, east
  g.strokeRect(w / 2 - 55, 40, 110, 56);
  for (const x of [-34, 0, 34]) { g.beginPath(); g.arc(w / 2 + x, 60, 13, Math.PI, 0); g.stroke(); }
  for (let k = 0; k < 4; k++) g.strokeRect(390 + k * 7, 170 + k * 7, 70 - k * 14, 70 - k * 14);
  g.strokeStyle = hex(PALETTE.madder); g.lineWidth = 6;
  for (const [x, y, r] of [[w / 2, 68, 70], [425, 205, 52], [150, 260, 30]]) { g.beginPath(); g.ellipse(x, y, r, r * 0.8, 0.2, 0, Math.PI * 1.93); g.stroke(); }
});

/** A written note: a few lines of hand, sometimes a sketch. */
const note = (i) => painting('note' + i, 128, 96, (g, w, h, rnd) => {
  g.fillStyle = hex(PALETTE.muslin); g.fillRect(0, 0, w, h);
  g.strokeStyle = '#3a2618'; g.lineWidth = 2;
  for (let y = 16; y < (i % 2 ? 48 : h - 8); y += 12) {
    g.beginPath(); g.moveTo(10, y);
    for (let x = 10; x < w - 14 - rnd() * 40; x += 6) g.lineTo(x, y + (rnd() - 0.5) * 6);
    g.stroke();
  }
  if (i % 2) { g.beginPath(); g.arc(64, 68, 16, 0, Math.PI * 2); g.moveTo(40, 90); g.quadraticCurveTo(64, 60, 90, 90); g.stroke(); }
});

/** The rug: a madder field, an indigo border, rows of small flowers and a medallion. */
const rugArt = () => painting('rug', 256, 384, (g, w, h) => {
  g.fillStyle = hex(PALETTE.madder); g.fillRect(0, 0, w, h);
  const dot = (x, y, r, c) => { g.fillStyle = hex(c); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  for (let y = 48; y < h - 40; y += 36) for (let x = 48; x < w - 40; x += 32) { dot(x, y, 6, PALETTE.saffron); dot(x, y, 2.5, PALETTE.muslin); }
  for (const [inset, lw, c] of [[14, 26, PALETTE.indigo], [3, 5, PALETTE.muslin], [30, 5, PALETTE.saffron]]) { g.strokeStyle = hex(c); g.lineWidth = lw; g.strokeRect(inset, inset, w - inset * 2, h - inset * 2); }
  for (let x = 24; x < w - 16; x += 26) for (const y of [14, h - 14]) dot(x, y, 6, PALETTE.muslin);
  for (let y = 40; y < h - 30; y += 26) for (const x of [14, w - 14]) dot(x, y, 6, PALETTE.muslin);
  g.save(); g.translate(w / 2, h / 2);
  for (const [s, c] of [[62, PALETTE.muslin], [54, PALETTE.indigo], [30, PALETTE.saffron], [16, PALETTE.madder]]) {
    g.fillStyle = hex(c); g.beginPath(); g.moveTo(0, -s * 1.4); g.lineTo(s, 0); g.lineTo(0, s * 1.4); g.lineTo(-s, 0); g.closePath(); g.fill();
  }
  g.restore();
});

/** Through the window: the sky over the city's domes and roofs, at night or at dawn. */
const view = (name, top, low, lit) => painting(name, 256, 256, (g, w, h, rnd) => {
  const sky = g.createLinearGradient(0, 0, 0, h * 0.75);
  sky.addColorStop(0, top); sky.addColorStop(1, low);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  if (lit) {
    g.fillStyle = '#dfe8ff';
    for (let i = 0; i < 70; i++) g.fillRect(rnd() * w, rnd() * h * 0.55, 1.5, 1.5);
    g.beginPath(); g.arc(190, 48, 14, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#0c0a14';
  const dome = (x, y, r) => { g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.fill(); g.fillRect(x - r, y, r * 2, h - y); g.fillRect(x - 1, y - r - 12, 2, 12); };
  dome(70, 150, 26); dome(38, 170, 12); dome(102, 170, 12); g.fillRect(168, 108, 14, h); dome(175, 108, 9); dome(226, 186, 18);
  for (let x = 0; x < w; x += 22) g.fillRect(x, 180 + rnd() * 34, 23, h);
  if (lit) { g.fillStyle = '#ffb45a'; for (let i = 0; i < 26; i++) g.fillRect(rnd() * w, 214 + rnd() * 38, 3, 4); }
});

// ------------------------------------------------------------------ the room

function frame(gb) {
  // timber posts, a mid rail and a wall plate; lime plaster between above the rail, upright boards below
  const walls = [['z', -HZ, 1, HX], ['z', HZ, -1, HX], ['x', -HX, 1, HZ], ['x', HX, -1, HZ]];
  for (const [axis, at, out, half] of walls) {
    const put = (mat, u, y, len, h, d, o = {}) => gb.block(axis === 'z' ? u : at + out * d / 2, y, axis === 'z' ? at + out * d / 2 : u,
      axis === 'z' ? len : d, h, axis === 'z' ? d : len, mat, { collide: false, carve: false, ...o });
    const door = axis === 'x' && at === HX ? [0.6 - 0.62, 0.6 + 0.62] : null;
    const spans = door ? [[-half, door[0]], [door[1], half]] : [[-half, half]];
    for (const [a, b] of spans) {
      put('plaster', (a + b) / 2, 1.0, b - a, H - 1.0, 0.012);
      put('woodDark', (a + b) / 2, 0.9, b - a, 0.1, 0.05);
      put('woodDark', (a + b) / 2, 0, b - a, 0.08, 0.04);
      for (let u = a + 0.1; u < b - 0.05; u += 0.2) put('wood', u, 0.08, 0.17, 0.82, 0.022);
    }
    put('woodDark', 0, H - 0.14, half * 2, 0.14, 0.07);
    for (let u = -half + 0.05; u <= half - 0.04; u += (half * 2 - 0.1) / 3) if (!door || u < door[0] || u > door[1]) put('woodDark', u, 0, 0.1, H, 0.06);
  }
  // a ridge beam along the room, over the cross beams
  gb.block(0, H - 0.1, 0, 0.14, 0.1, HZ * 2, 'woodDark', { collide: false, carve: false });
}

function coops(gb, rnd) {
  const z = -HZ + 0.32 + 0.31;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    const x = -1.65 + i * 0.85, y = 0.5 + j * 0.62;
    // an arched front round the opening, posts, a perch and straw spilling out
    gb.B.add('woodDark', archPanel(0.34, y + 0.35, 0.11, y + 0.52, { cusps: 3, cusp: 0.03, depth: 0.04 }).translate(x, 0, z + 0.03));
    for (const s of [-1, 1]) {
      gb.B.add('woodDark', box(0.035, 0.4, 0.04).translate(x + s * 0.17, y + 0.32, z + 0.03));
      gb.B.add('woodDark', box(0.04, 0.56, 0.04).translate(x + s * 0.37, y + 0.28, z));
      for (let k = 0; k < 3; k++) gb.B.add('woodDark', box(0.018, 0.34, 0.012).translate(x + s * (0.215 + k * 0.055), y + 0.28, z + 0.005));
    }
    gb.B.add('wood', new THREE.CylinderGeometry(0.016, 0.016, 0.5, 6).rotateZ(Math.PI / 2).translate(x, y + 0.085, z + 0.1), 'keep');
    for (let k = 0; k < 14; k++) gb.B.add('hay', box(0.11, 0.006, 0.008).rotateY(rnd() * 3).rotateZ((rnd() - 0.5) * 0.6).translate(x + (rnd() - 0.5) * 0.36, y + 0.12 + rnd() * 0.03, z + 0.02 + rnd() * 0.05));
    gb.B.add('cBrass', box(0.07, 0.05, 0.012).translate(x, y + 0.5, z + 0.055));
  }
  gb.B.add('wood', box(3.5, 0.045, 0.68).translate(-0.4, 1.7, -HZ + 0.34));
  // grain: a sack and a bowl of millet by the coops
  sack(gb, 1.55, -1.82, 0.4, 0.95);
  gb.B.add('clay', lathe([[0.02, 0], [0.09, 0.01], [0.15, 0.08], [0.13, 0.085]], 12).translate(1.98, 0, -1.6), 'keep');
  gb.B.add('hay', new THREE.SphereGeometry(0.12, 10, 5).scale(1, 0.35, 1).translate(1.98, 0.065, -1.6), 'keep');
}

/** A shelf on brackets with jars, bowls and a rolled paper or two. */
function shelf(gb, x, y, z, len, along, rnd) {
  const at = (u, v) => (along === 'x' ? [x + u, v, z] : [x, v, z + u]);
  gb.B.add('woodDark', box(along === 'x' ? len : 0.22, 0.035, along === 'x' ? 0.22 : len).translate(x, y, z));
  for (const s of [-1, 1]) gb.B.add('woodDark', box(0.05, 0.16, 0.05).translate(...at(s * (len / 2 - 0.08), y - 0.09)));
  for (let u = -len / 2 + 0.12; u < len / 2 - 0.05; u += 0.19) {
    const k = rnd();
    if (k < 0.4) matka(gb, ...[at(u, 0)[0], at(u, 0)[2]], 0.34 + rnd() * 0.12, y + 0.018);
    else if (k < 0.65) gb.B.add('cBrass', lathe([[0.02, 0], [0.045, 0.01], [0.065, 0.06], [0.03, 0.11], [0.04, 0.14]], 10).translate(...at(u, y + 0.018)), 'keep');
    else if (k < 0.85) for (let i = 0; i < 3; i++) gb.B.add('cPaper', new THREE.CylinderGeometry(0.025, 0.025, 0.19, 8).rotateX(along === 'x' ? Math.PI / 2 : 0).rotateZ(along === 'x' ? 0 : Math.PI / 2).translate(...at(u + (i - 1) * 0.04, y + 0.045 + (i === 1 ? 0.04 : 0))), 'keep');
    else gb.B.add(rnd() < 0.5 ? 'cRed' : 'cBlue', box(0.13, 0.08, 0.13).translate(...at(u, y + 0.058)));
  }
}

function furnishings(gb, rnd) {
  shelf(gb, 0.55 + 0.9, 1.55, HZ - 0.13, 1.0, 'x', rnd);
  shelf(gb, -1.3, 1.62, HZ - 0.13, 1.3, 'x', rnd);
  shelf(gb, HX - 0.13, 1.6, -1.15, 1.2, 'z', rnd);
  // bedding on the bedroll: a bolster at the head, a folded blanket at the foot, a quilt stripe
  gb.B.add('cloth', new THREE.CylinderGeometry(0.12, 0.12, 0.78, 12).rotateZ(Math.PI / 2).translate(-1.4, 0.21, 1.98), 'keep');
  for (const [i, m] of ['cBlue', 'cSaffron', 'cRed'].entries()) gb.B.add(m, box(0.84, 0.035, 0.34 - i * 0.03).translate(-1.4, 0.12 + i * 0.036, 0.52));
  for (const s of [-1, 1]) gb.B.add('cSaffron', box(0.035, 0.006, 1.86).translate(-1.4 + s * 0.4, 0.104, 1.25));
  // the low table: papers, an inkpot and reed pens, cups, bread on a plate, the lamp's clay base
  gb.B.add('clay', lathe([[0.02, 0], [0.07, 0.01], [0.1, 0.07], [0.05, 0.1]], 10).translate(0.7, 0.38, 0.9), 'keep');
  for (const [x, z, r] of [[0.43, 0.8, 0.3], [0.5, 1.04, -0.5], [0.95, 0.76, 0.12]]) gb.B.add('cPaper', box(0.22, 0.004, 0.16).rotateY(r).translate(x, 0.384 + rnd() * 0.004, z));
  gb.B.add('cBlue', lathe([[0.02, 0], [0.038, 0.01], [0.036, 0.055], [0.018, 0.07]], 10).translate(0.36, 0.38, 1.05), 'keep');
  gb.B.add('wood', new THREE.CylinderGeometry(0.005, 0.005, 0.22, 5).rotateZ(1.2).rotateY(0.6).translate(0.4, 0.43, 1.02), 'keep');
  for (const [x, z] of [[1.0, 1.08], [0.82, 1.13]]) gb.B.add('cBrass', lathe([[0.015, 0], [0.025, 0.01], [0.04, 0.08]], 10).translate(x, 0.38, z), 'keep');
  gb.B.add('cBrass', lathe([[0.02, 0], [0.11, 0.012], [0.125, 0.025]], 16).translate(1.0, 0.38, 0.88), 'keep');
  gb.B.add('burlap', new THREE.SphereGeometry(0.07, 10, 6).scale(1, 0.35, 1).translate(1.0, 0.415, 0.88), 'keep');
  // two floor cushions
  for (const [x, z, m] of [[0.15, 1.5, 'cloth2'], [1.45, 0.95, 'cloth']]) gb.B.add(m, new THREE.SphereGeometry(0.24, 14, 8).scale(1, 0.32, 1).translate(x, 0.075, z), 'keep');
  // corners: water pots, a second sack on the crate
  matka(gb, 2.05, 1.95, 1.15); matka(gb, 2.08, 1.55, 0.7); matka(gb, -2.05, -1.85, 0.9);
  sack(gb, 1.75, 1.55, 1.2, 0.75, 0.6);
  // Azar's things by the door: a dark cloak on a peg, a coil of rope with its hook
  gb.B.add('woodDark', box(0.1, 0.05, 0.7).translate(HX - 0.07, 1.78, -0.6));
  const cloak = new THREE.CylinderGeometry(0.06, 0.24, 1.05, 14, 4, true), p = cloak.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + Math.sin(a * 7) * 0.16 * (0.5 - p.getY(i)); p.setXYZ(i, p.getX(i) * k * 0.45, p.getY(i), p.getZ(i) * k); }
  cloak.computeVertexNormals();
  gb.B.add('cCloak', cloak.translate(HX - 0.17, 1.24, -0.45), 'keep');
  for (let i = 0; i < 4; i++) gb.B.add('rope', new THREE.TorusGeometry(0.17 - i * 0.008, 0.016, 6, 20).rotateY(Math.PI / 2).translate(HX - 0.1 - i * 0.012, 1.55, -0.85 + i * 0.01), 'keep');
  gb.B.add('iron', new THREE.TorusGeometry(0.06, 0.012, 5, 12, Math.PI * 1.4).rotateY(Math.PI / 2).translate(HX - 0.13, 1.33, -0.85), 'keep');
  // from the beams: bunches of drying herbs, strings of chillies, two baskets
  for (const [x, z] of [[1.2, -0.8], [1.45, -0.8], [-1.5, 0.8], [-1.25, 0.8]]) {
    gb.B.add('rope', box(0.006, 0.22, 0.006).translate(x, 2.33, z));
    for (let k = 0; k < 12; k++) gb.B.add('cHerb', new THREE.ConeGeometry(0.022, 0.2 + rnd() * 0.1, 5).translate(x + (rnd() - 0.5) * 0.09, 2.13 - rnd() * 0.05, z + (rnd() - 0.5) * 0.09), 'keep');
  }
  for (const x of [0.7, 0.86]) for (let k = 0; k < 9; k++) gb.B.add('cRed', new THREE.ConeGeometry(0.018, 0.085, 5).rotateX(Math.PI).rotateZ((rnd() - 0.5) * 1.4).translate(x + (rnd() - 0.5) * 0.05, 2.38 - k * 0.045, 0.82), 'keep');
  for (const [x, z] of [[-0.9, 1.6], [1.75, 0]]) {
    for (let k = 0; k < 3; k++) gb.B.add('rope', box(0.006, 0.45, 0.006).rotateZ(Math.sin(k * 2.1) * 0.3).rotateX(Math.cos(k * 2.1) * 0.3).translate(x + Math.sin(k * 2.1) * 0.07, 2.22, z - Math.cos(k * 2.1) * 0.07));
    gb.B.add('hay', lathe([[0.02, 0], [0.11, 0.015], [0.17, 0.11], [0.16, 0.12]], 14).translate(x, 1.9, z), 'keep');
  }
  // feathers on the boards
  for (let i = 0; i < 40; i++) gb.B.add(rnd() < 0.5 ? 'cPaper' : 'cFeather', new THREE.CircleGeometry(0.03, 6).scale(1, 0.22, 1).rotateX(-Math.PI / 2).rotateY(rnd() * 3).translate(-1.8 + rnd() * 3.2, 0.014 + rnd() * 0.004, -1.45 + rnd() * rnd() * 2), 'keep');
}

/** The window in the south wall and the frame of the journal board. */
function openings(gb) {
  const x = 0.25, z = HZ - 0.05;
  for (const s of [-1, 1]) {
    gb.B.add('woodDark', box(0.08, 0.95, 0.1).translate(x + s * 0.5, 1.45, z));
    // a shutter folded back, with its boards and two braces
    for (let k = 0; k < 2; k++) gb.B.add('wood', box(0.17, 0.86, 0.03).translate(x + s * (0.63 + k * 0.18), 1.45, z - 0.01));
    for (const y of [1.15, 1.75]) gb.B.add('woodDark', box(0.36, 0.05, 0.02).translate(x + s * 0.72, y, z - 0.035));
  }
  gb.B.add('woodDark', box(1.16, 0.08, 0.2).translate(x, 0.98, z - 0.04));
  gb.B.add('woodDark', archPanel(0.94, 1.66, 0.24, 1.98, { cusps: 7, cusp: 0.05, depth: 0.1 }).translate(x, 0, z));
  for (let u = -0.3; u <= 0.31; u += 0.2) gb.B.add('woodDark', box(0.02, 0.9, 0.02).translate(x + u, 1.46, z + 0.02));
  for (const y of [1.25, 1.55]) gb.B.add('woodDark', box(0.94, 0.02, 0.02).translate(x, y, z + 0.02));
  gb.B.add('clay', lathe([[0.02, 0], [0.05, 0.01], [0.075, 0.1], [0.06, 0.12]], 10).translate(x - 0.3, 1.02, z - 0.08), 'keep');
  for (let k = 0; k < 7; k++) gb.B.add('cHerb', new THREE.IcosahedronGeometry(0.04, 0).translate(x - 0.3 + Math.sin(k * 2.4) * 0.05, 1.18 + (k % 3) * 0.035, z - 0.08 + Math.cos(k * 2.4) * 0.04), 'keep');
  // the door's leaf: planks, two iron straps and a pull ring (the doorway behind it is chunks.js)
  for (let k = 0; k < 5; k++) gb.B.add('wood', box(0.02, 2.0, 0.18).translate(HX - 0.07, 1.02, 0.6 - 0.38 + k * 0.19));
  for (const y of [0.45, 1.6]) gb.B.add('iron', box(0.012, 0.07, 0.9).translate(HX - 0.087, y, 0.6));
  gb.B.add('iron', new THREE.TorusGeometry(0.055, 0.01, 5, 14).rotateY(Math.PI / 2).translate(HX - 0.1, 1.05, 0.3), 'keep');
  // the board's frame
  for (const y of [0.55, 1.88]) gb.B.add('woodDark', box(0.09, 0.07, 2.0).translate(-HX + 0.13, y, -0.1));
  for (const zz of [-1.07, 0.87]) gb.B.add('woodDark', box(0.09, 1.4, 0.07).translate(-HX + 0.13, 1.215, zz));
}

/** All of the room into the builder (before it is flushed). */
export function dressLoft(gb) {
  const rnd = mulberry32(41);
  const two = { side: THREE.DoubleSide };
  Object.assign(gb.mats, {
    cRed: flat(PALETTE.madder, 0.8), cBlue: flat(PALETTE.indigo, 0.8), cSaffron: flat(PALETTE.saffron, 0.8),
    cPaper: flat(PALETTE.muslin, 0.95), cBrass: flat(PALETTE.brass, 0.35, { metalness: 0.9 }),
    cHerb: flat(PALETTE.leaf, 0.95), cFeather: flat(PALETTE.iron, 0.9, two), cCloak: flat(PALETTE.indigo, 1, two),
  });
  frame(gb);
  coops(gb, rnd);
  furnishings(gb, rnd);
  openings(gb);
}

// ------------------------------------------------------------------ pictures and pigeons

/** The painted things (rug, map, notes, the window's view), the pigeons and dust in the lamplight. */
export class LoftLife {
  constructor(scene) {
    const rnd = mulberry32(12);
    const plane = (mat, w, h, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
      return m;
    };
    const rug = plane(untextured({ map: rugArt(), roughness: 0.95 }), 1.5, 2.3, 0.15, 0.008, 0.45);
    rug.rotation.x = -Math.PI / 2;
    plane(untextured({ map: cityMap(), roughness: 0.9 }), 1.5, 1.12, -HX + 0.1325, 1.215, -0.1, Math.PI / 2);
    const pins = [[-0.75, 1.55], [-0.45, 1.0], [0.1, 1.2], [0.55, 1.6], [0.6, 0.85], [-0.6, 1.3]];
    for (const [i, [z, y]] of pins.entries()) {
      const n = plane(untextured({ map: note(i % 4), roughness: 0.95 }), 0.25, 0.19, -HX + 0.14 + i * 0.0006, y, z, Math.PI / 2);
      n.rotation.z = (rnd() - 0.5) * 0.25;
    }
    // red thread from pin to pin, and the pins' heads
    const threads = [], heads = [];
    for (const [a, b] of [[0, 2], [2, 3], [2, 1], [5, 2], [2, 4]]) {
      const p = V3(-HX + 0.152, pins[a][1] + 0.08, pins[a][0]), q = V3(-HX + 0.152, pins[b][1] + 0.08, pins[b][0]);
      const d = q.clone().sub(p), g = new THREE.CylinderGeometry(0.003, 0.003, d.length(), 4);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()));
      threads.push(g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2));
    }
    for (const [z, y] of pins) heads.push(new THREE.SphereGeometry(0.014, 8, 6).translate(-HX + 0.155, y + 0.08, z));
    scene.add(new THREE.Mesh(mergeGeometries(threads), flat(PALETTE.madder, 0.8)), new THREE.Mesh(mergeGeometries(heads), flat(PALETTE.brass, 0.35, { metalness: 0.9 })));
    // the view through the window: its own light, so it shows whatever the lamps do
    this.night = view('night', '#101a3c', '#2c3566', true);
    this.morning = view('dawn', '#5a6aa0', '#f0a870', false);
    this.sky = new THREE.MeshBasicMaterial({ map: this.night, fog: false });
    plane(this.sky, 0.94, 0.92, 0.25, 1.46, HZ - 0.019, Math.PI);
    this.pigeons = [];
    const grey = flat(0x7d8494, 0.7), white = flat(PALETTE.muslin, 0.8), dark = flat(0x3c4250, 0.6), beak = flat(PALETTE.saffron, 0.6);
    const spots = [[-1.65, 0.62, -1.4], [-0.8, 1.24, -1.4], [0.9, 0.62, -1.4], [0.05, 1.24, -1.4], [-1.35, 1.72, -1.55], [-0.95, 1.72, -1.7], [0.55, 1.72, -1.55], [1.15, 1.72, -1.66]];
    for (const [i, [x, y, z]] of spots.entries()) {
      const coat = i % 3 === 2 ? white : grey, g = new THREE.Group(), head = new THREE.Group();
      const part = (mat, geo, to = g) => { const m = new THREE.Mesh(geo, mat); to.add(m); return m; };
      part(coat, new THREE.SphereGeometry(0.075, 12, 8).scale(0.85, 0.85, 1.35).rotateX(-0.25).translate(0, 0.085, 0));
      for (const s of [-1, 1]) part(i % 3 === 2 ? white : dark, new THREE.SphereGeometry(0.06, 10, 6).scale(0.28, 0.6, 1.4).rotateX(-0.2).translate(s * 0.058, 0.095, -0.02));
      part(dark, new THREE.ConeGeometry(0.035, 0.11, 6).scale(1.3, 1, 0.35).rotateX(-1.75).translate(0, 0.06, -0.13));
      part(coat, new THREE.SphereGeometry(0.038, 10, 8), head);
      part(beak, new THREE.ConeGeometry(0.011, 0.035, 6).rotateX(Math.PI / 2).translate(0, -0.004, 0.047), head);
      for (const s of [-1, 1]) part(dark, new THREE.SphereGeometry(0.007, 6, 4).translate(s * 0.032, 0.008, 0.018), head);
      head.position.set(0, 0.17, 0.075); g.add(head);
      g.position.set(x, y, z); g.rotation.y = (rnd() - 0.5) * 2.2;
      scene.add(g);
      this.pigeons.push({ head, y: 0.17, phase: rnd() * 9, rate: 0.6 + rnd() * 0.7 });
    }
    // motes drifting in the lamplight
    const motes = [];
    for (let i = 0; i < 90; i++) motes.push((rnd() - 0.5) * 2.4, (rnd() - 0.5) * 1.2, (rnd() - 0.5) * 2);
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(motes, 3));
    this.motes = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xffd8a0, size: 0.008, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.motes.position.set(-0.2, 1.45, -0.3);
    scene.add(this.motes);
  }

  setDawn(on) { this.sky.map = on ? this.morning : this.night; }

  update(t) {
    for (const p of this.pigeons) {
      // still for a while, then a few quick pecks or a turn of the head
      const k = Math.sin(t * p.rate + p.phase), busy = k > 0.6;
      p.head.position.y = p.y - (busy ? Math.abs(Math.sin(t * 9 + p.phase)) * 0.035 : 0);
      p.head.rotation.y = busy ? 0 : Math.sign(Math.sin(t * p.rate * 1.7 + p.phase * 2)) * 0.5;
    }
    this.motes.position.y = 1.45 + Math.sin(t * 0.23) * 0.06;
    this.motes.rotation.y = Math.sin(t * 0.07) * 0.2;
  }
}
