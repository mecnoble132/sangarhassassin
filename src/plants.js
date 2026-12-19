// Plants: a small pomegranate-like tree in the planter, potted bushes, spiky plants and weeds.
// Leaves and blades are instanced; a vertex-shader flutter adds wind.
import * as THREE from 'three';
import { mulberry32 } from './utils.js';
import { matFromSet } from './render/materials.js';
import { mergeStatic } from './merge.js';

const windUniform = { value: 0 };

function windMaterial(params, amount = 1) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (sh) => {
    THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(m, sh); // the shared uniforms first (render/sangarh.glsl.js)
    sh.uniforms.uTime = windUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float ph = ip.x * 1.7 + ip.z * 1.3 + ip.y * 2.1;
          float tipW = clamp(position.z / 0.12, 0.0, 1.0) * ${amount.toFixed(2)};
          transformed.y += (sin(uTime * 2.3 + ph) * 0.6 + sin(uTime * 4.1 + ph * 1.7) * 0.4) * 0.018 * tipW;
          transformed.x += sin(uTime * 1.7 + ph * 0.7) * 0.01 * tipW;
        #endif`);
  };
  m.customProgramCacheKey = () => 'wind' + amount;
  m.userData.movesVertices = true; // wind in the shader: no depth pre-pass (prepass.js)
  return m;
}

