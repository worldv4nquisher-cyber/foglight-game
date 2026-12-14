import * as THREE from 'three';
import { CoastalCraft, paint, windRose, type Point } from '../coastalCraft';
import { S2, slopeY } from './layout';

const { sea, patina, flax, tar, pine, oak, enamel, brass, bottle, red, leaf, sage } = paint;

function slateRoof(batch: CoastalCraft, side: number): void {
  // Lapped slate courses follow the sag of the existing roof.
  for (let course = 0; course < 10; course++) {
    const offset = (course % 2) * 0.251;
    for (let i = 0; i < 17; i++) {
      const x = -6.27 + i * 0.5 + offset;
      if (x + 0.49 > 2.3) continue;
      const tint = [0x485862, 0x515f66, 0x51656d, 0x414e57][(i * 13 + course * course + Math.floor(i / 3)) % 4]!;
      batch.patch(tint, 2, 2, (u, v) => {
        const xx = x + u * 0.495;
        const run = course * 0.334 + v * 0.365;
        const sag = -0.05 * Math.sin(Math.PI * (xx + 6.3) / 8.6) * Math.sin(Math.PI * Math.min(1, run / 3.08));
        return [xx, S2.house.ridge + 0.222 - run * 0.9 + sag + v * 0.039, 1 + side * run];
      });
    }
  }
}

function elevation(batch: CoastalCraft): void {
  for (const side of [-1, 1]) slateRoof(batch, side);
  // Storm shutters and drip ledges; the west observation window remains clear.
  const win = S2.openings.winS2!;
  for (const side of [-1, 1]) {
    const x = (win.a + win.b) / 2 + side * 0.74;
    batch.box(sea, [x, 4.49, -2.05], [0.494, 1.25, 0.125]);
    for (let j = 0; j < 9; j++) {
      batch.put(new THREE.BoxGeometry(0.38, 0.09, 0.052).rotateX(0.42), patina, [x, 4.09 + j * 0.1, -2.12]);
    }
    for (const h of [4.09, 4.91]) batch.box(tar, [x - side * 0.18, h, -2.17], [0.24, 0.052, 0.035]);
  }
  batch.box(enamel, [-0.85, 3.9, -2.086], [1.28, 0.103, 0.25]);
  for (const h of [0.24, 3.05]) {
    for (const [a, b] of [[-5.88, -4.68], [-3.52, 1.48]] as const) {
      batch.box(sea, [(a + b) / 2, h, -2.038], [b - a, 0.17, 0.09]);
    }
  }
  for (const x of [-4.71, -3.49]) {
    batch.box(sea, [x, 1.135, -2.044], [0.18, 2.27, 0.13]);
    batch.box(patina, [x, 2.08, -2.11], [0.258, 0.29, 0.074]);
    batch.rod(brass, [x, 2.11, -2.125], [x, 2.11, -2.17], 0.065, 8);
  }
  batch.box(oak, [-4.1, 2.265, -2.068], [1.77, 0.184, 0.255]);
  batch.box(enamel, [-4.1, 2.382, -2.11], [1.91, 0.071, 0.27]);
  windRose(batch, [-4.1, 3.05, -2.105], Math.PI, 0.555);

  const gable = S2.house.x0;
  batch.box(sea, [gable - 0.043, 5.6, 1], [0.167, 0.204, 5.95]);
  for (const side of [-1, 1]) {
    batch.rod(sea, [gable - 0.07, 8.22, 1], [gable - 0.07, 5.55, 1 + side * 2.94], 0.104);
    batch.rod(oak, [gable - 0.082, 5.6, 1], [gable - 0.082, 6.95, 1 + side * 1.41], 0.089);
  }
  windRose(batch, [gable - 0.128, 6.62, 1], -Math.PI / 2, 0.665);
}

