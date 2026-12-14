import * as THREE from 'three';
import type { PhysicsSystem } from '@/systems/PhysicsSystem';
import { v, Whitebox } from './geometry';
import { CABLE_FROM, CABLE_TO, TERRACES, type Point } from './layout';
import { dressVessel, FOREDECK_START, hullPoint, SHIP_STATIONS, shipOpening } from './harbourVessel';
import { distantRelay } from './mirrorAlleyArt';
import { marketCanvas } from './canvas';
import { WATER_SEAM } from './harbour';

const TIMBER = 0x776758, BEAM = 0x514841, WALK = 0xa99a84, STEEL = 0x6a5150;
const STONE = 0x68757c, ROCK = 0x56636d, WATER = 0x456d78, WHITE = 0xd9e0de, MARK = 0xe5c083;
const OXIDE = 0xa34c34, TEAL = 0x336866, FLAX = 0xdac395, IRON = 0x364749;
export const TOWER_SHELL = 'ch2-tower-shell';
const TOWER_BASE_Y = 14;

export function lighthouseBoomFloor(target: THREE.Vector3, eyeHeight: number): number {
  const { smoothstep, lerp } = THREE.MathUtils;
  const edge = Math.max(Math.abs(target.x + 4) - 3.2, 29 - target.z, target.z - 35);
  const influence = (1 - smoothstep(edge, 0, 2)) * smoothstep(target.y, 12, TOWER_BASE_Y)
    * (1 - smoothstep(target.y, TOWER_BASE_Y + 1, TOWER_BASE_Y + 3));
  const rampClearance = lerp(0.29, 0.47, smoothstep(target.y, TOWER_BASE_Y + 0.25, TOWER_BASE_Y + 1.4));
  const floor = Math.max(TOWER_BASE_Y + 0.3, target.y + rampClearance);
  return lerp(eyeHeight, Math.max(eyeHeight, floor), influence);
}

function surface(vertices: number[]): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geom.computeVertexNormals();
  return geom;
}

const quad = (a: Point, b: Point, c: Point, d: Point): number[] => [...a, ...b, ...c, ...a, ...c, ...d];

function coast(w: Whitebox, harbour: boolean, upperVillage: boolean): void {
  const blockout = !harbour && !upperVillage;
  if (blockout) {
    const water = new THREE.PlaneGeometry(650, 650);
    water.rotateX(-Math.PI / 2);
    w.shape(w.root, water, WATER, [0, 0, -20]);
  }
  const c1 = new THREE.Color(ROCK), c2 = new THREE.Color(0x919a9c);
  for (const side of [-1, 1]) {
    const vertices = Array.from({ length: 13 }, (_, i) => {
      const z = 6 - i * 10;
      const inset = (i === 0 ? 8 : i === 1 ? 2 : 0) + 1.6 * Math.sin(i * 1.55 + side);
      const crest = side < 0 && i <= 5 ? 38.3 : 40 + 4 * Math.sin(i * 1.7 + side);
      return [
        [side * (13.6 + inset), -2, z],
        [side * (14.8 + inset), 11 + Math.sin(i * 2) * 3, z + 1.4 * Math.sin(i)],
        [side * (16 + inset), 26 + Math.cos(i) * 5, z - 1.5 * Math.sin(i)],
        [side * (17 + inset), crest, z],
        [side * (32 + inset), crest, z],
      ] as Point[];
    });
    for (let j = 0; j < vertices.length - 1; j++) {
      for (let band = 0; band < 4; band++) {
        const a = vertices[j]![band]!, b = vertices[j]![band + 1]!;
        const c = vertices[j + 1]![band + 1]!, d = vertices[j + 1]![band]!;
        const color = c1.clone().lerp(c2, (band * 0.12 + (Math.sin(j * 12.2 + side) + 1) * 0.15)).getHex();
        const face = surface(side < 0 ? quad(d, c, b, a) : quad(a, b, c, d));
        w.shape(w.root, face, color, [0, 0, 0], [1, 1, 1], true, undefined, blockout);
      }
    }
    if (blockout) {
      const end = vertices[0]!;
      w.shape(w.root, surface(quad(end[0]!, [side * 32, -2, 7], end[4]!, end[3]!)
        .concat(quad(end[3]!, end[4]!, [side * 32, -2, 7], end[0]!))), ROCK, [0, 0, 0]);
    }
  }
  w.shape(w.root, new THREE.BoxGeometry(), STONE, [0, 16, -116], [35, 36, 10], true, undefined, blockout);
  if (blockout) w.box(w.root, [-8, 35, -113], [18, 11, 12], ROCK);
  const rock = new THREE.IcosahedronGeometry(1, 0);
  for (const [x, y, z, sx, sy, sz] of [
    [-17, 0, 5, 6, 5, 7], [-21, 2, 8, 7, 8, 10], [20, 0, 9, 8, 7, 12],
    [17, 0, 14, 4, 4, 4], [-13, 2, -20, 6, 5, 5], [13, 2, -70, 6, 6, 8],
  ] as const) if (blockout) w.shape(w.root, rock, ROCK, [x, y, z], [sx, sy, sz]);
  if (!blockout) {
    const tuft = new THREE.DodecahedronGeometry(1, 0);
    const ridge = ledgeRock();
    for (const side of [-1, 1]) for (let i = 0; i < 18; i++) {
      const z = -9 - i * 5.8;
      const x = side * (side < 0 && i < 7 ? 33 : 26 + Math.sin(i * 7.1) * 2.4);
      const crest = (side < 0 && i < 7 ? 38.4 : 41.5) + Math.sin(i * 2.4) * 2;
      w.shape(w.root, ridge, [0x394644, 0x434f45, 0x3d4e50][i % 3]!, [x, crest - 5.8, z], [5.3, 5.9, 6.8]);
      for (let k = 0; k < 3; k++) {
        const px = x + Math.cos(k * 2.4) * 2.1, pz = z + Math.sin(k * 2.4) * 2.55;
        const height = 1.9 + Math.sin(k * 6.6 + i * 1.2) * 1.2;
        const lean = 0.7 * height;
        w.beam(w.root, [px, crest - 4, pz], [px + lean, crest + height, pz], 0.26, BEAM);
        for (let j = 0; j < 3; j++) {
          w.shape(w.root, tuft, [0x385957, 0x507264, 0x758764][j]!,
            [px + lean + j * 0.26, crest + height + j * 0.52, pz],
            [2 - j * 0.37, 0.71, 1.32 - j * 0.23]);
        }
      }
    }
    for (const [x, y, z] of [[-31, 43.3, -2], [-23, 32, 4], [-21, 22, 9], [-15.6, 23, 4],
      [-14.2, 30, -11], [24, 19, 9], [29, 30, 2], [28, 12, 17], [-34.8, 49, -17]] as const) {
      for (let i = 0; i < 9; i++) {
        const dx = Math.cos(i * 2.4) * Math.sqrt(i), dz = Math.sin(i * 2.4) * Math.sqrt(i);
        w.shape(w.root, tuft, [0x385957, 0x507264, 0x758764][i % 3]!,
          [x + dx, y - 0.17 * i, z + dz], [1.96, 0.64 + i * 0.07, 1.52]);
      }
      w.beam(w.root, [x, y - 3.9, z], [x - 0.4, y + 1.46, z], 0.22, BEAM);
      w.beam(w.root, [x - 0.4, y + 1.46, z], [x + 1.15, y + 2.51, z], 0.17, BEAM);
      for (let i = 0; i < 3; i++) w.shape(w.root, tuft, [0x385957, 0x507264, 0x758764][i]!,
        [x - 0.32 + i * 0.73, y + 1.66 + i * 0.53, z], [1.79, 0.62, 1.36]);
    }
    const froth = new THREE.IcosahedronGeometry(1, 0);
    for (let i = -4; i <= 4; i++) {
      const x = -3.2 + i * 0.27;
      const lip: Point = [x, 40.4 - Math.abs(i) * 0.44, -116];
      const edge: Point = [x, 36.8, -110 + Math.cos(i * 9) * 0.31];
      const color = [0x7ea7af, 0x9dbfc4, 0xc3d7ce][(i + 4) % 3]!;
      w.beam(w.root, lip, edge, 0.32, color);
      w.beam(w.root, edge, [x + i * 0.14, 0, -108.8], 0.36, color);
      for (let j = 0; j < 4; j++) {
        w.shape(w.root, froth, color, [x + i * 0.32, 0.08, -108.8 + j * 0.84 + Math.sin(i * j)],
          [0.6 + Math.cos(i) * 0.27, 0.72 / (1 + j), 0.72]);
      }
    }
  }
}

