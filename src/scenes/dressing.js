// Set dressing for the city's chunks: Mughal architecture details and camp clutter. Everything is
// merged into the chunk's per-material meshes through the Greybox builder (gb.B), so a hundred pots
// cost no more draw calls than one. Colliders only where you could walk into something big.
import * as THREE from 'three';
import { xf, box, archPoints, lathe } from '../world.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** A thin bar (rope, pole, rafter) between two points. */
export function bar(gb, mat, a, b, thick = 0.03, round = false) {
  const d = b.clone().sub(a), len = d.length();
  const g = round ? new THREE.CylinderGeometry(thick, thick, len, 5, 1, true) : box(thick, len, thick);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  gb.B.add(mat, g);
}

/** Local → world for something placed at (x, z) turned by yaw (Three.js rotateY convention). */
function placer(x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return (lx, y, lz) => V3(x + lx * c + lz * s, y, z - lx * s + lz * c);
}

// ------------------------------------------------------------------ Mughal architecture

/**
 * The stone above a cusped (many-lobed) arch: a panel `width` across, from the arch's curve up to `top`.
 * The arch springs at `spring` and rises `rise`, which may be much less than half the width. Faces ±z,
 * centred on x = 0; visual only.
 */
export function archPanel(width, spring, rise, top, { cusps = 7, cusp = 0.1, depth = 0.08 } = {}) {
  const half = width / 2, tall = half * 1.2; // drawn tall, then pressed down to the rise asked for
  const pts = archPoints(-half, width, 0, tall, 0, 0, Math.max(14, cusps * 6));
  const s = new THREE.Shape();
  s.moveTo(-half, top); s.lineTo(-half, spring);
  for (let i = 1; i < pts.length - 1; i++) {
    // the scallops hang from the pressed curve: a point between each two lobes, fading out at the springing
    const u = i / (pts.length - 1), env = Math.min(1, u / 0.1, (1 - u) / 0.1);
    const drop = cusp * env * Math.pow(1 - Math.abs(Math.sin(Math.PI * cusps * u)), 1.5);
    s.lineTo(pts[i].x, spring + pts[i].y * rise / tall - drop);
  }
  s.lineTo(half, spring); s.lineTo(half, top); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -depth / 2);
}

