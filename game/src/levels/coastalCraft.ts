import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Point = readonly [number, number, number];
export const paint = {
  tar: 0x303c43, slate: 0x4e626a, pine: 0x94725a, oak: 0x664b3b, flax: 0xb69a73,
  enamel: 0xe2dfc7, chalk: 0xfbf2cf, sea: 0x37716f, patina: 0x70a9a0, brass: 0xd8ac69,
  oxide: 0xb9543b, red: 0x863e34, bottle: 0x305550, leaf: 0x597559, sage: 0x94a06a,
};

const up = new THREE.Vector3(0, 1, 0);
const v = (p: Point) => new THREE.Vector3(...p);

/** One vertex-painted mesh per area. Bake the cool foot shadow and sun-bleached tips
 * before merging, so even the smallest fittings read without additional lights. */
export class CoastalCraft {
  private parts: THREE.BufferGeometry[] = [];

  put(g: THREE.BufferGeometry, tone: number, at: Point): void {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const pos = g.getAttribute('position');
    if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i));
    const colors = new Float32Array(pos.count * 3);
    const tint = new THREE.Color(tone);
    const wash = 0.94 + 0.06 * Math.sin(this.parts.length * 71);
    for (let i = 0; i < pos.count; i++) {
      const h = (pos.getY(i) - min.y) / Math.max(max.y - min.y, 0.0001);
      const light = wash * (0.57 + 0.6 * h);
      colors[i * 3] = tint.r * light;
      colors[i * 3 + 1] = tint.g * (light + 0.04);
      colors[i * 3 + 2] = tint.b * (light + 0.1);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.deleteAttribute('uv');
    this.parts.push(g.translate(...at));
  }

  box(tone: number, at: Point, [w, h, d]: Point, yaw = 0): void {
    this.put(new THREE.BoxGeometry(w, h, d).rotateY(yaw), tone, at);
  }

  rod(tone: number, a: Point, b: Point, r: number, sides = 8, endR = r): void {
    const axis = v(b).sub(v(a));
    const g = new THREE.CylinderGeometry(endR, r, axis.length(), sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize()));
    this.put(g, tone, v(a).lerp(v(b), 0.5).toArray());
  }

  line(tone: number, path: Point[], r: number): void {
    const curve = new THREE.CatmullRomCurve3(path.map(v));
    this.put(new THREE.TubeGeometry(curve, path.length * 3, r, 5), tone, [0, 0, 0]);
  }

  patch(tone: number, cols: number, rows: number, sample: (u: number, v: number) => Point): void {
    const g = new THREE.PlaneGeometry(1, 1, cols, rows);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(i, ...sample((i % (cols + 1)) / cols, Math.floor(i / (cols + 1)) / rows));
    }
    g.computeVertexNormals();
    this.put(g, tone, [0, 0, 0]);
  }

  finish(root: THREE.Object3D, name: string): void {
    if (!this.parts.length) return;
    const geometry = mergeGeometries(this.parts);
    if (!geometry) throw new Error(`[art] Cannot batch ${name}`);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.77, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    root.add(mesh);
    this.parts = [];
  }
}

/** The same enamel compass rose marks the keeper's buildings and tools. */
export function windRose(batch: CoastalCraft, at: Point, yaw: number, radius: number): void {
  const { tar, brass, sea, enamel, patina } = paint;
  const point = (x: number, y: number, z: number): Point => [
    at[0] + radius * (Math.cos(yaw) * x + Math.sin(yaw) * z),
    at[1] + radius * y,
    at[2] + radius * (Math.cos(yaw) * z - Math.sin(yaw) * x),
  ];
  batch.rod(tar, point(0, 0, -0.16), point(0, 0, 0), radius, 32);
  batch.rod(brass, at, point(0, 0, 0.05), radius * 0.96, 32);
  batch.rod(sea, point(0, 0, 0.05), point(0, 0, 0.07), radius * 0.89, 32);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const ray = (x: number, y: number, z: number) =>
      point(x * Math.cos(a) - y * Math.sin(a), y * Math.cos(a) + x * Math.sin(a), z);
    const length = i % 2 ? 0.51 : 0.84;
    for (const side of [-1, 1]) {
      batch.patch(side < 0 ? enamel : patina, 1, 1, (u, v) =>
        v ? ray(side * u * 0.008, length, 0.08) : ray(side * u * 0.114, 0.13, u ? 0.08 : 0.18));
    }
  }
  batch.rod(brass, at, point(0, 0, 0.2), radius * 0.17, 12);
}
