// The movement course (PLAN.md Stage 3): a test run of rooftops for the new moves, one piece at a time.
// Piece 1, gap jumps: a row of roofs north of the start with gaps that need a walk jump (1.5 m), a
// running jump (2.5 m, 3.5 m), a jump up to a higher roof (catch the edge), a drop to a lower roof
// (roll), a gap too far to clear (catch the edge), and a tower to jump off (stagger or roll).
// Open it from the start menu ("Movement course") or index.html?scene=course.
// Piece 2, the ledge shimmy: west of the roofs, a wall with a narrow lip 4 m up. Get onto the crate, Space
// to grab the lip, D to shimmy north to the window niche, W to climb in; S lets go. The tower's edges are
// for lowering yourself over an edge (E, or crouch and walk off) and hanging. Only edges built with
// { hang: true } can be hung from or shimmied along (the lip and the tower here); other edges you climb or not.
// Piece 3, shaft climbing: east of the roofs, an old well shaft 7 m tall (1.2 m square inside, a doorway at
// the bottom) and a slot 1.35 m wide between two houses. E inside braces against both walls; W climbs, S
// slides down, C lets go; at the top W pulls you out (onto the shaft's rim, or sideways onto a roof). Off the
// rim, drop back in holding Space to catch yourself.
// Piece 4, swimming: the flooded channel east of the roofs (x 5..14, z -36..-76; jump in from the roofs).
// A wall across it to dive under (C), a 14 m tunnel under a stone slab with one air pocket half-way, and
// steps out at the north end. The breath bar shows above the visibility gem.
import * as THREE from 'three';
import { GameScene } from './base.js';
import { Chunk, Greybox, greyboxMaterials } from './chunks.js';

const W = 6; // roof width (x)

// roofs along the run, from the start northwards: near edge z, far edge z, height, the sign on it
const ROOFS = [
  { z0: -4.0, z1: -14, h: 3.0, sign: 'Gap 1.5 m: walk and jump' },
  { z0: -15.5, z1: -22, h: 3.0, sign: 'Gap 2.5 m: run (Shift) and jump' },
  { z0: -24.5, z1: -31, h: 3.0, sign: 'Gap 3.5 m: full run, jump at the edge' },
  { z0: -34.5, z1: -41, h: 3.0, sign: 'Higher roof: jump and keep W held to catch the edge' },
  { z0: -43, z1: -50, h: 4.6, sign: 'Drop to a low roof: land running to roll' },
  { z0: -53, z1: -60, h: 1.8, sign: 'Gap 5 m: too far. Keep W held to catch the edge' },
  { z0: -65, z1: -72, h: 1.8, sign: 'Climb up: walk into the wall and press Space' },
  { z0: -72, z1: -76, h: 3.8, sign: '' },
  { z0: -76, z1: -79, h: 5.8, hang: true, sign: 'Jump off: standing = stagger, running = roll. Or E at an edge to hang' },
];

export class CourseScene extends GameScene {
  constructor(game) {
    super(game, 'course');
    this.title = 'Movement course';
    this.last = '';     // the last jump, for the top-right line
    this.air = null;    // where the current jump started
  }

