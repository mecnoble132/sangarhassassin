// Objectives for Rooftop Shade: the current mission, its steps in order, and "mission complete".
// Data is in src/data/objectives.js. bindCampaign() links finishing a mission to the campaign
// (time moves on) and restarts the mission's steps when Azar is caught (STORY.md prison rule).
// Mid-mission progress is not saved: after a reload the mission starts from its first step.

import { OBJECTIVES } from './data/objectives.js';

export class Objectives {
  constructor(data = OBJECTIVES) {
    this.data = data;
    this.missionId = null;
    this.done = new Set();
    this.completed = false;
    this._listeners = new Map();
  }

  on(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type).delete(fn);
  }
  _emit(type, detail) {
    for (const fn of this._listeners.get(type) ?? []) fn(detail);
    if (type !== 'change') for (const fn of this._listeners.get('change') ?? []) fn({ type, ...detail });
  }

  get mission() { return this.missionId ? { id: this.missionId, ...this.data[this.missionId] } : null; }

  /** Steps with their status: 'done' | 'current' | 'todo'. */
  get steps() {
    const m = this.mission;
    if (!m) return [];
    const cur = this.currentStep?.id;
    return m.steps.map((s) => ({ ...s, status: this.done.has(s.id) ? 'done' : s.id === cur ? 'current' : 'todo' }));
  }

  /** The first step not done yet (optional steps are skipped over), or null. */
  get currentStep() {
    const m = this.mission;
    if (!m || this.completed) return null;
    return m.steps.find((s) => !this.done.has(s.id) && !s.optional) ?? null;
  }

  /** Text for the HUD: the current step, or the mission goal if it has no steps yet. */
  get text() {
    const m = this.mission;
    if (!m) return '';
    if (this.completed) return 'Mission complete';
    return this.currentStep?.text ?? m.goal;
  }

  start(id, { restart = false } = {}) {
    if (!this.data[id]) throw new Error(`Unknown mission "${id}"`);
    this.missionId = id;
    this.done.clear();
    this.completed = false;
    this._emit('start', { mission: id, restart });
  }

  /** Back to the first step (after a capture in a main mission). */
  restart() { if (this.missionId) this.start(this.missionId, { restart: true }); }

  /** Drop the mission without finishing it (capture during a side quest). */
  abandon() {
    const id = this.missionId;
    this.missionId = null; this.done.clear(); this.completed = false;
    if (id) this._emit('abandon', { mission: id });
  }

  /** Is this the step to do now? Lets the game enable a trigger only at the right time. */
  isCurrent(stepId) { return this.currentStep?.id === stepId || this._isOptionalOpen(stepId); }

  _isOptionalOpen(stepId) {
    const s = this.mission?.steps.find((x) => x.id === stepId);
    return !!s && s.optional && !this.done.has(stepId) && !this.completed;
  }

  /**
   * Mark a step done. Only the current step (or an optional one) counts; returns false otherwise,
   * so a trigger hit too early does nothing. Finishing the last step completes the mission.
   */
  complete(stepId) {
    if (!this.isCurrent(stepId)) return false;
    this.done.add(stepId);
    const step = this.mission.steps.find((s) => s.id === stepId);
    this._emit('step', { mission: this.missionId, step: stepId, text: step.text });
    if (!this.currentStep) this.finish();
    return true;
  }

  /** Take a done step back (the Prologue's cart: found and thrown out, so hide in it again). */
  undo(stepId) {
    if (!this.done.delete(stepId)) return false;
    this._emit('undo', { mission: this.missionId, step: stepId });
    return true;
  }

  /** Finish the whole mission (also used for missions without steps yet). */
  finish() {
    if (!this.missionId || this.completed) return;
    this.completed = true;
    this._emit('complete', { mission: this.missionId, title: this.data[this.missionId].title });
  }

  /**
   * Link to the campaign: completing a mission tells the campaign (time moves on), the next main
   * mission starts by itself, and a capture restarts a main mission or drops a side quest.
   * options.stoleSeal(): for S4 (heat). Returns a function that unlinks.
   */
  bindCampaign(campaign, options = {}) {
    const offs = [];
    offs.push(this.on('complete', ({ mission }) => {
      if (campaign.currentMission?.id === mission) campaign.completeMainMission(mission);
      else if (campaign.isQuestAvailable?.(mission)) campaign.completeSideQuest(mission, { stoleSeal: mission === 'S4' && !!options.stoleSeal?.() });
      const next = campaign.currentMission;
      if (next) this.start(next.id); else this.abandon();
    }));
    offs.push(campaign.on('caught', () => {
      if (campaign.currentMission?.id === this.missionId) this.restart();
      else this.abandon();
    }));
    if (campaign.currentMission && !this.missionId) this.start(campaign.currentMission.id);
    return () => offs.forEach((off) => off());
  }
}

