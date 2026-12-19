// The city intro (Prologue, after the memory): the camera flies over Sangarh at night — the whole
// 600 m city in its country, the palace, the old step-well, the bazaar, the rooftops, the south gate — while the name of each
// place slides in at the side and a small map shows where you are. It ends by coming down over
// the caravan camp exactly into Azar's eyes, and the game begins. Space or Enter skips it.
//
//   const intro = new CityIntro(cityScene);
//   await intro.play();    // takes the camera (game.control) until it lands
import * as THREE from 'three';
import { clamp, lerp } from '../utils.js';

const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// Key views: camera position, what it looks at, the card shown while passing it, and how many
// seconds the flight to the next view takes. The last view is added at play() time: Azar's own
// eyes at the camp spawn. The city is about 600 m across (cityscape.js), the palace at its north end.
const SHOTS = [
  { pos: [-560, 300, 640], look: [0, 10, -240], dur: 7.5, title: true },
  { pos: [-250, 120, -330], look: [0, 50, -470], dur: 6.5, kicker: 'The hill', name: 'The Palace', text: 'Seat of the Badshah. In three days, the Weighing.', area: 'palace' },
  { pos: [150, 70, -150], look: [222, 0, -232], dur: 6, kicker: 'By the Sun Gate', name: 'The Old Step-well', text: 'Older than the palace. Nobody draws water here any more.', area: 'stepwell' },
  { pos: [44, 28, -84], look: [-4, 1, -122], dur: 5.5, kicker: 'South quarter', name: 'The Bazaar', text: 'Cloth, spice and gossip. Everyone sells something.', area: 'bazaar' },
  { pos: [-36, 24, 0], look: [0, 2, 20], dur: 5, kicker: 'By the south wall', name: 'The Rooftops', text: 'Flat roofs, planks and washing lines. The Shade’s road.', area: 'roofs' },
  { pos: [20, 17, 36], look: [0, 5, 54], dur: 5, kicker: 'City wall', name: 'The South Gate', text: 'Shut to walkers after dark.', area: 'gate' },
  { pos: [22, 15, 103], look: [2, 1.5, 82], dur: 5.6, kicker: 'Outside the walls', name: 'Caravan Camp', text: 'Night 0. Moonrise is close.', area: 'camp' },
];

/** Curve position (0…1, key view i at i/n) for a time: monotone cubic through the key times, easing in and out. */
function timeline(durs) {
  const T = [0]; for (const d of durs) T.push(T[T.length - 1] + d);
  const n = durs.length, U = T.map((_, i) => i / n);
  const sec = durs.map((d) => 1 / n / d);
  const m = U.map((_, i) => (i === 0 || i === n ? 0 : (sec[i - 1] + sec[i]) / 2));
  return {
    total: T[n],
    at(t) {
      if (t <= 0) return 0; if (t >= T[n]) return 1;
      let i = 0; while (t > T[i + 1]) i++;
      const h = durs[i], x = (t - T[i]) / h, x2 = x * x, x3 = x2 * x;
      return (2 * x3 - 3 * x2 + 1) * U[i] + (x3 - 2 * x2 + x) * h * m[i] + (-2 * x3 + 3 * x2) * U[i + 1] + (x3 - x2) * h * m[i + 1];
    },
  };
}

