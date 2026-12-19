// The bazaar's life (AAA-ROADMAP.md section I): wayside shrines at the lane bends, sun shafts in the cloth
// lane, and two things that happen while the bazaar is quiet, both of them tools for the player:
//   the cart      a man pushes a high load up the cloth lane and stops half way for 8 s: a wall that moves,
//                 solid and too tall to see over.
//   the tea call  the tea seller calls, and shoppers in the chowk walk over to the stall and stand about:
//                 fewer eyes elsewhere for a while.
// Neither happens during Mir Bakhsh's tail, a hunt, high alert or a capture.
import * as THREE from 'three';
import { xf, box, lathe } from '../world.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Builder } from '../world.js';
import { CollisionWorld } from '../collision.js';
import { Npc } from '../people.js';
import { getRecipe } from '../data/lighting.js';
import { archPanel, bar, matka, sack } from './dressing.js';
import { addLamp } from './night-lamps.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ shrines

/** A small niche shrine against a wall at (x, z), the wall facing nz (±1): an arch, a daubed stone, marigolds, a lamp. */
export function shrine(city, gb, x, z, nz) {
  const at = (out) => z + nz * out;
  const ry = nz > 0 ? 0 : Math.PI;
  gb.B.add('buff', box(0.82, 0.09, 0.26).translate(x, 0.98, at(0.13)));
  gb.B.add('dark', box(0.56, 0.62, 0.02).translate(x, 1.33, at(0.01)));
  for (const s of [-1, 1]) gb.B.add('buff', box(0.09, 0.62, 0.14).translate(x + s * 0.32, 1.33, at(0.07)));
  gb.B.add('buff', xf(archPanel(0.56, 1.42, 0.18, 1.7, { cusps: 5, cusp: 0.05, depth: 0.1 }), { x, y: 0, z: at(0.08), ry }));
  gb.B.add('buff', box(0.9, 0.07, 0.24).translate(x, 1.73, at(0.12)));
  gb.B.add('brass', lathe([[0.05, 0], [0.08, 0.06], [0.02, 0.12], [0.005, 0.24]], 8).translate(x, 1.76, at(0.12)), 'keep');
  // the stone, red with vermilion, and marigolds round its foot
  gb.B.add('clay', new THREE.SphereGeometry(0.11, 10, 8).scale(1, 1.4, 0.7).translate(x, 1.15, at(0.09)));
  for (let i = 0; i < 9; i++) gb.B.add('turmeric', new THREE.SphereGeometry(0.028, 6, 4).translate(x - 0.2 + i * 0.05, 1.045, at(0.2 + Math.sin(i * 2.1) * 0.02)));
  gb.B.add('pot', lathe([[0.02, 0], [0.05, 0.01], [0.065, 0.04]], 8).translate(x + 0.29, 1.025, at(0.19)), 'keep');
  addLamp(city, V3(x + 0.29, 1.12, at(0.21)), V3(0, 0, nz), { power: 0.22, range: 3.2, size: 0.28 });
}

// ------------------------------------------------------------------ sun shafts

const SHAFT_Z = [-96.8, -105.6, -117.8, -123.6]; // between the awnings
const SHAFT_TOP = 4.3;

