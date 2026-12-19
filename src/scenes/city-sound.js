// What the city and the caravan camp sound like (audio.js synthesises everything; this file decides
// what plays, where and when). Plugged in as the city scene's `sound` spec (see AudioEngine.setScene).
//
// Camp: the campfire (a loud torch), quiet talk from a tent, the camels grumbling, the ox's bell.
// The cart: hooves, bell and creaking axle while it rolls, wheel rumble. The gate: hinges and boom.
// Night: crickets, far dogs, an owl, the watchman calling inside the walls. Day: sparrows, crows, kites.
import * as THREE from 'three';

const CAMP_TALK = new THREE.Vector3(-13.5, 1.0, 77);  // the canvas tents on the west side of the camp
const FIRE = new THREE.Vector3(3.5, 0.5, 73.5);
const GATE = new THREE.Vector3(0, 3, 52);
const CAMP_EDGE_Z = 55.5;                            // north of this the ground is paved; south is earth

export class CitySound {
  constructor(city) {
    this.city = city;
    const r = Math.random;
    this.rnd = r;
    this.t = { camel: 6, idleBell: 3, snort: 12, hoof: 0, bell: 0, creak: 1, dog: 8 + r() * 10, owl: 20 + r() * 20, call: 25 + r() * 30, pop: 2, sparrow: 2, crow: 10, kite: 30 };
    this.foot = 0;
    this.gate = { moving: false };
  }

  get night() { return this.city.lighting.time !== 'day'; }
  crickets() { return this.night; }
  stepSurface(surface, p) { return surface === 'stone' && p.z > CAMP_EDGE_Z && p.y < 0.3 ? 'soil' : surface; }

  start(a) {
    this.talk = a.murmur(CAMP_TALK, { voices: 3, gain: 0.07, lp: 650 });
    this.wheels = a.rolling();
  }

  /** A point `d` metres from the listener in a random direction, `h` up. */
  around(L, d0, d1, h = 2) {
    const a = this.rnd() * Math.PI * 2, d = d0 + this.rnd() * (d1 - d0);
    return { x: L.x + Math.cos(a) * d, y: h, z: L.z + Math.sin(a) * d };
  }

  update(a, dt, t, L) {
    const P = this.city.prologue, T = this.t, r = this.rnd, night = this.night;
    for (const k in T) T[k] -= dt;
    const near = (p, d) => Math.hypot(p.x - L.x, p.z - L.z) < d;

    // ---- the camp (only worth the work while you are near it)
    if (P && near(FIRE, 70)) {
      if (night && P.nur.visible) this.talk.tick(dt); // the caravan folk are up late by the tents
      if (T.pop <= 0) { // a log settles, sparks jump
        if (near(FIRE, 25)) a.burst({ dur: 0.04, type: 'highpass', freq: 2500, gain: 0.12 + r() * 0.12, pos: FIRE });
        T.pop = 1.2 + r() * 4;
      }
      if (T.camel <= 0) {
        const c = P.camels[Math.floor(r() * P.camels.length)];
        if (c) a.camel({ x: c.position.x, y: 1.6, z: c.position.z });
        T.camel = 9 + r() * 16;
      }
    }

    // ---- the ox and the cart
    if (P) {
      const ox = P.cart.ox.getWorldPosition(_v).setY(1.1);
      const cartPos = P.cart.group.position;
      const moving = !!P.moving;
      this.wheels.set(moving ? 1 : 0, { x: cartPos.x, y: 0.4, z: cartPos.z });
      if (near(ox, 45)) {
        if (moving) {
          if (T.hoof <= 0) { this.foot++; a.hoof({ x: ox.x, y: 0.1, z: ox.z }, 0.8 + r() * 0.3); T.hoof = 0.34 + r() * 0.05; }
          if (T.bell <= 0) { a.bell(ox, 0.05 + r() * 0.03); T.bell = 0.6 + r() * 0.35; }
          if (T.creak <= 0) { a.creak({ x: cartPos.x, y: 0.6, z: cartPos.z }); T.creak = 0.8 + r() * 1.6; }
        } else {
          if (T.idleBell <= 0) { // the ox shakes its head: two or three clinks
            const n = 1 + Math.floor(r() * 3);
            for (let i = 0; i < n; i++) setTimeout(() => a.bell(ox, 0.035), i * 180);
            T.idleBell = 5 + r() * 9;
          }
          if (T.snort <= 0) { a.snort(ox); T.snort = 12 + r() * 18; }
        }
      }

      // ---- the gate leaves: hinges groan while they swing, a boom when they meet
      const leaf = P.leaves?.[0];
      if (leaf) {
        const moving = Math.abs(leaf.open - leaf.target) > 0.02;
        if (moving && !this.gate.moving) a.gateCreak(GATE, 2.6);
        if (!moving && this.gate.moving && leaf.target === 0) a.gateThud(GATE);
        this.gate.moving = moving;
      }
    }

    // ---- far off
    if (night) {
      if (T.dog <= 0) { a.dog(this.around(L, 160, 320, 1)); T.dog = 14 + r() * 26; }
      if (T.owl <= 0) { a.owl(this.around(L, 50, 110, 8)); T.owl = 25 + r() * 40; }
      if (T.call <= 0) { // the watchman, somewhere inside the walls
        a.call({ x: -120 + r() * 240, y: 8, z: -60 - r() * 260 }, { f0: 135 + r() * 30 });
        T.call = 50 + r() * 50;
      }
    } else {
      if (T.sparrow <= 0) { a.sparrows(this.around(L, 4, 14, 3 + r() * 3)); T.sparrow = 2 + r() * 5; }
      if (T.crow <= 0) { a.crow(this.around(L, 20, 60, 8)); T.crow = 12 + r() * 20; }
      if (T.kite <= 0) { a.kite(this.around(L, 40, 90, 50)); T.kite = 30 + r() * 40; }
    }
  }
}

const _v = new THREE.Vector3();
