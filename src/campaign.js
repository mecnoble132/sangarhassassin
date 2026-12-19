// Campaign state for Rooftop Shade: day and time slot, mission and side-quest status,
// story flags, heat, times caught and the prison rule. Pure logic, no Three.js, so it can be
// tested on its own (campaign-test.html). Saving lives in save.js.
//
// Time rules (STORY.md, "Time and structure" and "Prison rule"):
// - 13 slots: Night 0, then Days 1–3 × Morning, Afternoon, Evening, Night.
// - Main missions are fixed to their slot. Time never moves past a main mission until it is done.
// - Free slots are for side quests. Finishing a side quest (or skipping) ends the slot.
// - Caught: Azar wakes in the step-well prison. Every capture costs exactly one free slot:
//   caught in a free slot -> the escape uses up that slot (it ends, time moves on);
//   caught in a main mission -> the mission waits and is played again after the escape, and the
//   next free slot is lost instead. S3 can be finished during an escape at no slot cost.
// - M2's capture is scripted (part of the mission): it costs nothing and isn't counted.

import { CALENDAR, FLAGS, MAIN_MISSIONS, SIDE_QUESTS, slotIndexOf, slotLabel } from './data/campaign-data.js';

export const CAMPAIGN_VERSION = 1;
const WAKE_LINES = 3; // number of prison wake-up lines in STORY.md

export class Campaign {
  constructor(state) {
    this.state = state ?? Campaign.freshState();
    this._listeners = new Map();
  }

  static freshState() {
    return {
      version: CAMPAIGN_VERSION,
      slot: 0,
      // per slot: 'pending' | 'done' (main mission) | 'quest' (side quest) | 'skipped' | 'caught' | 'lost'
      slots: CALENDAR.map(() => ({ status: 'pending', note: '' })),
      missions: Object.fromEntries(MAIN_MISSIONS.map((m, i) => [m.id, i === 0 ? 'active' : 'upcoming'])),
      sideQuests: Object.fromEntries(SIDE_QUESTS.map((q) => [q.id, 'open'])), // 'open' | 'done'
      flags: Object.fromEntries(FLAGS.map((f) => [f, false])),
      timesCaught: 0,
      heat: 0,
      inPrison: false,
      prison: null, // while in prison: { fromSlot, lostSlot, wakeLine }
      finished: false,
      log: [],
    };
  }

  // ---------- events ----------
  // 'change' after any change, 'slot' when the time slot moves, 'caught', 'escaped', 'finished'.
  on(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(fn);
    return () => this._listeners.get(type).delete(fn);
  }
  _emit(type, detail) {
    for (const fn of this._listeners.get(type) ?? []) fn(detail, this);
    if (type !== 'change') for (const fn of this._listeners.get('change') ?? []) fn({ type, ...detail }, this);
  }
  _log(text) {
    this.state.log.push(`[${slotLabel(this.state.slot)}] ${text}`);
  }

  // ---------- reading ----------
  get current() {
    const c = CALENDAR[this.state.slot];
    return { ...c, label: slotLabel(c.index), isFree: !c.main, status: this.state.slots[c.index].status };
  }
  /** The main mission to play now, or null in a free slot / after the ending. */
  get currentMission() {
    if (this.state.finished) return null;
    const id = this.current.main;
    return id && this.state.missions[id] !== 'done' ? MAIN_MISSIONS.find((m) => m.id === id) : null;
  }
  flag(name) {
    if (!(name in this.state.flags)) throw new Error(`Unknown flag "${name}"`);
    return this.state.flags[name];
  }
  get timesCaught() { return this.state.timesCaught; }
  get heat() { return this.state.heat; }
  get inPrison() { return this.state.inPrison; }
  get finished() { return this.state.finished; }

  /** Is this side quest playable right now (free slot, unlocked, not done, not in prison)? */
  isQuestAvailable(id, at = this.state.slot) {
    const q = SIDE_QUESTS.find((q) => q.id === id);
    if (!q) throw new Error(`Unknown side quest "${id}"`);
    if (this.state.sideQuests[id] === 'done' || this.state.finished) return false;
    if (CALENDAR[at].main) return false;
    return this._questUnlocked(q, at);
  }
  _questUnlocked(q, at) {
    if (at < slotIndexOf(q.from.day, q.from.part)) return false;
    return q.afterMissions.every((m) => this.state.missions[m] === 'done');
  }
  availableSideQuests() {
    return SIDE_QUESTS.filter((q) => this.isQuestAvailable(q.id)).map((q) => q.id);
  }
  /** Free slots still ahead (including the current one if it is free and unused). */
  freeSlotsLeft() {
    return CALENDAR.filter((c) => !c.main && c.index >= this.state.slot && this.state.slots[c.index].status === 'pending').length;
  }

  // ---------- actions ----------
  completeMainMission(id) {
    this._assertPlaying();
    const m = this.currentMission;
    if (!m || m.id !== id) throw new Error(`Can't finish ${id} now: the mission for ${this.current.label} is ${m ? m.id : 'none'}`);
    this.state.missions[id] = 'done';
    this.state.slots[this.state.slot] = { status: 'done', note: id };
    for (const f of m.sets) this.state.flags[f] = true;
    if (m.heat) this.state.heat += m.heat;
    this._log(`${id} "${m.title}" complete`);
    if (id === MAIN_MISSIONS[MAIN_MISSIONS.length - 1].id) {
      this.state.finished = true;
      this._log('Ending: Dawn Over Sangarh');
      this._emit('finished', {});
      return;
    }
    this._advance();
  }

