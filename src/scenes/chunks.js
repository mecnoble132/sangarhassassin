// District chunks for the one connected outdoor city (PLAN.md Q4, hybrid loading).
//
// A chunk is a rectangle of the city (a district, or part of one) with two looks:
//   detail:  full geometry, shadow casting, its people updating (chunk.update is called)
//   standIn: a cheap version for far away: the same building masses merged into one mesh,
//            one flat material, no shadows, nothing updating.
// Both are built when the city is built and kept in memory, so switching is only a visibility
// flip: no pause while you walk. Distance haze (the scene's fog) hides the moment of the swap.
// A chunk with no detail builder is a far-only stand-in (the skyline beyond the walls); a real
// district can replace it later by adding a chunk with a detail builder.
//
// Collision for every chunk is always present (it is cheap); only the visuals and updates switch.
import * as THREE from 'three';
import { archPanel } from './dressing.js';
import { PALETTE, tintOver, archToken } from '../data/palette.js';
import { wrapLight, thinCloth, SANGARH_OLD } from '../shading.js';
import { bakeMeshes } from '../bake.js';

// ?bake=off: no vertex bake (the meshes stay open), for comparing
const BAKE_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('bake') === 'off';
import { Builder, xf, box } from '../world.js';
import { matFromSet, weather, flat, untextured } from '../render/materials.js';
import { bolt } from '../render/bolts.js';
import { withTrim } from '../trim.js';
import { mulberry32 } from '../utils.js';
import { farHouseMat, tagFar, mergeFar, mergeFarColours, farColours, FAR_GAIN } from './farshade.js';

export const DETAIL_IN = 45;   // metres from a chunk's edge: closer than this -> detail
export const DETAIL_OUT = 55;  // further than this -> stand-in (the gap stops flicker at the border)

export class Chunk {
  /**
   * @param {object} o
   * @param {string} o.id
   * @param {string} o.name
   * @param {{x0:number,z0:number,x1:number,z1:number}} o.bounds  rectangle in metres
   */
  constructor({ id, name, bounds }) {
    this.id = id; this.name = name; this.bounds = bounds;
    this.detail = new THREE.Group(); this.detail.name = `chunk:${id}:detail`;
    this.standIn = new THREE.Group(); this.standIn.name = `chunk:${id}:far`;
    this.hasDetail = false;
    this.state = null; // 'detail' | 'far'
    this.update = null; // (dt, t) => {} for the chunk's people; only runs while detailed
  }
  distanceTo(x, z) {
    const b = this.bounds;
    const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1);
    return Math.hypot(dx, dz);
  }
  contains(x, z) { return this.distanceTo(x, z) === 0; }
  setState(s) {
    if (this.state === s) return false;
    if (s === 'detail' && !this.hasDetail) s = 'far';
    if (this.state === s) return false;
    this.state = s;
    this.detail.visible = s === 'detail';
    this.standIn.visible = s === 'far';
    return true;
  }
}

export class ChunkManager {
  constructor(scene) {
    this.scene = scene;
    this.chunks = [];
    this.swaps = 0;      // how many swaps happened (for tests and the FPS panel)
    this.onSwap = null;  // (chunk, state) => {}
  }
  add(chunk) {
    this.chunks.push(chunk);
    this.scene.add(chunk.detail, chunk.standIn);
    chunk.setState('far');
    return chunk;
  }
  get(id) { return this.chunks.find((c) => c.id === id); }
  /** Pick detail or stand-in for every chunk from the player position; run near chunks' updates. */
  update(pos, dt, t, force = false) {
    for (const c of this.chunks) {
      const d = c.distanceTo(pos.x, pos.z);
      const want = force ? (d < (DETAIL_IN + DETAIL_OUT) / 2 ? 'detail' : 'far')
        : d < DETAIL_IN ? 'detail' : d > DETAIL_OUT ? 'far' : c.state;
      if (c.setState(want)) { this.swaps++; this.onSwap?.(c, c.state); }
      if (c.state === 'detail' && c.update && dt > 0) c.update(dt, t);
    }
  }
  /** Which chunk the player stands in (or null in the streets between). */
  at(x, z) { return this.chunks.find((c) => c.hasDetail && c.contains(x, z)) ?? null; }
  summary() { return this.chunks.filter((c) => c.hasDetail).map((c) => `${c.id}:${c.state === 'detail' ? 'near' : 'far'}`).join(' '); }
}

