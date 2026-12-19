// Merge sibling meshes that share a parent and a material into one mesh (fewer draw calls).
// Meshes flagged userData.dynamic (deformed every frame) are left alone.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { keptAttributes } from './render/materials.js';

export function mergeStatic(node) {
  const kids = [...node.children];
  const buckets = new Map();
  for (const c of kids) {
    if (c.isMesh && !c.isInstancedMesh && !c.userData.dynamic && c.children.length === 0) {
      const key = c.material.uuid + (c.matrixWorld.determinant() < 0 ? '-' : '+');
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(c);
    } else mergeStatic(c);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    // keep indices (a part without one gets a plain 0, 1, 2 … index): each shared vertex is shaded once
    const indexed = list.some((m) => m.geometry.index);
    // vertex colours stay when the material reads them (per-person colour: render/materials.js); white where a
    // part has none (parts whose colours don't match in type stay apart: mergeGeometries refuses them)
    const colours = !!list[0].material.vertexColors;
    const keep = keptAttributes(list[0].material); // vertex colours and palette entries where it reads them
    const geos = list.map((m) => {
      m.updateMatrix();
      let g = m.geometry.clone();
      if (indexed && !g.index) {
        const n = g.attributes.position.count, idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
        for (let i = 0; i < n; i++) idx[i] = i;
        g.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
      if (colours && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(m.matrix);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const first = list[0];
    for (const m of list) node.remove(m);
    const mm = new THREE.Mesh(merged, first.material);
    mm.castShadow = list.some((m) => m.castShadow);
    mm.receiveShadow = list.some((m) => m.receiveShadow);
    mm.layers.mask = first.layers.mask;
    mm.frustumCulled = first.frustumCulled;
    node.add(mm);
  }
}
