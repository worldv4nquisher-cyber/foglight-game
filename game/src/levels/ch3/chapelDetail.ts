import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getCh3Material, worldBoxGeometry, type Ch3MatKey } from './ch3Materials';
import { TOWER_CENTER, type Point } from './layout';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Collects non-colliding sculpted geometries bucketed by hand-painted Ch3MatKey
 * and merges each bucket into a single draw-call Mesh.
 */
class DetailCollector {
  private readonly buckets = new Map<Ch3MatKey, THREE.BufferGeometry[]>();

  private push(mat: Ch3MatKey, raw: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    const geo = raw.index ? raw.toNonIndexed() : raw.clone();
    geo.applyMatrix4(matrix);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv && geo.attributes.position) {
      const count = geo.attributes.position.count;
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Keep only position, normal, uv so mergeGeometries never rejects mismatched attributes
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') {
        geo.deleteAttribute(name);
      }
    }
    let list = this.buckets.get(mat);
    if (!list) {
      list = [];
      this.buckets.set(mat, list);
    }
    list.push(geo);
    raw.dispose();
  }

  box(
    mat: Ch3MatKey,
    pos: Point,
    size: Point,
    rot?: Point,
    tile = 2.4,
  ): void {
    const geo = worldBoxGeometry(size[0], size[1], size[2], tile);
    const q = rot
      ? new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
      : new THREE.Quaternion();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    this.push(mat, geo, m);
  }

  beam(mat: Ch3MatKey, a: Point, b: Point, width: number, depth = width, tile = 2.0): void {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const axis = vb.clone().sub(va);
    const len = axis.length();
    if (len < 1e-4) return;
    const mid = va.addScaledVector(axis, 0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, axis.normalize());
    const geo = worldBoxGeometry(width, len, depth, tile);
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    this.push(mat, geo, m);
  }

  cyl(
    mat: Ch3MatKey,
    pos: Point,
    rTop: number,
    rBot: number,
    h: number,
    seg = 8,
    rot?: Point,
  ): void {
    const geo = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    const q = rot
      ? new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
      : new THREE.Quaternion();
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    this.push(mat, geo, m);
  }

  cone(mat: Ch3MatKey, pos: Point, radius: number, h: number, seg = 8, rotY = 0): void {
    const geo = new THREE.ConeGeometry(radius, h, seg);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    this.push(mat, geo, m);
  }

  sphere(mat: Ch3MatKey, pos: Point, radius: number, wSeg = 8, hSeg = 6): void {
    const geo = new THREE.SphereGeometry(radius, wSeg, hSeg);
    const m = new THREE.Matrix4().makeTranslation(pos[0], pos[1], pos[2]);
    this.push(mat, geo, m);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'ch3-chapel-detail';
    for (const [key, geos] of this.buckets) {
      if (geos.length === 0) continue;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, getCh3Material(key).clone());
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

function addPitchedRoof(
  d: DetailCollector,
  cx: number,
  eaveY: number,
  cz: number,
  widthX: number,
  lengthZ: number,
  rise: number,
  ridgeAlong: 'x' | 'z',
): void {
  const halfSpan = (ridgeAlong === 'z' ? widthX : lengthZ) * 0.5;
  const slopeLen = Math.hypot(halfSpan + 0.35, rise);
  const slopeAngle = Math.atan2(rise, halfSpan);

  if (ridgeAlong === 'z') {
    for (const side of [-1, 1]) {
      const mx = cx + side * (halfSpan * 0.5 + 0.08);
      const my = eaveY + rise * 0.5;
      d.box('slate', [mx, my, cz], [slopeLen, 0.22, lengthZ + 0.45], [0, 0, -side * slopeAngle], 1.6);
    }
    // Ridge beam & stone/slate cap
    d.box('stoneDark', [cx, eaveY + rise + 0.1, cz], [0.34, 0.28, lengthZ + 0.52], undefined, 1.8);
    // Timber gable trusses at both ends
    for (const ez of [cz - lengthZ * 0.5, cz + lengthZ * 0.5]) {
      d.beam('beam', [cx - halfSpan, eaveY, ez], [cx, eaveY + rise, ez], 0.2, 0.22);
      d.beam('beam', [cx + halfSpan, eaveY, ez], [cx, eaveY + rise, ez], 0.2, 0.22);
      d.box('beam', [cx, eaveY + 0.08, ez], [widthX, 0.2, 0.22], undefined, 1.8);
    }
  } else {
    for (const side of [-1, 1]) {
      const mz = cz + side * (halfSpan * 0.5 + 0.08);
      const my = eaveY + rise * 0.5;
      d.box('slate', [cx, my, mz], [widthX + 0.45, 0.22, slopeLen], [side * slopeAngle, 0, 0], 1.6);
    }
    d.box('stoneDark', [cx, eaveY + rise + 0.1, cz], [widthX + 0.52, 0.28, 0.34], undefined, 1.8);
  }
}

function addCragSpire(d: DetailCollector, x: number, z: number, radius: number, height: number, seed: number): void {
  const rotY = (seed * 1.37) % (Math.PI * 2);
  // Dark wet tidal skirt at sea level
  d.cyl('reef', [x, 0.45, z], radius * 0.96, radius * 1.18, 2.2, 7, [0, rotY, 0]);
  // Main stratified cliff mass
  d.cyl('cliff', [x, height * 0.42, z], radius * 0.52, radius * 0.95, height * 0.85, 7, [
    ((seed % 3) - 1) * 0.06,
    rotY + 0.4,
    (((seed + 1) % 3) - 1) * 0.07,
  ]);
  // Crown crag peak
  d.cone('cliff', [x + Math.sin(seed) * radius * 0.18, height * 0.96, z + Math.cos(seed) * radius * 0.18],
    radius * 0.48, height * 0.36, 6, rotY);
}

function buildRingReefDetail(d: DetailCollector): void {
  // Sculpted stratified basalt spires & sea shelves reinforcing the ring reef
  const reefAngles = [-155, -135, -115, -95, -75, -55, -35, 35, 55, 75, 95, 115, 135, 155];
  for (let i = 0; i < reefAngles.length; i++) {
    const rad = (reefAngles[i]! * Math.PI) / 180;
    const r = 27.5 + (i % 3) * 3.8;
    const x = Math.sin(rad) * r;
    const z = -12 + Math.cos(rad) * r;
    if (z > 9 && Math.abs(x) < 12) continue;
    const h = z < -28 ? 11.5 + (i % 3) * 3.2 : 5.5 + (i % 4) * 2.1;
    addCragSpire(d, x, z, 3.8 + (i % 3) * 0.9, h, i + 3);
  }
  // Dramatic distant sea-stacks & jagged reef teeth framing the island silhouette
  const stacks: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-38, -55, 5.5, 13.5, 11],
    [36, -70, 6.2, 16.0, 17],
    [-28, -104, 4.8, 12.5, 23],
    [30, -98, 5.4, 14.0, 29],
    [-23, 21, 4.2, 7.5, 31],
    [24, 23, 4.6, 8.8, 37],
  ];
  for (const [x, z, r, h, seed] of stacks) {
    addCragSpire(d, x, z, r, h, seed);
  }
}

