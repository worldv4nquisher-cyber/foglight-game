import * as THREE from 'three';
import { CoastalCraft, paint, windRose, type Point } from '../coastalCraft';
import { alongDoor, doorAxisYaw, polar, S3 } from './layout';

const { sea, patina, brass, tar, enamel, red, oxide, slate, flax, bottle } = paint;
const yawAt = (th: number) => THREE.MathUtils.degToRad(90 - th);

function bridge(batch: CoastalCraft): void {
  const { deck, parapetH, w, parapetW, piers, s } = S3.bridge;
  const h = deck + parapetH;
  for (const side of [-1, 1]) {
    const edge = (d: number, y: number) => alongDoor(d, side * (w + parapetW) / 2, h + y);
    for (const d of [s[0] + 0.25, ...piers, s[1] - 1.26]) {
      batch.box(tar, edge(d, 0.01), [0.29, 0.14, 0.39], doorAxisYaw);
      batch.rod(sea, edge(d, 0.07), edge(d, 0.56), 0.093, 10, 0.068);
      batch.rod(enamel, edge(d, 0.31), edge(d, 0.42), 0.087, 10);
      batch.rod(brass, edge(d, 0.53), edge(d, 0.6), 0.102, 10);
      batch.put(new THREE.SphereGeometry(0.078, 10, 6), tar, edge(d, 0.6));
    }
    for (const y of [0.22, 0.48]) batch.rod(tar, edge(s[0] + 0.25, y), edge(s[1] - 1.26, y), 0.033);
  }
}

// The masonry tapers between plinth and gallery (build-env-s3). The bands are
// open shells, not solid cylinders: nothing crosses the stair or the optical shaft.
const wall = (y: number) => THREE.MathUtils.lerp(S3.tower.rBase, S3.tower.rTop, (y - 0.95) / (21.4 - 0.95));
const bands = [[5.24, 5.58, sea], [15.12, 16.7, red], [18.17, 19.18, red]] as const;

/** The distant GLB omits the interactive door, exposing the sky through the entry. */
export function buildDistantBeacon(tower: THREE.Object3D, view: 'beach' | 'silhouette'): void {
  const batch = new CoastalCraft();
  const { y0, y1, w } = S3.door;
  batch.box(tar, alongDoor(3.7, 0, (y0 + y1) / 2), [w + 0.45, y1 - y0 + 0.25, 0.12], doorAxisYaw);
  if (view === 'beach') {
    for (const [bottom, top, tone] of bands) {
      batch.put(new THREE.CylinderGeometry(wall(top) + 0.05, wall(bottom) + 0.05, top - bottom, 32, 1, true),
        tone, [0, (top + bottom) / 2, 0]);
    }
  }
  batch.finish(tower, 'far-beacon-details');
}

function daymark(batch: CoastalCraft): void {
  for (const [bottom, top, base] of bands) {
    for (let i = 0; i < 36; i++) {
      const tone = base === sea ? sea : i % 7 === 1 ? 0x954535 : i % 3 ? red : 0x8d4134;
      batch.patch(tone, 4, 3, (u, v) => {
        const y = top - v * (top - bottom);
        return polar(wall(y) + 0.036, i * 10 + u * 9.87, y);
      });
      if (i % 3 === 0) {
        batch.box(tar, polar(wall(top) + 0.044, i * 10, top - 0.07), [0.136, 0.235, 0.057], yawAt(i * 10));
        batch.rod(brass, polar(wall(top) + 0.07, i * 10, top - 0.106), polar(wall(top) + 0.1, i * 10, top - 0.106), 0.036, 6);
      }
    }
    for (const y of [bottom, top]) {
      batch.put(new THREE.TorusGeometry(wall(y) + 0.022, 0.052, 6, 96).rotateX(Math.PI / 2), base === sea ? brass : tar, [0, y, 0]);
    }
  }
  windRose(batch, alongDoor(3.996, 0, 6.31), doorAxisYaw, 0.87);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = 6.48 - 0.17 * i;
      batch.patch(i === 1 ? brass : sea, 12, 1, (u, v) =>
        polar(wall(y) + 0.042, 225 + side * (11 + u * (23 - i * 5)), y - v * 0.101));
    }
  }
  for (const win of S3.stairWindows) {
    const { th, w, y0, y1 } = win;
    for (const y of [y0 - 0.123, y1 + 0.088]) {
      batch.box(sea, polar(wall(y), th, y), [w + 0.46, 0.151, 0.292], yawAt(th));
      batch.box(patina, polar(wall(y) + 0.121, th, y + 0.046), [w + 0.51, 0.059, 0.12], yawAt(th));
    }
  }
}