function landing(w: Whitebox, playable: boolean): void {
  const g = w.root;
  const spans = playable ? [[-12.9, -4], [-31, -21.6]] as const : [[-30, -4]] as const;
  for (const [from, to] of spans) {
    w.floor(g, [9, 2, (from + to) / 2], 5, to - from, WALK);
    if (playable) w.rail(g, [11.4, 2, from + 0.2], [11.4, 2, to - 0.2], BEAM);
    if (playable) for (let z = from + 0.12; z < to; z += 0.37) {
      w.box(g, [9, 2.012, z], [5.02, 0.046, 0.355], [0x786f60, 0x887967, 0x958371, 0x6b6157][Math.round(z * -17) % 4]!);
    }
  }
  w.floor(g, [9, 2, -29], 6, 6, TIMBER);
  if (!playable) w.rail(g, [11.4, 2, -5], [11.4, 2, -31], BEAM);
  w.rail(g, [6.6, 2, -9], [6.6, 2, playable ? -12.4 : -20], BEAM);
  for (let i = 0; i < 13; i++) {
    const z = -5 - i * 2;
    if (playable && z < -12.9 && z > -21.6) continue;
    w.box(g, [11.1, 0.5, z], [0.23, 3.1, 0.23], BEAM);
    w.box(g, [6.8, 0.5, z], [0.23, 3.1, 0.23], BEAM);
    if (!playable) w.box(g, [9, 2.015, z], [4.85, 0.035, 0.035], BEAM);
  }
  if (!playable) {
    const boat = w.group();
    boat.position.set(4.6, 0.15, -6);
    boat.rotation.y = -0.2;
    w.box(boat, [0, 0.15, 0], [1.45, 0.38, 4.1], TIMBER);
    for (const side of [-1, 1]) {
      w.box(boat, [side * 0.72, 0.38, 0], [0.14, 0.45, 3.8], BEAM);
      w.beam(boat, [side * 0.72, 0.44, -1.8], [0, 0.64, -2.75], 0.16, BEAM);
      w.beam(boat, [side * 0.72, 0.44, 1.8], [0, 0.53, 2.23], 0.16, BEAM);
    }
    for (const z of [-1.2, 0.75]) w.box(boat, [0, 0.49, z], [1.35, 0.1, 0.32], WALK);
    const gate = w.group();
    gate.position.set(4.89, 0, WATER_SEAM);
    w.shape(gate, marketCanvas(0x387876), 0xffffff, [0, 5.28, 0], [1.74, 0.88, 3.64], false,
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
    w.box(gate, [0, 5.18, 0], [3.45, 0.22, 0.52], TEAL);
    for (const x of [-1.1, 1.1]) {
      w.box(gate, [x, 2.2, 0], [0.28, 6.2, 0.34], IRON);
      w.box(gate, [x * 0.55, 4.62, 0], [0.08, 1.1, 0.08], FLAX);
    }
    for (let i = -3; i <= 3; i++) w.box(gate, [i * 0.28, 2.94, 0], [0.269, 2.84, 0.17], TIMBER);
    for (const y of [2.08, 3.5]) w.box(gate, [0, y, 0.1], [2.05, 0.15, 0.08], IRON);
    for (const x of [-11.8, -7.9, -4, 0]) {
      w.box(g, [x, 1.55, WATER_SEAM], [0.29, 3.82, 0.37], IRON);
      for (const y of [0.72, 1.82, 3.13]) w.box(g, [x + 1.95, y, WATER_SEAM], [3.9, 0.14, 0.18], TIMBER);
      for (let j = 1; j < 10; j++) w.box(g, [x + j * 0.39, 0.63, WATER_SEAM], [0.31, 2.5, 0.14], BEAM);
    }
  }
  w.stairs(g, [9, 2, -25], [5.2, 6.2, -33], 2.1, WALK);
  w.floor(g, [4.2, 6.2, -34], 4, 3, WALK);
  for (const z of [-35.2, -32.8]) {
    for (const x of [2.5, 5.9]) w.box(g, [x, 2.6, z], [0.27, 6.85, 0.27], BEAM);
    w.beam(g, [2.5, 1, z], [5.9, 5.88, z], 0.21, OXIDE);
    w.beam(g, [5.9, 1, z], [2.5, 5.88, z], 0.21, OXIDE);
  }
  w.stairs(g, [5.5, 6.2, -34], playable ? [6.6, 10.45, -41.12] : [6.6, 11, -41.95], 1.8, WALK);
  w.floor(g, [5.8, 11, -43.08], 3.2, 2.28, WALK);
}

// Follow the curved gunwale at deck height and meet the straight lower hull at its seam.
function bowPanel(side: number, from: Point, to: Point): THREE.BufferGeometry {
  const vertices: number[] = [];
  const seam = (z: number): Point => v(from).lerp(v(to), (z - from[2]) / (to[2] - from[2])).toArray();
  for (let z = from[2]; z < to[2]; z += 0.5) {
    const end = z + 0.5;
    const a = hullPoint(side, z, 0), b = hullPoint(side, end, 0);
    const c = hullPoint(side, z, 0.09), d = hullPoint(side, end, 0.09);
    vertices.push(...quad(a, c, d, b), ...quad(c, seam(z), seam(end), d));
  }
  return surface(vertices);
}

function vessel(w: Whitebox, playable: boolean, mirrorAlley: boolean): void {
  const ship = w.group();
  ship.name = 'north-herring';
  ship.position.set(-0.5, 10.95, -45);
  ship.rotation.set(0.018, -0.33, 0.036, 'YXZ');
  const stations = SHIP_STATIONS;
  const shell = (side: number, edge: number, [z, width, sheer]: readonly [number, number, number]): Point => [
    side * width * [1, 0.98, 0.81, 0.44][edge]!, [sheer + 0.65, sheer - 1.25, -7.7, -10.0][edge]!, z,
  ];
  const plate = [0x725859, STEEL, 0x594243] as const;
  for (const side of [1, -1]) {
    for (let i = 0; i < stations.length - 1; i++) {
      for (let band = 0; band < 3; band++) {
        if (shipOpening(side, i, band)) continue;
        const a = shell(side, band, stations[i]!), b = shell(side, band + 1, stations[i]!);
        const c = shell(side, band + 1, stations[i + 1]!), d = shell(side, band, stations[i + 1]!);
        const panel = (playable || mirrorAlley) && band === 0 && d[2] > FOREDECK_START
          ? bowPanel(side, b, c)
          : surface(side > 0 ? quad(d, c, b, a) : quad(a, b, c, d));
        panel.userData.twoSided = true;
        w.shape(ship, panel, plate[band]!, [0, 0, 0], [1, 1, 1], true, undefined, !playable && !mirrorAlley);
        if (!playable && !mirrorAlley && band === 1) w.beam(ship, a, d, 0.13, 0x967374);
      }
    }
  }
  const stern = stations[0];
  const transom = surface(quad(shell(1, 0, stern), shell(1, 3, stern), shell(-1, 3, stern), shell(-1, 0, stern)));
  transom.userData.twoSided = true;
  w.shape(ship, transom, STEEL, [0, 0, 0], [1, 1, 1], true);
  w.floor(ship, [0, 0, -25.5], 5.95, 7.2, TIMBER);
  w.floor(ship, [0, 0, -21.5], 8.5, 2.7, TIMBER);
  w.floor(ship, [0, 0, -8], 12.9, 27, TIMBER);
  const flatEnd = playable || mirrorAlley ? FOREDECK_START : 25.5;
  w.floor(ship, [0, 0, (flatEnd + 8.5) / 2], 7.1, flatEnd - 8.5, TIMBER);
  w.floor(ship, [4.55, 0, 6], 3.8, 20, WALK);
  w.floor(ship, [-4.55, 0, 6], 3.8, 20, WALK);
  w.floor(ship, [0, -4.7, 0], 11.7, 31, WALK);
  w.floor(ship, [4.6, -4.7, 9], 3.8, 13, WALK);
  w.rail(ship, [2.65, 0, 6], [2.65, 0, 15.5], BEAM);
  w.rail(ship, [-2.65, 0, 6], [-2.65, 0, 15.5], BEAM);
  for (const z of [-14, -9, -4, 1, 6, 11]) {
    for (const x of [-3.9, 1.25]) {
      w.box(ship, [x, -3.86, z], [2.2, 0.15, 1.35], TIMBER, true);
      for (const sign of [-1, 1]) for (const side of [-1, 1]) {
        w.box(ship, [x + sign * 0.84, -4.27, z + side * 0.49], [0.17, 0.87, 0.17], BEAM);
      }
      if (!playable && !mirrorAlley) for (let i = 0; i < 3; i++) w.box(ship, [x + (i - 1) * 0.62, -3.64, z], [0.52, 0.26, 0.86], 0x758a87);
    }
  }
  for (let i = 0; i < 6; i++) {
    const z = -19 + i * 3.2;
    w.box(ship, [-3.9, 0.42, z], [1.4, 0.84, 1.05], i % 2 ? TIMBER : 0x8d927f, true);
    if (playable || mirrorAlley) continue;
    w.box(ship, [0.8, 2.4, z], [5.9, 0.12, 2.65], i % 2 ? 0x8b8173 : 0x737b77);
    for (const x of [-2, 3.6]) w.box(ship, [x, 1.2, z], [0.12, 2.4, 0.12], BEAM);
  }
  const mast: Point = [0, 16.5, -0.5], boom: Point = [11.8, 10.2, 7.5];
  w.box(ship, [0, 0.35, -0.5], [2.8, 0.7, 2.8], STEEL, true);
  w.beam(ship, [0, 0.6, -0.5], mast, 0.54, BEAM);
  if (!playable) {
    w.beam(ship, [0, 8.2, -0.5], boom, 0.42, STEEL);
    w.beam(ship, mast, boom, 0.075, BEAM);
    w.beam(ship, boom, [11.8, -0.8, 7.5], 0.065, BEAM);
    w.box(ship, [11.8, -1.6, 7.5], [2.0, 1.3, 1.45], TIMBER);
  }
  if (playable || mirrorAlley) dressVessel(w, ship);
  w.shape(ship, new THREE.BoxGeometry(), 0x594f48, [-1.8, 1.5, -21], [4.2, 3, 5], true, undefined, !playable && !mirrorAlley);
  if (!playable && !mirrorAlley) {
    w.box(ship, [-1.8, 3.13, -21], [4.7, 0.3, 5.45], 0x826f65);
    w.box(ship, [-2.9, 4, -22.1], [0.68, 2.2, 0.68], STEEL);
    w.box(ship, [-2.9, 5.1, -22.1], [0.93, 0.2, 0.93], BEAM);
    w.box(ship, [0, 2.8, 24], [4.1, 0.3, 3], STEEL);
    w.beam(ship, [0, 1, 26], [0, 5.3, 26], 0.26, BEAM);
    w.beam(ship, [-1.7, 4.7, 26], [1.7, 4.7, 26], 0.16, BEAM);
  }
  w.floor(w.root, [-7.4, 11, -43], 10.8, 2.1, WALK);
  w.rail(w.root, [-12.8, 11, -42], [-3.8, 11, -42], BEAM);
  w.floor(w.root, [9.1, 11, -43], 7.4, 2.1, WALK);
  w.rail(w.root, [7.65, 11, -42], [12.4, 11, -42], BEAM);
  for (const x of [-11, 10.8]) w.beam(w.root, [x, 10.7, -43], [x * 1.45, 6.7, -43], 0.27, BEAM);
}

function cliffHouseSupports(w: Whitebox, h: THREE.Group, face: number, width: number, variant: number,
  ledge: THREE.BufferGeometry): void {
  const length = width * 0.88, sill = -2.65 - (variant % 3) * 0.32;
  const foot = -0.53;
  const height = 6.4 + variant % 4 * 1.2;
  w.shape(h, ledge, variant % 2 ? 0x434f45 : 0x3d4e50, [-4.7, sill - height - 0.54, 0], [5.7, height, 5.7]);
  for (const dir of [-1, 1]) {
    w.shape(h, ledge, 0x394644, [-4.6, sill - 6.65, dir * 2.93], [4.85, 5.86 - (dir + 1) * 0.57, 2.47]);
    for (let i = 0; i < 4; i++) w.shape(h, ledge, i % 2 ? 0x597559 : 0x385957,
      [-0.36 - i * 0.42, sill - 0.69 - (dir + 1) * 0.57, dir * (2.78 + 0.16 * Math.sin(i * 4))],
      [0.6, 0.31 + i * 0.13, 0.69]);
  }
  w.box(h, [-1.86, sill - 0.57, 0], [4.01, 0.53, length + 1.67], STONE);
  w.box(h, [foot, sill - 0.22, 0], [1.16, 0.34, length + 1.16], BEAM);
  w.box(h, [face + 0.32, -0.43, 0], [0.31, 0.3, width + 0.75], BEAM);
  for (const side of [-1, 1]) {
    const z = side * length / 2;
    w.box(h, [foot, sill / 2, z], [0.32, -sill, 0.32], BEAM);
    w.beam(h, [face + 0.32, -0.43, z], [foot, sill, z], 0.3, OXIDE);
    w.beam(h, [foot, sill, z], [foot, -0.39, -z], 0.18, TIMBER);
    w.beam(h, [face + 0.5, -0.44, z], [-6, -0.44, z], 0.27, TIMBER);
    w.box(h, [foot, sill + 0.11, z], [0.6, 0.31, 0.59], IRON);
    w.box(h, [face + 0.51, -0.42, z], [0.1, 0.16, 0.16], FLAX);
    w.box(h, [-2.4, -1.57, z], [0.27, 2.59, 0.26], BEAM);
  }
}

function house(w: Whitebox, ledge: THREE.BufferGeometry, x: number, y: number, z: number, side: number,
  variant: number, stilts = true, playable = false): void {
  const h = w.group();
  h.position.set(x, y, z);
  h.rotation.y = side > 0 ? Math.PI : 0;
  const depth = 3.8 + (variant % 3) * 0.45, width = 3.2 + (variant % 2) * 0.8;
  const wall = [0x89735f, 0x9b8375, 0x937975, 0x7d8177][variant % 4]!;
  w.box(h, [0, -0.16, 0], [depth + 1.5, 0.31, width + 0.7], WALK, true);
  const height = 2.65 + (variant % 3) * 0.16;
  const face = depth / 2;
  w.box(h, [-0.3, height / 2, 0], [depth - 0.57, height, width], wall, true);
  w.box(h, [face - 0.11, height / 2, 0], [0.21, height, width], wall, true);
  const half = width / 2 + 0.22;
  const rise = playable ? 1 + variant % 3 * 0.34 : 1.05;
  const ridge = height + rise;
  const r1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan2(rise, half));
  const r2 = r1.clone().invert();
  const roofDepth = Math.hypot(half, rise);
  for (const dir of [-1, 1]) w.orientedBox(h, [0, height + rise / 2, dir * half / 2],
    [depth + 0.55, 0.16, roofDepth], IRON, dir < 0 ? r1 : r2);
  w.shape(h, surface([face, height, -half, face, ridge, 0, face, height, half]), wall, [0, 0, 0]);
  w.box(h, [face + 0.012, 1.06, -0.62], [0.045, 2.12, 0.87], BEAM);
  w.box(h, [face + 0.021, 1.69, 0.61], [0.055, 0.75, 0.83], 0x444e54);
  w.box(h, [face + 0.135, 2.62, 0.68], [0.20, 0.55, 1.12], BEAM);
  if (variant % 4 !== 1) w.box(h, [face + 0.25, 2.63, 0.68], [0.1, 0.37, 0.86], 0xbccfd3);
  if (playable) {
    const paint = [TEAL, OXIDE, 0x455e6b, 0x916141][variant % 4]!;
    const planks = [0x907054, 0x967656, 0x846551, 0x886f5c];
    for (let j = 0; j < Math.ceil(height / 0.19); j++) {
      const cy = j * 0.19 + 0.08;
      const color = planks[(j + variant * 3) % planks.length]!;
      for (const dir of [-1, 1]) {
        w.box(h, [0, cy, dir * (width / 2 + 0.02)], [depth + 0.05, 0.171, 0.079], color);
        if (cy > 2.18) w.box(h, [face + 0.006, cy, dir * 0.42 * width], [0.066, 0.173, width * 0.16], color);
        else {
          const start = dir === -1 ? -width / 2 : 1.05, end = dir === -1 ? -1.06 : width / 2;
          w.box(h, [face + 0.024, cy, (start + end) / 2], [0.072, 0.173, end - start], color);
        }
      }
    }
    for (const dir of [-1, 1]) {
      w.box(h, [face + 0.05, height / 2, dir * width / 2], [0.14, height, 0.15], BEAM);
      const rot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dir * (Math.atan2(rise, half) - 0.078));
      const tile = variant % 3 === 1 ? [0x864833, OXIDE, 0x914e37] : [0x3a525b, 0x426264, 0x486e6b];
      for (let row = 0; row < 6; row++) for (let j = 0; j < 7; j++) {
        const t = (row + 0.5) / 6;
        w.orientedBox(h, [(j - 3) * (depth + 0.55) / 7, ridge - rise * t + 0.096,
          dir * (half * t + 0.068)], [(depth + 0.5) / 7, 0.085, roofDepth / 6 + 0.07],
          tile[(j * 5 + row * 7 + variant) % 3]!, rot);
      }
      w.beam(h, [face + 0.28, height - 0.015, dir * half], [face + 0.28, ridge + 0.04, 0], 0.16, BEAM);
      w.beam(h, [face + 0.36, height + 0.06, dir * half], [face + 0.36, ridge + 0.08, 0], 0.072, FLAX);
      w.box(h, [0, height - 0.06, dir * half], [depth + 0.67, 0.15, 0.15], paint);
      w.box(h, [face + 0.091, 1.08, -0.62 + dir * 0.47], [0.16, 2.21, 0.12], paint);
      w.box(h, [face + 0.07, 1.69, 0.61 + dir * 0.46], [0.12, 0.88, 0.095], FLAX);
      w.box(h, [face + 0.06, 1.69, 0.61 + dir * 0.61], [0.064, 0.82, 0.23], paint);
      for (const y of [0.18, 1.16, 2.2]) w.box(h, [0, y, dir * (width / 2 + 0.06)],
        [depth + 0.15, 0.094, 0.115], paint);
    }
    w.box(h, [0, ridge + 0.13, 0], [depth + 0.84, 0.19, 0.23], IRON);
    w.box(h, [face + 0.09, 2.21, 0], [0.2, 0.15, width + 0.14], paint);
    w.box(h, [face + 0.088, 1.69, 0.61], [0.09, 0.062, 0.87], FLAX);
    w.box(h, [face + 0.072, 1.69, 0.61], [0.058, 0.71, 0.82], variant % 3 === 1 ? 0xe3a05a : 0x577881);
    for (let j = -2; j <= 2; j++) w.box(h, [face + 0.05, 1.08, -0.62 + j * 0.163], [0.062, 2, 0.15], paint);
    for (const y of [0.36, 1.8]) w.box(h, [face + 0.088, y, -0.62], [0.046, 0.097, 0.83], BEAM);
    w.box(h, [face + 0.135, 1.07, -0.37], [0.12, 0.075, 0.19], FLAX);
    w.box(h, [face + 0.06, height + 0.31, 0], [0.1, 0.46, 0.56], IRON);
    for (let j = 0; j < 3; j++) w.box(h, [face + 0.13, height + 0.16 + j * 0.15, 0], [0.09, 0.06, 0.6], TIMBER);
    if (variant % 3 !== 2) {
      w.box(h, [0.34, ridge - 0.09, -0.79], [0.42, 1.82, 0.47], STONE);
      w.box(h, [0.34, ridge + 0.75, -0.79], [0.55, 0.14, 0.6], IRON);
      w.box(h, [0.34, ridge + 0.821, -0.79], [0.24, 0.014, 0.26], BEAM);
    }
    w.box(h, [face + 0.07, 1.28, 0.61], [0.2, 0.085, 1.02], TIMBER);
    w.box(h, [face + 0.12, 1.7, 0.61], [0.06, 0.74, 0.055], FLAX);
    w.box(h, [face + 0.23, -0.24, 0], [1.16, 0.21, width + 0.83], paint);
    if (variant % 4 !== 1) {
      const angle = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.39);
      w.orientedBox(h, [face + 0.3, 2.66, 0.68], [0.085, 0.46, 0.94], 0x758e97, angle);
      w.orientedBox(h, [face + 0.352, 2.7, 0.68], [0.025, 0.227, 0.78], 0xd0e3e6, angle);
      w.beam(h, [face + 0.19, 2.38, 1.22], [face + 0.43, 2.7, 1.22], 0.084, BEAM);
    }
  }
  if (!stilts) return;
  cliffHouseSupports(w, h, face, width, variant, ledge);
}

