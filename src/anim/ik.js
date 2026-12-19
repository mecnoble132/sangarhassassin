// Two-bone reach for an arm: the hand goes to a point, the elbow towards a pole direction. Works on top of
// the animator's clip pose (its turn/set keep the pose to put back).
import * as THREE from 'three';

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
const e = new THREE.Vector3(), f = new THREE.Vector3(), g = new THREE.Vector3();
const q = new THREE.Quaternion(), w = new THREE.Quaternion();

/** Turn `bone` so that the direction `from` becomes `to` (both world, any length), `k` of the way. */
function swing(anim, bone, from, to, k) {
  q.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(w).premultiply(q);
  anim.set(bone, w, k);
}

/** Bring `hand` (a child of `lower`, a child of `upper`) to `target`, `k` 0…1 of the way from the clip. */
export function reach(anim, upper, lower, hand, target, pole, k = 1) {
  if (k <= 0.001) return;
  upper.getWorldPosition(a); lower.getWorldPosition(b); hand.getWorldPosition(c);
  const ab = a.distanceTo(b), bc = b.distanceTo(c);
  d.subVectors(target, a);
  const far = THREE.MathUtils.clamp(d.length(), Math.abs(ab - bc) + 1e-3, ab + bc - 1e-3);
  d.normalize();
  const cos = THREE.MathUtils.clamp((ab * ab + far * far - bc * bc) / (2 * ab * far), -1, 1);
  e.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); // the pole, square to the reach
  // where the elbow should be, and where the hand then lands
  f.copy(a).addScaledVector(d, cos * ab).addScaledVector(e, Math.sqrt(1 - cos * cos) * ab);
  g.copy(a).addScaledVector(d, far);
  swing(anim, upper, c.subVectors(b, a), e.subVectors(f, a), k);
  lower.getWorldPosition(b); hand.getWorldPosition(c);
  // the hand's aim, with the elbow where it got to
  swing(anim, lower, c.sub(b), d.subVectors(g, f), k);
}
