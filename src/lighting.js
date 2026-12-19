// Sky, sun, ambient, fog and torch lights, and drawing a frame: the world straight to the canvas, then the
// first-person hands over it. No full-screen pass (AAA-ROADMAP.md A1): tone mapping and colour conversion
// happen in each material; the vignette, the fade to black and the red flash when hurt are CSS layers
// over the canvas (index.html, ui.screenFx).
import * as THREE from 'three';
import { noise1 } from './utils.js';
import { SUN_DIR } from './world.js';
import { getRecipe, recipeId } from './data/lighting.js';
import { FOG, SANGARH, gradeUniforms } from './shading.js';
import { BlobShadows } from './blobs.js';
import { setPeopleShadows, setPeopleLod } from './rigidskin.js';
import { pixelRatioFor } from './quality.js';

export const HANDS_LAYER = 1;
// objects that may hide the first-person arms (the guard during a takedown)
export const OCCLUDER_LAYER = 2;
const _cam = new THREE.Vector3();
const _fRight = new THREE.Vector3(), _fUp = new THREE.Vector3(), _fC = new THREE.Vector3(); // follow()
const DEPTH_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Sky colours come from the lighting recipe (data/lighting.js). uSun is the sun or the moon.
const SKY_FS = /* glsl */`
uniform vec3 uSun; uniform float uTime;
uniform vec3 uZenith, uMid, uHorizon, uHorizonAway, uGround, uGlow, uDisc, uCloudLit, uCloudDark;
uniform float uStars, uMoon, uDiscSize;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += vnoise(p) * a; p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float sunDot = max(dot(d, uSun), 0.0);
  float az = dot(normalize(vec2(d.x, d.z) + 1e-5), normalize(uSun.xz + 1e-5)) * 0.5 + 0.5;
  vec3 hor = mix(uHorizonAway, uHorizon, pow(az, 1.6));
  vec3 col = mix(hor, uMid, smoothstep(-0.05, 0.25, h));
  col = mix(col, uZenith, smoothstep(0.15, 0.85, h));
  col = mix(col, uGround, smoothstep(0.0, -0.2, h));
  // glow round the sun / moon, and its disc
  col += uGlow * (pow(sunDot, 14.0) * 0.6 + pow(sunDot, 150.0) * 1.4);
  float disc = smoothstep(uDiscSize, uDiscSize + 0.0004, sunDot);
  if (uMoon > 0.5) {
    // the moon: a pale disc with darker seas
    vec3 t1 = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), t2 = cross(t1, uSun);
    vec2 mp = vec2(dot(d, t1), dot(d, t2)) * 60.0;
    float seas = smoothstep(0.45, 0.7, fbm(mp * 1.3 + 4.0));
    col = mix(col, uDisc * (1.0 - seas * 0.35), disc);
  } else col += uDisc * disc;
  // clouds
  if (h > 0.0) {
    vec2 cp = d.xz / (h + 0.12) * 1.3 + vec2(uTime * 0.004, uTime * 0.0015);
    float c = fbm(cp * vec2(1.0, 2.6));
    c = smoothstep(0.52, 0.85, c) * smoothstep(0.02, 0.2, h) * (1.0 - smoothstep(0.55, 0.95, h));
    vec3 cc = mix(uCloudDark, uCloudLit, pow(az, 2.0));
    col = mix(col, cc, c * 0.75);
    // stars (fewer and fainter low down and behind cloud), twinkling; and the Milky Way at night
    vec2 sp = d.xz / (h + 1.0) * 260.0;
    vec2 cell = floor(sp);
    float r = hash(cell);
    float st = step(1.0 - 0.006 * uStars, r) * smoothstep(0.02, 0.35, h) * (1.0 - c);
    float tw = 0.65 + 0.35 * sin(uTime * (2.0 + r * 5.0) + r * 40.0);
    float bright = pow(hash(cell + 7.0), 3.0);
    col += vec3(0.85, 0.9, 1.0) * st * (0.25 + bright * 1.6) * tw * smoothstep(0.35, 0.15, length(fract(sp) - 0.5)) * uStars;
    float band = exp(-pow(dot(d, normalize(vec3(0.55, 0.25, -0.8))) / 0.16, 2.0));
    col += vec3(0.05, 0.055, 0.08) * band * smoothstep(0.55, 0.75, fbm(d.xz / (h + 0.4) * 6.0)) * uStars * (1.0 - c);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // one output step of noise: hides banding in the slow gradients
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
}`;

