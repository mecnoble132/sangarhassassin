// The opening memory (STORY.md, Prologue): Azar as a child, his father Daud leaving for the king's
// door, the door sealed behind the builders. Painted on a 2D canvas over the game as faded, inked
// pictures in sepia, one picture per line of 'prologue.memory', cross-fading as the lines change.
// It looks remembered on purpose: soft, grainy, warm, not the sharp 3D world of the present.
//
//   const reel = new MemoryReel(game);
//   await reel.play();          // plays the conversation with its pictures; resolves on black
//   game.frame() calls reel.update(dt) while it is open (so pausing the game pauses it too)
import { clamp, lerp, mulberry32 } from './utils.js';

const W = 960, H = 540;          // painted at a low resolution and scaled up: softer, and cheap
const FADE = 1.3;                // seconds to cross-fade from one picture to the next
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

const CSS = `
.rs-memory { position: fixed; inset: 0; width: 100vw; height: 100vh; z-index: 48; pointer-events: none;
  object-fit: cover; background: #000; opacity: 0; transition: opacity .9s ease; }
.rs-memory.on { opacity: 1; }
`;

// colours: burnt paper and ink
const INK = '#120b07';

export class MemoryReel {
  constructor(game) {
    this.game = game;
    if (!document.getElementById('rs-memory-css')) {
      const st = document.createElement('style'); st.id = 'rs-memory-css'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    const c = this.canvas = document.createElement('canvas');
    c.width = W; c.height = H; c.className = 'rs-memory';
    this.ctx = c.getContext('2d');
    this.grain = makeGrain(256);
    this.rnd = mulberry32(7);
    this.motes = Array.from({ length: 40 }, () => ({ x: this.rnd(), y: this.rnd(), s: 0.5 + this.rnd() * 1.5, v: 0.2 + this.rnd() }));
    this.t = 0;
    this.panel = -1; this.prev = -1; this.since = 0; this.prevSince = 0;
    this.endFade = -1;
    this.drops = { next: 0.6 };
    this.cues = new Set();
  }

  /** Play 'prologue.memory' with its pictures. Resolves once everything is black again. */
  play() {
    const g = this.game;
    document.body.appendChild(this.canvas);
    requestAnimationFrame(() => this.canvas.classList.add('on'));
    g.memory = this;
    const off = g.dialogue.on('line', ({ id, index }) => { if (id === 'prologue.memory') this.show(index); });
    this.draw();
    return g.dialogue.play('prologue.memory').then(() => new Promise((resolve) => {
      off();
      this.endFade = 0;
      this.onDone = () => {
        this.canvas.remove();
        if (g.memory === this) g.memory = null;
        resolve();
      };
    }));
  }

  show(i) {
    if (i === this.panel) return;
    this.prev = this.panel; this.prevSince = this.since;
    this.panel = i; this.since = 0;
  }

  update(dt) {
    this.t += dt; this.since += dt; this.prevSince += dt;
    this.sounds(dt);
    if (this.endFade >= 0) {
      this.endFade += dt;
      if (this.endFade > 1.2 && this.onDone) { const d = this.onDone; this.onDone = null; d(); return; }
    }
    this.draw();
  }

  // sounds that belong to the pictures (the subtitles describe them; here you hear them too)
  sounds(dt) {
    const a = this.game.audio;
    if (this.panel <= 1 && this.panel >= 0) {
      this.drops.next -= dt;
      if (this.drops.next <= 0) { this.drops.next = 1.4 + this.rnd() * 0.9; this.dropAt = this.t; a.drip(this.panel === 0 ? 0.16 : 0.07); }
    }
    if (this.panel === 3 && !this.cues.has('door')) { this.cues.add('door'); a.stoneDoor(2.4); }
    if (this.panel === 3 && this.since > 2.45 && !this.cues.has('water')) { this.cues.add('water'); a.waterRush(3.4); }
  }

  // ------------------------------------------------------------------ painting
  draw() {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const fadeIn = smooth(this.since / FADE);
    if (this.prev >= 0 && fadeIn < 1) this.paint(this.prev, this.prevSince, 1);
    if (this.panel >= 0) this.paint(this.panel, this.since, this.prev >= 0 ? fadeIn : smooth(this.since / 2));
    // film: grain, flicker, vignette, then the final fade to black
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.09;
    ctx.globalCompositeOperation = 'overlay';
    const ox = Math.floor(this.rnd() * 256), oy = Math.floor(this.rnd() * 256);
    ctx.fillStyle = ctx.createPattern(this.grain, 'repeat');
    ctx.translate(-ox, -oy); ctx.fillRect(ox, oy, W, H); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.85);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    const flick = 0.04 + 0.04 * Math.sin(this.t * 17.3) * Math.sin(this.t * 5.1);
    ctx.fillStyle = `rgba(0,0,0,${flick})`; ctx.fillRect(0, 0, W, H);
    if (this.endFade >= 0) { ctx.fillStyle = `rgba(0,0,0,${smooth(this.endFade / 1.0)})`; ctx.fillRect(0, 0, W, H); }
  }