function leafGeometry(L = 0.12, W = 0.045) {
  // folded leaf: midrib raised, tapered tip; along +z
  const v = [
    0, 0, 0,
    -W * 0.8, 0.0, L * 0.3, 0, 0.012, L * 0.3, W * 0.8, 0.0, L * 0.3,
    -W, 0.002, L * 0.6, 0, 0.014, L * 0.6, W, 0.002, L * 0.6,
    0, 0.004, L,
  ];
  const idx = [0, 2, 1, 0, 3, 2, 1, 2, 5, 1, 5, 4, 2, 3, 6, 2, 6, 5, 4, 5, 7, 5, 6, 7];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function bladeGeometry(L = 0.35, W = 0.02) {
  // tapered blade along +z with a curve upward (y) — later oriented upright
  const segs = 5, v = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = W * (1 - t * 0.9);
    const z = t * L, y = Math.sin(t * 1.2) * L * 0.25;
    v.push(-w, y, z, w, y, z);
  }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Tapered tube along a curve with UVs (u along length, v around) for bark.
function taperTube(curve, r0, r1, tubSeg = 12, radSeg = 8) {
  const frames = curve.computeFrenetFrames(tubSeg, false);
  const pos = [], nor = [], uv = [], idx = [];
  const len = curve.getLength();
  for (let i = 0; i <= tubSeg; i++) {
    const t = i / tubSeg;
    const P = curve.getPointAt(t);
    const N = frames.normals[i], Bn = frames.binormals[i];
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j <= radSeg; j++) {
      const a = (j / radSeg) * Math.PI * 2;
      const nx = Math.cos(a) * N.x + Math.sin(a) * Bn.x;
      const ny = Math.cos(a) * N.y + Math.sin(a) * Bn.y;
      const nz = Math.cos(a) * N.z + Math.sin(a) * Bn.z;
      const bump = 1 + 0.08 * Math.sin(a * 3 + t * 7);
      pos.push(P.x + nx * r * bump, P.y + ny * r * bump, P.z + nz * r * bump);
      nor.push(nx, ny, nz);
      uv.push(t * len, (j / radSeg) * Math.PI * 2 * r * 1.5);
    }
  }
  for (let i = 0; i < tubSeg; i++) for (let j = 0; j < radSeg; j++) {
    const a = i * (radSeg + 1) + j, b = a + radSeg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function buildPlants(scene, T, world, quality) {
  const rnd = mulberry32(77);
  const leafMat = windMaterial({ color: 0xffffff, roughness: 0.62, side: THREE.DoubleSide }, 1);
  const bladeMat = windMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide }, 2.5);
  const barkMat = matFromSet(T.wood, { color: 0x6e6256, normalScale: 1.5 });

  const leaves = [];   // {m: Matrix4, c: Color}
  const blades = [];
  const tmpO = new THREE.Object3D();
  const addLeaf = (p, dir, s, col) => {
    tmpO.position.copy(p);
    tmpO.lookAt(p.clone().add(dir));
    tmpO.rotateZ(rnd() * Math.PI * 2);
    tmpO.rotateX(-0.3 - rnd() * 0.5);
    tmpO.scale.setScalar(s);
    tmpO.updateMatrix();
    leaves.push({ m: tmpO.matrix.clone(), c: col });
  };
  const green = (k = 0) => new THREE.Color().setRGB(0.16 + rnd() * 0.1 + k * 0.1, 0.26 + rnd() * 0.14 + k * 0.05, 0.08 + rnd() * 0.06, THREE.SRGBColorSpace);

  // ---------------- tree in the planter
  const { planter } = world;
  const base = new THREE.Vector3(planter.x + 0.1, planter.h + 0.03, planter.z - 0.05);
  const trunkCurve = new THREE.CatmullRomCurve3([
    base.clone(), base.clone().add(new THREE.Vector3(0.1, 0.8, 0.05)), base.clone().add(new THREE.Vector3(-0.05, 1.6, 0.12)), base.clone().add(new THREE.Vector3(0.05, 2.3, 0.0)),
  ]);
  const trunkParts = [taperTube(trunkCurve, 0.15, 0.08, 14, 10)];
  const tips = [];
  const top = trunkCurve.getPointAt(1);
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + rnd() * 0.5;
    const out = 0.9 + rnd() * 0.7, up = 0.5 + rnd() * 0.9;
    const start = trunkCurve.getPointAt(0.65 + rnd() * 0.35);
    const mid = start.clone().add(new THREE.Vector3(Math.cos(a) * out * 0.5, up * 0.6, Math.sin(a) * out * 0.5));
    const end = start.clone().add(new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out));
    trunkParts.push(taperTube(new THREE.CatmullRomCurve3([start, mid, end]), 0.06, 0.015, 8, 6));
    tips.push(end, mid);
  }
  tips.push(top.clone().add(new THREE.Vector3(0, 0.6, 0)));
  const woody = new THREE.Group();
  scene.add(woody);
  for (const g of trunkParts) {
    const m = new THREE.Mesh(g, barkMat);
    m.castShadow = true; m.receiveShadow = true;
    woody.add(m);
  }
  const canopyC = top.clone().add(new THREE.Vector3(0, 0.5, 0));
  for (const tip of tips) {
    const n = Math.round(140 * quality.grass + 60);
    for (let k = 0; k < n; k++) {
      const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.4, rnd() - 0.5).normalize();
      const p = tip.clone().addScaledVector(d, Math.cbrt(rnd()) * 0.55);
      const outDir = p.clone().sub(canopyC).normalize().add(new THREE.Vector3(0, 0.5, 0));
      addLeaf(p, outDir, 0.9 + rnd() * 0.6, green(0));
    }
  }
  // a few fruits
  const fruitMat = new THREE.MeshStandardMaterial({ color: 0x9a2a1a, roughness: 0.45 });
  const fruitGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const fruits = new THREE.InstancedMesh(fruitGeo, fruitMat, 14);
  for (let k = 0; k < 14; k++) {
    const tip = tips[Math.floor(rnd() * tips.length)];
    tmpO.position.copy(tip).add(new THREE.Vector3(rnd() - 0.5, -0.2 - rnd() * 0.3, rnd() - 0.5).multiplyScalar(0.8));
    tmpO.scale.setScalar(0.8 + rnd() * 0.5); tmpO.rotation.set(0, 0, 0); tmpO.updateMatrix();
    fruits.setMatrixAt(k, tmpO.matrix);
  }
  fruits.castShadow = true;
  scene.add(fruits);
  // fallen leaves on the soil and around the planter
  for (let k = 0; k < 60; k++) {
    const p = new THREE.Vector3(planter.x + (rnd() - 0.5) * 4.2, 0.012, planter.z + (rnd() - 0.5) * 4.2);
    if (Math.abs(p.x - planter.x) < planter.s / 2 + 0.05 && Math.abs(p.z - planter.z) < planter.s / 2 + 0.05) p.y = planter.h + 0.06;
    tmpO.position.copy(p); tmpO.rotation.set(0, rnd() * 6.28, 0); tmpO.scale.setScalar(0.9 + rnd() * 0.4); tmpO.updateMatrix();
    leaves.push({ m: tmpO.matrix.clone(), c: new THREE.Color().setRGB(0.42 + rnd() * 0.15, 0.32 + rnd() * 0.1, 0.12, THREE.SRGBColorSpace) });
  }

  // ---------------- potted plants: leafy bushes and spiky plants
  world.pottedSpots.forEach(([x, z], i) => {
    const c = new THREE.Vector3(x, 0.62, z);
    if (i % 3 === 2) {
      // spiky plant (blades)
      for (let k = 0; k < 34; k++) {
        const a = rnd() * Math.PI * 2;
        tmpO.position.set(x + Math.cos(a) * 0.06, 0.6, z + Math.sin(a) * 0.06);
        tmpO.rotation.set(0, 0, 0);
        tmpO.lookAt(tmpO.position.clone().add(new THREE.Vector3(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25)));
        tmpO.rotateZ(rnd() * 6.28);
        tmpO.scale.set(1.4, 1.4, 1.6 + rnd() * 1.2);
        tmpO.updateMatrix();
        blades.push({ m: tmpO.matrix.clone(), c: new THREE.Color().setRGB(0.18 + rnd() * 0.06, 0.32 + rnd() * 0.1, 0.12, THREE.SRGBColorSpace) });
      }
    } else {
      const n = Math.round(320 * quality.grass + 120);
      for (let k = 0; k < n; k++) {
        const d = new THREE.Vector3(rnd() - 0.5, rnd() * 0.9 - 0.15, rnd() - 0.5).normalize();
        const p = c.clone().add(new THREE.Vector3(0, 0.3, 0)).addScaledVector(d, Math.pow(rnd(), 0.6) * 0.4);
        addLeaf(p, d.clone().add(new THREE.Vector3(0, 0.4, 0)), 0.5 + rnd() * 0.3, green(0.3));
      }
      // stems
      for (let k = 0; k < 5; k++) {
        const g = new THREE.CylinderGeometry(0.008, 0.012, 0.5, 4);
        const m = new THREE.Mesh(g, barkMat);
        m.position.set(x + (rnd() - 0.5) * 0.15, 0.85, z + (rnd() - 0.5) * 0.15);
        m.rotation.set((rnd() - 0.5) * 0.6, 0, (rnd() - 0.5) * 0.6);
        m.castShadow = true; m.receiveShadow = true;
        woody.add(m);
      }
    }
  });

  // ---------------- weeds along wall bases and in paving joints
  const nTufts = Math.round(140 * quality.grass);
  for (let t = 0; t < nTufts; t++) {
    let x, z;
    if (rnd() < 0.75) {
      const side = Math.floor(rnd() * 4), s = rnd() * 28 - 14;
      const d = 14.82 - rnd() * 0.12;
      if (side === 0) { x = s; z = -d; } else if (side === 1) { x = s; z = d; } else if (side === 2) { x = d; z = s; } else { x = -d; z = s; }
      if (side === 0 && Math.abs(x) < 12.9) continue; // arcade plinth
      if (side === 3 && Math.abs(z) < 4) continue;
    } else { x = rnd() * 26 - 13; z = rnd() * 26 - 13; if (Math.hypot(x, z) < 3.6) continue; }
    const n = 4 + Math.floor(rnd() * 5);
    const dry = rnd();
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2;
      tmpO.position.set(x + (rnd() - 0.5) * 0.06, 0.0, z + (rnd() - 0.5) * 0.06);
      tmpO.rotation.set(0, 0, 0);
      tmpO.lookAt(tmpO.position.clone().add(new THREE.Vector3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5)));
      tmpO.rotateZ(rnd() * 6.28);
      tmpO.scale.set(0.7, 0.7, 0.35 + rnd() * 0.5);
      tmpO.updateMatrix();
      blades.push({ m: tmpO.matrix.clone(), c: new THREE.Color().setRGB(0.32 + dry * 0.25, 0.36 + dry * 0.1, 0.12 + dry * 0.06, THREE.SRGBColorSpace) });
    }
  }

  mergeStatic(woody);
  const leafMesh = new THREE.InstancedMesh(leafGeometry(), leafMat, leaves.length);
  leaves.forEach((l, i) => { leafMesh.setMatrixAt(i, l.m); leafMesh.setColorAt(i, l.c); });
  leafMesh.castShadow = true; leafMesh.receiveShadow = true;
  leafMesh.computeBoundingSphere();
  scene.add(leafMesh);
  const bladeMesh = new THREE.InstancedMesh(bladeGeometry(), bladeMat, blades.length);
  blades.forEach((l, i) => { bladeMesh.setMatrixAt(i, l.m); bladeMesh.setColorAt(i, l.c); });
  bladeMesh.castShadow = true; bladeMesh.receiveShadow = true;
  bladeMesh.computeBoundingSphere();
  scene.add(bladeMesh);

  return {
    update(t) { windUniform.value = t; },
    canopy: { x: canopyC.x, z: canopyC.z, y0: 2.0, y1: 4.2, r: 1.5 },
  };
}
