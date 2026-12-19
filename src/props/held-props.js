// Things Azar holds in first person (AAA-ROADMAP.md D4, Phase 6 task 1): the khanjar, a pebble, the kite
// reel with its manja (the "cord" of S1), the sleeping draught, and the servant disguise props: a brass thali
// laid for a guest, an oil lamp and a stack of folded linen.
//
// All built in code. Each prop is made in the frame of the hand that holds it (the right hand's convention:
// fingers along +y, palm towards -z, thumb towards -x; the left hand is a mirror of it, so a prop made this way
// sits correctly in either). In a closed fist the grip runs along x through GRIP. The linen is carried on both
// palms and hangs from the hands' root (camera space) instead of a hand.
//
// Each prop: a THREE.Group with userData { hand: 'R' | 'L' | 'both', update(t, dt) }.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { matFromSet, untextured } from '../render/materials.js';
import { mergeStatic } from '../merge.js';
import { noise2, lerp } from '../utils.js';

export const GRIP = new THREE.Vector3(0, 0.085, -0.03); // the middle of a closed fist, in the hand's frame

// ---------------------------------------------------------------- small geometry helpers
/** Lathe around +y from [radius, y] pairs. */
function lathe(profile, segs = 24) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0), y)), segs);
}
/** The same, turned to run along +x (or -x with flip). */
function latheX(profile, segs = 24, flip = false) {
  return lathe(profile, segs).rotateZ(flip ? Math.PI / 2 : -Math.PI / 2);
}
function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}
/** A tube along points, radius r. */
function tube(points, r, radial = 6, segs = 0, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  return new THREE.TubeGeometry(curve, segs || points.length * 4, r, radial, closed);
}
/** Twist a tube's surface into plied strands (rope, twine): ply strands, twist turns per metre. */
function plyTube(geo, r, ply = 3, twist = 260, depth = 0.22) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  const len = geo.parameters.path.getLength();
  for (let i = 0; i < p.count; i++) {
    const a = uv.getY(i) * Math.PI * 2, s = uv.getX(i) * len;
    const d = Math.cos(a * ply + s * twist) * r * depth;
    p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
  }
  geo.computeVertexNormals();
  return geo;
}

const _m4 = new THREE.Matrix4(), _up = new THREE.Vector3(), _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0);
/** World up in obj's parent's frame (mirrored parents too). */
function upInParent(obj, out) {
  _m4.copy(obj.parent.matrixWorld).invert();
  return out.set(0, 1, 0).transformDirection(_m4);
}
/** Turn obj so its +y follows world up, with some lag (a level tray, an upright lamp). With camera (and a
 *  parent that isn't mirrored), its -z also turns to the way the camera faces (a lamp's spout forward). */
const _fw = new THREE.Vector3(), _x = new THREE.Vector3(), _bm = new THREE.Matrix4();
function keepUpright(obj, k, camera = null) {
  if (!obj.parent) return;
  upInParent(obj, _up);
  if (camera) {
    camera.getWorldDirection(_fw);
    _fw.transformDirection(_m4); // _m4: the parent's inverse world matrix (upInParent)
    _fw.addScaledVector(_up, -_fw.dot(_up)).normalize().negate(); // the lamp's +z: back towards the eye
    _x.crossVectors(_up, _fw).normalize();
    _bm.makeBasis(_x, _up, _fw);
    _q.setFromRotationMatrix(_bm);
  } else _q.setFromUnitVectors(_y, _up);
  obj.quaternion.slerp(_q, k);
}