// Linear sky colours of a recipe (data/lighting.js) as the sky shader's uniforms.
function skyUniforms(R) {
  const k = R.sky;
  return { uSun: { value: R.dir.clone() }, uTime: { value: 0 }, uZenith: { value: k.zenith.clone() }, uMid: { value: k.mid.clone() },
    uHorizon: { value: k.horizon.clone() }, uHorizonAway: { value: k.horizonAway.clone() }, uGround: { value: k.ground.clone() }, uGlow: { value: k.glow.clone() },
    uDisc: { value: k.disc.clone() }, uDiscSize: { value: k.discSize }, uCloudLit: { value: k.cloudLit.clone() }, uCloudDark: { value: k.cloudDark.clone() },
    uStars: { value: k.stars }, uMoon: { value: k.moon } };
}

export function createSky(scene, recipe = 'evening') {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { ...skyUniforms(getRecipe(recipe)), ...gradeUniforms() }, // graded like everything else
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.userData.noAO = true;
  scene.add(sky);
  return sky;
}

// Environment map: sky plus a warm, dim "courtyard" around the probe so reflections and ambient light pick
// up sandstone bounce instead of open sky. Made once per recipe and kept (scenes share them), so changing
// the time of day no longer re-renders it (AAA-ROADMAP.md A7).
const ENV_CACHE = new WeakMap(); // renderer -> Map(recipe id -> texture)
function environmentFor(renderer, id) {
  if (!ENV_CACHE.has(renderer)) ENV_CACHE.set(renderer, new Map());
  const cache = ENV_CACHE.get(renderer);
  if (cache.has(id)) return cache.get(id);
  const P = getRecipe(id);
  const envScene = new THREE.Scene();
  const u = skyUniforms(P); u.uStars.value = 0;
  const skyClone = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
    vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, uniforms: u,
  }));
  envScene.add(skyClone);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 8, 32, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(...P.envWall), side: THREE.BackSide }));
  wall.position.y = 2.3;
  envScene.add(wall);
  const litWall = new THREE.Mesh(new THREE.CylinderGeometry(14.9, 14.9, 6, 32, 1, true, Math.PI * 0.15, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(...P.envLit), side: THREE.BackSide }));
  litWall.position.y = 4.5;
  litWall.rotation.y = Math.atan2(P.dir.x, P.dir.z) + Math.PI * 0.55;
  envScene.add(litWall);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(...P.envFloor) }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.7;
  envScene.add(floor);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(envScene, 0, 0.1, 200);
  pm.dispose();
  envScene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  cache.set(id, rt.texture);
  return rt.texture;
}

