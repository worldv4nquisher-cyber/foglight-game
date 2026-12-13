import * as THREE from 'three';
import { CoastalCraft, paint, windRose, type Point } from '../coastalCraft';
import { pierPoint, S1 } from './layout';

const { oak, tar, oxide, flax, brass, enamel, sea, patina, red } = paint;

function pier(batch: CoastalCraft): void {
  for (const i of [0, 2, 4, 6]) {
    const z = -6.8 + i * 13.5 / 7;
    const top = S1.pier.deckY + (i ? 0.75 : 0.85);
    const post = (h: number): Point => pierPoint(z, 1.05, top + h).toArray();
    const radius = i ? 0.16 : 0.19;
    batch.rod(tar, post(-0.14), post(0.012), radius, 12);
    batch.rod(enamel, post(-0.11), post(-0.034), radius + 0.004, 12);
    batch.rod(sea, post(0.012), post(0.045), radius, 12, radius * 0.78);
    batch.rod(brass, post(0.045), post(0.063), 0.037, 6);
    if (!i) continue; // Leave the mooring knot and Xi's hands alone.
    for (let j = 0; j < 3; j++) {
      batch.put(new THREE.TorusGeometry(0.152, 0.021, 5, 14).rotateX(1.6), flax, post(-0.19 - j * 0.04));
    }
    const edge = (x: number, y: number, d: number) => pierPoint(z + d, x, y).toArray();
    for (const d of [-0.12, 0.12]) {
      batch.line(flax, [post(-0.22), edge(1.29, 2.26, d), edge(1.41, 1.9, d)], 0.024);
    }
    for (let j = 0; j < 8; j++) {
      const y = 1.97 - j * 0.13;
      batch.rod(j === 1 || j === 6 ? enamel : red, edge(1.41, y, 0), edge(1.41, y - 0.14, 0),
        0.095 + Math.sin((j + 0.5) * Math.PI / 8) * 0.088, 12);
    }
  }
  for (const z of [-4.88, -1.02, 2.84, 6.66]) {
    for (const side of [-1, 1]) {
      const at = (d: number) => pierPoint(z + d, side * 1.05, S1.pier.deckY + 0.009).toArray();
      batch.box(tar, at(0), [0.36, 0.022, 0.14], S1.pier.rotationY);
      for (const d of [-0.045, 0.045]) batch.box(brass, at(d), [0.29, 0.024, 0.012], S1.pier.rotationY);
    }
  }
}