function clotheslines(w: Whitebox): void {
  const g = w.root;
  const float = new THREE.OctahedronGeometry(1);
  for (const [start, end] of [
    [[-16, 31.3, -47], [16, 37, -47]], [[-17, 31.3, -68], [17, 39.2, -65]],
    [[-18, 40.2, -78], [16, 33.2, -77]],
  ] as const) {
    for (const [x, y, z] of [start, end]) {
      w.box(g, [x, y - 1.67, z], [0.13, 3.82, 0.13], BEAM);
      w.box(g, [x, y, z], [0.19, 0.22, 0.19], OXIDE);
    }
    const line = (t: number): Point => {
      const p = v(start).lerp(v(end), t);
      p.y -= Math.sin(Math.PI * t) * 3.1;
      return p.toArray();
    };
    for (let i = 0; i < 32; i++) {
      const a = line(i / 32), b = line((i + 1) / 32);
      w.beam(g, a, b, 0.044, BEAM);
      if (i < 3 || i > 28 || i % 7 === 0) continue;
      const c = [TEAL, FLAX, OXIDE, FLAX, OXIDE][i % 5]!;
      const [x, y, z] = a;
      if (i % 4 === 0) {
        w.shape(g, float, c, [x, y - 0.28, z], [0.18, 0.34, 0.18]);
      } else {
        const drop = 0.51 + Math.sin(i * 5.2) * 0.16;
        const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25, 0.16 * Math.sin(i), Math.atan2(b[1] - y, b[0] - x)));
        w.orientedBox(g, [x + 0.37, (y + b[1]) / 2 - drop / 2, z + 0.09], [0.69, drop, 0.039], c, rot);
      }
    }
  }
}

