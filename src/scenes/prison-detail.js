// The step-well prison's detail (scenes/prison.js builds the rooms and the route; this dresses them): an old
// baori under a jail. Arcaded pillars, carved terraces with zig-zag stairs and niches, eaves on brackets,
// pavilions round the rim, cell fronts with arched heads and chains, a makara spout over the way out, a
// hanging cage, damp and roots, diyas, a night sky. All visual: no colliders, so the route, the jailers'
// nav grids, sight lines and the visibility gem are exactly as before. The diyas and the moon haze are
// painted light only (they are not torches), for the same reason.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, lathe } from '../world.js';
import { flat, untextured } from '../render/materials.js';
import { PALETTE } from '../data/palette.js';
import { mulberry32 } from '../utils.js';
import { archPanel, chhatri, matka, sack } from './dressing.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CELL_H = 3.2, YARD_Y = 11.8, TER = (YARD_Y - CELL_H) / 4;

// the way a wall-hung piece faces: 'S' looks to +z (it is on a north wall), 'E' to +x, and so on
const TURN = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
/** Adds geometry built facing +z, centred on x = 0, at (x, y, z) facing `face`. */
const hung = (gb, x, y, z, face) => (mat, g, uv) => gb.B.add(mat, g.rotateY(TURN[face]).translate(x, y, z), uv);
/** A point u along a wall face at the plane `at`, `out` metres proud of it. */
const onFace = (face, at, u, out = 0) => {
  const s = face === 'S' || face === 'E' ? 1 : -1;
  return face === 'N' || face === 'S' ? [u, at + s * out] : [at + s * out, u];
};

/** An arched niche on a wall: dark recess, jambs, sill and a cusped head. */
function niche(gb, face, at, u, y, w, h, mat = 'buff') {
  const [x, z] = onFace(face, at, u), add = hung(gb, x, y, z, face);
  add('cRecess', box(w, h * 0.9, 0.02).translate(0, h * 0.45, 0.012));
  if (w > 0.5) { // a carved stele: a lotus bud on a stepped foot
    add(mat, box(w * 0.34, h * 0.07, 0.06).translate(0, h * 0.035, 0.04));
    add(mat, new THREE.SphereGeometry(w * 0.12, 8, 6).scale(1, 1.7, 0.35).translate(0, h * 0.27, 0.03), 'keep');
    add(mat, new THREE.OctahedronGeometry(w * 0.07).scale(1, 1.4, 0.5).translate(0, h * 0.55, 0.03), 'keep');
  }
  for (const s of [-1, 1]) add(mat, box(0.07, h * 0.66, 0.1).translate(s * (w / 2 + 0.03), h * 0.33, 0.05));
  add(mat, box(w + 0.24, 0.07, 0.17).translate(0, -0.035, 0.085));
  add(mat, archPanel(w + 0.14, h * 0.66, h * 0.3, h + 0.05, { cusps: 5, cusp: Math.min(0.07, w * 0.08), depth: 0.09 }).translate(0, 0, 0.05));
  add(mat, box(w + 0.26, 0.06, 0.14).translate(0, h + 0.08, 0.07));
}

/** A clay lamp with its flame; the flame and its halo on the wall are collected for the glow meshes. */
function diya(gb, glow, face, at, u, y) {
  const [x, z] = onFace(face, at, u, 0.1);
  gb.B.add('clay', lathe([[0.02, 0], [0.05, 0.01], [0.07, 0.04], [0.045, 0.045]], 8).translate(x, y, z), 'keep');
  glow.flames.push(V3(x, y + 0.085, z));
  const [hx, hz] = onFace(face, at, u, 0.035);
  glow.halos.push({ p: V3(hx, y + 0.18, hz), face });
}

/** A chain of links from p down `len` metres. */
function chain(gb, x, y, z, len) {
  for (let i = 0; i * 0.085 < len; i++) {
    const g = new THREE.TorusGeometry(0.035, 0.008, 4, 8).scale(1, 1.5, 1);
    if (i % 2) g.rotateY(Math.PI / 2);
    gb.B.add('iron', g.translate(x, y - i * 0.085, z), 'keep');
  }
}

/** A root or creeper: a tapering tube through the points. */
function root(gb, pts, r, mat = 'woodDark') {
  gb.B.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V3(...p))), pts.length * 6, r, 5), 'keep');
}

// ------------------------------------------------------------------ the court

/** The four pillars: stepped feet, carved bands, bracket capitals and two tiers of arches between them. */
function pillars(gb) {
  const XS = [-0.8, 3.2], ZS = [-10.5, -14.2];
  for (const x of XS) for (const z of ZS) {
    for (const [s, y, h] of [[1.14, 0, 0.16], [1.02, 0.16, 0.18]]) gb.B.add('sand', box(s, h, s).translate(x, y + h / 2, z));
    gb.B.add('buff', new THREE.CylinderGeometry(0.66, 0.7, 0.14, 8).rotateY(Math.PI / 8).translate(x, 0.41, z));
    for (const y of [1.15, 1.32, 2.55, 7.2, 8.9, 11.2]) gb.B.add('buff', box(1.0, 0.09, 1.0).translate(x, y, z));
    // a lotus medallion on each face at eye height
    for (const [face, dx, dz] of [['S', 0, 0.452], ['N', 0, -0.452], ['E', 0.452, 0], ['W', -0.452, 0]]) {
      const add = hung(gb, x + dx, 1.85, z + dz, face);
      add('buff', new THREE.CylinderGeometry(0.24, 0.24, 0.035, 16).rotateX(Math.PI / 2));
      for (let k = 0; k < 8; k++) add('sand', new THREE.SphereGeometry(0.06, 6, 4).scale(1, 1.6, 0.5).translate(0, 0.13, 0.02).rotateZ((k * Math.PI) / 4), 'keep');
      add('buff', new THREE.SphereGeometry(0.065, 8, 6).scale(1, 1, 0.6).translate(0, 0, 0.03), 'keep');
    }
    // capitals: three stepped brackets on every side, under each tier of arches
    for (const top of [5.35, 9.65]) {
      for (const [k, w] of [[0, 1.06], [1, 1.24], [2, 1.42]]) {
        gb.B.add('buff', box(w, 0.13, 0.34).translate(x, top - 1.14 + k * 0.13, z));
        gb.B.add('buff', box(0.34, 0.13, w).translate(x, top - 1.14 + k * 0.13, z));
      }
    }
  }
  for (const top of [5.35, 9.65]) {
    for (const z of ZS) {
      gb.B.add('buff', archPanel(3.1, top - 0.75, 0.55, top, { cusps: 9, cusp: 0.11, depth: 0.45 }).translate(1.2, 0, z));
      gb.B.add('sand', box(4.9, 0.22, 0.66).translate(1.2, top + 0.11, z));
      gb.B.add('buff', box(5.0, 0.07, 0.78).translate(1.2, top + 0.25, z));
    }
    for (const x of XS) {
      gb.B.add('buff', archPanel(2.8, top - 0.75, 0.55, top, { cusps: 9, cusp: 0.11, depth: 0.45 }).rotateY(Math.PI / 2).translate(x, 0, -12.35));
      gb.B.add('sand', box(0.66, 0.22, 4.6).translate(x, top + 0.11, -12.35));
    }
  }
}

