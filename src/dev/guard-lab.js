// Looking at the skinned guard in the test room, for picture checks (not loaded by the game):
//   const lab = await import('/src/dev/guard-lab.js'); await lab.enter();
//   await lab.snap('name', 'patrol', 60, 'side')   -> .claude/shots/name.png (needs the vite dev server)
// In a hidden browser pane, call lab.shimFrames() first or the game loop never runs.
import * as THREE from 'three';

const g = () => window.__game;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function shimFrames() { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); }

/** Into the test room, paused, with a bright key and fill light so the clothes read. */
export async function enter({ light = true } = {}) {
  for (let i = 0; i < 80 && !g().game.active?.demo; i++) {
    g().goTo('room', 'fromCity');
    for (let k = 0; k < 10; k++) { g().sim(0.05); await wait(30); }
  }
  const A = g().game.active;
  g().pause(true);
  if (light && !A.labLights) {
    const key = new THREE.DirectionalLight(0xfff2e0, 3);
    key.position.set(2, 4, 3);
    const fill = new THREE.HemisphereLight(0xdde6ff, 0x806040, 1.2);
    A.scene.add(key, key.target, fill);
    A.labLights = [key, fill];
  }
  return A.demo;
}

const VIEWS = { front: 0, side: Math.PI / 2, back: Math.PI, q: Math.PI / 4, qb: -Math.PI * 0.75, sideR: -Math.PI / 2 };

/** Run `frames` frames of the demo (on `step` if given), then a picture from `view`. */
export async function snap(name, step, frames, view = 'front', { dist = 2.6, h = 1, center = false, dt = 1 / 30 } = {}) {
  const d = g().game.active.demo;
  if (step) d.go(step);
  const B = d.body;
  for (let i = 0; i < frames; i++) {
    if (center) B.pos.set(0, 0, 0);
    g().sim(dt);
    if (i % 20 === 19) await wait(0);
  }
  const p = B.pos, yaw = B.yaw + (VIEWS[view] ?? view);
  const cam = g().camera;
  const cx = THREE.MathUtils.clamp(p.x + Math.sin(yaw) * dist, -3.7, 3.7), cz = THREE.MathUtils.clamp(p.z + Math.cos(yaw) * dist, -2.7, 2.7);
  cam.position.set(cx, h + 0.1, cz);
  cam.lookAt(p.x, h, p.z);
  cam.updateMatrixWorld();
  return g().shot(name, 45);
}

/** Pictures every `every` frames: a strip to see a movement through. */
export async function strip(prefix, step, count, every, view = 'side', opts = {}) {
  await snap(`${prefix}0`, step, 45, view, opts);
  for (let i = 1; i < count; i++) await snap(`${prefix}${i}`, null, every, view, opts);
}

/**
 * How fast a foot on the ground slides (m/s, averaged over frames where the ball is down), over `seconds` of
 * `step`. `feet: false` measures with the planted feet off, for comparison. Also the worst frame's slide.
 */
export async function slide(step, seconds = 6, { feet = true, dt = 1 / 60 } = {}) {
  const d = g().game.active.demo, B = d.body;
  d.go(step);
  const k0 = B.feet.update;
  if (!feet) B.feet.update = () => false;
  const balls = [B.bones.ball_l, B.bones.ball_r], last = balls.map(() => null);
  let slid = 0, time = 0, worst = 0;
  for (let i = 0; i < seconds / dt; i++) {
    g().sim(dt);
    balls.forEach((b, j) => {
      const p = b.getWorldPosition(new THREE.Vector3());
      if (last[j] && p.y < 0.03 && last[j].y < 0.03 && i > 30) {
        const v = Math.hypot(p.x - last[j].x, p.z - last[j].z) / dt;
        slid += v * dt; time += dt; worst = Math.max(worst, v);
      }
      last[j] = p;
    });
    if (i % 30 === 29) await wait(0);
  }
  B.feet.update = k0;
  return { mean: +(slid / Math.max(time, 1e-6)).toFixed(3), worst: +worst.toFixed(2), down: +(time / seconds).toFixed(2) };
}