/** A domed rooftop pavilion (chhatri): four columns joined by cusped arches, an eave, a dome and a finial. */
export function chhatri(gb, x, z, y, s = 1) {
  const add = (mat, g, uv) => gb.B.add(mat, g.scale(s, s, s).translate(x, y, z), uv);
  add('buff', box(2.0, 0.2, 2.0).translate(0, 0.1, 0));
  for (const [dx, dz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) add('buff', new THREE.CylinderGeometry(0.08, 0.1, 1.5, 8).translate(dx, 0.95, dz));
  for (let k = 0; k < 4; k++) add('buff', archPanel(1.5, 1.2, 0.42, 1.72, { cusps: 5 }).translate(0, 0, 0.75).rotateY(k * Math.PI / 2));
  add('buff', new THREE.CylinderGeometry(1.2, 1.5, 0.16, 4, 1).rotateY(Math.PI / 4).translate(0, 1.79, 0));
  add('buff', new THREE.CylinderGeometry(0.86, 0.9, 0.22, 16).translate(0, 1.97, 0));
  add('plaster', lathe([[0.84, 0], [0.96, 0.2], [0.92, 0.48], [0.72, 0.76], [0.4, 0.98], [0.14, 1.12], [0.03, 1.22]], 16).translate(0, 2.07, 0), 'keep');
  add('brass', lathe([[0.05, 0], [0.11, 0.07], [0.04, 0.15], [0.07, 0.23], [0.005, 0.45]], 8).translate(0, 3.28, 0), 'keep');
}

/**
 * A round bastion with a moulded band, a ring of merlons and a domed kiosk (chhatri) on top.
 * Not climbable.
 */
export function bastion(gb, x, z, r = 2.4, h = 11.5) {
  gb.B.add('sand', new THREE.CylinderGeometry(r * 0.97, r * 1.04, h, 20).translate(x, h / 2, z));
  gb.B.add('buff', new THREE.CylinderGeometry(r * 1.07, r * 1.07, 0.35, 20).translate(x, h - 1.7, z));   // band
  gb.B.add('buff', new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.5, 20).translate(x, 0.25, z));         // plinth
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    gb.B.add('sand', xf(box(0.75, 0.8, 0.45), { x: x + Math.sin(a) * r * 0.9, y: h + 0.4, z: z + Math.cos(a) * r * 0.9, ry: a }));
  }
  // arrow slits around the upper drum
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    gb.B.add('dark', xf(box(0.14, 0.9, 0.1), { x: x + Math.sin(a) * r * 1.0, y: h - 3.2, z: z + Math.cos(a) * r * 1.0, ry: a }));
  }
  // chhatri: four slim columns, a flat eave (chhajja) and a dome with a finial
  const ch = h + 0.0;
  for (const [dx, dz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) gb.B.add('buff', new THREE.CylinderGeometry(0.09, 0.11, 1.5, 8).translate(x + dx, ch + 0.75, z + dz));
  gb.B.add('buff', new THREE.CylinderGeometry(1.25, 1.05, 0.18, 4, 1).rotateY(Math.PI / 4).translate(x, ch + 1.58, z));
  gb.B.add('buff', lathe([[0.95, 0], [0.98, 0.25], [0.88, 0.62], [0.6, 0.92], [0.25, 1.08], [0.05, 1.14]], 18).translate(x, ch + 1.67, z), 'keep');
  gb.B.add('brass', lathe([[0.06, 0], [0.1, 0.08], [0.04, 0.18], [0.07, 0.26], [0.01, 0.45]], 8).translate(x, ch + 2.78, z), 'keep');
  gb.col.addCyl(x, z, r * 1.04, 0, h + 0.8, { climb: false });
  gb.farBox(x, 0, z, r * 1.8, h, r * 1.8, 0x9a6a52);
}

/**
 * The gate's arched facade (pishtaq) on one face of the wall: a raised frame with a pointed arch
 * opening, a lattice screen (jali) filling the arch above the gate leaves, and carved roundels.
 * face: +1 for the outer (south, +z) face, −1 for the inner face. zFace: the wall face's z.
 */