/** Soft slanting bands of light in the cloth lane: one additive mesh, brightest down its middle. */
class Shafts {
  constructor(scene) {
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // light in the air shows from a little way off: close to the eye it fades out, or standing in a shaft
    // would wash out the whole view
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vAway;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvAway = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAway;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= smoothstep(2.0, 9.0, vAway);');
    };
    this.mat.customProgramCacheKey = () => 'sun-shaft';
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.name = 'sun_shafts';
    this.mesh.userData.noAO = true;
    scene.add(this.mesh);
  }
  /** dir: towards the sun. A low sun is lifted so the shafts still reach the ground inside the lane. */
  set(dir, strength) {
    const d = V3(...dir).normalize();
    d.y = Math.max(d.y, 0.8); d.normalize();
    const run = SHAFT_TOP / d.y, dx = -d.x * run, dz = -d.z * run;
    const pos = [], col = [];
    SHAFT_Z.forEach((z, i) => {
      const x = Math.max(-2.4, Math.min(2.4, (i % 2 ? 1 : -1) * 1.1 - dx / 2)), w = 0.55 + (i % 3) * 0.2;
      // two bands crossed, one wide across the lane and one along it, so a shaft has body from every side and is
      // never seen as a thin line. Each: 3 across (dark, lit, dark) x 3 down (dark under the eaves, lit, fading)
      for (const [ax, az] of [[1, 0], [0, 1]]) {
        const P = (u, v) => { const o = (u - 0.5) * w * 1.8 * (1 + v * 0.4); return [x + dx * v + ax * o, SHAFT_TOP * (1 - v) + 0.02, z + dz * v + az * o]; };
        const C = (u, v) => (u === 0.5 ? [0, 1, 0.35][v * 2] : 0) * strength;
        for (const u of [0, 0.5]) for (const v of [0, 0.5]) {
          const q = [[u, v], [u + 0.5, v], [u + 0.5, v + 0.5], [u, v + 0.5]];
          for (const k of [0, 1, 2, 0, 2, 3]) { const [a, b] = q[k], c = C(a, b); pos.push(...P(a, b)); col.push(c, c, c); }
        }
      }
    });
    const g = this.mesh.geometry;
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
  }
}

// ------------------------------------------------------------------ the cart

const CART_X = 2.0, CART_FROM = -92.5, CART_HALT = -108, CART_TO = -125;
const CART_SPEED = 0.8;
const HALT = 8;      // s standing half way up the lane
const REST = 25;     // s at either end
const PUSH = 1.75;   // m from the man to the middle of his cart

/**
 * The handcart's model, with the city's own textured materials: a plank bed with rails, two spoked wheels with
 * iron tyres, the handles, and a high load of sacks, cloth bales and bolts roped down. Local −z is the handles'
 * end. One mesh a material.
 */