  async build() {
    const g = this.game;
    const mats = greyboxMaterials(g.T);
    const holder = new Chunk({ id: 'course', name: 'Course', bounds: { x0: -20, z0: -95, x1: 20, z1: 10 } });
    const gb = new Greybox(mats, this.col, 7);
    gb.noCast = [];

    // the yard: paving to walk back along (round the flooded channel; climbable: its edges are where you
    // climb out of the water)
    const P = { x0: 5, x1: 14, z0: -76, z1: -36, y: -0.35, floor: -3.0 }; // the channel and its water level
    gb.block(-5.5, -0.2, -42, 21, 0.2, 108, 'paving');                 // x -16..5
    gb.block(15, -0.2, -42, 2, 0.2, 108, 'paving');                    // x 14..16
    gb.block(9.5, -0.2, -12, 9, 0.2, 48, 'paving');                    // south of it
    gb.block(9.5, -0.2, -86, 9, 0.2, 20, 'paving');                    // north of it
    this.buildChannel(gb, P);
    // a low wall round it, so you can't wander off
    gb.block(-16.2, 0, -42, 0.4, 1.2, 108, 'sand', { climb: false });
    gb.block(16.2, 0, -42, 0.4, 1.2, 108, 'sand', { climb: false });
    gb.block(0, 0, 12.2, 32.8, 1.2, 0.4, 'sand', { climb: false });
    gb.block(0, 0, -96.2, 32.8, 1.2, 0.4, 'sand', { climb: false });

    // the vault lane (west of the start): three waist-high walls to vault at a run (Shift, then Space)
    gb.block(-10, 0, 2, 2.4, 0.8, 0.3, 'sand');      // 0.8 m, thin
    gb.block(-10, 0, -3.5, 2.4, 1.05, 0.5, 'buff');  // 1.05 m
    gb.block(-10, 0, -9, 2.4, 0.95, 0.9, 'sand');    // 0.95 m, deep: about as deep as a vault goes
    this.sign('Vault: run (Shift) at a low wall and press Space', -11.8, 0, 6.5);

    // up onto the first roof: a crate, then the roof
    gb.block(0, 0, -3.4, 1.4, 1.2, 1.2, 'wood', { surface: 'wood' });
    ROOFS.forEach((r, i) => {
      const d = r.z0 - r.z1, z = (r.z0 + r.z1) / 2;
      gb.house(0, z, W, d, r.h, { mat: i % 2 ? 'buff' : 'sand', hang: !!r.hang });
      if (r.sign) this.sign(r.sign, W / 2 - 0.5, r.h, r.z0 - 1.2);
    });
    // the ledge wall (west): a house 4 m to its lower roof, a wall above, a narrow lip along its east face
    // at the top of the lower part, and a window niche at the north end to climb into
    const LX = -2.5; // the ledge wall's east face is at x = -7.5
    gb.block(-8 + LX, 0, -30, 6, 4.0, 20, 'sand');                     // x -13.5..-7.5, z -20..-40, top 4.0
    gb.block(-8 + LX, 4.0, -27.5, 6, 3.4, 15, 'sand');                 // the wall above, south of the niche
    gb.block(-8 + LX, 4.0, -38.5, 6, 3.4, 3, 'sand');                  // north of the niche
    gb.block(-9 + LX, 4.0, -36, 4, 3.4, 2, 'sand');                    // the niche's back wall (2 m deep)
    gb.block(-6 + LX, 6.2, -36, 2, 1.2, 2, 'sand');                    // its lintel: an opening 2.2 m high
    gb.block(-4.875 + LX, 3.8, -30.25, 0.25, 0.2, 18.5, 'buff', { hang: true }); // the lip: z -21..-39.5, 0.25 m deep, on past the niche; hangable
    gb.block(-6 + LX, 4.0, -36, 1.9, 0.02, 1.9, 'clay', { collide: false }); // a rug in the niche (marks it)
    gb.block(-4.0 + LX, 0, -21.6, 1.2, 1.8, 1.2, 'wood', { surface: 'wood' }); // the crate to start from
    gb.block(-3.2 + LX, 0, -21.6, 0.6, 0.9, 0.8, 'wood', { surface: 'wood' }); // a step up onto it
    this.sign('Ledge: from the crate, Space to grab the lip. A/D shimmy, W climbs in at the window, S lets go', -5.2, 0, -18.5);

    // the well shaft (east): walls 1.4 m thick round a 1.2 m square hole, 7 m tall, a doorway in the south side
    const SX = 10, SZ = -10, SH = 7;
    gb.block(SX - 1.3, 0, SZ, 1.4, SH, 4, 'sand');           // west wall
    gb.block(SX + 1.3, 0, SZ, 1.4, SH, 4, 'sand');           // east wall
    gb.block(SX, 0, SZ - 1.3, 1.2, SH, 1.4, 'buff');         // north wall
    gb.block(SX, 2.2, SZ + 1.3, 1.2, SH - 2.2, 1.4, 'buff'); // south wall over the doorway
    gb.block(SX, 0, SZ, 1.2, 0.02, 1.2, 'clay', { collide: false }); // the floor of the well
    this.sign('Well shaft: walk in, E to brace. W climb, S slide down, C let go. From the rim, drop in holding Space', SX, 0, SZ + 3.2);
    // a slot between two houses (east, further north): 1.35 m wide, 5 m tall, open at both ends
    gb.block(8.0, 0, -22, 3.5, 5, 6, 'sand');                 // x 6.25..9.75
    gb.block(12.85, 0, -22, 3.5, 5, 6, 'buff');               // x 11.1..14.6: the gap is x 9.75..11.1
    this.sign('Slot between houses: E to brace, climb, and pull out sideways onto a roof', 10.4, 0, -17.6);

    // edges you jump from: a painted stripe so the take-off is easy to judge
    ROOFS.forEach((r) => gb.block(0, r.h, r.z1 + 0.1, W, 0.01, 0.2, 'clay', { collide: false }));

    gb.flushInto(holder);
    this.scene.add(holder.detail);
    holder.detail.visible = true;
    this.makeLighting({ time: 'day', fog: { color: [0.6, 0.55, 0.5], density: 0.006 } });

    this.spawns.default = { pos: new THREE.Vector3(0, 0, 3), yaw: 0 };
  }

