// The palace forecourt's life (AAA-ROADMAP.md section I): a charbagh garden on each side of the way to the
// great gate (cover on what was an empty maidan), sentries at the gate with a beat you can time, and the
// queue of hired servants with their baskets at the service gate (the M3 disguise's context).
// The people are scenery: they don't watch for Azar (that comes with M3's script).
import * as THREE from 'three';
import { box, lathe } from '../world.js';
import { foliageMats, cypressTree, leafMass, flowerPlant, grassTuft, bloom } from './foliage.js';
import { flat, toPalette } from '../render/materials.js';
import { Npc, OUTFITS } from '../people.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { royalElephant } from './sculpted.js';
import { makeCamelRealistic } from '../animals.js';
import { getRecipe } from '../data/lighting.js';
import { mulberry32 } from '../utils.js';

// ------------------------------------------------------------------ the garden

/**
 * One garden, centre (x, z), 36 × 22 m: four beds with stone kerbs, crossed by paved walks that meet at a
 * dry basin. Hedges (crouch behind them) along the outer side of each bed, marigolds and madder inside,
 * cypresses at the corners.
 */
export function charbagh(gb, x, z, seed) {
  const rnd = mulberry32(seed);
  foliageMats(gb.mats);
  const W = 36, D = 22, walk = 3, bw = (W - walk) / 2, bd = (D - walk) / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * (walk + bw) / 2, cz = z + sz * (walk + bd) / 2;
    gb.B.add('henna', box(bw, 0.03, bd).translate(cx, 0.015, cz));
    for (const s of [-1, 1]) { // the kerbs
      gb.B.add('buff', box(bw + 0.3, 0.16, 0.22).translate(cx, 0.08, cz + s * bd / 2));
      gb.B.add('buff', box(0.22, 0.16, bd).translate(cx + s * bw / 2, 0.08, cz));
    }
    // the hedge along the bed's far side from the cross walk, broken in the middle
    const hz = cz + sz * (bd / 2 - 0.55), seg = bw * 0.34;
    for (const s of [-1, 1]) {
      const hx = cx + s * (bw * 0.26);
      // a clipped hedge: a dark core with small leaves all over it
      gb.B.add('leafDark', box(seg - 0.1, 0.56, 0.42).translate(hx, 0.3, hz), 'keep');
      for (let u = -seg / 2 + 0.25; u < seg / 2 - 0.1; u += 0.34) leafMass(gb, hx + u, 0.4, hz, 0.3, 0.36, 0.34, 70, rnd, { core: false });
      gb.col.addBox(hx, hz, seg / 2, 0.32, 0, 0.78, 0, { surface: 'cloth' });
    }
    // rows of flowers: each plant a clump of leaves with three blooms on it
    for (let row = 0; row < 4; row++) {
      const fz = cz - sz * (bd / 2 - 0.75 - row * 1.25), mat = ['marigold', 'rose', 'marigold', 'petalPale'][row];
      for (let u = -bw / 2 + 0.7; u < bw / 2 - 0.6; u += 0.58) flowerPlant(gb, cx + u + (rnd() - 0.5) * 0.16, fz + (rnd() - 0.5) * 0.12, mat, rnd);
    }
    // grass tufts over the bed, so it is not one flat colour
    for (let i = 0; i < 150; i++) grassTuft(gb, cx + (rnd() - 0.5) * (bw - 0.6), cz + (rnd() - 0.5) * (bd - 0.6), rnd);
    // two round flowering shrubs by the cross walk
    for (const s of [-1, 1]) {
      const bx = cx + s * (bw / 2 - 1.5), bz = cz - sz * (bd / 2 - 5.9);
      leafMass(gb, bx, 0.45, bz, 0.55, 0.48, 0.55, 330, rnd);
      leafMass(gb, bx + 0.25, 0.72, bz - 0.15, 0.34, 0.32, 0.34, 130, rnd);
      for (let i = 0; i < 18; i++) {
        const q = rnd() * Math.PI * 2, up = rnd(), r = 0.56 * Math.sqrt(1 - up * up * 0.6);
        bloom(gb, bx + Math.cos(q) * r, 0.45 + up * 0.5, bz + Math.sin(q) * r, 0.07, 'rose', rnd);
      }
      gb.col.addCyl(bx, bz, 0.5, 0, 0.8, { climb: false, surface: 'cloth' });
    }
    cypressTree(gb, cx + sx * (bw / 2 - 0.9), cz + sz * (bd / 2 - 1.7), 4.2 + rnd() * 1.2, rnd);
    gb.col.addCyl(cx + sx * (bw / 2 - 0.9), cz + sz * (bd / 2 - 1.7), 0.45, 0, 3.4, { climb: false });
    cypressTree(gb, cx - sx * (bw / 2 - 1.1), cz + sz * (bd / 2 - 1.7), 3.4 + rnd() * 0.8, rnd);
    gb.col.addCyl(cx - sx * (bw / 2 - 1.1), cz + sz * (bd / 2 - 1.7), 0.45, 0, 3.4, { climb: false });
  }
  // the basin where the walks meet: an eight-sided stone rim round a dry bed
  gb.B.add('buff', lathe([[1.5, 0], [1.5, 0.42], [1.25, 0.42], [1.2, 0.12], [0.01, 0.12]], 8).translate(x, 0, z), 'keep');
  gb.B.add('buff', lathe([[0.3, 0], [0.16, 0.5], [0.42, 0.72], [0.4, 0.8], [0.05, 0.82]], 10).translate(x, 0.1, z), 'keep');
  gb.col.addCyl(x, z, 1.5, 0, 0.42, { surface: 'stone' });
}