function trellis(batch: CoastalCraft): void {
  // Bent leaf pairs facing out of the trellis. Vary both the curl and the foliage density.
  for (let i = 0; i < 7; i++) {
    const x = -2.79 + i * 0.54;
    batch.box(oak, [x, 1.51, -2.065], [0.047, 2.98, 0.058]);
    const h = 1.92 + 0.95 * Math.cos(i * 1.36);
    const stem = (t: number): Point => [x + 0.13 * Math.sin(t * 11 + i), t * h, -2.136 - t * 0.05];
    batch.line(bottle, Array.from({ length: 12 }, (_, j) => stem(j / 11)), 0.02);
    for (let j = Math.ceil(0.39 / h * 28); j <= 28; j++) {
      const [a, y, z] = stem(j / 28), k = j * 2.47 + i * 0.74;
      const dx = 0.38 * Math.cos(k), lift = 0.24 * Math.sin(k);
      batch.patch(j % 4 === 0 ? sage : j % 3 === 0 ? bottle : leaf, 2, 3, (u, v) => {
        const s = Math.sin(0.07 + v * 3) * (u - 0.5);
        return [a + dx * v - lift * s, y + lift * v + dx * s - v * v * 0.134,
          z - 0.128 * v - 0.11 * Math.abs(s) + 0.07 * Math.sin(k) * v];
      });
    }
  }
  for (let j = 0; j < 6; j++) batch.box(pine, [-1.17, 0.36 + j * 0.47, -2.11], [3.38, 0.05, 0.044]);
}

function garden(batch: CoastalCraft): void {
  // A bed of upright chard behind loose, curled cabbage heads.
  for (const [bed, tall] of [[S2.props.bedA!, true], [S2.props.bedB!, false]] as const) {
    const [cx, cz, , depth, h] = bed;
    const rows = tall ? 5 : 3;
    for (let i = 0; i < rows * 2; i++) {
      const x = cx + (i % 2 ? 0.207 : -0.207) + 0.047 * Math.sin(3.7 * i);
      const z = cz + (Math.floor(i / 2) / (rows - 1) - 0.5) * (depth - 0.78) + 0.065 * Math.cos(i * 4);
      const size = 0.9 + 0.22 * Math.cos(i * 17);
      if (!tall) {
        batch.put(new THREE.SphereGeometry(0.156 * size, 11, 7).scale(0.91, 1.03, 0.91),
          0x98ab72, [x, h + 0.074 * size, z]);
      }
      for (let j = 0; j < (tall ? 7 : 12); j++) {
        const a = i * 1.19 + j * 2.4, inner = j / (tall ? 7 : 12);
        const reach = size * (0.23 - inner * 0.22);
        const lift = size * ((tall ? 0.37 : 0.19) + inner * 0.182 + 0.049 * Math.sin(a * 3));
        const tone = tall ? (j % 3 ? 0x749959 : 0x934552) : inner > 0.65 ? 0xabb877 : j % 2 ? 0x54796b : sage;
        batch.patch(tone, 6, 7, (u, v) => {
          const s = u * 2 - 1, blade = Math.sin(0.09 + 2.25 * v);
          const width = s * (tall ? 0.088 : 0.127) * size * blade * (1 + 0.105 * Math.sin(v * 17 + a));
          const r = v * reach + (tall ? 0.034 : 0.121) * Math.sin(v * Math.PI) - s * s * blade * 0.051;
          return [x + Math.sin(a) * r + Math.cos(a) * width,
            h - 0.113 + lift * v + (1 - inner) * 0.102 * Math.sin(v * 3.5) - s * s * v * 0.053,
            z + Math.cos(a) * r - Math.sin(a) * width];
        });
      }
    }
  }
}

