// Night lighting for the city's districts: wall torches (mashaals in iron brackets) where people
// gather, lanterns, and the shops' hanging oil lamps as real lights. They burn at dusk and night only
// (setNightLamps, called from CityScene.applyTime); by day they are out and add nothing to how visible
// Azar is. Where they are decides the stealth at night: the chowk, the lane mouths and the climbing
// quarter's square are lit, while the back lane, most alleys and the rooftops are left to the moon.
//
// Each lamp is an entry in city.torches (lighting.js lends the nearest few a real light; base.js
// lightLevel() reads their intensity): { power } scales its brightness, { range } its reach,
// { when: 'dusk' } lamps burn in the evening but are put out for the night.
import * as THREE from 'three';
import { xf, box } from '../world.js';
import { makeFlame } from './figures.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** A torch in an iron bracket on a wall at (x, y, z), the wall facing (nx, nz). */
export function wallTorch(city, gb, x, y, z, nx, nz, { power = 1, range = 11, when = 'night' } = {}) {
  // the bracket: a plate on the wall, an arm out, a cup with the flame on it
  const yaw = Math.atan2(nx, nz);
  gb.B.add('iron', xf(box(0.12, 0.3, 0.03), { x: x + nx * 0.015, y: y - 0.25, z: z + nz * 0.015, ry: yaw }));
  gb.B.add('iron', xf(box(0.035, 0.035, 0.3), { x: x + nx * 0.15, y: y - 0.3, z: z + nz * 0.15, ry: yaw, rx: 0.5 }));
  gb.B.add('woodDark', new THREE.CylinderGeometry(0.035, 0.025, 0.42, 6).translate(x + nx * 0.28, y - 0.12, z + nz * 0.28));
  gb.B.add('iron', new THREE.CylinderGeometry(0.06, 0.04, 0.1, 8).translate(x + nx * 0.28, y + 0.05, z + nz * 0.28));
  const pos = V3(x + nx * 0.28, y + 0.08, z + nz * 0.28);
  return addLamp(city, pos, V3(nx, 0, nz), { power, range, when, size: 1.0, sound: 'torch' });
}

/** A lamp or lantern: a flame at pos (already modelled by the caller) that lights the scene at night. */
export function addLamp(city, pos, normal, { power = 0.45, range = 6, when = 'night', size = 0.45, sound = false, flame: withFlame = true } = {}) {
  // flame: false when the lamp's own model already has one (the shops' oil lamps)
  let flame = null;
  if (withFlame) {
    flame = makeFlame(size);
    flame.position.copy(pos);
    flame.visible = false;
    city.scene.add(flame);
  }
  const t = { pos, normal, lit: false, intensity: 0, flame, power, range, when, sound, nightLamp: true };
  city.torches.push(t);
  return t;
}

/** Light or put out the district lamps for the time of day ('day' | 'dusk' | 'night'). */
export function setNightLamps(city, time) {
  city.torches.forEach((t, i) => {
    if (!t.nightLamp) return;
    const lit = time === 'night' ? t.when === 'night' : time === 'dusk';
    if (t.lit === lit) return;
    t.lit = lit;
    if (t.flame) t.flame.visible = lit;
    city.game.audio?.setTorch?.(i, lit);
  });
}

/** The bazaar's lamps (bazaar.js calls this; see BAZAAR there for the places). */
export function bazaarLamps(city, gb) {
  const T = (x, y, z, nx, nz, o) => wallTorch(city, gb, x, y, z, nx, nz, o);
  // the cloth lane's gateway, on the street side of both piers
  T(-3.9, 3.3, -89.2, 0, 1); T(3.9, 3.3, -89.2, 0, 1);
  // the chowk: two on the tall houses closing it to the north, one each on the west and east houses
  T(-7.5, 3.4, -152, 0, 1); T(13.5, 3.4, -152, 0, 1);
  // (on climbable faces they sit above the first floor band and clear of the climbing columns)
  T(-22, 3.6, -137.2, 1, 0);
  T(22, 3.6, -146.6, -1, 0);
  // the west lane's corner, and the east lane where it leaves the chowk
  T(-19, 3.6, -122.4, 1, 0);
  T(26.2, 3.6, -138.5, 0, 1);
  // the tea stall's own hanging lamp (bazaar.js teaStall) burns late: the captain's bench is lit
  addLamp(city, V3(16.19, 2.39, -147.5), V3(0, -1, 0), { power: 0.6, range: 7, flame: false });
}

/** The climbing quarter's lamps (roofs: from buildClimbQuarter): its square, two alleys, a lantern on
 *  the haveli's roof, and the street between the districts; the roofs themselves stay dark. */
export function quarterLamps(city, gb, roofs) {
  const T = (x, y, z, nx, nz, o) => wallTorch(city, gb, x, y, z, nx, nz, o);
  const y = (r) => (r.h > 3 ? 3.6 : 2.6); // above the first floor band, or under a one-storey cornice
  const w = roofs[0][1], e = roofs[0][3];  // the houses either side of the square
  T(w.x + w.w / 2, y(w), w.z, 1, 0); T(e.x - e.w / 2, y(e), e.z, -1, 0);
  const a = roofs[2][0], b = roofs[1][4];  // two alley mouths
  T(a.x + a.w / 2, y(a), a.z, 1, 0, { power: 0.8 }); T(b.x - b.w / 2, y(b), b.z, -1, 0, { power: 0.8 });
  // a lantern under the haveli's pavilion: a landmark seen from the other roofs
  const top = roofs[1][2];
  addLamp(city, V3(top.x, top.h + 1.9, top.z), V3(0, 1, 0), { power: 0.55, range: 8, size: 0.6 });
  // the street between the districts: one torch each side, on the street houses' climbable fronts
  T(-8, 3.6, -57, 1, 0, { power: 0.9 }); T(8, 3.6, -45, -1, 0, { power: 0.9 });
}
