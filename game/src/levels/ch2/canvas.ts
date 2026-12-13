import * as THREE from 'three';
import type { Point } from './layout';

// Unit ridge tent, with the canvas pulling down between lashings and a loose skirt.
export function marketCanvas(dye: number): THREE.BufferGeometry {
  const positions: number[] = [], colors: number[] = [];
  const pigment = new THREE.Color(dye), linen = new THREE.Color(0xe8d2a3);
  const panels = 9;
  for (let i = 0; i < panels; i++) {
    const ink = (i % 4 === 1 ? linen : pigment).clone().multiplyScalar(0.9 + 0.1 * Math.cos(i * 5));
    const stripe = (u: number, row: number): Point => {
      const z = (i + u) / panels - 0.5;
      const fold = Math.sin(u * Math.PI);
      const x = Math.min(1, row / 3);
      const hem = row > 3 ? (0.16 + fold * 0.08) * (row - 3) / 2 : 0;
      return [x * 0.5 + hem * 0.07, (1 - x) * 0.72 - 0.13 * Math.sin(x * Math.PI)
        - 0.09 * Math.cos(z * Math.PI) + fold * 0.042 - hem, z];
    };
    for (let row = 0; row < 5; row++) for (let j = 0; j < 4; j++) {
      const tint = row === 4 ? linen : ink;
      for (const side of [-1, 1]) {
        for (const [k, r] of [[j, row], [j, row + 1], [j + 1, row + 1],
          [j, row], [j + 1, row + 1], [j + 1, row]] as const) {
          const [x, y, z] = stripe(k / 4, r);
          positions.push(side * x, y, z);
          const value = (1 - r * 0.066) * (k === 0 || k === 4 ? 0.74 : 1);
          colors.push(tint.r * value, tint.g * value, tint.b * value);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.userData.twoSided = true;
  return geometry;
}