// ---------------------------------------------------------------- the khanjar
// A Mughal-style khanjar: a double-curved, double-edged blade with a raised midrib and gold koftgari vines at
// the forte, gilt quillons with lobed ends and langets, a carved jade grip set with gold rosettes and rubies,
// and a pommel that rolls over into a scroll.
function bladeGeometry({ x0 = -0.055, len = 0.235, w0 = 0.034, t0 = 0.0068, N = 40 } = {}) {
  const spine = (s) => new THREE.Vector2(x0 - s * len, 0.019 * Math.pow(s, 2.2) - 0.006 * Math.sin(Math.PI * s));
  const width = (s) => w0 * (1 - 0.35 * s) * Math.pow(Math.max(0, 1 - Math.pow(s, 4)), 0.7);
  const thick = (s) => t0 * (1 - 0.62 * s);
  // the section from one edge over the midrib to the other: [across (in-plane normal), up (z)] as factors of
  // half width / half thickness; each facet is its own strip so the bevels catch the light separately
  const sec = [[1, 0.06], [0.36, 0.86], [0, 1], [-0.36, 0.86], [-1, 0.06]];
  const geos = [];
  for (const zs of [1, -1]) {
    for (let f = 0; f < sec.length - 1; f++) {
      const pos = [], idx = [], uvs = [];
      for (let i = 0; i <= N; i++) {
        const s = i / N, c = spine(s), c2 = spine(Math.min(1, s + 1e-3)), c1 = spine(Math.max(0, s - 1e-3));
        const tx = c2.x - c1.x, ty = c2.y - c1.y, tl = Math.hypot(tx, ty);
        const nx = -ty / tl, ny = tx / tl; // in-plane normal (towards +y for a blade running along -x: flipped below)
        const w = width(s) / 2, t = thick(s) / 2;
        for (const j of [f, f + 1]) {
          const [a, h] = sec[j];
          pos.push(c.x - nx * a * w, c.y - ny * a * w, zs * h * t);
          uvs.push(s, j / (sec.length - 1));
        }
        if (i < N) {
          const b = i * 2;
          if (zs > 0) idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          else idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      geos.push(g);
    }
  }
  return { geos, spine, width, thick };
}

function buildKhanjar(mats) {
  const g = new THREE.Group();
  const { steel, gold, jade, ruby } = mats;
  const B = bladeGeometry();
  for (const geo of B.geos) g.add(mesh(geo, steel));
  // gold vines inlaid along the midrib at the forte, both faces
  for (const zs of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const s = 0.015 + i * 0.011, c = B.spine(s);
      pts.push(new THREE.Vector3(c.x, c.y + Math.sin(i * 1.15) * B.width(s) * 0.17, zs * (B.thick(s) * 0.5 * 0.97 + 0.00035)));
    }
    g.add(mesh(tube(pts, 0.00065, 4, 60), gold));
    // little curling tendrils off the vine
    for (let k = 0; k < 4; k++) {
      const s0 = 0.04 + k * 0.045, c = B.spine(s0), side = k % 2 ? 1 : -1, w = B.width(s0) * 0.17;
      const curl = [];
      for (let i = 0; i <= 6; i++) {
        const a = i / 6 * Math.PI * 1.4;
        curl.push(new THREE.Vector3(c.x - Math.sin(a) * 0.004, c.y + side * (w + (1 - Math.cos(a)) * 0.0035), zs * (B.thick(s0) * 0.5 * 0.9 + 0.0004)));
      }
      g.add(mesh(tube(curl, 0.0005, 3, 14), gold));
      g.add(mesh(new THREE.SphereGeometry(0.0011, 6, 4), gold, curl[6].x, curl[6].y, curl[6].z));
    }
  }
  // quillon block and lobed quillons
  g.add(mesh(new RoundedBoxGeometry(0.012, 0.048, 0.019, 2, 0.004), gold, -0.05, 0.001, 0));
  for (const ys of [1, -1]) {
    const lobe = mesh(new THREE.SphereGeometry(0.0085, 12, 8), gold, -0.051, ys * 0.029, 0);
    lobe.scale.set(0.75, 1.0, 1.05); g.add(lobe);
    const bud = mesh(new THREE.SphereGeometry(0.0042, 8, 6), gold, -0.051, ys * 0.0385, 0);
    g.add(bud);
    const ring = mesh(new THREE.TorusGeometry(0.0062, 0.0016, 5, 14), gold, -0.051, ys * 0.0215, 0);
    ring.rotation.x = Math.PI / 2; g.add(ring);
  }
  // langets lying on the blade's faces
  const lg = new THREE.Shape();
  lg.moveTo(0, -0.009); lg.lineTo(0, 0.009); lg.quadraticCurveTo(-0.012, 0.004, -0.024, 0); lg.quadraticCurveTo(-0.012, -0.004, 0, -0.009);
  const lgeo = new THREE.ExtrudeGeometry(lg, { depth: 0.0012, bevelEnabled: true, bevelThickness: 0.0005, bevelSize: 0.0006, bevelSegments: 1, curveSegments: 6 });
  for (const zs of [1, -1]) {
    const l = mesh(lgeo, gold, -0.054, 0.0, zs * (B.thick(0) * 0.5 + 0.0002));
    l.scale.z = zs; // the far face's langet extrudes the other way
    g.add(l);
  }
  // the jade grip, slightly waisted, eight-sided like a carved hilt, gold collars at both ends
  g.add(mesh(latheX([[0.0108, -0.044], [0.0118, -0.04], [0.0102, -0.02], [0.0098, 0.0], [0.0108, 0.02], [0.0128, 0.036], [0.0132, 0.044]], 8), jade));
  for (const [x, r] of [[-0.0435, 0.0122], [0.0445, 0.0137]]) {
    const c = mesh(new THREE.TorusGeometry(r, 0.0017, 6, 18), gold, x, 0, 0);
    c.rotation.y = Math.PI / 2; g.add(c);
  }
  // gold rosettes with a ruby at the heart, two on each side of the grip
  for (const zs of [1, -1]) {
    for (const x of [-0.022, 0.016]) {
      const r = 0.0101 + (x > 0 ? 0.0012 : 0);
      for (let p = 0; p < 6; p++) {
        const a = p / 6 * Math.PI * 2;
        const pet = mesh(new THREE.SphereGeometry(0.0021, 6, 4), gold, x + Math.cos(a) * 0.0034, Math.sin(a) * 0.0034, zs * r);
        pet.scale.set(1, 1, 0.45); g.add(pet);
      }
      const gem = mesh(new THREE.SphereGeometry(0.0019, 8, 6), ruby, x, 0, zs * (r + 0.0006));
      gem.scale.z = 0.7; g.add(gem);
    }
  }
  // the pommel: the jade swells and rolls over into a scroll, gilt at the end, a ruby in the curl
  const scroll = mesh(new THREE.TorusGeometry(0.0115, 0.0068, 10, 20, Math.PI * 1.25), jade, 0.0535, -0.0012, 0);
  scroll.rotation.set(0, 0, Math.PI * 0.62); g.add(scroll);
  const cap = mesh(new THREE.SphereGeometry(0.0072, 10, 8), gold, 0.0505, -0.0118, 0); g.add(cap);
  const gem = mesh(new THREE.SphereGeometry(0.0034, 10, 8), ruby, 0.0585, 0.0, 0); gem.scale.z = 0.55; g.add(gem);
  for (const zs of [1, -1]) { const s = mesh(new THREE.SphereGeometry(0.0032, 8, 6), ruby, 0.0585, 0, zs * 0.0045); s.scale.set(0.8, 0.8, 0.5); g.add(s); }
  mergeStatic(g);
  g.position.copy(GRIP);
  g.rotation.x = 0.6; // turned a little in the fist, so the blade's flat and its inlay face the eye, not the edge
  g.userData = { hand: 'R' };
  return g;
}

// ---------------------------------------------------------------- a pebble
function buildPebble(mats) {
  const geo = new THREE.IcosahedronGeometry(0.0165, 3);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const d = 1 + noise2(n.x * 2.2 + 3, n.y * 2.2 + n.z * 1.7, 4) * 0.16 + noise2(n.x * 6, n.z * 6, 9) * 0.03;
    v.multiplyScalar(d);
    p.setXYZ(i, v.x * 1.18, v.y * 0.82, v.z);
  }
  geo.computeVertexNormals();
  const g = new THREE.Group();
  const m = mesh(geo, mats.pebble);
  m.rotation.set(0.4, 0.3, 0.2);
  g.add(m);
  g.position.set(-0.018, 0.08, -0.03);
  g.userData = { hand: 'R' };
  return g;
}

