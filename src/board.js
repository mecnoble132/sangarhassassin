// The journal board for Rooftop Shade: pins, red threads and story items (PLAN.md Stage 2, 1b).
// Opened with J anywhere, or at the board in the pigeon loft.
//
// Board is the logic: which pins are up, which are new, which story items Azar carries.
// It is rebuilt from the campaign with sync(campaign), so it needs no save of its own: the
// campaign save is enough. Mission scripts call add(id) to pin something at the exact story
// moment (e.g. Nur's "Your board is there" pins Mir Bakhsh before M1 is done).
// The game checks story items with hasItem('item_papers') (e.g. the inner palace gate).
//
// BoardView is the screen: a wooden board with paper cards and red thread, drawn in the DOM.

import { PINS, THREADS, BOARD_SIZE } from './data/board.js';

/** Does a pin condition hold for this campaign? See src/data/board.js for the format. */
export function boardCondition(cond, campaign) {
  if (cond == null) return true;
  if (Array.isArray(cond)) return cond.every((c) => boardCondition(c, campaign));
  if (cond.startsWith('!')) return !boardCondition(cond.slice(1), campaign);
  const s = campaign.state;
  if (cond.startsWith('flag:')) return !!s.flags[cond.slice(5)];
  if (cond.startsWith('quest:')) return s.sideQuests[cond.slice(6)] === 'done';
  if (cond in s.missions) return s.missions[cond] === 'done';
  throw new Error(`Unknown board condition "${cond}"`);
}

export class Board {
  constructor({ pins = PINS, threads = THREADS } = {}) {
    this.defs = new Map(pins.map((p) => [p.id, p]));
    this.threadDefs = threads;
    this.up = new Set();      // pins on the board
    this.seen = new Set();    // pins the player has looked at (not "new" any more)
    this._listeners = new Map();
  }

  on(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type).delete(fn);
  }
  _emit(type, detail) { for (const fn of this._listeners.get(type) ?? []) fn(detail); }

  /** Pin something now (a mission script at the story moment). Returns true if it was new. */
  add(id) {
    const def = this.defs.get(id);
    if (!def) throw new Error(`Unknown board pin "${id}"`);
    if (this.up.has(id)) return false;
    this.up.add(id);
    this._emit('pin', { id, pin: def });
    return true;
  }

  /** Take a pin down (rarely needed: live pins come and go by themselves in sync()). */
  removePin(id) { this.up.delete(id); }

  /**
   * Match the board to the campaign: pin everything the story so far has earned, and take down
   * live pins that no longer apply. Call after loading a save and whenever the campaign changes.
   * options.quiet: don't send 'pin' events or mark pins new (used when loading a save).
   */
  sync(campaign, { quiet = false } = {}) {
    for (const def of this.defs.values()) {
      const holds = boardCondition(def.after, campaign);
      if (holds && !this.up.has(def.id)) {
        this.up.add(def.id);
        if (quiet) this.seen.add(def.id); else this._emit('pin', { id: def.id, pin: def });
      } else if (!holds && def.live && this.up.has(def.id)) {
        this.up.delete(def.id);
      }
    }
  }

  /** Keep the board matched to the campaign from now on. Returns a function that unlinks. */
  bindCampaign(campaign) {
    this.sync(campaign, { quiet: true });
    return campaign.on('change', () => this.sync(campaign));
  }

  has(id) { return this.up.has(id) && !this._covered(id); }

  /** Story items Azar carries (the game checks these, e.g. palace papers at the inner gate). */
  hasItem(id) { return this.defs.get(id)?.kind === 'item' && this.up.has(id); }
  get items() { return [...this.up].map((id) => this.defs.get(id)).filter((p) => p.kind === 'item'); }

  /** Pins to draw (covered ones hidden), each with isNew. */
  get pins() {
    return [...this.defs.values()]
      .filter((p) => this.up.has(p.id) && !this._covered(p.id))
      .map((p) => ({ ...p, isNew: !this.seen.has(p.id) }));
  }

  /** Threads whose two ends are both visible. */
  get threads() { return this.threadDefs.filter(([a, b]) => this.has(a) && this.has(b)); }

  get newCount() { return this.pins.filter((p) => p.isNew).length; }

  /** The player looked at the board: nothing is new any more. */
  markAllSeen() { for (const id of this.up) this.seen.add(id); this._emit('seen', {}); }

  _covered(id) {
    for (const p of this.defs.values()) if (p.replaces === id && this.up.has(p.id)) return true;
    return false;
  }
}