function buildCart(group, mats) {
  const B = new Builder(), gb = { B }; // the dressing helpers only need the builder
  const add = (mat, geo, uv) => B.add(mat, geo, uv);
  const rod = (mat, a, b, r) => bar(gb, mat, V3(...a), V3(...b), r, true);

  // the bed: six planks with gaps, two bearers under them, rails on posts, a board at the front
  for (let i = 0; i < 6; i++) add('wood', box(0.19, 0.05, 1.96 - (i % 2) * 0.05).translate(-0.505 + i * 0.202, 0.74, 0));
  for (const z of [-0.72, 0.72]) add('woodDark', box(1.3, 0.09, 0.1).translate(0, 0.67, z));
  for (const s of [-1, 1]) {
    add('woodDark', box(0.08, 0.09, 2.0).translate(s * 0.6, 0.7, 0));
    for (const z of [-0.94, -0.32, 0.32, 0.94]) rod('woodDark', [s * 0.62, 0.72, z], [s * 0.63, 1.08, z], 0.028);
    rod('wood', [s * 0.63, 1.07, -1.0], [s * 0.63, 1.07, 1.0], 0.03);
  }
  for (const y of [0.83, 0.97]) add('wood', box(1.22, 0.11, 0.04).translate(0, y, 0.97));

  // the axle and the wheels: a felloe in an iron tyre, ten spokes, a hub with a brass cap
  rod('woodDark', [-0.74, 0.56, 0], [0.74, 0.56, 0], 0.045);
  for (const s of [-1, 1]) {
    const x = s * 0.72;
    add('woodDark', new THREE.TorusGeometry(0.5, 0.048, 8, 24).rotateY(Math.PI / 2).translate(x, 0.56, 0));
    add('iron', new THREE.TorusGeometry(0.55, 0.018, 6, 28).rotateY(Math.PI / 2).translate(x, 0.56, 0), 'keep');
    for (let k = 0; k < 10; k++) {
      const q = (k / 10) * Math.PI * 2;
      rod('wood', [x, 0.56, 0], [x, 0.56 + Math.cos(q) * 0.47, Math.sin(q) * 0.47], 0.022);
    }
    add('woodDark', new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12).rotateZ(Math.PI / 2).translate(x, 0.56, 0));
    add('brass', new THREE.CylinderGeometry(0.045, 0.06, 0.06, 10).rotateZ(-s * Math.PI / 2).translate(x + s * 0.1, 0.56, 0), 'keep');
  }
  // the handles, a grip bar between their ends, and a leg that holds the bed level when he lets go
  for (const s of [-1, 1]) {
    rod('wood', [s * 0.45, 0.68, -0.8], [s * 0.4, 0.82, -1.88], 0.035);
    add('rope', new THREE.CylinderGeometry(0.045, 0.045, 0.22, 8).rotateX(Math.PI / 2 + 0.13).translate(s * 0.403, 0.812, -1.74));
  }
  rod('woodDark', [-0.46, 0.76, -1.42], [0.46, 0.76, -1.42], 0.028);
  rod('woodDark', [0, 0.7, -0.92], [0, 0.34, -1.05], 0.03);

  // ---- the load
  // a first layer of bulging sacks
  for (const [x, z, yaw] of [[-0.3, -0.66, 0.2], [0.3, -0.62, -0.3], [-0.29, 0, 1.5], [0.31, 0.04, 1.7], [-0.3, 0.64, -0.1], [0.3, 0.68, 0.4]]) sack(gb, x, z, yaw, 1.05, 0.76);
  // two corded bales on them
  const bale = (mat, x, y, z, w, h, d, yaw = 0) => {
    add(mat, new RoundedBoxGeometry(w, h, d, 2, 0.09).rotateY(yaw).translate(x, y + h / 2, z), 'keep');
    for (const k of [-0.28, 0.28]) add('rope', new RoundedBoxGeometry(w + 0.025, h + 0.025, 0.03, 2, 0.012).translate(0, 0, k * d).rotateY(yaw).translate(x, y + h / 2, z), 'keep');
  };
  bale('burlap', -0.02, 1.16, -0.52, 1.08, 0.38, 0.72, 0.05);
  bale('canvas2', 0.02, 1.16, 0.42, 1.02, 0.36, 0.84, -0.04);
  // bolts of printed cloth across the top, their rolled ends showing
  const roll = (mat, y, z, r, len, x = 0) => {
    add(mat, new THREE.CylinderGeometry(r, r, len, 14, 1, true).rotateZ(Math.PI / 2).translate(x, y, z));
    for (const s of [-1, 1]) {
      add('canvas', new THREE.CircleGeometry(r, 14).rotateY(s * Math.PI / 2).translate(x + s * len / 2, y, z));
      for (const rr of [r * 0.68, r * 0.34]) add('rope', new THREE.TorusGeometry(rr, 0.008, 4, 14).rotateY(Math.PI / 2).translate(x + s * (len / 2 + 0.004), y, z));
      add('woodDark', new THREE.CircleGeometry(0.025, 8).rotateY(s * Math.PI / 2).translate(x + s * (len / 2 + 0.008), y, z));
    }
  };
  [['ajrakhIndigo', -0.6], ['leheriya', -0.3], ['silk0', 0], ['sanganeri', 0.3], ['silk3', 0.6]].forEach(([mat, z], i) => roll(mat, 1.65, z, 0.145, 1.08 - (i % 2) * 0.12, (i % 2) * 0.04));
  roll('bandhaniRed', 1.86, -0.16, 0.13, 0.96);
  roll('silk1', 1.86, 0.15, 0.13, 0.9, -0.03);
  // ropes from rail to rail over the top
  for (const z of [-0.45, 0.45]) {
    const path = [[-0.63, 1.07], [-0.6, 1.62], [-0.3, 1.82], [0, 2.0], [0.3, 1.82], [0.6, 1.62], [0.63, 1.07]];
    for (let i = 0; i + 1 < path.length; i++) rod('rope', [path[i][0], path[i][1], z], [path[i + 1][0], path[i + 1][1], z], 0.012);
  }
  // his water pot, slung at the side
  matka(gb, 0.73, 0.82, 0.55, 0.6);
  rod('rope', [0.63, 1.07, 0.82], [0.73, 0.87, 0.82], 0.008);

  B.flush(group, mats, { bake: true, col: new CollisionWorld(), label: 'cart' });
}

