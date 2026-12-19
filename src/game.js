// The game: what stays the same in every scene (PLAN.md Stage 1).
// Renderer, camera, quality, the game loop, input, pointer lock and menus, the player and the
// first-person hands, audio, the scene switcher (fade to black), and the story systems from
// Stage 2: campaign + save, dialogue subtitles, objectives HUD, "E" prompts, journal board (J)
// and tool belt (1–4, mouse wheel).
//
// Scenes live in src/scenes/: the outdoor city (district chunks), small interiors, and the test
// courtyard. A scene is built the first time it is entered and then kept, so doors are instant.
import * as THREE from 'three';
import './shading.js'; // shader chunk changes shared by every material: before anything is built
import { QUALITY, RENDER, loadQualityName, saveQualityName } from './quality.js';
import { Governor } from './governor.js';
import { loadTextures } from './bakedtextures.js';
import { Player } from './player.js';
import { Hands } from './hands.js';
import { OCCLUDER_LAYER } from './lighting.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { clamp, damp } from './utils.js';

/**
 * Wait for the next frame (so a loading message gets painted), or 50 ms if none comes: a page in a background
 * tab draws no frames, and loading would stop there until the tab is shown again.
 */
const nextPaint = () => new Promise((r) => {
  let done = false;
  const go = () => { if (!done) { done = true; r(); } };
  requestAnimationFrame(go);
  setTimeout(go, 50);
});
import { loadSculpts } from './bakedsculpts.js';
import { preloadAnimals } from './animals.js';
import { loadHeads } from './heads.js';
import { assets } from './assets/manager.js';
import { auditShared } from './render/materials.js';
import { Campaign } from './campaign.js';
import { SaveStore } from './save.js';
import { DialoguePlayer, Subtitles } from './dialogue.js';
import { NoteView } from './note.js';
import { Objectives, ObjectiveHud } from './objectives.js';
import { Board, BoardView } from './board.js';
import { ToolBelt, BeltHud } from './inventory.js';
import { Combat } from './combat.js';
import { slotLabel } from './data/campaign-data.js';
import { FrameClock, CameraSmoother, STEP, worldSteps, debugSlowFrame } from './loop.js';

// Each place's code is fetched the first time the place is needed (AAA-ROADMAP.md Phase 2): the build
// splits every scene and the modules only it uses into a file of its own.
export const SCENES = {
  city: () => import('./scenes/city.js').then((m) => m.CityScene),
  room: () => import('./scenes/test-room.js').then((m) => m.TestRoomScene),
  loft: () => import('./scenes/loft.js').then((m) => m.LoftScene),
  courtyard: () => import('./scenes/courtyard.js').then((m) => m.CourtyardScene),
  prison: () => import('./scenes/prison.js').then((m) => m.PrisonScene),
  course: () => import('./scenes/course.js').then((m) => m.CourseScene),
  palace: () => import('./scenes/palace.js').then((m) => m.PalaceScene),
};

const FADE_OUT = 0.45, FADE_IN = 0.6;

