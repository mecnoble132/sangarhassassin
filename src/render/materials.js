// The material registry (AAA-ROADMAP.md Phase 3, task 1; finding A8).
//
// Every material that more than one thing can use is made once and shared: shared(key, make) returns the one
// material made under that key. matFromSet (below) keys by texture set and options, so two calls with the
// same set and options get the same material; the patches that turn a material into another (weather, wrapLight,
// skinShading) go through variant(), which gives a shared material's patched form its own shared material instead
// of changing the one everybody else draws with.
//
// Rule for callers: a material from the registry is never changed after it is made. Code that needs to change
// one (a shader patch of its own, a texture swapped in, a colour that animates) takes uniqueMatFromSet (a new
// material each call) or ownCopy(material). auditShared() reports any shared material that has changed since it
// was made; the game runs it each time a place is entered (game.js) and the warning names the key.
//
// Per-person colour lives in vertex colours, not in materials: the costume families (rigidskin.js) and the heads
// (body/guard-body.js) carry it there, so the people in a crowd draw with a handful of materials between them.
//
// ?mats=old: a new material per call, as before the registry (for comparing).
import * as THREE from 'three';
import { skinShading as skinShadingInPlace } from '../sdfmesh.js';
import { nailMaterial } from '../handmesh.js';

export const OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mats') === 'old';

const REG = new Map();      // key → material
const PRINT = new WeakMap(); // material → its fingerprint when it was made

/** A stable text for a value: numbers to 6 significant digits, colours and vectors by component, textures by id. */
// byName: textures by name where they have one (sandstone.map ...: the same on every load; ids are new each load)
export function keyOf(v, byName = false) {
  const k = (x) => keyOf(x, byName);
  if (v === null || v === undefined) return '-';
  switch (typeof v) {
    case 'number': return Number.isInteger(v) ? String(v) : String(+v.toPrecision(6));
    case 'boolean': return v ? 'T' : 'F';
    case 'string': return JSON.stringify(v);
    case 'function': throw new Error('materials.js: a function can\'t be part of a material key');
    default: break;
  }
  if (v.isColor) return `c(${k(v.r)},${k(v.g)},${k(v.b)})`;
  if (v.isVector2) return `v(${k(v.x)},${k(v.y)})`;
  if (v.isVector3) return `v(${k(v.x)},${k(v.y)},${k(v.z)})`;
  if (v.isTexture) return 't:' + (byName && v.name ? v.name : v.uuid);
  if (Array.isArray(v)) return '[' + v.map(k).join(',') + ']';
  return '{' + Object.keys(v).sort().map((key) => key + ':' + k(v[key])).join(',') + '}';
}

/** The material made under `key` (make() is called the first time only). With ?mats=old, a new one each time. */
export function shared(key, make) {
  if (OLD) return make();
  let m = REG.get(key);
  if (!m) {
    m = make();
    m.userData.shared = key;
    REG.set(key, m);
    PRINT.set(m, fingerprint(m));
  }
  return m;
}

export function isShared(m) { return !!m?.userData?.shared; }

/**
 * base changed by fn. A shared base gets a shared variant (made once per tag: fn runs on a copy); a material of
 * the caller's own is changed in place and returned, as the patches did before the registry.
 */
export function variant(base, tag, fn) {
  const k = base.userData.shared;
  if (!k) { fn(base); return base; }
  return shared(k + ' » ' + tag, () => {
    const m = ownCopy(base);
    if (base.userData.seedKey) m.userData.seedKey = base.userData.seedKey + ' » ' + tag;
    fn(m);
    return m;
  });
}

/**
 * A copy that is the caller's own to change: everything three's clone() copies, plus what it leaves out (the
 * shader patch, its cache key, the defines of a standard material, a per-material onBeforeRender), so the copy
 * draws exactly like the original and with the same compiled program.
 */
export function ownCopy(src) {
  const ud = src.userData;
  src.userData = {};          // clone() copies userData through JSON, which textures in it don't survive
  const m = src.clone();
  src.userData = ud;
  m.userData = { ...ud };
  if (ud.sg) m.userData.sg = cloneSg(ud.sg); // its own Sangarh values (a variant changes them)
  delete m.userData.shared;
  delete m.userData.palette; // an own copy may change: it is no longer a palette entry
  delete m.userData.bolt;    // nor a cloth of the shared bolts (render/bolts.js)
  if (src.defines) m.defines = { ...src.defines };
  m.onBeforeCompile = src.onBeforeCompile;
  m.customProgramCacheKey = src.customProgramCacheKey;
  if (Object.prototype.hasOwnProperty.call(src, 'onBeforeRender')) m.onBeforeRender = src.onBeforeRender;
  return m;
}