export function gateFacade(gb, zFace, face, { half = 3, spring = 4.85, rise = 3.6, top = 10.6, frame = 0.85, depth = 0.45 } = {}) {
  const arch = archPoints(-half, half * 2, spring, rise, 0, 0, 16);
  const outer = half + frame;
  const s = new THREE.Shape();
  s.moveTo(-outer, 0); s.lineTo(-half, 0); s.lineTo(-half, spring);
  for (const p of arch) s.lineTo(p.x, p.y);
  s.lineTo(half, 0); s.lineTo(outer, 0); s.lineTo(outer, top); s.lineTo(-outer, top); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 4 });
  if (face < 0) g.rotateY(Math.PI);
  g.translate(0, 0, zFace);
  gb.B.add('sand', g);
  // a moulded outline just inside the frame, and a band along the top
  // a horseshoe-shaped band: out round a wider arch, back round the opening's own arch
  const band = new THREE.Shape();
  const wide = archPoints(-half - 0.28, (half + 0.28) * 2, spring, rise + 0.3, 0, 0, 16);
  band.moveTo(-half - 0.28, 0);
  for (const p of wide) band.lineTo(p.x, p.y);
  band.lineTo(half + 0.28, 0); band.lineTo(half, 0);
  for (let i = arch.length - 1; i >= 0; i--) band.lineTo(arch[i].x, arch[i].y);
  band.lineTo(-half, 0); band.closePath();
  const bg = new THREE.ExtrudeGeometry(band, { depth: 0.08, bevelEnabled: false, curveSegments: 4 });
  if (face < 0) bg.rotateY(Math.PI);
  bg.translate(0, 0, zFace + face * depth);
  gb.B.add('buff', bg);
  gb.B.add('buff', xf(box(outer * 2 + 0.3, 0.4, depth + 0.25), { y: top - 0.2, z: zFace + face * (depth / 2 + 0.05) }));
  gb.B.add('buff', xf(box(outer * 2, 0.25, depth + 0.1), { y: top - 1.1, z: zFace + face * (depth / 2) }));
  // the jali screen in the arch's head, set back in the gateway
  const j = new THREE.Shape();
  j.moveTo(-half, 4.82);
  for (const p of arch) if (p.y >= 4.82) j.lineTo(p.x, p.y);
  j.lineTo(half, 4.82); j.closePath();
  const jg = new THREE.ShapeGeometry(j, 6);
  const dg = jg.clone();
  if (face < 0) { jg.rotateY(Math.PI); dg.rotateY(Math.PI); }
  jg.translate(0, 0, zFace + face * 0.22);
  dg.translate(0, 0, zFace + face * 0.01); // the dark passage behind the lattice
  gb.B.add('jali', jg, 'box');
  gb.B.add('dark', dg, 'box');
  // roundels (carved lotus discs) in the spandrels
  for (const sx of [-1, 1]) {
    const rg = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 16).rotateX(Math.PI / 2);
    rg.translate(sx * (half + 0.05), spring + rise + 0.5, zFace + face * (depth + 0.04));
    gb.B.add('buff', rg);
    const cg = new THREE.CylinderGeometry(0.2, 0.26, 0.06, 12).rotateX(Math.PI / 2);
    cg.translate(sx * (half + 0.05), spring + rise + 0.5, zFace + face * (depth + 0.09));
    gb.B.add('clay', cg);
  }
}

/** A parapet along a roof edge from (x0, z0) to (x1, z1) at roof height y, with stepped merlons (kanguras). */
export function parapet(gb, x0, z0, x1, z1, y, { h = 0.5, t = 0.24, collide = true, mat = 'buff' } = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(x1 - x0, z1 - z0);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  gb.B.add(mat, xf(box(t, h, len), { x: cx, y: y + h / 2, z: cz, ry: yaw }));
  if (collide) gb.col.addBox(cx, cz, t / 2, len / 2, y, y + h, yaw, { climb: true });
  const n = Math.floor(len / 0.62);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5;
    const px = cx + Math.sin(yaw) * u * len, pz = cz + Math.cos(yaw) * u * len;
    gb.B.add(mat, xf(new THREE.ConeGeometry(0.2, 0.32, 4, 1).rotateY(Math.PI / 4).scale(1, 1, t / 0.28), { x: px, y: y + h + 0.16, z: pz, ry: yaw }));
  }
}

/** Beam ends (vigas) sticking out of a wall face under the roof, every ~0.6 m. side: 'N' etc. */
export function vigas(gb, x, z, w, d, side, y, { from = -0.45, to = 0.45 } = {}) {
  const along = side === 'N' || side === 'S' ? w : d;
  const n = Math.floor(along * (to - from) / 0.6);
  for (let i = 0; i <= n; i++) {
    const a = (from + (to - from) * (i / Math.max(1, n))) * along;
    const p = gb._face(x, z, w, d, side, a, 0.12);
    gb.B.add('woodDark', xf(box(0.14, 0.14, 0.26), { x: p.x, y, z: p.z, ry: p.ry + (side === 'E' || side === 'W' ? 0 : 0) }));
  }
}

