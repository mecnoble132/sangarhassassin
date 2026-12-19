// Rounded upright edges for stone blocks (AAA-ROADMAP.md Phase 4, A9): wall corners, piers and posts catch a soft
// highlight instead of ending in a ruled line. Only the four upright edges are cut; tops stay flat and at the same
// height, so edge wear, holds and colliders are as before. ?bevel=off compares.
import * as THREE from 'three';

export const BEVEL_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('bevel') === 'off';

const BEVEL = 0.06;                 // m, the most taken off each side of an edge
const MIN_SIDE = 0.3, MIN_TALL = 0.5; // m: thinner or lower pieces stay sharp

/**
 * Upright box piece g (36 vertices, world space; b: its bake.js boxOf) with its upright edges cut, or g itself
 * where it does not qualify. The result is made of quads laid out as bake.js subdivideQuads expects.
 */
export function bevelBox(g, b) {
  if (BEVEL_OFF || !b?.upright || g.attributes.position.count !== 36) return g;
  const up = b.ax.findIndex((a) => Math.abs(a[1]) > 0.95);
  const [i, k] = [0, 1, 2].filter((n) => n !== up);
  const hx = b.h[i], hz = b.h[k], hy = b.h[up];
  if (Math.min(hx, hz) * 2 < MIN_SIDE || hy * 2 < MIN_TALL) return g;
  const r = Math.min(BEVEL, Math.min(hx, hz) * 0.25);
  const X = new THREE.Vector3(...b.ax[i]), Z = new THREE.Vector3(...b.ax[k]), C = new THREE.Vector3(...b.c);
  const Y = new THREE.Vector3(0, 1, 0);
  // the eight corners of the cross-section, in order round it, and the normal of the side after each
  const ring = [[hx, -hz + r], [hx, hz - r], [hx - r, hz], [-hx + r, hz], [-hx, hz - r], [-hx, -hz + r], [-hx + r, -hz], [hx - r, -hz]];
  const sides = [X, null, Z, null, X.clone().negate(), null, Z.clone().negate(), null];
  const at = (n, y) => C.clone().addScaledVector(X, ring[n][0]).addScaledVector(Z, ring[n][1]).addScaledVector(Y, y);
  const pos = [], nor = [], uv = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  /** Quad round its edge: a, b, c, d. Turned to face `out`, then written as (a, b, d), (b, c, d). */
  const quad = (v, out) => {
    let [a, p, c, d] = v;
    e1.subVectors(p.p, a.p); e2.subVectors(d.p, a.p);
    if (e1.cross(e2).dot(out) < 0) [a, p, c, d] = [d, c, p, a];
    for (const q of [a, p, d, p, c, d]) { pos.push(q.p.x, q.p.y, q.p.z); nor.push(q.n.x, q.n.y, q.n.z); uv.push(q.uv[0], q.uv[1]); }
  };
  // uv in metres, projected as world.js boxUV does: along the wall and up
  const wallUV = (p, n) => (Math.abs(n.x) >= Math.abs(n.z) ? [-p.z * Math.sign(n.x || 1), p.y] : [p.x * Math.sign(n.z || 1), p.y]);
  for (let n = 0; n < 8; n++) {
    const m = (n + 1) % 8;
    const na = sides[n] ?? sides[(n + 7) % 8], nb = sides[n] ?? sides[m];
    const face = sides[n] ?? na.clone().add(nb).normalize();
    const vert = (j, y, nn) => { const p = at(j, y); return { p, n: nn, uv: wallUV(p, face) }; };
    quad([vert(n, -hy, na), vert(n, hy, na), vert(m, hy, nb), vert(m, -hy, nb)], face);
  }
  for (const y of [-hy, hy]) {
    const normal = new THREE.Vector3(0, Math.sign(y), 0);
    const vert = (j) => { const p = at(j, y); return { p, n: normal, uv: [p.x, p.z] }; };
    for (const q of [[6, 7, 2, 3], [7, 0, 1, 2], [3, 4, 5, 6]]) quad(q.map(vert), normal);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.userData = g.userData;
  return out;
}