/** A number in [0, 1) from a text (FNV-1a): a fixed seed for a shared material's weathering. */
export function hash01(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

// what must not change once a material is shared (the bake flag, sgFlags.x, is set on shared materials on
// purpose: bake.js useBake)
function fingerprint(m) {
  const defines = m.defines ? Object.keys(m.defines).sort().map((k) => k + '=' + m.defines[k]).join(';') : '';
  const sg = m.userData.sg, v = (u) => (u ? [u.x, u.y, u.z, u.w].join(' ') : '0 0 0 0');
  const sgPrint = sg ? [v(sg.sgLight.value), v(sg.sgSkin.value), sg.sgFlags.value.y, sg.sgFlags.value.z, sg.sgFlags.value.w].join(';') : '';
  return [
    m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.opacity,
    m.transparent, m.alphaTest, m.side, m.vertexColors, m.flatShading, m.depthWrite, m.depthTest, m.blending,
    m.map, m.normalMap, m.normalScale?.x, m.normalScale?.y, m.roughnessMap, m.metalnessMap, m.emissiveMap,
    m.map?.repeat.x, m.map?.repeat.y, m.onBeforeCompile, defines, !!m.userData.movesVertices,
    sgPrint && sgPrint !== '0 0 0 1;0 0 0 0;0;0;0' ? sgPrint : '',
  ];
}

/** Keys of shared materials changed since they were made (logged once each). */
const reported = new Set();
export function auditShared() {
  const changed = [];
  for (const [k, m] of REG) {
    const a = PRINT.get(m), b = fingerprint(m);
    if (a.some((v, i) => v !== b[i])) changed.push(k);
  }
  const fresh = changed.filter((k) => !reported.has(k));
  if (fresh.length) {
    fresh.forEach((k) => reported.add(k));
    console.warn(`materials.js: ${fresh.length} shared material(s) changed after they were made (use uniqueMatFromSet or ownCopy):\n  ` + fresh.join('\n  '));
  }
  return changed;
}

/** For the tests and the FPS panel. */
export function registryStats() { return { shared: REG.size, old: OLD }; }

// ---------------------------------------------------------------- Sangarh values (render/sangarh.glsl.js)
// Every standard material draws with the one Sangarh program; what it uses of it (wrap, light through thin
// cloth, wind, the painted hide, skin, weathering, the vertex bake) is in its own uniforms, made here.

/** The material's Sangarh uniforms (made the first time). Change them only before the material is shared. */
export function sgOf(m) {
  return m.userData.sg ??= {
    // (all four given: a new Vector4's w is 1)
    sgLight: { value: new THREE.Vector4(0, 0, 0, 1) }, // wrap's offset, light through, wind, wrap's scale
    sgSkin: { value: new THREE.Vector4(0, 0, 0, 0) },  // skin wrap, scatter colour
    sgFlags: { value: new THREE.Vector4(0, 0, 0, 0) }, // vertex bake, weathering, bolts of cloth, the palette
  };
}
function cloneSg(sg) {
  const c = {};
  for (const [k, u] of Object.entries(sg)) c[k] = { value: new THREE.Vector4(u.value.x, u.value.y, u.value.z, u.value.w) };
  return c;
}

// the weathering's uniforms for a material without weathering (never read: sgFlags.y is 0)
const WEATHER_NONE = weatherUniforms(null, { seed: 0 });

/** The printed cloths, one layer each (render/bolts.js fills it): one uniform that every material shares. */
export const PRINT_LAYERS = { value: new THREE.DataArrayTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, 1) };
PRINT_LAYERS.value.needsUpdate = true;

/**
 * Which of Sangarh's rarer parts a program can draw, from what three compiles a program of its own for anyway
 * (skinning, vertex colours, two sides), so they add no programs. The compiler runs both sides of a small `if`,
 * so a part left in every program costs every pixel on screen: all of them in one was 10% more GPU time.
 */
