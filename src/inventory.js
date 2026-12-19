// Tool belt for Rooftop Shade (PLAN.md 1b): 4 slots, keys 1–4 and the mouse wheel.
// Left mouse uses the held tool when no guard is close (otherwise left mouse is a strike);
// E uses a tool at the right place (the sleeping draught at the water jars).
// Story items never take a slot: pickUp() sends them to the journal board instead.
// The dagger is always carried and is not on the belt.
//
// Saving: the belt is rebuilt at the start of every time slot with resetForSlot(campaign):
// a full slot of pebbles, plus the sleeping draught from S3 until M6 is done. Mission tools
// (cord, tray, lamp, linen) are handed out by the mission scripts, and a mission always starts
// from its beginning after a reload, so the belt needs no save of its own.

import { TOOLS, BELT_SLOTS } from './data/tools.js';

export class ToolBelt {
  constructor({ tools = TOOLS, board = null } = {}) {
    this.tools = tools;
    this.board = board;           // journal board, for story items
    this.slots = Array(BELT_SLOTS).fill(null); // each: { id, count } or null
    this.selected = 0;
    this.pendingSwap = null;      // { id, count } waiting for the player to pick a slot
    this._listeners = new Map();
  }

  on(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type).delete(fn);
  }
  _emit(type, detail = {}) {
    for (const fn of this._listeners.get(type) ?? []) fn(detail);
    if (type !== 'change') for (const fn of this._listeners.get('change') ?? []) fn({ type, ...detail });
  }

  // ---------- reading ----------
  /** The tool in the selected slot, { id, count, ...definition }, or null (hands free: dagger). */
  get held() {
    const s = this.slots[this.selected];
    return s ? { ...this.tools[s.id], ...s } : null;
  }
  /** True while a disguise prop is in Azar's hands (the guards' suspicion code checks this). */
  get disguiseHeld() { return !!this.held?.disguise; }
  has(id) { return this.slots.some((s) => s?.id === id); }
  count(id) { return this.slots.reduce((n, s) => n + (s?.id === id ? s.count : 0), 0); }
  get isFull() { return this.slots.every(Boolean); }

  // ---------- selecting ----------
  select(i) {
    if (i < 0 || i >= BELT_SLOTS || i === this.selected) return;
    this.selected = i;
    this._emit('select', { index: i });
  }
  /** Mouse wheel: +1 / -1, wraps around. */
  scroll(dir) { this.select((this.selected + (dir > 0 ? 1 : -1) + BELT_SLOTS) % BELT_SLOTS); }

  // ---------- picking up ----------
  /**
   * Pick something up. Returns { taken, leftover, swap, story }:
   * - story: true if it was a story item (sent to the board, no slot used)
   * - taken: how many went on the belt; leftover: how many stayed on the ground
   * - swap: true if the belt is full and the player must choose a slot (see resolveSwap)
   */
  pickUp(id, count = 1) {
    if (this.board?.defs.get(id)?.kind === 'item') {
      this.board.add(id);
      this._emit('story', { id });
      return { taken: 0, leftover: 0, swap: false, story: true };
    }
    const def = this.tools[id];
    if (!def) throw new Error(`Unknown tool "${id}"`);
    let left = count;
    // top up slots that already hold it
    for (const s of this.slots) {
      if (s?.id === id && s.count < def.stack) {
        const n = Math.min(left, def.stack - s.count);
        s.count += n; left -= n;
      }
    }
    // then empty slots
    for (let i = 0; i < BELT_SLOTS && left > 0; i++) {
      if (!this.slots[i]) {
        const n = Math.min(left, def.stack);
        this.slots[i] = { id, count: n }; left -= n;
      }
    }
    const taken = count - left;
    if (taken) this._emit('pickup', { id, count: taken });
    if (left > 0 && taken === 0 && !this.has(id)) {
      this.pendingSwap = { id, count: left };
      this._emit('swap', { id });
      return { taken, leftover: left, swap: true, story: false };
    }
    return { taken, leftover: left, swap: false, story: false };
  }

  /**
   * The player chose which slot to empty for the pending tool (or null to leave it on the ground).
   * Returns the tool that came off the belt { id, count } (the game drops it on the ground), or null.
   */
  resolveSwap(slotIndex) {
    const p = this.pendingSwap;
    if (!p) return null;
    this.pendingSwap = null;
    if (slotIndex == null) { this._emit('swapCancel', { id: p.id }); return null; }
    const dropped = this.slots[slotIndex];
    const def = this.tools[p.id];
    this.slots[slotIndex] = { id: p.id, count: Math.min(p.count, def.stack) };
    this._emit('pickup', { id: p.id, count: this.slots[slotIndex].count, dropped });
    return dropped;
  }

  /** Take a tool off the belt (a mission takes the prop back). Returns how many were removed. */
  remove(id, count = Infinity) {
    let removed = 0;
    for (let i = 0; i < BELT_SLOTS && removed < count; i++) {
      const s = this.slots[i];
      if (s?.id !== id) continue;
      const n = Math.min(count - removed, s.count);
      s.count -= n; removed += n;
      if (s.count <= 0) this.slots[i] = null;
    }
    if (removed) this._emit('remove', { id, count: removed });
    return removed;
  }

  // ---------- using ----------
  /**
   * Left mouse. ctx.guardClose: a guard is in fighting range, so the dagger strikes instead.
   * Returns { action: 'strike' | 'throw' | 'none', tool }.
   * For 'throw', the game spawns the pebble and makes the noise where it lands.
   */
  useHeld(ctx = {}) {
    if (ctx.guardClose) return { action: 'strike', tool: null };
    const h = this.held;
    if (!h || h.use !== 'throw') return { action: 'none', tool: h?.id ?? null };
    this._consume(this.selected);
    this._emit('use', { id: h.id, action: 'throw' });
    return { action: 'throw', tool: h.id };
  }

  /** The tool usable at this place (from any slot), for the E prompt, or null. */
  toolForSpot(spot) {
    const s = this.slots.find((x) => x && this.tools[x.id].use === 'spot' && this.tools[x.id].spot === spot);
    return s ? { ...this.tools[s.id], ...s } : null;
  }

  /** E at a place: use the matching tool. Returns the tool id, or null if none fits. */
  useAtSpot(spot) {
    const i = this.slots.findIndex((x) => x && this.tools[x.id].use === 'spot' && this.tools[x.id].spot === spot);
    if (i < 0) return null;
    const id = this.slots[i].id;
    if (this.tools[id].consumed) this._consume(i);
    this._emit('use', { id, action: 'spot', spot });
    return id;
  }

  _consume(i) {
    const s = this.slots[i];
    s.count -= 1;
    if (s.count <= 0) this.slots[i] = null;
  }

  // ---------- time slots ----------
  /** Fresh belt for a new time slot: full pebbles, plus the sleeping draught from S3 until M6 is done. */
  resetForSlot(campaign) {
    this.slots = Array(BELT_SLOTS).fill(null);
    this.pendingSwap = null;
    this.selected = 0;
    this.pickUp('pebbles', this.tools.pebbles.stack);
    if (campaign?.flag('sleep_draught') && campaign.state.missions.M6 !== 'done') this.pickUp('sleeping_draught');
    this._emit('reset');
  }

  /** Rebuild the belt at every new time slot (and after an escape). Returns a function that unlinks. */
  bindCampaign(campaign) {
    this.resetForSlot(campaign);
    const offs = ['slot', 'escaped'].map((t) => campaign.on(t, () => this.resetForSlot(campaign)));
    return () => offs.forEach((off) => off());
  }
}