function ledgeRock(): THREE.BufferGeometry {
  const ledge = new THREE.IcosahedronGeometry(1, 2);
  const p = ledge.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const shelf = Math.min(1, y * 1.84);
    const fault = 0.95 + 0.09 * Math.sin(z * 12 + x * 7);
    p.setXYZ(i, x * fault + 0.24 * (shelf - 0.66), shelf - z * 0.04, z * fault);
  }
  ledge.computeVertexNormals();
  return ledge;
}

function serviceLadder(w: Whitebox, x: number, z: number, low: number, high: number): void {
  const g = w.root, side = Math.sign(x);
  for (const y of [low, high]) {
    w.box(g, [x + side * 0.93, y - 0.16, z], [1.67, 0.31, 1.46], TIMBER);
    w.box(g, [x + side * 0.16, y - 0.22, z], [0.24, 0.27, 1.56], OXIDE);
    for (const dz of [-0.61, 0.61]) {
      w.beam(g, [x, y - 0.37, z + dz], [side * 20, y - 0.37, z + dz], 0.19, BEAM);
      w.beam(g, [x, y - 0.37, z + dz], [side * 20, y - 3.67, z + dz], 0.21, OXIDE);
    }
  }
  for (const dz of [-0.36, 0.36]) {
    w.beam(g, [x, low - 0.3, z + dz], [x, high + 0.89, z + dz], 0.13, BEAM);
    w.beam(g, [x, high + 0.89, z + dz], [x + side * 0.72, high + 0.89, z + dz], 0.11, OXIDE);
    w.box(g, [x + side * 0.72, high + 0.45, z + dz], [0.1, 0.9, 0.1], BEAM);
  }
  for (let y = low + 0.32; y < high; y += 0.36) w.box(g, [x, y, z], [0.16, 0.09, 0.86], WALK);
}