function buildS1Detail(d: DetailCollector): void {
  // World-UV stone paving & wall overlays so long Whitebox surfaces show crisp 1:1 masonry & flagstones
  d.box('walk', [10.0, 2.012, -8.5], [5.12, 0.02, 39.4], undefined, 2.2);
  d.box('stoneDark', [12.22, 4.8, -8.5], [0.06, 5.55, 39.4], undefined, 2.4);
  d.box('mossStone', [0, 0.362, -11.0], [13.5, 0.02, 30.8], undefined, 2.4);
  d.box('mossStone', [-9.8, 0.362, -11.0], [5.5, 0.02, 29.8], undefined, 2.4);
  d.box('walk', [3.0, 2.012, -28.0], [13.8, 0.02, 4.3], undefined, 2.2);

  // 1. South Sea Arch (z = +14): stepped plinths, Gothic corner pilasters, capitals, portcullis teeth & mooring rings
  for (const side of [-1, 1]) {
    const ax = side * 8.2;
    d.box('reef', [ax, 0.55, 14], [5.1, 2.2, 5.3], undefined, 2.2);
    // Wet seawater erosion tide-skirt (dark glossy kelp-green algae + salt crust)
    d.box('tideAlgae', [ax, 0.95, 14], [5.22, 1.45, 5.42], undefined, 2.0);
    d.box('stone', [ax, 2.1, 14], [4.65, 0.65, 4.85], undefined, 2.2);
    // Molded capital & weather cornice
    d.box('stone', [ax, 11.4, 14], [5.0, 0.55, 5.2], undefined, 2.0);
    d.box('stoneDark', [ax, 12.75, 14], [4.3, 0.6, 4.5], undefined, 2.0);
    // Finial pinnacle on outer corner of sea-gate tower
    d.box('stone', [ax + side * 1.4, 14.2, 14], [1.1, 2.4, 1.1], undefined, 1.8);
    d.cone('stoneDark', [ax + side * 1.4, 16.0, 14], 0.78, 1.35, 4, Math.PI / 4);
    // Rusted iron mooring ring on inner sea-arch face
    d.box('iron', [ax - side * 2.15, 2.2, 14], [0.16, 0.45, 0.45], undefined, 1.0);
    d.cyl('iron', [ax - side * 2.32, 2.0, 14], 0.24, 0.24, 0.08, 10, [0, 0, Math.PI / 2]);
  }
  // Voussoir accent blocks along the south sea arch
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const x = -7.6 * (1 - t);
    const y = 11.2 + (16.5 - 11.2) * Math.sin(t * Math.PI * 0.52);
    d.box('stoneDark', [x, y + 0.12, 14], [0.75, 0.92, 0.95], [0, 0, -t * 0.85], 1.6);
  }

  // 2. Cathedral Nave Ribcage (12 Gothic compound piers + capitals + buttress caps + keystones + fallen vault rubble)
  const archBreaks: ReadonlyArray<'none' | 'left' | 'right' | 'center'> = [
    'none', 'center', 'left', 'center', 'right', 'none',
  ];
  for (let i = 0; i < 6; i++) {
    const z = 4 - i * 6;
    for (const side of [-1, 1]) {
      const px = side * 6.8;
      // Wet seawater erosion tide-skirt + molded octagonal pier plinth
      d.cyl('tideAlgae', [px, 0.72, z], 1.12, 1.32, 1.35, 8);
      d.cyl('mossStone', [px, 1.25, z], 1.0, 1.14, 0.55, 8);
      d.box('stoneDark', [px, 1.62, z], [1.65, 0.36, 1.65], undefined, 2.0);
      // Clustered vertical shaft rib facing the nave
      d.cyl('stone', [px - side * 0.72, 6.8, z], 0.2, 0.22, 10.6, 8);
      // Carved Gothic capital & abacus at arch spring-line (y = 12.2)
      d.box('stoneDark', [px, 11.85, z], [1.75, 0.45, 1.75], undefined, 1.8);
      d.box('stone', [px, 12.35, z], [2.05, 0.52, 2.05], undefined, 1.8);
      // Sloped stone weather-cap on outer buttress fin; stepped lower spur on west side only (east side is cloister walkway)
      d.box('stone', [px + side * 0.92, 7.05, z], [1.05, 0.32, 0.92], [0, 0, -side * 0.35], 1.6);
      if (side === -1) {
        d.box('stoneDark', [px + side * 1.45, 1.8, z], [0.75, 3.6, 0.64], undefined, 2.0);
        d.box('stone', [px + side * 1.45, 3.68, z], [0.85, 0.24, 0.78], [0, 0, -side * 0.35], 1.6);
      }
      // Pinnacle stub rising above capital
      d.box('stoneDark', [px, 13.5, z], [1.05, 1.8, 1.05], undefined, 1.8);
    }
    // Sculpted keystone on intact arches, or jagged broken rib-tip on broken ones
    const br = archBreaks[i]!;
    if (br === 'none') {
      d.box('stoneDark', [0, 17.85, z], [0.95, 1.35, 1.05], undefined, 1.6);
      // Longitudinal ridge-rib tie between intact arches and neighbors
      if (i === 0 || i === 5) {
        d.beam('stoneDark', [0, 17.8, z], [0, 17.6, z + (i === 0 ? -2.2 : 2.2)], 0.42, 0.42);
      }
    } else if (br === 'center') {
      // Jagged broken arch tips framing the open sky gap
      d.box('stoneDark', [-3.3, 16.0, z], [0.75, 0.7, 0.85], [0, 0, 0.35], 1.6);
      d.box('stoneDark', [3.3, 16.0, z], [0.75, 0.7, 0.85], [0, 0, -0.35], 1.6);
    }
    // Ruined clerestory spandrel wall fragments connecting adjacent piers at y = 10.6..12.0
    if (i < 5 && i !== 2) {
      d.box('stoneDark', [-6.8, 11.2, z - 3], [0.55, 1.35, 4.6], undefined, 2.2);
      d.box('stoneDark', [6.8, 11.2, z - 3], [0.55, 1.35, 4.6], undefined, 2.2);
    }
  }

  // Fallen Gothic arch blocks resting on submerged mossy nave floor (clear of barge track [-2.4..2.4] & stair!)
  const rubble: ReadonlyArray<readonly [Point, Point, Point]> = [
    [[-4.6, 0.62, -4.5], [1.15, 0.62, 0.88], [0.06, 0.42, 0.14]],
    [[-4.9, 0.52, -16.8], [0.95, 0.5, 1.2], [-0.08, -0.6, 0.1]],
    [[4.7, 0.56, -18.2], [1.05, 0.54, 0.85], [0.05, 0.85, -0.12]],
    [[-4.4, 0.54, -22.2], [0.85, 0.48, 0.92], [0.1, 0.25, 0.08]],
  ];
  for (const [p, s, r] of rubble) {
    d.box('mossStone', p, s, r, 1.8);
  }

  // 3. East Cloister: pitched weathered-slate roof bays (broken open at z = -12), blind Gothic wall-bays, wet seawall algae & dockside props
  // Continuous wet seawater-erosion tide-band along the East Quay & West Aisle lagoon faces
  d.box('tideAlgae', [7.38, 1.02, -8.5], [0.18, 1.45, 39.2], undefined, 2.0);
  d.box('tideAlgae', [-12.18, 0.95, -11.0], [0.22, 1.4, 30.0], undefined, 2.0);
  // Engaged Gothic blind-arcade pilasters, dado rail, recessed wall niches & tide-gauge marks along East Cloister outer wall (x = 12.18)
  d.box('stoneDark', [12.14, 2.28, -8.5], [0.22, 0.52, 39.2], undefined, 2.2);
  d.box('stone', [12.1, 2.6, -8.5], [0.3, 0.16, 39.2], undefined, 2.0);
  for (let z = 7; z >= -23; z -= 6) {
    // Engaged stone pilaster + capital breaking up the 39m east wall
    d.box('stone', [12.06, 4.75, z], [0.34, 4.5, 0.62], undefined, 1.8);
    d.box('stoneDark', [12.02, 6.9, z], [0.44, 0.34, 0.82], undefined, 1.6);
    // Blind pointed-arch hood molding spanning each 6m wall bay
    if (z > -23) {
      const bz = z - 3;
      d.beam('stoneDark', [12.1, 5.45, bz + 2.35], [12.1, 6.55, bz], 0.2, 0.24, 1.6);
      d.beam('stoneDark', [12.1, 5.45, bz - 2.35], [12.1, 6.55, bz], 0.2, 0.24, 1.6);
      // Recessed arched sill ledge & rusted iron wall-ring / coiled mooring rope
      d.box('stone', [12.08, 3.65, bz], [0.28, 0.16, 2.2], undefined, 1.6);
      d.box('iron', [12.14, 3.25, bz], [0.1, 0.26, 0.26], undefined, 1.0);
      d.cyl('iron', [12.05, 3.12, bz], 0.16, 0.16, 0.06, 8, [0, 0, Math.PI / 2]);
      if (z === 7 || z === -5 || z === -17) {
        // Coiled hemp mooring rope resting on sill ledge
        d.cyl('timber', [12.02, 3.82, bz + 0.45], 0.22, 0.24, 0.16, 10);
      }
    }
  }
  // Whitewash tide-level gauge graduations painted beside the S1 Tide Sluice (z = 4.2)
  for (let i = 0; i < 5; i++) {
    d.box('whiteMark', [12.15, 2.55 + i * 0.42, 4.2], [0.06, 0.06, i % 2 === 0 ? 0.65 : 0.38], undefined, 1.0);
  }
  for (let z = 6; z >= -24; z -= 6) {
    if (z === -12) {
      // Broken rafter stubs jutting over the collapsed bay
      for (const rz of [-9.4, -14.6]) {
        d.beam('beam', [7.6, 7.25, rz], [9.4, 8.2, rz], 0.22, 0.24);
        d.beam('beam', [12.3, 7.45, rz], [10.6, 8.35, rz], 0.22, 0.24);
      }
      continue;
    }
    addPitchedRoof(d, 10.0, 7.45, z, 5.2, 5.3, 1.55, 'z');
  }
  for (let z = 9; z >= -27; z -= 6) {
    // Stone corbel brackets under cloister tie-beams (high at y = 6.65, zero camera risk)
    d.box('stoneDark', [8.1, 6.7, z], [0.55, 0.65, 0.42], undefined, 1.6);
    d.box('stoneDark', [11.7, 6.85, z], [0.55, 0.65, 0.42], undefined, 1.6);
    // Unlit wrought-iron wall-bracket sanctuary lamp on outer cloister piers
    if (z === 3 || z === -9 || z === -21) {
      d.box('iron', [11.55, 5.2, z], [0.6, 0.08, 0.08], undefined, 1.0);
      d.cyl('iron', [11.28, 4.95, z], 0.14, 0.1, 0.34, 6);
    }
  }
  // Three-Level Tide Sluice vertical rack-and-pinion iron rod descending into the lagoon
  d.box('stone', [8.4, 3.22, 4.2], [1.28, 0.14, 1.28], undefined, 1.6);
  d.cyl('iron', [7.72, 1.35, 4.2], 0.08, 0.08, 3.4, 8);
  d.box('bronze', [7.72, 2.75, 4.2], [0.14, 0.95, 0.56], undefined, 1.2);
  // Quay mooring bollards along lagoon-side edge (outside cloister walk & camera sightline)
  for (const bz of [9.6, 6.6, -21.8]) {
    d.cyl('beam', [7.42, 2.34, bz], 0.14, 0.16, 0.68, 8);
    d.cyl('iron', [7.42, 2.66, bz], 0.17, 0.17, 0.08, 8);
  }

  // 4. West Ruined Aisle: recessed blind-arcade pilasters & carved stone niche behind Father's clue
  for (let z = 1; z >= -23; z -= 6) {
    d.box('stone', [-12.15, 2.8, z], [0.45, 5.0, 0.72], undefined, 2.0);
    d.box('stoneDark', [-12.15, 5.35, z], [0.62, 0.35, 0.92], undefined, 1.8);
  }
  // Stone memorial niche framing Father's broken rope bollard & smashed crate (x = -12.1, z = -11)
  d.box('stone', [-12.1, 2.1, -11.0], [0.55, 3.4, 2.6], undefined, 1.8);
  d.box('stoneDark', [-12.0, 3.95, -11.0], [0.72, 0.42, 2.9], undefined, 1.8);

  // 5. North Wave-Lock Portal (z = -26.5): Gothic tympanum, crenellated parapet, iron pulley chains & bronze lens bezel
  for (const side of [-1, 1]) {
    d.box('stone', [side * 2.55, 4.8, -25.15], [0.55, 8.8, 0.55], undefined, 2.0);
    d.box('stone', [side * 6.4, 5.4, -25.15], [0.7, 10.6, 0.7], undefined, 2.0);
    // Iron chain-guide pulleys above the wave-lock gate
    d.cyl('iron', [side * 1.9, 8.4, -25.1], 0.34, 0.34, 0.22, 10, [Math.PI / 2, 0, 0]);
    d.cyl('iron', [side * 1.9, 5.2, -25.25], 0.06, 0.06, 6.2, 6);
  }
  // Stepped Gothic gable & crenellated parapet crowning the wave-lock portal
  d.box('stoneDark', [0, 10.95, -26.5], [13.8, 0.75, 2.75], undefined, 2.0);
  for (let cx = -5.6; cx <= 5.6; cx += 2.24) {
    d.box('stone', [cx, 11.75, -26.5], [1.15, 0.95, 2.2], undefined, 1.8);
  }
  // Ornate verdigris-bronze sun-ray bezel around the high light-lock lens (y = 9.4, z = -25.2)
  d.cyl('bronze', [0, 9.4, -25.28], 1.18, 1.24, 0.22, 16, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    d.box(
      'bronzeLit',
      [Math.cos(a) * 1.38, 9.4 + Math.sin(a) * 1.38, -25.24],
      [0.42, 0.12, 0.14],
      [0, 0, a],
      1.0,
    );
  }
}

