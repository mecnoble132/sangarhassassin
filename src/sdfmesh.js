// Sculpting organic shapes in code: signed-distance primitives blended with smooth unions, turned into a
// mesh with surface nets (narrow band, so only cells near the surface are evaluated), vertices projected
// back onto the exact surface, normals from the field gradient, and optional skin weights per bone.
import * as THREE from '../node_modules/three/build/three.module.js'; // a path, not 'three': this also runs in the sculpt worker, which has no import map (Vite maps it back to 'three')

export const smin = (a, b, k) => {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
};
export const smax = (a, b, k) => -smin(-a, -b, k);

const V = (v) => (v.isVector3 ? v : new THREE.Vector3(v[0], v[1], v[2]));

// Tapered capsule from a to b with an elliptical cross-section. `up` picks the depth axis (sz);
// the width axis (sx) is perpendicular to it and to the segment.
export class Seg {
  constructor(a, b, r0, r1, o = {}) {
    a = V(a); b = V(b);
    this.ax = a.x; this.ay = a.y; this.az = a.z;
    this.bx = b.x - a.x; this.by = b.y - a.y; this.bz = b.z - a.z;
    this.l2 = Math.max(1e-10, this.bx * this.bx + this.by * this.by + this.bz * this.bz);
    this.r0 = r0; this.r1 = r1;
    this.sx = o.sx || 1; this.sz = o.sz || 1;
    this.aniso = this.sx !== 1 || this.sz !== 1;
    if (this.aniso) {
      const d = new THREE.Vector3(this.bx, this.by, this.bz).normalize();
      const w = V(o.up || [0, 0, 1]).clone();
      w.addScaledVector(d, -w.dot(d));
      if (w.lengthSq() < 1e-8) w.set(1, 0, 0);
      w.normalize();
      const u = new THREE.Vector3().crossVectors(d, w).normalize();
      this.u = u; this.w = w; this.dv = d;
      this.ms = Math.min(this.sx, this.sz);
    }
  }
  d(x, y, z) {
    const px = x - this.ax, py = y - this.ay, pz = z - this.az;
    let h = (px * this.bx + py * this.by + pz * this.bz) / this.l2;
    h = h < 0 ? 0 : h > 1 ? 1 : h;
    const qx = px - this.bx * h, qy = py - this.by * h, qz = pz - this.bz * h;
    const r = this.r0 + (this.r1 - this.r0) * h;
    if (!this.aniso) return Math.sqrt(qx * qx + qy * qy + qz * qz) - r;
    const u = this.u, w = this.w;
    const qu = (qx * u.x + qy * u.y + qz * u.z) / this.sx;
    const qw = (qx * w.x + qy * w.y + qz * w.z) / this.sz;
    const dv = this.dv, qa = (qx * dv.x + qy * dv.y + qz * dv.z) / this.ms; // non-zero only past the ends
    return (Math.sqrt(qu * qu + qw * qw + qa * qa) - r) * this.ms;
  }
}

// Ellipsoid with optional orientation (a quaternion or a basis of three unit axes).
export class Ell {
  constructor(c, r, rot) {
    c = V(c);
    this.cx = c.x; this.cy = c.y; this.cz = c.z;
    this.rx = r[0]; this.ry = r[1]; this.rz = r[2];
    this.m = null;
    if (rot) {
      const q = rot.isQuaternion ? rot : new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
      const m = new THREE.Matrix4().makeRotationFromQuaternion(q).invert().elements;
      this.m = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
    }
  }
  d(x, y, z) {
    let px = x - this.cx, py = y - this.cy, pz = z - this.cz;
    if (this.m) {
      const m = this.m;
      const lx = m[0] * px + m[1] * py + m[2] * pz;
      const ly = m[3] * px + m[4] * py + m[5] * pz;
      const lz = m[6] * px + m[7] * py + m[8] * pz;
      px = lx; py = ly; pz = lz;
    }
    const ax = px / this.rx, ay = py / this.ry, az = pz / this.rz;
    const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    const bx = ax / this.rx, by = ay / this.ry, bz = az / this.rz;
    const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    if (k1 < 1e-12) return -Math.min(this.rx, this.ry, this.rz);
    return k0 * (k0 - 1) / k1;
  }
}