const CSS = `
.rs-cine { position: fixed; inset: 0; z-index: 46; pointer-events: none; font-family: Georgia, 'Times New Roman', serif; color: #f1e6d2; }
.rs-cine .bar { position: absolute; left: 0; right: 0; height: 0; background: #000; transition: height 1.2s ease; }
.rs-cine .bar.top { top: 0; } .rs-cine .bar.bot { bottom: 0; }
.rs-cine.on .bar { height: 9vh; }
.rs-cine .title { position: absolute; left: 0; right: 0; top: 36%; text-align: center; opacity: 0; transition: opacity 1.6s ease, letter-spacing 6s ease;
  letter-spacing: .35em; text-shadow: 0 2px 18px rgba(0,0,0,.9); }
.rs-cine .title.on { opacity: 1; letter-spacing: .55em; }
.rs-cine .title .t1 { font-size: clamp(42px, 7vw, 96px); color: #f6dcae; font-weight: normal; padding-left: .55em; }
.rs-cine .title .rule { width: min(360px, 40vw); height: 1px; margin: 14px auto; background: linear-gradient(90deg, transparent, #e0a24a, transparent); }
.rs-cine .title .t2 { font-size: clamp(13px, 1.2vw, 17px); letter-spacing: .3em; text-transform: uppercase; color: #cdb48c; }
.rs-cine .card { position: absolute; left: 5vw; top: 50%; transform: translate(-24px, -50%); opacity: 0; transition: opacity .9s ease, transform 1.1s ease;
  border-left: 2px solid #e0a24a; padding: 6px 0 8px 18px; max-width: min(420px, 60vw); text-shadow: 0 2px 10px rgba(0,0,0,.95); }
.rs-cine .card.on { opacity: 1; transform: translate(0, -50%); }
.rs-cine .card .k { font: 600 12px/1 system-ui, sans-serif; letter-spacing: .28em; text-transform: uppercase; color: #e0a24a; }
.rs-cine .card .n { font-size: clamp(30px, 3.6vw, 52px); margin: 8px 0 6px; color: #f6dcae; }
.rs-cine .card .d { font-style: italic; color: #d9c7aa; font-size: clamp(14px, 1.25vw, 18px); }
.rs-cine .map { position: absolute; right: 4vw; top: 50%; transform: translateY(-50%); height: min(32vh, 250px); opacity: 0; transition: opacity 1.2s ease;
  filter: drop-shadow(0 2px 8px rgba(0,0,0,.9)); }
.rs-cine.on .map.show { opacity: .92; }
.rs-cine .map .a { fill: rgba(224,162,74,.08); stroke: rgba(240,220,190,.45); stroke-width: 3; transition: fill .6s, stroke .6s; }
.rs-cine .map .a.hi { fill: rgba(224,162,74,.42); stroke: #e0a24a; }
.rs-cine .map text { fill: rgba(240,225,200,.8); font: 22px Georgia, serif; letter-spacing: .08em; }
.rs-cine .skip { position: absolute; right: 4vw; bottom: calc(9vh + 14px); font: 12px system-ui, sans-serif; letter-spacing: .12em; color: rgba(240,225,200,.55); opacity: 0; transition: opacity 1s; }
.rs-cine.on .skip { opacity: 1; }
body.rs-cinematic #hud, body.rs-cinematic .rs-obj, body.rs-cinematic .rs-belt, body.rs-cinematic .rs-belt-name { opacity: 0 !important; transition: opacity .6s; }
`;

// the map, in world metres: the 600 m walled city and the camp outside its south gate (north up)
const MAP_SVG = `
<svg class="map" viewBox="-340 -590 680 720" xmlns="http://www.w3.org/2000/svg">
  <rect x="-300" y="-548" width="600" height="600" fill="rgba(20,12,8,.35)" stroke="rgba(240,220,190,.75)" stroke-width="5"/>
  <line x1="0" y1="-392" x2="0" y2="-161" stroke="rgba(240,220,190,.3)" stroke-width="5" stroke-dasharray="12 10"/>
  <line x1="-300" y1="-300" x2="300" y2="-300" stroke="rgba(240,220,190,.22)" stroke-width="4" stroke-dasharray="12 10"/>
  <rect class="a" data-a="palace" x="-128" y="-540" width="256" height="142"/>
  <text x="0" y="-462" text-anchor="middle">PALACE</text>
  <rect class="a" data-a="stepwell" x="198" y="-252" width="48" height="40"/>
  <text x="222" y="-266" text-anchor="middle">STEP-WELL</text>
  <rect class="a" x="-222" y="-352" width="104" height="104"/>
  <rect class="a" data-a="bazaar" x="-30" y="-142" width="60" height="52"/>
  <text x="44" y="-108">BAZAAR</text>
  <rect class="a" data-a="roofs" x="-28" y="-10" width="56" height="50"/>
  <text x="38" y="22">ROOFTOPS</text>
  <rect class="a" data-a="gate" x="-12" y="42" width="24" height="18"/>
  <text x="20" y="74">GATE</text>
  <ellipse class="a" data-a="camp" cx="0" cy="88" rx="62" ry="30"/>
  <text x="0" y="132" text-anchor="middle">CAMP</text>
  <g class="me"><circle r="10" fill="#ffd08a"/><path d="M0 -9 L0 -34" stroke="#ffd08a" stroke-width="5"/></g>
</svg>`;