// ------------------------------------------------------------------ the people

/** A shallow basket of produce to carry on the head, hung on an Npc. */
function headBasket(npc, colour) {
  const g = new THREE.Group();
  const add = (geo, c, o) => { const m = new THREE.Mesh(geo, flat(c, 0.95, o)); g.add(toPalette(m)); };
  add(new THREE.CylinderGeometry(0.23, 0.15, 0.13, 12, 1, true), 0x8a6a3a, { side: THREE.DoubleSide });
  add(new THREE.TorusGeometry(0.23, 0.022, 5, 14).rotateX(Math.PI / 2).translate(0, 0.065, 0), 0x6a4a28);
  add(new THREE.CircleGeometry(0.16, 12).rotateX(-Math.PI / 2).translate(0, -0.05, 0), 0x6a4a28);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, r = i ? 0.08 + (i % 2) * 0.05 : 0;
    add(new THREE.SphereGeometry(0.07, 8, 6).translate(Math.cos(a) * r, 0.05 + (i ? 0 : 0.06), Math.sin(a) * r), colour);
  }
  g.position.set(0, 0.17, 0);
  npc.body.headTop.add(g);
}

const ELEPHANT = { x: -38, z: -385, yaw: 0.45 };
const POOLS = [-11.2, 11.2], POOL_Z = [-356, -378];

const SERVANT = { armour: false, shield: false, sword: false, spear: false, turban: true, coat: false, veil: false };
const CLOTHES = [
  { coat: 0xd8d0be, robe: 0xd8d0be, turban: 0xb83020, trousers: 0xd8d0c0 },
  { robe: 0x7a5a3a, turban: 0xd0a040, trousers: 0x5a4a3a },
  { robe: 0x3a4a6a, turban: 0xeae0cc, trousers: 0xcfc6b4 },
  { robe: 0x8a4a2a, turban: 0xd8c8a0, trousers: 0x6a5a48 },
];
const LOADS = [0xd8861a, 0x8a1a2a, 0x4f7a2a, null]; // the last one has nothing yet

const Q_Z = -393.6, Q_HEAD = 33.2, Q_GAP = 1.35, Q_ROUND = -389.8, Q_SIDE = 37.9;
const TURN_EVERY = 16; // s between one servant being dealt with and the next