/** The four terraces: eaves on brackets, carved niches, and the step-well's zig-zag stairs on north and south. */
function terraces(gb, glow, rnd) {
  for (let k = 0; k < 4; k++) {
    const o = 0.9 * k, y0 = CELL_H + TER * k, y1 = y0 + TER;
    const xa = -6.6 - o, xb = 6.6 + o, za = -18.6 - o, zb = -1.5 + o;
    for (const [face, at, a, b] of [['S', za, xa, xb], ['N', zb, xa, xb], ['E', xa, za, zb], ['W', xb, za, zb]]) {
      const len = b - a, along = face === 'N' || face === 'S';
      const slab = (mat, h, d, y, out) => {
        const [x, z] = onFace(face, at, (a + b) / 2, out);
        gb.B.add(mat, (along ? box(len, h, d) : box(d, h, len)).translate(x, y, z));
      };
      slab('sand', 0.16, 0.08, y0 + 0.08, 0.04);                 // plinth course
      slab('buff', 0.05, 0.1, y1 - 0.42, 0.05);                  // string course
      // the eave: a thin slab tipped outwards, on brackets
      const eave = box(len - 0.6, 0.07, 0.46).rotateX(0.22).translate(0, 0, 0.23);
      const [ex, ez] = onFace(face, at, (a + b) / 2);
      hung(gb, ex, y1 - 0.14, ez, face)('buff', eave);
      for (let u = a + 0.7; u < b - 0.5; u += 1.45) {
        const [x, z] = onFace(face, at, u), add = hung(gb, x, y1 - 0.2, z, face);
        add('sand', box(0.11, 0.12, 0.3).translate(0, -0.02, 0.15));
        add('sand', box(0.09, 0.14, 0.15).translate(0, -0.14, 0.075));
      }
      const zig = face === 'S' || face === 'N';
      const step = zig ? 2.7 : 1.7, n = Math.floor((len - 1) / step), start = (a + b) / 2 - ((n - 1) * step) / 2;
      for (let i = 0; i < n; i++) {
        const u = start + i * step;
        // the east side keeps the straight flight of steps clear (prison.js buildCourt)
        if (face === 'W' && u > za + 1.6 && u < za + 5.4) continue;
        if (zig) {
          // two flights meeting at a landing: the baori's zig-zag
          for (let s = 0; s < 5; s++) {
            const [x, z] = onFace(face, at, u, 0.2);
            gb.B.add('sand', box(2.3 - s * 0.4, 0.2, 0.4).translate(x, y0 + 0.26 + s * 0.2, z));
            const [lx, lz] = onFace(face, at, u, 0.405);
            gb.B.add('buff', box(2.34 - s * 0.4, 0.035, 0.05).translate(lx, y0 + 0.36 + s * 0.2, lz));
          }
          niche(gb, face, at, u, y0 + 1.3, 0.34, 0.45);
          if (i < n - 1) niche(gb, face, at, u + step / 2, y0 + 0.75, 0.42, 0.7);
        } else {
          niche(gb, face, at, u, y0 + 0.45, 0.7, 1.05);
          if (k < 2 && rnd() < 0.22) diya(gb, glow, face, at, u, y0 + 0.47);
        }
      }
    }
  }
  // the rim: merlons, and a domed pavilion at each corner against the sky
  const xa = -9.3, xb = 9.3, za = -21.3, zb = 1.2;
  for (let x = xa; x <= xb; x += 0.62) for (const z of [za - 0.14, zb + 0.14]) {
    gb.B.add('buff', box(0.36, 0.34, 0.24).translate(x, YARD_Y + 0.17, z));
    gb.B.add('buff', new THREE.CylinderGeometry(0.19, 0.19, 0.24, 8, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).translate(x, YARD_Y + 0.34, z));
  }
  for (let z = za; z <= zb; z += 0.62) for (const x of [xa - 0.14, xb + 0.14]) {
    gb.B.add('buff', box(0.24, 0.34, 0.36).translate(x, YARD_Y + 0.17, z));
  }
  for (const x of [xa - 0.6, xb + 0.6]) for (const z of [za - 0.6, -10, zb + 0.6]) chhatri(gb, x, z, YARD_Y, z === -10 ? 0.75 : 0.95);
}