export class CityIntro {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    this.focus = new THREE.Vector3();   // where the city's chunks and shadows centre while flying
    this.active = false;
  }

  /** Fly the intro. Resolves when the camera is back in Azar's eyes (or it was skipped). */
  play() {
    const g = this.game, p = g.player, cam = g.camera;
    if (!document.getElementById('rs-cine-css')) {
      const st = document.createElement('style'); st.id = 'rs-cine-css'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    // the last view: exactly where the player's camera will be at the camp spawn
    p.updateCamera(0, g.clock.t);
    const endPos = cam.position.clone();
    const endLook = endPos.clone().add(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(16));
    const pts = SHOTS.map((s) => new THREE.Vector3(...s.pos)).concat(endPos);
    const looks = SHOTS.map((s) => new THREE.Vector3(...s.look)).concat(endLook);
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.lookCurve = new THREE.CatmullRomCurve3(looks, false, 'centripetal');
    this.endQ = cam.quaternion.clone();
    this.time = timeline(SHOTS.map((s) => s.dur));
    this.duration = this.time.total;
    this.t = 0; this.card = -1; this.skipping = false;
    this.fog0 = this.city.scene.fog.density;
    // a deeper near plane while flying high: no flicker between fields and plain far away
    this.near0 = cam.near; cam.near = 0.3; cam.updateProjectionMatrix();

    const el = this.el = document.createElement('div');
    el.className = 'rs-cine';
    el.innerHTML = `<div class="bar top"></div><div class="bar bot"></div>
      <div class="title"><div class="t1">SANGARH</div><div class="rule"></div><div class="t2">City of the Badshah &middot; three nights before the Weighing</div></div>
      <div class="card"><div class="k"></div><div class="n"></div><div class="d"></div></div>
      ${MAP_SVG}<div class="skip">SPACE &middot; SKIP</div>`;
    document.body.appendChild(el);
    document.body.classList.add('rs-cinematic');
    this.titleEl = el.querySelector('.title'); this.cardEl = el.querySelector('.card');
    this.mapEl = el.querySelector('.map'); this.meEl = el.querySelector('.me');
    requestAnimationFrame(() => { el.classList.add('on'); this.titleEl.classList.add('on'); });

    g.hands.root.visible = false;
    p.mouse.dx = p.mouse.dy = 0;
    g.control = this;
    this.active = true;
    this.stopMusic = g.audio.swell(this.duration + 2);
    this.place(0);
    return new Promise((resolve) => { this.resolve = resolve; });
  }

  /** Called by game.js every frame instead of the player's update. */
  update(dt) {
    const g = this.game, p = g.player;
    if (!this.skipping && (p.hit('Space') || p.hit('Enter'))) this.skip();
    p.pressed.clear();
    p.mouse.dx = p.mouse.dy = 0;
    this.t += dt;
    this.place(this.t);
    if (this.t >= this.duration && !this.skipping) this.finish();
  }

  place(t) {
    const cam = this.game.camera, u = this.time.at(t), s = u;
    const pos = this.curve.getPoint(u), look = this.lookCurve.getPoint(u);
    cam.position.copy(pos);
    cam.up.set(0, 1, 0);
    cam.lookAt(look);
    if (s > 0.96) cam.quaternion.slerp(this.endQ, smooth((s - 0.96) / 0.04));
    this.focus.set(pos.x, 0, pos.z);
    // thin the haze while high up so the whole city shows; back to normal near the ground
    this.city.scene.fog.density = lerp(this.fog0, 0.0007, smooth((pos.y - 6) / 110));
    // cards and the map
    // which key view the camera is nearest (by curve position, not by clock: the easing runs ahead)
    const at = u * SHOTS.length;
    const i = Math.min(SHOTS.length - 1, Math.floor(at + 0.35));
    if (i !== this.card) this.setCard(i);
    if (at > 0.7) this.titleEl.classList.remove('on');
    if (at > 0.55) this.mapEl.classList.add('show');
    const yaw = Math.atan2(-(look.x - pos.x), -(look.z - pos.z));
    this.meEl.setAttribute('transform', `translate(${pos.x.toFixed(1)} ${pos.z.toFixed(1)}) rotate(${(-yaw * 180 / Math.PI).toFixed(1)})`);
  }

  setCard(i) {
    this.card = i;
    const s = SHOTS[i], c = this.cardEl;
    for (const a of this.mapEl.querySelectorAll('.a')) a.classList.toggle('hi', a.dataset.a === s.area);
    c.classList.remove('on');
    if (s.title) return;
    clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => {
      c.querySelector('.k').textContent = s.kicker;
      c.querySelector('.n').textContent = s.name;
      c.querySelector('.d').textContent = s.text;
      c.classList.add('on');
    }, 450);
  }

  skip() {
    this.skipping = true;
    this.stopMusic?.(0.6);
    this.game.fadeThen(() => this.finish());
  }

  finish() {
    if (!this.active) return;
    this.active = false;
    const g = this.game, p = g.player;
    if (!this.skipping) this.stopMusic?.(2.5);
    clearTimeout(this.cardTimer);
    this.city.scene.fog.density = this.fog0;
    g.camera.near = this.near0; g.camera.updateProjectionMatrix();
    g.control = null;
    g.hands.root.visible = true;
    p.pressed.clear(); p.mouse.dx = p.mouse.dy = 0;
    p.updateCamera(0, g.clock.t);
    document.body.classList.remove('rs-cinematic');
    this.el.classList.remove('on');
    this.titleEl.classList.remove('on'); this.cardEl.classList.remove('on'); this.mapEl.classList.remove('show');
    setTimeout(() => this.el.remove(), 1300);
    this.resolve?.();
  }
}
