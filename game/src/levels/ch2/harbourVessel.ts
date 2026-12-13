import * as THREE from 'three';
import { v, type Whitebox } from './geometry';
import type { Point } from './layout';
import { marketCanvas } from './canvas';

export const SHIP_STATIONS = [[-29, 3.1, -0.1], [-23, 6.2, 0], [-15, 7.0, 0], [0, 7.2, 0], [14, 6.55, 0.15], [24, 3.8, 0.9], [31, 0.35, 2.5]] as const;
export type Station = readonly [number, number, number];
export const FOREDECK_START = 16;

export function shipOpening(side: number, span: number, band: number): boolean {
  return (span === 3 && (band === 0 || (side === 1 && band === 1))) || (span === 2 && side === 1 && band === 0);
}

function profile(z: number, index: 1 | 2): number {
  const steps = SHIP_STATIONS;
  const i = Math.max(0, steps.findIndex(([s]) => s >= z) - 1);
  const a = steps[i]!, b = steps[i + 1]!;
  const prev = steps[i - 1] ?? a, next = steps[i + 2] ?? b;
  const t = (z - a[0]) / (b[0] - a[0]);
  const m0 = (b[index] - prev[index]) / (b[0] - prev[0]) * (b[0] - a[0]);
  const m1 = (next[index] - a[index]) / (next[0] - a[0]) * (b[0] - a[0]);
  return (2 * t ** 3 - 3 * t ** 2 + 1) * a[index] + (t ** 3 - 2 * t ** 2 + t) * m0
    + (-2 * t ** 3 + 3 * t ** 2) * b[index] + (t ** 3 - t ** 2) * m1;
}

export function hullPoint(side: number, z: number, h: number): Point {
  const breadth = profile(z, 1) * (1 - 0.98 * h ** 2.4);
  const rise = profile(z, 2);
  const forefoot = THREE.MathUtils.smoothstep(z, 19, 31) * 4.2 * h ** 2;
  return [side * breadth, rise * (1 - h) + 0.68 - 10.75 * h + forefoot - 0.55 * h * z / 31, z];
}

function hullMesh(): THREE.Mesh {
  const pos: number[] = [], paint: number[] = [], faces: number[] = [];
  const primer = new THREE.Color(0x8d5144), topsides = new THREE.Color(0x59666a);
  const oxide = new THREE.Color(0x925236), pale = new THREE.Color(0xb9b5a3), keel = new THREE.Color(0x393537);
  const color = new THREE.Color();
  const bands = [0, 0.177, 0.779, 1] as const;
  for (const side of [-1, 1]) for (let span = 0; span < SHIP_STATIONS.length - 1; span++) {
    const start = SHIP_STATIONS[span]![0], end = SHIP_STATIONS[span + 1]![0];
    const nx = Math.ceil((end - start) * 4.5);
    for (let band = 0; band < 3; band++) {
      if (shipOpening(side, span, band)) continue;
      const a = bands[band]!, b = bands[band + 1]!, ny = Math.ceil((b - a) * 49);
      const base = pos.length / 3;
      for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) {
        const z = THREE.MathUtils.lerp(start, end, x / nx), h = THREE.MathUtils.lerp(a, b, y / ny);
        pos.push(...hullPoint(side, z, h));
        const plate = Math.floor((z + 30) / 3.1);
        const streak = Math.pow(Math.max(0, Math.sin(z * 6.3 + side + 2 * Math.sin(z * 1.1))), 7);
        const length = 0.24 + (Math.sin(plate * 19.1) + 1) * 0.23;
        color.copy(h < 0.64 ? topsides : primer).multiplyScalar(0.91 + 0.08 * Math.sin(plate * 2.36) + 0.045 * Math.cos(h * 37));
        color.lerp(oxide, Math.min(0.8, (streak * 0.84 + 0.12) * (1 - THREE.MathUtils.smoothstep(h, 0.1, length))));
        color.lerp(keel, THREE.MathUtils.smoothstep(h, 0.76, 0.96));
        if (h > 0.067 && h < 0.122) color.lerp(pale, 0.77 - streak * 0.42);
        paint.push(color.r, color.g, color.b);
        if (x && y) {
          const d = base + y * (nx + 1) + x, c = d - 1, b0 = d - nx - 1, a0 = b0 - 1;
          if (side < 0) faces.push(a0, c, d, a0, d, b0);
          else faces.push(a0, d, c, a0, b0, d);
        }
      }
    }
  }
  const cap = pos.length / 3;
  for (let i = 0; i <= 24; i++) {
    const h = i / 24;
    for (const side of [-1, 1]) {
      pos.push(...hullPoint(side, 31, h));
      color.copy(h < 0.64 ? topsides : primer).lerp(keel, THREE.MathUtils.smoothstep(h, 0.76, 0.96));
      paint.push(color.r, color.g, color.b);
    }
    const n = cap + i * 2;
    if (i) faces.push(n - 2, n, n + 1, n - 2, n + 1, n - 1);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  geom.setIndex(faces);
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.82, metalness: 0.15 }));
  mesh.name = 'north-herring-riveted-shell';
  return mesh;
}