// ---------------- Belt HUD (DOM) ----------------

const CSS = `
.rs-belt { position: fixed; left: 22px; bottom: 20px; z-index: 40; display: flex; gap: 6px; pointer-events: none;
  font: 12px/1 system-ui, sans-serif; color: #efe6da; }
.rs-belt .rs-slot { position: relative; width: 50px; height: 50px; border-radius: 6px; background: rgba(14,10,8,.55);
  border: 1px solid rgba(255,235,205,.18); display: flex; align-items: center; justify-content: center; transition: border-color .12s, transform .12s; }
.rs-belt .rs-slot.sel { border-color: #d9a95b; transform: translateY(-3px); box-shadow: 0 0 0 1px #d9a95b inset; }
.rs-belt .rs-slot svg { width: 28px; height: 28px; fill: currentColor; color: #e6d6bb; }
.rs-belt .rs-slot.empty svg { display: none; }
.rs-belt .rs-key { position: absolute; left: 4px; top: 3px; font-size: 10px; opacity: .55; }
.rs-belt .rs-count { position: absolute; right: 4px; bottom: 3px; font-weight: 700; font-size: 11px; text-shadow: 0 1px 2px #000; }
.rs-belt-name { position: fixed; left: 22px; bottom: 80px; z-index: 40; pointer-events: none; color: #efe6da;
  font: 13px/1.2 system-ui, sans-serif; text-shadow: 0 1px 2px #000; opacity: 0; transition: opacity .3s; }
.rs-belt-name.on { opacity: 1; }
.rs-swap { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 55; display: none;
  background: rgba(20,14,10,.9); border: 1px solid #d9a95b; border-radius: 8px; padding: 12px 16px; color: #efe6da;
  font: 14px/1.4 system-ui, sans-serif; text-align: center; }
.rs-swap.on { display: block; }
.rs-swap b { color: #d9a95b; }
.rs-swap small { display: block; color: #b8a58a; margin-top: 4px; }
`;