  paint(i, k, alpha) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    // draw into the canvas with alpha: paint each picture onto an opaque base first
    if (i === 0) this.pDrip(k);
    else if (i === 1) this.pDoorway(k);
    else if (i === 2) this.pPalace(k);
    else this.pSealed(k);
    ctx.restore();
  }

  // 0 · "Water dripping." Darkness, one drop of light falling into a still pool.
  pDrip(k) {
    const ctx = this.ctx;
    ctx.fillStyle = '#0a0705'; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W / 2, H * 0.62, 10, W / 2, H * 0.62, 300);
    glow.addColorStop(0, 'rgba(120,88,58,0.38)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    // the pool
    ctx.fillStyle = 'rgba(60,44,30,0.55)';
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.7, 260, 34, 0, 0, Math.PI * 2); ctx.fill();
    // the falling drop and the rings it leaves (in step with drip() sounds)
    const since = this.t - (this.dropAt ?? -10);
    const period = 1.4;
    const fall = clamp(1 - (this.drops.next / period), 0, 1);
    ctx.fillStyle = 'rgba(232,206,160,0.85)';
    ctx.beginPath(); ctx.ellipse(W / 2, lerp(H * 0.1, H * 0.69, fall * fall), 2.2, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    for (let r = 0; r < 3; r++) {
      const s = since - r * 0.22;
      if (s < 0 || s > 2.2) continue;
      ctx.strokeStyle = `rgba(232,206,160,${0.5 * (1 - s / 2.2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.7, 12 + s * 110, 2 + s * 14, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // a dark stone arch above, half seen
    ctx.strokeStyle = 'rgba(70,52,36,0.5)'; ctx.lineWidth = 26;
    ctx.beginPath(); ctx.arc(W / 2, H * 0.72, 380 + k * 4, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  }

  // 1 · "Abba, when will you come home?" A lamplit doorway at dusk; the father kneels to the child.
  pDoorway(k) {
    const ctx = this.ctx;
    const z = 1 + k * 0.012;           // slow push in
    ctx.translate(W * 0.55, H * 0.62); ctx.scale(z, z); ctx.translate(-W * 0.55, -H * 0.62);
    // dusk sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#3a2418'); sky.addColorStop(0.55, '#b0703a'); sky.addColorStop(0.8, '#e0a560'); sky.addColorStop(1, '#6a4428');
    ctx.fillStyle = sky; ctx.fillRect(-40, -40, W + 80, H + 80);
    // far rooftops
    ctx.fillStyle = 'rgba(70,40,24,0.75)';
    roofline(ctx, 0, H * 0.66, W, 7, 30, 70, 11);
    // the house wall and its doorway (right)
    ctx.fillStyle = '#2a1a10'; ctx.fillRect(W * 0.5, H * 0.12, W * 0.6, H);
    const dx = W * 0.62, dw = 140, dtop = H * 0.3, dbot = H * 0.84;
    const lamp = ctx.createRadialGradient(dx + dw / 2, dtop + 120, 10, dx + dw / 2, dtop + 120, 220);
    lamp.addColorStop(0, '#ffdca0'); lamp.addColorStop(0.5, '#d48a42'); lamp.addColorStop(1, '#5a3018');
    ctx.fillStyle = lamp;
    archPath(ctx, dx, dtop, dw, dbot - dtop); ctx.fill();
    // warm light spilling out on the ground
    const spill = ctx.createRadialGradient(dx + dw / 2, dbot, 10, dx + dw / 2, dbot, 330);
    spill.addColorStop(0, 'rgba(255,200,130,0.55)'); spill.addColorStop(1, 'rgba(255,200,130,0)');
    // ground
    ctx.fillStyle = '#1a100a'; ctx.fillRect(-40, dbot, W + 80, H);
    ctx.fillStyle = spill; ctx.fillRect(0, dbot, W, H - dbot);
    // dust in the lamplight
    for (const m of this.motes) {
      const x = dx - 60 + m.x * (dw + 120), y = dtop + ((m.y + this.t * 0.02 * m.v) % 1) * (dbot - dtop);
      ctx.fillStyle = `rgba(255,220,170,${0.25 + 0.2 * Math.sin(this.t * m.v + m.x * 9)})`;
      ctx.fillRect(x, y, m.s, m.s);
    }
    // the father kneels in the doorway, his tool bag on his back; the child reaches up to him
    const breathe = Math.sin(this.t * 1.6) * 0.006;
    kneelingMan(ctx, dx + 40, dbot, 150, breathe, Math.sin(this.t * 0.9) * 0.03);
    child(ctx, dx - 70, dbot, 112, Math.sin(this.t * 1.2 + 1) * 0.02);
    // the door frame edge, dark, in front
    ctx.fillStyle = INK; ctx.fillRect(W * 0.9, 0, W * 0.2, H);
  }

  // 2 · "When the king's door is finished…" The palace on its hill, scaffolding on one tower; a small
  //     figure walks up the road towards it while the child watches from the doorway.
  pPalace(k) {
    const ctx = this.ctx;
    const pan = -k * 6;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#2e1c14'); sky.addColorStop(0.5, '#a0582c'); sky.addColorStop(0.72, '#eaa858'); sky.addColorStop(1, '#5a3420');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    // the low sun behind the palace
    const sun = ctx.createRadialGradient(W * 0.56 + pan * 0.3, H * 0.5, 6, W * 0.56 + pan * 0.3, H * 0.5, 260);
    sun.addColorStop(0, 'rgba(255,236,190,0.95)'); sun.addColorStop(0.12, 'rgba(255,200,120,0.6)'); sun.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
    // birds
    ctx.strokeStyle = 'rgba(30,18,12,0.7)'; ctx.lineWidth = 1.5;
    for (let b = 0; b < 5; b++) {
      const bx = ((b * 173 + this.t * (14 + b * 3)) % (W + 100)) - 50, by = H * 0.18 + b * 17 + Math.sin(this.t + b) * 6;
      const f = Math.sin(this.t * 7 + b) * 3;
      ctx.beginPath(); ctx.moveTo(bx - 6, by - f); ctx.quadraticCurveTo(bx - 2, by - 3, bx, by); ctx.quadraticCurveTo(bx + 2, by - 3, bx + 6, by - f); ctx.stroke();
    }
    ctx.save(); ctx.translate(pan * 0.5, 0);
    // the hill
    ctx.fillStyle = '#4a2a1a';
    ctx.beginPath(); ctx.moveTo(-50, H * 0.78);
    ctx.bezierCurveTo(W * 0.25, H * 0.7, W * 0.38, H * 0.56, W * 0.56, H * 0.55);
    ctx.bezierCurveTo(W * 0.74, H * 0.56, W * 0.86, H * 0.7, W + 60, H * 0.74);
    ctx.lineTo(W + 60, H); ctx.lineTo(-50, H); ctx.fill();
    // the palace: terraces, towers, three domes
    ctx.fillStyle = '#2c1810';
    const px = W * 0.56, py = H * 0.555;
    ctx.fillRect(px - 150, py - 34, 300, 36);
    ctx.fillRect(px - 100, py - 70, 200, 40);
    ctx.fillRect(px - 52, py - 112, 104, 46);
    for (const [x, r] of [[0, 40], [-74, 22], [74, 22]]) {
      const top = x === 0 ? py - 112 : py - 70;
      ctx.beginPath(); ctx.ellipse(px + x, top, r, r * 1.15, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(px + x - 1.5, top - r * 1.15 - 12, 3, 14);
    }
    for (const sx of [-1, 1]) {
      ctx.fillRect(px + sx * 132 - 9, py - 120, 18, 90);
      ctx.beginPath(); ctx.ellipse(px + sx * 132, py - 120, 12, 14, 0, Math.PI, 0); ctx.fill();
    }
    // scaffolding round the left tower: the king's door is still being built
    ctx.strokeStyle = 'rgba(44,24,16,0.9)'; ctx.lineWidth = 1.6;
    const sx0 = px - 160, sy0 = py - 132;
    for (let i = 0; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(sx0 + i * 18, sy0 - 4); ctx.lineTo(sx0 + i * 18, py - 30); ctx.stroke(); }
    for (let j = 0; j <= 5; j++) { ctx.beginPath(); ctx.moveTo(sx0 - 4, sy0 + j * 18); ctx.lineTo(sx0 + 58, sy0 + j * 18); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(sx0, sy0 + 90); ctx.lineTo(sx0 + 54, sy0); ctx.stroke();
    // the road winding up the hill, with Daud walking up it
    ctx.strokeStyle = 'rgba(200,140,80,0.35)'; ctx.lineWidth = 7;
    const road = [[W * 0.12, H * 0.98], [W * 0.3, H * 0.84], [W * 0.22, H * 0.76], [W * 0.42, H * 0.66], [px - 40, py + 4]];
    ctx.beginPath(); ctx.moveTo(...road[0]);
    for (let i = 1; i < road.length; i++) ctx.lineTo(...road[i]);
    ctx.stroke();
    const u = clamp(0.18 + k * 0.035, 0, 0.95);
    const [wx, wy, ws] = along(road, u);
    walkingMan(ctx, wx, wy, 34 * ws, this.t);
    ctx.restore();
    // foreground: the doorway edge and the child watching him go
    ctx.fillStyle = INK;
    ctx.fillRect(0, 0, W * 0.12, H);
    ctx.beginPath(); ctx.moveTo(W * 0.12, 0); ctx.lineTo(W * 0.2, 0); ctx.quadraticCurveTo(W * 0.13, H * 0.1, W * 0.12, H * 0.3); ctx.fill();
    ctx.fillRect(0, H * 0.94, W, H * 0.1);
    child(ctx, W * 0.16, H * 0.95, 150, Math.sin(this.t * 1.1) * 0.015, true);
  }

  // 3 · "A heavy stone door grinding shut. Water rushing. Silence." A passage under the palace; the
  //     slab slides across the light at its end, then the water comes.
  pSealed(k) {
    const ctx = this.ctx;
    const shut = smooth(k / 2.4);                 // the slab closes over 2.4 s
    const shake = k > 2.35 && k < 2.9 ? (this.rnd() - 0.5) * 10 * (1 - (k - 2.35) / 0.55) : 0;
    ctx.translate(shake, shake * 0.6);
    ctx.fillStyle = '#080504'; ctx.fillRect(-20, -20, W + 40, H + 40);
    // the passage: walls converging on the doorway
    const cx = W / 2, cy = H * 0.5, dw = 120, dh = 210;
    const light = 1 - shut;
    const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 420);
    glow.addColorStop(0, `rgba(230,180,110,${0.55 * light + 0.04})`); glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = `rgba(150,105,65,${0.25 * light + 0.05})`; ctx.lineWidth = 2;
    for (const [x0, y0, x1, y1] of [[0, 0, cx - dw / 2, cy - dh / 2], [W, 0, cx + dw / 2, cy - dh / 2], [0, H, cx - dw / 2, cy + dh / 2], [W, H, cx + dw / 2, cy + dh / 2]]) {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    // stone courses on the walls
    for (let i = 1; i < 7; i++) {
      const f = i / 7;
      ctx.beginPath(); ctx.moveTo(lerp(0, cx - dw / 2, f), lerp(0, cy - dh / 2, f)); ctx.lineTo(lerp(0, cx - dw / 2, f), lerp(H, cy + dh / 2, f)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(lerp(W, cx + dw / 2, f), lerp(0, cy - dh / 2, f)); ctx.lineTo(lerp(W, cx + dw / 2, f), lerp(H, cy + dh / 2, f)); ctx.stroke();
    }
    // the bright doorway and the slab sliding across it
    const open = dw * (1 - shut);
    if (open > 0.5) {
      ctx.fillStyle = '#ffe2b0';
      ctx.fillRect(cx - dw / 2, cy - dh / 2, open, dh);
      // builders seen against the light, one turning back
      if (open > 30) {
        ctx.save(); ctx.beginPath(); ctx.rect(cx - dw / 2, cy - dh / 2, open, dh); ctx.clip();
        ctx.fillStyle = 'rgba(40,22,12,0.85)';
        standingMan(ctx, cx - 20, cy + dh / 2, 120);
        standingMan(ctx, cx + 22, cy + dh / 2, 104);
        ctx.restore();
      }
      // light beam on the floor
      ctx.fillStyle = `rgba(255,214,150,${0.18 * light})`;
      ctx.beginPath(); ctx.moveTo(cx - dw / 2, cy + dh / 2); ctx.lineTo(cx - dw / 2 + open, cy + dh / 2);
      ctx.lineTo(cx - dw / 2 + open * 3.2, H); ctx.lineTo(cx - dw * 1.6, H); ctx.fill();
    }
    ctx.fillStyle = '#1c120c';
    ctx.fillRect(cx - dw / 2 + open, cy - dh / 2 - 4, dw - open + 6, dh + 8);
    // dust shaken loose when it lands
    if (k > 2.3) {
      const d = k - 2.3;
      for (const m of this.motes) {
        const x = cx + (m.x - 0.5) * 520, y = cy - dh / 2 - 20 + d * d * 90 * m.v + m.y * 30;
        ctx.fillStyle = `rgba(160,120,80,${Math.max(0, 0.5 - d * 0.18)})`;
        ctx.fillRect(x, y, m.s * 1.5, m.s * 1.5);
      }
    }
    // the water: rising from the bottom, grey-blue, then everything goes black
    if (k > 2.5) {
      const w = smooth((k - 2.5) / 2.6);
      const top = lerp(H + 10, -30, w);
      ctx.fillStyle = 'rgba(26,34,38,0.92)';
      ctx.beginPath(); ctx.moveTo(-20, H + 20);
      for (let x = -20; x <= W + 20; x += 24) ctx.lineTo(x, top + Math.sin(x * 0.025 + this.t * 3) * 8 + Math.sin(x * 0.07 - this.t * 5) * 3);
      ctx.lineTo(W + 20, H + 20); ctx.fill();
      ctx.strokeStyle = 'rgba(150,170,170,0.25)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 24) ctx.lineTo(x, top + Math.sin(x * 0.025 + this.t * 3) * 8 + Math.sin(x * 0.07 - this.t * 5) * 3);
      ctx.stroke();
    }
    if (k > 4.6) { ctx.fillStyle = `rgba(0,0,0,${smooth((k - 4.6) / 1.2)})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
  }
}