/** The court's lower walls: a plinth and a carved band, blind niches, and frames round the three ways. */
function courtWalls(gb, glow) {
  // [face, plane, from, to, gaps]: gaps are doorways and fittings the mouldings stop at
  const walls = [
    ['S', -18, -6, 6, [[1.4, 4.6]]],
    ['E', -6, -18, -6.2, [[-14.4, -12.1]]],
    ['W', 6, -18, -6.2, [[-13.45, -11.2]]],
  ];
  for (const [face, at, a, b, gaps] of walls) {
    const spans = [];
    let u = a;
    for (const [g0, g1] of gaps) { spans.push([u, g0]); u = g1; }
    spans.push([u, b]);
    for (const [s0, s1] of spans) {
      const len = s1 - s0;
      for (const [mat, h, d, y] of [['sand', 0.3, 0.1, 0.15], ['buff', 0.07, 0.13, 0.335], ['buff', 0.1, 0.09, 2.48], ['sand', 0.2, 0.06, 2.66], ['buff', 0.14, 0.2, 3.13]]) {
        const [x, z] = onFace(face, at, (s0 + s1) / 2, d / 2);
        gb.B.add(mat, (face === 'S' ? box(len, h, d) : box(d, h, len)).translate(x, y, z));
      }
    }
  }
  for (const x of [-4.9, -3.3, -1.7, -0.1, 5.3]) niche(gb, 'S', -18, x, 1.05, 0.72, 1.2);
  for (const z of [-16.9, -15.5, -10.6, -9.0, -7.4]) niche(gb, 'E', -6, z, 1.05, 0.72, 1.2);
  for (const z of [-16.6, -15.0, -8.8, -7.2]) niche(gb, 'W', 6, z, 1.05, 0.72, 1.2);
  for (const [f, at, u] of [['S', -18, -3.3], ['S', -18, 5.3], ['E', -6, -15.5], ['E', -6, -9.0], ['W', 6, -7.2], ['W', 6, -15.0]]) diya(gb, glow, f, at, u, 1.07);

  // Firoz's door: a heavy carved surround
  for (const x of [1.36, 4.64]) {
    gb.B.add('buff', box(0.26, 2.6, 0.24).translate(x, 1.3, -18.0));
    gb.B.add('sand', box(0.36, 0.3, 0.32).translate(x, 0.15, -18.0));
    for (const y of [1.0, 2.0]) gb.B.add('sand', box(0.32, 0.08, 0.28).translate(x, y, -18.0));
  }
  gb.B.add('buff', box(3.7, 0.3, 0.3).translate(3, 2.75, -18.0));
  gb.B.add('sand', box(3.9, 0.1, 0.38).translate(3, 2.95, -18.0));
  for (let x = 1.6; x <= 4.4; x += 0.35) gb.B.add('sand', new THREE.OctahedronGeometry(0.09).scale(1, 1, 0.5).translate(x, 2.75, -17.84), 'keep');
  // the jailers' stair door: iron-studded jambs and an arch over it
  const door = hung(gb, 5.98, 0, -12, 'W');
  for (const s of [-1, 1]) door('buff', box(0.2, 2.2, 0.16).translate(s * 0.72, 1.1, 0.08));
  door('buff', archPanel(1.64, 2.2, 0.35, 2.75, { cusps: 7, cusp: 0.07, depth: 0.14 }).translate(0, 0, 0.07));
  door('sand', box(1.9, 0.12, 0.26).translate(0, 2.81, 0.13));
  for (let y = 0.3; y < 2.2; y += 0.38) for (const s of [-1, 1]) door('iron', new THREE.SphereGeometry(0.035, 6, 4).translate(s * 0.72, y, 0.17), 'keep');
  // the overflow's mouth: voussoirs round it, and a makara (water-beast) spout above — the landmark for the way out
  const mouth = hung(gb, -6, 0, -13.25, 'E');
  for (const s of [-1, 1]) for (let y = 0.2; y < 2.5; y += 0.42) mouth('buff', box(0.34, 0.38, 0.2).translate(s * 1.18, y, 0.1));
  mouth('buff', archPanel(2.7, 2.5, 0.34, 3.0, { cusps: 1, cusp: 0, depth: 0.2 }).translate(0, 0, 0.1));
  for (let i = -3; i <= 3; i++) mouth('sand', box(0.04, 0.4, 0.03).rotateZ(-i * 0.09).translate(i * 0.36, 2.86 - i * i * 0.012, 0.21));
  const head = hung(gb, -6, -1.45, -13.25, 'E'); // the head, half as big again as built, sitting over the arch
  const beast = (mat, g, uv) => head(mat, g.scale(1.45, 1.45, 1.45), uv);
  beast('sand', box(0.62, 0.42, 0.34).translate(0, 3.32, 0.17));
  beast('sand', box(0.44, 0.2, 0.4).translate(0, 3.34, 0.5));       // upper jaw
  beast('sand', box(0.36, 0.09, 0.34).translate(0, 3.09, 0.44));     // lower jaw
  beast('dark', box(0.34, 0.12, 0.3).translate(0, 3.2, 0.44));
  beast('buff', new THREE.TorusGeometry(0.12, 0.05, 6, 12, Math.PI * 1.5).translate(0, 3.56, 0.6), 'keep'); // curled snout
  for (const s of [-1, 1]) {
    beast('buff', new THREE.SphereGeometry(0.085, 8, 6).translate(s * 0.2, 3.46, 0.42), 'keep');
    beast('dark', new THREE.SphereGeometry(0.035, 6, 4).translate(s * 0.2, 3.47, 0.5), 'keep');
    beast('buff', new THREE.ConeGeometry(0.05, 0.14, 5).rotateX(Math.PI).translate(s * 0.13, 3.19, 0.66), 'keep');
    beast('buff', new THREE.ConeGeometry(0.11, 0.34, 6).rotateZ(-s * 0.9).translate(s * 0.45, 3.5, 0.14), 'keep'); // crest
  }

  // the jailers' corner by the door: a spear rack, coiled rope, a ledger shelf
  const rack = hung(gb, 5.98, 0, -9.7, 'W');
  for (const y of [0.8, 1.6]) rack('woodDark', box(0.9, 0.07, 0.1).translate(0, y, 0.06));
  for (const u of [-0.3, 0, 0.3]) {
    rack('wood', new THREE.CylinderGeometry(0.018, 0.018, 2.0, 6).translate(u, 1.1, 0.13), 'keep');
    rack('iron', new THREE.ConeGeometry(0.04, 0.24, 4).translate(u, 2.22, 0.13), 'keep');
  }
  for (const y of [0, 0.05, 0.1]) gb.B.add('rope', new THREE.TorusGeometry(0.2 - y * 0.3, 0.028, 6, 16).translate(5.93, 1.55 - y, -14.9 + y).rotateY(0), 'keep');
}

