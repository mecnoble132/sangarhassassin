// Bolts of thin cloth: every plain dye and every print that hangs, folds or rolls in the city, drawn with one
// material (AAA-ROADMAP.md Phase 3, task 3: one texture set per family). They share the woven cloth's normal and
// roughness maps; what differs goes into the vertices (aCloth): the dye, or the number of the print in a texture
// array (one layer a print, each tiling both ways, which rows on one flat sheet could not).
//
// bolt() gives the key's own material, marked with its entry; where the chunk Builder merges the piece
// (world.js flush) it moves to the shared one, as plain colours do with the palette (render/materials.js). A print
// is drawn only there: its own material has the plain weave.
// ?mats=old, ?palette=off or ?sangarh=old: a material per dye and per print, as before.
import * as THREE from 'three';
import { OLD, PALETTE_OFF, PRINT_LAYERS, shared, matFromSet, uniqueMatFromSet, sgOf } from './materials.js';
import { SANGARH_OLD, thinCloth } from './sangarh.glsl.js';

export const BOLTS = !OLD && !PALETTE_OFF && !SANGARH_OLD;
const SPAN = 0.6;       // m per repeat of the shared weave; other spans are scaled into the coordinates
const PLAIN = 255;      // aCloth.w: no print

const boltMaterial = (set) => shared('bolts ' + set.map.uuid, () => {
  const m = thinCloth(uniqueMatFromSet(set, { normalScale: 1.1, span: SPAN, side: THREE.DoubleSide }));
  sgOf(m).sgFlags.value.z = 1; // the shared program reads aCloth (render/sangarh.glsl.js)
  return m;
});

/**
 * A thin cloth from the woven set: `color`, or `print`: { layer, canvas } (printLayers, below). span: metres per
 * repeat of the weave (of the print).
 */
export function bolt(set, { color = 0xffffff, normalScale = 1.1, span = SPAN, print = null } = {}) {
  const opts = { color, normalScale, span, side: THREE.DoubleSide };
  const m = thinCloth(print ? uniqueMatFromSet(set, opts) : matFromSet(set, opts));
  if (!BOLTS) {
    if (print) { m.map = canvasTexture(print.canvas); m.map.repeat.set(1 / span, 1 / span); }
    return m;
  }
  m.userData.bolt = { color: new THREE.Color(color), span, layer: print ? print.layer : PLAIN, base: boltMaterial(set) };
  return m;
}

export function isBolt(m) { return !!m?.userData?.bolt; }

/** Write bolt m's entry into geometry g (aCloth, the weave's scale). Returns the shared material. */
export function stampBolt(g, m) {
  const { color, span, layer, base } = m.userData.bolt, n = g.attributes.position.count;
  const a = new Uint8Array(n * 4), uv = g.attributes.uv.array, k = SPAN / span;
  // the dye as square roots of its linear values: a byte is enough for dark colours too
  const c = [color.r, color.g, color.b].map((v) => Math.round(Math.sqrt(v) * 255));
  for (let i = 0; i < n; i++) { a[i * 4] = c[0]; a[i * 4 + 1] = c[1]; a[i * 4 + 2] = c[2]; a[i * 4 + 3] = layer; }
  if (k !== 1) for (let i = 0; i < uv.length; i++) uv[i] *= k;
  g.setAttribute('aCloth', new THREE.BufferAttribute(a, 4, true));
  return base;
}

function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

/** Print canvases (square, one size) as the layers of the array the shared program reads: [{ layer, canvas }]. */
export function printLayers(canvases) {
  const prints = canvases.map((canvas, layer) => ({ layer, canvas }));
  if (!BOLTS) return prints;
  const S = canvases[0].width, row = S * 4, data = new Uint8Array(S * row * canvases.length);
  canvases.forEach((c, l) => {
    const d = c.getContext('2d').getImageData(0, 0, S, S).data;
    for (let y = 0; y < S; y++) data.set(d.subarray(y * row, (y + 1) * row), (l * S + S - 1 - y) * row); // bottom row first
  });
  const t = new THREE.DataArrayTexture(data, S, S, canvases.length);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  t.name = 'prints'; t.needsUpdate = true;
  PRINT_LAYERS.value.dispose();
  PRINT_LAYERS.value = t;
  return prints;
}
