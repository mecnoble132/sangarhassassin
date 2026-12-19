// The city's small life (AAA-ROADMAP.md Phase 4, task 4; A14): two flocks of pigeons, over the loft and over
// the chowk, and the dust Azar kicks up running and landing. (The cloth that stirs in the wind is hung by the
// scenes that own it: userData.hang on a bolt piece, world.js flush.)
//
// The flocks are one instanced draw, the wings flapped in the vertex shader; they roost at night. The dust is
// one pooled set of soft points, recycled. Neither makes noise, blocks sight or collides.
import * as THREE from 'three';
import { ParticleSet } from '../effects.js';
import { mulberry32 } from '../utils.js';

const CHOWK = new THREE.Vector3(6, 13, -133);

// ------------------------------------------------------------------ pigeons

/** One bird, nose towards +z: a body and tail, and two wings whose tips the shader lifts and drops. */
function birdGeometry() {
  const p = [];
  const tri = (a, b, c) => p.push(...a, ...b, ...c);
  const nose = [0, 0, 0.17], back = [0, 0.03, -0.04], belly = [0, -0.05, 0], tail = [0, 0, -0.14];
  for (const s of [-1, 1]) {
    const side = [s * 0.045, 0, 0];
    tri(nose, side, back); tri(back, side, tail); tri(nose, belly, side); tri(side, belly, tail);
    tri([s * 0.03, 0.01, 0.07], [s * 0.34, 0.01, -0.02], [s * 0.03, 0.01, -0.07]); // the wing
  }
  tri(tail, [-0.06, 0, -0.23], [0.06, 0, -0.23]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return g;
}

class Flocks {
  constructor(scene, homes) {
    const rnd = mulberry32(83);
    this.time = { value: 0 };
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uFlap = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFlap; attribute float aPhase;')
        // most of the time they beat their wings, now and then they glide
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float beat = smoothstep( -0.5, 0.1, sin( uFlap * 0.7 + aPhase * 3.0 ) );
          transformed.y += abs( position.x ) * ( sin( uFlap * 17.0 + aPhase * 11.0 ) * beat * 0.75 + 0.12 );`);
    };
    mat.customProgramCacheKey = () => 'pigeons';
    this.birds = [];
    for (const h of homes) for (let i = 0; i < h.n; i++) {
      this.birds.push({
        home: h, a: rnd() * 0.9, r: h.r * (0.8 + rnd() * 0.35), y: (rnd() - 0.5) * 1.6,
        off: rnd() * 6.3, speed: h.speed * (0.96 + rnd() * 0.08),
      });
    }
    const geo = birdGeometry();
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(this.birds.map((b) => b.off)), 1));
    this.mesh = new THREE.InstancedMesh(geo, mat, this.birds.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // the city's pigeons: blue-grey, some slate, a few white
    const c = new THREE.Color();
    this.birds.forEach((b, i) => this.mesh.setColorAt(i, c.set([0x6f7480, 0x6f7480, 0x50545e, 0xd9d4c8][Math.floor(rnd() * 4)])));
    this.mat = mat;
    this.mesh.name = 'pigeons';
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    scene.add(this.mesh);
    this.dummy = new THREE.Object3D();
    this.dummy.rotation.order = 'YXZ';
  }

  /** kind: 'day' | 'dusk' | 'night'. The material is unlit, so the hour dims it here. */
  setTime(kind) {
    this.mesh.visible = kind !== 'night';
    this.mat.color.setScalar(kind === 'day' ? 1 : 0.5);
  }

  update(t) {
    if (!this.mesh.visible) return;
    this.time.value = t;
    const d = this.dummy;
    this.birds.forEach((b, i) => {
      const h = b.home;
      // round a centre that itself drifts, so the circle never quite repeats
      const a = t * b.speed / h.r + b.a + h.phase;
      const cx = h.at.x + Math.sin(t * 0.07 + h.phase) * h.drift, cz = h.at.z + Math.cos(t * 0.053 + h.phase) * h.drift;
      const r = b.r + Math.sin(t * 0.6 + b.off) * 0.7;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const y = h.at.y + b.y + Math.sin(a * 0.5 + h.phase) * 1.6 + Math.sin(t * 1.3 + b.off) * 0.25;
      d.position.set(x, y, z);
      d.rotation.set(-Math.cos(a * 0.5 + h.phase) * 0.12, -a, 0.35); // nose along the circle, banked into the turn
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ dust

const PUFFS = 64;
// [r, g, b, strength]. Kept dark: the points blend premultiplied and are converted to sRGB afterwards, which
// lifts a faint puff a long way; anything near the true colour of dust glows like a lamp.
const TINT = { earth: [0.11, 0.072, 0.042, 1], stone: [0.095, 0.075, 0.058, 0.8], wood: [0.07, 0.05, 0.032, 0.6] };

class Puffs {
  constructor(scene, sprite, camera, renderer) {
    this.camera = camera; this.renderer = renderer;
    this.scale = { value: 800 };
    this.set = new ParticleSet(PUFFS, sprite, false, this.scale);
    this.set.points.name = 'dust_puffs';
    this.set.points.userData.noAO = true;
    this.set.points.visible = false;
    scene.add(this.set.points);
    this.p = Array.from({ length: PUFFS }, () => ({ life: 1, max: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, a: 0 }));
    this.next = 0;
    this.live = 0;
    this.light = 1;
    this.rnd = mulberry32(17);
    this.size = new THREE.Vector2();
  }

  setTime(kind) { this.light = kind === 'day' ? 1 : kind === 'dusk' ? 0.55 : 0.18; }

  /** n puffs at `at` (the feet), thrown out to `spread` m/s; size in metres. */
  burst(surface, at, n, spread, size, alpha) {
    const tint = TINT[surface];
    if (!tint) return; // water, cloth, grass: no dust
    const rnd = this.rnd;
    for (let k = 0; k < n; k++) {
      const i = this.next++ % PUFFS, p = this.p[i];
      const a = (k / n) * Math.PI * 2 + rnd() * 0.8, v = spread * (0.5 + rnd() * 0.7);
      p.x = at.x + Math.cos(a) * 0.3; p.y = at.y + 0.07; p.z = at.z + Math.sin(a) * 0.3;
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = 0.2 + rnd() * 0.3 * (1 + spread * 0.5);
      p.life = 0; p.max = 0.6 + rnd() * 0.6; p.size = size * (0.7 + rnd() * 0.6); p.a = alpha * tint[3];
      this.set.color[i * 3] = tint[0] * this.light; this.set.color[i * 3 + 1] = tint[1] * this.light; this.set.color[i * 3 + 2] = tint[2] * this.light;
    }
    this.live = 1.3;
  }

  update(dt) {
    this.set.points.visible = this.live > 0;
    if (this.live <= 0) return;
    this.live -= dt;
    this.scale.value = this.renderer.getDrawingBufferSize(this.size).y / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    const S = this.set, drag = Math.exp(-3.5 * dt);
    this.p.forEach((p, i) => {
      p.life += dt;
      if (p.life >= p.max) { S.alpha[i] = 0; return; }
      p.vx *= drag; p.vz *= drag; p.vy *= drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = p.life / p.max;
      S.pos[i * 3] = p.x; S.pos[i * 3 + 1] = p.y; S.pos[i * 3 + 2] = p.z;
      S.size[i] = p.size * (0.5 + k * 1.1);
      S.alpha[i] = p.a * (1 - k) * Math.min(1, k * 8);
    });
    S.flush();
  }
}

// ------------------------------------------------------------------ all of it

export class Ambient {
  /** loftAt: the top of the pigeon tower's flag pole. */
  constructor(city, loftAt) {
    const g = city.game;
    this.flocks = new Flocks(city.scene, [
      { at: new THREE.Vector3(loftAt.x, loftAt.y - 0.5, loftAt.z), n: 22, r: 9, speed: 6.5, drift: 4, phase: 0 },
      { at: CHOWK, n: 16, r: 12, speed: 6, drift: 6, phase: 2.4 },
    ]);
    this.puffs = new Puffs(city.scene, g.T.sprite, g.camera, g.renderer);
  }

  setTime(kind) { this.flocks.setTime(kind); this.puffs.setTime(kind); }

  /** A foot on the ground: a running step (loud 1) or a landing. Walking and creeping raise nothing. */
  footfall(surface, loud, pos, kind) {
    if (kind === 'land') this.puffs.burst(surface, pos, 6 + Math.round(loud * 12), 2.5 + loud * 2.5, 0.55 + loud * 0.45, 0.55);
    else if (loud >= 0.9) this.puffs.burst(surface, pos, 3, 0.35, 0.3, 0.4);
  }

  update(dt, t) {
    this.flocks.update(t);
    this.puffs.update(dt);
  }
}