/** The cells: arched heads and pilasters on their fronts; straw, chains, a blanket and scratched days inside. */
function cells(gb, glow, rnd) {
  for (const x of [-6, -3, 0, 3, 6]) {
    const px = Math.max(-5.88, Math.min(5.88, x));
    gb.B.add('sand', box(0.42, 0.26, 0.2).translate(px, 0.13, -6.08));
    gb.B.add('buff', box(0.26, 3.2, 0.1).translate(px, 1.6, -6.12));
    for (const y of [1.2, 2.45]) gb.B.add('sand', box(0.34, 0.09, 0.16).translate(px, y, -6.12));
  }
  for (const x0 of [-6, -3, 0, 3]) {
    const cx = x0 + 1.5;
    gb.B.add('buff', archPanel(2.76, 2.35, 0.55, 3.2, { cusps: 9, cusp: 0.1, depth: 0.1 }).translate(cx, 0, -6.1));
    gb.B.add('sand', new THREE.OctahedronGeometry(0.12).scale(1, 1, 0.4).translate(cx, 3.05, -6.17), 'keep');
    // on the back wall (z −2.1): a ring and chain with a cuff, the days scratched in fives
    for (const dx of [0.55, 1.05]) {
      gb.B.add('iron', new THREE.TorusGeometry(0.07, 0.014, 5, 12).translate(x0 + dx, 1.5, -2.13), 'keep');
      chain(gb, x0 + dx, 1.43, -2.15, 0.75 + rnd() * 0.3);
    }
    for (let g = 0; g < 2 + Math.floor(rnd() * 3); g++) {
      const u = x0 + 1.7 + (g % 3) * 0.34, y = 1.55 - Math.floor(g / 3) * 0.24;
      for (let i = 0; i < 4; i++) gb.B.add('plaster', box(0.012, 0.15, 0.006).translate(u + i * 0.05, y, -2.104));
      gb.B.add('plaster', box(0.24, 0.012, 0.006).rotateZ(0.5).translate(u + 0.075, y, -2.108));
    }
    // a torn blanket on the straw, loose straw round it, a bowl
    gb.B.add('burlap', box(0.8, 0.025, 1.0).rotateY((rnd() - 0.5) * 0.3).translate(x0 + 1.95, 0.135, -3.05));
    for (let i = 0; i < 26; i++) gb.B.add('hay', box(0.22, 0.008, 0.012).rotateY(rnd() * Math.PI).translate(x0 + 1.9 + (rnd() - 0.5) * 1.7, 0.07 + rnd() * 0.02, -3.0 + (rnd() - 0.5) * 1.6));
    gb.B.add('wood', lathe([[0.03, 0.12], [0.09, 0.13], [0.13, 0.19], [0.11, 0.19]], 10).translate(x0 + 0.85, -0.05, -3.4), 'keep');
    matka(gb, x0 + 0.5, -2.5, 0.75);
    // a vaulting rib overhead
    gb.B.add('woodDark', box(2.7, 0.12, 0.16).translate(cx, 3.12, -4.1));
    // the lamp niche in the side wall
    niche(gb, 'E', x0 === -6 ? -6 : x0 + 0.15, -4.4, 1.6, 0.3, 0.42, 'sand');
  }
  diya(gb, glow, 'E', 0.15, -4.4, 1.62);
  diya(gb, glow, 'E', -6, -4.4, 1.62);
}

/** Age: roots down the walls, moss at the water line and off the eaves, fallen stone, floating leaves. */
function decay(gb, rnd) {
  root(gb, [[-7.4, YARD_Y, -19.4], [-7.3, 9.6, -20.1], [-6.5, 7.4, -19.2], [-6.6, 5.3, -19.3], [-6.05, 3.2, -18.55], [-5.95, 1.4, -17.93], [-5.7, 0, -17.8]], 0.09);
  root(gb, [[-7.3, 9.4, -20.0], [-5.6, 8.0, -19.4], [-4.9, 6.2, -20.0], [-4.3, 4.4, -18.9], [-4.4, 3.2, -17.95]], 0.045);
  root(gb, [[-6.6, 5.3, -19.3], [-6.9, 4.0, -18.0], [-6.05, 3.0, -17.2], [-5.95, 2.2, -16.4]], 0.03);
  root(gb, [[9.2, YARD_Y, -3], [8.4, 9.5, -3.5], [7.5, 7.4, -4.5], [6.55, 5.0, -5.2], [6.05, 3.2, -6.4], [5.96, 2.0, -6.5]], 0.07);
  // moss: a ragged dark-green line at the water, and strands off the lowest eave
  for (const [face, at, a, b] of [['S', -18, -6, 1.2], ['E', -6, -18, -14.4], ['E', -6, -12.1, -6.2], ['W', 6, -18, -6.2]]) {
    for (let u = a + 0.1; u < b; u += 0.17) {
      const h = 0.04 + rnd() * rnd() * 0.3, [x, z] = onFace(face, at, u, 0.108);
      const along = face === 'S';
      gb.B.add('cMoss', box(along ? 0.19 : 0.008, h, along ? 0.008 : 0.19).translate(x, h / 2 + 0.03, z));
    }
  }
  for (let i = 0; i < 90; i++) {
    const face = ['S', 'N', 'E', 'W'][i % 4], along = face === 'S' || face === 'N', k = rnd() < 0.7 ? 0 : 1, o = 0.9 * k;
    const at = { S: -18.6 - o, N: -1.5 + o, E: -6.6 - o, W: 6.6 + o }[face];
    const u = along ? -6 + rnd() * 12 : -18 + rnd() * 16;
    const h = 0.06 + rnd() * 0.24, [x, z] = onFace(face, at, u, 0.45);
    gb.B.add('cMoss', box(0.011, h, 0.011).translate(x, CELL_H + TER * (k + 1) - 0.24 - h / 2, z));
  }
  // fallen stones against the walls (ankle high, you step over them)
  for (const [cx, cz] of [[-5.6, -17.5], [-5.7, -7.0], [5.6, -17.4], [0.8, -17.75], [-5.75, -11.6]]) {
    for (let i = 0; i < 7; i++) {
      const s = 0.07 + rnd() * 0.16;
      gb.B.add(rnd() < 0.5 ? 'sand' : 'buff', box(s, s * 0.7, s * 1.2).rotateY(rnd() * 3).rotateZ((rnd() - 0.5) * 0.6).translate(cx + (rnd() - 0.5) * 0.6, s * 0.25, cz + (rnd() - 0.5) * 0.6));
    }
  }
  for (let i = 0; i < 60; i++) gb.B.add(rnd() < 0.7 ? 'cMoss' : 'hay', new THREE.CircleGeometry(0.035 + rnd() * 0.05, 5).rotateX(-Math.PI / 2).scale(1, 1, 0.55).rotateY(rnd() * 3).translate(-5.5 + rnd() * 11, 0.066, -17.6 + rnd() * 11), 'keep');
  // chains off the lowest ledge
  for (const [x, z, l] of [[-5.96, -8.2, 1.8], [-5.96, -16.2, 1.3], [5.96, -15.6, 1.5], [-2.6, -17.96, 0.9], [5.96, -8, 1.1]]) chain(gb, x, CELL_H + 0.05, z + 0.01, l);
}

