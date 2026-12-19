// The caravan's campfire: a bed of glowing coals under the logs, layered flame billboards that lick
// up round the pot, sparks that swirl up and pop, and a warm-lit smoke column drifting downwind.
// It follows its torch (tr.flicker, tr.lit), which drives the real light and the visibility gem.
//   const fire = new Campfire(scene, torch, base, { particles: quality.particles });
//   fire.update(dt, t, camera, renderer);   // every frame
import * as THREE from 'three';
import { NOISE_GLSL, ParticleSet } from './effects.js';
import { mulberry32 } from './utils.js';

const FLAME_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// A wide, many-tongued fire: turbulence that rises with the flame, a top edge torn into tongues that
// break away, white-yellow at the base turning orange and then deep red at the tips.
const FLAME_FS = /* glsl */`
uniform float uTime; uniform float uSeed; uniform float uIntensity;
varying vec2 vUv;
${NOISE_GLSL}
void main(){
  float t = uTime + uSeed;
  float y = vUv.y;
  float n = fbm3(vec2(vUv.x * 4.0 + uSeed, y * 2.6 - t * 2.4));
  float n2 = fbm3(vec2(vUv.x * 9.0 + 5.0 + uSeed, y * 6.0 - t * 4.2));
  float x = (vUv.x - 0.5) + (n - 0.5) * 0.32 * y + (n2 - 0.5) * 0.1 * y + sin(t * 3.1 + y * 5.0) * 0.025 * y;
  float w = 0.4 * pow(max(1.0 - y, 0.0), 0.75);
  float shape = 1.0 - smoothstep(w * 0.6, w, abs(x));
  // tongues: a top edge that rises and tears apart, so licks break off and vanish
  float tongues = fbm3(vec2(vUv.x * 6.5 + uSeed * 0.3, y * 1.8 - t * 2.2));
  float edge = 0.12 + tongues * 0.75;
  float top = 1.0 - smoothstep(edge - 0.07, edge + 0.07, y);
  float body = shape * top * smoothstep(0.0, 0.1, y);
  float heat = body * (0.7 + 0.5 * n2);
  float core = (1.0 - smoothstep(0.0, w * 0.5, abs(x))) * (1.0 - smoothstep(0.05, 0.38, y)) * smoothstep(0.0, 0.1, y);
  // hotter (yellower) low down and in the middle, redder up the tongues
  float temp = clamp(heat * (1.2 - y * 0.9), 0.0, 1.0);
  vec3 col = mix(vec3(0.7, 0.07, 0.005), vec3(1.0, 0.38, 0.04), smoothstep(0.05, 0.45, temp));
  col = mix(col, vec3(1.0, 0.75, 0.3), smoothstep(0.5, 0.9, temp));
  col = mix(col, vec3(1.0, 0.9, 0.65), clamp(core * heat * 1.4, 0.0, 1.0));
  float a = clamp(heat * 1.3 + core * 0.3, 0.0, 1.0);
  gl_FragColor = vec4(col * uIntensity * (1.0 + core * 1.2), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The coal bed: dark ash with a hot middle; veins and lumps that glow and breathe slowly.
const COALS_VS = `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const COALS_FS = /* glsl */`
uniform float uTime; uniform float uIntensity;
varying vec3 vP;
${NOISE_GLSL}
void main(){
  vec2 p = vP.xz; float r = length(p);
  float n = fbm3(p * 7.0 + vec2(0.0, uTime * 0.04));
  float cell = fbm3(p * 17.0 + 11.0);
  float pulse = 0.5 + 0.5 * fbm3(p * 4.0 + vec2(uTime * 0.6, -uTime * 0.45));
  float middle = 1.0 - smoothstep(0.1, 0.4, r);
  float hot = smoothstep(0.42, 0.72, n + middle * 0.35) * (0.3 + 0.7 * middle);
  float vein = (smoothstep(0.46, 0.55, cell) - smoothstep(0.55, 0.64, cell)) * middle;
  float glow = clamp(hot * pulse + vein * 0.7 * pulse, 0.0, 1.0);
  vec3 ash = mix(vec3(0.03, 0.026, 0.024), vec3(0.1, 0.092, 0.085), smoothstep(0.25, 0.42, r) * (0.5 + n));
  vec3 ember = mix(vec3(0.8, 0.09, 0.015), vec3(2.4, 0.9, 0.22), glow);
  gl_FragColor = vec4(ash * (1.0 - glow) + ember * glow * uIntensity, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _sz = new THREE.Vector2();

export class Campfire {
  /** torch: the scene's torch entry for this fire; base: the middle of the fire on the ground. */
  constructor(scene, torch, base, { particles = 1, sprite = null } = {}) {
    this.torch = torch; this.base = base.clone();
    this.rnd = mulberry32(7);
    this.scale = { value: 800 };
    this.s = 1;

    // ---- coals under the logs
    const coalGeo = new THREE.SphereGeometry(0.42, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.2, 1);
    this.coals = new THREE.Mesh(coalGeo, new THREE.ShaderMaterial({
      vertexShader: COALS_VS, fragmentShader: COALS_FS, uniforms: { uTime: { value: 0 }, uIntensity: { value: 1 } },
    }));
    this.coals.position.copy(this.base).setY(this.base.y - 0.01);
    this.coals.receiveShadow = false;
    scene.add(this.coals);

    // ---- flames: a big one in the middle and smaller tongues round it, each turned to the camera
    this.flames = [];
    const flame = (w, h, dx, dz, seed, gain) => {
      const geo = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        vertexShader: FLAME_VS, fragmentShader: FLAME_FS,
        uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uIntensity: { value: 2 } },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      m.position.set(this.base.x + dx, this.base.y + 0.05, this.base.z + dz);
      m.userData = { noAO: true, gain, seed, h };
      m.renderOrder = 5;
      scene.add(m);
      this.flames.push(m);
    };
    flame(0.8, 1.25, 0, 0, 0, 1.5);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.75 + 0.4, r = 0.16 + (k % 2) * 0.07;
      flame(0.42 + (k % 2) * 0.1, 0.65 + ((k * 7) % 3) * 0.14, Math.cos(a) * r, Math.sin(a) * r, 3.7 + k * 5.1, 1.25);
    }

    // ---- sparks (and one big soft glow point over the fire)
    const nEm = Math.max(12, Math.round(48 * particles));
    this.embers = new ParticleSet(nEm + 1, sprite, true, this.scale);
    this.embers.points.userData.noAO = true; this.embers.points.renderOrder = 6;
    this.em = [];
    for (let i = 0; i < nEm; i++) this.em.push({ life: -this.rnd() * 2, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ph: this.rnd() * 10 });
    this.pop = 0;
    scene.add(this.embers.points);

    // ---- smoke, warm where the fire lights it from below
    const nSm = Math.max(8, Math.round(22 * particles));
    this.smoke = new ParticleSet(nSm, sprite, false, this.scale);
    this.smoke.points.userData.noAO = true; this.smoke.points.renderOrder = 4;
    this.sm = [];
    for (let i = 0; i < nSm; i++) this.sm.push({ life: -this.rnd() * 5, max: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0 });
    scene.add(this.smoke.points);
  }

  update(dt, t, camera, renderer) {
    const tr = this.torch, b = this.base, rnd = this.rnd;
    const f = tr.flicker ?? 1;
    this.s += ((tr.lit ? 1 : 0) - this.s) * Math.min(1, dt * (tr.lit ? 2 : 0.5));
    const s = this.s;
    this.scale.value = renderer.getDrawingBufferSize(_sz).y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));

    this.coals.material.uniforms.uTime.value = t;
    this.coals.material.uniforms.uIntensity.value = (0.35 + 0.65 * s) * (0.85 + 0.2 * f);

    for (const m of this.flames) {
      const u = m.userData;
      m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z);
      const sway = Math.sin(t * (2.3 + u.seed * 0.13) + u.seed) * 0.08 + Math.sin(t * 5.7 + u.seed * 2.0) * 0.04;
      m.scale.set(0.9 + 0.12 * f, Math.max(0.001, (0.7 + 0.35 * f + sway) * s), 1);
      m.visible = s > 0.02;
      m.material.uniforms.uTime.value = t;
      m.material.uniforms.uIntensity.value = u.gain * f * s;
    }

    // sparks: a steady trickle, and now and then a log pops and throws a burst
    const E = this.embers;
    this.pop -= dt;
    let burst = 0;
    if (this.pop <= 0) { this.pop = 1.2 + rnd() * 3.5; burst = tr.lit ? 5 + Math.floor(rnd() * 6) : 0; }
    this.em.forEach((p, i) => {
      p.life += dt;
      if (p.life > p.max || (burst > 0 && p.life < 0)) {
        if (!tr.lit) { p.life = -1; E.alpha[i] = 0; return; }
        const hot = burst > 0;
        if (!hot && rnd() > 0.6) { p.life = -rnd() * 0.4; E.alpha[i] = 0; return; }
        if (hot) burst--;
        const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.28;
        p.life = 0; p.max = 0.8 + rnd() * (hot ? 1.2 : 2.0);
        p.x = b.x + Math.cos(a) * r; p.y = b.y + 0.15 + rnd() * 0.3; p.z = b.z + Math.sin(a) * r;
        const kick = hot ? 1.4 : 0.35;
        p.vx = (rnd() - 0.5) * kick; p.vz = (rnd() - 0.5) * kick; p.vy = (hot ? 1.8 : 0.9) + rnd() * 1.4;
      }
      if (p.life < 0) { E.alpha[i] = 0; return; }
      // swirl in the rising heat, slowing as they cool
      p.vx += Math.sin(t * 3.7 + p.ph + p.y * 2.5) * 1.3 * dt; p.vz += Math.cos(t * 3.1 + p.ph * 1.3 + p.y * 2.1) * 1.3 * dt;
      const drag = Math.exp(-dt * 0.9); p.vx *= drag; p.vz *= drag;
      p.vy = Math.max(0.15, p.vy - 0.35 * dt);
      p.x += (p.vx + 0.08) * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = p.life / p.max;
      E.pos[i * 3] = p.x; E.pos[i * 3 + 1] = p.y; E.pos[i * 3 + 2] = p.z;
      E.size[i] = 0.02 * (1 - k * 0.6);
      E.alpha[i] = Math.pow(1 - k, 1.3) * (0.65 + 0.35 * Math.sin(t * 23 + p.ph * 7));
      E.color[i * 3] = 4.5; E.color[i * 3 + 1] = 1.7 * (1 - k * 0.65); E.color[i * 3 + 2] = 0.35 * (1 - k);
    });
    // the glow: one big, faint, warm point hanging in the flames
    const g = this.em.length;
    E.pos[g * 3] = b.x; E.pos[g * 3 + 1] = b.y + 0.45; E.pos[g * 3 + 2] = b.z;
    E.size[g] = 2.2; E.alpha[g] = 0.06 * s * f;
    E.color[g * 3] = 1.6; E.color[g * 3 + 1] = 0.6; E.color[g * 3 + 2] = 0.15;
    E.flush();

    // smoke: from above the pot, rising, spreading and drifting downwind
    const S = this.smoke;
    this.sm.forEach((p, i) => {
      p.life += dt;
      if (p.life > p.max) {
        if (s < 0.05) { S.alpha[i] = 0; return; }
        p.life = 0; p.max = 3.5 + rnd() * 2.5;
        p.x = b.x + (rnd() - 0.5) * 0.25; p.y = b.y + 0.95 + rnd() * 0.25; p.z = b.z + (rnd() - 0.5) * 0.25;
        p.vx = 0.14 + rnd() * 0.08; p.vz = 0.03 + (rnd() - 0.5) * 0.08;
      }
      if (p.life < 0) { S.alpha[i] = 0; return; }
      const k = p.life / p.max;
      p.x += (p.vx * (0.4 + k) + Math.sin(t * 0.6 + i) * 0.05) * dt;
      p.z += (p.vz + Math.cos(t * 0.5 + i * 1.7) * 0.05) * dt;
      p.y += 0.55 * (1 - k * 0.55) * dt;
      S.pos[i * 3] = p.x; S.pos[i * 3 + 1] = p.y; S.pos[i * 3 + 2] = p.z;
      S.size[i] = 0.35 + k * 1.9;
      S.alpha[i] = 0.13 * s * Math.min(1, k * 6) * (1 - k);
      const warm = 1 - Math.min(1, k * 3);
      S.color[i * 3] = 0.045 + 0.2 * warm * f; S.color[i * 3 + 1] = 0.042 + 0.08 * warm * f; S.color[i * 3 + 2] = 0.04 + 0.02 * warm;
    });
    S.flush();
  }
}