// ---------------------------------------------------------------- the kite reel (S1's cord)
// A charkhi: a lac-turned wooden handle through the fist (bands of red, yellow and green lacquer, as Jaipur
// turners make them), the reel beyond it on the thumb side: two spoked wheels joined by six turned rods,
// wound fat with pink manja, the loose end trailing and swaying.
function buildReel(mats) {
  const g = new THREE.Group();
  const { wood, lacRed, lacYellow, lacGreen, manja } = mats;
  // handle through the fist and on past the reel
  g.add(mesh(latheX([[0.0085, -0.21], [0.0105, -0.2], [0.0095, -0.17], [0.0098, -0.06], [0.011, -0.05], [0.0112, 0.03], [0.0125, 0.04], [0.0135, 0.05], [0.0085, 0.062]], 12), wood));
  // lacquer bands on the handle's ends
  for (const [x, w, m] of [[0.032, 0.006, lacRed], [0.041, 0.004, lacYellow], [0.048, 0.004, lacGreen], [-0.048, 0.005, lacRed], [-0.055, 0.003, lacYellow], [-0.198, 0.006, lacRed], [-0.186, 0.004, lacGreen]]) {
    const r = x > 0 ? 0.0133 : 0.0112;
    g.add(mesh(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2), m, x, 0, 0));
  }
  // two wheels: hub, eight spokes, a rim with turned beads
  const R = 0.058, xa = -0.068, xb = -0.168;
  for (const x of [xa, xb]) {
    g.add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 14).rotateZ(Math.PI / 2), lacRed, x, 0, 0));
    const rim = mesh(new THREE.TorusGeometry(R, 0.0042, 6, 40), wood, x, 0, 0);
    rim.rotation.y = Math.PI / 2; g.add(rim);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const sp = mesh(new THREE.CylinderGeometry(0.0026, 0.0032, R - 0.014, 6), wood, x, Math.cos(a) * (R + 0.014) / 2, Math.sin(a) * (R + 0.014) / 2);
      sp.rotation.x = a; g.add(sp);
    }
  }
  // six rods joining the rims, each with a bead in the middle
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) / 6 * Math.PI * 2, y = Math.cos(a) * (R - 0.001), z = Math.sin(a) * (R - 0.001);
    g.add(mesh(latheX([[0.0028, -0.05], [0.0036, -0.046], [0.0028, -0.04], [0.0028, -0.008], [0.0052, 0], [0.0028, 0.008], [0.0028, 0.04], [0.0036, 0.046], [0.0028, 0.05]], 6), wood, (xa + xb) / 2, y, z));
  }
  // the manja wound on: a fat barrel of thread with ridged turns, bulging in the middle
  const prof = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40, x = lerp(-0.044, 0.044, u);
    prof.push([0.033 + 0.006 * Math.sin(Math.PI * u) + 0.0007 * Math.sin(u * 120), x]);
  }
  g.add(mesh(latheX([[0.012, -0.044], ...prof, [0.012, 0.044]], 28), manja, (xa + xb) / 2, 0, 0));
  // the loose end: off the barrel's top and down, swaying (rebuilt each frame from a few points)
  const tail = new THREE.Mesh(new THREE.BufferGeometry(), manja);
  tail.userData.dynamic = true;
  g.add(tail);
  mergeStatic(g);
  g.position.copy(GRIP);
  const pts = Array.from({ length: 7 }, () => new THREE.Vector3());
  let tTail = -1;
  g.userData = {
    hand: 'L',
    update(t) {
      if (t - tTail < 1 / 30) return; // 30 Hz is plenty for a thread
      tTail = t;
      const x = (xa + xb) / 2 + 0.01;
      for (let i = 0; i < pts.length; i++) {
        const k = i / (pts.length - 1);
        const sway = Math.sin(t * 1.7 + k * 2.5) * 0.02 * k + Math.sin(t * 3.1 + k) * 0.006 * k;
        pts[i].set(x + k * 0.05 + sway * 0.4, 0.038 + k * 0.03 - k * k * 0.12, 0.012 + sway + k * 0.03);
      }
      tail.geometry.dispose();
      tail.geometry = tube(pts, 0.0007, 3, 18);
    },
  };
  g.userData.update(0);
  return g;
}