// ------------------------------------------------------------------ the cistern and the yard

function cistern(gb, glow, rnd) {
  // the north wall behind the empty walkway: an arcade, and the walkway's brackets and rail
  for (let x = -29.9; x <= -21.5; x += 2.1) niche(gb, 'S', -19, x, 4.55, 1.3, 2.3);
  for (let x = -30.9; x <= -19.6; x += 1.4) {
    gb.B.add('sand', box(0.16, 0.18, 2.3).translate(x, 4.1, -17.85));
    gb.B.add('sand', box(0.14, 0.34, 0.7).translate(x, 3.86, -18.65));
  }
  for (let x = -31.3; x <= -19.3; x += 0.75) gb.B.add('iron', new THREE.CylinderGeometry(0.02, 0.02, 0.85, 5).translate(x, 4.92, -16.66), 'keep');
  gb.B.add('woodDark', box(12.1, 0.07, 0.09).translate(-25.3, 5.37, -16.66));
  // courses and damp on the walls clear of the climbing lip (which stays the one pale edge on the south wall)
  for (const y of [0.55, 2.1, 6.6, 8.6]) {
    gb.B.add('buff', box(13.3, 0.14, 0.08).translate(-25.3, y, -18.96));
    gb.B.add('buff', box(0.08, 0.14, 11.9).translate(-31.96, y, -13));
  }
  for (const z of [-17, -14.6, -12.2, -9.8]) niche(gb, 'E', -32, z, 2.6, 0.9, 1.5);
  diya(gb, glow, 'E', -32, -12.2, 2.62);
  // ribs across the roof, and roots through it
  for (let x = -31; x <= -20; x += 2.6) gb.B.add('sand', box(0.4, 0.35, 12).translate(x, 8.82, -13));
  root(gb, [[-31.9, 9, -18], [-31.9, 6.5, -17.2], [-31.92, 4, -16], [-31.95, 1.8, -16.4], [-31.9, 0, -15.6]], 0.08);
  root(gb, [[-31.9, 6.5, -17.2], [-31.93, 5.4, -18.2], [-31.93, 3.6, -18.5]], 0.035);
  root(gb, [[-31.92, 4, -16], [-31.93, 2.9, -14.9], [-31.93, 1.2, -14.8], [-31.9, 0, -14.3]], 0.03);
  for (let i = 0; i < 40; i++) {
    const h = 0.2 + rnd() * 0.8;
    gb.B.add('cMoss', box(0.02, h, 0.02).translate(-31.8 + rnd() * 12.8, 9 - h / 2, -18.7 + rnd() * 1.2));
  }
}

