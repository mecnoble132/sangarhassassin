// Dialogue for Rooftop Shade: plays conversations from src/data/dialogue.js as subtitles with
// speaker names. No voices yet (PLAN.md Q2: subtitles first); the 'line' event is where voices
// can plug in later.
//
// The player is driven by the game loop: call update(dt) every frame, so dialogue pauses when the
// game pauses. Lines can depend on story flags (`if`). Eavesdrop conversations can be missed: pass
// canHear() and the result tells you which lines Azar heard, and whether he heard the key ones.

import { CONVERSATIONS, SPEAKERS } from './data/dialogue.js';

const GAP = 0.2; // seconds of empty screen between lines
const HEARD_SHARE = 0.5; // a line counts as heard if Azar could hear it for at least half of it

/** Seconds a line stays on screen: about 3.3 words a second, between 2 and 7.5 seconds. */
export function readingTime(line, speed = 1) {
  if (line.hold) return line.hold / speed;
  const words = line.t.trim().split(/\s+/).length;
  return Math.min(7.5, Math.max(2, 1.2 + words * 0.3)) / speed;
}

/** Does this line's `if` condition hold? 'flag', '!flag' or an array that must all hold. */
export function conditionHolds(cond, getFlag) {
  if (cond == null) return true;
  if (Array.isArray(cond)) return cond.every((c) => conditionHolds(c, getFlag));
  return cond.startsWith('!') ? !getFlag(cond.slice(1)) : !!getFlag(cond);
}

export class DialoguePlayer {
  /**
   * @param {object} o
   * @param {Subtitles} [o.subtitles] where lines are shown (omit for silent tests)
   * @param {(flag:string)=>boolean} [o.getFlag] story flags, e.g. (f) => campaign.flag(f)
   * @param {number} [o.speed] reading speed multiplier (2 = lines go twice as fast)
   */
  constructor({ subtitles = null, getFlag = () => false, speed = 1, conversations = CONVERSATIONS, speakers = SPEAKERS } = {}) {
    this.subtitles = subtitles;
    this.getFlag = getFlag;
    this.speed = speed;
    this.conversations = conversations;
    this.speakers = speakers;
    this._run = null;
    this._queue = [];
    this._listeners = new Map();
  }

  on(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type).delete(fn);
  }
  _emit(type, detail) { for (const fn of this._listeners.get(type) ?? []) fn(detail); }

  get isPlaying() { return !!this._run; }
  /** { id, index, line } of the line on screen, or null. */
  get current() {
    const r = this._run;
    return r && r.index < r.lines.length ? { id: r.id, index: r.index, line: r.lines[r.index] } : null;
  }

  /** The lines a conversation would play right now, after flag conditions and variant choice. */
  linesFor(id, { variant } = {}) {
    const conv = this.conversations[id];
    if (!conv) throw new Error(`Unknown conversation "${id}"`);
    if (conv.kind === 'pick') {
      const i = variant ?? Math.floor(Math.random() * conv.lines.length);
      const line = conv.lines[((i % conv.lines.length) + conv.lines.length) % conv.lines.length];
      return [line];
    }
    return conv.lines.filter((l) => conditionHolds(l.if, this.getFlag));
  }

  /**
   * Play a conversation. Resolves when it ends with
   * { id, heard: [line indexes], missed: [...], heardKey, stopped }.
   * options.variant: which line of a 'pick' conversation (e.g. campaign's wakeLine).
   * options.canHear: () => boolean, for eavesdropping (default: always).
   * options.queue: wait for the current conversation instead of cutting it off.
   */
  play(id, options = {}) {
    const lines = this.linesFor(id, options);
    return new Promise((resolve) => {
      const run = {
        id, lines, resolve,
        kind: this.conversations[id].kind,
        canHear: options.canHear ?? (() => true),
        index: -1, t: 0, dur: 0, gap: 0,
        audible: [], heard: [], missed: [],
      };
      if (this._run && options.queue) { this._queue.push(run); return; }
      if (this._run) this._finish(true);
      this._start(run);
    });
  }

  /** Skip to the next line (the player pressed the skip key). */
  next() {
    if (!this._run) return;
    this._endLine();
    this._nextLine();
  }

  /** Stop everything (scene change, capture). Running conversations resolve with stopped: true. */
  stop() {
    const queued = this._queue.splice(0);
    if (this._run) this._finish(true);
    for (const r of queued) r.resolve(this._result(r, true));
  }

  update(dt) {
    const r = this._run;
    if (!r) return;
    if (r.gap > 0) {
      r.gap -= dt;
      if (r.gap <= 0) this._nextLine();
      return;
    }
    const hear = r.canHear();
    if (hear) r.audible[r.index] += dt;
    this._show(r, hear);
    r.t += dt;
    if (r.t >= r.dur) {
      this._endLine();
      r.gap = GAP;
      this.subtitles?.hide();
    }
  }

  // ---------- internals ----------
  _start(run) {
    this._run = run;
    this._emit('start', { id: run.id });
    this._nextLine();
  }

  _nextLine() {
    const r = this._run;
    r.gap = 0;
    r.index += 1;
    if (r.index >= r.lines.length) { this._finish(false); return; }
    const line = r.lines[r.index];
    r.t = 0;
    r.dur = readingTime(line, this.speed);
    r.audible[r.index] = 0;
    r.lineDone = false;
    this._show(r, r.canHear());
    this._emit('line', { id: r.id, index: r.index, line, speaker: this.speakers[line.s] });
  }

  _endLine() {
    const r = this._run;
    if (!r || r.index < 0 || r.index >= r.lines.length || r.lineDone) return;
    r.lineDone = true;
    // A line skipped before it was shown long enough counts by what was possible at that moment.
    const shown = Math.max(r.t, 1e-6);
    const share = r.t > 0 ? r.audible[r.index] / shown : (r.canHear() ? 1 : 0);
    (share >= HEARD_SHARE ? r.heard : r.missed).push(r.index);
  }

  _show(r, hear) {
    if (!this.subtitles) return;
    const line = r.lines[r.index];
    this.subtitles.show(line, this.speakers[line.s], { muffled: r.kind === 'eavesdrop' && !hear });
  }

  _result(r, stopped) {
    const keys = r.lines.map((l, i) => (l.key ? i : -1)).filter((i) => i >= 0);
    return { id: r.id, heard: r.heard, missed: r.missed, heardKey: keys.every((i) => r.heard.includes(i)), stopped };
  }

  _finish(stopped) {
    const r = this._run;
    if (stopped) this._endLine();
    this._run = null;
    this.subtitles?.hide();
    const result = this._result(r, stopped);
    this._emit('end', result);
    r.resolve(result);
    if (!stopped && this._queue.length) this._start(this._queue.shift());
  }
}