// ---------------- BoardView (DOM) ----------------

const CSS = `
.rs-board { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center;
  background: rgba(10,7,5,.72); backdrop-filter: blur(2px); font: 14px/1.35 system-ui, sans-serif; }
.rs-board.open { display: flex; }
.rs-board .rs-frame { position: relative; width: min(94vw, calc(86vh * ${BOARD_SIZE.w / BOARD_SIZE.h})); aspect-ratio: ${BOARD_SIZE.w} / ${BOARD_SIZE.h};
  border-radius: 6px; box-shadow: 0 20px 60px rgba(0,0,0,.6), inset 0 0 0 10px #4a3220, inset 0 0 0 12px #2c1d12;
  background: repeating-linear-gradient(92deg, rgba(0,0,0,.05) 0 3px, transparent 3px 11px),
    linear-gradient(180deg, #8a6440, #75532f 55%, #6a4a2a); container-type: inline-size; }
.rs-board .rs-head { position: absolute; left: 3%; top: -2.6em; color: #e8d6b8; font: 600 13px/1 system-ui, sans-serif;
  letter-spacing: .2em; text-transform: uppercase; }
.rs-board .rs-help { position: absolute; right: 3%; top: -2.6em; color: #b8a58a; font-size: 12px; }
.rs-board svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.rs-board .rs-pin { position: absolute; transform: translate(-50%, -50%) rotate(var(--r, 0deg)); width: 15.5%;
  padding: .55em .7em .6em; background: #efe4cc; color: #2a2018; border-radius: 2px; cursor: pointer;
  font-size: clamp(9px, 1.15cqw, 14px); box-shadow: 0 3px 6px rgba(0,0,0,.35); transition: transform .15s, box-shadow .15s; }
.rs-board .rs-pin:hover, .rs-board .rs-pin.sel { transform: translate(-50%, -50%) rotate(0deg) scale(1.06); box-shadow: 0 8px 16px rgba(0,0,0,.45); z-index: 2; }
.rs-board .rs-pin::before { content: ''; position: absolute; left: 50%; top: -5px; width: 10px; height: 10px; margin-left: -5px;
  border-radius: 50%; background: radial-gradient(circle at 35% 35%, #ff8a7a, #a01a12); box-shadow: 0 1px 2px rgba(0,0,0,.5); }
.rs-board .rs-pin .rs-k { display: block; font: 600 .72em/1 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; opacity: .55; margin-bottom: 3px; }
.rs-board .k-person { background: #f1e6cf; } .rs-board .k-place { background: #e7dcc0; }
.rs-board .k-clue { background: #f3ead6; } .rs-board .k-plan { background: #e9d9b5; width: 12.5%; text-align: center; font-weight: 600; }
.rs-board .k-quest { background: #dfe6d0; border: 1px dashed #5c6b45; }
.rs-board .k-item { background: #d9c9a6; width: 13%; }
.rs-board .rs-new::after { content: 'new'; position: absolute; right: -6px; top: -8px; background: #b32a1e; color: #fff;
  font: 700 9px/1 system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; padding: 3px 5px; border-radius: 8px; }
.rs-board .rs-label { position: absolute; color: rgba(255,240,215,.5); font: 600 11px/1 system-ui, sans-serif; letter-spacing: .2em; text-transform: uppercase; }
.rs-board .rs-note { position: absolute; left: 50%; bottom: -3.2em; transform: translateX(-50%); width: 90%; text-align: center;
  color: #efe4cc; font: italic 15px/1.35 Georgia, serif; min-height: 1.4em; text-shadow: 0 1px 2px #000; }
.rs-board .rs-empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: rgba(255,240,215,.6); font: italic 18px Georgia, serif; }
`;

