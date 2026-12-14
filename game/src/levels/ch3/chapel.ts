import * as THREE from 'three';
import type { PhysicsSystem } from '@/systems/PhysicsSystem';
import { Whitebox } from '@/levels/ch2/geometry';
import { enableVerticalCutaway } from '@/render/occlusionCutaway';
import { BASE_MIRROR_POS, MIRROR_BODY_HEIGHT, MIRROR_BODY_RADIUS } from './bellTower';
import { upgradeWhiteboxMaterials } from './ch3Materials';
import { buildChapelDetail } from './chapelDetail';
import { TOWER_CENTER, type Point } from './layout';

const SEA = 0x3b5965;
const REEF = 0x4c5862;
const CLIFF = 0x5c6870;
const STONE = 0x7a858c;
const STONE_DARK = 0x586269;
const WALK = 0xa7a194;
const MOSS_STONE = 0x727c75;
const TIMBER = 0x6f5f50;
const BEAM = 0x4c4239;
const BRONZE = 0x5c756c;
const BRONZE_LIT = 0x8ea396;
const IRON = 0x43494f;
const WHITE_MARK = 0xdbe2e4;
const GLASS = 0x9ab3bc;
const AMBER_MARK = 0xd8a862;
export const CLOISTER_PIERS = 'east-cloister-piers';
export const TOWER_BASE_STAIRS = 'tower-base-stairs';

function addPointedArch(
  w: Whitebox,
  parent: THREE.Group,
  z: number,
  halfSpan: number,
  springY: number,
  crownY: number,
  broken: 'none' | 'left' | 'right' | 'center',
): void {
  const steps = 6;
  const sideSpan = (side: -1 | 1, count: number): void => {
    let prev: Point = [side * halfSpan, springY, z];
    for (let i = 1; i <= count; i++) {
      const t = i / steps;
      const x = side * halfSpan * (1 - t);
      const y = springY + (crownY - springY) * Math.sin(t * Math.PI * 0.52);
      const cur: Point = [x, y, z];
      w.beam(parent, prev, cur, 0.55, STONE, 0.65);
      prev = cur;
    }
  };
  if (broken === 'none') {
    sideSpan(-1, steps);
    sideSpan(1, steps);
  } else if (broken === 'center') {
    sideSpan(-1, 3);
    sideSpan(1, 3);
  } else if (broken === 'left') {
    sideSpan(-1, 2);
    sideSpan(1, 5);
  } else {
    sideSpan(-1, 5);
    sideSpan(1, 2);
  }
}

function addBell(w: Whitebox, parent: THREE.Group, pos: Point, scale: number, tiltZ = 0): void {
  const g = w.group(parent);
  g.position.set(pos[0], pos[1], pos[2]);
  g.rotation.z = tiltZ;
  const crown = new THREE.CylinderGeometry(0.18 * scale, 0.34 * scale, 0.35 * scale, 10);
  const waist = new THREE.CylinderGeometry(0.34 * scale, 0.52 * scale, 0.65 * scale, 12);
  const skirt = new THREE.CylinderGeometry(0.52 * scale, 0.78 * scale, 0.42 * scale, 14);
  const clapper = new THREE.SphereGeometry(0.14 * scale, 8, 6);
  w.shape(g, crown, BRONZE, [0, -0.18 * scale, 0]);
  w.shape(g, waist, BRONZE, [0, -0.68 * scale, 0]);
  w.shape(g, skirt, BRONZE_LIT, [0, -1.2 * scale, 0]);
  w.shape(g, clapper, IRON, [0, -1.38 * scale, 0]);
  w.box(g, [0, 0.1 * scale, 0], [0.9 * scale, 0.24 * scale, 0.35 * scale], BEAM);
}

function buildRingReef(w: Whitebox, omitFlatWater: boolean): void {
  const g = w.root;
  if (!omitFlatWater) {
    const water = new THREE.PlaneGeometry(760, 760);
    water.rotateX(-Math.PI / 2);
    w.shape(g, water, SEA, [0, 0, -45]);
  }

  // Subtle submerged seabed so lagoon reads shallow and ringed
  const bed = new THREE.CylinderGeometry(28, 32, 0.4, 24);
  w.shape(g, bed, 0x334b55, [0, -1.2, -12]);

  const rock = new THREE.DodecahedronGeometry(1, 0);
  // Semicircular ring reef enclosing S1 lagoon (open south at z=+14)
  const reefAngles = [
    -155, -135, -115, -95, -75, -55, -35, -15,
    15, 35, 55, 75, 95, 115, 135, 155,
  ];
  for (let i = 0; i < reefAngles.length; i++) {
    const deg = reefAngles[i]!;
    const rad = (deg * Math.PI) / 180;
    const radius = 26 + (i % 3) * 3.5;
    const x = Math.sin(rad) * radius;
    const z = -12 + Math.cos(rad) * radius;
    if (z > 10 && Math.abs(x) < 11) continue; // Keep south sea-arch channel clear
    const h = z < -28 ? 10 + (i % 3) * 2.5 : 4.5 + (i % 4) * 1.8;
    w.shape(g, rock, i % 2 ? REEF : CLIFF, [x, h * 0.4 - 1.5, z], [6.5, h, 6.2]);
  }

  // Outer sea stacks for silhouette depth
  for (const [x, y, z, sx, sy, sz] of [
    [-38, 3, -55, 8, 9, 9],
    [36, 4, -70, 9, 11, 8],
    [-26, 2, -102, 7, 8, 7],
    [28, 2, -98, 8, 9, 8],
    [-22, 1, 22, 7, 5, 6],
    [23, 1.5, 24, 8, 6, 7],
  ] as const) {
    w.shape(g, rock, REEF, [x, y, z], [sx, sy, sz]);
  }
}