export class Game {
  // startScene: 'story' (where the saved story says: the camp for the Prologue, else the loft),
  // or a scene id for testing ('city', 'courtyard', 'room', 'loft'), or 'bazaar': M1 testing, a throwaway
  // story already in M1 (Nur talked to), at the cloth lane's gateway; or 'm2': a throwaway story at M2
  // (Day 1 Night), in the loft with Nur. The real save is not touched by either
  constructor({ canvas, startScene = 'story' }) {
    this.canvas = canvas;
    this.startId = SCENES[startScene] || startScene === 'bazaar' || startScene === 'm2' ? startScene : 'story';
    this.control = null;   // something that drives the camera instead of the player (the cart ride)
    this.qName = loadQualityName();
    // hands and the guard's head are sculpted in background workers from the moment the page opens; the
    // player's hands at the quality's resolution (a later change of quality applies after a reload)
    this.handCell = QUALITY[this.qName].handCell;
    this.sculpting = loadSculpts({ playerCell: this.handCell }); // baked files (tools/bake-sculpts.mjs), else sculpted now
    this.sculpting.then((s) => console.info(`${s.baked ? 'loaded baked sculpts' : 'sculpted models'} in ${Math.round(s.ms)} ms`), (e) => console.error(e));
    // anti-aliasing belongs to the drawing context, so a change of it takes effect after a reload (ui.texNote)
    this.aaLoaded = !!QUALITY[this.qName].antialias;
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.aaLoaded, powerPreference: 'high-performance', stencil: false });
    renderer.setSize(window.innerWidth, window.innerHeight);
    assets.setRenderer(renderer); // which compressed texture formats this GPU takes (KTX2 models)
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral keeps the albedo hues true (ACES turned the red sandstone salmon pink: AAA-ROADMAP.md A2)
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 4500); // far: the mountains round the city

    this.governor = new Governor(renderer); // dynamic resolution (governor.js)
    this.ui = new UI();
    this.loadedQ = null;
    this.scenes = new Map();     // id -> built GameScene
    this.active = null;
    this.ready = false;
    this.started = false; this.running = false; this.fallbackLook = false; this.frozen = false;
    this.coneOn = false;
    this.red = 0;
    this.fade = { v: 1, phase: 'in', t: 0, delay: 0, fn: null }; // start black, fade in
    this.clock = { t: 0 };                       // game time, s
    this.frameClock = new FrameClock();          // fixed steps for the player (loop.js)
    this.smoother = new CameraSmoother(this.camera);
    this._lastRender = 0;
    this.onFrame = null;                         // (frameMs, renderInfo) after each drawn frame (dev/bench.js)
    this.boardOpen = false;
    this.memory = null;    // the opening memory's pictures while they play (src/memory.js)
  }

  get quality() { return QUALITY[this.qName]; }

  // ------------------------------------------------------------------ build
  async build(onProgress = (p, l) => this.ui.progress(p, l)) {
    const q = this.quality;
    this.loadedQ = this.qName;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    // where start-up time goes (console): ms from page start to each step's end
    const times = {}, mark = (k) => { times[k] = Math.round(performance.now()); };
    mark('code');
    const models = Promise.all([preloadAnimals(), loadHeads()]); // third-party models (assets/models/), fetched meanwhile
    this.T = await loadTextures(q.textureSize, Math.min(q.anisotropy, maxAniso), (p, l) => onProgress(p * 0.8, l));
    mark('textures');
    const tb = this.T.baked;
    console.info(tb ? `loaded ${tb.files} baked textures (${(tb.bytes / 1048576).toFixed(2)} MB) in ${Math.round(tb.ms)} ms` : 'generated textures');
    onProgress(0.82, 'sculpting hands and faces');
    this.S = await this.sculpting;
    mark('sculpts');
    const [, heads] = await models;
    mark('models');
    this.S.heads = heads;
    this.audio = new AudioEngine();
    this.player = new Player(this.camera, this.canvas, null);
    this.hands = new Hands(this.camera, this.T, this.S.playerHand);
    this.buildStory();
    this.hitStop = 0;      // s the action is frozen for after a heavy blow (combat.js)
    this.combat = new Combat(this); // fighting and thrown pebbles (combat.js)
    this.wire();
    onProgress(0.88, 'the city');
    await nextPaint(); // let the message paint (or go on at once in a background tab: utils.js)
    const start = this.startId === 'story' ? this.storyStart()
      : this.startId === 'bazaar' ? { scene: 'city', spawn: 'bazaar' }
      : this.startId === 'm2' ? { scene: 'loft', spawn: 'default' }
      : { scene: this.startId, spawn: 'default' };
    const first = await this.loadScene(start.scene);
    this.activate(first, start.spawn);
    // warm up shaders so the first frames don't hitch
    this.player.update(0.016, 0);
    this.hands.update(0.016, this.player.animState(0));
    this.renderer.compile(first.scene, this.camera);
    mark('scene');
    console.info('start-up (ms since page start): ' + Object.entries(times).map(([k, v]) => `${k} ${v}`).join(', '));
    this.startup = times;
    this.ready = true;
    onProgress(1, 'done');
  }

  buildStory() {
    this.store = new SaveStore();
    let loaded = null;
    try { loaded = this.store.load(); } catch (e) { console.warn('The save could not be read; starting a new story.', e); }
    const m1Test = this.startId === 'bazaar';
    if (m1Test) {
      // M1 test: a fresh story with the Prologue done, never saved (the real save stays as it was)
      this.campaign = new Campaign();
      this.campaign.completeMainMission('prologue');
    } else if (this.startId === 'm2') {
      // M2 test: a fresh story with the Prologue and M1 done and the two free slots after M1 passed, never saved
      this.campaign = new Campaign();
      this.campaign.completeMainMission('prologue');
      this.campaign.completeMainMission('M1');
      while (!this.campaign.currentMission) this.campaign.skipSlot();
    } else {
      this.campaign = loaded?.campaign ?? new Campaign();
      this.store.autosave(this.campaign);
      if (!loaded) this.store.save(this.campaign);
    }

    this.board = new Board();
    this.board.bindCampaign(this.campaign);
    this.boardView = new BoardView(this.board);
    // the board can also close itself (click outside it): keep our state in step
    const close = this.boardView.close.bind(this.boardView);
    this.boardView.close = () => { close(); this.onBoardClosed(); };

    this.belt = new ToolBelt({ board: this.board });
    this.belt.bindCampaign(this.campaign);
    this.beltHud = new BeltHud(this.belt);
    this.hands.bindBelt(this.belt); // the selected tool is shown in hand (props/held-props.js)

    this.objectives = new Objectives();
    this.objectives.bindCampaign(this.campaign);
    if (m1Test) this.objectives.complete('talk_nur'); // straight to "Find Mir Bakhsh at the cloth market"
    this.objectiveHud = new ObjectiveHud(this.objectives);

    this.noteView = new NoteView();
    this.subtitles = new Subtitles();
    this.dialogue = new DialoguePlayer({ subtitles: this.subtitles, getFlag: (f) => this.campaign.flag(f) });
  }

  /** Where the saved story starts: the caravan camp during the Prologue, otherwise the pigeon loft. */
  storyStart() {
    if (this.campaign.inPrison) return { scene: 'prison', spawn: 'cell' }; // a capture can't be undone by reloading
    if (this.campaign.currentMission?.id === 'prologue') return { scene: 'city', spawn: 'camp' };
    return { scene: 'loft', spawn: 'default' };
  }

  /** Called once when the player first enters the game (after the start menu). */
  onGameStart() { this.active?.onGameStart?.(); }

  /** Black screen now, run fn (may be async, e.g. a remembered conversation), then fade in. */
  holdBlack(fn) {
    const f = this.fade = { v: 1, phase: 'hold', t: 0, fn };
    Promise.resolve().then(fn).catch((e) => console.error(e)).finally(() => { if (this.fade === f) f.phase = 'in'; });
  }

  /** Build a scene the first time it is needed; afterwards it is kept in memory. */
  async loadScene(id) {
    if (this.scenes.has(id)) return this.scenes.get(id);
    const load = SCENES[id];
    if (!load) throw new Error(`Unknown scene "${id}"`);
    const Scene = await load();
    if (this.scenes.has(id)) return this.scenes.get(id); // built by another call while the code loaded
    const s = new Scene(this);
    const t0 = performance.now();
    await s.build();
    s.built = true;
    s.lighting.suspend(); // activate() resumes it
    this.scenes.set(id, s);
    console.info(`built scene ${id} in ${Math.round(performance.now() - t0)} ms`);
    return s;
  }

  /** Show a scene now and put the player at one of its spawns. */
  activate(s, spawnId = 'default') {
    const prev = this.active;
    if (prev && prev !== s) { prev.leave(); prev.lighting.suspend(); }
    this.control = null;
    this.hands.root.visible = true;
    this.dialogue?.stop();
    s.lighting.resume();
    auditShared(); // warns if a shared material was changed after it was made (render/materials.js)
    s.scene.add(this.camera); // the hands are children of the camera, so they come along
    const sp = s.spawns[spawnId] ?? s.spawns.default;
    const p = this.player;
    p.col = s.col;
    p.extraColliders = [];
    p.reset(sp.pos, sp.yaw);
    p.updateCamera(0, this.clock.t); // place the camera before the first frame
    this.smoother.reset();
    this.active = s;
    this.combat?.reset();
    this.audio.setScene(s);
    s.enter(spawnId);
    this.renderer.compile(s.scene, this.camera);
    this.governor?.reset(performance.now()); // the new place is judged on its own, after it settles
  }

  /** Go through a door: fade out, switch scene (building it if needed), fade in. */
  goTo(id, spawnId) {
    if (this.fade.phase === 'out' || this.fade.phase === 'hold') return Promise.resolve(false);
    return new Promise((resolve) => {
      this.fadeThen(async () => {
        const s = await this.loadScene(id);
        this.activate(s, spawnId);
        resolve(true);
      });
    });
  }

  /** After `delay` seconds, fade to black, run fn (may be async), then fade back in. */
  fadeThen(fn, { delay = 0 } = {}) {
    this.fade = { v: this.fade.v, phase: delay > 0 ? 'wait' : 'out', t: delay, fn };
  }

  /**
   * A guard has Azar (M1 on; the Prologue throws him out instead, prologue.js). STORY.md "Prison rule":
   * the grab, a fade, the capture is counted and saved, and he wakes in the step-well prison.
   * Azar keeps everything he carries (the user's call, 7 Dec 2026). by: the guard's position, to look at.
   */
  capture({ by = null } = {}) {
    if (this.capturing || this.campaign.inPrison || this.campaign.currentMission?.id === 'prologue') return false;
    this.capturing = true;
    const P = this.player, a = this.audio;
    this.dialogue.stop();
    this.dialogue.play('capture.grab');
    if (a.ready) {
      a.alert(); a.caught();
      a.burst({ dur: 0.18, type: 'lowpass', freq: 380, q: 0.8, gain: 0.55 });      // the grab
      a.burst({ dur: 1.0, freq: 1500, q: 0.6, gain: 0.1, attack: 0.25, delay: 0.6 }); // feet dragged
    }
    this.flashRed(0.7, true);
    this.hands.root.visible = false;
    // held: the view snaps to the guard, jerks, and is pulled down
    const pitch0 = P.pitch;
    let yaw0 = P.yaw, tt = 0;
    if (by) yaw0 = Math.atan2(-(by.x - P.pos.x), -(by.z - P.pos.z));
    const yawStart = P.yaw;
    this.control = {
      update: (dt, t) => {
        tt += dt;
        const k = Math.min(1, tt / 0.35), d = Math.min(1, Math.max(0, (tt - 0.5) / 0.9));
        P.yaw = yawStart + (((yaw0 - yawStart + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k + Math.sin(t * 23) * 0.03 * (1 - d);
        P.pitch = pitch0 * (1 - d) - 0.9 * d * d + Math.sin(t * 31) * 0.02;
        P.updateCamera(dt, t);
        this.flashRed(0.5 + tt * 0.2, true);
      },
    };
    // M2: getting caught is the plan (STORY.md M2 step 1): not counted, costs nothing, and the Kotwal
    // comes before the prison (scenes/m2.js)
    const scripted = this.campaign.currentMission?.id === 'M2';
    this.fadeThen(async () => {
      if (scripted) {
        this.campaign.caught({ scripted: true });
        this.objectives.complete('melon'); // (caught some other way before the melon: it counts the same)
        this.objectives.complete('grabbed');
        this.red = 0;
        if (this.active?.m2) this.active.m2.stageKotwal(); // goes on to toDeepCells() itself
        else await this.toDeepCells();
        return;
      }
      this.ui.message('<span style="font-size:22px">Taken to the step-well prison</span>', 2.2);
      const r = this.campaign.caught();     // counts it, costs a slot and autosaves (save.js)
      await new Promise((res) => setTimeout(res, 1800));
      const prison = await this.loadScene('prison');
      this.activate(prison, 'cell');
      this.red = 0;
      this.capturing = false;
      prison.wake(r);
    }, { delay: 1.5 });
    return true;
  }

  /** M2's scripted capture: thrown in the deep cells (after the Kotwal, scenes/m2.js). */
  async toDeepCells() {
    this.ui.message('<span style="font-size:22px">Thrown in the deep cells of the step-well prison</span>', 2.2);
    await new Promise((res) => setTimeout(res, 1800));
    const prison = await this.loadScene('prison');
    this.activate(prison, 'cell');
    this.red = 0;
    this.capturing = false;
    prison.wake({ lostSlot: -1, wakeLine: -1, scripted: true });
  }

  /** What a capture cost, for the wake-up message. */
  captureCost({ lostSlot }) {
    const c = this.campaign;
    if (lostSlot < 0) return 'No free time left to lose.';
    const from = c.state.prison?.fromSlot;
    return lostSlot === from
      ? `The escape takes the rest of ${slotLabel(lostSlot)}.`
      : `The mission waits until you are out. Lost: ${slotLabel(lostSlot)}.`;
  }

  /** The world hides the hands where it's in front of them: in a takedown, and on a ledge (the fingers go
   * over the top, out of sight), not otherwise (so they never vanish into a wall you stand against). */
  /** Also places the edge occluder: an invisible box, drawn only into the hands' depth mask, matching the
   * collider of the edge being held or climbed, so the fingers vanish over its top like real ones. */
  handsOcclude() {
    const p = this.player;
    this.placeEdgeOccluder(p);
    return p.takedown.active || p.hang.active || p.climb.active;
  }

  placeEdgeOccluder(p) {
    let c = null;
    if (p.hang.active) c = p.hang.e?.c;
    else if (p.climb.active) {
      const g = p.climb.grip, mx = (g[0].x + g[1].x) / 2, mz = (g[0].z + g[1].z) / 2;
      let dx = mx - p.climb.fromX, dz = mz - p.climb.fromZ; const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      c = this.active.col.surfaceAt(mx + dx * 0.08, mz + dz * 0.08, g[0].y + 0.1).c;
    }
    let m = this.edgeOccluder;
    if (!c || c.type !== 'box') { if (m) m.visible = false; return; }
    if (!m) {
      m = this.edgeOccluder = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
      m.layers.set(OCCLUDER_LAYER); // never drawn in the main pass, only into the hands' depth
      m.matrixAutoUpdate = true;
    }
    if (m.parent !== this.active.scene) this.active.scene.add(m);
    m.visible = true;
    m.position.set(c.x, (c.y0 + c.y1) / 2, c.z);
    m.rotation.set(0, c.yaw, 0);
    m.scale.set(c.hx * 2, c.y1 - c.y0, c.hz * 2);
  }

  /** The camera under water: a thick green-blue fog (dark at night) and muffled sound. */
  underwater(on) {
    const sc = this.active?.scene;
    if (on === !!this._under && (!on || this._under.scene === sc)) return;
    if (this._under) { // back out: the scene's own fog
      const u = this._under;
      if (u.scene.fog) { u.scene.fog.color.copy(u.color); u.scene.fog.density = u.density; }
      if (u.lighting) u.lighting.underwater = false;
      this._under = null;
      this.audio.setMuffle?.(false);
    }
    if (on && sc?.fog) {
      this._under = { scene: sc, color: sc.fog.color.clone(), density: sc.fog.density, lighting: this.active.lighting };
      if (this.active.lighting) this.active.lighting.underwater = true; // even fog under water, not thinning with height
      const night = this.active.lighting?.time === 'night';
      sc.fog.color.setRGB(...(night ? [0.004, 0.012, 0.016] : [0.04, 0.13, 0.14]));
      sc.fog.density = 0.16;
      this.audio.setMuffle?.(true);
    }
  }

  flashRed(v, sustain = false) { this.red = sustain ? Math.max(this.red, v) : v; }

  // ------------------------------------------------------------------ input
  wire() {
    const { player, audio } = this;
    // a scene can say what the ground is where the collision only knows 'stone' (the camp's earth)
    const ground = (surface) => this.active?.sound?.stepSurface?.(surface, player.pos) ?? surface;
    const footfall = (surface, loud, kind) => this.active?.ambient?.footfall(surface, loud, player.pos, kind); // dust
    player.onStep = (surface, loud) => { const s = ground(surface); audio.footstep(s, loud); footfall(s, loud, 'step'); };
    player.onLand = (surface, loud) => { const s = ground(surface); audio.land(s, loud); footfall(s, loud, 'land'); };
    player.onJump = () => audio.jump();
    player.onClimb = () => audio.climb();
    // a vault's palm on the stone and the roll's skid kick up dust (no extra sound: the step and land carry it)
    player.onDust = (surface, loud) => footfall(ground(surface), loud, 'land');
    player.onBlocked = (text) => this.ui.message(text, 1.6);
    player.onNoise = (pos, radius, kind) => this.active?.guard?.hear(pos, radius, kind, this.clock.t);
    player.onInteractHit = (torch) => this.active?.onInteractHit?.(torch);
    player.onSurface = (spent) => audio.gasp?.(spent);
    // out of breath under water: never death (STORY.md). He blacks out and comes to on the bank.
    player.onBlackout = (at) => {
      this.holdBlack(async () => {
        player.reset(at, player.yaw);
        this.ui.message('Azar comes to on the bank, coughing up water', 3);
        await new Promise((r) => setTimeout(r, 900));
      });
    };

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyJ' && this.started && (this.running || this.boardOpen)) { this.toggleBoard(); return; }
      if (e.code === 'Escape' && this.boardOpen) { this.boardView.close(); return; }
      if (!this.running || e.repeat) return;
      if (this.noteView?.isOpen) { if (['KeyE', 'Enter', 'Space'].includes(e.code)) this.noteView.close(); return; }
      if (e.code === 'KeyF') this.ui.setFps(!this.ui.fpsOn);
      if (e.code === 'KeyV') { this.coneOn = !this.coneOn; this.ui.setCone(this.coneOn); }
      if (e.code === 'KeyR') this.resetScene();
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'Enter') this.dialogue.next();
      const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (n >= 0) { if (this.belt.pendingSwap) this.belt.resolveSwap(n); else this.belt.select(n); }
      if (e.code === 'KeyQ' && this.belt.pendingSwap) this.belt.resolveSwap(null);
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'KeyE') this.active?.interactions.release(); });
    this.combat.bind(); // left mouse strike / throw, right mouse block
    window.addEventListener('wheel', (e) => { if (this.running && e.deltaY) this.belt.scroll(Math.sign(e.deltaY)); }, { passive: true });
  }

  /** E: the scene's own actions first (takedown, torches), then the generic prompts (doors, talk…). */
  interact() {
    const { player } = this;
    if (player.takedown.active || player.climb.active || player.interact.active) return false;
    if (this.fade.phase !== 'none') return false;
    if (this.control) return this.active.tryInteract();
    return this.active.tryInteract() || this.active.interactions.press() || player.lowerToHang() || player.braceIn();
  }

  resetScene() {
    this.active.reset();
    this.red = 0;
  }

  /** A written page fills the screen and the world waits until it is put away (src/note.js). */
  readNote(id) {
    this.player.keys.clear();
    if (this.audio.ready) this.audio.burst({ dur: 0.12, type: 'highpass', freq: 2600, gain: 0.06 }); // paper unfolding
    return this.noteView.open(id).then(() => {
      if (this.audio.ready) this.audio.burst({ dur: 0.08, type: 'highpass', freq: 3200, gain: 0.04 });
    });
  }

  toggleBoard() { if (this.boardOpen) this.boardView.close(); else this.openBoard(); }
  openBoard() {
    if (this.boardOpen) return;
    this.boardOpen = true;
    this.running = false; this.player.enabled = false; this.player.keys.clear();
    this.boardView.open();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  onBoardClosed() {
    if (!this.boardOpen) return;
    this.boardOpen = false;
    if (this.fallbackLook) { this.running = true; this.player.enabled = true; return; }
    // J is a key press, so the browser lets us take the mouse again; after Esc or a click it may not
    const pause = () => { this.ui.showPause(true); this.audio?.hold('menu', true); };
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(pause);
    } catch { pause(); }
  }

  // ------------------------------------------------------------------ loop
  /** One whole step of everything, dt seconds. The tests step the game this way (window.__game.sim). */
  simulate(dt) {
    this.clock.t += dt;
    if (!this.control) this.player.update(dt, this.clock.t);
    this.stepWorld(dt);
    this.present(dt);
  }

  /**
   * One frame of play, dt real seconds (loop.js): the player in fixed 1/60 s steps, the world in real
   * time in pieces of at most 1/15 s, then the camera drawn part-way between the last two player steps.
   */
  advance(dt) {
    const { player } = this;
    const t0 = this.clock.t;
    if (!this.control) {
      player.beginFrame(dt);
      const n = this.frameClock.steps(dt);
      for (let i = 1; i <= n && !this.control; i++) {
        this.smoother.beforeStep();
        player.update(STEP, t0 + i * STEP, { look: false });
        this.smoother.afterStep();
      }
    }
    const w = worldSteps(dt);
    for (let i = 0; i < w.n; i++) { this.clock.t += w.dt; this.stepWorld(w.dt); }
    if (!this.control) { this.smoother.place(this.frameClock.alpha); player.aimCamera(); }
    this.present(dt);
  }

  /** The world for dt seconds: a scripted camera, the scene (guards, people, events) and the fighting. */
  stepWorld(dt) {
    const { player } = this;
    const s = this.active, t = this.clock.t;
    if (this.control) this.control.update(dt, t); // e.g. hidden in the cart: it moves the camera
    // under water nobody can see him
    else player.lightLevel = damp(player.lightLevel, player.swim.under ? 0 : s.lightLevel(player.pos), 6, dt);
    s.update(dt, t);
    this.combat.update(dt, t);
  }

  /** Once a frame, after the simulation: the hands, the listener, prompts, subtitles and the HUD. */
  present(dt) {
    const { player, hands, audio, camera, ui } = this;
    const s = this.active, t = this.clock.t;
    // the hands only animate: a long frame is drawn as at most 50 ms of their motion
    if (!this.control) { const st = player.animState(t); st.combat = this.combat.anim; hands.update(Math.min(dt, 0.05), st); }
    audio.updateListener(camera, dt, t);
    if (!this.control) s.interactions.update(dt, player);
    this.dialogue.update(dt);
    // HUD
    const generic = this.control ? '' : s.interactions.promptHtml || (player.edgeHang ? '<b>E</b>Hang from the edge' : player.braceSpot ? '<b>E</b>Brace and climb' : '');
    ui.prompt(this.fade.phase === 'none' ? (this.combat.promptHtml() || s.promptHtml() || generic) : '');
    ui.gem(player.lightLevel);
    ui.breath(player.swim.active ? player.swim.breath : 1, player.swim.choke > 0); // only in the water
    this.underwater(!this.control && player.camUnder);
    const g = s.guardState?.();
    if (g) ui.guard(g.state, g.awareness);
    else ui.status(`${s.status() || s.title} · ${this.campaign.current.label}`);
    this.red = Math.max(0, this.red - dt * 0.8);
  }

  updateFade(dt) {
    const f = this.fade;
    if (f.phase === 'wait') { f.t -= dt; if (f.t <= 0) f.phase = 'out'; }
    else if (f.phase === 'out') {
      f.v = Math.min(1, f.v + dt / FADE_OUT);
      if (f.v >= 1) {
        f.phase = 'hold';
        Promise.resolve().then(f.fn).catch((e) => console.error(e)).finally(() => { if (this.fade === f) f.phase = 'in'; });
      }
    } else if (f.phase === 'in') {
      f.v = Math.max(0, f.v - dt / FADE_IN);
      if (f.v <= 0) f.phase = 'none';
    }
  }

  frame(now) {
    requestAnimationFrame((n) => this.frame(n));
    // real time since the last frame (a gap over 0.25 s, e.g. a hidden tab, counts as 0.25 s)
    const dt = this.frameClock.tick(now);
    if (!this.ready) return;
    debugSlowFrame(); // ?slow=N
    if (this.running && !this.frozen) {
      if (this.noteView?.isOpen) { /* reading: the world waits */ }
      else if (this.hitStop > 0) this.hitStop -= dt; // a heavy blow lands: the action freezes for a heartbeat (combat.js)
      else if (this.fade.phase !== 'hold') this.advance(dt);
      else { this.dialogue.update(dt); this.memory?.update(dt); } // the opening memory, before the city shows
    }
    if (!this.frozen) this.updateFade(dt);
    // paused, or a menu or the board in front: nothing moves, so ten pictures a second are plenty
    if (!this.running && this.fade.phase === 'none' && now - this._lastRender < 100) return;
    const rdt = this._lastRender ? Math.min(0.25, (now - this._lastRender) / 1000) : dt;
    this._lastRender = now;
    this.renderer.info.reset();
    const q = this.quality, gov = this.governor;
    gov.begin(q);
    this.active.lighting.render({ handsOcclude: this.handsOcclude(), control: !!this.control });
    gov.end(now);
    gov.update(now, q, this.frameClock.raw, this.running && !this.frozen && !this.control && this.fade.phase === 'none' && !this.noteView?.isOpen);
    this.ui.screenFx(this.red, this.fade.v);
    const chunks = this.active.chunks?.summary();
    const gl = gov.last;
    const res = `${this.renderer.domElement.width}×${this.renderer.domElement.height}` + (gov.enabled(q) ? `  scale ${(RENDER.scale ?? q.renderScale).toFixed(2)} (auto)` + (gl?.p75 ? `  GPU ${gl.p75.toFixed(1)} ms` : '') : '');
    this.ui.update(rdt, this.renderer, { quality: this.quality.name, res, scene: this.active.id + (chunks ? `  ${chunks}` : '') });
    this.onFrame?.(this.frameClock.raw, this.renderer.info.render);
  }

  start() { requestAnimationFrame((n) => this.frame(n)); }

  // ------------------------------------------------------------------ settings
  setQuality(name) {
    this.qName = name; saveQualityName(name);
    this.governor.setQuality(this.quality, performance.now()); // back to the tier's own render scale
    for (const s of this.scenes.values()) s.applyQuality(this.quality);
    this.ui.texNote(this.loadedQ, name, this.aaLoaded);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    clearTimeout(this._resizeTimer);
    this._resizeTimer = setTimeout(() => this.active?.onResize(), 150);
  }

  /** Delete the save and start the story again from the Prologue (reloads the page). */
  newStory() {
    this.store?.delete();
    location.reload();
  }
}