const PARTS = [
  ['SG_WEATHER', (p) => !p.skinning && !p.vertexColors && !p.doubleSided, 'weathering', (m) => m.userData.sg.sgFlags.value.y > 0],
  ['SG_BAKE', (p) => !p.skinning, 'the vertex bake', () => false], // a skinned mesh of a baked material has no bake
  ['SG_PALETTE', (p) => p.vertexColors, 'palette colours', (m) => m.userData.sg.sgFlags.value.w > 0],
  ['SG_THIN', (p) => !p.skinning && !p.vertexColors && p.doubleSided, 'light through thin cloth', (m) => m.userData.sg.sgLight.value.y > 0 || m.userData.sg.sgFlags.value.z > 0],
  ['SG_SKIN', (p) => p.skinning && !p.doubleSided, 'skin', (m) => m.userData.sg.sgSkin.value.x > 0],
];

/**
 * MeshStandardMaterial's onBeforeCompile (installed by render/sangarh.glsl.js): hands the material's own
 * uniforms to the shared program and sets the parts that program has. Called with the material as this. A
 * material with a hook of its own calls this one first (plants.js windMaterial).
 */
export function sangarhCompile(shader) {
  Object.assign(shader.uniforms, sgOf(this), this.userData.weather ?? WEATHER_NONE, { uPrints: PRINT_LAYERS });
  const defines = { ...shader.defines }; // never the material's own object
  for (const [name, has, what, wants] of PARTS) {
    if (has(shader)) defines[name] = '';
    else if (wants(this)) console.error(`materials.js: ${this.userData.shared ?? this.name} asks for ${what}, which its program leaves out (PARTS)`);
  }
  shader.defines = defines;
}

// ---------------------------------------------------------------- materials from texture sets
// (moved from textures.js, so material changes don't change the texture bake's source hash)
/**
 * The MeshStandardMaterial for a texture set (optional `span`: metres per texture repeat). Shared: every call
 * with the same set and options returns the same material (shared, above), so don't change it afterwards;
 * take uniqueMatFromSet for a material to change.
 */
export function matFromSet(set, opts = {}) {
  const tex = (byName) => [set.map, set.normalMap, set.roughnessMap].map((t) => (t ? (byName && t.name) || t.uuid : '-')).join(',') + ' ' + keyOf(opts, byName);
  return shared('set ' + tex(false), () => {
    const m = uniqueMatFromSet(set, opts, !OLD);
    // the same key by texture names (sandstone.map ...), which don't change between loads: seeds weathering
    m.userData.seedKey = 'set ' + tex(true);
    return m;
  });
}

// a texture at a span, one copy per texture and span (only for shared materials: ?mats=old copies per material)
const spans = new WeakMap();
function atSpan(t, span, reuse) {
  if (!t || !span) return t;
  let bySpan = reuse ? spans.get(t) : null;
  if (reuse && !bySpan) spans.set(t, bySpan = new Map());
  if (bySpan?.has(span)) return bySpan.get(span);
  const c = t.clone();
  c.repeat.set(1 / span, 1 / span);
  c.needsUpdate = true;
  bySpan?.set(span, c);
  return c;
}

/** A new material from a texture set, the caller's own to change (a shader patch, a texture swapped in). The
 * set's roughness map holds metalness in blue, which the shared program reads for every material with a
 * roughness map (render/sangarh.glsl.js), so metal needs neither a metalness map nor a program of its own. */
export function uniqueMatFromSet(set, opts = {}, reuseSpans = false) {
  const { span, normalScale = 1, color, metalness = 0, roughness = 1, ...rest } = opts;
  const clone = (t) => atSpan(t, span, reuseSpans);
  const m = new THREE.MeshStandardMaterial({
    map: clone(set.map),
    normalMap: clone(set.normalMap),
    roughnessMap: clone(set.roughnessMap),
    normalScale: new THREE.Vector2(normalScale, normalScale),
    metalness,
    roughness,
    ...rest,
  });
  if (color) m.color.set(color);
  return m;
}

// three compiles a program for each combination of maps. A small thing with only some of them (an animal's hide,
// a head's painted skin, eyes) takes these 1 × 1 stand-ins for the others and draws with the program of the fully
// textured materials. Not for anything that covers much of the screen: each is a texture read.
const pixel = (r, g, b, name) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.name = name; t.needsUpdate = true;
  return t;
};
const WHITE = pixel(255, 255, 255, 'white'), LEVEL = pixel(128, 128, 255, 'level');
/** Material parameters with every map a texture set has: those missing as stand-ins that change nothing. */
export function allMaps(params) {
  const p = { ...params };
  p.map ??= WHITE;
  p.roughnessMap ??= WHITE;
  if (!p.normalMap) { p.normalMap = LEVEL; p.normalScale = new THREE.Vector2(0, 0); } // exactly level
  return p;
}

