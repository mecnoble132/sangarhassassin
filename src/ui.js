// HUD, menus, FPS counter and quality buttons.
import { QUALITY } from './quality.js';
import { CREDITS } from './data/credits.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.fpsOn = false;
    this.frames = 0; this.acc = 0; this.worst = 0;
    this.fpsText = '';
    this.msgTimer = 0;
  }

  bindQualityButtons(current, onPick) {
    document.querySelectorAll('button[data-q]').forEach((b) => {
      b.classList.toggle('sel', b.dataset.q === current);
      b.onclick = () => {
        document.querySelectorAll('button[data-q]').forEach((x) => x.classList.toggle('sel', x.dataset.q === b.dataset.q));
        onPick(b.dataset.q);
      };
    });
  }

  progress(p, label) {
    $('bar').style.display = 'block';
    $('bar').firstElementChild.style.width = `${Math.round(p * 100)}%`;
    $('loadNote').textContent = p < 1 ? `Generating ${label}…` : 'Ready.';
  }

  showStart(show) { $('start').classList.toggle('hidden', !show); }
  showPause(show) { $('pause').classList.toggle('hidden', !show); }

  /** The Credits screen, filled from src/data/credits.js the first time it opens. */
  showCredits(show) {
    const list = $('creditsList');
    if (show && !list.childElementCount) {
      for (const c of CREDITS) {
        const li = document.createElement('li');
        const add = (tag, cls, text) => { const e = document.createElement(tag); e.className = cls; e.textContent = text; li.append(e); return e; };
        add('span', 'what', c.what);
        if (c.line) add('span', 'line', c.line);
        const meta = add('span', 'meta', `${c.author} · `);
        const link = (href, text) => {
          const a = document.createElement('a');
          a.href = href; a.textContent = text; a.target = '_blank'; a.rel = 'noopener noreferrer';
          return a;
        };
        meta.append(c.licenceUrl ? link(c.licenceUrl, c.licence) : c.licence, ' · ', link(c.source, 'source'));
        if (c.changes) add('span', 'meta', c.changes);
        list.append(li);
      }
    }
    $('credits').classList.toggle('hidden', !show);
  }

  setFps(on) {
    this.fpsOn = on;
    $('fps').style.display = on ? 'block' : 'none';
    $('fpsToggle').textContent = on ? 'On' : 'Off';
  }
  setCone(on) { $('coneToggle').textContent = on ? 'On' : 'Off'; }

  texNote(loadedName, currentName, aaLoaded) {
    const cur = QUALITY[currentName];
    const was = loadedName && QUALITY[loadedName];
    const tex = was && loadedName !== currentName && (was.textureSize !== cur.textureSize || was.handCell !== cur.handCell);
    const aa = aaLoaded !== undefined && !!cur.antialias !== aaLoaded;
    $('texNote').textContent = tex && aa ? `Texture and hand detail, and edge smoothing, change when you reload the page.`
      : tex ? `Texture and hand detail stay at ${was.name} until you reload the page.`
      : aa ? `Edge smoothing (anti-aliasing) changes when you reload the page.` : '';
  }

  /**
   * The layers over the picture (index.html): the red flash when hurt (red 0–1) and the fade to black
   * (fade 0–1). Written only when they change; a layer at zero is hidden so the browser skips it.
   */
  screenFx(red, fade) {
    const r = Math.round(red * 100) / 100, f = Math.round(fade * 100) / 100;
    if (r !== this._red) { this._red = r; const e = $('hurtFx'); e.style.opacity = r; e.style.visibility = r > 0 ? 'visible' : 'hidden'; }
    if (f !== this._fade) { this._fade = f; const e = $('fadeFx'); e.style.opacity = f; e.style.visibility = f > 0 ? 'visible' : 'hidden'; }
  }

  // The HUD below is refreshed every frame: each element is only written when what it shows changes.
  prompt(text) {
    if (text === this._prompt) return;
    this._prompt = text;
    const p = $('prompt');
    if (text) { p.innerHTML = text; p.style.opacity = 1; } else p.style.opacity = 0;
  }

  message(text, secs = 2.5) {
    const m = $('msg');
    m.innerHTML = text; m.style.opacity = 1;
    this.msgTimer = secs;
  }

  /** The breath bar above the visibility gem: shown while it's less than full (choking: it flashes). */
  breath(v, choking = false) {
    const el = $('breath');
    if (!el) return;
    const show = v < 0.999;
    if (show !== this._breathShown) { el.style.opacity = show ? 1 : 0; this._breathShown = show; }
    if (!show) return;
    const w = Math.round(v * 100);
    const bg = v < 0.25 ? (choking && (performance.now() % 400 < 200) ? '#f0f0f0' : '#d24a3a') : '#8fc8d8';
    if (w === this._breathW && bg === this._breathBg) return;
    this._breathW = w; this._breathBg = bg;
    el.firstElementChild.style.width = `${w}%`;
    el.firstElementChild.style.background = bg;
  }

  gem(level) {
    const l = Math.round(Math.max(0, Math.min(1, level)) * 100) / 100; // 1% steps: finer can't be seen
    if (l === this._gem) return;
    this._gem = l;
    const r = Math.round(40 + 215 * l), g = Math.round(28 + 170 * l), b = Math.round(18 + 80 * l);
    const g1 = $('gem');
    g1.style.background = `radial-gradient(ellipse at 50% 40%, rgb(${r},${g},${b}), rgb(${r >> 2},${g >> 2},${b >> 2}))`;
    g1.style.boxShadow = `0 0 ${4 + l * 18}px rgba(${r},${g},${b},${0.2 + l * 0.6})`;
  }

  guard(state, awareness) {
    const pct = state === 'calm' || state === 'suspicious' ? Math.round(awareness * 100) : -1;
    const key = `${state}|${pct}`;
    if (key === this._guardKey) return;
    this._guardKey = key;
    const col = state === 'alert' ? '#e8352a' : state === 'suspicious' ? '#f2c230' : state === 'calm' ? '#7fc76a' : '#888';
    const name = { calm: 'Calm', suspicious: 'Suspicious', alert: 'Alert', takedown: 'Subdued', down: 'Subdued' }[state];
    this._status = null;
    $('guardStat').innerHTML = `<i style="background:${col}"></i>Guard: ${name}${pct >= 0 ? ` · ${pct}%` : ''}`;
  }

  /** Top-right status line when there is no guard to show (area name, time of day). */
  status(text) {
    if (text === this._status) return;
    this._status = text; this._guardKey = null;
    $('guardStat').textContent = text;
  }

  update(dt, renderer, extra) {
    if (this.msgTimer > 0) { this.msgTimer -= dt; if (this.msgTimer <= 0) $('msg').style.opacity = 0; }
    this.frames++; this.acc += dt; this.worst = Math.max(this.worst, dt);
    if (this.acc >= 0.5) {
      if (this.fpsOn) {
        const fps = this.frames / this.acc;
        const i = renderer.info.render;
        $('fps').textContent = `${fps.toFixed(0)} FPS   ${(1000 * this.acc / this.frames).toFixed(1)} ms avg  ${(this.worst * 1000).toFixed(1)} ms worst\n` +
          `draw calls ${i.calls}   triangles ${(i.triangles / 1000).toFixed(0)}k\n` +
          `quality ${extra.quality}   ${extra.res}` + (extra.scene ? `\nscene ${extra.scene}` : '');
      }
      this.frames = 0; this.acc = 0; this.worst = 0;
    }
  }
}