function shaftAndYard(gb, glow, rnd) {
  const y = YARD_Y;
  // the well's kerb: dressed stones round the mouth, clear of the way up
  for (const [dx, dz, w, d] of [[-0.82, 0, 0.3, 1.9], [0.82, 0, 0.3, 1.9], [0, -0.82, 1.34, 0.3], [0, 0.82, 1.34, 0.3]]) gb.B.add('buff', box(w, 0.07, d).translate(-30.4 + dx, y + 0.035, -1 + dz));
  // the dyers' houses round the yard: doors, shuttered windows, eaves and roof lines
  const walls = [['S', -10, -39.6, -22.4], ['N', 8, -39.6, -22.4], ['E', -40, -9.6, 7.6]];
  for (const [face, at, a, b] of walls) {
    const along = face !== 'E', len = b - a;
    for (const [mat, h, d, yy] of [['sand', 0.4, 0.12, 0.2], ['buff', 0.12, 0.3, 3.3], ['buff', 0.18, 0.2, 4.95]]) {
      const [x, z] = onFace(face, at, (a + b) / 2, d / 2);
      gb.B.add(mat, (along ? box(len, h, d) : box(d, h, len)).translate(x, y + yy, z));
    }
    for (let u = a + 1.8; u < b - 1; u += 3.4) {
      niche(gb, face, at, u, y + 0.02, 1.0, 2.2);
      niche(gb, face, at, u + 1.7, y + 3.55, 0.55, 0.9);
      const [x, z] = onFace(face, at, u);
      const add = hung(gb, x, y, z, face);
      for (const s of [-1, 1]) add('woodDark', box(0.47, 1.45, 0.06).translate(s * 0.25, 0.74, 0.04));
      add('buff', box(1.5, 0.08, 0.5).rotateX(0.25).translate(0, 2.55, 0.25));
    }
  }
  // the vats' rims and hoops
  for (const [vx, vz] of [[-35, -5], [-35, 2], [-26, 3], [-26, -6]]) {
    for (const [r, h, t] of [[1.02, 0.9, 0.07], [1.07, 0.55, 0.03], [1.11, 0.16, 0.035]]) gb.B.add(h > 0.8 ? 'clay' : 'iron', new THREE.TorusGeometry(r, t, 6, 24).rotateX(Math.PI / 2).translate(vx, y + h, vz), 'keep');
    gb.B.add('wood', new THREE.CylinderGeometry(0.03, 0.03, 1.9, 6).rotateZ(1.25).rotateY(vx * vz).translate(vx + 0.3, y + 1.05, vz), 'keep'); // the stirring pole
  }
  // the long dyed lengths across the yard: separate pieces on a line, hanging unevenly
  for (const [mat, z] of [['cBlue', -8.5], ['cRed', 6.5]]) {
    gb.B.add('rope', new THREE.CylinderGeometry(0.012, 0.012, 12.6, 4).rotateZ(Math.PI / 2).translate(-31, y + 2.72, z), 'keep');
    for (const s of [-1, 1]) gb.B.add('wood', new THREE.CylinderGeometry(0.05, 0.06, 2.75, 6).translate(-31 + s * 6.3, y + 1.37, z), 'keep');
    for (let i = 0; i < 9; i++) {
      const w = 0.85 + rnd() * 0.3, h = 1.3 + rnd() * 0.7, g = new THREE.PlaneGeometry(w, h, 6, 1), pos = g.attributes.position;
      for (let v = 0; v < pos.count; v++) pos.setZ(v, Math.sin(pos.getX(v) * 14 + i) * 0.05 * (pos.getY(v) < 0 ? 1 : 0.25)); // folds
      g.computeVertexNormals();
      gb.B.add(i % 4 === 2 ? 'cSaffron' : mat, g.translate(-36.4 + i * 1.35, y + 2.7 - h / 2, z), 'keep');
    }
  }
  diya(gb, glow, 'S', -10, -30.6, y + 1.4);
  diya(gb, glow, 'E', -40, 1.2, y + 1.4);
  // the gate: a carved surround and studded leaf
  const gate = hung(gb, -22, y, 1.8, 'W');
  for (const s of [-1, 1]) gate('buff', box(0.24, 2.6, 0.2).translate(s * 0.92, 1.3, 0.1));
  gate('buff', box(2.3, 0.22, 0.3).translate(0, 2.72, 0.15));
  gate('buff', archPanel(1.9, 2.9, 0.4, 3.55, { cusps: 7, cusp: 0.08, depth: 0.14 }).translate(0, 0, 0.07));
  for (let dx = 0.25; dx < 1.3; dx += 0.3) for (const h of [0.5, 1.25, 2.0]) gb.B.add('iron', new THREE.SphereGeometry(0.035, 6, 4).translate(-21.55 + dx, y + h, 0.72), 'keep');
  // dyers' things: skeins drying on poles, pots, sacks, stains
  for (const [px, pz] of [[-38.6, -7.4], [-24.6, -8.4]]) {
    gb.B.add('wood', new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6).rotateZ(Math.PI / 2).translate(px, y + 1.9, pz), 'keep');
    for (const s of [-1, 1]) gb.B.add('wood', new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6).translate(px + s * 1.3, y + 0.95, pz), 'keep');
    for (let i = 0; i < 11; i++) gb.B.add(['cRed', 'cBlue', 'cSaffron'][i % 3], new THREE.TorusGeometry(0.065, 0.022, 5, 10).scale(1, 4.2, 1).translate(px - 1.05 + i * 0.21, y + 1.6 - rnd() * 0.1, pz), 'keep');
  }
  for (const [x, z, s] of [[-39.2, 6.8, 1.2], [-38.3, 7.2, 0.9], [-39.3, 5.7, 0.8], [-23, -9.3, 1], [-33.6, -9.3, 1.1]]) matka(gb, x, z, s, y);
  for (const [x, z] of [[-39, -9], [-38.3, -9.2], [-23.1, 7.1]]) sack(gb, x, z, rnd() * 3, 1, y);
  for (const [mat, cx, cz] of [['cBlue', -35, -5], ['cRed', -35, 2], ['cSaffron', -26, 3], ['cBlue', -26, -6]]) {
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.3, r = 1.15 + rnd() * 0.5;
      gb.B.add(mat, new THREE.CircleGeometry(0.05 + rnd() * 0.14, 7).rotateX(-Math.PI / 2).translate(cx + Math.cos(a) * r, y + 0.006 + i * 0.0003, cz + Math.sin(a) * r), 'keep');
    }
  }
}

/** All of it, into the prison's builder. Returns what the glow meshes need (PrisonLife). */
export function dressPrison(gb) {
  const rnd = mulberry32(83);
  const glow = { flames: [], halos: [] };
  Object.assign(gb.mats, {
    cMoss: flat(PALETTE.leaf, 0.95), cRecess: flat(PALETTE.stoneRedShade, 1),
    cRed: flat(PALETTE.madder, 0.8, { side: THREE.DoubleSide }), cBlue: flat(PALETTE.indigo, 0.8, { side: THREE.DoubleSide }), cSaffron: flat(PALETTE.saffron, 0.8, { side: THREE.DoubleSide }),
  });
  pillars(gb);
  terraces(gb, glow, rnd);
  courtWalls(gb, glow);
  cells(gb, glow, rnd);
  decay(gb, rnd);
  cistern(gb, glow, rnd);
  shaftAndYard(gb, glow, rnd);
  return glow;
}

// ------------------------------------------------------------------ light and movement

/** A soft round spot for halos, the haze and the moon. */
function dotTexture(hard = 0) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 32 * hard, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const additive = (params) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...params });