/** The loaded handcart and the man behind it. It goes up the lane, rests, and comes back down. */
class Cart {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    const g = this.root = new THREE.Group();
    g.name = 'bazaar_cart';
    buildCart(g, city.mats);
    city.scene.add(g);
    this.man = new Npc(this.game, city.scene, { outfit: { armour: false, shield: false, sword: false, spear: false, turban: true, coat: false, veil: false }, colors: { robe: 0x8a7050, turban: 0xd8c8a0, trousers: 0x6a5a48 }, pos: [CART_X, 0, CART_FROM + PUSH], yaw: 0, name: 'carter', drawDist: 36 });
    this.box = city.col.addBox(CART_X, CART_FROM, 0.75, 1.05, 0, 1.94, 0, { surface: 'wood', climb: false });
    this.z = CART_FROM;
    this.up = true;        // heading up the lane (−z)
    this.wait = REST * 0.6;
    this.halted = false;
    this.place();
  }

  /** Where the man stands: behind the cart, the way it is going. */
  place() {
    const back = this.up ? PUSH : -PUSH, m = this.man;
    this.root.position.set(CART_X, 0, this.z);
    this.root.rotation.y = this.up ? Math.PI : 0;
    this.box.z = this.z;
    m.pos.set(CART_X, 0, this.z + back);
    m.yaw = this.up ? Math.PI : 0;
  }

  /** Is someone in the way, within reach of where the cart is about to be? */
  blocked() {
    const P = this.game.player.pos, ahead = this.up ? -1 : 1;
    const inWay = (p) => Math.abs(p.x - CART_X) < 1.1 && p.y < 1.9 && (p.z - this.z) * ahead > 0 && (p.z - this.z) * ahead < 1.7;
    return inWay(P) || this.city.guards.guards.some((g) => !g.offDuty && inWay(g.pos));
  }

  update(dt, t, quiet) {
    let moving = false;
    if (this.wait > 0) this.wait -= dt;
    else if (quiet && !this.blocked()) {
      const was = this.z;
      this.z += (this.up ? -1 : 1) * CART_SPEED * dt;
      moving = true;
      if (!this.halted && (was - CART_HALT) * (this.z - CART_HALT) <= 0) { this.halted = true; this.wait = HALT; this.z = CART_HALT; }
      const end = this.up ? CART_TO : CART_FROM;
      if (this.up ? this.z <= end : this.z >= end) {
        // turn round while resting: the man walks round to the other end of his cart
        this.z = end; this.up = !this.up; this.halted = false; this.wait = REST;
      }
      this.place();
      if (moving && this.wait <= 0) { this.creak = (this.creak ?? 0) - dt; if (this.creak <= 0) { this.creak = 1.4; if (this.game.audio?.ready) this.game.audio.tone({ freq: 120, freqEnd: 90, dur: 0.25, gain: 0.05, type: 'sawtooth', filter: 600, pos: this.root.position }); } }
    }
    // his legs walk with the speed; where he is comes from the cart
    this.man.body.speed = moving && this.wait <= 0 ? CART_SPEED : 0;
    this.man.update(dt, t);
    this.place();
  }

  set visible(v) { this.root.visible = v; this.man.visible = v; }
}

// ------------------------------------------------------------------ the tea call

