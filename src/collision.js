// Simple kinematic collision world built from boxes (with yaw), vertical cylinders and rings.
// Used for player movement, ledge finding, line-of-sight and light (sun) occlusion.
//
// Queries look only at what is near: every collider is listed in each CELL × CELL square of the ground its
// footprint (grown by PAD) touches, so a point query reads one list and a segment the lists of the squares it
// crosses. Lists keep the order colliders were added in, which decides ties (two tops at one height) and the
// order of pushes, so answers are those of a walk through the whole list. A collider whose x, z or turn is
// changed after it was added (a cart, a person's body) leaves the grid for a short list that every query
// reads. ?grid=off: the whole list, as before (for comparing).

const CELL = 4;       // m
const PAD = 1;        // m: how far outside its footprint a collider is still listed
const REACH = 0.65;   // m: the widest query one list can answer (a turned box grown by r reaches r·√2 further)
const GRID_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('grid') === 'off';
const NONE = [];
const keyOf = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);

/** A collider: its fields plain to read; moving or turning it takes it out of the grid (see above). */
class Collider {
  constructor(world, id, f) {
    this.world = world; this.id = id; this.stamp = 0; this.moved = false;
    this._x = f.x; this._z = f.z; this._cos = f.cos ?? 1; this._sin = f.sin ?? 0;
    for (const k in f) if (k !== 'x' && k !== 'z' && k !== 'cos' && k !== 'sin') this[k] = f[k];
  }
  get x() { return this._x; }
  set x(v) { if (v !== this._x) { this.world._unlist(this); this._x = v; } }
  get z() { return this._z; }
  set z(v) { if (v !== this._z) { this.world._unlist(this); this._z = v; } }
  get cos() { return this._cos; }
  set cos(v) { if (v !== this._cos) { this.world._unlist(this); this._cos = v; } }
  get sin() { return this._sin; }
  set sin(v) { if (v !== this._sin) { this.world._unlist(this); this._sin = v; } }
}

export class CollisionWorld {
  constructor() {
    this.colliders = [];
    this.grid = GRID_OFF ? null : new Map(); // cell key -> colliders, in the order they were added
    this.loose = [];                         // the ones that have moved, in that order too
    this._stamp = 0;
    this.waters = []; // deep water to swim in: { x0, z0, x1, z1, y } (y: the surface)
  }