function serviceBay(batch: CoastalCraft): void {
  // A pressure gauge facing the narrow aisle, mounted on the feed manifold.
  const a = 51;
  const at = (r: number, h: number) => polar(r, a, h);
  batch.rod(tar, at(2.94, 1.72), at(2.94, 2.15), 0.041);
  batch.rod(brass, at(3.01, 2.15), at(2.84, 2.15), 0.229, 24);
  batch.rod(enamel, at(2.84, 2.15), at(2.827, 2.15), 0.193, 24);
  const dial = (angle: number, radius: number, r: number): Point => {
    const [x, y, z] = at(r, 2.15 + radius * Math.cos(angle));
    const [dx, , dz] = polar(radius * Math.sin(angle), a + 90, 0);
    return [x + dx, y, z + dz];
  };
  for (let j = -6; j <= 6; j++) {
    batch.rod(j > 3 ? oxide : tar, dial(j * 0.4, 0.129, 2.824), dial(j * 0.4, 0.177, 2.824), 0.009, 5);
  }
  batch.rod(tar, at(2.817, 2.15), dial(-1.96, 0.147, 2.817), 0.012, 6, 0.006);
  batch.rod(brass, at(2.828, 2.15), at(2.798, 2.15), 0.024);
  for (const { th, w, y0, y1 } of S3.stairWindows) {
    // A shallow reveal rather than a frame spanning the mirror stations.
    for (const y of [y0 - 0.063, y1 + 0.063]) {
      batch.box(sea, polar(3, th, y), [w + 0.26, 0.12, 0.082], yawAt(th));
      batch.box(brass, polar(2.955, th, y), [w + 0.242, 0.028, 0.017], yawAt(th));
    }
    for (const side of [-1, 1]) {
      const edge = th + side * THREE.MathUtils.radToDeg(Math.atan((w / 2 + 0.054) / 3));
      batch.box(slate, polar(3, edge, (y0 + y1) / 2), [0.1, y1 - y0, 0.067], yawAt(edge));
    }
  }
}

function gallery(batch: CoastalCraft): void {
  for (const [y, r, tube, tone] of [[21.06, 3.932, 0.083, sea], [21.86, 4.422, 0.071, brass],
    [22.64, 3.345, 0.051, patina], [24.373, 3.48, 0.074, patina], [25.083, 0.339, 0.035, brass]] as const) {
    batch.put(new THREE.TorusGeometry(r, tube, 8, 96).rotateX(Math.PI / 2), tone, [0, y, 0]);
  }
  for (let th = 0; th < 360; th += 30) {
    // Follow the existing twelve mullions. Leave clear panes for the gaze and ghost shots.
    for (const y of [22.86, 24.16]) {
      batch.box(sea, polar(3.114, th, y), [0.23, 0.164, 0.268], yawAt(th));
      batch.rod(brass, polar(2.966, th, y), polar(3.277, th, y), 0.046, 8);
    }
    batch.line(patina, [polar(3.3, th, 24.427), polar(2.74, th, 24.63), polar(1.95, th, 24.818),
      polar(1.16, th, 24.95), polar(0.35, th, 25.036)], 0.049);
    batch.rod(brass, polar(4.28, th + 3.75, 22.02), polar(4.28, th + 3.75, 22.21), 0.068);
    batch.box(sea, polar(4.422, th + 3.75, 21.852), [0.37, 0.26, 0.12], yawAt(th + 3.75));
  }
}

function writingDesk(batch: CoastalCraft): void {
  const y = S3.lampRoom.floorY + S3.lampRoom.deskTop;
  const onDesk = (r: number, t: number, dy = 0): Point =>
    [(r + t) * Math.SQRT1_2, y + dy, (t - r) * Math.SQRT1_2];
  // Far right corner only. Preserve the animated writing hand, journal and lantern sockets.
  batch.box(tar, onDesk(2.848, 0.295, 0.007), [0.248, 0.016, 0.139], -Math.PI / 4);
  batch.rod(brass, onDesk(2.848, 0.362, 0.015), onDesk(2.848, 0.362, 0.036), 0.052, 16);
  batch.rod(bottle, onDesk(2.848, 0.362, 0.036), onDesk(2.848, 0.362, 0.082), 0.047, 12, 0.034);
  batch.rod(brass, onDesk(2.848, 0.362, 0.082), onDesk(2.848, 0.362, 0.103), 0.029, 12);
  batch.rod(tar, onDesk(2.848, 0.362, 0.103), onDesk(2.848, 0.362, 0.105), 0.022, 12);
  for (let i = 0; i < 3; i++) {
    batch.box(i === 1 ? flax : enamel, onDesk(2.85, 0.242, 0.017 + i * 0.003), [0.107, 0.003, 0.08], -0.67 - i * 0.091);
  }
  // Corner protectors and an inlaid measuring scale along the back edge.
  for (const t of [-0.428, 0.428]) {
    batch.box(brass, onDesk(2.69, t, -0.009), [0.037, 0.026, 0.501], -Math.PI / 4);
    for (const r of [2.475, 2.9]) batch.rod(tar, onDesk(r, t), onDesk(r, t, 0.006), 0.008);
  }
  for (let i = -15; i <= 15; i++) {
    batch.box(brass, onDesk(2.923, i * 0.025, 0.001), [0.004, 0.003, i % 5 ? 0.013 : 0.028], -Math.PI / 4);
  }
}

export function buildBeaconDetails(root: THREE.Group): void {
  const batch = new CoastalCraft();
  if (root.getObjectByName('env-stone-bridge-s3')) bridge(batch);
  if (root.getObjectByName('env-lighthouse-ch1-s3')) daymark(batch);
  batch.finish(root, 's3-daymark');
  if (root.getObjectByName('env-lighthouse-ch1-interior')) {
    serviceBay(batch);
    batch.finish(root, 's3-service-instruments');
  }
  if (root.getObjectByName('env-lighthouse-ch1-s3')) gallery(batch);
  if (root.getObjectByName('env-lamp-room-ch1')) writingDesk(batch);
  batch.finish(root, 's3-gallery-and-desk');
}
