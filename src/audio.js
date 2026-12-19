// All sound is synthesised with the Web Audio API: wind, crickets, pigeons, fountain, torch crackle,
// footsteps per surface, landing, splashes, guard steps and alert cues.
import { mulberry32 } from './utils.js';

export class AudioEngine {
  constructor() { this.ctx = null; this.ready = false; this.volume = 0.8; this.holds = new Set(); }

  /**
   * Silence all sound while a reason holds ('hidden': the tab is in the background; 'menu': the pause
   * menu is open); it comes back when no reason is left.
   */
  hold(reason, on) {
    if (on) this.holds.add(reason); else this.holds.delete(reason);
    const c = this.ctx;
    if (!c) return;
    if (this.holds.size) { if (c.state === 'running') c.suspend(); }
    else if (c.state === 'suspended') c.resume();
  }

  /** Start the sound (on the first click into the game) with the scene that is showing. */
  init(scene) {
    if (this.ctx) { if (!this.holds.size) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.rnd = mulberry32(3);
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    // under water: everything through a low-pass (setMuffle)
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000;
    this.master.connect(this.muffle).connect(comp).connect(ctx.destination);
    this.sr = ctx.sampleRate;
    this.white = this.makeNoise(2, 'white');
    this.brown = this.makeNoise(6, 'brown');
    this.crackle = this.makeCrackle(4);
    this.water = this.makeWater(3);

    // ambience: wind (louder up on the roofs, muffled indoors: updateListener)
    const wind = this.loop(this.brown, 0.0);
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.6;
    const wg = this.windGain = ctx.createGain(); wg.gain.value = 0.16;
    wind.connect(wf).connect(wg).connect(this.master);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.025; // a gentle drift, not a breathing swell
    lfo.connect(lfoG).connect(wg.gain); lfo.start();
    lfo.frequency.value = 0.031;
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.05;
    const lfo2G = ctx.createGain(); lfo2G.gain.value = 60;
    lfo2.connect(lfo2G).connect(wf.frequency); lfo2.start();

    this.ready = true;
    this.nextCricket = 2; this.nextPigeon = 4;
    this.setScene(scene ?? this.pendingScene);
    if (this.holds.size) ctx.suspend();
  }

  /**
   * The scene's own sounds: its torches and fountain, and its `sound` spec (all optional):
   *   wind (multiplier), indoor (muffles the wind), crickets() -> bool, pigeonSpot() -> {x,y,z},
   *   stepSurface(surface, pos) -> surface, start(audio) (make loops), update(audio, dt, t, listenerPos).
   * The old scene's loops fade out. Torch kind: torch.sound = 'fire' | 'lamp' | 'torch' | false.
   */
  setScene(scene) {
    this.scene = scene;
    if (!this.ready) { this.pendingScene = scene; return; }
    const ctx = this.ctx, now = ctx.currentTime;
    if (this.bus) {
      const old = this.bus, srcs = this.sources;
      old.gain.setTargetAtTime(0, now, 0.12);
      setTimeout(() => { for (const s of srcs) { try { s.stop(); } catch { /* already stopped */ } } old.disconnect(); }, 1200);
    }
    const bus = this.bus = ctx.createGain();
    bus.gain.setValueAtTime(0, now); bus.gain.setTargetAtTime(1, now, 0.25);
    bus.connect(this.master);
    this.sources = [];
    this.sound = scene?.sound ?? {};

    if (scene?.fountain) {
      const p = scene.fountain;
      const fg = ctx.createGain(); fg.gain.value = 0.55;
      this.sceneLoop(this.water, 0).connect(fg).connect(this.panner(p.x, 0.8, p.z, 2.0)).connect(bus);
    }
    // torches, braziers, lamps and the campfire
    this.torchLevels = [];
    this.torchGains = (scene?.torches ?? []).map((t, i) => {
      const kind = t.sound ?? (t.range && t.range <= 8 ? 'lamp' : 'torch');
      if (kind === false) return null;
      const level = kind === 'fire' ? 1.0 : kind === 'lamp' ? 0.06 : 0.5;
      this.torchLevels[i] = level;
      const p = this.panner(t.pos.x, t.pos.y, t.pos.z, kind === 'fire' ? 2.2 : 1.2);
      const g = ctx.createGain(); g.gain.value = t.lit === false ? 0 : level;
      const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = kind === 'fire' ? 140 : 180;
      const rg = ctx.createGain(); rg.gain.value = kind === 'fire' ? 0.25 : 0.2;
      this.sceneLoop(this.brown, this.rnd() * 5).connect(rf).connect(rg).connect(g);
      const src = this.sceneLoop(this.crackle, this.rnd() * 4);
      if (kind === 'fire') src.playbackRate.value = 0.8; // bigger logs: slower, deeper pops
      src.connect(g).connect(p).connect(bus);
      return g;
    });
    this.sound.start?.(this);
  }

  /** A looping source that belongs to the current scene (stopped when the scene changes). */
  sceneLoop(buffer, offset) {
    const s = this.loop(buffer, offset);
    this.sources?.push(s);
    return s;
  }

  /** Head under water: muffle everything (and a low rumble of the water itself). */
  setMuffle(on) {
    if (!this.ctx) return;
    this.muffle.frequency.setTargetAtTime(on ? 420 : 20000, this.ctx.currentTime, 0.06);
    if (on) this.burst({ dur: 0.5, type: 'lowpass', freq: 300, gain: 0.25, attack: 0.02, buffer: this.brown });
  }

  /** Coming up for air: a gasp, harder the longer he was under (spent 0..1). */
  gasp(spent = 0.5) {
    if (!this.ctx || spent < 0.15) return;
    const g = 0.12 + spent * 0.3;
    this.burst({ dur: 0.35 + spent * 0.3, type: 'bandpass', freq: 1300, freqEnd: 700, q: 1.2, gain: g, attack: 0.03 });
    if (spent > 0.6) this.burst({ dur: 0.25, type: 'bandpass', freq: 900, q: 1.5, gain: g * 0.7, attack: 0.02, delay: 0.55 });
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  makeNoise(sec, kind) {
    const n = Math.floor(this.sr * sec);
    const b = this.ctx.createBuffer(1, n, this.sr);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = this.rnd() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return b;
  }
  makeCrackle(sec) {
    const n = Math.floor(this.sr * sec);
    const b = this.ctx.createBuffer(1, n, this.sr);
    const d = b.getChannelData(0);
    let i = 0;
    while (i < n) {
      i += Math.floor(this.sr * (0.008 + this.rnd() * this.rnd() * 0.12));
      const len = Math.floor(this.sr * (0.001 + this.rnd() * 0.004));
      const amp = 0.15 + this.rnd() * 0.85;
      for (let k = 0; k < len && i + k < n; k++) d[i + k] += (this.rnd() * 2 - 1) * amp * Math.exp(-k / (len * 0.3));
    }
    // soft hiss bed
    for (let k = 0; k < n; k++) d[k] += (this.rnd() * 2 - 1) * 0.03;
    return b;
  }
  makeWater(sec) {
    const n = Math.floor(this.sr * sec);
    const b = this.ctx.createBuffer(2, n, this.sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let lp = 0, bp1 = 0, bp2 = 0;
      for (let i = 0; i < n; i++) {
        const w = this.rnd() * 2 - 1;
        lp += (w - lp) * 0.35;
        bp1 += (lp - bp1) * 0.08;
        const v = lp - bp1;
        const mod = 0.6 + 0.4 * Math.sin(i / this.sr * 7.3 + ch) * Math.sin(i / this.sr * 2.1);
        d[i] = v * mod * 1.6;
        // droplets: short sine blips
        if (this.rnd() < 0.0009) {
          const f = 600 + this.rnd() * 1400, len = Math.floor(this.sr * 0.03);
          for (let k = 0; k < len && i + k < n; k++) d[i + k] += Math.sin(k / this.sr * f * Math.PI * 2 * (1 + k / len * 0.6)) * 0.25 * Math.exp(-k / (len * 0.25));
        }
      }
      // crossfade ends for a seamless loop
      const fade = Math.floor(this.sr * 0.05);
      for (let i = 0; i < fade; i++) { const t = i / fade; d[i] *= t; d[n - 1 - i] *= t; }
    }
    return b;
  }

  loop(buffer, offset) {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer; s.loop = true;
    s.start(0, offset % buffer.duration);
    return s;
  }
  panner(x, y, z, ref = 1.5, max = 80, rolloff = 1.3) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
    p.refDistance = ref; p.rolloffFactor = rolloff; p.maxDistance = max;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    return p;
  }
  /** A panner at pos, into the master: the output for a positioned one-shot. */
  at(pos, ref = 1.5, max = 80, rolloff = 1.3) {
    const p = this.panner(pos.x, pos.y, pos.z, ref, max, rolloff);
    p.connect(this.master);
    return p;
  }
  static move(p, pos, ctx) {
    const now = ctx.currentTime;
    if (p.positionX) { p.positionX.setTargetAtTime(pos.x, now, 0.05); p.positionY.setTargetAtTime(pos.y, now, 0.05); p.positionZ.setTargetAtTime(pos.z, now, 0.05); } else p.setPosition(pos.x, pos.y, pos.z);
  }

  updateListener(camera, dt, t) {
    if (!this.ready) return;
    const L = this.ctx.listener;
    const p = camera.position;
    const f = { x: -Math.sin(camera.rotation.y), z: -Math.cos(camera.rotation.y) };
    if (L.positionX) {
      const now = this.ctx.currentTime;
      L.positionX.setTargetAtTime(p.x, now, 0.02); L.positionY.setTargetAtTime(p.y, now, 0.02); L.positionZ.setTargetAtTime(p.z, now, 0.02);
      L.forwardX.setTargetAtTime(f.x, now, 0.02); L.forwardY.setTargetAtTime(0, now, 0.02); L.forwardZ.setTargetAtTime(f.z, now, 0.02);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, 0, f.z, 0, 1, 0); }
    // wind: stronger up on the roofs, muffled indoors
    const S = this.sound || {};
    const lvl = S.indoor ? 0.035 : 0.12 + 0.12 * Math.min(1, Math.max(0, (p.y - 2) / 8));
    this.windGain.gain.setTargetAtTime(lvl * (S.wind ?? 1), this.ctx.currentTime, 0.8);
    // occasional crickets (round the listener) and pigeons (where the scene keeps them)
    this.nextCricket -= dt; this.nextPigeon -= dt;
    if (this.nextCricket <= 0) { if (S.crickets?.()) this.cricket(p); this.nextCricket = 1.5 + this.rnd() * 5; }
    if (this.nextPigeon <= 0) { const at = S.pigeonSpot?.(); if (at) this.pigeon(at); this.nextPigeon = 7 + this.rnd() * 14; }
    S.update?.(this, dt, t, p);
  }

