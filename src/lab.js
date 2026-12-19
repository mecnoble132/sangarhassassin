// Inspection page for the sculpted models (not part of the game). Open lab.html?m=hand
import * as THREE from 'three';
import { SkinnedHand, buildHandAssets, nailMaterial } from './handmesh.js';
import { skinShading } from './sdfmesh.js';
import { buildGuardHead, EYES, EYE_R } from './headmesh.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(devicePixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2622);
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.01, 10);
camera.position.set(0, 0.1, 0.5);
// minimal orbit: drag to rotate, wheel to zoom
const controls = { target: new THREE.Vector3(0, 0.08, 0), yaw: 0, pitch: 0.2, dist: 0.5,
  update() { const c = Math.cos(this.pitch); camera.position.set(this.target.x + Math.sin(this.yaw) * c * this.dist, this.target.y + Math.sin(this.pitch) * this.dist, this.target.z + Math.cos(this.yaw) * c * this.dist); camera.lookAt(this.target); } };
let drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => { if (!drag) return; controls.yaw -= (e.clientX - drag[0]) * 0.01; controls.pitch = Math.max(-1.5, Math.min(1.5, controls.pitch + (e.clientY - drag[1]) * 0.01)); drag = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('wheel', (e) => { controls.dist *= Math.exp(e.deltaY * 0.001); });
scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x4a3020, 0.8));
const sun = new THREE.DirectionalLight(0xffe2c0, 2.6); sun.position.set(0.6, 1, 0.8); scene.add(sun);
const rim = new THREE.DirectionalLight(0xffa060, 1.2); rim.position.set(-1, 0.3, -0.8); scene.add(rim);

const info = document.getElementById('info');
const P = new URLSearchParams(location.search);
window.lab = { scene, camera, controls, renderer, THREE };

const skin = skinShading(new THREE.MeshStandardMaterial({ color: 0xc89a80, roughness: 0.6, vertexColors: true }));
const nails = nailMaterial();
const t0 = performance.now();
const hands = [];
if (P.get('m') === 'head') {
  const H = buildGuardHead(parseFloat(P.get('cell') || '0.0018'));
  info.textContent = `head: ${H.head.attributes.position.count} + veil ${H.veil.attributes.position.count} + turban ${H.turban.attributes.position.count} verts, ${Math.round(performance.now() - t0)} ms`;
  const g = new THREE.Group(); scene.add(g); g.position.y = 0.08;
  const hs = skinShading(new THREE.MeshStandardMaterial({ color: 0x9a6c52, roughness: 0.62, vertexColors: true }));
  g.add(new THREE.Mesh(H.head, hs));
  g.add(new THREE.Mesh(H.veil, new THREE.MeshStandardMaterial({ color: 0x56607e, roughness: 0.9 })));
  g.add(new THREE.Mesh(H.turban, new THREE.MeshStandardMaterial({ color: 0xd88d2a, roughness: 0.85, vertexColors: true })));
  const bm = new THREE.MeshStandardMaterial({ color: 0x160e0a, roughness: 0.95 });
  H.brows.forEach((b) => g.add(new THREE.Mesh(b, bm)));
  const et = new THREE.CanvasTexture(H.eyeCanvas); et.colorSpace = THREE.SRGBColorSpace;
  const em = new THREE.MeshStandardMaterial({ map: et, roughness: 0.12 });
  for (const e of EYES) { const m = new THREE.Mesh(new THREE.SphereGeometry(EYE_R, 20, 14), em); m.position.set(...e); g.add(m); }
  if (P.has('bare')) g.children[1].visible = g.children[2].visible = false;
  controls.target.set(0, 0.08, 0);
} else {
const assets = buildHandAssets(parseFloat(P.get('cell') || '0.0016'));
info.textContent = `hand: ${assets.verts} verts, ${Math.round(performance.now() - t0)} ms`;
for (const [i, curl] of [[-1, 0.0], [0, 0.45], [1, 0.95]]) {
  const h = new SkinnedHand(assets, skin, nails);
  const g = new THREE.Group(); g.position.x = i * 0.17; scene.add(g);
  g.add(h.root, h.forearm, h.mesh);
  h.pose([curl, curl + 0.05, curl + 0.1, curl + 0.15], { abd: 0.2, opp: curl * 0.8, curl: curl * 0.7 }, 1 - curl * 0.5);
  hands.push(h);
}
if (P.has('rest')) { const m = new THREE.Mesh(assets.geometry, skin); m.position.x = -0.34; scene.add(m); }
}
window.lab.hands = hands;
window.lab.setView = (yaw, pitch, dist, tx = 0, ty = 0.08, tz = 0) => { Object.assign(controls, { yaw, pitch, dist }); controls.target.set(tx, ty, tz); controls.update(); };

function frame() { requestAnimationFrame(frame); controls.update(); renderer.render(scene, camera); }
frame();
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
