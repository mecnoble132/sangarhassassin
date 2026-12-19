// Dynamic resolution (AAA-ROADMAP.md 5.2 step 3): the render scale follows what the GPU can draw in the tier's
// budget, so a heavy view (the bazaar crowd) costs a little sharpness instead of frames.
//
// It watches the GPU time of each frame (EXT_disjoint_timer_query_webgl2; the time between frames where the
// browser doesn't offer it). The GPU time is the right signal for resolution: it is what resolution changes,
// and it isn't rounded to the screen's refresh the way frame intervals are. Every half second it takes the 75th
// percentile of the last 3 s:
//   - over budget × 1.15 for 3 s running: the render scale steps down 0.05, to the tier's minRenderScale;
//   - under budget × 0.7 for 10 s running: it steps back up 0.05, to the tier's renderScale;
//   - nothing within 10 s of a change, in the first 2 s after an area loads, while a scripted camera runs (the
//     cart ride), while paused or fading.
// The roadmap's other knobs (people's full-rate distance, detail chunk distance, particles) are not runtime
// settings yet, so the render scale is the only one; it is also the one the HD 4600 is limited by (fill).
//
// On by default at Low (quality.js dynamicResolution); ?dynres=off turns it off, ?dynres=on turns it on above Low.
import { RENDER, renderScaleFor, pixelRatioFor } from './quality.js';

const FLAG = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('dynres') : null;

const STEP = 0.05;
const DOWN_OVER = 1.15, UP_UNDER = 0.7; // × the tier's budget
const WINDOW_S = 3, DOWN_S = 3, UP_S = 10, COOLDOWN_S = 10, SETTLE_S = 2, CHECK_S = 0.5;
const MAX_PENDING = 6; // timer queries in flight (results arrive a few frames late)

function p75(list, from) {
  const v = [];
  for (const [t, ms] of list) if (t >= from) v.push(ms);
  if (v.length < 8) return null;
  v.sort((a, b) => a - b);
  return v[Math.floor((v.length - 1) * 0.75)];
}

export class Governor {
  constructor(renderer) {
    this.renderer = renderer;
    const gl = this.gl = renderer.getContext();
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.pending = [];       // { q, t } queries ended, results not read yet
    this.query = null;       // the query of the frame being drawn
    this.samples = [];       // [time s, frame GPU ms] for the last WINDOW_S seconds
    this.overSince = null;   // since when the window has been over / under its threshold (s)
    this.underSince = null;
    this.from = 0;           // samples count from this time (s): after a change, a reset or a pause
    this.lastChange = -Infinity;
    this.nextCheck = 0;
    this.paused = false;     // the bench holds it still (dev/bench.js)
    this.changes = 0;
    this.last = null;        // { p75, scale } at the last check (FPS panel)
  }

  enabled(q) { return !this.paused && (FLAG === 'on' || (FLAG !== 'off' && !!q.dynamicResolution)); }
  get source() { return this.ext ? 'gpu' : 'frame'; }

  /** An area was just shown, or the quality changed: forget what was measured, judge again after SETTLE_S. */
  reset(now) {
    this.samples.length = 0;
    this.overSince = this.underSince = null;
    this.from = now / 1000 + SETTLE_S;
  }

  /** Around the frame's drawing (game.js frame). */
  begin(q) {
    if (!this.ext || this.query || this.pending.length >= MAX_PENDING || !this.enabled(q)) return;
    const gl = this.gl;
    this.query = gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.query);
  }
  end(now) {
    if (!this.query) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push({ q: this.query, t: now / 1000 });
    this.query = null;
  }

  poll() {
    if (!this.pending.length) return;
    const gl = this.gl, disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const p = this.pending[0];
      if (!disjoint && !gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint && p.t >= this.from) this.samples.push([p.t, gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6]);
      gl.deleteQuery(p.q);
      this.pending.shift();
    }
  }

  /**
   * Once a drawn frame. frameMs: the time since the last frame (used when there are no timer queries).
   * allowed: the game is being played (not paused, no scripted camera, no fade).
   */
  update(now, q, frameMs, allowed) {
    if (!this.enabled(q)) {
      if (RENDER.scale != null && !this.paused) this.set(null, q, now);
      return;
    }
    const t = now / 1000;
    if (this.ext) this.poll();
    else if (allowed && t >= this.from && frameMs > 0) this.samples.push([t, frameMs]);
    while (this.samples.length && this.samples[0][0] < t - WINDOW_S) this.samples.shift();
    if (!allowed) { this.reset(now); this.from = t + 0.5; return; } // paused, fading, a scripted camera: start again after
    if (t < this.nextCheck) return;
    this.nextCheck = t + CHECK_S;
    const cur = renderScaleFor(q), budget = q.budgetMs ?? 25;
    const p = t - this.from >= 1 ? p75(this.samples, t - WINDOW_S) : null; // at least a second measured
    this.last = { p75: p, scale: cur };
    const over = p != null && p > budget * DOWN_OVER, under = p != null && p < budget * UP_UNDER;
    this.overSince = over ? this.overSince ?? t : null;
    this.underSince = under ? this.underSince ?? t : null;
    if (t - this.lastChange < COOLDOWN_S) return;
    if (over && t - this.overSince >= DOWN_S && cur > q.minRenderScale + 1e-6) this.set(Math.max(q.minRenderScale, cur - STEP), q, now);
    else if (under && t - this.underSince >= UP_S && cur < q.renderScale - 1e-6) this.set(Math.min(q.renderScale, cur + STEP), q, now);
  }

  set(scale, q, now) {
    RENDER.scale = scale == null || scale >= q.renderScale - 1e-6 ? null : Math.round(scale * 100) / 100;
    this.renderer.setPixelRatio(pixelRatioFor(q));
    this.lastChange = now / 1000;
    this.changes++;
    this.reset(now);
    this.from = now / 1000 + 0.25; // the frames still drawn at the old size don't count
  }

  /** The quality tier changed: back to its own render scale. */
  setQuality(q, now) {
    RENDER.scale = null;
    this.renderer.setPixelRatio(pixelRatioFor(q));
    this.reset(now);
  }
}