/** The flames, the sky, and what moves: drips and their rings, bats at the well's mouth, a hanging cage. */
export class PrisonLife {
  constructor(scene, glow, iron) {
    const rnd = mulberry32(7);
    const still = (mesh) => { mesh.userData.noAO = true; scene.add(mesh); return mesh; };
    // flames and their halos: one mesh each
    still(new THREE.Mesh(mergeGeometries(glow.flames.map((p) => new THREE.ConeGeometry(0.022, 0.085, 6).translate(p.x, p.y, p.z))),
      new THREE.MeshBasicMaterial({ color: 0xffb347, fog: false })));
    this.halo = additive({ map: dotTexture(), color: 0xff8a2a, opacity: 0.32 });
    still(new THREE.Mesh(mergeGeometries(glow.halos.map(({ p, face }) => new THREE.PlaneGeometry(0.95, 0.95).rotateY(TURN[face]).translate(p.x, p.y, p.z))), this.halo));
    // moonlight coming down the well: two faint crossed sheets, fading out before the water
    const beam = [];
    for (const [ry, w] of [[0.35, 3.2], [1.9, 2.6]]) {
      const g = new THREE.PlaneGeometry(w, 12, 4, 6), pos = g.attributes.position, col = [];
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / (w / 2), v = pos.getY(i) / 6; // −1…1
        const a = Math.max(0, 1 - u * u) * Math.min(1, (v + 1) * 0.9);
        col.push(a, a, a);
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      beam.push(g.rotateY(ry).rotateZ(-0.12).translate(1.0, 6.4, -12.4));
    }
    still(new THREE.Mesh(mergeGeometries(beam), additive({ color: 0x6a86c8, opacity: 0.07, vertexColors: true, fog: false })));
    // stars and a moon over both openings
    const stars = [];
    for (let i = 0; i < 260; i++) stars.push(-12 + rnd() * 24, YARD_Y + 2.9, -26 + rnd() * 32);
    for (let i = 0; i < 90; i++) stars.push(-40 + rnd() * 18, YARD_Y + 5.0, -10 + rnd() * 18);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
    still(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0x9fb0d8, size: 1.6, sizeAttenuation: false, fog: false })));
    const moon = still(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(Math.PI / 2), additive({ map: dotTexture(0.55), color: 0xdfe8ff, fog: false })));
    moon.position.set(-4.5, YARD_Y + 2.8, -17);

    // drips off the lowest eave and the arches, each with a ring where it lands
    this.drips = [[-6.1, 3.0, -9.5], [-6.1, 3.0, -17], [1.2, 4.55, -10.5], [1.9, 4.6, -14.2], [-3, 3.0, -17.5], [5.6, 3.0, -16.6], [-25, 4.1, -16.9], [-22, 8.6, -12], [-28.5, 8.6, -10]]
      .map(([x, y, z]) => ({ x, y, z, floor: x < -6.6 ? -0.045 : 0.07, t: rnd() * 3, every: 1.8 + rnd() * 2.6 }));
    const n = this.drips.length;
    this.drop = still(new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 5, 4).scale(1, 2.6, 1), new THREE.MeshBasicMaterial({ color: 0x8fb8c0 }), n));
    this.ring = still(new THREE.InstancedMesh(new THREE.RingGeometry(0.82, 1, 20).rotateX(-Math.PI / 2), additive({ color: 0xffffff }), n));
    this.drop.frustumCulled = this.ring.frustumCulled = false;
    for (let i = 0; i < n; i++) this.ring.setColorAt(i, new THREE.Color(0, 0, 0));
    // bats round the mouth of the well
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.05, -0.22, 0.07, -0.02, 0, 0, -0.06, 0, 0, 0.05, 0, 0, -0.06, 0.22, 0.07, -0.02], 3));
    this.bats = still(new THREE.InstancedMesh(wing, new THREE.MeshBasicMaterial({ color: 0x05050a, side: THREE.DoubleSide, fog: false }), 7));
    this.bats.frustumCulled = false;
    this.flight = Array.from({ length: 7 }, () => ({ r: 2 + rnd() * 4, y: 8.6 + rnd() * 3, w: 0.5 + rnd() * 0.7, a: rnd() * 6.3, flap: 9 + rnd() * 5 }));
    // an iron cage on a long chain from the upper arches, turning a little
    const bars = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      bars.push(new THREE.CylinderGeometry(0.016, 0.016, 1.2, 5).translate(Math.cos(a) * 0.36, -3.1, Math.sin(a) * 0.36));
      bars.push(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 5).rotateZ(0.9).translate(0.18, -2.36, 0).rotateY(a));
    }
    for (const y of [-3.7, -3.1, -2.5]) bars.push(new THREE.TorusGeometry(0.36, 0.022, 5, 20).rotateX(Math.PI / 2).translate(0, y, 0));
    for (let i = 0; i < 24; i++) {
      const link = new THREE.TorusGeometry(0.035, 0.009, 4, 8).scale(1, 1.5, 1);
      if (i % 2) link.rotateY(Math.PI / 2);
      bars.push(link.translate(0, -i * 0.09, 0));
    }
    this.cage = new THREE.Mesh(mergeGeometries(bars), iron);
    this.cage.position.set(-3.6, 7.3, -8.6);
    scene.add(this.cage);
    gbArm(scene, iron);

    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    this.update(0, 0);
  }

  update(dt, t) {
    const m = this.m;
    this.halo.opacity = 0.3 + Math.sin(t * 7.3) * 0.02 + Math.sin(t * 3.1) * 0.025;
    this.cage.rotation.set(Math.sin(t * 0.7) * 0.025, Math.sin(t * 0.21) * 0.5, Math.sin(t * 0.53) * 0.018);
    for (const [i, d] of this.drips.entries()) {
      d.t = (d.t + dt) % d.every;
      const fall = Math.sqrt((2 * (d.y - d.floor)) / 9.8);
      const falling = d.t < fall;
      m.makeScale(falling ? 1 : 0, falling ? 1 : 0, falling ? 1 : 0).setPosition(d.x, falling ? d.y - 4.9 * d.t * d.t : d.y, d.z);
      this.drop.setMatrixAt(i, m);
      const k = (d.t - fall) / 1.1, on = !falling && k < 1, s = on ? 0.03 + k * 0.34 : 0;
      m.makeScale(s, 1, s).setPosition(d.x, d.floor + 0.004, d.z);
      this.ring.setMatrixAt(i, m);
      const v = on ? 0.22 * (1 - k) : 0;
      this.ring.setColorAt(i, this.c.setRGB(v * 0.7, v * 0.9, v));
    }
    this.drop.instanceMatrix.needsUpdate = this.ring.instanceMatrix.needsUpdate = this.ring.instanceColor.needsUpdate = true;
    for (const [i, b] of this.flight.entries()) {
      const a = b.a + t * b.w;
      m.makeRotationY(-a).scale(V3(1, Math.sin(t * b.flap + i) * 2.2, 1));
      m.setPosition(Math.cos(a) * b.r, b.y + Math.sin(a * 2.3) * 0.5, -10 + Math.sin(a) * b.r * 1.3);
      this.bats.setMatrixAt(i, m);
    }
    this.bats.instanceMatrix.needsUpdate = true;
  }
}