  /** A body of water over the rectangle x0..x1, z0..z1 with its surface at y (its bottom: the colliders). */
  addWater(x0, z0, x1, z1, y) {
    const w = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y };
    this.waters.push(w);
    return w;
  }
  /** The water at (x, z), if any (the highest surface where two overlap). */
  waterAt(x, z) {
    let best = null;
    for (const w of this.waters) if (x >= w.x0 && x <= w.x1 && z >= w.z0 && z <= w.z1 && (!best || w.y > best.y)) best = w;
    return best;
  }

  // Box: centre (x,z), half sizes (hx,hz), vertical range y0..y1, rotation about Y.
  addBox(x, z, hx, hz, y0, y1, yaw = 0, o = {}) {
    return this._add({ type: 'box', x, z, hx, hz, y0, y1, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw),
      solid: o.solid !== false, sight: o.sight !== false, surface: o.surface || 'stone', climb: o.climb !== false, hang: o.hang === true, tag: o.tag });
  }
  addCyl(x, z, r, y0, y1, o = {}) {
    return this._add({ type: 'cyl', x, z, r, y0, y1, solid: o.solid !== false, sight: o.sight !== false, surface: o.surface || 'stone', climb: o.climb !== false, tag: o.tag });
  }
  addRing(x, z, r0, r1, y0, y1, o = {}) {
    return this._add({ type: 'ring', x, z, r0, r1, y0, y1, solid: true, sight: o.sight !== false, surface: o.surface || 'stone', climb: true, tag: o.tag });
  }

  _add(f) {
    const c = new Collider(this, this.colliders.length, f);
    this.colliders.push(c);
    this._eachCell(c, (key) => { const list = this.grid.get(key); if (list) list.push(c); else this.grid.set(key, [c]); });
    return c;
  }

  _eachCell(c, fn) {
    if (!this.grid) return;
    let ex, ez;
    if (c.type === 'box') { ex = Math.abs(c.cos) * c.hx + Math.abs(c.sin) * c.hz; ez = Math.abs(c.sin) * c.hx + Math.abs(c.cos) * c.hz; }
    else ex = ez = c.type === 'cyl' ? c.r : c.r1;
    const i1 = Math.floor((c.x + ex + PAD) / CELL), j1 = Math.floor((c.z + ez + PAD) / CELL);
    for (let i = Math.floor((c.x - ex - PAD) / CELL); i <= i1; i++) {
      for (let j = Math.floor((c.z - ez - PAD) / CELL); j <= j1; j++) fn(keyOf(i, j));
    }
  }

  /** Before a collider moves: out of its cells (it is still where it was listed) and into the loose list. */
  _unlist(c) {
    if (c.moved || !this.grid) return;
    this._eachCell(c, (key) => { const list = this.grid.get(key); list.splice(list.indexOf(c), 1); });
    c.moved = true;
    let i = this.loose.length;
    while (i > 0 && this.loose[i - 1].id > c.id) i--;
    this.loose.splice(i, 0, c);
  }

  /**
   * Everything that could overlap a circle of radius r at (x, z), and more: in the order added. The list
   * may be the grid's own: read it, don't keep or change it.
   */
  near(x, z, r = 0) {
    if (!this.grid || r > REACH) return this.colliders;
    const a = this.grid.get(keyOf(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE, b = this.loose;
    if (!b.length) return a;
    if (!a.length) return b;
    const out = [];
    for (let i = 0, j = 0; i < a.length || j < b.length;) out.push(j >= b.length || (i < a.length && a[i].id < b[j].id) ? a[i++] : b[j++]);
    return out;
  }

  // Is the point (px,pz), inflated by radius r, overlapping the collider footprint?
  // Returns push vector (into out) to move circle out, or null if not overlapping.
  _push(c, px, pz, r, out) {
    if (c.type === 'box') {
      const dx = px - c.x, dz = pz - c.z;
      const lx = dx * c.cos - dz * c.sin;   // local coords (rotate by -yaw)
      const lz = dx * c.sin + dz * c.cos;
      const cx = Math.max(-c.hx, Math.min(c.hx, lx));
      const cz = Math.max(-c.hz, Math.min(c.hz, lz));
      let ox = lx - cx, oz = lz - cz;
      const d2 = ox * ox + oz * oz;
      let nx, nz, pen;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        if (d >= r) return null;
        nx = ox / d; nz = oz / d; pen = r - d;
      } else {
        // centre inside the box: push out along the smallest axis
        const px1 = c.hx - lx, px0 = lx + c.hx, pz1 = c.hz - lz, pz0 = lz + c.hz;
        const m = Math.min(px1, px0, pz1, pz0);
        if (m === px1) { nx = 1; nz = 0; } else if (m === px0) { nx = -1; nz = 0; } else if (m === pz1) { nx = 0; nz = 1; } else { nx = 0; nz = -1; }
        pen = m + r;
      }
      // rotate normal back to world (rotate by +yaw)
      out.x = (nx * c.cos + nz * c.sin) * pen;
      out.z = (-nx * c.sin + nz * c.cos) * pen;
      return out;
    }
    if (c.type === 'cyl') {
      const dx = px - c.x, dz = pz - c.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= c.r + r) return null;
      if (d < 1e-6) { out.x = c.r + r; out.z = 0; return out; }
      const pen = c.r + r - d;
      out.x = dx / d * pen; out.z = dz / d * pen;
      return out;
    }
    // ring: solid between r0 and r1
    const dx = px - c.x, dz = pz - c.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1e-6;
    if (d + r <= c.r0 || d - r >= c.r1) return null;
    const mid = (c.r0 + c.r1) / 2;
    if (d < mid) { const pen = d + r - c.r0; out.x = -dx / d * pen; out.z = -dz / d * pen; }
    else { const pen = c.r1 + r - d; out.x = dx / d * pen; out.z = dz / d * pen; }
    return out;
  }

  contains(c, px, pz, pad = 0) {
    if (c.type === 'box') {
      const dx = px - c.x, dz = pz - c.z;
      const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
      return Math.abs(lx) <= c.hx + pad && Math.abs(lz) <= c.hz + pad;
    }
    const dx = px - c.x, dz = pz - c.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (c.type === 'cyl') return d <= c.r + pad;
    return d >= c.r0 - pad && d <= c.r1 + pad;
  }

  // Resolve a vertical capsule (as a circle over a height range) against solids. Mutates pos.
  resolve(pos, r, yLow, yHigh, extra = null) {
    const out = { x: 0, z: 0 };
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let any = false;
      let list = this.near(pos.x, pos.z, r), ax = pos.x, az = pos.z;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c.solid || c.y1 <= yLow || c.y0 >= yHigh) continue;
        if (!this._push(c, pos.x, pos.z, r, out)) continue;
        pos.x += out.x; pos.z += out.z; any = hit = true;
        // pushed further than the list covers: take the one for here, and carry on after this collider
        if (list !== this.colliders && Math.max(Math.abs(pos.x - ax), Math.abs(pos.z - az)) > PAD - r * 1.42) {
          list = this.near(pos.x, pos.z, r); ax = pos.x; az = pos.z;
          for (i = -1; i + 1 < list.length && list[i + 1].id <= c.id; i++);
        }
      }
      if (extra) for (const c of extra) {
        if (c.y1 <= yLow || c.y0 >= yHigh) continue;
        if (this._push(c, pos.x, pos.z, r, out)) { pos.x += out.x; pos.z += out.z; any = hit = true; }
      }
      if (!any) break;
    }
    return hit;
  }

  // Highest walkable top under a circle whose top is <= maxY. Returns {y, surface}.
  ground(px, pz, r, maxY) {
    // the ground plane at y 0 runs everywhere except under deep water (its bottom is built of colliders),
    // and nowhere in a scene that builds all its own floors (groundPlane = false: the palace, whose Hall
    // of Echoes lies below y 0)
    let best = this.groundPlane === false || (this.waters.length && this.waterAt(px, pz)) ? -Infinity : 0, surf = 'stone';
    for (const c of this.near(px, pz, r)) {
      if (!c.solid || c.y1 > maxY || c.y1 <= best) continue;
      if (this.contains(c, px, pz, r)) { best = c.y1; surf = c.surface; }
    }
    return { y: best === -Infinity ? -1000 : best, surface: surf };
  }

  // Lowest underside above minY over a circle (for head clearance).
  ceiling(px, pz, r, minY) {
    let best = Infinity;
    for (const c of this.near(px, pz, r)) {
      if (!c.solid || c.y0 < minY || c.y0 >= best) continue;
      if (this.contains(c, px, pz, r)) best = c.y0;
    }
    return best;
  }

  // Surface height at a point (stack aware) under maxY, used for ledges.
  surfaceAt(px, pz, maxY, pad = 0) {
    let best = -Infinity, col = null;
    for (const c of this.near(px, pz, pad)) {
      if (!c.solid || !c.climb || c.y1 > maxY) continue;
      if (c.y1 > best && this.contains(c, px, pz, pad)) { best = c.y1; col = c; }
    }
    return { y: best, c: col };
  }

  // Anything solid overlapping a circle within a height band?
  blocked(px, pz, r, y0, y1) {
    const out = { x: 0, z: 0 };
    for (const c of this.near(px, pz, r)) {
      if (!c.solid || c.y1 <= y0 || c.y0 >= y1) continue;
      if (this._push(c, px, pz, r, out)) return true;
    }
    return false;
  }

  // Segment test: returns true if the segment a->b is blocked by any sight-blocking collider.
  segmentBlocked(ax, ay, az, bx, by, bz, ignore = null) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const hits = (c) => {
      if (!c.sight || c === ignore) return false;
      const t = this._rayHit(c, ax, ay, az, dx, dy, dz);
      return t !== null && t > 1e-4 && t < 0.999;
    };
    if (!this.grid) return this.colliders.some(hits);
    if (this.loose.some(hits)) return true;
    // the squares the segment crosses, one by one from a to b; a collider in several is tested once
    const stamp = ++this._stamp;
    let i = Math.floor(ax / CELL), j = Math.floor(az / CELL);
    const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    const stepX = dx ? Math.abs(CELL / dx) : Infinity, stepZ = dz ? Math.abs(CELL / dz) : Infinity;
    let tx = dx ? ((i + (dx > 0 ? 1 : 0)) * CELL - ax) / dx : Infinity, tz = dz ? ((j + (dz > 0 ? 1 : 0)) * CELL - az) / dz : Infinity;
    for (;;) {
      for (const c of this.grid.get(keyOf(i, j)) ?? NONE) {
        if (c.stamp === stamp) continue;
        c.stamp = stamp;
        if (hits(c)) return true;
      }
      if (tx > 1 && tz > 1) return false;
      if (tx < tz) { i += si; tx += stepX; } else { j += sj; tz += stepZ; }
    }
  }

  // Ray (origin + t*dir, t in [0,1] for segment) vs collider; returns entry t or null.
  _rayHit(c, ax, ay, az, dx, dy, dz) {
    if (c.type === 'box') {
      // transform into local frame
      const ox = ax - c.x, oz = az - c.z;
      const lox = ox * c.cos - oz * c.sin, loz = ox * c.sin + oz * c.cos;
      const ldx = dx * c.cos - dz * c.sin, ldz = dx * c.sin + dz * c.cos;
      let t0 = 0, t1 = 1;
      const slab = (o, d, mn, mx) => {
        if (Math.abs(d) < 1e-9) return o >= mn && o <= mx;
        let a = (mn - o) / d, b = (mx - o) / d;
        if (a > b) { const t = a; a = b; b = t; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        return t0 <= t1;
      };
      if (!slab(lox, ldx, -c.hx, c.hx)) return null;
      if (!slab(loz, ldz, -c.hz, c.hz)) return null;
      if (!slab(ay, dy, c.y0, c.y1)) return null;
      return t0;
    }
    // cylinder / ring (ring treated as its outer cylinder, but only up to its height)
    const R = c.type === 'cyl' ? c.r : c.r1;
    const ox = ax - c.x, oz = az - c.z;
    const A = dx * dx + dz * dz;
    let t0 = 0, t1 = 1;
    if (A < 1e-12) {
      if (ox * ox + oz * oz > R * R) return null;
    } else {
      const B = 2 * (ox * dx + oz * dz), C = ox * ox + oz * oz - R * R;
      const disc = B * B - 4 * A * C;
      if (disc < 0) return null;
      const s = Math.sqrt(disc);
      const a = (-B - s) / (2 * A), b = (-B + s) / (2 * A);
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    // vertical range
    if (Math.abs(dy) < 1e-9) { if (ay < c.y0 || ay > c.y1) return null; }
    else {
      let a = (c.y0 - ay) / dy, b = (c.y1 - ay) / dy;
      if (a > b) { const t = a; a = b; b = t; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) return null;
    }
    return t0;
  }
}

// ---------------------------------------------------------------- navigation grid + A*
export class NavGrid {
  // A square grid from min to max on both axes, or pass minZ to move it along z (a rectangle of the
  // city: the bazaar). Each collider marks only the cells under its footprint, so big worlds build fast.
  constructor(world, { min = -15, max = 15, minZ = min, cell = 0.5, agentR = 0.38, stepH = 0.45 } = {}) {
    this.min = min; this.minZ = minZ; this.cell = cell;
    const n = this.n = Math.round((max - min) / cell);
    this.walk = new Uint8Array(n * n).fill(1);
    const x1 = min + n * cell, z1 = minZ + n * cell;
    for (const c of world.colliders) {
      if (!c.solid) continue;
      if (c.y1 <= stepH || c.y0 > 1.7) continue;
      const rad = (c.type === 'box' ? Math.hypot(c.hx, c.hz) : c.type === 'cyl' ? c.r : c.r1) + agentR;
      if (c.x + rad < min || c.x - rad > x1 || c.z + rad < minZ || c.z - rad > z1) continue;
      const i0 = Math.max(0, Math.floor((c.x - rad - min) / cell)), i1 = Math.min(n - 1, Math.floor((c.x + rad - min) / cell));
      const j0 = Math.max(0, Math.floor((c.z - rad - minZ) / cell)), j1 = Math.min(n - 1, Math.floor((c.z + rad - minZ) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * n + i;
        if (!this.walk[k]) continue;
        const x = min + (i + 0.5) * cell, z = minZ + (j + 0.5) * cell;
        // rings block their whole disc for the guard (he will not wade into the fountain)
        const hit = c.type === 'ring' ? Math.hypot(x - c.x, z - c.z) < c.r1 + agentR : world.contains(c, x, z, agentR);
        if (hit) this.walk[k] = 0;
      }
    }
  }
  toCell(x, z) {
    return [Math.max(0, Math.min(this.n - 1, Math.floor((x - this.min) / this.cell))), Math.max(0, Math.min(this.n - 1, Math.floor((z - this.minZ) / this.cell)))];
  }
  centre(i, j) { return { x: this.min + (i + 0.5) * this.cell, z: this.minZ + (j + 0.5) * this.cell }; }
  ok(i, j) { return i >= 0 && j >= 0 && i < this.n && j < this.n && this.walk[j * this.n + i] === 1; }
  nearestWalkable(x, z) {
    const [ci, cj] = this.toCell(x, z);
    if (this.ok(ci, cj)) return [ci, cj];
    for (let r = 1; r < 12; r++) {
      let best = null, bd = 1e9;
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !this.ok(i, j)) continue;
        const c = this.centre(i, j); const d = (c.x - x) ** 2 + (c.z - z) ** 2;
        if (d < bd) { bd = d; best = [i, j]; }
      }
      if (best) return best;
    }
    return [ci, cj];
  }
  lineClear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / (this.cell * 0.35));
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps);
      const [i, j] = this.toCell(ax + (bx - ax) * t, az + (bz - az) * t);
      if (!this.ok(i, j)) return false;
    }
    return true;
  }
  findPath(ax, az, bx, bz) {
    const n = this.n;
    if (this.ok(...this.toCell(ax, az)) && this.ok(...this.toCell(bx, bz)) && this.lineClear(ax, az, bx, bz)) return [{ x: bx, z: bz }]; // straight there
    const [si, sj] = this.nearestWalkable(ax, az);
    const [ti, tj] = this.nearestWalkable(bx, bz);
    const start = sj * n + si, goal = tj * n + ti;
    const g = new Float32Array(n * n).fill(Infinity);
    const came = new Int32Array(n * n).fill(-1);
    const closed = new Uint8Array(n * n);
    g[start] = 0;
    const f = new Float32Array(n * n).fill(Infinity);
    const h = (k) => { const i = k % n, j = (k / n) | 0; const dx = Math.abs(i - ti), dy = Math.abs(j - tj); return (dx + dy) + (1.4142 - 2) * Math.min(dx, dy); };
    f[start] = h(start);
    const open = new Heap(f);
    open.push(start);
    let found = false, iter = 0;
    while (open.size && iter++ < 20000) {
      const cur = open.pop();
      if (closed[cur]) continue; // an older, worse entry for a cell already done
      if (cur === goal) { found = true; break; }
      closed[cur] = 1;
      const ci = cur % n, cj = (cur / n) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (!this.ok(ni, nj)) continue;
        if (di && dj && (!this.ok(ci + di, cj) || !this.ok(ci, cj + dj))) continue;
        const nk = nj * n + ni;
        if (closed[nk]) continue;
        const ng = g[cur] + (di && dj ? 1.4142 : 1);
        if (ng < g[nk]) {
          g[nk] = ng; f[nk] = ng + h(nk); came[nk] = cur;
          open.push(nk); // pushed again when improved; the stale entry is skipped when popped
        }
      }
    }
    if (!found) return [{ x: bx, z: bz }];
    const cells = [];
    for (let k = goal; k !== -1; k = came[k]) cells.push(k);
    cells.reverse();
    const pts = cells.map((k) => this.centre(k % n, (k / n) | 0));
    pts[0] = { x: ax, z: az };
    // string pulling
    const out = [pts[0]];
    let anchor = 0;
    for (let k = 2; k < pts.length; k++) {
      if (!this.lineClear(pts[anchor].x, pts[anchor].z, pts[k].x, pts[k].z)) {
        out.push(pts[k - 1]); anchor = k - 1;
      }
    }
    out.push(pts[pts.length - 1]);
    return out.slice(1);
  }
}