/** A standard material without textures (lamp glow, embers, gems): it draws with the textured ones' program. */
export function untextured(params) { return new THREE.MeshStandardMaterial(allMaps(params)); }

// ---------------------------------------------------------------- weathering shader patch
// Breaks up tiling with large-scale world-space variation, rising damp at wall bases,
// streaks under ledges, dust on upward faces, and (for the ground) a wet ring around the fountain.
// A shared material gets a shared weathered variant (variant, above) with a seed fixed by its key, so the
// same stone weathers the same way wherever it is used; a material of the caller's own is patched in place with
// a random seed, as before.
export function weather(mat, grime, o = {}) {
  const tag = 'weather ' + keyOf({ grime, ...o });
  // a shared material weathers the same way on every load: the seed comes from its key by texture names
  const seed = o.seed ?? (isShared(mat) ? hash01((mat.userData.seedKey ?? mat.userData.shared) + 'weather ' + keyOf({ grime, ...o }, true)) : Math.random());
  return variant(mat, tag, (m) => weatherInPlace(m, grime, { ...o, seed }));
}

function weatherUniforms(grime, o) {
  const p = Object.assign({
    variation: 0.16, tint: [1.08, 0.9, 0.82], tintAmt: 0.35, damp: 0.0, dampH: 1.2, baseY: 0,
    streak: 0.0, topY: 8, dust: 0.0, dustColor: [0.62, 0.52, 0.42], roughVar: 0.12, ground: false,
  }, o);
  return {
    uGrime: { value: grime },
    uVar: { value: p.variation }, uTint2: { value: new THREE.Vector3(...p.tint) }, uTintAmt: { value: p.tintAmt },
    uDamp: { value: p.damp }, uDampH: { value: p.dampH }, uBaseY: { value: p.baseY },
    uStreak: { value: p.streak }, uTopY: { value: p.topY },
    uDust: { value: p.dust }, uDustColor: { value: new THREE.Color().setRGB(...p.dustColor, THREE.SRGBColorSpace) },
    uRoughVar: { value: p.roughVar }, uSeed: { value: new THREE.Vector2(p.seed * 7.1, p.seed * 3.3) },
    uFountain: { value: new THREE.Vector3(0, 0, 3.1) },
  };
}

// the weathering itself is Sangarh code (render/sangarh.glsl.js), switched on by sgFlags.y; the ground's
// wet ring round the fountain and dusty edge by a define
function weatherInPlace(mat, grime, o) {
  mat.userData.weather = weatherUniforms(grime, o);
  const f = sgOf(mat).sgFlags.value;
  f.y = 1;
  if (o.ground) mat.defines = { ...mat.defines, SANGARH_GROUND: '' }; // the courtyard's floor: its own program
  return mat;
}

// ---------------------------------------------------------------- shared forms of other patches
// (sdfmesh.js and handmesh.js stay as they are: they also run in the sculpt worker and in the sculpt bake,
// whose source hash covers them)

/**
 * Skin shading (the same light as sdfmesh.js skinShading, which the sculpt worker keeps) as Sangarh values:
 * a shared material gets a shared skin variant. Use the result.
 */
export function skinShading(mat, wrap = 0.45, tint = [1.0, 0.38, 0.26], amount = 0.7) {
  return variant(mat, 'skin ' + keyOf([wrap, tint, amount]), (m) => {
    if (!m.isMeshStandardMaterial) { skinShadingInPlace(m, wrap, tint, amount); return; }
    sgOf(m).sgSkin.value.set(wrap, tint[0] * amount, tint[1] * amount, tint[2] * amount);
  });
}

/** The fingernails' material (handmesh.js), one for everybody. */
export function sharedNail() { return shared('nail', nailMaterial); }

// ---------------------------------------------------------------- per-person colour in vertex colours
/**
 * geo in one colour, for a shared material with vertexColors: a geometry of its own that uses geo's buffers
 * (the same attribute objects, so nothing is copied or uploaded twice) and adds a colour attribute.
 */
