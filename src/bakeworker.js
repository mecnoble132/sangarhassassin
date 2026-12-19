// Vertex bake (AAA-ROADMAP.md A9): for each vertex of the static city, how shut in it is.
//   x: contact occlusion, the share of the hemisphere above the surface blocked within 1 m (corners, wall feet)
//   y: sky occlusion, the share of the upward directions that hit something within 25 m (lanes, arcades)
// 0 means open, so a mesh without the bake (the attribute's default) looks as before. Rays are cast against
// the collision boxes and cylinders (the masses of the city) and the ground at y = groundY, seen from above.
// Messages: { id, pos, nor (Float32Array xyz), shapes (Float32Array, stride 8), groundY } -> { id, occ }, occ a
// Uint8Array (x, y per vertex, 0–255): channels 0 and 1 of the aBake attribute (bake.js has z and w).

const K = 16;          // rays per vertex
const AO_RANGE = 1.0;
const SKY_RANGE = 25;
const CELL = 4;        // grid cell (m)

// cosine-weighted directions in tangent space (Hammersley), z = along the normal
const DIRS = [];
for (let i = 0; i < K; i++) {
  let b = i, r = 0, f = 0.5;
  while (b) { r += f * (b & 1); b >>= 1; f *= 0.5; }
  const u = (i + 0.5) / K, phi = 2 * Math.PI * r, s = Math.sqrt(u);
  DIRS.push([Math.cos(phi) * s, Math.sin(phi) * s, Math.sqrt(1 - u)]);
}

self.onmessage = (e) => {
  const { id, pos, nor, shapes, groundY } = e.data;
  const occ = bake(pos, nor, shapes, groundY);
  self.postMessage({ id, occ }, [occ.buffer]);
};

function bake(pos, nor, S, groundY) {
  const n = S.length / 8;
  // shapes: x, z, hx, hz, y0, y1, cos, sin (a cylinder is a box with yaw 0 and hx = hz = r)
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const o = i * 8, r = Math.hypot(S[o + 2], S[o + 3]);
    minX = Math.min(minX, S[o] - r); maxX = Math.max(maxX, S[o] + r);
    minZ = Math.min(minZ, S[o + 1] - r); maxZ = Math.max(maxZ, S[o + 1] + r);
  }
  if (!n) { minX = minZ = 0; maxX = maxZ = 1; }
  const gw = Math.max(1, Math.ceil((maxX - minX) / CELL)), gh = Math.max(1, Math.ceil((maxZ - minZ) / CELL));
  const lists = Array.from({ length: gw * gh }, () => []);
  for (let i = 0; i < n; i++) {
    const o = i * 8, r = Math.hypot(S[o + 2], S[o + 3]);
    const cx0 = Math.max(0, Math.floor((S[o] - r - minX) / CELL)), cx1 = Math.min(gw - 1, Math.floor((S[o] + r - minX) / CELL));
    const cz0 = Math.max(0, Math.floor((S[o + 1] - r - minZ) / CELL)), cz1 = Math.min(gh - 1, Math.floor((S[o + 1] + r - minZ) / CELL));
    for (let z = cz0; z <= cz1; z++) for (let x = cx0; x <= cx1; x++) lists[z * gw + x].push(i);
  }
  const stamp = new Int32Array(n).fill(-1);
  let rayId = 0;

  // nearest hit along o + t d (0 < t < tMax), or Infinity
  function cast(ox, oy, oz, dx, dy, dz, tMax) {
    let best = tMax;
    if (dy < -1e-4 && oy >= groundY - 0.01) { const t = (groundY - oy) / dy; if (t > 0 && t < best) best = t; }
    rayId++;
    // 2D DDA over the grid (x, z)
    let gx = Math.floor((ox - minX) / CELL), gz = Math.floor((oz - minZ) / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
    let tx = Math.abs(dx) > 1e-9 ? ((dx > 0 ? (gx + 1) * CELL : gx * CELL) + minX - ox) / dx : Infinity;
    let tz = Math.abs(dz) > 1e-9 ? ((dz > 0 ? (gz + 1) * CELL : gz * CELL) + minZ - oz) / dz : Infinity;
    let tEnter = 0;
    for (let guard = 0; guard < 64 && tEnter < best; guard++) {
      if (gx >= 0 && gz >= 0 && gx < gw && gz < gh) {
        for (const i of lists[gz * gw + gx]) {
          if (stamp[i] === rayId) continue;
          stamp[i] = rayId;
          const o = i * 8, c = S[o + 6], s = S[o + 7];
          const px = ox - S[o], pz = oz - S[o + 1];
          const lx = px * c - pz * s, lz = px * s + pz * c;
          const ldx = dx * c - dz * s, ldz = dx * s + dz * c;
          let t0 = -Infinity, t1 = Infinity;
          // slabs
          if (Math.abs(ldx) < 1e-9) { if (lx < -S[o + 2] || lx > S[o + 2]) continue; }
          else { let a = (-S[o + 2] - lx) / ldx, b = (S[o + 2] - lx) / ldx; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
          if (Math.abs(ldz) < 1e-9) { if (lz < -S[o + 3] || lz > S[o + 3]) continue; }
          else { let a = (-S[o + 3] - lz) / ldz, b = (S[o + 3] - lz) / ldz; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
          if (Math.abs(dy) < 1e-9) { if (oy < S[o + 4] || oy > S[o + 5]) continue; }
          else { let a = (S[o + 4] - oy) / dy, b = (S[o + 5] - oy) / dy; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
          if (t0 > t1 || t1 <= 0) continue;
          if (t0 <= 0) continue; // starting inside a mass (collider larger than the mesh): it doesn't shade
          if (t0 < best) best = t0;
        }
      }
      if (tx < tz) { tEnter = tx; tx += tdx; gx += sx; } else { tEnter = tz; tz += tdz; gz += sz; }
      if (tEnter > tMax) break;
    }
    return best < tMax ? best : Infinity;
  }

  const count = pos.length / 3;
  const occ = new Uint8Array(count * 2);
  for (let v = 0; v < count; v++) {
    const nx = nor[v * 3], ny = nor[v * 3 + 1], nz = nor[v * 3 + 2];
    // tangent frame, turned per vertex so the fixed ray set doesn't band
    let tx = Math.abs(ny) < 0.9 ? -nz : 0, ty = Math.abs(ny) < 0.9 ? 0 : nz, tz = Math.abs(ny) < 0.9 ? nx : -ny;
    let tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    let bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const rot = ((v * 2654435761) >>> 0) / 4294967296 * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
    const ux = tx * cr + bx * sr, uy = ty * cr + by * sr, uz = tz * cr + bz * sr;
    const wx = bx * cr - tx * sr, wy = by * cr - ty * sr, wz = bz * cr - tz * sr;
    const ox = pos[v * 3] + nx * 0.03, oy = pos[v * 3 + 1] + ny * 0.03, oz = pos[v * 3 + 2] + nz * 0.03;
    let near = 0, up = 0, open = 0;
    for (const [a, b, c] of DIRS) {
      const dx = ux * a + wx * b + nx * c, dy = uy * a + wy * b + ny * c, dz = uz * a + wz * b + nz * c;
      const isUp = dy > 0.05;
      const t = cast(ox, oy, oz, dx, dy, dz, isUp ? SKY_RANGE : AO_RANGE);
      if (t < AO_RANGE) near++;
      if (isUp) { up++; if (t === Infinity) open++; }
    }
    occ[v * 2] = Math.round((near / K) * 255);
    occ[v * 2 + 1] = up ? Math.round((1 - open / up) * 255) : 0;
  }
  return occ;
}