  /** The flooded channel (Stage 3, piece 4): stone sides, a wall to dive under, a tunnel, steps out. */
  buildChannel(gb, P) {
    const cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2, w = P.x1 - P.x0, d = P.z1 - P.z0;
    const deep = -P.floor;
    // the bottom and the stone sides (down from the paving to the bottom, so nothing is open under the yard)
    gb.block(cx, P.floor - 0.2, cz, w, 0.2, d, 'sand', { climb: false });
    gb.block(P.x0 - 0.3, P.floor, cz, 0.6, deep - 0.2, d + 1.2, 'sand', { climb: false });
    gb.block(P.x1 + 0.3, P.floor, cz, 0.6, deep - 0.2, d + 1.2, 'sand', { climb: false });
    gb.block(cx, P.floor, P.z1 + 0.3, w, deep - 0.2, 0.6, 'sand', { climb: false });
    gb.block(cx, P.floor, P.z0 - 0.3, w, deep - 0.2, 0.6, 'sand', { climb: false });
    // a moulded kerb along both sides, flush with the paving
    for (const x of [P.x0 + 0.15, P.x1 - 0.15]) gb.block(x, -0.18, cz, 0.3, 0.18, d, 'buff', { collide: false });
    // 1. a wall right across, 1.2 m above the yard, with an opening at the bottom to dive through
    const WZ = -50, gap = { x0: 8.5, x1: 10.5, top: -1.6 };
    gb.block((P.x0 + gap.x0) / 2, P.floor, WZ, gap.x0 - P.x0, deep + 1.2, 0.6, 'sand');
    gb.block((gap.x1 + P.x1) / 2, P.floor, WZ, P.x1 - gap.x1, deep + 1.2, 0.6, 'sand');
    gb.block((gap.x0 + gap.x1) / 2, gap.top, WZ, gap.x1 - gap.x0, 1.2 - gap.top, 0.6, 'sand');
    this.sign('Swim: W/A/S/D at the surface, C to dive. Dive under the wall (the opening is at the bottom)', 9.5, 0, -33.2);
    // 2. the tunnel: a stone slab over the channel (you can walk on it), one air pocket half-way
    const T0 = -58, T1 = -72, pocket = [-64.4, -65.8];
    for (const [a, b] of [[T0, pocket[0]], [pocket[1], T1]]) gb.block(cx, -0.9, (a + b) / 2, w, 0.9, a - b, 'buff');
    this.sign('Tunnel: 14 m under the slab, one air pocket half-way. Watch the breath bar', 4.0, 0, -56.5);
    // 3. steps up out of the water at the north end
    const steps = [[-73, -74, -2.0], [-74, -75, -1.25], [-75, -75.6, -0.6], [-75.6, -76, -0.25]];
    for (const [a, b, top] of steps) gb.block(cx, P.floor, (a + b) / 2, w, top - P.floor, a - b, 'sand', { surface: top > P.y - 1 ? 'water' : 'stone' });
    // the water: deep enough to swim from wall to wall (the steps make it shallow at the end)
    this.col.addWater(P.x0, P.z0, P.x1, P.z1, P.y);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0x1d4a50, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false }));
    water.rotation.x = -Math.PI / 2; water.position.set(cx, P.y, cz);
    water.userData.noAO = true;
    this.scene.add(water);
    this.water = water;
  }

  /** A painted board on two posts, facing the start (+z). */
  sign(text, x, y, z) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 160;
    const x2 = c.getContext('2d');
    x2.fillStyle = '#5a4030'; x2.fillRect(0, 0, 512, 160);
    x2.strokeStyle = '#2c1d14'; x2.lineWidth = 10; x2.strokeRect(5, 5, 502, 150);
    x2.fillStyle = '#f1e4c8'; x2.font = '600 34px system-ui, sans-serif'; x2.textAlign = 'center'; x2.textBaseline = 'middle';
    // wrap to two lines
    const words = text.split(' '); const lines = [''];
    for (const w of words) {
      const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
      if (x2.measureText(t).width > 470 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t;
    }
    lines.forEach((l, i) => x2.fillText(l, 256, 80 + (i - (lines.length - 1) / 2) * 42));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.56), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    board.position.set(x, y + 1.25, z);
    this.scene.add(board);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 });
    for (const dx of [-0.75, 0.75]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.5, 0.07), postMat);
      p.position.set(x + dx, y + 0.75, z - 0.04);
      this.scene.add(p);
    }
  }

  onGameStart() {
    this.game.ui.message('Movement course: gap jumps. Follow the roofs north. R takes you back to the start.', 5);
  }

  update(dt, t) {
    this.lighting.update(t, dt);
    // measure each jump: how far across, how far down, how it ended
    const p = this.game.player;
    if (p.hang.active) { this.last = 'Hanging: A/D shimmy, W climb up, S climb down, C let go'; this.air = null; return; }
    if (p.swim.active) { this.last = p.swim.under ? `Under water · breath ${Math.round(p.swim.breath * 100)}% · Space up, C down` : 'Swimming: W/A/S/D, Shift faster, C dive, Space/W at the edge climbs out'; this.air = null; return; }
    if (p.brace.active) { this.last = `Braced ${p.pos.y.toFixed(1)} m up: W climb, S slide, C let go`; this.air = null; return; }
    if (!p.grounded && !p.climb.active && !this.air) this.air = { x: p.pos.x, z: p.pos.z, y: p.pos.y, top: p.pos.y };
    if (this.air) {
      this.air.top = Math.max(this.air.top, p.pos.y);
      if (p.climb.active) { this.last = `Caught the edge after ${this.dist(p).toFixed(1)} m`; this.air = null; }
      else if (p.grounded) {
        const across = this.dist(p), drop = this.air.y - p.pos.y;
        const how = p.landAct.kind === 'roll' ? ' · rolled' : p.landAct.kind === 'stagger' ? ' · staggered' : '';
        if (across > 0.6 || Math.abs(drop) > 0.6) this.last = `Jump: ${across.toFixed(1)} m across${drop > 0.3 ? `, ${drop.toFixed(1)} m down` : ''}${how}`;
        this.air = null;
      }
    }
  }
  dist(p) { return Math.hypot(p.pos.x - this.air.x, p.pos.z - this.air.z); }

  status() { return this.last; }
}
