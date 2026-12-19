// Entry point: the start and pause menus, pointer lock, and test hooks. The game itself is in
// game.js; the places are in src/scenes/.
//   index.html                  the story, from the save (Prologue at the caravan camp, else the loft)
//   index.html?scene=city       the test city spawn (two test districts, a door into a test room)
//   index.html?scene=bazaar     M1 testing: at the cloth market gateway, M1 ready (a throwaway story)
//   index.html?scene=courtyard  the Stage 0 test courtyard with the guard
//   index.html?scene=course     the movement course (Stage 3: gap jumps, later shimmy, shaft, swimming)
//   index.html?scene=prison     the step-well prison escape (M2 piece 1): cell, court, channel, cistern, shaft
//   index.html?scene=palace     the palace from the service side (M3 piece 1): court, east wing, Moon Chamber, Hall of Echoes
//   ?quality=low|medium|high    ?autostart  (build and run without clicking: for automated tests)
//   ?bench[=frozen|shots]       the benchmark route (src/dev/bench.js), in a throwaway story
//   ?slow=N                     spend N ms of every frame doing nothing (to test slow frames: loop.js)
import { Game, SCENES } from './game.js';
import { QUALITY } from './quality.js';
import { registryStats, auditShared } from './render/materials.js';

const params = new URLSearchParams(location.search);
const BENCH = params.get('bench'); // null without ?bench
const AUTOSTART = params.has('autostart') || BENCH !== null;
const canvas = document.getElementById('c');
// the benchmark always plays a throwaway story (the bazaar test start is never saved)
const game = new Game({ canvas, startScene: BENCH !== null ? 'bazaar' : params.get('scene') || 'story' });
const { ui } = game;
const $ = (id) => document.getElementById(id);

ui.bindQualityButtons(game.qName, (q) => game.setQuality(q));

// "Start in" buttons on the start screen (before building)
document.querySelectorAll('button[data-scene]').forEach((b) => {
  b.classList.toggle('sel', b.dataset.scene === game.startId);
  b.onclick = () => {
    if (game.ready) return;
    game.startId = b.dataset.scene;
    document.querySelectorAll('button[data-scene]').forEach((x) => x.classList.toggle('sel', x === b));
  };
});

// ------------------------------------------------------------------ start / pause / pointer lock
const goBtn = $('go');
goBtn.onclick = async () => {
  if (!game.ready) {
    goBtn.disabled = true;
    goBtn.textContent = 'Building…';
    document.querySelectorAll('button[data-scene]').forEach((b) => { b.disabled = true; });
    await game.build();
    goBtn.disabled = false;
    goBtn.textContent = 'Enter';
    $('loadNote').textContent = 'Ready. Click to enter — the mouse will be captured (Esc to release).';
    game.start();
    return;
  }
  enterGame();
};

