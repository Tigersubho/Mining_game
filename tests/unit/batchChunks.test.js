import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Batch } from '../../src/engine/world/batch.js';

const tris = (g) => g.attributes.position.count / 3;
const fill = (b) => {
  // primitives spread over ~2 km on both axes
  for (let x = -1000; x <= 1000; x += 100) for (let z = -1000; z <= 1000; z += 250) {
    b.box(x, 2, z, 4, 4, 4, 0x808080);
    b.cyl(x + 10, 3, z, 0.2, 0.3, 6, 0xffcc00, 6);
  }
};

describe('Batch.buildChunked', () => {
  it('keeps every triangle, splits into several cells, and every mesh has bounds', () => {
    const a = new Batch(); fill(a);
    const b = new Batch(); fill(b);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const whole = a.build(mat);
    const group = b.buildChunked(mat, { cell: 150 });
    const meshes = group.children;
    expect(group.isGroup).toBe(true);
    expect(meshes.length).toBeGreaterThan(20);
    expect(group.userData.chunks).toBe(meshes.length);
    expect(meshes.reduce((n, m) => n + tris(m.geometry), 0)).toBe(tris(whole.geometry));
    for (const m of meshes) {
      expect(m.isMesh).toBe(true);
      expect(m.material).toBe(mat);
      expect(m.castShadow).toBe(true); expect(m.receiveShadow).toBe(true);
      expect(m.matrixAutoUpdate).toBe(false);
      expect(m.geometry.boundingSphere).toBeTruthy();
      expect(m.geometry.boundingSphere.radius).toBeLessThan(200);
      expect(m.geometry.attributes.color).toBeTruthy();
    }
    expect(whole.geometry.boundingSphere).toBeFalsy();   // (the old single mesh would be ~2.8 km wide)
  });

  it('honours the flags, keeps UVs when asked, and returns null when empty', () => {
    const b = new Batch({ uv: true }); b.box(0, 0, 0, 1, 1, 1, 0xffffff); b.box(900, 0, 0, 1, 1, 1, 0xffffff);
    const g = b.buildChunked(new THREE.MeshBasicMaterial(), { castShadow: false, receiveShadow: false });
    expect(g.children).toHaveLength(2);
    for (const m of g.children) { expect(m.castShadow).toBe(false); expect(m.receiveShadow).toBe(false); expect(m.geometry.attributes.uv).toBeTruthy(); }
    expect(new Batch().buildChunked(new THREE.MeshBasicMaterial())).toBeNull();
  });
});