/** The beam the cage hangs from, out of the west terrace. */
function gbArm(scene, iron) {
  const arm = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.14, 0.14), iron);
  arm.position.set(-5.5, 7.38, -8.6);
  scene.add(arm);
}

// ------------------------------------------------------------------ the rusted bars

export const PRY_TIME = 2.6;  // s from the first heave to the way being open
export const SNAP_AT = 0.7;   // the rusted foot gives way
export const BEND_AT = 1.3;   // the broken length is down, and he starts on the bar beside it
const PIECE = 1.9;            // how much of the middle bar comes away
const ease = (a, b, t) => THREE.MathUtils.smoothstep(t, a, b);

/**
 * The three bars at the gap in Azar's grate. The middle one is rusted through at the foot: it snaps and
 * comes away in his hands, and he uses the length to lever the two beside it apart, so they stay bowed.
 * pose(t) shows the moment t seconds in (0 = straight and whole).
 */
export class LooseBars {
  constructor(scene, iron, xs, z, y1) {
    this.xs = xs; this.z = z; this.y1 = y1;
    const rust = untextured({ color: 0x5e3320, roughness: 0.85, metalness: 0.35 });
    const mesh = (mat, g = new THREE.BufferGeometry()) => { const m = new THREE.Mesh(g, mat); scene.add(m); return m; };
    const rod = (len, r = 0.025) => new THREE.CylinderGeometry(r, r, len, 6);
    this.sides = [mesh(iron), mesh(iron)];
    this.whole = mesh(iron, rod(y1)); this.whole.position.set(xs[1], y1 / 2, z);
    this.neck = mesh(rust, rod(0.22, 0.02)); this.neck.position.set(xs[1], 0.29, z); // the tell: eaten thin and brown
    this.scabs = [[0.42, 0.028], [0.17, 0.03], [0.5, 0.027]].map(([y, r]) => { const m = mesh(rust, rod(0.07, r)); m.position.set(xs[1], y, z); return m; });
    // what is left once it has gone: a stub at the foot, the rest hanging from the top rail, jagged ends
    this.left = [mesh(rust, rod(0.2)), mesh(iron, rod(y1 - PIECE - 0.2))];
    this.left[0].position.set(xs[1], 0.1, z);
    this.left[1].position.set(xs[1], (y1 + PIECE + 0.2) / 2, z);
    for (const [y, s] of [[0.23, 1], [PIECE + 0.17, -1]]) {
      const tip = mesh(rust, new THREE.ConeGeometry(0.024, 0.07, 4));
      tip.position.set(xs[1], y, z); tip.rotation.x = s < 0 ? Math.PI : 0;
      this.left.push(tip);
    }
    this.piece = mesh(iron, rod(PIECE));
    this.bow = -1;
    this.pose(0);
  }

  /** A side bar bowed out by d at chest height (rebuilt only while it moves). */
  bend(i, d) {
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const y = (k / 16) * this.y1, u = THREE.MathUtils.clamp((y - 0.2) / 2.2, 0, 1), b = Math.sin(Math.PI * u) ** 1.5;
      pts.push(V3(this.xs[i * 2] + (i ? d : -d) * b, y, this.z - Math.abs(d) * 0.45 * b)); // out, and into the court
    }
    const m = this.sides[i];
    m.geometry.dispose();
    m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 6);
  }

  pose(t) {
    const broken = t >= SNAP_AT;
    for (const m of [this.whole, this.neck, ...this.scabs]) m.visible = !broken;
    for (const m of [...this.left, this.piece]) m.visible = broken;
    // before it gives: two hard shakes
    const shake = !broken && t > 0 ? Math.sin(t * 34) * 0.012 * Math.sin((t / SNAP_AT) * Math.PI * 2) ** 2 : 0;
    this.whole.position.x = this.neck.position.x = this.xs[1] + shake;
    // the broken length: pulled inwards, then down into the straw beside the grate
    const pull = ease(SNAP_AT, SNAP_AT + 0.25, t), drop = THREE.MathUtils.clamp((t - SNAP_AT - 0.25) / 0.35, 0, 1) ** 2;
    this.piece.position.set(
      this.xs[1] + drop * 0.45,
      THREE.MathUtils.lerp(0.2 + PIECE / 2, 0.15, drop),
      this.z + pull * 0.16 + drop * 0.2);
    this.piece.rotation.set(pull * 0.08 * (1 - drop), drop * -0.25, drop * -Math.PI / 2);
    // then the bars beside it, one heave each
    const a = ease(BEND_AT, BEND_AT + 0.55, t), b = ease(BEND_AT + 0.7, PRY_TIME, t);
    const key = a + b * 2;
    if (key !== this.bow) { this.bow = key; this.bend(0, 0.21 * a); this.bend(1, 0.23 * b); }
  }
}