export class BoardView {
  constructor(board, parent = document.body) {
    if (!document.getElementById('rs-board-css')) {
      const style = document.createElement('style');
      style.id = 'rs-board-css'; style.textContent = CSS;
      document.head.append(style);
    }
    this.board = board;
    this.el = document.createElement('div');
    this.el.className = 'rs-board';
    this.el.innerHTML = `<div class="rs-frame"><div class="rs-head">Journal board</div><div class="rs-help">J or Esc to close</div>
      <svg viewBox="0 0 ${BOARD_SIZE.w} ${BOARD_SIZE.h}" preserveAspectRatio="none"></svg><div class="rs-cards"></div><div class="rs-note"></div></div>`;
    this.frame = this.el.querySelector('.rs-frame');
    this.svg = this.el.querySelector('svg');
    this.cards = this.el.querySelector('.rs-cards');
    this.noteEl = this.el.querySelector('.rs-note');
    this.el.addEventListener('click', (e) => {
      const card = e.target.closest('.rs-pin');
      if (card) this._select(card.dataset.id);
      else if (e.target === this.el) this.close();
    });
    parent.append(this.el);
    this.isOpen = false;
    this._off = board.on('pin', () => { if (this.isOpen) this.render(); });
  }

  open() {
    this.isOpen = true;
    this.el.classList.add('open');
    this.render();                         // shows "new" marks this time…
    this.board.markAllSeen();              // …and not the next
  }
  close() { this.isOpen = false; this.el.classList.remove('open'); this.noteEl.textContent = ''; }
  toggle() { this.isOpen ? this.close() : this.open(); }

  render() {
    const { w, h } = BOARD_SIZE;
    const pins = this.board.pins;
    const pos = new Map(pins.map((p) => [p.id, p]));
    // threads: a slight sag so they look like string
    this.svg.innerHTML = this.board.threads.map(([a, b]) => {
      const p = pos.get(a), q = pos.get(b);
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 + Math.min(40, Math.hypot(q.x - p.x, q.y - p.y) * 0.08);
      return `<path d="M${p.x} ${p.y - 26} Q${mx} ${my} ${q.x} ${q.y - 26}" fill="none" stroke="#b3241a" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>`;
    }).join('');
    const label = (text, x, y) => `<div class="rs-label" style="left:${x / w * 100}%;top:${y / h * 100}%">${text}</div>`;
    let html = '';
    if (pins.some((p) => p.kind === 'item')) html += label('Carried', 1040, 14);
    if (pins.some((p) => p.kind === 'plan')) html += label('The plan', 40, 548);
    html += pins.map((p, i) => {
      const r = ((i * 37) % 7) - 3; // small fixed tilt per card
      return `<div class="rs-pin k-${p.kind}${p.isNew ? ' rs-new' : ''}" data-id="${p.id}" style="left:${p.x / w * 100}%;top:${p.y / h * 100}%;--r:${r * 0.6}deg">` +
        (p.kind === 'plan' ? '' : `<span class="rs-k">${kindName(p.kind)}</span>`) + `${esc(p.text)}</div>`;
    }).join('');
    if (!pins.length) html += '<div class="rs-empty">Nothing pinned yet.</div>';
    this.cards.innerHTML = html;
  }

  _select(id) {
    this.cards.querySelectorAll('.rs-pin.sel').forEach((c) => c.classList.remove('sel'));
    this.cards.querySelector(`[data-id="${id}"]`)?.classList.add('sel');
    const p = this.board.defs.get(id);
    this.noteEl.textContent = p?.note ?? '';
  }

  dispose() { this._off(); this.el.remove(); }
}

function kindName(k) { return { person: 'Person', place: 'Place', clue: 'Clue', quest: 'Lead', item: 'Item' }[k] ?? k; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