// ---------------------------------------------------------------- the sleeping draught
// A small green-glass bottle of poppy and honey, stoppered with cork under a red wax seal running down the neck,
// twine round the neck and a paper tag in Bibi Zubaida's hand.
function buildVial(mats) {
  const g = new THREE.Group();
  const { glass, potion, cork, wax, twine, paper, ink } = mats;
  const outer = [[0, -0.041], [0.015, -0.041], [0.0195, -0.035], [0.021, -0.022], [0.0205, -0.008], [0.017, 0.006], [0.011, 0.018], [0.0072, 0.027], [0.0068, 0.041], [0.0088, 0.044], [0.0088, 0.048], [0.0066, 0.049]];
  const body = new THREE.Group();
  body.add(mesh(lathe(outer, 22), glass));
  // the draught inside, two thirds full
  body.add(mesh(lathe([[0, -0.0385], [0.0138, -0.0385], [0.0178, -0.033], [0.0192, -0.022], [0.0188, -0.008], [0.0158, 0.003], [0, 0.003]], 18), potion));
  body.add(mesh(new THREE.CylinderGeometry(0.0062, 0.0058, 0.013, 10), cork, 0, 0.0505, 0));
  // the wax: a cap over the cork and drips down the neck
  body.add(mesh(new THREE.SphereGeometry(0.0089, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), wax, 0, 0.0535, 0));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.3, len = 0.006 + (i % 3) * 0.004;
    const d = mesh(new THREE.CapsuleGeometry(0.0016, len, 3, 6), wax, Math.cos(a) * 0.0086, 0.049 - len / 2, Math.sin(a) * 0.0086);
    body.add(d);
  }
  // twine: three turns round the neck and a tail to the tag
  for (let i = 0; i < 3; i++) {
    const t = mesh(new THREE.TorusGeometry(0.0076 + i * 0.0002, 0.0011, 4, 16), twine, 0, 0.03 + i * 0.0026, 0);
    t.rotation.x = Math.PI / 2; body.add(t);
  }
  body.add(mesh(tube([new THREE.Vector3(0.0075, 0.033, 0), new THREE.Vector3(0.013, 0.026, 0.004), new THREE.Vector3(0.017, 0.014, 0.008)], 0.0008, 3, 10), twine));
  const tag = mesh(new THREE.BoxGeometry(0.014, 0.019, 0.0006), paper, 0.0205, 0.004, 0.011);
  tag.rotation.set(0.1, -0.5, 0.25); body.add(tag);
  for (let i = 0; i < 3; i++) {
    const l = mesh(new THREE.BoxGeometry(0.009 - i * 0.002, 0.0011, 0.0002), ink, 0, 0.004 - i * 0.004, 0.0005);
    tag.add(l);
  }
  mergeStatic(body);
  // in the fist: the bottle's axis along the grip, neck out on the thumb side
  body.rotation.z = Math.PI / 2;
  body.position.x = 0.006;
  g.add(body);
  g.position.copy(GRIP);
  g.userData = { hand: 'R' };
  return g;
}