  setTorch(i, lit) {
    if (!this.ready) return;
    const g = this.torchGains[i];
    if (!g) return;
    g.gain.setTargetAtTime(lit ? this.torchLevels[i] : 0.0, this.ctx.currentTime, lit ? 0.3 : 0.08);
    if (!lit) this.hiss();
  }

  // ----------------------------------------------------------------- one-shots
  burst({ dur = 0.08, type = 'bandpass', freq = 1000, q = 1, gain = 0.3, attack = 0.002, pos = null, buffer = null, freqEnd = null, rate = 1, out = null, delay = 0 }) {
    const ctx = this.ctx, now = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = buffer || this.white;
    s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(f).connect(g);
    if (out) g.connect(out); else if (pos) g.connect(this.panner(pos.x, pos.y + 0.1, pos.z, 1.2)).connect(this.master); else g.connect(this.master);
    s.start(now, this.rnd() * 1.5);
    s.stop(now + dur + 0.05);
  }
  tone({ freq = 200, freqEnd = null, dur = 0.1, gain = 0.2, type = 'sine', pos = null, delay = 0, filter = null, out = null }) {
    const ctx = this.ctx, now = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, now);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    let node = o;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node.connect(f); node = f; }
    node.connect(g);
    if (out) g.connect(out); else if (pos) g.connect(this.panner(pos.x, pos.y, pos.z, 2)).connect(this.master); else g.connect(this.master);
    o.start(now); o.stop(now + dur + 0.05);
  }

  // ----------------------------------------------------------------- the opening (memory + city intro)
  /** One drop of water falling into a still pool, somewhere in the dark. */
  drip(gain = 0.13) {
    if (!this.ready) return;
    const f = 1300 + this.rnd() * 600;
    this.tone({ freq: f, freqEnd: f * 0.45, dur: 0.11, gain });
    this.tone({ freq: f * 1.9, freqEnd: f * 0.9, dur: 0.05, gain: gain * 0.35, delay: 0.012 });
  }

  /** A long held sound from a looped buffer through a filter, with a slow rise and fall. */
  held({ buffer, dur, gain, type = 'lowpass', freq = 400, freqEnd = null, q = 0.7, attack = 0.4, release = 0.8, rate = 1 }) {
    if (!this.ready) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = buffer; s.loop = true; s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, now); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.setValueAtTime(gain, now + Math.max(attack, dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(now, this.rnd() * 2);
    s.stop(now + dur + 0.1);
  }

  /** A heavy stone slab dragged across stone, ending in a deep thud. */
  stoneDoor(dur = 2.4) {
    if (!this.ready) return;
    this.held({ buffer: this.brown, dur, gain: 0.9, freq: 260, freqEnd: 140, q: 1.4, attack: 0.25, release: 0.3, rate: 0.6 });
    this.held({ buffer: this.crackle, dur, gain: 0.35, type: 'bandpass', freq: 520, freqEnd: 300, q: 0.9, attack: 0.3, release: 0.3, rate: 0.5 });
    this.tone({ freq: 62, freqEnd: 34, dur: 1.4, gain: 0.7, type: 'sine', delay: dur - 0.05 });
    this.tone({ freq: 120, freqEnd: 60, dur: 0.5, gain: 0.3, type: 'triangle', delay: dur - 0.05, filter: 300 });
  }

  /** Water flooding in, loud, then cut off into silence. */
  waterRush(dur = 3.2) {
    if (!this.ready) return;
    this.held({ buffer: this.water, dur, gain: 1.1, freq: 700, freqEnd: 2600, attack: 0.5, release: 1.2, rate: 0.8 });
    this.held({ buffer: this.brown, dur, gain: 0.6, freq: 180, attack: 0.6, release: 1.2 });
  }

  /** A slow, wide drone chord under the city intro, with distant drums. Returns stop(sec). */
  swell(dur = 30) {
    if (!this.ready) return () => {};
    const ctx = this.ctx, now = ctx.currentTime;
    const bus = ctx.createGain(); bus.gain.value = 1; bus.connect(this.master);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.6;
    f.frequency.setValueAtTime(260, now);
    f.frequency.linearRampToValueAtTime(1100, now + dur * 0.45);
    f.frequency.linearRampToValueAtTime(420, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 4);
    g.gain.setValueAtTime(0.16, now + dur - 6);
    g.gain.linearRampToValueAtTime(0.0001, now + dur);
    f.connect(g).connect(bus);
    const oscs = [];
    for (const [hz, type, v] of [[73.4, 'sawtooth', 0.5], [110, 'sawtooth', 0.35], [146.8, 'triangle', 0.5], [174.6, 'triangle', 0.32], [220, 'sine', 0.25]]) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.detune.value = det;
        const og = ctx.createGain(); og.gain.value = v * 0.5;
        o.connect(og).connect(f);
        o.start(now); o.stop(now + dur + 0.1);
        oscs.push(o);
      }
    }
    // distant drums from inside the walls (STORY.md: "drums in the distance")
    for (let k = 0, t = 1.5; t < dur - 3; k++, t += k % 4 === 3 ? 1.2 : 0.6) {
      const at = now + t, o = ctx.createOscillator(), dg = ctx.createGain();
      o.frequency.setValueAtTime(90, at); o.frequency.exponentialRampToValueAtTime(52, at + 0.35);
      dg.gain.setValueAtTime(0, at); dg.gain.linearRampToValueAtTime(k % 4 === 0 ? 0.2 : 0.11, at + 0.01);
      dg.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      o.connect(dg).connect(bus); o.start(at); o.stop(at + 0.4);
      oscs.push(o);
    }
    return (sec = 0.8) => {
      const t0 = ctx.currentTime;
      bus.gain.cancelScheduledValues(t0); bus.gain.setValueAtTime(bus.gain.value, t0);
      bus.gain.linearRampToValueAtTime(0.0001, t0 + sec);
      for (const o of oscs) { try { o.stop(t0 + sec + 0.05); } catch { /* already stopped */ } }
    };
  }

  footstep(surface, loud) {
    if (!this.ready) return;
    const v = 0.5 + this.rnd() * 0.25;
    if (surface === 'water') {
      this.burst({ dur: 0.28, freq: 700, freqEnd: 1800, q: 1.2, gain: 0.45 * loud * v });
      this.tone({ freq: 900 + this.rnd() * 500, freqEnd: 500, dur: 0.06, gain: 0.08 * loud, delay: 0.05 });
      return;
    }
    if (surface === 'wood') {
      this.tone({ freq: 150 + this.rnd() * 30, freqEnd: 90, dur: 0.12, gain: 0.35 * loud * v, type: 'triangle', filter: 600 });
      this.burst({ dur: 0.06, freq: 900, q: 3, gain: 0.18 * loud * v });
      return;
    }
    if (surface === 'cloth') {
      this.burst({ dur: 0.12, type: 'lowpass', freq: 700, q: 0.7, gain: 0.3 * loud * v });
      return;
    }
    if (surface === 'soil') {
      // packed earth: a soft thud and a scuff of dust and grit
      this.burst({ dur: 0.1, type: 'lowpass', freq: 520, q: 0.7, gain: 0.32 * loud * v });
      this.burst({ dur: 0.07 + loud * 0.04, freq: 3200 + this.rnd() * 900, q: 0.6, gain: 0.06 * loud * v, attack: 0.012 });
      return;
    }
    // stone with a little grit
    this.tone({ freq: 90, freqEnd: 55, dur: 0.07, gain: 0.25 * loud * v, filter: 300 });
    this.burst({ dur: 0.05 + loud * 0.03, freq: 2400 + this.rnd() * 800, q: 0.9, gain: 0.22 * loud * v });
    this.burst({ dur: 0.12, freq: 4200, q: 1.5, gain: 0.07 * loud * v, attack: 0.01 });
  }
  land(surface, loud) {
    if (!this.ready) return;
    this.tone({ freq: 70, freqEnd: 40, dur: 0.16, gain: 0.5 * loud, filter: 250 });
    this.footstep(surface, Math.min(1, loud * 1.4));
    this.burst({ dur: 0.18, type: 'lowpass', freq: 500, gain: 0.15 * loud });
  }
  jump() { if (this.ready) this.burst({ dur: 0.1, type: 'lowpass', freq: 600, gain: 0.12 }); }
  climb() {
    if (!this.ready) return;
    this.burst({ dur: 0.15, freq: 1800, q: 0.8, gain: 0.12 });
    this.burst({ dur: 0.35, type: 'lowpass', freq: 900, gain: 0.14, attack: 0.08 });
  }
  hiss() {
    this.burst({ dur: 0.6, type: 'highpass', freq: 3000, q: 0.5, gain: 0.18, attack: 0.01 });
    this.burst({ dur: 0.3, type: 'lowpass', freq: 400, gain: 0.15 });
  }
  ignite() { if (this.ready) this.burst({ dur: 0.5, type: 'lowpass', freq: 900, freqEnd: 300, gain: 0.3, attack: 0.05 }); }
  guardStep(pos, loud) {
    if (!this.ready) return;
    const p = { x: pos.x, y: pos.y, z: pos.z };
    this.burst({ dur: 0.07, freq: 1600 + this.rnd() * 500, q: 0.8, gain: 0.3 * loud, pos: p });
    this.tone({ freq: 85, freqEnd: 50, dur: 0.07, gain: 0.25 * loud, pos: p, filter: 300 });
  }
  spearDrop(pos) {
    if (!this.ready) return;
    const p = { x: pos.x, y: pos.y, z: pos.z };
    this.tone({ freq: 1900, freqEnd: 1700, dur: 0.4, gain: 0.08, type: 'triangle', pos: p });
    this.tone({ freq: 160, freqEnd: 90, dur: 0.12, gain: 0.3, type: 'triangle', pos: p, filter: 700 });
  }
  takedown() {
    if (!this.ready) return;
    for (let k = 0; k < 5; k++) this.burst({ dur: 0.16, type: 'lowpass', freq: 500 + this.rnd() * 300, gain: 0.18, attack: 0.02 + k * 0.0 });
    this.tone({ freq: 140, freqEnd: 90, dur: 0.25, gain: 0.08, type: 'sawtooth', filter: 400, delay: 0.3 });
    this.tone({ freq: 60, freqEnd: 35, dur: 0.3, gain: 0.5, filter: 200, delay: 1.9 });
    this.burst({ dur: 0.4, type: 'lowpass', freq: 600, gain: 0.25, attack: 0.05 });
  }
  suspicious() {
    if (!this.ready) return;
    this.tone({ freq: 330, freqEnd: 440, dur: 0.45, gain: 0.06, type: 'triangle' });
    this.tone({ freq: 494, freqEnd: 520, dur: 0.5, gain: 0.04, type: 'sine', delay: 0.12 });
  }
  alert() {
    if (!this.ready) return;
    for (const f of [220, 233, 330]) this.tone({ freq: f, freqEnd: f * 0.98, dur: 1.1, gain: 0.09, type: 'sawtooth', filter: 1400 });
    this.tone({ freq: 55, freqEnd: 40, dur: 0.5, gain: 0.5, filter: 200 });
    this.burst({ dur: 0.3, type: 'lowpass', freq: 300, gain: 0.3 });
  }
  caught() {
    if (!this.ready) return;
    for (const f of [110, 131, 165]) this.tone({ freq: f, freqEnd: f * 0.94, dur: 1.6, gain: 0.1, type: 'sawtooth', filter: 800 });
  }
  cricket(c = { x: 0, z: 0 }) {
    const a = this.rnd() * Math.PI * 2, r = 6 + this.rnd() * 10;
    const pos = { x: c.x + Math.cos(a) * r, y: 0.2, z: c.z + Math.sin(a) * r };
    const n = 2 + Math.floor(this.rnd() * 4), f = 4300 + this.rnd() * 300;
    for (let i = 0; i < n; i++) this.tone({ freq: f, dur: 0.045, gain: 0.012, delay: i * 0.09, pos });
  }
  pigeon(pos, gain = 0.05) {
    const base = 300 + this.rnd() * 60;
    const out = this.at(pos, 2);
    const notes = [[0, 0.22, 1.0, 1.15], [0.28, 0.42, 1.12, 0.92], [0.78, 0.25, 1.0, 1.05]];
    for (const [d, dur, f0, f1] of notes) {
      this.tone({ freq: base * f0, freqEnd: base * f1, dur, gain, delay: d, out, filter: 900 });
      this.tone({ freq: base * f0 * 2, freqEnd: base * f1 * 2, dur, gain: gain * 0.24, delay: d, out, filter: 1200 });
    }
  }
  /** Wings: a pigeon shuffling or taking off. */
  flap(pos, n = 8) {
    if (!this.ready) return;
    const out = this.at(pos, 1.5);
    for (let i = 0; i < n; i++) this.burst({ dur: 0.05, type: 'lowpass', freq: 1100 - i * 40, gain: 0.16 * (1 - i / (n + 2)), delay: i * (0.055 + this.rnd() * 0.02), out });
  }

  // ----------------------------------------------------------------- the caravan camp, the cart, the city at night
  /** A voiced sound: a buzzy pitch with vibrato through a low filter (camel grumbles, ox lowing). */
  growl({ pos, f = 70, fEnd = null, dur = 1.2, gain = 0.25, lp = 450, q = 2.5, vib = 22, vibDepth = 10, ref = 3, delay = 0 }) {
    const ctx = this.ctx, now = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, now);
    if (fEnd) o.frequency.linearRampToValueAtTime(fEnd, now + dur);
    const l = ctx.createOscillator(); l.frequency.value = vib;
    const lg = ctx.createGain(); lg.gain.value = vibDepth;
    l.connect(lg).connect(o.frequency);
    const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; fl.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + Math.min(0.2, dur * 0.25));
    g.gain.setValueAtTime(gain, now + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(fl).connect(g).connect(this.at(pos, ref));
    o.start(now); l.start(now); o.stop(now + dur + 0.05); l.stop(now + dur + 0.05);
  }
  /** A resting camel grumbles and gurgles. */
  camel(pos) {
    if (!this.ready) return;
    const f = 55 + this.rnd() * 25, dur = 0.8 + this.rnd() * 0.9;
    this.growl({ pos, f, fEnd: f * (0.75 + this.rnd() * 0.2), dur, gain: 0.3, lp: 380 + this.rnd() * 200, vib: 18 + this.rnd() * 14, vibDepth: 14 });
    this.burst({ dur: dur * 0.9, type: 'lowpass', freq: 320, gain: 0.12, attack: 0.15, out: this.at(pos, 3) });
    if (this.rnd() < 0.5) this.growl({ pos, f: f * 1.3, dur: 0.5, gain: 0.18, lp: 600, vib: 30, vibDepth: 20, delay: dur + 0.15 });
  }
  /** The ox's brass bell: a few inharmonic partials ringing down. */
  bell(pos, gain = 0.06, f = null) {
    if (!this.ready) return;
    const f0 = f ?? 980 + this.rnd() * 60, out = this.at(pos, 2);
    for (const [r, g, d] of [[1, 1, 0.9], [2.42, 0.45, 0.55], [3.86, 0.3, 0.35], [5.4, 0.16, 0.22]]) this.tone({ freq: f0 * r, dur: d, gain: gain * g, out });
    this.burst({ dur: 0.02, freq: 5000, q: 1, gain: gain * 0.6, out });          // the clapper's tick
  }
  hoof(pos, loud = 1) {
    if (!this.ready) return;
    const out = this.at(pos, 2);
    this.tone({ freq: 110 + this.rnd() * 30, freqEnd: 60, dur: 0.07, gain: 0.22 * loud, filter: 380, out });
    this.burst({ dur: 0.05, type: 'lowpass', freq: 900, gain: 0.1 * loud, out });
  }
  snort(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 2.5);
    this.burst({ dur: 0.4, freq: 520, freqEnd: 240, q: 0.8, gain: 0.3, attack: 0.03, out });
    this.burst({ dur: 0.25, freq: 380, freqEnd: 200, q: 0.8, gain: 0.18, attack: 0.03, delay: 0.5, out });
  }
  /** A wooden axle or a gate hinge: a buzzing squeal through a narrow filter. */
  creak(pos, { f = 200 + this.rnd() * 120, dur = 0.35 + this.rnd() * 0.3, gain = 0.07, bp = 1300, fEnd = null, ref = 2 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f, now); o.frequency.linearRampToValueAtTime(fEnd ?? f * (0.8 + this.rnd() * 0.3), now + dur);
    const l = ctx.createOscillator(); l.frequency.value = 35 + this.rnd() * 30;
    const lg = ctx.createGain(); lg.gain.value = f * 0.12;
    l.connect(lg).connect(o.frequency);
    const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = bp; fl.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(fl).connect(g).connect(this.at(pos, ref));
    o.start(now); l.start(now); o.stop(now + dur + 0.05); l.stop(now + dur + 0.05);
  }
  /** A heavy gate leaf swinging shut on old hinges, then the boom as it meets the other. */
  gateCreak(pos, dur = 2.4) { this.creak(pos, { f: 95, fEnd: 70, dur, gain: 0.1, bp: 650, ref: 4 }); }
  gateThud(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 5);
    this.tone({ freq: 58, freqEnd: 34, dur: 0.8, gain: 0.7, filter: 220, out });
    this.tone({ freq: 140, freqEnd: 80, dur: 0.25, gain: 0.25, type: 'triangle', filter: 500, out });
    this.burst({ dur: 0.3, type: 'lowpass', freq: 500, gain: 0.3, out });
    this.burst({ dur: 0.15, freq: 2600, q: 2, gain: 0.08, delay: 0.05, out }); // the iron bar rattles
  }
  /** A village dog, far off across the fields. */
  dog(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 30, 600, 1);
    const n = 2 + Math.floor(this.rnd() * 3), f = 380 + this.rnd() * 160;
    for (let i = 0; i < n; i++) {
      const d = i * (0.22 + this.rnd() * 0.12);
      this.tone({ freq: f, freqEnd: f * 0.62, dur: 0.14, gain: 0.07, type: 'sawtooth', filter: 1200, delay: d, out });
      this.burst({ dur: 0.1, freq: 900, q: 1.5, gain: 0.05, delay: d, out });
    }
  }
  owl(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 25, 400, 1), f = 360 + this.rnd() * 40;
    this.tone({ freq: f, freqEnd: f * 0.95, dur: 0.3, gain: 0.05, delay: 0, out });
    this.tone({ freq: f * 1.02, freqEnd: f * 0.9, dur: 0.75, gain: 0.05, delay: 0.55, out });
  }
  /**
   * One voice through two formant filters, gliding between vowels, with vibrato and an echo off the
   * walls: the night watchman's call far away inside the city ("Jaagte raho!", stay awake).
   */
  call(pos, { f0 = 150, parts = [[0, 0.45, [730, 1090], [400, 2000]], [0.6, 1.7, [730, 1090], [570, 840]]], gain = 0.1 } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const out = this.at(pos, 40, 700, 1);
    const echo = ctx.createDelay(1); echo.delayTime.value = 0.32;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700;
    lp.connect(out); lp.connect(echo); echo.connect(fb).connect(echo); echo.connect(out);
    for (const [d, dur, v0, v1] of parts) {
      const t0 = now + d;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.linearRampToValueAtTime(f0 * 1.12, t0 + dur * 0.3);
      o.frequency.linearRampToValueAtTime(f0 * 0.92, t0 + dur);
      const l = ctx.createOscillator(); l.frequency.value = 5.5;
      const lg = ctx.createGain(); lg.gain.value = f0 * 0.025;
      l.connect(lg).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.08);
      g.gain.setValueAtTime(gain, t0 + dur * 0.7);
      g.gain.linearRampToValueAtTime(0, t0 + dur);
      for (const k of [0, 1]) {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 7;
        bp.frequency.setValueAtTime(v0[k], t0); bp.frequency.linearRampToValueAtTime(v1[k], t0 + dur);
        const kg = ctx.createGain(); kg.gain.value = k ? 0.6 : 1;
        o.connect(bp).connect(kg).connect(g);
      }
      g.connect(lp);
      o.start(t0); l.start(t0); o.stop(t0 + dur + 0.05); l.stop(t0 + dur + 0.05);
    }
    setTimeout(() => { try { lp.disconnect(); echo.disconnect(); fb.disconnect(); } catch { /* gone */ } }, (parts.at(-1)[0] + parts.at(-1)[1] + 4) * 1000);
  }
  // daytime birds
  sparrows(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 3), n = 2 + Math.floor(this.rnd() * 5);
    for (let i = 0; i < n; i++) { const f = 3600 + this.rnd() * 1400; this.tone({ freq: f, freqEnd: f * 0.78, dur: 0.05, gain: 0.02, delay: i * (0.07 + this.rnd() * 0.06), out }); }
  }
  crow(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 8, 300, 1), n = 2 + Math.floor(this.rnd() * 2);
    for (let i = 0; i < n; i++) this.tone({ freq: 720, freqEnd: 540, dur: 0.22, gain: 0.05, type: 'sawtooth', filter: 1900, delay: i * 0.36, out });
  }
  kite(pos) {
    if (!this.ready) return;
    const out = this.at(pos, 20, 500, 1);
    this.tone({ freq: 2300, freqEnd: 1700, dur: 0.6, gain: 0.025, out });
    this.tone({ freq: 2100, freqEnd: 1500, dur: 0.9, gain: 0.02, delay: 0.7, out });
  }

  /**
   * People talking quietly, too far or too muffled to make out: a few voices taking turns, each a
   * buzz through two formant filters that jump between vowels syllable by syllable. Call tick(dt)
   * every frame while it should be heard.
   */
  murmur(pos, { voices = 3, gain = 0.05, lp = 800, ref = 3 } = {}) {
    const ctx = this.ctx;
    const out = this.panner(pos.x, pos.y, pos.z, ref, 80, 1.3);
    const lpf = ctx.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = lp;
    const master = ctx.createGain(); master.gain.value = gain;
    master.connect(lpf).connect(out).connect(this.bus);
    const VOWELS = [[730, 1090], [270, 2290], [300, 870], [530, 1840], [570, 840], [440, 1020]];
    const vs = [];
    for (let i = 0; i < voices; i++) {
      const base = i % 3 === 2 ? 210 + this.rnd() * 30 : 105 + this.rnd() * 40;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = base;
      const g = ctx.createGain(); g.gain.value = 0;
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8;
      const g2 = ctx.createGain(); g2.gain.value = 0.5;
      o.connect(f1).connect(g); o.connect(f2).connect(g2).connect(g);
      g.connect(master);
      o.start(); this.sources.push(o);
      vs.push({ o, g, f1, f2, base, t: this.rnd() * 3, turn: 0 });
    }
    let speaker = 0, turnT = 2 + this.rnd() * 4;
    const rnd = this.rnd;
    return {
      tick: (dt) => {
        const now = ctx.currentTime;
        turnT -= dt;
        if (turnT <= 0) { speaker = Math.floor(rnd() * vs.length); turnT = 2 + rnd() * 6; }
        vs.forEach((v, i) => {
          v.t -= dt;
          if (v.t > 0) return;
          const talking = i === speaker || rnd() < 0.08; // now and then someone cuts in
          if (!talking) { v.g.gain.setTargetAtTime(0, now, 0.05); v.t = 0.3 + rnd() * 0.8; return; }
          const len = 0.09 + rnd() * 0.16;
          const [a, b] = VOWELS[Math.floor(rnd() * VOWELS.length)];
          v.o.frequency.setTargetAtTime(v.base * (0.85 + rnd() * 0.35), now, 0.05);
          v.f1.frequency.setTargetAtTime(a, now, 0.03); v.f2.frequency.setTargetAtTime(b, now, 0.03);
          v.g.gain.setTargetAtTime(0.5 + rnd() * 0.5, now, 0.025);
          v.g.gain.setTargetAtTime(0, now + len, 0.035);
          v.t = len + (rnd() < 0.15 ? 0.35 + rnd() * 0.6 : 0.03 + rnd() * 0.1); // a pause between words now and then
        });
      },
      move: (p) => AudioEngine.move(out, p, ctx),
    };
  }

  /** Wheels on a dirt road: a low rumble and grit, as loud as the speed. set(speed 0..1, pos). */
  rolling() {
    const ctx = this.ctx;
    const out = this.panner(0, 0, 0, 2.5);
    const g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 130;
    const lg = ctx.createGain(); lg.gain.value = 0.9;
    this.sceneLoop(this.brown, 0).connect(lp).connect(lg).connect(g);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.7;
    const bg = ctx.createGain(); bg.gain.value = 0.12;
    this.sceneLoop(this.crackle, 1).connect(bp).connect(bg).connect(g);
    g.connect(out).connect(this.bus);
    return {
      set: (speed, pos) => {
        g.gain.setTargetAtTime(speed * 0.5, ctx.currentTime, 0.25);
        if (pos) AudioEngine.move(out, pos, ctx);
      },
    };
  }
}
