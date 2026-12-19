// Graphics quality presets. Everything except texture size and anti-aliasing can change at runtime.
// No tier adds a full-screen pass (no ambient-occlusion pass, no bloom): AAA-ROADMAP.md A1.

export const QUALITY = {
  low: {
    name: 'Low',
    renderScale: 0.75,      // of the screen's pixels (DPR capped at DPR_CAP); the browser scales the canvas up
    minRenderScale: 0.6,    // the governor's floor (governor.js)
    budgetMs: 25,           // GPU time a frame may take: 40 fps (AAA-ROADMAP.md 5.1)
    dynamicResolution: true, // the governor on by default (?dynres=off|on overrides)
    textureSize: 512,
    handCell: 0.0034,       // m: the first-person hands' sculpt resolution (about 14k triangles a hand); at load
    shadowMapSize: 1024,
    shadowExtent: 20,       // m either side of the player covered by the sun's shadow map
    shadowStatic: true,     // the sun's shadows are drawn again only when their box moves or something asks
    peopleShadows: false,     // people cast no map shadow (the map is static): blob shadows only
    charLod1: 12,           // m: beyond this people draw their far head, veil and turban (rigidskin.js personLod)
    shadowRadius: 1.5,
    antialias: false,      // multisampling on the drawing context (applies after a reload)
    reflection: 0,          // 0 = environment-only water
    torchLights: 2,         // fixed count per tier, so shaders don't recompile
    particles: 0.5,
    anisotropy: 2,
    grass: 0.5,
  },
  medium: {
    name: 'Medium',
    renderScale: 0.9,
    minRenderScale: 0.7,
    budgetMs: 16.7,
    dynamicResolution: false,
    textureSize: 1024,
    handCell: 0.0024,       // about 28k triangles a hand
    shadowMapSize: 2048,
    shadowExtent: 30,
    shadowStatic: false,
    peopleShadows: true,
    charLod1: 18,
    shadowRadius: 3,
    antialias: true,
    reflection: 0.35,
    torchLights: 4,
    particles: 0.8,
    anisotropy: 4,
    grass: 0.8,
  },
  high: {
    name: 'High',
    renderScale: 1.0,
    minRenderScale: 0.75,
    budgetMs: 16.7,
    dynamicResolution: false,
    textureSize: 1024,
    handCell: 0.0016,       // about 63k triangles a hand
    shadowMapSize: 2048,
    shadowExtent: 40,
    shadowStatic: false,
    peopleShadows: true,
    charLod1: 25,
    shadowRadius: 4,
    antialias: true,
    reflection: 0.6,
    torchLights: 6,
    particles: 1.0,
    anisotropy: 8,
    grass: 1.0,
  },
};

// Render scale (AAA-ROADMAP.md 5.1): the canvas is drawn at renderScale x the screen's pixels, the device pixel
// ratio capped at DPR_CAP, and the browser scales it up to the window at no cost. The governor (governor.js)
// moves RENDER.scale between the tier's minRenderScale and its renderScale; null means the tier's own.
export const DPR_CAP = 1.5;
export const RENDER = { scale: null };
export function renderScaleFor(q) {
  return RENDER.scale == null ? q.renderScale : Math.min(q.renderScale, Math.max(q.minRenderScale, RENDER.scale));
}
export function pixelRatioFor(q) {
  return Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, DPR_CAP) * renderScaleFor(q);
}

export function loadQualityName() {
  const q = new URLSearchParams(location.search).get('quality');
  if (q && QUALITY[q]) return q;
  try {
    const s = localStorage.getItem('courtyard.quality');
    if (s && QUALITY[s]) return s;
  } catch (e) { /* storage unavailable */ }
  // first run: Low, the setting the target hardware (integrated graphics) can hold; the player can raise it
  // (until the tiers with automatic detection arrive: AAA-ROADMAP.md section 5)
  return 'low';
}

export function saveQualityName(name) {
  try { localStorage.setItem('courtyard.quality', name); } catch (e) { /* ignore */ }
}