// ---------------- Subtitles (DOM overlay) ----------------

const CSS = `
.rs-subs { position: fixed; left: 50%; bottom: 11%; transform: translateX(-50%); width: min(820px, 86vw);
  text-align: center; pointer-events: none; z-index: 50; opacity: 0; transition: opacity .18s ease;
  font: 500 clamp(16px, 1.55vw, 22px)/1.4 Georgia, 'Times New Roman', serif; color: #f1e9dd;
  text-shadow: 0 1px 2px #000, 0 0 8px rgba(0,0,0,.85); }
.rs-subs.on { opacity: 1; }
.rs-subs .rs-box { display: inline-block; padding: 6px 14px 8px; border-radius: 6px; background: rgba(12,9,7,.55); }
.rs-subs .rs-name { font: 600 .78em/1 system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase;
  display: block; margin-bottom: 4px; }
.rs-subs .rs-how { font-style: italic; opacity: .7; }
.rs-subs .rs-cue { font-style: italic; color: #b9ab9b; }
.rs-subs .rs-note { font-style: italic; color: #e9d9b8; }
.rs-subs .rs-note::before, .rs-subs .rs-note::after { content: '\\201C'; }
.rs-subs .rs-note::after { content: '\\201D'; }
.rs-subs.memory .rs-text { font-style: italic; opacity: .85; }
.rs-subs.muffled .rs-text { opacity: .45; letter-spacing: .3em; }
`;

export class Subtitles {
  constructor(parent = document.body) {
    if (!document.getElementById('rs-subs-css')) {
      const style = document.createElement('style');
      style.id = 'rs-subs-css';
      style.textContent = CSS;
      document.head.append(style);
    }
    this.el = document.createElement('div');
    this.el.className = 'rs-subs';
    this.el.setAttribute('aria-live', 'polite');
    this.el.innerHTML = '<span class="rs-box"><span class="rs-name"></span><span class="rs-text"></span></span>';
    this.nameEl = this.el.querySelector('.rs-name');
    this.textEl = this.el.querySelector('.rs-text');
    parent.append(this.el);
    this._key = null;
  }

  show(line, speaker, { muffled = false } = {}) {
    const key = `${line.t}|${muffled}`;
    if (key === this._key && this.el.classList.contains('on')) return;
    this._key = key;
    const plain = line.cue || line.note;
    this.nameEl.textContent = plain ? '' : speaker?.name ?? line.s;
    this.nameEl.style.display = plain ? 'none' : '';
    this.nameEl.style.color = speaker?.color ?? '#fff';
    this.textEl.replaceChildren();
    if (muffled) {
      this.textEl.textContent = '· · ·';
    } else if (line.cue || line.note) {
      const s = document.createElement('span');
      s.className = line.cue ? 'rs-cue' : 'rs-note';
      s.textContent = line.t;
      this.textEl.append(s);
    } else {
      if (line.how) {
        const h = document.createElement('span');
        h.className = 'rs-how';
        h.textContent = `(${line.how}) `;
        this.textEl.append(h);
      }
      this.textEl.append(document.createTextNode(line.t));
    }
    this.el.classList.toggle('memory', !!speaker?.memory);
    this.el.classList.toggle('muffled', muffled);
    this.el.classList.add('on');
  }

  hide() {
    this.el.classList.remove('on');
    this._key = null;
  }

  dispose() { this.el.remove(); }
}