// a binary min-heap of cell indexes, ordered by the scores in `key` (read when pushed)
class Heap {
  constructor(key) { this.key = key; this.a = []; this.k = []; }
  get size() { return this.a.length; }
  push(v) {
    const a = this.a, k = this.k, kv = this.key[v];
    let i = a.length; a.push(v); k.push(kv);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= kv) break;
      a[i] = a[p]; k[i] = k[p]; i = p;
    }
    a[i] = v; k[i] = kv;
  }
  pop() {
    const a = this.a, k = this.k, top = a[0];
    const v = a.pop(), kv = k.pop();
    const n = a.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= kv) break;
        a[i] = a[c]; k[i] = k[c]; i = c;
      }
      a[i] = v; k[i] = kv;
    }
    return top;
  }
}

/**
 * A walking grid over roofs (scenes/bazaar-guards.js): the roof at (sx, sz) and every roof joined to it by
 * steps a guard can take (up to `step`, his stride over a sill). A cell is walkable where the surface under
 * it and round it (agentR) lies between `lo` and `hi` and rises or falls no more than `step` across it, and
 * nothing solid stands in the way above it; so the walker keeps back from every drop and every wall, and a
 * lane or a taller part of the roof is a wall to him. Only the cells joined to the start are kept. Paths
 * never leave it: a target off it (the player across a lane, down in the street) becomes the nearest cell
 * on it, and with no way there the path is empty (he stops at the edge, he doesn't step off).
 */
