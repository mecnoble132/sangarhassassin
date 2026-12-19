// Grey-box stand-ins for people, animals and the spice cart. People are recognised by their
// clothes (STORY.md cast table); these simple shapes hold their place until Stage 4 builds real
// NPCs from the guard's body.
import * as THREE from 'three';
import { matFromSet, shared, flat, toPalette, withColour } from '../render/materials.js';
import { makeZebu, mergeChildren } from '../animals.js';

const std = (color, rough = 0.9) => flat(color, rough); // palette colours (render/materials.js)

function shadows(g) { g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return toPalette(g); }

/**
 * A standing person. Origin at the feet, facing −z (like the player at yaw 0).
 * o.robe, o.skin, o.head (scarf/turban colour), o.turban (true: round turban), o.spear (true: a guard's spear)
 */
export function makePerson({ robe = 0x3a3f72, head = 0x2c2f55, skin = 0x9a6a4c, sash = null, turban = false, spear = false, height = 1.75 } = {}) {
  const g = new THREE.Group();
  const k = height / 1.75;
  const robeM = std(robe), headM = std(head), skinM = std(skin, 0.7);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17 * k, 0.33 * k, 1.42 * k, 14), robeM);
  body.position.y = 0.71 * k;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2 * k, 14, 10), robeM);
  chest.scale.set(1.05, 0.75, 0.8); chest.position.y = 1.36 * k;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * k, 0.06 * k, 0.12 * k, 8), skinM);
  neck.position.y = 1.5 * k;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.115 * k, 14, 10), skinM);
  face.scale.set(0.9, 1.1, 0.95); face.position.y = 1.62 * k;
  const wrap = new THREE.Mesh(turban ? new THREE.TorusGeometry(0.1 * k, 0.055 * k, 8, 16) : new THREE.SphereGeometry(0.13 * k, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), headM);
  if (turban) { wrap.rotation.x = Math.PI / 2; wrap.position.y = 1.7 * k; } else { wrap.position.y = 1.6 * k; wrap.position.z = 0.015; }
  g.add(body, chest, neck, face, wrap);
  if (turban) { const top = new THREE.Mesh(new THREE.SphereGeometry(0.1 * k, 12, 8), headM); top.scale.y = 0.6; top.position.y = 1.74 * k; g.add(top); }
  if (sash) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.21 * k, 0.23 * k, 0.1 * k, 14), std(sash)); s.position.y = 1.0 * k; g.add(s); }
  // arms hanging by the sides
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * k, 0.065 * k, 0.62 * k, 8), robeM);
    arm.position.set(sx * 0.24 * k, 1.12 * k, 0); arm.rotation.z = sx * 0.12;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.05 * k, 8, 6), skinM);
    hand.position.set(sx * 0.28 * k, 0.8 * k, 0);
    g.add(arm, hand);
  }
  if (spear) {
    const sp = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 2.2, 6), std(0x5a3e28, 0.8));
    shaft.position.y = 1.1;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.24, 6), flat(0x9a9690, 0.35, { metalness: 1 }));
    tip.position.y = 2.32;
    sp.add(shaft, tip);
    sp.position.set(0.3 * k, 0.05, -0.05);
    g.add(sp);
    g.userData.spear = sp;
  }
  return shadows(g);
}

/** A resting camel (lying down, legs folded), facing −z. */
export function makeCamel(color = 0xa27e58) {
  const g = new THREE.Group(), m = std(color);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), m);
  body.scale.set(0.85, 0.75, 1.5); body.position.y = 0.62;
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8), m);
  hump.scale.set(0.9, 0.9, 1.2); hump.position.set(0, 1.05, 0.1);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 1.1, 10), m);
  neck.position.set(0, 1.05, -0.95); neck.rotation.x = -0.75;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), m);
  head.scale.set(0.75, 0.8, 1.6); head.position.set(0, 1.5, -1.35);
  const blanket = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.06, 1.2), std(0x8a2e24));
  blanket.position.set(0, 1.0, 0.25); blanket.rotation.x = 0.05;
  g.add(body, hump, neck, head, blanket);
  for (const [x, z] of [[-0.42, -0.55], [0.42, -0.55], [-0.42, 0.6], [0.42, 0.6]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.75, 8), m);
    leg.rotation.x = Math.PI / 2; leg.position.set(x, 0.1, z);
    g.add(leg);
  }
  return shadows(g);
}

/** An ox standing in its yoke, facing −z. Origin at its feet, under the middle of the body. */
export function makeOx(color = 0xd8cbb4) {
  const g = new THREE.Group(), m = std(color);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.85, 1.8), m);
  body.position.y = 1.05;
  const hump = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), m);
  hump.position.set(0, 1.5, -0.55);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 0.6), m);
  head.position.set(0, 1.15, -1.1); head.rotation.x = 0.4;
  const hornM = std(0x2a221c, 0.6);
  for (const sx of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.35, 6), hornM);
    horn.position.set(sx * 0.2, 1.45, -1.05); horn.rotation.z = -sx * 0.5;
    g.add(horn);
  }
  for (const [x, z] of [[-0.28, -0.7], [0.28, -0.7], [-0.28, 0.7], [0.28, 0.7]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.7, 8), m);
    leg.position.set(x, 0.35, z);
    g.add(leg);
  }
  g.add(body, hump, head);
  return shadows(g);
}