// ------------------------------------------------------------------ grey-box kit
// Quick, playable blockout pieces (PLAN.md Stage 5: "grey blocks you can play in"). Each piece adds
// its detailed geometry, its collider, and its mass to the stand-in.

export function greyboxMaterials(T) {
  const g = T.grime;
  const mats = {
    sand: weather(matFromSet(T.sandstone, { normalScale: 1.1, color: tintOver(PALETTE.stoneRed, T.sandstone) }), g, { damp: 0.8, dampH: 0.9, streak: 0.8, topY: 7, dust: 0.6, variation: 0.17 }),
    buff: weather(matFromSet(T.buffstone, { normalScale: 1.0, color: tintOver(PALETTE.stoneBuff, T.buffstone) }), g, { damp: 0.7, dampH: 0.5, dust: 0.8, variation: 0.14, tint: [1.05, 0.95, 0.85] }),
    plaster: weather(matFromSet(T.plaster, { normalScale: 0.8, color: tintOver(PALETTE.plasterLime, T.plaster) }), g, { damp: 0.6, dampH: 0.6, dust: 0.5, variation: 0.1 }),
    wood: weather(matFromSet(T.wood, { normalScale: 1.0 }), g, { variation: 0.15, dust: 0.5, tintAmt: 0.2 }),
    woodDark: weather(matFromSet(T.wood, { normalScale: 1.0, color: 0x6f6050 }), g, { variation: 0.12, dust: 0.3, tintAmt: 0.2 }),
    cloth: thinCloth(matFromSet(T.clothStriped, { side: THREE.DoubleSide, normalScale: 1.0, span: 1.5 })), // awnings: the sun shows through
    cloth2: thinCloth(matFromSet(T.clothStriped2, { side: THREE.DoubleSide, normalScale: 1.0, span: 1.5 })),
    clay: weather(matFromSet(T.terracotta, { normalScale: 0.8 }), g, { variation: 0.12, dust: 0.7, tintAmt: 0.15 }),
    paving: weather(matFromSet(T.paving, { normalScale: 1.2, color: tintOver(PALETTE.groundPaving, T.paving) }), g, { variation: 0.2, dust: 0.35, tint: [1.1, 0.95, 0.85], tintAmt: 0.4, roughVar: 0.15 }),
    dark: flat(0x120c09, 1), // window and door openings: a palette colour, merged with the chunk's other plain colours
    // a window with a lamp behind it: glows at night (CityScene.applyTime sets emissiveIntensity)
    glow: untextured({ color: 0x120c09, roughness: 1, emissive: new THREE.Color().setRGB(1.0, 0.48, 0.16), emissiveIntensity: 0 }),
    // set dressing (scenes/dressing.js)
    earth: matFromSet(T.earth, { normalScale: 1.3 }),
    brass: matFromSet(T.brass, { metalness: 1, normalScale: 0.4 }),
    iron: matFromSet(T.iron, { metalness: 0.7, color: 0x4a4440, roughness: 0.6 }),
    jali: matFromSet(T.jali, { alphaTest: 0.5, side: THREE.DoubleSide, normalScale: 1 }),
    pot: matFromSet(T.terracotta, { normalScale: 0.6, color: 0xc88a68 }),
    burlap: wrapLight(matFromSet(T.clothPlain, { color: 0xb49a76, normalScale: 1.4, span: 0.5 }), 0.25),
    rope: matFromSet(T.clothPlain, { color: 0x9a8668, normalScale: 1.6, span: 0.2 }),
    hay: matFromSet(T.clothPlain, { color: 0xc4a45c, normalScale: 2.0, span: 0.25 }),
    canvas: bolt(T.clothPlain, { color: 0xcfc2a4, normalScale: 1.2, span: 0.8 }), // thin cloth: one mesh a chunk with the silks
    canvas2: bolt(T.clothPlain, { color: 0x8a5a3c, normalScale: 1.2, span: 0.8 }),
    // washing on the lines across the alleys (climb-quarter.js laundry)
    ...Object.fromEntries(['muslin', 'indigo', 'madder', 'saffron'].map((c, i) => ['wash' + i, bolt(T.clothPlain, { color: PALETTE[c], normalScale: 1.1, span: 0.6 })])),
  };
  withTrim(mats.sand, T.sandstone, T.trim); withTrim(mats.buff, T.buffstone, T.trim); // mouldings (trim.js)
  // The far stand-in's colour for a block of each material: the average albedo of its texture under its colour
  // (A15 #4), so a buff-stone or plastered house doesn't swap to a red box at 55 m. Not enumerable: code that
  // walks the material keys doesn't see it.
  const tone = (set, color = 0xffffff) => {
    const m = set?.mean ?? [0.5, 0.5, 0.5], c = new THREE.Color(color);
    return new THREE.Color(c.r * m[0], c.g * m[1], c.b * m[2]).getHex();
  };
  Object.defineProperty(mats, 'farTone', { value: {
    sand: PALETTE.stoneRed, buff: PALETTE.stoneBuff, plaster: PALETTE.plasterLime, paving: PALETTE.groundPaving,
    wood: tone(T.wood), woodDark: tone(T.wood, 0x6f6050), clay: tone(T.terracotta), earth: tone(T.earth),
    pot: tone(T.terracotta, 0xc88a68),
  } });
  return mats;
}

