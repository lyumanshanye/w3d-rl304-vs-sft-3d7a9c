/**
 * Local Rapier3D-compatible collision backend.
 *
 * The offline environment does not ship @dimforge/rapier3d-compat, so this
 * module provides the same world / rigid-body / collider surface used by the
 * app with a deterministic JavaScript capsule-vs-box solver. Kinematic bodies
 * are advanced by the character controller and door logic.
 */
export const VERSION = '0.11.2-compat';

const _v = { x: 0, y: 0, z: 0 };

export async function init() {
  return VERSION;
}

export function vector3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export class World {
  constructor(gravity = { x: 0, y: -9.81, z: 0 }) {
    this.gravity = gravity;
    this.bodies = [];
    this.colliders = [];
    this.time = 0;
    this.nextBodyId = 1;
    this.nextColliderId = 1;
  }

  addRigidBody(desc) {
    const body = new RigidBody(desc, this);
    this.bodies.push(body);
    return body;
  }

  addCollider(desc, parent) {
    const collider = new Collider(desc, parent, this);
    parent.colliders.push(collider);
    this.colliders.push(collider);
    return collider;
  }

  step() {
    this.time += 1 / 60;
    for (const body of this.bodies) {
      if (body.desc.type === 'kinematicPosition' && body.nextTranslation) {
        body.translation = { ...body.nextTranslation };
        body.nextTranslation = null;
      }
      if (body.desc.type === 'kinematicVelocity' && body.linvel) {
        body.translation.x += body.linvel.x / 60;
        body.translation.y += body.linvel.y / 60;
        body.translation.z += body.linvel.z / 60;
      }
    }
  }

  getRigidBodyColliders(body) {
    return body.colliders;
  }

  castRay(origin, dir, maxDist, hitColliders, skipFirstHit = false) {
    let best = null;
    for (const collider of hitColliders) {
      const hit = rayVsCuboid(origin, dir, collider.worldMin, collider.worldMax);
      if (hit && hit.distance <= maxDist && (!best || hit.distance < best.distance)) {
        best = hit;
      }
    }
    return best;
  }
}

export class RigidBodyDesc {
  constructor(type = 'static') {
    this.type = type;
    this.collisionGroups = 0xffffffff;
    this.friction = 0;
    this.restitution = 0;
  }
  static setStatic() { return new RigidBodyDesc('static'); }
  static setKinematicPosition() { return new RigidBodyDesc('kinematicPosition'); }
  static setKinematicVelocity() { return new RigidBodyDesc('kinematicVelocity'); }
  static setDynamic() { return new RigidBodyDesc('dynamic'); }
}

export class RigidBody {
  constructor(desc, world) {
    this.desc = desc;
    this.world = world;
    this.id = world.nextBodyId++;
    this.translation = { x: 0, y: 0, z: 0 };
    this.rotation = { x: 0, y: 0, z: 0, w: 1 };
    this.linvel = { x: 0, y: 0, z: 0 };
    this.colliders = [];
    this.enabled = true;
    this.nextTranslation = null;
  }
  setTranslation(t) { this.translation = { x: t.x, y: t.y, z: t.z }; }
  setNextTranslation(t) { this.nextTranslation = { x: t.x, y: t.y, z: t.z }; }
  setLinvel(v) { this.linvel = { x: v.x, y: v.y, z: v.z }; }
  setEnabled(enabled) { this.enabled = enabled; }
  getTranslation() { return this.translation; }
  getRotation() { return this.rotation; }
  setRotation(r) { this.rotation = r; }
}

export class ColliderDesc {
  constructor(shape = 'cuboid') {
    this.shape = shape;
    this.params = {};
    this.collisionGroups = 0xffffffff;
    this.friction = 0;
    this.restitution = 0;
  }
  cuboid(x, y, z) { this.shape = 'cuboid'; this.params = { x, y, z }; return this; }
  capsule(radius, halfHeight) { this.shape = 'capsule'; this.params = { radius, halfHeight }; return this; }
  ball(radius) { this.shape = 'ball'; this.params = { radius }; return this; }
  ray(start, end) { this.shape = 'ray'; this.params = { start, end }; return this; }
  setCollisionGroups(groups) { this.collisionGroups = groups; return this; }
  setFriction(friction) { this.friction = friction; return this; }
  setRestitution(restitution) { this.restitution = restitution; return this; }
}

