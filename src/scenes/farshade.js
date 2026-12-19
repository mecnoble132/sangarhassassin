// Far-off buildings, made to read as houses without adding a triangle: the stand-in boxes of the
// cityscape and of the chunks' far versions get their detail painted on in the shader.
//   - walls darken towards the street (the lanes between houses are in shade) and have a plinth;
//   - a dark cornice line just under the roof and a lighter, lime-washed roof top;
//   - rows of windows (and the odd door) on every wall, on a grid of floors and bays seeded per
//     house; at night some of them glow with lamplight (FAR.uNight);
//   - their own, thinner fog, capped short of full: the city stays a dim silhouette out to the
//     walls instead of melting into the haze (the old look: empty ground with lamps floating on it).
// Each vertex carries aInfo = (roof height, seed); seed < 0 means "no windows" (walls, domes, rock).
// The window grid fades to its average tone where a bay is smaller than a couple of pixels, so far
// houses don't shimmer.
//
// The material is Sangarh Lit's far variant (SANGARH_FAR, render/sangarh.glsl.js): a standard material with no
// maps and one roughness, lit by the same sun, sky, environment, shadow tint and grade as the near city, so a
// chunk that swaps to its stand-in changes in detail but not in colour or light. The countryside and the far
// skyline use it too, without the painting (paint: false). ?sangarh=old: the Lambert material of before.
import * as THREE from 'three';
import { SANGARH_OLD } from '../render/sangarh.glsl.js';

/** Shared uniforms: uNight (0 day … 1 night) lights the windows. */
export const FAR = { uNight: { value: 0 } };

const MATS = new Map();

/**
 * The far material, with the far-building shading.
 * scale: colour multiplier; fog: fraction of the scene's fog density; fogMax: the most fog it ever takes (0: none);
 * vc: colours per vertex (mergeFarColours, farColours), so many colours are one draw call;
 * paint: walls, roof, cornice and windows painted on (false: a plain colour, for the countryside and skyline);
 * own: a material of the caller's own, not shared (its colour changes later: chunks.js setFarHaze).
 */
export function farHouseMat(color, { scale = 0.6, fog = 0.5, fogMax = 0.82, vc = false, paint = true, roughness = FAR_ROUGHNESS, own = false } = {}) {
  const key = `${color}:${scale}:${fog}:${fogMax}:${vc}:${paint}:${roughness}`;
  if (!own && MATS.has(key)) return MATS.get(key);
  const c = new THREE.Color(color).multiplyScalar(scale * FAR_GAIN);
  const m = SANGARH_OLD ? new THREE.MeshLambertMaterial({ color: c, vertexColors: vc })
    : new THREE.MeshStandardMaterial({ color: c, vertexColors: vc, roughness, metalness: 0 });
  // the defines are set here, never in onBeforeCompile (that would change the material's own and compile it again)
  if (!SANGARH_OLD) m.defines = { SANGARH_FAR: '', CUSTOM_FOG: '' };
  const uFog = { value: fog }, uFogMax = { value: fogMax }, uPaint = { value: paint ? 1 : 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = FAR.uNight; sh.uniforms.uFogScale = uFog; sh.uniforms.uFogMax = uFogMax; sh.uniforms.uPaint = uPaint;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aInfo;\nvarying vec2 vInfo;\nvarying vec3 vWPos;\nvarying vec3 vWNor;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvInfo = aInfo;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNor = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform float uFogScale; uniform float uFogMax; uniform float uPaint;
varying vec2 vInfo; varying vec3 vWPos; varying vec3 vWNor;
float farHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (uPaint > 0.5) {
  vec3 n = normalize(vWNor);
  float top = vInfo.x, seed = vInfo.y, y = vWPos.y;
  if (n.y > 0.6) {
    diffuseColor.rgb *= FAR_ROOF;                                 // lime-washed roof
  } else if (abs(n.y) < 0.35) {
    diffuseColor.rgb *= mix(FAR_LANE, 1.0, smoothstep(0.0, 4.0, y)); // shade down in the lanes
    diffuseColor.rgb *= 1.0 - 0.18 * (1.0 - step(0.45, y));       // plinth
    float c = smoothstep(top - 0.6, top - 0.5, y) * (1.0 - smoothstep(top - 0.32, top - 0.22, y));
    diffuseColor.rgb *= 1.0 - 0.4 * c;                           // cornice shadow line
    if (seed >= 0.0) {
      vec2 t = normalize(vec2(-n.z, n.x));
      float u = dot(vWPos.xz, t);
      vec2 cell = vec2(u / 2.7 + seed * 13.0, (y - 0.3) / 3.1);
      vec2 id = floor(cell), f = fract(cell);
      float h = farHash(id + seed * 71.0);
      float upper = step(0.5, id.y) * step(y, top - 0.9);
      float win = step(0.36, f.x) * step(f.x, 0.64) * step(0.32, f.y) * step(f.y, 0.7) * step(0.3, h) * upper;
      float door = (1.0 - step(0.5, id.y)) * step(0.4, f.x) * step(f.x, 0.6) * step(f.y, 0.62) * step(0.82, h);
      float lit = step(0.8, fract(h * 7.31)) * win;
      // where a bay is under ~3 px the pattern gives way to its average tone (no shimmer)
      float aa = clamp(1.5 - 6.0 * max(fwidth(cell.x), fwidth(cell.y)), 0.0, 1.0);
      float dark = mix(0.075 * upper, max(win, door), aa);
      float glow = mix(0.018 * upper, lit, aa);
      diffuseColor.rgb *= 1.0 - 0.78 * dark;
      totalEmissiveRadiance += vec3(1.0, 0.5, 0.18) * glow * uNight * 1.6;
    }
  }
}`)
      // its own fog, mixed in linear light before tone mapping like every other material (shading.js)
      .replace('#include <tonemapping_fragment>', `#ifdef USE_FOG
  float fd = fogDensity * uFogScale;
  float fogFactor = min(1.0 - exp(-fd * fd * vFogDepth * vFogDepth), uFogMax) * fogThinning();
  gl_FragColor.rgb = mix(gl_FragColor.rgb, linearFogColor(), fogFactor);
#endif
#include <tonemapping_fragment>`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
#define FAR_ROOF ${FAR_PAINT.roof.toFixed(3)}
#define FAR_LANE ${FAR_PAINT.lane.toFixed(3)}`);
    if (SANGARH_OLD) sh.defines = Object.assign(sh.defines || {}, { CUSTOM_FOG: '' });
  };
  m.customProgramCacheKey = () => (SANGARH_OLD ? 'far-house' : 'sangarh-far');
  if (!own) MATS.set(key, m);
  return m;
}