function buildS1SunkenNave(w: Whitebox, playableS1: boolean, piers: Whitebox, foreground: Whitebox): void {
  const g = w.root;

  // South Sea Arch entrance (z = +14)
  for (const side of [-1, 1]) {
    w.box(g, [side * 8.2, 5.5, 14], [4.2, 13, 4.4], STONE_DARK, true);
    w.box(g, [side * 8.2, 12.2, 14], [4.8, 0.8, 4.8], STONE);
  }
  addPointedArch(w, g, 14, 7.6, 11.2, 16.5, 'right');

  if (!playableS1) {
    // Xi's moored boat at south-east arch (whitebox placeholder)
    const boat = w.group(g);
    boat.position.set(5.2, 0.15, 9.8);
    boat.rotation.y = -0.18;
    w.box(boat, [0, 0.18, 0], [1.4, 0.36, 3.8], TIMBER);
    for (const s of [-1, 1]) w.box(boat, [s * 0.68, 0.4, 0], [0.14, 0.42, 3.5], BEAM);
    w.box(boat, [0, 0.5, -0.8], [1.25, 0.1, 0.32], WALK);
    w.box(boat, [0, 0.5, 0.8], [1.25, 0.1, 0.32], WALK);
  }

  // East Cloister Quay & Covered Walkway (y = 2.0, x = 7.5..12.5, z = +11..-28)
  w.floor(g, [10.0, 2.0, -8.5], 5.2, 39.5, WALK);
  // East cloister solid outer arcade wall & piers
  w.box(g, [12.55, 4.8, -8.5], [0.6, 5.6, 39.5], STONE_DARK, true);
  for (let z = 9; z >= -27; z -= 6) {
    piers.box(piers.root, [12.1, 4.6, z], [0.9, 5.2, 0.9], STONE, playableS1);
    piers.box(piers.root, [7.7, 4.6, z], [0.7, 5.2, 0.7], STONE, playableS1);
    w.beam(g, [7.7, 7.1, z], [12.1, 7.4, z], 0.32, BEAM);
  }
  // Cloister timber roof ribs (partially broken)
  for (let z = 6; z >= -24; z -= 6) {
    if (z === -12) continue;
    w.box(g, [10.0, 7.4, z], [5.0, 0.25, 4.6], STONE_DARK);
  }
  // East cloister south, north-end & lagoon-side railings (leaving stair opening z = +2..-2.5 and north join z = -24..-28)
  w.rail(g, [7.5, 2.0, 11.0], [12.2, 2.0, 11.0], BEAM);
  w.rail(g, [9.9, 2.0, -28.2], [12.4, 2.0, -28.2], BEAM);
  foreground.rail(foreground.root, [7.5, 2.0, 11.0], [7.5, 2.0, 2.2], BEAM, playableS1);
  if (playableS1) {
    // Leave boarding pier opening at z = -10.8..-13.2 for Mid-Tide barge boarding
    foreground.rail(foreground.root, [7.5, 2.0, -2.8], [7.5, 2.0, -10.8], BEAM, true);
    foreground.rail(foreground.root, [7.5, 2.0, -13.2], [7.5, 2.0, -24.0], BEAM, true);
    // Timber boarding pier spur reaching from east cloister (x = 7.5) out to the barge dock (x = 1.65)
    w.floor(g, [4.6, 2.0, -12.0], 6.0, 2.4, TIMBER, 'boarding-pier-surface-wood');
    w.box(g, [2.2, 1.0, -11.0], [0.28, 2.0, 0.28], BEAM);
    w.box(g, [2.2, 1.0, -13.0], [0.28, 2.0, 0.28], BEAM);
    w.box(g, [5.0, 1.0, -11.0], [0.28, 2.0, 0.28], BEAM);
    w.box(g, [5.0, 1.0, -13.0], [0.28, 2.0, 0.28], BEAM);
    foreground.rail(foreground.root, [1.65, 2.0, -10.8], [7.5, 2.0, -10.8], BEAM, true);
    foreground.rail(foreground.root, [1.65, 2.0, -13.2], [7.5, 2.0, -13.2], BEAM, true);
  } else {
    w.rail(g, [7.5, 2.0, -2.8], [7.5, 2.0, -24.0], BEAM);
  }

  // Three-Level Tide Sluice Wheel pedestal on east cloister (x = 8.4, z = 4.2)
  w.box(g, [8.4, 2.6, 4.2], [1.1, 1.2, 1.1], STONE_DARK, true);
  if (!playableS1) {
    const wheel = new THREE.TorusGeometry(0.55, 0.08, 8, 16);
    w.shape(g, wheel, BRONZE_LIT, [8.4, 3.45, 4.2]);
  }
  // 3 tide level marks on sluice pillar
  for (let i = 0; i < 3; i++) {
    w.box(g, [7.84, 2.3 + i * 0.32, 4.2], [0.06, 0.07, 0.42], WHITE_MARK);
  }

  // Stone stair from East Cloister (y = 2.0) down to Sunken Nave floor (y = 0.35)
  w.stairs(g, [4.6, 0.35, -0.3], [7.5, 2.0, -0.3], 3.4, WALK);

  // Half-Submerged Nave Floor (y = 0.35, walkable whitebox dry-tide floor)
  w.floor(g, [0, 0.35, -11.0], 13.6, 31.0, MOSS_STONE);
  // South nave edge curb/railing to prevent falling into entrance water
  w.rail(g, [-6.5, 0.35, 4.3], [6.5, 0.35, 4.3], BEAM);

  // Two rows of 6 tall cathedral piers + broken pointed arch ribs (the iconic sunken ribcage!)
  const archBreaks: ReadonlyArray<'none' | 'left' | 'right' | 'center'> = [
    'none', 'center', 'left', 'center', 'right', 'none',
  ];
  for (let i = 0; i < 6; i++) {
    const z = 4 - i * 6;
    for (const side of [-1, 1]) {
      const px = side * 6.8;
      const column = side === 1 ? foreground : w;
      column.box(column.root, [px, 5.8, z], [1.35, 14.0, 1.35], STONE, true);
      // Three white tide-level bands (low/mid/high)
      for (const ty of [0.65, 2.1, 3.8]) {
        w.box(g, [px - side * 0.7, ty, z], [0.06, 0.12, 1.2], WHITE_MARK);
      }
      // Buttress fin on outer side
      column.box(column.root, [px + side * 0.9, 3.2, z], [0.9, 7.5, 0.7], STONE_DARK);
    }
    addPointedArch(w, g, z, 6.8, 12.2, 17.8, archBreaks[i]!);
  }

  // Central stone rail track
  for (const tx of [-1.45, 1.45]) {
    w.box(g, [tx, 0.42, -11.0], [0.22, 0.14, 24.0], STONE_DARK);
  }
  if (!playableS1) {
    // Whitebox static barge + skylight placeholder
    const barge = w.group(g);
    barge.position.set(0, 0.42, -7.5);
    w.box(barge, [0, 0.28, 0], [2.8, 0.56, 4.6], TIMBER, true);
    w.box(barge, [0, 0.64, 0], [2.4, 0.16, 4.2], WALK);
    w.box(barge, [0, 1.45, 0], [0.22, 1.5, 0.22], IRON);
    w.box(barge, [0, 2.05, 0], [1.5, 1.15, 0.14], BRONZE_LIT);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 2.1, 17.5, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xd9e8ee,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    shaft.position.set(0, 9.2, -11.0);
    g.add(shaft);
  }

  // West Ruined Aisle (y = 0.35, x = -12.6..-6.8, z = +4..-26)
  w.floor(g, [-9.8, 0.35, -11.0], 5.6, 30.0, MOSS_STONE);
  w.box(g, [-12.6, 2.8, -11.0], [0.7, 5.2, 30.0], STONE_DARK, true);
  w.rail(g, [-12.2, 0.35, 3.8], [-6.8, 0.35, 3.8], BEAM);
  w.rail(g, [-12.2, 0.35, -25.8], [-6.8, 0.35, -25.8], BEAM);
  if (!playableS1) {
    // Father's broken rope bollard & smashed "苇" prism crate placeholder
    w.box(g, [-9.6, 0.85, -10.5], [0.55, 1.0, 0.55], STONE_DARK, true);
    w.box(g, [-10.5, 0.62, -11.4], [0.75, 0.54, 0.55], AMBER_MARK);
  }

  // North Wave-Lock Portal (z = -26.5) & Transition Landing (y = 2.0)
  for (const side of [-1, 1]) {
    w.box(g, [side * 4.5, 5.2, -26.5], [4.2, 10.4, 2.4], STONE_DARK, true);
  }
  w.box(g, [0, 9.4, -26.5], [13.2, 2.4, 2.4], STONE);
  if (!playableS1) {
    // High light-lock lens placeholder above portal
    const lens = new THREE.CylinderGeometry(0.85, 0.85, 0.3, 14);
    lens.rotateX(Math.PI / 2);
    w.shape(g, lens, AMBER_MARK, [0, 9.4, -25.2]);
  }

  // Steps from nave (y = 0.35) up to north gate landing (y = 2.0), also connected to east cloister (y = 2.0)
  w.floor(g, [3.0, 2.0, -28.0], 14.0, 4.4, WALK);
  w.stairs(g, [0, 0.35, -23.4], [0, 2.0, -26.0], 4.2, WALK);
  w.rail(g, [-3.9, 2.0, -26.0], [-3.9, 2.0, -30.0], BEAM);
  w.rail(g, [9.9, 2.0, -28.0], [9.9, 2.0, -30.0], BEAM);
  w.rail(g, [2.1, 2.0, -30.0], [9.9, 2.0, -30.0], BEAM);

  // Grand North Cliff Stairs from S1 (y = 2.0, z = -30) up to S2 Bell Terrace (y = 11.0, z = -46)
  w.stairs(g, [0, 2.0, -29.8], [0, 6.5, -36.8], 4.0, WALK);
  w.floor(g, [0, 6.5, -38.0], 4.6, 2.8, WALK);
  w.rail(g, [-2.2, 6.5, -36.8], [-2.2, 6.5, -39.2], BEAM);
  w.rail(g, [2.2, 6.5, -36.8], [2.2, 6.5, -39.2], BEAM);
  w.stairs(g, [0, 6.5, -39.2], [0, 11.0, -46.2], 4.0, WALK);

  // Cliff wall backing the north stairs
  for (const side of [-1, 1]) {
    w.box(g, [side * 12.5, 5.5, -39.0], [18.0, 11.0, 15.0], CLIFF, true);
  }
}