function buildS2Detail(d: DetailCollector): void {
  const Y = 11.0;

  // World-UV flagstone paving overlay across the main S2 Bell Terrace plateau & lookout landing
  d.box('walk', [0, Y + 0.012, -54.0], [35.8, 0.02, 16.2], undefined, 2.6);
  d.box('walk', [0, Y + 0.012, -63.0], [4.9, 0.02, 2.9], undefined, 2.4);
  d.box('mossStone', [12.0, 6.012, -72.0], [5.3, 0.02, 5.1], undefined, 2.2);

  // Carved radial stone compass-rose & bell-court paving inlay on S2 plaza (breaks up flat terrace!)
  const plazaZ = -54.5;
  // Concentric dark-slate & bronze-rimmed court rings centered between the stairs and Lookout Pavilion
  for (let seg = 0; seg < 16; seg++) {
    const a = (seg / 16) * Math.PI * 2;
    for (const [rad, w, mat] of [
      [2.6, 0.42, 'stoneDark'],
      [4.9, 0.56, 'slate'],
      [7.4, 0.44, 'stoneDark'],
    ] as const) {
      const len = (2 * Math.PI * rad) / 16 + 0.08;
      d.box(mat, [Math.cos(a) * rad, Y + 0.024, plazaZ + Math.sin(a) * rad], [w, 0.022, len], [0, -a, 0], 1.8);
    }
  }
  // Central verdigris-bronze compass medallion inlaid flush in the court center
  d.cyl('bronze', [0, Y + 0.026, plazaZ], 0.95, 1.02, 0.025, 12);
  d.cyl('stoneDark', [0, Y + 0.029, plazaZ], 0.48, 0.52, 0.025, 8);
  // Radiating dark-stone paving causeway ribs linking Stairs, East/West Bells, Watch House & Lookout Pavilion
  d.box('stoneDark', [0, Y + 0.022, -53.8], [1.6, 0.02, 15.2], undefined, 2.0);
  d.box('stoneDark', [0, Y + 0.022, -52.5], [27.0, 0.02, 1.35], undefined, 2.0);
  // Recessed rainwater drainage channels with iron grates along north & south plaza margins
  for (const gz of [-47.8, -60.6]) {
    d.box('stoneDark', [0, Y + 0.022, gz], [24.0, 0.02, 0.46], undefined, 1.6);
    for (let gx = -9.6; gx <= 9.6; gx += 4.8) {
      d.box('iron', [gx, Y + 0.028, gz], [1.2, 0.02, 0.36], undefined, 1.0);
    }
  }
  // Mossy weathered stone patches & coastal stone benches framing the Bell Court
  for (const [mx, mz, mw, ml] of [
    [-7.8, -59.2, 3.2, 2.4],
    [8.2, -58.8, 3.6, 2.6],
    [11.4, -48.6, 2.8, 2.2],
    [-9.2, -48.2, 2.6, 2.1],
  ] as const) {
    d.box('mossStone', [mx, Y + 0.021, mz], [mw, 0.02, ml], [0, 0.18, 0], 2.0);
  }
  for (const side of [-1, 1]) {
    // Low carved stone listeners' bench flanking the south plaza approach (clear of all paths)
    const bx = side * 6.4;
    const bz = -47.2;
    d.box('stoneDark', [bx - 0.85, Y + 0.24, bz], [0.28, 0.48, 0.54], undefined, 1.4);
    d.box('stoneDark', [bx + 0.85, Y + 0.24, bz], [0.28, 0.48, 0.54], undefined, 1.4);
    d.box('stone', [bx, Y + 0.52, bz], [2.25, 0.14, 0.64], undefined, 1.6);
  }
  // Bell-maintenance salvage props tucked beside the Watch House south wall (coiled bell rope, timber crate, spare bronze clapper)
  d.box('timber', [-11.8, Y + 0.38, -48.4], [0.92, 0.76, 0.72], [0, 0.22, 0], 1.4);
  d.cyl('timber', [-10.6, Y + 0.18, -48.2], 0.38, 0.4, 0.34, 10);
  d.cyl('bronze', [-12.9, Y + 0.16, -48.5], 0.16, 0.16, 0.95, 8, [0, 0.4, Math.PI / 2]);

  // 1. Grand North Cliff Stairs: carved stone stringers & newel posts with cap finials
  for (const side of [-1, 1]) {
    d.beam('stoneDark', [side * 2.18, 2.0, -29.8], [side * 2.18, 6.5, -36.8], 0.36, 0.85);
    d.beam('stoneDark', [side * 2.18, 6.5, -39.2], [side * 2.18, 11.0, -46.2], 0.36, 0.85);
    // Newel posts at bottom, mid-landing, and terrace arrival
    for (const [ny, nz] of [[2.0, -29.7], [6.5, -36.8], [6.5, -39.2], [11.0, -46.0]] as const) {
      d.box('stone', [side * 2.28, ny + 0.72, nz], [0.52, 1.44, 0.52], undefined, 1.6);
      d.box('stoneDark', [side * 2.28, ny + 1.52, nz], [0.66, 0.18, 0.66], undefined, 1.4);
      d.sphere('bronze', [side * 2.28, ny + 1.72, nz], 0.16, 8, 6);
    }
  }

  // 2. Sculpted tiered basalt cliff buttresses & retaining-wall quoins under S2 terrace (y = 0..11)
  for (let bx = -16.5; bx <= 16.5; bx += 5.5) {
    // South cliff face buttresses
    if (Math.abs(bx) > 3.2) {
      d.box('cliff', [bx, 4.6, -45.5], [2.4, 10.6, 1.9], [0.08, 0, 0], 2.8);
      d.box('reef', [bx, 1.1, -44.6], [3.2, 3.2, 2.2], undefined, 2.4);
    }
    // North cliff face buttresses overlooking the sea chasm
    d.box('cliff', [bx, 4.8, -62.4], [2.5, 10.8, 1.8], [-0.08, 0, 0], 2.8);
    d.box('reef', [bx, 1.2, -63.2], [3.3, 3.4, 2.2], undefined, 2.4);
  }
  for (const side of [-1, 1]) {
    for (const bz of [-49, -54, -59]) {
      d.box('cliff', [side * 18.2, 4.8, bz], [2.0, 10.8, 2.8], [0, 0, -side * 0.08], 2.8);
      d.box('reef', [side * 19.1, 1.2, bz], [2.4, 3.2, 3.6], undefined, 2.4);
    }
  }
  // Carved stone cornice coping wrapping the S2 terrace edge
  d.box('stone', [0, Y - 0.35, -45.75], [36.6, 0.42, 0.55], undefined, 2.0);
  d.box('stone', [0, Y - 0.35, -62.25], [36.6, 0.42, 0.55], undefined, 2.0);
  d.box('stone', [-18.1, Y - 0.35, -54.0], [0.55, 0.42, 16.9], undefined, 2.0);
  d.box('stone', [18.1, Y - 0.35, -54.0], [0.55, 0.42, 16.9], undefined, 2.0);

  // 3. West Stele Cloister (沉碑廊): stepped plinths, gabled stele crowns, and ruined pergola lintel
  for (let i = 0; i < 4; i++) {
    const z = -48.0 - i * 3.0;
    d.box('stoneDark', [-16.2, Y + 0.16, z], [0.95, 0.32, 1.65], undefined, 1.6);
    d.box('stoneDark', [-16.2, Y + 2.82, z], [0.76, 0.28, 1.52], undefined, 1.6);
    d.cone('stone', [-16.2, Y + 3.22, z], 0.52, 0.56, 4, Math.PI / 4);
  }
  // Ruined weathered stone pergola beams linking the steles
  d.box('stoneDark', [-16.2, Y + 3.1, -51.0], [0.36, 0.3, 6.2], undefined, 1.8);
  d.box('beam', [-16.2, Y + 3.15, -55.8], [0.28, 0.24, 3.2], [0.06, 0, 0], 1.6);

  // 4. Bell-Keeper's Watch House (沈婆婆值班石室): pitched slate gable roof, stone chimney, doorway & window frame
  const hx = -13.2;
  const hz = -52.5;
  // Wind-hugging low-pitch coastal slate gable (salt-gale profile; stays well below the west hood sightline)
  addPitchedRoof(d, hx, Y + 3.72, hz, 5.5, 6.2, 1.05, 'z');
  // Carved stone gable-parapet coping bands at north & south roof ends
  for (const sz of [-3.05, 3.05]) {
    d.box('stone', [hx, Y + 3.84, hz + sz], [5.55, 0.24, 0.28], undefined, 1.6);
  }
  // Coastal stone chimney stack rising from south-west rear eave (clear of west acoustic-hood aiming camera!)
  d.box('stoneDark', [hx - 2.25, Y + 4.9, hz + 2.1], [0.95, 2.6, 0.95], undefined, 1.6);
  d.box('stone', [hx - 2.25, Y + 6.28, hz + 2.1], [1.15, 0.24, 1.15], undefined, 1.4);
  // Carved doorway architrave & threshold step on east wall (x = hx + 2.1)
  d.box('stone', [hx + 2.38, Y + 1.55, hz - 0.92], [0.28, 3.1, 0.28], undefined, 1.6);
  d.box('stone', [hx + 2.38, Y + 1.55, hz + 0.92], [0.28, 3.1, 0.28], undefined, 1.6);
  d.box('stone', [hx + 2.38, Y + 3.12, hz], [0.38, 0.34, 2.28], undefined, 1.6);
  d.box('stoneDark', [hx + 2.48, Y + 0.08, hz], [0.55, 0.16, 1.85], undefined, 1.6);
  // Recessed timber-mullioned coastal window frame on north wall (z = hz - 2.6)
  d.box('beam', [hx, Y + 2.05, hz - 2.86], [1.35, 1.15, 0.16], undefined, 1.2);
  d.box('glass', [hx, Y + 2.05, hz - 2.83], [1.1, 0.9, 0.08], undefined, 1.0);
  d.box('beam', [hx, Y + 2.05, hz - 2.9], [0.08, 1.05, 0.12], undefined, 1.0);
  d.box('beam', [hx, Y + 2.05, hz - 2.9], [1.2, 0.08, 0.12], undefined, 1.0);
  d.box('stone', [hx, Y + 1.42, hz - 2.92], [1.58, 0.18, 0.3], undefined, 1.4);
  // Corner stone quoins on cottage walls
  for (const sx of [-2.3, 2.1]) {
    for (const sz of [-2.6, 2.6]) {
      for (let qy = 0.5; qy <= 3.3; qy += 0.9) {
        d.box('stone', [hx + sx, Y + qy, hz + sz], [0.56, 0.42, 0.56], undefined, 1.4);
      }
    }
  }

  // 5. East & West Bell-Cote Belfries: pitched slate mini-roofs, molded plinths & carved stone brackets
  // East High-Tone Bell (14.5, 11.0, -52.5)
  d.box('stoneDark', [14.5, Y + 0.16, -52.5], [3.6, 0.32, 3.6], undefined, 1.8);
  addPitchedRoof(d, 14.5, Y + 4.48, -52.5, 1.6, 3.1, 0.88, 'z');
  d.cone('bronze', [14.5, Y + 5.65, -52.5], 0.18, 0.65, 6);
  // West Mid-Tone Bell (-13.5, 11.0, -59.5)
  d.box('stoneDark', [-13.5, Y + 0.16, -59.5], [3.8, 0.32, 3.8], undefined, 1.8);
  addPitchedRoof(d, -13.5, Y + 4.88, -59.5, 3.3, 1.7, 0.95, 'x');
  d.cone('bronze', [-13.5, Y + 6.1, -59.5], 0.2, 0.7, 6);

  // 6. Lower Tidal Bass-Bell Alcove (12.0, 6.0, -73.0): vaulted sea-grotto arch & iron drain grille
  d.box('stone', [12.0, 11.55, -73.0], [4.9, 0.42, 2.0], undefined, 1.8);
  d.box('slate', [12.0, 11.95, -73.0], [5.1, 0.28, 2.2], [0.16, 0, 0], 1.6);
  for (const s of [-1, 1]) {
    d.box('stone', [12.0 + s * 1.8, 6.35, -73.0], [0.98, 0.7, 1.7], undefined, 1.6);
    d.box('stone', [12.0 + s * 1.8, 10.6, -73.0], [0.95, 0.42, 1.68], undefined, 1.6);
  }
  // Iron tidal-sluice grille on lower cliff wall
  for (let gx = 10.7; gx <= 13.3; gx += 0.42) {
    d.cyl('iron', [gx, 6.9, -73.95], 0.04, 0.04, 1.6, 6);
  }
  d.box('iron', [12.0, 7.65, -73.95], [2.9, 0.12, 0.12], undefined, 1.0);

  // 7. Lookout Pavilion (望海亭, x = 0, z = -60.7): capitals, pyramidal slate roof & bronze weathervane finial
  for (const sx of [-2.1, 2.1]) {
    for (const sz of [-59.0, -62.4]) {
      d.box('stoneDark', [sx, Y + 0.25, sz], [0.68, 0.5, 0.68], undefined, 1.4);
      d.box('stoneDark', [sx, Y + 3.95, sz], [0.68, 0.36, 0.68], undefined, 1.4);
    }
  }
  // Molded cornice & pyramidal weathered-slate pavilion roof
  d.box('stone', [0, Y + 4.55, -60.7], [5.45, 0.34, 4.65], undefined, 1.8);
  d.cone('slate', [0, Y + 5.95, -60.7], 4.05, 2.45, 4, Math.PI / 4);
  d.cyl('bronze', [0, Y + 7.45, -60.7], 0.08, 0.16, 0.9, 8);
  d.sphere('bronzeLit', [0, Y + 7.95, -60.7], 0.2, 8, 6);
  d.box('bronzeLit', [0, Y + 8.32, -60.7], [0.85, 0.08, 0.06], [0, 0.4, 0], 1.0);

  // 8. Broken Sea Bridge Piers (z = -68, -73.5): pointed stone cutwater prows & broken Gothic arch springings
  for (const pz of [-68.0, -73.5]) {
    // Triangular cutwaters facing east & west against sea swells
    for (const side of [-1, 1]) {
      d.cyl('stoneDark', [side * 2.05, 3.6, pz], 0.92, 1.25, 8.8, 3, [0, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0]);
      d.cone('stone', [side * 2.05, 8.35, pz], 0.98, 0.85, 3, side > 0 ? Math.PI / 2 : -Math.PI / 2);
    }
    // Broken Gothic arch springings jutting north & south from each pier
    d.beam('stone', [-1.2, 7.2, pz], [-1.2, 9.2, pz + 1.9], 0.55, 0.62);
    d.beam('stone', [1.2, 7.2, pz], [1.2, 9.2, pz + 1.9], 0.55, 0.62);
    d.beam('stone', [-1.2, 7.2, pz], [-1.2, 9.1, pz - 1.8], 0.55, 0.62);
    d.beam('stone', [1.2, 7.2, pz], [1.2, 9.1, pz - 1.8], 0.55, 0.62);
  }
}