const SPOTS = [[14.2, -144.9], [15.9, -144.6], [13.4, -144.2]]; // in front of the stall
const STAND = 14; // s by the stall

class TeaCall {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    this.next = 35;
    this.called = [];
  }

  /** Call: the shoppers who are in the chowk come over. Returns how many. */
  call() {
    const T = this.city.townsfolk;
    if (!T) return 0;
    const near = T.shoppers.filter((n) => n.visible && !n.panic && !n.gone && !n.called && n.pos.z < -129 && Math.abs(n.pos.x) < 22).slice(0, SPOTS.length);
    near.forEach((n, i) => {
      // by the clear strip along the chowk's south side, then up to the stall (and the same way back)
      const home = [n.pos.x, n.pos.z], way = [[n.pos.x, -135.8], [14.6, -136.2], SPOTS[i]];
      n.stop(); n.called = { back: [[14.6, -136.2], [n.pos.x, -135.8], home], stand: STAND, arrived: false };
      n.gesture = null;
      n.walkTo(way, 1.15);
      this.called.push(n);
    });
    const chai = T.keepers[2];
    chai.gesture = 'talk';
    this.talk = 4;
    if (!this.game.dialogue.isPlaying && this.game.player.pos.distanceTo(chai.pos) < 34) this.game.dialogue.play('bazaar.tea_call');
    return near.length;
  }

  /** Everyone back to their own business at once (a hunt, the tail, a new day). */
  drop() {
    for (const n of this.called) { if (!n.panic && !n.gone) { n.stop(); n.gesture = null; } n.called = null; }
    this.called.length = 0;
  }

  update(dt, quiet) {
    const T = this.city.townsfolk;
    if (!T) return;
    if (this.talk > 0) { this.talk -= dt; if (this.talk <= 0) T.keepers[2].gesture = null; }
    if (!quiet) { if (this.called.length) this.drop(); return; }
    this.next -= dt;
    if (this.next <= 0 && !this.called.length) this.next = this.call() ? 70 + Math.random() * 40 : 8;
    for (let i = this.called.length - 1; i >= 0; i--) {
      const n = this.called[i], c = n.called;
      if (!c || n.panic || n.gone) { n.called = null; this.called.splice(i, 1); continue; }
      if (n.moving) continue;
      if (c.leaving) { n.called = null; this.called.splice(i, 1); continue; } // home: the loop takes over (bazaar.js)
      n.gesture = i === 0 ? 'talk' : null;
      c.stand -= dt;
      if (c.stand <= 0) { c.leaving = true; n.gesture = null; n.walkTo(c.back, 1.05); }
    }
  }
}

// ------------------------------------------------------------------ all of it

export class BazaarLife {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    this.shafts = new Shafts(city.scene);
    this.cart = new Cart(city);
    this.tea = new TeaCall(city);
    this.cart.visible = false;
    this.setTime(city.lighting.recipe);
  }

  /** The shafts follow the sun; none at night. */
  setTime(name) {
    const P = getRecipe(name);
    if (!P) return;
    this.sunny = P.kind !== 'night' && !!P.dir;
    if (this.sunny) this.shafts.set(P.dir, P.kind === 'day' ? 0.09 : 0.06);
  }

  /** No tail, hunt, alert or capture: the bazaar goes about its business. */
  get quiet() {
    const c = this.city, bg = c.guards;
    if ((c.m1.live && ['argue', 'walk', 'meet', 'leave'].includes(c.m1.state)) || this.game.capturing) return false;
    return !bg.unrest.highAlert && !bg.alarmSys.hunters().length;
  }

  update(dt, t) {
    const near = this.city.bazaar.state === 'detail';
    this.shafts.mesh.visible = near && this.sunny;
    this.cart.visible = near;
    if (!near || dt <= 0) return;
    const quiet = this.quiet;
    this.cart.update(dt, t, quiet);
    this.tea.update(dt, quiet);
  }
}