// ------------------------------------------------------------------ ink figures and shapes
// All figures stand on (x, y) (the feet), h is their full height in pixels.

function limb(ctx, pts, w) {
  ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

/** A man kneeling on one knee, facing left, a tool bag on his back, one hand reaching out. */
function kneelingMan(ctx, x, y, h, breathe = 0, reach = 0) {
  const s = h / 1.75;
  const P = (u, v) => [x + u * s, y - v * s];
  ctx.save();
  ctx.fillStyle = INK; ctx.strokeStyle = INK;
  // back leg: knee on the ground, foot behind
  limb(ctx, [P(0.05, 0.58), P(0.2, 0.06), P(0.58, 0.05)], 0.15 * s);
  // front leg: knee up
  limb(ctx, [P(-0.02, 0.6), P(-0.4, 0.58), P(-0.42, 0.04)], 0.15 * s);
  ctx.beginPath(); ctx.ellipse(...P(-0.47, 0.03), 0.12 * s, 0.045 * s, 0, 0, Math.PI * 2); ctx.fill();
  // kurta over the hips
  ctx.beginPath(); ctx.moveTo(...P(-0.14, 1.08 + breathe)); ctx.lineTo(...P(0.16, 1.08 + breathe));
  ctx.lineTo(...P(0.26, 0.45)); ctx.lineTo(...P(-0.3, 0.47)); ctx.fill();
  // torso leaning forward
  limb(ctx, [P(0.04, 0.62), P(-0.04, 1.12 + breathe)], 0.32 * s);
  // tool bag on the back with its strap
  ctx.fillRect(...P(0.12, 1.08), 0.2 * s, 0.32 * s);
  limb(ctx, [P(0.18, 1.06), P(-0.12, 0.74)], 0.03 * s);
  // arms: one on his knee, one reaching to the child
  limb(ctx, [P(-0.12, 1.08), P(-0.36, 0.82), P(-0.4, 0.66)], 0.09 * s);
  limb(ctx, [P(-0.06, 1.1), P(-0.36, 1.0 + reach), P(-0.62, 0.98 + reach)], 0.09 * s);
  // head and turban
  ctx.beginPath(); ctx.arc(...P(-0.1, 1.28 + breathe), 0.11 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(...P(-0.08, 1.37 + breathe), 0.135 * s, 0.085 * s, -0.15, 0, Math.PI * 2); ctx.fill();
  // nose and beard so the profile reads
  ctx.beginPath(); ctx.moveTo(...P(-0.2, 1.3 + breathe)); ctx.lineTo(...P(-0.25, 1.25 + breathe)); ctx.lineTo(...P(-0.19, 1.22 + breathe)); ctx.fill();
  ctx.beginPath(); ctx.ellipse(...P(-0.15, 1.17 + breathe), 0.07 * s, 0.06 * s, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A small child standing, facing right (or watching, arms down), reaching up. */
function child(ctx, x, y, h, sway = 0, watching = false) {
  const s = h / 1.1;
  const P = (u, v) => [x + (u + sway * v) * s, y - v * s];
  ctx.save();
  ctx.fillStyle = INK; ctx.strokeStyle = INK;
  limb(ctx, [P(-0.05, 0.5), P(-0.06, 0.03)], 0.09 * s);
  limb(ctx, [P(0.06, 0.5), P(0.08, 0.03)], 0.09 * s);
  ctx.beginPath(); ctx.moveTo(...P(-0.11, 0.82)); ctx.lineTo(...P(0.11, 0.82)); ctx.lineTo(...P(0.17, 0.36)); ctx.lineTo(...P(-0.17, 0.36)); ctx.fill();
  if (watching) {
    limb(ctx, [P(-0.1, 0.78), P(-0.16, 0.52)], 0.07 * s);
    limb(ctx, [P(0.1, 0.78), P(0.2, 0.6), P(0.26, 0.7)], 0.07 * s); // hand on the door frame
  } else {
    limb(ctx, [P(-0.08, 0.78), P(-0.14, 0.52)], 0.07 * s);
    limb(ctx, [P(0.08, 0.78), P(0.24, 0.84), P(0.36, 0.95)], 0.07 * s);
  }
  ctx.beginPath(); ctx.arc(...P(0.01, 0.94), 0.12 * s, 0, Math.PI * 2); ctx.fill();
  // a tuft of hair
  ctx.beginPath(); ctx.ellipse(...P(-0.02, 1.03), 0.1 * s, 0.05 * s, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A man walking away (seen from the side), a bag on his back: tiny, far up the road. */
function walkingMan(ctx, x, y, h, t) {
  const s = h / 1.75;
  const P = (u, v) => [x + u * s, y - v * s];
  const sw = Math.sin(t * 5) * 0.18;
  ctx.save(); ctx.fillStyle = INK; ctx.strokeStyle = INK;
  limb(ctx, [P(0, 0.85), P(sw, 0.02)], 0.13 * s);
  limb(ctx, [P(0, 0.85), P(-sw, 0.02)], 0.13 * s);
  limb(ctx, [P(0, 0.8), P(0.02, 1.45)], 0.3 * s);
  ctx.fillRect(...P(-0.2, 1.42), 0.16 * s, 0.34 * s);
  ctx.beginPath(); ctx.arc(...P(0.03, 1.6), 0.11 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** A plain standing man, facing the viewer. */
function standingMan(ctx, x, y, h) {
  const s = h / 1.75;
  const P = (u, v) => [x + u * s, y - v * s];
  ctx.save(); ctx.strokeStyle = ctx.fillStyle;
  limb(ctx, [P(-0.08, 0.85), P(-0.1, 0.02)], 0.13 * s);
  limb(ctx, [P(0.08, 0.85), P(0.1, 0.02)], 0.13 * s);
  limb(ctx, [P(0, 0.82), P(0, 1.42)], 0.36 * s);
  limb(ctx, [P(-0.17, 1.38), P(-0.25, 0.85)], 0.09 * s);
  limb(ctx, [P(0.17, 1.38), P(0.25, 0.85)], 0.09 * s);
  ctx.beginPath(); ctx.arc(...P(0, 1.6), 0.12 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** An arched doorway path (pointed Mughal arch). */
function archPath(ctx, x, top, w, h) {
  const spring = top + w * 0.55;
  ctx.beginPath();
  ctx.moveTo(x, top + h); ctx.lineTo(x, spring);
  ctx.quadraticCurveTo(x, top + w * 0.12, x + w / 2, top);
  ctx.quadraticCurveTo(x + w, top + w * 0.12, x + w, spring);
  ctx.lineTo(x + w, top + h); ctx.closePath();
}

/** A row of flat roofs with the odd small dome, for the skyline. */
function roofline(ctx, x0, base, x1, seed, minH, maxH, n) {
  const r = mulberry32(seed);
  ctx.beginPath(); ctx.moveTo(x0, base + 200);
  let x = x0;
  while (x < x1) {
    const w = (x1 - x0) / n * (0.6 + r() * 0.8), hh = minH + r() * (maxH - minH);
    ctx.lineTo(x, base - hh); ctx.lineTo(x + w, base - hh);
    if (r() < 0.3) { ctx.lineTo(x + w * 0.5 + 12, base - hh); ctx.arc(x + w * 0.5, base - hh, 12, 0, Math.PI, true); }
    x += w;
  }
  ctx.lineTo(x1, base + 200); ctx.fill();
}

/** A point part-way along a polyline, with a size factor (smaller further up the hill). */
function along(pts, u) {
  const lens = []; let total = 0;
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lens.push(l); total += l; }
  let d = u * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) { const f = d / lens[i]; return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f), lerp(1.6, 0.5, u)]; }
    d -= lens[i];
  }
  const p = pts[pts.length - 1];
  return [p[0], p[1], 0.5];
}

function makeGrain(n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d'), img = x.createImageData(n, n), r = mulberry32(19);
  for (let i = 0; i < n * n; i++) { const v = 90 + r() * 120; img.data.set([v, v * 0.92, v * 0.8, 255], i * 4); }
  x.putImageData(img, 0, 0);
  return c;
}