function signalStation(batch: CoastalCraft): void {
  // The gaff is clamped onto the derrick, not planted in the walkway.
  const mast = (y: number): Point => [-11.25, y, -9.55];
  batch.rod(oak, mast(6.8), mast(10.15), 0.103, 12, 0.064);
  for (const y of [4.53, 6.5, 6.8, 8.61, 9.98]) {
    batch.rod(brass, mast(y), mast(y + 0.11), y < 6.9 ? 0.196 : 0.112, 12);
  }
  batch.rod(enamel, mast(9.36), mast(9.83), 0.083);
  batch.rod(oxide, mast(9.83), mast(10), 0.082);
  batch.put(new THREE.SphereGeometry(0.124, 10, 8), brass, mast(10.16));
  const yard = (z: number): Point => [-11.18, 8.66, -9.55 + z];
  batch.rod(oak, yard(-1.56), yard(1.56), 0.062);
  for (const side of [-1, 1]) {
    batch.rod(flax, yard(side * 1.45), mast(9.86), 0.025);
    batch.line(flax, [yard(side * 1.36), [-11.1, 6.4, -9.55 + side * 1.25], mast(4.56)], 0.024);
    batch.rod(enamel, yard(side * 1.26), yard(side * 1.53), 0.069);
  }
  // Faded swallowtail signal, cut and sewn in strips following one wind-blown surface.
  const sail = (u: number, v: number): Point => {
    const t = u * (1 - 0.33 * (1 - Math.abs(v * 2 - 1)));
    return [-11.25 + t * 0.56 + Math.sin(t * 10 + v) * t * 0.27,
      9.8 - v * 0.94 - t * 0.54 + 0.1 * Math.sin(8 * t), -9.48 + t * 3.43];
  };
  for (const [a, b, color] of [[0, 0.075, enamel], [0.075, 0.32, oxide], [0.32, 0.43, enamel], [0.43, 1, red]] as const) {
    batch.patch(color, 14, 10, (u, v) => sail(a + (b - a) * u, v));
  }
  const end: Point = [-7.6, 7.3, -12.6];
  for (const [x, y, z] of [end, [-7.6, 4.7, -12.6]] as const) {
    batch.rod(tar, [x - 0.14, y, z], [x + 0.14, y, z], 0.22, 16);
    batch.rod(brass, [x + 0.14, y, z], [x + 0.17, y, z], 0.16, 16);
    batch.rod(tar, [x + 0.17, y, z], [x + 0.21, y, z], 0.064, 6);
  }
  batch.rod(flax, [-7.6, 7.3, -12.78], [-7.6, 4.7, -12.78], 0.021);

  // Restore the ridge and lintel on the surviving face, leaving the collapsed rafters exposed.
  for (const side of [-1, 1]) {
    const foot: Point = [-18.98, 5.17, -6.5 + side * 3.33];
    batch.rod(sea, [-18.98, 7.06, -6.5], foot, 0.135, 8);
    batch.rod(enamel, [-18.89, 7.11, -6.5], [-18.89, 5.22, foot[2]], 0.041);
    batch.box(oak, [-19.22, 3.49, -6.5 + side * 0.78], [0.24, 2.18, 0.16]);
  }
  batch.box(sea, [-19.21, 4.61, -6.5], [0.29, 0.24, 2.13]);
  windRose(batch, [-19.12, 5.59, -6.5], Math.PI / 2, 0.77);
  for (const z of [-8.43, -4.55]) {
    batch.box(tar, [-19.23, 3.85, z], [0.19, 1.24, 0.82]);
    for (let j = 0; j < 8; j++) batch.box(j % 3 ? sea : patina, [-19.11, 3.36 + j * 0.14, z], [0.1, 0.11, 0.72]);
  }
}

function cliffCrown(batch: CoastalCraft): void {
  // Split the slab-like skyline into tilted, fractured crowns above the traversable cleft.
  for (const [x, z, width, top] of [[-18, 15, 6, 14], [-12, 15, 4, 16], [-6.4, 15, 3.35, 14],
    [4.7, 16, 3.7, 17], [9, 16, 4, 15], [15, 16.5, 6, 19], [23, 16, 6, 16]] as const) {
    for (let k = 0; k < 5; k++) {
      const cx = x + (k - 2) * width * 0.34, h = top + 1.6 * Math.sin(x + k * 1.27);
      const r = width * (0.41 + Math.sin(x + k) * 0.08);
      const g = new THREE.IcosahedronGeometry(1, 2);
      const pos = g.getAttribute('position');
      for (let j = 0; j < pos.count; j++) {
        const u = pos.getX(j), v = pos.getY(j), w = pos.getZ(j);
        const f = 1 + Math.sin(v * 33 + u * 2 + x) * 0.09 + Math.sin(u * 11 + w * 4) * 0.066;
        pos.setXYZ(j, r * u * f - 0.5 * v, (h - 8) * Math.min(1, 0.59 + 0.6 * v) + 0.82 * u, 2.39 * w * f);
      }
      g.computeVertexNormals();
      batch.put(g, k % 2 ? 0x45494b : 0x4c5153, [cx, 8, z]);
    }
  }
}