const watchHouse = { x: -13.2, y: 11, z: -52.5 };

export function inWatchHouse(p: THREE.Vector3): boolean {
  const { x, y, z } = watchHouse;
  return p.y >= y && p.y < y + 3.6 && p.x > x - 2.3 && p.x < x + 2.1 && Math.abs(p.z - z) < 2.6;
}

function buildS2BellTerrace(w: Whitebox, playableS2: boolean): void {
  const g = w.root;
  const { x: hx, y: Y, z: hz } = watchHouse;

  // Main Bell Terrace Plateau (x = -18..+18, z = -46..-62, y = 11.0)
  w.floor(g, [0, Y, -54.0], 36.0, 16.4, WALK);
  // Cliff substructure under terrace
  w.box(g, [0, 5.2, -54.0], [35.4, 11.2, 15.8], CLIFF);

  // Perimeter protective railings (leave openings for S1 stair z=-46 x=-2..+2, lookout bridge z=-62 x=-2.2..+2.2, bass bell stair x=10.5..13.5 z=-62)
  w.rail(g, [-17.8, Y, -46.0], [-2.1, Y, -46.0], BEAM);
  w.rail(g, [2.1, Y, -46.0], [17.8, Y, -46.0], BEAM);
  w.rail(g, [-17.8, Y, -46.0], [-17.8, Y, -62.0], BEAM);
  w.rail(g, [17.8, Y, -46.0], [17.8, Y, -62.0], BEAM);
  w.rail(g, [-17.8, Y, -62.0], [-2.3, Y, -62.0], BEAM);
  w.rail(g, [2.3, Y, -62.0], [10.4, Y, -62.0], BEAM);
  w.rail(g, [13.6, Y, -62.0], [17.8, Y, -62.0], BEAM);

  // West: Stele Cloister (沉碑廊) along x = -16.2
  for (let i = 0; i < 4; i++) {
    const z = -48.0 - i * 3.0;
    w.box(g, [-16.2, Y + 1.35, z], [0.55, 2.7, 1.3], STONE, true);
  }

  // West: Old Bell-Keeper's Watch House (沈婆婆值班石室, walkable interior)
  w.box(g, [hx - 2.3, Y + 1.8, hz], [0.45, 3.6, 5.6], STONE_DARK, true);
  w.box(g, [hx, Y + 1.8, hz - 2.6], [4.6, 3.6, 0.45], STONE_DARK, true);
  w.box(g, [hx, Y + 1.8, hz + 2.6], [4.6, 3.6, 0.45], STONE_DARK, true);
  // East front wall with open doorway
  w.box(g, [hx + 2.1, Y + 1.8, hz - 1.75], [0.45, 3.6, 1.8], STONE_DARK, true);
  w.box(g, [hx + 2.1, Y + 1.8, hz + 1.75], [0.45, 3.6, 1.8], STONE_DARK, true);
  w.box(g, [hx + 2.1, Y + 3.2, hz], [0.45, 0.8, 1.8], STONE_DARK);
  // Sloped slate roof
  w.box(g, [hx, Y + 3.9, hz], [5.4, 0.5, 6.2], IRON);
  // Desk & keeper's logbook placeholder inside
  w.box(g, [hx - 1.2, Y + 0.45, hz], [1.0, 0.9, 1.8], TIMBER, true);
  if (!playableS2) {
    w.box(g, [hx - 1.1, Y + 0.96, hz], [0.42, 0.08, 0.55], AMBER_MARK);
  }

  // Bell 1 (East Cliff High-Tone Bell + Stone Acoustic Hood) at (14.5, 11.0, -52.5)
  w.box(g, [14.5, Y + 0.45, -52.5], [3.2, 0.9, 3.2], STONE, true);
  for (const s of [-1, 1]) w.box(g, [14.5, Y + 2.5, -52.5 + s * 1.1], [0.45, 3.8, 0.45], STONE_DARK, true);
  w.box(g, [14.5, Y + 4.3, -52.5], [0.7, 0.45, 2.8], STONE);
  if (!playableS2) {
    // Acoustic parabolic stone hood behind bell (facing NW toward bridge)
    w.box(g, [15.6, Y + 2.6, -51.8], [0.4, 2.8, 2.6], STONE);
    addBell(w, g, [14.5, Y + 3.8, -52.5], 0.95);
  }

  // Bell 2 (West Bastion Mid-Tone Bell + Stone Acoustic Hood) at (-13.5, 11.0, -59.5)
  w.box(g, [-13.5, Y + 0.45, -59.5], [3.4, 0.9, 3.4], STONE, true);
  for (const s of [-1, 1]) w.box(g, [-13.5 + s * 1.2, Y + 2.7, -59.5], [0.48, 4.2, 0.48], STONE_DARK, true);
  w.box(g, [-13.5, Y + 4.7, -59.5], [3.0, 0.48, 0.7], STONE);
  if (!playableS2) {
    w.box(g, [-14.7, Y + 2.8, -58.6], [0.4, 3.0, 2.6], STONE);
    addBell(w, g, [-13.5, Y + 4.2, -59.5], 1.15);
  }

  // Bell 3 (Lower Tidal Alcove Bass Bell) — descend stair from (12, 11.0, -62) to (12, 6.0, -70)
  w.stairs(g, [12.0, 6.0, -69.5], [12.0, Y, -62.0], 3.0, WALK);
  w.floor(g, [12.0, 6.0, -72.0], 5.4, 5.2, MOSS_STONE);
  w.box(g, [12.0, 2.6, -72.0], [5.2, 6.4, 5.0], CLIFF);
  w.rail(g, [9.4, 6.0, -69.5], [9.4, 6.0, -74.4], BEAM);
  w.rail(g, [14.6, 6.0, -69.5], [14.6, 6.0, -74.4], BEAM);
  w.rail(g, [9.4, 6.0, -74.4], [14.6, 6.0, -74.4], BEAM);
  // Tidal stone niche framing the bass bell
  for (const s of [-1, 1]) w.box(g, [12.0 + s * 1.8, 8.6, -73.0], [0.7, 5.2, 1.4], STONE_DARK, true);
  w.box(g, [12.0, 11.1, -73.0], [4.4, 0.7, 1.6], STONE);
  if (!playableS2) {
    addBell(w, g, [12.0, 10.4, -73.0], 1.55);
  }

  // North Center: Lookout Pavilion (望海亭) & Broken Sea Bridge Abutment
  w.floor(g, [0, Y, -63.0], 5.0, 3.0, WALK);
  for (const sx of [-2.1, 2.1]) {
    for (const sz of [-59.0, -62.4]) {
      w.box(g, [sx, Y + 2.1, sz], [0.42, 4.2, 0.42], STONE, true);
    }
  }
  w.box(g, [0, Y + 4.3, -60.7], [5.0, 0.45, 4.2], STONE_DARK);
  w.rail(g, [-2.4, Y, -62.0], [-2.4, Y, -64.4], BEAM);
  w.rail(g, [2.4, Y, -62.0], [2.4, Y, -64.4], BEAM);
  if (!playableS2) {
    w.rail(g, [-2.4, Y, -64.4], [2.4, Y, -64.4], BEAM);
  }

  // Broken bridge piers peeking out of the sea chasm (z = -67..-75)
  for (const pz of [-68.0, -73.5]) {
    w.box(g, [0, 3.5, pz], [3.6, 9.0, 1.8], STONE_DARK);
    w.box(g, [0, 8.2, pz], [4.0, 0.45, 2.2], MOSS_STONE);
  }
  // Jagged broken timber stubs at bridge ends
  w.beam(g, [-1.2, Y - 0.1, -64.4], [-1.0, Y - 1.1, -66.2], 0.24, TIMBER);
  w.beam(g, [1.1, Y - 0.1, -64.4], [1.3, Y - 0.8, -65.8], 0.24, TIMBER);
  w.beam(g, [-0.9, Y - 0.1, -77.0], [-1.1, Y - 1.0, -75.3], 0.24, TIMBER);
}