export function levelNav(world, { min, max, minZ = min, cell = 0.5, lo, hi, step = 0.45, sx, sz, agentR = 0.45 }) {
  const nav = Object.create(NavGrid.prototype);
  const n = Math.round((max - min) / cell);
  Object.assign(nav, { min, minZ, cell, n, walk: new Uint8Array(n * n) });
  const x1 = min + n * cell, z1 = minZ + n * cell, pad = agentR + 1;
  const cols = world.colliders.filter((c) => {
    if (!c.solid) return false;
    const rad = c.type === 'box' ? Math.hypot(c.hx, c.hz) : c.type === 'cyl' ? c.r : c.r1;
    return c.x + rad > min - pad && c.x - rad < x1 + pad && c.z + rad > minZ - pad && c.z - rad < z1 + pad;
  });
  const top = hi + 0.46;
  const ground = (px, pz) => { let best = 0; for (const c of cols) if (c.y1 <= top && c.y1 > best && world.contains(c, px, pz, 0.02)) best = c.y1; return best; };
  const d = agentR * 0.7, offs = [[0, 0], [agentR, 0], [-agentR, 0], [0, agentR], [0, -agentR], [d, d], [d, -d], [-d, d], [-d, -d]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const { x, z } = nav.centre(i, j);
    const hs = offs.map(([ox, oz]) => ground(x + ox, z + oz));
    const h0 = Math.min(...hs), h1 = Math.max(...hs);
    if (h0 < lo || h1 > hi || h1 - h0 > step) continue;
    const h = hs[0];
    if (cols.some((c) => c.y1 > h + 0.45 && c.y0 < h + 1.7 && world.contains(c, x, z, agentR))) continue;
    nav.walk[j * n + i] = 1;
  }
  // keep only the roofs joined to the start
  const keep = new Uint8Array(n * n), [si, sj] = nav.toCell(sx, sz), q = [];
  if (nav.ok(si, sj)) { keep[sj * n + si] = 1; q.push(sj * n + si); }
  while (q.length) {
    const k = q.pop(), ci = k % n, cj = (k / n) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = ci + di, nj = cj + dj, nk = nj * n + ni;
      if (nav.ok(ni, nj) && !keep[nk]) { keep[nk] = 1; q.push(nk); }
    }
  }
  nav.walk = keep;
  const cells = [];
  for (let k = 0; k < n * n; k++) if (keep[k]) cells.push(k);
  nav.count = cells.length;
  const nearest = (x, z) => {
    let best = -1, bd = Infinity;
    for (const k of cells) { const c = nav.centre(k % n, (k / n) | 0), dd = (c.x - x) ** 2 + (c.z - z) ** 2; if (dd < bd) { bd = dd; best = k; } }
    return best < 0 ? null : nav.centre(best % n, (best / n) | 0);
  };
  nav.findPath = (ax, az, bx, bz) => {
    let t = { x: bx, z: bz };
    if (!nav.ok(...nav.toCell(bx, bz))) { t = nearest(bx, bz); if (!t) return []; }
    if (!nav.ok(...nav.toCell(ax, az))) { const s = nearest(ax, az); if (!s) return []; ax = s.x; az = s.z; }
    const p = NavGrid.prototype.findPath.call(nav, ax, az, t.x, t.z);
    if (p.length === 1 && !nav.lineClear(ax, az, t.x, t.z)) return []; // A* found no way: stay
    return p;
  };
  return nav;
}