/** The plain far material for the countryside: colours per vertex (farColours), the scene's own fog, no painting. */
export function farPlainMat() { return farHouseMat(0xffffff, { scale: 1, fog: 1, fogMax: 1, vc: true, paint: false }); }

/** How much the painted lane shade darkens a wall at its foot, and how much brighter the roofs are. */
const FAR_PAINT = { roof: 1.14, lane: 0.55 };
/** The far material's one roughness (the near stone's is about this, from its maps). */
const FAR_ROUGHNESS = 0.9;
/**
 * Brings a stand-in to its detailed chunk's brightness. Measured by rendering each of the city's 9 detailed chunks
 * from 50 m as detail and as stand-in (same view, day and night): at gain 1 the stand-ins came out 0.90–1.01 of
 * the detail's brightness by day and 0.73–0.98 at night; 1.2 (tone mapping and fog damp it) gives day 0.95–1.08
 * and night 0.85–1.09. The night outliers are chunks with lanterns, which only the detailed version has.
 */
export const FAR_GAIN = SANGARH_OLD ? 1 : 1.2;

/** Give a geometry a colour attribute of one colour (for a far material with vc: one program for every far mesh). */
export function farColours(g, color = 0xffffff, scale = 1) {
  const c = new THREE.Color(color).multiplyScalar(scale), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Tag a (non-indexed) geometry's vertices with its roof height and seed (seed < 0: no windows). */
export function tagFar(g, top, seed) {
  const n = g.attributes.position.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 2] = top; a[i * 2 + 1] = seed; }
  g.setAttribute('aInfo', new THREE.BufferAttribute(a, 2));
  return g;
}

/** mergeFar over several colours (Map colour -> geometries), the colour kept per vertex: one mesh, one draw call. */
export function mergeFarColours(byColour) {
  const parts = [];
  for (const [color, list] of byColour) {
    const g = mergeFar(list), n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  }
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, k] of [['position', 3], ['normal', 3], ['aInfo', 2], ['color', 3]]) {
    const a = new Float32Array(n * k); let o = 0;
    for (const g of parts) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(a, k));
  }
  for (const g of parts) g.dispose();
  out.computeBoundingSphere();
  return out;
}

/** Concatenate non-indexed geometries: position, normal and aInfo (untagged parts get no windows). */
export function mergeFar(list) {
  let n = 0;
  const parts = list.map((g) => { const x = g.index ? g.toNonIndexed() : g; n += x.attributes.position.count; return x; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), info = new Float32Array(n * 2);
  let o = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.aInfo) info.set(g.attributes.aInfo.array, o * 2);
    else for (let i = 0; i < c; i++) { info[(o + i) * 2] = 999; info[(o + i) * 2 + 1] = -1; }
    o += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
  out.computeBoundingSphere();
  return out;
}