function buildS3BellTowerLighthouse(w: Whitebox, playableS2: boolean, playableS3: boolean, baseStairs: Whitebox): void {
  const g = w.root;
  const cx = TOWER_CENTER.x;
  const Y0 = TOWER_CENTER.baseY; // 11.0
  const cz = TOWER_CENTER.z;     // -92.0
  const Y1 = Y0 + 4.0;           // 15.0 (Mid sea-view gallery)
  const Y2 = Y0 + 8.0;           // 19.0 (Open-air giant bell chamber)
  const Y2b = Y0 + 12.0;         // 23.0 (North bell catwalk)
  const Y2c = Y0 + 16.0;         // 27.0 (South bell catwalk)
  const Y3 = Y0 + 20.0;          // 31.0 (Lantern room & outer gallery)

  // North Headland Rock Platform (y = 11.0)
  w.floor(g, [cx, Y0, -81.5], 6.4, 9.4, WALK);
  w.floor(g, [cx, Y0, cz], 18.0, 16.0, STONE);
  w.box(g, [cx, 5.2, -88.5], [19.0, 11.2, 24.5], CLIFF);

  // Approach bridge landing railings
  if (!playableS2) {
    w.rail(g, [-3.1, Y0, -77.0], [3.1, Y0, -77.0], BEAM);
  }
  w.rail(g, [-3.1, Y0, -77.0], [-3.1, Y0, -84.2], BEAM);
  w.rail(g, [3.1, Y0, -77.0], [3.1, Y0, -84.2], BEAM);
  // Headland perimeter railings around tower base
  w.rail(g, [-8.8, Y0, -84.2], [-3.1, Y0, -84.2], BEAM);
  w.rail(g, [3.1, Y0, -84.2], [8.8, Y0, -84.2], BEAM);
  w.rail(g, [-8.8, Y0, -84.2], [-8.8, Y0, -99.8], BEAM);
  w.rail(g, [8.8, Y0, -84.2], [8.8, Y0, -99.8], BEAM);
  w.rail(g, [-8.8, Y0, -99.8], [8.8, Y0, -99.8], BEAM);

  // Square Bell-Tower Lighthouse (12m x 12m footprint, walls at ±5.7m, height y = 11..31)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      w.box(g, [cx + sx * 5.7, Y0 + 10.0, cz + sz * 5.7], [1.6, 20.0, 1.6], STONE, true);
      w.box(g, [cx + sx * 6.7, Y0 + 4.5, cz + sz * 6.7], [1.5, 9.0, 1.5], STONE_DARK);
    }
  }

  // Lower Tower Solid Walls (y = 11..19): South doorway open, East light-intake window, West sea-view lancet window
  w.box(g, [cx - 3.6, Y0 + 4.0, cz + 5.7], [3.0, 8.0, 0.9], STONE_DARK, true);
  w.box(g, [cx + 3.6, Y0 + 4.0, cz + 5.7], [3.0, 8.0, 0.9], STONE_DARK, true);
  w.box(g, [cx, Y0 + 5.8, cz + 5.7], [4.4, 4.4, 0.9], STONE_DARK, true);
  w.box(g, [cx, Y0 + 4.0, cz - 5.7], [10.2, 8.0, 0.9], STONE_DARK, true);
  // East wall with light-intake window gap (y = 12.6..14.6)
  w.box(g, [cx + 5.7, Y0 + 0.8, cz], [0.9, 1.6, 10.2], STONE_DARK, true);
  w.box(g, [cx + 5.7, Y0 + 5.8, cz], [0.9, 4.4, 10.2], STONE_DARK, true);
  w.box(g, [cx + 5.7, Y0 + 2.6, cz - 3.4], [0.9, 2.0, 3.4], STONE_DARK, true);
  w.box(g, [cx + 5.7, Y0 + 2.6, cz + 3.4], [0.9, 2.0, 3.4], STONE_DARK, true);
  // West wall with quiet sea-view window (y = 15.8..18.0)
  w.box(g, [cx - 5.7, Y0 + 2.4, cz], [0.9, 4.8, 10.2], STONE_DARK, true);
  w.box(g, [cx - 5.7, Y0 + 7.5, cz], [0.9, 1.0, 10.2], STONE_DARK, true);
  w.box(g, [cx - 5.7, Y0 + 5.9, cz - 3.4], [0.9, 2.2, 3.4], STONE_DARK, true);
  w.box(g, [cx - 5.7, Y0 + 5.9, cz + 3.4], [0.9, 2.2, 3.4], STONE_DARK, true);

  // Level 1 Interior: central tidal counterweight float box & shaft rail
  if (!playableS3) {
    w.box(g, [cx, Y0 + 0.5, cz], [2.8, 1.0, 2.8], IRON);
  }
  w.rail(g, [cx - 2.0, Y0, cz - 2.0], [cx + 2.0, Y0, cz - 2.0], IRON);
  w.rail(g, [cx - 2.0, Y0, cz + 2.0], [cx + 2.0, Y0, cz + 2.0], IRON);
  w.rail(g, [cx - 2.0, Y0, cz - 2.0], [cx - 2.0, Y0, cz + 2.0], IRON);
  w.rail(g, [cx + 2.0, Y0, cz - 2.0], [cx + 2.0, Y0, cz + 2.0], IRON);
  if (!playableS3) {
    for (const s of [-1.0, 1.0]) {
      w.beam(g, [cx + s, Y0 + 1.0, cz], [cx + s, Y2 + 7.4, cz], 0.1, IRON);
    }
  }

  // Interior Perimeter Stairs (each flight: 4.0m rise over 7.0m run = 29.7°, flush with ±3.5m gallery edges)
  const stairOptions = { cameraOnlySteps: playableS3 };
  // Flight A: East wall y = 11.0 → 15.0
  baseStairs.stairs(baseStairs.root, [cx + 4.3, Y0, cz + 3.5], [cx + 4.3, Y1, cz - 3.5], 1.7, WALK, stairOptions);
  // North Gallery at y = 15.0 (观海石廊)
  w.floor(g, [cx, Y1, cz - 4.4], 10.4, 1.8, WALK);
  w.rail(g, [cx - 3.4, Y1, cz - 3.5], [cx + 3.4, Y1, cz - 3.5], BEAM);
  // Flight B: West wall y = 15.0 → 19.0 (Bell Chamber Floor)
  w.stairs(g, [cx - 4.3, Y1, cz - 3.5], [cx - 4.3, Y2, cz + 3.5], 1.7, WALK, stairOptions);

  // Level 2 — Open-Air Giant Bell Chamber (y = 19.0..28.0)
  w.floor(g, [cx, Y2, cz + 4.4], 10.4, 1.8, WALK);
  w.floor(g, [cx, Y2, cz - 4.4], 10.4, 1.8, WALK);
  // Low stone parapet rails across the 4 open giant arches
  w.rail(g, [cx - 5.2, Y2, cz + 5.2], [cx + 5.2, Y2, cz + 5.2], STONE);
  w.rail(g, [cx - 5.2, Y2, cz - 5.2], [cx + 5.2, Y2, cz - 5.2], STONE);
  w.rail(g, [cx - 3.4, Y2, cz + 3.5], [cx + 3.4, Y2, cz + 3.5], BEAM);
  w.rail(g, [cx - 3.4, Y2, cz - 3.5], [cx + 3.4, Y2, cz - 3.5], BEAM);

  // Giant Open Gothic Arch lintels capping the 4 faces of Bell Chamber
  for (const sz of [-5.7, 5.7]) w.box(g, [cx, Y2 + 9.2, cz + sz], [10.4, 1.6, 1.0], STONE);
  for (const sx of [-5.7, 5.7]) w.box(g, [cx + sx, Y2 + 9.2, cz], [1.0, 1.6, 10.4], STONE);

  // Colossal Main Fog Bell suspended in center of open bell chamber (slightly tilted!)
  w.beam(g, [cx - 5.4, Y2 + 7.6, cz], [cx + 5.4, Y2 + 7.6, cz], 0.58, BEAM);
  w.beam(g, [cx, Y2 + 7.6, cz - 5.4], [cx, Y2 + 7.6, cz + 5.4], 0.48, BEAM);
  if (!playableS3) {
    addBell(w, g, [cx, Y2 + 7.2, cz], 3.3, 0.14);

    // Two guide-mirror placeholders in bell chamber
    w.box(g, [cx + 3.0, Y2 + 1.2, cz + 4.6], [0.9, 1.3, 0.25], BRONZE_LIT);
    w.box(g, [cx - 3.0, Y2 + 1.2, cz - 4.6], [0.9, 1.3, 0.25], BRONZE_LIT);
  }

  // Flight C: East wall y = 19.0 → 23.0
  w.stairs(g, [cx + 4.3, Y2, cz + 3.5], [cx + 4.3, Y2b, cz - 3.5], 1.7, WALK, stairOptions);
  // North catwalk at y = 23.0
  w.floor(g, [cx, Y2b, cz - 4.4], 10.4, 1.8, WALK);
  w.rail(g, [cx - 3.4, Y2b, cz - 3.5], [cx + 3.4, Y2b, cz - 3.5], BEAM);
  w.rail(g, [cx - 5.2, Y2b, cz - 5.2], [cx + 5.2, Y2b, cz - 5.2], STONE);
  w.rail(g, [cx + 5.2, Y2b, cz - 5.2], [cx + 5.2, Y2b, cz - 3.5], STONE);
  w.rail(g, [cx - 5.2, Y2b, cz - 5.2], [cx - 5.2, Y2b, cz - 3.5], STONE);
  // Flight D: West wall y = 23.0 → 27.0
  w.stairs(g, [cx - 4.3, Y2b, cz - 3.5], [cx - 4.3, Y2c, cz + 3.5], 1.7, WALK, stairOptions);
  // South catwalk at y = 27.0
  w.floor(g, [cx, Y2c, cz + 4.4], 10.4, 1.8, WALK);
  w.rail(g, [cx - 3.4, Y2c, cz + 3.5], [cx + 3.4, Y2c, cz + 3.5], BEAM);
  w.rail(g, [cx - 5.2, Y2c, cz + 5.2], [cx + 5.2, Y2c, cz + 5.2], STONE);
  w.rail(g, [cx + 5.2, Y2c, cz + 3.5], [cx + 5.2, Y2c, cz + 5.2], STONE);
  w.rail(g, [cx - 5.2, Y2c, cz + 3.5], [cx - 5.2, Y2c, cz + 5.2], STONE);
  // Flight E: East wall y = 27.0 → 31.0 (exits onto top Lantern Room deck!)
  w.stairs(g, [cx + 4.3, Y2c, cz + 3.5], [cx + 4.3, Y3, cz - 3.5], 1.7, WALK, stairOptions);

  // Level 3 — Top Lantern Room Deck & Walkable Outer Gallery (y = 31.0)
  // 14m x 14m outer stone cornice deck, leaving stair opening on east side (x = +3.35..+5.25, z = cz-3.5..cz+3.5)
  w.floor(g, [cx - 1.8, Y3, cz], 10.2, 14.0, WALK);
  w.floor(g, [cx + 5.15, Y3, cz - 5.25], 3.7, 3.5, WALK);
  w.floor(g, [cx + 5.15, Y3, cz + 5.25], 3.7, 3.5, WALK);
  w.floor(g, [cx + 6.15, Y3, cz], 1.7, 7.0, WALK);
  // Outer gallery safety railings (14m x 14m perimeter) + stairwell guardrails (leaving north exit open)
  w.rail(g, [cx - 6.8, Y3, cz - 6.8], [cx + 6.8, Y3, cz - 6.8], IRON);
  w.rail(g, [cx - 6.8, Y3, cz + 6.8], [cx + 6.8, Y3, cz + 6.8], IRON);
  w.rail(g, [cx - 6.8, Y3, cz - 6.8], [cx - 6.8, Y3, cz + 6.8], IRON);
  w.rail(g, [cx + 6.8, Y3, cz - 6.8], [cx + 6.8, Y3, cz + 6.8], IRON);
  w.rail(g, [cx + 3.3, Y3, cz - 3.5], [cx + 3.3, Y3, cz + 3.5], IRON);
  w.rail(g, [cx + 3.3, Y3, cz + 3.5], [cx + 5.3, Y3, cz + 3.5], IRON);
  w.rail(g, [cx + 5.3, Y3, cz - 3.5], [cx + 5.3, Y3, cz + 3.5], IRON);

  // Octagonal Copper-Frame Lantern Room + Fresnel Lens & Ignition Lever placeholder
  const lanternBase = new THREE.CylinderGeometry(2.8, 3.0, 1.2, 8);
  w.shape(g, lanternBase, STONE_DARK, [cx - 0.6, Y3 + 0.6, cz]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    w.box(g, [cx - 0.6 + Math.cos(a) * 2.65, Y3 + 2.8, cz + Math.sin(a) * 2.65], [0.16, 3.4, 0.16], BRONZE);
  }
  if (!playableS3) {
    const glass = new THREE.CylinderGeometry(2.55, 2.55, 3.0, 8, 1, true);
    w.shape(g, glass, GLASS, [cx - 0.6, Y3 + 2.7, cz]);
    const lensCore = new THREE.CylinderGeometry(0.95, 0.95, 1.5, 12);
    w.shape(g, lensCore, AMBER_MARK, [cx - 0.6, Y3 + 2.6, cz]);
  }
  const dome = new THREE.ConeGeometry(3.2, 3.4, 8);
  w.shape(g, dome, BRONZE, [cx - 0.6, Y3 + 6.0, cz]);
  w.box(g, [cx - 0.6, Y3 + 8.1, cz], [0.16, 1.6, 0.16], IRON);
}