export class ForecourtLife {
  constructor(city) {
    this.city = city;
    this.game = city.game;
    const mk = (spec, name, x, z, yaw, extra = {}) => {
      const n = new Npc(this.game, city.scene, { ...spec, name, pos: [x, 0, z], yaw, drawDist: 56, ...extra });
      n.col = city.col.addCyl(x, z, 0.32, 0, 1.75, { climb: false, sight: false });
      return n;
    };
    // two sentries at the foot of the gate's steps, and a third who paces between them
    this.sentries = [-7.5, 7.5].map((x, i) => mk(OUTFITS.gateGuard, 'sentry' + i, x, -385, 0));
    this.pacer = mk(OUTFITS.gateGuard2, 'pacer', -4.5, -382.6, Math.PI / 2);
    this.paceWait = 3; this.paceEast = true; this.clock = 0;
    // the queue: index 0 stands at the head, by the door, facing it
    this.queue = CLOTHES.map((c, i) => {
      const n = mk({ outfit: SERVANT, colors: c }, 'servant' + i, Q_HEAD - i * Q_GAP, Q_Z, Math.PI / 2, { scale: 0.97 - (i % 2) * 0.03 });
      if (LOADS[i]) headBasket(n, LOADS[i]);
      return n;
    });
    // two more sentries at the gateway, facing down the avenue, and two courtiers strolling along the way
    this.sentries.push(mk(OUTFITS.gateGuard, 'gateway0', -5, -336.2, 0), mk(OUTFITS.gateGuard, 'gateway1', 5, -336.2, 0));
    this.nobles = [
      { n: mk({ outfit: SERVANT, colors: { coat: 0xe8e0d0, robe: 0xe8e0d0, turban: 0xd8741a, trousers: 0x8a1420 } }, 'noble0', -2.6, -348, Math.PI, { scale: 1.02 }), x: -2.6, z: [-376, -346], wait: 2 },
      { n: mk({ outfit: SERVANT, colors: { coat: 0x1f3470, robe: 0x1f3470, turban: 0xd9a82e, trousers: 0xe8e0d0 } }, 'noble1', 2.6, -374, 0, { scale: 1.04 }), x: 2.6, z: [-346, -376], wait: 9 },
    ];
    this.mahout = mk({ outfit: SERVANT, colors: { robe: 0x6a2a1a, turban: 0xd8741a, trousers: 0xe8e0d0 } }, 'mahout', ELEPHANT.x + 2.9, ELEPHANT.z + 1.9, -1.9);
    this.buildElephant(city);
    this.buildWater(city);
    this.turn = TURN_EVERY;
    this.round = null;   // the servant walking round to the back
    this.open = true;    // the queue is there by day and at dusk
    this.shown = false;
    this.show(false);
    this.setTime(city.lighting.recipe);
  }

  get people() { return [...this.sentries, this.pacer, ...this.queue, ...this.nobles.map((w) => w.n), this.mahout]; }

  buildElephant(city) {
    this.elephant = royalElephant();
    const r = this.elephant.root, E = ELEPHANT;
    r.position.set(E.x, 0, E.z); r.rotation.y = E.yaw;
    city.scene.add(r);
    // its body and its trunk, so Azar cannot walk through it
    this.elephantCols = [[0, 1.25, -0.4], [2.05, 0.6, 1.2]].map(([d, rad]) => city.col.addCyl(E.x + Math.sin(E.yaw) * d, E.z + Math.cos(E.yaw) * d, rad, 0, 3.4, { climb: false }));
    // a camel kneeling by it with its load
    this.camel = makeCamelRealistic(this.game.T, { seed: 3, color: 0x9a7650 });
    this.camel.position.set(E.x + 7.5, 0, E.z - 4); this.camel.rotation.y = -1.2;
    city.scene.add(this.camel);
    this.camelCol = city.col.addCyl(E.x + 7.5, E.z - 4, 1.2, 0, 1.3, { climb: false });
  }