/** A sloping stone eave right across a face under its roof line, on brackets about every 1.3 m (visual only). */
export function roofEave(gb, x, z, w, d, side, y) {
  const along = side === 'N' || side === 'S' ? w : d;
  const p = gb._face(x, z, w, d, side, 0, 0.22);
  gb.B.add('buff', xf(box(along - 0.1, 0.07, 0.48), { x: p.x, y, z: p.z, ry: p.ry, rx: side === 'S' || side === 'E' ? 0.28 : -0.28 }));
  const n = Math.max(1, Math.round((along - 0.6) / 1.3));
  for (let i = 0; i <= n; i++) {
    const q = gb._face(x, z, w, d, side, (i / n - 0.5) * (along - 0.6), 0.11);
    gb.B.add('buff', xf(box(0.1, 0.24, 0.22), { x: q.x, y: y - 0.15, z: q.z, ry: p.ry }));
  }
}

/** A stone eave (chhajja) on brackets over a door or window. */
export function chhajja(gb, x, z, w, d, side, along, y, width = 1.6) {
  const p = gb._face(x, z, w, d, side, along, 0.28);
  const ry = p.ry;
  gb.B.add('buff', xf(box(width, 0.1, 0.6), { x: p.x, y, z: p.z, ry, rx: side === 'S' || side === 'E' ? -0.22 : 0.22 }));
  for (const k of [-1, 1]) {
    const q = gb._face(x, z, w, d, side, along + k * (width / 2 - 0.15), 0.12);
    gb.B.add('buff', xf(box(0.12, 0.3, 0.26), { x: q.x, y: y - 0.2, z: q.z, ry }));
  }
}

/**
 * A jharokha: an overhanging enclosed balcony window on corbels, with a curved (bangla) roof.
 * Placed on the wall face `side` of the house box (x, z, w, d), centred `along` the face, floor at y.
 */
export function jharokha(gb, x, z, w, d, side, along, y) {
  const at = (out) => gb._face(x, z, w, d, side, along, out);
  const ry = at(0).ry;
  const flip = side === 'N' || side === 'W' ? -1 : 1; // which way "out" is in the box's local z
  const P = (out, yy, lat = 0) => { const p = at(out); const lx = ry === 0 ? lat : 0, lz = ry === 0 ? 0 : lat; return { x: p.x + lx, y: yy, z: p.z + lz }; };
  // corbels: three stepped brackets
  for (const lat of [-0.5, 0, 0.5]) for (let k = 0; k < 3; k++) {
    const q = P(0.1 + k * 0.12, y - 0.15 - k * 0.14, lat);
    gb.B.add('buff', xf(box(0.14, 0.14, 0.2 + k * 0.12), { x: q.x, y: q.y, z: q.z, ry }));
  }
  // floor slab, body, window and frame
  const f = P(0.32, y, 0);
  gb.B.add('buff', xf(box(1.5, 0.14, 0.7), { x: f.x, y: y + 0.07, z: f.z, ry }));
  const b = P(0.34, y, 0);
  gb.B.add('plaster', xf(box(1.36, 0.45, 0.56), { x: b.x, y: y + 0.37, z: b.z, ry }));
  for (const lat of [-0.62, 0.62]) { const q = P(0.6, y, lat); gb.B.add('buff', xf(box(0.1, 1.05, 0.1), { x: q.x, y: y + 1.12, z: q.z, ry })); }
  const wdw = P(0.6, y, 0);
  gb.B.add('jali', xf(box(1.12, 0.9, 0.03), { x: wdw.x, y: y + 1.07, z: wdw.z, ry }), 'box');
  gb.B.add('woodDark', xf(box(1.2, 0.08, 0.06), { x: wdw.x, y: y + 0.6, z: wdw.z, ry }));
  // bangla roof: a curved half-cylinder along the front, with a finial
  const roof = new THREE.CylinderGeometry(0.42, 0.42, 1.6, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, 0.6, 1);
  const rp = P(0.36, y + 1.7, 0);
  gb.B.add('buff', xf(roof, { x: rp.x, y: rp.y, z: rp.z, ry: ry + (flip < 0 ? 0 : 0) }));
  gb.B.add('buff', xf(box(1.7, 0.08, 0.8), { x: rp.x, y: y + 1.68, z: rp.z, ry }));
  gb.B.add('brass', lathe([[0.04, 0], [0.07, 0.06], [0.03, 0.14], [0.005, 0.26]], 6).translate(rp.x, y + 1.95, rp.z), 'keep');
}