// Rounded box centred at c with half sizes h and rounding radius r.
export class RBox {
  constructor(c, h, r, rot) {
    this.e = new Ell(c, [1, 1, 1], rot); // reuse the transform
    this.hx = h[0] - r; this.hy = h[1] - r; this.hz = h[2] - r; this.r = r;
  }
  d(x, y, z) {
    const e = this.e;
    let px = x - e.cx, py = y - e.cy, pz = z - e.cz;
    if (e.m) {
      const m = e.m;
      const lx = m[0] * px + m[1] * py + m[2] * pz;
      const ly = m[3] * px + m[4] * py + m[5] * pz;
      const lz = m[6] * px + m[7] * py + m[8] * pz;
      px = lx; py = ly; pz = lz;
    }
    const qx = Math.abs(px) - this.hx, qy = Math.abs(py) - this.hy, qz = Math.abs(pz) - this.hz;
    const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
    return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - this.r;
  }
}

// ------------------------------------------------------------------ polygonizer (surface nets)
export function polygonize(sdf, min, max, cell) {
  const nx = Math.ceil((max[0] - min[0]) / cell) + 1;
  const ny = Math.ceil((max[1] - min[1]) / cell) + 1;
  const nz = Math.ceil((max[2] - min[2]) / cell) + 1;
  const x0 = min[0], y0 = min[1], z0 = min[2];
  // coarse pass to find the narrow band
  const C = 4, cc = cell * C;
  const cnx = Math.ceil((nx - 1) / C) + 1, cny = Math.ceil((ny - 1) / C) + 1, cnz = Math.ceil((nz - 1) / C) + 1;
  const coarse = new Float32Array(cnx * cny * cnz);
  for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++) {
    coarse[i + cnx * (j + cny * k)] = sdf(x0 + i * cc, y0 + j * cc, z0 + k * cc);
  }
  const band = cc * 1.2;
  const F = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    const ck = Math.round(k / C);
    for (let j = 0; j < ny; j++) {
      const cj = Math.round(j / C);
      for (let i = 0; i < nx; i++) {
        const cv = coarse[Math.round(i / C) + cnx * (cj + cny * ck)];
        F[i + nx * (j + ny * k)] = Math.abs(cv) > band ? cv : sdf(x0 + i * cell, y0 + j * cell, z0 + k * cell);
      }
    }
  }
  // one vertex per cell that straddles the surface
  const cellV = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const cornerOff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const o = cornerOff[c];
      const v = F[(i + o[0]) + nx * ((j + o[1]) + ny * (k + o[2]))];
      cv[c] = v;
      if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      const va = cv[a], vb = cv[b];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      const oa = cornerOff[a], ob = cornerOff[b];
      sx += oa[0] + (ob[0] - oa[0]) * t; sy += oa[1] + (ob[1] - oa[1]) * t; sz += oa[2] + (ob[2] - oa[2]) * t;
      n++;
    }
    cellV[i + nx * (j + ny * k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
  }
  // quads across every grid edge with a sign change
  const idx = [];
  const ci = (i, j, k) => cellV[i + nx * (j + ny * k)];
  const quad = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = F[i + nx * (j + ny * k)], b = F[i + 1 + nx * (j + ny * k)];
    if ((a < 0) !== (b < 0)) quad(ci(i, j - 1, k - 1), ci(i, j, k - 1), ci(i, j, k), ci(i, j - 1, k));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[i + nx * (j + ny * k)], b = F[i + nx * (j + 1 + ny * k)];
    if ((a < 0) !== (b < 0)) quad(ci(i - 1, j, k - 1), ci(i, j, k - 1), ci(i, j, k), ci(i - 1, j, k));
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[i + nx * (j + ny * k)], b = F[i + nx * (j + ny * (k + 1))];
    if ((a < 0) !== (b < 0)) quad(ci(i - 1, j - 1, k), ci(i, j - 1, k), ci(i, j, k), ci(i - 1, j, k));
  }
  // project vertices onto the surface; normals from the gradient
  const P = new Float32Array(pos);
  const N = new Float32Array(P.length);
  const e = cell * 0.2;
  for (let v = 0; v < P.length; v += 3) {
    let x = P[v], y = P[v + 1], z = P[v + 2];
    let gx = 0, gy = 0, gz = 1;
    for (let it = 0; it < 2; it++) {
      const d = sdf(x, y, z);
      gx = sdf(x + e, y, z) - d; gy = sdf(x, y + e, z) - d; gz = sdf(x, y, z + e) - d;
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 < 1e-16) break;
      const s = d * e / g2;
      const mx = clampMag(gx * s, gy * s, gz * s, cell * 0.5);
      x -= mx[0]; y -= mx[1]; z -= mx[2];
    }
    const gl = Math.hypot(gx, gy, gz) || 1;
    P[v] = x; P[v + 1] = y; P[v + 2] = z;
    N[v] = gx / gl; N[v + 1] = gy / gl; N[v + 2] = gz / gl;
  }
  // orient triangles to agree with the gradient, and pick the shorter quad diagonal
  for (let t = 0; t < idx.length; t += 6) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], d = idx[t + 5];
    const dAC = dist2(P, a, c), dBD = dist2(P, b, d);
    if (dBD < dAC) { idx[t] = b; idx[t + 1] = c; idx[t + 2] = d; idx[t + 3] = b; idx[t + 4] = d; idx[t + 5] = a; }
    for (let s = t; s < t + 6; s += 3) {
      const i0 = idx[s] * 3, i1 = idx[s + 1] * 3, i2 = idx[s + 2] * 3;
      const ux = P[i1] - P[i0], uy = P[i1 + 1] - P[i0 + 1], uz = P[i1 + 2] - P[i0 + 2];
      const wx = P[i2] - P[i0], wy = P[i2 + 1] - P[i0 + 1], wz = P[i2 + 2] - P[i0 + 2];
      const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
      const nx2 = N[i0] + N[i1] + N[i2], ny2 = N[i0 + 1] + N[i1 + 1] + N[i2 + 1], nz2 = N[i0 + 2] + N[i1 + 2] + N[i2 + 2];
      if (cx * nx2 + cy * ny2 + cz * nz2 < 0) { const tmp = idx[s + 1]; idx[s + 1] = idx[s + 2]; idx[s + 2] = tmp; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setIndex(P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  return g;
}
function dist2(P, a, b) { const x = P[a * 3] - P[b * 3], y = P[a * 3 + 1] - P[b * 3 + 1], z = P[a * 3 + 2] - P[b * 3 + 2]; return x * x + y * y + z * z; }
function clampMag(x, y, z, m) { const l = Math.hypot(x, y, z); if (l <= m) return [x, y, z]; const s = m / l; return [x * s, y * s, z * s]; }

// Per-vertex attributes from callbacks: colour (multiplier, linear), uv.
export function paint(g, colorFn, uvFn) {
  const p = g.attributes.position, n = g.attributes.normal;
  if (colorFn) {
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const c = colorFn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  if (uvFn) {
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const u = uvFn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
      uv[i * 2] = u[0]; uv[i * 2 + 1] = u[1];
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return g;
}

// Skin weights: each bone owns a set of primitives; weight falls off with the distance to the bone's own
// surface relative to the closest one, so joints blend over a band about 2*sigma wide.
export function skinWeights(g, boneFns, sigma) {
  const p = g.attributes.position;
  const si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4);
  const d = new Float32Array(boneFns.length);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let dmin = Infinity;
    for (let b = 0; b < boneFns.length; b++) { d[b] = boneFns[b] ? boneFns[b](x, y, z) : Infinity; if (d[b] < dmin) dmin = d[b]; }
    const best = [];
    for (let b = 0; b < boneFns.length; b++) {
      const w = Math.exp(-(d[b] - dmin) / sigma);
      if (w > 0.01) best.push([w, b]);
    }
    best.sort((a, b) => b[0] - a[0]);
    const top = best.slice(0, 4);
    const sum = top.reduce((s, t) => s + t[0], 0);
    top.forEach(([w, b], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = w / sum; });
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  return g;
}

// Subsurface-ish skin shading for MeshStandardMaterial: light wraps a little past the terminator with a warm
// tint, so skin looks soft instead of plastic.
export function skinShading(mat, wrap = 0.45, tint = [1.0, 0.38, 0.26], amount = 0.7) {
  mat.onBeforeCompile = (sh) => {
    if (mat.isMeshStandardMaterial) THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(mat, sh); // the shared uniforms first (render/sangarh.glsl.js)
    sh.uniforms.uWrap = { value: wrap };
    sh.uniforms.uScatter = { value: new THREE.Vector3(...tint).multiplyScalar(amount) };
    const chunk = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'vec3 irradiance = dotNL * directLight.color;',
      `vec3 irradiance = dotNL * directLight.color;
      float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + uWrap ) / ( 1.0 + uWrap ) );
      reflectedLight.directDiffuse += ( wrapNL - dotNL ) * directLight.color * uScatter * BRDF_Lambert( material.diffuseColor );`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', 'uniform float uWrap; uniform vec3 uScatter;\n' + chunk);
  };
  const key = `skin-wrap-${wrap}-${tint.join(',')}-${amount}`;
  mat.customProgramCacheKey = () => key;
  return mat;
}