function wallFoot(batch: CoastalCraft): void {
  // Here the level north wall crosses the falling ground and ends beyond the turf lip.
  const z = S2.northWall.z[0];
  for (let x = S2.slope.x[0]; x < 15.6; x += 0.49) {
    const height = 0.37 - slopeY(x) + Math.max(0, x - 13) * 0.51;
    batch.box(0x474c50, [x, 0.075 - height / 2, z + 0.26], [0.58, height, 0.55]);
    for (let k = 0; k < 3; k++) {
      const y = 0.08 - height * (0.2 + k * 0.31);
      const g = new THREE.DodecahedronGeometry(1).scale(0.48, height * 0.32, 0.43 + k * 0.28);
      g.rotateY(0.23 * Math.cos(x + k));
      batch.put(g, k ? 0x464d4e : 0x596258, [x, y, z + 0.023]);
    }
  }
}

function verges(batch: CoastalCraft): void {
  let seed = 2741;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function tuft(x: number, z: number, height: number) {
    for (let k = 0; k < 8; k++) {
      const a = k * 2.4 + x, lean = 0.05 + random() * height;
      const h = height * (0.44 + random() * 0.56);
      batch.patch(k % 3 ? leaf : random() > 0.5 ? sage : 0xb29c64, 1, 2, (u, v) => {
        const s = (u - 0.5) * 0.04 * (1.05 - v);
        return [x + Math.cos(a) * v * lean + Math.sin(a) * s - v * v * 0.096,
          -0.052 + h * Math.sin(v * 1.93) + v * 0.05, z + Math.sin(a) * v * lean - Math.cos(a) * s];
      });
    }
  }

  // Irregular exposed earth and chips between the turf and the two courses of flagstones.
  function gravel(x: number, z: number, r: number, tone: number, top: number) {
    const aspect = 0.45 + random() * 0.54;
    batch.patch(tone, 7, 2, (u, v) => {
      const a = u * 2 * Math.PI;
      const w = r * (v === 1 ? 0.02 : 1 - v * 0.38) * (1 + 0.18 * Math.sin(3 * a + x * 5));
      return [x + w * Math.cos(a), top - (1 - v) ** 3 * 0.081, z + w * Math.sin(a) * aspect];
    });
  }
  function path(points: [number, number][], halfWidth: number) {
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1]!, [bx, bz] = points[i]!;
      const dx = bx - x, dz = bz - z, length = Math.hypot(dx, dz);
      for (const side of [-1, 1]) {
        for (let t = 0; t < 1; t += 0.17 / length) {
          const edge = side * (halfWidth + random() * 0.21);
          const px = x + t * dx - dz / length * edge, pz = z + t * dz + dx / length * edge;
          gravel(px, pz, 0.14 + random() * 0.23, random() < 0.5 ? 0x5e5749 : 0x504b40, 0.012 + random() * 0.007);
          gravel(px + random() * 0.32 - 0.16, pz + 0.11, 0.036 + random() * 0.092,
            random() < 0.4 ? 0x8a8270 : 0x5f686a, 0.026 + random() * 0.017);
          if (random() < 0.35) tuft(px - side * dz / length * 0.226, pz + side * dx / length * 0.226, random() * 0.17 + 0.068);
        }
      }
    }
  }
  path([[0, -13.35], [-0.35, -10.2], [-1.5, -7.2], [-3, -4.6], [-4.1, -2]], 0.525);
  path([[-1, -11.6], [-3.6, -10.6], [-6.6, -9.4], [-9, -8.3]], 0.45);
  path([[-6.2, 5.15], [-3.6, 5.2], [0.62, 5.2], [0.62, 4]], 0.45);

  // Clumps of salt grass collect at the foot of the house, walls and raised beds.
  for (const [x, z, dx, dz] of [[-3, -2.36, 4.2, 0], [-5.86, -7.92, 0, 5.8],
    [0.98, -10.36, 0, 5.4], [2.47, -10.5, 0, 5.7], [-14.3, -7.27, 4.45, 0],
    [-14.2, 8.81, 4.3, 0], [-14.3, -7.3, 0, 16]] as const) {
    for (let t = 0; t < 1; t += 0.165 / Math.hypot(dx, dz)) {
      const px = x + dx * t + random() * 0.38 - 0.19, pz = z + dz * t + random() * 0.38 - 0.19;
      gravel(px, pz, 0.14 + 0.22 * random(), 0x444939, 0.018 + random() * 0.025);
      if (random() < 0.79) tuft(px, pz, 0.14 + random() * 0.32);
    }
  }
  // Break up the verge with patches of small pale flowers between the stones.
  for (const [x, z] of [[0.62, -8.72], [0.75, -5.15], [-1.88, -2.68], [-5.39, -6.62],
    [-5.14, -3.54], [2.72, -3.6], [3.94, -1.82]] as const) {
    for (let i = 0; i < 19; i++) {
      const px = x + random() * 0.72 - 0.36, pz = z + random() * 1.36 - 0.68;
      const h = 0.13 + random() * 0.17;
      tuft(px, pz, h * 0.71);
      if (i % 3) continue;
      batch.rod(leaf, [px, -0.05, pz], [px - 0.06, h, pz], 0.006, 4);
      batch.put(new THREE.SphereGeometry(0.039, 6, 4).scale(1, 0.61, 1),
        i % 2 ? 0xc59789 : enamel, [px - 0.06, h, pz]);
    }
  }
}