// One flat material per stand-in colour. Lambert is the cheapest lit material; fog still applies.
// Fogless ones are for the far skyline, which would vanish completely in the city haze: their
// colour is mixed towards the haze by hand instead (a fixed "aerial perspective").
const FAR_MATS = new Map();
const HAZE = new THREE.Color().setRGB(0.36, 0.27, 0.27);
/** Re-tint the far skyline for the time of day: the haze colour it fades into, and how dark it is. */
export function setFarHaze(haze, k = 0.55, dim = 1) {
  HAZE.setRGB(...haze);
  for (const m of FAR_MATS.values()) tintFar(m, k, dim);
}

// Aerial perspective by hand: the haze is light scattered towards the eye, so it is added unlit
// (emissive) and the lit surface colour is weakened by the same amount. Lerping the lit colour
// towards the haze instead left the mountains pitch black at night (moonlight × haze ≈ nothing)
// above a plain that the real fog paints in the brighter haze colour.
function tintFar(m, k, dim) {
  m.color.copy(m.userData.base).multiplyScalar(dim);
  if (!m.userData.fogless) return;
  m.color.multiplyScalar(1 - k);
  m.emissive.copy(HAZE).multiplyScalar(k);
}

export function farMat(color, fogless = false) {
  const key = `${color}:${fogless}`;
  if (!FAR_MATS.has(key)) {
    // Sangarh's far variant (farshade.js), lit like the city; no fog where fogless. Its geometry needs a colour
    // attribute (farColours). One of its own: tintFar changes it with the time of day.
    const m = SANGARH_OLD ? new THREE.MeshLambertMaterial({ color, fog: !fogless })
      : farHouseMat(color, { scale: 1, fog: fogless ? 0 : 1, fogMax: fogless ? 0 : 1, vc: true, paint: false, own: true });
    m.userData.base = new THREE.Color(color).multiplyScalar(SANGARH_OLD ? 1 : FAR_GAIN);
    m.userData.fogless = fogless;
    tintFar(m, 0.55, 1);
    FAR_MATS.set(key, m);
  }
  return FAR_MATS.get(key);
}

// ?cells=off: one mesh a material in each chunk, as before (for comparing)
const CELLS_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('cells') === 'off';

export class Greybox {
  constructor(mats, col, seed = 1, { fogless = false } = {}) {
    this.mats = mats; this.col = col; this.fogless = fogless;
    this.B = new Builder();
    this.far = new Map(); // colour -> [geometry]
    this.rnd = mulberry32(seed);
    this.frnd = mulberry32(seed + 999); // window seeds for the stand-ins (keeps this.rnd's sequence)
  }

  /** Any box: centre x/z, bottom y0, size w (x) × h × d (z). */
  block(x, y0, z, w, h, d, mat = 'sand', o = {}) {
    const g = this.B.add(mat, xf(box(w, h, d), { x, y: y0 + h / 2, z, ry: o.yaw ?? 0 }));
    if (o.carve === false) g.userData.plain = true; // no moulding on it, whatever its height (trim.js)
    if (o.collide !== false) this.col.addBox(x, z, w / 2, d / 2, y0, y0 + h, o.yaw ?? 0, { surface: o.surface ?? 'stone', climb: o.climb !== false, hang: o.hang === true });
    // the stand-in takes the colour of the block's material where it is known (greyboxMaterials farTone)
    if (o.far) this.farBox(x, y0, z, w, h, d, (!SANGARH_OLD && this.mats.farTone?.[mat]) || o.far, o.yaw, o.farWin);
  }