/**
 * Lakshmi Bai's spice cart with its ox. Origin at the middle of the cart bed on the ground, facing −z
 * (the ox walks ahead, towards −z). Slatted sides with gaps Azar can look through.
 * Returns { group, wheels, hideEye } where hideEye is the local camera position for Azar under the sacks.
 */
export function makeSpiceCart(T) {
  const g = new THREE.Group();
  const wood = matFromSet(T.wood, { normalScale: 1.0, color: 0x9a826a });
  const dark = matFromSet(T.wood, { normalScale: 1.0, color: 0x5e4d3e });
  const burlap = matFromSet(T.clothPlain, { color: 0xb49a76, normalScale: 1.4, span: 0.6 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  const L = 3.0, W = 1.7, bed = 0.78;
  add(new THREE.BoxGeometry(W, 0.1, L), wood, 0, bed, 0);
  // slatted sides and back: posts with gaps between the boards
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const z = -L / 2 + 0.1 + i * ((L - 0.2) / 13);
      add(new THREE.BoxGeometry(0.05, 0.62, 0.09), dark, sx * (W / 2 - 0.03), bed + 0.36, z);
    }
    add(new THREE.BoxGeometry(0.07, 0.07, L), wood, sx * (W / 2 - 0.03), bed + 0.68, 0);
  }
  for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(0.09, 0.62, 0.05), dark, -W / 2 + 0.12 + i * ((W - 0.24) / 7), bed + 0.36, L / 2 - 0.03);
  add(new THREE.BoxGeometry(W, 0.55, 0.06), wood, 0, bed + 0.32, -L / 2 + 0.03);
  // axle, wheels and the shafts to the yoke
  add(new THREE.CylinderGeometry(0.05, 0.05, W + 0.5, 8), dark, 0, 0.72, 0.3).rotation.z = Math.PI / 2;
  const wheels = [];
  for (const sx of [-1, 1]) {
    const wh = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.05, 6, 20), dark);
    wh.add(rim);
    for (let k = 0; k < 6; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.32, 0.04), dark); sp.rotation.z = (k / 6) * Math.PI; wh.add(sp); }
    wh.rotation.y = Math.PI / 2;
    wh.position.set(sx * (W / 2 + 0.17), 0.72, 0.3);
    g.add(wh); wheels.push(wh);
  }
  for (const sx of [-1, 1]) { const s = add(new THREE.BoxGeometry(0.07, 0.07, 2.4), dark, sx * 0.45, 0.95, -L / 2 - 1.1); s.rotation.x = -0.05; }
  add(new THREE.BoxGeometry(1.2, 0.1, 0.1), dark, 0, 1.45, -L / 2 - 2.1);
  // sacks of saffron and cloves heaped on the bed (Azar lies under the ones at the back)
  const sack = new THREE.SphereGeometry(0.32, 12, 8);
  const sacks = [[-0.4, 0.2, -1.0], [0.35, 0.2, -1.05], [0, 0.42, -0.75], [-0.45, 0.2, -0.3], [0.45, 0.22, -0.25], [-0.3, 0.2, 0.55], [0.1, 0.5, 0.3], [-0.45, 0.48, 0.95], [0.45, 0.45, 1.05], [0.0, 0.68, 0.85]];
  sacks.forEach(([x, y, z], i) => { const m = add(sack, burlap, x, bed + y, z); m.scale.set(1.15, 0.7 + (i % 3) * 0.08, 0.95); m.rotation.y = i * 0.7; });
  shadows(g);
  mergeChildren(g); // slats, sacks and wheel spokes: one mesh per material
  // a zebu ox between the shafts, its neck under the yoke (in front of its hump)
  const ox = makeZebu(T, { color: 0xb8ae9c });
  ox.position.set(0, 0, -L / 2 - 1.45);
  g.add(ox);
  // Azar lies on the bed at the back, head by the right-hand slats
  return { group: g, wheels, ox, hideEye: new THREE.Vector3(0.15, bed + 0.36, 0.75), length: L, width: W };
}

/** A small flame (bright, unlit) for torches and the campfire. Scale it with the torch's flicker. */
export function makeFlame(size = 1) {
  // white vertex colours: the flames draw with the guards' view cone's program instead of one of their own
  const m = new THREE.Mesh(withColour(new THREE.ConeGeometry(0.09 * size, 0.32 * size, 8), new THREE.Color(1, 1, 1)),
    shared('flame', () => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setRGB(5, 2.2, 0.6), transparent: true, opacity: 0.9, depthWrite: false, fog: false })));
  m.userData.noAO = true;
  m.geometry.translate(0, 0.16 * size, 0);
  return m;
}