export class Lighting {
  // opts (all optional; the defaults are the outdoor evening of the courtyard and city):
  //   sky: false for interiors (no sky dome, background colour instead)
  //   sun: false for interiors (no sun light or sun shadow)
  //   fog: { color: [r,g,b], density }   hemi: hemisphere intensity   env: environment intensity
  //     (outdoors the recipe sets the fog; these are for interiors)
  //   background: [r,g,b] when there is no sky
  //   time: a recipe id from data/lighting.js (or day / dusk / night); setTime() changes it later
  // this.recipe is the recipe's id; this.time its kind ('day' | 'dusk' | 'night'), which is what the game
  // plays by (the visibility gem, lamps, crickets).
  constructor(renderer, scene, camera, torches, quality, opts = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.torches = torches;
    this.opts = opts;
    this.suspended = false;
    this.recipe = recipeId(opts.time ?? 'evening') ?? 'evening';
    const R = getRecipe(this.recipe);
    this.time = R.kind;
    this.dir = R.dir.clone();
    this.exposure = opts.sky === false ? 1.05 : R.exposure;
    this.torchBoost = 1;
    this.night = 0;
    this.fogHeight = opts.sky === false ? [0, 0] : R.fogHeight; // interiors: even fog
    this.underwater = false;   // game.js: under water the fog is even and thick
    this.sky = opts.sky === false ? null : createSky(scene, this.recipe);
    scene.environment = environmentFor(renderer, this.recipe);
    scene.environmentIntensity = R.env;
    if (opts.env != null) scene.environmentIntensity = opts.env;
    if (!this.sky && opts.background) scene.background = new THREE.Color().setRGB(...opts.background);

    const fc = opts.fog?.color ?? [0.36, 0.27, 0.27];
    scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...fc), opts.fog?.density ?? 0.011);

    this.hemi = new THREE.HemisphereLight(new THREE.Color().setRGB(0.42, 0.45, 0.68), new THREE.Color().setRGB(0.5, 0.3, 0.2), opts.hemi ?? 0.75);
    scene.add(this.hemi);

    const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1.0, 0.6, 0.34), 3.6);
    sun.position.copy(SUN_DIR).multiplyScalar(70);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = opts.sun !== false;
    sun.visible = opts.sun !== false;
    const sc = sun.shadow.camera;
    sc.left = -27; sc.right = 27; sc.top = 27; sc.bottom = -27; sc.near = 20; sc.far = 140;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    scene.add(sun, sun.target);
    this.sun = sun;
    if (opts.time) this.setTime(opts.time);

    // torch lights: a fixed pool (its size set by quality) that follows the nearest lit torches, so
    // the torches around you are always really lit; the rest are flame-only. A fixed count keeps
    // shaders from recompiling.
    for (let i = 0; i < torches.length; i++) {
      const t = torches[i];
      t.lightPos = t.pos.clone().addScaledVector(t.normal, 0.15); t.lightPos.y += 0.15;
      t.seed = i * 13.7; t.cur = 0;
    }
    this.torchLights = [];
    for (let i = 0; i < Math.min(6, torches.length); i++) {
      const l = new THREE.PointLight(new THREE.Color().setRGB(1.0, 0.5, 0.2), 0, 12, 2);
      l.userData.torch = -1;
      scene.add(l);
      this.torchLights.push(l);
    }
    this.assignT = 0;
    // the hands are drawn in their own pass with only HANDS_LAYER enabled; lights must be on it too
    for (const l of [this.hemi, this.sun, ...this.torchLights]) l.layers.enable(HANDS_LAYER);
    this.applyQuality(quality);
  }

  // Keep the sun's shadow box centred on the player (for scenes bigger than the shadow box).
  // Snapped to whole shadow-map texels so shadow edges don't shimmer as you walk. With static shadows (Low)
  // the box only moves once the player is 4 m from its centre, and the map is drawn again then.
  // A scene that doesn't call it (interiors, the courtyard) gets the box following the camera (update()).
  follow(x, z) {
    this._followed = true;
    if (!this.sun.visible) return;
    if (this.q?.shadowStatic && this._box && Math.hypot(x - this._box.x, z - this._box.z) < 4) return;
    this._box = { x, z };
    this.shadowDirty = true;
    const texel = (this.sun.shadow.camera.right - this.sun.shadow.camera.left) / this.sun.shadow.mapSize.x;
    // snap in the light's own frame (right/up axes perpendicular to the sun direction)
    const D = this.dir;
    const right = _fRight.set(0, 1, 0).cross(D).normalize();
    const up = _fUp.copy(D).cross(right).normalize();
    const c = _fC.set(x, 0, z);
    const a = Math.round(c.dot(right) / texel) * texel, b = Math.round(c.dot(up) / texel) * texel, d = c.dot(D);
    c.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(D, d);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(D, 70);
    this.sun.target.updateMatrixWorld();
  }

  /**
   * The sun's shadows must be drawn again: something that casts them moved (a door, a gate), or the light
   * did. Only matters with static shadows (Low); other tiers draw them every frame.
   */
  invalidateShadows() { this.shadowDirty = true; }

  /**
   * Switch to a lighting recipe (data/lighting.js; the old names day / dusk / night work too): sky, sun or
   * moon, ambient, fog, reflections, exposure. Interiors (sky: false) keep their own fog and ambient.
   */
  setTime(name) {
    const P = getRecipe(name);
    if (!P) return;
    this.recipe = recipeId(name);
    this.time = P.kind;
    this._box = null; this.shadowDirty = true; // the sun moved: re-centre the box and draw the shadows again
    this.dir.copy(P.dir);
    if (this.sky) {
      const u = this.sky.material.uniforms, k = P.sky;
      u.uSun.value.copy(P.dir);
      for (const [key, v] of [['uZenith', k.zenith], ['uMid', k.mid], ['uHorizon', k.horizon], ['uHorizonAway', k.horizonAway], ['uGround', k.ground], ['uGlow', k.glow], ['uDisc', k.disc], ['uCloudLit', k.cloudLit], ['uCloudDark', k.cloudDark]]) u[key].value.copy(v);
      u.uDiscSize.value = k.discSize; u.uStars.value = k.stars; u.uMoon.value = k.moon;
    }
    if (this.opts.sun !== false) {
      this.sun.color.setRGB(...P.light);
      this.sun.intensity = P.intensity;
      this.sun.castShadow = P.shadow !== false;
      this.sun.position.copy(this.sun.target.position).addScaledVector(this.dir, 70);
    }
    if (this.opts.hemi == null) { this.hemi.color.setRGB(...P.hemiSky); this.hemi.groundColor.setRGB(...P.hemiGround); this.hemi.intensity = P.hemi; }
    if (this.opts.sky !== false) {
      this.scene.fog.color.setRGB(...P.fog);
      this.scene.fog.density = P.fogDensity;
      this.fogHeight = P.fogHeight;
      this.exposure = P.exposure;
      this.night = P.night;
      this.scene.environment = environmentFor(this.renderer, this.recipe);
      this.scene.environmentIntensity = this.opts.env ?? P.env;
    }
    this.torchBoost = P.torch > 0 ? P.torch : 0.0;
  }

  // A scene that is not on screen frees its shadow map (memory on built-in graphics); resume() rebuilds it
  // when the scene is shown again.
  suspend() {
    if (this.suspended) return;
    this.suspended = true;
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
  }
  resume() {
    if (!this.suspended) return;
    this.suspended = false;
    this.applyQuality(this.q);
  }
  applyQuality(q) {
    this.q = q;
    setPeopleShadows(q.peopleShadows !== false);
    setPeopleLod(q.charLod1);
    this.blobs?.setStrength(q.peopleShadows === false ? 0.5 : 0.3);
    const r = this.renderer;
    r.setPixelRatio(pixelRatioFor(q)); // the tier's render scale, or the governor's (quality.js)
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
    const sc = this.sun.shadow.camera, e = q.shadowExtent ?? 27;
    if (sc.right !== e) { sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.updateProjectionMatrix(); }
    this._box = null; this.shadowDirty = true;
    this.sun.shadow.radius = q.shadowRadius;
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    // keep the number of lights stable so shaders don't need to recompile repeatedly
    this.torchLights.forEach((l, i) => { l.visible = i < q.torchLights; });
    this.assignT = 0;
  }

  update(t, dt) {
    SANGARH.wind.x = t; // the clock cloth moves by (windCloth, render/sangarh.glsl.js)
    if (this.sky) { this.sky.material.uniforms.uTime.value = t; this.sky.position.copy(this.camera.position); }
    if (!this._followed) { const c = this.camera.getWorldPosition(_cam); this.follow(c.x, c.z); }
    this._followed = false;
    // every torch flickers and fades (flames and the visibility gem read tr.flicker / tr.intensity)
    for (const tr of this.torches) {
      const s = tr.seed;
      const f = 0.78 + 0.16 * noise1(t * 7.5, s) + 0.08 * noise1(t * 19.0, s + 3) + 0.05 * Math.sin(t * 31 + s);
      tr.flicker = f;
      const target = tr.lit ? 11.0 * f * (tr.power ?? 1) : 0; // power: a lamp is dimmer than a torch
      tr.cur += (target - tr.cur) * Math.min(1, dt * (tr.lit ? 12 : 4));
      tr.intensity = tr.cur;
    }
    // hand the pool of lights to the nearest lit torches (re-picked a few times a second)
    const n = Math.min(this.q?.torchLights ?? Infinity, this.torchLights.length); // a scene may have fewer torches than the quality allows
    this.assignT -= dt;
    if (this.assignT <= 0) {
      this.assignT = 0.3;
      const cp = this.camera.getWorldPosition(_cam);
      const order = this.torches.map((tr, i) => [i, (tr.lit || tr.cur > 0.3 ? 0 : 1e6) + tr.pos.distanceToSquared(cp) / ((tr.range ?? 12) / 12) ** 2]).sort((a, b) => a[1] - b[1]);
      const want = new Set(order.slice(0, n).map((o) => o[0]));
      // keep lights on torches that are still wanted; give the free ones to the new torches
      const free = [];
      for (let k = 0; k < n; k++) { const l = this.torchLights[k]; if (want.has(l.userData.torch)) want.delete(l.userData.torch); else free.push(l); }
      for (const i of want) { const l = free.shift(); if (!l) break; l.userData.torch = i; l.intensity = 0; }
      for (const l of free) l.userData.torch = -1;
    }
    for (let k = 0; k < this.torchLights.length; k++) {
      const l = this.torchLights[k], i = l.userData.torch;
      if (i < 0 || k >= n) { l.intensity = 0; continue; }
      const tr = this.torches[i], b = tr.lightPos, s = tr.seed;
      l.distance = (tr.range ?? 12) * (this.night ? 1.25 : 1);
      // fade in after a swap instead of popping on
      l.intensity += (tr.cur * this.torchBoost - l.intensity) * Math.min(1, dt * 6);
      l.position.set(b.x + noise1(t * 3, s + 7) * 0.04, b.y + noise1(t * 4, s + 9) * 0.03, b.z + noise1(t * 3, s + 11) * 0.04);
    }
  }

  /** Draw a frame: the world, then the hands on top (frame.handsOcclude: see drawHands). */
  render(frame) {
    const r = this.renderer;
    // the sun's shadow map is drawn at most once per frame (not again for the hands). Static shadows (Low)
    // only when the box moved or invalidateShadows() asked, and every frame while a scripted camera runs
    // (the cart ride, where the cart and the gates move): about 3 ms saved on most frames.
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = !this.q?.shadowStatic || this.shadowDirty || !!frame.control;
    this.shadowDirty = false;
    r.toneMappingExposure = this.exposure * EXPOSURE_SCALE;
    FOG.height.x = this.fogHeight[0]; FOG.height.y = this.underwater ? 0 : this.fogHeight[1];
    // Sangarh Lit (render/sangarh.glsl.js): this scene's shadow colour and grade
    const R = getRecipe(this.recipe), tint = this.sun.visible ? R.shadowTint : ZERO3;
    SANGARH.shadowTint.x = tint[0]; SANGARH.shadowTint.y = tint[1]; SANGARH.shadowTint.z = tint[2];
    Object.assign(SANGARH.gradeShadow, GRADE_SHADOW); SANGARH.gradeShadow.w = this.night;
    Object.assign(SANGARH.gradeHigh, GRADE_HIGH);
    // people's blob shadows (blobs.js)
    if (!this.blobs) { this.blobs = new BlobShadows(this.scene); this.blobs.setStrength(this.q?.peopleShadows === false ? 0.5 : 0.3); }
    this.blobs.update(this.camera);
    r.setRenderTarget(null);
    r.autoClear = true;
    // the street's big opaque meshes into depth first (prepass.js), then the scene over them: the matrices are
    // brought up to date once, before both, so the stand-ins stand where their meshes are drawn this frame
    if (this.prepass) {
      this.scene.updateMatrixWorld();
      if (this.prepass.render(r, this.camera)) {
        this.scene.matrixWorldAutoUpdate = false; r.autoClearDepth = false;
        r.render(this.scene, this.camera);
        this.scene.matrixWorldAutoUpdate = true; r.autoClearDepth = true;
      } else r.render(this.scene, this.camera);
    } else r.render(this.scene, this.camera);
    drawHands(r, this.scene, this.camera, !!frame.handsOcclude);
  }
}