// ---------------------------------------------------------------- the servant's tray
// A brass thali with a rolled lip, engraved rings and a beaded border, laid for a guest: a lota, two katoris of
// rose sherbet, a terracotta bowl of dates and apricots, a gulabpash of rose water and a folded striped napkin.
// It rests on the left palm and is kept level.
function buildTray(mats) {
  const g = new THREE.Group();
  const { brass, gold, sherbet, terracotta, date, apricot, napkin } = mats;
  const prof = [[0, 0.0045], [0.035, 0.0045], [0.0352, 0.0052], [0.036, 0.0045], [0.075, 0.0047], [0.0752, 0.0054], [0.076, 0.0047], [0.112, 0.006],
    [0.128, 0.0085], [0.145, 0.014], [0.154, 0.019], [0.159, 0.024], [0.163, 0.026], [0.165, 0.0238], [0.161, 0.0205], [0.153, 0.0135], [0.14, 0.006], [0.125, 0.0015], [0.1, 0], [0, 0]];
  const dish = mesh(lathe(prof.slice().reverse(), 56), brass);
  g.add(dish);
  // beaded border and a rosette at the centre
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * Math.PI * 2;
    const b = mesh(new THREE.SphereGeometry(0.0028, 6, 4), gold, Math.cos(a) * 0.121, 0.0062, Math.sin(a) * 0.121);
    b.scale.y = 0.5; g.add(b);
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const p = mesh(new THREE.SphereGeometry(0.009, 8, 4), gold, Math.cos(a) * 0.012, 0.0048, Math.sin(a) * 0.012);
    p.scale.set(1, 0.12, 0.45); p.rotation.y = -a; g.add(p);
  }
  // a lota (water pot), at the back left
  const lota = mesh(lathe([[0, 0], [0.022, 0], [0.03, 0.008], [0.036, 0.025], [0.034, 0.042], [0.024, 0.055], [0.0135, 0.061], [0.012, 0.069], [0.017, 0.074], [0.0185, 0.077], [0.0155, 0.077], [0.0105, 0.07]], 26), brass, -0.075, 0.0045, -0.045);
  g.add(lota);
  const band = mesh(new THREE.TorusGeometry(0.0358, 0.0013, 4, 28), gold, -0.075, 0.0315, -0.045); band.rotation.x = Math.PI / 2; g.add(band);
  // two katoris of rose sherbet
  for (const [x, z] of [[0.06, 0.055], [0.098, -0.008]]) {
    g.add(mesh(lathe([[0, 0], [0.012, 0], [0.024, 0.006], [0.029, 0.016], [0.0305, 0.019], [0.028, 0.0185], [0.026, 0.014], [0.02, 0.0055], [0, 0.0045]], 22), brass, x, 0.0045, z));
    g.add(mesh(new THREE.CylinderGeometry(0.0262, 0.0255, 0.001, 18), sherbet, x, 0.0045 + 0.0145, z));
  }
  // a terracotta bowl heaped with dates and three apricots
  const bx = 0.005, bz = 0.075;
  g.add(mesh(lathe([[0, 0], [0.018, 0], [0.034, 0.009], [0.043, 0.024], [0.045, 0.027], [0.041, 0.0265], [0.036, 0.018], [0.02, 0.0065], [0, 0.005]], 24), terracotta, bx, 0.0045, bz));
  const dgeo = new THREE.SphereGeometry(0.0085, 10, 7);
  for (let i = 0; i < 14; i++) {
    const a = i * 2.399, r = 0.006 + Math.sqrt(i / 14) * 0.027, y = 0.024 + (1 - r / 0.035) * 0.014 + (i % 3) * 0.002;
    const d = mesh(dgeo, date, bx + Math.cos(a) * r, 0.0045 + y, bz + Math.sin(a) * r);
    d.scale.set(1.6, 0.85, 0.85); d.rotation.set(i * 0.7, a, i * 0.3); g.add(d);
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + 0.6;
    g.add(mesh(new THREE.SphereGeometry(0.0135, 12, 9), apricot, bx + Math.cos(a) * 0.012, 0.0045 + 0.046, bz + Math.sin(a) * 0.012));
  }
  // a gulabpash (rose-water sprinkler), tall-necked, at the back
  g.add(mesh(lathe([[0, 0], [0.016, 0], [0.02, 0.006], [0.023, 0.02], [0.02, 0.034], [0.009, 0.044], [0.0048, 0.06], [0.0042, 0.095], [0.0062, 0.1], [0.0045, 0.106], [0.0062, 0.112], [0.0025, 0.122], [0, 0.124]], 20), brass, -0.012, 0.0045, -0.098));
  // a folded striped napkin
  const nap = mesh(new RoundedBoxGeometry(0.072, 0.007, 0.046, 2, 0.003), napkin, 0.075, 0.0085, -0.075);
  nap.rotation.y = 0.5; g.add(nap);
  mergeStatic(g);
  // rests on the palm: the dish's underside a little off the skin, centred a little in from the fingers
  const holder = new THREE.Group();
  g.position.set(0.01, 0.002, 0.03);
  holder.add(g);
  holder.position.set(0.0, 0.065, -0.035);
  holder.userData = { hand: 'L', update(t, dt) { keepUpright(holder, 1 - Math.exp(-10 * dt)); } };
  return holder;
}