function heights(w: Whitebox, playable: boolean): void {
  const g = w.root;
  const ledge = ledgeRock();
  if (playable) clotheslines(w);
  const west = [[-16, 7, -27], [-16, 11, -47], [-16, 14, -67], [-17, 18, -57], [-16, 21, -81], [-17, 25, -47], [-18, 28, -68], [-17, 32, -57], [-17, 34, -32], [-19, 37, -78]] as const;
  const east = [[15, 5, -29], [15, 11, -42], [16, 15, -57], [15, 19, -66], [16, 19, -34], [16, 22, -49], [16, 27, -61], [17, 30, -77], [17, 34, -47], [18, 36, -65]] as const;
  west.forEach(([x, y, z], i) => house(w, ledge, x, y, z, -1, i, true, playable));
  east.forEach(([x, y, z], i) => house(w, ledge, x, y, z, 1, i + 2, true, playable));
  const eastLanding: Point = [12.65, 15, -56];
  const openingHalfWidth = 1.2;
  for (const [x, y, z] of east) {
    const p = x - 2.4;
    w.floor(g, [p, y, z], 2, 7.1, TIMBER);
    for (const dz of [-3.2, 3.2]) {
      w.beam(g, [p - 0.97, y - 0.38, z + dz], [x + 6, y - 0.38, z + dz], 0.27, OXIDE);
      w.beam(g, [p - 0.87, y - 0.42, z + dz], [x + 0.53, y - 2.94, z + dz], 0.25, TIMBER);
      w.box(g, [x + 0.53, y - 1.68, z + dz], [0.28, 2.76, 0.28], BEAM);
      w.box(g, [x + 0.53, y - 3.05, z + dz * 0.74], [0.47, 0.4, 2.28], BEAM);
      w.box(g, [x + 2.6, y - 3.32, z + dz], [4.87, 0.48, 0.75], STONE);
    }
    const railX = p - 0.9;
    const entrance = y === 11 ? [-44.15, -41.85] : y === eastLanding[1]
      ? [eastLanding[2] - openingHalfWidth, eastLanding[2] + openingHalfWidth] : null;
    if (entrance) {
      w.rail(g, [railX, y, z - 3.5], [railX, y, entrance[0]!], BEAM);
      w.rail(g, [railX, y, entrance[1]!], [railX, y, z + 3.5], BEAM);
    } else {
      w.rail(g, [railX, y, z - 3.5], [railX, y, z + 3.5], BEAM);
    }
  }
  w.stairs(g, [11.7, 11, -43.5], eastLanding, 1.85, WALK, { endInset: openingHalfWidth });
  w.stairs(g, eastLanding, [12.35, 19, -62.45], 1.85, WALK, { startInset: openingHalfWidth });
  for (const [a, b] of TERRACES) {
    w.stairs(g, a, b, 1.9, WALK);
    const mid = v(a).lerp(v(b), 0.5);
    w.beam(g, [mid.x + 0.98, mid.y - 0.33, mid.z], [-21, mid.y - 0.33, mid.z], 0.27, TIMBER);
    w.beam(g, [mid.x + 0.78, mid.y - 0.36, mid.z], [-21, mid.y - 4.9, mid.z], 0.25, OXIDE);
    for (const side of [-1, 1]) {
      const x = a[0] + side * 0.83;
      w.beam(g, [x, a[1] - 0.14, a[2]], [x, b[1] - 0.14, b[2]], 0.22, BEAM);
      const steps = Math.ceil((b[1] - a[1]) / 0.25);
      for (let j = 0; j < steps; j++) {
        const p = v(a).lerp(v(b), (j + 1) / steps);
        const run = (b[2] - a[2]) / steps;
        w.box(g, [x, p.y + 0.003, p.z - run / 2], [0.18, 0.014, Math.abs(run) - 0.02], j % 4 ? TIMBER : OXIDE);
      }
    }
    w.floor(g, [-11.6, a[1], a[2] + (a[2] === -43 ? 1.05 : -1.05)], 4.45, 2.2, TIMBER);
    w.floor(g, [-11.6, b[1], b[2] + (b[2] === -43 ? 1.05 : -1.05)], 4.45, 2.2, TIMBER);
    for (const p of [a, b]) {
      w.beam(g, [p[0], p[1] - 0.2, p[2]], [-21, p[1] - 4, p[2]], 0.27, BEAM);
    }
  }
  serviceLadder(w, 12.37, -63.59, 19, 27);
  serviceLadder(w, 13.36, -66.24, 27, 36);
  serviceLadder(w, -14.05, -69.3, 14, 28);
  serviceLadder(w, 13.15, -51.62, 15, 22);
  serviceLadder(w, 13.97, -81.21, 26.16, 30);
  w.shape(g, ledge, 0x3d4e50, [20.5, 10.6, -83.25], [6.4, 11.4, 5.2],
    false, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  w.floor(g, [-15.7, 39, -41.1], 12.9, 3.0, WALK);
  w.floor(g, [-17.7, 39, -24.5], 6, 33.4, STONE, 'cliff-path-surface-stone');
  w.floor(g, [-20, 39, -9], 11.8, 13.0, STONE, 'station-surface-stone');
  w.rail(g, [-14.8, 39, -37], [-14.8, 39, -13], BEAM);
  for (const x of [-25.3, -22.1, -18.8, -15.2]) {
    w.beam(g, [x, 38.53, -2.6], [x, 38.53, -8.4], 0.35, TIMBER);
    w.beam(g, [x, 38.53, -2.6], [Math.min(-19, x), 33.5, -9.3], 0.44, OXIDE);
  }
  w.box(g, [-20, 38.55, -2.58], [12.05, 0.39, 0.46], BEAM);
  for (let z = -41; z < -4; z += 4) {
    w.box(g, [-18.3, 38.6, z], [7.45, 0.36, 0.37], BEAM);
    w.beam(g, [-14.8, 38.6, z], [-21, 33, z], 0.37, OXIDE);
  }
  house(w, ledge, -22, 39, -16, -1, 0, false, playable);
  w.box(g, [-18.35, 40.5, -17.15], [0.18, 1.7, 2.1], BEAM);
  w.box(g, [-18.22, 40.5, -17.15], [0.15, 1.48, 1.89], 0xbccfd3);
  const tank = new THREE.CylinderGeometry(1.45, 1.35, 2.0, 12);
  w.shape(g, tank, STEEL, [-22, 40, -9]);
  w.shape(g, new THREE.CylinderGeometry(1.37, 1.37, 0.09, 12), WATER, [-22, 41.02, -9]);
  w.beam(g, [-22, 41.05, -10.2], [-26, 42.1, -39], 0.22, WATER, 0.47);
  w.beam(g, [-26, 42.1, -39], [-27, 44, -106], 0.22, WATER, 0.47);
  for (let i = 0; i < 16; i++) {
    const p = i < 5 ? v([-22, 41.05, -10.2]).lerp(v([-26, 42.1, -39]), i / 5)
      : v([-26, 42.1, -39]).lerp(v([-27, 44, -106]), (i - 5) / 10);
    w.box(g, [p.x, p.y - 4, p.z], [0.25, 8, 0.25], BEAM);
    w.box(g, [p.x, p.y - 0.18, p.z], [0.87, 0.16, 0.27], OXIDE);
  }
  const wheel = w.group();
  wheel.position.set(-1.7, 4.1, -108.8);
  w.box(wheel, [0, 0, -3.4], [0.53, 0.53, 8], BEAM);
  for (const side of [-1, 1]) w.beam(wheel, [0, 0, 0.47], [side * 3, -5.2, 0.47], 0.39, TIMBER);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = a + Math.PI / 6;
    w.beam(wheel, [0, 0, 0], [2.25 * Math.cos(a), 2.25 * Math.sin(a), 0], 0.16, TIMBER);
    w.beam(wheel, [2.1 * Math.cos(a), 2.1 * Math.sin(a), 0], [2.65 * Math.cos(a), 2.65 * Math.sin(a), 0], 0.25, OXIDE, 1.35);
    w.beam(wheel, [2.25 * Math.cos(a), 2.25 * Math.sin(a), 0], [2.25 * Math.cos(b), 2.25 * Math.sin(b), 0], 0.29, BEAM);
  }
}

