// Cloth physics for the dressed characters (tools/build-garments.mjs): the skirt's twelve chains of three bones,
// the sash's two hanging ends and the turban's tail. Each chain is a string of points in the world (Verlet):
// the top one rides on the body, the rest swing under gravity, drag from the air and a weak pull back to the
// garment's cut, kept apart by the legs and the body, and (the skirt) held to their neighbours round the hips
// so the cloth gathers and spreads but never tears. The bones are then pointed along the points.
//   const cloth = createCloth(model)   before any clip has posed the model (it reads the bind pose)
//   cloth?.update(dt)                  every frame, after the clips and anything done to the bones by hand,
//                                      with the bones' world matrices up to date (it reads them as they are)
//   cloth?.reset()                     after a jump cut (also done by itself when the body moves far at once)
import { Quaternion, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);
const STEP = 1 / 60; // the longest simulation step; a frame takes up to MAX_STEPS of them
const MAX_STEPS = 3;
const ITERATIONS = 3;
const GRAVITY = -9.81;

// how each kind of garment behaves: drag (per second, from the air), the pull back to the cut at the top and
// bottom of the chain (per second), whether the pull is turned with the whole parent or only round the upright
// (a skirt hangs down when the hips tip), and its thickness against the body
// and how far it may fold: two links together are at least `bend` of their length end to end
// (16 Dec: heavier, after "the dress is moving too much": a long cotton jama under a coat swings little and
// settles at once; the first link of a skirt panel rises at most 50 degrees, enough for a running knee)
const KIND = {
  skirt: { drag: 4.2, stiff: [16, 6.5], frame: 'yaw', margin: 0.014, ring: [0.6, 1.1], bend: 0.92, swing: 0.88 },
  sash: { drag: 4.5, stiff: [16, 5], frame: 'yaw', margin: 0.05, bend: 0.85, swing: 0.6 }, // it lies over the skirt
  tail: { drag: 3.2, stiff: [11, 3], frame: 'full', margin: 0.012, bend: 0.8, swing: 0.8 },
};

// the solid parts cloth can't pass: [from bone, to bone, radius at from, radius at to, how far past `to`]
// (the dressed leg: loose trousers are well clear of the skin)
// (the knee wide: a skirt link is straight from point to point, and in a crouch the bent knee came through it)
const LEGS = [['thigh', 'calf', 0.135, 0.16, 0], ['calf', 'foot', 0.15, 0.08, 0.02]];

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _d = new Vector3(), _e = new Vector3();
const _q = new Quaternion(), _qp = new Quaternion(), _qa = new Quaternion(), _s = new Vector3();
/** A bone's world turn, read from its world matrix as it stands (getWorldQuaternion climbs every parent). */
const turnOf = (o, out) => { o.matrixWorld.decompose(_s, out, _s); return out; };