export class BeltHud {
  constructor(belt, parent = document.body) {
    if (!document.getElementById('rs-belt-css')) {
      const style = document.createElement('style');
      style.id = 'rs-belt-css'; style.textContent = CSS;
      document.head.append(style);
    }
    this.belt = belt;
    this.el = document.createElement('div');
    this.el.className = 'rs-belt';
    this.nameEl = document.createElement('div');
    this.nameEl.className = 'rs-belt-name';
    this.swapEl = document.createElement('div');
    this.swapEl.className = 'rs-swap';
    parent.append(this.el, this.nameEl, this.swapEl);
    this._t = null;
    this._off = belt.on('change', (e) => { this.render(); if (e.type === 'select' || e.type === 'pickup') this._flashName(); });
    this.render();
  }

  render() {
    const b = this.belt;
    this.el.innerHTML = b.slots.map((s, i) => {
      const def = s && b.tools[s.id];
      return `<div class="rs-slot${i === b.selected ? ' sel' : ''}${s ? '' : ' empty'}" title="${def ? def.name : 'Empty'}">` +
        `<span class="rs-key">${i + 1}</span><svg viewBox="0 0 24 24">${def ? def.icon : ''}</svg>` +
        `${s && def.stack > 1 ? `<span class="rs-count">${s.count}</span>` : ''}</div>`;
    }).join('');
    const p = b.pendingSwap;
    this.swapEl.classList.toggle('on', !!p);
    if (p) this.swapEl.innerHTML = `Belt full. Swap a tool for the <b>${b.tools[p.id].name}</b>?<small>Press 1–4 to swap, Esc to leave it</small>`;
  }

  _flashName() {
    const h = this.belt.held;
    this.nameEl.textContent = h ? `${h.name}${h.stack > 1 ? ` ×${h.count}` : ''}` : 'Dagger only';
    this.nameEl.classList.add('on');
    clearTimeout(this._t);
    this._t = setTimeout(() => this.nameEl.classList.remove('on'), 1500);
  }

  dispose() { this._off(); clearTimeout(this._t); this.el.remove(); this.nameEl.remove(); this.swapEl.remove(); }
}