function lighthouse(w: Whitebox, playable: boolean, station: boolean): void {
  const g = w.root, tx = -4, tz = 35, baseY = TOWER_BASE_Y;
  const stack = new THREE.CylinderGeometry(4.8, 7.8, 15.7, 8);
  if (!playable) {
    w.shape(g, stack, ROCK, [tx, 6.1, tz], [1.1, 1, 1]);
    w.shape(g, new THREE.CylinderGeometry(4.25, 5.2, 4.6, 7), STONE, [tx, 11.5, tz]);
  }
  w.floor(g, [tx, baseY, 34.4], 7.1, 11.2, STONE);
  const point = (r: number, theta: number, y: number): Point => [tx + r * Math.cos(theta), y, tz + r * Math.sin(theta)];
  const shellBase = station ? 3.35 : 3.05;
  const shellCollider = station ? 'wall' : true;
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6;
    const a0 = point(shellBase, a, 14), b0 = point(shellBase, b, 14);
    const a1 = point(2.6, a, 32), b1 = point(2.6, b, 32);
    if (i === 8 || i === 9) {
      const radius = station ? THREE.MathUtils.lerp(shellBase, 2.6, 2.6 / 18) : 2.98;
      const a2 = point(radius, a, 16.6), b2 = point(radius, b, 16.6);
      w.shape(g, surface(quad(a2, a1, b1, b2)), WHITE, [0, 0, 0], [1, 1, 1], shellCollider, undefined, !playable);
    } else {
      w.shape(g, surface(quad(a0, a1, b1, b0)), i % 3 === 0 ? 0xb7c5c4 : WHITE, [0, 0, 0], [1, 1, 1], shellCollider, undefined, !playable);
    }
    w.beam(g, point(2.54, a, 32.1), point(2.54, a, 34.85), 0.16, BEAM);
    if (!station) w.shape(g, surface(quad(point(2.53, a, 32.4), point(2.53, a, 34.6), point(2.53, b, 34.6), point(2.53, b, 32.4))), 0x303d44, [0, 0, 0]);
  }
  const stone = [0x92958a, 0x828b86, 0x9ca29b, 0x767d75, 0x9b9181];
  const chunks = stone.map((): number[] => []);
  const n = 28;
  for (let row = 0; row < 36; row++) for (let i = 0; i < n; i++) {
    const theta = ((i + (row % 2) * 0.5) / n) * 2 * Math.PI;
    const a = theta + 0.011, b = theta + 2 * Math.PI / n - 0.011;
    if (row < 6 && theta > Math.PI * 1.29 && theta < Math.PI * 1.67) continue;
    const y = 14 + row * 0.5;
    const r = THREE.MathUtils.lerp(shellBase, 2.6, row / 36) + 0.063 + 0.028 * Math.sin(row * 7.4 + i * 9.59);
    const top = r - (shellBase - 2.6) / 36;
    chunks[(row * 11 + i * 7) % stone.length]!.push(...quad(point(r, a, y), point(top, a, y + 0.47),
      point(top, b, y + 0.47), point(r, b, y)));
  }
  chunks.forEach((vertices, i) => w.shape(g, surface(vertices), stone[i]!, [0, 0, 0]));
  if (station) {
    for (let row = 0; row < 27; row++) {
      const y = 14.32 + row * 0.65;
      const radius = THREE.MathUtils.lerp(shellBase, 2.6, (y - 14) / 18) - 0.02;
      for (let i = 0; i < 12; i++) {
        if (y < 16.7 && (i === 8 || i === 9)) continue;
        const a = i * Math.PI / 6, b = a + Math.PI / 6;
        w.beam(g, point(radius, a, y), point(radius, b, y), row % 8 ? 0.047 : 0.14, row % 8 ? stone[2]! : TEAL);
      }
    }
  }
  if (!station) {
    w.shape(g, new THREE.CylinderGeometry(2.58, 3.01, 18, 36), 0x535f61, [tx, 23, tz]);
    for (const [y, r] of [[14.13, 3.3], [16.13, 3.16], [31.73, 2.84], [32.1, 3.27], [34.56, 3.15]] as const) {
      w.shape(g, new THREE.CylinderGeometry(r, r + 0.06, 0.24, 24), y > 32 ? BEAM : stone[2]!, [tx, y, tz]);
    }
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, b = a + Math.PI / 12;
      w.beam(g, point(3.19, a, 32.14), point(3.19, a, 33.05), 0.057, BEAM);
      for (const y of [32.57, 33.05]) w.beam(g, point(3.19, a, y), point(3.19, b, y), 0.069, BEAM);
    }
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      w.beam(g, point(2.55, a, 30.94), point(3.19, a, 31.96), 0.155, TEAL);
      w.beam(g, point(3.21, a, 34.56), point(0.03, a, 36.26), 0.078, MARK);
      if (i % 3 !== 0) continue;
      for (const y of [19.8, 25.58, 29.86]) {
        const r = THREE.MathUtils.lerp(shellBase, 2.6, (y - 14) / 18);
        w.box(g, point(r + 0.07, a, y), i % 6 ? [0.7, 1.28, 0.23] : [0.23, 1.28, 0.7], IRON);
      }
    }
    w.beam(g, point(0, 0, 35.4), point(0, 0, 37.55), 0.12, IRON);
    w.box(g, [tx, 37.23, tz], [1.84, 0.07, 0.07], MARK);
    w.box(g, [tx - 0.73, 37.23, tz], [0.53, 0.39, 0.055], OXIDE);
  }
  const fullSteps = 96, rise = 18 / fullSteps;
  const outerGuardStart = baseY + 0.3;
  const inner = 1.27, outer = 2.52, segments: number[] = [], guard: number[] = [], skirt: number[] = [];
  for (let i = 0; i < fullSteps; i++) {
    const turn = 6.5 * Math.PI / fullSteps;
    const a = -Math.PI / 2 + i * turn, b = a + turn, y = baseY + i * rise;
    segments.push(...quad(point(inner, a, y), point(inner, b, y + rise), point(outer, b, y + rise), point(outer, a, y)));
    if (station) {
      w.beam(g, point(inner, a, y - 0.065), point(outer, a, y - 0.065), 0.14, i % 4 ? TIMBER : OXIDE);
      if (i % 3 === 0) w.beam(g, point(inner, a, y - 0.16), point(3.02 - i * 0.005, a, y - 0.73), 0.13, IRON);
      for (const radius of [inner, outer]) {
        w.beam(g, point(radius, a, y - 0.09), point(radius, b, y + rise - 0.09), 0.16, TIMBER);
        if (radius === outer && y + rise <= outerGuardStart) continue;
        let edgeA = point(radius, a, y);
        const edgeB = point(radius, b, y + rise);
        const startsOuterGuard = radius === outer && y < outerGuardStart;
        if (startsOuterGuard) edgeA = v(edgeA).lerp(v(edgeB), (outerGuardStart - y) / rise).toArray();
        const railA: Point = [edgeA[0], edgeA[1] + 0.88, edgeA[2]];
        const railB = point(radius, b, y + rise + 0.88);
        if (radius === inner) {
          if (i === 0) skirt.push(...edgeA, ...edgeB, ...point(inner, b, baseY));
          else if (i < 10) skirt.push(...quad(point(inner, a, baseY), edgeA, edgeB, point(inner, b, baseY)));
        }
        w.beam(g, railA, railB, 0.076, BEAM);
        if (startsOuterGuard || i % 6 === 0) w.beam(g, edgeA, railA, 0.095, BEAM);
        if (i === fullSteps - 1) w.beam(g, edgeB, railB, 0.095, BEAM);
        guard.push(...quad(edgeA, railA, railB, edgeB));
      }
    }
  }
  const spiral = surface(segments);
  w.shape(g, spiral, WALK, [0, 0, 0], [1, 1, 1], true);
  if (station) {
    const plinth = surface(skirt);
    plinth.userData.twoSided = true;
    w.shape(g, plinth, WALK, [0, 0, 0], [1, 1, 1], 'wall');
    const lip = surface(guard);
    w.shape(g, lip, BEAM, [0, 0, 0], [1, 1, 1], 'wall', undefined, false);
    lip.dispose();
  }
  const gallery = new THREE.RingGeometry(2.54, 3.22, 12);
  gallery.rotateX(-Math.PI / 2);
  w.shape(g, gallery, BEAM, [tx, 32.12, tz], [1, 1, 1], true);
  w.floor(g, [tx + 1.15, 32, tz + 0.68], 2.35, 1.72, BEAM);
  w.shape(g, new THREE.ConeGeometry(3.22, 1.7, 12), 0x365f5d, [tx, 35.39, tz]);
  if (!station) {
    w.shape(g, new THREE.CylinderGeometry(0.59, 0.77, 1.55, 8), STEEL, [tx, 32.85, tz]);
    w.shape(g, new THREE.OctahedronGeometry(0.7), 0xa5bfc9, [tx, 33.8, tz], [1, 0.64, 1]);
  }

  for (const end of [CABLE_FROM, CABLE_TO]) {
    for (const offset of [-1.4, 1.4]) w.box(g, [end[0] + offset, end[1] + 2.25, end[2]], [0.36, 4.5, 0.36], BEAM);
    w.box(g, [end[0], end[1] + 4.3, end[2]], [3.4, 0.31, 0.35], BEAM);
  }
  for (const offset of [-0.45, 0.45]) {
    w.beam(g, [CABLE_FROM[0] + offset, CABLE_FROM[1] + 4.5, CABLE_FROM[2]],
      [CABLE_TO[0] + offset, CABLE_TO[1] + 4.5, CABLE_TO[2]], 0.085, BEAM);
  }
  if (station) return;
  for (const dx of [-0.82, 0.82]) for (const dz of [-0.78, 0.78]) {
    w.beam(g, [CABLE_FROM[0] + dx, CABLE_FROM[1], CABLE_FROM[2] + dz],
      [CABLE_FROM[0] + dx, CABLE_FROM[1] + 2, CABLE_FROM[2] + dz], 0.12, STEEL);
  }
  w.box(g, CABLE_FROM, [1.85, 0.26, 1.8], STEEL);
  w.box(g, [CABLE_FROM[0], CABLE_FROM[1] + 2, CABLE_FROM[2]], [1.92, 0.16, 1.9], STEEL);
  w.beam(g, [CABLE_FROM[0], CABLE_FROM[1] + 2.08, CABLE_FROM[2]], [-17, 43.35, -5], 0.12, BEAM);
}

export function buildVillage(physics: PhysicsSystem, playable = false, mirrorAlley = false, lighthouseStation = false): THREE.Group {
  const w = new Whitebox(physics);
  coast(w, playable, mirrorAlley || lighthouseStation);
  landing(w, playable);
  vessel(w, playable, mirrorAlley || lighthouseStation);
  heights(w, playable || mirrorAlley || lighthouseStation);
  if (playable || lighthouseStation) distantRelay(w, lighthouseStation);
  if (lighthouseStation) {
    const tower = new Whitebox(physics, false);
    lighthouse(tower, playable, true);
    tower.finish();
    tower.root.name = TOWER_SHELL;
    w.root.add(tower.root);
  } else lighthouse(w, playable, false);
  for (const [x, y, z] of playable || mirrorAlley || lighthouseStation ? [] : [[5, 1.1, -10], [9, 2.5, -24], [-14, 15.2, -55], [-21, 40.5, -9], [-4, 33.8, 35]] as const) {
    w.shape(w.root, new THREE.OctahedronGeometry(0.25), MARK, [x, y, z]);
  }
  w.finish();
  return w.root;
}