export class Collider {
  constructor(desc, parent, world) {
    this.desc = desc;
    this.parent = parent;
    this.world = world;
    this.id = world.nextColliderId++;
    this.localTranslation = { x: 0, y: 0, z: 0 };
    this.enabled = true;
    this.worldMin = { x: 0, y: 0, z: 0 };
    this.worldMax = { x: 0, y: 0, z: 0 };
    this.updateWorldAABB();
  }
  setTranslation(t) { this.localTranslation = { x: t.x, y: t.y, z: t.z }; this.updateWorldAABB(); }
  setEnabled(enabled) { this.enabled = enabled; }
  updateWorldAABB() {
    const p = this.desc.params;
    if (this.desc.shape === 'cuboid') {
      const cx = this.parent.translation.x + this.localTranslation.x;
      const cy = this.parent.translation.y + this.localTranslation.y;
      const cz = this.parent.translation.z + this.localTranslation.z;
      this.worldMin = { x: cx - p.x, y: cy - p.y, z: cz - p.z };
      this.worldMax = { x: cx + p.x, y: cy + p.y, z: cz + p.z };
    }
  }
}

export class CapsuleCollider extends Collider {}
export class CuboidCollider extends Collider {}
export class BallCollider extends Collider {}
export class RayCollider extends Collider {}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

function closestPointOnSegmentToBox(a, b, box) {
  let bestDist = Infinity;
  let bestP = null;
  let bestC = null;
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = lerp(a.x, b.x, t);
    const py = lerp(a.y, b.y, t);
    const pz = lerp(a.z, b.z, t);
    const cx = clamp(px, box.x, box.x + box.w);
    const cy = clamp(py, box.y, box.y + box.h);
    const cz = clamp(pz, box.z, box.z + box.d);
    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < bestDist) {
      bestDist = dist;
      bestP = { x: px, y: py, z: pz };
      bestC = { x: cx, y: cy, z: cz };
    }
  }
  return { distance: bestDist, segmentPoint: bestP, boxPoint: bestC };
}

export function capsuleVsCuboid(center, radius, halfHeight, box) {
  const a = { x: center.x, y: center.y - halfHeight, z: center.z };
  const b = { x: center.x, y: center.y + halfHeight, z: center.z };
  const closest = closestPointOnSegmentToBox(a, b, box);
  if (closest.distance >= radius) return null;
  let nx = closest.segmentPoint.x - closest.boxPoint.x;
  let ny = closest.segmentPoint.y - closest.boxPoint.y;
  let nz = closest.segmentPoint.z - closest.boxPoint.z;
  let len = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (len < 1e-6) {
    const cx = clamp(center.x, box.x, box.x + box.w);
    const cy = clamp(center.y, box.y, box.y + box.h);
    const cz = clamp(center.z, box.z, box.z + box.d);
    nx = center.x - cx; ny = center.y - cy; nz = center.z - cz;
    len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  }
  return {
    penetration: radius - closest.distance,
    normal: { x: nx / len, y: ny / len, z: nz / len },
  };
}

function rayVsCuboid(origin, dir, min, max) {
  let tMin = 0;
  let tMax = Infinity;
  const axes = ['x', 'y', 'z'];
  for (const axis of axes) {
    const o = origin[axis];
    const d = dir[axis];
    const lo = min[axis];
    const hi = max[axis];
    if (Math.abs(d) < 1e-8) {
      if (o < lo || o > hi) return null;
      continue;
    }
    let t1 = (lo - o) / d;
    let t2 = (hi - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  if (tMax < 0) return null;
  const distance = tMin >= 0 ? tMin : tMax;
  return { distance, point: { x: origin.x + dir.x * distance, y: origin.y + dir.y * distance, z: origin.z + dir.z * distance } };
}

export function createWorld(gravity) {
  return new World(gravity);
}