// ------------------------------------------------------------------ camp

/** A ridge tent: two poles and a ridge pole, sloping cloth sides with short walls, a closed back, a
 *  half-open front showing the dark inside, and guy ropes to pegs. Not climbable. */
export function ridgeTent(gb, x, z, yaw, cloth = 'canvas', { w = 2.6, len = 3.4, h = 2.3 } = {}) {
  const at = placer(x, z, yaw);
  const wall = 0.45, hw = w / 2;
  // sloping roof panels (from the ridge down to the top of the walls)
  for (const s of [-1, 1]) {
    const a = at(0, h, 0), b = at(s * hw, wall, 0);
    const slope = Math.hypot(hw, h - wall);
    const g = box(0.03, slope, len);
    g.rotateZ(s * Math.atan2(hw, h - wall)); // top leans in towards the ridge
    g.translate(s * hw / 2, (h + wall) / 2, 0);
    g.rotateY(yaw); g.translate(x, 0, z);
    gb.B.add(cloth, g);
    // the short side wall
    const wg = box(0.03, wall, len).translate(s * hw, wall / 2, 0).rotateY(yaw).translate(x, 0, z);
    gb.B.add(cloth, wg);
    void a; void b;
  }
  // back gable: a pentagon (walls + triangle)
  const gab = new THREE.Shape([new THREE.Vector2(-hw, 0), new THREE.Vector2(hw, 0), new THREE.Vector2(hw, wall), new THREE.Vector2(0, h), new THREE.Vector2(-hw, wall)]);
  const bg = new THREE.ShapeGeometry(gab).translate(0, 0, len / 2).rotateY(yaw).translate(x, 0, z);
  gb.B.add(cloth, bg);
  // front: dark inside, flaps tied back to each side
  const front = new THREE.ShapeGeometry(gab).scale(0.96, 0.97, 1).translate(0, 0, -len / 2 + 0.25).rotateY(yaw).translate(x, 0, z);
  gb.B.add('dark', front);
  for (const s of [-1, 1]) {
    const flap = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(s * hw, 0), new THREE.Vector2(s * hw, wall), new THREE.Vector2(s * 0.15, h - 0.12)]);
    const fg = new THREE.ShapeGeometry(flap).translate(0, 0, -len / 2).rotateY(yaw).translate(x, 0, z);
    // pull the flap open a little: shift it outwards in the panel's local x
    const o = at(s * 0.32, 0, 0).sub(V3(x, 0, z));
    fg.translate(o.x, 0, o.z);
    gb.B.add(cloth, fg);
  }
  // poles and ridge
  const tip0 = at(0, h + 0.15, -len / 2 - 0.02), tip1 = at(0, h + 0.15, len / 2 + 0.02);
  bar(gb, 'woodDark', at(0, 0, -len / 2 - 0.02), tip0, 0.05, true);
  bar(gb, 'woodDark', at(0, 0, len / 2 + 0.02), tip1, 0.05, true);
  bar(gb, 'woodDark', at(0, h + 0.02, -len / 2), at(0, h + 0.02, len / 2), 0.045, true);
  // guy ropes from the pole tips to pegs, and from the wall tops out sideways
  for (const [tip, dz] of [[tip0, -1], [tip1, 1]]) {
    const peg = at(0, 0.05, dz * (len / 2 + 1.5));
    bar(gb, 'rope', tip, peg, 0.012);
    gb.B.add('woodDark', box(0.05, 0.25, 0.05).translate(peg.x, 0.1, peg.z));
  }
  for (const s of [-1, 1]) for (const lz of [-len / 2 + 0.3, len / 2 - 0.3]) {
    const a = at(s * hw, wall, lz), peg = at(s * (hw + 0.9), 0.04, lz);
    bar(gb, 'rope', a, peg, 0.01);
  }
  gb.col.addBox(x, z, hw + 0.05, len / 2 + 0.1, 0, h, yaw, { climb: false, surface: 'cloth' });
  gb.farBox(x, 0, z, w, h * 0.7, len, 0x8a6a52, yaw);
}