function buildS3Detail(d: DetailCollector): void {
  const cx = TOWER_CENTER.x;
  const Y0 = TOWER_CENTER.baseY; // 11.0
  const cz = TOWER_CENTER.z;     // -92.0
  const Y2 = Y0 + 8.0;           // 19.0
  const Y3 = Y0 + 20.0;          // 31.0

  // World-UV stone paving overlays on North Headland & top Lantern Room outer gallery deck
  d.box('walk', [cx, Y0 + 0.012, -81.5], [6.3, 0.02, 9.3], undefined, 2.2);
  d.box('stone', [cx, Y0 + 0.012, cz], [17.8, 0.02, 15.8], undefined, 2.2);
  d.box('walk', [cx - 1.8, Y3 + 0.012, cz], [10.1, 0.02, 13.8], undefined, 2.2);

  // 1. North Headland Cliff Buttresses, Wet Seawater Tide-Skirt & Sea-Wall Coping (y = 0..11)
  d.box('tideAlgae', [cx, 1.15, -77.6], [19.4, 2.2, 2.4], undefined, 2.2);
  d.box('tideAlgae', [cx, 1.15, -101.4], [19.4, 2.2, 2.4], undefined, 2.2);
  for (const side of [-1, 1]) {
    for (const bz of [-82, -88, -94, -100]) {
      d.box('cliff', [cx + side * 9.8, 4.7, bz], [2.4, 10.6, 3.2], [0, 0, -side * 0.09], 2.8);
      d.box('reef', [cx + side * 10.9, 1.3, bz], [2.8, 3.6, 4.2], undefined, 2.4);
    }
  }
  for (let bx = -7.5; bx <= 7.5; bx += 5.0) {
    d.box('cliff', [cx + bx, 4.7, -100.8], [3.2, 10.6, 2.4], [-0.09, 0, 0], 2.8);
    d.box('reef', [cx + bx, 1.3, -101.8], [4.0, 3.6, 2.8], undefined, 2.4);
  }
  // Entrance stone bollards flanking the bridge arrival on headland
  for (const side of [-1, 1]) {
    d.box('stone', [cx + side * 3.15, Y0 + 0.72, -77.1], [0.58, 1.44, 0.58], undefined, 1.6);
    d.cone('stoneDark', [cx + side * 3.15, Y0 + 1.68, -77.1], 0.42, 0.5, 4, Math.PI / 4);
  }

  // 2. Monumental Square Bell-Tower Exterior: battered plinth, corner quoins, string-courses & corbels
  // Battered stone plinth skirt around lower tower exterior (leaves south doorway clear!)
  d.box('stoneDark', [cx, Y0 + 0.9, cz - 6.38], [13.2, 2.0, 0.72], [-0.14, 0, 0], 2.2);
  d.box('stoneDark', [cx - 6.38, Y0 + 0.9, cz], [0.72, 2.0, 13.2], [0, 0, 0.14], 2.2);
  d.box('stoneDark', [cx + 6.38, Y0 + 0.9, cz], [0.72, 2.0, 13.2], [0, 0, -0.14], 2.2);

  // Sloped weather-caps on all 4 lower corner buttresses (y = 20.0) + alternating corner quoins
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      d.box(
        'stone',
        [cx + sx * 6.72, Y0 + 9.25, cz + sz * 6.72],
        [1.72, 0.5, 1.72],
        [sz * 0.22, 0, -sx * 0.22],
        1.6,
      );
      // Alternating raised stone quoins running up the 20m corner piers
      for (let qy = Y0 + 1.2; qy < Y3 - 1.0; qy += 1.8) {
        const wideX = Math.round(qy) % 2 === 0;
        d.box(
          'stoneDark',
          [cx + sx * 5.78, qy, cz + sz * 5.78],
          [wideX ? 1.86 : 1.72, 0.62, wideX ? 1.72 : 1.86],
          undefined,
          1.6,
        );
      }
    }
  }

  // Molded horizontal stone string-courses / belt cornices at each tower floor
  for (const fy of [Y0 + 4.0, Y0 + 8.0, Y0 + 16.0, Y3 - 0.55]) {
    const out = fy > Y3 - 1 ? 6.55 : 6.26;
    const thick = fy > Y3 - 1 ? 0.58 : 0.36;
    const span = out * 2 + 0.5;
    d.box('stone', [cx, fy, cz + out], [span, thick, 0.55], undefined, 2.0);
    d.box('stone', [cx, fy, cz - out], [span, thick, 0.55], undefined, 2.0);
    d.box('stone', [cx + out, fy, cz], [0.55, thick, span], undefined, 2.0);
    d.box('stone', [cx - out, fy, cz], [0.55, thick, span], undefined, 2.0);
  }

  // 24 carved stone corbel / machicolation brackets supporting the overhanging y = 31 outer lantern gallery!
  for (let i = -5.4; i <= 5.4; i += 2.16) {
    for (const s of [-1, 1]) {
      d.box('stoneDark', [cx + i, Y3 - 0.95, cz + s * 6.35], [0.52, 1.15, 0.95], [s * 0.25, 0, 0], 1.4);
      d.box('stoneDark', [cx + s * 6.35, Y3 - 0.95, cz + i], [0.95, 1.15, 0.52], [0, 0, -s * 0.25], 1.4);
    }
  }

  // 3. Gothic Pointed-Arch Tracery high inside all 4 giant open bell-chamber arches (y = 26.8..28.6)
  for (const sz of [-5.7, 5.7]) {
    d.beam('stone', [cx - 4.8, Y2 + 6.4, cz + sz], [cx - 1.6, Y2 + 8.7, cz + sz], 0.52, 0.85);
    d.beam('stone', [cx + 4.8, Y2 + 6.4, cz + sz], [cx + 1.6, Y2 + 8.7, cz + sz], 0.52, 0.85);
    d.box('stoneDark', [cx, Y2 + 8.75, cz + sz], [1.1, 0.95, 1.15], undefined, 1.6);
  }
  for (const sx of [-5.7, 5.7]) {
    d.beam('stone', [cx + sx, Y2 + 6.4, cz - 4.8], [cx + sx, Y2 + 8.7, cz - 1.6], 0.85, 0.52);
    d.beam('stone', [cx + sx, Y2 + 6.4, cz + 4.8], [cx + sx, Y2 + 8.7, cz + 1.6], 0.85, 0.52);
    d.box('stoneDark', [cx + sx, Y2 + 8.75, cz], [1.15, 0.95, 1.1], undefined, 1.6);
  }

  // 4. Carved Stone Architraves around South Doorway, East Light-Intake Window & West Sea-View Lancet
  // South doorway (z = cz + 5.7, open width ~4.2m, y = 11..14.6)
  for (const side of [-1, 1]) {
    d.box('stone', [cx + side * 2.28, Y0 + 1.9, cz + 6.18], [0.42, 3.8, 0.42], undefined, 1.6);
  }
  d.box('stone', [cx, Y0 + 3.82, cz + 6.22], [5.1, 0.52, 0.52], undefined, 1.6);
  d.beam('stoneDark', [cx - 2.3, Y0 + 3.95, cz + 6.25], [cx, Y0 + 5.15, cz + 6.25], 0.36, 0.42);
  d.beam('stoneDark', [cx + 2.3, Y0 + 3.95, cz + 6.25], [cx, Y0 + 5.15, cz + 6.25], 0.36, 0.42);
  // East light-intake window sill & hood mold (y = 12.6..14.6)
  d.box('stone', [cx + 6.22, Y0 + 1.52, cz], [0.38, 0.24, 3.8], undefined, 1.6);
  d.box('stone', [cx + 6.22, Y0 + 3.68, cz], [0.38, 0.28, 3.9], undefined, 1.6);
  // West sea-view lancet window sill, hood & slender stone mullion (y = 15.8..18.0)
  d.box('stone', [cx - 6.22, Y0 + 4.72, cz], [0.38, 0.24, 3.8], undefined, 1.6);
  d.box('stone', [cx - 6.22, Y0 + 7.05, cz], [0.38, 0.28, 3.9], undefined, 1.6);
  d.cyl('stone', [cx - 5.9, Y0 + 5.9, cz], 0.1, 0.1, 2.2, 8);

  // 5. Octagonal Verdigris-Copper Lantern Room (y = 31..40.8): drum cornice, standing-seam dome ribs & ventilator cupola
  const lx = cx - 0.6;
  d.cyl('stone', [lx, Y3 + 1.24, cz], 3.12, 3.05, 0.22, 8);
  d.cyl('bronze', [lx, Y3 + 4.38, cz], 3.18, 2.82, 0.36, 8);
  // 8 standing-seam copper ribs running from eave to dome apex
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    d.beam(
      'bronzeLit',
      [lx + Math.cos(a) * 3.15, Y3 + 4.42, cz + Math.sin(a) * 3.15],
      [lx, Y3 + 7.68, cz],
      0.14,
      0.14,
    );
  }
  // Copper ventilator cupola ball, lightning spire & weathervane arrow
  d.cyl('bronze', [lx, Y3 + 7.72, cz], 0.45, 0.62, 0.48, 8);
  d.sphere('bronzeLit', [lx, Y3 + 8.15, cz], 0.36, 10, 8);
  d.cone('iron', [lx, Y3 + 9.25, cz], 0.1, 1.65, 6);
  d.box('bronzeLit', [lx, Y3 + 9.45, cz], [1.25, 0.1, 0.06], [0, 0.65, 0], 1.0);
  // Corner wrought-iron finials on outer gallery railing posts
  for (const sx of [-6.8, 6.8]) {
    for (const sz of [-6.8, 6.8]) {
      d.sphere('iron', [cx + sx, Y3 + 1.12, cz + sz], 0.14, 8, 6);
    }
  }
}

export function buildChapelDetail(): THREE.Group {
  const d = new DetailCollector();
  buildRingReefDetail(d);
  buildS1Detail(d);
  buildS2Detail(d);
  buildS3Detail(d);
  return d.build();
}
