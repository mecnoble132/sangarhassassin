// The guard's body: layered robe, turban, veiled face, spear; procedural walk, fight and takedown poses;
// the sign over his head. No senses and no decisions: ai/guard-brain.js drives it for guards, people.js
// for townsfolk and story people (AAA-ROADMAP.md D3, K3). A skinned body (Phase 5) answers the same calls:
// setLocomotion, setStance, play, lookAt, aim.
import * as THREE from 'three';
import { headMaterials, headTints, faceFor, neckSkin } from '../heads.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeStatic } from '../merge.js';
import { matFromSet, shared, sharedNail, skinShading, ownCopy, untextured, withColour as withTint, OLD as OLD_MATS } from '../render/materials.js';
import { tintOver, towardDye } from '../data/palette.js';
import { wrapLight } from '../shading.js';
import { rigidSkin, registerPerson, familyColours } from '../rigidskin.js';

// ?body=parts: people as separate parts, as before the merge (for comparing; AAA-ROADMAP.md flags)
const PARTS_BODY = typeof location !== 'undefined' && new URLSearchParams(location.search).get('body') === 'parts';
import { clamp, lerp, smoothstep, damp, dampAngle, angleDiff, noise1, noise2 } from '../utils.js';
import { SkinnedHand } from '../handmesh.js';
import { EYES, EYE_R, eyeTexture, cleanFace } from '../headmesh.js';
import { OCCLUDER_LAYER } from '../lighting.js';

const DEG = Math.PI / 180;

// the guards' painted eye: one texture for all of them
let EYE_MAP = null;
export function eyeMap() {
  if (!EYE_MAP) { EYE_MAP = new THREE.CanvasTexture(eyeTexture()); EYE_MAP.colorSpace = THREE.SRGBColorSpace; }
  return EYE_MAP;
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion();
const _ax = new THREE.Vector3(1, 0, 0), _ay = new THREE.Vector3(0, 1, 0), _az = new THREE.Vector3(0, 0, 1);
const _piv = new THREE.Vector3(), _off = new THREE.Vector3();
const _hq = new THREE.Quaternion(), _tq = new THREE.Quaternion(), _te = new THREE.Euler(), _hf = new THREE.Vector3();
// the spear's orientation each frame (animate): reused, nothing is allocated per frame
const _spHand = new THREE.Quaternion(), _spUp = new THREE.Quaternion(), _spLevel = new THREE.Quaternion(), _spE = new THREE.Euler();
const SPEAR_GRIP = [0.017, -0.077, 0.0];

function tube(profile, segs, folds = 0, seed = 0, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (folds) {
      const a = Math.atan2(z, x);
      const f = 1 + folds * (Math.sin(a * 6 + y * 55 + seed) * 0.5 + noise2(a * 1.5 + seed, y * 18, 4) * 0.7);
      x *= f; z *= f;
    }
    p.setXYZ(i, x * sx, y, z * sz);
    uv.setXY(i, uv.getX(i) * 0.9, y);
  }
  g.computeVertexNormals();
  return g;
}
function mesh(g, m, parent, pos, rot, scl) {
  const o = new THREE.Mesh(g, m);
  if (pos) o.position.set(...pos);
  if (rot) o.rotation.set(...rot);
  if (scl) o.scale.set(...scl);
  o.castShadow = true; o.receiveShadow = true;
  parent.add(o);
  return o;
}
function group(parent, pos) { const g = new THREE.Group(); if (pos) g.position.set(...pos); parent.add(g); return g; }

/** The guard's spear into `spear` (shaft up, grip at the origin); returns the tassel that swings. */
export function buildSpear(spear, M) {
  mesh(new THREE.CylinderGeometry(0.016, 0.018, 2.3, 8).translate(0, 0.2, 0), M.wood, spear);
  mesh(new THREE.CylinderGeometry(0.02, 0.014, 0.12, 8).translate(0, -0.99, 0), M.steel, spear);
  for (const y of [-0.2, 0.25, 1.25]) mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.035, 8).translate(0, y, 0), M.brass, spear);
  const bladeG = new THREE.LatheGeometry([[0.0, 0], [0.022, 0.02], [0.03, 0.06], [0.026, 0.14], [0.012, 0.24], [0.0, 0.3]].map(([r, y]) => new THREE.Vector2(r, y)), 4);
  bladeG.scale(1.6, 1, 0.25);
  mesh(bladeG, M.steel, spear, [0, 1.38, 0]);
  mesh(new THREE.CylinderGeometry(0.019, 0.024, 0.1, 8), M.brass, spear, [0, 1.34, 0]);
  const tassel = group(spear, [0, 1.3, 0]);
  mesh(new THREE.ConeGeometry(0.045, 0.16, 10, 1, true).translate(0, -0.08, 0), M.tassel, tassel, null, [Math.PI, 0, 0]);
  return tassel;
}

// opts.outfit (all optional; the defaults are the courtyard guard):
//   { armour, shield, sword, spear, turban, coat: booleans; scarf: colour of a head scarf (dupatta)
//             instead of a turban; longSkirt: robe down to the feet }
//   colors: { robe, coat, turban, veil, trousers, shoe } to recolour the clothes
// people.js uses this to dress the same sculpted body as Nur, Lakshmi Bai and the gate guard.
/** The round leather shield worn on the back, its rim on `shield`'s origin, bulging to -z (both bodies). */
export function buildShield(shield, M) {
    const sg = new THREE.SphereGeometry(0.5, 24, 8, 0, Math.PI * 2, 0, 0.62);
    sg.rotateX(-Math.PI / 2);
    sg.translate(0, 0, 0.5 * Math.cos(0.62));
    sg.scale(1, 1, 0.75);
    mesh(sg, M.leather, shield);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; mesh(new THREE.SphereGeometry(0.028, 8, 6), M.brass, shield, [Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.068], null, [1, 1, 0.55]); }
    mesh(new THREE.SphereGeometry(0.04, 10, 6), M.brass, shield, [0, 0, -0.075], null, [1, 1, 0.5]);
    mesh(new THREE.TorusGeometry(0.29, 0.013, 6, 32), M.brass, shield, [0, 0, -0.002]);
}

/** The talwar in its scabbard at the left hip, hilt forward; `hips` is the old guard's hips (both bodies). */
export function buildSword(hips, M) {
      const pts = [[0.236, -0.02, 0.105], [0.252, -0.19, -0.05], [0.262, -0.35, -0.23], [0.262, -0.45, -0.39]].map((p) => new THREE.Vector3(...p));
      const curve = new THREE.CatmullRomCurve3(pts);
      const sg = new THREE.TubeGeometry(curve, 24, 0.017, 8, false);
      const p = sg.attributes.position;
      for (let i = 0; i < p.count; i++) p.setX(i, 0.25 + (p.getX(i) - 0.25) * 0.5); // flat blade-shaped scabbard
      sg.computeVertexNormals();
      mesh(sg, M.scabbard, hips);
      const tip = pts[3], tdir = new THREE.Vector3().subVectors(pts[3], pts[2]).normalize();
      const chape = mesh(new THREE.ConeGeometry(0.016, 0.06, 8), M.brass, hips, [tip.x, tip.y, tip.z]);
      chape.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tdir); chape.scale.set(1, 1, 0.55);
      const dir = new THREE.Vector3().subVectors(pts[0], pts[1]).normalize();
      const up = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const at = (d) => pts[0].clone().addScaledVector(dir, d);
      const put = (g, m, d, scl) => { const o = mesh(g, m, hips, at(d).toArray()); o.quaternion.copy(up); if (scl) o.scale.set(...scl); return o; };
      put(new THREE.CylinderGeometry(0.019, 0.019, 0.035, 10), M.brass, -0.01, [1, 1, 0.6]);  // locket
      put(new THREE.BoxGeometry(0.1, 0.012, 0.016), M.brass, 0.012);                        // quillons
      put(new THREE.CylinderGeometry(0.0115, 0.0125, 0.09, 8), M.leather, 0.06);            // grip
      put(new THREE.CylinderGeometry(0.03, 0.026, 0.008, 14), M.brass, 0.108);              // disc pommel
      put(new THREE.SphereGeometry(0.009, 8, 6), M.brass, 0.118);
}

/** The katar's brass hilt standing out of the sash (both bodies). */
export function buildDagger(dag, M) {
      mesh(new THREE.BoxGeometry(0.06, 0.012, 0.012), M.brass, dag, [0, 0.07, 0]);
      for (const x of [-0.025, 0.025]) mesh(new THREE.BoxGeometry(0.01, 0.1, 0.012), M.brass, dag, [x, 0.04, 0]);
}

