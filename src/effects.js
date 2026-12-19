// Flames, embers, smoke, dust motes, fountain spray, falling water sheet and the water surface.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mulberry32 } from './utils.js';
import { SUN_DIR } from './world.js';

export const NOISE_GLSL = /* glsl */`
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm3(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.1+3.1)*0.3 + vnoise(p*4.3+7.7)*0.15; }
`;

const FLAME_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLAME_FS = /* glsl */`
uniform float uTime; uniform float uSeed; uniform float uIntensity;
varying vec2 vUv;
${NOISE_GLSL}
void main(){
  vec2 uv = vUv;
  float t = uTime + uSeed;
  float n = fbm3(vec2(uv.x * 3.0, uv.y * 2.5 - t * 3.2));
  float n2 = fbm3(vec2(uv.x * 6.0 + 4.0, uv.y * 5.0 - t * 5.0));
  float y = uv.y;
  float w = 0.36 * pow(1.0 - y, 0.9) * smoothstep(0.0, 0.18, y + 0.04);
  float x = (uv.x - 0.5) + (n - 0.5) * 0.35 * y + sin(t * 4.0 + y * 6.0) * 0.03 * y;
  float shape = 1.0 - smoothstep(w * 0.45, w, abs(x));
  float top = 1.0 - smoothstep(0.35 + n * 0.45, 0.85 + n2 * 0.1, y);
  float body = shape * top * smoothstep(0.0, 0.06, y);
  float core = (1.0 - smoothstep(0.0, w * 0.55, abs(x))) * (1.0 - smoothstep(0.08, 0.42, y)) * smoothstep(0.0, 0.08, y);
  vec3 col = mix(vec3(0.9, 0.18, 0.03), vec3(1.0, 0.55, 0.12), smoothstep(0.1, 0.8, body));
  col = mix(col, vec3(1.0, 0.86, 0.55), core);
  float a = clamp(body * (0.65 + 0.5 * n2) + core * 0.6, 0.0, 1.0);
  gl_FragColor = vec4(col * uIntensity * (1.0 + core * 1.5), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const POINTS_VS = /* glsl */`
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
uniform float uScale;
varying float vAlpha; varying vec3 vColor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // keep points at least 2 px wide (1-px points give undefined gl_PointCoord on some drivers)
  // and fade tiny ones so their brightness stays proportional to their true size
  float s = aSize * uScale / max(-mv.z, 0.01);
  gl_PointSize = max(2.0, s);
  vAlpha = aAlpha * min(1.0, s * s * 0.25); vColor = aColor;
}`;
const POINTS_FS = /* glsl */`
uniform sampler2D uTex;
varying float vAlpha; varying vec3 vColor;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(1.0 - d, 0.0), 1.6) * vAlpha;
  if (!(a > 0.003)) discard; // also rejects NaN (seen on 1-pixel points with some drivers)
  gl_FragColor = vec4(max(vColor * a, vec3(0.0)), clamp(a, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class ParticleSet {
  constructor(n, tex, additive, scale) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.color = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 40);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: POINTS_VS, fragmentShader: POINTS_FS,
      uniforms: { uTex: { value: tex }, uScale: scale },
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.CustomBlending,
    });
    if (!additive) { this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneMinusSrcAlphaFactor; }
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  flush() {
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aColor.needsUpdate = true;
  }
}