  /** Finish a side quest in the current free slot. options.stoleSeal (S4) raises heat. */
  completeSideQuest(id, options = {}) {
    this._assertPlaying();
    if (!this.isQuestAvailable(id)) throw new Error(`Side quest ${id} isn't available at ${this.current.label}`);
    this._finishQuest(id, options);
    this.state.slots[this.state.slot] = { status: 'quest', note: id };
    this._advance();
  }
  _finishQuest(id, options) {
    const q = SIDE_QUESTS.find((q) => q.id === id);
    this.state.sideQuests[id] = 'done';
    for (const f of q.sets) this.state.flags[f] = true;
    if (id === 'S4' && options.stoleSeal) this.state.heat += 1;
    this._log(`${id} "${q.title}" complete`);
  }

  /** Spend the current free slot doing nothing (rest at the loft). */
  skipSlot() {
    this._assertPlaying();
    if (!this.current.isFree) throw new Error(`${this.current.label} is a main mission slot and can't be skipped`);
    this.state.slots[this.state.slot] = { status: 'skipped', note: '' };
    this._log('Slot skipped');
    this._advance();
  }

  /**
   * A guard caught Azar. options.scripted = M2's planned capture (no cost, not counted).
   * Returns { lostSlot, wakeLine } (lostSlot is -1 when no free slot was left to lose).
   */
  caught(options = {}) {
    this._assertPlaying();
    const s = this.state;
    if (options.scripted) {
      if (this.currentMission?.id !== 'M2') throw new Error('Only M2 has a scripted capture');
      this._log('Scripted capture (M2)');
      return { lostSlot: -1, wakeLine: -1 };
    }
    s.timesCaught += 1;
    const wakeLine = (s.timesCaught - 1) % WAKE_LINES;
    // Each capture costs one free slot. In a free slot, the escape uses up that slot.
    // In a main mission, the mission waits and the next free slot is lost instead.
    let lostSlot;
    if (this.current.isFree) {
      lostSlot = s.slot;
      s.slots[lostSlot] = { status: 'caught', note: 'prison escape' };
    } else {
      const lost = CALENDAR.find((c) => c.index > s.slot && !c.main && s.slots[c.index].status === 'pending');
      lostSlot = lost ? lost.index : -1;
      if (lost) s.slots[lostSlot] = { status: 'lost', note: 'prison escape' };
    }
    s.inPrison = true;
    s.prison = { fromSlot: s.slot, lostSlot, wakeLine };
    this._log(`Caught (${s.timesCaught}). Escape costs ${lostSlot >= 0 ? slotLabel(lostSlot) : 'nothing (no free slot left)'}`);
    this._emit('caught', { ...s.prison, timesCaught: s.timesCaught });
    return { lostSlot, wakeLine };
  }

  /** Azar is out of the prison. options.rescueArif finishes S3 on the way out if it's unlocked. */
  escape(options = {}) {
    const s = this.state;
    if (!s.inPrison) throw new Error('Azar is not in prison');
    let freedArif = false;
    const s3 = SIDE_QUESTS.find((q) => q.prisonFinish);
    if (options.rescueArif && s3 && s.sideQuests[s3.id] !== 'done' && this._questUnlocked(s3, s.slot)) {
      this._finishQuest(s3.id, {});
      freedArif = true;
    }
    const { fromSlot } = s.prison;
    s.inPrison = false;
    s.prison = null;
    this._log(`Escaped the step-well prison${freedArif ? ' with Arif' : ''}`);
    this._emit('escaped', { freedArif });
    // A free slot ended with the capture: move on. A main mission waits to be played again.
    if (!CALENDAR[fromSlot].main) this._advance();
    return { freedArif };
  }

  _assertPlaying() {
    if (this.state.finished) throw new Error('The story is over');
    if (this.state.inPrison) throw new Error('Azar is in prison: call escape() first');
  }

  _advance() {
    const s = this.state;
    const next = CALENDAR.find((c) => c.index > s.slot && s.slots[c.index].status === 'pending');
    if (!next) throw new Error('No slots left, but M7 is not done'); // can't happen: M7 is the last slot
    const from = s.slot;
    s.slot = next.index;
    if (next.main) s.missions[next.main] = 'active';
    this._log(`Now ${slotLabel(next.index)}${next.main ? ` — ${next.main}` : ' (free)'}`);
    this._emit('slot', { from, to: next.index });
  }

  // ---------- saving ----------
  toJSON() { return structuredClone(this.state); }
  static fromJSON(data) {
    if (!data || data.version !== CAMPAIGN_VERSION) throw new Error(`Unsupported save version ${data?.version}`);
    const fresh = Campaign.freshState();
    if (!Array.isArray(data.slots) || data.slots.length !== fresh.slots.length) throw new Error('Save has the wrong calendar');
    // Fill in anything a newer build added (flags, quests) so old saves keep working.
    return new Campaign({
      ...fresh,
      ...data,
      flags: { ...fresh.flags, ...data.flags },
      missions: { ...fresh.missions, ...data.missions },
      sideQuests: { ...fresh.sideQuests, ...data.sideQuests },
      log: Array.isArray(data.log) ? data.log : [],
    });
  }
}