export class GuardBody {
  // opts: outfit, colors, light, face (see above); indicator: the "?" / "!" sign; cone: { range, fov }, the
  // debug vision cone. Story people (people.js) take neither.
  constructor(scene, T, S, opts = {}) {
    this.scene = scene; this.S = S;
    this.make(T, S, opts);
    scene.add(this.root);
    if (opts.indicator) this.buildIndicator();
    if (opts.cone) this.buildCone(opts.cone);
    this.reset();
  }

  /** The model itself: materials, meshes, `this.root`. The skinned body (skinned-body.js) makes its own. */
  make(T, S, opts) {
    this.light = !!opts.light; // lighter sculpts and shadows (people.js)
    this.faceSeed = opts.face ?? JSON.stringify(opts.colors ?? {}); // whose face (heads.js faceFor)
    this.outfit = { armour: true, shield: true, sword: true, spear: true, turban: true, coat: true, scarf: null, longSkirt: false, ...opts.outfit };
    // Materials come from the registry (render/materials.js): people with the same clothes share them, and
    // nothing here changes a material once it is made. So the colours are worked out first: the courtyard
    // guard's, then the outfit's (opts.colors); cloth leans towards the dyes (data/palette.js) and wraps the
    // light softly (shading.js); skin colours are the albedo the skin texture is tinted to (as Azar's hands).
    const C = {
      robe: 0xe9dfcc, coat: 0x7c2c24, turban: 0xd88d2a, turbanWrap: 0xd88d2a, veil: 0x56607e, trousers: 0xd8d0c0,
      face: 0xb3866c, hand: 0xc0947a, skin: 0xb08268, scabbard: 0x3a1c16, leather: 0x8a5a44, shoe: 0x8a3a2a,
    };
    for (const [k, v] of Object.entries(opts.colors ?? {})) {
      if (k in C) C[k] = v;
      if (k === 'turban') C.turbanWrap = v;
    }
    // story people (light) are drawn in a softer, painted style: matte skin without pores, eyes that read as
    // dark glints rather than a bright stare (the end of the head cloth covers the lower face; see people.js)
    const L = this.light;
    const cloth = (k, o) => wrapLight(matFromSet(T.clothPlain, { color: towardDye(C[k], 0.4), ...o }), 0.25);
    const skinMat = (color, normalScale, roughness) => skinShading(matFromSet(T.skin, {
      color: tintOver(color, T.skin), normalScale: L ? 0.12 : normalScale, vertexColors: true, roughness: L ? 0.9 : roughness }));
    const M = this.mats = {
      robe: cloth('robe', { normalScale: 1.2, span: 0.45, side: THREE.DoubleSide }),
      coat: cloth('coat', { normalScale: 1.4, span: 0.45, side: THREE.DoubleSide }),
      sash: wrapLight(matFromSet(T.clothStriped, { normalScale: 1.0, span: 0.35, side: THREE.DoubleSide }), 0.25),
      turban: cloth('turban', { normalScale: 1.6, span: 0.3, side: THREE.DoubleSide }),
      turbanWrap: cloth('turbanWrap', { normalScale: 1.8, span: 0.22, vertexColors: true }),
      face: skinMat(C.face, 0.5, 0.72),
      hand: skinMat(C.hand, 0.45, 0.8),
      nail: sharedNail(),
      scabbard: matFromSet(T.leather, { color: C.scabbard, normalScale: 1.0, span: 0.15 }),
      veil: cloth('veil', { normalScale: 1.3, span: 0.3, side: THREE.DoubleSide }),
      trousers: cloth('trousers', { normalScale: 1.2, span: 0.4 }),
      skin: matFromSet(T.skin, { color: tintOver(C.skin, T.skin), normalScale: 0.5 }),
      leather: matFromSet(T.leather, { color: C.leather, normalScale: 1.2, span: 0.2 }),
      shoe: matFromSet(T.leather, { color: C.shoe, normalScale: 0.8, span: 0.15 }),
      brass: matFromSet(T.brass, { metalness: 1, normalScale: 0.4 }),
      steel: matFromSet(T.iron, { metalness: 1, color: 0xd8d4d0, roughness: 0.55 }),
      wood: matFromSet(T.wood, { color: 0x5a4636, normalScale: 0.6, span: 0.6 }),
      eye: shared('guard eye' + (L ? ' light' : ''), () => {
        const m = new THREE.MeshStandardMaterial({ map: eyeMap(), roughness: L ? 0.4 : 0.12 });
        if (L) m.color.setRGB(0.5, 0.46, 0.42);
        return m;
      }),
      brow: shared('guard brow', () => untextured({ color: 0x140d09, roughness: 0.95 })),
      gem: shared('guard gem', () => untextured({ color: 0x8a0a14, roughness: 0.15, metalness: 0.1, emissive: 0x200000 })),
      tassel: shared('guard tassel', () => untextured({ color: 0x8c1a16, roughness: 0.9 })),
    };
    this.faceTone = new THREE.Color(C.face); // the painted heads keep their own tinting (heads.js)
    if (this.outfit.scarf != null) M.scarf = wrapLight(matFromSet(T.clothPlain, { color: towardDye(this.outfit.scarf, 0.4), normalScale: 1.3, span: 0.3, side: THREE.DoubleSide }), 0.25);
    this.build();
    mergeStatic(this.root);
    // tiny details (eyes, studs, bosses) don't need to cast shadows
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z);
      // light (story people): only the big, simple clothes cast shadows, not the sculpted head and hands
      const tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      o.castShadow = this.light ? r > 0.14 && tris < 6000 && !o.isSkinnedMesh : r > 0.035; o.receiveShadow = true;
    });
    // a few draw calls a person (rigidskin.js): rigid parts merged per material onto their joints, and the
    // cloth, leather and skin parts each sharing one material (their colours in vertex colours)
    const fam = (keys, base) => ({ mats: keys.map((k) => M[k]).filter(Boolean), base });
    // the skin family draws with the default face's material, everyone's own tone in vertex colours
    const families = [
      fam(['robe', 'coat', 'turban', 'turbanWrap', 'veil', 'trousers', 'scarf'],
        wrapLight(matFromSet(T.clothPlain, { normalScale: 1.4, span: 0.4, side: THREE.DoubleSide, vertexColors: true }), 0.25)),
      fam(['scabbard', 'leather', 'shoe'], matFromSet(T.leather, { normalScale: 1.1, span: 0.18, vertexColors: true })),
      // the striped sash keeps its own texture, but reads vertex colours (white) like the cloth: the same program
      fam(['sash'], wrapLight(matFromSet(T.clothStriped, { normalScale: 1.0, span: 0.35, side: THREE.DoubleSide, vertexColors: true }), 0.25)),
      fam(['face', 'skin'], OLD_MATS ? M.face : skinMat(0xb3866c, 0.5, 0.72)),
    ];
    if (!PARTS_BODY) {
      // the skirts are deformed every frame, so they aren't merged: they take the cloth family's material
      // with their colour in vertex colours of their own (their geometry is this guard's alone)
      const clothBase = families[0].base, clothMats = new Set(families[0].mats);
      for (const sk of OLD_MATS ? [] : this.skirts) {
        if (!clothMats.has(sk.m.material) || sk.m.material === clothBase) continue;
        familyColours(sk.g, sk.g, sk.m.material, clothBase);
        sk.m.material = clothBase;
      }
      rigidSkin(this.root, { exclude: [this.spear], families });
      if (this.spear) rigidSkin(this.spear, { families }); // on its own: it gets dropped (dropSpear)
    }
    registerPerson(this.root, { hands: this.arms.map((a) => a.sh.mesh) });
    this.root.traverse((o) => { if (o.isMesh) o.layers.enable(OCCLUDER_LAYER); });
    this.skirtRipple = true; // off for far people (people.js)
  }

  // ------------------------------------------------------------------ model
  build() {
    const M = this.mats, O = this.outfit;
    const root = this.root = new THREE.Group();
    const hips = this.hips = group(root, [0, 0.98, 0]);
    // pelvis (hidden) + trousers on legs
    mesh(new THREE.SphereGeometry(0.15, 12, 8), M.trousers, hips, [0, 0, 0], null, [1.1, 0.7, 0.8]);
    this.legs = [];
    for (const s of [1, -1]) { // +1 = guard's left (+x)
      const thigh = group(hips, [0.095 * s, -0.04, 0]);
      mesh(tube([[0.07, 0.02], [0.08, -0.05], [0.075, -0.2], [0.058, -0.42], [0.052, -0.46]], 12, 0.04, s), M.trousers, thigh);
      const knee = group(thigh, [0, -0.44, 0]);
      const shin = [];
      for (let y = 0.03; y >= -0.44; y -= 0.012) {
        const base = y > -0.1 ? lerp(0.053, 0.05, (0.03 - y) / 0.13) : y > -0.25 ? lerp(0.05, 0.044, (-0.1 - y) / 0.15) : lerp(0.044, 0.033, (-0.25 - y) / 0.19);
        shin.push([base * (1 + 0.13 * Math.max(0, Math.sin(y * 165 + s)) * smoothstep(-0.2, -0.36, y)), y]);
      }
      mesh(tube(shin, 14, 0.05, s * 3), M.trousers, knee);
      const ankle = group(knee, [0, -0.445, 0]);
      // jutti shoe with a curled toe
      const shoe = new THREE.Group(); ankle.add(shoe);
      const sole = new RoundedBoxGeometry(0.1, 0.07, 0.25, 2, 0.03);
      mesh(sole, M.shoe, shoe, [0, -0.045, 0.045]);
      const toe = new THREE.TorusGeometry(0.03, 0.012, 6, 10, Math.PI * 1.2);
      mesh(toe, M.shoe, shoe, [0, -0.02, 0.17], [0, Math.PI / 2, 0]);
      mesh(new THREE.SphereGeometry(0.008, 6, 4), M.brass, shoe, [0, 0.012, 0.19]);
      this.legs.push({ thigh, knee, ankle, s });
    }
    // torso
    const spine = this.spine = group(hips, [0, 0.12, 0]);
    const chest = this.chest = group(spine, [0, 0.16, 0]);
    mesh(tube([[0.15, -0.3], [0.165, -0.15], [0.18, 0.0], [0.195, 0.12], [0.2, 0.2], [0.17, 0.26], [0.09, 0.3], [0.06, 0.32]], 20, 0.02, 1, 1, 0.72), M.robe, chest);
    // sleeveless coat (open at the front -> layered look)
    const coatG = new THREE.LatheGeometry([[0.165, -0.3], [0.18, -0.15], [0.195, 0.0], [0.21, 0.12], [0.212, 0.18], [0.16, 0.24]].map(([r, y]) => new THREE.Vector2(r, y)), 20, 0.45, Math.PI * 2 - 0.9);
    coatG.scale(1, 1, 0.78);
    if (O.coat) mesh(coatG, M.coat, chest);
    // chahar-aina: a polished steel breastplate in a brass frame, held by leather straps over the shoulders
    const plate = (w, h, bend) => {
      const g = new RoundedBoxGeometry(w, h, 0.007, 2, 0.0055);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) - bend * x * x - 0.6 * y * y); }
      g.computeVertexNormals();
      return g;
    };
    if (O.armour) {
    const front = group(chest, [0, 0.06, 0.154]);
    front.rotation.x = -0.12;
    mesh(plate(0.165, 0.185, 2.4), M.steel, front, [0, 0, 0.002]);
    mesh(plate(0.183, 0.203, 2.4), M.brass, front, [0, 0, -0.003]);
    mesh(new THREE.SphereGeometry(0.02, 14, 8), M.brass, front, [0, 0, 0.006], null, [1, 1, 0.45]);
    mesh(new THREE.TorusGeometry(0.042, 0.0038, 6, 28), M.brass, front, [0, 0, 0.0065]);
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; mesh(new THREE.SphereGeometry(0.0055, 6, 4), M.brass, front, [Math.cos(a) * 0.068, Math.sin(a) * 0.075, 0.0], null, [1, 1, 0.6]); }
    for (const s of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([[0.07, 0.15, 0.152], [0.084, 0.24, 0.126], [0.09, 0.292, 0.02], [0.085, 0.245, -0.124], [0.075, 0.15, -0.145]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
      mesh(new THREE.TubeGeometry(c, 18, 0.0075, 5, false), M.leather, chest, null, null, [1, 1, 1]);
    }
    }
    // collar band
    mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 16), O.coat ? M.coat : M.robe, chest, [0, 0.29, 0.0], [Math.PI / 2, 0, 0], [1, 0.85, 1]);
    // sash (patka) at the waist + hanging front end + dagger
    mesh(tube([[0.168, -0.37], [0.18, -0.32], [0.178, -0.26], [0.165, -0.24]], 20, 0.06, 2, 1, 0.78), M.sash, chest);
    this.sashEnd = group(chest, [0.02, -0.33, 0.13]);
    mesh(new THREE.PlaneGeometry(0.13, 0.48, 1, 4).translate(0, -0.24, 0), M.sash, this.sashEnd);
    if (O.armour) buildDagger(group(chest, [-0.08, -0.27, 0.13]), M);
    // shield on the back
    if (O.shield) buildShield(group(chest, [0.0, -0.02, -0.15]), M);
    // neck + head: sculpted face, eyes and brows, draped veil and wrapped turban (see headmesh.js)
    const neck = this.neck = group(chest, [0, 0.29, 0.01]);
    // the head turns about the top of the spine (behind the jaw, at about the ear lobes), not about its
    // middle: `this.head` is that joint and is what the poses rotate; everything on the head hangs from
    // `this.headTop`, placed where the head's own origin was
    // the stylised Quaternius head (story people, heads.js) has a longer neck than the sculpted one: it sits
    // 2 cm lower, so less bare neck shows between jaw and collar
    const U = this.light && this.S.heads ? this.S.heads[O.beard === false ? 'female' : 'male'] : null;
    this.head = group(neck, [0, U ? 0.09 : 0.11, -0.005]);
    this.softNeck = !!U; // see spreadNeck()
    const head = this.headTop = group(this.head, [0, 0.05, 0.015]);
    const H = this.light ? this.S.peopleHead : this.S.guardHead;
    // a clean-shaven face is built once and shared (people.js dresses women and boys with it)
    const S = this.S;
    // story people (light) wear the stylised Quaternius head when it loaded (heads.js); the eyes are
    // painted into it, so they don't turn
    if (U) {
      // each person's own face, reshaped from their seed (heads.js faceFor)
      const sex = O.beard === false ? 'female' : 'male';
      const F = faceFor(S.heads, sex, this.faceSeed);
      // shared head materials, this person's colours in vertex colours of their own (render/materials.js)
      const tint = headTints(this.faceTone, F), hm = headMaterials(S.heads, sex, OLD_MATS ? tint : null);
      const withColour = OLD_MATS ? (g) => g : withTint; // ?mats=old: colours in the materials, as before
      // the head's skin is bound to two joints, head and neck, so the neck bends rather than leaving the
      // collar when the head pitches (heads.js neckSkin); bound in the rest pose
      let top = this.head; while (top.parent) top = top.parent;
      top.updateMatrixWorld(true);
      const skinned = (geo, mat) => {
        const sk = new THREE.SkinnedMesh(neckSkin(geo), mat);
        sk.userData.dynamic = true; sk.frustumCulled = false;
        head.add(sk); sk.updateMatrixWorld(true);
        sk.bind(new THREE.Skeleton([head, neck]), sk.matrixWorld);
      };
      skinned(withColour(neckSkin(F.skin), tint.skin), hm.skin);
      mesh(withColour(F.eyes, tint.eyes), hm.eyes, head);
      if (F.brows) mesh(withColour(F.brows, tint.hair), hm.brows, head);
      // the beard (first, when there is one) bends with the skin under it; the moustache is rigid
      F.hairGeo.forEach((g, i) => (i === 0 && F.beard > 0 ? skinned(withColour(neckSkin(g), tint.hair), hm.beard) : mesh(withColour(g, tint.hair), hm.beard, head)));
    } else {
      if (O.beard === false) S.cleanHead ??= cleanFace(H.head);
      mesh(O.beard === false ? S.cleanHead : H.head, M.face, head);
    }
    if (O.veil !== false) mesh(H.veil, M.veil, head);
    if (O.turban) mesh(H.turban, M.turbanWrap, head);
    if (O.scarf != null) this.buildScarf(head, chest);
    if (!U) for (const b of H.brows) mesh(b, M.brow, head);
    const eyeG = new THREE.SphereGeometry(EYE_R, 18, 12);
    this.eyes = U ? [] : EYES.map((e) => { const m = mesh(eyeG, M.eye, head, e); m.userData.dynamic = true; return m; });
    this.eyeYaw = 0; this.eyePitch = 0;
    if (O.turban) {
    const sar = group(head, [0, 0.1, 0.104]);
    sar.rotation.x = -0.25;
    mesh(new THREE.SphereGeometry(0.014, 10, 8), M.gem, sar);
    mesh(new THREE.TorusGeometry(0.019, 0.0035, 6, 14), M.brass, sar);
    mesh(new THREE.ConeGeometry(0.01, 0.11, 6), M.brass, sar, [0.0, 0.065, -0.012], [-0.3, 0, 0]);
    }
    // turban tail: a short cupped, tapering strip of the same cloth hanging down the back of the neck
    this.tail = group(head, [0.04, 0.07, -0.098]);
    const tg = new THREE.PlaneGeometry(0.07, 0.17, 4, 6).translate(0, -0.085, 0);
    const tp = tg.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const x = tp.getX(i), y = tp.getY(i), v = -y / 0.17, u = x / 0.035;
      tp.setX(i, x * (1 - 0.35 * v) + Math.sin(v * 5) * 0.004);
      tp.setZ(i, -0.012 * (1 - u * u) - 0.02 * v * v + Math.sin(v * 7 + u) * 0.003);
    }
    tg.computeVertexNormals();
    if (O.turban) mesh(tg, M.turban, this.tail, null, [0.06, 0, 0]);
    // arms
    this.arms = [];
    for (const s of [1, -1]) {
      const shoulder = group(chest, [0.205 * s, 0.2, -0.01]);
      mesh(new THREE.SphereGeometry(0.068, 12, 10), M.robe, shoulder, null, null, [1, 0.9, 0.9]);
      mesh(tube([[0.062, 0.02], [0.06, -0.1], [0.055, -0.28], [0.052, -0.31]], 14, 0.05, s * 9), M.robe, shoulder);
      const elbow = group(shoulder, [0, -0.3, 0]);
      mesh(new THREE.SphereGeometry(0.054, 10, 8), M.robe, elbow);
      // gathered sleeve with heavy folds along the forearm
      mesh(tube([[0.055, 0.02], [0.058, -0.05], [0.054, -0.12], [0.05, -0.2], [0.046, -0.24], [0.04, -0.26]], 14, 0.12, s * 4), M.robe, elbow);
      // dastana: steel forearm guard with brass edges
      if (O.armour) {
      const vam = new THREE.LatheGeometry([[0.058, -0.248], [0.064, -0.238], [0.067, -0.17], [0.073, -0.1], [0.075, -0.088]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
      vam.scale(1, 1, 0.92);
      mesh(vam, M.steel, elbow);
      for (const [y, r] of [[-0.245, 0.061], [-0.09, 0.075]]) mesh(new THREE.TorusGeometry(r, 0.0042, 5, 22), M.brass, elbow, [0, y, 0], [Math.PI / 2, 0, 0], [1, 0.92, 1]);
      }
      const wrist = group(elbow, [0, -0.265, 0]);
      const hand = group(wrist, [0, 0, 0]);
      // sculpted, skinned hand: fingers point down the arm, back of the hand faces out, thumb forwards
      const sh = new SkinnedHand(this.light ? this.S.peopleHand : this.S.guardHand, M.hand, M.nail);
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, s), new THREE.Vector3(0, -1, 0), new THREE.Vector3(s, 0, 0)));
      const sc = 1.07;
      sh.root.quaternion.copy(q); sh.root.scale.set(s > 0 ? -sc : sc, sc, sc); sh.root.position.set(0, 0.012, 0);
      hand.add(sh.root);
      sh.forearm.quaternion.copy(q); sh.forearm.scale.copy(sh.root.scale); sh.forearm.position.set(0, -0.253, 0);
      elbow.add(sh.forearm);
      sh.mesh.castShadow = true; sh.mesh.receiveShadow = true;
      if (s > 0) { const mir = group(root); mir.scale.x = -1; mir.add(sh.mesh); } else root.add(sh.mesh);
      this.arms.push({ shoulder, elbow, wrist, hand, s, sh });
    }
    // spear (held in right hand = s:-1 arm)
    const spear = this.spear = new THREE.Group();
    this.tassel = O.spear ? buildSpear(spear, M) : new THREE.Group();
    this.rightHand = this.arms[1].hand;
    this.rightHand.add(spear);
    spear.position.set(...SPEAR_GRIP);

    // talwar in a leather scabbard at the left hip, hilt forward
    if (O.sword) buildSword(hips, M);

    // robe skirts (deformed every frame by the legs)
    this.skirts = [];
    const addSkirt = (profile, mat, phiStart, phiLen, segs, scaleZ, parent) => {
      const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs, phiStart, phiLen);
      g.scale(1, 1, scaleZ);
      const base = Float32Array.from(g.attributes.position.array);
      const m = mesh(g, mat, parent);
      m.userData.dynamic = true;
      const sk = { g, base, m, ymin: Math.min(...profile.map((p) => p[1])), pleats: segs > 60 ? 18 : 11 };
      this.skirts.push(sk);
      return sk;
    };
    if (O.longSkirt) addSkirt([[0.165, 0.0], [0.19, -0.1], [0.23, -0.3], [0.275, -0.55], [0.32, -0.8], [0.345, -0.93], [0.34, -0.95]], M.robe, 0, Math.PI * 2, 96, 0.86, hips);
    else addSkirt([[0.165, 0.0], [0.19, -0.1], [0.225, -0.3], [0.265, -0.5], [0.305, -0.67], [0.32, -0.74], [0.315, -0.76]], M.robe, 0, Math.PI * 2, 96, 0.84, hips);
    if (O.coat) addSkirt([[0.178, 0.02], [0.2, -0.1], [0.235, -0.28], [0.27, -0.45], [0.285, -0.52], [0.28, -0.54]], M.coat, 0.45, Math.PI * 2 - 0.9, 44, 0.88, hips);
  }

  // A dupatta: a head scarf over the crown and sides of the head, falling over the shoulders and down
  // the back. Built from a lathe (the hood) plus a draped panel down the back.
  buildScarf(head, chest) {
    const M = this.mats;
    // fitted to the sculpted head (an ellipse, narrower side to side): a closed cap over the crown down to
    // the hairline, then the sides, open at the face, falling past the jaw onto the shoulders
    const V = (pts) => pts.map(([r, y]) => new THREE.Vector2(r, y));
    const fit = (g, gap) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const r = Math.hypot(x, z);
        let a = Math.atan2(x, z);
        if (gap) { const g0 = gap(y), base = 0.9; const u = (Math.abs(a) - base) / (Math.PI - base); a = Math.sign(a) * (g0 + u * (Math.PI - g0)); }
        const fold = 1 + 0.035 * Math.sin(a * 7 + y * 25) * clamp(-y / 0.1, 0, 1); // soft folds lower down
        p.setXYZ(i, Math.sin(a) * r * 0.88 * fold, y, Math.cos(a) * r * fold - 0.005);
      }
      g.computeVertexNormals();
      return g;
    };
    const cap = fit(new THREE.LatheGeometry(V([[0.0, 0.127], [0.045, 0.12], [0.076, 0.102], [0.094, 0.08], [0.103, 0.06], [0.108, 0.044]]), 28));
    const sides = fit(new THREE.LatheGeometry(V([[0.108, 0.05], [0.113, 0.02], [0.115, -0.02], [0.113, -0.06], [0.116, -0.1], [0.128, -0.14], [0.152, -0.18], [0.185, -0.21]]), 28, 0.9, Math.PI * 2 - 1.8),
      (y) => lerp(0.82, 1.25, clamp((0.05 - y) / 0.26, 0, 1)));
    mesh(cap, M.scarf, head);
    mesh(sides, M.scarf, head);
    // the long end down the back, from the shoulders to the waist
    const back = new THREE.PlaneGeometry(0.34, 0.62, 6, 8).translate(0, -0.31, 0);
    const bp = back.attributes.position;
    for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i); bp.setZ(i, -0.03 * Math.cos(x / 0.17 * 1.4) + Math.sin(y * 20 + x * 30) * 0.006); }
    back.computeVertexNormals();
    mesh(back, M.scarf, chest, [0, 0.26, -0.13], [0.06, 0, 0]);
    // a fold of the scarf over each shoulder
    for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), M.scarf, chest, [0.14 * s, 0.24, -0.02], [0, 0, -0.4 * s], [1, 0.45, 1.05]);
    // the front end, draped from the left shoulder across the chest to the right hip: a ribbon of cloth
    const path = new THREE.CatmullRomCurve3([[0.13, 0.27, 0.02], [0.1, 0.2, 0.13], [0.03, 0.08, 0.17], [-0.06, -0.06, 0.17], [-0.15, -0.2, 0.13], [-0.19, -0.42, 0.1]].map((a) => new THREE.Vector3(...a)));
    const N = 24, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = path.getPoint(u), tg = path.getTangent(u);
      const out = new THREE.Vector3(p.x * 0.4, 0, p.z).normalize();
      const side = new THREE.Vector3().crossVectors(tg, out).normalize();
      const w = 0.075 * (1 - 0.25 * u);
      for (const k of [-1, 1]) { const q = p.clone().addScaledVector(side, k * w).addScaledVector(out, 0.012 * (1 - k * k * 0.5) + Math.sin(u * 20 + k) * 0.004); pos.push(q.x, q.y, q.z); }
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const rib = new THREE.BufferGeometry();
    rib.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rib.setAttribute('uv', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? v * 4 : v * 4)).filter((_, i) => i % 3 !== 2), 2));
    rib.setIndex(idx);
    rib.computeVertexNormals();
    mesh(rib, M.scarf, chest);
  }

  buildIndicator() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    this.indCanvas = c;
    this.indTex = new THREE.CanvasTexture(c);
    this.indTex.colorSpace = THREE.SRGBColorSpace;
    const sm = new THREE.SpriteMaterial({ map: this.indTex, depthTest: false, transparent: true, fog: false });
    this.indicator = new THREE.Sprite(sm);
    this.indicator.scale.set(0.34, 0.34, 1);
    this.indicator.renderOrder = 20;
    this.indicator.userData.noAO = true;
    this.scene.add(this.indicator);
    this.indKey = '';
  }

  drawIndicator(st, a) {
    const key = st + Math.round(a * 20);
    if (key === this.indKey) return;
    this.indKey = key;
    const c = this.indCanvas, x = c.getContext('2d');
    x.clearRect(0, 0, 128, 128);
    if (st === 'calm' && a < 0.05 || st === 'down' || st === 'takedown') { this.indicator.visible = false; this.indTex.needsUpdate = true; return; }
    this.indicator.visible = true;
    const col = st === 'alert' ? '#e8352a' : st === 'suspicious' ? '#f2c230' : '#d8d0b8';
    x.lineWidth = 10;
    x.strokeStyle = 'rgba(0,0,0,0.45)';
    x.beginPath(); x.arc(64, 64, 50, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = col;
    x.beginPath(); x.arc(64, 64, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(a, 0, 1)); x.stroke();
    x.fillStyle = col;
    x.font = 'bold 70px Georgia, serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(st === 'alert' ? '!' : '?', 64, 68);
    this.indTex.needsUpdate = true;
  }

  buildCone({ range, fov }) {
    const g = new THREE.CircleGeometry(range, 32, -Math.PI / 2 - fov, fov * 2);
    g.rotateX(-Math.PI / 2);
    // fade alpha with distance through vertex colours
    const p = g.attributes.position;
    const cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getZ(i)); const k = 1 - d / range; cols[i * 3] = cols[i * 3 + 1] = cols[i * 3 + 2] = k; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const m = new THREE.MeshBasicMaterial({ color: 0x66ff66, transparent: true, opacity: 0.18, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending, fog: false });
    this.cone = new THREE.Mesh(g, m);
    this.cone.visible = false;
    this.cone.userData.noAO = true;
    this.cone.renderOrder = 4;
    this.scene.add(this.cone);
  }

  // ------------------------------------------------------------------ state
  // The motion state (where he is, how fast, which way he looks) lives here: the driver (ai/guard-brain.js
  // or people.js) writes it, animate() reads it.
  reset() {
    this.pos = new THREE.Vector3();
    this.yaw = 0; this.speed = 0; this.phase = 0; this.turnRate = 0;
    this.headYaw = 0; this.headPitch = 0;
    this.alertPose = 0;
    this.takedownT = 0;
    this.stance = 'calm';
    this.action = 'ready'; this.actionT = 0; this.actionDur = 1;
    this.blow = { pose: 0, thrust: 0, reel: 0, swing: 0, coil: 0 }; // the smoothed fight pose
    this.spearDropped = false;
    if (this.spear.parent !== this.rightHand) { this.rightHand.add(this.spear); this.spear.position.set(...SPEAR_GRIP); }
    this.spearFall = null;
    this.root.rotation.set(0, this.yaw, 0);
    this.indKey = '';
    this.flash = 0;             // the red flash of a blow, fading
    this.hopY = 0; this.hopV = 0; // knocked up off his feet a little
    this.setFlash(0);
  }

  // ------------------------------------------------------------------ what the driver asks of the body
  /**
   * Speed (m/s) and turn rate (rad/s) this frame; `stride` is the length of one step. Advances the walk
   * cycle and returns true when a foot comes down.
   */
  setLocomotion(speed, turnRate, dt, stride) {
    this.speed = speed; this.turnRate = turnRate;
    // stepping in place while turning
    const stepSpeed = Math.max(speed, Math.abs(turnRate) * 0.25);
    const prev = this.phase;
    this.phase += stepSpeed * dt / stride * Math.PI;
    return Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI) && stepSpeed > 0.15;
  }

  /** 'calm' | 'alert' | 'fight' | 'down' (held in a takedown, falling or lying: `takedownT` says how far). */
  setStance(s) { this.stance = s; }

  /**
   * The action being done this frame: 'ready' (none), 'jab.windup' | 'jab.thrust' | 'jab.recover' | the same
   * for 'sweep', 'flinch', 'back', or 'drum'; `t` s into it, of `dur`. 'hit' is a one-off: a blow lands
   * (`reel` 0…1, `lift` m/s up). 'steady' drops the spear work (and the stagger too with `reel`).
   */
  play(action, { t = 0, dur = 1, reel, lift = 0 } = {}) {
    if (action === 'hit') {
      this.blow.reel = reel;
      this.flash = 1;
      if (lift > 0 && this.hopY < 0.05) this.hopV = lift;
      return;
    }
    if (action === 'steady') {
      Object.assign(this.blow, { thrust: 0, swing: 0, coil: 0 });
      if (reel) this.blow.reel = 0;
      this.action = 'ready'; this.actionT = 0;
      return;
    }
    this.action = action; this.actionT = t; this.actionDur = dur;
  }

  /**
   * Turn the head towards `p` (or to `idle` radians off the body with no target), no further than `limit`.
   * Returns where the head is wanted (the eyes lead it there).
   */
  lookAt(p, { idle = 0, rate = 4, limit = 1.25, dt = 0 } = {}) {
    let want = idle;
    if (p) want = angleDiff(this.yaw, Math.atan2(p.x - this.pos.x, p.z - this.pos.z));
    want = clamp(want, -limit, limit);
    this.wantHead = want;
    this.headYaw = dampAngle(this.headYaw, want, rate, dt);
    return want;
  }

  /**
   * Tint him red by `k` (0…1): every lit material of his gets a red glow. His materials are shared with other
   * people (render/materials.js), so while he glows his meshes draw with copies of his own (made at the first
   * blow, same shader programs) and go back to the shared ones when the glow has faded.
   */
  setFlash(k) {
    if (k <= 0 && !this.flashShown) return;
    if (!this.flashMats) { // gathered at the first blow, once the whole body (head, spear) is built
      if (!this.root) return;
      const copies = new Map();
      this.flashMats = [];
      this.root.traverse((o) => {
        const m = o.material;
        if (!m || Array.isArray(m) || !m.emissive || o === this.cone) return;
        if (!copies.has(m)) copies.set(m, { m: ownCopy(m), base: m.emissive.clone() });
        this.flashMats.push({ o, shared: m, own: copies.get(m).m });
      });
      this.flashCopies = [...copies.values()];
    }
    for (const f of this.flashMats) f.o.material = k > 0 ? f.own : f.shared;
    for (const { m, base } of this.flashCopies) m.emissive.setRGB(base.r + 0.3 * k, base.g, base.b);
    this.flashShown = k;
  }

  /** The fight pose: spear drawn back, thrust out, a stagger, or doubled over reeling. Smoothed. */
  fightAnim(dt) {
    const F = this.blow;
    const on = this.stance === 'fight';
    F.pose = damp(F.pose, on ? 1 : 0, 6, dt);
    const [kind, ph = kind] = this.action.split('.'), T = this.actionT, D = this.actionDur;
    const sweep = kind === 'sweep';
    const back = on && !sweep && ph === 'windup' ? smoothstep(0, D, T) : 0;
    const out = on && !sweep && ph === 'thrust' ? 1 : on && !sweep && ph === 'recover' ? 1 - smoothstep(0, D, T) : 0;
    F.thrust = damp(F.thrust, out - back * 0.8, ph === 'thrust' ? 30 : 9, dt);
    // the sweep: coiled (spear pulled round over his right shoulder, body turned away), then swung hard
    // round across the front to his left, then slowly back. `swing` is the spear's turn off his facing.
    let coil = 0, swing = 0;
    if (on && sweep) {
      if (ph === 'windup') { coil = smoothstep(0, D * 0.8, T); swing = -1.3 * coil; }
      else if (ph === 'thrust') { const k = smoothstep(0, D, T); coil = 1 - k; swing = lerp(-1.3, 1.35, k); }
      else if (ph === 'recover') { const k = smoothstep(0, D, T); swing = lerp(1.35, 0, k); }
    }
    F.coil = damp(F.coil, coil, 14, dt);
    F.swing = damp(F.swing, swing, ph === 'thrust' && sweep ? 40 : 10, dt);
    // the red flash fades; knocked up off his feet, he comes back down
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.setFlash(this.flash);
    this.hopV -= 20 * dt;
    this.hopY = Math.max(0, this.hopY + this.hopV * dt);
    if (this.hopY === 0 && this.hopV < 0) this.hopV = 0;
    F.reel = Math.max(0, F.reel - dt * 3.5);
  }

  forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  /**
   * Heads skinned to two joints (heads.js neckSkin) look down the way a real neck does: mostly from its
   * base, the whole neck tilting forward, not by folding at the top. The poses here were written for the
   * sculpted head and put almost all the pitch on the head joint, so after a pose is set, most of the
   * head's pitch is handed to the neck joint. The head ends up facing the same way. Call once per frame,
   * after the last change to head.rotation (people.js Npc.update does).
   */
  spreadNeck() {
    if (!this.softNeck) return;
    const h = this.head.rotation, n = this.neck.rotation, k = 0.7;
    n.x += h.x * k; h.x *= 1 - k;
  }

  eyePos() { const p = new THREE.Vector3(); this.headTop.getWorldPosition(p); p.y += 0.02; return p; }

  dropSpear() {
    this.spearDropped = true;
    const wp = new THREE.Vector3(), wq = new THREE.Quaternion();
    this.spear.getWorldPosition(wp); this.spear.getWorldQuaternion(wq);
    this.scene.attach(this.spear);
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const p1 = new THREE.Vector3(this.pos.x, 0.03, this.pos.z).addScaledVector(side, -0.7).addScaledVector(this.forward(), 0.4);
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, this.yaw + 0.5, 0, 'YXZ'));
    this.spearFall = { t: 0, p0: wp.clone(), p1, q0: wq.clone(), q1 };
  }

  /** The dropped spear falling to the ground; returns where it lands on the frame it does, else null. */
  updateSpearFall(dt) {
    const s = this.spearFall;
    if (!s) return null;
    s.t = Math.min(1, s.t + dt * 1.6);
    const e = s.t * s.t;
    this.spear.position.lerpVectors(s.p0, s.p1, e);
    this.spear.quaternion.slerpQuaternions(s.q0, s.q1, Math.min(1, s.t * 1.2));
    if (s.t >= 1 && !s.sounded) { s.sounded = true; return s.p1; }
    return null;
  }

  // ------------------------------------------------------------------ animation
  animate(dt, t) {
    const ph = this.phase;
    const sp = this.speed;
    const f = clamp(sp / 1.25, 0, 2.2);
    const run = clamp((sp - 1.6) / 1.6, 0, 1);
    // leg swing matched to the stride length (leg ~0.94 m), so the planted foot doesn't skate
    const strideLen = run > 0.01 ? lerp(0.68, 1.15, run) : 0.68;
    const stride = Math.asin(strideLen / 1.88) * Math.min(1, Math.max(f, Math.abs(this.turnRate) * 0.15));
    const idle = 1 - Math.min(1, f * 2);
    this.fightAnim(dt);
    const FT = this.blow, hunch = 0, recoil = FT.reel;
    const A = this.alertPose;
    const breathe = Math.sin(t * 1.6) * 0.008;

    this.root.position.copy(this.pos);
    this.root.position.y += this.hopY; // knocked up off his feet by a blow
    this.root.rotation.set(0, this.yaw, 0);

    // legs
    this.legs.forEach((L, i) => {
      const p = ph + (i === 0 ? 0 : Math.PI);
      const thigh = -Math.sin(p) * stride;
      const knee = 0.06 + Math.max(0, Math.sin(p + 1.3)) * stride * 1.9;
      L.thigh.rotation.set(thigh, 0, L.s * 0.02);
      L.knee.rotation.set(knee, 0, 0);
      // heel strike (toe up) as the leg swings forward, toe-off behind
      const ankle = -(thigh + knee) * 0.6 - Math.max(0, Math.sin(p + 0.4)) * stride * 0.35 + Math.max(0, -Math.sin(p - 0.3)) * stride * 0.55;
      L.ankle.rotation.set(ankle, 0, 0);
      L.thighA = thigh; L.kneeA = knee;
    });
    const bob = -Math.abs(Math.cos(ph)) * 0.022 * Math.min(1, f) - run * 0.04;
    // standing: slow weight shifts from foot to foot
    const shift = Math.sin(t * 0.45) * idle;
    this.hips.position.set(Math.sin(ph) * 0.018 * Math.min(1, f) + shift * 0.014, 0.98 + bob + 0.015 * Math.min(1, f) - Math.abs(shift) * 0.004, 0);
    this.hips.rotation.set(0, Math.sin(ph) * 0.07 * Math.min(1, f), Math.sin(ph) * 0.03 * Math.min(1, f) - shift * 0.025);
    this.spine.rotation.set(0.04 + run * 0.15 + A * 0.08, -Math.sin(ph) * 0.05 * f, -Math.sin(ph) * 0.02 * Math.min(1, f));
    this.chest.rotation.set(breathe * 2 - A * 0.02, -Math.sin(ph) * 0.06 * f, shift * 0.03);
    this.chest.scale.set(1 + breathe * 0.5, 1, 1 + breathe);
    this.neck.rotation.set(-0.04 - run * 0.1, this.headYaw * 0.55, 0);
    this.head.rotation.set(this.headPitch, this.headYaw * 0.45, Math.sin(t * 0.7) * 0.02);

    // arms: left swings, right carries the spear
    const [armL, armR] = this.arms; // s=+1 (left), s=-1 (right)
    const swing = Math.sin(ph) * (0.32 + run * 0.4) * Math.min(1, f);
    armL.shoulder.rotation.set(swing - A * 0.4, 0, 0.12 + run * 0.1);
    armL.elbow.rotation.set(-0.25 - run * 0.9 - A * 0.6, 0, 0);
    armL.wrist.rotation.set(-0.1, 0, 0);
    armR.shoulder.rotation.set(lerp(-0.35 - swing * 0.15, -1.15, A), lerp(0.0, 0.35, A), lerp(-0.12, -0.25, A));
    armR.elbow.rotation.set(lerp(-1.15, -0.55, A), lerp(0, 0.2, A), 0);
    armR.wrist.rotation.set(0, 0, 0);
    // fighting: the spear drawn back (thrust < 0) and jabbed forward (> 0) from the shoulder and the hips;
    // a blow rocks him back, head snapping away
    if (FT.pose > 0.01 || FT.reel > 0.01) {
      const th = FT.thrust * FT.pose;
      armR.shoulder.rotation.x += -th * 0.3;
      armR.elbow.rotation.x = lerp(armR.elbow.rotation.x, th > 0 ? -0.08 : -1.5, Math.abs(th));
      armL.shoulder.rotation.x += -th * 0.25;
      this.spine.rotation.x += th * 0.14 - recoil * 0.22 + hunch * 0.42;
      this.spine.rotation.y += -th * 0.3;
      this.chest.rotation.y += -th * 0.2;
      this.neck.rotation.x += hunch * 0.3 - recoil * 0.25;
      this.head.rotation.y += recoil * 0.25 * Math.sin(this.phase * 7 + 1);
      this.head.rotation.x += hunch * 0.25;
      this.head.rotation.z += hunch * Math.sin(t * 2.3) * 0.12;
      this.hips.position.y -= hunch * 0.07;
      for (const L of this.legs) { L.thigh.rotation.x -= hunch * 0.25; L.knee.rotation.x += hunch * 0.45; L.ankle.rotation.x -= hunch * 0.2; }
      // the sweep: the body turns with the spear, the right arm raised high while coiled
      this.spine.rotation.y += FT.swing * 0.35 * FT.pose;
      this.chest.rotation.y += FT.swing * 0.25 * FT.pose;
      armR.shoulder.rotation.x -= FT.coil * 0.55;
      armR.shoulder.rotation.z -= FT.coil * 0.35;
      this.hips.position.y -= FT.coil * 0.05;
      for (const L of this.legs) { L.knee.rotation.x += FT.coil * 0.25; L.thigh.rotation.x -= FT.coil * 0.12; }
      const lunge = Math.max(0, th) * 0.22 - recoil * 0.12;
      this.root.position.x += Math.sin(this.yaw) * lunge;
      this.root.position.z += Math.cos(this.yaw) * lunge;
    }

    // at the alarm drum (an errand, bazaar-alarm.js): the left fist beats it, hard and fast
    if (this.action === 'drum') {
      const b = Math.max(0, Math.sin(t * 16.5)); // ~2.6 beats a second, like the drum's booms
      armL.shoulder.rotation.set(-0.75 - b * 0.55, 0.25, 0.25);
      armL.elbow.rotation.set(-1.35 + b * 0.75, 0, 0);
      this.spine.rotation.x += 0.18;
      this.neck.rotation.x += 0.15;
    }

    // hands: right grips the spear, left hangs loosely (tightens when alert)
    armR.sh.pose([0.86, 0.9, 0.93, 0.96], { abd: 0.05, opp: 0.8, curl: 0.55 }, 0.4);
    const lc = lerp(0.3, 0.75, A) + Math.sin(t * 0.6) * 0.03;
    armL.sh.pose([lc, lc + 0.06, lc + 0.1, lc + 0.15], { abd: 0.15, opp: 0.35 + A * 0.4, curl: 0.25 + A * 0.4 }, 0.7);
    // eyes lead the head towards what he is looking at, with small darting movements
    const eyeWant = clamp(((this.wantHead ?? 0) - this.headYaw) * 0.8, -0.45, 0.45) + noise1(t * 0.9, 3) * 0.12;
    this.eyeYaw = damp(this.eyeYaw, eyeWant, 14, dt);
    this.eyePitch = damp(this.eyePitch, noise1(t * 0.6, 7) * 0.06, 8, dt);
    for (const e of this.eyes) e.rotation.set(this.eyePitch, this.eyeYaw, 0);

    // takedown / downed overrides
    if (this.stance === 'down') this.applyTakedownPose(t);

    // sash end and turban tail swing
    const sway = -this.speed * 0.12 - this.turnRate * 0.05;
    this.sashEnd.rotation.set(clamp(-0.05 + Math.sin(ph) * 0.12 * Math.min(1, f) + sway * 0.6, -0.9, 0.5), 0, Math.sin(t * 1.3) * 0.04);
    // the turban tail hangs under gravity whatever the head does (it would stick out like a plank when he
    // drops his chin); once he's lying down it just lies along him
    _tq.setFromEuler(_te.set(0.1 + this.speed * 0.15 + Math.sin(t * 2.1) * 0.04, 0, this.turnRate * 0.08));
    this.head.getWorldQuaternion(_hq);
    _hf.set(0, 0, 1).applyQuaternion(_hq);
    const hy = _hf.x * _hf.x + _hf.z * _hf.z > 0.01 ? Math.atan2(_hf.x, _hf.z) : this.yaw;
    _qa.setFromAxisAngle(_ay, hy).multiply(_tq);
    _qa.premultiply(_hq.invert());
    const hang = this.stance === 'down' ? 1 - smoothstep(0.7, 0.88, this.takedownT) : 1;
    this.tail.quaternion.copy(_tq).slerp(_qa, hang);

    // spear orientation in world: upright (calm) -> levelled towards the target (alert)
    if (!this.spearDropped) {
      this.root.updateMatrixWorld(true);
      const handQ = this.rightHand.getWorldQuaternion(_spHand);
      const upright = _spUp.setFromEuler(_spE.set(0.12 + Math.sin(ph) * 0.03 * Math.min(1, f), this.yaw, 0.05, 'YXZ'));
      const level = _spLevel.setFromEuler(_spE.set(Math.PI / 2 - 0.1 - this.blow.coil * 0.35, this.yaw + this.headYaw * 0.3 + this.blow.swing, 0, 'YXZ'));
      const want = upright.slerp(level, A);
      this.spear.quaternion.copy(handQ.invert().multiply(want));
      this.spear.position.set(...SPEAR_GRIP);
      this.tassel.rotation.set(Math.sin(t * 3 + ph) * 0.15, 0, Math.sin(t * 2.3) * 0.1);
    }

    if (this.skirtRipple) this.deformSkirts(t);
  }

  // Phases of the timeline k: grab 0-0.1, struggle to ~0.5 (fading from 0.32), going limp and sinking to
  // the knees 0.48-0.7, pitching forward onto his front 0.68-0.9.
  applyTakedownPose(t) {
    const k = this.takedownT;
    const grab = smoothstep(0.0, 0.1, k);
    const amp = smoothstep(0.05, 0.14, k) * (1 - smoothstep(0.32, 0.6, k));
    const weak = smoothstep(0.46, 0.66, k);
    const kneel = smoothstep(0.5, 0.7, k);
    const lie = smoothstep(0.68, 0.9, k);
    const n1 = Math.sin(t * 21) * 0.6 + Math.sin(t * 34 + 1) * 0.4;
    const n2 = Math.sin(t * 17 + 2) * 0.6 + Math.sin(t * 29) * 0.4;
    const n3 = Math.sin(t * 9 + 0.5);
    const mix = (o, x, y, z, w) => { o.rotation.set(lerp(o.rotation.x, x, w), lerp(o.rotation.y, y, w), lerp(o.rotation.z, z, w)); };
    const [armL, armR] = this.arms;
    // arms: up to the forearm across his throat, clawing at it; then slack, then flopped on the ground
    const up = grab * (1 - weak);
    const armPose = (arm, n) => {
      const s = arm.s;
      // hands at his own throat (angles solved so the wrists land just in front of the neck, elbows out)
      const sx = lerp(lerp(-0.25, s > 0 ? -0.06 : 0.02, lie), -1.1 + n * 0.2 * amp, up);
      const sy = lerp(lerp(0, 0.35 * s, lie), -1.1 * s, up);
      const sz = lerp(lerp(0.12 * s, 0.24 * s, lie), 0.5 * s + n * 0.1 * amp, up);
      const w = Math.max(grab, weak);
      mix(arm.shoulder, sx, sy, sz, w);
      mix(arm.elbow, lerp(lerp(-0.3, s > 0 ? -0.22 : -0.1, lie), -2.4 + n * 0.22 * amp, up), 0, 0, w);
      mix(arm.wrist, lerp(0.1, 0.45, up), lerp(0, 0.3 * s, up), 0, w);
      const c = lerp(lerp(0.2, 0.35, lie), 0.55 + n * 0.25 * amp, up);
      arm.sh.pose([c, c + 0.05, c + 0.08, c + 0.12], { abd: 0.3, opp: 0.6 * up, curl: 0.3 + 0.3 * up }, 1);
    };
    armPose(armL, n1);
    armPose(armR, n2);
    // body: arched back against the hold, then sagging back into it, chin dropping and head lolling away;
    // finally he pitches forward onto his front, head turned to one side
    const lean = lerp(-0.13 + n3 * 0.06 * amp, -0.05, weak);
    this.spine.rotation.set(lerp(this.spine.rotation.x, lerp(lean, 0.06, lie), Math.max(grab, weak)), n1 * 0.06 * amp, n2 * 0.05 * amp);
    this.chest.rotation.set(lerp(lerp(-0.1 * grab, 0.06, weak), 0, lie), n2 * 0.08 * amp, 0);
    this.neck.rotation.set(lerp(lerp(-0.22 * grab, 0.4, weak), -0.3, lie), lerp(n1 * 0.12 * amp, -0.95, lie), lerp(lerp(n2 * 0.06 * amp, -0.2, weak), 0.05, lie));
    this.head.rotation.set(lerp(lerp(-0.12 * grab, 0.32, weak), -0.12, lie), lerp(lerp(0, 0.15, weak), -0.35, lie), lerp(lerp(0, -0.24, weak), 0, lie));
    // the fall: the root pitches forward while the hips swing forward and down to the ground
    const theta = lie * 1.48;
    const hipRx = 0.08 * kneel * (1 - lie);
    const hy = lerp(lerp(0.98, 0.95, grab), 0.5, kneel), hz = lerp(0, -0.03, kneel);
    const Hs = lerp(hz, 0.22, lie), Hy = lerp(hy, 0.17, lie);
    const jy = Hy - 0.04 * Math.cos(theta + hipRx);
    // legs: scuffing and kicking, buckling to the knees; while he falls each leg is solved side-on so the
    // knees stay on the ground and the shins lie back along it (feet lifting a little at the end)
    this.legs.forEach((L, i) => {
      const n = i === 0 ? n1 : n2;
      const thS = (i === 0 ? -0.18 : -0.06) + n * 0.32 * amp, knS = 0.22 + Math.abs(n3 + i * 0.7) * 0.35 * amp;
      let th = lerp(thS, 0.02, kneel), kn = lerp(knS, 1.55, kneel);
      const an = lerp(lerp(-0.1, 1.6, kneel), 1.15, lie);
      if (lie > 0) {
        const kneeY = lerp(0.02, 0.085, lie);
        const phi = Math.acos(clamp((jy - kneeY) / 0.44, -1, 1)); // thigh angle back from straight down
        const psi = lerp(1.57, Math.PI / 2 + (i === 0 ? 0.24 : 0.1), lie); // shin angle back from straight down
        th = lerp(th, phi - theta - hipRx, smoothstep(0, 0.2, lie));
        kn = psi - phi;
      }
      L.thigh.rotation.set(lerp(L.thigh.rotation.x, th, grab), 0, L.s * lerp(lerp(0.03, 0.08, kneel), 0.1, lie));
      L.knee.rotation.set(lerp(L.knee.rotation.x, kn, grab), 0, 0);
      L.ankle.rotation.set(lerp(L.ankle.rotation.x, an, grab), 0, 0);
      L.thighA = L.thigh.rotation.x; L.kneeA = L.knee.rotation.x;
    });
    this.hips.position.set(0, hy, hz);
    this.hips.rotation.set(hipRx, 0, 0);
    // place the root so that after pitching forward his hips sit where the fall puts them
    _qa.setFromAxisAngle(_ay, this.yaw);
    _qb.setFromAxisAngle(_ax, theta);
    _off.set(0, hy, hz).applyQuaternion(_qb);
    _piv.set(0, Hy, Hs).sub(_off).applyQuaternion(_qa);
    this.root.quaternion.copy(_qa).multiply(_qb);
    this.root.position.set(this.pos.x + _piv.x, this.pos.y + _piv.y, this.pos.z + _piv.z);
    for (const e of this.eyes) e.rotation.set(lerp(0, 0.55, weak), 0, 0); // eyes roll down as he passes out
  }

  deformSkirts(t) {
    const [lL, lR] = this.legs;
    const aL = lL.thighA ?? 0, aR = lR.thighA ?? 0;
    const kL = lL.kneeA ?? 0, kR = lR.kneeA ?? 0;
    const flare = clamp(this.speed / 3, 0, 1) * 0.12;
    const lag = -this.speed * 0.04;
    const turn = this.turnRate * 0.05;
    const down = this.stance === 'down';
    const kneel = down ? smoothstep(0.5, 0.7, this.takedownT) * (1 - smoothstep(0.68, 0.9, this.takedownT)) : 0;
    const lie = down ? smoothstep(0.7, 0.92, this.takedownT) : 0;
    for (const sk of this.skirts) {
      const pa = sk.g.attributes.position, b = sk.base;
      for (let i = 0; i < pa.count; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2];
        const tt = clamp(-y / 0.76, 0, 1);
        const phi = Math.atan2(x, z);
        const wL = 0.5 + 0.5 * Math.cos(phi - Math.PI / 2), wR = 0.5 + 0.5 * Math.cos(phi + Math.PI / 2);
        const depth = tt * 0.7;
        const dzL = -Math.sin(aL) * depth + Math.sin(kL) * 0.15 * Math.max(0, tt - 0.6);
        const dzR = -Math.sin(aR) * depth + Math.sin(kR) * 0.15 * Math.max(0, tt - 0.6);
        let dz = (wL * dzL + wR * dzR) * 0.85 + lag * tt * tt;
        let dx = -turn * tt * tt;
        // gathered pleats deepen towards the hem and sway a little when he walks
        const fl = 1 + flare * tt + Math.sin(phi * 5 + t * 3) * 0.015 * tt * clamp(this.speed, 0, 1) + Math.sin(phi * sk.pleats) * 0.028 * Math.pow(tt, 0.8);
        // kneeling: skirt folds forward over the thighs
        dz += kneel * tt * 0.35;
        const yy = y + kneel * tt * 0.25;
        // lying on his front (local +z is now the ground): the upper half of the skirt slumps down
        // onto his legs instead of standing out like a stiff cone
        let sx = 1, sz = 1;
        if (lie > 0) { const sag = lie * Math.pow(tt, 0.7); sx = 1 - 0.3 * sag; sz = z < 0 ? 1 - 0.6 * sag : 1 - 0.45 * sag; }
        pa.setXYZ(i, x * fl * sx + dx, yy, z * fl * sz + dz);
      }
      pa.needsUpdate = true;
      sk.g.computeVertexNormals();
    }
  }

  // ------------------------------------------------------------------ townsfolk and story people (people.js)
  /**
   * Arm and head poses on top of the walk cycle: talking with a hand, pointing at `pointAt`. `talk` and
   * `point` are how far into the gesture (0…1). Without a spear the right arm swings like the left.
   */
  gesture(t, { talk = 0, point = 0, pointAt = null, slim = false, hasSpear = true } = {}) {
    if (slim) { this.chest.scale.x *= 0.88; this.hips.scale.set(0.95, 1, 0.95); } // narrower shoulders
    const [armL, armR] = this.arms;
    const f = Math.min(1, this.speed / 1.25);
    const swing = Math.sin(this.phase) * 0.32 * f;
    if (!hasSpear) {
      // the right arm hangs and swings like the left (no spear to carry)
      armR.shoulder.rotation.set(-swing, 0, -0.12);
      armR.elbow.rotation.set(-0.25, 0, 0);
      armR.wrist.rotation.set(-0.1, 0, 0);
      const c = 0.32 + Math.sin(t * 0.55 + 1) * 0.03;
      armR.sh.pose([c, c + 0.06, c + 0.1, c + 0.15], { abd: 0.15, opp: 0.35, curl: 0.25 }, 0.7);
    }
    if (talk > 0.01) {
      // talking: the right forearm comes up and moves with the words, small nods
      const w = Math.sin(t * 3.1) * 0.5 + Math.sin(t * 5.3 + 1) * 0.3;
      const arm = hasSpear ? armL : armR;
      const s = hasSpear ? 1 : -1;
      arm.shoulder.rotation.x = lerp(arm.shoulder.rotation.x, -0.35 + w * 0.08, talk);
      arm.shoulder.rotation.z = lerp(arm.shoulder.rotation.z, 0.2 * s, talk);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, -1.25 + w * 0.25, talk);
      arm.wrist.rotation.set(lerp(arm.wrist.rotation.x, 0.25, talk), lerp(0, 0.4 * w * s, talk), 0);
      arm.sh.pose([0.25, 0.3, 0.38, 0.45], { abd: 0.4, opp: 0.2, curl: 0.15 }, 1);
      this.head.rotation.x += (Math.sin(t * 4.2) * 0.04 + Math.sin(t * 2.3) * 0.03) * talk;
      this.head.rotation.z += Math.sin(t * 1.7) * 0.04 * talk;
    }
    if (point > 0.01 && pointAt) {
      // pointing with the right arm, turned towards the target
      const a = clamp(angleDiff(this.yaw, Math.atan2(pointAt.x - this.pos.x, pointAt.z - this.pos.z)), -0.9, 0.9);
      armR.shoulder.rotation.set(lerp(armR.shoulder.rotation.x, -1.3, point), lerp(armR.shoulder.rotation.y, a * 0.7, point), lerp(armR.shoulder.rotation.z, -0.1 + Math.min(0, a) * 0.5, point));
      armR.elbow.rotation.set(lerp(armR.elbow.rotation.x, -0.15, point), 0, 0);
      armR.wrist.rotation.set(0, 0, 0);
      armR.sh.pose([0.05, 0.9, 0.95, 0.97], { abd: 0.1, opp: 0.6, curl: 0.6 }, 1);
      this.chest.rotation.y += a * 0.25 * point;
    }
  }

  /**
   * The spear levelled into `p` (straight ahead with none), `k` of the way there; `thrust` 0…1 drives it
   * forward. `scale` is the person's size.
   */
  aim(p, { k = 1, thrust = 0, scale = 1 } = {}) {
    const [, armR] = this.arms;
    const th = thrust * k;
    // the arm drives forward: shoulder forward, elbow straightening
    armR.shoulder.rotation.x -= th * 0.35;
    armR.elbow.rotation.x += th * 0.45;
    this.spine.rotation.x += th * 0.12;
    // aim the spear down into the target
    let pitch = Math.PI / 2 - 0.1, yaw = this.yaw + this.headYaw * 0.3;
    if (p) {
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      pitch = Math.PI / 2 + clamp(Math.atan2(1.25 * scale - (p.y ?? 1), d), -0.2, 0.7);
      yaw = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    }
    this.root.updateMatrixWorld(true);
    this.rightHand.getWorldQuaternion(_spHand);
    _spUp.setFromEuler(_spE.set(lerp(0.12, pitch, k), lerp(this.yaw, yaw, k), lerp(0.05, 0, k), 'YXZ'));
    this.spear.quaternion.copy(_spHand.invert().multiply(_spUp));
    // slide the shaft through the grip a little on the thrust
    this.spear.position.set(SPEAR_GRIP[0], SPEAR_GRIP[1] + th * 0.25, SPEAR_GRIP[2]);
  }

  /** The sign over his head and the debug vision cone, for the brain's state. */
  updateIndicator(state, awareness) {
    const p = this.eyePos();
    this.indicator.position.set(p.x, p.y + 0.42, p.z);
    this.drawIndicator(state, awareness);
    // vision cone follows the head direction
    this.cone.position.set(this.pos.x, this.pos.y + 0.03, this.pos.z);
    this.cone.rotation.y = this.yaw + this.headYaw;
    const c = state === 'alert' ? 0xff4030 : state === 'suspicious' ? 0xffc030 : 0x50ff60;
    this.cone.material.color.setHex(c);
  }
}
