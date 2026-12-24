import { Mesh, MeshStandardMaterial, Object3D } from 'three';
import { applyTonneau, collectTonneauSlats } from './tonneau';

function buildTonneauRig(count = 6) {
  const root = new Object3D();
  root.name = 'Tonneau_111';
  const slats: Mesh[] = [];
  const seals: Mesh[] = [];
  let parent: Object3D = root;

  for (let i = 0; i < count; i++) {
    const group = new Object3D();
    group.name = `Tonneau${i + 1}`;
    const slat = new Mesh(undefined, new MeshStandardMaterial({ name: 'Black_Plastic_Exterior' }));
    slat.position.set(-1.14 - i * 0.055, 1.57 - i * 0.0085, 0);
    group.add(slat);
    slats.push(slat);

    if (i > 0) {
      const seal = new Mesh(undefined, new MeshStandardMaterial({ name: 'Rubber_Exterior' }));
      seal.position.set(-1.14 - i * 0.055 + 0.027, 1.57 - i * 0.0085 + 0.004, 0);
      group.add(seal);
      seals.push(seal);
    }

    parent.add(group);
    parent = group;
  }

  return { root, slats, seals };
}

test('collects every nested tonneau slat from front to rear and preserves rest positions', () => {
  const { root, slats } = buildTonneauRig(5);
  const collected = collectTonneauSlats(root);

  expect(collected).toHaveLength(5);
  expect(collected[0].x).toBeCloseTo(slats[0].position.x);
  expect(collected[4].x).toBeCloseTo(slats[4].position.x);

  // Even after animating away from rest, re-collecting reads the cached rest pose.
  applyTonneau(collected, 0.5);
  const recollected = collectTonneauSlats(root);
  expect(recollected[4].x).toBeCloseTo(-1.14 - 4 * 0.055);
});

test('retracts slats smoothly forward along the rail and hides them cleanly when open', () => {
  const { root, slats } = buildTonneauRig(8);
  const collected = collectTonneauSlats(root);
  const rearRestX = slats[7].position.x;
  const rearRestY = slats[7].position.y;

  // Halfway open: front slats are tucked away and hidden, rear slats have slid forward and up.
  applyTonneau(collected, 0.5);
  expect(slats[0].visible).toBe(false);
  expect(slats[7].visible).toBe(true);
  expect(slats[7].position.x).toBeGreaterThan(rearRestX);
  expect(slats[7].position.y).toBeGreaterThan(rearRestY);

  // Fully open: every slat is retracted into the bulkhead and hidden.
  applyTonneau(collected, 1);
  expect(slats.every((slat) => !slat.visible)).toBe(true);

  // Closing restores every slat to its exact rest position.
  applyTonneau(collected, 0);
  expect(slats.every((slat) => slat.visible)).toBe(true);
  expect(slats[7].position.x).toBeCloseTo(rearRestX);
  expect(slats[7].position.y).toBeCloseTo(rearRestY);
});