function enterGame() {
  const s = game.active;
  game.audio.init(s);
  if (!game.started) game.onGameStart();
  game.started = true;
  ui.showStart(false);
  try {
    const r = canvas.requestPointerLock();
    if (r && r.catch) r.catch(() => useFallback());
  } catch (e) { useFallback(); }
}
function useFallback() {
  game.fallbackLook = true;
  game.running = true; game.player.enabled = true; setPaused(false);
  ui.message('Mouse capture unavailable here — hold the left mouse button and drag to look.', 4);
}
function storyLine() {
  const c = game.campaign;
  if (!c) return '';
  const m = c.currentMission;
  return `${c.current.label}${m ? ` — ${m.id}: ${m.title}` : ''}${c.timesCaught ? ` · caught ${c.timesCaught}×` : ''}`;
}
document.addEventListener('pointerlockchange', () => {
  if (!game.ready) return;
  const locked = document.pointerLockElement === canvas;
  game.running = (locked || game.fallbackLook) && !game.boardOpen;
  game.player.enabled = game.running;
  if (!locked) game.player.keys.clear();
  const showPause = game.started && !locked && !game.fallbackLook && !game.boardOpen;
  if (showPause) $('story').textContent = storyLine();
  setPaused(showPause);
});
document.addEventListener('pointerlockerror', () => { if (game.started && !game.boardOpen) useFallback(); });
document.addEventListener('mousemove', (e) => {
  if (game.fallbackLook && game.ready && (e.buttons & 1)) { game.player.mouse.dx += e.movementX; game.player.mouse.dy += e.movementY; }
});
document.addEventListener('keydown', (e) => {
  if (game.fallbackLook && e.code === 'Escape' && !game.boardOpen) { game.running = false; game.player.enabled = false; $('story').textContent = storyLine(); setPaused(true); }
});
$('resume').onclick = () => {
  if (game.fallbackLook) { game.running = true; game.player.enabled = true; setPaused(false); return; }
  canvas.requestPointerLock();
};
// the pause menu silences the game; so does hiding the tab (the sound would otherwise play on unseen)
function setPaused(show) {
  ui.showPause(show);
  game.audio?.hold('menu', show);
}
document.addEventListener('visibilitychange', () => game.audio?.hold('hidden', document.hidden));
document.querySelectorAll('.creditsBtn').forEach((b) => { b.onclick = () => ui.showCredits(true); });
$('creditsClose').onclick = () => ui.showCredits(false);
$('fpsToggle').onclick = () => ui.setFps(!ui.fpsOn);
$('coneToggle').onclick = () => { game.coneOn = !game.coneOn; ui.setCone(game.coneOn); };
$('reset').onclick = () => { if (game.ready) game.resetScene(); };
$('reload').onclick = () => location.reload();
$('newStory').onclick = () => {
  if (confirm('Delete the saved story and start again from the Prologue?')) game.newStory();
};
$('sens').oninput = (e) => { if (game.ready) game.player.sensitivity = parseFloat(e.target.value) / 1000; };
$('vol').oninput = (e) => { if (game.ready) game.audio.setVolume(parseFloat(e.target.value)); };
window.addEventListener('resize', () => game.onResize());

// ------------------------------------------------------------------ test hooks / autostart
window.__game = {
  game,
  get G() { const s = game.active; return s && { ...s, scene: s, player: game.player, hands: game.hands, audio: game.audio }; },
  get camera() { return game.camera; }, get renderer() { return game.renderer; }, get clock() { return game.clock; },
  get scene() { return game.active?.scene; },
  setView(x, y, z, yaw, pitch) { const p = game.player; p.pos.set(x, y, z); p.yaw = yaw; p.pitch = pitch; p.vel.set(0, 0, 0); },
  hold(code, on = true) { if (on) game.player.virtual.add(code); else game.player.virtual.delete(code); },
  press(code) { game.player.press(code); if (code === 'KeyE') game.interact(); },
  look(dx, dy) { game.player.mouse.dx += dx; game.player.mouse.dy += dy; },
  setQuality(q) { if (QUALITY[q]) game.setQuality(q); },
  setCone(on) { game.coneOn = on; },
  setFps(on) { ui.setFps(on); },
  pause(p) { game.running = !p; },
  goTo(id, spawn) { return game.goTo(id, spawn); },
  scenes: Object.keys(SCENES),
  // the material registry (render/materials.js): how many shared materials, and any changed after they were made
  materials: async () => ({ ...registryStats(), changed: auditShared() }),
  // fixed-step simulation without rendering (for automated tests)
  sim(seconds, dt = 1 / 60) { const n = Math.round(seconds / dt); for (let i = 0; i < n; i++) { game.simulate(dt); game.updateFade(dt); } return game.clock.t; },
  freeze(on = true) { game.frozen = on; },
  // render one frame and save it through the dev server (.claude/devserver.py) as .claude/shots/<name>.png
  async shot(name = 'shot', fov) {
    const cam = game.camera, f0 = cam.fov;
    if (fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    game.active.lighting.render({ handsOcclude: game.handsOcclude() });
    const blob = await (await fetch(canvas.toDataURL('image/png'))).blob(); // read now, before the buffer is cleared
    if (fov) { cam.fov = f0; cam.updateProjectionMatrix(); }
    return (await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob })).text();
  },
};

if (AUTOSTART) {
  (async () => {
    ui.showStart(false);
    await game.build();
    game.started = true; game.running = true; game.player.enabled = true;
    window.__ready = true;
    game.start();
    if (BENCH !== null) {
      const { runBench } = await import('./dev/bench.js');
      await runBench(game, { mode: BENCH, tag: params.get('tag') || '', shot: (name) => window.__game.shot(name) });
    }
  })().catch((e) => { console.error(e); window.__error = String(e && e.stack || e); });
}