const IRON = 0x364749, COPPER = 0x416764, RED = 0xa74932, FLAX = 0xe2c899;

function market(w: Whitebox, ship: THREE.Group): void {
  const tents = [marketCanvas(RED), marketCanvas(0x317b75)];
  const light = new THREE.CylinderGeometry(0.14, 0.1, 0.28, 6);
  const fish = new THREE.OctahedronGeometry();
  const wood = [0x806453, 0x8d7059, 0x977959, 0x705647];
  for (let i = 0; i < 32; i++) {
    const x = (i - 15.5) * 0.4;
    for (const [base, end] of [[-21.5, 5.5], [-15.5, 15.5]] as const) {
      if (end > 10 && Math.abs(x) > 5.7) continue;
      let start: number = base;
      for (let j = 0; start < end; j++) {
        const stop = Math.min(end, start + (j ? 6 : 2 + i % 5));
        w.box(ship, [x, (end > 10 ? -4.7 : 0) + 0.004, (start + stop) / 2],
          [0.389, 0.022, stop - start - 0.018], wood[(i * 7 + j * 3 + Math.floor(i / 3)) % 4]!);
        start = stop;
      }
    }
  }
  for (let i = 1; i < 6; i++) {
    const z = -19 + i * 3.2;
    w.shape(ship, tents[i % 2]!, 0xffffff, [0.8, 2.54, z], [6.1, 1, 3.14]);
    for (const x of [-2, 3.6]) {
      w.box(ship, [x, 1.26, z], [0.12, 2.52, 0.12], IRON);
      w.box(ship, [x, 2.43, z], [0.14, 0.12, 3.2], COPPER);
      w.box(ship, [x, 0.15, z], [0.21, 0.3, 0.21], RED);
      w.beam(ship, [x, 2.47, z], [0.8, 3.11, z], 0.085, IRON);
      for (const s of [-1, 1]) w.beam(ship, [x, 1.81, z], [x, 2.43, z + s * 0.7], 0.08, IRON);
    }
    w.box(ship, [0.8, 3.12, z], [0.1, 0.12, 3.2], IRON);
    for (const side of [-1, 1]) {
      w.box(ship, [-3.9 + side * 0.56, 0.43, z], [0.09, 0.88, 1.1], IRON);
      w.beam(ship, [-4.46, 0.06, z + side * 0.53], [-3.34, 0.78, z + side * 0.53], 0.09, FLAX);
    }
  }
  // Empty brine trays and the last salted herring below deck.
  for (const z of [-14, -9, -4, 1, 6, 11]) {
    if (z <= 1) w.box(ship, [0, -0.49, z], [12.6, 0.28, 0.22], IRON);
    for (const side of [-1, 1]) {
      if (side === 1 && z > 0) continue;
      w.beam(ship, [side * 5.68, -4.7, z], [side * 6.25, -0.43, z], 0.21, IRON);
      w.beam(ship, [side * 6.1, -1.73, z], [side * 4.94, -0.43, z], 0.16, COPPER);
    }
    for (const x of [-3.9, 1.25]) {
      for (let j = 0; j < 5; j++) w.box(ship, [x, -4.51, z + (j - 2) * 0.205], [1.8, 0.085, 0.193], wood[j % wood.length]!);
      for (const s of [-1, 1]) {
        w.box(ship, [x, -3.98, z + s * 0.53], [1.97, 0.15, 0.09], IRON);
        w.beam(ship, [x + 0.84 * s, -4.59, z + 0.5 * s], [x - 0.84 * s, -3.99, z + 0.5 * s], 0.085, wood[2]!);
        w.box(ship, [x + 0.84 * s, -4.18, z], [0.09, 0.14, 1.1], COPPER);
        w.box(ship, [x + s * 1.05, -3.7, z], [0.09, 0.24, 1.32], COPPER);
        w.box(ship, [x, -3.7, z + s * 0.59], [2.04, 0.26, 0.09], 0x98785b);
        w.box(ship, [x, -3.62, z + s * 0.59], [0.52, 0.17, 0.11], FLAX);
      }
      for (let j = -1; j <= 1; j++) {
        const cx = x + j * 0.62;
        w.box(ship, [cx, -3.62, z], [0.52, 0.26, 0.86], 0x496767);
        for (const s of [-1, 1]) w.box(ship, [cx + s * 0.244, -3.49, z], [0.04, 0.07, 0.86], FLAX);
        if (Math.sin(z + cx) > 0.2) continue;
        w.shape(ship, fish, 0xb1c7bc, [cx, -3.416, z], [0.13, 0.076, 0.3]);
        w.shape(ship, fish, COPPER, [cx, -3.39, z - 0.28], [0.11, 0.04, 0.09]);
        w.shape(ship, fish, IRON, [cx, -3.367, z + 0.15], [0.021, 0.013, 0.021]);
      }
      if (z > 1) continue;
      w.box(ship, [x, -1, z], [0.034, 0.86, 0.034], IRON);
      w.shape(ship, light, 0xe8ae62, [x, -1.51, z]);
      w.shape(ship, light, COPPER, [x, -1.34, z], [1, 0.32, 1]);
      w.shape(ship, light, COPPER, [x, -1.66, z], [0.85, 0.22, 0.85]);
      for (const dx of [-0.1, 0.1]) w.box(ship, [x + dx, -1.5, z], [0.021, 0.32, 0.023], COPPER);
    }
  }
}

