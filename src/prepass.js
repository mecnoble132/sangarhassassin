// Depth pre-pass for the big opaque street geometry (AAA-ROADMAP.md Phase 2 task 4, frame rate on Low).
//
// three sorts opaque objects by material before distance, so walls behind walls are shaded and then painted
// over: in the bazaar gateway view each pixel was shaded 1.8 times on average, and the HD 4600 is limited by
// that shading (fragment-bound). Drawing the merged street meshes (walls, roofs, the ground) into depth first,
// with no colour, lets the main pass shade only what is in front: about 5 ms a frame there (21.4 → 16.3 ms).
//
// The pre-pass draws stand-ins that share the real meshes' geometry (no copy) in a small scene of its own, so it
// costs one short scene walk on the CPU instead of a second walk of the whole city. Each frame they take the
// real mesh's place and visibility (a chunk switching to its stand-in, a door turning). It only takes meshes it
// can draw exactly as the main pass does: one material of a lit or basic kind, opaque, no alpha test, nothing
// that moves vertices in its shader (material.userData.movesVertices: awnings, plants, camels), no morphs or
// displacement, not skinned or instanced. The pre-pass depth is pushed back a hair (polygon offset), so the
// main pass draws the same surfaces over it and writes their exact depth; a stand-in that differed from its mesh
// could only hide what is behind it, never show something wrong in front.
//
// ?prepass=off: no pre-pass (for comparing).
import * as THREE from 'three';

export const PREPASS_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('prepass') === 'off';

const MIN_RADIUS = 0.7; // m: smaller things hide little and would only add vertex work
const _s = new THREE.Vector3();

function depthMaterial(side) {
  return new THREE.MeshBasicMaterial({ colorWrite: false, side, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
}

/** Can this mesh be drawn into depth exactly as the main pass will draw it? */
function eligible(o) {
  if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || o.isBatchedMesh) return false;
  const m = o.material;
  if (!m || Array.isArray(m)) return false;
  if (!(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshBasicMaterial)) return false;
  if (m.transparent || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || !m.depthWrite || !m.depthTest || !m.colorWrite) return false;
  if (m.displacementMap || m.clippingPlanes?.length || m.userData.movesVertices) return false;
  if (o.geometry.morphAttributes.position) return false;
  if (!o.layers.isEnabled(0)) return false;
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  o.getWorldScale(_s);
  return o.geometry.boundingSphere.radius * Math.max(_s.x, _s.y, _s.z) >= MIN_RADIUS;
}

export class DepthPrepass {
  /** roots: groups whose eligible meshes go into the pre-pass (the city's detail chunks and ground). */
  constructor(scene, roots) {
    this.world = scene;
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false; // the stand-ins copy their mesh's matrix (sync)
    this.mats = { [THREE.FrontSide]: depthMaterial(THREE.FrontSide), [THREE.BackSide]: depthMaterial(THREE.BackSide), [THREE.DoubleSide]: depthMaterial(THREE.DoubleSide) };
    this.items = [];
    scene.updateMatrixWorld(true);
    for (const root of roots) root?.traverse((o) => { if (eligible(o)) this.addMesh(o); });
  }

  addMesh(o) {
    const p = new THREE.Mesh(o.geometry, this.mats[o.material.side]);
    p.matrixAutoUpdate = false;
    p.frustumCulled = o.frustumCulled;
    p.name = 'prepass:' + (o.name || o.parent?.name || '');
    // the chain from the mesh up to the scene: all of it must be visible, and still joined, for it to draw
    const chain = [];
    for (let q = o; q && q !== this.world; q = q.parent) chain.push(q);
    this.scene.add(p);
    this.items.push({ o, p, chain });
  }

  /** Each stand-in takes its mesh's place and visibility; matrices must be current (scene.updateMatrixWorld). */
  sync() {
    let n = 0;
    for (const it of this.items) {
      const c = it.chain;
      let vis = true;
      for (let i = 0; i < c.length && vis; i++) vis = c[i].visible && (i + 1 < c.length ? c[i].parent === c[i + 1] : c[i].parent === this.world);
      it.p.visible = vis;
      if (vis) { it.p.matrixWorld.copy(it.o.matrixWorld); n++; }
    }
    return n;
  }

  /** Draw depth only (clears colour and depth); the caller then draws the scene without clearing depth. */
  render(renderer, camera) {
    if (!this.items.length || !this.sync()) return false;
    renderer.autoClear = true;
    renderer.render(this.scene, camera);
    return true;
  }

  get count() { return this.items.length; }

  dispose() {
    for (const m of Object.values(this.mats)) m.dispose();
    this.scene.clear();
    this.items = [];
  }
}
