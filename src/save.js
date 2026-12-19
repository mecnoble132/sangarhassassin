// Save / load for Rooftop Shade. One save slot in the browser (localStorage).
// Autosave runs whenever the time slot moves, when Azar is caught and when he escapes,
// so a capture can never be undone by reloading.

import { Campaign } from './campaign.js';

export const SAVE_KEY = 'rooftop-shade.save';

// A storage that only lives in memory (for tests, or if localStorage is blocked).
export function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

function defaultStorage() {
  try {
    const t = '__rs_test__';
    localStorage.setItem(t, '1');
    localStorage.removeItem(t);
    return localStorage;
  } catch {
    console.warn('localStorage is not available: saves will be lost when the page closes');
    return memoryStorage();
  }
}

export class SaveStore {
  constructor(storage = defaultStorage(), key = SAVE_KEY) {
    this.storage = storage;
    this.key = key;
  }

  save(campaign) {
    const data = { savedAt: new Date().toISOString(), campaign: campaign.toJSON() };
    this.storage.setItem(this.key, JSON.stringify(data));
    return data.savedAt;
  }

  hasSave() {
    return this.storage.getItem(this.key) !== null;
  }

  /** Returns { campaign, savedAt }, or null if there is no save. Throws if the save is broken. */
  load() {
    const raw = this.storage.getItem(this.key);
    if (raw === null) return null;
    const data = JSON.parse(raw);
    return { campaign: Campaign.fromJSON(data.campaign), savedAt: data.savedAt };
  }

  delete() {
    this.storage.removeItem(this.key);
  }

  /** Save automatically at each slot change, capture and escape. Returns a function to stop. */
  autosave(campaign) {
    const offs = ['slot', 'caught', 'escaped', 'finished'].map((t) => campaign.on(t, () => this.save(campaign)));
    return () => offs.forEach((off) => off());
  }
}