export function withColour(geo, color) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) if (k !== 'color') g.setAttribute(k, a);
  if (geo.index) g.setIndex(geo.index);
  for (const gr of geo.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.morphAttributes = geo.morphAttributes;
  g.morphTargetsRelative = geo.morphTargetsRelative;
  g.setDrawRange(geo.drawRange.start, geo.drawRange.count);
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

// ---------------------------------------------------------------- the palette: plain colours in the vertices
// Small props in one plain colour (fruit, spices, dye, tack, iron fittings) don't need a material each. flat()
// gives the shared material such a colour has always had, so code that draws with it directly still works, and
// records the colour's palette entry on it. Where the prop's geometry is merged (the chunk Builder, world.js) or
// its own (toPalette), the colour, roughness and metalness move into the vertices (color, aPal) and it draws with
// the palette material: one for every plain colour, per side (AAA-ROADMAP.md 3.5, small props).
// Emissive, transparent or textured materials are not plain colours: they stay as they are.

/** The shared material for a plain colour (and its palette entry). Don't change it afterwards. */
export function flat(color, roughness = 1, { metalness = 0, side = THREE.FrontSide, flatShading = false } = {}) {
  const c = new THREE.Color(color);
  return shared('flat ' + keyOf({ c, roughness, metalness, side, flatShading }), () => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness, metalness, side, flatShading });
    m.userData.palette = { color: c.clone(), roughness, metalness, base: paletteMaterial({ side }), faceted: flatShading };
    return m;
  });
}

// ?palette=off: plain colours stay shared materials of their own (the registry without the palette), for comparing
export const PALETTE_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('palette') === 'off';

/** Is m a plain colour that can go into the palette? (Never with ?mats=old or ?palette=off.) */
export function isFlat(m) { return !OLD && !PALETTE_OFF && !!m?.userData?.palette; }

/** The palette material: white, vertex colours, roughness and metalness from the aPal attribute. */
export function paletteMaterial({ side = THREE.FrontSide } = {}) {
  return shared('palette ' + keyOf({ side }), () => {
    // roughness and metalness 1, scaled per vertex: three's own factors times aPal (x roughness, y metalness)
    // two-sided (few and small): with the stand-in textures, so it draws with the two-sided cloth's program
    const p = { vertexColors: true, roughness: 1, metalness: 1, side };
    const m = new THREE.MeshStandardMaterial(side === THREE.DoubleSide ? allMaps(p) : p);
    sgOf(m).sgFlags.value.w = 1; // the shared program reads aPal (render/sangarh.glsl.js)
    m.userData.isPalette = true;
    return m;
  });
}

/**
 * Write flat material m's palette entry into geometry g (color, aPal). Returns the palette material. A faceted
 * colour (flatShading) gets a normal per face in its geometry, which must not be indexed then, instead of flat
 * shading, so it merges and draws with the smooth ones.
 */
export function stampPalette(g, m) {
  if (m.userData.palette.faceted) {
    if (g.index) throw new Error('materials.js: a faceted palette colour needs a geometry without an index');
    g.deleteAttribute('normal'); // never written into: its buffer may be shared
    g.computeVertexNormals();
  }
  const p = m.userData.palette, n = g.attributes.position.count;
  const col = new Float32Array(n * 3), pal = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    col[i * 3] = p.color.r; col[i * 3 + 1] = p.color.g; col[i * 3 + 2] = p.color.b;
    pal[i * 2] = p.roughness; pal[i * 2 + 1] = p.metalness;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aPal', new THREE.BufferAttribute(pal, 2));
  return p.base;
}

/**
 * Every mesh under root drawn with a flat() material moves to the palette: a geometry of its own that reuses the
 * old one's buffers (the old one may be shared: glb copies, reused shapes) plus the palette attributes.
 */
export function toPalette(root) {
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || !isFlat(o.material)) return;
    const { color, faceted } = o.material.userData.palette;
    const g = withColour(faceted && o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, color);
    o.material = stampPalette(g, o.material);
    o.geometry = g;
  });
  return root;
}

/** The attributes a merge must keep for material m: vertex colours and palette entries where m reads them. */
export function keptAttributes(m) {
  const k = ['position', 'normal', 'uv'];
  if (m?.vertexColors) k.push('color');
  if (m?.userData?.isPalette) k.push('aPal');
  return k;
}
