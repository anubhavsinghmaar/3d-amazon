import * as T from 'three'

const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), d = new T.Vector3(), n = new T.Vector3(), q = new T.Quaternion(), p = new T.Quaternion(), w = new T.Quaternion()

// Turn a bone by a rotation given in world space.
export function turn(bone, by) {
  bone.parent.getWorldQuaternion(p)
  bone.getWorldQuaternion(w).premultiply(by)
  bone.quaternion.copy(p.invert().multiply(w))
  bone.updateWorldMatrix(false, true)
}
// Two-bone reach: put the end of a limb on a point, bending the joint the way it already bends.
export function reach(top, mid, end, goal) {
  top.getWorldPosition(a); mid.getWorldPosition(b); end.getWorldPosition(c)
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c), len = T.MathUtils.clamp(a.distanceTo(goal), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999)
  n.crossVectors(d.subVectors(b, a), c.clone().sub(b))
  if (n.lengthSq() < 1e-9) n.set(1, 0, 0).applyQuaternion(top.getWorldQuaternion(q))
  n.normalize()
  const now = Math.acos(T.MathUtils.clamp((l1 * l1 + l2 * l2 - a.distanceToSquared(c)) / (2 * l1 * l2), -1, 1))
  const want = Math.acos(T.MathUtils.clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1))
  turn(mid, q.setFromAxisAngle(n, now - want))
  end.getWorldPosition(c)
  turn(top, q.setFromUnitVectors(c.sub(a).normalize(), d.subVectors(goal, a).normalize()))
}
// Footprints for a companion: follow where the leader really walked, and stop a little short.
export class Trail {
  points = []
  drop(x, z) {
    const l = this.points.at(-1)
    if (!l || Math.hypot(l[0] - x, l[1] - z) > 0.35) this.points.push([x, z])
  }
  // Velocity for someone at x, z who keeps `gap` metres behind.
  follow(x, z, gap, top) {
    while (this.points.length > 1 && Math.hypot(this.points[0][0] - x, this.points[0][1] - z) < 0.3) this.points.shift()
    let left = 0, [px, pz] = [x, z]
    for (const [i, j] of this.points) (left += Math.hypot(i - px, j - pz)), ([px, pz] = [i, j])
    if (!this.points.length || left <= gap) return [0, 0]
    const [tx, tz] = this.points[0], l = Math.hypot(tx - x, tz - z) || 1, v = Math.min(top, (left - gap) * 1.6)
    return [((tx - x) / l) * v, ((tz - z) / l) * v]
  }
}