  /** A mass for the far stand-in; win: paint windows on it (farshade.js). */
  farBox(x, y0, z, w, h, d, color = 0x9a6a52, yaw = 0, win = false) {
    const g = box(w, h, d).toNonIndexed();
    g.rotateY(yaw ?? 0);
    g.translate(x, y0 + h / 2, z);
    tagFar(g, y0 + h, win ? this.frnd() : -1);
    color = archToken(color); // palette tokens only (data/palette.js)
    if (!this.far.has(color)) this.far.set(color, []);
    this.far.get(color).push(g);
  }

  /**
   * A flat-roofed house you can climb onto: body, cornice lip, door, and a dark band of windows.
   * door: 'N'|'S'|'E'|'W' side for a (closed, non-working) door; null for none.
   */
  house(x, z, w, d, h, { mat = 'sand', door = null, far = 0x9a6a52, climb = true, hang = false } = {}) {
    this.block(x, 0, z, w, h, d, mat, { far, climb, hang, farWin: true });
    // cornice: a stepped moulding all round, a thin lip over a shallower course (visual only)
    this.B.add('buff', xf(box(w + 0.36, 0.08, d + 0.36), { x, y: h - 0.04, z }));
    this.B.add('buff', xf(box(w + 0.18, 0.12, d + 0.18), { x, y: h - 0.14, z }));
    if (door) this.doorway(x, z, w, d, door, 0);
    // small dark windows on the upper floor
    if (h > 3.6) for (const side of ['N', 'S', 'E', 'W']) {
      const along = side === 'N' || side === 'S' ? w : d;
      const n = Math.max(1, Math.floor(along / 2.6));
      for (let i = 0; i < n; i++) {
        if (this.rnd() < 0.35) continue;
        const u = (i + 0.5) / n - 0.5;
        this.window(x, z, w, d, side, u * along, h - 1.5);
      }
    }
  }

  _face(x, z, w, d, side, along, out) {
    // point on a wall face: along = offset along the wall, out = distance outwards
    if (side === 'N') return { x: x + along, z: z - d / 2 - out, ry: 0 };
    if (side === 'S') return { x: x + along, z: z + d / 2 + out, ry: 0 };
    if (side === 'E') return { x: x + w / 2 + out, z: z + along, ry: Math.PI / 2 };
    return { x: x - w / 2 - out, z: z + along, ry: Math.PI / 2 };
  }

  window(x, z, w, d, side, along, y) {
    const p = this._face(x, z, w, d, side, along, 0.01);
    // about a third of the windows have a lamp lit behind them (seen at night)
    this.B.add(this.rnd() < 0.35 ? 'glow' : 'dark', xf(box(0.7, 1.0, 0.04), { x: p.x, y, z: p.z, ry: p.ry }));
    this.B.add('woodDark', xf(box(0.9, 0.12, 0.12), { x: p.x, y: y - 0.56, z: p.z, ry: p.ry }));
  }

  /** A door shape on a house wall (dark opening + wooden frame), with its sill at height y0.
   *  Returns where the door is and where to stand to use it. */
  doorway(x, z, w, d, side, along = 0, y0 = 0) {
    const p = this._face(x, z, w, d, side, along, 0.02);
    this.B.add('woodDark', xf(box(1.25, 2.25, 0.06), { x: p.x, y: y0 + 1.12, z: p.z, ry: p.ry }));
    this.B.add('dark', xf(box(0.95, 2.05, 0.07), { x: p.x, y: y0 + 1.02, z: p.z, ry: p.ry }));
    this.B.add('buff', xf(box(1.5, 0.2, 0.22), { x: p.x, y: y0 + 2.3, z: p.z, ry: p.ry }));
    const a = this._face(x, z, w, d, side, along, 0.07); // a cusped arch in the head of the opening
    this.B.add('buff', xf(archPanel(0.97, 1.62, 0.34, 2.12, { cusps: 5, cusp: 0.09, depth: 0.04 }), { x: a.x, y: y0, z: a.z, ry: a.ry }));
    const s = this._face(x, z, w, d, side, along, 0.9);
    // player yaw that looks away from the wall (yaw 0 looks towards −z)
    const out = { N: 0, S: Math.PI, E: -Math.PI / 2, W: Math.PI / 2 }[side];
    return { door: new THREE.Vector3(p.x, y0 + 1.0, p.z), stand: new THREE.Vector3(s.x, y0, s.z), faceOut: out, faceIn: out + Math.PI };
  }

