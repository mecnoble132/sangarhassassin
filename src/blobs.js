// Blob shadows (AAA-ROADMAP.md 5.1, D4): a soft dark disc on the ground under each person, one instanced
// draw call for the scene. On Low they are people's only shadow (the sun's map is static there and people
// cast nothing into it); on Medium and High they add the contact darkening under the feet.
import * as THREE from 'three';
import { peopleRoots, personLod } from './rigidskin.js';

let TEX = null;
function blobTexture() {
  if (TEX) return TEX;
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  TEX = new THREE.CanvasTexture(c);
  return TEX;
}

const _cam = new THREE.Vector3();
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

export class BlobShadows {
  constructor(scene, max = 64) {
    this.scene = scene;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.mat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: blobTexture(), transparent: true, depthWrite: false, opacity: 0.5,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.max = max;
    this.mesh = new THREE.InstancedMesh(geo, this.mat, max);
    this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.mesh.count = 0; this.mesh.name = 'blobShadows';
    scene.add(this.mesh);
  }
  /** opacity: Low 0.5 (the only shadow), Medium/High 0.3 (contact only). */
  setStrength(o) { this.mat.opacity = o; }
  /** Once a frame: the blobs, and each person's distance detail (rigidskin.js personLod). */
  update(camera) {
    if (camera) camera.getWorldPosition(_cam);
    let n = 0;
    for (const root of peopleRoots()) {
      if (n >= this.max) break;
      // only people in this scene, and shown
      let o = root, shown = true;
      while (o.parent) { if (!o.visible) { shown = false; break; } o = o.parent; }
      if (!shown || o !== this.scene) continue;
      root.getWorldPosition(_p);
      if (camera) personLod(root, _p.distanceTo(_cam));
      _p.y += 0.03;
      const r = 0.9 * (root.scale.x || 1);
      _m.compose(_p, FLAT, _s.set(r, r, 1));
      this.mesh.setMatrixAt(n++, _m);
    }
    this.mesh.count = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