export function buildChapelIsland(
  physics: PhysicsSystem,
  playableS1 = false,
  playableS2 = false,
  playableS3 = false,
): THREE.Group {
  const w = new Whitebox(physics);
  const piers = playableS1 ? new Whitebox(physics, undefined, CLOISTER_PIERS) : w;
  const foreground = playableS1 ? new Whitebox(physics) : w;
  const baseStairs = playableS3 ? new Whitebox(physics, undefined, TOWER_BASE_STAIRS) : w;
  buildRingReef(w, playableS1 || playableS2 || playableS3);
  buildS1SunkenNave(w, playableS1, piers, foreground);
  buildS2BellTerrace(w, playableS2);
  buildS3BellTowerLighthouse(w, playableS2, playableS3, baseStairs);
  if (playableS3) {
    const [x, y, z] = BASE_MIRROR_POS;
    const radius = MIRROR_BODY_RADIUS / Math.cos(Math.PI / 12);
    const collider = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, MIRROR_BODY_HEIGHT, 12), new THREE.MeshBasicMaterial());
    collider.position.set(x, y + MIRROR_BODY_HEIGHT / 2, z);
    physics.addMesh(collider, { name: 'ch3-base-mirror', blocksCamera: false });
    collider.geometry.dispose();
    collider.geometry = new THREE.CylinderGeometry(0.46, 0.54, 0.72, 8);
    collider.position.y = y + 0.36;
    physics.addMesh(collider, { name: 'ch3-base-mirror-plinth', cameraOnly: true });
    collider.geometry.dispose();
    collider.material.dispose();
  }
  w.finish();
  upgradeWhiteboxMaterials(w.root);
  w.root.add(buildChapelDetail());
  if (baseStairs !== w) {
    baseStairs.finish();
    upgradeWhiteboxMaterials(baseStairs.root);
    baseStairs.root.name = TOWER_BASE_STAIRS;
    enableVerticalCutaway(baseStairs.root);
    w.root.add(baseStairs.root);
  }
  if (piers !== w) {
    piers.finish();
    foreground.finish();
    upgradeWhiteboxMaterials(piers.root);
    upgradeWhiteboxMaterials(foreground.root);
    piers.root.add(foreground.root);
    piers.root.name = CLOISTER_PIERS;
    enableVerticalCutaway(piers.root, true);
    w.root.add(piers.root);
  }
  return w.root;
}