  /** A lean-to shed against a wall, as a step towards a roof. */
  shed(x, z, w, d, h) {
    this.block(x, 0, z, w, h, d, 'woodDark', { surface: 'wood' });
  }

  crate(x, z, s = 1.0, h = s) {
    this.block(x, 0, z, s, h, s, 'wood', { surface: 'wood', yaw: (this.rnd() - 0.5) * 0.3 });
  }

  /** A plank bridge between two roofs (y = top of the lower roof). */
  plank(x0, z0, x1, z1, y, width = 0.5) {
    const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    this.B.add('wood', xf(box(width, 0.08, len), { x: cx, y: y + 0.04, z: cz, ry: yaw }));
    this.col.addBox(cx, cz, width / 2, len / 2, y - 0.3, y + 0.08, yaw, { surface: 'wood' });
  }

  /** A market stall: counter, four posts and a sloping cloth awning. */
  stall(x, z, yaw = 0, cloth = 'cloth') {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (lx, lz) => ({ x: x + lx * c + lz * s, z: z - lx * s + lz * c });
    const p = at(0, 0.6);
    this.block(p.x, 0, p.z, 2.6, 0.95, 0.8, 'wood', { surface: 'wood', yaw });
    for (const [lx, lz, ph] of [[-1.3, 1.1, 2.5], [1.3, 1.1, 2.5], [-1.3, -0.9, 2.1], [1.3, -0.9, 2.1]]) {
      const q = at(lx, lz);
      this.B.add('woodDark', xf(box(0.09, ph, 0.09), { x: q.x, y: ph / 2, z: q.z }));
      this.col.addBox(q.x, q.z, 0.06, 0.06, 0, ph, 0, { climb: false, sight: false });
    }
    const a = at(0, 0.1);
    const g = box(2.9, 0.03, 2.4);
    g.rotateX(-0.17); g.rotateY(yaw); g.translate(a.x, 2.3, a.z);
    this.B.add(cloth, g);
    this.farBox(a.x, 0, a.z, 2.6, 2.4, 2.0, 0x8a4a38, yaw);
  }

  /** Put the detail meshes in chunk.detail and the merged masses in chunk.standIn. */
  flushInto(chunk) {
    // noCast: material keys that cast no shadow; col: for the edge wear on holds and the buildings' tones (bake.js)
    // mats.cell (the city, city.js): the meshes in squares of that size, not one a material for the whole chunk
    const meshes = this.B.flush(chunk.detail, this.mats, { noCast: this.noCast, bake: true, col: this.col, label: chunk.id ?? chunk.name ?? '', cell: CELLS_OFF ? 0 : this.mats.cell });
    if (!BAKE_OFF) bakeMeshes(Object.values(meshes), this.col, { label: chunk.id ?? chunk.name ?? '' }); // in a worker; lands later
    // the same painted-on detail as the cityscape; full colour (these stand in for textured stone seen from
    // 55 m and more, where the old flat boxes read as grey-box). One mesh, colours per vertex.
    const standIns = this.fogless ? [...this.far].map(([color, list]) => new THREE.Mesh(farColours(mergeFar(list)), farMat(color, true)))
      : this.far.size ? [new THREE.Mesh(mergeFarColours(this.far), farHouseMat(0xffffff, { scale: 0.85, fog: 1, fogMax: 1, vc: true }))] : [];
    for (const m of standIns) {
      m.castShadow = false; m.receiveShadow = false;
      m.matrixAutoUpdate = false; m.updateMatrix();
      chunk.standIn.add(m);
    }
    this.far.clear();
    chunk.hasDetail = Object.keys(meshes).length > 0;
    return meshes;
  }
}