  /** The water in the two long pools and the jets down their middles. */
  buildWater(city) {
    this.water = new THREE.Group();
    const surface = new THREE.MeshStandardMaterial({ color: 0x2a6a70, roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.72, depthWrite: false });
    const len = POOL_Z[0] - POOL_Z[1];
    for (const x of POOLS) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.9, len - 0.5).rotateX(-Math.PI / 2), surface);
      m.position.set(x, 0.33, (POOL_Z[0] + POOL_Z[1]) / 2); m.receiveShadow = true;
      this.water.add(m);
    }
    const spray = this.spray = new THREE.MeshBasicMaterial({ color: 0xcfe8f0, transparent: true, opacity: 0.4, depthWrite: false });
    // one jet: a thin rising column and the drops falling back round it
    const parts = [new THREE.CylinderGeometry(0.012, 0.035, 1.3, 5, 1, true).translate(0, 0.65, 0)];
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(Math.cos(a) * 0.3, 1.45, Math.sin(a) * 0.3), new THREE.Vector3(Math.cos(a) * 0.55, 0.02, Math.sin(a) * 0.55));
      parts.push(new THREE.TubeGeometry(arc, 8, 0.012, 4, false));
    }
    const jet = mergeGeometries(parts, false);
    const pts = city.fountains ?? [];
    this.jets = new THREE.InstancedMesh(jet, spray, pts.length);
    this.jets.frustumCulled = false;
    this.jetAt = pts;
    this.water.add(this.jets);
    city.scene.add(this.water);
    this.playJets(0);
  }

  playJets(t) {
    const m = new THREE.Matrix4(), s = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3();
    this.jetAt.forEach(([x, z], i) => {
      const h = 1 + Math.sin(t * 5 + i * 1.7) * 0.07 + Math.sin(t * 13 + i) * 0.03;
      this.jets.setMatrixAt(i, m.compose(p.set(x, 0.45, z), q, s.set(1, h, 1)));
    });
    this.jets.instanceMatrix.needsUpdate = true;
  }

  animals(t) {
    const E = this.elephant;
    E.ears.forEach((ear, i) => { ear.rotation.y = (i ? -1 : 1) * (0.08 + Math.max(0, Math.sin(t * 1.3 + i * 0.3)) * 0.35); });
    E.trunk.rotation.z = Math.sin(t * 0.7) * 0.12;
    E.trunk.rotation.x = Math.sin(t * 0.43) * 0.07;
    E.tail.rotation.z = Math.sin(t * 1.9) * 0.22;
  }

  nobleBeat(dt) {
    for (const w of this.nobles) {
      if (w.n.moving || (w.wait -= dt) > 0) continue;
      const to = Math.abs(w.n.pos.z - w.z[0]) < Math.abs(w.n.pos.z - w.z[1]) ? w.z[1] : w.z[0];
      w.wait = 5;
      w.n.walkTo([[w.x, to]], 0.75);
    }
  }

  setTime(name) {
    const P = getRecipe(name);
    if (!P) return;
    this.open = P.kind !== 'night';
    this.spray.opacity = this.open ? 0.4 : 0.14; // unlit, so it would glow in the dark
  }

  show(near) {
    this.shown = near;
    this.water.visible = this.elephant.root.visible = this.camel.visible = near;
    for (const c of [...this.elephantCols, this.camelCol]) c.solid = near;
    for (const n of this.people) {
      const on = near && (this.open || !this.queue.includes(n));
      n.visible = on; n.col.solid = on;
    }
  }

  sentryBeat(dt) {
    // every so often the two sentries turn to face each other, then back to the avenue
    this.clock += dt;
    const facing = this.clock % 24 > 17;
    this.sentries.slice(0, 2).forEach((n, i) => { n.wantYaw = facing ? (i ? -Math.PI / 2 : Math.PI / 2) : 0; });
    // the pacer: to one end, a long look down the avenue, back again
    const p = this.pacer;
    if (p.moving) return;
    if (this.paceWait > 0) {
      this.paceWait -= dt;
      p.wantYaw = 0;
      if (this.paceWait <= 0) {
        p.walkTo([[this.paceEast ? 4.5 : -4.5, -382.6]], 0.85).then(() => { this.paceWait = 6; });
        this.paceEast = !this.paceEast;
      }
    }
  }

  queueBeat(dt) {
    if (this.round && !this.round.moving) { this.round.yaw = Math.PI / 2; this.round = null; }
    this.turn -= dt;
    if (this.turn > 0 || this.round || this.queue.some((n) => n.moving)) return;
    this.turn = TURN_EVERY;
    // the man at the head is sent round to the back; the rest step up
    const [head, ...rest] = this.queue;
    this.queue = [...rest, head];
    rest.forEach((n, i) => n.walkTo([[Q_HEAD - i * Q_GAP, Q_Z]], 0.7));
    const tail = Q_HEAD - rest.length * Q_GAP;
    head.walkTo([[Q_SIDE, Q_Z], [Q_SIDE, Q_ROUND], [tail, Q_ROUND], [tail, Q_Z]], 1.15);
    this.round = head;
  }

  update(dt, t) {
    const near = this.city.palaceYard.state === 'detail';
    if (near !== this.shown || (near && this.queue[0].visible !== this.open)) this.show(near);
    if (!near || dt <= 0) return;
    this.sentryBeat(dt);
    this.nobleBeat(dt);
    this.animals(t);
    this.playJets(t);
    if (this.open) this.queueBeat(dt);
    for (const n of this.people) {
      if (!n.visible) continue;
      // nobody walks through Azar: they wait while he stands just ahead
      const P = this.game.player.pos, dx = P.x - n.pos.x, dz = P.z - n.pos.z;
      const blocked = n.moving && Math.hypot(dx, dz) < 0.9 && dx * Math.sin(n.yaw) + dz * Math.cos(n.yaw) > 0;
      if (!blocked) n.update(dt, t);
      n.col.x = n.pos.x; n.col.z = n.pos.z;
    }
  }
}