// ---------------- HUD (DOM overlay) ----------------

const CSS = `
.rs-obj { position: fixed; left: 22px; top: 18px; max-width: min(380px, 60vw); pointer-events: none; z-index: 40;
  font: 14px/1.4 system-ui, sans-serif; color: #efe6da; text-shadow: 0 1px 2px #000, 0 0 6px rgba(0,0,0,.8);
  opacity: 0; transition: opacity .3s; }
.rs-obj.on { opacity: 1; }
.rs-obj .rs-mt { font: 600 11px/1 system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; color: #d9a95b; margin-bottom: 5px; }
.rs-obj .rs-st { padding-left: 12px; border-left: 2px solid #d9a95b; transition: opacity .25s; }
.rs-obj .rs-st.fade { opacity: 0; }
.rs-banner { position: fixed; left: 50%; top: 30%; transform: translate(-50%, -50%) scale(.96); z-index: 45; pointer-events: none;
  text-align: center; color: #f3e6cf; opacity: 0; transition: opacity .5s, transform .5s;
  text-shadow: 0 2px 4px #000, 0 0 14px rgba(0,0,0,.8); }
.rs-banner.on { opacity: 1; transform: translate(-50%, -50%) scale(1); }
.rs-banner .rs-b1 { font: 600 12px/1 system-ui, sans-serif; letter-spacing: .3em; text-transform: uppercase; color: #d9a95b; }
.rs-banner .rs-b2 { font: 32px/1.2 Georgia, serif; margin-top: 8px; }
`;

export class ObjectiveHud {
  constructor(objectives, parent = document.body) {
    if (!document.getElementById('rs-obj-css')) {
      const style = document.createElement('style');
      style.id = 'rs-obj-css'; style.textContent = CSS;
      document.head.append(style);
    }
    this.o = objectives;
    this.el = document.createElement('div');
    this.el.className = 'rs-obj';
    this.el.innerHTML = '<div class="rs-mt"></div><div class="rs-st"></div>';
    this.banner = document.createElement('div');
    this.banner.className = 'rs-banner';
    this.banner.innerHTML = '<div class="rs-b1"></div><div class="rs-b2"></div>';
    parent.append(this.el, this.banner);
    this._timers = [];
    this._banners = [];
    this._off = objectives.on('change', (e) => this._onChange(e));
    this.render();
  }

  render() {
    const m = this.o.mission;
    this.el.classList.toggle('on', !!m && !this.o.completed);
    this.el.querySelector('.rs-mt').textContent = m ? m.title : '';
    this.el.querySelector('.rs-st').textContent = this.o.text;
  }

  /** Show a big centred banner, e.g. ('Day 1 · Morning', 'The Green Turban'). Banners queue up. */
  showBanner(small, big, seconds = 3) {
    this._banners.push({ small, big, seconds });
    if (this._banners.length === 1) this._nextBanner();
  }

  _nextBanner() {
    const b = this._banners[0];
    if (!b) return;
    this.banner.querySelector('.rs-b1').textContent = b.small;
    this.banner.querySelector('.rs-b2').textContent = b.big;
    this.banner.classList.add('on');
    this._later(() => this.banner.classList.remove('on'), b.seconds * 1000);
    this._later(() => { this._banners.shift(); this._nextBanner(); }, b.seconds * 1000 + 600);
  }

  _onChange(e) {
    const st = this.el.querySelector('.rs-st');
    if (e.type === 'step') {
      st.classList.add('fade');           // old step fades out, new one fades in
      this._later(() => { this.render(); st.classList.remove('fade'); }, 250);
      return;
    }
    if (e.type === 'start' && !e.restart) this.showBanner('New mission', this.o.mission.title); // a restart after a capture: the prison shows its own
    if (e.type === 'complete') this.showBanner('Mission complete', e.title);
    this.render();
  }

  _later(fn, ms) { this._timers.push(setTimeout(fn, ms)); }

  dispose() {
    this._off(); this._timers.forEach(clearTimeout);
    this.el.remove(); this.banner.remove();
  }
}