const WATER_SHADER = {
  name: 'CourtyardWater',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    tNormal: { value: null }, uTime: { value: 0 }, uDeep: { value: new THREE.Color(0.012, 0.03, 0.03) },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv; varying vec3 vWPos;
    #include <common>
    void main(){
      vUv = textureMatrix * vec4(position, 1.0);
      vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color; uniform sampler2D tDiffuse; uniform sampler2D tNormal; uniform float uTime; uniform vec3 uDeep;
    varying vec4 vUv; varying vec3 vWPos;
    #include <common>
    void main(){
      vec2 p = vWPos.xz;
      vec3 n1 = texture2D(tNormal, p * 0.32 + vec2(uTime * 0.021, uTime * 0.013)).xyz * 2.0 - 1.0;
      vec3 n2 = texture2D(tNormal, p * 0.71 - vec2(uTime * 0.017, -uTime * 0.026)).xyz * 2.0 - 1.0;
      float r = length(p);
      // ripples where the sheet from the bowl and the jet droplets fall
      float ring = sin(r * 34.0 - uTime * 7.0) * exp(-abs(r - 0.98) * 3.0) * 0.6 + sin(r * 22.0 - uTime * 4.5) * exp(-r * 0.9) * 0.15;
      vec2 dist = (n1.xy + n2.xy) * 0.35 + (p / max(r, 0.001)) * ring * 0.5;
      vec4 uv = vUv;
      uv.xy += dist * 0.045 * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      vec3 N = normalize(vec3(dist.x * 0.6, 1.0, dist.y * 0.6));
      vec3 V = normalize(cameraPosition - vWPos);
      float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      fres = clamp(0.35 + fres * 0.65, 0.0, 1.0);
      vec3 col = mix(uDeep, refl * 0.95, fres);
      // foam where the falling sheet hits the surface
      float foam = smoothstep(0.12, 0.0, abs(r - 0.97)) * (0.5 + 0.5 * sin(atan(p.y, p.x) * 23.0 + uTime * 3.0));
      col += vec3(0.08, 0.085, 0.09) * foam;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export class Effects {
  constructor(scene, camera, renderer, T, world, quality) {
    this.scene = scene; this.camera = camera; this.renderer = renderer; this.T = T; this.world = world;
    this.rnd = mulberry32(99);
    this.scale = { value: 800 };
    this.frame = 0;

    // ---------------- torch flames
    this.flames = [];
    const flameGeo = new THREE.PlaneGeometry(0.34, 0.62);
    flameGeo.translate(0, 0.27, 0);
    world.torches.forEach((t, i) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: FLAME_VS, fragmentShader: FLAME_FS,
        uniforms: { uTime: { value: 0 }, uSeed: { value: i * 7.3 }, uIntensity: { value: 4.5 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const f = new THREE.Mesh(flameGeo, m);
      f.position.copy(t.pos).add(new THREE.Vector3(0, -0.06, 0));
      f.userData.noAO = true;
      f.renderOrder = 5;
      scene.add(f);
      this.flames.push(f);
    });

    // ---------------- embers + smoke
    const nEm = Math.round(14 * quality.particles) * world.torches.length;
    this.embers = new ParticleSet(nEm, T.sprite, true, this.scale);
    this.emState = [];
    for (let i = 0; i < nEm; i++) this.emState.push({ torch: i % world.torches.length, life: -this.rnd() * 2, max: 0, vx: 0, vy: 0, vz: 0, x: 0, y: 0, z: 0 });
    scene.add(this.embers.points);
    const nSm = Math.round(10 * quality.particles) * world.torches.length;
    this.smoke = new ParticleSet(nSm, T.sprite, false, this.scale);
    this.smState = [];
    for (let i = 0; i < nSm; i++) this.smState.push({ torch: i % world.torches.length, life: -this.rnd() * 3, max: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0 });
    scene.add(this.smoke.points);

    // ---------------- dust motes (bright only where they catch the sun)
    const nDust = Math.round(320 * quality.particles);
    this.dust = new ParticleSet(nDust, T.sprite, true, this.scale);
    this.dustBase = [];
    for (let i = 0; i < nDust; i++) {
      const x = this.rnd() * 28 - 14, y = 0.3 + this.rnd() * 6, z = this.rnd() * 28 - 14;
      this.dustBase.push({ x, y, z, ph: this.rnd() * 100, sp: 0.1 + this.rnd() * 0.3, lit: 0 });
      this.dust.size[i] = 0.006 + this.rnd() * 0.008;
    }
    this.dustLitIndex = 0;
    scene.add(this.dust.points);

    // ---------------- fountain spray
    const nSpray = Math.round(380 * quality.particles);
    this.spray = new ParticleSet(nSpray, T.sprite, true, this.scale);
    this.spState = [];
    for (let i = 0; i < nSpray; i++) this.spState.push({ life: -this.rnd() * 0.8, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, mist: i % 5 === 0 });
    scene.add(this.spray.points);

    // falling sheet from the tazza bowl
    const sheetGeo = new THREE.LatheGeometry([[0.875, 1.215], [0.9, 1.15], [0.93, 0.95], [0.955, 0.7], [0.97, 0.44]].map(([r, y]) => new THREE.Vector2(r, y)), 48, 0, Math.PI * 2);
    this.sheetMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */`varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
      fragmentShader: /* glsl */`uniform float uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
        ${NOISE_GLSL}
        void main(){
          float n = fbm3(vec2(vUv.x * 90.0, vUv.y * 3.0 + uTime * 3.5));
          float n2 = vnoise(vec2(vUv.x * 240.0, vUv.y * 9.0 + uTime * 6.0));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - abs(dot(normalize(vN), V)), 3.0);
          float streak = smoothstep(0.45, 0.85, n) * smoothstep(0.2, 0.7, n2);
          float a = (0.04 + 0.42 * streak) * (0.45 + fres * 0.8);
          a *= smoothstep(0.0, 0.1, vUv.y) * (0.6 + 0.4 * smoothstep(1.0, 0.7, vUv.y));
          vec3 col = mix(vec3(0.1, 0.13, 0.15), vec3(0.5, 0.47, 0.48), fres * 0.7 + streak * 0.3);
          gl_FragColor = vec4(col * a, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const sheet = new THREE.Mesh(sheetGeo, this.sheetMat);
    sheet.userData.noAO = true;
    scene.add(sheet);
    this.sheet = sheet;

    this.water = null;
    this.setQuality(quality);
  }

  setQuality(q) {
    this.q = q;
    if (this.water) { this.scene.remove(this.water); this.water.dispose?.(); if (this.water.material) this.water.material.dispose(); this.water = null; }
    const f = this.world.fountain;
    const pts = [];
    for (let i = 0; i < 96; i++) { const a = (i / 96) * Math.PI * 2; const r = f.rIn + 0.04 + 0.12 * Math.cos(a * 8); pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
    const geo = new THREE.ShapeGeometry(new THREE.Shape(pts), 2);
    if (q.reflection > 0) {
      const w = Math.round(window.innerWidth * this.renderer.getPixelRatio() * q.reflection);
      const h = Math.round(window.innerHeight * this.renderer.getPixelRatio() * q.reflection);
      const water = new Reflector(geo, { textureWidth: w, textureHeight: h, clipBias: 0.003, multisample: 0, shader: WATER_SHADER });
      water.material.uniforms.tNormal.value = this.T.water;
      const ob = water.onBeforeRender;
      // reflect once per frame, only for the main camera (not again in the AO pass)
      water.onBeforeRender = (r, s, c, ...rest) => {
        if (c !== this.camera || water.userData.frame === this.frame) return;
        water.userData.frame = this.frame;
        ob.call(water, r, s, c, ...rest);
      };
      this.water = water;
      this.waterUniforms = water.material.uniforms;
    } else {
      const nm = this.T.water.clone(); nm.repeat.set(0.35, 0.35); nm.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.02, 0.045, 0.045), roughness: 0.1, metalness: 0.0, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.6 });
      this.water = new THREE.Mesh(geo, mat);
      this.water.receiveShadow = true;
      this.waterUniforms = null;
      this.waterNormal = nm;
    }
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = f.waterY;
    this.scene.add(this.water);
  }

  // Called from main with a collision world to work out which dust motes catch the sun.
  updateDustLight(col, count = 24) {
    for (let k = 0; k < count; k++) {
      const i = this.dustLitIndex++ % this.dustBase.length;
      const d = this.dustBase[i];
      const blocked = col.segmentBlocked(d.x, d.y, d.z, d.x + SUN_DIR.x * 60, d.y + SUN_DIR.y * 60, d.z + SUN_DIR.z * 60);
      d.lit = blocked ? 0 : 1;
    }
  }

  update(dt, t) {
    this.frame++;
    const cam = this.camera;
    this.scale.value = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    const torches = this.world.torches;
    // flames: cylindrical billboard
    this.flames.forEach((f, i) => {
      const tr = torches[i];
      f.rotation.y = Math.atan2(cam.position.x - f.position.x, cam.position.z - f.position.z);
      const target = tr.lit ? 1 : 0;
      f.userData.s = (f.userData.s ?? 1) + (target - (f.userData.s ?? 1)) * Math.min(1, dt * (tr.lit ? 3 : 6));
      const s = f.userData.s;
      f.visible = s > 0.02;
      f.scale.set(0.9 + 0.15 * (tr.flicker || 1), (0.85 + 0.25 * (tr.flicker || 1)) * s, 1);
      f.material.uniforms.uTime.value = t;
      f.material.uniforms.uIntensity.value = 4.2 * (tr.flicker || 1) * s;
    });
    const rnd = this.rnd;
    // embers
    const E = this.embers;
    this.emState.forEach((p, i) => {
      const tr = torches[p.torch];
      p.life += dt;
      if (p.life > p.max) {
        if (!tr.lit || rnd() > 0.5) { p.life = -rnd() * 0.5; E.alpha[i] = 0; return; }
        p.life = 0; p.max = 0.8 + rnd() * 1.6;
        p.x = tr.pos.x + (rnd() - 0.5) * 0.08; p.y = tr.pos.y + 0.15; p.z = tr.pos.z + (rnd() - 0.5) * 0.08;
        p.vx = (rnd() - 0.5) * 0.35; p.vy = 0.6 + rnd() * 0.9; p.vz = (rnd() - 0.5) * 0.35;
      }
      if (p.life < 0) { E.alpha[i] = 0; return; }
      p.vx += (Math.sin(t * 3 + i) * 0.6) * dt; p.vz += (Math.cos(t * 2.6 + i * 1.3) * 0.6) * dt;
      p.vy -= 0.15 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = p.life / p.max;
      E.pos[i * 3] = p.x; E.pos[i * 3 + 1] = p.y; E.pos[i * 3 + 2] = p.z;
      E.size[i] = 0.012 + (1 - k) * 0.01;
      E.alpha[i] = (1 - k) * (0.6 + 0.4 * Math.sin(t * 30 + i));
      E.color[i * 3] = 4.0; E.color[i * 3 + 1] = 1.4 * (1 - k * 0.5); E.color[i * 3 + 2] = 0.3;
    });
    E.flush();
    // smoke
    const S = this.smoke;
    this.smState.forEach((p, i) => {
      const tr = torches[p.torch];
      p.life += dt;
      if (p.life > p.max) {
        if (!tr.lit && p.life > p.max + 3) { S.alpha[i] = 0; return; }
        p.life = 0; p.max = 2.2 + rnd() * 1.8;
        p.x = tr.pos.x; p.y = tr.pos.y + 0.45; p.z = tr.pos.z;
        p.vx = tr.normal.x * 0.08 + (rnd() - 0.5) * 0.1; p.vz = tr.normal.z * 0.08 + (rnd() - 0.5) * 0.1;
      }
      if (p.life < 0) { S.alpha[i] = 0; return; }
      const k = p.life / p.max;
      p.x += (p.vx + Math.sin(t * 0.7 + i) * 0.05) * dt; p.z += (p.vz + Math.cos(t * 0.6 + i) * 0.05) * dt; p.y += (0.45 - k * 0.2) * dt;
      S.pos[i * 3] = p.x; S.pos[i * 3 + 1] = p.y; S.pos[i * 3 + 2] = p.z;
      S.size[i] = 0.25 + k * 0.9;
      S.alpha[i] = (tr.lit ? 1 : 0.6) * 0.16 * Math.sin(Math.PI * Math.min(1, k * 1.2)) ;
      S.color[i * 3] = 0.05; S.color[i * 3 + 1] = 0.045; S.color[i * 3 + 2] = 0.042;
    });
    S.flush();
    // dust motes
    const D = this.dust;
    this.dustBase.forEach((d, i) => {
      const ph = d.ph + t * d.sp;
      D.pos[i * 3] = d.x + Math.sin(ph) * 0.4 + Math.sin(ph * 0.37) * 0.6;
      D.pos[i * 3 + 1] = d.y + Math.sin(ph * 0.71) * 0.25;
      D.pos[i * 3 + 2] = d.z + Math.cos(ph * 0.83) * 0.4;
      D.alpha[i] = 0.08 + d.lit * (0.55 + 0.35 * Math.sin(ph * 3.1));
      D.color[i * 3] = 1.1; D.color[i * 3 + 1] = 0.8; D.color[i * 3 + 2] = 0.55;
    });
    D.flush();
    // fountain spray
    const P = this.spray;
    this.spState.forEach((p, i) => {
      p.life += dt;
      if (p.life < 0) { P.alpha[i] = 0; return; }
      if (p.life === dt || p.respawn || p.x === 0) {
        p.respawn = false;
        const a = rnd() * Math.PI * 2;
        if (p.mist) {
          const r = 0.92 + rnd() * 0.12;
          p.x = Math.cos(a) * r; p.z = Math.sin(a) * r; p.y = 0.46;
          const sp = 0.1 + rnd() * 0.25;
          p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 0.3 + rnd() * 0.6;
        } else {
          p.x = (rnd() - 0.5) * 0.02; p.z = (rnd() - 0.5) * 0.02; p.y = 1.5;
          const sp = 0.12 + rnd() * 0.32;
          p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = 2.8 + rnd() * 0.7;
        }
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const r = Math.hypot(p.x, p.z);
      if ((p.vy < 0 && p.y < 1.2 && r < 0.86) || p.y < 0.44) { p.respawn = true; p.life = -rnd() * 0.1; P.alpha[i] = 0; return; }
      P.pos[i * 3] = p.x; P.pos[i * 3 + 1] = p.y; P.pos[i * 3 + 2] = p.z;
      P.size[i] = p.mist ? 0.02 : 0.011;
      P.alpha[i] = p.mist ? 0.12 : 0.55;
      P.color[i * 3] = 0.55; P.color[i * 3 + 1] = 0.6; P.color[i * 3 + 2] = 0.68;
    });
    P.flush();
    this.sheetMat.uniforms.uTime.value = t;
    if (this.waterUniforms) this.waterUniforms.uTime.value = t;
    else if (this.waterNormal) this.waterNormal.offset.set(t * 0.01, t * 0.007);
  }
}