function shoreStrata(batch: CoastalCraft): void {
  // Sheared bedding planes, with their lower lips darkened by the high water line.
  function shale(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number) {
    const phase = x * 3.7 + z * 1.2 + y * 5;
    const tone = y < 0.65 ? 0x343e40 : Math.sin(phase) > 0 ? 0x54595b : 0x666a6a;
    const g = new THREE.IcosahedronGeometry(1, 1).rotateY(phase);
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getY(i), a = pos.getZ(i);
      const split = Math.sin(phase + 6 * a + 3 * u);
      const s = w * (u + 0.23 * v + 0.093 * split);
      const t = d * (a * (1 + 0.21 * split) + 0.16 * u);
      const rise = THREE.MathUtils.clamp(v, -0.56, 0.52) + 0.06 * split + 0.12 * a;
      pos.setXYZ(i, s, h * rise + s * (0.135 + 0.09 * Math.sin(z)), t);
    }
    g.computeVertexNormals();
    batch.put(g.rotateY(-yaw), tone, [x, y, z]);
  }

  // Keep the layers below the walkable spine, widening only at the wet sand.
  for (let i = 1; i < S1.ridge.length; i++) {
    const [x, top, z] = S1.ridge[i - 1]!, [bx, end, bz] = S1.ridge[i]!;
    const yaw = Math.atan2(bz - z, bx - x);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 5; k++) {
        const f = 0.5 + 0.11 * Math.sin(k * 5 + i);
        const edge = side * S1.ridgeWidth / 2;
        const cx = x + (bx - x) * f - Math.sin(yaw) * edge;
        const cz = z + (bz - z) * f + Math.cos(yaw) * edge;
        const y = Math.min(top, end) * (0.062 + k * 0.178);
        shale(cx, y, cz, 1.79, 0.51 + 0.1 * Math.sin(i + k), k ? 0.24 : 0.43, yaw);
        shale(cx - 0.83 * Math.cos(yaw), y, cz - 0.83 * Math.sin(yaw), 0.61, 0.45, k ? 0.32 : 0.65, yaw);
      }
    }
  }
  // Offset clusters at the foot of the far cliff, away from the raft berth.
  for (let i = 0; i < 13; i++) {
    const x = -5.6 - 1.65 * i;
    const height = 5.6 + 1.48 * Math.cos(i * 1.51) + 0.75 * Math.sin(i * 4);
    for (let y = 0; y < height;) {
      const thick = 0.46 + 1.36 * (0.5 + 0.5 * Math.cos(y * 3 + i));
      shale(x + Math.sin(i + y * 1.9) * 0.51, y, 12.53, 1.82 + 0.61 * Math.cos(i + y),
        thick * 1.55, (i > 8 ? 2.5 : 1.25) * (1 - y * 0.088), 0.19 * Math.sin(i));
      y += thick;
    }
  }
  for (let i = 0; i < 12; i++) {
    const z = -14 + i * 2.16, h = 3.1 + 0.138 * z + 0.74 * Math.cos(z);
    shale(-26, h * 0.44, z, 3, h * 1.4, 2.65, 1.24);
    shale(-28.4, h, z, 2.81, h * 0.98, 3.16, 1.1);
  }
}

function berth(batch: CoastalCraft): void {
  // Painted fender heads pick out both edges of the berth at either tide.
  for (const [z, sign] of [[S1.channel.z[0], 1], [S1.channel.z[1], -1]] as const) {
    for (const x of [S1.farSteps.x[0] + 0.22, S1.farSteps.x[1] - 0.22]) {
      for (const [y, color] of [[1.33, oxide], [1.6, enamel], [1.87, oxide], [2.03, tar]] as const) {
        batch.box(color, [x, y, z + sign * 0.055], [0.185, y > 2 ? 0.08 : 0.132, 0.185]);
      }
    }
  }
  for (const x of [-2.71, 0.87]) {
    batch.rod(oak, [x, 2.16, 12.48], [x, 3.68, 12.48], 0.106);
    for (let i = 0; i < 4; i++) {
      batch.rod(i % 2 ? enamel : oxide, [x, 2.95 + i * 0.18, 12.48], [x, 3.13 + i * 0.18, 12.48], 0.113);
    }
    batch.rod(tar, [x, 3.67, 12.48], [x, 3.81, 12.48], 0.145, 8, 0.024);
  }
}

export function buildHarbourDetails(root: THREE.Group): void {
  const batch = new CoastalCraft();
  if (root.getObjectByName('env-pier-wood-ch1')) pier(batch);
  if (root.getObjectByName('env-unloading-shore-s1')) signalStation(batch);
  batch.finish(root, 's1-signal-station');
  if (root.getObjectByName('env-cliff-s1')) {
    cliffCrown(batch);
    shoreStrata(batch);
  }
  if (root.getObjectByName('env-unloading-shore-s1')) berth(batch);
  batch.finish(root, 's1-tidal-cut');
}
