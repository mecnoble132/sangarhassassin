// The benchmark route (AAA-ROADMAP.md, Phase 0): index.html?bench
//
// Visits fixed views, lets each settle, then times real frames: median, 90th percentile and worst frame,
// with draw calls and triangles (shadow pass included). The results show in a panel with a "Download
// JSON" button and are left in window.__bench. Run it after every phase and compare with the last file.
//   ?bench          the game runs (guards walk, people move) while each view is timed
//   ?bench=frozen   the world stands still: drawing only
//   ?bench=shots    also save a screenshot per view (needs the dev server: .claude/devserver.py), as
//                   .claude/shots/bench-<tag>-<n>-<scene>.png with &tag=… (e.g. the phase), so sets can be compared
// It plays a throwaway story (main.js starts it at the bazaar), so the real save is never touched, and
// no guard can take Azar while it runs. Keep the window visible: hidden tabs don't draw.

// time: a lighting recipe (data/lighting.js): the mood each place has in the story. (Phase 0 used the old
// day / dusk / night presets; the names in the results stay the same so runs can be compared.)
export const VIEWS = [
  { name: 'bazaar gateway, day', scene: 'city', spawn: 'bazaar', time: 'bazaarMorning' },
  { name: 'chowk, dusk', scene: 'city', spawn: 'palaceRoad', time: 'evening' },
  { name: 'caravan camp, night', scene: 'city', spawn: 'camp', time: 'moonrise' },
  { name: 'loft door on the roofs, dusk', scene: 'city', spawn: 'fromLoft', time: 'evening' },
  { name: 'step-well prison cell', scene: 'prison', spawn: 'cell' },
  { name: 'palace service court', scene: 'palace', spawn: 'default', time: 'palaceAfternoon' },
];

const SETTLE_S = 2.0;   // s to wait after arriving (chunks swap in, shaders compile)
const MEASURE_S = 5.0;  // s of frames timed per view

const frames = () => new Promise((r) => requestAnimationFrame(r));
const wait = async (s) => { const end = performance.now() + s * 1000; while (performance.now() < end) await frames(); };
const median = (a) => pct(a, 0.5);
function pct(a, p) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))];
}

function gpuName(renderer) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
}

export async function runBench(game, { mode = '', shot = null, tag = '' } = {}) {
  const frozen = mode === 'frozen', shots = mode === 'shots';
  const capture = game.capture;
  game.capture = () => false;          // nobody takes Azar during the run
  // the tier's own render scale for the whole run: the governor would change what is measured (governor.js)
  const gov = game.governor;
  if (gov) { gov.paused = true; gov.setQuality(game.quality, performance.now()); }
  const rows = [];
  const panel = showPanel('Benchmark running… keep this window visible.');
  try {
    for (const [i, v] of VIEWS.entries()) {
      panel.status(`${i + 1}/${VIEWS.length}: ${v.name}`);
      const s = await game.loadScene(v.scene);
      game.activate(s, v.spawn);
      game.fade = { v: 0, phase: 'none', t: 0, fn: null };
      if (v.time) { if (s.applyTime) s.applyTime(v.time); else s.lighting.setTime(v.time); }
      game.frozen = frozen;
      await wait(SETTLE_S);
      const samples = [];
      game.onFrame = (ms, info) => samples.push([ms, info.calls, info.triangles]);
      await wait(MEASURE_S);
      game.onFrame = null;
      const ms = samples.map((x) => x[0]);
      const row = {
        view: v.name, scene: v.scene, time: s.lighting?.recipe ?? '',
        frames: samples.length,
        // frames snap to the screen's refresh (16.7, 33.3 ms…), so the median moves in big steps: the mean
        // and the frames per second over the whole run are the finer measure
        meanMs: +(ms.reduce((a, b) => a + b, 0) / Math.max(1, ms.length)).toFixed(1),
        medianMs: +median(ms).toFixed(1), p90Ms: +pct(ms, 0.9).toFixed(1), worstMs: +Math.max(0, ...ms).toFixed(1),
        fps: +(ms.length / (ms.reduce((a, b) => a + b, 0) / 1000 || 1)).toFixed(1),
        drawCalls: median(samples.map((x) => x[1])),
        triangles: median(samples.map((x) => x[2])),
      };
      rows.push(row);
      if (shots && shot) await shot(`bench-${tag ? tag + '-' : ''}${i + 1}-${v.scene}`);
    }
  } finally {
    game.capture = capture;
    if (gov) gov.paused = false;
    game.frozen = false;
    game.onFrame = null;
  }
  const r = game.renderer, c = r.domElement;
  const result = {
    date: new Date().toISOString(),
    gpu: gpuName(r),
    quality: game.quality.name,
    canvas: `${c.width}×${c.height}`, pixelRatio: r.getPixelRatio(),
    mode: frozen ? 'frozen (drawing only)' : 'running',
    settleS: SETTLE_S, measureS: MEASURE_S,
    views: rows,
  };
  window.__bench = result;
  console.table(rows);
  panel.done(result);
  return result;
}

// ------------------------------------------------------------------ results panel
function showPanel(text) {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:12px;top:12px;z-index:90;max-width:min(860px,94vw);background:rgba(10,7,5,.9);'
    + 'color:#f1e6d2;font:13px/1.4 ui-monospace,Consolas,monospace;padding:12px 14px;border:1px solid rgba(224,162,74,.4);';
  const msg = document.createElement('div');
  msg.textContent = text;
  el.append(msg);
  document.body.append(el);
  return {
    status(t) { msg.textContent = `Benchmark running… keep this window visible. ${t}`; },
    done(result) {
      msg.textContent = `Benchmark: ${result.gpu} · ${result.quality} · ${result.canvas} · ${result.mode}`;
      const table = document.createElement('table');
      table.style.cssText = 'border-collapse:collapse;margin:8px 0';
      const cols = ['view', 'meanMs', 'medianMs', 'p90Ms', 'worstMs', 'fps', 'drawCalls', 'triangles'];
      const tr = (cells, head) => {
        const row = document.createElement('tr');
        for (const v of cells) {
          const td = document.createElement(head ? 'th' : 'td');
          td.textContent = typeof v === 'number' && v > 9999 ? `${Math.round(v / 1000)}k` : String(v);
          td.style.cssText = 'padding:2px 10px 2px 0;text-align:left;border-bottom:1px solid rgba(255,255,255,.1)';
          row.append(td);
        }
        table.append(row);
      };
      tr(['view', 'mean ms', 'median ms', 'p90 ms', 'worst ms', 'fps', 'draw calls', 'triangles'], true);
      for (const r of result.views) tr(cols.map((k) => r[k]));
      const dl = document.createElement('button');
      dl.textContent = 'Download JSON';
      dl.onclick = () => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }));
        a.download = `bench-${result.date.slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
      const close = document.createElement('button');
      close.textContent = 'Close';
      close.style.marginLeft = '8px';
      close.onclick = () => el.remove();
      el.append(table, dl, close);
    },
  };
}