export function createCloth(model) {
  const bones = {};
  model.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const heads = Object.keys(bones).filter((n) => /^(skirt_\d+|sash_\d+|tail)_0$/.test(n));
  if (!heads.length) return null;
  model.updateWorldMatrix(true, true);

  const chains = heads.map((head) => {
    const name = head.slice(0, -2), kind = name.split('_')[0], K = KIND[kind];
    const list = [];
    for (let i = 0; bones[`${name}_${i}`]; i++) list.push(bones[`${name}_${i}`]);
    const anchor = list[0].parent;
    const last = list[list.length - 1];
    // where each point is in the bind pose (the tip is kept in the last bone's extras, in the model's space)
    const at = list.map((b) => b.getWorldPosition(new Vector3()));
    at.push(model.localToWorld(new Vector3().fromArray(last.userData.tip)));
    const anchorBind = anchor.getWorldQuaternion(new Quaternion()).invert();
    // the way the cloth faces out from the body (level), for pushing it off the legs from the right side
    const outBind = at[at.length - 1].clone().sub(anchor.getWorldPosition(new Vector3())).setY(0).normalize();
    const n = at.length;
    return {
      name, kind, K, list, anchor, anchorBind, outBind, out: outBind.clone(),
      local: list[0].position.clone(), // the top point, in the anchor's own axes
      rest: at.slice(1).map((p, i) => p.clone().sub(at[i])), // each link in the bind pose (world)
      length: at.slice(1).map((p, i) => p.distanceTo(at[i])),
      bindTurn: list.map((b) => b.getWorldQuaternion(new Quaternion())),
      p: at.map((v) => v.clone()), // the points now
      prev: at.map((v) => v.clone()), // and one step ago
      stiff: Array.from({ length: n }, (_, i) => K.stiff[0] + (K.stiff[1] - K.stiff[0]) * (i / (n - 1))),
      turn: new Quaternion(), // the anchor's turn from the bind pose (whole, or round the upright)
      whole: new Quaternion(),
    };
  });

  // the skirt's rings: the gap between neighbouring panels at each height
  const skirt = chains.filter((c) => c.kind === 'skirt').sort((a, b) => +a.name.split('_')[1] - +b.name.split('_')[1]);
  const ring = skirt.map((c, i) => {
    const d = skirt[(i + 1) % skirt.length];
    return c.p.map((p, j) => p.distanceTo(d.p[j]));
  });

  // the solids: two capsules a leg, the hips, the chest and neck, the head
  const capsules = [];
  for (const s of ['l', 'r']) {
    for (const [from, to, r0, r1, past] of LEGS) {
      if (bones[`${from}_${s}`] && bones[`${to}_${s}`]) capsules.push({ a: bones[`${from}_${s}`], b: bones[`${to}_${s}`], r0, r1, past, p0: new Vector3(), p1: new Vector3(), mid: new Vector3(), bound: 0 });
    }
  }
  const trunk = (a, b, r0, r1, past = 0) => { if (bones[a] && bones[b]) capsules.push({ a: bones[a], b: bones[b], r0, r1, past, p0: new Vector3(), p1: new Vector3(), mid: new Vector3(), bound: 0 }); };
  trunk('spine_01', 'pelvis', 0.135, 0.15, 0.06);
  trunk('spine_03', 'spine_01', 0.15, 0.135);
  trunk('Head', 'neck_01', 0.1, 0.065, 0.05);

  let time = 0, primed = false, floor = 0;
  const lastAnchor = new Vector3();

  /** The capsules where the body is now. */
  function solids() {
    for (const c of capsules) {
      c.p0.setFromMatrixPosition(c.a.matrixWorld); c.p1.setFromMatrixPosition(c.b.matrixWorld);
      if (c.past) c.p1.add(_a.subVectors(c.p1, c.p0).setLength(c.past));
      // a sphere round it all, to pass by quickly
      c.mid.addVectors(c.p0, c.p1).multiplyScalar(0.5);
      c.bound = c.p0.distanceTo(c.p1) / 2 + Math.max(c.r0, c.r1) + 0.08;
    }
  }

  /** Push `p` out of every capsule, by `margin` more: along `out` if given (it never ends up behind a leg). */
  function collide(p, margin, out = null) {
    for (const c of capsules) {
      if (p.distanceToSquared(c.mid) > c.bound * c.bound) continue;
      _a.subVectors(c.p1, c.p0);
      const len2 = _a.lengthSq();
      const t = Math.min(1, Math.max(0, _b.subVectors(p, c.p0).dot(_a) / len2));
      _c.copy(c.p0).addScaledVector(_a, t);
      const r = c.r0 + (c.r1 - c.r0) * t + margin;
      _d.subVectors(p, _c);
      const dist2 = _d.lengthSq();
      if (dist2 < r * r) {
        if (out) {
          // the way out along `out`: where p + s·out leaves the sphere round the nearest point
          const b = _d.dot(out), s = -b + Math.sqrt(Math.max(0, b * b - (dist2 - r * r)));
          p.addScaledVector(out, s);
        } else {
          const dist = Math.sqrt(dist2);
          if (dist > 1e-5) p.addScaledVector(_d, (r - dist) / dist);
        }
      }
    }
  }

  /** The anchor's turn since the bind pose, and the top point where the body has it. */
  function follow(ch) {
    turnOf(ch.anchor, ch.whole).multiply(ch.anchorBind);
    if (ch.K.frame === 'yaw') ch.turn.set(0, ch.whole.y, 0, ch.whole.w).normalize();
    else ch.turn.copy(ch.whole);
    ch.out.copy(ch.outBind).applyQuaternion(ch.turn);
    return ch.p[0].copy(ch.local).applyMatrix4(ch.anchor.matrixWorld);
  }

  function reset() {
    model.updateWorldMatrix(true, true);
    for (const ch of chains) {
      follow(ch);
      for (let i = 1; i < ch.p.length; i++) ch.p[i].copy(ch.p[i - 1]).add(_a.copy(ch.rest[i - 1]).applyQuaternion(ch.turn));
      for (let i = 0; i < ch.p.length; i++) ch.prev[i].copy(ch.p[i]);
    }
    solids();
    for (let k = 0; k < 4; k++) for (const ch of chains) for (let i = 1; i < ch.p.length; i++) { collide(ch.p[i], ch.K.margin, ch.kind === 'skirt' ? ch.out : null); ch.prev[i].copy(ch.p[i]); }
    primed = true;
  }

  function step(h) {
    time += h;
    // a light, shifting breeze
    const wx = Math.sin(time * 0.7) * 0.35 + Math.sin(time * 2.3 + 1) * 0.15, wz = Math.sin(time * 0.53 + 2) * 0.3 + Math.sin(time * 1.9) * 0.12;
    for (const ch of chains) {
      const { p, prev, K } = ch;
      const keep = Math.exp(-K.drag * h);
      for (let i = 1; i < p.length; i++) {
        // the pull back to the cut: towards where the link would hang if it were sewn stiff
        _e.copy(p[i - 1]).add(_a.copy(ch.rest[i - 1]).applyQuaternion(ch.turn)).sub(p[i]);
        const pull = 1 - Math.exp(-ch.stiff[i] * h);
        _b.subVectors(p[i], prev[i]).multiplyScalar(keep); // velocity × step, less what the air took
        prev[i].copy(p[i]);
        p[i].add(_b).addScaledVector(_e, pull);
        p[i].x += wx * h * h; p[i].z += wz * h * h; p[i].y += GRAVITY * h * h;
      }
    }
    for (let it = 0; it < ITERATIONS; it++) {
      // the links keep their length (the top point doesn't move), don't fold back on themselves, and the top
      // one swings up no further than a lifted knee takes it
      for (const ch of chains) {
        const { p, K } = ch;
        _a.subVectors(p[1], p[0]);
        const up = Math.acos(Math.max(-1, Math.min(1, -_a.y / (_a.length() || 1e-6))));
        if (up > K.swing) {
          // turn it back down in its own vertical plane
          const flat = Math.hypot(_a.x, _a.z) || 1e-6, len = _a.length();
          p[1].set(p[0].x + (_a.x / flat) * Math.sin(K.swing) * len, p[0].y - Math.cos(K.swing) * len, p[0].z + (_a.z / flat) * Math.sin(K.swing) * len);
        }
        for (let i = 1; i < p.length; i++) {
          if (i >= 2) {
            _a.subVectors(p[i], p[i - 2]);
            const d = _a.length() || 1e-6, least = K.bend * (ch.length[i - 2] + ch.length[i - 1]);
            if (d < least) p[i].addScaledVector(_a, (least - d) / d);
          }
          _a.subVectors(p[i], p[i - 1]);
          const d = _a.length() || 1e-6;
          p[i].addScaledVector(_a, (ch.length[i - 1] - d) / d);
        }
      }
      // round the skirt: neighbours no further apart than the cloth allows, nor bunched past what it can gather
      for (let s = 0; s < skirt.length; s++) {
        const A = skirt[s], B = skirt[(s + 1) % skirt.length], [lo, hi] = A.K.ring;
        for (let j = 1; j < A.p.length; j++) {
          _a.subVectors(B.p[j], A.p[j]);
          const d = _a.length() || 1e-6, r = ring[s][j];
          const want = Math.min(Math.max(d, r * lo), r * hi);
          if (want !== d) { const k = (d - want) / d * 0.5; A.p[j].addScaledVector(_a, k); B.p[j].addScaledVector(_a, -k); }
        }
      }
      for (const ch of chains) {
        for (let i = 1; i < ch.p.length; i++) {
          collide(ch.p[i], ch.K.margin, ch.kind === 'skirt' ? ch.out : null);
          if (ch.p[i].y < floor) ch.p[i].y = floor; // it lies on the ground when he does
        }
      }
    }
  }

  /** Point each bone of `ch` from its point to the next (world turns worked down the chain, then the matrices). */
  function pose(ch) {
    turnOf(ch.anchor, _qp); // the parent's world turn
    for (let i = 0; i < ch.list.length; i++) {
      const bone = ch.list[i];
      // its turn if the cloth were stiff, then swung onto the simulated link
      _qa.copy(ch.whole).multiply(ch.bindTurn[i]);
      _a.copy(ch.rest[i]).applyQuaternion(ch.whole).normalize();
      _b.subVectors(ch.p[i + 1], ch.p[i]).normalize();
      _q.setFromUnitVectors(_a, _b).multiply(_qa);
      bone.quaternion.copy(_qp.invert()).multiply(_q);
      _qp.copy(_q);
    }
    ch.list[0].updateMatrixWorld(true);
  }

  return {
    reset,
    update(dt) {
      solids();
      floor = model.matrixWorld.elements[13] + 0.012; // the ground under him (the model stands on it)
      const anchor = _e.setFromMatrixPosition(chains[0].anchor.matrixWorld);
      if (!primed || dt > 0.25 || anchor.distanceToSquared(lastAnchor) > 1) { lastAnchor.copy(anchor); reset(); }
      lastAnchor.copy(anchor);
      const n = Math.min(MAX_STEPS, Math.max(1, Math.ceil(dt / STEP))), h = Math.min(dt, STEP * MAX_STEPS) / n;
      for (const ch of chains) follow(ch);
      if (h > 0) for (let s = 0; s < n; s++) step(h);
      for (const ch of chains) pose(ch);
    },
  };
}
