// Trial only, not part of the game: three oil lamps side by side in the running scene.
// In the dev server console:  (await import('/assets/trials/lamp/compare.js')).place(window.__game)
// Left: the palace's current dish. Middle: the Sculta model. Right: the same design written in three.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fetchGLB, buildGLB } from '../../../src/glb.js';
import { matFromSet } from '../../../src/render/materials.js';

const lathe = (pts, segs) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);

function threeLamp() {
  const bowl = lathe([[0, 0], [0.062, 0], [0.066, 0.006], [0.05, 0.012], [0.028, 0.02], [0.025, 0.028], [0.036, 0.032],
    [0.075, 0.038], [0.112, 0.052], [0.128, 0.068], [0.134, 0.074], [0.13, 0.08], [0.118, 0.078], [0.104, 0.064],
    [0.07, 0.052], [0.02, 0.048], [0, 0.048]], 32);
  const s = new THREE.Shape();
  s.moveTo(0.118, -0.03); s.lineTo(0.178, -0.008); s.lineTo(0.178, 0.008); s.lineTo(0.118, 0.03);
  const spout = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0.076, 0);
  const ring = new THREE.TorusGeometry(0.028, 0.006, 6, 20).translate(-0.155, 0.066, 0);
  const wick = new THREE.CylinderGeometry(0.007, 0.007, 0.04, 8).translate(0, 0.064, 0);
  const beads = Array.from({ length: 16 }, (_, i) => {
    const a = THREE.MathUtils.degToRad(i * 22.5 + 11.25);
    return new THREE.SphereGeometry(0.0065, 8, 6).translate(0.1335 * Math.cos(a), 0.071, 0.1335 * Math.sin(a));
  });
  return mergeGeometries([bowl, spout, ring, wick, ...beads].map((g) => (g.index ? g.toNonIndexed() : g)));
}

export async function place(api, { at, yaw, gap = 0.45 } = {}) {
  const { scene: sculta } = buildGLB(await fetchGLB('/assets/trials/lamp/lamp.glb'));
  let geo; sculta.traverse((o) => { if (o.isMesh) geo = o.geometry; });
  const brass = matFromSet(api.game.T.brass, { metalness: 1, normalScale: 0.4 });
  const current = lathe([[0.02, 0], [0.11, 0.02], [0.13, 0.06], [0.1, 0.07]], 12);
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const group = new THREE.Group();
  group.name = 'lampTrial';
  [current, geo, threeLamp()].forEach((g, i) => {
    const m = new THREE.Mesh(g, brass);
    m.position.copy(at).addScaledVector(right, (i - 1) * gap);
    m.rotation.y = yaw - Math.PI / 2 + 2.3; // spout and ring both in view
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  });
  api.scene.getObjectByName('lampTrial')?.removeFromParent();
  api.scene.add(group);
  return group.children.map((m) => (m.geometry.index ?? m.geometry.attributes.position).count / 3);
}
