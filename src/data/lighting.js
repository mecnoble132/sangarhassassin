// The lighting recipes: one fixed mood per mission (AAA-ROADMAP.md section 3.4). No day-night cycle; the
// story's time slot picks a recipe (recipeForSlot), and the recipe sets the sun or moon, the ambient, the
// fog, the sky and the exposure. Lighting.setTime (lighting.js) applies one.
//
// Colours are linear light (what three works in). The table in the roadmap gives sRGB hex; `lin()` converts.
// Dark hex colours become very dark in linear light (#1E2A4A is 0.02), far darker than the values the game
// was tuned with, so ambient and fog colours take their hue from the table and their brightness from the
// tuned presets of the same kind (`hue()`): nights stay readable, and nothing about how well Azar can see
// (or be seen) changes with the mood.
//
// What the game plays by does not change with the recipe either: each recipe has a `kind` (day, dusk or
// night), and KINDS holds the values the stealth, lamps and torches use, as they were before recipes.
import * as THREE from 'three';

const V = (a) => new THREE.Vector3(...a);
/** sRGB hex → linear [r, g, b]. */
export function lin(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The hue of an sRGB hex colour at a given linear luminance. */
function hue(hex, lum) { const c = lin(hex), k = lum / Math.max(1e-6, luminance(c)); return c.map((x) => x * k); }
/** A light colour: the hex's hue with its brightest channel at 1 (the intensity carries the strength). */
function light(hex) { const c = lin(hex), m = Math.max(...c); return c.map((x) => x / m); }
/** Unit vector towards the sun: elevation and azimuth in degrees (azimuth 0 = north = −z, 90 = east = +x). */
function sunDir(el, az) {
  const e = THREE.MathUtils.degToRad(el), a = THREE.MathUtils.degToRad(az);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
}
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/**
 * What the game plays by, per kind of light (unchanged from before the recipes):
 *   open: how much open sky to the sun or moon adds to Azar's light level (the visibility gem, the guards);
 *   torch: torch light strength; night: 1 for the eye's night look; windows: lamplit windows (0–1).
 */
export const KINDS = {
  day:   { open: 0.95, torch: 0,    night: 0, windows: 0 },
  dusk:  { open: 0.85, torch: 1,    night: 0, windows: 0 },
  night: { open: 0.28, torch: 1.25, night: 1, windows: 1 },
};

// The looks the game was tuned with, used for everything a recipe doesn't set (sky detail, reflections).
const BASE = {
  dusk: {
    dir: [-0.8, 0.29, 0.52], light: [1.0, 0.6, 0.34], intensity: 3.6, shadow: true,
    hemiSky: [0.42, 0.45, 0.68], hemiGround: [0.5, 0.3, 0.2], hemi: 0.75, env: 0.55,
    fog: [0.36, 0.27, 0.27], fogDensity: 0.0135, exposure: 1.05,
    sky: { zenith: [0.045, 0.075, 0.2], mid: [0.26, 0.2, 0.34], horizon: [1.05, 0.48, 0.22], horizonAway: [0.42, 0.3, 0.36], ground: [0.2, 0.13, 0.1],
      glow: [1.2, 0.55, 0.22], disc: [22, 13, 7], discSize: 0.9993, cloudLit: [1.25, 0.62, 0.38], cloudDark: [0.5, 0.32, 0.38], stars: 0.35, moon: 0 },
    envWall: [0.2, 0.09, 0.055], envLit: [0.55, 0.24, 0.12], envFloor: [0.14, 0.085, 0.06],
  },
  night: {
    dir: [0.42, 0.72, 0.55], light: [0.55, 0.68, 1.0], intensity: 0.62, shadow: true,
    hemiSky: [0.11, 0.145, 0.27], hemiGround: [0.055, 0.04, 0.035], hemi: 1.3, env: 0.38,
    fog: [0.016, 0.02, 0.038], fogDensity: 0.0135, exposure: 1.35,
    sky: { zenith: [0.003, 0.005, 0.016], mid: [0.008, 0.013, 0.034], horizon: [0.05, 0.04, 0.045], horizonAway: [0.045, 0.032, 0.03], ground: [0.012, 0.01, 0.01],
      glow: [0.05, 0.065, 0.1], disc: [2.4, 2.45, 2.5], discSize: 0.99985, cloudLit: [0.06, 0.07, 0.1], cloudDark: [0.02, 0.024, 0.04], stars: 1, moon: 1 },
    envWall: [0.03, 0.032, 0.045], envLit: [0.06, 0.07, 0.1], envFloor: [0.015, 0.013, 0.014],
  },
  day: {
    dir: [-0.45, 0.78, 0.45], light: [1.0, 0.9, 0.78], intensity: 4.2, shadow: true,
    hemiSky: [0.55, 0.65, 0.9], hemiGround: [0.55, 0.4, 0.3], hemi: 0.8, env: 0.7,
    fog: [0.62, 0.6, 0.58], fogDensity: 0.0135, exposure: 0.95,
    sky: { zenith: [0.12, 0.28, 0.66], mid: [0.34, 0.5, 0.8], horizon: [0.8, 0.76, 0.68], horizonAway: [0.62, 0.68, 0.78], ground: [0.3, 0.24, 0.2],
      glow: [0.6, 0.55, 0.45], disc: [30, 28, 24], discSize: 0.9996, cloudLit: [1.1, 1.08, 1.05], cloudDark: [0.75, 0.78, 0.85], stars: 0, moon: 0 },
    envWall: [0.35, 0.2, 0.14], envLit: [0.9, 0.55, 0.35], envFloor: [0.3, 0.2, 0.14],
  },
};

/**
 * One recipe from the roadmap's table. sun: [elevation, azimuth, hex, intensity] or null for none;
 * hemi: [sky hex, ground hex, intensity]; fog: [hex, density]; sky: [zenith hex, horizon hex] or null to
 * keep the kind's sky; shadowTint: the colour shadows lean to (shading.js).
 */
function recipe(kind, { sun, hemi, fog, sky, exposure, shadowTint, fogHeight = [0, 0.06], extra = {} }) {
  const B = BASE[kind];
  const R = { kind, ...KINDS[kind], ...structuredClone(B), exposure };
  if (sun) {
    R.dir = sunDir(sun[0], sun[1]).toArray(); R.light = light(sun[2]); R.intensity = sun[3]; R.shadow = sun[0] > 0;
  }
  // ambient and fog: the table's hue at the brightness the kind was tuned to (same total ambient)
  const scale = B.hemi / hemi[2];
  R.hemiSky = hue(hemi[0], luminance(B.hemiSky) * scale);
  R.hemiGround = hue(hemi[1], luminance(B.hemiGround) * scale);
  R.hemi = hemi[2];
  R.fog = kind === 'day' ? lin(fog[0]) : hue(fog[0], luminance(B.fog));
  R.fogDensity = fog[1];
  R.fogHeight = fogHeight;   // [height the fog thins from (m), how fast it thins per metre above it]
  R.shadowTint = lin(shadowTint);
  if (sky) {
    const z = lin(sky[0]), h = lin(sky[1]);
    // night skies: the table's colours are as dark as the tuned ones, so they are used as they are
    R.sky.zenith = z; R.sky.horizon = h;
    R.sky.mid = kind === 'night' ? mix(z, h, 0.25) : mix(z, h, 0.3).map((x) => x * 1.12);
  }
  Object.assign(R, extra);
  return R;
}

/** Recipes by id (section 3.4). The four slot defaults are the last four. */
export const RECIPES = {
  // Prologue, Night 0: a low moon from the east-south-east; the campfire is the hero light
  moonrise: recipe('night', {
    sun: [25, 120, '#9DB4E8', 0.7], hemi: ['#1E2A4A', '#2A1E18', 1.2], fog: ['#0E1424', 0.006],
    sky: ['#04070F', '#1B1A2A'], exposure: 1.35, shadowTint: '#1A2238',
  }),
  // M1, Day 1 Morning: a low sun from the east-north-east, long shadows across the cloth lane
  bazaarMorning: recipe('day', {
    sun: [22, 75, '#FFD9A8', 4.0], hemi: ['#9DB8E0', '#C08860', 0.75], fog: ['#E8D6BE', 0.0045],
    sky: ['#4F86C6', '#F2D9B6'], exposure: 1.0, shadowTint: '#6E6A8E',
  }),
  // M2, Day 1 Night (the city part): a high moon; torch pools carry the scene
  stepwellNight: recipe('night', {
    sun: [60, 150, '#8FA6D8', 0.55], hemi: ['#141C30', '#1E1610', 1.1], fog: ['#0B1020', 0.007],
    sky: ['#03050C', '#121626'], exposure: 1.35, shadowTint: '#141A2C',
  }),
  // M2's end at the loft, the M7 escape: the sun just below the horizon, silhouettes against warm light
  // (the table puts the sun 4° below the horizon; a light from under the ground would light ceilings, so it
  // sits on the horizon as a faint rim light with no shadows)
  preDawn: recipe('dusk', {
    sun: [1, 80, '#C98A6A', 0.6], extra: { shadow: false }, hemi: ['#3A4470', '#3A2A2A', 1.0], fog: ['#4A4A68', 0.005],
    sky: ['#1E2448', '#C98A6A'], exposure: 1.15, shadowTint: '#2A3050',
  }),
  // M3, Day 2 Afternoon: a high sun from the south-west; marble interiors
  palaceAfternoon: recipe('day', {
    sun: [55, 220, '#FFF1D8', 4.6], hemi: ['#A8C4EC', '#D9B48A', 0.9], fog: ['#DCD2C4', 0.003],
    sky: ['#3E78C4', '#E6DCCC'], exposure: 0.95, shadowTint: '#50608C',
  }),
  // M5, Day 2 Night: new moon, stars only; torches are the only real light
  drownedDoor: recipe('night', {
    sun: [50, 200, '#8090C0', 0.14], hemi: ['#0C1020', '#100C08', 0.9], fog: ['#05070E', 0.008],
    sky: ['#020308', '#0A0C16'], exposure: 1.4, shadowTint: '#0C1020',
  }),
  // M6, Day 3 Evening: the sun on the horizon in the west, the sky going violet
  weighingFeast: recipe('dusk', {
    sun: [3, 260, '#FF7A3A', 2.6], hemi: ['#5A4A78', '#8A5040', 0.9], fog: ['#A06A5A', 0.004],
    sky: ['#2C2A5A', '#FF9A5A'], exposure: 1.05, shadowTint: '#4A3060',
  }),
  // M7, Day 3 Night: a full moon overhead from the south
  moonChamber: recipe('night', {
    sun: [70, 180, '#B8C8F0', 0.9], hemi: ['#1A2240', '#201810', 1.2], fog: ['#0A1020', 0.006],
    sky: ['#02040C', '#141A2E'], exposure: 1.3, shadowTint: '#182040',
  }),
  // The ending: sunrise from the east
  dawn: recipe('day', {
    sun: [4, 85, '#FFB070', 3.2], hemi: ['#7A88B8', '#A87058', 0.9], fog: ['#D8B49A', 0.004],
    sky: ['#5A76B0', '#FFC890'], exposure: 1.0, shadowTint: '#5A4A70',
  }),
  // ---- slot defaults: side quests and the free slots
  morning: null, afternoon: null, night: null,
  // Evening: the dusk the courtyard and city were built with, with the day's thinner haze
  evening: recipe('dusk', {
    sun: null, hemi: ['#6B73AD', '#80503A', 0.75], fog: ['#A08A8A', 0.0055],
    sky: null, exposure: 1.05, shadowTint: '#4A3A5E',
  }),
};
RECIPES.morning = RECIPES.bazaarMorning;
RECIPES.afternoon = RECIPES.palaceAfternoon;
RECIPES.night = RECIPES.stepwellNight;
// no moon: no disc and no glow round it
Object.assign(RECIPES.drownedDoor.sky, { disc: [0, 0, 0], glow: [0, 0, 0], moon: 1 });
for (const R of Object.values(RECIPES)) {
  R.dir = V(R.dir).normalize();
  for (const k of ['zenith', 'mid', 'horizon', 'horizonAway', 'ground', 'glow', 'disc', 'cloudLit', 'cloudDark']) R.sky[k] = V(R.sky[k]);
}

// The old names (test scenes, the benchmark's earlier views): day, dusk, night
const ALIAS = { day: 'afternoon', dusk: 'evening' };
/** The recipe for an id (or one of the old names day / dusk / night), or undefined. */
export function getRecipe(id) { return RECIPES[ALIAS[id] ?? id]; }
/** The id a name resolves to. */
export function recipeId(id) { return RECIPES[ALIAS[id] ?? id] ? (ALIAS[id] ?? id) : undefined; }

// The main missions' moods (campaign-data.js ids). M4 is a talk in the loft: outdoors it is an ordinary evening.
const MISSION_RECIPE = {
  prologue: 'moonrise', M1: 'bazaarMorning', M2: 'stepwellNight', M3: 'palaceAfternoon', M4: 'evening',
  M5: 'drownedDoor', M6: 'weighingFeast', M7: 'moonChamber',
};
const PART_RECIPE = ['morning', 'afternoon', 'evening', 'night'];

/** The recipe id for a campaign time slot ({ part, main }), or for the given part when there is no slot. */
export function recipeForSlot(slot, part = 2) {
  if (!slot) return PART_RECIPE[part];
  return MISSION_RECIPE[slot.main] ?? PART_RECIPE[slot.part];
}
