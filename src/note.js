// The reading screen for Rooftop Shade: a written page Azar picks up fills the screen (STORY.md M1,
// Mir Bakhsh's list). The game pauses while it is open (game.js readNote); E, Enter or Space puts it
// away. The page text is in src/data/dialogue.js NOTES.

import { NOTES } from './data/dialogue.js';

const CSS = `
.rs-read { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center;
  background: radial-gradient(ellipse at center, rgba(10,7,4,.55), rgba(5,3,2,.88)); opacity: 0; pointer-events: none;
  transition: opacity .35s ease; }
.rs-read.on { opacity: 1; }
.rs-read .page { position: relative; width: min(470px, 82vw); padding: 34px 40px 30px; transform: rotate(-1.6deg) translateY(14px) scale(.97);
  transition: transform .45s cubic-bezier(.2,.8,.25,1);
  background: radial-gradient(ellipse at 30% 20%, #f1e4c4, #e2cfa3 60%, #c9b07e);
  box-shadow: 0 18px 50px rgba(0,0,0,.65), inset 0 0 40px rgba(120,80,30,.35);
  color: #3a2614; font: 400 clamp(17px, 1.5vw, 21px)/1.55 'Segoe Script', 'Bradley Hand', 'Lucida Handwriting', 'Comic Sans MS', cursive; }
.rs-read.on .page { transform: rotate(-1.6deg) translateY(0) scale(1); }
.rs-read .page::before { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: rgba(90,60,30,.18); } /* the fold */
.rs-read .ttl { font-size: .85em; opacity: .75; margin-bottom: 12px; border-bottom: 1px solid rgba(80,50,20,.3); padding-bottom: 6px; }
.rs-read .ln { margin: 3px 0; }
.rs-read .ln::before { content: '— '; opacity: .5; }
.rs-read s { text-decoration-thickness: 2px; text-decoration-color: rgba(60,30,10,.8); opacity: .7; }
.rs-read .key { margin-top: 16px; padding: 10px 14px; border: 2.5px solid rgba(150,30,20,.75); border-radius: 46% 54% 48% 52% / 55% 45% 55% 45%;
  color: #2a1608; font-weight: 700; }
.rs-read .key::before { content: none; }
.rs-read .hint { position: absolute; left: 0; right: 0; bottom: 7vh; text-align: center; color: rgba(240,225,200,.75);
  font: 13px system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; }
.rs-read .hint b { display: inline-block; padding: 2px 7px; margin-right: 6px; border: 1px solid rgba(240,225,200,.5); border-radius: 4px; }
`;

export class NoteView {
  constructor(notes = NOTES) {
    this.notes = notes;
    if (!document.getElementById('rs-read-css')) {
      const s = document.createElement('style'); s.id = 'rs-read-css'; s.textContent = CSS; document.head.append(s);
    }
    this.el = document.createElement('div');
    this.el.className = 'rs-read';
    this.el.innerHTML = '<div class="page"></div><div class="hint"><b>E</b>Put it away</div>';
    this.page = this.el.querySelector('.page');
    document.body.append(this.el);
    this.isOpen = false;
    this._resolve = null;
    this._openedAt = 0;
  }

  /** Show a page. Resolves when the player puts it away. */
  open(id) {
    const n = this.notes[id];
    if (!n) throw new Error(`Unknown note "${id}"`);
    this.page.replaceChildren();
    const ttl = document.createElement('div'); ttl.className = 'ttl'; ttl.textContent = n.title;
    this.page.append(ttl);
    for (const l of n.lines) {
      const d = document.createElement('div');
      d.className = l.key ? 'ln key' : 'ln';
      const parts = l.parts ?? [{ t: l.t, struck: l.struck }];
      for (const p of parts) {
        const e = document.createElement(p.struck ? 's' : 'span');
        e.textContent = p.t;
        d.append(e);
      }
      this.page.append(d);
    }
    this.isOpen = true;
    this._openedAt = performance.now();
    this.el.classList.add('on');
    return new Promise((res) => { this._resolve = res; });
  }

  /** Put it away (ignored for the first moment, so the pick-up key press doesn't close it at once). */
  close() {
    if (!this.isOpen || performance.now() - this._openedAt < 600) return false;
    this.isOpen = false;
    this.el.classList.remove('on');
    const r = this._resolve; this._resolve = null;
    r?.();
    return true;
  }
}
