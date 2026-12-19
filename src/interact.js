// Interaction for Rooftop Shade: "Press E to …" prompts for pick-up, talk, open, turn a wheel,
// and listen zones for eavesdropping. Pure logic (no Three.js needed): positions are {x, y, z}.
//
// Each frame: interactions.update(dt, player). The player can be the game's Player (pos,
// forward(), crouchAmt) or a plain { pos, forward, crouched }. Then show interactions.promptHtml
// with the game's ui.prompt(), which already uses the '<b>E</b>Text' format.
// Key E: call press() on key down and release() on key up (hold targets need the release).
//
// Wiring note: in the game, E also does takedowns and torches. Those come first; only call
// press() when neither is possible (main.js decides; see PLAN.md lane D).

const DEFAULT_RADIUS = 1.6;           // metres
const DEFAULT_FACING = 55;            // degrees either side of where Azar looks
const DEFAULT_HEIGHT = 1.6;           // vertical reach above/below the feet

function view(p) {
  const pos = p.pos ?? p.position;
  const f = typeof p.forward === 'function' ? p.forward() : p.forward ?? { x: 0, z: -1 };
  const crouched = p.crouched ?? (p.crouchAmt != null ? p.crouchAmt > 0.5 : false);
  return { pos, f, crouched };
}

function flatDist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

/** Angle in degrees between where Azar looks and the target (flat, ignores height). */
function facingAngle(v, target) {
  const dx = target.x - v.pos.x, dz = target.z - v.pos.z;
  const len = Math.hypot(dx, dz), fl = Math.hypot(v.f.x, v.f.z);
  if (len < 0.25 || fl === 0) return 0; // standing on it: always facing
  const cos = (dx * v.f.x + dz * v.f.z) / (len * fl);
  return Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI;
}

export class Interactions {
  constructor() {
    this.targets = new Map();
    this.zones = new Map();
    this.active = null;        // target the prompt is showing, or null
    this.holding = null;       // { target, t } while E is held on a hold target
    this.promptHtml = '';
    this._view = null;
    this._next = 1;
  }

  /**
   * Add something Azar can use with E.
   * t.label: text after the key, e.g. 'Pick up the list' (or a function returning it).
   * t.position: {x,y,z}, or t.getPosition(): for things that move (a person).
   * t.radius, t.facing (degrees), t.height: reach limits.
   * t.hold: seconds E must be held (turn the sluice wheel). 0 = a single press.
   * t.when(): only usable when this returns true (e.g. a quest step is active).
   * t.once: remove after use. t.onUse(t): called when used.
   * Returns a function that removes it.
   */
  add(t) {
    const id = t.id ?? `t${this._next++}`;
    const target = { radius: DEFAULT_RADIUS, facing: DEFAULT_FACING, height: DEFAULT_HEIGHT, hold: 0, ...t, id };
    this.targets.set(id, target);
    return () => this.remove(id);
  }

  remove(id) {
    if (this.active?.id === id) this.active = null;
    if (this.holding?.target.id === id) this.holding = null;
    this.targets.delete(id);
  }

  /**
   * A listen zone for eavesdropping (STORY.md: crouch within 4 m). Returns the zone; pass
   * zone.canHear to DialoguePlayer.play(id, { canHear }). While Azar is in range but standing,
   * the prompt hints to crouch.
   */
  addListenZone({ id, position, getPosition, radius = 4, needCrouch = true, hint = 'Crouch to listen' }) {
    const zid = id ?? `z${this._next++}`;
    const zone = {
      id: zid, position, getPosition, radius, needCrouch, hint,
      inRange: () => this._view ? flatDist(this._view.pos, zone.getPosition ? zone.getPosition() : zone.position) <= radius : false,
      canHear: () => zone.inRange() && (!needCrouch || !!this._view?.crouched),
      remove: () => this.zones.delete(zid),
    };
    this.zones.set(zid, zone);
    return zone;
  }

  /** Pick the target to prompt for. Call every frame. */
  update(dt, player) {
    const v = (this._view = view(player));
    let best = null, bestScore = Infinity;
    for (const t of this.targets.values()) {
      if (t.when && !t.when()) continue;
      const p = t.getPosition ? t.getPosition() : t.position;
      const d = flatDist(v.pos, p);
      if (d > t.radius || Math.abs((p.y ?? v.pos.y) - v.pos.y) > t.height) continue;
      const a = facingAngle(v, p);
      if (a > t.facing) continue;
      const score = d + a / 45; // nearer and more centred wins
      if (score < bestScore) { bestScore = score; best = t; }
    }
    if (this.holding && this.holding.target !== best) this.holding = null; // looked away: hold resets
    this.active = best;

    if (this.holding) {
      this.holding.t += dt;
      if (this.holding.t >= best.hold) { this.holding = null; this._use(best); }
    }
    this.promptHtml = this._prompt(v);
  }

  /** E pressed. Returns true if it did something (so the game can skip other E actions). */
  press() {
    const t = this.active;
    if (!t) return false;
    if (t.hold > 0) { if (!this.holding) this.holding = { target: t, t: 0 }; return true; }
    this._use(t);
    return true;
  }

  /** E released: a hold that isn't finished is cancelled. */
  release() { this.holding = null; }

  /** 0–1 while holding E on a hold target. */
  get progress() { return this.holding ? Math.min(1, this.holding.t / this.holding.target.hold) : 0; }

  clear() {
    this.targets.clear(); this.zones.clear();
    this.active = null; this.holding = null; this.promptHtml = '';
  }

  _use(t) {
    this.promptHtml = '';
    if (t.once) this.remove(t.id);
    t.onUse?.(t);
  }

  _label(t) { return typeof t.label === 'function' ? t.label() : t.label; }

  _prompt(v) {
    const t = this.active;
    if (t) {
      const label = escapeHtml(this._label(t));
      if (t.hold > 0) {
        const pct = Math.round(this.progress * 100);
        return `<b>E</b>${this.holding ? label : `Hold to ${lowerFirst(label)}`}` +
          `<span style="display:inline-block;width:60px;height:4px;margin-left:10px;vertical-align:middle;background:rgba(255,255,255,.2);border-radius:2px;overflow:hidden">` +
          `<span style="display:block;height:100%;width:${pct}%;background:#d9a95b"></span></span>`;
      }
      return `<b>E</b>${label}`;
    }
    for (const z of this.zones.values()) {
      if (z.needCrouch && z.inRange() && !v.crouched) return `<b>C</b>${escapeHtml(z.hint)}`;
    }
    return '';
  }
}

function lowerFirst(s) { return s ? s[0].toLowerCase() + s.slice(1) : s; }
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