// ---------------------------------------------------------------- the lamp
// A brass chiragh: an oval bowl with a pinched spout, a ring handle for the fist and a turned foot, a twisted
// cotton wick and a live, flickering flame with a soft glow (no light: the hands' pass keeps its light count).
function buildLamp(mats) {
  const g = new THREE.Group();
  const { brass, gold, wick, flameOuter, flameCore, glow } = mats;
  const body = new THREE.Group();
  // bowl: lathe, stretched along the spout (-z)
  const bowl = mesh(lathe([[0, 0], [0.016, 0], [0.019, 0.004], [0.017, 0.007], [0.026, 0.01], [0.037, 0.019], [0.04, 0.026], [0.036, 0.031], [0.029, 0.033], [0.027, 0.031], [0.032, 0.026], [0.03, 0.02], [0.02, 0.0125], [0, 0.012]], 30), brass, 0, 0, 0);
  bowl.scale.set(1, 1, 1.3); body.add(bowl);
  const rim = mesh(new THREE.TorusGeometry(0.0335, 0.0018, 5, 30), gold, 0, 0.0315, 0); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.3, 1); body.add(rim);
  // the spout: a tapered trough running forward and up
  const sp = mesh(lathe([[0.0145, 0], [0.012, 0.012], [0.0085, 0.028], [0.0068, 0.04], [0.0072, 0.044], [0.005, 0.0445]], 14), brass, 0, 0.022, -0.04);
  sp.rotation.x = -Math.PI / 2 + 0.38; sp.scale.set(1, 1, 0.62); body.add(sp);
  // ring handle at the back, a leaf finial on it for the thumb
  const ring = mesh(new THREE.TorusGeometry(0.016, 0.0042, 8, 22), brass, 0, 0.018, 0.058);
  ring.rotation.y = Math.PI / 2; body.add(ring);
  const leaf = mesh(new THREE.SphereGeometry(0.009, 10, 6), gold, 0, 0.038, 0.05); leaf.scale.set(0.5, 0.25, 1.1); leaf.rotation.x = 0.5; body.add(leaf);
  // turned foot
  body.add(mesh(lathe([[0, -0.012], [0.017, -0.012], [0.018, -0.009], [0.012, -0.006], [0.0115, -0.002], [0.016, 0.0], [0, 0.0]], 22), brass, 0, 0, 0));
  // the wick at the spout's lip
  const tip = new THREE.Vector3(0, 0.022 + Math.cos(0.38) * 0.0445 * 0.62 + 0.002, -0.04 - Math.sin(0.38) * 0.0445 - 0.002);
  const w = mesh(new THREE.CylinderGeometry(0.0015, 0.0024, 0.012, 6), wick, tip.x, tip.y + 0.002, tip.z);
  w.rotation.x = -0.45; body.add(w);
  mergeStatic(body);
  // the flame and its glow (unlit, additive): upright, flickering
  const flame = new THREE.Group();
  flame.position.set(tip.x, tip.y + 0.007, tip.z - 0.002);
  const outer = mesh(lathe([[0, 0], [0.0045, 0.003], [0.0062, 0.009], [0.0052, 0.017], [0.0028, 0.025], [0, 0.031]], 14), flameOuter);
  const core = mesh(lathe([[0, 0.001], [0.0024, 0.003], [0.003, 0.007], [0.0022, 0.012], [0, 0.016]], 10), flameCore);
  const halo = new THREE.Sprite(glow);
  halo.scale.set(0.11, 0.11, 1); halo.position.y = 0.012;
  for (const o of [outer, core, halo]) { o.renderOrder = 2; o.userData.dynamic = true; flame.add(o); }
  body.add(flame);
  // held by the ring handle: the fist closes on the ring, so the lamp sits forward of it
  body.position.set(0, -0.016, -0.058);
  g.add(body);
  g.position.copy(GRIP);
  g.userData = {
    hand: 'R',
    update(t, dt, camera) {
      keepUpright(g, 1 - Math.exp(-6 * dt), camera);
      const f = 1 + noise2(t * 7.3, 0.5, 3) * 0.22 + Math.sin(t * 23) * 0.04;
      outer.scale.set(1 - (f - 1) * 0.4, f, 1 - (f - 1) * 0.4);
      outer.rotation.z = noise2(t * 3.1, 2.5, 5) * 0.12;
      core.scale.set(1, 0.9 + (f - 1) * 0.5, 1);
      halo.material.opacity = 0.42 + (f - 1) * 0.5;
    },
  };
  return g;
}

