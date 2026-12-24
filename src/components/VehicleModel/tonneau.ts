import type * as THREE from 'three';

export interface TonneauSlatMesh {
  object: THREE.Object3D;
  baseX: number;
  baseY: number;
  baseZ: number;
}

export interface TonneauSlat {
  // Representative rest position (x, y) in the tonneau root's local space, from front (0)
  // to rear (N - 1).
  x: number;
  y: number;
  meshes: TonneauSlatMesh[];
}

interface RestPosition {
  x: number;
  y: number;
  z: number;
}

// How many slat widths past slat 0 a slat tucks straight down into the front bulkhead cavity
// before hiding, so nothing pokes past the cab roofline or into the rear glass.
const RETRACT_TUCK = 0.5;
// How far down (in model units) each slat drops into the bulkhead slot as it tucks away.
const RETRACT_DROP = 0.08;
const CLOSED_EPSILON = 0.0005;

const isMesh = (node: THREE.Object3D): node is THREE.Mesh => Boolean((node as THREE.Mesh).isMesh);

const hasMaterialName = (node: THREE.Object3D, name: string): boolean => {
  const material = (node as THREE.Mesh).material;
  if (!material) return false;
  return Array.isArray(material)
    ? material.some((entry) => entry.name === name)
    : material.name === name;
};

// Walks Cybertruck's nested tonneau slat chain (Tonneau_111 -> Tonneau2_112 -> ... -> Tonneau28_139)
// and records each slat's direct meshes alongside their cached rest positions.
export function collectTonneauSlats(root: THREE.Object3D | undefined): TonneauSlat[] {
  if (!root) return [];
  const slats: TonneauSlat[] = [];
  let current = root.children.find((child) => !isMesh(child));
  while (current) {
    const meshNodes = current.children.filter(isMesh);
    const meshes: TonneauSlatMesh[] = meshNodes.map((object) => {
      // useGLTF caches the scene across remounts, so remember the rest pose on first sight.
      let rest = object.userData.tonneauRest as RestPosition | undefined;
      if (!rest) {
        rest = { x: object.position.x, y: object.position.y, z: object.position.z };
        object.userData.tonneauRest = rest;
      }
      return { object, baseX: rest.x, baseY: rest.y, baseZ: rest.z };
    });
    if (meshes.length > 0) {
      // Use the primary slat panel (not the inter-slat rubber seal) so the rail spacing is even.
      const primary =
        meshes.find((mesh) => hasMaterialName(mesh.object, 'Black_Plastic_Exterior')) ?? meshes[0];
      slats.push({ x: primary.baseX, y: primary.baseY, meshes });
    }
    current = current.children.find((child) => !isMesh(child));
  }
  return slats;
}

// Retracts the slats along the bed rail towards the cab as `progress` goes from 0 (closed)
// to 1 (fully open). Each slat glides along the rest polyline and hides once tucked past the
// front header so nothing pokes through the rear window.
export function applyTonneau(slats: readonly TonneauSlat[], progress: number): void {
  const count = slats.length;
  if (count === 0) return;

  if (progress <= CLOSED_EPSILON || count < 2) {
    for (const slat of slats) {
      for (const mesh of slat.meshes) {
        mesh.object.visible = true;
        mesh.object.position.set(mesh.baseX, mesh.baseY, mesh.baseZ);
      }
    }
    return;
  }

  const clamped = Math.min(1, progress);
  const shift = clamped * (count - 1 + RETRACT_TUCK);

  for (let i = 0; i < count; i++) {
    const slat = slats[i];
    const u = i - shift;
    if (u <= -RETRACT_TUCK) {
      for (const mesh of slat.meshes) {
        mesh.object.visible = false;
        mesh.object.position.set(mesh.baseX, mesh.baseY, mesh.baseZ);
      }
      continue;
    }

    let targetX: number;
    let targetY: number;
    if (u >= 0) {
      const index = Math.min(Math.floor(u), count - 2);
      const frac = u - index;
      targetX = slats[index].x + (slats[index + 1].x - slats[index].x) * frac;
      targetY = slats[index].y + (slats[index + 1].y - slats[index].y) * frac;
    } else {
      const depth = -u / RETRACT_TUCK;
      targetX = slats[0].x;
      targetY = slats[0].y - RETRACT_DROP * depth;
    }

    const dx = targetX - slat.x;
    const dy = targetY - slat.y;
    for (const mesh of slat.meshes) {
      mesh.object.visible = true;
      mesh.object.position.set(mesh.baseX + dx, mesh.baseY + dy, mesh.baseZ);
    }
  }
}