function foredeck(w: Whitebox, ship: THREE.Group): void {
  const vertices: number[] = [], paint: number[] = [];
  const planks = [0x826653, 0x8d7059, 0x765c4b, 0x90735e].map(c => new THREE.Color(c));
  const corner = (side: number, z: number): Point => {
    const [x, y] = hullPoint(side, z, 0);
    return [x, (y - 0.32) * THREE.MathUtils.smoothstep(z, FOREDECK_START, 19), z];
  };
  for (let z = FOREDECK_START; z < 31; z += 0.5) {
    const a = corner(-1, z), b = corner(1, z), c = corner(1, z + 0.5), d = corner(-1, z + 0.5);
    vertices.push(...a, ...d, ...c, ...a, ...c, ...b);
    const tint = planks[2 * z % planks.length]!;
    for (let i = 0; i < 6; i++) paint.push(tint.r, tint.g, tint.b);
  }
  const deck = new THREE.BufferGeometry();
  deck.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  deck.computeVertexNormals();
  deck.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3));
  w.shape(ship, deck, 0xffffff, [0, 0, 0], [1, 1, 1], true);
  for (const side of [-1, 1]) {
    for (let z = 14; z < 31; z += 1.5) {
      const a = hullPoint(side, z, 0), b = hullPoint(side, Math.min(31, z + 1.5), 0);
      w.rail(ship, a, b, IRON);
      w.beam(ship, [a[0], a[1] + 0.44, a[2]], [b[0], b[1] + 0.44, b[2]], 0.057, IRON);
    }
  }
  w.rail(ship, hullPoint(-1, 31, 0), hullPoint(1, 31, 0), IRON);
}