// ---------------------------------------------------------------- the linen
// Three folded cloths carried on both palms: plain white cotton, saffron, and an indigo one with a woven border
// and a fringe, the top fold drooping softly over the front.
function buildLinen(mats) {
  const g = new THREE.Group();
  const { white, saffron, indigo, border, fringe } = mats;
  const W = 0.24, D = 0.165;
  const sag = (geo, amt) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (W / 2), z = p.getZ(i) / (D / 2);
      p.setY(i, p.getY(i) - amt * (x * x * 0.7 + Math.max(0, z) * z * 0.3) + noise2(x * 3, z * 3, 7) * 0.0012);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const layers = [[white, 0.0, 0.0, 0.006], [saffron, 0.024, 0.04, -0.004], [indigo, 0.047, -0.03, 0.003]];
  for (const [m, y, rot, dx] of layers) {
    const c = mesh(sag(new RoundedBoxGeometry(W, 0.022, D, 3, 0.009), 0.006), m, dx, y, 0);
    c.rotation.y = rot; g.add(c);
    // the folds' edges on the near side (a cloth folded over itself shows its layers)
    for (let k = 0; k < 3; k++) {
      const f = mesh(new THREE.CylinderGeometry(0.0042, 0.0042, W * 0.96, 8, 1).rotateZ(Math.PI / 2), m, dx, y - 0.006 + k * 0.006, D / 2 - 0.002);
      f.rotation.y = rot; g.add(f);
    }
  }
  // the woven border across the top cloth, and the fringe off its right end
  const top = layers[2];
  const b = mesh(sag(new THREE.BoxGeometry(W * 0.98, 0.0016, 0.026), 0.006), border, top[3], top[1] + 0.0115, 0.055);
  b.rotation.y = top[2]; g.add(b);
  const fr = new THREE.Group(); fr.position.set(top[3], top[1], 0); fr.rotation.y = top[2]; g.add(fr);
  for (let i = 0; i < 18; i++) {
    const z = -D / 2 + 0.01 + i * (D - 0.02) / 17;
    const t = mesh(new THREE.CylinderGeometry(0.0011, 0.0008, 0.024, 4), fringe, W / 2 + 0.006, -0.008, z);
    t.rotation.z = 0.9 + Math.sin(i * 1.7) * 0.15; fr.add(t);
  }
  // the top cloth's fold drooping over the front edge
  const flap = new THREE.PlaneGeometry(W * 0.9, 0.045, 8, 6);
  const fp = flap.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const u = fp.getX(i) / (W * 0.45), v = (fp.getY(i) + 0.0225) / 0.045; // v: 0 bottom .. 1 top
    const ang = (1 - v) * 1.4;
    fp.setXYZ(i, fp.getX(i), top[1] + 0.012 - Math.sin(ang) * 0.03, D / 2 + 0.004 + (1 - Math.cos(ang)) * 0.008 + Math.sin(u * 4) * 0.0015);
  }
  flap.computeVertexNormals();
  const fl = mesh(flap, indigo); fl.material = mats.indigoTwoSided; fl.position.x = top[3]; g.add(fl);
  mergeStatic(g);
  // carried in front, low, tipped a little towards the eyes
  g.position.set(0, -0.3, -0.5);
  g.rotation.x = 0.08;
  g.userData = { hand: 'both' };
  return g;
}