function yard(batch: CoastalCraft): void {
  // The salvaged lamp on cribbing has the same oxidised rim as the tower gallery.
  const [cx, cz] = S2.props.lanternHead!;
  for (const [h, r, tone] of [[0.33, 0.827, brass], [0.72, 0.808, patina], [1.92, 0.79, sea], [2.026, 0.85, brass]] as const) {
    batch.put(new THREE.TorusGeometry(r, 0.035, 6, 32).rotateX(Math.PI / 2), tone, [cx, h, cz]);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const p = (r: number, y: number): Point => [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
    batch.line(patina, [p(0.84, 2.03), p(0.63, 2.36), p(0.31, 2.59), p(0.08, 2.65)], 0.022);
    batch.rod(brass, p(0.74, 0.74), p(0.74, 0.88), 0.052);
  }
  for (const x of [-12.3, -10.2]) {
    batch.box(sea, [x, 1.93, -6.45], [0.19, 0.24, 0.19]);
    batch.rod(brass, [x, 1.94, -6.32], [x, 1.94, -6.58], 0.058, 6);
  }
  // Back of the shed, seen from the entrance: hanging coils of spare running rigging.
  batch.box(oak, [-11.25, 1.99, -7.82], [2.31, 0.13, 0.11]);
  for (const x of [-12, -11.52, -10.79]) {
    batch.rod(tar, [x, 1.99, -7.82], [x, 1.99, -8.022], 0.034);
    for (let j = 0; j < 4; j++) {
      batch.put(new THREE.TorusGeometry(0.168, 0.019, 5, 16).scale(1, 1.59, 1), flax, [x + 0.015 * Math.sin(j), 1.682, -7.89 - j * 0.034]);
    }
  }
}

function crock(batch: CoastalCraft, x: number, y: number, z: number, tone: number, h: number): void {
  const profile = [[0.23, 0], [0.29, 0.04], [0.33, 0.55], [0.3, 0.71], [0.16, 0.84], [0.16, 1], [0, 1]] as const;
  batch.put(new THREE.LatheGeometry(profile.map(([r, t]) => new THREE.Vector2(r * h, t * h)), 14), tone, [x, y, z]);
  batch.rod(brass, [x, y + h * 0.92, z], [x, y + h, z], h * 0.2, 12);
  batch.rod(pine, [x, y + h, z], [x, y + h * 1.07, z], h * 0.11, 10);
  batch.rod(tone === enamel ? sea : enamel, [x, y + h * 0.28, z], [x, y + h * 0.46, z], h * 0.332, 14);
}

function home(batch: CoastalCraft): void {
  const mantle = S2.furniture.chimney.x[1];
  windRose(batch, [mantle + 0.041, 1.91, 1], Math.PI / 2, 0.315);
  for (const y of [0.896, 1.312, 1.662]) {
    for (let i = 0; i < 5; i++) {
      const x = -4.78 + i * 0.22;
      if (i === 2 || (i === 4 && y > 1)) continue;
      crock(batch, x, y, 3.24, i % 2 ? bottle : enamel, 0.213 + Math.sin(i + y * 6) * 0.065);
    }
    for (let j = 0; j < 3; j++) {
      const base = y + j * 0.023;
      batch.rod(j === 1 ? sea : enamel, [-4.34, base, 3.25], [-4.34, base + 0.023, 3.25], 0.08, 16, 0.105);
    }
  }
  // Upstairs: the keeper's framed seascape, with a tiny white tower above a dark headland.
  batch.box(oak, [-3.86, 4.66, 3.37], [1.55, 1.04, 0.08]);
  batch.box(flax, [-3.86, 4.66, 3.322], [1.45, 0.935, 0.019]);
  batch.box(patina, [-3.86, 4.66, 3.308], [1.32, 0.82, 0.014]);
  batch.box(sea, [-3.86, 4.37, 3.297], [1.32, 0.24, 0.012]);
  batch.rod(enamel, [-3.55, 4.84, 3.3], [-3.55, 4.84, 3.287], 0.104, 24);
  batch.patch(tar, 22, 1, (u, v) => [-4.52 + 1.14 * u, 4.25 + v * (0.35 - 0.31 * u + 0.06 * Math.sin(u * 6)), 3.277]);
  batch.rod(enamel, [-4.19, 4.59, 3.289], [-4.19, 4.88, 3.289], 0.041, 8, 0.026);
  batch.box(red, [-4.19, 4.895, 3.282], [0.086, 0.052, 0.062]);
  // Bound volumes stacked on the chest, out of the desk's interaction area.
  for (let i = 0; i < 4; i++) {
    const book: Point = [-2.59, 3.559 + i * 0.07, 2.9];
    const yaw = Math.sin(i * 2.6) * 0.21;
    batch.box(i % 2 ? sea : red, book, [0.29, 0.07, 0.385], yaw);
    batch.box(enamel, book, [0.292, 0.051, 0.354], yaw);
  }
}

export function buildKeeperDetails(root: THREE.Group): void {
  const batch = new CoastalCraft();
  const terrain = root.getObjectByName('env-clifftop-s2');
  if (root.getObjectByName('env-keeper-house-ch1')) {
    elevation(batch);
    trellis(batch);
    batch.finish(root, 's2-storm-trim');
  }
  if (terrain) wallFoot(batch);
  if (root.getObjectByName('env-repair-yard-s2')) {
    garden(batch);
    if (terrain) verges(batch);
    yard(batch);
  }
  batch.finish(root, 's2-garden-and-rigging');
  if (root.getObjectByName('env-keeper-house-ch1-interior')) {
    home(batch);
    batch.finish(root, 's2-keepers-belongings');
    // Short-range, cool window bounce only; no warm light before the lantern.
    for (const at of [[-2.8, 1.76, 2.99], [-4.95, 4.43, -0.35]] as const) {
      const light = new THREE.PointLight(0xc4d7e7, 6, 4.4);
      light.position.fromArray(at);
      root.add(light);
    }
  }
  if (root.getObjectByName('env-cellar-s2')) {
    // Keep the 1.10 m shelf completely clear for the key, sketch and pickup animation.
    for (const y of [0.365, 0.735, 1.515]) {
      for (let i = 0; i < 4; i++) {
        if (y > 1 && i === 0) continue;
        crock(batch, -2.35, S2.cellar.floorY + y, 1.22 + i * 0.247, i % 2 ? bottle : oak, 0.24 + 0.046 * Math.cos(i + y));
      }
    }
    batch.finish(root, 's2-cellar-stores');
  }
}