/** A shamiana: a flat cloth canopy on poles with a scalloped valance, a rug and bolsters under it. */
export function shamiana(gb, x, z, yaw, { w = 4.2, d = 3.6, h = 2.5 } = {}) {
  const at = placer(x, z, yaw);
  const hw = w / 2, hd = d / 2;
  const roof = box(w, 0.04, d).translate(0, h + 0.15, 0);
  // sag in the middle
  const rp = roof.attributes.position;
  for (let i = 0; i < rp.count; i++) { const lx = rp.getX(i), lz = rp.getZ(i); rp.setY(i, rp.getY(i) - 0.18 * (1 - (lx / hw) ** 2) * (1 - (lz / hd) ** 2)); }
  gb.B.add('cloth', roof.rotateY(yaw).translate(x, 0, z));
  // scalloped valance round the edge: little triangles hanging down
  for (const [lx0, lz0, lx1, lz1] of [[-hw, -hd, hw, -hd], [hw, -hd, hw, hd], [hw, hd, -hw, hd], [-hw, hd, -hw, -hd]]) {
    const len = Math.hypot(lx1 - lx0, lz1 - lz0), n = Math.round(len / 0.3);
    const ry = Math.atan2(lx1 - lx0, lz1 - lz0);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const p = at(lx0 + (lx1 - lx0) * u, 0, lz0 + (lz1 - lz0) * u);
      gb.B.add('cloth2', new THREE.ConeGeometry(0.15, 0.26, 3, 1, true).rotateX(Math.PI).rotateY(yaw + ry + Math.PI / 2).translate(p.x, h + 0.02, p.z));
    }
  }
  for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, -hd], [0, hd]]) {
    const p = at(lx, 0, lz);
    gb.B.add('woodDark', new THREE.CylinderGeometry(0.045, 0.055, h + 0.3, 6).translate(p.x, (h + 0.3) / 2, p.z));
    gb.col.addCyl(p.x, p.z, 0.07, 0, h, { climb: false, sight: false });
    // guy rope from each corner pole
    if (lx !== 0) bar(gb, 'rope', V3(p.x, h + 0.25, p.z), at(lx * 1.45, 0.03, lz * 1.45), 0.01);
  }
  // rug (dhurrie) and bolsters
  gb.B.add('cloth2', box(w - 0.8, 0.02, d - 0.8).rotateY(yaw).translate(x, 0.012, z));
  for (const [lx, lz, r] of [[-1.1, 0.95, 0], [0.2, 0.95, 0], [1.3, 0.2, Math.PI / 2]]) {
    const p = at(lx, 0, lz);
    gb.B.add('cloth', new THREE.CylinderGeometry(0.13, 0.13, 0.85, 10).rotateZ(Math.PI / 2).rotateY(yaw + r).translate(p.x, 0.14, p.z));
  }
}

/** A clay water pot (matka), lathe-turned. */
export function matka(gb, x, z, s = 1, y = 0) {
  gb.B.add('pot', lathe([[0.02, 0], [0.12, 0.02], [0.2, 0.12], [0.23, 0.24], [0.19, 0.36], [0.1, 0.43], [0.09, 0.47], [0.115, 0.5]].map(([r, h]) => [r * s, h * s]), 12).translate(x, y, z), 'keep');
}