// ---------------------------------------------------------------- materials and the set
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,200,120,1)'); gr.addColorStop(0.25, 'rgba(255,150,60,0.45)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Every held prop, keyed by tool id ('dagger' for the khanjar). T: the texture sets; brass/leather: the hands'. */
export function buildHeldProps(T, base) {
  const additive = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const mats = {
    steel: untextured({ color: 0xd3d6da, metalness: 1, roughness: 0.24 }),
    gold: matFromSet(T.brass, { metalness: 1, normalScale: 0.2, color: 0xffd98a }),
    jade: untextured({ color: 0x86a888, roughness: 0.32 }),
    ruby: untextured({ color: 0x8e0a1c, roughness: 0.15, emissive: 0x2a0006 }),
    brass: base.brass,
    pebble: untextured({ color: 0x857b6c, roughness: 0.78 }),
    wood: matFromSet(T.wood, { normalScale: 0.6, span: 0.08, color: 0xc49a6c }),
    lacRed: untextured({ color: 0xa3161f, roughness: 0.35 }),
    lacYellow: untextured({ color: 0xd9a514, roughness: 0.35 }),
    lacGreen: untextured({ color: 0x1f6a3a, roughness: 0.35 }),
    manja: matFromSet(T.clothPlain, { color: 0xd8507a, normalScale: 1.8, span: 0.02 }),
    glass: untextured({ color: 0x9fc9a7, roughness: 0.06, transparent: true, opacity: 0.38, depthWrite: false }),
    potion: untextured({ color: 0x5c220c, roughness: 0.25, transparent: true, opacity: 0.9, emissive: 0x120400 }),
    cork: matFromSet(T.wood, { normalScale: 1.2, span: 0.03, color: 0xa98a62 }),
    wax: untextured({ color: 0x7e1414, roughness: 0.45 }),
    twine: untextured({ color: 0x9c8058, roughness: 0.9 }),
    paper: untextured({ color: 0xe3d6b6, roughness: 0.95 }),
    ink: untextured({ color: 0x2a2018, roughness: 0.9 }),
    sherbet: untextured({ color: 0xb8405e, roughness: 0.12 }),
    terracotta: matFromSet(T.terracotta, { normalScale: 0.8, span: 0.15 }),
    date: untextured({ color: 0x4a2410, roughness: 0.35 }),
    apricot: untextured({ color: 0xd8862e, roughness: 0.6 }),
    napkin: matFromSet(T.clothStriped, { normalScale: 1.2, span: 0.12 }),
    wick: untextured({ color: 0x3a2e24, roughness: 1 }),
    flameOuter: additive(0xff8a2a, 0.85),
    flameCore: additive(0xfff0c8, 1),
    glow: new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffb060, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    white: matFromSet(T.clothPlain, { color: 0xe9e2cf, normalScale: 1.3, span: 0.12 }),
    saffron: matFromSet(T.clothPlain, { color: 0xd88a26, normalScale: 1.3, span: 0.12 }),
    indigo: matFromSet(T.clothPlain, { color: 0x2f3c78, normalScale: 1.3, span: 0.12 }),
    indigoTwoSided: matFromSet(T.clothPlain, { color: 0x2f3c78, normalScale: 1.3, span: 0.12, side: THREE.DoubleSide }),
    border: matFromSet(T.clothStriped, { color: 0xe0b040, normalScale: 1.0, span: 0.05 }),
    fringe: untextured({ color: 0xc89a3a, roughness: 0.9 }),
  };
  return {
    dagger: buildKhanjar(mats),
    pebbles: buildPebble(mats),
    cord: buildReel(mats),
    sleeping_draught: buildVial(mats),
    tray: buildTray(mats),
    lamp: buildLamp(mats),
    linen: buildLinen(mats),
  };
}