export function dressVessel(w: Whitebox, ship: THREE.Group): void {
  ship.add(hullMesh());
  market(w, ship);
  const steel = 0x514f49, stripe = 0xb3ad92, wood = 0x776758, oxide = 0x825143, window = 0x394f59;
  const rivet = new THREE.OctahedronGeometry(1), rim = new THREE.TorusGeometry(1, 0.14, 5, 13);
  const cylinder = new THREE.CylinderGeometry(1, 1.1, 1, 18);
  for (const side of [-1, 1]) {
    for (const h of [0.04, 0.35, 0.62]) {
      for (let z = -28; z < 31; z++) {
        if (shipOpening(side, SHIP_STATIONS.findIndex(([s]) => s > z) - 1, h < 0.17 ? 0 : 1)) continue;
        w.beam(ship, hullPoint(side, z, h), hullPoint(side, z + 1, h), h < 0.17 ? 0.15 : 0.07, steel);
      }
    }
    for (let z = -27; z < 30; z += 1.45) {
      const span = SHIP_STATIONS.findIndex(([s]) => s > z) - 1;
      const end = Math.min(z + 1.43, SHIP_STATIONS[span + 1]![0]);
      const a = hullPoint(side, z, 0), b = hullPoint(side, end, 0);
      if (z < 14 && !shipOpening(side, span, 0)) {
        w.beam(ship, a, b, 0.15, stripe);
        w.beam(ship, [a[0], a[1], a[2]], [a[0], a[1] + 0.89, a[2]], 0.075, steel);
        for (const dy of [0.44, 0.9]) w.beam(ship, [a[0], a[1] + dy, a[2]], [b[0], b[1] + dy, b[2]], 0.057, steel);
      }
      for (const h of [0.15, 0.31, 0.47, 0.64, 0.77]) {
        if (shipOpening(side, span, h < 0.177 ? 0 : 1)) continue;
        const p = hullPoint(side, z, h);
        w.shape(ship, rivet, 0x7a7564, [p[0] + side * 0.025, p[1], p[2]], [0.08, 0.052, 0.062]);
      }
    }
    for (const z of [-22, -18.6, 15.5, 18.3, 21.2, 24]) {
      const p = hullPoint(side, z, 0.193);
      const tangent = v(hullPoint(side, z + 0.1, 0.193)).sub(v(p));
      const normal = new THREE.Vector3(tangent.z * side, 0, -tangent.x * side).normalize();
      const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      const center = v(p).addScaledVector(normal, 0.065).toArray();
      w.shape(ship, rim, stripe, center, [0.3, 0.3, 0.31], false, rotation);
      w.shape(ship, rivet, window, center, [0.24, 0.24, 0.12], false, rotation);
    }
  }
  for (const z of [0.05, 13.95]) {
    const a = hullPoint(1, z, 0.02), b = hullPoint(1, z, 0.77);
    w.beam(ship, a, b, 0.23, oxide, 0.25);
    w.beam(ship, [a[0] + 0.09, a[1], z], [b[0] + 0.09, b[1], z], 0.067, stripe);
  }
  for (let z = 0; z < 14; z += 0.7) {
    const a = hullPoint(1, z, 0.78), b = hullPoint(1, z + 0.7, 0.78);
    w.beam(ship, a, b, 0.17, oxide, 0.23);
  }
  for (const z of [16.8, 20.2]) {
    const p = hullPoint(1, z, 0.11), q = hullPoint(1, z, 0.29);
    w.beam(ship, p, [q[0] + 0.15, q[1], q[2]], 0.062, wood);
    w.shape(ship, rim, 0x343839, [q[0] + 0.15, q[1], q[2]], [0.54, 0.54, 0.55], false,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.18));
  }
  foredeck(w, ship);
  for (const z of [-21, 15]) {
    const aft = z < 0, x = aft ? -1.8 : -0.45, y = aft ? 0 : 0.34;
    if (!aft) {
      w.box(ship, [x, y / 2, z], [4.3, y, 3.48], steel);
      w.shape(ship, new THREE.BoxGeometry(4.3, 3.2, 3.48), steel, [x, 1.6, z], [1, 1, 1], true, undefined, false);
    }
    w.box(ship, [x, y + 0.75, z], [4.3, 1.5, 3.48], 0x827b6c);
    w.box(ship, [x, y + 2.17, z], [4.18, 1.35, 3.47], steel);
    w.shape(ship, cylinder, 0x625e57, [x, y + 3.03, z], [2.72, 0.29, 2.14],
      false, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 18));
    for (const d of [-1, 1]) {
      for (const dx of [-1.38, 0, 1.38]) w.box(ship, [x + dx, y + 2.24, z + d * 1.75], [1.15, 0.85, 0.09], window);
      for (const dz of [-0.84, 0.84]) w.box(ship, [x + d * 2.1, y + 2.24, z + dz], [0.09, 0.85, 1.37], window);
      for (const dy of [0.23, 1.48, 1.77, 2.72]) {
        w.box(ship, [x, y + dy, z + d * 1.8], [4.47, 0.094, 0.15], dy === 1.48 ? RED : stripe);
        w.box(ship, [x + d * 2.19, y + dy, z], [0.12, 0.094, 3.59], dy === 1.48 ? RED : stripe);
      }
      for (const dz of [-1.54, 0, 1.54]) w.box(ship, [x + d * 2.14, y + 2.2, z + dz], [0.13, 1.05, 0.095], stripe);
    }
    w.beam(ship, [x, y + 3.2, z], [x, y + 5.6, z - 0.17], 0.09, steel);
  }
  w.shape(ship, cylinder, oxide, [-2.65, 3.28, 9.2], [0.89, 6.56, 0.9], true);
  for (const y of [0.23, 3.2, 5.7]) w.shape(ship, cylinder, stripe, [-2.65, y, 9.2], [1, 0.18, 1]);
  w.shape(ship, cylinder, steel, [-2.65, 6.63, 9.2], [0.97, 0.82, 0.98]);
  w.shape(ship, cylinder, 0x333a3c, [-2.65, 7.06, 9.2], [0.71, 0.12, 0.73]);
  w.beam(ship, [0, 0.9, 23.1], [0, 7.1, 23.1], 0.16, steel);
  w.shape(ship, cylinder, steel, [0, 1.4, 23.1], [0.21, 0.65, 0.21], true);
  w.beam(ship, [-1.26, 6.18, 23.1], [1.26, 6.18, 23.1], 0.12, steel);
  for (const side of [-1, 1]) {
    w.beam(ship, [side * 1.2, 6.18, 23.1], [side * 3.45, 1.28, 22], 0.055, steel);
    w.beam(ship, [0, 16.3, -0.5], [side * 5.4, 0.2, -12], 0.07, steel);
    for (const z of [-21, -11, 1, 13, 20, 25]) {
      const p = hullPoint(side, z, 0.8);
      w.beam(ship, [p[0] * 1.35, -14, z], p, 0.52, steel);
      w.beam(ship, [p[0] * 1.35, -12.2, z], [0, -10, z], 0.35, oxide);
    }
  }
  w.beam(ship, [0, 6.9, 23.1], [0, 16.3, -0.5], 0.048, steel);
  for (let i = 0; i < 15; i++) {
    const z = 21.8 - i * 1.39, y = 6.9 + (23.1 - z) * 9.4 / 23.6;
    w.beam(ship, [0, y, z], [0.29, y - 0.92 + Math.sin(i) * 0.19, z - 0.25], 0.042,
      [RED, FLAX, COPPER][i % 3]!, 0.64);
  }
}