/** A filled burlap sack, slumped. */
export function sack(gb, x, z, yaw = 0, s = 1, y = 0) {
  const g = new THREE.SphereGeometry(0.3 * s, 10, 8).scale(1, 1.25, 0.8);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const yy = p.getY(i); if (yy < -0.15 * s) p.setY(i, -0.15 * s - (yy + 0.15 * s) * 0.2); }
  g.computeVertexNormals();
  gb.B.add('burlap', xf(g, { x, y: y + 0.2 * s, z, ry: yaw }));
  gb.B.add('rope', xf(new THREE.TorusGeometry(0.1 * s, 0.025 * s, 5, 10).rotateX(Math.PI / 2), { x, y: y + 0.52 * s, z, ry: yaw }));
}

/** A pile of firewood logs. */
export function woodpile(gb, x, z, yaw = 0) {
  const at = placer(x, z, yaw);
  let k = 0;
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++, k++) {
    const p = at(-0.45 + i * 0.3 + row * 0.15, 0.09 + row * 0.16, 0);
    gb.B.add('woodDark', new THREE.CylinderGeometry(0.08, 0.09, 1.1 + (k % 3) * 0.1, 7).rotateX(Math.PI / 2).rotateY(yaw + (k % 2 - 0.5) * 0.1).translate(p.x, p.y, p.z));
  }
}

/** A charpai: a rope-strung wooden bed (also a step up: 0.4 m). */
export function charpai(gb, x, z, yaw = 0, y = 0, collide = true) {
  const at = placer(x, z, yaw);
  for (const [lx, lz] of [[-0.42, -0.9], [0.42, -0.9], [-0.42, 0.9], [0.42, 0.9]]) {
    const p = at(lx, 0, lz);
    gb.B.add('wood', lathe([[0.05, 0], [0.06, 0.08], [0.04, 0.2], [0.055, 0.3], [0.045, 0.4]], 8).translate(p.x, y, p.z), 'keep');
  }
  for (const s of [-1, 1]) {
    bar(gb, 'wood', at(s * 0.42, y + 0.36, -0.95), at(s * 0.42, y + 0.36, 0.95), 0.06);
    bar(gb, 'wood', at(-0.45, y + 0.36, s * 0.9), at(0.45, y + 0.36, s * 0.9), 0.06);
  }
  gb.B.add('rope', box(0.8, 0.02, 1.76).rotateY(yaw).translate(x, y + 0.36, z));
  if (collide) gb.col.addBox(x, z, 0.47, 0.97, y, y + 0.4, yaw, { surface: 'wood' });
}

/** A low heap of straw/fodder. */
export function hay(gb, x, z, s = 1) {
  const g = new THREE.ConeGeometry(0.7 * s, 0.55 * s, 9, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.sin(i * 1.7) * 0.04);
  g.computeVertexNormals();
  gb.B.add('hay', g.translate(x, 0.27 * s, z));
}

/** A cooking pot hung from a tripod over a fire. */
export function tripodPot(gb, x, z) {
  const top = V3(x, 1.25, z);
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.3; bar(gb, 'woodDark', V3(x + Math.cos(a) * 0.75, 0, z + Math.sin(a) * 0.75), top, 0.035, true); }
  bar(gb, 'iron', top, V3(x, 0.72, z), 0.008);
  gb.B.add('iron', lathe([[0.02, 0], [0.16, 0.02], [0.2, 0.1], [0.19, 0.2], [0.16, 0.25], [0.17, 0.27]], 12).translate(x, 0.45, z), 'keep');
  // logs crossed in the fire
  for (let i = 0; i < 4; i++) { const a = i * 0.8; gb.B.add('woodDark', new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6).rotateZ(Math.PI / 2 - 0.25).rotateY(a).translate(x, 0.12, z)); }
}

/** A hitching rail with a rope. */
export function hitchRail(gb, x0, z0, x1, z1) {
  bar(gb, 'woodDark', V3(x0, 0, z0), V3(x0, 0.95, z0), 0.07);
  bar(gb, 'woodDark', V3(x1, 0, z1), V3(x1, 0.95, z1), 0.07);
  bar(gb, 'woodDark', V3(x0, 0.9, z0), V3(x1, 0.9, z1), 0.06, true);
}