// Neutral tone mapping (game.js) keeps hues true but is darker than ACES at the same exposure: mid grey
// comes out at about two thirds. The exposures in the lighting presets were set under ACES; this brings
// mid-tones back to where they were (0.18 grey: ACES 0.21, Neutral × 1.4 0.21).
const EXPOSURE_SCALE = 1.4;
// The grade's split tone (shading.js), as offsets from 1 in linear light: the old full-screen pass's cool
// shadows (0.96, 0.99, 1.05) and warm highlights (1.03, 1.0, 0.95), which it applied to sRGB values.
const GRADE_SHADOW = { x: -0.086, y: -0.022, z: 0.113 };
const GRADE_HIGH = { x: 0.067, y: 0, z: -0.107 };
const ZERO3 = [0, 0, 0];

// The first-person hands: only HANDS_LAYER, over the finished world after clearing depth, so they never
// clip into walls. With `occlude`, objects on OCCLUDER_LAYER (the guard in a takedown) are first drawn into
// depth only, so arms reaching round them are hidden where they should be.
function drawHands(renderer, scene, camera, occlude) {
  const mask = camera.layers.mask, bg = scene.background;
  renderer.autoClear = false;
  scene.background = null; // a colour background would clear the frame
  renderer.clearDepth();
  if (occlude) {
    camera.layers.set(OCCLUDER_LAYER);
    scene.overrideMaterial = DEPTH_ONLY;
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
  }
  camera.layers.set(HANDS_LAYER);
  renderer.render(scene, camera);
  scene.background = bg;
  camera.layers.mask = mask;
  renderer.autoClear = true;
}
